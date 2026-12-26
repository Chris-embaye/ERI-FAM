'use strict';
// Memory keeping: guided oral-history interviews (voice recordings + hand-edited transcripts) and migration journeys on a map.
// Everything here is visible only to people in the same family tree.
const fs = require('fs'), path = require('path'), zlib = require('zlib');

module.exports = function (ctx) {
  const { db, route, send, clean, uid, save, notify, findPerson, treePeople } = ctx;
  if (!db.interviews) db.interviews = [];

  // ======================================================================
  // Question bank (written in English, Arabic and Tigrinya; a native speaker should review the wording)
  // The Tigrinya and Arabic use the respectful plural so the question can be read aloud to an elder of either gender.
  // ======================================================================
  const THEMES = [
    { id: 'village', title: 'Childhood and village', q: [
      ['v1', 'Tell me about the village or town where you were born. What was it like?', 'حدّثونا عن القرية أو المدينة التي وُلدتم فيها. كيف كانت؟', 'ብዛዕባ እታ ዝተወለድኩምላ ዓዲ ወይ ከተማ ንገሩኒ። ከመይ ነይራ?'],
      ['v2', 'Tell me about your father’s village.', 'حدّثونا عن قرية والدكم.', 'ብዛዕባ ዓዲ ኣቦኹም ንገሩኒ።'],
      ['v3', 'Tell me about your mother’s family and where they came from.', 'حدّثونا عن عائلة والدتكم ومن أين جاءت.', 'ብዛዕባ ስድራቤት ኣዴኹምን ካበይ ከም ዝመጹን ንገሩኒ።'],
      ['v4', 'What is your earliest memory?', 'ما أقدم ذكرى تتذكرونها؟', 'እቲ ዝዝክርዎ ቀዳማይ ነገር እንታይ እዩ?'],
      ['v5', 'What games did you play as a child, and with whom?', 'ما الألعاب التي كنتم تلعبونها في طفولتكم، ومع من؟', 'ቆልዑ ክትኮኑ እንታይ ጸወታታት ትጻወቱ ነይርኩም፣ ምስ መን?'],
      ['v6', 'What did your family home look like? Who lived there?', 'كيف كان بيتكم؟ ومن كان يسكن فيه؟', 'እቲ ገዛኹም ከመይ ይመስል ነይሩ? መን መን ይነብር ነይሩ?'],
    ] },
    { id: 'family', title: 'Family', q: [
      ['f1', 'How did you meet your husband or wife?', 'كيف التقيتم بزوجكم أو زوجتكم؟', 'ምስ መጻምድትኹም ከመይ ተራኸብኩም?'],
      ['f2', 'Tell me about your children.', 'حدّثونا عن أولادكم.', 'ብዛዕባ ደቅኹም ንገሩኒ።'],
      ['f3', 'What was your father like? What do you remember about him?', 'كيف كان والدكم؟ ما الذي تتذكرونه عنه؟', 'ኣቦኹም ከመይ ዝበለ ሰብ ነይሩ? እንታይ ትዝክሩ?'],
      ['f4', 'What was your mother like? What do you remember about her?', 'كيف كانت والدتكم؟ ما الذي تتذكرونه عنها؟', 'ኣዴኹም ከመይ ዝበለት ሰበይቲ ነይራ? እንታይ ትዝክሩ?'],
    ] },
    { id: 'journey', title: 'The journey', q: [
      ['j1', 'Why did you leave your village or home?', 'لماذا غادرتم القرية أو البيت؟', 'ካብ ዓዲ ወይ ገዛ ክትወጹ ዝገበረኩም ምክንያት እንታይ ነይሩ?'],
      ['j2', 'Tell me about your journey. Where did you start, and where did you arrive?', 'حدّثونا عن رحلتكم. من أين بدأتم وإلى أين وصلتم؟', 'ብዛዕባ ጉዕዞኹም ንገሩኒ። ካበይ ተበጊስኩም፣ ኣበይ በጺሕኩም?'],
      ['j3', 'Did anyone help you on the way? Tell me about them.', 'هل ساعدكم أحد في الطريق؟ احكوا لنا عنه.', 'ኣብ ጉዕዞኹም ዝሓገዘኩም ሰብ ነይሩ ዶ? ብዛዕባኡ ንገሩኒ።'],
      ['j4', 'How did you feel when you arrived in the new country?', 'كيف كان شعوركم عندما وصلتم إلى البلد الجديد؟', 'ናብታ ሓዳስ ሃገር ምስ በጻሕኩም ከመይ ተሰሚዑኩም?'],
    ] },
    { id: 'life', title: 'Life and work', q: [
      ['l1', 'What work did you do?', 'ما العمل الذي كنتم تعملونه؟', 'እንታይ ዕዮ ትሰርሑ ነይርኩም?'],
      ['l2', 'What is the happiest moment of your life?', 'ما أسعد لحظة في حياتكم؟', 'ኣብ ህይወትኩም ዝዓበየ ሓጎስ እንታይ እዩ?'],
      ['l3', 'What was the hardest time you went through, and how did you get past it?', 'ما أصعب وقت مررتم به، وكيف تجاوزتموه؟', 'ኣብ ህይወትኩም ዝዓበየ ጸገም እንታይ ነይሩ? ብኸመይ ሓሊፍኩምዎ?'],
    ] },
    { id: 'traditions', title: 'Traditions and food', q: [
      ['t1', 'What festivals and traditions were kept in your village, and how were they celebrated?', 'ما الأعياد والتقاليد التي كانت في قريتكم، وكيف كنتم تحتفلون بها؟', 'ኣብ ዓድና እንታይ በዓላት ነይሮም፣ ብኸመይ ይኽበሩ ነይሮም?'],
      ['t2', 'What is your favourite food, and how is it made?', 'ما طبقكم المفضّل؟ وكيف يُحضَّر؟', 'እቲ ዝፈትዉዎ ምግቢ እንታይ እዩ? ከመይ ይስራሕ?'],
      ['t3', 'Is there a song or a proverb you remember? Tell it to us.', 'هل تتذكرون أغنية أو مثلًا شعبيًا؟ احكوه لنا.', 'ዝዝክርዎ ደርፊ ወይ ምስላ ኣሎኩም ዶ? ንገሩና።'],
    ] },
    { id: 'wisdom', title: 'Advice and wishes', q: [
      ['w1', 'What advice would you give your children and grandchildren?', 'ما النصيحة التي تقدّمونها لأولادكم وأحفادكم؟', 'ንደቅኹምን ንደቂ ደቅኹምን እንታይ ምኽሪ ትህቡ?'],
      ['w2', 'What do you wish for our family?', 'ماذا تتمنون لعائلتنا؟', 'ንስድራቤትና እንታይ ትምነዩ?'],
    ] },
  ];
  const BANK = THEMES.map(t => ({ id: t.id, title: t.title, questions: t.q.map(([id, en, ar, ti]) => ({ id, en, ar, ti })) }));
  const QUESTION = new Map(); for (const t of BANK) for (const q of t.questions) QUESTION.set(q.id, q);
  ctx.interviewQuestions = BANK;
  route('GET', '/api/interview-questions', async (req, res) => send(res, 200, BANK));

  // ======================================================================
  // Interviews
  // ======================================================================
  const MAX_ANSWERS = 80, MAX_PER_TREE = 40, MAX_TRANSCRIPT = 8000, DAY = 864e5;
  const LANGS = ['en', 'ar', 'ti'];
  const inTree = (user, iv) => iv && iv.treeId === user.treeId;
  const nameOf = id => { const u = ctx.userById(id); return u ? u.name : 'Former member'; };
  const fmtAnswer = (a, iv) => ({ id: a.id, qid: a.qid || null, q: a.q, url: '/api/audio/' + a.file, dur: a.dur, transcript: a.transcript || '', by: { id: a.by, name: nameOf(a.by) }, ts: a.ts,
    editedBy: a.editedBy ? nameOf(a.editedBy) : null });
  const fmtInterview = (iv, user, full) => {
    const p = db.people.find(x => x.id === iv.personId);
    const out = { id: iv.id, person: p ? { id: p.id, name: p.name, photo: ctx.publicPerson(p).photo, birthYear: p.birthYear || null, deathYear: p.deathYear || null, claimed: !!p.claimedBy, mine: p.claimedBy === user.id } : null,
      lang: iv.lang, ts: iv.ts, by: { id: iv.by, name: nameOf(iv.by) }, mine: iv.by === user.id, count: iv.answers.length, seconds: iv.answers.reduce((n, a) => n + (a.dur || 0), 0),
      transcribed: iv.answers.filter(a => (a.transcript || '').trim()).length };
    if (full) out.answers = iv.answers.map(a => fmtAnswer(a, iv));
    return out;
  };
  const visible = (user, iv) => inTree(user, iv) && db.people.some(p => p.id === iv.personId && p.treeId === user.treeId);

  route('GET', '/api/interviews', async (req, res, { user }) => {
    send(res, 200, db.interviews.filter(iv => visible(user, iv)).sort((a, b) => b.ts - a.ts).map(iv => fmtInterview(iv, user, false)));
  });
  route('GET', '/api/interviews/:id', async (req, res, { user, params }) => {
    const iv = db.interviews.find(x => x.id === params.id);
    if (!iv || !visible(user, iv)) return send(res, 404, { error: 'Interview not found.' });
    send(res, 200, fmtInterview(iv, user, true));
  });
  route('POST', '/api/interviews', async (req, res, { user, body }) => {
    const p = findPerson(user, String(body.personId || ''));
    if (!p) return send(res, 404, { error: 'Person not found.' });
    if (p.status === 'unknown') return send(res, 400, { error: 'You can only interview someone whose name you know.' });
    if (db.interviews.filter(i => i.treeId === user.treeId).length >= MAX_PER_TREE) return send(res, 400, { error: 'Your family already has 40 interviews. Delete one first.' });
    const lang = LANGS.includes(body.lang) ? body.lang : 'en';
    // reopen the one already started by this person for the same relative rather than making many
    let iv = db.interviews.find(i => i.treeId === user.treeId && i.personId === p.id && i.by === user.id && i.lang === lang && i.answers.length === 0);
    if (!iv) { iv = { id: uid(), treeId: user.treeId, personId: p.id, by: user.id, lang, ts: Date.now(), answers: [] }; db.interviews.push(iv); }
    if (p.claimedBy && p.claimedBy !== user.id && !iv.told) { iv.told = true; notify(p.claimedBy, 'story', `${user.name} is recording your story. You can see it and remove anything you don't want to keep.`, '/'); }
    save(); send(res, 200, fmtInterview(iv, user, true));
  });
  route('POST', '/api/interviews/:id/answers', async (req, res, { user, body, params }) => {
    const iv = db.interviews.find(x => x.id === params.id);
    if (!iv || !visible(user, iv)) return send(res, 404, { error: 'Interview not found.' });
    if (iv.answers.length >= MAX_ANSWERS) return send(res, 400, { error: 'This interview is full. Start another one.' });
    const day = user.recTimes = (user.recTimes || []).filter(t => Date.now() - t < DAY);
    if (day.length >= 100) return send(res, 429, { error: 'That is a lot of recordings for one day. Try again tomorrow.' });
    const qid = QUESTION.has(body.qid) ? body.qid : null;
    const q = qid ? QUESTION.get(qid)[iv.lang] : clean(body.question, 300);
    if (!q) return send(res, 400, { error: 'Choose or write a question first.' });
    if (qid && iv.answers.some(a => a.qid === qid)) return send(res, 400, { error: 'This question already has an answer. Remove it first to record again.' });
    const taken = ctx.takeAudio(user, body.file, body.dur);
    if (taken.error) return send(res, 400, { error: taken.error });
    day.push(Date.now());
    iv.answers.push({ id: uid(), qid, q, file: taken.file, dur: taken.dur, transcript: '', by: user.id, ts: Date.now() });
    save(); send(res, 200, fmtInterview(iv, user, true));
  });
  route('PUT', '/api/interviews/:id/answers/:aid', async (req, res, { user, body, params }) => {
    const iv = db.interviews.find(x => x.id === params.id);
    if (!iv || !visible(user, iv)) return send(res, 404, { error: 'Interview not found.' });
    const a = iv.answers.find(x => x.id === params.aid);
    if (!a) return send(res, 404, { error: 'Answer not found.' });
    const p = db.people.find(x => x.id === iv.personId);
    if (p && p.claimedBy && p.claimedBy !== user.id && a.by !== user.id) { /* family may fix typing in stories told by someone with an account */ }
    a.transcript = clean(body.transcript, MAX_TRANSCRIPT); a.editedBy = user.id; a.editedTs = Date.now();
    save(); send(res, 200, fmtAnswer(a, iv));
  });
  const mayRemove = (user, iv, a) => {
    const p = db.people.find(x => x.id === iv.personId);
    return a.by === user.id || iv.by === user.id || (p && p.claimedBy === user.id);   // who recorded it, who started the interview, or the person telling the story
  };
  route('DELETE', '/api/interviews/:id/answers/:aid', async (req, res, { user, params }) => {
    const iv = db.interviews.find(x => x.id === params.id);
    if (!iv || !visible(user, iv)) return send(res, 404, { error: 'Interview not found.' });
    const a = iv.answers.find(x => x.id === params.aid);
    if (!a) return send(res, 404, { error: 'Answer not found.' });
    if (!mayRemove(user, iv, a)) return send(res, 403, { error: 'Only the person who recorded this, who started the interview, or who is telling the story can remove it.' });
    iv.answers = iv.answers.filter(x => x !== a); ctx.removeFile(a.file); save();
    send(res, 200, fmtInterview(iv, user, true));
  });
  const dropInterview = iv => { iv.answers.forEach(a => ctx.removeFile(a.file)); db.interviews = db.interviews.filter(x => x !== iv); };
  route('DELETE', '/api/interviews/:id', async (req, res, { user, params }) => {
    const iv = db.interviews.find(x => x.id === params.id);
    if (!iv || !visible(user, iv)) return send(res, 404, { error: 'Interview not found.' });
    const p = db.people.find(x => x.id === iv.personId);
    if (iv.by !== user.id && !(p && p.claimedBy === user.id)) return send(res, 403, { error: 'Only the person who started this interview, or who is telling the story, can delete it.' });
    dropInterview(iv); save(); send(res, 200, { ok: true });
  });

  // recordings belong to the family that made them: only people in that tree can listen
  ctx.audioAllowed = ctx.audioAllowed || [];
  ctx.audioAllowed.push((user, file) => db.interviews.some(iv => iv.treeId === user.treeId && iv.answers.some(a => a.file === file)));
  // deleting an account removes the recordings of that person's own voice; the rest stay with the family
  ctx.deleteHooks.push(gone => {
    for (const iv of db.interviews.slice()) {
      if (gone.personId && iv.personId === gone.personId) { dropInterview(iv); continue; }
      iv.answers = iv.answers.filter(a => { if (a.by !== gone.id) return true; ctx.removeFile(a.file); return false; });
    }
    // last member of a tree: the whole family's recordings go with it
    if (!db.users.some(u => u.treeId === gone.treeId && u.id !== gone.id)) for (const iv of db.interviews.slice()) if (iv.treeId === gone.treeId) dropInterview(iv);
  });
  ctx.dropInterviewsOf = personId => db.interviews.filter(i => i.personId === personId).forEach(dropInterview);

  // ======================================================================
  // Migration journeys: where each person lived or passed through, drawn on a map
  // ======================================================================
  const strip = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’'`‘.\-]/g, ' ').replace(/\s+/g, ' ').trim();
  let GEO = null;
  function geo() {
    if (GEO) return GEO;
    try { GEO = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'static-data', 'coords.json.gz'))).toString('utf8')); }
    catch (e) { console.error('coordinates missing:', e.message); GEO = { places: {}, countries: {} }; }
    return GEO;
  }
  // finds a point for a stop: the town (with its region when known), else the middle of the country (marked approximate)
  function locate(name, region, cc) {
    const g = geo(), n = strip(name), r = strip(region), c = String(cc || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return null;
    const hit = (n && r && g.places[`${n}|${c}|${r}`]) || (n && g.places[`${n}|${c}`]);
    if (hit) return { lat: hit[0], lon: hit[1], approx: false };
    const cen = g.countries[c];
    return cen ? { lat: cen[0], lon: cen[1], approx: true } : null;
  }
  ctx.locate = locate;
  const MAX_STOPS = 20, YEAR_MAX = new Date().getFullYear() + 1;
  const year = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1850 && n <= YEAR_MAX ? n : null; };
  const stopsOf = p => Array.isArray(p.journey) ? p.journey : [];
  const fmtStop = s => ({ place: s.place, region: s.region || '', countryCode: s.cc, country: s.country || '', fromYear: s.fromYear || null, toYear: s.toYear || null, note: s.note || '', lat: s.lat == null ? null : s.lat, lon: s.lon == null ? null : s.lon, approx: !!s.approx });
  route('GET', '/api/people/:id/journey', async (req, res, { user, params }) => {
    const p = findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    send(res, 200, { stops: stopsOf(p).map(fmtStop), locked: !!(p.claimedBy && p.claimedBy !== user.id) });
  });
  route('PUT', '/api/people/:id/journey', async (req, res, { user, body, params }) => {
    const p = findPerson(user, params.id); if (!p) return send(res, 404, { error: 'Not found.' });
    if (p.claimedBy && p.claimedBy !== user.id) return send(res, 403, { error: `${p.name} has an account — only they can edit their own details.` });
    const list = Array.isArray(body.stops) ? body.stops : null;
    if (!list) return send(res, 400, { error: 'Send the list of places.' });
    if (list.length > MAX_STOPS) return send(res, 400, { error: `A journey can have up to ${MAX_STOPS} places.` });
    const stops = [];
    for (const raw of list) {
      const place = clean(raw && raw.place, 80), cc = String(raw && raw.countryCode || '').toUpperCase();
      if (!place) return send(res, 400, { error: 'Every place needs a name.' });
      if (!/^[A-Z]{2}$/.test(cc)) return send(res, 400, { error: `Choose the country for ${place}.` });
      const from = year(raw.fromYear), to = year(raw.toYear);
      if (raw.fromYear && from == null || raw.toYear && to == null) return send(res, 400, { error: `Check the years for ${place}.` });
      if (from && to && to < from) return send(res, 400, { error: `The end year is before the start year for ${place}.` });
      const pt = locate(place, clean(raw.region, 80), cc);
      stops.push({ place, region: clean(raw.region, 80), cc, country: clean(raw.country, 80) || ctx.countryName(cc), fromYear: from, toYear: to, note: clean(raw.note, 300),
        lat: pt ? pt.lat : null, lon: pt ? pt.lon : null, approx: pt ? pt.approx : true });
    }
    if (stops.length) p.journey = stops; else delete p.journey;
    save(); send(res, 200, { stops: stops.map(fmtStop) });
  });
  // everyone's journeys in the family, for the family map
  route('GET', '/api/journeys', async (req, res, { user }) => {
    const out = treePeople(user.treeId).filter(p => stopsOf(p).length && p.status !== 'unknown')
      .map(p => ({ personId: p.id, name: p.name, birthYear: p.birthYear || null, deathYear: p.deathYear || null, gender: p.gender || '', photo: ctx.publicPerson(p).photo, claimed: !!p.claimedBy, stops: stopsOf(p).map(fmtStop) }));
    send(res, 200, out);
  });
};
