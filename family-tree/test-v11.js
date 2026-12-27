// Tests: chat photos, reactions and search. node test-v11.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v11-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  const fn = async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : await r.text() };
  };
  fn.get = async url => { const r = await fetch(`http://localhost:${port}${url}`, { headers: { cookie } }); return { status: r.status }; };
  return fn;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); const me = await ok(c('GET', '/api/me')); await ok(c('POST', '/api/onboarded', {})); return me; };
  try {
    const [a, b, c] = [client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');
    await ok(b('PUT', '/api/settings', { discoverable: true }));
    const conn = await ok(a('POST', '/api/connections', { toUserId: B.id, kind: 'friend' })); await ok(b('POST', `/api/connections/${conn.id}/accept`));

    // photo in a direct chat
    await ok(a('POST', `/api/messages/${B.id}`, { photo: 'data:image/png;base64,AAAA' }), 400);
    const m1 = await ok(a('POST', `/api/messages/${B.id}`, { text: 'Look at grandmother in Keren', photo: PNG }));
    assert.ok(/^\/api\/photos\//.test(m1.photo));
    assert.strictEqual((await b.get(m1.photo)).status, 200, 'the other person can see it');
    assert.strictEqual((await c.get(m1.photo)).status, 404, 'a stranger cannot');
    const photoOnly = await ok(a('POST', `/api/messages/${B.id}`, { photo: PNG })); assert.ok(photoOnly.photo && !photoOnly.text);
    const thread = await ok(b('GET', `/api/messages/${A.id}`)); assert.ok(thread.some(m => m.photo) && thread[0].reacts);

    // reactions
    let r = await ok(b('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '❤️' })); assert.deepStrictEqual(r, { counts: { '❤️': 1 }, mine: '❤️' });
    r = await ok(a('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '❤️' })); assert.strictEqual(r.counts['❤️'], 2);
    r = await ok(b('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '🙏' })); assert.deepStrictEqual(r.counts, { '❤️': 1, '🙏': 1 }, 'one reaction per person');
    r = await ok(b('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '🙏' })); assert.deepStrictEqual(r, { counts: { '❤️': 1 }, mine: null }, 'tap again to take it back');
    await ok(b('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '💣' }), 400);
    await ok(c('POST', '/api/chat/react', { kind: 'dm', id: m1.id, emoji: '👍' }), 404);

    // search
    const hits = await ok(a('GET', '/api/chat/search?q=' + encodeURIComponent('grandmother'))); assert.strictEqual(hits.length, 1); assert.strictEqual(hits[0].name, 'Tesfay Gebre');
    assert.strictEqual((await ok(c('GET', '/api/chat/search?q=grandmother'))).length, 0, 'you only search your own conversations');
    assert.deepStrictEqual(await ok(a('GET', '/api/chat/search?q=g')), []);

    // group chat photo + reaction + cleanup
    const g = await ok(a('POST', '/api/groups', { name: 'Keren friends', description: '', privacy: 'public' }));
    await ok(b('POST', `/api/groups/${g.id}/join`, {}));
    const gm = await ok(a('POST', `/api/groups/${g.id}/messages`, { text: 'Photo from the market', photo: PNG }));
    assert.strictEqual((await b.get(gm.photo)).status, 200); assert.strictEqual((await c.get(gm.photo)).status, 404);
    const gr = await ok(b('POST', '/api/chat/react', { kind: 'group', id: gm.id, emoji: '👍' })); assert.strictEqual(gr.counts['👍'], 1);
    await ok(c('POST', '/api/chat/react', { kind: 'group', id: gm.id, emoji: '👍' }), 404);
    assert.strictEqual((await ok(a('GET', `/api/chat/search?q=market`))).filter(x => x.kind === 'group').length, 1);
    const file = db.groupMessages.find(m => m.id === gm.id).photo; assert.ok(file);
    await ok(a('DELETE', `/api/groups/${g.id}/messages/${gm.id}`));
    assert.ok(!(await server.ctx.files.get(file)), 'the photo file is deleted with the message');

    // deleting an account removes its chat photos
    const dmFile = db.messages.find(m => m.id === m1.id).photo;
    await ok(a('DELETE', '/api/account', { password: 'password1' }));
    assert.ok(!(await server.ctx.files.get(dmFile)), 'chat photos are removed with the account');
    log('✅ v11 tests passed');
  } catch (err) { console.error('❌', err); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
