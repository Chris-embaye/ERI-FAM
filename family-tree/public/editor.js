// Photo and video editor: filters, adjustments, crop / rotate, text and stickers, trimming, and music.
// Everything runs in the browser. Nothing is uploaded until the person taps Done.
// Filters are computed pixel by pixel (the same maths for photos, video frames and downloads), so they look the same on every phone.
'use strict';

// ---------------------------------------------------------------- looks
const LOOKS = [
  { id: 'none', name: 'Original', p: {} },
  { id: 'warm', name: 'Warm', p: { warm: .2, s: 1.1, c: 1.05 } },
  { id: 'cool', name: 'Cool', p: { warm: -.2, s: 1.05 } },
  { id: 'vivid', name: 'Vivid', p: { s: 1.55, c: 1.12 } },
  { id: 'soft', name: 'Soft', p: { b: 1.06, c: .9, s: .95, fade: .05 } },
  { id: 'fade', name: 'Fade', p: { fade: .15, s: .85, c: .92 } },
  { id: 'vintage', name: 'Vintage', p: { se: .35, warm: .12, fade: .08, vig: .3, s: .9 } },
  { id: 'sepia', name: 'Sepia', p: { se: .85, c: 1.05 } },
  { id: 'mono', name: 'Mono', p: { g: 1, c: 1.1 } },
  { id: 'noir', name: 'Noir', p: { g: 1, c: 1.38, b: .92, vig: .45 } },
  { id: 'drama', name: 'Drama', p: { c: 1.3, s: 1.2, b: .95, vig: .4 } },
];
// Changes the pixels of an RGBA image. p: b brightness, c contrast, s saturation (1 = unchanged), g grayscale 0..1, se sepia 0..1,
// warm -1..1 (cool..warm), fade 0..1 (lifts the blacks), vig 0..1 (darker corners).
function applyLook(data, w, h, p) {
  const b = p.b == null ? 1 : p.b, c = p.c == null ? 1 : p.c, s = p.s == null ? 1 : p.s, g = p.g || 0, se = p.se || 0, warm = p.warm || 0, fade = p.fade || 0, vig = p.vig || 0;
  if (b === 1 && c === 1 && s === 1 && !g && !se && !warm && !fade && !vig) return;
  const sat = s * (1 - g), cx = w / 2, cy = h / 2, inv = 1 / Math.hypot(cx, cy), lift = fade * 70, keep = 1 - fade;
  for (let y = 0; y < h; y++) {
    const dy = (y - cy) * inv;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = data[i], gr = data[i + 1], bl = data[i + 2];
      if (se) { const sr = .393 * r + .769 * gr + .189 * bl, sg = .349 * r + .686 * gr + .168 * bl, sb = .272 * r + .534 * gr + .131 * bl; r += (sr - r) * se; gr += (sg - gr) * se; bl += (sb - bl) * se; }
      if (sat !== 1) { const l = .299 * r + .587 * gr + .114 * bl; r = l + (r - l) * sat; gr = l + (gr - l) * sat; bl = l + (bl - l) * sat; }
      if (warm) { r += warm * 40; bl -= warm * 40; }
      r *= b; gr *= b; bl *= b;
      if (c !== 1) { r = (r - 128) * c + 128; gr = (gr - 128) * c + 128; bl = (bl - 128) * c + 128; }
      if (fade) { r = lift + r * keep; gr = lift + gr * keep; bl = lift + bl * keep; }
      if (vig) { const dx = (x - cx) * inv, f = 1 - vig * (dx * dx + dy * dy) * 1.4; r *= f; gr *= f; bl *= f; }
      data[i] = r; data[i + 1] = gr; data[i + 2] = bl;   // clamped by the typed array
    }
  }
}
const mergeLook = (look, adj) => { const p = { ...look.p }; p.b = (p.b == null ? 1 : p.b) * adj.b; p.c = (p.c == null ? 1 : p.c) * adj.c; p.s = (p.s == null ? 1 : p.s) * adj.s; return p; };

// ---------------------------------------------------------------- music (generated here, so there are no copyright worries)
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
function synthTrack(id) {
  const sr = 44100, specs = { calm: 16, warm: 16, upbeat: 17.1, celebrate: 15.5, remember: 20 };
  const len = specs[id] || 16, oc = new OfflineAudioContext(2, Math.ceil(sr * len), sr), out = oc.createGain(); out.gain.value = .7; out.connect(oc.destination);
  const tone = (t, f, d, type, vol, att = .01, rel = .2) => { const o = oc.createOscillator(), g = oc.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setTargetAtTime(0, t + Math.max(att, d - rel), rel / 3); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .1); };
  const noise = (t, d, vol, hp) => { const b = oc.createBuffer(1, Math.ceil(sr * d), sr), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length); const s = oc.createBufferSource(), g = oc.createGain(), f = oc.createBiquadFilter(); s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(out); s.start(t); };
  const kick = t => { const o = oc.createOscillator(), g = oc.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + .12); g.gain.setValueAtTime(.9, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.connect(g); g.connect(out); o.start(t); o.stop(t + .3); };
  const chords = { Am: [57, 60, 64], F: [53, 57, 60], C: [48, 52, 55], G: [55, 59, 62], Dm: [50, 53, 57], Bb: [46, 50, 53] };
  if (id === 'calm') {
    ['Am', 'F', 'C', 'G'].forEach((c, k) => chords[c].forEach(n => { tone(k * 4, NOTE(n), 4.2, 'triangle', .13, 1.2, 1.2); tone(k * 4, NOTE(n + 12), 4.2, 'sine', .06, 1.4, 1.2); }));
    for (let k = 0; k < 32; k++) { const c = chords[['Am', 'F', 'C', 'G'][Math.floor(k / 8)]]; tone(k * .5, NOTE(c[k % 3] + 24), .9, 'sine', .05, .02, .7); }
  } else if (id === 'warm') {
    const prog = ['C', 'Am', 'F', 'G'], bpm = 90, step = 60 / bpm / 2;
    for (let k = 0; k < Math.floor(len / step); k++) { const c = chords[prog[Math.floor(k * step / 4) % 4]] || chords.C, n = [c[0] + 12, c[1] + 12, c[2] + 12, c[1] + 12][k % 4]; tone(k * step, NOTE(n), .7, 'triangle', .22, .004, .6); if (k % 8 === 0) tone(k * step, NOTE(c[0] - 12), 2, 'sine', .25, .02, 1.2); }
  } else if (id === 'upbeat') {
    const beat = 60 / 112, bass = [45, 45, 48, 43];
    for (let b = 0; b < Math.floor(len / beat) - 1; b++) { const t = b * beat; if (b % 2 === 0) kick(t); noise(t + beat / 2, .05, .12, 7000); if (b % 4 === 2) noise(t, .12, .25, 1500); tone(t, NOTE(bass[Math.floor(b / 4) % 4] + (b % 2 ? 12 : 0)), beat * .8, 'square', .08, .005, .1); const m = [69, 72, 74, 76, 74, 72][b % 6]; tone(t + beat / 4, NOTE(m + 12), beat * .5, 'square', .035, .005, .1); }
  } else if (id === 'celebrate') {
    const beat = 60 / 124, scale = [72, 74, 76, 79, 81, 84];
    for (let b = 0; b < Math.floor(len / beat) - 1; b++) { const t = b * beat; kick(t); if (b % 2) noise(t, .12, .22, 1800); for (let q = 0; q < 2; q++) { const n = scale[(b * 3 + q * 2) % scale.length]; tone(t + q * beat / 2, NOTE(n), .9, 'sine', .11, .003, .8); tone(t + q * beat / 2, NOTE(n) * 2.76, .5, 'sine', .035, .003, .4); } }
  } else {
    ['Dm', 'Bb', 'F', 'C'].forEach((c, k) => chords[c].forEach(n => { const o = oc.createOscillator(), g = oc.createGain(), f = oc.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); f.type = 'lowpass'; f.frequency.value = 650; g.gain.setValueAtTime(0, k * 5); g.gain.linearRampToValueAtTime(.1, k * 5 + 1.5); g.gain.setTargetAtTime(0, k * 5 + 4, .6); o.connect(f); f.connect(g); g.connect(out); o.start(k * 5); o.stop(k * 5 + 5.6); }));
    [74, 72, 69, 67].forEach((n, k) => tone(k * 5 + .8, NOTE(n + 12), 3.5, 'sine', .08, .6, 1.5));
  }
  return oc.startRendering();
}
const MUSIC = [
  { id: 'calm', name: 'Calm' }, { id: 'warm', name: 'Warm strings' }, { id: 'upbeat', name: 'Upbeat' },
  { id: 'celebrate', name: 'Celebration' }, { id: 'remember', name: 'Remembrance' },
];
const musicCache = {};
const loadMusic = async track => {
  if (track.file) { if (!track.buf) { const ac = new (window.AudioContext || window.webkitAudioContext)(); try { track.buf = await ac.decodeAudioData(await track.file.arrayBuffer()); } finally { ac.close(); } } return track.buf; }
  return musicCache[track.id] || (musicCache[track.id] = await synthTrack(track.id));
};

// ---------------------------------------------------------------- drawing
const EMOJI_SET = ['🇪🇷', '❤️', '🌹', '🌟', '🎉', '🎂', '🎓', '💍', '🕯️', '🙏', '😂', '😍', '🥰', '👨‍👩‍👧‍👦', '🏠', '🌍', '☕', '🕊️', '🔥', '👏'];
const FONT = "'Inter','Noto Sans Ethiopic','Segoe UI',system-ui,sans-serif";
const TEXT_COLORS = ['#ffffff', '#111111', '#f5c542', '#ff5d73', '#4cc9f0', '#6ee7a0'];

function sourceSize(src) { return src instanceof HTMLVideoElement ? [src.videoWidth, src.videoHeight] : [src.width || src.naturalWidth, src.height || src.naturalHeight]; }
// the part of the (rotated) picture that is kept
function cropWindow(st, rw, rh) {
  const A = st.ratio;
  let cw = rw, ch = rh;
  if (A) { if (rw / rh > A) { ch = rh; cw = rh * A; } else { cw = rw; ch = rw / A; } }
  cw /= st.zoom; ch /= st.zoom;
  const sx = rw - cw, sy = rh - ch;
  return { cw, ch, cx: sx / 2 + st.pan.x * sx / 2, cy: sy / 2 + st.pan.y * sy / 2, sx, sy };
}
function outputSize(st, src, maxSide) {
  const [sw, sh] = sourceSize(src), odd = st.rot % 2 === 1, rw = odd ? sh : sw, rh = odd ? sw : sh, w = cropWindow(st, rw, rh);
  const k = Math.min(1, maxSide / Math.max(w.cw, w.ch)); return [Math.max(2, Math.round(w.cw * k / 2) * 2), Math.max(2, Math.round(w.ch * k / 2) * 2)];
}
function drawFrame(ctx, W, H, src, st, selId) {
  const [sw, sh] = sourceSize(src), odd = st.rot % 2 === 1, rw = odd ? sh : sw, rh = odd ? sw : sh, w = cropWindow(st, rw, rh);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.scale(W / w.cw, H / w.ch); ctx.translate(-w.cx, -w.cy);
  if (st.flip) { ctx.translate(rw, 0); ctx.scale(-1, 1); }
  if (st.rot === 1) { ctx.translate(sh, 0); ctx.rotate(Math.PI / 2); } else if (st.rot === 2) { ctx.translate(sw, sh); ctx.rotate(Math.PI); } else if (st.rot === 3) { ctx.translate(0, sw); ctx.rotate(Math.PI * 1.5); }
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0);
  ctx.restore();
  const img = ctx.getImageData(0, 0, W, H); applyLook(img.data, W, H, mergeLook(LOOKS.find(l => l.id === st.look) || LOOKS[0], st.adj)); ctx.putImageData(img, 0, 0);
  drawOverlays(ctx, W, H, st.overlays, selId);
}
function drawOverlays(ctx, W, H, overlays, selId) {
  for (const o of overlays) {
    const px = o.size * W; ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = (o.type === 'text' ? '800 ' : '') + px + 'px ' + (o.type === 'text' ? FONT : 'system-ui,"Apple Color Emoji","Noto Color Emoji",sans-serif');
    const m = ctx.measureText(o.text), tw = m.width, th = px * 1.15, x = o.x * W, y = o.y * H;
    o.box = { x: x - tw / 2 - 8, y: y - th / 2 - 4, w: tw + 16, h: th + 8 };
    if (o.type === 'text') { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, px / 7); ctx.strokeStyle = o.color === '#111111' ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.6)'; ctx.strokeText(o.text, x, y); ctx.fillStyle = o.color; }
    ctx.fillText(o.text, x, y); ctx.restore();
    if (selId && o.id === selId) { ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3; ctx.strokeRect(o.box.x, o.box.y, o.box.w, o.box.h); ctx.restore(); }
  }
}

// ---------------------------------------------------------------- recording a finished video
function pickRecorderType() {
  const tries = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return window.MediaRecorder ? tries.find(t => MediaRecorder.isTypeSupported(t)) || '' : null;
}
// Plays the picture (a video between start and end, or a still with a slow zoom) while recording it, with the music mixed in.
async function recordVideo({ st, src, isVideo, start, end, music, musicVol, origVol, onProgress, cancelled }) {
  const mime = pickRecorderType(); if (mime === null) throw new Error('This browser cannot save edited videos.');
  const dur = end - start, long = isVideo ? 960 : 1080, [W, H] = outputSize(st, src, long);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const stream = canvas.captureStream(30);
  const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), dest = ac.createMediaStreamDestination(); let wired = false, bufSrc = null;
  if (ac.state === 'suspended') await ac.resume().catch(() => {});
  if (isVideo && origVol > 0) { try { const g = ac.createGain(); g.gain.value = origVol; ac.createMediaElementSource(src).connect(g); g.connect(dest); wired = true; } catch (_) {} }
  if (music) { const buf = await loadMusic(music), g = ac.createGain(); g.gain.setValueAtTime(musicVol, 0); g.gain.setValueAtTime(musicVol, Math.max(0, dur - 1.2)); g.gain.linearRampToValueAtTime(0, dur); bufSrc = ac.createBufferSource(); bufSrc.buffer = buf; bufSrc.loop = true; bufSrc.connect(g); g.connect(dest); wired = true; }
  if (wired) dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  const bps = Math.round(Math.min(2.5e6, (17e6 * 8) / Math.max(dur, 1) * .85));
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: bps, audioBitsPerSecond: 128000 });
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const finished = new Promise((res, rej) => { rec.onstop = res; rec.onerror = e => rej(e.error || new Error('Recording failed.')); });
  let t0 = 0;
  const drawAt = t => {
    if (isVideo) drawFrame(ctx, W, H, src, st, null);
    else { const z = 1 + .08 * (t / dur), s2 = { ...st, zoom: st.zoom * z }; drawFrame(ctx, W, H, src, s2, null); }
  };
  try {
    if (isVideo) { src.muted = !wired; src.currentTime = start; await new Promise(r => { const f = () => { src.removeEventListener('seeked', f); r(); }; src.addEventListener('seeked', f); }); }
    drawAt(0); rec.start(250);
    if (bufSrc) bufSrc.start(); if (isVideo) await src.play();
    t0 = performance.now();
    await new Promise((resolve, reject) => {
      const tick = () => {
        if (cancelled()) return resolve();
        const t = isVideo ? src.currentTime - start : (performance.now() - t0) / 1000;
        onProgress(Math.min(1, t / dur)); drawAt(Math.max(0, t));
        if (t >= dur || (isVideo && src.ended)) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally { if (isVideo) src.pause(); if (bufSrc) try { bufSrc.stop(); } catch (_) {} }
  if (rec.state !== 'inactive') rec.stop(); await finished; ac.close().catch(() => {}); stream.getTracks().forEach(t => t.stop());
  if (cancelled()) return null;
  return new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] });
}

// ---------------------------------------------------------------- the editor screen
// Opens the editor for a picture or video file. Resolves with the file to use (edited, or the original if the person chose that),
// or null if they cancelled.
function openEditor(file) {
  return new Promise(async resolve => {
    const isVideo = /^video\//.test(file.type);
    if (isVideo && pickRecorderType() === null) { resolve(file); return; }           // this browser cannot save edits: use as is
    const url = URL.createObjectURL(file);
    let src;
    try {
      if (isVideo) { src = h('video', { src: url, muted: 'muted', playsinline: 'playsinline', preload: 'auto' }); await new Promise((ok, no) => { src.onloadedmetadata = ok; src.onerror = () => no(new Error('This video cannot be opened.')); }); if (!isFinite(src.duration)) { src.currentTime = 1e6; await new Promise(r => src.addEventListener('timeupdate', r, { once: true })); src.currentTime = 0; } }
      else src = await (window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null) : null) || await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This picture cannot be opened.')); i.src = url; });
    } catch (e) { URL.revokeObjectURL(url); toast(e.message); resolve(file); return; }

    const st = { look: 'none', adj: { b: 1, c: 1, s: 1 }, rot: 0, flip: false, ratio: null, zoom: 1, pan: { x: 0, y: 0 }, overlays: [] };
    const trim = { start: 0, end: isVideo ? Math.min(src.duration, 60) : 10 };
    const audio = { track: null, vol: .6, orig: 1 };
    let sel = null, tab = isVideo ? 'look' : 'look', playing = false, raf = 0, exporting = false, stop = false;
    const canvas = h('canvas', { class: 'ed-canvas' }), ctx = canvas.getContext('2d', { willReadFrequently: true });
    const panel = h('div', { class: 'ed-panel' }), tabs = h('div', { class: 'ed-tabs', role: 'tablist' }), status = h('div', { class: 'ed-status' });
    const bar = h('div', { class: 'ed-bar' }); const prog = h('div', { class: 'ed-prog hidden' }, bar);
    const doneBtn = h('button', { type: 'button', class: 'primary' }), origBtn = h('button', { type: 'button', class: 'ghost-btn' }, 'Use original'), cancelBtn = h('button', { type: 'button', class: 'ghost-btn' }, 'Cancel');
    const ov = h('div', { id: 'editor-ov', role: 'dialog', 'aria-modal': 'true', 'aria-label': isVideo ? 'Edit video' : 'Edit photo' },
      h('div', { class: 'ed-card' }, h('div', { class: 'ed-head' }, cancelBtn, h('b', {}, isVideo ? 'Edit video' : 'Edit photo'), doneBtn), h('div', { class: 'ed-stage' }, canvas), prog, status, tabs, panel, h('div', { class: 'ed-foot' }, origBtn)));
    document.body.append(ov);
    const close = r => { stop = true; cancelAnimationFrame(raf); if (isVideo) src.pause(); document.removeEventListener('keydown', key); ov.remove(); URL.revokeObjectURL(url); if (src.close) src.close(); resolve(r); };
    const key = e => { if (e.key === 'Escape' && !exporting) close(null); }; document.addEventListener('keydown', key);

    // preview
    const previewSize = () => { const [W, H] = outputSize(st, src, isVideo ? 540 : 760); return [W, H]; };
    function paint() {
      const [W, H] = previewSize(); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      drawFrame(ctx, W, H, src, st, tab === 'text' || tab === 'stickers' ? sel : null);
    }
    let pending = false; const repaint = () => { if (pending || playing) return; pending = true; requestAnimationFrame(() => { pending = false; paint(); }); };
    function loop() { if (!playing) return; if (src.currentTime >= trim.end) { src.currentTime = trim.start; } paint(); updateTime(); raf = requestAnimationFrame(loop); }
    const setPlaying = on => { playing = on; if (!isVideo) return; if (on) { if (src.currentTime < trim.start || src.currentTime >= trim.end) src.currentTime = trim.start; src.muted = !(audio.orig > 0); src.play().then(() => loop()).catch(() => { playing = false; }); } else { src.pause(); repaint(); } };
    if (isVideo) src.addEventListener('seeked', repaint);
    const fmt = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
    let timeEl = null; const updateTime = () => { if (timeEl) timeEl.textContent = `${fmt(src.currentTime - trim.start)} / ${fmt(trim.end - trim.start)}`; };

    // moving overlays and panning the picture
    let drag = null;
    const pt = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    canvas.addEventListener('pointerdown', e => {
      const p = pt(e), W = canvas.width, H = canvas.height, hit = [...st.overlays].reverse().find(o => o.box && p.x * W >= o.box.x && p.x * W <= o.box.x + o.box.w && p.y * H >= o.box.y && p.y * H <= o.box.y + o.box.h);
      canvas.setPointerCapture(e.pointerId);
      if (hit) { sel = hit.id; drag = { kind: 'ov', o: hit, dx: p.x - hit.x, dy: p.y - hit.y }; if (tab !== 'text' && tab !== 'stickers') { setTab(hit.type === 'text' ? 'text' : 'stickers'); } else drawPanel(); }
      else if (st.zoom > 1 || st.ratio) { drag = { kind: 'pan', x: e.clientX, y: e.clientY, px: st.pan.x, py: st.pan.y }; }
      repaint();
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      if (drag.kind === 'ov') { const p = pt(e); drag.o.x = Math.min(1, Math.max(0, p.x - drag.dx)); drag.o.y = Math.min(1, Math.max(0, p.y - drag.dy)); }
      else { const [sw, sh] = sourceSize(src), odd = st.rot % 2 === 1, rw = odd ? sh : sw, rh = odd ? sw : sh, w = cropWindow(st, rw, rh), r = canvas.getBoundingClientRect(); if (w.sx > 1) st.pan.x = Math.max(-1, Math.min(1, drag.px - (e.clientX - drag.x) * (w.cw / r.width) / (w.sx / 2))); if (w.sy > 1) st.pan.y = Math.max(-1, Math.min(1, drag.py - (e.clientY - drag.y) * (w.ch / r.height) / (w.sy / 2))); }
      repaint();
    });
    const endDrag = () => { drag = null; }; canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

    // panels
    const slider = (label, min, max, step, get, set) => { const out = h('output', {}, String(Math.round(get() * 100) / 100)); const i = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label }); i.oninput = () => { set(Number(i.value)); out.textContent = String(Math.round(Number(i.value) * 100) / 100); repaint(); }; return h('label', { class: 'ed-slider' }, h('span', {}, label), i, out); };
    const chip = (label, on, fn, extra = '') => h('button', { type: 'button', class: 'ed-chip' + (on ? ' on' : '') + extra, onclick: fn }, label);
    function lookStrip() {
      const thumbs = LOOKS.map(l => {
        const c = h('canvas', { width: 64, height: 64 }), x = c.getContext('2d'), [sw, sh] = sourceSize(src), k = Math.max(64 / sw, 64 / sh); x.drawImage(src, (64 - sw * k) / 2, (64 - sh * k) / 2, sw * k, sh * k);
        const d = x.getImageData(0, 0, 64, 64); applyLook(d.data, 64, 64, mergeLook(l, { b: 1, c: 1, s: 1 })); x.putImageData(d, 0, 0);
        return h('button', { type: 'button', class: 'ed-look' + (st.look === l.id ? ' on' : ''), 'aria-pressed': String(st.look === l.id), onclick: () => { st.look = l.id; drawPanel(); repaint(); } }, c, h('span', {}, l.name));
      });
      return h('div', { class: 'ed-looks' }, ...thumbs);
    }
    function cropPanel() {
      const ratios = [[null, 'Original'], [1, 'Square'], [4 / 5, '4:5'], [3 / 4, '3:4'], [9 / 16, '9:16'], [16 / 9, '16:9']];
      return h('div', {}, h('div', { class: 'ed-row' }, chip('Rotate', false, () => { st.rot = (st.rot + 1) % 4; st.pan = { x: 0, y: 0 }; repaint(); drawPanel(); }), chip('Flip', st.flip, () => { st.flip = !st.flip; repaint(); drawPanel(); })),
        h('div', { class: 'ed-row' }, ...ratios.map(([r, n]) => chip(n, st.ratio === r, () => { st.ratio = r; st.pan = { x: 0, y: 0 }; repaint(); drawPanel(); }))),
        slider('Zoom', 1, 3, .01, () => st.zoom, v => { st.zoom = v; }), h('p', { class: 'muted' }, 'Drag the picture to move it.'));
    }
    const newId = () => Math.random().toString(36).slice(2, 9);
    function addOverlay(o) { const n = { id: newId(), x: .5, y: .5, size: o.type === 'text' ? .08 : .16, color: '#ffffff', ...o }; st.overlays.push(n); sel = n.id; repaint(); drawPanel(); }
    function selectedControls() {
      const o = st.overlays.find(x => x.id === sel); if (!o) return h('p', { class: 'muted' }, 'Tap one on the picture to move it.');
      return h('div', {}, slider('Size', .03, .5, .005, () => o.size, v => { o.size = v; }),
        o.type === 'text' ? h('div', { class: 'ed-row' }, ...TEXT_COLORS.map(c => h('button', { type: 'button', class: 'ed-swatch' + (o.color === c ? ' on' : ''), style: 'background:' + c, 'aria-label': 'Colour ' + c, onclick: () => { o.color = c; repaint(); drawPanel(); } }))) : null,
        h('div', { class: 'ed-row' }, chip('Remove', false, () => { st.overlays = st.overlays.filter(x => x !== o); sel = null; repaint(); drawPanel(); }, ' danger')));
    }
    function textPanel() {
      const inp = h('input', { type: 'text', maxlength: 60, placeholder: 'Write something', 'aria-label': 'Text' });
      const add = () => { const v = inp.value.trim(); if (!v) return; inp.value = ''; addOverlay({ type: 'text', text: v }); };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      return h('div', {}, h('div', { class: 'ed-row' }, inp, h('button', { type: 'button', class: 'primary', onclick: add }, 'Add text')), selectedControls());
    }
    function stickerPanel() { return h('div', {}, h('div', { class: 'ed-emoji' }, ...EMOJI_SET.map(e => h('button', { type: 'button', 'aria-label': e, onclick: () => addOverlay({ type: 'emoji', text: e }) }, e))), selectedControls()); }
    function trimPanel() {
      const dur = src.duration, mk = (label, key, min, max) => { const out = h('output', {}, fmt(trim[key])); const i = h('input', { type: 'range', min, max, step: .1, value: trim[key], 'aria-label': label }); i.oninput = () => { let v = Number(i.value); if (key === 'start') v = Math.min(v, trim.end - .5); else v = Math.max(v, trim.start + .5); trim[key] = v; if (trim.end - trim.start > 60) { if (key === 'start') trim.end = trim.start + 60; else trim.start = trim.end - 60; } i.value = trim[key]; out.textContent = fmt(trim[key]); src.currentTime = key === 'start' ? trim.start : Math.max(trim.start, trim.end - .2); updateTime(); setStatus(); }; return h('label', { class: 'ed-slider' }, h('span', {}, label), i, out); };
      timeEl = h('span', { class: 'muted' }); updateTime();
      return h('div', {}, h('div', { class: 'ed-row' }, chip(playing ? 'Pause' : 'Play', playing, () => { setPlaying(!playing); drawPanel(); }), timeEl), mk('Start', 'start', 0, dur), mk('End', 'end', 0, dur), h('p', { class: 'muted' }, 'Videos can be up to 60 seconds. Saving takes as long as the clip plays.'));
    }
    function musicPanel() {
      const pickFile = h('input', { type: 'file', accept: 'audio/*', class: 'hidden' });
      pickFile.onchange = () => { const f = pickFile.files[0]; if (!f) return; if (f.size > 15e6) { toast('Choose a music file under 15 MB.'); return; } audio.track = { id: 'file', name: f.name, file: f }; drawPanel(); setStatus(); };
      const list = h('div', { class: 'ed-row' }, chip('No music', !audio.track, () => { audio.track = null; drawPanel(); setStatus(); }), ...MUSIC.map(m => chip(m.name, audio.track && audio.track.id === m.id, () => { audio.track = m; drawPanel(); setStatus(); preview(m); })), chip(audio.track && audio.track.file ? audio.track.name.slice(0, 22) : 'From my device', audio.track && audio.track.file, () => pickFile.click()), pickFile);
      return h('div', {}, list, audio.track ? slider('Music volume', 0, 1, .05, () => audio.vol, v => { audio.vol = v; if (prevGain) prevGain.gain.value = v; }) : null,
        isVideo ? slider('Original sound', 0, 1, .05, () => audio.orig, v => { audio.orig = v; if (!playing) src.muted = !(v > 0); else src.muted = !(v > 0); }) : h('p', { class: 'muted' }, 'With music, your photo becomes a 10-second video with a slow zoom.'),
        h('p', { class: 'muted' }, 'The built-in tracks are made in the app. If you add your own music, make sure you have the right to use it.'));
    }
    let prevCtx = null, prevGain = null, prevSrc = null;
    const stopPreview = () => { try { prevSrc && prevSrc.stop(); } catch (_) {} try { prevCtx && prevCtx.close(); } catch (_) {} prevCtx = prevGain = prevSrc = null; };
    async function preview(track) { stopPreview(); try { const buf = await loadMusic(track), AC = window.AudioContext || window.webkitAudioContext; prevCtx = new AC(); prevGain = prevCtx.createGain(); prevGain.gain.value = audio.vol; prevGain.connect(prevCtx.destination); prevSrc = prevCtx.createBufferSource(); prevSrc.buffer = buf; prevSrc.connect(prevGain); prevSrc.start(); setTimeout(stopPreview, 6000); } catch (_) {} }

    const TABS = [['look', 'Filters'], ['adjust', 'Adjust'], ['crop', 'Crop'], ...(isVideo ? [['trim', 'Trim']] : []), ['text', 'Text'], ['stickers', 'Stickers'], ['music', 'Music']];
    function setTab(t) { tab = t; if (t !== 'trim' && playing) setPlaying(false); tabs.replaceChildren(...TABS.map(([id, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), class: 'ed-tab' + (id === tab ? ' on' : ''), onclick: () => setTab(id) }, n))); drawPanel(); repaint(); }
    function drawPanel() {
      panel.replaceChildren(tab === 'look' ? lookStrip() : tab === 'adjust' ? h('div', {}, slider('Brightness', .5, 1.5, .01, () => st.adj.b, v => { st.adj.b = v; }), slider('Contrast', .5, 1.6, .01, () => st.adj.c, v => { st.adj.c = v; }), slider('Colour', 0, 2, .01, () => st.adj.s, v => { st.adj.s = v; }), chip('Reset', false, () => { st.adj = { b: 1, c: 1, s: 1 }; drawPanel(); repaint(); })) : tab === 'crop' ? cropPanel() : tab === 'trim' ? trimPanel() : tab === 'text' ? textPanel() : tab === 'stickers' ? stickerPanel() : musicPanel());
    }
    // what Done will do, in words
    const edited = () => st.look !== 'none' || st.adj.b !== 1 || st.adj.c !== 1 || st.adj.s !== 1 || st.rot || st.flip || st.ratio || st.zoom > 1 || st.overlays.length || audio.track || (isVideo && (trim.start > 0.05 || trim.end < src.duration - .05));
    const outputsVideo = () => isVideo || !!audio.track;
    function setStatus() { doneBtn.textContent = outputsVideo() ? (edited() ? 'Save video' : 'Done') : 'Done'; status.textContent = outputsVideo() && (isVideo ? edited() : true) ? 'Saving a video takes as long as it plays. Keep this screen open.' : ''; }

    cancelBtn.onclick = () => { if (exporting) { stop = true; } else close(null); };
    origBtn.onclick = () => close(file);
    doneBtn.onclick = async () => {
      if (exporting) return;
      try {
        if (!outputsVideo()) {
          const [W, H] = outputSize(st, src, 1600), c = document.createElement('canvas'); c.width = W; c.height = H; drawFrame(c.getContext('2d', { willReadFrequently: true }), W, H, src, st, null);
          const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (!blob) throw new Error('Could not save the picture.');
          return close(new File([blob], (file.name || 'photo').replace(/\.\w+$/, '') + '-edited.jpg', { type: 'image/jpeg' }));
        }
        if (isVideo && !edited()) return close(file);
        exporting = true; stop = false; setPlaying(false); doneBtn.disabled = true; origBtn.disabled = true; cancelBtn.textContent = 'Stop'; prog.classList.remove('hidden'); stopPreview();
        const blob = await recordVideo({ st, src, isVideo, start: isVideo ? trim.start : 0, end: isVideo ? trim.end : trim.end, music: audio.track, musicVol: audio.vol, origVol: audio.orig, onProgress: p => { bar.style.width = Math.round(p * 100) + '%'; }, cancelled: () => stop });
        exporting = false;
        if (!blob) { doneBtn.disabled = false; origBtn.disabled = false; cancelBtn.textContent = 'Cancel'; prog.classList.add('hidden'); status.textContent = 'Stopped.'; return; }
        if (blob.size > 20e6) throw new Error('The saved video is over 20 MB. Trim it shorter and try again.');
        close(new File([blob], 'edited.' + (blob.type === 'video/mp4' ? 'mp4' : 'webm'), { type: blob.type }));
      } catch (e) { exporting = false; doneBtn.disabled = false; origBtn.disabled = false; cancelBtn.textContent = 'Cancel'; prog.classList.add('hidden'); status.textContent = ''; toast(e.message || 'Could not save.'); }
    };
    // the hidden helpers the tests and other screens can reach
    ov._ed = { st, trim, audio, paint, setTab };
    setTab('look'); setStatus(); paint();
  });
}
// used by uploads: returns the file to upload, or throws a silent error if the person cancelled
async function editBeforeUpload(file) {
  if (!file || !window.openEditor || (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/^video\//.test(file.type))) return file;
  const r = await openEditor(file); if (!r) throw new Error('');
  return r;
}
