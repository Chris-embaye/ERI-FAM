// Social features: groups, stories, followers, richer posts (several photos, video, mentions, hashtags, reactions, sharing, editing).
'use strict';
const crypto = require('crypto');

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, notify, files } = ctx;
  const { userById, isBlocked, publicUser, settingsOf, saveImage, removeFile } = ctx;
  const HOUR = 36e5, DAY = 24 * HOUR;
  const connected = (a, b) => db.connections.some(c => c.status === 'accepted' && ((c.fromId === a && c.toId === b) || (c.fromId === b && c.toId === a)));
  const follows = (a, b) => db.follows.some(f => f.followerId === a && f.followeeId === b);
  const sameTree = (a, b) => a.treeId === b.treeId;
  const REACTIONS = ['like', 'love', 'celebrate', 'sad'];

  // ======================================================================
  // Uploads: photos and videos are uploaded first, then attached to a post or story (only your own, once)
  // ======================================================================
  const pendingOf = userId => db.uploads.filter(u => u.userId === userId);
  function takeUploads(user, names, kind, max) {
    const list = [...new Set((Array.isArray(names) ? names : names ? [names] : []).map(String))];
    if (list.length > max) return { error: `You can add up to ${max} ${kind === 'video' ? 'video' : 'photos'}.` };
    for (const f of list) if (!db.uploads.some(u => u.file === f && u.userId === user.id && u.kind === kind)) return { error: 'That upload is no longer available. Add it again.' };
    db.uploads = db.uploads.filter(u => !list.includes(u.file));
    return { list };
  }
  route('POST', '/api/upload/photo', async (req, res, { user, body }) => {
    if (pendingOf(user.id).length >= 30) return send(res, 429, { error: 'Too many unused uploads. Post or remove some first.' });
    const r = await saveImage(body.photo);
    if (r.error) return send(res, 400, r);
    db.uploads.push({ file: r.file, userId: user.id, kind: 'photo', ts: Date.now() }); save();
    send(res, 200, { file: r.file, url: '/api/photos/' + r.file });
  });
  const VIDEO_MAX = 20e6;                                   // what is stored
  const videos = require('./videos');
  const VIDEO_IN_MAX = videos.enabled ? 80e6 : VIDEO_MAX;   // what may be sent: with ffmpeg, phone videos are shrunk after upload
  const videoType = buf => {
    if (buf.length > 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') return { ext: 'mp4', mime: 'video/mp4' };
    if (buf.length > 4 && buf.readUInt32BE(0) === 0x1A45DFA3) return { ext: 'webm', mime: 'video/webm' };
    return null;
  };
  route('POST', '/api/upload/video', async (req, res, { user }) => {
    if (!ctx.reserveUpload(user.id, res)) { req.resume(); return send(res, 429, { error: 'Too many unused uploads. Post or remove some first.' }); }
    const len = Number(req.headers['content-length'] || 0);
    if (len > VIDEO_IN_MAX) { req.resume(); return send(res, 413, { error: videos.enabled ? 'Video is too large (max 80 MB).' : 'Video is too large (max 20 MB).' }); }
    const chunks = []; let size = 0, tooBig = false;
    await new Promise(resolve => {
      req.on('data', d => { size += d.length; if (size > VIDEO_IN_MAX) { tooBig = true; chunks.length = 0; } else if (!tooBig) chunks.push(d); });
      req.on('end', resolve); req.on('error', resolve);
    });
    if (tooBig) return send(res, 413, { error: videos.enabled ? 'Video is too large (max 80 MB).' : 'Video is too large (max 20 MB).' });
    let buf = Buffer.concat(chunks); const type = videoType(buf);
    if (!type) return send(res, 400, { error: 'Video must be an MP4 or WebM file.' });
    let ext = type.ext;
    if (videos.enabled) {
      const r = await videos.cleanVideo(buf, type.ext);
      if (r.error) return send(res, 400, { error: 'That video could not be read. Try another one.' });
      buf = r.buf; ext = 'mp4';
    }
    if (buf.length > VIDEO_MAX) return send(res, 413, { error: 'Video is too large (max 20 MB).' });
    const file = crypto.randomBytes(12).toString('hex') + '.' + ext;
    await files.put(file, buf);
    db.uploads.push({ file, userId: user.id, kind: 'video', ts: Date.now() }); save();
    send(res, 200, { file, url: '/api/video/' + file });
  }, true, true);

  // who may see a story or post that carries a given file
  const storyOfFile = f => db.stories.find(s => s.photo === f || s.video === f);
  const postOfVideo = f => db.posts.find(p => p.video === f);
  ctx.mediaAllowed = (user, file) => {
    if (db.uploads.some(u => u.file === file && u.userId === user.id)) return true;
    const s = storyOfFile(file); return !!(s && canSeeStory(user, s));
  };
  route('GET', '/api/video/:file', async (req, res, { user, params }) => {
    const f = params.file, post = postOfVideo(f), story = !post && storyOfFile(f);
    const ok = db.uploads.some(u => u.file === f && u.userId === user.id) || (post && ctx.canSeePost(user, post)) || (story && canSeeStory(user, story)) || (ctx.videoAllowed || []).some(fn => fn(user, f));
    if (!ok) return send(res, 404, { error: 'Not found.' });
    const buf = await files.get(f);
    if (!buf) return send(res, 404, { error: 'Not found.' });
    const mime = f.endsWith('.webm') ? 'video/webm' : 'video/mp4', m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const head = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
    if (m && (m[1] || m[2])) { // browsers (Safari especially) ask for video in pieces
      let a = m[1] === '' ? buf.length - Number(m[2]) : Number(m[1]), b = m[1] === '' || m[2] === '' ? buf.length - 1 : Math.min(Number(m[2]), buf.length - 1);
      if (!(a >= 0 && a <= b && a < buf.length)) { res.writeHead(416, { 'Content-Range': `bytes */${buf.length}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${buf.length}`, 'Content-Length': b - a + 1 }); return res.end(buf.subarray(a, b + 1));
    }
    res.writeHead(200, { ...head, 'Content-Length': buf.length }); res.end(buf);
  }, true, true);

  // ======================================================================
  // Groups and communities
  // ======================================================================
  const groupById = id => db.groups.find(g => g.id === id);
  const roleOf = (g, userId) => g.ownerId === userId ? 'owner' : g.admins.includes(userId) ? 'admin' : g.members.includes(userId) ? 'member' : g.pending.includes(userId) ? 'pending' : 'none';
  const isMember = (g, userId) => g.members.includes(userId);
  const isAdmin = (g, userId) => g.ownerId === userId || g.admins.includes(userId);
  ctx.canSeeGroup = (viewer, groupId) => { const g = groupById(groupId); return !!g && (g.privacy === 'public' || isMember(g, viewer.id)); };
  ctx.isGroupAdmin = (user, post) => { const g = post.groupId && groupById(post.groupId); return !!g && isAdmin(g, user.id); };
  const fmtGroup = (g, viewer) => ({ id: g.id, name: g.name, description: g.description, privacy: g.privacy, memberCount: g.members.length, role: roleOf(g, viewer.id), ts: g.ts,
    pendingCount: isAdmin(g, viewer.id) ? g.pending.length : 0, place: !!g.placeKey });
  const adminsNotify = (g, exceptId, type, text) => [g.ownerId, ...g.admins].filter((id, i, a) => id !== exceptId && a.indexOf(id) === i).forEach(id => notify(id, type, text, 'groups'));
  const live = ids => ids.map(userById).filter(Boolean);

  route('GET', '/api/groups', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 60).toLowerCase();
    const mine = db.groups.filter(g => isMember(g, user.id) || g.pending.includes(user.id));
    const discover = db.groups.filter(g => g.privacy === 'public' && !isMember(g, user.id) && !g.pending.includes(user.id)
      && (!q || (g.name + ' ' + g.description).toLowerCase().includes(q))).sort((a, b) => b.members.length - a.members.length).slice(0, 30);
    send(res, 200, { mine: mine.map(g => fmtGroup(g, user)), discover: discover.map(g => fmtGroup(g, user)) });
  });
  route('POST', '/api/groups', async (req, res, { user, body }) => {
    const name = clean(body.name, 80);
    if (name.length < 3) return send(res, 400, { error: 'Give the group a name (at least 3 letters).' });
    if (db.groups.filter(g => g.ownerId === user.id).length >= 10) return send(res, 400, { error: 'You can own up to 10 groups.' });
    if (db.groups.some(g => g.name.toLowerCase() === name.toLowerCase() && g.privacy === 'public')) return send(res, 409, { error: 'A public group with that name already exists.' });
    const g = { id: uid(), name, description: clean(body.description, 500), privacy: body.privacy === 'private' ? 'private' : 'public', ownerId: user.id, admins: [], members: [user.id], pending: [], invited: [], ts: Date.now() };
    db.groups.push(g); save(); send(res, 200, fmtGroup(g, user));
  });
  route('GET', '/api/groups/:id', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g || (g.privacy === 'private' && roleOf(g, user.id) === 'none' && !g.invited.includes(user.id))) return send(res, 404, { error: 'Group not found.' });
    const canSee = g.privacy === 'public' || isMember(g, user.id), role = roleOf(g, user.id);
    send(res, 200, { ...fmtGroup(g, user), canSee, invited: g.invited.includes(user.id),
      members: canSee ? live(g.members).slice(0, 60).map(u => ({ ...publicUser(u), role: roleOf(g, u.id) })) : [],
      requests: isAdmin(g, user.id) ? live(g.pending).map(publicUser) : [], owner: role === 'owner' });
  });
  route('PUT', '/api/groups/:id', async (req, res, { user, params, body }) => {
    const g = groupById(params.id);
    if (!g || !isAdmin(g, user.id)) return send(res, 404, { error: 'Group not found.' });
    if ('name' in body) { const n = clean(body.name, 80); if (n.length < 3) return send(res, 400, { error: 'Give the group a name (at least 3 letters).' }); g.name = n; }
    if ('description' in body) g.description = clean(body.description, 500);
    if ((body.privacy === 'public' || body.privacy === 'private') && !g.placeKey) g.privacy = body.privacy;   // place communities stay public
    save(); send(res, 200, fmtGroup(g, user));
  });
  const dropGroup = g => { ctx.dropGroupChat && ctx.dropGroupChat(g); db.posts.filter(p => p.groupId === g.id).forEach(ctx.removePostMedia); db.posts = db.posts.filter(p => p.groupId !== g.id); db.groups = db.groups.filter(x => x !== g); };
  route('DELETE', '/api/groups/:id', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g || g.ownerId !== user.id) return send(res, 404, { error: 'Group not found.' });
    if (g.placeKey && g.members.length > 1) return send(res, 400, { error: 'A place community with other members cannot be deleted.' });
    dropGroup(g); save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/join', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g) return send(res, 404, { error: 'Group not found.' });
    if (isMember(g, user.id)) return send(res, 200, fmtGroup(g, user));
    if (g.privacy === 'public' || g.invited.includes(user.id)) {
      g.members.push(user.id); g.invited = g.invited.filter(i => i !== user.id); g.pending = g.pending.filter(i => i !== user.id);
      adminsNotify(g, user.id, 'group', `${user.name} joined ${g.name}.`);
    } else {
      if (!g.pending.includes(user.id)) { g.pending.push(user.id); adminsNotify(g, user.id, 'group', `${user.name} asked to join ${g.name}.`); }
    }
    save(); send(res, 200, fmtGroup(g, user));
  });
  route('POST', '/api/groups/:id/leave', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g) return send(res, 404, { error: 'Group not found.' });
    if (g.ownerId === user.id) return send(res, 400, { error: 'The owner cannot leave. Give ownership to someone else or delete the group.' });
    g.members = g.members.filter(i => i !== user.id); g.admins = g.admins.filter(i => i !== user.id); g.pending = g.pending.filter(i => i !== user.id);
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/requests/:uid/:action', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g || !isAdmin(g, user.id)) return send(res, 404, { error: 'Group not found.' });
    if (!g.pending.includes(params.uid)) return send(res, 404, { error: 'Request not found.' });
    if (params.action !== 'approve' && params.action !== 'decline') return send(res, 400, { error: 'Unknown action.' });
    g.pending = g.pending.filter(i => i !== params.uid);
    if (params.action === 'approve' && userById(params.uid)) { g.members.push(params.uid); notify(params.uid, 'group', `You can now join the conversation in ${g.name}.`, 'groups'); }
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/members/:uid/remove', async (req, res, { user, params }) => {
    const g = groupById(params.id);
    if (!g || !isAdmin(g, user.id)) return send(res, 404, { error: 'Group not found.' });
    if (params.uid === g.ownerId || (g.admins.includes(params.uid) && g.ownerId !== user.id)) return send(res, 403, { error: 'You cannot remove this member.' });
    g.members = g.members.filter(i => i !== params.uid); g.admins = g.admins.filter(i => i !== params.uid);
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/admins/:uid', async (req, res, { user, params, body }) => {
    const g = groupById(params.id);
    if (!g || g.ownerId !== user.id) return send(res, 404, { error: 'Group not found.' });
    if (!isMember(g, params.uid) || params.uid === g.ownerId) return send(res, 400, { error: 'Choose a member of the group.' });
    g.admins = g.admins.filter(i => i !== params.uid); if (body.on) g.admins.push(params.uid);
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/invite', async (req, res, { user, params, body }) => {
    const g = groupById(params.id), u = userById(body.userId);
    if (!g || !isMember(g, user.id)) return send(res, 404, { error: 'Group not found.' });
    if (!u || u.id === user.id || isBlocked(user.id, u.id)) return send(res, 404, { error: 'Person not found.' });
    if (isMember(g, u.id)) return send(res, 400, { error: 'They are already in this group.' });
    if (isAdmin(g, user.id) && !g.invited.includes(u.id)) g.invited.push(u.id);
    notify(u.id, 'group', `${user.name} invited you to ${g.name}.`, 'groups'); save(); send(res, 200, { ok: true });
  });

  // ======================================================================
  // Followers: follow anyone; you then see their public posts and stories in your feed
  // ======================================================================
  route('POST', '/api/follow/:id', async (req, res, { user, params }) => {
    const u = userById(params.id);
    if (!u || u.id === user.id || isBlocked(user.id, u.id)) return send(res, 404, { error: 'Person not found.' });
    if (!follows(user.id, u.id)) {
      if (db.follows.filter(f => f.followerId === user.id).length >= 1000) return send(res, 400, { error: 'You are following the maximum number of people.' });
      db.follows.push({ followerId: user.id, followeeId: u.id, ts: Date.now() }); notify(u.id, 'follow', `${user.name} started following you.`, 'feed'); save();
    }
    send(res, 200, { following: true, followers: db.follows.filter(f => f.followeeId === u.id).length });
  });
  route('DELETE', '/api/follow/:id', async (req, res, { user, params }) => {
    db.follows = db.follows.filter(f => !(f.followerId === user.id && f.followeeId === params.id)); save();
    send(res, 200, { following: false, followers: db.follows.filter(f => f.followeeId === params.id).length });
  });
  route('GET', '/api/follow', async (req, res, { user }) => {
    const vis = u => u && !isBlocked(user.id, u.id);
    send(res, 200, { following: db.follows.filter(f => f.followerId === user.id).map(f => userById(f.followeeId)).filter(vis).map(publicUser),
      followers: db.follows.filter(f => f.followeeId === user.id).map(f => userById(f.followerId)).filter(vis).map(publicUser) });
  });
  ctx.followInfo = (viewer, u) => ({ followers: db.follows.filter(f => f.followeeId === u.id).length, followingCount: db.follows.filter(f => f.followerId === u.id).length,
    isFollowing: follows(viewer.id, u.id), publicPosts: db.posts.filter(p => p.authorId === u.id && p.audience === 'public' && !p.groupId).length });
  ctx.knowsPublicly = (viewer, u) => follows(viewer.id, u.id) || db.posts.some(p => p.authorId === u.id && p.audience === 'public' && !p.groupId);

  // ======================================================================
  // Posts: several photos, one video, mentions, #hashtags, reactions, sharing, editing
  // ======================================================================
  const TAG_RE = /#([\p{L}\p{N}_]{2,40})/gu;
  const tagsOf = text => [...new Set([...String(text).matchAll(TAG_RE)].map(m => m[1].toLowerCase()))].slice(0, 10);
  // people you may tag: your family, people you are connected with, and people you follow
  ctx.mentionOk = (user, u) => { const m = ctx.priv(u).allowMentions; return m === 'everyone' ? (sameTree(user, u) || connected(user.id, u.id) || follows(user.id, u.id)) : m === 'connections' ? (sameTree(user, u) || connected(user.id, u.id)) : false; };
  const mentionable = (user, u) => u && u.id !== user.id && !isBlocked(user.id, u.id) && ctx.mentionOk(user, u);
  route('GET', '/api/mention-candidates', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 40).toLowerCase();
    send(res, 200, db.users.filter(u => mentionable(user, u) && (!q || u.name.toLowerCase().includes(q))).slice(0, 8).map(u => ({ id: u.id, name: u.name, avatar: publicUser(u).avatar })));
  });
  const mentionIds = (user, ids, text, group) => [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(id => {
    const u = userById(id);
    return u && text.includes('@' + u.name) && (mentionable(user, u) || (group && isMember(group, u.id)));
  }).slice(0, 10);

  ctx.removePostMedia = p => { (p.photos && p.photos.length ? p.photos : p.photo ? [p.photo] : []).forEach(removeFile); removeFile(p.video); if (p.audio) removeFile(p.audio.file); };
  const rootPost = p => { while (p && p.sharedFrom) p = db.posts.find(x => x.id === p.sharedFrom) || null; return p; };
  ctx.decoratePost = (p, viewer, base) => {
    const counts = {}; for (const r of Object.values(p.reactions || {})) counts[r] = (counts[r] || 0) + 1;
    let shared = null;
    if (p.sharedFrom) {
      const o = db.posts.find(x => x.id === p.sharedFrom);
      shared = o && ctx.canSeePost(viewer, o) ? { id: o.id, author: publicUser(userById(o.authorId)), text: o.text, ts: o.ts,
        photos: (o.photos || []).map(f => '/api/photos/' + f), video: o.video ? '/api/video/' + o.video : null } : { unavailable: true };
    }
    const g = p.groupId && groupById(p.groupId);
    return { ...base, photos: (p.photos || []).map(f => '/api/photos/' + f), video: p.video ? '/api/video/' + p.video : null, audio: p.audio ? { url: '/api/audio/' + p.audio.file, dur: p.audio.dur } : null,
      reactions: counts, myReaction: (p.reactions || {})[viewer.id] || null, tags: p.tags || [],
      mentions: (p.mentions || []).map(userById).filter(Boolean).map(u => ({ id: u.id, name: u.name })), group: g ? { id: g.id, name: g.name } : null, shared,
      editedAt: p.editedAt || null, canEdit: p.authorId === viewer.id && !p.sharedFrom, canDelete: p.authorId === viewer.id || (!!g && isAdmin(g, viewer.id)),
      shares: db.posts.filter(x => x.sharedFrom === p.id).length };
  };
  // the home feed: your family, your connections, people you follow (their public posts) and your groups
  ctx.inHomeFeed = (user, p) => {
    if (p.groupId) { const g = groupById(p.groupId); return !!g && isMember(g, user.id); }
    if (p.audience !== 'public') return true;
    const a = userById(p.authorId);
    return !!a && (a.id === user.id || sameTree(user, a) || connected(user.id, a.id) || follows(user.id, a.id));
  };

  route('POST', '/api/posts', async (req, res, { user, body }) => {
    const text = clean(body.text, 3000);
    let group = null;
    if (body.groupId) { group = groupById(String(body.groupId)); if (!group || !isMember(group, user.id)) return send(res, 403, { error: 'Join the group before posting in it.' }); }
    let photos = [], video = null;
    if (Array.isArray(body.photos) && body.photos.length) { const r = takeUploads(user, body.photos, 'photo', 6); if (r.error) return send(res, 400, r); photos = r.list; }
    if (body.video) { const r = takeUploads(user, body.video, 'video', 1); if (r.error) return send(res, 400, r); video = r.list[0] || null; }
    if (body.photo && !photos.length) { const r = await saveImage(body.photo); if (r.error) return send(res, 400, { error: r.error }); photos = [r.file]; }
    let poll = null;
    if (body.poll) { const r = ctx.parsePoll ? ctx.parsePoll(body.poll) : { error: 'Polls are not available.' }; if (r.error) return send(res, 400, r); if (!text) return send(res, 400, { error: 'Write the poll question first.' }); poll = r.poll; }
    if (db.posts.filter(p => p.authorId === user.id && Date.now() - p.ts < HOUR).length >= 20) return send(res, 429, { error: 'You are posting very quickly. Try again later.' });
    const aud = body.audio && ctx.takeAudio ? ctx.takeAudio(user, body.audio, body.audioDur) : null;
    if (aud && aud.error) return send(res, 400, aud);
    if (!text && !photos.length && !video && !aud) return send(res, 400, { error: 'Write something or add a photo.' });
    const audience = group ? 'group' : ['friends', 'public'].includes(body.audience) ? body.audience : 'family';
    const p = { id: uid(), authorId: user.id, text, photo: photos[0] || null, photos, video, ...(aud ? { audio: aud } : {}), audience, ts: Date.now(), likes: [], comments: [], reactions: {},
      tags: tagsOf(text), mentions: mentionIds(user, body.mentions, text, group), ...(poll ? { poll } : {}), ...(group ? { groupId: group.id } : {}) };
    db.posts.push(p);
    p.mentions.forEach(id => notify(id, 'mention', `${user.name} mentioned you in a post.`, 'feed'));
    if (group) adminsNotify(group, user.id, 'group', `${user.name} posted in ${group.name}.`);
    save(); send(res, 200, ctx.fmtPostFor ? ctx.fmtPostFor(p, user) : p);
  });
  route('PUT', '/api/posts/:id', async (req, res, { user, params, body }) => {
    const p = db.posts.find(x => x.id === params.id && x.authorId === user.id && !x.sharedFrom);
    if (!p) return send(res, 404, { error: 'Not found.' });
    const text = clean(body.text, 3000);
    if (!text && !(p.photos || []).length && !p.video && !p.audio) return send(res, 400, { error: 'Write something or add a photo.' });
    const group = p.groupId && groupById(p.groupId), before = new Set(p.mentions || []);
    p.text = text; p.tags = tagsOf(text); p.mentions = mentionIds(user, body.mentions !== undefined ? body.mentions : [...before], text, group); p.editedAt = Date.now();
    if (!p.groupId && ['family', 'friends', 'public'].includes(body.audience)) p.audience = body.audience;
    p.mentions.filter(id => !before.has(id)).forEach(id => notify(id, 'mention', `${user.name} mentioned you in a post.`, 'feed'));
    save(); send(res, 200, ctx.fmtPostFor(p, user));
  });
  route('DELETE', '/api/posts/:id', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id && (x.authorId === user.id || ctx.isGroupAdmin(user, x)));
    if (!p) return send(res, 404, { error: 'Not found.' });
    ctx.removePostMedia(p); db.posts = db.posts.filter(x => x !== p); save();
    send(res, 200, { ok: true });
  });
  // reactions: like / love / celebrate / sad (one per person; choosing the same again removes it)
  const react = (p, user, type) => {
    p.reactions = p.reactions || {};
    const had = p.reactions[user.id];
    if (!type || had === type) delete p.reactions[user.id]; else p.reactions[user.id] = type;
    p.likes = Object.keys(p.reactions);
    if (p.reactions[user.id] && !had && p.authorId !== user.id) notify(p.authorId, 'like', `${user.name} reacted to your post.`, 'feed');
  };
  const reactReply = (p, user) => ({ liked: !!p.reactions[user.id], likes: p.likes.length, myReaction: p.reactions[user.id] || null, reactions: ctx.decoratePost(p, user, {}).reactions });
  route('POST', '/api/posts/:id/like', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !ctx.canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    react(p, user, 'like'); save(); send(res, 200, reactReply(p, user));
  });
  route('POST', '/api/posts/:id/react', async (req, res, { user, params, body }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !ctx.canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    if (!REACTIONS.includes(body.type)) return send(res, 400, { error: 'Unknown reaction.' });
    react(p, user, body.type); save(); send(res, 200, reactReply(p, user));
  });
  route('POST', '/api/posts/:id/share', async (req, res, { user, params, body }) => {
    const orig = db.posts.find(x => x.id === params.id), root = rootPost(orig);
    if (!orig || !root || !ctx.canSeePost(user, orig)) return send(res, 404, { error: 'Not found.' });
    if (root.audience !== 'public' && root.authorId !== user.id) return send(res, 403, { error: 'Only public posts can be shared.' });
    if (root.groupId) return send(res, 403, { error: 'Posts inside a group stay in the group.' });
    if (root.authorId !== user.id && ctx.priv(userById(root.authorId)).allowShares === false) return send(res, 403, { error: 'The author has turned off sharing for this post.' });
    if (db.posts.filter(p => p.authorId === user.id && Date.now() - p.ts < HOUR).length >= 20) return send(res, 429, { error: 'You are posting very quickly. Try again later.' });
    const text = clean(body.text, 1000);
    const p = { id: uid(), authorId: user.id, text, photo: null, photos: [], video: null, audience: ['family', 'friends', 'public'].includes(body.audience) ? body.audience : 'public',
      ts: Date.now(), likes: [], comments: [], reactions: {}, tags: tagsOf(text), mentions: [], sharedFrom: root.id };
    db.posts.push(p);
    if (root.authorId !== user.id) notify(root.authorId, 'share', `${user.name} shared your post.`, 'feed');
    save(); send(res, 200, ctx.fmtPostFor(p, user));
  });

  // Explore: public posts from anyone, trending hashtags and people to follow
  route('GET', '/api/explore', async (req, res, { user, query }) => {
    const before = Number(query.get('before')) || Infinity, week = Date.now() - 7 * DAY;
    const open = p => p.audience === 'public' && !p.groupId && ctx.canSeePost(user, p);
    const posts = db.posts.filter(p => p.ts < before && open(p)).sort((a, b) => b.ts - a.ts).slice(0, 20).map(p => ctx.fmtPostFor(p, user));
    const tally = {};
    for (const p of db.posts) if (p.ts > week && open(p)) for (const t of p.tags || []) tally[t] = (tally[t] || 0) + 1;
    const tags = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag, count]) => ({ tag, count }));
    const people = before === Infinity ? db.users.filter(u => u.id !== user.id && !isBlocked(user.id, u.id) && !follows(user.id, u.id) && !sameTree(user, u)
      && (settingsOf(u).discoverable || db.posts.some(p => p.authorId === u.id && p.audience === 'public' && !p.groupId)))
      .map(u => ({ ...publicUser(u), followers: db.follows.filter(f => f.followeeId === u.id).length })).sort((a, b) => b.followers - a.followers).slice(0, 8) : [];
    send(res, 200, { posts, tags, people });
  });

  // ======================================================================
  // Stories (24 hours): photo, video or a line of text
  // ======================================================================
  const alive = s => s.exp > Date.now();
  function canSeeStory(viewer, s) {
    const a = userById(s.authorId);
    if (!a || !alive(s)) return false;
    if (a.id === viewer.id) return true;
    if (isBlocked(viewer.id, a.id)) return false;
    if (sameTree(viewer, a)) return true;
    if (s.audience === 'friends') return connected(viewer.id, a.id);
    return s.audience === 'public' && (follows(viewer.id, a.id) || connected(viewer.id, a.id));
  }
  const fmtStory = (s, viewer) => ({ id: s.id, authorId: s.authorId, ts: s.ts, exp: s.exp, text: s.text, bg: s.bg, audience: s.audience,
    photo: s.photo ? '/api/photos/' + s.photo : null, video: s.video ? '/api/video/' + s.video : null,
    seen: s.views.some(v => v.userId === viewer.id) || s.authorId === viewer.id, views: s.authorId === viewer.id ? s.views.length : null });
  route('POST', '/api/stories', async (req, res, { user, body }) => {
    const text = clean(body.text, 200);
    let photo = null, video = null;
    if (body.photo) { const r = takeUploads(user, body.photo, 'photo', 1); if (r.error) return send(res, 400, r); photo = r.list[0] || null; }
    if (body.video) { const r = takeUploads(user, body.video, 'video', 1); if (r.error) return send(res, 400, r); video = r.list[0] || null; }
    if (!photo && !video && !text) return send(res, 400, { error: 'Add a photo, a video or some text to your story.' });
    if (db.stories.filter(s => s.authorId === user.id && alive(s)).length >= 20) return send(res, 429, { error: 'You can have up to 20 stories at a time.' });
    const s = { id: uid(), authorId: user.id, photo, video, text, bg: Math.max(0, Math.min(5, parseInt(body.bg, 10) || 0)),
      audience: ['friends', 'public'].includes(body.audience) ? body.audience : 'family', ts: Date.now(), exp: Date.now() + DAY, views: [] };
    db.stories.push(s); save(); send(res, 200, fmtStory(s, user));
  });
  route('GET', '/api/stories', async (req, res, { user }) => {
    const by = new Map();
    for (const s of db.stories) if (canSeeStory(user, s)) { if (!by.has(s.authorId)) by.set(s.authorId, []); by.get(s.authorId).push(fmtStory(s, user)); }
    const rows = [...by.entries()].map(([id, items]) => ({ author: publicUser(userById(id)), count: items.length, hasUnseen: items.some(i => !i.seen), latest: Math.max(...items.map(i => i.ts)), mine: id === user.id }));
    rows.sort((a, b) => (b.mine - a.mine) || (b.hasUnseen - a.hasUnseen) || (b.latest - a.latest));
    send(res, 200, rows);
  });
  route('GET', '/api/stories/user/:id', async (req, res, { user, params }) => {
    send(res, 200, db.stories.filter(s => s.authorId === params.id && canSeeStory(user, s)).sort((a, b) => a.ts - b.ts).map(s => fmtStory(s, user)));
  });
  route('POST', '/api/stories/:id/view', async (req, res, { user, params }) => {
    const s = db.stories.find(x => x.id === params.id);
    if (!s || !canSeeStory(user, s)) return send(res, 404, { error: 'Not found.' });
    if (s.authorId !== user.id && !s.views.some(v => v.userId === user.id)) { s.views.push({ userId: user.id, ts: Date.now() }); save(); }
    send(res, 200, { ok: true });
  });
  route('GET', '/api/stories/:id/viewers', async (req, res, { user, params }) => {
    const s = db.stories.find(x => x.id === params.id && x.authorId === user.id);
    if (!s) return send(res, 404, { error: 'Not found.' });
    send(res, 200, s.views.map(v => userById(v.userId) && { user: publicUser(userById(v.userId)), ts: v.ts }).filter(Boolean));
  });
  route('DELETE', '/api/stories/:id', async (req, res, { user, params }) => {
    const s = db.stories.find(x => x.id === params.id && x.authorId === user.id);
    if (!s) return send(res, 404, { error: 'Not found.' });
    removeFile(s.photo); removeFile(s.video); db.stories = db.stories.filter(x => x !== s); save(); send(res, 200, { ok: true });
  });

  // ======================================================================
  // Housekeeping
  // ======================================================================
  ctx.purgeSocial = (now = Date.now()) => {
    let n = 0;
    const dead = db.stories.filter(s => s.exp <= now);
    dead.forEach(s => { removeFile(s.photo); removeFile(s.video); }); db.stories = db.stories.filter(s => s.exp > now); n += dead.length;
    const old = db.uploads.filter(u => now - u.ts > DAY); old.forEach(u => removeFile(u.file)); db.uploads = db.uploads.filter(u => now - u.ts <= DAY); n += old.length;
    if (n) save();
    return n;
  };
  const baseTimers = ctx.startTimers;
  ctx.startTimers = () => { baseTimers && baseTimers(); ctx.purgeSocial(); setInterval(() => { try { ctx.purgeSocial(); } catch (e) { console.error('purge failed:', e.message); } }, HOUR).unref(); };

  ctx.deleteHooks.push(user => {
    db.stories.filter(s => s.authorId === user.id).forEach(s => { removeFile(s.photo); removeFile(s.video); });
    db.stories = db.stories.filter(s => s.authorId !== user.id);
    db.stories.forEach(s => { s.views = s.views.filter(v => v.userId !== user.id); });
    db.uploads.filter(u => u.userId === user.id).forEach(u => removeFile(u.file)); db.uploads = db.uploads.filter(u => u.userId !== user.id);
    db.follows = db.follows.filter(f => f.followerId !== user.id && f.followeeId !== user.id);
    db.posts.forEach(p => { if (p.reactions) delete p.reactions[user.id]; p.mentions = (p.mentions || []).filter(i => i !== user.id); });
    for (const g of [...db.groups]) {
      g.members = g.members.filter(i => i !== user.id); g.admins = g.admins.filter(i => i !== user.id); g.pending = g.pending.filter(i => i !== user.id); g.invited = g.invited.filter(i => i !== user.id);
      if (g.ownerId === user.id) { const next = g.admins[0] || g.members[0]; if (next) { g.ownerId = next; g.admins = g.admins.filter(i => i !== next); } else dropGroup(g); }
    }
  });
  ctx.fmtPostFor = (p, viewer) => ctx.fmtPost(p, viewer);
};
