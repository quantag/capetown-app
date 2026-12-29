// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Productivity: FM, the file manager with two panels on the person's Disk. Opening asks the Vault once; folders,
// uploads, copy and move from panel to panel by keys and by buttons, a rename, a file of the same name, marks, finding
// by typing, looking at a text, a picture and bytes, writing and saving a text, a change from another device, deleting;
// the key is let go when FM closes; a text and a job hold a new version, GateCape's lock stops keys and questions,
// what another device deletes or adds meanwhile is minded; a phone shows one panel and works by touch; no name or content leaves in the clear.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.FM_SHOTS ?? '';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${more}`}`); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', SECRET = 'words-in-the-file-5527', DIR = '/tmp/e2e/fm';
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/Plan.txt`, `${SECRET}\r\nThe second line\r\n`);
writeFileSync(`${DIR}/data.bin`, Buffer.from([0, 1, 2, 3, 255, 71, 67, 0]));
writeFileSync(`${DIR}/dot.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==', 'base64'));
writeFileSync(`${DIR}/song.txt`, 'la la la\n');
const b = await chromium.launch(), s = Date.now(), W = '.modal.fm';
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached' });
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
const names = (p, n) => p.$$eval(`[data-panel="${n}"] .fmrow`, (l) => l.map((x) => x.dataset.name).join());
const cur = (p) => p.getAttribute('.fmpanel.on .fmrow[data-cur]', 'data-name');
const path = (p, n) => p.getAttribute(`[data-panel="${n}"]`, 'data-path');
// Done when the panel lists exactly these.
const lists = async (p, what, n, want) => { const good = await p.waitForFunction(([k, w]) => !document.querySelector('[data-job]') && [...document.querySelectorAll(`[data-panel="${k}"] .fmrow`)].map((x) => x.dataset.name).join() === w, [n, want], { timeout: 12_000 }).then(() => true, () => false); check(what, good, `has ${await names(p, n)}, wants ${want}; ${await p.$eval('[data-fm-note]', (e) => e.textContent).catch(() => '')}`); };
const say = async (p, t) => { await p.waitForSelector('input[name=fm-line]'); await p.fill('input[name=fm-line]', t); await p.keyboard.press('Enter'); };
const key = (p, k) => p.keyboard.press(k);
const goTo = async (p, name) => { for (const c of name) await p.keyboard.press(c === ' ' ? 'Space' : c); await key(p, 'Escape'); };
const note = async (p) => { const t = await (await p.waitForSelector('[data-fm-note]')).textContent(); await p.click('button[name=fm-ok]'); await gone(p, '[data-fm-note]'); return t; };
const rows = (p) => p.evaluate(async () => (await (await import('/src/lib/api.ts')).api('GET', '/disk')).items);
const open = async (p, asks = true) => { await p.click('button[name=tool-fm]'); await p.waitForSelector(W); if (!asks) return; await p.click('button[name=fm-open]'); await unlock(p); await p.waitForSelector('[data-fm=open]'); };
async function computer() {

  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 860 }, locale: 'en-GB', deviceScaleFactor: SHOTS ? 2 : 1 }), A = await ctx.newPage();
  A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message));
  A.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`)); A.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await A.goto(URL_); await A.fill('input[type=email]', `fm${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar'); await guard(A);
  // The development server reloads the page when it meets a new package; that must not fall into a step.
  for (const m of ['/src/lib/vault/vault.ts', '/src/ui/Fm.tsx', '/src/ui/Disk.tsx']) { await A.evaluate((x) => import(x), m).catch(() => {}); await A.waitForTimeout(700); await A.waitForSelector('.sidebar'); }
  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-productivity]');

  await open(A, false); check('opening FM asks for nothing', !(await A.$('.vaskbox')) && (await A.getAttribute('.fmwin', 'data-fm')) === 'closed');
  await A.click('button[name=fm-open]'); check('with no Disk yet it says where to make one', /You have no Disk yet/.test(await note(A)));
  await A.click(`${W} header button[aria-label=Close]`); await gone(A, W);
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await A.click('button[name=tool-disk]'); await A.click('button[name=disk-make]'); await unlock(A); await A.waitForSelector('[data-disk=code]');
  const code = (await A.textContent('.modal.disk [data-code]')).trim(); await A.fill('input[name=disk-codeend]', code.slice(-5)); await A.click('button[name=disk-codedone]'); await A.waitForSelector('[data-disk=open]');
  await A.click('.modal.disk header button[aria-label=Close]'); await gone(A, '.modal.disk'); await A.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());

  // ---------- folders and uploads ----------
  await open(A);
  check('an empty Disk shows two empty panels', (await names(A, 0)) === '' && (await names(A, 1)) === '' && (await A.locator('.fmnone').count()) === 2);
  await key(A, 'F7'); await say(A, 'Work'); await lists(A, 'F7 makes a folder, seen in both panels', 1, 'Work');
  await A.click('button[name=fm-f7]'); await say(A, 'Photos'); await lists(A, 'and so does its button', 0, 'Photos,Work');
  check('the cursor stands on the new folder', (await cur(A)) === 'Photos');
  await A.setInputFiles('input[name=fm-files]', ['Plan.txt', 'data.bin', 'dot.png'].map((n) => `${DIR}/${n}`));
  await lists(A, 'files of the device are uploaded', 0, 'Photos,Work,data.bin,dot.png,Plan.txt');

  // ---------- finding, moving about ----------
  await key(A, 'Home'); await key(A, 'p'); await A.waitForSelector('input[name=fm-find]'); check('typing opens the search with what was typed', (await A.inputValue('input[name=fm-find]')) === 'p' && (await cur(A)) === 'Photos', await cur(A));
  await key(A, 'l'); check('and leads to the name', (await cur(A)) === 'Plan.txt'); await shot(A, 'find');
  await key(A, 'Escape'); await gone(A, 'input[name=fm-find]');
  await key(A, 'Home'); check('Home leads to the first line', (await cur(A)) === 'Photos');
  await key(A, 'End'); await key(A, 'ArrowUp'); check('the arrows move the cursor', (await cur(A)) === 'dot.png');
  await key(A, 'Tab'); check('Tab leads to the other panel', (await A.getAttribute('.fmpanel.on', 'data-panel')) === '1');
  await goTo(A, 'work'); await key(A, 'Enter'); await A.waitForSelector('[data-panel="1"][data-path="/Work"]'); check('Enter opens a folder', (await names(A, 1)) === '..');
  await key(A, 'Backspace'); await A.waitForSelector('[data-panel="1"][data-path="/"]'); check('Backspace leads up, onto the folder one came from', (await cur(A)) === 'Work');
  await A.dblclick('[data-panel="1"] [data-name=Work]'); await A.waitForSelector('[data-panel="1"][data-path="/Work"]');

  // ---------- copy, move, rename ----------
  await key(A, 'Tab'); await goTo(A, 'plan'); await key(A, 'F5'); await A.waitForSelector('input[name=fm-line]');
  check('F5 offers the folder of the other panel', (await A.inputValue('input[name=fm-line]')) === '/Work/'); await shot(A, 'copy');
  await key(A, 'Enter'); await lists(A, 'a file is copied to the other panel', 1, '..,Plan.txt');
  check('and is still where it was', (await names(A, 0)).includes('Plan.txt'));
  await key(A, 'F5'); await key(A, 'Enter'); await A.waitForSelector('button[name=fm-both]'); await shot(A, 'same');
  await A.click('button[name=fm-both]'); await lists(A, 'a second one of the same name is asked about, and gets a number', 1, '..,Plan (2).txt,Plan.txt');
  const before = (await rows(A)).map((x) => x.id);
  await key(A, 'F5'); await key(A, 'Enter'); await A.click('button[name=fm-replace]'); await A.waitForFunction(() => !document.querySelector('[data-job], .fmover'));
  await lists(A, 'Replace leaves one', 1, '..,Plan (2).txt,Plan.txt'); check('which is a new one', (await rows(A)).filter((x) => !before.includes(x.id)).length === 1);
  await key(A, 'F5'); await key(A, 'Enter'); await A.click('button[name=fm-skip]'); await lists(A, 'Skip changes nothing', 1, '..,Plan (2).txt,Plan.txt');
  await goTo(A, 'dot'); await key(A, 'Space'); await goTo(A, 'data'); await key(A, 'Insert');
  check('marked files are counted', /^Marked: .* in 2 items$/.test(await A.textContent('[data-panel="0"] [data-fm-sum]')), await A.textContent('[data-panel="0"] [data-fm-sum]')); await shot(A, 'marked');
  await key(A, 'F6'); await key(A, 'Enter'); await lists(A, 'F6 moves the marked ones', 1, '..,data.bin,dot.png,Plan (2).txt,Plan.txt'); await lists(A, 'away from here', 0, 'Photos,Work,Plan.txt');
  await goTo(A, 'plan'); await key(A, 'F6'); await say(A, 'Big plan.txt'); await lists(A, 'F6 with a name renames', 0, 'Photos,Work,Big plan.txt');
  check('the cursor stays with it', (await cur(A)) === 'Big plan.txt');
  await goTo(A, 'photos'); await key(A, 'F6'); await say(A, 'photos'); await lists(A, 'a folder can change its small and capital letters', 0, 'photos,Work,Big plan.txt');
  await goTo(A, 'work'); await key(A, 'F5'); await say(A, '/Work/'); check('a folder does not go into itself', /cannot be copied into itself/.test(await note(A)));
  await goTo(A, 'work'); await key(A, 'F5'); await say(A, 'photos'); await A.waitForFunction(() => !document.querySelector('[data-job], .fmover'));
  await key(A, 'Home'); await key(A, 'Enter'); await A.waitForSelector('[data-panel="0"][data-path="/photos"]'); await lists(A, 'a folder is copied', 0, '..,Work'); await key(A, 'End'); await key(A, 'Enter');
  await lists(A, 'with everything in it', 0, '..,data.bin,dot.png,Plan (2).txt,Plan.txt');
  check('the way up is nothing to copy', (await cur(A)) === '..' && (await key(A, 'F5'), /Choose something first/.test(await note(A))));
  await goTo(A, 'dot'); await key(A, 'F5'); await say(A, 'Nowhere/x'); check('a folder that is not there is said', /There is no folder "Nowhere"/.test(await note(A))); check('and the path can be corrected', (await A.inputValue('input[name=fm-line]')) === 'Nowhere/x'); await key(A, 'Escape'); await gone(A, '.fmover');

  // ---------- looking and writing ----------
  await goTo(A, 'plan.'); await key(A, 'F3'); await A.waitForSelector('[data-fm-view=text]'); check('F3 shows a text', (await A.textContent('.fmbody')).includes(SECRET)); await shot(A, 'view');
  await key(A, 'Escape'); await gone(A, '[data-fm-view]');
  await goTo(A, 'dot'); await key(A, 'Enter'); await A.waitForSelector('[data-fm-view=picture] img'); await A.waitForFunction(() => document.querySelector('.fmbody img').naturalWidth === 64); check('Enter shows a picture', true); await key(A, 'F3'); await gone(A, '[data-fm-view]');
  await goTo(A, 'data'); await key(A, 'F3'); await A.waitForSelector('[data-fm-view=hex]'); check('other files are shown as bytes', /00 01 02 03 ff 47 43 00/.test(await A.textContent('.fmhex')) && /\.GC\./.test(await A.textContent('.fmhex'))); await key(A, 'Escape'); await gone(A, '[data-fm-view]');
  await key(A, 'F4'); check('a file that is no text is not edited', /is not a text file/.test(await note(A)));
  await goTo(A, 'plan.'); await key(A, 'F4'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('First! '); await key(A, 'Control+s'); await A.waitForSelector('[data-fm-edit=saved]'); await shot(A, 'edit');
  await key(A, 'Escape'); await gone(A, '[data-fm-edit]'); await A.waitForTimeout(500);
  const [d] = await Promise.all([A.waitForEvent('download'), key(A, 'F9')]);
  check('a text is saved with its own line ends, and F9 downloads it', d.suggestedFilename() === 'Plan.txt' && readFileSync(await d.path(), 'utf8') === `First! ${SECRET}\r\nThe second line\r\n`, JSON.stringify(readFileSync(await d.path(), 'utf8')));
  await key(A, 'Shift+F4'); await say(A, 'ideas.txt'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('one'); await key(A, 'Escape'); await A.click('button[name=fm-closesave]'); await A.waitForSelector('[data-fm-edit=saved]'); await key(A, 'Escape');
  await lists(A, 'a new text is written', 0, '..,data.bin,dot.png,ideas.txt,Plan (2).txt,Plan.txt');

  // The Disk is let go while a text is not saved: the text stays, the panels go, and Save asks the Vault.
  await goTo(A, 'ideas'); await key(A, 'F4'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('two ');
  await A.evaluate(async () => { (await import('/src/lib/vault/vault.ts')).lock(); (await import('/src/lib/disk/files.ts')).closeDisk(); }); await A.waitForSelector('[data-fm=closed]');
  check('when the key is let go the panels are empty and the unsaved text is still there', (await names(A, 0)) === '' && (await A.inputValue('textarea[name=fm-area]')) === 'two one');
  await A.click('button[name=fm-save]'); await unlock(A); await A.waitForSelector('[data-fm-edit=saved]'); await A.waitForSelector('[data-fm=open]'); check('and Save asks the Vault and works', (await path(A, 0)) === '/photos/Work');
  await key(A, 'Escape'); await gone(A, '[data-fm-edit]');
  await A.evaluate(async () => (await import('/src/lib/disk/files.ts')).closeDisk()); await A.waitForSelector('[data-fm=closed]'); await A.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock()); await A.click('button[name=fm-open]'); await unlock(A); await A.waitForSelector('[data-fm=open]');

  // ---------- a new version, and GateCape's own lock ----------
  const reload = () => A.evaluate(() => window.dispatchEvent(new Event('gatecape-reload', { cancelable: true }))), lock = () => A.evaluate(async () => (await import('/src/lib/applock.ts')).lockNow()), unlockApp = async () => { await A.evaluate(async () => (await import('/src/lib/applock.ts')).unlock('2468')); await gone(A, '.lockscreen'); };
  const reopen = async () => { await A.click('button[name=fm-open]'); await A.waitForSelector('.vaskbox, [data-fm=open]'); if (await A.$('.vaskbox')) await unlock(A); await A.waitForSelector('[data-fm=open]'); };
  check('with nothing unsaved a new version may reload', await reload());
  await goTo(A, 'ideas'); await key(A, 'F4'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('three '); check('an unsaved text holds the reload', !(await reload()));
  await A.evaluate(async () => (await import('/src/lib/applock.ts')).enableLock('2468', 60)); const kept = JSON.stringify(await rows(A));
  await lock(); await A.waitForSelector('.lockscreen'); await A.waitForSelector('[data-fm=closed]', { state: 'attached' });
  check('the lock takes the focus away from the text', !(await A.evaluate(() => !!document.activeElement?.closest('.modal.fm'))));
  for (const k of ['Control+s', 'F2', 'Enter', 'x', 'F10']) { await A.evaluate(() => document.querySelector('textarea[name=fm-area]')?.focus()); await key(A, k); }
  await A.waitForTimeout(300); check('under the lock no key saves, writes, closes or asks the Vault', (await A.inputValue('textarea[name=fm-area]')) === 'three two one' && !(await A.$('.vaskbox, .fmbox.red')) && JSON.stringify(await rows(A)) === kept);
  await unlockApp(); await A.click('button[name=fm-save]'); await A.waitForSelector('.vaskbox'); await unlock(A); await A.waitForSelector('[data-fm-edit=saved]'); await A.waitForSelector('[data-fm=open]'); check('after it the text is saved', !(await A.$('.lockscreen')));
  // The lock comes while a save is on its way: it ends, and nothing asks the Vault or opens the Disk again.
  await A.click('textarea[name=fm-area]'); await key(A, 'Control+Home'); await A.keyboard.type('four '); let go = () => {}; const held = new Promise((r) => { go = r; }); let there = () => {}; const sent = new Promise((r) => { there = r; });
  await A.route('**/disk/items/*', async (r) => { if (r.request().method() === 'PUT') { there(); await held; } await r.continue(); });
  await key(A, 'Control+s'); await sent; await lock(); await A.waitForSelector('.lockscreen'); go(); await gone(A, '[data-fm-edit]'); await A.waitForTimeout(500); await A.unroute('**/disk/items/*');
  check('a save that the lock overtakes ends, its text goes, and the Vault is not asked', !(await A.$('.vaskbox')) && !!(await A.$('[data-fm=closed]')));
  await unlockApp(); await A.waitForTimeout(200); check('nor after the lock', !(await A.$('.vaskbox')) && !!(await A.$('[data-fm=closed]')));
  await A.evaluate(async () => (await import('/src/lib/applock.ts')).disableLock()); await reopen(); await goTo(A, 'ideas'); await key(A, 'F3'); await A.waitForSelector('[data-fm-view=text]'); check('what it saved is on the Disk', (await A.textContent('.fmbody')) === 'four three two one', await A.textContent('.fmbody')); await key(A, 'Escape'); await gone(A, '[data-fm-view]');

  // ---------- a folder that another device deletes ----------
  const drop = (l) => A.evaluate(async (ids) => { await (await import('/src/lib/api.ts')).api('POST', '/disk/delete', { ids }); }, l), had = (await rows(A)).map((x) => x.id), fresh = async () => (await rows(A)).filter((x) => !had.includes(x.id)).map((x) => x.id);
  await key(A, 'F7'); await say(A, 'Gone'); await A.waitForSelector('[data-panel="0"] [data-name=Gone]'); await A.waitForFunction(() => !document.querySelector('[data-job]')); await key(A, 'Enter'); await A.waitForSelector('[data-panel="0"][data-path="/photos/Work/Gone"]');
  await key(A, 'Shift+F4'); await say(A, 'lost.txt'); await A.waitForSelector('textarea[name=fm-area]'); await A.keyboard.type('still here'); await drop(await fresh()); await key(A, 'Control+s');
  check('a new text whose folder is gone is saved at the top, and that is said', /folder is no longer there.*lost\.txt.*at the top/.test(await note(A))); await A.waitForSelector('[data-fm-edit=saved]'); await key(A, 'Escape'); await gone(A, '[data-fm-edit]');
  await A.waitForSelector('[data-panel="0"][data-path="/"] [data-name="lost.txt"]'); await goTo(A, 'lost'); await key(A, 'F8'); await key(A, 'Enter'); await lists(A, 'it stands there', 0, 'photos,Work,Big plan.txt');
  // Something new comes into a folder while the question for deleting it stands.
  await key(A, 'F7'); await say(A, 'Old'); await A.waitForSelector('[data-panel="0"] [data-name=Old]'); await A.waitForFunction(() => !document.querySelector('[data-job]')); await goTo(A, 'old'); await key(A, 'F8'); await A.waitForSelector('button[name=fm-deleteyes]');
  await A.evaluate(async () => { const f = await import('/src/lib/disk/files.ts'), k = await import('/src/lib/disk/disk.ts'), n = await f.diskNow(); await k.newFolder(n.open, n.items, n.items.find((i) => i.name === 'Old').id, 'New in it'); });
  await key(A, 'Enter'); check('what came into a folder after the question is not deleted with it', /Nothing was deleted/.test(await note(A)) && (await fresh()).length === 2); await goTo(A, 'old'); await key(A, 'F8'); await key(A, 'Enter'); await lists(A, 'asked again it goes', 0, 'photos,Work,Big plan.txt');
  await goTo(A, 'photos'); await key(A, 'Enter'); await A.waitForSelector('[data-panel="0"][data-path="/photos"]'); await key(A, 'End'); await key(A, 'Enter'); await A.waitForSelector('[data-panel="0"][data-path="/photos/Work"]');

  // ---------- deleting ----------
  await key(A, 'Backspace'); await A.waitForSelector('[data-panel="0"][data-path="/photos"]'); await key(A, 'F8'); await A.waitForSelector('button[name=fm-deleteyes]');
  check('deleting a folder says what is in it', /5 files in 1 folder/.test(await A.textContent('.fmbox.red')), await A.textContent('.fmbox.red')); await shot(A, 'delete');
  await key(A, 'Escape'); await gone(A, '.fmover'); check('Escape keeps it', (await names(A, 0)) === '..,Work');
  await key(A, 'F8'); await key(A, 'Enter'); await lists(A, 'and Enter deletes it', 0, '..'); check('from the server too', (await rows(A)).length === 7, String((await rows(A)).length));

  // ---------- look and order, on all devices ----------
  await key(A, 'Tab'); await A.click('button[name=fm-sort]'); await A.click('button[name=fm-by-size]'); check('files by size, the largest first', /^\.\.,dot\.png/.test(await names(A, 1)), await names(A, 1));
  await A.click('button[name=fm-view]'); check('details show size and date', (await A.getAttribute('[data-panel="1"] .fmlist', 'data-view')) === 'full' && (await A.locator('[data-panel="1"] .fmrow .fmtime').count()) === 5); await shot(A, 'details');
  check('the choice is kept as one of the settings that travel', (await A.evaluate(() => localStorage.getItem('capetown.fm'))) === 'full.size.down');
  await A.click('button[name=fm-sort]'); await A.click('button[name=fm-by-name]'); await A.click('button[name=fm-view]');
  await key(A, 'F1'); await A.waitForSelector('.fmhelp'); await shot(A, 'help'); await key(A, 'Escape'); await gone(A, '.fmhelp');
  await key(A, 'Alt+Digit7'); await A.waitForSelector('input[name=fm-line]'); check('Alt with a number stands for an F key', true); await key(A, 'Escape'); await gone(A, '.fmover');

  // ---------- closing ----------
  await key(A, 'F10'); await gone(A, W); await A.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());
  await open(A, false); await A.click('button[name=fm-open]'); await A.waitForSelector('.vaskbox'); check('after closing the key is asked for again', true);
  await A.click('.vaskbox button[aria-label=Close]'); await A.waitForTimeout(300); check('a Vault that stays shut is no error', !(await A.$('[data-fm-note]')) && !!(await A.$('[data-fm=closed]')));
  await A.click(`${W} header button[aria-label=Close]`); await gone(A, W);
  check('no name and no content went out in the clear', !ours.some((x) => x.includes(SECRET) || x.includes('Big plan') || x.includes('ideas.txt')));

}
async function phone() {
  // ---------- a phone ----------
  const pc = await b.newContext({ storageState: undefined, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, locale: 'en-GB', serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 }), P = await pc.newPage(); P.setDefaultTimeout(15_000); P.on('pageerror', (e) => errors.push(e.message));
  await P.goto(URL_); await P.fill('input[type=email]', `fmp${s}\x40x.com`); await P.tap('.devlogin button:has-text("Sign in")'); await P.tap('.welcome button:has-text("Continue")'); await P.waitForSelector('.sidebar'); await guard(P);
  for (const m of ['/src/lib/vault/vault.ts', '/src/ui/Fm.tsx']) { await P.evaluate((x) => import(x), m).catch(() => {}); await P.waitForTimeout(700); await P.waitForSelector('.sidebar'); }
  await P.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); const k = await import('/src/lib/disk/disk.ts'), d = await k.makeDisk(), f = await k.newFolder(d.open, [], null, 'Trips'); await k.upload(d.open, [], null, new File(['hello there'], 'note.txt', { type: 'text/plain' })); await k.upload(d.open, [], null, new File(['b'], 'b.txt', { type: 'text/plain' })); await k.upload(d.open, [], f, new File(['c'], 'c.txt', { type: 'text/plain' })); v.lock(); }, MASTER);
  await P.tap('.tabbar button:has-text("Apps")'); await P.tap('button[name=folder-productivity]'); await P.tap('button[name=tool-fm]'); await P.tap('button[name=fm-open]'); await unlock(P); await P.waitForSelector('[data-fm=open]'); await P.waitForSelector('[data-panel="0"] [data-name=Trips]');
  check('a phone shows one panel, whole on the screen', !(await P.isVisible('[data-panel="1"]')) && await P.evaluate(() => { const m = document.querySelector('.modal.fm').getBoundingClientRect(), k = document.querySelector('.fmkeys').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && k.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; })); await shot(P, 'phone');
  check('its buttons are large enough for a finger', await P.$$eval('.fmkeys button, .fmrow', (l) => l.filter((x) => x.offsetParent).every((x) => x.getBoundingClientRect().height >= 38)));
  await P.tap('button[name=fm-tab-1]'); await P.tap('[data-panel="1"] [data-name=Trips]'); await P.waitForSelector('[data-panel="1"][data-path="/Trips"]'); check('a tap opens a folder', true);
  await P.tap('button[name=fm-tab-0]'); await P.tap('[data-panel="0"] [data-name="note.txt"]'); check('a tap on a file chooses it', (await cur(P)) === 'note.txt' && !(await P.$('[data-fm-view]')));
  await P.tap('[data-panel="0"] [data-name="note.txt"]'); await P.waitForSelector('[data-fm-view=text]'); check('a second tap opens it', /hello there/.test(await P.textContent('.fmbody'))); await shot(P, 'phone-view'); await P.tap('button[name=fm-viewclose]');
  const at = await P.locator('[data-panel="0"] [data-name="b.txt"]').boundingBox(), cdp = await pc.newCDPSession(P), spot = [{ x: at.x + 40, y: at.y + 15 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: spot }); await P.waitForTimeout(650); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await P.waitForSelector('[data-panel="0"] .marked[data-name="b.txt"]').then(() => check('a long press marks', true), () => check('a long press marks', false)); await P.waitForTimeout(200);
  await P.tap('[data-panel="0"] [data-name="note.txt"]'); check('and then a tap marks too', (await P.locator('[data-panel="0"] .fmrow.marked').count()) === 2); await shot(P, 'phone-marked');
  await P.tap('button[name=fm-f6]'); await P.waitForSelector('input[name=fm-line]'); await shot(P, 'phone-move'); check('the other panel is where they go', (await P.inputValue('input[name=fm-line]')) === '/Trips/'); await P.tap('button[name=fm-go]');
  await lists(P, 'they are moved by touch', 1, '..,b.txt,c.txt,note.txt');
  await P.setViewportSize({ width: 780, height: 390 }); await P.waitForTimeout(300); check('a phone on its side shows both panels', (await P.isVisible('[data-panel="1"]')) && (await P.isVisible('[data-panel="0"]')) && await P.evaluate(() => document.querySelector('.fmkeys').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.fmlist').clientHeight > 80)); await shot(P, 'phone-side');
}
// Two people, side by side.
try {
  const both = await Promise.allSettled([computer(), phone()]); for (const x of both) if (x.status === 'rejected') throw x.reason;
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 6).join('\n')); console.log(e.stack.split('\n').filter((x) => x.includes('fm.mjs')).join('\n')); ok = false; for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e/fm-fail-${b.contexts().indexOf(c)}.png` }).catch(() => {}); }
await b.close();
console.log('errors:', errors);
process.exit(ok && !errors.length ? 0 : 1);
