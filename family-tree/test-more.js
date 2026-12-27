// Tests: birthdays, events, memorial, albums, live stream, privacy, backups, static pages. node test-more.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-m-'));
const log = console.log; console.log = () => {};
const server = require('./server');
const { runBackup } = require('./backup');
function client(port) {
  let cookie = '';
  const f = async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : ct.startsWith('text/') ? await r.text() : Buffer.from(await r.arrayBuffer()) };
  };
  f.cookie = () => cookie;
  return f;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const pad = n => String(n).padStart(2, '0');
const dayFromNow = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

server.listen(0, async () => {
  const port = server.address().port;
  const [a, b, c] = [client(port), client(port), client(port)];
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const su = async (cl, body) => { const r = await ok(cl('POST', '/api/signup', body)); await ok(cl('POST', '/api/verify', { token: r.devToken })); return ok(cl('GET', '/api/me')); };
  try {
    const ma = await su(a, { name: 'Daniel Tesfay', email: 'a@x.com', password: 'password1', birthYear: 1990 });
    const mb = await su(b, { name: 'Rahel Tesfay', email: 'b@x.com', password: 'password1' });
    const mc = await su(c, { name: 'Outsider', email: 'c@x.com', password: 'password1' });

    // ---- live stream (SSE) ----
    const ac = new AbortController();
    const sres = await fetch(`http://localhost:${port}/api/stream`, { headers: { cookie: a.cookie() }, signal: ac.signal });
    assert.strictEqual(sres.status, 200); assert.ok(sres.headers.get('content-type').startsWith('text/event-stream'));
    const reader = sres.body.getReader(); const dec = new TextDecoder();
    const next = async () => { let buf = ''; while (!buf.includes('"message"')) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value); } return buf; };
    // b joins a's tree via invite, then messages a
    await ok(a('POST', `/api/people/${ma.personId}/invite`), 400); // can't invite a claimed person
    const sib = await ok(a('POST', '/api/people', { name: 'Hana Tesfay', relation: 'spouse', anchorId: ma.personId, gender: 'female', birthMonth: dayFromNow(3).getMonth() + 1, birthDay: dayFromNow(3).getDate(), birthYear: 1992 }));
    const { token } = await ok(a('POST', `/api/people/${sib.id}/invite`));
    const h = client(port);
    await ok(h('POST', '/api/signup', { name: 'Hana Tesfay', email: 'h@x.com', password: 'password1', invite: token }));
    const mhh = await ok(h('GET', '/api/me'));
    const ev1 = next();
    await ok(h('POST', `/api/messages/${ma.id}`, { text: 'hi live' }));
    const got = await ev1;
    assert.ok(got.includes('"message"') && got.includes(mhh.id), 'live message event delivered');
    ac.abort();

    // ---- birthdays + privacy ----
    await ok(a('PUT', `/api/people/${ma.personId}`, { birthMonth: dayFromNow(1).getMonth() + 1, birthDay: dayFromNow(1).getDate() }));
    const far = await ok(a('POST', '/api/people', { name: 'Far Away', relation: 'child', anchorId: ma.personId, birthMonth: dayFromNow(40).getMonth() + 1, birthDay: dayFromNow(40).getDate() }));
    const passed = await ok(a('POST', '/api/people', { name: 'Late Grandpa', relation: 'parent', anchorId: ma.personId, gender: 'male', deathYear: 2010, birthMonth: dayFromNow(2).getMonth() + 1, birthDay: dayFromNow(2).getDate() }));
    let bd = await ok(a('GET', '/api/birthdays'));
    assert.deepStrictEqual(bd.map(x => x.name), ['Daniel Tesfay', 'Hana Tesfay'], 'sorted, deceased and far-away excluded');
    assert.strictEqual(bd[0].inDays, 1); assert.strictEqual(bd[0].turning, dayFromNow(1).getFullYear() - 1990);
    assert.ok((await ok(a('GET', '/api/birthdays?days=60'))).some(x => x.name === 'Far Away'));
    await ok(h('PUT', '/api/settings', { hideBirthday: true }));
    assert.deepStrictEqual((await ok(a('GET', '/api/birthdays'))).map(x => x.name), ['Daniel Tesfay'], 'hidden birthday not listed');
    assert.ok((await ok(h('GET', '/api/birthdays'))).some(x => x.name === 'Hana Tesfay'), 'but you still see your own');
    await ok(a('PUT', `/api/people/${sib.id}`, { name: 'Hacked' }), 403); // only the account owner edits their own details
    await ok(h('PUT', `/api/people/${sib.id}`, { notes: 'my bio' }));
    await ok(a('PUT', `/api/people/${far.id}`, { birthMonth: 13 }));
    assert.strictEqual((await ok(a('GET', '/api/people'))).find(p => p.id === far.id).birthMonth, null, 'invalid month ignored');

    // ---- events ----
    await ok(a('POST', '/api/events', { title: '' }), 400);
    await ok(a('POST', '/api/events', { title: 'Reunion', date: 'nope' }), 400);
    const ev = await ok(a('POST', '/api/events', { title: 'Family reunion', date: iso(dayFromNow(20)), time: '14:30', place: 'Oakland' }));
    assert.deepStrictEqual(ev.going, ['Daniel Tesfay']);
    assert.ok((await ok(h('GET', '/api/notifications'))).some(n => n.type === 'event'));
    assert.deepStrictEqual(await ok(c('GET', '/api/events')), [], 'outsiders cannot see events');
    await ok(c('POST', `/api/events/${ev.id}/rsvp`, { status: 'yes' }), 404);
    assert.strictEqual((await ok(h('POST', `/api/events/${ev.id}/rsvp`, { status: 'maybe' }))).maybe.length, 1);
    assert.strictEqual((await ok(h('POST', `/api/events/${ev.id}/rsvp`, { status: 'yes' }))).going.length, 2);
    assert.strictEqual((await ok(h('POST', `/api/events/${ev.id}/rsvp`, { status: 'none' }))).rsvp, null);
    await ok(h('DELETE', `/api/events/${ev.id}`), 404);
    await ok(a('DELETE', `/api/events/${ev.id}`));

    // ---- memorial + albums ----
    await ok(a('GET', `/api/people/${far.id}/memorial`), 400);
    await ok(a('POST', `/api/people/${far.id}/candle`), 400);
    let mem = await ok(a('GET', `/api/people/${passed.id}/memorial`));
    assert.strictEqual(mem.candles, 0);
    assert.strictEqual((await ok(a('POST', `/api/people/${passed.id}/candle`))).candles, 1);
    assert.strictEqual((await ok(h('POST', `/api/people/${passed.id}/candle`))).candles, 2);
    assert.strictEqual((await ok(a('POST', `/api/people/${passed.id}/candle`))).candles, 1, 'toggle off');
    await ok(a('POST', `/api/people/${passed.id}/memories`, { text: 'He told the best stories.', photo: PNG }));
    mem = await ok(h('GET', `/api/people/${passed.id}/memorial`));
    assert.strictEqual(mem.memories.length, 1); assert.strictEqual(mem.candled, true);
    const photos = await ok(a('GET', `/api/people/${passed.id}/photos`));
    assert.strictEqual(photos.length, 1); assert.ok(photos[0].url.startsWith('/api/photos/'));
    await ok(c('GET', `/api/people/${passed.id}/memorial`), 404);
    assert.deepStrictEqual(await ok(a('GET', '/api/on-this-day')), [], 'nothing from earlier years yet');

    // ---- cross-tree privacy: only a decade is exposed ----
    await ok(c('PUT', '/api/settings', { discoverable: true }));
    await ok(c('POST', '/api/people', { name: 'Tesfay Habte', relation: 'parent', anchorId: mc.personId, gender: 'male', birthYear: 1961 }));
    await ok(a('POST', '/api/people', { name: 'Tesfay Habte', relation: 'parent', anchorId: ma.personId, gender: 'male', birthYear: 1960 })).catch(() => {});
    const tm = await ok(a('GET', '/api/tree-matches'));
    if (tm.length) { assert.strictEqual(tm[0].matches[0].theirs.birthDecade, 1960); assert.strictEqual(tm[0].matches[0].theirs.birthYear, undefined); }

    // ---- backups ----
    const bdir = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-bk-'));
    await new Promise(r => setTimeout(r, 300)); // let the debounced save land
    for (let i = 0; i < 4; i++) runBackup({ dataDir: process.env.DATA_DIR, backupDir: bdir, keep: 3, now: new Date(Date.now() + i * 1000) });
    const kept = fs.readdirSync(bdir).sort();
    assert.strictEqual(kept.length, 3, 'old backups pruned');
    const restored = JSON.parse(fs.readFileSync(path.join(bdir, kept[2], 'db.json'), 'utf8'));
    assert.ok(restored.users.length >= 4 && restored.events !== undefined);
    assert.ok(fs.existsSync(path.join(bdir, kept[2], 'uploads')), 'photos included');

    // ---- static: PWA + legal pages ----
    const get = async p => fetch(`http://localhost:${port}${p}`);
    assert.strictEqual((await get('/manifest.webmanifest')).status, 200);
    assert.ok((await get('/manifest.webmanifest')).headers.get('content-type').includes('manifest'));
    const sw = await get('/sw.js'); assert.strictEqual(sw.status, 200); assert.strictEqual(sw.headers.get('cache-control'), 'no-cache');
    assert.ok((await (await get('/privacy.html')).text()).includes('Privacy Policy'));
    assert.ok((await (await get('/terms.html')).text()).includes('Terms'));
    assert.strictEqual((await get('/icons/icon-192.png')).status, 200);
    log('✅ more tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.closeAllConnections && server.closeAllConnections();
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
