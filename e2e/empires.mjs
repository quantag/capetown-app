// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Empires, the strategy game in real time: the lands that are made, gathering, building, training, fights, the
// computer's town, what is read back from the store; then the window by mouse and by finger, a game that is kept, its
// end, and how it fits on a phone. Runs on the public games page, so it needs only the web app, no sign-in.
// `node e2e/empires.mjs [rules|computer|phone|sideways]` runs one part.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:5173', PART = process.argv[2];
const SHOTS = '/mnt/project-files/capetown/empires';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
let ok = true;
const check = (name, v, more) => { console.log(`${name}:`, !!v, v ? '' : more ?? ''); if (!v) ok = false; };
const mk = async (opts) => {
  const p = await (await b.newContext(opts)).newPage(); p.setDefaultTimeout(20000);
  // Without a graphics chip a frame takes long: a rest after each one lets the mouse through.
  await p.addInitScript(() => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 60); window.cancelAnimationFrame = (n) => clearTimeout(n); });
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto('about:blank'); await p.goto(`${URL}/games/empires/#play`); await p.waitForSelector('button[name=em-start-easy]'); await p.waitForFunction(() => window.__empires); return p;
};
const attr = (p, a) => p.getAttribute('.empires', `data-${a}`);
/** The same land for every run, with time that passes only when the test says so. */
const begin = async (p) => { await p.click('button[name=em-start-easy]'); await p.evaluate(() => { window.__empires.view.zoom(0.55); }); await p.evaluate(async () => { const m = await import('/src/lib/games/empires.ts'), E = window.__empires, g = m.newGame('easy', 12345); window.M = m; g.ai.at = 1e9; E.game.current = g; E.hud.current = { sel: [] }; E.view.world(g); if (!window.__full) E.view.bare(); E.act.current.again(); }); await p.waitForFunction(() => document.querySelector('.empires').dataset.empires === 'play'); };
const pass = (p, s) => p.evaluate((s) => { const g = window.__empires.game.current; for (let t = 0; t < s && !g.end; t += 0.2) window.M.run(g, 0.2); window.__empires.act.current.again(); }, s);
/** Where a point of the land is on the page, after the picture has caught up. */
const spot = async (p, x, y) => { const f = await p.evaluate(() => window.__empires.view.frames); await p.waitForFunction((f) => window.__empires.view.frames > f + 1, f); const at = await p.evaluate(([x, y]) => window.__empires.view.at(x, y, window.__empires.game.current), [x, y]), q = await p.locator('.emover').boundingBox(); return { x: q.x + at.x, y: q.y + at.y }; };
const look = (p, x, y) => p.evaluate(([x, y]) => window.__empires.view.look(x, y), [x, y]);
const fits = (p) => p.evaluate(() => { const w = document.querySelector('.empires').getBoundingClientRect(); return [...document.querySelectorAll('.empires button, .embar, .emmini')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < w.left - 1 || r.right > w.right + 1 || r.bottom > innerHeight + 1 || e.scrollWidth > e.clientWidth + 2); }).map((e) => e.name || e.className); });

const parts = {
  rules: async () => {
    const p = await mk({ viewport: { width: 500, height: 500 } });
    const r = await p.evaluate(async () => {
      const m = await import('/src/lib/games/empires.ts'), out = {}, vill = (g, o = 0) => g.units.filter((u) => u.o === o && u.k === 'villager'), go = (g, s) => { for (let t = 0; t < s && !g.end; t += 0.2) { m.run(g, 0.2); g.ev.length = 0; } };
      // Every land joins the two towns, and gives both food, wood and gold near home.
      let joined = 0, fair = 0; for (let s = 1; s <= 25; s++) { const g = m.newGame('easy', s * 7919), u = vill(g)[0]; g.units = [u]; g.ai.at = 1e9; g.builds = g.builds.filter((q) => q.k === 'hall'); g.ai.clock = 1e9; const H = g.builds.find((q) => q.o === 1); m.order(g, [u.id], { x: 0, y: 0, build: H.id }); for (let t = 0; t < 180 && u.act !== 'fight'; t += 0.2) m.run(g, 0.2); if (u.act === 'fight' && m.gapTo(H, u.x, u.y) < 2) joined++; else (out.lost ??= []).push([s, u.act, u.x, u.y, u.job, u.wait, H.x, H.y]); if ([0, 1].every((o) => ['food', 'wood', 'gold'].every((k) => m.nearestRes(g, k, g.base[o].x, g.base[o].y, 16) >= 0))) fair++; }
      out.joined = joined; out.fair = fair;
      const g = m.newGame('easy', 12345); g.ai.at = 1e9; const [a, c, d, e] = vill(g), b0 = g.base[0], had = { ...g.res[0] };
      for (const [u, k] of [[a, 'food'], [c, 'wood'], [d, 'gold']]) m.order(g, [u.id], { x: 0, y: 0, tile: m.nearestRes(g, k, b0.x, b0.y) });
      go(g, 60); out.gather = ['food', 'wood', 'gold'].every((k) => g.res[0][k] >= had[k] + 10);
      let at; for (let r = 4; r < 12 && !at; r++) for (let n = 0; n < 24 && !at; n++) { const x = Math.round(b0.x + Math.cos(n) * r), y = Math.round(b0.y + Math.sin(n) * r); if (m.canPlace(g, 0, 'house', x, y)) at = { x, y }; }
      const cap = m.capOf(g, 0), wood = g.res[0].wood, h = m.place(g, 0, 'house', at.x, at.y, [e.id]); out.paid = g.res[0].wood === wood - 40; out.taken = !m.canPlace(g, 0, 'house', at.x, at.y); go(g, 40); out.house = h.built && m.capOf(g, 0) === cap + 5;
      const hall = g.builds[0], n = g.units.length; g.res[0] = { food: 60, wood: 0, gold: 0 }; out.train = m.train(g, hall.id, 'villager') === '' && m.train(g, hall.id, 'villager') === 'cost' && m.train(g, hall.id, 'knight') === 'no'; go(g, 14); out.born = g.units.filter((u) => u.o === 0).length === n - g.units.filter((u) => u.o === 1).length + 1 || vill(g).length === 5;
      g.res[0].food = 5000; let k = 0; while (m.train(g, hall.id, 'villager') === '' && k < 20) k++; out.queue = k === m.QUEUE;
      // What is kept comes back the same, and nonsense does not.
      const back = JSON.parse(JSON.stringify(m.keepable(g))), v = m.visOf(g).map((q) => (q ? 1 : 0)), s = await import('/src/lib/storage.ts');
      await m.saveEmpires({ level: 'hard', best: { easy: 1200, hard: 'x' }, game: back }); const L = await m.loadEmpires(); out.kept = L.level === 'hard' && L.best.easy === 1200 && !L.best.hard && L.game.units.length === g.units.length && L.game.res[0].food === g.res[0].food && m.visOf(L.game).every((q, i) => (q > 0) === (v[i] > 0)); go(L.game, 20);
      let bad = true; for (const f of [(q) => { q.units.push(null); }, (q) => { q.builds[0].k = 'toString'; }, (q) => { q.units[0].job = { t: 'gather', i: 0, r: '__proto__' }; }, (q) => { q.res = null; }, (q) => { q.builds[0].x = 95; }, (q) => { q.seed = 'a'; }, (q) => { q.time = -900; }, (q) => { q.units[0].x = -4; }]) { const q = structuredClone(back); f(q); await s.secureSet('empires', { level: 'easy', best: {}, game: q }); const l = await m.loadEmpires().catch(() => null); if (!l || l.game) bad = false; } out.bad = bad; await s.secureDelete('empires');
      // Left alone, the computer builds a town, comes and wins, the harder the sooner; a strong army beats it.
      out.ends = m.LEVELS.map((l) => { const q = m.newGame(l, 777); go(q, 1800); return q.end === 'lost' ? Math.round(q.time) : 0; });
      const w = m.newGame('hard', 777), one = w.units[0]; for (let i = 0; i < 30; i++) w.units.push({ ...one, id: w.next++, k: 'knight', hp: 170, x: w.base[1].x - 8 + (i % 6), y: w.base[1].y + 5 + Math.floor(i / 6), job: undefined, path: undefined }); m.order(w, w.units.filter((u) => u.k === 'knight').map((u) => u.id), { x: 0, y: 0, build: w.builds[1].id }); go(w, 90); out.won = w.end === 'won' && m.score(w) > 3000 && m.score(w) <= m.SCORE_MAX;
      return out;
    });
    check('one town can walk to the other on every land', r.joined === 25, JSON.stringify(r.lost)); check('food, wood and gold lie near both towns', r.fair === 25, r.fair);
    check('villagers bring food, wood and gold home', r.gather); check('a house costs wood, takes its place and makes room', r.paid && r.taken && r.house, JSON.stringify(r)); check('training takes food, time and a place in the queue', r.train && r.born && r.queue, JSON.stringify(r));
    check('a kept game comes back the same', r.kept); check('nonsense in the store is dropped', r.bad); check('left alone the computer wins, the harder the sooner', r.ends.every(Boolean) && r.ends[0] > r.ends[1] && r.ends[1] > r.ends[2], r.ends.join()); check('thirty knights take the Town Hall', r.won);
  },
  computer: async () => {
    // Without a graphics chip a frame takes long, so the window is small and the pictures are looked at elsewhere.
    const p = await mk({ viewport: { width: 800, height: 600 } }); await begin(p);
    const v = await p.evaluate(() => { const g = window.__empires.game.current, u = g.units.find((q) => q.o === 0); return { x: u.x, y: u.y, id: u.id, t: window.M.nearestRes(g, 'food', u.x, u.y) }; });
    await look(p, v.x, v.y); let q = await spot(p, v.x, v.y); await p.mouse.click(q.x, q.y - 6); await p.waitForFunction(() => document.querySelector('.empires').dataset.sel === '1'); check('a click chooses a villager', true);
    await look(p, (v.t % 96) + 0.5, Math.floor(v.t / 96) + 0.5); q = await spot(p, (v.t % 96) + 0.5, Math.floor(v.t / 96) + 0.5); await p.mouse.click(q.x, q.y, { button: 'right' });
    check('a right click on a bush sends them to gather', await p.waitForFunction((id) => window.__empires.game.current.units.find((u) => u.id === id).job?.t === 'gather', v.id, { timeout: 5000 }).catch(() => 0));
    await look(p, v.x, v.y); const a = await spot(p, v.x - 2, v.y - 2), z = await spot(p, v.x + 5, v.y + 2); const pull = async () => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + z.x) / 2, (a.y + z.y) / 2, { steps: 3 }); await p.mouse.move(z.x, z.y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(300); };
    // A pull moves the land with the hand and leaves who is chosen alone; with Shift, or after Frame, it is a frame.
    const sel = await attr(p, 'sel'); await pull(); const m = await spot(p, v.x - 2, v.y - 2); check('a pull moves the map with the mouse', Math.hypot(m.x - z.x, m.y - z.y) < 30 && (await attr(p, 'sel')) === sel, JSON.stringify([a, z, m]));
    await look(p, v.x, v.y); await spot(p, v.x, v.y); await p.click('button[name=em-box]'); await pull(); check('Frame makes a pull choose several', Number(await attr(p, 'sel')) >= 3, await attr(p, 'sel')); await p.click('button[name=em-box]');
    await p.evaluate(() => window.__empires.act.current.choose([])); await p.keyboard.down('Shift'); await pull(); await p.keyboard.up('Shift');
    check('a pull with Shift gathers several', Number(await attr(p, 'sel')) >= 3, await attr(p, 'sel'));
    await p.click('button[name=em-plan-house]'); check('a building is planned', (await attr(p, 'placing')) === 'house');
    const site = await p.evaluate(() => { const g = window.__empires.game.current, c = g.base[0]; for (let r = 4; r < 9; r++) for (let n = 0; n < 30; n++) { const x = Math.round(c.x + Math.cos(n) * r), y = Math.round(c.y + Math.sin(n) * r); if (window.M.canPlace(g, 0, 'house', x, y)) return { x, y }; } }); await look(p, site.x, site.y + 1);
    q = await spot(p, site.x + 1, site.y + 1); await p.mouse.move(q.x, q.y); await p.mouse.click(q.x, q.y); check('a click puts it there and takes the wood', await p.waitForFunction(() => document.querySelector('.empires').dataset.wood === '160' && window.__empires.game.current.builds.some((b) => b.o === 0 && b.k === 'house'), null, { timeout: 5000 }).catch(() => 0));
    for (let i = 0; i < 5 && !/\/11$/.test(await p.textContent('.emres.pop b')); i++) await pass(p, 40); check('the house makes room for five more', /\/11$/.test(await p.textContent('.emres.pop b')), await p.textContent('.emres.pop b'));
    await p.click('button[name=em-home]'); check('Town chooses the Town Hall', await p.waitForFunction(() => document.querySelector('.empires').dataset.selb === 'hall', null, { timeout: 3000 }).catch(() => 0)); await p.click('button[name=em-train-villager]'); await p.waitForSelector('[data-emqueue="1"]'); await pass(p, 12); check('a fifth villager is trained', await p.evaluate(() => window.__empires.game.current.units.filter((u) => u.o === 0).length === 5));
    await p.click('button[name=em-pause]'); await p.waitForSelector('button[name=em-resume]'); const t = await p.evaluate(() => window.__empires.game.current.time); await p.waitForTimeout(500); check('paused, no time passes', t === await p.evaluate(() => window.__empires.game.current.time)); await p.click('button[name=em-resume]');
    const f = await p.evaluate(() => window.__empires.view.frames); await p.keyboard.down('ArrowRight'); await p.waitForFunction((f) => window.__empires.view.frames > f + 4, f); await p.keyboard.up('ArrowRight');
    await p.click('.empires button[aria-label="Close"]'); await p.waitForTimeout(400); await p.goto('about:blank'); await p.goto(`${URL}/games/empires/#play`); await p.waitForSelector('button[name=em-continue]'); await p.waitForFunction(() => window.__empires); await p.click('button[name=em-continue]'); await p.waitForFunction(() => document.querySelector('.empires').dataset.pop === '5'); check('the game goes on after it was closed', true);
    await p.evaluate(() => { const g = window.__empires.game.current; g.builds = g.builds.filter((q) => q.o === 0); }); await p.evaluate(async () => { const g = window.__empires.game.current; g.end = undefined; const h = { id: g.next++, o: 1, k: 'hall', x: Math.floor(g.base[0].x) + 6, y: Math.floor(g.base[0].y) - 2, hp: 1, built: true, prog: 1, queue: [], qt: 0, cd: 0, seen: true }; g.builds.push(h); const u = g.units.find((q) => q.o === 0); u.x = h.x + 2; u.y = h.y + 4.5; u.job = { t: 'hit', id: h.id }; u.path = undefined; });
    await p.waitForSelector('.empires[data-empires=over]', { timeout: 60000 }); check('the end says that it is won, with points', /fallen/.test(await p.textContent('.emover2 b')) && /points/.test(await p.textContent('.emover2 span')));
    await p.click('button[name=em-start-medium]'); await p.waitForFunction(() => document.querySelector('.empires').dataset.empires === 'play' && document.querySelector('.empires').dataset.level === 'medium'); check('another land begins', true); check('nothing stands out of the window', !(await fits(p)).length, (await fits(p)).join());
  },
  phone: async () => {
    const p = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await begin(p);
    const v = await p.evaluate(() => { const g = window.__empires.game.current, u = g.units.find((q) => q.o === 0); return { x: u.x, y: u.y, id: u.id, t: window.M.nearestRes(g, 'food', u.x, u.y) }; });
    await look(p, v.x, v.y); let q = await spot(p, v.x, v.y); await p.touchscreen.tap(q.x, q.y - 6); await p.waitForFunction(() => document.querySelector('.empires').dataset.sel === '1'); check('a tap chooses a villager', true); check('phone: all buttons fit with villagers chosen', !(await fits(p)).length, (await fits(p)).join());
    await look(p, (v.t % 96) + 0.5, Math.floor(v.t / 96) + 0.5); q = await spot(p, (v.t % 96) + 0.5, Math.floor(v.t / 96) + 0.5); await p.touchscreen.tap(q.x, q.y); check('a tap on a bush sends them to gather', await p.waitForFunction(() => window.__empires.game.current.units.some((u) => u.o === 0 && u.job?.t === 'gather'), null, { timeout: 5000 }).catch(() => 0));
    await p.click('button[name=em-plan-house]'); const site = await p.evaluate(() => { const g = window.__empires.game.current, c = g.base[0]; for (let r = 4; r < 9; r++) for (let n = 0; n < 30; n++) { const x = Math.round(c.x + Math.cos(n) * r), y = Math.round(c.y + Math.sin(n) * r); if (window.M.canPlace(g, 0, 'house', x, y)) return { x, y }; } }); await look(p, site.x + 1, site.y + 1); q = await spot(p, site.x + 1, site.y + 1); await p.touchscreen.tap(q.x, q.y); await p.click('button[name=em-build-here]:enabled'); check('a tap and Build here put a house down', await p.waitForFunction(() => window.__empires.game.current.builds.some((b) => b.o === 0 && b.k === 'house'), null, { timeout: 5000 }).catch(() => 0));
    await p.click('button[name=em-home]'); await p.waitForSelector('button[name=em-train-villager]'); check('phone: all buttons fit with the Town Hall chosen', !(await fits(p)).length, (await fits(p)).join());
    await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(500); check('a small phone: all buttons fit', !(await fits(p)).length && (await p.locator('.emmap').boundingBox()).height > 200, `${(await fits(p)).join()} ${(await p.locator('.emmap').boundingBox()).height}`);
  },
  sideways: async () => {
    const p = await mk({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); await begin(p); await p.evaluate(() => { const E = window.__empires; E.act.current.choose([E.game.current.units.find((u) => u.o === 0).id]); });
    await p.waitForSelector('button[name=em-plan-house]'); const m = await p.locator('.emmap').boundingBox(); check('sideways the land is beside the buttons', m.width > 480 && m.height > 290, JSON.stringify(m)); check('sideways: all buttons fit', !(await fits(p)).length, (await fits(p)).join()); await p.screenshot({ path: `${SHOTS}/sideways.png` }).catch(() => {});
  },
};
for (const [name, run] of Object.entries(parts)) if (!PART || PART === name) try { await run(); } catch (e) { check(`${name} runs to its end`, false, e.message.slice(0, 500)); } finally { for (const c of b.contexts()) await c.close(); }
check('no errors in the console', !errors.length, errors.slice(0, 3).join(' | ').slice(0, 900));
await b.close(); process.exit(ok ? 0 : 1);
