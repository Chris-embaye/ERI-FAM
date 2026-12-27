// Tests: drag-and-drop tree editing (connect / disconnect / undo). node test-dnd.js
'use strict';
const os = require('os'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = path.join(os.tmpdir(), 'erifam-dnd-' + process.pid); process.env.NODE_ENV = 'test';
const server = require('./server');
let base, cookie = '';
async function call(method, url, body, ck = cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie: ck }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && ck === cookie) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const ok = async p => { const r = await p; assert.ok(r.status < 300, JSON.stringify(r)); return r.body; };
server.listen(0, async () => {
  base = 'http://127.0.0.1:' + server.address().port;
  try {
    await server.ready;
    await ok(call('POST', '/api/signup', { name: 'Chris Embaye', email: 'c@x.com', password: 'password1', birthYear: 1990 }));
    const people = async () => await ok(call('GET', '/api/people'));
    const me = (await people())[0];
    const add = async (name, gender, relation, anchorId) => await ok(call('POST', '/api/people', { name, gender, relation, anchorId }));
    const dad = await add('Dad Embaye', 'male', 'parent', me.id);
    const stranger = await ok(call('POST', '/api/people', { name: 'Lone Uncle', gender: 'male' }));
    const aunt = await ok(call('POST', '/api/people', { name: 'Lone Aunt', gender: 'female' }));
    // uncle becomes dad's sibling → dad has no parents yet
    let r = await call('POST', '/api/links', { personId: stranger.id, relation: 'sibling', targetId: dad.id });
    assert.strictEqual(r.status, 400); assert.match(r.body.error, /Add a parent for Dad Embaye first/);
    // give dad a father by dragging the stranger onto him as a parent
    r = await ok(call('POST', '/api/links', { personId: stranger.id, relation: 'parent', targetId: dad.id }));
    let list = await people();
    assert.strictEqual(list.find(p => p.id === dad.id).fatherId, stranger.id);
    // that stranger can't also be a child of dad (cycle)
    r = await call('POST', '/api/links', { personId: stranger.id, relation: 'child', targetId: dad.id });
    assert.strictEqual(r.status, 400); assert.match(r.body.error, /own ancestor/);
    // grandmother as mother, auto-spouse with the grandfather
    await ok(call('POST', '/api/links', { personId: aunt.id, relation: 'parent', targetId: dad.id }));
    list = await people();
    assert.strictEqual(list.find(p => p.id === dad.id).motherId, aunt.id);
    assert.strictEqual(list.find(p => p.id === aunt.id).spouseId, stranger.id);
    // father slot taken
    const third = await ok(call('POST', '/api/people', { name: 'Third Man', gender: 'male' }));
    r = await call('POST', '/api/links', { personId: third.id, relation: 'parent', targetId: dad.id });
    assert.strictEqual(r.status, 400); assert.match(r.body.error, /already has a father/);
    // sibling: third becomes dad's sibling (takes both parents)
    await ok(call('POST', '/api/links', { personId: third.id, relation: 'sibling', targetId: dad.id }));
    list = await people();
    assert.strictEqual(list.find(p => p.id === third.id).fatherId, stranger.id);
    // child
    const kid = await ok(call('POST', '/api/people', { name: 'Little One', gender: 'female' }));
    const c = await ok(call('POST', '/api/links', { personId: kid.id, relation: 'child', targetId: me.id }));
    list = await people();
    assert.strictEqual(list.find(p => p.id === kid.id).fatherId, me.id === null ? null : (me.gender === 'female' ? null : me.id));
    // spouse
    const wife = await ok(call('POST', '/api/people', { name: 'Wife Embaye', gender: 'female' }));
    await ok(call('POST', '/api/links', { personId: wife.id, relation: 'spouse', targetId: me.id }));
    list = await people(); assert.strictEqual(list.find(p => p.id === me.id).spouseId, wife.id);
    r = await call('POST', '/api/links', { personId: third.id, relation: 'spouse', targetId: me.id });
    assert.strictEqual(r.status, 400); assert.match(r.body.error, /already has a spouse/);
    r = await call('POST', '/api/links', { personId: me.id, relation: 'spouse', targetId: me.id });
    assert.strictEqual(r.status, 400);
    // disconnect + undo
    const un = await ok(call('POST', '/api/unlink', { a: wife.id, b: me.id }));
    list = await people(); assert.strictEqual(list.find(p => p.id === me.id).spouseId, null);
    await ok(call('POST', '/api/links/restore', { before: un.before }));
    list = await people(); assert.strictEqual(list.find(p => p.id === me.id).spouseId, wife.id); assert.strictEqual(list.find(p => p.id === wife.id).spouseId, me.id);
    r = await call('POST', '/api/unlink', { a: wife.id, b: third.id });
    assert.strictEqual(r.status, 400);
    // another family cannot touch this tree
    const zr = await fetch(base + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Zed Other', email: 'z@x.com', password: 'password1', birthYear: 1980 }) });
    const zc = zr.headers.get('set-cookie').split(';')[0];
    r = await call('POST', '/api/links', { personId: kid.id, relation: 'spouse', targetId: me.id }, zc);
    assert.strictEqual(r.status, 404);
    r = await call('POST', '/api/links/restore', { before: [{ id: me.id, fatherId: null, motherId: null, spouseId: null }] }, zc);
    assert.strictEqual(r.status, 404);
    console.log('✅ drag-and-drop tests passed');
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
