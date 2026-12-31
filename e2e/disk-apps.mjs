// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// One Disk for all apps: Documents, Spreadsheet, Slides, PDFs, PhotoEdit, eBook, Convert, DJ and BoomEditor open files from the person's Disk
// and save files to it, through the same two windows. Only files the app can open are shown; a file of the same name
// is replaced only when the person says so; a folder can be made on the way; the key is let go when the app closes;
// nothing goes to the server in the clear. (The code editor: code-disk.mjs. Mail: mail.mjs.)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.DISK_APPS_SHOTS ?? '';
const errors = [], ours = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const MASTER = 'lamp otter cobalt ferry', SECRET = 'words-of-the-plan-4471', DIR = '/tmp/e2e/disk-apps';
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/Plan.txt`, `${SECRET}\nThe second line\n`);
writeFileSync(`${DIR}/Costs.csv`, 'Bread,3\nMilk,4\n');
writeFileSync(`${DIR}/dot.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==', 'base64'));
{ // A small PDF with a right table of its objects.
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>'];
  let t = '%PDF-1.4\n'; const at = parts.map((x, i) => { const n = t.length; t += `${i + 1} 0 obj${x}endobj\n`; return n; }), x = t.length;
  t += `xref\n0 4\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 4/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
  writeFileSync(`${DIR}/Form.pdf`, t, 'latin1');
}
const CLIP = new URL('./fixtures/convert-clip.mp4', import.meta.url).pathname;
const b = await chromium.launch(), s = Date.now(), W = '.modal.disk', F = '.dfwin';
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const unlock = async (p) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) return p.click('.vaskbox button[name=vault-face]'); await p.fill('.vaskbox input[type=password]', MASTER); await p.keyboard.press('Enter'); };
const gone = (p, sel) => p.waitForSelector(sel, { state: 'detached' });
const entries = (p) => p.$$eval(`${F} [data-entry]`, (l) => l.map((x) => x.dataset.entry));
const rows = (p) => p.evaluate(async () => (await (await import('/src/lib/api.ts')).api('GET', '/disk')).items);
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
let folder = null;
const app = async (p, group, id) => {
  if (folder !== group) {
    if (await p.isVisible('button[name=folderback]')) await p.click('button[name=folderback]'); else if (!(await p.isVisible(`button[name=folder-${group}]`))) { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
    await p.click(`button[name=folder-${group}]`); folder = group;
  }
  await p.click(`button[name=tool-${id}]`);
};
const disk = async (p, button, asks = true) => { await p.click(`button[name=${button}]`); if (asks) await unlock(p); await p.waitForSelector(`${F}[data-diskdir]`); };
const close = async (p) => { await p.click('.backdrop.top > .modal header button[aria-label=Close]'); await gone(p, '.backdrop.top'); };
const said = async (p, sel) => (await p.waitForSelector(sel)).textContent();
try {
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1200, height: 850 }, locale: 'en-US', deviceScaleFactor: SHOTS ? 2 : 1 }), A = await ctx.newPage();
  A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message));
  A.on('request', (r) => ours.push(`${r.url()} ${r.postData() ?? ''}`));
  A.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await A.goto(URL_); await A.fill('input[type=email]', `dka${s}\x40x.com`); await A.click('.devlogin button:has-text("Sign in")');
  await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await guard(A);
  // The development server reloads the page when it meets a new package; that must not fall into a step.
  for (const m of ['/src/lib/vault/vault.ts', '/src/ui/DiskFiles.tsx', '/src/ui/Paper.tsx', '/src/ui/Slides.tsx', '/src/ui/Pdf.tsx', '/src/ui/PhotoEdit.tsx', '/src/ui/Ebook.tsx', '/src/ui/Convert.tsx']) { await A.evaluate((x) => import(x), m).catch(() => {}); await A.waitForTimeout(700); await A.waitForSelector('.sidebar'); }
  await A.waitForTimeout(1500); await A.waitForSelector('.sidebar');

  // No Disk yet.
  await app(A, 'office', 'docs'); await A.click('button[name=paper-disk]');
  check('with no Disk yet it says where to make one', /You have no Disk yet/.test(await said(A, `${F} .error`)) && !(await A.$('.vaskbox')));
  await A.click(`${F} button[aria-label=Close]`); await gone(A, F); await close(A);

  // The Disk with a file of every kind.
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await app(A, 'productivity', 'disk'); await A.click('button[name=disk-make]'); await unlock(A); await A.waitForSelector(`${W}[data-disk=code]`);
  const code = (await A.textContent(`${W} [data-code]`)).trim(); await A.fill('input[name=disk-codeend]', code.slice(-5)); await A.click('button[name=disk-codedone]'); await A.waitForSelector(`${W}[data-disk=open]`);
  await A.setInputFiles('input[name=disk-files]', ['Plan.txt', 'Costs.csv', 'dot.png', 'Form.pdf'].map((n) => `${DIR}/${n}`));
  for (const n of ['Plan.txt', 'Costs.csv', 'dot.png', 'Form.pdf']) await A.waitForSelector(`${W} .dkrow[data-name="${n}"]`);
  await close(A); await A.evaluate(async () => (await import('/src/lib/vault/vault.ts')).lock());

  // Documents.
  await app(A, 'office', 'docs'); await A.click('button[name=paper-disk]'); await A.waitForSelector('.vaskbox');
  check('the Vault says what it is opened for', /To open your Disk/.test(await A.textContent('.vaskbox')));
  await A.click('.vaskbox button[aria-label=Close]'); await gone(A, F);
  check('with the Vault shut nothing opens and nothing is complained of', !(await A.$('.ppshelf .error')));
  await disk(A, 'paper-disk');
  check('Documents sees the files it can open, and counts the others', (await entries(A)).join() === 'Plan.txt' && /3 files here/.test(await A.textContent(`${F} [data-other]`)), (await entries(A)).join());
  await shot(A, 'open');
  await A.click(`${F} [data-entry="Plan.txt"]`); await A.waitForSelector('.paper[data-paperopen="Plan"]');
  check('a text of the Disk opens as a document', (await A.textContent('.pppage')).includes(SECRET));
  await A.click('button[name=paper-more]'); await A.click('button[name=paper-todisk]'); await A.waitForSelector(`${F}[data-diskfiles=save][data-diskdir="/"]`);
  check('while the app is open the key is not asked for again, and the name is there', !(await A.$('.vaskbox')) && (await A.inputValue('input[name=diskfiles-name]')) === 'Plan.docx');
  await A.click('button[name=diskfiles-newfolder]'); await A.fill('input[name=diskfiles-folder]', 'Work'); await A.click('button[name=diskfiles-foldergo]'); await A.waitForSelector(`${F}[data-diskdir="/Work"]`);
  await shot(A, 'save');
  await A.setViewportSize({ width: 390, height: 700 }); await A.waitForTimeout(200); await shot(A, 'phone-save');
  check('on a phone the window fits', await A.evaluate(() => { const m = document.querySelector('.dfwin').getBoundingClientRect(), x = document.querySelector('button[name=diskfiles-save]').getBoundingClientRect(); return m.right <= innerWidth + 1 && x.right <= innerWidth && x.bottom <= innerHeight; }));
  await A.setViewportSize({ width: 1200, height: 850 });
  await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('a document is saved into a new folder', (await said(A, '.ppfoot [data-done]')) === 'Saved on the Disk: /Work/Plan.docx', await A.textContent('.ppfoot'));
  let list = await rows(A); const firstDoc = list.filter((x) => x.file).length;
  check('the Disk holds it', firstDoc === 5, String(firstDoc));

  // The same name again.
  const save = async () => { await A.click('button[name=paper-more]'); await A.click('button[name=paper-todisk]'); await A.waitForSelector(`${F}[data-diskdir="/Work"]`); await A.click('button[name=diskfiles-save]'); await A.waitForSelector('[data-disksame]'); };
  await save(); check('it begins in the folder of last time, and asks before it replaces a file', (await rows(A)).filter((x) => x.file).length === 5); await shot(A, 'same');
  await A.click('[data-disksame] button:text-is("Cancel")'); await gone(A, '[data-disksame]'); await A.click(`${F} button[aria-label=Close]`); await gone(A, F);
  const ids = (l) => l.filter((x) => x.file).map((x) => x.id).sort().join(), before = ids(await rows(A));
  await save(); await A.click('button[name=diskfiles-replace]'); await gone(A, F); list = await rows(A);
  check('"Replace it" leaves one file, a new one', list.filter((x) => x.file).length === 5 && ids(list) !== before);
  await save(); await A.click('button[name=diskfiles-both]'); await gone(A, F);
  check('"Keep both" gives the second one a number', (await said(A, '.ppfoot [data-done]:has-text("(2)")')) === 'Saved on the Disk: /Work/Plan (2).docx' && (await rows(A)).filter((x) => x.file).length === 6);
  await A.click('button[name=paper-back]'); await shot(A, 'documents'); await disk(A, 'paper-disk', !!(await A.$('.vaskbox')) || undefined).catch(() => {});
  await A.waitForSelector(`${F}[data-diskdir]`); if ((await A.getAttribute(F, 'data-diskdir')) === '/') await A.click(`${F} [data-entry="Work"]`);
  await A.click(`${F} [data-entry="Plan.docx"]`); await A.waitForSelector('.paper[data-paperopen^="Plan"]');
  check('the saved Word file opens again from the Disk', (await A.textContent('.pppage')).includes(SECRET));
  await close(A);

  // BoomEditor.
  await app(A, 'development', 'boomedit'); await A.click('button[name=boomedit-new]'); await A.waitForSelector('.beedit');
  await A.click('button[name=boomedit-more]'); await disk(A, 'boomedit-todisk'); await A.click('button[name=diskfiles-save]');
  check('a map of BoomEditor is saved on the Disk', /Saved on your Disk: .*My map\.boommap/.test(await said(A, '.beedit [data-done]')));
  await A.click('button[name=boomedit-back]'); await disk(A, 'boomedit-disk', false);
  check('and opened from it, where only maps are shown', (await entries(A)).filter((x) => /\./.test(x)).join() === 'My map.boommap', (await entries(A)).join());
  await A.click(`${F} [data-entry="My map.boommap"]`); await A.waitForSelector('.beedit'); check('beside the one that is here', (await A.textContent('button[name=boomedit-name]')) === 'My map 2'); await close(A);

  // Spreadsheet: after the app was closed the Vault is asked again.
  await app(A, 'office', 'sheet'); await disk(A, 'sheet-disk');
  check('Spreadsheet sees tables and texts', (await entries(A)).join() === 'Work,Costs.csv,Plan.txt', (await entries(A)).join());
  await A.click(`${F} [data-entry="Costs.csv"]`); await A.waitForSelector('.modal.sheet');
  check('a table of the Disk opens', /Milk/.test(await A.textContent('.modal.sheet')));
  await A.click('button[name=sheet-more]'); await A.click('.shmenu button:text-is("Save to the Disk (.csv)")'); await A.waitForSelector(`${F}[data-diskfiles=save]`).catch(() => {});
  if (await A.$('.vaskbox')) await unlock(A); await A.waitForSelector(`${F}[data-diskdir]`);
  await A.fill('input[name=diskfiles-name]', 'Costs new.csv'); await A.keyboard.press('Enter'); await gone(A, F);
  check('and is saved under another name', (await said(A, '.shfoot [data-done]')) === 'Saved on the Disk: /Costs new.csv', await A.textContent('.shfoot'));
  await close(A);

  // PDFs.
  await app(A, 'productivity', 'pdf'); await disk(A, 'pdf-disk');
  check('PDFs sees PDFs alone', (await entries(A)).join() === 'Work,Form.pdf', (await entries(A)).join());
  await A.click(`${F} [data-entry="Form.pdf"]`); await A.waitForSelector('.pdfwin[data-pages="1"]');
  await A.click('button[name=pdf-date]'); await A.waitForSelector('.pdfwin[data-marks="1"]');
  await A.click('button[name=pdf-save]'); await shot(A, 'pdf'); await A.click('button[name=pdf-save-disk]'); await A.waitForSelector(`${F}[data-diskfiles=save]`); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A);
  await A.waitForSelector(`${F}[data-diskdir="/"]`); await A.fill('input[name=diskfiles-name]', 'Form signed.pdf'); await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('a PDF with something put on it is saved to the Disk', (await said(A, '[data-pdfnote]')) === 'Saved on the Disk: /Form signed.pdf');
  await close(A);

  // PhotoEdit.
  await app(A, 'media', 'photo'); await disk(A, 'pe-disk');
  check('PhotoEdit sees pictures alone', (await entries(A)).join() === 'Work,dot.png', (await entries(A)).join());
  await A.click(`${F} [data-entry="dot.png"]`); await A.waitForSelector('[data-photoedit=open][data-photo="dot.png"]');
  await A.click('button[name=pe-improve]'); await A.click('button[name=pe-save]'); await A.click('button[name=pe-save-disk]'); await A.waitForSelector(`${F}[data-diskfiles=save]`); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A);
  await A.waitForSelector(`${F}[data-diskdir="/"]`); const pic = await A.inputValue('input[name=diskfiles-name]'); await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('a photo is saved to the Disk', (await said(A, '[data-penote]')) === `Saved on the Disk: /${pic}`, pic);
  await close(A);

  // Convert: several at once, and back.
  await app(A, 'media', 'convert'); await A.waitForSelector('button[name=cv-disk]'); await shot(A, 'convert-empty'); await disk(A, 'cv-disk');
  await A.click(`${F} [data-entry="dot.png"]`); await A.click(`${F} [data-entry="${pic}"]`);
  check('Convert takes several at a time', (await A.textContent('button[name=diskfiles-open]')) === 'Open 2 files');
  await A.click('button[name=diskfiles-open]'); await A.waitForSelector('.cvrow[data-file="dot.png"]');
  check('both are there', (await A.$$('.cvrow')).length === 2);
  await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-file="dot.png"][data-state=done]'); await shot(A, 'convert'); await A.click('.cvrow[data-file="dot.png"] button[name=cv-save-disk]');
  await A.waitForSelector(`${F}[data-diskfiles=save]`); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A); await A.waitForSelector(`${F}[data-diskdir="/"]`);
  await A.fill('input[name=diskfiles-name]', 'converted dot.webp'); await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('the new file is saved to the Disk', (await said(A, '[data-cv-kept]')) === 'Saved on the Disk: /converted dot.webp');
  await close(A);

  // A video that lies on the Disk: from the Disk's own window into Convert, through FFmpeg, and back onto the Disk.
  await app(A, 'productivity', 'disk'); await A.waitForSelector(`${W}[data-disk]:not([data-disk=wait])`);
  if (await A.$(`${W}[data-disk=locked]`)) { await A.click('button[name=disk-open]'); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A); }
  await A.waitForSelector(`${W}[data-disk=open]`);
  await A.setInputFiles('input[name=disk-files]', CLIP); await A.waitForSelector('.dkrow[data-name="convert-clip.mp4"]');
  await A.click('.dkrow[data-name="dot.png"] button[name=disk-more]');
  check('a picture on the Disk offers Convert', await A.$('button[name=disk-convert]'));
  await A.keyboard.press('Escape'); await gone(A, 'button[name=disk-convert]');
  await A.click('.dkrow[data-name="convert-clip.mp4"] button[name=disk-more]'); await A.waitForSelector('button[name=disk-convert]'); await shot(A, 'disk-menu-convert'); await A.click('button[name=disk-convert]');
  await A.waitForSelector('.modal.convert .cvrow[data-file="convert-clip.mp4"]');
  check('a video on the Disk opens in Convert, over the Disk, ready to go', (await A.$$('.cvrow')).length === 1 && await A.isVisible(W) && await A.isEnabled('button[name=cv-go]'));
  await A.selectOption('.cvrow select', 'webm'); await shot(A, 'convert-from-disk');
  await A.click('button[name=cv-go]'); await A.waitForSelector('.cvrow[data-state=done]', { timeout: 120_000 });
  await A.click('button[name=cv-save-disk]'); await A.waitForSelector(`${F}[data-diskfiles=save]`); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A); await A.waitForSelector(`${F}[data-diskdir]`);
  check('the new video is offered under its new name', (await A.inputValue('input[name=diskfiles-name]')) === 'convert-clip.webm');
  await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('and is saved to the Disk', /^Saved on the Disk: \/.*convert-clip\.webm$/.test(await said(A, '[data-cv-kept]'))); await shot(A, 'convert-video-saved');
  await A.click('.modal.convert header button[aria-label=Close]'); await gone(A, '.modal.convert');
  check('closing Convert leaves the Disk open, with the new video in its list', await A.isVisible(`${W}[data-disk=open]`) && await A.waitForSelector('.dkrow[data-name="convert-clip.webm"]').then(() => true, () => false));
  const reading = A.evaluate(async () => { const d = await import('/src/lib/disk/files.ts'); try { const now = await d.diskNow(); const f = await d.readFile(now.items.find((i) => i.name === 'convert-clip.webm')); return [...f.bytes.slice(0, 4)].map((x) => x.toString(16)).join(''); } finally { d.closeDisk(); } }).catch((e) => String(e));
  await A.waitForTimeout(600); if (await A.$('.vaskbox')) await unlock(A);
  const back = await reading;
  check('what lies on the Disk is a real WebM', back === '1a45dfa3', back);
  await close(A);

  // DJ: a recorded mix goes to the Disk, and is opened from there as a track.
  await app(A, 'music', 'dj'); await A.waitForSelector('.djdeck.a[data-state=paused]', { timeout: 40_000 }); await A.click('button[name=dj-play-A]'); await A.click('button[name=dj-record]'); await A.waitForTimeout(2500); await A.click('button[name=dj-record]');
  await A.fill('input[name=dj-mix-name]', 'Friday mix'); await A.click('button[name=dj-mix-disk]'); await A.waitForSelector(`${F}[data-diskfiles=save]`); await A.waitForTimeout(300); if (await A.$('.vaskbox')) await unlock(A);
  await A.waitForSelector(`${F}[data-diskdir="/"]`); await A.click('button[name=diskfiles-save]'); await gone(A, F);
  check('a mix is saved to the Disk', /^Saved on the Disk: \/Friday mix\./.test(await said(A, '[data-mix] [role=status]')));
  await A.click('[data-mix] button[aria-label^=Back]'); await A.click('button[name=dj-disk]'); await A.waitForSelector(`${F}[data-diskdir]`);
  check('DJ sees music alone (a .webm may hold sound only, so the converted one is offered too)', /^Work,convert-clip\.webm,Friday mix\.(webm|m4a)$/.test((await entries(A)).join()), (await entries(A)).join());
  await A.click(`${F} [data-entry^="Friday mix"]`); await A.click('button[name=diskfiles-open]'); await gone(A, F);
  await A.waitForSelector('.djdeck.b[data-track="Friday mix"][data-state=paused]'); check('and plays it from there', true);
  await close(A);

  // eBook.
  await app(A, 'life', 'ebook'); await disk(A, 'ebook-disk'); await A.click(`${F} [data-entry="Plan.txt"]`); await A.click('button[name=diskfiles-open]'); await gone(A, F);
  await A.waitForSelector('[data-ebook]:not([data-ebook=shelf])');
  check('a book of the Disk opens in the reader', true);

  // The key is let go: the windows that show the Disk go with it.
  const files = (what) => A.evaluate(what);
  await close(A); await app(A, 'office', 'docs'); await disk(A, 'paper-disk');
  await files(() => { const real = Date.now.bind(Date); window.__now = real; Date.now = () => real() + 11 * 60_000; });
  await A.waitForSelector(F, { state: 'detached', timeout: 20_000 }); await files(() => { Date.now = window.__now; });
  check('after ten minutes with nobody at it the window closes', !(await A.$('.ppshelf .error')));
  await A.click('button[name=paper-disk]'); await A.waitForSelector('.vaskbox');
  check('and the Vault is asked again', true);
  // GateCape locks while the Vault asks, and while the list is shown.
  const lock = () => files(async () => { const l = await import('/src/lib/applock.ts'); if (!l.lockConfig()) await l.enableLock('4711', 0); l.lockNow(); });
  const free = async () => { await files(async () => { const l = await import('/src/lib/applock.ts'); await l.unlock('4711'); await l.disableLock(); }); };
  await unlock(A); await A.waitForSelector(`${F}[data-diskdir]`); await lock(); await gone(A, F); await free();
  check('when GateCape locks the window closes', !(await A.$(F)));
  // A step that ends after the Disk was closed does not hold the key again.
  await disk(A, 'paper-disk');
  const late = await files(async () => {
    const f = await import('/src/lib/disk/files.ts'), one = await f.diskNow(), p = f.diskNow().then(() => 'held', (e) => e.message);
    f.closeDisk();
    return [await p, one.open.dk.every((x) => x === 0)].join();
  });
  check('a look at the Disk that ends after it was closed holds nothing, and the key is wiped', late === 'The Vault was not opened.,true', late);
  await gone(A, F); await A.click('button[name=paper-disk]'); await A.waitForSelector('.vaskbox'); check('so the Vault is asked', true); await unlock(A); await A.waitForSelector(`${F}[data-diskdir]`);
  // A file on its way is brought to its end, with no question of the Vault, and the old one is taken away.
  await A.click(`${F} [data-entry="Plan.txt"]`); await A.waitForSelector('.paper[data-paperopen^="Plan"]');
  const docs = (await rows(A)).filter((x) => x.file).length;
  await A.click('button[name=paper-more]'); await A.click('button[name=paper-todisk]'); await A.waitForSelector(`${F}[data-diskfiles=save][data-diskdir]`);
  if ((await A.getAttribute(F, 'data-diskdir')) === '/') await A.click(`${F} [data-entry="Work"]`); await A.waitForSelector(`${F}[data-diskdir="/Work"]`);
  await A.fill('input[name=diskfiles-name]', 'Plan.docx'); await A.click('button[name=diskfiles-save]'); await A.waitForSelector('[data-disksame]');
  let let_go, came; const go = new Promise((r) => { let_go = r; }), begun = new Promise((r) => { came = r; });
  await A.route('**/disk/items/*', async (r) => { if (r.request().method() === 'PUT') { came(); await go; } await r.continue(); });
  await A.click('button[name=diskfiles-replace]'); await begun; await files(async () => (await import('/src/lib/disk/files.ts')).closeDisk());
  await A.waitForSelector(`${F}:not([data-diskdir])`);
  check('the list goes at once, the file on its way stays in the window', (await entries(A)).length === 0 && /Saving/.test(await A.textContent(F)));
  let_go(); await gone(A, F); await A.unroute('**/disk/items/*');
  check('it is saved, the one before it is gone, and the Vault asked nothing', /Saved on the Disk: \/Work\/Plan\.docx/.test(await said(A, '.ppfoot [data-done]')) && (await rows(A)).filter((x) => x.file).length === docs && !(await A.$('.vaskbox')));

  // Slides: a presentation goes to the Disk as a file, and opens from there.
  await close(A); await app(A, 'office', 'slides'); await A.click('button[name=slides-new]'); await A.click('.sdstage [data-role=title]'); await A.keyboard.type('Costs new'); await A.keyboard.press('Escape');
  await A.click('button[name=slides-more]'); await disk(A, 'slides-todisk');
  await A.fill('input[name=diskfiles-name]', 'Talk.pptx'); await A.click('button[name=diskfiles-save]'); check('a presentation is saved on the Disk', /Saved on the Disk: .*Talk\.pptx/.test(await said(A, '.ppfoot [data-done]')));
  await A.click('button[name=slides-back]'); await disk(A, 'slides-disk', false); await A.click(`${F} [data-entry="Talk.pptx"]`); await A.waitForSelector('.sddeck[data-deckopen="Talk"]'); check('and opens from there', /Costs new/.test(await A.textContent('.sdstage')));

  check('no name and no text went to the server in the clear', !ours.some((x) => x.includes(SECRET) || /Plan\.docx|Talk\.pptx|Costs new|Form signed|converted dot|"Work"/.test(x)));
} catch (e) { ok = false; console.log('FAILED', e.message.split('\n').slice(0, 8).join('\n'), e.stack.match(/disk-apps\.mjs:\d+/g)?.join(' ')); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: '/tmp/e2e/disk-apps/failed.png' }).catch(() => {}); }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
