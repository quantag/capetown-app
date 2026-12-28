// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The room of a game between people: a chat and a voice call for those who are in the game, and for nobody else.
// In a race (three in a group, two of them race) and at a chess board. Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/game-talk';
try { mkdirSync(SHOTS, { recursive: true }); } catch { /* no such folder on this machine */ }
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now();
const mk = async (name, size = { width: 1000, height: 900 }) => { const p = await (await b.newContext({ viewport: size, permissions: ['microphone'] })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const apps = async (p) => { if (await p.$('.apps')) return; await p.click('button[title="Menu"]'); await p.click('.menu button[name=menuapps]'); await p.click('button[name=folder-games]').then(() => p.click('button[name=sub-all]')); await p.waitForSelector('.apps'); };
const net = (p, st, timeout = 20000) => p.waitForFunction((x) => document.querySelector('.buggies')?.dataset.net === x, st, { timeout }).then(() => true, () => false);
const talk = (p, key, v, timeout = 20000) => p.waitForFunction(([k, x]) => document.querySelector('.gtalk')?.dataset[k] === x, [key, String(v)], { timeout }).then(() => true, () => false);
const lines = (p) => p.$$eval('.gtalk .gtlist p:not(.muted)', (els) => els.map((e) => e.textContent));
const say = async (p, text) => { if (!(await p.$('.gtalk input[name=talk-text]'))) await p.click('.gtalk button[name=talk-toggle]'); await p.fill('.gtalk input[name=talk-text]', text); await p.press('.gtalk input[name=talk-text]', 'Enter'); };
const GR = 'Pit Lane';
try {
  var A = await mk('ann'), B = await mk('bea'), C = await mk('cal');
  const unit = await A.evaluate(async () => {
    const r = await import('/src/lib/games/race.ts');
    const back = (m) => r.unpackRoom(new TextEncoder().encode(JSON.stringify(m)));
    return {
      say: back({ k: 'say', text: '  go\n go  ' })?.text === 'go go' && r.unpackRoom(r.packRoom({ k: 'say', text: 'привет' }))?.text === 'привет',
      long: [...back({ k: 'say', text: 'я'.repeat(400) }).text].length === r.SAY_MAX && r.packRoom({ k: 'say', text: 'я'.repeat(r.SAY_MAX) }).length <= r.MAX_PACKET,
      marks: back({ k: 'say', text: 'a\u202eb\u0007c' })?.text === 'a b c',
      voice: back({ k: 'voice', on: true })?.on === true && back({ k: 'voice', on: false })?.on === false,
      bad: [{ k: 'say' }, { k: 'say', text: '   ' }, { k: 'say', text: 5 }, { k: 'say', text: 'x'.repeat(5000) }, { k: 'voice' }, { k: 'voice', on: 1 }, { k: 'other', text: 'x' }, null, 'x', 5].every((m) => back(m) === undefined) && r.unpackRoom(new Uint8Array([1, 2, 3])) === undefined,
      apart: r.unpackMsg(r.packRoom({ k: 'say', text: 'x' })) === undefined && r.unpackRoom(r.packMsg({ k: 'hello', at: Date.now() })) === undefined,
    };
  });
  check('a line comes back as written, without line breaks and spare spaces', unit.say);
  check('a line is cut to its longest length and fits a packet in any alphabet', unit.long);
  check('marks that turn the writing round, and control signs, are taken out', unit.marks);
  check('going on voice and off it are read', unit.voice);
  check('anything else is refused', unit.bad);
  check('a line of chat is no race message, and the other way round', unit.apart);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  // A starts a race in the group, B joins; C stays in the chat.
  await apps(A);
  await A.click('.apps button[name=app-buggies]'); await A.waitForSelector('.buggies canvas');
  await A.click('.buggies button[name=bg-race]'); await A.waitForSelector('[data-racestart]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the starter waits at the line', await net(A, 'lobby'));
  check('alone at the line: the strip says so, and the call button is there', (await talk(A, 'people', 1)) && /Nobody else is at the line yet/.test(await A.textContent('.gtalk [data-talkwho]')) && /Start a call/.test(await A.textContent('.gtalk button[name=talk-voice]')));
  await B.waitForSelector('.card2.race[data-race=open] button[name=racejoin]', { timeout: 15000 });
  await B.click('.card2.race button[name=racejoin]');
  check('the second one is at the line', await net(B, 'lobby'));
  // The name of somebody with a private profile arrives a moment after they step to the line.
  for (const [p, n] of [[A, `bea${s}`], [B, `ann${s}`]]) await p.waitForFunction((t) => document.querySelector('.gtalk [data-talkwho]')?.textContent === t, `Here: You, ${n}`, { timeout: 5000 }).catch(() => {});
  check('both see who is here', (await talk(A, 'people', 2)) && (await talk(B, 'people', 2)) && (await A.textContent('.gtalk [data-talkwho]')) === `Here: You, bea${s}` && (await B.textContent('.gtalk [data-talkwho]')) === `Here: You, ann${s}`);
  check('the chat is folded at first', (await A.getAttribute('.gtalk', 'data-talk')) === 'folded' && !(await A.$('.gtalk .gtlist')));

  // The chat.
  await say(A, 'ready? три, два, один');
  check('my line stands in my chat', (await lines(A)).join('|') === 'You ready? три, два, один');
  await B.waitForSelector('.gtalk [data-talkflash]', { timeout: 10000 }).catch(() => {});
  check('the other one sees it at once, with the chat folded, and a number on the button', new RegExp(`ann${s}: ready\\? три`).test((await B.textContent('.gtalk [data-talkflash]').catch(() => '')) ?? '') && (await B.textContent('.gtalk [data-unread]')) === '1');
  await shot(B, 'race-lobby-line');
  await say(B, 'go!');
  check('opened, the chat has both lines and the number is gone', (await lines(B)).join('|') === `ann${s} ready? три, два, один|You go!` && !(await B.$('.gtalk [data-unread]')));
  await A.waitForFunction(() => document.querySelectorAll('.gtalk .gtlist p:not(.muted)').length === 2, null, { timeout: 10000 }).catch(() => {});
  check('and the answer arrives', (await lines(A))[1] === `bea${s} go!`);
  check('typing in the chat does not drive the car', await A.evaluate(() => document.activeElement?.getAttribute('name') === 'talk-text'));
  check('who is in the chat but not in the game gets none of it', await C.evaluate(() => !/ready\?|go!/.test(document.querySelector('.messages, .chat, main')?.textContent ?? document.body.textContent)));
  check('nothing of it is stored in the chat', await A.evaluate(async () => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === 'Pit Lane'); return !/ready\?/.test(JSON.stringify(c.last ?? '') + (c.preview ?? '')); }));

  // What the room refuses: a flood, and somebody I blocked.
  const guard = await A.evaluate(() => {
    const r = window.__buggiesRace.room, e = globalThis.capetown, other = r.people()[1].id, n0 = r.lines.length;
    let rings = 0; const was = r.onRing; r.onRing = () => { rings++; };
    for (let i = 0; i < 40; i++) r.handle(other, { k: 'voice', on: i % 2 === 0 });
    const flood = r.lines.length === n0 && rings === 1;
    r.seen.clear(); r.onVoice.clear();
    for (let i = 0; i < 40; i++) r.handle(other, { k: 'say', text: 'spam' });
    const cut = r.lines.length - n0;
    r.lines.splice(n0); r.unread = 0; r.seen.clear();
    e.blocked.add(other.split(':')[0]);
    r.handle(other, { k: 'say', text: 'hidden' }); r.handle(other, { k: 'voice', on: true });
    const blocked = r.lines.length === n0 && r.onVoice.size === 0;
    e.blocked.delete(other.split(':')[0]);
    r.handle('stranger:device', { k: 'say', text: 'who' });
    const stranger = r.lines.length === n0;
    r.onRing = was; r.seen.clear();
    return { flood, cut, blocked, stranger };
  });
  check('going on and off voice without end rings once', guard.flood);
  check('a flood of lines is cut short', guard.cut > 0 && guard.cut <= 6);
  check('somebody I blocked is not shown: no line, no call', guard.blocked);
  check('nor somebody who is not in the room', guard.stranger);

  // The voice call.
  await A.click('.gtalk button[name=talk-voice]');
  check('the caller is on voice, alone so far', (await talk(A, 'voice', 'on')) && /waiting for the others/.test(await A.textContent('.gtalk [data-talkvoice]')));
  check('the other one sees who is on the call and a button to join; nothing joined by itself', (await talk(B, 'onvoice', 1)) && (await B.getAttribute('.gtalk', 'data-voice')) === 'off' && /Join the call/.test(await B.textContent('.gtalk button[name=talk-voice]')) && new RegExp(`ann${s} is on a voice call`).test(await B.textContent('.gtalk [data-talkvoice]')));
  await shot(B, 'race-lobby-call');
  await B.click('.gtalk button[name=talk-voice]');
  check('both are on the call', (await talk(B, 'voice', 'on')) && (await talk(A, 'onvoice', 2)) && (await talk(B, 'onvoice', 2)));
  const hears = (p) => p.waitForFunction(() => { const a = document.querySelector('.gtalk audio'); return !!a?.srcObject && a.srcObject.getAudioTracks().length === 1; }, null, { timeout: 20000 }).then(() => true, () => false);
  check('each hears the other', (await hears(A)) && (await hears(B)));
  check('the call is end-to-end encrypted with the chat\'s key', await A.evaluate(() => { const st = window.__buggiesRace.room.voice; return st.room.isE2EEEnabled && st.crypto().on && /^game-[0-9a-f]{16}$/.test(st.callId); }));
  check('it rings nowhere: the chat has no call and the third one no ringing', await C.evaluate(() => { const e = globalThis.capetown, c = [...e.conversations.values()].find((x) => x.title === 'Pit Lane'); return !c.activeCall && !document.querySelector('.incoming'); }));
  await A.click('.gtalk button[name=talk-mute]');
  check('the microphone can be turned off', (await talk(A, 'voice', 'muted')) && (await A.evaluate(() => !window.__buggiesRace.room.voice.room.localParticipant.isMicrophoneEnabled)));
  await A.click('.gtalk button[name=talk-mute]');
  check('and on again', (await talk(A, 'voice', 'on')) && (await A.evaluate(() => window.__buggiesRace.room.voice.room.localParticipant.isMicrophoneEnabled)));
  await shot(A, 'race-lobby-voice');

  // The race itself: the strip stays, the chat and the call go on.
  await A.click('.buggies button[name=bg-start]');
  check('the race starts with the call running', (await net(A, 'race')) && (await net(B, 'race')) && (await talk(A, 'onvoice', 2)) && (await talk(B, 'voice', 'on')));
  await say(B, 'see you at the finish');
  await A.waitForFunction(() => document.querySelectorAll('.gtalk .gtlist p:not(.muted)').length === 3, null, { timeout: 10000 }).catch(() => {});
  check('a line written during the race arrives', (await lines(A))[2] === `bea${s} see you at the finish`);
  await shot(A, 'race-running-talk');

  // An ordinary call takes the microphone: the game's voice lets go.
  check('the game\'s voice does not start during an ordinary call, and gives way to one', await B.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes('/src/lib/call.ts')) ?? '/src/lib/call.ts'); for (const f of [...m.beforeCall]) f(); return m.callsRunning() === 0; }) && (await talk(B, 'voice', 'off')) && (await talk(A, 'onvoice', 1)));
  await B.click('.gtalk button[name=talk-voice]');
  check('joining again works', (await talk(B, 'voice', 'on')) && (await talk(A, 'onvoice', 2)));
  await B.click('.gtalk button[name=talk-hang]');
  check('leaving the call is seen by the other', (await talk(B, 'voice', 'off')) && (await talk(A, 'onvoice', 1)));
  // Who closes the game is gone from the room, and so are the lines.
  await B.click('.buggies header button[aria-label="Close"], .buggies header button[name=game-close], .buggies header button:last-child');
  check('who closes the game leaves the room', (await talk(A, 'people', 1)) && !(await B.$('.gtalk')));
  await B.click('.card2.race button[name=racejoin]').catch(() => {});
  await net(B, 'late');
  check('and the lines are not there on coming back', !(await B.$('.gtalk')));
  await B.click('.buggies button[name=bg-leave]').catch(() => {});
  await A.click('.buggies header button:last-child');
  check('closing the window ends my call', await A.evaluate(() => window.__buggiesRace.room.closed && !window.__buggiesRace.room.voice));

  // A board for two: chess between A and B.
  while (await A.isVisible('button[name=folderback]')) await A.click('button[name=folderback]'); await A.click('button[aria-label="Back to chats"]').catch(() => {});
  await A.click('button[title="New chat"]'); await A.fill('.modal input[name=who]', `bea${s}@x.com`); await A.click('.modal button:has-text("Start")');
  await A.waitForFunction((n) => document.querySelector('.chathead .title')?.textContent.includes(n), `bea${s}`);
  const cA = await A.evaluate((n) => [...globalThis.capetown.conversations.values()].find((x) => x.kind === 'direct' && x.userIds.length === 2 && globalThis.capetown.nameOf(x.userIds.find((u) => u !== globalThis.capetown.me.id)).includes(n))?.id, `bea${s}`);
  await A.fill('.composer textarea', 'a game?'); await A.waitForTimeout(100); await A.keyboard.press('Enter');
  await B.click('button[aria-label="Back to chats"]').catch(() => {});
  await B.waitForSelector(`.convlist li:not(.savedrow):has-text("ann${s}"), .convlist li:has-text("Message request")`, { timeout: 15000 });
  if (await B.$('.convlist li:has-text("Message request")')) { await B.click('.convlist li:has-text("Message request")'); await B.click('.request button:has-text("Accept")').catch(() => {}); }
  else await B.click(`.convlist li:not(.savedrow):has-text("ann${s}")`);
  await B.waitForSelector('.composer textarea');
  await A.evaluate((c) => globalThis.capetown.startGame(c, 'chess', 'me'), cA);
  for (const p of [A, B]) { await p.waitForSelector('.card2.game button[name=gameopen]', { timeout: 15000 }); await p.click('.card2.game button[name=gameopen]'); await p.waitForSelector('[data-gameboard=chess]'); }
  // With the usual settings being at the board is shown to a contact; otherwise the room opens by a press.
  for (const p of [A, B]) { await p.waitForSelector('.gtalk', { timeout: 15000 }); if (await p.$('.gtalk button[name=talk-open]')) { console.log('the room opens by a press here'); await p.click('.gtalk button[name=talk-open]'); } }
  check('at the board both see each other', (await talk(A, 'people', 2)) && (await talk(B, 'people', 2)) && (await A.textContent('.gtalk [data-talkwho]')) === `Here: You, bea${s}`);
  await say(A, 'good luck');
  await B.waitForSelector('.gtalk [data-talkflash]', { timeout: 10000 }).catch(() => {});
  check('a line at the board arrives', new RegExp(`ann${s}: good luck`).test((await B.textContent('.gtalk [data-talkflash]').catch(() => '')) ?? ''));
  await B.click('.gtalk button[name=talk-voice]');
  check('a call at the board: the other one is offered to join', (await talk(B, 'voice', 'on')) && (await talk(A, 'onvoice', 1)) && /Join the call/.test(await A.textContent('.gtalk button[name=talk-voice]')));
  await A.click('.gtalk button[name=talk-voice]');
  check('and they hear each other', (await talk(A, 'onvoice', 2)) && (await hears(A)) && (await hears(B)));
  await A.click('[data-gameboard] .sq[data-sq="52"]'); await A.click('[data-gameboard] .sq[data-sq="36"]');
  check('the game goes on beside it', await B.waitForFunction(() => document.querySelector('[data-gameboard]')?.dataset.turn === 'mine', null, { timeout: 15000 }).then(() => true, () => false));
  await shot(A, 'board-talk');
  check('the chat keeps none of the lines', await B.evaluate(() => ![...document.querySelectorAll('.msg .bubble')].some((e) => /good luck/.test(e.textContent))));
  await B.click('[data-gameboard] header button:last-child');
  check('closing the board ends the call for me, and the other sees it', (await talk(A, 'people', 1)) && (await talk(A, 'onvoice', 1)));
  await A.click('.gtalk button[name=talk-hang]');
  check('and can leave too', await talk(A, 'voice', 'off'));

  // Salvo for two: the same room in the battle.
  await A.click('[data-gameboard] button[name=resign]'); await A.click('[data-gameboard] button[name=resignyes]');
  await A.waitForFunction(() => document.querySelector('[data-gameboard]')?.dataset.turn === 'over', null, { timeout: 15000 });
  await A.click('[data-gameboard] header button:last-child');
  await B.waitForSelector('.card2.game[data-over]', { timeout: 15000 });
  await A.evaluate((c) => globalThis.capetown.startGame(c, 'salvo', 'me'), cA);
  for (const p of [A, B]) { await p.waitForSelector('.card2.game[data-game=salvo] button[name=gameopen]', { timeout: 15000 }); await p.click('.card2.game[data-game=salvo] button[name=gameopen]'); await p.waitForSelector('.salvo canvas'); }
  for (const p of [A, B]) { await p.waitForSelector('.salvo .gtalk', { timeout: 15000 }); if (await p.$('.gtalk button[name=talk-open]')) await p.click('.gtalk button[name=talk-open]'); }
  check('in an Artillery battle both see each other', (await talk(A, 'people', 2)) && (await talk(B, 'people', 2)));
  await say(B, 'fire at will');
  await A.waitForSelector('.gtalk [data-talkflash]', { timeout: 10000 }).catch(() => {});
  check('a line in the battle arrives, and typing it fires nothing', new RegExp(`bea${s}: fire at will`).test((await A.textContent('.gtalk [data-talkflash]').catch(() => '')) ?? '') && (await A.getAttribute('.salvo', 'data-moves')) === '0');
  await A.click('.gtalk button[name=talk-voice]');
  check('and the call is offered there too', (await talk(A, 'voice', 'on')) && (await talk(B, 'onvoice', 1)));
  await shot(B, 'salvo-talk');
  await A.click('.salvo header button:last-child'); await B.click('.salvo header button:last-child');
} catch (e) { console.log('FAIL', e.stack ?? e); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'ALL OK' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
