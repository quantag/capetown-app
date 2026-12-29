// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Media: the Sticker maker. A photo is cut out on the device, corrected, gets words and an outline, is kept in a
// pack, sent from the emoji panel, shown in the chat with no bubble, and made one's own by the person who got it. What
// says it is a sticker and is not one stays a file. The work on masks is tested in apps/web/test/stickers.test.ts.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const sharp = createRequire(new URL('../apps/web/package.json', import.meta.url))('sharp');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.ST_SHOTS;
const PHOTO = fileURLToPath(new URL('../apps/web/src/assets/photoedit-example.jpg', import.meta.url));
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, v ? '' : more ?? ''); if (!v) ok = false; };
const s = Date.now();
const mk = async (name, opts) => {
  const c = await b.newContext({ locale: 'en-US', acceptDownloads: true, ...opts });
  const p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => { if (!/gis is not defined/.test(e.message)) errors.push(e.message); });
  p.asked = []; p.on('request', (r) => p.asked.push(r.url()));
  p.email = `${name}${s}@x.com`;
  await p.goto(URL_); await p.fill('input[type=email]', p.email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p;
};
const tool = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  await p.click('button[name=folder-media]'); await p.click('button[name=tool-stickers]'); await p.waitForSelector('[data-stickers=home]');
};
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const drawn = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
/** The colour at a place of the picture on the screen (0..1). */
const dot = async (p, x, y) => { await drawn(p); return p.evaluate(([x, y]) => { const c = document.querySelector('[data-stcanvas]'); return [...c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data]; }, [x, y]); };
const line = async (p, from, to) => { const r = await p.locator('[data-stcanvas]').boundingBox(), at = ([x, y]) => [r.x + r.width * x, r.y + r.height * y]; await p.mouse.move(...at(from)); await p.mouse.down(); await p.mouse.move(...at(to), { steps: 6 }); await p.mouse.up(); await drawn(p); };
const choose = async (p, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('button[name=st-open]')]); await fc.setFiles(file); };
// The store alone is fetched after the start, for the way to the other devices (lib/tools/sync.ts).
const mine = /StickerMaker|MyStickers|lib\/stickers\/(cut|make|mask)|onnxruntime|\/assets\/depth-/;
try {
  const [A, B] = await Promise.all([mk('sta', { viewport: { width: 1280, height: 820 } }), mk('stb', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })]);
  check('nothing of the Sticker maker is downloaded before it is opened', !A.asked.some((u) => mine.test(u)), A.asked.filter((u) => mine.test(u)).slice(0, 3));
  await tool(A); await shot(A, 'home-empty');

  await choose(A, { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') });
  await A.waitForSelector('[data-stickers=home] [role=alert]');
  check('a file that is no picture is told so', /could not be read as a picture/.test(await A.textContent('[data-stickers=home] [role=alert]')));

  // The photo goes to the model on this device and to nobody.
  const sent = []; const watch = (r) => { if (r.method() !== 'GET' && (r.postDataBuffer()?.length ?? 0) > 20_000) sent.push(r.url()); };
  A.on('request', watch);
  await choose(A, PHOTO); await A.waitForSelector('[data-stickers=cut][data-way=subject][data-busy=""]', { timeout: 60_000 });
  const cup = await dot(A, 0.5, 0.45), table = await dot(A, 0.03, 0.9);
  check('the cup stays and the table goes', cup[0] > 120 && Math.max(...table.slice(0, 3)) < 90, [cup, table]);
  check('the photo left the device nowhere', sent.length === 0, sent); A.off('request', watch);
  await shot(A, 'cut');

  // The brush, Undo, and a shape.
  await line(A, [0.4, 0.45], [0.6, 0.45]);
  check('the brush takes away', Math.max(...(await dot(A, 0.5, 0.45)).slice(0, 3)) < 90);
  await A.click('button[name=st-undo]');
  check('Undo brings it back', (await dot(A, 0.5, 0.45))[0] > 120);
  await A.click('button[name=st-way-heart]'); await shot(A, 'heart');
  const h0 = await dot(A, 0.5, 0.93); await line(A, [0.5, 0.5], [0.2, 0.5]);
  check('a shape can be moved', (await A.getAttribute('[data-stickers]', 'data-way')) === 'heart' && Math.max(...(await dot(A, 0.8, 0.4)).slice(0, 3)) < 90, h0);
  await A.click('button[name=st-way-subject]'); await A.click('button[name=st-next]'); await A.waitForSelector('[data-stickers=dress]');

  // Words, emoji, outline.
  check('beside the cup the sticker is see-through, and an outline is around it', (await dot(A, 0.01, 0.01))[3] === 0 && (await dot(A, 0.5, 0.5))[3] === 255);
  await A.fill('input[name=st-text]', 'Coffee?'); await A.click('button[name=st-add]'); await A.waitForSelector('[data-part=words]');
  await A.click('button[name=st-colour-f7c815]'); await A.click('.stemoji button:has-text("😍")');
  check('three things lie on the sticker', (await A.getAttribute('[data-stickers]', 'data-parts')) === '3');
  await line(A, [0.5, 0.2], [0.82, 0.2]);
  await A.click('button[name=st-undo]'); await A.click('button[name=st-undo]');
  check('Undo goes back step by step', (await A.getAttribute('[data-stickers]', 'data-parts')) === '2');
  await A.click('button[name=st-redo]'); await A.click('button[name=st-redo]'); await shot(A, 'dress');
  await A.click('button[name=st-outline-none]'); await shot(A, 'no-outline'); await A.click('button[name=st-outline-normal]');
  await A.click('button[name=st-done]'); await A.fill('input[name=st-pack]', 'Kitchen'); await shot(A, 'done');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button[name=st-file]')]), pic = sharp(readFileSync(await dl.path())), meta = await pic.metadata();
  const corner = [...(await pic.ensureAlpha().raw().toBuffer()).subarray(0, 4)];
  check('saved as a picture with a see-through ground', dl.suggestedFilename() === 'Sticker.webp' && meta.width === 512 && meta.height === 512 && corner[3] === 0, [dl.suggestedFilename(), meta.width, corner]);
  await A.click('button[name=st-store]'); await A.waitForSelector('[data-pack=Kitchen] .sttile img'); await shot(A, 'home');

  // One of words alone, and leaving asks first.
  await A.click('button[name=st-words]'); await A.click('.stemoji button:has-text("🔥")');
  await A.click('[data-stickers=dress] [aria-label=Close]'); await A.click('button[name=st-stay]');
  await A.click('button[name=st-done]'); await A.fill('input[name=st-pack]', 'Fire'); await A.click('button[name=st-store]'); await A.waitForSelector('[data-pack=Fire] .sttile img');
  await A.click('[data-pack=Fire] .sttile'); await A.click('[data-packname=Kitchen]'); await A.click('button[name=st-move]'); await A.waitForFunction(() => document.querySelectorAll('[data-pack=Kitchen] .sttile img').length === 2);
  check('a sticker moves to another pack, and an empty pack is gone', !(await A.$('[data-pack=Fire]')));
  await A.click('[data-pack=Kitchen] .sttile >> nth=0'); await A.click('button[name=st-delete]'); await A.click('button[name=st-delete]'); await A.waitForFunction(() => document.querySelectorAll('.sttile').length === 1);
  check('a sticker is deleted after a second press', true);

  // From the sticker to a chat.
  await A.click('.sttile'); await A.click('button[name=st-send]'); await A.click('[data-chat="Saved Messages"]'); await A.click('button[name=pe-send-go]:not([disabled])'); await A.waitForSelector('.stnote:has-text("Sent to")');
  await A.click('[data-stickers=home] [aria-label=Close]'); await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"], button[title="Back to chats"]');

  // From the emoji panel to a person on a phone.
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', B.email); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.click('.composer button.send'); await A.waitForSelector('.bubble:has-text("hello")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await A.click('button.emojibtn'); await A.waitForSelector('.emojipicker [data-pack=Kitchen] button[name=mysticker] img'); await shot(A, 'panel');
  await A.click('.emojipicker button[name=mysticker]'); await A.waitForSelector('.msg.mine [data-mysticker] img'); await shot(A, 'chat');
  check('it stands in the chat with no bubble', (await A.evaluate(() => getComputedStyle(document.querySelector('.msg.mine [data-mysticker]').closest('.bubble')).backgroundColor)) === 'rgba(0, 0, 0, 0)');
  await B.waitForSelector('.msg:not(.mine) [data-mysticker] img'); await shot(B, 'chat-phone');
  check('the other person sees it as a sticker', (await B.locator('.msg:not(.mine) [data-mysticker] img').evaluate((i) => i.naturalWidth)) === 512);
  await B.locator('.msg:not(.mine) [data-mysticker]').dispatchEvent('contextmenu'); await B.click('button[name=keepsticker]');
  await B.waitForFunction(async () => (await (await import('/src/lib/stickers/store.ts')).listStickers()).length === 1);
  check('and can add it to their own', true);

  // What says it is a sticker and is something else is shown as the file it is.
  const odd = await A.evaluate(async () => { const e = window.capetown, id = [...e.conversations.values()].find((c) => c.kind === 'direct' && !c.saved).id; const { encryptAndUpload } = await import('/src/lib/attachments.ts'); const ref = await encryptAndUpload(new File(['<h1>hello</h1>'], 'page.html', { type: 'text/html' })); await e.sendMySticker(id, ref); return true; });
  await B.waitForSelector('.msg:not(.mine):has-text("page.html")');
  check('a page that calls itself a sticker stays a file', odd && (await B.locator('.msg:not(.mine) [data-mysticker]').count()) === 1);

  // A picture that is larger than its sender says is no sticker either.
  const lie = sharp(Buffer.from(Uint8Array.from({ length: 700 * 700 * 3 }, () => Math.random() * 256)), { raw: { width: 700, height: 700, channels: 3 } }), png = (await lie.png().toBuffer()).toString('base64');
  await A.evaluate(async (d) => { const e = window.capetown, id = [...e.conversations.values()].find((c) => c.kind === 'direct' && !c.saved).id; const { encryptAndUpload } = await import('/src/lib/attachments.ts'); const ref = await encryptAndUpload(new File([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], 'large.png', { type: 'image/png' })); await e.sendMySticker(id, { ...ref, size: 5000 }); }, png);
  await B.waitForSelector('.msg:not(.mine):has-text("large.png")');
  check('a picture larger than it says is shown as a file', (await B.locator('.msg:not(.mine) [data-mysticker]').count()) === 1);

  // On the phone: the own sticker stands in the tool, and everything fits.
  await B.click('button[aria-label=Back], .chat header .back'); await tool(B, true); await B.waitForSelector('[data-pack="From chats"] .sttile img'); await shot(B, 'home-phone');
  await B.click('button[name=st-example]'); await B.waitForSelector('[data-stickers=cut][data-busy=""]'); await shot(B, 'cut-phone');
  const fits = () => B.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.stwin header button, .stwin .pepanel > *')].every((x) => { const r = x.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }));
  const f1 = await fits(); await B.click('button[name=st-next]'); await B.fill('input[name=st-text]', 'Good morning'); await B.click('button[name=st-add]'); await shot(B, 'dress-phone');
  check('on a phone everything is inside the screen', f1 && await fits());
  const box = await B.locator('[data-stcanvas]').boundingBox();
  check('and the sticker is large enough to work on', box.width >= 230, box);
} catch (e) { console.log(String(e.stack ?? e).slice(0, 900)); for (const [i, c] of b.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e/stickers-fail-${i}.png` }).catch(() => {}); ok = false; }
check('no page errors', errors.length === 0, errors);
await b.close();
process.exit(ok ? 0 : 1);
