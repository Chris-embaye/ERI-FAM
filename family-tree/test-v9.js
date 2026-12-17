// Tests: place communities, voice notes, and Who-is-this photos. node test-v9.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v9-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  const fn = async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : await r.text() };
  };
  fn.raw = async (url, buf, type = 'application/octet-stream') => { const r = await fetch(`http://localhost:${port}${url}`, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: buf }); return { status: r.status, data: await r.json() }; };
  fn.get = async url => { const r = await fetch(`http://localhost:${port}${url}`, { headers: { cookie } }); return { status: r.status, type: r.headers.get('content-type'), len: Buffer.from(await r.arrayBuffer()).length }; };
  return fn;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c] = [client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');

    // ---------------- place communities ----------------
    assert.deepStrictEqual(await ok(a('GET', '/api/places/communities?q=a')), []);
    const found = await ok(a('GET', '/api/places/communities?q=Keren'));
    assert.ok(found.length && found.some(p => /Keren/.test(p.name) && p.countryCode === 'ER'), 'Keren is found');
    const keren = found.find(p => p.name === 'Keren' && p.countryCode === 'ER') || found[0];
    assert.strictEqual(keren.groupId, null); assert.strictEqual(keren.members, 0);
    await ok(a('POST', '/api/places/community', { name: 'Not A Real Place', countryCode: 'ER' }), 400);
    const g1 = await ok(a('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode }));
    assert.strictEqual(g1.created, true); assert.strictEqual(g1.memberCount, 1);
    const g2 = await ok(b('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode }));
    assert.strictEqual(g2.id, g1.id); assert.strictEqual(g2.created, false); assert.strictEqual(g2.memberCount, 2);
    assert.ok((await ok(a('GET', '/api/notifications'))).some(n => /joined/.test(n.text)), 'the owner is told');
    const again = await ok(b('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode })); assert.strictEqual(again.memberCount, 2);   // idempotent
    const after = await ok(c('GET', '/api/places/communities?q=Keren')).then(l => l.find(p => p.groupId === g1.id));
    assert.ok(after && after.members === 2 && after.joined === false);
    const grp = await ok(b('GET', `/api/groups/${g1.id}`)); assert.strictEqual(grp.memberCount, 2); assert.strictEqual(grp.privacy, 'public');
    // suggestions come from hometown and history
    await ok(c('PUT', '/api/settings/all', { hometown: 'Keren', country: 'ER' }));
    const sug = await ok(c('GET', '/api/places/suggested'));
    assert.ok(sug.some(p => p.groupId === g1.id), 'hometown is suggested with its community');
    // unverified accounts cannot create communities
    db.users.find(u => u.id === C.id).verified = false;
    await ok(c('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode }), 403);
    db.users.find(u => u.id === C.id).verified = true;

    await ok(a('DELETE', `/api/groups/${g1.id}`), 400);                                        // a community with members cannot be deleted by its first member
    assert.strictEqual((await ok(a('GET', `/api/groups/${g1.id}`))).place, true);

    // ---------------- voice notes ----------------
    const WEBM = Buffer.concat([Buffer.from([0x1A, 0x45, 0xDF, 0xA3]), Buffer.alloc(2000, 7)]);
    const bad = await a.raw('/api/upload/audio', Buffer.from('this is not audio at all, just some text')); assert.strictEqual(bad.status, 400);
    const big = await a.raw('/api/upload/audio', Buffer.concat([WEBM, Buffer.alloc(5.2e6)])); assert.strictEqual(big.status, 413);
    const up = await a.raw('/api/upload/audio', WEBM, 'audio/webm'); assert.strictEqual(up.status, 200); assert.ok(/^\/api\/audio\/[0-9a-f]+\.weba$/.test(up.data.url));
    assert.strictEqual((await a.get(up.data.url)).status, 200, 'the uploader can hear it before sending');
    assert.strictEqual((await b.get(up.data.url)).status, 404, 'nobody else can');
    // a direct message with only a recording (A and B must be connected or in one tree: connect them)
    await ok(b('PUT', '/api/settings', { discoverable: true })); const conn = await ok(a('POST', '/api/connections', { toUserId: B.id, kind: 'friend' })); await ok(b('POST', `/api/connections/${conn.id}/accept`));
    const dm = await ok(a('POST', `/api/messages/${B.id}`, { audio: up.data.file, audioDur: 12.4 }));
    assert.strictEqual(dm.text, ''); assert.strictEqual(dm.audio.dur, 12); assert.strictEqual(dm.audio.url, up.data.url);
    await ok(a('POST', `/api/messages/${B.id}`, { audio: up.data.file }), 400);                       // a recording is used once
    await ok(a('POST', `/api/messages/${B.id}`, { text: '' }), 400);                                  // still refuses empty
    assert.strictEqual((await b.get(up.data.url)).status, 200, 'the recipient can hear it');
    assert.strictEqual((await c.get(up.data.url)).status, 404, 'a third person cannot');
    const thread = await ok(b('GET', `/api/messages/${A.id}`)); assert.ok(thread[0].audio && thread[0].audio.dur === 12);
    const chats = await ok(b('GET', '/api/chats')); assert.strictEqual(chats[0].last.text, 'Voice message');
    // group chat voice message
    const up2 = await a.raw('/api/upload/audio', WEBM, 'audio/webm');
    const gm = await ok(a('POST', `/api/groups/${g1.id}/messages`, { audio: up2.data.file, audioDur: 3 })); assert.ok(gm.audio);
    assert.strictEqual((await b.get(up2.data.url)).status, 200, 'group members can hear it');
    assert.strictEqual((await c.get(up2.data.url)).status, 404, 'non-members cannot');
    await ok(a('DELETE', `/api/groups/${g1.id}/messages/${gm.id}`)); assert.strictEqual((await a.get(up2.data.url)).status, 404, 'deleting the message removes the file');
    // a voice story (post)
    const up3 = await a.raw('/api/upload/audio', WEBM, 'audio/webm');
    const post = await ok(a('POST', '/api/posts', { audio: up3.data.file, audioDur: 40, audience: 'public' })); assert.ok(post.audio && post.audio.dur === 40 && post.text === '');
    assert.strictEqual((await c.get(up3.data.url)).status, 200, 'a public voice post can be heard by anyone signed in');
    await ok(a('DELETE', `/api/posts/${post.id}`)); assert.strictEqual((await c.get(up3.data.url)).status, 404);
    // deleting an account removes its recordings
    const up4 = await b.raw('/api/upload/audio', WEBM, 'audio/webm'); await ok(b('POST', `/api/messages/${A.id}`, { audio: up4.data.file }));
    const stored = db.messages.find(m => m.audio && m.audio.file === up4.data.file); assert.ok(stored);
    await ok(b('DELETE', '/api/account', { password: 'password1' }));
    assert.ok(!db.messages.some(m => m.audio && m.audio.file === up4.data.file));
    assert.strictEqual((await a.get(up4.data.url)).status, 404);

    // ---------------- Who is this? ----------------
    const D = client(port);                                    // D joins A's family through an invite
    const dRel = await ok(a('POST', '/api/people', { name: 'Hana Berhe', relation: 'child', anchorId: A.personId }));
    const inv = await ok(a('POST', `/api/people/${dRel.id}/invite`));
    const dSign = await ok(D('POST', '/api/signup', { name: 'Hana Berhe', email: 'd@x.com', password: 'password1', invite: inv.token }));
    await ok(D('POST', '/api/verify', { token: dSign.devToken })); await ok(D('POST', '/api/onboarded', {}));
    await ok(a('POST', '/api/mystery', { caption: 'no photo' }), 400);
    await ok(a('POST', '/api/mystery', { photo: 'data:image/png;base64,AAAA' }), 400);
    const my = await ok(a('POST', '/api/mystery', { photo: PNG, caption: 'Wedding in Asmara', year: 1974, place: 'Asmara' }));
    assert.strictEqual(my.status, 'open'); assert.strictEqual(my.year, 1974); assert.strictEqual(my.mine, true);
    assert.deepStrictEqual(await ok(D('GET', '/api/mystery/count')), { open: 1 });
    assert.deepStrictEqual(await ok(a('GET', '/api/mystery/count')), { open: 0 }, 'your own photo does not count as a request for you');
    assert.strictEqual((await ok(D('GET', '/api/mystery'))).length, 1);
    assert.strictEqual((await ok(c('GET', '/api/mystery'))).length, 0, 'a stranger sees nothing');
    assert.strictEqual((await D.get(my.photo)).status, 200, 'relatives can see the photo');
    assert.strictEqual((await c.get(my.photo)).status, 404, 'strangers cannot');
    await ok(c('POST', `/api/mystery/${my.id}/guess`, { name: 'Anyone' }), 404);
    let m1 = await ok(D('POST', `/api/mystery/${my.id}/guess`, { name: 'Aunt Selam', note: 'She wore that scarf' }));
    assert.strictEqual(m1.guesses.length, 1); assert.strictEqual(m1.guesses[0].votes, 1);
    assert.ok((await ok(a('GET', '/api/notifications'))).some(n => /Aunt Selam/.test(n.text)), 'the author is told');
    await ok(D('POST', `/api/mystery/${my.id}/guess`, { name: 'x' }), 400);
    m1 = await ok(a('POST', `/api/mystery/${my.id}/guess`, { name: 'aunt selam' }));                     // the same name is an agreement
    assert.strictEqual(m1.guesses.length, 1); assert.strictEqual(m1.guesses[0].votes, 2);
    const gid = m1.guesses[0].id;
    m1 = await ok(a('POST', `/api/mystery/${my.id}/vote`, { guessId: gid })); assert.strictEqual(m1.guesses[0].votes, 1);   // toggles off
    await ok(D('POST', `/api/mystery/${my.id}/solve`, { guessId: gid }), 404);                              // only the author confirms
    const solved = await ok(a('POST', `/api/mystery/${my.id}/solve`, { guessId: gid, personId: dRel.id }));
    assert.strictEqual(solved.status, 'solved'); assert.strictEqual(solved.solved.name, 'Aunt Selam'); assert.strictEqual(solved.solved.personId, dRel.id);
    assert.ok(db.memories.some(x => x.personId === dRel.id && x.photo && x.photo !== my.photo.split('/').pop() && /Wedding/.test(x.text)), 'the photo became a memory (a copy)');
    assert.ok((await ok(D('GET', '/api/notifications'))).some(n => /confirmed the name/.test(n.text)), 'helpers are thanked');
    assert.strictEqual((await ok(D('GET', '/api/mystery'))).length, 0); assert.strictEqual((await ok(D('GET', '/api/mystery?status=solved'))).length, 1);
    await ok(D('POST', `/api/mystery/${my.id}/guess`, { name: 'Too late' }), 400);
    await ok(a('POST', `/api/mystery/${my.id}/reopen`, {})); assert.strictEqual((await ok(D('GET', '/api/mystery'))).length, 1);
    // limits: only 5 photos waiting at a time
    for (let i = 0; i < 4; i++) await ok(a('POST', '/api/mystery', { photo: PNG, caption: 'more ' + i }));
    await ok(a('POST', '/api/mystery', { photo: PNG, caption: 'sixth' }), 400);
    // blocked people do not see each other's photos or guesses
    await ok(D('POST', `/api/block/${A.id}`, {})); assert.strictEqual((await ok(D('GET', '/api/mystery'))).length, 0); await ok(D('DELETE', `/api/block/${A.id}`));
    // deleting removes the file; deleting an account removes its photos and guesses
    await ok(a('DELETE', `/api/mystery/${my.id}`)); assert.strictEqual((await a.get(my.photo)).status, 404);
    const other = (await ok(a('GET', '/api/mystery')))[0];
    await ok(D('POST', `/api/mystery/${other.id}/guess`, { name: 'Somebody' }));
    await ok(D('DELETE', '/api/account', { password: 'password1' }));
    assert.strictEqual((await ok(a('GET', '/api/mystery')))[0].guesses.length, 0, 'a deleted account takes its guesses with it');

    // @@MORE@@
    log('✅ v9 tests passed');
  } catch (e) { log('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
