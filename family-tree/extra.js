// Eri-Fam — accounts (email verification, password reset), news feed, profiles,
// avatars, global search, GEDCOM import/export, relationship calculator.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, findPerson, isAncestor, treePeople, publicPerson, notify, DATA_DIR,
    hashPw, isBlocked, userById, connectionStatus, publicUser, settingsOf, canChat, textSim, nameSim, saveImage, removeFile } = ctx;

  // ======================================================================
  // Email verification & password reset
  // ======================================================================
  const sha = s => crypto.createHash('sha256').update(s).digest('hex');
  function issueToken(userId, type, ttlMs) {
    const raw = crypto.randomBytes(24).toString('hex');
    db.tokens = db.tokens.filter(t => !(t.userId === userId && t.type === type) && t.exp > Date.now());
    db.tokens.push({ h: sha(raw), userId, type, exp: Date.now() + ttlMs });
    save();
    return raw;
  }
  function useToken(raw, type) {
    const h = sha(String(raw || ''));
    const i = db.tokens.findIndex(t => t.h === h && t.type === type && t.exp > Date.now());
    if (i < 0) return null;
    const [t] = db.tokens.splice(i, 1);
    save();
    return t;
  }
  const baseUrl = req => process.env.BASE_URL || `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers.host}`;
  // Email delivery, first match wins:
  //   SMTP_URL (+ MAIL_FROM)  → any SMTP provider (see smtp.js)
  //   MAIL_WEBHOOK_URL        → JSON POST {to, subject, text} (Resend, SendGrid, Zapier, …)
  //   otherwise               → console + data/outbox.log so you can test locally
  async function mail(to, subject, text) {
    if (process.env.SMTP_URL) {
      try {
        await require('./smtp').send({ url: process.env.SMTP_URL, from: process.env.MAIL_FROM || 'Eri-Fam <no-reply@localhost>', to, subject, text });
      } catch (e) { console.error('mail delivery failed:', e.message); }
    } else if (process.env.MAIL_WEBHOOK_URL) {
      try {
        await fetch(process.env.MAIL_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, subject, text }) });
      } catch (e) { console.error('mail delivery failed'); }
    } else {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.appendFileSync(path.join(DATA_DIR, 'outbox.log'), `--- ${new Date().toISOString()}\nTo: ${to}\nSubject: ${subject}\n${text}\n\n`);
      } catch { /* the console line below is enough */ }
      console.log(`[mail → ${to}] ${subject}\n${text}`);
    }
  }
  ctx.mail = mail;
  ctx.sendVerification = (user, req) => {
    const token = issueToken(user.id, 'verify', 3 * 864e5);
    const m = require('./mailtext').verifyMail(user.lang, user.name, `${baseUrl(req)}/verify/${token}`);
    mail(user.email, m.subject, m.text);
    return token;
  };
  const dev = token => (process.env.NODE_ENV !== 'production' ? { devToken: token } : {});

  route('POST', '/api/verify', async (req, res, { body }) => {
    const t = useToken(body.token, 'verify');
    if (!t) return send(res, 400, { error: 'This link is invalid or has expired.' });
    const u = userById(t.userId);
    if (u) { u.verified = true; save(); }
    send(res, 200, { ok: true });
  }, false);

  route('POST', '/api/resend-verify', async (req, res, { user }) => {
    if (user.verified !== false) return send(res, 400, { error: 'Your email is already verified.' });
    send(res, 200, { ok: true, ...dev(ctx.sendVerification(user, req)) });
  });

  route('POST', '/api/forgot', async (req, res, { body }) => {
    const u = db.users.find(x => x.email === clean(body.email).toLowerCase());
    let token = null;
    if (u) {
      token = issueToken(u.id, 'reset', 3600e3);
      const m = require('./mailtext').resetMail(u.lang, `${baseUrl(req)}/reset/${token}`);
      mail(u.email, m.subject, m.text);
    }
    send(res, 200, { ok: true, ...(token ? dev(token) : {}) }); // same answer whether or not the account exists
  }, false);

  route('POST', '/api/reset', async (req, res, { body }) => {
    const password = String(body.password || '');
    if (password.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters.' });
    const t = useToken(body.token, 'reset');
    if (!t) return send(res, 400, { error: 'This link is invalid or has expired.' });
    const u = userById(t.userId);
    if (!u) return send(res, 400, { error: 'This link is invalid or has expired.' });
    u.pass = hashPw(password);
    u.verified = true; // they proved they own the inbox
    for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
    save();
    send(res, 200, { ok: true });
  }, false);

  // ======================================================================
  // News feed: posts, likes, comments
  // ======================================================================
  const connected = (a, b) => db.connections.some(c => c.status === 'accepted' && ((c.fromId === a && c.toId === b) || (c.fromId === b && c.toId === a)));
  function canSeePost(viewer, post) {
    const author = userById(post.authorId);
    if (!author) return false;
    if (author.id === viewer.id) return true;
    if (isBlocked(viewer.id, author.id)) return false;
    if (author.treeId === viewer.treeId) return true;
    return post.audience === 'friends' && connected(viewer.id, author.id);
  }
  ctx.canSeePost = canSeePost;

  const fmtComment = (c, viewer) => ({ id: c.id, author: publicUser(userById(c.authorId)), text: c.text, ts: c.ts, mine: c.authorId === viewer.id });
  function fmtPost(p, viewer) {
    const visible = p.comments.filter(c => userById(c.authorId) && !isBlocked(viewer.id, c.authorId));
    return { id: p.id, author: publicUser(userById(p.authorId)), text: p.text, photo: p.photo ? '/api/photos/' + p.photo : null,
      audience: p.audience, ts: p.ts, likes: p.likes.length, liked: p.likes.includes(viewer.id), mine: p.authorId === viewer.id,
      commentCount: visible.length, comments: visible.slice(-30).map(c => fmtComment(c, viewer)) };
  }

  route('GET', '/api/feed', async (req, res, { user, query }) => {
    const before = Number(query.get('before')) || Infinity;
    const author = query.get('author');
    const posts = db.posts.filter(p => p.ts < before && (!author || p.authorId === author) && canSeePost(user, p))
      .sort((a, b) => b.ts - a.ts).slice(0, 20);
    send(res, 200, posts.map(p => fmtPost(p, user)));
  });

  route('POST', '/api/posts', async (req, res, { user, body }) => {
    const text = clean(body.text, 3000);
    if (!text && !body.photo) return send(res, 400, { error: 'Write something or add a photo.' });
    if (db.posts.filter(p => p.authorId === user.id && Date.now() - p.ts < 3600e3).length >= 20) return send(res, 429, { error: 'You are posting very quickly. Try again later.' });
    let photo = null;
    if (body.photo) { const r = await saveImage(body.photo); if (r.error) return send(res, 400, { error: r.error }); photo = r.file; }
    const p = { id: uid(), authorId: user.id, text, photo, audience: body.audience === 'friends' ? 'friends' : 'family', ts: Date.now(), likes: [], comments: [] };
    db.posts.push(p); save();
    send(res, 200, fmtPost(p, user));
  });

  route('DELETE', '/api/posts/:id', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id && x.authorId === user.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    removeFile(p.photo); db.posts = db.posts.filter(x => x !== p); save();
    send(res, 200, { ok: true });
  });

  route('POST', '/api/posts/:id/like', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    const i = p.likes.indexOf(user.id);
    if (i >= 0) p.likes.splice(i, 1);
    else {
      p.likes.push(user.id);
      if (p.authorId !== user.id) notify(p.authorId, 'like', `${user.name} liked your post.`, 'feed');
    }
    save(); send(res, 200, { liked: i < 0, likes: p.likes.length });
  });

  route('POST', '/api/posts/:id/comments', async (req, res, { user, params, body }) => {
    const p = db.posts.find(x => x.id === params.id);
    if (!p || !canSeePost(user, p)) return send(res, 404, { error: 'Not found.' });
    const text = clean(body.text, 1000);
    if (!text) return send(res, 400, { error: 'Comment is empty.' });
    if (p.comments.length >= 500) return send(res, 400, { error: 'This post has too many comments.' });
    const c = { id: uid(), authorId: user.id, text, ts: Date.now() };
    p.comments.push(c);
    if (p.authorId !== user.id) notify(p.authorId, 'comment', `${user.name} commented on your post.`, 'feed');
    save(); send(res, 200, fmtComment(c, user));
  });

  route('DELETE', '/api/posts/:pid/comments/:cid', async (req, res, { user, params }) => {
    const p = db.posts.find(x => x.id === params.pid);
    const c = p && p.comments.find(x => x.id === params.cid);
    if (!c || (c.authorId !== user.id && p.authorId !== user.id)) return send(res, 404, { error: 'Not found.' });
    p.comments = p.comments.filter(x => x !== c); save();
    send(res, 200, { ok: true });
  });

  // ======================================================================
  // Profiles, avatars, search
  // ======================================================================
  route('GET', '/api/users/:id', async (req, res, { user, params }) => {
    const u = userById(params.id);
    if (!u || (u.id !== user.id && isBlocked(user.id, u.id))) return send(res, 404, { error: 'Profile not found.' });
    const relation = u.id === user.id ? 'self' : u.treeId === user.treeId ? 'family' : connected(user.id, u.id) ? 'connected' : 'none';
    if (relation === 'none' && !settingsOf(u).discoverable) return send(res, 404, { error: 'Profile not found.' });
    const theirs = db.history.filter(h => h.userId === u.id);
    const mine = db.history.filter(h => h.userId === user.id);
    const mutual = relation === 'self' ? [] : theirs.filter(t => mine.some(m => m.kind === t.kind && textSim(m.name, t.name) >= 0.85))
      .map(t => ({ kind: t.kind, name: t.name }));
    send(res, 200, {
      user: publicUser(u), relation, mutual,
      connection: relation === 'self' ? null : connectionStatus(user.id, u.id),
      canMessage: relation !== 'self' && canChat(user, u.id),
      history: relation === 'none' ? [] : theirs.map(h => ({ kind: h.kind, name: h.name, city: h.city, fromYear: h.fromYear, toYear: h.toYear })),
      treePeople: relation === 'self' || relation === 'family' ? treePeople(u.treeId).length : null,
      joined: u.createdAt || null,
    });
  });

  route('PUT', '/api/avatar', async (req, res, { user, body }) => {
    const r = await saveImage(body.photo);
    if (r.error) return send(res, 400, { error: r.error });
    removeFile(user.avatar); user.avatar = r.file; save();
    send(res, 200, { avatar: '/api/avatars/' + r.file });
  });
  route('DELETE', '/api/avatar', async (req, res, { user }) => { removeFile(user.avatar); user.avatar = null; save(); send(res, 200, { ok: true }); });
  // cover photo for your own profile page
  route('PUT', '/api/cover', async (req, res, { user, body }) => {
    const r = await saveImage(body.photo);
    if (r.error) return send(res, 400, { error: r.error });
    removeFile(user.cover); user.cover = r.file; save();
    send(res, 200, { cover: '/api/avatars/' + r.file });
  });
  route('DELETE', '/api/cover', async (req, res, { user }) => { removeFile(user.cover); user.cover = null; save(); send(res, 200, { ok: true }); });
  // a picture for someone in your tree (people with their own account use their own avatar instead)
  route('PUT', '/api/people/:id/photo', async (req, res, { user, params, body }) => {
    const p = findPerson(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    if (p.claimedBy && p.claimedBy !== user.id) return send(res, 400, { error: `${p.name} has an account — they choose their own photo.` });
    const r = await saveImage(body.photo);
    if (r.error) return send(res, 400, { error: r.error });
    removeFile(p.photo); p.photo = r.file; save();
    send(res, 200, { photo: '/api/avatars/' + r.file });
  });
  route('DELETE', '/api/people/:id/photo', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    removeFile(p.photo); p.photo = null; save(); send(res, 200, { ok: true });
  });
  route('GET', '/api/avatars/:file', async (req, res, { user, params }) => {
    if (!/^[a-f0-9]+\.(png|jpg|webp)$/.test(params.file)) return send(res, 404, { error: 'Not found.' });
    const owner = db.users.find(u => u.avatar === params.file || u.cover === params.file)
      || db.people.find(p => p.photo === params.file && p.treeId === user.treeId);   // tree pictures: members of that tree only
    if (!owner) return send(res, 404, { error: 'Not found.' });
    const type = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[path.extname(params.file).slice(1)];
    const buf = await ctx.files.get(params.file);
    if (!buf) return send(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600', 'Content-Length': buf.length });
    res.end(buf);
  }, true, true);

  route('GET', '/api/search', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 60);
    if (q.length < 2) return send(res, 200, { users: [], people: [] });
    const score = name => Math.max(textSim(name, q), nameSim(name, q));
    const users = db.users.filter(u => u.id !== user.id && !isBlocked(user.id, u.id) && (u.treeId === user.treeId || settingsOf(u).discoverable))
      .map(u => ({ u, s: score(u.name) })).filter(x => x.s >= 0.6).sort((a, b) => b.s - a.s).slice(0, 8)
      .map(x => ({ ...publicUser(x.u), family: x.u.treeId === user.treeId }));
    const people = treePeople(user.treeId).map(p => ({ p, s: score(p.name) })).filter(x => x.s >= 0.6).sort((a, b) => b.s - a.s).slice(0, 8)
      .map(x => ({ id: x.p.id, name: x.p.name, birthYear: x.p.birthYear }));
    send(res, 200, { users, people });
  });

  ctx.deleteHooks.push(user => {
    db.posts.filter(p => p.authorId === user.id).forEach(p => removeFile(p.photo));
    db.posts = db.posts.filter(p => p.authorId !== user.id);
    db.posts.forEach(p => { p.likes = p.likes.filter(x => x !== user.id); p.comments = p.comments.filter(c => c.authorId !== user.id); });
    db.tokens = db.tokens.filter(t => t.userId !== user.id);
    removeFile(user.avatar); removeFile(user.cover);
  });

  // ======================================================================
  // Relationship calculator ("how are we related?")
  // ======================================================================
  const gx = (p, m, f, n) => (p.gender === 'male' ? m : p.gender === 'female' ? f : n);
  const great = n => (n <= 0 ? '' : n === 1 ? 'great-' : `${n}×great-`);
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));

  function ancestorMap(byId, id) {
    const m = new Map([[id, 0]]);
    let frontier = [id];
    while (frontier.length) {
      const next = [];
      for (const x of frontier) {
        const p = byId.get(x);
        if (!p) continue;
        for (const par of [p.fatherId, p.motherId]) if (par && !m.has(par)) { m.set(par, m.get(x) + 1); next.push(par); }
      }
      frontier = next;
    }
    return m;
  }
  // what is b to a?  e.g. bloodLabel(a, b) === 'uncle' means "b is a's uncle"
  function bloodLabel(byId, a, b) {
    if (a.id === b.id) return 'the same person';
    const A = ancestorMap(byId, a.id), B = ancestorMap(byId, b.id);
    let best = null;
    for (const [id, da] of A) if (B.has(id)) { const db_ = B.get(id); if (!best || da + db_ < best.da + best.db) best = { id, da, db: db_ }; }
    if (!best) return null;
    const { da, db: dd } = best;
    if (da === 0) return dd === 1 ? gx(b, 'son', 'daughter', 'child') : great(dd - 2) + 'grand' + gx(b, 'son', 'daughter', 'child');
    if (dd === 0) return da === 1 ? gx(b, 'father', 'mother', 'parent') : great(da - 2) + 'grand' + gx(b, 'father', 'mother', 'parent');
    if (da === 1 && dd === 1) {
      const shared = [a.fatherId, a.motherId].filter(x => x && [b.fatherId, b.motherId].includes(x)).length;
      return (shared < 2 ? 'half-' : '') + gx(b, 'brother', 'sister', 'sibling');
    }
    if (da === 1) return great(dd - 3) + (dd >= 3 ? 'grand' : '') + gx(b, 'nephew', 'niece', 'nephew/niece');
    if (dd === 1) return great(da - 3) + (da >= 3 ? 'grand' : '') + gx(b, 'uncle', 'aunt', 'aunt/uncle');
    const k = Math.min(da, dd) - 1, removed = Math.abs(da - dd);
    return `${ord(k)} cousin${removed ? `, ${removed}× removed` : ''}`;
  }
  function relationship(treeId, aId, bId) {
    const byId = new Map(treePeople(treeId).map(p => [p.id, p]));
    const a = byId.get(aId), b = byId.get(bId);
    if (!a || !b) return null;
    if (a.spouseId === b.id) return { label: gx(b, 'husband', 'wife', 'spouse'), kind: 'blood' };
    const blood = bloodLabel(byId, a, b);
    if (blood) return { label: blood, kind: 'blood' };
    const bs = byId.get(b.spouseId);
    if (bs) { const r = bloodLabel(byId, a, bs); if (r) return { label: `${gx(b, 'husband', 'wife', 'spouse')} of your ${r}`, kind: 'inlaw' }; }
    const as = byId.get(a.spouseId);
    if (as) { const r = bloodLabel(byId, as, b); if (r) return { label: `your spouse's ${r}`, kind: 'inlaw' }; }
    return { label: null, kind: 'none' };
  }
  route('GET', '/api/relationship', async (req, res, { user, query }) => {
    const r = relationship(user.treeId, query.get('a'), query.get('b'));
    if (!r) return send(res, 404, { error: 'Person not found.' });
    send(res, 200, r);
  });

  // ======================================================================
  // GEDCOM import / export (the standard family-tree file format)
  // ======================================================================
  const sendText = (res, name, text) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` });
    res.end(text);
  };
  route('GET', '/api/gedcom', async (req, res, { user }) => {
    const people = treePeople(user.treeId);
    const xi = new Map(people.map((p, i) => [p.id, '@I' + (i + 1) + '@']));
    const fams = new Map(); // key -> {h, w, kids}
    const famOf = (f, m) => {
      const key = (f || '') + '|' + (m || '');
      if (!fams.has(key)) fams.set(key, { h: f || null, w: m || null, kids: [] });
      return fams.get(key);
    };
    for (const p of people) {
      if (p.spouseId && p.id < p.spouseId) {
        const sp = people.find(x => x.id === p.spouseId);
        if (sp) { const [h, w] = p.gender === 'female' && sp.gender !== 'female' ? [sp, p] : [p, sp]; famOf(h.id, w.id); }
      }
    }
    for (const p of people) if (p.fatherId || p.motherId) famOf(p.fatherId, p.motherId).kids.push(p.id);
    const famList = [...fams.values()];
    const famId = new Map(famList.map((f, i) => [f, '@F' + (i + 1) + '@']));
    const L = ['0 HEAD', '1 SOUR Eri-Fam', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8'];
    const oneLine = s => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 200);
    for (const p of people) {
      L.push(`0 ${xi.get(p.id)} INDI`);
      const parts = oneLine(p.name).split(' ').filter(Boolean);
      const last = parts.length > 1 ? parts.pop() : '';
      L.push(`1 NAME ${parts.join(' ')} /${last}/`);
      if (p.gender === 'male') L.push('1 SEX M'); else if (p.gender === 'female') L.push('1 SEX F');
      if (p.birthYear || p.birthPlace) { L.push('1 BIRT'); if (p.birthYear) L.push(`2 DATE ${p.birthYear}`); if (p.birthPlace) L.push(`2 PLAC ${oneLine(p.birthPlace)}`); }
      if (p.deathYear) { L.push('1 DEAT'); L.push(`2 DATE ${p.deathYear}`); }
      if (p.notes) L.push(`1 NOTE ${oneLine(p.notes)}`);
      for (const f of famList) {
        if (f.h === p.id || f.w === p.id) L.push(`1 FAMS ${famId.get(f)}`);
        if (f.kids.includes(p.id)) L.push(`1 FAMC ${famId.get(f)}`);
      }
    }
    for (const f of famList) {
      L.push(`0 ${famId.get(f)} FAM`);
      if (f.h) L.push(`1 HUSB ${xi.get(f.h)}`);
      if (f.w) L.push(`1 WIFE ${xi.get(f.w)}`);
      f.kids.forEach(k => L.push(`1 CHIL ${xi.get(k)}`));
    }
    L.push('0 TRLR');
    sendText(res, 'family-tree.ged', L.join('\r\n') + '\r\n');
  }, true, true);

  function parseGedcom(text) {
    const indis = new Map(), fams = [];
    let cur = null, sub = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z_]+)\s*(.*)$/.exec(raw);
      if (!m) continue;
      const level = +m[1], xref = m[2], tag = m[3].toUpperCase(), val = m[4].trim();
      if (level === 0) {
        sub = null;
        if (tag === 'INDI' && xref) { cur = { type: 'I', xref, name: '', sex: '', by: null, dy: null, place: '', notes: '' }; indis.set(xref, cur); }
        else if (tag === 'FAM') { cur = { type: 'F', kids: [] }; fams.push(cur); }
        else cur = null;
        continue;
      }
      if (!cur) continue;
      if (level === 1) {
        sub = tag;
        if (cur.type === 'I') {
          if (tag === 'NAME') cur.name = val.replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
          else if (tag === 'SEX') cur.sex = val[0] === 'M' ? 'male' : val[0] === 'F' ? 'female' : '';
          else if (tag === 'NOTE') cur.notes = val;
        } else {
          if (tag === 'HUSB') cur.h = val; else if (tag === 'WIFE') cur.w = val; else if (tag === 'CHIL') cur.kids.push(val);
        }
      } else if (level === 2 && cur.type === 'I') {
        const y = /(\d{4})/.exec(val);
        if (sub === 'BIRT' && tag === 'DATE' && y) cur.by = +y[1];
        if (sub === 'DEAT' && tag === 'DATE' && y) cur.dy = +y[1];
        if (sub === 'BIRT' && tag === 'PLAC') cur.place = val;
      }
    }
    return { indis, fams };
  }
  route('POST', '/api/gedcom', async (req, res, { user, body }) => {
    const text = String(body.text || '');
    if (!/^\s*0\s+HEAD/m.test(text)) return send(res, 400, { error: 'That does not look like a GEDCOM (.ged) file.' });
    const { indis, fams } = parseGedcom(text);
    if (!indis.size) return send(res, 400, { error: 'No people found in this file.' });
    if (indis.size > 3000 || treePeople(user.treeId).length + indis.size > 5000) return send(res, 400, { error: 'This file has too many people (limit 3000).' });
    const map = new Map();
    for (const i of indis.values()) {
      const p = { id: uid(), treeId: user.treeId, name: clean(i.name) || 'Unknown', gender: i.sex, birthYear: i.by, deathYear: i.dy,
        birthPlace: clean(i.place), notes: clean(i.notes, 1000), fatherId: null, motherId: null, spouseId: null, claimedBy: null };
      map.set(i.xref, p); db.people.push(p);
    }
    for (const f of fams) {
      const h = map.get(f.h), w = map.get(f.w);
      if (h && !h.gender) h.gender = 'male';
      if (w && !w.gender) w.gender = 'female';
      if (h && w && !h.spouseId && !w.spouseId && h !== w) { h.spouseId = w.id; w.spouseId = h.id; }
      for (const k of f.kids) {
        const c = map.get(k);
        if (!c) continue;
        if (h && !c.fatherId && !isAncestor(user.treeId, c.id, h.id)) c.fatherId = h.id;
        if (w && !c.motherId && !isAncestor(user.treeId, c.id, w.id)) c.motherId = w.id;
      }
    }
    save();
    send(res, 200, { imported: map.size, duplicates: ctx.internals.findDuplicates(user.treeId).length });
  });
};
