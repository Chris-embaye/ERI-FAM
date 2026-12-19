// Tests: places, settings, notification preferences, privacy rules, comments v2, saved, mute, export. node test-v6.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v6-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : await r.text() };
  };
}
server.listen(0, async () => {
  const port = server.address().port;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c] = [client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');

    // ---- places ----
    let r = await ok(a('GET', '/api/places?q=asm'));
    assert.ok(r.length && r[0].name === 'Asmara' && r[0].countryCode === 'ER', JSON.stringify(r[0]));
    assert.ok((await ok(a('GET', '/api/places?q=adi%20keyh'))).some(p => p.name === 'Adi Keih'));      // alternate spelling
    assert.ok((await ok(a('GET', '/api/places?q=' + encodeURIComponent('ኣስመራ')))).some(p => p.name === 'Asmara')); // Tigrinya
    assert.ok((await ok(a('GET', '/api/places?q=' + encodeURIComponent('مصوع')))).some(p => p.name === 'Massawa')); // Arabic
    assert.ok((await ok(a('GET', '/api/places?q=oslo'))).some(p => p.countryCode === 'NO'));
    assert.ok((await ok(a('GET', '/api/places?q=keren&country=ER'))).every(p => p.countryCode === 'ER'));
    assert.deepStrictEqual(await ok(a('GET', '/api/places?q=a')), []);
    const countries = await ok(a('GET', '/api/countries')); assert.ok(countries.length > 200 && countries.some(x => x.code === 'ER'));

    // ---- settings ----
    let s = await ok(a('GET', '/api/settings/all'));
    assert.strictEqual(s.privacy.profileVisibility, 'everyone'); assert.strictEqual(s.notif.comments.app, true); assert.strictEqual(s.notif.comments.email, false);
    s = await ok(a('PUT', '/api/settings/all', { country: 'no', occupation: 'Nurse', hometown: 'Adi Keih', languages: ['Tigrinya', 'English', ''], privacy: { allowShares: false, profileVisibility: 'bogus', showCity: false }, prefs: { theme: 'dark', fontSize: 'huge' } }));
    assert.strictEqual(s.country, 'NO'); assert.deepStrictEqual(s.languages, ['Tigrinya', 'English']); assert.strictEqual(s.privacy.profileVisibility, 'everyone');
    assert.strictEqual(s.privacy.allowShares, false); assert.strictEqual(s.prefs.theme, 'dark'); assert.strictEqual(s.prefs.fontSize, 'normal');
    await ok(a('PUT', '/api/settings/all', { country: 'ZZ' }), 400);
    await ok(a('PUT', '/api/settings', { discoverable: true, city: 'Oslo' })); await ok(b('PUT', '/api/settings', { discoverable: true, city: 'Dallas' })); await ok(c('PUT', '/api/settings', { discoverable: true }));
    // showCity off hides the city from others
    assert.strictEqual((await ok(b('GET', `/api/users/${A.id}`))).user.city, '');
    assert.strictEqual((await ok(b('GET', `/api/users/${A.id}`))).about.occupation, 'Nurse');
    await ok(a('PUT', '/api/settings/all', { privacy: { showCity: true } }));
    assert.strictEqual((await ok(b('GET', `/api/users/${A.id}`))).user.city, 'Oslo');

    // ---- name change ----
    await ok(a('PUT', '/api/profile', { name: 'Kidist H. Berhe' })); assert.strictEqual((await ok(a('GET', '/api/me'))).name, 'Kidist H. Berhe');
    await ok(a('PUT', '/api/profile', { name: '  ' }), 400);

    // ---- profile visibility ----
    await ok(c('PUT', '/api/settings/all', { privacy: { profileVisibility: 'connections' } }));
    let pv = await ok(a('GET', `/api/users/${C.id}`)); assert.strictEqual(pv.limited, true); assert.strictEqual(pv.user.bio, '');
    await ok(c('PUT', '/api/settings/all', { privacy: { allowRequests: 'nobody' } }));
    await ok(a('POST', '/api/connections', { toUserId: C.id, kind: 'friend' }), 403);
    await ok(c('PUT', '/api/settings/all', { privacy: { profileVisibility: 'everyone', allowRequests: 'everyone' } }));

    // ---- connect A and B, posts, comments ----
    const conn = await ok(a('POST', '/api/connections', { toUserId: B.id, kind: 'friend' })); await ok(b('POST', `/api/connections/${conn.id}/accept`));
    const post = await ok(a('POST', '/api/posts', { text: 'Hello from Oslo', audience: 'public' }));
    const c1 = await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'Welcome!' }));
    const rep = await ok(a('POST', `/api/posts/${post.id}/comments`, { text: 'Thank you @Tesfay Gebre', parentId: c1.id }));
    assert.strictEqual(rep.parentId, c1.id);
    await ok(a('POST', `/api/posts/${post.id}/comments`, { text: 'one more thing', parentId: c1.id })); // no mention → a plain reply alert
    const rep2 = await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'anytime', parentId: rep.id })); assert.strictEqual(rep2.parentId, c1.id); // replies flatten to one level
    await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'x', parentId: 'nope' }), 404);
    let lk = await ok(a('POST', `/api/posts/${post.id}/comments/${c1.id}/like`)); assert.deepStrictEqual([lk.liked, lk.likes], [true, 1]);
    lk = await ok(a('POST', `/api/posts/${post.id}/comments/${c1.id}/like`)); assert.strictEqual(lk.liked, false);
    await ok(a('PUT', `/api/posts/${post.id}/comments/${c1.id}`, { text: 'hijack' }), 404);
    const ed = await ok(b('PUT', `/api/posts/${post.id}/comments/${c1.id}`, { text: 'Welcome back!' })); assert.strictEqual(ed.edited, true);
    let full = await ok(a('GET', `/api/posts/${post.id}`));
    assert.strictEqual(full.commentCount, 4); assert.strictEqual(full.comments.filter(x => x.parentId === c1.id).length, 3);
    const notes = (await ok(b('GET', '/api/notifications'))).map(n => n.text).join('|');
    assert.match(notes, /replied to your comment/); assert.match(notes, /mentioned you in a comment/);
    // many top-level comments: older ones load on demand
    for (let i = 0; i < 12; i++) await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'c' + i }));
    full = await ok(a('GET', `/api/posts/${post.id}`)); assert.strictEqual(full.moreComments, true);
    const oldest = Math.min(...full.comments.filter(x => !x.parentId).map(x => x.ts));
    const more = await ok(a('GET', `/api/posts/${post.id}/comments?before=${oldest}`)); assert.ok(more.comments.some(x => x.id === c1.id));
    // deleting a comment removes its replies; the post author can delete anyone's
    await ok(a('DELETE', `/api/posts/${post.id}/comments/${c1.id}`));
    assert.ok(!(await ok(a('GET', `/api/posts/${post.id}/comments?before=9999999999999`))).comments.some(x => x.id === c1.id || x.parentId === c1.id));

    // ---- notification preferences ----
    const before = (await ok(a('GET', '/api/notifications'))).length;
    await ok(a('PUT', '/api/settings/all', { notif: { comments: { app: false } } }));
    await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'quiet one' }));
    assert.strictEqual((await ok(a('GET', '/api/notifications'))).length, before);
    await ok(a('PUT', '/api/settings/all', { notif: { comments: { app: true } } }));
    await ok(b('POST', `/api/posts/${post.id}/comments`, { text: 'loud one' }));
    assert.strictEqual((await ok(a('GET', '/api/notifications'))).length, before + 1);

    // ---- reactions list, save, share rules, permalink ----
    await ok(b('POST', `/api/posts/${post.id}/react`, { type: 'love' }));
    let rl = await ok(a('GET', `/api/posts/${post.id}/reactions`)); assert.strictEqual(rl.total, 1); assert.strictEqual(rl.by.love[0].name, 'Tesfay Gebre');
    assert.strictEqual((await ok(b('POST', `/api/posts/${post.id}/save`))).saved, true);
    assert.strictEqual((await ok(b('GET', '/api/saved'))).length, 1); assert.strictEqual((await ok(b('GET', `/api/posts/${post.id}`))).saved, true);
    assert.strictEqual((await ok(b('POST', `/api/posts/${post.id}/save`))).saved, false);
    await ok(a('PUT', '/api/settings/all', { privacy: { allowShares: false } }));
    assert.strictEqual((await ok(b('GET', `/api/posts/${post.id}`))).canShare, false);
    await ok(b('POST', `/api/posts/${post.id}/share`, {}), 403);
    await ok(a('PUT', '/api/settings/all', { privacy: { allowShares: true } })); await ok(b('POST', `/api/posts/${post.id}/share`, {}));
    await ok(c('GET', `/api/posts/${post.id}`));
    const fam = await ok(a('POST', '/api/posts', { text: 'family only', audience: 'family' })); await ok(c('GET', `/api/posts/${fam.id}`), 404);

    // ---- mentions rule ----
    await ok(b('PUT', '/api/settings/all', { privacy: { allowMentions: 'nobody' } }));
    assert.ok(!(await ok(a('GET', '/api/mention-candidates?q=Tes'))).length);
    await ok(b('PUT', '/api/settings/all', { privacy: { allowMentions: 'everyone' } }));
    assert.ok((await ok(a('GET', '/api/mention-candidates?q=Tes'))).length);

    // ---- mute ----
    await ok(b('POST', '/api/posts', { text: 'B public', audience: 'public' }));
    await ok(a('POST', `/api/follow/${B.id}`)); const homeBefore = (await ok(a('GET', '/api/feed'))).length;
    await ok(a('POST', `/api/mute/${B.id}`)); assert.ok((await ok(a('GET', '/api/feed'))).length < homeBefore);
    assert.strictEqual((await ok(a('GET', '/api/mute'))).length, 1);
    await ok(a('DELETE', `/api/mute/${B.id}`)); assert.strictEqual((await ok(a('GET', '/api/feed'))).length, homeBefore);

    // ---- export, search ----
    const ex = await a('GET', '/api/export'); assert.strictEqual(ex.status, 200); assert.match(ex.headers.get('content-disposition'), /attachment/);
    assert.strictEqual(ex.data.account.email, 'a@x.com'); assert.ok(ex.data.posts.length >= 2);
    await ok(a('POST', '/api/groups', { name: 'Adi Keih village', privacy: 'public' })); await ok(a('POST', '/api/posts', { text: 'tag #oslo', audience: 'public' }));
    const se = await ok(b('GET', '/api/search/extra?q=adi%20keih')); assert.ok(se.groups.length && se.places.some(p => p.name === 'Adi Keih'));
    assert.ok((await ok(b('GET', '/api/search/extra?q=osl'))).tags.some(t => t.tag === 'oslo'));
    log('✅ v6 tests passed');
  } catch (e) { log('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
