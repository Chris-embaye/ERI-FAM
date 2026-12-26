// Eri-Fam — Phases 2–5: duplicate detection & merging, discovery, connections,
// chat, memories/photos, privacy, moderation. Registered from server.js.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { crossSim } = require('./names');
const { stripMetadata } = require('./images');

module.exports = function register(ctx) {
  // files attached to a chat message (voice note, photo) and its emoji reactions
  ctx.msgFiles = m => [m.audio && m.audio.file, m.photo].filter(Boolean);
  ctx.reactSummary = (m, userId) => { const counts = {}; for (const e of Object.values(m.reacts || {})) counts[e] = (counts[e] || 0) + 1; return { counts, mine: (m.reacts || {})[userId] || null }; };
  const { route, send, db, save, uid, clean, yearOrNull, findPerson, isAncestor, treePeople, publicPerson, notify, DATA_DIR } = ctx;
  const files = ctx.files;

  // ---------- fuzzy matching ----------
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  function bigrams(s) {
    const t = ' ' + s + ' ', m = new Map();
    for (let i = 0; i < t.length - 1; i++) { const b = t.slice(i, i + 2); m.set(b, (m.get(b) || 0) + 1); }
    return m;
  }
  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const A = bigrams(a), B = bigrams(b);
    let inter = 0, ta = 0, tb = 0;
    for (const [k, v] of A) { ta += v; if (B.has(k)) inter += Math.min(v, B.get(k)); }
    for (const v of B.values()) tb += v;
    return (2 * inter) / (ta + tb);
  }
  // Names here often include father/grandfather names, so a name whose words are
  // all contained in a longer name counts as a strong match.
  function nameSim(a0, b0) {
    const cross = crossSim(a0, b0);   // Ge'ez / Arabic / Latin spellings
    const a = norm(a0), b = norm(b0);
    if (!a || !b) return 0;
    const ta = a.split(' ').sort(), tb = b.split(' ').sort();
    let best = Math.max(dice(a, b), dice(ta.join(' '), tb.join(' ')));
    const [small, big] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
    if (small.length >= 2 && small.every(w => big.some(x => x === w || dice(x, w) >= 0.85))) best = Math.max(best, 0.92);
    return Math.max(best, cross);
  }
  const textSim = (a, b) => {
    const x = norm(a), y = norm(b);
    if (!x || !y) return 0;
    if (x.includes(y) || y.includes(x)) return Math.max(0.85, dice(x, y));
    return dice(x, y);
  };
  // overlap of two year ranges; null = unknown
  function yearOverlap(a1, a2, b1, b2) {
    const as = a1 || a2, ae = a2 || a1, bs = b1 || b2, be = b2 || b1;
    if (!as || !bs) return null;
    return Math.max(0, Math.min(ae, be) - Math.max(as, bs) + 1);
  }

  const settingsOf = u => u.settings || (u.settings = { discoverable: false, city: '', bio: '' });
  const userById = id => db.users.find(u => u.id === id);
  const isBlocked = (a, b) => db.blocks.some(x => (x.userId === a && x.blockedId === b) || (x.userId === b && x.blockedId === a));
  const pairKey = (a, b) => [a, b].sort().join('|');
  const publicUser = u => ({ id: u.id, name: u.name, city: ((settingsOf(u).privacy || {}).showCity === false ? '' : settingsOf(u).city), bio: settingsOf(u).bio, avatar: u.avatar ? '/api/avatars/' + u.avatar : null, cover: u.cover ? '/api/avatars/' + u.cover : null, relVerified: !!(ctx.relVerified && ctx.relVerified(u)) });
  const needBody = (res, cond, msg) => { if (!cond) { send(res, 400, { error: msg }); return false; } return true; };

  // ======================================================================
  // PHASE 2 — duplicates & merging
  // ======================================================================
  function related(treeId, a, b) {
    return isAncestor(treeId, a, b) || isAncestor(treeId, b, a);
  }
  function findDuplicates(treeId) {
    const people = treePeople(treeId);
    const out = [];
    for (let i = 0; i < people.length; i++) {
      for (let j = i + 1; j < people.length; j++) {
        const a = people[i], b = people[j];
        if (a.claimedBy && b.claimedBy) continue;
        if (a.status === 'unknown' || b.status === 'unknown') continue;   // placeholders are not duplicates of each other
        if (a.spouseId === b.id) continue;
        if (db.dismissed.includes(pairKey(a.id, b.id))) continue;
        const ns = nameSim(a.name, b.name);
        if (ns < 0.88) continue;
        const yearsKnown = a.birthYear && b.birthYear;
        if (yearsKnown && Math.abs(a.birthYear - b.birthYear) > 2) continue;
        if (!yearsKnown && ns < 0.95) continue;
        if (related(treeId, a.id, b.id)) continue;
        out.push({ a: publicPerson(a), b: publicPerson(b), score: Math.round(ns * 100) / 100 });
      }
    }
    return out.sort((x, y) => y.score - x.score);
  }

  function mergePeople(treeId, keepId, removeId) {
    let K = db.people.find(p => p.id === keepId && p.treeId === treeId);
    let R = db.people.find(p => p.id === removeId && p.treeId === treeId);
    if (!K || !R || K === R) return { error: 'Pick two different people.' };
    if (K.claimedBy && R.claimedBy) return { error: 'Both people have accounts, so they cannot be merged.' };
    if (R.claimedBy) [K, R] = [R, K]; // the person with an account always survives
    if (K.spouseId === R.id || R.spouseId === K.id) return { error: 'Spouses cannot be the same person.' };
    if (related(treeId, K.id, R.id)) return { error: 'One is an ancestor of the other, so they cannot be the same person.' };
    // everything we change is written down so the merge can be undone for 30 days
    const undo = { removed: JSON.parse(JSON.stringify(R)), keepId: K.id, filled: [], notes: K.notes, spouse: K.spouseId || null, refs: [], spouseLinked: null, memories: [], interviews: [], invites: [] };
    for (const f of ['gender', 'birthYear', 'deathYear', 'birthPlace', 'village', 'region', 'fatherId', 'motherId', 'spouseId', 'photo', 'journey']) if (!(f === 'journey' ? (K.journey && K.journey.length) : K[f]) && R[f] && !(f === 'journey' && !R.journey.length)) { undo.filled.push([f, K[f] == null ? null : K[f]]); K[f] = R[f]; }
    if (R.notes && R.notes !== K.notes) K.notes = clean([K.notes, R.notes].filter(Boolean).join('\n'), 1000);
    for (const p of treePeople(treeId)) {
      if (p.fatherId === R.id) { p.fatherId = K.id; undo.refs.push([p.id, 'fatherId']); }
      if (p.motherId === R.id) { p.motherId = K.id; undo.refs.push([p.id, 'motherId']); }
      if (p.spouseId === R.id) { p.spouseId = K.id; undo.refs.push([p.id, 'spouseId']); }
    }
    if (K.spouseId === K.id) K.spouseId = null;
    const sp = K.spouseId && db.people.find(p => p.id === K.spouseId);
    if (sp && !sp.spouseId) { sp.spouseId = K.id; undo.spouseLinked = sp.id; }
    db.memories.forEach(m => { if (m.personId === R.id) { m.personId = K.id; undo.memories.push(m.id); } });
    (db.interviews || []).forEach(i => { if (i.personId === R.id) { i.personId = K.id; undo.interviews.push(i.id); } });
    for (const [t, inv] of Object.entries(db.invites)) {
      if (inv.personId === R.id) { undo.invites.push([t, { ...inv }]); if (K.claimedBy) delete db.invites[t]; else inv.personId = K.id; }
    }
    db.people = db.people.filter(p => p !== R);
    save();
    return { ok: true, person: K, undo };
  }

  function mergeTrees(keepTreeId, dropTreeId) {
    db.people.forEach(p => { if (p.treeId === dropTreeId) p.treeId = keepTreeId; });
    db.memories.forEach(m => { if (m.treeId === dropTreeId) m.treeId = keepTreeId; });
    (db.mystery || []).forEach(m => { if (m.treeId === dropTreeId) m.treeId = keepTreeId; });
    db.users.forEach(u => { if (u.treeId === dropTreeId) u.treeId = keepTreeId; });
    db.trees = db.trees.filter(t => t.id !== dropTreeId);
    save();
  }

  route('GET', '/api/duplicates', async (req, res, { user }) => send(res, 200, findDuplicates(user.treeId)));

  route('POST', '/api/duplicates/dismiss', async (req, res, { user, body }) => {
    const a = findPerson(user, body.aId), b = findPerson(user, body.bId);
    if (!a || !b) return send(res, 404, { error: 'Not found.' });
    const k = pairKey(a.id, b.id);
    if (!db.dismissed.includes(k)) db.dismissed.push(k);
    save();
    send(res, 200, { ok: true });
  });

  route('POST', '/api/people/merge', async (req, res, { user, body }) => {
    const r = mergePeople(user.treeId, body.keepId, body.removeId);
    if (r.error) return send(res, 400, r);
    const trashId = ctx.trash ? ctx.trash.add({ treeId: user.treeId, by: user.id, kind: 'merge', label: r.undo.removed.name, data: r.undo }) : null;
    send(res, 200, { ...publicPerson(r.person), undo: trashId });
  });

  // People in OTHER trees (whose owner opted in to be discoverable) that look like my relatives.
  route('GET', '/api/tree-matches', async (req, res, { user }) => {
    const mine = treePeople(user.treeId);
    const open = new Map(); // treeId -> discoverable users
    for (const u of db.users) {
      if (u.treeId === user.treeId || !settingsOf(u).discoverable || isBlocked(user.id, u.id)) continue;
      if (!open.has(u.treeId)) open.set(u.treeId, []);
      open.get(u.treeId).push(u);
    }
    const pending = new Set(db.mergeRequests.filter(m => m.status === 'pending')
      .flatMap(m => [m.fromUserId, m.toUserId]));
    const byTree = new Map();
    const nameOf = (people, id) => (people.find(p => p.id === id) || {}).name;
    const allPeople = db.people.filter(p => open.has(p.treeId));
    const peopleByTree = new Map();
    allPeople.forEach(p => { if (!peopleByTree.has(p.treeId)) peopleByTree.set(p.treeId, []); peopleByTree.get(p.treeId).push(p); });
    for (const o of allPeople) {
      const theirs = peopleByTree.get(o.treeId);
      for (const m of mine) {
        const ns = nameSim(m.name, o.name);
        if (ns < 0.9) continue;
        const sameYear = m.birthYear && o.birthYear && Math.abs(m.birthYear - o.birthYear) <= 1;
        const yearClash = m.birthYear && o.birthYear && Math.abs(m.birthYear - o.birthYear) > 2;
        if (yearClash) continue;
        const parentMatch = [['fatherId', 'fatherId'], ['motherId', 'motherId']].some(([k]) => {
          const a = nameOf(treePeople(user.treeId), m[k]), b = nameOf(theirs, o[k]);
          return a && b && nameSim(a, b) >= 0.9;
        });
        if (!sameYear && !parentMatch) continue;
        const reason = parentMatch ? 'same name and a parent in common' : 'same name and birth year';
        if (!byTree.has(o.treeId)) byTree.set(o.treeId, []);
        byTree.get(o.treeId).push({ mine: { name: m.name, birthYear: m.birthYear }, theirs: { name: o.name, birthDecade: o.birthYear ? Math.floor(o.birthYear / 10) * 10 : null }, reason });
      }
    }
    const out = [];
    for (const [treeId, matches] of byTree) {
      const owner = open.get(treeId)[0];
      out.push({ user: publicUser(owner), matches: matches.slice(0, 5), matchCount: matches.length,
        requested: pending.has(owner.id), peopleInTree: (peopleByTree.get(treeId) || []).length });
    }
    out.sort((a, b) => b.matchCount - a.matchCount);
    send(res, 200, out);
  });

  route('POST', '/api/merge-requests', async (req, res, { user, body }) => {
    const target = userById(body.toUserId);
    if (!target || target.id === user.id) return send(res, 404, { error: 'Person not found.' });
    if (target.treeId === user.treeId) return send(res, 400, { error: 'You are already in the same family tree.' });
    if (isBlocked(user.id, target.id)) return send(res, 403, { error: 'You cannot contact this person.' });
    if (db.mergeRequests.some(m => m.status === 'pending' && ((m.fromUserId === user.id && m.toUserId === target.id) || (m.fromUserId === target.id && m.toUserId === user.id))))
      return send(res, 409, { error: 'A request is already pending.' });
    const mr = { id: uid(), fromUserId: user.id, toUserId: target.id, message: clean(body.message, 300), status: 'pending', ts: Date.now() };
    db.mergeRequests.push(mr);
    notify(target.id, 'merge-request', `${user.name} wants to combine your family trees.`, 'alerts');
    send(res, 200, { id: mr.id });
  });

  route('GET', '/api/merge-requests', async (req, res, { user }) => {
    const fmt = (m, other) => ({ id: m.id, message: m.message, ts: m.ts, user: publicUser(userById(other) || { id: other, name: 'Deleted user' }),
      people: treePeople((userById(other) || {}).treeId).length });
    const pend = db.mergeRequests.filter(m => m.status === 'pending');
    send(res, 200, {
      incoming: pend.filter(m => m.toUserId === user.id).map(m => fmt(m, m.fromUserId)),
      outgoing: pend.filter(m => m.fromUserId === user.id).map(m => fmt(m, m.toUserId)),
    });
  });

  route('POST', '/api/merge-requests/:id/accept', async (req, res, { user, params }) => {
    const m = db.mergeRequests.find(x => x.id === params.id && x.toUserId === user.id && x.status === 'pending');
    if (!m) return send(res, 404, { error: 'Request not found.' });
    const from = userById(m.fromUserId);
    if (!from || from.treeId === user.treeId) { m.status = 'void'; save(); return send(res, 400, { error: 'This request is no longer valid.' }); }
    mergeTrees(user.treeId, from.treeId);
    m.status = 'accepted';
    notify(from.id, 'merge-accepted', `${user.name} accepted. Your family trees are now combined.`, 'tree');
    save();
    send(res, 200, { ok: true, duplicates: findDuplicates(user.treeId).length });
  });

  route('POST', '/api/merge-requests/:id/decline', async (req, res, { user, params }) => {
    const m = db.mergeRequests.find(x => x.id === params.id && (x.toUserId === user.id || x.fromUserId === user.id) && x.status === 'pending');
    if (!m) return send(res, 404, { error: 'Request not found.' });
    m.status = 'declined'; save();
    send(res, 200, { ok: true });
  });

  // ======================================================================
  // PHASE 3 — profile history, discovery, connections, chat
  // ======================================================================
  route('GET', '/api/settings', async (req, res, { user }) => send(res, 200, settingsOf(user)));
  route('PUT', '/api/settings', async (req, res, { user, body }) => {
    const s = settingsOf(user);
    if ('discoverable' in body) {
      if (body.discoverable && user.verified === false) return send(res, 403, { error: 'Please verify your email first (check your inbox).' });
      s.discoverable = !!body.discoverable;
    }
    if ('city' in body) s.city = clean(body.city, 80);
    if ('bio' in body) s.bio = clean(body.bio, 300);
    if ('hideBirthday' in body) s.hideBirthday = !!body.hideBirthday;
    if ('village' in body) s.village = clean(body.village, 80);
    if ('region' in body) s.region = clean(body.region, 80);
    save(); send(res, 200, s);
  });

  route('GET', '/api/history', async (req, res, { user }) => send(res, 200, db.history.filter(h => h.userId === user.id)));
  route('POST', '/api/history', async (req, res, { user, body }) => {
    const kind = body.kind === 'school' ? 'school' : body.kind === 'place' ? 'place' : null;
    const name = clean(body.name, 100);
    if (!kind || !name) return send(res, 400, { error: 'Choose school or place and enter a name.' });
    const from = yearOrNull(body.fromYear), to = yearOrNull(body.toYear);
    if (from && to && to < from) return send(res, 400, { error: '"To" year must be after "from" year.' });
    if (db.history.filter(h => h.userId === user.id).length >= 40) return send(res, 400, { error: 'Too many entries.' });
    const h = { id: uid(), userId: user.id, kind, name, city: clean(body.city, 80), fromYear: from, toYear: to };
    db.history.push(h); save(); send(res, 200, h);
  });
  route('DELETE', '/api/history/:id', async (req, res, { user, params }) => {
    const n = db.history.length;
    db.history = db.history.filter(h => !(h.id === params.id && h.userId === user.id));
    if (db.history.length === n) return send(res, 404, { error: 'Not found.' });
    save(); send(res, 200, { ok: true });
  });

  function connectionStatus(meId, otherId) {
    const c = db.connections.find(x => (x.fromId === meId && x.toId === otherId) || (x.fromId === otherId && x.toId === meId));
    if (!c) return null;
    if (c.status === 'accepted') return { id: c.id, status: 'connected', kind: c.kind };
    return { id: c.id, status: c.fromId === meId ? 'sent' : 'received', kind: c.kind };
  }
  const visibleUsers = me => db.users.filter(u => u.id !== me.id && u.treeId !== me.treeId && settingsOf(u).discoverable && !isBlocked(me.id, u.id));
  const histLabel = h => ({ kind: h.kind, name: h.name, city: h.city, fromYear: h.fromYear, toYear: h.toYear });

  route('GET', '/api/discover', async (req, res, { user, query }) => {
    const kind = query.get('kind') === 'place' ? 'place' : query.get('kind') === 'school' ? 'school' : null;
    const q = clean(query.get('q')), city = clean(query.get('city'));
    if (query.get('kind') === 'origin') { // people from the same village or region
      if (!q) return send(res, 400, { error: 'Enter a village or region to search.' });
      const out = [];
      for (const u of visibleUsers(user)) {
        const s = settingsOf(u), vs = s.village ? textSim(s.village, q) : 0, rs = s.region ? textSim(s.region, q) : 0, sc = Math.max(vs, rs);
        if (sc < 0.6) continue;
        if (city && textSim(s.city, city) < 0.6) continue;
        out.push({ user: publicUser(u), match: { kind: 'origin', name: [s.village, s.region].filter(Boolean).join(', '), city: s.city }, score: Math.round(sc * 100) / 100, connection: connectionStatus(user.id, u.id) });
      }
      return send(res, 200, out.sort((a, b) => b.score - a.score).slice(0, 30));
    }
    const from = yearOrNull(query.get('from')), to = yearOrNull(query.get('to'));
    if (!q && !city) return send(res, 400, { error: 'Enter a school, neighborhood or city to search.' });
    const results = [];
    for (const u of visibleUsers(user)) {
      let best = null;
      for (const h of db.history.filter(x => x.userId === u.id && (!kind || x.kind === kind))) {
        const ns = q ? textSim(h.name, q) : 1;
        if (q && ns < 0.6) continue;
        const cs = city ? Math.max(textSim(h.city, city), textSim(settingsOf(u).city, city) * 0.8) : 1;
        if (city && cs < 0.6) continue;
        let ys = 0.5;
        if (from || to) {
          const ov = yearOverlap(from, to, h.fromYear, h.toYear);
          if (ov === 0) continue;
          ys = ov == null ? 0.4 : Math.min(1, 0.6 + ov / 10);
        }
        const score = ns * 0.6 + cs * 0.2 + ys * 0.2;
        if (!best || score > best.score) best = { score, h };
      }
      if (best) results.push({ user: publicUser(u), match: histLabel(best.h), score: Math.round(best.score * 100) / 100, connection: connectionStatus(user.id, u.id) });
    }
    results.sort((a, b) => b.score - a.score);
    send(res, 200, results.slice(0, 30));
  });

  route('GET', '/api/suggestions', async (req, res, { user }) => {
    const mine = db.history.filter(h => h.userId === user.id);
    const out = [];
    for (const u of visibleUsers(user)) {
      const st = connectionStatus(user.id, u.id);
      if (st && st.status === 'connected') continue;
      let best = null;
      for (const m of mine) for (const h of db.history.filter(x => x.userId === u.id && x.kind === m.kind)) {
        const ns = textSim(m.name, h.name);
        if (ns < 0.85) continue;
        if (m.city && h.city && textSim(m.city, h.city) < 0.6) continue;
        const ov = yearOverlap(m.fromYear, m.toYear, h.fromYear, h.toYear);
        if (ov === 0) continue;
        const score = ns + (ov == null ? 0 : Math.min(ov, 10) / 10);
        if (!best || score > best.score) best = { score, mine: m, theirs: h, ov };
      }
      const mine0 = settingsOf(user), theirs0 = settingsOf(u); // same village of origin
      if (!best && mine0.village && theirs0.village && textSim(mine0.village, theirs0.village) >= 0.75) {
        out.push({ user: publicUser(u), kind: 'place', theirs: { kind: 'origin', name: theirs0.village, city: theirs0.region }, mine: { kind: 'origin', name: mine0.village, city: mine0.region },
          overlapYears: null, score: 1.5, connection: st });
        continue;
      }
      if (best) out.push({ user: publicUser(u), kind: best.mine.kind, theirs: histLabel(best.theirs), mine: histLabel(best.mine),
        overlapYears: best.ov, score: best.score, connection: st });
    }
    out.sort((a, b) => b.score - a.score);
    send(res, 200, out.slice(0, 20));
  });

  const KINDS = ['friend', 'neighbor', 'classmate', 'other'];
  route('POST', '/api/connections', async (req, res, { user, body }) => {
    const target = userById(body.toUserId);
    if (!target || target.id === user.id) return send(res, 404, { error: 'Person not found.' });
    if (isBlocked(user.id, target.id)) return send(res, 403, { error: 'You cannot contact this person.' });
    if (user.verified === false) return send(res, 403, { error: 'Please verify your email first (check your inbox).' });
    if (!settingsOf(target).discoverable && target.treeId !== user.treeId) return send(res, 403, { error: 'This person is not accepting requests.' });
    if (target.treeId !== user.treeId && ctx.priv(target).allowRequests === 'nobody') return send(res, 403, { error: 'This person is not accepting requests.' });
    const ex = connectionStatus(user.id, target.id);
    if (ex) return send(res, 409, { error: ex.status === 'connected' ? 'You are already connected.' : 'A request is already pending.' });
    const pendingOut = db.connections.filter(c => c.fromId === user.id && c.status === 'pending').length;
    if (pendingOut >= 30) return send(res, 429, { error: 'Too many pending requests. Wait for replies first.' });
    const c = { id: uid(), fromId: user.id, toId: target.id, kind: KINDS.includes(body.kind) ? body.kind : 'friend',
      note: clean(body.note, 300), status: 'pending', ts: Date.now() };
    db.connections.push(c);
    notify(target.id, 'connection-request', `${user.name} wants to connect with you.`, 'alerts');
    send(res, 200, { id: c.id });
  });

  route('GET', '/api/connections', async (req, res, { user }) => {
    const mineC = db.connections.filter(c => c.fromId === user.id || c.toId === user.id);
    const fmt = c => { const o = userById(c.fromId === user.id ? c.toId : c.fromId); return o && { id: c.id, kind: c.kind, note: c.note, ts: c.ts, user: publicUser(o) }; };
    send(res, 200, {
      incoming: mineC.filter(c => c.toId === user.id && c.status === 'pending').map(fmt).filter(Boolean),
      outgoing: mineC.filter(c => c.fromId === user.id && c.status === 'pending').map(fmt).filter(Boolean),
      accepted: mineC.filter(c => c.status === 'accepted').map(fmt).filter(Boolean),
    });
  });
  route('POST', '/api/connections/:id/accept', async (req, res, { user, params }) => {
    const c = db.connections.find(x => x.id === params.id && x.toId === user.id && x.status === 'pending');
    if (!c) return send(res, 404, { error: 'Request not found.' });
    c.status = 'accepted'; notify(c.fromId, 'connection-accepted', `${user.name} accepted your connection request.`, 'messages');
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/connections/:id/decline', async (req, res, { user, params }) => {
    const n = db.connections.length;
    db.connections = db.connections.filter(c => !(c.id === params.id && c.toId === user.id && c.status === 'pending'));
    if (db.connections.length === n) return send(res, 404, { error: 'Request not found.' });
    save(); send(res, 200, { ok: true });
  });
  route('DELETE', '/api/connections/:id', async (req, res, { user, params }) => {
    const n = db.connections.length;
    db.connections = db.connections.filter(c => !(c.id === params.id && (c.fromId === user.id || c.toId === user.id)));
    if (db.connections.length === n) return send(res, 404, { error: 'Not found.' });
    save(); send(res, 200, { ok: true });
  });

  // ---- chat ----
  function canChat(me, otherId) {
    const o = userById(otherId);
    if (!o || o.id === me.id || isBlocked(me.id, o.id)) return false;
    if (o.treeId === me.treeId) return true; // family
    const c = connectionStatus(me.id, o.id);
    return !!(c && c.status === 'connected');
  }
  function chatPartners(me) {
    const ids = new Set(db.users.filter(u => u.treeId === me.treeId && u.id !== me.id).map(u => u.id));
    db.connections.filter(c => c.status === 'accepted' && (c.fromId === me.id || c.toId === me.id))
      .forEach(c => ids.add(c.fromId === me.id ? c.toId : c.fromId));
    return [...ids].filter(id => canChat(me, id)).map(userById);
  }
  route('GET', '/api/chats', async (req, res, { user }) => {
    const out = chatPartners(user).map(o => {
      const msgs = db.messages.filter(m => (m.from === user.id && m.to === o.id) || (m.from === o.id && m.to === user.id));
      const last = msgs[msgs.length - 1];
      const c = connectionStatus(user.id, o.id);
      return { user: publicUser(o), family: o.treeId === user.treeId, relation: o.treeId === user.treeId ? 'family' : (c && c.kind),
        connectionId: c && c.id, last: last ? { text: last.text ? last.text.slice(0, 80) : last.photo ? 'Photo' : 'Voice message', ts: last.ts, mine: last.from === user.id } : null,
        unread: msgs.filter(m => m.to === user.id && !m.read).length };
    });
    out.sort((a, b) => ((b.last && b.last.ts) || 0) - ((a.last && a.last.ts) || 0));
    send(res, 200, out);
  });
  route('GET', '/api/messages/:uid', async (req, res, { user, params }) => {
    if (!canChat(user, params.uid)) return send(res, 403, { error: 'You can only chat with family and connections.' });
    const msgs = db.messages.filter(m => (m.from === user.id && m.to === params.uid) || (m.from === params.uid && m.to === user.id));
    let changed = false;
    msgs.forEach(m => { if (m.to === user.id && !m.read) { m.read = true; changed = true; } });
    if (changed) save();
    send(res, 200, msgs.slice(-200).map(m => ({ id: m.id, mine: m.from === user.id, text: m.text, ts: m.ts, audio: m.audio ? { url: '/api/audio/' + m.audio.file, dur: m.audio.dur } : null, photo: m.photo ? '/api/photos/' + m.photo : null, reacts: ctx.reactSummary(m, user.id) })));
  });
  route('POST', '/api/messages/:uid', async (req, res, { user, params, body }) => {
    if (!canChat(user, params.uid)) return send(res, 403, { error: 'You can only chat with family and connections.' });
    const text = clean(body.text, 2000);
    const recent = db.messages.filter(m => m.from === user.id && Date.now() - m.ts < 60e3).length;
    if (recent >= 30) return send(res, 429, { error: 'Slow down a little.' });
    const aud = body.audio && ctx.takeAudio ? ctx.takeAudio(user, body.audio, body.audioDur) : null;
    if (aud && aud.error) return send(res, 400, aud);
    let photo = null;
    if (body.photo) { const r = await saveImage(body.photo); if (r.error) { if (aud) db.uploads.push({ file: aud.file, userId: user.id, kind: 'audio', ts: Date.now() }); return send(res, 400, { error: r.error }); } photo = r.file; }
    if (!text && !aud && !photo) return send(res, 400, { error: 'Message is empty.' });
    const m = { id: uid(), from: user.id, to: params.uid, text, ts: Date.now(), read: false, ...(aud ? { audio: aud } : {}), ...(photo ? { photo } : {}) };
    db.messages.push(m); save();
    if (ctx.push) ctx.push(params.uid, { type: 'message', from: user.id, name: user.name, pref: ctx.notifPref(params.uid, 'message') });
    send(res, 200, { id: m.id, mine: true, text, ts: m.ts, audio: aud ? { url: '/api/audio/' + aud.file, dur: aud.dur } : null, photo: photo ? '/api/photos/' + photo : null, reacts: { counts: {}, mine: null } });
  });

  // ---- notifications & summary ----
  route('GET', '/api/notifications', async (req, res, { user }) =>
    send(res, 200, db.notifications.filter(n => n.userId === user.id).sort((a, b) => b.ts - a.ts).slice(0, 50)));
  route('POST', '/api/notifications/read', async (req, res, { user }) => {
    db.notifications.forEach(n => { if (n.userId === user.id) n.read = true; });
    save(); send(res, 200, { ok: true });
  });
  route('GET', '/api/summary', async (req, res, { user }) => {
    send(res, 200, {
      notifications: db.notifications.filter(n => n.userId === user.id && !n.read).length,
      messages: db.messages.filter(m => m.to === user.id && !m.read).length,
      requests: db.connections.filter(c => c.toId === user.id && c.status === 'pending').length
        + db.mergeRequests.filter(m => m.toUserId === user.id && m.status === 'pending').length,
      duplicates: findDuplicates(user.treeId).length,
      groupChat: ctx.groupUnread ? ctx.groupUnread(user).total : 0,
    });
  });

  // ======================================================================
  // PHASE 4 — memories (stories & photos)
  // ======================================================================
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  function sniff(buf) {
    if (buf.length > 12 && buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'image/png';
    if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
    return null;
  }
  async function saveImage(dataUrl) {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
    if (!m) return { error: 'Photo must be a PNG, JPEG or WebP image.' };
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 2.5e6) return { error: 'Photo is too large (max 2.5 MB).' };
    const type = sniff(buf);
    if (!type) return { error: 'That file is not a valid image.' };
    const file = crypto.randomBytes(12).toString('hex') + '.' + EXT[type];
    await files.put(file, stripMetadata(buf, type));   // GPS position, camera and time are removed
    return { file };
  }
  const removeFile = f => { if (f) files.del(f); };
  const fmtMemory = m => ({ id: m.id, personId: m.personId, text: m.text, photo: m.photo ? '/api/photos/' + m.photo : null,
    author: (userById(m.authorId) || { name: 'Former member' }).name, authorId: m.authorId, ts: m.ts });

  route('GET', '/api/people/:id/memories', async (req, res, { user, params }) => {
    if (!findPerson(user, params.id)) return send(res, 404, { error: 'Not found.' });
    send(res, 200, db.memories.filter(m => m.personId === params.id).sort((a, b) => b.ts - a.ts).map(fmtMemory));
  });
  route('POST', '/api/people/:id/memories', async (req, res, { user, params, body }) => {
    const p = findPerson(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    const text = clean(body.text, 3000);
    let photo = null;
    if (body.photo) {
      const r = await saveImage(body.photo);
      if (r.error) return send(res, 400, { error: r.error });
      photo = r.file;
    }
    if (!text && !photo) return send(res, 400, { error: 'Write a story or add a photo.' });
    const mem = { id: uid(), treeId: user.treeId, personId: p.id, authorId: user.id, text, photo, ts: Date.now() };
    db.memories.push(mem); save();
    for (const u of db.users) if (u.treeId === user.treeId && u.id !== user.id)
      notify(u.id, 'memory', `${user.name} added a ${photo ? 'photo' : 'story'} to ${p.name}.`, 'tree');
    send(res, 200, fmtMemory(mem));
  });
  route('DELETE', '/api/memories/:id', async (req, res, { user, params }) => {
    const m = db.memories.find(x => x.id === params.id && x.treeId === user.treeId && x.authorId === user.id);
    if (!m) return send(res, 404, { error: 'Not found.' });
    removeMemory(m); save(); send(res, 200, { ok: true });
  });
  function removeMemory(m) {
    removeFile(m.photo);
    db.memories = db.memories.filter(x => x !== m);
  }
  ctx.dropMemories = personId => db.memories.filter(m => m.personId === personId).forEach(removeMemory);

  route('GET', '/api/photos/:file', async (req, res, { user, params }) => {
    const m = db.memories.find(x => x.photo === params.file);
    const post = !m && db.posts.find(x => x.photo === params.file || (x.photos || []).includes(params.file));
    const allowed = m ? m.treeId === user.treeId : post ? ctx.canSeePost && ctx.canSeePost(user, post) : !!(ctx.mediaAllowed && ctx.mediaAllowed(user, params.file));
    if (!allowed) return send(res, 404, { error: 'Not found.' });
    const type = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[path.extname(params.file).slice(1)];
    const buf = await files.get(params.file);
    if (!buf) return send(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=604800', 'Content-Length': buf.length });
    res.end(buf);
  }, true, true);

  // ======================================================================
  // PHASE 5 — safety: block / report / account deletion / moderation
  // ======================================================================
  route('GET', '/api/blocks', async (req, res, { user }) =>
    send(res, 200, db.blocks.filter(b => b.userId === user.id).map(b => userById(b.blockedId)).filter(Boolean).map(publicUser)));
  route('POST', '/api/block/:uid', async (req, res, { user, params }) => {
    const t = userById(params.uid);
    if (!t || t.id === user.id) return send(res, 404, { error: 'Person not found.' });
    if (!db.blocks.some(b => b.userId === user.id && b.blockedId === t.id)) db.blocks.push({ userId: user.id, blockedId: t.id });
    db.connections = db.connections.filter(c => !((c.fromId === user.id && c.toId === t.id) || (c.fromId === t.id && c.toId === user.id)));
    db.mergeRequests.forEach(m => { if (m.status === 'pending' && [m.fromUserId, m.toUserId].includes(t.id) && [m.fromUserId, m.toUserId].includes(user.id)) m.status = 'void'; });
    save(); send(res, 200, { ok: true });
  });
  route('DELETE', '/api/block/:uid', async (req, res, { user, params }) => {
    db.blocks = db.blocks.filter(b => !(b.userId === user.id && b.blockedId === params.uid));
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/report', async (req, res, { user, body }) => {
    const t = userById(body.userId);
    const reason = clean(body.reason, 500);
    if (!t || !reason) return send(res, 400, { error: 'Choose a person and describe the problem.' });
    db.reports.push({ id: uid(), reporterId: user.id, targetId: t.id, reason, postId: clean(body.postId, 40) || null, ts: Date.now(), open: true });
    if (ctx.alertAdmin) ctx.alertAdmin('A new report was filed and needs review.');
    save(); send(res, 200, { ok: true });
  });
  route('GET', '/api/admin/reports', async (req, res, { user }) => {
    if (!(ctx.isAdmin && ctx.isAdmin(user))) return send(res, 403, { error: 'Not allowed.' });
    send(res, 200, db.reports.filter(r => r.open).map(r => ({ ...r, reporter: (userById(r.reporterId) || {}).email, target: (userById(r.targetId) || {}).email })));
  });

  route('DELETE', '/api/account', async (req, res, { user }) => {
    const id = user.id;
    const person = db.people.find(p => p.id === user.personId);
    if (person) person.claimedBy = null;
    db.users = db.users.filter(u => u.id !== id);
    for (const [k, s] of Object.entries(db.sessions)) if (s.userId === id) delete db.sessions[k];
    db.history = db.history.filter(h => h.userId !== id);
    db.connections = db.connections.filter(c => c.fromId !== id && c.toId !== id);
    db.messages.filter(m => m.from === id || m.to === id).forEach(m => ctx.msgFiles(m).forEach(f => ctx.removeFile && ctx.removeFile(f)));
    db.messages = db.messages.filter(m => m.from !== id && m.to !== id);
    db.notifications = db.notifications.filter(n => n.userId !== id);
    db.blocks = db.blocks.filter(b => b.userId !== id && b.blockedId !== id);
    db.mergeRequests = db.mergeRequests.filter(m => m.fromUserId !== id && m.toUserId !== id);
    for (const [k, inv] of Object.entries(db.invites)) if (inv.createdBy === id) delete db.invites[k];
    (ctx.deleteHooks || []).forEach(f => f(user));
    // last member of a tree: remove the whole tree and its photos
    if (!db.users.some(u => u.treeId === user.treeId)) {
      db.memories.filter(m => m.treeId === user.treeId).forEach(removeMemory);
      db.people = db.people.filter(p => p.treeId !== user.treeId);
      db.trees = db.trees.filter(t => t.id !== user.treeId);
    }
    res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
    save(); send(res, 200, { ok: true });
  });

  // exported for tests
  Object.assign(ctx, { fmtMemory, isBlocked, userById, connectionStatus, publicUser, settingsOf, canChat, visibleUsers, textSim, nameSim, saveImage, removeFile, deleteHooks: [] });
  ctx.internals = { nameSim, textSim, yearOverlap, findDuplicates, mergePeople };
};
