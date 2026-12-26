'use strict';
// Ask Eri-Fam: answers questions about the family from the tree itself, in English, Arabic and Tigrinya.
// No AI service is involved: it recognises a handful of question shapes and the names of people in the tree,
// and it only ever reports what the person asking is allowed to see.

const { crossSim, tokens } = require('./names');

module.exports = function (ctx) {
  const { db, route, send, treePeople } = ctx;
  const DAY = 864e5;
  const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\u064B-\u065F\u0670]/g, '').replace(/[’']s\b/g, '');
  const words = s => norm(s).split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  const has = (q, list) => list.some(k => q.includes(k));

  // words that say what kind of question this is (in all three languages; each is checked as a part of a word)
  const K = {
    birthday: ['birthday', 'born on', 'عيد ميلاد', 'ميلاد', 'ልደት'],
    next: ['next', 'upcoming', 'soon', 'coming', 'القادم', 'التالي', 'القادمة', 'قريب', 'ዝቕጽል', 'ቀጻሊ', 'ዝቐርብ'],
    lives: ['live in', 'lives in', 'living in', 'live ', 'lives ', 'who is in', 'يعيش', 'يسكن', 'تعيش', 'تسكن', 'ዝነብር', 'ዝቕመጥ', 'ዝነብሩ', 'ይነብር', 'ይነብሩ'],
    related: ['related', 'relation', 'relative', 'who is', 'how am i', 'قرابة', 'صلة', 'قريب', 'من هو', 'من هي', 'ዝምድና', 'መን እዩ', 'መን እያ'],
    parents: ['parent', 'father', 'mother', 'dad', 'mom', 'والد', 'أب', 'ابو', 'أم', 'ኣቦ', 'ኣደ', 'ወለዲ'],
    children: ['child', 'kids', 'son', 'daughter', 'أولاد', 'أبناء', 'ولد', 'ابن', 'ابنة', 'بنت', 'ደቂ', 'ደቅ', 'ወዲ', 'ጓል'],
    siblings: ['sibling', 'brother', 'sister', 'إخوة', 'إخوت', 'اخوة', 'اخوت', 'أخ', 'أخت', 'ሓው', 'ሓፍቲ', 'ኣሕዋት', 'ኣሕዋተ'],
    spouse: ['spouse', 'wife', 'husband', 'married', 'زوج', 'زوجة', 'متزوج', 'ሰበይቲ', 'ኣውራ', 'ምርዑው', 'ሰብኣይ'],
    count: ['how many', 'كم ', 'كم عدد', 'ክንደይ'],
    oldest: ['oldest', 'eldest', 'أكبر', 'ዝዓበየ', 'ዝዓቢ'],
    born: ['born in', 'where was', 'birthplace', 'ولد في', 'مكان ولادة', 'أين ولد', 'أين ولدت', 'ኣበይ ተወልደ', 'ኣበይ ተወልደት', 'ዝተወልደ'],
    whose: ['whose', 'who ', 'birthdays', 'everyone', 'أعياد', 'من ', 'مين', 'መን', 'ኩሉ'],
    me: [' my ', ' me ', ' i ', 'my ', "i'm", 'لي ', 'لي؟', 'أنا', 'عندي', 'ናተይ', 'ኣነ', 'ናተይ'],
  };
  const STOP = new Set('how am i is the of to in my me who what are a an and or do does about with from for whose when where which many tell show list family tree people person born live lives living من هو هي هم في لي ما ماذا كيف أين متى هل مع عن على إلى الى هذا هذه عائلتي عائلة شجرة'.split(' '));
  const KEYSTEMS = [];
  for (const list of Object.values(K)) for (const k of list) for (const w of words(k)) { STOP.add(w); if (w.length >= 3 && /[^\u0000-\u007F]/.test(w)) KEYSTEMS.push(w); }   // words that name the kind of question are never names

  // Arabic and Tigrinya glue small words onto the next word ("with Tesfay" is one word), so also try the word without them
  function spellings(w) {
    const out = [w];
    if (/[\u0600-\u06FF]/.test(w)) { for (const pre of ['وال', 'بال', 'لل', 'ال', 'ب', 'ل', 'و', 'ف', 'ك']) if (w.startsWith(pre) && w.length - pre.length >= 2) out.push(w.slice(pre.length)); }
    else if (/[\u1200-\u137F]/.test(w)) { for (const pre of ['ካብ', 'ብ', 'ን', 'ዝ', 'ኣብ']) if (w.startsWith(pre) && w.length - pre.length >= 2) out.push(w.slice(pre.length)); }
    return out;
  }
  // which people in the tree does the question name? Matches name parts across spellings and scripts.
  // People who match the same words are alternatives (ask which one); people who match different words are all named.
  function mentioned(q, people) {
    const qs = words(q).filter(w => !STOP.has(w) && w.length >= 2 && !KEYSTEMS.some(k => w.startsWith(k)));
    const none = { people: [], ambiguous: [] };
    if (!qs.length) return none;
    const variants = qs.map(spellings), groups = new Map();
    for (const p of people) {
      const hit = new Set();
      for (const part of String(p.name || '').split(/\s+/).filter(Boolean)) qs.forEach((w, i) => { if (!hit.has(i) && variants[i].some(v => norm(part) === v || crossSim(part, v) >= 0.8)) hit.add(i); });
      if (!hit.size) continue;
      const key = [...hit].sort().join(',');
      if (!groups.has(key)) groups.set(key, { idx: [...hit], people: [] });
      groups.get(key).people.push(p);
    }
    const used = new Set(), picked = [], ambiguous = [];
    for (const g of [...groups.values()].sort((x, y) => y.idx.length - x.idx.length)) {
      if (g.idx.some(i => used.has(i))) continue;
      g.idx.forEach(i => used.add(i));
      if (g.people.length > 1) ambiguous.push(...g.people); else picked.push(g.people[0]);
    }
    return { people: picked, ambiguous };
  }
  const mini = p => ({ id: p.id, name: p.name });
  const hiddenBirthday = (user, p) => { const owner = p.claimedBy && ctx.userById(p.claimedBy); return !!(owner && owner.id !== user.id && ctx.settingsOf(owner).hideBirthday); };
  const dispName = (code, lang) => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || ''; } catch { return ''; } };
  function placeMatches(q, u) {
    const pl = u.place; if (!pl) return false;
    const names = [pl.place, pl.country, pl.cc, dispName(pl.cc, 'ar'), dispName(pl.cc, 'ti'), dispName(pl.cc, 'en')].filter(Boolean).map(norm);
    const qn = ' ' + norm(q).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
    return names.some(n => n.length >= 3 ? qn.includes(n) : qn.includes(' ' + n + ' '));
  }

  route('POST', '/api/ask', async (req, res, { user, body }) => {
    const raw = String(body.q || '').slice(0, 300).trim();
    if (raw.length < 2) return send(res, 400, { error: 'Type a question first.' });
    if (ctx.limited(req, `ask:${user.id}`, 40, 10 * 60e3)) return send(res, 429, { error: 'You are asking very fast. Please wait a moment.' });
    const q = ' ' + norm(raw) + ' ';
    const people = treePeople(user.treeId).filter(p => p.status !== 'unknown');
    const meP = people.find(p => p.id === user.personId);
    const found = mentioned(raw, people), named = found.people;
    if (found.ambiguous.length) return send(res, 200, { type: 'ambiguous', rows: found.ambiguous.slice(0, 8).map(mini) });
    const refersMe = has(q, K.me) || (named.length === 1 && meP && named[0].id === meP.id);
    const ans = a => send(res, 200, a);
    const placeAny = db.users.some(u => u.treeId === user.treeId && u.sharePlace && placeMatches(raw, u));
    const otherIntent = has(q, K.birthday) || has(q, K.count) || has(q, K.oldest) || has(q, K.born) || has(q, K.related) || [K.parents, K.children, K.siblings, K.spouse].some(k => has(q, k));

    // 1. who lives in <place>?
    if (has(q, K.lives) || (!named.length && placeAny && !otherIntent)) {
      const rows = db.users.filter(u => u.treeId === user.treeId && !u.suspended && u.sharePlace && u.place && placeMatches(raw, u) && (u.id === user.id || !ctx.isBlocked(user.id, u.id)))
        .map(u => ({ id: u.id, name: u.name, place: u.place.place, country: u.place.country || '', me: u.id === user.id }));
      const label = rows.length ? [...new Set(rows.map(r => r.country || r.place))].join(', ') : '';
      if (rows.length || !named.length) return ans({ type: 'lives', place: label, rows });
    }
    // 2. birthdays
    if (has(q, K.birthday)) {
      if (named.length > 1) return ans({ type: 'ambiguous', rows: named.slice(0, 6).map(mini) });
      const subject = named[0] || (refersMe ? meP : null);
      if (subject) {
        if (hiddenBirthday(user, subject)) return ans({ type: 'birthday', person: mini(subject), hidden: true });
        if (!subject.birthMonth || !subject.birthDay) return ans({ type: 'birthday', person: mini(subject), unknown: true, birthYear: subject.birthYear || null });
        return ans({ type: 'birthday', person: mini(subject), month: subject.birthMonth, day: subject.birthDay, birthYear: subject.birthYear || null });
      }
      if (!has(q, K.next) && !has(q, K.whose)) return ans({ type: 'unknown' });   // asked about someone who is not in this tree
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const rows = [];
      for (const p of people) {
        if (!p.birthMonth || !p.birthDay || p.deathYear || hiddenBirthday(user, p)) continue;
        let d = new Date(today.getFullYear(), p.birthMonth - 1, p.birthDay); if (d < today) d = new Date(today.getFullYear() + 1, p.birthMonth - 1, p.birthDay);
        rows.push({ ...mini(p), month: p.birthMonth, day: p.birthDay, inDays: Math.round((d - today) / DAY), age: p.birthYear ? d.getFullYear() - p.birthYear : null });
      }
      return ans({ type: 'next_birthdays', rows: rows.sort((a, b) => a.inDays - b.inDays).slice(0, 5) });
    }
    // 3. how many people
    if (has(q, K.count)) return ans({ type: 'count', people: people.length, accounts: db.users.filter(u => u.treeId === user.treeId && !u.suspended).length, living: people.filter(p => !p.deathYear).length });
    // 4. oldest
    if (has(q, K.oldest)) {
      const alive = people.filter(p => !p.deathYear && p.birthYear).sort((a, b) => a.birthYear - b.birthYear)[0];
      return ans(alive ? { type: 'oldest', person: mini(alive), birthYear: alive.birthYear } : { type: 'unknown_data' });
    }
    // 5. where was <person> born
    if (has(q, K.born) && (named.length || refersMe)) {
      if (named.length > 1) return ans({ type: 'ambiguous', rows: named.slice(0, 6).map(mini) });
      const p = named[0] || meP; const where = [p.village, p.birthPlace, p.region].filter(Boolean).join(', ');
      return ans(where ? { type: 'born', person: mini(p), place: where } : { type: 'unknown_data', person: mini(p) });
    }
    // 6. family of a person: parents, children, siblings, spouse
    const roles = [['parents', K.parents], ['children', K.children], ['siblings', K.siblings], ['spouse', K.spouse]].filter(([, ks]) => has(q, ks));
    if (roles.length) {
      if (named.length > 1) return ans({ type: 'ambiguous', rows: named.slice(0, 6).map(mini) });
      const p = named[0] || meP; if (p) {
        const byId = new Map(people.map(x => [x.id, x])), role = roles[0][0];
        let rows = [];
        if (role === 'parents') rows = [p.fatherId, p.motherId].map(id => byId.get(id)).filter(Boolean);
        else if (role === 'children') rows = people.filter(x => x.fatherId === p.id || x.motherId === p.id);
        else if (role === 'siblings') rows = people.filter(x => x.id !== p.id && ((p.fatherId && x.fatherId === p.fatherId) || (p.motherId && x.motherId === p.motherId)));
        else rows = [byId.get(p.spouseId)].filter(Boolean);
        return ans({ type: 'family', of: { ...mini(p), me: !!meP && p.id === meP.id }, role, rows: rows.map(mini) });
      }
    }
    // 7. how am I (or A) related to B?
    if (named.length === 2 || (named.length >= 1 && (meP || named.length === 2))) {
      if (named.length > 2) return ans({ type: 'ambiguous', rows: named.slice(0, 6).map(mini) });
      const [first, second] = named.length === 2 ? named : [meP, named[0]];
      if (first && second) {
        if (first.id === second.id) return ans({ type: 'self', person: mini(first) });
        const r = ctx.relationship(user.treeId, first.id, second.id) || { label: null, kind: 'none' };
        return ans({ type: 'relation', a: { ...mini(first), me: !!meP && first.id === meP.id }, b: mini(second), label: r.label, kind: r.kind });
      }
    }
    return ans({ type: 'unknown' });
  });
};
