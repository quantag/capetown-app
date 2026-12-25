// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A device whose session has ended erases its chats, so an approved device must stay signed in while it is used:
// its session's end moves on. A sign-in without approval keeps its short life, and a removed device ends at once.
import { createRequire } from 'node:module';
import { execFileSync, execSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SERVER = new URL('../apps/server', import.meta.url).pathname;
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const b = await chromium.launch();
const s = Date.now(), mail = `sa${s}@x.com`;
const mine = `s.user_id=(select id from users where email='${mail}')`;
const of = (approved) => `${mine} and exists (select 1 from devices d where d.id=s.device_id and (d.cert is not null)=${approved})`;
const days = (which) => Number(sql(`select round(extract(epoch from min(s.expires_at)-now())/86400) from sessions s where ${which}`));
/** As if the sign-in were `d` days from its end, from before sessions moved on. */
const age = (which, d) => sql(`update sessions s set expires_at=now()+interval '${d} days', extended_at=null where ${which}`);
async function open(email) {
  const p = await (await b.newContext()).newPage();
  p.setDefaultTimeout(20000);
  await p.goto(`${BASE}/app`); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  return p;
}
async function ready(p) {
  await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
const stored = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('capetown'); r.onsuccess = () => { const q = r.result.transaction('messages').objectStore('messages').count(); q.onsuccess = () => { r.result.close(); res(q.result); }; }; }));
try {
  const [A] = await Promise.all([open(mail).then(ready), open(`sb${s}@x.com`).then(ready)]);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `sb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea'); await A.fill('.composer textarea', 'keep me'); await A.keyboard.press('Enter');
  await A.waitForSelector('.msg:has-text("keep me")'); await A.waitForTimeout(1000);
  check('there is a message on the device', (await stored(A)) > 0);

  age(of(true), 1);
  await A.reload(); await A.waitForSelector('.sidebar'); await A.waitForTimeout(1500);
  check('a device that is used stays signed in', days(of(true)) === 365);
  check('its messages are still there', (await stored(A)) > 0);

  const C = await open(mail);
  await C.click('button:has-text("Link to my other device")'); await A.waitForSelector('.modal.approve');
  age(of(false), 5);
  await C.reload(); await C.waitForTimeout(2000);
  check('a sign-in that nobody approved does not move on', days(of(false)) === 5);

  // The server's start does the same for devices that are not opened now, and only for approved ones.
  await A.context().setOffline(true);
  age(of(true), 5);
  execFileSync('node', ['--import', 'tsx', '--input-type=module', '-e', "const { keepDeviceSessions } = await import('./src/auth.ts'); const { pool } = await import('./src/db.ts'); await keepDeviceSessions(); await pool.end(); process.exit(0);"], { cwd: SERVER, stdio: 'inherit' });
  check('at the start of the server: approved devices only', days(of(true)) === 365 && days(of(false)) === 5);
  await A.context().setOffline(false);

  // Removed on the server: the end is at once, whatever the date says.
  sql(`update devices set revoked_at=now() where id in (select s.device_id from sessions s where ${of(true)})`);
  await A.reload(); await A.waitForSelector('input[type=email]');
  check('a removed device is signed out and its messages are gone', (await stored(A)) === 0);
} catch (e) { console.log('FAIL', e.message); failed = true; }
await b.close();
process.exit(failed ? 1 : 0);
