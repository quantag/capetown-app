// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Date of birth in My Profile: optional, seen by nobody until its owner says so, then by the people they chat with
// (end-to-end encrypted, never a group) or by everyone on the public page. All devices of the owner know the same.
import { createRequire } from 'node:module';
import { settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080', SHOTS = process.env.SHOTS;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const s = Date.now(), nick = `Bday${s % 1e7}`;
const open = async (email, size = { width: 1000, height: 760 }, ahead = 0) => {
  const p = await (await b.newContext({ viewport: size, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  p.setDefaultTimeout(20000);
  if (ahead) await p.addInitScript((ms) => { const now = Date.now.bind(Date); Date.now = () => now() + ms; }, ahead);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL);
  await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  return p;
};
const signIn = async (email, size) => { const p = await open(email, size); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const set = async (p, day, month, year, who) => {
  if (day !== null) { await p.fill('input[name=birth-day]', day); await p.selectOption('select[name=birth-month]', month); await p.fill('input[name=birth-year]', year); }
  if (who) await p.selectOption('select[name=birthfor]', who);
  await p.click('button[name=birthsave]');
  await p.waitForSelector('button[name=birthsave]:has-text("Saved")');
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
const page = async () => (await fetch(`${API}/profiles/${nick}`)).json();

const A = await signIn(`ba${s}@x.com`), B = await signIn(`bb${s}@x.com`), C = await signIn(`bc${s}@x.com`);
try {
  const [aId, bId, cId] = await Promise.all([A, B, C].map((p) => p.evaluate(() => capetown.me.id)));
  // A and B chat; A, B and C share a group; C has no chat of two with A.
  await A.evaluate(async (id) => { const c = await capetown.createConversation('direct', [id]); await capetown.sendText(c, 'hello'); }, bId);
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await A.evaluate(async (ids) => { const g = await capetown.createConversation('group', ids, 'Three'); await capetown.sendText(g, 'hi all'); }, [bId, cId]);
  await C.waitForFunction(() => [...capetown.conversations.values()].some((x) => x.title === 'Three'));
  const seenBy = (p) => p.evaluate((id) => capetown.contacts.get(id)?.birth ?? null, aId);

  await settingsPage(A, 'My Profile');
  await A.waitForSelector('.birthform');
  check('empty and for me alone at first', (await A.inputValue('select[name=birthfor]')) === 'me' && (await A.inputValue('input[name=birth-day]')) === '' && await A.isDisabled('button[name=birthsave]'));
  check('no "Everyone" with a private profile', (await A.locator('select[name=birthfor] option').count()) === 2);
  await A.fill('input[name=birth-day]', '31'); check('half a date cannot be saved', await A.isDisabled('button[name=birthsave]'));
  await A.selectOption('select[name=birth-month]', '2'); await A.fill('input[name=birth-year]', '1990');
  check('nor a day that is not in the calendar', await A.isDisabled('button[name=birthsave]'));
  await A.fill('input[name=birth-year]', '19'); check('nor half a year', await A.isDisabled('button[name=birthsave]'));

  await set(A, '14', '5', '1990');
  await A.evaluate(async () => { await capetown.setAbout('about me', null); });
  check('B has the About line', await until(B, (id) => capetown.contacts.get(id)?.about === 'about me', aId));
  check('and was not told the date', (await seenBy(B)) === null);

  await set(A, null, null, null, 'chats');
  if (SHOTS) { await A.locator('.birthform').scrollIntoViewIfNeeded(); await A.screenshot({ path: `${SHOTS}/birth-form.png` }); }
  check('shown to the people I chat with: B has it', await until(B, (id) => capetown.contacts.get(id)?.birth === '1990-05-14', aId));
  await A.evaluate(async () => { await capetown.setAbout('about me 2', null); });
  check('C, in a group with me only, has the About line', await until(C, (id) => capetown.contacts.get(id)?.about === 'about me 2', aId));
  check('and not the date', (await seenBy(C)) === null);
  check('the group did not take it from B', (await seenBy(B)) === '1990-05-14');
  await B.click('.chathead .title'); await B.waitForSelector('.profilecard [data-birth]');
  check('the card shows it', (await B.textContent('.profilecard [data-birth]')) === 'Date of birth: 14 May 1990');
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/birth-card.png` });
  await B.click('.profiletop button');

  // Blocked: taken back. Unblocked: there again.
  await A.evaluate((id) => capetown.block(id), bId);
  check('blocking takes it back', await until(B, (id) => !capetown.contacts.get(id)?.birth, aId));
  await A.evaluate((id) => capetown.unblock(id), bId);
  check('and unblocking gives it again', await until(B, (id) => capetown.contacts.get(id)?.birth === '1990-05-14', aId));

  // A second device of mine whose clock runs ten minutes ahead, and changes going both ways.
  const A2 = await open(`ba${s}@x.com`, undefined, 600_000);
  await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar');
  check('my new device has it', await until(A2, () => capetown.profile?.birth === '1990-05-14' && capetown.profile.birthShown === true));
  await A2.evaluate(() => capetown.setBirth('--05-15', 'chats'));
  check('changed there, it changes on the first device', await until(A, () => capetown.profile.birth === '--05-15'));
  check('and for B, without a year', await until(B, (id) => capetown.contacts.get(id)?.birth === '--05-15', aId));
  check('the open form follows', await until(A, () => document.querySelector('input[name=birth-day]')?.value === '15' && document.querySelector('input[name=birth-year]')?.value === ''));
  // The device that is ahead is also the last to tell people anything, in the chat and in the group.
  await A2.evaluate(() => capetown.setAbout('from the fast clock', null));
  check('B heard from the fast clock', await until(B, (id) => capetown.contacts.get(id)?.about === 'from the fast clock' && capetown.contacts.get(id).avatarV > Date.now() + 300_000, aId));
  await until(A, () => capetown.profile.about === 'from the fast clock');
  await A.evaluate(() => capetown.setBirth('1990-05-14', 'me'));
  check('hidden again: gone for B', await until(B, (id) => !capetown.contacts.get(id)?.birth, aId));
  check('and hidden on my other device', await until(A2, () => capetown.profile.birth === '1990-05-14' && !capetown.profile.birthShown));
  await A2.waitForTimeout(1500);
  check('which does not give it out again', (await seenBy(B)) === null);

  // A new device of B gets what B knows of A with the history, also when it met A before the history came.
  await A.evaluate(() => capetown.setBirth('1990-05-14', 'chats'));
  await until(B, (id) => capetown.contacts.get(id)?.birth === '1990-05-14', aId);
  const B2 = await open(`bb${s}@x.com`);
  await B2.click('text=Link to my other device');
  const code2 = (await B2.textContent('.linkcode')).trim();
  await B.waitForSelector('.modal.approve'); await B.fill('.modal.approve input', code2); await B.click('.modal.approve button:has-text("Approve")');
  check('a new device of theirs has my date and About line', await until(B2, (id) => { const c = capetown.contacts?.get(id); return c?.birth === '1990-05-14' && c.about === 'from the fast clock'; }, aId));
  await A.evaluate(() => capetown.setBirth('1990-05-14', 'me'));
  check('and loses the date when I hide it', await until(B2, (id) => !capetown.contacts.get(id)?.birth, aId));

  // The public page.
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);
  await A.waitForSelector('select[name=birthfor]:not([disabled]) option[value=everyone]', { state: 'attached' });
  check('a public profile does not show it by itself', !('birth' in await page()) && (await A.inputValue('select[name=birthfor]')) === 'me');
  await set(A, null, null, null, 'everyone');
  check('Everyone: on the public page', (await page()).birth === '1990-05-14');
  await A.fill('input[name=pagestatus]', 'hello'); await A.click('button[name=savepage]'); await A.waitForSelector('button[name=savepage]:has-text("Saved")');
  check('saving the page keeps it', (await page()).birth === '1990-05-14' && (await page()).status === 'hello');
  const V = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  await V.goto(`${URL}/profiles/${nick}`); await V.waitForSelector('.profilepage [data-birth]');
  check('a visitor with no account reads it', (await V.textContent('.profilepage [data-birth]')).includes('14 May 1990'));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/birth-page.png` });
  const D = await signIn(`bd${s}@x.com`);
  await D.goto(`${URL}/profiles/${nick}`); await D.waitForSelector('.profilecard [data-birth]');
  check('and a signed-in stranger on the card', (await D.textContent('.profilecard [data-birth]')).includes('14 May 1990'));
  const send = (birth) => A.evaluate(async (birth) => (await fetch('http://localhost:8080/me/birth', { method: 'POST', headers: { authorization: `Bearer ${capetown.session.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ birth }) })).status, birth);
  check('the server takes nothing that is no date of birth', (await Promise.all(['1990-02-31', '1850-01-01', '2999-01-01', '<b>', 5].map(send))).every((x) => x === 400) && (await page()).birth === '1990-05-14');
  await set(A, null, null, null, 'chats');
  check('narrowed: off the page, still with B', !('birth' in await page()) && await until(B, (id) => capetown.contacts.get(id)?.birth === '1990-05-14', aId));
  await set(A, null, null, null, 'everyone');
  // A device that has not heard that the profile is public takes the date off the page all the same.
  await A2.evaluate(async () => { capetown.me.public = false; await capetown.setBirth('1990-05-14', 'chats'); });
  check('taken off the page by a device that thinks the profile is private', !('birth' in await page()));
  await until(A, () => capetown.profile.v > Date.now() + 300_000);
  await A.evaluate(() => capetown.setBirth('1990-05-14', 'everyone'));
  check('and put there again', (await page()).birth === '1990-05-14');
  await A.evaluate(async () => { await capetown.setPublic(false); });
  check('a private profile does not have it on its address', !('birth' in await page()));
  await A.evaluate(async () => { await capetown.setPublic(true); });
  check('nor after it is public again', !('birth' in await page()));
  await A.waitForSelector('select[name=birthfor]:not([disabled])');
  check('and the form says so', await until(A, () => document.querySelector('select[name=birthfor]')?.value === 'chats'));
  await A.click('button[name=birthremove]');
  check('removed: gone everywhere', await until(B, (id) => !capetown.contacts.get(id)?.birth, aId) && await until(A2, () => !capetown.profile.birth) && await A.evaluate(() => !capetown.profile.birth && !document.querySelector('button[name=birthremove]')));
  if (ok) console.log('PASS');
} catch (e) { ok = false; console.log('FAIL', e.message); await A.screenshot({ path: '/tmp/e2e/birth-a.png' }).catch(() => {}); await B.screenshot({ path: '/tmp/e2e/birth-b.png' }).catch(() => {}); }
console.log('errors', errors);
await b.close();
process.exit(ok ? 0 : 1);
