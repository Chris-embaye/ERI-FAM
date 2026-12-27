'use strict';
// School: free courses that members teach and learn. A teacher builds a course from lessons (text, video, voice, a photo);
// learners enrol, tick lessons off, ask questions under a lesson, and rate the course when they have started it.
// No money moves here. A finished course gives a personal "completed" page, not an accredited certificate.

module.exports = function (ctx) {
  const { db, route, send, clean, uid, save, notify, files } = ctx;
  for (const k of ['courses', 'enrollments', 'lessonTalk', 'courseRatings']) if (!db[k]) db[k] = [];

  const MAX_COURSES = 15, MAX_LESSONS = 40, MAX_TALK_PER_LESSON = 200, HOUR = 36e5;
  const LANGS = ['ti', 'ar', 'en', 'am', 'other'];
  const CATS = ['language', 'culture', 'music', 'cooking', 'faith', 'skills', 'school', 'health', 'other'];
  const LEVELS = ['all', 'beginner', 'intermediate', 'advanced'];
  const U = id => ctx.userById(id);
  const course = id => db.courses.find(c => c.id === String(id || ''));
  const lessonOf = (c, id) => c.lessons.find(l => l.id === String(id || ''));
  const admin = user => !!(ctx.isAdmin && ctx.isAdmin(user));
  const enrolOf = (c, userId) => db.enrollments.find(e => e.courseId === c.id && e.userId === userId);
  // who may open a course: its teacher, or anyone signed in once it is published (blocked pairs excluded; moderators see all published)
  const canSee = (user, c) => !!c && (c.authorId === user.id || (admin(user) && !!c.takedown) || (c.status === 'published' && !!U(c.authorId) && !U(c.authorId).suspended && (admin(user) || !ctx.isBlocked(user.id, c.authorId))));
  const media = c => [c.cover, ...c.lessons.flatMap(l => [l.video, l.photo, l.audio && l.audio.file])].filter(Boolean);
  const hasFile = (c, f) => c.cover === f || c.lessons.some(l => l.video === f || l.photo === f || (l.audio && l.audio.file === f));
  const person = id => { const u = U(id); return u ? { id: u.id, name: u.name, avatar: u.avatar ? '/api/avatars/' + u.avatar : null } : { id, name: 'Former member', avatar: null }; };
  const pick = (v, list, dflt) => list.includes(v) ? v : dflt;

  // an upload is claimed once, by the person who made it (same rule as posts and stories)
  function claim(user, file, kind) {
    file = String(file || '');
    const up = db.uploads.find(u => u.file === file && u.userId === user.id && u.kind === kind);
    if (!up) return null;
    db.uploads = db.uploads.filter(u => u !== up);
    return file;
  }
  const drop = f => { if (f) ctx.removeFile(f); };
  // set one kind of media on a lesson or course: undefined keeps it, null/'' removes it, a new upload name replaces it
  // Changes are made on a copy and old files are only deleted after every check has passed (the "trash" list),
  // so a rejected request never half-applies or loses a file.
  function setMedia(user, obj, key, incoming, kind, trash) {
    if (incoming === undefined) return null;
    if (incoming === null || incoming === '') { if (obj[key]) trash.push(obj[key]); obj[key] = null; return null; }
    if (incoming === obj[key]) return null;
    const f = claim(user, incoming, kind);
    if (!f) return 'That upload is no longer available. Add it again.';
    if (obj[key]) trash.push(obj[key]);
    obj[key] = f; return null;
  }
  function setAudio(user, l, incoming, dur, trash) {
    if (incoming === undefined) return null;
    if (incoming === null || incoming === '') { if (l.audio) trash.push(l.audio.file); l.audio = null; return null; }
    if (l.audio && l.audio.file === incoming) return null;
    const a = ctx.takeAudio(user, incoming, dur);
    if (a.error) return a.error;
    if (l.audio) trash.push(l.audio.file);
    l.audio = a; return null;
  }

  function progress(c, e) {
    const ids = new Set(c.lessons.map(l => l.id));
    const done = e ? e.done.filter(id => ids.has(id)) : [];
    return { done, total: c.lessons.length, percent: c.lessons.length ? Math.round(done.length / c.lessons.length * 100) : 0 };
  }
  function rating(c) {
    const r = db.courseRatings.filter(x => x.courseId === c.id && U(x.userId));
    return { count: r.length, avg: r.length ? Math.round(r.reduce((n, x) => n + x.stars, 0) / r.length * 10) / 10 : null };
  }
  const fmtLesson = l => ({ id: l.id, title: l.title, text: l.text, video: l.video ? '/api/video/' + l.video : null, photo: l.photo ? '/api/photos/' + l.photo : null, audio: l.audio ? { url: '/api/audio/' + l.audio.file, dur: l.audio.dur } : null });
  function fmtCourse(c, user, full) {
    const e = enrolOf(c, user.id), mine = c.authorId === user.id;
    const out = { id: c.id, title: c.title, summary: c.summary, lang: c.lang, category: c.category, level: c.level, status: c.status, cover: c.cover ? '/api/photos/' + c.cover : null,
      teacher: person(c.authorId), lessons: c.lessons.length, learners: db.enrollments.filter(x => x.courseId === c.id && U(x.userId)).length, rating: rating(c), mine,
      enrolled: !!e, progress: e ? progress(c, e) : null, completed: !!(e && e.completedAt && progress(c, e).percent === 100), takedown: c.takedown ? { reason: c.takedown.reason } : null, updated: c.updatedAt };
    if (full) {
      out.lessonList = c.lessons.map(l => ({ ...fmtLesson(l), talk: db.lessonTalk.filter(t => t.courseId === c.id && t.lessonId === l.id).length }));
      out.me = e ? { ...progress(c, e), completedAt: progress(c, e).percent === 100 ? e.completedAt || null : null, rated: db.courseRatings.find(r => r.courseId === c.id && r.userId === user.id) || null } : null;
      out.reviews = db.courseRatings.filter(r => r.courseId === c.id && r.review && U(r.userId) && !ctx.isBlocked(user.id, r.userId)).sort((a, b) => b.ts - a.ts).slice(0, 20)
        .map(r => ({ id: r.id, stars: r.stars, review: r.review, ts: r.ts, by: person(r.userId), mine: r.userId === user.id }));
      if (mine) out.stats = { learners: out.learners, finished: db.enrollments.filter(x => x.courseId === c.id && x.completedAt).length };
      out.canModerate = admin(user) && !mine;
    }
    return out;
  }
  function readFields(body, c) {
    const f = {};
    if (body.title !== undefined || !c) { f.title = clean(body.title, 100); if (f.title.length < 3) return { error: 'Give the course a title (at least 3 letters).' }; }
    if (body.summary !== undefined) f.summary = clean(body.summary, 600);
    if (body.lang !== undefined) f.lang = pick(body.lang, LANGS, 'en');
    if (body.category !== undefined) f.category = pick(body.category, CATS, 'other');
    if (body.level !== undefined) f.level = pick(body.level, LEVELS, 'all');
    return f;
  }
  const mineOnly = (user, params, res) => { const c = course(params.id); if (!c || c.authorId !== user.id) { send(res, 404, { error: 'Not found.' }); return null; } return c; };
  const seeOnly = (user, params, res) => { const c = course(params.id); if (!c || !canSee(user, c)) { send(res, 404, { error: 'Not found.' }); return null; } return c; };

  // ---------------------------------------------------------------- browse
  route('GET', '/api/school', async (req, res, { user, query }) => {
    const q = clean(query.get('q'), 60).toLowerCase(), lang = query.get('lang'), cat = query.get('cat');
    const visible = db.courses.filter(c => c.status === 'published' && canSee(user, c));
    const browse = visible.filter(c => (!lang || c.lang === lang) && (!cat || c.category === cat) && (!q || [c.title, c.summary, person(c.authorId).name].some(t => String(t || '').toLowerCase().includes(q))))
      .map(c => ({ c, n: db.enrollments.filter(e => e.courseId === c.id).length }))
      .sort((a, b) => b.n - a.n || b.c.updatedAt - a.c.updatedAt).slice(0, 60).map(x => fmtCourse(x.c, user));
    const learning = db.enrollments.filter(e => e.userId === user.id).map(e => ({ e, c: course(e.courseId) })).filter(x => x.c && canSee(user, x.c) && x.c.authorId !== user.id)
      .sort((a, b) => (b.e.lastTs || 0) - (a.e.lastTs || 0)).map(x => fmtCourse(x.c, user));
    const teaching = db.courses.filter(c => c.authorId === user.id).sort((a, b) => b.updatedAt - a.updatedAt).map(c => fmtCourse(c, user));
    send(res, 200, { browse, learning, teaching, limits: { courses: MAX_COURSES, lessons: MAX_LESSONS } });
  });
  route('GET', '/api/courses/:id', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (c) send(res, 200, fmtCourse(c, user, true));
  });

  // ---------------------------------------------------------------- teach
  route('POST', '/api/courses', async (req, res, { user, body }) => {
    if (ctx.limited(req, `course-new:${user.id}`, 10, HOUR)) return send(res, 429, { error: 'You are creating courses very fast. Please wait a little.' });
    if (db.courses.filter(c => c.authorId === user.id).length >= MAX_COURSES) return send(res, 400, { error: `You can have up to ${MAX_COURSES} courses. Remove one first.` });
    const f = readFields(body, null); if (f.error) return send(res, 400, f);
    const c = { id: uid(), authorId: user.id, title: f.title, summary: f.summary || '', lang: f.lang || 'en', category: f.category || 'other', level: f.level || 'all', cover: null, status: 'draft', lessons: [], createdAt: Date.now(), updatedAt: Date.now() };
    if (body.cover) { const err = setMedia(user, c, 'cover', body.cover, 'photo', []); if (err) return send(res, 400, { error: err }); }
    db.courses.push(c); save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('PUT', '/api/courses/:id', async (req, res, { user, params, body }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    const f = readFields(body, c); if (f.error) return send(res, 400, f);
    const publishing = body.status === 'published' && c.status !== 'published';
    if (publishing && c.takedown) return send(res, 403, { error: 'A moderator unpublished this course. Fix the problem it was reported for and ask a moderator to restore it.' });
    if (publishing && !c.lessons.length) return send(res, 400, { error: 'Add at least one lesson before you publish.' });
    const trash = [], err = setMedia(user, c, 'cover', body.cover, 'photo', trash); if (err) return send(res, 400, { error: err });
    Object.assign(c, f);
    if (publishing) { c.status = 'published'; c.publishedAt = Date.now(); } else if (body.status === 'draft') c.status = 'draft';
    trash.forEach(drop); c.updatedAt = Date.now(); save(); send(res, 200, fmtCourse(c, user, true));
  });
  function dropCourse(c) {
    media(c).forEach(drop);
    db.courses = db.courses.filter(x => x !== c);
    db.enrollments = db.enrollments.filter(e => e.courseId !== c.id);
    db.lessonTalk = db.lessonTalk.filter(t => t.courseId !== c.id);
    db.courseRatings = db.courseRatings.filter(r => r.courseId !== c.id);
  }
  route('DELETE', '/api/courses/:id', async (req, res, { user, params }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    dropCourse(c); save(); send(res, 200, { ok: true });
  });

  // Applies a lesson edit to a copy. Returns { error } (nothing changed; files claimed for this request are released) or { lesson, trash } to commit.
  function readLesson(user, l, body) {
    const n = { ...l, audio: l.audio ? { ...l.audio } : null }, trash = [];
    const fail = error => {
      if (n.video !== l.video) drop(n.video); if (n.photo !== l.photo) drop(n.photo); if (n.audio && (!l.audio || n.audio.file !== l.audio.file)) drop(n.audio.file);
      return { error };
    };
    if (body.title !== undefined || !n.title) { const t = clean(body.title, 100); if (t.length < 2) return fail('Give the lesson a title.'); n.title = t; }
    if (body.text !== undefined) n.text = String(body.text || '').replace(/\r\n/g, '\n').trim().slice(0, 6000);
    const err = setMedia(user, n, 'video', body.video, 'video', trash) || setMedia(user, n, 'photo', body.photo, 'photo', trash) || setAudio(user, n, body.audio, body.audioDur, trash);
    if (err) return fail(err);
    if (!n.text && !n.video && !n.photo && !n.audio) return fail('A lesson needs some text, a video, a recording or a photo.');
    return { lesson: n, trash };
  }
  route('POST', '/api/courses/:id/lessons', async (req, res, { user, params, body }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    if (c.lessons.length >= MAX_LESSONS) return send(res, 400, { error: `A course can have up to ${MAX_LESSONS} lessons.` });
    const r = readLesson(user, { id: uid(), title: '', text: '', video: null, photo: null, audio: null, ts: Date.now() }, body);
    if (r.error) return send(res, 400, { error: r.error === 'A lesson needs some text, a video, a recording or a photo.' ? 'Add some text, a video, a voice recording or a photo.' : r.error });
    const l = r.lesson; c.lessons.push(l); c.updatedAt = Date.now();
    if (c.status === 'published' && Date.now() - (c.notifiedAt || 0) > HOUR) {   // tell learners about new lessons, at most once an hour
      c.notifiedAt = Date.now();
      for (const e of db.enrollments.filter(x => x.courseId === c.id && x.userId !== user.id && U(x.userId) && canSee(U(x.userId), c))) { notify(e.userId, 'school', `New lesson in “${c.title}”: ${l.title}`, 'school'); }
    }
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('PUT', '/api/courses/:id/lessons/:lid', async (req, res, { user, params, body }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    const l = lessonOf(c, params.lid); if (!l) return send(res, 404, { error: 'Not found.' });
    const r = readLesson(user, l, body); if (r.error) return send(res, 400, { error: r.error });
    Object.assign(l, r.lesson); r.trash.forEach(drop);
    c.updatedAt = Date.now(); save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('DELETE', '/api/courses/:id/lessons/:lid', async (req, res, { user, params }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    const l = lessonOf(c, params.lid); if (!l) return send(res, 404, { error: 'Not found.' });
    if (c.status === 'published' && c.lessons.length === 1) return send(res, 400, { error: 'A published course needs a lesson. Unpublish it first, or add another lesson.' });
    [l.video, l.photo, l.audio && l.audio.file].forEach(drop);
    c.lessons = c.lessons.filter(x => x !== l); db.lessonTalk = db.lessonTalk.filter(t => !(t.courseId === c.id && t.lessonId === l.id)); c.updatedAt = Date.now();
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('POST', '/api/courses/:id/lessons-order', async (req, res, { user, params, body }) => {
    const c = mineOnly(user, params, res); if (!c) return;
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (ids.length !== c.lessons.length || new Set(ids).size !== ids.length || !ids.every(id => lessonOf(c, id))) return send(res, 400, { error: 'The lesson list changed. Reload and try again.' });
    c.lessons = ids.map(id => lessonOf(c, id)); c.updatedAt = Date.now(); save(); send(res, 200, fmtCourse(c, user, true));
  });

  // ---------------------------------------------------------------- learn
  route('POST', '/api/courses/:id/enroll', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    if (c.authorId === user.id) return send(res, 400, { error: 'You teach this course.' });
    if (c.status !== 'published') return send(res, 400, { error: 'This course is not open yet.' });
    if (!enrolOf(c, user.id)) {
      db.enrollments.push({ courseId: c.id, userId: user.id, done: [], ts: Date.now(), lastTs: Date.now(), completedAt: null });
      c.told = c.told || [];   // the teacher hears about each learner once, however often they leave and come back
      if (!c.told.includes(user.id)) { c.told.push(user.id); if (c.told.length > 5000) c.told.shift(); notify(c.authorId, 'school', `${user.name} joined your course “${c.title}”.`, 'school'); }
    }
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('DELETE', '/api/courses/:id/enroll', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    db.enrollments = db.enrollments.filter(e => !(e.courseId === c.id && e.userId === user.id));
    db.lessonTalk = db.lessonTalk.filter(t => !(t.courseId === c.id && t.authorId === user.id));
    db.courseRatings = db.courseRatings.filter(r => !(r.courseId === c.id && r.userId === user.id));
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('POST', '/api/courses/:id/lessons/:lid/done', async (req, res, { user, params, body }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    const e = enrolOf(c, user.id), l = lessonOf(c, params.lid);
    if (!e || !l) return send(res, 404, { error: 'Join the course first.' });
    const was = progress(c, e).percent === 100;
    e.done = body.done === false ? e.done.filter(id => id !== l.id) : [...new Set([...e.done, l.id])];
    e.lastTs = Date.now();
    if (progress(c, e).percent === 100 && !e.completedAt) {
      e.completedAt = Date.now();
      if (!was && !e.finishTold) { e.finishTold = true; notify(user.id, 'school', `You finished “${c.title}”. Well done!`, 'school'); notify(c.authorId, 'school', `${user.name} finished your course “${c.title}”.`, 'school'); }
    } else if (progress(c, e).percent < 100) e.completedAt = null;
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('POST', '/api/courses/:id/rate', async (req, res, { user, params, body }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    const e = enrolOf(c, user.id);
    if (!e || !progress(c, e).done.length) return send(res, 400, { error: 'Finish at least one lesson before you rate the course.' });
    const stars = parseInt(body.stars, 10);
    if (!(stars >= 1 && stars <= 5)) return send(res, 400, { error: 'Choose 1 to 5 stars.' });
    const r = db.courseRatings.find(x => x.courseId === c.id && x.userId === user.id) || (db.courseRatings.push({ id: uid(), courseId: c.id, userId: user.id }), db.courseRatings[db.courseRatings.length - 1]);
    r.stars = stars; r.review = clean(body.review, 400); r.ts = Date.now();
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('DELETE', '/api/courses/:id/rate', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    db.courseRatings = db.courseRatings.filter(r => !(r.courseId === c.id && r.userId === user.id));
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('DELETE', '/api/courses/:id/reviews/:rid', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    const r = db.courseRatings.find(x => x.id === params.rid && x.courseId === c.id);
    if (!r || (r.userId !== user.id && c.authorId !== user.id && !admin(user))) return send(res, 404, { error: 'Not found.' });
    db.courseRatings = db.courseRatings.filter(x => x !== r); save(); send(res, 200, fmtCourse(c, user, true));
  });

  // ---------------------------------------------------------------- questions under a lesson (only people in the course, and the teacher)
  const inCourse = (c, user) => c.authorId === user.id || !!enrolOf(c, user.id) || admin(user);
  route('GET', '/api/courses/:id/lessons/:lid/talk', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    if (!lessonOf(c, params.lid)) return send(res, 404, { error: 'Not found.' });
    if (!inCourse(c, user)) return send(res, 200, { open: false, items: [] });
    const items = db.lessonTalk.filter(t => t.courseId === c.id && t.lessonId === params.lid && U(t.authorId) && !ctx.isBlocked(user.id, t.authorId)).sort((a, b) => a.ts - b.ts)
      .map(t => ({ id: t.id, text: t.text, ts: t.ts, by: person(t.authorId), mine: t.authorId === user.id, teacher: t.authorId === c.authorId, canDelete: t.authorId === user.id || c.authorId === user.id || admin(user) }));
    send(res, 200, { open: true, items });
  });
  route('POST', '/api/courses/:id/lessons/:lid/talk', async (req, res, { user, params, body }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    const l = lessonOf(c, params.lid); if (!l) return send(res, 404, { error: 'Not found.' });
    if (c.authorId !== user.id && !enrolOf(c, user.id)) return send(res, 403, { error: 'Join the course to ask a question.' });
    if (ctx.limited(req, `school-talk:${user.id}`, 20, 10 * 60e3)) return send(res, 429, { error: 'You are writing very fast. Please wait a moment.' });
    const text = clean(body.text, 600); if (!text) return send(res, 400, { error: 'Write your question first.' });
    const here = db.lessonTalk.filter(t => t.courseId === c.id && t.lessonId === l.id);
    if (here.length >= MAX_TALK_PER_LESSON) return send(res, 400, { error: 'This lesson has too many messages already.' });
    db.lessonTalk.push({ id: uid(), courseId: c.id, lessonId: l.id, authorId: user.id, text, ts: Date.now() });
    if (user.id !== c.authorId) notify(c.authorId, 'school', `${user.name} asked about “${l.title}” in “${c.title}”.`, 'school');
    else [...new Set(here.map(t => t.authorId))].filter(id => id !== user.id && U(id) && !ctx.isBlocked(user.id, id) && canSee(U(id), c)).slice(0, 20).forEach(id => notify(id, 'school', `${user.name} answered under “${l.title}” in “${c.title}”.`, 'school'));
    save(); send(res, 200, { ok: true });
  });
  route('DELETE', '/api/courses/:id/lessons/:lid/talk/:tid', async (req, res, { user, params }) => {
    const c = seeOnly(user, params, res); if (!c) return;
    const t = db.lessonTalk.find(x => x.id === params.tid && x.courseId === c.id && x.lessonId === params.lid);
    if (!t || !(t.authorId === user.id || c.authorId === user.id || admin(user))) return send(res, 404, { error: 'Not found.' });
    db.lessonTalk = db.lessonTalk.filter(x => x !== t); save(); send(res, 200, { ok: true });
  });

  // ---------------------------------------------------------------- moderation: a moderator can take a course down (and put it back)
  route('POST', '/api/admin/courses/:id/unpublish', async (req, res, { user, params, body }) => {
    if (!admin(user)) return send(res, 403, { error: 'Not allowed.' });
    const c = course(params.id); if (!c) return send(res, 404, { error: 'Not found.' });
    c.status = 'draft'; c.takedown = { by: user.id, ts: Date.now(), reason: clean(body.reason, 300) || 'It broke the community rules.' };
    notify(c.authorId, 'school', `A moderator unpublished your course “${c.title}”: ${c.takedown.reason}`, 'school');
    save(); send(res, 200, fmtCourse(c, user, true));
  });
  route('POST', '/api/admin/courses/:id/restore', async (req, res, { user, params }) => {
    if (!admin(user)) return send(res, 403, { error: 'Not allowed.' });
    const c = course(params.id); if (!c) return send(res, 404, { error: 'Not found.' });
    delete c.takedown; notify(c.authorId, 'school', `Your course “${c.title}” can be published again.`, 'school');
    save(); send(res, 200, fmtCourse(c, user, true));
  });

  // ---------------------------------------------------------------- files that belong to a course
  const baseAllowed = ctx.mediaAllowed;
  ctx.mediaAllowed = (user, file) => { const c = db.courses.find(x => hasFile(x, file)); return c ? canSee(user, c) : baseAllowed ? baseAllowed(user, file) : false; };
  ctx.videoAllowed = ctx.videoAllowed || []; ctx.videoAllowed.push((user, file) => { const c = db.courses.find(x => hasFile(x, file)); return !!c && canSee(user, c); });
  ctx.audioAllowed = ctx.audioAllowed || []; ctx.audioAllowed.push((user, file) => { const c = db.courses.find(x => hasFile(x, file)); return !!c && canSee(user, c); });

  // ---------------------------------------------------------------- leaving Eri-Fam removes what the person taught, joined and wrote
  ctx.deleteHooks.push(user => {
    db.courses.filter(c => c.authorId === user.id).forEach(dropCourse);
    db.enrollments = db.enrollments.filter(e => e.userId !== user.id);
    db.lessonTalk = db.lessonTalk.filter(t => t.authorId !== user.id);
    db.courseRatings = db.courseRatings.filter(r => r.userId !== user.id);
  });
  ctx.schoolLimits = { MAX_COURSES, MAX_LESSONS, LANGS, CATS, LEVELS };
};
