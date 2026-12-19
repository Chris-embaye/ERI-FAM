// Removes hidden metadata from uploaded pictures: GPS position, camera model, timestamps, embedded thumbnails and text.
// Phone photos carry the place they were taken; on a family app that would show where a home or school is.
// Only metadata is dropped. Picture data is copied byte for byte, and colour profiles are kept.
'use strict';

function stripJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf;                       // not a clean segment stream: leave the file alone
    let marker = buf[i + 1];
    while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; }   // fill bytes
    if (marker === 0xda) { out.push(buf.subarray(i)); return Buffer.concat(out); }  // start of scan: the rest is picture data
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(buf.subarray(i, i + 2)); i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    // APP1 (EXIF, XMP), APP12-15 (Ducky, IPTC/Photoshop, ...), and comments are dropped. APP0 (JFIF) and APP2 (colour profile) stay.
    const drop = marker === 0xe1 || (marker >= 0xec && marker <= 0xef) || marker === 0xfe;
    if (!drop) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return buf;
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
function stripPng(buf) {
  if (buf.length < 33) return buf;
  const out = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), end = i + 12 + len;
    if (end > buf.length) return buf;
    if (!PNG_DROP.has(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

function stripWebp(buf) {
  if (buf.length < 20) return buf;
  const parts = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const tag = buf.toString('latin1', i, i + 4), len = buf.readUInt32LE(i + 4), end = i + 8 + len + (len & 1);
    if (end > buf.length + 1) return buf;
    if (tag !== 'EXIF' && tag !== 'XMP ') {
      let chunk = Buffer.from(buf.subarray(i, Math.min(end, buf.length)));
      if (tag === 'VP8X' && chunk.length >= 9) chunk[8] &= ~0x0c;      // clear the "has EXIF" and "has XMP" flags
      parts.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(parts), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}

function stripMetadata(buf, mime) {
  try {
    const r = mime === 'image/jpeg' ? stripJpeg(buf) : mime === 'image/png' ? stripPng(buf) : mime === 'image/webp' ? stripWebp(buf) : buf;
    return r.length ? r : buf;
  } catch { return buf; }
}
module.exports = { stripMetadata };
