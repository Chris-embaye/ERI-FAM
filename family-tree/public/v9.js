'use strict';
// Navigation: five tabs (Home · Family · Community · Messages · Me), hub pages, the Create menu, and the Home "Today" card.

const TAB_OF = { feed: 'feed', family: 'family', tree: 'family', events: 'family', memorial: 'family', community: 'community', discover: 'community', groups: 'community', group: 'community',
  explore: 'community', missing: 'community', messages: 'messages', me: 'me', settings: 'me', profile: 'me', admin: 'me', alerts: 'feed' };

function initV9() {
  if (initV9.done) return; initV9.done = true;
  const sv = window.showView;
  window.showView = (v, keep) => {
    sv(v, keep);
    const tab = TAB_OF[v] || v;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === tab));
    $('bell').classList.toggle('active', v === 'alerts');
    if (v === 'family') loadFamilyHub(); else if (v === 'community') loadCommunityHub(); else if (v === 'me') loadMeHub();
    window.scrollTo({ top: 0 });
  };
  $('create-btn').onclick = openCreateMenu;
  $('easy-toggle').onclick = () => { $('menu').classList.add('hidden'); toggleEasyMode(); };
  paintEasyToggle();
  if (window.MediaRecorder && $('chat-form')) { const mic = h('button', { type: 'button', class: 'ghost-btn', 'aria-label': 'Voice message', onclick: () => activeChat && startVoice(async v => { await act(() => api('POST', '/api/messages/' + activeChat, { audio: v.file, audioDur: v.dur })); loadThread(); loadChats(true); }) }, ic('mic')); $('chat-form').insertBefore(mic, $('chat-form').querySelector('button.send')); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').classList.contains('hidden')) closeModal(); });
}

// ---------- small building blocks ----------
function hubTile({ icon, title, desc, badge, onclick, danger }) {
  return h('button', { type: 'button', class: 'hub-tile' + (danger ? ' danger' : ''), onclick },
    h('span', { class: 'ic' }, ic(icon)),
    h('span', { class: 'tx' }, h('b', {}, title), desc ? h('small', {}, desc) : null),
    badge ? h('i', { class: 'badge-n', style: 'position:static' }, badge) : null);
}
const hubGrid = (...tiles) => h('div', { class: 'hub-grid' }, ...tiles.filter(Boolean));
const hubSection = (title, hint, ...tiles) => h('section', { class: 'hub-sec' }, h('h3', {}, title), hint ? h('p', { class: 'muted' }, hint) : null, hubGrid(...tiles));
const put = (el, ...kids) => el.replaceChildren(...kids.filter(k => k !== null && k !== undefined && k !== false));
const closeMenu = () => $('menu').classList.add('hidden');

// ---------- Family hub ----------
async function loadFamilyHub() {
  const root = $('family-body');
  put(root, h('div', { class: 'card skeleton' }));
  const [ppl, events, bdays, aboutMe, mystery, stories, journeys, alerts, anns] = await Promise.all([api('GET', '/api/people').catch(() => people || []), api('GET', '/api/events').catch(() => []), api('GET', '/api/birthdays').catch(() => []),
    api('GET', '/api/missing?mine=1').catch(() => ({ notices: [] })), window.mysteryOpenCount ? mysteryOpenCount() : Promise.resolve(0),
    api('GET', '/api/interviews').catch(() => []), api('GET', '/api/journeys').catch(() => []), api('GET', '/api/emergency').catch(() => []), api('GET', '/api/announcements').catch(() => [])]);
  const upcoming = events.filter(e => !e.past), gone = ppl.filter(p => p.deathYear), lost = ppl.filter(p => p.status === 'missing'), unknown = ppl.filter(p => p.status === 'unknown');
  const unclaimed = ppl.filter(p => !p.claimed && !p.deathYear && p.status !== 'unknown');
  const soon = bdays.filter(b => b.inDays <= 30);
  put(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Family'), h('p', { class: 'muted' }, 'Your tree, your people, and everything that keeps them close.'))),
    ...alerts.filter(a => !a.resolved || a.mine).slice(0, 3).map(a => alertCard(a, loadFamilyHub)), ...anns.slice(0, 3).map(annCard),
    h('form', { class: 'card ask-quick', onsubmit: ev => { ev.preventDefault(); const q = ev.currentTarget.elements.q.value; askLast = q; showView('ask'); } }, ic('search'), h('input', { name: 'q', type: 'text', maxlength: 300, autocomplete: 'off', placeholder: 'Ask your family tree… for example: Whose birthday is next?', 'aria-label': 'Ask Eri-Fam' }), h('button', { type: 'submit', class: 'primary' }, 'Ask')),
    hubSection('Your family', null,
      hubTile({ icon: 'tree', title: 'Family tree', desc: ppl.length === 1 ? '1 person' : `${ppl.length} people`, badge: unknown.length || null, onclick: () => showView('tree') }),
      hubTile({ icon: 'mail', title: 'Invite relatives', desc: unclaimed.length ? `${unclaimed.length} not on Eri-Fam yet` : 'Everyone is on Eri-Fam', badge: unclaimed.length || null, onclick: () => openInviteHub() }),
      hubTile({ icon: 'calendar', title: 'Family events', desc: upcoming.length ? `Next: ${upcoming[0].title}` : 'Plan a reunion or celebration', onclick: () => showView('events') }),
      hubTile({ icon: 'gift', title: 'Birthdays', desc: soon.length ? `${soon.length} in the next 30 days` : 'None coming up', onclick: () => openBirthdays(bdays) })),
    hubSection('Near and far', 'Keep each other close, in good times and hard ones.',
      hubTile({ icon: 'globe', title: 'Family map', desc: 'Where relatives live, and who is travelling', onclick: () => showView('diaspora') }),
      hubTile({ icon: 'alert', title: 'Alert my family', desc: 'For a real family emergency', danger: true, onclick: () => openEmergency() }),
      hubTile({ icon: 'candle', title: 'Announce a passing', desc: 'Funeral details and a live-stream link', onclick: () => openAnnounce() })),
    hubSection('Keeping our story', 'Voices and roads that should not be lost.',
      hubTile({ icon: 'mic', title: 'Family stories', desc: stories.length ? `${stories.length} ${stories.length === 1 ? 'interview' : 'interviews'} recorded` : 'Record a grandparent’s story', onclick: () => showView('interviews') }),
      hubTile({ icon: 'globe', title: 'Migration map', desc: journeys.length ? `${journeys.length} ${journeys.length === 1 ? 'journey' : 'journeys'} on the map` : 'Draw where the family came from', onclick: () => showView('map') })),
    hubSection('Together', 'Things that need many hands.',
      hubTile({ icon: 'image', title: 'Who is this?', desc: mystery ? `Old photos to name: ${mystery}` : 'Name the people in old photos', badge: mystery || null, onclick: () => window.openMystery && openMystery() }),
      hubTile({ icon: 'candle', title: 'Remembering', desc: gone.length ? `Loved ones: ${gone.length}` : 'Memorial pages for those we lost', onclick: () => openRemembering(gone) }),
      hubTile({ icon: 'search', title: 'Missing relatives', desc: lost.length ? `Lost contact in your tree: ${lost.length}` : 'Look for someone you lost touch with', badge: lost.length || null, onclick: () => showView('missing') })),
    hubSection('Your data', 'Your tree belongs to you.',
      hubTile({ icon: 'download', title: 'Export tree (GEDCOM)', desc: 'Works with Ancestry and MyHeritage', onclick: () => { location.href = '/api/gedcom'; } }),
      hubTile({ icon: 'upload', title: 'Import a tree', desc: 'From a .ged file', onclick: () => $('import-file').click() })));
}
function openBirthdays(list) {
  openModal(h('h3', {}, 'Birthdays'), ...(list.length ? list.map(b => h('div', { class: 'mini' }, h('span', {}, b.turning ? `${b.name}, turning ${b.turning}` : b.name), h('span', { class: 'when' }, b.inDays === 0 ? 'Today!' : b.inDays === 1 ? 'Tomorrow' : `in ${b.inDays} days`))) : [h('p', { class: 'muted' }, 'No birthdays coming up. Add birth dates in the tree.')]),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}
function openRemembering(gone) {
  openModal(h('h3', {}, 'Remembering'), ...(gone.length ? gone.map(p => h('button', { type: 'button', class: 'hub-tile', style: 'margin:4px 0', onclick: () => { closeModal(); openMemorial(p.id); } }, h('span', { class: 'ic' }, ic('candle')), h('span', { class: 'tx' }, h('b', {}, p.name), h('small', {}, [p.birthYear, p.deathYear].filter(Boolean).join(' – '))))) : [h('p', { class: 'muted' }, 'When you add a person who has passed away in the tree, they get a memorial page here.')]),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}
// every relative who isn't on Eri-Fam yet, each with WhatsApp and a QR code (for weddings, funerals, reunions)
async function openInviteHub() {
  const ppl = await api('GET', '/api/people').catch(() => people || []);
  const list = ppl.filter(p => !p.claimed && !p.deathYear && p.status !== 'unknown');
  const st = await api('GET', '/api/invites/status').catch(() => ({ joined: [], waiting: [], none: [] }));
  const waiting = new Map(st.waiting.map(w => [w.id, w]));
  const linkFor = async p => { const r = await act(() => api('POST', `/api/people/${p.id}/invite`)); if (r) { me.invited = true; return `${location.origin}/join/${r.token}`; } return null; };
  const remind = async p => { const u = await linkFor(p); if (!u) return; window.open('https://wa.me/?text=' + encodeURIComponent(inviteMessage(p, u)), '_blank', 'noopener'); if (waiting.has(p.id)) api('POST', `/api/people/${p.id}/invite-reminded`, {}).catch(() => {}); };
  const sentLine = p => { const w = waiting.get(p.id); return !w ? null : h('small', { class: 'muted', style: 'display:block' }, w.days === 0 ? 'Invited today' : w.days === 1 ? 'Invited yesterday' : `Invited ${w.days} days ago · waiting`); };
  openModal(h('h3', {}, 'Invite relatives'),
    h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', {}, String(st.joined.length)), h('small', {}, 'Joined')), h('div', { class: 'stat' }, h('b', {}, String(st.waiting.length)), h('small', {}, 'Waiting')), h('div', { class: 'stat' }, h('b', {}, String(st.none.length)), h('small', {}, 'Not invited yet'))),
    h('p', { class: 'muted' }, 'Each link keeps their place in your tree, so they land in a family that already exists.'),
    ...(list.length ? list.map(p => h('div', { class: 'mini', style: 'gap:6px;flex-wrap:wrap' }, h('div', { class: 'grow' }, h('b', {}, p.name), sentLine(p)),
      h('button', { type: 'button', class: 'wa ghost-btn sm', onclick: () => remind(p) }, ic('whatsapp'), h('span', {}, waiting.has(p.id) ? 'Remind' : 'WhatsApp')),
      h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { const u = await linkFor(p); if (u) { try { await navigator.clipboard.writeText(u); toast('Link copied.'); } catch { toast(u); } } } }, ic('link'), h('span', {}, 'Copy link')),
      h('button', { type: 'button', class: 'ghost-btn sm', onclick: () => openInviteCode(p) }, ic('chat'), h('span', {}, 'Code / SMS')),
      h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { const u = await linkFor(p); if (u && window.showQr) showQr(u, `Invite ${p.name}`); } }, ic('app'), h('span', {}, 'QR code')))) : [h('p', { class: 'muted' }, 'Everyone in your tree who is alive already has an account. Add more relatives in the tree.')]),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}

// ---------- Community hub ----------
async function loadCommunityHub() {
  const root = $('community-body');
  put(root, h('div', { class: 'card skeleton' }));
  const [sug, groups, miss] = await Promise.all([api('GET', '/api/suggestions').catch(() => []), api('GET', '/api/groups').catch(() => ({ mine: [] })), api('GET', '/api/missing/about-me').catch(() => [])]);
  const mine = (groups.mine || []).length;
  put(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Community'), h('p', { class: 'muted' }, 'Find people from your village, school and neighborhood.'))),
    miss.length ? h('button', { type: 'button', class: 'hub-alert', onclick: () => showView('missing') }, ic('alert'), h('span', {}, 'Someone may be looking for you. Tap to review.')) : null,
    hubSection('Where you belong', null,
      hubTile({ icon: 'pin', title: 'Villages and towns', desc: 'Join people from your hometown', onclick: () => window.openPlaces && openPlaces() }),
      hubTile({ icon: 'users', title: 'Groups', desc: mine ? `Groups you are in: ${mine}` : 'Schools, churches, clubs, neighborhoods', onclick: () => showView('groups') }),
      hubTile({ icon: 'school', title: 'Find people', desc: 'Classmates and old neighbors', onclick: () => showView('discover') })),
    hubSection('Learn and teach', null,
      hubTile({ icon: 'school', title: 'School', desc: 'Free courses from your community. Teach what you know.', onclick: () => showView('school') })),
    hubSection('Look around', null,
      hubTile({ icon: 'globe', title: 'Explore', desc: 'Public posts and trending topics', onclick: () => showView('explore') }),
      hubTile({ icon: 'search', title: 'Missing people', desc: 'Look for someone you lost touch with', onclick: () => showView('missing') })),
    sug.length ? h('section', { class: 'hub-sec' }, h('h3', {}, 'People you may know'),
      ...sug.slice(0, 5).map(s => h('div', { class: 'card item', style: 'margin:6px 0' }, userLine(s.user), connectBox(s.user, s.kind === 'school' ? 'classmate' : 'neighbor', s.connection)))) : null);
}

// ---------- Me hub ----------
async function loadMeHub() {
  const root = $('me-body');
  const dark = document.documentElement.dataset.theme === 'dark', easy = document.documentElement.classList.contains('easy');
  put(root,
    h('div', { class: 'card me-card' }, avatar(me, 64), h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, me.name), h('small', { class: 'muted' }, me.email || '')),
      h('button', { type: 'button', onclick: () => openProfile(me.id) }, 'View profile')),
    hubSection('You', null,
      hubTile({ icon: 'user', title: 'My profile', desc: 'Photo, cover, about you', onclick: () => openProfile(me.id) }),
      hubTile({ icon: 'bookmark', title: 'Saved posts', desc: 'Posts you kept for later', onclick: () => openSaved() }),
      hubTile({ icon: 'bell', title: 'Alerts', desc: 'Requests and notifications', onclick: () => showView('alerts') }),
      hubTile({ icon: 'settings', title: 'Settings and privacy', desc: 'Who sees what, notifications, account', onclick: () => showView('settings') })),
    hubSection('Make it comfortable', null,
      hubTile({ icon: 'eye', title: easy ? 'Easy mode is on' : 'Easy mode', desc: 'Bigger text and buttons, fewer things on screen', onclick: () => toggleEasyMode().then(loadMeHub) }),
      hubTile({ icon: dark ? 'sun' : 'moon', title: dark ? 'Light mode' : 'Dark mode', desc: 'Easier on the eyes at night', onclick: () => { setTheme(!dark); loadMeHub(); } }),
      h('label', { class: 'hub-tile lang' }, h('span', { class: 'ic' }, ic('globe')), h('span', { class: 'tx' }, h('b', {}, 'Language'),
        h('select', { class: 'lang-select', 'aria-label': 'Language', onchange: e => { $('lang-sel').value = e.target.value; $('lang-sel').dispatchEvent(new Event('change')); } },
          ...[['en', 'English'], ['ti', 'ትግርኛ'], ['ar', 'العربية']].map(([v, l]) => h('option', { value: v, selected: v === LANG ? 'selected' : null }, l))))),
      !$('m-install').classList.contains('hidden') ? hubTile({ icon: 'app', title: 'Install the app', desc: 'Add Eri-Fam to your home screen', onclick: () => $('m-install').click() }) : null),
    hubSection('About', null,
      hubTile({ icon: 'download', title: 'Download my data', desc: 'Everything you have posted and saved', onclick: () => downloadMyData() }),
      me.admin ? hubTile({ icon: 'flag', title: 'Moderation', desc: 'Reports and suspended accounts', onclick: () => showView('admin') }) : null,
      hubTile({ icon: 'shield', title: 'Terms and privacy', desc: 'How Eri-Fam treats your family’s information', onclick: () => window.open('/privacy.html', '_blank', 'noopener') }),
      hubTile({ icon: 'logout', title: 'Log out', onclick: () => $('logout').click(), danger: true })));
}

// ---------- Easy mode ----------
function paintEasyToggle() {
  const on = document.documentElement.classList.contains('easy');
  put($('easy-toggle'), ic('eye'), h('span', {}, on ? 'Easy mode: on' : 'Easy mode'));
}
async function toggleEasyMode(force) {
  const on = force !== undefined ? force : !document.documentElement.classList.contains('easy');
  document.documentElement.classList.toggle('easy', on); paintEasyToggle();
  await api('PUT', '/api/settings/all', { prefs: { easyMode: on } }).catch(() => {});
  toast(on ? 'Easy mode is on. Everything is bigger and simpler.' : 'Easy mode is off.');
}

// ---------- the Create menu ----------
function openCreateMenu() {
  const go = fn => () => { closeModal(); fn(); };
  const toFeed = then => { showView('feed'); setTimeout(() => { const c = window.__composer; if (c && then) then(c); else if (c) c.focus(); }, 350); };
  openModal(h('h3', {}, 'Create'),
    h('div', { class: 'hub-grid create-grid' },
      hubTile({ icon: 'edit', title: 'Post', desc: 'Share with your family', onclick: go(() => toFeed()) }),
      hubTile({ icon: 'image', title: 'Photo or video', desc: 'Add pictures', onclick: go(() => toFeed(c => c.photo())) }),
      hubTile({ icon: 'poll', title: 'Poll', desc: 'Ask a question', onclick: go(() => toFeed(c => c.poll())) }),
      window.startVoice ? hubTile({ icon: 'mic', title: 'Voice note', desc: 'Just talk, no typing', onclick: go(() => toFeed(c => c.voice())) }) : null,
      hubTile({ icon: 'heart', title: 'Story', desc: 'Disappears after 24 hours', onclick: go(() => { showView('feed'); setTimeout(openAddStory, 300); }) }),
      hubTile({ icon: 'calendar', title: 'Family event', desc: 'Reunion, wedding, celebration', onclick: go(() => { showView('events'); setTimeout(() => $('ev-title').focus(), 300); }) }),
      window.openMysteryForm ? hubTile({ icon: 'image', title: 'Who is this?', desc: 'Ask relatives about an old photo', onclick: go(() => openMysteryForm()) }) : null,
      hubTile({ icon: 'users', title: 'Group', desc: 'Village, school, church…', onclick: go(() => openCreateGroup()) }),
      hubTile({ icon: 'search', title: 'Missing-person notice', desc: 'Look for someone', onclick: go(() => openNoticeForm({})) })),
    h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}

// ---------- Home: "Today" ----------
const STORY_PROMPTS = [
  'What is your earliest memory of your grandmother or grandfather?', 'Describe the house or village where you grew up.', 'What dish reminds you most of home, and who made it?',
  'Tell us about a wedding or celebration you will never forget.', 'What did your parents teach you that you still live by?', 'Who was the funniest person in your family, and what did they do?',
  'Tell us about the journey that brought you or your family to where you live now.', 'What was school like for you? Name a teacher you remember.', 'Describe a holiday from your childhood: the food, the songs, the people.',
  'What game did you play as a child?', 'Tell us about your first job.', 'Share a proverb or saying your family always used.',
  'Who in the family do you wish more people knew about? Tell their story.', 'What song takes you straight back to your childhood?', 'Describe the coffee ceremony at your family’s home.',
  'What is a family tradition you want your children to keep?', 'Tell us about a neighbor who felt like family.', 'What was the happiest day of your childhood?',
  'What is something you wish you had asked an elder before it was too late?', 'Share an old photo and tell us what was happening that day.',
];
const promptOfWeek = () => { const d = new Date(), start = new Date(d.getFullYear(), 0, 1); return STORY_PROMPTS[Math.floor((d - start) / 6048e5 + d.getFullYear() * 7) % STORY_PROMPTS.length]; };

// upcoming holidays in the next `days` days (the Ethiopian/Eritrean ones fall on fixed Gregorian dates give or take a day; Islamic dates are approximate)
function upcomingHolidays(days = 14) {
  const out = [], today = new Date(); today.setHours(0, 0, 0, 0);
  const y = today.getFullYear(), push = (name, d) => { const n = Math.round((d - today) / 864e5); if (n >= 0 && n <= days) out.push({ name, inDays: n, date: d }); };
  const fixed = [['Genna (Christmas)', 0, 7], ['Timket (Epiphany)', 0, 19], ['Independence Day', 4, 24], ['Martyrs’ Day', 5, 20], ['Start of the Armed Struggle', 8, 1], ['Enkutatash / Kudus Yohannes (New Year)', 8, 11], ['Meskel', 8, 27]];
  for (const yy of [y, y + 1]) for (const [name, m, d] of fixed) push(name, new Date(yy, m, d));
  // Orthodox Easter (Fasika): Julian computus + 13 days
  for (const yy of [y, y + 1]) { const a = yy % 4, b = yy % 7, c = yy % 19, dd = (19 * c + 15) % 30, e = (2 * a + 4 * b - dd + 34) % 7, mo = Math.floor((dd + e + 114) / 31), da = ((dd + e + 114) % 31) + 1; push('Fasika (Easter)', new Date(yy, mo - 1, da + 13)); }
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric' });
    if (f.resolvedOptions().calendar.startsWith('islamic')) for (let i = 0; i <= days; i++) {
      const d = new Date(today.getTime() + i * 864e5), p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value])), key = `${+p.month}-${+p.day}`;
      const name = { '9-1': 'Ramadan begins', '10-1': 'Eid al-Fitr', '12-10': 'Eid al-Adha', '3-12': 'Mawlid' }[key];
      if (name) out.push({ name, inDays: i, date: d, approx: true });
    }
  } catch { /* no Islamic calendar in this browser */ }
  return out.sort((a, b) => a.inDays - b.inDays);
}

async function renderToday() {
  const box = $('checklist'); if (!box) return;
  const hr = new Date().getHours(), greet = hr < 5 ? 'Good evening' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const first = String(me.name || '').split(' ')[0];
  const [bdays, events, otd, about, mystery, hist, settings] = await Promise.all([api('GET', '/api/birthdays').catch(() => []), api('GET', '/api/events').catch(() => []), api('GET', '/api/on-this-day').catch(() => []),
    api('GET', '/api/missing/about-me').catch(() => []), window.mysteryOpenCount ? mysteryOpenCount() : Promise.resolve(0), api('GET', '/api/history').catch(() => []), api('GET', '/api/settings').catch(() => ({}))]);
  const rows = [], row = (icon, text, when, onclick, cls) => rows.push(h('button', { type: 'button', class: 'today-row' + (cls ? ' ' + cls : ''), onclick }, h('span', { class: 'ic' }, ic(icon)), h('span', { class: 'tx' }, text), when ? h('span', { class: 'when' }, when) : null));
  const dayWord = n => n === 0 ? 'Today!' : n === 1 ? 'Tomorrow' : `in ${n} days`;
  if (about.length) row('alert', 'Someone may be looking for you', 'Review', () => showView('missing'), 'urgent');
  bdays.filter(b => b.inDays <= 7).slice(0, 3).forEach(b => row('gift', b.turning ? `${b.name}'s birthday (turning ${b.turning})` : `${b.name}'s birthday`, dayWord(b.inDays), () => showView('family')));
  events.filter(e => !e.past).slice(0, 2).forEach(e => row('calendar', e.title, e.date, () => showView('events')));
  upcomingHolidays(14).slice(0, 2).forEach(hd => row('heart', hd.approx ? hd.name + ' (approx.)' : hd.name, dayWord(hd.inDays), () => {}, 'holiday'));
  if (mystery) row('image', `Old photos to name: ${mystery}`, 'Open', () => window.openMystery && openMystery());
  otd.slice(0, 1).forEach(o => row('clock', o.text ? o.text.slice(0, 60) : o.who, o.yearsAgo === 1 ? '1 year ago' : `${o.yearsAgo} years ago`, () => {}));
  const prompt = promptOfWeek();
  // one gentle next step for new accounts, never a long checklist
  const mep = (typeof people !== 'undefined' ? people : []).find(p => p.id === me.personId) || {};
  const steps = [
    { done: !!(mep.fatherId || mep.motherId), text: 'Add your parents to the tree', cta: 'Add parents', go: () => showView('tree') },
    { done: !!me.invited, text: 'Invite one relative to join', cta: 'Invite', go: () => openInviteHub() },
    { done: !!(settings.hometown || hist.length), text: 'Join your hometown or school community', cta: 'Find it', go: () => window.openPlaces ? openPlaces() : showView('settings') },
    { done: !!me.avatar, text: 'Add a profile photo', cta: 'Add photo', go: () => openProfile(me.id) },
    { done: !!settings.discoverable, text: 'Let old friends find you', cta: 'Open settings', go: () => showView('settings') },
  ];
  const next = steps.find(s => !s.done), doneN = steps.filter(s => s.done).length;
  put(box, h('div', { class: 'card today' },
    h('div', { class: 'today-head' }, h('div', { class: 'grow' }, h('b', {}, `${greet}, ${first}`), h('small', { class: 'muted', style: 'display:block' }, fmtDate(Date.now(), { weekday: 'long', month: 'long', day: 'numeric' }))),
    ),
    ...(rows.length ? rows : [h('div', { class: 'muted', style: 'padding:6px 0' }, 'You are all caught up. Why not share a memory?')]),
    next ? h('div', { class: 'next-step' }, h('div', { class: 'dots', 'aria-hidden': 'true' }, ...steps.map(s => h('i', { class: s.done ? 'on' : '' }))),
      h('div', { class: 'grow' }, h('small', { class: 'muted' }, `Getting started · ${doneN} of ${steps.length}`), h('div', {}, h('b', {}, next.text))), h('button', { type: 'button', class: 'primary', onclick: next.go }, next.cta)) : null,
    h('div', { class: 'prompt' }, h('small', { class: 'muted' }, 'Story of the week'), h('div', {}, prompt),
      h('button', { type: 'button', class: 'ghost-btn', onclick: () => { const c = window.__composer; if (c) { c.fill(prompt + '\n\n#familystory '); c.focus(); } } }, ic('edit'), h('span', {}, 'Answer')))));
}

// ---------- QR codes (for invites at weddings, funerals and reunions) ----------
function showQr(url, title) {
  let svg = null;
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = new DOMParser().parseFromString(q.createSvgTag({ cellSize: 6, margin: 12, scalable: true }), 'image/svg+xml').documentElement; } catch { /* too long for a QR code */ }
  if (!svg) return toast('This link is too long for a QR code.');
  svg.setAttribute('class', 'qr-img'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code');
  openModal(h('h3', {}, title || 'QR code'), h('p', { class: 'muted' }, 'Anyone who scans this with their phone camera opens the link.'),
    h('div', { class: 'qr-wrap' }, svg), h('small', { class: 'qr-url', dir: 'ltr' }, url),
    h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast(url); } } }, ic('link'), h('span', {}, 'Copy link')),
      h('button', { type: 'button', class: 'ghost-btn', onclick: () => { document.body.classList.add('printing-qr'); window.print(); setTimeout(() => document.body.classList.remove('printing-qr'), 500); } }, ic('print'), h('span', {}, 'Print')),
      h('button', { onclick: closeModal }, 'Close')));
}

// ---------- Villages and towns ----------
async function openPlaces() {
  const list = h('div', { class: 'place-list' }), sugBox = h('div', { class: 'place-list' });
  const box = h('input', { type: 'search', placeholder: 'Search a village, town or city…', 'aria-label': 'Search a village, town or city', autocomplete: 'off' });
  const row = p => h('div', { class: 'mini place-row' }, ic('pin'), h('div', { class: 'grow' }, h('b', {}, p.name), h('small', { class: 'muted', style: 'display:block' }, [p.region, p.country].filter(Boolean).join(', '))),
    h('small', { class: 'muted' }, p.members ? (p.members === 1 ? '1 member' : `${p.members} members`) : 'Be the first'),
    h('button', { type: 'button', class: p.joined ? 'ghost-btn sm' : 'primary sm', onclick: async () => {
      if (p.groupId && p.joined) { closeModal(); return openGroup(p.groupId); }
      const r = await act(() => api('POST', '/api/places/community', { name: p.name, countryCode: p.countryCode, region: p.region })); if (!r) return;
      closeModal(); toast(r.created ? 'You started this community.' : 'You joined.'); openGroup(r.id);
    } }, p.joined ? 'Open' : 'Join'));
  const show = (el, items, empty) => put(el, ...(items.length ? items.map(row) : [h('p', { class: 'muted' }, empty)]));
  let timer = 0;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = box.value.trim(), searching = q.length >= 2;
    sugBox.classList.toggle('hidden', searching); const hd = document.getElementById('place-sug-h'); if (hd) hd.classList.toggle('hidden', searching);
    if (!searching) return put(list);
    show(list, await api('GET', '/api/places/communities?q=' + encodeURIComponent(q)).catch(() => []), 'No match. Try another spelling.');
  }, 250); });
  openModal(h('h3', {}, 'Villages and towns'), h('p', { class: 'muted' }, 'Every place has a community. Join the one you come from and meet people who know it.'), box,
    h('b', { class: 'sec-label', id: 'place-sug-h' }, 'From your profile'), sugBox, list, h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
  const sug = await api('GET', '/api/places/suggested').catch(() => []);
  if (sug.length) show(sugBox, sug, ''); else { put(sugBox); const hd = document.getElementById('place-sug-h'); if (hd) hd.remove(); }
  box.focus();
}

// ---------- voice notes ----------
const fmtClock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function voiceNote(a) {
  return h('div', { class: 'voice-note' }, ic('mic'), h('audio', { src: a.url, controls: 'controls', preload: 'metadata' }), a.dur ? h('small', { class: 'muted' }, fmtClock(a.dur)) : null);
}
const pickMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
// record, review, upload; then call onDone({ file, url, dur })
function startVoice(onDone) {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) return toast('This browser cannot record audio. Try Chrome, Safari or Firefox.');
  let rec = null, stream = null, chunks = [], t0 = 0, timer = 0, blob = null, dur = 0;
  const clock = h('div', { class: 'vr-clock' }, '0:00'), err = h('div', { class: 'error' }), body = h('div', { class: 'vr' });
  const stopTracks = () => { clearInterval(timer); if (stream) stream.getTracks().forEach(tr => tr.stop()); stream = null; };
  const watch = setInterval(() => { if ($('modal').classList.contains('hidden')) { stopTracks(); clearInterval(watch); } }, 500);   // closing the pop-up must turn the microphone off
  const cancel = () => { if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop(); } catch { /* already stopped */ } } stopTracks(); closeModal(); };
  const idle = () => { clock.textContent = '0:00'; put(body, clock, h('p', { class: 'muted' }, 'Tap the red button and talk. Tap again to stop.'),
    h('button', { type: 'button', class: 'vr-rec', 'aria-label': 'Start recording', onclick: begin }, ic('mic')), err); };
  async function begin() {
    err.textContent = '';
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { err.textContent = 'Allow the microphone to record.'; return; }
    const mime = pickMime(); chunks = [];
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => { stopTracks(); blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }); dur = Math.max(1, Math.round((Date.now() - t0) / 1000)); review(); };
    rec.start(); t0 = Date.now();
    timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); clock.textContent = fmtClock(s); if (s >= 300) rec.stop(); }, 250);
    put(body, clock, h('p', { class: 'muted' }, 'Recording…'), h('button', { type: 'button', class: 'vr-rec on', 'aria-label': 'Stop recording', onclick: () => rec.stop() }, ic('x')), err);
  }
  function review() {
    put(body, h('audio', { src: URL.createObjectURL(blob), controls: 'controls' }),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: idle }, 'Record again'), h('button', { type: 'button', class: 'primary', onclick: upload }, ic('send'), h('span', {}, 'Use this'))), err);
  }
  async function upload() {
    err.textContent = 'Uploading…';
    try {
      const r = await fetch('/api/upload/audio', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Upload failed.');
      closeModal(); onDone({ file: d.file, url: d.url, dur });
    } catch (e) { err.textContent = e.message; }
  }
  openModal(h('h3', {}, 'Voice message'), body, h('div', { class: 'acts' }, h('button', { type: 'button', onclick: cancel }, 'Cancel')));
  idle();
}

// ---------- Who is this? ----------
async function mysteryOpenCount() { try { return (await api('GET', '/api/mystery/count')).open; } catch { return 0; } }

function openMysteryForm(after) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Photo' });
  const caption = h('input', { placeholder: 'What do you know about it? (optional)', maxlength: 300 });
  const year = h('input', { type: 'number', placeholder: 'Year (about)', min: 1800, max: new Date().getFullYear() });
  const place = h('input', { placeholder: 'Place (optional)', maxlength: 100 });
  const err = h('div', { class: 'error' });
  const go = h('button', { type: 'button', class: 'primary', onclick: async () => {
    if (!file.files[0]) { err.textContent = 'Add the photo first.'; return; }
    go.disabled = true;
    const r = await act(async () => api('POST', '/api/mystery', { photo: await shrinkImage(file.files[0]), caption: caption.value, year: year.value, place: place.value }), err);
    go.disabled = false;
    if (r) { closeModal(); toast('Posted. Your relatives can help now.'); if (typeof after === 'function') after(); else openMystery(); }
  } }, 'Ask my family');
  openModal(h('h3', {}, 'Who is this?'), h('p', { class: 'muted' }, 'Add an old photo. Relatives in your tree can suggest who is in it, and you confirm the right name.'),
    h('label', {}, 'Photo', file), h('label', {}, 'About the photo', caption), h('div', { class: 'row' }, h('label', { style: 'flex:1' }, 'Year', year), h('label', { style: 'flex:2' }, 'Place', place)), err,
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: closeModal }, 'Close'), go));
}

function mysteryCard(m, reload) {
  const err = h('div', { class: 'error' });
  const guessIn = h('input', { placeholder: 'Who do you think this is?', maxlength: 80, 'aria-label': 'Who do you think this is?' });
  const refresh = () => reload();
  const suggest = async () => { if (!guessIn.value.trim()) return; const r = await act(() => api('POST', `/api/mystery/${m.id}/guess`, { name: guessIn.value }), err); if (r) refresh(); };
  guessIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); suggest(); } };
  const confirmFor = g => {
    const sel = h('select', { 'aria-label': 'Add the photo to this person’s page' }, h('option', { value: '' }, 'Do not add to a page'),
      ...(typeof people !== 'undefined' ? people : []).map(p => h('option', { value: p.id, selected: p.name.toLowerCase() === g.name.toLowerCase() ? 'selected' : null }, p.name)));
    const e2 = h('div', { class: 'error' });
    openModal(h('h3', {}, `Confirm: ${g.name}`), h('p', { class: 'muted' }, 'Everyone who helped will be thanked. You can also keep the photo as a memory on their page.'), h('label', {}, 'Add the photo to', sel), e2,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: closeModal }, 'Cancel'),
        h('button', { type: 'button', class: 'primary', onclick: async () => { const r = await act(() => api('POST', `/api/mystery/${m.id}/solve`, { guessId: g.id, personId: sel.value || undefined }), e2); if (r) { closeModal(); toast('Confirmed. Thank you!'); refresh(); } } }, 'Confirm')));
  };
  return h('div', { class: 'card mystery-card' },
    h('img', { class: 'mystery-img', src: m.photo, alt: m.caption || 'Old family photo', loading: 'lazy' }),
    h('div', { class: 'mystery-body' },
      h('div', { class: 'mystery-meta' }, h('b', {}, [m.year, m.place].filter(Boolean).join(' · ') || 'Old photo'), h('small', { class: 'muted' }, `Posted by ${m.author.name} · ${ago(m.ts)}`)),
      m.caption ? h('div', { dir: 'auto' }, m.caption) : null,
      m.solved ? h('div', { class: 'mystery-solved' }, ic('check'), h('b', {}, `Named: ${m.solved.name}`)) : null,
      ...m.guesses.map(g => h('div', { class: 'mini guess' + (g.right ? ' right' : '') },
        h('div', { class: 'grow' }, h('b', {}, g.name), g.note ? h('small', { class: 'muted', style: 'display:block', dir: 'auto' }, g.note) : null, h('small', { class: 'muted' }, g.by.name)),
        h('small', { class: 'muted' }, g.votes === 1 ? '1 agrees' : `${g.votes} agree`),
        m.status === 'open' ? h('button', { type: 'button', class: 'ghost-btn sm' + (g.iVoted ? ' on' : ''), onclick: async () => { if (await act(() => api('POST', `/api/mystery/${m.id}/vote`, { guessId: g.id }), err)) refresh(); } }, g.iVoted ? 'You agree' : 'I agree') : null,
        m.status === 'open' && m.mine ? h('button', { type: 'button', class: 'primary sm', onclick: () => confirmFor(g) }, 'This is right') : null)),
      m.status === 'open' ? h('div', { class: 'guess-form' }, guessIn, h('button', { type: 'button', class: 'primary', onclick: suggest }, 'Suggest')) : null,
      err,
      m.mine ? h('div', { class: 'acts', style: 'justify-content:flex-start' },
        m.status === 'solved' ? h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { if (await act(() => api('POST', `/api/mystery/${m.id}/reopen`, {}))) refresh(); } }, 'Ask again') : null,
        h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { if (confirm('Delete this photo?') && await act(() => api('DELETE', `/api/mystery/${m.id}`))) refresh(); } }, 'Delete')) : null));
}

async function openMystery(status = 'open') {
  const list = h('div', { class: 'mystery-list' });
  const tabs = h('div', { class: 'gtabs', role: 'tablist' });
  const load = async () => {
    put(tabs, ...[['open', 'Waiting for names'], ['solved', 'Named']].map(([k, label]) => h('button', { type: 'button', role: 'tab', class: k === status ? 'on' : '', onclick: () => { status = k; load(); } }, label)));
    const items = await api('GET', '/api/mystery?status=' + status).catch(() => []);
    put(list, ...(items.length ? items.map(m => mysteryCard(m, load)) : [h('p', { class: 'muted', style: 'padding:14px 0' }, status === 'open' ? 'No photos are waiting. Add an old photo and ask your family who is in it.' : 'Nothing has been named yet.')]));
    if (window.loadFamilyHub && !$('view-family').classList.contains('hidden')) loadFamilyHub();
    if (window.refreshSummary) refreshSummary();
  };
  openModal(h('h3', {}, 'Who is this?'), h('div', { class: 'acts', style: 'justify-content:flex-start;margin:0 0 6px' }, h('button', { type: 'button', class: 'primary', onclick: () => openMysteryForm() }, ic('plus'), h('span', {}, 'Add a photo'))), tabs, list,
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, 'Close')));
  load();
}
