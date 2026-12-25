// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Links to one private photo or video: for everybody, without an account, or for one person in their account. The
// key stays in the link, the server only has ciphertext, and switching a link off deletes what it showed.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const { chromium } = createRequire(import.meta.url)('playwright');
const ATT = new globalThis.URL('../apps/server/data/attachments', import.meta.url).pathname;
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (size) => { const p = await (await b.newContext({ viewport: size ?? { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
async function user(email, size) { const p = await open(size); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
async function chat(from, toEmail, to) {
  await from.click('button[title="New chat"]');
  await from.fill('.modal input[name=who]', toEmail);
  await from.click('.modal button:has-text("Start")');
  await from.waitForSelector('.chathead');
  await from.fill('.composer textarea', 'hi');
  await from.keyboard.press('Enter');
  await to.waitForSelector('.convlist li:has-text("Message request")', { timeout: 15000 });
  await to.click('.convlist li:has-text("Message request")');
  await to.click('.request button:has-text("Accept")');
  await to.waitForSelector('.composer textarea');
}
/** A drawn picture as an upload, so that every photo differs. */
const pic = async (p, i, w = 900, h = 1200) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: Buffer.from((await p.evaluate(([i, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, `hsl(${i * 47} 70% 45%)`); sky.addColorStop(1, `hsl(${i * 47 + 60} 80% 75%)`); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(w * (0.25 + (i % 4) * 0.17), h * 0.35, w * 0.1, 0, 7); g.fill();
  for (let k = 0; k < 3; k++) { g.fillStyle = `hsl(${i * 47 + 200} 35% ${40 - k * 12}%)`; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, h * (0.6 + k * 0.12) + Math.sin(x / (90 + i * 9) + k * 2 + i) * h * 0.06); g.lineTo(w, h); g.fill(); }
  return c.toDataURL('image/png');
}, [i, w, h])).split(',')[1], 'base64') });
const s = Date.now(), mail = (x) => `g${x}${s}@x.com`;
const idOf = (p) => p.evaluate(() => capetown.me.id);
// Asked from here: waitForFunction takes the promise of an async question for a yes.
const until = async (what, fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return; await A.waitForTimeout(250); } throw new Error(`waited for: ${what}`); };
const own = (p) => p.evaluate(() => capetown.gallery.list.length);
const api = (p, method, path, body) => p.evaluate(async ([m, path, body]) => { const r = await fetch(`http://localhost:8080${path}`, { method: m, headers: { authorization: `Bearer ${capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, path, body]);
const profile = async (p, id) => { await p.evaluate(async (id) => { const { openProfile } = await import('/src/ui/profileBus.ts'); openProfile(id); }, id); await p.waitForSelector('.profilecard'); };
const myProfile = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("My Profile")'); await p.waitForSelector('.gallery'); };
const clip = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: readFileSync(new globalThis.URL('./fixtures/clip.mp4', import.meta.url)) };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown' });
await db.connect();
const [A, B, C] = await Promise.all([user(mail('a')), user(mail('b'), { width: 390, height: 844 }), user(mail('c'))]);
await A.context().grantPermissions(['clipboard-read', 'clipboard-write']);
/** Somebody with no account opens a link; what goes over the wire is kept. */
const visitor = async (url, size) => { const p = await (await b.newContext({ viewport: size ?? { width: 390, height: 844 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.asked = []; p.on('request', (r) => p.asked.push(r.url() + (r.postData() ?? '') + JSON.stringify(r.headers()))); await p.goto(url); return p; };
const dead = async (url) => { const p = await visitor(url); await p.waitForSelector('[data-sharederror]'); const t = await p.textContent('[data-sharederror]'); await p.context().close(); return /does not work any more/.test(t); };
try {
  await chat(B, mail('a'), A);
  const a = await idOf(A), bId = await idOf(B);
  const copies = () => readdirSync(ATT).filter((f) => f.endsWith('.meta')).map((f) => { try { return JSON.parse(readFileSync(`${ATT}/${f}`, 'utf8')); } catch { return {}; } }).filter((m) => m.owner === a && m.keep).length;
  await myProfile(A);
  await A.setInputFiles('input[name=galleryfiles]', [await pic(A, 1), clip]);
  await A.fill('.postview textarea', 'Morning over the bay');
  await A.click('button[name=sharephotos]');
  await A.waitForSelector('.postview', { state: 'detached', timeout: 30000 });
  check('two photos, their squares and the list on the server', copies() === 5);

  // A link for everyone.
  await A.click('.gallery .thumb'); await A.waitForSelector('.postview .postimg');
  await A.click('button[name=sharephoto]');
  await A.waitForSelector('.sharelinks');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/share.png` });
  await A.click('button[name=share-all]');
  await A.waitForSelector('[data-share] input[name=shareurl]');
  const url = await A.inputValue('[data-share] input[name=shareurl]');
  await A.waitForSelector('[data-sharenote]:has-text("copied")');
  check('the link is copied at once', (await A.evaluate(() => navigator.clipboard.readText())) === url);
  const m = /\/shared\/#([0-9a-f-]{36})\.([\w-]{43})$/.exec(url);
  check('its key comes after the #', !!m);
  const v = await visitor(url);
  await v.waitForSelector('.postview .postimg, .sharedpage img.postimg');
  check('it opens without an account, with the caption', (await v.textContent('.postcaption')) === 'Morning over the bay' && (await v.evaluate(() => document.querySelector('img.postimg').naturalWidth)) === 900);
  check('the key is never sent anywhere', v.asked.length > 3 && !v.asked.some((x) => x.includes(m[2])));
  check('nor is it kept, and nothing else of the owner is told', await v.evaluate((k) => !JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes(k), m[2]) && !(await v.content()).includes(`ga${s}`));
  if (SHOTS) await v.screenshot({ path: `${SHOTS}/shared-phone.png` });
  const row = (await db.query('SELECT * FROM gallery_shares WHERE id=$1', [m[1]])).rows[0];
  check('the server has neither the key nor the caption', !JSON.stringify(row).includes(m[2]) && !Buffer.from(row.sealed, 'base64').includes('Morning') && row.for_user === null);
  const orig = await A.evaluate(() => capetown.gallery.list.flatMap((p) => [p.file, p.thumb]));
  check('the link has a copy of its own, not the files of the gallery', copies() === 7 && !row.files.some((f) => orig.some((o) => o.id === f)));
  const wrong = await visitor(url.slice(0, -4) + (url.endsWith('AAAA') ? 'BBBB' : 'AAAA'));
  await wrong.waitForSelector('[data-sharederror]:has-text("not complete")');
  check('with a wrong key it shows nothing', !(await wrong.$('.postimg')));

  // A link for one person.
  await A.click('button[name=share-one]');
  await A.waitForSelector('.sharelinks .person');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/share-one.png` });
  await A.click(`.sharelinks .person:has-text("gb${s}")`);
  await A.waitForSelector(`[data-share][data-for="${bId}"]`);
  const mine = await A.inputValue(`[data-share][data-for="${bId}"] input[name=shareurl]`);
  const n = await visitor(mine);
  await n.waitForSelector('[data-openapp]');
  check('without an account the link for one person shows nothing', !(await n.$('.postimg')));
  if (SHOTS) await n.screenshot({ path: `${SHOTS}/shared-one-person.png` });
  const to = await n.getAttribute('[data-openapp]', 'href');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/share-list.png` });
  await C.goto(URL + to);
  await C.waitForSelector('.postview [data-sharederror]');
  check('another account is refused', /for somebody else/.test(await C.textContent('[data-sharederror]')) && !(await C.$('.postimg')));
  check('and the address is clean', !C.url().includes('shared'));
  await A.click(`[data-share][data-for="${bId}"] button[name=sendshare]`);
  await A.waitForSelector('[data-sharenote]:has-text("Sent")');
  await B.waitForSelector('.msg a[href*="/shared/#"]', { timeout: 15000 });
  await B.click('.msg a[href*="/shared/#"]');
  await B.waitForSelector('.postview img.postimg');
  check('that person opens it right from the chat', (await B.textContent('.postcaption')) === 'Morning over the bay');
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/shared-in-app.png` });
  await B.click('.postview button[aria-label=Close]');
  // Signed out first: the link waits for the sign-in.
  const N = await (await b.newContext()).newPage(); N.on('pageerror', (e) => errors.push(e.message)); N.on('dialog', (d) => d.accept());
  await N.goto(URL + to); await N.waitForSelector('input[type=email]');
  await N.fill('input[type=email]', mail('n')); await N.click('text=Sign in'); await N.waitForSelector('.welcome'); await N.click('.welcome button:has-text("Continue")');
  await N.waitForSelector('.postview [data-sharederror]:has-text("somebody else")');
  check('the link is still known after signing in', true);
  // The recipient's account is deleted: the link must not open for everybody.
  const one = (/#([0-9a-f-]{36})/.exec(mine))[1];
  await db.query('UPDATE gallery_shares SET for_user=gen_random_uuid() WHERE id=$1', [one]);
  check('a link of somebody who is gone opens for nobody', await v.evaluate(async (id) => (await fetch(`http://localhost:8080/shared/${id}`)).status, one) === 403);
  await db.query('UPDATE gallery_shares SET for_user=$2 WHERE id=$1', [one, bId]);

  // The server takes only my own files and my own links.
  const files = (await db.query('SELECT files FROM gallery_shares WHERE id=$1', [one])).rows[0].files;
  check('another account cannot use, see or switch off my links', (await api(C, 'POST', '/me/shares', { item: orig[0].id, sealed: 'AAAA', box: 'AAAA', files })).status === 400
    && (await api(C, 'GET', `/me/shares?item=${row.item}`)).body.length === 0 && (await api(C, 'DELETE', `/me/shares?id=${m[1]}`)).body.count === 0 && (await api(C, 'GET', '/me/shares?item=x')).status === 400);

  // A second device of mine shows the same links.
  const A2 = await open();
  await A2.fill('input[type=email]', mail('a')); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await until('the photos on the new device', async () => (await own(A2)) === 2);
  const there = await A2.evaluate(() => capetown.galleryShares(capetown.gallery.list[0]).then((l) => l.map((x) => x.url)));
  check('my other device can copy both links again', there.length === 2 && there.includes(url) && there.includes(mine));

  // Switched off.
  await A.click(`[data-share="${m[1]}"] button[name=stopshare]`);
  await A.waitForSelector(`[data-share="${m[1]}"]`, { state: 'detached' });
  check('switched off: the link is dead and its files are deleted', (await dead(url)) && row.files.every((f) => !existsSync(`${ATT}/${f}`)));
  check('the photo and the other link stay', existsSync(`${ATT}/${orig[0].id}`) && (await api(B, 'GET', `/shared/${one}`)).status === 200);
  // Blocking the person takes their link back.
  await A2.evaluate((id) => capetown.block(id), bId);
  await until('the link of the blocked person to go', async () => (await api(B, 'GET', `/shared/${one}`)).status === 404);
  check('blocking somebody ends the links made for them', true);

  // A video, and deleting it ends its links.
  await A.keyboard.press('Escape'); await A.waitForSelector('.sharelinks', { state: 'detached' });
  check('Escape closes the links, not the photo', !!(await A.$('.postview')));
  await A.keyboard.press('ArrowRight'); await A.waitForSelector('.postview video.postimg');
  await A.click('button[name=sharephoto]'); await A.click('button[name=share-all]');
  await A.waitForSelector('[data-share] input[name=shareurl]');
  const film = await A.inputValue('[data-share] input[name=shareurl]');
  const w = await visitor(film, { width: 1000, height: 760 });
  await w.waitForFunction(() => { const x = document.querySelector('video.postimg'); return x && x.readyState >= 2 && x.videoWidth === 360; });
  check('a video opens too', true);
  await A.click('.sharelinks button[aria-label=Close]');
  await A.click('.postview button[name=deletephoto]');
  await A.waitForSelector('.postcount:has-text("1 of 1")');
  check('deleting the video ends its link', await dead(film));
  await until('no left-overs', async () => copies() === 3);
  check('and leaves no copy behind', true);
  // Last, because the owner's own app shows only the notice from here on.
  const late = await A2.evaluate(() => capetown.shareGalleryPhoto(capetown.gallery.list[0]).then((x) => x.url));
  const before = await visitor(late); await before.waitForSelector('img.postimg');
  await db.query("UPDATE users SET suspended_until=now() + interval '1 day' WHERE id=$1", [a]);
  check('while the owner is suspended a link is dead', await dead(late));
  console.log(ok ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n').slice(0, 3).join(' | '), e.stack.split('\n').find((l) => l.includes('gallery-share.mjs')));
  for (const [n, p] of [['a', A], ['b', B], ['c', C]]) await p.screenshot({ path: `/tmp/e2e/gallery-share-${n}.png` });
}
console.log('errors', errors);
await b.close(); await db.end();
