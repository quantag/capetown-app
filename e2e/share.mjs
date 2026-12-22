// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Share to CapeTown: the service worker takes what another app shared, the app asks which chat, then shows the usual
// preview. Nothing shared goes to the server or the address before the person presses Send.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (email) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
// What the system does when the person picks CapeTown in the share menu: a form POST to the manifest's address.
const share = (p, fields, file) => p.evaluate(async ({ fields, file }) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  if (file) f.append('files', new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
  const r = await fetch('/share-target', { method: 'POST', body: f, redirect: 'manual' });
  return r.type;
}, { fields, file });
try {
  const m = await (await fetch(`${URL}/manifest.webmanifest`)).json();
  check('the manifest offers CapeTown as a share target', m.share_target?.action === '/share-target' && m.share_target.method === 'POST' && m.share_target.enctype === 'multipart/form-data' && m.share_target.params.files[0].name === 'files');
  const A = await mk(`ha${s}@x.com`), B = await mk(`hb${s}@x.com`);
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `hb${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `hb${s}`);
  await A.fill('.composer textarea', 'hello'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")'); await B.waitForSelector('.composer textarea');
  await A.click('.convlist li:has-text("Saved Messages")');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Saved Messages'));

  // The service worker runs only in the published app; start it here for the test.
  await A.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await A.reload(); await A.waitForSelector('.sidebar');
  await A.waitForFunction(() => !!navigator.serviceWorker.controller);
  const requests = [];
  A.on('request', (r) => { if (r.method() !== 'GET') requests.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`); });

  // 1. A link with a title
  check('the share is answered on the device with a redirect', (await share(A, { title: 'Table Mountain', text: 'Look at this https://example.org/tm', url: 'https://example.org/tm' })) === 'opaqueredirect');
  await A.goto(`${URL}/?share=1`); await A.waitForSelector('.sharepick');
  check('the address is cleaned at once', !/share/.test(A.url()));
  check('the picker says what is shared', /Table Mountain/.test(await A.textContent('.sharepick .sharewhat')));
  check('the picker lists the chats', (await A.$$('.sharepick .convlist li:not(.savedrow)')).length === 2);
  await A.fill('.sharepick input[name=sharesearch]', `hb${s}`);
  check('search narrows the list', (await A.$$('.sharepick .convlist li:not(.savedrow)')).length === 1);
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/share-picker.png' }).catch(() => {});
  await A.click('.sharepick .convlist li:not(.savedrow)');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `hb${s}`);
  await A.waitForFunction(() => document.querySelector('.composer textarea')?.value.includes('Table Mountain'));
  const val = await A.inputValue('.composer textarea');
  check('text is in the message field, the link only once', val === 'Table Mountain\nLook at this https://example.org/tm');
  check('nothing was sent yet', !(await B.$('.msg:has-text("Table Mountain")')));
  check('the cache is empty after the app took it', await A.evaluate(async () => !(await caches.has('capetown-share'))));
  await A.click('button[aria-label="Send"]');
  await B.waitForSelector('.msg:has-text("Table Mountain")', { timeout: 15000 });
  check('after Send it arrives as a normal message', true);

  // 2. A picture
  const png = [...Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFklEQVR4nGNkYPjPgA0wYRUdtBIAO/8BD0pZyPQAAAAASUVORK5CYII=', 'base64')];
  await share(A, {}, { name: 'shared-pic.png', type: 'image/png', bytes: png });
  await A.goto(`${URL}/?share=1`); await A.waitForSelector('.sharepick');
  check('the picker names the file', /shared-pic\.png/.test(await A.textContent('.sharepick .sharewhat')));
  await A.click(`.sharepick .convlist li:has-text("hb${s}")`);
  await A.waitForSelector('.sendfiles, .filepreview, .modal:has-text("Send")', { timeout: 10000 });
  check('the usual preview opens before sending', true);
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/share-preview.png' }).catch(() => {});
  check('shared content never left in a request before Send', !requests.some((r) => !/\/share-target /.test(r) && /Table Mountain|example\.org|shared-pic/.test(r)));

  // 3. Closing the picker drops the share; an old share is not offered again
  await A.reload(); await A.waitForSelector('.sidebar'); await A.waitForTimeout(800);
  check('a share is offered once only', !(await A.$('.sharepick')));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/share-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
