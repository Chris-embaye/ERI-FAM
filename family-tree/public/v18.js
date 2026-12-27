'use strict';
// School: free courses taught by members. Browse, join, work through lessons, ask questions, rate; teachers build courses from lessons.

const SCHOOL_LANG = { ti: 'ትግርኛ', ar: 'العربية', en: 'English', am: 'አማርኛ', other: 'Other language' };
const SCHOOL_CAT = { language: 'Languages', culture: 'Culture and history', music: 'Music and dance', cooking: 'Cooking', faith: 'Faith', skills: 'Work and skills', school: 'School subjects', health: 'Health', other: 'Something else' };
const SCHOOL_LEVEL = { all: 'For everyone', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const nLessons = n => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;
const nLearners = n => `${n} ${n === 1 ? 'learner' : 'learners'}`;
const schoolFilter = { q: '', lang: '', cat: '' };
let schoolNext = null;

const schoolRoot = () => $('school-body');
const schoolHead = (title, back) => h('div', { class: 'page-head' }, h('div', { class: 'sc-title' }, back ? h('button', { type: 'button', class: 'ghost-btn sc-back', onclick: back, 'aria-label': 'Back' }, ic('chev')) : null, h('h2', { 'data-notr': title.keep ? '' : null, dir: 'auto' }, title.text || title)));
const schoolStars = (avg, count) => count ? h('span', { class: 'sc-stars', title: `${avg} / 5` }, '★ ', h('b', {}, String(avg)), ' ', h('small', { class: 'muted' }, `(${count})`)) : h('small', { class: 'muted' }, 'No ratings yet');
const schoolBar = p => h('div', { class: 'sc-bar', role: 'progressbar', 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: `width:${p}%` }));

function courseCard(c) {
  const meta = [SCHOOL_LANG[c.lang], SCHOOL_LEVEL[c.level], nLessons(c.lessons), c.status === 'published' ? nLearners(c.learners) : null].filter(Boolean);
  return h('button', { type: 'button', class: 'card sc-card', onclick: () => openCourse(c.id) },
    c.cover ? h('img', { class: 'sc-cover', src: c.cover, alt: '', loading: 'lazy' }) : h('span', { class: 'sc-cover sc-noimg' }, ic('school')),
    h('span', { class: 'sc-body' },
      h('b', { 'data-notr': '', dir: 'auto' }, c.title),
      h('small', { class: 'muted', 'data-notr': '', dir: 'auto' }, c.teacher.name),
      h('small', { class: 'muted' }, meta.map(m => SCHOOL_LANG[c.lang] === m && c.lang !== 'other' ? h('span', { 'data-notr': '' }, m) : m).flatMap((m, i) => i ? [' · ', m] : [m])),
      c.status !== 'published' ? h('span', { class: 'badge-draft' }, c.takedown ? 'Unpublished by a moderator' : 'Draft') : null,
      c.progress ? h('span', {}, schoolBar(c.progress.percent), h('small', { class: 'muted' }, c.completed ? 'Finished' : `${c.progress.percent}%`)) : (c.rating.count ? schoolStars(c.rating.avg, c.rating.count) : null)));
}

// ---------------------------------------------------------------- home
function renderSchoolHome() {
  const root = schoolRoot(), results = h('div', {});
  const q = h('input', { type: 'search', maxlength: 60, placeholder: 'Search courses or teachers', value: schoolFilter.q, 'aria-label': 'Search courses' });
  const sel = (key, all, map) => { const s = h('select', { 'aria-label': all }, h('option', { value: '' }, all), ...Object.entries(map).map(([k, v]) => h('option', { value: k, 'data-notr': key === 'lang' && k !== 'other' ? '' : null }, v))); s.value = schoolFilter[key]; s.onchange = () => { schoolFilter[key] = s.value; load(); }; return s; };
  let timer = 0, seq = 0; q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { schoolFilter.q = q.value.trim(); load(); }, 350); };
  const list = (title, items, hint) => items.length ? h('section', { class: 'hub-sec' }, h('h3', {}, title), hint ? h('p', { class: 'muted' }, hint) : null, h('div', { class: 'sc-grid' }, ...items.map(courseCard))) : null;
  async function load() {   // only the results change; the search box stays where it is, so nothing typed is lost
    const mine = ++seq;
    put(results, h('div', { class: 'card skeleton' }));
    let d;
    try { d = await api('GET', `/api/school?q=${encodeURIComponent(schoolFilter.q)}&lang=${schoolFilter.lang}&cat=${schoolFilter.cat}`); } catch (e) { if (mine === seq) put(results, h('div', { class: 'card' }, e.message)); return; }
    if (mine !== seq) return;   // a newer search is already on its way
    const filtering = schoolFilter.q || schoolFilter.lang || schoolFilter.cat;
    put(results,
      filtering ? null : list('Continue learning', d.learning),
      filtering ? null : list('Your courses', d.teaching, 'Only you can see drafts.'),
      d.browse.length ? list(filtering ? 'Results' : 'All courses', d.browse)
        : h('div', { class: 'card empty-card' }, h('span', { class: 'ic' }, ic('school')), h('h3', {}, filtering ? 'No courses match' : 'No courses yet'),
          h('p', { class: 'muted' }, filtering ? 'Try another word or clear the filters.' : 'Be the first to teach. A course can be a few short lessons: a recipe, a song, greetings in Tigrinya, how to fill in a form.'),
          h('button', { type: 'button', class: 'primary', onclick: () => newCourse() }, 'Teach a course')));
  }
  put(root,
    h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'School'), h('p', { class: 'muted' }, 'Learn from people in your community, or teach what you know. Everything here is free.')),
      h('button', { type: 'button', class: 'primary', onclick: () => newCourse() }, ic('plus'), h('span', {}, 'Teach a course'))),
    h('div', { class: 'card sc-filters' }, h('div', { class: 'row' }, q), h('div', { class: 'row' }, sel('lang', 'All languages', SCHOOL_LANG), sel('cat', 'All subjects', SCHOOL_CAT))),
    results);
  return load();
}

// ---------------------------------------------------------------- one course
async function renderCourse(id, lessonId) {
  const root = schoolRoot();
  put(root, h('div', { class: 'card skeleton' }));
  let c;
  try { c = await api('GET', '/api/courses/' + id); } catch (e) { return put(root, schoolHead('School', renderSchoolHome), h('div', { class: 'card' }, 'This course could not be opened. It may have been removed.')); }
  if (lessonId) { const i = c.lessonList.findIndex(l => l.id === lessonId); if (i >= 0) return renderLesson(c, i); }
  const refresh = () => renderCourse(id);
  const first = c.lessonList.find(l => !(c.me && c.me.done.includes(l.id))) || c.lessonList[0];
  const act1 = [];
  if (c.mine) {
    act1.push(h('button', { type: 'button', class: 'primary', onclick: () => editCourse(c.id) }, ic('edit'), h('span', {}, 'Edit course')));
  } else if (c.enrolled) {
    if (first) act1.push(h('button', { type: 'button', class: 'primary', onclick: () => renderCourse(id, first.id) }, c.completed ? 'Review lessons' : c.progress.done.length ? 'Continue' : 'Start learning'));
  } else if (c.status === 'published') {
    act1.push(h('button', { type: 'button', class: 'primary', onclick: async () => { if (!await act(() => api('POST', `/api/courses/${id}/enroll`))) return; toast('You joined this course.'); refresh(); } }, 'Join this course'));
  }
  if (c.status === 'published') act1.push(shareButton({ heading: 'Share this course', title: c.title, kind: 'course', data: { title: c.title, teacher: c.teacher.name }, url: appLink('course', c.id) }));
  if (c.completed) act1.push(h('button', { type: 'button', class: 'ghost-btn', onclick: () => openCertificate(c) }, ic('verified'), h('span', {}, 'My completion page')));
  const more = [];
  if (c.enrolled) more.push(h('button', { type: 'button', class: 'lnk', onclick: async () => { if (!confirm('Leave this course? Your progress, questions and rating will be removed.')) return; await act(() => api('DELETE', `/api/courses/${id}/enroll`)); refresh(); } }, 'Leave course'));
  if (!c.mine) more.push(h('button', { type: 'button', class: 'lnk', onclick: () => reportCourse(c) }, ic('flag'), ' Report'));
  if (c.canModerate) more.push(c.takedown ? h('button', { type: 'button', class: 'lnk', onclick: async () => { await act(() => api('POST', `/api/admin/courses/${id}/restore`)); refresh(); } }, 'Moderator: allow publishing again')
    : h('button', { type: 'button', class: 'lnk', onclick: async () => { const r = prompt('Why is this course being unpublished? The teacher will see this.'); if (r === null) return; await act(() => api('POST', `/api/admin/courses/${id}/unpublish`, { reason: r })); refresh(); } }, 'Moderator: unpublish'));
  const lessons = c.lessonList.map((l, i) => {
    const done = c.me && c.me.done.includes(l.id);
    return h('button', { type: 'button', class: 'card item sc-lesson' + (done ? ' done' : ''), onclick: () => renderLesson(c, i) },
      h('span', { class: 'sc-num' }, done ? ic('check') : String(i + 1)), h('span', { class: 'grow' }, h('b', { 'data-notr': '', dir: 'auto' }, l.title)),
      h('span', { class: 'sc-kinds' }, l.video ? ic('video') : null, l.audio ? ic('mic') : null, l.photo ? ic('image') : null, l.talk ? h('small', { class: 'muted' }, `💬 ${l.talk}`) : null));
  });
  const rateBox = c.enrolled && c.progress.done.length ? rateForm(c, refresh) : null;
  put(root, schoolHead({ text: c.title, keep: true }, renderSchoolHome),
    c.cover ? h('img', { class: 'sc-banner', src: c.cover, alt: '' }) : null,
    c.takedown ? h('div', { class: 'warn-box' }, h('b', {}, 'A moderator unpublished this course.'), h('p', {}, c.takedown.reason)) : null,
    c.mine && c.status !== 'published' && !c.takedown ? h('div', { class: 'warn-box' }, h('b', {}, 'This is a draft.'), h('p', {}, 'Only you can see it. Open Edit course to add lessons and publish it.')) : null,
    h('div', { class: 'card' },
      h('div', { class: 'sc-teacher' }, avatar(c.teacher, 36), h('div', {}, h('small', { class: 'muted' }, 'Taught by'), h('div', {}, h('button', { type: 'button', class: 'lnk', 'data-notr': '', dir: 'auto', onclick: () => openProfile(c.teacher.id) }, c.teacher.name)))),
      h('div', { class: 'chips' }, h('span', { class: 'chip', 'data-notr': c.lang === 'other' ? null : '' }, SCHOOL_LANG[c.lang]), h('span', { class: 'chip' }, SCHOOL_CAT[c.category]), h('span', { class: 'chip' }, SCHOOL_LEVEL[c.level]), h('span', { class: 'chip' }, nLessons(c.lessons)), h('span', { class: 'chip' }, nLearners(c.learners))),
      h('p', {}, schoolStars(c.rating.avg, c.rating.count)),
      c.summary ? h('p', { class: 'sc-sum', 'data-notr': '', dir: 'auto' }, c.summary) : null,
      c.enrolled ? h('div', {}, schoolBar(c.progress.percent), h('small', { class: 'muted' }, c.completed ? 'You finished this course.' : `${c.progress.done.length} of ${c.progress.total} lessons done`)) : null,
      c.stats ? h('p', { class: 'muted' }, nLearners(c.stats.learners), ' · ', `${c.stats.finished} finished`) : null,
      h('div', { class: 'acts' }, ...act1), more.length ? h('div', { class: 'sc-more' }, ...more) : null),
    h('section', { class: 'hub-sec' }, h('h3', {}, 'Lessons'), ...(lessons.length ? lessons : [h('p', { class: 'muted' }, 'No lessons yet.')])),
    rateBox,
    c.reviews.length ? h('section', { class: 'hub-sec' }, h('h3', {}, 'What learners say'), ...c.reviews.map(r => h('div', { class: 'card sc-review' },
      h('div', { style: 'display:flex;gap:8px;align-items:center' }, avatar(r.by, 28), h('b', { 'data-notr': '', dir: 'auto' }, r.by.name), h('span', { class: 'sc-stars' }, '★'.repeat(r.stars))),
      h('p', { 'data-notr': '', dir: 'auto' }, r.review),
      (r.mine || c.mine || c.canModerate) ? h('button', { type: 'button', class: 'lnk', onclick: async () => { await act(() => api('DELETE', `/api/courses/${id}/reviews/${r.id}`)); refresh(); } }, 'Remove') : null))) : null);
}
function rateForm(c, refresh) {
  const mine = c.me.rated;
  const stars = h('select', { 'aria-label': 'Stars' }, ...[5, 4, 3, 2, 1].map(n => h('option', { value: n }, `${'★'.repeat(n)} ${n}`)));
  stars.value = mine ? mine.stars : 5;
  const text = h('textarea', { rows: 2, maxlength: 400, placeholder: 'What did you think? (optional)', 'aria-label': 'Your review' }, mine ? mine.review || '' : '');
  const err = h('div', { class: 'error' });
  return h('section', { class: 'hub-sec' }, h('h3', {}, mine ? 'Your rating' : 'Rate this course'), h('div', { class: 'card' }, stars, text, err,
    h('div', { class: 'acts' }, mine ? h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { await act(() => api('DELETE', `/api/courses/${c.id}/rate`), err); refresh(); } }, 'Remove my rating') : null,
      h('button', { type: 'button', class: 'primary', onclick: async () => { if (await act(() => api('POST', `/api/courses/${c.id}/rate`, { stars: stars.value, review: text.value }), err)) { toast('Thank you.'); refresh(); } } }, 'Save'))));
}
function reportCourse(c) {
  const reason = h('textarea', { rows: 3, maxlength: 400, placeholder: 'What is wrong with this course?', 'aria-label': 'Reason' }), err = h('div', { class: 'error' });
  openModal(h('h3', {}, 'Report this course'), h('p', { class: 'muted' }, 'A moderator will read this. Use it for copied work, unsafe advice, hate or anything that does not belong here.'), reason, err,
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: closeModal }, 'Cancel'), h('button', { type: 'button', class: 'primary', onclick: async () => {
      if (!reason.value.trim()) { err.textContent = 'Describe the problem first.'; return; }
      if (await act(() => api('POST', '/api/report', { userId: c.teacher.id, reason: `Course “${c.title}” ${appLink('course', c.id)} — ${reason.value.trim()}` }), err)) { closeModal(); toast('Thank you. A moderator will look at it.'); }
    } }, 'Send report')));
}

// ---------------------------------------------------------------- one lesson
async function renderLesson(c, i) {
  const root = schoolRoot(), l = c.lessonList[i];
  const done = !!(c.me && c.me.done.includes(l.id));
  const go = j => renderLesson(c, j);
  const back = () => renderCourse(c.id);
  const toggle = async () => { const r = await act(() => api('POST', `/api/courses/${c.id}/lessons/${l.id}/done`, { done: !done })); if (r) { if (r.completed && !c.completed) toast('You finished the course. Well done!'); renderLesson(r, i); } };
  put(root, schoolHead({ text: c.title, keep: true }, back),
    h('div', { class: 'card sc-lesson-body' },
      h('small', { class: 'muted' }, `Lesson ${i + 1} of ${c.lessonList.length}`), h('h3', { 'data-notr': '', dir: 'auto' }, l.title),
      l.video ? h('video', { class: 'sc-video', src: l.video, controls: 'controls', playsinline: 'playsinline', preload: 'metadata' }) : null,
      l.audio ? voiceNote(l.audio) : null,
      l.photo ? h('img', { class: 'sc-photo', src: l.photo, alt: '' }) : null,
      l.text ? h('div', { class: 'sc-text', 'data-notr': '', dir: 'auto' }, l.text) : null,
      h('div', { class: 'acts' },
        i > 0 ? h('button', { type: 'button', class: 'ghost-btn', onclick: () => go(i - 1) }, 'Previous') : null,
        c.enrolled ? h('button', { type: 'button', class: done ? 'ghost-btn' : 'primary', onclick: toggle }, ic('check'), h('span', {}, done ? 'Done · tap to undo' : 'Mark as done'))
          : (!c.mine ? h('button', { type: 'button', class: 'primary', onclick: async () => { if (!await act(() => api('POST', `/api/courses/${c.id}/enroll`))) return; toast('You joined this course.'); renderCourse(c.id, l.id); } }, 'Join to track your progress') : null),
        i < c.lessonList.length - 1 ? h('button', { type: 'button', class: 'ghost-btn', onclick: () => go(i + 1) }, 'Next') : null)),
    h('div', { id: 'sc-talk' }));
  loadTalk(c, l);
}
async function loadTalk(c, l) {
  const box = $('sc-talk'); if (!box) return;
  let d; try { d = await api('GET', `/api/courses/${c.id}/lessons/${l.id}/talk`); } catch { return; }
  if (!d.open) return put(box, h('section', { class: 'hub-sec' }, h('h3', {}, 'Questions'), h('p', { class: 'muted' }, 'Join the course to ask the teacher a question.')));
  const ta = h('textarea', { rows: 2, maxlength: 600, placeholder: 'Ask a question or answer one', 'aria-label': 'Your message' }), err = h('div', { class: 'error' });
  put(box, h('section', { class: 'hub-sec' }, h('h3', {}, 'Questions'),
    ...(d.items.length ? d.items.map(t => h('div', { class: 'card sc-talk' + (t.teacher ? ' teacher' : '') },
      h('div', { style: 'display:flex;gap:8px;align-items:center' }, avatar(t.by, 28), h('b', { 'data-notr': '', dir: 'auto' }, t.by.name), t.teacher ? h('span', { class: 'chip' }, 'Teacher') : null, h('small', { class: 'muted', style: 'margin-inline-start:auto' }, when(t.ts))),
      h('p', { 'data-notr': '', dir: 'auto' }, t.text),
      t.canDelete ? h('button', { type: 'button', class: 'lnk', onclick: async () => { await act(() => api('DELETE', `/api/courses/${c.id}/lessons/${l.id}/talk/${t.id}`)); loadTalk(c, l); } }, 'Delete') : null)) : [h('p', { class: 'muted' }, 'No questions yet.')]),
    h('div', { class: 'card' }, ta, err, h('div', { class: 'acts' }, h('button', { type: 'button', class: 'primary', onclick: async () => { if (!ta.value.trim()) return; if (await act(() => api('POST', `/api/courses/${c.id}/lessons/${l.id}/talk`, { text: ta.value }), err)) loadTalk(c, l); } }, ic('send'), h('span', {}, 'Send'))))));
}

// ---------------------------------------------------------------- completion page (personal record, not an accredited certificate)
function openCertificate(c) {
  const date = new Date(c.me.completedAt || Date.now()).toLocaleDateString(LANG === 'ar' ? 'ar' : undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const body = h('div', { class: 'cert', 'data-notr': '', dir: 'auto' }, h('small', {}, T('Eri-Fam School')), h('h2', {}, me.name), h('p', {}, T('finished the course')), h('h3', {}, c.title), h('p', {}, `${T('taught by')} ${c.teacher.name}`), h('p', {}, date));
  openModal(h('h3', {}, 'Course finished'), body, h('p', { class: 'muted' }, 'This is a personal record from Eri-Fam. It is not an official or accredited certificate.'),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: closeModal }, 'Close'), h('button', { type: 'button', class: 'primary', onclick: () => {
      const root = h('div', { id: 'cert-print', 'data-notr': '', dir: 'auto' }, body.cloneNode(true)); document.body.append(root); document.body.classList.add('printing-cert');
      const end = () => { root.remove(); document.body.classList.remove('printing-cert'); removeEventListener('afterprint', end); }; addEventListener('afterprint', end); window.print(); setTimeout(end, 60000);
    } }, ic('print'), h('span', {}, 'Print'))));
}

// ---------------------------------------------------------------- teacher: create and edit
function newCourse() { editCourse(null); }
async function editCourse(id) {
  const root = schoolRoot();
  let c = null;
  if (id) { put(root, h('div', { class: 'card skeleton' })); try { c = await api('GET', '/api/courses/' + id); } catch (e) { return put(root, h('div', { class: 'card' }, e.message)); } }
  let cover = undefined;   // undefined = keep, null = remove, string = a new upload
  const title = h('input', { maxlength: 100, value: c ? c.title : '', placeholder: 'For example: Tigrinya for beginners', 'aria-label': 'Course title' });
  const summary = h('textarea', { rows: 3, maxlength: 600, placeholder: 'What will people learn? Who is it for?', 'aria-label': 'About the course' }, c ? c.summary : '');
  const opts = (map, v) => { const s = h('select', {}, ...Object.entries(map).map(([k, n]) => h('option', { value: k, 'data-notr': map === SCHOOL_LANG && k !== 'other' ? '' : null }, n))); s.value = v; return s; };
  const lang = opts(SCHOOL_LANG, c ? c.lang : (SCHOOL_LANG[LANG] ? LANG : 'en')), cat = opts(SCHOOL_CAT, c ? c.category : 'language'), level = opts(SCHOOL_LEVEL, c ? c.level : 'beginner');
  const prev = h('div', {}), err = h('div', { class: 'error' });
  const paintCover = () => { const has = cover === undefined ? (c && c.cover) : cover && cover.url; put(prev, has ? h('img', { class: 'sc-banner', src: cover === undefined ? c.cover : cover.url, alt: '' }) : null, has ? dropCover : null); };
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Cover picture' });
  file.onchange = async () => { if (!file.files[0]) return; err.textContent = 'Uploading…'; try { cover = await uploadPhoto(file.files[0]); err.textContent = ''; paintCover(); } catch (e) { err.textContent = e.message; } };
  const dropCover = h('button', { type: 'button', class: 'lnk', onclick: () => { cover = null; paintCover(); } }, 'Remove cover');
  paintCover();
  const save = async stay => {
    const body = { title: title.value, summary: summary.value, lang: lang.value, category: cat.value, level: level.value };
    if (cover !== undefined) body.cover = cover ? cover.file : null;
    const r = await act(() => c ? api('PUT', '/api/courses/' + c.id, body) : api('POST', '/api/courses', body), err);
    if (!r) return null;
    toast('Saved.'); cover = undefined; c = r; paintCover(); return r;
  };
  const lessonsBox = h('div', {}), formBox = h('div', {});
  const paintLessons = () => {
    if (!c) return put(lessonsBox, h('p', { class: 'muted' }, 'Save the course details first, then add lessons.'));
    const move = async (i, d) => { const ids = c.lessonList.map(l => l.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; const r = await act(() => api('POST', `/api/courses/${c.id}/lessons-order`, { ids })); if (r) { c = r; paintLessons(); } };
    put(lessonsBox, ...c.lessonList.map((l, i) => h('div', { class: 'card item sc-lesson-edit' }, h('span', { class: 'sc-num' }, String(i + 1)), h('span', { class: 'grow' }, h('b', { 'data-notr': '', dir: 'auto' }, l.title), h('small', { class: 'muted' }, ...[l.video ? 'Video' : null, l.audio ? 'Voice' : null, l.photo ? 'Photo' : null, l.text ? 'Text' : null].filter(Boolean).flatMap((k, i) => i ? [' · ', k] : [k]))),
      h('button', { type: 'button', class: 'ghost-btn', disabled: i === 0 ? 'disabled' : null, 'aria-label': 'Move up', onclick: () => move(i, -1) }, '↑'), h('button', { type: 'button', class: 'ghost-btn', disabled: i === c.lessonList.length - 1 ? 'disabled' : null, 'aria-label': 'Move down', onclick: () => move(i, 1) }, '↓'),
      h('button', { type: 'button', class: 'ghost-btn', onclick: () => lessonForm(l) }, 'Edit'),
      h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { if (!confirm('Delete this lesson? Its questions are removed too.')) return; const r = await act(() => api('DELETE', `/api/courses/${c.id}/lessons/${l.id}`)); if (r) { c = r; paintLessons(); } } }, 'Delete'))),
      h('button', { type: 'button', class: 'primary', onclick: () => lessonForm(null) }, ic('plus'), h('span', {}, 'Add a lesson')));
  };
  function lessonForm(l) {
    const close = () => put(formBox);
    const t = h('input', { maxlength: 100, value: l ? l.title : '', placeholder: 'Lesson title', 'aria-label': 'Lesson title' });
    const tx = h('textarea', { rows: 8, maxlength: 6000, placeholder: 'Write the lesson here. Keep it short and clear.', 'aria-label': 'Lesson text' }, l ? l.text : '');
    const m = { video: undefined, photo: undefined, audio: undefined, dur: 0 };      // undefined = keep what is there
    const had = { video: !!(l && l.video), photo: !!(l && l.photo), audio: !!(l && l.audio) };
    const info = h('div', { class: 'sc-media' }), e2 = h('div', { class: 'error' });
    const has = k => m[k] === undefined ? had[k] : !!m[k];
    const paint = () => put(info,
      h('div', { class: 'row' }, has('video') ? h('span', {}, ic('video'), ' Video added ', h('button', { type: 'button', class: 'lnk', onclick: () => { m.video = null; paint(); } }, 'Remove')) : h('label', { class: 'ghost-btn file-btn' }, ic('video'), h('span', {}, 'Add a video'), vin)),
      h('div', { class: 'row' }, has('audio') ? h('span', {}, ic('mic'), ' Voice added ', h('button', { type: 'button', class: 'lnk', onclick: () => { m.audio = null; paint(); } }, 'Remove')) : h('button', { type: 'button', class: 'ghost-btn', onclick: () => startVoice(v => { m.audio = v.file; m.dur = v.dur; paint(); }) }, ic('mic'), h('span', {}, 'Record your voice'))),
      h('div', { class: 'row' }, has('photo') ? h('span', {}, ic('image'), ' Photo added ', h('button', { type: 'button', class: 'lnk', onclick: () => { m.photo = null; paint(); } }, 'Remove')) : h('label', { class: 'ghost-btn file-btn' }, ic('image'), h('span', {}, 'Add a photo'), pin)));
    const vin = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', hidden: 'hidden' }), pin = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: 'hidden' });
    vin.onchange = async () => { if (!vin.files[0]) return; e2.textContent = 'Uploading the video…'; try { m.video = (await uploadVideo(vin.files[0])).file; e2.textContent = ''; paint(); } catch (e) { e2.textContent = e.message; } };
    pin.onchange = async () => { if (!pin.files[0]) return; e2.textContent = 'Uploading…'; try { m.photo = (await uploadPhoto(pin.files[0])).file; e2.textContent = ''; paint(); } catch (e) { e2.textContent = e.message; } };
    paint();
    const go = h('button', { type: 'button', class: 'primary', onclick: async () => {
      go.disabled = true;
      const body = { title: t.value, text: tx.value }; if (m.video !== undefined) body.video = m.video; if (m.photo !== undefined) body.photo = m.photo; if (m.audio !== undefined) { body.audio = m.audio; body.audioDur = m.dur; }
      const r = await act(() => l ? api('PUT', `/api/courses/${c.id}/lessons/${l.id}`, body) : api('POST', `/api/courses/${c.id}/lessons`, body), e2);
      go.disabled = false; if (r) { c = r; close(); paintLessons(); toast('Lesson saved.'); }
    } }, 'Save lesson');
    put(formBox, h('div', { class: 'card sc-form' }, h('h3', {}, l ? 'Edit lesson' : 'Add a lesson'), t, tx, info, e2, h('div', { class: 'acts' }, h('button', { type: 'button', class: 'ghost-btn', onclick: close }, 'Cancel'), go)));
    formBox.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.focus();
  }
  paintLessons();
  const pubBox = h('div', {});
  function paintPub() {   // only this part changes when the course is published, so a lesson being written is not lost
    if (!c) return put(pubBox);
    put(pubBox, h('section', { class: 'hub-sec' }, h('h3', {}, 'Publishing'),
      h('p', { class: 'muted' }, c.status === 'published' ? 'Your course is published. Everyone on Eri-Fam can find it.' : c.takedown ? 'A moderator unpublished this course. You cannot publish it until a moderator allows it.' : 'Only you can see it until you publish it. You need at least one lesson.'),
      h('div', { class: 'acts' }, !c.takedown || c.status === 'published' ? h('button', { type: 'button', class: c.status === 'published' ? 'ghost-btn' : 'primary', onclick: publish }, c.status === 'published' ? 'Unpublish' : 'Publish course') : null,
        h('button', { type: 'button', class: 'ghost-btn danger-solid', onclick: async () => { if (!confirm('Delete this whole course? Lessons, files, questions and ratings are removed for good.')) return; if (!await act(() => api('DELETE', '/api/courses/' + c.id))) return; toast('Course deleted.'); renderSchoolHome(); } }, 'Delete course'))));
  }
  const publish = async () => {
    const r = await save(); if (!r) return;
    const next = r.status === 'published' ? 'draft' : 'published';
    const r2 = await act(() => api('PUT', '/api/courses/' + r.id, { status: next }), err);
    if (r2) { c = r2; toast(next === 'published' ? 'Your course is published.' : 'Your course is a draft again.'); paintPub(); }
  };
  put(root, schoolHead(c ? 'Edit course' : 'Teach a course', () => c ? renderCourse(c.id) : renderSchoolHome()),
    h('div', { class: 'card' }, h('label', {}, 'Title', title), h('label', {}, 'About the course', summary),
      h('div', { class: 'row' }, h('label', { style: 'flex:1' }, 'Language', lang), h('label', { style: 'flex:1' }, 'Subject', cat), h('label', { style: 'flex:1' }, 'Level', level)),
      h('label', {}, 'Cover picture (optional)', file), prev, err,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'primary', onclick: async () => { const r = await save(); if (r && !id) editCourse(r.id); } }, c ? 'Save details' : 'Create course'))),
    h('section', { class: 'hub-sec' }, h('h3', {}, 'Lessons'), h('p', { class: 'muted' }, 'Each lesson can have text, a video, your voice and a photo. Keep lessons short.'), lessonsBox, formBox),
    pubBox);
  paintPub();
}

// ---------------------------------------------------------------- wiring
function openCourse(id, lessonId) { schoolNext = () => renderCourse(id, lessonId); showView('school'); }
function initV18() {
  if (initV18.done) return; initV18.done = true;
  VIEWS.push('school'); TAB_OF.school = 'community';
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'school') { const f = schoolNext; schoolNext = null; if (f) f(); else if (!keep) renderSchoolHome(); } };
}
