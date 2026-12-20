/* ═══════════════════════════════════════════════════════════════
   FIDEL PRACTICE — for students.

   Reading Ge'ez is what this app is for, and until now the Alphabet tab only
   let a child look at the chart. There was no way to find out whether any of
   it had stuck.

   What makes this teach rather than merely test is the choice of wrong
   answers. Picking ሰ out of ሰ/ጨ/ኖ/ፐ is not a lesson — no Tigrinya-speaking
   child confuses those. What children actually mix up is
       ሰ/ሠ   ኣ/ዓ   ሀ/ሐ/ኀ   ጸ/ፀ   ቀ/ቐ   ከ/ኸ   ተ/ጠ   ቸ/ጨ   ፐ/ጰ
   (letters that sound alike today) and neighbouring orders of one family
   (ሰ/ሲ/ሶ — same letter, different vowel). Distractors come from those two
   pools first, and only fall back to anything else to fill a round.
   ═══════════════════════════════════════════════════════════════ */

/* Base characters of the sets that sound alike in modern Tigrinya. */
const FP_CONFUSABLE = [
  ['ሀ','ሐ','ኀ'], ['ሰ','ሠ'], ['አ','ዐ'], ['ጸ','ፀ'],
  ['ቀ','ቐ'], ['ከ','ኸ'], ['ተ','ጠ'], ['ቸ','ጨ'], ['ፐ','ጰ'],
];

const FP_KEY = 'fidel-practice:v1';
let fpState = null;     /* { mode, qs, i, right, picked, pairs, sel, matched, done } */

function fpRows() {
  return (typeof ALPHABET !== 'undefined' ? ALPHABET : []).filter(r => r.forms && r.sounds);
}

/** Every cell as {ch, sound, base, order}. */
function fpCells() {
  const out = [];
  for (const r of fpRows())
    r.forms.forEach((ch, i) => { if (ch && r.sounds[i]) out.push({ ch, sound: r.sounds[i], base: r.base, order: i }); });
  return out;
}

function fpShuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function fpBestScores() { try { return JSON.parse(localStorage.getItem(FP_KEY) || '{}'); } catch { return {}; } }
function fpSaveBest(mode, pct) {
  const s = fpBestScores();
  if (!s[mode] || pct > s[mode]) { s[mode] = pct; try { localStorage.setItem(FP_KEY, JSON.stringify(s)); } catch {} }
}

/** Letters a child genuinely mixes up with this one, nearest first. */
function fpDistractors(cell, all, trickyOnly) {
  const group = FP_CONFUSABLE.find(g => g.includes(cell.base)) || [];
  const sameOrderConfusable = all.filter(c =>
    c.base !== cell.base && group.includes(c.base) && c.order === cell.order);
  const sameFamilyOtherOrder = fpShuffle(all.filter(c => c.base === cell.base && c.order !== cell.order));
  const sameOrderAny = fpShuffle(all.filter(c => c.base !== cell.base && c.order === cell.order));
  const pool = [...fpShuffle(sameOrderConfusable), ...sameFamilyOtherOrder];
  return trickyOnly ? [...pool, ...sameOrderAny] : [...pool, ...sameOrderAny];
}

function fpBuild(mode) {
  const all = fpCells();
  if (all.length < 4) return [];
  let source = all;
  if (mode === 'tricky') {
    const bases = FP_CONFUSABLE.flat();
    source = all.filter(c => bases.includes(c.base));
  }
  return fpShuffle(source).slice(0, 10).map(cell => {
    const opts = [cell];
    for (const d of fpDistractors(cell, all, mode === 'tricky')) {
      if (opts.length >= 4) break;
      if (!opts.some(o => o.ch === d.ch || o.sound === d.sound)) opts.push(d);
    }
    return { cell, options: fpShuffle(opts) };
  });
}

// ─── game flow ───────────────────────────────────────────────────────────────

const FP_MODES = {
  findLetter: { label: 'Find the letter',  hint: 'Which letter makes this sound?', emoji: '🔤' },
  findSound:  { label: 'Find the sound',   hint: 'What sound does this letter make?', emoji: '🔊' },
  tricky:     { label: 'Tricky letters',   hint: 'These look or sound alike — choose carefully', emoji: '🎯' },
  match:      { label: 'Match the pairs',  hint: 'Tap a letter, then its sound', emoji: '🔗' },
};

function fpStart(mode) {
  const all = fpCells();
  if (all.length < 4) return;
  if (mode === 'match') {
    const picked = fpShuffle(all).slice(0, 5);
    fpState = { mode, pairs: picked, matched: new Set(), sel: null, wrong: null, done: false,
                left: fpShuffle(picked.map(c => ({ k: c.ch, label: c.ch }))),
                right: fpShuffle(picked.map(c => ({ k: c.ch, label: c.sound }))) };
  } else {
    fpState = { mode, qs: fpBuild(mode), i: 0, right: 0, picked: null, done: false };
    if (!fpState.qs.length) { fpState = null; return; }
  }
  fpRender();
}

function fpAnswer(ch) {
  if (!fpState || fpState.picked !== null) return;
  const q = fpState.qs[fpState.i];
  const ok = ch === q.cell.ch;
  fpState.picked = ch;
  if (ok) fpState.right++;
  try { if (navigator.vibrate) navigator.vibrate(ok ? 18 : [12, 60, 12]); } catch {}
  if (typeof speak === 'function') speak(q.cell.ch);
  fpRender();
  setTimeout(() => {
    if (!fpState) return;
    fpState.picked = null;
    fpState.i++;
    if (fpState.i >= fpState.qs.length) fpFinish();
    fpRender();
  }, ok ? 650 : 1500);
}

function fpMatchTap(k) {
  if (!fpState || fpState.matched.has(k)) return;
  if (!fpState.sel) { fpState.sel = k; fpRender(); return; }
  if (fpState.sel === k) {
    fpState.matched.add(k); fpState.sel = null;
    try { if (navigator.vibrate) navigator.vibrate(18); } catch {}
    if (fpState.matched.size === fpState.pairs.length) fpFinish();
  } else {
    fpState.wrong = k; fpState.sel = null;
    setTimeout(() => { if (fpState) { fpState.wrong = null; fpRender(); } }, 600);
  }
  fpRender();
}

/** Finishing pays into the same XP and stars the rest of the app uses. */
function fpFinish() {
  fpState.done = true;
  const pct = fpState.mode === 'match'
    ? 100
    : Math.round(fpState.right / fpState.qs.length * 100);
  fpSaveBest(fpState.mode, pct);
  const xp = Math.round(pct / 10);                 /* 0–10 xp a round */
  if (typeof awardXP === 'function' && xp > 0) awardXP(xp);
  if (pct === 100 && typeof awardStars === 'function') awardStars(1);
  fpState.earnedXp = xp;
  fpState.pct = pct;
}

// ─── rendering ───────────────────────────────────────────────────────────────

function fpEsc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
                  .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function fpRender() {
  const host = document.getElementById('fidelPractice');
  if (!host) return;
  if (!fpState)            { host.innerHTML = fpMenuHtml();  return; }
  if (fpState.done)        { host.innerHTML = fpDoneHtml();  return; }
  host.innerHTML = fpState.mode === 'match' ? fpMatchHtml() : fpQuizHtml();
}

function fpMenuHtml() {
  const best = fpBestScores();
  const cells = fpCells().length;
  const btns = Object.entries(FP_MODES).map(([k, m]) =>
    `<button class="fp-mode" data-fp-start="${k}"><span class="fp-emoji">${m.emoji}</span>`
    + `<span class="fp-mode-text"><b>${m.label}</b><small>${fpEsc(m.hint)}</small></span>`
    + (best[k] != null ? `<span class="fp-best">${best[k]}%</span>` : '') + '</button>').join('');
  return `<div class="fp-head">Practice the letters<small>${cells} characters · earns XP</small></div>`
       + `<div class="fp-modes">${btns}</div>`;
}

function fpQuizHtml() {
  const s = fpState, q = s.qs[s.i];
  const askLetter = s.mode !== 'findSound';           /* show sound, pick letter */
  const prompt = askLetter
    ? `<div class="fp-q-sound">${fpEsc(q.cell.sound)}</div>`
    : `<div class="fp-q-letter">${fpEsc(q.cell.ch)}</div>`;
  const opts = q.options.map(o => {
    let cls = 'fp-opt';
    if (s.picked !== null) {
      if (o.ch === q.cell.ch) cls += ' fp-right';
      else if (o.ch === s.picked) cls += ' fp-wrong';
    }
    return `<button class="${cls}" data-fp-ans="${fpEsc(o.ch)}">`
         + `<span class="${askLetter ? 'fp-big-letter' : 'fp-big-sound'}">`
         + fpEsc(askLetter ? o.ch : o.sound) + '</span></button>';
  }).join('');
  return `<div class="fp-bar"><span>${s.i + 1} / ${s.qs.length}</span>`
       + `<span class="fp-score">✓ ${s.right}</span>`
       + `<button class="fp-quit" data-fp-start="">✕</button></div>`
       + `<div class="fp-hint">${fpEsc(FP_MODES[s.mode].hint)}</div>`
       + `<div class="fp-q">${prompt}</div><div class="fp-opts">${opts}</div>`;
}

function fpMatchHtml() {
  const s = fpState;
  const col = items => items.map(it => {
    let cls = 'fp-card';
    if (s.matched.has(it.k)) cls += ' fp-card-done';
    else if (s.sel === it.k) cls += ' fp-card-sel';
    else if (s.wrong === it.k) cls += ' fp-card-bad';
    return `<button class="${cls}" data-fp-match="${fpEsc(it.k)}">${fpEsc(it.label)}</button>`;
  }).join('');
  return `<div class="fp-bar"><span>Matched ${s.matched.size} / ${s.pairs.length}</span>`
       + `<button class="fp-quit" data-fp-start="">✕</button></div>`
       + `<div class="fp-match"><div class="fp-col">${col(s.left)}</div>`
       + `<div class="fp-col">${col(s.right)}</div></div>`;
}

function fpDoneHtml() {
  const s = fpState;
  const face = s.pct === 100 ? '🌟' : s.pct >= 60 ? '👏' : '💪';
  return `<div class="fp-done"><div class="fp-done-face">${face}</div>`
       + `<div class="fp-done-score">${s.mode === 'match' ? 'All matched' : s.right + ' / ' + s.qs.length}</div>`
       + (s.earnedXp ? `<div class="fp-done-xp">+${s.earnedXp} XP</div>` : '')
       + `<button class="fp-mode" data-fp-start="${s.mode}">Try again</button>`
       + `<button class="fp-mode" data-fp-start="">Back</button></div>`;
}

// ─── mount ───────────────────────────────────────────────────────────────────

const FP_CSS = `
#fidelPractice { margin:16px 0 8px; }
.fp-head { font-size:.95rem; font-weight:800; color:var(--text); margin-bottom:10px; }
.fp-head small { display:block; font-weight:500; font-size:.72rem; color:var(--text-dim); margin-top:2px; }
.fp-modes { display:grid; gap:8px; }
.fp-mode { width:100%; display:flex; align-items:center; gap:11px; padding:13px;
  border-radius:14px; cursor:pointer; text-align:left; color:var(--text);
  background:var(--card); border:1px solid var(--border); font-size:.9rem; }
.fp-mode:active { border-color:var(--green); }
.fp-emoji { font-size:1.4rem; }
.fp-mode-text { flex:1; min-width:0; }
.fp-mode-text b { display:block; font-size:.92rem; }
.fp-mode-text small { display:block; color:var(--text-dim); font-size:.72rem; margin-top:1px; }
.fp-best { font-size:.75rem; font-weight:800; color:var(--green); }
.fp-bar { display:flex; align-items:center; gap:10px; font-size:.78rem; color:var(--text-dim); margin-bottom:8px; }
.fp-score { color:var(--green); font-weight:700; }
.fp-quit { margin-left:auto; background:none; border:0; color:var(--text-dim); font-size:1rem; cursor:pointer; padding:2px 6px; }
.fp-hint { font-size:.78rem; color:var(--text-dim); text-align:center; margin-bottom:10px; }
.fp-q { background:var(--bg); border:1px solid var(--border); border-radius:18px;
  padding:26px 14px; text-align:center; margin-bottom:12px; }
.fp-q-letter { font-size:4rem; line-height:1; color:var(--text); font-family:'Noto Sans Ethiopic',sans-serif; }
.fp-q-sound  { font-size:2.4rem; font-weight:800; color:var(--green); letter-spacing:1px; }
.fp-opts { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
/* Big targets: these are for children, often on a small phone. */
.fp-opt { min-height:76px; border-radius:16px; cursor:pointer; background:var(--card);
  border:2px solid var(--border); color:var(--text); display:flex; align-items:center; justify-content:center; }
.fp-big-letter { font-size:2.4rem; font-family:'Noto Sans Ethiopic',sans-serif; }
.fp-big-sound  { font-size:1.5rem; font-weight:700; }
.fp-right { border-color:var(--green); background:rgba(74,222,128,.18); }
.fp-wrong { border-color:#ef4444; background:rgba(239,68,68,.16); }
.fp-match { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.fp-col { display:grid; gap:8px; }
.fp-card { min-height:60px; border-radius:14px; cursor:pointer; background:var(--card);
  border:2px solid var(--border); color:var(--text); font-size:1.5rem;
  font-family:'Noto Sans Ethiopic',sans-serif; }
.fp-card-sel  { border-color:var(--green); background:rgba(74,222,128,.16); }
.fp-card-done { opacity:.3; pointer-events:none; border-style:dashed; }
.fp-card-bad  { border-color:#ef4444; background:rgba(239,68,68,.16); }
.fp-done { text-align:center; display:grid; gap:10px; padding:10px 0; }
.fp-done-face { font-size:3rem; }
.fp-done-score { font-size:1.4rem; font-weight:800; color:var(--text); }
.fp-done-xp { font-size:.9rem; font-weight:700; color:var(--green); }
`;

function fpMount() {
  if (document.getElementById('fidelPractice')) return;
  const grid = document.getElementById('alphabetGrid');
  if (!grid || !grid.parentNode) return;

  const st = document.createElement('style'); st.textContent = FP_CSS;
  document.head.appendChild(st);

  const box = document.createElement('div');
  box.id = 'fidelPractice';
  /* Above the chart: a child who opens Alphabet should be invited to practise,
     not have to scroll past 42 rows to discover it exists. */
  grid.parentNode.insertBefore(box, grid);

  box.addEventListener('click', e => {
    const start = e.target.closest('[data-fp-start]');
    if (start) {
      const m = start.dataset.fpStart;
      if (!m) { fpState = null; fpRender(); } else fpStart(m);
      return;
    }
    const ans = e.target.closest('[data-fp-ans]');
    if (ans) { fpAnswer(ans.dataset.fpAns); return; }
    const mt = e.target.closest('[data-fp-match]');
    if (mt) { fpMatchTap(mt.dataset.fpMatch); }
  });

  fpRender();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fpMount);
else fpMount();
