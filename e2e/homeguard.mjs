// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Home Guard, the trap game: the rules (every way through the house is open and leads over its places, searching,
// the bag, pairs, doorways, securing the house, what costs a heart, the big one and the sneak, the police, the same
// nights from the same seed), then the real thing with the mouse, the keys (also on a Russian layout) and a finger.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/homeguard';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/homeguard/#play`); await p.waitForSelector('.homeguard canvas');
  return p;
};
const attr = (p, a) => p.getAttribute('.homeguard', `data-${a}`);
const wait = (p, a, v) => p.waitForSelector(`.homeguard[data-${a}="${v}"]`, { timeout: 12000 });
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
// A point of the house on the screen, also when the field shows only a part of it (then it follows the boy).
const tapAt = async (p, x, y, touch) => {
  const at = await p.evaluate(([x, y]) => { const c = document.querySelector('.homeguard canvas'), r = c.getBoundingClientRect(), k = Math.max(r.width / 1672, r.height / 941), vw = r.width / k, cam = Math.max(vw / 2, Math.min(1672 - vw / 2, window.__homeguard.current.boy.x)); return [r.left + (x - cam + vw / 2) * k, r.top + y * k + (r.height - 941 * k) / 2]; }, [x, y]);
  if (touch) await p.touchscreen.tap(...at); else await p.mouse.click(...at);
};

try {
  const p = await mk({ viewport: { width: 1280, height: 860 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/homeguard.ts');
    const lcg = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    const no = { x: 0, y: 0 }, out = {};
    const mk = (s = 5) => m.newGame(lcg(s));
    const go = (g, sec, until) => { const all = m.nothing(); all.log = []; for (let t = 0; t < sec; t += m.STEP) { const o = m.nothing(); m.step(g, m.STEP, no, o); for (const k of ['hit', 'scared', 'shut', 'entered']) all[k].push(...o[k]); for (const k of ['caught', 'stolen', 'stepped', 'broke', 'found', 'set', 'secured']) if (o[k] !== undefined) all[k] = o[k]; for (const k of ['police', 'dawn', 'over', 'siege']) all[k] ||= o[k]; if (until?.(all, g)) break; } return all; };
    const one = (kind, entry, loot) => { const g = mk(); const k = m.KINDS[kind]; g.burglars = [{ ...g.burglars[0], ...m.ENTRIES[entry].out, kind, entry, loot, t: 0, mode: 'wait', nerve: k.nerve, most: k.nerve }]; Object.assign(g.boy, entry === 1 || loot === 1 ? { x: 200, y: 720 } : { x: 1300, y: 390 }); if (loot === 0 && entry === 1) Object.assign(g.boy, { x: 1200, y: 720 }); return g; };
    // Everything can be reached.
    out.reach = [...m.BOXES.map((_, i) => ({ at: 'box', i })), ...m.SPOTS.map((_, i) => ({ at: 'spot', i })), ...['chair', 'bar', 'lock', 'phone'].map((at) => ({ at, i: 0 }))].filter((j) => { const s = m.standAt(j), w = m.way({ x: 850, y: 440 }, s, true), e = w.at(-1); return !e || Math.hypot(e.x - s.x, e.y - s.y) > 14; }).length;
    // Every way in to everything they may want: over all its places and out again with the sack.
    out.ways = true;
    for (let e = 0; e < 3; e++) for (let l = 0; l < 3; l++) { const g = one('lanky', e, l); m.begin(g, m.nothing()); g.boy.safe = 1e9; const seen = new Set(); const a = go(g, 60, (x, g) => { m.SPOTS.forEach((s, i) => { if (Math.hypot(s.x - g.burglars[0].x, s.y - g.burglars[0].y) < 22) seen.add(i); }); return x.dawn; }); if (a.stolen !== 0 || g.hearts !== 2 || !m.route(e, l).every((s) => seen.has(s))) { out.ways = `${e} ${l}`; } }
    // Searching, a full bag, a thing left where it is.
    const s = mk(); const full = s.boxes.map((x, i) => (x.item ? i : -1)).filter((i) => i >= 0);
    for (const i of full.slice(0, 3)) { m.send(s, s.boy, { at: 'box', i }); go(s, 12, (x) => x.found); }
    m.send(s, s.boy, { at: 'box', i: full[3] }); const f = go(s, 12, (x) => x.found).found;
    out.bag = s.bag.length === 3 && f.full && !!s.boxes[full[3]].item && s.boxes[full[0]].seen && !s.boxes[full[0]].item;
    // Things that belong together, the doorway, a pair that does not work.
    out.pairs = m.trapOf(4, ['bucket', 'rope']).power === 3 && m.trapOf(1, ['bucket', 'rope']).power === 1 && m.trapOf(1, ['glue', 'pillow']).recipe === 'glue+pillow' && !m.trapOf(1, ['soap', 'pillow']).recipe && m.RECIPES.length === 24 && new Set(m.RECIPES.map((x) => x.id)).size === 24;
    // A trap that is strong enough sends him home, and nothing is lost.
    const t = one('lanky', 0, 0); t.traps[1] = m.trapOf(1, ['glue', 'pillow']); m.begin(t, m.nothing()); t.boy.safe = 1e9; const before = t.score, ta = go(t, 60, (x) => x.dawn);
    out.trap = ta.hit.length === 1 && ta.scared.length === 1 && ta.dawn && t.hearts === 3 && t.score > before + 100 && t.phase === 'night' && !t.traps[1];
    // A shut door sends him round to another way in; the big one breaks it.
    const d = one('stout', 0, 0); d.chair = 'door'; d.lock = 'locked'; m.begin(d, m.nothing()); d.boy.safe = 1e9; const da = go(d, 30, (x, g) => g.burglars[0].mode === 'go');
    const big = one('big', 0, 0); big.chair = 'door'; m.begin(big, m.nothing()); big.boy.safe = 1e9; const ba = go(big, 20, (x, g) => g.burglars[0].mode === 'go');
    out.shut = da.shut.length === 1 && d.burglars[0].entry === 2 && d.chair === 'door' && ba.broke === 0 && big.chair === 'broken' && big.burglars[0].entry === 0;
    // The sneak steps over a single thing, not over a pair.
    const sn = one('sneak', 0, 0); sn.traps[0] = m.trapOf(0, ['marbles']); sn.traps[1] = m.trapOf(1, ['marbles', 'skate']); m.begin(sn, m.nothing()); sn.boy.safe = 1e9; const sa = go(sn, 20, (x) => x.hit.length);
    out.sneak = sa.stepped === 0 && !!sn.traps[0] && sa.hit[0].trap.spot === 1;
    // Whoever sees the boy runs after him; a touch costs a heart, once.
    const c = one('lanky', 0, 0); c.boy.x = 850; c.boy.y = 560; m.begin(c, m.nothing()); const ca = go(c, 12, (x) => x.caught !== undefined); go(c, 1);
    out.caught = ca.caught === 0 && c.hearts === 2 && c.burglars[0].mode === 'laugh' && c.boy.safe > 0;
    const l = one('lanky', 0, 0); l.hearts = 1; m.begin(l, m.nothing()); l.boy.safe = 1e9; const la = go(l, 60, (x) => x.over); out.over = la.over && l.phase === 'over' && l.hearts === 0;
    // The police end it.
    const po = one('lanky', 0, 0); po.burglars[0].t = 40; po.called = true; po.police = m.POLICE; m.begin(po, m.nothing()); po.boy.safe = 1e9; const pa = go(po, 80, (x) => x.dawn); out.police = pa.police && pa.dawn && po.hearts === 3;
    // Things carried off are put down when he is hit on the way out.
    const sk = one('big', 2, 0); m.begin(sk, m.nothing()); sk.boy.safe = 1e9; go(sk, 40, (x, g) => g.burglars[0].sack); sk.traps[2] = m.trapOf(2, ['rope', 'pan']); const ka = go(sk, 30, (x) => x.hit.length); out.drop = ka.hit.length === 1 && !sk.burglars[0].sack;
    // The same seed, the same nights, whatever the player does; and no night hangs.
    const A = lcg(77), B = lcg(77), a = m.newGame(A), bb = m.newGame(B); go(a, 20); out.same = true;
    for (let n = 0; n < 6; n++) { a.phase = bb.phase = 'night'; m.nextNight(a, A); m.nextNight(bb, B); const sig = (g) => JSON.stringify([g.boxes, g.burglars.map((x) => [x.kind, x.entry, x.loot, x.t])]); if (sig(a) !== sig(bb)) out.same = false; }
    out.ends = true; for (let i = 0; i < 12; i++) { const R = lcg(i * 9 + 1), g = m.newGame(R, { night: 1 + i, score: 0, hearts: 3, scared: 0 }); m.begin(g, m.nothing()); g.chair = i % 2 ? 'door' : 'home'; g.lock = i % 3 ? 'locked' : 'open'; const x = go(g, 200, (o) => o.dawn || o.over); if (!x.dawn && !x.over) out.ends = i; }
    out.kept = !m.gameFrom({ night: 2, score: -1, hearts: 3, scared: 0 }) && !m.gameFrom({ night: 2, score: 5, hearts: 0, scared: 0 }) && m.gameFrom({ night: 4, score: 900, hearts: 2, scared: 9 })?.night === 4;
    return out;
  });
  for (const [k, v] of Object.entries({ reach: 0, ways: true, bag: true, pairs: true, trap: true, shut: true, sneak: true, caught: true, over: true, police: true, drop: true, same: true, ends: true, kept: true })) check(`rules, ${k}`, r[k] === v || (console.log('  got', r[k]), false));

  // With the mouse: a click on a thing sends the boy there and he searches it.
  const items = (list) => p.evaluate((list) => { const g = window.__homeguard.current; g.boxes.forEach((b) => { b.item = undefined; b.seen = false; }); list.forEach(([i, it]) => { g.boxes[i].item = it; }); }, list);
  await items([[4, 'glue'], [5, 'pillow'], [0, 'rope']]);
  await tapAt(p, 709, 196); await wait(p, 'bag', 'glue'); await tapAt(p, 963, 196); await wait(p, 'bag', 'glue pillow');
  await tapAt(p, 850, 508); check('a place needs something picked first', /pick/i.test(await p.textContent('[data-hgnote]')) && (await attr(p, 'traps')) === '0');
  await p.click('button[name=hg-bag-0]'); await p.click('button[name=hg-bag-1]'); check('two things are picked', (await p.$$('.hgbag button.on')).length === 2);
  await tapAt(p, 850, 508); await wait(p, 'traps', '1');
  check('a pair makes a trap with a name, and it is in the notebook', (await attr(p, 'bag')) === '' && /Big chicken/.test(await p.textContent('[data-hgnote]')) && /1\/24/.test(await p.textContent('button[name=hg-book]')));
  await p.click('button[name=hg-book]'); check('the notebook names it, has a hint for the rest and stops the clock', (await p.$$('[data-hgbook] li')).length === 24 && (await p.$$('[data-recipe]')).length === 1 && (await attr(p, 'homeguard')) === 'paused');
  await shot(p, 'notebook'); await p.click('button[name=hg-book-close]'); await wait(p, 'homeguard', 'prep');
  await tapAt(p, 236, 690); await p.waitForFunction(() => window.__homeguard.current.chair === 'held', null, { timeout: 12000 }); await tapAt(p, 848, 740); await wait(p, 'secured', '1');
  await tapAt(p, 1306, 165); await wait(p, 'secured', '2'); await tapAt(p, 1342, 583); await wait(p, 'secured', '3'); check('the house can be secured: chair, window, police', true);

  // The keys, also with a Russian layout (e.key is Cyrillic there).
  const key = (type, key, code) => p.evaluate(([type, key, code]) => window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true })), [type, key, code]);
  const x0 = await p.evaluate(() => { const g = window.__homeguard.current; g.boy.path = []; g.boy.x = 850; g.boy.y = 440; return g.boy.x; });
  await key('keydown', 'ф', 'KeyA'); await p.waitForTimeout(300); await key('keyup', 'ф', 'KeyA'); const x1 = await p.evaluate(() => window.__homeguard.current.boy.x); await p.waitForTimeout(150);
  check(`the boy runs with the keys on a Russian layout and stops (${Math.round(x0 - x1)})`, x1 < x0 - 30 && (await p.evaluate(() => window.__homeguard.current.boy.x)) > x1 - 12);
  await p.evaluate(() => { const g = window.__homeguard.current; g.boy.x = 238; g.boy.y = 280; }); await p.waitForFunction(() => /Search/.test(document.querySelector('button[name=hg-act]').textContent)); await key('keydown', 'у', 'KeyE'); await wait(p, 'bag', 'rope'); await key('keydown', '1', 'Digit1'); check('E searches and 1 picks', (await p.$$('.hgbag button.on')).length === 1);
  await p.keyboard.press('p'); check('P pauses', (await attr(p, 'homeguard')) === 'paused'); await p.keyboard.press('p');

  // The night: they come, a trap goes off, the page after it, the next night.
  await p.evaluate(() => { const g = window.__homeguard.current; g.chair = 'home'; g.lock = 'open'; g.called = false; g.burglars = [{ ...g.burglars[0], entry: 0, loot: 0, x: 848, y: 846, t: 0, nerve: 3, most: 3 }]; g.boy.x = 1200; g.boy.y = 700; });
  await p.click('button[name=hg-come]'); await wait(p, 'homeguard', 'siege'); await p.waitForFunction(() => window.__homeguard.current.burglars[0].mode === 'hit', null, { timeout: 15000 }); await p.waitForTimeout(250); await shot(p, 'night');
  await wait(p, 'homeguard', 'night'); check('he is scared away and the night is over', (await attr(p, 'hearts')) === '3' && /1 scared away/.test(await p.textContent('[data-hgnight]')));
  const score = Number(await p.textContent('[data-score]')); await p.click('button[name=hg-next]'); await wait(p, 'night', '2');
  // What is kept: the night begins again, with the score and the notebook.
  await p.waitForTimeout(250); await p.reload(); await p.waitForSelector('.homeguard[data-night="2"] canvas');
  check(`the game goes on after a reload (${score})`, score > 200 && Number(await p.textContent('[data-score]')) === score && /1\/24/.test(await p.textContent('button[name=hg-book]')));
  // The end of a game.
  await p.evaluate(() => { const g = window.__homeguard.current; g.hearts = 1; g.burglars = [{ ...g.burglars[0], entry: 1, loot: 1, x: 1306, y: 58, t: 0, kind: 'lanky' }]; g.boy.x = 200; g.boy.y = 720; });
  await p.click('button[name=hg-come]'); await wait(p, 'homeguard', 'over'); check('the last heart ends the game', (await p.$('button[name=hg-again]')) !== null && (await heard(p)).includes('over'));
  await p.click('button[name=hg-again]'); check('a new game begins at night 1', (await attr(p, 'night')) === '1' && (await p.textContent('[data-score]')) === '0' && Number(await p.textContent('[data-best]')) >= score);
  const h = await heard(p); check('sounds', ['start', 'nope', 'door'].some((x) => h.includes(x)));

  // On a phone, upright: the picture follows the boy, a finger does it all.
  const q = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await q.evaluate(() => { const g = window.__homeguard.current; g.boxes.forEach((b) => { b.item = undefined; }); g.boxes[4].item = 'soap'; g.boxes[5].item = 'bucket'; });
  await tapAt(q, 709, 196, true); await wait(q, 'bag', 'soap'); await q.waitForTimeout(700); await tapAt(q, 963, 196, true); await wait(q, 'bag', 'soap bucket'); await q.waitForTimeout(700);
  await q.tap('button[name=hg-bag-0]'); await q.tap('button[name=hg-bag-1]'); await tapAt(q, 850, 508, true); await wait(q, 'traps', '1'); check('on a phone: search twice, pick two, set the trap', /Skating rink/.test(await q.textContent('[data-hgnote]')));
  const fits = (p) => p.evaluate(() => { const m = document.querySelector('.gamemodal.homeguard').getBoundingClientRect(), all = [...document.querySelectorAll('.homeguard .gameacts button, .homeguard .hgbag button, .homeguard .hgtop > *, .homeguard .hgbookbtn')].map((e) => e.getBoundingClientRect()); return m.width <= innerWidth + 1 && all.every((r) => r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1); });
  check('on a phone: all of it is on the screen', await fits(q)); await shot(q, 'phone');
  const s = await mk({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }); check('on a small phone too', await fits(s)); await shot(s, 'small-phone');
  const w = await mk({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); check('and held sideways', (await fits(w)) && (await w.evaluate(() => document.querySelector('.homeguard canvas').clientHeight)) > 280); await shot(w, 'phone-on-its-side');
} catch (e) { console.log('FAIL', e.message); ok = false; }
console.log('errors:', errors);
console.log(ok && !errors.length ? 'OK' : 'FAIL');
await b.close();
process.exit(ok && !errors.length ? 0 : 1);
