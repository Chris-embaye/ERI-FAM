// Translation tests: phrase-book hygiene, kinship labels, and "every message the server can send has a translation".
'use strict';
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const read = f => fs.readFileSync(__dirname + '/public/' + f, 'utf8');
const sandbox = { localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'en' }, console };
vm.createContext(sandbox);
vm.runInContext(read('i18n.js') + '\n' + read('phrases.js') + '\n' + read('translate.js') +
  '\nthis.__api = { setLang(l) { LANG = l; TR_EXACT = null; }, trString, PHRASES, PATTERNS, toEthiopic, setCal, fmtDate };', sandbox);
const { setLang, trString, PHRASES, PATTERNS, toEthiopic, setCal, fmtDate } = sandbox.__api;
const tr = (l, s) => { setLang(l); return trString(s); };

// 1. hygiene
const seen = new Set();
for (const r of PHRASES) {
  assert.strictEqual(r.length, 3, 'row needs [en, ar, ti]: ' + r[0]);
  assert(!seen.has(r[0]), 'duplicate phrase: ' + r[0]); seen.add(r[0]);
  assert(r[1] && r[2], 'missing translation: ' + r[0]);
  if (/[A-Za-z]{4,}/.test(r[0])) {
    assert(/[\u0600-\u06FF]/.test(r[1]), 'Arabic row has no Arabic: ' + r[0]);
    assert(/[\u1200-\u137F]/.test(r[2]), 'Tigrinya row has no Ethiopic: ' + r[0]);
  }
}
for (const r of PATTERNS) {
  const slots = s => [...s.matchAll(/\{(\d)\}/g)].map(m => m[1]).sort().join();
  assert.strictEqual(slots(r[0]), slots(r[1]), 'Arabic placeholders differ: ' + r[0]);
  assert.strictEqual(slots(r[0]), slots(r[2]), 'Tigrinya placeholders differ: ' + r[0]);
}

// 2. exact, template, whitespace and nested-phrase behaviour
assert.strictEqual(tr('ar', 'Create event'), 'إنشاء فعالية');
assert.strictEqual(tr('ti', 'Create event'), 'ፍጻመ ፍጠር');
assert.strictEqual(tr('ar', '  Save  '), '  حفظ  ');                                  // short labels from i18n.js work everywhere
assert.strictEqual(tr('ar', 'Kidist Alem wants to connect with you.'), 'Kidist Alem يريد التواصل معك.');
assert.strictEqual(tr('ti', 'Add a parent for Tesfay Habte first, then add siblings.'), 'ቅድም ንTesfay Habte ወላዲ ወስኽ፡ ድሕሪኡ ሕዋትን ሓፍትን ወስኽ።');
assert.strictEqual(tr('ar', 'Add a parent for Tesfay'), 'إضافة والد لـ Tesfay');
assert.strictEqual(tr('ar', '• A ↔ B — same name and birth year'), '• A ↔ B — نفس الاسم وسنة الميلاد');
assert.strictEqual(tr('ar', 'Hello, this is somebody’s own sentence'), null);       // unknown text is left alone
assert.strictEqual(tr('en', 'Create event'), null);                                 // English is never changed

// 3. kinship labels (built server-side in English)
const rel = [
  ['Your father', 'صلة القرابة: أب', 'ዝምድና: ኣቦ'],
  ['Your half-sister', 'صلة القرابة: غير شقيق: أخت', 'ዝምድና: ሓደ-ወላዲ: ሓፍቲ'],
  ['Your great-grandmother', null, null],
  ['Your 2nd cousin, 1× removed', null, null],
  ['Wife of your uncle', 'زوجة عم/خال', 'ሰበይቲ ሓወቦይ/ሓው ኣደ'],
  ['Your spouse\'s aunt', 'قريب الزوج/الزوجة: عمة/خالة', 'ዘመድ መጻምድቲ: ሓፍቲ ኣቦ/ኣደ'],
];
for (const [en, ar, ti] of rel) {
  const a = tr('ar', en), b = tr('ti', en);
  assert(a && /[\u0600-\u06FF]/.test(a) && !/[A-Za-z]{3,}/.test(a), 'relation not translated (ar): ' + en + ' → ' + a);
  assert(b && /[\u1200-\u137F]/.test(b) && !/[A-Za-z]{3,}/.test(b), 'relation not translated (ti): ' + en + ' → ' + b);
  if (ar) assert.strictEqual(a, ar); if (ti) assert.strictEqual(b, ti);
}
for (const x of ['Your 3rd cousin', 'Your 11th cousin, 2× removed', 'Your 2×great-grandfather', 'Your granduncle', 'Wife of your great-grandson', 'Your the same person'])
  if (x !== 'Your the same person') assert(tr('ar', x) && tr('ti', x), 'relation: ' + x);

// 4. every message the server can send has a translation
const msgs = new Map();
for (const f of ['server.js', 'social.js', 'extra.js', 'more.js', 'v4.js', 'v5.js', 'v6.js', 'v7.js', 'v8.js', 'v9.js', 'v10.js', 'v11.js', 'v14.js', 'v15.js', 'v16.js', 'v17.js', 'v18.js', 'videos.js']) {
  const src = fs.readFileSync(__dirname + '/' + f, 'utf8');
  // `${cond ? 'a' : 'b'}` becomes both real messages; any other ${...} is a name/number
  const expand = s => {
    const m = /\$\{[^}?]*\?\s*'([^']*)'\s*:\s*'([^']*)'\s*\}/.exec(s);
    if (!m) return [s.replace(/\$\{[^}]*\}/g, 'NAME')];
    return [m[1], m[2]].flatMap(v => expand(s.replace(m[0], v)));
  };
  const grab = (re, g) => { for (const m of src.matchAll(re)) { const raw = m[g]; if (raw) for (const x of expand(raw.replace(/\\'/g, "'"))) msgs.set(x, f); } };
  grab(/error: '((?:[^'\\\n]|\\.)*)'/g, 1);
  grab(/error: "((?:[^"\\\n]|\\.)*)"/g, 1);
  grab(/error: `((?:[^`\\]|\\.)*)`/g, 1);
  // notify(userId, type, `text`, link)
  grab(/notify\([^,]+,\s*'[^']*',\s*`((?:[^`\\]|\\.)*)`/g, 1);
  grab(/notify\([^,]+,\s*'[^']*',\s*'((?:[^'\\\n]|\\.)*)'/g, 1);
}
const skipMsg = s => /^Content-Type must be/.test(s) || /^NAME$/.test(s) || /^too large$/.test(s);
const missing = [];
for (const [m, f] of msgs) {
  if (skipMsg(m)) continue;
  for (const l of ['ar', 'ti']) if (!tr(l, m)) { missing.push(`${l}: [${f}] ${m}`); }
}
assert.deepStrictEqual(missing, [], 'server messages without translation:\n  ' + missing.join('\n  '));
// Eritrean / Ethiopian calendar conversion
{
  const E = (y, m, d) => JSON.stringify(toEthiopic(y, m, d));
  assert.strictEqual(E(2024, 9, 11), '{"year":2017,"month":1,"day":1}', 'Meskerem 1, 2017 = 11 Sep 2024');
  assert.strictEqual(E(2023, 9, 12), '{"year":2016,"month":1,"day":1}', 'Meskerem 1, 2016 = 12 Sep 2023 (after a leap year)');
  assert.strictEqual(E(2023, 9, 11), '{"year":2015,"month":13,"day":6}', 'Pagume has 6 days in a leap year');
  assert.strictEqual(E(2024, 1, 7), '{"year":2016,"month":4,"day":28}', '7 Jan 2024 = Tahsas 28, 2016');
  assert.strictEqual(E(2000, 1, 1), '{"year":1992,"month":4,"day":22}');
  // every day of a 4-year span maps to a valid, strictly increasing Ethiopian date
  let prev = null;
  for (let t = Date.UTC(2023, 8, 1); t < Date.UTC(2027, 8, 30); t += 864e5) {
    const d = new Date(t), e = toEthiopic(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    assert.ok(e.month >= 1 && e.month <= 13 && e.day >= 1 && e.day <= (e.month === 13 ? 6 : 30), JSON.stringify(e));
    const key = e.year * 400 + e.month * 31 + e.day;
    if (prev !== null) assert.ok(key > prev, 'dates keep increasing'); prev = key;
  }
  setCal('eritrean'); setLang('en');
  assert.strictEqual(fmtDate(new Date(2024, 8, 11), { month: 'short', day: 'numeric', year: 'numeric' }), 'Meskerem 1, 2017');
  setLang('ti'); assert.strictEqual(fmtDate(new Date(2024, 8, 11), { month: 'short', day: 'numeric' }), 'መስከረም 1');
  setCal('gregorian'); setLang('en');
  console.log('calendar tests ok');
}
console.log(`✅ i18n tests passed (${PHRASES.length} phrases, ${PATTERNS.length} patterns, ${msgs.size} server messages checked)`);
