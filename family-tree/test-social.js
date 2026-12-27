// Tests for merging, discovery, connections, chat, memories, safety: node test-social.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-s-'));
const server = require('./server');

function client(port) {
  let cookie = '';
  const f = async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return f;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

server.listen(0, async () => {
  const port = server.address().port;
  const [a, b, c] = [client(port), client(port), client(port)];
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  try {
    // two separate families that share a relative
    const su = async (cl, body) => { const r = await ok(cl('POST', '/api/signup', body)); await ok(cl('POST', '/api/verify', { token: r.devToken })); };
    await ok(a('POST', '/api/signup', { name: 'Unverified', email: 'u@x.com', password: 'password1' }));
    await ok(a('PUT', '/api/settings', { discoverable: true }), 403); // must verify first
    await ok(a('POST', '/api/logout'));
    await su(a, { name: 'Daniel Tesfay', email: 'a@x.com', password: 'password1', birthYear: 1990 });
    await su(b, { name: 'Rahel Tesfay', email: 'b@x.com', password: 'password1', birthYear: 1993 });
    await su(c, { name: 'Yonas Berhe', email: 'c@x.com', password: 'password1', birthYear: 1991 });
    const ma = await ok(a('GET', '/api/me')), mb = await ok(b('GET', '/api/me')), mc = await ok(c('GET', '/api/me'));

    // ---- Phase 2: cross-tree match + merge ----
    await ok(a('POST', '/api/people', { name: 'Tesfay Habte Gebre', relation: 'parent', anchorId: ma.personId, gender: 'male', birthYear: 1960 }));
    await ok(b('POST', '/api/people', { name: 'Tesfay Habte', relation: 'parent', anchorId: mb.personId, gender: 'male', birthYear: 1961 }));
    assert.deepStrictEqual(await ok(a('GET', '/api/tree-matches')), [], 'not discoverable yet');
    await ok(b('PUT', '/api/settings', { discoverable: true, city: 'Oakland' }));
    const tm = await ok(a('GET', '/api/tree-matches'));
    assert.strictEqual(tm.length, 1); assert.strictEqual(tm[0].user.id, mb.id);
    assert.ok(tm[0].matches[0].theirs.name === 'Tesfay Habte');
    const mr = await ok(a('POST', '/api/merge-requests', { toUserId: mb.id, message: 'Same dad!' }));
    await ok(a('POST', '/api/merge-requests', { toUserId: mb.id }), 409);
    assert.strictEqual((await ok(b('GET', '/api/merge-requests'))).incoming.length, 1);
    await ok(a('POST', `/api/merge-requests/${mr.id}/accept`), 404); // only the receiver can accept
    const acc = await ok(b('POST', `/api/merge-requests/${mr.id}/accept`));
    assert.strictEqual(acc.duplicates, 1, 'the two Tesfays are flagged as duplicates');
    assert.strictEqual((await ok(a('GET', '/api/people'))).length, 4);
    const dups = await ok(a('GET', '/api/duplicates'));
    assert.strictEqual(dups.length, 1);
    // cannot merge two people with accounts
    await ok(a('POST', '/api/people/merge', { keepId: ma.personId, removeId: mb.personId }), 400);
    await ok(a('POST', '/api/people/merge', { keepId: dups[0].a.id, removeId: dups[0].b.id }));
    const merged = await ok(a('GET', '/api/people'));
    assert.strictEqual(merged.length, 3);
    const dad = merged.find(p => p.name.startsWith('Tesfay'));
    assert.strictEqual(merged.find(p => p.id === ma.personId).fatherId, dad.id);
    assert.strictEqual(merged.find(p => p.id === mb.personId).fatherId, dad.id, 'both children point at merged father');
    assert.deepStrictEqual(await ok(a('GET', '/api/duplicates')), []);
    // parent and child can't be merged
    await ok(a('POST', '/api/people/merge', { keepId: dad.id, removeId: ma.personId }), 400);

    // ---- Phase 3: discovery ----
    await ok(c('PUT', '/api/settings', { discoverable: true, city: 'Asmara' }));
    await ok(c('POST', '/api/history', { kind: 'school', name: 'Asmara Italian School', city: 'Asmara', fromYear: 1996, toYear: 2003 }));
    await ok(c('POST', '/api/history', { kind: 'place', name: 'Gejeret', city: 'Asmara', fromYear: 1985, toYear: 2005 }));
    await ok(c('POST', '/api/history', { kind: 'bogus', name: 'X' }), 400);
    await ok(a('PUT', '/api/settings', { discoverable: true, city: 'Oakland' }));
    await ok(a('POST', '/api/history', { kind: 'school', name: 'Asmara Italian School', city: 'Asmara', fromYear: 1998, toYear: 2002 }));
    await ok(a('POST', '/api/history', { kind: 'place', name: 'Gejeret', city: 'Asmara', fromYear: 2000, toYear: 2004 }));
    await ok(a('GET', '/api/discover'), 400);
    let res = await ok(a('GET', '/api/discover?kind=school&q=asmara%20italian%20scool&from=1999&to=2001'));
    assert.strictEqual(res.length, 1, 'typo + overlapping years matches'); assert.strictEqual(res[0].user.id, mc.id);
    assert.strictEqual((await ok(a('GET', '/api/discover?kind=school&q=asmara%20italian%20school&from=1980&to=1985'))).length, 0, 'no year overlap');
    assert.strictEqual((await ok(a('GET', '/api/discover?q=gejeret&city=asmara'))).length, 1);
    const sug = await ok(a('GET', '/api/suggestions'));
    assert.ok(sug.some(s => s.user.id === mc.id && s.overlapYears > 0), 'suggestions find overlap');
    assert.strictEqual((await ok(c('GET', '/api/discover?q=Asmara%20Italian'))).length, 1, 'c finds a (same school)');

    // ---- connections + chat ----
    await ok(a('GET', `/api/messages/${mc.id}`), 403);
    const conn = await ok(a('POST', '/api/connections', { toUserId: mc.id, kind: 'classmate', note: 'Hi!' }));
    await ok(a('POST', '/api/connections', { toUserId: mc.id }), 409);
    assert.strictEqual((await ok(c('GET', '/api/connections'))).incoming.length, 1);
    assert.strictEqual((await ok(c('GET', '/api/summary'))).requests, 1);
    await ok(a('POST', `/api/connections/${conn.id}/accept`), 404);
    await ok(c('POST', `/api/connections/${conn.id}/accept`));
    await ok(a('POST', `/api/messages/${mc.id}`, { text: '  ' }), 400);
    await ok(a('POST', `/api/messages/${mc.id}`, { text: 'Hello from Oakland!' }));
    assert.strictEqual((await ok(c('GET', '/api/summary'))).messages, 1);
    assert.strictEqual((await ok(c('GET', '/api/chats')))[0].unread, 1);
    const thread = await ok(c('GET', `/api/messages/${ma.id}`));
    assert.strictEqual(thread[0].text, 'Hello from Oakland!'); assert.strictEqual(thread[0].mine, false);
    assert.strictEqual((await ok(c('GET', '/api/summary'))).messages, 0);
    // family chat works without a connection
    await ok(b('POST', `/api/messages/${ma.id}`, { text: 'Hi brother' }));
    assert.strictEqual((await ok(a('GET', '/api/chats'))).length, 2);
    const notes = await ok(c('GET', '/api/notifications'));
    assert.ok(notes.some(n => n.type === 'connection-request'));

    // ---- Phase 4: memories ----
    const mem = await ok(a('POST', `/api/people/${dad.id}/memories`, { text: 'He loved coffee.', photo: PNG }));
    assert.ok(mem.photo.startsWith('/api/photos/'));
    await ok(a('POST', `/api/people/${dad.id}/memories`, { photo: 'data:image/png;base64,AAAA' }), 400);
    await ok(a('POST', `/api/people/${dad.id}/memories`, { photo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }), 400);
    await ok(a('POST', `/api/people/${dad.id}/memories`, {}), 400);
    const img = await ok(b('GET', mem.photo)); assert.ok(Buffer.isBuffer(img) && img.length > 20, 'family member can view photo');
    await ok(c('GET', mem.photo), 404);
    assert.strictEqual((await ok(b('GET', `/api/people/${dad.id}/memories`)))[0].author, 'Daniel Tesfay');
    assert.ok((await ok(b('GET', '/api/notifications'))).some(n => n.type === 'memory'));
    await ok(b('DELETE', `/api/memories/${mem.id}`), 404); // only the author deletes

    // ---- Phase 5: safety ----
    await ok(c('POST', '/api/report', { userId: ma.id, reason: 'Spam' }));
    await ok(c('POST', `/api/block/${ma.id}`));
    await ok(a('GET', `/api/messages/${mc.id}`), 403);
    assert.strictEqual((await ok(a('GET', '/api/discover?q=gejeret'))).length, 0, 'blocked users are hidden');
    assert.strictEqual((await ok(c('GET', '/api/blocks'))).length, 1);
    await ok(a('POST', '/api/connections', { toUserId: mc.id }), 403);
    await ok(a('GET', '/api/admin/reports'), 403);
    // non-JSON posts are rejected
    const bad = await fetch(`http://localhost:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
    assert.strictEqual(bad.status, 415);
    // account deletion keeps the tree node but frees it
    await ok(a('DELETE', '/api/account'));
    await ok(a('GET', '/api/me'), 401);
    assert.strictEqual((await ok(b('GET', '/api/people'))).find(p => p.id === ma.personId).claimed, false);
    // security headers
    const h = await fetch(`http://localhost:${port}/`);
    assert.ok(h.headers.get('content-security-policy').includes("default-src 'self'"));
    console.log('✅ social tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
