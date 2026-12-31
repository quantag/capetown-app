// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// BoomEditor: maps for Boom are drawn from above and played at once. Drawing, things, stairs, what is missing, steps
// back, playing without anything being counted, a map as a file, in a chat, on another device, taken over from the
// public page, and a phone. What a map is and the check of strange files: apps/web/test/boomedit.test.ts.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.BOOMEDIT_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const page = async (opts) => { const p = await (await b.newContext({ locale: 'en-US', acceptDownloads: true, ...opts })).newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const signIn = async (p) => { await p.goto(URL); await p.fill('input[type=email]', `boomedit${s}\x40x.com`); await p.click('.devlogin button:has-text("Sign in")'); };
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
const shot = (p, name) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${name}.png` }) : null);
const map = (p) => p.evaluate(() => window.__boomedit.map());
const at = async (p, x, y) => { const r = await p.locator('.bestage').boundingBox(), v = await p.evaluate(() => window.__boomedit.view()); return [r.x + v.x + (x + 0.5) * v.k, r.y + v.y + (y + 0.5) * v.k]; };
const press = async (p, x, y, o) => p.mouse.click(...(await at(p, x, y)), o);
const pull = async (p, x0, y0, x1, y1) => { await p.mouse.move(...(await at(p, x0, y0))); await p.mouse.down(); await p.mouse.move(...(await at(p, x1, y1)), { steps: 5 }); await p.mouse.up(); };
const state = (p, v) => p.waitForSelector(`.beedit[data-boomedit=${v}]`, { timeout: 4000 }).then(() => true, () => false);
const floors = async (p, f) => { const m = await map(p); return m.plan.join('').split('').filter((c) => m.legend[c]?.f === f).length; };
const thing = async (p, k) => (await map(p)).things.filter((t) => t.k === k).map((t) => `${t.x},${t.y}`).join(' ');

try {
  // ---------- on the public page ----------
  const G = await page({ viewport: { width: 1280, height: 800 } }), asked = [];
  G.on('request', (r) => asked.push(r.url()));
  await G.goto(`${URL}/tools/boomedit/#play`); await G.waitForSelector('.beshelf');
  check('every level of Boom can be the beginning', (await G.$$('.beours button')).length >= 4);
  await G.click('button[name=boomedit-new]'); await G.waitForSelector('.beedit');
  check('a new map can be played at once', await state(G, 'ready'));

  // A hall, a staircase up to a ledge, a door, a monster and its reward.
  await G.click('button[name=boomedit-tab-floor]'); await G.click('button[name=boomedit-preset-ledge]'); await G.click('button[name=boomedit-box]'); await pull(G, 13, 2, 18, 6);
  check('a rectangle draws a floor with its height', (await floors(G, 0.6)) === 30, await floors(G, 0.6));
  await G.click('button[name=boomedit-stairs]'); await pull(G, 8, 3, 12, 5);
  const climb = await G.evaluate(() => { const m = window.__boomedit.map(); return [7, 8, 9, 10, 11, 12, 13].map((x) => m.legend[m.plan[4][x]]?.f); });
  check('the stairs tool joins the two floors', climb.every((f, i) => f !== undefined && (!i || (f >= climb[i - 1] && f - climb[i - 1] < 0.27))) && climb.at(-1) === 0.6, climb.join());
  check('the way out is gone, and the editor says so', await state(G, 'faults'));
  await G.click('button[name=boomedit-play]');
  check('such a map is not played, a list names what is missing', (await G.$$('[name=boomedit-fault]')).length > 0 && !(await G.$('[data-cellars]')));
  await shot(G, 'missing');
  await G.keyboard.press('Escape');
  await G.click('button[name=boomedit-tab-door]'); await G.click('button[name="boomedit-sign-X"]'); await press(G, 19, 4);
  check('with a way out it can be played again', await state(G, 'ready'));
  await G.click('button[name=boomedit-tab-foe]'); await G.click('button[name=boomedit-thing-z]'); await press(G, 16, 3); await press(G, 2, 0);
  check('a monster stands on a floor, not in a wall', (await thing(G, 'z')) === '16,3' && /stand on floors/.test(await G.textContent('[data-err]')));
  await pull(G, 16, 3, 15, 5); check('and is pulled to another place', (await thing(G, 'z')) === '15,5', await thing(G, 'z'));
  await G.keyboard.press('Control+z'); check('one step back puts it back', (await thing(G, 'z')) === '16,3');
  await G.keyboard.press('Control+Shift+z'); check('and one forward moves it again', (await thing(G, 'z')) === '15,5');
  await press(G, 15, 5, { button: 'right' }); check('the right button takes what is there', (await G.getAttribute('button[name=boomedit-thing-z]', 'aria-pressed')) === 'true');
  await G.keyboard.press('e'); await press(G, 15, 5); check('the rubber takes it away', (await thing(G, 'z')) === '');
  await G.keyboard.press('Control+z');

  // A red door with its key behind it, then before it.
  await G.click('button[name=boomedit-tab-floor]'); await G.click('button[name=boomedit-preset-room]'); await G.click('button[name=boomedit-box]'); await pull(G, 3, 8, 6, 11);
  await G.click('button[name=boomedit-tab-door]'); await G.click('button[name="boomedit-sign-r"]'); await G.click('button[name=boomedit-pen]'); await press(G, 4, 7);
  await G.click('button[name=boomedit-tab-item]'); await G.click('button[name=boomedit-thing-r]'); await press(G, 4, 10);
  await state(G, 'faults'); await G.click('button[name=boomedit-check]');
  check('a key behind its own door is found', /red key at 4,10 lies behind/.test(await G.textContent('.befaults')), await G.textContent('.befaults').catch(() => ''));
  await G.click('button[name=boomedit-fault]'); await G.click('button[name=boomedit-all]');
  await pull(G, 4, 10, 4, 5); check('before it, all is well', await state(G, 'ready'));

  // Name, size, and the game.
  await G.click('button[name=boomedit-name]'); await G.fill('input[name=boomedit-newname]', 'Ledge one'); await G.keyboard.press('Enter');
  await G.click('button[name=boomedit-tab-map]'); await G.fill('input[name=boomedit-size-w]', '30'); check('a map grows', (await map(G)).plan.every((r) => r.length === 30));
  await shot(G, 'desktop');
  const before = await G.evaluate(() => Object.keys(localStorage).sort().join());
  await G.click('button[name=boomedit-play]'); await G.waitForSelector('[data-cellars]');
  check('Play opens the game with this map', /Ledge one/.test(await G.textContent('[data-cellars]')) && !(await G.$('[data-best]')));
  const game = await until(async () => G.evaluate(() => window.__cellars?.current?.monsters?.length === 1), 8000);
  check('with its monster in it', game);
  await G.waitForTimeout(700); await G.click('[data-cellars] canvas').catch(() => {}); await G.waitForTimeout(1200); await shot(G, 'play');
  await G.evaluate(() => document.exitPointerLock?.()); await G.locator('[data-cellars] button[aria-label=Close]').click(); await G.waitForSelector('[data-cellars]', { state: 'detached' });
  check('closing leads back to the map, and nothing of the game is kept', !!(await G.$('.beedit')) && (await G.evaluate(() => Object.keys(localStorage).sort().join())) === before);
  await G.click('button[name=boomedit-from]'); await press(G, 16, 5); await G.waitForSelector('[data-cellars]');
  check('it is played from any place', await until(() => G.evaluate(() => { const g = window.__cellars?.current; return Math.floor(g.x) === 16 && Math.floor(g.y) === 5; }), 8000) && (await thing(G, 'P')) === '3,4');
  await G.locator('[data-cellars] button[aria-label=Close]').click();
  check('the server was asked nothing about maps', !asked.some((u) => /:8080\/.*(map|boom)/i.test(u)));

  // Save: a file, or the messenger.
  await G.click('button[name=boomedit-save]'); await G.waitForSelector('a[data-keep-link][href]');
  const link = await G.getAttribute('a[data-keep-link]', 'href');
  const [down] = await Promise.all([G.waitForEvent('download'), G.click('button[name=keep-file]')]), text = readFileSync(await down.path(), 'utf8');
  check('Save makes a file of the map', down.suggestedFilename() === 'Ledge one.boommap' && JSON.parse(text).name === 'Ledge one');
  check('or leads into the messenger', /#keep=boomedit\./.test(link));

  // Boom itself leads here.
  await G.goto('about:blank'); await G.goto(`${URL}/games/cellars/#play`); await G.click('button[name=cl-editor]');
  check('Boom has a button that opens the editor', await G.waitForSelector('.beshelf').then(() => !G.url().includes('/games/'), () => false), G.url());

  // ---------- signed in ----------
  const A = await page({ viewport: { width: 1280, height: 800 } });
  await signIn(A); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await A.goto('about:blank'); await A.goto(`${URL}/apps/tools/${link.slice(link.indexOf('#'))}`); await A.waitForSelector('[data-work=boomedit]', { timeout: 30000 }); await A.click('button[name=work-keep]');
  check('the map from the public page is offered and kept', await A.waitForSelector('.beedit', { timeout: 20000 }).then(() => true, () => false) && (await map(A)).name === 'Ledge one' && (await thing(A, 'r')) === '4,5');
  await A.click('button[name=boomedit-more]'); await A.click('button[name=boomedit-send]'); await A.click('.ppsendto li[data-chat="Saved Messages"]'); await A.click('button[name=boomedit-sendto]');
  check('a map goes to a chat', await A.waitForSelector('[data-done]:has-text("Sent to Saved Messages")').then(() => true, () => false));
  await A.click('button[name=boomedit-back]'); await A.waitForSelector('.beshelf');
  await A.setInputFiles('input[name=boomedit-file]', { name: 'x.boommap', mimeType: 'application/json', buffer: Buffer.from('{"plan":["##"]}') });
  check('a file that is no map is refused', await A.waitForSelector('.beshelf .error').then(() => true, () => false));
  await A.setInputFiles('input[name=boomedit-file]', { name: 'x.boommap', mimeType: 'application/json', buffer: Buffer.from(text) }); await A.waitForSelector('.beedit');
  check('a map comes in from a file, beside the one of the same name', (await map(A)).name === 'Ledge one 2');
  // Import from an open map, and by dropping the file on the window.
  await A.click('button[name=boomedit-more]'); const [pick] = await Promise.all([A.waitForEvent('filechooser'), A.click('button[name=boomedit-import]')]);
  await pick.setFiles({ name: 'x.boommap', mimeType: 'application/json', buffer: Buffer.from(text) });
  check('Import of an open map opens the new one', await A.waitForFunction(() => window.__boomedit.map().name === 'Ledge one 3', null, { timeout: 5000 }).then(() => true, () => false));
  const dropOn = (sel, body) => A.evaluate(([sel, body]) => { const d = new DataTransfer(); d.items.add(new File([body], 'x.boommap', { type: 'application/json' })); document.querySelector(sel).dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [sel, body]);
  await dropOn('.bestage', text);
  check('a file dropped on an open map comes in', await A.waitForFunction(() => window.__boomedit.map().name === 'Ledge one 4', null, { timeout: 5000 }).then(() => true, () => false));
  await dropOn('.bestage', '{"plan":["##"]}');
  check('a dropped file that is no map is refused, the open map stays', await A.waitForSelector('.beedit .error', { timeout: 5000 }).then(() => true, () => false) && (await map(A)).name === 'Ledge one 4');
  // A .wad file with three maps, one of them in a form that is not read: one is chosen, turned into a map of Boom, and played.
  const wad = readFileSync(new globalThis.URL('../apps/web/test/fixtures/trial.wad', import.meta.url));
  await A.locator('.bestage').evaluate((el, bytes) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'Trial.wad')); el.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [...wad]);
  check('a .wad file shows its maps', await A.waitForSelector('[data-wad-maps="2"]', { timeout: 8000 }).then(() => true, () => false) && (await A.locator('button[name=boomedit-wadmap]').allTextContents()).join() === 'E1M1,MAP02' && /1 more/.test(await A.locator('.bewad').innerText()));
  await A.click('button[name=boomedit-wadmap]:has-text("MAP02")');
  check('and says what became of the one that was chosen', await A.waitForSelector('[data-wad-came]', { timeout: 8000 }).then(() => true, () => false) && /"Trial MAP02" is imported/.test(await A.locator('.bewad').innerText()) && /2 monsters/.test(await A.locator('.bewad').innerText()));
  await dropOn('.bewad', text); await A.waitForTimeout(300);
  check('a file dropped meanwhile is not taken', !!(await A.$('[data-wad-came]')));
  await A.click('button[name=boomedit-wadopen]');
  check('it is a map of Boom now, with nothing wrong', await A.waitForFunction(() => window.__boomedit.map().name === 'Trial MAP02', null, { timeout: 5000 }).then(() => true, () => false) && await state(A, 'ready') && (await map(A)).plan.length === 10 && (await thing(A, 'P')) === '2,7', [(await map(A)).name, await A.getAttribute('.beedit', 'data-boomedit'), (await map(A)).plan.length, await thing(A, 'P')]);
  await A.click('button[name=boomedit-play]'); const inGame = await A.waitForSelector('[data-cellars]', { timeout: 30000 }).then(() => true, () => false);
  check('and it is played', inGame && await until(async () => A.evaluate(() => window.__cellars?.current?.monsters?.length === 2), 8000));
  await A.evaluate(() => document.exitPointerLock?.()); await A.locator('[data-cellars] button[aria-label=Close]').click(); await A.waitForSelector('[data-cellars]', { state: 'detached' });
  await A.click('button[name=boomedit-back]'); await A.waitForSelector('.beshelf');
  await A.setInputFiles('input[name=boomedit-file]', { name: 'bad.wad', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('PWAD'), Buffer.alloc(40, 255)]) });
  check('a damaged .wad file is refused in words', await A.waitForSelector('.beshelf .error:has-text("damaged")', { timeout: 5000 }).then(() => true, () => false));
  check('the list shows Import', await A.locator('button[name=boomedit-open]:has-text("Import")').isVisible());
  await dropOn('.beshelf', text); await A.waitForSelector('.beedit');
  check('a file dropped on the list comes in', (await map(A)).name === 'Ledge one 5');
  await A.click('button[name=boomedit-back]');

  await A.locator('.beshelf header button[aria-label=Close]').click(); await A.goto(`${URL}/apps/games/cellars/`); await A.click('button[name=cl-editor]');
  check('and in the messenger too', await A.waitForSelector('.beshelf [data-map="Ledge one"]').then(async () => !(await A.$('[data-cellars]')), () => false));

  // Another device of the same person, a phone.
  const B = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await signIn(B); await B.click('text=Link to my other device'); const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.sidebar', { timeout: 40000 }); await B.click('.welcome button:has-text("Continue")', { timeout: 2000 }).catch(() => {});
  await B.click('.tabbar button:has-text("Apps")'); await B.click('button[name=folder-development]'); await B.click('button[name=tool-boomedit]');
  check('the maps are on the other device', await B.waitForSelector('[data-map="Ledge one"]', { timeout: 40000 }).then(() => true, () => false));
  await B.click('[data-map="Ledge one"] button[name=boomedit-item]'); await B.waitForSelector('.beedit');
  await A.click('[data-map="Ledge one"] button[name=boomedit-item]'); await A.waitForSelector('.beedit');
  await A.click('button[name=boomedit-tab-item]'); await A.click('button[name=boomedit-thing-g]'); await press(A, 14, 3);
  check('a change comes to the open map there', await until(async () => (await thing(B, 'g')) === '14,3', 40000));
  check('phone: nothing hangs over the side', await B.evaluate(() => document.querySelector('.beedit').scrollWidth <= innerWidth + 1));
  await B.click('button[name=boomedit-tab-item]'); await B.click('button[name=boomedit-thing-h]'); await B.touchscreen.tap(...(await at(B, 17, 3)));
  check('phone: a finger puts a thing down', (await thing(B, 'h')) === '17,3', await thing(B, 'h'));
  await shot(B, 'phone');
  await B.click('button[name=boomedit-play]'); await B.waitForSelector('[data-cellars]'); check('phone: the map is played', await until(() => B.evaluate(() => !!window.__cellars?.current), 8000));
  await B.waitForTimeout(800); await shot(B, 'phone-play'); await B.locator('[data-cellars] button[aria-label=Close]').click();
  await B.click('button[name=boomedit-back]'); await B.click('button[aria-label="Delete Ledge one 2"]'); await B.click('button[name=boomedit-delete]');
  await A.click('button[name=boomedit-back]');
  check('a deleted map goes from the other device too', await A.waitForSelector('[data-map="Ledge one 2"]', { state: 'detached', timeout: 40000 }).then(() => true, () => false));
} catch (e) { console.log('STOPPED', e.message.slice(0, 1500)); ok = false; }
check('no errors in the pages', !errors.length, errors.slice(0, 3).join(' | '));
await b.close();
console.log(ok ? 'ok boomedit' : 'FAIL boomedit'); process.exit(ok ? 0 : 1);
