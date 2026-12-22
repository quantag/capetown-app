// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The official CapeTown account (support): made only by the server command, opened with a one-time code, useless
// until it has a passkey, reachable by anyone from Help, marked only when id and key are pinned in the build,
// kept out of groups, and a lost device goes through the waiting identity reset.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { backToChats, menu, settingsPage } from './ui.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:8080';
const DB = process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown';
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: DB, max: 1 });
const sql = async (q) => String(Object.values((await db.query(q)).rows[0] ?? {})[0] ?? '');
const cli = (cmd) => execFileSync('node', ['--import', 'tsx', 'src/official-cli.ts', cmd], { cwd: new globalThis.URL('../apps/server/', import.meta.url), env: { ...process.env, DATABASE_URL: DB }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const codeIn = (out) => out.match(/^\s+([A-Z2-9]{5}(?:-[A-Z2-9]{1,5}){5})\s*$/m)?.[1];
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
async function page({ passkeys = false, pin } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
  if (pin) await ctx.addInitScript((v) => localStorage.setItem('capetown.dev.official', v), JSON.stringify(pin));
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  if (passkeys) {
    const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  }
  return p;
}
const token = (p) => p.evaluate(() => window.capetown.session.token);
const s = Date.now();
const devUser = async (p, name) => {
  await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('text=Sign in');
  await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar');
};
try {
  // A clean start: no official account from an earlier run.
  await db.query('DELETE FROM users WHERE official');
  const made = cli('create');
  const id = made.match(/Account id: ([0-9a-f-]{36})/)?.[1];
  const code1 = codeIn(made);
  check('the command makes the account and prints a code', !!id && !!code1);
  let twice = '';
  try { cli('create'); } catch (e) { twice = String(e.stderr); }
  check('a second create is refused', /already exists/.test(twice));

  // --- the code, over the API ---
  const wrong = await call('POST', '/auth/service-code', null, { code: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE-F' });
  check('a wrong code is refused', wrong.status === 401);
  const in1 = await call('POST', '/auth/service-code', null, { code: code1.toLowerCase() });
  check('the code signs in, the account says it needs a passkey', in1.status === 200 && in1.body.user.official === true && in1.body.user.needsPasskey === true && in1.body.user.id === id);
  const again = await call('POST', '/auth/service-code', null, { code: code1 });
  check('the code works once, same answer as a wrong one', again.status === 401 && again.body.error === wrong.body.error);
  const t1 = in1.body.token;
  const bare = await Promise.all([call('GET', '/conversations', t1), call('GET', '/users/browse?q=', t1), call('POST', '/me/username', t1, { username: 'other' }), call('GET', '/users/lookup?q=capetown', t1)]);
  check('without a passkey everything else is refused', bare.every((r) => r.status === 403 && (r.body.code === 'passkey_required' || r.body.error)));
  check('without a passkey it can look at itself', (await call('GET', '/me', t1)).status === 200);
  check('a session from a code is not fresh', (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND fresh_at IS NULL`)) === '1');
  await db.query(`UPDATE service_codes SET expires_at = now() - interval '1 minute'`);
  const dev = await call('POST', '/auth/dev', null, { email: `off${s}@x.com` });
  check('the development sign-in makes an ordinary account', dev.status === 200 && !dev.body.user.official);
  for (const [name, want] of [['capetown_', 409], ['Capet0wn', 409], ['CapeTownHelp', 409], ['supp0rt', 409], ['adm1n', 409], ['Official', 409], [`kap${s}`.slice(0, 20), 200]]) {
    const r = await call('POST', '/me/username', dev.body.token, { username: name });
    check(`username ${name} ${want === 409 ? 'is reserved' : 'is free'}`, r.status === want);
  }

  // --- first start in the app: code, then the passkey step, then the account works ---
  const code2 = codeIn(cli('code'));
  check('a new code signs the earlier session out once used', !!code2);
  const O = await page({ passkeys: true });
  await O.goto(`${URL}/#service`);
  await O.fill('input[name=servicecode]', code2); await O.click('button:has-text("Open the account")');
  await O.waitForSelector('.passkeyfirst');
  check('the first session is gone', (await call('GET', '/me', t1)).status === 401);
  check('the app stops at the passkey step', /Protect this account/.test(await O.textContent('.passkeyfirst')));
  check('no chat list before the passkey', !(await O.$('.sidebar')));
  await O.click('.passkeyfirst button:has-text("Add a passkey")');
  await O.waitForSelector('.passkeyfirst .codelist', { timeout: 15000 });
  await O.screenshot({ path: '/tmp/e2e/official-passkey.png' });
  await O.click('.passkeyfirst button:has-text("Continue")');
  await O.waitForSelector('.sidebar');
  check('with the passkey the account opens', (await sql(`SELECT count(*) FROM passkeys WHERE user_id='${id}'`)) === '1');
  const tO = await token(O);
  const locked = await Promise.all([call('POST', '/me/username', tO, { username: 'renamed' }), call('POST', '/me/public', tO, { public: false }), call('POST', '/me/privacy', tO, { calls: 'everyone', photo: 'everyone', groups: 'everyone' }), call('DELETE', '/me', tO, { confirm: 'DELETE' }), call('POST', '/conversations', tO, { id: crypto.randomUUID(), kind: 'group' })]);
  check('name, visibility, privacy, deletion and groups are closed to it', locked.every((r) => r.status === 403));
  const status = cli('status');
  const key = status.match(/Identity key:\s+(\S+)/)?.[1];
  check('status shows id and identity key to pin', status.includes(id) && !!key && key.length > 40);

  // --- a person writes to it from Help ---
  const U = await page({ pin: { id, keys: [key] } });
  await devUser(U, 'asker');
  await settingsPage(U, 'Help');
  await U.click('.help button:has-text("Contact support")');
  await U.waitForSelector('.profilecard .official.label');
  check('the profile carries the official mark', /Official CapeTown account/.test(await U.textContent('.profilecard')));
  await U.screenshot({ path: '/tmp/e2e/official-profile.png' });
  await U.click('.profilecard button:has-text("Message")');
  await U.waitForSelector('.chathead .title .official');
  await U.fill('.composer textarea', 'Hello support'); await U.keyboard.press('Enter');
  await O.waitForSelector('.sidebar >> text=Hello support', { timeout: 20000 });
  check('the message arrives without a request to accept', !(await O.textContent('.sidebar')).includes('Message request'));
  await U.screenshot({ path: '/tmp/e2e/official-chat.png' });

  // --- it administers the service: Browse gives it every account, private ones too; nobody else gets that view ---
  const askId = await sql(`SELECT id FROM users WHERE email='asker${s}@x.com'`);
  const kapId = dev.body.user.id; // signed in over the API only: no identity key, so it is in nobody's list
  const mine = await call('GET', `/users/browse?q=`, tO);
  const row = mine.body.find?.((u) => u.id === askId);
  check('the official account sees a private profile in Browse, marked private', mine.status === 200 && row?.private === true && row.unlisted === false && row.suspended === false);
  check('no email in that list, in any field', !JSON.stringify(mine.body).includes('@x.com') && mine.body.every((u) => !('email' in u)));
  check('accounts that never finished setting up are not in it', !mine.body.some((u) => u.id === kapId));
  const onlyPrivate = await call('GET', `/users/browse?show=private`, tO);
  check('it can list private profiles only', onlyPrivate.body.some((u) => u.id === askId) && onlyPrivate.body.every((u) => u.private === true));
  await db.query(`UPDATE users SET suspended_until = now() + interval '1 hour' WHERE id='${askId}'`);
  check('a suspended account is in its list, marked', (await call('GET', `/users/browse?q=`, tO)).body.find((u) => u.id === askId)?.suspended === true);
  await db.query(`UPDATE users SET suspended_until = NULL WHERE id='${askId}'`);
  const theirs = await Promise.all([call('GET', '/users/browse?q=', dev.body.token), call('GET', '/users/browse?show=private', dev.body.token), call('GET', '/users/browse?q=&official=true&everyone=1', dev.body.token)]);
  check('an ordinary account still gets public profiles only, without the marks', theirs.every((r) => r.status === 200 && !r.body.some((u) => u.id === askId || 'private' in u || 'suspended' in u)) && theirs[1].body.length === 0);
  // The wide list needs an approved device of that account, not only its session.
  const offDev = await sql(`SELECT id FROM devices WHERE user_id='${id}' AND cert IS NOT NULL AND revoked_at IS NULL`);
  await db.query(`CREATE TEMP TABLE kept_cert AS SELECT cert FROM devices WHERE id='${offDev}'`);
  await db.query(`UPDATE devices SET cert = NULL WHERE id='${offDev}'`);
  const pending = await call('GET', '/users/browse?q=', tO);
  await db.query(`UPDATE devices SET cert = (SELECT cert FROM kept_cert) WHERE id='${offDev}'`);
  check('a device of the official account that is not approved does not get the wide list', pending.status === 200 && !pending.body.some((u) => u.id === askId || 'private' in u));
  await menu(O, 'Browse People');
  await O.waitForSelector(`.browse li:has-text("asker${s}") .browsetag:text("Private")`);
  check('its Browse screen shows the private profile with a tag', /sees every account/.test(await O.textContent('.modal')));
  await O.screenshot({ path: '/tmp/e2e/official-browse.png' });
  await O.click('.modal button[aria-label=Close]'); await backToChats(O);
  await menu(U, 'Browse People');
  await U.waitForSelector('.modal :text("Only people who made their profile public")');
  check('an ordinary person sees no tags and no private filter', !(await U.$('.browsetag')) && !(await U.$('button[name=show-private]')));
  await U.click('.modal button[aria-label=Close]'); await backToChats(U);

  // Somebody else's key under the pinned id, or another account: no mark.
  const V = await page({ pin: { id, keys: ['AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='] } });
  await devUser(V, 'doubter');
  await settingsPage(V, 'Help');
  await V.click('.help button:has-text("Contact support")');
  await V.waitForSelector('.help :text("Support is not available right now")');
  check('Help opens no chat when the key is not the pinned one', !(await V.$('.profilecard')));
  const W = await page({ pin: { id: '', keys: [] } });
  await devUser(W, 'plain');
  await settingsPage(W, 'Help');
  check('no support button while no account is pinned', !(await W.$('.help button:has-text("Contact support")')));
  // Somebody already signed in opens #service: the code form comes up as one more account, theirs stays.
  await W.goto(`${URL}/#service`); await W.reload().catch(() => {}); // the app may already be switching to a free place
  await W.waitForSelector('input[name=servicecode]');
  await W.click('button:has-text("Back")');
  await W.click('button.havecode');
  await W.waitForSelector('input[name=linkcode]');
  check('the plain first screen leads to the form for a code from another device', /Code from another device/.test(await W.textContent('.card.login')));
  await W.click('button:has-text("Back")');
  await W.click('button:has-text("Back to")');
  await W.waitForSelector('.sidebar');
  check('a signed-in person gets the code form as another account and can go back', true);

  // --- not in groups: the server refuses a commit that adds its device to a group ---
  const tU = await token(U);
  const gid = crypto.randomUUID();
  await call('POST', '/conversations', tU, { id: gid, kind: 'group' });
  const offDevice = await sql(`SELECT id FROM devices WHERE user_id='${id}' AND cert IS NOT NULL AND revoked_at IS NULL`);
  const add = await call('POST', `/conversations/${gid}/commit`, tU, { epoch: 0, commit: 'AAAA', welcome: 'AAAA', addDevices: [offDevice] });
  check('it cannot be added to a group', add.status === 403 && (await sql(`SELECT count(*) FROM conversation_devices WHERE conversation_id='${gid}' AND user_id='${id}'`)) === '0');

  // --- a stranger's messages are capped ---
  const conv = await sql(`SELECT conversation_id FROM conversation_devices WHERE user_id='${id}' LIMIT 1`);
  let capped = 0;
  for (let i = 0; i < 320; i++) if ((await call('POST', `/conversations/${conv}/messages`, tU, { payload: 'AAAA', epoch: 0 })).status === 429) { capped = i; break; }
  check('messages from one person to it are capped per hour', capped > 100 && capped <= 300);

  // --- one more device with a code made on a device that is already in ---
  const linkIn = (code) => call('POST', '/auth/link-code', null, { code });
  check('an ordinary account gets no such code', (await call('POST', '/me/link-code', tU)).status === 403);
  await db.query(`UPDATE sessions SET passkey_at=NULL WHERE user_id='${id}'`);
  const noPk = await call('POST', '/me/link-code', tO);
  check('the code needs the passkey used just before', noPk.status === 403 && noPk.body.code === 'confirm_required');
  await settingsPage(O, 'Devices');
  const shown = async (not) => { await O.waitForFunction((n) => { const t = document.querySelector('.linkcodebox .linkcode')?.textContent; return t && t !== n; }, not ?? ''); return O.textContent('.linkcodebox .linkcode'); };
  await O.click('.linkcodebox button:has-text("Get a code")');
  const lc1 = await shown();
  check('the device shows a short code after its passkey', /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(lc1));
  await O.screenshot({ path: '/tmp/e2e/official-linkcode.png' });
  await O.click('.linkcodebox button:has-text("New code")');
  const lc2 = await shown(lc1);
  const old1 = await linkIn(lc1);
  check('a new code cancels the one before', old1.status === 401);
  await db.query(`UPDATE auth_challenges SET expires_at = now() - interval '1 second' WHERE kind='link'`);
  const late = await linkIn(lc2);
  check('an expired code is refused with the same answer', late.status === 401 && late.body.error === old1.body.error);
  await O.click('.linkcodebox button:has-text("New code")');
  const lc3 = await shown(lc2);

  const L = await page({ passkeys: true });
  await L.goto(`${URL}/#service`);
  await L.click('button:has-text("Use a code from another device instead")');
  await L.fill('input[name=linkcode]', lc3.toLowerCase()); await L.click('.card.login button:has-text("Continue")');
  await L.waitForSelector('.card .linkcode');
  const tL = await token(L);
  const used = await linkIn(lc3);
  check('the code works once', used.status === 401 && used.body.error === old1.body.error);
  check('the new session is not fresh', (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND linked_at IS NOT NULL AND fresh_at IS NULL AND passkey_at IS NULL`)) === '1');
  const shut = await Promise.all([
    call('GET', '/devices', tL), call('GET', '/conversations', tL), call('GET', '/passkeys', tL), call('POST', '/passkeys/register/options', tL),
    call('POST', '/identity/reset', tL, { name: 'x', signatureKey: 'AAAA', identityKey: 'AAAA', cert: 'AAAA' }), call('GET', '/identity/reset', tL),
    call('DELETE', '/me', tL, { confirm: 'DELETE' }), call('POST', '/me/link-code', tL), call('GET', '/users/lookup?q=capetown', tL),
  ]);
  check('before approval it can do nothing else: no device list, no reset, no deletion', shut.every((r) => r.status === 403 && r.body.code === 'approval_required'));
  check('before approval it can look at itself', (await call('GET', '/me', tL)).status === 200);
  check('no identity reset was started', (await sql(`SELECT count(*) FROM identity_resets WHERE user_id='${id}'`)) === '0');
  await O.waitForSelector('.modal.approve .viacode');
  check('the approving device says that a code was used', /A sign-in code was used just now/.test(await O.textContent('.modal.approve')));
  await O.screenshot({ path: '/tmp/e2e/official-approve.png' });
  await O.fill('.modal.approve input[placeholder^="Code shown"]', (await L.textContent('.card .linkcode')).trim());
  await O.click('.modal.approve button:has-text("Approve")');
  await L.waitForSelector('.passkeyoffer', { timeout: 30000 });
  check('once approved it may add one passkey', (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND linked_at IS NOT NULL AND passkey_grant_until > now()`)) === '1');
  await L.screenshot({ path: '/tmp/e2e/official-offer.png' });
  await L.click('.passkeyoffer button:has-text("Add a passkey")');
  await L.waitForSelector('.passkeyoffer :text("Passkey added")', { timeout: 15000 });
  await L.click('.passkeyoffer button:has-text("Continue")');
  await L.waitForSelector('.sidebar');
  check('the passkey is saved and the permission is spent', (await sql(`SELECT count(*) FROM passkeys WHERE user_id='${id}'`)) === '2' && (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND passkey_grant_until IS NOT NULL`)) === '0');
  check('that passkey did not make the session fresh', (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND linked_at IS NOT NULL AND fresh_at IS NULL`)) === '1');
  const second = await call('POST', '/passkeys/register/options', tL);
  check('a second passkey on that permission is refused', second.status === 403 && second.body.code === 'confirm_required');
  check('the new device got the chat list', await L.waitForSelector(`.sidebar >> text=asker${s}`, { timeout: 60000 }).then(() => true, () => false));

  // A client that skips the passkey step: the server refuses to approve a device that came in with a code.
  await O.click('.linkcodebox .row button');
  const lc4 = await shown(lc3);
  const M = await page({ passkeys: true });
  await M.goto(`${URL}/#service`);
  await M.click('button:has-text("Use a code from another device instead")');
  await M.fill('input[name=linkcode]', lc4); await M.click('.card.login button:has-text("Continue")');
  await M.waitForSelector('.card .linkcode');
  const mCode = (await M.textContent('.card .linkcode')).trim();
  await O.waitForSelector('.modal.approve .viacode');
  await db.query(`UPDATE sessions SET passkey_at=NULL WHERE user_id='${id}'`);
  const skipped = await O.evaluate(async (c) => { const e = window.capetown; const d = e.pendingDevices[0]; const r = await fetch(`${location.protocol}//${location.hostname}:8080/devices/${d.id}/approve`, { method: 'POST', headers: { authorization: `Bearer ${e.session.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ cert: btoa('x'.repeat(64)), linkCode: c }) }); return { status: r.status, code: (await r.json()).code }; }, mCode);
  check('approval without the approver\'s passkey is refused by the server', skipped.status === 403 && skipped.code === 'confirm_required' && (await sql(`SELECT count(*) FROM devices WHERE user_id='${id}' AND cert IS NULL AND revoked_at IS NULL`)) === '1' && (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND passkey_grant_until IS NOT NULL`)) === '0');
  await O.click('.modal.approve button:has-text("Deny")');
  await O.waitForSelector('.modal.approve', { state: 'detached' });

  // A code that is used but never followed by an approval: every device is told, and the session ends by itself.
  await O.click('.linkcodebox .row button');
  const lc5 = await shown(lc4);
  const idle = await linkIn(lc5);
  await O.waitForSelector('.linkused');
  check('every approved device is told at once that a code was used', /A sign-in code was used just now/.test(await O.textContent('.linkused')) && await L.waitForSelector('.linkused').then(() => true, () => false));
  await O.click('.linkused button:has-text("OK")');
  check('the idle session works for now', idle.status === 200 && (await call('GET', '/me', idle.body.token)).status === 200);
  await db.query(`UPDATE sessions SET linked_at = now() - interval '16 minutes' WHERE user_id='${id}' AND device_id IS NULL AND linked_at IS NOT NULL`);
  check('not approved within 15 minutes: the session is gone', (await call('GET', '/me', idle.body.token)).status === 401 && (await sql(`SELECT count(*) FROM sessions WHERE user_id='${id}' AND linked_at IS NOT NULL AND device_id IS NULL`)) === '0');

  // --- lost device: a new code removes the passkey and sessions; the reset has to wait ---
  const code3 = codeIn(cli('code'));
  const P = await page({ passkeys: true });
  await P.goto(`${URL}/#service`);
  await P.fill('input[name=servicecode]', code3); await P.click('button:has-text("Open the account")');
  await P.waitForSelector('button:has-text("I lost my other devices")');
  check('the code removed the passkey and the old session', (await sql(`SELECT count(*) FROM passkeys WHERE user_id='${id}'`)) === '0' && (await call('GET', '/me', tO)).status === 401);
  const tP = await token(P);
  const reset = await call('POST', '/identity/reset', tP, { name: 'x', signatureKey: 'AAAA', identityKey: 'AAAA', cert: 'AAAA' });
  check('a forged reset is refused', reset.status === 400);
  await P.click('button:has-text("I lost my other devices")'); await P.click('button:has-text("Start a new identity")');
  await P.waitForFunction(() => window.capetown.resetPending?.pending === true, null, { timeout: 15000 });
  check('the identity reset waits while an approved device exists', (await sql(`SELECT count(*) FROM identity_resets WHERE user_id='${id}'`)) === '1' && (await sql(`SELECT identity_epoch FROM users WHERE id='${id}'`)) === '0');

  await db.query('DELETE FROM users WHERE official');
  console.log('errors:', errors);
  console.log(ok ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
}
await db.end();
await b.close();
