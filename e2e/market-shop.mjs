// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Shops in the Market: a business publishes listings under its own name ("Sell as"). Such a listing shows the
// business as the seller and never the person who typed it; everybody in the business changes it, only its owner
// and admins change a price or delete it; whoever writes about it writes to the business. The shop of a business
// can be read by anybody, and is gone while a moderator has taken the business down.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080';
const SHOTS = process.env.MARKET_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (path = '/', size = { width: 1180, height: 860 }) => {
  const ctx = await b.newContext({ viewport: size });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL + path);
  return p;
};
async function signIn(p, email) { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
const s = Date.now(), nick = `Shop${s % 1e7}`, mail = (x) => `ms${x}${s}@x.com`, word = `zs${s}`, NAME = 'Harbour Cycles';
const idOf = (p) => p.evaluate(() => capetown.me.id);
const api = (p, method, path, body) => p.evaluate(async ([m, path, body]) => {
  const r = await fetch(`http://localhost:8080${path}`, { method: m, headers: { authorization: `Bearer ${capetown.session.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [method, path, body]);
const get = async (path) => { const r = await fetch(API + path); return { status: r.status, text: await r.text(), body: null, cors: r.headers.get('access-control-allow-origin') }; };
const json = async (path) => JSON.parse((await get(path)).text);
const market = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-business]'); await p.click('button[name=tool-market]'); await p.waitForSelector('.modal.market'); };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown' });
await db.connect();
const item = (title, price, more = {}) => ({ kind: 'sell', title: `${title} ${word}`, price, currency: 'EUR', category: 'sport', photos: [], ...more });

const O = await open(), S = await open(), C = await open();
try {
  await signIn(O, mail('o')); await signIn(S, mail('s')); await signIn(C, mail('c'));
  const [oId, sId] = [await idOf(O), await idOf(S)];
  const oName = await O.evaluate(() => capetown.me.name);
  const biz = (await api(O, 'POST', '/businesses', { username: nick, name: NAME, category: 'shop' })).body;
  check('a business is there', biz?.id);
  check('staff is invited and accepts', (await api(O, 'POST', `/businesses/${biz.id}/members`, { userId: sId, role: 'staff' })).status === 200 && (await api(S, 'POST', `/businesses/${biz.id}/answer`, { accept: true })).status === 200);
  await O.evaluate(() => capetown.syncBusiness()); await S.evaluate(() => capetown.syncBusiness());

  // ---------- the owner sells as the business ----------
  await market(O);
  await O.click('button[name=mk-sell]');
  await O.waitForSelector('select[name=mk-as]');
  check('the form offers to sell as the business', (await O.$$eval('select[name=mk-as] option', (o) => o.map((x) => x.textContent))).some((t) => t.includes(NAME)));
  await O.selectOption('select[name=mk-as]', biz.id);
  await O.fill('input[name=mk-title]', `City bike ${word}`);
  await O.selectOption('select[name=mk-category]', 'sport');
  await O.fill('input[name=mk-price]', '240');
  check('the form says who will be written to', (await O.textContent('.mkpublic')).includes(`write to ${NAME}`));
  if (SHOTS) await O.screenshot({ path: `${SHOTS}/shop-form.png` });
  await O.click('button[name=mk-publish]');
  await O.waitForSelector('.mkone [data-mk-ofshop]');
  const id = await O.getAttribute('.mkone', 'data-listing');
  const pub = await get(`/market/${id}`), one = JSON.parse(pub.text);
  check('the listing names the business as the seller', one.seller.name === NAME && one.seller.username === nick && one.seller.business === biz.id);
  check('and nothing of the person who typed it', !pub.text.includes(oId) && !(oName && pub.text.includes(oName)));
  check('in the list it carries the business too', (await json(`/market?q=${word}`)).listings.some((l) => l.id === id && l.seller.business === biz.id && l.seller.logo === undefined));

  // ---------- who may do what ----------
  const same = item('City bike', 24000);
  check('staff changes the words', (await api(S, 'PUT', `/me/market/${id}`, { ...same, title: `City bike, serviced ${word}` })).status === 200);
  check('staff does not change the price', (await api(S, 'PUT', `/me/market/${id}`, { ...same, price: 100 })).status === 403 && (await api(S, 'PUT', `/me/market/${id}`, { ...same, currency: 'USD' })).status === 403 && (await json(`/market/${id}`)).price === 24000);
  check('staff does not delete', (await api(S, 'DELETE', `/me/market/${id}`)).status === 403);
  const second = (await api(S, 'POST', '/me/market', item('Helmet', 3500, { business: biz.id }))).body;
  check('staff publishes for the business', second?.business?.id === biz.id && second.business.role === 'staff');
  check('staff marks as sold and lists again', (await api(S, 'POST', `/me/market/${second.id}/state`, { state: 'sold' })).status === 200 && (await api(S, 'POST', `/me/market/${second.id}/state`, { state: 'open' })).status === 200);
  check('everybody in the business has its listings among their own', (await api(S, 'GET', '/me/market')).body.filter((m) => m.business?.id === biz.id).length === 2 && (await api(O, 'GET', '/me/market')).body.some((m) => m.id === second.id && m.business.role === 'owner'));
  check('an outsider cannot publish for it, change, close or delete', (await api(C, 'POST', '/me/market', item('Fake', 1, { business: biz.id }))).status === 403
    && (await api(C, 'PUT', `/me/market/${id}`, same)).status === 404 && (await api(C, 'POST', `/me/market/${id}/state`, { state: 'sold' })).status === 404 && (await api(C, 'DELETE', `/me/market/${id}`)).status === 404
    && !(await api(C, 'GET', '/me/market')).body.length);
  check('the owner changes the price', (await api(O, 'PUT', `/me/market/${id}`, { ...same, price: 22000 })).status === 200 && (await json(`/market/${id}`)).price === 22000);
  check('nobody of the business is a customer of its own listing', (await api(S, 'POST', `/market/${id}/contact`)).status === 400 && (await api(O, 'POST', `/market/${id}/contact`)).status === 400);
  await market(S);
  await S.click('button[name=mk-mine]');
  await S.click(`button[name=mk-own][data-listing="${id}"]`);
  await S.waitForSelector('.mkone button[name=mk-edit]');
  check('staff sees no Delete', !(await S.$('button[name=mk-delete]')));
  await S.click('button[name=mk-edit]');
  await S.waitForSelector('[data-mk-fixed]');
  check('and the price field is closed for staff', await S.isDisabled('input[name=mk-price]'));

  // ---------- the shop, for anybody ----------
  const shopGet = await get(`/market/business/${biz.id}`), shop = JSON.parse(shopGet.text);
  check('the shop is read with no account', shopGet.status === 200 && shop.business.id === biz.id && shop.business.name === NAME && shop.business.username === nick && shop.count === 2 && shop.listings.length === 2 && shop.listings.every((l) => l.seller.business === biz.id));
  check('it tells nothing of who is in the business', !shopGet.text.includes(oId) && !shopGet.text.includes(sId));
  check('a shop that is not there says so', (await get('/market/business/00000000-0000-4000-8000-000000000000')).status === 404 && (await get('/market/business/nothing')).status === 404);
  const own = (await api(O, 'POST', '/me/market', item('Old lamp', 500))).body;
  check('what its people sell for themselves is not in the shop', !own.business && (await json(`/market/business/${biz.id}`)).count === 2 && (await json(`/market/${own.id}`)).seller.business === undefined);

  // ---------- a customer ----------
  await market(C);
  await C.fill('input[name=mk-find]', `bike ${word}`);
  await C.waitForSelector(`.mkcard[data-listing="${id}"] [data-mk-by]`);
  check('the card names the shop', (await C.textContent(`.mkcard[data-listing="${id}"] [data-mk-by]`)) === NAME);
  await C.click(`.mkcard[data-listing="${id}"]`);
  await C.waitForSelector('[data-mk-seller="business"]');
  check('the listing says who sells: the business, marked as one', (await C.textContent('[data-mk-seller]')).includes(NAME) && await C.$('[data-mk-seller] [data-mk-business]'));
  if (SHOTS) await C.screenshot({ path: `${SHOTS}/shop-listing.png` });
  await C.click('button[name=mk-shop]');
  await C.waitForSelector(`[data-mk-shop="${biz.id}"] .mkcard`);
  check('its shop shows all it sells', (await C.$$(`[data-mk-shop] .mkcard`)).length === 2 && (await C.textContent('.mkshophead')).includes('2 listings'));
  if (SHOTS) await C.screenshot({ path: `${SHOTS}/shop.png` });
  await C.click(`[data-mk-shop] .mkcard[data-listing="${id}"]`);
  await C.waitForSelector(`.mkone[data-listing="${id}"]`);
  await C.click('button[name=mk-back]');
  await C.waitForSelector('[data-mk-shop]');
  check('Back from a listing leads to the shop again', true);
  await C.click(`[data-mk-shop] .mkcard[data-listing="${id}"]`);
  await C.click('button[name=mk-message]');
  await C.waitForSelector('.composer textarea', { timeout: 30000 });
  await C.waitForFunction((l) => document.querySelector('.composer textarea')?.value.includes(l), `/market/${id}`);
  const chat = await C.evaluate((bz) => [...capetown.conversations.values()].filter((c) => c.biz?.id === bz && !c.left).map((c) => ({ users: c.userIds.length, customer: c.biz.customer, name: capetown.groupName(c) })), biz.id);
  check('Message opens the chat with the business, the listing\u2019s address in the message field', chat.length === 1 && chat[0].customer === await idOf(C) && chat[0].name === NAME && chat[0].users === 3);
  if (SHOTS) await C.screenshot({ path: `${SHOTS}/shop-chat.png` });

  // ---------- a report ----------
  check('a report on its listing goes against the business, not against who typed it', await (async () => {
    const r = await api(C, 'POST', '/reports', { listing: second.id, reason: 'spam' });
    const rows = (await db.query('SELECT target, business, listing FROM reports WHERE listing=$1', [second.id])).rows;
    return r.status === 200 && rows.length === 1 && rows[0].target === oId && rows[0].business === biz.id && second.id === rows[0].listing;
  })());
  check('nobody of the business reports its own listing', (await api(S, 'POST', '/reports', { listing: second.id, reason: 'spam' })).status === 404 && (await api(O, 'POST', '/reports', { listing: second.id, reason: 'spam' })).status === 404);

  // ---------- taken down, and deleted ----------
  await db.query('UPDATE businesses SET removed=true WHERE id=$1', [biz.id]);
  check('while the business is taken down its listings and shop are not shown', (await get(`/market/${id}`)).status === 404 && (await get(`/market/business/${biz.id}`)).status === 404
    && !(await json(`/market?q=${word}`)).listings.some((l) => l.seller.business) && (await api(O, 'POST', '/me/market', item('More', 1, { business: biz.id }))).status === 403);
  check('what its owner sells for themselves stays', (await get(`/market/${own.id}`)).status === 200);
  await db.query('UPDATE businesses SET removed=false WHERE id=$1', [biz.id]);
  check('staff who left can do nothing with it any more', (await api(O, 'DELETE', `/businesses/${biz.id}/members/${sId}`)).status === 200 && (await api(S, 'PUT', `/me/market/${second.id}`, item('Helmet', 3500))).status === 404
    && (await get(`/market/${second.id}`)).status === 200 && !(await api(S, 'GET', '/me/market')).body.length);
  check('the owner deletes a listing', (await api(O, 'DELETE', `/me/market/${second.id}`)).status === 200);
  check('the listings go with the business', (await db.query('DELETE FROM businesses WHERE id=$1', [biz.id])).rowCount === 1 && (await db.query('SELECT 1 FROM market_listings WHERE id=$1', [id])).rowCount === 0 && (await get(`/market/${own.id}`)).status === 200);
  // Google's sign-in script is not reachable where the tests run.
  const bad = errors.filter((e) => !/gis is not defined/.test(e));
  check('no errors in the pages', bad.length === 0);
  if (bad.length) console.log(bad);
} catch (e) { ok = false; console.log('FAIL', e.stack ?? e.message); for (const [n, p] of [['O', O], ['S', S], ['C', C]]) await p.screenshot({ path: `/tmp/e2e/market-shop-${n}.png` }).catch(() => {}); } finally { await db.end().catch(() => {}); await b.close(); }
console.log(ok ? 'MARKET SHOP OK' : 'MARKET SHOP FAILED');
process.exit(ok ? 0 : 1);
