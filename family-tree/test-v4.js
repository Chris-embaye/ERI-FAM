// Tests: undo (delete + merge), share link, account security, moderation, digest, village discovery. node test-v4.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v4-'));
process.env.ADMIN_EMAIL = 'admin@x.com';
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  const f = async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  f.cookie = () => cookie;
  return f;
}
server.listen(0, async () => {
  const port = server.address().port, ctx = server.ctx, db = ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email, extra = {}) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1', ...extra })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, adm] = [client(port), client(port), client(port)];
    const ma = await signup(a, 'Kidist Berhe', 'k@x.com'), mb = await signup(b, 'Tesfay Gebre', 't@x.com'), madm = await signup(adm, 'Admin', 'admin@x.com');
    assert.strictEqual(ma.admin, false); assert.strictEqual(madm.admin, true); assert.strictEqual(ma.digest, true);

    // ---- village / region of origin ----
    await ok(a('PUT', '/api/settings', { discoverable: true, city: 'Oslo', village: 'Adi Keih', region: 'Debub' }));
    await ok(b('PUT', '/api/settings', { discoverable: true, city: 'Dallas', village: 'Adi Keyh', region: 'Debub' }));
    await ok(a('GET', '/api/discover?kind=origin'), 400);
    const found = await ok(b('GET', '/api/discover?kind=origin&q=' + encodeURIComponent('Adi Keih')));
    assert.ok(found.some(r => r.user.name === 'Kidist Berhe'), 'found by village');
    assert.ok(!found.some(r => r.user.name === 'Tesfay Gebre'), 'not yourself');
    const sug = await ok(b('GET', '/api/suggestions'));
    assert.ok(sug.some(s => s.user.name === 'Kidist Berhe'), 'suggested for the same village');
    const pp = await ok(a('POST', '/api/people', { name: 'Habte Berhe', relation: 'parent', anchorId: ma.personId, gender: 'male', village: 'Senafe', region: 'Debub' }));
    assert.strictEqual(pp.village, 'Senafe');

    // ---- undo a delete ----
    const mom = await ok(a('POST', '/api/people', { name: 'Letebrhan', relation: 'parent', anchorId: ma.personId, gender: 'female' }));
    await ok(a('POST', `/api/people/${mom.id}/memories`, { text: 'Her coffee ceremony' }));
    const before = await ok(a('GET', '/api/people'));
    const del = await ok(a('DELETE', `/api/people/${mom.id}`));
    assert.ok(del.undo, 'delete returns an undo id');
    let after = await ok(a('GET', '/api/people'));
    assert.strictEqual(after.length, before.length - 1);
    assert.strictEqual(after.find(p => p.id === ma.personId).motherId, null);
    const trash = await ok(a('GET', '/api/trash'));
    assert.ok(trash.some(t => t.id === del.undo && t.kind === 'person' && t.label === 'Letebrhan'));
    await ok(b('GET', '/api/trash').then(r => ({ status: r.status, data: r.data })));
    assert.strictEqual((await ok(b('GET', '/api/trash'))).length, 0, 'other trees do not see it');
    await ok(b('POST', `/api/trash/${del.undo}/restore`), 404);
    await ok(a('POST', `/api/trash/${del.undo}/restore`));
    after = await ok(a('GET', '/api/people'));
    assert.strictEqual(after.length, before.length);
    assert.strictEqual(after.find(p => p.id === ma.personId).motherId, mom.id, 'child link restored');
    assert.ok(after.find(p => p.id === mom.id).spouseId, 'spouse link restored');
    assert.ok((await ok(a('GET', `/api/people/${mom.id}/memories`))).some(m => m.text === 'Her coffee ceremony'), 'memories restored');
    await ok(a('POST', `/api/trash/${del.undo}/restore`), 404);

    // ---- undo a merge ----
    const d1 = await ok(a('POST', '/api/people', { name: 'Berhe Weldu', relation: 'child', anchorId: mom.id, gender: 'male', birthYear: 1930 }));
    const d2 = await ok(a('POST', '/api/people', { name: 'Berhe Weldu', relation: 'child', anchorId: pp.id, gender: 'male', birthPlace: 'Asmara' }));
    const snap = (await ok(a('GET', '/api/people'))).length;
    const merged = await ok(a('POST', '/api/people/merge', { keepId: d1.id, removeId: d2.id }));
    assert.ok(merged.undo);
    assert.strictEqual((await ok(a('GET', '/api/people'))).length, snap - 1);
    await ok(a('POST', `/api/trash/${merged.undo}/restore`));
    const pe = await ok(a('GET', '/api/people'));
    assert.strictEqual(pe.length, snap, 'duplicate is back');
    assert.ok(pe.some(p => p.id === d2.id), 'the removed person has their id again');

    // ---- trash expires after 30 days ----
    const t2 = await ok(a('DELETE', `/api/people/${d2.id}`));
    db.trash.find(e => e.id === t2.undo).ts = Date.now() - 31 * 864e5;
    assert.strictEqual((await ok(a('GET', '/api/trash'))).filter(t => t.id === t2.undo).length, 0, 'hidden once expired');
    assert.strictEqual(ctx.trash.purge(), 1);
    await ok(a('POST', `/api/trash/${t2.undo}/restore`), 404);

    // ---- share link ----
    assert.strictEqual((await ok(a('GET', '/api/share'))).token, null);
    const { token } = await ok(a('POST', '/api/share'));
    assert.ok(/^[a-f0-9]{32}$/.test(token));
    assert.strictEqual((await ok(a('POST', '/api/share'))).token, token, 'one link per tree');
    const anon = client(port);
    const shared = await ok(anon('GET', `/api/shared/${token}`));
    assert.strictEqual(shared.sharedBy, 'Kidist Berhe');
    assert.ok(shared.people.length >= 3);
    const dump = JSON.stringify(shared);
    for (const secret of ['Asmara', 'Senafe', 'notes', 'birthMonth', 'claimedBy', 'photo', 'village']) assert.ok(!dump.includes(secret), 'share leaks ' + secret);
    assert.ok(shared.people.every(p => p.birthYear == null || p.deathYear), 'living people show no birth year');
    await ok(anon('GET', '/api/shared/' + 'a'.repeat(32)), 404);
    await ok(anon('GET', '/api/people'), 401);
    await ok(a('DELETE', '/api/share'));
    await ok(anon('GET', `/api/shared/${token}`), 404);

    // ---- account security ----
    const a2 = client(port);
    await ok(a2('POST', '/api/login', { email: 'k@x.com', password: 'password1' }));
    assert.strictEqual((await ok(a('GET', '/api/sessions'))).length, 2);
    assert.ok((await ok(a('GET', '/api/sessions'))).filter(s => s.current).length === 1);
    await ok(a('PUT', '/api/account/password', { current: 'wrong', password: 'newpassword1' }), 400);
    await ok(a('PUT', '/api/account/password', { current: 'password1', password: 'short' }), 400);
    await ok(a('PUT', '/api/account/password', { current: 'password1', password: 'newpassword1' }));
    await ok(a2('GET', '/api/me'), 401); // other device signed out
    await ok(a('GET', '/api/me'));       // this one stays
    const a3 = client(port);
    await ok(a3('POST', '/api/login', { email: 'k@x.com', password: 'password1' }), 401);
    await ok(a3('POST', '/api/login', { email: 'k@x.com', password: 'newpassword1' }));
    const lo = await ok(a('DELETE', '/api/sessions'));
    assert.strictEqual(lo.loggedOut, 1);
    await ok(a3('GET', '/api/me'), 401);
    await ok(a('PUT', '/api/account/email', { password: 'bad', email: 'new@x.com' }), 400);
    await ok(a('PUT', '/api/account/email', { password: 'newpassword1', email: 't@x.com' }), 409);
    await ok(a('PUT', '/api/account/email', { password: 'newpassword1', email: 'nope' }), 400);
    const ch = await ok(a('PUT', '/api/account/email', { password: 'newpassword1', email: 'New@X.com' }));
    assert.strictEqual((await ok(a('GET', '/api/me'))).email, 'new@x.com');
    assert.strictEqual((await ok(a('GET', '/api/me'))).verified, false, 'new email must be verified again');
    await ok(a('POST', '/api/verify', { token: ch.devToken }));
    assert.strictEqual((await ok(a('GET', '/api/me'))).verified, true);

    // ---- moderation ----
    const post = await ok(a('POST', '/api/posts', { text: 'something rude' }));
    await ok(b('POST', '/api/report', { userId: ma.id, reason: 'rude', postId: post.id }));
    await ok(a('GET', '/api/admin/queue'), 403);
    let q = await ok(adm('GET', '/api/admin/queue'));
    assert.strictEqual(q.counts.openReports, 1);
    assert.strictEqual(q.reports[0].post.text, 'something rude');
    const rid = q.reports[0].id;
    await ok(a('POST', `/api/admin/reports/${rid}/resolve`, { action: 'dismiss' }), 403);
    await ok(adm('POST', `/api/admin/reports/${rid}/resolve`, { action: 'nuke' }), 400);
    await ok(adm('POST', `/api/admin/reports/${rid}/resolve`, { action: 'delete-post' }));
    assert.ok(!db.posts.some(p => p.id === post.id), 'post removed');
    await ok(adm('POST', `/api/admin/reports/${rid}/resolve`, { action: 'dismiss' }), 404);
    await ok(b('POST', '/api/report', { userId: ma.id, reason: 'harassing' }));
    q = await ok(adm('GET', '/api/admin/queue'));
    await ok(adm('POST', `/api/admin/reports/${q.reports[0].id}/resolve`, { action: 'suspend' }));
    await ok(a('GET', '/api/me'), 401);
    await ok(client(port)('POST', '/api/login', { email: 'new@x.com', password: 'newpassword1' }), 403);
    q = await ok(adm('GET', '/api/admin/queue'));
    assert.ok(q.suspended.some(u => u.id === ma.id));
    await ok(b('POST', '/api/report', { userId: madm.id, reason: 'x' }));
    q = await ok(adm('GET', '/api/admin/queue'));
    await ok(adm('POST', `/api/admin/reports/${q.reports[0].id}/resolve`, { action: 'suspend' }), 400); // cannot suspend an admin
    await ok(adm('POST', `/api/admin/users/${ma.id}/unsuspend`));
    await ok(client(port)('POST', '/api/login', { email: 'new@x.com', password: 'newpassword1' }));

    // ---- weekly digest ----
    const c1 = client(port); await c1('POST', '/api/login', { email: 'new@x.com', password: 'newpassword1' });
    const now = Date.now(), soon = new Date(now + 2 * 864e5);
    await ok(c1('POST', '/api/events', { title: 'Family reunion', date: soon.toISOString().slice(0, 10) }));
    await ok(c1('PUT', '/api/people/' + ma.personId, { birthMonth: soon.getMonth() + 1, birthDay: soon.getDate() }));
    const d = ctx.buildDigest(db.users.find(u => u.id === ma.id), now);
    assert.ok(d.events.some(e => e.title === 'Family reunion'));
    assert.ok(d.birthdays.some(x => x.inDays === 2), 'own birthday in 2 days');
    const outbox = () => { try { return fs.readFileSync(path.join(process.env.DATA_DIR, 'outbox.log'), 'utf8'); } catch { return ''; } };
    const sent0 = (outbox().match(/Your Eri-Fam week ahead/g) || []).length;
    db.users.forEach(u => { u.digestAt = now - 8 * 864e5; });
    const n = await ctx.runDigests(now);
    assert.ok(n >= 1, 'digest sent');
    assert.ok(outbox().includes('Family reunion') && outbox().includes('/unsubscribe/'));
    assert.ok((outbox().match(/Your Eri-Fam week ahead/g) || []).length > sent0);
    assert.strictEqual(await ctx.runDigests(now + 1000), 0, 'not again within a week');
    const user = db.users.find(u => u.id === ma.id);
    await ok(c1('PUT', '/api/digest', { on: false }));
    user.digestAt = 0; await ctx.runDigests(now + 9 * 864e5);   // (the administrator, who now has an unread report alert, may legitimately get one)
    assert.strictEqual(user.digestAt, 0, 'opt-out respected: this person was skipped');
    await ok(c1('PUT', '/api/digest', { on: true }));
    user.digestAt = 0; user.unsubToken = 'tok123';
    await ok(client(port)('POST', '/api/unsubscribe', { token: 'bogus' }), 404);
    await ok(client(port)('POST', '/api/unsubscribe', { token: 'tok123' }));
    assert.strictEqual(user.digest, false, 'one-click unsubscribe');

    log('✅ v4 tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
