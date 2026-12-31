// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A device is added, and the device that approved it is put away at once (a phone that locks, an app that goes to
// the background) before it sent anything. The new device must not stay empty for good: when the old one is opened
// again it sends the settings of the apps and the chats, with nothing to press on either device. And when it never
// comes back, another device of the account does that after two minutes.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const signIn = async (p, email) => { await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); };
const boxes = (p) => p.evaluate(async () => (await import('/src/lib/mail/store.ts')).loadBook().then((x) => x.accounts.map((a) => a.address).join()));
const owed = (p) => p.evaluate(async () => !!(await (await import('/src/lib/storage.ts')).kvGet('historyFor')));
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };

try {
  const ca = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let A = await ca.newPage(); A.setDefaultTimeout(15000); A.on('pageerror', (e) => errors.push(e.message));
  await signIn(A, `gone${s}\x40x.com`); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  // The development server reloads the page once when it meets a new package; that must not fall into a step.
  await A.evaluate(() => import('/src/lib/mail/store.ts')).catch(() => {}); await A.waitForTimeout(2000); await A.waitForSelector('.sidebar');
  await A.evaluate(async () => {
    const m = await import('/src/lib/mail/store.ts');
    await m.change((bk) => { bk.accounts.push({ id: crypto.randomUUID(), name: 'Ann', address: 'ann\x40example.org', user: 'ann\x40example.org', kind: 'imap', in: { host: 'imap.example.org', port: 993, security: 'tls' }, out: { host: 'smtp.example.org', port: 465, security: 'tls' } }); });
  });
  check('the first device has a mailbox', (await boxes(A)).includes('example.org'));
  // The kept connections of the other apps go the same way: a database of DB (with the id of its password's entry in
  // the Vault), a server of the SSH client (FM uses the same list), an account of Git.
  const vid = await A.evaluate(async () => {
    const vid = crypto.randomUUID(), sid = crypto.randomUUID();
    await (await import('/src/lib/ssh/store.ts')).change((bk) => { bk.servers.push({ id: sid, name: 'Box', host: 'box.example.org', port: 22, user: 'ann', auth: 'password' }); });
    await (await import('/src/lib/db/store.ts')).change((bk) => { bk.conns.push({ id: crypto.randomUUID(), name: 'Shop', host: 'db.example.org', port: 5432, user: 'ann', database: 'shop', vault: vid }); bk.kept.push({ id: crypto.randomUUID(), name: 'All', sql: 'select 1' }); });
    await (await import('/src/lib/git/store.ts')).change((bk) => { bk.accounts.push({ id: crypto.randomUUID(), kind: 'token', host: 'git.example.org', user: 'ann', vault: crypto.randomUUID() }); });
    return vid;
  });
  const conns = (p) => p.evaluate(async () => {
    const d = await (await import('/src/lib/db/store.ts')).loadBook(), h = await (await import('/src/lib/ssh/store.ts')).loadBook(), g = await (await import('/src/lib/git/store.ts')).loadBook();
    return { db: d.conns.map((c) => `${c.name} ${c.user} ${c.host}:${c.port}/${c.database} ${c.vault}`).join(), kept: d.kept.map((k) => k.sql).join(), ssh: h.servers.map((x) => `${x.user} ${x.host}`).join(), git: g.accounts.map((x) => `${x.user} ${x.host} ${x.vault ? 'vault' : ''}`).join() };
  });

  const cb = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const B = await cb.newPage(); B.setDefaultTimeout(15000); B.on('pageerror', (e) => errors.push(e.message));
  await signIn(B, `gone${s}\x40x.com`); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  check('the new device says which account it asks to join, and offers another', /gone/.test(await B.textContent('[data-account]')) && !!(await B.$('button[name=other-account]')));
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code);
  check('the approving device names its account', (await A.textContent('[data-approve-account]')).trim().length > 0);
  // From the approval on nothing that the first device sends into a chat or uploads gets out: as if it were put away.
  await A.route(/\/conversations\/[^/]+\/(messages|commit)|\/attachments/, (r) => r.abort());
  await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.tabbar', { timeout: 30000 });
  await B.waitForTimeout(4000);
  check('put away at once, the first device sent nothing: the new one is empty', (await boxes(B)) === '');
  await A.close();

  A = await ca.newPage(); A.setDefaultTimeout(15000); A.on('pageerror', (e) => errors.push(e.message));
  await A.goto(URL); await A.waitForSelector('.sidebar', { timeout: 30000 });
  check('opened again, it sends the settings of the apps by itself', await until(async () => (await boxes(B)).includes('example.org'), 60000));
  const want = { db: `Shop ann db.example.org:5432/shop ${vid}`, kept: 'select 1', ssh: 'ann box.example.org', git: 'ann git.example.org vault' };
  check('and the connections: the database of DB with its statement and the entry of its password, the SSH server, the Git account', await until(async () => JSON.stringify(await conns(B)) === JSON.stringify(want), 30000), JSON.stringify(await conns(B)));
  check('and the chats: nothing is owed any more', await until(async () => !(await owed(A)), 60000));
  check('the new device says so', await until(async () => /imported|chats/i.test(await B.evaluate(() => document.body.innerText)), 20000));
  // A third device, approved on the second, which is put away for good. The first one is open: after two minutes it sends.
  const cc = await b.newContext({ viewport: { width: 1000, height: 700 } });
  const C = await cc.newPage(); C.setDefaultTimeout(15000); C.on('pageerror', (e) => errors.push(e.message));
  await signIn(C, `gone${s}\x40x.com`); await C.click('text=Link to my other device');
  const code2 = (await C.textContent('.linkcode')).trim();
  await B.waitForSelector('.modal.approve'); await B.fill('.modal.approve input', code2);
  await B.route(/\/conversations\/[^/]+\/(messages|commit)|\/attachments/, (r) => r.abort());
  await B.click('.modal.approve button:has-text("Approve")');
  await C.waitForSelector('.sidebar', { timeout: 30000 });
  await B.close();
  await C.waitForTimeout(4000);
  check('the third device is empty while the one that approved it is gone', (await boxes(C)) === '');
  const pending = (p) => p.evaluate(async () => (await import('/src/lib/host.ts')).engine.ownDevicesPending());
  check('and knows that nothing has come from the other devices yet', await until(() => pending(C), 20000));
  check('another device of the account sends in its place, by itself', await until(async () => (await boxes(C)).includes('example.org'), 200000));
  check('after that it no longer waits', await until(async () => !(await pending(C)), 20000));
  console.log('errors:', JSON.stringify(errors.filter((e) => !/Failed to fetch|NetworkError|aborted/i.test(e))));
  console.log(ok ? 'PASS' : 'FAIL');
} catch (e) { console.log('FAIL', e.message.split('\n').join(' | ')); ok = false; }
await b.close(); process.exit(ok ? 0 : 1);
