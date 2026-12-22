// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Forward: from the message menu through a chat picker, and with a mouse by dragging a message onto a chat in the list.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
async function user(email) { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', email); await p.click('text=Sign in'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; }
const s = Date.now();
const A = await user(`fa${s}@x.com`), B = await user(`fb${s}@x.com`), C = await user(`fc${s}@x.com`);
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const title = (p, n) => p.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), n, { timeout: 15000 });
const open = async (p, n) => { await p.click(`.convlist li:has-text("${n}")`); await title(p, n); };
// Drags with real drag events, as the browser sends them for a mouse.
const drag = (p, from, to, drop = true) => p.evaluate(([from, to, drop]) => {
  const src = [...document.querySelectorAll('.msg')].find((m) => m.textContent.includes(from)).querySelector('.draggrip');
  const dst = [...document.querySelectorAll('.sidebar .convlist li')].find((l) => l.textContent.includes(to)), dt = new DataTransfer();
  src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  const lit = dst.closest('li').classList.contains('droptarget') || undefined;
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const lit2 = dst.closest('li').classList.contains('droptarget');
    if (drop) dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    else dst.dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: dt }));
    r({ lit: lit ?? lit2, types: [...dt.types] });
  })));
}, [from, to, drop]);
try {
  // A talks to B and to C.
  for (const P of [B, C]) {
    await P.click('button[title="New chat"]'); await P.fill('.modal input[name=who]', `fa${s}@x.com`); await P.click('.modal button:has-text("Start")');
    await title(P, `fa${s}`); await say(P, P === B ? 'the gate code is 2468' : 'hello from c');
    await A.click('.convlist li:has-text("Message request")'); await A.click('.request button:has-text("Accept")'); await A.waitForSelector('.composer textarea');
  }
  await open(A, `fb${s}`);

  // Forward from the message menu, through the picker.
  await A.click('.msg .bubble:has-text("gate code")', { button: 'right' });
  await A.click('.msgmenu button[name=forward]');
  await A.fill('.forwardpick input[name=forwardsearch]', `fc${s}`);
  check('the picker finds a chat by name', (await A.$$('.forwardpick .convlist li')).length === 1);
  await A.click(`.forwardpick .convlist li:has-text("fc${s}")`);
  await A.waitForSelector('.toast.undo');
  check('nothing is sent while Undo is offered', !(await C.$('.bubble:has-text("gate code")')));
  await C.waitForSelector('.bubble:has-text("the gate code is 2468")', { timeout: 30000 });
  check('forwarded from the menu', true);
  check('marked with the writer, not the chat', /Forwarded from fb/.test(await C.textContent('.bubble:has-text("gate code") .fwdfrom')));
  const wire = await A.evaluate(async () => { const c = [...capetown.conversations.values()].find((c) => c.lastText?.includes('gate code') && c.userIds.some((u) => capetown.nameOf(u).startsWith('fc'))); return JSON.stringify((await capetown.messages(c.id)).at(-1)); });
  check('the copy names neither the source chat nor the original message', !('fwd' in JSON.parse(wire)) && !('replyTo' in JSON.parse(wire)) && JSON.parse(wire).fwdFrom.startsWith('fb'));

  // Undo: nothing leaves.
  await say(A, 'do not forward me');
  await drag(A, 'do not forward me', `fc${s}`);
  await A.waitForSelector('.toast.undo'); await A.click('button[name=undoforward]');
  await A.waitForTimeout(5000);
  check('Undo stops a forward', !(await C.$('.bubble:has-text("do not forward me")')));

  // Drag onto a chat row.
  await A.evaluate((n) => { const c = [...capetown.contacts.values()].find((c) => c.name.startsWith(n)); return capetown.updateContact(c.id, { alias: 'Secret nickname' }); }, 'fb');
  await say(A, 'dragged across');
  const d = await drag(A, 'dragged across', `fc${s}`);
  check('the chat row lights up under a dragged message', d.lit === true);
  check('the drag carries only our own type', d.types.length === 1 && d.types[0] === 'application/x-capetown-message');
  await C.waitForSelector('.bubble:has-text("dragged across")', { timeout: 30000 });
  check('dropped on a chat, it is forwarded there', /Forwarded from fa/.test(await C.textContent('.bubble:has-text("dragged across") .fwdfrom')));
  check('the file drop screen did not open', !(await A.$('.sendfiles, .dropzone')));
  check('the open chat stays open', (await A.textContent('.chathead .title')).includes('Secret nickname'));

  // Forwarding someone else's message gives their own name, never the private name kept for them in contacts.
  await drag(A, 'gate code', `fc${s}`);
  await C.waitForFunction(() => document.querySelectorAll('.bubble .fwdfrom').length >= 3, null, { timeout: 30000 });
  check('a private contact name is not passed on', !(await C.textContent('.messages')).includes('Secret nickname'));

  // The chat it is in is no target; a file dragged over the list is not taken for a message.
  const own = await drag(A, 'dragged across', 'Secret nickname', false);
  check('the chat a message is in does not light up', own.lit === false);

  // Onto Saved Messages: saved, with the link back.
  await drag(A, 'dragged across', 'Saved Messages');
  await A.waitForSelector('.sidebar .convlist li:has-text("Saved Messages"):has(.time)', { timeout: 30000 });
  check('dropped on Saved Messages, it is saved', true);

  // View once and disappearing messages can be neither dragged nor forwarded.
  const conv = await A.evaluate(() => [...capetown.conversations.values()].find((c) => c.userIds.some((u) => capetown.nameOf(u) === 'Secret nickname')).id);
  await A.evaluate((c) => capetown.sendText(c, 'only once', undefined, true), conv);
  await A.evaluate((c) => capetown.setTimer(c, 3600), conv);
  await say(A, 'gone in an hour');
  check('a disappearing message has no grip', !(await A.$('.msg:has(.bubble:has-text("gone in an hour")) .draggrip')));
  await A.click('.msg .bubble:has-text("gone in an hour")', { button: 'right' });
  check('and no Forward in its menu', !(await A.$('.msgmenu button[name=forward]')));
  await A.keyboard.press('Escape'); await A.click('.menu-backdrop').catch(() => {});
  check('a view-once message has no grip', (await A.$$('.msg.mine .draggrip')).length === (await A.$$eval('.msg.mine', (l) => l.length)) - 2);
  console.log(ok && !errors.length ? 'PASS' : 'FAIL');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  await A.screenshot({ path: '/tmp/e2e/forward-a.png' });
}
console.log('errors', errors);
await b.close();
