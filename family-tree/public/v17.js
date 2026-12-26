'use strict';
// Ask Eri-Fam: type a question about your family and get an answer from your own tree.

const ASK_EXAMPLES = ['Whose birthday is next?', 'Who are my parents?', 'Who are my siblings?', 'How many people are in my family tree?', 'Who is the oldest?', 'Who lives in Sweden?'];
let askLast = '';

function askDate(m, d) { try { return new Date(2000, m - 1, d).toLocaleDateString(LANG === 'ar' ? 'ar' : undefined, { day: 'numeric', month: 'long' }); } catch { return `${d}/${m}`; } }
const askDays = n => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);

function askPerson(row, extra) {
  return h('button', { type: 'button', class: 'lnk ask-row', onclick: () => { if (row.me) showView('me'); else if (row.id) openPerson(row.id); } },
    h('span', { 'data-notr': '', dir: 'auto' }, row.name), extra ? h('small', { class: 'muted' }, extra) : null);
}
function openPerson(personId) { pendingSelect = personId; showView('tree'); }

function renderAnswer(r, question) {
  const card = h('div', { class: 'card ask-answer', 'aria-live': 'polite' });
  const line = (...kids) => h('p', { class: 'ask-line' }, ...kids);
  const name = (n) => h('b', { 'data-notr': '', dir: 'auto' }, n);
  switch (r.type) {
    case 'relation': {
      const none = r.kind === 'none' || !r.label;
      if (r.a.me) card.append(h('h3', { 'data-notr': '', dir: 'auto' }, r.b.name), line(none ? `${r.b.name} and you are not related in this tree.` : r.kind === 'inlaw' ? r.label.charAt(0).toUpperCase() + r.label.slice(1) : `Your ${r.label}`), h('button', { type: 'button', class: 'lnk', onclick: () => openPerson(r.b.id) }, 'Show in the tree'));
      else card.append(h('h3', { 'data-notr': '', dir: 'auto' }, `${r.b.name} · ${r.a.name}`), line(none ? `${r.b.name} and ${r.a.name} are not related in this tree.` : r.kind === 'inlaw' ? `${r.b.name} is related to ${r.a.name} by marriage.` : `${r.b.name} is ${r.a.name}’s ${r.label}.`));
      break;
    }
    case 'self': card.append(line('That is you.')); break;
    case 'birthday':
      card.append(h('h3', { 'data-notr': '', dir: 'auto' }, r.person.name),
        r.hidden ? line(`${r.person.name} has chosen not to share their birthday.`) : r.unknown ? line(`No birthday is recorded for ${r.person.name}.`)
          : line('Birthday:', ' ', h('b', { 'data-notr': '' }, askDate(r.month, r.day) + (r.birthYear ? `, ${r.birthYear}` : ''))));
      break;
    case 'next_birthdays':
      card.append(h('h3', {}, 'Coming birthdays'), ...(r.rows.length ? r.rows.map(x => askPerson(x, `${askDate(x.month, x.day)} · ${askDays(x.inDays)}`)) : [line('No birthdays are recorded yet.')]));
      break;
    case 'lives':
      card.append(...(r.rows.length ? [h('h3', {}, 'Living there'), ...r.rows.map(x => askPerson(x, `${x.place}${x.country ? ', ' + x.country : ''}`))] : [line('Nobody in your family has shared a city there yet.')]));
      break;
    case 'family': {
      const titles = { parents: ['Your parents', '{0}’s parents'], children: ['Your children', '{0}’s children'], siblings: ['Your siblings', '{0}’s siblings'], spouse: ['Your spouse', '{0}’s spouse'] }[r.role];
      card.append(h('h3', {}, r.of.me ? titles[0] : titles[1].replace('{0}', r.of.name)), ...(r.rows.length ? r.rows.map(x => askPerson(x)) : [line('No one is recorded yet.')]));
      break;
    }
    case 'count': card.append(h('h3', {}, 'Your family tree'), line(`${r.people} people in your tree.`), line(`${r.living} of them are living.`), line(`${r.accounts} have an account on Eri-Fam.`)); break;
    case 'oldest': card.append(h('h3', {}, 'The oldest living relative'), askPerson(r.person, `${r.birthYear}`)); break;
    case 'born': card.append(h('h3', { 'data-notr': '', dir: 'auto' }, r.person.name), line(`${r.person.name} was born in ${r.place}.`)); break;
    case 'unknown_data': card.append(line('That is not recorded yet.'), h('small', { class: 'muted' }, 'Add it to the tree and ask again.')); break;
    case 'ambiguous': card.append(h('h3', {}, 'Which one do you mean?'), ...r.rows.map(x => h('button', { type: 'button', class: 'lnk ask-row', onclick: () => askRun(`${question} ${x.name}`) }, h('span', { 'data-notr': '', dir: 'auto' }, x.name)))); break;
    default: card.append(h('h3', {}, 'I could not answer that one.'), line('Try a question like these:'), h('div', { class: 'chips' }, ...ASK_EXAMPLES.map(q => h('button', { type: 'button', class: 'chip', onclick: ev => askRun(ev.currentTarget.textContent) }, q))));
  }
  return card;
}

async function askRun(question) {
  const input = $('ask-q'), out = $('ask-out');
  question = String(question || '').trim(); if (question.length < 2) return;
  input.value = question; askLast = question;
  put(out, h('div', { class: 'card skeleton' }));
  try { const r = await api('POST', '/api/ask', { q: question }); put(out, renderAnswer(r, question)); } catch (e) { put(out, h('div', { class: 'card' }, e.message)); }
}
function loadAsk() {
  const root = $('ask-body');
  const input = h('input', { id: 'ask-q', type: 'text', maxlength: 300, autocomplete: 'off', placeholder: 'Ask about your family, for example: How am I related to Selam?', 'aria-label': 'Your question', value: askLast, onkeydown: e => { if (e.key === 'Enter') askRun(input.value); } });
  put(root, h('div', { class: 'page-head' }, h('div', {}, h('h2', {}, 'Ask Eri-Fam'), h('p', { class: 'muted' }, 'Ask in English, Arabic or Tigrinya. Answers come from your own family tree, and only show what you are allowed to see.'))),
    h('div', { class: 'card ask-box' }, h('div', { class: 'ask-input' }, input, h('button', { type: 'button', class: 'primary', onclick: () => askRun(input.value) }, ic('search'), h('span', {}, 'Ask'))),
      h('div', { class: 'chips' }, ...ASK_EXAMPLES.map(q => h('button', { type: 'button', class: 'chip', onclick: ev => askRun(ev.currentTarget.textContent) }, q)))),
    h('div', { id: 'ask-out' }));
  if (askLast) askRun(askLast);
}

function initV17() {
  if (initV17.done) return; initV17.done = true;
  VIEWS.push('ask'); TAB_OF.ask = 'family';
  const sv = window.showView;
  window.showView = (v, keep) => { sv(v, keep); if (v === 'ask') loadAsk(); };
}
