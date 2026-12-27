'use strict';
// Memory keeping: family stories (guided voice interviews with hand-typed transcripts) and the migration map.

const MAP_COLORS = ['#0f766e', '#b45309', '#7c3aed', '#be123c', '#1d4ed8', '#4d7c0f', '#c2410c', '#0e7490', '#a21caf', '#475569'];
const mins = s => s < 60 ? `${Math.max(1, Math.round(s))} sec` : `${Math.round(s / 60)} min`;
const nAnswers = n => `${n} ${n === 1 ? 'answer' : 'answers'}`;
const T = s => (window.trString && trString(s)) || s;   // for text that leaves the screen (print, download)
const dirOf = lang => lang === 'ar' ? 'rtl' : 'ltr';

// ======================================================================
// A zoomable world map (also used by the diaspora map): drag to move, wheel or pinch to zoom
// ======================================================================
function makeWorldMap() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); kids.forEach(c => c && n.append(c)); return n; };
  const svg = el('svg', { class: 'wmap-svg', role: 'img', 'aria-label': 'World map', 'data-notr': '' });
  const grid = el('g', { class: 'wm-grid' });
  for (let lon = 0; lon <= 360; lon += 30) grid.append(el('line', { x1: lon, y1: 0, x2: lon, y2: 180 }));
  for (let lat = 0; lat <= 180; lat += 30) grid.append(el('line', { x1: -720, y1: lat, x2: 1080, y2: lat }));
  const lines = el('g'), marks = el('g');
  svg.append(el('rect', { x: -720, y: -360, width: 1800, height: 900, class: 'wm-sea' }), grid, el('path', { d: WORLD_PATH, class: 'wm-land' }), lines, marks);
  const wrap = h('div', { class: 'wmap' }, svg);
  let vb = { x: 0, y: 0, w: 360 }, scaled = [], moved = false;
  const size = () => ({ W: svg.clientWidth || 1000, H: svg.clientHeight || 560 });
  const clamp = () => {
    const { W, H } = size(); vb.w = Math.max(6, Math.min(360, vb.w));
    const hh = vb.w * H / W;
    vb.x = vb.w >= 360 ? 0 : Math.max(0, Math.min(360 - vb.w, vb.x));
    vb.y = hh >= 180 ? (180 - hh) / 2 : Math.max(0, Math.min(180 - hh, vb.y));
  };
  const apply = () => {
    clamp(); const { W, H } = size(), k = vb.w / W;
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.w * H / W}`);
    for (const s of scaled) s.node.setAttribute('transform', `translate(${s.x} ${s.y})${s.rot ? ` rotate(${s.rot})` : ''} scale(${k})`);
  };
  const toXY = (lat, lon) => [lon + 180, 90 - lat];
  function zoom(f, cx, cy) {
    const { W, H } = size(); if (cx == null) { cx = vb.x + vb.w / 2; cy = vb.y + vb.w * H / W / 2; }
    const nw = Math.max(6, Math.min(360, vb.w / f)), r = nw / vb.w;
    vb.x = cx - (cx - vb.x) * r; vb.y = cy - (cy - vb.y) * r; vb.w = nw; apply();
  }
  // dragging and pinching
  const ptrs = new Map(); let pinch = 0;
  svg.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  svg.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const { W, H } = size(), k = vb.w / W;
    if (ptrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) { if (!moved && Math.hypot(dx, dy) < 3 && !svg.hasPointerCapture(e.pointerId)) return; moved = true; try { svg.setPointerCapture(e.pointerId); } catch (_) {} }
      vb.x -= dx * k; vb.y -= dy * k; p.x = e.clientX; p.y = e.clientY; apply();
    } else if (ptrs.size === 2) {
      p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch && d) { const r = svg.getBoundingClientRect(); zoom(d / pinch, vb.x + ((a.x + b.x) / 2 - r.left) * k, vb.y + ((a.y + b.y) / 2 - r.top) * k); }
      pinch = d; moved = true;
    }
  });
  const up = e => { ptrs.delete(e.pointerId); pinch = 0; };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(), k = vb.w / size().W; zoom(e.deltaY < 0 ? 1.25 : 0.8, vb.x + (e.clientX - r.left) * k, vb.y + (e.clientY - r.top) * k); }, { passive: false });
  const btn = (label, icon, fn) => h('button', { type: 'button', class: 'wm-btn', 'aria-label': label, title: label, onclick: fn }, icon);
  wrap.append(h('div', { class: 'wm-ctl' }, btn('Zoom in', '+', () => zoom(1.6)), btn('Zoom out', '−', () => zoom(1 / 1.6)), btn('Show everything', ic('fit'), () => api_.fit())));
  const api_ = {
    el: wrap, svg,
    clear() { lines.replaceChildren(); marks.replaceChildren(); scaled = []; },
    // a curved line through points [[lat, lon], ...] with a small arrow in the middle of each leg
    line(points, { color = '#0f766e', dashed = false } = {}) {
      const xy = points.map(p => toXY(p[0], p[1]));
      for (let i = 1; i < xy.length; i++) {
        const [x1, y1] = xy[i - 1], [x2, y2] = xy[i], dx = x2 - x1, dy = y2 - y1, dist = Math.hypot(dx, dy) || 1;
        const mx = (x1 + x2) / 2 - dy / dist * dist * 0.14, my = (y1 + y2) / 2 + dx / dist * dist * 0.14;
        lines.append(el('path', { d: `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`, class: 'wm-line', stroke: color, 'stroke-dasharray': dashed ? '5 4' : null }));
        const tx = 2 * 0.5 * (mx - x1) + 2 * 0.5 * (x2 - mx), ty = 2 * 0.5 * (my - y1) + 2 * 0.5 * (y2 - my);
        const ax = 0.25 * x1 + 0.5 * mx + 0.25 * x2, ay = 0.25 * y1 + 0.5 * my + 0.25 * y2;
        const a = el('path', { d: 'M-5 -4 L5 0 L-5 4 Z', fill: color, class: 'wm-arrow' }); marks.append(a);
        scaled.push({ node: a, x: ax, y: ay, rot: Math.atan2(ty, tx) * 180 / Math.PI });
      }
    },
    // a round pin with a number or small label; onclick runs only for a tap, not the end of a drag
    pin(lat, lon, { label = '', color = '#0f766e', hollow = false, title = '', onclick } = {}) {
      const [x, y] = toXY(lat, lon);
      const g = el('g', { class: 'wm-pin' + (onclick ? ' tap' : ''), tabindex: onclick ? 0 : null, role: onclick ? 'button' : null, 'aria-label': title || null },
        el('circle', { r: 10, fill: hollow ? '#fff' : color, stroke: color, 'stroke-width': 2.5 }),
        label !== '' ? el('text', { y: 4, 'text-anchor': 'middle', fill: hollow ? color : '#fff', class: 'wm-num' }, String(label)) : null,
        title ? el('title', {}, title) : null);
      if (onclick) { g.addEventListener('click', e => { if (moved) return; e.stopPropagation(); onclick(); }); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onclick(); } }); }
      marks.append(g); scaled.push({ node: g, x, y }); return g;
    },
    // show these [[lat, lon], ...] points with some room around them
    fit(points) {
      if (!points || !points.length) { vb = { x: 0, y: 0, w: 360 }; return apply(); }
      const xs = points.map(p => p[1] + 180), ys = points.map(p => 90 - p[0]);
      const { W, H } = size(), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const w = Math.max(30, (maxX - minX) * 1.35, (maxY - minY) * 1.35 * W / H);
      vb = { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - w * H / W / 2, w }; apply();
    },
    refresh: apply,
  };
  new ResizeObserver(() => apply()).observe(svg);
  requestAnimationFrame(apply);
  return api_;
}

// ======================================================================
// Family stories
// ======================================================================
let interviewTarget = null, QBANK = null;
async function questionBank() { if (!QBANK) QBANK = await api('GET', '/api/interview-questions'); return QBANK; }
const LANG_NAMES = { en: 'English', ar: 'العربية', ti: 'ትግርኛ' };

function openInterview(id) { interviewTarget = id; showView('interviews'); }

async function loadInterviews() {
  const root = $('interviews-body');
  if (interviewTarget) { const id = interviewTarget; interviewTarget = null; return renderInterview(id); }
  put(root, h('div', { class: 'card skeleton' }));
  const list = await api('GET', '/api/interviews').catch(() => []);
  put(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Family stories'), h('p', { class: 'muted' }, 'Sit with a grandparent, ask a few questions, and keep their voice for the family.')),
      h('button', { class: 'primary', onclick: openNewInterview }, ic('mic'), h('span', {}, 'New interview'))),
    h('div', { class: 'card story-intro' }, h('b', {}, 'Why record now?'),
      h('p', {}, 'The people who remember the village, the journey and the old songs will not be here forever. A few questions and a phone are enough. You can type out what was said later, together.')),
    ...(list.length ? list.map(iv => h('button', { type: 'button', class: 'card iv-card', onclick: () => renderInterview(iv.id) },
      avatar({ name: iv.person ? iv.person.name : '?', avatar: iv.person && iv.person.photo }, 46),
      h('div', { class: 'grow' }, h('b', {}, iv.person ? iv.person.name : 'Former member'),
        h('small', { class: 'muted', style: 'display:block' }, ...(iv.count ? [nAnswers(iv.count), ' · ', mins(iv.seconds), ' · ', `${iv.transcribed} typed out`] : ['Not started yet'])),
        h('small', { class: 'muted', style: 'display:block' }, `Questions in ${LANG_NAMES[iv.lang]}`, ' · ', `started by ${iv.by.name}`)),
      h('span', { class: 'muted' }, ic('chev')))) : [h('div', { class: 'card empty' }, h('p', { class: 'muted' }, 'No interviews yet. Choose someone in your family and start with the first question.'),
      h('button', { class: 'primary', onclick: openNewInterview }, ic('mic'), h('span', {}, 'Record the first story')))]));
}

async function openNewInterview() {
  const ppl = (await api('GET', '/api/people').catch(() => people || [])).filter(p => p.status !== 'unknown');
  ppl.sort((a, b) => (a.deathYear ? 1 : 0) - (b.deathYear ? 1 : 0) || (a.birthYear || 9999) - (b.birthYear || 9999));
  let lang = LANG === 'ar' || LANG === 'ti' ? LANG : 'en', pid = ppl.length ? ppl[0].id : null;
  const sel = h('select', { 'aria-label': 'Who will you interview?' }, ...ppl.map(p => h('option', { value: p.id }, p.name + (p.birthYear ? ` · ${p.birthYear}` : '') + (p.deathYear ? ' †' : ''))));
  sel.onchange = () => { pid = sel.value; };
  const langs = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Language of the questions' }, ...Object.entries(LANG_NAMES).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === lang), class: k === lang ? 'on' : '', 'data-notr': '',
    onclick: e => { lang = k; langs.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', String(b === e.currentTarget)); }); } }, v)));
  openModal(h('h3', {}, 'New interview'),
    h('p', { class: 'muted' }, 'Pick the person you will talk with, and the language you will read the questions in. They can answer in any language.'),
    h('label', {}, 'Who will you interview?'), sel, h('label', {}, 'Language of the questions'), langs,
    h('p', { class: 'muted' }, 'Ask for permission first. They can skip any question and stop whenever they like.'),
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel')),
      h('button', { type: 'button', class: 'primary', onclick: async () => { const iv = await act(() => api('POST', '/api/interviews', { personId: pid || sel.value, lang })); if (iv) { closeModal(); renderInterview(iv.id); } } }, 'Start')));
  pid = sel.value;
}

async function renderInterview(id) {
  const root = $('interviews-body');
  if ($('view-interviews').classList.contains('hidden')) { interviewTarget = id; return showView('interviews'); }
  const iv = await act(() => api('GET', '/api/interviews/' + id)); if (!iv) return loadInterviews();
  paintInterview(iv);
}
async function paintInterview(iv) {
  const root = $('interviews-body'), bank = await questionBank(), dir = dirOf(iv.lang), lang = iv.lang;
  const byQ = new Map(iv.answers.filter(a => a.qid).map(a => [a.qid, a]));
  const own = iv.answers.filter(a => !a.qid);
  const refresh = r => { if (r) paintInterview(r); };
  const record = (body) => startVoice(async rec => { const r = await act(() => api('POST', `/api/interviews/${iv.id}/answers`, { file: rec.file, dur: rec.dur, ...body })); refresh(r); });
  const answerBox = a => {
    const ta = h('textarea', { rows: 3, dir: 'auto', maxlength: 8000, placeholder: 'Type what was said here (optional). Together, in any language.', 'aria-label': 'What was said, typed out', 'data-notr': '' }, a.transcript || '');
    const save = h('button', { type: 'button', class: 'primary sm hidden', onclick: async () => { const r = await act(() => api('PUT', `/api/interviews/${iv.id}/answers/${a.id}`, { transcript: ta.value })); if (r) { a.transcript = r.transcript; save.classList.add('hidden'); toast('Saved.'); } } }, 'Save text');
    ta.oninput = () => { save.classList.toggle('hidden', ta.value === (a.transcript || '')); };
    return h('div', { class: 'iv-answer' }, h('audio', { controls: 'controls', preload: 'none', src: a.url }),
      h('small', { class: 'muted' }, mins(a.dur), ' · ', `recorded by ${a.by.name}`, ...(a.editedBy ? [' · ', `text by ${a.editedBy}`] : [])), ta,
      h('div', { class: 'acts' }, save, h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { if (!confirm('Remove this recording?')) return; refresh(await act(() => api('DELETE', `/api/interviews/${iv.id}/answers/${a.id}`))); } }, 'Remove')));
  };
  const qRow = (text, a, onRecord) => h('div', { class: 'iv-q' + (a ? ' done' : '') }, h('div', { class: 'qtext', dir, lang, 'data-notr': '' }, text),
    a ? answerBox(a) : h('button', { type: 'button', class: 'ghost-btn sm', onclick: onRecord }, ic('mic'), h('span', {}, 'Record the answer')));
  const mine = h('input', { type: 'text', maxlength: 300, placeholder: 'Or ask your own question…', 'aria-label': 'Your own question', dir });
  put(root,
    h('button', { type: 'button', class: 'lnk back', onclick: loadInterviews }, ic('chev'), h('span', {}, 'All interviews')),
    h('div', { class: 'card' }, h('div', { class: 'row', style: 'gap:12px;align-items:center;flex-wrap:wrap' }, avatar({ name: iv.person ? iv.person.name : '?', avatar: iv.person && iv.person.photo }, 56),
      h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, iv.person ? iv.person.name : 'Former member'),
        h('small', { class: 'muted' }, ...(iv.count ? [nAnswers(iv.count), ' · ', mins(iv.seconds), ' · '] : []), `Questions in ${LANG_NAMES[lang]}`))),
      h('div', { class: 'acts', style: 'justify-content:flex-start;flex-wrap:wrap' },
        iv.count ? h('button', { type: 'button', class: 'primary', onclick: () => openAudiobook(iv) }, ic('mic'), h('span', {}, 'Listen to the story')) : null,
        iv.count ? h('button', { type: 'button', onclick: () => printStory(iv) }, ic('print'), h('span', {}, 'Print or save as PDF')) : null,
        iv.count ? h('button', { type: 'button', onclick: () => downloadStory(iv) }, ic('download'), h('span', {}, 'Download text')) : null,
        iv.mine || (iv.person && iv.person.mine) ? h('button', { type: 'button', class: 'danger-ghost', onclick: async () => { if (!confirm('Delete this whole interview and its recordings?')) return; if (await act(() => api('DELETE', '/api/interviews/' + iv.id))) { toast('Interview deleted.'); loadInterviews(); } } }, 'Delete interview') : null),
      h('p', { class: 'muted' }, 'Read each question aloud and tap record. Ask permission first. They can skip any question and stop whenever they like.')),
    ...bank.map(th => h('div', { class: 'card' }, h('h3', {}, th.title), ...th.questions.map(q => qRow(q[lang], byQ.get(q.id), () => record({ qid: q.id }))))),
    h('div', { class: 'card' }, h('h3', {}, 'Your own questions'), ...own.map(a => qRow(a.q, a, null)),
      h('form', { class: 'row', style: 'gap:8px', onsubmit: e => { e.preventDefault(); const q = mine.value.trim(); if (!q) return; record({ question: q }); } }, mine, h('button', { class: 'ghost-btn' }, ic('mic'), h('span', {}, 'Record')))));
  window.scrollTo({ top: 0 });
}

// play the whole interview from start to end, with the question and the typed text on screen
function openAudiobook(iv) {
  const list = iv.answers.slice(), dir = dirOf(iv.lang); let i = 0;
  const audio = h('audio', { controls: 'controls', preload: 'auto' }), q = h('div', { class: 'qtext big', dir, lang: iv.lang, 'data-notr': '' }), tx = h('div', { class: 'tx', dir: 'auto', 'data-notr': '' }), pos = h('small', { class: 'muted' });
  const go = (n, play) => { i = Math.max(0, Math.min(list.length - 1, n)); const a = list[i]; q.textContent = a.q; tx.textContent = a.transcript || ''; pos.replaceChildren(`${i + 1} of ${list.length}`, ' · ', document.createTextNode(a.by.name)); audio.src = a.url; if (play) audio.play().catch(() => {}); };
  audio.onended = () => { if (i < list.length - 1) go(i + 1, true); };
  const watch = setInterval(() => { if ($('modal').classList.contains('hidden')) { audio.pause(); clearInterval(watch); } }, 500);
  openModal(h('h3', {}, `The story of ${iv.person.name}`), pos, q, audio, tx,
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => go(i - 1, true) }, 'Previous'), h('button', { type: 'button', onclick: () => go(i + 1, true) }, 'Next'), h('button', { type: 'button', class: 'primary', onclick: closeModal }, 'Close')));
  go(0, false);
}
const storyText = iv => [T(`The story of ${iv.person.name}`), T('Recorded in Eri-Fam'), '', ...iv.answers.flatMap(a => [a.q, a.transcript || T('(Not typed out yet. Listen to the recording in Eri-Fam.)'), ''])].join('\n');
function downloadStory(iv) {
  const a = h('a', { href: URL.createObjectURL(new Blob([storyText(iv)], { type: 'text/plain;charset=utf-8' })), download: `story-${iv.person.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.txt` });
  document.body.append(a); a.click(); a.remove();
}
function printStory(iv) {
  const root = h('div', { id: 'story-print', 'data-notr': '', dir: 'auto' }, h('h1', {}, T(`The story of ${iv.person.name}`)), h('p', {}, [T(nAnswers(iv.count)), T(mins(iv.seconds)), T('Recorded in Eri-Fam')].join(' · ')),
    ...iv.answers.map(a => h('section', {}, h('h3', {}, a.q), h('p', {}, a.transcript || T('(Not typed out yet. Listen to the recording in Eri-Fam.)')))));
  document.body.append(root); document.body.classList.add('printing-story'); const done = () => { root.remove(); document.body.classList.remove('printing-story'); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); window.print(); setTimeout(done, 60000);
}

// ======================================================================
// Journeys: the places a person lived or passed through (shown in the tree panel; drawn on the map)
// ======================================================================
let COUNTRIES = null;
async function countryList() { if (!COUNTRIES) COUNTRIES = await api('GET', '/api/countries').catch(() => []); return COUNTRIES; }
const yearsOf = s => s.fromYear ? `${s.fromYear}–${s.toYear || ''}` : s.toYear ? `until ${s.toYear}` : '';
const stopLine = s => [s.place, s.region && s.region !== s.place && s.countryCode === 'ER' ? s.region : '', s.country].filter(Boolean).join(', ');

async function renderJourney(p, adding) {
  const box = $('journey-box'); if (!box) return;
  box.replaceChildren(); box.classList.add('hidden');
  if (adding || p.status === 'unknown') return;
  const id = p.id, r = await api('GET', `/api/people/${id}/journey`).catch(() => null);
  if (!r || selectedId !== id || (r.locked && !r.stops.length)) return;
  const first = p.name.split(' ')[0];
  box.append(h('div', { class: 'journey' }, h('div', { class: 'with-ic' }, ic('globe'), h('b', {}, 'Journey')),
    r.stops.length ? h('ol', { class: 'stops', 'data-notr': '' }, ...r.stops.map(s => h('li', {}, h('span', {}, stopLine(s)), s.fromYear || s.toYear ? h('small', { class: 'muted' }, ' ' + yearsOf(s)) : null))) : h('small', { class: 'muted' }, `Add the places in ${first}’s journey, in order.`),
    r.locked ? h('small', { class: 'muted' }, `Only ${first} can change this.`) : null,
    h('div', { class: 'acts', style: 'justify-content:flex-start;flex-wrap:wrap' },
      r.locked ? null : h('button', { type: 'button', class: 'ghost-btn sm', onclick: () => openJourneyEditor(p, r.stops) }, ic('edit'), h('span', {}, r.stops.length ? 'Edit journey' : 'Add the places')),
      r.stops.length ? h('button', { type: 'button', class: 'ghost-btn sm', onclick: () => openMap(p.id) }, ic('globe'), h('span', {}, 'See on the map')) : null)));
  box.classList.remove('hidden');
}

async function openJourneyEditor(p, stops) {
  const cl = await countryList();
  const rows = stops.map(s => ({ place: s.place, region: s.region, countryCode: s.countryCode, country: s.country, fromYear: s.fromYear || '', toYear: s.toYear || '', note: s.note || '' }));
  const err = h('div', { class: 'error' }), list = h('div', { class: 'jr-list' });
  const paint = () => {
    list.replaceChildren(...rows.map((s, i) => {
      const place = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'Village or town', 'aria-label': `Place ${i + 1}`, value: s.place || '' });
      const cs = h('select', { 'aria-label': `Country of place ${i + 1}` }, h('option', { value: '' }, 'Country…'), ...cl.map(c => h('option', { value: c.code }, c.name)));
      cs.value = s.countryCode || '';
      attachPlaces(place, { fmt: 'name', onPick: r => { s.place = r.name; s.region = r.region || ''; s.countryCode = r.countryCode; s.country = r.country; cs.value = r.countryCode || ''; } });
      place.oninput = () => { s.place = place.value; };
      place.addEventListener('change', () => { s.place = place.value; });
      cs.onchange = () => { s.countryCode = cs.value; s.country = cs.value ? cs.options[cs.selectedIndex].text : ''; };
      const yr = (k, ph) => h('input', { type: 'number', inputmode: 'numeric', min: 1850, max: 2100, placeholder: ph, 'aria-label': `${ph} year, place ${i + 1}`, value: s[k] || '', oninput: e => { s[k] = e.target.value; } });
      const move = d => { const j = i + d; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; paint(); };
      return h('div', { class: 'jr-row' }, h('span', { class: 'jr-n' }, String(i + 1)),
        h('div', { class: 'jr-f' }, place, cs, h('div', { class: 'jr-y' }, yr('fromYear', 'From'), yr('toYear', 'To')),
          h('input', { type: 'text', maxlength: 300, placeholder: 'A note, if you like', 'aria-label': `Note, place ${i + 1}`, value: s.note || '', oninput: e => { s.note = e.target.value; } })),
        h('div', { class: 'jr-b' }, h('button', { type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(-1) }, '↑'), h('button', { type: 'button', 'aria-label': 'Move down', disabled: i === rows.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { type: 'button', 'aria-label': 'Remove this place', onclick: () => { rows.splice(i, 1); paint(); } }, ic('x'))));
    }));
    add.disabled = rows.length >= 20;
  };
  const add = h('button', { type: 'button', class: 'ghost-btn', onclick: () => { rows.push({ place: '', countryCode: '', country: '', fromYear: '', toYear: '', note: '' }); paint(); const last = list.querySelector('.jr-row:last-child input'); if (last) last.focus(); } }, ic('plus'), h('span', {}, 'Add a place'));
  openModal(h('h3', {}, `${p.name.split(' ')[0]}’s journey`),
    h('p', { class: 'muted' }, 'List the places in the order they lived there, from the first to the latest. For example: Keren, Kassala, Tel Aviv, Nashville.'),
    h('p', { class: 'muted' }, 'Only your family can see this. Leave out anything that could put someone at risk, such as names of people who helped or exact routes.'),
    list, add, err,
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel')),
      h('button', { type: 'button', class: 'primary', onclick: async () => {
        err.textContent = '';
        for (const [i, s] of rows.entries()) { if (!String(s.place || '').trim()) { err.textContent = `Place ${i + 1} needs a name.`; return; } if (!s.countryCode) { err.textContent = `Choose the country for ${s.place}.`; return; } }
        const r = await act(() => api('PUT', `/api/people/${p.id}/journey`, { stops: rows.map(s => ({ ...s, fromYear: s.fromYear || null, toYear: s.toYear || null })) }));
        if (r) { closeModal(); toast('Journey saved.'); renderJourney(p, false); }
      } }, 'Save')));
  paint(); if (!rows.length) add.click();
}

// ======================================================================
// Migration map: everyone's journey on one world map
// ======================================================================
let mapFocus = null;
function openMap(personId) { mapFocus = personId || null; showView('map'); }
async function loadMap() {
  const root = $('map-body'); put(root, h('div', { class: 'card skeleton' }));
  const data = await api('GET', '/api/journeys').catch(() => []);
  const focus = mapFocus; mapFocus = null;
  if (!data.length) return put(root, h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Migration map'), h('p', { class: 'muted' }, 'The roads your family walked, from the village to where they live today.'))),
    h('div', { class: 'card empty' }, h('p', {}, 'No journeys yet.'), h('p', { class: 'muted' }, 'Open a relative in the family tree and choose “Add the places”. List where they lived, in order, with the years.'),
      h('button', { class: 'primary', onclick: () => showView('tree') }, ic('tree'), h('span', {}, 'Open the family tree'))));
  const on = new Set(focus && data.some(d => d.personId === focus) ? [focus] : data.map(d => d.personId));
  const map = makeWorldMap(), detail = h('div', { class: 'card map-detail', 'aria-live': 'polite' }, h('small', { class: 'muted' }, 'Tap a place on the map to read its story.'));
  const colorOf = id => MAP_COLORS[data.findIndex(d => d.personId === id) % MAP_COLORS.length];
  const chips = h('div', { class: 'chips' });
  const draw = (refit = true) => {
    map.clear(); const pts = [];
    for (const d of data) {
      if (!on.has(d.personId)) continue;
      const c = colorOf(d.personId), located = d.stops.map((s, i) => ({ ...s, n: i + 1 })).filter(s => s.lat != null);
      map.line(located.map(s => [s.lat, s.lon]), { color: c });
      for (const s of located) {
        pts.push([s.lat, s.lon]);
        map.pin(s.lat, s.lon, { label: s.n, color: c, hollow: s.approx, title: `${d.name}: ${stopLine(s)}`, onclick: () => put(detail,
          h('div', { class: 'with-ic' }, h('span', { class: 'dot', style: `background:${c}` }), h('b', { 'data-notr': '' }, d.name), h('small', { class: 'muted', style: 'margin-inline-start:6px' }, `stop ${s.n} of ${d.stops.length}`)),
          h('div', { class: 'md-place', 'data-notr': '' }, stopLine(s)), s.fromYear || s.toYear ? h('small', { class: 'muted', 'data-notr': '' }, yearsOf(s)) : null,
          s.note ? h('p', { dir: 'auto', 'data-notr': '' }, s.note) : null, s.approx ? h('small', { class: 'muted' }, 'The exact spot is not known, so this is drawn in the middle of the country.') : null) });
      }
    }
    if (refit) map.fit(pts);
  };
  const paintChips = () => chips.replaceChildren(...data.map(d => h('button', { type: 'button', class: 'chip' + (on.has(d.personId) ? ' on' : ''), 'aria-pressed': String(on.has(d.personId)), style: `--c:${colorOf(d.personId)}`,
    onclick: () => { if (on.has(d.personId)) on.delete(d.personId); else on.add(d.personId); paintChips(); draw(); } }, h('span', { class: 'dot' }), h('span', { 'data-notr': '' }, d.name), h('small', {}, String(d.stops.length)))),
    h('button', { type: 'button', class: 'lnk', onclick: () => { data.forEach(d => on.add(d.personId)); paintChips(); draw(); } }, 'Show everyone'));
  put(root, h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Migration map'), h('p', { class: 'muted' }, 'The roads your family walked, from the village to where they live today. Only your family can see this.'))),
    chips, h('div', { class: 'card map-card' }, map.el), detail);
  paintChips(); draw();
}

function initV15() {
  if (initV15.done) return; initV15.done = true;
  VIEWS.push('interviews', 'map'); TAB_OF.interviews = 'family'; TAB_OF.map = 'family';
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'interviews') loadInterviews(); if (v === 'map') loadMap(); };
}
