// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// A device that shows a chat must be in it: a new device is added to all chats (more than ten), and a device that
// missed being taken out of a chat is added again by another device of the same person.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); return p; };
const first = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.sidebar, .welcome', { timeout: 20000 }); if (await p.$('.welcome')) await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); };
const pending = async (p, email) => { await p.fill('input[type=email]', email); await p.click('.devlogin button:has-text("Sign in")'); await p.click('text=Link to my other device'); return (await p.textContent('.linkcode', { timeout: 15000 })).trim(); };
const say = async (p, t) => { await p.fill('.composer textarea', t); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.bubble:has-text("${t}")`); };
const devices = async (p) => { await p.click('button[title="Menu"]'); await p.click('.menu button:has-text("Settings")'); await p.click('.settings >> text=Devices'); await p.waitForSelector('.item:has-text("this device")'); };
const sql = (q) => execSync(`sudo -u postgres psql -d capetown -tAc "${q}"`).toString().trim();
try {
  const A1 = await page();
  await first(A1, `ra${s}@x.com`);
  // Fourteen chats: more than the hourly number of key packages one account may take of somebody else's device.
  const ids = await A1.evaluate(async () => { const out = []; for (let i = 0; i < 13; i++) out.push(await window.capetown.createConversation('group', [], `Room ${i + 1}`)); out.push(await window.capetown.createConversation('group', [], 'Harbour Notes', true)); return out; });
  const A2 = await page();
  const code = await pending(A2, `ra${s}@x.com`);
  await A1.waitForSelector('.modal.approve', { timeout: 15000 }); await A1.fill('.modal.approve input', code); await A1.click('.modal.approve button:has-text("Approve")');
  await A2.waitForSelector('.sidebar', { timeout: 30000 });
  const inAll = (p) => p.waitForFunction((ids) => ids.every((id) => { const e = window.capetown, c = e.conversations.get(id); return c && !e.isOutside(c); }), ids, { timeout: 60000 }).then(() => true, () => false);
  check('the new device is in all 14 chats, the channel too', await inAll(A2));
  const serverRows = async (p) => (await p.evaluate(async () => { const r = await fetch('http://localhost:8080/conversations', { headers: { authorization: `Bearer ${window.capetown.session.token}` } }); return (await r.json()).map((x) => x.id); }));
  const rows = (await serverRows(A2)).filter((id) => ids.includes(id)).length;
  if (rows !== 14) console.log('DEBUG', rows, JSON.stringify(await A2.evaluate((ids) => ids.map((id) => { const e = window.capetown, c = e.conversations.get(id); return [c.title, !!c.left, !!c.evicted, !!c.outside, e.mls.hasGroup(id)]; }), ids)), sql(`SELECT count(*) FROM conversation_devices WHERE device_id='${await A2.evaluate(() => window.capetown.session.deviceId)}'`));
  check('and the server delivers all of them to it', rows === 14);
  await A2.click('.convlist li:has-text("Harbour Notes")'); await say(A2, 'posted from the second device');
  await A1.click('.convlist li:has-text("Harbour Notes")'); await A1.waitForSelector('.bubble:has-text("posted from the second device")', { timeout: 20000 });
  check('the owner posts in the channel from the new device', true);

  // The second device misses being taken out of a chat: it keeps a dead group and the server refuses it.
  const dev2 = await A2.evaluate(() => window.capetown.session.deviceId), room = ids[0];
  await A2.context().setOffline(true);
  await A1.evaluate(async ([room, dev2]) => { const e = window.capetown; const ident = `${e.me.id}:${dev2}`; await e.commit(room, () => ({ commit: e.mls.removeMembers(room, [ident]), removeDevices: [dev2] })); }, [room, dev2]);
  sql(`DELETE FROM inbox WHERE device_id='${dev2}' AND conversation_id='${room}'`);
  await A2.context().setOffline(false);
  await A2.click('.convlist li:has-text("Room 1"):not(:has-text("Room 1"+"0"))').catch(() => {});
  await A2.evaluate((room) => window.dispatchEvent(new CustomEvent('capetown-open', { detail: room })), room).catch(() => {});
  const err = await A2.evaluate(async (room) => { try { await window.capetown.sendText(room, 'am I in?'); return 'sent'; } catch (e) { return e.message; } }, room);
  check('sending from the device that is out gives plain words, not "not a member"', /not in this chat yet/.test(err) && !/not a member/i.test(err));
  check('the chat is marked as waiting on that device', await A2.evaluate((room) => window.capetown.isOutside(window.capetown.conversations.get(room)), room));
  // It asks its other device, which adds it again; the dead group is replaced.
  const back = await A2.waitForFunction((room) => { const e = window.capetown; return !e.isOutside(e.conversations.get(room)); }, room, { timeout: 60000 }).then(() => true, () => false);
  check('the other device adds it again by itself', back);
  const again = await A2.evaluate(async (room) => { try { await window.capetown.sendText(room, 'back in the room'); return 'sent'; } catch (e) { return e.message; } }, room);
  check('and it can send again', again === 'sent');
  check('the first device receives that message', await A1.evaluate(async (room) => { for (let i = 0; i < 40; i++) { if ((await window.capetown.messages(room)).some((m) => m.text === 'back in the room')) return true; await new Promise((r) => setTimeout(r, 500)); } return false; }, room));
  // A Welcome alone is not enough: without the word of my own device the dead group is not replaced.
  const room2 = ids[1];
  await A1.evaluate(() => { const e = window.capetown; e.__send = e.sendWire; e.sendWire = (c, w, q) => (w.t === 'rejoined' ? Promise.resolve() : e.__send.call(e, c, w, q)); });
  await A2.context().setOffline(true);
  await A1.evaluate(async ([room, dev2]) => { const e = window.capetown; const ident = `${e.me.id}:${dev2}`; await e.commit(room, () => ({ commit: e.mls.removeMembers(room, [ident]), removeDevices: [dev2] })); }, [room2, dev2]);
  sql(`DELETE FROM inbox WHERE device_id='${dev2}' AND conversation_id='${room2}'`);
  await A2.context().setOffline(false);
  await A2.evaluate((room) => window.capetown.sendText(room, 'hello?').catch(() => {}), room2);
  await A1.waitForFunction(([room, dev2]) => window.capetown.mls.members(room).some((m) => m.identity.endsWith(dev2)), [room2, dev2], { timeout: 30000 });
  await A2.waitForTimeout(3000);
  check('a Welcome without the word of my own device changes nothing', await A2.evaluate((room) => { const e = window.capetown; return e.isOutside(e.conversations.get(room)) && e.conversations.get(room).outside === true; }, room2));
  await A1.evaluate(() => { const e = window.capetown; e.sendWire = e.__send; e.helpedAt.clear(); });
  await A2.evaluate(() => { const e = window.capetown; e.outsideAsked.clear(); return e.checkMembership(true); });
  check('with it, the device is back', await A2.waitForFunction((room) => { const e = window.capetown; return !e.isOutside(e.conversations.get(room)); }, room2, { timeout: 60000 }).then(() => true, () => false));
  check('and sends', (await A2.evaluate(async (room) => { try { await window.capetown.sendText(room, 'second room works'); return 'sent'; } catch (e) { return e.message; } }, room2)) === 'sent');
  // A Welcome from strangers must not replace a chat's group just because the server says "not a member".
  check('a chat I left myself does not ask to come back', await A2.evaluate(async () => { const e = window.capetown; const id = await e.createConversation('group', [], 'Gone'); await e.leave(id); await e.checkMembership(true); const c = e.conversations.get(id); return !c || (c.left === true && !e.isOutside(c)); }));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/rejoin-fail-${i}.png` }).catch(() => {}); }
console.log('errors', errors);
await b.close();
