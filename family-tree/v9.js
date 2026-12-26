// v9: hometown and village communities, voice notes, and "Who is this?" photo identification.
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, notify, files } = ctx;
  const { userById, searchPlaces, removeFile, saveImage, isBlocked, publicUser, yearOrNull } = ctx;
  const { findPerson } = ctx;
  const crypto = require('crypto');

  // ======================================================================
  // Place communities: one public group per village / town / city, created by whoever arrives first
  // ======================================================================
  const keyOf = p => (p.countryCode + '|' + p.name + '|' + (p.region || '')).toLowerCase();
  const groupOf = p => db.groups.find(g => g.placeKey === keyOf(p));
  const shape = (p, user) => { const g = groupOf(p); return { name: p.name, region: p.region, country: p.country, countryCode: p.countryCode, label: p.label, groupId: g ? g.id : null, members: g ? g.members.length : 0, joined: !!(g && g.members.includes(user.id)) }; };
  const MAX_PLACE_GROUPS = 25;

  route('GET', '/api/places/communities', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 60);
    if (q.length < 2) return send(res, 200, []);
    send(res, 200, searchPlaces(q, { kind: 'place', limit: 10 }).map(p => shape(p, user)));
  });

  // places the person has already told us about: hometown, neighborhoods and schools' cities
  route('GET', '/api/places/suggested', async (req, res, { user }) => {
    const s = user.settings || {}, seen = new Set(), out = [];
    const tries = [[s.hometown, s.country], ...db.history.filter(h => h.userId === user.id).map(h => [h.city || (h.kind === 'place' ? h.name : ''), s.country])];
    for (const [name, country] of tries) {
      const n = clean(String(name || '').split(',')[0], 60);
      if (n.length < 2) continue;
      const hit = searchPlaces(n, { country: country || null, kind: 'place', limit: 1 })[0] || (country ? searchPlaces(n, { kind: 'place', limit: 1 })[0] : null);
      if (!hit || seen.has(keyOf(hit))) continue;
      seen.add(keyOf(hit)); out.push(shape(hit, user));
      if (out.length >= 6) break;
    }
    send(res, 200, out);
  });

  route('POST', '/api/places/community', async (req, res, { user, body }) => {
    if (user.verified === false) return send(res, 403, { error: 'Please verify your email first (check your inbox).' });
    const name = clean(body.name, 80), cc = String(body.countryCode || '').toUpperCase().slice(0, 2), region = clean(body.region, 80);
    const p = searchPlaces(name, { country: cc || null, kind: 'place', limit: 15 }).find(h => h.name === name && (!cc || h.countryCode === cc) && (!region || h.region === region));
    if (!p) return send(res, 400, { error: 'Choose a place from the list.' });
    let g = groupOf(p), created = false;
    if (g && g.members.includes(user.id)) return send(res, 200, { id: g.id, name: g.name, memberCount: g.members.length, created: false });
    if (g && g.privacy !== 'public') return send(res, 403, { error: 'This community is private. Ask to join it from the Groups page.' });
    if (db.groups.filter(x => x.placeKey && x.members.includes(user.id)).length >= MAX_PLACE_GROUPS) return send(res, 400, { error: 'You are in too many place communities already.' });
    if (!g) {
      g = { id: uid(), name: p.label, description: `People from, or connected to, ${p.label}.`, privacy: 'public', ownerId: user.id, admins: [], members: [user.id], pending: [], invited: [], ts: Date.now(),
        placeKey: keyOf(p), place: { name: p.name, region: p.region, country: p.country, countryCode: p.countryCode } };
      db.groups.push(g); created = true;
    } else {
      g.members.push(user.id); g.pending = g.pending.filter(i => i !== user.id); g.invited = g.invited.filter(i => i !== user.id);
      const owner = userById(g.ownerId);
      if (owner && owner.id !== user.id) notify(owner.id, 'group', `${user.name} joined ${g.name}.`, 'groups');
    }
    save(); send(res, 200, { id: g.id, name: g.name, memberCount: g.members.length, created });
  });

  // ======================================================================
  // Voice notes: record on the phone, upload once, attach to a message, group chat message or post
  // ======================================================================
  const AUDIO_MAX = 5e6, MAX_SECONDS = 300;
  const audioType = buf => {
    if (buf.length > 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') return { ext: 'm4a', mime: 'audio/mp4' };
    if (buf.length > 4 && buf.readUInt32BE(0) === 0x1A45DFA3) return { ext: 'weba', mime: 'audio/webm' };
    if (buf.length > 4 && buf.slice(0, 4).toString('latin1') === 'OggS') return { ext: 'ogg', mime: 'audio/ogg' };
    if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WAVE') return { ext: 'wav', mime: 'audio/wav' };
    if (buf.length > 3 && (buf.slice(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0))) return { ext: 'mp3', mime: 'audio/mpeg' };
    return null;
  };
  const pendingOf = userId => db.uploads.filter(u => u.userId === userId);
  // uploads still arriving count against the same cap, so parallel requests cannot get around it
  const inflight = new Map();
  ctx.reserveUpload = (userId, res) => {
    const n = inflight.get(userId) || 0;
    if (pendingOf(userId).length + n >= 30) return false;
    inflight.set(userId, n + 1);
    let done = false;
    res.on('close', () => { if (done) return; done = true; const c = (inflight.get(userId) || 1) - 1; if (c > 0) inflight.set(userId, c); else inflight.delete(userId); });
    return true;
  };
  route('POST', '/api/upload/audio', async (req, res, { user }) => {
    if (!ctx.reserveUpload(user.id, res)) { req.resume(); return send(res, 429, { error: 'Too many unused uploads. Post or remove some first.' }); }
    if (Number(req.headers['content-length'] || 0) > AUDIO_MAX) { req.resume(); return send(res, 413, { error: 'Voice note is too large (max 5 MB).' }); }
    const chunks = []; let size = 0, tooBig = false;
    await new Promise(resolve => {
      req.on('data', d => { size += d.length; if (size > AUDIO_MAX) { tooBig = true; chunks.length = 0; } else if (!tooBig) chunks.push(d); });
      req.on('end', resolve); req.on('error', resolve);
    });
    if (tooBig) return send(res, 413, { error: 'Voice note is too large (max 5 MB).' });
    const buf = Buffer.concat(chunks), type = audioType(buf);
    if (!type) return send(res, 400, { error: 'That is not a recording this app can play.' });
    const file = crypto.randomBytes(12).toString('hex') + '.' + type.ext;
    await files.put(file, buf);
    db.uploads.push({ file, userId: user.id, kind: 'audio', ts: Date.now() }); save();
    send(res, 200, { file, url: '/api/audio/' + file });
  }, true, true);

  // claim an uploaded recording for a message or post (yours, once)
  ctx.takeAudio = (user, file, dur) => {
    file = String(file || '');
    const up = db.uploads.find(u => u.file === file && u.userId === user.id && u.kind === 'audio');
    if (!up) return { error: 'That recording is no longer available. Record it again.' };
    db.uploads = db.uploads.filter(u => u !== up);
    return { file, dur: Math.max(1, Math.min(MAX_SECONDS, Math.round(Number(dur) || 0))) };
  };

  route('GET', '/api/audio/:file', async (req, res, { user, params }) => {
    const f = String(params.file || '');
    const dm = db.messages.find(m => m.audio && m.audio.file === f);
    const gm = !dm && db.groupMessages.find(m => m.audio && m.audio.file === f);
    const post = !dm && !gm && db.posts.find(p => p.audio && p.audio.file === f);
    const ok = db.uploads.some(u => u.file === f && u.userId === user.id)
      || (dm && (dm.from === user.id || dm.to === user.id) && ctx.canChat(user, dm.from === user.id ? dm.to : dm.from))
      || (gm && (() => { const g = db.groups.find(x => x.id === gm.groupId); return !!g && g.members.includes(user.id) && !ctx.isBlocked(user.id, gm.authorId); })())
      || (post && ctx.canSeePost(user, post))
      || (ctx.audioAllowed || []).some(fn => fn(user, f));
    if (!ok) return send(res, 404, { error: 'Not found.' });
    const buf = await files.get(f);
    if (!buf) return send(res, 404, { error: 'Not found.' });
    const mime = (audioType(buf) || { mime: 'application/octet-stream' }).mime, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const head = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
    if (m && (m[1] || m[2])) {
      const a = m[1] === '' ? Math.max(0, buf.length - Number(m[2])) : Number(m[1]), b = m[1] === '' || m[2] === '' ? buf.length - 1 : Math.min(Number(m[2]), buf.length - 1);
      if (!(a >= 0 && a <= b && a < buf.length)) { res.writeHead(416, { 'Content-Range': `bytes */${buf.length}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${buf.length}`, 'Content-Length': b - a + 1 }); return res.end(buf.subarray(a, b + 1));
    }
    res.writeHead(200, { ...head, 'Content-Length': buf.length }); res.end(buf);
  }, true, true);

  // ======================================================================
  // Who is this? An old family photo that relatives can name; the person who posted it confirms the right name
  // ======================================================================
  if (!db.mystery) db.mystery = [];
  const MAX_OPEN = 5, PER_DAY = 10, MAX_GUESSES = 3;
  const inTree = (user, m) => m.treeId === user.treeId && !isBlocked(user.id, m.authorId);
  const fmtMystery = (m, viewer) => {
    const a = userById(m.authorId), by = id => { const u = userById(id); return u ? publicUser(u) : { id, name: 'Former member' }; };
    return { id: m.id, photo: '/api/photos/' + m.photo, caption: m.caption, year: m.year, place: m.place, status: m.status, ts: m.ts,
      author: a ? publicUser(a) : { id: m.authorId, name: 'Former member' }, mine: m.authorId === viewer.id,
      guesses: m.guesses.filter(g => !isBlocked(viewer.id, g.userId)).map(g => ({ id: g.id, name: g.name, note: g.note, by: by(g.userId), votes: g.votes.length, iVoted: g.votes.includes(viewer.id), mine: g.userId === viewer.id, right: m.solvedGuess === g.id }))
        .sort((x, y) => y.votes - x.votes || 0),
      solved: m.status === 'solved' ? { name: m.solvedName, personId: m.solvedPersonId || null } : null };
  };
  route('GET', '/api/mystery', async (req, res, { user, query }) => {
    const status = query.get('status') === 'solved' ? 'solved' : 'open';
    const list = db.mystery.filter(m => inTree(user, m) && m.status === status).sort((a, b) => b.ts - a.ts).slice(0, 50);
    send(res, 200, list.map(m => fmtMystery(m, user)));
  });
  route('GET', '/api/mystery/count', async (req, res, { user }) => send(res, 200, { open: db.mystery.filter(m => inTree(user, m) && m.status === 'open' && m.authorId !== user.id).length }));
  route('POST', '/api/mystery', async (req, res, { user, body }) => {
    if (user.verified === false) return send(res, 403, { error: 'Please verify your email first (check your inbox).' });
    if (!body.photo) return send(res, 400, { error: 'Add the photo first.' });
    if (db.mystery.filter(m => m.authorId === user.id && m.status === 'open').length >= MAX_OPEN) return send(res, 400, { error: 'You have 5 photos waiting for names. Confirm or remove one first.' });
    user.mysteryLog = (user.mysteryLog || []).filter(t => Date.now() - t < 864e5);   // deleting a photo does not give the quota back
    if (user.mysteryLog.length >= PER_DAY) return send(res, 429, { error: 'You are posting very quickly. Try again tomorrow.' });
    const r = await saveImage(body.photo);
    if (r.error) return send(res, 400, r);
    const m = { id: uid(), treeId: user.treeId, authorId: user.id, photo: r.file, caption: clean(body.caption, 300), year: yearOrNull(body.year), place: clean(body.place, 100), status: 'open', ts: Date.now(), guesses: [] };
    db.mystery.push(m); user.mysteryLog.push(Date.now());
    for (const u of db.users) if (u.treeId === user.treeId && u.id !== user.id && !isBlocked(u.id, user.id)) notify(u.id, 'family', `${user.name} needs help naming someone in an old photo.`, 'family');
    save(); send(res, 200, fmtMystery(m, user));
  });
  const mine = (user, id) => db.mystery.find(x => x.id === id && inTree(user, x));
  route('POST', '/api/mystery/:id/guess', async (req, res, { user, params, body }) => {
    const m = mine(user, params.id);
    if (!m) return send(res, 404, { error: 'Not found.' });
    if (m.status !== 'open') return send(res, 400, { error: 'This photo has already been named.' });
    const name = clean(body.name, 80);
    if (name.length < 2) return send(res, 400, { error: 'Type who you think it is.' });
    const same = m.guesses.find(g => g.name.toLowerCase() === name.toLowerCase());
    if (same) { if (!same.votes.includes(user.id)) same.votes.push(user.id); save(); return send(res, 200, fmtMystery(m, user)); }   // the same name counts as agreeing
    if (m.guesses.filter(g => g.userId === user.id).length >= MAX_GUESSES) return send(res, 400, { error: 'You can suggest up to 3 names per photo.' });
    m.guesses.push({ id: uid(), userId: user.id, name, note: clean(body.note, 200), votes: [user.id], ts: Date.now() });
    if (m.authorId !== user.id) notify(m.authorId, 'family', `${user.name} thinks they know someone in your old photo: ${name}.`, 'family');
    save(); send(res, 200, fmtMystery(m, user));
  });
  route('POST', '/api/mystery/:id/vote', async (req, res, { user, params, body }) => {
    const m = mine(user, params.id), g = m && m.guesses.find(x => x.id === body.guessId);
    if (!g) return send(res, 404, { error: 'Not found.' });
    if (m.status !== 'open') return send(res, 400, { error: 'This photo has already been named.' });
    g.votes = g.votes.includes(user.id) ? g.votes.filter(i => i !== user.id) : [...g.votes, user.id];
    save(); send(res, 200, fmtMystery(m, user));
  });
  // the person who posted it confirms a name; optionally the photo is added to that relative's page as a memory
  route('POST', '/api/mystery/:id/solve', async (req, res, { user, params, body }) => {
    const m = mine(user, params.id);
    if (!m || m.authorId !== user.id) return send(res, 404, { error: 'Not found.' });
    if (m.status !== 'open') return send(res, 400, { error: 'This photo is already named.' });
    const g = body.guessId ? m.guesses.find(x => x.id === body.guessId) : null;
    const name = g ? g.name : clean(body.name, 80);
    if (!name) return send(res, 400, { error: 'Choose the right name.' });
    const person = body.personId ? findPerson(user, String(body.personId)) : null;
    if (body.personId && !person) return send(res, 404, { error: 'Not found.' });
    m.status = 'solved'; m.solvedName = name; m.solvedGuess = g ? g.id : null; m.solvedPersonId = person ? person.id : null;
    if (person) {   // a copy, so removing the question later never removes the memory
      const buf = await files.get(m.photo);
      if (buf) { const file = crypto.randomBytes(12).toString('hex') + '.' + m.photo.split('.').pop(); await files.put(file, buf);
        db.memories.push({ id: uid(), treeId: user.treeId, personId: person.id, authorId: user.id, text: [m.caption, m.year ? String(m.year) : '', m.place].filter(Boolean).join(' · '), photo: file, ts: Date.now() }); }
    }
    for (const id of new Set(m.guesses.map(x => x.userId))) if (id !== user.id) notify(id, 'family', `${user.name} confirmed the name in the old photo: ${name}. Thank you for helping!`, 'family');
    save(); send(res, 200, fmtMystery(m, user));
  });
  route('POST', '/api/mystery/:id/reopen', async (req, res, { user, params }) => {
    const m = mine(user, params.id);
    if (!m || m.authorId !== user.id) return send(res, 404, { error: 'Not found.' });
    if (m.status !== 'open' && db.mystery.filter(x => x.authorId === user.id && x.status === 'open').length >= MAX_OPEN) return send(res, 400, { error: 'You have 5 photos waiting for names. Confirm or remove one first.' });
    m.status = 'open'; m.solvedName = null; m.solvedGuess = null; m.solvedPersonId = null; save(); send(res, 200, fmtMystery(m, user));
  });
  route('DELETE', '/api/mystery/:id', async (req, res, { user, params }) => {
    const m = db.mystery.find(x => x.id === params.id && x.authorId === user.id);
    if (!m) return send(res, 404, { error: 'Not found.' });
    removeFile(m.photo); db.mystery = db.mystery.filter(x => x !== m); save(); send(res, 200, { ok: true });
  });
  const baseAllowed = ctx.mediaAllowed;
  ctx.mediaAllowed = (user, file) => {
    const m = db.mystery.find(x => x.photo === file);
    if (m) return inTree(user, m);
    return baseAllowed ? baseAllowed(user, file) : false;
  };
  ctx.deleteHooks.push(user => {
    db.mystery.filter(m => m.authorId === user.id).forEach(m => removeFile(m.photo));
    db.mystery = db.mystery.filter(m => m.authorId !== user.id);
    db.mystery.forEach(m => { m.guesses = m.guesses.filter(g => g.userId !== user.id); m.guesses.forEach(g => { g.votes = g.votes.filter(v => v !== user.id); }); });
  });
};
