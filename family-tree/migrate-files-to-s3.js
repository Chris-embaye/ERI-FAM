// One-off: copy existing photos, voice notes and videos into your S3-compatible bucket (Cloudflare R2 …).
//   Files on disk:       DATA_DIR=./data S3_ENDPOINT=… S3_BUCKET=… S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=… node migrate-files-to-s3.js
//   Files in Postgres:   DATABASE_URL=postgres://… S3_… node migrate-files-to-s3.js
// It only copies: nothing is deleted from where the files are now, so you can check the app first. Safe to re-run
// (files already in the bucket are skipped). Switch the app over by setting the S3_… settings on your host.
'use strict';
const path = require('path');
const { createFileStore, createPgStore } = require('./store');
const { s3Config, createS3Files } = require('./s3');
(async () => {
  const cfg = s3Config();
  if (!cfg) { console.error('Set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY first.'); process.exit(1); }
  const to = createS3Files(cfg);
  await to.check();
  const from = process.env.DATABASE_URL ? createPgStore(process.env.DATABASE_URL) : createFileStore(process.env.DATA_DIR || path.join(__dirname, 'data'));
  await from.ready;
  const names = await from.files.list();
  let copied = 0, skipped = 0, failed = 0;
  for (const [i, name] of names.entries()) {
    try {
      if (await to.get(name)) { skipped++; continue; }
      const buf = await from.files.get(name);
      if (!buf) { failed++; console.error('  missing at the source:', name); continue; }
      await to.put(name, buf); copied++;
    } catch (e) { failed++; console.error('  could not copy', name + ':', e.message); }
    if ((i + 1) % 100 === 0) console.log(`  ${i + 1} of ${names.length} done…`);
  }
  if (from.close) await from.close().catch(() => {});
  console.log(`Copied ${copied}, already there ${skipped}, failed ${failed} (of ${names.length} files, from ${process.env.DATABASE_URL ? 'PostgreSQL' : 'disk'}).`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Copy failed:', e.message); process.exit(1); });
