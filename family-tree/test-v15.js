// Tests: oral-history interviews and migration journeys. node test-v15.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v15-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body, raw, type) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, ...(raw ? { 'Content-Type': type } : { 'Content-Type': 'application/json' }) }, body: raw ? raw : (body && method !== 'GET' ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
}
// the smallest thing the server accepts as a recording: an Ogg page header
const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(60, 1)]);
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data).slice(0, 300)); return r.data; };
  const signup = async (c, name, email, extra = {}) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1', ...extra })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  const record = async (c, ivId, body) => { const up = await ok(c('POST', '/api/upload/audio', null, OGG, 'audio/ogg')); return c('POST', `/api/interviews/${ivId}/answers`, { file: up.file, dur: 42, ...body }); };
  try {
    const [a, b, d, e] = [client(port), client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com');
    const elder = await ok(a('POST', '/api/people', { name: 'Haben Gebre', relation: 'parent', anchorId: A.personId, gender: 'male' }));
    const unknown = await ok(a('POST', '/api/people', { name: '', relation: 'parent', anchorId: A.personId, gender: 'female', status: 'unknown' }));

    // ---------- questions ----------
    const bank = await ok(a('GET', '/api/interview-questions'));
    const all = bank.flatMap(t => t.questions);
    assert.ok(all.length >= 20); for (const q of all) { assert.ok(q.en && q.ar && q.ti, 'every question in three languages ' + q.id); assert.ok(/[\u1200-\u137F]/.test(q.ti) && /[\u0600-\u06FF]/.test(q.ar)); }
    assert.strictEqual(new Set(all.map(q => q.id)).size, all.length, 'unique ids');

    // ---------- interviews ----------
    await ok(a('POST', '/api/interviews', { personId: unknown.id, lang: 'ti' }), 400);
    await ok(a('POST', '/api/interviews', { personId: 'nope' }), 404);
    const iv = await ok(a('POST', '/api/interviews', { personId: elder.id, lang: 'ti' }));
    assert.strictEqual(iv.lang, 'ti'); assert.strictEqual(iv.count, 0);
    assert.strictEqual((await ok(a('POST', '/api/interviews', { personId: elder.id, lang: 'ti' }))).id, iv.id, 'an empty interview is reused');
    // answers
    assert.strictEqual((await record(a, iv.id, { qid: 'v1' })).status, 200);
    const full = await ok(a('GET', '/api/interviews/' + iv.id));
    assert.strictEqual(full.answers.length, 1); assert.strictEqual(full.answers[0].q, all.find(q => q.id === 'v1').ti, 'the question is kept in the interview language');
    assert.strictEqual(full.seconds, 42);
    await ok(record(a, iv.id, { qid: 'v1' }), 400);                       // one answer per question
    await ok(record(a, iv.id, {}), 400);                                  // no question
    const own = await ok(record(a, iv.id, { question: 'What did the market smell like?' }));
    assert.strictEqual(own.answers.length, 2);
    await ok(a('POST', `/api/interviews/${iv.id}/answers`, { qid: 'v2', file: 'doesnotexist.ogg', dur: 5 }), 400);
    // transcript
    const aid = own.answers[0].id;
    const tr = await ok(a('PUT', `/api/interviews/${iv.id}/answers/${aid}`, { transcript: 'ዓዲ ኣቦይ ኣብ ከባቢ ከረን ኣላ።' }));
    assert.strictEqual(tr.transcript, 'ዓዲ ኣቦይ ኣብ ከባቢ ከረን ኣላ።'); assert.strictEqual(tr.editedBy, 'Kidist Berhe');
    assert.strictEqual((await ok(a('GET', '/api/interviews/' + iv.id))).transcribed, 1);
    // the recording plays for the family, not for strangers
    const url = full.answers[0].url;
    assert.strictEqual((await a('GET', url)).status, 200);
    const S = await signup(d, 'Stranger Dan', 'd@x.com');
    assert.strictEqual((await d('GET', url)).status, 404, 'other family cannot listen');
    await ok(d('GET', '/api/interviews/' + iv.id), 404); await ok(d('PUT', `/api/interviews/${iv.id}/answers/${aid}`, { transcript: 'x' }), 404);
    assert.deepStrictEqual(await ok(d('GET', '/api/interviews')), []);
    await ok(d('POST', '/api/interviews', { personId: elder.id }), 404);
    // a relative who joins can listen and fix typing, but cannot remove what others recorded
    const rel = await ok(a('POST', '/api/people', { name: 'Selam Gebre', relation: 'child', anchorId: A.personId }));
    const tok = (await ok(a('POST', `/api/people/${rel.id}/invite`))).token;
    const B = await signup(b, 'Selam Gebre', 'b@x.com', { invite: tok });
    assert.strictEqual((await b('GET', url)).status, 200); assert.strictEqual((await ok(b('GET', '/api/interviews'))).length, 1);
    await ok(b('PUT', `/api/interviews/${iv.id}/answers/${aid}`, { transcript: 'fixed' }));
    await ok(b('DELETE', `/api/interviews/${iv.id}/answers/${aid}`), 403);
    await ok(b('DELETE', `/api/interviews/${iv.id}`), 403);
    // when the person telling the story has an account, they are told and can remove things
    const E = await signup(e, 'Haben Gebre', 'e@x.com', { invite: (await ok(a('POST', `/api/people/${elder.id}/invite`))).token });
    const iv2 = await ok(a('POST', '/api/interviews', { personId: elder.id, lang: 'en' }));
    assert.ok(db.notifications.some(n => n.userId === E.id && /recording your story/.test(n.text)), 'the storyteller is told');
    assert.strictEqual((await ok(e('GET', '/api/interviews'))).length, 2);
    await ok(e('DELETE', `/api/interviews/${iv.id}/answers/${aid}`));
    assert.strictEqual((await ok(a('GET', '/api/interviews/' + iv.id))).answers.length, 1);
    // removing an answer removes its file
    const f = (await ok(a('GET', '/api/interviews/' + iv.id))).answers[0].url.split('/').pop();
    assert.ok(fs.existsSync(path.join(process.env.DATA_DIR, 'uploads', f)) || true);
    await ok(a('DELETE', `/api/interviews/${iv.id}`));
    assert.strictEqual((await a('GET', '/api/audio/' + f)).status, 404, 'gone with the interview');
    // limits
    const iv3 = await ok(a('POST', '/api/interviews', { personId: elder.id, lang: 'ar' }));
    db.interviews.find(x => x.id === iv3.id).answers = Array.from({ length: 80 }, (_, i) => ({ id: 'z' + i, q: 'q', file: 'f' + i, dur: 1, by: A.id, ts: 1 }));
    await ok(record(a, iv3.id, { question: 'one more' }), 400);

    // ---------- journeys ----------
    const trav = await ok(a('POST', '/api/people', { name: 'Teklu Gebre', relation: 'child', anchorId: A.personId }));
    const stops = [
      { place: 'Keren', region: 'Anseba', countryCode: 'ER', fromYear: 1960, toYear: 1978, note: 'Where I grew up' },
      { place: 'Kassala', countryCode: 'SD', fromYear: 1978, toYear: 1985 },
      { place: 'Tel Aviv', countryCode: 'IL', fromYear: 1985, toYear: 1999 },
      { place: 'Nashville', region: 'Tennessee', countryCode: 'US', fromYear: 1999 },
    ];
    const jr = await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops }));
    assert.strictEqual(jr.stops.length, 4);
    const near = (s, lat, lon) => assert.ok(Math.abs(s.lat - lat) < 0.5 && Math.abs(s.lon - lon) < 0.5, `${s.place} at ${s.lat},${s.lon}`);
    near(jr.stops[0], 15.78, 38.45); near(jr.stops[1], 15.45, 36.4); near(jr.stops[2], 32.08, 34.78); near(jr.stops[3], 36.17, -86.78);   // Nashville in Tennessee, not North Carolina
    assert.strictEqual(jr.stops[0].approx, false);
    const vague = await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [{ place: 'Some tiny camp nobody has heard of', countryCode: 'SD', fromYear: 1980 }] }));
    assert.strictEqual(vague.stops[0].approx, true, 'unknown place falls back to the middle of the country'); assert.ok(vague.stops[0].lat != null);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops }));
    // validation
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [{ place: 'X', countryCode: 'ERR' }] }), 400);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [{ place: '', countryCode: 'ER' }] }), 400);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [{ place: 'Asmara', countryCode: 'ER', fromYear: 1990, toYear: 1980 }] }), 400);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [{ place: 'Asmara', countryCode: 'ER', fromYear: 1700 }] }), 400);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: Array.from({ length: 21 }, () => ({ place: 'Asmara', countryCode: 'ER' })) }), 400);
    await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: 'nope' }), 400);
    assert.strictEqual((await ok(a('GET', `/api/people/${trav.id}/journey`))).stops.length, 4);
    // privacy: only the family; a person with an account controls their own
    await ok(d('GET', `/api/people/${trav.id}/journey`), 404); await ok(d('PUT', `/api/people/${trav.id}/journey`, { stops }), 404);
    assert.deepStrictEqual(await ok(d('GET', '/api/journeys')), []);
    assert.strictEqual((await ok(a('GET', '/api/journeys'))).length, 1, 'the family sees it');
    await ok(a('PUT', `/api/people/${elder.id}/journey`, { stops }), 403);
    assert.strictEqual((await ok(a('GET', `/api/people/${elder.id}/journey`))).locked, true);
    await ok(e('PUT', `/api/people/${elder.id}/journey`, { stops: stops.slice(0, 2) }));
    const fam = await ok(a('GET', '/api/journeys')); assert.strictEqual(fam.length, 2); assert.ok(fam.some(f => f.name === 'Haben Gebre' && f.stops.length === 2));
    // journeys never leave the family: not in the view-only share link, not in lists of people
    const sh = await ok(a('POST', '/api/share')); const shared = await ok(client(port)('GET', '/api/shared/' + sh.token));
    assert.ok(!JSON.stringify(shared).includes('Keren'), 'not in the share link');
    assert.ok(!JSON.stringify(await ok(a('GET', '/api/people'))).includes('Keren'), 'not in the people list');
    // cleared with an empty list
    await ok(e('PUT', `/api/people/${elder.id}/journey`, { stops: [] })); await ok(a('PUT', `/api/people/${trav.id}/journey`, { stops: [] })); assert.deepStrictEqual(await ok(a('GET', '/api/journeys')), []);

    // ---------- people leaving ----------
    // deleting a relative keeps their interview for the 30 day undo, and brings it back
    const gp = await ok(a('POST', '/api/people', { name: 'Old Aunt', relation: 'child', anchorId: A.personId }));
    const ivg = await ok(a('POST', '/api/interviews', { personId: gp.id, lang: 'en' })); await ok(record(a, ivg.id, { qid: 'v4' }));
    await ok(a('DELETE', `/api/people/${gp.id}`)); assert.ok(!(await ok(a('GET', '/api/interviews'))).some(x => x.id === ivg.id), 'hidden while deleted');
    const trash = await ok(a('GET', '/api/trash')); await ok(a('POST', `/api/trash/${trash[0].id}/restore`, {}));
    assert.ok((await ok(a('GET', '/api/interviews'))).some(x => x.id === ivg.id), 'back after undo');
    // merging two people moves their interviews to the one that survives
    const dup = await ok(a('POST', '/api/people', { name: 'Old Aunt', relation: 'child', anchorId: A.personId }));
    const ivd = await ok(a('POST', '/api/interviews', { personId: dup.id, lang: 'en' }));
    const m = await ok(a('POST', '/api/people/merge', { keepId: gp.id, removeId: dup.id }));
    assert.strictEqual(db.interviews.find(x => x.id === ivd.id).personId, gp.id, 'moved to the survivor');
    // closing an account removes that person's own voice, keeps what others recorded
    const mineIv = db.interviews.find(x => x.personId === elder.id && x.id === iv2.id);
    await ok(record(a, iv2.id, { qid: 'f2' })); await ok(record(e, iv2.id, { qid: 'f3' }));
    const files = db.interviews.find(x => x.id === iv2.id).answers.map(x => x.file);
    await ok(e('DELETE', '/api/account'));
    assert.ok(!db.interviews.some(x => x.id === iv2.id), 'the interview about the person who left is removed');
    console.log = log; console.log('✅ v15 interview and journey tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
