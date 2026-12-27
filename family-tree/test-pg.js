// PostgreSQL persistence test. Runs only when TEST_DATABASE_URL is set:
//   TEST_DATABASE_URL=postgres://user:pw@localhost:5432/dbname node test-pg.js
'use strict';
if (!process.env.TEST_DATABASE_URL) { console.log('test-pg skipped (set TEST_DATABASE_URL to run)'); process.exit(0); }
const assert = require('assert');
const { Pool } = require('pg');
const { createPgStore } = require('./store');
const URL = process.env.TEST_DATABASE_URL;

(async () => {
  const pool = new Pool({ connectionString: URL });
  await pool.query('drop table if exists eri_state, eri_files');
  await pool.end();

  // 1. write, flush, close
  let s = createPgStore(URL);
  await s.ready;
  s.db.users.push({ id: 'u1', name: 'Test' });
  s.db.sessions.abc = { userId: 'u1' };
  await s.files.put('p1.png', Buffer.from([1, 2, 3, 250, 0, 7]));
  s.save();
  // 2. a second instance must be refused while the first holds the lock
  const s2 = createPgStore(URL);
  await assert.rejects(s2.ready, /already using this database/);
  await s2.close().catch(() => {});
  await s.close();

  // 3. restart: data and file bytes survive
  s = createPgStore(URL);
  await s.ready;
  assert.strictEqual(s.db.users.length, 1);
  assert.strictEqual(s.db.users[0].name, 'Test');
  assert.strictEqual(s.db.sessions.abc.userId, 'u1');
  assert.deepStrictEqual([...(await s.files.get('p1.png'))], [1, 2, 3, 250, 0, 7]);
  assert.strictEqual(await s.files.get('nope.png'), null);
  await s.files.del('p1.png');
  assert.strictEqual(await s.files.get('p1.png'), null);
  // 4. only changed collections are rewritten
  s.db.users[0].name = 'Changed'; await s.flush(); await s.close();
  s = createPgStore(URL); await s.ready;
  assert.strictEqual(s.db.users[0].name, 'Changed');
  await s.close();
  // 5. the whole app on Postgres: sign up, upload an avatar, restart the server process, everything is still there
  const { spawn } = require('child_process');
  const PORT = 34000 + Math.floor(Math.random() * 1000);
  const start = () => new Promise((ok, bad) => {
    const p = spawn(process.execPath, ['server.js'], { env: { ...process.env, DATABASE_URL: URL, PORT: String(PORT), NODE_ENV: 'test', DATA_DIR: require('os').tmpdir() + '/erifam-pg-unused' }, stdio: ['ignore', 'pipe', 'pipe'] });
    kids.add(p);
    let out = ''; p.stdout.on('data', d => { out += d; if (process.env.DEBUG_PG) console.log('child:', String(d).trim()); if (/running at/.test(out)) ok(p); });
    p.stderr.on('data', d => { out += d; if (process.env.DEBUG_PG) console.log('child err:', String(d).trim()); }); p.on('exit', c => process.env.DEBUG_PG && console.log('child exit', c)); p.on('exit', c => bad(new Error('server exited ' + c + '\n' + out)));
  });
  const kids = new Set(); process.on('exit', () => kids.forEach(k => { try { k.kill('SIGKILL'); } catch { /* gone */ } }));
  const stop = p => new Promise(r => { p.removeAllListeners('exit'); p.on('exit', r); p.kill('SIGTERM'); });
  const api = async (m, p, b, ck = '') => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method: m, headers: { 'Content-Type': 'application/json', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); return { r, j: await r.json().catch(() => ({})), sc: r.headers.get('set-cookie'), buf: null }; };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  let p = await start();
  const su = await api('POST', '/api/signup', { name: 'Pg User', email: 'pg@x.com', password: 'password1' });
  const ck = su.sc.split(';')[0];
  const av = await api('PUT', '/api/avatar', { photo: 'data:image/png;base64,' + png.toString('base64') }, ck);
  assert.strictEqual(av.r.status, 200, JSON.stringify(av.j));
  await stop(p);                                    // SIGTERM flushes to Postgres
  p = await start();
  const me = await api('GET', '/api/me', null, ck); // same session cookie still valid after restart
  assert.strictEqual(me.r.status, 200); assert.strictEqual(me.j.name, 'Pg User');
  const img = await fetch(`http://127.0.0.1:${PORT}${me.j.avatar}`, { headers: { cookie: ck } });
  assert.strictEqual(img.status, 200); assert.deepStrictEqual(Buffer.from(await img.arrayBuffer()), png);
  await stop(p);
  console.log('✅ postgres store tests passed');
})().catch(e => { console.error('❌', e); process.exit(1); });
