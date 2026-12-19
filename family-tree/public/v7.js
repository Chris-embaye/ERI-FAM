'use strict';
// Polls (composer + post card) and group chat.

// ---------- polls: building one in the composer ----------
function pollBuilder() {
  const MAX = 6;
  let on = false;
  const inputs = [];
  const list = h('div', { class: 'poll-opts' });
  const multi = h('input', { type: 'checkbox', id: 'poll-multi-' + Math.random().toString(36).slice(2, 7) });
  const dur = h('select', { 'aria-label': 'How long the poll stays open' },
    h('option', { value: '' }, 'No end date'), h('option', { value: '24' }, '1 day'), h('option', { value: '72' }, '3 days'), h('option', { value: '168' }, '7 days'));
  const addBtn = h('button', { type: 'button', class: 'ghost-btn', onclick: () => { addOption(); } }, ic('plus'), h('span', {}, 'Add option'));
  const el = h('div', { class: 'poll-builder hidden' },
    h('div', { class: 'with-ic muted' }, ic('poll'), h('span', {}, 'Poll: what you type above is the question.')),
    list, h('div', { class: 'poll-meta' }, addBtn,
      h('label', { class: 'check-row', for: multi.id }, multi, h('span', {}, 'Allow several answers')), dur));
  const paint = () => { addBtn.classList.toggle('hidden', inputs.length >= MAX); };
  function addOption(text = '') {
    const i = h('input', { maxlength: 100, placeholder: 'Option ' + (inputs.length + 1), 'aria-label': 'Poll option ' + (inputs.length + 1), value: text });
    inputs.push(i);
    const row = h('div', { class: 'poll-row' }, i, h('button', { type: 'button', class: 'ghost-btn', 'aria-label': 'Remove option', onclick: () => {
      if (inputs.length <= 2) { i.value = ''; return; }
      inputs.splice(inputs.indexOf(i), 1); row.remove(); inputs.forEach((x, n) => { x.placeholder = 'Option ' + (n + 1); }); paint();
    } }, ic('x')));
    list.append(row); paint();
  }
  const reset = () => { list.replaceChildren(); inputs.length = 0; multi.checked = false; dur.value = ''; addOption(); addOption(); };
  reset();
  return {
    el, get active() { return on; },
    toggle() { on = !on; el.classList.toggle('hidden', !on); if (on) inputs[0].focus(); return on; },
    value() { return on ? { options: inputs.map(i => i.value.trim()).filter(Boolean), multi: multi.checked, hours: dur.value ? Number(dur.value) : null } : null; },
    clear() { on = false; el.classList.add('hidden'); reset(); },
  };
}

// ---------- polls: showing one on a post ----------
function pollTimeLeft(closesAt) {
  const ms = closesAt - Date.now();
  if (ms <= 0) return null;
  const hrs = ms / 36e5;
  if (hrs < 1) return t('Less than an hour left');
  if (hrs < 48) { const n = Math.ceil(hrs); return t('{0} hours left').replace('{0}', n); }
  return t('{0} days left').replace('{0}', Math.ceil(hrs / 24));
}
function renderPoll(p) {
  const box = h('div', { class: 'poll', role: 'group', 'aria-label': 'Poll' });
  const paint = () => {
    const po = p.poll, total = po.total || 0, multiple = po.multi;
    const rows = po.options.map(o => {
      const pct = total ? Math.round(o.count / total * 100) : 0;
      return h('button', { type: 'button', class: 'poll-opt' + (o.mine ? ' mine' : ''), role: multiple ? 'checkbox' : 'radio', 'aria-checked': String(!!o.mine), disabled: po.closed ? 'disabled' : null,
        onclick: () => vote(o) },
        h('span', { class: 'poll-bar', style: `width:${pct}%` }),
        h('span', { class: 'poll-mark' }, o.mine ? ic('check') : null),
        h('span', { class: 'poll-text', dir: 'auto' }, o.text),
        h('span', { class: 'poll-count' }, `${o.count} · ${pct}%`));
    });
    const left = po.closesAt && !po.closed ? pollTimeLeft(po.closesAt) : null;
    fill(box, ...rows, h('div', { class: 'poll-foot' },
      h('span', {}, total === 1 ? '1 vote' : t('{0} votes').replace('{0}', total)),
      po.closed ? h('span', { class: 'tag' }, 'Poll closed') : null, left ? h('span', {}, left) : null,
      multiple && !po.closed ? h('span', { class: 'muted' }, 'Pick all that apply') : null,
      h('span', { class: 'spacer' }),
      po.canSeeVoters ? h('button', { type: 'button', class: 'ghost-btn', onclick: () => showVoters(p) }, ic('eye'), h('span', {}, 'See voters')) : null,
      po.canClose ? h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (confirm('Close this poll? Nobody can vote after this.')) { const r = await act(() => api('POST', `/api/posts/${p.id}/poll/close`)); if (r) { p.poll = r.poll; paint(); } } } }, 'Close poll') : null));
  };
  async function vote(o) {
    const po = p.poll; if (po.closed) return;
    let ids;
    if (po.multi) ids = o.mine ? po.myVotes.filter(i => i !== o.id) : [...po.myVotes, o.id];
    else ids = o.mine ? [] : [o.id];
    const r = await act(() => api('POST', `/api/posts/${p.id}/vote`, { options: ids }));
    if (r) { p.poll = r.poll; paint(); }
  }
  paint();
  return box;
}
async function showVoters(p) {
  const r = await act(() => api('GET', `/api/posts/${p.id}/poll/voters`)); if (!r) return;
  openModal(h('h3', {}, 'Who voted'), ...r.options.map(o => h('div', { class: 'card', style: 'box-shadow:none' }, h('b', { dir: 'auto' }, `${o.text} (${o.voters.length})`),
    o.voters.length ? h('div', { class: 'voters' }, ...o.voters.map(u => h('div', { class: 'card item', style: 'box-shadow:none;padding:4px 0;margin:0;cursor:pointer', onclick: () => { closeModal(); openProfile(u.id); } }, avatar(u, 30), h('span', {}, u.name))))
      : h('small', { class: 'muted', style: 'display:block' }, 'No votes yet'))), h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}

// ---------- group chat ----------
let activeGroupChat = null;      // { id, refresh }
async function refreshGroupChatBadge() {
  const s = await refreshSummary();
  return s ? s.groupChat : 0;
}
let groupTabHook = null;          // set by the open group page so its Chat tab badge stays current
function onGroupMessage(d) {
  if (groupTabHook) groupTabHook(d.groupId);
  else refreshSummary();
  if (activeGroupChat && activeGroupChat.id === d.groupId && !document.hidden && activeGroupChat.visible()) { activeGroupChat.refresh(); return; }
  if (typeof deviceNotify === 'function') deviceNotify(d.name, `${d.from}: new message`);
}
function groupChat(g, { onUnreadChange } = {}) {
  const id = g.id;
  const list = h('div', { class: 'gc-list', role: 'log', 'aria-live': 'polite' });
  const more = h('button', { type: 'button', class: 'ghost-btn hidden' }, 'Load earlier messages');
  const input = h('textarea', { rows: 1, maxlength: 2000, placeholder: 'Write a message…', 'aria-label': 'Message' });
  const err = h('div', { class: 'error' });
  const mute = h('button', { type: 'button', class: 'ghost-btn' });
  let msgs = [], hasMore = false, muted = false, root;
  const paintMute = () => mute.replaceChildren(ic('bell'), h('span', {}, muted ? 'Unmute' : 'Mute'));
  const bubble = m => h('div', { class: 'gc-msg' + (m.mine ? ' mine' : ''), title: when(m.ts) },
    m.mine ? null : h('span', { class: 'gc-av', onclick: () => openProfile(m.author.id), role: 'button', tabindex: 0, 'aria-label': m.author.name }, avatar(m.author, 30)),
    h('div', { class: 'gc-body' },
      m.mine ? null : h('b', { class: 'gc-name', onclick: () => openProfile(m.author.id) }, m.author.name),
      m.audio ? voiceNote(m.audio) : null,
      m.photo ? chatPhoto(m.photo) : null,
      m.text ? h('div', { class: 'gc-text', dir: 'auto' }, ...richText(m.text, [])) : null,
      reactRow(m, 'group', () => load(true)),
      h('small', { class: 'gc-meta' }, ago(m.ts), m.canDelete ? h('button', { type: 'button', class: 'link-btn', onclick: () => del(m) }, t('delete')) : null)));
  const paintList = (stick) => {
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    fill(list, more, ...(msgs.length ? msgs.map(bubble) : [h('div', { class: 'muted', style: 'text-align:center;padding:24px 8px' }, 'No messages yet. Say hello!')]));
    more.classList.toggle('hidden', !hasMore);
    if (stick || atBottom) list.scrollTop = list.scrollHeight;
  };
  async function load(quiet) {
    try {
      const r = await api('GET', `/api/groups/${id}/messages`);
      muted = r.muted; hasMore = r.hasMore; msgs = r.messages; paintMute(); paintList(!quiet);
      if (onUnreadChange) onUnreadChange();
    } catch (e) { if (!quiet) err.textContent = e.message; }
  }
  more.onclick = async () => {
    if (!msgs.length) return;
    const r = await act(() => api('GET', `/api/groups/${id}/messages?before=${msgs[0].ts}`), err); if (!r) return;
    const prev = list.scrollHeight; msgs = [...r.messages, ...msgs]; hasMore = r.hasMore; paintList(false); list.scrollTop = list.scrollHeight - prev;
  };
  async function send(e) {
    e.preventDefault();
    const text = input.value.trim(); if (!text) return;
    input.value = '';
    const r = await act(() => api('POST', `/api/groups/${id}/messages`, { text }), err);
    if (r) { err.textContent = ''; msgs.push(r); paintList(true); } else input.value = text;
  }
  async function del(m) {
    if (!confirm('Delete this message?')) return;
    if (await act(() => api('DELETE', `/api/groups/${id}/messages/${m.id}`), err)) { msgs = msgs.filter(x => x.id !== m.id); paintList(false); }
  }
  mute.onclick = async () => { const r = await act(() => api('POST', `/api/groups/${id}/chat/mute`, { on: !muted })); if (r) { muted = r.muted; paintMute(); if (onUnreadChange) onUnreadChange(); } };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e); } };
  const sendVoice = () => startVoice(async v => { const r = await act(() => api('POST', `/api/groups/${id}/messages`, { audio: v.file, audioDur: v.dur }), err); if (r) { err.textContent = ''; msgs.push(r); paintList(true); } });
  const sendPhoto = () => pickChatPhoto(async photo => { const r = await act(() => api('POST', `/api/groups/${id}/messages`, { photo }), err); if (r) { err.textContent = ''; msgs.push(r); paintList(true); } });
  const form = h('form', { class: 'gc-form', onsubmit: send }, emojiButton(() => input), input, h('button', { class: 'ghost-btn', type: 'button', 'aria-label': 'Send a photo', onclick: sendPhoto }, ic('image')), window.startVoice ? h('button', { class: 'ghost-btn', type: 'button', 'aria-label': 'Voice message', onclick: sendVoice }, ic('mic')) : null, h('button', { class: 'primary', type: 'submit', 'aria-label': 'Send' }, ic('send')));
  root = h('div', { class: 'card gc' }, h('div', { class: 'gc-head' }, h('div', { class: 'grow' }, h('b', {}, 'Group chat'), h('small', { class: 'muted', style: 'display:block' }, 'Everyone in the group can read this.')), mute), list, err, form);
  const api_ = { id, refresh: () => load(true), visible: () => root.isConnected && !root.closest('.hidden'), el: root, load, stop() { if (activeGroupChat === api_) activeGroupChat = null; } };
  activeGroupChat = api_;
  paintMute(); load(false);
  return api_;
}
