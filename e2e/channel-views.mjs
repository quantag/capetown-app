// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Channel views: the owner and the admins see on every post how many subscribers have viewed it, and who.
// The server hands a view to the devices of the owner and admins only: no other subscriber's device ever gets it,
// in a private channel and in a public one. Someone who switched views off in Settings sends nothing.
// With a server that cannot do that, a view travels to the whole channel, so it is sent only in a private channel
// of up to 20 people that was never public, and only by someone who shows everyone when they are online.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name) => { const p = await (await b.newContext({ viewport: { width: 1000, height: 760 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const openCh = async (p, title = 'Tide Table') => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const post = async (p, text) => { await p.fill('.composer textarea', text); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForSelector(`.msg .bubble:has-text("${text}")`); };
const sees = (p, text, timeout = 15000) => p.waitForSelector(`.msg .bubble:has-text("${text}")`, { timeout }).then(() => true, () => false);
// The number beside the eye on a post, or null when the post has no eye.
const views = (p, text) => p.evaluate((t) => { const m = [...document.querySelectorAll('.msg .bubble')].find((x) => x.textContent.includes(t)); const v = m?.querySelector('.foot .views'); return v ? Number(v.textContent.trim()) : null; }, text);
const viewsBecome = (p, text, n, timeout = 15000) => p.waitForFunction(([t, n]) => { const m = [...document.querySelectorAll('.msg .bubble')].find((x) => x.textContent.includes(t)); return Number(m?.querySelector('.foot .views')?.textContent.trim()) === n; }, [text, n], { timeout }).then(() => true, () => false);
const openViews = async (p, text) => { await p.click(`.msg .bubble:has-text("${text}") .foot .views`); await p.waitForSelector('.modal .viewsnote'); return p.textContent('.modal'); };
// Notes every wire this device is handed from others, to prove what the server did not deliver.
const watchWires = (p) => p.evaluate(() => { const e = globalThis.capetown; const o = e.applyWire.bind(e); globalThis.__wires = []; e.applyWire = async (conv, from, w, at) => { if (from !== e.myIdentity) globalThis.__wires.push(w.t); return o(conv, from, w, at); }; });
const wires = (p) => p.evaluate(() => globalThis.__wires);
const API = (p, path, body) => p.evaluate(async ([path, body]) => (await fetch(`http://${location.hostname}:8080${path}`, { method: 'POST', headers: { authorization: `Bearer ${globalThis.capetown.session.token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status, [path, body]);
// The dev sign-in makes private profiles, which show their online status to contacts only: such a person is asked once.
const okViews = async (p) => { await p.click('.viewsnotice button[name=viewsok]'); await p.waitForSelector('.viewsnotice', { state: 'detached' }); };
const closeModal = (p) => p.click('.modal button[aria-label="Close"]');
try {
  const [A, B, C, D, E, F] = await Promise.all(['owner', 'bea', 'cal', 'dan', 'eve', 'fay'].map(mk));
  await watchWires(C);
  await E.evaluate(() => globalThis.capetown.setShareViews(false));
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', 'Tide Table'); await pick(A, ['bea', 'cal', 'dan', 'eve']);
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Tide Table'), null, { timeout: 20000 });
  await post(A, 'High water at six');
  check('the owner sees an eye with 0 on a new post', await viewsBecome(A, 'High water at six', 0));
  let text = await openViews(A, 'High water at six');
  check('with nobody yet, the list says so', /Nobody has viewed this post yet/.test(text));
  await closeModal(A);

  // One subscriber opens the channel
  await B.waitForSelector('.convlist li:has-text("Tide Table")', { timeout: 20000 }); await C.waitForSelector('.convlist li:has-text("Tide Table")', { timeout: 20000 }); await D.waitForSelector('.convlist li:has-text("Tide Table")', { timeout: 20000 });
  await openCh(B); await sees(B, 'High water at six');
  // Someone who does not show everyone when they are online is asked first, and nothing goes out before the answer
  await B.waitForSelector('.viewsnotice');
  check('the line says what the owner sees and that nothing was sent', /see that you have viewed its posts, and when.*Nothing has been sent yet/.test(await B.textContent('.viewsnotice')));
  await B.waitForTimeout(1500);
  check('no view is sent before the answer', (await views(A, 'High water at six')) === 0);
  await B.screenshot({ path: '/mnt/project-files/capetown/redesign/channel-views-notice.png' }).catch(() => {});
  await okViews(B);
  check('the owner sees 1 view after one subscriber opened the channel and let it stand', await viewsBecome(A, 'High water at six', 1));
  text = await openViews(A, 'High water at six');
  check('the list names who viewed, and nobody else', text.includes(`bea${s}`) && !text.includes(`cal${s}`) && !text.includes(`dan${s}`) && /Viewed by 1/.test(text));
  check('the list says it is for the owner and admins only', /Only the owner and admins get this list/.test(text));
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/channel-views-list.png' }).catch(() => {});
  await closeModal(A);

  // A second one
  await openCh(C); await sees(C, 'High water at six'); await okViews(C);
  check('the line is shown once: not again after a reload of the choice', !(await C.$('.viewsnotice')));
  check('2 views after the second subscriber', await viewsBecome(A, 'High water at six', 2));
  check('a subscriber sees no eye and no number', (await views(B, 'High water at six')) === null && (await views(C, 'High water at six')) === null);
  check('a subscriber\'s device kept nothing about who viewed', await C.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); const ms = await e.messages(c.id); return ms.length > 0 && ms.every((m) => !m.readBy.length && !m.readAt); }) === true);
  await C.click('.chathead .title'); await C.waitForSelector('.modal .channelnote');
  check('a subscriber is told that the owner and admins see who viewed', /the owner and admins are told that you have viewed its posts\. Nobody else in the channel is/.test(await C.textContent('.modal .channelnote')));
  await closeModal(C);

  // Someone who switched views off in Settings: nothing is sent, and the channel page says so
  await E.waitForSelector('.convlist li:has-text("Tide Table")', { timeout: 20000 });
  await openCh(E); await sees(E, 'High water at six');
  await E.click('.chathead .title'); await E.waitForSelector('.modal .channelnote');
  check('someone who switched views off is told that nothing is sent', /Your views of posts are not sent: you switched that off/.test(await E.textContent('.modal .channelnote')));
  await closeModal(E);
  await E.waitForTimeout(1500);
  check('and is not counted', (await views(A, 'High water at six')) === 2);

  // A second post while both have the channel open: both views arrive, the third subscriber still counts for nothing
  await post(A, 'Low water at noon');
  await sees(B, 'Low water at noon'); await sees(C, 'Low water at noon');
  check('a post read with the channel open is counted', await viewsBecome(A, 'Low water at noon', 2));
  check('someone who has not opened the channel is not counted', (await views(A, 'High water at six')) === 2);

  // The owner appoints an admin: the admin sees views from then on
  await A.click('.chathead .title'); await A.waitForSelector('.modal .members');
  await A.click(`.modal .members li:has-text("bea${s}") button[name=toggleadmin]`);
  await A.waitForSelector(`.modal .members li:has-text("bea${s}") .tag:has-text("admin")`);
  check('the owner\'s channel page explains the eye', /The eye on a post shows who has viewed it/.test(await A.textContent('.modal .channelnote')));
  await closeModal(A);
  await B.waitForSelector('.composer textarea', { timeout: 15000 });
  await post(A, 'Storm warning');
  await sees(C, 'Storm warning');
  check('the admin sees an eye on posts', await viewsBecome(B, 'Storm warning', 1));
  text = await openViews(B, 'Storm warning');
  await B.waitForSelector(`.modal .viewlist:has-text("cal${s}")`, { timeout: 10000 }).catch(() => {}); text = await B.textContent('.modal');
  check('the admin sees who viewed', text.includes(`cal${s}`) && !text.includes(`dan${s}`));
  await closeModal(B);
  check('the owner counts the admin and the subscriber', await viewsBecome(A, 'Storm warning', 2));

  // The last subscriber opens the channel: every post up to now gets the view
  // This one shows everyone when they are online: no question, the view goes out at once
  await D.evaluate(async () => { const e = globalThis.capetown; await e.setPrivacy({ ...e.privacy, lastSeen: 'everyone' }); });
  await openCh(D); await sees(D, 'Storm warning');
  check('someone who shows everyone when they are online is not asked', !(await D.$('.viewsnotice')));
  check('opening the channel counts as a view of all posts so far', (await viewsBecome(A, 'High water at six', 3)) && (await viewsBecome(A, 'Storm warning', 3)));

  // What the other subscriber's device was handed all this time: posts, but not one view
  const got = await wires(C);
  check('another subscriber\'s device was handed the posts', got.includes('text'));
  check('and never a view, from anyone', !got.includes('read'));

  // The server's rules for a message for those who run the channel
  const chId = await D.evaluate(() => [...globalThis.capetown.conversations.values()].find((x) => x.isChannel).id);
  check('such a message may not be large', (await API(D, `/conversations/${chId}/messages`, { epoch: 0, staff: true, payload: 'A'.repeat(2000) })) === 413);
  check('someone who is not in the channel cannot send one', (await API(F, `/conversations/${chId}/messages`, { epoch: 0, staff: true, payload: 'AAAA' })) === 403);

  // With a server that cannot hand a view to owner and admins only, it goes to the whole channel: then only in a
  // small channel that was never public, and only from someone who shows everyone when they are online
  check('older server: nothing is sent by someone who shows their online status to contacts only', await C.evaluate(() => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); const was = e.config.staffSend; e.config.staffSend = false; const how = e.viewsHow(c); e.config.staffSend = was; return how === null && e.viewsHow(c) === 'staff'; }));
  check('older server: no views in a channel that was public, or of more than 20 people', await A.evaluate(() => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); const was = e.config.staffSend; e.config.staffSend = false; const small = e.viewsCounted(c); c.guarded = true; const pub = e.viewsCounted(c); c.guarded = false; const ids = c.userIds; c.userIds = [...ids, ...Array.from({ length: 20 }, (_, i) => `x${i}`)]; const big = e.viewsCounted(c); c.userIds = ids; e.config.staffSend = was; return small && !pub && !big; }));

  // A public channel counts views the same way
  await A.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); await e.setChannelPublic(c.id, true, 'Tides of the bay'); });
  await post(A, 'Now open to all');
  await sees(D, 'Now open to all'); await sees(C, 'Now open to all');
  check('views are counted in a public channel', await viewsBecome(A, 'Now open to all', 3));
  check('still no view reached the other subscriber\'s device', !(await wires(C)).includes('read'));

  // A phone-sized window
  await A.setViewportSize({ width: 390, height: 780 });
  await A.waitForTimeout(300);
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/channel-views-phone.png' }).catch(() => {});
  await A.setViewportSize({ width: 1000, height: 760 });

  // An ordinary group keeps its ticks and gets no eye
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', 'Deck Hands'); await pick(A, ['bea']);
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Deck Hands'), null, { timeout: 20000 });
  await post(A, 'Ropes are coiled');
  await A.waitForSelector('.msg .bubble:has-text("Ropes are coiled") .foot .ticks:not(.pendingtick)');
  check('a group message has no eye', (await views(A, 'Ropes are coiled')) === null);
  check('no page errors', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.error(e); ok = false; }
await b.close();
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
