// Web Push (RFC 8030 + VAPID RFC 8292 + message encryption RFC 8291 "aes128gcm"), no dependencies.
// Lets alerts and chat messages reach a phone/desktop even when Eri-Fam is fully closed.
'use strict';
const crypto = require('crypto');

const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// ---- RFC 8291 encryption ----
function encrypt(plaintext, uaPublic, authSecret, { asPrivate, salt } = {}) {
  const ecdh = crypto.createECDH('prime256v1');
  if (asPrivate) ecdh.setPrivateKey(asPrivate); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);                       // throws on an invalid point
  salt = salt || crypto.randomBytes(16);
  const prkKey = hmac(authSecret, secret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(plaintext), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21); salt.copy(header, 0); header.writeUInt32BE(4096, 16); header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ct]);
}

// ---- VAPID ----
function newVapidKeys() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]);
  return { publicKey: b64u(pub), privateJwk: jwk };
}
function vapidHeader(keys, endpoint, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const key = crypto.createPrivateKey({ key: keys.privateJwk, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

// Only real push services are accepted as endpoints, so a user can't make the server call arbitrary URLs (SSRF).
const PUSH_HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
function endpointAllowed(endpoint, allowAny = false) {
  let u; try { u = new URL(endpoint); } catch { return false; }
  if (allowAny) return /^https?:$/.test(u.protocol);
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (/^[\d.]+$/.test(host) || host.includes(':')) return false;
  return PUSH_HOSTS.some(re => re.test(host)) && endpoint.length <= 600;
}

async function sendPush(keys, subject, sub, payload, { ttl = 86400, allowAny = false } = {}) {
  if (!endpointAllowed(sub.endpoint, allowAny)) return { status: 0, gone: true };
  const body = encrypt(JSON.stringify(payload), unb64u(sub.p256dh), unb64u(sub.auth));
  const res = await fetch(sub.endpoint, {
    method: 'POST', redirect: 'manual', body, signal: AbortSignal.timeout(10000),
    headers: { Authorization: vapidHeader(keys, sub.endpoint, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'normal' },
  });
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}

// ---- wiring into the app ----
function register(ctx) {
  const { route, send, db, save } = ctx;
  const allowAny = process.env.PUSH_ALLOW_ANY === '1';          // tests only: lets a local mock server act as the push service
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
  if (!db.pushSubs) db.pushSubs = [];
  const keys = () => { if (!db.vapid) { db.vapid = newVapidKeys(); save(); } return db.vapid; };

  route('GET', '/api/push/key', async (req, res) => send(res, 200, { key: keys().publicKey }));

  route('POST', '/api/push/subscribe', async (req, res, { user, body }) => {
    const endpoint = String(body.endpoint || ''), k = body.keys || {};
    if (!endpointAllowed(endpoint, allowAny)) return send(res, 400, { error: 'Unsupported push service.' });
    const p256dh = unb64u(k.p256dh || ''), auth = unb64u(k.auth || '');
    if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) return send(res, 400, { error: 'Invalid subscription keys.' });
    try { const t = crypto.createECDH('prime256v1'); t.generateKeys(); t.computeSecret(p256dh); } catch { return send(res, 400, { error: 'Invalid subscription keys.' }); }
    db.pushSubs = db.pushSubs.filter(s => s.endpoint !== endpoint);        // a device belongs to whoever is signed in on it now
    const mine = db.pushSubs.filter(s => s.userId === user.id);
    if (mine.length >= 10) db.pushSubs = db.pushSubs.filter(s => s !== mine[0]);
    db.pushSubs.push({ userId: user.id, endpoint, p256dh: k.p256dh, auth: k.auth, ts: Date.now() });
    save(); send(res, 200, { ok: true });
  });
  route('POST', '/api/push/unsubscribe', async (req, res, { user, body }) => {
    db.pushSubs = db.pushSubs.filter(s => !(s.endpoint === body.endpoint && s.userId === user.id));
    save(); send(res, 200, { ok: true });
  });
  if (ctx.deleteHooks) ctx.deleteHooks.push(u => { db.pushSubs = db.pushSubs.filter(s => s.userId !== u.id); });

  async function pushTo(userId, payload) {
    const subs = db.pushSubs.filter(s => s.userId === userId);
    for (const s of subs) {
      try {
        const r = await sendPush(keys(), subject, s, payload, { allowAny });
        if (r.gone) { db.pushSubs = db.pushSubs.filter(x => x !== s); save(); }
      } catch (e) { console.error('push failed:', e.message); }
    }
  }
  ctx.pushTo = pushTo;

  // Anyone with the app open already gets the live update; everyone else gets a real push.
  const live = ctx.push;
  ctx.push = (userId, event) => {
    const p = event.pref || {}; // Settings → Notifications: in-app (live) and device push are chosen separately
    if (live && (event.type === 'message' || event.type === 'groupmsg' || p.app !== false)) live(userId, event);
    if (p.push === false) return;
    if (ctx.hasStream && ctx.hasStream(userId)) return;
    if (!db.pushSubs.some(s => s.userId === userId)) return;
    if (event.type === 'message') pushTo(userId, { title: `New message from ${event.name}`, body: 'Open Eri-Fam to reply', tag: 'msg-' + event.from, url: '/' });
    else if (event.type === 'groupmsg') pushTo(userId, { title: event.name, body: `${event.from} sent a message`, tag: 'grp-' + event.groupId, url: '/' });
    else if (event.type === 'notify' && event.text) pushTo(userId, { title: 'Eri-Fam', body: event.text, tag: 'notify', url: '/' });
  };
}

module.exports = { register, encrypt, newVapidKeys, vapidHeader, endpointAllowed, sendPush };
