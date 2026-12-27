// Tests: server-side video clean-up (needs ffmpeg; skipped without it). node test-video.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert'), { spawnSync } = require('child_process');
if (spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0) { console.log('⏭  video tests skipped (ffmpeg not installed)'); process.exit(0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-vt-'));
process.env.DATA_DIR = path.join(tmp, 'data');
const mk = (name, extra) => { const f = path.join(tmp, name); const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', ...extra, f]); assert.strictEqual(r.status, 0, String(r.stderr)); return f; };
const probe = f => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f]).stdout);
const big = mk('big.mp4', ['-c:v', 'libx264', '-b:v', '8M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata', 'location=+15.3229+038.9251/', '-metadata', 'com.apple.quicktime.location.ISO6709=+15.3229+038.9251/', '-metadata', 'title=grandmother house']);
const webm = mk('clip.webm', ['-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libvorbis']);
const log = console.log; console.log = () => {};
const server = require('./server');
server.listen(0, async () => {
  const port = server.address().port; let cookie = '';
  const call = async (method, url, body, raw, type) => { const x = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': type || 'application/json' }, body: raw ? body : method === 'GET' ? undefined : JSON.stringify(body) }); const sc = x.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: x.status, data: await x.json().catch(() => ({})) }; };
  try {
    const s = await call('POST', '/api/signup', { name: 'Kidist Berhe', email: 'a@x.com', password: 'password1' }); await call('POST', '/api/verify', { token: s.data.devToken });
    let up = await call('POST', '/api/upload/video', fs.readFileSync(big), true, 'video/mp4'); assert.strictEqual(up.status, 200, JSON.stringify(up.data));
    const stored = path.join(process.env.DATA_DIR, 'uploads', up.data.file); const p = probe(stored);
    const v = p.streams.find(x => x.codec_type === 'video'), a = p.streams.find(x => x.codec_type === 'audio');
    assert.strictEqual(v.codec_name, 'h264'); assert.ok(v.width <= 1280 && v.height <= 1280, 'scaled down: ' + v.width + 'x' + v.height); assert.strictEqual(v.width % 2, 0);
    assert.ok(a && a.codec_name === 'aac', 'sound is kept');
    assert.ok(fs.statSync(stored).size <= 20e6);
    const raw = fs.readFileSync(stored).toString('latin1');
    assert.ok(!/ISO6709|038\.9251|grandmother/.test(raw), 'GPS and title metadata are gone');
    assert.strictEqual(up.data.file.endsWith('.mp4'), true);
    // a WebM (what the in-app editor makes in Chrome) becomes a normal MP4
    up = await call('POST', '/api/upload/video', fs.readFileSync(webm), true, 'video/webm'); assert.strictEqual(up.status, 200, JSON.stringify(up.data)); assert.ok(up.data.file.endsWith('.mp4'));
    // something that only looks like a video is refused
    const fake = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 1)]);
    up = await call('POST', '/api/upload/video', fake, true, 'video/mp4'); assert.strictEqual(up.status, 400);
    up = await call('POST', '/api/upload/video', Buffer.from('plain text, not a video at all'), true, 'video/mp4'); assert.strictEqual(up.status, 400);
    log('✅ video tests passed');
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
