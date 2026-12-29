// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Penguins, the puzzle of a line of penguins and their jobs: every level can be won and none is won by doing nothing
// (the runs come from tools/penguins-solve.ts), the same jobs give the same end, a job is given by a press on a
// penguin, the clock stands and goes, a won level is kept and opens the next one, the keys, the sounds, and how it
// fits on a phone. Runs on the public games page, so it needs only the web app, no sign-in.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/mnt/project-files/capetown/penguins';
const RUNS = [
  [[4,0,"dig"],[17,3,"dig"]], // 1: 6 of 6
  [[10,0,"bore"],[25,6,"bore"]], // 2: 8 of 8
  [[4,0,"bridge"]], // 3: 8 of 8
  [[39,1,"stairs"],[58,1,"stairs"]], // 4: 8 of 8
  [[2,0,"stop"],[42,4,"dig"]], // 5: 7 of 8
  [[9,0,"glide"],[12,1,"glide"],[14,2,"glide"],[22,3,"glide"],[24,4,"glide"],[25,6,"glide"],[28,5,"glide"],[34,7,"glide"]], // 6: 8 of 8
  [[2,0,"dig"]], // 7: 10 of 10
  [[10,0,"bridge"],[12,0,"stairs"],[20,2,"stairs"]], // 8: 10 of 10
  [[3,0,"stop"],[34,0,"dig"],[72,2,"bore"],[83,0,"glide"]], // 9: 10 of 10
  [[5,1,"bridge"],[12,1,"stairs"]], // 10: 9 of 10
  [[36,8,"bridge"],[37,0,"stairs"],[66,7,"dig"]], // 11: 12 of 12
  [[42,0,"bore"],[47,1,"stairs"],[47,0,"stairs"]], // 12: 12 of 12
];
const b = await chromium.launch();
const errors = [];
let ok = true;
const check = (name, v) => { console.log(`${name}:`, v); if (!v) ok = false; };
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/penguins/#play`); await p.waitForSelector('.penguins canvas');
  return p;
};
const attr = (p, a) => p.getAttribute('.penguins', `data-${a}`);
const heard = (p) => p.evaluate(() => [...globalThis.__capetownSfx]);
/** Plays a run through the window itself: the clock stands, jobs and steps go in by hand. */
const play = (p, run) => p.evaluate((run) => {
  const h = window.__penguins, g = h.game.current; let k = 0;
  h.hold();
  while (!g.over) { while (k < run.length && run[k][0] === g.t) { if (!h.hand(run[k][1], run[k][2])) return false; k++; } h.tick(); }
  return true;
}, run);
/** Where penguin `i` is on the page. */
const where = (p, i) => p.evaluate((i) => { const q = window.__penguins.game.current.pens[i], r = document.querySelector('.penguins canvas').getBoundingClientRect(); return { x: r.left + (q.x + 0.5) / 16 * r.width, y: r.top + (q.y + 0.5) / 11 * r.height }; }, i);

try {
  const p = await mk({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const r = await p.evaluate(async (RUNS) => {
    const m = await import('/src/lib/games/penguins.ts');
    const out = { levels: m.LEVELS.length, shape: true, won: [], idle: [], same: true, all: m.ALL, sum: 0, jobs: true, bad: false };
    m.LEVELS.forEach((L, lv) => {
      if (L.map.length !== m.H || L.map.some((row) => row.length !== m.W) || L.map.join('').split('H').length !== 2 || L.map.join('').split('N').length !== 2 || L.need > L.total) out.shape = false;
      out.sum += L.total;
      const g = m.replay(lv, RUNS[lv]), again = m.replay(lv, RUNS[lv]);
      out.won.push(!!g && m.won(g) && g.over);
      if (!g || !again || g.saved !== again.saved || g.t !== again.t || String(g.cells) !== String(again.cells)) out.same = false;
      // No run uses more of a job than the level gives.
      if (g && m.JOBS.some((j) => g.left[j] < 0)) out.jobs = false;
      const idle = m.replay(lv, []);
      out.idle.push(!!idle && !m.won(idle));
    });
    // A job that is not there, a penguin that is not there, a job twice: all refused.
    const g = m.newGame(0); m.step(g); m.step(g);
    out.bad = !m.give(g, 0, 'bridge') && !m.give(g, 7, 'dig') && m.give(g, 0, 'dig') && !m.give(g, 0, 'dig') && g.left.dig === 1;
    // A fall of three is fine, a fall of four is not, and open wings carry any fall.
    const fall = (lv, wings) => { const q = m.newGame(lv); for (let i = 0; i < 40; i++) { if (wings && q.pens[0] && !q.pens[0].glide) m.give(q, 0, 'glide'); m.step(q); } return [q.saved, q.lost]; };
    out.deep = fall(5, false); out.wings = fall(5, true);
    return out;
  }, RUNS);
  check('twelve levels, each 16 by 11 with one hole and one nest', r.levels === 12 && r.shape && r.sum === r.all && r.all === 110);
  check('every level is won by its run', r.won.length === 12 && r.won.every(Boolean));
  check('no level is won by doing nothing', r.idle.every(Boolean));
  check('the same jobs at the same steps give the same end', r.same && r.jobs);
  check('a job that is not there or is given twice is refused', r.bad);
  check('a deep fall loses a penguin, open wings save it', r.deep[0] === 0 && r.deep[1] > 0 && r.wings[0] > 0);

  // The window: the card before the level, then a job given with the mouse.
  check('the level opens with its card', (await attr(p, 'penguins')) === 'intro' && /The way home/.test(await p.textContent('.penguins .pgcard')) && (await attr(p, 'job')) === 'dig');
  await shot(p, 'intro');
  await p.click('.penguins button[name=pg-go]');
  await p.waitForFunction(() => Number(document.querySelector('.penguins').dataset.out) >= 1);
  await p.click('.penguins button[name=pg-pause]');
  check('Pause stops the clock', (await attr(p, 'penguins')) === 'paused');
  const t0 = await attr(p, 't'); await p.waitForTimeout(700);
  check('nothing moves while it stands', (await attr(p, 't')) === t0);
  const at = await where(p, 0); await p.mouse.click(at.x, at.y);
  check('a press on a penguin gives it the job', (await p.getAttribute('.penguins [name=pg-job-dig] b', 'data-left')) === '1' && (await p.evaluate(() => window.__penguins.game.current.pens[0].doing)) === 'dig');
  await p.mouse.click(at.x, at.y);
  check('the same job is not given twice', (await p.getAttribute('.penguins [name=pg-job-dig] b', 'data-left')) === '1' && /cannot take/.test(await p.textContent('.penguins [data-pgstatus]')));
  await p.keyboard.press('Space');
  check('Space lets the clock go on', (await attr(p, 'penguins')) === 'play');
  await p.keyboard.press('f');
  check('F is fast', (await p.getAttribute('.penguins [name=pg-fast]', 'aria-pressed')) === 'true');
  await p.waitForSelector('.penguins[data-penguins=over]', { timeout: 40000 });
  await shot(p, 'end');
  check('the level ends by itself, won with a slope dug early', (await attr(p, 'end')) === 'won' && Number(await attr(p, 'home')) >= 5);
  const snd = await heard(p);
  check('the sounds of a level', ['start', 'pick', 'score', 'win'].every((x) => snd.includes(x)));
  await p.keyboard.press('f');

  // The next level, by its run; a level in play for the picture.
  await p.click('.penguins button[name=pg-next]');
  check('Next level opens level 2', (await attr(p, 'level')) === '2' && (await attr(p, 'penguins')) === 'intro');
  await p.click('.penguins button[name=pg-go]');
  await p.evaluate(() => { const h = window.__penguins; h.hold(); for (let i = 0; i < 10; i++) h.tick(); h.hand(0, 'bore'); for (let i = 0; i < 8; i++) h.tick(); });
  await p.waitForTimeout(300); await shot(p, 'play');
  check('the run wins level 2', (await play(p, RUNS[1].slice(1))) && (await attr(p, 'end')) === 'won' && (await attr(p, 'home')) === '8');
  check('three stars when everybody is home', (await p.getAttribute('.penguins .pgstars', 'data-stars')) === '3');
  // Doing nothing loses, and says so.
  await p.click('.penguins button[name=pg-prev]'); await p.click('.penguins button[name=pg-go]');
  await play(p, []);
  check('too few at home is a lost level', (await attr(p, 'end')) === 'lost' && /Try again/.test(await p.textContent('.penguins .gover')));
  await p.waitForTimeout(400);
  await p.reload(); await p.waitForSelector('.penguins canvas');
  check('won levels are kept', (await attr(p, 'level')) === '1' && /^[56]$/.test(await p.textContent('.penguins [data-best]')) && !(await p.isDisabled('.penguins [name=pg-next-level]')));
  for (let i = 0; i < 2; i++) await p.click('.penguins [name=pg-next-level]');
  check('one level past the first open one can be opened', (await attr(p, 'level')) === '3' && !(await p.isDisabled('.penguins [name=pg-next-level]')));
  await p.click('.penguins [name=pg-next-level]');
  check('and no further', (await attr(p, 'level')) === '4' && (await p.isDisabled('.penguins [name=pg-next-level]')));

  // A phone: everything on the screen, a job by touch.
  const ph = await mk({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const fits = () => ph.evaluate(() => { const a = document.querySelector('.penguins .gameacts').getBoundingClientRect(), m = document.querySelector('.penguins .body'), f = document.querySelector('.penguins .gfield').getBoundingClientRect(); return a.bottom <= innerHeight && m.scrollWidth <= m.clientWidth && f.width >= 340; });
  check('phone: the field, the jobs and the buttons fit', await fits());
  await ph.tap('.penguins button[name=pg-go]');
  await ph.waitForFunction(() => Number(document.querySelector('.penguins').dataset.out) >= 1);
  await ph.tap('.penguins button[name=pg-pause]');
  const fp = await where(ph, 0); await ph.touchscreen.tap(fp.x, fp.y);
  check('phone: a tap gives the job', (await ph.evaluate(() => window.__penguins.game.current.pens[0].doing)) === 'dig');
  await shot(ph, 'phone');
  const small = await mk({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  check('small phone: it fits too', await small.evaluate(() => { const a = document.querySelector('.penguins .gameacts').getBoundingClientRect(), m = document.querySelector('.penguins .body'); return a.bottom <= innerHeight + 1 && m.scrollWidth <= m.clientWidth; }));
  const side = await mk({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  check('phone on its side: field, jobs and buttons side by side', await side.evaluate(() => { const a = document.querySelector('.penguins .gameacts').getBoundingClientRect(), f = document.querySelector('.penguins .gfield').getBoundingClientRect(), j = document.querySelector('.pgjobs').getBoundingClientRect(); return a.bottom <= innerHeight + 1 && f.height >= 250 && j.left >= f.right - 1; }));
  await shot(side, 'phone-side');
  check('no errors on the page', errors.length === 0);
  if (errors.length) console.log(errors);
} catch (e) { console.log('FAILED', e); ok = false; }
await b.close();
console.log(ok ? 'PENGUINS OK' : 'PENGUINS FAILED');
process.exit(ok ? 0 : 1);
