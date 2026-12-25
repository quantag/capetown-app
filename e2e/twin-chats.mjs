// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// One person, one chat. B sets the account up anew on a second phone ("I lost my other devices") and writes from
// there before A's app has let the new phone into the chat they had: that makes a second chat with the same person.
// The app joins the two: one row, all messages, and what still arrives in the older chat is shown in the one that stays.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
const errors = [];
const s = Date.now(), aMail = `twa${s}@x.com`, bMail = `twb${s}@x.com`;
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const until = async (f, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const sign = async (ctx, mail) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(URL); await p.fill('input[type=email]', mail); await p.click('.devlogin button:has-text("Sign in")'); return p; };
const inside = async (p) => { await p.waitForSelector('.sidebar, .welcome', { timeout: 30000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const ctx = () => b.newContext({ viewport: { width: 1000, height: 760 } });
const start = async (p, mail) => { await p.click('button[title="New chat"]'); await p.fill('.modal input[name=who]', mail); await p.click('.modal button:has-text("Start")'); await p.waitForSelector('.chathead', { timeout: 30000 }); };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const sees = (p, t) => p.waitForSelector(`.msg .bubble:has-text("${t}")`, { timeout: 25000 }).then(() => true, () => false);
const rows = (p, t) => p.locator(`.convlist li.swiperow:has-text("${t}")`).count();
const directs = (p) => p.evaluate(() => [...window.capetown.conversations.values()].filter((c) => c.kind === 'direct').map((c) => ({ id: c.id, into: c.into, left: !!c.left, n: c.userIds.length })));
const settled = (p) => p.evaluate(() => window.capetown.reconcileAll().then(() => window.capetown.sync()));
let A, A2, B, B2;
try {
  const ca = await ctx();
  A = await inside(await sign(ca, aMail)); B = await inside(await sign(await ctx(), bMail));
  await start(A, bMail); await say(A, 'first from A');
  await B.click(`.convlist li:has-text("twa${s}")`); const acc = await B.waitForSelector('.request button:has-text("Accept")', { timeout: 4000 }).catch(() => null); if (acc) await acc.click();
  await say(B, 'first from B');
  check('one chat to begin with', (await sees(A, 'first from B')) && (await rows(A, `twb${s}`)) === 1);

  const bId = await A.evaluate(() => { const e = window.capetown, c = [...e.conversations.values()].find((x) => x.kind === 'direct'); return c.userIds.find((u) => u !== e.me.id); });
  await A.evaluate(async (u) => { const e = window.capetown; await e.setTimer([...e.conversations.values()].find((x) => x.kind === 'direct').id, 86400); await e.setVerified(u, true); }, bId);

  // A's app is closed. B's first phone is gone, the second one starts anew and writes.
  const old = (await directs(A))[0].id;
  // The server gives a chat free for a new one only when it is a little older; a real one is.
  sql(`UPDATE conversations SET created_at = created_at - interval '1 hour' WHERE id='${old}'`);
  await A.close();
  B2 = await sign(await ctx(), bMail);
  await B2.click('button:has-text("I lost my other devices")', { timeout: 20000 });
  await B2.click('button:has-text("Start a new identity")');
  await B2.waitForSelector('button:has-text("Start a new identity"):not([disabled])', { timeout: 90000 });
  if (await B2.$('h2:has-text("New identity requested")')) await B2.click('button:has-text("Start a new identity")');
  await inside(B2);
  await start(B2, aMail); await say(B2, 'from the new phone');
  await B.close();

  // A opens the app again.
  A = await ca.newPage(); A.on('pageerror', (e) => errors.push(e.message)); await A.goto(`${URL}/app`); await A.waitForSelector('.convlist li.swiperow', { timeout: 30000 });
  await until(async () => (await directs(A)).length === 2); await settled(A);
  await A.waitForTimeout(1500);
  check('a verified person with a new key: the two stay apart until I accept it', (await A.evaluate((u) => !!window.capetown.contacts.get(u).changedKey, bId)) && (await directs(A)).every((c) => !c.into));
  await A.evaluate((u) => window.capetown.acceptKeyChange(u), bId);
  await until(async () => (await directs(B2)).length === 2);
  console.log('A', JSON.stringify(await directs(A)), 'B', JSON.stringify(await directs(B2)));
  check('A sees one chat with B', await until(async () => (await rows(A, `twb${s}`)) === 1, 10000));
  check('B sees one chat with A', await until(async () => (await rows(B2, `twa${s}`)) === 1, 10000));
  await A.click(`.convlist li:has-text("twb${s}")`);
  check('it has the messages of both', (await sees(A, 'first from A')) && (await sees(A, 'first from B')) && (await sees(A, 'from the new phone')));
  const stay = (await directs(A)).find((c) => !c.into).id;
  check('both sides keep the same chat, the newer one', stay !== old && (await directs(B2)).find((c) => !c.into).id === stay);
  check('its timer is kept', (await A.evaluate((h) => window.capetown.conversations.get(h).timer?.secs, stay)) === 86400);
  await A.screenshot({ path: '/tmp/e2e/twin-after.png' });
  await say(A, 'answer from A'); check('an answer arrives', await sees(B2, 'answer from A'));

  // An app that has not joined them yet still writes into the older chat.
  await B2.evaluate((id) => window.capetown.sendWire(id, { t: 'text', id: crypto.randomUUID(), at: Date.now(), text: 'into the old one' }), old);
  check('a message sent into the older chat is shown too', await sees(A, 'into the old one'));
  const call = `tw${s}`;
  await B2.evaluate(([id, callId]) => window.capetown.sendWire(id, { t: 'call', id: crypto.randomUUID(), at: Date.now(), action: 'invite', callId, video: false }), [old, call]);
  check('a call from there rings in the chat that stays, and runs with the keys of the group it came from', await until(() => A.evaluate(([o, h, id]) => window.capetown.conversations.get(h).activeCall?.callId === id && window.capetown.callGroup(h, id) === o, [old, stay, call])));
  await A.evaluate(() => window.capetown.callGroups.clear());
  check('also after a restart while it rings', await A.evaluate(([o, h, id]) => window.capetown.callGroup(h, id) === o, [old, stay, call]));
  await B2.evaluate(([id, callId]) => window.capetown.sendWire(id, { t: 'call', id: crypto.randomUUID(), at: Date.now(), action: 'end', callId, video: false }), [old, call]);
  check('and stops', await until(() => A.evaluate((h) => !window.capetown.conversations.get(h).activeCall, stay)));
  // A pair left by an older version of the app: both listed, each with its own messages. It is joined at the start.
  await A.evaluate(async ([o, h]) => {
    const e = window.capetown, { putMessage } = await import('/src/lib/storage.ts');
    for (const m of await e.messages(h)) if (/^first from/.test(m.text ?? '')) await putMessage({ ...m, conv: o });
    const c = e.conversations.get(o); delete c.into; c.unread = 2; e.folders = [{ id: 'f1', name: 'Family', chats: [o] }];
    await e.saveConversations(); await (await import('/src/lib/storage.ts')).kvSet('folders', e.folders);
  }, [old, stay]);
  // ...and may delete one of the two rows it shows.
  await A.reload(); await A.waitForSelector('.convlist li.swiperow', { timeout: 30000 });
  await A.click(`.convlist li:has-text("twb${s}")`);
  check('its folder has the chat that stays', await until(() => A.evaluate((h) => window.capetown.folders[0]?.chats.join() === h, stay)));
  check('one chat with everything after a restart', (await rows(A, `twb${s}`)) === 1 && (await sees(A, 'first from A')) && (await sees(A, 'into the old one')));
  await B2.evaluate((id) => window.capetown.sendWire(id, { t: 'leave' }), stay);
  check('the other side drops the newer chat: the older one takes its place, with all messages', await until(async () => { const d = await directs(A); return d.find((c) => c.id === old && !c.into) && d.find((c) => c.id === stay)?.into === old; }));
  check('the open window follows', (await sees(A, 'first from B')) && (await sees(A, 'answer from A')) && (await rows(A, `twb${s}`)) === 1);

  // Deleting the chat removes both, and nothing comes back.
  await A.click(`.convlist li.swiperow:has-text("twb${s}")`, { button: 'right' }); await A.click('.rowmenu button[name=row-delete]'); await A.click('.goneask button[name=goneyes]');
  check('Delete removes the chat', await until(async () => (await rows(A, `twb${s}`)) === 0));
  await A.waitForTimeout(3000);
  check('and it stays away', (await directs(A)).filter((c) => !c.left).length === 0 || (await rows(A, `twb${s}`)) + (await rows(A, 'Waiting for contact')) === 0);
} catch (e) { ok = false; console.log('FAIL', e.message.split('\n').slice(0, 3).join(' | ')); await A?.screenshot({ path: '/tmp/e2e/twin-a.png' }).catch(() => {}); await B2?.screenshot({ path: '/tmp/e2e/twin-b.png' }).catch(() => {}); }
console.log('errors', errors); console.log(ok ? 'PASS' : 'FAIL');
await b.close(); process.exit(ok ? 0 : 1);
