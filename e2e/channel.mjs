// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Invite-only channels: only the owner and the admins the owner appointed post, and every device enforces it
// itself. Subscribers see a number, not each other. The list of admins counts only with the owner's signature.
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
const openCh = async (p, title = 'Harbour News') => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const sees = (p, text, timeout = 15000) => p.waitForSelector(`.msg .bubble:has-text("${text}")`, { timeout }).then(() => true, () => false);
// What a changed app could do: put a message straight into the encrypted group, past the screen.
const raw = (p, wire) => p.evaluate(async (wire) => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel || x.title === 'Plain Group'); await e.sendWire(c.id, { ...wire, id: crypto.randomUUID(), at: Date.now() }); }, wire);
try {
  const [A, B, C, D] = await Promise.all(['owner', 'bea', 'cal', 'dan'].map(mk));
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Channel")');
  await A.fill('.modal input[name=newtitle]', 'Harbour News'); await pick(A, ['bea', 'cal']);
  await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Harbour News'), null, { timeout: 20000 });
  check('the owner sees a channel with 3 subscribers', /Channel · 3 subscribers/.test(await A.textContent('.chathead .sub')));
  await A.fill('.composer textarea', 'First post from the owner'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await openCh(B); await openCh(C);
  check('subscribers receive the post', (await sees(B, 'First post from the owner')) && (await sees(C, 'First post from the owner')));
  check('a subscriber has no message field and no call buttons', !!(await B.$('.composer.channelbar')) && !(await B.$('.composer textarea')) && !(await B.$('button[title="Voice call"]')));
  check('the owner has no call buttons either', !(await A.$('button[title="Voice call"]')));

  // A subscriber's changed app posts anyway: every other device drops it
  await raw(B, { t: 'text', text: 'Sneaky post from a subscriber' });
  await A.fill('.composer textarea', 'Second post'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await sees(C, 'Second post');
  check('a post from a subscriber is dropped on the owner\'s device', !(await A.$('.msg .bubble:has-text("Sneaky post")')));
  check('and on another subscriber\'s device', !(await C.$('.msg .bubble:has-text("Sneaky post")')));

  // Subscribers see a number, the owner sees the list
  await C.click('.chathead .title'); await C.waitForSelector('.modal .channelnote');
  check('a subscriber sees the count and who runs the channel, not the others', /3 subscribers/.test(await C.textContent('.modal .channelnote')) && !(await C.textContent('.modal')).includes(`bea${s}`) && (await C.textContent('.modal .members')).includes(`owner${s}`));
  check('a subscriber\'s device did not ask the server about the others', await C.evaluate((n) => ![...globalThis.capetown.contacts.values()].some((x) => x.name?.includes(n)), `bea${s}`));
  check('the server answers with a number for a channel, not the subscribers', await C.evaluate(async () => { const r = await fetch(`http://${location.hostname}:8080/conversations`, { headers: { authorization: `Bearer ${globalThis.capetown.session.token}` } }).then((x) => x.json()).catch(() => null); const ch = r?.find((x) => x.channel); return !!ch && ch.userIds.length === 0 && ch.count === 3; }));
  check('a subscriber cannot add people or rename', !(await C.$('.modal input[name=who]')) && !(await C.$('.modal input[name=grouptitle]')));
  await C.screenshot({ path: '/mnt/project-files/capetown/redesign/channel-subscriber.png' }).catch(() => {});
  await C.click('.modal button[aria-label="Close"]');

  // A forged list of admins: signed by the subscriber, not by the owner
  await C.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); const base = { owner: c.channel.owner, admins: [e.me.id], v: Date.now() + 5000 };
    const text = `${c.id}:${base.owner}:${base.v}:${base.admins.join(',')}`; const sig = e.mls.signChannelCharter(text); let bin = ''; for (const x of sig) bin += String.fromCharCode(x);
    await e.sendWire(c.id, { t: 'channel', ...base, nonce: c.channel.nonce, by: e.session.deviceId, sig: btoa(bin) });
    // and one that names the subscriber as owner outright
    const own = { owner: e.me.id, admins: [], v: Date.now() + 6000 }; const sig2 = e.mls.signChannelCharter(`${c.id}:${own.owner}:${own.v}:`); bin = ''; for (const x of sig2) bin += String.fromCharCode(x);
    await e.sendWire(c.id, { t: 'channel', ...own, nonce: c.channel.nonce, by: e.session.deviceId, sig: btoa(bin) }); });
  await raw(C, { t: 'text', text: 'Post after the forged list' });
  await A.fill('.composer textarea', 'Third post'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await sees(B, 'Third post');
  check('a list of admins not signed by the owner changes nothing', !(await A.$('.msg .bubble:has-text("forged list")')) && !(await B.$('.msg .bubble:has-text("forged list")')) && (await B.evaluate(() => [...globalThis.capetown.conversations.values()].find((x) => x.isChannel).channel.admins.length)) === 0);

  // The owner appoints an admin
  await A.click('.chathead .title'); await A.waitForSelector('.modal .members');
  await A.screenshot({ path: '/mnt/project-files/capetown/redesign/channel-owner.png' }).catch(() => {});
  await A.click(`.modal .members li:has-text("bea${s}") button[name=toggleadmin]`);
  await A.waitForSelector(`.modal .members li:has-text("bea${s}") .tag:has-text("admin")`);
  await B.waitForSelector('.composer textarea', { timeout: 15000 });
  check('the appointed admin gets the message field', true);
  await B.fill('.composer textarea', 'Post from the new admin'); await B.waitForTimeout(100); await B.keyboard.press('Enter');
  check('an admin\'s post reaches everyone', (await sees(A, 'Post from the new admin')) && (await sees(C, 'Post from the new admin')));

  // The admin invites someone: the newcomer learns who may post and sees later posts only
  await B.click('.chathead .title'); await B.waitForSelector('.modal input[name=who]'); await pick(B, ['dan']); await B.click('.modal button[name=addpeople]');
  await D.waitForSelector('.convlist li:has-text("Harbour News")', { timeout: 20000 }); await openCh(D);
  await D.waitForFunction(() => [...globalThis.capetown.conversations.values()].find((x) => x.isChannel)?.channel, null, { timeout: 15000 });
  await B.click('.modal button[aria-label="Close"]').catch(() => {});
  await A.click('.modal button[aria-label="Close"]').catch(() => {});
  await A.fill('.composer textarea', 'Welcome, newcomer'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  check('a newcomer gets the owner-signed list and the next posts', (await sees(D, 'Welcome, newcomer')) && !(await D.$('.msg .bubble:has-text("First post")')));
  check('the newcomer cannot post', !!(await D.$('.composer.channelbar')));
  await raw(D, { t: 'text', text: 'Newcomer tries' });

  // Reactions are open to subscribers; removing the admin takes the field away again
  await C.click('.msg .bubble:has-text("Welcome, newcomer")', { button: 'right' }); await C.click('.reactbar button >> nth=0');
  await A.waitForSelector('.msg:has-text("Welcome, newcomer") .reactions button', { timeout: 15000 });
  check('a subscriber can react', true);
  // The list as it is now, with bea as an admin: kept to be passed on again once it is out of date.
  await B.evaluate(() => { const c = [...globalThis.capetown.conversations.values()].find((x) => x.isChannel); globalThis.__old = { ...c.channel }; });
  await A.click('.chathead .title'); await A.click(`.modal .members li:has-text("bea${s}") button[name=toggleadmin]`);
  await B.waitForSelector('.composer.channelbar', { timeout: 15000 });
  // Count who answers the replayed old list: the owner does at once, subscribers wait and then see no need
  const counts = await Promise.all([A, C, D].map((p) => p.evaluate(() => { const e = globalThis.capetown; globalThis.__relays = 0; e.charterRelayed.clear(); /* the owner answered the newcomer's arrival moments ago; its 30 s pause is not what this step measures */ const orig = e.relayCharter.bind(e); e.relayCharter = (...a) => { globalThis.__relays++; return orig(...a); }; return 0; })));
  await B.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.isChannel); e.charterRelayed.clear(); await e.sendWire(c.id, { t: 'channel', ...globalThis.__old }); });
  await A.waitForFunction(() => globalThis.__relays >= 1, null, { timeout: 15000 });
  await C.waitForTimeout(3000);
  const answers = await Promise.all([A, C, D].map((p) => p.evaluate(() => globalThis.__relays)));
  // The owner may also be sending the list for the admin change of a moment ago: one or two from the owner, none from the others.
  check(`one replay is answered promptly by the owner only (${answers.join(', ')})`, answers[0] >= 1 && answers[0] <= 2 && answers[1] === 0 && answers[2] === 0 && counts.length === 3);
  await raw(B, { t: 'text', text: 'Former admin tries' });
  await A.click('.modal button[aria-label="Close"]');
  await A.fill('.composer textarea', 'Last post'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await sees(C, 'Last post');
  check('a removed admin can no longer post, also after passing the old list on again', !(await C.$('.msg .bubble:has-text("Former admin tries")')) && !(await A.$('.msg .bubble:has-text("Newcomer tries")')));

  // An ordinary group can never be turned into a channel
  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', 'Plain Group'); await pick(A, ['cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction(() => document.querySelector('.chathead .title')?.textContent.includes('Plain Group'), null, { timeout: 20000 });
  await C.waitForSelector('.convlist li:has-text("Plain Group")', { timeout: 20000 });
  await A.evaluate(async () => { const e = globalThis.capetown; const c = [...e.conversations.values()].find((x) => x.title === 'Plain Group'); const base = { owner: e.me.id, admins: [], v: Date.now() };
    const sig = e.mls.signChannelCharter(`${c.id}:${base.owner}:${base.v}:`); let bin = ''; for (const x of sig) bin += String.fromCharCode(x);
    await e.sendWire(c.id, { t: 'channel', ...base, nonce: 'AAAAAAAAAAAAAAAAAAAAAA==', by: e.session.deviceId, sig: btoa(bin) }); });
  await openCh(C, 'Plain Group'); await C.fill('.composer textarea', 'Still a group'); await C.waitForTimeout(100); await C.keyboard.press('Enter');
  check('a group stays a group', (await sees(A, 'Still a group')) && !(await C.evaluate(() => [...globalThis.capetown.conversations.values()].find((x) => x.title === 'Plain Group').isChannel)));
  console.log(ok ? 'PASS' : 'FAIL (see checks)');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); for (const [i, c] of b.contexts().entries()) await c.pages()[0]?.screenshot({ path: `/tmp/e2e/channel-fail-${i}.png` }); }
console.log('errors', errors);
await b.close();
