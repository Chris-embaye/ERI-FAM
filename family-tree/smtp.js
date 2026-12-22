// Minimal SMTP client (no dependencies) so email works with any provider:
//   SMTP_URL=smtps://user:pass@smtp.example.com:465     (implicit TLS)
//   SMTP_URL=smtp://user:pass@smtp.example.com:587      (STARTTLS, required unless ?insecure=1)
//   MAIL_FROM="Eri-Fam <no-reply@yourdomain.com>"
'use strict';
const net = require('net');
const tls = require('tls');

const noCrlf = s => String(s).replace(/[\r\n]+/g, ' ').trim();           // header-injection defence
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const encWord = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const addrOf = s => { const m = /<([^<>]+)>/.exec(s); return noCrlf(m ? m[1] : s); };

function parseUrl(u) {
  const x = new URL(u);
  const secure = x.protocol === 'smtps:';
  return {
    secure, host: x.hostname, port: Number(x.port) || (secure ? 465 : 587),
    user: decodeURIComponent(x.username), pass: decodeURIComponent(x.password),
    insecure: x.searchParams.get('insecure') === '1',
    rejectUnauthorized: x.searchParams.get('selfsigned') !== '1',
  };
}

function buildMessage({ from, to, subject, text, date = new Date() }) {
  const body = b64(String(text).replace(/\r?\n/g, '\r\n')).replace(/(.{76})/g, '$1\r\n');
  return [
    `From: ${noCrlf(from)}`, `To: ${noCrlf(to)}`, `Subject: ${encWord(noCrlf(subject))}`,
    `Date: ${date.toUTCString()}`, `Message-ID: <${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@eri-fam>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', body,
  ].join('\r\n');
}

// Reads SMTP replies (handles multi-line "250-" replies).
function makeReader(getSock) {
  let buf = '', waiter = null;
  const tryResolve = () => {
    if (!waiter) return;
    const lines = buf.split('\r\n');
    for (let i = 0; i < lines.length - 1; i++) {
      if (/^\d{3} /.test(lines[i]) || /^\d{3}$/.test(lines[i])) {
        const reply = lines.slice(0, i + 1);
        buf = lines.slice(i + 1).join('\r\n');
        const w = waiter; waiter = null; w.resolve({ code: Number(reply[i].slice(0, 3)), lines: reply });
        return;
      }
    }
  };
  return {
    feed(d) { buf += d.toString('utf8'); tryResolve(); },
    fail(e) { if (waiter) { const w = waiter; waiter = null; w.reject(e); } },
    next() { return new Promise((resolve, reject) => { waiter = { resolve, reject }; tryResolve(); }); },
    reset() { buf = ''; },
  };
}

function send({ url, from, to, subject, text, timeoutMs = 20000 }) {
  const cfg = parseUrl(url);
  to = addrOf(to); const fromAddr = addrOf(from);
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(to) || !/^[^\s@<>]+@[^\s@<>]+$/.test(fromAddr)) return Promise.reject(new Error('bad address'));
  return new Promise((resolve, reject) => {
    let sock, done = false;
    const reader = makeReader(() => sock);
    const finish = err => { if (done) return; done = true; clearTimeout(timer); try { sock && sock.destroy(); } catch { /* ignore */ } err ? reject(err) : resolve(); };
    const timer = setTimeout(() => finish(new Error('SMTP timeout')), timeoutMs);
    const attach = s => { sock = s; s.on('data', d => reader.feed(d)); s.on('error', e => { reader.fail(e); finish(e); }); s.on('close', () => reader.fail(new Error('connection closed'))); };
    const cmd = async (line, ok) => {
      sock.write(line + '\r\n');
      const r = await reader.next();
      if (!ok.includes(r.code)) throw new Error(`SMTP ${r.code} after ${line.split(' ')[0]}`);
      return r;
    };
    (async () => {
      const opts = { host: cfg.host, port: cfg.port, servername: net.isIP(cfg.host) ? undefined : cfg.host, rejectUnauthorized: cfg.rejectUnauthorized };
      await new Promise((ok, bad) => {
        const s = cfg.secure ? tls.connect(opts, ok) : net.connect({ host: cfg.host, port: cfg.port }, ok);
        s.once('error', bad); attach(s);
      });
      let r = await reader.next(); if (r.code !== 220) throw new Error('SMTP greeting ' + r.code);
      r = await cmd('EHLO eri-fam.local', [250]);
      if (!cfg.secure && /STARTTLS/i.test(r.lines.join('\n'))) {
        await cmd('STARTTLS', [220]);
        const plain = sock; plain.removeAllListeners('data'); plain.removeAllListeners('close'); reader.reset();
        const up = tls.connect({ socket: plain, ...opts });
        await new Promise((ok, bad) => { up.once('secureConnect', ok); up.once('error', bad); });
        attach(up);
        r = await cmd('EHLO eri-fam.local', [250]);
      } else if (!cfg.secure && cfg.user && !cfg.insecure) {
        throw new Error('server offers no STARTTLS; refusing to send credentials in clear text (add ?insecure=1 to override)');
      }
      if (cfg.user) {
        const adv = r.lines.join('\n');
        if (/AUTH[ =].*PLAIN/i.test(adv)) await cmd('AUTH PLAIN ' + b64(`\0${cfg.user}\0${cfg.pass}`), [235]);
        else { await cmd('AUTH LOGIN', [334]); await cmd(b64(cfg.user), [334]); await cmd(b64(cfg.pass), [235]); }
      }
      await cmd(`MAIL FROM:<${fromAddr}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      const msg = buildMessage({ from, to, subject, text }).replace(/^\./gm, '..');
      await cmd(msg + '\r\n.', [250]);
      try { sock.write('QUIT\r\n'); } catch { /* ignore */ }
    })().then(() => finish(), finish);
  });
}

module.exports = { send, buildMessage, parseUrl };
