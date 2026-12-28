// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Analytics, Attacks: what the server refuses is added up by kind, nothing that was sent is kept, an address appears only
// after 50 refusals within an hour, and only the admin reads it. Needs ATTACK_ADDRESSES=1 and ATTACKS_HOST (run-all.sh
// sets them) and no LiveKit. Other tests are refused things too, so sums are "at least".
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const DEV = process.env.APP_URL ?? 'http://localhost:5173', API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const rows = async (q, a = []) => (await db.query(q, a)).rows;
const SERVER = fileURLToPath(new URL('../apps/server', import.meta.url)), HOST = process.env.ATTACKS_HOST ?? '/tmp/e2e/attacks-host.json';
let ok = true;
const check = (name, v, more = '') => { console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v ? '' : ` ${more}`}`); if (!v) ok = false; };
const s = Date.now(), PATH = '/mod/admin/attacks';
// The API trusts the web server beside it to name the caller, so each part of this test comes from an address of its own.
const ip = (n) => `198.51.${(s >> 8) & 255}.${n}`;
const ask = (path, from, more = {}) => fetch(API + path, { ...more, headers: { 'x-forwarded-for': from, 'content-type': 'application/json', ...more.headers } }).then((r) => r.status);
const times = async (n, f) => { const out = []; for (let i = 0; i < n; i++) out.push(await f(i)); return out; };
const b = await chromium.launch();
const errors = [];
try {
  await db.query('DELETE FROM attack_sources'); await db.query('DELETE FROM attack_sums');
  const hour = new Date().toISOString().slice(0, 13);
  writeFileSync(HOST, JSON.stringify({ at: s, hours: { [hour]: { WordPress: 41, 'ssh-try': 1200, 'ssh-ban': 7, evil: 5 } } }));
  const p = await (await b.newContext({ viewport: { width: 1000, height: 900 } })).newPage(); p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto(`${DEV}/app`); await p.fill('input[type=email]', `attack${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
  const token = await p.evaluate(() => globalThis.capetown.session.token), mine = { headers: { authorization: `Bearer ${token}` } };
  const read = async (days = 1) => { const r = await fetch(`${API}${PATH}?days=${days}`, mine); return { status: r.status, body: await r.json() }; };
  const of = (v, kind, what) => v.list.find((x) => x.kind === kind && x.what === what)?.n ?? 0;

  check('nobody without a session reads it, nor an ordinary user', (await ask(PATH, ip(1))) === 401 && (await read()).status === 404);

  // ---------- refusals ----------
  await times(49, () => ask(`/.env?secretword${s}`, ip(2)));
  await times(60, (i) => ask(i % 2 ? `/wp-login.php?u=secretword${s}` : '/phpmyadmin/', ip(3)));
  await times(60, () => ask(`/no-such-thing-secretword${s}`, ip(4)));
  await times(60, () => ask('/.git/config', ip(5), mine));
  const bad = await times(3, () => ask('/auth/recovery', ip(6), { method: 'POST', body: JSON.stringify({ ticket: `secretword${s}`, code: 'secretword' }) }));
  check('a wrong recovery is refused', bad.every((x) => x === 401), bad.join());
  const flood = await times(80, () => ask('/auth/recovery', ip(7), { method: 'POST', body: JSON.stringify({ ticket: 'x', code: 'secretword' }) }));
  check('guessing meets its limit', flood.filter((x) => x === 429).length >= 60, flood.join());
  await times(60, () => ask('/me', ip(8), { headers: { authorization: 'Bearer made-up' } }));

  // ---------- the admin ----------
  await db.query('UPDATE users SET username=$2, public=true WHERE email=$1', [`attack${s}@x.com`, `attack${s}`]);
  await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")'); await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist'); await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@attack${s}`], { cwd: SERVER, env: process.env });
  // The window asks for the passkey, which then holds for the calls below.
  await p.goto(`${DEV}/app`); await p.waitForSelector('.sidebar'); await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-tools]'); await p.click('button[name=tool-analytics]');
  await p.click('button[name=an-tab-attacks]'); await p.waitForSelector('[data-attacks]');
  const { status, body: v } = await read();
  check('the admin reads it', status === 200 && v.step === 'hour', JSON.stringify(v).slice(0, 200));
  check('scans by what they look for', of(v, 'scan', 'Secrets') >= 109 && of(v, 'scan', 'WordPress') >= 30 && of(v, 'scan', 'Admin pages') >= 30 && of(v, 'scan', 'Other addresses') >= 60, JSON.stringify(v.list));
  check('refused sign-ins and the limit', of(v, 'signin', 'Recovery code') >= 23 && of(v, 'limit', 'second-step') >= 60, JSON.stringify(v.list));
  check('a sign-in that is no more counts apart, and not as an attack', of(v, 'token', 'Ended or made up') >= 60 && v.today === v.list.filter((x) => x.kind !== 'token').reduce((n, x) => n + x.n, 0), `${v.today}`);
  const named = Object.fromEntries((v.addresses ?? []).map((x) => [x.address, x]));
  check('an address with 60 scans is named, with the number', named[ip(3)]?.n === 60 && named[ip(3)].scan && !named[ip(3)].signin, JSON.stringify(v.addresses));
  check('an address that guesses codes is named', named[ip(7)]?.signin && named[ip(7)].n === 80, JSON.stringify(v.addresses));
  check('not named: 49 scans, unknown addresses, somebody signed in, three wrong codes, an ended sign-in', ![2, 4, 5, 6, 8].some((n) => named[ip(n)]), JSON.stringify(v.addresses));
  const kept = JSON.stringify([await rows('SELECT * FROM attack_sums'), await rows('SELECT * FROM attack_sources')]);
  check('nothing that was sent is kept', !/secretword|made-up|phpmyadmin|\.env|evil/.test(kept), kept.slice(0, 300));
  const store = new (createRequire(new URL('../apps/server/package.json', import.meta.url))('ioredis').Redis)(process.env.REDIS_URL ?? 'redis://localhost:6379'), keys = await store.keys('*attack*');
  const lives = await Promise.all(keys.map((k) => store.pttl(k)));
  check('below that it is a hash until the hour ends', keys.length > 0 && !keys.some((k) => k.includes('198.51')) && lives.every((t) => t === -2 || (t > 0 && t <= 3_600_000)), JSON.stringify([keys, lives]));
  await store.quit();
  check('a made-up span is refused', (await read(1000)).status === 400);

  // ---------- the host's part, and the window ----------
  execFileSync('npx', ['tsx', '-e', `import('./src/attacks.ts').then(async (m) => { await m.readHost(); await m.readHost(); process.exit(0); })`], { cwd: SERVER, env: process.env });
  await p.click('button[name=an-tab-overview]'); await p.click('button[name=an-tab-attacks]'); await p.waitForSelector('[data-attacks]');
  const text = (sel) => p.textContent(sel).then((t) => t ?? '');
  check('the numbers of the host, read twice and counted once', /7/.test(await text('[data-sum=bans] b')) && /1,200/.test(await text('[data-kind=ssh] [data-what="Failed tries"] .adside b')) && /^41$/.test(await text('[data-kind=site] [data-what=WordPress] .adside b')), await text('.adsums') + await text('[data-kind=ssh]'));
  check('each kind in words', /Codes and passkeys/.test(await text('[data-kind=limit]')) && /Recovery code/.test(await text('[data-kind=signin]')) && (await text('[data-addresses]')).includes(ip(7)));
  await p.click('button[name=an-span-1]'); check('today by the hour', await p.waitForSelector(`[data-vdays="${new Date().getUTCHours() + 1}"]`).then(() => true, () => false));
  await p.setViewportSize({ width: 390, height: 844 });
  check('fits a phone', await p.evaluate(() => { const e = document.querySelector('.admin .body'); return e.scrollWidth <= e.clientWidth + 1 && [...document.querySelectorAll('.adtabs button')].every((x) => x.scrollWidth <= x.clientWidth + 1); }));
  if (process.env.ATTACK_SHOTS) { await p.screenshot({ path: `${process.env.ATTACK_SHOTS}/attacks-phone.png` }); await p.setViewportSize({ width: 1000, height: 1300 }); await p.locator('.modal.admin').screenshot({ path: `${process.env.ATTACK_SHOTS}/attacks.png` }); }
} catch (e) { console.log('FAIL', e.message); ok = false; }
if (errors.length) { console.log('FAIL page errors', errors); ok = false; }
await b.close(); await db.query('DELETE FROM attack_sources'); await db.end(); rmSync(HOST, { force: true });
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
