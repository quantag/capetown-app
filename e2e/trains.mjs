// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Trains, the railway game: the rules (rails, switches, crashes, wrong towns, the land and the trains of a seed), a
// simple player of its own that has to last a while on every level, laying track by click, key and touch, throwing
// switches, stopping trains, what is kept on the device, the end, and that everything fits on a phone.
// Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/trains';
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/trains/#play`); await p.waitForSelector('.trains canvas[tabindex]');
  return p;
};
const attr = (p, a) => p.getAttribute('.trains', `data-${a}`);
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
const track = (p, x, y) => p.evaluate(([x, y]) => window.__trains.current.track[y * 10 + x], [x, y]);
// The middle of a square on the screen, on a lying and on a standing field.
const spot = (p, x, y) => p.evaluate(([x, y]) => { const r = document.querySelector('.trains canvas[tabindex]').getBoundingClientRect(), t = document.querySelector('.trains').dataset.turned === 'true'; return t ? [r.x + (y + 0.5) * r.width / 7, r.y + (x + 0.5) * r.height / 10] : [r.x + (x + 0.5) * r.width / 10, r.y + (y + 0.5) * r.height / 7]; }, [x, y]);
// A land that is always the same: grass everywhere, only the towns stay.
const clear = (p) => p.evaluate(() => { const g = window.__trains.current; g.land.ground.forEach((v, i) => { if (v !== 4) g.land.ground[i] = 0; }); g.track.fill(0); });

try {
  const p = await mk({ viewport: { width: 1280, height: 800 } });
  const r = await p.evaluate(async () => {
    const m = await import('/src/lib/games/trains.ts');
    const flat = (mode = 'easy') => { const g = m.newGame(mode, 'test'); g.land.ground.forEach((v, i) => { if (v !== m.TOWN) g.land.ground[i] = m.GRASS; }); g.due = []; g.next = 5000; g.time = 0; return g; };
    const go = (g, sec) => { const all = { home: [], back: [], crash: [], stood: 0, over: false }; for (let t = 0; t < sec && g.phase === 'play'; t += m.STEP) { const w = m.nothing(); m.step(g, m.STEP, w); all.home.push(...w.home); all.back.push(...w.back); all.crash.push(...w.crash); all.stood += w.stood.length; all.over ||= w.over; } return all; };
    const WE = m.railOf(1, 3), NS = m.railOf(0, 2);
    // One line from the first town to the second: along the top, down the right side but one, and in from the left.
    const line = (g) => { for (let x = 1; x < 8; x++) g.track[m.at(x, 0)] = WE; g.track[m.at(8, 0)] = m.railOf(3, 2); for (let y = 1; y < 6; y++) g.track[m.at(8, y)] = NS; g.track[m.at(8, 6)] = m.railOf(0, 1); return g; };
    const due = (from, to, at = 0) => ({ at, from, to, cars: 1, pace: 1 });
    // Every switch: 12 shapes, two settings; the stem goes where it is set, both legs come out at the stem.
    let pts = 0; for (let c = m.SWITCH; c < m.CODES; c++) { const q = m.pointsOf(c); if (new Set([q.stem, ...q.legs]).size === 3 && m.outOf(c, q.stem) === q.legs[q.set] && q.legs.every((l) => m.outOf(c, l) === q.stem) && m.outOf(c ^ 1, q.stem) === q.legs[1 - q.set]) pts++; }
    const one = line(flat()); one.due = [due(0, 1)]; const h = go(one, 40);
    const wrong = line(flat()); wrong.due = [due(0, 2)]; const w = go(wrong, 27), wd = wrong.due.concat().length + wrong.trains.length;
    const head = line(flat()); head.due = [due(0, 1), due(1, 0)]; const c = go(head, 40);
    const ends = {}; for (const mode of ['easy', 'medium', 'hard']) { const g = flat(mode); g.track[m.at(1, 0)] = WE; g.due = [due(0, 1)]; let t = 0; while (g.trains.length || g.due.length) { m.step(g, m.STEP, m.nothing()); t += m.STEP; if (t > 60) break; } ends[mode] = [t, g.hearts]; }
    // A held train stands, and goes on by itself.
    const hold = line(flat()); hold.due = [due(0, 1)]; go(hold, 5); const d0 = JSON.stringify(m.spot(hold.trains[0], 0)); m.holdTrain(hold, hold.trains[0].id); go(hold, 5); const still = JSON.stringify(m.spot(hold.trains[0], 0)) === d0; const hh = go(hold, 45);
    const hard = line(flat('hard')); hard.due = [due(0, 1)]; go(hard, 2); const nohold = m.holdTrain(hard, hard.trains[0].id) === undefined;
    // Danger is seen before it happens, and only then.
    const dg = line(flat()); dg.due = [due(0, 1), due(1, 0)]; go(dg, 1); const early = m.danger(dg, 4).size; let seen = 0; while (dg.trains.length === 2) { if (!seen && m.danger(dg, 4).size) seen = dg.time; m.step(dg, m.STEP, m.nothing()); } const lead = dg.time - seen;
    // Laying: a switch keeps the rail it is laid on, turns on the next tap, and needs free ground.
    const lg = line(flat()); const a = m.lay(lg, 3, 0, 8), c1 = lg.track[3], keeps = m.outOf(c1, 3) === 1 && m.outOf(c1, 1) === 3, down = []; for (let i = 0; i < 12; i++) { down.push(lg.track[3] >> 1); m.lay(lg, 3, 0, 8); }
    lg.land.ground[m.at(4, 3)] = m.WATER; lg.land.ground[m.at(5, 3)] = m.WOOD;
    const rules = [m.lay(lg, 4, 3, 3), m.lay(lg, 4, 3, 8), m.lay(lg, 4, 3, 2), m.lay(lg, 5, 3, 2), m.lay(lg, 0, 0, 2), m.lay(lg, 4, 3, 0), m.lay(lg, 4, 3, 0)].join();
    lg.due = [due(0, 1)]; go(lg, 1); const under = m.under(lg.trains[0])[0]; const busy = m.lay(lg, under % 10, Math.floor(under / 10), 2) !== 'laid';
    // A player that lays the suggested way, sends every train where it belongs and stops one when two are about to meet.
    const bot = (mode, seed) => {
      const g = m.newGame(mode, seed); let bad = false, first = 0;
      const lay = () => { for (const [i, c] of m.planOf(g)) { const q = g.track[i]; if (q !== c && !(q >= 8 && q >> 1 === c >> 1) && !m.busy(g, i)) { if (g.land.ground[i] !== m.GRASS && !(g.land.ground[i] === m.WATER && c <= 2)) bad = true; g.track[i] = c; } } };
      const reach = (x, y, f, to) => { const been = new Set(), q = [[x, y, f]]; while (q.length) { const [a, b, s] = q.pop(), k = `${a},${b},${s}`; if (a < 0 || b < 0 || a >= m.W || b >= m.H || been.has(k)) continue; been.add(k); const i = m.at(a, b); if (g.land.ground[i] === m.TOWN) { const t = g.land.towns[to]; if (t.x === a && t.y === b && t.gate === s) return true; continue; } const pt = m.pointsOf(g.track[i]); for (const o of pt && s === pt.stem ? pt.legs : [m.outOf(g.track[i], s)]) if (o >= 0) q.push([a + m.DX[o], b + m.DY[o], m.opp(o)]); } return false; };
      let n = 0;
      while (g.phase === 'play' && g.time < 200) {
        if (++n % 30 === 0) {
          lay();
          for (const t of g.trains) { let { x, y, b: s } = t.segs[t.segs.length - 1]; for (let k = 0; k < 2 && s >= 0; k++) { x += m.DX[s]; y += m.DY[s]; if (x < 0 || y < 0 || x >= m.W || y >= m.H) break; const f = m.opp(s), i = m.at(x, y), pt = m.pointsOf(g.track[i]); if (pt && f === pt.stem) { const good = [0, 1].filter((l) => reach(x + m.DX[pt.legs[l]], y + m.DY[pt.legs[l]], m.opp(pt.legs[l]), t.to)), want = good.length === 2 ? (f === 3 ? 0 : 1) : good[0]; if (want !== undefined && want !== pt.set) m.throwAt(g, x, y); } s = m.outOf(g.track[i], f); if (pt) break; } }
          const d = m.danger(g, 3), t = g.trains.filter((x) => d.has(x.id) && !x.held).sort((p, q) => q.id - p.id)[0]; if (t) m.holdTrain(g, t.id);
        }
        const w = m.nothing(); m.step(g, m.STEP, w); if (w.crash.length && !first) first = g.time;
      }
      return { bad, t: g.time, first: first || g.time };
    };
    const play = {}; for (const mode of ['easy', 'medium', 'hard']) { const list = Array.from({ length: 8 }, (_, i) => bot(mode, `bot${i}`)); play[mode] = { bad: list.some((x) => x.bad), least: Math.round(Math.min(...list.map((x) => x.t))), first: Math.round(Math.min(...list.map((x) => x.first))) }; }
    // The same seed: the same land and the same trains, whatever is done in between.
    const row = (seed, lay) => { const g = m.newGame('hard', seed), out = [g.land.ground.join('')]; if (lay) for (const [i, c] of m.planOf(g)) g.track[i] = c; g.hearts = 99; while (g.wave < 8) { const w = m.nothing(); m.step(g, 0.05, w); } return out + JSON.stringify(Array.from({ length: 6 }, (_, k) => m.waveOf(seed, 'hard', k, 30 * k))); };
    const k = JSON.parse(JSON.stringify(m.keptOf(dg))), full = line(flat()); full.land = m.landOf('test', 'easy'); full.track.fill(0); for (const [i, c2] of m.planOf(full)) full.track[i] = c2; full.due = [due(0, 1)]; go(full, 6); const kk = JSON.parse(JSON.stringify(m.keptOf(full))), back = m.gameFrom(kk);
    const bad = [{ ...kk, mode: 'x' }, { ...kk, seed: '<b>' }, { ...kk, hearts: 9 }, { ...kk, track: [1] }, { ...kk, track: kk.track.map(() => 1) }, { ...kk, time: -1e9 }, { ...kk, trains: [{ ...kk.trains[0], d: 99 }] }, { ...kk, trains: [{ ...kk.trains[0], segs: [] }] }, { ...kk, due: [{ ...due(0, 1), from: 9 }] }, undefined, {}]; void k;
    return { pts, home: h.home.length === 1 && h.home[0].town === 1 && one.home === 1, wrong: w.back.length === 1 && w.back[0].town === 1 && wrong.hearts === 3 && wd >= 1 && wrong.home === 0, crash: c.crash.length === 1 && c.crash[0].kind === 'meet' && head.hearts === 2 && !head.trains.length, ends,
      still, later: hh.home.length === 1, nohold, early, lead, keeps: a === 'laid' && keeps, turns: new Set(down).size, rules, busy, play, same: row('q1', true) === row('q1', false), other: row('q1') !== row('q2'), takes: !!back && JSON.stringify(m.keptOf(back)) === JSON.stringify(kk), refuses: bad.every((x) => !m.gameFrom(x)) };
  });
  check('all twelve switches lead where they are set, both legs lead to the stem', r.pts === 24);
  check('a train comes home on a line laid square by square', r.home);
  check('in a wrong town it turns round and costs nothing', r.wrong);
  check('two trains that meet are a crash and cost one heart', r.crash);
  check(`where the rails end a train waits on Easy, less on Medium, not on Hard (${JSON.stringify(r.ends)})`, r.ends.easy[0] > r.ends.medium[0] + 3 && r.ends.medium[0] > r.ends.hard[0] + 3 && r.ends.easy[1] === 2 && r.ends.hard[1] === 0);
  check('a stopped train stands and goes on by itself; on Hard none can be stopped', r.still && r.later && r.nohold);
  check(`danger shows ${r.lead.toFixed(1)} s ahead, and not before`, r.early === 0 && r.lead > 3 && r.lead < 4.3);
  check(`a switch keeps the rail under it and turns with every tap (${r.turns} ways)`, r.keeps && r.turns >= 4);
  check(`ground and water (${r.rules})`, r.rules === 'water,water,laid,land,land,gone,same' && r.busy);
  check(`a simple player lasts on every level (${JSON.stringify(r.play)})`, Object.values(r.play).every((x) => !x.bad) && r.play.easy.least >= 200 && r.play.easy.first >= 120 && r.play.medium.least >= 90 && r.play.hard.least >= 40);
  check('the same seed gives the same land and trains, another seed others', r.same && r.other);
  check('a kept game is taken back, a made-up one is not', r.takes && r.refuses);

  // The window on a computer: pick a piece, click a square.
  check('a new game waits', (await attr(p, 'trains')) === 'paused' && (await attr(p, 'building')) === 'true');
  await clear(p); await p.click('.trains button[name=tr-h]');
  check('picking a piece starts it', (await attr(p, 'trains')) === 'play');
  const click = async (x, y) => p.mouse.click(...(await spot(p, x, y)));
  await click(1, 0); check('a click lays the piece', (await track(p, 1, 0)) === 2 && (await heard(p)).includes('place'));
  await p.mouse.move(...(await spot(p, 2, 0))); await p.mouse.down(); await p.mouse.move(...(await spot(p, 4, 0)), { steps: 6 }); await p.mouse.move(...(await spot(p, 7, 0)), { steps: 9 }); await p.mouse.up();
  check('straight rails follow the mouse', (await Promise.all([2, 3, 4, 5, 6, 7].map((x) => track(p, x, 0)))).every((c) => c === 2));
  await p.click('.trains button[name=tr-sw]'); await click(8, 0);
  await p.click('.trains button[name=tr-v]'); for (let y = 1; y < 6; y++) await click(8, y);
  await p.keyboard.press('5'); await click(8, 6);
  check('key 5 picks the bend', (await track(p, 8, 6)) === 3);
  await p.click('.trains button[name=tr-switch]'); await click(3, 0); const s1 = await track(p, 3, 0); await click(3, 0); const s2 = await track(p, 3, 0);
  check('a switch is laid, and the next tap turns it', s1 >= 8 && s2 >= 8 && s1 >> 1 !== s2 >> 1);
  await p.click('.trains button[name=tr-h]'); await click(3, 0);
  check('with another piece picked a tap throws the switch', (await track(p, 3, 0)) === (s2 ^ 1) && (await heard(p)).includes('flip'));
  await p.click('.trains button[name=tr-remove]'); await click(3, 0); check('take away', (await track(p, 3, 0)) === 0);
  // Keys, also on a Russian layout.
  await p.keyboard.press('1'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'в', code: 'KeyD', bubbles: true }))); await p.keyboard.press('Enter');
  check('arrows, D on a Russian layout and Enter lay a piece too', (await track(p, 3, 0)) === 2);
  // Send them now: one line, two trains, so they meet.
  await p.evaluate(() => { const g = window.__trains.current; g.due = [{ at: 0, from: 0, to: 1, cars: 1, pace: 1.9 }, { at: 0, from: 1, to: 0, cars: 1, pace: 1.9 }]; g.next = 500; });
  await p.click('.trains button[name=tr-go]'); await p.waitForFunction(() => window.__trains.current.trains.length === 2);
  check('the first trains can be sent early', (await attr(p, 'building')) === 'false' && (await heard(p)).includes('whistle'));
  await p.waitForTimeout(1500); const id = await p.evaluate(() => { const g = window.__trains.current; return g.trains[0].id; });
  const where = await p.evaluate(async () => { const m = await import('/src/lib/games/trains.ts'), g = window.__trains.current, q = m.spot(g.trains[0], 0.3); return [q.x - 0.5, q.y - 0.5]; });
  await p.mouse.click(...(await spot(p, ...where))); await p.waitForTimeout(100);
  check('a click on a train stops it', (await p.evaluate((i) => window.__trains.current.trains.find((t) => t.id === i).held, id)) > 8);
  await p.waitForFunction(() => document.querySelector('.trains').dataset.hearts === '2', null, { timeout: 30000 });
  check('they were warned about, and the crash costs a heart', (await heard(p)).includes('check') && (await heard(p)).includes('boom') && (await attr(p, 'trains')) === 'play');
  await p.keyboard.press('p'); const t0 = await p.evaluate(() => window.__trains.current.time); await p.waitForTimeout(300);
  check('P pauses', (await attr(p, 'trains')) === 'paused' && (await p.evaluate(() => window.__trains.current.time)) === t0);
  // Each level its own game, kept on the device.
  await p.click('.trains button[name=tr-mode-hard]'); check('Hard has one heart and a game of its own', (await attr(p, 'hearts')) === '1' && (await attr(p, 'building')) === 'true');
  await p.click('.trains button[name=tr-mode-easy]'); check('the other game waited', (await attr(p, 'hearts')) === '2');
  // The kept land is the one of the seed: lay the plan, so that every rail lies where it may.
  await p.evaluate(async () => { const m = await import('/src/lib/games/trains.ts'), g = window.__trains.current; g.land = m.landOf(g.seed, g.mode); g.track.fill(0); for (const [i, c] of m.planOf(g)) g.track[i] = c; });
  await p.click('.trains button[aria-label="Close"]'); await p.waitForTimeout(300); await p.goto('about:blank'); await p.goto(`${URL}/games/trains/#play`); await p.waitForSelector('.trains[data-hearts="2"]');
  check('the running game is kept', Math.abs((await p.evaluate(() => window.__trains.current.time)) - t0) < 0.1 && (await p.evaluate(() => window.__trains.current.track.filter(Boolean).length)) > 15);
  // The end.
  await p.evaluate(() => { const g = window.__trains.current; g.hearts = 1; g.time = 83; g.track.fill(0); g.trains = []; g.due = [{ at: 0, from: 0, to: 1, cars: 1, pace: 2 }]; g.next = 500; });
  await p.keyboard.press('p'); await p.waitForSelector('.trains[data-trains=over]', { timeout: 30000 });
  check('the last heart ends it, with the time', /1:\d\d/.test(await p.textContent('.trains .gover')) && /your best time/.test(await p.textContent('.trains .gover')) && (await heard(p)).includes('over'));
  await p.click('.trains button[name=tr-again]'); check('New game', (await attr(p, 'trains')) === 'play' && (await attr(p, 'hearts')) === '3');
  const scene = (p, t) => p.evaluate(async (t) => { const m = await import('/src/lib/games/trains.ts'), n = m.newGame('easy', 'bot3'), g = window.__trains.current; Object.assign(g, n); g.time = -0.1; for (const [i, c] of m.planOf(g)) { const q = m.pointsOf(c); g.track[i] = q && q.stem === 1 ? c ^ 1 : c; } while (g.time < t) m.step(g, m.STEP, m.nothing()); }, t);
  await scene(p, 12); await p.waitForTimeout(300); await shot(p, 'computer');

  // A phone: the land stands upright, and a tap lays the piece as it is seen.
  const ph = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  check('phone: the land stands upright', (await attr(ph, 'turned')) === 'true');
  await clear(ph); await ph.tap('.trains button[name=tr-v]'); await ph.touchscreen.tap(...(await spot(ph, 1, 0)));
  check('phone: "up and down" is the rail that leads out of the first town', (await track(ph, 1, 0)) === 2);
  await ph.tap('.trains button[name=tr-ne]'); await ph.touchscreen.tap(...(await spot(ph, 2, 0)));
  check('phone: a bend lies as it looks in the tray', (await track(ph, 2, 0)) === 5);
  const fits = (p) => p.evaluate(() => { const c = document.querySelector('.trains canvas[tabindex]').getBoundingClientRect(), all = [...document.querySelectorAll('.trains .trtray button, .trains .gameacts button, .trains .trtop > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); return { ok: all.every((r) => r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1) && c.bottom <= innerHeight, cell: Math.min(c.width, c.height) / 7, tray: all[0] && Math.min(...[...document.querySelectorAll('.trains .trtray button')].map((e) => e.clientWidth)) }; });
  let f = await fits(ph); check(`phone: everything fits, squares of ${f.cell.toFixed(0)} px, pieces of ${f.tray} px`, f.ok && f.cell >= 40 && f.tray >= 34);
  await shot(ph, 'phone-build'); await scene(ph, 50); await ph.waitForTimeout(300); await shot(ph, 'phone');
  const speed = await ph.evaluate(async () => { const ts = []; let l = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); ts.push(n - l); l = n; } return ts.sort((x, y) => x - y)[20]; });
  check(`phone: the picture keeps up (a frame takes ${speed.toFixed(1)} ms)`, speed < 40);
  await ph.setViewportSize({ width: 320, height: 568 }); await ph.waitForTimeout(300); f = await fits(ph); check(`a small phone: everything fits, squares of ${f.cell.toFixed(0)} px`, f.ok && f.cell >= 28); await shot(ph, 'small-phone');
  await ph.setViewportSize({ width: 844, height: 390 }); await ph.waitForTimeout(400); f = await fits(ph); check(`phone held sideways: the land lies, squares of ${f.cell.toFixed(0)} px`, f.ok && f.cell >= 40 && (await attr(ph, 'turned')) === 'false'); await shot(ph, 'phone-on-its-side');
} catch (e) { console.log('ERROR', e.message); ok = false; }
if (errors.length) { console.log('page errors:', errors.slice(0, 5)); ok = false; }
await b.close();
console.log(ok ? 'trains OK' : 'trains FAILED');
process.exit(ok ? 0 : 1);
