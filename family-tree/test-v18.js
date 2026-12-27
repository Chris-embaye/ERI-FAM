// Tests: School (courses, lessons, enrolment, progress, questions, ratings, moderation). node test-v18.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.VIDEO_TRANSCODE = '0'; // hand-made video bytes
process.env.ADMIN_EMAIL = 'admin@x.com';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v18-'));
const log = console.log; console.log = () => {};
const server = require('./server');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(200, 7)]);
const WEBM = Buffer.concat([Buffer.from([0x1A, 0x45, 0xDF, 0xA3]), Buffer.alloc(2000, 7)]);
function client(port) {
  let cookie = '';
  return async (method, url, body, raw) => {
    const headers = { cookie }; let payload;
    if (raw) { headers['Content-Type'] = raw.type; payload = raw.data; } else { headers['Content-Type'] = 'application/json'; if (body && method !== 'GET' && method !== 'DELETE') payload = JSON.stringify(body); }
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers, body: payload });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
}
server.listen(0, async () => {
  const port = server.address().port, ctx = server.ctx, db = ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data).slice(0, 300)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [t, l1, l2, o, adm] = [client(port), client(port), client(port), client(port), client(port)];
    const T = await signup(t, 'Teacher Tesfay', 't@x.com'), L1 = await signup(l1, 'Learner Selam', 'l1@x.com'), L2 = await signup(l2, 'Learner Rahel', 'l2@x.com');
    await signup(o, 'Other Person', 'o@x.com'); await signup(adm, 'Moderator', 'admin@x.com');
    const photo = async c => (await ok(c('POST', '/api/upload/photo', { photo: PNG }))).file;
    const video = async c => (await ok(c('POST', '/api/upload/video', null, { type: 'video/mp4', data: MP4 }))).file;
    const audio = async c => (await ok(c('POST', '/api/upload/audio', null, { type: 'audio/webm', data: WEBM }))).file;

    // --- create: needs a real title; starts as a draft only the teacher sees ---
    await ok(t('POST', '/api/courses', { title: 'ab' }), 400);
    const cover = await photo(t);
    let c = await ok(t('POST', '/api/courses', { title: 'Tigrinya for beginners', summary: 'Greetings and numbers', lang: 'ti', category: 'language', level: 'beginner', cover }));
    assert.strictEqual(c.status, 'draft'); assert.ok(c.cover); assert.strictEqual(c.lang, 'ti'); assert.strictEqual(c.mine, true);
    await ok(l1('GET', '/api/courses/' + c.id), 404);                                       // a draft is private
    assert.strictEqual((await ok(l1('GET', '/api/school'))).browse.length, 0);
    await ok(t('PUT', '/api/courses/' + c.id, { status: 'published' }), 400);               // needs a lesson first
    await ok(t('POST', '/api/courses', { title: 'Weird', lang: 'xx', category: 'zz', level: 'qq' }));   // unknown choices fall back
    const weird = (await ok(t('GET', '/api/school'))).teaching.find(x => x.title === 'Weird'); assert.deepStrictEqual([weird.lang, weird.category, weird.level], ['en', 'other', 'all']);
    await ok(t('DELETE', '/api/courses/' + weird.id));

    // --- lessons: text, video, voice, photo; uploads are claimed once and only by their owner ---
    await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Empty' }), 400);
    await ok(t('POST', `/api/courses/${c.id}/lessons`, { text: 'no title' }), 400);
    const stolen = await photo(l1);
    await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Steal', photo: stolen }), 400);
    c = await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Greetings', text: 'Selam means hello and peace.' }));
    const vf = await video(t), af = await audio(t), pf = await photo(t);
    c = await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Numbers', text: 'Count to ten', video: vf, audio: af, audioDur: 12, photo: pf }));
    assert.strictEqual(c.lessonList.length, 2); const L = c.lessonList[1]; assert.ok(L.video && L.photo && L.audio.dur === 12);
    await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Reuse', video: vf }), 400);   // already used
    c = await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'Food words', text: 'Injera, shiro' }));
    const ids = c.lessonList.map(x => x.id);
    c = await ok(t('POST', `/api/courses/${c.id}/lessons-order`, { ids: [ids[2], ids[0], ids[1]] }));
    assert.strictEqual(c.lessonList[0].title, 'Food words');
    await ok(t('POST', `/api/courses/${c.id}/lessons-order`, { ids: [ids[0]] }), 400);
    c = await ok(t('PUT', `/api/courses/${c.id}/lessons/${ids[2]}`, { title: 'Food and drink' })); assert.ok(c.lessonList.some(x => x.title === 'Food and drink'));
    await ok(l1('PUT', `/api/courses/${c.id}`, { title: 'Hacked' }), 404);                  // only the teacher edits
    await ok(l1('POST', `/api/courses/${c.id}/lessons`, { title: 'x', text: 'y' }), 404);

    // --- publish: now everyone signed in can find it ---
    c = await ok(t('PUT', '/api/courses/' + c.id, { status: 'published' })); assert.strictEqual(c.status, 'published');
    let home = await ok(l1('GET', '/api/school')); assert.strictEqual(home.browse.length, 1); assert.strictEqual(home.browse[0].teacher.name, 'Teacher Tesfay');
    assert.strictEqual((await ok(l1('GET', '/api/school?lang=ar'))).browse.length, 0);
    assert.strictEqual((await ok(l1('GET', '/api/school?lang=ti&cat=language'))).browse.length, 1);
    assert.strictEqual((await ok(l1('GET', '/api/school?q=tesfay'))).browse.length, 1, 'search by teacher name');
    assert.strictEqual((await ok(l1('GET', '/api/school?q=zzzz'))).browse.length, 0);
    await ok(client(port)('GET', '/api/school'), 401);

    // --- files: course media is open to people who can see the course, and nobody else ---
    const dl = async (cl, url) => (await cl('GET', url)).status;
    assert.strictEqual(await dl(l1, c.cover), 200); assert.strictEqual(await dl(l1, L.video), 200); assert.strictEqual(await dl(l1, L.audio.url), 200); assert.strictEqual(await dl(l1, L.photo), 200);

    // --- enrol, progress, finish ---
    await ok(t('POST', `/api/courses/${c.id}/enroll`), 400);                                // the teacher cannot enrol
    let m = await ok(l1('POST', `/api/courses/${c.id}/enroll`)); assert.strictEqual(m.enrolled, true); assert.strictEqual(m.progress.percent, 0);
    await ok(l1('POST', `/api/courses/${c.id}/enroll`)); assert.strictEqual(db.enrollments.filter(e => e.userId === L1.id).length, 1, 'enrolling twice is harmless');
    await ok(o('POST', `/api/courses/${c.id}/lessons/${ids[0]}/done`, { done: true }), 404);   // not enrolled
    m = await ok(l1('POST', `/api/courses/${c.id}/lessons/${ids[0]}/done`, { done: true })); assert.strictEqual(m.progress.done.length, 1); assert.strictEqual(m.completed, false);
    m = await ok(l1('POST', `/api/courses/${c.id}/lessons/${ids[0]}/done`, { done: true })); assert.strictEqual(m.progress.done.length, 1, 'ticking twice counts once');
    assert.strictEqual((await ok(l1('GET', '/api/school'))).learning.length, 1);
    await ok(l1('POST', `/api/courses/${c.id}/rate`, { stars: 6 }), 400);
    await ok(l2('POST', `/api/courses/${c.id}/rate`, { stars: 5 }), 400);                  // not enrolled / nothing finished
    m = await ok(l1('POST', `/api/courses/${c.id}/rate`, { stars: 4, review: 'Clear and kind' })); assert.strictEqual(m.rating.count, 1); assert.strictEqual(m.rating.avg, 4);
    await ok(l1('POST', `/api/courses/${c.id}/rate`, { stars: 5, review: 'Even better now' })); m = await ok(l1('GET', '/api/courses/' + c.id)); assert.strictEqual(m.rating.count, 1, 'one rating per person'); assert.strictEqual(m.rating.avg, 5);
    for (const id of ids) m = await ok(l1('POST', `/api/courses/${c.id}/lessons/${id}/done`, { done: true }));
    assert.strictEqual(m.completed, true); assert.ok(m.me.completedAt); assert.strictEqual(m.progress.percent, 100);
    assert.ok(db.notifications.some(n => n.userId === T.id && /finished your course/.test(n.text)), 'teacher is told');
    assert.ok(db.notifications.some(n => n.userId === T.id && /joined your course/.test(n.text)));
    m = await ok(l1('POST', `/api/courses/${c.id}/lessons/${ids[1]}/done`, { done: false })); assert.strictEqual(m.completed, false, 'un-ticking a lesson reopens the course');

    // --- questions under a lesson: only people in the course, plus the teacher ---
    let talk = await ok(o('GET', `/api/courses/${c.id}/lessons/${ids[0]}/talk`)); assert.strictEqual(talk.open, false);
    await ok(o('POST', `/api/courses/${c.id}/lessons/${ids[0]}/talk`, { text: 'spam' }), 403);
    await ok(l1('POST', `/api/courses/${c.id}/lessons/${ids[0]}/talk`, { text: '   ' }), 400);
    await ok(l1('POST', `/api/courses/${c.id}/lessons/${ids[0]}/talk`, { text: 'How do I say good night?' }));
    await ok(t('POST', `/api/courses/${c.id}/lessons/${ids[0]}/talk`, { text: 'Say “Dehan hdir”.' }));
    talk = await ok(l1('GET', `/api/courses/${c.id}/lessons/${ids[0]}/talk`)); assert.strictEqual(talk.items.length, 2); assert.strictEqual(talk.items[1].teacher, true);
    assert.ok(db.notifications.some(n => n.userId === T.id && /asked about/.test(n.text))); assert.ok(db.notifications.some(n => n.userId === L1.id && /answered/.test(n.text)));
    await ok(l2('DELETE', `/api/courses/${c.id}/lessons/${ids[0]}/talk/${talk.items[0].id}`), 404);
    await ok(t('DELETE', `/api/courses/${c.id}/lessons/${ids[0]}/talk/${talk.items[0].id}`));      // the teacher can remove a message
    await ok(l1('DELETE', `/api/courses/${c.id}/lessons/${ids[0]}/talk/${talk.items[0].id}`), 404);

    // --- blocking hides a teacher's course from the blocked person ---
    await ok(l2('POST', '/api/block/' + T.id, {}));
    await ok(l2('GET', '/api/courses/' + c.id), 404);
    assert.strictEqual((await ok(l2('GET', '/api/school'))).browse.length, 0);
    assert.strictEqual(await dl(l2, c.cover), 404, 'files follow the same rule');
    await ok(l2('DELETE', '/api/block/' + T.id));

    // --- moderation: a moderator can unpublish; the teacher cannot simply republish ---
    await ok(o('POST', `/api/admin/courses/${c.id}/unpublish`, { reason: 'x' }), 403);
    m = await ok(adm('POST', `/api/admin/courses/${c.id}/unpublish`, { reason: 'Copied from a book' })); assert.strictEqual(m.status, 'draft');
    await ok(l1('GET', '/api/courses/' + c.id), 404); assert.strictEqual(await dl(l1, c.cover), 404);
    await ok(t('PUT', '/api/courses/' + c.id, { status: 'published' }), 403);
    assert.ok(db.notifications.some(n => n.userId === T.id && /Copied from a book/.test(n.text)));
    await ok(adm('GET', '/api/courses/' + c.id));                                           // moderators can still open it to review
    await ok(adm('POST', `/api/admin/courses/${c.id}/restore`)); await ok(t('PUT', '/api/courses/' + c.id, { status: 'published' }));

    // --- limits ---
    for (let i = 0; i < 40; i++) c = await ok(t('POST', `/api/courses/${c.id}/lessons`, { title: 'More ' + i, text: 'x' }).then(r => r.status === 400 ? { status: 200, data: c } : r));
    assert.strictEqual(c.lessonList.length, 40, 'at most 40 lessons');
    await ok(t('DELETE', `/api/courses/${c.id}/lessons/${ids[0]}`));
    // a published course always keeps one lesson
    const solo = await ok(t('POST', '/api/courses', { title: 'Solo course' })); await ok(t('POST', `/api/courses/${solo.id}/lessons`, { title: 'Only', text: 'one' }));
    await ok(t('PUT', '/api/courses/' + solo.id, { status: 'published' })); const only = (await ok(t('GET', '/api/courses/' + solo.id))).lessonList[0].id;
    await ok(t('DELETE', `/api/courses/${solo.id}/lessons/${only}`), 400);
    await ok(t('DELETE', '/api/courses/' + solo.id));

    // --- hardening: edits are all-or-nothing, files follow visibility, notifications cannot be farmed ---
    const gone = async f => !(await ctx.files.get(f));
    let n = await ok(t('POST', '/api/courses', { title: 'Cooking shiro' }));
    const v1 = await video(t), p1 = await photo(t), a1 = await audio(t);
    n = await ok(t('POST', `/api/courses/${n.id}/lessons`, { title: 'Spices', video: v1, photo: p1, audio: a1, audioDur: 5 }));
    const nl = n.lessonList[0], f = u => u.split('/').pop();
    const [vF, pF, aF] = [f(nl.video), f(nl.photo), f(nl.audio.url)];
    // a rejected edit changes nothing and deletes nothing
    await ok(t('PUT', `/api/courses/${n.id}/lessons/${nl.id}`, { video: null, photo: null, audio: null, text: '' }), 400);
    assert.ok(!(await gone(vF)) && !(await gone(pF)) && !(await gone(aF)), 'files survive a rejected edit');
    n = await ok(t('GET', '/api/courses/' + n.id)); assert.ok(n.lessonList[0].video && n.lessonList[0].photo && n.lessonList[0].audio);
    const v2 = await video(t); const badPhoto = await photo(l1);
    await ok(t('PUT', `/api/courses/${n.id}/lessons/${nl.id}`, { video: v2, photo: badPhoto }), 400);   // second field fails
    assert.ok(!(await gone(vF)), 'old video kept when a later field is rejected'); assert.ok(await gone(v2), 'the new upload claimed for the failed request is released');
    // a good edit swaps the media and deletes the old files
    const v3 = await video(t);
    n = await ok(t('PUT', `/api/courses/${n.id}/lessons/${nl.id}`, { video: v3, audio: null })); assert.ok(await gone(vF) && await gone(aF), 'replaced files are removed'); assert.ok(!n.lessonList[0].audio && n.lessonList[0].video.endsWith(v3));
    // publishing with a bad cover or no lessons changes nothing
    const emptyC = await ok(t('POST', '/api/courses', { title: 'Empty course' })); const cv = await photo(t);
    await ok(t('PUT', '/api/courses/' + emptyC.id, { cover: cv, status: 'published' }), 400);
    assert.ok(!(await ok(t('GET', '/api/courses/' + emptyC.id))).cover, 'a rejected publish does not keep the new cover');
    await ok(t('DELETE', '/api/courses/' + emptyC.id));
    // course files for a draft, a blocked person and a moderator take-down: nobody but the allowed can fetch video, audio or photo
    const au = await audio(t); n = await ok(t('POST', `/api/courses/${n.id}/lessons`, { title: 'Sound', audio: au, audioDur: 3 }));
    const media = [n.lessonList[0].video, n.lessonList[0].photo, n.lessonList[1].audio.url];
    n = await ok(t('PUT', '/api/courses/' + n.id, { status: 'published' }));
    for (const u of media) assert.strictEqual(await dl(l2, u), 200, 'published: ' + u);
    await ok(l2('POST', '/api/block/' + T.id, {})); for (const u of media) assert.strictEqual(await dl(l2, u), 404, 'blocked: ' + u); await ok(l2('POST', `/api/courses/${n.id}/enroll`), 404); await ok(l2('DELETE', '/api/block/' + T.id));
    await ok(t('PUT', '/api/courses/' + n.id, { status: 'draft' })); for (const u of media) assert.strictEqual(await dl(l2, u), 404, 'draft: ' + u); assert.strictEqual(await dl(t, media[0]), 200, 'the teacher still sees their own files');
    await ok(t('PUT', '/api/courses/' + n.id, { status: 'published' }));
    db.users.find(u => u.id === T.id).suspended = true; await ok(l2('GET', '/api/courses/' + n.id), 404); for (const u of media) assert.strictEqual(await dl(l2, u), 404, 'suspended teacher: ' + u); db.users.find(u => u.id === T.id).suspended = false;
    // notifications: finishing again or rejoining does not ping the teacher again
    const count = re => db.notifications.filter(x => x.userId === T.id && re.test(x.text)).length;
    await ok(l2('POST', `/api/courses/${n.id}/enroll`)); const before = count(/joined your course “Cooking shiro”/);
    for (let i = 0; i < 3; i++) { await ok(l2('DELETE', `/api/courses/${n.id}/enroll`)); await ok(l2('POST', `/api/courses/${n.id}/enroll`)); }
    assert.strictEqual(count(/joined your course “Cooking shiro”/), before, 'leave and rejoin does not ping again');
    const lid = n.lessonList.map(x => x.id);
    for (let i = 0; i < 3; i++) { for (const id of lid) await ok(l2('POST', `/api/courses/${n.id}/lessons/${id}/done`, { done: true })); await ok(l2('POST', `/api/courses/${n.id}/lessons/${lid[0]}/done`, { done: false })); }
    for (const id of lid) await ok(l2('POST', `/api/courses/${n.id}/lessons/${id}/done`, { done: true }));
    assert.strictEqual(count(/finished your course “Cooking shiro”/), 1, 'the teacher hears about a finish once');
    // a blocked learner is not told about new lessons or answers
    await ok(t('POST', '/api/block/' + L2.id, {})); const told = () => db.notifications.filter(x => x.userId === L2.id && /Cooking shiro/.test(x.text)).length, t0 = told();
    n.notifiedAt = 0; db.courses.find(x => x.id === n.id).notifiedAt = 0;
    await ok(t('POST', `/api/courses/${n.id}/lessons`, { title: 'Late lesson', text: 'x' })); assert.strictEqual(told(), t0, 'no new-lesson message across a block'); await ok(t('DELETE', '/api/block/' + L2.id));
    // adding a lesson after finishing reopens the course; deleting a ticked lesson does not let you rate with nothing done
    m = await ok(l2('GET', '/api/courses/' + n.id)); assert.strictEqual(m.completed, false); assert.ok(m.progress.percent < 100);
    for (const id of m.lessonList.map(x => x.id)) await ok(l2('POST', `/api/courses/${n.id}/lessons/${id}/done`, { done: false }));
    await ok(l2('POST', `/api/courses/${n.id}/lessons/${lid[0]}/done`, { done: true })); await ok(t('DELETE', `/api/courses/${n.id}/lessons/${lid[0]}`));
    await ok(l2('POST', `/api/courses/${n.id}/rate`, { stars: 5 }), 400);
    // reviews can be removed by their author, the teacher or a moderator
    await ok(l1('POST', `/api/courses/${n.id}/enroll`)); await ok(l1('POST', `/api/courses/${n.id}/lessons/${(await ok(l1('GET', '/api/courses/' + n.id))).lessonList[0].id}/done`, { done: true }));
    m = await ok(l1('POST', `/api/courses/${n.id}/rate`, { stars: 3, review: 'Fine' })); const rid = m.reviews[0].id;
    await ok(l2('DELETE', `/api/courses/${n.id}/reviews/${rid}`), 404); await ok(t('DELETE', `/api/courses/${n.id}/reviews/${rid}`)); assert.strictEqual((await ok(l1('GET', '/api/courses/' + n.id))).rating.count, 0);
    // the 15-course cap
    const have = db.courses.filter(x => x.authorId === T.id).length;
    db.courses.push(...Array.from({ length: 15 - have }, (_, i) => ({ id: 'fill' + i, authorId: T.id, title: 'Filler ' + i, summary: '', lang: 'en', category: 'other', level: 'all', cover: null, status: 'draft', lessons: [], createdAt: 1, updatedAt: 1 })));
    await ok(t('POST', '/api/courses', { title: 'One too many' }), 400); db.courses = db.courses.filter(x => !x.id.startsWith('fill'));

    // --- leaving the course removes your questions and rating ---
    await ok(l1('DELETE', `/api/courses/${c.id}/enroll`)); assert.ok(!db.lessonTalk.some(x => x.authorId === L1.id)); assert.ok(!db.courseRatings.some(x => x.userId === L1.id));

    // --- deleting a course or an account removes the files and every trace ---
    const files = [c.cover, ...c.lessonList.flatMap(x => [x.video, x.photo, x.audio && x.audio.url].filter(Boolean))].map(u => u.split('/').pop());
    await ok(l2('POST', `/api/courses/${c.id}/enroll`)); await ok(l2('POST', `/api/courses/${c.id}/lessons/${c.lessonList[0].id}/done`, { done: true }));
    await ok(t('DELETE', '/api/account', { password: 'password1' }).then(r => r.status === 400 ? t('DELETE', '/api/account', {}) : r));
    assert.ok(!db.courses.some(x => x.authorId === T.id)); assert.ok(!db.enrollments.some(e => e.courseId === c.id)); assert.ok(!db.lessonTalk.some(x => x.courseId === c.id));
    for (const f of files) assert.ok(!(await ctx.files.get(f)), 'file removed: ' + f);
    console.log = log; console.log('✅ v18 school tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
