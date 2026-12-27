// Tests: matching names across Ge'ez, Arabic and Latin spellings. node test-names.js
'use strict';
const assert = require('assert');
const { toLatin, skeleton, crossSim } = require('./names');
assert.strictEqual(toLatin('መብራህቱ'), 'mebrahtu');
assert.strictEqual(toLatin('ሰላም'), 'selam');
assert.strictEqual(skeleton('Mebrahtu'), skeleton('መብራህቱ'));
assert.strictEqual(skeleton('Selam'), skeleton('Salam'));
assert.strictEqual(skeleton('Petros'), skeleton('Fetros'));
assert.strictEqual(skeleton('Tsegay'), skeleton('Zegay'));
assert.strictEqual(skeleton('Kidist'), skeleton('Kidiste'));
const hi = [['Mebrahtu Gebre', 'መብራህቱ ገብሬ'], ['Tesfay Habte', 'Tesfai Habte'], ['Haile Selassie', 'ሃይለ ሰላሴ'], ['Yohannes', 'Yohanes'], ['Kidane', 'ቅዳኔ']];
for (const [a, b] of hi) assert.ok(crossSim(a, b) >= 0.8, `${a} ~ ${b} = ${crossSim(a, b)}`);
const lo = [['Mebrahtu', 'Daniel'], ['Selam Berhe', 'Kidist Tekle'], ['Tesfay', 'Haben'], ['Ab', 'Abel'], ['ዳንኤል', 'Selam']];
for (const [a, b] of lo) assert.ok(crossSim(a, b) < 0.7, `${a} !~ ${b} = ${crossSim(a, b)}`);
assert.ok(crossSim('Mebrahtu', 'Mebrahtom') >= 0.7, 'one-letter spelling variants are close');
assert.strictEqual(crossSim('', 'x'), 0); assert.strictEqual(crossSim(null, undefined), 0);
console.log('✅ names tests passed');
