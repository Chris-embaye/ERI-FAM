'use strict';
// Phases 2–5 UI: views, discovery, requests, chat, memories, merging, privacy.
// Relies on globals from app.js: $, api, me, people, selectedId, select, loadPeople, draw, fit, boot.

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const k in props) {
    if (k === 'class') n.className = props[k];
    else if (k.startsWith('on')) n[k] = props[k];
    else n.setAttribute(k, props[k]);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return n;
};
const years = (a, b) => (a || b) ? `${a || '?'}–${b || 'now'}` : '';
const when = ts => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const act = async (fn, errBox) => { try { return await fn(); } catch (e) { if (errBox) errBox.textContent = e.message; else alert(e.message); } };

let curView = 'tree', activeChat = null, pollTimer = null;

function initExtras() {
  if (initExtras.done) { refreshSummary(); return; }
  initExtras.done = true;
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => showView(b.dataset.view));
  $('modal-close').onclick = closeModal;
  $('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
  $('dup-review').onclick = openDuplicates;
  $('mem-form').onsubmit = submitMemory;
  $('disc-form').onsubmit = e => { e.preventDefault(); runSearch(); };
  $('chat-form').onsubmit = sendChat;
  $('set-form').onsubmit = saveSettings;
  $('hist-form').onsubmit = addHistory;
  $('del-account').onclick = deleteAccount;
  refreshSummary();
  pollTimer = setInterval(poll, 8000);
}

function showView(v) {
  curView = v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  for (const name of ['tree', 'discover', 'messages', 'alerts', 'me']) $('view-' + name).classList.toggle('hidden', name !== v);
  $('fit').classList.toggle('hidden', v !== 'tree');
  if (v === 'tree') { loadPeople().then(() => { renderPanel(); fit(); }); }
  if (v === 'discover') loadDiscover();
  if (v === 'messages') loadChats();
  if (v === 'alerts') loadAlerts();
  if (v === 'me') loadMe();
}

// ---------- polling & badges ----------
async function refreshSummary() {
  try {
    const s = await api('GET', '/api/summary');
    const set = (id, n) => { const b = $(id); b.textContent = n; b.classList.toggle('hidden', !n); };
    set('b-messages', s.messages); set('b-alerts', s.requests + s.notifications);
    $('dup-bar').classList.toggle('hidden', !s.duplicates || curView !== 'tree');
    $('dup-text').textContent = `⚠ ${s.duplicates} possible duplicate${s.duplicates === 1 ? '' : 's'} in your tree`;
    return s;
  } catch (e) { if (e.status === 401) location.reload(); }
}
async function poll() {
  const s = await refreshSummary();
  if (!s) return;
  if (curView === 'messages') { await loadChats(true); if (activeChat) await loadThread(true); }
}

// ---------- modal ----------
function openModal(...nodes) { $('modal-body').replaceChildren(...nodes); $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); }

// ---------- duplicates / merge ----------
function personCard(p) {
  return h('div', {}, h('b', {}, p.name), h('br'), [p.birthYear && 'b. ' + p.birthYear, p.birthPlace, p.claimed && 'has an account'].filter(Boolean).join(' · ') || 'no details');
}
async function openDuplicates() {
  const dups = await api('GET', '/api/duplicates');
  if (!dups.length) { closeModal(); refreshSummary(); return; }
  const body = [h('h3', {}, 'Possible duplicates'), h('p', { class: 'muted' }, 'Merging combines two entries into one person and keeps all their relationships and memories.')];
  for (const d of dups) {
    const done = async fn => { await act(fn); await loadPeople(); renderPanel(); openDuplicates(); refreshSummary(); };
    body.push(h('div', { class: 'card', style: 'margin-bottom:10px' },
      h('div', { class: 'cmp' }, personCard(d.a), personCard(d.b)),
      h('div', { class: 'acts' },
        h('button', { onclick: () => done(() => api('POST', '/api/people/merge', { keepId: d.a.id, removeId: d.b.id })) }, `Merge into “${d.a.name}”`),
        h('button', { onclick: () => done(() => api('POST', '/api/people/merge', { keepId: d.b.id, removeId: d.a.id })) }, `Merge into “${d.b.name}”`),
        h('button', { class: 'ghost', onclick: () => done(() => api('POST', '/api/duplicates/dismiss', { aId: d.a.id, bId: d.b.id })) }, 'Not the same'))));
  }
  openModal(...body);
}

// ---------- memories ----------
async function renderMemories(p, adding) {
  $('mem-box').classList.toggle('hidden', !!adding);
  if (adding) return;
  const id = p.id;
  const list = await api('GET', `/api/people/${id}/memories`).catch(() => []);
  if (selectedId !== id) return;
  $('mem-error').textContent = '';
  $('mem-list').replaceChildren(...(list.length ? list.map(m => h('div', { class: 'mem' },
    m.text, m.photo && h('img', { src: m.photo, alt: 'Memory photo', loading: 'lazy' }),
    h('small', {}, `${m.author} · ${when(m.ts)}`, m.authorId === me.id && h('button', { onclick: async () => { if (confirm('Delete this memory?')) { await act(() => api('DELETE', '/api/memories/' + m.id)); renderMemories(p); } } }, 'delete'))))
    : [h('span', { class: 'muted' }, 'No memories yet.')]));
}
function readFile(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
// shrink big photos in the browser before upload
async function shrinkImage(file) {
  const src = await readFile(file);
  if (file.size < 1.2e6) return src;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
async function submitMemory(e) {
  e.preventDefault();
  const f = $('mem-photo').files[0];
  const box = $('mem-error');
  await act(async () => {
    const photo = f ? await shrinkImage(f) : undefined;
    await api('POST', `/api/people/${selectedId}/memories`, { text: $('mem-text').value, photo });
    $('mem-text').value = ''; $('mem-photo').value = '';
    renderMemories(people.find(p => p.id === selectedId));
  }, box);
}

// ---------- discover ----------
function connectBox(user, defaultKind, st) {
  if (st && st.status === 'connected') return h('span', { class: 'tag' }, '✓ Connected');
  if (st && st.status === 'sent') return h('span', { class: 'tag' }, 'Request sent');
  if (st && st.status === 'received') return h('span', { class: 'tag' }, 'Waiting for your reply in Alerts');
  const kind = h('select', {}, ...['friend', 'classmate', 'neighbor', 'other'].map(k => h('option', { value: k, ...(k === defaultKind ? { selected: '' } : {}) }, k)));
  const btn = h('button', {}, 'Connect');
  btn.onclick = async () => {
    btn.disabled = true;
    const ok = await act(() => api('POST', '/api/connections', { toUserId: user.id, kind: kind.value }));
    if (ok) { btn.replaceWith(h('span', { class: 'tag' }, 'Request sent')); kind.remove(); } else btn.disabled = false;
  };
  return h('div', { class: 'acts' }, kind, btn);
}
function userLine(u) { return h('div', { class: 'grow' }, h('b', {}, u.name), u.city && h('small', {}, '📍 ' + u.city), u.bio && h('small', {}, u.bio)); }

async function runSearch() {
  $('d-error').textContent = '';
  const qs = new URLSearchParams({ kind: $('d-kind').value, q: $('d-q').value, city: $('d-city').value, from: $('d-from').value, to: $('d-to').value });
  await act(async () => {
    const res = await api('GET', '/api/discover?' + qs);
    $('d-results').replaceChildren(...(res.length ? res.map(r => h('div', { class: 'card item' }, userLine(r.user),
      h('div', { class: 'grow' }, h('span', { class: 'tag' }, r.match.kind), r.match.name, h('small', {}, [r.match.city, years(r.match.fromYear, r.match.toYear)].filter(Boolean).join(' · '))),
      connectBox(r.user, r.match.kind === 'school' ? 'classmate' : 'neighbor', r.connection)))
      : [h('p', { class: 'muted' }, 'No one found. Try a broader year range or a shorter name — people also have to opt in to be found.')]));
  }, $('d-error'));
}
async function loadDiscover() {
  const [sug, trees] = await Promise.all([api('GET', '/api/suggestions').catch(() => []), api('GET', '/api/tree-matches').catch(() => [])]);
  $('d-suggest').replaceChildren(...(sug.length ? sug.map(s => h('div', { class: 'card item' }, userLine(s.user),
    h('div', { class: 'grow' }, h('small', {}, `Also at ${s.theirs.name}`), h('small', {}, `${years(s.theirs.fromYear, s.theirs.toYear)}${s.overlapYears ? ` · ${s.overlapYears} years overlap` : ''}`)),
    connectBox(s.user, s.kind === 'school' ? 'classmate' : 'neighbor', s.connection)))
    : [h('span', { class: 'muted' }, 'Add schools and places in “Me” to get suggestions.')]));
  $('d-trees').replaceChildren(...(trees.length ? trees.map(t => h('div', { class: 'card' },
    h('div', { class: 'card item', style: 'margin:0;border:0;padding:0' }, userLine(t.user),
      t.requested ? h('span', { class: 'tag' }, 'Request pending') : h('button', { onclick: async e => {
        if (!confirm(`Ask ${t.user.name} to combine your family trees? Everyone in both trees will be able to see each other's people.`)) return;
        const ok = await act(() => api('POST', '/api/merge-requests', { toUserId: t.user.id, message: 'We seem to share relatives — want to combine our family trees?' }));
        if (ok) e.target.replaceWith(h('span', { class: 'tag' }, 'Request sent'));
      } }, 'Combine family trees')),
    h('small', { class: 'muted' }, `${t.peopleInTree} people in their tree · possible shared relatives (${t.matchCount}):`),
    ...t.matches.map(m => h('div', { class: 'muted' }, `• ${m.mine.name} ↔ ${m.theirs.name} — ${m.reason}`))))
    : [h('span', { class: 'muted' }, 'No matching family trees found yet. When relatives join and opt in, shared names will show up here.')]));
}

// ---------- alerts ----------
async function loadAlerts() {
  const [conns, merges, notes] = await Promise.all([api('GET', '/api/connections'), api('GET', '/api/merge-requests'), api('GET', '/api/notifications')]);
  const reqs = [];
  const after = fn => async () => { await act(fn); loadAlerts(); refreshSummary(); };
  for (const m of merges.incoming) reqs.push(h('div', { class: 'card item' }, userLine(m.user),
    h('div', { class: 'grow' }, h('b', {}, 'Wants to combine family trees'), h('small', {}, `Their tree has ${m.people} people. Combining shares both trees with everyone in them.`), m.message && h('small', {}, `“${m.message}”`)),
    h('div', { class: 'acts' },
      h('button', { onclick: after(async () => { if (!confirm('Combine the two family trees?')) throw new Error('Cancelled.'); const r = await api('POST', `/api/merge-requests/${m.id}/accept`); await loadPeople(); if (r.duplicates) alert(`Done! ${r.duplicates} possible duplicate(s) were found — review them on the Tree tab.`); }) }, 'Accept'),
      h('button', { class: 'ghost', onclick: after(() => api('POST', `/api/merge-requests/${m.id}/decline`)) }, 'Decline'))));
  for (const c of conns.incoming) reqs.push(h('div', { class: 'card item' }, userLine(c.user),
    h('div', { class: 'grow' }, h('span', { class: 'tag' }, c.kind), h('small', {}, c.note || 'Wants to connect')),
    h('div', { class: 'acts' },
      h('button', { onclick: after(() => api('POST', `/api/connections/${c.id}/accept`)) }, 'Accept'),
      h('button', { class: 'ghost', onclick: after(() => api('POST', `/api/connections/${c.id}/decline`)) }, 'Decline'),
      h('button', { class: 'ghost', title: 'Block', onclick: after(() => api('POST', `/api/block/${c.user.id}`)) }, 'Block'))));
  for (const c of [...conns.outgoing, ...merges.outgoing]) reqs.push(h('div', { class: 'card item' }, userLine(c.user), h('span', { class: 'tag' }, 'Waiting for reply')));
  $('a-requests').replaceChildren(...(reqs.length ? reqs : [h('span', { class: 'muted' }, 'No pending requests.')]));
  $('a-notes').replaceChildren(...(notes.length ? notes.map(n => h('div', { class: 'card item', style: n.read ? 'opacity:.6' : '' }, h('div', { class: 'grow' }, n.text, h('small', {}, when(n.ts))))) : [h('span', { class: 'muted' }, 'Nothing new.')]));
  await api('POST', '/api/notifications/read');
  refreshSummary();
}

// ---------- chat ----------
async function loadChats(keep) {
  const chats = await api('GET', '/api/chats');
  const list = $('chat-list');
  list.replaceChildren(...(chats.length ? chats.map(c => h('div', { class: 'chat-row' + (c.user.id === activeChat ? ' sel' : ''), onclick: () => openChat(c.user) },
    h('b', {}, c.user.name, c.unread ? h('i', { class: 'badge-n' }, c.unread) : h('span', { class: 'tag' }, c.relation || 'friend')),
    h('small', {}, c.last ? (c.last.mine ? 'You: ' : '') + c.last.text : 'Say hello 👋')))
    : [h('p', { class: 'muted', style: 'padding:14px' }, 'No conversations yet. You can chat with family who joined your tree and with people you connect with.')]));
  if (!keep) $('chat-head').textContent = activeChat ? $('chat-head').textContent : 'Select a conversation';
}
function openChat(user) {
  activeChat = user.id;
  $('chat-head').replaceChildren(h('b', {}, user.name), ' ', h('button', { class: 'ghost', style: 'padding:2px 8px;float:right', onclick: () => reportUser(user) }, 'Report / block'));
  $('chat-form').classList.remove('hidden');
  loadThread().then(() => { loadChats(true); refreshSummary(); });
  $('chat-input').focus();
}
async function loadThread(quiet) {
  if (!activeChat) return;
  const id = activeChat;
  const msgs = await api('GET', '/api/messages/' + id).catch(e => { if (!quiet) alert(e.message); return []; });
  if (id !== activeChat) return;
  const box = $('chat-msgs');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.replaceChildren(...msgs.map(m => h('div', { class: 'msg' + (m.mine ? ' mine' : ''), title: when(m.ts) }, m.text)));
  if (atBottom || !quiet) box.scrollTop = box.scrollHeight;
}
async function sendChat(e) {
  e.preventDefault();
  const t = $('chat-input').value.trim();
  if (!t || !activeChat) return;
  $('chat-input').value = '';
  await act(() => api('POST', '/api/messages/' + activeChat, { text: t }));
  loadThread(); loadChats(true);
}
function reportUser(user) {
  const reason = h('textarea', { rows: 3, placeholder: 'What happened? (optional for blocking)' });
  const err = h('div', { class: 'error' });
  openModal(h('h3', {}, `Report or block ${user.name}`),
    reason, err,
    h('div', { class: 'acts', style: 'margin-top:10px' },
      h('button', { onclick: async () => { if (!reason.value.trim()) { err.textContent = 'Please describe the problem.'; return; } await act(() => api('POST', '/api/report', { userId: user.id, reason: reason.value }), err); closeModal(); alert('Thanks — we will review your report.'); } }, 'Send report'),
      h('button', { class: 'danger', style: 'margin:0', onclick: async () => { await act(() => api('POST', `/api/block/${user.id}`)); closeModal(); activeChat = null; $('chat-form').classList.add('hidden'); $('chat-msgs').replaceChildren(); $('chat-head').textContent = 'Select a conversation'; loadChats(); } }, 'Block'),
      h('button', { class: 'ghost', onclick: closeModal }, 'Cancel')));
}

// ---------- me / privacy ----------
async function loadMe() {
  const [s, hist, blocks] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/history'), api('GET', '/api/blocks')]);
  $('s-disc').checked = s.discoverable; $('s-city').value = s.city || ''; $('s-bio').value = s.bio || ''; $('s-msg').textContent = '';
  $('h-list').replaceChildren(...(hist.length ? hist.map(x => h('div', { class: 'card item' },
    h('span', { class: 'tag' }, x.kind), h('div', { class: 'grow' }, x.name, h('small', {}, [x.city, years(x.fromYear, x.toYear)].filter(Boolean).join(' · '))),
    h('button', { class: 'ghost', onclick: async () => { await act(() => api('DELETE', '/api/history/' + x.id)); loadMe(); } }, 'Remove')))
    : [h('span', { class: 'muted' }, 'Nothing added yet.')]));
  $('blocked').replaceChildren(...(blocks.length ? blocks.map(b => h('div', { class: 'card item' }, h('div', { class: 'grow' }, b.name),
    h('button', { class: 'ghost', onclick: async () => { await act(() => api('DELETE', '/api/block/' + b.id)); loadMe(); } }, 'Unblock')))
    : [h('span', { class: 'muted' }, 'No one blocked.')]));
}
async function saveSettings(e) {
  e.preventDefault();
  await act(async () => {
    await api('PUT', '/api/settings', { discoverable: $('s-disc').checked, city: $('s-city').value, bio: $('s-bio').value });
    $('s-msg').textContent = '✓ Saved';
  }, $('s-msg'));
}
async function addHistory(e) {
  e.preventDefault();
  await act(async () => {
    await api('POST', '/api/history', { kind: $('h-kind').value, name: $('h-name').value, city: $('h-city').value, fromYear: $('h-from').value, toYear: $('h-to').value });
    for (const id of ['h-name', 'h-city', 'h-from', 'h-to']) $(id).value = '';
    $('h-error').textContent = ''; loadMe();
  }, $('h-error'));
}
async function deleteAccount() {
  if (!confirm('Delete your account? Your messages, connections and history are erased. Your entry stays in the family tree for your relatives.')) return;
  if (prompt('Type DELETE to confirm') !== 'DELETE') return;
  await act(() => api('DELETE', '/api/account'));
  location.href = '/';
}
