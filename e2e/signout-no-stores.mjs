// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The stores of the apps (lib/ownStores.ts) are fetched after the start, not with the app. Signing out must erase
// the device also when that fetch never worked: the chats, the keys and the log of the device's checks are gone.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
let ok = true; const errors = [];
const check = (name, v, note = '') => { console.log(`${name}:`, v, note); if (!v) ok = false; };
const b = await chromium.launch(), s = Date.now();
const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, serviceWorkers: 'block' })).newPage();
// Google's sign-in script complains by itself where its own files cannot be reached; that is not this test's matter.
p.on('pageerror', (e) => { if (!/gis is not defined/.test(e.message)) errors.push(e.message); });
let refused = 0;
await p.route(/ownStores/, (r) => { refused++; return r.abort(); });
const kept = () => p.evaluate(async () => {
  const names = (await indexedDB.databases()).map((d) => d.name).filter((n) => n === 'capetown');
  if (!names.length) return { messages: 0, secure: 0 };
  return new Promise((res) => { const r = indexedDB.open('capetown'); r.onsuccess = () => { const d = r.result, out = {}; const names = [...d.objectStoreNames]; if (!names.length) { d.close(); return res({ messages: 0, secure: 0 }); } const t = d.transaction(names); let left = names.length; for (const n of names) { const q = t.objectStore(n).count(); q.onsuccess = () => { out[n] = q.result; if (!--left) { d.close(); res(out); } }; } }; });
});
try {
  await p.goto(`${URL}/app`); await p.fill('input[type=email]', `ns${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")');
  await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  await p.click('.convlist li:has-text("Saved Messages")'); await p.waitForSelector('.composer');
  await p.fill('.composer textarea', `a note ${s}`); await p.keyboard.press('Enter'); await p.waitForSelector(`.messages :text("a note ${s}")`);
  await p.waitForTimeout(1500);
  check('the stores were asked for and could not be fetched', refused > 0, String(refused));
  const before = await kept();
  check('there is something on the device before', before.messages > 0, JSON.stringify(before));
  const key = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('.scrollpos'))?.replace(/\.scrollpos$/, '') ?? 'capetown'; localStorage.setItem(`${k}.vault-facelog`, '[{"t":1,"s":"x"}]'); return k; });
  await p.evaluate(() => window.capetown.logout());
  await p.waitForSelector('input[type=email], .landing, a[href*="app"]', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(800);
  const after = await kept();
  check('signing out erased the chats and the keys', after.messages === 0 && after.secure === 0 && (after.files ?? 0) === 0, JSON.stringify(after));
  check('and the log of the device\'s checks', (await p.evaluate((k) => localStorage.getItem(`${k}.vault-facelog`), key)) === null);
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); ok = false; }
console.log('errors', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL (see checks)');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
