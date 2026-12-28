// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Preferans for three people over the network: the card in a group, three seats and a fourth who is too late, hands
// and talon that no other device knows, whole deals with the same score on all three, a closed window that comes
// back to the same cards, a second window, a line that breaks, giving up with the result on the card.
// The hidden deal itself is tested without a browser in apps/web/test/hiddenDeal.test.ts and preferansTable.test.ts.
// Needs the API, the web app and LiveKit.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/preferans';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const s = Date.now(), GR = 'Card Club';
const mk = async (name, phone) => { const p = await (await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true } : { viewport: { width: 1000, height: 860 } })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(URL); await p.fill('input[type=email]', `${name}${s}@x.com`); await p.click('.devlogin button:has-text("Sign in")'); await p.waitForSelector('.welcome'); await p.click('.welcome button:has-text("Continue")'); await p.waitForSelector('.sidebar'); return p; };
const pick = async (p, names) => { for (const n of names) { await p.fill('.modal input[name=who]', `${n}${s}@x.com`); await p.click('.modal button:has-text("Add")'); await p.waitForSelector(`.modal .person:has-text("${n}${s}") input:checked`); } };
const open = async (p, title) => { await p.click(`.convlist li:has-text("${title}")`); await p.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), title); };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const wait = (p, f, arg, timeout = 30000) => p.waitForFunction(f, arg, { timeout }).then(() => true, () => false);
const net = (p, st) => wait(p, (x) => document.querySelector('.preferans')?.dataset.net === x, st);
const JOIN = '.card2.race[data-race=open] button[name=racejoin]';
const see = (p) => p.evaluate(() => { const S = window.__preferansNet, t = S.table, g = S.view(), d = g?.deal; return { me: t.me, no: g?.no, phase: d?.phase, dealt: !!t.play?.dealt, hands: d?.hands, talon: d?.talon, declarer: d?.declarer, open: [...(t.play?.open ?? [])], known: [...(t.play?.cardAt ?? [])], sheet: JSON.stringify(t.sheet), closed: t.last?.no ?? 0, end: t.end, reason: t.reason, mixed: t.mixed() }; });
/** One move of whoever has to move, by the buttons on the screen. */
const act = (p, pass) => p.evaluate((pass) => {
  const q = (x) => document.querySelector(`.preferans ${x}`), press = (e) => { e?.click(); return !!e; };
  if (window.__preferansNet?.table?.end) return false;
  if (q('button[name=prf-next]')) return press(q('button[name=prf-next]'));
  if (q('.preferans')?.dataset.mine === 'false') return false;
  const ask = q('[data-ask]')?.dataset.ask;
  if (ask === 'bid') return press(pass ? q('button[name=prf-pass]') : [...document.querySelectorAll('.preferans .prfgrid button:not(:disabled)')][0] ?? q('button[name=prf-pass]'));
  if (ask === 'game') return press([...document.querySelectorAll('.preferans .prfgrid button:not(:disabled)')][0]);
  if (ask === 'whist') return press(q('button[name=prf-whist]'));
  if (ask === 'how') return press(q('button[name=prf-open]'));
  if (q('button[name=prf-drop]')) { const c = [...document.querySelectorAll('.preferans .prfmine .prfcard')]; if (q('button[name=prf-drop]').disabled) { const on = document.querySelectorAll('.preferans .prfmine .prfcard.on').length; return press(c.filter((x) => !x.classList.contains('on'))[on]); } return press(q('button[name=prf-drop]')); }
  return document.querySelector('.preferans').dataset.preferans === 'play' && document.querySelector('.preferans').dataset.mine === 'true' ? press([...document.querySelectorAll('.preferans button.prfcard:not([aria-disabled])')][0]) : false;
}, pass);
const playTill = async (ps, f, pass = () => true, ms = 120000) => { const till = Date.now() + ms; while (Date.now() < till) { if (await f()) return true; for (let i = 0; i < ps.length; i++) await act(ps[i], pass(i)).catch(() => {}); await ps[0].waitForTimeout(60); } return false; };

try {
  const [A, B, C, D] = await Promise.all([mk('ann'), mk('bea', true), mk('cal'), mk('dan')]);
  const u = await A.evaluate(async () => {
    const r = await import('/src/lib/games/race.ts'), id = 'ab'.repeat(8), rows = (x, by = 'a') => r.tableRowsFrom(x, ['a', 'b', 'c', 'd'], by);
    const good = [{ u: 'a', c: 1, t: 30 }, { u: 'b', c: 0, t: -10 }, { u: 'c', c: 2, t: -20 }], but = (f) => { const x = structuredClone(good); f(x); return rows(x) === undefined; };
    return { card: r.raceFrom({ id, track: 'preferans-10' })?.track === 'preferans-10' && r.raceFrom({ id, track: 'preferans-11' }) === undefined, rows: rows(good)?.length === 3 && rows(good, 'd') === undefined && but((x) => { x[0].t = 31; }) && but((x) => { x[2].u = 'a'; }) && but((x) => { x[2].c = 0; }) && but((x) => { x[1].t = 'x'; }) && but((x) => { x.reverse(); }) && but((x) => { x.pop(); }) && but((x) => { x[0].u = 'z'; }) };
  });
  check('a card may be a table of a known size; a result is taken only from a player, whole and adding up to nothing', u.card && u.rows);

  await A.click('button[title="Menu"]'); await A.click('.menu button:has-text("New Group")');
  await A.fill('.modal input[name=newtitle]', GR); await pick(A, ['bea', 'cal', 'dan']); await A.click('.modal button[name=creategroup]');
  await A.waitForFunction((t) => document.querySelector('.chathead .title')?.textContent.includes(t), GR, { timeout: 20000 });
  for (const p of [B, C, D]) { await p.waitForSelector(`.convlist li:has-text("${GR}")`, { timeout: 20000 }); await open(p, GR); }

  await A.click('button[title="Menu"]'); await A.click('.menu button[name=menuapps]'); await A.click('button[name=folder-games]').then(() => A.click('button[name=sub-all]')); await A.waitForSelector('.apps');
  await A.click('.apps button[name=app-preferans]'); await A.waitForSelector('.preferans [data-prfstart], .scroll button, .rules button');
  await A.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^rules-(go|play)|rulesgo/.test(x.name))?.click());
  await A.waitForSelector('.preferans button[name=prf-who]'); await A.click('.preferans button[name=prf-who]'); await shot(A, 'net-choose');
  await A.click('.preferans button[name=prf-size-6]'); await A.waitForSelector('[data-racestart="preferans-6"]');
  await A.click(`[data-racestart] .picklist li:has-text("${GR}")`);
  check('the first one waits, and cannot start alone', (await net(A, 'lobby')) && /Waiting for two more/.test(await A.textContent('.preferans [data-lobby]')) && !(await A.$('.preferans button[name=prf-start]')));
  for (const p of [B, C]) { await p.waitForSelector(JOIN, { timeout: 20000 }); await p.click(JOIN); check('joined from the card', await net(p, 'lobby')); }
  check('all three are here, and one can start', await wait(A, () => !!document.querySelector('.preferans button[name=prf-start]')));
  await shot(B, 'net-lobby');
  await A.click('.preferans button[name=prf-start]');
  check('all three sit at the table', (await Promise.all([A, B, C].map((p) => net(p, 'table')))).every(Boolean));
  await shot(C, 'net-shuffle');
  const t0 = Date.now(), dealt = await Promise.all([A, B, C].map((p) => wait(p, () => window.__preferansNet?.table?.play?.dealt, null, 90000)));
  check(`the cards are dealt (${((Date.now() - t0) / 1000).toFixed(1)} s, three devices on this machine)`, dealt.every(Boolean));
  await D.waitForSelector(JOIN); await D.click(JOIN);
  check('the fourth one is told that the match has started', await net(D, 'late')); await D.click('.preferans button[name=prf-leave]');

  const x = await Promise.all([A, B, C].map(see)), all = x.flatMap((v) => v.hands[v.me]);
  check('three hands of ten different cards', all.length === 30 && new Set(all).size === 30 && all.every((c) => c < 32));
  check('no device knows a card of another hand or of the talon', x.every((v) => v.hands.every((h, i) => i === v.me || h.every((c) => c >= 100)) && v.talon.every((c) => c >= 100) && v.known.length === 10));
  await wait(A, () => true); await shot(A, 'net-bid'); await shot(B, 'net-bid-phone');

  // The first deal: everybody passes; the talon's cards open one after the other.
  check('the first deal is played and signed by all', await playTill([A, B, C], async () => (await Promise.all([A, B, C].map(see))).every((v) => v.closed >= 1 || v.end)));
  let y = await Promise.all([A, B, C].map(see));
  check('the score is the same on all three', !y[0].end && y.every((v) => v.sheet === y[0].sheet) && y[0].sheet.length > 10);
  if (y.some((v) => v.end)) console.log(y.map((v) => [v.end, v.reason]));
  await wait(A, () => !!document.querySelector('.preferans [data-paper=deal]')); await shot(A, 'net-score');

  // The second one with a contract, in the middle of which a window closes and comes back.
  check('a contract is played', await playTill([A, B, C], async () => (await see(A)).phase === 'play' && (await see(A)).dealt, (i) => i !== 0));
  await playTill([A, B, C], async () => (await see(A)).open.length > 14, () => true, 20000); await shot(A, 'net-play'); await shot(B, 'net-play-phone');
  const was = await see(B);
  await B.reload(); await B.waitForSelector('.sidebar'); await open(B, GR).catch(() => {}); await B.waitForSelector(JOIN); 
  check('the card offers the way back', /Back to the table/.test(await B.textContent(JOIN)));
  check('the others see that somebody is gone', await wait(A, () => /left or lost the connection/.test(document.querySelector('.preferans [data-prfstatus]')?.textContent ?? ''), null, 40000));
  await shot(A, 'net-away');
  await B.click(JOIN); await net(B, 'table'); await B.waitForTimeout(500);
  const back = await see(B);
  check('back at the same cards', back.no === was.no && back.dealt && JSON.stringify(back.hands[back.me].slice().sort()) === JSON.stringify(was.hands[was.me].slice().sort()));
  const B2 = await B.context().newPage(); await B2.goto(`${URL}/app`); await B2.waitForSelector('.sidebar'); await open(B2, GR).catch(() => {}); await B2.waitForSelector(JOIN, { timeout: 8000 }).catch(async (e) => { await B2.screenshot({ path: '/tmp/p/b2.png' }); throw e; }); await B2.click(JOIN);
  check('a second window does not sit down at the same table', await net(B2, 'elsewhere')); await B2.close();
  check('the deal goes on to its end', await playTill([A, B, C], async () => (await Promise.all([A, B, C].map(see))).every((v) => v.closed >= 2 || v.end)));
  y = await Promise.all([A, B, C].map(see));
  check('the score is still the same on all three', !y.some((v) => v.end) && y.every((v) => v.sheet === y[0].sheet)); if (y.some((v) => v.end)) console.log(y.map((v) => [v.end, v.reason]));

  // Everybody's line breaks for a moment in the third deal.
  await playTill([A, B, C], async () => (await Promise.all([A, B, C].map(see))).every((v) => v.dealt && v.no === 3));
  await C.evaluate(() => { const S = window.__preferansNet; S.link.close(); S.lost(); });
  check('a broken line is made again and the deal goes on', await playTill([A, B, C], async () => (await Promise.all([A, B, C].map(see))).every((v) => v.closed >= 3 || v.end)) && !(await see(A)).end);

  const flood = await A.evaluate(() => { const S = window.__preferansNet, from = S.slots.find((x) => x !== S.me), had = S.parts.size, mk = (id, i, n) => { const b = new Uint8Array(1000); b[0] = 1; new DataView(b.buffer).setUint32(1, id); b[5] = i; b[6] = n; return b; }; for (let i = 0; i < 500; i++) { S.piece(from, mk(1e6 + i, 0, 40)); S.piece('stranger:1', mk(i, 0, 40)); S.piece(from, mk(2e6 + i, 0, 200)); } const all = [...S.parts.values()], n = all.length; S.parts.clear(); return n <= 4 + had && all.every((x) => x.from !== 'stranger:1'); });
  check('somebody who begins messages without end fills nothing', flood);
  await playTill([A, B, C], async () => (await see(C)).dealt);
  y = await Promise.all([A, B, C].map(see)); check('nobody\'s match has ended by itself before somebody gives up', !y.some((v) => v.end)); if (y.some((v) => v.end) || !y[2].dealt) console.log(JSON.stringify(y.map((v) => ({ end: v.end, reason: v.reason, no: v.no, phase: v.phase, closed: v.closed, mixed: v.mixed, dealt: v.dealt }))));
  await C.click('.preferans button[name=prf-quit]'); await C.click('.preferans button[name=prf-quit-yes]');
  check('giving up ends the match for all three, with the reason', (await Promise.all([A, B, C].map((p) => wait(p, () => document.querySelector('.preferans')?.dataset.end === 'left')))).every(Boolean) && /left the match/.test(await A.textContent('.preferans [data-why]')));
  await shot(A, 'net-left');
  for (const p of [A, B, C]) await p.click('.preferans button[name=prf-leave]');
  check('the result is on the card, for the fourth one too', (await Promise.all([A, B, C, D].map((p) => wait(p, () => document.querySelectorAll('.card2.race[data-race=done] .racerows li').length === 3)))).every(Boolean));
  await shot(D, 'net-result');
  check('nothing about seats is shown in the chat', !/seat/i.test(await D.textContent('.messages, .chat')));
} catch (e) { console.log(e); ok = false; }
check('no page errors', errors.length === 0); if (errors.length) console.log(errors);
await b.close();
console.log(ok ? 'ALL PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
