// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Settings, Backend: only an admin with a passkey gets the page and its address; it shows the nodes, the database,
// the services and the monitor's picture, and changes nothing.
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
try {
  const A = await mk('ada', false), M = await mk('mia', true);
  check('nobody without a session gets the address', (await (await fetch(`${API}/mod/backend`)).status) === 401);
  check('an ordinary user does not get it', (await call(A, '/mod/backend')).status === 404);
  await settings(A.p);
  check('and has no Backend row', (await A.p.$('.settings .rowbtn:has-text("Backend")')) === null);

  await db.query("UPDATE users SET role='moderator' WHERE id=$1", [M.id]);
  await addPasskey(M.p);
  check('nor does a moderator', (await call(M, '/mod/backend')).status === 404);
  await M.p.reload(); await M.p.waitForSelector('.sidebar'); await settings(M.p);
  check('a moderator has no Backend row', (await M.p.$('.settings .rowbtn:has-text("Moderation")')) !== null && (await M.p.$('.settings .rowbtn:has-text("Backend")')) === null);

  // The admin: role from the server command, and a passkey
  execFileSync('npx', ['tsx', 'src/cli.ts', 'admin', 'grant', `@${M.name}`], { cwd: SERVER, env: process.env });
  await M.p.reload(); await M.p.waitForSelector('.sidebar');
  await settings(M.p); await M.p.click('.settings .rowbtn:has-text("Backend")');
  await M.p.waitForSelector('.backend [data-node]', { timeout: 20000 });
  const nodes = await M.p.$$eval('.backend [data-node]', (l) => l.map((n) => ({ alive: n.dataset.alive, text: n.textContent })));
  check('the admin sees this node, running', nodes.length >= 1 && nodes[0].alive === '1' && /Running for/.test(nodes[0].text) && /answered this page/.test(nodes[0].text));
  check('with load, memory, disk and open connections', /Load.*of \d+ cores?/.test(nodes[0].text) && /Memory.*of/.test(nodes[0].text) && /Disk.*free of/.test(nodes[0].text) && /Open connections\d+/.test(nodes[0].text));
  const page = await M.p.textContent('.backend');
  const accounts = (await one('SELECT count(*)::int AS n FROM users')).n;
  check('the database answers, with its size and counts', /PostgreSQLanswers in \d+ ms/.test(page) && /Connections\d+ of \d+/.test(page) && Number(/(\d+)/.exec(await M.p.textContent('.backend [data-line=accounts] b'))[1]) >= accounts - 2);
  check('Redis and housekeeping have a line', /answers|not used/.test(await M.p.textContent('.backend [data-line=redis]')) && /on time|late/.test(await M.p.textContent('.backend [data-line=cleanup]')));
  check('the page says that it only shows', /only shows/.test(page) && (await M.p.$$('.backend button')).length === 0);
  await M.p.screenshot({ path: '/tmp/e2e/backend.png', fullPage: true });

  const r = await call(M, '/mod/backend');
  const text = JSON.stringify(r.body);
  check('the answer holds nothing of a person or a key', r.status === 200 && !text.includes(A.id) && !text.includes(M.id) && !/@x\.com|endpoint|p256dh|token|password/i.test(text));
  check('it can only be read', [404, 405].includes((await call(M, '/mod/backend', 'POST')).status) && [404, 405].includes((await call(M, '/mod/backend', 'DELETE')).status));

  // It refreshes itself
  const again = await M.p.waitForResponse((r) => r.url().endsWith('/mod/backend') && r.request().method() === 'GET', { timeout: 25000 }).catch(() => null);
  check('the page refreshes itself', again?.status() === 200);

  // The passkey was used too long ago: no prompt out of nowhere, a button instead
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour' WHERE user_id=$1", [M.id]);
  await M.p.waitForSelector('button[name=backend-refresh]', { timeout: 25000 });
  check('when the passkey is old the page waits with a Refresh button', true);
  await M.p.click('button[name=backend-refresh]');
  await M.p.waitForSelector('button[name=backend-refresh]', { state: 'detached', timeout: 20000 });
  check('and the passkey brings it back', (await call(M, '/mod/backend')).status === 200);

  // An admin whose passkey is gone loses the page (the role counts only with a passkey)
  await db.query('DELETE FROM passkeys WHERE user_id=$1', [M.id]);
  check('without a passkey on the account the address does not exist', (await call(M, '/mod/backend')).status === 404);
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
