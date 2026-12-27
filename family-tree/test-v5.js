// Tests: groups, followers, stories, video, several photos, mentions, hashtags, reactions, sharing, editing. node test-v5.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.VIDEO_TRANSCODE = '0'; // this test sends hand-made video bytes; the real-ffmpeg path is covered by test-video.js
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v5-'));
const log = console.log; console.log = () => {};
const server = require('./server');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
function client(port) {
  let cookie = '';
  const f = async (method, url, body, raw) => {
    const headers = { cookie }; let payload;
    if (raw) { headers['Content-Type'] = raw.type; payload = raw.data; } else { headers['Content-Type'] = 'application/json'; if (body && !body.__h && method !== 'GET' && method !== 'DELETE') payload = JSON.stringify(body); }
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { ...headers, ...((body && body.__h) || {}) }, body: payload });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return f;
}
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(200, 7)]);
server.listen(0, async () => {
  const port = server.address().port, ctx = server.ctx, db = ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c, d] = [client(port), client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com'), D = await signup(d, 'Selam Tesfu', 'd@x.com');

    // ---- several photos + video ----
    const up = [];
    for (let i = 0; i < 3; i++) up.push((await ok(a('POST', '/api/upload/photo', { photo: PNG }))).file);
    await ok(a('POST', '/api/upload/photo', { photo: 'nope' }), 400);
    await ok(b('POST', '/api/posts', { text: 'steal', photos: [up[0]] }), 400);            // someone else's upload
    await ok(a('POST', '/api/posts', { text: 'x', photos: ['a'.repeat(24) + '.png'] }), 400); // unknown file
    const vid = await ok(a('POST', '/api/upload/video', null, { type: 'video/mp4', data: MP4 }));
    assert.ok(vid.url.endsWith('.mp4'));
    await ok(a('POST', '/api/upload/video', null, { type: 'video/mp4', data: Buffer.from('not a video at all, just text') }), 400);
    await ok(a('POST', '/api/upload/video', null, { type: 'video/mp4', data: Buffer.alloc(21e6, 1) }), 413);
    const rich = await ok(a('POST', '/api/posts', { text: 'Reunion in Oslo #Family #eritrea_2026 @Tesfay Gebre', photos: up, video: vid.file, audience: 'public' }));
    assert.strictEqual(rich.photos.length, 3); assert.ok(rich.video); assert.deepStrictEqual(rich.tags.sort(), ['eritrea_2026', 'family']);
    assert.strictEqual(rich.mentions.length, 0, 'not mentionable: Tesfay is a stranger');
    await ok(a('POST', '/api/posts', { text: 'again', photos: [up[0]] }), 400); // an upload is used once
    await ok(a('POST', '/api/posts', { text: 'x', photos: [1, 2, 3, 4, 5, 6, 7].map(String) }), 400);
    // the video is served with ranges; a stranger can't open a family-only one
    const full = await a('GET', rich.video.replace('/api/video/', '/api/video/'));
    assert.strictEqual(full.status, 200); assert.strictEqual(full.data.length, MP4.length); assert.strictEqual(full.headers.get('accept-ranges'), 'bytes');
    const part = await a('GET', rich.video, { __h: { Range: 'bytes=0-9' } });
    assert.strictEqual(part.status, 206); assert.strictEqual(part.data.length, 10); assert.strictEqual(part.headers.get('content-range'), `bytes 0-9/${MP4.length}`);
    await ok(a('GET', rich.video, { __h: { Range: 'bytes=900-999' } }), 416);
    assert.strictEqual((await b('GET', rich.video)).status, 200, 'public post video is visible to others');
    const priv = await ok(a('POST', '/api/posts', { text: 'family only', photos: [(await ok(a('POST', '/api/upload/photo', { photo: PNG }))).file] }));
    assert.strictEqual((await b('GET', priv.photos[0])).status, 404, 'family-only photo hidden from strangers');
    assert.strictEqual((await a('GET', priv.photos[0])).status, 200);

    // ---- who sees what in the home feed ----
    const homeB = await ok(b('GET', '/api/feed'));
    assert.ok(!homeB.some(p => p.id === rich.id), 'strangers do not see public posts in the home feed unless they follow');
    assert.ok((await ok(b('GET', '/api/explore'))).posts.some(p => p.id === rich.id), 'but Explore shows them');
    await ok(b('POST', `/api/follow/${A.id}`));
    await ok(b('POST', `/api/follow/${A.id}`)); // idempotent
    assert.ok((await ok(b('GET', '/api/feed'))).some(p => p.id === rich.id), 'followers see public posts');
    assert.ok(!(await ok(b('GET', '/api/feed'))).some(p => p.id === priv.id), 'but not family-only ones');
    const prof = await ok(b('GET', `/api/users/${A.id}`));
    assert.strictEqual(prof.followers, 1); assert.strictEqual(prof.isFollowing, true);
    assert.ok((await ok(a('GET', '/api/notifications'))).some(n => /started following you/.test(n.text)));
    assert.ok((await ok(a('GET', '/api/follow'))).followers.some(u => u.id === B.id));
    await ok(b('DELETE', `/api/follow/${A.id}`));
    assert.ok(!(await ok(b('GET', '/api/feed'))).some(p => p.id === rich.id));
    await ok(b('POST', `/api/follow/${B.id}`), 404); // not yourself

    // ---- mentions (only people you may tag) ----
    await ok(a('POST', `/api/follow/${B.id}`));
    const cand = await ok(a('GET', '/api/mention-candidates?q=tes'));
    assert.ok(cand.some(u => u.id === B.id) && !cand.some(u => u.id === C.id));
    const men = await ok(a('POST', '/api/posts', { text: 'Hello @Tesfay Gebre and @Mehari Weldu', mentions: [B.id, C.id], audience: 'public' }));
    assert.deepStrictEqual(men.mentions.map(m => m.id), [B.id]);
    assert.ok((await ok(b('GET', '/api/notifications'))).some(n => /mentioned you/.test(n.text)));
    assert.ok(!(await ok(c('GET', '/api/notifications'))).some(n => /mentioned you/.test(n.text)));

    // ---- hashtags ----
    const tagged = await ok(b('GET', '/api/feed?tag=FAMILY'));
    assert.ok(tagged.some(p => p.id === rich.id) && tagged.length === 1);
    assert.ok((await ok(b('GET', '/api/explore'))).tags.some(t => t.tag === 'family'));

    // ---- reactions ----
    let r = await ok(b('POST', `/api/posts/${rich.id}/react`, { type: 'love' }));
    assert.strictEqual(r.myReaction, 'love'); assert.strictEqual(r.likes, 1); assert.strictEqual(r.reactions.love, 1);
    r = await ok(b('POST', `/api/posts/${rich.id}/react`, { type: 'sad' })); assert.strictEqual(r.reactions.sad, 1); assert.strictEqual(r.reactions.love, undefined);
    r = await ok(b('POST', `/api/posts/${rich.id}/like`)); assert.strictEqual(r.myReaction, 'like');
    r = await ok(b('POST', `/api/posts/${rich.id}/like`)); assert.strictEqual(r.liked, false); assert.strictEqual(r.likes, 0);
    await ok(b('POST', `/api/posts/${rich.id}/react`, { type: 'angry' }), 400);
    await ok(c('POST', `/api/posts/${priv.id}/like`), 404);

    // ---- sharing ----
    await ok(b('POST', `/api/posts/${priv.id}/share`, {}), 404);   // cannot even see it
    const sh = await ok(b('POST', `/api/posts/${rich.id}/share`, { text: 'Look at this!' }));
    assert.strictEqual(sh.shared.id, rich.id); assert.strictEqual(sh.shared.photos.length, 3);
    assert.strictEqual((await ok(a('GET', `/api/feed?author=${B.id}`))).find(p => p.id === sh.id).shared.author.name, 'Kidist Berhe');
    const sh2 = await ok(c('POST', `/api/posts/${sh.id}/share`, {}));
    assert.strictEqual(sh2.shared.id, rich.id, 'sharing a share points to the original');
    assert.ok((await ok(a('GET', '/api/notifications'))).some(n => /shared your post/.test(n.text)));
    await ok(a('POST', `/api/posts/${priv.id}/share`, { audience: 'friends' })); // own family post can be re-shared by its author
    const fam = await ok(a('POST', '/api/posts', { text: 'for family only' }));
    await ok(a('PUT', `/api/posts/${sh.id}`, { text: 'hijack' }), 404);

    // ---- editing ----
    const ed = await ok(a('PUT', `/api/posts/${fam.id}`, { text: 'fixed #typo' }));
    assert.strictEqual(ed.text, 'fixed #typo'); assert.deepStrictEqual(ed.tags, ['typo']); assert.ok(ed.editedAt);
    await ok(b('PUT', `/api/posts/${fam.id}`, { text: 'hijack' }), 404);
    await ok(a('PUT', `/api/posts/${fam.id}`, { text: '' }), 400);

    // ---- groups ----
    const g = await ok(a('POST', '/api/groups', { name: 'Adi Keih village', description: 'Everyone from Adi Keih', privacy: 'public' }));
    await ok(a('POST', '/api/groups', { name: 'ab' }), 400);
    await ok(b('POST', '/api/groups', { name: 'adi keih VILLAGE' }), 409);
    assert.strictEqual(g.role, 'owner'); assert.strictEqual(g.memberCount, 1);
    assert.ok((await ok(b('GET', '/api/groups'))).discover.some(x => x.id === g.id));
    assert.ok((await ok(b('GET', '/api/groups?q=asmara'))).discover.length === 0);
    await ok(b('POST', `/api/groups/${g.id}/join`));
    assert.strictEqual((await ok(b('GET', `/api/groups/${g.id}`))).role, 'member');
    await ok(c('POST', '/api/posts', { text: 'let me in', groupId: g.id }), 403);
    const gp = await ok(b('POST', '/api/posts', { text: 'Hello village! #adikeih', groupId: g.id }));
    assert.strictEqual(gp.group.id, g.id); assert.strictEqual(gp.audience, 'group');
    assert.ok((await ok(a('GET', '/api/feed'))).some(p => p.id === gp.id), 'members see group posts at home');
    assert.ok(!(await ok(d('GET', '/api/feed'))).some(p => p.id === gp.id), 'non-members do not');
    assert.ok((await ok(d('GET', `/api/feed?group=${g.id}`))).some(p => p.id === gp.id), 'public group posts are readable on the group page');
    await ok(d('POST', `/api/posts/${gp.id}/share`, {}), 403);
    await ok(a('DELETE', `/api/posts/${gp.id}`)); // group admin can remove it
    // private group + join requests
    const pg = await ok(a('POST', '/api/groups', { name: 'Cousins only', privacy: 'private' }));
    await ok(c('GET', `/api/groups/${pg.id}`), 404);
    assert.ok(!(await ok(c('GET', '/api/groups'))).discover.some(x => x.id === pg.id));
    await ok(a('POST', `/api/groups/${pg.id}/invite`, { userId: C.id }));
    assert.strictEqual((await ok(c('GET', `/api/groups/${pg.id}`))).invited, true);
    const pg2 = await ok(a('POST', '/api/groups', { name: 'Closed club', privacy: 'private' }));
    assert.strictEqual((await ok(b('POST', `/api/groups/${pg2.id}/join`))).role, 'pending', 'a private group needs approval');
    await ok(a('POST', `/api/groups/${pg2.id}/invite`, { userId: B.id }));
    await ok(b('POST', `/api/groups/${pg2.id}/join`)); // invited by an admin: in, request dropped
    assert.strictEqual((await ok(b('GET', `/api/groups/${pg2.id}`))).role, 'member');
    // request flow on a private group that someone knows about via invite by a plain member
    await ok(b('POST', `/api/groups/${pg2.id}/invite`, { userId: D.id }));
    await ok(d('POST', `/api/groups/${pg2.id}/join`)); // pending (invite by a non-admin does not skip approval)
    assert.strictEqual((await ok(d('GET', `/api/groups/${pg2.id}`))).role, 'pending');
    assert.strictEqual((await ok(a('GET', `/api/groups/${pg2.id}`))).requests.length, 1);
    await ok(b('POST', `/api/groups/${pg2.id}/requests/${D.id}/approve`), 404); // not an admin
    await ok(a('POST', `/api/groups/${pg2.id}/requests/${D.id}/approve`));
    assert.strictEqual((await ok(d('GET', `/api/groups/${pg2.id}`))).role, 'member');
    // roles
    await ok(a('POST', `/api/groups/${pg2.id}/admins/${B.id}`, { on: true }));
    await ok(b('POST', `/api/groups/${pg2.id}/members/${A.id}/remove`), 403);   // cannot remove the owner
    await ok(b('POST', `/api/groups/${pg2.id}/members/${D.id}/remove`));
    assert.strictEqual((await ok(a('GET', `/api/groups/${pg2.id}`))).memberCount, 2);
    await ok(a('POST', `/api/groups/${pg2.id}/leave`), 400);
    await ok(b('POST', `/api/groups/${pg2.id}/leave`));
    await ok(a('PUT', `/api/groups/${pg2.id}`, { name: 'Closed club 2', privacy: 'public' }));
    await ok(b('DELETE', `/api/groups/${pg2.id}`), 404);
    await ok(a('DELETE', `/api/groups/${pg2.id}`));

    // ---- stories ----
    const sp = (await ok(a('POST', '/api/upload/photo', { photo: PNG }))).file;
    await ok(a('POST', '/api/stories', {}), 400);
    const st = await ok(a('POST', '/api/stories', { photo: sp, text: 'Sunset', audience: 'public' }));
    const txt = await ok(a('POST', '/api/stories', { text: 'Good morning', bg: 3 }));  // family only
    assert.strictEqual((await ok(b('GET', '/api/stories'))).filter(x => !x.mine).length, 0, 'not following yet');
    await ok(b('POST', `/api/follow/${A.id}`));
    let tray = await ok(b('GET', '/api/stories'));
    assert.strictEqual(tray.length, 1); assert.strictEqual(tray[0].count, 1); assert.strictEqual(tray[0].hasUnseen, true);
    assert.strictEqual((await b('GET', st.photo)).status, 200, 'followers can open a public story photo');
    assert.strictEqual((await c('GET', st.photo)).status, 404);
    await ok(b('POST', `/api/stories/${st.id}/view`));
    await ok(b('POST', `/api/stories/${txt.id}/view`), 404);
    tray = await ok(b('GET', '/api/stories')); assert.strictEqual(tray[0].hasUnseen, false);
    assert.strictEqual((await ok(a('GET', `/api/stories/${st.id}/viewers`)))[0].user.id, B.id);
    await ok(b('GET', `/api/stories/${st.id}/viewers`), 404);
    assert.strictEqual((await ok(a('GET', '/api/stories')))[0].mine, true);
    assert.strictEqual((await ok(a('GET', `/api/stories/user/${A.id}`))).length, 2);
    const sv = (await ok(a('POST', '/api/upload/video', null, { type: 'video/webm', data: Buffer.concat([Buffer.from([0x1A, 0x45, 0xDF, 0xA3]), Buffer.alloc(50, 1)]) }))).file;
    const vs = await ok(a('POST', '/api/stories', { video: sv })); assert.ok(vs.video.endsWith('.webm'));
    await ok(a('DELETE', `/api/stories/${vs.id}`)); assert.strictEqual((await a('GET', vs.video)).status, 404, 'deleting a story deletes its video');
    // expiry
    db.stories.find(s => s.id === st.id).exp = Date.now() - 1;
    assert.strictEqual((await ok(b('GET', '/api/stories'))).length, 0, 'expired stories vanish');
    assert.ok(ctx.purgeSocial() >= 1); assert.strictEqual(db.stories.some(s => s.id === st.id), false);
    // orphan uploads are cleaned up after a day
    const orphan = (await ok(c('POST', '/api/upload/photo', { photo: PNG }))).file;
    db.uploads.find(u => u.file === orphan).ts = Date.now() - 25 * 36e5;
    assert.ok(ctx.purgeSocial() >= 1); assert.strictEqual(db.uploads.some(u => u.file === orphan), false);

    // ---- blocks and deleting an account ----
    await ok(c('POST', `/api/block/${A.id}`));
    await ok(c('POST', `/api/follow/${A.id}`), 404);
    await ok(c('DELETE', `/api/block/${A.id}`));
    const g3 = await ok(b('POST', '/api/groups', { name: 'Gone with owner' })); await ok(c('POST', `/api/groups/${g3.id}/join`));
    await ok(b('POST', `/api/groups/${g3.id}/admins/${C.id}`, { on: true }));
    const bp = await ok(b('POST', '/api/posts', { text: 'my last post', photos: [(await ok(b('POST', '/api/upload/photo', { photo: PNG }))).file], audience: 'public' }));
    await ok(b('DELETE', '/api/account'));
    assert.strictEqual(db.posts.some(p => p.id === bp.id), false); assert.strictEqual(db.follows.some(f => f.followerId === B.id || f.followeeId === B.id), false);
    assert.strictEqual(db.groups.find(x => x.id === g3.id).ownerId, C.id, 'ownership moves to an admin');
    assert.ok(!db.groups.some(x => x.members.includes(B.id)));

    log('✅ v5 tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
