'use strict';
// One Share window used everywhere: copy link, WhatsApp, and the phone's own share menu (Messages, Telegram, …).
// Also shares a picture itself (the file, not a link) and opens deep links such as /?event=<id> or /?group=<id>.

// A link that arrives before sign-in is remembered for this tab and opened right after sign-in.
(function captureLink() {
  try {
    const q = new URLSearchParams(location.search);
    for (const k of ['event', 'group', 'user', 'memorial', 'course']) {
      const v = q.get(k);
      if (v && /^[A-Za-z0-9_-]{1,64}$/.test(v)) { sessionStorage.setItem('pendingLink', JSON.stringify({ k, v })); break; }
    }
    if (sessionStorage.getItem('pendingLink') && location.search && !/^\/(join|reset|verify|s|unsubscribe)\//.test(location.pathname)) history.replaceState(null, '', location.pathname);
  } catch (_) {}
})();

const appLink = (key, id) => `${location.origin}/?${key}=${encodeURIComponent(id)}`;

// ---- the message that is sent: the person chooses its language (English, Arabic or Tigrinya) ----
const SHARE_LANGS = [['en', 'English'], ['ar', 'العربية'], ['ti', 'ትግርኛ']];
const dateIn = (lang, ymd) => { // format a calendar date in the chosen language (keeps the person's calendar choice)
  const keep = LANG; LANG = lang;
  try { return fmtDate(new Date(ymd + 'T00:00'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } finally { LANG = keep; }
};
const SHARE_MSG = {
  event: {
    en: d => `${d.title} — ${dateIn('en', d.date)}${d.time ? ' at ' + d.time : ''}${d.place ? ', ' + d.place : ''}. Join us on Eri-Fam:`,
    ar: d => `${d.title} — ${dateIn('ar', d.date)}${d.time ? ' الساعة ' + d.time : ''}${d.place ? '، ' + d.place : ''}. انضمّوا إلينا على Eri-Fam:`,
    ti: d => `${d.title} — ${dateIn('ti', d.date)}${d.time ? ' ሰዓት ' + d.time : ''}${d.place ? '፣ ' + d.place : ''}። ኣብ Eri-Fam ምሳና ተሓበሩ:`,
  },
  group: {
    en: d => `Join the group “${d.name}” on Eri-Fam:`,
    ar: d => `انضمّوا إلى مجموعة «${d.name}» على Eri-Fam:`,
    ti: d => `ኣብ Eri-Fam ናብ ጉጅለ «${d.name}» ተሓበሩ:`,
  },
  memorial: {
    en: d => `Remembering ${d.name} (${d.born || '?'} – ${d.died}) on Eri-Fam:`,
    ar: d => `نتذكّر ${d.name} (${d.born || '؟'} – ${d.died}) على Eri-Fam:`,
    ti: d => `${d.name} (${d.born || '?'} – ${d.died}) ኣብ Eri-Fam ንዝክሮ:`,
  },
  course: {
    en: d => `Free course on Eri-Fam: “${d.title}”, taught by ${d.teacher}.`,
    ar: d => `دورة مجانية على Eri-Fam: «${d.title}» يقدّمها ${d.teacher}.`,
    ti: d => `ናጻ ትምህርቲ ኣብ Eri-Fam: «${d.title}»፣ መምህር ${d.teacher}።`,
  },
  profile: {
    en: d => `Find ${d.name} on Eri-Fam:`,
    ar: d => `ابحثوا عن ${d.name} على Eri-Fam:`,
    ti: d => `${d.name} ኣብ Eri-Fam ርከቡ:`,
  },
};
const shareText = (kind, data, lang) => (SHARE_MSG[kind][lang] || SHARE_MSG[kind].en)(data);
const shareLang = () => { const s = localStorage.getItem('shareLang'); return SHARE_LANGS.some(l => l[0] === s) ? s : (SHARE_LANGS.some(l => l[0] === LANG) ? LANG : 'en'); };

// opts: { heading, title, kind, data, url, note }  (kind + data build the message in the chosen language)
function shareSheet(opts) {
  let lang = shareLang();
  const text = () => shareText(opts.kind, opts.data, lang);
  const preview = h('div', { class: 'muted', 'data-notr': '', dir: 'auto' }, text());
  const wa = h('a', { class: 'btn-like', href: '#', target: '_blank', rel: 'noopener noreferrer' }, ic('whatsapp'), h('span', {}, 'WhatsApp'));
  const paint = () => { preview.textContent = text(); wa.href = 'https://wa.me/?text=' + encodeURIComponent(`${text()}\n${opts.url}`); };
  const sel = h('select', { 'aria-label': 'Message language' }, ...SHARE_LANGS.map(([c, n]) => h('option', { value: c, 'data-notr': '' }, n)));
  sel.value = lang; sel.onchange = () => { lang = sel.value; localStorage.setItem('shareLang', lang); paint(); };
  const copy = async () => { try { await navigator.clipboard.writeText(opts.url); toast('Link copied.'); } catch (_) { toast(opts.url); } };
  const native = async () => {
    try { await navigator.share({ title: opts.title, text: text(), url: opts.url }); closeModal(); }
    catch (e) { if (e && e.name !== 'AbortError') toast('Sharing is not available here. Copy the link instead.'); }
  };
  const row = h('div', { class: 'acts share-acts' },
    ...(navigator.share ? [h('button', { type: 'button', class: 'primary', onclick: native }, ic('share'), h('span', {}, 'Share…'))] : []),
    h('button', { type: 'button', onclick: copy }, ic('link'), h('span', {}, 'Copy link')), wa);
  paint();
  openModal(h('h3', {}, opts.heading || 'Share'), h('div', { class: 'share-preview' }, h('b', { 'data-notr': '' }, opts.title), preview),
    h('label', { class: 'share-lang' }, h('span', {}, 'Message language'), sel),
    h('input', { readonly: 'readonly', value: opts.url, 'aria-label': 'Link', onfocus: e => e.target.select() }),
    opts.note ? h('p', { class: 'muted', style: 'margin:6px 0' }, opts.note) : null, row,
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel'))));
}
const shareButton = opts => h('button', { type: 'button', class: opts.ghost ? 'ghost-btn' : '', style: opts.ghost ? 'align-self:flex-start;margin-top:6px' : '', onclick: () => shareSheet(opts) }, ic('share'), h('span', {}, 'Share'));

// Shares the picture itself where the phone allows it, otherwise saves it to the device.
async function sharePicture(url, name = 'photo') {
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('x');
    const blob = await r.blob();
    const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const file = new File([blob], `${String(name).replace(/[^\w.-]+/g, '-').slice(0, 40) || 'photo'}.${ext}`, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Eri-Fam photo' }); } catch (e) { if (e && e.name !== 'AbortError') throw e; } return; }
    const a = h('a', { href: URL.createObjectURL(blob), download: file.name }); document.body.append(a); a.click(); a.remove();
    toast('Photo saved to your device.');
  } catch (_) { toast('That photo could not be shared.'); }
}

// ---- deep links ----
function openPendingLink() {
  let pl = null;
  try { pl = JSON.parse(sessionStorage.getItem('pendingLink') || 'null'); sessionStorage.removeItem('pendingLink'); } catch (_) {}
  if (!pl) return;
  if (pl.k === 'group') openGroup(pl.v);
  else if (pl.k === 'user') openProfile(pl.v);
  else if (pl.k === 'memorial') openMemorial(pl.v);
  else if (pl.k === 'course') openCourse(pl.v);
  else if (pl.k === 'event') {
    showView('events');
    let tries = 0;
    const find = () => {
      const el = document.querySelector(`[data-event="${CSS.escape(pl.v)}"]`);
      if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2500); }
      else if (++tries < 20) setTimeout(find, 250);
      else toast('That event was not found. It may be in another family’s tree.');
    };
    find();
  }
}
// runs after the app has shown its first screen, so the linked page is not replaced by the home feed
function initV13() { setTimeout(openPendingLink, 60); }
