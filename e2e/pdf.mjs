// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: PDFs. Opening a file, a signature written by hand and put on its line, typed words in another alphabet,
// a date, a tick, a drawing, pages turned, moved, deleted and added, the written file read back and looked at dot by
// dot, what is kept on the device, a kept signature, a locked file, sending to a chat, and a phone. Where a mark lands
// in the file for every turn of a page is tested without a browser in apps/web/test/pdf.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { PDFDocument, StandardFonts, degrees, rgb } = createRequire(fileURLToPath(new URL('../apps/web/package.json', import.meta.url)))('@cantoo/pdf-lib');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.PDF_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(12_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-productivity]'); await p.click('button[name=tool-pdf]'); await p.waitForSelector('[data-pdf=list]');
};
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}); };
const choose = async (p, button, file) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click(button)]); await c.setFiles(file); };
const open = async (p, file) => { await choose(p, 'button[name=pdf-open]', file); };
const drawn = (p, n = 0) => p.waitForFunction((i) => document.querySelectorAll('.pfscroll [data-page]')[i]?.dataset.drawn === 'ok', n);
const count = async (p, what) => Number(await p.getAttribute('[data-pdf=open]', `data-${what}`));
const box = async (p, sel) => (await p.locator(sel).first().boundingBox());
/** A line drawn with the mouse through points given as parts of an element's box. */
const stroke = async (p, sel, pts) => { const q = await box(p, sel); await p.mouse.move(q.x + q.width * pts[0][0], q.y + q.height * pts[0][1]); await p.mouse.down(); for (const [x, y] of pts.slice(1)) await p.mouse.move(q.x + q.width * x, q.y + q.height * y, { steps: 6 }); await p.mouse.up(); };
/** Where the selected mark's middle is, as parts of its page. */
const where = (p) => p.evaluate(() => { const m = document.querySelector('.pfmark.on').getBoundingClientRect(), g = document.querySelector('.pfmark.on').closest('[data-page]').getBoundingClientRect(); return { x: (m.left + m.width / 2 - g.left) / g.width, y: (m.top + m.height / 2 - g.top) / g.height, w: m.width / g.width, h: m.height / g.height }; });
/** Drags the selected mark so that its middle comes to a place given as parts of page `n`. */
const dragTo = async (p, n, x, y) => { const m = await box(p, '.pfmark.on'), g = await p.locator('.pfscroll [data-page]').nth(n).boundingBox(); await p.mouse.move(m.x + m.width / 2, m.y + m.height / 2); await p.mouse.down(); await p.mouse.move(g.x + g.width * x, g.y + g.height * y, { steps: 8 }); await p.mouse.up(); };
/** Scrolls so that a height of page `n`, given as a part of it, is in the middle of what is seen: a new thing lands there. */
const aim = (p, n, y) => p.evaluate(([i, f]) => { const sc = document.querySelector('.pfscroll'), g = document.querySelectorAll('.pfscroll [data-page]')[i].getBoundingClientRect(), r = sc.getBoundingClientRect(); sc.scrollTop += g.top + g.height * f - (r.top + r.height / 2); }, [n, y]);
/** How many dots of page `n` are coloured like `rgb` (within 60 of each part) inside a box given as parts of the page. */
const dots = (p, n, at, colour) => p.evaluate(([i, a, c]) => {
  const cv = document.querySelectorAll('.pfscroll [data-page] canvas')[i], g = cv.getContext('2d'), x = Math.floor(a.x * cv.width), y = Math.floor(a.y * cv.height), w = Math.max(1, Math.floor(a.w * cv.width)), h = Math.max(1, Math.floor(a.h * cv.height));
  const d = g.getImageData(x, y, w, h).data; let k = 0;
  for (let j = 0; j < d.length; j += 4) if (Math.abs(d[j] - c[0]) < 60 && Math.abs(d[j + 1] - c[1]) < 60 && Math.abs(d[j + 2] - c[2]) < 60) k++;
  return k;
}, [n, at, colour]);
const around = (w, pad = 0.01) => ({ x: w.x - w.w / 2 - pad, y: w.y - w.h / 2 - pad, w: w.w + pad * 2, h: w.h + pad * 2 });
const saved = async (p) => { await p.click('button[name=pdf-save]'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('button[name=pdf-save-file]')]); return { name: d.suggestedFilename(), path: await d.path() }; };
const BLUE = [26, 63, 168], RED = [192, 38, 28];

mkdirSync('/tmp/e2e', { recursive: true });
// A lease of three pages: plain, one the file itself shows turned, and a small one.
const lease = await (async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  const a = d.addPage([595, 842]); a.drawText('Lease of the boat shed', { x: 60, y: 760, size: 22, font: f }); a.drawText('Signed: ______________________', { x: 60, y: 200, size: 14, font: f });
  const t = d.addPage([842, 595]); t.drawText('Plan, lying on its side in the file', { x: 60, y: 520, size: 16, font: f }); t.setRotation(degrees(90));
  const c = d.addPage([400, 300]); c.drawText('Receipt', { x: 30, y: 250, size: 16, font: f }); c.drawRectangle({ x: 30, y: 30, width: 60, height: 40, color: rgb(0.1, 0.6, 0.2) });
  d.setTitle('Lease'); return Buffer.from(await d.save());
})();
const extra = await (async () => { const d = await PDFDocument.create(); d.addPage([300, 300]).drawText('Annex A', { x: 30, y: 250, size: 16 }); d.addPage([300, 300]).drawText('Annex B', { x: 30, y: 250, size: 16 }); return Buffer.from(await d.save()); })();
const locked = await (async () => { const d = await PDFDocument.load(lease); d.encrypt({ userPassword: 'plum', ownerPassword: 'owner-word' }); return Buffer.from(await d.save()); })();
writeFileSync('/tmp/e2e/pdf-lease.pdf', lease); writeFileSync('/tmp/e2e/pdf-extra.pdf', extra); writeFileSync('/tmp/e2e/pdf-locked.pdf', locked); writeFileSync('/tmp/e2e/pdf-not.pdf', 'This is a letter, not a PDF.');

try {
  const A = await mk(`pdfa${s}@x.com`, { viewport: { width: 1280, height: 860 }, locale: 'en-GB', acceptDownloads: true });
  await tool(A);
  check('the list is empty at first', (await A.locator('[data-pdfrow]').count()) === 0);

  // A file that is not one.
  await open(A, '/tmp/e2e/pdf-not.pdf');
  await A.waitForSelector('.pfshelf .error');
  check('what is not a PDF is said so', /is not a PDF file/.test(await A.textContent('.pfshelf .error')));

  // Opening.
  await open(A, { name: 'Lease of the shed.pdf', mimeType: 'application/pdf', buffer: lease });
  await A.waitForSelector('[data-pdf=open]'); await drawn(A);
  check('the file opens with its three pages', (await count(A, 'pages')) === 3 && (await A.getAttribute('[data-pdf=open]', 'data-pdfname')) === 'Lease of the shed.pdf');
  check('the first page is drawn: its heading is ink on paper', (await dots(A, 0, { x: 0.08, y: 0.07, w: 0.5, h: 0.06 }, [0, 0, 0])) > 200 && (await dots(A, 0, { x: 0.3, y: 0.4, w: 0.2, h: 0.1 }, [0, 0, 0])) === 0);
  check('a page the file shows turned stands upright', await A.evaluate(() => { const q = document.querySelectorAll('.pfscroll [data-page]')[1].getBoundingClientRect(); return q.height > q.width * 1.3; }));
  check('the foot says where one is', /Page 1 of 3/.test(await A.textContent('[data-at]')));
  await shot(A, 'open');

  // A signature.
  await aim(A, 0, 0.7);
  await A.click('button[name=pdf-sign]'); await A.waitForSelector('[data-pdf=sign]');
  check('nothing to put on before something is written', await A.isDisabled('button[name=pdf-sign-use]'));
  await stroke(A, '[data-pad]', [[0.2, 0.7], [0.28, 0.3], [0.34, 0.75], [0.42, 0.35], [0.5, 0.7], [0.62, 0.45], [0.8, 0.6]]);
  await stroke(A, '[data-pad]', [[0.25, 0.82], [0.78, 0.78]]);
  await A.click('button[name=pdf-sign-blue]');
  await shot(A, 'pad');
  await A.click('button[name=pdf-sign-use]');
  await A.waitForSelector('.pfmark.on[data-mark=ink]');
  const first = await where(A);
  check('the signature lands in the middle of what is seen', Math.abs(first.x - 0.5) < 0.05 && Math.abs(first.y - 0.7) < 0.03 && first.w > 0.2 && first.w < 0.45, JSON.stringify(first));
  await dragTo(A, 0, 0.42, 0.74);
  const put = await where(A);
  check('and is dragged to its line', Math.abs(put.x - 0.42) < 0.02 && Math.abs(put.y - 0.74) < 0.02, JSON.stringify(put));
  // The round corner makes it smaller.
  { const g = await box(A, '.pfmark.on [data-grip]'), m = await box(A, '.pfmark.on'); await A.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await A.mouse.down(); await A.mouse.move(m.x + m.width * 0.8, m.y + m.height * 0.8, { steps: 6 }); await A.mouse.up(); }
  const small = await where(A);
  check('the corner changes its size and keeps its middle and its shape', small.w < put.w * 0.8 && Math.abs(small.x - put.x) < 0.01 && Math.abs(small.w / small.h - put.w / put.h) < 0.05 * put.w / put.h, JSON.stringify([put, small]));
  await shot(A, 'signed');

  // Words, in another alphabet; the date; a tick.
  await aim(A, 0, 0.5);
  await A.click('button[name=pdf-text]'); await A.fill('textarea[name=pdf-text]', 'Іван Петренко\nКиїв'); await A.click('button[name=pdf-text-ok]');
  await A.waitForSelector('.pfmark.on[data-mark=text]');
  await dragTo(A, 0, 0.3, 0.5);
  const words = await where(A);
  await A.click('.pfmark.on button[name=pdf-mark-edit]'); await A.waitForSelector('[data-pdf=text]');
  check('the words can be changed', (await A.inputValue('textarea[name=pdf-text]')) === 'Іван Петренко\nКиїв');
  const high = (await box(A, '.pfmark[data-mark=text]')).height;
  await A.selectOption('select[name=pdf-text-size]', '18'); await A.click('button[name=pdf-text-red]'); await A.click('button[name=pdf-text-ok]');
  await A.waitForFunction((h) => document.querySelector('.pfmark[data-mark=text]').getBoundingClientRect().height > h * 1.3, high);
  await aim(A, 0, 0.9);
  await A.click('button[name=pdf-date]'); await A.waitForSelector('.pfmark.on[data-mark=text]');
  check('the date is today\u2019s, as this country writes it', (await A.textContent('.pfmark.on text')) === new Date().toLocaleDateString('en-GB'));
  await dragTo(A, 0, 0.75, 0.9);
  await aim(A, 0, 0.3);
  await A.click('button[name=pdf-tick]'); await A.waitForSelector('.pfmark.on[data-mark=ink]');
  await dragTo(A, 0, 0.8, 0.3);
  const tick = await where(A);
  await A.click('.pfmark.on button[name=pdf-mark-copy]');
  check('one more of a thing', (await count(A, 'marks')) === 5);
  await A.keyboard.press('Delete');
  check('Delete takes the selected thing off', (await count(A, 'marks')) === 4);

  // Drawing on the page.
  await aim(A, 0, 0.45);
  await A.click('button[name=pdf-draw]'); await A.waitForSelector('[data-draw]');
  await A.click('button[name=pdf-pen-red]'); await A.click('button[name=pdf-pen-bold]');
  await stroke(A, '.pfscroll [data-page] >> nth=0', [[0.1, 0.33], [0.2, 0.36], [0.3, 0.33], [0.4, 0.36]]);
  await stroke(A, '.pfscroll [data-page] >> nth=0', [[0.6, 0.6], [0.7, 0.6]]);
  await A.click('button[name=pdf-draw-back]');
  await A.click('button[name=pdf-draw-done]');
  await A.waitForSelector('.pfmark.on[data-mark=ink]');
  const line = await where(A);
  check('a drawing becomes one thing on the page, where it was drawn', (await count(A, 'marks')) === 5 && Math.abs(line.x - 0.25) < 0.02 && Math.abs(line.y - 0.345) < 0.02 && line.w > 0.28 && line.w < 0.34, JSON.stringify(line));
  await A.click('button[name=pdf-draw]'); await stroke(A, '.pfscroll [data-page] >> nth=0', [[0.5, 0.5], [0.6, 0.5]]); await A.keyboard.press('Escape');
  check('Escape gives a drawing up and leaves the file open', (await count(A, 'marks')) === 5 && !(await A.$('[data-draw]')));

  // Back and forth.
  await A.click('button[name=pdf-undo]'); check('Undo', (await count(A, 'marks')) === 4);
  await A.click('button[name=pdf-redo]'); check('Redo', (await count(A, 'marks')) === 5);
  await A.keyboard.press('Control+z'); await A.keyboard.press('Control+y');
  check('and with the keys', (await count(A, 'marks')) === 5);

  // Larger and smaller.
  const wide = (await box(A, '.pfscroll [data-page] >> nth=0')).width;
  await A.click('button[name=pdf-larger]');
  check('larger', Math.abs((await box(A, '.pfscroll [data-page] >> nth=0')).width / wide - 1.25) < 0.01 && (await A.textContent('[data-zoom]')) === '125%');
  await A.click('button[name=pdf-fit]');
  check('and back to the width of the window', Math.abs((await box(A, '.pfscroll [data-page] >> nth=0')).width - wide) < 1);

  // The file, as another program gets it.
  const one = await saved(A);
  const made = await PDFDocument.load(readFileSync(one.path));
  check('the file has the name of the work and its pages', one.name === 'Lease of the shed.pdf' && made.getPageCount() === 3 && made.getPage(1).getRotation().angle === 90 && made.getTitle() === 'Lease');
  check('the foot says it was saved', /Saved as a file/.test(await A.textContent('[data-pdfnote]')));
  await A.click('button[name=pdf-note-ok]');

  // The pages.
  await A.click('button[name=pdf-pages]'); await A.waitForSelector('[data-pdf=pages]');
  await A.waitForFunction(() => document.querySelectorAll('[data-pdf=pages] [data-page][data-drawn=ok]').length === 3);
  await shot(A, 'pages');
  await A.click('[data-thumb="2"] button[name=pdf-page-earlier]');
  await A.click('[data-thumb="2"] button[name=pdf-page-turn]');
  check('a small picture turns with its page', await A.evaluate(() => { const q = document.querySelector('[data-thumb="2"] [data-page]').getBoundingClientRect(); return q.width > q.height * 1.3; }));
  await choose(A, 'button[name=pdf-page-add]', { name: 'Annex.pdf', mimeType: 'application/pdf', buffer: extra });
  await A.waitForFunction(() => document.querySelectorAll('[data-thumb]').length === 5);
  await A.click('[data-thumb="3"] button[name=pdf-page-delete]');
  await A.waitForFunction(() => document.querySelectorAll('[data-thumb]').length === 4);
  check('the first page cannot go earlier, the last not later', (await A.isDisabled('[data-thumb="0"] button[name=pdf-page-earlier]')) && (await A.isDisabled('[data-thumb="3"] button[name=pdf-page-later]')));
  await A.click('[data-thumb="3"] button[name=pdf-page-go]');
  await A.waitForSelector('[data-pdf=pages]', { state: 'detached' });
  await A.waitForFunction(() => /Page 4 of 4/.test(document.querySelector('[data-at]')?.textContent ?? ''));
  check('a press on a small picture leads to its page', true);
  // On the page the person turned, a tick still stands upright, and is dragged the way the hand moves.
  await A.evaluate(() => document.querySelectorAll('.pfscroll [data-page]')[2].scrollIntoView({ block: 'center' }));
  await drawn(A, 2);
  await A.click('button[name=pdf-tick]'); await A.waitForSelector('.pfmark.on[data-mark=ink]');
  const before = await where(A);
  { const m = await box(A, '.pfmark.on'); await A.mouse.move(m.x + m.width / 2, m.y + m.height / 2); await A.mouse.down(); await A.mouse.move(m.x + m.width / 2 + 60, m.y + m.height / 2 + 25, { steps: 5 }); await A.mouse.up(); }
  const after = await where(A), page3 = await box(A, '.pfscroll [data-page] >> nth=2');
  check('on a turned page a thing follows the hand', Math.abs((after.x - before.x) * page3.width - 60) < 2 && Math.abs((after.y - before.y) * page3.height - 25) < 2, JSON.stringify([before, after]));
  check('and stands upright there', await A.evaluate(() => { const m = document.querySelector('.pfmark.on'), sheet = m.closest('.pfsheet'); const a = (t) => { const v = /rotate\((-?\d+)deg\)/.exec(t); return v ? Number(v[1]) : 0; }; return (a(m.style.transform) + a(sheet.style.transform)) % 360 === 0; }));

  const two = await saved(A);
  const mixed = await PDFDocument.load(readFileSync(two.path));
  check('the written file has the pages in their new order, turned', JSON.stringify(mixed.getPages().map((g) => [Math.round(g.getWidth()), g.getRotation().angle])) === JSON.stringify([[595, 0], [400, 0], [842, 180], [300, 0]]), JSON.stringify(mixed.getPages().map((g) => [Math.round(g.getWidth()), g.getRotation().angle])));

  // Back to the list: the work is kept, with everything on it.
  await A.click('button[name=pdf-back]'); await A.waitForSelector('[data-pdfrow="Lease of the shed.pdf"]');
  check('the list has the file with its pages', /4 pages/.test(await A.textContent('[data-pdfrow]')));
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  await A.click('[data-pdfrow] button[name=pdf-item]'); await A.waitForSelector('[data-pdf=open]'); await drawn(A);
  check('after a reload it opens as it was left', (await count(A, 'pages')) === 4 && (await count(A, 'marks')) === 6);
  check('Undo does not reach back before the work was opened again', await A.isDisabled('button[name=pdf-undo]'));
  await A.click('button[name=pdf-back]'); await A.waitForSelector('[data-pdf=list]');

  // The written file, opened like any other: what was put on is in the file itself, where it was put.
  await open(A, { name: 'Signed.pdf', mimeType: 'application/pdf', buffer: readFileSync(one.path) });
  await A.waitForSelector('[data-pdf=open]'); await drawn(A);
  check('the written file opens with no marks of its own to move', (await count(A, 'marks')) === 0 && (await count(A, 'pages')) === 3);
  check('the signature is in the file, in blue, on its line', (await dots(A, 0, around(small), BLUE)) > 150, String(await dots(A, 0, around(small), BLUE)));
  check('and nowhere else', (await dots(A, 0, { x: 0.05, y: 0.55, w: 0.2, h: 0.1 }, BLUE)) === 0);
  check('the words are there in their own letters, in red', (await dots(A, 0, { x: words.x - 0.2, y: words.y - 0.06, w: 0.4, h: 0.12 }, RED)) > 150);
  check('the tick is there, in the colour that was chosen last', (await dots(A, 0, around(tick), RED)) > 20);
  check('the drawing is there, its last line taken back', (await dots(A, 0, around(line), RED)) > 150 && (await dots(A, 0, { x: 0.58, y: 0.58, w: 0.14, h: 0.04 }, RED)) === 0);
  await shot(A, 'reopened');
  // And signed once more with the signature that was kept.
  await A.click('button[name=pdf-sign]'); await A.waitForSelector('button[name=pdf-sign-kept]');
  check('the signature was kept for the next time', (await A.locator('button[name=pdf-sign-kept]').count()) === 1);
  await A.click('button[name=pdf-sign-kept]'); await A.waitForSelector('.pfmark.on[data-mark=ink]');
  check('and goes on the page with one press', (await count(A, 'marks')) === 1);

  // Into a chat.
  await A.click('button[name=pdf-save]'); await A.click('button[name=pdf-save-send]'); await A.waitForSelector('[data-pdf=send]');
  await A.click('[data-pdf=send] li[data-chat="Saved Messages"]'); await A.click('button[name=pdf-send]');
  await A.waitForFunction(() => /Sent to Saved Messages/.test(document.querySelector('[data-pdfnote]')?.textContent ?? ''), null, { timeout: 20_000 });
  check('the PDF goes to a chat', true);

  // Renaming, and forgetting a signature.
  await A.click('button[name=pdf-name]'); await A.fill('input[name=pdf-newname]', 'Signed lease'); await A.keyboard.press('Enter');
  await A.waitForSelector('[data-pdfname="Signed lease.pdf"]');
  await A.click('button[name=pdf-sign]'); await A.click('button[name=pdf-sign-drop]'); await A.waitForSelector('button[name=pdf-sign-kept]', { state: 'detached' });
  await A.click('[data-pdf=sign] button[aria-label=Close]');
  await A.click('button[name=pdf-back]'); await A.waitForSelector('[data-pdfrow="Signed lease.pdf"]');
  check('a new name is kept', true);
  await A.click('[data-pdfrow="Signed lease.pdf"] button[aria-label^=Delete]'); await A.click('button[name=pdf-delete]');
  await A.waitForSelector('[data-pdfrow="Signed lease.pdf"]', { state: 'detached' });
  check('a PDF is taken off the list, the other stays', (await A.locator('[data-pdfrow]').count()) === 1);
  // The chat got a file that another program reads.
  check('the chat has the file', await A.evaluate(async () => { const st = await import('/src/lib/storage.ts'), e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.saved); return (await st.listMessages(c.id)).some((m) => m.file?.name === 'Signed.pdf' && m.file.size > 1000); }));
  await A.click('.pfshelf button[aria-label=Close]');
  check('Close leaves the tool', !(await A.$('[data-pdf]')));

  // A locked file.
  await A.click('button[name=tool-pdf]'); await A.waitForSelector('[data-pdf=list]');
  await open(A, { name: 'Locked.pdf', mimeType: 'application/pdf', buffer: locked });
  await A.waitForSelector('[data-pdf=password]');
  await A.fill('input[name=pdf-password]', 'pear'); await A.click('button[name=pdf-password-ok]');
  await A.waitForFunction(() => /not the password/.test(document.querySelector('[data-pdf=password]')?.textContent ?? ''));
  check('a wrong password is asked for again', true);
  await A.fill('input[name=pdf-password]', 'plum'); await A.click('button[name=pdf-password-ok]');
  await A.waitForSelector('[data-pdf=open]'); await drawn(A);
  await A.click('button[name=pdf-tick]');
  const free = await PDFDocument.load(readFileSync((await saved(A)).path)).then((d) => d.getPageCount(), (e) => e.message);
  check('with the right one it opens, and the written file is read by another program', free === 3, String(free));
  check('the password is kept nowhere', await A.evaluate(async () => { const dbs = await indexedDB.databases(); for (const { name } of dbs) { const db = await new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); }); for (const st of db.objectStoreNames) { const all = await new Promise((ok) => { const r = db.transaction(st).objectStore(st).getAll(); r.onsuccess = () => ok(r.result); }); if (JSON.stringify(all).includes('plum')) return false; } } return !JSON.stringify({ ...localStorage }).includes('plum'); }));
  await A.click('button[name=pdf-back]'); await A.click('[data-pdfrow="Locked.pdf"] button[name=pdf-item]');
  await A.waitForSelector('[data-pdf=password]');
  check('and is asked for again when the kept file is opened', true);
  await A.click('[data-pdf=password] button.secondary');
  check('giving up leaves the list as it was, with no error', await A.waitForSelector('[data-pdf=password]', { state: 'detached' }).then(async () => !(await A.$('.pfshelf .error'))));
  await A.click('.pfshelf button[aria-label=Close]');

  // A PDF that came in a chat opens in the tool from under its message, and goes back signed.
  await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]'); await A.click('.convlist li:has-text("Saved Messages")');
  await A.click('button[name=pdf-open-chat]');
  await A.waitForSelector('[data-pdffile] [data-pdf=open]'); await drawn(A);
  check('a PDF in a chat opens in PDFs', (await count(A, 'pages')) === 3 && (await A.getAttribute('[data-pdf=open]', 'data-pdfname')) === 'Signed.pdf');
  await A.click('button[name=pdf-cross]'); await A.waitForSelector('.pfmark.on');
  // Holding and dragging inside the window is not a long press on the message under it.
  { const m = await box(A, '.pfmark.on'); await A.mouse.move(m.x + m.width / 2, m.y + m.height / 2); await A.mouse.down(); await A.waitForTimeout(700); await A.mouse.move(m.x + 60, m.y + 30, { steps: 4 }); await A.mouse.up(); }
  check('what is held inside the window does not open the menu of the message', !(await A.$('.menu-backdrop, .msgmenu')));
  await A.click('button[name=pdf-save]'); await A.click('button[name=pdf-save-send]'); await A.click('[data-pdf=send] li[data-chat="Saved Messages"]'); await A.click('button[name=pdf-send]');
  await A.waitForFunction(() => /Sent to Saved Messages/.test(document.querySelector('[data-pdfnote]')?.textContent ?? ''), null, { timeout: 20_000 });
  await A.keyboard.press('Escape');
  await A.waitForSelector('[data-pdffile]', { state: 'detached' });
  // The message is drawn a moment after the window has gone.
  check('Escape closes it, and the chat has the answer', await A.waitForFunction(() => document.querySelectorAll('button[name=pdf-open-chat]').length === 2).then(() => true, () => false));
  await A.context().close();

  // A phone.
  const B = await mk(`pdfb${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', acceptDownloads: true });
  await tool(B, true);
  await open(B, { name: 'Lease.pdf', mimeType: 'application/pdf', buffer: lease });
  await B.waitForSelector('[data-pdf=open]'); await drawn(B);
  check('on a phone the window is the whole screen and the page reaches its edges', await B.evaluate(() => { const w = document.querySelector('.pdfwin').getBoundingClientRect(), g = document.querySelector('.pfscroll [data-page]').getBoundingClientRect(); return w.width === innerWidth && w.height >= innerHeight - 1 && g.width > innerWidth - 16 && g.width <= innerWidth; }));
  await B.click('button[name=pdf-sign]'); await B.waitForSelector('[data-pad]');
  // A finger: touches, not a mouse.
  const pad = await box(B, '[data-pad]');
  const cdp = await B.context().newCDPSession(B);
  const touch = async (pts) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] }); for (const [x, y] of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await touch([[0.2, 0.7], [0.3, 0.3], [0.4, 0.7], [0.5, 0.35], [0.6, 0.65], [0.8, 0.5]].map(([x, y]) => [pad.x + pad.width * x, pad.y + pad.height * y]));
  await B.waitForFunction(() => !document.querySelector('button[name=pdf-sign-use]').disabled);
  check('a finger writes the signature', true);
  await shot(B, 'phone-pad');
  await B.click('button[name=pdf-sign-use]'); await B.waitForSelector('.pfmark.on[data-mark=ink]');
  const m0 = await where(B), mb = await box(B, '.pfmark.on'), top0 = await B.evaluate(() => document.querySelector('.pfscroll').scrollTop);
  await touch([[mb.x + mb.width / 2, mb.y + mb.height / 2], [mb.x + mb.width / 2 + 20, mb.y + mb.height / 2 + 40], [mb.x + mb.width / 2 + 40, mb.y + mb.height / 2 + 90]]);
  const m1 = await where(B);
  check('a finger drags it, and the page does not scroll away under it', m1.y > m0.y + 0.08 && m1.x > m0.x + 0.05 && (await B.evaluate(() => document.querySelector('.pfscroll').scrollTop)) === top0, JSON.stringify([m0, m1]));
  await shot(B, 'phone-signed');
  check('the bar of the selected thing is on the screen', await B.evaluate(() => { const q = document.querySelector('.pfbar').getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth; }));
  check('nothing sideways', await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Two fingers make the page larger.
  const sc = await box(B, '.pfscroll');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sc.x + 150, y: sc.y + 150, id: 1 }, { x: sc.x + 230, y: sc.y + 150, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sc.x + 110, y: sc.y + 150, id: 1 }, { x: sc.x + 270, y: sc.y + 150, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await B.waitForFunction(() => document.querySelector('[data-zoom]').textContent === '200%');
  check('two fingers make the pages larger, and they can be moved sideways then', await B.evaluate(() => { const q = document.querySelector('.pfscroll'); return q.scrollWidth > q.clientWidth * 1.8; }));
  await B.click('button[name=pdf-fit]');
  // Drawing with a finger. The iPhone does not keep to touch-action over the drawing field, so the style is switched off
  // here: the page must stay where it is all the same. Two fingers move and size it, and leave no line behind.
  const off = await B.addStyleTag({ content: '* { touch-action: auto !important; }' });
  const place = () => B.evaluate(() => { const q = document.querySelector('.pfscroll'), g = q.querySelector('[data-page]').getBoundingClientRect(); return { top: Math.round(q.scrollTop), left: Math.round(q.scrollLeft), wide: g.width, y: g.top, lines: [...document.querySelectorAll('[data-draw] path')].map((x) => (x.getAttribute('d').match(/M/g) ?? []).length).reduce((a, n) => a + n, 0) }; });
  const slow = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) }); await B.waitForTimeout(16); };
  const drawn1 = async (a, z) => { await slow('touchStart', [a]); for (let i = 1; i <= 12; i++) await slow('touchMove', [[a[0] + (z[0] - a[0]) * i / 12, a[1] + (z[1] - a[1]) * i / 12]]); await slow('touchEnd', []); await B.waitForTimeout(250); };
  await B.evaluate(() => { document.querySelector('.pfscroll').scrollTop = 120; }); await B.waitForTimeout(150);
  const free0 = await place(); await drawn1([200, 600], [200, 420]); const free1 = await place();
  check('without drawing a finger scrolls the pages', free1.top > free0.top + 60, JSON.stringify([free0, free1]));
  await B.click('button[name=pdf-draw]'); await B.waitForSelector('[data-draw]');
  const d0 = await place(); await drawn1([200, 560], [180, 360]); const d1 = await place();
  check('while drawing one finger draws and scrolls nothing', d1.top === d0.top && d1.left === d0.left && d1.lines === d0.lines + 1, JSON.stringify([d0, d1]));
  await drawn1([1, 560], [1, 360]); check('nor does it beside the page', (await place()).top === d0.top);
  // Two fingers up the page together, the first one a moment earlier.
  await slow('touchStart', [[120, 560]]); await slow('touchStart', [[120, 560], [260, 560]]);
  for (let i = 1; i <= 10; i++) await slow('touchMove', [[120, 560 - i * 10], [260, 560 - i * 10]]);
  await slow('touchEnd', []); await B.waitForTimeout(300);
  const d2 = await place();
  check('two fingers move the page while drawing', Math.abs(d2.top - d1.top - 100) < 12 && Math.abs(d2.wide - d1.wide) < 1, JSON.stringify([d1, d2]));
  await slow('touchStart', [[150, 500]]); await slow('touchStart', [[150, 500], [250, 500]]);
  for (let i = 1; i <= 10; i++) await slow('touchMove', [[150 - i * 5, 500], [250 + i * 5, 500]]);
  await slow('touchEnd', []); await B.waitForTimeout(400);
  const d3 = await place();
  check('and size it', d3.wide > d2.wide * 1.7, JSON.stringify([d2, d3]));
  check('and leave no line', d3.lines === (await place()).lines && d3.lines <= d1.lines + 1, JSON.stringify([d1, d3]));
  await drawn1([200, 560], [160, 400]); check('then one finger draws again', (await place()).lines === d3.lines + 1 && (await place()).top === d3.top);
  await shot(B, 'phone-draw');
  await B.click('button[name=pdf-draw-cancel]'); await B.click('button[name=pdf-fit]');
  await off.evaluate((x) => x.remove());
  await B.click('button[name=pdf-pages]'); await B.waitForSelector('[data-pdf=pages]');
  check('the pages fit a phone', await B.evaluate(() => { const q = document.querySelector('[data-pdf=pages]').getBoundingClientRect(); return q.right <= innerWidth && [...document.querySelectorAll('.pfthumbacts')].every((x) => x.getBoundingClientRect().right <= innerWidth); }));
  await shot(B, 'phone-pages');
  await B.context().close();

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; }
await b.close();
console.log(ok ? 'PDF PASSED' : 'PDF FAILED');
process.exit(ok ? 0 : 1);
