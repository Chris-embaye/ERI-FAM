// Matching names across scripts and spellings: Ge'ez (መብራህቱ), Arabic (مبراهتو) and Latin (Mebrahtu / Mebrahtom).
// Each name is reduced to a "consonant skeleton" so that spelling variants meet in the middle.
'use strict';

// Ge'ez syllabary: 43 rows of 8 (U+1200–U+1357). Only the consonant matters for the skeleton; the vowel is kept for readability.
const GEEZ_ROWS = ['h', 'l', 'h', 'm', 's', 'r', 's', 'sh', 'q', 'qw', 'q', 'qw', 'b', 'v', 't', 'ch', 'h', 'hw', 'n', 'ny', '', 'k', 'kw', 'h', 'kw', 'w', '', 'z', 'zh', 'y', 'd', 'd', 'j', 'g', 'gw', 'g', 't', 'ch', 'p', 'ts', 'ts', 'f', 'p'];
const GEEZ_VOWELS = ['e', 'u', 'i', 'a', 'e', '', 'o', 'wa'];
const GEEZ_ALONE = { '': ['a', 'u', 'i', 'a', 'e', '', 'o', 'wa'] };
const ARABIC = { 'ا': '', 'أ': '', 'إ': '', 'آ': '', 'ء': '', 'ئ': '', 'ؤ': 'w', 'ب': 'b', 'ت': 't', 'ث': 's', 'ج': 'j', 'ح': 'h', 'خ': 'h', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd',
  'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'g', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ة': 'h', 'و': 'w', 'ي': 'y', 'ى': 'y', 'گ': 'g', 'پ': 'p', 'چ': 'ch', 'ڤ': 'v' };

function toLatin(s) {
  let out = '';
  for (const ch of String(s || '')) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x1200 && cp <= 0x1357) {
      const row = (cp - 0x1200) >> 3, order = cp & 7, c = GEEZ_ROWS[row];
      out += c === '' ? GEEZ_ALONE[''][order] : c + GEEZ_VOWELS[order];
    } else if (ARABIC[ch] !== undefined) out += ARABIC[ch] + 'a';   // Arabic omits short vowels; a vowel is harmless because the skeleton drops it
    else if (cp >= 0x064B && cp <= 0x065F) continue;                // Arabic vowel marks
    else out += ch;
  }
  return out;
}
const hasScript = (s, re) => re.test(String(s || ''));
const GEEZ = /[\u1200-\u137F]/, ARABIC_RE = /[\u0600-\u06FF]/;

// "Mebrahtu", "Mebrahtom" and "መብራህቱ" all start with the skeleton m-b-r-h-t
function skeleton(word) {
  let s = toLatin(word).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]/g, '');
  s = s.replace(/sh|zh|ch|ts|tz|kh|ph|th|gh|qu|ck/g, m => ({ sh: 's', zh: 'z', ch: 'c', ts: 'z', tz: 'z', kh: 'h', ph: 'f', th: 't', gh: 'g', qu: 'k', ck: 'k' }[m]));
  s = s.replace(/[aeiouy]/g, '').replace(/c/g, 'k').replace(/q/g, 'k').replace(/p/g, 'f').replace(/v/g, 'b').replace(/x/g, 'ks').replace(/(.)\1+/g, '$1');
  return s;
}
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const tokens = name => String(name || '').split(/[\s\-_.,]+/).map(skeleton).filter(t => t.length >= 2);

// 0..1. Different scripts get a little more trust than two Latin spellings, because they have no other way to meet.
function crossSim(a, b) {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const cross = (hasScript(a, GEEZ) || hasScript(a, ARABIC_RE)) !== (hasScript(b, GEEZ) || hasScript(b, ARABIC_RE)) || (hasScript(a, GEEZ) && hasScript(b, ARABIC_RE)) || (hasScript(a, ARABIC_RE) && hasScript(b, GEEZ));
  const [small, big] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  let sum = 0;
  for (const w of small) sum += Math.max(...big.map(x => 1 - lev(w, x) / Math.max(w.length, x.length)));
  const avg = sum / small.length;
  if (small.length < 2 && small[0].length < 4 && avg < 1) return 0;           // a single short word must match exactly
  if (avg < 0.75) return 0;
  const cap = cross ? 0.93 : 0.88;
  return avg * cap;
}
module.exports = { toLatin, skeleton, crossSim, tokens };
