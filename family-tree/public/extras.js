'use strict';
// App shell: views, menu, search, duplicates/merge, memories, discover, alerts, chat, settings, onboarding.
// Relies on globals from app.js (h, api, act, $, me, people, selectedId, select, loadPeople, renderPanel, fit, avatar, ...).

let curView = 'feed', activeChat = null, pollTimer = null, pendingSelect = null;
const VIEWS = ['feed', 'tree', 'discover', 'messages', 'alerts', 'profile', 'settings', 'events', 'memorial', 'admin', 'groups', 'group', 'explore', 'missing', 'family', 'community', 'me'];

function initExtras() {
  if (!initExtras.done) {
    initExtras.done = true;
    document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => showView(b.dataset.view));
    $('modal-close').onclick = closeModal;
    $('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
    $('dup-review').onclick = openDuplicates;
    $('mem-form').onsubmit = submitMemory;
    $('disc-form').onsubmit = e => { e.preventDefault(); runSearch(); };
    $('chat-form').onsubmit = sendChat;
    $('set-form').onsubmit = saveSettings;
    $('hist-form').onsubmit = addHistory;
    $('del-account').onclick = deleteAccount;
    $('resend').onclick = resendVerify;
    // menu
    $('menu-btn').onclick = e => { e.stopPropagation(); $('menu').classList.toggle('hidden'); };
    document.addEventListener('click', e => {
      if (!e.target.closest('#menu') && !e.target.closest('#menu-btn')) $('menu').classList.add('hidden');
      if (!e.target.closest('#searchbox')) $('search-results').classList.add('hidden');
    });
    $('m-profile').onclick = () => { $('menu').classList.add('hidden'); openProfile(me.id); };
    $('m-settings').onclick = () => { $('menu').classList.add('hidden'); showView('settings'); };
    $('theme-toggle').onclick = () => { const d = document.documentElement.dataset.theme !== 'dark'; setTheme(d); };
    $('m-export').onclick = () => { $('menu').classList.add('hidden'); location.href = '/api/gedcom'; };
    $('m-import').onclick = () => $('import-file').click();
    $('import-file').onchange = importGedcom;
    // search
    let st = null;
    $('search').oninput = () => { clearTimeout(st); st = setTimeout(runGlobalSearch, 250); };
    $('search').onfocus = () => { if ($('search').value.trim().length >= 2) runGlobalSearch(); };
    $('m-events').onclick = () => { $('menu').classList.add('hidden'); showView('events'); };
    $('ev-form').onsubmit = createEvent;
    $('enable-alerts').onclick = enableAlerts;
    $('m-install').onclick = installApp;
    if (!installEvent && isIOS && !isStandalone()) $('m-install').classList.remove('hidden');
    if (isStandalone()) $('m-install').classList.add('hidden');
    startStream();
    pollTimer = setInterval(poll, 30000); // fallback; live updates arrive over the stream
    setTheme(localStorage.getItem('theme') === 'dark');
    if (window.initV4) initV4();
    if (window.initSocial) initSocial();
  }
  renderChrome();
  const flash = sessionStorage.getItem('flash');
  showView('feed');
  if (flash) { sessionStorage.removeItem('flash'); alert(flash); }
  refreshSummary();
  if (me.onboarded === false) startOnboarding();
}
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  localStorage.setItem('theme', dark ? 'dark' : 'light');
  paintTheme(dark);
}
function paintTheme(dark) { $('theme-toggle').replaceChildren(ic(dark ? 'sun' : 'moon'), h('span', {}, t('dark'))); }
function renderChrome() { // pieces that depend on who I am
  $('menu-btn').replaceChildren(avatar(me, 40));
  $('m-profile').replaceChildren(avatar(me, 36), h('span', {}, me.name));
  paintTheme(document.documentElement.dataset.theme === 'dark');
  $('verify-bar').classList.toggle('hidden', me.verified !== false);
}
function refreshAll() { renderChrome(); applyI18n(); showView(curView, true); }

function showView(v, keep) {
  curView = v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  for (const name of VIEWS) $('view-' + name).classList.toggle('hidden', name !== v);
  $('search-results').classList.add('hidden');
  if (v === 'feed') loadFeedView();
  if (v === 'tree') {
    const wanted = pendingSelect; pendingSelect = null;
    loadPeople().then(() => {
      if (!wanted && innerWidth <= 720) { selectedId = null; draw(); renderPanel(); } // phones: show the whole tree first, panel on tap
      else select(wanted || (selectedId && people.find(p => p.id === selectedId) ? selectedId : me.personId));
      if (wanted) focusPerson(wanted); else fit();
    });
  }
  if (v === 'discover') loadDiscover();
  if (v === 'messages') loadChats();
  if (v === 'alerts') loadAlerts();
  if (v === 'settings') loadMe();
  if (v === 'events') loadEvents();
  refreshSummary();
}

// ---------- polling & badges ----------
async function refreshSummary() {
  try {
    const s = await api('GET', '/api/summary');
    const set = (id, n) => { const b = $(id); b.textContent = n; b.classList.toggle('hidden', !n); };
    set('b-messages', s.messages + (s.groupChat || 0)); set('b-alerts', s.requests + s.notifications);
    $('dup-bar').classList.toggle('hidden', !s.duplicates || curView !== 'tree');
    $('dup-text').textContent = `${s.duplicates} possible duplicate${s.duplicates === 1 ? '' : 's'} in your tree`;
    return s;
  } catch (e) { if (e.status === 401) location.reload(); }
}
async function poll() {
  const s = await refreshSummary();
  if (!s) return;
  if (curView === 'messages') { await loadChats(true); if (activeChat) await loadThread(true); }
}
async function resendVerify() {
  const r = await act(() => api('POST', '/api/resend-verify'));
  if (r) alert('Verification email sent. Check your inbox.' + (r.devToken ? `\n\n(dev mode) open: ${location.origin}/verify/${r.devToken}` : ''));
}

// ---------- global search ----------
async function runGlobalSearch() {
  const q = $('search').value.trim();
  const box = $('search-results');
  if (q.length < 2) { box.classList.add('hidden'); return; }
  const [r, x] = await Promise.all([api('GET', '/api/search?q=' + encodeURIComponent(q)).catch(() => null), api('GET', '/api/search/extra?q=' + encodeURIComponent(q)).catch(() => ({ groups: [], tags: [], places: [] }))]);
  if (!r || $('search').value.trim() !== q) return;
  const rows = [];
  if (r.users.length) rows.push(h('div', { class: 'sr-head' }, 'People'));
  r.users.forEach(u => rows.push(h('div', { class: 'sr-row', onclick: () => { box.classList.add('hidden'); $('search').value = ''; openProfile(u.id); } },
    avatar(u, 36), h('div', {}, h('b', {}, u.name), h('small', { class: 'muted', style: 'display:block' }, u.family ? 'Family' : (u.city || ''))))));
  if (r.people.length) rows.push(h('div', { class: 'sr-head' }, 'In your family tree'));
  r.people.forEach(p => rows.push(h('div', { class: 'sr-row', onclick: () => { box.classList.add('hidden'); $('search').value = ''; pendingSelect = p.id; showView('tree'); } },
    avatar(p, 36), h('div', {}, h('b', {}, p.name), h('small', { class: 'muted', style: 'display:block' }, p.birthYear ? 'b. ' + p.birthYear : '')))));
  if (x.groups.length) rows.push(h('div', { class: 'sr-head' }, 'Groups'));
  x.groups.forEach(g => rows.push(h('div', { class: 'sr-row', onclick: () => { box.classList.add('hidden'); $('search').value = ''; openGroup(g.id); } }, h('span', { class: 'g-ic' }, ic('users')), h('div', {}, h('b', {}, g.name), h('small', { class: 'muted', style: 'display:block' }, g.privacy === 'private' ? 'Private' : 'Public')))));
  if (x.tags.length) rows.push(h('div', { class: 'sr-head' }, 'Hashtags'));
  x.tags.forEach(tg => rows.push(h('div', { class: 'sr-row', onclick: () => { box.classList.add('hidden'); $('search').value = ''; openTag(tg.tag); } }, h('span', { class: 'g-ic' }, ic('hash')), h('div', {}, h('b', {}, '#' + tg.tag)))));
  if (!rows.length) rows.push(h('div', { class: 'sr-head' }, 'No results'));
  box.replaceChildren(...rows); box.classList.remove('hidden');
}

// ---------- modal ----------
function openModal(...nodes) { $('modal-body').replaceChildren(...nodes); $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); }

// ---------- duplicates / merge ----------
const personCard = p => h('div', {}, h('b', {}, p.name), h('br'), [p.birthYear && 'b. ' + p.birthYear, p.birthPlace, p.claimed && 'has an account'].filter(Boolean).join(' · ') || 'no details');
async function openDuplicates() {
  const dups = await api('GET', '/api/duplicates');
  if (!dups.length) { closeModal(); refreshSummary(); return; }
  const body = [h('h3', {}, 'Possible duplicates'), h('p', { class: 'muted' }, 'Merging combines two entries into one person and keeps all their relationships and memories.')];
  for (const d of dups) {
    const done = async fn => { const r = await act(fn); await loadPeople(); renderPanel(); openDuplicates(); refreshSummary(); if (r && r.undo) toast('The two entries were merged into one.', 'Undo', () => undoTrash(r.undo)); };
    body.push(h('div', { class: 'card', style: 'margin-bottom:10px' },
      h('div', { class: 'cmp' }, personCard(d.a), personCard(d.b)),
      h('div', { class: 'acts' },
        h('button', { onclick: () => done(() => api('POST', '/api/people/merge', { keepId: d.a.id, removeId: d.b.id })) }, `Merge into “${d.a.name}”`),
        h('button', { onclick: () => done(() => api('POST', '/api/people/merge', { keepId: d.b.id, removeId: d.a.id })) }, `Merge into “${d.b.name}”`),
        h('button', { onclick: () => done(() => api('POST', '/api/duplicates/dismiss', { aId: d.a.id, bId: d.b.id })) }, 'Not the same'))));
  }
  openModal(...body);
}

// ---------- GEDCOM import ----------
async function importGedcom(e) {
  const f = e.target.files[0]; e.target.value = '';
  $('menu').classList.add('hidden');
  if (!f) return;
  if (f.size > 2.5e6) return alert('That file is too large.');
  const text = await f.text();
  const r = await act(() => api('POST', '/api/gedcom', { text }));
  if (r) {
    await loadPeople(); refreshSummary();
    alert(`Imported ${r.imported} people.` + (r.duplicates ? ` ${r.duplicates} possible duplicate(s) found — review them on the Family Tree tab.` : ''));
    showView('tree');
  }
}

// ---------- memories ----------
async function renderMemories(p, adding) {
  $('mem-box').classList.toggle('hidden', !!adding);
  const acts = $('p-actions'); acts.replaceChildren();
  if (adding) return;
  if (p.deathYear) acts.append(h('button', { onclick: () => openMemorial(p.id) }, ic('candle'), 'Memorial page'));
  const id = p.id;
  api('GET', `/api/people/${id}/photos`).then(ph => {
    if (selectedId !== id) return;
    $('photo-grid').replaceChildren(...ph.map(x => h('img', { src: x.url, alt: x.caption || 'Photo', loading: 'lazy', onclick: () => openModal(h('img', { class: 'light-img', src: x.url, alt: '' }), h('p', { class: 'muted' }, `${x.author} · ${when(x.ts)}${x.caption ? ' — ' + x.caption : ''}`), h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => sharePicture(x.url, x.caption || 'family-photo') }, ic('share'), h('span', {}, 'Share photo')), h('button', { type: 'button', onclick: closeModal }, t('cancel')))) })));
  }).catch(() => {});
  const list = await api('GET', `/api/people/${id}/memories`).catch(() => []);
  if (selectedId !== id) return;
  $('mem-error').textContent = '';
  $('mem-list').replaceChildren(...(list.length ? list.map(m => h('div', { class: 'mem' },
    m.text, m.photo && h('img', { src: m.photo, alt: 'Memory photo', loading: 'lazy' }),
    h('small', {}, `${m.author} · ${when(m.ts)}`, m.authorId === me.id && h('button', { onclick: async () => { if (confirm('Delete this memory?')) { await act(() => api('DELETE', '/api/memories/' + m.id)); renderMemories(p); } } }, t('delete')))))
    : [h('span', { class: 'muted' }, 'No memories yet.')]));
}
const readFile = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
// shrink big photos in the browser before upload
// Phone photos are often 4–8 MB. Anything over ~500 KB is re-drawn at most 1280 px wide, which looks the same on a phone screen and loads far faster on slow connections.
async function shrinkImage(file, max = 1280) {
  const src = await readFile(file);
  if (file.size < 5e5 && file.type !== 'image/gif' && file.type !== 'image/jpeg') return src;   // JPEGs are always redrawn: this also drops GPS data and applies the phone's rotation
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
async function submitMemory(e) {
  e.preventDefault();
  const f = $('mem-photo').files[0];
  await act(async () => {
    const photo = f ? await shrinkImage(f) : undefined;
    await api('POST', `/api/people/${selectedId}/memories`, { text: $('mem-text').value, photo });
    $('mem-text').value = ''; $('mem-photo').value = '';
    renderMemories(people.find(p => p.id === selectedId));
  }, $('mem-error'));
}

// ---------- discover ----------
function connectBox(user, defaultKind, st) {
  if (st && st.status === 'connected') return h('span', { class: 'tag ok' }, ic('check'), 'Connected');
  if (st && st.status === 'sent') return h('span', { class: 'tag' }, 'Request sent');
  if (st && st.status === 'received') return h('span', { class: 'tag' }, 'Reply in Alerts');
  const kind = h('select', {}, ...['friend', 'classmate', 'neighbor', 'other'].map(k => h('option', { value: k, selected: k === defaultKind ? '' : false }, k)));
  const btn = h('button', { class: 'primary' }, t('connect'));
  btn.onclick = async () => {
    btn.disabled = true;
    const ok = await act(() => api('POST', '/api/connections', { toUserId: user.id, kind: kind.value }));
    if (ok) { btn.replaceWith(h('span', { class: 'tag' }, 'Request sent')); kind.remove(); } else btn.disabled = false;
  };
  return h('div', { class: 'acts' }, kind, btn);
}
const userLine = u => h('div', { class: 'grow', style: 'display:flex;gap:10px;align-items:center;cursor:pointer', onclick: () => openProfile(u.id) },
  avatar(u, 44), h('div', {}, h('b', {}, u.name), u.city && h('small', { class: 'with-ic' }, ic('pin'), u.city), u.bio && h('small', {}, u.bio)));

async function runSearch() {
  $('d-error').textContent = '';
  const qs = new URLSearchParams({ kind: $('d-kind').value, q: $('d-q').value, city: $('d-city').value, from: $('d-from').value, to: $('d-to').value });
  await act(async () => {
    const res = await api('GET', '/api/discover?' + qs);
    $('d-results').replaceChildren(...(res.length ? res.map(r => h('div', { class: 'card item' }, userLine(r.user),
      h('div', { class: 'grow' }, h('span', { class: 'tag' }, r.match.kind), r.match.name, h('small', {}, [r.match.city, years(r.match.fromYear, r.match.toYear)].filter(Boolean).join(' · '))),
      connectBox(r.user, r.match.kind === 'school' ? 'classmate' : r.match.kind === 'origin' ? 'friend' : 'neighbor', r.connection)))
      : [h('p', { class: 'muted' }, 'No one found. Try a broader year range or a shorter name — people also have to opt in to be found.')]));
  }, $('d-error'));
}
async function loadDiscover() {
  const [sug, trees] = await Promise.all([api('GET', '/api/suggestions').catch(() => []), api('GET', '/api/tree-matches').catch(() => [])]);
  $('d-suggest').replaceChildren(...(sug.length ? sug.map(s => h('div', { class: 'card item' }, userLine(s.user),
    h('div', { class: 'grow' }, h('small', {}, s.theirs.kind === 'origin' ? `From the same village: ${s.theirs.name}` : `Also at ${s.theirs.name}`), h('small', {}, s.theirs.kind === 'origin' ? [s.theirs.city].filter(Boolean).join(', ') : `${years(s.theirs.fromYear, s.theirs.toYear)}${s.overlapYears ? ` · ${s.overlapYears} years overlap` : ''}`)),
    connectBox(s.user, s.kind === 'school' ? 'classmate' : s.theirs.kind === 'origin' ? 'friend' : 'neighbor', s.connection)))
    : [h('span', { class: 'muted' }, 'Add schools and places in Settings to get suggestions.')]));
  $('d-trees').replaceChildren(...(trees.length ? trees.map(tr => h('div', { class: 'card' },
    h('div', { class: 'card item', style: 'margin:0;box-shadow:none;padding:0' }, userLine(tr.user),
      tr.requested ? h('span', { class: 'tag' }, 'Request pending') : h('button', { class: 'primary', onclick: async e => {
        if (!confirm(`Ask ${tr.user.name} to combine your family trees? Everyone in both trees will be able to see each other's people.`)) return;
        const ok = await act(() => api('POST', '/api/merge-requests', { toUserId: tr.user.id, message: 'We seem to share relatives — want to combine our family trees?' }));
        if (ok) e.target.replaceWith(h('span', { class: 'tag' }, 'Request sent'));
      } }, 'Combine family trees')),
    h('small', { class: 'muted' }, `${tr.peopleInTree} people in their tree · possible shared relatives (${tr.matchCount}):`),
    ...tr.matches.map(m => h('div', { class: 'muted' }, `• ${m.mine.name} ↔ ${m.theirs.name} — ${m.reason}`))))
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
      h('button', { onclick: after(async () => { if (!confirm('Combine the two family trees?')) throw new Error('Cancelled.'); const r = await api('POST', `/api/merge-requests/${m.id}/accept`); await loadPeople(); if (r.duplicates) alert(`Done! ${r.duplicates} possible duplicate(s) were found — review them on the Family Tree tab.`); }) }, t('accept')),
      h('button', { onclick: after(() => api('POST', `/api/merge-requests/${m.id}/decline`)) }, t('decline')))));
  for (const c of conns.incoming) reqs.push(h('div', { class: 'card item' }, userLine(c.user),
    h('div', { class: 'grow' }, h('span', { class: 'tag' }, c.kind), h('small', {}, c.note || 'Wants to connect')),
    h('div', { class: 'acts' },
      h('button', { onclick: after(() => api('POST', `/api/connections/${c.id}/accept`)) }, t('accept')),
      h('button', { onclick: after(() => api('POST', `/api/connections/${c.id}/decline`)) }, t('decline')),
      h('button', { onclick: after(() => api('POST', `/api/block/${c.user.id}`)) }, 'Block'))));
  for (const c of [...conns.outgoing, ...merges.outgoing]) reqs.push(h('div', { class: 'card item' }, userLine(c.user), h('span', { class: 'tag' }, 'Waiting for reply')));
  $('a-requests').replaceChildren(...(reqs.length ? reqs : [h('span', { class: 'muted' }, 'No pending requests.')]));
  $('a-notes').replaceChildren(...(notes.length ? notes.map(n => h('div', { class: 'card item', style: n.read ? 'opacity:.65' : 'border-inline-start:4px solid var(--pri)',
    onclick: n.link && VIEWS.includes(n.link) ? () => showView(n.link) : null }, h('div', { class: 'grow' }, n.text, h('small', {}, when(n.ts))))) : [h('span', { class: 'muted' }, 'Nothing new.')]));
  await api('POST', '/api/notifications/read');
  refreshSummary();
}

// ---------- chat ----------
async function loadChats(keep) {
  const chats = await api('GET', '/api/chats');
  $('chat-rows').replaceChildren(...(chats.length ? chats.map(c => h('div', { class: 'chat-row' + (c.user.id === activeChat ? ' sel' : ''), onclick: () => openChat(c.user) },
    avatar(c.user, 44),
    h('div', { class: 'grow' }, h('b', {}, c.user.name, c.unread ? h('i', { class: 'badge-n', style: 'position:static' }, c.unread) : h('span', { class: 'tag' }, c.relation || 'friend')),
      h('small', {}, c.last ? (c.last.mine ? 'You: ' : '') + c.last.text : 'Say hello'))))
    : [h('p', { class: 'muted', style: 'padding:14px' }, 'No conversations yet. You can chat with family who joined your tree and with people you connect with.')]));
  if (!keep && !activeChat) $('chat-head').textContent = 'Select a conversation';
}
function openChat(user) {
  activeChat = user.id;
  $('chat-head').replaceChildren(avatar(user, 36), h('b', { style: 'cursor:pointer', onclick: () => openProfile(user.id) }, user.name), h('span', { class: 'spacer' }),
    h('button', { class: 'ghost-btn', onclick: () => reportUser(user) }, 'Report / block'));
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
  box.replaceChildren(...msgs.map(m => h('div', { class: 'msg-wrap' + (m.mine ? ' mine' : '') }, h('div', { class: 'msg' + (m.mine ? ' mine' : '') + (m.audio ? ' has-audio' : ''), title: when(m.ts), dir: 'auto' }, m.audio ? voiceNote(m.audio) : null, m.photo ? chatPhoto(m.photo) : null, m.text || null), reactRow(m, 'dm', () => loadThread(true)))));
  if (atBottom || !quiet) box.scrollTop = box.scrollHeight;
}
async function sendChat(e) {
  e.preventDefault();
  const text = $('chat-input').value.trim();
  if (!text || !activeChat) return;
  $('chat-input').value = '';
  await act(() => api('POST', '/api/messages/' + activeChat, { text }));
  loadThread(); loadChats(true);
}
function openChatWith(user) { showView('messages'); setTimeout(() => openChat(user), 50); }
function reportUser(user, postId) {
  const reason = h('textarea', { rows: 3, placeholder: 'What happened? (needed for a report)' });
  const err = h('div', { class: 'error' });
  openModal(h('h3', {}, `Report or block ${user.name}`), reason, err,
    h('div', { class: 'acts', style: 'margin-top:10px' },
      h('button', { onclick: async () => { if (!reason.value.trim()) { err.textContent = 'Please describe the problem.'; return; } await act(() => api('POST', '/api/report', { userId: user.id, postId, reason: reason.value }), err); closeModal(); alert('Thanks — we will review your report.'); } }, 'Send report'),
      h('button', { onclick: async () => { await act(() => api('POST', `/api/block/${user.id}`)); closeModal(); activeChat = null; $('chat-form').classList.add('hidden'); $('chat-msgs').replaceChildren(); $('chat-head').textContent = 'Select a conversation'; loadChats(); } }, 'Block'),
      h('button', { onclick: closeModal }, t('cancel'))));
}

// ---------- settings ----------
async function loadMe() {
  const [s, hist, blocks] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/history'), api('GET', '/api/blocks')]);
  window.mySettings = s;
  $('s-hidebd').checked = !!s.hideBirthday; $('s-disc').checked = s.discoverable; $('s-city').value = s.city || ''; $('s-bio').value = s.bio || ''; $('s-village').value = s.village || ''; $('s-region').value = s.region || ''; $('s-msg').textContent = '';
  if (window.loadV4Settings) loadV4Settings();
  if (window.loadV6Settings) loadV6Settings();
  $('h-list').replaceChildren(...(hist.length ? hist.map(x => h('div', { class: 'card item' },
    h('span', { class: 'tag' }, x.kind), h('div', { class: 'grow' }, x.name, h('small', {}, [x.city, years(x.fromYear, x.toYear)].filter(Boolean).join(' · '))),
    h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('DELETE', '/api/history/' + x.id)); loadMe(); } }, 'Remove')))
    : [h('span', { class: 'muted' }, 'Nothing added yet.')]));
  $('blocked').replaceChildren(...(blocks.length ? blocks.map(b => h('div', { class: 'card item' }, h('div', { class: 'grow' }, b.name),
    h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('DELETE', '/api/block/' + b.id)); loadMe(); } }, 'Unblock')))
    : [h('span', { class: 'muted' }, 'No one blocked.')]));
}
// what a stranger (someone outside your family) can see of you
$('preview-me').onclick = () => {
  const on = $('s-disc').checked;
  openModal(h('h3', {}, 'How others see you'),
    h('p', { class: 'muted' }, on ? 'This is everything a stranger who finds you can see.' : 'You are hidden: people outside your family cannot find you. Your family sees the profile below.'),
    h('div', { class: 'card', style: 'flex-direction:row;align-items:center;gap:14px' }, avatar(me, 64),
      h('div', {}, h('b', {}, me.name), $('s-city').value && h('small', { class: 'with-ic' }, ic('pin'), $('s-city').value), $('s-bio').value && h('small', {}, $('s-bio').value))),
    h('p', { class: 'muted' }, 'Never shown to strangers: your email, birth date, family tree, posts and messages.'),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
};
async function saveSettings(e) {
  e.preventDefault();
  await act(async () => {
    await api('PUT', '/api/settings', { discoverable: $('s-disc').checked, city: $('s-city').value, bio: $('s-bio').value, hideBirthday: $('s-hidebd').checked, village: $('s-village').value, region: $('s-region').value });
    if (window.saveV4Settings) await saveV4Settings();
    $('s-msg').textContent = 'Saved';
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
  if (!confirm('Delete your account? Your messages, posts, connections and history are erased. Your entry stays in the family tree for your relatives.')) return;
  if (prompt('Type DELETE to confirm') !== 'DELETE') return;
  await act(() => api('DELETE', '/api/account'));
  location.href = '/';
}

// ---------- onboarding (new accounts) ----------
function startOnboarding() {
  const steps = [];
  const fields = {};
  const mk = (ph, type = 'text') => h('input', { placeholder: ph, type });
  fields.dad = mk('Father’s full name'); fields.mom = mk('Mother’s full name');
  fields.school = mk('School you attended (e.g. Asmara Italian School)'); fields.city = mk('City'); fields.from = mk('From year', 'number'); fields.to = mk('To year', 'number');
  fields.disc = h('input', { type: 'checkbox' });
  steps.push({ title: 'Start with your parents', body: [h('p', { class: 'muted' }, 'Adding parents is the fastest way to grow your tree — relatives will appear as you go.'), fields.dad, fields.mom],
    run: async () => {
      if (fields.dad.value.trim()) await api('POST', '/api/people', { name: fields.dad.value, relation: 'parent', anchorId: me.personId, gender: 'male' });
      if (fields.mom.value.trim()) await api('POST', '/api/people', { name: fields.mom.value, relation: 'parent', anchorId: me.personId, gender: 'female' });
    } });
  steps.push({ title: 'Where did you grow up?', body: [h('p', { class: 'muted' }, 'This helps old classmates and neighbors find you. You can add more later in Settings.'), fields.school, fields.city, h('div', { class: 'row' }, fields.from, fields.to)],
    run: async () => { if (fields.school.value.trim()) await api('POST', '/api/history', { kind: 'school', name: fields.school.value, city: fields.city.value, fromYear: fields.from.value, toYear: fields.to.value }); } });
  steps.push({ title: 'Let people find you?', body: [h('p', { class: 'muted' }, 'You are hidden by default. If you switch this on, people searching your school or neighborhood can see your name and city — nothing else.'),
    h('label', { class: 'check' }, fields.disc, 'Let people find me'), me.verified === false ? h('p', { class: 'muted' }, 'Verify your email first (check your inbox) — then you can switch this on in Settings.') : null],
    run: async () => { if (fields.disc.checked && me.verified !== false) await api('PUT', '/api/settings', { discoverable: true }); } });
  let i = 0;
  const render = () => {
    const s = steps[i];
    const err = h('div', { class: 'error' });
    const go = async skip => {
      if (!skip) { const ok = await act(s.run, err).then(() => true, () => false); if (err.textContent) return; }
      if (++i < steps.length) return render();
      await act(() => api('POST', '/api/onboarded')); me.onboarded = true; closeModal();
      await loadPeople(); showView('tree');
    };
    openModal(h('div', { class: 'steps' }, ...steps.map((_, k) => h('i', { class: k <= i ? 'on' : '' }))), h('h3', {}, s.title),
      h('div', { class: 'stack' }, ...s.body, err,
        h('div', { class: 'acts', style: 'justify-content:flex-end;margin-top:8px' },
          h('button', { onclick: () => go(true) }, t('skip')), h('button', { onclick: () => go(false) }, i === steps.length - 1 ? t('finish') : t('next')))));
  };
  render();
}

// ---------- live updates, device alerts, install ----------
let stream = null;
function startStream() {
  if (!window.EventSource || stream) return;
  stream = new EventSource('/api/stream');
  stream.onmessage = async ev => {
    let d; try { d = JSON.parse(ev.data); } catch { return; }
    const s = await refreshSummary();
    if (d.type === 'message') {
      if (curView === 'messages') { await loadChats(true); if (activeChat === d.from) await loadThread(true); }
      if (document.hidden || activeChat !== d.from || curView !== 'messages') deviceNotify(`New message from ${d.name}`, 'Open Eri-Fam to reply');
    } else if (d.type === 'groupmsg') { onGroupMessage(d); }
    else if (d.type === 'notify' && curView === 'alerts') loadAlerts();
    else if (d.type === 'notify' && document.hidden) deviceNotify('Eri-Fam', 'You have a new notification');
  };
}
function deviceNotify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  navigator.serviceWorker && navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: '/icons/icon-192.png', tag: 'erifam' })).catch(() => new Notification(title, { body }));
}
const b64uToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function enableAlerts() {
  if (!('Notification' in window)) return alert('This browser does not support alerts.');
  const r = await Notification.requestPermission();
  if (r !== 'granted') { $('s-msg').textContent = 'Alerts are blocked — allow notifications for this site in your browser settings.'; return; }
  try {
    if (!('PushManager' in window)) throw new Error('no push');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes((await api('GET', '/api/push/key')).key) });
    await api('POST', '/api/push/subscribe', sub.toJSON());
    $('s-msg').textContent = 'Alerts are on. You will get messages and updates even when Eri-Fam is closed.';
  } catch {
    $('s-msg').textContent = 'Alerts are on while Eri-Fam is open in the background. (This browser can’t receive alerts when fully closed.)';
  }
}
async function dropPush() {
  try {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch { /* ignore */ }
}
async function installApp() {
  $('menu').classList.add('hidden');
  if (installEvent) { installEvent.prompt(); installEvent = null; $('m-install').classList.add('hidden'); }
  else if (isIOS) alert('To install: tap the Share button in Safari, then “Add to Home Screen”.');
}

// ---------- events ----------
async function loadEvents() {
  $('ev-date').min = new Date().toISOString().slice(0, 10);
  const list = await api('GET', '/api/events').catch(() => []);
  $('ev-list').replaceChildren(...(list.length ? list.map(renderEvent) : [h('p', { class: 'muted' }, 'No events yet. Plan a reunion, wedding or remembrance gathering!')]));
}
function eventDateBox(date) {
  const d = new Date(date + 'T00:00');
  return h('div', { class: 'ev-date' }, h('small', {}, fmtDate(d, { month: 'short' })), h('div', { style: 'font-size:1.4rem' }, String(calDay(d))));
}
function renderEvent(e) {
  const card = h('div', { class: 'card ev' + (e.past ? ' past' : ''), 'data-event': e.id });
  const rsvp = h('div', { class: 'acts' });
  const paint = () => {
    rsvp.replaceChildren(...['yes', 'maybe', 'no'].map(s => h('button', { style: e.rsvp === s ? 'background:var(--pri);color:#fff' : '', onclick: async () => {
      const r = await act(() => api('POST', `/api/events/${e.id}/rsvp`, { status: e.rsvp === s ? 'none' : s }));
      if (r) { Object.assign(e, r); paint(); who.textContent = whoText(); }
    } }, { yes: 'Going', maybe: 'Maybe', no: 'Can’t go' }[s])));
  };
  const whoText = () => `${e.going.length} going${e.maybe.length ? ` · ${e.maybe.length} maybe` : ''}${e.going.length ? ' — ' + e.going.slice(0, 6).join(', ') : ''}`;
  const who = h('small', {}, whoText());
  card.append(eventDateBox(e.date), h('div', { class: 'grow' },
    h('b', {}, e.title), h('small', {}, [e.time, e.place].filter(Boolean).join(' · ') || ' '),
    e.description && h('div', {}, e.description), who, h('small', {}, `Created by ${e.author.name}`), rsvp,
    shareButton({ ghost: true, heading: 'Share this event', title: e.title, text: `${e.title} — ${new Date(e.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${e.time ? ' at ' + e.time : ''}${e.place ? ', ' + e.place : ''}. Join us on Eri-Fam:`, url: appLink('event', e.id), note: 'Only people in your family tree can open this event.' }),
    e.mine && h('button', { class: 'ghost-btn', style: 'align-self:flex-start;margin-top:6px', onclick: async () => { if (confirm('Delete this event?')) { await act(() => api('DELETE', '/api/events/' + e.id)); card.remove(); } } }, t('delete'))));
  paint();
  return card;
}
async function createEvent(ev) {
  ev.preventDefault();
  const r = await act(() => api('POST', '/api/events', { title: $('ev-title').value, date: $('ev-date').value, time: $('ev-time').value, place: $('ev-place').value, description: $('ev-desc').value }), $('ev-error'));
  if (r) { for (const id of ['ev-title', 'ev-date', 'ev-time', 'ev-place', 'ev-desc']) $(id).value = ''; $('ev-error').textContent = ''; loadEvents(); }
}

// ---------- memorial pages ----------
async function openMemorial(personId) {
  showView('memorial');
  const body = $('memorial-body');
  body.replaceChildren(h('p', { class: 'muted' }, '…'));
  const r = await api('GET', `/api/people/${personId}/memorial`).catch(e => ({ error: e.message }));
  if (r.error) { body.replaceChildren(h('div', { class: 'card' }, r.error)); return; }
  const p = r.person;
  const candle = h('button', { class: 'primary candle-btn' + (r.candled ? ' on' : '') }, '');
  const count = h('div', { class: 'muted' });
  const paint = () => { candle.replaceChildren(ic('candle'), h('span', {}, r.candled ? 'You lit a candle' : 'Light a candle')); candle.classList.toggle('on', r.candled); count.textContent = `${r.candles} candle${r.candles === 1 ? '' : 's'} lit`; };
  candle.onclick = async () => { const c = await act(() => api('POST', `/api/people/${p.id}/candle`)); if (c) { r.candles = c.candles; r.candled = c.candled; paint(); } };
  const memForm = h('form', { class: 'card', onsubmit: async ev => {
    ev.preventDefault();
    const f = file.files[0];
    const ok = await act(async () => api('POST', `/api/people/${p.id}/memories`, { text: txt.value, photo: f ? await shrinkImage(f) : undefined }), err);
    if (ok) openMemorial(p.id);
  } });
  const txt = h('textarea', { rows: 3, placeholder: `Share a memory or tribute for ${p.name.split(' ')[0]}…` });
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const err = h('div', { class: 'error' });
  memForm.append(txt, file, err, h('button', { class: 'primary' }, 'Add tribute'));
  body.replaceChildren(
    h('div', { class: 'card memorial' }, h('div', { class: 'flame' }, ic('candle')), h('h1', {}, p.name),
      h('div', { class: 'years' }, `${p.birthYear || '?'} – ${p.deathYear}`), p.birthPlace && h('div', { class: 'muted' }, p.birthPlace),
      p.notes && h('p', {}, p.notes), h('div', {}, candle, shareButton({ heading: 'Share this memorial page', title: p.name, text: `Remembering ${p.name} (${p.birthYear || '?'} – ${p.deathYear}) on Eri-Fam:`, url: appLink('memorial', p.id), note: 'Only people in your family tree can open this page.' })), count),
    h('h3', {}, 'Tributes & memories'), memForm,
    ...(r.memories.length ? r.memories.map(m => h('div', { class: 'card mem' }, m.text, m.photo && h('img', { src: m.photo, alt: 'Memory photo', loading: 'lazy' }), h('small', {}, `${m.author} · ${when(m.ts)}`))) : [h('p', { class: 'muted' }, 'Be the first to share a memory.')]),
    h('button', { class: 'ghost-btn', style: 'margin-top:12px', onclick: () => { pendingSelect = p.id; showView('tree'); } }, '← Back to the family tree'));
  paint();
}
