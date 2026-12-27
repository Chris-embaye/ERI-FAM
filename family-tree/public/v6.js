// Client for: place suggestions, full settings (profile, privacy, notifications, appearance, muted, data), saved posts, emoji picker.
'use strict';

// ---------- place suggestions ----------
// attachPlaces(input, { fmt: 'full' | 'name', region: regionInput, kind: 'place', bias: 'ER', when: () => bool })
function attachPlaces(input, opts = {}) {
  if (!input || input._places) return; input._places = true;
  let dd = null, items = [], sel = -1, timer = null, seq = 0;
  const close = () => { if (dd) dd.remove(); dd = null; items = []; sel = -1; };
  const pick = r => {
    input.value = opts.fmt === 'name' ? r.name : [r.name, r.country].filter(Boolean).join(', ');
    if (opts.region && r.countryCode === 'ER' && r.region && !opts.region.value) opts.region.value = r.region;
    if (opts.onPick) opts.onPick(r);
    input.dispatchEvent(new Event('change', { bubbles: true })); close();
  };
  const paint = () => {
    if (!items.length) return close();
    if (!dd) { dd = h('div', { class: 'place-dd', role: 'listbox' }); document.body.append(dd); }
    const r = input.getBoundingClientRect();
    dd.style.left = Math.max(4, Math.min(r.left, innerWidth - 244)) + 'px'; dd.style.width = Math.max(r.width, 240) + 'px';
    const room = innerHeight - r.bottom; // flip above the field when there is no room below
    if (room < 220 && r.top > room) { dd.style.top = 'auto'; dd.style.bottom = innerHeight - r.top + 2 + 'px'; } else { dd.style.bottom = 'auto'; dd.style.top = r.bottom + 2 + 'px'; }
    dd.replaceChildren(...items.map((x, i) => h('button', { type: 'button', role: 'option', class: i === sel ? 'on' : '', onpointerdown: e => { e.preventDefault(); pick(x); } },
      h('b', {}, x.name), h('small', {}, [x.region && x.region !== x.name ? x.region : '', x.country].filter(Boolean).join(' · ')))));
  };
  const search = async () => {
    const q = input.value.trim(), my = ++seq;
    if (q.length < 2 || (opts.when && !opts.when())) return close();
    const base = '/api/places?q=' + encodeURIComponent(q) + (opts.kind ? '&kind=' + opts.kind : '');
    let list = [];
    try {
      if (opts.bias) list = await api('GET', base + '&country=' + opts.bias);
      if (list.length < 4) { const more = await api('GET', base); const seen = new Set(list.map(x => x.label)); list = list.concat(more.filter(x => !seen.has(x.label))); }
    } catch (_) { list = []; }
    if (my !== seq) return;
    items = list.slice(0, 8); sel = -1; paint();
  };
  input.setAttribute('autocomplete', 'off');
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 160); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  window.addEventListener('scroll', () => { if (dd) paint(); }, true);
  input.addEventListener('keydown', e => {
    if (!dd) return;
    if (e.key === 'ArrowDown') { sel = (sel + 1) % items.length; paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel - 1 + items.length) % items.length; paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(items[sel]); }
    else if (e.key === 'Escape') close();
  });
}

// ---------- emoji picker ----------
const EMOJI = '😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 😉 😍 🥰 😘 😋 😎 🤩 🥳 😇 🤗 🤔 😐 😴 😢 😭 😤 😡 🥺 😱 🤯 🙏 👍 👎 👏 🙌 💪 👋 ✌️ 🤝 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 ✨ 🎉 🎂 🎁 🎈 🔥 ⭐ 🌟 ☀️ 🌙 🌍 🏠 ⛪ 🕌 ☕ 🍞 🍲 🌶️ 🥘 🌹 🌸 🌴 🐪 🇪🇷'.split(' ');
function emojiButton(getField) {
  let pop = null;
  const close = () => { if (pop) pop.remove(); pop = null; document.removeEventListener('pointerdown', away, true); };
  const away = e => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(); };
  const btn = h('button', { type: 'button', class: 'ghost-btn emoji-btn', title: 'Emoji', 'aria-label': 'Emoji', onclick: () => {
    if (pop) return close();
    pop = h('div', { class: 'emoji-pop', role: 'menu' }, ...EMOJI.map(em => h('button', { type: 'button', onclick: () => {
      const f = getField(); if (!f) return; const a = f.selectionStart ?? f.value.length, b = f.selectionEnd ?? a;
      f.value = f.value.slice(0, a) + em + f.value.slice(b); f.focus(); f.setSelectionRange(a + em.length, a + em.length); f.dispatchEvent(new Event('input', { bubbles: true }));
    } }, em)));
    document.body.append(pop);
    const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 290)) + 'px'; pop.style.top = Math.max(8, r.top - pop.offsetHeight - 6 > 8 ? r.top - pop.offsetHeight - 6 : r.bottom + 6) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
  } }, ic('smile'));
  return btn;
}

// ---------- appearance preferences ----------
function applyPrefs(p = {}) {
  const root = document.documentElement;
  if (p.theme === 'dark' || p.theme === 'light') setTheme(p.theme === 'dark');
  else if (p.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) setTheme(true);
  root.dataset.fs = p.fontSize === 'large' || p.fontSize === 'small' ? p.fontSize : 'normal';
  root.classList.toggle('reduce-motion', !!p.reduceMotion);
  root.classList.toggle('easy', !!p.easyMode); if (window.paintEasyToggle) paintEasyToggle();
}

// ---------- saved posts, muted people ----------
async function openSaved() {
  const list = await api('GET', '/api/saved').catch(() => []);
  openModal(h('h3', {}, 'Saved posts'), h('div', { class: 'saved-list' }, ...(list.length ? list.map(p => renderPost(p)) : [h('p', { class: 'muted' }, 'Nothing saved yet. Use Save on a post to keep it here.')])),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}
async function openPostLink(id) {
  const p = await api('GET', '/api/posts/' + id).catch(() => null);
  openModal(p ? renderPost(p) : h('p', { class: 'muted' }, 'This post is no longer available.'), h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}

// ---------- settings sections ----------
const NOTIF_LABELS = { comments: 'Comments and replies', reactions: 'Reactions and likes', mentions: 'Mentions', shares: 'Shares of your posts', follows: 'New followers', connections: 'Connection requests',
  messages: 'Messages', groups: 'Groups', events: 'Family events', family: 'Family tree activity' };
const LANGS = ['Tigrinya', 'Arabic', 'English', 'Tigre', 'Amharic', 'Italian', 'Kunama', 'Afar', 'Bilen', 'Saho', 'Hedareb', 'Nara', 'Swedish', 'Norwegian', 'German', 'Dutch', 'French', 'Spanish'];
let v6Settings = null, v6Countries = null;
async function loadV6Settings() {
  const [s, countries, muted] = await Promise.all([api('GET', '/api/settings/all'), v6Countries || api('GET', '/api/countries'), api('GET', '/api/mute').catch(() => [])]);
  v6Settings = s; v6Countries = countries;
  let host = $('v6-settings');
  if (!host) { host = h('div', { id: 'v6-settings' }); $('view-settings').prepend(host); }
  const save = async patch => { try { v6Settings = await api('PUT', '/api/settings/all', patch); me.settings = v6Settings; toast('Saved.'); return v6Settings; } catch (e) { toast(e.message); } };
  const sel = (opts, val, onchange) => { const el = h('select', {}, ...opts.map(([v, l]) => h('option', { value: v }, l))); el.value = val; el.onchange = () => onchange(el.value); return el; };
  const row = (label, control, hint) => h('label', { class: 'set-row' }, h('span', {}, h('b', {}, label), hint && h('small', { class: 'muted' }, hint)), control);
  const chk = (label, on, onchange, hint) => { const c = h('input', { type: 'checkbox' }); c.checked = on; c.onchange = () => onchange(c.checked); return h('label', { class: 'set-row check' }, h('span', {}, h('b', {}, label), hint && h('small', { class: 'muted' }, hint)), c); };

  // profile
  const name = h('input', { value: s.name, maxlength: 120, 'aria-label': 'Your name' }), job = h('input', { value: s.occupation, maxlength: 80, placeholder: 'What you do (optional)' });
  const country = sel([['', '—'], ...countries.map(c => [c.code, c.name])], s.country, () => {});
  const home = h('input', { value: s.hometown, maxlength: 80, placeholder: 'Town or city you come from' }); attachPlaces(home);
  const langs = new Set(s.languages);
  const langBox = h('div', { class: 'chips' }, ...LANGS.map(l => { const b = h('button', { type: 'button', class: 'chip' + (langs.has(l) ? ' on' : '') }, l); b.onclick = () => { langs.has(l) ? langs.delete(l) : langs.add(l); b.classList.toggle('on'); }; return b; }));
  const profile = h('div', { class: 'card set-card', id: 'sec-profile' }, h('h3', {}, 'Your profile'),
    row('Name', name, 'Shown to family and everyone who finds you'), row('Work', job), row('Country you live in', country), row('Hometown', home), h('div', { class: 'set-row col' }, h('b', {}, 'Languages you speak'), langBox),
    h('button', { class: 'primary', type: 'button', onclick: async () => {
      if (name.value.trim() && name.value.trim() !== s.name) { const r = await act(() => api('PUT', '/api/profile', { name: name.value })); if (!r) return; me.name = r.name; renderChrome(); }
      if (await save({ occupation: job.value, country: country.value, hometown: home.value, languages: [...langs] })) { if (window.loadPeople) loadPeople(); }
    } }, 'Save profile'));

  // privacy
  const P = s.privacy, setP = (k, v) => save({ privacy: { [k]: v } });
  const privacy = h('div', { class: 'card set-card', id: 'sec-privacy2' }, h('h3', {}, 'Who can do what'),
    row('Who can see my full profile', sel([['everyone', 'Everyone on Eri-Fam'], ['connections', 'Family and connections'], ['family', 'Family only']], P.profileVisibility, v => setP('profileVisibility', v))),
    row('Who can send me connection requests', sel([['everyone', 'Everyone who finds me'], ['nobody', 'Nobody']], P.allowRequests, v => setP('allowRequests', v))),
    row('Who can @mention me', sel([['everyone', 'Family, connections and people I follow'], ['connections', 'Family and connections'], ['nobody', 'Nobody']], P.allowMentions, v => setP('allowMentions', v))),
    row('Default audience for my new posts', sel([['family', 'Family'], ['friends', 'Family and friends'], ['public', 'Public']], P.defaultAudience, v => setP('defaultAudience', v))),
    chk('Show my city on my profile and in search', P.showCity, v => setP('showCity', v)), chk('Let others share my public posts', P.allowShares, v => setP('allowShares', v)));

  // notifications
  const N = s.notif, setN = (c, ch, v) => save({ notif: { [c]: { [ch]: v } } });
  const grid = h('div', { class: 'notif-grid' }, h('span', {}), h('b', { id: 'nh-app' }, 'In the app'), h('b', { id: 'nh-push' }, 'Push'), h('b', { id: 'nh-email' }, 'Email'));
  s.categories.forEach(c => {
    grid.append(h('span', { id: 'nl-' + c }, NOTIF_LABELS[c] || c));
    for (const ch of ['app', 'push', 'email']) { if (c === 'messages' && ch !== 'push') { grid.append(h('span', {})); continue; } const k = h('input', { type: 'checkbox', 'aria-labelledby': `nl-${c} nh-${ch}` }); k.checked = N[c][ch]; k.onchange = () => setN(c, ch, k.checked); grid.append(k); }
  });
  const notif = h('div', { class: 'card set-card', id: 'sec-notifications' }, h('h3', {}, 'Notifications'),
    h('p', { class: 'muted' }, 'Choose how you hear about activity. Push needs “Turn on alerts on this device” (below). Email is limited to one message every 10 minutes.'), grid);

  // appearance
  const A = s.prefs, setA = (k, v) => save({ prefs: { [k]: v } }).then(r => { if (r) applyPrefs(r.prefs); });
  const look = h('div', { class: 'card set-card', id: 'sec-appearance' }, h('h3', {}, 'Appearance'),
    row('Theme', sel([['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], A.theme, v => setA('theme', v))),
    row('Text size', sel([['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], A.fontSize, v => setA('fontSize', v))),
    chk('Reduce motion and animations', A.reduceMotion, v => setA('reduceMotion', v)));

  // muted + data
  const mutedBox = h('div', { class: 'card set-card', id: 'sec-muted' }, h('h3', {}, 'Muted people'), h('p', { class: 'muted' }, 'Their posts stay out of your home feed. They are not told, and you can still see them on their profile.'),
    ...(muted.length ? muted.map(u => h('div', { class: 'item' }, avatar(u, 32), h('div', { class: 'grow' }, u.name), h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('DELETE', '/api/mute/' + u.id)); loadV6Settings(); } }, 'Unmute'))) : [h('div', { class: 'muted' }, 'No one muted.')]));
  const data = h('div', { class: 'card set-card', id: 'sec-data' }, h('h3', {}, 'Your data'), h('p', { class: 'muted' }, 'Download a copy of what you have put into Eri-Fam: your profile, family tree, posts and comments.'),
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: downloadMyData }, ic('download'), h('span', {}, 'Download my data')), h('button', { type: 'button', onclick: openSaved }, ic('bookmark'), h('span', {}, 'Saved posts'))),
    h('p', { class: 'muted', style: 'font-size:12px' }, 'Place names come from GeoNames (geonames.org), licensed CC BY 4.0.'));

  host.replaceChildren(h('h2', {}, 'Settings'), settingsNav(), profile, privacy, notif, look, mutedBox, data);
}
function settingsNav() {
  const items = [['sec-profile', 'Profile'], ['sec-privacy2', 'Privacy'], ['sec-notifications', 'Notifications'], ['sec-appearance', 'Appearance'], ['set-form', 'Finding people'], ['sec-muted', 'Muted and blocked'], ['security-card', 'Security'], ['sec-data', 'Your data']];
  return h('nav', { class: 'set-nav', 'aria-label': 'Settings sections' }, ...items.map(([id, label]) => h('button', { type: 'button', class: 'chip', onclick: () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, label)));
}
async function downloadMyData() {
  try {
    const r = await fetch('/api/export', { credentials: 'same-origin' });
    if (!r.ok) throw new Error('Could not download your data.');
    const url = URL.createObjectURL(await r.blob()), a = h('a', { href: url, download: 'eri-fam-my-data.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) { toast(e.message); }
}

function initV6() {
  applyPrefs((me && me.settings && me.settings.prefs) || {});
  // place suggestions on the fields where people type towns
  attachPlaces($('s-city')); attachPlaces($('h-city')); attachPlaces($('pf-place'));
  attachPlaces($('s-village'), { fmt: 'name', kind: 'place', bias: 'ER', region: $('s-region') }); attachPlaces($('pf-village'), { fmt: 'name', kind: 'place', bias: 'ER', region: $('pf-region') });
  attachPlaces($('h-name'), { fmt: 'name', kind: 'place', when: () => $('h-kind').value === 'place' });
  const m = location.pathname.match(/^\/post\/([A-Za-z0-9]+)$/);
  if (m) { history.replaceState(null, '', '/'); openPostLink(m[1]); }
}
