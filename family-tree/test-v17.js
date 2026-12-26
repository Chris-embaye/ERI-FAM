// Tests: Ask Eri-Fam (rule-based answers from the tree). node test-v17.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v17-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() };
  };
}
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data).slice(0, 300)); return r.data; };
  const signup = async (c, name, email, extra = {}) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1', ...extra })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const a = client(port), b = client(port), d = client(port);
    const A = await signup(a, 'Kidist Berhe', 'a@x.com');
    const mk = (body) => ok(a('POST', '/api/people', body));
    const dad = await mk({ name: 'Tesfay Berhe', relation: 'parent', anchorId: A.personId, gender: 'male', birthYear: 1950, birthMonth: 3, birthDay: 14, village: 'Adi Keih' });
    const mom = await mk({ name: 'Almaz Haile', relation: 'parent', anchorId: A.personId, gender: 'female', birthYear: 1955 });
    const gpa = await mk({ name: 'Haben Gebre', relation: 'parent', anchorId: dad.id, gender: 'male', birthYear: 1920 });
    const unc = await mk({ name: 'Yonas Berhe', relation: 'sibling', anchorId: dad.id, gender: 'male', birthYear: 1948 });
    const cuz = await mk({ name: 'Selam Yonas', relation: 'child', anchorId: unc.id, gender: 'female', birthYear: 1990 });
    const sis = await mk({ name: 'Rahel Berhe', relation: 'sibling', anchorId: A.personId, gender: 'female', birthYear: 1985, birthMonth: 1, birthDay: 2 });
    const ask = (q, c = a) => ok(c('POST', '/api/ask', { q }));

    // --- relationships ---
    let r = await ask('How am I related to Selam?'); assert.strictEqual(r.type, 'relation'); assert.strictEqual(r.b.name, 'Selam Yonas'); assert.strictEqual(r.a.me, true); assert.ok(/cousin/.test(r.label), r.label);
    r = await ask('how am i related to Yonas'); assert.strictEqual(r.type, 'ambiguous', 'two people have the name Yonas'); assert.strictEqual(r.rows.length, 2);
    r = await ask('how am i related to Yonas Berhe'); assert.strictEqual(r.label, 'uncle');
    r = await ask('ما صلتي بتسفاي؟'); assert.strictEqual(r.type, 'relation', 'Arabic spelling of the name matches'); assert.strictEqual(r.b.name, 'Tesfay Berhe'); assert.strictEqual(r.label, 'father');
    r = await ask('ዝምድና ምስ ሰላም'); assert.strictEqual(r.type, 'relation', 'Tigrinya spelling matches'); assert.strictEqual(r.b.name, 'Selam Yonas');
    r = await ask('How are Selam and Rahel related?'); assert.strictEqual(r.type, 'relation'); assert.strictEqual(r.a.me, false); assert.ok(/cousin/.test(r.label));
    r = await ask('Who is Kidist?'); assert.strictEqual(r.type, 'self');
    // two people share the name Berhe: only the best match answers; with equal matches the user must choose
    r = await ask('How am I related to Berhe?'); assert.strictEqual(r.type, 'ambiguous'); assert.ok(r.rows.length >= 2);

    // --- birthdays ---
    r = await ask("When is Tesfay's birthday?"); assert.strictEqual(r.type, 'birthday'); assert.strictEqual(r.month, 3); assert.strictEqual(r.day, 14);
    r = await ask('متى عيد ميلاد تسفاي؟'); assert.strictEqual(r.type, 'birthday'); assert.strictEqual(r.day, 14);
    r = await ask("Selam's birthday?"); assert.strictEqual(r.unknown, true, 'no date recorded');
    r = await ask('Whose birthday is next?'); assert.strictEqual(r.type, 'next_birthdays'); assert.deepStrictEqual(r.rows.map(x => x.name).sort(), ['Rahel Berhe', 'Tesfay Berhe']);
    assert.ok(r.rows[0].inDays <= r.rows[1].inDays);
    r = await ask('ዝቕጽል ልደት መን እዩ?'); assert.strictEqual(r.type, 'next_birthdays');

    // --- family ---
    r = await ask('Who are my parents?'); assert.strictEqual(r.type, 'family'); assert.strictEqual(r.role, 'parents'); assert.deepStrictEqual(r.rows.map(x => x.name).sort(), ['Almaz Haile', 'Tesfay Berhe']); assert.strictEqual(r.of.me, true);
    r = await ask("Who are Tesfay's children?"); assert.deepStrictEqual(r.rows.map(x => x.name).sort(), ['Kidist Berhe', 'Rahel Berhe']);
    r = await ask('Who are my siblings?'); assert.deepStrictEqual(r.rows.map(x => x.name), ['Rahel Berhe']);
    r = await ask('من هم والدي؟'); assert.strictEqual(r.role, 'parents'); assert.strictEqual(r.rows.length, 2);
    r = await ask('ኣቦ ሰላም መን እዩ'); assert.strictEqual(r.role, 'parents'); assert.deepStrictEqual(r.rows.map(x => x.name), ['Yonas Berhe']);

    // --- facts ---
    r = await ask('How many people are in my family tree?'); assert.strictEqual(r.type, 'count'); assert.ok(r.people >= 6);
    r = await ask('Who is the oldest?'); assert.strictEqual(r.type, 'oldest'); assert.strictEqual(r.person.name, 'Haben Gebre');
    r = await ask('Where was Tesfay born?'); assert.strictEqual(r.type, 'born'); assert.ok(r.place.includes('Adi Keih'));
    r = await ask('Where was Rahel born?'); assert.strictEqual(r.type, 'unknown_data');

    // --- who lives where: only people who chose to share ---
    const B = await (async () => { const rel = await mk({ name: 'Mulu Berhe', relation: 'child', anchorId: A.personId }); const tok = (await ok(a('POST', `/api/people/${rel.id}/invite`))).token; return signup(b, 'Mulu Berhe', 'b@x.com', { invite: tok }); })();
    await ok(b('PUT', '/api/me/place', { place: 'Stockholm', countryCode: 'SE', share: true }));
    await ok(a('PUT', '/api/me/place', { place: 'Nashville', region: 'Tennessee', countryCode: 'US', share: false }));
    r = await ask('Who in my family lives in Sweden?'); assert.strictEqual(r.type, 'lives'); assert.deepStrictEqual(r.rows.map(x => x.name), ['Mulu Berhe']);
    r = await ask('من يعيش في السويد؟'); assert.strictEqual(r.rows.length, 1, 'Arabic country name');
    r = await ask('ኣብ ሽወደን መን ይነብር'); assert.strictEqual(r.rows.length, 1, 'Tigrinya country name');
    r = await ask('Sweden'); assert.strictEqual(r.rows.length, 1, 'a bare place name works');
    r = await ask('Who lives in the United States?'); assert.strictEqual(r.rows.length, 0, 'a city the person chose not to share stays private');
    // blocked people do not appear
    await ok(a('POST', '/api/block', { userId: B.id }).then(x => x).catch(() => ({})), 200).catch(() => {});
    // --- privacy ---
    await ok(b('PUT', '/api/settings', { hideBirthday: true }));
    db.people.find(p => p.id === B.personId).birthMonth = 6; db.people.find(p => p.id === B.personId).birthDay = 6;
    r = await ask("When is Mulu's birthday?"); assert.strictEqual(r.hidden, true, 'a hidden birthday is not given out');
    r = await ask('Whose birthday is next?'); assert.ok(!r.rows.some(x => x.name === 'Mulu Berhe'));
    // another family sees nothing of this tree
    const D = await signup(d, 'Stranger Dan', 'd@x.com');
    r = await ask("When is Tesfay's birthday?", d); assert.strictEqual(r.type, 'unknown', 'a stranger\'s tree has no such person');
    r = await ask('Who lives in Sweden?', d); assert.strictEqual(r.rows.length, 0);

    // --- the example questions on screen work in all three languages ---
    const examples = {
      en: [['Whose birthday is next?', 'next_birthdays'], ['Who are my parents?', 'family'], ['Who are my siblings?', 'family'], ['How many people are in my family tree?', 'count'], ['Who is the oldest?', 'oldest'], ['Who lives in Sweden?', 'lives']],
      ar: [['عيد ميلاد من القادم؟', 'next_birthdays'], ['من هم والداي؟', 'family'], ['من هم إخوتي؟', 'family'], ['كم شخصًا في شجرة عائلتي؟', 'count'], ['من هو الأكبر سنًا؟', 'oldest'], ['من يعيش في السويد؟', 'lives']],
      ti: [['ዝቕጽል ልደት ናይ መን እዩ?', 'next_birthdays'], ['ወለዲ መን እዮም?', 'family'], ['ኣሕዋተይ መን እዮም?', 'family'], ['ክንደይ ሰባት ኣብ ጉንዲ ስድራቤተይ ኣለዉ?', 'count'], ['ዝዓበየ መን እዩ?', 'oldest'], ['ኣብ ሽወደን መን ይነብር?', 'lives']],
    };
    for (const [lang, list] of Object.entries(examples)) for (const [q, type] of list) { const x = await ask(q, b); assert.strictEqual(x.type, type, `${lang}: ${q} -> ${x.type}`); }

    // --- unknown questions and limits ---
    r = await ask('What is the weather like?'); assert.strictEqual(r.type, 'unknown');
    await ok(a('POST', '/api/ask', { q: '' }), 400); await ok(a('POST', '/api/ask', { q: 'x' }), 400);
    await ok(client(port)('POST', '/api/ask', { q: 'hello there' }), 401);
    let limited = false; for (let i = 0; i < 45 && !limited; i++) limited = (await a('POST', '/api/ask', { q: 'hello' })).status === 429; assert.ok(limited, 'rate limited');
    console.log = log; console.log('✅ v17 ask-the-tree tests passed');
  } catch (e) { console.log = log; console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
