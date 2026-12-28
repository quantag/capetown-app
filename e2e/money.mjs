// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Tools: Money. This test plays Monobank inside the browser (no request leaves it). The token goes into the
// Vault and to the bank only; nothing asks by itself; cards, jars, the sum in another currency, the rows of an account,
// earlier rows, the bank's pause of a minute, a refused token, locking, and disconnecting.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS ?? '';
const errors = [], bank = [], ours = [];
let ok = true, mode = 'ok';
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const TOKEN = 'uA1b2C3d4E5f6G7h8I9j0K_lMnOpQrStUvWxYz-12345', BAD = 'xA1b2C3d4E5f6G7h8I9j0K_lMnOpQrStUvWxYz-00000', MASTER = 'lamp otter cobalt ferry';

// ---------- Monobank ----------
const T0 = Math.floor(Date.now() / 1000), DAY = 86400;
const CLIENT = { clientId: 'c1', name: 'Olena Koval', webHookUrl: '', permissions: 'psfj',
  accounts: [
    { id: 'accBlack0001', sendId: 's1', balance: 1523456, creditLimit: 500000, type: 'black', currencyCode: 980, cashbackType: 'UAH', maskedPan: ['537541******1234'], iban: 'UA000000000000000000000001234' },
    { id: 'accUsd00002', sendId: 's2', balance: 120050, creditLimit: 0, type: 'black', currencyCode: 840, maskedPan: ['537541******5678'], iban: 'UA000000000000000000000005678' },
    { id: 'accFop00003', balance: 4000000, creditLimit: 0, type: 'fop', currencyCode: 980, maskedPan: [], iban: 'UA000000000000000000000009012' },
    { id: 'bad id!', balance: 99999999, type: 'black', currencyCode: 980 },
  ],
  jars: [{ id: 'jarSea00004', sendId: 'j1', title: 'To the sea', description: '', currencyCode: 978, balance: 30000, goal: 150000 }],
  managedClients: [{ clientId: 'm1', tin: 1, name: 'FOP Koval', accounts: [{ id: 'accMan00005', balance: 777700, creditLimit: 0, type: 'fop', currencyCode: 980, iban: 'UA000000000000000000000003456' }] }] };
const RATES = [{ currencyCodeA: 840, currencyCodeB: 980, date: T0, rateBuy: 41, rateSell: 43 }, { currencyCodeA: 978, currencyCodeB: 980, date: T0, rateBuy: 45, rateSell: 47 }, { currencyCodeA: 985, currencyCodeB: 980, date: T0, rateCross: 10.5 }];
const row = (i, time, amount, more = {}) => ({ id: `row${i}`, time, description: amount > 0 ? 'Salary' : `Coffee shop ${i}`, mcc: 5812, hold: false, amount, operationAmount: amount, currencyCode: 980, commissionRate: 0, cashbackAmount: 0, balance: 1000000 + amount, ...more });
function rows(from, to) {
  const all = [row(1, T0 - 3600, -8500, { hold: true }), row(2, T0 - 2 * DAY, -120000, { description: 'Hotel Lisboa', operationAmount: -2600, currencyCode: 978 }), row(3, T0 - 3 * DAY, 5000000), ...Array.from({ length: 9 }, (_, i) => row(10 + i, T0 - (5 + i) * DAY, -(1000 + i * 100))),
    row(40, T0 - 40 * DAY, -77700, { description: 'Old bookshop' }), row(41, T0 - 45 * DAY, 250000, { description: 'A gift', counterName: 'Petro' })];
  return all.filter((r) => r.time >= from && r.time <= to).sort((a, b) => b.time - a.time);
}
const answer = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-token', 'access-control-allow-methods': 'GET,POST' }, body: JSON.stringify(body) });
async function play(ctx) {
  await ctx.route('https://api.monobank.ua/**', (r) => {
    const q = r.request(), u = new URL(q.url()), token = q.headers()['x-token'];
    if (q.method() === 'OPTIONS') return answer(r, 200, {});
    bank.push({ path: u.pathname, token, method: q.method(), cookie: q.headers().cookie, referer: q.headers().referer });
    if (u.pathname === '/bank/currency') return answer(r, 200, RATES);
    if (mode === 'down') return r.abort();
    if (mode === 'wait') return answer(r, 429, { errorDescription: 'Too many requests' });
    if (token !== TOKEN || mode === 'refused') return answer(r, 403, { errorDescription: "Unknown 'X-Token'" });
    if (u.pathname === '/personal/client-info') return answer(r, 200, CLIENT);
    const m = /^\/personal\/statement\/(\w+)\/(\d+)\/(\d+)$/.exec(u.pathname);
    if (m) return answer(r, 200, m[1] === 'accBlack0001' ? rows(+m[2], +m[3]) : []);
    return answer(r, 404, {});
  });
}

const b = await chromium.launch(), s = Date.now(), W = '.modal.money';
const state = (p, x) => p.waitForSelector(`${W}[data-money=${x}]`, { timeout: 15_000 });
const guard = async (p) => { const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } }); };
const tools = async (p, phone) => { if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); } await p.click('button[name=folder-life]'); };
async function open(opts, email) {
  const ctx = await b.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', ...opts }), p = await ctx.newPage();
  await play(ctx);
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => { if (!r.url().startsWith('https://api.monobank.ua/')) ours.push(`${r.url()} ${r.postData() ?? ''} ${JSON.stringify(r.headers())}`); });
  p.on('websocket', (w) => w.on('framesent', (f) => ours.push(String(f.payload))));
  await p.goto(URL_); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  return p;
}
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {}) : null);
const unlock = async (p, word = MASTER) => { await p.waitForSelector('.vaskbox input[type=password], .vaskbox button[name=vault-face]'); if (await p.$('.vaskbox button[name=vault-face]')) { if (word === MASTER) { await p.click('.vaskbox button[name=vault-face]'); return; } await p.click('.vaskbox button[name=vault-use-password]'); } await p.fill('.vaskbox input[type=password]', word); await p.keyboard.press('Enter'); };
const kept = (p) => p.evaluate(async () => (await import('/src/lib/storage.ts')).secureGet('money'));
const text = (p, sel) => p.textContent(sel).then((t) => t.replace(/[\u00a0\u202f]/g, ' '));
const fits = (p) => p.evaluate(() => { const m = document.querySelector('.modal.money'), body = m.querySelector('.body'); return body.scrollWidth <= body.clientWidth + 1 && m.getBoundingClientRect().right <= innerWidth + 1; });
const later = async (p, ms) => { await p.clock.fastForward(ms); await p.waitForTimeout(150); };

try {
  const A = await open({ viewport: { width: 1200, height: 900 } }, `mn${s}@x.com`);
  await tools(A); await A.click('button[name=tool-money]'); await state(A, 'novault');
  check('without a Vault it says so, and has nowhere to type a token', !(await A.$('input[name=money-token]')) && /needs your Vault/.test(await A.textContent(W)));
  await A.click(`${W} button[aria-label=Close]`);
  await guard(A);
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await A.waitForTimeout(2000); await A.waitForSelector('.sidebar');
  await A.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  await A.clock.install();
  if (!(await A.isVisible('button[name=tool-money]'))) await tools(A);
  await A.click('button[name=tool-money]'); await state(A, 'connect'); await shot(A, 'connect');
  check('opening it asks no bank and no Vault', bank.length === 0 && !(await A.$('.vaskbox')));

  // ---------- connecting ----------
  await A.fill('input[name=money-token]', 'my token is on the fridge'); await A.click('button[name=money-connect]'); await A.waitForSelector(`${W} .error`);
  check('what is no token goes nowhere', bank.length === 0 && /does not look like a token/.test(await A.textContent(`${W} .error`)));
  await A.fill('input[name=money-token]', BAD); await A.click('button[name=money-connect]'); await A.waitForSelector(`${W} .error:has-text("does not accept")`);
  check('a token the bank refuses is not kept', !(await A.$('.vaskbox')) && !(await kept(A))?.entry);
  await A.fill('input[name=money-token]', TOKEN); await A.click('button[name=money-connect]'); await A.waitForSelector('.vaskbox');
  check('the Vault says what it is opened for', /To keep your Monobank token/.test(await A.textContent('.vaskbox')));
  await A.click('.vaskbox button[aria-label=Close]'); await A.waitForSelector(`${W} .error:has-text("nothing is connected")`);
  check('with the Vault shut nothing is connected', (await A.getAttribute(W, 'data-money')) === 'connect' && !(await kept(A))?.entry);
  await A.clock.fastForward(61_000);
  await A.click('button[name=money-connect]'); await unlock(A); await state(A, 'open'); await A.waitForSelector('[data-total]');
  let k = await kept(A);
  check('the device keeps the name of the Vault entry, and not the token', typeof k.entry === 'string' && !JSON.stringify(k).includes(TOKEN));
  const entry = await A.evaluate(async ([m, id]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const e = await v.reveal(id); v.lock(); return e; }, [MASTER, k.entry]);
  check('the token is in the Vault, with the bank\u2019s address', entry.secret === TOKEN && entry.name === 'Monobank token' && entry.site === 'https://api.monobank.ua/' && entry.kind === 'key');
  check('the Vault is shut again', await A.evaluate(async () => !(await import('/src/lib/vault/vault.ts')).isOpen()));

  // ---------- what it shows ----------
  // Own money: 15 234.56 - 5 000 credit = 10 234.56; 1 200.50 USD at 42 = 50 421; 40 000; the jar 300 EUR at 46 = 13 800. The managed account is not counted.
  check('the sum of everything, in hryvnias', (await text(A, '[data-total] .mnbig')) === '114 455.56 UAH', await text(A, '[data-total] .mnbig'));
  check('cards, the jar and the managed account, and no account with a made-up id', (await A.locator('button[name=money-account]').count()) === 5 && /To the sea/.test(await A.textContent(W)) && /FOP Koval/.test(await A.textContent(W)));
  check('a card shows own money and names the credit limit', /10 234\.56 UAH/.test(await text(A, '[data-account=accBlack0001]')) && /credit limit 5 000\.00 UAH/.test(await text(A, '[data-account=accBlack0001]')) && /1234/.test(await text(A, '[data-account=accBlack0001]')));
  check('another currency says about how much it is', /about 50 421\.00 UAH/.test(await text(A, '[data-account=accUsd00002]')));
  await shot(A, 'overview'); if (SHOTS) await A.locator(W).screenshot({ path: `${SHOTS}/modal-overview.png` });
  await A.click('button[name=money-in-USD]');
  check('the sum in dollars', (await text(A, '[data-total] .mnbig')) === '2 725.13 USD', await text(A, '[data-total] .mnbig'));
  check('the choice is kept', (await kept(A)).show === 840);
  check('the bank answers once a minute, so the button waits', await A.isDisabled('button[name=money-again]'));
  await A.click('button[name=money-in-UAH]');

  // ---------- the rows of an account ----------
  await A.click('[data-account=accBlack0001]'); await A.waitForSelector('[data-rows="12"]');
  check('the rows of 31 days, with in and out', /In 50 000\.00 UAH/.test(await text(A, '.mnflow')) && /Out 1 411\.00 UAH/.test(await text(A, '.mnflow')), await text(A, '.mnflow'));
  check('a hold and a purchase in another currency are marked', /on hold/.test(await A.textContent('[data-row=row1]')) && /−26\.00 EUR/.test(await text(A, '[data-row=row2]')) && /\+50 000\.00 UAH/.test(await text(A, '[data-row=row3]')));
  await A.fill('input[name=money-find]', 'hotel'); await A.waitForSelector('[data-rows="1"]');
  check('finding a row', /Out 1 200\.00 UAH/.test(await text(A, '.mnflow'))); await A.fill('input[name=money-find]', '');
  await shot(A, 'rows'); if (SHOTS) await A.locator(W).screenshot({ path: `${SHOTS}/modal-rows.png` });
  check('earlier rows wait for the bank\u2019s minute', await A.isDisabled('button[name=money-earlier]') && /in \d+ s/.test(await A.textContent('button[name=money-earlier]')));
  await later(A, 61_000);
  const before = bank.length; await A.click('button[name=money-earlier]'); await A.waitForSelector('[data-rows="14"]');
  const asked = bank.slice(before).map((x) => x.path.split('/'));
  check('the 31 days before, asked once and joined on', asked.length === 1 && +asked[0][5] - +asked[0][4] === 2682000 && /Old bookshop/.test(await A.textContent('.mnrows')) && /Petro/.test(await A.textContent('.mnrows')));
  await A.click('button[name=money-back]');
  await A.click('[data-account=jarSea00004]'); await A.waitForSelector('[data-rows="0"]', { state: 'attached' });
  check('a jar with nothing in this time says so', /Nothing came in or went out/.test(await A.textContent(W))); await A.click('button[name=money-back]');

  // ---------- the bank says no ----------
  await later(A, 61_000); mode = 'wait'; await A.click('button[name=money-again]'); await A.waitForSelector(`${W} .error:has-text("once a minute")`);
  check('too early for the bank: said, and the sums stay', (await text(A, '[data-total] .mnbig')) === '114 455.56 UAH');
  await later(A, 61_000); mode = 'down'; await A.click('button[name=money-again]'); await A.waitForSelector(`${W} .error:has-text("No connection")`);
  await later(A, 61_000); mode = 'refused'; await A.click('button[name=money-again]'); await A.waitForSelector(`${W} .error:has-text("does not accept")`);
  check('a token that was deleted at the bank is said', true); mode = 'ok';

  // ---------- locked ----------
  await A.click('button[name=money-lock]'); await state(A, 'locked');
  check('locked: no sum is in the page', !/114|Olena/.test(await text(A, W))); await shot(A, 'locked');
  await A.click('button[name=money-open]'); await unlock(A, 'a wrong password'); await A.waitForSelector('.vaskbox .error'); await A.click('.vaskbox button[aria-label=Close]');
  await A.waitForSelector(`${W} .error:has-text("not opened")`); check('a Vault that stays shut shows nothing', (await A.getAttribute(W, 'data-money')) === 'locked');
  await later(A, 61_000);
  await A.click('button[name=money-open]'); await unlock(A); await state(A, 'open'); await A.waitForSelector('[data-total]');
  check('opened again with the Vault', (await text(A, '[data-total] .mnbig')) === '114 455.56 UAH');
  await later(A, 5 * 60_000 + 2000); await state(A, 'locked');
  check('five minutes without a touch lock it', true);
  await A.click(`${W} button[aria-label=Close]`); await A.click('button[name=tool-money]'); await state(A, 'locked');
  check('opened anew it is locked and asks nothing by itself', !(await A.$('.vaskbox')));

  // ---------- where the token went ----------
  check('the bank got the token in every question about the person, and no cookie or address of the page', bank.filter((x) => x.path.startsWith('/personal/')).every((x) => (x.token === TOKEN || x.token === BAD) && !x.cookie && !x.referer) && bank.every((x) => x.method === 'GET'));
  check('the rates are asked without the token', bank.filter((x) => x.path === '/bank/currency').every((x) => !x.token));
  check('only reading calls were made', bank.every((x) => /^\/(bank\/currency|personal\/client-info|personal\/statement\/\w+\/\d+\/\d+)$/.test(x.path)));
  check('nothing of the bank went to our server', !ours.some((x) => x.includes(TOKEN) || x.includes(BAD) || /Olena|accBlack|monobank/i.test(x)), ours.find((x) => x.includes(TOKEN) || /Olena|accBlack|monobank/i.test(x))?.slice(0, 200));

  // ---------- disconnecting ----------
  await A.click('button[name=money-leave]'); await A.click('button[name=money-leaveyes]'); await unlock(A); await state(A, 'connect');
  check('disconnected: nothing is kept, and it says what to do at the bank', !(await kept(A)) && /deleted from the Vault/.test(await A.textContent('.mnnote')) && /bank.s page/.test(await A.textContent('.mnnote')));
  check('the token is out of the Vault', await A.evaluate(async ([m, id]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const e = await v.reveal(id); v.lock(); return !e || !!e.gone; }, [MASTER, k.entry]));
  await A.context().close();

  // ---------- a phone ----------
  const P = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `mp${s}@x.com`);
  await guard(P); await P.evaluate(() => import('/src/lib/vault/vault.ts')).catch(() => {}); await P.waitForTimeout(1000); await P.waitForSelector('.tabbar');
  await P.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.create(m, 'me'); v.lock(); }, MASTER);
  if (!(await P.isVisible('button[name=tool-money]'))) await tools(P, true);
  await P.click('button[name=tool-money]'); await state(P, 'connect'); check('connecting fits on a phone', await fits(P)); await shot(P, 'phone-connect');
  await P.click('button[name=money-fromvault]'); await unlock(P); await P.waitForSelector(`${W} .error:has-text("no Monobank token in your Vault")`);
  check('a Vault with no token says so', (await P.getAttribute(W, 'data-money')) === 'connect');
  // As on a second device: the Vault brought the token along.
  await P.evaluate(async ([m, t]) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); await v.save({ kind: 'key', name: 'Monobank token', site: 'https://api.monobank.ua/', secret: t }); v.lock(); }, [MASTER, TOKEN]);
  await P.click('button[name=money-fromvault]'); await unlock(P); await state(P, 'open'); await P.waitForSelector('[data-total]');
  check('the token is taken from the Vault, and no second entry is made', await P.evaluate(async (m) => { const v = await import('/src/lib/vault/vault.ts'); await v.checkHere(); await v.openByPassword(m); const n = v.list().length; v.lock(); return n === 1; }, MASTER));
  check('the accounts fit on a phone', await fits(P)); await shot(P, 'phone');
  await P.click('[data-account=accBlack0001]'); await P.waitForSelector('[data-rows="12"]'); check('the rows fit on a phone', await fits(P)); await shot(P, 'phone-rows');
  await P.setViewportSize({ width: 320, height: 568 }); check('and on a small one', await fits(P));
  await P.click('button[name=money-back]'); check('the accounts too', await fits(P));
  await P.context().close();
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
