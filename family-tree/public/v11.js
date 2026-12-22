// Chat extras: photos, emoji reactions and message search.
'use strict';
const CHAT_EMOJI = ['👍', '❤️', '🙏', '😂', '😢'];

function chatPhoto(url) {
  return h('img', { class: 'chat-photo', src: url, alt: 'Photo', loading: 'lazy', onclick: () => openLightbox([url], 0) });
}
// choose a picture from the phone, shrink it, hand it back
function pickChatPhoto(done) {
  const f = h('input', { type: 'file', accept: 'image/*' });
  f.onchange = async () => { if (!f.files[0]) return; try { const edited = await editBeforeUpload(f.files[0]); done(await shrinkImage(edited)); } catch (e) { if (e.message) toast(e.message); } };
  f.click();
}
// reaction chips under a message, plus a small + to add one
function reactRow(m, kind, repaint) {
  const counts = (m.reacts && m.reacts.counts) || {}, mine = m.reacts && m.reacts.mine;
  const send = async emoji => { const r = await act(() => api('POST', '/api/chat/react', { kind, id: m.id, emoji })); if (r) { m.reacts = r; repaint(); } };
  const chips = Object.keys(counts).map(e => h('button', { type: 'button', class: 'react-chip' + (mine === e ? ' on' : ''), 'aria-label': `${e} ${counts[e]}`, onclick: () => send(e) }, e, h('span', {}, String(counts[e]))));
  const add = h('button', { type: 'button', class: 'react-add', 'aria-label': 'React', onclick: ev => {
    const bar = h('div', { class: 'react-pop' }, ...CHAT_EMOJI.map(e => h('button', { type: 'button', onclick: () => { bar.remove(); send(e); } }, e)));
    ev.currentTarget.after(bar); setTimeout(() => document.addEventListener('click', function off() { bar.remove(); document.removeEventListener('click', off); }, { once: true }), 0);
  } }, '+');
  return h('div', { class: 'react-row' }, ...chips, add);
}

// search across your own conversations
function initChatExtras() {
  const row = $('chat-search-row'); if (!row) return;
  const input = h('input', { type: 'search', placeholder: 'Search messages', 'aria-label': 'Search messages', class: 'chat-search' });
  const out = h('div', { class: 'chat-hits' });
  let timer;
  input.oninput = () => {
    clearTimeout(timer); const q = input.value.trim();
    if (q.length < 2) { out.replaceChildren(); return; }
    timer = setTimeout(async () => {
      const hits = await api('GET', '/api/chat/search?q=' + encodeURIComponent(q)).catch(() => []);
      out.replaceChildren(...(hits.length ? hits.map(x => h('button', { type: 'button', class: 'chat-hit', onclick: async () => {
        input.value = ''; out.replaceChildren();
        if (x.kind === 'group') { showView('community'); setTimeout(() => openGroup(x.groupId), 80); } else { const u = await api('GET', '/api/users/' + x.userId).catch(() => null); openChat(u && u.user ? u.user : { id: x.userId, name: x.name }); }
      } }, h('b', {}, x.name), h('small', { dir: 'auto' }, x.text), h('small', { class: 'muted' }, ago(x.ts)))) : [h('p', { class: 'muted', style: 'padding:8px' }, 'No messages found.')]));
    }, 250);
  };
  row.replaceChildren(input, out);
  const form = $('chat-form');
  if (form && !form.querySelector('.photo-btn')) {
    const btn = h('button', { type: 'button', class: 'ghost-btn photo-btn', 'aria-label': 'Send a photo', onclick: () => activeChat && pickChatPhoto(async photo => { await act(() => api('POST', '/api/messages/' + activeChat, { photo })); loadThread(); loadChats(true); }) }, ic('image'));
    form.insertBefore(btn, form.querySelector('.send') || form.lastElementChild);
  }
}
document.addEventListener('DOMContentLoaded', () => { const t = setInterval(() => { if (typeof me !== 'undefined' && me && $('chat-search-row')) { clearInterval(t); initChatExtras(); } }, 300); });
