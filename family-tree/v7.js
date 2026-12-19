// Polls (on any post, including group posts) and group chat (a live conversation room inside each group).
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, notify } = ctx;
  const { userById, isBlocked, publicUser } = ctx;
  const HOUR = 36e5;
  if (!db.groupMessages) db.groupMessages = [];
  const groupById = id => db.groups.find(g => g.id === id);
  const isMember = (g, userId) => g.members.includes(userId);
  const isAdmin = (g, userId) => g.ownerId === userId || g.admins.includes(userId);

  // ======================================================================
  // Polls
  // ======================================================================
  // Called when a post is created. Returns { poll } or { error }.
  ctx.parsePoll = input => {
    if (!input || typeof input !== 'object') return { error: 'Add at least two poll options.' };
    const seen = new Set(), options = [];
    for (const raw of Array.isArray(input.options) ? input.options : []) {
      const text = clean(raw, 100); if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) return { error: 'Poll options must be different from each other.' };
      seen.add(key); options.push({ id: uid(), text, votes: [] });
    }
    if (options.length < 2) return { error: 'Add at least two poll options.' };
    if (options.length > 6) return { error: 'A poll can have up to 6 options.' };
    let closesAt = null;
    if (input.hours !== undefined && input.hours !== null && input.hours !== '') {
      const h = Number(input.hours);
      if (!Number.isFinite(h) || h < 1 || h > 24 * 30) return { error: 'A poll can stay open from 1 hour to 30 days.' };
      closesAt = Date.now() + Math.round(h * HOUR);
    }
    return { poll: { options, multi: !!input.multi, closesAt } };
  };
  const pollClosed = p => !!p.poll && !!p.poll.closesAt && p.poll.closesAt <= Date.now();
  const distinctVoters = poll => { const ids = new Set(); poll.options.forEach(o => o.votes.forEach(i => ids.add(i))); return ids; };
  const fmtPoll = (p, viewer) => {
    const poll = p.poll, voters = distinctVoters(poll);
    return {
      options: poll.options.map(o => ({ id: o.id, text: o.text, count: o.votes.length, mine: o.votes.includes(viewer.id) })),
      total: voters.size, multi: !!poll.multi, closesAt: poll.closesAt || null, closed: pollClosed(p),
      myVotes: poll.options.filter(o => o.votes.includes(viewer.id)).map(o => o.id),
      canClose: !pollClosed(p) && (p.authorId === viewer.id || ctx.isGroupAdmin(viewer, p)),
      canSeeVoters: p.authorId === viewer.id || ctx.isGroupAdmin(viewer, p),
    };
  };
  const origDecorate = ctx.decoratePost;
  ctx.decoratePost = (p, viewer, base) => { const out = origDecorate(p, viewer, base); return p.poll ? { ...out, poll: fmtPoll(p, viewer) } : out; };

  const pollPost = (user, id) => { const p = db.posts.find(x => x.id === id); return p && p.poll && ctx.canSeePost(user, p) ? p : null; };
  route('POST', '/api/posts/:id/vote', async (req, res, { user, params, body }) => {
    const p = pollPost(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    if (pollClosed(p)) return send(res, 400, { error: 'This poll is closed.' });
    const ids = [...new Set((Array.isArray(body.options) ? body.options : []).map(String))];
    if (ids.some(i => !p.poll.options.some(o => o.id === i))) return send(res, 400, { error: 'That option does not exist.' });
    if (!p.poll.multi && ids.length > 1) return send(res, 400, { error: 'Pick only one option.' });
    p.poll.options.forEach(o => { o.votes = o.votes.filter(v => v !== user.id); if (ids.includes(o.id)) o.votes.push(user.id); });
    save(); send(res, 200, { poll: fmtPoll(p, user) });
  });
  route('POST', '/api/posts/:id/poll/close', async (req, res, { user, params }) => {
    const p = pollPost(user, params.id);
    if (!p || !(p.authorId === user.id || ctx.isGroupAdmin(user, p))) return send(res, 404, { error: 'Not found.' });
    if (!pollClosed(p)) p.poll.closesAt = Date.now();
    save(); send(res, 200, { poll: fmtPoll(p, user) });
  });
  route('GET', '/api/posts/:id/poll/voters', async (req, res, { user, params }) => {
    const p = pollPost(user, params.id);
    if (!p || !(p.authorId === user.id || ctx.isGroupAdmin(user, p))) return send(res, 404, { error: 'Not found.' });
    send(res, 200, { options: p.poll.options.map(o => ({ id: o.id, text: o.text, voters: o.votes.map(userById).filter(u => u && !isBlocked(user.id, u.id)).map(publicUser) })) });
  });

  // ======================================================================
  // Group chat
  // ======================================================================
  const MAX_PER_GROUP = 1000, PAGE = 50;
  const chatGroup = (user, id) => { const g = groupById(id); return g && isMember(g, user.id) ? g : null; };
  const readMarks = u => (u.groupRead && typeof u.groupRead === 'object') ? u.groupRead : (u.groupRead = {});
  const mutedOf = u => Array.isArray(u.groupMuted) ? u.groupMuted : (u.groupMuted = []);
  const fmtMsg = (m, viewer, g) => {
    const a = userById(m.authorId);
    return { id: m.id, text: m.text, ts: m.ts, audio: m.audio ? { url: '/api/audio/' + m.audio.file, dur: m.audio.dur } : null, photo: m.photo ? '/api/photos/' + m.photo : null, reacts: ctx.reactSummary(m, viewer.id), author: a ? publicUser(a) : { id: m.authorId, name: 'Former member' }, mine: m.authorId === viewer.id,
      canDelete: m.authorId === viewer.id || isAdmin(g, viewer.id) };
  };
  ctx.dropGroupChat = g => { db.groupMessages.filter(m => m.groupId === g.id).forEach(m => ctx.msgFiles(m).forEach(f => ctx.removeFile(f))); db.groupMessages = db.groupMessages.filter(m => m.groupId !== g.id); };

  route('GET', '/api/groups/:id/messages', async (req, res, { user, params, query }) => {
    const g = chatGroup(user, params.id);
    if (!g) return send(res, 404, { error: 'Join the group to see its chat.' });
    const before = Number(query.get('before')) || Infinity;
    const all = db.groupMessages.filter(m => m.groupId === g.id && m.ts < before && !isBlocked(user.id, m.authorId)).sort((a, b) => b.ts - a.ts);
    const page = all.slice(0, PAGE).reverse();
    if (!Number.isFinite(before)) { readMarks(user)[g.id] = Date.now(); save(); }
    send(res, 200, { messages: page.map(m => fmtMsg(m, user, g)), hasMore: all.length > PAGE, muted: mutedOf(user).includes(g.id) });
  });
  route('POST', '/api/groups/:id/messages', async (req, res, { user, params, body }) => {
    const g = chatGroup(user, params.id);
    if (!g) return send(res, 403, { error: 'Join the group to chat in it.' });
    const text = clean(body.text, 2000);
    const now = Date.now();
    if (db.groupMessages.filter(m => m.authorId === user.id && now - m.ts < 60000).length >= 30) return send(res, 429, { error: 'Slow down a little.' });
    const aud = body.audio && ctx.takeAudio ? ctx.takeAudio(user, body.audio, body.audioDur) : null;
    if (aud && aud.error) return send(res, 400, aud);
    let photo = null;
    if (body.photo) { const r = await ctx.saveImage(body.photo); if (r.error) { if (aud) db.uploads.push({ file: aud.file, userId: user.id, kind: 'audio', ts: Date.now() }); return send(res, 400, { error: r.error }); } photo = r.file; }
    if (!text && !aud && !photo) return send(res, 400, { error: 'Write a message first.' });
    const m = { id: uid(), groupId: g.id, authorId: user.id, text, ts: now, ...(aud ? { audio: aud } : {}), ...(photo ? { photo } : {}) };
    db.groupMessages.push(m);
    const mine = db.groupMessages.filter(x => x.groupId === g.id);
    if (mine.length > MAX_PER_GROUP) { const old = mine.sort((a, b) => a.ts - b.ts).slice(0, mine.length - MAX_PER_GROUP); old.forEach(x => ctx.msgFiles(x).forEach(f => ctx.removeFile(f))); const drop = new Set(old.map(x => x.id)); db.groupMessages = db.groupMessages.filter(x => !drop.has(x.id)); }
    readMarks(user)[g.id] = now;
    for (const id of g.members) {
      if (id === user.id || isBlocked(id, user.id)) continue;
      const u = userById(id); if (!u || mutedOf(u).includes(g.id)) continue;
      if (ctx.push) ctx.push(id, { type: 'groupmsg', groupId: g.id, name: g.name, from: user.name, pref: ctx.notifPref(id, 'message') });
    }
    save(); send(res, 200, fmtMsg(m, user, g));
  });
  route('DELETE', '/api/groups/:gid/messages/:mid', async (req, res, { user, params }) => {
    const g = chatGroup(user, params.gid), m = g && db.groupMessages.find(x => x.id === params.mid && x.groupId === g.id);
    if (!m || !(m.authorId === user.id || isAdmin(g, user.id))) return send(res, 404, { error: 'Not found.' });
    ctx.msgFiles(m).forEach(f => ctx.removeFile(f));
    db.groupMessages = db.groupMessages.filter(x => x !== m); save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/chat/read', async (req, res, { user, params }) => {
    const g = chatGroup(user, params.id);
    if (!g) return send(res, 404, { error: 'Not found.' });
    readMarks(user)[g.id] = Date.now(); save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/groups/:id/chat/mute', async (req, res, { user, params, body }) => {
    const g = chatGroup(user, params.id);
    if (!g) return send(res, 404, { error: 'Not found.' });
    const list = mutedOf(user).filter(i => i !== g.id); if (body.on) list.push(g.id);
    user.groupMuted = list; save(); send(res, 200, { muted: !!body.on });
  });
  // unread messages per group (a group you've never opened starts at zero, so old history doesn't show as new)
  ctx.groupUnread = user => {
    const marks = readMarks(user), groups = {}; let total = 0, changed = false;
    for (const g of db.groups) {
      if (!isMember(g, user.id)) continue;
      if (marks[g.id] === undefined) { marks[g.id] = Date.now(); changed = true; }
      const n = db.groupMessages.filter(m => m.groupId === g.id && m.ts > marks[g.id] && m.authorId !== user.id && !isBlocked(user.id, m.authorId)).length;
      if (n) { groups[g.id] = n; if (!mutedOf(user).includes(g.id)) total += n; }
    }
    if (changed) save();
    return { total, groups };
  };
  route('GET', '/api/group-chat/unread', async (req, res, { user }) => send(res, 200, ctx.groupUnread(user)));

  ctx.deleteHooks.push(user => {
    db.groupMessages.filter(m => m.authorId === user.id).forEach(m => ctx.msgFiles(m).forEach(f => ctx.removeFile(f)));
    db.groupMessages = db.groupMessages.filter(m => m.authorId !== user.id);
    db.posts.forEach(p => { if (p.poll) p.poll.options.forEach(o => { o.votes = o.votes.filter(v => v !== user.id); }); });
  });
};
