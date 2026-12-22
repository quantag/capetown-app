// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Folders for chats: tabs with unread counts, a chat in several folders, sync between own devices, nothing in the clear.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
const sent = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`)); p.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(String(f.payload)))); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`oa${s}@x.com`), B = await user(`ob${s}@x.com`), C = await user(`oc${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
const rows = (p) => p.$$eval('.sidebar .convlist li:not(.savedrow):not(.archrow):not(.empty)', (l) => l.map((x) => x.querySelector('.title')?.textContent ?? ''));
const tabs = (p) => p.$$eval('.foldertabs button[role=tab]', (l) => l.map((x) => x.textContent));
const addTo = async (p, chat) => { await p.click(`.sidebar .convlist li:has-text("${chat}")`, { button: 'right' }); await p.click('.rowmenu button[name=addtofolder]'); await p.waitForSelector('.folderdialog'); };
const close = (p) => p.click('.folderdialog header button[aria-label=Close]');
try {
  for (const P of [B, C]) {
    await P.click('button[title="New chat"]'); await P.fill('.modal input[name=who]', `oa${s}@x.com`); await P.click('.modal button:has-text("Start")');
    await title(P, `oa${s}`); await P.fill('.composer textarea', 'hello'); await P.keyboard.press('Enter');
    await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  }
  check('no tabs before the first folder', !(await A.$('.foldertabs')));

  // Make a folder from the chat's menu.
  await addTo(A, `ob${s}`);
  await A.fill('.folderdialog input[name=newfolder]', 'Zebrawork'); await A.click('.folderdialog .newfolder button');
  await A.waitForSelector('.folderdialog input[name="in-Zebrawork"]:checked');
  await close(A);
  check('tabs appear: All and the folder', (await tabs(A)).join('|') === 'All|Zebrawork');
  await A.click('.foldertabs button:has-text("Zebrawork")');
  check('the folder shows only its chat', (await rows(A)).length === 1 && (await rows(A))[0].includes(`ob${s}`));
  check('Saved Messages and Archived are not repeated in a folder', !(await A.$('.sidebar .convlist li.savedrow')));

  // A chat can be in several folders.
  await A.click('.foldertabs button:has-text("All")');
  await addTo(A, `ob${s}`);
  await A.fill('.folderdialog input[name=newfolder]', 'Quaggafriends'); await A.click('.folderdialog .newfolder button'); await A.waitForSelector('.folderdialog input[name="in-Quaggafriends"]:checked'); await close(A);
  await addTo(A, `oc${s}`);
  await A.check('.folderdialog input[name="in-Quaggafriends"]'); await close(A);
  await A.click('.foldertabs button:has-text("Quaggafriends")');
  check('a chat can be in several folders', (await rows(A)).length === 2);

  // Unread counts on the tabs.
  await A.click('.foldertabs button:has-text("Zebrawork")');
  await A.click(`.sidebar .convlist li:has-text("ob${s}")`); await title(A, `ob${s}`);
  await C.fill('.composer textarea', 'ping one'); await C.keyboard.press('Enter'); await C.fill('.composer textarea', 'ping two'); await C.keyboard.press('Enter');
  await A.waitForFunction(() => [...document.querySelectorAll('.foldertabs button[role=tab]')].find((x) => x.textContent.startsWith('Quaggafriends'))?.querySelector('.badge')?.textContent === '2', null, { timeout: 30000 });
  check('a tab shows the unread messages of its chats', true);
  await A.screenshot({ path: '/tmp/e2e/folders.png' });
  check('a folder without the chat shows none', (await tabs(A)).includes('Zebrawork'));
  check('All counts them too', (await tabs(A))[0] === 'All2');

  // A second device gets the folders.
  const A2 = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); A2.on('pageerror', (e) => errors.push('A2 ' + e.message));
  A2.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`)); A2.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(String(f.payload))));
  await A2.goto(URL); await A2.fill('input[type=email]', `oa${s}@x.com`); await A2.click('text=Sign in'); await A2.click('text=Link to my other device');
  const code = (await A2.textContent('.linkcode', { timeout: 15000 })).trim();
  await A.waitForSelector('.modal.approve', { timeout: 15000 }); await A.fill('.modal.approve input', code); await A.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 20000 });
  await A2.waitForSelector('.foldertabs button:has-text("Quaggafriends")', { timeout: 60000 });
  await A2.click('.foldertabs button:has-text("Quaggafriends")');
  await A2.waitForFunction(() => document.querySelectorAll('.sidebar .convlist li.swiperow').length === 2, null, { timeout: 30000 });
  check('a newly linked device gets the folders and what is in them', true);

  // Rename on one device, seen on the other; take a chat out; delete a folder: the chats stay.
  await A2.click('.foldertabs .foldersedit'); await A2.click('.folderdialog button[aria-label="Rename Zebrawork"]');
  await A2.fill('.folderdialog input[name=foldername]', 'Okapiwork'); await A2.click('.folderdialog .folderlist form button'); await close(A2);
  await A.waitForSelector('.foldertabs button:has-text("Okapiwork")', { timeout: 30000 });
  check('a rename on one device reaches the other', !(await tabs(A)).some((t) => t.startsWith('Zebrawork')));
  await A.click('.foldertabs button:has-text("All")');
  await addTo(A, `oc${s}`); await A.uncheck('.folderdialog input[name="in-Quaggafriends"]'); await close(A);
  await A.click('.foldertabs button:has-text("Quaggafriends")');
  check('a chat can be taken out again', (await rows(A)).length === 1);
  await A.click('.foldertabs .foldersedit'); await A.click('.folderdialog button[aria-label="Delete Quaggafriends"]'); await close(A);
  check('deleting the open folder goes back to All, chats stay', (await rows(A)).length === 2 && (await tabs(A)).join('|').startsWith('All'));
  await A2.waitForFunction(() => ![...document.querySelectorAll('.foldertabs button')].some((x) => x.textContent.startsWith('Quaggafriends')), null, { timeout: 30000 });
  check('the other device follows', true);
  await A.reload(); await A.waitForSelector('.foldertabs button:has-text("Okapiwork")', { timeout: 20000 });
  check('folders are kept over a restart', true);

  // Nothing about folders leaves the device in the clear.
  check('no folder name was sent to the server in the clear', !sent.some((x) => /Zebrawork|Quaggafriends|Okapiwork/.test(x)));
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n').slice(0, 3).join(' / ').slice(0, 400));
  await A.screenshot({ path: '/tmp/e2e/folders-a.png' });
}
console.log('errors', errors);
await b.close();
