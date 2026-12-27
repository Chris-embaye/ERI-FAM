// Tests: polls and group chat. node test-v7.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-v7-'));
const log = console.log; console.log = () => {};
const server = require('./server');
function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : await r.text() };
  };
}
server.listen(0, async () => {
  const port = server.address().port, db = server.ctx.db;
  const ok = async (p, code = 200) => { const r = await p; assert.strictEqual(r.status, code, JSON.stringify(r.data)); return r.data; };
  const signup = async (c, name, email) => { const r = await ok(c('POST', '/api/signup', { name, email, password: 'password1' })); await ok(c('POST', '/api/verify', { token: r.devToken })); return ok(c('GET', '/api/me')); };
  try {
    const [a, b, c] = [client(port), client(port), client(port)];
    const A = await signup(a, 'Kidist Berhe', 'a@x.com'), B = await signup(b, 'Tesfay Gebre', 'b@x.com'), C = await signup(c, 'Mehari Weldu', 'c@x.com');

    // ---------------- polls ----------------
    await ok(a('POST', '/api/posts', { text: 'Where is the reunion?', audience: 'public', poll: { options: ['Asmara'] } }), 400);                 // needs two options
    await ok(a('POST', '/api/posts', { text: 'Where?', audience: 'public', poll: { options: ['Oslo', 'oslo'] } }), 400);                      // duplicates
    await ok(a('POST', '/api/posts', { text: 'Where?', audience: 'public', poll: { options: ['1', '2', '3', '4', '5', '6', '7'] } }), 400);   // too many
    await ok(a('POST', '/api/posts', { text: 'Where?', audience: 'public', poll: { options: ['x', 'y'], hours: 0 } }), 400);                // bad duration
    await ok(a('POST', '/api/posts', { text: '', audience: 'public', poll: { options: ['x', 'y'] } }), 400);                                // needs a question
    const post = await ok(a('POST', '/api/posts', { text: 'Where is the reunion?', audience: 'public', poll: { options: ['Asmara', 'Oslo', 'London'], hours: 24 } }));
    assert.ok(post.poll && post.poll.options.length === 3 && post.poll.total === 0 && !post.poll.closed && post.poll.canClose);
    const [o1, o2, o3] = post.poll.options;
    let v = await ok(b('POST', `/api/posts/${post.id}/vote`, { options: [o2.id] }));
    assert.strictEqual(v.poll.total, 1); assert.deepStrictEqual(v.poll.myVotes, [o2.id]); assert.strictEqual(v.poll.options[1].count, 1);
    v = await ok(b('POST', `/api/posts/${post.id}/vote`, { options: [o3.id] }));                       // changing a vote moves it
    assert.strictEqual(v.poll.total, 1); assert.strictEqual(v.poll.options[1].count, 0); assert.strictEqual(v.poll.options[2].count, 1);
    await ok(b('POST', `/api/posts/${post.id}/vote`, { options: [o1.id, o2.id] }), 400);               // single choice
    await ok(b('POST', `/api/posts/${post.id}/vote`, { options: ['nope'] }), 400);
    v = await ok(a('POST', `/api/posts/${post.id}/vote`, { options: [o3.id] }));
    assert.strictEqual(v.poll.total, 2); assert.strictEqual(v.poll.options[2].count, 2);
    v = await ok(b('POST', `/api/posts/${post.id}/vote`, { options: [] }));                            // retract
    assert.strictEqual(v.poll.total, 1); assert.deepStrictEqual(v.poll.myVotes, []);
    // voters are visible to the author only
    await ok(b('GET', `/api/posts/${post.id}/poll/voters`), 404);
    const voters = await ok(a('GET', `/api/posts/${post.id}/poll/voters`));
    assert.deepStrictEqual(voters.options[2].voters.map(u => u.name), ['Kidist Berhe']);
    // the poll shows in the feed and in a permalink
    const feed = await ok(a('GET', '/api/feed'));
    assert.ok((feed.posts || feed).some(p => p.id === post.id && p.poll && p.poll.total === 1));
    // only the author can close it, and a closed poll refuses votes
    await ok(b('POST', `/api/posts/${post.id}/poll/close`), 404);
    v = await ok(a('POST', `/api/posts/${post.id}/poll/close`));
    assert.ok(v.poll.closed && !v.poll.canClose);
    await ok(b('POST', `/api/posts/${post.id}/vote`, { options: [o1.id] }), 400);
    // multiple-choice polls
    const mc = await ok(a('POST', '/api/posts', { text: 'Which dishes?', audience: 'public', poll: { options: ['Zigni', 'Shiro', 'Injera'], multi: true } }));
    v = await ok(b('POST', `/api/posts/${mc.id}/vote`, { options: [mc.poll.options[0].id, mc.poll.options[1].id] }));
    assert.strictEqual(v.poll.total, 1); assert.strictEqual(v.poll.myVotes.length, 2);
    // a stranger can't vote on a family-only poll
    const fam = await ok(a('POST', '/api/posts', { text: 'Family only?', audience: 'family', poll: { options: ['yes', 'no'] } }));
    await ok(c('POST', `/api/posts/${fam.id}/vote`, { options: [fam.poll.options[0].id] }), 404);
    // an expired poll is closed
    const old = await ok(a('POST', '/api/posts', { text: 'Soon over', audience: 'public', poll: { options: ['a', 'b'], hours: 1 } }));
    db.posts.find(p => p.id === old.id).poll.closesAt = Date.now() - 1000;
    await ok(b('POST', `/api/posts/${old.id}/vote`, { options: [old.poll.options[0].id] }), 400);   // an expired poll counts as closed

    // ---------------- group chat ----------------
    const g = await ok(a('POST', '/api/groups', { name: 'Adi Keih village', description: 'chat', privacy: 'public' }));
    await ok(b('POST', `/api/groups/${g.id}/join`));
    await ok(a('GET', `/api/groups/${g.id}/messages`));
    await ok(c('GET', `/api/groups/${g.id}/messages`), 404);                                           // not a member
    await ok(c('POST', `/api/groups/${g.id}/messages`, { text: 'hi' }), 403);
    await ok(a('POST', `/api/groups/${g.id}/messages`, { text: '   ' }), 400);
    const m1 = await ok(a('POST', `/api/groups/${g.id}/messages`, { text: 'Welcome, everyone!' }));
    assert.ok(m1.mine && m1.canDelete && m1.author.name === 'Kidist Berhe');
    let list = await ok(b('GET', `/api/groups/${g.id}/messages`));                                    // B first looks after A wrote
    assert.strictEqual(list.messages.length, 1); assert.strictEqual(list.messages[0].mine, false);
    let un = await ok(b('GET', '/api/group-chat/unread'));
    assert.strictEqual(un.total, 0, 'first look starts at zero');
    assert.strictEqual((await ok(b('GET', '/api/summary'))).groupChat, 0);
    await ok(a('POST', `/api/groups/${g.id}/messages`, { text: 'Second message' }));
    un = await ok(b('GET', '/api/group-chat/unread'));
    assert.strictEqual(un.total, 1); assert.strictEqual(un.groups[g.id], 1);
    assert.strictEqual((await ok(b('GET', '/api/summary'))).groupChat, 1, 'the Messages badge counts group chat');
    list = await ok(b('GET', `/api/groups/${g.id}/messages`));                                        // opening the chat reads it
    assert.deepStrictEqual(list.messages.map(m => m.text), ['Welcome, everyone!', 'Second message']);
    assert.strictEqual((await ok(b('GET', '/api/group-chat/unread'))).total, 0);
    // mute: no unread badge, but messages still arrive
    await ok(b('POST', `/api/groups/${g.id}/chat/mute`, { on: true }));
    await ok(a('POST', `/api/groups/${g.id}/messages`, { text: 'Third' }));
    assert.strictEqual((await ok(b('GET', '/api/group-chat/unread'))).total, 0);
    assert.strictEqual((await ok(b('GET', `/api/groups/${g.id}/messages`))).muted, true);
    // deleting: members delete their own, admins delete anyone's, others can't
    const bm = await ok(b('POST', `/api/groups/${g.id}/messages`, { text: 'from Tesfay' }));
    await ok(a('DELETE', `/api/groups/${g.id}/messages/${m1.id}`));                                   // author
    await ok(b('DELETE', `/api/groups/${g.id}/messages/${m1.id}`), 404);                              // already gone
    const m4 = await ok(a('POST', `/api/groups/${g.id}/messages`, { text: 'another' }));
    await ok(b('DELETE', `/api/groups/${g.id}/messages/${m4.id}`), 404);                              // not yours, not admin
    await ok(a('DELETE', `/api/groups/${g.id}/messages/${bm.id}`));                                   // the owner can moderate
    // blocked people's messages are hidden
    await ok(b('POST', `/api/groups/${g.id}/messages`, { text: 'blocked soon' }));
    await ok(a('POST', '/api/blocks', { userId: B.id }).then(r => r.status === 404 ? a('POST', `/api/block/${B.id}`) : r));
    assert.ok(!(await ok(a('GET', `/api/groups/${g.id}/messages`))).messages.some(m => m.author.id === B.id));
    await ok(a('DELETE', `/api/block/${B.id}`));
    // paging
    const t0 = Date.now() - 3600000;
    for (let i = 0; i < 120; i++) db.groupMessages.push({ id: 'bulk' + i, groupId: g.id, authorId: A.id, text: 'bulk ' + i, ts: t0 + i });
    // rate limit: 30 messages a minute per person
    let limited = 0; for (let i = 0; i < 32; i++) { const r = await a('POST', `/api/groups/${g.id}/messages`, { text: 'fast ' + i }); if (r.status === 429) limited++; }
    assert.ok(limited >= 1, 'rapid-fire messages are limited');
    const p1 = await ok(a('GET', `/api/groups/${g.id}/messages`));
    assert.strictEqual(p1.messages.length, 50); assert.strictEqual(p1.hasMore, true);
    const p2 = await ok(a('GET', `/api/groups/${g.id}/messages?before=${p1.messages[0].ts}`));
    assert.ok(p2.messages.length === 50 && p2.messages[p2.messages.length - 1].ts < p1.messages[0].ts && p2.hasMore);
    // the newest page of the oldest history ends with the oldest rows and says there is no more
    const oldest = await ok(a('GET', `/api/groups/${g.id}/messages?before=${t0 + 40}`));
    assert.ok(oldest.messages.length === 40 && !oldest.hasMore);
    // leaving removes access
    await ok(b('POST', `/api/groups/${g.id}/leave`));
    await ok(b('GET', `/api/groups/${g.id}/messages`), 404);
    // deleting the group removes its chat
    await ok(a('DELETE', `/api/groups/${g.id}`));
    await ok(a('GET', `/api/groups/${g.id}/messages`), 404);
    // a group post can carry a poll that only members see
    const g2 = await ok(a('POST', '/api/groups', { name: 'Cousins only', privacy: 'private' }));
    const gp = await ok(a('POST', '/api/posts', { text: 'Date?', groupId: g2.id, poll: { options: ['Sat', 'Sun'] } }));
    await ok(c('POST', `/api/posts/${gp.id}/vote`, { options: [gp.poll.options[0].id] }), 404);
    log('✅ v7 tests passed');
  } catch (e) { log('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
