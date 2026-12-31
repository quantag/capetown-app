// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: the code editor. A new file, colours by the name, the keys of a computer, find, tabs, files in and
// out with their line ends, writing back into a file of the computer, what is kept, and the row of signs on a phone.
// Names, line ends and languages are tested without a browser in apps/web/test/code.test.ts.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, v, v ? '' : more ?? ''); if (!v) ok = false; };
const s = Date.now();
// The browser's own file windows cannot be pressed by a test: without them the editor uses a plain file input.
const plain = () => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; };
const mk = async (email, opts) => {
  const c = await b.newContext(opts); await c.addInitScript(plain);
  const p = await c.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.asked = []; p.on('request', (r) => p.asked.push(r.url()));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-development]'); await p.click('button[name=tool-code]'); await p.waitForSelector('.cdshelf');
};
const text = (p) => p.$$eval('.cdhost .cm-line', (l) => l.map((x) => x.textContent).join('\n'));
const lang = (p) => p.getAttribute('.cdwin', 'data-lang');
const tabs = (p) => p.$$eval('.cdtab', (l) => l.map((x) => x.dataset.tab));
const menu = async (p, which, label) => { await p.click(`button[name=code-${which}]`); await p.click(`.cdmenu button:text-is("${label}")`); };
const files = async (p, press, list) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), press()]); await fc.setFiles(list); };
const named = async (p, name) => { await p.fill('input[name=code-newname]', name); await p.keyboard.press('Enter'); await p.waitForSelector(`.cdwin[data-codeopen="${name}"]`); };
try {
  const A = await mk(`cda${s}@x.com`, { viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
  // The store of the files alone comes with the other documents' stores when the devices sync (lib/tools/sync.ts); it brings no editor along.
  check('nothing of the editor is downloaded before it is opened', !A.asked.some((u) => /codemirror|lezer|\/ui\/Code|lib\/code\/(?!store\.ts)/.test(u)), A.asked.filter((u) => /codemirror|lezer|\/ui\/Code|lib\/code\/(?!store\.ts)/.test(u)).slice(0, 3));
  await tool(A);
  check('the list starts empty', (await A.$$('[data-code]')).length === 0);

  // A new file gets its name first; the name chooses the colours.
  await A.click('button[name=code-new]'); await A.waitForSelector('.cdwin');
  check('a new file asks for its name', await A.inputValue('input[name=code-newname]') === 'untitled.txt' && await lang(A) === 'text');
  await named(A, 'hello.py');
  check('the name chooses the language', await lang(A) === 'py' && (await tabs(A)).join() === 'hello.py');
  await A.click('.cdhost .cm-content'); await A.keyboard.type('def f(x):\nreturn [x, "a"]\n');
  await A.waitForSelector('.cdhost .tok-keyword');
  check('the next line is indented by itself, and brackets close themselves', await text(A) === 'def f(x):\n    return [x, "a"]\n    ', JSON.stringify(await text(A)));
  check('code is coloured', (await A.textContent('.cdhost .tok-keyword')) === 'def' && (await A.textContent('.cdhost .tok-string')) === '"a"');
  check('the cursor is told', (await A.textContent('[data-at]')) === 'Line 3, column 5');
  check('Python gets four spaces', (await A.textContent('button[name=code-indent]')) === '4 spaces');

  // Undo, redo, find, Escape.
  await A.keyboard.type('zzz'); await A.click('button[name=code-undo]');
  check('undo', !(await text(A)).includes('zzz'));
  await A.click('button[name=code-redo]'); check('redo', (await text(A)).includes('zzz'));
  await A.keyboard.press('Control+z');
  await A.keyboard.press('Control+f'); await A.waitForSelector('.cdhost .cm-search');
  await A.keyboard.type('return'); check('find marks what it finds', (await A.$$('.cdhost .cm-searchMatch')).length === 1);
  await A.keyboard.press('Escape');
  check('Escape closes the search line only', !(await A.$('.cdhost .cm-search')) && await A.isVisible('.cdwin'));
  await A.click('.cdhost .cm-content'); await A.keyboard.press('Escape'); await A.waitForTimeout(150);
  check('Escape in the text does not close the window', await A.isVisible('.cdwin'));
  await A.click('button[name=code-about]'); await A.keyboard.press('Escape');
  check('Escape closes the help only', !(await A.$('.shabout')) && await A.isVisible('.cdwin'));
  await A.click('button[name=code-find]'); await A.waitForSelector('.cdhost .cm-search'); await A.click('button[name=code-find]');
  check('the find button opens and closes the search line', !(await A.$('.cdhost .cm-search')));

  // Looks: long lines, language by hand, indenting.
  check('long lines are folded at first', await A.$('.cdhost .cm-lineWrapping') !== null);
  await A.click('button[name=code-wrap]'); check('or run on', await A.$('.cdhost .cm-lineWrapping') === null);
  await A.click('button[name=code-wrap]');
  await menu(A, 'lang', 'JavaScript'); check('a language chosen by hand', await lang(A) === 'js' && (await A.textContent('button[name=code-lang]')) === 'JavaScript');
  await menu(A, 'lang', "By the file's name"); check('and back to the name', await lang(A) === 'py');
  await menu(A, 'indent', 'Tabs'); await A.click('.cdhost .cm-content'); await A.keyboard.press('Control+End'); await A.keyboard.press('Enter'); await A.keyboard.press('Tab'); await A.keyboard.type('x');
  check('Tab indents with what was chosen', (await text(A)).endsWith('\tx'), JSON.stringify(await text(A)));
  await menu(A, 'indent', '4 spaces');

  // Files from the device: several at once, Windows line ends, and what is no text.
  await files(A, () => menu(A, 'more', 'Open files'), [
    { name: 'win.js', mimeType: 'text/javascript', buffer: Buffer.from('const a = 1;\r\nlet b = "two";\r\n') },
    { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{\n  "a": [1, 2]\n}\n') },
    { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]) },
  ]);
  await A.waitForSelector('.cdwin[data-codeopen="data.json"]');
  check('the files open as tabs, the last one in front', (await tabs(A)).join() === 'hello.py,win.js,data.json' && await lang(A) === 'json');
  check('a picture is refused by name', /"photo.png" is not a text file/.test(await A.textContent('.shfoot')));
  await A.click('.shfoot button.link');
  await A.click('.cdtab[data-tab="win.js"] button[name=code-tab]'); await A.waitForSelector('.cdwin[data-codeopen="win.js"]'); await A.waitForSelector('.cdhost .tok-keyword');
  check('a tab shows its own file', await text(A) === 'const a = 1;\nlet b = "two";\n' && await lang(A) === 'js');
  await A.click('.cdhost .cm-content'); await A.keyboard.press('Control+End'); await A.keyboard.type('b = 3;');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=code-save]')]);
  check('Save makes a file with its name and its Windows line ends', dl.suggestedFilename() === 'win.js' && readFileSync(await dl.path(), 'utf8') === 'const a = 1;\r\nlet b = "two";\r\nb = 3;');
  await A.click('.cdtab[data-tab="hello.py"] button[name=code-tab]'); await A.waitForSelector('.cdwin[data-codeopen="hello.py"]');
  await A.keyboard.press('Control+z');
  check('every file has its own steps back', !(await text(A)).endsWith('\tx') && (await text(A)).startsWith('def f(x):'));
  const [dl2] = await Promise.all([A.waitForEvent('download'), A.keyboard.press('Control+s')]);
  check('Ctrl+S saves too', dl2.suggestedFilename() === 'hello.py');

  // Kept on the device: after a reload the files are in the list with what was typed.
  await A.waitForSelector('[data-kept=yes]'); await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('the list has the files', (await A.$$eval('[data-code]', (l) => l.map((x) => x.dataset.code))).sort().join() === 'data.json,hello.py,win.js');
  await A.click('[data-code="win.js"] button[name=code-item]'); await A.waitForSelector('.cdwin');
  check('kept after a reload', await text(A) === 'const a = 1;\nlet b = "two";\nb = 3;');
  const [dl3] = await Promise.all([A.waitForEvent('download'), menu(A, 'more', 'Save as a file')]);
  check('the line ends are remembered over a reload', readFileSync(await dl3.path(), 'utf8') === 'const a = 1;\r\nlet b = "two";\r\nb = 3;');

  // Renaming changes the colours; closing a tab keeps the file; deleting asks.
  await A.click('button[name=code-name]'); await named(A, 'win.md');
  check('a new name, new colours', await lang(A) === 'md' && (await tabs(A)).join() === 'win.md');
  await A.click('.cdtab .cdx'); await A.waitForSelector('.cdshelf'); await A.waitForSelector('[data-code="win.md"]').catch(() => {});
  check('closing the last tab leads to the list, the file stays', (await A.$$('[data-code="win.md"]')).length === 1);
  await A.click('[data-code="win.md"] button[aria-label="Delete win.md"]'); await A.click('button[name=code-delete]'); await A.waitForSelector('[data-code="win.md"]', { state: 'detached' });
  check('deleted', (await A.$$('[data-code]')).length === 2);

  // Chrome on a computer: a file opened with the browser's own window is written back into itself.
  await A.evaluate(() => {
    window.__disk = { 'conf.yml': 'a: 1\n' }; window.__writes = 0;
    const place = (name) => ({ name, getFile: async () => new File([window.__disk[name]], name), createWritable: async () => ({ write: async (blob) => { window.__disk[name] = await blob.text(); window.__writes++; }, close: async () => {} }) });
    window.showOpenFilePicker = async () => [place('conf.yml')];
    window.showSaveFilePicker = async (o) => place(`copy of ${o.suggestedName}`);
  });
  await A.click('button[name=code-open]'); await A.waitForSelector('.cdwin[data-codeopen="conf.yml"]');
  check('opened from its place', await text(A) === 'a: 1\n' && /Saved in conf.yml/.test(await A.textContent('.shfoot')));
  await A.click('.cdhost .cm-content'); await A.keyboard.press('Control+End'); await A.keyboard.type('b: 2');
  check('a change is told', /Changed since it was saved into conf.yml/.test(await A.textContent('.shfoot')));
  await A.keyboard.press('Control+s'); await A.waitForFunction(() => window.__writes === 1);
  check('Ctrl+S writes into the very file', await A.evaluate(() => window.__disk['conf.yml']) === 'a: 1\nb: 2' && /Saved in conf.yml/.test(await A.textContent('.shfoot')));
  await menu(A, 'more', 'Save into a folder of this computer…'); await A.waitForSelector('.cdwin[data-codeopen="copy of conf.yml"]');
  check('Save into a folder writes there and follows that file', await A.evaluate(() => window.__disk['copy of conf.yml']) === 'a: 1\nb: 2' && /Saved in copy of conf.yml/.test(await A.textContent('.shfoot')));

  // A phone: the whole screen, and a row with the signs that a phone keyboard hides.
  const P = await mk(`cdp${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await tool(P, true);
  await P.tap('button[name=code-new]'); await P.waitForSelector('.cdwin'); await named(P, 'a.js');
  const box = await P.evaluate(() => { const r = document.querySelector('.cdwin').getBoundingClientRect(); return [r.left, r.width, r.height >= innerHeight - 2]; });
  check('the window is the whole screen', box[0] === 0 && box[1] === 390 && box[2]);
  check('the row of signs is there', await P.isVisible('.cdkeys') && (await P.$$('.cdkeys button')).length > 20);
  await P.tap('.cdhost .cm-content'); await P.keyboard.type('if (a) ');
  await P.tap('.cdkeys button[aria-label="Type {"]'); await P.tap('.cdkeys button[aria-label="Type }"]');
  check('a sign from the row is typed where the cursor is', await text(P) === 'if (a) {}', JSON.stringify(await text(P)));
  await P.tap('.cdkeys button[aria-label="Left"]'); await P.keyboard.type('x');
  check('the arrows of the row move the cursor', await text(P) === 'if (a) {x}');
  await P.tap('.cdkeys button[aria-label="Indent"]');
  check('the row indents the line', await text(P) === '  if (a) {x}');
  check('the page is not wider than the phone', await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('the letters are large enough that an iPhone does not enlarge the page', await P.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cdhost .cm-content')).fontSize) >= 16));
  if (process.env.SHOTS) { await P.screenshot({ path: `${process.env.SHOTS}/code-phone.png` }); await A.screenshot({ path: `${process.env.SHOTS}/code-desktop.png` }); }
} catch (e) { ok = false; console.log('FAILED', e.message.split('\n').slice(0, 6).join('\n')); }
check('no errors in the page', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
