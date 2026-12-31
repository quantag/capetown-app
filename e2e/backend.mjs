// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// GET /mod/backend, what the admin's app Server is made of: only an admin with a passkey gets it, and it can only be
// read. Settings had a page "Backend" for it once; its row must not come back (the app Server shows all of it).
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
  await settings(M.p);
  check('Settings has no Backend row for the admin either: the servers are the app Server', (await M.p.$('.settings .rowbtn:has-text("Moderation")')) !== null && (await M.p.$('.settings .rowbtn:has-text("Backend")')) === null);

  // The passkey is asked for where the servers are shown now, in the app Server
  await M.p.goto(URL + '/app'); await M.p.waitForSelector('.sidebar'); await M.p.click('button[title="Menu"]'); await M.p.click('.menu button[name=menuapps]'); await M.p.click('button[name=folder-admin]'); await M.p.click('button[name=tool-server]');
  await M.p.waitForSelector('[role=dialog][aria-label=Server] [data-node]', { timeout: 20000 });
  const r = await call(M, '/mod/backend');
  const text = JSON.stringify(r.body);
  check('the answer holds nothing of a person or a key', r.status === 200 && !text.includes(A.id) && !text.includes(M.id) && !/@x\.com|endpoint|p256dh|token|password/i.test(text));
  check('it can only be read', [404, 405].includes((await call(M, '/mod/backend', 'POST')).status) && [404, 405].includes((await call(M, '/mod/backend', 'DELETE')).status));

  // The passkey was used too long ago: the address is closed until it is used again
  await db.query("UPDATE sessions SET passkey_at = now() - interval '1 hour' WHERE user_id=$1", [M.id]);
  const old = await call(M, '/mod/backend');
  check('with an old passkey the address asks for it again', old.status !== 200 && old.body?.code === 'passkey_required', old.status);

  // An admin whose passkey is gone loses the page (the role counts only with a passkey)
  await db.query('DELETE FROM passkeys WHERE user_id=$1', [M.id]);
  check('without a passkey on the account the address does not exist', (await call(M, '/mod/backend')).status === 404);
} catch (e) { console.log('FAILED', e.message); ok = false; }
if (errors.length) { console.log('page errors', errors); ok = false; }
await b.close(); await db.end();
console.log(ok ? 'ALL OK' : 'FAILED');
process.exit(ok ? 0 : 1);
