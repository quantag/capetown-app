// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Documents. Writing with the keys and the buttons, lists, a table, a link, a picture, what is kept,
// Word and OpenDocument files out and in again, files from LibreOffice, what a pasted page may bring, printing,
// sending to a chat, and a phone. The files themselves are tested without a browser in apps/web/test/paper.test.ts.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const here = dirname(fileURLToPath(import.meta.url)), fixtures = join(here, '..', 'apps', 'web', 'test', 'fixtures');
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, v, v ? '' : more); if (!v) ok = false; };
const s = Date.now();
const mk = async (email, opts) => { const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-productivity]'); await p.click('button[name=tool-docs]'); await p.waitForSelector('.ppshelf');
};
const doc = (p) => p.evaluate(() => window.__paper.state.doc.toJSON());
const flat = async (p) => JSON.stringify(await doc(p));
const more = async (p, id) => { await p.click('button[name=paper-more]'); await p.click(`.ppmenu button[name=paper-${id}]`); };
const table = async (p, id) => { await p.click('button[name=paper-table]'); await p.click(`.ppmenu button[name=paper-${id}]`); };
const saved = async (p, id) => { const [d] = await Promise.all([p.waitForEvent('download'), more(p, id)]); return { name: d.suggestedFilename(), path: await d.path() }; };
const openFile = async (p, file) => { await p.setInputFiles('input[name=paper-file]', file); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==', 'base64');
mkdirSync('/tmp/e2e', { recursive: true });
try {
  const A = await mk(`ppa${s}@x.com`, { viewport: { width: 1280, height: 860 }, locale: 'en-US', acceptDownloads: true });
  await tool(A);
  await A.click('button[name=paper-new]'); await A.waitForSelector('.pppage');

  // Writing with the keys.
  await A.click('button[name=paper-block]'); await A.click('button[name=paper-block-h1]');
  await A.keyboard.type('Trip to Lisbon'); await A.keyboard.press('Enter');
  check('Enter after a heading goes on as text', await A.textContent('button[name=paper-block]') === 'Text');
  await A.keyboard.type('We leave on '); await A.keyboard.press('Control+b'); await A.keyboard.type('Friday'); await A.keyboard.press('Control+b'); await A.keyboard.type(' at ');
  await A.click('button[name=paper-italic]'); await A.keyboard.type('nine'); await A.click('button[name=paper-italic]'); await A.keyboard.type('.');
  check('bold by the keys, italic by the button', (await flat(A)).includes('{"type":"text","marks":[{"type":"strong"}],"text":"Friday"}') && (await flat(A)).includes('{"type":"text","marks":[{"type":"em"}],"text":"nine"}'));
  check('the button shows what the cursor stands in', await A.getAttribute('button[name=paper-bold]', 'aria-pressed') !== 'true');
  await A.keyboard.press('Control+z');
  check('Ctrl+Z takes a step back', !(await A.textContent('.pppage')).endsWith('nine.'));
  await A.keyboard.press('Control+Shift+z');
  check('and forth again', (await A.textContent('.pppage')).endsWith('nine.'));

  // Looks for selected words.
  await A.keyboard.press('Shift+Home');
  await A.click('button[name=paper-color]'); await A.click('button[name=paper-color-c0392b]');
  await A.click('button[name=paper-back-colour]'); await A.click('button[name=paper-back-fff2a8]');
  await A.click('button[name=paper-size]'); await A.click('button[name=paper-size-14]');
  await A.click('button[name=paper-align]'); await A.click('button[name=paper-align-center]');
  let f = await flat(A);
  check('colour, marker, size and alignment', f.includes('"color","attrs":{"c":"#c0392b"}') && f.includes('"back","attrs":{"c":"#fff2a8"}') && f.includes('"size","attrs":{"pt":14}') && f.includes('"paragraph","attrs":{"align":"center"}'));
  check('the page shows them', await A.evaluate(() => { const p = document.querySelectorAll('.pppage p')[0], sp = p.querySelector('span[style*="color"]'); return getComputedStyle(p).textAlign === 'center' && getComputedStyle(sp).color === 'rgb(192, 57, 43)'; }));
  await A.click('button[name=paper-color]'); await A.click('button[name=paper-color-none]'); await more(A, 'clear');
  check('the looks can be taken away again', !(await flat(A)).includes('"marks"'));
  await A.keyboard.press('Control+z'); await A.keyboard.press('Control+z');
  await A.keyboard.press('End'); await A.keyboard.press('Enter');
  await A.click('button[name=paper-align]'); await A.click('button[name=paper-align-left]');

  // Lists.
  await A.click('button[name=paper-bullets]'); await A.keyboard.type('passport'); await A.keyboard.press('Enter'); await A.keyboard.type('tickets'); await A.keyboard.press('Enter');
  await A.keyboard.press('Tab'); await A.keyboard.type('train'); await A.keyboard.press('Enter'); await A.keyboard.press('Enter'); await A.keyboard.press('Enter');
  check('a list, a list inside it with Tab, and out of it with Enter', await A.evaluate(() => document.querySelectorAll('.pppage > ul > li').length === 2 && document.querySelectorAll('.pppage ul ul li').length === 1) && await A.getAttribute('button[name=paper-bullets]', 'aria-pressed') !== 'true');
  await A.click('button[name=paper-numbers]'); await A.keyboard.type('first'); await A.keyboard.press('Enter'); await A.keyboard.type('second');
  check('a numbered list', await A.evaluate(() => document.querySelectorAll('.pppage > ol > li').length === 2));
  await A.click('button[name=paper-bullets]');
  check('one kind of list becomes the other', await A.evaluate(() => !document.querySelector('.pppage > ol') && document.querySelectorAll('.pppage > ul').length === 2));
  await A.click('button[name=paper-numbers]'); await A.keyboard.press('Enter'); await A.keyboard.press('Enter');

  // A table.
  await table(A, 'table-2x3');
  for (const c of ['What', 'Who', 'Sum', 'Flight', 'Ana']) { await A.keyboard.type(c); await A.keyboard.press('Tab'); }
  await A.keyboard.type('240');
  check('a table, filled with Tab from cell to cell', await A.evaluate(() => [...document.querySelectorAll('.pppage td')].map((x) => x.textContent).join() === 'What,Who,Sum,Flight,Ana,240'));
  await A.keyboard.press('Tab'); await A.keyboard.type('Total');
  check('Tab in the last cell begins a new row', await A.evaluate(() => document.querySelectorAll('.pppage tr').length === 3 && document.querySelector('.pppage tr:last-child td').textContent === 'Total'));
  await table(A, 'row-below'); await table(A, 'row-delete');
  await A.keyboard.press('Shift+ArrowRight');
  await table(A, 'merge');
  check('a row more and less, and two cells joined', await A.evaluate(() => document.querySelectorAll('.pppage tr').length === 3 && document.querySelector('.pppage tr:last-child td').colSpan === 2));
  await A.click('.pppage tr:first-child td'); await table(A, 'head');
  check('a heading row', await A.evaluate(() => document.querySelectorAll('.pppage tr:first-child th').length === 3));
  await A.click('button[name=paper-table]');
  check('inside a table the button changes it and offers no second one', !(await A.$('.ppgrid')) && await A.isVisible('button[name=paper-row-above]'));
  await A.keyboard.press('Escape');
  check('Escape closes the menu only', !(await A.$('.ppmenu')) && await A.isVisible('.pppage'));
  await A.keyboard.press('Control+End'); await A.keyboard.press('Control+Enter'); await A.keyboard.type('See ');

  // A link: only to the web or to mail.
  await A.click('button[name=paper-link]'); await A.fill('input[name=paper-href]', 'javascript:alert(1)');
  check('a link that would run something is refused', await A.isDisabled('button[name=paper-href-ok]'));
  await A.fill('input[name=paper-href]', 'example.com/plan'); await A.click('button[name=paper-href-ok]');
  check('an address gets https:// and is written as a link', await A.evaluate(() => { const a = document.querySelector('.pppage a'); return a?.getAttribute('href') === 'https://example.com/plan' && a.textContent === 'https://example.com/plan' && a.rel.includes('noopener'); }));
  await A.keyboard.press('ArrowLeft'); await A.click('button[name=paper-link]');
  check('inside a link its window offers to open or remove it', await A.getAttribute('[data-paper-follow]', 'href') === 'https://example.com/plan' && await A.isVisible('button[name=paper-href-none]'));
  await A.keyboard.press('Escape');
  check('Escape closes that window only', !(await A.$('.pplink')) && await A.isVisible('.pppage'));
  await A.keyboard.press('Control+End'); await A.keyboard.press('Enter');

  // A picture.
  await A.setInputFiles('input[name=paper-picture]', { name: 'dot.png', mimeType: 'image/png', buffer: PNG });
  await A.waitForSelector('.pppage img[src]');
  check('a picture comes in with its own data', await A.evaluate(() => { const im = document.querySelector('.pppage img[src]'); return im.src.startsWith('data:image/png;base64,') && im.width === 64; }));
  await A.click('.pppage img[src]'); await A.click('button[name=paper-image]'); await A.click('.ppmenu button[name="paper-image-0.5"]');
  check('and can be made larger', await A.evaluate(() => document.querySelector('.pppage img[src]').width === 321));
  await A.setInputFiles('input[name=paper-picture]', { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') });
  await A.waitForSelector('.ppfoot .error');
  check('a picture that could run something is refused', /Only pictures/.test(await A.textContent('.ppfoot .error')) && await A.locator('.pppage img[src]').count() === 1);

  // What a page from somewhere may bring when it is pasted.
  await A.keyboard.press('Control+End'); await A.keyboard.press('Enter');
  await A.evaluate(() => {
    const d = new DataTransfer();
    d.setData('text/html', '<h2 onclick="window.__ran=1">Pasted</h2><p style="color: rgb(0, 128, 0)">green <b>bold</b><script>window.__ran=1<\/script><img src="https://example.com/track.png" onerror="window.__ran=1"><iframe src="https://example.com/"></iframe></p><table><tr><td>cell</td></tr></table>');
    document.querySelector('.pppage').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  f = await flat(A);
  check('pasted: the text with its looks and the table come', f.includes('"text":"Pasted"') && f.includes('"color","attrs":{"c":"#008000"}') && f.includes('"text":"cell"'));
  check('pasted: nothing that runs or fetches comes', await A.evaluate(() => !window.__ran && !document.querySelector('.pppage script, .pppage iframe, .pppage [onclick], .pppage img[src^=http]')) && await A.locator('.pppage img[src]').count() === 1);

  // Kept, under its name.
  await A.click('button[name=paper-name]'); await A.fill('input[name=paper-newname]', 'Trip'); await A.keyboard.press('Enter');
  await A.waitForTimeout(900);
  check('the words are counted', /^\d\d words$/.test(await A.textContent('[data-words]')), await A.textContent('[data-words]'));
  const first = await doc(A);
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('the document is in the list after a reload', (await A.getAttribute('.pprow', 'data-paper')) === 'Trip');
  await A.click('button[name=paper-item]'); await A.waitForSelector('.pppage');
  check('with everything in it', JSON.stringify(await doc(A)) === JSON.stringify(first));

  // Printing: a copy of the page on a page of its own.
  await A.evaluate(() => new MutationObserver(() => { const t = document.querySelector('iframe.ppprint')?.contentDocument?.body?.textContent; if (t) window.__printed = t; }).observe(document.body, { childList: true }));
  await more(A, 'print');
  await A.waitForFunction(() => window.__printed);
  check('the print page holds the document', await A.evaluate(() => window.__printed.includes('Trip to Lisbon') && window.__printed.includes('Flight')), await A.evaluate(() => window.__printed.slice(0, 300)));

  // Files out, and in again.
  for (const [id, ext] of [['docx', 'docx'], ['odt', 'odt']]) {
    const file = await saved(A, id);
    check(`saved as ${ext}`, file.name === `Trip.${ext}` && readFileSync(file.path).subarray(0, 2).toString() === 'PK');
    writeFileSync(`/tmp/e2e/Trip.${ext}`, readFileSync(file.path));
    await A.click('button[name=paper-back]'); await openFile(A, `/tmp/e2e/Trip.${ext}`); await A.waitForSelector('.pppage');
    const again = JSON.stringify(await doc(A));
    check(`opened again, the ${ext} file is the same document`, again === JSON.stringify(first), again.slice(0, 3000));
    check(`and nothing is said to be missing (${ext})`, !(await A.$('[data-lost]')) && (await A.getAttribute('.modal.paper', 'data-paperopen')) === 'Trip 2');
    await A.click('button[name=paper-back]'); await A.click('.pprow[data-paper="Trip 2"] button[aria-label^=Delete]'); await A.click('button[name=paper-delete]');
    await A.waitForFunction(() => document.querySelectorAll('.pprow').length === 1);
    await A.click('button[name=paper-item]'); await A.waitForSelector('.pppage');
  }
  await A.click('button[name=paper-back]'); await A.waitForSelector('.pprow');
  check('deleted documents are gone from the list', await A.locator('.pprow').count() === 1);

  // Files that LibreOffice wrote.
  for (const ext of ['docx', 'odt']) {
    await openFile(A, join(fixtures, `writer.${ext}`)); await A.waitForSelector('.pppage');
    const lo = await A.evaluate(() => { const q = (x) => document.querySelector(`.pppage ${x}`); return [q('h1')?.textContent === 'Quarterly report', getComputedStyle(q('h1')).textAlign === 'center', !!q('strong'), !!q('em'), !!q('u'), q('a')?.getAttribute('href') === 'https://example.com/', !!q('ul ul'), !!q('ol'), q('td[colspan="2"]')?.textContent === 'wide', !!q('img[src]')]; });
    check(`a ${ext} file from LibreOffice`, lo.every(Boolean), lo.join());
    await A.click('button[name=paper-back]');
  }
  // Other files.
  await openFile(A, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('one\n\nÜber zwei\n') }); await A.waitForSelector('.pppage');
  check('plain text opens as paragraphs', await A.evaluate(() => [...document.querySelectorAll('.pppage p')].map((x) => x.textContent).join('|') === 'one||Über zwei|') && (await A.getAttribute('.modal.paper', 'data-paperopen')) === 'notes');
  await A.click('button[name=paper-back]');
  await openFile(A, { name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<html><body><h1>Page</h1><p onclick="window.__ran=2">Text<script>window.__ran=2</script><img src=x onerror="window.__ran=2"></p></body></html>') }); await A.waitForSelector('.pppage');
  check('a web page opens as text, and nothing of it runs', await A.evaluate(() => document.querySelector('.pppage h1')?.textContent === 'Page' && !window.__ran && !document.querySelector('.pppage img[src], .pppage script')));
  await A.click('button[name=paper-back]');
  await openFile(A, { name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]) }); await A.waitForSelector('.ppshelf .error');
  check('an old .doc file is refused with words', /old Word/.test(await A.textContent('.ppshelf .error')));
  await openFile(A, { name: 'bad.docx', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004 not a real file') }); await A.waitForFunction(() => /could not be opened/.test(document.querySelector('.ppshelf .error')?.textContent ?? ''));
  check('a broken file is refused with words', true);

  // To a chat, as a file.
  await A.click('.pprow[data-paper="Trip"] button[name=paper-item]'); await A.waitForSelector('.pppage');
  await more(A, 'send'); await A.waitForSelector('.ppsendto');
  await A.click('button[name=paper-kind-odt]'); await A.click('.ppsendto li[data-chat="Saved Messages"]'); await A.click('button[name=paper-send]');
  await A.waitForSelector('.ppsaid');
  check('sent to a chat', /Sent to Saved Messages/.test(await A.textContent('.ppsaid')));
  check('the chat has the file', await A.evaluate(() => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.saved); return !!c && (e.messages?.get?.(c.id) ?? []).some?.((m) => m.file?.name === 'Trip.odt'); }).catch(() => false) || await A.evaluate(async () => { const s = await import('/src/lib/storage.ts'), e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.saved); return (await s.listMessages(c.id)).some((m) => m.file?.name === 'Trip.odt'); }));
  await A.click('.modal.paper > header button[aria-label=Close]');
  check('Close leaves the tool', !(await A.$('.modal.paper')) && !(await A.$('.ppshelf')));

  // A phone.
  const B = await mk(`ppb${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await tool(B, true);
  await B.tap('button[name=paper-new]'); await B.waitForSelector('.pppage');
  await B.tap('.pppage'); await B.keyboard.type('On the phone');
  await B.tap('button[name=paper-bold]'); await B.keyboard.type(' bold');
  check('phone: typing, and a button keeps the cursor in the text', (await flat(B)).includes('{"type":"text","marks":[{"type":"strong"}],"text":" bold"}'));
  check('phone: the page is as wide as the screen and the window fills it', await B.evaluate(() => { const p = document.querySelector('.pppage').getBoundingClientRect(), m = document.querySelector('.modal.paper').getBoundingClientRect(); return p.left === 0 && p.width === innerWidth && m.width === innerWidth && m.height === innerHeight; }));
  await B.tap('button[name=paper-table]'); await B.tap('button[name=paper-table-2x2]');
  check('phone: a table fits the page', await B.evaluate(() => { const t = document.querySelector('.pppage table').getBoundingClientRect(); return t.width <= innerWidth && t.width > 300; }));
  await B.evaluate(() => document.querySelector('.pptools').scrollTo(9999, 0)); await B.tap('button[name=paper-more]');
  check('phone: the menu stays on the screen', await B.evaluate(() => { const m = document.querySelector('.ppmenu').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight; }));
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; }
console.log('errors', errors);
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
