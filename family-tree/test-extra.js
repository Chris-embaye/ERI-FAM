// Tests: password reset, feed, profiles, search, GEDCOM, relationships. node test-extra.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-x-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body, raw) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : ct.startsWith('text/') ? await r.text() : Buffer.from(await r.arrayBuffer()) };
  };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

server.listen(0, async () => {
  const port = server.address().port;
  const [a, b, c] = [client(port), client(port), client(port)];
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const su = async (cl, body) => { const r = await ok(cl('POST', '/api/signup', body)); await ok(cl('POST', '/api/verify', { token: r.devToken })); return ok(cl('GET', '/api/me')); };
  try {
    // ---- verification & reset ----
    const r0 = await ok(a('POST', '/api/signup', { name: 'Daniel Tesfay', email: 'a@x.com', password: 'password1' }));
    assert.strictEqual((await ok(a('GET', '/api/me'))).verified, false);
    await ok(a('POST', '/api/verify', { token: 'nope' }), 400);
    const rs = await ok(a('POST', '/api/resend-verify'));
    await ok(a('POST', '/api/verify', { token: r0.devToken }), 400); // old token replaced
    await ok(a('POST', '/api/verify', { token: rs.devToken }));
    assert.strictEqual((await ok(a('GET', '/api/me'))).verified, true);
    const ghost = await ok(b('POST', '/api/forgot', { email: 'nobody@x.com' })); assert.strictEqual(ghost.devToken, undefined);
    const fg = await ok(b('POST', '/api/forgot', { email: 'a@x.com' }));
    await ok(b('POST', '/api/reset', { token: fg.devToken, password: 'short' }), 400);
    await ok(b('POST', '/api/reset', { token: fg.devToken, password: 'newpassword9' }));
    await ok(b('POST', '/api/reset', { token: fg.devToken, password: 'newpassword9' }), 400); // single use
    await ok(a('GET', '/api/me'), 401); // old sessions revoked
    await ok(a('POST', '/api/login', { email: 'a@x.com', password: 'password1' }), 401);
    await ok(a('POST', '/api/login', { email: 'a@x.com', password: 'newpassword9' }));
    assert.ok(fs.readFileSync(path.join(process.env.DATA_DIR, 'outbox.log'), 'utf8').includes('/reset/'));

    const ma = await ok(a('GET', '/api/me'));
    const mb = await su(b, { name: 'Rahel Tesfay', email: 'b@x.com', password: 'password1' });
    const mc = await su(c, { name: 'Yonas Berhe', email: 'c@x.com', password: 'password1' });

    // ---- feed ----
    await ok(a('POST', '/api/posts', {}), 400);
    const p1 = await ok(a('POST', '/api/posts', { text: 'Hello family!', audience: 'family', photo: PNG }));
    const p2 = await ok(a('POST', '/api/posts', { text: 'Hello friends!', audience: 'friends' }));
    assert.strictEqual((await ok(b('GET', '/api/feed'))).length, 0, 'strangers see nothing');
    await ok(b('GET', p1.photo), 404);
    // connect a <-> b as friends
    await ok(a('PUT', '/api/settings', { discoverable: true }));
    await ok(b('PUT', '/api/settings', { discoverable: true }));
    const conn = await ok(a('POST', '/api/connections', { toUserId: mb.id, kind: 'friend' }));
    await ok(b('POST', `/api/connections/${conn.id}/accept`));
    let fb = await ok(b('GET', '/api/feed'));
    assert.deepStrictEqual(fb.map(p => p.text), ['Hello friends!'], 'friends only see the friends-audience post');
    await ok(b('GET', p1.photo), 404);
    // like + comment
    assert.strictEqual((await ok(b('POST', `/api/posts/${p2.id}/like`))).likes, 1);
    assert.strictEqual((await ok(b('POST', `/api/posts/${p2.id}/like`))).likes, 0, 'toggle');
    await ok(b('POST', `/api/posts/${p2.id}/like`));
    await ok(c('POST', `/api/posts/${p2.id}/like`), 404);
    await ok(b('POST', `/api/posts/${p2.id}/comments`, { text: '  ' }), 400);
    const cm = await ok(b('POST', `/api/posts/${p2.id}/comments`, { text: 'Nice!' }));
    const fa = await ok(a('GET', '/api/feed'));
    assert.strictEqual(fa[0].likes, 1); assert.strictEqual(fa[0].comments[0].text, 'Nice!');
    assert.ok((await ok(a('GET', '/api/notifications'))).filter(n => n.type === 'like' || n.type === 'comment').length >= 2);
    await ok(c('DELETE', `/api/posts/${p2.id}/comments/${cm.id}`), 404);
    await ok(a('DELETE', `/api/posts/${p2.id}/comments/${cm.id}`)); // post author may remove comments
    await ok(b('DELETE', `/api/posts/${p2.id}`), 404);
    // blocking hides posts
    await ok(b('POST', `/api/block/${ma.id}`));
    assert.strictEqual((await ok(b('GET', '/api/feed'))).length, 0);
    await ok(b('DELETE', `/api/block/${ma.id}`));
    const conn2 = await ok(a('POST', '/api/connections', { toUserId: mb.id, kind: 'friend' })); // blocking removed the connection
    await ok(b('POST', `/api/connections/${conn2.id}/accept`));

    // ---- profiles, avatar, search ----
    await ok(a('PUT', '/api/avatar', { photo: 'data:image/png;base64,AAAA' }), 400);
    const av = await ok(a('PUT', '/api/avatar', { photo: PNG }));
    assert.ok((await ok(b('GET', av.avatar))).length > 20);
    const prof = await ok(b('GET', `/api/users/${ma.id}`));
    assert.strictEqual(prof.relation, 'connected'); assert.strictEqual(prof.canMessage, true); assert.ok(prof.user.avatar);
    assert.strictEqual((await ok(b('GET', `/api/feed?author=${ma.id}`))).length, 1);
    await ok(c('GET', `/api/users/${mb.id}`)); // discoverable → viewable
    const pc = await ok(c('GET', `/api/users/${mb.id}`)); assert.strictEqual(pc.relation, 'none'); assert.deepStrictEqual(pc.history, []);
    await ok(c('GET', `/api/users/${ma.id}`));
    await ok(b('PUT', '/api/settings', { discoverable: false }));
    await ok(c('GET', `/api/users/${mb.id}`), 404); // hidden when not discoverable
    await ok(b('PUT', '/api/settings', { discoverable: true }));
    const sr = await ok(c('GET', '/api/search?q=Tesfay'));
    assert.strictEqual(sr.users.length, 2);
    assert.strictEqual((await ok(c('GET', '/api/search?q=T'))).users.length, 0);

    // ---- relationships ----
    const add = async (cl, o) => ok(cl('POST', '/api/people', o));
    const dad = await add(a, { name: 'Tesfay Habte', relation: 'parent', anchorId: ma.personId, gender: 'male' });
    const mom = await add(a, { name: 'Selam Gebre', relation: 'parent', anchorId: ma.personId, gender: 'female' });
    const gpa = await add(a, { name: 'Habte Old', relation: 'parent', anchorId: dad.id, gender: 'male' });
    const gma = await add(a, { name: 'Old Wife', relation: 'parent', anchorId: dad.id, gender: 'female' });
    const unc = await add(a, { name: 'Uncle Yosief', relation: 'sibling', anchorId: dad.id, gender: 'male' });
    const cousin = await add(a, { name: 'Cousin Sara', relation: 'child', anchorId: unc.id, gender: 'female' });
    const sis = await add(a, { name: 'Sister Hana', relation: 'sibling', anchorId: ma.personId, gender: 'female' });
    const aunt = await add(a, { name: 'Aunt Mimi', relation: 'spouse', anchorId: unc.id, gender: 'female' });
    const kid = await add(a, { name: 'Nephew Dawit', relation: 'child', anchorId: sis.id, gender: 'male' });
    const rel = async id => (await ok(a('GET', `/api/relationship?a=${ma.personId}&b=${id}`)));
    assert.strictEqual((await rel(dad.id)).label, 'father');
    assert.strictEqual((await rel(gpa.id)).label, 'grandfather');
    assert.strictEqual((await rel(unc.id)).label, 'uncle');
    assert.strictEqual((await rel(cousin.id)).label, '1st cousin');
    assert.strictEqual((await rel(sis.id)).label, 'sister');
    assert.strictEqual((await rel(kid.id)).label, 'nephew');
    assert.strictEqual((await rel(aunt.id)).label, 'wife of your uncle');
    assert.strictEqual((await rel(mom.id)).label, 'mother');
    assert.strictEqual((await ok(a('GET', `/api/relationship?a=${gpa.id}&b=${ma.personId}`))).label, 'grandchild'); // Daniel has no gender set

    // ---- GEDCOM roundtrip ----
    const ged = await ok(a('GET', '/api/gedcom'));
    assert.ok(ged.startsWith('0 HEAD') && ged.includes('1 NAME Cousin /Sara/') && ged.includes('FAM'));
    const before = (await ok(a('GET', '/api/people'))).length;
    await ok(a('POST', '/api/gedcom', { text: 'garbage' }), 400);
    const imp = await ok(c('POST', '/api/gedcom', { text: ged }));
    assert.strictEqual(imp.imported, before);
    const cp = await ok(c('GET', '/api/people'));
    assert.strictEqual(cp.length, before + 1, 'imported tree + c\'s own node');
    const impCousin = cp.find(p => p.name === 'Cousin Sara' || p.name.includes('Sara'));
    const impUncle = cp.find(p => p.name.includes('Yosief'));
    assert.strictEqual(impCousin.fatherId, impUncle.id, 'parent links survive the round trip');
    assert.strictEqual(impUncle.spouseId, cp.find(p => p.name.includes('Mimi')).id, 'spouse links survive');
    // hostile GEDCOM can't create cycles
    const evil = '0 HEAD\n0 @I1@ INDI\n1 NAME A /B/\n0 @I2@ INDI\n1 NAME C /D/\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I2@\n0 @F2@ FAM\n1 HUSB @I2@\n1 CHIL @I1@\n0 TRLR\n';
    await ok(c('POST', '/api/gedcom', { text: evil }));
    const ep = (await ok(c('GET', '/api/people'))).filter(p => p.name === 'A B' || p.name === 'C D');
    assert.ok(!(ep[0].fatherId === ep[1].id && ep[1].fatherId === ep[0].id), 'no parent cycle');

    // ---- onboarding flag + secure cookie ----
    await ok(a('POST', '/api/onboarded'));
    assert.strictEqual((await ok(a('GET', '/api/me'))).onboarded, true);
    const lr = await fetch(`http://localhost:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https' }, body: JSON.stringify({ email: 'a@x.com', password: 'newpassword9' }) });
    assert.ok(/;\s*Secure/.test(lr.headers.get('set-cookie')), 'Secure cookie behind https');
    // account deletion cleans posts
    await ok(a('DELETE', '/api/account'));
    assert.strictEqual((await ok(b('GET', '/api/feed'))).length, 0);
    log('✅ extra tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
