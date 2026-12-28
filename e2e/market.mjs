// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Market: a listing is published with photos and can be read by anybody, with no account, in the list and at its
// own address /market/<id>. It shows of the seller only what their public profile shows. Writing to the seller goes
// through the sign-in into a chat, where the words wait in the message field and nothing is sent. Only the owner
// changes a listing; a moderator takes a reported one down.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080';
const SHOTS = process.env.MARKET_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (path = '/', size = { width: 1180, height: 860 }, more = {}) => {
  const ctx = await b.newContext({ viewport: size, permissions: ['clipboard-read', 'clipboard-write'], ...more });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL + path);
  return p;
};
async function signIn(p, email) { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
// A picture of a thing on a table, with a note inside the file that must not survive.
const pic = async (p, i, w = 1800, h = 1350) => ({ name: `IMG_secret_${i}.png`, mimeType: 'image/png', buffer: Buffer.from((await p.evaluate(([i, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, `hsl(${i * 53 + 30} 45% 82%)`); s.addColorStop(1, `hsl(${i * 53 + 20} 35% 62%)`); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = `hsl(${i * 53 + 20} 30% 38%)`; g.fillRect(0, h * 0.72, w, h * 0.28);
  g.fillStyle = `hsl(${i * 97 + 200} 60% 45%)`; g.beginPath(); g.roundRect(w * 0.28, h * 0.3, w * 0.44, h * 0.46, w * 0.03); g.fill();
  g.fillStyle = `hsl(${i * 97 + 200} 60% 30%)`; g.beginPath(); g.arc(w * 0.5, h * 0.53, w * 0.09, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(w * 0.47, h * 0.5, w * 0.03, 0, 7); g.fill();
  return c.toDataURL('image/png');
}, [i, w, h])).split(',')[1], 'base64') });
const s = Date.now(), nick = `Seller${s % 1e7}`, mail = (x) => `mk${x}${s}@x.com`;
const idOf = (p) => p.evaluate(() => capetown.me.id);
const api = (p, method, path, body) => p.evaluate(async ([m, path, body]) => { const r = await fetch(`http://localhost:8080${path}`, { method: m, headers: { authorization: `Bearer ${capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, path, body]);
const get = async (path) => { const r = await fetch(API + path); return { status: r.status, text: await r.text(), robots: r.headers.get('x-robots-tag'), type: r.headers.get('content-type') }; };
const market = async (p) => { if (p.viewportSize().width < 700) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-business]'); await p.click('button[name=tool-market]'); await p.waitForSelector('.modal.market'); };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown' });
await db.connect();
// Other runs leave listings behind: this one looks only at its own, by a word nobody else uses.
const word = `zq${s}`;

const A = await open(), B = await open('/', { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
try {
  await signIn(A, mail('a')); await signIn(B, mail('b'));
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);
  const a = await idOf(A), aName = await A.evaluate(() => capetown.me.name);

  // ---------- publish ----------
  await market(A);
  await A.fill('input[name=mk-find]', word);
  await A.waitForSelector('[data-mk-none]');
  check('an empty Market says so and offers to sell', await A.$('button[name=mk-sell]'));
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/empty.png` });
  await A.click('button[name=mk-sell]');
  await A.waitForSelector('.mkform');
  check('nothing can be published before it has a name and a category', await A.$eval('button[name=mk-publish]', (e) => e.disabled));
  await A.setInputFiles('input[name=mk-photos]', [await pic(A, 1), await pic(A, 2), await pic(A, 3, 900, 1400)]);
  await A.waitForSelector('[data-shot="2"]');
  await A.fill('input[name=mk-title]', `Film camera ${word}`);
  await A.selectOption('select[name=mk-category]', 'electronics');
  await A.fill('input[name=mk-price]', '12o');
  check('a price that is no number is refused in the form', (await A.$('.mkform .error')) && await A.$eval('button[name=mk-publish]', (e) => e.disabled));
  await A.fill('input[name=mk-price]', '120');
  await A.fill('input[name=mk-place]', 'Lisbon');
  await A.fill('textarea[name=mk-body]', 'Works well.\nComes with a case and two films.\n\nCollect it in Lisbon or I send it.');
  check('the form says that a listing is public', /public/i.test(await A.textContent('.mkpublic')));
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/form.png` });
  await A.click('button[name=mk-publish]');
  await A.waitForSelector('.mkone');
  const link = (await A.textContent('[data-mk-link]')).trim(), id = link.split('/').pop();
  check('the published listing shows its address', /^https:\/\/gatecape\.app\/market\/[a-z2-9]{10}$/.test(link));
  await A.waitForSelector('.mkphoto img');
  check('its owner has no Message button, but Change and Mark as sold', !(await A.$('button[name=mk-message]')) && (await A.$('button[name=mk-edit]')) && (await A.$('button[name=mk-sold]')));
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/mine.png` });
  await A.click('button[name=mk-copy]');
  check('Copy link copies the address', (await A.evaluate(() => navigator.clipboard.readText())) === link);

  // ---------- what anybody gets ----------
  const one = await get(`/market/${id}`), all = await get(`/market?q=${word}`);
  const o = JSON.parse(one.text);
  check('the listing is open with no account', one.status === 200 && o.title === `Film camera ${word}` && o.price === 12000 && o.currency === 'EUR' && o.place === 'Lisbon' && o.photos === 3 && /two films/.test(o.body));
  check('it names the seller as their public profile does', o.seller.name === aName && o.seller.username === nick);
  check('it carries no account id, no email and no moment', !one.text.includes(a) && !all.text.includes(a) && !one.text.includes('@x.com') && o.at % 86_400_000 === 43_200_000);
  check('search engines are asked to leave it out', one.robots === 'noindex' && all.robots === 'noindex');
  check('the list has it, without the long text', JSON.parse(all.text).listings.length === 1 && JSON.parse(all.text).listings[0].body === undefined);
  check('a search for other words does not', JSON.parse((await get(`/market?q=${word}%20bicycle`)).text).listings.length === 0 && JSON.parse((await get(`/market?q=${word}&category=books`)).text).listings.length === 0 && JSON.parse((await get(`/market?q=${word}&kind=want`)).text).listings.length === 0);
  const photo = await fetch(`${API}/market/${id}/photo/0`), bytes = Buffer.from(await photo.arrayBuffer());
  const small = Buffer.from(await (await fetch(`${API}/market/${id}/photo/2?small`)).arrayBuffer());
  const dims = (buf) => { for (let i = 2; i < buf.length;) { if (buf[i + 1] === 0xc0) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + buf.readUInt16BE(i + 2); } return [0, 0]; };
  check('a photo is a plain JPEG of at most 1600 points', photo.headers.get('content-type') === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8 && Math.max(...dims(bytes)) === 1600 && bytes.length <= 400 * 1024);
  check('with nothing in it but the picture', !bytes.includes('Exif') && !bytes.includes('IMG_secret') && !bytes.subarray(0, 600).some((x, i, arr) => x === 0xff && arr[i + 1] >= 0xe0 && arr[i + 1] <= 0xef));
  check('the small picture keeps the photo\u2019s shape', (() => { const [w, h] = dims(small); return Math.max(w, h) === 400 && h > w; })());
  check('there is no fourth photo, and no listing under another address', (await get(`/market/${id}/photo/3`)).status === 404 && (await get('/market/aaaaaaaaaa')).status === 404 && (await get('/market/..%2fme')).status === 404);

  // ---------- a visitor with no account ----------
  const V = await open(`/market/${id}`);
  await V.waitForSelector(`.mkone[data-listing="${id}"]`);
  await V.waitForSelector('.mkphoto img');
  check('a visitor reads the listing at its address', /Film camera/.test(await V.textContent('.mkone h2')) && /120/.test(await V.textContent('[data-price]')) && /Lisbon/.test(await V.textContent('.mkfacts')));
  check('with the seller\u2019s name and the way to their profile', (await V.textContent('.mkseller')).includes(aName) && (await V.getAttribute('.mkseller a', 'href')) === `https://gatecape.app/profiles/${nick}`);
  check('the page asks search engines to leave it out', (await V.getAttribute('meta[name=robots]', 'content')) === 'noindex');
  check('a visitor cannot report or change anything', !(await V.$('button[name=mk-report], button[name=mk-edit], button[name=mk-delete]')));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/visitor.png` });
  await V.click('.mkphoto .mknext');
  await V.waitForFunction(() => /2 \/ 3/.test(document.querySelector('.mkcount')?.textContent ?? ''));
  await V.click('button[name=mk-back]');
  await V.fill('input[name=mk-find]', word);
  await V.waitForSelector(`.mkcard[data-listing="${id}"] .mkthumb img`);
  check('the list shows it as a card with its picture and price', /120/.test(await V.textContent(`.mkcard[data-listing="${id}"] .mkprice`)));
  if (SHOTS) { await V.fill('input[name=mk-find]', ''); await V.waitForSelector('.mkcard'); await V.waitForTimeout(600); await V.screenshot({ path: `${SHOTS}/list.png` }); await V.fill('input[name=mk-find]', word); }
  await V.click(`.mkcard[data-listing="${id}"]`);
  await V.click('button[name=mk-message]');
  await V.waitForSelector('[data-opensmarket]');
  check('Message leads a visitor to the sign-in, and the address stays', new globalThis.URL(V.url()).pathname === `/market/${id}`);
  await V.close();
  const N = await open('/market/zzzzzzzzzz');
  await N.waitForSelector('[data-mk-gone]');
  check('an address with no listing says so', true);
  await N.close();

  // ---------- somebody with an account, on a phone ----------
  await B.goto(`${URL}/market/${id}`);
  await B.waitForSelector(`.mkone[data-listing="${id}"]`);
  await B.waitForSelector('.mkphoto img');
  check('signed in, the address opens the listing in the Market', await B.$('.sidebar, .appwrap'));
  check('it fits a phone', await B.$eval('.modal.market', (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1; }));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/phone.png` });
  check('another account cannot change, close or delete it', (await api(B, 'PUT', `/me/market/${id}`, { kind: 'sell', title: 'Mine now', price: 1, currency: 'EUR', category: 'other', photos: [{ keep: 0 }] })).status === 404
    && (await api(B, 'POST', `/me/market/${id}/state`, { state: 'sold' })).status === 404 && (await api(B, 'DELETE', `/me/market/${id}`)).status === 404);
  check('nor read the photos of a listing through a kept place of its own', await (async () => {
    const mine = (await api(B, 'POST', '/me/market', { kind: 'want', title: `Tripod ${word}`, price: null, currency: 'EUR', category: 'electronics', photos: [] })).body;
    const r = await api(B, 'PUT', `/me/market/${mine.id}`, { kind: 'want', title: `Tripod ${word}`, price: null, currency: 'EUR', category: 'electronics', photos: [{ keep: 0 }] });
    return r.status === 400 && mine.photos === 0;
  })());
  check('a file that is no plain JPEG is refused', (await api(B, 'POST', '/me/market', { kind: 'sell', title: 'Bad photo', price: 1, currency: 'EUR', category: 'other', photos: [{ jpeg: Buffer.from('GIF89a' + 'x'.repeat(400)).toString('base64'), thumb: Buffer.from('GIF89a' + 'x'.repeat(400)).toString('base64') }] })).status === 400);
  check('words are tidied and limits hold', await (async () => {
    const r = await api(B, 'POST', '/me/market', { kind: 'sell', title: `  Lamp\u202e  ${word}\n\n`, body: 'a\u0000b', price: 0, currency: 'EUR', category: 'home', photos: [] });
    const long = await api(B, 'POST', '/me/market', { kind: 'sell', title: 'x'.repeat(81), price: 1, currency: 'EUR', category: 'home', photos: [] });
    const cur = await api(B, 'POST', '/me/market', { kind: 'sell', title: 'Coin', price: 1, currency: 'XXX', category: 'home', photos: [] });
    return r.status === 200 && r.body.title === `Lamp ${word}` && r.body.body === 'a b' && long.status === 400 && cur.status === 400;
  })());
  const wanted = JSON.parse((await get(`/market?q=${word}&kind=want`)).text).listings;
  check('a private profile publishes without a name', wanted.length === 1 && wanted[0].seller.name === '' && wanted[0].seller.username === null);

  await B.click('button[name=mk-message]');
  await B.waitForSelector('.composer textarea', { timeout: 30000 });
  await B.waitForFunction((l) => document.querySelector('.composer textarea')?.value.includes(l), link);
  check('Message opens a chat with the seller, the listing\u2019s address in the message field', true);
  check('and sends nothing by itself', (await A.evaluate(() => [...capetown.conversations.values()].filter((c) => c.kind === 'direct' && !c.saved).length)) === 0 || !(await A.$('.msg:has-text("gatecape.app/market")')));
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/chat-phone.png` });

  // ---------- change, sold, taken back ----------
  await A.click('button[name=mk-edit]');
  await A.waitForSelector('.mkform [data-shot="2"]');
  await A.click('[data-shot="2"] button[name=mk-shot-first]');
  await A.click('[data-shot="2"] .mkdrop');
  await A.fill('input[name=mk-price]', '95.50');
  await A.click('button[name=mk-publish]');
  await A.waitForSelector('.mkone');
  const after = JSON.parse((await get(`/market/${id}`)).text);
  const first = Buffer.from(await (await fetch(`${API}/market/${id}/photo/0`)).arrayBuffer());
  check('a change keeps the address, takes the new price and the photos in their new order', after.price === 9550 && after.photos === 2 && dims(first)[1] > dims(first)[0] && (await get(`/market/${id}/photo/2`)).status === 404);
  await A.click('button[name=mk-sold]');
  await A.waitForSelector('[data-sold]');
  check('sold: still readable at its address, marked, and out of the list', JSON.parse((await get(`/market/${id}`)).text).state === 'sold' && !JSON.parse((await get(`/market?q=${word}`)).text).listings.some((l) => l.id === id));
  await A.click('button[name=mk-reopen]');
  await A.waitForSelector('button[name=mk-hide]');
  await A.click('button[name=mk-hide]');
  await A.waitForSelector('button[name=mk-reopen]');
  check('taken back: nobody else reads it or its photos', (await get(`/market/${id}`)).status === 404 && (await get(`/market/${id}/photo/0`)).status === 404 && (await api(B, 'POST', `/market/${id}/contact`)).status === 404);
  await A.click('button[name=mk-reopen]');
  await A.waitForSelector('button[name=mk-sold]');
  await db.query('UPDATE market_listings SET fresh = fresh - $2 WHERE id=$1', [id, 61 * 86_400_000]);
  check('after 60 days it leaves the list but keeps its address, marked as ended', JSON.parse((await get(`/market/${id}`)).text).ended === true && !JSON.parse((await get(`/market?q=${word}`)).text).listings.some((l) => l.id === id));
  await db.query('UPDATE market_listings SET fresh = $2 WHERE id=$1', [id, Date.now()]);

  // ---------- a report, and a moderator takes it down ----------
  await B.click('.chatview button.back, button.icon.back');
  await market(B);
  await B.fill('input[name=mk-find]', `camera ${word}`);
  await B.click(`.mkcard[data-listing="${id}"]`);
  await B.click('button[name=mk-report]');
  await B.check('.mkreport input[value=illegal]');
  await B.click('button[name=mk-sendreport]'); await B.click('button[name=mk-reportdone]');
  const rep = (await db.query('SELECT listing, reason FROM reports WHERE target=$1', [a])).rows;
  check('the report names the listing', rep.length === 1 && rep[0].listing === id && rep[0].reason === 'illegal');
  check('one\u2019s own listing cannot be reported', (await api(A, 'POST', '/reports', { listing: id, reason: 'spam' })).status === 404);
  const M = await open();
  await signIn(M, mail('m'));
  const cdp = await M.context().newCDPSession(M); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  check('a photo for moderators is not for everybody', (await api(B, 'GET', `/mod/market/${id}/photo/0`)).status !== 200);
  await db.query("UPDATE users SET username=$2, role='moderator' WHERE id=$1", [await idOf(M), `mm${s % 1e9}`]);
  const settings = async () => { await M.click('button[title="Menu"]'); await M.click('.menu button:has-text("Settings")'); await M.waitForSelector('.settings'); };
  await settings();
  await M.click('.settings .rowbtn:has-text("Privacy and Security")'); await M.click('.settings .rowbtn:has-text("Passkeys")');
  await M.fill('input[name=passkeyname]', 'Test key'); await M.click('.passkeys button:has-text("Add a passkey")');
  await M.click('.modal.confirm button:has-text("Continue")'); await M.waitForSelector('.codelist', { timeout: 15000 });
  await M.click('.modal.codes button:has-text("I saved them")'); await M.waitForSelector('.passkey:has-text("Test key")');
  await M.reload(); await M.waitForSelector('.sidebar');
  await settings(); await M.click('.settings .rowbtn:has-text("Moderation")');
  const box = `.modcase[data-target="${a}"] [data-modlisting="${id}"]`;
  await M.waitForSelector(box, { timeout: 15000 });
  check('the moderator reads the listing, and sees its photos only on a press', /Film camera/.test(await M.textContent(box)) && !(await M.$(`${box} img`)));
  await M.click(`${box} button[name=showlisting]`); await M.waitForSelector(`${box} img`);
  if (SHOTS) await M.screenshot({ path: `${SHOTS}/moderation.png` });
  await M.click(`${box} button[name=removelisting]`);
  await M.waitForSelector(box, { state: 'detached' });
  check('taken down: gone for everybody, its photos deleted', (await get(`/market/${id}`)).status === 404 && (await db.query('SELECT 1 FROM market_photos WHERE listing=$1', [id])).rowCount === 0);
  await A.click('button[name=mk-back]'); await A.click(`button[name=mk-own][data-listing="${id}"]`);
  await A.waitForSelector('.mkone .error:has-text("moderator")');
  check('the owner is told, and cannot bring it back', !(await A.$('button[name=mk-edit], button[name=mk-reopen]')) && (await api(A, 'POST', `/me/market/${id}/state`, { state: 'open' })).status === 404
    && (await api(A, 'PUT', `/me/market/${id}`, { kind: 'sell', title: 'Again', price: 1, currency: 'EUR', category: 'other', photos: [] })).status === 404);
  await A.click('button[name=mk-delete]');
  await A.waitForSelector('.mksaid');
  check('deleting removes it for good', (await db.query('SELECT 1 FROM market_listings WHERE id=$1', [id])).rowCount === 0);

  // ---------- a suspended account ----------
  const mineB = JSON.parse((await get(`/market?q=${word}`)).text).listings.map((l) => l.id);
  await db.query("UPDATE users SET suspended_until = now() + interval '1 day' WHERE id=$1", [await idOf(B)]);
  check('listings of a suspended account are not shown', mineB.length === 2 && (await get(`/market/${mineB[0]}`)).status === 404 && (await get(`/market/${mineB[1]}`)).status === 404 && JSON.parse((await get(`/market?q=${word}`)).text).listings.length === 0);
  // Google's sign-in script is not reachable where the tests run.
  const bad = errors.filter((e) => !/gis is not defined/.test(e));
  check('no errors in the pages', bad.length === 0);
  if (bad.length) console.log(bad);
} catch (e) { ok = false; console.log('FAIL', e.stack ?? e.message); for (const [n, p] of [['A', A], ['B', B]]) await p.screenshot({ path: `/tmp/e2e/market-${n}.png` }).catch(() => {}); } finally { await db.end().catch(() => {}); await b.close(); }
console.log(ok ? 'MARKET OK' : 'MARKET FAILED');
process.exit(ok ? 0 : 1);
