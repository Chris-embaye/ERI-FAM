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
console.log('✅ share tests passed');
