'use strict';
// Settings extras (calendar, weekly email, share link, recently deleted, login & security) and the moderation page.
function initV4() {
  if (me.admin) $('m-admin').classList.remove('hidden');
  $('m-admin').onclick = () => { $('menu').classList.add('hidden'); showView('admin'); };
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'admin') loadAdmin(); };
}

// ---------- settings ----------
async function loadV4Settings() {
  $('s-digest').checked = me.digest !== false;
  $('s-cal').value = CAL;
  renderShare(); renderTrash(); renderSecurity();
}
async function saveV4Settings() {
  const on = $('s-digest').checked;
  if (on !== (me.digest !== false)) { await api('PUT', '/api/digest', { on }); me.digest = on; }
  if ($('s-cal').value !== CAL) { setCal($('s-cal').value); refreshAll(); }
}

async function renderShare() {
  const box = $('share-card'), { token } = await api('GET', '/api/share').catch(() => ({ token: null }));
  box.replaceChildren(h('p', { class: 'muted' }, 'Let a relative look at your tree without making an account. They can see names and who is related to whom — nothing else. Living people show no dates, places, photos or notes.'));
  if (!token) {
    box.append(h('button', { class: 'primary', type: 'button', onclick: async () => { await act(() => api('POST', '/api/share')); renderShare(); } }, 'Create a view-only link'));
    return;
  }
  const link = `${location.origin}/s/${token}`, inp = h('input', { readonly: 'readonly', value: link, 'aria-label': 'Share link' });
  inp.onfocus = () => inp.select();
  const msg = `Here is our family tree on Eri-Fam: ${link}`;
  box.append(inp, h('div', { class: 'acts' },
    h('button', { type: 'button', onclick: async e => { try { await navigator.clipboard.writeText(link); e.target.closest('button').lastChild.textContent = 'Copied'; } catch { inp.select(); } } }, ic('link'), h('span', {}, 'Copy link')),
    h('button', { type: 'button', onclick: () => window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener') }, ic('send'), h('span', {}, 'WhatsApp')),
    h('button', { type: 'button', class: 'danger', onclick: async () => { if (confirm('Turn off this link? Anyone who has it will lose access.')) { await act(() => api('DELETE', '/api/share')); renderShare(); } } }, 'Turn off link')));
}

async function renderTrash() {
  const list = await api('GET', '/api/trash').catch(() => []), box = $('trash-list');
  box.replaceChildren(...(list.length ? list.map(x => h('div', { class: 'card item' },
    h('span', { class: 'tag' }, x.kind === 'merge' ? 'Merged' : 'Deleted'),
    h('div', { class: 'grow' }, x.label, h('small', {}, when(x.ts))),
    h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('POST', `/api/trash/${x.id}/restore`)); await loadPeople(); renderTrash(); toast('Restored.'); } }, 'Restore')))
    : [h('span', { class: 'muted' }, 'Nothing deleted recently.')]));
  if (list.length) box.append(h('small', { class: 'muted' }, 'Deleted people and merges can be restored for 30 days.'));
}

async function renderSecurity() {
  const box = $('security-card'), sessions = await api('GET', '/api/sessions').catch(() => []);
  const pw = h('form', { class: 'sec-form' }, h('b', {}, 'Change password'),
    h('input', { type: 'password', name: 'cur', placeholder: 'Current password', autocomplete: 'current-password', required: 'required' }),
    h('input', { type: 'password', name: 'new', placeholder: 'New password (8+ characters)', autocomplete: 'new-password', required: 'required', minlength: '8' }),
    h('div', { class: 'error' }), h('button', { class: 'primary' }, 'Update password'));
  pw.onsubmit = async e => {
    e.preventDefault(); const err = pw.querySelector('.error'); err.textContent = '';
    const ok = await act(() => api('PUT', '/api/account/password', { current: pw.cur.value, password: pw.new.value }), err);
    if (ok) { toast('Password updated. Other devices were signed out.'); renderSecurity(); }
  };
  const em = h('form', { class: 'sec-form' }, h('b', {}, 'Change email'), h('small', { class: 'muted' }, `Now: ${me.email || ''}. You will need to verify the new address.`),
    h('input', { type: 'email', name: 'email', placeholder: 'New email', autocomplete: 'email', required: 'required' }),
    h('input', { type: 'password', name: 'pw', placeholder: 'Your password', autocomplete: 'current-password', required: 'required' }),
    h('div', { class: 'error' }), h('button', { class: 'primary' }, 'Update email'));
  em.onsubmit = async e => {
    e.preventDefault(); const err = em.querySelector('.error'); err.textContent = '';
    const r = await act(() => api('PUT', '/api/account/email', { password: em.pw.value, email: em.email.value }), err);
    if (r) { me.email = em.email.value.toLowerCase(); me.verified = false; $('verify-bar').classList.remove('hidden'); toast('We sent a link to confirm your new email.'); renderSecurity(); }
  };
  const dev = s => (s.device || 'Unknown device').replace(/\s*\(.*?\)\s*/g, ' ').slice(0, 60);
  const sl = h('div', { class: 'sec-sessions' }, h('b', {}, 'Where you are logged in'),
    ...sessions.map(s => h('div', { class: 'mini' }, h('span', {}, dev(s)), h('small', {}, s.current ? 'This device' : s.created ? when(s.created) : ''))),
    sessions.length > 1 && h('button', { type: 'button', class: 'ghost-btn', onclick: async () => { const r = await act(() => api('DELETE', '/api/sessions')); if (r) { toast(`Signed out of ${r.loggedOut} other device(s).`); renderSecurity(); } } }, 'Log out of all other devices'));
  box.replaceChildren(pw, em, sl);
}

// ---------- moderation (administrators only) ----------
async function loadAdmin() {
  const body = $('admin-body'); body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let q; try { q = await api('GET', '/api/admin/queue'); } catch (e) { body.replaceChildren(h('p', { class: 'error' }, e.message)); return; }
  const stat = (n, l) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('small', {}, l));
  const resolve = async (id, action) => { if (action === 'suspend' && !confirm('Suspend this account? They will be signed out and cannot log in.')) return; await act(() => api('POST', `/api/admin/reports/${id}/resolve`, { action })); loadAdmin(); };
  const m = await api('GET', '/api/admin/metrics').catch(() => null);
  const pct = n => n == null ? '—' : n + '%';
  const usage = !m ? [] : [h('h3', {}, 'Usage'),
    h('div', { class: 'stats' }, stat(m.familiesActiveThisWeek, 'Families active this week (2+ members)'), stat(m.familiesActiveLastWeek, 'Last week'), stat(m.familiesWithTwoOrMore, 'Families with 2+ members')),
    h('div', { class: 'stats' }, stat(m.active.today, 'Active today'), stat(m.active.week, 'Active this week'), stat(m.active.month, 'Active this month'), stat(m.invitesWaiting, 'Invites waiting')),
    h('div', { class: 'stats' }, stat(pct(m.returnedAfter7Days), 'Came back after 7 days'), stat(pct(m.returnedAfter30Days), 'Came back after 30 days'), stat(m.verified + '/' + m.users, 'Verified / people')),
    h('small', { class: 'muted', style: 'display:block;margin:8px 0 18px' }, 'Signups per week: ' + (m.signupsByWeek || []).map(w => w.signups).join(' · ') + '. Counts only; no names or content are shown here.')];
  body.replaceChildren(
    ...usage,
    h('div', { class: 'stats' }, stat(q.counts.users, 'People'), stat(q.counts.posts, 'Posts'), stat(q.counts.openReports, 'Open reports')),
    h('h3', {}, 'Reports to review'),
    ...(q.reports.length ? q.reports.map(r => h('div', { class: 'card' },
      h('div', {}, h('b', {}, r.target.name), h('small', { class: 'muted' }, ` · ${r.target.email} · reported by ${r.reporter.name} · ${when(r.ts)}`), r.target.suspended && h('span', { class: 'tag' }, 'Suspended')),
      h('p', {}, `“${r.reason}”`),
      r.post && h('blockquote', { class: 'rep-post' }, r.post.text || '(photo only)'),
      r.missing && h('blockquote', { class: 'rep-post' }, `Missing-person notice: ${r.missing.name} · last seen ${r.missing.place}${r.missing.text ? ' — ' + r.missing.text : ''}`),
      h('div', { class: 'acts' },
        h('button', { onclick: () => resolve(r.id, 'dismiss') }, 'Dismiss'),
        r.post && h('button', { onclick: () => resolve(r.id, 'delete-post') }, 'Delete post'),
        r.missing && h('button', { onclick: () => resolve(r.id, 'delete-missing') }, 'Remove notice'),
        h('button', { class: 'danger', onclick: () => resolve(r.id, 'suspend') }, 'Suspend account'))))
      : [h('p', { class: 'muted' }, 'No open reports. 🎉'.replace(' 🎉', ''))]),
    h('h3', {}, 'Suspended accounts'),
    ...(q.suspended.length ? q.suspended.map(u => h('div', { class: 'card item' }, h('div', { class: 'grow' }, u.name, h('small', {}, u.email)),
      h('button', { class: 'ghost-btn', onclick: async () => { await act(() => api('POST', `/api/admin/users/${u.id}/unsuspend`)); loadAdmin(); } }, 'Allow back in')))
      : [h('span', { class: 'muted' }, 'No one is suspended.')]));
}
