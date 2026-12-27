// Regression tests for the security review of the v9 code. node test-sec.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-sec-'));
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
  fn.raw = async (url, buf, type = 'application/octet-stream') => { const r = await fetch(`http://localhost:${port}${url}`, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: buf }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
  fn.get = async (url, headers = {}) => { const r = await fetch(`http://localhost:${port}${url}`, { headers: { cookie, ...headers } }); return { status: r.status, len: Buffer.from(await r.arrayBuffer()).length }; };
  return fn;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const WEBM = Buffer.concat([Buffer.from([0x1A, 0x45, 0xDF, 0xA3]), Buffer.alloc(2000, 7)]);
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); const me = await ok(c('GET', '/api/me')); await ok(c('POST', '/api/onboarded', {})); return me; };
  try {
    const [a, b, c] = [client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');

    // 1. a place community stays public, so nobody walks into a private one
    const found = await ok(a('GET', '/api/places/communities?q=Keren'));
    const keren = found.find(p => p.name === 'Keren' && p.countryCode === 'ER') || found[0];
    const g = await ok(a('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode, region: keren.region }));
    await ok(a('PUT', `/api/groups/${g.id}`, { privacy: 'private' }));
    assert.strictEqual(db.groups.find(x => x.id === g.id).privacy, 'public', 'place communities cannot be made private');
    db.groups.find(x => x.id === g.id).privacy = 'private';   // simulate older data
    await ok(b('POST', '/api/places/community', { name: keren.name, countryCode: keren.countryCode, region: keren.region }), 403);
    assert.ok(!db.groups.find(x => x.id === g.id).members.includes(B.id));
    db.groups.find(x => x.id === g.id).privacy = 'public';

    // 8. two places with the same name in different regions are different communities
    const santa = (await ok(a('GET', '/api/places/communities?q=Santa Cruz'))).filter(p => p.countryCode === 'PH');
    if (santa.length >= 2 && santa[0].region !== santa[1].region) {
      const x = await ok(a('POST', '/api/places/community', { name: santa[0].name, countryCode: 'PH', region: santa[0].region }));
      const y = await ok(a('POST', '/api/places/community', { name: santa[1].name, countryCode: 'PH', region: santa[1].region }));
      assert.notStrictEqual(x.id, y.id);
    }

    // 2. a voice note cannot be fetched after a block
    await ok(b('PUT', '/api/settings', { discoverable: true }));
    const conn = await ok(a('POST', '/api/connections', { toUserId: B.id, kind: 'friend' })); await ok(b('POST', `/api/connections/${conn.id}/accept`));
    const up = await a.raw('/api/upload/audio', WEBM, 'audio/webm'); assert.strictEqual(up.status, 200);
    await ok(a('POST', `/api/messages/${B.id}`, { audio: up.data.file }));
    assert.strictEqual((await b.get(up.data.url)).status, 200);
    await ok(a('POST', `/api/block/${B.id}`, {}));
    assert.strictEqual((await b.get(up.data.url)).status, 404, 'a blocked person can no longer download the recording');
    await ok(a('DELETE', `/api/block/${B.id}`));
    // a range larger than the file returns the whole file, not an error
    const up1 = await a.raw('/api/upload/audio', WEBM, 'audio/webm');
    assert.strictEqual((await a.get(up1.data.url, { range: 'bytes=-99999999' })).status, 206);

    // 3. uploads arriving in parallel still respect the cap of 30
    const before = db.uploads.filter(u => u.userId === C.id).length; assert.strictEqual(before, 0);
    const results = await Promise.all(Array.from({ length: 45 }, () => c.raw('/api/upload/audio', WEBM, 'audio/webm')));
    const accepted = results.filter(r => r.status === 200).length, refused = results.filter(r => r.status === 429).length;
    assert.ok(accepted <= 30, 'accepted ' + accepted); assert.ok(refused >= 15, 'refused ' + refused);
    assert.ok(db.uploads.filter(u => u.userId === C.id).length <= 30);

    // 4. a message refused for going too fast does not eat the recording
    const conn2 = await ok(a('POST', '/api/connections', { toUserId: B.id, kind: 'friend' })); await ok(b('POST', `/api/connections/${conn2.id}/accept`));
    const up2 = await a.raw('/api/upload/audio', WEBM, 'audio/webm');
    for (let i = 0; i < 30; i++) db.messages.push({ id: 'f' + i, from: A.id, to: B.id, text: 'x', ts: Date.now(), read: true });
    await ok(a('POST', `/api/messages/${B.id}`, { audio: up2.data.file }), 429);
    assert.ok(db.uploads.some(u => u.file === up2.data.file), 'the recording is still waiting to be used');
    db.messages = db.messages.filter(m => !String(m.id).startsWith('f'));

    // 5. deleting a "Who is this?" photo does not give back the daily limit
    const d = client(port); const D = await signup(d, 'Daniel Habte', 'd@x.com');
    let made = 0, last;
    for (let i = 0; i < 12; i++) { const r = await d('POST', '/api/mystery', { photo: PNG, caption: 'p' + i }); if (r.status === 200) { made++; await ok(d('DELETE', `/api/mystery/${r.data.id}`)); } else { last = r.status; break; } }
    assert.strictEqual(last, 429, 'the daily limit still applies after deleting'); assert.ok(made <= 10, 'made ' + made);

    // 6. a photo can only be confirmed once, and reopening respects the limit of 5
    const e = client(port); await signup(e, 'Eden Tesfu', 'e@x.com');
    const m1 = await ok(e('POST', '/api/mystery', { photo: PNG, caption: 'one' }));
    await ok(e('POST', `/api/mystery/${m1.id}/solve`, { name: 'Grandfather' }));
    await ok(e('POST', `/api/mystery/${m1.id}/solve`, { name: 'Someone else' }), 400);
    for (let i = 0; i < 5; i++) await ok(e('POST', '/api/mystery', { photo: PNG, caption: 'n' + i }));
    await ok(e('POST', `/api/mystery/${m1.id}/reopen`, {}), 400);

    log('✅ security regression tests passed');
  } catch (err) { console.error('❌', err); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
