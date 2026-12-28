// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Ways to sign in: an account lists them in Settings, takes a second one that then opens the same account, and
// gives one up. A way leads to one account only, the last one cannot be removed, and only an approved device may
// change the list. The checks without a browser are in apps/server/test/signins.test.ts. With SHOTS set, a picture
// of the screen is kept there.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const pg = createRequire(new globalThis.URL('../apps/server/package.json', import.meta.url))('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://capetown:capetown@localhost:5432/capetown', max: 1 });
const URL_ = 'http://localhost:5173', API = 'http://localhost:8080';
const errors = [];
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const s = Date.now();
const mail = (n) => `si-${n}-${s}@x.com`;

const r = spawnSync('node', ['--import', 'tsx', 'test/signins.test.ts'], { cwd: new URL('../apps/server/', import.meta.url), encoding: 'utf8', timeout: 120000 });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) { process.stdout.write(`FAIL sign-in checks without a browser (exit ${r.status})\n${(r.stderr ?? '').slice(-2000)}\n`); failed = true; }

const b = await chromium.launch();
/** The session each page used last, read from its own requests. */
const tokens = new Map();
async function user(email) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  p.on('request', (q) => { const a = q.headers().authorization; if (a?.startsWith('Bearer ')) tokens.set(p, a.slice(7)); });
  await p.goto(URL_);
  await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
const call = async (method, path, body, token) => {
  const res = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const dev = (email) => call('POST', '/auth/dev', { email });
const rows = (p) => p.$$eval('.signins .passkey', (els) => els.map((e) => e.textContent));

try {
  const A = await user(mail('a1'));
  const tA = tokens.get(A);
  const me = (await call('GET', '/me', null, tA)).body;
  const idA = me.id ?? me.user?.id;

  // A second device of the same account, approved by the first: it has to hear of every change.
  const A2 = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  A2.on('pageerror', (e) => errors.push(e.message)); A2.setDefaultTimeout(12000);
  await A2.goto(URL_);
  await A2.fill('input[type=email]', mail('a1')); await A2.click('.devlogin button:has-text("Sign in")'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar, .welcome', { timeout: 30000 }); if (await A2.$('.welcome')) await A2.click('.welcome button:has-text("Continue")');
  await A2.waitForSelector('.sidebar');
  await A2.waitForTimeout(1500);
  check('a device that looks for the first time announces nothing', !(await A2.$('.signinnotice')));

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("Settings")');
  await A.click('.settings >> text=Privacy and Security'); await A.click('.settings >> text=Sign-in Methods');
  await A.waitForSelector('.signins .passkey');
  let list = await rows(A);
  check('the screen shows the one way the account was made with', list.length === 1 && list[0].includes(mail('a1')));
  check('the only way has no Remove button', !(await A.$('.signins button[name=removeway]')) && /only way into the account/.test(await A.textContent('.signins')));

  await A.fill('.signins input[name=wayemail]', mail('a2')); await A.click('.signins button[name=addway]');
  await A.waitForFunction(() => document.querySelectorAll('.signins .passkey').length === 2);
  list = await rows(A);
  check('a second way is added and listed', list[1].includes(mail('a2')) && (await A.$$('.signins button[name=removeway]')).length === 2);

  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/sign-in-methods.png` });
  await A2.waitForSelector('.signinnotice', { timeout: 15000 });
  check('the other device of the account shows that a way was added', (await A2.textContent('.signinnotice')).includes(mail('a2')) && /was added/.test(await A2.textContent('.signinnotice')));
  await A2.reload(); await A2.waitForSelector('.sidebar');
  check('the notice stays after a restart, until it is dismissed', !!(await A2.waitForSelector('.signinnotice', { timeout: 15000 }).catch(() => null)));
  await A2.click('button[name=dismisssignin]');
  await A2.waitForSelector('.signinnotice', { state: 'detached' });
  check('the device that added it shows no notice to itself', !(await A.$('.signinnotice')));

  const second = await dev(mail('a2'));
  check('the second way opens the same account', second.status === 200 && second.body.user.id === idA);
  check('and the profile stays as the first way made it', second.body.user.email === mail('a1'));
  const loose = second.body.token;
  check('a sign-in with no approved device cannot add a way', (await call('POST', '/me/sign-ins/dev', { email: mail('x') }, loose)).status === 403);
  const waysA = (await call('GET', '/me/sign-ins', null, tA)).body.signIns;
  check('nor remove one', (await call('DELETE', `/me/sign-ins/${waysA[0].id}`, null, loose)).status === 403 && (await call('GET', '/me/sign-ins', null, tA)).body.signIns.length === 2);
  check('the list gives no id of the outside service', waysA.every((w) => !('subject' in w)) && waysA[0].first === true && waysA[1].first === false);
  check('nobody reads the list without signing in', (await call('GET', '/me/sign-ins')).status === 401);

  const B = await user(mail('b1'));
  const tB = tokens.get(B);
  let res = await call('POST', '/me/sign-ins/dev', { email: mail('a1') }, tB);
  check('a way that opens another account is refused', res.status === 409 && res.body.code === 'way_taken');
  res = await call('POST', '/me/sign-ins/dev', { email: mail('a2') }, tB);
  check('also the one that was added there later', res.status === 409 && res.body.code === 'way_taken');
  const waysB = (await call('GET', '/me/sign-ins', null, tB)).body.signIns;
  res = await call('DELETE', `/me/sign-ins/${waysB[0].id}`, null, tB);
  check('the last way cannot be removed', res.status === 409 && res.body.code === 'last_way');
  check('one account cannot remove the way of another', (await call('DELETE', `/me/sign-ins/${waysA[0].id}`, null, tB)).status === 404);
  check('adding the way one has already changes nothing', (await call('POST', '/me/sign-ins/dev', { email: mail('b1') }, tB)).body.signIns.length === 1);
  for (const n of ['b2', 'b3', 'b4', 'b5']) await call('POST', '/me/sign-ins/dev', { email: mail(n) }, tB);
  res = await call('POST', '/me/sign-ins/dev', { email: mail('b6') }, tB);
  check('an account takes five ways and no sixth', res.status === 409 && res.body.code === 'too_many' && (await call('GET', '/me/sign-ins', null, tB)).body.signIns.length === 5);

  // The newest way of B can go at once; an older one has to wait while a new one is in its first week.
  const listB = (await call('GET', '/me/sign-ins', null, tB)).body.signIns;
  await db.query(`UPDATE sign_ins SET added_at = added_at - interval '8 days' WHERE id = ANY($1)`, [listB.slice(0, 4).map((w) => w.id)]);
  res = await call('DELETE', `/me/sign-ins/${listB[0].id}`, null, tB);
  check('an older way is not removed while a new one is younger than a week', res.status === 409 && res.body.code === 'too_soon');
  res = await call('DELETE', `/me/sign-ins/${listB[4].id}`, null, tB);
  check('the way that was just added can be removed at once', res.status === 200 && res.body.signIns.length === 4);

  // The same for A on the screen; then the week has passed.
  A.on('dialog', (d) => d.accept());
  await A.click('.signins .passkey:first-of-type button[name=removeway]');
  await A.waitForSelector('.signins .error');
  check('the screen says why the first way stays for now', /less than 7 days ago/.test(await A.textContent('.signins .error')) && (await rows(A)).length === 2);
  await db.query(`UPDATE sign_ins SET added_at = added_at - interval '8 days' WHERE user_id=$1`, [idA]);

  // The second device of A is away while the way is removed.
  await A2.context().setOffline(true);

  // A removes the way the account was made with.
  await A.click('.signins .passkey:first-of-type button[name=removeway]');
  await A.waitForFunction(() => document.querySelectorAll('.signins .passkey').length === 1);
  list = await rows(A);
  check('the first way is removed, the second stays', list[0].includes(mail('a2')));
  await A2.context().setOffline(false);
  await A2.reload(); await A2.waitForSelector('.sidebar');
  await A2.waitForSelector('.signinnotice', { timeout: 20000 });
  check('a device that was away learns of the removal when it comes back', (await A2.textContent('.signinnotice')).includes(mail('a1')) && /no longer opens/.test(await A2.textContent('.signinnotice')));
  check('an approved device stays signed in when a way is removed', (await A2.$$('.sidebar')).length === 1);
  check('the sign-in without an approved device is ended by that', (await call('GET', '/me', null, loose)).status === 401);
  check('the device that removed it stays signed in', (await call('GET', '/me', null, tA)).status === 200);
  check('the account still names a way it has', (await db.query('SELECT google_sub FROM users WHERE id=$1', [idA])).rows[0].google_sub === `dev:${mail('a2')}`);
  const again = await dev(mail('a1'));
  check('the removed way now starts a new, empty account', again.status === 200 && again.body.user.id !== idA);
  check('the way that stayed still opens the first account', (await dev(mail('a2'))).body.user.id === idA);
  res = await call('POST', '/me/sign-ins/dev', { email: mail('a1') }, tA);
  check('and it cannot be taken back while it opens the new account', res.status === 409);
} catch (e) {
  console.log('FAIL', e.stack ?? e);
  failed = true;
}
console.log('errors', errors);
await b.close();
await db.end();
process.exit(failed ? 1 : 0);
