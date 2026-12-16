'use strict';
// Phrase-book translator for Arabic and Tigrinya.
//
// Most of the interface is built in JavaScript, and many messages come from the server in English, so instead of
// rewriting every screen this file translates *what appears on screen*:
//   • exact phrases        (PHRASES in phrases.js)           "Create event"
//   • templates            (PATTERNS in phrases.js)          "{0} wants to connect with you."
//   • kinship labels       (built here from word parts)      "Husband of your uncle", "2nd cousin, 1× removed"
// It runs on the page once, then a MutationObserver translates everything added later, and alert()/confirm()/prompt()
// are wrapped too. People's own words (posts, comments, chat messages, names) are never touched.
// Switching back to English restores the original text.

const TR_SKIP = 'script,style,textarea,svg,[dir="auto"],[data-notr]';      // text inside these is never touched
const TR_SKIP_ATTR = 'script,style,[data-notr]';                             // (placeholders on textareas are still translated)
const TR_ATTRS = ['placeholder', 'title', 'aria-label'];
let TR_EXACT = null, TR_PATS = null, TR_COL = 0;
const TR_ORIG = new WeakMap();   // text node -> { en, tr }
const TR_AORIG = new WeakMap();  // element -> { attr: { en, tr } }

function trBuild() {
  TR_COL = LANG === 'ar' ? 1 : LANG === 'ti' ? 2 : 0;
  TR_EXACT = new Map(); TR_PATS = [];
  if (!TR_COL || typeof PHRASES === 'undefined') return;
  for (const row of PHRASES) if (row[TR_COL]) TR_EXACT.set(row[0], row[TR_COL]);
  // the short labels in i18n.js (Save, Cancel, Like …) also work wherever they are built in JavaScript
  const en = I18N.en, tx = I18N[LANG] || {};
  for (const k in en) if (tx[k] && typeof en[k] === 'string' && !TR_EXACT.has(en[k])) TR_EXACT.set(en[k], tx[k]);
  // most specific template first: more fixed text beats a shorter one that could also match
  const fixed = s => s.replace(/\{\d\}/g, '').length;
  for (const row of [...PATTERNS].sort((x, y) => fixed(y[0]) - fixed(x[0]))) {
    if (!row[TR_COL]) continue;
    const re = new RegExp('^' + row[0].split(/(\{\d\})/).map(p => (/^\{\d\}$/.test(p) ? '([\\s\\S]+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$');
    TR_PATS.push([re, row[TR_COL]]);
  }
}

// ---- kinship labels, e.g. "great-grandfather", "half-sister", "3rd cousin, 1× removed" ----
const REL_BASE = {
  son: ['ابن', 'ወዲ'], daughter: ['ابنة', 'ጓል'], child: ['ابن/ابنة', 'ቆልዓ'],
  father: ['أب', 'ኣቦ'], mother: ['أم', 'ኣደ'], parent: ['والد/والدة', 'ወላዲ'],
  brother: ['أخ', 'ሓው'], sister: ['أخت', 'ሓፍቲ'], sibling: ['أخ/أخت', 'ሓው/ሓፍቲ'],
  nephew: ['ابن الأخ/الأخت', 'ወዲ ሓው/ሓፍቲ'], niece: ['ابنة الأخ/الأخت', 'ጓል ሓው/ሓፍቲ'], 'nephew/niece': ['ابن/ابنة الأخ أو الأخت', 'ወዲ/ጓል ሓው/ሓፍቲ'],
  uncle: ['عم/خال', 'ሓወቦይ/ሓው ኣደ'], aunt: ['عمة/خالة', 'ሓፍቲ ኣቦ/ኣደ'], 'aunt/uncle': ['عم/عمة أو خال/خالة', 'ሓወቦይ/ሓፍቲ ኣቦ ወይ ኣደ'],
  husband: ['زوج', 'ሰብኣይ'], wife: ['زوجة', 'ሰበይቲ'], spouse: ['الزوج/الزوجة', 'መጻምድቲ'],
  grandson: ['حفيد', 'ፍሮ (ወዲ)'], granddaughter: ['حفيدة', 'ፍሮ (ጓል)'], grandchild: ['حفيد/حفيدة', 'ፍሮ'],
  grandfather: ['جد', 'ኣቦሓጎ'], grandmother: ['جدة', 'ኣደሓጎ'], grandparent: ['جد/جدة', 'ሓጎ'],
  granduncle: ['عم/خال الوالد', 'ሓው ኣቦሓጎ/ኣደሓጎ'], grandaunt: ['عمة/خالة الوالد', 'ሓፍቲ ኣቦሓጎ/ኣደሓጎ'], 'grandaunt/uncle': ['عم/عمة الوالد', 'ሓው/ሓፍቲ ኣቦሓጎ/ኣደሓጎ'],
  grandnephew: ['حفيد الأخ/الأخت', 'ፍሮ ሓው/ሓፍቲ'], grandniece: ['حفيدة الأخ/الأخت', 'ፍሮ ሓው/ሓፍቲ'], 'grandnephew/niece': ['حفيد/حفيدة الأخ أو الأخت', 'ፍሮ ሓው/ሓፍቲ'],
};
const REL_WORDS = {
  samePerson: ['الشخص نفسه', 'ሓደ ዝኾነ ሰብ'],
  half: ['غير شقيق: ', 'ሓደ-ወላዲ: '],
  cousin: n => [`ابن/ابنة عم أو خال (الدرجة ${n})`, `ወዲ/ጓል ሓወቦይ (ደረጃ ${n})`],
  removed: n => [` — بفارق ${n} ${n === '1' ? 'جيل' : 'أجيال'}`, ` — ${n} ወለዶ ፍልልይ`],
  far: n => [`، أبعد بـ ${n} ${n === '1' ? 'جيل' : 'أجيال'}`, `፣ ${n} ወለዶ ዝረሓቐ`],
  kin: ['صلة القرابة', 'ዝምድና'],
  inlaw: ['قريب الزوج/الزوجة', 'ዘመድ መጻምድቲ'],
};
function trTerm(raw) {
  let s = raw.toLowerCase().trim();
  if (s === 'the same person') return REL_WORDS.samePerson[TR_COL - 1];
  const c = /^(\d+)(?:st|nd|rd|th) cousin(?:, (\d+)× removed)?$/.exec(s);
  if (c) return REL_WORDS.cousin(c[1])[TR_COL - 1] + (c[2] ? REL_WORDS.removed(c[2])[TR_COL - 1] : '');
  let half = false, far = 0;
  if (s.startsWith('half-')) { half = true; s = s.slice(5); }
  const g = /^(?:(\d+)×great-|(great-))/.exec(s);
  if (g) { far = g[1] ? +g[1] : 1; s = s.slice(g[0].length); }
  const base = REL_BASE[s];
  if (!base) return null;
  let out = base[TR_COL - 1];
  if (half) out = REL_WORDS.half[TR_COL - 1] + out;
  if (far) out += REL_WORDS.far(String(far))[TR_COL - 1];
  return out;
}
function trRelation(s) {
  let m;
  if ((m = /^Your spouse's (.+)$/i.exec(s))) { const x = trTerm(m[1]); return x && `${REL_WORDS.inlaw[TR_COL - 1]}: ${x}`; }
  if ((m = /^(husband|wife|spouse) of your (.+)$/i.exec(s))) { const a = trTerm(m[1]), b = trTerm(m[2]); return a && b && `${a} ${b}`; }
  if ((m = /^Your (.+)$/.exec(s))) { const x = trTerm(m[1]); return x && `${REL_WORDS.kin[TR_COL - 1]}: ${x}`; }
  return null;
}

// ---- core lookup ----
function trString(s) {
  if (typeof s !== 'string' || LANG === 'en') return null;
  if (!TR_EXACT) trBuild();
  if (!TR_COL) return null;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  const core = m[2];
  if (!core || !/[A-Za-z]/.test(core)) return null;
  let out = TR_EXACT.get(core);
  if (out == null) out = trRelation(core);
  if (out == null) {
    for (const [re, tpl] of TR_PATS) {
      const g = re.exec(core);
      if (g) { out = tpl.replace(/\{(\d)\}/g, (_, i) => { const v = g[+i + 1]; return v == null ? '' : (TR_EXACT.get(v) ?? trRelation(v) ?? trTerm(v) ?? v); }); break; }
    }
  }
  return out == null ? null : m[1] + out + m[3];
}
const trMsg = s => trString(s) ?? s;

function trText(n) {
  const rec = TR_ORIG.get(n), cur = n.nodeValue;
  if (rec) { if (cur === rec.tr) return; TR_ORIG.delete(n); }   // the app changed it since: treat as new text
  const out = trString(cur);
  if (out != null && out !== cur) { TR_ORIG.set(n, { en: cur, tr: out }); n.nodeValue = out; }
}
function trAttr(el, a) {
  const cur = el.getAttribute(a); if (cur == null) return;
  const rec = (TR_AORIG.get(el) || {})[a];
  if (rec && cur === rec.tr) return;
  const out = trString(cur);
  if (out != null && out !== cur) { const o = TR_AORIG.get(el) || {}; o[a] = { en: cur, tr: out }; TR_AORIG.set(el, o); el.setAttribute(a, out); }
}
function trTree(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (!root.parentElement || !root.parentElement.closest(TR_SKIP)) trText(root); return; }
  if (root.nodeType !== 1 || root.closest('[data-notr]')) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const els = [root];
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { if (!n.parentElement.closest(TR_SKIP)) trText(n); }
    else els.push(n);
  }
  for (const el of els) if (!el.closest(TR_SKIP_ATTR)) for (const a of TR_ATTRS) if (el.hasAttribute(a)) trAttr(el, a);
}
// switch language: put English back, rebuild tables, translate again
function trRetranslate() {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { const r = TR_ORIG.get(n); if (r && n.nodeValue === r.tr) n.nodeValue = r.en; TR_ORIG.delete(n); }
    else { const o = TR_AORIG.get(n); if (o) for (const a in o) if (n.getAttribute(a) === o[a].tr) n.setAttribute(a, o[a].en); TR_AORIG.delete(n); }
  }
  trBuild();
  if (LANG !== 'en') trTree(document.body);
}

let trObs = null;
function trStart() {
  trBuild();
  if (LANG !== 'en') trTree(document.body);
  trObs = new MutationObserver(list => {
    if (LANG === 'en') return;
    for (const m of list) {
      if (m.type === 'characterData') trTree(m.target);
      else if (m.type === 'attributes') { if (!m.target.closest(TR_SKIP_ATTR)) trAttr(m.target, m.attributeName); }
      else m.addedNodes.forEach(trTree);
    }
  });
  trObs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TR_ATTRS });
  for (const fn of ['alert', 'confirm']) { const o = window[fn].bind(window); window[fn] = msg => o(trMsg(String(msg))); }
  const op = window.prompt.bind(window); window.prompt = (msg, d) => op(trMsg(String(msg)), d);
}
// the language switcher calls this after applyI18n()
if (typeof document !== 'undefined') {
  window.trOnLangChange = () => { if (trObs) trRetranslate(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', trStart); else trStart();
}
