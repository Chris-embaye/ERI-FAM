'use strict';
// Family map and moments: where relatives live (opt in, city level), trips ("family near me"),
// an emergency alert for the whole family, and a page for announcing a passing with funeral details.
// Everything here is visible only to people in the same family tree.

module.exports = function (ctx) {
  const { db, route, send, clean, uid, save, notify, findPerson, treePeople } = ctx;
  for (const k of ['trips', 'alerts', 'announcements']) if (!db[k]) db[k] = [];
  const DAY = 864e5;
  const tm = (user, id) => ctx.userById(id) && ctx.userById(id).treeId === user.treeId;
  const members = user => db.users.filter(u => u.treeId === user.treeId && !u.suspended);
  const cc2 = v => { const c = String(v || '').toUpperCase(); return /^[A-Z]{2}$/.test(c) ? c : null; };
  const km = (a, b) => { const r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon), q = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2; return 12742 * Math.asin(Math.sqrt(q)); };
  const NEAR_KM = 80;
  function placeFrom(body) {
    const place = clean(body.place, 80), cc = cc2(body.countryCode);
    if (!place || !cc) return null;
    const pt = ctx.locate(place, clean(body.region, 80), cc);
    return { place, region: clean(body.region, 80), cc, country: clean(body.country, 80) || ctx.countryName(cc), lat: pt ? pt.lat : null, lon: pt ? pt.lon : null, approx: pt ? pt.approx : true };
  }
  const fmtPlace = p => p && ({ place: p.place, region: p.region || '', countryCode: p.cc, country: p.country || '', lat: p.lat, lon: p.lon, approx: !!p.approx });

  // ======================================================================
  // Where the family lives (each person chooses; only their city is shown)
  // ======================================================================
  route('GET', '/api/me/place', async (req, res, { user }) => send(res, 200, { place: fmtPlace(user.place), share: !!user.sharePlace }));
  route('PUT', '/api/me/place', async (req, res, { user, body }) => {
    if (!body.place) { delete user.place; user.sharePlace = false; save(); return send(res, 200, { place: null, share: false }); }
    const p = placeFrom(body);
    if (!p) return send(res, 400, { error: 'Choose a town and its country.' });
    user.place = p; user.sharePlace = !!body.share; save();
    send(res, 200, { place: fmtPlace(p), share: user.sharePlace });
  });
  const activeTrips = user => db.trips.filter(t => t.treeId === user.treeId && t.to >= new Date().toISOString().slice(0, 10) && tm(user, t.by));
  const fmtTrip = (t, user) => ({ id: t.id, by: { id: t.by, name: ctx.userById(t.by).name }, ...fmtPlace(t.where), from: t.from, to: t.to, mine: t.by === user.id });
  route('GET', '/api/diaspora', async (req, res, { user }) => {
    const groups = new Map();
    for (const u of members(user)) {
      if (!u.sharePlace || !u.place || u.place.lat == null) continue;
      if (u.id !== user.id && ctx.isBlocked(user.id, u.id)) continue;
      const k = `${u.place.place}|${u.place.cc}|${u.place.region || ''}`;
      if (!groups.has(k)) groups.set(k, { ...fmtPlace(u.place), members: [] });
      groups.get(k).members.push({ id: u.id, name: u.name, me: u.id === user.id });
    }
    send(res, 200, { places: [...groups.values()].sort((a, b) => b.members.length - a.members.length), trips: activeTrips(user).filter(t => t.where.lat != null).sort((a, b) => a.from.localeCompare(b.from)).map(t => fmtTrip(t, user)) });
  });

  // ======================================================================
  // Trips: tell the family where you will be; relatives who live nearby are told
  // ======================================================================
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
  route('POST', '/api/trips', async (req, res, { user, body }) => {
    const p = placeFrom(body);
    if (!p) return send(res, 400, { error: 'Choose a town and its country.' });
    const from = String(body.from || ''), to = String(body.to || '');
    if (!isDate(from) || !isDate(to)) return send(res, 400, { error: 'Choose the dates of the trip.' });
    const today = new Date().toISOString().slice(0, 10), limit = new Date(Date.now() + 2 * 365 * DAY).toISOString().slice(0, 10);
    if (to < from) return send(res, 400, { error: 'The trip ends before it starts.' });
    if (to < today) return send(res, 400, { error: 'That trip is already over.' });
    if (from > limit) return send(res, 400, { error: 'Trips can be planned up to two years ahead.' });
    if (activeTrips(user).filter(t => t.by === user.id).length >= 5) return send(res, 400, { error: 'You already have 5 upcoming trips. Remove one first.' });
    const t = { id: uid(), treeId: user.treeId, by: user.id, where: p, from, to, ts: Date.now() };
    db.trips.push(t);
    let told = 0;
    if (p.lat != null && !p.approx) for (const u of members(user)) {
      if (u.id === user.id || !u.sharePlace || !u.place || u.place.lat == null || u.place.approx || ctx.isBlocked(u.id, user.id)) continue;
      if (km(u.place, p) <= NEAR_KM) { notify(u.id, 'trip', `${user.name} will be near you in ${p.place} from ${from} to ${to}.`, '/'); told++; }
    }
    save(); send(res, 200, { ...fmtTrip(t, user), told });
  });
  route('DELETE', '/api/trips/:id', async (req, res, { user, params }) => {
    const t = db.trips.find(x => x.id === params.id && x.treeId === user.treeId);
    if (!t) return send(res, 404, { error: 'Trip not found.' });
    if (t.by !== user.id) return send(res, 403, { error: 'Only the person travelling can remove a trip.' });
    db.trips = db.trips.filter(x => x !== t); save(); send(res, 200, { ok: true });
  });

  // ======================================================================
  // Emergency alert: one tap tells the whole family, and they can answer
  // ======================================================================
  const ALERTS_PER_DAY = 2, SHOW_DAYS = 7;
  const fmtAlert = (a, user) => ({ id: a.id, by: { id: a.by, name: (ctx.userById(a.by) || { name: 'Former member' }).name }, text: a.text, ts: a.ts, resolved: !!a.resolved, mine: a.by === user.id,
    replies: a.replies.map(r => ({ by: { id: r.by, name: (ctx.userById(r.by) || { name: 'Former member' }).name }, kind: r.kind, ts: r.ts })), myReply: (a.replies.find(r => r.by === user.id) || {}).kind || null });
  const alertsOf = user => db.alerts.filter(a => a.treeId === user.treeId && Date.now() - a.ts < SHOW_DAYS * DAY && ctx.userById(a.by) && !ctx.isBlocked(user.id, a.by));
  route('GET', '/api/emergency', async (req, res, { user }) => send(res, 200, alertsOf(user).sort((a, b) => b.ts - a.ts).map(a => fmtAlert(a, user))));
  route('POST', '/api/emergency', async (req, res, { user, body }) => {
    if (!user.verified) return send(res, 403, { error: 'Confirm your email before you can alert your family.' });
    const text = clean(body.text, 300);
    if (text.length < 3) return send(res, 400, { error: 'Write what is happening, so your family knows how to help.' });
    const recent = user.alertTimes = (user.alertTimes || []).filter(t => Date.now() - t < DAY);
    if (recent.length >= ALERTS_PER_DAY) return send(res, 429, { error: 'You have already sent 2 alerts today. Call your family directly.' });
    const others = members(user).filter(u => u.id !== user.id && !ctx.isBlocked(u.id, user.id));
    if (!others.length) return send(res, 400, { error: 'There is nobody else from your family on Eri-Fam yet. Invite them first.' });
    recent.push(Date.now());
    const a = { id: uid(), treeId: user.treeId, by: user.id, text, ts: Date.now(), replies: [] };
    db.alerts.push(a);
    for (const u of others) notify(u.id, 'emergency', `${user.name} needs the family: ${text}`, '/');
    save(); send(res, 200, { ...fmtAlert(a, user), told: others.length });
  });
  const REPLIES = ['safe', 'help', 'call'];
  route('POST', '/api/emergency/:id/reply', async (req, res, { user, body, params }) => {
    const a = alertsOf(user).find(x => x.id === params.id);
    if (!a) return send(res, 404, { error: 'Alert not found.' });
    if (a.by === user.id) return send(res, 400, { error: 'This is your own alert.' });
    if (!REPLIES.includes(body.kind)) return send(res, 400, { error: 'Choose a reply.' });
    const r = a.replies.find(x => x.by === user.id);
    if (r) { r.kind = body.kind; r.ts = Date.now(); } else a.replies.push({ by: user.id, kind: body.kind, ts: Date.now() });
    notify(a.by, 'emergency', body.kind === 'safe' ? `${user.name} is safe and thinking of you.` : body.kind === 'help' ? `${user.name} can help.` : `${user.name} will call you.`, '/');
    save(); send(res, 200, fmtAlert(a, user));
  });
  route('POST', '/api/emergency/:id/resolve', async (req, res, { user, params }) => {
    const a = db.alerts.find(x => x.id === params.id && x.treeId === user.treeId);
    if (!a) return send(res, 404, { error: 'Alert not found.' });
    if (a.by !== user.id) return send(res, 403, { error: 'Only the person who sent the alert can close it.' });
    a.resolved = true; a.resolvedTs = Date.now();
    for (const u of members(user)) if (u.id !== user.id) notify(u.id, 'emergency', `${user.name} says everything is all right now. Thank you.`, '/');
    save(); send(res, 200, fmtAlert(a, user));
  });

  // ======================================================================
  // Announcing a passing: funeral details, a link to follow it from abroad, and a place for tributes
  // ======================================================================
  const httpsUrl = s => { try { const u = new URL(String(s || '').trim()); return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null; } catch { return null; } };
  const visibleAnn = (user, a) => a.treeId === user.treeId && db.people.some(p => p.id === a.personId && p.treeId === user.treeId);
  const fmtAnn = (a, user) => { const p = db.people.find(x => x.id === a.personId);
    return { personId: a.personId, name: p.name, photo: ctx.publicPerson(p).photo, birthYear: p.birthYear || null, deathYear: p.deathYear || null, funeral: a.funeral, note: a.note, streamUrl: a.streamUrl || '', by: { id: a.by, name: (ctx.userById(a.by) || { name: 'Former member' }).name }, ts: a.ts, mine: a.by === user.id }; };
  route('GET', '/api/announcements', async (req, res, { user }) => send(res, 200, db.announcements.filter(a => visibleAnn(user, a) && Date.now() - a.ts < 60 * DAY).sort((a, b) => b.ts - a.ts).map(a => fmtAnn(a, user))));
  route('GET', '/api/people/:id/announcement', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    const a = db.announcements.find(x => x.personId === p.id && visibleAnn(user, x));
    send(res, 200, a ? fmtAnn(a, user) : null);
  });
  route('PUT', '/api/people/:id/announcement', async (req, res, { user, body, params }) => {
    const p = findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    if (p.claimedBy) return send(res, 400, { error: `${p.name} has an account, so this cannot be announced here.` });
    const year = Math.round(Number(body.diedYear));
    if (!p.deathYear && !(year >= 1900 && year <= new Date().getFullYear())) return send(res, 400, { error: 'Enter the year they passed away.' });
    const date = String(body.date || ''), time = clean(body.time, 20), where = clean(body.where, 200);
    if (date && !isDate(date)) return send(res, 400, { error: 'Check the date of the funeral.' });
    let stream = '';
    if (body.streamUrl) { stream = httpsUrl(body.streamUrl); if (!stream) return send(res, 400, { error: 'The live stream link must start with https://.' }); }
    let a = db.announcements.find(x => x.personId === p.id);
    const fresh = !a || !visibleAnn(user, a);
    if (fresh) { if (a) db.announcements = db.announcements.filter(x => x !== a); a = { id: uid(), treeId: user.treeId, personId: p.id, by: user.id, ts: Date.now() }; db.announcements.push(a); }
    if (!p.deathYear) p.deathYear = year;
    a.funeral = { date, time, where }; a.note = clean(body.note, 600); a.streamUrl = stream;
    if (fresh) for (const u of members(user)) if (u.id !== user.id && !ctx.isBlocked(u.id, user.id)) notify(u.id, 'announcement', `${user.name} shared sad news: ${p.name} has passed away. Funeral details are on Eri-Fam.`, `/?memorial=${p.id}`);
    save(); send(res, 200, fmtAnn(a, user));
  });
  route('DELETE', '/api/people/:id/announcement', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    const a = db.announcements.find(x => x.personId === p.id && visibleAnn(user, x));
    if (!a) return send(res, 404, { error: 'Nothing to remove.' });
    if (a.by !== user.id) return send(res, 403, { error: 'Only the person who posted this announcement can remove it.' });
    db.announcements = db.announcements.filter(x => x !== a); save(); send(res, 200, { ok: true });
  });

  // when an account is deleted: its trips and alerts go; announcements stay with the family
  ctx.deleteHooks.push(gone => {
    db.trips = db.trips.filter(t => t.by !== gone.id);
    db.alerts = db.alerts.filter(a => a.by !== gone.id);
    for (const a of db.alerts) a.replies = a.replies.filter(r => r.by !== gone.id);
    if (!db.users.some(u => u.treeId === gone.treeId && u.id !== gone.id)) for (const k of ['trips', 'alerts', 'announcements']) db[k] = db[k].filter(x => x.treeId !== gone.treeId);
  });
};
