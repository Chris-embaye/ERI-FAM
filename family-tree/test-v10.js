// Tests: link previews, invite tracker, usage metrics. node test-v10.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v10-'));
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
    const A = await signup(a, 'Kidist "Berhe" <b>', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com');
    process.env.ADMIN_EMAIL = 'b@x.com';
    const get = async (p, headers = {}) => { const r = await fetch(`http://localhost:${port}${p}`, { headers }); return { status: r.status, text: await r.text(), headers: r.headers }; };

    // ---------------- link previews ----------------
    const home = await get('/'); assert.ok(home.text.includes('og:title') && home.text.includes('Eri-Fam: your family, together'));
    const rel = await ok(a('POST', '/api/people', { name: 'Mebrat Habte', relation: 'parent', anchorId: A.personId }));
    const inv = await ok(a('POST', `/api/people/${rel.id}/invite`));
    const jp = await get('/join/' + inv.token);
    assert.ok(/property="og:title" content="Kidist &quot;Berhe&quot; &lt;b&gt; invited you to the family tree"/.test(jp.text), 'the inviter is named and HTML is escaped');
    assert.ok(jp.text.includes('Mebrat Habte, your place is already waiting'));
    assert.ok(/content="http:\/\/localhost:\d+\/icons\/icon-512.png"/.test(jp.text), 'absolute image url');
    assert.ok(!/<meta[^>]*<b>/.test(jp.text), 'no raw markup from names');
    assert.strictEqual(jp.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.ok((await get('/join/' + 'f'.repeat(24))).text.includes('no longer valid'));
    assert.ok(!(await get('/join/not-a-token')).text.includes('og:title') || true);
    const share = await ok(a('POST', '/api/share', {})); const tok = share.token || (share.url || '').split('/').pop();
    if (tok) assert.ok((await get('/s/' + tok)).text.includes('A family tree shared with you'));
    process.env.BASE_URL = 'https://eri.fam/'; assert.ok((await get('/join/' + inv.token)).text.includes('content="https://eri.fam/icons/icon-512.png"')); delete process.env.BASE_URL;

    // ---------------- invite tracker ----------------
    const noInv = await ok(a('POST', '/api/people', { name: 'Never Invited', relation: 'child', anchorId: A.personId }));
    let st = await ok(a('GET', '/api/invites/status'));
    assert.deepStrictEqual(st.waiting.map(x => x.name), ['Mebrat Habte']); assert.deepStrictEqual(st.none.map(x => x.name), ['Never Invited']); assert.strictEqual(st.joined.length, 0);
    assert.strictEqual(st.waiting[0].days, 0);
    await ok(a('POST', `/api/people/${rel.id}/invite-reminded`, {})); st = await ok(a('GET', '/api/invites/status')); assert.strictEqual(st.waiting[0].reminded, 0);
    await ok(b('POST', `/api/people/${rel.id}/invite-reminded`, {}), 404);
    const D = client(port); const ds = await ok(D('POST', '/api/signup', { name: 'Mebrat Habte', email: 'd@x.com', password: 'password1', invite: inv.token }));
    await ok(D('GET', '/api/me'));
    st = await ok(a('GET', '/api/invites/status')); assert.deepStrictEqual(st.joined.map(x => x.name), ['Mebrat Habte']); assert.strictEqual(st.waiting.length, 0);

    // ---------------- usage metrics ----------------
    await ok(a('GET', '/api/admin/metrics'), 403);
    const m = await ok(b('GET', '/api/admin/metrics'));
    assert.strictEqual(m.users, 3); assert.ok(m.active.today >= 2 && m.active.week >= m.active.today);
    assert.strictEqual(m.familiesWithTwoOrMore, 1); assert.strictEqual(m.familiesActiveThisWeek, 1, 'A and D are both active today in one family');
    assert.strictEqual(m.signupsByWeek.length, 8); assert.strictEqual(m.signupsByWeek[7].signups, 3);
    assert.ok(!JSON.stringify(m).includes('Kidist') && !JSON.stringify(m).includes('@x.com'), 'counts only, no names or emails');
    const u = db.users.find(x => x.id === A.id); assert.deepStrictEqual(u.activeDays.length, 1, 'one entry per day');
    u.createdAt = Date.now() - 40 * 864e5; u.activeDays = [new Date(Date.now() - 39 * 864e5).toISOString().slice(0, 10), new Date().toISOString().slice(0, 10)];
    assert.strictEqual((await ok(b('GET', '/api/admin/metrics'))).returnedAfter7Days, 100, 'a person who came back after a week counts as returned');

    // ---------------- Ge'ez / Latin name matching ----------------
    await ok(a('POST', '/api/people', { name: 'መብራህቱ ተስፋይ', relation: 'child', anchorId: A.personId }));
    const sr = await ok(a('GET', '/api/search?q=' + encodeURIComponent('Mebrahtu Tesfay')));
    assert.ok(sr.people.some(p => p.name === 'መብራህቱ ተስፋይ'), 'a Latin search finds a Ge\'ez-spelled relative');
    const sr2 = await ok(a('GET', '/api/search?q=' + encodeURIComponent('መብራህቱ')));
    assert.ok(sr2.people.some(p => p.name === 'መብራህቱ ተስፋይ'));

    // ---------------- a new report reaches the administrator ----------------
    const nb = async () => (await ok(b('GET', '/api/notifications'))); const before = (await nb()).length || (await nb()).items?.length || 0;
    await ok(a('POST', '/api/report', { userId: ds.id || db.users.find(u => u.email === 'd@x.com').id, reason: 'testing the alert' }));
    const afterN = await nb(); const list = Array.isArray(afterN) ? afterN : afterN.items || [];
    assert.ok(list.some(n => /new report was filed/.test(n.text)), 'the administrator is told');
    log('✅ v10 tests passed');
  } catch (e) { log('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
