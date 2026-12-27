// Chat extras: emoji reactions on messages, photo access, and search across your own conversations.
'use strict';
module.exports = function register(ctx) {
  const { route, send, db, save, clean, userById, isBlocked, canChat, nameSim, textSim } = ctx;
  const EMOJI = ['👍', '❤️', '🙏', '😂', '😢'];
  const chatGroupOf = (user, id) => { const g = db.groups.find(x => x.id === id); return g && g.members.includes(user.id) ? g : null; };

  // A chat photo can be seen only by the people in that conversation.
  const baseAllowed = ctx.mediaAllowed;
  ctx.mediaAllowed = (user, file) => {
    const dm = db.messages.find(m => m.photo === file);
    if (dm) return (dm.from === user.id || dm.to === user.id) && canChat(user, dm.from === user.id ? dm.to : dm.from);
    const gm = db.groupMessages.find(m => m.photo === file);
    if (gm) { const g = chatGroupOf(user, gm.groupId); return !!g && !isBlocked(user.id, gm.authorId); }
    return baseAllowed ? baseAllowed(user, file) : false;
  };

  // React to a message (tap the same emoji again to take it back).
  route('POST', '/api/chat/react', async (req, res, { user, body }) => {
    const emoji = String(body.emoji || ''), id = String(body.id || '');
    if (!EMOJI.includes(emoji)) return send(res, 400, { error: 'Choose one of the reactions.' });
    let m;
    if (body.kind === 'group') {
      m = db.groupMessages.find(x => x.id === id);
      const g = m && chatGroupOf(user, m.groupId);
      if (!g || isBlocked(user.id, m.authorId)) return send(res, 404, { error: 'Not found.' });
    } else {
      m = db.messages.find(x => x.id === id);
      if (!m || !(m.from === user.id || m.to === user.id) || !canChat(user, m.from === user.id ? m.to : m.from)) return send(res, 404, { error: 'Not found.' });
    }
    m.reacts = m.reacts || {};
    if (m.reacts[user.id] === emoji) delete m.reacts[user.id]; else m.reacts[user.id] = emoji;
    save(); send(res, 200, ctx.reactSummary(m, user.id));
  });

  // Search the text of your own conversations (direct chats and the groups you are in).
  route('GET', '/api/chat/search', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 60).toLowerCase();
    if (q.length < 2) return send(res, 200, []);
    const snippet = t => { const i = t.toLowerCase().indexOf(q); const a = Math.max(0, i - 30); return (a ? '…' : '') + t.slice(a, a + 90) + (a + 90 < t.length ? '…' : ''); };
    const out = [];
    for (const m of db.messages) {
      if (!m.text || !(m.from === user.id || m.to === user.id) || !m.text.toLowerCase().includes(q)) continue;
      const other = userById(m.from === user.id ? m.to : m.from);
      if (!other || !canChat(user, other.id)) continue;
      out.push({ kind: 'dm', userId: other.id, name: other.name, text: snippet(m.text), ts: m.ts });
    }
    for (const m of db.groupMessages) {
      if (!m.text || !m.text.toLowerCase().includes(q)) continue;
      const g = chatGroupOf(user, m.groupId); if (!g || isBlocked(user.id, m.authorId)) continue;
      out.push({ kind: 'group', groupId: g.id, name: g.name, text: snippet(m.text), ts: m.ts });
    }
    out.sort((a, b) => b.ts - a.ts); send(res, 200, out.slice(0, 30));
  });
};
