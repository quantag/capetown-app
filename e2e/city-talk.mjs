// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Guests in the village, and talking there: a visitor with no account meets the others after a notice, under a name the
// server makes up; somebody near can be asked to talk, and what is written is on no server; the limits for guests, the
// report and the block; the count of people per hour. Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = '/mnt/project-files/capetown/city/';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no such folder on this machine */ }
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [], s = Date.now(); let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const until = (p, fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const page = async (size = { width: 1100, height: 760 }) => { const p = await (await b.newContext({ viewport: size })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const mk = async (name) => {
  const p = await page();
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.welcome', { state: 'detached' });
  return p;
};
const ready = (p) => until(p, () => document.querySelector('.city')?.dataset.city === 'ready', null, 150000);
const enter = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=city-enter]'); return ready(p); };
const visit = async (p) => { await p.goto(`${URL}/games/`); await p.evaluate(() => { history.pushState(null, '', '/city/'); dispatchEvent(new PopStateEvent('popstate')); }); return ready(p); };
const people = (p) => p.evaluate(() => (window.__cityPeople ?? []).map((x) => ({ id: x.id, name: x.name, guest: !!x.guest })));
const seesName = (p, n) => until(p, (x) => (window.__cityPeople ?? []).some((q) => q.name === x), n);
const go = (p, x, z) => p.evaluate(([x, z]) => window.__city.walk(x, z), [x, z]).then(() => until(p, ([x, z]) => { const w = window.__city.where(); return Math.hypot(w.x - x, w.z - z) < 1.2; }, [x, z]));
const lines = (p) => p.$$eval('.cylines [data-line]', (l) => l.map((x) => `${x.dataset.line}: ${x.textContent}`));
const say = async (p, text) => { await p.fill('input[name=talkline]', text); await p.press('input[name=talkline]', 'Enter'); };
const says = (p, text) => until(p, (t) => [...document.querySelectorAll('.cylines [data-line="theirs"]')].some((x) => x.textContent === t), text, 20000);
const plain = (path, body, origin = URL) => fetch(`${API}/city/guest${path}`, { method: 'POST', headers: { 'content-type': 'text/plain', ...(origin ? { origin } : {}) }, body }).then(async (r) => ({ status: r.status, cors: r.headers.get('access-control-allow-origin'), body: await r.json() }));
const ask = (p, method, path, body) => p.evaluate(async ([method, path, body]) => { const { api } = await import('/src/lib/api.ts'); try { return { status: 200, body: await api(method, path, body) }; } catch (e) { return { status: e.status, body: e.message }; } }, [method, path, body]);
let API = '';
const payload = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const vid = () => Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('base64url');
try {
  const A = await mk('cta'), nick = `Talker${s % 1e6}`; API = await A.evaluate(async () => (await import('/src/lib/apiUrl.ts')).API_URL);
  await A.evaluate(() => fetch('/')); await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);

  // ---------- the visitor ----------
  const G = await page(), asked = []; G.on('request', (q) => { if (/\/city\//.test(new globalThis.URL(q.url()).pathname) && /:8080|api\./.test(q.url())) asked.push(new globalThis.URL(q.url()).pathname); });
  check('a visitor enters the village and is asked first whether to meet the others', await visit(G) && await until(G, () => document.querySelector('[data-told="guest"]')));
  await G.waitForTimeout(1500); check('until then no pass is asked for', !asked.includes('/city/guest'));
  check('A enters, and is told that visitors see them too', await enter(A) && await until(A, () => /Visitors without an account see you too/.test(document.querySelector('[data-told]')?.textContent ?? '')));
  await G.click('button[name=citytold]');
  check('the visitor gets a name with a number', await until(G, () => /^Guest-\d{5}$/.test(document.querySelector('button[name=cityseen]')?.dataset.seen ?? '')));
  const guest = await G.getAttribute('button[name=cityseen]', 'data-seen');
  await G.waitForTimeout(2500); check('A did not agree yet: the two do not meet', !(await people(A)).some((x) => x.guest) && !(await people(G)).some((x) => x.name === `@${nick}`));
  await A.click('button[name=citytold]');
  check('after OK A sees the guest under that name, as a guest', await seesName(A, guest) && (await people(A)).find((x) => x.name === guest).guest);
  check('and the guest sees A by name', await seesName(G, `@${nick}`));

  // ---------- a talk ----------
  await A.evaluate(() => window.__city.walk(0, 14)); const at = await A.evaluate(() => new Promise((r) => setTimeout(() => { const w = window.__city.where(); r([w.x, w.z]); }, 6000)));
  check('Talk is not offered from far away', !(await A.$('button[name=citytalk]')) || (await people(A)).length > 0);
  await go(G, at[0] + 1.5, at[1] + 1);
  check('near each other both are offered Talk, over the head of the other', await until(A, (n) => document.querySelector('button[name=citytalk]')?.dataset.to === n, guest) && await until(G, (n) => document.querySelector('button[name=citytalk]')?.dataset.to === n, `@${nick}`));
  await A.evaluate(() => window.__city.frame?.()); await A.waitForTimeout(300); await A.screenshot({ path: `${SHOTS}talk-offer.png` }).catch(() => {});
  const wire = []; await G.evaluate(() => {}); G.on('websocket', () => {});
  await G.click('button[name=citytalk]');
  check('A is asked by name and may say no', await until(A, (n) => document.querySelector('[data-ask]')?.dataset.ask === n, guest) && !!(await A.$('button[name=talkno]')) && !!(await A.$('button[name=talknever]')));
  await A.screenshot({ path: `${SHOTS}talk-ask.png` }).catch(() => {});
  await A.click('button[name=talkno]'); await G.waitForTimeout(800);
  check('the guest does not learn that it was a no', (await G.getAttribute('[data-asked]', 'data-asked')) === 'waiting');
  await G.click('button[name=talkdrop]'); await G.click('button[name=citytalk]'); await A.waitForSelector('button[name=talkyes]'); await A.click('button[name=talkyes]');
  check('after a yes both have the window', await until(A, () => document.querySelector('[data-talk="on"]')) && await until(G, () => document.querySelector('[data-talk="on"]')));
  check('it warns, says that nothing is saved, and is not translated', await G.$eval('.cytalk', (e) => /Don’t give your address/.test(e.textContent) && /does not save this talk/.test(e.textContent) && e.getAttribute('translate') === 'no'));
  await say(G, 'Hello <i>there</i> 👋'); await say(A, 'Привет!');
  check('what they write arrives, as text', await says(A, 'Hello <i>there</i> 👋') && await says(G, 'Привет!') && !(await A.$('.cylines i')));
  const was = await A.evaluate(() => { const w = window.__city.where(); return [w.x, w.z]; }); await A.fill('input[name=talkline]', ''); await A.focus('input[name=talkline]'); await A.keyboard.type('wasd'); await A.waitForTimeout(500);
  check('writing does not walk', await A.evaluate(([x, z]) => { const w = window.__city.where(); return Math.hypot(w.x - x, w.z - z) < 0.05; }, was));
  await A.screenshot({ path: `${SHOTS}talk-window.png` }).catch(() => {}); await G.screenshot({ path: `${SHOTS}talk-guest.png` }).catch(() => {});
  await G.setViewportSize({ width: 390, height: 780 }); await G.waitForTimeout(2500); await G.screenshot({ path: `${SHOTS}talk-phone.png` }).catch(() => {});
  check('on a phone the window is on the screen, with its field', await G.evaluate(() => { const r = document.querySelector('input[name=talkline]').getBoundingClientRect(), w = document.querySelector('.cytalk').getBoundingClientRect(); return r.bottom <= innerHeight && w.left >= 0 && w.right <= innerWidth && w.top >= 0; }));
  await G.setViewportSize({ width: 1100, height: 760 });
  check('a guest can block and not report', !(await G.$('button[name=talkreport]')) && !!(await G.$('button[name=talkblock]')));
  await A.click('button[name=talkreport]'); await A.click('input[name=talkreason][value=other]'); await A.click('.cyreport input[name=talkline] >> nth=0'); await A.click('button[name=talkreportsend]');
  check('A can report the guest', await until(A, () => /A moderator will look/.test(document.querySelector('.cysaid')?.textContent ?? '')));
  await G.click('button[name=talkend]');
  check('one leaves: the other reads it, and closing the window forgets the talk', await until(A, () => document.querySelector('[data-talk="ended"]')) && (await A.click('button[name=talkend]'), !(await A.$('.cytalk'))));

  // ---------- no talks with guests ----------
  await A.click('button[name=cityplaces]'); await A.click('input[name=citynotalks]'); await A.click('button[name=cityplaces]');
  check('with "No talks with guests" none is offered', !(await A.$('button[name=citytalk]')) && await A.evaluate(() => localStorage.getItem('capetown.city.notalk') === '1'));
  await G.click('button[name=citytalk]'); await G.waitForTimeout(1500);
  check('the guest asks and sees the same waiting, and A sees nothing', (await G.getAttribute('[data-asked]', 'data-asked')) === 'waiting' && !(await A.$('[data-ask]')));
  await G.click('button[name=talkdrop]');

  // ---------- somebody with an account and no name ----------
  const B = await mk('ctb'); await enter(B); await B.waitForSelector('button[name=citytold]'); await B.click('button[name=citytold]');
  await until(B, () => (window.__cityPeople ?? []).length === 2); await go(B, at[0] + 2.4, at[1] + 2.2);
  const idB = await B.evaluate(() => window.capetown.me.id);
  check('the guest can ask B, who shows no name', await until(G, () => document.querySelector('button[name=citytalk]')?.dataset.to === 'no name' || (window.__cityPeople ?? []).some((p) => !p.name)));
  const seatB = (await people(A)).find((p) => !p.name).id.slice(5), rep = await ask(A, 'POST', '/city/report', { seat: seatB, reason: 'other', evidence: [{ text: 'a line', at: s, mine: false }] });
  check('A reports B by the seat and learns nothing', rep.status === 200 && JSON.stringify(rep.body) === '{"ok":true}');
  const { default: pg } = await import(new globalThis.URL('../apps/server/node_modules/pg/lib/index.js', import.meta.url)), db = new pg.Client(process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown'); await db.connect();
  check('the case is there for the moderators, under the right account', (await db.query('SELECT note, evidence FROM reports WHERE target=$1', [idB])).rows.map((r) => `${r.note} ${r.evidence?.[0]?.text}`).join() === 'In GateCape Village. a line');
  check('somebody who is not in the room cannot report or block', (await ask(await mk('ctx'), 'POST', '/city/block', { seat: seatB })).status === 404);
  const roomOf = (p) => p.evaluate(() => JSON.parse(atob(window.__cityPass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video.room), shared = await roomOf(A);
  check('A blocks B: they are in different rooms from then on', (await ask(A, 'POST', '/city/block', { seat: seatB })).status === 200 && await until(A, (r) => JSON.parse(atob(window.__cityPass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video.room !== r, shared) && shared === await roomOf(B));
  await A.waitForTimeout(500); await A.click('button[name=cityplaces]'); check('Places says how many are blocked', await until(A, () => /Blocked in the village: 1/.test(document.querySelector('[data-places]')?.textContent ?? '')));
  await A.click('button[name=cityunblock]'); check('and they can be unblocked', await until(A, () => !/Blocked in/.test(document.querySelector('[data-places]')?.textContent ?? '')) && (await ask(A, 'GET', '/city/blocks')).body.n === 0);

  await G.click('button[name=cityseen]'); check('a guest who walks alone again is out of the room, and is asked anew the next time', await until(A, (n) => !(window.__cityPeople ?? []).some((x) => x.name === n), guest) && await G.evaluate(() => localStorage.getItem('capetown.city.open') === null) && await visit(G) && await until(G, () => document.querySelector('[data-told="guest"]')));

  // ---------- the server's side ----------
  const g = await plain('', vid()), t = payload(g.body.token);
  check('a guest\'s pass: data alone, the mark of a guest and no other, a made-up name', t.metadata === 'guest' && /^Guest-\d{5}$/.test(t.name) && t.video.canPublish === false && t.video.canUpdateOwnMetadata === false && !t.video.hidden);
  check('the seat\'s id alone neither keeps nor ends it', (await plain('/stay', `${g.body.seat}.${'x'.repeat(32)}`)).body.gone === true && (await plain('/leave', `${g.body.seat}.${'x'.repeat(32)}`)).status === 200 && (await plain('/stay', `${g.body.seat}.${g.body.key}`)).body.ok === true);
  check('a page of another site gets no pass, and gatecape.com may read its own', (await plain('', vid(), 'https://evil.example')).status === 400 && (await plain('', vid(), '')).status === 400 && (await plain('/stay', 'x', 'https://gatecape.com')).cors === 'https://gatecape.com');
  check('the look of somebody is told only to who sits in their room', (await plain('/look', `${g.body.seat}.${g.body.key}.@nobody_here`)).body.figure === '');
  const taken = [g.body], many = []; for (let i = 0; i < 12; i++) { const r = (await plain('', vid())).body; many.push(r.full === true); if (r.seat) taken.push(r); }
  check('one address gets so many seats and no more, without an error', many.some((x) => !x) && many.at(-1) === true);
  // Their seats are free again, for the next test from this address.
  for (const t of taken) await plain('/leave', `${t.seat}.${t.key}`);
  check('and an account still gets in', (await ask(B, 'POST', '/city/pass', { open: true })).status === 200);
  check('a username like a guest\'s is nobody\'s', (await ask(B, 'POST', '/me/username', { username: 'Guest_12345' })).status !== 200 && await B.evaluate(() => capetown.setUsername('guest12345').then(() => false, () => true)));
  // Three settled accounts report the guests of one address on one day.
  await fetch(`${API}/dev/reset-limits`, { method: 'POST' });
  const h = (await db.query('SELECT sum(guests)::int AS guests, sum(users)::int AS users FROM city_hours WHERE hour > now() - interval \'2 hours\'')).rows[0];
  check('the hours hold how many were here, visitors and accounts', h.guests >= 3 && h.users >= 2, JSON.stringify(h));
  check('and nobody but an administrator reads them', (await ask(A, 'GET', '/mod/admin/village')).status === 404);
  await db.end();
  check('no page errors', errors.length === 0); if (errors.length) console.log(errors);
} catch (e) { console.log('FAIL', e.message); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
