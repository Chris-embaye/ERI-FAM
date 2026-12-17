// v9: hometown and village communities, voice notes, and "Who is this?" photo identification.
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, notify, files } = ctx;
  const { userById, searchPlaces, removeFile } = ctx;
  const crypto = require('crypto');

  // ======================================================================
  // Place communities: one public group per village / town / city, created by whoever arrives first
  // ======================================================================
  const keyOf = p => (p.countryCode + '|' + p.name).toLowerCase();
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
    const name = clean(body.name, 80), cc = String(body.countryCode || '').toUpperCase().slice(0, 2);
    const p = searchPlaces(name, { country: cc || null, kind: 'place', limit: 15 }).find(h => h.name === name && (!cc || h.countryCode === cc));
    if (!p) return send(res, 400, { error: 'Choose a place from the list.' });
    let g = groupOf(p), created = false;
    if (g && g.members.includes(user.id)) return send(res, 200, { id: g.id, name: g.name, memberCount: g.members.length, created: false });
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
  route('POST', '/api/upload/audio', async (req, res, { user }) => {
    if (pendingOf(user.id).length >= 30) { req.resume(); return send(res, 429, { error: 'Too many unused uploads. Post or remove some first.' }); }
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
      || (dm && (dm.from === user.id || dm.to === user.id))
      || (gm && (() => { const g = db.groups.find(x => x.id === gm.groupId); return !!g && g.members.includes(user.id) && !ctx.isBlocked(user.id, gm.authorId); })())
      || (post && ctx.canSeePost(user, post));
    if (!ok) return send(res, 404, { error: 'Not found.' });
    const buf = await files.get(f);
    if (!buf) return send(res, 404, { error: 'Not found.' });
    const mime = (audioType(buf) || { mime: 'application/octet-stream' }).mime, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const head = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
    if (m && (m[1] || m[2])) {
      const a = m[1] === '' ? buf.length - Number(m[2]) : Number(m[1]), b = m[1] === '' || m[2] === '' ? buf.length - 1 : Math.min(Number(m[2]), buf.length - 1);
      if (!(a >= 0 && a <= b && a < buf.length)) { res.writeHead(416, { 'Content-Range': `bytes */${buf.length}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${buf.length}`, 'Content-Length': b - a + 1 }); return res.end(buf.subarray(a, b + 1));
    }
    res.writeHead(200, { ...head, 'Content-Length': buf.length }); res.end(buf);
  }, true, true);
};
