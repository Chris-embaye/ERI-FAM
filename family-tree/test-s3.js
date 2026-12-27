// Tests: photos, voice notes and videos in an S3-compatible bucket (Cloudflare R2 etc.). node test-s3.js
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), assert = require('assert');
const { signRequest, s3Config, createS3Files } = require('./s3');

// 1. request signing: Amazon's own published examples
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const AK = 'AKIAIOSFODNN7EXAMPLE', SK = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', D = '20130524T000000Z';
assert.strictEqual(signRequest({ method: 'GET', path: '/test.txt', headers: { host: 'examplebucket.s3.amazonaws.com', range: 'bytes=0-9', 'x-amz-content-sha256': EMPTY, 'x-amz-date': D }, payloadHash: EMPTY, accessKey: AK, secretKey: SK, region: 'us-east-1', amzDate: D }).signature, 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
const body = crypto.createHash('sha256').update('Welcome to Amazon S3.').digest('hex');
assert.strictEqual(signRequest({ method: 'PUT', path: '/test%24file.text', headers: { host: 'examplebucket.s3.amazonaws.com', date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-content-sha256': body, 'x-amz-date': D, 'x-amz-storage-class': 'REDUCED_REDUNDANCY' }, payloadHash: body, accessKey: AK, secretKey: SK, region: 'us-east-1', amzDate: D }).signature, '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd');
assert.strictEqual(signRequest({ method: 'GET', path: '/', query: 'lifecycle=', headers: { host: 'examplebucket.s3.amazonaws.com', 'x-amz-content-sha256': EMPTY, 'x-amz-date': D }, payloadHash: EMPTY, accessKey: AK, secretKey: SK, region: 'us-east-1', amzDate: D }).signature, 'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543');

// 2. settings
assert.strictEqual(s3Config({}), null, 'nothing set: no bucket');
assert.throws(() => s3Config({ S3_BUCKET: 'b' }), /S3_ENDPOINT.*S3_ACCESS_KEY_ID.*S3_SECRET_ACCESS_KEY/, 'half set up is a clear error');
assert.throws(() => s3Config({ S3_ENDPOINT: 'http://example.com', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' }), /https/);
assert.throws(() => s3Config({ S3_ENDPOINT: 'nonsense', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' }), /full address/);
const c = s3Config({ S3_ENDPOINT: 'https://x.r2.cloudflarestorage.com', S3_BUCKET: 'fam', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', S3_PREFIX: '/eri/' });
assert.strictEqual(c.region, 'auto'); assert.strictEqual(c.prefix, 'eri/'); assert.strictEqual(s3Config({ S3_ENDPOINT: 'https://x', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', S3_PREFIX: 'a/b' }).prefix, 'a/b/');

// 3. a fake bucket that checks every signature like the real one would
const KEY = { id: 'TESTKEY', secret: 'test/secret+key', region: 'auto' };
const objects = new Map(), log = []; let failNext = 0;
const fake = http.createServer((req, res) => {
  const chunks = []; req.on('data', d => chunks.push(d)); req.on('end', () => {
    const body = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
    log.push(req.method + ' ' + u.pathname);
    const reply = (code, text = '') => { res.writeHead(code, { 'Content-Type': 'application/xml' }); res.end(text); };
    if (failNext > 0) { failNext--; return reply(503, '<Error><Code>SlowDown</Code></Error>'); }
    const auth = req.headers.authorization || '', m = /Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]+)/.exec(auth);
    if (!m || m[1] !== KEY.id) return reply(403, '<Error><Code>InvalidAccessKeyId</Code></Error>');
    if (req.headers['x-amz-content-sha256'] !== crypto.createHash('sha256').update(body).digest('hex')) return reply(400, '<Error><Code>XAmzContentSHA256Mismatch</Code></Error>');
    if (Math.abs(Date.now() - Date.parse(req.headers['x-amz-date'].replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))) > 5 * 60e3) return reply(403, '<Error><Code>RequestTimeTooSkewed</Code></Error>');
    const headers = {}; for (const h of m[4].split(';')) headers[h] = req.headers[h];
    const want = signRequest({ method: req.method, path: u.pathname, query: u.searchParams.toString(), headers, payloadHash: req.headers['x-amz-content-sha256'], accessKey: KEY.id, secretKey: KEY.secret, region: m[3], amzDate: req.headers['x-amz-date'] });
    if (want.signature !== m[5]) return reply(403, '<Error><Code>SignatureDoesNotMatch</Code></Error>');
    const parts = u.pathname.split('/').filter(Boolean); if (decodeURIComponent(parts[0]) !== 'fam') return reply(404, '<Error><Code>NoSuchBucket</Code></Error>');
    const key = parts.slice(1).map(decodeURIComponent).join('/');
    if (req.method === 'PUT') { objects.set(key, body); return reply(200); }
    if (req.method === 'GET') { if (!objects.has(key)) return reply(404, '<Error><Code>NoSuchKey</Code></Error>'); res.writeHead(200, { 'Content-Length': objects.get(key).length }); return res.end(objects.get(key)); }
    if (req.method === 'DELETE') { objects.delete(key); return reply(204); }
    reply(405);
  });
});

fake.listen(0, '127.0.0.1', async () => {
  const endpoint = 'http://127.0.0.1:' + fake.address().port;
  const env = { S3_ENDPOINT: endpoint, S3_BUCKET: 'fam', S3_ACCESS_KEY_ID: KEY.id, S3_SECRET_ACCESS_KEY: KEY.secret, S3_PREFIX: 'eri-fam' };
  const quiet = console.log; 
  try {
    const f = createS3Files(s3Config(env), { retries: 2 });
    await f.check(); assert.ok(![...objects.keys()].some(k => k.includes('_check-')), 'the start-up check cleans up after itself');
    const data = crypto.randomBytes(3000);
    await f.put('abc123.png', data); assert.ok(objects.has('eri-fam/abc123.png'), 'files go under the folder prefix');
    assert.ok((await f.get('abc123.png')).equals(data), 'a file comes back exactly');
    assert.strictEqual(await f.get('missing.png'), null, 'a missing file is null, not an error');
    await f.del('abc123.png'); assert.ok(!objects.has('eri-fam/abc123.png'));
    await f.del('never-there.png');   // deleting nothing is fine
    await assert.rejects(f.put('../secrets', data), /bad file name/); await assert.rejects(f.get('a/b.png'), /bad file name/);
    // the bucket having a bad day: retried, then given up with a plain message
    failNext = 2; await f.put('retry.png', Buffer.from('x')); assert.ok(objects.has('eri-fam/retry.png'), 'two hiccups are retried');
    failNext = 9; await assert.rejects(f.put('down.png', Buffer.from('x')), /file storage answered 503|not reachable/); failNext = 0;
    // wrong key or secret
    const bad = createS3Files(s3Config({ ...env, S3_SECRET_ACCESS_KEY: 'wrong' }), { retries: 0 });
    await assert.rejects(bad.put('x.png', Buffer.from('x')), /refused to save a file \(403\).*SignatureDoesNotMatch/);
    await assert.rejects(bad.check(), /refused/);
    await assert.rejects(createS3Files(s3Config({ ...env, S3_BUCKET: 'nope' }), { retries: 0 }).check(), /\(404\)/);
    // a name that needs encoding stays valid
    await f.put('a_b-c.d.jpg', Buffer.from('1')); assert.ok(objects.has('eri-fam/a_b-c.d.jpg'));

    // 4. the real app on top of it: files land in the bucket, never on the disk or in the database
    objects.clear();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-s3-')); process.env.DATA_DIR = tmp; Object.assign(process.env, env);
    console.log = () => {};
    const server = require('./server'); await server.ready;
    server.listen(0, async () => {
      const port = server.address().port; let cookie = '';
      const call = async (method, url, bodyObj) => { const r = await fetch(`http://localhost:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: bodyObj && method !== 'GET' ? JSON.stringify(bodyObj) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const ct = r.headers.get('content-type') || ''; return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) }; };
      try {
        const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
        const s = await call('POST', '/api/signup', { name: 'Kidist Berhe', email: 'a@x.com', password: 'password1' }); await call('POST', '/api/verify', { token: s.data.devToken }); await call('POST', '/api/onboarded', {});
        const me = (await call('GET', '/api/me')).data, person = me.personId || (await call('GET', '/api/people')).data[0].id;
        const mem = await call('POST', `/api/people/${person}/memories`, { text: 'Coffee at grandmother\'s.', photo: PNG }); assert.strictEqual(mem.status, 200, JSON.stringify(mem.data));
        const stored = [...objects.keys()]; assert.strictEqual(stored.length, 1, 'one photo in the bucket: ' + stored); assert.ok(/^eri-fam\/[0-9a-f]{24}\.png$/.test(stored[0]));
        assert.ok(!fs.existsSync(path.join(tmp, 'uploads')) || fs.readdirSync(path.join(tmp, 'uploads')).length === 0, 'nothing on the local disk');
        const img = await call('GET', mem.data.photo); assert.strictEqual(img.status, 200); assert.ok(Buffer.isBuffer(img.data) && img.data.length > 20, 'the app serves the photo from the bucket');
        const out = await call('DELETE', `/api/memories/${mem.data.id}`); assert.strictEqual(out.status, 200);
        await new Promise(r => setTimeout(r, 300)); assert.strictEqual(objects.size, 0, 'deleting the memory deletes the file from the bucket');
        // 5. copying existing files into the bucket: copies once, skips what is already there, never deletes the source
        objects.clear();
        const src = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-s3src-')); fs.mkdirSync(path.join(src, 'uploads')); fs.writeFileSync(path.join(src, 'db.json'), '{}');
        fs.writeFileSync(path.join(src, 'uploads', 'aa11.png'), Buffer.from('one')); fs.writeFileSync(path.join(src, 'uploads', 'bb22.webm'), crypto.randomBytes(5000));
        const run = () => new Promise(resolve => { let out = ''; const ch = require('child_process').spawn(process.execPath, ['migrate-files-to-s3.js'], { cwd: __dirname, env: { ...process.env, ...env, DATA_DIR: src, DATABASE_URL: '' } }); ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => out += d); ch.on('close', code => resolve({ code, out })); });
        let m = await run(); assert.strictEqual(m.code, 0, m.out); assert.ok(/Copied 2, already there 0, failed 0/.test(m.out), m.out);
        assert.ok(objects.get('eri-fam/aa11.png').equals(Buffer.from('one')) && objects.get('eri-fam/bb22.webm').equals(fs.readFileSync(path.join(src, 'uploads', 'bb22.webm'))), 'copied byte for byte');
        m = await run(); assert.ok(/Copied 0, already there 2, failed 0/.test(m.out), m.out);
        assert.strictEqual(fs.readdirSync(path.join(src, 'uploads')).length, 2, 'the originals are left in place');
        // 6. data in PostgreSQL, files in the bucket (only when a test database is given)
        if (process.env.TEST_DATABASE_URL) {
          const { createStore } = require('./store'); objects.clear();
          const st = createStore({ dataDir: src, databaseUrl: process.env.TEST_DATABASE_URL, s3: s3Config(env) }); await st.ready;
          assert.strictEqual(st.kind, 'pg'); assert.strictEqual(st.filesKind, 's3');
          await st.files.put('pg01.png', Buffer.from('hello')); assert.ok(objects.has('eri-fam/pg01.png'));
          assert.deepStrictEqual(await st.files.get('pg01.png'), Buffer.from('hello'));
          const { Pool } = require('pg'); const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
          assert.strictEqual((await pool.query("select count(*)::int c from eri_files where name = 'pg01.png'")).rows[0].c, 0, 'not stored in the database'); await pool.end();
          await st.files.del('pg01.png'); await st.close();
        }
        quiet('✅ s3 file storage tests passed');
        await server.ctx.store.close(); process.exit(0);
      } catch (e) { quiet('❌', e.stack || e); process.exit(1); }
    });
  } catch (e) { quiet('❌', e.stack || e); process.exit(1); }
});
