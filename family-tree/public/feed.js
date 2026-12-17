'use strict';
// Facebook-style home feed, composer, posts (likes / comments) and profile pages.

let feedPhoto = null, feedOldest = null;

// ---------- sidebars ----------
function renderSides() {
  const L = $('feed-left'); L.replaceChildren(
    h('button', { class: 'short', onclick: () => openProfile(me.id) }, avatar(me, 36), me.name),
    h('button', { class: 'short', onclick: () => showView('tree') }, h('span', { class: 'ic' }, ic('tree')), t('nav_tree')),
    h('button', { class: 'short', onclick: () => showView('discover') }, h('span', { class: 'ic' }, ic('users')), t('nav_find')),
    h('button', { class: 'short', onclick: () => showView('events') }, h('span', { class: 'ic' }, ic('calendar')), 'Family events'),
    h('button', { class: 'short', onclick: () => showView('messages') }, h('span', { class: 'ic' }, ic('chat')), t('nav_messages')),
    h('button', { class: 'short', onclick: () => showView('settings') }, h('span', { class: 'ic' }, ic('settings')), t('settings')));
  const R = $('feed-right');
  Promise.all([api('GET', '/api/suggestions').catch(() => []), api('GET', '/api/tree-matches').catch(() => []), api('GET', '/api/chats').catch(() => []),
    api('GET', '/api/birthdays').catch(() => []), api('GET', '/api/events').catch(() => []), api('GET', '/api/on-this-day').catch(() => [])])
    .then(([sug, trees, chats, bdays, events, otd]) => {
    const cards = [];
    if (bdays.length) cards.push(h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('gift'), 'Birthdays'),
      ...bdays.slice(0, 5).map(b => h('div', { class: 'mini' }, h('span', {}, b.name + (b.turning ? ` (${b.turning})` : '')),
        h('span', { class: 'when' }, b.inDays === 0 ? 'Today!' : b.inDays === 1 ? 'Tomorrow' : `in ${b.inDays} days`),
        CAL === 'eritrean' && h('small', { class: 'cal-alt' }, fmtDate(Date.now() + b.inDays * 864e5, { month: 'short', day: 'numeric' }))))));
    const upcoming = events.filter(e => !e.past).slice(0, 3);
    cards.push(h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('calendar'), 'Family events'),
      ...(upcoming.length ? upcoming.map(e => h('div', { class: 'mini', style: 'cursor:pointer', onclick: () => showView('events') }, h('span', {}, e.title), h('span', { class: 'when' }, e.date))) : [h('span', { class: 'muted' }, 'Nothing planned yet.')]),
      h('button', { class: 'ghost-btn', onclick: () => showView('events') }, upcoming.length ? 'See all' : 'Plan an event')));
    if (otd.length) cards.push(h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('clock'), 'On this day'),
      ...otd.map(o => h('div', {}, h('small', { class: 'muted' }, `${o.yearsAgo} year${o.yearsAgo === 1 ? '' : 's'} ago · ${o.who}`), o.text && h('div', {}, o.text.slice(0, 140)), o.photo && h('img', { class: 'light-img', src: o.photo, alt: '' })))));
    const unclaimed = people.filter(p => !p.claimed && !p.deathYear).slice(0, 4);
    if (unclaimed.length) cards.push(h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('mail'), 'Invite your relatives'), h('small', { class: 'muted' }, 'Send a link so they can join the tree.'),
      ...unclaimed.map(p => h('div', { class: 'mini' }, h('span', {}, p.name), h('button', { class: 'wa ghost-btn sm', style: 'margin-inline-start:auto', onclick: async () => {
        const r = await act(() => api('POST', `/api/people/${p.id}/invite`)); if (!r) return;
        me.invited = true;
        window.open('https://wa.me/?text=' + encodeURIComponent(inviteMessage(p, `${location.origin}/join/${r.token}`)), '_blank', 'noopener');
      } }, ic('whatsapp'), h('span', {}, 'WhatsApp'))))));
    if (sug.length) cards.push(h('div', { class: 'card' }, h('b', {}, t('suggestions')),
      ...sug.slice(0, 4).map(s => h('div', { class: 'card item', style: 'box-shadow:none;padding:6px 0;margin:0' }, userLine(s.user), connectBox(s.user, s.kind === 'school' ? 'classmate' : 'neighbor', s.connection)))));
    if (trees.length) cards.push(h('div', { class: 'card' }, h('b', {}, t('relatives')),
      ...trees.slice(0, 3).map(tr => h('div', { style: 'padding:6px 0' }, userLine(tr.user), h('small', { class: 'muted' }, `${tr.matchCount} possible shared relative${tr.matchCount === 1 ? '' : 's'}`)))));
    const fam = chats.filter(c => c.family);
    if (fam.length) cards.push(h('div', { class: 'card' }, h('b', {}, t('your_family')),
      ...fam.map(c => h('div', { class: 'short', onclick: () => openProfile(c.user.id) }, avatar(c.user, 32), c.user.name))));
    R.replaceChildren(...cards);
  });
}

// ---------- feed ----------
function loadFeedView() {
  $('comp-av').replaceChildren(avatar(me, 40));
  paintAudience();
  renderChecklist();
  renderSides();
  loadPosts(true);
}
async function loadPosts(reset) {
  if (reset) $('posts').replaceChildren(h('div', { class: 'card skeleton' }), h('div', { class: 'card skeleton' }));
  const posts = await api('GET', '/api/feed' + (!reset && feedOldest ? `?before=${feedOldest}` : '')).catch(() => []);
  const box = $('posts');
  if (reset) { box.replaceChildren(); feedOldest = null; }
  posts.forEach(p => box.append(renderPost(p)));
  if (posts.length) feedOldest = posts[posts.length - 1].ts;
  $('more-posts').classList.toggle('hidden', posts.length < 20);
  if (reset && !posts.length) box.append(h('div', { class: 'card empty-card' }, ic('chat', 'big'), h('b', {}, t('no_posts')), h('button', { class: 'primary', onclick: () => $('comp-text').focus() }, 'Write a post')));
}
$('more-posts').onclick = () => loadPosts(false);

$('comp-photo').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  feedPhoto = await shrinkImage(f);
  $('comp-preview').src = feedPhoto; $('comp-preview').classList.remove('hidden');
};
$('comp-post').onclick = async () => {
  const text = $('comp-text').value;
  if (!text.trim() && !feedPhoto) return;
  $('comp-post').disabled = true;
  const ok = await act(() => api('POST', '/api/posts', { text, photo: feedPhoto, audience: $('comp-aud').value }), $('comp-error'));
  $('comp-post').disabled = false;
  if (ok) {
    $('comp-text').value = ''; feedPhoto = null; $('comp-photo').value = ''; $('comp-preview').classList.add('hidden'); $('comp-error').textContent = '';
    loadPosts(true);
  }
};

function renderPost(p) {
  const root = h('div', { class: 'card post' });
  const likeBtn = h('button', {}, '');
  const stats = h('span', {});
  const cmtBox = h('div', { class: 'comments' });
  const paint = () => {
    likeBtn.replaceChildren(ic('like'), h('span', {}, p.liked ? t('liked') : t('like')));
    likeBtn.className = p.liked ? 'on' : '';
    stats.replaceChildren(...(p.likes ? [ic('like', 'sm'), ' ' + p.likes] : []));
    cmtCount.textContent = p.commentCount ? `${p.commentCount} comment${p.commentCount === 1 ? '' : 's'}` : '';
  };
  const cmtCount = h('span', {});
  const paintComments = () => cmtBox.replaceChildren(...p.comments.map(c => h('div', { class: 'cmt' }, avatar(c.author, 32),
    h('div', {}, h('div', { class: 'cmt-bubble', dir: 'auto' }, h('b', { onclick: () => openProfile(c.author.id) }, c.author.name), c.text),
      h('small', {}, ago(c.ts), (c.mine || p.mine) && h('button', { onclick: async () => { await act(() => api('DELETE', `/api/posts/${p.id}/comments/${c.id}`)); p.comments = p.comments.filter(x => x.id !== c.id); p.commentCount--; paintComments(); paint(); } }, t('delete')))))));
  const input = h('input', { placeholder: t('comment_ph'), maxlength: 1000 });
  const form = h('form', { class: 'cmt-form', onsubmit: async e => {
    e.preventDefault();
    if (!input.value.trim()) return;
    const c = await act(() => api('POST', `/api/posts/${p.id}/comments`, { text: input.value }));
    if (c) { p.comments.push(c); p.commentCount++; input.value = ''; paintComments(); paint(); }
  } }, avatar(me, 32), input);

  root.append(
    h('div', { class: 'post-head' }, h('span', { style: 'cursor:pointer', onclick: () => openProfile(p.author.id) }, avatar(p.author, 40)),
      h('div', { class: 'grow' }, h('b', { onclick: () => openProfile(p.author.id) }, p.author.name), h('small', { style: 'display:block' }, `${ago(p.ts)} · ${p.audience === 'friends' ? t('aud_friends') : t('aud_family')}`)),
      !p.mine && h('button', { class: 'ghost-btn', title: 'Report this post', 'aria-label': 'Report this post', onclick: () => reportUser(p.author, p.id) }, ic('flag')),
      p.mine && h('button', { class: 'ghost-btn', onclick: async () => { if (confirm('Delete this post?')) { await act(() => api('DELETE', '/api/posts/' + p.id)); root.remove(); } } }, ic('x'))),
    p.text && h('div', { class: 'post-text', dir: 'auto' }, p.text),
    p.photo ? h('img', { class: 'post-photo', src: p.photo, alt: 'Post photo', loading: 'lazy' }) : '',
    h('div', { class: 'post-stats' }, stats, cmtCount),
    h('div', { class: 'post-actions' }, likeBtn, h('button', { onclick: () => input.focus() }, ic('chat'), h('span', {}, t('comment')))),
    cmtBox, h('div', { class: 'comments' }, form));
  likeBtn.onclick = async () => {
    const r = await act(() => api('POST', `/api/posts/${p.id}/like`));
    if (r) { p.liked = r.liked; p.likes = r.likes; paint(); }
  };
  paint(); paintComments();
  return root;
}

// ---------- profiles ----------
async function openProfile(userId) {
  showView('profile');
  const body = $('profile-body');
  body.replaceChildren(h('p', { class: 'muted', style: 'padding:20px' }, '…'));
  const r = await api('GET', `/api/users/${userId}`).catch(e => ({ error: e.message }));
  if (r.error) { body.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'card' }, r.error))); return; }
  const u = r.user, self = r.relation === 'self';
  const hue = [...u.name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const actions = h('div', { class: 'acts' });
  const coverStyle = u.cover ? `background:center/cover url(${u.cover})` : `background:linear-gradient(135deg,hsl(${hue} 60% 55%),hsl(${(hue + 60) % 360} 60% 40%))`;
  if (self) {
    const f = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden' });
    f.onchange = async () => {
      if (!f.files[0]) return;
      const photo = await shrinkImage(f.files[0], 512);
      const ok = await act(() => api('PUT', '/api/avatar', { photo }));
      if (ok) { me.avatar = ok.avatar; renderChrome(); openProfile(me.id); }
    };
    const cf = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden' });
    cf.onchange = async () => {
      if (!cf.files[0]) return;
      const photo = await shrinkImage(cf.files[0], 1600);
      const ok = await act(() => api('PUT', '/api/cover', { photo }));
      if (ok) { me.cover = ok.cover; openProfile(me.id); }
    };
    actions.append(h('button', { onclick: () => f.click() }, ic('image'), h('span', {}, t('edit_photo'))), f,
      h('button', { onclick: () => cf.click() }, ic('image'), h('span', {}, u.cover ? 'Change cover' : 'Add cover photo')), cf,
      h('button', { onclick: () => showView('settings') }, t('settings')));
  } else {
    if (r.canMessage) actions.append(h('button', { onclick: () => openChatWith(u) }, ic('chat'), h('span', {}, t('message'))));
    if (r.connection && r.connection.status === 'connected') actions.append(h('span', { class: 'tag ok' }, ic('check'), r.connection.kind || 'Connected'));
    else if (r.relation !== 'family') actions.append(connectBox(u, 'friend', r.connection));
    actions.append(h('button', { onclick: () => reportUser(u) }, 'Report / block'));
  }
  const about = h('div', { class: 'card' }, h('b', {}, t('about')),
    u.bio && h('div', {}, u.bio), u.city && h('div', { class: 'with-ic' }, ic('pin'), u.city),
    r.relation !== 'self' && h('div', {}, h('span', { class: 'pill' }, r.relation === 'family' ? 'Family' : r.relation === 'connected' ? 'Connected' : 'Eri-Fam member')),
    r.treePeople ? h('div', { class: 'muted' }, `${r.treePeople} people in the family tree`) : null,
    r.mutual.length ? h('div', {}, h('b', { class: 'muted' }, 'You both: '), r.mutual.map(m => m.name).join(' · ')) : null,
    ...r.history.map(x => h('div', { class: 'muted with-ic' }, ic(x.kind === 'school' ? 'school' : 'building'), `${x.name}${x.city ? ', ' + x.city : ''} ${years(x.fromYear, x.toYear)}`)));
  const postsBox = h('div', { class: 'col' });
  body.replaceChildren(
    h('div', { class: 'profile-wrap' },
      h('div', { class: 'cover', style: coverStyle }),
      h('div', { class: 'profile-head' }, avatar(u, 120), h('div', { class: 'grow' }, h('h1', {}, u.name), u.city && h('div', { class: 'muted' }, u.city)), actions)),
    h('div', { class: 'profile-cols' }, h('div', { class: 'col' }, about), postsBox));
  const posts = await api('GET', `/api/feed?author=${u.id}`).catch(() => []);
  postsBox.replaceChildren(...(posts.length ? posts.map(renderPost) : [h('div', { class: 'card muted' }, t('no_posts'))]));
}

// ---------- audience hint under the composer ----------
function paintAudience() {
  $('aud-hint').textContent = $('comp-aud').value === 'friends'
    ? 'Visible to your family and the people you are connected with.' : 'Only people in your family tree can see this.';
}
$('comp-aud').onchange = paintAudience;

// ---------- "Get started" checklist for new accounts ----------
async function renderChecklist() {
  const box = $('checklist');
  if (localStorage.getItem('checklist-off')) return box.replaceChildren();
  const [s, hist] = await Promise.all([api('GET', '/api/settings').catch(() => ({})), api('GET', '/api/history').catch(() => [])]);
  const mep = people.find(p => p.id === me.personId) || {};
  const items = [
    { done: !!(mep.fatherId || mep.motherId), text: 'Add your parents to the tree', go: () => showView('tree') },
    { done: !!me.avatar, text: 'Add a profile photo', go: () => openProfile(me.id) },
    { done: !!me.invited, text: 'Invite a relative to join', go: () => showView('tree') },
    { done: hist.length > 0, text: 'Add a school or neighborhood', go: () => showView('settings') },
    { done: !!s.discoverable, text: 'Let old friends find you', go: () => showView('settings') },
  ];
  const left = items.filter(i => !i.done).length;
  if (!left) return box.replaceChildren();
  box.replaceChildren(h('div', { class: 'card checklist' },
    h('div', { class: 'cl-head' }, h('b', {}, 'Get started'), h('span', { class: 'muted' }, `${items.length - left} / ${items.length}`),
      h('button', { class: 'ghost-btn', title: 'Hide', 'aria-label': 'Hide', onclick: () => { localStorage.setItem('checklist-off', '1'); box.replaceChildren(); } }, ic('x'))),
    h('div', { class: 'cl-bar' }, h('i', { style: `width:${Math.round((items.length - left) / items.length * 100)}%` })),
    ...items.map(i => h('button', { class: 'cl-row' + (i.done ? ' done' : ''), disabled: i.done, onclick: i.go },
      h('span', { class: 'cl-dot' }, i.done ? ic('check') : null), h('span', {}, i.text)))));
}
