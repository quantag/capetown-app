// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Screen time: counted while the app is in front and in use, not while it is hidden; everyone sees their own in
// Settings, only an admin sees all (Moderation, Screen time).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
const SERVER = fileURLToPath(new globalThis.URL('../apps/server', import.meta.url));
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
async function mk(tag, withAuth) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, timezoneId: 'Europe/Berlin' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (withAuth) {
    const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  }
  const email = `${tag}${s}@x.com`;
  await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const { id } = await one('SELECT id FROM users WHERE email=$1', [email]);
  await db.query('UPDATE users SET username=$2, public=true WHERE id=$1', [id, `${tag}${s}`]);
  return { p, id, name: `${tag}${s}` };
}
const call = (u, path) => u.p.evaluate(async ([api, path]) => {
  const r = await fetch(api + path, { headers: { authorization: `Bearer ${globalThis.capetown.session.token}` } });
  return { status: r.status, body: await r.json() };
}, [API, path]);
const mine = async (u) => { const r = await call(u, '/me/screentime?tz=-60'); return r.body.days.find((d) => d.day === r.body.today)?.ms ?? 0; };
// The window goes to the back and comes to the front, as the page sees it.
const show = (u, v) => u.p.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { value: v ? 'visible' : 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
const settings = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings'); };
try {
  const A = await mk('ada', false), M = await mk('mia', true);
  await A.p.waitForTimeout(4000);
  await show(A, false); await A.p.waitForTimeout(500);
  const t1 = await mine(A);
  check('time in front is counted, to the moment the window goes to the back', t1 >= 3500 && t1 < 60_000);
  await A.p.waitForTimeout(4000);
  check('time in the back is not', (await mine(A)) === t1);
  await show(A, true); await A.p.waitForTimeout(3000); await show(A, false); await A.p.waitForTimeout(500);
  const t2 = await mine(A);
  check('it goes on when the window is back', t2 - t1 >= 2500 && t2 - t1 < 6000);
  const row = await one("SELECT to_char(day, 'YYYY-MM-DD') AS day, ms FROM screen_time WHERE user_id=$1", [A.id]);
  check("one number under the person's own date", row.day === new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) && row.ms === t2);

  // Days before, for the page
  await db.query('INSERT INTO screen_time (user_id, day, ms) SELECT $1, $2::date - n, 600000 * n FROM generate_series(1, 20) n', [A.id, row.day]);
  await show(A, true);
  await settings(A.p); await A.p.click('.settings .rowbtn:has-text("Screen Time")'); await A.p.waitForSelector('.screentime .stbig');
  const page = await A.p.textContent('.screentime');
  check('my page: today, seven days, sums', (await A.p.$$('.screentime .stday')).length === 7 && /Yesterday\s*10 min/.test(page) && /Last 7 days3 h 30 min/.test(page) && /Last 30 days35 h/.test(page));
  await A.p.screenshot({ path: '/tmp/e2e/screentime-mine.png' });

  check('an ordinary user does not get the list of all', (await call(A, '/mod/screentime')).status === 404);
  await db.query("UPDATE users SET role='moderator' WHERE id=$1", [M.id]);
  await settings(M.p); await M.p.click('.settings .rowbtn:has-text("Privacy and Security")'); await M.p.click('.settings .rowbtn:has-text("Passkeys")');
  await M.p.fill('input[name=passkeyname]', 'Test key'); await M.p.click('.passkeys button:has-text("Add a passkey")');
  await M.p.click('.modal.confirm button:has-text("Continue")'); await M.p.waitForSelector('.codelist', { timeout: 15000 });
  await M.p.click('.modal.codes button:has-text("I saved them")'); await M.p.waitForSelector('.passkey:has-text("Test key")');
  check('nor does a moderator', (await call(M, '/mod/screentime')).status === 404);
  // The admin: role from the server command, and a passkey
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await M.p.reload(); await M.p.waitForSelector('.sidebar');
  await settings(M.p); await M.p.click('.settings .rowbtn:has-text("Moderation")'); await M.p.click('button[name=tab-time]');
  const line = `[data-person="${A.id}"]`;
  await M.p.waitForSelector(line, { timeout: 15000 });
  check('the admin sees everyone, seven days first', /3 h 30 min/.test(await M.p.textContent(line)) && (await M.p.textContent(line)).includes(A.name));
  await M.p.click('button[name=span-30]'); await M.p.waitForFunction((l) => /35 h/.test(document.querySelector(l)?.textContent ?? ''), line);
  await M.p.screenshot({ path: '/tmp/e2e/screentime-all.png' });
  await M.p.click('button[name=span-1]'); await M.p.waitForFunction((l) => /min$/.test(document.querySelector(l)?.textContent ?? '') && !/35 h/.test(document.querySelector(l).textContent), line);
  check('and can choose the days', true);
  check('looking is in the staff log, once a day', (await one("SELECT count(*)::int AS n FROM mod_log WHERE actor=$1 AND action='screentime-viewed'", [M.id])).n === 1);
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
