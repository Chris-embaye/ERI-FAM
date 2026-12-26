'use strict';
// Family map and moments: where relatives live, trips, the emergency alert, and announcing a passing.

const dateLabel = iso => { if (!iso) return ''; try { return new Date(iso + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar' : LANG === 'ti' ? 'en' : undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return iso; } };
const agoLabel = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

// a place field: type a town, pick a suggestion (or choose the country by hand)
async function placeField(initial) {
  const cl = await countryList();
  const v = { place: '', region: '', countryCode: '', country: '', ...(initial || {}) };
  const input = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'Town or city', 'aria-label': 'Town or city', value: v.place });
  const cs = h('select', { 'aria-label': 'Country' }, h('option', { value: '' }, 'Country…'), ...cl.map(c => h('option', { value: c.code }, c.name)));
  cs.value = v.countryCode || '';
  attachPlaces(input, { fmt: 'name', kind: 'place', onPick: r => { v.place = r.name; v.region = r.region || ''; v.countryCode = r.countryCode; v.country = r.country; cs.value = r.countryCode || ''; } });
  input.oninput = () => { v.place = input.value; };
  input.addEventListener('change', () => { v.place = input.value; });
  cs.onchange = () => { v.countryCode = cs.value; v.country = cs.value ? cs.options[cs.selectedIndex].text : ''; };
  return { el: h('div', { class: 'pf' }, input, cs), get: () => (v.place.trim() && v.countryCode ? { place: v.place.trim(), region: v.region, countryCode: v.countryCode, country: v.country } : null) };
}

// ======================================================================
// Emergency alert
// ======================================================================
function openEmergency() {
  const text = h('textarea', { rows: 4, maxlength: 300, placeholder: 'What is happening? For example: “Grandfather is in hospital in Asmara. Please call me.”', 'aria-label': 'What is happening?' });
  openModal(h('h3', {}, 'Alert my family'),
    h('div', { class: 'warn-box' }, h('b', {}, 'If someone is in danger, call your local emergency number first.'), h('p', {}, 'This message goes to every relative on Eri-Fam as a notification. Use it for real family emergencies. You can send 2 a day.')),
    text, h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel')),
      h('button', { type: 'button', class: 'danger-solid', onclick: async () => {
        if (text.value.trim().length < 3) return toast('Write what is happening first.');
        if (!confirm('Send this alert to your whole family now?')) return;
        const r = await act(() => api('POST', '/api/emergency', { text: text.value })); if (r) { closeModal(); toast(`Your family has been alerted (${r.told}).`); if (!$('view-family').classList.contains('hidden')) loadFamilyHub(); }
      } }, ic('alert'), h('span', {}, 'Send to my whole family'))));
  text.focus();
}
function alertCard(a, refresh) {
  const reply = k => async () => { const r = await act(() => api('POST', `/api/emergency/${a.id}/reply`, { kind: k })); if (r) { toast('Your reply was sent.'); refresh(); } };
  const label = { safe: 'is safe', help: 'can help', call: 'will call' };
  return h('div', { class: 'card alert-card' + (a.resolved ? ' resolved' : ''), role: 'alert' },
    h('div', { class: 'with-ic' }, ic('alert'), h('b', {}, a.resolved ? 'Closed: all is well' : a.mine ? 'Your family alert' : 'Family alert'), h('small', { class: 'muted', style: 'margin-inline-start:8px' }, agoLabel(a.ts))),
    h('div', { class: 'ac-text', dir: 'auto', 'data-notr': '' }, `${a.mine ? '' : a.by.name + ': '}${a.text}`),
    a.replies.length ? h('small', { class: 'muted' }, a.replies.map(r => `${r.by.name} ${label[r.kind]}`).join(' · ')) : null,
    a.resolved ? null : a.mine ? h('div', { class: 'acts', style: 'justify-content:flex-start' }, h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (await act(() => api('POST', `/api/emergency/${a.id}/resolve`))) { toast('Your family was told everything is all right.'); refresh(); } } }, 'Everything is all right now'))
      : h('div', { class: 'acts', style: 'justify-content:flex-start;flex-wrap:wrap' }, ...['safe', 'help', 'call'].map(k => h('button', { type: 'button', class: 'ghost-btn sm' + (a.myReply === k ? ' on' : ''), onclick: reply(k) }, { safe: 'I am safe', help: 'I can help', call: 'I will call' }[k]))));
}

// ======================================================================
// Announcing a passing
// ======================================================================
async function openAnnounce(personId) {
  const ppl = (await api('GET', '/api/people').catch(() => people || [])).filter(p => !p.claimed && p.status !== 'unknown');
  if (!ppl.length) return toast('Everyone in your tree who is alive already has an account.');
  let pid = personId || ppl[0].id;
  const sel = h('select', { 'aria-label': 'Who has passed away?' }, ...ppl.map(p => h('option', { value: p.id }, p.name + (p.deathYear ? ' †' : ''))));
  sel.value = pid;
  const f = { year: h('input', { type: 'number', inputmode: 'numeric', min: 1900, max: new Date().getFullYear(), placeholder: 'Year', 'aria-label': 'Year they passed away' }), date: h('input', { type: 'date', 'aria-label': 'Date of the funeral' }), time: h('input', { type: 'text', maxlength: 20, placeholder: 'Time, e.g. 10:00', 'aria-label': 'Time of the funeral' }),
    where: h('input', { type: 'text', maxlength: 200, placeholder: 'Place, e.g. the church and town', 'aria-label': 'Place of the funeral' }), stream: h('input', { type: 'url', inputmode: 'url', placeholder: 'Live-stream link (https://…), optional', 'aria-label': 'Live-stream link', dir: 'ltr' }),
    note: h('textarea', { rows: 3, maxlength: 600, placeholder: 'A few words for the family (optional)', 'aria-label': 'A few words for the family' }) };
  const load = async () => { pid = sel.value; const p = ppl.find(x => x.id === pid); f.year.value = p && p.deathYear || ''; const a = await api('GET', `/api/people/${pid}/announcement`).catch(() => null);
    if (a) { f.date.value = a.funeral.date || ''; f.time.value = a.funeral.time || ''; f.where.value = a.funeral.where || ''; f.stream.value = a.streamUrl || ''; f.note.value = a.note || ''; } else for (const k of ['date', 'time', 'where', 'stream', 'note']) f[k].value = ''; };
  sel.onchange = load;
  openModal(h('h3', {}, 'Announce a passing'),
    h('p', { class: 'muted' }, 'Share the sad news with the whole family, with the funeral details and a link for relatives who cannot travel. Only your family sees this.'),
    h('label', {}, 'Who has passed away?'), sel, h('label', {}, 'Year they passed away'), f.year, h('label', {}, 'The funeral'), f.date, f.time, f.where,
    h('label', {}, 'Follow it online'), f.stream, h('p', { class: 'muted' }, 'Start the live stream yourself (for example on YouTube or Facebook) and paste its link. Eri-Fam does not host video.'), f.note,
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel')),
      h('button', { type: 'button', class: 'primary', onclick: async () => {
        const a = await act(() => api('PUT', `/api/people/${pid}/announcement`, { diedYear: f.year.value, date: f.date.value, time: f.time.value, where: f.where.value, streamUrl: f.stream.value, note: f.note.value }));
        if (a) { closeModal(); toast('Shared with your family.'); openAnnouncement(a); }
      } }, 'Share with the family')));
  load();
}
function openAnnouncement(a, after) {
  const fu = a.funeral || {};
  openModal(h('h3', {}, 'In loving memory'),
    h('div', { class: 'ann-head' }, avatar({ name: a.name, avatar: a.photo }, 64), h('div', {}, h('h2', { style: 'margin:0', 'data-notr': '' }, a.name), h('small', { class: 'muted', 'data-notr': '' }, [a.birthYear, a.deathYear].filter(Boolean).join(' – ')))),
    fu.date || fu.where || fu.time ? h('div', { class: 'card', style: 'box-shadow:none' }, h('b', {}, 'The funeral'),
      fu.date ? h('div', { class: 'with-ic' }, ic('calendar'), h('span', { 'data-notr': '' }, dateLabel(fu.date) + (fu.time ? ', ' + fu.time : ''))) : null,
      fu.where ? h('div', { class: 'with-ic' }, ic('pin'), h('span', { dir: 'auto', 'data-notr': '' }, fu.where)) : null) : null,
    a.streamUrl ? h('a', { class: 'btn-like primary', href: a.streamUrl, target: '_blank', rel: 'noopener noreferrer' }, ic('video'), h('span', {}, 'Follow the funeral online')) : null,
    a.note ? h('p', { dir: 'auto', 'data-notr': '' }, a.note) : null,
    h('small', { class: 'muted' }, `Shared by ${a.by.name}`),
    h('div', { class: 'acts', style: 'flex-wrap:wrap' }, h('button', { type: 'button', onclick: closeModal }, 'Close'),
      h('button', { type: 'button', onclick: () => { closeModal(); openAnnounce(a.personId); } }, ic('edit'), h('span', {}, 'Edit details')),
      a.mine ? h('button', { type: 'button', class: 'danger-ghost', onclick: async () => { if (!confirm('Remove this announcement?')) return; if (await act(() => api('DELETE', `/api/people/${a.personId}/announcement`))) { closeModal(); toast('Announcement removed.'); if (after) after(); } } }, 'Remove announcement') : null,
      h('button', { type: 'button', class: 'primary', onclick: () => { closeModal(); openMemorial(a.personId); } }, ic('candle'), h('span', {}, 'Light a candle and write a tribute'))));
}
function annCard(a) {
  const fu = a.funeral || {};
  return h('button', { type: 'button', class: 'card ann-card', onclick: () => openAnnouncement(a, () => loadFamilyHub()) }, ic('candle'),
    h('div', { class: 'grow' }, h('b', { 'data-notr': '' }, a.name), h('small', { class: 'muted', style: 'display:block' }, 'has passed away'), fu.date ? h('small', { class: 'muted', style: 'display:block', 'data-notr': '' }, dateLabel(fu.date) + (fu.where ? ' · ' + fu.where : '')) : null), h('span', { class: 'muted' }, ic('chev')));
}

// the memorial page shows the announcement above the tributes
(function () {
  const om = window.openMemorial; if (!om) return;
  window.openMemorial = async function (id) {
    await om(id);
    try { const a = await api('GET', `/api/people/${id}/announcement`); const body = $('memorial-body'); if (a && body && body.firstChild) body.prepend(annCard(a)); } catch (_) { /* no announcement */ }
  };
})();

// ======================================================================
// Family map: where relatives live, and who is travelling where
// ======================================================================
async function loadDiaspora() {
  const root = $('diaspora-body'); put(root, h('div', { class: 'card skeleton' }));
  const [data, mine] = await Promise.all([api('GET', '/api/diaspora').catch(() => ({ places: [], trips: [] })), api('GET', '/api/me/place').catch(() => ({ place: null, share: false }))]);
  const where = await placeField(mine.place), share = h('input', { type: 'checkbox', id: 'dia-share' }); share.checked = !!mine.share;
  const map = makeWorldMap(), detail = h('div', { class: 'card map-detail', 'aria-live': 'polite' }, h('small', { class: 'muted' }, 'Tap a pin to see who lives there.'));
  const draw = () => {
    map.clear(); const pts = [];
    for (const tr of data.trips) { pts.push([tr.lat, tr.lon]); map.pin(tr.lat, tr.lon, { label: '', color: '#b45309', hollow: true, title: `${tr.by.name}: ${tr.place}`, onclick: () => put(detail,
      h('div', { class: 'with-ic' }, ic('calendar'), h('b', { 'data-notr': '' }, tr.by.name)), h('div', { 'data-notr': '' }, `${tr.place}, ${tr.country}`), h('small', { class: 'muted', 'data-notr': '' }, `${dateLabel(tr.from)} – ${dateLabel(tr.to)}`)) }); }
    for (const g of data.places) { pts.push([g.lat, g.lon]); map.pin(g.lat, g.lon, { label: g.members.length, color: '#0f766e', hollow: g.approx, title: `${g.place}: ${g.members.length}`, onclick: () => put(detail,
      h('b', { 'data-notr': '' }, [g.place, g.country].filter(Boolean).join(', ')), ...g.members.map(m => h('button', { type: 'button', class: 'lnk', style: 'display:block', onclick: () => m.me ? showView('me') : openProfile(m.id), 'data-notr': '' }, m.name + (m.me ? ' (you)' : ''))),
      g.approx ? h('small', { class: 'muted' }, 'Shown in the middle of the country.') : null) }); }
    map.fit(pts);
  };
  const tripWhere = await placeField(null), from = h('input', { type: 'date', 'aria-label': 'From' }), to = h('input', { type: 'date', 'aria-label': 'To' });
  const refresh = () => loadDiaspora();
  put(root, h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Family map'), h('p', { class: 'muted' }, 'Where your relatives live around the world. Only your family can see this, and only the city.'))),
    h('div', { class: 'card map-card' }, map.el), detail,
    h('div', { class: 'card' }, h('h3', {}, 'Where do you live?'), where.el,
      h('label', { class: 'check', for: 'dia-share' }, share, h('span', {}, 'Show my city to my family on this map')),
      h('div', { class: 'acts', style: 'justify-content:flex-start' }, h('button', { type: 'button', class: 'primary', onclick: async () => { const p = where.get(); if (!p) return toast('Choose your town and country.'); if (await act(() => api('PUT', '/api/me/place', { ...p, share: share.checked }))) { toast('Saved.'); refresh(); } } }, 'Save'),
        mine.place ? h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (await act(() => api('PUT', '/api/me/place', { place: '' }))) refresh(); } }, 'Remove my city') : null)),
    h('div', { class: 'card' }, h('h3', {}, 'Family near me'), h('p', { class: 'muted' }, 'Going somewhere? Tell your family. Relatives who live near that place are told.'),
      ...data.trips.map(tr => h('div', { class: 'mini' }, h('div', { class: 'grow' }, h('b', { 'data-notr': '' }, `${tr.by.name} · ${tr.place}, ${tr.country}`), h('small', { class: 'muted', style: 'display:block', 'data-notr': '' }, `${dateLabel(tr.from)} – ${dateLabel(tr.to)}`)),
        tr.mine ? h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { if (await act(() => api('DELETE', `/api/trips/${tr.id}`))) refresh(); } }, 'Remove') : null)),
      data.trips.length ? null : h('p', { class: 'muted' }, 'No trips planned.'),
      h('h4', {}, 'I am travelling'), tripWhere.el, h('div', { class: 'jr-y' }, from, to),
      h('div', { class: 'acts', style: 'justify-content:flex-start' }, h('button', { type: 'button', class: 'primary', onclick: async () => {
        const p = tripWhere.get(); if (!p) return toast('Choose the town you are going to.'); if (!from.value || !to.value) return toast('Choose the dates.');
        const r = await act(() => api('POST', '/api/trips', { ...p, from: from.value, to: to.value })); if (r) { toast(r.told ? `Added. ${r.told} nearby ${r.told === 1 ? 'relative was' : 'relatives were'} told.` : 'Added to the family map.'); refresh(); } } }, 'Add trip'))));
  draw();
}

function initV16() {
  if (initV16.done) return; initV16.done = true;
  VIEWS.push('diaspora'); TAB_OF.diaspora = 'family';
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'diaspora') loadDiaspora(); };
}
