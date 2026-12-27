// Storage layer. Two interchangeable back-ends behind the same small interface:
//   • file     (default)       data/db.json + data/uploads/            — zero setup, good for trying it out
//   • postgres (DATABASE_URL)  one JSONB row per collection + photos in a bytea table — survives redeploys
//                              on hosts with ephemeral disks (Render, Fly, Cloud Run, Heroku …)
// Both keep the working data in memory and write changes back (debounced), so the rest of the
// app doesn't care which one is used. Run ONE app instance per database (enforced with an advisory lock).
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = () => ({ users: [], trees: [], people: [], sessions: {}, invites: {},
  history: [], connections: [], messages: [], notifications: [], memories: [],
  mergeRequests: [], reports: [], blocks: [], dismissed: [], posts: [], tokens: [], events: [], pushSubs: [], vapid: null, shares: [], trash: [], groups: [], stories: [], follows: [], uploads: [], groupMessages: [], missing: [], missingTips: [], mystery: [] });

function createFileStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = path.join(dataDir, 'db.json');
  const uploads = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  const db = Object.assign(DEFAULTS(), fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, 'utf8')) : {});
  let timer = null;
  const write = () => { const tmp = dbFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, dbFile); };
  const safe = n => { if (!/^[\w.-]+$/.test(n)) throw new Error('bad file name'); return path.join(uploads, n); };
  return {
    kind: 'file', db, ready: Promise.resolve(),
    save() { clearTimeout(timer); timer = setTimeout(write, 50); },
    async flush() { clearTimeout(timer); write(); },
    async close() { await this.flush(); },
    files: {
      async put(name, buf) { fs.writeFileSync(safe(name), buf); },
      async get(name) { try { return fs.readFileSync(safe(name)); } catch { return null; } },
      async del(name) { try { fs.rmSync(safe(name), { force: true }); } catch { /* ignore */ } },
      async list() { return fs.readdirSync(uploads).filter(n => /^[\w.-]+$/.test(n)); },
    },
  };
}

// How to talk to Postgres. Hosted databases (Supabase and others) need an encrypted connection, and their certificate is
// signed by their own authority, which Node does not know. So by default we encrypt but do not check the certificate.
// DATABASE_SSL=off turns encryption off, DATABASE_SSL=verify checks the certificate (give the authority in DATABASE_CA).
// Our choice replaces any ?sslmode= in the address, because the library would otherwise override it.
function pgConnection(url, env = process.env) {
  let u;
  try { u = new URL(url); } catch { return { connectionString: url }; }
  const mode = String(env.DATABASE_SSL || 'auto').toLowerCase();
  const local = !u.hostname || u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1' || u.hostname === '[::1]' || u.hostname.startsWith('/') || /(^|[?&])host=\//.test(u.search);
  u.searchParams.delete('sslmode'); u.searchParams.delete('uselibpqcompat');
  const out = { connectionString: u.toString().replace(/\?$/, '') };
  const ca = env.DATABASE_CA ? (/BEGIN CERTIFICATE/.test(env.DATABASE_CA) ? env.DATABASE_CA : (() => { try { return fs.readFileSync(env.DATABASE_CA, 'utf8'); } catch { return undefined; } })()) : undefined;
  if (mode === 'off') out.ssl = false;
  else if (mode === 'verify') out.ssl = ca ? { ca } : {};
  else if (!local) out.ssl = ca ? { ca } : { rejectUnauthorized: false };
  out.warnings = [];
  if (u.port === '6543') out.warnings.push('The database address uses port 6543 (Supabase "transaction pooler"). Eri-Fam needs a connection that stays open, so use the "session pooler" address on port 5432 instead.');
  return out;
}

function createPgStore(url) {
  let Pool;
  try { ({ Pool } = require('pg')); } catch { throw new Error('DATABASE_URL is set but the "pg" package is missing — run: npm install'); }
  const conn = pgConnection(url); (conn.warnings || []).forEach(w => console.warn('⚠️  ' + w)); delete conn.warnings;
  const pool = new Pool({ ...conn, max: 5 });
  const db = DEFAULTS();
  const last = {};            // key -> last JSON written
  let timer = null, chain = Promise.resolve(), lockClient = null;
  const LOCK_ID = 727274;

  async function init() {
    await pool.query(`create table if not exists eri_state (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`);
    await pool.query(`create table if not exists eri_files (name text primary key, data bytea not null, created_at timestamptz not null default now())`);
    // Supabase can publish tables in the public schema through its web API. Row Level Security with no rules shuts that door:
    // only this app's own database login can read or write these tables.
    await pool.query('alter table eri_state enable row level security');
    await pool.query('alter table eri_files enable row level security');
    lockClient = await pool.connect();
    const { rows } = await lockClient.query('select pg_try_advisory_lock($1) as ok', [LOCK_ID]);
    if (!rows[0].ok) throw new Error('Another Eri-Fam instance is already using this database (run only one instance).');
    const res = await pool.query('select key, value from eri_state');
    for (const r of res.rows) { db[r.key] = r.value; last[r.key] = JSON.stringify(r.value); }
  }
  async function writeChanges() {
    const changed = [];
    for (const k of Object.keys(db)) { const s = JSON.stringify(db[k]); if (s !== last[k]) changed.push([k, s]); }
    if (!changed.length) return;
    const c = await pool.connect();
    try {
      await c.query('begin');
      for (const [k, s] of changed) await c.query(`insert into eri_state(key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`, [k, s]);
      await c.query('commit');
      for (const [k, s] of changed) last[k] = s;
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  }
  const queue = () => (chain = chain.then(writeChanges).catch(e => console.error('database save failed:', e.message)));
  return {
    kind: 'pg', db, ready: init(),
    save() { clearTimeout(timer); timer = setTimeout(queue, 50); },
    async flush() { clearTimeout(timer); await queue(); },
    async close() { await this.flush(); if (lockClient) lockClient.release(); await pool.end(); },
    files: {
      async put(name, buf) { await pool.query(`insert into eri_files(name, data) values ($1, $2) on conflict (name) do update set data = excluded.data`, [name, buf]); },
      async get(name) { const r = await pool.query('select data from eri_files where name = $1', [name]); return r.rows[0] ? r.rows[0].data : null; },
      async del(name) { await pool.query('delete from eri_files where name = $1', [name]).catch(() => {}); },
      async list() { return (await pool.query('select name from eri_files order by name')).rows.map(r => r.name); },
    },
  };
}

// Photos, voice notes and videos can live in an S3-compatible bucket (Cloudflare R2 …) instead of the database or the disk.
function createStore({ dataDir, databaseUrl, s3 }) {
  const store = databaseUrl ? createPgStore(databaseUrl) : createFileStore(dataDir);
  if (!s3) return store;
  const { createS3Files } = require('./s3');
  const files = createS3Files(s3);
  return { ...store, files, filesKind: 's3', ready: Promise.resolve(store.ready).then(() => files.check()),
    save: (...a) => store.save(...a), flush: (...a) => store.flush(...a), close: (...a) => store.close(...a) };
}
module.exports = { createStore, createFileStore, createPgStore, pgConnection, DEFAULTS };
