// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A message written from somebody's public profile arrives, or the writer is told that it has not: also when the
// owner's app is closed, when their device has no keys left for new chats, and when they deleted the chat earlier.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const sql = async (q, a = []) => (await db.query(q, a)).rows;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });
async function open(path = '/app', key = false) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage();
  p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (key) { const c = await ctx.newCDPSession(p); await c.send('WebAuthn.enable'); await c.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }); }
  await p.goto(URL_ + path);
  return p;
}
const s = Date.now();
async function owner(n) {
  const p = await open(), nick = `${n}${s % 1e7}`;
  await p.fill('input[type=email]', `${n}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await p.evaluate(async (x) => { await capetown.setUsername(x); await capetown.setPublic(true); }, nick);
  return { p, nick, id: await p.evaluate(() => capetown.me.id) };
}
const shot = (p, n) => p.screenshot({ path: `/tmp/e2e/pm-${n}.png` });
const visitor = async (nick, name, before) => { await reset(); const p = await open(`/profiles/${nick}`, true); await p.waitForSelector('button[name=ppmessage]'); await shot(p, '1-profile'); await p.click('button[name=ppmessage]'); await p.waitForSelector('input[name=ownname]'); await p.waitForSelector('[data-firststep]'); await shot(p, '2-signin'); await p.fill('input[name=ownname]', name); await before?.(p); await p.click('.ownnew button'); return p; };
const write = async (p, text) => { await p.waitForSelector('.composer textarea'); await p.fill('.composer textarea', text); await p.keyboard.press('Enter'); await p.waitForSelector(`.messages :text("${text}")`); };
const got = (p, text, ms = 15000) => p.waitForSelector(`.sidebar :text("${text}")`, { timeout: ms }).then(() => true, () => false);
const state = (p) => p.evaluate(async () => { const c = [...capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden && !c.saved); const m = c && document.querySelector('.messages'); return { users: c?.userIds.length, text: m?.innerText.slice(-200), main: document.body.innerText.slice(0, 300) }; });

try {
  // The owner's app is closed while it is written.
  const A = await owner('ola');
  await A.p.goto('about:blank');
  const V = await visitor(A.nick, 'Vera');
  await V.waitForSelector('.composer textarea'); await V.waitForSelector('[data-sentnote=empty]'); await shot(V, '3-chat');
  await write(V, 'first hello');
  await V.waitForSelector('[data-sentnote=sent]'); await shot(V, '4-sent');
  await A.p.goto(`${URL_}/app`);
  check('written while the owner is away: it is there when they open the app', await got(A.p, 'first hello'));

  // No keys left on the server for a new chat with the owner's device.
  const B = await owner('bo');
  await B.p.goto('about:blank');
  await sql('DELETE FROM key_packages WHERE device_id IN (SELECT id FROM devices WHERE user_id=$1)', [B.id]);
  const W = await visitor(B.nick, 'Wera');
  await write(W, 'hello with no keys');
  await write(W, 'and a second one');
  await W.waitForSelector('[data-sentnote=waits]'); await shot(W, '5-waits');
  check('no keys: both messages have a clock, no tick', (await W.locator('.pendingtick').count()) === 2);
  await B.p.goto(`${URL_}/app`);
  check('no keys: it arrives once the owner has opened the app', (await got(B.p, 'and a second one', 45000)) && (await B.p.evaluate(async () => { const c = [...capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden); return (await capetown.messages(c.id)).map((m) => m.text).join('|'); })).includes('hello with no keys|and a second one'));
  console.log(JSON.stringify(await state(W)));

  await W.waitForSelector('[data-sentnote=sent]');
  check('and the writer sees that it was sent', !(await W.locator('[data-sentnote=waits]').count()));

  // The owner deleted the chat; the person writes again from the profile.
  await A.p.evaluate(async () => { const c = [...capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden); await capetown.leave(c.id); }).catch((e) => console.log('leave', e.message.slice(0, 200)));
  await V.waitForTimeout(4000); console.log('after delete', JSON.stringify(await state(V)));
  await V.goto(`${URL_}/profiles/${A.nick}`);
  await V.waitForSelector('.profilecard'); await V.click('.actions3 button:has-text("Message")');
  await write(V, 'hello again');
  await V.waitForTimeout(1500); console.log(JSON.stringify(await state(V)));
  check('written again after the owner deleted the chat: it arrives', await got(A.p, 'hello again'));
  await V.waitForTimeout(1000);

  // Blocked and deleted: writing again does not bring the chat back.
  await A.p.evaluate(async () => { const c = [...capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.hidden && !c.left); const u = c.userIds.find((x) => x !== capetown.me.id); await capetown.leave(c.id); await capetown.block(u); });
  await V.waitForTimeout(4000);
  check('blocked and deleted: the server knows that this chat wakes nobody', (await sql("SELECT 1 FROM quiet_chats q JOIN conversations c ON c.id=q.conversation_id WHERE q.user_id=$1 AND c.kind='direct'", [A.id])).length === 1);
  await write(V, 'let me in again');
  check('blocked: it does not arrive', !(await got(A.p, 'let me in again', 8000)));
  check('blocked: the deleted chat stays away', await A.p.evaluate(() => [...capetown.conversations.values()].filter((c) => c.kind === 'direct' && !c.hidden && !c.saved).every((c) => c.left)));

  // The chat cannot be opened after the sign-in: it is said that nothing was sent, and "Try again" leads into the chat.
  const X = await visitor(B.nick, 'Xenia', (p) => p.route('**/conversations', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '{"error":"The server is busy."}', contentType: 'application/json' }) : r.continue())));
  await X.waitForSelector('text=nothing was sent'); await shot(X, '6-failed');
  await X.unroute('**/conversations'); await X.click('button:has-text("Try again")');
  await write(X, 'after an error');
  check('after an error: Try again leads into the chat, and it arrives', await got(B.p, 'after an error'));
} catch (e) { ok = false; console.log('FAIL', e); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e/pm-fail-${b.contexts().indexOf(c)}.png` }).catch(() => {}); }
console.log('page errors:', errors); if (errors.length) ok = false;
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAILED'); process.exit(ok ? 0 : 1);
