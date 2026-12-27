// Tests for the editor's maths (filters, crop, rotation). The screens themselves are checked in a real browser. node test-editor.js
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const sb = { HTMLVideoElement: class {}, console }; vm.createContext(sb);
vm.runInContext(fs.readFileSync(__dirname + '/public/editor.js', 'utf8') + '\nthis.api = { LOOKS, applyLook, mergeLook, cropWindow, outputSize, MUSIC, EMOJI_SET };', sb);
const { LOOKS, applyLook, mergeLook, cropWindow, outputSize, MUSIC, EMOJI_SET } = sb.api;
const px = (r, g, b) => Uint8ClampedArray.from([r, g, b, 255]);
const look = id => LOOKS.find(l => l.id === id), same = { b: 1, c: 1, s: 1 };

// filters
let d = px(200, 80, 40); applyLook(d, 1, 1, mergeLook(look('none'), same)); assert.deepStrictEqual([...d], [200, 80, 40, 255], 'Original changes nothing');
d = px(200, 80, 40); applyLook(d, 1, 1, mergeLook(look('mono'), same)); assert.ok(Math.abs(d[0] - d[1]) <= 1 && Math.abs(d[1] - d[2]) <= 1, 'Mono is grey');
d = px(120, 120, 120); applyLook(d, 1, 1, mergeLook(look('warm'), same)); assert.ok(d[0] > d[2], 'Warm adds red and removes blue');
d = px(120, 120, 120); applyLook(d, 1, 1, mergeLook(look('cool'), same)); assert.ok(d[2] > d[0], 'Cool adds blue');
d = px(120, 100, 90); applyLook(d, 1, 1, mergeLook(look('sepia'), same)); assert.ok(d[0] > d[1] && d[1] > d[2], 'Sepia is brown');
d = px(0, 0, 0); applyLook(d, 1, 1, mergeLook(look('fade'), same)); assert.ok(d[0] > 5, 'Fade lifts the blacks');
d = px(250, 250, 250); applyLook(d, 1, 1, { b: 1.5 }); assert.deepStrictEqual([...d].slice(0, 3), [255, 255, 255], 'values are clamped, never overflow');
// vignette: corners darker than the centre
const big = new Uint8ClampedArray(9 * 9 * 4).fill(200); applyLook(big, 9, 9, { vig: .6 });
assert.ok(big[0] < big[(4 * 9 + 4) * 4], 'corners are darker than the centre');
// sliders combine with a look
const m = mergeLook(look('vivid'), { b: 1.2, c: 1, s: .5 }); assert.ok(Math.abs(m.b - 1.2) < 1e-9 && Math.abs(m.s - 1.55 * .5) < 1e-9);
assert.strictEqual(new Set(LOOKS.map(l => l.id)).size, LOOKS.length, 'look ids are unique');

// crop and rotation
const st = (o = {}) => ({ look: 'none', adj: same, rot: 0, flip: false, ratio: null, zoom: 1, pan: { x: 0, y: 0 }, overlays: [], ...o });
const src = { width: 400, height: 300 };
let w = cropWindow(st(), 400, 300); assert.deepStrictEqual([w.cw, w.ch], [400, 300]);
w = cropWindow(st({ ratio: 1 }), 400, 300); assert.deepStrictEqual([w.cw, w.ch], [300, 300]); assert.strictEqual(w.cx, 50, 'centred');
w = cropWindow(st({ ratio: 1, pan: { x: 1, y: 0 } }), 400, 300); assert.strictEqual(w.cx, 100, 'panned to the right edge');
w = cropWindow(st({ zoom: 2 }), 400, 300); assert.deepStrictEqual([w.cw, w.ch], [200, 150]);
w = cropWindow(st({ ratio: 9 / 16 }), 400, 300); assert.ok(Math.abs(w.cw / w.ch - 9 / 16) < 1e-9);
assert.deepStrictEqual([...outputSize(st({ rot: 1 }), src, 1600)], [300, 400], 'a quarter turn swaps width and height');
assert.deepStrictEqual([...outputSize(st(), { width: 4000, height: 3000 }, 1600)], [1600, 1200], 'big pictures are scaled down');
assert.deepStrictEqual([...outputSize(st(), { width: 300, height: 200 }, 1600)], [300, 200], 'small pictures are not enlarged');
assert.ok([...outputSize(st({ ratio: 1 }), { width: 4001, height: 3001 }, 1600)].every(n => n % 2 === 0), 'sizes are even (video encoders need that)');
assert.ok(MUSIC.length >= 5 && EMOJI_SET.includes('🇪🇷'));
console.log('✅ editor tests passed');
