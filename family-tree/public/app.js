'use strict';
const $ = id => document.getElementById(id);
const api = async (method, url, body) => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong.'); e.status = r.status; throw e; }
  return data;
};

let me = null, people = [], selectedId = null, mode = 'edit' /* edit | add */, addRel = null;
let view = { x: 0, y: 0, k: 1 };
const inviteToken = (location.pathname.match(/^\/join\/([a-f0-9]+)/) || [])[1] || null;

// ---------- auth ----------
let signupMode = true;
function renderAuthMode() {
  $('f-name').classList.toggle('hidden', !signupMode || !!inviteToken && false);
  $('signup-extra').classList.toggle('hidden', !signupMode || !!inviteToken);
  $('auth-submit').textContent = signupMode ? (inviteToken ? 'Join the family tree' : 'Create my tree') : 'Log in';
  $('auth-toggle').textContent = signupMode ? 'I already have an account' : 'Create a new account';
  $('f-password').autocomplete = signupMode ? 'new-password' : 'current-password';
  $('auth-error').textContent = '';
}
$('auth-toggle').onclick = e => { e.preventDefault(); signupMode = !signupMode; renderAuthMode(); };
$('auth-form').onsubmit = async e => {
  e.preventDefault();
  try {
    if (signupMode) {
      await api('POST', '/api/signup', {
        name: $('f-name').value, email: $('f-email').value, password: $('f-password').value,
        birthYear: $('f-birth').value, gender: $('f-gender').value, invite: inviteToken,
      });
    } else {
      await api('POST', '/api/login', { email: $('f-email').value, password: $('f-password').value });
    }
    if (inviteToken) history.replaceState(null, '', '/');
    await boot();
  } catch (err) { $('auth-error').textContent = err.message; }
};
$('logout').onclick = async () => { await api('POST', '/api/logout'); location.href = '/'; };

// ---------- boot ----------
async function boot() {
  try { me = await api('GET', '/api/me'); } catch { me = null; }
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
    return;
  }
  $('auth').classList.add('hidden'); $('app').classList.remove('hidden');
  await loadPeople();
  select(selectedId && people.find(p => p.id === selectedId) ? selectedId : me.personId);
  fit();
  if (window.initExtras) initExtras();
}
async function loadPeople() {
  people = await api('GET', '/api/people');
  $('count').textContent = people.length + (people.length === 1 ? ' person' : ' people');
  draw();
}

// ---------- layout ----------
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
    // couples as units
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
    // order units: those with parents by desired x, others keep order but stay near spouses' families
    const withWant = units.filter(u => u.want != null).sort((a, b) => a.want - b.want);
    const without = units.filter(u => u.want == null);
    const ordered = [...withWant, ...without];
    let cursor = -Infinity;
    for (const u of ordered) {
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

// ---------- draw ----------
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  return n;
};
function draw() {
  const svg = $('svg'); svg.replaceChildren();
  $('empty').classList.toggle('hidden', people.length > 0);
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
    g.appendChild(el('text', { x: NW / 2, y: 22 }, p.name.length > 20 ? p.name.slice(0, 19) + '…' : p.name));
    const years = [p.birthYear || '', p.deathYear ? '– ' + p.deathYear : ''].join(' ').trim();
    g.appendChild(el('text', { class: 'sub', x: NW / 2, y: 40 }, (p.id === me.personId ? 'You' + (years ? ' · ' : '') : '') + years));
    g.addEventListener('click', ev => { ev.stopPropagation(); select(p.id); });
    nodes.appendChild(g);
  }
  applyView();
  svg._pos = pos;
}
function applyView() {
  const r = $('root'); if (r) r.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
}
function fit() {
  const pos = $('svg')._pos; if (!pos || !pos.size) return;
  const xs = [...pos.values()].map(p => p.x), ys = [...pos.values()].map(p => p.y);
  const minX = Math.min(...xs) - NW / 2, maxX = Math.max(...xs) + NW / 2, minY = Math.min(...ys) - NH / 2, maxY = Math.max(...ys) + NH / 2;
  const W = $('canvas').clientWidth, H = $('canvas').clientHeight, pad = 40;
  const k = Math.min(1.2, (W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
  view = { k, x: (W - (maxX - minX) * k) / 2 - minX * k, y: (H - (maxY - minY) * k) / 2 - minY * k };
  applyView();
}
$('fit').onclick = fit;

// pan + zoom
const cv = $('canvas');
let drag = null;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; });
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; cv.classList.add('drag'); }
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
function select(id) {
  selectedId = id; mode = 'edit'; addRel = null;
  draw(); renderPanel();
}
const REL_LABEL = { parent: 'parent', spouse: 'spouse', child: 'child', sibling: 'sibling' };
function renderPanel() {
  const p = people.find(x => x.id === selectedId);
  $('panel').classList.toggle('hidden', !p);
  if (!p) return;
  $('p-title').textContent = p.name;
  $('p-meta').textContent = [p.birthYear && 'b. ' + p.birthYear, p.deathYear && 'd. ' + p.deathYear, p.birthPlace].filter(Boolean).join(' · ');
  const badge = $('p-badge'); badge.replaceChildren();
  const b = document.createElement('span');
  b.className = 'badge' + (p.claimed ? ' on' : '');
  b.textContent = p.id === me.personId ? 'This is you' : p.claimed ? 'Has an account' : 'No account yet';
  badge.appendChild(b);

  const adding = mode === 'add';
  $('form-title').textContent = adding ? `Add a ${REL_LABEL[addRel]} for ${p.name}` : 'Edit details';
  $('pf-cancel').classList.toggle('hidden', !adding);
  $('pf-save').textContent = adding ? 'Add to tree' : 'Save';
  const src = adding ? { name: '', gender: addRel === 'spouse' ? (p.gender === 'female' ? 'male' : p.gender === 'male' ? 'female' : '') : '', birthYear: '', deathYear: '', birthPlace: '', notes: '' } : p;
  $('pf-name').value = src.name; $('pf-gender').value = src.gender || '';
  $('pf-birth').value = src.birthYear || ''; $('pf-death').value = src.deathYear || '';
  $('pf-place').value = src.birthPlace || ''; $('pf-notes').value = src.notes || '';
  $('pf-error').textContent = '';
  $('invite-box').classList.toggle('hidden', p.claimed || adding);
  $('invite-link').classList.add('hidden');
  $('delete-btn').classList.toggle('hidden', p.claimed || adding);
  if (adding) $('pf-name').focus();
  if (window.renderMemories) renderMemories(p, adding);
}
$('panel-close').onclick = () => { selectedId = null; draw(); renderPanel(); };
document.querySelectorAll('[data-rel]').forEach(btn => btn.onclick = () => {
  mode = 'add'; addRel = btn.dataset.rel; renderPanel();
  // father/mother hint for parents
  if (addRel === 'parent') $('pf-gender').value = '';
});
$('pf-cancel').onclick = () => { mode = 'edit'; addRel = null; renderPanel(); };
$('person-form').onsubmit = async e => {
  e.preventDefault();
  const data = { name: $('pf-name').value, gender: $('pf-gender').value, birthYear: $('pf-birth').value, deathYear: $('pf-death').value, birthPlace: $('pf-place').value, notes: $('pf-notes').value };
  try {
    if (mode === 'add') {
      const created = await api('POST', '/api/people', { ...data, relation: addRel, anchorId: selectedId });
      await loadPeople(); select(created.id); fit();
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
    const inp = $('invite-link'); inp.value = link; inp.classList.remove('hidden'); inp.select();
    try { await navigator.clipboard.writeText(link); $('invite-btn').textContent = '✅ Link copied — send it to them'; } catch {}
  } catch (err) { $('pf-error').textContent = err.message; }
};
cv.addEventListener('click', () => { if (drag && drag.moved) return; });

window.addEventListener('resize', fit);
boot();
