// Eri-Fam — birthdays, family events (RSVP), "on this day", memorial pages, photo albums,
// and live updates (Server-Sent Events).
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, uid, clean, findPerson, treePeople, notify, publicPerson, publicUser, userById, fmtMemory, settingsOf, canSeePost } = ctx;
  if (!db.events) db.events = [];

  // ======================================================================
  // Live updates (SSE): the browser keeps one connection open and we nudge it
  // when a message or notification arrives, so chat feels instant.
  // ======================================================================
  const streams = new Map(); // userId -> Set<res>
  ctx.push = (userId, event) => {
    const set = streams.get(userId);
    if (!set) return;
    const line = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of set) res.write(line);
  };
  route('GET', '/api/stream', async (req, res, { user }) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 4000\n\n');
    if (!streams.has(user.id)) streams.set(user.id, new Set());
    const set = streams.get(user.id);
    if (set.size >= 5) { const old = set.values().next().value; old.end(); set.delete(old); } // cap tabs per user
    set.add(res);
    const beat = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(beat); set.delete(res); if (!set.size) streams.delete(user.id); });
  }, true, true);
  ctx.hasStream = userId => streams.has(userId);
  ctx.closeStreams = () => { for (const set of streams.values()) for (const r of set) r.end(); streams.clear(); };

  // ======================================================================
  // Birthdays
  // ======================================================================
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function nextBirthday(month, day, today) {
    for (let y = today.getFullYear(); y <= today.getFullYear() + 1; y++) {
      const d = (month === 2 && day === 29 && !isLeap(y)) ? new Date(y, 2, 1) : new Date(y, month - 1, day);
      if (d >= today) return d;
    }
    return null;
  }
  route('GET', '/api/birthdays', async (req, res, { user, query }) => {
    const days = Math.min(60, Math.max(1, Number(query.get('days')) || 14));
    const today = startOfDay(new Date());
    const out = [];
    for (const p of treePeople(user.treeId)) {
      if (!p.birthMonth || !p.birthDay || p.deathYear) continue;
      const owner = p.claimedBy && userById(p.claimedBy);
      if (owner && owner.id !== user.id && settingsOf(owner).hideBirthday) continue;
      const d = nextBirthday(p.birthMonth, p.birthDay, today);
      if (!d) continue;
      const inDays = Math.round((d - today) / 864e5);
      if (inDays > days) continue;
      out.push({ id: p.id, name: p.name, inDays, month: p.birthMonth, day: p.birthDay, turning: p.birthYear ? d.getFullYear() - p.birthYear : null, userId: owner ? owner.id : null });
    }
    send(res, 200, out.sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name)));
  });

  // ======================================================================
  // "On this day": posts and memories from earlier years
  // ======================================================================
  route('GET', '/api/on-this-day', async (req, res, { user }) => {
    const now = new Date();
    const same = ts => { const d = new Date(ts); return d.getMonth() === now.getMonth() && d.getDate() === now.getDate() && d.getFullYear() < now.getFullYear(); };
    const items = [];
    for (const p of db.posts) if (same(p.ts) && canSeePost(user, p)) {
      const a = userById(p.authorId);
      items.push({ kind: 'post', text: p.text, photo: p.photo ? '/api/photos/' + p.photo : null, yearsAgo: now.getFullYear() - new Date(p.ts).getFullYear(), who: a ? a.name : '' });
    }
    for (const m of db.memories) if (m.treeId === user.treeId && same(m.ts)) {
      const person = db.people.find(x => x.id === m.personId);
      items.push({ kind: 'memory', text: m.text, photo: m.photo ? '/api/photos/' + m.photo : null, yearsAgo: now.getFullYear() - new Date(m.ts).getFullYear(), who: person ? person.name : '' });
    }
    send(res, 200, items.sort((a, b) => a.yearsAgo - b.yearsAgo).slice(0, 5));
  });

  // ======================================================================
  // Family events with RSVPs
  // ======================================================================
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtEvent = (e, viewer) => {
    const names = st => Object.entries(e.rsvps).filter(([, v]) => v === st).map(([id]) => (userById(id) || {}).name).filter(Boolean);
    return { id: e.id, title: e.title, description: e.description, date: e.date, time: e.time, place: e.place,
      author: publicUser(userById(e.authorId) || { id: '', name: 'Former member' }), mine: e.authorId === viewer.id,
      going: names('yes'), maybe: names('maybe'), rsvp: e.rsvps[viewer.id] || null, past: e.date < todayStr() };
  };
  route('GET', '/api/events', async (req, res, { user }) => {
    const cutoff = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const list = db.events.filter(e => e.treeId === user.treeId && e.date >= cutoff).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    send(res, 200, list.map(e => fmtEvent(e, user)));
  });
  route('POST', '/api/events', async (req, res, { user, body }) => {
    const title = clean(body.title, 120);
    if (!title) return send(res, 400, { error: 'Give the event a title.' });
    if (!validDate(String(body.date || ''))) return send(res, 400, { error: 'Choose a valid date.' });
    if (body.time && !/^\d{2}:\d{2}$/.test(body.time)) return send(res, 400, { error: 'Time must look like 14:30.' });
    if (db.events.filter(e => e.authorId === user.id && Date.now() - e.ts < 864e5).length >= 20) return send(res, 429, { error: 'Too many events today.' });
    const e = { id: uid(), treeId: user.treeId, authorId: user.id, title, description: clean(body.description, 1000), date: body.date,
      time: body.time || '', place: clean(body.place, 150), ts: Date.now(), rsvps: { [user.id]: 'yes' } };
    db.events.push(e); save();
    for (const u of db.users) if (u.treeId === user.treeId && u.id !== user.id) notify(u.id, 'event', `${user.name} invited the family to “${title}” on ${e.date}.`, 'events');
    send(res, 200, fmtEvent(e, user));
  });
  route('POST', '/api/events/:id/rsvp', async (req, res, { user, params, body }) => {
    const e = db.events.find(x => x.id === params.id && x.treeId === user.treeId);
    if (!e) return send(res, 404, { error: 'Event not found.' });
    if (['yes', 'maybe', 'no'].includes(body.status)) e.rsvps[user.id] = body.status; else delete e.rsvps[user.id];
    save(); send(res, 200, fmtEvent(e, user));
  });
  route('DELETE', '/api/events/:id', async (req, res, { user, params }) => {
    const e = db.events.find(x => x.id === params.id && x.treeId === user.treeId && x.authorId === user.id);
    if (!e) return send(res, 404, { error: 'Event not found.' });
    db.events = db.events.filter(x => x !== e); save();
    send(res, 200, { ok: true });
  });
  ctx.deleteHooks.push(user => {
    db.events = db.events.filter(e => e.authorId !== user.id);
    db.events.forEach(e => { delete e.rsvps[user.id]; });
  });

  // ======================================================================
  // Memorial pages & photo albums
  // ======================================================================
  route('GET', '/api/people/:id/memorial', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    if (!p.deathYear) return send(res, 400, { error: 'Memorial pages are for relatives who have passed away.' });
    const memories = db.memories.filter(m => m.personId === p.id).sort((a, b) => b.ts - a.ts).map(fmtMemory);
    send(res, 200, { person: publicPerson(p), candles: (p.candles || []).length, candled: (p.candles || []).includes(user.id), memories });
  });
  route('POST', '/api/people/:id/candle', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id);
    if (!p) return send(res, 404, { error: 'Not found.' });
    if (!p.deathYear) return send(res, 400, { error: 'Candles can be lit for relatives who have passed away.' });
    p.candles = p.candles || [];
    const i = p.candles.indexOf(user.id);
    if (i >= 0) p.candles.splice(i, 1); else p.candles.push(user.id);
    save(); send(res, 200, { candles: p.candles.length, candled: i < 0 });
  });
  route('GET', '/api/people/:id/photos', async (req, res, { user, params }) => {
    if (!findPerson(user, params.id)) return send(res, 404, { error: 'Not found.' });
    send(res, 200, db.memories.filter(m => m.personId === params.id && m.photo).sort((a, b) => b.ts - a.ts)
      .map(m => ({ id: m.id, url: '/api/photos/' + m.photo, caption: m.text, author: (userById(m.authorId) || {}).name || 'Former member', ts: m.ts })));
  });
};
