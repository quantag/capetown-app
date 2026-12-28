// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the SSH client, against SSH servers that this test plays itself (the package ssh2). Adding a server,
// the first look at its key, passwords (asked, kept, wrong), a key made here, the server's own questions, typing,
// window size, a flood of output, a changed server key, the fingerprint or face check around what is kept, several terminals, a phone, passwords and keys in the Vault, and what the server's line refuses.
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { generateKeyPairSync } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url));
const { Server, utils } = req('ssh2');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();

const hostKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const seen = { sizes: [], tries: [], keys: new Set(), clients: new Set(), got: '' };
/** The server of the tests. ann: password "right". key: only the key that was put into seen.keys. code: asks for a password and a code. */
function sshd(key) {
  const srv = new Server({ hostKeys: [key] }, (c) => {
    seen.clients.add(c);
    c.on('error', () => {}); c.on('close', () => seen.clients.delete(c));
    c.on('authentication', (x) => {
      seen.tries.push(`${x.username}/${x.method}`);
      if (x.username === 'ann') return x.method === 'password' && x.password === 'right' ? x.accept() : x.reject(['password']);
      if (x.username === 'key') {
        if (x.method !== 'publickey') return x.reject(['publickey']);
        const k = [...seen.keys].map((p) => utils.parseKey(p)).find((p) => p.type === x.key.algo && p.getPublicSSH().equals(x.key.data));
        return k && (!x.signature || k.verify(x.blob, x.signature, x.hashAlgo) === true) ? x.accept() : x.reject(['publickey']);
      }
      if (x.method !== 'keyboard-interactive') return x.reject(['keyboard-interactive']);
      x.prompt([{ prompt: 'Password: ', echo: false }, { prompt: 'Code: ', echo: true }], (a) => (a[0] === 'right' && a[1] === '42' ? x.accept() : x.reject(['keyboard-interactive'])));
    });
    c.on('ready', () => c.on('session', (accept) => {
      const ses = accept();
      ses.on('pty', (a, _r, i) => { seen.sizes.push([i.cols, i.rows, i.term]); a?.(); });
      ses.on('window-change', (a, _r, i) => { seen.sizes.push([i.cols, i.rows]); a?.(); });
      ses.on('shell', (a) => {
        const io = a(); let l = '';
        io.write('Welcome to the test server\r\n$ ');
        io.on('data', (d) => {
          for (const ch of d.toString('utf8')) {
            seen.got += ch;
            if (ch === '\r') {
              io.write('\r\n');
              if (l === 'bracket') { io.write('\x1b[?2004h$ '); l = ''; continue; }
              if (l === 'exit') { io.exit(3); io.end(); return; }
              if (l === 'flood') { let n = 0; const more = () => { while (n < 20000) if (!io.write(`line ${n++} ${'x'.repeat(60)}\r\n`)) return io.once('drain', more); io.write('flood done\r\n$ '); }; more(); } else io.write(`you said ${l}\r\n$ `);
              l = '';
            } else if (ch >= ' ') { l += ch; io.write(ch); } else io.write(`<${ch.charCodeAt(0)}>`);
          }
        });
      });
    }));
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const b = await chromium.launch();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
// A device with a fingerprint or face check that gives a key (PRF).
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); }
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-development]'); await p.click('button[name=tool-ssh]'); await p.waitForSelector('button[name=ssh-new]');
};
const add = async (p, host, name, how = 'password') => { await p.click('button[name=ssh-new]'); await p.fill('input[name=ssh-host]', host); await p.fill('input[name=ssh-name]', name); if (how === 'key') await p.click('button[name=ssh-bykey]'); await p.click('button[name=ssh-save]'); await p.waitForSelector(`[data-server="${name}"]`); };
const go = (p, name) => p.click(`[data-server="${name}"] button[name=ssh-connect]`);
const T = '.sxterm:not([hidden])';
const text = (p) => p.$eval(`${T} .xterm-rows`, (e) => [...e.children].map((r) => r.textContent.replace(/\u00a0/g, ' ').trimEnd()).join('\n'));
const has = async (p, what) => { for (let i = 0; i < 80; i++) { if ((await text(p).catch(() => '')).includes(what)) return true; await p.waitForTimeout(100); } console.log(await text(p).catch(() => 'no terminal')); return false; };
const opened = async (p) => { await p.waitForSelector(`${T}[data-ssh=open]`); return has(p, 'Welcome to the test server'); };
const said = async (p) => { await p.waitForSelector(`${T}[data-ssh=over]`); return p.textContent(`${T} .sxstate span`); };
const line = (token, host, port, extra) => new Promise((done) => {
  const w = new WebSocket(`${API.replace('http', 'ws')}/ssh`);
  w.onopen = () => { w.send(JSON.stringify({ token, host, port })); extra?.(w); };
  w.onclose = (e) => done({ why: e.reason });
});

try {
  const first = await sshd(hostKey()), port = first.address().port;
  const A = await mk(`ssh${s}@x.com`, { viewport: { width: 1200, height: 760 }, permissions: ['clipboard-read', 'clipboard-write'], deviceScaleFactor: SHOTS ? 2 : 1 });
  await guard(A); await tool(A);
  const bookA = () => A.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook()), changeA = (f, x) => A.evaluate(async ([f, x]) => { const s = await import('/src/lib/ssh/store.ts'); await s.change((b) => new Function('b', 'x', f)(b, x)); }, [f, x]);

  // A server, its key, a password.
  await A.click('button[name=ssh-new]'); await A.fill('input[name=ssh-host]', `ssh ann@127.0.0.1 -p ${port}`); await A.press('input[name=ssh-host]', 'Tab');
  check('a pasted command fills the form', await A.inputValue('input[name=ssh-host]') === '127.0.0.1' && await A.inputValue('input[name=ssh-user]') === 'ann' && await A.inputValue('input[name=ssh-port]') === String(port));
  await A.fill('input[name=ssh-name]', 'Alpha'); await A.click('button[name=ssh-save]');
  await go(A, 'Alpha');
  const print = await A.textContent('[data-print]');
  check('the first time the key of the server is shown', print.startsWith('SHA256:'));
  check('nothing was signed in before that', seen.tries.length === 0);
  await A.click('button[name=ssh-hostyes]');
  await A.fill('input[name=ssh-answer]', 'wrong'); await A.click('button[name=ssh-ok]');
  await A.waitForSelector('.sxask .error'); check('a wrong password is said', /did not accept/.test(await A.textContent('.sxask .error')));
  await A.fill('input[name=ssh-answer]', 'right'); await A.check('input[name=ssh-keep]'); await A.click('button[name=ssh-ok]');
  await A.waitForSelector('[data-check]'); check('the first time it says what protects the password', /GateCape SSH/.test(await A.textContent('[data-check]')) && !(await A.$(`${T}[data-ssh=open]`))); if (SHOTS) await A.screenshot({ path: `${SHOTS}/check-first.png` });
  await A.click('button[name=ssh-check]');
  check('the terminal opens', await opened(A));
  const size = seen.sizes.find((x) => x[2]);
  check('with its size and kind', size[0] > 80 && size[1] > 20 && size[2] === 'xterm-256color');
  await A.keyboard.type('hellö'); await A.keyboard.press('Enter');
  check('typing goes there and back', await has(A, 'you said hellö'));
  await A.keyboard.press('Escape'); await A.keyboard.press('Control+c');
  check('Escape and Ctrl+C reach the server and close nothing', await has(A, '<27><3>'));
  // Pasting: one line waits for Enter, several are asked about, a shell that knows about pasting gets them in one piece.
  const clip = (t) => A.evaluate((t) => navigator.clipboard.writeText(t), t);
  await A.keyboard.press('Enter'); await clip('uptime\r\n'); seen.got = ''; await A.keyboard.press('Control+v'); await A.waitForTimeout(300);
  check('a pasted command waits for Enter', seen.got === 'uptime');
  await A.keyboard.press('Enter'); await clip('one\x1b[201~\ntwo\n'); seen.got = ''; await A.keyboard.press('Control+Shift+v'); await A.waitForSelector('.sxpasted');
  check('several lines are asked about first', /Paste 2 lines/.test(await A.textContent('.sxask')) && seen.got === ''); if (SHOTS) await A.screenshot({ path: `${SHOTS}/paste-lines.png` });
  await A.keyboard.press('Enter'); await A.waitForTimeout(200); check('Enter right after pasting is no yes', seen.got === '' && !(await A.$('.sxpasted')));
  await A.keyboard.press('Control+v'); await A.click('button[name=ssh-pasteyes]'); await A.waitForTimeout(300); check('a yes sends them, without hidden keys', seen.got === 'one[201~\rtwo\r');
  await A.keyboard.type('bracket'); await A.keyboard.press('Enter'); await A.waitForTimeout(300); seen.got = ''; await A.keyboard.press('Control+v'); await A.waitForTimeout(300);
  check('a shell that knows about pasting gets one piece, with no way out of it', seen.got === '\x1b[200~one[201~\rtwo\r\x1b[201~' && !(await A.$('.sxask')));
  await A.click(`${T} .xterm-screen`, { button: 'right' }); check('right click: the browser menu can paste into the terminal', await A.evaluate(() => document.activeElement?.classList.contains('xterm-helper-textarea')));
  await A.keyboard.press('Enter'); await A.keyboard.press('Escape'); await A.keyboard.press('Control+c'); await A.waitForTimeout(200);
  await A.setViewportSize({ width: 800, height: 600 }); await A.waitForTimeout(400);
  check('a new window size is told', seen.sizes.at(-1)[0] < size[0]);
  await A.keyboard.press('Enter'); await A.keyboard.type('flood'); await A.keyboard.press('Enter');
  check('a flood of output comes through whole', await has(A, 'flood done') && (await text(A)).includes('line 19999 '));

  { const b = await bookA(), x = b.servers[0]; check('kept only behind the check', !!x.sealed && !('password' in x) && !!b.safe && !JSON.stringify(b).includes('right')); }

  // A second terminal beside it, with the kept password.
  await A.click('button[name=ssh-more]'); await go(A, 'Alpha');
  check('the kept password is used and the key is known', await opened(A) && !(await A.$('.sxask')) && (await A.$$('.sxtab')).length === 2);
  await A.keyboard.type('exit'); await A.keyboard.press('Enter');
  check('the end is said', /exit 3/.test(await said(A)));
  await A.click(`${T} button[name=ssh-again]`); check('Connect again', await opened(A));
  await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]');
  check('the other terminal is still there', await has(A, 'flood done'));
  await A.mouse.click(5, 300); check('a press beside the window closes nothing', await A.isVisible(T));
  await A.click('.sxwin button[aria-label="Close"]'); await A.click('button[name=ssh-leave]'); await A.waitForTimeout(300);
  check('closing ends the connections', seen.clients.size === 0 && !(await A.$('.sxwin')));

  // A key made here.
  await A.click('button[name=tool-ssh]'); await A.click('button[name=ssh-keys]'); await A.click('button[name=ssh-makekey]'); await A.click('button[name=ssh-copykey]');
  const pub = await A.evaluate(() => navigator.clipboard.readText()); check('the public half is copied', /^ssh-ed25519 AAAA\S+ gatecape-key$/.test(pub));
  // Key files of others: a PEM without and an own format with a passphrase, and what is not a private key.
  const file = async (name, body) => { await A.setInputFiles('input[name=ssh-keyfile]', { name, mimeType: 'text/plain', buffer: Buffer.from(body) }); };
  await file('old.pem', hostKey()); await A.waitForSelector('[data-key="old"]');
  await file('mine.pub', pub); await A.waitForSelector('.sxbox .error'); check('a public key is refused with words', /public half/.test(await A.textContent('.sxbox .error')));
  const lockedKey = utils.generateKeyPairSync('ed25519', { cipher: 'aes256-ctr', passphrase: 'open', rounds: 16 });
  await file('locked', lockedKey.private); await A.fill('input[name=ssh-answer]', 'shut'); await A.click('button[name=ssh-ok]'); await A.waitForSelector('.sxask .error');
  await A.fill('input[name=ssh-answer]', 'open'); await A.click('button[name=ssh-ok]'); await A.waitForSelector('[data-key="locked"]');
  check('a key with a passphrase says so', /with a passphrase/.test(await A.textContent('[data-key="locked"]')));
  await A.click('button[name=ssh-back]');
  await add(A, `key@127.0.0.1:${port}`, 'Beta', 'key');
  await go(A, 'Beta'); check('a key the server does not know', /did not accept the key/.test(await said(A)));
  seen.keys.add(pub); await A.click(`${T} button[name=ssh-again]`); check('signed in with the key', await opened(A));
  await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]');
  seen.keys.add(lockedKey.public);
  await A.click('[data-server="Beta"] button[name=ssh-edit]'); await A.selectOption('select[name=ssh-key]', { label: 'locked (ED25519)' }); await A.click('button[name=ssh-save]');
  await go(A, 'Beta'); await A.fill('input[name=ssh-answer]', 'open'); await A.click('button[name=ssh-ok]');
  check('signed in with the locked key', await opened(A));
  await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]');

  // The check: refused, the password typed instead, a wrong password that was kept, another address, and what was kept before there was a check.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const refuse = (on) => A.evaluate((on) => { const c = navigator.credentials; if (on) { c.get = () => Promise.reject(new DOMException('no', 'NotAllowedError')); } else delete c.get; }, on);
  const leave = async () => { await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]'); };
  await refuse(true); seen.tries = []; await go(A, 'Alpha'); await A.waitForSelector('[data-check] .error'); check('refused: nothing goes out', !seen.tries.includes('ann/password')); if (SHOTS) await A.screenshot({ path: `${SHOTS}/check-refused.png` });
  await refuse(false); await A.click('button[name=ssh-check]'); check('and the next try opens it', await opened(A)); await leave();
  await refuse(true); await go(A, 'Alpha'); await A.waitForSelector('[data-check] .error'); await A.click('button[name=ssh-checkalt]'); await A.fill('input[name=ssh-answer]', 'right'); await A.click('button[name=ssh-ok]');
  check('or the password is typed', await opened(A) && (await bookA()).servers.find((x) => x.name === 'Alpha').sealed !== undefined); await leave(); await refuse(false);
  await A.click('[data-server="Alpha"] button[name=ssh-edit]'); await A.fill('input[name=ssh-user]', 'code'); await A.waitForFunction(() => /not used any more/.test(document.querySelector('[data-insafe]')?.textContent)); await A.fill('input[name=ssh-user]', 'ann');
  await A.click('button[name=ssh-unvault]'); await A.fill('input[name=ssh-password]', 'wrong'); await A.click('button[name=ssh-save]'); await A.waitForSelector('button[name=ssh-new]');
  seen.tries = []; await go(A, 'Alpha'); await A.waitForSelector('.sxask .error');
  check('a wrong kept password is sent once and forgotten', /not kept any more/.test(await A.textContent('.sxask .error')) && seen.tries.filter((x) => x === 'ann/password').length === 1 && !(await bookA()).servers.find((x) => x.name === 'Alpha').sealed);
  await A.click('.sxask button:has-text("Cancel")'); await said(A); await A.click(`${T} button[name=ssh-done]`);
  await changeA("b.servers.find((s) => s.name === 'Alpha').password = 'right'"); await A.click('.sxbox button[aria-label="Close"]'); await A.click('button[name=tool-ssh]');
  await A.waitForSelector('button[name=ssh-protect]'); await refuse(true); seen.tries = []; await go(A, 'Alpha'); await A.waitForSelector('[data-check] .error'); await A.click('button[name=ssh-checkno]'); await A.waitForTimeout(300);
  check('an old password without the check is not used', !(await A.$('.sxwin')) && !seen.tries.length); await refuse(false);
  await go(A, 'Alpha'); check('it goes behind the check first', await opened(A) && await bookA().then((b) => { const x = b.servers.find((s) => s.name === 'Alpha'); return !!x.sealed && !('password' in x); })); await leave();
  check('nothing is left without the check', !(await A.$('[data-bare]')) && (await bookA()).keys.every((k) => k.sealed && !k.text));

  // Two terminals ask at once: each question comes by itself and under its own name.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' }); await refuse(true);
  await go(A, 'Alpha'); await A.waitForSelector('[data-check] .error');
  await A.evaluate(() => document.querySelector('button[name=ssh-more]').click()); await A.waitForTimeout(200); await A.evaluate(() => document.querySelector('[data-server="Beta"] button[name=ssh-connect]').click()); await A.waitForTimeout(1500);
  check('the second question waits', /ann@/.test(await A.textContent('[data-check]')) && (await A.$$('[data-check]')).length === 1); await refuse(false);
  await A.click('button[name=ssh-check]'); await A.waitForSelector('.sxask input[name=ssh-answer]'); await A.fill('input[name=ssh-answer]', 'open'); await A.click('button[name=ssh-ok]');
  check('then it comes, and both are signed in', await opened(A) && (await A.$$('[data-ssh=open]')).length === 2);
  // A phone with its keyboard up: the window ends where the visible part ends, with the last line in sight.
  const was = A.viewportSize(); await A.setViewportSize({ width: 390, height: 800 });
  // (The page sets the height itself when the window changes size, so the stand-in for the keyboard is set again until the layout has settled.)
  let above = false;
  for (let i = 0; i < 20 && !above; i++) {
    await A.evaluate(() => { const r = document.documentElement; r.style.setProperty('--app-height', '420px'); r.classList.add('kb-open'); }); await A.waitForTimeout(300);
    above = await A.evaluate(() => { const w = document.querySelector('.sxwin').getBoundingClientRect(), s = [...document.querySelectorAll('.sxterm:not([hidden]) .sxscreen')].pop().getBoundingClientRect(); return w.bottom <= 420 && s.bottom <= 420 && s.height > 150; });
  }
  check('the terminal ends above the keyboard', above);
  await A.evaluate(() => { const r = document.documentElement; r.style.removeProperty('--app-height'); r.classList.remove('kb-open'); }); await A.setViewportSize(was); await A.waitForTimeout(300); await leave(); await leave();
  await refuse(true); await go(A, 'Alpha'); await A.waitForSelector('[data-check] .error'); await A.click('button[name=ssh-anew]'); check('setting it up again names the keys that go', /locked/.test(await A.textContent('[data-lost]')));
  await A.click('.sxask button:has-text("Cancel")'); await A.click('button[name=ssh-checkno]'); await said(A); await A.click(`${T} button[name=ssh-done]`); await refuse(false);

  // The limits of a new account: eight connections a minute (several were made above), so a fresh start for the rest.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  // The server asks its own questions.
  await add(A, `code@127.0.0.1:${port}`, 'Gamma'); await go(A, 'Gamma');
  await A.waitForSelector('.sxask input[name=ssh-answer]'); const boxes = await A.$$('input[name=ssh-answer]');
  check('both questions are asked, the code in the open', boxes.length === 2 && await boxes[1].getAttribute('type') === 'text');
  await boxes[0].fill('right'); await boxes[1].fill('42'); await A.click('button[name=ssh-ok]');
  check('signed in with a code', await opened(A));
  // The far end goes away.
  for (const c of seen.clients) c.end();
  check('a lost connection is said', /ended|lost|closed/.test(await said(A)));
  await A.click(`${T} button[name=ssh-done]`);

  // Another server at the same address: never by itself, and no password leaves.
  await new Promise((r) => { first.close(r); }); const second = new Promise((r) => { sshdAt(port).then(r); }); await second;
  seen.tries = [];
  await go(A, 'Alpha'); await A.waitForSelector('button[name=ssh-hostno]');
  check('a changed key stops everything', /has changed/.test(await A.textContent('.sxask')) && seen.tries.length === 0);
  await A.click('button[name=ssh-hostno]'); await said(A); check('and no password was sent', seen.tries.length === 0);
  await A.click(`${T} button[name=ssh-again]`); await A.click('button[name=ssh-hostyes]'); await A.waitForSelector('input[name=ssh-answer]');
  check('with a changed key the kept password does not go out by itself', !seen.tries.includes('ann/password'));
  await A.fill('input[name=ssh-answer]', 'right'); await A.click('button[name=ssh-ok]'); check('accepted on purpose', await opened(A));
  await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]');

  // What the line itself refuses.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const token = await A.evaluate(() => new Promise((done) => { const o = indexedDB.open('capetown'); o.onsuccess = () => done(null); })).then(() => A.evaluate(async () => (await import('/src/lib/api.ts')).getToken()));
  let heard = '';
  const plain = createServer((c) => { c.on('data', (d) => { heard += d; }); c.on('error', () => {}); c.write('220 mail\r\n'); setTimeout(() => c.end(), 400); });
  await new Promise((r) => plain.listen(0, '127.0.0.1', r));
  check('no line without a sign-in', (await line('x'.repeat(40), '127.0.0.1', port)).why === 'unauthorized');
  check('no line to something else, and it hears nothing', (await line(token, '127.0.0.1', plain.address().port)).why === 'not-ssh' && heard === '');
  check('bytes sent too early end it', (await line(token, '127.0.0.1', plain.address().port, (w) => w.send(Buffer.from('GET / HTTP/1.0\r\n\r\n')))).why === 'protocol' && heard === '');
  check('nonsense for an address', (await line(token, 'a b', 22)).why === 'address' && (await line(token, '127.0.0.1', 0)).why === 'address');
  const many = []; for (let i = 0; i < 10; i++) many.push((await line(token, '127.0.0.1', plain.address().port)).why);
  check('too many in a minute', many.at(-1) === 'busy' && many[0] === 'not-ssh');
  plain.close();

  // What is kept is kept encrypted, and is there after a reload.
  const raw = await A.evaluate(() => new Promise((done) => { const o = indexedDB.open('capetown'); o.onsuccess = () => { const q = o.result.transaction('secure').objectStore('secure').get('ssh'); q.onsuccess = () => done(new TextDecoder('latin1').decode(q.result.ct)); }; }));
  check('the store holds no readable word', raw.length > 500 && !/Alpha|right|PRIVATE|127\.0/.test(raw));
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('the servers are there after a reload', (await A.$$('[data-server]')).length === 3);
  await A.click('[data-server="Beta"] button[name=ssh-edit]'); await A.click('button[name=ssh-delete]'); await A.click('button[name=ssh-deleteyes]'); await A.waitForSelector('button[name=ssh-new]');
  check('a server can be deleted', (await A.$$('[data-server]')).length === 2);

  // A phone.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const P = await mk(`ssp${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await tool(P, true); await add(P, `ann@127.0.0.1:${port}`, 'Pocket');
  await go(P, 'Pocket'); await P.click('button[name=ssh-hostyes]'); await P.waitForSelector('input[name=ssh-answer]'); check('a device with no check keeps no password', !(await P.$('input[name=ssh-keep], select[name=ssh-where]')) && /not kept/.test(await P.textContent('.sxask'))); await P.fill('input[name=ssh-answer]', 'right'); await P.click('button[name=ssh-ok]');
  check('a phone gets its terminal', await opened(P));
  await P.waitForSelector('.sxkeys'); seen.got = '';
  for (const k of ['Escape', 'Up', 'Tab', 'Ctrl']) await P.click(`.sxkeys button[aria-label="${k}"]`);
  await P.keyboard.type('d'); await P.waitForTimeout(300);
  check('the row of keys, and Ctrl for the next letter', seen.got === '\x1b\x1b[A\t\x04');
  check('it fits the phone', await P.evaluate(() => { const r = document.querySelector('.sxwin').getBoundingClientRect(), c = document.querySelector('.xterm-screen').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && c.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));

  // With a Vault: a password and a key can be kept there, and are read from it right before they are used.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const V = await mk(`ssv${s}@x.com`, { viewport: { width: 1200, height: 760 }, permissions: ['clipboard-read', 'clipboard-write'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const shot = (n) => SHOTS && V.screenshot({ path: `${SHOTS}/${n}.png` });
  const MASTER = 'lamp otter cobalt ferry', book = () => V.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook());
  const unlock = async (word = MASTER) => { await V.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await V.$('.vaskbox button[name=vault-face]')) { if (word === MASTER) { await V.click('.vaskbox button[name=vault-face]'); return; } await V.click('.vaskbox button[name=vault-use-password]'); } await V.fill('.vaskbox input[type=password]', word); await V.keyboard.press('Enter'); };
  await guard(V);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await V.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await V.waitForTimeout(2000); await V.waitForSelector('.sidebar');
  await V.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await tool(V); await add(V, `ann@127.0.0.1:${port}`, 'Delta'); await go(V, 'Delta'); await V.click('button[name=ssh-hostyes]');
  await V.fill('input[name=ssh-answer]', 'right'); check('with a Vault the password is kept there unless one says no', await V.isChecked('input[name=ssh-keep]') && /in the Vault/.test(await V.textContent('.sxask label.check'))); await shot('vault-keep'); await V.click('button[name=ssh-ok]');
  await V.waitForSelector('.vaskbox'); check('the terminal waits for the Vault', !(await V.$(`${T}[data-ssh=open]`))); await shot('vault-ask');
  await unlock(); check('and opens then', await opened(V));
  let kept = (await book()).servers[0]; check('the password is not kept here, only the entry is named', kept.vault && !('password' in kept) && !kept.sealed);
  const drop = async () => { await V.click('.sxtab.on button[name=ssh-tabclose]'); await V.click('button[name=ssh-leave]'); };
  await drop(); await go(V, 'Delta'); await unlock(); check('signed in with the password from the Vault', await opened(V) && !(await V.$('.sxask'))); await drop();
  seen.tries = []; await go(V, 'Delta'); await V.click('.vaskbox button[aria-label=Close]');
  check('a Vault that stays shut ends the attempt', /Not connected/.test(await said(V)) && !seen.tries.includes('ann/password')); await V.click(`${T} button[name=ssh-done]`);
  // In the form: out of the Vault, a new one into it, and nothing is lost when the Vault stays shut.
  await V.click('[data-server="Delta"] button[name=ssh-edit]'); await V.waitForSelector('[data-invault]'); await V.click('button[name=ssh-unvault]');
  await V.fill('input[name=ssh-password]', 'wrong'); await V.click('button[name=ssh-save]'); await V.click('.vaskbox button[aria-label=Close]');
  await V.waitForSelector('.sxform .error'); check('nothing is saved without the Vault', /nothing was saved/.test(await V.textContent('.sxform .error')) && (await book()).servers[0].vault === kept.vault);
  await V.click('button[name=ssh-save]'); await unlock(); await V.waitForSelector('button[name=ssh-new]'); kept = (await book()).servers[0];
  await go(V, 'Delta'); await unlock(); await V.waitForSelector('.sxask .error');
  check('a wrong password from the Vault is said, and not kept over', /from the Vault/.test(await V.textContent('.sxask .error')) && !(await V.$('input[name=ssh-keep]')));
  await V.fill('input[name=ssh-answer]', 'right'); await V.click('button[name=ssh-ok]'); check('and the right one can be typed', await opened(V)); await drop();
  // An entry that was deleted in the Vault.
  await V.evaluate(async ([m, id]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); await v.remove(id); v.lock(); }, [MASTER, kept.vault]);
  await go(V, 'Delta'); await unlock(); await V.waitForSelector('.sxask .error'); check('a deleted entry is said', /not in the Vault any more/.test(await V.textContent('.sxask .error')) && await V.isVisible('input[name=ssh-keep]'));
  await V.click('.sxask button:has-text("Cancel")'); await said(V); await V.click(`${T} button[name=ssh-done]`);
  // A key.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await V.click('button[name=ssh-keys]'); await V.click('button[name=ssh-makekey]'); await unlock(); await V.waitForSelector('[data-key]:has-text("in the Vault")'); await shot('vault-key');
  await V.click('button[name=ssh-copykey]'); seen.keys.add(await V.evaluate(() => navigator.clipboard.readText()));
  check('a new key goes straight into the Vault, and the device is not asked', (await book()).keys.length === 1 && (await book()).keys.every((k) => k.vault && k.text === '' && !k.sealed) && !(await book()).safe && !(await V.$('button[name=ssh-tovault]')));
  await V.click('button[name=ssh-back]'); await add(V, `key@127.0.0.1:${port}`, 'Echo', 'key'); await go(V, 'Echo'); await unlock();
  check('signed in with the key from the Vault', await opened(V)); await drop();
  check('the Vault is shut again', await V.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));
  // A password that is in the Vault already is chosen there, and remembered for the server.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const inVault = (f, a) => V.evaluate(async ([m, f, a]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); try { return await new Function('v', 'a', `return (${f})(v, a)`)(v, a); } finally { v.lock(); } }, [MASTER, f.toString(), a]);
  const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await V.waitForTimeout(200); } return false; };
  // Nothing in the Vault is for this address yet.
  await inVault(async (v) => { for (const i of v.list()) if (i.kind === 'password') await v.remove(i.id); });
  const own = await inVault(async (v) => ({
    free: await v.save({ kind: 'password', name: 'Cloud admin', user: 'somebody', secret: 'right' }),
    shop: await v.save({ kind: 'password', name: 'Shop', user: 'ann', site: 'https://shop.example', secret: 'right' }),
    near: await v.save({ kind: 'password', name: 'Login 127.0.0.1', user: 'ann', secret: 'not-this-one' }),
  }));
  const siteOf = (id) => inVault(async (v, id) => (await v.reveal(id)).site, id), placeOf = (name) => V.evaluate(async (name) => { const st = await import('/src/lib/ssh/store.ts'); return st.vaultSite((await st.loadBook()).servers.find((x) => x.name === name)); }, name);
  const serverOf = async (name) => (await book()).servers.find((x) => x.name === name);
  await add(V, `ann@127.0.0.1:${port}`, 'Pico'); await go(V, 'Pico'); await V.waitForSelector('button[name=ssh-fromvault]'); await shot('vault-choose-button');
  await V.click('button[name=ssh-fromvault]'); await unlock(); await V.waitForSelector('.vpick');
  check('the list shows what fits first, and no password', (await V.getAttribute('.vpick button[name=vault-pick]', 'data-pick')) === 'Login 127.0.0.1' && !/right|not-this-one/.test(await V.textContent('.vpick'))); await shot('vault-choose');
  await V.click('[data-pick="Cloud admin"]');
  check('signed in with the chosen password', await opened(V));
  check('its entry is remembered for the server and now names it, with no second question', await until(async () => (await serverOf('Pico')).vault === own.free) && (await siteOf(own.free)) === (await placeOf('Pico')) && !(await V.$('.vaskbox')));
  await drop();
  await go(V, 'Pico'); await unlock(); check('the next time nothing is asked but the Vault', await opened(V) && !(await V.$('.sxask'))); await drop();
  // After a choice the Vault stays open for the keeping alone: its own window, opened right then, is locked.
  await V.click('button[name=ssh-new]'); await V.fill('input[name=ssh-host]', `ann@127.0.0.1:${port}`);
  await V.click('button[name=ssh-pickvault]'); await unlock(); await V.click('[data-pick="Shop"]'); await V.waitForSelector('[data-picked]');
  await V.click('button[name=ssh-back]'); await V.keyboard.press('Escape'); await V.click('.sxbox button[aria-label=Close]').catch(() => {});
  await V.click('button[name=folderback]'); await V.click('button[name=folder-tools]');
  await V.click('button[name=tool-vault]'); await V.waitForSelector('.modal.vault .vlock, .modal.vault .vtop');
  check('the Vault opened right after a choice asks for the password and the check', !!(await V.$('.modal.vault .vlock')) && !(await V.$('.modal.vault .vrow')));
  await V.keyboard.press('Escape'); await V.waitForSelector('.modal.vault', { state: 'detached' }); await V.click('button[name=folderback]'); await V.click('button[name=folder-development]'); await V.click('button[name=tool-ssh]'); await V.waitForSelector('button[name=ssh-new]');
  // In the form; an entry that names a website stays as it is, and the server gets one of its own.
  await V.click('button[name=ssh-new]'); await V.fill('input[name=ssh-host]', `ann@127.0.0.1:${port}`); await V.fill('input[name=ssh-name]', 'Kilo');
  await V.click('button[name=ssh-pickvault]'); await unlock(); await V.click('[data-pick="Shop"]'); await V.waitForSelector('[data-picked]');
  await V.click('button[name=ssh-save]'); await V.waitForSelector('[data-server="Kilo"]');
  { const k = await serverOf('Kilo'); check('an entry of a website is not changed: the server has an entry of its own', k.vault && k.vault !== own.shop && (await siteOf(own.shop)) === 'https://shop.example' && (await siteOf(k.vault)) === (await placeOf('Kilo'))); }
  // A key that is in the Vault and not in the list of keys here.
  const hadKey = (await book()).keys[0];
  await V.evaluate(async () => { const st = await import('/src/lib/ssh/store.ts'); await st.change((b) => { b.servers = b.servers.filter((x) => x.name !== 'Echo'); b.keys = []; }); (await import('/src/lib/tools/changed.ts')).arrived(); });
  await V.waitForTimeout(1000);
  await V.click('button[name=ssh-new]'); await V.fill('input[name=ssh-host]', `key@127.0.0.1:${port}`); await V.fill('input[name=ssh-name]', 'Lima'); await V.click('button[name=ssh-bykey]');
  await V.click('button[name=ssh-pickkey]'); await unlock(); await V.click('.vpick button[name=vault-pick]'); await V.waitForSelector('select[name=ssh-key]');
  await V.click('button[name=ssh-save]'); await V.waitForSelector('[data-server="Lima"]');
  { const b2 = await book(); check('a key chosen from the Vault is in the list of keys, by name only', b2.keys.length === 1 && b2.keys[0].vault === hadKey.vault && b2.keys[0].print === hadKey.print && b2.keys[0].text === '' && (await serverOf('Lima')).keyId === b2.keys[0].id); }
  await go(V, 'Lima'); await unlock(); check('and signs in; reading a secret asks for the Vault again, also right after a choice', await opened(V)); await drop();
  // An entry of the Vault goes only to the user and server that it was kept for, whatever the list of servers says.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await V.click('button[name=ssh-more]').catch(() => {}); await V.waitForSelector('button[name=ssh-new]');
  await add(V, `ann@127.0.0.1:${port}`, 'Foxtrot'); await go(V, 'Foxtrot'); await V.fill('input[name=ssh-answer]', 'right'); await V.click('button[name=ssh-ok]'); await unlock(); check('kept for Foxtrot', await opened(V)); await drop();
  const fox = (await book()).servers.find((x) => x.name === 'Foxtrot');
  check('the entry names its place', await V.evaluate(async ([m, id]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const e = await v.reveal(id); v.lock(); return e.site; }, [MASTER, fox.vault]) === `ssh://ann@127.0.0.1:${port}`);
  const third = await sshd(hostKey());
  await V.evaluate(async ([id, p]) => { const s = await import('/src/lib/ssh/store.ts'); await s.change((b) => { b.servers.find((x) => x.id === id).port = p; }); }, [fox.id, third.address().port]);
  seen.tries = [];
  await go(V, 'Foxtrot'); await V.click('button[name=ssh-hostyes]'); await unlock(); await V.waitForSelector('.sxask .error');
  check('a password kept for another server is not sent', /kept for another/.test(await V.textContent('.sxask .error')) && !seen.tries.some((x) => /password/.test(x)));
  await V.click('.sxask button:has-text("Cancel")'); await said(V); await V.click(`${T} button[name=ssh-done]`);

  // An entry from before entries named their place: on the device that kept it it still signs in, and its place is written into it. A server that another device named gets no such entry.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const olden = await V.evaluate(async ([m, port]) => {
    const v = await import('/src/lib/vault/vault.ts'), st = await import('/src/lib/ssh/store.ts');
    await v.checkHere(); await v.openByPassword(m);
    const ids = []; for (const n of ['Golf', 'Hotel']) ids.push(await v.save({ kind: 'password', name: `SSH ${n}`, user: 'ann', note: `SSH server 127.0.0.1:${port}`, secret: 'right' }));
    v.lock();
    await st.change((b) => { b.servers.push({ id: crypto.randomUUID(), name: 'Golf', host: '127.0.0.1', port, user: 'ann', auth: 'password', vault: ids[0] }, { id: crypto.randomUUID(), name: 'Hotel', host: '127.0.0.1', port, user: 'ann', auth: 'password', vault: ids[1], came: true }); });
    return ids;
  }, [MASTER, port]);
  await V.reload(); await V.waitForSelector('.sidebar'); await tool(V);
  await go(V, 'Golf'); await unlock(); check('an entry from before signs in where it was kept', await opened(V)); await drop();
  const sites = await V.evaluate(async ([m, ids]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const r = []; for (const id of ids) { const e = await v.reveal(id); r.push([e.site, e.note, e.secret]); } v.lock(); return r; }, [MASTER, olden]);
  check('and its place is written into it, with the rest as it was', sites[0][0] === `ssh://ann@127.0.0.1:${port}` && sites[0][1] === `SSH server 127.0.0.1:${port}` && sites[0][2] === 'right' && sites[1][0] === '');
  seen.tries = []; await go(V, 'Hotel'); await unlock(); await V.waitForSelector('.sxask .error');
  check('named by another device, an entry from before is not sent', /kept for another/.test(await V.textContent('.sxask .error')) && !seen.tries.some((x) => /password/.test(x)));
  await V.click('.sxask button:has-text("Cancel")'); await said(V); await V.click(`${T} button[name=ssh-done]`);

  // What was kept on a device before there was a Vault goes into it with one press.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const before = await bookA(), alone = before.servers.filter((x) => x.sealed).length + before.keys.filter((k) => k.sealed).length;
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A); await A.waitForSelector('[data-alone]');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/vault-move.png` });
  await A.click('button[name=ssh-movevault]'); await A.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); await A.click('.vaskbox button[aria-label=Close]');
  await A.waitForSelector('.sxbox .error'); check('with the Vault shut nothing is taken away here', (await bookA()).servers.filter((x) => x.sealed).length + (await bookA()).keys.filter((k) => k.sealed).length === alone && alone > 1);
  await A.click('button[name=ssh-movevault]'); await A.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await A.$('.vaskbox button[name=vault-face]')) await A.click('.vaskbox button[name=vault-face]'); else { await A.fill('.vaskbox input[type=password]', MASTER); await A.keyboard.press('Enter'); }
  await A.waitForFunction(() => !document.querySelector('[data-alone]'));
  { const b2 = await bookA(); check('all of it is in the Vault, and no longer on the device alone', b2.servers.every((x) => !x.sealed) && b2.keys.every((k) => k.vault && !k.sealed && k.text === '') && b2.servers.filter((x) => x.vault).length === before.servers.filter((x) => x.sealed).length); }
  await go(A, 'Alpha'); await A.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await A.$('.vaskbox button[name=vault-face]')) await A.click('.vaskbox button[name=vault-face]'); else { await A.fill('.vaskbox input[type=password]', MASTER); await A.keyboard.press('Enter'); }
  check('and signs in from there', await opened(A)); await A.click('.sxtab.on button[name=ssh-tabclose]'); await A.click('button[name=ssh-leave]');

  // The Paste button of the phone: in sight, with the clipboard and without it.
  check('the Paste button is in sight, also when the keys are pushed along', await P.evaluate(() => { const row = document.querySelector('.sxkeys'), b = row.querySelector('[name=ssh-paste]'), at = () => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; }; const first = at(); row.scrollLeft = 400; return first && row.scrollLeft > 100 && at(); }));
  await P.evaluate(() => { navigator.clipboard.readText = async () => 'ls -la\n'; }); seen.got = ''; await P.click('button[name=ssh-paste]'); await P.waitForTimeout(300); check('it pastes', seen.got === 'ls -la');
  if (SHOTS) await P.screenshot({ path: `${SHOTS}/paste-phone.png` });
  await P.evaluate(() => { navigator.clipboard.readText = () => Promise.reject(new Error('no')); }); seen.got = ''; await P.click('button[name=ssh-paste]'); await P.fill('textarea[name=ssh-pastefield]', 'by hand'); await P.click('button[name=ssh-pasteyes]'); await P.waitForTimeout(300);
  check('without the clipboard there is a field to paste into', seen.got === 'by hand' && !(await P.$('.sxask')));

  // One target takes ten new lines a minute from everybody together; the bytes of the caller must begin as SSH does.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const other = await P.evaluate(async () => (await import('/src/lib/api.ts')).getToken()), shut = createServer((c) => { c.on('error', () => {}); c.end('no\r\n'); });
  await new Promise((r) => shut.listen(0, '127.0.0.1', r)); const why = [];
  for (let i = 0; i < 12; i++) why.push((await line(i % 2 ? token : other, '127.0.0.1', shut.address().port)).why);
  check('one target, several accounts', why.slice(0, 10).every((x) => x === 'not-ssh') && why[10] === 'busy' && why[11] === 'busy');
  shut.close(); await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  check('only SSH goes out', (await line(token, '127.0.0.1', port, (w) => { w.onmessage = (e) => { if (typeof e.data === 'string') w.send(Buffer.from('GET / HTTP/1.0\r\n\r\n')); }; })).why === 'protocol');
} catch (e) { console.log('FAIL', e.message); ok = false; }
async function sshdAt(p) { const srv = await sshd(hostKey()); await new Promise((r) => srv.close(r)); return new Promise((r) => srv.listen(p, '127.0.0.1', () => r(srv))); }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok ? 0 : 1);
