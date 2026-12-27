// API smoke tests: node test.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-'));
const server = require('./server');

function client(port) {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json() };
  };
}

server.listen(0, async () => {
  const port = server.address().port;
  const a = client(port), b = client(port);
  try {
    assert.strictEqual((await a('GET', '/api/me')).status, 401);
    assert.strictEqual((await a('POST', '/api/signup', { name: 'Me', email: 'bad', password: 'password1' })).status, 400);
    assert.strictEqual((await a('POST', '/api/signup', { name: 'Me', email: 'me@x.com', password: 'short' })).status, 400);
    assert.strictEqual((await a('POST', '/api/signup', { name: 'Me', email: 'me@x.com', password: 'password1', birthYear: 1990, gender: 'male' })).status, 200);
    assert.strictEqual((await a('POST', '/api/signup', { name: 'Me', email: 'me@x.com', password: 'password1' })).status, 409);

    const me = (await a('GET', '/api/me')).data;
    const dad = (await a('POST', '/api/people', { name: 'Dad', relation: 'parent', anchorId: me.personId, gender: 'male' })).data;
    const mom = (await a('POST', '/api/people', { name: 'Mom', relation: 'parent', anchorId: me.personId, gender: 'female' })).data;
    assert.strictEqual((await a('POST', '/api/people', { name: 'Dad2', relation: 'parent', anchorId: me.personId, gender: 'male' })).status, 400, 'only one father');
    let people = (await a('GET', '/api/people')).data;
    const byName = n => people.find(p => p.name === n);
    assert.strictEqual(byName('Dad').spouseId, mom.id, 'parents become spouses');
    assert.strictEqual(byName('Me').fatherId, dad.id);

    const sis = (await a('POST', '/api/people', { name: 'Sis', relation: 'sibling', anchorId: me.personId, gender: 'female' })).data;
    people = (await a('GET', '/api/people')).data;
    assert.strictEqual(byName('Sis').fatherId, dad.id);
    assert.strictEqual(byName('Sis').motherId, mom.id);

    const wife = (await a('POST', '/api/people', { name: 'Wife', relation: 'spouse', anchorId: me.personId })).data;
    const kid = (await a('POST', '/api/people', { name: 'Kid', relation: 'child', anchorId: me.personId })).data;
    people = (await a('GET', '/api/people')).data;
    assert.strictEqual(byName('Kid').fatherId, me.personId);
    assert.strictEqual(byName('Kid').motherId, wife.id);

    // edit + validation
    assert.strictEqual((await a('PUT', `/api/people/${kid.id}`, { name: '' })).status, 400);
    assert.strictEqual((await a('PUT', `/api/people/${kid.id}`, { name: 'Kiddo', birthYear: '2015' })).data.name, 'Kiddo');

    // invite → relative joins same tree and claims the node
    const { token } = (await a('POST', `/api/people/${sis.id}/invite`)).data;
    assert.ok(token);
    assert.strictEqual((await b('GET', `/api/invite-info/${token}`)).data.personName, 'Sis');
    assert.strictEqual((await b('POST', '/api/signup', { name: 'Sis', email: 'sis@x.com', password: 'password1', invite: token })).status, 200);
    assert.strictEqual((await b('GET', '/api/me')).data.personId, sis.id);
    assert.strictEqual((await b('GET', '/api/people')).data.length, people.length, 'same tree');
    assert.strictEqual((await b('GET', `/api/invite-info/${token}`)).status, 404, 'invite single-use');
    assert.strictEqual((await a('DELETE', `/api/people/${sis.id}`)).status, 400, 'cannot delete claimed person');

    // tree isolation
    const c = client(port);
    await c('POST', '/api/signup', { name: 'Stranger', email: 's@x.com', password: 'password1' });
    assert.strictEqual((await c('GET', '/api/people')).data.length, 1);
    assert.strictEqual((await c('PUT', `/api/people/${kid.id}`, { name: 'Hacked' })).status, 404);

    // delete unlinks
    assert.strictEqual((await a('DELETE', `/api/people/${kid.id}`)).status, 200);
    // login/logout
    const d = client(port);
    assert.strictEqual((await d('POST', '/api/login', { email: 'me@x.com', password: 'wrongpass' })).status, 401);
    assert.strictEqual((await d('POST', '/api/login', { email: 'me@x.com', password: 'password1' })).status, 200);
    console.log('✅ all tests passed');
    process.exitCode = 0;
  } catch (e) { console.error('❌', e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(process.exitCode), 200);
});
