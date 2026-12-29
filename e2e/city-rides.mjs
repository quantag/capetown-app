// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The cars and scooters of the village: one gets in by the button, a click or F, drives, gets out; whoever is there
// sees who drives what, cannot take it from under them, and finds it where it was left. Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = '/mnt/project-files/capetown/city/';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no such folder on this machine */ }
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [], s = Date.now(); let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const until = (p, fn, arg, ms = 40000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const mk = async (name) => {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.welcome', { state: 'detached' });
  await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=city-enter]');
  await until(p, () => document.querySelector('.city')?.dataset.city === 'ready', null, 150000); await p.click('button[name=citytold]'); return p;
};
const rides = (p) => p.evaluate(() => window.__city.rides()), where = (p) => p.evaluate(() => window.__city.where());
/** Walks to number n, by its own spot. */
const near = async (p, n) => { const r = (await rides(p))[n - 1]; await p.evaluate(({ x, z }) => window.__city.walk(x, z), r); return until(p, (k) => document.querySelector('button[name=cityride]')?.dataset.ride === k, r.kind); };
const id = (p) => p.evaluate(() => JSON.parse(atob(window.__cityPass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub);
try {
  await fetch(`${process.env.API_URL ?? 'http://localhost:8080'}/dev/reset-limits`, { method: 'POST' }).catch(() => {});
  const A = await mk('cra'), B = await mk('crb');
  const all = await rides(A), gaps = all.flatMap((a, i) => all.slice(i + 1).map((c) => Math.hypot(a.x - c.x, a.z - c.z)));
  check('two cars and three scooters stand there, far from each other', all.filter((r) => r.kind === 'car').length === 2 && all.filter((r) => r.kind === 'scooter').length === 3 && Math.min(...gaps) > 20, JSON.stringify(all));
  check('both see the same', JSON.stringify(all) === JSON.stringify(await rides(B)));
  check('at a car the button says so, and one walks round it', await near(A, 1) && /Drive the car/.test(await A.textContent('button[name=cityride]')) && !(await where(A)).ride);
  await A.click('button[name=cityride]'); check('one press, and A sits in it', await until(A, () => window.__city.where().ride === 1 && document.querySelector('button[name=cityride]')?.dataset.on === 'true'));
  const from = await where(A), ida = await id(A);
  await A.keyboard.down('KeyW'); const fast = await until(A, (f) => { const w = window.__city.where(); return Math.hypot(w.x - f.x, w.z - f.z) > 8 && w.walking; }, from);
  check('W drives it off', fast); await A.keyboard.down('KeyA'); await A.waitForTimeout(500); await A.keyboard.up('KeyA'); const face = (await where(A)).face; await A.keyboard.up('KeyW');
  check('A steers', Math.abs(face - from.face) > 0.1, `${face} ${from.face}`);
  check('B sees A drive that car', await until(B, (i) => window.__city.rides()[0].by === i && (window.__cityPeople ?? []).some((p) => p.id === i && p.ride === 1), ida));
  await A.keyboard.down('KeyS'); await A.waitForTimeout(900); await A.keyboard.up('KeyS'); await until(A, () => !window.__city.where().walking);
  const at = (await rides(A))[0]; await B.evaluate(({ x, z }) => window.__city.walk(x, z), at);
  check('and has it where A has it', await until(B, (a) => { const r = window.__city.rides()[0]; return Math.hypot(r.x - a.x, r.z - a.z) < 0.5; }, at));
  await until(B, (a) => { const w = window.__city.where(); return Math.hypot(w.x - a.x, w.z - a.z) < 3; }, at); await B.waitForTimeout(500);
  check('what somebody drives is offered to nobody', !(await B.$('button[name=cityride]')));
  await B.evaluate(() => window.__city.frame()); await B.screenshot({ path: `${SHOTS}ride-other.png` }).catch(() => {});
  await A.keyboard.press('KeyF'); check('F gets out: A stands beside it', await until(A, () => !window.__city.where().ride) && Math.hypot((await where(A)).x - at.x, (await where(A)).z - at.z) > 0.8);
  check('now B may take it, where it was left', await until(B, () => document.querySelector('button[name=cityride]')?.dataset.on === 'false') && (await B.keyboard.press('KeyF'), await until(B, () => window.__city.where().ride === 1)));
  check('and A sees that', await until(A, (i) => window.__city.rides()[0].by === i, await id(B)));
  await B.click('button[name=cityplaces]'); await B.click('[data-walk=mines]'); check('whoever wants to walk to a door gets out for it', (await where(B)).ride === 0 && await until(B, () => document.querySelector('.city')?.dataset.near === 'mines'));
  await A.click('button[name=cityplaces]'); check('Places tells of them', /Two cars and three electric scooters/.test(await A.textContent('[data-places]'))); await A.click('button[name=cityplaces]');

  // A visitor on a phone, alone.
  const V = await (await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined })).newPage(); V.on('pageerror', (e) => errors.push(e.message)); const said = []; V.on('request', (q) => { if (/\/city\/ghost$/.test(q.url())) said.push(q.postData() ?? ''); });
  await V.goto(`${URL}/games/`); await V.evaluate(() => { history.pushState(null, '', '/city/'); dispatchEvent(new PopStateEvent('popstate')); }); await until(V, () => document.querySelector('.city')?.dataset.city === 'ready', null, 150000); await V.click('button[name=cityalone]');
  check('a visitor on a phone rides a scooter, with the stick', await near(V, 2) && (await V.tap('button[name=cityride]'), await until(V, () => window.__city.where().ride === 2)));
  const v0 = await where(V); await V.evaluate(() => window.__city.stick(1, 0)); check('and it goes', await until(V, (f) => { const w = window.__city.where(); return Math.hypot(w.x - f.x, w.z - f.z) > 3; }, v0)); await V.evaluate(() => { window.__city.stick(0, 0); window.__city.frame(); });
  await V.waitForTimeout(2500); check('the server is told where a visitor rides, and not that they ride', said.length > 0 && said.every((l) => atob(l.split('.')[1]).charCodeAt(5) <= 1), said.at(-1));
  await V.screenshot({ path: `${SHOTS}ride-phone.png` }).catch(() => {});
  check('no page errors', errors.length === 0); if (errors.length) console.log(errors);
} catch (e) { console.log('FAIL', e.message); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
