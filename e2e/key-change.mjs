// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A contact's security key changes (they started a new identity). Not verified before: the chat goes on, a line in
// the chat says the key changed. Verified before: sending stops until "Accept new key", which is right there.
// The change is staged by making B's app remember another key for A than the one the server now gives.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = []; let failed = false;
const check = (name, ok) => { console.log(`${name}: ${ok}`); if (!ok) { failed = true; console.log('FAIL ' + name); } };
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
// B's app is made to hold an older key for A; the next look at the directory finds A's key "changed".
const stage = (p, a, verified) => p.evaluate(async ({ a, verified }) => { const e = window.capetown, c = e.contacts.get(a); const k = atob(c.identityKey).split(''); k[3] = String.fromCharCode(k[3].charCodeAt(0) ^ 1); c.identityKey = btoa(k.join('')); c.verified = verified; c.changedKey = undefined; await e.saveContacts(); await e.directory([a]); }, { a, verified });
try {
  const A = await user(`kca${s}@x.com`), B = await user(`kcb${s}@x.com`);
  const a = await A.evaluate(() => window.capetown.me.id);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `kcb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.chathead'); await A.fill('.composer textarea', 'hello'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await B.waitForSelector('.composer textarea'); await B.fill('.composer textarea', 'hi back'); await B.keyboard.press('Enter');
  await A.waitForSelector('.bubble:has-text("hi back")', { timeout: 15000 });

  // Not verified: no stop.
  await stage(B, a, false);
  await B.waitForSelector('.system:has-text("security key changed")', { timeout: 10000 });
  check('a line in the chat says the key changed', true);
  check('no warning bar, nothing to press', !(await B.$('.warnbar')));
  await B.fill('.composer textarea', 'still here'); await B.keyboard.press('Enter');
  check('messages keep going', await A.waitForSelector('.bubble:has-text("still here")', { timeout: 15000 }).then(() => true).catch(() => false));
  await A.fill('.composer textarea', 'me too'); await A.keyboard.press('Enter');
  check('and keep arriving', await B.waitForSelector('.bubble:has-text("me too")', { timeout: 15000 }).then(() => true).catch(() => false));
  await B.click('.chathead .avatar'); await B.waitForSelector('.profilecard');
  check('the profile notes the change, without an alarm', !!(await B.$('.profilecard [data-keychanged]')) && !(await B.$('.profilecard button[name=acceptkey]')));
  await B.click('.profilecard .profiletop button[aria-label=Close]');

  // Verified before: stop, with the button in reach.
  await stage(B, a, true);
  await B.waitForSelector('.warnbar button[name=acceptkey]', { timeout: 10000 });
  check('a verified contact whose key changed stops the chat', await B.isDisabled('.composer textarea'));
  await B.click('.warnbar button[name=acceptkey]');
  await B.waitForSelector('.warnbar', { state: 'detached', timeout: 10000 });
  check('after Accept new key they are no longer marked verified', await B.evaluate((a) => window.capetown.contacts.get(a).verified === false, a));
  await B.fill('.composer textarea', 'accepted'); await B.keyboard.press('Enter');
  check('and messages go again', await A.waitForSelector('.bubble:has-text("accepted")', { timeout: 15000 }).then(() => true).catch(() => false));

  // An app that was already stuck (older version) frees itself.
  await B.evaluate(async (a) => { const e = window.capetown, c = e.contacts.get(a); c.changedKey = c.identityKey; const k = atob(c.identityKey).split(''); k[3] = String.fromCharCode(k[3].charCodeAt(0) ^ 1); c.identityKey = btoa(k.join('')); c.verified = false; await e.saveContacts(); await e.directory([a]); }, a);
  check('a chat held back by the older version opens up by itself', await B.evaluate((a) => !window.capetown.contacts.get(a).changedKey, a) && !(await B.$('.warnbar')));

  // The support account: a key that is not in the build is never taken, and there is nothing to press.
  await B.evaluate((a) => localStorage.setItem('capetown.dev.official', JSON.stringify({ id: a, keys: ['AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='] })), a);
  const realKey = await B.evaluate((a) => window.capetown.contacts.get(a).identityKey, a);
  await stage(B, a, false);
  check('the official account with an unknown key stops, without an Accept button', await B.evaluate((a) => !!window.capetown.contacts.get(a).changedKey && !window.capetown.canAcceptKey(a), a) && !!(await B.$('.warnbar')) && !(await B.$('.warnbar button[name=acceptkey]')));
  await B.evaluate((a) => window.capetown.acceptKeyChange(a), a);
  check('and cannot be accepted by a call either', await B.evaluate((a) => !!window.capetown.contacts.get(a).changedKey, a));
  await B.evaluate(({ a, realKey }) => localStorage.setItem('capetown.dev.official', JSON.stringify({ id: a, keys: [realKey] })), { a, realKey });
  await B.evaluate((a) => window.capetown.directory([a]), a);
  check('a key that is in the build is taken', await B.evaluate((a) => !window.capetown.contacts.get(a).changedKey, a));
  await B.evaluate(() => localStorage.removeItem('capetown.dev.official'));

  // My own account: another identity key for myself is never taken silently.
  const me = await B.evaluate(() => window.capetown.me.id);
  const mine = await B.evaluate((me) => window.capetown.contacts.get(me).identityKey, me);
  await B.evaluate(async (me) => { const e = window.capetown, c = e.contacts.get(me); const k = atob(c.identityKey).split(''); k[3] = String.fromCharCode(k[3].charCodeAt(0) ^ 1); c.identityKey = btoa(k.join('')); await e.directory([me]); }, me);
  check('a different key for my own account is not taken by itself', await B.evaluate((me) => { const c = window.capetown.contacts.get(me); return !!c.changedKey && c.identityKey !== c.changedKey; }, me));
  await B.evaluate(async ({ me, mine }) => { const e = window.capetown, c = e.contacts.get(me); c.identityKey = mine; c.changedKey = undefined; await e.saveContacts(); }, { me, mine });
} catch (e) { failed = true; console.log('FAIL ' + String(e.message).split('\n').join(' | ')); }
console.log('errors', JSON.stringify(errors));
console.log(failed || errors.length ? 'FAILED' : 'PASS');
await b.close();
process.exit(failed || errors.length ? 1 : 0);
