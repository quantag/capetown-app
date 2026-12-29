// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Productivity: FM with a server over SFTP in a panel. The menu of places by keys and by the panel's title, adding a
// server with its password in the Vault, the question about its key, a wrong password, F5 and F6 between the Disk and the
// server, files and folders dropped, a new folder, renaming, editing in place, a file that somebody else changed, deleting,
// a changed key, GateCape's lock, a line that ends, a folder of this computer, and a phone. The server is played here
// (the package ssh2) over a real folder; with FM_SFTP=/usr/lib/openssh/sftp-server the files are served by OpenSSH's own program.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { Server, utils } = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('ssh2');
const { STATUS_CODE: ST } = utils.sftp;
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.FM_SHOTS ?? '', REAL = process.env.FM_SFTP ?? '';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${more}`}`); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', PASS = 'pass-of-the-server-77', SECRET = 'words-in-the-file-8841', s = Date.now(), W = '.modal.fm';

// ---------- the server ----------
fs.mkdirSync('/tmp/e2e', { recursive: true });
const HOME = fs.realpathSync(fs.mkdtempSync('/tmp/e2e/fmsrv-')), seen = { tries: [], lines: new Set() };
const put = (n, t, mode) => { fs.writeFileSync(`${HOME}/${n}`, t); if (mode) fs.chmodSync(`${HOME}/${n}`, mode); }, on = (n) => (fs.existsSync(`${HOME}/${n}`) ? fs.readFileSync(`${HOME}/${n}`, 'utf8') : null), all = (n = '') => fs.readdirSync(`${HOME}/${n}`).sort().join();
fs.mkdirSync(`${HOME}/site/img`, { recursive: true }); put('site/index.html', '<h1>Hello</h1>\n'); put('site/img/a.txt', 'a'); put('run.sh', 'echo one\n', 0o750); put('notes.txt', 'first line\r\nsecond line\r\n'); fs.symlinkSync(`${HOME}/site`, `${HOME}/current`);
function serve(sftp) {
  const open = new Map(); let n = 0;
  const h = (x) => { const id = Buffer.from(`h${n++}`); open.set(id.toString(), x); return id; }, of = (x) => open.get(x.toString());
  const attrs = (x) => ({ mode: x.mode, uid: x.uid, gid: x.gid, size: x.size, atime: Math.floor(x.atimeMs / 1000), mtime: Math.floor(x.mtimeMs / 1000) });
  const to = (ev, f) => sftp.on(ev, (id, ...a) => { try { f(id, ...a); } catch (e) { sftp.status(id, e.code === 'ENOENT' ? ST.NO_SUCH_FILE : e.code === 'EACCES' ? ST.PERMISSION_DENIED : ST.FAILURE); } });
  const done = (id) => sftp.status(id, ST.OK);
  to('REALPATH', (id, p) => { const r = fs.realpathSync(p === '.' ? HOME : p); sftp.name(id, [{ filename: r, longname: r, attrs: {} }]); });
  to('STAT', (id, p) => sftp.attrs(id, attrs(fs.statSync(p)))); to('LSTAT', (id, p) => sftp.attrs(id, attrs(fs.lstatSync(p))));
  to('OPENDIR', (id, p) => sftp.handle(id, h({ dir: p, names: fs.readdirSync(p) })));
  to('READDIR', (id, hd) => { const x = of(hd), part = x.names.splice(0, 50); part.length ? sftp.name(id, part.map((f) => ({ filename: f, longname: f, attrs: attrs(fs.lstatSync(`${x.dir}/${f}`)) }))) : sftp.status(id, ST.EOF); });
  to('OPEN', (id, p, flags, a) => { const f = (flags & 2 ? (flags & 1 ? fs.constants.O_RDWR : fs.constants.O_WRONLY) : 0) | (flags & 8 ? fs.constants.O_CREAT : 0) | (flags & 16 ? fs.constants.O_TRUNC : 0) | (flags & 32 ? fs.constants.O_EXCL : 0); sftp.handle(id, h({ fd: fs.openSync(p, f, a.mode ?? 0o644) })); });
  to('FSTAT', (id, hd) => sftp.attrs(id, attrs(fs.fstatSync(of(hd).fd))));
  const set = (a, chmod, cut) => { if (a.size !== undefined) cut(a.size); if (a.mode !== undefined) chmod(a.mode & 0o7777); };
  to('FSETSTAT', (id, hd, a) => { const { fd } = of(hd); set(a, (m) => fs.fchmodSync(fd, m), (z) => fs.ftruncateSync(fd, z)); done(id); }); to('SETSTAT', (id, p, a) => { set(a, (m) => fs.chmodSync(p, m), (z) => fs.truncateSync(p, z)); done(id); });
  to('READ', (id, hd, off, len) => { const b = Buffer.alloc(len), got = fs.readSync(of(hd).fd, b, 0, len, off); got ? sftp.data(id, b.subarray(0, got)) : sftp.status(id, ST.EOF); });
  to('WRITE', (id, hd, off, d) => { fs.writeSync(of(hd).fd, d, 0, d.length, off); done(id); });
  to('CLOSE', (id, hd) => { const x = of(hd); open.delete(hd.toString()); if (x.fd !== undefined) fs.closeSync(x.fd); done(id); });
  to('REMOVE', (id, p) => { fs.unlinkSync(p); done(id); }); to('MKDIR', (id, p) => { fs.mkdirSync(p); done(id); }); to('RMDIR', (id, p) => { fs.rmdirSync(p); done(id); });
  // As OpenSSH: a plain rename never goes over another file.
  to('RENAME', (id, a, b) => { if (fs.existsSync(b)) return sftp.status(id, ST.FAILURE); fs.renameSync(a, b); done(id); });
}
const hostKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const sshd = (port = 0) => new Promise((r) => { const srv = new Server({ hostKeys: [hostKey()] }, (c) => {
  seen.lines.add(c); c.on('close', () => seen.lines.delete(c)); c.on('error', () => {});
  c.on('authentication', (x) => { if (x.method === 'none') return x.reject(['password']); seen.tries.push(`${x.username}:${x.password}`); return x.method === 'password' && x.password === PASS ? x.accept() : x.reject(['password']); });
  c.on('ready', () => c.on('session', (accept) => { const ses = accept();
    if (!REAL) return ses.on('sftp', (a) => serve(a()));
    ses.on('subsystem', (a) => { const io = a(), run = spawn(REAL, [], { cwd: HOME }); io.pipe(run.stdin); run.stdout.pipe(io); run.on('exit', () => io.end()); io.on('close', () => run.kill()); });
  }));
}); srv.listen(port, '127.0.0.1', () => r(srv)); });

const b = await chromium.launch();
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
// Waits for what comes, and opens the Vault as often as it asks before that.
const through = async (p, sel) => { for (let i = 0; i < 4; i++) { await p.waitForSelector(`.vaskbox, ${sel}`); if (await p.$(sel)) return; await unlock(p); await gone(p, '.vaskbox'); } await p.waitForSelector(sel); };
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached' });
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
const names = (p, n) => p.$$eval(`[data-panel="${n}"] .fmrow`, (l) => l.map((x) => x.dataset.name).join());
const path = (p, n) => p.getAttribute(`[data-panel="${n}"]`, 'data-path');
const lists = async (p, what, n, want) => { const good = await p.waitForFunction(([k, w]) => !document.querySelector('[data-job]') && [...document.querySelectorAll(`[data-panel="${k}"] .fmrow`)].map((x) => x.dataset.name).join() === w, [n, want], { timeout: 8000 }).then(() => true, () => false); check(what, good, `${await names(p, n)} | ${await p.$$eval('[data-fm-note], [data-job]', (l) => l.map((x) => x.textContent).join())}`); };
const say = async (p, t) => { await p.waitForSelector('input[name=fm-line]'); await p.fill('input[name=fm-line]', t); await p.keyboard.press('Enter'); };
const key = (p, k) => p.keyboard.press(k);
const goTo = async (p, name) => { for (const c of name) await p.keyboard.press(c); await key(p, 'Escape'); };
const idle = (p) => p.waitForFunction(() => !document.querySelector('[data-job], .fmover:not(.fmlock)'));
const note = async (p) => { const t = await (await p.waitForSelector('[data-fm-note]')).textContent(); await p.click('button[name=fm-ok]'); await gone(p, '[data-fm-note]'); return t; };
const onServer = (p, n) => p.waitForSelector(`[data-panel="${n}"][data-path="${HOME}"] .fmrow`);
const limits = () => fetch(`${process.env.API_URL ?? 'http://localhost:8080'}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
const drop = (p, n, files) => p.evaluate(([n, files]) => { const d = new DataTransfer(); for (const [k, t] of files) d.items.add(new File([t], k)); document.querySelector(`[data-panel="${n}"] .fmlist`).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); }, [n, files]);
const signIn = async (p, email) => {
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`)); p.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); await guard(p);
  for (const m of ['/src/lib/vault/vault.ts', '/src/ui/Fm.tsx', '/src/ui/FmServer.tsx', '/src/lib/fm/server.ts']) { await p.evaluate((x) => import(x), m).catch(() => {}); await p.waitForTimeout(700); await p.waitForSelector('.sidebar'); }
  await p.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); const k = await import('/src/lib/disk/disk.ts'), d = await k.makeDisk(); await k.upload(d.open, [], null, new File(['words-in-the-file-8841\n'], 'plan.txt', { type: 'text/plain' })); v.lock(); }, MASTER);
};
let srv = await sshd(); const port = srv.address().port;
async function computer() {
  seen.tries.length = 0;
  await limits();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 860 }, locale: 'en-GB', deviceScaleFactor: SHOTS ? 2 : 1 }), A = await ctx.newPage();
  // The window of the browser for a folder of the computer cannot be played; a folder of the page's own store stands in.
  await A.addInitScript(() => { window.showDirectoryPicker = async () => { if (window.noFolder) throw new DOMException('no', 'AbortError'); return (await navigator.storage.getDirectory()).getDirectoryHandle('my-folder', { create: true }); }; });
  await signIn(A, `fms${s}\x40x.com`);
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-productivity]'); await A.click('button[name=tool-fm]'); await A.waitForSelector(W);
  await A.click('button[name=fm-open]'); await through(A, '[data-fm=open]'); await lists(A, 'the Disk is open in both panels', 0, 'plan.txt');

  // ---------- the menu, and a new server ----------
  await key(A, 'Alt+F2'); await A.waitForSelector('[data-fm-places="1"]'); check('Alt+F2 opens the places of the right panel', (await A.locator('button[name=fm-place]').count()) === 2 && (await A.evaluate(() => document.activeElement.dataset.id)) === 'disk'); await key(A, 'Escape'); await gone(A, '.fmover:not(.fmlock)');
  await key(A, 'Shift+F1'); await A.waitForSelector('[data-fm-places="0"]'); check('Shift+F1 those of the left one', true); await key(A, 'Escape'); await gone(A, '.fmover:not(.fmlock)');
  await key(A, 'Alt+F2'); await A.click('button[name=fm-place-add]'); await A.waitForSelector('.fmserver input[name=ssh-host]');
  check('no key of FM acts behind the form', (await A.focus('input[name=ssh-host]'), await key(A, 'F7'), !(await A.$('input[name=fm-line]')))); await shot(A, 'server-form');
  check('a form that is open holds a new version', !(await A.evaluate(() => window.dispatchEvent(new Event('gatecape-reload', { cancelable: true })))));
  await A.fill('input[name=ssh-host]', '127.0.0.1'); await A.fill('input[name=ssh-user]', 'ann'); await A.fill('input[name=ssh-port]', String(port)); await A.fill('input[name=ssh-name]', 'Web server');
  await A.keyboard.press('Enter'); await through(A, '[data-print]'); check('a new server is connected at once, and its key is shown before any password', seen.tries.length === 0); await shot(A, 'server-key');
  await A.click('button[name=ssh-hostyes]'); await through(A, 'input[name=ssh-answer]'); await A.fill('input[name=ssh-answer]', 'wrong-one'); await key(A, 'Enter'); await A.waitForSelector('.fmserver [role=alert]'); check('a wrong password is asked for again', seen.tries.join() === 'ann:wrong-one', seen.tries.join());
  await A.fill('input[name=ssh-answer]', PASS); await A.check('input[name=ssh-keep]'); await A.focus('input[name=ssh-answer]'); await shot(A, 'server-password'); await key(A, 'Enter'); await through(A, `[data-panel="1"][data-path="${HOME}"] .fmrow`);
  await lists(A, 'the home folder of the server is shown', 1, '..,current,site,notes.txt,run.sh'); await shot(A, 'server');
  await key(A, 'Alt+F2'); await A.waitForSelector('[data-place="Web server"]'); await shot(A, 'places'); await key(A, 'Escape'); await gone(A, '.fmover:not(.fmlock)');

  // ---------- to the server and back ----------
  await key(A, 'Tab'); if ((await A.getAttribute('.fmpanel.on', 'data-panel')) !== '0') await key(A, 'Tab');
  await goTo(A, 'plan'); await key(A, 'F5'); await A.waitForSelector('input[name=fm-line]'); check('F5 names the server as where it goes', /Web server/.test(await A.textContent('.fmover:not(.fmlock)')) && (await A.inputValue('input[name=fm-line]')) === `${HOME}/`, await A.inputValue('input[name=fm-line]')); await key(A, 'Enter');
  await lists(A, 'F5 uploads a file of the Disk', 1, '..,current,site,notes.txt,plan.txt,run.sh'); check('it is on the server', on('plan.txt') === `${SECRET}\n` && all() === 'current,notes.txt,plan.txt,run.sh,site', all());
  await key(A, 'Tab'); await goTo(A, 'site'); await key(A, 'F5'); await key(A, 'Enter'); await lists(A, 'a folder of the server comes to the Disk', 0, 'site,plan.txt');
  await goTo(A, 'notes'); await key(A, 'F6'); await key(A, 'Enter'); await lists(A, 'F6 moves it there', 0, 'site,notes.txt,plan.txt'); check('away from the server', on('notes.txt') === null);
  await key(A, 'Tab'); await goTo(A, 'notes'); await key(A, 'F6'); await key(A, 'Enter'); await lists(A, 'and back', 1, '..,current,site,notes.txt,plan.txt,run.sh'); check('with the same words', on('notes.txt') === 'first line\r\nsecond line\r\n');

  // ---------- work on the server ----------
  await key(A, 'Tab'); await key(A, 'F7'); await say(A, 'upload'); await lists(A, 'F7 makes a folder there', 1, '..,current,site,upload,notes.txt,plan.txt,run.sh');
  await A.waitForFunction(() => document.querySelector('.fmpanel.on .fmrow[data-cur]')?.dataset.name === 'upload'); await key(A, 'Enter'); await A.waitForSelector(`[data-panel="1"][data-path="${HOME}/upload"]`);
  await drop(A, 1, [['one.txt', '1'], ['\u0434\u0432\u0430.txt', '2']]); await lists(A, 'files dropped into the panel are uploaded', 1, '..,one.txt,\u0434\u0432\u0430.txt'); check('under their names', on('upload/\u0434\u0432\u0430.txt') === '2', all('upload'));
  await drop(A, 1, [['one.txt', 'new one']]); await A.click('button[name=fm-replace]'); await idle(A); check('one of the same name is asked about and replaced', on('upload/one.txt') === 'new one', on('upload/one.txt'));
  await goTo(A, 'one'); await key(A, 'F6'); await say(A, 'first.txt'); await lists(A, 'F6 with a name renames', 1, '..,first.txt,\u0434\u0432\u0430.txt'); check('on the server', all('upload') === 'first.txt,\u0434\u0432\u0430.txt', all('upload'));
  await key(A, 'Backspace'); await onServer(A, 1); await goTo(A, 'run'); await key(A, 'F4'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('# mine\n'); await shot(A, 'server-edit'); await key(A, 'Control+s'); await A.waitForSelector('[data-fm-edit=saved]');
  check('F4 edits a file in its place and keeps its rights', on('run.sh') === '# mine\necho one\n' && (fs.statSync(`${HOME}/run.sh`).mode & 0o777) === 0o750, on('run.sh'));
  put('run.sh', 'somebody else\n'); await A.click('textarea[name=fm-area]'); await A.keyboard.type('x'); await key(A, 'Control+s'); await A.waitForSelector('.fmbox.red'); check('a file that changed there meanwhile is not written over without a question', on('run.sh') === 'somebody else\n'); await key(A, 'Escape'); await key(A, 'Escape'); await A.waitForTimeout(200);
  if (await A.$('[data-fm-edit]')) { await A.click('button[name=fm-closedrop]').catch(() => {}); } await gone(A, '[data-fm-edit]');
  await key(A, 'Shift+F4'); await say(A, 'new.conf'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('a = 1'); await key(A, 'Control+s'); await A.waitForSelector('[data-fm-edit=saved]'); await key(A, 'Escape'); await gone(A, '[data-fm-edit]'); check('a new text is written there', on('new.conf') === 'a = 1');
  // The entry of the server is changed, as from another device, while a new text is being written.
  const user = (u) => A.evaluate(async (u) => (await import('/src/lib/ssh/store.ts')).change((b) => { b.servers[0].user = u; }), u);
  await A.waitForSelector('[data-panel="1"] [data-name="new.conf"]'); await idle(A); await key(A, 'Shift+F4'); await say(A, 'secret.conf'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('b = 2'); await user('bob'); const asked = seen.tries.length; await key(A, 'Control+s');
  check('a new text goes only to the server it was begun on', await A.waitForFunction(() => /was begun on .* Nothing was written/.test(document.querySelector('.modal.fm').textContent)).then(() => true, () => false) && on('secret.conf') === null && seen.tries.length === asked);
  await user('ann'); if (await A.$('button[name=fm-ok]')) await A.click('button[name=fm-ok]'); await A.click('textarea[name=fm-area]'); await key(A, 'Control+s'); await A.waitForSelector('[data-fm-edit=saved]'); check('and there once the entry leads there again', on('secret.conf') === 'b = 2'); await key(A, 'Escape'); await gone(A, '[data-fm-edit]');
  await A.waitForSelector('[data-panel="1"] [data-name="secret.conf"]'); await idle(A); await goTo(A, 'site'); await key(A, 'F8'); await A.waitForSelector('button[name=fm-deleteyes]'); check('deleting names the server and says what is inside', /2 files in 2 folders/.test(await A.textContent('.fmbox.red')) && /Web server/.test(await A.textContent('.fmbox.red')), await A.textContent('.fmbox.red')); await shot(A, 'server-delete');
  await key(A, 'Enter'); await idle(A); check('F8 deletes the folder with everything in it', !fs.existsSync(`${HOME}/site`) && fs.lstatSync(`${HOME}/current`).isSymbolicLink(), all());
  await key(A, 'Home'); await key(A, 'Enter'); await A.waitForSelector(`[data-panel="1"]:not([data-path="${HOME}"])`); check('one can go above the home folder', (await path(A, 1)) === '/tmp/e2e');

  // ---------- a folder of this computer ----------
  await A.evaluate(() => { window.noFolder = true; }); await key(A, 'Alt+F1'); await A.click('button[name=fm-place][data-id=here]'); await gone(A, '.fmover:not(.fmlock)'); await A.waitForTimeout(200); check('no folder chosen: the panel stays as it was', (await names(A, 0)).includes('plan.txt') && !(await A.$('[data-fm-note]')));
  await A.evaluate(() => { window.noFolder = false; }); await key(A, 'Alt+F1'); await A.click('button[name=fm-place][data-id=here]'); await A.waitForSelector('[data-panel="0"] .fmnone'); check('a folder of this computer opens in a panel', (await names(A, 0)) === '');
  await key(A, 'Alt+F2'); await key(A, '1'); await A.waitForTimeout(300); await A.keyboard.press('Escape'); if ((await A.getAttribute('.fmpanel.on', 'data-panel')) !== '1') await key(A, 'Tab');
  await goTo(A, HOME.split('/').pop().toLowerCase()); await key(A, 'Enter'); await onServer(A, 1); await goTo(A, 'plan'); await key(A, 'F5'); await key(A, 'Enter'); await lists(A, 'F5 saves a file of the server there', 0, 'plan.txt');
  await key(A, 'Tab'); await goTo(A, 'plan'); await key(A, 'F6'); await say(A, 'local.txt'); await lists(A, 'it is renamed there', 0, 'local.txt'); await key(A, 'F4'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('Here: '); await key(A, 'Control+s'); await A.waitForSelector('[data-fm-edit=saved]'); await key(A, 'Escape'); await gone(A, '[data-fm-edit]');
  await idle(A); await goTo(A, 'local'); await key(A, 'F6'); await key(A, 'Enter'); await A.waitForSelector('[data-panel="1"] [data-name="local.txt"]'); await idle(A); check('edited and moved to the server', on('local.txt') === `Here: ${SECRET}\n`, on('local.txt'));

  // ---------- lines ----------
  await A.evaluate(async () => (await import('/src/lib/applock.ts')).enableLock('2468', 60)); await A.evaluate(async () => (await import('/src/lib/applock.ts')).lockNow()); await A.waitForSelector('[data-fm=closed]', { state: 'attached' });
  await A.waitForTimeout(500); check('the lock empties the panels and closes the line', (await names(A, 0)) + (await names(A, 1)) === '' && seen.lines.size === 0, String(seen.lines.size));
  await A.evaluate(async () => { const l = await import('/src/lib/applock.ts'); await l.unlock('2468'); await l.disableLock(); }); await gone(A, '.lockscreen'); await limits();
  const before = seen.tries.length; await A.click('[data-panel="1"] button[name=fm-open]'); await through(A, `[data-panel="1"][data-path="${HOME}"] .fmrow, .fmserver input[name=ssh-answer]`);
  if (await A.$('input[name=ssh-answer]')) { await A.fill('input[name=ssh-answer]', PASS); await key(A, 'Enter'); await onServer(A, 1); }
  check('the password that worked was kept, and is used now', seen.tries.slice(before).join() === `ann:${PASS}`, seen.tries.slice(before).join());
  for (const c of seen.lines) c.end(); await A.waitForSelector('[data-panel="1"] button[name=fm-open]'); check('a line that ends empties its panel', (await names(A, 1)) === ''); await shot(A, 'server-ended'); if (await A.$('[data-fm-note]')) await note(A);
  await new Promise((r) => { srv.close(r); }); srv = await sshd(port); await limits(); const tries = seen.tries.length; await A.click('[data-panel="1"] button[name=fm-open]'); await through(A, '[data-print]');
  check('a changed key of the server is said before any password', /has changed/.test(await A.textContent('.fmserver')) && seen.tries.length === tries); await A.click('button[name=ssh-hostno]'); await gone(A, '.fmserver [data-print]'); await A.waitForSelector('[data-panel="1"] button[name=fm-open]:enabled');
  check('and No sends nothing', seen.tries.length === tries); if (await A.$('[data-fm-note]')) await note(A);
  // The entry is one of the SSH client's, and goes with Delete.
  await key(A, 'Alt+F2'); await A.focus('[data-place="Web server"]'); await key(A, 'F4'); await A.waitForSelector('.fmserver input[name=ssh-host]'); check('F4 in the menu changes a server', (await A.inputValue('input[name=ssh-host]')) === '127.0.0.1'); await key(A, 'Escape'); await gone(A, 'input[name=ssh-host]'); check('Escape leaves only the form', !!(await A.$(W)));
  await key(A, 'F10'); await gone(A, W);
  check('no password, name or content went out in the clear', !ours.some((x) => x.includes(PASS) || x.includes(SECRET) || x.includes('new.conf')));
}
async function phone() {
  const pc = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, locale: 'en-GB', serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 }), P = await pc.newPage();
  await P.addInitScript(() => { window.showDirectoryPicker = undefined; }); await signIn(P, `fmsp${s}\x40x.com`); fs.writeFileSync('/tmp/e2e/fm-up.txt', 'from the phone');
  await P.tap('.tabbar button:has-text("Apps")'); await P.tap('button[name=folder-productivity]'); await P.tap('button[name=tool-fm]'); await P.waitForSelector(W);
  await P.tap('button[name=fm-other]'); await P.waitForSelector('[data-fm-places]'); check('a phone offers no folder of the computer', !(await P.$('[data-id=here]'))); await P.tap('button[name=fm-place-add]');
  await P.fill('input[name=ssh-host]', `ann\x40127.0.0.1:${port}`); await P.fill('.fmserver input[type=password]', PASS); await shot(P, 'phone-server-form'); await P.tap('button[name=ssh-save]'); await through(P, 'button[name=ssh-hostyes]'); await P.tap('button[name=ssh-hostyes]'); await through(P, `[data-panel="0"][data-path="${HOME}"] .fmrow`);
  check('a server by touch, with address, user and port in one line', true); await shot(P, 'phone-server');
  await P.setInputFiles('input[name=fm-files]', '/tmp/e2e/fm-up.txt'); await P.waitForSelector('[data-panel="0"] [data-name="fm-up.txt"]'); await idle(P); check('a file is uploaded', on('fm-up.txt') === 'from the phone');
  await P.tap('button[name=fm-f8]'); await P.tap('button[name=fm-deleteyes]'); await gone(P, '[data-panel="0"] [data-name="fm-up.txt"]'); check('and deleted', on('fm-up.txt') === null);
  await idle(P); await P.tap('[data-panel="0"] button[title^="Places"]'); await P.waitForSelector('[data-fm-places="0"]'); await shot(P, 'phone-places'); check('the panel\'s title opens the menu', await P.$$eval('.fmplaces button', (l) => l.every((x) => x.getBoundingClientRect().height >= 38)));
  await pc.close();
}
try { await phone(); await computer(); } catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 6).join('\n')); console.log(e.stack.split('\n').filter((x) => x.includes('fm-server.mjs')).join('\n')); ok = false; for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e/fm-server-fail-${b.contexts().indexOf(c)}.png` }).catch(() => {}); }
await b.close(); srv.close();
fs.rmSync(HOME, { recursive: true, force: true });
console.log('errors:', errors);
process.exit(ok && !errors.length ? 0 : 1);
