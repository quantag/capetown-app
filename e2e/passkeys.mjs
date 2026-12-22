// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Passkeys with Chromium's virtual authenticator: add one (recovery codes shown once), second step after sign-in,
// recovery code (single use), sign-in with the passkey alone, and a fresh confirmation before sensitive actions.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const sql = async (q) => String(Object.values((await db.query(q)).rows[0] ?? {})[0] ?? '');
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
async function page(withAuth) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 }, permissions: ['clipboard-write'] });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  let cdp = null, authenticatorId = null;
  if (withAuth) {
    cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }));
  }
  await p.goto(URL);
  return { p, cdp, authenticatorId };
}
const s = Date.now(), email = `pk${s}@x.com`;
const devLogin = async (p) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
try {
  const A = await page(true);
  await devLogin(A.p); await A.p.waitForSelector('.welcome'); await A.p.click('.welcome button:has-text("Continue")'); await A.p.waitForSelector('.sidebar');
  await A.p.click('button[title="Menu"]'); await A.p.click('.menu button:has-text("Settings")');
  await A.p.click('.settings .rowbtn:has-text("Privacy and Security")'); await A.p.click('.settings .rowbtn:has-text("Passkeys")');
  await A.p.waitForSelector('.passkeys:has-text("No passkeys yet")');
  await A.p.fill('input[name=passkeyname]', 'Test laptop');
  await A.p.click('.passkeys button:has-text("Add a passkey")');
  check('warning before the first passkey', /only way in/.test(await A.p.textContent('.modal.confirm')));
  await A.p.click('.modal.confirm button:has-text("Continue")');
  await A.p.waitForSelector('.codelist', { timeout: 15000 });
  const codes = (await A.p.textContent('.codelist')).trim().split('\n');
  check('8 recovery codes shown once', codes.length === 8 && codes.every((c) => /^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/.test(c)));
  await A.p.screenshot({ path: '/tmp/e2e/passkey-codes.png' });
  await A.p.click('.modal.codes button:has-text("I saved them")');
  await A.p.waitForSelector('.passkey:has-text("Test laptop")');
  check('codes are stored only as hashes', (await sql(`select count(*) from recovery_codes where encode(code_hash,'escape') like '%${codes[0]}%'`)) === '0' && (await sql(`select count(*) from recovery_codes rc join users u on u.id=rc.user_id where u.email='${email}'`)) === '8');
  await A.p.screenshot({ path: '/tmp/e2e/passkeys.png' });
  const { credentials } = await A.cdp.send('WebAuthn.getCredentials', { authenticatorId: A.authenticatorId });

  // New device without the passkey: sign-in stops at the second step; a recovery code gets in, once.
  const B = await page(false);
  await devLogin(B.p); await B.p.waitForSelector('h1:has-text("One more step")');
  const direct = await (await fetch(API + '/auth/dev', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json();
  check('server gives no session before the second step', !direct.token && direct.needsPasskey === true);
  await B.p.click('button:has-text("Use a recovery code instead")');
  await B.p.fill('input[name=recovery]', 'AAAAA-AAAAA'); await B.p.click('button:has-text("Sign in with recovery code")');
  await B.p.waitForSelector('.error:has-text("wrong or was already used")');
  await B.p.fill('input[name=recovery]', codes[0].toLowerCase()); await B.p.click('button:has-text("Sign in with recovery code")');
  await B.p.waitForSelector('text=Link to my other device', { timeout: 15000 });
  check('recovery code signs in', true);
  const C = await page(false);
  await devLogin(C.p); await C.p.waitForSelector('h1:has-text("One more step")');
  await C.p.click('button:has-text("Use a recovery code instead")');
  await C.p.fill('input[name=recovery]', codes[0]); await C.p.click('button:has-text("Sign in with recovery code")');
  await C.p.waitForSelector('.error:has-text("wrong or was already used")');
  check('a recovery code works only once', true);

  // A device that has the passkey: second step with it, then sign-in with the passkey alone.
  const D = await page(true);
  for (const c of credentials) await D.cdp.send('WebAuthn.addCredential', { authenticatorId: D.authenticatorId, credential: c });
  await devLogin(D.p); await D.p.waitForSelector('h1:has-text("One more step")');
  await D.p.click('button:has-text("Continue with passkey")');
  await D.p.waitForSelector('text=Link to my other device', { timeout: 15000 });
  check('second step with the passkey', true);
  const E = await page(true);
  // Copied from D with its current use counter: a copy with an old counter is refused as a possible clone.
  for (const c of (await D.cdp.send('WebAuthn.getCredentials', { authenticatorId: D.authenticatorId })).credentials) await E.cdp.send('WebAuthn.addCredential', { authenticatorId: E.authenticatorId, credential: c });
  await E.p.click('button:has-text("Use a passkey")');
  await E.p.waitForSelector('text=Link to my other device', { timeout: 15000 });
  check('sign-in with the passkey alone', true);

  // A's own authenticator is now behind (D and E used copies), as a cloned passkey would be: refresh it for the rest.
  await A.cdp.send('WebAuthn.clearCredentials', { authenticatorId: A.authenticatorId });
  for (const c of (await E.cdp.send('WebAuthn.getCredentials', { authenticatorId: E.authenticatorId })).credentials) await A.cdp.send('WebAuthn.addCredential', { authenticatorId: A.authenticatorId, credential: c });
  // Sensitive actions need a recent confirmation. Make A's session old, then try directly and through the app.
  await sql(`update sessions set fresh_at = now() - interval '10 minutes' where user_id=(select id from users where email='${email}')`);
  const token = await A.p.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes('/src/lib/api.ts')) ?? '/src/lib/api.ts'); return m.getToken(); });
  const del = await fetch(API + '/me', { method: 'DELETE', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ confirm: 'DELETE' }) });
  check('deleting the account without a fresh confirmation is refused', del.status === 403 && (await del.json()).code === 'confirm_required');
  await A.p.click('.passkeys button:has-text("New recovery codes")');
  await A.p.waitForSelector('.codelist', { timeout: 15000 });   // the app asked for the passkey in between
  const codes2 = (await A.p.textContent('.codelist')).trim().split('\n');
  check('new codes after confirming with the passkey; old ones are gone', codes2.length === 8 && !codes2.includes(codes[1]));
  await A.p.click('.modal.codes button:has-text("I saved them")');
  await sql(`update sessions set fresh_at = now() - interval '10 minutes' where user_id=(select id from users where email='${email}')`);
  await A.p.click('.passkey button:has-text("Remove")');
  await A.p.waitForSelector('.passkeys:has-text("No passkeys yet")', { timeout: 15000 });
  check('removed; recovery codes deleted with the last passkey', (await sql(`select count(*) from recovery_codes rc join users u on u.id=rc.user_id where u.email='${email}'`)) === '0');
  const after = await (await fetch(API + '/auth/dev', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json();
  check('without passkeys sign-in is one step again', !!after.token);
  // A device that is not approved cannot add the first passkey.
  const add = await fetch(API + '/passkeys/register/options', { method: 'POST', headers: { authorization: `Bearer ${after.token}` } });
  check('an unapproved device cannot add a passkey', add.status === 403);
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 4).join(' | ')); }
console.log('errors', errors);
await b.close();
await db.end();
