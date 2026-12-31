// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Vault and a device that is added while the approving one is put away at once (see link-interrupted.mjs for the
// settings of the apps). The new device must not offer to make a second Vault while it has heard nothing; when the
// first device is opened again the Vault comes, opens, and the password an app kept in it (a database of DB) is
// found by the id the app's connection names.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch(), s = Date.now(), errors = [];
let ok = true;
const check = (name, v, more = '') => { console.log(`${name}:`, !!v, v ? '' : more); if (!v) ok = false; };
const PW = 'lamp otter cobalt ferry', MAIL = `vi${s}\x40x.com`;
async function face(p) {
  const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
}
const signIn = async (p) => { await p.goto(URL); await p.fill('input[type=email]', MAIL); await p.click('.devlogin button:has-text("Sign in")'); };
const vault = async (p, phone) => {
  if (phone) await p.click('.tabbar button:has-text("Apps")'); else { await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); }
  if (await p.$('button[name=folder-tools]')) await p.click('button[name=folder-tools]');
  await p.click('button[name=tool-vault]'); await p.waitForSelector('.modal.vault .vlock, .modal.vault .vtop');
};
const enter = async (p, pw) => { await p.waitForSelector('button[name=vault-face], input[name=vault-password]'); if (await p.$('button[name=vault-face]')) return p.click('button[name=vault-face]'); await p.fill('input[name=vault-password]', pw); await p.click('button[name=vault-open]'); };
const names = (p) => p.$$eval('.vrow[data-entry]', (l) => l.map((x) => x.dataset.entry).join());
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 1000)); } return false; };
/** An app keeps (`what`) or reads (`id`) through lib/vault/apps.ts; the Vault asks in its own small window. */
const app = async (p, what, id) => {
  await p.evaluate(async ([what, id]) => { const v = await import('/src/lib/vault/apps.ts'); window.__r = null; (what ? v.vaultSave(what, 'To keep the password of your database') : v.vaultRead(id, 'To connect to your database')).then((x) => { window.__r = typeof x === 'string' ? x : x ? `${x.secret} ${x.site}` : 'none'; }, (e) => { window.__r = `error ${e.message}`; }); }, [what, id]);
  const first = await Promise.race([p.waitForSelector('.vaskbox button[name=vault-face], .vaskbox input[name=vault-password]', { timeout: 20_000 }).then(() => 'ask'), p.waitForFunction(() => window.__r, null, { timeout: 20_000 }).then(() => 'done')]);
  if (first === 'ask') { if (await p.$('.vaskbox button[name=vault-face]')) await p.click('.vaskbox button[name=vault-face]'); else { await p.fill('.vaskbox input[name=vault-password]', PW); await p.click('.vaskbox button[name=vault-open]'); } }
  return (await p.waitForFunction(() => window.__r, null, { timeout: 30_000 })).jsonValue();
};
try {
  const A = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); A.setDefaultTimeout(15_000); A.on('pageerror', (e) => errors.push(e.message)); A.on('dialog', (d) => d.accept());
  await face(A);
  await signIn(A); await A.click('.welcome button:has-text("Continue")'); await A.waitForSelector('.sidebar');
  await vault(A);
  await A.fill('input[name=vault-new]', PW); await A.fill('input[name=vault-again]', PW); await A.click('button[name=vault-set]'); await A.waitForSelector('[data-code]');
  { const code = await A.textContent('[data-code]'); await A.fill('input[name=vault-wrote]', code.slice(-5).toLowerCase()); await A.click('button[name=vault-code-done]'); } await A.waitForSelector('.vtop');
  await A.click('.modal.vault header button[aria-label=Close]');
  // A database of DB, its password an entry of the Vault that the connection names by its id.
  const conn = { name: 'Shop', host: 'db.example.org', port: 5432, user: 'ann', database: 'shop' };
  const draft = await A.evaluate(async (c) => (await import('/src/lib/db/store.ts')).entryFor({ id: 'x', ...c }, 'zebra-db-secret-7'), conn);
  const vid = await app(A, draft);
  check('the first device keeps the password of a database in its Vault', /^[0-9a-f-]{36}$/.test(vid), vid);
  await A.evaluate(async ([c, vid]) => { await (await import('/src/lib/db/store.ts')).change((bk) => { bk.conns.push({ id: crypto.randomUUID(), ...c, vault: vid }); }); }, [conn, vid]);

  const B = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage(); B.setDefaultTimeout(15_000); B.on('pageerror', (e) => errors.push(e.message)); B.on('dialog', (d) => d.accept());
  await face(B);
  await signIn(B); await B.click('text=Link to my other device');
  const code = (await B.textContent('.linkcode')).trim();
  await A.waitForSelector('.modal.approve'); await A.fill('.modal.approve input', code);
  // From the approval on nothing that the first device sends gets out, and then it is away: as a phone put into a pocket.
  await A.route(/\/conversations\/[^/]+\/(messages|commit)|\/attachments/, (r) => r.abort());
  await A.click('.modal.approve button:has-text("Approve")');
  await B.waitForSelector('.tabbar', { timeout: 30_000 }); if (await B.$('.welcome')) await B.click('.welcome button:has-text("Continue")');
  await B.waitForTimeout(4000); await A.goto('about:blank'); await A.unroute(/\/conversations\/[^/]+\/(messages|commit)|\/attachments/);
  await vault(B, true);
  check('the new device, which heard nothing yet, says that the Vault is not here yet and offers no new one', !!(await B.$('[data-vault-waiting]')) && !(await B.$('input[name=vault-new]')) && !(await B.$('button[name=vault-ask]')), await B.textContent('.modal.vault'));
  await B.click('.modal.vault header button[aria-label=Close]');

  // The first device is opened again.
  await A.goto(`${URL}/app`); await A.waitForSelector('.sidebar', { timeout: 30_000 });
  check('the connection of DB comes, with the id of its password', await until(async () => (await B.evaluate(async () => (await import('/src/lib/db/store.ts')).loadBook().then((x) => x.conns.map((c) => c.vault).join()))) === vid, 60_000));
  const came = await until(async () => { await B.click('button[name=tool-vault]'); await B.waitForSelector('.modal.vault .vlock'); if (await B.$('button[name=vault-ask]')) return true; await B.click('.modal.vault header button[aria-label=Close]'); return false; }, 60_000);
  check('the Vault comes to the new device, locked', came && /come from your other device/.test(await B.textContent('.vlock')), await B.textContent('.modal.vault').catch(() => ''));
  // The other device confirms once (the number is read on one and typed on the other), then the master password.
  await B.click('button[name=vault-ask]'); await A.waitForSelector('[data-lend] button[name=lend-yes]', { timeout: 30_000 }); await A.click('button[name=lend-yes]');
  const n = await (await B.waitForSelector('[data-number]', { timeout: 20_000 })).textContent(); await A.fill('input[name=lend-number]', n); await A.click('button[name=lend-go]'); await B.waitForSelector('[data-confirmed]', { timeout: 20_000 });
  await enter(B, PW); await B.waitForSelector('.vrow', { timeout: 20_000 });
  check('it opens there and has the entry', (await names(B)).includes('DB Shop'), await names(B));
  await B.click('.modal.vault header button[aria-label=Close]');
  const id = await B.evaluate(async () => (await import('/src/lib/db/store.ts')).loadBook().then((x) => x.conns[0].vault));
  const got = await app(B, null, id);
  check('the password of the database is found on the new device by the id its connection names', got === `zebra-db-secret-7 ${draft.site}`, got);
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
