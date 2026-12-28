// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Vault's log of the device's check: the tries of other ways of asking, on a device whose check gives a key and on
// one whose check makes a passkey and gives none. What must never be in the log is looked for in it.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', SHOTS = '/mnt/project-files/capetown/vault';
const b = await chromium.launch(), s = Date.now(), errors = [], sent = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, !!v); if (!v) ok = false; };
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0' + '.0.0 Safari/537.36', PW = 'lamp otter cobalt ferry';
async function device(mail, prf) {
  const c = await b.newContext({ userAgent: WIN, viewport: { width: 1250, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage();
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`)); p.on('websocket', (w) => w.on('framesent', (f) => sent.push(String(f.payload))));
  const cdp = await c.newCDPSession(p); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf } });
  await p.goto(URL); await p.fill('input[type=email]', mail); await p.click('.devlogin button:has-text("Sign in")'); await p.click('.welcome button:has-text("Continue")', { timeout: 60_000 }); await p.waitForSelector('.sidebar');
  await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); if (await p.$('button[name=folder-tools]')) await p.click('button[name=folder-tools]');
  await p.click('button[name=tool-vault]'); await p.waitForSelector('.modal.vault .vlock');
  return { p, left: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length };
}
const log = (p) => p.textContent('[data-facelog]');
try {
  // A check that gives a key.
  const A = await device(`vl${s}@x.com`, true);
  await A.p.click('button[name=vault-facelog]'); check('the log is empty at first', (await log(A.p)) === 'Nothing yet.');
  await A.p.click('button[name=vault-try-vault]'); await A.p.waitForSelector('.vsay:has-text("it worked")');
  let t = await log(A.p);
  check('the device and what it can do are written down', /device ua=Mozilla.*Windows/.test(t) && /abilities webauthn=true platformCheck=true/.test(t) && t.includes('rp=localhost'));
  check('each step of the try, with what answered', /\[vault\] make asked.*algs=\[-7,-257\]/.test(t) && /\[vault\] made id=[0-9a-f]{8}…\(\d+\).*prfEnabled=true/.test(t) && /\[vault\] use without a key answered/.test(t) && /\[vault\] use for a key answered.*prf=yes\(32\)/.test(t) && /\[vault\] RESULT plain=true key=true/.test(t));
  check('the test passkey does not stay', (await A.left()) === 0 || /stays in the list|given back/.test(t));
  await A.p.click('button[name=vault-try-rsa]'); await A.p.waitForSelector('.vsay:has-text("Test 2")'); await A.p.click('button[name=vault-try-any]'); await A.p.waitForSelector('.vsay:has-text("Test 5")');
  t = await log(A.p); check('the other tries are logged too', /\[rsa\] make asked.*algs=\[-257\]/.test(t) && /\[any\] make asked/.test(t) && !/\[any\] make asked.*authenticatorAttachment/.test(t));
  await A.p.screenshot({ path: `${SHOTS}/facelog.png` }).catch(() => {});
  await A.p.click('button[name=vault-log-copy]'); check('it can be copied', (await A.p.evaluate(() => navigator.clipboard.readText())) === t);
  // Making the Vault is logged as well, and nothing secret is in the log.
  await A.p.click('button[name=vault-back]'); await A.p.fill('input[name=vault-new]', PW); await A.p.fill('input[name=vault-again]', PW); await A.p.click('button[name=vault-set]');
  const code = await (await A.p.waitForSelector('[data-code]', { timeout: 30_000 })).textContent();
  const kept = await A.p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.endsWith('.vault-facelog')).map(([, v]) => v).join());
  check('making the Vault is in the log', /"s":"make asked for=GateCape Vault/.test(kept) && /"s":"use answered[^"]*prf=yes\(32\)/.test(kept));
  check('no password, code or name of the account in it', !kept.includes(PW) && !kept.includes(code) && !kept.includes(`vl${s}`) && !/challenge|"first"/.test(kept));
  check('the log leaves the device with nothing', !sent.some((x) => x.includes('make asked') || x.includes('vault-facelog') || x.includes('prfEnabled')));
  // A check that makes a passkey and gives no key.
  const B = await device(`vm${s}@x.com`, false);
  await B.p.click('button[name=vault-facelog]'); await B.p.click('button[name=vault-try-vault]'); await B.p.waitForSelector('.vsay:has-text("did not work")');
  t = await log(B.p); check('a check that gives no key is told apart from one that fails', /\[vault\] use without a key answered/.test(t) && /\[vault\] RESULT plain=true key=false/.test(t));
  await B.p.click('button[name=vault-log-clear]'); check('the log can be cleared', (await log(B.p)) === 'Nothing yet.');
} catch (e) { console.log('FAILED AT', e.message.split('\n')[0]); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'PASS' : 'FAIL');
await b.close(); process.exit(ok && !errors.length ? 0 : 1);
