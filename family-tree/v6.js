// Places (GeoNames), full settings (profile, privacy, notifications, appearance), comments v2 (replies, edit, likes),
// reaction lists, saved posts, mute, data export, profile name change, extra search.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, notify } = ctx;
  const { userById, isBlocked, publicUser, settingsOf } = ctx;
  const connected = (a, b) => db.connections.some(c => c.status === 'accepted' && ((c.fromId === a && c.toId === b) || (c.fromId === b && c.toId === a)));

  // ======================================================================
  // Places: every GeoNames place with 5,000+ people, plus every populated place in Eritrea
  // ======================================================================
  const strip = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’'`‘.\-]/g, ' ').replace(/\s+/g, ' ').trim();
  let PLACES = null;
  function loadPlaces() {
    if (PLACES) return PLACES;
    const file = path.join(__dirname, 'static-data', 'places.json.gz');
    let data = { countries: [], rows: [] };
    try { data = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')); } catch (e) { console.error('places data missing:', e.message); }
    const countries = data.countries.map(([code, name]) => ({ code, name }));
    const rows = data.rows.map(r => ({ name: r[0], cc: r[2], region: r[3], pop: r[4], kind: r[6], keys: [r[0], r[1], ...String(r[5] || '').split('|')].filter(Boolean).map(strip) }));
    PLACES = { countries, rows, byCode: new Map(countries.map(c => [c.code, c])) };
    return PLACES;
  }
  const placeLabel = r => { const c = PLACES.countries[r.cc]; return [r.name, r.region && r.region !== r.name ? r.region : '', c && c.name].filter(Boolean).join(', '); };
  function searchPlaces(q, { country, limit = 8, kind } = {}) {
    const P = loadPlaces(), n = strip(q);
    if (n.length < 2) return [];
    const ccIdx = country ? P.countries.findIndex(c => c.code === country) : -1;
    const hits = [];
    for (const r of P.rows) {
      if (ccIdx >= 0 && r.cc !== ccIdx) continue;
      if (kind === 'place' && r.kind === 1) continue;
      let best = 0;
      for (const k of r.keys) {
        let s = 0;
        if (k === n) s = 100; else if (k.startsWith(n)) s = 80; else if (k.includes(' ' + n)) s = 55; else if (n.length >= 4 && k.includes(n)) s = 25;
        if (s > best) best = s;
      }
      if (!best) continue;
      const cc = P.countries[r.cc];
      hits.push({ r, s: best + Math.log10(r.pop + 1) * 4 + (r.kind === 2 ? 12 : 0) + (cc && cc.code === 'ER' ? 6 : 0) - (r.kind === 1 ? 8 : 0) });
    }
    hits.sort((a, b) => b.s - a.s);
    const seen = new Set(), out = [];
    for (const { r } of hits) {
      const c = P.countries[r.cc], label = placeLabel(r);
      if (seen.has(label)) continue; seen.add(label);
      out.push({ name: r.name, region: r.region || '', country: c ? c.name : '', countryCode: c ? c.code : '', label, admin: r.kind === 1 });
      if (out.length >= Math.min(15, limit)) break;
    }
    return out;
  }
  route('GET', '/api/places', async (req, res, { query }) => {
    const country = String(query.get('country') || '').toUpperCase().slice(0, 2);
    send(res, 200, searchPlaces(String(query.get('q') || '').slice(0, 60), { country: country || null, limit: Number(query.get('limit')) || 8, kind: query.get('kind') === 'place' ? 'place' : null }));
  });
  route('GET', '/api/countries', async (req, res) => send(res, 200, loadPlaces().countries));
  ctx.searchPlaces = searchPlaces;
  ctx.countryName = code => { const c = code && loadPlaces().byCode.get(code); return c ? c.name : ''; };

  // ======================================================================
  // Settings: profile, privacy, notifications, appearance
  // ======================================================================
  const CATS = ['comments', 'reactions', 'mentions', 'shares', 'follows', 'connections', 'messages', 'groups', 'events', 'family'];
  const CAT_OF = { comment: 'comments', like: 'reactions', mention: 'mentions', share: 'shares', follow: 'follows', 'connection-request': 'connections', 'connection-accepted': 'connections',
    message: 'messages', group: 'groups', event: 'events', 'merge-request': 'family', 'merge-accepted': 'family', memory: 'family', joined: 'family' };
  const PRIV_ENUM = { profileVisibility: ['everyone', 'connections', 'family'], allowRequests: ['everyone', 'nobody'], allowMentions: ['everyone', 'connections', 'nobody'], defaultAudience: ['family', 'friends', 'public'] };
  const PRIV_BOOL = { showCity: true, allowShares: true };
  const PREF_ENUM = { theme: ['system', 'light', 'dark'], fontSize: ['normal', 'small', 'large'], timeFormat: ['12', '24'], calendar: ['gregorian', 'eritrean'] };
  const PREF_BOOL = { reduceMotion: false, autoplay: true, easyMode: false, dataSaver: false };
  const priv = u => { const s = settingsOf(u), p = s.privacy || {}; const o = {}; for (const k in PRIV_ENUM) o[k] = PRIV_ENUM[k].includes(p[k]) ? p[k] : PRIV_ENUM[k][0]; for (const k in PRIV_BOOL) o[k] = typeof p[k] === 'boolean' ? p[k] : PRIV_BOOL[k]; return o; };
  const notifOf = u => { const s = settingsOf(u), n = s.notif || {}; const o = {}; for (const c of CATS) { const x = n[c] || {}; o[c] = { app: x.app !== false, push: x.push !== false, email: x.email === true }; } return o; };
  const prefsOf = u => { const s = settingsOf(u), p = s.prefs || {}; const o = {}; for (const k in PREF_ENUM) o[k] = PREF_ENUM[k].includes(p[k]) ? p[k] : PREF_ENUM[k][0]; for (const k in PREF_BOOL) o[k] = typeof p[k] === 'boolean' ? p[k] : PREF_BOOL[k]; return o; };
  ctx.priv = priv;
  ctx.notifPref = (userId, type) => { const u = userById(userId); return u ? notifOf(u)[CAT_OF[type] || 'family'] : { app: true, push: true, email: false }; };
  const lastMail = new Map();
  ctx.emailNotify = (userId, text) => {
    const u = userById(userId); if (!u || u.verified === false || !ctx.mail) return;
    if (Date.now() - (lastMail.get(userId) || 0) < 10 * 60 * 1000) return; // at most one notification email per 10 minutes
    lastMail.set(userId, Date.now());
    const mt = require('./mailtext').activityMail(u.lang, require('./servertr').translateServerText(text, u.lang));
    ctx.mail(u.email, mt.subject, mt.text).catch(() => {});
  };
  const allSettings = u => { const s = settingsOf(u); return { ...s, country: s.country || '', hometown: s.hometown || '', occupation: s.occupation || '', languages: Array.isArray(s.languages) ? s.languages : [],
    privacy: priv(u), notif: notifOf(u), prefs: prefsOf(u), categories: CATS, name: u.name, email: u.email, muted: (s.muted || []).length }; };
  route('GET', '/api/settings/all', async (req, res, { user }) => send(res, 200, allSettings(user)));
  route('PUT', '/api/settings/all', async (req, res, { user, body }) => {
    const s = settingsOf(user);
    if ('country' in body) {
      const code = String(body.country || '').toUpperCase();
      if (code && !loadPlaces().byCode.has(code)) return send(res, 400, { error: 'Unknown country.' });
      s.country = code;
    }
    if ('hometown' in body) s.hometown = clean(body.hometown, 80);
    if ('occupation' in body) s.occupation = clean(body.occupation, 80);
    if ('languages' in body) s.languages = (Array.isArray(body.languages) ? body.languages : []).map(x => clean(x, 30)).filter(Boolean).slice(0, 8);
    if (body.privacy && typeof body.privacy === 'object') {
      s.privacy = s.privacy || {};
      for (const k in PRIV_ENUM) if (k in body.privacy && PRIV_ENUM[k].includes(body.privacy[k])) s.privacy[k] = body.privacy[k];
      for (const k in PRIV_BOOL) if (k in body.privacy) s.privacy[k] = !!body.privacy[k];
    }
    if (body.notif && typeof body.notif === 'object') {
      s.notif = s.notif || {};
      for (const c of CATS) if (body.notif[c] && typeof body.notif[c] === 'object') {
        const x = s.notif[c] = s.notif[c] || {};
        for (const ch of ['app', 'push', 'email']) if (ch in body.notif[c]) x[ch] = !!body.notif[c][ch];
      }
    }
    if (body.prefs && typeof body.prefs === 'object') {
      s.prefs = s.prefs || {};
      for (const k in PREF_ENUM) if (k in body.prefs && PREF_ENUM[k].includes(String(body.prefs[k]))) s.prefs[k] = String(body.prefs[k]);
      for (const k in PREF_BOOL) if (k in body.prefs) s.prefs[k] = !!body.prefs[k];
    }
    save(); send(res, 200, allSettings(user));
  });
  route('PUT', '/api/profile', async (req, res, { user, body }) => {
    const name = clean(body.name, 120);
    if (!name) return send(res, 400, { error: 'Name is required.' });
    const person = db.people.find(p => p.id === user.personId);
    if (person && person.name === user.name) person.name = name;
    user.name = name; save();
    send(res, 200, { name });
  });

  // ======================================================================
  // Mute (hide someone's posts from your home feed without blocking), saved posts, data export
  // ======================================================================
  const muted = u => settingsOf(u).muted || (settingsOf(u).muted = []);
  route('GET', '/api/mute', async (req, res, { user }) => send(res, 200, muted(user).map(userById).filter(Boolean).map(u => ({ id: u.id, name: u.name, avatar: publicUser(u).avatar }))));
  route('POST', '/api/mute/:uid', async (req, res, { user, params }) => {
    const t = userById(params.uid);
    if (!t || t.id === user.id) return send(res, 404, { error: 'Person not found.' });
    if (!muted(user).includes(t.id)) { if (muted(user).length >= 200) return send(res, 400, { error: 'Too many entries.' }); muted(user).push(t.id); save(); }
    send(res, 200, { ok: true });
  });
  route('DELETE', '/api/mute/:uid', async (req, res, { user, params }) => { settingsOf(user).muted = muted(user).filter(i => i !== params.uid); save(); send(res, 200, { ok: true }); });
  const origHome = ctx.inHomeFeed;
  ctx.inHomeFeed = (user, p) => origHome(user, p) && (p.authorId === user.id || !muted(user).includes(p.authorId));

  route('POST', '/api/posts/:id/save', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !ctx.canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    user.saved = user.saved || [];
    const had = user.saved.includes(p.id);
    if (had) user.saved = user.saved.filter(i => i !== p.id);
    else { if (user.saved.length >= 500) return send(res, 400, { error: 'Too many saved posts.' }); user.saved.unshift(p.id); }
    save(); send(res, 200, { saved: !had });
  });
  route('GET', '/api/saved', async (req, res, { user }) => {
    const out = [];
    for (const id of user.saved || []) { const p = db.posts.find(x => x.id === id); if (p && ctx.canSeePost(user, p)) out.push(ctx.fmtPost(p, user)); if (out.length >= 50) break; }
    send(res, 200, out);
  });
  const origDecorate = ctx.decoratePost;
  ctx.decoratePost = (p, viewer, base) => ({ ...origDecorate(p, viewer, base), saved: (viewer.saved || []).includes(p.id), canShare: (() => { const root = (p.sharedFrom && db.posts.find(x => x.id === p.sharedFrom)) || p; return root.audience === 'public' && !root.groupId && priv(userById(root.authorId) || viewer).allowShares !== false; })() });
  route('GET', '/api/posts/:id', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !ctx.canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    send(res, 200, ctx.fmtPost(p, user));
  });
  route('GET', '/api/posts/:id/reactions', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !ctx.canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    const by = {}, total = { n: 0 };
    for (const [uid_, type] of Object.entries(p.reactions || {})) {
      const u = userById(uid_); if (!u || isBlocked(user.id, u.id)) continue;
      (by[type] = by[type] || []).push({ id: u.id, name: u.name, avatar: publicUser(u).avatar }); total.n++;
    }
    send(res, 200, { total: total.n, by });
  });

  route('GET', '/api/export', async (req, res, { user }) => {
    const mine = db.posts.filter(p => p.authorId === user.id);
    const data = {
      exportedAt: new Date().toISOString(),
      account: { name: user.name, email: user.email, createdAt: user.createdAt, language: user.lang || 'en', settings: allSettings(user) },
      familyTree: db.people.filter(p => p.treeId === user.treeId).map(p => ({ name: p.name, gender: p.gender, birthYear: p.birthYear, deathYear: p.deathYear, birthPlace: p.birthPlace, village: p.village, region: p.region, notes: p.notes, fatherId: p.fatherId, motherId: p.motherId, spouseId: p.spouseId, id: p.id })),
      posts: mine.map(p => ({ id: p.id, text: p.text, audience: p.audience, ts: new Date(p.ts).toISOString(), tags: p.tags || [], photos: (p.photos || []).length, video: !!p.video })),
      comments: db.posts.flatMap(p => (p.comments || []).filter(c => c.authorId === user.id).map(c => ({ postId: p.id, text: c.text, ts: new Date(c.ts).toISOString() }))),
      schoolsAndPlaces: db.history.filter(h => h.userId === user.id),
      following: db.follows.filter(f => f.followerId === user.id).length, followers: db.follows.filter(f => f.followeeId === user.id).length,
      connections: db.connections.filter(c => c.status === 'accepted' && (c.fromId === user.id || c.toId === user.id)).length,
      savedPosts: user.saved || [],
    };
    res.setHeader('Content-Disposition', 'attachment; filename="eri-fam-my-data.json"');
    send(res, 200, data);
  });

  // ======================================================================
  // Comments v2: replies, edit, likes, older comments, mention and reply alerts
  // ======================================================================
  const canSee = (user, p) => p && ctx.canSeePost(user, p);
  const mentionable = (user, u) => u && u.id !== user.id && !isBlocked(user.id, u.id) && ctx.mentionOk(user, u);
  route('POST', '/api/posts/:id/comments', async (req, res, { user, params, body }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!canSee(user, p)) return send(res, 404, { error: 'Not found.' });
    const text = clean(body.text, 1000);
    if (!text) return send(res, 400, { error: 'Comment is empty.' });
    if (p.comments.length >= 500) return send(res, 400, { error: 'This post has too many comments.' });
    let parent = null;
    if (body.parentId) { parent = p.comments.find(c => c.id === body.parentId); if (!parent) return send(res, 404, { error: 'Not found.' }); if (parent.parentId) parent = p.comments.find(c => c.id === parent.parentId) || parent; }
    const c = { id: uid(), authorId: user.id, text, ts: Date.now(), likes: [], parentId: parent ? parent.id : null };
    p.comments.push(c);
    const told = new Set([user.id]);
    for (const u of db.users) if (text.includes('@' + u.name) && !told.has(u.id) && mentionable(user, u) && told.size < 6) { told.add(u.id); notify(u.id, 'mention', `${user.name} mentioned you in a comment.`, 'feed'); }
    if (parent && !told.has(parent.authorId)) { told.add(parent.authorId); notify(parent.authorId, 'comment', `${user.name} replied to your comment.`, 'feed'); }
    if (!told.has(p.authorId)) notify(p.authorId, 'comment', `${user.name} commented on your post.`, 'feed');
    save(); send(res, 200, ctx.fmtComment(c, user));
  });
  route('GET', '/api/posts/:id/comments', async (req, res, { user, params, query }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!canSee(user, p)) return send(res, 404, { error: 'Not found.' });
    const before = Number(query.get('before')) || Infinity;
    const vis = p.comments.filter(c => userById(c.authorId) && !isBlocked(user.id, c.authorId));
    const tops = vis.filter(c => !c.parentId && c.ts < before);
    const page = tops.slice(-10), ids = new Set(page.map(c => c.id));
    send(res, 200, { hasMore: tops.length > page.length, comments: vis.filter(c => (c.parentId ? ids.has(c.parentId) : ids.has(c.id))).map(c => ctx.fmtComment(c, user)) });
  });
  route('PUT', '/api/posts/:pid/comments/:cid', async (req, res, { user, params, body }) => {
    const p = db.posts.find(x => x.id === params.pid), c = p && p.comments.find(x => x.id === params.cid);
    if (!c || c.authorId !== user.id) return send(res, 404, { error: 'Not found.' });
    const text = clean(body.text, 1000);
    if (!text) return send(res, 400, { error: 'Comment is empty.' });
    c.text = text; c.editedAt = Date.now(); save(); send(res, 200, ctx.fmtComment(c, user));
  });
  route('POST', '/api/posts/:pid/comments/:cid/like', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.pid), c = p && p.comments.find(x => x.id === params.cid);
    if (!c || !canSee(user, p)) return send(res, 404, { error: 'Not found.' });
    c.likes = c.likes || [];
    const had = c.likes.includes(user.id);
    c.likes = had ? c.likes.filter(i => i !== user.id) : c.likes.concat(user.id);
    if (!had && c.authorId !== user.id) notify(c.authorId, 'like', `${user.name} liked your comment.`, 'feed');
    save(); send(res, 200, { liked: !had, likes: c.likes.length });
  });
  route('DELETE', '/api/posts/:pid/comments/:cid', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.pid), c = p && p.comments.find(x => x.id === params.cid);
    const g = p && ctx.isGroupAdmin(user, p);
    if (!c || (c.authorId !== user.id && p.authorId !== user.id && !g)) return send(res, 404, { error: 'Not found.' });
    p.comments = p.comments.filter(x => x.id !== c.id && x.parentId !== c.id); save();
    send(res, 200, { ok: true });
  });

  // ======================================================================
  // Search beyond people: groups and hashtags
  // ======================================================================
  route('GET', '/api/search/extra', async (req, res, { user, query }) => {
    const q = String(query.get('q') || '').trim().toLowerCase().replace(/^#/, '').slice(0, 60);
    if (q.length < 2) return send(res, 200, { groups: [], tags: [], places: [] });
    const groups = (db.groups || []).filter(g => g.name.toLowerCase().includes(q) && (g.privacy === 'public' || (g.members || []).includes(user.id)))
      .slice(0, 5).map(g => ({ id: g.id, name: g.name, privacy: g.privacy, members: (g.members || []).length }));
    const counts = {};
    for (const p of db.posts) if (Date.now() - p.ts < 90 * 864e5 && p.audience === 'public' && !p.groupId) for (const t of p.tags || []) if (t.includes(q)) counts[t] = (counts[t] || 0) + 1;
    const tags = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tag, n]) => ({ tag, posts: n }));
    send(res, 200, { groups, tags, places: searchPlaces(q, { limit: 4, kind: 'place' }) });
  });
};
