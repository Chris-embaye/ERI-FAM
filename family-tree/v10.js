// v10: link previews for shared links, an invite tracker, and a counts-only usage dashboard for the administrator.
'use strict';

module.exports = function register(ctx) {
  const { route, send, db, save, userById } = ctx;
  const DAY = 864e5;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ======================================================================
  // Link previews: WhatsApp, iMessage and others read the <meta> tags of a link before showing it
  // ======================================================================
  const baseUrl = req => {
    if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/+$/, '');
    const proto = process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']).split(',')[0].trim() : 'http';
    const host = String(req.headers.host || 'localhost').replace(/[^a-zA-Z0-9.:\-]/g, '');
    return `${proto}://${host}`;
  };
  // what each kind of link may say about itself. Nothing here is more than /api/invite-info already tells anyone who holds the link.
  function previewFor(pathname) {
    let m = /^\/join\/([a-f0-9]{24})$/.exec(pathname);
    if (m) {
      const inv = db.invites[m[1]], person = inv && db.people.find(p => p.id === inv.personId);
      if (!person || person.claimedBy) return { title: 'This invitation is no longer valid', description: 'Ask your relative to send a new link.' };
      const inviter = userById(inv.createdBy);
      return { title: `${inviter ? inviter.name : 'A relative'} invited you to the family tree`, description: `${person.name}, your place is already waiting. Join Eri-Fam to see your relatives, photos and stories.` };
    }
    if (pathname === '/') return { title: 'Eri-Fam: your family, together', description: 'Build your family tree, find relatives and childhood friends, and share stories and photos. Free, private and in English, Tigrinya and Arabic.' };
    if (/^\/s\/[a-f0-9]{32}$/.test(pathname)) return { title: 'A family tree shared with you', description: 'Open the link to look through the tree. No account needed.' };
    return null;
  }
  ctx.pageMeta = (pathname, req) => {
    const p = previewFor(pathname);
    if (!p) return '';
    const base = baseUrl(req), img = base + '/icons/icon-512.png';
    return `<meta name="description" content="${esc(p.description)}">\n<meta property="og:site_name" content="Eri-Fam">\n<meta property="og:type" content="website">\n<meta property="og:title" content="${esc(p.title)}">\n`
      + `<meta property="og:description" content="${esc(p.description)}">\n<meta property="og:image" content="${esc(img)}">\n<meta property="og:image:width" content="512">\n<meta property="og:image:height" content="512">\n`
      + `<meta property="og:url" content="${esc(base + pathname)}">\n<meta name="twitter:card" content="summary">\n<meta name="twitter:title" content="${esc(p.title)}">\n<meta name="twitter:description" content="${esc(p.description)}">\n`;
  };

  // ======================================================================
  // Invite tracker: who has joined, who has a link waiting, who was never invited
  // ======================================================================
  route('GET', '/api/invites/status', async (req, res, { user }) => {
    const people = ctx.treePeople(user.treeId).filter(p => !p.deathYear && p.status !== 'unknown' && p.id !== user.personId);
    const waitingTokens = new Map(Object.entries(db.invites).filter(([, inv]) => people.some(p => p.id === inv.personId)).map(([t, inv]) => [inv.personId, inv]));
    const now = Date.now(), joined = [], waiting = [], none = [];
    for (const p of people) {
      if (p.claimedBy) { const u = userById(p.claimedBy); joined.push({ id: p.id, name: p.name, userId: u ? u.id : null }); }
      else if (waitingTokens.has(p.id)) { const inv = waitingTokens.get(p.id); waiting.push({ id: p.id, name: p.name, days: inv.ts ? Math.floor((now - inv.ts) / DAY) : null, reminded: inv.remindedAt ? Math.floor((now - inv.remindedAt) / DAY) : null }); }
      else none.push({ id: p.id, name: p.name });
    }
    send(res, 200, { joined, waiting, none });
  });
  route('POST', '/api/people/:id/invite-reminded', async (req, res, { user, params }) => {
    const p = ctx.findPerson(user, params.id), tok = p && Object.keys(db.invites).find(k => db.invites[k].personId === p.id);
    if (!tok) return send(res, 404, { error: 'Not found.' });
    db.invites[tok].remindedAt = Date.now(); save(); send(res, 200, { ok: true });
  });

  // ======================================================================
  // Usage: a few counts for the administrator. Never any names, messages or content.
  // ======================================================================
  const dayKey = ts => new Date(ts).toISOString().slice(0, 10);
  ctx.touchUser = user => {
    const today = dayKey(Date.now());
    const days = user.activeDays || (user.activeDays = []);
    if (days[days.length - 1] === today) return;
    days.push(today); if (days.length > 120) days.splice(0, days.length - 120);
    save();
  };
  const activeSince = (u, key) => (u.activeDays || []).some(d => d >= key);
  const activeBetween = (u, a, b) => (u.activeDays || []).some(d => d >= a && d < b);
  route('GET', '/api/admin/metrics', async (req, res, { user }) => {
    if (!(ctx.isAdmin && ctx.isAdmin(user))) return send(res, 403, { error: 'Not allowed.' });
    const now = Date.now(), key = n => dayKey(now - n * DAY), users = db.users;
    const byTree = new Map(); for (const u of users) { if (!byTree.has(u.treeId)) byTree.set(u.treeId, []); byTree.get(u.treeId).push(u); }
    const familiesWith2 = [...byTree.values()].filter(a => a.length >= 2);
    const activeFamilies = (from, to) => [...byTree.values()].filter(a => a.filter(u => activeBetween(u, from, to)).length >= 2).length;
    const weeks = []; for (let i = 7; i >= 0; i--) { const from = now - (i + 1) * 7 * DAY, to = now - i * 7 * DAY; weeks.push({ weekStart: dayKey(from), signups: users.filter(u => (u.createdAt || 0) >= from && (u.createdAt || 0) < to).length }); }
    const returned = n => { const old = users.filter(u => u.createdAt && now - u.createdAt >= n * DAY); if (!old.length) return null; return Math.round(100 * old.filter(u => (u.activeDays || []).some(d => d >= dayKey(u.createdAt + n * DAY))).length / old.length); };
    const since7 = now - 7 * DAY;
    send(res, 200, {
      users: users.length, verified: users.filter(u => u.verified !== false).length, families: byTree.size, familiesWithTwoOrMore: familiesWith2.length,
      active: { today: users.filter(u => activeSince(u, key(0))).length, week: users.filter(u => activeSince(u, key(6))).length, month: users.filter(u => activeSince(u, key(29))).length },
      familiesActiveThisWeek: activeFamilies(key(6), '9999'), familiesActiveLastWeek: activeFamilies(key(13), key(6)),
      returnedAfter7Days: returned(7), returnedAfter30Days: returned(30),
      invitesWaiting: Object.keys(db.invites).length,
      lastWeek: { posts: db.posts.filter(p => p.ts >= since7).length, messages: db.messages.filter(m => m.ts >= since7).length + (db.groupMessages || []).filter(m => m.ts >= since7).length,
        stories: db.stories.filter(s => s.ts >= since7).length, groups: db.groups.filter(g => g.ts >= since7).length },
      signupsByWeek: weeks,
      note: 'Counts only. "Active" means the person opened the app that day. Activity is tracked from the day this feature was deployed.',
    });
  });
  // A new report reaches the administrator right away (in the app, and by email at most once every 30 minutes),
  // so reports are not sitting unseen until someone remembers to open the Moderation page.
  let lastAdminMail = 0;
  ctx.alertAdmin = text => {
    const addr = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const admin = addr && db.users.find(u => u.email === addr);
    if (!admin) return;
    ctx.notify(admin.id, 'moderation', text, 'admin');
    if (ctx.mail && Date.now() - lastAdminMail > 30 * 60e3) {
      lastAdminMail = Date.now();
      ctx.mail(admin.email, 'Eri-Fam: a report needs review', `${text}\n\nOpen Eri-Fam → Moderation to review it.`).catch(() => {});
    }
  };
  ctx.deleteHooks.push(() => {});
};
