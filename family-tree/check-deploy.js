#!/usr/bin/env node
// Pre-deploy check:   node check-deploy.js            (what the host still needs)
//                     node check-deploy.js --strict   (exit 1 if anything required is missing)
// 1. Every file the server loads is copied into the Docker image.  2. The server starts in production mode and answers.
// 3. The settings your host must provide are all there.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), { spawn } = require('child_process');
const strict = process.argv.includes('--strict');
let bad = 0, warn = 0;
const ok = m => console.log('  ✅ ' + m), no = m => { bad++; console.log('  ❌ ' + m); }, wr = m => { warn++; console.log('  ⚠️  ' + m); };

console.log('\n1. Docker image contents');
const docker = fs.readFileSync(path.join(__dirname, 'Dockerfile'), 'utf8');
const copied = new Set((docker.match(/^COPY\s+(.+?)\s+\.\/\s*$/gm) || []).flatMap(l => l.replace(/^COPY\s+/, '').replace(/\s+\.\/\s*$/, '').split(/\s+/)));
const needs = new Set(['server.js']);
for (let again = true; again;) { again = false; for (const f of [...needs]) { const src = fs.readFileSync(path.join(__dirname, f), 'utf8'); for (const m of src.matchAll(/require\('\.\/([\w-]+)'\)/g)) { const n = m[1] + '.js'; if (!needs.has(n) && fs.existsSync(path.join(__dirname, n))) { needs.add(n); again = true; } } } }
const missing = [...needs].filter(f => !copied.has(f));
missing.length ? no('not copied into the image: ' + missing.join(', ')) : ok(`all ${needs.size} server files are copied`);
for (const d of ['public', 'static-data']) (copied.has(d) || new RegExp('^COPY ' + d + ' ', 'm').test(docker)) ? ok(d + '/ is copied') : no(d + '/ is not copied');
fs.existsSync(path.join(__dirname, 'package-lock.json')) ? ok('package-lock.json is present') : wr('no package-lock.json (installs may differ between builds)');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
(pkg.dependencies && pkg.dependencies.pg) ? ok('the database driver (pg) is a dependency') : no('pg is not listed in package.json dependencies');

console.log('\n2. The server starts in production mode');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erifam-check-'));
const port = 20000 + Math.floor(Math.random() * 20000);
const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: String(port), DATA_DIR: dir, NODE_ENV: 'production', DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
const get = p => new Promise(res => http.get({ port, path: p, timeout: 3000 }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', () => res(null)));
(async () => {
  let h = null; for (let i = 0; i < 30 && !h; i++) { await new Promise(r => setTimeout(r, 200)); h = await get('/healthz'); }
  h && h.status === 200 ? ok('/healthz answers') : no('the server did not start:\n' + out.slice(0, 600));
  if (h) {
    const home = await get('/'); home && home.status === 200 && /og:title/.test(home.body) ? ok('the home page loads with its WhatsApp preview tags') : no('the home page did not load as expected');
    const csp = home && home.headers['content-security-policy']; csp && /frame-ancestors 'none'/.test(csp) ? ok('security headers are set') : no('security headers missing');
    for (const f of ['/privacy.html', '/terms.html', '/manifest.webmanifest', '/sw.js', '/icons/icon-512.png']) { const r = await get(f); r && r.status === 200 ? ok(f + ' is served') : no(f + ' is not served'); }
    const policy = await get('/privacy.html'); policy && /\[[^\]]{3,}\]/.test(policy.body) ? wr('the Privacy page still has [bracketed] gaps to fill in (your name, contact email, date)') : ok('the Privacy page has no unfilled gaps');
    const terms = await get('/terms.html'); terms && /\[[^\]]{3,}\]/.test(terms.body) ? wr('the Terms page still has [bracketed] gaps to fill in') : ok('the Terms page has no unfilled gaps');
  }
  child.kill();

  console.log('\n3. Settings your host must provide');
  const env = process.env, has = k => !!(env[k] && env[k].trim());
  const need = [
    ['DATABASE_URL', 'a Postgres or Supabase connection string, so data survives redeploys'],
    ['SMTP_URL', 'your email provider, e.g. smtps://user:pass@smtp.provider.com:465'],
    ['MAIL_FROM', 'the sender address, e.g. Eri-Fam <hello@yourdomain.com>'],
    ['ADMIN_EMAIL', 'the account(s) that can use the Moderation page (several: separate with commas)'],
    ['BASE_URL', 'your public address, e.g. https://eri-fam.example.com'],
  ];
  for (const [k, why] of need) has(k) ? ok(k + ' is set') : (strict ? no : wr)(`${k} is not set here: ${why}`);
  if (has('BASE_URL') && !/^https:\/\//.test(env.BASE_URL)) (strict ? no : wr)('BASE_URL should start with https://');
  has('VAPID_SUBJECT') ? ok('VAPID_SUBJECT is set') : wr('VAPID_SUBJECT is not set: use mailto:you@yourdomain.com so phone notifications identify you');
  has('TRUST_PROXY') ? ok('TRUST_PROXY is set') : wr('TRUST_PROXY=1 is needed behind Render/Fly so rate limits and https detection work');
  console.log(`\n${bad ? '❌ ' + bad + ' problem(s)' : '✅ no problems'}${warn ? `, ${warn} thing(s) still to set up` : ''}.`);
  console.log('(Settings that your host holds are not visible from this machine, so run this on the host with its settings to confirm them.)\n');
  process.exit(bad ? 1 : 0);
})();
