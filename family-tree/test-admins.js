// Tests: several administrators in ADMIN_EMAIL. node test-admins.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-admins-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() };
  };
}
server.listen(0, async () => {
  const port = server.address().port, ctx = server.ctx, db = ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c, d] = [client(port), client(port), client(port), client(port)];
    await signup(a, 'Admin One', 'one@x.com'); await signup(b, 'Admin Two', 'two@x.com');
    const C = await signup(c, 'Regular Rita', 'rita@x.com'); await signup(d, 'Reporter Rahel', 'rahel@x.com');

    process.env.ADMIN_EMAIL = ' One@x.com , two@x.com;  ';
    assert.deepStrictEqual(ctx.adminEmails(), ['one@x.com', 'two@x.com']);
    assert.strictEqual((await ok(a('GET', '/api/me'))).admin, true);
    assert.strictEqual((await ok(b('GET', '/api/me'))).admin, true);
    assert.strictEqual((await ok(c('GET', '/api/me'))).admin, false);
    for (const cl of [a, b]) await ok(cl('GET', '/api/admin/reports'));
    await ok(c('GET', '/api/admin/reports'), 403);
    await ok(c('GET', '/api/admin/metrics'), 403);
    await ok(a('GET', '/api/admin/metrics'));

    // a report alerts every administrator, not only the first
    await ok(d('POST', '/api/report', { userId: C.id, reason: 'spam' }));
    for (const email of ['one@x.com', 'two@x.com']) {
      const u = db.users.find(x => x.email === email);
      assert.ok((db.notifications || []).some(n => n.userId === u.id && n.type === 'moderation'), 'admin alerted: ' + email);
    }
    assert.ok(!(db.notifications || []).some(n => n.userId === C.id && n.type === 'moderation'), 'a regular account is not alerted');

    // administrators cannot suspend each other
    const two = db.users.find(x => x.email === 'two@x.com');
    await ok(d('POST', '/api/report', { userId: two.id, reason: 'testing' }));
    const rep = db.reports.find(r => r.targetId === two.id);
    await ok(a('POST', `/api/admin/reports/${rep.id}/resolve`, { action: 'suspend' }), 400);
    assert.ok(!two.suspended);

    // a lookalike address is not an administrator; empty setting means none
    process.env.ADMIN_EMAIL = 'one@x.com.evil.com';
    assert.strictEqual((await ok(a('GET', '/api/me'))).admin, false);
    process.env.ADMIN_EMAIL = '';
    assert.deepStrictEqual(ctx.adminEmails(), []);
    await ok(a('GET', '/api/admin/reports'), 403);
    console.log = log; console.log('✅ multiple administrator tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
