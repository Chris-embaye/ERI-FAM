// Missing people: a board for finding relatives and friends you have lost contact with.
// Safety rules built in: contact only through the app, the person being sought can say "I'm safe, don't contact me",
// every notice can be reported, and only verified accounts can post.
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, yearOrNull, notify, findPerson } = ctx;
  const { userById, isBlocked, publicUser, saveImage, removeFile, nameSim, textSim } = ctx;
  if (!db.missing) db.missing = [];
  if (!db.missingTips) db.missingTips = [];
  const DAY = 864e5, RELATIONS = ['relative', 'friend', 'neighbor', 'classmate', 'other'], STATUSES = ['open', 'found', 'closed'];
  const NOW_YEAR = () => new Date().getFullYear();
  const noticeById = id => db.missing.find(n => n.id === id);

  // does this notice plausibly describe this user? (name or an alias, and a compatible birth year when both are known)
  const describes = (n, u) => {
    const names = [n.name, ...(n.aka || [])];
    if (!names.some(x => nameSim(x, u.name) >= 0.88)) return false;
    const born = u.birthYear || (u.personId && (db.people.find(p => p.id === u.personId) || {}).birthYear) || null;
    return !(born && n.birthYear && Math.abs(born - n.birthYear) > 3);
  };
  const tipsOf = n => db.missingTips.filter(t => t.noticeId === n.id);

  const fmt = (n, viewer) => {
    const a = userById(n.authorId), mine = n.authorId === viewer.id;
    return {
      id: n.id, name: n.name, aka: n.aka || [], gender: n.gender || '', birthYear: n.birthYear || null, relation: n.relation,
      lastSeenPlace: n.lastSeenPlace, lastSeenYear: n.lastSeenYear || null, description: n.description || '',
      photo: n.photo ? '/api/photos/' + n.photo : null, status: n.status, note: n.note || '', ts: n.ts, updatedAt: n.updatedAt || n.ts,
      mine, author: a ? { id: a.id, name: a.name, avatar: a.avatar ? '/api/avatars/' + a.avatar : null } : { id: null, name: 'Former member' },
      tips: mine ? tipsOf(n).length : db.missingTips.filter(t => t.noticeId === n.id && t.fromId === viewer.id).length,
      personId: mine ? n.personId || null : null,
      aboutMe: !mine && n.status === 'open' && describes(n, viewer) && !(viewer.missingDismissed || []).includes(n.id),
    };
  };
  const visible = (n, viewer) => !isBlocked(viewer.id, n.authorId);
  const needVerified = (res, user) => { if (user.verified === false) { send(res, 403, { error: 'Please verify your email first (check your inbox).' }); return false; } return true; };

  // ---------------- list and search ----------------
  route('GET', '/api/missing', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 80), status = STATUSES.includes(query.get('status')) ? query.get('status') : 'open';
    const mine = query.get('mine') === '1', before = Number(query.get('before')) || Infinity, year = yearOrNull(query.get('year'));
    let list = db.missing.filter(n => (mine ? n.authorId === user.id : n.status === status && visible(n, user)) && (mine || n.ts < before));
    if (mine && query.get('status')) list = list.filter(n => n.status === status);
    if (year) list = list.filter(n => !n.lastSeenYear || Math.abs(n.lastSeenYear - year) <= 5);
    if (q) {
      const scored = list.map(n => {
        const nm = Math.max(...[n.name, ...(n.aka || [])].map(x => nameSim(x, q)));
        const pl = textSim ? textSim(n.lastSeenPlace, q) : 0;
        return { n, s: Math.max(nm, pl * 0.9) };
      }).filter(x => x.s >= 0.55).sort((a, b) => b.s - a.s || b.n.ts - a.n.ts);
      list = scored.map(x => x.n);
    } else list = list.sort((a, b) => b.ts - a.ts);
    send(res, 200, { notices: list.slice(0, 20).map(n => fmt(n, user)), hasMore: list.length > 20 });
  });
  route('GET', '/api/missing/about-me', async (req, res, { user }) => {
    send(res, 200, db.missing.filter(n => n.status === 'open' && n.authorId !== user.id && visible(n, user) && describes(n, user) && !(user.missingDismissed || []).includes(n.id)).slice(0, 10).map(n => fmt(n, user)));
  });
  route('GET', '/api/missing/:id', async (req, res, { user, params }) => {
    const n = noticeById(params.id);
    if (!n || (n.authorId !== user.id && !visible(n, user))) return send(res, 404, { error: 'Notice not found.' });
    send(res, 200, fmt(n, user));
  });

  // ---------------- create, edit, close ----------------
  const fields = (body, user, cur) => {
    const out = {};
    const name = clean('name' in body || !cur ? body.name : cur.name, 80);
    if (name.length < 2) return { error: 'Add the name of the person you are looking for.' };
    out.name = name;
    out.aka = (Array.isArray(body.aka) ? body.aka : String(body.aka || '').split(',')).map(x => clean(x, 80)).filter(Boolean).slice(0, 3);
    out.gender = ['male', 'female'].includes(body.gender) ? body.gender : '';
    out.birthYear = yearOrNull(body.birthYear);
    out.lastSeenPlace = clean(body.lastSeenPlace, 120);
    if (!out.lastSeenPlace) return { error: 'Add the place where they were last seen or known to live.' };
    out.lastSeenYear = yearOrNull(body.lastSeenYear);
    if (!out.lastSeenYear || out.lastSeenYear > NOW_YEAR()) return { error: 'Add the year you last had news of them.' };
    out.relation = RELATIONS.includes(body.relation) ? body.relation : 'other';
    out.description = clean(body.description, 1500);
    return { out };
  };
  route('POST', '/api/missing', async (req, res, { user, body }) => {
    if (!needVerified(res, user)) return;
    const r = fields(body, user, null);
    if (r.error) return send(res, 400, r);
    const mine = db.missing.filter(n => n.authorId === user.id);
    if (mine.filter(n => n.status === 'open').length >= 10) return send(res, 429, { error: 'You have 10 open notices. Close one before adding another.' });
    if (mine.filter(n => Date.now() - n.ts < DAY).length >= 3) return send(res, 429, { error: 'You are posting very quickly. Try again tomorrow.' });
    let photo = null;
    if (body.photo) { const p = await saveImage(body.photo); if (p.error) return send(res, 400, { error: p.error }); photo = p.file; }
    let personId = null;
    if (body.personId) { const p = findPerson(user, String(body.personId)); if (p) personId = p.id; }
    const n = { id: uid(), authorId: user.id, ...r.out, photo, status: 'open', note: '', ts: Date.now(), personId };
    db.missing.push(n);
    // someone who matches the description is told privately, so they can respond or decline
    let told = 0;
    for (const u of db.users) {
      if (told >= 20 || u.id === user.id || u.verified === false || u.suspended || isBlocked(u.id, user.id) || !describes(n, u)) continue;
      notify(u.id, 'missing', 'Someone posted a notice that may be about you. Open Missing people to review it.', 'missing'); told++;
    }
    save(); send(res, 200, fmt(n, user));
  });
  route('PUT', '/api/missing/:id', async (req, res, { user, params, body }) => {
    const n = noticeById(params.id);
    if (!n || n.authorId !== user.id) return send(res, 404, { error: 'Notice not found.' });
    const r = fields(body, user, n);
    if (r.error) return send(res, 400, r);
    Object.assign(n, r.out, { updatedAt: Date.now() });
    if (body.photo) { const p = await saveImage(body.photo); if (p.error) return send(res, 400, { error: p.error }); removeFile(n.photo); n.photo = p.file; }
    else if (body.removePhoto) { removeFile(n.photo); n.photo = null; }
    save(); send(res, 200, fmt(n, user));
  });
  route('POST', '/api/missing/:id/status', async (req, res, { user, params, body }) => {
    const n = noticeById(params.id);
    if (!n || n.authorId !== user.id) return send(res, 404, { error: 'Notice not found.' });
    if (!STATUSES.includes(body.status)) return send(res, 400, { error: 'Unknown status.' });
    n.status = body.status; n.note = body.status === 'found' ? clean(body.note, 300) : ''; n.updatedAt = Date.now();
    // a linked person in the family tree stops being "missing" once they are found
    if (n.personId && body.status === 'found') { const p = findPerson(user, n.personId); if (p && p.status === 'missing') { p.status = 'known'; p.lastSeenPlace = ''; p.lastSeenYear = null; } }
    if (body.status === 'found') for (const id of new Set(tipsOf(n).map(t => t.fromId))) notify(id, 'missing', `Good news: the person in “${n.name}” has been found. Thank you for helping.`, 'missing');
    save(); send(res, 200, fmt(n, user));
  });
  const dropNotice = n => { removeFile(n.photo); db.missing = db.missing.filter(x => x !== n); db.missingTips = db.missingTips.filter(t => t.noticeId !== n.id); };
  ctx.removeMissing = dropNotice;
  route('DELETE', '/api/missing/:id', async (req, res, { user, params }) => {
    const n = noticeById(params.id);
    if (!n || n.authorId !== user.id) return send(res, 404, { error: 'Notice not found.' });
    dropNotice(n); save(); send(res, 200, { ok: true });
  });

  // ---------------- information from other people (private conversation between them and the poster) ----------------
  const fmtTip = (t, viewer) => { const u = userById(t.fromId); return { id: t.id, noticeId: t.noticeId, from: u ? publicUser(u) : { id: t.fromId, name: 'Former member' }, mine: t.fromId === viewer.id, ts: t.ts,
    messages: t.messages.map(m => ({ mine: m.from === viewer.id, text: m.text, ts: m.ts })) }; };
  route('POST', '/api/missing/:id/tips', async (req, res, { user, params, body }) => {
    const n = noticeById(params.id);
    if (!n || !visible(n, user)) return send(res, 404, { error: 'Notice not found.' });
    if (n.authorId === user.id) return send(res, 400, { error: 'This is your own notice.' });
    if (n.status !== 'open') return send(res, 400, { error: 'This notice is closed.' });
    if (!needVerified(res, user)) return;
    const text = clean(body.text, 1500);
    if (text.length < 3) return send(res, 400, { error: 'Tell them what you know.' });
    let t = db.missingTips.find(x => x.noticeId === n.id && x.fromId === user.id);
    if (!t) {
      if (db.missingTips.filter(x => x.fromId === user.id && Date.now() - x.ts < DAY).length >= 10) return send(res, 429, { error: 'Slow down a little.' });
      t = { id: uid(), noticeId: n.id, fromId: user.id, ts: Date.now(), messages: [] }; db.missingTips.push(t);
    }
    if (t.messages.length >= 50) return send(res, 429, { error: 'Slow down a little.' });
    t.messages.push({ from: user.id, text, ts: Date.now() });
    notify(n.authorId, 'missing', `${user.name} sent information about ${n.name}.`, 'missing');
    save(); send(res, 200, fmtTip(t, user));
  });
  route('GET', '/api/missing/:id/tips', async (req, res, { user, params }) => {
    const n = noticeById(params.id);
    if (!n) return send(res, 404, { error: 'Notice not found.' });
    const list = n.authorId === user.id ? tipsOf(n) : db.missingTips.filter(t => t.noticeId === n.id && t.fromId === user.id);
    send(res, 200, list.filter(t => !isBlocked(user.id, t.fromId)).sort((a, b) => b.ts - a.ts).map(t => fmtTip(t, user)));
  });
  route('POST', '/api/missing/tips/:tid/reply', async (req, res, { user, params, body }) => {
    const t = db.missingTips.find(x => x.id === params.tid), n = t && noticeById(t.noticeId);
    if (!t || !n || !(n.authorId === user.id || t.fromId === user.id)) return send(res, 404, { error: 'Not found.' });
    const other = n.authorId === user.id ? t.fromId : n.authorId;
    if (isBlocked(user.id, other) || isBlocked(other, user.id)) return send(res, 403, { error: 'You cannot message this person.' });
    const text = clean(body.text, 1500);
    if (!text) return send(res, 400, { error: 'Write a message first.' });
    if (t.messages.length >= 50) return send(res, 429, { error: 'Slow down a little.' });
    t.messages.push({ from: user.id, text, ts: Date.now() });
    notify(other, 'missing', `${user.name} replied about ${n.name}.`, 'missing');
    save(); send(res, 200, fmtTip(t, user));
  });

  // ---------------- the person being sought responds ----------------
  route('POST', '/api/missing/:id/respond', async (req, res, { user, params, body }) => {
    const n = noticeById(params.id);
    if (!n || !visible(n, user) || n.authorId === user.id || !describes(n, user)) return send(res, 404, { error: 'Notice not found.' });
    const action = String(body.action || '');
    if (action === 'not-me') { user.missingDismissed = [...new Set([...(user.missingDismissed || []), n.id])]; save(); return send(res, 200, { ok: true }); }
    if (n.status !== 'open') return send(res, 400, { error: 'This notice is closed.' });
    if (action === 'safe') {
      // confirms safety without revealing who they are or how to reach them
      n.status = 'found'; n.note = 'The person confirmed they are safe and asked not to be contacted.'; n.updatedAt = Date.now();
      if (n.personId) { const p = db.people.find(x => x.id === n.personId); if (p && p.status === 'missing') { p.status = 'known'; p.lastSeenPlace = ''; p.lastSeenYear = null; } }
      notify(n.authorId, 'missing', `The person in “${n.name}” has confirmed they are safe and asked not to be contacted.`, 'missing');
    } else if (action === 'contact') {
      if (isBlocked(n.authorId, user.id)) return send(res, 403, { error: 'You cannot message this person.' });
      let t = db.missingTips.find(x => x.noticeId === n.id && x.fromId === user.id);
      if (!t) { t = { id: uid(), noticeId: n.id, fromId: user.id, ts: Date.now(), messages: [] }; db.missingTips.push(t); }
      t.messages.push({ from: user.id, text: 'I am the person you are looking for, and I am open to getting in touch.', ts: Date.now() });
      notify(n.authorId, 'missing', `${user.name} says they are the person in “${n.name}” and is open to getting in touch.`, 'missing');
    } else return send(res, 400, { error: 'Unknown action.' });
    save(); send(res, 200, { ok: true });
  });

  // ---------------- reports ----------------
  route('POST', '/api/missing/:id/report', async (req, res, { user, params, body }) => {
    const n = noticeById(params.id);
    if (!n || !visible(n, user)) return send(res, 404, { error: 'Notice not found.' });
    if (n.authorId === user.id) return send(res, 400, { error: 'This is your own notice.' });
    if (db.reports.some(r => r.reporterId === user.id && r.missingId === n.id && r.open)) return send(res, 200, { ok: true });
    db.reports.push({ id: uid(), reporterId: user.id, targetId: n.authorId, reason: clean(body.reason, 500) || 'Reported missing-person notice', missingId: n.id, postId: null, ts: Date.now(), open: true });
    if (ctx.alertAdmin) ctx.alertAdmin('A missing-person notice was reported and needs review.');
    save(); send(res, 200, { ok: true });
  });

  // a notice's photo is shown to any signed-in person who is allowed to see the notice
  const baseAllowed = ctx.mediaAllowed;
  ctx.mediaAllowed = (user, file) => {
    const n = db.missing.find(x => x.photo === file);
    if (n) return n.authorId === user.id || visible(n, user);
    return baseAllowed ? baseAllowed(user, file) : false;
  };

  ctx.deleteHooks.push(user => {
    db.missing.filter(n => n.authorId === user.id).forEach(dropNotice);
    db.missingTips = db.missingTips.filter(t => t.fromId !== user.id);
    db.missingTips.forEach(t => { t.messages = t.messages.filter(m => m.from !== user.id); });
  });
};
