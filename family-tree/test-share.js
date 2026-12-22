// Static checks for the Share feature: files wired in, every Share button present, every new UI sentence translated. node test-share.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, 'public', f), 'utf8');
const html = read('index.html'), sw = read('sw.js');
assert.ok(html.includes('<script src="/v13.js"></script>'), 'v13.js is loaded');
assert.ok(sw.includes("'/v13.js'"), 'v13.js is cached for offline use');
new vm.Script(read('v13.js'));
// deep links only ever carry a short safe id
const v13 = read('v13.js');
assert.ok(v13.includes('/^[A-Za-z0-9_-]{1,64}$/'), 'link ids are validated');
for (const k of ['event', 'group', 'user', 'memorial']) assert.ok(v13.includes(`'${k}'`), 'deep link: ' + k);
// where the buttons are
assert.ok(read('extras.js').includes("heading: 'Share this event'") && read('extras.js').includes("heading: 'Share this memorial page'") && read('extras.js').includes('sharePicture(x.url'));
assert.ok(read('social.js').includes("heading: 'Share this group'") && read('social.js').includes("g.privacy !== 'private'"), 'private groups cannot be shared');
assert.ok(read('social.js').includes('opts.share ? ['), 'photo viewer share is opt-in');
assert.ok(read('feed.js').includes("heading: 'Share my profile'"));
// every sentence the new Share window shows has an Arabic and a Tigrinya version
const ctx = { window: {}, self: {} }; vm.createContext(ctx);
vm.runInContext(read('phrases.js') + '\n;globalThis.__P = (typeof PHRASES !== "undefined" ? PHRASES : (typeof AR_TI !== "undefined" ? AR_TI : null));', ctx);
const rows = ctx.__P; assert.ok(Array.isArray(rows) && rows.length > 500, 'phrase book found');
const have = new Set(rows.filter(r => r[1] && r[2]).map(r => r[0]));
for (const s of ['Share…', 'Share this event', 'Share this memorial page', 'Share this group', 'Share my profile', 'Share photo', 'Share', 'Copy link', 'WhatsApp', 'Link copied.',
  'Only people in your family tree can open this event.', 'Only people in your family tree can open this page.', 'Photo saved to your device.', 'That photo could not be shared.']) assert.ok(have.has(s), 'translated: ' + s);

// the message that is sent follows the language chosen in the Share window, whatever language the app is in
const store = {}, sandbox = { localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { language: 'en-US' }, location: { search: '', pathname: '/', origin: 'https://x.test' }, history: { replaceState() {} }, console };
vm.createContext(sandbox);
vm.runInContext(read('i18n.js') + '\n' + read('v13.js') + '\n;globalThis.__T = { shareText, shareLang, SHARE_LANGS, dateIn, get LANG() { return LANG; } };', sandbox);
const T = sandbox.__T;
assert.strictEqual(T.SHARE_LANGS.map(l => l[0]).join(), 'en,ar,ti');
const ev = { title: 'Reunion', date: '2027-08-14', time: '15:00', place: 'Asmara' };
const en = T.shareText('event', ev, 'en'), ar = T.shareText('event', ev, 'ar'), ti = T.shareText('event', ev, 'ti');
assert.ok(/Join us on Eri-Fam/.test(en) && en.includes('August') && en.includes('at 15:00'), en);
assert.ok(/انضمّوا إلينا/.test(ar) && ar.includes('الساعة 15:00') && !/Join us/.test(ar), ar);
assert.ok(/ምሳና ተሓበሩ/.test(ti) && ti.includes('ነሓሰ') && ti.includes('ሰዓት 15:00') && !/Join us/.test(ti), ti);   // Ge'ez month name, no English sentence
assert.strictEqual(T.LANG, 'en', 'formatting a date in another language does not change the app language');
for (const [kind, d] of [['group', { name: 'Adi Keih' }], ['memorial', { name: 'Selam', born: 1930, died: 2015 }], ['profile', { name: 'Kidist' }]]) {
  const m = ['en', 'ar', 'ti'].map(l => T.shareText(kind, d, l));
  assert.strictEqual(new Set(m).size, 3, kind + ' differs per language');
  for (const x of m) assert.ok(x.includes(d.name) && x.includes('Eri-Fam'), x);
}
assert.ok(T.shareText('memorial', { name: 'N', died: 2000 }, 'ar').includes('؟'), 'unknown birth year');
assert.strictEqual(T.shareLang(), 'en'); store.shareLang = 'ti'; assert.strictEqual(T.shareLang(), 'ti', 'the last choice is remembered');
store.shareLang = 'xx'; assert.strictEqual(T.shareLang(), 'en', 'an unknown value falls back');
assert.ok(have.has('Message language'));
console.log('✅ share tests passed');
