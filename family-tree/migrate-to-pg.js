// One-off: copy an existing file-mode data folder (db.json + uploads/) into PostgreSQL.
//   DATABASE_URL=postgres://… DATA_DIR=./data node migrate-to-pg.js
// Stop the app first. Safe to re-run (it overwrites the same rows). Refuses to run if a different app instance holds the DB lock.
'use strict';
const fs = require('fs');
const path = require('path');
const { createPgStore } = require('./store');
(async () => {
  if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL first.'); process.exit(1); }
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const dbFile = path.join(dir, 'db.json');
  if (!fs.existsSync(dbFile)) { console.error('No db.json in ' + dir); process.exit(1); }
  const s = createPgStore(process.env.DATABASE_URL);
  await s.ready;
  Object.assign(s.db, JSON.parse(fs.readFileSync(dbFile, 'utf8')));
  let files = 0;
  const up = path.join(dir, 'uploads');
  if (fs.existsSync(up)) for (const f of fs.readdirSync(up)) { if (/^[\w.-]+$/.test(f)) { await s.files.put(f, fs.readFileSync(path.join(up, f))); files++; } }
  await s.close();
  console.log(`Migrated ${s.db.users.length} accounts, ${s.db.people.length} people and ${files} photos to PostgreSQL.`);
})().catch(e => { console.error('Migration failed:', e.message); process.exit(1); });
