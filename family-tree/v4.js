// More features: undo (30-day trash), view-only share links, account security, moderation, weekly digest.
'use strict';
const crypto = require('crypto');

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, findPerson, treePeople, parseCookies, hashPw, checkPw } = ctx;
  const DAY = 864e5, KEEP_DAYS = 30;
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
  const userById = id => db.users.find(u => u.id === id);

  // ======================================================================
  // Editing the tree by drag and drop: connect, disconnect, undo
  // ======================================================================
  const treeIds = user => new Set(treePeople(user.treeId).map(p => p.id));
  const ancestorsOf = id => {
    const out = new Set(), stack = [id];
    while (stack.length) {
      const cur = stack.pop(), p = db.people.find(x => x.id === cur);
      if (!p) continue;
      for (const pid of [p.fatherId, p.motherId]) if (pid && !out.has(pid)) { out.add(pid); stack.push(pid); }
    }
    return out;
  };
  const snapshot = list => list.map(p => ({ id: p.id, fatherId: p.fatherId || null, motherId: p.motherId || null, spouseId: p.spouseId || null }));
  // people with their own account keep control of their own entry
  const lockedFor = (user, list) => list.find(p => p.claimedBy && p.claimedBy !== user.id);
  const denyLocked = (res, p) => send(res, 403, { error: `${p.name} has an account — only they can edit their own details.` });

  // "A becomes <relation> of B" — drag A onto B
  route('POST', '/api/links', async (req, res, { user, body }) => {
    const A = findPerson(user, body.personId), B = findPerson(user, body.targetId);
    if (!A || !B) return send(res, 404, { error: 'Not found.' });
    if (A.id === B.id) return send(res, 400, { error: 'Pick two different people.' });
    const rel = body.relation, touched = [A, B];
    const cycle = () => send(res, 400, { error: 'That would make someone their own ancestor.' });
    const slotFor = (person, other) => (person.gender === 'female' ? 'motherId' : person.gender === 'male' ? 'fatherId' : (other.fatherId && other.fatherId !== person.id ? 'motherId' : 'fatherId'));
    const slotName = s => (s === 'motherId' ? 'mother' : 'father');
    let before;
    if (rel === 'parent') {
      if (ancestorsOf(A.id).has(B.id)) return cycle();
      const slot = slotFor(A, B);
      if (B[slot] && B[slot] !== A.id) return send(res, 400, { error: `${B.name} already has a ${slot === 'motherId' ? 'mother' : 'father'}.` });
      if (lockedFor(user, [B])) return denyLocked(res, B);
      before = snapshot(touched.concat(db.people.filter(x => x.id === (slot === 'motherId' ? B.fatherId : B.motherId))));
      if (!A.gender) A.gender = slot === 'motherId' ? 'female' : 'male';
      B[slot] = A.id;
      const other = db.people.find(x => x.id === (slot === 'motherId' ? B.fatherId : B.motherId));
      if (other && !other.spouseId && !A.spouseId && other.id !== A.id) { other.spouseId = A.id; A.spouseId = other.id; }
    } else if (rel === 'child') {
      if (ancestorsOf(B.id).has(A.id)) return cycle();
      const slot = slotFor(B, A);
      if (A[slot] && A[slot] !== B.id) return send(res, 400, { error: `${A.name} already has a ${slot === 'motherId' ? 'mother' : 'father'}.` });
      if (lockedFor(user, [A])) return denyLocked(res, A);
      before = snapshot(touched);
      if (!B.gender) B.gender = slot === 'motherId' ? 'female' : 'male';
      A[slot] = B.id;
      const other = slot === 'motherId' ? 'fatherId' : 'motherId';
      if (B.spouseId && !A[other]) A[other] = B.spouseId;
    } else if (rel === 'spouse') {
      for (const x of [A, B]) if (x.spouseId && x.spouseId !== (x === A ? B : A).id) return send(res, 400, { error: `${x.name} already has a spouse in the tree.` });
      if (ancestorsOf(A.id).has(B.id) || ancestorsOf(B.id).has(A.id)) return cycle();
      if (lockedFor(user, [A, B])) return denyLocked(res, lockedFor(user, [A, B]));
      before = snapshot(touched);
      A.spouseId = B.id; B.spouseId = A.id;
    } else if (rel === 'sibling') {
      if (!B.fatherId && !B.motherId) return send(res, 400, { error: `Add a parent for ${B.name} first, then add siblings.` });
      if (ancestorsOf(B.id).has(A.id) || ancestorsOf(A.id).has(B.id)) return cycle();
      if (lockedFor(user, [A])) return denyLocked(res, A);
      before = snapshot(touched);
      A.fatherId = B.fatherId || null; A.motherId = B.motherId || null;
    } else return send(res, 400, { error: 'Unknown relation.' });
    save();
    send(res, 200, { ok: true, before });
  });

  // remove the direct link between two people (parent/child or spouses)
  route('POST', '/api/unlink', async (req, res, { user, body }) => {
    const A = findPerson(user, body.a), B = findPerson(user, body.b);
    if (!A || !B) return send(res, 404, { error: 'Not found.' });
    const changes = []; // [person, field]
    if (A.spouseId === B.id || B.spouseId === A.id) { changes.push([A, 'spouseId'], [B, 'spouseId']); }
    for (const [c, p] of [[A, B], [B, A]]) {
      if (c.fatherId === p.id) changes.push([c, 'fatherId']);
      if (c.motherId === p.id) changes.push([c, 'motherId']);
    }
    if (!changes.length) return send(res, 400, { error: 'They are not directly connected.' });
    const locked = lockedFor(user, changes.map(c => c[0]));
    if (locked) return denyLocked(res, locked);
    const before = snapshot([A, B]);
    for (const [p, f] of changes) p[f] = null;
    save();
    send(res, 200, { ok: true, before });
  });

  // undo a connect / disconnect
  route('POST', '/api/links/restore', async (req, res, { user, body }) => {
    const ids = treeIds(user);
    const list = Array.isArray(body.before) ? body.before.slice(0, 10) : [];
    if (!list.length) return send(res, 400, { error: 'Nothing to restore.' });
    for (const s of list) {
      if (!s || !ids.has(s.id)) return send(res, 404, { error: 'Not found.' });
      for (const k of ['fatherId', 'motherId', 'spouseId']) if (s[k] && !ids.has(s[k])) return send(res, 404, { error: 'Not found.' });
    }
    const people = list.map(s => db.people.find(p => p.id === s.id));
    const locked = lockedFor(user, people);
    if (locked) return denyLocked(res, locked);
    list.forEach((s, i) => { const p = people[i]; p.fatherId = s.fatherId || null; p.motherId = s.motherId || null; p.spouseId = s.spouseId || null; });
    save();
    send(res, 200, { ok: true });
  });

  // ======================================================================
  // Administrators (ADMIN_EMAIL)
  // ======================================================================
  // ADMIN_EMAIL may hold several addresses separated by commas or spaces, so moderation does not depend on one person.
  ctx.adminEmails = () => String(process.env.ADMIN_EMAIL || '').split(/[\s,;]+/).map(a => a.trim().toLowerCase()).filter(Boolean);
  ctx.isAdmin = user => !!user && !!user.email && ctx.adminEmails().includes(String(user.email).toLowerCase());
  const needAdmin = (res, user) => { if (ctx.isAdmin(user)) return true; send(res, 403, { error: 'Not allowed.' }); return false; };

  // ======================================================================
  // Undo: deleted people and merged duplicates are kept for 30 days
  // ======================================================================
  const copy = o => JSON.parse(JSON.stringify(o));
  ctx.trash = {
    // called before a person is removed: notes who pointed at them, takes their memories out (files stay on disk)
    snapshotPerson(p) {
      const data = {
        person: copy(p),
        fatherOf: db.people.filter(x => x.fatherId === p.id).map(x => x.id),
        motherOf: db.people.filter(x => x.motherId === p.id).map(x => x.id),
        spouseOf: p.spouseId && db.people.some(x => x.id === p.spouseId && x.spouseId === p.id) ? p.spouseId : null,
        memories: db.memories.filter(m => m.personId === p.id).map(copy),
        interviews: (db.interviews || []).filter(i => i.personId === p.id).map(copy),
        invites: Object.entries(db.invites).filter(([, v]) => v.personId === p.id).map(([k, v]) => [k, { ...v }]),
      };
      db.memories = db.memories.filter(m => m.personId !== p.id);
      if (db.interviews) db.interviews = db.interviews.filter(i => i.personId !== p.id);
      return data;
    },
    add(entry) { const e = { id: uid(), ts: Date.now(), ...entry }; db.trash.push(e); return e.id; },
    // delete files that nobody can restore any more
    purge(now = Date.now()) {
      const keep = [], old = [];
      for (const e of db.trash) (now - e.ts > KEEP_DAYS * DAY ? old : keep).push(e);
      if (!old.length) return 0;
      for (const e of old) {
        if (e.kind === 'person') { ctx.removeFile(e.data.person.photo); e.data.memories.forEach(m => ctx.removeFile(m.photo)); (e.data.interviews || []).forEach(i => i.answers.forEach(a => ctx.removeFile(a.file))); }
        if (e.kind === 'merge') { const K = db.people.find(p => p.id === e.data.keepId); if (e.data.removed.photo && (!K || K.photo !== e.data.removed.photo)) ctx.removeFile(e.data.removed.photo); }
      }
      db.trash = keep; save();
      return old.length;
    },
  };

  route('GET', '/api/trash', async (req, res, { user }) => {
    send(res, 200, db.trash.filter(e => e.treeId === user.treeId && Date.now() - e.ts < KEEP_DAYS * DAY)
      .sort((a, b) => b.ts - a.ts).map(e => ({ id: e.id, kind: e.kind, label: e.label, ts: e.ts })));
  });

  route('POST', '/api/trash/:id/restore', async (req, res, { user, params }) => {
    const i = db.trash.findIndex(e => e.id === params.id && e.treeId === user.treeId);
    if (i < 0) return send(res, 404, { error: 'Nothing to restore.' });
    const e = db.trash[i], d = e.data, byId = id => db.people.find(p => p.id === id && p.treeId === user.treeId);
    let personId;
    if (e.kind === 'person') {
      if (db.people.some(p => p.id === d.person.id)) return send(res, 400, { error: 'Nothing to restore.' });
      const p = d.person; personId = p.id;
      for (const f of ['fatherId', 'motherId']) if (p[f] && !byId(p[f])) p[f] = null;
      db.people.push(p);
      d.fatherOf.forEach(id => { const c = byId(id); if (c && !c.fatherId) c.fatherId = p.id; });
      d.motherOf.forEach(id => { const c = byId(id); if (c && !c.motherId) c.motherId = p.id; });
      const sp = d.spouseOf && byId(d.spouseOf);
      if (sp && !sp.spouseId) sp.spouseId = p.id; else p.spouseId = null;
      d.memories.forEach(m => db.memories.push(m));
      (d.interviews || []).forEach(i => { if (!db.interviews) db.interviews = []; db.interviews.push(i); });
      d.invites.forEach(([t, inv]) => { if (!db.invites[t]) db.invites[t] = inv; });
    } else {
      const K = byId(d.keepId);
      if (!K) return send(res, 400, { error: 'The person this was merged into no longer exists.' });
      if (db.people.some(p => p.id === d.removed.id)) return send(res, 400, { error: 'Nothing to restore.' });
      const R = d.removed; personId = R.id;
      db.people.push(R);
      d.refs.forEach(([id, f]) => { const p = byId(id); if (p && p[f] === K.id) p[f] = R.id; });
      d.filled.forEach(([f, orig]) => { if (f === 'journey' ? JSON.stringify(K[f]) === JSON.stringify(R[f]) : K[f] === R[f]) K[f] = orig; });
      K.notes = d.notes;
      if (d.spouseLinked) { const sp = byId(d.spouseLinked); if (sp && sp.spouseId === K.id) sp.spouseId = null; }
      d.memories.forEach(id => { const m = db.memories.find(x => x.id === id); if (m) m.personId = R.id; });
      (d.interviews || []).forEach(id => { const i = (db.interviews || []).find(x => x.id === id); if (i) i.personId = R.id; });
      d.invites.forEach(([t, inv]) => { if (!db.invites[t]) db.invites[t] = inv; });
    }
    db.trash.splice(i, 1); save();
    send(res, 200, { ok: true, personId });
  });

  // ======================================================================
  // View-only share link for the tree (no account needed to look)
  // ======================================================================
  const shareOf = treeId => db.shares.find(s => s.treeId === treeId);
  route('GET', '/api/share', async (req, res, { user }) => { const s = shareOf(user.treeId); send(res, 200, { token: s ? s.token : null }); });
  route('POST', '/api/share', async (req, res, { user }) => {
    let s = shareOf(user.treeId);
    if (!s) { s = { token: crypto.randomBytes(16).toString('hex'), treeId: user.treeId, createdBy: user.id, ts: Date.now() }; db.shares.push(s); save(); }
    send(res, 200, { token: s.token });
  });
  route('DELETE', '/api/share', async (req, res, { user }) => { db.shares = db.shares.filter(s => s.treeId !== user.treeId); save(); send(res, 200, { ok: true }); });
  route('GET', '/api/shared/:token', async (req, res, { params }) => {
    const s = /^[a-f0-9]{32}$/.test(params.token) && db.shares.find(x => x.token === params.token);
    if (!s) return send(res, 404, { error: 'This link is no longer active.' });
    const by = userById(s.createdBy);
    // only what a relative needs to see the shape of the family: names, who is whose child/spouse, and years for people who have passed away
    send(res, 200, { sharedBy: by ? by.name : 'A relative', people: treePeople(s.treeId).map(p => ({
      id: p.id, name: p.name, gender: p.gender, fatherId: p.fatherId, motherId: p.motherId, spouseId: p.spouseId,
      birthYear: p.deathYear ? p.birthYear : null, deathYear: p.deathYear || null })) });
  }, false);

  // ======================================================================
  // Account security
  // ======================================================================
  const sid = req => parseCookies(req).sid;
  const sessionsOf = user => Object.entries(db.sessions).filter(([, s]) => s.userId === user.id && s.exp > Date.now());
  route('PUT', '/api/account/password', async (req, res, { user, body }) => {
    if (!checkPw(String(body.current || ''), user.pass)) return send(res, 400, { error: 'Your current password is not correct.' });
    const pw = String(body.password || '');
    if (pw.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters.' });
    user.pass = hashPw(pw);
    for (const [t] of sessionsOf(user)) if (t !== sid(req)) delete db.sessions[t]; // other devices must log in again
    save(); send(res, 200, { ok: true });
  });
  route('PUT', '/api/account/email', async (req, res, { user, body }) => {
    if (!checkPw(String(body.password || ''), user.pass)) return send(res, 400, { error: 'Your current password is not correct.' });
    const email = clean(body.email).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Enter a valid email.' });
    if (email === user.email) return send(res, 400, { error: 'That is already your email.' });
    if (db.users.some(u => u.id !== user.id && u.email === email)) return send(res, 409, { error: 'That email is already registered.' });
    user.email = email; user.verified = false;
    const raw = ctx.sendVerification(user, req); save();
    send(res, 200, { ok: true, ...(process.env.NODE_ENV !== 'production' ? { devToken: raw } : {}) });
  });
  route('GET', '/api/sessions', async (req, res, { user }) => {
    const mine = sid(req);
    send(res, 200, sessionsOf(user).map(([t, s]) => ({ id: sha(t).slice(0, 12), current: t === mine, created: s.created || null, device: s.ua || '' }))
      .sort((a, b) => (b.current - a.current) || ((b.created || 0) - (a.created || 0))));
  });
  route('DELETE', '/api/sessions', async (req, res, { user }) => {
    let n = 0;
    for (const [t] of sessionsOf(user)) if (t !== sid(req)) { delete db.sessions[t]; n++; }
    save(); send(res, 200, { ok: true, loggedOut: n });
  });
  route('PUT', '/api/digest', async (req, res, { user, body }) => { user.digest = !!body.on; save(); send(res, 200, { ok: true, digest: user.digest }); });
  route('POST', '/api/unsubscribe', async (req, res, { body }) => {
    const u = body.token && db.users.find(x => x.unsubToken === String(body.token));
    if (!u) return send(res, 404, { error: 'This unsubscribe link is not valid.' });
    u.digest = false; save(); send(res, 200, { ok: true });
  }, false);

  // ======================================================================
  // Moderation (administrators only)
  // ======================================================================
  const closeReport = (r, user, action) => { r.open = false; r.resolvedBy = user.id; r.action = action; r.resolvedAt = Date.now(); };
  route('GET', '/api/admin/queue', async (req, res, { user }) => {
    if (!needAdmin(res, user)) return;
    const who = id => { const u = userById(id); return u ? { id: u.id, name: u.name, email: u.email, suspended: !!u.suspended } : { id, name: 'Deleted account', email: '' }; };
    send(res, 200, {
      counts: { users: db.users.length, posts: db.posts.length, openReports: db.reports.filter(r => r.open).length },
      reports: db.reports.filter(r => r.open).sort((a, b) => b.ts - a.ts).map(r => {
        const post = r.postId && db.posts.find(p => p.id === r.postId);
        const mn = r.missingId && db.missing.find(m => m.id === r.missingId);
        return { id: r.id, ts: r.ts, reason: r.reason, reporter: who(r.reporterId), target: who(r.targetId), post: post ? { id: post.id, text: String(post.text || '').slice(0, 300), hasPhoto: !!post.photo } : null,
          missing: mn ? { id: mn.id, name: mn.name, place: mn.lastSeenPlace, text: String(mn.description || '').slice(0, 300), hasPhoto: !!mn.photo } : null };
      }),
      suspended: db.users.filter(u => u.suspended).map(u => ({ id: u.id, name: u.name, email: u.email })),
    });
  });
  route('POST', '/api/admin/reports/:id/resolve', async (req, res, { user, params, body }) => {
    if (!needAdmin(res, user)) return;
    const r = db.reports.find(x => x.id === params.id && x.open);
    if (!r) return send(res, 404, { error: 'Report not found.' });
    const action = String(body.action || '');
    if (action === 'delete-post') {
      const post = r.postId && db.posts.find(p => p.id === r.postId);
      if (post) { ctx.removePostMedia ? ctx.removePostMedia(post) : ctx.removeFile(post.photo); db.posts = db.posts.filter(p => p !== post); }
    } else if (action === 'delete-missing') {
      const mn = r.missingId && db.missing.find(m => m.id === r.missingId);
      if (mn && ctx.removeMissing) ctx.removeMissing(mn);
    } else if (action === 'suspend') {
      const t = userById(r.targetId);
      if (t && ctx.isAdmin(t)) return send(res, 400, { error: 'You cannot suspend an administrator.' });
      if (t) { t.suspended = true; for (const [s] of sessionsOf(t)) delete db.sessions[s]; }
    } else if (action !== 'dismiss') return send(res, 400, { error: 'Unknown action.' });
    closeReport(r, user, action); save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/admin/users/:id/unsuspend', async (req, res, { user, params }) => {
    if (!needAdmin(res, user)) return;
    const u = userById(params.id);
    if (!u) return send(res, 404, { error: 'Not found.' });
    u.suspended = false; save(); send(res, 200, { ok: true });
  });

  // ======================================================================
  // Weekly email digest (birthdays, events, unread) — opt-out, one-click unsubscribe
  // ======================================================================
  function upcomingBirthdays(user, days) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const out = [];
    for (const p of treePeople(user.treeId)) {
      if (!p.birthMonth || !p.birthDay || p.deathYear) continue;
      const owner = p.claimedBy && userById(p.claimedBy);
      if (owner && owner.id !== user.id && ctx.settingsOf(owner).hideBirthday) continue;
      let d = new Date(today.getFullYear(), p.birthMonth - 1, p.birthDay);
      if (d < today) d = new Date(today.getFullYear() + 1, p.birthMonth - 1, p.birthDay);
      const inDays = Math.round((d - today) / DAY);
      if (inDays <= days) out.push({ name: p.name, inDays });
    }
    return out.sort((a, b) => a.inDays - b.inDays);
  }
  ctx.buildDigest = (user, now = Date.now()) => {
    const today = new Date(now).toISOString().slice(0, 10), week = new Date(now + 7 * DAY).toISOString().slice(0, 10);
    return {
      birthdays: upcomingBirthdays(user, 7),
      events: db.events.filter(e => e.treeId === user.treeId && e.date >= today && e.date <= week).map(e => ({ title: e.title, date: e.date })),
      unread: db.messages.filter(m => m.to === user.id && !m.read).length,
      notes: db.notifications.filter(n => n.userId === user.id && !n.read).length,
    };
  };
  const baseUrl = () => process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
  ctx.runDigests = async (now = Date.now()) => {
    let sent = 0;
    for (const u of db.users) {
      if (u.digest === false || u.verified === false || u.suspended) continue;
      if (now - (u.digestAt || u.createdAt || 0) < 7 * DAY) continue;
      u.digestAt = now;
      const d = ctx.buildDigest(u, now);
      if (!d.birthdays.length && !d.events.length && !d.unread && !d.notes) continue; // nothing to say this week
      if (!u.unsubToken) u.unsubToken = crypto.randomBytes(12).toString('hex');
      const m = require('./mailtext').digestMail(u.lang, u.name, d, `${baseUrl()}/unsubscribe/${u.unsubToken}`, baseUrl());
      await ctx.mail(u.email, m.subject, m.text); sent++;
    }
    save();
    return sent;
  };

  ctx.startTimers = () => {
    ctx.trash.purge();
    setInterval(() => { try { ctx.trash.purge(); } catch (e) { console.error('trash purge failed:', e.message); } }, 6 * 3600e3).unref();
    if (process.env.NODE_ENV === 'production' || process.env.DIGEST === '1') {
      setInterval(() => ctx.runDigests().catch(e => console.error('digest failed:', e.message)), 3600e3).unref();
    }
  };

  ctx.deleteHooks && ctx.deleteHooks.push(user => { db.shares = db.shares.filter(s => s.createdBy !== user.id); });
};
