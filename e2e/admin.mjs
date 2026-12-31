// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Apps, Admin, Analytics, People: only an admin with a passkey has the folder and gets the addresses. It shows the
// accounts, the apps, and who opened which app and when (noted only with APP_USE=1, which run-all.sh sets), and
// changes nothing. Needs no LiveKit.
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
async function mk(tag, withAuth, viewport = { width: 1000, height: 760 }) {
  const ctx = await b.newContext({ viewport });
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
const call = (u, path, method = 'GET') => u.p.evaluate(async ([api, path, method]) => {
  const r = await fetch(api + path, { method, headers: { authorization: `Bearer ${globalThis.capetown.session.token}` } });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [API, path, method]);
const settings = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.waitForSelector('.settings'); };
const addPasskey = async (p) => {
  await settings(p); await p.click('.settings .rowbtn:has-text("Privacy and Security")'); await p.click('.settings .rowbtn:has-text("Passkeys")');
  await p.fill('input[name=passkeyname]', 'Test key'); await p.click('.passkeys button:has-text("Add a passkey")');
  await p.click('.modal.confirm button:has-text("Continue")'); await p.waitForSelector('.codelist', { timeout: 15000 });
  await p.click('.modal.codes button:has-text("I saved them")'); await p.waitForSelector('.passkey:has-text("Test key")');
};
const apps = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); };
const closeWin = async (p) => { await p.click('.backdrop.top .modal header button[aria-label=Close]'); };
const useOf = async (id) => (await db.query('SELECT app, opens FROM app_use WHERE user_id=$1 ORDER BY app', [id])).rows;
const until = async (f, ms = 8000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 150)); } };
const PATHS = ['/mod/admin/people', '/mod/admin/apps', '/mod/admin/use'];
try {
  const A = await mk('ada', false), M = await mk('mia', true);
  for (const path of PATHS) check(`nobody without a session gets ${path}`, (await fetch(`${API}${path}`)).status === 401);
  for (const path of PATHS) check(`an ordinary user does not get ${path}`, (await call(A, path)).status === 404);
  check('the server says that it notes app use', (await (await fetch(`${API}/config`)).json()).appUse === true);

  // An ordinary person opens a tool and a game: both are noted for the account, and they see no Admin card
  await apps(A.p); await A.p.click('button[name=folder-tools]'); await A.p.waitForSelector('button[name=tool-math]');
  check('an ordinary user has no Admin card', (await A.p.$('button[name=tool-admin]')) === null);
  await A.p.click('button[name=folderback]'); await A.p.waitForSelector('button[name=folder-tools]');
  check('and no folder Admin', (await A.p.$('button[name=folder-admin]')) === null);
  await A.p.click('button[name=folder-tools]'); await A.p.waitForSelector('button[name=tool-math]');
  await A.p.click('button[name=folderback]'); await A.p.click('button[name=folder-office]'); await A.p.click('button[name=tool-sheet]'); await A.p.waitForSelector('.backdrop.top .modal, .gamemodal, .sheet', { timeout: 20000 });
  check('opening a tool is noted', !!(await until(async () => (await useOf(A.id)).some((r) => r.app === 't:sheet'))));
  await A.p.goto(URL + '/app'); await A.p.waitForSelector('.sidebar');
  await apps(A.p); await A.p.click('button[name=folder-games]').then(() => A.p.click('button[name=sub-all]')); await A.p.click('.apps button[name=app-mines]'); await A.p.waitForSelector('.mines .mfc', { timeout: 20000 });
  check('opening a game is noted', !!(await until(async () => (await useOf(A.id)).some((r) => r.app === 'g:mines'))));
  const post = (u, app) => u.p.evaluate(async ([api, app]) => (await fetch(api + '/me/app-use', { method: 'POST', headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ app, several: false }) })).status, [API, app]);
  check('a second opening adds to the same row', (await post(A, 'g:mines')) === 200 && (await useOf(A.id)).find((r) => r.app === 'g:mines').opens === 2);
  check('a made-up name is refused', (await post(A, 'x:mines')) === 400 && (await post(A, 'g:Mines <b>')) === 400 && (await post(A, `g:${'a'.repeat(40)}`)) === 400);
  check('nobody notes anything without a session', (await fetch(`${API}/me/app-use`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"app":"g:mines"}' })).status === 401);

  await db.query("UPDATE users SET role='moderator' WHERE id=$1", [M.id]);
  await addPasskey(M.p);
  for (const path of PATHS) check(`a moderator does not get ${path}`, (await call(M, path)).status === 404);
  await M.p.goto(URL + '/app'); await M.p.waitForSelector('.sidebar'); await apps(M.p); await M.p.click('button[name=folder-tools]'); await M.p.waitForSelector('button[name=tool-math]');
  check('a moderator has no Admin card', (await M.p.$('button[name=tool-admin]')) === null);
  await M.p.click('button[name=folderback]'); await M.p.waitForSelector('button[name=folder-tools]');
  check('and no folder Admin', (await M.p.$('button[name=folder-admin]')) === null);

  // The admin: role from the server command, and a passkey
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await M.p.goto(URL + '/app'); await M.p.waitForSelector('.sidebar'); await apps(M.p); await M.p.waitForSelector('button[name=folder-admin]');
  check('the admin has a folder Admin, the last one', await M.p.evaluate(() => [...document.querySelectorAll('.appfolders .appfolder')].pop()?.getAttribute('name') === 'folder-admin'));
  await M.p.click('button[name=folder-tools]'); await M.p.waitForSelector('button[name=tool-math]');
  check('the admin tools are not among the other tools any more', (await M.p.$('button[name=tool-admin]')) === null);
  await M.p.click('button[name=folderback]'); await M.p.click('button[name=folder-admin]'); await M.p.waitForSelector('button[name=tool-analytics]');
  check('the folder is called Admin and holds the admin tools', (await M.p.textContent('header h1')) === 'Admin' && (await M.p.$$eval('[data-toolfolder=admin] .gamecard', (l) => l.map((x) => x.getAttribute('name')).join(' '))).startsWith('tool-server') && !!(await M.p.$('button[name=tool-moderation]')));
  await M.p.screenshot({ path: '/tmp/e2e/admin-folder.png' });
  await M.p.click('button[name=tool-moderation]'); await M.p.waitForSelector('.modal.admin[aria-label=Moderation] .moderation', { timeout: 20000 });
  check('Moderation opens from the folder', /Reports/.test(await M.p.textContent('.modal.admin[aria-label=Moderation]')));
  await M.p.click('.modal.admin[aria-label=Moderation] button[aria-label=Close]');
  check('there is no app People beside Analytics any more', (await M.p.$('button[name=tool-admin]')) === null);
  await M.p.click('button[name=tool-analytics]'); await M.p.waitForSelector('[data-analytics]');
  await M.p.click('button[name=an-tab-people]');
  await M.p.waitForSelector(`.admin [data-person="${A.id}"]`, { timeout: 20000 });
  check('People is a tab of Analytics, opens on the accounts and shows no servers', (await M.p.textContent('.modal.admin[aria-label=Analytics] header b')) === 'Analytics' && (await M.p.getAttribute('[data-admin]', 'data-admin')) === 'people' && (await M.p.$('button[name=ad-tab-servers]')) === null && (await M.p.$('.admin .backend')) === null);
  check('opening an app of the admin is not noted', !(await useOf(M.id)).some((r) => r.app === 't:admin' || r.app === 't:analytics'));

  await M.p.click('button[name=ad-tab-people]'); await M.p.waitForSelector(`.admin [data-person="${A.id}"]`, { timeout: 20000 });
  const accounts = (await one('SELECT count(*)::int AS n FROM users')).n;
  check('People: the number of accounts', Math.abs(Number(await M.p.textContent('.admin [data-sum=accounts] b')) - accounts) <= 2);
  const row = await M.p.textContent(`.admin [data-person="${A.id}"]`);
  check('People: a person with when they were here, devices and what they opened', row.includes(A.name) && /Here (just now|\d+ min ago)/.test(row) && /1 device/.test(row) && /2 apps, 3 times/.test(row));
  check('People: the admin is marked', /Admin/.test(await M.p.textContent(`.admin [data-person="${M.id}"]`)));
  await M.p.fill('.admin input[name=ad-find]', A.name);
  check('People: found by name', (await M.p.$$('.admin [data-person]')).length === 1);
  await M.p.screenshot({ path: '/tmp/e2e/admin-people.png' });
  await M.p.click(`.admin [data-person="${A.id}"]`); await M.p.waitForSelector('.admin [data-use-row]');
  const mine = await M.p.$$eval('.admin [data-use-row]', (l) => l.map((n) => n.textContent));
  check('one person: their apps by name, how often and when', mine.length === 2 && mine.some((t) => /Mines.*2 times.*last/.test(t)) && mine.some((t) => /Spreadsheet.*1 time /.test(t)));
  check('with their name, when they were here, and the same day by day', (await M.p.textContent('.admin [data-person-name]')).includes(A.name) && /Here .* 1 device/.test(await M.p.textContent('.admin [data-person-head]')) && !!(await M.p.waitForSelector('.admin [data-use-days]', { timeout: 20000 })));
  await M.p.screenshot({ path: '/tmp/e2e/admin-person.png' });
  await M.p.click('button[name=ad-back]');

  await M.p.click('button[name=ad-tab-apps]'); await M.p.waitForSelector('.admin [data-app="g:mines"]');
  check('Apps: every opened app with openings and people', /Mines.*Game.*\d+ (person|people).*\d+$/.test(await M.p.textContent('.admin [data-app="g:mines"]')) && Number(await M.p.textContent('.admin [data-app="g:mines"] .adside b')) >= 2 && /Spreadsheet.*Tool/.test(await M.p.textContent('.admin [data-app="t:sheet"]')));
  await M.p.screenshot({ path: '/tmp/e2e/admin-apps.png' });
  await M.p.click('.admin [data-app="g:mines"]'); await M.p.waitForSelector('.admin [data-use-row]');
  check('one app: who opened it', (await M.p.textContent('.admin')).includes(A.name));
  await M.p.click('button[name=ad-back]');
  await M.p.click('button[name=ad-tab-activity]'); await M.p.waitForSelector('.admin [data-use-row]');
  check('Activity: who, what and when', (await M.p.$$eval('.admin [data-use-row]', (l) => l.map((n) => n.textContent))).some((t) => t.includes(A.name) && /Mines/.test(t) && /2 times/.test(t)));
  await M.p.screenshot({ path: '/tmp/e2e/admin-activity.png' });
  check('it says that it only shows', /only shows/.test(await M.p.textContent('.admin [data-admin]')));

  for (const path of PATHS) {
    const r = await call(M, path);
    check(`${path} holds no email, key or address`, r.status === 200 && !/@x\.com|google_sub|identity|token|password|picture/i.test(JSON.stringify(r.body)));
    check(`${path} can only be read`, [404, 405].includes((await call(M, path, 'POST')).status) && [404, 405].includes((await call(M, path, 'DELETE')).status));
  }
  check('a wrong span or id is refused', (await call(M, '/mod/admin/use?days=1000')).status === 400 && (await call(M, '/mod/admin/use?user=1')).status === 400 && (await call(M, "/mod/admin/use?app=g:x'--")).status === 400);
  check('that the admin looked is in the staff log, once', (await one("SELECT count(*)::int AS n FROM mod_log WHERE actor=$1 AND action='app-use-viewed'", [M.id])).n === 1);

  // The passkey was used too long ago: the server asks for it again
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour' WHERE user_id=$1", [M.id]);
  check('with an old passkey the server asks for it', (await call(M, '/mod/admin/people')).body?.code === 'passkey_required');
  await M.p.click('button[name=ad-tab-people]'); await M.p.waitForSelector(`.admin [data-person="${A.id}"]`, { timeout: 20000 });
  check('and the app asks for the passkey and goes on', (await call(M, '/mod/admin/people')).status === 200);

  // On a phone
  await M.p.setViewportSize({ width: 390, height: 800 });
  check('fits a phone', await M.p.evaluate(() => document.querySelector('.admin .body').scrollWidth <= document.querySelector('.admin .body').clientWidth + 1));
  await M.p.screenshot({ path: '/tmp/e2e/admin-phone.png' });

  // An account that is deleted takes its rows along; an admin without a passkey loses the app
  await db.query('DELETE FROM users WHERE id=$1', [A.id]);
  check('a deleted account leaves no rows', (await useOf(A.id)).length === 0);
  await db.query('DELETE FROM passkeys WHERE user_id=$1', [M.id]);
  check('without a passkey on the account the addresses do not exist', (await call(M, '/mod/admin/people')).status === 404);
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
