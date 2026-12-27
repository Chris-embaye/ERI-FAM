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
const shareToken = (path.match(/^\/s\/([a-f0-9]{32})/) || [])[1] || null;
const unsubToken = (path.match(/^\/unsubscribe\/([a-f0-9]+)/) || [])[1] || null;
let shareMode = false;

// a small message at the bottom of the screen, optionally with one action button (used for "Undo")
function toast(text, actionLabel, onAction) {
  let box = document.getElementById('toast');
  if (!box) { box = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  clearTimeout(box._t);
  box.replaceChildren(h('span', {}, text), ...(actionLabel ? [h('button', { type: 'button', onclick: async () => { box.classList.remove('show'); await onAction(); } }, actionLabel)] : []));
  box.classList.add('show');
  box._t = setTimeout(() => box.classList.remove('show'), actionLabel ? 12000 : 4000);
}
// put back something that was deleted or merged (within 30 days)
async function undoTrash(id) {
  try { const r = await api('POST', `/api/trash/${id}/restore`); await loadPeople(); if (r.personId) select(r.personId); toast('Restored.'); if (window.refreshSummary) refreshSummary(); }
  catch (e) { toast(e.message); }
}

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
  $('code-row').classList.toggle('hidden', !(m === 'login' || m === 'signup') || !!inviteToken);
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
        birthYear: $('f-birth').value, gender: $('f-gender').value, invite: inviteToken, lang: LANG });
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
async function bootShared() {
  shareMode = true; document.body.classList.add('share-mode');
  let data;
  try { data = await api('GET', '/api/shared/' + shareToken); } catch (e) {
    $('app').classList.add('hidden'); $('auth').classList.remove('hidden'); $('auth-form').classList.add('hidden');
    $('invite-note').textContent = e.message; $('invite-note').classList.remove('hidden'); applyI18n(); return;
  }
  me = { id: null, personId: null, name: '' }; people = data.people;
  $('auth').classList.add('hidden'); $('app').classList.remove('hidden');
  document.querySelectorAll('#main > .view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-tree'));
  $('share-who').textContent = data.sharedBy;
  applyI18n(); draw(); fit();
}
async function boot() {
  if (shareToken) return bootShared();
  if (unsubToken) {
    const ok = await api('POST', '/api/unsubscribe', { token: unsubToken }).then(() => true, () => false);
    history.replaceState(null, '', '/');
    sessionStorage.setItem('flash', ok ? 'You will no longer get the weekly email.' : 'That unsubscribe link is not valid.');
  }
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
  if (!localStorage.getItem('lang') && me.lang && me.lang !== LANG) setLang(me.lang);
  else if (me.lang !== LANG) api('PUT', '/api/lang', { lang: LANG }).catch(() => {});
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
const NW = 176, NH = 54, GX = 28, GY = 110;

// ----- collapsing branches: hiding someone's descendants keeps big trees readable -----
let collapsed = new Set(JSON.parse(localStorage.getItem('collapsed') || '[]'));
const childrenOf = id => people.filter(p => p.fatherId === id || p.motherId === id);
// You and your own ancestors are never hidden, so you can always see where you are.
function protectedIds() {
  const byId = new Map(people.map(p => [p.id, p])), keep = new Set();
  for (const stack = me ? [me.personId] : []; stack.length;) { const p = byId.get(stack.pop()); if (p && !keep.has(p.id)) { keep.add(p.id); stack.push(p.fatherId, p.motherId); } }
  return keep;
}
// everyone who disappears when the branches under `roots` are collapsed
function hiddenFor(roots, keep = protectedIds()) {
  const hidden = new Set(), byId = new Map(people.map(p => [p.id, p])), stack = [...roots].filter(id => byId.has(id));
  while (stack.length) for (const c of childrenOf(stack.pop())) if (!hidden.has(c.id) && !keep.has(c.id)) { hidden.add(c.id); stack.push(c.id); }
  for (const id of [...hidden]) { // people who married into a hidden branch go with it
    const sp = byId.get(byId.get(id).spouseId);
    if (sp && !hidden.has(sp.id) && !keep.has(sp.id) && ![sp.fatherId, sp.motherId].some(x => x && byId.has(x) && !hidden.has(x))) hidden.add(sp.id);
  }
  return hidden;
}
const hiddenIds = () => hiddenFor(collapsed);
const visiblePeople = () => { const h = hiddenIds(); return people.filter(p => !h.has(p.id)); };
const descendantCount = id => hiddenFor([id]).size;
function toggleBranch(id) {
  const p = people.find(x => x.id === id), ids = [id, p && p.spouseId].filter(Boolean);
  const on = !collapsed.has(id);
  ids.forEach(x => (on ? collapsed.add(x) : collapsed.delete(x)));
  localStorage.setItem('collapsed', JSON.stringify([...collapsed]));
  draw(); fit();
}

function layout(list = visiblePeople()) {
  const people = list; // (shadows the global on purpose: only visible people are laid out)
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
  const vis = visiblePeople(), { pos, byId } = layout(vis);
  const defs = el('defs'); defs.appendChild(el('clipPath', { id: 'avclip' })).appendChild(el('circle', { cx: 28, cy: NH / 2, r: 16 }));
  svg.appendChild(defs);
  const links = el('g'), nodes = el('g'); root.append(links, nodes);
  for (const p of vis) {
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
  svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'Family tree');
  nodeEls = new Map();
  for (const p of vis) {
    const c = pos.get(p.id);
    const yrs0 = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim();
    const g = el('g', { class: 'node' + (p.gender === 'female' ? ' female' : '') + (p.id === selectedId ? ' sel' : '') + (p.id === me.personId ? ' me' : '') + (p.status === 'unknown' ? ' unknown' : p.status === 'missing' ? ' missing' : ''), transform: `translate(${c.x - NW / 2},${c.y - NH / 2})`,
      tabindex: 0, role: 'button', 'data-id': p.id, 'aria-label': [p.name, yrs0, p.id === me.personId ? t('you') : ''].filter(Boolean).join(', ') });
    nodeEls.set(p.id, g);
    g.addEventListener('keydown', ev => nodeKey(ev, p, vis, pos));
    g.appendChild(el('rect', { width: NW, height: NH }));
    g.appendChild(el('rect', { class: 'accent', x: 14, y: 0, width: NW - 28, height: 3, rx: 1.5 }));
    const hue = [...p.name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
    if (p.photo) g.appendChild(el('image', { href: p.photo, x: 12, y: NH / 2 - 16, width: 32, height: 32, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#avclip)' }));
    else {
      g.appendChild(el('circle', { cx: 28, cy: NH / 2, r: 16, fill: `hsl(${hue} 55% 45%)` }));
      g.appendChild(el('text', { class: 'ini', x: 28, y: NH / 2 + 5 }, p.status === 'unknown' ? '?' : [...p.name.trim()][0].toUpperCase()));
    }
    g.appendChild(el('text', { class: 'nm', x: (44 + NW) / 2, y: 22 }, shortName(p.name)));
    const yrs = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim();
    // the years are wrapped in a bidi isolate so "1925 – 2001" keeps its order inside right-to-left text
    g.appendChild(el('text', { class: 'sub', x: (44 + NW) / 2, y: 41 }, (p.id === me.personId ? t('you') + (yrs ? ' · ' : '') : '') + (yrs ? '\u2066' + yrs + '\u2069' : (p.status === 'missing' ? t('Missing') : p.status === 'unknown' ? t('Name unknown') : ''))));
    g.addEventListener('click', ev => {
      ev.stopPropagation();
      if (nodeDragged) return; // the click that ends a drag is not a selection
      const now = Date.now();
      if (!shareMode && lastTap.id === p.id && now - lastTap.t < 450) { lastTap = { id: null, t: 0 }; select(p.id); renameInline(p.id); return; }
      lastTap = { id: p.id, t: now }; select(p.id);
    });
    const kids = shareMode ? 0 : descendantCount(p.id);
    if (kids) { // expand / collapse the branch below this person
      const off = collapsed.has(p.id), tg = el('g', { class: 'toggle' + (off ? ' off' : ''), transform: `translate(${NW / 2},${NH})` });
      tg.appendChild(el('title', {}, off ? 'Show branch' : 'Hide branch'));
      tg.appendChild(el('circle', { r: 10 })); tg.appendChild(el('text', { y: 4 }, off ? '+' + kids : '−'));
      tg.addEventListener('click', ev => { ev.stopPropagation(); toggleBranch(p.id); });
      tg.addEventListener('pointerdown', ev => ev.stopPropagation());
      g.appendChild(tg);
    }
    nodes.appendChild(g);
  }
  svg._pos = pos;
  applyView();
  if (refocus) { refocus = false; const n = nodeEls.get(selectedId); if (n) n.focus({ preventScroll: true }); }
}
// keyboard: Tab to reach the tree, arrows move between relatives, Enter / Space opens a person
let nodeEls = new Map(), refocus = false;
function nodeKey(ev, p, vis, pos) {
  const go = id => { const n = id && nodeEls.get(id); if (n) { ev.preventDefault(); n.focus(); const c = pos.get(id), W = $('canvas').clientWidth, H = $('canvas').clientHeight; const sx = view.x + c.x * view.k, sy = view.y + c.y * view.k; if (sx < 60 || sx > W - 60 || sy < 60 || sy > H - 60) focusPerson(id); } };
  const me0 = pos.get(p.id);
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!shareMode) { refocus = true; select(p.id); } }
  else if (ev.key === 'ArrowUp') go([p.fatherId, p.motherId].find(id => id && pos.has(id)));
  else if (ev.key === 'ArrowDown') { const k = vis.filter(x => (x.fatherId === p.id || x.motherId === p.id) && pos.has(x.id)).sort((a, b) => pos.get(a.id).x - pos.get(b.id).x)[0]; go(k && k.id); }
  else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    const dir = ev.key === 'ArrowLeft' ? -1 : 1, rtl = document.documentElement.dir === 'rtl';
    const row = vis.filter(x => pos.get(x.id) && pos.get(x.id).y === me0.y && (pos.get(x.id).x - me0.x) * dir * (rtl ? 1 : 1) > 0).sort((a, b) => Math.abs(pos.get(a.id).x - me0.x) - Math.abs(pos.get(b.id).x - me0.x));
    go(row[0] && row[0].id);
  }
}
function applyView() { const r = $('root'); if (r) r.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); positionQuick(); }
// the little "+ Parent / + Spouse / + Child / + Sibling" bar that follows the selected person
function positionQuick() {
  const q = $('quick'), pos = $('svg')._pos, c = pos && selectedId && pos.get(selectedId);
  if (!c || mode === 'add' || !me || shareMode) return q.classList.add('hidden');
  q.classList.remove('hidden');
  const W = $('canvas').clientWidth, w = q.offsetWidth || 300;
  q.style.left = Math.max(8, Math.min(W - w - 8, view.x + c.x * view.k - w / 2)) + 'px';
  q.style.top = (view.y + (c.y + NH) * view.k + 20) + 'px';
}
document.querySelectorAll('#quick [data-q]').forEach(b => b.onclick = ev => { ev.stopPropagation(); document.querySelector(`#panel [data-rel="${b.dataset.q}"]`).click(); });
// bring one person to the middle of the screen
function focusPerson(id) {
  const c = $('svg')._pos && $('svg')._pos.get(id); if (!c) return;
  const W = $('canvas').clientWidth, H = $('canvas').clientHeight, k = Math.min(1.2, Math.max(0.8, view.k));
  view = { k, x: W / 2 - c.x * k, y: H / 2 - c.y * k }; applyView();
}
// "Find in tree" box on the toolbar
const tf = $('tree-find'), tfr = $('tree-find-results');
tf.addEventListener('input', () => {
  const q = tf.value.trim().toLowerCase();
  tfr.replaceChildren();
  if (q.length < 1) return tfr.classList.add('hidden');
  const hits = people.filter(p => p.name.toLowerCase().includes(q)).slice(0, 7);
  tfr.classList.toggle('hidden', !hits.length);
  hits.forEach(p => tfr.append(h('button', { type: 'button', class: 'tf-row', onclick: () => {
    tf.value = ''; tfr.classList.add('hidden');
    if (hiddenIds().has(p.id)) { collapsed.clear(); localStorage.setItem('collapsed', '[]'); }
    select(p.id); focusPerson(p.id);
  } }, avatar({ name: p.name, avatar: p.photo }, 26), h('span', {}, p.name), p.birthYear && h('small', {}, p.birthYear))));
});
tf.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = tfr.querySelector('.tf-row'); if (b) b.click(); } });
document.addEventListener('click', e => { if (!e.target.closest('#tree-find, #tree-find-results')) tfr.classList.add('hidden'); });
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

// standalone SVG (explicit colours, photos embedded) for image download / printing
const toDataUrl = async url => {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const b = await r.blob();
    return await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => res(null); f.readAsDataURL(b); });
  } catch { return null; }
};
async function treeSvgString() {
  const vis = visiblePeople(), { pos, byId } = layout(vis);
  const photos = new Map(await Promise.all(vis.filter(p => p.photo).map(async p => [p.id, await toDataUrl(p.photo)])));
  const xs = [...pos.values()].map(p => p.x), ys = [...pos.values()].map(p => p.y);
  const pad = 30, minX = Math.min(...xs) - NW / 2 - pad, minY = Math.min(...ys) - NH / 2 - pad;
  const W = Math.max(...xs) + NW / 2 + pad - minX, H = Math.max(...ys) + NH / 2 + pad - minY + 24;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${minX} ${minY} ${W} ${H}" font-family="system-ui,Arial,sans-serif"><rect x="${minX}" y="${minY}" width="${W}" height="${H}" fill="#fff"/>`;
  for (const p of vis) {
    const c = pos.get(p.id);
    if (p.spouseId && byId.has(p.spouseId) && p.id < p.spouseId) { const s = pos.get(p.spouseId); if (s.y === c.y) out += `<line x1="${Math.min(c.x, s.x) + NW / 2}" x2="${Math.max(c.x, s.x) - NW / 2}" y1="${c.y}" y2="${c.y}" stroke="#B5547A" stroke-width="2"/>`; }
    const parents = [p.fatherId, p.motherId].filter(id => id && pos.has(id)).map(id => pos.get(id));
    if (parents.length) { const px = parents.reduce((a, b) => a + b.x, 0) / parents.length, py = parents[0].y + NH / 2, cy = c.y - NH / 2, my = (py + cy) / 2; out += `<path d="M${px},${py} V${my} H${c.x} V${cy}" stroke="#8a8d91" stroke-width="1.5" fill="none"/>`; }
  }
  let n = 0;
  for (const p of vis) {
    const c = pos.get(p.id), yrs = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim(), col = p.gender === 'female' ? '#B5547A' : '#0B6E5B';
    const left = c.x - NW / 2, top = c.y - NH / 2, ax = left + 28, ay = c.y;
    out += `<rect x="${left}" y="${top}" width="${NW}" height="${NH}" rx="10" fill="#fff" stroke="#D5DCE3" stroke-width="1.5"/><rect x="${left + 14}" y="${top}" width="${NW - 28}" height="3" rx="1.5" fill="${col}"/>`;
    const img = photos.get(p.id);
    if (img) { const id = 'cp' + (n++); out += `<clipPath id="${id}"><circle cx="${ax}" cy="${ay}" r="16"/></clipPath><image href="${img}" x="${ax - 16}" y="${ay - 16}" width="32" height="32" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`; }
    else {
      const hue = [...p.name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
      out += `<circle cx="${ax}" cy="${ay}" r="16" fill="hsl(${hue} 55% 45%)"/><text x="${ax}" y="${ay + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="#fff">${esc([...p.name.trim()][0].toUpperCase())}</text>`;
    }
    const tx = left + (44 + NW) / 2;
    out += `<text x="${tx}" y="${top + 22}" text-anchor="middle" font-size="13" font-weight="600" fill="#0F1F2E">${esc(shortName(p.name))}</text>`
      + `<text x="${tx}" y="${top + 41}" text-anchor="middle" font-size="11" fill="#5B6B7B">${esc(yrs)}</text>`;
  }
  return out + `<text x="${minX + W - 12}" y="${minY + H - 10}" text-anchor="end" font-size="10" fill="#8a8d91">Eri-Fam family tree</text></svg>`;
}
$('dl-img').onclick = async () => {
  if (!people.length) return;
  const btn = $('dl-img'); btn.disabled = true;
  const svg = await treeSvgString();
  const img = new Image();
  img.onload = () => {
    const k = 2, c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0);
    c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'family-tree.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); btn.disabled = false; });
  };
  img.onerror = () => { btn.disabled = false; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
$('print-tree').onclick = async () => {
  if (!people.length) return;
  const pa = $('print-area'), svg = await treeSvgString();
  pa.replaceChildren(); pa.insertAdjacentHTML('afterbegin', svg); // our own generated SVG, text escaped, photos are data: URLs
  const s = pa.firstChild; s.removeAttribute('width'); s.removeAttribute('height'); s.style.width = '100%'; s.style.height = '100%';
  window.print();
};

// pan + zoom
const cv = $('canvas');
let drag = null, nd = null, nodeDragged = false, lastTap = { id: null, t: 0 }, ghost = null;
cv.addEventListener('pointerdown', e => {
  if (e.target.closest('.toolbar') || e.target.closest('#quick')) return;
  const g = !shareMode && e.button === 0 && e.target.closest && e.target.closest('.node');
  if (g && g.dataset.id) { // a person: drag it onto someone to connect them (touch: press and hold first)
    nd = { id: g.dataset.id, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, active: false, touch: e.pointerType !== 'mouse', target: null };
    if (nd.touch) {
      drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      nd.timer = setTimeout(() => { if (nd) { drag = null; cv.classList.remove('drag'); startNodeDrag(); moveGhost(nd.lx, nd.ly); } }, 380);
    }
    return;
  }
  drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
});
function startNodeDrag() {
  if (!nd || nd.active) return;
  const p = people.find(x => x.id === nd.id); if (!p) { nd = null; return; }
  nd.active = true;
  ghost = h('div', { class: 'node-ghost' }, avatar({ name: p.name, avatar: p.photo }, 28), h('span', {}, p.name));
  document.body.append(ghost);
  const n = nodeEls.get(nd.id); if (n) n.classList.add('dragging');
  cv.classList.add('moving');
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (_) {}
}
function moveGhost(x, y) {
  if (!ghost || !nd) return;
  ghost.style.transform = `translate(${x + 14}px,${y + 14}px)`;
  const t = document.elementFromPoint(x, y), g = t && t.closest && t.closest('.node'), id = g && g.dataset.id && g.dataset.id !== nd.id ? g.dataset.id : null;
  if (id !== nd.target) {
    const old = nd.target && nodeEls.get(nd.target); if (old) old.classList.remove('drop');
    nd.target = id; const nw = id && nodeEls.get(id); if (nw) nw.classList.add('drop');
  }
}
function endNodeDrag() {
  if (!nd) return;
  clearTimeout(nd.timer);
  nodeEls.forEach(n => n.classList.remove('dragging', 'drop'));
  if (ghost) ghost.remove(); ghost = null;
  cv.classList.remove('moving'); nd = null;
}
window.addEventListener('pointermove', e => {
  if (nd) {
    nd.lx = e.clientX; nd.ly = e.clientY;
    const d = Math.hypot(e.clientX - nd.x, e.clientY - nd.y);
    if (!nd.active) {
      if (nd.touch) { if (d > 8) { clearTimeout(nd.timer); nd = null; } else return; } // moved before the hold: it is a pan
      else if (d > 5) startNodeDrag();
    }
    if (nd && nd.active) { e.preventDefault(); moveGhost(e.clientX, e.clientY); return; }
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) cv.classList.add('drag');
  view.x = drag.vx + dx; view.y = drag.vy + dy; applyView();
});
window.addEventListener('pointerup', e => {
  if (nd && nd.active) {
    const a = nd.id, b = nd.target; endNodeDrag();
    nodeDragged = true; setTimeout(() => { nodeDragged = false; }, 60);
    if (b) openLinkMenu(a, b, e.clientX, e.clientY);
  } else if (nd) { clearTimeout(nd.timer); nd = null; }
  drag = null; cv.classList.remove('drag');
});
window.addEventListener('pointercancel', () => { endNodeDrag(); drag = null; cv.classList.remove('drag'); });

// ---------- editing the tree: connect, disconnect, rename ----------
const RELS = [['parent', 'Parent of'], ['child', 'Child of'], ['spouse', 'Spouse of'], ['sibling', 'Sibling of']];
async function reloadTree() { await loadPeople(); renderPanel(); }
function undoLinks(before) { return async () => { try { await api('POST', '/api/links/restore', { before }); await reloadTree(); } catch (e) { toast(e.message); } }; }
async function connectPeople(aId, rel, bId) {
  try {
    const r = await api('POST', '/api/links', { personId: aId, relation: rel, targetId: bId });
    localStorage.setItem('hint-dnd', '1'); hideDndHint();
    await reloadTree(); toast('Connected.', 'Undo', undoLinks(r.before));
    return true;
  } catch (e) { toast(e.message); return false; }
}
async function disconnectPeople(a, b) {
  try {
    const r = await api('POST', '/api/unlink', { a, b });
    await reloadTree(); toast('Disconnected.', 'Undo', undoLinks(r.before));
  } catch (e) { toast(e.message); }
}
function closeLinkMenu() { const m = document.getElementById('link-menu'); if (m) m.remove(); document.removeEventListener('keydown', linkMenuKey, true); }
function linkMenuKey(e) { if (e.key === 'Escape') closeLinkMenu(); }
function openLinkMenu(aId, bId, x, y) {
  closeLinkMenu();
  const a = people.find(p => p.id === aId), b = people.find(p => p.id === bId); if (!a || !b) return;
  const menu = h('div', { id: 'link-menu', class: 'link-menu', role: 'menu' },
    h('div', { class: 'lm-title' }, `${a.name} becomes…`),
    ...RELS.map(([rel, label]) => h('button', { type: 'button', role: 'menuitem', onclick: () => { closeLinkMenu(); connectPeople(aId, rel, bId); } }, `${label} ${b.name}`)),
    h('button', { type: 'button', class: 'lm-cancel', onclick: closeLinkMenu }, t('cancel')));
  document.body.append(menu);
  const w = menu.offsetWidth, hh = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(x - 20, innerWidth - w - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y - 10, innerHeight - hh - 8)) + 'px';
  document.addEventListener('keydown', linkMenuKey, true);
  setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!ev.target.closest('#link-menu')) { closeLinkMenu(); } document.removeEventListener('pointerdown', off, true); }, true), 0);
  const first = menu.querySelector('button'); if (first) first.focus();
}
function renameInline(id) {
  const p = people.find(x => x.id === id), n = nodeEls.get(id); if (!p || !n || shareMode) return;
  const r = n.getBoundingClientRect();
  const inp = h('input', { class: 'rename-box', type: 'text', value: p.name, maxlength: '120', 'aria-label': 'Name' });
  inp.style.left = r.left + 'px'; inp.style.top = r.top + r.height * 0.12 + 'px'; inp.style.width = Math.max(r.width, 160) + 'px'; inp.style.height = r.height * 0.76 + 'px';
  document.body.append(inp); inp.focus(); inp.select();
  let done = false;
  const finish = async save => {
    if (done) return; done = true;
    const v = inp.value.trim(); inp.remove();
    if (save && v && v !== p.name) {
      try { await api('PUT', `/api/people/${id}`, { name: v }); localStorage.setItem('hint-dnd', '1'); hideDndHint(); await reloadTree(); } catch (e) { toast(e.message); }
    }
  };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); };
  inp.onblur = () => finish(true);
}
if (localStorage.getItem('hint-dnd')) setTimeout(() => hideDndHint(), 0);
function hideDndHint() { const el = document.getElementById('tree-hint'); if (el) el.classList.add('hidden'); }
// side panel: who this person is directly connected to, with a way to disconnect or add a connection without dragging
function renderLinks(p) {
  let box = $('p-links');
  if (!box) { box = h('div', { id: 'p-links', class: 'plinks' }); $('p-compare').before(box); }
  if (shareMode) { box.replaceChildren(); return; }
  const by = id => id && people.find(x => x.id === id);
  const rows = [];
  const add = (label, q) => { if (q) rows.push(h('div', { class: 'plink' }, h('span', { class: 'muted' }, label), h('button', { class: 'link-btn', type: 'button', onclick: () => select(q.id) }, q.name),
    h('button', { class: 'x-btn', type: 'button', 'aria-label': 'Disconnect', title: 'Disconnect', onclick: () => disconnectPeople(p.id, q.id) }, ic('x')))); };
  add('Father', by(p.fatherId)); add('Mother', by(p.motherId)); add('Spouse', by(p.spouseId));
  people.filter(x => x.fatherId === p.id || x.motherId === p.id).forEach(c => add('Child', c));
  const others = people.filter(x => x.id !== p.id);
  const relSel = h('select', { 'aria-label': 'Relationship' }, ...RELS.map(([v, l]) => h('option', { value: v }, l)));
  const whoSel = h('select', { 'aria-label': 'Person' }, ...others.map(o => h('option', { value: o.id }, o.name)));
  const go = h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (whoSel.value && await connectPeople(p.id, relSel.value, whoSel.value)) renderPanel(); } }, 'Connect');
  box.replaceChildren(h('h4', {}, 'Connections'), ...rows,
    ...(others.length ? [h('div', { class: 'plink-add' }, h('div', { class: 'muted' }, `Connect ${p.name} with…`), h('div', { class: 'row' }, relSel, whoSel, go))] : []));
}
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const nk = Math.min(3, Math.max(0.2, view.k * (e.deltaY < 0 ? 1.1 : 0.9)));
  view.x = mx - (mx - view.x) * (nk / view.k); view.y = my - (my - view.y) * (nk / view.k); view.k = nk; applyView();
}, { passive: false });

// ---------- side panel ----------
let panelFor = null;
function select(id) { if (shareMode) return; selectedId = id; mode = 'edit'; addRel = null; draw(); renderPanel(); }
function renderPanel() {
  const p = people.find(x => x.id === selectedId);
  $('panel').classList.toggle('hidden', !p);
  if (!p) return;
  if (panelFor !== p.id) { $('panel').scrollTop = 0; panelFor = p.id; }
  $('p-title').textContent = p.name;
  $('p-meta').textContent = [p.birthYear && t('born_l') + ' ' + p.birthYear, p.deathYear && t('died_l') + ' ' + p.deathYear, p.birthPlace, [p.village, p.region].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const badge = $('p-badge'); badge.replaceChildren();
  badge.append(h('span', { class: 'badge' + (p.claimed ? ' on' : '') }, p.id === me.personId ? 'This is you' : p.claimed ? 'Has an account' : 'No account yet'));
  // picture: people with their own account use their profile photo; for everyone else you can add one
  const ph = $('p-photo'); ph.replaceChildren(avatar({ name: p.name, avatar: p.photo }, 64));
  if (!p.claimed || p.id === me.personId) {
    if (p.id === me.personId) ph.append(h('span', { class: 'muted' }, 'Your profile photo shows here.'));
    else {
      const f = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden' });
      f.onchange = async () => {
        if (!f.files[0]) return;
        const photo = await shrinkImage(f.files[0], 512);
        if (await act(() => api('PUT', `/api/people/${p.id}/photo`, { photo }))) { await loadPeople(); renderPanel(); }
      };
      ph.append(f, h('button', { class: 'ghost-btn', type: 'button', onclick: () => f.click() }, ic('image'), h('span', {}, p.photo ? 'Change photo' : 'Add photo')),
        ...(p.photo ? [h('button', { class: 'ghost-btn', type: 'button', onclick: async () => { if (await act(() => api('DELETE', `/api/people/${p.id}/photo`))) { await loadPeople(); renderPanel(); } } }, 'Remove')] : []));
    }
  }

  const rel = $('p-rel');
  rel.classList.add('hidden');
  if (p.id !== me.personId) {
    api('GET', `/api/relationship?a=${me.personId}&b=${p.id}`).then(r => {
      if (selectedId !== p.id || !r.label) return;
      rel.textContent = r.kind === 'inlaw' ? r.label.charAt(0).toUpperCase() + r.label.slice(1) : `Your ${r.label}`;
      rel.classList.remove('hidden');
    }).catch(() => {});
  }

  renderCompare(p); renderLinks(p); if (window.renderMissingBox) renderMissingBox(p);
  const adding = mode === 'add';
  $('form-title').textContent = adding ? `Add a ${addRel} for ${p.name}` : 'Edit details';
  $('pf-cancel').classList.toggle('hidden', !adding);
  $('pf-save').textContent = adding ? 'Add to tree' : t('save');
  const src = adding ? { name: '', gender: addRel === 'spouse' ? (p.gender === 'female' ? 'male' : p.gender === 'male' ? 'female' : '') : '', birthYear: '', deathYear: '', birthPlace: '', village: '', region: '', notes: '' } : p;
  $('pf-name').value = src.name; $('pf-gender').value = src.gender || '';
  $('pf-status').value = src.status || 'known'; $('pf-lastplace').value = src.lastSeenPlace || ''; $('pf-lastyear').value = src.lastSeenYear || ''; paintStatusFields();
  $('pf-birth').value = src.birthYear || ''; $('pf-death').value = src.deathYear || '';
  $('pf-place').value = src.birthPlace || ''; $('pf-notes').value = src.notes || '';
  $('pf-village').value = src.village || ''; $('pf-region').value = src.region || '';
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
  if (window.renderVouch) renderVouch(p, adding);
  if (window.renderJourney) renderJourney(p, adding);
  $('invite-code-row').classList.add('hidden');
  positionQuick();
}
// "How are we connected?" — pick anyone in the tree and see how they relate to the selected person
function renderCompare(p) {
  const box = $('p-compare'); box.replaceChildren();
  const others = people.filter(x => x.id !== p.id);
  if (!others.length || mode === 'add') return box.classList.add('hidden');
  box.classList.remove('hidden');
  const sel = h('select', { 'aria-label': 'Compare with…' }, h('option', { value: '' }, 'How are we connected? Pick someone…'), ...others.map(x => h('option', { value: x.id }, x.name)));
  const out = h('div', { class: 'cmp-out', 'aria-live': 'polite' });
  sel.onchange = async () => {
    out.textContent = ''; if (!sel.value) return;
    const q = people.find(x => x.id === sel.value);
    try {
      const r = await api('GET', `/api/relationship?a=${p.id}&b=${q.id}`);
      out.textContent = r.kind === 'none' || !r.label ? `${q.name} and ${p.name} are not related in this tree.`
        : r.kind === 'inlaw' ? `${q.name} is related to ${p.name} by marriage.` : `${q.name} is ${p.name}’s ${r.label}.`;
    } catch (e) { out.textContent = e.message; }
  };
  box.append(sel, out);
}
$('panel-close').onclick = () => { selectedId = null; draw(); renderPanel(); };
document.querySelectorAll('[data-rel]').forEach(btn => btn.onclick = () => { mode = 'add'; addRel = btn.dataset.rel; renderPanel(); });
$('pf-cancel').onclick = () => { mode = 'edit'; addRel = null; renderPanel(); };
function paintStatusFields() { const s = $('pf-status').value; $('pf-missing').classList.toggle('hidden', s !== 'missing'); $('pf-name').required = s !== 'unknown'; $('pf-name').placeholder = s === 'unknown' ? 'Name (leave empty if not known)' : 'Full name'; }
$('pf-status').onchange = paintStatusFields;
$('person-form').onsubmit = async e => {
  e.preventDefault();
  const data = { name: $('pf-name').value, status: $('pf-status').value, lastSeenPlace: $('pf-lastplace').value, lastSeenYear: $('pf-lastyear').value, gender: $('pf-gender').value, birthYear: $('pf-birth').value, deathYear: $('pf-death').value, birthPlace: $('pf-place').value, village: $('pf-village').value, region: $('pf-region').value, notes: $('pf-notes').value,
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
  try {
    const r = await api('DELETE', '/api/people/' + p.id); selectedId = me.personId; await loadPeople(); select(me.personId);
    if (r.undo) toast(`${p.name} was removed from the tree.`, 'Undo', () => undoTrash(r.undo));
  } catch (err) { $('pf-error').textContent = err.message; }
};
$('invite-btn').onclick = async () => {
  try {
    const { token, code } = await api('POST', `/api/people/${selectedId}/invite`);
    me.invited = true;
    { const row = $('invite-code-row'), pp = people.find(x => x.id === selectedId); if (code && row && window.openInviteCode) { row.replaceChildren(h('div', { class: 'invite-code sm', dir: 'ltr' }, codeShown(code)), h('button', { type: 'button', class: 'ghost-btn', onclick: () => openInviteCode(pp) }, ic('chat'), h('span', {}, 'Send code by SMS'))); row.classList.remove('hidden'); } }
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
