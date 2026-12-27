// Web Push tests: RFC 8291 test vector, independent decrypt round-trip, VAPID signature, SSRF allowlist,
// and an end-to-end delivery to a local mock push service.
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const os = require('os'), fs = require('fs'), path = require('path');
const wp = require('./webpush');
const unb = s => Buffer.from(s, 'base64url');

// 1. RFC 8291 Appendix A example
{
  const body = wp.encrypt('When I grow up, I want to be a watermelon', unb('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
    unb('BTBZMqHH6r4Tts7J_aSIgg'), { asPrivate: unb('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: unb('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.strictEqual(body.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
}
// 2. round trip, decrypting as the browser would (receiver side of the RFC)
function decrypt(body, uaEcdh, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const h = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  const uaPub = uaEcdh.getPublicKey();
  const ikm = h(h(auth, uaEcdh.computeSecret(asPub)), Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, Buffer.from([1])]));
  const prk = h(salt, ikm);
  const cek = h(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = h(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.strictEqual(pt[pt.length - 1], 2);
  return pt.subarray(0, pt.length - 1).toString();
}
{
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
  assert.strictEqual(decrypt(wp.encrypt('héllo ብሩክ', ua.getPublicKey(), auth), ua, auth), 'héllo ብሩክ');
}
// 3. VAPID JWT verifies with the published public key
{
  const k = wp.newVapidKeys();
  const hdr = wp.vapidHeader(k, 'https://fcm.googleapis.com/fcm/send/abc', 'mailto:a@b.co');
  const [, jwt, pub] = /^vapid t=(.+), k=(.+)$/.exec(hdr);
  const [h, c, s] = jwt.split('.');
  const raw = unb(pub);
  const pubKey = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
  assert(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: pubKey, dsaEncoding: 'ieee-p1363' }, unb(s)));
  const claims = JSON.parse(unb(c)); assert.strictEqual(claims.aud, 'https://fcm.googleapis.com');
}
// 4. endpoint allowlist
assert(wp.endpointAllowed('https://fcm.googleapis.com/fcm/send/x'));
assert(wp.endpointAllowed('https://updates.push.services.mozilla.com/wpush/v2/x'));
for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://169.254.169.254/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'file:///etc/passwd', 'nonsense'])
  assert(!wp.endpointAllowed(bad), bad);

// 5. end to end through the real server
(async () => {
  process.env.PUSH_ALLOW_ANY = '1'; process.env.NODE_ENV = 'test';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-push-'));
  process.env.DATA_DIR = dir; process.env.PORT = '0';
  const received = [];
  const mock = http.createServer((req, res) => { const ch = []; req.on('data', d => ch.push(d)); req.on('end', () => { received.push({ url: req.url, h: req.headers, body: Buffer.concat(ch) }); res.writeHead(req.url.includes('gone') ? 410 : 201); res.end(); }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const mockUrl = `http://127.0.0.1:${mock.address().port}`;
  const app = require('./server'); await app.ready;
  const srv = await new Promise(r => { const s = app.listen ? app.listen(0, () => r(s)) : (app.server || app).listen(0, () => r(app.server || app)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  let cookie = '';
  const call = async (m, p, b, ck = cookie) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); const j = await r.json().catch(() => ({})); return { r, j, sc }; };
  const signup = async (name, email) => { const x = await call('POST', '/api/signup', { name, email, password: 'password1' }, ''); const ck = x.sc.split(';')[0]; await call('POST', '/api/verify', { token: x.j.devToken }, ck); return { ck, id: x.j.id || x.j.user?.id }; };
  const a = await signup('Anna Test', 'anna@x.com'), b = await signup('Ben Test', 'ben@x.com');
  const me = async ck => (await call('GET', '/api/me', null, ck)).j;
  const aid = (await me(a.ck)).id, bid = (await me(b.ck)).id;
  const key = (await call('GET', '/api/push/key', null, b.ck)).j.key; assert.strictEqual(unb(key).length, 65);
  // Ben's "browser"
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const sub = { endpoint: `${mockUrl}/push/ben`, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
  assert.strictEqual((await call('POST', '/api/push/subscribe', { endpoint: 'ftp://evil.com/x', keys: sub.keys }, b.ck)).r.status, 400);
  assert.strictEqual((await call('POST', '/api/push/subscribe', { endpoint: sub.endpoint, keys: { p256dh: 'AAAA', auth: 'AAAA' } }, b.ck)).r.status, 400);
  { const x = await call('POST', '/api/push/subscribe', sub, b.ck); assert.strictEqual(x.r.status, 200, JSON.stringify(x.j)); }
  // Anna invites Ben as a connection → Ben (no open stream) gets a push
  await call('PUT', '/api/settings', { discoverable: true, city: 'Asmara' }, b.ck);
  const conn = await call('POST', '/api/connections', { toUserId: bid, kind: 'friend' }, a.ck);
  await new Promise(r => setTimeout(r, 400));
  assert.strictEqual(conn.r.status, 200, JSON.stringify(conn.j));
  {
    assert(received.length >= 1, 'push should have been delivered');
    const m = received[received.length - 1];
    assert(/^vapid t=.+, k=.+/.test(m.h.authorization)); assert.strictEqual(m.h['content-encoding'], 'aes128gcm');
    const p = JSON.parse(decrypt(m.body, ua, auth)); assert(/Anna Test/.test(p.body)); 
  }
  // an expired subscription (410) is removed automatically
  const ua2 = crypto.createECDH('prime256v1'); ua2.generateKeys();
  await call('POST', '/api/push/subscribe', { endpoint: `${mockUrl}/push/gone`, keys: { p256dh: ua2.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }, b.ck);
  assert(app.store.db.pushSubs.some(s => s.endpoint.endsWith('/push/gone')));
  await app.ctx.pushTo(bid, { title: 't', body: 'b' });
  assert(!app.store.db.pushSubs.some(s => s.endpoint.endsWith('/push/gone')), '410 subscription should be removed');
  assert(app.store.db.pushSubs.some(s => s.endpoint.endsWith('/push/ben')), 'healthy subscription is kept');
  // unsubscribe + signed-out access
  await call('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }, b.ck);
  assert(!app.store.db.pushSubs.some(s => s.endpoint.endsWith('/push/ben')));
  assert.strictEqual((await call('GET', '/api/push/key', null, '')).r.status, 401);
  console.log('✅ push tests passed');
  mock.close(); srv.close(); setTimeout(() => process.exit(0), 100);
})().catch(e => { console.error('❌', e); process.exit(1); });
