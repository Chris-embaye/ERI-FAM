// Tests the SMTP client against an in-process mock server (plain + AUTH + dot-stuffing + injection defence).
'use strict';
const net = require('net');
const assert = require('assert');
const smtp = require('./smtp');

function mock(onMail) {
  return new Promise(res => {
    const srv = net.createServer(sock => {
      let data = '', inData = false, st = { from: null, to: null, auth: null };
      sock.write('220 mock ESMTP\r\n');
      sock.on('data', d => {
        data += d.toString();
        let i;
        while ((i = data.indexOf('\r\n')) >= 0 || (inData && data.includes('\r\n.\r\n'))) {
          if (inData) {
            const end = data.indexOf('\r\n.\r\n'); if (end < 0) break;
            st.body = data.slice(0, end); data = data.slice(end + 5); inData = false;
            sock.write('250 queued\r\n'); onMail(st); continue;
          }
          const line = data.slice(0, i); data = data.slice(i + 2);
          if (/^EHLO/.test(line)) sock.write('250-mock\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
          else if (/^AUTH PLAIN/.test(line)) { st.auth = Buffer.from(line.slice(11), 'base64').toString().split('\0'); sock.write('235 ok\r\n'); }
          else if (/^MAIL FROM/.test(line)) { st.from = line; sock.write('250 ok\r\n'); }
          else if (/^RCPT TO/.test(line)) { st.to = line; sock.write('250 ok\r\n'); }
          else if (line === 'DATA') { inData = true; sock.write('354 go\r\n'); }
          else if (line === 'QUIT') { sock.end('221 bye\r\n'); }
          else sock.write('500 ?\r\n');
        }
      });
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

(async () => {
  let got = null;
  const srv = await mock(m => { got = m; });
  const url = `smtp://user%40x:p%40ss@127.0.0.1:${srv.address().port}?insecure=1`;
  await smtp.send({ url, from: 'Eri-Fam <no-reply@eri.test>', to: 'Mom <mom@example.com>', subject: 'Verify ✓\r\nBcc: evil@x.com', text: 'Hello\n.dot line\nብሩክ' });
  assert.deepStrictEqual(got.auth, ['', 'user@x', 'p@ss']);
  assert.strictEqual(got.from, 'MAIL FROM:<no-reply@eri.test>');
  assert.strictEqual(got.to, 'RCPT TO:<mom@example.com>');
  const [head, ...rest] = got.body.split('\r\n\r\n');
  assert(!/^Bcc:/mi.test(head), 'header injection must be stripped');
  assert(/Subject: =\?UTF-8\?B\?/.test(head));
  const decoded = Buffer.from(rest.join('').replace(/\r\n/g, ''), 'base64').toString('utf8');
  assert(decoded.includes('.dot line') && decoded.includes('ብሩክ'));
  // credentials are refused over a clear-text link unless explicitly allowed
  await assert.rejects(smtp.send({ url: `smtp://u:p@127.0.0.1:${srv.address().port}`, from: 'a@b.co', to: 'c@d.co', subject: 's', text: 't' }), /STARTTLS/);
  // bad recipient
  await assert.rejects(smtp.send({ url, from: 'a@b.co', to: 'not-an-address', subject: 's', text: 't' }), /bad address/);
  srv.close();
  console.log('✅ smtp tests passed');
})().catch(e => { console.error('❌', e); process.exit(1); });
