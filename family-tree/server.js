// Eri-Fam Family Tree — Phase 1 MVP server (zero dependencies, Node 18+)
// Run: node server.js   →  http://localhost:3000
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC = path.join(__dirname, 'public');

// ---------- storage (file or Postgres — see store.js) ----------
const store = require('./store').createStore({ dataDir: DATA_DIR, databaseUrl: process.env.DATABASE_URL, s3: require('./s3').s3Config() });
const db = store.db;
const save = () => store.save();
const ready = store.ready;
const uid = () => crypto.randomBytes(8).toString('hex');

// ---------- auth helpers ----------
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}
function checkPw(pw, stored) {
  const [salt, hash] = stored.split(':');
  const h = crypto.scryptSync(pw, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash));
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(c => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}
function currentUser(req) {
  const t = parseCookies(req).sid;
  const s = t && db.sessions[t];
  if (!s || s.exp < Date.now()) return null;
  const u = db.users.find(x => x.id === s.userId) || null;
  return u && !u.suspended ? u : null;
}
const isHttps = req => process.env.COOKIE_SECURE === '1' || (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function startSession(req, res, userId) {
  const sid = crypto.randomBytes(24).toString('hex');
  db.sessions[sid] = { userId, exp: Date.now() + 30 * 864e5, created: Date.now(), ua: String(req.headers['user-agent'] || '').slice(0, 160) };
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${isHttps(req) ? '; Secure' : ''}`);
  save();
}

// ---------- helpers ----------
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', d => { b += d; if (b.length > 3.5e6) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
  });
}
const clean = (s, n = 120) => String(s == null ? '' : s).trim().slice(0, n);
const yearOrNull = v => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 && n < 3000 ? n : null;
};
const PERSON_STATUS = ['known', 'unknown', 'missing'];   // known · name not known · lost contact
const statusOf = v => PERSON_STATUS.includes(v) ? v : 'known';
// a stand-in name for someone whose real name isn't known yet, e.g. "Unknown father"
function unknownName(relation, gender) {
  const f = gender === 'female', m = gender === 'male';
  const word = { parent: f ? 'mother' : m ? 'father' : 'parent', child: f ? 'daughter' : m ? 'son' : 'child', spouse: f ? 'wife' : m ? 'husband' : 'spouse', sibling: f ? 'sister' : m ? 'brother' : 'sibling' }[relation];
  return word ? 'Unknown ' + word : 'Unknown relative';
}
const publicPerson = p => ({
  id: p.id, name: p.name, gender: p.gender, birthYear: p.birthYear, deathYear: p.deathYear,
  birthPlace: p.birthPlace, village: p.village || '', region: p.region || '', notes: p.notes, fatherId: p.fatherId, motherId: p.motherId,
  birthMonth: p.birthMonth || null, birthDay: p.birthDay || null, candles: (p.candles || []).length,
  spouseId: p.spouseId, claimed: !!p.claimedBy, photo: personPhoto(p),
  status: statusOf(p.status), lastSeenPlace: p.lastSeenPlace || '', lastSeenYear: p.lastSeenYear || null,
});
// a person's picture: one uploaded for them, else the avatar of the account that claimed them
function personPhoto(p) {
  if (p.photo) return '/api/avatars/' + p.photo;
  const u = p.claimedBy && db.users.find(x => x.id === p.claimedBy);
  return u && u.avatar ? '/api/avatars/' + u.avatar : null;
}
function treePeople(treeId) { return db.people.filter(p => p.treeId === treeId); }
function findPerson(user, id) { return db.people.find(p => p.id === id && p.treeId === user.treeId); }

// Would making `parentId` a parent of `childId` create a cycle?
function isAncestor(treeId, maybeAncestorId, personId) {
  const seen = new Set();
  const stack = [personId];
  while (stack.length) {
    const id = stack.pop();
    if (id === maybeAncestorId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const p = db.people.find(x => x.id === id && x.treeId === treeId);
    if (p) { if (p.fatherId) stack.push(p.fatherId); if (p.motherId) stack.push(p.motherId); }
  }
  return false;
}

// ---------- API ----------
const routes = [];
const route = (method, pattern, handler, auth = true, raw = false) =>
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, auth, raw });
// Short invite codes: 8 characters, no look-alikes (no 0/O, 1/I/L), shown as XXXX-XXXX. Easy to read over the phone.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newInviteCode() {
  for (;;) {
    let c = ''; for (const b of crypto.randomBytes(8)) c += CODE_ALPHABET[b % CODE_ALPHABET.length];
    if (!Object.values(db.invites).some(i => i.code === c)) return c;
  }
}
function normalizeCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function notify(userId, type, text, link) {
  const pref = ctx.notifPref ? ctx.notifPref(userId, type) : { app: true, push: true, email: false }; // Settings → Notifications
  if ((pref.app || pref.push) && ctx.push) ctx.push(userId, { type: 'notify', text, pref });
  if (pref.app) db.notifications.push({ id: uid(), userId, type, text, link: link || null, ts: Date.now(), read: false });
  if (pref.email && ctx.emailNotify) ctx.emailNotify(userId, text);
  save();
}
const DEFAULT_SETTINGS = () => ({ discoverable: false, city: '', bio: '', hideBirthday: false, village: '', region: '' });
const intIn = (v, lo, hi) => { const n = parseInt(v, 10); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

route('POST', '/api/signup', async (req, res, { body }) => {
  const email = clean(body.email).toLowerCase();
  const name = clean(body.name);
  const password = String(body.password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Enter a valid email.' });
  if (!name) return send(res, 400, { error: 'Enter your name.' });
  if (password.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters.' });
  if (db.users.some(u => u.email === email)) return send(res, 409, { error: 'That email is already registered.' });

  let treeId, personId;
  const invite = body.invite && db.invites[body.invite];
  if (invite) {
    // joining an existing family tree and claiming the invited person
    const person = db.people.find(p => p.id === invite.personId);
    if (!person || person.claimedBy) return send(res, 400, { error: 'This invite is no longer valid.' });
    treeId = person.treeId; personId = person.id;
  } else {
    treeId = uid(); personId = uid();
    db.trees.push({ id: treeId });
    db.people.push({ id: personId, treeId, name, gender: clean(body.gender, 10), birthYear: yearOrNull(body.birthYear),
      deathYear: null, birthPlace: '', notes: '', fatherId: null, motherId: null, spouseId: null, claimedBy: null });
  }
  const user = { id: uid(), email, name, pass: hashPw(password), treeId, personId, settings: DEFAULT_SETTINGS(), verified: false, avatar: null, onboarded: false, createdAt: Date.now(),
    lang: ['ar', 'ti'].includes(body.lang) ? body.lang : 'en', invitedAt: null };
  db.users.push(user);
  const person = db.people.find(p => p.id === personId);
  person.claimedBy = user.id;
  if (invite) {
    const inviter = db.users.find(u => u.id === invite.createdBy);
    if (inviter) { notify(inviter.id, 'joined', `${name} joined your family tree.`); user.vouches = [{ by: inviter.id, ts: Date.now(), via: 'invite' }]; } // the person who invited them knows them
    delete db.invites[body.invite];
  }
  startSession(req, res, user.id);
  save();
  const devToken = ctx.sendVerification ? ctx.sendVerification(user, req) : null;
  send(res, 200, { ok: true, ...(process.env.NODE_ENV !== 'production' && devToken ? { devToken } : {}) });
}, false);

route('POST', '/api/login', async (req, res, { body }) => {
  const user = db.users.find(u => u.email === clean(body.email).toLowerCase());
  if (!user || !checkPw(String(body.password || ''), user.pass)) return send(res, 401, { error: 'Wrong email or password.' });
  if (user.suspended) return send(res, 403, { error: 'This account is suspended.' });
  startSession(req, res, user.id);
  send(res, 200, { ok: true });
}, false);

route('POST', '/api/logout', async (req, res) => {
  const t = parseCookies(req).sid;
  if (t) { delete db.sessions[t]; save(); }
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  send(res, 200, { ok: true });
}, false);

route('PUT', '/api/lang', async (req, res, { user, body }) => {
  if (!['en', 'ar', 'ti'].includes(body.lang)) return send(res, 400, { error: 'Unsupported language.' });
  user.lang = body.lang; save(); send(res, 200, { ok: true });
});

route('POST', '/api/onboarded', async (req, res, { user }) => { user.onboarded = true; save(); send(res, 200, { ok: true }); });

route('GET', '/api/me', async (req, res, { user }) => {
  send(res, 200, { id: user.id, name: user.name, email: user.email, personId: user.personId, settings: user.settings,
    verified: user.verified !== false, onboarded: user.onboarded !== false, avatar: user.avatar ? '/api/avatars/' + user.avatar : null,
    cover: user.cover ? '/api/avatars/' + user.cover : null, lang: user.lang || 'en', invited: !!user.invitedAt,
    admin: !!(ctx.isAdmin && ctx.isAdmin(user)), digest: user.digest !== false });
});

route('GET', '/api/invite-info/:token', async (req, res, { params }) => {
  const inv = db.invites[params.token];
  const person = inv && db.people.find(p => p.id === inv.personId);
  if (!person || person.claimedBy) return send(res, 404, { error: 'This invite is no longer valid.' });
  const inviter = db.users.find(u => u.id === inv.createdBy);
  send(res, 200, { personName: person.name, inviterName: inviter ? inviter.name : 'A relative' });
}, false);

route('GET', '/api/people', async (req, res, { user }) => {
  send(res, 200, treePeople(user.treeId).map(publicPerson));
});

// Create a person, optionally linked to an existing person with a relation.
route('POST', '/api/people', async (req, res, { user, body }) => {
  const status = statusOf(body.status);
  const name = clean(body.name) || (status === 'unknown' ? '\u0000unknown' : '');
  if (!name) return send(res, 400, { error: 'Name is required.' });
  const p = { id: uid(), treeId: user.treeId, name, gender: clean(body.gender, 10), status,
    lastSeenPlace: status === 'missing' ? clean(body.lastSeenPlace, 120) : '', lastSeenYear: status === 'missing' ? yearOrNull(body.lastSeenYear) : null,
    birthYear: yearOrNull(body.birthYear), deathYear: yearOrNull(body.deathYear),
    birthPlace: clean(body.birthPlace), village: clean(body.village, 80), region: clean(body.region, 80), notes: clean(body.notes, 1000),
    birthMonth: intIn(body.birthMonth, 1, 12), birthDay: intIn(body.birthMonth, 1, 12) ? intIn(body.birthDay, 1, 31) : null, candles: [],
    fatherId: null, motherId: null, spouseId: null, claimedBy: null };

  if (body.relation) {
    const anchor = findPerson(user, body.anchorId);
    if (!anchor) return send(res, 400, { error: 'Related person not found.' });
    switch (body.relation) {
      case 'parent': {
        const slot = p.gender === 'female' ? 'motherId' : 'fatherId';
        if (anchor[slot]) return send(res, 400, { error: `${anchor.name} already has a ${slot === 'motherId' ? 'mother' : 'father'}.` });
        if (!p.gender) p.gender = slot === 'motherId' ? 'female' : 'male';
        db.people.push(p); anchor[slot] = p.id;
        // if anchor already has the other parent, make them spouses
        const other = db.people.find(x => x.id === (slot === 'motherId' ? anchor.fatherId : anchor.motherId));
        if (other && !other.spouseId && !p.spouseId) { other.spouseId = p.id; p.spouseId = other.id; }
        break;
      }
      case 'child': {
        if (anchor.gender === 'female') p.motherId = anchor.id; else p.fatherId = anchor.id;
        if (anchor.spouseId) {
          if (anchor.gender === 'female') p.fatherId = anchor.spouseId; else p.motherId = anchor.spouseId;
        }
        db.people.push(p);
        break;
      }
      case 'spouse': {
        if (anchor.spouseId) return send(res, 400, { error: `${anchor.name} already has a spouse in the tree.` });
        db.people.push(p); p.spouseId = anchor.id; anchor.spouseId = p.id;
        break;
      }
      case 'sibling': {
        if (!anchor.fatherId && !anchor.motherId) {
          // create a placeholder-free link: siblings need a parent; ask user to add one first
          return send(res, 400, { error: `Add a parent for ${anchor.name} first, then add siblings.` });
        }
        p.fatherId = anchor.fatherId; p.motherId = anchor.motherId;
        db.people.push(p);
        break;
      }
      default: return send(res, 400, { error: 'Unknown relation.' });
    }
  } else {
    db.people.push(p);
  }
  if (p.name === '\u0000unknown') p.name = unknownName(body.relation, p.gender);
  save();
  send(res, 200, publicPerson(p));
});

route('PUT', '/api/people/:id', async (req, res, { user, body, params }) => {
  const p = findPerson(user, params.id);
  if (!p) return send(res, 404, { error: 'Not found.' });
  if (p.claimedBy && p.claimedBy !== user.id) return send(res, 403, { error: `${p.name} has an account — only they can edit their own details.` });
  if ('status' in body) {
    const next = statusOf(body.status);
    if (next === 'unknown' && !clean(body.name ?? p.name)) p.name = unknownName(null, p.gender);
    p.status = next;
    if (next !== 'missing') { p.lastSeenPlace = ''; p.lastSeenYear = null; }
  }
  if (p.status === 'missing') { if ('lastSeenPlace' in body) p.lastSeenPlace = clean(body.lastSeenPlace, 120); if ('lastSeenYear' in body) p.lastSeenYear = yearOrNull(body.lastSeenYear); }
  if ('name' in body) { const n = clean(body.name) || (statusOf(p.status) === 'unknown' ? unknownName(null, p.gender) : ''); if (!n) return send(res, 400, { error: 'Name is required.' }); p.name = n; }
  if ('gender' in body) p.gender = clean(body.gender, 10);
  if ('birthYear' in body) p.birthYear = yearOrNull(body.birthYear);
  if ('deathYear' in body) p.deathYear = yearOrNull(body.deathYear);
  if ('birthPlace' in body) p.birthPlace = clean(body.birthPlace);
  if ('village' in body) p.village = clean(body.village, 80);
  if ('region' in body) p.region = clean(body.region, 80);
  if ('birthMonth' in body) { p.birthMonth = intIn(body.birthMonth, 1, 12); p.birthDay = p.birthMonth ? intIn(body.birthDay, 1, 31) : null; }
  if ('notes' in body) p.notes = clean(body.notes, 1000);
  save();
  send(res, 200, publicPerson(p));
});

route('DELETE', '/api/people/:id', async (req, res, { user, params }) => {
  const p = findPerson(user, params.id);
  if (!p) return send(res, 404, { error: 'Not found.' });
  if (p.claimedBy) return send(res, 400, { error: 'This person has an account and cannot be deleted.' });
  // kept for 30 days so it can be undone (files are only deleted when the trash is emptied)
  const undo = ctx.trash ? ctx.trash.snapshotPerson(p) : null;
  if (!undo) { if (ctx.dropInterviewsOf) ctx.dropInterviewsOf(p.id); if (ctx.dropMemories) ctx.dropMemories(p.id); if (p.photo && ctx.removeFile) ctx.removeFile(p.photo); }
  db.people = db.people.filter(x => x.id !== p.id);
  db.people.forEach(x => {
    if (x.fatherId === p.id) x.fatherId = null;
    if (x.motherId === p.id) x.motherId = null;
    if (x.spouseId === p.id) x.spouseId = null;
  });
  Object.keys(db.invites).forEach(k => { if (db.invites[k].personId === p.id) delete db.invites[k]; });
  let trashId = null;
  if (undo) trashId = ctx.trash.add({ treeId: user.treeId, by: user.id, kind: 'person', label: p.name, data: undo });
  save();
  send(res, 200, { ok: true, undo: trashId });
});

route('POST', '/api/people/:id/invite', async (req, res, { user, params }) => {
  const p = findPerson(user, params.id);
  if (!p) return send(res, 404, { error: 'Not found.' });
  if (p.claimedBy) return send(res, 400, { error: `${p.name} already has an account.` });
  let token = Object.keys(db.invites).find(k => db.invites[k].personId === p.id);
  if (!token) {
    token = crypto.randomBytes(12).toString('hex');
    db.invites[token] = { personId: p.id, createdBy: user.id, ts: Date.now() };
  }
  if (!db.invites[token].code) db.invites[token].code = newInviteCode();
  if (!user.invitedAt) user.invitedAt = Date.now();
  save();
  send(res, 200, { token, code: db.invites[token].code });
});

// ---------- phases 2-5: merging, discovery, connections, chat, memories, privacy ----------
const ctx = { route, send, db, save, uid, clean, yearOrNull, findPerson, isAncestor, treePeople, publicPerson, notify,
  DATA_DIR, parseCookies, hashPw, checkPw, files: store.files, store, normalizeCode, limited: (req, key, max, ms) => limited(req, key, max, ms) };
require('./social')(ctx);
require('./extra')(ctx);
require('./more')(ctx);
require('./webpush').register(ctx);
require('./v4')(ctx);
require('./v5')(ctx);
require('./v6')(ctx);
require('./v7')(ctx);
require('./v8')(ctx);
require('./v9')(ctx);
require('./v10')(ctx);
require('./v11')(ctx);
require('./v15')(ctx);
require('./v16')(ctx);
require('./v17')(ctx);
require('./v18')(ctx);
require('./v14')(ctx);

// ---------- static files ----------
const MIME = { '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (pathname === '/' || !file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // single-page app fallback (e.g. /join/<token>)
    return fs.readFile(path.join(PUBLIC, 'index.html'), 'utf8', (e, d) => {
      if (e) { res.writeHead(500); return res.end(); }
      // link previews (WhatsApp and others read these tags)
      const meta = ctx.pageMeta ? ctx.pageMeta(pathname, req) : '';
      if (meta) d = d.replace('</head>', meta + '</head>');
      // links that carry a secret (/s/<token> share links, /unsubscribe/…) must never be indexed or leak through the referrer
      const secret = /^\/(s|unsubscribe|reset|join|post)\//.test(pathname);
      res.writeHead(200, { 'Content-Type': MIME['.html'], ...(secret ? { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' } : {}) }); res.end(d);
    });
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': /sw\.js$/.test(file) ? 'no-cache' : 'public, max-age=300' });
  fs.createReadStream(file).pipe(res);
}

// very small in-memory rate limiter for auth endpoints
const hits = new Map();
function limited(req, key, max, windowMs) {
  const ip = process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  const k = key + ':' + (ip || req.socket.remoteAddress || '');
  const now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'");
  if (url.pathname === '/healthz') return send(res, 200, { ok: true });
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, decodeURIComponent(url.pathname));
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      const upload = r.raw && req.method === 'POST'; // raw uploads (video) are streamed by the handler itself
      if (req.method !== 'GET' && req.method !== 'DELETE' && !upload && !/application\/json/.test(req.headers['content-type'] || ''))
        return send(res, 415, { error: 'Content-Type must be application/json.' });
      if (['/api/login', '/api/signup', '/api/forgot', '/api/reset'].includes(url.pathname) && limited(req, 'auth', 20, 5 * 60e3))
        return send(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
      const user = currentUser(req);
      if (user && ctx.touchUser) ctx.touchUser(user);
      if (r.auth && !user) return send(res, 401, { error: 'Please log in.' });
      const body = req.method === 'GET' || req.method === 'DELETE' || upload ? {} : await readBody(req);
      return await r.handler(req, res, { user, body, params: m.groups || {}, query: url.searchParams });
    }
    send(res, 404, { error: 'Not found.' });
  } catch (e) {
    console.error(e);
    send(res, 400, { error: 'Bad request.' });
  }
});

process.on('unhandledRejection', e => console.error('unhandled error:', e && e.message));
if (require.main === module) {
  ready.then(() => {
    server.listen(PORT, () => console.log(`Eri-Fam family tree running at http://localhost:${PORT} (data: ${store.kind === 'pg' ? 'PostgreSQL' : 'files in ' + DATA_DIR}; photos and videos: ${store.filesKind === 's3' ? 'bucket ' + process.env.S3_BUCKET : store.kind === 'pg' ? 'PostgreSQL' : 'files in ' + DATA_DIR})`));
    ctx.startTimers && ctx.startTimers();
    if (process.env.BACKUP_DIR) {
      if (store.kind === 'file') require('./backup').schedule({ dataDir: DATA_DIR, backupDir: process.env.BACKUP_DIR, keep: Number(process.env.BACKUP_KEEP) || 14, flush: () => save() });
      else console.log('BACKUP_DIR is ignored with PostgreSQL — use pg_dump or your provider\'s managed backups.');
    }
  }).catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
  // write everything out before the process goes away (deploys, Ctrl-C)
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { try { await store.close(); } finally { process.exit(0); } });
}
module.exports = server;
server.ready = ready;
server.store = store;
server.ctx = ctx;
