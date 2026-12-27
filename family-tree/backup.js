// Backups: copies db.json + uploads/ into <backupDir>/<timestamp>/ and keeps the newest N.
//   one-off:   DATA_DIR=./data BACKUP_DIR=./backups node backup.js
//   automatic: start the server with BACKUP_DIR set (daily; also once at startup if today has none)
// Restore: stop the server, copy a backup folder's contents back into DATA_DIR, start again.
'use strict';
const fs = require('fs');
const path = require('path');

function runBackup({ dataDir, backupDir, keep = 14, now = new Date() }) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, stamp);
  fs.mkdirSync(dest);
  const db = path.join(dataDir, 'db.json');
  if (fs.existsSync(db)) fs.copyFileSync(db, path.join(dest, 'db.json'));
  const up = path.join(dataDir, 'uploads');
  if (fs.existsSync(up)) fs.cpSync(up, path.join(dest, 'uploads'), { recursive: true });
  const all = fs.readdirSync(backupDir).filter(n => /^\d{4}-\d\d-\d\dT/.test(n)).sort();
  all.slice(0, Math.max(0, all.length - keep)).forEach(n => fs.rmSync(path.join(backupDir, n), { recursive: true, force: true }));
  return dest;
}

function schedule(opts) {
  const today = () => new Date().toISOString().slice(0, 10);
  const haveToday = () => fs.existsSync(opts.backupDir) && fs.readdirSync(opts.backupDir).some(n => n.startsWith(today()));
  const go = () => {
    try { if (opts.flush) opts.flush(); setTimeout(() => { const d = runBackup(opts); console.log('backup written to', d); }, 200); }
    catch (e) { console.error('backup failed:', e.message); }
  };
  if (!haveToday()) setTimeout(go, 2000).unref();
  setInterval(go, 24 * 3600e3).unref();
}

module.exports = { runBackup, schedule };
if (require.main === module) {
  const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const backupDir = process.env.BACKUP_DIR || path.join(__dirname, 'backups');
  console.log('backup written to', runBackup({ dataDir, backupDir, keep: Number(process.env.BACKUP_KEEP) || 14 }));
}
