// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the spreadsheet. The list of sheets, typing with the keys of a computer, formulas built by pressing
// cells, looks, Undo, copying in and out, rows and columns, CSV files, what is kept, and taps on a phone.
// The formulas themselves are tested without a browser in apps/web/test/sheet.test.ts.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-productivity]'); await p.click('button[name=tool-sheet]'); await p.waitForSelector('.shshelf');
};
const cell = (p, k) => p.textContent(`.shc[data-k=${k}]`);
const raw = async (p, k) => { await p.click(`.shc[data-k=${k}]`); return p.inputValue('input[name=sheet-bar]'); };
const line = async (p, ...cells) => { for (const c of cells) { await p.keyboard.type(c); await p.keyboard.press('Tab'); } };
const more = async (p, label) => { await p.click('button[name=sheet-more]'); await p.click(`.shmenu button:has-text("${label}")`); };
try {
  const A = await mk(`sha${s}@x.com`, { viewport: { width: 1280, height: 800 }, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await tool(A);
  await A.click('button[name=sheet-new]'); await A.waitForSelector('.shgrid');

  // Typing: Tab, Enter, arrows, Escape.
  await line(A, 'Item', 'Count', 'Price', 'Total'); await A.click('.shc[data-k=A2]');
  await line(A, 'Milk', '2', '$1.29'); await A.keyboard.type('=b2*'); await A.click('.shc[data-k=C2]'); await A.keyboard.press('Enter');
  check('a pressed cell is written into the formula', await raw(A, 'D2') === '=b2*C2');
  check('a formula over prices is a price', await cell(A, 'D2') === '$2.58');
  await A.click('.shc[data-k=A3]'); await line(A, 'Bread', '3', '$2');
  await A.keyboard.type('nonsense'); await A.keyboard.press('Escape');
  check('Escape leaves the cell as it was, and the window open', await cell(A, 'D3') === '' && await A.isVisible('.shgrid'));
  await A.click('.shc[data-k=D2]'); await A.keyboard.press('Shift+ArrowDown'); await A.keyboard.press('Control+d');
  check('fill down', await cell(A, 'D3') === '$6.00');
  await A.click('.shc[data-k=D4]'); await A.click('button[name=sheet-sum]');
  check('the sum button', await raw(A, 'D4') === '=SUM(D2:D3)' && await cell(A, 'D4') === '$8.58');
  await A.click('.shc[data-k=B2]'); await A.keyboard.type('4'); await A.keyboard.press('ArrowDown');
  check('a change runs through the sheet', await cell(A, 'D4') === '$11.16' && await A.textContent('[data-at]') === 'B3');
  await A.click('.shc[data-k=B5]'); await A.keyboard.type('=SUM('); await A.hover('.shc[data-k=B2]'); await A.mouse.down(); await A.hover('.shc[data-k=B3]'); await A.mouse.up(); await A.keyboard.press('Enter');
  check('a pulled block is written into the formula', await cell(A, 'B5') === '7');
  await A.dblclick('.shc[data-k=A2]'); await A.keyboard.type('!'); await A.keyboard.press('Enter');
  check('a double click changes the text', await cell(A, 'A2') === 'Milk!');

  // Undo and the looks.
  await A.keyboard.press('Control+z'); check('undo', await cell(A, 'A2') === 'Milk');
  await A.keyboard.press('Control+Shift+z'); check('redo', await cell(A, 'A2') === 'Milk!');
  await A.click('[data-rh="0"]'); await A.click('button[name=sheet-bold]'); await A.click('button[name=sheet-fill]'); await A.click('.shfill.f2');
  check('a whole row gets a look', await A.evaluate(() => { const c = document.querySelector('.shc[data-k=C1]').classList; return c.contains('b') && c.contains('f2'); }));
  await A.click('.shc[data-k=B5]'); await A.click('button[name=sheet-format]'); await A.click('.shmenu button:has-text("Number")');
  check('a number format', await cell(A, 'B5') === '7.00');

  // Escape closes what is on top, one after the other.
  await A.click('button[name=sheet-more]'); await A.keyboard.press('Escape');
  check('Escape closes the menu only', !(await A.isVisible('.shmenu')) && await A.isVisible('.shgrid'));
  await A.click('button[name=sheet-about]'); await A.keyboard.press('Escape');
  check('Escape closes the help only', !(await A.isVisible('.shabout')) && await A.isVisible('.shgrid'));

  // Copying: inside, out and in.
  await A.click('.shc[data-k=D2]'); await A.keyboard.press('Control+c'); await A.click('.shc[data-k=E3]'); await A.keyboard.press('Control+v');
  check('a copied formula moves along', await raw(A, 'E3') === '=C3*D3');
  await A.click('.shc[data-k=A2]'); await A.click('.shc[data-k=B3]', { modifiers: ['Shift'] }); await A.keyboard.press('Control+c');
  check('copied as a table for other programs', await A.evaluate(() => navigator.clipboard.readText()) === 'Milk!\t4\nBread\t3');
  await A.evaluate(() => navigator.clipboard.writeText('x\t1,000\ny\t5%')); await A.click('.shc[data-k=G1]'); await A.keyboard.press('Control+v');
  check('a table from another program', await cell(A, 'G2') === 'y' && await cell(A, 'H1') === '1000' && await cell(A, 'H2') === '5%');
  await A.click('.shc[data-k=G1]'); await A.keyboard.press('Control+x'); await A.click('.shc[data-k=G4]'); await A.keyboard.press('Control+v');
  check('cut and paste', await cell(A, 'G1') === '' && await cell(A, 'G4') === 'x');

  // Rows and columns.
  await A.click('.shc[data-k=A2]'); await more(A, 'Insert row above');
  check('a row put in, formulas follow', await raw(A, 'D5') === '=SUM(D3:D4)' && await cell(A, 'D5') === '$11.16');
  await A.click('.shc[data-k=A2]'); await more(A, 'Delete row 2');
  check('and taken out', await raw(A, 'D4') === '=SUM(D2:D3)');
  const w = await A.locator('.shc[data-k=A1]').boundingBox(), g = await A.locator('[data-resize="0"]').boundingBox();
  await A.mouse.move(g.x + 5, g.y + 9); await A.mouse.down(); await A.mouse.move(g.x + 65, g.y + 9); await A.mouse.up();
  check('a wider column', Math.abs((await A.locator('.shc[data-k=A1]').boundingBox()).width - w.width - 60) < 3);
  await A.click('.shc[data-k=F1]'); await A.keyboard.type('=F1+1'); await A.keyboard.press('Enter'); await A.click('.shc[data-k=F1]');
  check('a mistake is explained', await cell(A, 'F1') === '#CYCLE!' && (await A.textContent('.shfoot')).includes('its own result'));
  await A.keyboard.press('Delete'); check('Delete empties a cell', await cell(A, 'F1') === '');
  await A.click('.shc[data-k=B2]'); await A.click('.shc[data-k=B3]', { modifiers: ['Shift'] });
  check('the sum of what is selected', await A.textContent('[data-sum]') === '7');

  // Name, CSV, keeping.
  await A.click('button[name=sheet-name]'); await A.keyboard.type('Shopping'); await A.keyboard.press('Enter');
  const [dl] = await Promise.all([A.waitForEvent('download'), more(A, 'Save as a CSV file')]);
  const csv = readFileSync(await dl.path(), 'utf8');
  check('the CSV file', dl.suggestedFilename() === 'Shopping.csv' && csv.split('\r\n')[1].startsWith('Milk!,4,1.29,5.16'));
  await A.click('.shc[data-k=A6]'); await A.keyboard.type('not yet entered'); await A.click('.sheet > header button[aria-label=Close]'); await A.waitForSelector('.sheet', { state: 'detached' });
  await A.waitForTimeout(300); await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  await A.click('.shrow[data-sheet=Shopping] .rowbtn'); await A.waitForSelector('.shgrid');
  check('kept after a reload, also the cell being typed', await cell(A, 'D4') === '$11.16' && await cell(A, 'A6') === 'not yet entered');
  check('nothing readable in the store', !(await A.evaluate(async () => { const d = await new Promise((r) => { const q = indexedDB.open('capetown'); q.onsuccess = () => r(q.result); }); const all = await new Promise((r) => { const q = d.transaction('secure').objectStore('secure').getAll(); q.onsuccess = () => r(q.result); }); return all.some((x) => new TextDecoder().decode(x.ct).includes('Shopping')); })));
  await A.click('button[name=sheet-back]'); await A.waitForSelector('.shshelf');
  await A.setInputFiles('input[name=sheet-file]', { name: 'Costs.csv', mimeType: 'text/csv', buffer: Buffer.from('a;1,5\r\nb;2,5\r\n;=B1+B2\r\n') }); await A.waitForSelector('.shgrid');
  check('a CSV file with semicolons', await cell(A, 'B3') === '4' && await A.textContent('.shname') === 'Costs');
  await A.click('button[name=sheet-back]'); await A.waitForSelector('.shrow[data-sheet=Costs]');
  await A.setInputFiles('input[name=sheet-file]', { name: 'Book.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from([0x50, 0x4b, 3, 4, 0]) });
  check('a workbook is refused in words', (await A.textContent('.shshelf .error')).includes('CSV'));
  await A.click('.shrow[data-sheet=Costs] button[title=Delete]'); await A.click('button[name=sheet-delete]'); await A.waitForSelector('.shrow[data-sheet=Costs]', { state: 'detached' });
  check('deleted, the other one stays', await A.locator('.shrow').count() === 1);

  // A phone.
  const P = await mk(`shp${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'de-DE' });
  await tool(P, true); await P.tap('button[name=sheet-new]'); await P.waitForSelector('.shgrid');
  check('fills the screen, nothing cut off', await P.evaluate(() => { const r = document.querySelector('.modal.sheet').getBoundingClientRect(), t = document.querySelector('.shtools'); return r.width === innerWidth && r.height === innerHeight && t.scrollWidth <= t.clientWidth; }));
  await P.tap('.shc[data-k=B2]'); check('a tap selects, without the keyboard', await P.evaluate(() => document.activeElement?.tagName !== 'INPUT') && await P.textContent('[data-at]') === 'B2');
  await P.tap('.shc[data-k=B2]'); await P.keyboard.type('1,5'); await P.keyboard.press('Enter'); await P.keyboard.type('2'); await P.keyboard.press('Enter');
  check('Enter goes on to the next cell', await P.textContent('[data-at]') === 'B4' && await P.evaluate(() => document.activeElement?.name === 'sheet-bar'));
  await P.tap('.shkeys button[aria-label="Type SUM("]'); await P.tap('.shc[data-k=B2]'); await P.tap('.shkeys button[aria-label="Type :"]'); await P.tap('.shc[data-k=B3]');
  check('a formula with taps only', await P.inputValue('input[name=sheet-bar]') === '=SUM(B2:B3');
  await P.tap('button[name=sheet-done]'); check('worked out, with a decimal comma', await cell(P, 'B4') === '3,5');
  await P.tap('.shc[data-k=B2]');
  const h = await P.locator('.shhandle').boundingBox(), cd = await P.context().newCDPSession(P), x = h.x + 22, y = h.y + 22;
  const touch = (type, tx, ty) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: tx, y: ty }] });
  await touch('touchStart', x, y); await touch('touchMove', x + 20, y + 30); await touch('touchMove', x + 40, y + 50); await touch('touchEnd');
  check('the handle selects more', await P.textContent('[data-at]') === 'B2:C4');
  await P.evaluate(() => { document.querySelector('.shgrid').scrollTop = 3000; }); await P.waitForSelector('.shc[data-k=A95]'); await P.tap('button[name=sheet-rows]');
  check('more rows', await P.getAttribute('.shgrid', 'aria-rowcount') === '200');
} catch (e) { ok = false; console.log('FAILED', e.message.split('\n').slice(0, 6).join('\n')); }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
