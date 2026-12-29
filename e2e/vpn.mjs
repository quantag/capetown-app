// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: VPN profiles, and the SSH client reaching a server through one. The far end is real: OpenVPN servers
// that this test starts itself (needs the program `openvpn`, root or sudo without a password, and /dev/net/tun), with
// an SSH server behind them that the test plays (the package ssh2). On a machine without OpenVPN only the profile
// window and the refusals of the server's line are tested, and the test says so.
// Covered: adding a profile from a file, what goes to the Vault, lines that are left out, profiles that cannot work
// here, the trial connection, a terminal through the tunnel, a second one on the same tunnel, user name and password,
// a VPN server from another authority, a server key pinned together with the profile, removing, the line's refusals.
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const req = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url));
const { Server } = req('ssh2');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const SHOTS = process.env.SHOTS;
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();

// ---------- the far end ----------
const dir = mkdtempSync(join(tmpdir(), 'vpn-e2e-'));
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const read = (f) => readFileSync(join(dir, f), 'utf8');
const root = process.getuid?.() === 0;
const sudo = (() => { if (root) return []; try { execFileSync('sudo', ['-n', 'true'], { stdio: 'ignore' }); return ['sudo', '-n']; } catch { return null; } })();
const real = (() => { try { execFileSync('openvpn', ['--version'], { stdio: 'ignore' }); } catch (e) { if (e.code === 'ENOENT') return false; } return !!sudo && existsSync('/dev/net/tun'); })();
const freePort = () => new Promise((r) => { const x = createServer(); x.listen(0, '127.0.0.1', () => { const p = x.address().port; x.close(() => r(p)); }); });
const cert = (ca, name, usage) => {
  sh('openssl', ['req', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.csr`, '-subj', `/CN=${name}`]);
  writeFileSync(join(dir, `${name}.ext`), `basicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=${usage}\n`);
  sh('openssl', ['x509', '-req', '-in', `${name}.csr`, '-CA', `${ca}.crt`, '-CAkey', `${ca}.key`, '-CAcreateserial', '-out', `${name}.crt`, '-days', '2', '-extfile', `${name}.ext`]);
};
const authority = (name) => sh('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.crt`, '-days', '2', '-subj', `/CN=${name}`]);
const daemons = [];
/** One OpenVPN server on TCP; resolves when it listens. */
const server = (name, port, net, lines) => new Promise((done, fail) => {
  writeFileSync(join(dir, `${name}.conf`), ['dev-type tun', `dev e2e${name}`, 'topology subnet', 'ca ca.crt', 'cert server.crt', 'key server.key', 'dh none', 'keepalive 10 60', 'verb 3', 'duplicate-cn',
    'proto tcp-server', 'local 127.0.0.1', `port ${port}`, `server 10.${net}.0.0 255.255.255.0`, ...lines].join('\n') + '\n');
  const cmd = [...sudo, 'openvpn', '--cd', dir, '--config', `${name}.conf`];
  const p = spawn(cmd[0], cmd.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
  daemons.push(p);
  let out = '';
  const t = setTimeout(() => fail(new Error(`the OpenVPN server "${name}" did not start:\n${out.slice(-600)}`)), 20_000);
  p.stdout.on('data', (d) => { out += d; if (out.includes('Initialization Sequence Completed')) { clearTimeout(t); done(); } });
  p.stderr.on('data', (d) => { out += d; });
  p.on('exit', () => { clearTimeout(t); fail(new Error(`the OpenVPN server "${name}" ended:\n${out.slice(-600)}`)); });
});
const block = (tag, text) => `<${tag}>\n${text.trim()}\n</${tag}>\n`;

const hostKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const seen = { from: [], clients: new Set() };
/** The SSH server behind the VPN: ann with the password "right", a shell that answers. */
function sshd(key) {
  const srv = new Server({ hostKeys: [key] }, (c, info) => {
    seen.from.push(info.ip); seen.clients.add(c);
    c.on('error', () => {}); c.on('close', () => seen.clients.delete(c));
    c.on('authentication', (x) => (x.username === 'ann' && x.method === 'password' && x.password === 'right' ? x.accept() : x.reject(['password'])));
    c.on('ready', () => c.on('session', (accept) => {
      const ses = accept();
      ses.on('pty', (a) => a?.()); ses.on('window-change', (a) => a?.());
      ses.on('shell', (a) => {
        const io = a(); let l = '';
        io.write('Welcome behind the VPN\r\n$ ');
        io.on('data', (d) => { for (const ch of d.toString('utf8')) { if (ch === '\r') { io.write(`\r\nyou said ${l}\r\n$ `); l = ''; } else if (ch >= ' ') { l += ch; io.write(ch); } } });
      });
    }));
  });
  return new Promise((r) => srv.listen(0, '0.0.0.0', () => r(srv)));
}

// ---------- the page ----------
const b = await chromium.launch();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tools = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-development]'); };
const T = '.sxterm:not([hidden])';
const text = (p) => p.$eval(`${T} .xterm-rows`, (e) => [...e.children].map((r) => r.textContent.replace(/\u00a0/g, ' ').trimEnd()).join('\n'));
const has = async (p, what) => { for (let i = 0; i < 100; i++) { if ((await text(p).catch(() => '')).includes(what)) return true; await p.waitForTimeout(100); } console.log(await text(p).catch(() => 'no terminal')); return false; };
const said = async (p) => { await p.waitForSelector(`${T}[data-ssh=over]`, { timeout: 30_000 }); return p.textContent(`${T} .sxstate span`); };
const MASTER = 'lamp otter cobalt ferry';
const line = (token, host, port, first) => new Promise((done) => {
  const w = new WebSocket(`${API.replace('http', 'ws')}/vpn`); let opened = false;
  w.onopen = () => w.send(JSON.stringify({ token, host, port }));
  w.onmessage = (e) => { if (typeof e.data === 'string' && JSON.parse(e.data).t === 'open') { opened = true; if (first) w.send(first); } };
  w.onclose = (e) => done({ why: e.reason, opened });
});

try {
  const P = await mk(`vpn${s}@x.com`, { viewport: { width: 1200, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const shot = (n) => SHOTS && P.screenshot({ path: `${SHOTS}/vpn-${n}.png` }).catch(() => {});
  const unlock = async (word = MASTER) => { await P.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await P.$('.vaskbox button[name=vault-face]')) { if (word === MASTER) { await P.click('.vaskbox button[name=vault-face]'); return; } await P.click('.vaskbox button[name=vault-use-password]'); } await P.fill('.vaskbox input[type=password]', word); await P.keyboard.press('Enter'); };
  const book = () => P.evaluate(async () => (await import('/src/lib/vpn/store.ts')).loadBook());
  const give = (name, body) => P.setInputFiles('input[name=vpn-file]', { name, mimeType: 'text/plain', buffer: Buffer.from(body) });
  await guard(P);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await P.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await P.evaluate(() => import('/src/lib/vpn/line.ts')).catch(() => {}); await P.waitForTimeout(2000); await P.waitForSelector('.sidebar');
  const token = await P.evaluate(async () => (await import('/src/lib/api.ts')).getToken());

  authority('ca'); authority('other');
  cert('ca', 'server', 'serverAuth'); cert('ca', 'client', 'clientAuth');
  let wrap = '-----BEGIN OpenVPN Static key V1-----\n' + 'ab'.repeat(256).match(/.{32}/g).join('\n') + '\n-----END OpenVPN Static key V1-----\n';
  writeFileSync(join(dir, 'tc.key'), wrap); chmodSync(join(dir, 'tc.key'), 0o600);
  const portA = await freePort(), portB = await freePort();
  const profile = (port, more = '', ca = 'ca') => `client\ndev tun\nproto tcp\nremote 127.0.0.1 ${port}\nremote-cert-tls server\nnobind\n${more}${block('ca', read(`${ca}.crt`))}${block('tls-crypt', wrap)}`;
  const withCert = block('cert', read('client.crt')) + block('key', read('client.key'));

  await tools(P); await P.click('button[name=tool-vpn]'); await P.waitForSelector('button[name=vpn-new]');
  check('the window says what it is for, and that it is new', /not a VPN for the whole device/.test(await P.textContent('.vpbox')) && /This part is new/.test(await P.textContent('.vpbox')) && !!(await P.$('[data-empty]')));
  await shot('empty');

  // Without a Vault a profile with keys is not taken.
  await P.click('button[name=vpn-new]'); await give('office.ovpn', profile(portA, 'up /etc/openvpn/up.sh\nscript-security 2\n') + withCert);
  await P.waitForSelector('[data-tovault]');
  check('the file is read: server, name, what is private', /127\.0\.0\.1/.test(await P.textContent('[data-servers]')) && await P.inputValue('input[name=vpn-name]') === 'office' && /private key/i.test(await P.textContent('[data-tovault]')));
  check('lines that run programs are left out and named', /up \/etc\/openvpn\/up\.sh/.test(await P.textContent('[data-dropped]')));
  check('without a Vault it is not added', !!(await P.$('[data-novault]')) && await P.isDisabled('button[name=vpn-save]'));
  await P.click('button[name=vpn-back]');
  await P.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);

  // What cannot work here is said before anything is kept.
  const cannot = async (name, body) => { await P.click('button[name=vpn-new]'); await give(name, body); await P.waitForSelector('[data-cannot]'); const t = await P.textContent('[data-cannot]'); const off = await P.isDisabled('button[name=vpn-save]'); await P.click('button[name=vpn-back]'); return off ? t : ''; };
  check('a profile for UDP only is refused with words', /TCP/.test(await cannot('udp.ovpn', profile(portA, '', 'ca').replace('proto tcp', 'proto udp') + withCert)));
  check('a profile that wants compression is refused', /compress/i.test(await cannot('lz.ovpn', profile(portA, 'compress lz4\n') + withCert)));
  check('a profile with a check we do not make is refused', /tls-verify|not supported|cannot/i.test(await cannot('v.ovpn', profile(portA, 'remote-cert-ku e0\n') + withCert)));

  // A profile whose key is in a file beside it.
  await P.click('button[name=vpn-new]'); await give('office.ovpn', profile(portA, 'cert client.crt\nkey client.key\n'));
  await P.waitForSelector('[data-missing=key]'); check('files that the profile names are asked for', await P.isDisabled('button[name=vpn-save]') && !!(await P.$('[data-missing=cert]')));
  const extra = async (option, file) => { await P.click(`button[name=vpn-add-${option}]`).catch(() => {}); await P.setInputFiles('input[name=vpn-more]', { name: file, mimeType: 'text/plain', buffer: Buffer.from(read(file)) }); await P.waitForSelector(`[data-missing=${option}]`, { state: 'detached' }); };
  await extra('cert', 'client.crt'); await extra('key', 'client.key');
  await P.fill('input[name=vpn-name]', 'Office'); await shot('add'); await P.click('button[name=vpn-save]'); await unlock();
  await P.waitForSelector('[data-profile="Office"]');
  { const x = (await book()).profiles[0], all = JSON.stringify(await book());
    check('the profile is kept without its private parts', !!x.vault && !all.includes('PRIVATE KEY') && !all.includes('abababab') && x.parts.includes('key') && /in the Vault/.test(x.text)); }
  check('the Vault is shut again', await P.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));
  await shot('list');

  // What the server's line refuses.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const reset = Buffer.concat([Buffer.from([0x38]), Buffer.alloc(13, 7)]), framed = (x) => Buffer.concat([Buffer.from([x.length >> 8, x.length & 255]), x]);
  const web = createServer((c) => { c.on('error', () => {}); c.on('data', () => c.write('HTTP/1.0 400 no\r\n\r\n')); }); await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const mute = createServer((c) => { c.on('error', () => {}); }); await new Promise((r) => mute.listen(0, '127.0.0.1', r));
  check('nobody without an account', (await line('nonsense', '127.0.0.1', web.address().port)).why === 'unauthorized');
  check('no mail ports', (await line(token, '127.0.0.1', 993)).why === 'port' && (await line(token, '127.0.0.1', 25)).why === 'port');
  check('the first bytes must be the start of a VPN', (await line(token, '127.0.0.1', web.address().port, Buffer.from('GET / HTTP/1.0\r\n\r\n'))).why === 'protocol');
  check('a far end that answers something else is left', (await line(token, '127.0.0.1', web.address().port, framed(reset))).why === 'not-vpn');
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  { const t = Date.now(), r = await line(token, '127.0.0.1', mute.address().port, framed(reset)); check('a far end that says nothing is left after ten seconds', r.why === 'not-vpn' && Date.now() - t > 8000 && Date.now() - t < 15_000); }
  web.close(); mute.close();
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });

  if (!real) console.log('NOTE: no OpenVPN server can be started on this machine (needs openvpn, root or sudo, /dev/net/tun): the tunnel itself is not tested.');
  else {
    await server('a', portA, 201, ['tls-crypt tc.key']);
    writeFileSync(join(dir, 'check.sh'), '#!/bin/sh\n[ "$username" = "anna" ] && [ "$password" = "right horse" ] && exit 0\nexit 1\n'); chmodSync(join(dir, 'check.sh'), 0o755);
    await server('b', portB, 202, ['tls-crypt tc.key', 'script-security 3', `auth-user-pass-verify ${join(dir, 'check.sh')} via-env`, 'verify-client-cert none', 'username-as-common-name']);
    const far = await sshd(hostKey()), port = far.address().port;

    // The trial connection.
    await P.click('[data-profile="Office"] button[name=vpn-open]'); await P.click('button[name=vpn-try]'); await unlock();
    await P.waitForSelector('[data-works]', { timeout: 30_000 });
    check('the trial connection says the address and the cipher', /10\.201\.0\.\d+/.test(await P.textContent('[data-works]')) && /AES-256-GCM|CHACHA20/.test(await P.textContent('[data-works]')));
    await shot('works');
    await P.click('button[name=vpn-back]'); await P.click('.vpbox button[aria-label="Close"]');

    // A server of the SSH client inside the VPN.
    await P.click('button[name=tool-ssh]'); await P.waitForSelector('button[name=ssh-new]');
    await P.click('button[name=ssh-new]'); await P.fill('input[name=ssh-host]', `ann@10.201.0.1:${port}`); await P.press('input[name=ssh-host]', 'Tab'); await P.fill('input[name=ssh-name]', 'Inside');
    await P.selectOption('select[name=ssh-via]', { label: 'VPN: Office' }); await shot('ssh-form'); await P.click('button[name=ssh-save]');
    await P.waitForSelector('[data-server="Inside"]'); check('the list says that it goes through a VPN', /through a VPN|Office/.test(await P.textContent('[data-server="Inside"]')));
    const before = seen.from.length;
    await P.click('[data-server="Inside"] button[name=ssh-connect]');
    // The tunnel of the trial may still stand; then the Vault is not asked again.
    await Promise.race([P.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]').then(() => unlock()), P.waitForSelector('button[name=ssh-hostyes]')]).catch(() => {});
    await P.waitForSelector('button[name=ssh-hostyes]', { timeout: 30_000 });
    check('the key of the server is shown, and it is named with the VPN', /SHA256:/.test(await P.textContent('[data-print]')) && /inside the VPN/.test(await P.textContent('.sxask')));
    await shot('ssh-key'); await P.click('button[name=ssh-hostyes]');
    await P.fill('input[name=ssh-answer]', 'right'); if (await P.$('input[name=ssh-keep]')) await P.uncheck('input[name=ssh-keep]'); await P.click('button[name=ssh-ok]');
    await P.waitForSelector(`${T}[data-ssh=open]`, { timeout: 30_000 });
    check('the terminal opens through the VPN', await has(P, 'Welcome behind the VPN'));
    check('the server saw the address that the VPN gave', /^10\.201\.0\.\d+$/.test(seen.from.at(-1)) && seen.from.length > before);
    await P.keyboard.type('hello there'); await P.keyboard.press('Enter');
    check('typing goes there and back', await has(P, 'you said hello there'));
    await shot('ssh-open');
    // A second terminal on the same tunnel: one line to the VPN server, no question of the Vault.
    await P.click('button[name=ssh-more]'); await P.click('[data-server="Inside"] button[name=ssh-connect]');
    await P.fill('input[name=ssh-answer]', 'right'); if (await P.$('input[name=ssh-keep]')) await P.uncheck('input[name=ssh-keep]'); await P.click('button[name=ssh-ok]');
    await P.waitForSelector(`${T}[data-ssh=open]`, { timeout: 30_000 });
    check('a second terminal uses the same tunnel', await has(P, 'Welcome behind the VPN') && seen.clients.size === 2 && !(await P.$('.vaskbox')));
    await P.click('.sxwin button[aria-label="Close"]'); await P.click('button[name=ssh-leave]'); await P.waitForTimeout(500);
    check('closing ends the connections', seen.clients.size === 0);
    // The password of the server in the Vault, as the keys of the VPN are: one press asks once for both.
    if (await P.$('button[name=tool-ssh]') && !(await P.$('button[name=ssh-new]'))) await P.click('button[name=tool-ssh]');
    const put = P.evaluate(async () => {
      const ap = await import('/src/lib/vault/apps.ts'), st = await import('/src/lib/ssh/store.ts'), s = (await st.loadBook()).servers.find((x) => x.name === 'Inside');
      const [id] = await ap.vaultKeep([{ kind: 'password', name: 'SSH Inside', user: s.user, site: st.vaultSite(s), secret: 'right' }], 'To keep the password');
      await st.change((b) => { b.servers.find((x) => x.name === 'Inside').vault = id; }); (await import('/src/lib/vpn/line.ts')).endTunnel(s.via); return !!id;
    });
    await P.waitForSelector('.vaskbox'); await unlock(); check('(the password of the server went into the Vault)', await put);
    await P.evaluate(async () => { (await import('/src/lib/vault/vault.ts')).lock(); window.__asked = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('.vaskbox') || n.querySelector('.vaskbox'))) window.__asked++; }).observe(document.body, { childList: true, subtree: true }); });
    await P.click('[data-server="Inside"] button[name=ssh-connect]'); await P.waitForSelector('.vaskbox'); await unlock();
    await P.waitForSelector(`${T}[data-ssh=open]`, { timeout: 30_000 });
    check('the keys of the VPN and the password of the server: the Vault is asked once', await P.evaluate(() => window.__asked) === 1, String(await P.evaluate(() => window.__asked)));
    await P.click('.sxwin button[aria-label="Close"]'); await P.click('button[name=ssh-leave]'); await P.waitForTimeout(500);
    await P.evaluate(async () => { const st = await import('/src/lib/ssh/store.ts'); await st.change((b) => { delete b.servers.find((x) => x.name === 'Inside').vault; }); });

    // The same address without the VPN is another server: its key is asked about again, never taken over.
    const ssh = () => P.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook());
    { const k = (await ssh()).hosts ?? (await ssh()).known ?? {}; check('the server key is kept under the profile', JSON.stringify(k).includes((await book()).profiles[0].id)); }

    // A VPN server whose certificate comes from another authority than the profile names.
    await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
    await P.click('button[name=tool-ssh]').catch(() => {}); await P.waitForSelector('button[name=ssh-vpn]'); await P.click('button[name=ssh-vpn]'); await P.waitForSelector('button[name=vpn-new]');
    await P.click('button[name=vpn-new]'); await give('stranger.ovpn', profile(portA, '', 'other') + withCert); await P.waitForSelector('input[name=vpn-name]'); await P.fill('input[name=vpn-name]', 'Stranger'); await P.click('button[name=vpn-save]'); await unlock();
    await P.waitForSelector('[data-profile="Stranger"]'); await P.click('[data-profile="Stranger"] button[name=vpn-open]');
    await P.click('button[name=vpn-try]'); await unlock(); await P.waitForSelector('.vpbox [role=alert]', { timeout: 30_000 });
    check('a VPN server from another authority is refused, with no way around', /authority|certificate/i.test(await P.textContent('.vpbox [role=alert]')) && !(await P.$('[data-works]')) && !/anyway/i.test(await P.textContent('.vpbox')));
    await shot('refused');
    await P.click('button[name=vpn-remove]'); await P.click('button[name=vpn-removeyes]'); await unlock(); await P.waitForSelector('[data-profile="Stranger"]', { state: 'detached' });

    // User name and password; a wrong one is said.
    await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
    await P.click('button[name=vpn-new]'); await give('byname.ovpn', profile(portB, 'auth-user-pass\n'));
    await P.waitForSelector('input[name=vpn-user]'); await P.fill('input[name=vpn-user]', 'anna'); await P.fill('input[name=vpn-password]', 'wrong horse'); await P.fill('input[name=vpn-name]', 'By name'); await P.click('button[name=vpn-save]'); await unlock();
    await P.waitForSelector('[data-profile="By name"]'); await P.click('[data-profile="By name"] button[name=vpn-open]');
    await P.click('button[name=vpn-try]'); await unlock(); await P.waitForSelector('.vpbox [role=alert]:not([data-cannot])', { timeout: 30_000 });
    check('a wrong VPN password is said', /user name or the password/.test(await P.textContent('.vpbox [role=alert]')));
    await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
    await P.click('button[name=vpn-login]'); await P.fill('input[name=vpn-user]', 'anna'); await P.fill('input[name=vpn-password]', 'right horse'); await P.click('button[name=vpn-savelogin]'); await unlock();
    await P.waitForSelector('.vpbox [role=status]:has-text("in the Vault")');
    await P.click('button[name=vpn-try]'); await unlock(); await P.waitForSelector('[data-works]', { timeout: 30_000 });
    check('with the right one it connects', /10\.202\.0\.\d+/.test(await P.textContent('[data-works]')));
    await P.click('button[name=vpn-back]');

    // The Monitor checks a server behind the VPN from the device, and never opens the Vault by itself.
    {
      const M = '.modal.monitor', lvl = (name, want) => P.waitForFunction(([n, l]) => [...document.querySelectorAll('.modal.monitor button[name=mon-row]')].some((r) => r.textContent.includes(n) && r.dataset.level === l && !r.dataset.busy), [name, want], { timeout: 40_000 }).then(() => true, () => false);
      const inside = (await P.evaluate(async () => (await import('/src/lib/ssh/store.ts')).loadBook())).servers.find((x) => x.name === 'Inside');
      // Whatever tunnel still stands from the steps before is given its minute to end, so that the first part starts with none.
      await P.click('button[name=vpn-back]'); await P.waitForSelector('button[name=ssh-new]'); await P.click('.sxover button[aria-label="Close"]'); await P.waitForSelector('.sxover', { state: 'detached' });
      await P.waitForTimeout(62_000);
      await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
      await P.click('button[name=tool-monitor]'); await P.waitForSelector(`${M}[data-monitor=empty]`);
      await P.click('button[name=mon-add-ssh]'); await P.selectOption('select[name=mon-ssh]', inside.id);
      check('the form says that such a server is checked from the device', /from this device, not by GateCape/.test(await P.textContent(`${M} [data-viahint]`)));
      const probes = [];
      P.on('request', (r) => { if (/\/probe(\/|$)/.test(new globalThis.URL(r.url()).pathname) && r.method() === 'POST') probes.push(r.url()); });
      const from0 = seen.from.length;
      await P.click('button[name=mon-save]'); await P.waitForSelector(`${M}[data-monitor=list]`);
      await P.waitForTimeout(3000);
      check('by itself nothing is checked: the Vault is not asked, the server not touched, GateCape not asked', !(await P.$('.vaskbox')) && seen.from.length === from0 && probes.length === 0 && await P.getAttribute(`${M} button[name=mon-row]`, 'data-level') === 'none');
      await P.click(`${M} button[name=mon-row]`); await P.waitForSelector(`${M}[data-monitor=one]`);
      check('one such server says how it is checked, and has no switch for the server\'s watch', /through your VPN/.test(await P.textContent(`${M} [data-via]`)) && /through the VPN Office/.test(await P.textContent(`${M} [data-monone]`)) && !(await P.$(`${M} input[name=mon-alert]`)) && !!(await P.$(`${M} input[name=mon-beat]`)));
      await P.click('button[name=mon-check]'); await unlock();
      await P.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'ok', null, { timeout: 40_000 });
      check('a press connects the VPN and the server greets; nothing is sent to it, GateCape is not asked', /Greets as\s*ssh2js/.test(await P.textContent(`${M} .monfacts`)) && seen.from.length === from0 && probes.length === 0, await P.textContent(`${M} .monfacts`).catch(() => ''));
      if (SHOTS) await P.screenshot({ path: `${SHOTS}/vpn-monitor.png` }).catch(() => {});
      check('the Vault is shut again', await P.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));
      // While the tunnel stands, a round that is due goes through it, without a question.
      await P.evaluate(async () => { const m = await import('/src/lib/monitor/store.ts'); await m.change((k) => { for (const id of Object.keys(k.marks)) for (const x of k.marks[id]) x.t -= 400; }); });
      await P.click(`${M} button[aria-label=Close]`); await P.click('button[name=tool-monitor]'); await P.waitForSelector(`${M}[data-monitor=list]`);
      await P.waitForFunction(async () => { const m = await import('/src/lib/monitor/store.ts'); const k = await m.read(); return Object.values(k.marks)[0]?.length === 2; }, null, { timeout: 20_000 }).catch(() => {});
      check('with the VPN connected it is checked by itself, with no question', (await P.evaluate(async () => Object.values((await (await import('/src/lib/monitor/store.ts')).read()).marks)[0]?.length)) === 2 && !(await P.$('.vaskbox')) && await lvl('Inside', 'ok') && probes.length === 0);
      // A port behind the VPN where nothing listens, and an address by name.
      await P.click('button[name=mon-add]'); await P.click('button[name=mon-kind-ssh]'); await P.selectOption('select[name=mon-ssh]', '');
      await P.selectOption('select[name=mon-via]', { label: 'Through the VPN Office' });
      await P.fill('input[name=mon-host]', 'server.internal'); await P.fill('input[name=mon-port]', '22'); await P.fill('input[name=mon-name]', 'Nothing'); await P.click('button[name=mon-save]');
      check('a name is not taken for a server behind a VPN', /IP address/.test(await P.textContent(`${M} .monform .error`)));
      await P.fill('input[name=mon-host]', '10.201.0.1'); await P.fill('input[name=mon-port]', '9'); await P.click('button[name=mon-save]'); await P.waitForSelector(`${M}[data-monitor=list]`);
      await P.click(`${M} button[name=mon-row]:has-text("Nothing")`); await P.click('button[name=mon-check]');
      await Promise.race([P.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]').then(() => unlock()), P.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'bad', null, { timeout: 40_000 })]).catch(() => {});
      await P.waitForFunction(() => document.querySelector('.modal.monitor [data-monone]')?.dataset.level === 'bad', null, { timeout: 40_000 }).catch(() => {});
      check('a port where nothing listens behind the VPN is bad, with words', /does not answer at this address and port/.test(await P.textContent(`${M} [data-monone]`)), await P.textContent(`${M} [data-monone]`));
      // The look inside goes the same way, and stops where it would have to ask.
      await P.click('button[name=mon-back]'); await P.click(`${M} button[name=mon-row]:has-text("Inside")`); await P.waitForSelector('button[name=mon-look]');
      const from1 = seen.from.length;
      await P.click('button[name=mon-look]');
      await Promise.race([P.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]').then(() => unlock()), P.waitForSelector(`${M} [data-lookerr]`, { timeout: 40_000 })]).catch(() => {});
      await P.waitForSelector(`${M} [data-lookerr]`, { timeout: 40_000 });
      check('the look inside reaches the server through the VPN and types nothing', /only with a password or a key from the Vault/.test(await P.textContent(`${M} [data-lookerr]`)) && seen.from.length === from1 + 1 && /^10\.201\.0\.\d+$/.test(seen.from.at(-1)), await P.textContent(`${M} [data-lookerr]`));
      check('what goes to the other devices names the profile', (await P.evaluate(async () => (await (await import('/src/lib/monitor/store.ts')).monitorItems()).filter((i) => i.d).map((i) => i.d.via))).every((v) => typeof v === 'string' && v.length === 36));
      await P.click(`${M} button[aria-label=Close]`);
      await P.click('button[name=tool-ssh]'); await P.waitForSelector('button[name=ssh-new]'); await P.click('button[name=ssh-vpn]'); await P.waitForSelector('button[name=vpn-new]');
    }

    // Removing a profile that a server uses.
    await P.click('[data-profile="Office"] button[name=vpn-open]'); await P.waitForSelector('[data-used]:has-text("Used by")').catch(() => {}); check('a profile says who uses it', /Inside/.test(await P.textContent('[data-used]')));
    await P.click('button[name=vpn-remove]'); await P.click('button[name=vpn-removeyes]'); await unlock(); await P.waitForSelector('[data-profile="Office"]', { state: 'detached' });
    check('its keys leave the Vault with it', /was removed\.$/.test((await P.textContent('.vpbox [role=status]')).trim()) && !/still there/.test(await P.textContent('.vpbox')));
    await P.click('button[name=vpn-back]'); await P.waitForSelector('button[name=ssh-new]');
    await P.click('[data-server="Inside"] button[name=ssh-connect]');
    check('the server then says that its profile is gone, and connects to nothing', /profile/.test(await said(P)) && seen.clients.size === 0);
    far.close();
  }
} catch (e) { console.log('FAIL', e.message); ok = false; }
for (const d of daemons) { d.removeAllListeners('exit'); if (root) d.kill(); else try { execFileSync('sudo', ['-n', 'pkill', '-P', String(d.pid)]); } catch { /* gone */ } }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok ? 0 : 1);
