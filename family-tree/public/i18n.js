'use strict';
// Languages: English, Tigrinya (ትግርኛ), Arabic (العربية, right-to-left).
// Short labels live here; everything else is translated by translate.js using the phrase book in phrases.js.
// Anything missing falls back to English.
// These are first drafts — please have native speakers review them.
const I18N = {
  en: {
    nav_home: 'Home', nav_tree: 'Family Tree', nav_find: 'Find People', nav_messages: 'Messages', nav_alerts: 'Alerts',
    search_ph: 'Search people…', tagline: 'Build your family tree and bring relatives, childhood friends and old neighbors together.',
    name_ph: 'Full name', email_ph: 'Email', password_ph: 'Password (8+ characters)', new_password_ph: 'New password (8+ characters)',
    create: 'Create account', login: 'Log in', have_account: 'I already have an account', new_account: 'Create new account',
    forgot: 'Forgot password?', send_reset: 'Send reset link', set_pw: 'Set new password', back_login: 'Back to log in',
    find_in_tree: 'Find in tree…', composer_ph: 'Share something with your family…', post: 'Post', aud_family: 'Family', aud_friends: 'Family & friends', photo: 'Photo',
    like: 'Like', liked: 'Liked', comment: 'Comment', comment_ph: 'Write a comment…', delete: 'Delete', no_posts: 'No posts yet. Share the first one!',
    suggestions: 'People you may know', relatives: 'Relatives on Eri-Fam', shortcuts: 'Shortcuts',
    profile: 'Profile', settings: 'Settings & privacy', language: 'Language', dark: 'Dark mode', logout: 'Log out',
    export_ged: 'Export tree (GEDCOM)', import_ged: 'Import tree (GEDCOM)',
    fit: 'Fit', download_img: 'Download image', print: 'Print / PDF',
    message: 'Message', add_friend: 'Add friend', edit_photo: 'Change photo', save: 'Save', cancel: 'Cancel',
    connect: 'Connect', accept: 'Accept', decline: 'Decline', search: 'Search', discover_title: 'Find people from your past',
    verify_banner: 'Please verify your email to find people and send requests.', resend: 'Resend email',
    your_family: 'Your family', more: 'Show more', posts: 'Posts', about: 'About', privacy: 'Privacy',
    relation_you: 'Relationship to you', skip: 'Skip', next: 'Next', finish: 'Finish',
    just_now: 'just now', u_m: 'm', u_h: 'h', u_d: 'd', you: 'You', born_l: 'b.', died_l: 'd.',
  },
  ti: {
    nav_home: 'ቤት', nav_tree: 'ጉንዶ ስድራቤት', nav_find: 'ሰባት ድለ', nav_messages: 'መልእኽትታት', nav_alerts: 'ሓበሬታታት',
    search_ph: 'ሰባት ድለ…', tagline: 'ጉንዶ ስድራቤትካ ሃንጽ፡ ዘመድካን ናይ ቆልዕነት ፈተውትኻን ጎረባብትኻን ኣሳንይ።',
    name_ph: 'ምሉእ ስም', email_ph: 'ኢሜይል', password_ph: 'ፓስዎርድ (8+ ፊደላት)', new_password_ph: 'ሓድሽ ፓስዎርድ (8+ ፊደላት)',
    create: 'ኣካውንት ፍጠር', login: 'እቶ', have_account: 'ኣካውንት ኣለኒ', new_account: 'ሓድሽ ኣካውንት ፍጠር',
    forgot: 'ፓስዎርድ ረሲዕካዮ?', send_reset: 'ናይ ምሕዳስ ሊንክ ሰደድ', set_pw: 'ሓድሽ ፓስዎርድ ኣቐምጥ', back_login: 'ናብ ምእታው ተመለስ',
    find_in_tree: 'ኣብ ጉንዶ ድለ…', composer_ph: 'ምስ ስድራቤትካ ሓደ ነገር ኣካፍል…', post: 'ለጥፍ', aud_family: 'ስድራቤት', aud_friends: 'ስድራቤትን ፈተውትን', photo: 'ስእሊ',
    like: 'ፍተው', liked: 'ፈቲወዮ', comment: 'ርእይቶ', comment_ph: 'ርእይቶ ጸሓፍ…', delete: 'ሰርዝ', no_posts: 'ክሳብ ሎሚ ዝተለጠፈ የለን። ቀዳማይ ኩን!',
    suggestions: 'ክትፈልጡ ትኽእሉ', relatives: 'ዘመድ ኣብ Eri-Fam', shortcuts: 'ቀሊል መንገዲ',
    profile: 'ፕሮፋይል', settings: 'ቅጥዕታትን ብሕትውናን', language: 'ቋንቋ', dark: 'ጸሊም ዝርዝር', logout: 'ውጻእ',
    export_ged: 'ጉንዶ ኣውጽእ (GEDCOM)', import_ged: 'ጉንዶ ኣእቱ (GEDCOM)',
    fit: 'ኣመዓራርይ', download_img: 'ስእሊ ኣውርድ', print: 'ሕተም / PDF',
    message: 'መልእኽቲ', add_friend: 'ፈታዊ ወስኽ', edit_photo: 'ስእሊ ቀይር', save: 'ኣቐምጥ', cancel: 'ሰርዝ',
    connect: 'ተራኸብ', accept: 'ተቐበል', decline: 'ኣይፋል', search: 'ድለ', discover_title: 'ካብ ዝሓለፈ ህይወትካ ሰባት ድለ',
    verify_banner: 'ሰባት ንምድላይን ሕቶታት ንምልኣኽን ኢሜይልካ ኣረጋግጽ።', resend: 'ኢሜይል ዳግም ሰደድ',
    your_family: 'ስድራቤትካ', more: 'ብዙሕ ርአ', posts: 'ጽሑፋት', about: 'ብዛዕባ', privacy: 'ብሕትውና',
    relation_you: 'ምስ ኣንተ ዘለዎ ዝምድና', skip: 'ዝለል', next: 'ቀጻሊ', finish: 'ወድእ',
    just_now: 'ሕጂ', u_m: 'ደ', u_h: 'ሰ', u_d: 'መ', you: 'ንስኻ', born_l: 'ተወሊዱ', died_l: 'ሞይቱ',
  },
  ar: {
    nav_home: 'الرئيسية', nav_tree: 'شجرة العائلة', nav_find: 'البحث عن أشخاص', nav_messages: 'الرسائل', nav_alerts: 'الإشعارات',
    search_ph: 'ابحث عن أشخاص…', tagline: 'ابنِ شجرة عائلتك واجمع الأقارب وأصدقاء الطفولة والجيران القدامى.',
    name_ph: 'الاسم الكامل', email_ph: 'البريد الإلكتروني', password_ph: 'كلمة المرور (8 أحرف أو أكثر)', new_password_ph: 'كلمة مرور جديدة (8 أحرف أو أكثر)',
    create: 'إنشاء حساب', login: 'تسجيل الدخول', have_account: 'لدي حساب بالفعل', new_account: 'إنشاء حساب جديد',
    forgot: 'نسيت كلمة المرور؟', send_reset: 'إرسال رابط الاستعادة', set_pw: 'تعيين كلمة مرور جديدة', back_login: 'العودة لتسجيل الدخول',
    find_in_tree: 'ابحث في الشجرة…', composer_ph: 'شارك شيئًا مع عائلتك…', post: 'نشر', aud_family: 'العائلة', aud_friends: 'العائلة والأصدقاء', photo: 'صورة',
    like: 'إعجاب', liked: 'أعجبني', comment: 'تعليق', comment_ph: 'اكتب تعليقًا…', delete: 'حذف', no_posts: 'لا توجد منشورات بعد. كن أول من ينشر!',
    suggestions: 'أشخاص قد تعرفهم', relatives: 'أقارب على Eri-Fam', shortcuts: 'اختصارات',
    profile: 'الملف الشخصي', settings: 'الإعدادات والخصوصية', language: 'اللغة', dark: 'الوضع الداكن', logout: 'تسجيل الخروج',
    export_ged: 'تصدير الشجرة (GEDCOM)', import_ged: 'استيراد شجرة (GEDCOM)',
    fit: 'ملاءمة', download_img: 'تنزيل الصورة', print: 'طباعة / PDF',
    message: 'رسالة', add_friend: 'إضافة صديق', edit_photo: 'تغيير الصورة', save: 'حفظ', cancel: 'إلغاء',
    connect: 'تواصل', accept: 'قبول', decline: 'رفض', search: 'بحث', discover_title: 'ابحث عن أشخاص من ماضيك',
    verify_banner: 'يرجى تأكيد بريدك الإلكتروني للبحث عن الأشخاص وإرسال الطلبات.', resend: 'إعادة إرسال البريد',
    your_family: 'عائلتك', more: 'عرض المزيد', posts: 'المنشورات', about: 'نبذة', privacy: 'الخصوصية',
    relation_you: 'صلة القرابة بك', skip: 'تخطي', next: 'التالي', finish: 'إنهاء',
    just_now: 'الآن', u_m: ' د', u_h: ' س', u_d: ' ي', you: 'أنت', born_l: 'وُلد', died_l: 'تُوفي',
  },
};
let LANG = localStorage.getItem('lang') || ((navigator.language || 'en').slice(0, 2));
if (!I18N[LANG]) LANG = 'en';
const t = key => (I18N[LANG] && I18N[LANG][key]) || I18N.en[key] || key;
function applyI18n() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach(n => { n.textContent = t(n.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(n => { n.placeholder = t(n.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach(n => { n.title = t(n.dataset.i18nTitle); });
  document.querySelectorAll('.lang-select').forEach(s => { s.value = LANG; });
}
function setLang(l) {
  if (!I18N[l]) return;
  LANG = l; localStorage.setItem('lang', l); applyI18n();
  if (window.trOnLangChange) trOnLangChange();
  if (window.onLangChange) onLangChange();
}

// Dates: Arabic uses the browser's formatter; browsers can't format Tigrinya dates, so we build them from month names.
const TI_MONTHS = ['ጥሪ', 'ለካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰነ', 'ሓምለ', 'ነሓሰ', 'መስከረም', 'ጥቅምቲ', 'ሕዳር', 'ታሕሳስ'];
// ----- Eritrean / Ethiopian calendar (13 months: 12 of 30 days + Pagume of 5 or 6 days) -----
const ETH_MONTHS = {
  en: ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'],
  ti: ['መስከረም', 'ጥቅምቲ', 'ሕዳር', 'ታሕሳስ', 'ጥሪ', 'ለካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰነ', 'ሓምለ', 'ነሓሰ', 'ጳጉሜን'],
  ar: ['مسكرم', 'تكمت', 'هدار', 'تحساس', 'تر', 'يكاتيت', 'مجابيت', 'مياز يا', 'جنبوت', 'سني', 'حمل', 'نهسي', 'باجمي'],
};
ETH_MONTHS.ar[7] = 'ميازيا';
const _div = (a, b) => Math.floor(a / b), _mod = (a, b) => a - b * Math.floor(a / b);
// year, month (1–13), day of a Gregorian calendar date (only the calendar day matters, not the time)
function toEthiopic(y, m, d) {
  const a = _div(14 - m, 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  const jdn = d + _div(153 * mm + 2, 5) + 365 * yy + _div(yy, 4) - _div(yy, 100) + _div(yy, 400) - 32045;
  const r = _mod(jdn - 1723856, 1461), n = _mod(r, 365) + 365 * _div(r, 1460);
  return { year: 4 * _div(jdn - 1723856, 1461) + _div(r, 365) - _div(r, 1460), month: _div(n, 30) + 1, day: _mod(n, 30) + 1 };
}
let CAL = localStorage.getItem('cal') === 'eritrean' ? 'eritrean' : 'gregorian';
function setCal(c) { CAL = c === 'eritrean' ? 'eritrean' : 'gregorian'; localStorage.setItem('cal', CAL); }
const calDay = ts => { const d = new Date(ts); return CAL === 'eritrean' ? toEthiopic(d.getFullYear(), d.getMonth() + 1, d.getDate()).day : d.getDate(); };

function fmtDate(ts, o) {
  const d = new Date(ts);
  if (CAL === 'eritrean' && (o.month || o.day || o.year)) {
    const e = toEthiopic(d.getFullYear(), d.getMonth() + 1, d.getDate()), L = ETH_MONTHS[LANG] || ETH_MONTHS.en, p = n => String(n).padStart(2, '0');
    const date = [o.month ? L[e.month - 1] : '', o.day ? e.day + (o.year ? ',' : '') : '', o.year ? e.year : ''].filter(Boolean).join(' ');
    return o.hour ? date + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) : date;
  }
  if (LANG !== 'ti') return d.toLocaleString(LANG === 'ar' ? 'ar' : [], o);
  const p = n => String(n).padStart(2, '0');
  return [o.month ? TI_MONTHS[d.getMonth()] : '', o.day ? d.getDate() + (o.year ? ',' : '') : '', o.year ? d.getFullYear() : '', o.hour ? `${p(d.getHours())}:${p(d.getMinutes())}` : ''].filter(Boolean).join(' ');
}
