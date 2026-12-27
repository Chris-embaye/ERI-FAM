// File storage in any S3-compatible bucket (Cloudflare R2, Amazon S3, Backblaze B2, MinIO …), with no extra packages.
// Requests are signed with AWS Signature Version 4. Used for photos, voice notes and videos when S3_BUCKET is set.
//   S3_ENDPOINT           https://<account>.r2.cloudflarestorage.com   (for Amazon S3: https://s3.<region>.amazonaws.com)
//   S3_BUCKET             the bucket name
//   S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY
//   S3_REGION             default "auto" (R2); for Amazon S3 use the real region, e.g. eu-west-1
//   S3_PREFIX             optional folder inside the bucket, e.g. "eri-fam/"
'use strict';
const crypto = require('crypto');

const sha256 = d => crypto.createHash('sha256').update(d).digest('hex');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// Builds the Authorization header. `path` must already be percent-encoded; `headers` must include host, x-amz-date, x-amz-content-sha256.
function signRequest({ method, path, query = '', headers, payloadHash, accessKey, secretKey, region, service = 's3', amzDate }) {
  const names = Object.keys(headers).map(h => h.toLowerCase()).sort();
  const lower = {}; for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ');
  const canonical = [method, path, query, names.map(n => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const day = amzDate.slice(0, 8), scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + secretKey, day), region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  return { signature, authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` };
}

function s3Config(env = process.env) {
  const keys = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];
  if (!keys.some(k => env[k])) return null;
  const missing = keys.filter(k => !env[k]);
  if (missing.length) throw new Error('File storage is half set up. Also set: ' + missing.join(', '));
  let u; try { u = new URL(env.S3_ENDPOINT); } catch { throw new Error('S3_ENDPOINT must be a full address such as https://<account>.r2.cloudflarestorage.com'); }
  if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) throw new Error('S3_ENDPOINT must start with https://');
  const prefix = (env.S3_PREFIX || '').replace(/^\/+/, '');
  return { endpoint: u, bucket: env.S3_BUCKET, accessKey: env.S3_ACCESS_KEY_ID, secretKey: env.S3_SECRET_ACCESS_KEY, region: env.S3_REGION || 'auto', prefix: prefix && !prefix.endsWith('/') ? prefix + '/' : prefix };
}

function createS3Files(cfg, opts = {}) {
  const fetchFn = opts.fetch || fetch, retries = opts.retries ?? 2, timeoutMs = opts.timeoutMs || 30000;
  const base = cfg.endpoint.pathname.replace(/\/+$/, '');
  const pathFor = name => {
    if (!/^[\w.-]+$/.test(name)) throw new Error('bad file name');
    return `${base}/${enc(cfg.bucket)}/${cfg.prefix.split('/').filter(Boolean).map(enc).join('/')}${cfg.prefix ? '/' : ''}${enc(name)}`;
  };
  async function call(method, path, body, query = '') {
    let last;
    for (let i = 0; i <= retries; i++) {
      if (i) await new Promise(r => setTimeout(r, 200 * 2 ** i));
      const payload = body || Buffer.alloc(0), amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const headers = { host: cfg.endpoint.host, 'x-amz-content-sha256': sha256(payload), 'x-amz-date': amzDate };
      const { authorization } = signRequest({ method, path, query, headers, payloadHash: headers['x-amz-content-sha256'], accessKey: cfg.accessKey, secretKey: cfg.secretKey, region: cfg.region, amzDate });
      try {
        const res = await fetchFn(cfg.endpoint.origin + path + (query ? '?' + query : ''), { method, headers: { ...headers, authorization, ...(body ? { 'content-length': String(payload.length) } : {}) }, body: body || undefined, signal: AbortSignal.timeout(timeoutMs) });
        if (res.status >= 500 || res.status === 429) { last = new Error(`file storage answered ${res.status}`); await res.arrayBuffer().catch(() => {}); continue; }
        return res;
      } catch (e) { last = e; }
    }
    throw new Error('file storage is not reachable: ' + (last && last.message));
  }
  const fail = async (what, res) => { let t = ''; try { t = (await res.text()).slice(0, 200); } catch { /* ignore */ } return new Error(`file storage refused to ${what} (${res.status}) ${t.replace(/\s+/g, ' ')}`.trim()); };
  return {
    kind: 's3',
    async put(name, buf) { const res = await call('PUT', pathFor(name), Buffer.from(buf)); if (!res.ok) throw await fail('save a file', res); await res.arrayBuffer().catch(() => {}); },
    async get(name) {
      const res = await call('GET', pathFor(name));
      if (res.status === 404) { await res.arrayBuffer().catch(() => {}); return null; }
      if (!res.ok) throw await fail('read a file', res);
      return Buffer.from(await res.arrayBuffer());
    },
    async del(name) { try { const res = await call('DELETE', pathFor(name)); await res.arrayBuffer().catch(() => {}); } catch { /* a leftover file is better than a failed request */ } },
    // Startup check: writes, reads and removes a tiny file, so a wrong key or bucket stops the app with a clear message instead of losing uploads later.
    async check() {
      const name = '_check-' + crypto.randomBytes(4).toString('hex') + '.txt', data = Buffer.from('ok');
      await this.put(name, data);
      const back = await this.get(name);
      await this.del(name);
      if (!back || !back.equals(data)) throw new Error('file storage accepted a file but did not return it');
    },
  };
}

module.exports = { signRequest, s3Config, createS3Files };
