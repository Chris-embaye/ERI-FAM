'use strict';
// Social features: composer (photos, video, @mentions, #hashtags), post cards (reactions, sharing, editing), stories, groups, Explore, follow.

const REACTS = [['like', 'like', 'Like'], ['love', 'heart', 'Love'], ['celebrate', 'gift', 'Celebrate'], ['sad', 'candle', 'Sad']];
const AUD_HINT = { family: 'Only people in your family tree can see this.', friends: 'Visible to your family and the people you are connected with.',
  public: 'Anyone on Eri-Fam can see this, and people who follow you will see it in their feed.' };
const AUD_LABEL = { family: 'aud_family', friends: 'aud_friends' };

function initSocial() {
  if (window.initV6) initV6();
  if (window.initV8) initV8();
  if (window.initV9) initV9();
  if (window.initV13) initV13();
  if (window.initV15) initV15();
  if (window.initV16) initV16();
  if (window.initV17) initV17();
  if (window.initV18) initV18();
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es[0].isIntersecting) $('more-posts').click(); }, { rootMargin: '300px' }).observe($('more-posts'));
  $('m-groups').onclick = () => { $('menu').classList.add('hidden'); showView('groups'); };
  $('m-explore').onclick = () => { $('menu').classList.add('hidden'); showView('explore'); };
  $('new-group').onclick = openCreateGroup;
  let gt = null; $('group-q').oninput = () => { clearTimeout(gt); gt = setTimeout(loadGroups, 250); };
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'groups') loadGroups(); if (v === 'explore' && !keep) loadExplore(); };
}

// ---------- uploads ----------
const uploadPhoto = async file => { file = await editBeforeUpload(file); return api('POST', '/api/upload/photo', { photo: await shrinkImage(file) }); };
async function uploadVideo(file) {
  file = await editBeforeUpload(file);   // filters, trimming and music (the person can skip with “Use original”)
  if (file.size > 80e6) throw new Error('Video is too large (max 80 MB).');
  const r = await fetch('/api/upload/video', { method: 'POST', headers: { 'Content-Type': file.type || 'video/mp4' }, body: file });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Upload failed.');
  return d;
}

// ---------- text with #hashtags and @mentions ----------
// replaceChildren() turns false/null into the words "false"/"null"; this skips them
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function richText(text, mentions = []) {
  const names = mentions.map(m => '@' + esc(m.name));
  const re = new RegExp('(' + ['https?:\\/\\/[^\\s<>"\']+', ...names, '#[\\p{L}\\p{N}_]{2,40}'].join('|') + ')', 'gu');
  return text.split(re).map((part, i) => {
    if (i % 2 === 0) return part;
    if (/^https?:\/\//.test(part)) { const m = part.match(/^(.*?)([.,;:!?)\]]*)$/); return [h('a', { href: m[1], target: '_blank', rel: 'noopener noreferrer nofollow', class: 'lnk' }, m[1]), m[2]]; }
    if (part[0] === '#') return h('button', { type: 'button', class: 'lnk', onclick: () => openTag(part.slice(1).toLowerCase()) }, part);
    const m = mentions.find(x => '@' + x.name === part);
    return h('button', { type: 'button', class: 'lnk', onclick: () => m && openProfile(m.id) }, part);
  }).flat();
}

// ---------- full-screen photo viewer ----------
function openLightbox(urls, i = 0, opts = {}) {
  const img = h('img', { alt: '' }), close = () => { document.removeEventListener('keydown', key); box.remove(); };
  const show = n => { i = (n + urls.length) % urls.length; img.src = urls[i]; };
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', onclick: e => { if (e.target === box) close(); } }, img,
    h('button', { class: 'lb-x', type: 'button', 'aria-label': 'Close', onclick: close }, ic('x')),
    ...(opts.share ? [h('button', { class: 'lb-x lb-share', type: 'button', 'aria-label': 'Share photo', onclick: () => sharePicture(urls[i], 'eri-fam-photo') }, ic('share'))] : []),
    ...(urls.length > 1 ? [h('button', { class: 'lb-n prev', type: 'button', 'aria-label': 'Previous', onclick: () => show(i - 1) }, '‹'), h('button', { class: 'lb-n next', type: 'button', 'aria-label': 'Next', onclick: () => show(i + 1) }, '›')] : []));
  document.addEventListener('keydown', key); document.body.append(box); show(i);
}

// ---------- composer ----------
function buildComposer({ groupId = null, onPosted, placeholder } = {}) {
  const st = { photos: [], video: null, audio: null, mentions: new Map() };
  const pb = pollBuilder();
  const ta = h('textarea', { rows: 2, placeholder: placeholder || t('composer_ph'), maxlength: 3000 });
  const strip = h('div', { class: 'comp-strip' }), err = h('div', { class: 'error' }), hint = h('small', { class: 'muted' });
  const box = h('div', { class: 'mention-box hidden', role: 'listbox' });
  const aud = h('select', { 'aria-label': 'Who can see this' }, h('option', { value: 'family' }, t('aud_family')), h('option', { value: 'friends' }, t('aud_friends')), h('option', { value: 'public' }, 'Public'));
  const postBtn = h('button', { class: 'primary', type: 'button' }, t('post'));
  const paintHint = () => { hint.textContent = groupId ? 'Visible to members of this group.' : AUD_HINT[aud.value]; };
  const defAud = me && me.settings && me.settings.privacy && me.settings.privacy.defaultAudience; if (defAud && !groupId) aud.value = defAud;
  aud.onchange = paintHint; paintHint();
  const paintStrip = () => {
    strip.replaceChildren(...st.photos.map((p, i) => h('div', { class: 'thumb' }, h('img', { src: p.url, alt: '' }), h('button', { type: 'button', 'aria-label': 'Remove photo', onclick: () => { st.photos.splice(i, 1); paintStrip(); } }, ic('x')))),
      ...(st.video ? [h('div', { class: 'thumb' }, h('video', { src: st.video.url, muted: 'muted', preload: 'metadata' }), h('button', { type: 'button', 'aria-label': 'Remove video', onclick: () => { st.video = null; paintStrip(); } }, ic('x')))] : []));
  };
  const voiceBox = h('div', { class: 'voice-chip hidden' });
  const paintVoice = () => { voiceBox.classList.toggle('hidden', !st.audio); if (st.audio) fill(voiceBox, ic('mic'), h('audio', { src: st.audio.url, controls: 'controls', preload: 'metadata' }), h('button', { type: 'button', class: 'ghost-btn sm', 'aria-label': 'Remove voice note', onclick: () => { st.audio = null; paintVoice(); } }, ic('x'))); };
  const recordVoice = () => { if (window.startVoice) startVoice(v => { st.audio = v; paintVoice(); }); };
  const photoIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: 'multiple', class: 'hidden' });
  photoIn.onchange = async () => {
    err.textContent = '';
    for (const f of [...photoIn.files]) {
      if (st.photos.length >= 6) { err.textContent = 'You can add up to 6 photos.'; break; }
      try { const r = await uploadPhoto(f); st.photos.push({ file: r.file, url: r.url }); paintStrip(); } catch (e) { err.textContent = e.message; }
    }
    photoIn.value = '';
  };
  const videoIn = h('input', { type: 'file', accept: 'video/mp4,video/webm', class: 'hidden' });
  videoIn.onchange = async () => {
    const f = videoIn.files[0]; if (!f) return; err.textContent = 'Uploading video…';
    try { const r = await uploadVideo(f); st.video = { file: r.file, url: r.url }; paintStrip(); err.textContent = ''; } catch (e) { err.textContent = e.message; }
    videoIn.value = '';
  };
  // @mentions: type @ and a few letters of a name
  let mt = null;
  ta.addEventListener('input', () => {
    clearTimeout(mt);
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(ta.value.slice(0, ta.selectionStart));
    if (!m) return box.classList.add('hidden');
    mt = setTimeout(async () => {
      const list = await api('GET', '/api/mention-candidates?q=' + encodeURIComponent(m[2])).catch(() => []);
      box.classList.toggle('hidden', !list.length);
      box.replaceChildren(...list.map(u => h('button', { type: 'button', role: 'option', onclick: () => {
        const pos = ta.selectionStart, before = ta.value.slice(0, pos).replace(/@[^\s@]{0,30}$/, '@' + u.name + ' ');
        ta.value = before + ta.value.slice(pos); st.mentions.set(u.id, u.name); box.classList.add('hidden'); ta.focus(); ta.setSelectionRange(before.length, before.length);
      } }, avatar({ name: u.name, avatar: u.avatar }, 26), u.name)));
    }, 150);
  });
  postBtn.onclick = async () => {
    if (!ta.value.trim() && !st.photos.length && !st.video && !st.audio) return;
    postBtn.disabled = true;
    const mentions = [...st.mentions].filter(([, name]) => ta.value.includes('@' + name)).map(([id]) => id);
    const ok = await act(() => api('POST', '/api/posts', { text: ta.value, photos: st.photos.map(p => p.file), video: st.video && st.video.file, audio: st.audio && st.audio.file, audioDur: st.audio && st.audio.dur, audience: aud.value, mentions, groupId, poll: pb.value() }), err);
    postBtn.disabled = false;
    if (ok) { ta.value = ''; st.photos = []; st.video = null; st.audio = null; paintVoice(); st.mentions.clear(); pb.clear(); paintStrip(); err.textContent = ''; if (onPosted) onPosted(ok); }
  };
  if (!groupId) window.__composer = { focus: () => ta.focus(), fill: txt => { ta.value = txt; ta.dispatchEvent(new Event('input')); }, photo: () => photoIn.click(), voice: recordVoice, poll: () => { const on = pb.toggle(); const b = document.querySelector('#composer .comp-bar button.poll-btn'); if (b) b.classList.toggle('on', on); } };
  return h('div', { class: 'card', id: groupId ? null : 'composer' },
    h('div', { class: 'comp-top' }, avatar(me, 40), h('div', { class: 'grow', style: 'position:relative' }, ta, box)), strip, voiceBox, pb.el, err,
    h('div', { class: 'comp-bar' },
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => photoIn.click() }, ic('image'), h('span', {}, t('photo'))), photoIn,
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => videoIn.click() }, ic('video'), h('span', {}, 'Video')), videoIn,
      h('button', { class: 'ghost-btn poll-btn', type: 'button', onclick: e => { const on = pb.toggle(); e.currentTarget.classList.toggle('on', on); } }, ic('poll'), h('span', {}, 'Poll')), ...(window.startVoice ? [h('button', { class: 'ghost-btn', type: 'button', onclick: recordVoice }, ic('mic'), h('span', {}, 'Voice'))] : []), emojiButton(() => ta),
      ...(groupId ? [] : [aud]), h('span', { class: 'spacer' }), postBtn), hint);
}

// ---------- post card ----------
function followButton(u, isFollowing, onChange) {
  const b = h('button', { type: 'button' });
  const paint = () => { b.className = isFollowing ? '' : 'primary'; b.textContent = isFollowing ? 'Following' : 'Follow'; };
  b.onclick = async () => {
    const r = await act(() => api(isFollowing ? 'DELETE' : 'POST', `/api/follow/${u.id}`));
    if (r) { isFollowing = r.following; paint(); if (onChange) onChange(r.followers); }
  };
  paint(); return b;
}
function mediaGrid(p) {
  const n = p.photos.length; if (!n) return null;
  return h('div', { class: 'media-grid n' + Math.min(n, 4) }, ...p.photos.slice(0, 4).map((u, i) => h('button', { type: 'button', class: 'mg', 'aria-label': 'Open photo', onclick: () => openLightbox(p.photos, i, { share: p.mine || !!p.canShare }) },
    h('img', { src: u, alt: '', loading: 'lazy' }), n > 4 && i === 3 ? h('span', { class: 'more' }, '+' + (n - 3)) : null)));
}
function renderPost(p, { onRemove } = {}) {
  const root = h('div', { class: 'card post' });
  const body = h('div', {});
  const audText = p.group ? null : p.audience === 'public' ? 'Public' : t(AUD_LABEL[p.audience] || 'aud_family');
  const reactBtn = h('button', { type: 'button' }), picker = h('div', { class: 'react-pick', role: 'menu' }), stats = h('span', {}), cmtCount = h('span', {});
  const cmtBox = h('div', { class: 'comments' });
  stats.setAttribute('role', 'button'); stats.style.cursor = 'pointer'; stats.title = 'See who reacted'; stats.onclick = () => { if (total()) showReactors(p); };
  const saveBtn = h('button', { type: 'button' });
  const paintSave = () => { saveBtn.replaceChildren(ic('bookmark'), h('span', {}, p.saved ? 'Saved' : 'Save')); saveBtn.className = p.saved ? 'on' : ''; };
  saveBtn.onclick = async () => { const r = await act(() => api('POST', `/api/posts/${p.id}/save`)); if (r) { p.saved = r.saved; paintSave(); toast(r.saved ? 'Saved.' : 'Removed from saved.'); } };
  const total = () => Object.values(p.reactions || {}).reduce((a, b) => a + b, 0);
  const paint = () => {
    const mine = REACTS.find(r => r[0] === p.myReaction);
    reactBtn.replaceChildren(ic(mine ? mine[1] : 'like'), h('span', {}, mine ? mine[2] : t('like'))); reactBtn.className = p.myReaction ? 'on' : '';
    fill(stats, ...(total() ? [...REACTS.filter(r => p.reactions[r[0]]).map(r => ic(r[1], 'sm')), ' ' + total()] : []));
    fill(cmtCount, p.commentCount ? h('span', {}, `${p.commentCount} comment${p.commentCount === 1 ? '' : 's'}`) : null, p.shares ? h('span', {}, `${p.shares} share${p.shares === 1 ? '' : 's'}`) : null);
  };
  const apply = r => { p.liked = r.liked; p.likes = r.likes; p.myReaction = r.myReaction; p.reactions = r.reactions; paint(); picker.classList.remove('open'); };
  REACTS.forEach(([type, icon, label]) => picker.append(h('button', { type: 'button', role: 'menuitem', title: label, 'aria-label': label, onclick: async () => { const r = await act(() => api('POST', `/api/posts/${p.id}/react`, { type })); if (r) apply(r); } }, ic(icon))));
  reactBtn.onclick = async () => { const r = await act(() => api('POST', `/api/posts/${p.id}/like`)); if (r) apply(r); };
  let press = null;
  reactBtn.addEventListener('touchstart', () => { press = setTimeout(() => picker.classList.add('open'), 450); }, { passive: true });
  reactBtn.addEventListener('touchend', () => clearTimeout(press));
  reactBtn.addEventListener('contextmenu', e => { e.preventDefault(); picker.classList.add('open'); });
  let replyTo = null, editing = null;
  const input = h('input', { placeholder: t('comment_ph'), maxlength: 1000 });
  const replyChip = h('div', { class: 'reply-chip hidden' });
  const setReply = c => {
    replyTo = c; input.placeholder = c ? `Reply to ${c.author.name}…` : t('comment_ph');
    fill(replyChip, ...(c ? [h('span', {}, `Replying to ${c.author.name}`), h('button', { type: 'button', 'aria-label': 'Cancel reply', onclick: () => setReply(null) }, ic('x'))] : []));
    replyChip.classList.toggle('hidden', !c); if (c) input.focus();
  };
  const tops = () => p.comments.filter(c => !c.parentId), kids = id => p.comments.filter(c => c.parentId === id);
  const editBox = c => {
    const f = h('input', { value: c.text, maxlength: 1000, 'aria-label': 'Edit comment' });
    const save = async () => { const r = await act(() => api('PUT', `/api/posts/${p.id}/comments/${c.id}`, { text: f.value })); if (r) { Object.assign(c, r); } editing = null; paintComments(); };
    f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { editing = null; paintComments(); } };
    setTimeout(() => f.focus(), 0);
    return h('div', { class: 'cmt-edit' }, f, h('button', { type: 'button', class: 'primary', onclick: save }, t('save')), h('button', { type: 'button', onclick: () => { editing = null; paintComments(); } }, t('cancel')));
  };
  const cmtNode = (c, reply) => h('div', { class: 'cmt' + (reply ? ' reply' : '') }, avatar(c.author, reply ? 26 : 32), h('div', { class: 'grow' },
    editing === c.id ? editBox(c) : h('div', { class: 'cmt-bubble', dir: 'auto' }, h('b', { onclick: () => openProfile(c.author.id) }, c.author.name), ...richText(c.text, [])),
    h('small', { class: 'dots' }, h('span', {}, ago(c.ts)), c.edited && h('span', {}, 'Edited'),
      h('button', { type: 'button', class: c.liked ? 'on' : '', onclick: async () => { const r = await act(() => api('POST', `/api/posts/${p.id}/comments/${c.id}/like`)); if (r) { c.liked = r.liked; c.likes = r.likes; paintComments(); } } }, c.liked ? 'Liked' : 'Like'),
      h('button', { type: 'button', onclick: () => setReply(c) }, 'Reply'),
      c.mine && h('button', { type: 'button', onclick: () => { editing = c.id; paintComments(); } }, 'Edit'),
      (c.mine || p.mine || p.canDelete) && h('button', { type: 'button', onclick: async () => {
        if (!confirm('Delete this comment?')) return;
        if (!await act(() => api('DELETE', `/api/posts/${p.id}/comments/${c.id}`))) return;
        const gone = new Set([c.id, ...kids(c.id).map(x => x.id)]); p.comments = p.comments.filter(x => !gone.has(x.id)); p.commentCount -= gone.size; paintComments(); paint();
      } }, t('delete')),
      c.likes ? h('span', { class: 'cmt-likes' }, ic('like', 'sm'), ' ' + c.likes) : null)));
  const loadOlder = async () => {
    const oldest = Math.min(...tops().map(c => c.ts));
    const r = await act(() => api('GET', `/api/posts/${p.id}/comments?before=${oldest}`));
    if (r) { const have = new Set(p.comments.map(x => x.id)); p.comments = r.comments.filter(x => !have.has(x.id)).concat(p.comments); p.moreComments = r.hasMore; paintComments(); }
  };
  const paintComments = () => fill(cmtBox,
    p.moreComments && h('button', { type: 'button', class: 'lnk more-cmt', onclick: loadOlder }, 'View earlier comments'),
    ...tops().map(c => h('div', { class: 'cmt-thread' }, cmtNode(c), ...kids(c.id).map(r => cmtNode(r, true)))));
  const form = h('form', { class: 'cmt-form', onsubmit: async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return;
    const c = await act(() => api('POST', `/api/posts/${p.id}/comments`, { text, parentId: replyTo ? replyTo.id : undefined }));
    if (c) { p.comments.push(c); p.commentCount++; input.value = ''; setReply(null); paintComments(); paint(); }
  } }, avatar(me, 32), input, emojiButton(() => input), h('button', { class: 'ghost-btn send-cmt', type: 'submit', 'aria-label': 'Send' }, ic('send')));

  const paintBody = () => fill(body,
    p.text && h('div', { class: 'post-text', dir: 'auto' }, ...richText(p.text, p.mentions)),
    p.poll && renderPoll(p),
    mediaGrid(p), p.audio && voiceNote(p.audio), p.video && h('video', { class: 'post-video', src: p.video, controls: 'controls', preload: 'metadata', playsinline: 'playsinline' }),
    p.shared && (p.shared.unavailable ? h('div', { class: 'shared muted' }, 'This post is no longer available.')
      : h('div', { class: 'shared' }, h('div', { class: 'post-head' }, h('span', { style: 'cursor:pointer', onclick: () => openProfile(p.shared.author.id) }, avatar(p.shared.author, 32)),
          h('div', { class: 'grow' }, h('b', { onclick: () => openProfile(p.shared.author.id) }, p.shared.author.name), h('small', { style: 'display:block' }, ago(p.shared.ts)))),
        p.shared.text && h('div', { class: 'post-text', dir: 'auto' }, ...richText(p.shared.text, [])),
        mediaGrid({ photos: p.shared.photos }), p.shared.video && h('video', { class: 'post-video', src: p.shared.video, controls: 'controls', preload: 'metadata', playsinline: 'playsinline' }))));
  const edit = () => {
    const ta = h('textarea', { rows: 3, maxlength: 3000 }, p.text), err = h('div', { class: 'error' });
    fill(body, ta, err, h('div', { class: 'acts' },
      h('button', { class: 'primary', type: 'button', onclick: async () => { const r = await act(() => api('PUT', `/api/posts/${p.id}`, { text: ta.value, mentions: p.mentions.map(m => m.id) }), err); if (r) { Object.assign(p, r); paintBody(); paintHead(); } } }, t('save')),
      h('button', { type: 'button', onclick: paintBody }, t('cancel'))));
    ta.focus();
  };
  const head = h('div', { class: 'post-head' });
  const paintHead = () => fill(head,h('span', { style: 'cursor:pointer', onclick: () => openProfile(p.author.id) }, avatar(p.author, 40)),
    h('div', { class: 'grow' }, h('b', { onclick: () => openProfile(p.author.id) }, p.author.name, window.verifiedMark ? verifiedMark(p.author) : null),
      p.group && h('span', { class: 'in-group' }, ' ▸ ', h('button', { type: 'button', class: 'lnk', onclick: () => openGroup(p.group.id) }, p.group.name)),
      h('small', { style: 'display:block', class: 'dots' }, h('span', {}, ago(p.ts)), audText && h('span', {}, audText), p.editedAt && h('span', {}, 'Edited'))),
    !p.mine && h('button', { class: 'ghost-btn', title: 'Report this post', 'aria-label': 'Report this post', onclick: () => reportUser(p.author, p.id) }, ic('flag')),
    p.canEdit && h('button', { class: 'ghost-btn', title: 'Edit post', 'aria-label': 'Edit post', onclick: edit }, ic('edit')),
    p.canDelete && h('button', { class: 'ghost-btn', title: 'Delete post', 'aria-label': 'Delete post', onclick: async () => { if (confirm('Delete this post?')) { await act(() => api('DELETE', '/api/posts/' + p.id)); root.remove(); if (onRemove) onRemove(p); } } }, ic('x')));
  const canShare = p.mine ? !p.group : !!p.canShare;
  root.append(head, body, h('div', { class: 'post-stats' }, stats, cmtCount),
    h('div', { class: 'post-actions' }, h('div', { class: 'react-wrap' }, picker, reactBtn), h('button', { onclick: () => input.focus() }, ic('chat'), h('span', {}, t('comment'))),
      canShare && h('button', { type: 'button', onclick: () => openShare(p) }, ic('share'), h('span', {}, 'Share')), saveBtn),
    cmtBox, h('div', { class: 'comments' }, replyChip, form));
  paintHead(); paintBody(); paint(); paintSave(); paintComments();
  return root;
}
async function showReactors(p) {
  const r = await act(() => api('GET', `/api/posts/${p.id}/reactions`)); if (!r) return;
  let active = 'all';
  const list = h('div', { class: 'reactors' }), tabs = h('div', { class: 'chips' });
  const paintList = () => {
    const rows = active === 'all' ? Object.values(r.by).flat() : r.by[active] || [];
    fill(list, ...rows.map(u => h('div', { class: 'item', onclick: () => { closeModal(); openProfile(u.id); } }, avatar(u, 32), h('div', { class: 'grow' }, u.name))));
    fill(tabs, h('button', { type: 'button', class: 'chip' + (active === 'all' ? ' on' : ''), onclick: () => { active = 'all'; paintList(); } }, `All ${r.total}`),
      ...REACTS.filter(x => r.by[x[0]]).map(x => h('button', { type: 'button', class: 'chip' + (active === x[0] ? ' on' : ''), onclick: () => { active = x[0]; paintList(); } }, ic(x[1], 'sm'), ' ' + r.by[x[0]].length)));
  };
  paintList(); openModal(h('h3', {}, 'Reactions'), tabs, list, h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close')));
}
function openShare(p) {
  const ta = h('textarea', { rows: 3, placeholder: 'Say something about this…', maxlength: 1000 }), err = h('div', { class: 'error' });
  const aud = h('select', {}, h('option', { value: 'public' }, 'Public'), h('option', { value: 'friends' }, t('aud_friends')), h('option', { value: 'family' }, t('aud_family')));
  const link = `${location.origin}/post/${p.id}`;
  const linkRow = p.audience === 'public' && !p.group ? h('div', { class: 'acts' },
    h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (_) { toast(link); } } }, ic('link'), h('span', {}, 'Copy link')),
    h('a', { class: 'btn-like', href: 'https://wa.me/?text=' + encodeURIComponent(link), target: '_blank', rel: 'noopener noreferrer' }, ic('whatsapp'), h('span', {}, 'WhatsApp'))) : null;
  openModal(h('h3', {}, 'Share this post'), ta, h('div', { class: 'row' }, aud), err, linkRow,
    h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: async () => {
      const r = await act(() => api('POST', `/api/posts/${p.id}/share`, { text: ta.value, audience: aud.value }), err);
      if (r) { closeModal(); toast('Shared.'); if (curView === 'feed') loadPosts(true); }
    } }, 'Share'), h('button', { onclick: closeModal }, t('cancel'))));
}

// a list of posts with a "Show more" button
function postList(urlFor, { empty } = {}) {
  const list = h('div', {}), more = h('button', { class: 'ghost-btn hidden', type: 'button' }, t('more'));
  let oldest = null;
  const load = async reset => {
    if (reset) { oldest = null; list.replaceChildren(h('div', { class: 'card skeleton' })); }
    const posts = await api('GET', urlFor(reset ? null : oldest)).catch(() => []);
    if (reset) list.replaceChildren();
    posts.forEach(p => list.append(renderPost(p)));
    if (posts.length) oldest = posts[posts.length - 1].ts;
    more.classList.toggle('hidden', posts.length < 20);
    if (reset && !posts.length) list.append(h('div', { class: 'card muted' }, empty || t('no_posts')));
  };
  more.onclick = () => load(false);
  return { el: h('div', {}, list, more), load };
}
const withBefore = (u, b) => u + (b ? (u.includes('?') ? '&' : '?') + 'before=' + b : '');

// ---------- hashtag page + Explore ----------
function openTag(tag) { showView('explore', true); loadExplore(tag); }
async function loadExplore(tag) {
  const root = $('explore-body'); root.replaceChildren(h('div', { class: 'card skeleton' }));
  if (tag) {
    const pl = postList(b => withBefore('/api/feed?tag=' + encodeURIComponent(tag), b), { empty: 'No posts with this hashtag yet.' });
    root.replaceChildren(h('div', { class: 'page-head' }, h('h2', {}, '#' + tag), h('button', { onclick: () => loadExplore() }, 'Explore')), pl.el); return pl.load(true);
  }
  const d = await api('GET', '/api/explore').catch(() => ({ posts: [], tags: [], people: [] }));
  // the first page came with the response; later pages use the same endpoint
  const list = h('div', {}), more = h('button', { class: 'ghost-btn' + (d.posts.length < 20 ? ' hidden' : ''), type: 'button' }, t('more'));
  let oldest = d.posts.length ? d.posts[d.posts.length - 1].ts : null;
  d.posts.forEach(p => list.append(renderPost(p)));
  if (!d.posts.length) list.append(h('div', { class: 'card muted' }, 'Nothing public yet. Post something public to be the first!'));
  more.onclick = async () => { const r = await act(() => api('GET', withBefore('/api/explore', oldest))); if (r) { r.posts.forEach(p => list.append(renderPost(p))); if (r.posts.length) oldest = r.posts[r.posts.length - 1].ts; more.classList.toggle('hidden', r.posts.length < 20); } };
  fill(root, h('div', { class: 'page-head' }, h('h2', {}, 'Explore')),
    d.tags.length ? h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('hash'), 'Trending this week'),
      h('div', { class: 'chips' }, ...d.tags.map(x => h('button', { type: 'button', class: 'chip', onclick: () => loadExplore(x.tag) }, '#' + x.tag, h('small', {}, ' ' + x.count))))) : null,
    d.people.length ? h('div', { class: 'card' }, h('b', { class: 'card-title' }, ic('users'), 'People to follow'),
      ...d.people.map(u => h('div', { class: 'card item', style: 'box-shadow:none;padding:6px 0;margin:0' }, userLine(u), h('small', { class: 'muted' }, `${u.followers} follower${u.followers === 1 ? '' : 's'}`), followButton(u, false)))) : null,
    h('h3', {}, 'Public posts'), list, more);
}

// ---------- stories ----------
const STORY_BG = ['linear-gradient(135deg,#0B6E5B,#12344D)', 'linear-gradient(135deg,#B5547A,#6C2A4A)', 'linear-gradient(135deg,#B8862B,#7A4F0C)', 'linear-gradient(135deg,#2F6FB8,#17335C)', 'linear-gradient(135deg,#6A4C93,#2E1F4D)', 'linear-gradient(135deg,#C0392B,#6D1A12)'];
async function loadStories() {
  const box = $('stories'); if (!box) return;
  const rows = await api('GET', '/api/stories').catch(() => []);
  const mine = rows.find(r => r.mine);
  const tile = (r, label, onclick, plus) => h('button', { type: 'button', class: 'story-tile', onclick, 'aria-label': label },
    h('span', { class: 'ring' + (r && r.hasUnseen ? ' new' : r ? ' seen' : '') }, avatar(r ? r.author : me, 52), plus ? h('span', { class: 'plus' }, ic('plus')) : null), h('small', {}, label));
  box.replaceChildren(h('div', { class: 'stories' }, tile(mine, mine ? 'Your story' : 'Add story', mine ? () => openStories(rows, rows.indexOf(mine)) : openAddStory, !mine),
    ...(mine ? [h('button', { type: 'button', class: 'story-add', onclick: openAddStory, 'aria-label': 'Add to your story' }, ic('plus'))] : []),
    ...rows.filter(r => !r.mine).map(r => tile(r, r.author.name.split(' ')[0], () => openStories(rows, rows.indexOf(r))))));
}
function openAddStory() {
  let photo = null, video = null, bg = 0;
  const ta = h('textarea', { rows: 2, maxlength: 200, placeholder: 'Write something (optional)' }), err = h('div', { class: 'error' });
  const prev = h('div', { class: 'story-prev' }), aud = h('select', {}, h('option', { value: 'family' }, t('aud_family')), h('option', { value: 'friends' }, t('aud_friends')), h('option', { value: 'public' }, 'Public (followers)'));
  const paint = () => {
    prev.style.background = photo || video ? '#000' : STORY_BG[bg];
    prev.replaceChildren(photo ? h('img', { src: photo.url, alt: '' }) : video ? h('video', { src: video.url, muted: 'muted', preload: 'metadata' }) : h('span', {}, ta.value || 'Your story'));
  };
  ta.oninput = paint;
  const pin = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden' }), vin = h('input', { type: 'file', accept: 'video/mp4,video/webm', class: 'hidden' });
  pin.onchange = async () => { if (!pin.files[0]) return; err.textContent = ''; try { photo = await uploadPhoto(pin.files[0]); video = null; paint(); } catch (e) { err.textContent = e.message; } };
  vin.onchange = async () => { if (!vin.files[0]) return; err.textContent = 'Uploading video…'; try { video = await uploadVideo(vin.files[0]); photo = null; err.textContent = ''; paint(); } catch (e) { err.textContent = e.message; } };
  const post = h('button', { class: 'primary', onclick: async () => {
    post.disabled = true;
    const r = await act(() => api('POST', '/api/stories', { photo: photo && photo.file, video: video && video.file, text: ta.value, bg, audience: aud.value }), err);
    post.disabled = false; if (r) { closeModal(); toast('Story posted for 24 hours.'); loadStories(); }
  } }, 'Share to story');
  openModal(h('h3', {}, 'New story'), prev, h('div', { class: 'acts' },
    h('button', { type: 'button', onclick: () => pin.click() }, ic('image'), h('span', {}, t('photo'))), pin, h('button', { type: 'button', onclick: () => vin.click() }, ic('video'), h('span', {}, 'Video')), vin),
  h('div', { class: 'swatches' }, ...STORY_BG.map((g, i) => h('button', { type: 'button', 'aria-label': 'Background ' + (i + 1), style: 'background:' + g, onclick: () => { bg = i; paint(); } }))),
  ta, h('div', { class: 'row' }, aud), err, h('div', { class: 'acts' }, post, h('button', { onclick: closeModal }, t('cancel'))));
  paint();
}
async function openStories(rows, startRow) {
  let ri = startRow, si = 0, items = [], timer = null;
  const close = () => { clearTimeout(timer); document.removeEventListener('keydown', key); ov.remove(); loadStories(); };
  const bars = h('div', { class: 'sv-bars' }), stage = h('div', { class: 'sv-stage' }), foot = h('div', { class: 'sv-foot' }), headEl = h('div', { class: 'sv-head' });
  const ov = h('div', { id: 'story-view', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Stories' }, h('div', { class: 'sv-card' }, bars, headEl, stage, foot,
    h('button', { class: 'sv-nav prev', type: 'button', 'aria-label': 'Previous', onclick: () => step(-1) }), h('button', { class: 'sv-nav next', type: 'button', 'aria-label': 'Next', onclick: () => step(1) })),
    h('button', { class: 'lb-x', type: 'button', 'aria-label': 'Close', onclick: close }, ic('x')));
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); };
  document.addEventListener('keydown', key); document.body.append(ov);
  async function loadRow() {
    items = await api('GET', `/api/stories/user/${rows[ri].author.id}`).catch(() => []);
    si = Math.max(0, items.findIndex(i => !i.seen)); if (!items.length) return next();
    show();
  }
  function next() { if (ri + 1 < rows.length) { ri++; loadRow(); } else close(); }
  function step(d) {
    if (d > 0) { if (si + 1 < items.length) { si++; show(); } else next(); }
    else if (si > 0) { si--; show(); } else if (ri > 0) { ri--; loadRow().then(() => { si = Math.max(0, items.length - 1); show(); }); }
  }
  function show() {
    clearTimeout(timer);
    const s = items[si], r = rows[ri];
    bars.replaceChildren(...items.map((_, i) => h('i', { class: i < si ? 'done' : i === si ? 'run' : '', style: i === si && !s.video ? '--d:5s' : '' })));
    headEl.replaceChildren(avatar(r.author, 36), h('div', {}, h('b', {}, r.author.name), h('small', {}, ago(s.ts))));
    stage.replaceChildren(); stage.style.background = '';
    if (s.photo) stage.append(h('img', { src: s.photo, alt: '' }));
    else if (s.video) {
      const v = h('video', { src: s.video, autoplay: 'autoplay', playsinline: 'playsinline', controls: 'controls' });
      v.onended = () => step(1); v.onloadedmetadata = () => { const bar = bars.children[si]; if (bar) bar.style.setProperty('--d', Math.min(60, v.duration || 5) + 's'); };
      stage.append(v);
    } else stage.style.background = STORY_BG[s.bg || 0];
    if (s.text) stage.append(h('div', { class: s.photo || s.video ? 'sv-cap' : 'sv-text', dir: 'auto' }, s.text));
    if (!s.video) timer = setTimeout(() => step(1), 5000);
    foot.replaceChildren(...(r.mine ? [h('button', { type: 'button', onclick: async () => { clearTimeout(timer); const v = await act(() => api('GET', `/api/stories/${s.id}/viewers`)); if (v) openModal(h('h3', {}, 'Seen by'), ...(v.length ? v.map(x => h('div', { class: 'card item', style: 'box-shadow:none' }, userLine(x.user), h('small', {}, ago(x.ts)))) : [h('p', { class: 'muted' }, 'No views yet.')]), h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close'))); } }, ic('eye'), h('span', {}, `${s.views || 0} views`)),
      h('button', { type: 'button', onclick: async () => { if (confirm('Delete this story?')) { await act(() => api('DELETE', `/api/stories/${s.id}`)); items.splice(si, 1); if (!items.length) { rows.splice(ri, 1); close(); } else { si = Math.min(si, items.length - 1); show(); } } } }, ic('x'), h('span', {}, t('delete')))] : []));
    if (!s.seen && !r.mine) { s.seen = true; api('POST', `/api/stories/${s.id}/view`).catch(() => {}); }
  }
  loadRow();
}

// ---------- groups ----------
const privLabel = g => [g.privacy === 'private' ? ic('lock', 'sm') : ic('globe', 'sm'), h('span', {}, g.privacy === 'private' ? 'Private' : 'Public'), h('span', {}, `${g.memberCount} member${g.memberCount === 1 ? '' : 's'}`)];
const groupCard = g => h('div', { class: 'card item group-card' }, h('span', { class: 'g-ic' }, ic('users')),
  h('div', { class: 'grow' }, h('b', { style: 'cursor:pointer', onclick: () => openGroup(g.id) }, g.name), h('small', { class: 'with-ic dots' }, ...privLabel(g)),
    g.description && h('small', {}, g.description)),
  g.role === 'none' ? h('button', { class: 'primary', onclick: async e => { const r = await act(() => api('POST', `/api/groups/${g.id}/join`)); if (r) openGroup(g.id); } }, 'Join')
    : g.role === 'pending' ? h('span', { class: 'tag' }, 'Request sent') : h('button', { onclick: () => openGroup(g.id) }, 'Open'));
async function loadGroups() {
  const q = $('group-q').value.trim(), body = $('groups-body');
  const d = await api('GET', '/api/groups' + (q ? '?q=' + encodeURIComponent(q) : '')).catch(() => ({ mine: [], discover: [] }));
  body.replaceChildren(h('h3', {}, 'Your groups'), ...(d.mine.length ? d.mine.map(groupCard) : [h('p', { class: 'muted' }, 'You have not joined any groups yet. Create one for your village, school or neighborhood!')]),
    h('h3', {}, 'Discover groups'), ...(d.discover.length ? d.discover.map(groupCard) : [h('p', { class: 'muted' }, q ? 'No public groups match your search.' : 'No other public groups yet.')]));
}
function openCreateGroup() {
  const name = h('input', { placeholder: 'Group name (e.g. Adi Keih village)', maxlength: 80 }), desc = h('textarea', { rows: 3, placeholder: 'What is this group about?', maxlength: 500 }), err = h('div', { class: 'error' });
  const priv = h('select', {}, h('option', { value: 'public' }, 'Public — anyone can find and join'), h('option', { value: 'private' }, 'Private — people join by invitation or approval'));
  openModal(h('h3', {}, 'Create a group'), name, desc, priv, err, h('div', { class: 'acts' },
    h('button', { class: 'primary', onclick: async () => { const g = await act(() => api('POST', '/api/groups', { name: name.value, description: desc.value, privacy: priv.value }), err); if (g) { closeModal(); openGroup(g.id); } } }, 'Create'),
    h('button', { onclick: closeModal }, t('cancel'))));
}
async function openGroup(id) {
  showView('group', true);
  const root = $('group-body'); root.replaceChildren(h('div', { class: 'card skeleton' }));
  let g; try { g = await api('GET', '/api/groups/' + id); } catch (e) { root.replaceChildren(h('div', { class: 'card' }, e.message, h('div', { class: 'acts' }, h('button', { onclick: () => showView('groups') }, 'Back to groups')))); return; }
  const admin = g.role === 'owner' || g.role === 'admin', refresh = () => openGroup(id);
  const actions = h('div', { class: 'acts' });
  if (g.role === 'none') actions.append(h('button', { class: 'primary', onclick: async () => { if (await act(() => api('POST', `/api/groups/${id}/join`))) refresh(); } }, g.privacy === 'private' && !g.invited ? 'Ask to join' : 'Join group'));
  else if (g.role === 'pending') actions.append(h('span', { class: 'tag' }, 'Request sent'));
  else {
    if (g.role !== 'owner') actions.append(h('button', { onclick: async () => { if (confirm('Leave this group?') && await act(() => api('POST', `/api/groups/${id}/leave`))) showView('groups'); } }, 'Leave group'));
    actions.append(h('button', { onclick: () => openInvite(g) }, ic('plus'), h('span', {}, 'Invite')));
    if (g.privacy !== 'private') actions.append(shareButton({ heading: 'Share this group', title: g.name, kind: 'group', data: { name: g.name }, url: appLink('group', id) }));
    if (admin) actions.append(h('button', { onclick: () => openEditGroup(g, refresh) }, ic('edit'), h('span', {}, 'Edit')));
    if (g.owner && !(g.place && g.memberCount > 1)) actions.append(h('button', { class: 'danger', onclick: async () => { if (confirm('Delete this group and all its posts?') && await act(() => api('DELETE', `/api/groups/${id}`))) showView('groups'); } }, 'Delete group'));
  }
  const head = h('div', { class: 'card group-head' }, h('div', { class: 'g-ic big' }, ic('users')),
    h('div', { class: 'grow' }, h('h2', {}, g.name), h('div', { class: 'with-ic muted dots' }, ...privLabel(g)), g.description && h('p', {}, g.description)), actions);
  const side = [];
  if (admin && g.requests.length) side.push(h('div', { class: 'card' }, h('b', {}, `Join requests (${g.requests.length})`), ...g.requests.map(u => h('div', { class: 'card item', style: 'box-shadow:none;padding:6px 0;margin:0' }, userLine(u),
    h('button', { class: 'primary', onclick: async () => { await act(() => api('POST', `/api/groups/${id}/requests/${u.id}/approve`)); refresh(); } }, t('accept')),
    h('button', { onclick: async () => { await act(() => api('POST', `/api/groups/${id}/requests/${u.id}/decline`)); refresh(); } }, t('decline'))))));
  if (g.canSee) side.push(h('div', { class: 'card' }, h('b', {}, 'Members'), ...g.members.map(u => h('div', { class: 'card item', style: 'box-shadow:none;padding:6px 0;margin:0' }, userLine(u),
    u.role !== 'member' ? h('span', { class: 'tag' }, u.role === 'owner' ? 'Owner' : 'Admin') : null,
    ...(admin && u.id !== me.id && u.role !== 'owner' && (g.owner || u.role === 'member') ? [
      ...(g.owner ? [h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('POST', `/api/groups/${id}/admins/${u.id}`, { on: u.role === 'member' })); refresh(); } }, u.role === 'member' ? 'Make admin' : 'Remove admin')] : []),
      h('button', { class: 'ghost-btn', onclick: async () => { if (confirm(`Remove ${u.name} from the group?`)) { await act(() => api('POST', `/api/groups/${id}/members/${u.id}/remove`)); refresh(); } } }, 'Remove')] : [])))));
  const main = [];
  if (g.role === 'member' || admin) main.push(buildComposer({ groupId: id, placeholder: `Write something to ${g.name}…`, onPosted: () => pl.load(true) }));
  const pl = postList(b => withBefore('/api/feed?group=' + id, b), { empty: g.canSee ? 'No posts yet. Start the conversation!' : 'Join this group to see its posts.' });
  if (g.canSee) main.push(pl.el); else main.push(h('div', { class: 'card muted with-ic' }, ic('lock'), ' This is a private group. Posts are visible to members only.'));
  const postsCol = h('div', {}, ...main);
  const isMem = g.role === 'member' || g.role === 'owner' || g.role === 'admin';
  let chat = null, tab = 'posts';
  const tabPosts = h('button', { type: 'button', role: 'tab', class: 'on' }, ic('hash'), h('span', {}, 'Posts'));
  const chatBadge = h('i', { class: 'badge-n hidden', style: 'position:static;margin-inline-start:6px' });
  const tabChat = h('button', { type: 'button', role: 'tab' }, ic('chat'), h('span', {}, 'Chat'), chatBadge);
  const chatCol = h('div', { class: 'hidden' });
  groupTabHook = gid => { if (gid === id) paintBadge(); else refreshSummary(); };
  const paintBadge = async () => { const u = await api('GET', '/api/group-chat/unread').catch(() => null); const n = u && tab !== 'chat' ? (u.groups[id] || 0) : 0; chatBadge.textContent = n; chatBadge.classList.toggle('hidden', !n); refreshSummary(); };
  const show = which => {
    tab = which; tabPosts.classList.toggle('on', which === 'posts'); tabChat.classList.toggle('on', which === 'chat');
    tabPosts.setAttribute('aria-selected', String(which === 'posts')); tabChat.setAttribute('aria-selected', String(which === 'chat'));
    postsCol.classList.toggle('hidden', which !== 'posts'); chatCol.classList.toggle('hidden', which !== 'chat');
    if (which === 'chat' && !chat) { chat = groupChat(g, { onUnreadChange: paintBadge }); chatCol.append(chat.el); } else if (which === 'chat') chat.load(false);
    if (which === 'posts' && chat) chat.stop();
    if (which === 'chat') activeGroupChat = chat;
    paintBadge();
  };
  tabPosts.onclick = () => show('posts'); tabChat.onclick = () => show('chat');
  const tabs = isMem ? [h('div', { class: 'gtabs', role: 'tablist' }, tabPosts, tabChat)] : [];
  root.replaceChildren(head, h('div', { class: 'group-cols' }, h('div', { class: 'col' }, ...tabs, postsCol, chatCol), h('div', { class: 'col' }, ...side)));
  if (g.canSee) pl.load(true);
  if (isMem) paintBadge();
}
function openEditGroup(g, done) {
  const name = h('input', { value: g.name, maxlength: 80 }), desc = h('textarea', { rows: 3, maxlength: 500 }, g.description || ''), err = h('div', { class: 'error' });
  const priv = h('select', {}, h('option', { value: 'public' }, 'Public'), h('option', { value: 'private' }, 'Private')); priv.value = g.privacy;
  openModal(h('h3', {}, 'Edit group'), name, desc, priv, err, h('div', { class: 'acts' },
    h('button', { class: 'primary', onclick: async () => { if (await act(() => api('PUT', `/api/groups/${g.id}`, { name: name.value, description: desc.value, privacy: priv.value }), err)) { closeModal(); done(); } } }, t('save')),
    h('button', { onclick: closeModal }, t('cancel'))));
}
async function openInvite(g) {
  const list = h('div', {}), q = h('input', { placeholder: 'Search your family and connections…', type: 'search' });
  const paint = async () => {
    const c = await api('GET', '/api/mention-candidates?q=' + encodeURIComponent(q.value)).catch(() => []);
    list.replaceChildren(...(c.length ? c.map(u => h('div', { class: 'card item', style: 'box-shadow:none' }, avatar({ name: u.name, avatar: u.avatar }, 36), h('div', { class: 'grow' }, u.name),
      h('button', { onclick: async e => { const b = e.target.closest('button'); if (await act(() => api('POST', `/api/groups/${g.id}/invite`, { userId: u.id }))) { b.disabled = true; b.textContent = 'Invited'; } } }, 'Invite'))) : [h('p', { class: 'muted' }, 'No one found.')]));
  };
  let tmr = null; q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(paint, 200); };
  openModal(h('h3', {}, 'Invite to ' + g.name), q, list, h('div', { class: 'acts' }, h('button', { onclick: closeModal }, 'Close'))); paint();
}
