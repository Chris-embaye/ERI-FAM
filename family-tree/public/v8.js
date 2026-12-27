'use strict';
// Missing people: tree banner for lost-contact / unknown relatives, and the missing-people board.

// ---------- family tree panel ----------
function renderMissingBox(p) {
  const box = $('p-missing'); if (!box) return;
  box.replaceChildren();
  const adding = typeof mode !== 'undefined' && mode === 'add';
  if (adding || (p.status !== 'missing' && p.status !== 'unknown')) return box.classList.add('hidden');
  box.classList.remove('hidden');
  if (p.status === 'unknown') {
    box.append(h('div', { class: 'miss-banner unknown' }, ic('user'), h('div', { class: 'grow' }, h('b', {}, 'Name not known yet'),
      h('small', { style: 'display:block' }, 'Ask a relative, then add the name below. Anyone in your tree can help fill this in.'))));
    return;
  }
  const where = [p.lastSeenPlace, p.lastSeenYear].filter(Boolean).join(', ');
  box.append(h('div', { class: 'miss-banner' }, ic('alert'), h('div', { class: 'grow' }, h('b', {}, 'We lost contact'),
    where ? h('small', { style: 'display:block' }, `Last known: ${where}`) : null),
    h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'primary', onclick: () => openNoticeForm({ prefill: p }) }, ic('search'), h('span', {}, 'Look for them')),
      !p.claimed ? h('button', { type: 'button', onclick: async () => { if (await act(() => api('PUT', '/api/people/' + p.id, { status: 'known' }))) { await loadPeople(); renderPanel(); toast('Marked as found. Welcome back!'); } } }, 'Mark as found') : null)));
}

// ---------- the board ----------
const MISS_REL = { relative: 'a relative', friend: 'a friend', neighbor: 'a neighbor', classmate: 'a classmate', other: 'someone I know' };
const missState = { tab: 'open', q: '', year: '' };

function initV8() {
  if (initV8.done) return; initV8.done = true;
  const go = () => { $('menu').classList.add('hidden'); showView('missing'); };
  const row = $('m-missing'); if (row) row.onclick = go;
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'missing') loadMissing(); };
  // a shared link opens the notice
  const id = new URLSearchParams(location.search).get('missing');
  if (id) { history.replaceState(null, '', location.pathname); api('GET', '/api/missing/' + encodeURIComponent(id)).then(n => { showView('missing'); openNoticeModal(n); }).catch(e => toast(e.message)); }
}

async function loadMissing() {
  const root = $('missing-body'); if (!root) return;
  const list = h('div', { class: 'miss-list' }), more = h('button', { type: 'button', class: 'hidden' }, 'Show more');
  const aboutBox = h('div', {});
  const q = h('input', { type: 'search', placeholder: 'Search by name or place…', value: missState.q, 'aria-label': 'Search missing people' });
  const yr = h('input', { type: 'number', placeholder: 'Year', value: missState.year, 'aria-label': 'Year last known', style: 'max-width:110px' });
  const tabs = h('div', { class: 'gtabs', role: 'tablist' });
  const paintTabs = () => tabs.replaceChildren(...[['open', 'Still looking'], ['found', 'Found'], ['mine', 'My notices']].map(([k, label]) =>
    h('button', { type: 'button', role: 'tab', class: missState.tab === k ? 'on' : '', onclick: () => { missState.tab = k; paintTabs(); fetchList(true); } }, label)));
  let before = null;
  async function fetchList(reset) {
    if (reset) { before = null; list.replaceChildren(h('div', { class: 'card skeleton' })); }
    const p = new URLSearchParams(); if (missState.q) p.set('q', missState.q); if (missState.year) p.set('year', missState.year);
    if (missState.tab === 'mine') p.set('mine', '1'); else p.set('status', missState.tab);
    if (before) p.set('before', before);
    let r; try { r = await api('GET', '/api/missing?' + p); } catch (e) { fill(list, h('div', { class: 'card error' }, e.message)); return; }
    if (reset) list.replaceChildren();
    if (!r.notices.length && reset) list.append(h('div', { class: 'card muted' }, missState.tab === 'mine' ? 'You have not posted a notice yet.' : missState.q ? 'No notices match your search.' : missState.tab === 'found' ? 'No notices have been marked as found yet.' : 'No notices yet.'));
    r.notices.forEach(n => list.append(renderNotice(n, () => { loadMissing(); })));
    if (r.notices.length) before = r.notices[r.notices.length - 1].ts;
    more.classList.toggle('hidden', !r.hasMore || !!missState.q);
  }
  more.onclick = () => fetchList(false);
  let timer = null;
  q.oninput = yr.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { missState.q = q.value.trim(); missState.year = yr.value; fetchList(true); }, 300); };
  root.replaceChildren(
    h('div', { class: 'card miss-head' }, h('div', { class: 'g-ic big' }, ic('search')),
      h('div', { class: 'grow' }, h('h2', {}, 'Missing people'),
        h('p', { class: 'muted' }, 'Lost touch with a relative, friend or neighbor? Post a notice. If someone has news, they write to you privately here.'),
        h('p', { class: 'muted', style: 'font-size:.85rem' }, 'Only share what you are comfortable with others seeing. If someone may be in danger, contact your local authorities first.')),
      h('button', { class: 'primary', type: 'button', onclick: () => openNoticeForm({}) }, ic('plus'), h('span', {}, 'Post a notice'))),
    aboutBox, h('div', { class: 'miss-filters' }, q, yr), tabs, list, h('div', { class: 'acts', style: 'justify-content:center' }, more));
  paintTabs(); fetchList(true);
  api('GET', '/api/missing/about-me').then(rows => { if (rows.length) aboutBox.replaceChildren(...rows.map(n => aboutMeCard(n))); }).catch(() => {});
}

// someone posted a notice that may describe the signed-in user
function aboutMeCard(n) {
  const respond = async (action, okMsg) => { if (await act(() => api('POST', `/api/missing/${n.id}/respond`, { action }))) { toast(okMsg); loadMissing(); } };
  return h('div', { class: 'card miss-about' }, h('div', { class: 'with-ic' }, ic('alert'), h('b', {}, 'Someone may be looking for you')),
    h('p', {}, `${n.author.name} posted a notice for “${n.name}”. If that is you, you choose what happens next.`),
    renderNotice(n, null, { compact: true }),
    h('div', { class: 'acts' },
      h('button', { class: 'primary', type: 'button', onclick: () => respond('contact', 'We told them. They can write to you here.') }, 'That is me — I am open to contact'),
      h('button', { type: 'button', onclick: () => { if (confirm('Tell them you are safe and do not want to be contacted? They will not see who you are.')) respond('safe', 'Thank you. They were told you are safe.'); } }, 'I am safe — please do not contact me'),
      h('button', { type: 'button', class: 'ghost-btn', onclick: () => respond('not-me', 'Okay. We will not show this again.') }, 'This is not me')));
}

function renderNotice(n, onChange, { compact = false } = {}) {
  const photo = n.photo ? h('img', { src: n.photo, alt: '', class: 'miss-photo', onclick: () => openLightbox([n.photo], 0), loading: 'lazy' })
    : h('div', { class: 'miss-photo ph' }, avatar({ name: n.name }, 64));
  const facts = [
    h('div', { class: 'with-ic' }, ic('pin'), h('span', {}, `Last known: ${n.lastSeenPlace}, ${n.lastSeenYear}`)),
    n.birthYear ? h('div', { class: 'with-ic' }, ic('calendar'), h('span', {}, `Born about ${n.birthYear}`)) : null,
    h('div', { class: 'with-ic' }, ic('user'), h('span', {}, `Looking for ${MISS_REL[n.relation] || MISS_REL.other}`)),
  ];
  const actions = h('div', { class: 'acts' });
  if (!compact) {
    if (n.mine) {
      actions.append(
        h('button', { type: 'button', class: n.tips ? 'primary' : '', onclick: () => openTips(n) }, ic('chat'), h('span', {}, n.tips ? `Messages (${n.tips})` : 'Messages')),
        h('button', { type: 'button', class: 'ghost-btn', onclick: () => openNoticeForm({ notice: n, done: onChange }) }, ic('edit'), h('span', {}, 'Edit')));
      if (n.status === 'open') actions.append(
        h('button', { type: 'button', onclick: () => markFound(n, onChange) }, ic('check'), h('span', {}, 'Mark as found')),
        h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (confirm('Close this notice? It will no longer accept new messages.') && await act(() => api('POST', `/api/missing/${n.id}/status`, { status: 'closed' }))) onChange && onChange(); } }, 'Close'));
      else actions.append(h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (await act(() => api('POST', `/api/missing/${n.id}/status`, { status: 'open' }))) onChange && onChange(); } }, 'Reopen'));
      actions.append(h('button', { type: 'button', class: 'danger', onclick: async () => { if (confirm('Delete this notice and its messages?') && await act(() => api('DELETE', `/api/missing/${n.id}`))) onChange && onChange(); } }, 'Delete'));
    } else {
      if (n.status === 'open') actions.append(h('button', { type: 'button', class: 'primary', onclick: () => openTips(n) }, ic('chat'), h('span', {}, n.tips ? 'Your messages' : 'I have information')));
      actions.append(h('button', { type: 'button', class: 'ghost-btn', onclick: () => shareNotice(n) }, ic('share'), h('span', {}, 'Share')),
        h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { const why = prompt('Why are you reporting this notice?'); if (why !== null && await act(() => api('POST', `/api/missing/${n.id}/report`, { reason: why }))) toast('Thank you. We will review it.'); } }, ic('flag'), h('span', {}, 'Report')));
    }
  }
  return h('div', { class: 'card miss-card' + (n.status !== 'open' ? ' done' : '') }, photo,
    h('div', { class: 'grow' },
      h('div', { class: 'miss-title' }, h('h3', {}, n.name), n.status === 'found' ? h('span', { class: 'tag ok' }, 'Found') : n.status === 'closed' ? h('span', { class: 'tag' }, 'Closed') : null),
      n.aka.length ? h('small', { class: 'muted', style: 'display:block' }, `Also known as ${n.aka.join(', ')}`) : null,
      h('div', { class: 'miss-facts' }, ...facts),
      n.description ? h('p', { class: 'miss-desc', dir: 'auto' }, n.description) : null,
      n.status === 'found' && n.note ? h('div', { class: 'miss-note' }, ic('check'), h('span', {}, n.note)) : null,
      h('small', { class: 'muted', style: 'display:block;margin-top:6px' }, 'Posted by ', h('a', { href: '#', onclick: e => { e.preventDefault(); if (n.author.id) openProfile(n.author.id); } }, n.author.name), ` · ${ago(n.ts)}`),
      actions));
}

async function markFound(n, done) {
  const note = prompt('Great news! Add a short note (optional).', '');
  if (note === null) return;
  if (await act(() => api('POST', `/api/missing/${n.id}/status`, { status: 'found', note }))) { toast('Marked as found. Thank you for sharing the good news.'); if (done) done(); }
}
function shareNotice(n) {
  const url = `${location.origin}/?missing=${n.id}`;
  const text = `Please help: ${n.name} — last known in ${n.lastSeenPlace}, ${n.lastSeenYear}. If you know anything, tell us on Eri-Fam: ${url}`;
  openModal(h('h3', {}, 'Share this notice'), h('p', { class: 'muted' }, 'People need an Eri-Fam account to see it.'),
    h('input', { readonly: 'readonly', value: url, onclick: e => e.target.select() }),
    h('div', { class: 'acts' },
      h('a', { class: 'wa-link', href: 'https://wa.me/?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener' }, h('button', { type: 'button', class: 'wa' }, ic('whatsapp'), h('span', {}, 'Send on WhatsApp'))),
      h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast(url); } } }, ic('link'), h('span', {}, 'Copy link')),
      h('button', { type: 'button', onclick: closeModal }, 'Close')));
}
async function openNoticeModal(n) { openModal(renderNotice(n, () => { closeModal(); loadMissing(); })); }

// ---------- messages about a notice (private) ----------
async function openTips(n) {
  const body = h('div', { class: 'tips' });
  const err = h('div', { class: 'error' });
  const paint = async () => {
    let list; try { list = await api('GET', `/api/missing/${n.id}/tips`); } catch (e) { body.replaceChildren(h('div', { class: 'error' }, e.message)); return; }
    const thread = tp => {
      const input = h('input', { placeholder: 'Write a reply…', maxlength: 1500, 'aria-label': 'Reply' });
      const sendBtn = async e => { e.preventDefault(); if (!input.value.trim()) return; if (await act(() => api('POST', `/api/missing/tips/${tp.id}/reply`, { text: input.value }), err)) paint(); };
      return h('div', { class: 'card tip', style: 'box-shadow:none' },
        h('div', { class: 'with-ic' }, avatar(tp.from, 30), h('b', {}, n.mine ? tp.from.name : n.author.name)),
        ...tp.messages.map(m => h('div', { class: 'msg' + (m.mine ? ' mine' : ''), dir: 'auto', title: when(m.ts) }, m.text)),
        h('form', { class: 'gc-form', style: 'padding:6px 0 0;border:0', onsubmit: sendBtn }, input, h('button', { class: 'primary', type: 'submit', 'aria-label': 'Send' }, ic('send'))));
    };
    const mineList = n.mine ? list : list;
    if (n.mine) body.replaceChildren(...(mineList.length ? mineList.map(thread) : [h('p', { class: 'muted' }, 'No messages yet. When someone has news, it will appear here and you will get a notification.')]));
    else {
      const first = h('textarea', { rows: 4, maxlength: 1500, placeholder: `Tell them what you know about ${n.name}…`, 'aria-label': 'What you know' });
      body.replaceChildren(...mineList.map(thread), mineList.length ? null : h('div', {}, h('p', { class: 'muted' }, `Only ${n.author.name} will see this. Share what you know: where, when, who you heard it from.`), first,
        h('div', { class: 'acts' }, h('button', { class: 'primary', type: 'button', onclick: async () => { if (await act(() => api('POST', `/api/missing/${n.id}/tips`, { text: first.value }), err)) { toast('Sent. They will be notified.'); paint(); loadMissing(); } } }, 'Send'))));
    }
  };
  openModal(h('h3', {}, n.mine ? `Messages about ${n.name}` : `Information about ${n.name}`), body, err, h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, 'Close')));
  paint();
}

// ---------- post or edit a notice ----------
function openNoticeForm({ notice = null, prefill = null, done = null } = {}) {
  const src = notice || (prefill ? { name: prefill.name, gender: prefill.gender, birthYear: prefill.birthYear, lastSeenPlace: prefill.lastSeenPlace, lastSeenYear: prefill.lastSeenYear, aka: [], relation: 'relative', description: '' } : { aka: [], relation: 'relative' });
  const name = h('input', { value: src.name || '', maxlength: 80, placeholder: 'Full name', 'aria-label': 'Full name', required: 'required' });
  const aka = h('input', { value: (src.aka || []).join(', '), maxlength: 200, placeholder: 'Other names or spellings (optional, separate with commas)', 'aria-label': 'Other names' });
  const gender = h('select', { 'aria-label': 'Gender' }, h('option', { value: '' }, 'Gender'), h('option', { value: 'male' }, 'Male'), h('option', { value: 'female' }, 'Female')); gender.value = src.gender || '';
  const born = h('input', { type: 'number', value: src.birthYear || '', placeholder: 'Born about (year)', 'aria-label': 'Born about' });
  const relation = h('select', { 'aria-label': 'Who are they to you' }, ...Object.entries(MISS_REL).map(([k, v]) => h('option', { value: k }, 'Looking for ' + v))); relation.value = src.relation || 'relative';
  const place = h('input', { value: src.lastSeenPlace || '', maxlength: 120, placeholder: 'Last known place (city or village)', 'aria-label': 'Last known place', autocomplete: 'off' });
  const year = h('input', { type: 'number', value: src.lastSeenYear || '', placeholder: 'Year you last had news', 'aria-label': 'Year you last had news' });
  const desc = h('textarea', { rows: 4, maxlength: 1500, placeholder: 'What happened, who they were with, anything that helps people recognise them. Do not include phone numbers or exact home addresses.', 'aria-label': 'Description' }, src.description || '');
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const err = h('div', { class: 'error' });
  if (window.attachPlaces) attachPlaces(place, { fmt: 'name' });
  const save = h('button', { class: 'primary', type: 'button' }, notice ? 'Save changes' : 'Post notice');
  save.onclick = async () => {
    const data = { name: name.value, aka: aka.value, gender: gender.value, birthYear: born.value, relation: relation.value, lastSeenPlace: place.value, lastSeenYear: year.value, description: desc.value };
    if (prefill && prefill.id) data.personId = prefill.id;
    if (file.files[0]) { try { data.photo = await shrinkImage(file.files[0]); } catch (e) { err.textContent = e.message; return; } }
    save.disabled = true;
    const r = await act(() => api(notice ? 'PUT' : 'POST', notice ? '/api/missing/' + notice.id : '/api/missing', data), err);
    save.disabled = false;
    if (r) { closeModal(); toast(notice ? 'Saved.' : 'Your notice is posted.'); if (done) done(); else { missState.tab = 'mine'; showView('missing'); loadMissing(); } }
  };
  openModal(h('h3', {}, notice ? 'Edit notice' : 'Post a missing-person notice'),
    h('p', { class: 'muted' }, 'Everyone on Eri-Fam can see this notice. Messages come to you privately here; your email and phone number are never shown.'),
    name, aka, h('div', { class: 'row' }, gender, born), relation, h('div', { class: 'row' }, place, year), desc,
    h('label', { class: 'muted', style: 'display:block;font-size:.85rem' }, 'Photo (optional)'), file, err,
    h('div', { class: 'acts' }, save, h('button', { type: 'button', onclick: closeModal }, t('cancel'))));
  setTimeout(() => name.focus(), 0);
}
