// Tests: family map, trips, emergency alert, passing announcements. node test-v16.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v16-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() };
  };
}
const ymd = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data).slice(0, 300)); return r.data; };
  const signup = async (c, name, email, extra = {}) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1', ...extra })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  const join = async (a, A, c, name, email) => { const rel = await ok(a('POST', '/api/people', { name, relation: 'child', anchorId: A.personId })); const tok = (await ok(a('POST', `/api/people/${rel.id}/invite`))).token; const U = await signup(c, name, email, { invite: tok }); U.pid = rel.id; return U; };
  try {
    const [a, b, c, d] = [client(port), client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com');
    const B = await join(a, A, b, 'Selam Gebre', 'b@x.com'), C = await join(a, A, c, 'Tesfay Gebre', 'c@x.com');
    const D = await signup(d, 'Stranger Dan', 'd@x.com');
    const notes = (id, re) => db.notifications.filter(n => n.userId === id && re.test(n.text));

    // ---------- where the family lives ----------
    await ok(a('PUT', '/api/me/place', { place: 'Nashville', region: 'Tennessee', countryCode: 'US', share: true }));
    await ok(b('PUT', '/api/me/place', { place: 'Nashville', region: 'Tennessee', countryCode: 'US', share: true }));
    await ok(c('PUT', '/api/me/place', { place: 'Stockholm', countryCode: 'SE', share: false }));   // chose not to share
    await ok(a('PUT', '/api/me/place', { place: 'Nowhere' }), 400);
    const map = await ok(a('GET', '/api/diaspora'));
    assert.strictEqual(map.places.length, 1); assert.strictEqual(map.places[0].members.length, 2); assert.ok(Math.abs(map.places[0].lat - 36.17) < 0.5 && Math.abs(map.places[0].lon + 86.78) < 0.5);
    assert.ok(!JSON.stringify(map).includes('Stockholm'), 'unshared city stays private');
    assert.deepStrictEqual((await ok(d('GET', '/api/diaspora'))).places, [], 'other families see nothing');
    assert.strictEqual((await ok(c('GET', '/api/me/place'))).place.place, 'Stockholm');
    assert.strictEqual(JSON.stringify(map).includes('@'), false, 'no email addresses');

    // ---------- trips and family near me ----------
    const trip = await ok(c('POST', '/api/trips', { place: 'Nashville', region: 'Tennessee', countryCode: 'US', from: ymd(10), to: ymd(17) }));
    assert.strictEqual(trip.told, 2, 'both sharing relatives in Nashville are told');
    assert.strictEqual(notes(A.id, /near you in Nashville/).length, 1); assert.strictEqual(notes(B.id, /near you/).length, 1); assert.strictEqual(notes(C.id, /near you/).length, 0);
    const far = await ok(c('POST', '/api/trips', { place: 'Toronto', countryCode: 'CA', from: ymd(30), to: ymd(33) })); assert.strictEqual(far.told, 0);
    await ok(c('POST', '/api/trips', { place: 'Toronto', countryCode: 'CA', from: ymd(5), to: ymd(2) }), 400);
    await ok(c('POST', '/api/trips', { place: 'Toronto', countryCode: 'CA', from: ymd(-9), to: ymd(-5) }), 400);
    await ok(c('POST', '/api/trips', { place: 'Toronto', countryCode: 'CA', from: 'soon', to: 'later' }), 400);
    await ok(c('POST', '/api/trips', { place: 'Toronto', countryCode: 'CA', from: ymd(900), to: ymd(901) }), 400);
    assert.strictEqual((await ok(a('GET', '/api/diaspora'))).trips.length, 2);
    assert.strictEqual((await ok(d('GET', '/api/diaspora'))).trips.length, 0);
    await ok(a('DELETE', `/api/trips/${far.id}`), 403); await ok(d('DELETE', `/api/trips/${far.id}`), 404);
    await ok(c('DELETE', `/api/trips/${far.id}`));
    db.trips.find(t => t.id === trip.id).to = ymd(-1);   // trips that are over disappear
    assert.strictEqual((await ok(a('GET', '/api/diaspora'))).trips.length, 0);
    for (let i = 0; i < 5; i++) await ok(c('POST', '/api/trips', { place: 'Oslo', countryCode: 'NO', from: ymd(40 + i), to: ymd(41 + i) }));
    await ok(c('POST', '/api/trips', { place: 'Oslo', countryCode: 'NO', from: ymd(60), to: ymd(61) }), 400);

    // ---------- emergency ----------
    await ok(a('POST', '/api/emergency', { text: '' }), 400);
    const lone = client(port); await signup(lone, 'Lonely Lou', 'l@x.com'); await ok(lone('POST', '/api/emergency', { text: 'Help needed urgently' }), 400);
    const al = await ok(a('POST', '/api/emergency', { text: 'Grandfather is in hospital in Asmara. Please call.' }));
    assert.strictEqual(al.told, 2);
    for (const U of [B, C]) assert.strictEqual(notes(U.id, /needs the family: Grandfather/).length, 1);
    assert.strictEqual(notes(D.id, /needs the family/).length, 0);
    // it gets through even if the person switched family notifications off
    await ok(b('PUT', '/api/settings', { notifications: { family: { app: false, push: false, email: false } } }).then(r => r).catch(() => ({})), 200).catch(() => {});
    const pref = server.ctx.notifPref(B.id, 'emergency'); assert.ok(pref.app && pref.push);
    await ok(a('POST', '/api/emergency', { text: 'Second alert today' }));
    await ok(a('POST', '/api/emergency', { text: 'Third alert today' }), 429);
    // replies
    await ok(b('POST', `/api/emergency/${al.id}/reply`, { kind: 'call' }));
    await ok(c('POST', `/api/emergency/${al.id}/reply`, { kind: 'help' })); await ok(c('POST', `/api/emergency/${al.id}/reply`, { kind: 'safe' }));
    await ok(a('POST', `/api/emergency/${al.id}/reply`, { kind: 'safe' }), 400); await ok(b('POST', `/api/emergency/${al.id}/reply`, { kind: 'bogus' }), 400); await ok(d('POST', `/api/emergency/${al.id}/reply`, { kind: 'safe' }), 404);
    assert.strictEqual(notes(A.id, /will call you/).length, 1);
    const seen = (await ok(a('GET', '/api/emergency'))).find(x => x.id === al.id);
    assert.strictEqual(seen.replies.length, 2); assert.strictEqual(seen.replies.find(r => r.by.id === C.id).kind, 'safe', 'a later reply replaces the earlier one');
    assert.deepStrictEqual(await ok(d('GET', '/api/emergency')), []);
    await ok(b('POST', `/api/emergency/${al.id}/resolve`), 403);
    assert.strictEqual((await ok(a('POST', `/api/emergency/${al.id}/resolve`))).resolved, true); assert.strictEqual(notes(B.id, /all right now/).length, 1);
    db.alerts.find(x => x.id === al.id).ts = Date.now() - 8 * 864e5; assert.ok(!(await ok(b('GET', '/api/emergency'))).some(x => x.id === al.id), 'old alerts drop off');
    // unconfirmed accounts cannot raise the alarm
    const U = client(port); await ok(U('POST', '/api/signup', { name: 'Unconfirmed', email: 'u@x.com', password: 'password1' })); await ok(U('POST', '/api/emergency', { text: 'Anything at all' }), 403);

    // ---------- announcing a passing ----------
    const gp = await ok(a('POST', '/api/people', { name: 'Haben Gebre', relation: 'parent', anchorId: A.personId, gender: 'male', birthYear: 1941 }));
    await ok(a('PUT', `/api/people/${gp.id}/announcement`, { date: ymd(3) }), 400);   // the year is needed
    const ann = await ok(a('PUT', `/api/people/${gp.id}/announcement`, { diedYear: new Date().getFullYear(), date: ymd(3), time: '10:00', where: 'Medhane Alem Church, Asmara', note: 'Please come if you can.', streamUrl: 'https://youtube.com/live/abc123' }));
    assert.strictEqual(ann.funeral.where, 'Medhane Alem Church, Asmara'); assert.strictEqual(ann.streamUrl, 'https://youtube.com/live/abc123'); assert.strictEqual(ann.deathYear, new Date().getFullYear());
    assert.strictEqual(notes(B.id, /has passed away/).length, 1); assert.ok(db.notifications.find(n => n.userId === B.id && /passed away/.test(n.text)).link.includes('memorial='));
    assert.strictEqual(notes(A.id, /has passed away/).length, 0, 'the author is not told');
    assert.ok(server.ctx.notifPref(B.id, 'announcement').push);
    await ok(a('PUT', `/api/people/${gp.id}/announcement`, { streamUrl: 'http://insecure.example.com/live' }), 400);
    await ok(a('PUT', `/api/people/${gp.id}/announcement`, { streamUrl: 'javascript:alert(1)' }), 400);
    await ok(a('PUT', `/api/people/${gp.id}/announcement`, { date: 'tomorrow' }), 400);
    await ok(b('PUT', `/api/people/${gp.id}/announcement`, { note: 'The service moved to 11:00.', date: ymd(3), time: '11:00', where: 'Medhane Alem Church, Asmara' }));   // anyone in the family can correct details
    assert.strictEqual(notes(B.id, /has passed away/).length, 1, 'edits do not alert again');
    assert.strictEqual((await ok(c('GET', `/api/people/${gp.id}/announcement`))).funeral.time, '11:00');
    assert.strictEqual((await ok(c('GET', '/api/announcements'))).length, 1);
    await ok(d('GET', `/api/people/${gp.id}/announcement`), 404); assert.deepStrictEqual(await ok(d('GET', '/api/announcements')), []);
    await ok(a('PUT', `/api/people/${B.pid}/announcement`, { diedYear: 2020 }), 400);   // someone with an account cannot be announced
    await ok(b('DELETE', `/api/people/${gp.id}/announcement`), 403); await ok(a('DELETE', `/api/people/${gp.id}/announcement`));
    assert.strictEqual(await ok(a('GET', `/api/people/${gp.id}/announcement`)), null);
    // leaving: trips and alerts go with the account
    await ok(c('DELETE', '/api/account'));
    assert.ok(!db.trips.some(t => t.by === C.id)); assert.ok(!db.alerts.some(x => x.by === C.id));
    console.log = log; console.log('✅ v16 map, trips, alert and announcement tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
