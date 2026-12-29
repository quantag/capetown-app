// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Office: Slides. Writing in the places of a slide, themes and layouts, shapes, lines and pictures, moving, sizing
// and turning, steps back, the clipboard, the row of slides, presenting, printing, presentation files out and in again,
// sending to a chat, another device, a draft of the public page, and a phone. The files themselves are tested without a
// browser in apps/web/test/slides.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web', 'test', 'fixtures');
const b = await chromium.launch(), errors = [], s = Date.now();
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext({ locale: 'en-US', ...opts })).newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const tool = async (p, phone) => { if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-office]'); await p.click('button[name=tool-slides]'); await p.waitForSelector('.sdshelf'); };
const D = (p) => p.evaluate(() => window.__slides());
const cur = async (p) => Number(await p.getAttribute('.sdthumb.on', 'data-slide')) - 1, now = async (p) => (await D(p)).slides[await cur(p)];
const words = (i) => (i.text ?? []).map((t) => (t.content ?? []).map((n) => n.text ?? '\n').join('')).join('|');
const menu = async (p, which, id) => { await p.click(`button[name=slides-${which}]`); await p.click(`.ppmenu button[name="slides-${id}"]`); };
/** A press in the middle of something on the slide, and how often. */
const mid = async (p, sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const press = async (p, sel, times = 1) => { const [x, y] = await mid(p, sel); for (let i = 0; i < times; i++) await p.mouse.click(x, y, { delay: 5 }); };
const pull = async (p, from, dx, dy) => { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(from[0] + dx / 2, from[1] + dy / 2, { steps: 3 }); await p.mouse.move(from[0] + dx, from[1] + dy, { steps: 3 }); await p.mouse.up(); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==', 'base64');
mkdirSync('/tmp/e2e', { recursive: true });

async function editor() {
  const A = await page({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await signIn(A, `sda${s}\x40x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await tool(A); await A.click('button[name=slides-new]'); await A.waitForSelector('.sdstage');

  // Writing in the places of the layout.
  check('a new presentation has a title slide with two places', (await now(A)).lay === 'title' && await A.locator('.sditem.empty').count() === 2);
  await press(A, '[data-role=title]', 2); await A.waitForSelector('.sditem.editing');
  await A.keyboard.type('Harbour '); await A.keyboard.press('Control+b'); await A.keyboard.type('walk');
  let i = (await now(A)).items[0];
  check('Ctrl+B in a bold title makes the next words thin', !i.bold && i.text[0].content[0].marks?.[0].type === 'strong' && !i.text[0].content[1].marks, JSON.stringify(i));
  await A.keyboard.press('Escape'); check('Escape ends the writing, the window stays', !(await A.$('.editing')) && await A.isVisible('.sdstage'));
  await A.keyboard.press('Escape');
  await press(A, '[data-role=sub]'); await A.keyboard.type('Spring'); await A.keyboard.press('Escape');
  check('typing on a chosen place writes in it', words((await now(A)).items[1]) === 'Spring', words((await now(A)).items[1]));
  await A.keyboard.press('Control+z'); check('Ctrl+Z takes the whole writing back', words((await now(A)).items[1]) === '');
  await A.keyboard.press('Control+y'); check('Ctrl+Y brings it again', words((await now(A)).items[1]) === 'Spring');

  // Slides, layouts, lists, text that has to fit.
  await menu(A, 'add', 'add-text'); check('a new slide comes after this one', (await D(A)).slides.length === 2 && await cur(A) === 1);
  await press(A, '[data-role=body]', 2);
  for (const x of ['Lighthouse', 'Keeper']) { await A.keyboard.type(x); await A.keyboard.press('Enter'); }
  await A.keyboard.press('Tab'); await A.keyboard.type('his dog'); await A.keyboard.press('Escape');
  i = (await now(A)).items[1]; check('a list with an inner level', i.text.map((t) => `${t.attrs.list}${t.attrs.lvl}`).join() === 'bullet0,bullet0,bullet1');
  await A.click('button[name=slides-numbers]'); check('the whole list gets numbers', (await now(A)).items[1].text.every((t) => t.attrs.list === 'number'));
  await A.keyboard.press('Enter'); for (let n = 0; n < 16; n++) { await A.keyboard.press('Enter'); await A.keyboard.type(`Line ${n}`); } await A.keyboard.press('Escape');
  i = (await now(A)).items[1]; check('a text too long for its place is shown smaller', i.fit < 0.9 && i.h === 476 && await A.evaluate(() => { const t = document.querySelector('.sdstage [data-role=body] .svt'); return t.querySelector('.svw').offsetHeight <= t.offsetHeight; }), i.fit);
  await A.keyboard.press('Control+z'); check('and its first size again when that is taken back', !(await now(A)).items[1].fit);
  await menu(A, 'layout', 'layout-two'); check('another layout keeps the words', (await now(A)).lay === 'two' && words((await now(A)).items[1]).startsWith('Lighthouse|Keeper') && (await now(A)).items.length === 3);
  await menu(A, 'theme', 'theme-blue'); check('another theme', (await D(A)).theme === 'blue' && await A.evaluate(() => getComputedStyle(document.querySelector('.sdpage .sv')).backgroundColor === 'rgb(16, 52, 99)'));

  // Shapes: put in, moved, caught, sized, turned, coloured, ordered.
  await menu(A, 'add', 'add-blank'); await menu(A, 'shape', 'shape-rect');
  const k = Number(await A.getAttribute('.sdstage', 'data-k')); i = (await now(A)).items[0];
  await pull(A, await mid(A, '.sdsel'), 120 * k, 63 * k); let j = (await now(A)).items[0];
  check('a shape is moved', Math.abs(j.x - i.x - 120) < 9 && Math.abs(j.y - i.y - 63) < 9, JSON.stringify([i, j]));
  await pull(A, await mid(A, '.sdsel'), -117 * k, -60 * k); j = (await now(A)).items[0];
  check('and catches on the middle of the slide', j.x + j.w / 2 === 640 && j.y + j.h / 2 === 360, JSON.stringify(j));
  await pull(A, await mid(A, '[data-grip=se]'), 90 * k, 50 * k); i = (await now(A)).items[0];
  check('a corner makes it larger, the other corner stays', i.x === j.x && i.y === j.y && Math.abs(i.w - j.w - 90) < 9 && Math.abs(i.h - j.h - 50) < 9, JSON.stringify(i));
  const [cx, cy] = await mid(A, '.sdsel'), [gx, gy] = await mid(A, '[data-grip=turn]'); await pull(A, [gx, gy], cy - gy, cy - gy);
  check('the round grip turns it', (await now(A)).items[0].rot === 90, (await now(A)).items[0].rot);
  await A.keyboard.press('Control+z'); check('one step back undoes one pull', !(await now(A)).items[0].rot && (await now(A)).items[0].w === i.w);
  await menu(A, 'fill', 'fill-c0392b'); await menu(A, 'line', 'line-a2'); await menu(A, 'line', 'lw-6'); i = (await now(A)).items[0];
  check('fill, line and its width', i.fill === '#c0392b' && i.line === 'a2' && i.lw === 6);
  await A.keyboard.press('Enter'); await A.keyboard.type('Go'); await A.keyboard.press('Escape'); check('a shape holds text', words((await now(A)).items[0]) === 'Go');
  await A.keyboard.press('ArrowRight'); await A.keyboard.press('Shift+ArrowDown'); j = (await now(A)).items[0]; check('the arrows move it a little, with Shift a lot', j.x === i.x + 2 && j.y === i.y + 20);
  await menu(A, 'shape', 'shape-lineto'); const l0 = (await now(A)).items[1]; await pull(A, await mid(A, '[data-grip=b]'), 0, 100 * k); const l1 = (await now(A)).items[1];
  check('a line with an arrow, its end pulled', l0.to && l0.h === 0 && Math.abs(l1.h - 100) < 9 && l1.x === l0.x, JSON.stringify(l1));
  check('it is drawn, also when it was flat', await A.evaluate(() => document.querySelector('[data-kind=line] svg').getBoundingClientRect().width > 50));
  await menu(A, 'arrange', 'tail'); check('to the back', (await now(A)).items[0].k === 'line');
  await A.keyboard.press('Control+a'); await menu(A, 'arrange', 'edge-top'); i = (await now(A)).items; check('two line up with each other', i[0].y === i[1].y);

  // Pictures and the clipboard.
  await A.setInputFiles('input[name=slides-picture]', { name: 'dot.png', mimeType: 'image/png', buffer: PNG }); await A.waitForSelector('.sdstage [data-kind=pic] img');
  let d = await D(A); i = (await now(A)).items.at(-1); check('a picture comes in with its own data', d.pics[i.pic].startsWith('data:image/png;base64,') && i.alt === 'dot' && i.w === i.h);
  await A.setInputFiles('input[name=slides-picture]', { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') }); await A.waitForSelector('.ppfoot .error');
  check('one that could run something is refused', /Only pictures/.test(await A.textContent('.ppfoot .error')));
  await A.keyboard.press('Control+c'); await A.keyboard.press('PageUp'); await A.waitForTimeout(100); await A.keyboard.press('Control+v'); d = await D(A);
  check('copied to another slide, with its picture', await cur(A) === 1 && (await now(A)).items.at(-1).k === 'pic' && d.pics[(await now(A)).items.at(-1).pic] === d.pics[i.pic], JSON.stringify((await now(A)).items.map((x) => x.k)));
  await A.evaluate(() => { const c = new DataTransfer(); c.setData('application/x-gatecape-slide', JSON.stringify({ items: [{ k: 'pic', pic: 'e' }, { k: 'box', shape: 'none', pt: 20, text: [{ type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] }], pics: { e: 'https://example.com/spy.png' } })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: c, bubbles: true, cancelable: true })); });
  i = (await now(A)).items.at(-1); check('a made-up clipboard brings no address and nothing that runs', words(i) === 'ok' && !JSON.stringify(await D(A)).includes('javascript') && !JSON.stringify(await D(A)).includes('spy'));
  await A.keyboard.press('Delete'); check('Delete removes what is chosen', words((await now(A)).items.at(-1)) !== 'ok');
  const count = (await now(A)).items.length; await A.click('button[name=slides-text]'); await A.waitForSelector('.editing'); await A.keyboard.press('Escape');
  check('a text box with nothing in it does not stay', (await now(A)).items.length === count && !(await now(A)).items.some((x) => x.k === 'box' && !x.role && !words(x)));

  // The row of slides.
  await menu(A, 'more', 'show-here'); await A.waitForSelector('.sdshow'); await A.keyboard.press('Escape'); await A.waitForSelector('.sdshow', { state: 'detached' });
  const t1 = await mid(A, '[data-slide="1"] .pic'), t3 = await mid(A, '[data-slide="3"] .pic'), ids = (await D(A)).slides.map((x) => x.id);
  await A.mouse.move(...t1); await A.mouse.down(); await A.mouse.move(t1[0], t1[1] + 20, { steps: 3 }); await A.mouse.move(t3[0], t3[1] + 30, { steps: 5 }); await A.mouse.up();
  check('a slide is pulled to the end', (await D(A)).slides.map((x) => x.id).join() === [ids[1], ids[2], ids[0]].join()); await A.keyboard.press('Control+z');
  await A.click('[data-slide="2"] .pic'); await A.click('[data-slide="2"] .sddots'); await A.click('button[name=slides-slide-copy]'); check('a copy of a slide', (await D(A)).slides.length === 4 && await cur(A) === 2);
  await A.click('[data-slide="3"] .sddots'); await A.click('button[name=slides-slide-hide]'); check('a slide is left out', (await D(A)).slides[2].hidden === true && await A.isVisible('.sdthumb.off[data-slide="3"]'));
  await A.fill('textarea[name=slides-notes]', 'Only for me'); check('notes', (await D(A)).slides[2].notes === 'Only for me');
  await A.click('[data-slide="1"] .pic');

  // Presenting.
  await A.click('button[name=slides-show]'); await A.waitForSelector('.sdshow'); const at = () => A.getAttribute('.sdshow', 'data-show');
  check('three of four slides are shown, empty places are not', await A.getAttribute('.sdshow', 'data-of') === '3' && !(await A.textContent('.sdshow')).includes('Subtitle') && !(await A.textContent('.sdshow')).includes('Only for me'));
  await A.keyboard.press('ArrowRight'); const a1 = await at(); await A.keyboard.press('PageUp'); const a2 = await at(); await A.mouse.click(900, 400); const a3 = await at(); await A.mouse.click(60, 400); const a4 = await at();
  check('keys and presses go on and back', [a1, a2, a3, a4].join() === '2,1,2,1', [a1, a2, a3, a4].join());
  await A.keyboard.press('b'); check('B makes the screen black', await A.isVisible('[data-dark]')); await A.keyboard.press('b');
  await A.keyboard.press('End'); await A.keyboard.press(' '); check('after the last slide it says so', await A.isVisible('.sdend'));
  await A.keyboard.press('Escape'); await A.waitForSelector('.sdshow', { state: 'detached' }); check('Escape ends it, at the slide it was at', await cur(A) === 3 && await A.isVisible('.sdstage'));

  // GateCape locks: the show ends, and no key reaches the slides.
  await A.click('button[name=slides-show]'); await A.waitForSelector('.sdshow'); const before = JSON.stringify((await D(A)).slides);
  await A.evaluate(async () => { const l = await import('/src/lib/applock.ts'); await l.enableLock('4711', 0); l.lockNow(); }); await A.waitForSelector('.sdshow', { state: 'detached' });
  await A.keyboard.press('Control+a'); await A.keyboard.press('Delete'); await A.keyboard.press('F5'); await A.keyboard.press('b');
  check('when GateCape locks the show ends and the slides hear no key', !(await A.$('.sdshow')) && JSON.stringify((await D(A)).slides) === before);
  await A.evaluate(async () => { const l = await import('/src/lib/applock.ts'); await l.unlock('4711'); await l.disableLock(); });

  // Kept, under its name.
  await A.click('button[name=slides-name]'); await A.fill('input[name=slides-newname]', 'Walk'); await A.keyboard.press('Enter'); await A.waitForTimeout(900);
  const first = await D(A); await A.reload(); await A.waitForSelector('.sidebar'); await tool(A);
  check('it is in the list after a reload', await A.getAttribute('.pprow', 'data-deck') === 'Walk'); await A.click('button[name=slides-item]'); await A.waitForSelector('.sdstage');
  check('with everything in it', JSON.stringify((await D(A)).slides) === JSON.stringify(first.slides));

  // Printing.
  await A.evaluate(() => { window.__pages = 0; new MutationObserver(() => { const f = document.querySelector('iframe.sdprint'); if (f) { f.contentWindow.print = () => { const x = f.contentDocument; window.__pages = x.querySelectorAll('.sv').length; window.__css = x.querySelector('style').textContent; window.__no = x.documentElement.getAttribute('translate'); window.__pic = [...x.images].every((im) => im.complete && im.naturalWidth > 0); }; } }).observe(document.body, { childList: true }); });
  await menu(A, 'more', 'print'); await A.waitForFunction(() => window.__pages);
  check('every shown slide is a page', await A.evaluate(() => window.__pages === 3 && window.__css.includes('size: 1280px 720px') && window.__css.includes('.svw') && window.__no === 'no' && window.__pic));

  // Files out, and in again.
  const [f] = await Promise.all([A.waitForEvent('download'), menu(A, 'more', 'pptx')]); check('saved as a file', f.suggestedFilename() === 'Walk.pptx'); writeFileSync('/tmp/e2e/Walk.pptx', readFileSync(await f.path()));
  await A.click('button[name=slides-back]'); await A.setInputFiles('input[name=slides-file]', '/tmp/e2e/Walk.pptx'); await A.waitForSelector('.sdstage'); d = await D(A);
  const said = (x) => x.slides.map((q) => [q.lay, q.hidden ?? false, q.notes ?? '', q.items.filter((y) => y.k !== 'box' || words(y) || y.fill).map((y) => `${y.k} ${Math.round(y.x)} ${Math.round(y.w)} ${words(y)}`)]);
  check('opened again it is the same presentation', JSON.stringify(said(d)) === JSON.stringify(said(first)) && d.theme === 'blue' && !(await A.$('[data-lost]')) && d.name === 'Walk 2', JSON.stringify([said(d), said(first)]));
  await A.click('button[name=slides-back]'); await A.setInputFiles('input[name=slides-file]', join(fixtures, 'deck.pptx')); await A.waitForSelector('.sdstage');
  check('a file of another program, and what is missing is said', /charts/.test(await A.textContent('[data-lost]')) && (await D(A)).slides.length === 3 && (await D(A)).slides[1].notes === 'Bring the map');
  await A.click('button[name=slides-back]');
  await A.setInputFiles('input[name=slides-file]', { name: 'old.ppt', mimeType: 'application/vnd.ms-powerpoint', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]) }); await A.waitForSelector('.ppshelf .error'); check('an old file is refused with words', /old kind/.test(await A.textContent('.ppshelf .error')));
  await A.setInputFiles('input[name=slides-file]', { name: 'bad.pptx', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004 no') }); await A.waitForFunction(() => /could not be opened/.test(document.querySelector('.ppshelf .error')?.textContent ?? '')); check('and a broken one', true);
  await A.click('.pprow[data-deck="Walk 2"] button[aria-label^=Delete]'); await A.click('button[name=slides-delete]'); await A.waitForSelector('.pprow[data-deck="Walk 2"]', { state: 'detached' }); check('one is deleted', await A.locator('.pprow').count() === 2);

  // To a chat, as a file.
  await A.click('.pprow[data-deck=Walk] button[name=slides-item]'); await menu(A, 'more', 'send'); check('it asks whether the notes go along, and leaves them out', !(await A.isChecked('input[name=slides-send-own]'))); await A.click('.ppsendto li[data-chat="Saved Messages"]'); await A.click('button[name=slides-send]'); await A.waitForSelector('[data-done]');
  check('sent to a chat', /Sent to Saved Messages/.test(await A.textContent('[data-done]')) && await A.evaluate(async () => { const st = await import('/src/lib/storage.ts'), c = [...globalThis.capetown.conversations.values()].find((x) => x.saved); return (await st.listMessages(c.id)).some((m) => m.file?.name === 'Walk.pptx'); }));

  // Another device of the same person, a phone.
  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await signIn(B, `sda${s}\x40x.com`); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim(); await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  await tool(B, true); check('the presentation is on the other device', await until(() => B.isVisible('.pprow[data-deck=Walk]')));
  await B.tap('.pprow[data-deck=Walk] button[name=slides-item]'); await B.waitForSelector('.sdstage'); check('with its pictures', Object.keys((await D(B)).pics).length === Object.keys(first.pics).length);
  check('it fits the phone, the slides in a row under the stage', await B.evaluate(() => { const r = document.querySelector('.sdrow').getBoundingClientRect(), g = document.querySelector('.sdpage').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.top >= g.bottom && r.bottom <= innerHeight && g.left >= 0 && g.right <= innerWidth; }));
  await B.tap('[data-slide="1"] .pic'); const tap = async (sel) => B.touchscreen.tap(...await mid(B, sel)); await tap('[data-role=sub]'); await tap('[data-role=sub]'); await B.waitForSelector('.editing'); await B.keyboard.type(', with a phone'); await B.tap('.sdstage', { position: { x: 20, y: 20 } });
  check('two presses, and one writes on a phone', words((await D(B)).slides[0].items[1]) === 'Spring, with a phone', JSON.stringify([(await D(B)).slides[0].items.map((i) => i.text && words(i)), await B.evaluate(async () => (await import('/src/lib/slides/store.ts')).listDecks())]));
  check('the first device follows', await until(async () => words((await D(A)).slides[0].items[1]) === 'Spring, with a phone'), words((await D(A)).slides[0].items[1]));
  await B.tap('button[name=slides-show]'); await B.waitForSelector('.sdshow'); await B.touchscreen.tap(300, 400); check('a tap goes on', await B.getAttribute('.sdshow', 'data-show') === '2'); await B.tap('button[name=show-end]');
  await B.setViewportSize({ width: 844, height: 390 }); await B.waitForTimeout(300); check('held sideways the slide has room', await B.evaluate(() => document.querySelector('.sdpage').getBoundingClientRect().height > 180 && document.documentElement.scrollWidth <= innerWidth), await B.evaluate(() => document.querySelector('.sdpage').getBoundingClientRect().height));
}

/** A draft of the public page goes along into the messenger, and only by the button. */
async function handOver() {
  const G = await page({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await G.goto(`${URL}/tools/slides/#play`); await G.click('button[name=slides-new]'); await G.waitForSelector('.sdstage');
  check('on the public page it is a draft, with no Disk', /Draft in this browser/.test(await G.textContent('.ppfoot'))); await press(G, '[data-role=title]', 2); await G.keyboard.type('From outside');
  await G.click('button[name=slides-save]'); await G.waitForSelector('[data-savework=ready]'); const link = await G.getAttribute('a[data-keep-link]', 'href');
  const [f] = await Promise.all([G.waitForEvent('download'), G.click('button[name=keep-file]')]); check('Save makes a file', f.suggestedFilename() === 'Presentation.pptx');
  check('or leads into the messenger', /#keep=slides\.[\w-]+$/.test(link), link.slice(0, 80));
  const C = await page({ viewport: { width: 1280, height: 860 } }); await C.goto(`${URL}/app${link.slice(link.indexOf('#'))}`); await C.waitForSelector('[data-work-hint=slides]');
  await C.fill('input[type=email]', `sdc${s}\x40x.com`); await C.click('.devlogin button:has-text("Sign in")'); await C.click('.welcome button:has-text("Continue")');
  await C.waitForSelector('[data-work=slides]'); check('it asks before anything is kept', /presentation came with the link/.test(await C.textContent('[data-work=slides]')) && /Office, Slides/.test(await C.textContent('[data-work=slides]')));
  await C.click('button[name=work-keep]'); await C.waitForSelector('.sdstage'); check('and opens with it', words((await D(C)).slides[0].items[0]) === 'From outside');
}

for (const f of [editor, handOver]) try { await f(); } catch (e) { console.log(`${f.name}: ${e.stack ?? e}`); ok = false; }
check('no page errors', !errors.length, errors.join('\n'));
await b.close();
console.log(ok ? 'SLIDES OK' : 'SLIDES FAILED'); process.exit(ok ? 0 : 1);
