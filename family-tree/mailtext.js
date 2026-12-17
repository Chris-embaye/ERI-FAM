// Email wording in each supported language (en / ar / ti). First-draft Arabic and Tigrinya — have a native speaker review.
'use strict';
const LANGS = ['en', 'ar', 'ti'];
const T = {
  en: {
    verifySubject: 'Verify your Eri-Fam email',
    verify: (name, url) => `Hi ${name},\n\nConfirm your email to unlock finding friends and relatives:\n${url}\n`,
    resetSubject: 'Reset your Eri-Fam password',
    reset: url => `Reset your password (valid for 1 hour):\n${url}\n\nIf you didn't ask for this, ignore this email.\n`,
  },
  ar: {
    verifySubject: 'أكّد بريدك الإلكتروني في Eri-Fam',
    verify: (name, url) => `مرحبًا ${name}،\n\nأكّد بريدك الإلكتروني لتتمكن من العثور على الأصدقاء والأقارب:\n${url}\n`,
    resetSubject: 'إعادة تعيين كلمة مرور Eri-Fam',
    reset: url => `أعد تعيين كلمة المرور (صالح لمدة ساعة واحدة):\n${url}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.\n`,
  },
  ti: {
    verifySubject: 'ኢሜይልካ ኣብ Eri-Fam ኣረጋግጽ',
    verify: (name, url) => `ሰላም ${name}፣\n\nፈተውትን ዘመድን ንምርካብ ኢሜይልካ ኣረጋግጽ፦\n${url}\n`,
    resetSubject: 'ቃል-ምስጢር Eri-Fam ዳግማይ ኣቐምጥ',
    reset: url => `ቃል-ምስጢርካ ዳግማይ ኣቐምጥ (ን1 ሰዓት ዝሰርሕ)፦\n${url}\n\nንስኻ እንተዘይሓተትካ፡ ነዛ መልእኽቲ ሕደግ።\n`,
  },
};
const pick = lang => T[LANGS.includes(lang) ? lang : 'en'];
module.exports = { LANGS, verifyMail: (lang, name, url) => ({ subject: pick(lang).verifySubject, text: pick(lang).verify(name, url) }),
  resetMail: (lang, url) => ({ subject: pick(lang).resetSubject, text: pick(lang).reset(url) }) };
