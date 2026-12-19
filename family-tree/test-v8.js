// Tests: unknown / missing people in the tree, and the missing-people board. node test-v8.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v8-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : await r.text() };
  };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c, d] = [client(port), client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');
    process.env.ADMIN_EMAIL = 'c@x.com';

    // ---------------- tree: unknown and missing people ----------------
    let people = await ok(a('GET', '/api/people'));
    const me = people.find(p => p.id === A.personId);
    const unkFather = await ok(a('POST', '/api/people', { status: 'unknown', relation: 'parent', anchorId: me.id }));
    assert.strictEqual(unkFather.name, 'Unknown father'); assert.strictEqual(unkFather.status, 'unknown');
    const unkMother = await ok(a('POST', '/api/people', { status: 'unknown', relation: 'parent', anchorId: me.id, gender: 'female' }));
    assert.strictEqual(unkMother.name, 'Unknown mother');
    await ok(a('POST', '/api/people', { relation: 'parent', anchorId: me.id, name: '' }), 400);   // an empty name is still refused for known people
    const sib = await ok(a('POST', '/api/people', { status: 'unknown', relation: 'sibling', anchorId: me.id, gender: 'female' }));
    assert.strictEqual(sib.name, 'Unknown sister');                                            // siblings work once a parent exists, even an unknown one
    const sib2 = await ok(a('POST', '/api/people', { status: 'unknown', relation: 'sibling', anchorId: me.id, gender: 'female' }));
    assert.strictEqual((await ok(a('GET', '/api/duplicates'))).filter(x => /Unknown/.test(x.a.name)).length, 0, 'placeholders are not duplicates');
    // a missing person remembers where and when they were last known
    const lost = await ok(a('POST', '/api/people', { name: 'Haben Tekle', status: 'missing', lastSeenPlace: 'Keren', lastSeenYear: 2008, relation: 'child', anchorId: me.id }));
    assert.strictEqual(lost.status, 'missing'); assert.strictEqual(lost.lastSeenPlace, 'Keren'); assert.strictEqual(lost.lastSeenYear, 2008);
    // an unknown person gets a real name later
    const named = await ok(a('PUT', `/api/people/${unkFather.id}`, { name: 'Gebre Berhe', status: 'known' }));
    assert.strictEqual(named.name, 'Gebre Berhe'); assert.strictEqual(named.status, 'known');
    // leaving "missing" clears the last-seen details
    const back = await ok(a('PUT', `/api/people/${lost.id}`, { status: 'known' }));
    assert.strictEqual(back.lastSeenPlace, ''); assert.strictEqual(back.lastSeenYear, null);
    await ok(a('PUT', `/api/people/${lost.id}`, { status: 'missing', lastSeenPlace: 'Keren', lastSeenYear: 2008 }));
    await ok(a('DELETE', `/api/people/${sib2.id}`));

    // ---------------- notices ----------------
    const base = { name: 'Haben Tekle', aka: ['Habtom'], birthYear: 1990, relation: 'relative', lastSeenPlace: 'Keren', lastSeenYear: 2008, description: 'Left for Sudan with a friend.' };
    await ok(a('POST', '/api/missing', { ...base, name: 'x' }), 400);
    await ok(a('POST', '/api/missing', { ...base, lastSeenPlace: '' }), 400);
    await ok(a('POST', '/api/missing', { ...base, lastSeenYear: 3500 }), 400);
    const Hb = await signup(d, 'Haben Tekle', 'h@x.com');   // joins before the notice is posted, so they are told about it
    const n1 = await ok(a('POST', '/api/missing', { ...base, photo: PNG, personId: lost.id }));
    assert.ok(n1.mine && n1.status === 'open' && n1.photo && n1.personId === lost.id);
    // someone who matches the name is told privately, a stranger is not
    const alerts = await ok(d('GET', '/api/notifications'));
    assert.ok((alerts.notifications || alerts).some(n => /may be about you/.test(n.text)), JSON.stringify(alerts).slice(0, 200));
    assert.ok(!(await ok(c('GET', '/api/notifications')) && JSON.stringify(await ok(c('GET', '/api/notifications'))).includes('may be about you')));
    // listing and fuzzy search
    let list = await ok(b('GET', '/api/missing'));
    assert.strictEqual(list.notices.length, 1); assert.strictEqual(list.notices[0].mine, false); assert.strictEqual(list.notices[0].personId, null, 'tree links stay private');
    assert.strictEqual((await ok(b('GET', '/api/missing?q=habtom'))).notices.length, 1, 'finds an alias');
    assert.strictEqual((await ok(b('GET', '/api/missing?q=Haben%20Tekele'))).notices.length, 1, 'tolerates spelling');
    assert.strictEqual((await ok(b('GET', '/api/missing?q=keren'))).notices.length, 1, 'finds by place');
    assert.strictEqual((await ok(b('GET', '/api/missing?q=zzzzqq'))).notices.length, 0);
    assert.strictEqual((await ok(b('GET', '/api/missing?year=2010'))).notices.length, 1, 'within 5 years of when they were last known');
    assert.strictEqual((await ok(b('GET', '/api/missing?year=2030'))).notices.length, 0);
    // the photo is visible to other signed-in people
    assert.strictEqual((await b('GET', list.notices[0].photo)).status, 200);
    // information from a stranger: private, only the poster and that person see the thread
    await ok(b('POST', `/api/missing/${n1.id}/tips`, { text: 'hi' }), 400);
    await ok(a('POST', `/api/missing/${n1.id}/tips`, { text: 'I know something' }), 400);
    const tip = await ok(b('POST', `/api/missing/${n1.id}/tips`, { text: 'I saw him in Kassala in 2012.' }));
    assert.strictEqual(tip.messages.length, 1);
    assert.ok(JSON.stringify(await ok(a('GET', '/api/notifications'))).includes('sent information about Haben Tekle'));
    let tips = await ok(a('GET', `/api/missing/${n1.id}/tips`)); assert.strictEqual(tips.length, 1); assert.strictEqual(tips[0].from.name, 'Tesfay Gebre');
    assert.strictEqual((await ok(c('GET', `/api/missing/${n1.id}/tips`))).length, 0, 'strangers see no tips');
    await ok(c('POST', `/api/missing/tips/${tip.id}/reply`, { text: 'spying' }), 404);
    const rep = await ok(a('POST', `/api/missing/tips/${tip.id}/reply`, { text: 'Thank you! Do you know where he stayed?' }));
    assert.strictEqual(rep.messages.length, 2);
    assert.strictEqual((await ok(b('GET', `/api/missing/${n1.id}/tips`)))[0].messages.length, 2);
    // the person being sought: "I'm open to contact"
    const about = await ok(d('GET', '/api/missing/about-me')); assert.strictEqual(about.length, 1); assert.strictEqual(about[0].aboutMe, true);
    assert.strictEqual((await ok(b('GET', '/api/missing/about-me'))).length, 0);
    await ok(d('POST', `/api/missing/${n1.id}/respond`, { action: 'contact' }));
    assert.strictEqual((await ok(a('GET', `/api/missing/${n1.id}/tips`))).length, 2);
    assert.ok(JSON.stringify(await ok(a('GET', '/api/notifications'))).includes('Haben Tekle says they are the person'));
    // ... or "I'm safe, please don't contact me": closes the notice, reveals nothing
    const n2 = await ok(a('POST', '/api/missing', { ...base, name: 'Haben Tekle', lastSeenPlace: 'Asmara', birthYear: 1991 }));
    await ok(b('POST', `/api/missing/${n2.id}/respond`, { action: 'safe' }), 404);            // Tesfay is not Haben
    await ok(d('POST', `/api/missing/${n2.id}/respond`, { action: 'safe' }));
    const closed = await ok(a('GET', `/api/missing/${n2.id}`));
    assert.strictEqual(closed.status, 'found'); assert.ok(/safe/.test(closed.note));
    assert.ok(!(await ok(a('GET', `/api/missing/${n2.id}/tips`))).length, 'no contact details are shared');
    await ok(d('POST', `/api/missing/${n1.id}/respond`, { action: 'not-me' }));
    assert.strictEqual((await ok(d('GET', '/api/missing/about-me'))).length, 0);
    // status: only the poster; "found" clears the missing flag on the linked tree person and thanks the helpers
    await ok(b('POST', `/api/missing/${n1.id}/status`, { status: 'found' }), 404);
    await ok(a('POST', `/api/missing/${n1.id}/status`, { status: 'weird' }), 400);
    const found = await ok(a('POST', `/api/missing/${n1.id}/status`, { status: 'found', note: 'Reunited!' }));
    assert.strictEqual(found.status, 'found');
    assert.strictEqual((await ok(a('GET', '/api/people'))).find(p => p.id === lost.id).status, 'known');
    assert.ok(JSON.stringify(await ok(b('GET', '/api/notifications'))).includes('has been found'));
    await ok(b('POST', `/api/missing/${n1.id}/tips`, { text: 'one more thing' }), 400);         // closed notices take no more tips
    assert.strictEqual((await ok(b('GET', '/api/missing?status=found'))).notices.length, 2);
    // editing and my notices
    await ok(b('PUT', `/api/missing/${n1.id}`, { ...base }), 404);
    const edited = await ok(a('PUT', `/api/missing/${n1.id}`, { ...base, description: 'Updated description.' })); assert.strictEqual(edited.description, 'Updated description.');
    assert.strictEqual((await ok(a('GET', '/api/missing?mine=1'))).notices.length, 2);
    // reporting and moderation (C is the administrator)
    await ok(a('POST', `/api/missing/${n1.id}/report`, { reason: 'x' }), 400);                 // not your own
    const n3 = await ok(b('POST', '/api/missing', { ...base, name: 'Suspicious Notice', lastSeenPlace: 'Oslo' }));
    await ok(a('POST', `/api/missing/${n3.id}/report`, { reason: 'This looks like someone hunting for a person who fled.' }));
    const queue = await ok(c('GET', '/api/admin/queue'));
    assert.ok(queue.reports.some(r => r.missing && r.missing.name === 'Suspicious Notice'));
    await ok(c('POST', `/api/admin/reports/${queue.reports.find(r => r.missing).id}/resolve`, { action: 'delete-missing' }));
    await ok(a('GET', `/api/missing/${n3.id}`), 404);
    // blocked people do not see each other's notices
    const n4 = await ok(b('POST', '/api/missing', { ...base, name: 'Another Person', lastSeenPlace: 'Oslo' }));
    await ok(a('POST', `/api/block/${B.id}`, {}));
    assert.ok(!(await ok(a('GET', '/api/missing'))).notices.some(n => n.id === n4.id));
    await ok(a('GET', `/api/missing/${n4.id}`), 404);
    await ok(a('DELETE', `/api/block/${B.id}`));
    // limits and cleanup
    for (let i = 0; i < 3; i++) await ok(c('POST', '/api/missing', { ...base, name: 'Person Number ' + i, lastSeenPlace: 'Oslo' }));
    await ok(c('POST', '/api/missing', { ...base, name: 'Person Number 9', lastSeenPlace: 'Oslo' }), 429);
    await ok(a('DELETE', `/api/missing/${n2.id}`)); await ok(a('GET', `/api/missing/${n2.id}`), 404);
    assert.ok(!db.missingTips.some(t => t.noticeId === n2.id));
    await ok(b('DELETE', '/api/account', { password: 'password1' }));
    assert.ok(!db.missing.some(n => n.authorId === B.id) && !db.missingTips.some(t => t.fromId === B.id), 'deleting an account removes its notices and tips');
    log('✅ v8 tests passed');
  } catch (e) { log('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
