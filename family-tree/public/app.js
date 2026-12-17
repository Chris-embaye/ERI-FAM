'use strict';
// Core: helpers, auth (login / sign up / forgot / reset / verify), boot, family-tree view.
const $ = id => document.getElementById(id);
const api = async (method, url, body) => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong.'); e.status = r.status; throw e; }
  return data;
};
// tiny DOM builder (text is always inserted as text, never HTML)
const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const k in props) {
    if (k === 'class') n.className = props[k];
    else if (k.startsWith('on')) n[k] = props[k];
    else if (props[k] !== false && props[k] != null) n.setAttribute(k, props[k]);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return n;
};
// line icons come from the sprite in index.html: ic('tree'), setBtn(button, 'link', 'Label')
const SVGNS = 'http://www.w3.org/2000/svg';
const ic = (name, cls = '') => {
  const s = document.createElementNS(SVGNS, 'svg'), u = document.createElementNS(SVGNS, 'use');
  s.setAttribute('class', 'i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
  u.setAttribute('href', '#i-' + name); s.append(u); return s;
};
const setBtn = (btn, icon, text) => btn.replaceChildren(ic(icon), h('span', {}, text));
const years = (a, b) => (a || b) ? `${a || '?'}–${b || 'now'}` : '';
const when = ts => fmtDate(ts, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const ago = ts => {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return t('just_now'); if (s < 3600) return Math.floor(s / 60) + t('u_m'); if (s < 86400) return Math.floor(s / 3600) + t('u_h');
  if (s < 7 * 86400) return Math.floor(s / 86400) + t('u_d'); return fmtDate(ts, { month: 'short', day: 'numeric', year: 'numeric' });
};
const act = async (fn, errBox) => { try { return await fn(); } catch (e) { if (errBox) errBox.textContent = e.message; else alert(e.message); } };
function avatar(u, size = 40) {
  const hue = [...(u && u.name || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const s = h('span', { class: 'av', style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px;background:hsl(${hue} 55% 45%)` });
  if (u && u.avatar) s.append(h('img', { src: u.avatar, alt: '' }));
  else s.append((u && u.name || '?').trim().charAt(0).toUpperCase());
  return s;
}

let me = null, people = [], selectedId = null, mode = 'edit' /* edit | add */, addRel = null;
let view = { x: 0, y: 0, k: 1 };
const path = location.pathname;
const inviteToken = (path.match(/^\/join\/([a-f0-9]+)/) || [])[1] || null;
const resetToken = (path.match(/^\/reset\/([a-f0-9]+)/) || [])[1] || null;
const verifyToken = (path.match(/^\/verify\/([a-f0-9]+)/) || [])[1] || null;

// ---------- auth ----------
let authMode = inviteToken ? 'signup' : resetToken ? 'reset' : 'login'; // login | signup | forgot | reset
function renderAuthMode() {
  const m = authMode;
  $('auth-title').textContent = { login: t('login'), signup: t('create'), forgot: t('forgot'), reset: t('set_pw') }[m];
  $('f-name').classList.toggle('hidden', m !== 'signup');
  $('f-email').classList.toggle('hidden', m === 'reset');
  $('f-email').required = m !== 'reset';
  $('f-password').classList.toggle('hidden', m === 'forgot');
  $('f-password').placeholder = t(m === 'reset' ? 'new_password_ph' : 'password_ph');
  $('f-password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('signup-extra').classList.toggle('hidden', m !== 'signup' || !!inviteToken);
  $('forgot-link').classList.toggle('hidden', m !== 'login');
  $('auth-submit').textContent = { login: t('login'), signup: inviteToken ? 'Join the family tree' : t('create'), forgot: t('send_reset'), reset: t('set_pw') }[m];
  $('auth-toggle').textContent = m === 'login' ? t('new_account') : t('back_login');
  $('auth-toggle').classList.toggle('hidden', m === 'reset' && false);
  $('legal').classList.toggle('hidden', m !== 'signup');
  $('auth-error').textContent = ''; $('auth-info').textContent = '';
}
$('auth-toggle').onclick = e => { e.preventDefault(); authMode = authMode === 'login' ? 'signup' : 'login'; if (resetToken || verifyToken) history.replaceState(null, '', '/'); renderAuthMode(); };
$('forgot-link').onclick = e => { e.preventDefault(); authMode = 'forgot'; renderAuthMode(); };
$('auth-form').onsubmit = async e => {
  e.preventDefault();
  $('auth-error').textContent = ''; $('auth-info').textContent = '';
  try {
    if (authMode === 'signup') {
      await api('POST', '/api/signup', { name: $('f-name').value, email: $('f-email').value, password: $('f-password').value,
        birthYear: $('f-birth').value, gender: $('f-gender').value, invite: inviteToken });
      if (inviteToken) history.replaceState(null, '', '/');
      await boot();
    } else if (authMode === 'login') {
      await api('POST', '/api/login', { email: $('f-email').value, password: $('f-password').value });
      await boot();
    } else if (authMode === 'forgot') {
      await api('POST', '/api/forgot', { email: $('f-email').value });
      $('auth-info').textContent = 'If that email has an account, a reset link is on its way.';
    } else {
      await api('POST', '/api/reset', { token: resetToken, password: $('f-password').value });
      history.replaceState(null, '', '/'); authMode = 'login'; renderAuthMode();
      $('auth-info').textContent = 'Password updated. Please log in.';
    }
  } catch (err) { $('auth-error').textContent = err.message; }
};
$('logout').onclick = async () => { if (typeof dropPush === 'function') await dropPush(); await api('POST', '/api/logout'); location.href = '/'; };

// ---------- boot ----------
async function boot() {
  if (verifyToken) {
    const ok = await api('POST', '/api/verify', { token: verifyToken }).then(() => true, () => false);
    history.replaceState(null, '', '/');
    sessionStorage.setItem('flash', ok ? 'Email verified — thank you!' : 'That verification link is invalid or expired.');
  }
  try { me = await api('GET', '/api/me'); } catch { me = null; }
  applyI18n();
  if (!me) {
    $('app').classList.add('hidden'); $('auth').classList.remove('hidden');
    if (inviteToken) {
      try {
        const info = await api('GET', '/api/invite-info/' + inviteToken);
        $('invite-note').textContent = `${info.inviterName} invited you to join the family tree as ${info.personName}.`;
        $('invite-note').classList.remove('hidden');
        $('f-name').value = info.personName;
      } catch (err) { $('invite-note').textContent = err.message; $('invite-note').classList.remove('hidden'); }
    }
    renderAuthMode();
    const flash = sessionStorage.getItem('flash'); if (flash) { $('auth-info').textContent = flash; sessionStorage.removeItem('flash'); }
    return;
  }
  $('auth').classList.add('hidden'); $('app').classList.remove('hidden');
  await loadPeople();
  selectedId = me.personId;
  if (window.initExtras) initExtras();
}
async function loadPeople() {
  people = await api('GET', '/api/people');
  $('count').textContent = people.length + (people.length === 1 ? ' person' : ' people');
  draw();
}

// ---------- tree layout ----------
const NW = 150, NH = 52, GX = 28, GY = 110;
function layout() {
  const byId = new Map(people.map(p => [p.id, p]));
  const gen = new Map();
  people.forEach(p => gen.set(p.id, 0));
  for (let i = 0; i < people.length + 2; i++) {
    let changed = false;
    for (const p of people) {
      let g = gen.get(p.id);
      for (const pid of [p.fatherId, p.motherId]) if (pid && byId.has(pid)) g = Math.max(g, gen.get(pid) + 1);
      if (p.spouseId && byId.has(p.spouseId)) g = Math.max(g, gen.get(p.spouseId));
      if (g !== gen.get(p.id)) { gen.set(p.id, g); changed = true; }
    }
    if (!changed) break;
  }
  const maxGen = Math.max(0, ...gen.values());
  const pos = new Map();
  for (let g = 0; g <= maxGen; g++) {
    const row = people.filter(p => gen.get(p.id) === g);
    const desired = p => {
      const xs = [p.fatherId, p.motherId].filter(id => pos.has(id)).map(id => pos.get(id).x);
      return xs.length ? xs.reduce((a, b) => a + b) / xs.length : null;
    };
    const seen = new Set(), units = [];
    row.sort((a, b) => (a.birthYear || 9999) - (b.birthYear || 9999) || a.name.localeCompare(b.name));
    for (const p of row) {
      if (seen.has(p.id)) continue;
      const sp = p.spouseId && byId.get(p.spouseId);
      const members = sp && gen.get(sp.id) === g && !seen.has(sp.id) ? (p.gender === 'female' && sp.gender !== 'female' ? [sp, p] : [p, sp]) : [p];
      members.forEach(m => seen.add(m.id));
      const ds = members.map(desired).filter(d => d != null);
      units.push({ members, want: ds.length ? ds.reduce((a, b) => a + b) / ds.length : null });
    }
    const withWant = units.filter(u => u.want != null).sort((a, b) => a.want - b.want);
    const without = units.filter(u => u.want == null);
    let cursor = -Infinity;
    for (const u of [...withWant, ...without]) {
      const w = u.members.length * NW + (u.members.length - 1) * 16;
      let left = (u.want != null ? u.want : cursor === -Infinity ? 0 : cursor + GX) - w / 2;
      if (left < cursor + GX) left = cursor + GX;
      if (cursor === -Infinity) left = u.want != null ? left : 0;
      u.members.forEach((m, i) => pos.set(m.id, { x: left + NW / 2 + i * (NW + 16), y: g * (NH + GY) }));
      cursor = left + w;
    }
  }
  return { pos, byId };
}

// ---------- tree drawing ----------
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  return n;
};
const shortName = n => (n.length > 20 ? n.slice(0, 19) + '…' : n);
function draw() {
  const svg = $('svg'); svg.replaceChildren();
  $('empty').classList.toggle('hidden', people.length > 0);
  if (!me) return;
  const root = el('g', { id: 'root' }); svg.appendChild(root);
  const { pos, byId } = layout();
  const links = el('g'), nodes = el('g'); root.append(links, nodes);
  for (const p of people) {
    const c = pos.get(p.id);
    if (p.spouseId && byId.has(p.spouseId) && p.id < p.spouseId) {
      const s = pos.get(p.spouseId);
      if (s.y === c.y) links.appendChild(el('line', { class: 'link spouse', x1: Math.min(c.x, s.x) + NW / 2, x2: Math.max(c.x, s.x) - NW / 2, y1: c.y, y2: c.y }));
    }
    const parents = [p.fatherId, p.motherId].filter(id => id && pos.has(id)).map(id => pos.get(id));
    if (parents.length) {
      const px = parents.reduce((a, b) => a + b.x, 0) / parents.length;
      const py = parents[0].y + NH / 2, cy = c.y - NH / 2, my = (py + cy) / 2;
      links.appendChild(el('path', { class: 'link', d: `M${px},${py} V${my} H${c.x} V${cy}` }));
    }
  }
  for (const p of people) {
    const c = pos.get(p.id);
    const g = el('g', { class: 'node' + (p.gender === 'female' ? ' female' : '') + (p.id === selectedId ? ' sel' : '') + (p.id === me.personId ? ' me' : ''), transform: `translate(${c.x - NW / 2},${c.y - NH / 2})` });
    g.appendChild(el('rect', { width: NW, height: NH }));
    g.appendChild(el('rect', { class: 'accent', x: 14, y: 0, width: NW - 28, height: 3, rx: 1.5 }));
    g.appendChild(el('text', { x: NW / 2, y: 22 }, shortName(p.name)));
    const yrs = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim();
    // the years are wrapped in a bidi isolate so "1925 – 2001" keeps its order inside right-to-left text
    g.appendChild(el('text', { class: 'sub', x: NW / 2, y: 40 }, (p.id === me.personId ? t('you') + (yrs ? ' · ' : '') : '') + (yrs ? '\u2066' + yrs + '\u2069' : '')));
    g.addEventListener('click', ev => { ev.stopPropagation(); select(p.id); });
    nodes.appendChild(g);
  }
  applyView();
  svg._pos = pos;
}
function applyView() { const r = $('root'); if (r) r.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); }
function fit() {
  const pos = $('svg')._pos; if (!pos || !pos.size) return;
  const W = $('canvas').clientWidth, H = $('canvas').clientHeight;
  if (!W || !H) return;
  const xs = [...pos.values()].map(p => p.x), ys = [...pos.values()].map(p => p.y);
  const minX = Math.min(...xs) - NW / 2, maxX = Math.max(...xs) + NW / 2, minY = Math.min(...ys) - NH / 2, maxY = Math.max(...ys) + NH / 2;
  const padX = 40, padTop = 70, padBottom = 40;
  const k = Math.min(1.2, (W - padX * 2) / (maxX - minX), (H - padTop - padBottom) / (maxY - minY));
  view = { k, x: (W - (maxX - minX) * k) / 2 - minX * k, y: padTop + (H - padTop - padBottom - (maxY - minY) * k) / 2 - minY * k };
  applyView();
}
$('fit').onclick = fit;

// standalone SVG (explicit colours) for image download / printing
function treeSvgString() {
  const { pos, byId } = layout();
  const xs = [...pos.values()].map(p => p.x), ys = [...pos.values()].map(p => p.y);
  const pad = 30, minX = Math.min(...xs) - NW / 2 - pad, minY = Math.min(...ys) - NH / 2 - pad;
  const W = Math.max(...xs) + NW / 2 + pad - minX, H = Math.max(...ys) + NH / 2 + pad - minY + 24;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${minX} ${minY} ${W} ${H}" font-family="system-ui,Arial,sans-serif"><rect x="${minX}" y="${minY}" width="${W}" height="${H}" fill="#fff"/>`;
  for (const p of people) {
    const c = pos.get(p.id);
    if (p.spouseId && byId.has(p.spouseId) && p.id < p.spouseId) { const s = pos.get(p.spouseId); out += `<line x1="${Math.min(c.x, s.x) + NW / 2}" x2="${Math.max(c.x, s.x) - NW / 2}" y1="${c.y}" y2="${c.y}" stroke="#B5547A" stroke-width="2"/>`; }
    const parents = [p.fatherId, p.motherId].filter(id => id && pos.has(id)).map(id => pos.get(id));
    if (parents.length) { const px = parents.reduce((a, b) => a + b.x, 0) / parents.length, py = parents[0].y + NH / 2, cy = c.y - NH / 2, my = (py + cy) / 2; out += `<path d="M${px},${py} V${my} H${c.x} V${cy}" stroke="#8a8d91" stroke-width="1.5" fill="none"/>`; }
  }
  for (const p of people) {
    const c = pos.get(p.id), yrs = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim();
    out += `<rect x="${c.x - NW / 2}" y="${c.y - NH / 2}" width="${NW}" height="${NH}" rx="10" fill="#fff" stroke="${p.gender === 'female' ? '#B5547A' : '#0B6E5B'}" stroke-width="1.5"/>`
      + `<text x="${c.x}" y="${c.y - 4}" text-anchor="middle" font-size="13" fill="#0F1F2E">${esc(shortName(p.name))}</text>`
      + `<text x="${c.x}" y="${c.y + 14}" text-anchor="middle" font-size="11" fill="#5B6B7B">${esc(yrs)}</text>`;
  }
  return out + `<text x="${minX + W - 12}" y="${minY + H - 10}" text-anchor="end" font-size="10" fill="#8a8d91">Eri-Fam family tree</text></svg>`;
}
$('dl-img').onclick = () => {
  if (!people.length) return;
  const svg = treeSvgString();
  const img = new Image();
  img.onload = () => {
    const k = 2, c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0);
    c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'family-tree.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
$('print-tree').onclick = () => {
  if (!people.length) return;
  const pa = $('print-area');
  pa.replaceChildren(); pa.insertAdjacentHTML('afterbegin', treeSvgString()); // our own generated SVG, text escaped
  const s = pa.firstChild; s.removeAttribute('width'); s.removeAttribute('height'); s.style.width = '100%'; s.style.height = '100%';
  window.print();
};

// pan + zoom
const cv = $('canvas');
let drag = null;
cv.addEventListener('pointerdown', e => { if (e.target.closest('.toolbar')) return; drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; });
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) cv.classList.add('drag');
  view.x = drag.vx + dx; view.y = drag.vy + dy; applyView();
});
window.addEventListener('pointerup', () => { drag = null; cv.classList.remove('drag'); });
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const nk = Math.min(3, Math.max(0.2, view.k * (e.deltaY < 0 ? 1.1 : 0.9)));
  view.x = mx - (mx - view.x) * (nk / view.k); view.y = my - (my - view.y) * (nk / view.k); view.k = nk; applyView();
}, { passive: false });

// ---------- side panel ----------
let panelFor = null;
function select(id) { selectedId = id; mode = 'edit'; addRel = null; draw(); renderPanel(); }
function renderPanel() {
  const p = people.find(x => x.id === selectedId);
  $('panel').classList.toggle('hidden', !p);
  if (!p) return;
  if (panelFor !== p.id) { $('panel').scrollTop = 0; panelFor = p.id; }
  $('p-title').textContent = p.name;
  $('p-meta').textContent = [p.birthYear && t('born_l') + ' ' + p.birthYear, p.deathYear && t('died_l') + ' ' + p.deathYear, p.birthPlace].filter(Boolean).join(' · ');
  const badge = $('p-badge'); badge.replaceChildren();
  badge.append(h('span', { class: 'badge' + (p.claimed ? ' on' : '') }, p.id === me.personId ? 'This is you' : p.claimed ? 'Has an account' : 'No account yet'));

  const rel = $('p-rel');
  rel.classList.add('hidden');
  if (p.id !== me.personId) {
    api('GET', `/api/relationship?a=${me.personId}&b=${p.id}`).then(r => {
      if (selectedId !== p.id || !r.label) return;
      rel.textContent = r.kind === 'inlaw' ? r.label.charAt(0).toUpperCase() + r.label.slice(1) : `Your ${r.label}`;
      rel.classList.remove('hidden');
    }).catch(() => {});
  }

  const adding = mode === 'add';
  $('form-title').textContent = adding ? `Add a ${addRel} for ${p.name}` : 'Edit details';
  $('pf-cancel').classList.toggle('hidden', !adding);
  $('pf-save').textContent = adding ? 'Add to tree' : t('save');
  const src = adding ? { name: '', gender: addRel === 'spouse' ? (p.gender === 'female' ? 'male' : p.gender === 'male' ? 'female' : '') : '', birthYear: '', deathYear: '', birthPlace: '', notes: '' } : p;
  $('pf-name').value = src.name; $('pf-gender').value = src.gender || '';
  $('pf-birth').value = src.birthYear || ''; $('pf-death').value = src.deathYear || '';
  $('pf-place').value = src.birthPlace || ''; $('pf-notes').value = src.notes || '';
  $('pf-bmonth').value = src.birthMonth || ''; $('pf-bday').value = src.birthDay || '';
  const readOnly = !adding && p.claimed && p.id !== me.personId; // people with accounts edit their own details
  document.querySelectorAll('#person-form input,#person-form select,#person-form textarea,#pf-save').forEach(n => { n.disabled = readOnly; });
  if (readOnly) $('pf-error').textContent = `${p.name} has an account — only they can edit these details.`;
  if (!readOnly) $('pf-error').textContent = '';
  $('invite-box').classList.toggle('hidden', p.claimed || adding);
  $('invite-link').classList.add('hidden'); $('share-row').classList.add('hidden');
  setBtn($('invite-btn'), 'link', 'Invite to join the tree');
  $('delete-btn').classList.toggle('hidden', p.claimed || adding);
  if (adding) $('pf-name').focus();
  if (window.renderMemories) renderMemories(p, adding);
}
$('panel-close').onclick = () => { selectedId = null; draw(); renderPanel(); };
document.querySelectorAll('[data-rel]').forEach(btn => btn.onclick = () => { mode = 'add'; addRel = btn.dataset.rel; renderPanel(); });
$('pf-cancel').onclick = () => { mode = 'edit'; addRel = null; renderPanel(); };
$('person-form').onsubmit = async e => {
  e.preventDefault();
  const data = { name: $('pf-name').value, gender: $('pf-gender').value, birthYear: $('pf-birth').value, deathYear: $('pf-death').value, birthPlace: $('pf-place').value, notes: $('pf-notes').value,
    birthMonth: $('pf-bmonth').value, birthDay: $('pf-bday').value };
  try {
    if (mode === 'add') {
      const created = await api('POST', '/api/people', { ...data, relation: addRel, anchorId: selectedId });
      await loadPeople(); select(created.id); fit();
      if (window.refreshSummary) refreshSummary();
    } else {
      await api('PUT', '/api/people/' + selectedId, data);
      await loadPeople(); renderPanel();
    }
  } catch (err) { $('pf-error').textContent = err.message; }
};
$('delete-btn').onclick = async () => {
  const p = people.find(x => x.id === selectedId);
  if (!p || !confirm(`Delete ${p.name} from the tree?`)) return;
  try { await api('DELETE', '/api/people/' + p.id); selectedId = me.personId; await loadPeople(); select(me.personId); }
  catch (err) { $('pf-error').textContent = err.message; }
};
$('invite-btn').onclick = async () => {
  try {
    const { token } = await api('POST', `/api/people/${selectedId}/invite`);
    const link = `${location.origin}/join/${token}`;
    const inp = $('invite-link'); inp.value = link; inp.classList.remove('hidden');
    try { await navigator.clipboard.writeText(link); setBtn($('invite-btn'), 'check', 'Link copied'); } catch { inp.select(); }
    const p = people.find(x => x.id === selectedId), msg = inviteMessage(p, link);
    $('share-row').classList.remove('hidden');
    $('wa-btn').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    $('share-btn').classList.toggle('hidden', !navigator.share);
    $('share-btn').onclick = () => navigator.share({ title: 'Eri-Fam', text: msg, url: link }).catch(() => {});
  } catch (err) { $('pf-error').textContent = err.message; }
};

// birthday month/day pickers
(function fillBirthdaySelects() {
  const months = ['Month', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  $('pf-bmonth').replaceChildren(...months.map((m, i) => h('option', { value: i || '' }, m)));
  $('pf-bday').replaceChildren(h('option', { value: '' }, 'Day'), ...Array.from({ length: 31 }, (_, i) => h('option', { value: i + 1 }, String(i + 1))));
})();
const inviteMessage = (p, link) => `Hi${p ? ' ' + p.name.split(' ')[0] : ''}! I added you to our family tree on Eri-Fam 🌳 — see everyone and join here: ${link}`;

window.addEventListener('resize', () => { if (!$('view-tree').classList.contains('hidden')) fit(); });
// language picker on the sign-in screen
document.querySelectorAll('.lang-select').forEach(s => s.addEventListener('change', e => setLang(e.target.value)));
window.onLangChange = () => { if (!me) renderAuthMode(); else { if (people.length) { draw(); renderPanel(); } if (window.refreshAll) refreshAll(); } };
applyI18n();
boot();

// installable app (PWA) + offline shell
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
let installEvent = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if ($('m-install')) $('m-install').classList.remove('hidden'); });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
