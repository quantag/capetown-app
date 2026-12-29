// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Git with a server of one's own: its certificate has run out, is for another name and signed by nobody, and it lets
// people in by a user name and a password. The certificate is shown before anything is sent, a no sends nothing, a yes
// counts for that one certificate at that one server, another one ends the connection until the first is forgotten.
// Then the X of the tools: on every page, and with a question where something would be lost.
import { createHash, X509Certificate } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { certificates } from './fixtures/mail-servers.mjs';
import { git, httpsGit, repository } from './fixtures/git-servers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.GIT_SHOTS;
const errors = [], ours = [], s = Date.now();
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', PASSWORD = 'p\u00e4ss w\u00f6rd 1!';

const root = mkdtempSync(join(tmpdir(), 'gitroot-')), cert = certificates();
const house = repository(root, 'house.git', { 'README.md': 'The house\n' });
const site = await httpsGit(root, cert.own, { user: 'HOUSE\\amy', token: PASSWORD, closed: true }), fine = await httpsGit(root, cert.good, { user: 'x', token: 'y' });
const BASE = `127.0.0.1:${site.port}`, print = (c) => createHash('sha256').update(new X509Certificate(c.cert).raw).digest('hex').toUpperCase().match(/../g).join(':');

const b = await chromium.launch();
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const tools = async (p) => { if (await p.isVisible('button[name=folderback]')) await p.click('button[name=folderback]'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-development]'); };
const start = async (p) => { if (!(await p.isVisible('button[name=tool-git]'))) await tools(p); await p.click('button[name=tool-git]'); await unlock(p); await p.waitForSelector('button[name=git-clone]'); };
const idle = (p) => p.waitForFunction(() => document.querySelector('.gtwin') && !document.querySelector('.gtwin [data-step]'), null, { timeout: 60_000 });
const say = (p) => p.$eval('.gtwin', (w) => (w.querySelector('[data-error] span') ?? w.querySelector('[data-note] span'))?.textContent ?? '');
const press = async (p, name) => { await p.click(`button[name=${name}]`); };
const asksOrIdle = async (p) => { for (let i = 0; i < 600; i++) { if (await p.$('.vaskbox')) { await unlock(p); await p.waitForSelector('.vaskbox', { state: 'detached' }); } if (await p.evaluate(() => !!document.querySelector('.gtwin') && !document.querySelector('.gtwin [data-step]'))) return; await p.waitForTimeout(100); } throw new Error('It did not come to an end.'); };
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, `${n}.png`) }); } };
const bad = (p) => p.textContent('.gtbox .error');
const noDialog = async (p) => !(await p.$('[data-cert]'));

try {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'en-US' }), A = await ctx.newPage();
  await ctx.addInitScript((r) => localStorage.setItem('mail-test-root', r), cert.root);
  A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message));
  A.on('websocket', (w) => w.on('framesent', (f) => ours.push(Buffer.from(f.payload).toString('latin1'))));
  await A.goto(URL_); await A.fill('input[type=email]', `gitcert${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await guard(A);
  await A.evaluate(() => Promise.all([import('/src/lib/vault/vault.ts'), import('/src/ui/Git.tsx')])).catch(() => {}); await A.waitForTimeout(2500); await A.waitForSelector('.sidebar');
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); }, MASTER);
  await A.evaluate(async () => { const v = await import('/src/lib/vault/vault.ts'); await (await import('/src/lib/disk/disk.ts')).makeDisk(); v.lock(); }).catch((e) => console.log(e.message));
  await start(A);

  // ---------- the question ----------
  await press(A, 'git-clone'); await A.fill('input[name=git-address]', `https://${BASE}/house`); await press(A, 'git-go'); await A.waitForSelector('[data-cert]');
  check('everything that is wrong with the certificate is said', (await A.getAttribute('[data-faults]', 'data-faults')) === 'expired,unknown,name' || (await A.getAttribute('[data-faults]', 'data-faults')).split(',').sort().join() === 'expired,name,unknown', await A.getAttribute('[data-faults]', 'data-faults'));
  check('in words, with who it is for and its fingerprint', /ran out on .*another name.*signed it itself/.test(await A.textContent('[data-faults]')) && /OLDBOX/.test(await A.textContent('[data-cert]')) && (await A.textContent('[data-print]')) === print(cert.own), await A.textContent('[data-faults]'));
  check('nothing was sent before the answer', site.asked.length === 0);
  await A.waitForTimeout(300); await shot(A, 'certificate');
  await press(A, 'git-certno'); await A.waitForSelector('.gtbox .error');
  check('a no sends nothing and keeps nothing', site.asked.length === 0 && /Nothing was sent/.test(await bad(A)) && (await A.evaluate(async () => (await (await import('/src/lib/git/store.ts')).loadBook()).certs.length)) === 0, await bad(A));
  await press(A, 'git-go'); await A.waitForSelector('[data-cert]'); await A.evaluate(() => document.querySelector('button[name=git-stop]').click()); await A.waitForSelector('.gtbox .error');
  check('stopping takes the question away too', (await noDialog(A)) && site.asked.length === 0);

  // ---------- accepted, then the user name and password ----------
  await press(A, 'git-go'); await A.waitForSelector('[data-cert]'); await press(A, 'git-certyes'); await A.waitForSelector('button[name=git-toaccounts]');
  check('after a yes the server answers, and wants an account', site.asked.length === 1 && /did not let us in/.test(await bad(A)), await bad(A));
  await press(A, 'git-toaccounts');
  check('the form for it has the server filled in', (await A.inputValue('input[name=git-host]')) === BASE && /Password or token/.test(await A.textContent('.gtbox form')));
  await A.fill('input[name=git-user]', 'HOUSE\\amy'); await A.fill('input[name=git-token]', PASSWORD); await shot(A, 'password');
  await A.click('.gtbox button[aria-label=Close]'); await A.waitForSelector('[data-unsaved]'); await shot(A, 'close-asks');
  check('the X asks before what was typed is lost', /not saved/.test(await A.textContent('[data-unsaved]'))); await press(A, 'tool-closeno');
  await press(A, 'git-keeptoken'); await unlock(A); await A.waitForFunction((a) => document.querySelector('input[name=git-address]')?.value === a, `https://${BASE}/house`);
  await press(A, 'git-go'); await asksOrIdle(A);
  check('it is cloned with a password that has spaces and umlauts, and with no second question', (await A.getAttribute('.gtwin', 'data-gitopen')) === 'house' && (await noDialog(A)) && site.asked.at(-1).headers.authorization === `Basic ${Buffer.from(`HOUSE\\amy:${PASSWORD}`).toString('base64')}`, await say(A));
  house.commit({ 'README.md': 'The house\nwith a roof\n' }, 'A roof'); await press(A, 'git-pull'); await asksOrIdle(A);
  check('and pulled', /1 commit from the server/.test(await say(A)), await say(A));

  // ---------- another certificate ----------
  site.use(cert.alone); let n = site.asked.length; await press(A, 'git-pull'); await asksOrIdle(A);
  check('another certificate ends the connection: no question, nothing sent', /another certificate than the one you accepted/.test(await say(A)) && (await noDialog(A)) && site.asked.length === n, await say(A));
  await press(A, 'git-back'); await press(A, 'git-accounts'); await A.waitForSelector('[data-keptcert]'); await shot(A, 'accounts-certificate');
  check('the accepted one stands under Accounts', (await A.getAttribute('[data-keptcert]', 'data-keptcert')) === BASE);
  await press(A, 'git-forgetcert'); await press(A, 'git-forgetyes'); await A.waitForSelector('[data-keptcert]', { state: 'detached' }); await press(A, 'git-back');
  await A.click('[data-repo=house] button[name=git-open]'); await A.waitForSelector('.gtwin'); await idle(A); await press(A, 'git-pull');
  for (let i = 0; i < 100 && !(await A.$('[data-cert]')); i++) { if (await A.$('.vaskbox')) await unlock(A); await A.waitForTimeout(100); }
  check('once it is forgotten the new one is shown', (await A.textContent('[data-print]')) === print(cert.alone) && site.asked.length === n && (await A.getAttribute('[data-faults]', 'data-faults')) === 'unknown');
  await press(A, 'git-certyes'); await asksOrIdle(A);
  check('and used after a yes', /Everything of the server is here/.test(await say(A)), await say(A));
  site.use(cert.good); await press(A, 'git-pull'); await asksOrIdle(A);
  check('one that is in order needs no question and takes its place', /Everything of the server is here/.test(await say(A)) && (await A.evaluate(async (p) => (await (await import('/src/lib/git/store.ts')).loadBook()).certs[0].print === p, print(cert.good).replaceAll(':', '').toLowerCase())), await say(A));
  site.use(cert.alone); n = site.asked.length; await press(A, 'git-pull'); await asksOrIdle(A);
  check('so the old one does not come back by itself', /another certificate/.test(await say(A)) && site.asked.length === n, await say(A));

  // ---------- only run out ----------
  fine.use(cert.expired); await press(A, 'git-back'); await press(A, 'git-clone'); await A.fill('input[name=git-address]', `https://127.0.0.1:${fine.port}/house`); await A.fill('input[name=git-folder]', 'second'); await press(A, 'git-go'); await A.waitForSelector('[data-cert]');
  check('one that is only over is said to be only that', (await A.getAttribute('[data-faults]', 'data-faults')) === 'expired' && fine.asked.length === 0, await A.getAttribute('[data-faults]', 'data-faults'));

  // ---------- the X ----------
  await press(A, 'git-certno'); await A.waitForSelector('.gtbox .error'); await A.click('.gtbox button[aria-label=Close]');
  await A.waitForSelector('.gtbox', { state: 'detached' }); check('the X closes Git from an inner page in one press', true);
  const last = (p, box) => p.$eval(`${box} > header`, (h) => { const l = [...h.querySelectorAll('button')], x = l.at(-1).getBoundingClientRect(), w = h.getBoundingClientRect(); return l[0].getAttribute('aria-label') === 'Back' && l.at(-1).getAttribute('aria-label') === 'Close' && w.right - x.right < 24; });
  await A.click('button[name=tool-ssh]'); await A.click('button[name=ssh-new]'); check('a page of the SSH client has the arrow at the left and the X at the right', await last(A, '.sxbox'));
  await A.fill('input[name=ssh-host]', 'example.org'); await A.click('.sxbox button[aria-label=Close]'); await press(A, 'tool-closeyes'); await A.waitForSelector('.sxbox', { state: 'detached' }); check('it closes the client after the question', true);
  await A.click('button[name=tool-ssh]'); await A.click('button[name=ssh-vpn]'); await A.waitForSelector('.vpbox'); check('so has VPN inside it', await last(A, '.vpbox'));
  await A.click('button[name=vpn-new]'); await A.click('.vpbox button[aria-label=Close]'); await A.waitForSelector('.vpbox', { state: 'detached' }); check('and closes from there', !(await A.$('.sxbox')));
  await A.click('button[name=folderback]'); await A.click('button[name=folder-productivity]').catch(() => {}); await A.click('button[name=tool-contacts]'); await A.waitForSelector('.ctbox'); await A.click('.ctbox button[name=ct-new]'); await A.waitForSelector('.ctform'); check('and Contacts', await last(A, '.ctbox'));
  await A.click('.ctbox header button[aria-label=Close]'); await A.waitForSelector('.ctbox', { state: 'detached' }); check('an empty form closes with no question', true);
  check('no password went to GateCape readable', !ours.join('\n').includes(PASSWORD) && !ours.join('\n').includes(Buffer.from(PASSWORD).toString('latin1')));
} catch (e) { ok = false; console.log('FAILED', e.stack?.split('\n').slice(0, 6).join('\n')); try { const p = b.contexts()[0].pages()[0]; await p.screenshot({ path: '/tmp/e2e/git-cert-failed.png' }); console.log(await p.evaluate(() => [...document.querySelectorAll('.error,[data-error],[data-note],[data-step]')].map((x) => x.textContent).join(' | '))); } catch { /* none */ } }
check('no script error', !errors.length, errors.join('\n'));
await b.close(); site.close(); fine.close();
console.log(ok ? 'OK' : 'NOT OK'); process.exit(ok ? 0 : 1);
