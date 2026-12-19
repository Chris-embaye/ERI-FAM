// Notification emails follow each person's language. node test-mailtr.js
'use strict';
const assert = require('assert');
const { translateServerText } = require('./servertr');
const { activityMail } = require('./mailtext');
assert.strictEqual(translateServerText('Kidist Alem wants to connect with you.', 'ar'), 'Kidist Alem يريد التواصل معك.');
assert.strictEqual(translateServerText('Kidist Alem wants to connect with you.', 'en'), 'Kidist Alem wants to connect with you.');
assert.strictEqual(translateServerText('Some text nobody translated', 'ti'), 'Some text nobody translated');
assert.ok(/[\u1200-\u137F]/.test(translateServerText('Kidist Alem wants to connect with you.', 'ti')));
const ar = activityMail('ar', 'x'); assert.ok(/[\u0600-\u06FF]/.test(ar.subject) && /[\u0600-\u06FF]/.test(ar.text));
const ti = activityMail('ti', 'x'); assert.ok(/[\u1200-\u137F]/.test(ti.subject) && /[\u1200-\u137F]/.test(ti.text));
assert.strictEqual(activityMail('xx', 'x').subject, 'New activity on Eri-Fam');   // unknown language falls back to English
console.log('✅ notification email translation tests passed');
