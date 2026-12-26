// Tests: verified-relative badge, invite codes, urgent-alert preferences. node test-v14.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v14-'));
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
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email, extra = {}) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1', ...extra })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c, d, e] = [client(port), client(port), client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com');
    // ---------- invite codes ----------
    const rel = await ok(a('POST', '/api/people', { name: 'Tesfay Gebre', relation: 'child', anchorId: A.personId }));
    const inv = await ok(a('POST', `/api/people/${rel.id}/invite`));
    assert.match(inv.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/, 'eight readable characters');
    assert.strictEqual((await ok(a('POST', `/api/people/${rel.id}/invite`))).code, inv.code, 'the same person keeps the same code');
    const spoken = inv.code.slice(0, 4).toLowerCase() + ' - ' + inv.code.slice(4).toLowerCase();
    const found = await ok(d('GET', '/api/invite-code/' + encodeURIComponent(spoken)));
    assert.strictEqual(found.personName, 'Tesfay Gebre'); assert.strictEqual(found.inviterName, 'Kidist Berhe'); assert.ok(found.token);
    await ok(d('GET', '/api/invite-code/ZZZZZZZZ'), 404);
    await ok(d('GET', '/api/invite-code/abc'), 404);
    // old invites without a code get one
    const oldTok = Object.keys(db.invites)[0]; delete db.invites[oldTok].code;
    assert.ok((await ok(a('POST', `/api/people/${rel.id}/invite`))).code);
    // joining with the token that the code resolved to
    const code = db.invites[oldTok].code;
    const B = await signup(b, 'Tesfay Gebre', 'b@x.com', { invite: oldTok });
    assert.strictEqual(B.personId, rel.id, 'claimed the invited person');
    await ok(d('GET', '/api/invite-code/' + code), 404);   // used codes stop working

    // ---------- verified relatives ----------
    const user = id => db.users.find(u => u.id === id);
    assert.strictEqual(user(B.id).vouches.length, 1, 'the inviter counts as one vouch');
    let info = (await ok(b('GET', '/api/users/' + B.id))).vouch; assert.strictEqual(info.count, 1); assert.strictEqual(info.verified, false);
    assert.strictEqual((await ok(a('GET', '/api/users/' + B.id))).vouch.count, 1);
    // a third relative joins and vouches
    const rel2 = await ok(a('POST', '/api/people', { name: 'Selam Gebre', relation: 'child', anchorId: A.personId }));
    const inv2 = await ok(a('POST', `/api/people/${rel2.id}/invite`));
    const C = await signup(c, 'Selam Gebre', 'c@x.com', { invite: Object.keys(db.invites).find(k => db.invites[k].personId === rel2.id) });
    await ok(c('POST', `/api/users/${B.id}/vouch`));
    info = (await ok(c('GET', '/api/users/' + B.id))).vouch; assert.strictEqual(info.count, 2); assert.strictEqual(info.verified, true); assert.strictEqual(info.mine, true);
    assert.ok(db.notifications.some(n => n.userId === B.id && /verified relative/.test(n.text)), 'told when verified');
    await ok(c('POST', `/api/users/${B.id}/vouch`));   // repeating changes nothing
    assert.strictEqual(user(B.id).vouches.length, 2);
    // the badge reaches ordinary profile and people lists
    assert.strictEqual((await ok(a('GET', '/api/users/' + B.id))).user.relVerified, true);
    assert.strictEqual((await ok(a('GET', '/api/users/' + C.id))).user.relVerified, false, 'one vouch is not enough');
    // the node panel
    const pv = await ok(a('GET', `/api/people/${rel.id}/vouch`)); assert.strictEqual(pv.account, true); assert.strictEqual(pv.verified, true); assert.strictEqual(pv.userId, B.id);
    assert.strictEqual((await ok(a('GET', `/api/people/${A.personId}/vouch`))).self, true);
    // limits and rules
    await ok(c('POST', `/api/users/${C.id}/vouch`), 404);                 // not yourself
    await ok(d('POST', `/api/users/${B.id}/vouch`), 401);                 // signed out
    const D = await signup(d, 'Stranger Dan', 'd@x.com');
    await ok(d('POST', `/api/users/${B.id}/vouch`), 404);                 // other family
    await ok(d('GET', `/api/people/${rel.id}/vouch`), 404);
    // withdrawing removes the badge
    await ok(c('DELETE', `/api/users/${B.id}/vouch`));
    assert.strictEqual((await ok(a('GET', '/api/users/' + B.id))).user.relVerified, false);
    // a suspended or unverified voucher does not count
    await ok(c('POST', `/api/users/${B.id}/vouch`)); assert.strictEqual(server.ctx.relVerified(user(B.id)), true);
    user(C.id).suspended = true; assert.strictEqual(server.ctx.relVerified(user(B.id)), false, 'suspended voucher'); user(C.id).suspended = false;
    user(C.id).verified = false; assert.strictEqual(server.ctx.relVerified(user(B.id)), false, 'unconfirmed email'); user(C.id).verified = true;
    // unconfirmed accounts cannot vouch
    const U = client(port); await ok(U('POST', '/api/signup', { name: 'Unconfirmed', email: 'u@x.com', password: 'password1' }));
    await ok(U('POST', `/api/users/${B.id}/vouch`), 403);
    // daily limit
    user(C.id).vouchTimes = Array.from({ length: 20 }, () => Date.now());
    await ok(c('POST', `/api/users/${A.id}/vouch`), 429);
    await ok(c('POST', `/api/users/${B.id}/vouch`));   // already vouched: still fine
    // brute forcing codes is slowed down (last, because it blocks this test's own address afterwards)
    let limited = 0; for (let i = 0; i < 20; i++) { const r = await d('GET', '/api/invite-code/QQQQQQQ' + i); if (r.status === 429) limited++; }
    assert.ok(limited >= 5, 'rate limited');
    // urgent alerts ignore the family-activity switch
    const prefs = server.ctx.notifPref(B.id, 'emergency'); assert.ok(prefs.app && prefs.push);
    console.log = log; console.log('✅ v14 trust and invite tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
