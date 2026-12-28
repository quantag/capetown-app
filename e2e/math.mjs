// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Math. A line is typed and answered, an equation is solved, a graph is drawn and can be moved, names
// keep their values, a line can be deleted, worksheets are kept and renamed, and all of it works on a phone.
// What each kind of line gives is tested without a browser in apps/web/test/math.test.ts.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '/mnt/project-files/capetown/math';
const b = await chromium.launch();
const errors = [], asked = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const s = Date.now(), W = '.modal.mathlab';
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const mk = async (email, opts) => {
  const p = await (await b.newContext({ deviceScaleFactor: 2, ...opts })).newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
};
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-tools]'); await p.click('button[name=tool-math]'); await p.waitForSelector(`${W}[data-math=ready]`);
};
const cells = (p) => p.locator('[data-cell]').count();
/** Types a line and gives the one-line form of its answers. */
const line = async (p, text) => {
  const n = await cells(p);
  await p.fill('input[name=math-in]', text); await p.keyboard.press('Enter');
  await p.waitForFunction((k) => document.querySelectorAll('[data-cell]').length === k, n + 1);
  return p.locator('[data-cell]').last().locator('.mout > [data-math], .mpair > [data-math]').evaluateAll((l) => l.map((x) => x.getAttribute('data-math')).join(' ; '));
};
const last = (p) => p.locator('[data-cell]').last();
try {
  const A = await mk(`math${s}@x.com`, { viewport: { width: 1280, height: 860 }, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'] });
  A.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(URL)) asked.push(r.url()); });
  await tool(A);
  check('an empty worksheet offers lines to try', (await A.locator('button[name=math-try]').count()) >= 4);
  const before = asked.length;

  check('an equation is solved as it is written', (await line(A, 'x^2 - 5x + 6 = 0')) === '2 ; 3');
  check('a fraction stays exact, with its decimal value beside it', (await line(A, '2/3 + 1/6')) === '5/6' && /0\.8333333333/.test(await last(A).locator('.mabout').textContent()));
  check('the quadratic formula, for letters', (await line(A, 'solve(a x^2 + b x + c = 0, x)')) === '(-b - sqrt(b^2 - 4*a*c))/(2*a) ; (-b + sqrt(b^2 - 4*a*c))/(2*a)');
  check('it is drawn with a fraction line and a root', (await last(A).locator('.mxfrac').count()) === 2 && (await last(A).locator('.mxroot').count()) === 2);
  check('a derivative', (await line(A, 'diff(x^3 sin(x))')) === 'x^3*cos(x) + 3*x^2*sin(x)');
  check('an antiderivative, with its note', (await line(A, 'int(x e^x)')) === 'x*e^x - e^x' && /Plus any constant/.test(await last(A).textContent()));
  check('two equations for two unknowns', (await line(A, 'solve(2x + y = 7, x - y = 2)')) === '3 ; 1');
  check('all answers of a sine, with n', (await line(A, 'sin(x) = 1/2')) === 'pi/6 + 2*pi*n ; 5*pi/6 + 2*pi*n' && /n is any whole number/.test(await last(A).textContent()));
  await shot(A, 'lines');

  // Names.
  check('a name gets a value', (await line(A, 'a = 5')) === '5' && /a\s*=\s*5/.test(await A.textContent('.mnames')));
  check('and keeps it for the lines below', (await line(A, 'a^2 + 1')) === '26');
  check('a function of one\'s own', (await line(A, 'f(x) = x^2 - 4')) === 'x^2 - 4' && (await line(A, 'f(3)')) === '5');
  check('what cannot be worked out says why', (await line(A, '1/0')) === '' && (await last(A).locator('[data-out=error]').textContent()) === 'Division by zero.');

  // A graph: from the button under an answer, and by plot.
  await A.locator('[data-cell]').filter({ hasText: 'f(x) = x^2 - 4' }).first().locator('button[name=math-graph]').click();
  await A.waitForSelector('.mgraph[data-graph=ready]');
  check('Graph under an answer draws it', (await last(A).locator('.msrc code').textContent()) === 'plot(f(x))' && (await A.getAttribute('.mgraph', 'data-curves')) === '1');
  const inked = (p) => p.locator('.mgraph canvas').last().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 1] > 100 && d[i + 2] > 170 && d[i + 3] > 200) n++; return n; });
  check('the curve is on the canvas', (await inked(A)) > 300, String(await inked(A)));
  await line(A, 'plot(sin(x), cos(x), -pi, pi)');
  const G = A.locator('.mgraph').last();
  check('two functions between two edges', (await G.getAttribute('data-curves')) === '2' && /^−3\.1416 3\.1416 /.test(await G.getAttribute('data-view')) && (await G.locator('figcaption span').allTextContents()).join() === 'sin(x),cos(x)');
  await G.scrollIntoViewIfNeeded();
  const box = await G.locator('canvas').boundingBox(), view = () => G.getAttribute('data-view');
  const v0 = await view();
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await A.mouse.down(); await A.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 4 }); await A.mouse.up();
  const v1 = await view();
  check('dragging moves the graph', Number(v1.split(' ')[0].replace('−', '-')) < Number(v0.split(' ')[0].replace('−', '-')) - 0.5, v1);
  await G.locator('button[name=graph-in]').click();
  const width = (v) => { const [x0, x1] = v.split(' ').map((t) => Number(t.replace('−', '-'))); return x1 - x0; };
  check('the plus brings it closer', width(await view()) < width(v1) * 0.8);
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await A.mouse.wheel(0, -300);
  await A.waitForTimeout(100);
  check('and so does the wheel, without scrolling the lines away', width(await view()) < width(v1) * 0.6 && await G.locator('canvas').isVisible());
  await G.locator('button[name=graph-home]').click();
  check('the house shows it as at first', (await view()) === v0);
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  check('pointing at a curve reads a place on it', /^x = .+, y = /.test(await G.locator('[data-spot]').textContent().catch(() => '')));
  await shot(A, 'graph');

  // The lines typed before come back with the arrow, and a line can be put back or deleted.
  await A.focus('input[name=math-in]'); await A.keyboard.press('ArrowUp');
  check('the arrow up brings the last line back', (await A.inputValue('input[name=math-in]')) === 'plot(sin(x), cos(x), -pi, pi)');
  await A.keyboard.press('ArrowDown');
  check('and down gives what was being typed', (await A.inputValue('input[name=math-in]')) === '');
  await A.locator('[data-cell]').filter({ hasText: 'a = 5' }).first().locator('button[name=math-drop]').click();
  await A.waitForSelector(`${W}[data-math=ready]`);
  await A.waitForFunction(() => !document.querySelector('.mnames')?.textContent.includes('a = 5'));
  check('a deleted line is gone, and the lines below are worked out without it', (await A.locator('[data-cell]').filter({ hasText: 'a^2 + 1' }).first().locator('[data-math]').first().getAttribute('data-math')) === 'a^2 + 1');
  await A.locator('[data-cell]').first().locator('button[name=math-copy]').click();
  check('Copy gives the answer as a line', (await A.evaluate(() => navigator.clipboard.readText())) === '[2, 3]');
  await A.click('button[name=math-help]');
  await A.click('button[name=math-example]:has-text("factor(360)")');
  check('an example of the help goes into the field', (await A.inputValue('input[name=math-in]')) === 'factor(360)');
  await A.keyboard.press('Enter');
  await A.waitForSelector('[data-out=factors]');
  check('a number in its primes', (await A.getAttribute('[data-out=factors] [data-math]', 'data-math')) === '2^3*3^2*5');
  check('nothing was asked of any server while working', asked.length === before, asked.slice(before).join());

  // Kept: after a reload the worksheet is there and worked out again.
  const had = await cells(A);
  await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('the worksheet is there after a reload, with its answers', (await cells(A)) === had && (await A.locator('[data-cell]').first().locator('[data-math]').evaluateAll((l) => l.map((x) => x.getAttribute('data-math')).join())) === '2,3');
  check('and the function of one\'s own is known again', (await line(A, 'f(5)')) === '21');

  // Worksheets.
  await A.click('button[name=math-sheets]'); await A.click('button[name=math-new]');
  await A.waitForSelector('button[name=math-try]');
  check('a new worksheet is empty and knows no names of the first', (await cells(A)) === 0 && (await line(A, 'f(5)')) !== '21');
  A.once('dialog', (d) => d.accept('Homework'));
  await A.click('button[name=math-sheets]'); await A.locator('.msrow').first().locator('button[name=math-rename]').click();
  await A.waitForSelector('.msrow[data-sheet=Homework]');
  check('it can be renamed', (await A.locator('.msrow').count()) === 2);
  await shot(A, 'worksheets');
  await A.locator('.msrow[data-sheet="Worksheet 1"] button[name=math-open]').click();
  await A.waitForSelector(`${W}[data-math=ready]`);
  check('the first worksheet opens again with its lines', (await cells(A)) === had + 1);
  A.once('dialog', (d) => d.accept());
  await A.click('button[name=math-sheets]'); await A.locator('.msrow[data-sheet=Homework] button[name=math-delete]').click();
  await A.waitForFunction(() => document.querySelectorAll('.msrow').length === 1);
  check('a worksheet can be deleted', true);
  await A.click('button[name=math-back]');
  A.once('dialog', (d) => d.accept());
  await A.click('button[name=math-clear]');
  await A.waitForSelector('button[name=math-try]');
  check('all lines can be deleted at once', (await cells(A)) === 0);
  await A.click('button[name=math-try]:has-text("plot(sin(x), cos(x))")');
  await A.waitForSelector('.mgraph[data-graph=ready]');
  check('a line to try runs at a press', (await cells(A)) === 1);

  // A phone.
  const P = await mk(`mathp${s}@x.com`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await tool(P, true);
  const m = await P.locator(W).boundingBox();
  check('on a phone the window is the whole screen', m.width === 390 && m.height === 844);
  await P.tap('button[name=math-key]:text-is("√")'); await P.tap('button[name=math-key]:text-is("x")'); await P.tap('button[name=math-key]:text-is(")")');
  check('the row of signs writes into the field', (await P.inputValue('input[name=math-in]')) === 'sqrt(x)');
  await P.fill('input[name=math-in]', 'sqrt(x) = x - 2'); await P.tap('button[name=math-run]');
  await P.waitForSelector('[data-out=roots]');
  check('the arrow button works it out', (await P.getAttribute('[data-out=roots] [data-math]', 'data-math')) === '4');
  await line(P, 'int(1/(x^2 + 2x + 5))'); await line(P, 'A = [1 2; 3 4]'); await line(P, 'inv(A)');
  check('a matrix is drawn as one', (await last(P).locator('.mxmat > span').count()) === 4);
  await line(P, 'plot(x^3 - 3x, -2.5, 2.5)');
  await P.waitForSelector('.mgraph[data-graph=ready]');
  const wide = await P.evaluate(() => document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll('.mcell')].every((c) => c.getBoundingClientRect().right <= 391));
  check('nothing is wider than the phone', wide);
  await shot(P, 'phone');
  check('no errors in the pages', !errors.length, errors.join(' | '));
} catch (e) { console.log('FAILED', e); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
