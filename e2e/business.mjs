// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Business accounts: somebody makes a business and is its owner, fills its page, invites people with roles; the
// page opens for anybody with no account; the company group and a customer's chat hold everybody of the business
// and follow who joins and who is taken out; nobody else gets into them; roles decide who may do what.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080';
const SHOTS = process.env.BIZ_SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const open = async (path = '/', size = { width: 1000, height: 800 }, scale = 1) => {
  const ctx = await b.newContext({ viewport: size, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL + path);
  return p;
};
async function signIn(p, email) { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); }
const s = Date.now(), nick = `Bakery${s % 1e7}`, mail = (x) => `biz${x}${s}@x.com`;
const until = async (what, fn, ms = 25000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => false); if (v) return check(what, true); if (Date.now() > end) return check(what, false); await new Promise((r) => setTimeout(r, 400)); } };
const me = (p) => p.evaluate(() => capetown.me.id);
const chatsOf = (p) => p.evaluate(() => [...capetown.conversations.values()].filter((c) => c.biz && !c.left).map((c) => ({ id: c.id, customer: c.biz.customer ?? null, users: c.userIds.length, request: !!c.request, name: capetown.groupName(c) })));
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };

// A request with the account's own session, straight to the API: 'ok' or the status it was refused with.
const call = (p, method, path, body) => p.evaluate(async ([api, m, u, bd]) => {
  const r = await fetch(api + u, { method: m, headers: { authorization: `Bearer ${capetown.session.token}`, ...(bd !== undefined ? { 'content-type': 'application/json' } : {}) }, body: bd !== undefined ? JSON.stringify(bd) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [API, method, path, body]);
const as = async (p, method, path, body) => { const r = await call(p, method, path, body); return r.status < 300 ? 'ok' : `${r.status}`; };
const O = await open(), S = await open(), C = await open(), D = await open();
try {
  await signIn(O, mail('owner')); await signIn(S, mail('staff')); await signIn(C, mail('cust')); await signIn(D, mail('dana'));
  const [oId, sId, cId, dId] = [await me(O), await me(S), await me(C), await me(D)];
  await S.evaluate((n) => capetown.setUsername(n), `Sam${s % 1e7}`);

  // ---- a new business ----
  await settingsPage(O, 'Businesses');
  await O.click('button[name=biznew]');
  await O.fill('input[name=bizname]', 'Bay Bakery');
  await O.fill('input[name=bizusername]', `Sam${s % 1e7}`);
  await O.selectOption('select[name=bizcategory]', 'food');
  await O.click('button[name=bizcreate]');
  await O.waitForSelector('[data-biznew] .error');
  check('a @username that a person holds cannot be a business\'s', /taken/.test(await O.textContent('[data-biznew] .error')));
  await O.fill('input[name=bizusername]', nick);
  await O.click('button[name=bizcreate]');
  await O.waitForSelector(`[data-bizmanage="${nick}"]`);
  check('whoever makes a business is its owner', /you are Owner/.test(await O.textContent('[data-bizmanage]')));
  const taken = await S.evaluate((n) => capetown.setUsername(n).then(() => 'ok', (e) => e.message), nick.toLowerCase());
  check('a person cannot take a business\'s @username', /taken/.test(taken));
  const bizId = await O.evaluate(() => capetown.myBusinesses[0].id);

  // ---- its page ----
  await O.fill('textarea[name=bizabout]', 'Bread and cakes, baked every morning.');
  await O.fill('input[name=bizaddress]', '12 Harbour Road, Bayside');
  await O.fill('input[name=bizhours-mon]', '7-18');
  check('hours that cannot be read are not saved', await O.isDisabled('button[name=bizsave]'));
  await O.fill('input[name=bizhours-mon]', '07:00-13:00, 14:00-18:00');
  await O.click('button[name=bizhours-all]');
  await O.fill('input[name=bizhours-sat]', '08:00-12:00');
  await O.fill('input[name=bizphone]', '+49 30 1234567');
  await O.fill('input[name=bizemail]', ['hello', 'bay-bakery.example'].join('@'));
  await O.fill('input[name=bizwebsite]', 'javascript:alert(1)');
  await O.click('button[name=bizsave]');
  await O.waitForSelector('[data-bizpage] [data-bizerror]');
  check('a web site that is no https address is refused', /https/.test(await O.textContent('[data-bizpage] [data-bizerror]')));
  await O.fill('input[name=bizwebsite]', 'bay-bakery.example/menu');
  await O.click('button[name=bizsave]');
  await O.waitForSelector('button[name=bizsave]:has-text("Saved")');
  await shot(O, 'manage');

  // ---- the page, with no account ----
  const r = await fetch(`${API}/profiles/${nick.toLowerCase()}`), page = await r.json(), raw = JSON.stringify(page);
  check('the page opens with no account', r.status === 200 && page.business === true && page.name === 'Bay Bakery' && page.website === 'https://bay-bakery.example/menu');
  check('it names nobody who works there', !raw.includes(oId) && !raw.includes(mail('owner')) && !('members' in page) && !('role' in page));
  check('hours are kept as spans of minutes', JSON.stringify(page.hours.mon) === '[[420,780],[840,1080]]' && page.hours.sun.length === 0 && typeof page.tz === 'string' && page.tz.length > 0);
  const V = await open(`/profiles/${nick}`);
  await V.waitForSelector(`[data-publicprofile="${nick}"]`);
  check('a visitor sees the Business mark with the category', /Business · Food and drink/.test(await V.textContent('[data-bizmark]')));
  check('and the address, hours and ways to reach it', /12 Harbour Road/.test(await V.textContent('[data-bizinfo]')) && /Monday to Friday/.test(await V.textContent('[data-bizinfo]')) && /07:00–13:00, 14:00–18:00/.test(await V.textContent('[data-bizinfo]')) && (await V.getAttribute('[data-bizinfo] a[href^="https://"]', 'href')) === 'https://bay-bakery.example/menu');
  check('it says whether it is open now', /^(Open now, until|Closed now, opens)/.test(await V.textContent('[data-open]')));
  check('a web link leaves no trace of where it came from', /noopener/.test(await V.getAttribute('[data-bizinfo] a[href^="https://"]', 'rel')));
  await shot(V, 'page');
  await V.context().close();
  const VP = await open(`/profiles/${nick}`, { width: 390, height: 800 }, 2);
  await VP.waitForSelector('[data-bizinfo]');
  check('on a phone nothing runs out of the page', await VP.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await shot(VP, 'page-phone');
  await VP.context().close();

  // ---- the company group, and somebody invited ----
  await O.click('button[name=bizteam]');
  await O.waitForSelector('.chathead >> text=Bay Bakery');
  await O.fill('.composer textarea', 'Welcome to the team chat');
  await O.keyboard.press('Enter');
  const direct = await S.evaluate((id) => capetown.createConversation('group', [], undefined, false, false, { id, name: 'x', team: true }).then(() => 'made', (e) => e.message), bizId);
  check('an outsider cannot open a company group', direct !== 'made');
  await settingsPage(O, 'Businesses');
  await O.click(`button[name="biz-${nick}"]`);
  await O.fill('input[name=bizwho]', mail('staff'));
  await O.click('button[name=bizfind]');
  await O.waitForSelector('[data-bizfound] button[name=bizinvite]');
  await O.click('[data-bizfound] button[name=bizinvite]');
  await O.waitForSelector('[data-bizperson="staff"][data-state="invited"]');
  check('an invitation alone lets nobody in', (await chatsOf(S)).length === 0 && (await as(S, 'POST', `/businesses/${bizId}/page`, { name: 'Mine now' })) === '404');
  const early = await fetch(`${API}/profiles/${nick}`).then((x) => x.text());
  check('the page does not show who is invited', !early.includes(sId));
  await until('the invited person is told', () => S.evaluate(() => capetown.myBusinesses.some((x) => x.state === 'invited')));
  await settingsPage(S, 'Businesses');
  await S.waitForSelector(`[data-bizinvited="${nick}"]`);
  check('the invitation says who asks and the role', /invites you as Staff/.test(await S.textContent('[data-bizinvited]')));
  await shot(S, 'invitation');
  await S.click('button[name=bizaccept]');
  await S.waitForSelector(`[data-bizmanage="${nick}"]`);
  await until('whoever accepted is put into the company group', async () => (await chatsOf(S)).some((c) => !c.customer && c.users === 2 && !c.request && c.name === 'Bay Bakery'));
  await S.click('button[name=bizteam]');
  await S.waitForSelector('.chathead >> text=Bay Bakery');
  await S.fill('.composer textarea', 'Hello from staff');
  await S.keyboard.press('Enter');
  await until('the owner reads what staff write there', () => O.evaluate(() => [...capetown.conversations.values()].some((c) => c.biz && !c.biz.customer && (c.lastText ?? '').includes('Hello from staff'))));

  // ---- roles ----
  const pageBody = { name: 'Bay Bakery', category: 'food', about: 'Changed', address: '', phone: '', email: '', website: '', hours: null, tz: '' };
  check('staff cannot change the page', (await as(S, 'POST', `/businesses/${bizId}/page`, pageBody)) === '403');
  check('staff cannot invite', (await as(S, 'POST', `/businesses/${bizId}/members`, { userId: dId, role: 'staff' })) === '403');
  check('staff cannot take the owner out', (await as(S, 'DELETE', `/businesses/${bizId}/members/${oId}`)) !== 'ok');
  check('an outsider sees nothing of the inside', (await as(C, 'GET', `/businesses/${bizId}`)) === '404' && (await as(C, 'POST', `/businesses/${bizId}/page`, pageBody)) === '404');
  await O.selectOption('[data-bizperson="staff"] select[name=bizrole]', 'admin');
  await O.waitForSelector('[data-bizperson="admin"]');
  check('an admin cannot invite an admin', (await as(S, 'POST', `/businesses/${bizId}/members`, { userId: dId, role: 'admin' })) === '403');
  check('an admin cannot change roles', (await as(S, 'PUT', `/businesses/${bizId}/members/${oId}`, { role: 'staff' })) === '403');
  check('an admin cannot delete the business', (await as(S, 'DELETE', `/businesses/${bizId}`)) === '403');
  check('an admin invites staff', (await as(S, 'POST', `/businesses/${bizId}/members`, { userId: dId, role: 'staff' })) === 'ok');
  await shot(O, 'people');

  // ---- a customer writes ----
  await C.goto(`${URL}/profiles/${nick}`);
  await C.waitForSelector(`[data-bizcard="${nick}"]`);
  check('the customer is told how many people read the chat', /\(2 people now\)/.test(await C.textContent('[data-bizreaders]')));
  await shot(C, 'card');
  await C.click('button[name=bizmessage]');
  await C.waitForSelector('.chathead >> text=Bay Bakery');
  await C.fill('.composer textarea', 'Do you have rye bread today?');
  await C.keyboard.press('Enter');
  const cName = await O.evaluate((id) => capetown.directory([id]).then(() => capetown.nameOf(id)), cId);
  await until('the owner gets the customer\'s chat, named after the customer', async () => (await chatsOf(O)).some((c) => c.customer === cId && !c.request && c.name.endsWith('· Bay Bakery')));
  await until('and so does the admin, with no request to accept', async () => (await chatsOf(S)).some((c) => c.customer === cId && !c.request));
  check('the customer sees the business, not a list of names', (await chatsOf(C))[0].name === 'Bay Bakery');
  const custConv = (await chatsOf(C))[0].id;
  await S.evaluate((id) => capetown.sendText(id, 'Yes, fresh at 7.'), custConv);
  await C.waitForSelector('.messages >> text=Yes, fresh at 7.');
  check('the customer cannot be told apart from a member by the server\'s list', (await as(C, 'GET', `/businesses/sync`)) === 'ok' && (await call(C, 'GET', '/businesses/sync')).body.length === 0);
  const again = await C.evaluate((id) => capetown.businessChat(id), bizId);
  check('one chat per customer', again === custConv);
  const X = await open();
  await signIn(X, mail('x'));
  const xId = await me(X);
  const smuggle = await C.evaluate(([conv, x]) => capetown.addUsers(conv, [x]).then(() => 'added', (e) => e.message), [custConv, xId]);
  check('nobody from outside can be added to a business\'s chat', /Only people of this business/.test(smuggle));
  const smuggle2 = await S.evaluate(([conv, x]) => capetown.addUsers(conv, [x]).then(() => 'added', (e) => e.message), [custConv, xId]);
  check('not by somebody of the business either', /Only people of this business/.test(smuggle2));
  check('somebody of the business is no customer of it', /company group/.test((await call(S, 'POST', '/conversations', { id: crypto.randomUUID(), kind: 'group', business: bizId })).body?.error ?? ''));
  await O.waitForSelector('[data-bizchats] .rowbtn');
  check('the business lists its customers\' chats', (await O.textContent('[data-bizchats]')).includes(cName));
  await shot(O, 'customers');

  // ---- somebody joins later, and is taken out ----
  await until('the new one is told', () => D.evaluate(() => capetown.myBusinesses.some((x) => x.state === 'invited')));
  check('the new one accepts', (await as(D, 'POST', `/businesses/${bizId}/answer`, { accept: true })) === 'ok');
  await D.evaluate(() => capetown.syncBusiness());
  await until('whoever joins later gets the company group and the customers\' chats', async () => { const c = await chatsOf(D); return c.length === 2 && c.every((x) => !x.request) && c.some((x) => x.customer === cId); }, 40000);
  await until('the customer\'s chat then holds all four', async () => (await chatsOf(C))[0].users === 4);
  // Taken out while no device of the business looks: the server gives the one who left nothing from that moment,
  // although their devices are still in the encrypted groups.
  for (const p of [O, S]) await p.evaluate(() => { capetown.syncBusiness = async () => {}; });
  check('the admin takes staff out', (await as(S, 'DELETE', `/businesses/${bizId}/members/${dId}`)) === 'ok');
  check('nobody has removed them from the group yet', (await chatsOf(C))[0].users === 4);
  await D.evaluate(() => { capetown.syncBusiness = async () => {}; });
  await C.evaluate((id) => capetown.sendText(id, 'Is the shop open on Sunday?'), custConv);
  await until('the people of the business get the customer\'s message', () => S.evaluate(() => [...capetown.conversations.values()].some((c) => c.biz?.customer && (c.lastText ?? '').includes('open on Sunday'))));
  await new Promise((r) => setTimeout(r, 3000));
  await D.evaluate(() => capetown.sync());
  check('who was taken out gets nothing of it', await D.evaluate((id) => !(capetown.conversations.get(id)?.lastText ?? '').includes('open on Sunday'), custConv));
  const inbox = (await call(D, 'GET', '/inbox?after=0')).body.filter((m) => m.conversationId === custConv).length;
  check('the server holds nothing of the chat out for them', inbox === 0);
  check('they cannot write into it', /not in this business/.test(await D.evaluate((id) => capetown.sendText(id, 'Still here').then(() => 'sent', (e) => e.message), custConv)));
  check('nor enter a call there', (await as(D, 'POST', '/calls/token', { conversationId: custConv, callId: 'abcdefgh12345678' })) === '403');
  await new Promise((r) => setTimeout(r, 1500));
  check('and the customer saw nothing from them', !(await C.evaluate((id) => (capetown.conversations.get(id)?.lastText ?? ''), custConv)).includes('Still here'));
  for (const p of [O, S, D]) await p.evaluate(() => { delete capetown.syncBusiness; return capetown.syncBusiness(); });
  await until('the chat has ended on their own device', () => D.evaluate((id) => { const c = capetown.conversations.get(id); return !!c?.left && capetown.myBusinesses.length === 0; }, custConv));
  await until('a device of the business then takes them out of the customer\'s chat', async () => (await chatsOf(C))[0].users === 3, 40000);
  await until('and of the company group', async () => (await chatsOf(O)).find((c) => !c.customer)?.users === 2, 40000);
  await C.evaluate((id) => capetown.sendText(id, 'Thank you!'), custConv);
  await until('the rest go on talking', () => S.evaluate(() => [...capetown.conversations.values()].some((c) => c.biz?.customer && (c.lastText ?? '').includes('Thank you!'))));

  // ---- handing over ----
  check('nobody but the owner hands the business over', (await as(S, 'PUT', `/businesses/${bizId}/members/${sId}`, { role: 'owner' })) === '403');
  await O.selectOption('[data-bizperson="admin"] select[name=bizrole]', 'owner');
  await until('the new owner is the owner, the old one an admin', async () => (await S.evaluate(() => capetown.myBusinesses[0]?.role)) === 'owner' && (await O.evaluate(() => capetown.myBusinesses[0]?.role)) === 'admin');
  check('the old owner cannot delete it any more', (await as(O, 'DELETE', `/businesses/${bizId}`)) === '403');
  check('and gets it back only from the new owner', (await as(S, 'PUT', `/businesses/${bizId}/members/${oId}`, { role: 'owner' })) === 'ok');
  await until('the owner is the owner again', async () => (await O.evaluate(() => capetown.myBusinesses[0]?.role)) === 'owner');
  // Somebody I blocked cannot invite me.
  await D.evaluate((id) => capetown.block(id), oId);
  check('the invitation is sent', (await as(O, 'POST', `/businesses/${bizId}/members`, { userId: dId, role: 'staff' })) === 'ok');
  await until('an invitation from somebody blocked is declined by itself', async () => { await D.evaluate(() => capetown.syncBusiness()); return (await D.evaluate(() => capetown.myBusinesses.length)) === 0 && (await call(O, 'GET', `/businesses/${bizId}`)).body.members.length === 2; });
  await O.waitForSelector('[data-bizmanage] button[name=bizdelete]');

  // ---- a report, and a moderator takes the business down ----
  await X.goto(`${URL}/profiles/${nick}`);
  await X.waitForSelector(`[data-bizcard="${nick}"]`);
  await X.click('button[name=bizreport]');
  await X.check('.bizreport input[value=spam]');
  await X.fill('textarea[name=biznote]', 'Sells what it does not have');
  await X.click('button[name=bizsendreport]');
  await X.waitForSelector('[data-bizreported]');
  await shot(X, 'report');
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown' });
  await db.connect();
  try {
    const rep = (await db.query('SELECT target, reason, note, evidence FROM reports WHERE business=$1', [bizId])).rows;
    check('the report names the business and goes against its owner, with nothing of a chat', rep.length === 1 && rep[0].target === oId && rep[0].reason === 'spam' && rep[0].evidence === null);
    check('a second report of the same business the same day is not counted twice', (await as(X, 'POST', '/reports', { business: bizId, reason: 'other' })) === 'ok' && (await db.query('SELECT 1 FROM reports WHERE business=$1', [bizId])).rowCount === 1);
    check('whoever works in a business cannot report it', (await as(S, 'POST', '/reports', { business: bizId, reason: 'spam' })) === '404' && (await as(O, 'POST', '/reports', { business: bizId, reason: 'spam' })) === '404');
    check('a member does not see the Report button', !(await O.$('button[name=bizreport]')));
    check('nobody but staff takes a business down', (await as(X, 'PUT', `/mod/businesses/${nick}`, { removed: true })) === '404');
    const cdp = await D.context().newCDPSession(D); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    await db.query("UPDATE users SET role='moderator' WHERE id=$1", [dId]);
    const settings = async () => { await D.click('button[title="Menu"]'); await D.click('.menu button:has-text("Settings")'); await D.waitForSelector('.settings'); };
    await settings();
    await D.click('.settings .rowbtn:has-text("Privacy and Security")'); await D.click('.settings .rowbtn:has-text("Passkeys")');
    await D.fill('input[name=passkeyname]', 'Test key'); await D.click('.passkeys button:has-text("Add a passkey")');
    await D.click('.modal.confirm button:has-text("Continue")'); await D.waitForSelector('.codelist', { timeout: 15000 });
    await D.click('.modal.codes button:has-text("I saved them")'); await D.waitForSelector('.passkey:has-text("Test key")');
    await D.reload(); await D.waitForSelector('.sidebar');
    await settings(); await D.click('.settings .rowbtn:has-text("Moderation")');
    const box = `.modcase[data-target="${oId}"] [data-modbusiness="${nick}"]`;
    await D.waitForSelector(box, { timeout: 15000 });
    check('the moderator reads what the report is about', /Bay Bakery/.test(await D.textContent(box)) && /Sells what it does not have/.test(await D.textContent(`.modcase[data-target="${oId}"]`)));
    await shot(D, 'moderation');
    await D.click(`${box} button[name=removebusiness]`);
    await D.waitForSelector(box, { state: 'detached' });
    check('taken down: no page for anybody', (await fetch(`${API}/profiles/${nick}`)).status === 404);
    check('and nobody starts a chat with it', (await as(X, 'GET', `/businesses/${bizId}/people`)) !== 'ok');
    check('the reports are closed and the step is in the staff log', (await db.query('SELECT 1 FROM reports WHERE business=$1 AND closed_at IS NULL', [bizId])).rowCount === 0
      && (await db.query("SELECT 1 FROM mod_log WHERE action='business-removed' AND actor=$1 AND detail LIKE $2", [dId, `%${bizId}%`])).rowCount === 1);
    check('a business that is down cannot be reported', (await as(C, 'POST', '/reports', { business: bizId, reason: 'spam' })) === '404');
    check('staff put it back', (await as(D, 'PUT', `/mod/businesses/${nick}`, { removed: false })) === 'ok' && (await fetch(`${API}/profiles/${nick}`)).status === 200);
    await db.query("UPDATE users SET role='user' WHERE id=$1", [dId]);

    // ---- the shop: what the business has in the Market, on its page and its card ----
    const made = await call(O, 'POST', '/me/market', { kind: 'sell', title: `Rye loaf ${s}`, price: 450, currency: 'EUR', category: 'other', photos: [], business: bizId });
    check('the owner publishes a listing as the business', made.status < 300 && !!made.body?.id);
    const listing = made.body?.id;
    await X.goto(`${URL}/profiles/${nick}`);
    await X.waitForSelector(`[data-bizcard="${nick}"] [data-bizshop] [data-listing="${listing}"]`);
    check('the card shows the shop with its price', /4[.,]50/.test(await X.textContent('[data-bizshop]')) && /1 in the Market/.test(await X.textContent('[data-bizshopcount]')));
    await shot(X, 'shop');
    await X.click(`[data-bizshop] [data-listing="${listing}"]`);
    await X.waitForSelector(`.mkone >> text=Rye loaf ${s}`);
    check('a press opens the listing in the Market', true);
    // With more than the card shows, "See all" opens the Market at the shop.
    let newest = listing;
    for (let i = 0; i < 6; i++) newest = (await call(O, 'POST', '/me/market', { kind: 'sell', title: `Bun ${i} ${s}`, price: 100 + i, currency: 'EUR', category: 'other', photos: [], business: bizId })).body?.id;
    await X.goto(`${URL}/profiles/${nick}`);
    await X.click('button[name=bizshopall]');
    await X.waitForSelector(`[data-mk-shop="${bizId}"]`);
    check('"See all" opens the Market at the shop, with all seven', (await X.$$(`[data-mk-shop="${bizId}"] [data-listing]`)).length === 7);
    const G = await open(`/profiles/${nick}`);
    await G.waitForSelector(`[data-bizshop] a[data-listing="${newest}"]`);
    check('the public page shows the shop to a visitor with no account, as links', (await G.$$('[data-bizshop] a[data-listing]')).length === 6 && (await G.getAttribute(`[data-bizshop] a[data-listing="${newest}"]`, 'href')).endsWith(`/market/${newest}`));
    await shot(G, 'shop-page');
    await G.close();
    // While the owner is suspended nothing of the business is served outside it.
    await db.query("UPDATE users SET suspended_until=now() + interval '1 day' WHERE id=$1", [oId]);
    const gone = async (path) => (await fetch(API + path)).status === 404;
    check('owner suspended: no page, no cover', (await gone(`/profiles/${nick}`)) && (await gone(`/profiles/${nick}/cover`)));
    check('owner suspended: no shop and none of its listings', (await gone(`/market/business/${bizId}`)) && (await gone(`/market/${listing}`)));
    check('owner suspended: nobody starts a chat with it', (await as(X, 'GET', `/businesses/${bizId}/people`)) !== 'ok' && (await as(X, 'GET', `/businesses/${bizId}/shown`)) === '404');
    check('owner suspended: its people still see it', (await as(S, 'GET', `/businesses/${bizId}`)) === 'ok');
    await db.query('UPDATE users SET suspended_until=NULL WHERE id=$1', [oId]);
    check('the suspension over: page and shop are back', !(await gone(`/profiles/${nick}`)) && !(await gone(`/market/business/${bizId}`)) && !(await gone(`/market/${listing}`)));
  } finally { await db.end(); }

  // ---- the end of a business ----
  await O.click('button[name=bizdelete]');
  await until('a deleted business has no page', async () => (await fetch(`${API}/profiles/${nick}`)).status === 404);
  await C.evaluate(() => capetown.syncBusiness());
  await until('its chats stay as plain groups', async () => (await chatsOf(C)).length === 0 && (await C.evaluate((id) => !!capetown.conversations.get(id) && !capetown.conversations.get(id).left, custConv)));
  check('its @username is free again', (await S.evaluate((n) => capetown.setUsername(n).then(() => 'ok', (e) => e.message), nick)) === 'ok');
  const bad = errors.filter((e) => !/gis is not defined/.test(e));
  check('no page errors', bad.length === 0);
  if (bad.length) console.log(bad);
} catch (e) { console.log('FAIL', e); ok = false; for (const [n, p] of [['O', O], ['S', S], ['C', C]]) await p.screenshot({ path: `/tmp/e2e/business-${n}.png` }).catch(() => {}); }
await b.close();
console.log(ok ? 'BUSINESS_OK' : 'BUSINESS_FAILED');
process.exit(ok ? 0 : 1);
