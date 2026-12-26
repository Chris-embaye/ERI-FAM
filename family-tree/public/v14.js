'use strict';
// Trust and invites: the verified-relative badge and short invite codes (read aloud, typed, or sent by SMS).

// ---- verified relative ----
function verifiedMark(u) {
  return u && u.relVerified ? h('span', { class: 'vmark', title: 'Verified relative: two family members confirmed this person', 'aria-label': 'Verified relative' }, ic('verified', 'sm')) : null;
}

// shown on a profile and in the person panel: how many relatives vouched, and a button to vouch or withdraw
function vouchBlock(u, info, refresh) {
  if (!info) return null;
  const box = h('div', { class: 'vouch' });
  const line = info.verified ? 'Verified relative' : `${info.count} of ${info.needed} relatives have vouched`;
  box.append(h('div', { class: 'with-ic' }, ic('verified'), h('b', {}, line)));
  if (info.verified) box.append(h('small', { class: 'muted' }, 'Two family members confirmed this person is who they say they are.'));
  else box.append(h('small', { class: 'muted' }, `Two relatives need to confirm that ${u.name} is family. The person who invited them counts as one.`));
  if (info.vouchers && info.vouchers.length) box.append(h('small', { class: 'muted' }, 'Vouched by ' + info.vouchers.map(v => v.name).join(', ')));
  if (info.canVouch) {
    box.append(info.mine
      ? h('button', { type: 'button', class: 'ghost-btn sm', onclick: async () => { if (await act(() => api('DELETE', `/api/users/${u.id}/vouch`))) { toast('Your vouch was withdrawn.'); refresh(); } } }, 'Withdraw my vouch')
      : h('button', { type: 'button', class: 'primary sm', onclick: async () => {
        if (!confirm(`Do you know ${u.name} and are you sure they are your relative?`)) return;
        if (await act(() => api('POST', `/api/users/${u.id}/vouch`))) { toast('Thank you. Your vouch was added.'); refresh(); }
      } }, `I know ${u.name.split(' ')[0]}, they are family`));
  }
  return box;
}
// in the tree: the panel of a person who has an account
async function renderVouch(p, adding) {
  const box = $('vouch-box'); if (!box) return;
  box.replaceChildren(); box.classList.add('hidden');
  if (adding || !p.claimed) return;
  const id = p.id;
  const info = await api('GET', `/api/people/${id}/vouch`).catch(() => null);
  if (!info || !info.account || selectedId !== id) return;
  if (info.self) { box.append(h('div', { class: 'vouch' }, h('div', { class: 'with-ic' }, ic('verified'), h('b', {}, info.verified ? 'You are a verified relative' : `${info.count} of ${info.needed} relatives have vouched for you`)),
    h('small', { class: 'muted' }, info.verified ? 'Your family sees a badge next to your name.' : 'Ask two relatives to open your profile and tap “they are family”.'))); box.classList.remove('hidden'); return; }
  const v = vouchBlock({ id: info.userId, name: p.name }, info, () => renderVouch(p, false));
  if (v) { box.append(v); box.classList.remove('hidden'); }
}

// ---- invite codes ----
const codeShown = c => String(c || '').replace(/^(.{4})(.{4})$/, '$1-$2');
const inviteCodeMessage = (p, link, code) =>
  `Hi${p ? ' ' + p.name.split(' ')[0] : ''}! I added you to our family tree on Eri-Fam. Open ${link} to join. Or open Eri-Fam and type this code: ${codeShown(code)}`;

async function openInviteCode(p) {
  const r = await act(() => api('POST', `/api/people/${p.id}/invite`)); if (!r) return;
  me.invited = true;
  const link = `${location.origin}/join/${r.token}`, msg = () => inviteCodeMessage(p, link, r.code);
  const phone = h('input', { type: 'tel', inputmode: 'tel', placeholder: 'Their phone number, e.g. +46 70 123 45 67', 'aria-label': 'Their phone number (optional)', autocomplete: 'off', dir: 'ltr' });
  const sms = h('a', { class: 'btn-like primary', href: '#', 'data-notr': '' }, ic('chat'), h('span', {}, 'Send by SMS'));
  const wa = h('a', { class: 'btn-like', href: '#', target: '_blank', rel: 'noopener noreferrer' }, ic('whatsapp'), h('span', {}, 'WhatsApp'));
  const paint = () => {
    const num = phone.value.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
    sms.href = `sms:${num}?&body=${encodeURIComponent(msg())}`;
    wa.href = (num.replace(/\D/g, '').length >= 7 ? `https://wa.me/${num.replace(/\D/g, '')}?text=` : 'https://wa.me/?text=') + encodeURIComponent(msg());
  };
  phone.oninput = paint; paint();
  openModal(h('h3', {}, `Invite ${p.name}`),
    h('p', { class: 'muted' }, 'Read this code aloud, or send it. They open Eri-Fam, tap “I have an invite code” and type it.'),
    h('div', { class: 'invite-code', dir: 'ltr', 'aria-label': 'Invite code', 'data-notr': '' }, codeShown(r.code)),
    phone,
    h('div', { class: 'acts' }, sms, wa,
      h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(codeShown(r.code)); toast('Code copied.'); } catch { toast(codeShown(r.code)); } } }, ic('link'), h('span', {}, 'Copy code')),
      ...(window.showQr ? [h('button', { type: 'button', onclick: () => showQr(link, `Invite ${p.name}`) }, ic('app'), h('span', {}, 'QR code'))] : [])),
    h('small', { class: 'muted' }, 'The code works once and stops working when they join.'),
    h('div', { class: 'acts' }, h('button', { type: 'button', onclick: closeModal }, t('cancel'))));
}

// ---- "I have an invite code" on the sign-in screen (runs before anyone is signed in) ----
(function wireCodeEntry() {
  const link = document.getElementById('code-link'), box = document.getElementById('code-box'); if (!link || !box) return;
  const input = document.getElementById('code-input'), err = document.getElementById('code-error');
  link.onclick = e => { e.preventDefault(); box.classList.toggle('hidden'); if (!box.classList.contains('hidden')) input.focus(); };
  input.addEventListener('input', () => { // show it as XXXX-XXXX while typing
    const c = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    input.value = c.length > 4 ? c.slice(0, 4) + '-' + c.slice(4) : c;
  });
  const go = async e => {
    e.preventDefault(); err.textContent = '';
    if (input.value.replace(/\W/g, '').length !== 8) { err.textContent = 'The code has 8 letters and numbers.'; return; }
    try { const r = await api('GET', '/api/invite-code/' + encodeURIComponent(input.value)); location.href = '/join/' + r.token; }
    catch (x) { err.textContent = x.message; }
  };
  document.getElementById('code-form').addEventListener('submit', go);
})();
