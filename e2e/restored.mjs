// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The server's database was brought back from a copy (deploy/mirror, "mirror restore-all"). A device that signed in
// after the copy was made is unknown to it: it must NOT erase its chats, it says so and offers to sign in again.
// A device the copy knows as removed erases itself as always, and so does an unknown one on a server that was not
// restored. The checks without a browser are in apps/server/test/restored.test.ts.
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
const restored = (on) => fetch(`${API}/dev/restored`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) });

const r = spawnSync('node', ['--import', 'tsx', 'test/restored.test.ts'], { cwd: new URL('../apps/server/', import.meta.url), encoding: 'utf8', timeout: 120000 });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) { process.stdout.write(`FAIL checks without a browser (exit ${r.status})\n${(r.stderr ?? '').slice(-2000)}\n`); failed = true; }

const b = await chromium.launch();
async function user(name) {
  const p = await (await b.newContext({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  // The sign-in page asks for Google's script; a machine that cannot load it (no way out) says so, which is no fault of the app.
  p.on('pageerror', (e) => { if (!/\bgis is not defined/.test(e.message)) errors.push(e.message); });
  p.setDefaultTimeout(12000);
  const email = `rs-${name}-${s}@x.com`;
  await p.goto(URL_);
  await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  const id = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
  return { p, id };
}
/** As if the copy were older than this sign-in: the database has no session of this account. */
const forget = (id) => db.query('DELETE FROM sessions WHERE user_id=$1', [id]);
const signedOut = (p) => p.waitForSelector('.devlogin, .landing, input[type=email]', { timeout: 20000 }).then(() => true, () => false);

try {
  const A = await user('a'), B = await user('b'), C = await user('c');
  // C's device was removed before the copy: the row is there, marked.
  await db.query('UPDATE devices SET revoked_at=now() WHERE user_id=$1', [C.id]);
  await forget(A.id); await forget(C.id);

  await restored(true);
  await A.p.reload();
  await A.p.waitForSelector('.restoredbar', { timeout: 30000 }).catch(() => {});
  check('restored server, sign-in newer than the copy: the app says so', !!(await A.p.$('.restoredbar')));
  check('... and is still signed in, with its chats', !!(await A.p.$('.sidebar')) && !(await A.p.$('.devlogin')));
  await A.p.waitForTimeout(6000);
  check('... and stays so while it goes on asking', !!(await A.p.$('.sidebar')) && !!(await A.p.$('.restoredbar')));
  if (process.env.SHOTS) await A.p.screenshot({ path: `${process.env.SHOTS}/restored.png` });

  await C.p.reload();
  check('restored server, a device removed before the copy: it erases itself as always', await signedOut(C.p));

  await A.p.click('.restoredbar button[name=signinagain]');
  await A.p.waitForSelector('.restoredbar button[name=restorederase]');
  check('the question says that what is erased is gone', /what is erased here is gone/.test(await A.p.textContent('.restoredbar')));
  check('... and "Keep reading" has the focus, not the erasing', await A.p.evaluate(() => document.activeElement?.getAttribute('name') === 'restoredkeep'));
  await A.p.keyboard.press('Enter');
  await A.p.waitForSelector('.restoredbar button[name=signinagain]');
  check('Enter keeps everything', !!(await A.p.$('.sidebar')));
  await A.p.click('.restoredbar button[name=signinagain]');
  await A.p.click('.restoredbar button[name=restorederase]');
  check('"Sign in again" leads to the sign-in', await signedOut(A.p));
  check('... and the chats and the notice are gone from the screen', !(await A.p.$('.sidebar')) && !(await A.p.$('.restoredbar')));

  await restored(false);
  await forget(B.id);
  await B.p.reload();
  check('a server that was not restored: an unknown session ends as always', await signedOut(B.p));
  check('no script errors', errors.length === 0);
  if (errors.length) console.log(errors.slice(0, 5).join('\n'));
} catch (e) {
  console.log('FAIL', e.stack ?? e.message); failed = true;
} finally {
  await restored(false).catch(() => {});
  await b.close(); await db.end();
}
process.exit(failed ? 1 : 0);
