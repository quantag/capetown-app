// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// App Lock: passcode in front of the app, locks on reload and after idle time, wrong tries slow down,
// fingerprint/face unlock (virtual authenticator), forgotten passcode removed by signing in again, history stays.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async () => { const c = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1000, height: 760 } }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); return p; };
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const lockPage = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.click('text=Privacy and Security'); await p.click('.settings >> text=App Lock'); };
try {
  const A = await mk(), B = await mk();
  await signIn(A, `xa${s}@x.com`); await signIn(B, `xb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `xb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `xb${s}`);
  await A.fill('.composer textarea', 'secret plans'); await A.waitForTimeout(100); await A.keyboard.press('Enter'); await A.waitForSelector('.bubble:has-text("secret plans")');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  const cdp = await A.context().newCDPSession(A); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await lockPage(A);
  await A.fill('input[name=newpass]', '2468'); await A.fill('input[name=newpass2]', '2468'); await A.selectOption('select[name=idle]', '1'); await A.click('button:has-text("Turn On App Lock")');
  await A.waitForSelector('text=App Lock is on');
  await A.screenshot({ path: '/tmp/e2e/applock-settings.png' });
  await A.click('button[name=locknow]'); await A.waitForSelector('.lockscreen');
  check('locked: chats are hidden and cannot be used', await A.evaluate(() => getComputedStyle(document.querySelector('.lockedunder')).visibility === 'hidden' && document.querySelector('.lockedunder').inert === true));
  await A.screenshot({ path: '/tmp/e2e/applock.png' });
  await A.fill('input[name=passcode]', '1111'); await A.click('.lockscreen button:has-text("Unlock")'); await A.waitForSelector('.lockscreen .error');
  check('wrong passcode stays locked', !!(await A.$('.lockscreen')));
  await A.fill('input[name=passcode]', '2468'); await A.click('.lockscreen button:has-text("Unlock")'); await A.waitForSelector('.lockscreen', { state: 'detached' });
  check('right passcode opens it', true);
  // Starts locked after a reload, and nothing of the chat is shown before unlocking.
  await A.reload(); await A.waitForSelector('.lockscreen', { timeout: 15000 });
  check('locked after reload, no chat text visible', !(await A.evaluate(() => document.body.innerText.includes('secret plans'))));
  // A message and a call arrive while locked.
  await B.fill('.composer textarea', 'are you there'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  await B.click('.chathead button[title="Voice call"]');
  await A.waitForSelector('.lockcall', { timeout: 20000 });
  check('a call rings while locked, without a name', (await A.textContent('.lockscreen')).includes('Incoming call') && !(await A.textContent('.lockscreen')).includes(`xb${s}`) && await A.evaluate(() => globalThis.__capetownTones.at(-1) === 'ring'));
  await A.fill('input[name=passcode]', '2468'); await A.click('.lockscreen button:has-text("Unlock")');
  await A.waitForSelector('.incoming button:has-text("Answer")', { timeout: 10000 });
  check('after unlocking the call can be answered', true);
  await A.click('.incoming button:has-text("Decline")'); await B.click('button[aria-label="End"]');
  // Fingerprint or face.
  await lockPage(A);
  await A.click('button[name=addbio]'); await A.waitForSelector('text=Fingerprint or face unlock is on', { timeout: 10000 });
  await A.click('button[name=locknow]'); await A.waitForSelector('.lockscreen');
  await A.click('button[name=biometric]'); await A.waitForSelector('.lockscreen', { state: 'detached', timeout: 10000 });
  check('fingerprint or face unlocks', true);
  // Idle lock (1 minute, clock moved forward).
  await A.evaluate(() => { const real = Date.now; Date.now = () => real() + 61_000; });
  await A.waitForSelector('.lockscreen', { timeout: 15000 });
  check('locks by itself after the idle time', true);
  await A.reload(); await A.waitForSelector('.lockscreen');
  // Wrong tries slow down.
  for (let i = 0; i < 5; i++) { await A.fill('input[name=passcode]', 'nope' + i); await A.click('.lockscreen button:has-text("Unlock")'); await A.waitForFunction(() => !document.querySelector('.lockscreen input[name=passcode]').value); await A.waitForTimeout(300); }
  check('five wrong tries: a wait is imposed', /Try again in/.test(await A.textContent('.lockscreen')) && await A.isDisabled('input[name=passcode]'));
  // Forgotten passcode, account without a passkey: signing in again is not offered (the finder of an unlocked
  // device could do that too). Only erasing is.
  await A.click('text=Forgot passcode?');
  await A.waitForSelector('button[name=askerase]');
  check('without a passkey: no sign-in shortcut, only erase', !(await A.$('.lockscreen input[type=email]')) && /only way back in is to erase/.test(await A.textContent('.lockscreen')));
  const direct = await A.evaluate(async (email) => { try { return await window.capetown.proveOwner({ email }); } catch (e) { return e.message; } }, `xa${s}@x.com`);
  check('sign-in alone never counts as proof', direct !== true);
  // Wait out the lockout (clock moved forward), unlock, add a passkey to the account.
  await A.reload(); await A.waitForSelector('.lockscreen');
  await A.evaluate(() => { const real = Date.now; Date.now = () => real() + 40_000; });
  await A.waitForFunction(() => !document.querySelector('.lockscreen input[name=passcode]').disabled, null, { timeout: 5000 });
  await A.fill('input[name=passcode]', '2468'); await A.click('.lockscreen button:has-text("Unlock")'); await A.waitForSelector('.lockscreen', { state: 'detached' });
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Settings")');
  await A.click('.settings .rowbtn:has-text("Privacy and Security")'); await A.click('.settings .rowbtn:has-text("Passkeys")');
  await A.fill('input[name=passkeyname]', 'Test laptop'); await A.click('.passkeys button:has-text("Add a passkey")');
  await A.click('.modal.confirm button:has-text("Continue")'); await A.waitForSelector('.codelist', { timeout: 15000 });
  await A.click('.modal.codes button:has-text("I saved them")'); await A.waitForSelector('.passkey:has-text("Test laptop")');
  // Forgotten passcode, account with a passkey: sign in again plus the passkey removes the lock, history stays.
  await A.reload(); await A.waitForSelector('.lockscreen');
  await A.click('text=Forgot passcode?'); await A.waitForSelector('.lockscreen input[type=email]');
  await A.fill('.lockscreen input[type=email]', `xb${s}@x.com`); await A.click('.lockscreen .devlogin button'); await A.waitForSelector('.lockscreen .error');
  check('another account cannot remove the lock', !!(await A.$('.lockscreen')));
  await A.fill('.lockscreen input[type=email]', `xa${s}@x.com`); await A.click('.lockscreen .devlogin button');
  await A.waitForSelector('.lockscreen', { state: 'detached', timeout: 15000 });
  await A.click(`.convlist li:has-text("xb${s}")`).catch(() => {});
  await A.waitForSelector('.bubble:has-text("secret plans")'); await A.waitForSelector('.bubble:has-text("are you there")');
  check('with a passkey: sign-in plus passkey removes the passcode and keeps the history', true);
  await A.reload(); await A.waitForSelector('.sidebar');
  check('no lock after that', !(await A.$('.lockscreen')));
  // Erase: the last resort.
  await lockPage(A);
  await A.fill('input[name=newpass]', '1357'); await A.fill('input[name=newpass2]', '1357'); await A.click('button:has-text("Turn On App Lock")'); await A.waitForSelector('text=App Lock is on');
  await A.reload(); await A.waitForSelector('.lockscreen');
  await A.click('text=Forgot passcode?'); await A.click('button[name=askerase]'); await A.click('button[name=erase]');
  await A.waitForSelector('.devlogin input[type=email]', { timeout: 20000 });
  await A.waitForSelector('.lockscreen', { state: 'detached', timeout: 10000 });
  // Erasing reloads the page; wait until it has settled, and retry if a reload lands in the middle of the check.
  await A.waitForLoadState('load'); await A.waitForTimeout(800);
  const settled = async (fn) => { for (let i = 0; ; i++) { try { return await A.evaluate(fn); } catch (e) { if (i >= 3) throw e; await A.waitForTimeout(1000); await A.waitForSelector('.devlogin input[type=email]', { timeout: 20000 }); } } };
  check('erase signs out and leaves nothing here', !(await A.$('.lockscreen')) && (await settled(async () => { const d = await new Promise((r) => { const q = indexedDB.open('capetown'); q.onsuccess = () => r(q.result); }); const n = await new Promise((r) => { const t = d.transaction('messages').objectStore('messages').count(); t.onsuccess = () => r(t.result); }); return n; })) === 0);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/applock-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
