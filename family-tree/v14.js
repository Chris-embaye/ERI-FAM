'use strict';
// Trust and invites: the verified-relative badge (two relatives vouch for you) and short invite codes.
module.exports = function (ctx) {
  const { route, send, db, save, notify } = ctx;
  const userById = id => db.users.find(u => u.id === id);
  const DAY = 864e5, NEEDED = 2;

  // ---------------------------------------------------------------- verified relatives
  // A vouch counts while the voucher still has an account in the same family tree, is not suspended and has confirmed their email.
  // The person who invited you counts as one vouch automatically: they know who they invited.
  const vouchers = u => {
    const seen = new Set();
    for (const v of (u && u.vouches) || []) {
      const w = userById(v.by);
      if (w && w.id !== u.id && w.treeId === u.treeId && !w.suspended && w.verified !== false) seen.add(w.id);
    }
    return [...seen];
  };
  ctx.relVerified = u => !!u && vouchers(u).length >= NEEDED;
  ctx.vouchInfo = (viewer, target) => {
    const list = vouchers(target), family = viewer.treeId === target.treeId, self = viewer.id === target.id;
    return { count: list.length, needed: NEEDED, verified: list.length >= NEEDED, mine: list.includes(viewer.id),
      canVouch: family && !self && viewer.verified !== false, vouchers: family ? list.map(id => { const w = userById(id); return w ? { id: w.id, name: w.name } : null; }).filter(Boolean) : [] };
  };
  const target = (res, user, id) => {
    const t = userById(id);
    if (!t || t.id === user.id || t.treeId !== user.treeId) { send(res, 404, { error: 'Not found.' }); return null; }
    return t;
  };

  route('POST', '/api/users/:id/vouch', async (req, res, { user, params }) => {
    if (user.verified === false) return send(res, 403, { error: 'Confirm your email first. Then you can vouch for relatives.' });
    const t = target(res, user, params.id); if (!t) return;
    const now = Date.now();
    user.vouchTimes = (user.vouchTimes || []).filter(x => now - x < DAY);
    t.vouches = t.vouches || [];
    if (t.vouches.some(v => v.by === user.id)) return send(res, 200, ctx.vouchInfo(user, t));
    if (user.vouchTimes.length >= 20) return send(res, 429, { error: 'You can vouch for up to 20 people a day. Try again tomorrow.' });
    const before = ctx.relVerified(t);
    t.vouches.push({ by: user.id, ts: now, via: 'vouch' }); user.vouchTimes.push(now);
    notify(t.id, 'vouch', `${user.name} confirmed that you are family.`);
    if (!before && ctx.relVerified(t)) notify(t.id, 'vouch', 'You are now a verified relative. Your family can see a badge next to your name.');
    save(); send(res, 200, ctx.vouchInfo(user, t));
  });
  route('DELETE', '/api/users/:id/vouch', async (req, res, { user, params }) => {
    const t = target(res, user, params.id); if (!t) return;
    t.vouches = (t.vouches || []).filter(v => v.by !== user.id);
    save(); send(res, 200, ctx.vouchInfo(user, t));
  });
  // For the person panel in the tree: who owns this node and how many relatives have vouched.
  route('GET', '/api/people/:id/vouch', async (req, res, { user, params }) => {
    const p = ctx.findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    const owner = p.claimedBy && userById(p.claimedBy);
    if (!owner) return send(res, 200, { account: false });
    send(res, 200, { account: true, userId: owner.id, self: owner.id === user.id, ...ctx.vouchInfo(user, owner) });
  });
  ctx.deleteHooks.push(gone => { for (const u of db.users) if (u.vouches) u.vouches = u.vouches.filter(v => v.by !== gone.id); });

  // urgent and funeral alerts ignore the family-activity switch: they are the one thing people asked not to miss
  const basePref = ctx.notifPref;
  ctx.notifPref = (userId, type) => ['emergency', 'announcement'].includes(type) ? { app: true, push: true, email: false } : basePref ? basePref(userId, type) : { app: true, push: true, email: false };

  // ---------------------------------------------------------------- invite codes
  // The code is the key, so lookups are rate limited and the same answer is given for any wrong code.
  route('GET', '/api/invite-code/:code', async (req, res, { params }) => {
    if (ctx.limited(req, 'invite-code', 12, 15 * 60e3)) return send(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
    let raw = params.code; try { raw = decodeURIComponent(raw); } catch (_) {}
    const code = ctx.normalizeCode(raw);
    const token = code.length === 8 && Object.keys(db.invites).find(k => db.invites[k].code === code);
    const inv = token && db.invites[token];
    const person = inv && db.people.find(p => p.id === inv.personId);
    if (!person || person.claimedBy) return send(res, 404, { error: 'That invite code is not valid. Check it and try again.' });
    const inviter = userById(inv.createdBy);
    send(res, 200, { token, personName: person.name, inviterName: inviter ? inviter.name : 'A relative' });
  }, false);
};
