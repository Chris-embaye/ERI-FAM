// Translates a server-written sentence (a notification) using the same phrase book the browser uses,
// so emails and push messages come out in each person's language. Returns the text unchanged if no translation exists.
'use strict';
const fs = require('fs'), vm = require('vm');
let api = null;
function load() {
  if (api) return api;
  const read = f => fs.readFileSync(__dirname + '/public/' + f, 'utf8');
  const sandbox = { localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'en' }, console: { log() {}, warn() {}, error() {} } };
  vm.createContext(sandbox);
  vm.runInContext(read('i18n.js') + '\n' + read('phrases.js') + '\n' + read('translate.js') + '\nthis.__api = { setLang(l) { LANG = l; TR_EXACT = null; }, trString };', sandbox);
  return (api = sandbox.__api);
}
function translateServerText(text, lang) {
  if (!text || (lang !== 'ar' && lang !== 'ti')) return text;
  try { const a = load(); a.setLang(lang); const r = a.trString(String(text)); return r == null ? text : r; } catch { return text; }
}
module.exports = { translateServerText };
