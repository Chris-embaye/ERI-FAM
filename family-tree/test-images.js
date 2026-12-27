// Tests: hidden picture metadata (GPS etc.) is removed from uploads. node test-images.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert'), zlib = require('zlib');
const { stripMetadata } = require('./images');
const seg = (m, payload) => { const b = Buffer.alloc(4 + payload.length); b[0] = 0xff; b[1] = m; b.writeUInt16BE(payload.length + 2, 2); payload.copy(b, 4); return b; };
const has = (b, s) => b.includes(Buffer.from(s, 'latin1'));

// JPEG: JFIF + EXIF(GPS) + XMP + colour profile + comment + scan data
const jfif = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));
const exif = seg(0xe1, Buffer.from('Exif\0\0GPSLatitude=15.3229N GPSLongitude=38.9251E Make=Apple', 'latin1'));
const xmp = seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>home address</x:xmpmeta>', 'latin1'));
const icc = seg(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01colourdata', 'latin1'));
const com = seg(0xfe, Buffer.from('taken at grandmother house', 'latin1'));
const dqt = seg(0xdb, Buffer.alloc(65, 3));
const scan = Buffer.concat([Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0]), Buffer.from([0x12, 0xff, 0x00, 0x34, 0x56]), Buffer.from([0xff, 0xd9])]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, exif, xmp, icc, com, dqt, scan]);
let r = stripMetadata(jpg, 'image/jpeg');
assert.ok(!has(r, 'GPSLatitude') && !has(r, 'Exif') && !has(r, 'Apple') && !has(r, 'home address') && !has(r, 'grandmother'), 'JPEG metadata is gone');
assert.ok(has(r, 'JFIF') && has(r, 'ICC_PROFILE'), 'JFIF header and colour profile are kept');
assert.ok(r.subarray(r.length - scan.length).equals(scan), 'picture data is copied unchanged');
assert.ok(r.length < jpg.length);
assert.strictEqual(r[0], 0xff); assert.strictEqual(r[1], 0xd8);
assert.ok(stripMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2]), 'image/jpeg').length > 0, 'a damaged file is not destroyed');

// PNG with text and EXIF chunks
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crcT(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
const idat = zlib.deflateSync(Buffer.from([0, 10, 20, 30]));
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('tEXt', Buffer.from('Comment\0secret place')), chunk('eXIf', Buffer.from('GPS data here')), chunk('tIME', Buffer.alloc(7)), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
r = stripMetadata(png, 'image/png');
assert.ok(!has(r, 'secret place') && !has(r, 'GPS data') && !has(r, 'tEXt') && !has(r, 'eXIf'), 'PNG metadata is gone');
assert.ok(has(r, 'IHDR') && has(r, 'IDAT') && has(r, 'IEND'));
assert.ok(zlib.inflateSync(r.subarray(r.indexOf('IDAT') + 4, r.indexOf('IDAT') + 4 + idat.length)).equals(Buffer.from([0, 10, 20, 30])), 'picture data is intact');

// WebP with EXIF and XMP chunks
const wc = (tag, data) => { const pad = data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0); const h = Buffer.alloc(8); h.write(tag, 0, 'latin1'); h.writeUInt32LE(data.length, 4); return Buffer.concat([h, data, pad]); };
const vp8x = Buffer.alloc(10); vp8x[0] = 0x0c;   // flags: EXIF + XMP present
const body = Buffer.concat([Buffer.from('WEBP'), wc('VP8X', vp8x), wc('VP8 ', Buffer.from('pixeldata12')), wc('EXIF', Buffer.from('GPS in webp')), wc('XMP ', Buffer.from('xmp in webp'))]);
const rh = Buffer.alloc(8); rh.write('RIFF', 0, 'latin1'); rh.writeUInt32LE(body.length, 4);
const webp = Buffer.concat([rh, body]);
r = stripMetadata(webp, 'image/webp');
assert.ok(!has(r, 'GPS in webp') && !has(r, 'xmp in webp') && !has(r, 'EXIF') && !has(r, 'XMP '), 'WebP metadata is gone');
assert.ok(has(r, 'pixeldata12')); assert.strictEqual(r.readUInt32LE(4), r.length - 8, 'RIFF size is correct'); assert.strictEqual(r[20] & 0x0c, 0, 'metadata flags cleared');

// through the real upload endpoint
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-img-'));
const log = console.log; console.log = () => {};
const server = require('./server');
server.listen(0, async () => {
  const port = server.address().port;
  let cookie = '';
  const call = async (method, url, body) => { const x = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body) }); const sc = x.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: x.status, data: await x.json().catch(() => ({})), x }; };
  try {
    const s = await call('POST', '/api/signup', { name: 'Kidist Berhe', email: 'a@x.com', password: 'password1' }); await call('POST', '/api/verify', { token: s.data.devToken });
    const up = await call('POST', '/api/upload/photo', { photo: 'data:image/jpeg;base64,' + jpg.toString('base64') });
    assert.strictEqual(up.status, 200, JSON.stringify(up.data));
    const url = up.data.url || ('/api/photos/' + up.data.file);
    const stored = await server.ctx.files.get(up.data.file || url.split('/').pop());
    assert.ok(stored && !has(stored, 'GPSLatitude') && has(stored, 'JFIF'), 'what is stored on the server has no location data');
    log('✅ image metadata tests passed');
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
