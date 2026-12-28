// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the Vault. Making it, the face check (a simulated one that gives a key), showing and copying only after
// it, the generator, import, the check for weak passwords, backup, a second device, and what leaves the browser.
// What an attacker could do with the stored data is tested without a browser in apps/web/test/vault.test.ts.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = '/mnt/project-files/capetown/vault';
const b = await chromium.launch(), s = Date.now(), errors = [], sent = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const watch = (p) => { p.setDefaultTimeout(8_000); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => sent.push(`console ${m.text()}`)); p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`)); p.on('websocket', (w) => w.on('framesent', (f) => sent.push(String(f.payload)))); };
const PW = 'lamp otter cobalt ferry', PW2 = 'window ladder sixteen pears', MAIL = `va${s}@x.com`;
async function face(p, prf = true) {
  const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf } });
  let n = 0; cdp.on('WebAuthn.credentialAsserted', () => n++);
  return { asked: () => n, verified: (v) => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: v }), credentials: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials };
}
const code5 = async (p) => { const code = await p.textContent('[data-code]'); await p.fill('input[name=vault-wrote]', code.slice(-5).toLowerCase()); await p.click('button[name=vault-code-done]'); return code; };
/** As a person opens it: with the check alone where the device offers that, otherwise with the master password. `typed`: with the password although the check would do. */
const enter = async (p, pw, typed) => { await p.waitForSelector('button[name=vault-face], input[name=vault-password]'); if (await p.$('button[name=vault-face]')) { if (!typed) { await p.click('button[name=vault-face]'); return; } await p.click('button[name=vault-use-password]'); } await p.fill('input[name=vault-password]', pw); await p.click('button[name=vault-open]'); };
/** `p` asks, `q` confirms, as a person does it: the number is read on one and typed on the other. */
const lend = async (p, q, shots) => {
  await p.click('button[name=vault-ask]'); await q.waitForSelector('[data-lend] button[name=lend-yes]', { timeout: 20_000 }); if (shots) { check('both devices name the Vault, the asking one before it is open', (await q.textContent('[data-lend-vault]')) === 'Zebra keys' && (await p.textContent('[data-vault-name] b')) === 'Zebra keys'); await shot(q, 'lend-ask'); await shot(p, 'lend-wait'); }
  await q.click('button[name=lend-yes]'); const n = await (await p.waitForSelector('[data-number]', { timeout: 20_000 })).textContent(); await q.fill('input[name=lend-number]', n); if (shots) { await shot(q, 'lend-number'); await shot(p, 'lend-shown'); }
  await q.click('button[name=lend-go]'); await p.waitForSelector('[data-confirmed]', { timeout: 20_000 }); return n;
};
const join = async (P, A, phone) => {
  await signIn(P); await P.click('text=Link to my other device'); await A.waitForSelector('.modal.approve', { timeout: 30_000 });
  await A.fill('.modal.approve input', (await P.textContent('.linkcode')).trim());
  await A.click('.modal.approve button:has-text("Approve")'); await P.waitForSelector(phone ? '.tabbar' : '.sidebar', { timeout: 60_000 }); if (await P.$('.welcome')) await P.click('.welcome button:has-text("Continue")');
  await vault(P, phone); await P.waitForSelector('button[name=vault-ask]', { timeout: 60_000 });
};
const signIn = async (p) => { await p.goto(URL); await p.fill('input[type=email]', MAIL); await p.click('.devlogin button:has-text("Sign in")'); };
const vault = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (await p.$('button[name=folder-tools]')) await p.click('button[name=folder-tools]');
  await p.click('button[name=tool-vault]'); await p.waitForSelector('.modal.vault .vlock, .modal.vault .vtop');
};
const shut = (p) => p.click('.modal.vault header button[aria-label=Close]');
const reopen = async (p) => { await shut(p); await p.click('button[name=tool-vault]'); await p.waitForSelector('.vlock'); };
const names = (p) => p.$$eval('.vrow[data-entry]', (l) => l.map((x) => x.dataset.entry).join());
const add = async (p, name, user, secret, site = '') => { await p.click('button[name=vault-add]'); await p.click('button[name=vault-add-password]'); await p.fill('input[name=vault-name]', name); await p.fill('input[name=vault-user]', user); await p.fill('input[name=vault-secret]', secret); await p.fill('input[name=vault-site]', site); await p.click('button[name=vault-save]'); await p.waitForSelector('button[name=vault-show]'); };
const back = (p) => p.click('button[name=vault-back]');
const later = (p, ms) => p.evaluate((ms) => { const now = Date.now; Date.now = () => now() + ms; }, ms);
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
try {
  const A = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true })).newPage(); watch(A);
  A.on('dialog', (d) => d.accept());
  const f = await face(A);
  await signIn(A); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await vault(A); await shot(A, 'start');
  const master = async (p, x) => { await p.fill('input[name=vault-new]', x); await p.fill('input[name=vault-again]', x); await p.click('button[name=vault-set]'); };
  check('a new Vault is offered a name', /^Vault of /.test(await A.inputValue('input[name=vault-name-own]'))); await A.fill('input[name=vault-name-own]', 'Zebra keys');
  await master(A, 'password1234'); check('an easy master password gets a warning, and may be used', /easy to guess/.test(await A.textContent('[data-weak]')) && /anyway/.test(await A.textContent('button[name=vault-set]')));
  await master(A, 'sunflower'); await A.waitForSelector('text=Very many people use this password'); await A.fill('input[name=vault-new]', 'sunflowes'); check('a common one too; the warning goes when the password changes', !(await A.$('[data-weak]')) && !/anyway/.test(await A.textContent('button[name=vault-set]')));
  await master(A, 'kq7'); check('a short one is refused, and nothing was asked of the device', /at least 8/.test(await A.textContent('.vform .error')) && f.asked() === 0);
  await A.click('button[name=vault-idea]'); check('a suggestion', /^([a-z]{4}-){4}[a-z]{4}$/.test(await A.textContent('.videa b')));
  check('fields with secrets are kept from spell check and from the browser', await A.$eval('input[name=vault-new]', (e) => e.getAttribute('spellcheck') === 'false' && e.getAttribute('autocorrect') === 'off' && e.type === 'password'));
  await master(A, PW); await A.waitForSelector('[data-code]');
  const code = await A.textContent('[data-code]');
  check('the recovery code has to be confirmed', /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/.test(code) && await A.isDisabled('button[name=vault-code-done]'));
  await shot(A, 'code'); await A.fill('input[name=vault-wrote]', 'zzzzz'); check('with the last signs of it', await A.isDisabled('button[name=vault-code-done]')); await code5(A); await A.waitForSelector('.vtop');
  const own = (await f.credentials())[0];
  check('the passkey has a user id of its own', Buffer.from(own.userHandle, 'base64').length === 32 && !/^[0-9a-f]{8}-/.test(Buffer.from(own.userHandle, 'base64').toString()));

  await add(A, 'Mail', 'anna.example', 'zebra-7-Quagga-forest', 'mail.example');
  check('a new entry does not show its password', (await A.textContent('[data-secret]')) === '••••••••••••');
  await A.click('button[name=vault-show]'); check('shown on request', await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent === 'zebra-7-Quagga-forest', null, { timeout: 5000 }).then(() => true, () => false));
  await back(A);
  await A.click('button[name=vault-add]'); await A.click('button[name=vault-add-password]'); await A.fill('input[name=vault-name]', 'Shop'); await A.click('button[name=vault-make]');
  const one = await A.textContent('[data-made]'); await A.click('button[name=vault-remake]'); const two = await A.textContent('[data-made]');
  check('the generator', one.length === 20 && two.length === 20 && one !== two); await shot(A, 'generator');
  await A.fill('input[name=vault-user]', 'anna'); await A.click('button[name=vault-save]'); await A.waitForSelector('button[name=vault-show]'); await back(A);
  await A.click('button[name=vault-add]'); await A.click('button[name=vault-add-ssh]'); await A.fill('input[name=vault-name]', 'Web server'); await A.fill('input[name=vault-user]', 'root');
  await A.fill('textarea[name=vault-secret]', '-----BEGIN OPENSSH PRIVATE KEY-----\nzebraprivate\n-----END OPENSSH PRIVATE KEY-----'); await A.fill('textarea[name=vault-public]', 'ssh-ed25519 AAAAexample anna'); await A.click('button[name=vault-save]'); await A.waitForSelector('button[name=vault-show]'); await back(A);
  await A.click('button[name=vault-add]'); await A.click('button[name=vault-add-note]'); await A.fill('input[name=vault-name]', 'Door code'); await A.fill('textarea[name=vault-note]', 'zebranote 4711'); await A.click('button[name=vault-save]'); await A.waitForSelector('button[name=vault-show]'); await back(A);
  check('the list', (await names(A)) === 'Door code,Mail,Shop,Web server');
  await A.fill('input[name=vault-search]', 'anna mail'); check('search', (await names(A)) === 'Mail'); await A.fill('input[name=vault-search]', 'zebra'); check('search does not look into secrets', (await names(A)) === ''); await A.fill('input[name=vault-search]', '');

  // The check comes again after a minute.
  let n = f.asked(); await A.click('.vrow[data-entry=Mail] button[name=vault-copy]'); await A.waitForSelector('.vsay');
  check('copied, within a minute with no new check', (await A.evaluate(() => navigator.clipboard.readText())) === 'zebra-7-Quagga-forest' && f.asked() === n);
  await later(A, 61_000);
  await A.click('.vrow[data-entry=Mail] button[name=vault-item]'); await A.click('button[name=vault-show]'); await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('Quagga'));
  check('after a minute the check comes first', f.asked() === n + 1);
  await A.keyboard.press('Escape'); await A.waitForSelector('.modal.vault', { state: 'detached' }); await A.click('button[name=tool-vault]');
  await A.waitForSelector('button[name=vault-face]');
  check('closing locks, nothing starts by itself, and the lock offers the check alone', !(await A.$('input[name=vault-password]')) && true); check('closing locks, and nothing starts by itself', !(await A.$('.vrow')) && f.asked() === n + 1); await shot(A, 'locked');
  await enter(A, 'nonsense nonsense', true); await A.waitForSelector('.vlock .error'); check('a wrong master password, with the right check', !(await A.$('.vrow')) && f.asked() === n + 2);
  await enter(A, PW); await A.waitForSelector('.vrow'); check('both together open it, and the check was not asked twice', (await names(A)).includes('Mail') && f.asked() === n + 2);
  await later(A, 6 * 60_000); await A.waitForSelector('.vlock', { timeout: 12_000 }); check('it locks by itself after five minutes', !(await A.$('.vrow')));
  await enter(A, PW); await A.waitForSelector('.vrow'); check('and the check alone opens it again, with no password', f.asked() === n + 3);

  // Import, and the check for weak passwords.
  await A.click('button[name=vault-add]'); await A.click('button[name=vault-import]');
  await A.setInputFiles('input[name=vault-csv-file]', { name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from('name,url,username,password,note\nForum,https://forum.example/,anna,summer2024,\nBlog,javascript:alert(1),anna,summer2024,\nNews,https://news.example,anna,kT9#vv2-Lq8xWz_m,\n') });
  await A.click('button[name=vault-csv-go]'); await A.waitForSelector('[data-imported]'); check('import', /^3 entries/.test(await A.textContent('[data-imported]')) && /delete the CSV/.test(await A.textContent('[data-imported]')));
  await back(A); await A.click('.vrow[data-entry=Blog] button[name=vault-item]'); check('only a web address is a link', !(await A.$('.ventry a')) && /javascript:/.test(await A.textContent('.ventry'))); await back(A);
  await A.click('button[name=vault-check]'); await A.click('button[name=vault-check-go]'); await A.waitForSelector('[data-check]');
  check('weak and repeated passwords are found', /Easy to guess \(2\)/.test(await A.textContent('[data-check]')) && /same password in 2 places/.test(await A.textContent('[data-check]'))); await shot(A, 'check'); await back(A); await shot(A, 'list');

  // Delete and bring back; a backup file.
  await A.click('.vrow[data-entry=Shop] button[name=vault-item]'); await A.click('button[name=vault-delete]'); await A.click('button[name=vault-delete-sure]'); await A.waitForSelector('.vtop'); check('deleted', !(await names(A)).includes('Shop'));
  await A.click('button[name=vault-settings]'); await A.click('button[name=vault-deleted]'); await A.click('.vrow[data-deleted=Shop] button[name=vault-bring]'); await A.waitForSelector('text=Nothing here.'); await back(A); await shot(A, 'settings');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=vault-backup]')]); const file = readFileSync(await dl.path());
  check('the backup file holds nothing readable', /^GateCape-Vault-.*\.json$/.test(dl.suggestedFilename()) && !/Mail|zebra|anna|forum|box|cred/i.test(file.toString().replace(/"(?:a|b|ct|pw|ring|box|salt)":"[^"]*"/g, '')));
  await back(A); check('and it is back', (await names(A)).includes('Shop'));

  // A text file from the device.
  await A.click('button[name=vault-add]'); await A.click('button[name=vault-add-file]');
  await A.setInputFiles('input[name=vault-file]', { name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe]) }); await A.waitForSelector('.vform .error'); check('what is not text is refused', /not a text file/.test(await A.textContent('.vform .error')));
  await A.setInputFiles('input[name=vault-file]', { name: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(200_001, 'a') }); await A.waitForFunction(() => /up to 200 KB/.test(document.querySelector('.vform .error')?.textContent ?? '')); check('and one that is too large', true);
  const FILE = 'DB_URL=postgres://zebrafile@db\nTOKEN=zebrafile-99\n';
  await A.setInputFiles('input[name=vault-file]', { name: 'prod.env', mimeType: 'application/octet-stream', buffer: Buffer.from(FILE) });
  await A.waitForFunction(() => document.querySelector('input[name=vault-name]')?.value === 'prod.env'); await shot(A, 'file-add'); await A.click('button[name=vault-save]'); await A.waitForSelector('button[name=vault-download]');
  check('a text file is kept under its name, hidden', (await A.textContent('[data-secret]')) === '••••••••••••' && /\d+ bytes/.test(await A.textContent('.ventry')));
  await A.click('button[name=vault-show]'); await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('TOKEN=')); await shot(A, 'file');
  // Search inside it.
  const found = (p, t) => p.waitForFunction((t) => document.querySelector('[data-found]')?.textContent === t, t, { timeout: 5000 }).then(() => true, () => false);
  await A.fill('input[name=vault-find]', 'ZEBRAFILE'); check('a search marks every match, letter case aside', (await found(A, '1 of 2')) && (await A.$$eval('[data-secret] mark', (l) => l.map((m) => m.textContent).join())) === 'zebrafile,zebrafile' && (await A.textContent('[data-secret]')) === FILE);
  await A.press('input[name=vault-find]', 'Enter'); check('Enter goes to the next one', await found(A, '2 of 2')); await A.click('button[name=vault-find-next]'); check('after the last comes the first', await found(A, '1 of 2'));
  await A.click('button[name=vault-find-back]'); check('and back', await found(A, '2 of 2')); await A.fill('input[name=vault-find]', '.*'); check('signs are looked for as they are', await found(A, 'Not found'));
  await A.click('button[name=vault-show]'); check('hidden, the search is gone too', !(await A.$('input[name=vault-find]'))); await A.click('button[name=vault-show]'); check('and is empty the next time', (await A.inputValue('input[name=vault-find]')) === '');
  // Reading keeps it open: three minutes with no use hide it, and the way back from another app does not.
  const shown = () => A.evaluate(() => !!document.querySelector('[data-secret]')?.textContent.includes('TOKEN=')), sight = (h) => A.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await A.hover('[data-secret]');
  for (let i = 0; i < 3; i++) { await later(A, 150_000); await A.mouse.wheel(0, 20); await A.waitForTimeout(2300); } check('a file that is being scrolled stays for longer than the lock and the three minutes', await shown());
  await sight(true); check('in another app it is covered', (await A.$eval('[data-secret]', (e) => getComputedStyle(e).visibility)) === 'hidden'); await later(A, 60_000); await sight(false); check('and back after a minute it is there', (await shown()) && (await A.$eval('[data-secret]', (e) => getComputedStyle(e).visibility)) === 'visible');
  await sight(true); await later(A, 181_000); await sight(false); await A.waitForTimeout(200); check('back after more than three minutes it is hidden', !(await shown()));
  await A.click('button[name=vault-show]'); await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('TOKEN=')); await later(A, 181_000); await A.waitForTimeout(2500); check('three minutes with no use hide it', !(await shown()));
  // After a sleep a scroll comes before any timer: it revives nothing. And a shorter lock of the Vault wins.
  const show = async () => { await A.click('button[name=vault-show]'); await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('TOKEN=')); };
  /** The clock jumps and something happens in the same moment, before a timer can run; then the page gets a moment to draw. */
  const jump = (ms, what) => A.evaluate(async ({ ms, what }) => { const now = Date.now; Date.now = () => now() + ms; if (what === 'wheel') window.dispatchEvent(new WheelEvent('wheel')); else document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 100)); return !!document.querySelector('[data-secret]')?.textContent.includes('TOKEN='); }, { ms, what });
  await show(); check('a scroll right after a long sleep does not bring it back', !(await jump(200_000, 'wheel')));
  await back(A); await A.click('button[name=vault-settings]'); await A.selectOption('select[name=vault-idle]', '1'); await A.waitForTimeout(300); await back(A); await A.click('.vrow[data-entry="prod.env"] button[name=vault-item]'); await show();
  check('with a lock of one minute, two minutes away close it at once', !(await jump(120_000, 'sight'))); await A.waitForSelector('.vlock'); await enter(A, PW); await A.waitForSelector('button[name=vault-download]');
  await back(A); await A.click('button[name=vault-settings]'); await A.selectOption('select[name=vault-idle]', '5'); await A.waitForTimeout(300); await back(A); await A.click('.vrow[data-entry="prod.env"] button[name=vault-item]'); await A.waitForSelector('button[name=vault-show]');
  // Locked while something is typed: it is there again.
  await A.click('button[name=vault-edit]'); await A.fill('textarea[name=vault-secret]', FILE + 'HALF=zebrafile'); await later(A, 6 * 60_000); await A.waitForSelector('.vlock', { timeout: 12_000 }); check('locked while typing: nothing of it is on the page', !(await A.content()).includes('HALF='));
  await enter(A, PW); await A.waitForSelector('textarea[name=vault-secret]'); check('what was typed is there again', (await A.inputValue('textarea[name=vault-secret]')) === FILE + 'HALF=zebrafile' && /not saved yet/.test(await A.textContent('.vsay')));
  await back(A); await A.waitForSelector('button[name=vault-show]'); await later(A, 6 * 60_000); await A.waitForSelector('.vlock', { timeout: 12_000 }); await enter(A, PW); check('and the way back leads to the entry', !!(await A.waitForSelector('button[name=vault-download]'))); await A.click('button[name=vault-show]'); await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('TOKEN='));
  const [fd] = await Promise.all([A.waitForEvent('download'), A.click('button[name=vault-download]')]);
  check('and comes back as the same file', fd.suggestedFilename() === 'prod.env' && readFileSync(await fd.path(), 'utf8') === FILE);
  await A.click('button[name=vault-edit]'); await A.fill('textarea[name=vault-secret]', FILE + 'MORE=1\n'); await A.click('button[name=vault-save]'); await A.click('button[name=vault-show]');
  check('it can be changed here', await A.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('MORE=1'), null, { timeout: 5000 }).then(() => true, () => false)); await back(A);
  // The clock of this page is far ahead by now; the other device would take its questions for old ones.
  await A.reload(); await A.waitForSelector('.sidebar'); await vault(A); await enter(A, PW); await A.waitForSelector('.vrow');

  // A second device of the same person, a phone.
  const P = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage(); watch(P); const g = await face(P); P.on('dialog', (d) => d.accept());
  await join(P, A, true);
  check('the Vault comes along, locked, and the password is not even asked for', /come from your other device/.test(await P.textContent('.vlock')) && !(await P.$('.vrow')) && !(await P.$('input[name=vault-password]'))); await shot(P, 'phone-coming');
  // Turned down, and a wrong number.
  await P.click('button[name=vault-ask]'); await A.waitForSelector('[data-lend]', { timeout: 20_000 }); check('the other device asks, by the name of this one', /Another device of yours/.test(await A.textContent('[data-lend]'))); await A.click('button[name=lend-no]'); await P.waitForSelector('text=It was not confirmed'); check('turned down', !(await A.$('[data-lend]')));
  await P.click('button[name=vault-ask]'); await A.click('button[name=lend-yes]', { timeout: 20_000 }); const right = await (await P.waitForSelector('[data-number]', { timeout: 20_000 })).textContent(), asks = f.asked(); await A.fill('input[name=lend-number]', right === '1111' ? '2222' : '1111'); await A.click('button[name=lend-go]'); await P.waitForSelector('text=It was not confirmed');
  check('a wrong number: nothing is sent, and the check is not even asked for', f.asked() === asks && !(await P.$('input[name=vault-password]')));
  await lend(P, A, true); check('confirmed on the other device: now the password', f.asked() === asks + 1 && !(await P.$('.vrow'))); await shot(P, 'phone-password');
  await enter(P, PW); await P.waitForSelector('.vrow', { timeout: 20_000 }); check('the same entries', (await names(P)) === (await names(A))); await shot(P, 'phone-list');
  await reopen(P); const own2 = g.asked(); await enter(P, PW); await P.waitForSelector('.vrow'); check('from now on the phone asks for its own check', g.asked() === own2 + 1);
  check('it fits a phone', await P.$$eval('.modal.vault *', (l) => l.every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1); })));
  await add(P, 'From the phone', 'anna', 'zebra-phone-secret-9'); await shot(P, 'phone-entry');
  // On the computer the Vault is open but its secrets may be closed: the entry comes with the next check at the latest.
  await A.waitForTimeout(1500);
  for (let i = 0; i < 6 && !(await names(A)).includes('From the phone'); i++) { await reopen(A); await A.waitForTimeout(700); await enter(A, PW); await A.waitForSelector('.vrow'); }
  check('a new entry comes to the other device', (await names(A)).includes('From the phone'));

  // A computer whose check gives no key: another device confirms every time, and nothing of it stays.
  const T = await (await b.newContext({ viewport: { width: 1100, height: 760 } })).newPage(); watch(T); await face(T, false); await join(T, A, false);
  await lend(T, P); await enter(T, PW); await T.waitForSelector('.vrow'); check('it opens at once, and says afterwards why this device can not protect it', /The Vault is open.*gives no key for encryption/.test(await T.textContent('.vsay'))); check('a device whose check gives no key opens with the lent one', (await names(T)) === 'Blog,Door code,Forum,From the phone,Mail,News,prod.env,Shop,Web server');
  await reopen(T); check('the next time it asks for the master password alone, and no other device', !!(await T.waitForSelector('input[name=vault-password]')) && !(await T.$('button[name=vault-ask]')) && !(await T.$('button[name=vault-face]')));
  { const asks = f.asked(); await enter(T, 'nonsense nonsense'); await T.waitForSelector('.vlock .error'); await enter(T, PW); await T.waitForSelector('.vrow'); check('which opens it there, the wrong one does not', (await names(T)).includes('Mail') && f.asked() === asks); await reopen(T); }
  await T.click('button[name=vault-lost]'); await T.fill('input[name=vault-code]', code); await T.click('button[name=vault-once]'); await T.waitForSelector('[data-readonly]'); await T.click('.vrow[data-entry=Mail] button[name=vault-item]'); await T.click('button[name=vault-show]'); check('the recovery code opens it there, to read', await T.waitForFunction(() => document.querySelector('[data-secret]')?.textContent.includes('Quagga'), null, { timeout: 5000 }).then(() => true, () => false)); await T.context().close();

  // A new master password.
  await reopen(A); await enter(A, PW); await A.waitForSelector('.vrow'); await A.click('button[name=vault-settings]'); await A.click('button[name=vault-change]'); await A.fill('input[name=vault-now]', PW); await master(A, PW2); await A.waitForSelector('[data-code]');
  const code2 = await code5(A); check('a new recovery code', code2 !== code); await A.waitForSelector('.vrow');
  await P.waitForTimeout(2500); await reopen(P); await P.waitForSelector('text=was changed on your other device'); await enter(P, PW); await P.waitForSelector('text=the password before the change');
  check('the old password does not open it on the other device', !(await P.$('.vrow')) && !!(await P.$('button[name=vault-refuse]'))); await enter(P, PW2); await P.waitForSelector('.vrow'); check('the new one does', (await names(P)) === (await names(A)));
  // Forgotten: the recovery code, with a new secret for both. The computer then has to be confirmed anew.
  await reopen(P); await P.click('button[name=vault-lost]'); await P.fill('input[name=vault-code]', code2.toLowerCase()); await master(P, PW); await P.waitForSelector('[data-code]'); const code3 = await code5(P); await P.waitForSelector('.vrow'); check('the recovery code opens it', (await names(P)).includes('Mail') && code3 !== code2);
  await A.waitForTimeout(2500); await reopen(A); await A.waitForSelector('button[name=vault-ask]'); await lend(A, P); await enter(A, PW); await A.waitForSelector('.vrow', { timeout: 20_000 }); check('the other one is confirmed anew', (await names(A)) === (await names(P)));

  // Another tool reads an entry (lib/vault/apps.ts): it asks, gives it, and leaves the Vault locked.
  await shut(P);
  const read = (what) => P.evaluate(async (what) => { const v = await import('/src/lib/vault/apps.ts'); window.__r = null; (what ? v.vaultSave(what, 'To keep the key of your server') : v.vaultRead(window.__id, 'To connect to your server')).then((x) => { window.__r = typeof x === 'string' ? (window.__id = x) : x.secret; }, (e) => { window.__r = e.constructor.name + (e instanceof v.VaultClosed); }); }, what);
  const got = () => P.waitForFunction(() => window.__r).then((h) => h.jsonValue());
  await read({ kind: 'key', name: 'Tool key', secret: 'zebra-tool' }); await P.waitForSelector('.vaskbox >> text=To keep the key'); await P.click('.vaskbox button[name=vault-face]');
  const id = await got(); await read(); await P.waitForSelector('.vaskbox button[name=vault-face]'); await P.click('.vaskbox button[name=vault-face]');
  check('another tool saves and reads, asked for each time', /^[0-9a-f-]{36}$/.test(id) && (await got()) === 'zebra-tool');
  await read(); await P.click('.vaskbox button[aria-label=Close]'); check('closed without an answer: the tool is told', /true$/.test(await got()));

  // A Vault of the first kind, which the password alone opened: another person.
  const O = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, acceptDownloads: true })).newPage(); watch(O); await face(O); await O.goto(URL); await O.fill('input[type=email]', `vo${s}@x.com`); await O.click('.devlogin button:has-text("Sign in")'); await O.click('.welcome button:has-text("Continue")'); await O.waitForSelector('.sidebar');
  await O.evaluate(async (pw) => { const C = await import('/src/lib/vault/crypto.ts'), S = await import('/src/lib/vault/store.ts'), m = await C.makeHead(pw, null), id = '11111111-0000-4000-8000-000000000001'; await S.writeState({ head: m.head, recs: { [id]: await C.sealRec(m.head.id, m.full.keys, id, 5, C.newEdit(), { kind: 'password', name: 'Old one', user: '', site: '' }, { secret: 'zebra-old', note: '' }) } }); }, PW);
  await vault(O); await enter(O, PW); await O.waitForSelector('button[name=vault-move]'); await shot(O, 'move'); await O.click('button[name=vault-move]'); await O.waitForSelector('[data-code]'); await O.click('button[name=vault-code-stop]'); await O.waitForSelector('input[name=vault-password]');
  await enter(O, PW); await O.click('button[name=vault-move]'); await O.waitForSelector('[data-code]'); await code5(O); await O.waitForSelector('.vrow'); check('an old Vault moves: the entries are there', (await names(O)) === 'Old one');
  await reopen(O); check('and opens with the check alone from now on', !!(await O.waitForSelector('button[name=vault-face]')) && !(await O.$('input[name=vault-password]'))); await enter(O, PW); await O.waitForSelector('.vrow'); await O.context().close();
  // The choice is the person's: an easy password is taken at the second press.
  const W = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); watch(W); const fw = await face(W); await W.goto(URL); await W.fill('input[type=email]', `vw${s}@x.com`); await W.click('.devlogin button:has-text("Sign in")'); await W.click('.welcome button:has-text("Continue")'); await W.waitForSelector('.sidebar');
  await vault(W); await master(W, 'password1234'); await W.waitForSelector('[data-weak]'); check('warned, and nothing made yet', fw.asked() === 0 && !(await W.$('[data-code]'))); await shot(W, 'weak');
  await W.click('button[name=vault-set]'); await W.waitForSelector('[data-code]'); await code5(W); await W.waitForSelector('.vtop'); check('an easy master password is taken when the person says so', true); await W.context().close();


  // The check of the device ends in an error (as Windows Hello did for one person): there is a way on.
  const H = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); watch(H); const fh = await face(H); await fh.verified(false); await H.goto(URL); await H.fill('input[type=email]', `vh${s}@x.com`); await H.click('.devlogin button:has-text("Sign in")'); await H.click('.welcome button:has-text("Continue")'); await H.waitForSelector('.sidebar');
  await vault(H); await master(H, PW); await H.click('button[name=vault-no-face]', { timeout: 20_000 }); await H.waitForSelector('[data-cannot]'); check('a check that fails: the master password alone is offered for this device', /master password alone/.test(await H.textContent('[data-cannot]')) && !!(await H.$('input[name=vault-new]')));
  { const made = fh.asked(); await master(H, PW); await code5(H); await H.waitForSelector('.vtop'); await add(H, 'Desk', 'me', 'zebra-desk-1'); await reopen(H); check('and the Vault is made there, with no check', !(await H.$('button[name=vault-ask]')) && !(await H.$('button[name=vault-face]'))); await enter(H, PW); await H.waitForSelector('.vrow'); check('and opens there with the master password alone', (await names(H)) === 'Desk' && fh.asked() === made); }
  await H.click('button[name=vault-settings]'); await H.click('button[name=vault-face-again]'); check('and can try the check again, from the settings', !!(await H.waitForSelector('.vlock input[name=vault-password]')) && !!(await H.waitForFunction(() => /Open with/.test(document.querySelector('button[name=vault-open]')?.textContent ?? '')).catch(() => null))); await H.context().close();

  // The simulated check stays shut after a refusal, so this comes last.
  await A.click('.vrow[data-entry=Mail] button[name=vault-item]'); await later(A, 61_000); await f.verified(false); await A.click('button[name=vault-show]'); await A.waitForTimeout(1500);
  check('no face, no password', (await A.textContent('[data-secret]')) === '••••••••••••');

  // App Lock covers it, a reload locks it, and nothing readable was stored or sent.
  await A.reload(); await A.waitForSelector('.sidebar'); await vault(A); check('locked after a reload', !(await A.$('.vrow')));
  const kept = await A.evaluate(async () => { const out = [JSON.stringify(localStorage)]; for (const d of await indexedDB.databases()) { const db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); }); for (const st of db.objectStoreNames) { const all = await new Promise((r) => { const q = db.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); }); out.push(JSON.stringify(all, (k, v) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : v))); } db.close(); } return out.join(); });
  const words = ['Quagga', 'zebrafile', 'zebra-desk-1', code3, 'zebraprivate', 'zebranote', 'summer2024', 'zebra-phone', 'Web server', PW, PW2, code, code2];
  check('nothing readable is stored', !words.some((w) => kept.includes(w)));
  check('nothing readable was sent or logged', !words.some((w) => sent.some((x) => x.includes(w) || x.includes(Buffer.from(w).toString('base64').slice(0, -3)))));
  check('no request went to a site in the list', !sent.some((x) => /^https?:\/\/[^/ ]*(\.example)/.test(x)));
} catch (e) { console.log('FAIL', e.message, e.stack.split('\n').find((l) => l.includes('vault.mjs'))); for (const c of b.contexts()) for (const p of c.pages()) console.log('window:', await p.textContent('.modal').catch(() => 'none')); ok = false; }
console.log('errors:', errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
