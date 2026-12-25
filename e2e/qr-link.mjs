// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Adding a device with a QR code. The camera of the device that scans is a film of the code the new device shows,
// so the picture, the scanner and the whole exchange are the real ones.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const QR = createRequire(new URL('../apps/web/package.json', import.meta.url))('qrcode');
const URL_ = 'http://localhost:5173', API = 'http://localhost:8080';
const FILM = `/tmp/e2e/qr-${process.pid}.y4m`;
const errors = [];
let failed = false;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const s = Date.now();

/** Two frames of a grey room with the QR code in the middle. */
function film(text) {
  const W = 640, H = 480, m = QR.create(text, { errorCorrectionLevel: 'M' }).modules, k = Math.floor(400 / (m.size + 8));
  const side = k * (m.size + 8), x0 = (W - side) >> 1, y0 = (H - side) >> 1;
  const y = Buffer.alloc(W * H, 110), c = Buffer.alloc(W * H / 2, 128);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const a = Math.floor(i / k) - 4, b = Math.floor(j / k) - 4;
    y[(y0 + j) * W + x0 + i] = a >= 0 && b >= 0 && a < m.size && b < m.size && m.data[b * m.size + a] ? 25 : 225;
  }
  const f = Buffer.concat([Buffer.from('FRAME\n'), y, c]);
  writeFileSync(FILM, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), f, f]));
}
film('https://example.com/not-ours');
const cam = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${FILM}`] });
const b = await chromium.launch();
/** The session each page used last, read from its own requests. */
const tokens = new Map();
async function open(browser, who, opts = {}) {
  const p = await (await browser.newContext({ viewport: { width: 1000, height: 760 }, ...opts })).newPage();
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  p.setDefaultTimeout(12000);
  p.on('request', (r) => { const a = r.headers().authorization; if (a?.startsWith('Bearer ')) tokens.set(p, a.slice(7)); });
  await p.goto(URL_);
  return p;
}
async function user(browser, email) {
  const p = await open(browser, email);
  await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")');
  await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")');
  await p.waitForSelector('.sidebar');
  return p;
}
const qrOf = async (p) => (await p.waitForSelector('img.linkqr[data-qr]', { timeout: 15000 })).getAttribute('data-qr');
const devicesPage = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.click('.settings >> text=Devices'); await p.waitForSelector('button[name=scandevice]'); };
const post = (path, body, token) => fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const h43 = (c) => c.repeat(43);

try {
  const [A, B] = await Promise.all([user(cam, `qa${s}@x.com`), user(b, `qb${s}@x.com`)]);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `qb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForSelector('.composer textarea');
  await A.fill('.composer textarea', 'before the scan 5150'); await A.keyboard.press('Enter');
  await B.waitForSelector('.convlist li:not(.savedrow)', { timeout: 15000 }); await B.click('.convlist li:not(.savedrow)'); await B.click('.request button:has-text("Accept")');
  await devicesPage(A);

  // A code that is not ours.
  await A.click('button[name=scandevice]');
  await A.waitForSelector('text=This is not a code for adding a device', { timeout: 20000 });
  check('a foreign QR code is named as such', true);
  await A.click('.scandevice button[aria-label=Close]');

  // 1. A device that never signed in.
  const N = await open(b, 'N', { viewport: { width: 390, height: 780 } });
  await N.click('.qrlogin');
  const text = await qrOf(N);
  check('the new device shows a code', /^capetown-link:1:/.test(text));
  if (process.env.QR_SHOTS) await N.screenshot({ path: `${process.env.QR_SHOTS}/new-device.png` });
  film(text);
  await A.click('button[name=scandevice]');
  await A.waitForSelector('button[name=linkscanned]', { timeout: 20000 });
  const ask = await A.textContent('.scandevice');
  check('the question names the device and warns', /Chrome on/.test(ask) && /in front of you/.test(ask));
  if (process.env.QR_SHOTS) await A.screenshot({ path: `${process.env.QR_SHOTS}/question.png` });
  check('nothing happens before the owner agrees', !(await N.$('text=Adding this device')));
  let prompts = 0;
  await A.exposeFunction('sawPrompt', () => { prompts++; });
  await A.evaluate(() => new MutationObserver(() => { if (document.querySelector('form.modal.approve')) window.sawPrompt(); }).observe(document.body, { childList: true, subtree: true }));
  await A.click('button[name=linkscanned]');
  await A.waitForSelector('.scandevice :text("Device added")', { timeout: 30000 });
  check('the device that scanned says it is done', true);
  await N.waitForSelector('.joinedqr', { timeout: 30000 });
  check('the new device says whose account it joined, with the email', (await N.textContent('.joinedqr')).includes(`qa${s}@x.com`));
  await N.click('.joinedqr button:has-text("Continue")');
  await N.waitForSelector('.convlist li:not(.savedrow)', { timeout: 30000 });
  await N.waitForTimeout(3000); // the chats are still arriving
  await N.click('.convlist li:not(.savedrow)');
  await N.waitForSelector('.msg:has-text("before the scan 5150")', { timeout: 30000 });
  check('the new device has the chat and its old message', true);
  check('no code was asked for on the way', prompts === 0);
  await A.click('.scandevice button:has-text("Done")');
  await A.waitForSelector('.addeddevice:has-text("was added to your account")');
  check('the device that scanned keeps a notice', true);
  await A.reload(); await A.waitForSelector('.addeddevice', { timeout: 20000 });
  check('the notice survives a reload', true);
  if (process.env.QR_SHOTS) await A.screenshot({ path: `${process.env.QR_SHOTS}/notice.png` });
  await A.click('.addeddevice button:has-text("Devices")'); await A.waitForSelector('button[name=scandevice]');
  await A.click('button[name=dismissadded]'); await A.waitForSelector('.addeddevice', { state: 'detached' });
  await N.fill('.composer textarea', 'from the new device 77'); await N.keyboard.press('Enter');
  await B.waitForSelector('.msg:has-text("from the new device 77")', { timeout: 20000 });
  check('the other person still has one chat', (await B.$$('.convlist li:not(.savedrow)')).length === 1);

  // 2. A device that signed in and waits: scanned from the "New sign-in" window.
  const M = await open(b, 'M');
  await M.fill('input[type=email]', `qa${s}@x.com`); await M.click('.devlogin button:has-text("Sign in")'); await M.click('text=Link to my other device');
  const mt = await qrOf(M);
  check('a waiting device shows its own kind of code', /^capetown-device:1:/.test(mt));
  film(mt);
  await A.waitForSelector('form.modal.approve', { timeout: 15000 });
  await A.evaluate(async () => { await (await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /lib\/applock\.ts/.test(n)) ?? '/src/lib/applock.ts')).enableLock('2468', 0); });
  await A.click('button[name=scaninstead]');
  await A.waitForSelector('input[name=linkpass]', { timeout: 20000 });
  check('with App Lock nothing is added without the passcode', await A.isDisabled('button[name=linkscanned]'));
  await A.fill('input[name=linkpass]', '1111'); await A.click('button[name=linkscanned]'); await A.waitForSelector('text=Wrong passcode.');
  check('a wrong passcode adds nothing', !(await M.$('.sidebar')));
  await A.fill('input[name=linkpass]', '2468'); await A.click('button[name=linkscanned]');
  await M.waitForSelector('.sidebar', { timeout: 30000 });
  check('the waiting device is in after the scan', true);
  await N.click('.chathead button[title="Back"], .chathead .back').catch(() => {});
  await N.waitForSelector('.addeddevice', { state: 'attached', timeout: 20000 });
  check('a device that had no part in it is told as well', true);
  await A.evaluate(async () => { await (await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /lib\/applock\.ts/.test(n)) ?? '/src/lib/applock.ts')).disableLock(); });
  await A.click('.scandevice button:has-text("Done")');

  // 3. A key that is not the scanned device's is refused, and that device is removed.
  const X = await open(b, 'X');
  await X.route('**/me/qr-proof', (r) => { const d = r.request().postDataJSON(); return r.continue({ postData: JSON.stringify({ ...d, mac: h43('A') }) }); });
  await X.click('.qrlogin');
  film(await qrOf(X));
  await A.click('button[name=scandevice]');
  await A.click('button[name=linkscanned]', { timeout: 20000 });
  await A.waitForSelector('text=does not match its QR code', { timeout: 30000 });
  await A.waitForTimeout(1500);
  const list = await A.$$eval('.settings .item', (l) => l.map((x) => x.textContent));
  check('a wrong proof adds nothing and leaves nothing waiting', list.length === 3 && !list.some((t) => /waiting for approval/.test(t)));
  check('the refused device is not in', !(await X.$('.sidebar')));
  await A.click('.scandevice button:has-text("Cancel")');

  // 4. The server's own rules, without the app.
  const { createHash, randomBytes } = await import('node:crypto');
  const rnd = () => randomBytes(32).toString('base64url'), sha = (t) => createHash('sha256').update(t).digest('base64url');
  const owner = tokens.get(A);
  const someDevice = (await (await fetch(`${API}/devices`, { headers: { authorization: `Bearer ${owner}` } })).json())[0].id;
  const id = rnd(), claim = rnd();
  check('a code is registered', (await post('/auth/qr', { id, claim: sha(claim) })).status === 200);
  check('the same code cannot be registered again', (await post('/auth/qr', { id, claim: sha(rnd()) })).status === 409);
  check('letting in needs a device of the account', (await post('/me/qr-link', { id })).status === 401);
  check('before that the claim only waits', (await (await post('/auth/qr/claim', { id, claim })).json()).waiting === true);
  check('the owner lets it in', (await post('/me/qr-link', { id }, owner)).status === 200);
  check('a code is let in once', (await post('/me/qr-link', { id }, owner)).status === 404);
  check('who only saw the QR code gets no session', (await post('/auth/qr/claim', { id, claim: rnd() })).status === 404);
  const both = await Promise.all([post('/auth/qr/claim', { id, claim }), post('/auth/qr/claim', { id, claim })]);
  check('the session is given out once', both.map((r) => r.status).sort().join() === '200,404');
  const { token } = await both.find((r) => r.status === 200).json();
  check('that session cannot replace the identity', (await post('/identity/reset', {}, token)).status === 403);
  check('nor let others in', (await post('/me/qr-link', { id: rnd() }, token)).status === 403);
  check('nor see the devices', (await fetch(`${API}/devices`, { headers: { authorization: `Bearer ${token}` } })).status === 403);
  check('nor remove one', (await fetch(`${API}/devices/${someDevice}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } })).status === 403);
  check('nor leave a proof before it has a device', (await post('/me/qr-proof', { id, mac: rnd() }, token)).status === 404);

  // 5. An account with a passkey is asked for it.
  const cdp = await A.context().newCDPSession(A);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await A.evaluate(async () => { await (await import('/src/lib/passkeys.ts')).addPasskey('test'); });
  const other = tokens.get(N); // same account, no passkey used there
  const id2 = rnd();
  await post('/auth/qr', { id: id2, claim: sha(rnd()) });
  const r = await post('/me/qr-link', { id: id2 }, other);
  check('without a fresh passkey nobody is let in', r.status === 403 && (await r.json()).code === 'confirm_required');
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });

  check('page errors: none', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
} catch (e) {
  console.log('FAIL', e.message);
  failed = true;
  if (process.env.QR_SHOTS) for (const [n, br] of [['cam', cam], ['b', b]]) for (const [i, c] of br.contexts().entries()) await c.pages()[0].screenshot({ path: `/tmp/e2e/fail-${n}${i}.png` }).catch(() => {});
} finally {
  await Promise.all([cam.close(), b.close()]);
}
process.exit(failed ? 1 : 0);
