// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Any approved device can approve a new one, also when the first device (which holds the identity key) is gone.
// Contacts keep the same security key and reach all devices.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const pending = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('text=Link to my other device'); return (await p.textContent('.linkcode', { timeout: 15000 })).trim(); };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const devices = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.click('.settings >> text=Devices'); await p.waitForSelector('.item:has-text("this device")'); };
try {
  const A1 = await page(), B = await page();
  await first(A1, `ka${s}@x.com`); await first(B, `kb${s}@x.com`);
  await A1.click('button[title="New chat"]'); await A1.fill('.modal input[name=who]', `kb${s}@x.com`); await A1.click('.modal button:has-text("Start")');
  await A1.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `kb${s}`);
  await say(A1, 'before');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  // Second device, approved by the first.
  const A2 = await page();
  const code = await pending(A2, `ka${s}@x.com`);
  await A1.waitForSelector('.modal.approve', { timeout: 15000 }); await A1.fill('.modal.approve input', code); await A1.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 30000 });
  await A2.waitForSelector(`.convlist li:has-text("kb${s}")`, { timeout: 30000 });
  await A2.click(`.convlist li:has-text("kb${s}")`); await A2.waitForSelector('.bubble:has-text("before")', { timeout: 30000 });
  // The first device signs out: the identity key is gone with it.
  await A1.click('button[title="Menu"]'); await A1.click('.menu button:has-text("Settings")'); await A1.click('text=Sign Out of This Device');
  await A1.waitForSelector('input[type=email]', { timeout: 20000 });
  // A third browser waits for approval, and the remaining device can't approve.
  const A3 = await page();
  const code3 = await pending(A3, `ka${s}@x.com`);
  // The remaining device was itself approved by the first one. It gets the approval window and can approve.
  await A2.waitForSelector('.modal.approve', { timeout: 15000 });
  check('approval window appears on the remaining device', true);
  const keyBefore = await B.evaluate((id) => { const c = [...window.capetown.contacts.values()].find((x) => x.name.startsWith(id)); return c && c.identityKey + '|' + (c.changedKey ?? ''); }, `ka${s}`);
  // A waiting device cannot approve anything, and a forged approval is refused.
  const api = (p, path, body) => p.evaluate(async ([path, body]) => { const e = window.capetown; const r = await fetch(`http://localhost:8080${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${e.session.token}` }, body: JSON.stringify(body) }); return r.status; }, [path, body]);
  const list = await A2.evaluate(async () => { const e = window.capetown; const r = await fetch('http://localhost:8080/devices', { headers: { authorization: `Bearer ${e.session.token}` } }); return r.json(); });
  const waiting = list.find((d) => !d.approved), mine = list.find((d) => d.approved);
  const fake = (by, key) => Buffer.from(JSON.stringify({ v: 2, by, key, cert: Buffer.alloc(64).toString('base64'), sig: Buffer.alloc(64).toString('base64') })).toString('base64');
  check('waiting device cannot approve itself', [401, 403].includes(await api(A3, `/devices/${waiting.id}/approve`, { cert: fake(waiting.id, waiting.signatureKey), linkCode: code3 })));
  check('approval naming another approver is refused', (await api(A2, `/devices/${waiting.id}/approve`, { cert: fake(waiting.id, waiting.signatureKey), linkCode: code3 })) === 400);
  check('approval with a made-up signature is refused', (await api(A2, `/devices/${waiting.id}/approve`, { cert: fake(mine.id, mine.signatureKey), linkCode: code3 })) === 400);
  await A2.fill('.modal.approve input', code3); await A2.click('.modal.approve button:has-text("Approve")');
  await A3.waitForSelector('.sidebar', { timeout: 30000 });
  check('new device is approved by the second device', true);
  await A3.waitForSelector(`.convlist li:has-text("kb${s}")`, { timeout: 30000 });
  await A3.click(`.convlist li:has-text("kb${s}")`); await A3.waitForSelector('.bubble:has-text("before")', { timeout: 30000 });
  check('history moved to the new device', true);
  // The device that took over kept its chat, and the contact still reaches both devices.
  await A2.keyboard.press('Escape'); await A2.reload(); await A2.waitForSelector('.sidebar');
  await A2.click(`.convlist li:has-text("kb${s}")`); await A2.waitForSelector('.bubble:has-text("before")');
  check('chats and history stayed on the device that took over', true);
  await say(B, 'after the change');
  await A2.waitForSelector('.bubble:has-text("after the change")', { timeout: 20000 });
  await A3.waitForSelector('.bubble:has-text("after the change")', { timeout: 20000 });
  check('contact reaches both devices', true);
  await say(A2, 'still me'); await B.waitForSelector('.bubble:has-text("still me")', { timeout: 20000 });
  await say(A3, 'new device here'); await B.waitForSelector('.bubble:has-text("new device here")', { timeout: 20000 });
  check('both devices reach the contact', true);
  await B.waitForTimeout(1000);
  const keyAfter = await B.evaluate((id) => { const c = [...window.capetown.contacts.values()].find((x) => x.name.startsWith(id)); return c && c.identityKey + '|' + (c.changedKey ?? ''); }, `ka${s}`);
  check('contact sees the same security key, no change warning', !!keyBefore && keyBefore === keyAfter && keyAfter.endsWith('|'));
  await devices(A2);
  check('device list says who approved it', /approved by/.test(await A2.textContent('.settings')));
  await A2.screenshot({ path: '/tmp/e2e/approve-any.png' });
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/takeover-${i}.png` }); }
console.log('errors', errors);
await b.close();
