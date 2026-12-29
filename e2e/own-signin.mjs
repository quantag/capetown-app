// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// An account made here with a name and a passkey: from a public profile straight into the chat, the recovery key,
// what a new account may not do yet, and the rules that keep a found key or an open phone from taking the account.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:5173', API = 'http://localhost:8080', SHOTS = process.env.SHOTS;
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const sql = async (q, a = []) => (await db.query(q, a)).rows;
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) { ok = false; console.log('FAIL', name); } };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
async function open(path = '/app', { size = { width: 390, height: 844 }, key = true, ua, scale = 1 } = {}) {
  const ctx = await b.newContext({ viewport: size, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'], ...(ua ? { userAgent: ua } : {}) });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  p.cdp = await ctx.newCDPSession(p);
  if (key) { await p.cdp.send('WebAuthn.enable'); await addAuth(p); }
  await p.goto(URL_ + path);
  return p;
}
const addAuth = async (p, present = true) => (p.auth = (await p.cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: present } })).authenticatorId);
const reset = () => fetch(`${API}/dev/reset-limits`, { method: 'POST' });
const signIn = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome'); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
/** A request with the session of this page: the status and the answer. */
const req = async (p, method, path, body) => { const token = typeof p === 'string' ? p : p ? await p.evaluate(() => capetown.session.token) : null; const r = await fetch(API + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const s = Date.now(), nick = `Olga${s % 1e7}`, mail = (x) => `own${x}${s}@x.com`;
const makeOwn = async (p, name) => { await p.fill('input[name=ownname]', name); await p.click('.ownnew button'); };

try {
  await reset();
  const A = await open('/app', { size: { width: 1000, height: 760 } });
  await signIn(A, mail('a'));
  await A.evaluate(async (n) => { await capetown.setUsername(n); await capetown.setPublic(true); }, nick);

  // Another app's window: the way out comes first, to the same address and nothing more.
  const I = await open(`/profiles/${nick}?utm=x#frag`, { ua: `${IPHONE} Mobile/15E148 Instagram 390.0` });
  await I.click('button[name=ppmessage]');
  await I.waitForSelector('[data-leaveapp]');
  const href = await I.getAttribute('.leaveapp a.button', 'href');
  check('in the window of another app the way into Safari opens the same profile', href === `instagram://extbrowser/?url=${encodeURIComponent(`${URL_}/profiles/${nick}?message=1`)}`);
  if (SHOTS) await I.screenshot({ path: `${SHOTS}/own-leave-app.png` });
  await I.click('.leaveapp button:has-text("Copy link")');
  check('or by a copied link', (await I.evaluate(() => navigator.clipboard.readText())) === `${URL_}/profiles/${nick}?message=1`);
  await I.click('.leaveapp button:has-text("Try here anyway")');
  await I.waitForSelector('input[name=ownname]');
  check('or stay here', true);
  const N = await open('/app', { ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36' });
  await N.waitForSelector('[data-leaveapp], input[name=ownname], .landing');
  check('Android: an address the phone itself opens, with nothing after #', await N.evaluate(async () => { const m = await import('/src/lib/leaveApp.ts'); return m.insideOtherApp() && m.wayOut('https://gatecape.app/profiles/x?message=1'); }) === 'intent://gatecape.app/profiles/x?message=1#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end');
  await I.context().close(); await N.context().close();

  // From the profile: Message, a name, the passkey, the chat.
  const V = await open(`/profiles/${nick}?message=1`, { scale: SHOTS ? 2 : 1 });
  await V.waitForSelector('input[name=ownname]');
  check('the sign-in opens at once, and the mark is out of the address', !V.url().includes('message='));
  check('and says to whom', (await V.textContent('h1')).includes(`@${nick}`));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/own-name.png` });
  check('the ways to sign in: passkey first, then the outside services', await V.evaluate(() => { const y = (q) => document.querySelector(q)?.getBoundingClientRect(); const p = y('.passkeybtn'), m = y('.outsidebtn'), n = y('.ownnew'); return n.bottom < p.top && (!m || p.bottom <= m.top) && document.documentElement.scrollWidth <= innerWidth; }));
  await makeOwn(V, 'GateCape Support');
  await V.waitForSelector('.error');
  check('a name that passes for the service is refused', /another name/.test(await V.textContent('.error')));
  await makeOwn(V, 'Vera Lind');
  await V.waitForSelector('.composer textarea');
  check('straight into the chat, with no step between', !(await V.$('.welcome')));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/own-chat.png` });
  const vid = await V.evaluate(() => capetown.me.id), aid = await A.evaluate(() => capetown.me.id);
  const row = (await sql('SELECT email, name, is_public FROM users WHERE id=$1', [vid]).catch(() => sql('SELECT email, name FROM users WHERE id=$1', [vid])))[0];
  check('no email, the name as typed, a private account', row.email === '' && row.name === 'Vera Lind' && row.is_public !== true);
  await V.fill('.composer textarea', 'Hello from the profile'); await V.keyboard.press('Enter');
  await A.click('.sidebar :text("Vera Lind")');
  await A.waitForSelector('.chathead [data-newaccount]');
  check('the chat says that the account is new', true);
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/own-request.png` });

  // The recovery key: only its hash leaves the device, and only after its end was typed.
  await V.goto(`${URL_}/app`); await V.waitForSelector('.recoverykeyline');
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/own-key-line.png` });
  await V.click('button[name=makekey]');
  const key = (await V.textContent('[data-recoverykey]')).trim();
  check('26 signs, no look-alikes', /^([A-HJKMNP-Z2-9]{5}-){5}[A-HJKMNP-Z2-9]$/.test(key));
  if (SHOTS) await V.screenshot({ path: `${SHOTS}/own-key.png` });
  await V.click('button:has-text("I saved it")');
  check('nothing is saved before its end is typed', (await sql('SELECT 1 FROM recovery_keys WHERE user_id=$1', [vid])).length === 0 && await V.isDisabled('.codes button:has-text("Done")'));
  const sentBodies = []; V.on('request', (r) => { if (r.method() !== 'GET') sentBodies.push(r.postData() ?? ''); });
  await V.fill('input[name=keyend]', key.replace(/-/g, '').slice(-4).toLowerCase()); await V.click('.codes button:has-text("Done")');
  await V.waitForSelector('.modal.codes', { state: 'detached' });
  check('and the reminder is gone', !(await V.$('.recoverykeyline')));
  check('the server gets the hash, never the key', (await sql('SELECT 1 FROM recovery_keys WHERE user_id=$1', [vid])).length === 1 && sentBodies.some((x) => x.includes('"hash"')) && !sentBodies.some((x) => x.replace(/-/g, '').includes(key.replace(/-/g, ''))));

  // What a new account may not do yet.
  check('no lookup by email', (await req(V, 'GET', `/users/lookup?email=${encodeURIComponent(mail('a'))}`)).body?.code === 'new_account');
  check('no public profile yet', (await req(V, 'POST', '/me/public', { public: true })).status === 403);
  const people = [];
  for (let i = 0; i < 6; i++) { const r = await req(null, 'POST', '/auth/dev', { email: mail(`p${i}`) }); people.push((await sql(`INSERT INTO devices (user_id, signature_key, cert) VALUES ($1, '\\x00', '\\x00') RETURNING id`, [r.body.user.id]))[0].id); }
  await reset();
  const claim = (ids) => req(V, 'POST', '/key-packages/claim', { deviceIds: ids, suite: 'c' });
  const c = []; for (const ids of [people.slice(0, 4), people.slice(4, 5), people.slice(5), people.slice(0, 1)]) c.push((await claim(ids)).status);
  check(`five people a day: the sixth is refused, a known one is not counted twice (${c})`, c.join() === '200,200,429,200');
  const chat = await V.evaluate(() => [...capetown.conversations.values()].find((c) => c.kind === 'direct' && !c.saved).id);
  const viaGroup = await req(V, 'POST', `/conversations/${chat}/commit`, { epoch: 1, commit: 'AAAA', welcome: 'AAAA', addDevices: [people[5]] });
  check(`nor a sixth through a group (${viaGroup.status})`, viaGroup.status === 429 && viaGroup.body.code === 'new_account');

  const up = []; for (const size of [95e6, 95e6, 20e6, 5e6]) up.push((await req(V, 'POST', '/attachments', { size })).status);
  check(`the day's uploads end at 200 MB (${up})`, up.join() === '200,200,429,200');
  // All own accounts together: when their room is used, whoever holds little may still send, and links never used free their place.
  const wl = (await sql(`SELECT id FROM users WHERE id<>$1 LIMIT 1`, [vid]))[0].id;
  await sql(`UPDATE attachments SET created_at=now()-interval '2 hours' WHERE owner=$1 AND stores='{}'`, [vid]); await reset();
  check('links never used free their place', (await req(V, 'POST', '/attachments', { size: 30e6 })).status === 200);
  const [bulk] = await sql(`INSERT INTO attachments (id, owner, size, stores) VALUES (gen_random_uuid(), $1, 499e6::bigint, '{x}') RETURNING id`, [vid]); void wl;
  const over = await req(V, 'POST', '/attachments', { size: 30e6 });
  check(`an account holds 500 MB at most (${over.status})`, over.status === 429 && over.body.code !== 'new_account');
  await sql('DELETE FROM attachments WHERE id=$1', [bulk.id]);
  check('and its kept files at 100 MB', (await req(V, 'POST', '/attachments', { size: 105e6, keep: true })).status >= 400);

  // Passkeys: the last one stays; two requests at once do not take both ways.
  const del = (p, id) => req(p, 'DELETE', `/passkeys/${encodeURIComponent(id)}`);
  const pk1 = (await req(V, 'GET', '/passkeys')).body;
  check('own, with one way in', pk1.own === true && pk1.only === true && pk1.passkeys.length === 1);
  check('the last passkey stays', (await del(V, pk1.passkeys[0].id)).status >= 400 && (await sql('SELECT 1 FROM passkeys WHERE user_id=$1', [vid])).length === 1);
  const way = await req(V, 'POST', '/me/sign-ins/dev', { email: mail('way') });
  check('an outside way can be added', way.status < 300);
  check('and it speaks for the account', (await req(V, 'GET', `/users/lookup?email=${encodeURIComponent(mail('a'))}`)).body?.code !== 'new_account');
  const wayId = way.body.signIns.find((w) => w.kind === 'dev').id;
  await sql(`UPDATE passkeys SET created_at=now()-interval '9 days' WHERE user_id=$1`, [vid]);
  check('a way added a minute ago does not take the place of the old passkey', (await del(V, pk1.passkeys[0].id)).status >= 400);
  await sql(`UPDATE sign_ins SET added_at=now()-interval '9 days' WHERE user_id=$1`, [vid]);
  const at = await Promise.all([del(V, pk1.passkeys[0].id), req(V, 'DELETE', `/me/sign-ins/${wayId}`)]);
  const leftP = (await sql('SELECT 1 FROM passkeys WHERE user_id=$1', [vid])).length, leftW = (await sql(`SELECT 1 FROM sign_ins WHERE user_id=$1 AND kind='dev'`, [vid])).length;
  check(`both last ways removed at the same moment: one stays (${at.map((r) => r.status)})`, leftP + leftW === 1);

  // The same outside way on a second new account does not lift that one too.
  const W = await open('/app');
  await W.waitForSelector('input[name=ownname], button:has-text("Sign in"), .landing');
  await reset(); await makeOwn(W, 'Wanda'); await W.waitForSelector('.welcome');
  await W.click('.welcome button:has-text("Continue")'); await W.waitForSelector('.sidebar');
  const wid = await W.evaluate(() => capetown.me.id);
  await sql(`DELETE FROM sign_ins WHERE user_id=$1 AND kind='dev'`, [vid]);
  await req(W, 'POST', '/me/sign-ins/dev', { email: mail('way') });
  check('one outside way lifts one account', (await req(W, 'GET', `/users/lookup?email=${encodeURIComponent(mail('a'))}`)).body?.code === 'new_account');
  await sql(`DELETE FROM sign_ins WHERE user_id=$1 AND kind='dev'`, [wid]);
  await W.evaluate(async () => { const m = await import('/src/lib/ownSign.ts'); globalThis.k = m.newRecoveryKey(); await m.saveRecoveryKey(globalThis.k); });
  // Somebody with a private account gets a request, which says so too.
  const P = await open('/app', { key: false });
  await signIn(P, mail('shy')); await P.evaluate((n) => capetown.setUsername(n), `Shy${s % 1e7}`);
  await W.evaluate(async (n) => { const u = await capetown.lookupUser(`@${n}`); const c = await capetown.createConversation('direct', [u.id]); await capetown.sendText(c, 'Hi, it is Wanda'); }, `Shy${s % 1e7}`);
  await P.click('.sidebar :text("Message request, new account")');
  await P.waitForSelector('.request [data-newaccount]');
  check('a message request says that the account is new', true);
  if (SHOTS) await P.screenshot({ path: `${SHOTS}/own-request-phone.png` });
  await P.context().close();
  const wkey = await W.evaluate(() => globalThis.k);

  // Signing in again with the passkey, on a clean browser that has it.
  const { credentials } = await W.cdp.send('WebAuthn.getCredentials', { authenticatorId: W.auth });
  const W2 = await open('/app');
  await W2.cdp.send('WebAuthn.addCredential', { authenticatorId: W2.auth, credential: credentials[0] });
  await reset(); await W2.click('.passkeybtn');
  await W2.waitForSelector('text=Link to my other device');
  check('the passkey alone signs in on another device, which then waits for approval', true);
  await W2.context().close();

  // A challenge made for one domain, a passkey of another.
  await sql(`UPDATE passkeys SET rp_id='capetown-app.site' WHERE user_id=$1`, [wid]);
  const W3 = await open('/app');
  await W3.cdp.send('WebAuthn.addCredential', { authenticatorId: W3.auth, credential: credentials[0] });
  await reset(); await W3.click('.passkeybtn');
  await W3.waitForSelector('.error');
  check('a passkey of the other domain does not answer this one', !(await W3.evaluate(() => capetown.session)));
  await sql(`UPDATE passkeys SET rp_id='localhost' WHERE user_id=$1`, [wid]);
  await W3.context().close();

  // The key on a new device. A cancelled prompt keeps it; two at once use it once.
  const R = await open('/app');
  await R.cdp.send('WebAuthn.setUserVerified', { authenticatorId: R.auth, isUserVerified: false });
  await reset(); await R.click('button[name=haskey]');
  if (SHOTS) await R.screenshot({ path: `${SHOTS}/own-recover.png` });
  await R.fill('input[name=recoverykey]', wkey.toLowerCase().replace(/-/g, ' '));
  await R.click('.devlogin button:has-text("Continue")');
  await R.waitForSelector('.error');
  check('a prompt that was not confirmed keeps the key', (await sql('SELECT 1 FROM recovery_keys WHERE user_id=$1', [wid])).length === 1 && (await sql('SELECT 1 FROM passkeys WHERE user_id=$1', [wid])).length === 1);
  await R.cdp.send('WebAuthn.setUserVerified', { authenticatorId: R.auth, isUserVerified: true });
  const twice = await R.evaluate(async ([api, key]) => {
    const { startRegistration } = await import('/src/lib/passkeys.ts').then(() => import('/node_modules/.vite/deps/@simplewebauthn_browser.js')).catch(() => ({}));
    if (!startRegistration) return 'no library';
    const post = async (p, body) => { const r = await fetch(api + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
    const make = async () => ({ response: await startRegistration({ optionsJSON: (await post('/auth/recovery-key/options', { key })).body }), passkey: 'found' });
    const a = await make(), b = await make();
    return Promise.all([post('/auth/recovery-key/verify', a), post('/auth/recovery-key/verify', b)]);
  }, [API, wkey]);
  check(`two uses of one key at once: one gets in (${Array.isArray(twice) ? twice.map((r) => r.status) : twice})`, Array.isArray(twice) && twice.map((r) => r.status).sort().join() === '200,401');
  const token = twice.find((r) => r.status === 200).body.token;
  check('the key is used up', (await req(null, 'POST', '/auth/recovery-key/options', { key: wkey })).status === 401);
  check('the devices are told, and that it came with the recovery key', await W.waitForSelector('.signinnotice:has-text("added with your recovery key")', { timeout: 10000 }).then(() => true, () => false));
  if (SHOTS) await W.screenshot({ path: `${SHOTS}/own-notice.png` });
  // Whoever found the key: no chats, no change of what opens the account, and no immediate reset.
  const own1 = credentials[0].credentialId && (await sql('SELECT id FROM passkeys WHERE user_id=$1 AND by_key_at IS NULL', [wid]))[0].id;
  check('whoever came in with the key cannot remove the owner\'s passkey', [401, 403].includes((await del(token, own1)).status));
  check('nor make a new key', [401, 403].includes((await req(token, 'POST', '/me/recovery-key', { hash: Buffer.alloc(32).toString('base64') })).status));
  check('nor see the chats or change the name', [401, 403].includes((await req(token, 'GET', '/conversations')).status) && [401, 403].includes((await req(token, 'POST', '/me/name', { name: 'Thief' })).status));
  const by = (await sql('SELECT id FROM passkeys WHERE user_id=$1 AND by_key_at IS NOT NULL', [wid]))[0].id;
  await sql('UPDATE sessions SET fresh_at=NULL WHERE user_id=$1', [wid]);
  // In the app: the notice leads to the list, the passkey goes, and a new key is asked for.
  await W.click('.signinnotice button:has-text("Passkeys")');
  const asked = []; const onReq = (r) => { if (r.url().includes('/auth/confirm')) asked.push(r.url()); }; W.on('request', onReq);
  await W.click('.passkey:has-text("found") button:has-text("Remove")');
  await W.waitForSelector('.passkey:has-text("found")', { state: 'detached' }); W.off('request', onReq);
  check('the owner removes that passkey from the notice, with no confirmation', !asked.length && (await sql('SELECT 1 FROM passkeys WHERE id=$1', [by])).length === 0);
  check('and is asked to make a new recovery key', await W.evaluate(() => capetown.needsRecoveryKey));
  check('and its session is over', (await req(token, 'GET', '/me')).status === 401);

  // The virtual passkey was copied to other browsers and counts its uses there; a real one that is copied always says 0.
  await sql('UPDATE passkeys SET counter=0 WHERE user_id=$1', [wid]);
  // The same in the app, to the end: with an approved device the reset waits.
  await W.evaluate(async () => { const m = await import('/src/lib/ownSign.ts'); globalThis.k = m.newRecoveryKey(); await m.saveRecoveryKey(globalThis.k); });
  await R.fill('input[name=recoverykey]', await W.evaluate(() => globalThis.k));
  await reset(); await R.click('.devlogin button:has-text("Continue")');
  await R.waitForSelector('text=Link to my other device');
  check('with the key the app gets to the approval by another device', true);
  const rt = await R.evaluate(() => capetown.session.token);
  check('the passkey made with it is not enough for an immediate reset', (await sql(`SELECT 1 FROM sessions WHERE user_id=$1 AND passkey_id IN (SELECT id FROM passkeys WHERE by_key_at IS NOT NULL)`, [wid])).length >= 1);
  await R.click('button:has-text("I lost my other devices")');
  await R.click('button:has-text("Start a new identity")');
  for (let i = 0; i < 40 && !(await sql('SELECT 1 FROM identity_resets WHERE user_id=$1', [wid])).length; i++) await R.waitForTimeout(250);
  check('a new identity waits for its day', (await sql('SELECT 1 FROM identity_resets WHERE user_id=$1', [wid])).length === 1);
  check('the identity is not replaced on the spot', (await sql('SELECT 1 FROM devices WHERE user_id=$1 AND cert IS NOT NULL AND revoked_at IS NULL', [wid])).length === 1 && !!rt);
  if (SHOTS) await R.screenshot({ path: `${SHOTS}/own-reset.png` });

  // The name is changed here.
  await W.evaluate(() => capetown.setName('Wanda Star'));
  check('the name can be changed', (await sql('SELECT name FROM users WHERE id=$1', [wid]))[0].name === 'Wanda Star');
  const g = await req(A, 'POST', '/me/name', { name: 'X' });
  check('not that of an account made elsewhere', g.status === 400);

  // The room of all own accounts used up by one of them: another new person still sends a photo, but no large file.
  await reset();
  const [flood] = await sql(`INSERT INTO attachments (id, owner, size, stores) VALUES (gen_random_uuid(), $1, 5368709120, '{x}') RETURNING id`, [vid]);
  await sql(`DELETE FROM sign_ins WHERE user_id=$1 AND kind='dev'`, [vid]);
  const photo = (await req(W, 'POST', '/attachments', { size: 50e3 })).status, large = await req(W, 'POST', '/attachments', { size: 40e6 });
  await sql('DELETE FROM attachments WHERE id=$1', [flood.id]);
  check(`room used up: a photo still goes, a large file does not (${photo}, ${large.status})`, photo === 200 && large.status === 429 && !/new account/.test(large.body.error));
  // Begun and not finished: counted per address, before anybody else feels it.
  const begun = []; for (let i = 0; i < 22; i++) begun.push((await req(null, 'POST', '/auth/new/options', { name: 'Begun' })).status);
  check('accounts begun and not finished end at 20 in five minutes', begun.filter((x) => x === 200).length === 20 && begun[21] === 429);

  // Many accounts from one address.
  let made = 0, stopped = 0;
  await reset();
  for (let i = 0; i < 12; i++) {
    // Chromium's virtual authenticator holds three passkeys.
    if (i % 3 === 0) { await R.cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: R.auth }); await addAuth(R); }
    const r = await R.evaluate(async ([api, n]) => {
      const { startRegistration } = await import('/node_modules/.vite/deps/@simplewebauthn_browser.js');
      const post = async (p, body) => { const r = await fetch(api + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
      return (await post('/auth/new/verify', { response: await startRegistration({ optionsJSON: (await post('/auth/new/options', { name: `Bot ${n}` })).body }), passkey: 'x' })).status;
    }, [API, i]);
    if (r === 200) made++; else if (r === 429) stopped++;
  }
  check(`accounts from one address end at the hour's number (${made} made, ${stopped} refused)`, made === 10 && stopped === 2);
  await reset();
  check('nothing was made of the refused ones', (await sql(`SELECT count(*)::int AS n FROM users WHERE name LIKE 'Bot %' AND created_at > now() - interval '5 minutes'`))[0].n === made);
  await sql(`DELETE FROM users WHERE name LIKE 'Bot %'`).catch(() => {});
} catch (e) { ok = false; console.log('FAIL', e); for (const c of b.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `/tmp/e2e/own-fail-${b.contexts().indexOf(c)}-${i}.png` }).catch(() => {}); }
console.log('page errors:', errors);
if (errors.length) ok = false;
await b.close(); await db.end();
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
