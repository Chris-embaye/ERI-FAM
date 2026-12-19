// Server-side video clean-up with ffmpeg (when it is installed): shrinks big phone videos, makes them play everywhere
// (H.264 + AAC in an MP4), caps them at 60 seconds, and removes hidden metadata such as the GPS position.
// Without ffmpeg the server still works: it keeps small videos as they are and refuses big ones.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');

const enabled = process.env.VIDEO_TRANSCODE !== '0' && (() => { try { return spawnSync('ffmpeg', ['-version'], { timeout: 5000 }).status === 0; } catch { return false; } })();
const MAX_SECONDS = 60, TIMEOUT_MS = 120e3;
let chain = Promise.resolve();   // one video at a time, so a small host is never overloaded

async function run(buf, kind) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-vid-')), inp = path.join(dir, 'in.' + (kind === 'webm' ? 'webm' : 'mp4')), out = path.join(dir, 'out.mp4');
  try {
    fs.writeFileSync(inp, buf);
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-protocol_whitelist', 'file',                      // never fetch anything from the network
      '-f', kind === 'webm' ? 'matroska' : 'mov',          // the format we already checked, not what the file claims
      '-i', inp, '-t', String(MAX_SECONDS),
      '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
      '-vf', "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-maxrate', '2200k', '-bufsize', '4400k', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-map_metadata', '-1', '-map_chapters', '-1', out];
    await new Promise((resolve, reject) => {
      const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout')); }, TIMEOUT_MS);
      p.stderr.on('data', d => { if (err.length < 2000) err += d; });
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || 'ffmpeg failed')); });
    });
    return fs.readFileSync(out);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
}
// Resolves { buf } with the cleaned MP4, or { error } if the file is not a playable video.
function cleanVideo(buf, kind) {
  const job = chain.then(() => run(buf, kind).then(out => ({ buf: out }), e => ({ error: e.message })));
  chain = job.catch(() => {});
  return job;
}
module.exports = { enabled, cleanVideo, MAX_SECONDS };
