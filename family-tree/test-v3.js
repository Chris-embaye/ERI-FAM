// Tests: per-language emails, language setting, cover + tree-person photos (and who may see them), invite flag, post reports.
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v3-'));
const log = console.log; console.log = () => {};
const server = require('./server');
const mailtext = require('./mailtext');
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
  const [a, b] = [client(port), client(port)];
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const outbox = () => { try { return fs.readFileSync(path.join(process.env.DATA_DIR, 'outbox.log'), 'utf8'); } catch { return ''; } };
  try {
    // ---- emails follow the language chosen at sign-up ----
    const ra = await ok(a('POST', '/api/signup', { name: 'Kidist', email: 'k@x.com', password: 'password1', lang: 'ar' }));
    await new Promise(r => setTimeout(r, 100));
    assert.ok(outbox().includes(mailtext.verifyMail('ar', 'Kidist', '').subject), 'Arabic verification email');
    const rb = await ok(b('POST', '/api/signup', { name: 'Tesfay', email: 't@x.com', password: 'password1' }));
    await new Promise(r => setTimeout(r, 100));
    assert.ok(outbox().includes('Verify your Eri-Fam email'), 'English is the default');
    await ok(a('POST', '/api/verify', { token: ra.devToken })); await ok(b('POST', '/api/verify', { token: rb.devToken }));
    let ma = await ok(a('GET', '/api/me')), mb = await ok(b('GET', '/api/me'));
    assert.strictEqual(ma.lang, 'ar'); assert.strictEqual(mb.lang, 'en');

    // changing language later changes the next email (password reset)
    await ok(a('PUT', '/api/lang', { lang: 'ti' }));
    assert.strictEqual((await ok(a('GET', '/api/me'))).lang, 'ti');
    await ok(a('PUT', '/api/lang', { lang: 'xx' }), 400);
    await ok(a('POST', '/api/forgot', { email: 'k@x.com' }));
    await new Promise(r => setTimeout(r, 100));
    assert.ok(outbox().includes(mailtext.resetMail('ti', '').subject), 'Tigrinya reset email');
    // wording for every language exists and carries the link
    for (const l of mailtext.LANGS) {
      assert.ok(mailtext.verifyMail(l, 'N', 'http://x/v').text.includes('http://x/v'));
      assert.ok(mailtext.resetMail(l, 'http://x/r').text.includes('http://x/r'));
    }

    // ---- invite flag drives the checklist ----
    assert.strictEqual(ma.invited, false);
    const kid = await ok(a('POST', '/api/people', { name: 'Habte Gebre', relation: 'parent', anchorId: ma.personId, gender: 'male', birthYear: 1950 }));
    await ok(a('POST', `/api/people/${kid.id}/invite`));
    assert.strictEqual((await ok(a('GET', '/api/me'))).invited, true);

    // ---- cover photo ----
    assert.strictEqual(ma.cover, null);
    const cv = await ok(a('PUT', '/api/cover', { photo: PNG }));
    assert.ok(cv.cover.startsWith('/api/avatars/'));
    assert.strictEqual((await ok(a('GET', '/api/me'))).cover, cv.cover);
    const img = await a('GET', cv.cover); assert.strictEqual(img.status, 200);
    await ok(a('PUT', '/api/cover', { photo: 'data:text/html;base64,PGI+' }), 400);
    await ok(a('DELETE', '/api/cover'));
    assert.strictEqual((await ok(a('GET', '/api/me'))).cover, null);

    // ---- photo for a person in the tree ----
    const ph = await ok(a('PUT', `/api/people/${kid.id}/photo`, { photo: PNG }));
    const list = await ok(a('GET', '/api/people'));
    assert.strictEqual(list.find(p => p.id === kid.id).photo, ph.photo);
    assert.strictEqual((await a('GET', ph.photo)).status, 200, 'tree member can load it');
    assert.strictEqual((await b('GET', ph.photo)).status, 404, 'other families cannot load it');
    await ok(b('PUT', `/api/people/${kid.id}/photo`, { photo: PNG }), 404);
    // people with their own account use their profile photo, and only they choose it
    await ok(a('PUT', '/api/avatar', { photo: PNG }));
    const mine = (await ok(a('GET', '/api/people'))).find(p => p.id === ma.personId);
    assert.ok(mine.photo, 'own avatar shows in the tree');
    await ok(a('DELETE', `/api/people/${kid.id}/photo`));
    assert.strictEqual((await ok(a('GET', '/api/people'))).find(p => p.id === kid.id).photo, null);

    // ---- reporting a post ----
    const post = await ok(a('POST', '/api/posts', { text: 'hello family', audience: 'family' }));
    await ok(b('POST', '/api/report', { userId: ma.id, postId: post.id, reason: 'spam' }));
    await ok(b('POST', '/api/report', { userId: ma.id, reason: '' }), 400);

    log('✅ v3 tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.closeAllConnections && server.closeAllConnections();
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
