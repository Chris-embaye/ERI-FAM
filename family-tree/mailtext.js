// Email wording in each supported language (en / ar / ti). First-draft Arabic and Tigrinya — have a native speaker review.
'use strict';
const LANGS = ['en', 'ar', 'ti'];
const T = {
  en: {
    verifySubject: 'Verify your Eri-Fam email',
    verify: (name, url) => `Hi ${name},\n\nConfirm your email to unlock finding friends and relatives:\n${url}\n`,
    resetSubject: 'Reset your Eri-Fam password',
    reset: url => `Reset your password (valid for 1 hour):\n${url}\n\nIf you didn't ask for this, ignore this email.\n`,
    digestSubject: 'Your Eri-Fam week ahead',
    digestHi: name => `Hi ${name},\n\nHere is what is coming up in your family this week:\n`,
    bdays: 'Birthdays', events: 'Family events', today: 'today', tomorrow: 'tomorrow', inDays: n => `in ${n} days`,
    unread: n => `${n} unread message(s)`, notes: n => `${n} new alert(s)`,
    open: 'Open Eri-Fam', stop: 'Stop these weekly emails',
    actSubject: 'New activity on Eri-Fam', actFooter: 'Open Eri-Fam to see it. You can change which emails you get in Settings → Notifications.',
  },
  ar: {
    verifySubject: 'أكّد بريدك الإلكتروني في Eri-Fam',
    verify: (name, url) => `مرحبًا ${name}،\n\nأكّد بريدك الإلكتروني لتتمكن من العثور على الأصدقاء والأقارب:\n${url}\n`,
    resetSubject: 'إعادة تعيين كلمة مرور Eri-Fam',
    reset: url => `أعد تعيين كلمة المرور (صالح لمدة ساعة واحدة):\n${url}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.\n`,
    digestSubject: 'أسبوعك في Eri-Fam',
    digestHi: name => `مرحبًا ${name}،\n\nإليك ما ينتظر عائلتك هذا الأسبوع:\n`,
    bdays: 'أعياد الميلاد', events: 'مناسبات العائلة', today: 'اليوم', tomorrow: 'غدًا', inDays: n => `بعد ${n} أيام`,
    unread: n => `${n} رسائل غير مقروءة`, notes: n => `${n} تنبيهات جديدة`,
    open: 'افتح Eri-Fam', stop: 'إيقاف هذه الرسائل الأسبوعية',
    actSubject: 'نشاط جديد في Eri-Fam', actFooter: 'افتح Eri-Fam لرؤيته. يمكنك تغيير الرسائل التي تصلك من الإعدادات ← الإشعارات.',
  },
  ti: {
    verifySubject: 'ኢሜይልካ ኣብ Eri-Fam ኣረጋግጽ',
    verify: (name, url) => `ሰላም ${name}፣\n\nፈተውትን ዘመድን ንምርካብ ኢሜይልካ ኣረጋግጽ፦\n${url}\n`,
    resetSubject: 'ቃል-ምስጢር Eri-Fam ዳግማይ ኣቐምጥ',
    reset: url => `ቃል-ምስጢርካ ዳግማይ ኣቐምጥ (ን1 ሰዓት ዝሰርሕ)፦\n${url}\n\nንስኻ እንተዘይሓተትካ፡ ነዛ መልእኽቲ ሕደግ።\n`,
    digestSubject: 'ሰሙንካ ኣብ Eri-Fam',
    digestHi: name => `ሰላም ${name}፣\n\nኣብዚ ሰሙን ኣብ ስድራቤትካ ዘሎ እዚ እዩ፦\n`,
    bdays: 'ልደታት', events: 'ናይ ስድራቤት ፍጻመታት', today: 'ሎሚ', tomorrow: 'ጽባሕ', inDays: n => `ኣብ ${n} መዓልታት`,
    unread: n => `${n} ዘይተነበቡ መልእኽታት`, notes: n => `${n} ሓደስቲ መተሓሳሰቢታት`,
    open: 'Eri-Fam ክፈት', stop: 'እዘን ሰሙናዊ ኢሜይላት ኣቋርጽ',
    actSubject: 'ሓድሽ ንጥፈት ኣብ Eri-Fam', actFooter: 'ንምርኣይ Eri-Fam ክፈት። ኣየናይ ኢሜይላት ከም እተእትው ካብ ቅጥዕታት ← መተሓሳሰቢታት ክትቅይር ትኽእል።',
  },
};
const pick = lang => T[LANGS.includes(lang) ? lang : 'en'];
const when = (t, n) => (n === 0 ? t.today : n === 1 ? t.tomorrow : t.inDays(n));
function digestMail(lang, name, d, unsubUrl, openUrl) {
  const t = pick(lang); let text = t.digestHi(name);
  if (d.birthdays.length) text += `\n${t.bdays}\n` + d.birthdays.map(b => `  • ${b.name} — ${when(t, b.inDays)}`).join('\n') + '\n';
  if (d.events.length) text += `\n${t.events}\n` + d.events.map(e => `  • ${e.title} — ${e.date}`).join('\n') + '\n';
  const more = [d.unread && t.unread(d.unread), d.notes && t.notes(d.notes)].filter(Boolean);
  if (more.length) text += `\n${more.join(' · ')}\n`;
  text += `\n${t.open}: ${openUrl}\n${t.stop}: ${unsubUrl}\n`;
  return { subject: t.digestSubject, text };
}
const activityMail = (lang, text) => ({ subject: pick(lang).actSubject, text: `${text}\n\n${pick(lang).actFooter}` });
module.exports = { LANGS, digestMail, activityMail, verifyMail: (lang, name, url) => ({ subject: pick(lang).verifySubject, text: pick(lang).verify(name, url) }),
  resetMail: (lang, url) => ({ subject: pick(lang).resetSubject, text: pick(lang).reset(url) }) };
