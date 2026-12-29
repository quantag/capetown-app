// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Boom (code id "cellars"): the levels are sound, the rules do what they say, and a test player gets through
// every level from the first to the last. Run: cd apps/server && npx tsx ../web/test/cellars.test.ts
import * as m from '../src/lib/games/cellars';

let bad = 0;
const check = (name: string, v: boolean, more = '') => { if (!v) { bad++; console.log('FAIL', name, more); } };
const near = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const cellOf = (g: m.Game, p: { x: number; y: number }) => Math.floor(p.y) * g.w + Math.floor(p.x);
const sides = (g: m.Game, i: number) => [i - g.w, i + 1, i + g.w, i - 1].filter((j) => j >= 0 && j < g.kind.length && Math.abs((j % g.w) - (i % g.w)) <= 1);

/** Whether the player can get from one cell into the next, now or after a door or a lift has moved. */
const barrels = new Set<number>();
function canGo(g: m.Game, i: number, j: number, all = false): boolean {
  if (barrels.has(j)) return false;
  if (g.diag[j]) return false;
  const k = g.kind[j], mv = g.movers[g.moverAt[j]], from = g.movers[g.moverAt[i]];
  if (k === m.WALL || k === m.SWITCH || k === m.EXIT) return false;
  const low = from?.lift ? from.lo : g.fl[i], high = from?.lift ? from.hi : g.fl[i];
  const door = k === m.DOOR ? mv : from && !from.lift ? from : undefined;
  if (door && door.hi - Math.max(k === m.DOOR ? door.lo : g.fl[j], low) < m.TALL) return false;
  if (k === m.DOOR) { if (!all && (((mv.gate || mv.trap) && mv.pos < 1) || (mv.key && !g.keys[mv.key]))) return false; return mv.lo - high <= m.STEP_UP; }
  if (k === m.LIFT) return mv.lo - high <= m.STEP_UP;
  if (g.ce[j] - Math.max(g.fl[j], low) < m.TALL) return false;
  return g.fl[j] - high <= m.STEP_UP;
}
/** Steps from a cell to every cell the player can get to. */
function reach(g: m.Game, from: number, all = false): Int16Array {
  const f = new Int16Array(g.kind.length).fill(-1), q = [from]; f[from] = 0;
  for (let n = 0; n < q.length; n++) for (const j of sides(g, q[n])) if (f[j] < 0 && canGo(g, q[n], j, all)) { f[j] = f[q[n]] + 1; q.push(j); }
  return f;
}

// The levels as drawn.
for (let level = 1; level <= m.LEVELS.length; level++) {
  const L = m.LEVELS[level - 1], g = m.newGame(); m.startLevel(g, level);
  check(`level ${level}: nothing is wrong with the map`, m.levelFaults(L).length === 0, m.levelFaults(L).map((f) => f.text).join(' '));
  check(`level ${level}: every row is as long as the first`, L.plan.every((r) => r.length === L.plan[0].length));
  check(`level ${level}: you start on a floor`, g.kind[cellOf(g, g)] === m.OPEN);
  for (const t of [...g.monsters, ...g.items, ...g.decor]) check(`level ${level}: ${'kind' in t ? t.kind : ''} at ${Math.floor(t.x)},${Math.floor(t.y)} stands on a floor`, g.kind[cellOf(g, t)] === m.OPEN || g.kind[cellOf(g, t)] === m.LIFT);
  for (const o of g.monsters) check(`level ${level}: ${m.KINDS[o.kind].name} at ${Math.floor(o.x)},${Math.floor(o.y)} has room to stand`, g.ce[cellOf(g, o)] - g.fl[cellOf(g, o)] >= m.KINDS[o.kind].tall);
  const open = reach(g, cellOf(g, g), true);
  const exits = [...g.kind.keys()].filter((i) => g.kind[i] === m.EXIT);
  check(`level ${level}: there is one way out`, exits.length === 1);
  check(`level ${level}: the way out can be reached`, exits.some((i) => sides(g, i).some((j) => open[j] >= 0)));
  for (const t of g.items) check(`level ${level}: ${t.kind} at ${Math.floor(t.x)},${Math.floor(t.y)} can be reached`, open[cellOf(g, t)] >= 0);
  const first = reach(g, cellOf(g, g));
  for (const key of ['red', 'blue', 'yellow'] as const) if (g.movers.some((o) => o.key === key)) check(`level ${level}: the ${key} key is there`, g.items.some((t) => t.kind === key));
  check(`level ${level}: not everything is open from the start`, !exits.some((i) => sides(g, i).some((j) => first[j] >= 0)));
  if (g.movers.some((o) => o.gate)) check(`level ${level}: the gate has its switch`, [...g.kind].includes(m.SWITCH));
}

// The rules, tried on a small map of their own.
const YARD: m.Level = {
  name: 'Yard', par: 150, face: 0, wall: m.W_STONE, floor: m.F_STONE, roof: m.F_WOOD,
  legend: {
    _: { c: 2.6, ct: m.F_SKY, ft: m.F_DIRT, l: 12, wt: m.W_ROCK }, '.': { c: 1.2, l: 9 }, ',': { l: 5 }, 1: { f: 0.2, c: 1.6 }, 2: { f: 0.4, c: 1.6 }, 3: { f: 0.6, c: 1.6 },
    '=': { f: 0.6, c: 1.6, l: 10, ft: m.F_WOOD }, '-': { f: -0.8, c: 1.2, l: 7, ft: m.F_ROCK, wt: m.W_ROCK }, '~': { f: -0.2, c: 1.2, ft: m.F_TOXIC, hurt: 5 },
  },
  plan: [
    'RRRRRRRRRRRRRRRRRRRRRR',
    'R______R############RR',
    'R______R......#====#RR',
    'R______R......#====#RR',
    'R______D......123==#RR',
    'R______R......#====#RR',
    'R_____/R~~~...#====#RR',
    'RRRRRRRR###D########RR',
    'RRRRRRRR#,,,,,#RRRRRRR',
    'RRRRRRRR#,###,######RR',
    'RRRRRRRR#,,,#,r..E--#R',
    'RRRRRRRR###(#,#..E--XR',
    'RRRRRRRRRR#,#,#..E--#R',
    'RRRRRRRRRRR##########R',
  ],
  things: 'P2,4 r18,2 d11,12',
};
{
  check('the small map is in order', m.levelFaults(YARD).length === 0, JSON.stringify(m.levelFaults(YARD)));
  let g = m.customGame(YARD); m.begin(g);
  const hound = g.monsters[0]; g.monsters = []; g.left = 0;
  const all = m.nothing();
  const steps = (n: number, input?: [number, number, number, boolean]) => { for (let i = 0; i < n; i++) { if (input) m.setInput(g, ...input); m.step(g, all); } };
  const x0 = g.x; steps(30, [1, 0, 0, false]);
  check('walking forward moves east', g.x > x0 + 1 && Math.abs(g.y - 4.5) < 0.01);
  const a0 = g.a; steps(30, [0, 0, 1, false]);
  check('turning right makes the angle grow', g.a > a0 + 1);
  g.a = 0; g.x = 2.5; g.y = 4.5; steps(1, [0, 0, 0, true]);
  check('a shot takes one bullet', g.ammo[m.BULLETS] === 49 && all.shot === m.PISTOL + 1);
  steps(1, [0, 0, 0, true]); check('and the next one has to wait', g.ammo[m.BULLETS] === 49);
  // A monster in front is hit; one behind a wall is not.
  const foe = (kind: number, x: number, y: number): m.Monster => { const o = { kind, x, y, z: m.floorAt(g, x, y), hp: m.KINDS[kind].hp, state: m.ASLEEP, t: 0, wait: 9, fired: false, hurt: 0, walked: 0 }; g.monsters.push(o); g.left++; return o; };
  const husk = foe(m.HUSK, 5.5, 4.5), hidden = foe(m.HUSK, 10.5, 4.5);
  steps(40, [0, 0, 0, true]); steps(1, [0, 0, 0, false]);
  check('shots hit the monster in front', husk.hp < 30 && hidden.hp === 30, `${husk.hp} ${hidden.hp}`);
  steps(300, [0, 0, 0, true]);
  check('and kill it, for points', husk.state === m.DEAD && g.score >= 100 && g.kills >= 1, `${husk.state} ${g.score}`);
  check('a dead husk leaves its bullets', g.items.some((i) => i.kind === 'clip' && Math.abs(i.x - husk.x) < 0.01));
  // A slanted wall: a shot ends on it, and a body slides along it.
  check('a look ends at a slanted wall', Math.abs(m.trace(g, 4.5, 6.5, 0.5, 1, 0, 0, 40) - 2) < 1e-6, `${m.trace(g, 4.5, 6.5, 0.5, 1, 0, 0, 40)}`);
  g.fire = false; g.x = 4.5; g.y = 6.4; g.a = 0; steps(90, [1, 0, 0, false]);
  check('and a body slides along it', g.x > 6 && g.y < 6 && m.openness(3, g.x - 6, g.y - 6) > 0, `${g.x} ${g.y}`);
  // The door opens when walked into, and shuts again behind you.
  g.fire = false; g.x = 6.5; g.y = 4.5; g.a = 0; hidden.state = m.DEAD;
  const door = g.movers[g.moverAt[4 * g.w + 7]];
  steps(20, [1, 0, 0, false]);
  check('walking into a door opens it', door.dir > 0 || door.pos > 0);
  steps(120, [1, 0, 0, false]);
  check('and lets you through', g.x > 8);
  steps(400, [0, 0, 0, false]);
  check('it shuts again', door.pos === 0 && m.solidAt(g, 7, 4));
  // Stairs are walked up, a ledge is not.
  g.x = 13.5; g.y = 4.5; g.a = 0; steps(90, [1, 0, 0, false]);
  check('stairs are walked up', Math.abs(g.z - 0.6) < 0.01 && g.x > 17, `${g.z} ${g.x}`);
  g.x = 13.5; g.y = 2.5; g.z = 0; g.a = 0; steps(60, [1, 0, 0, false]);
  check('a wall stops you', g.x < 14);
  // A key brings company: the wall behind which the hound sleeps slides away, and it is awake.
  g.monsters = [hound]; g.left = 1; g.x = 13.5; g.y = 9.5; g.z = 0; steps(1, [0, 0, 0, false]);
  const wall = g.movers.find((o) => o.trap === 'red')!;
  check('the wall is shut until the key is taken', wall.pos === 0 && hound.state === m.ASLEEP);
  g.items = [{ kind: 'red', x: 13.5, y: 9.5, taken: false }]; steps(60, [0, 0, 0, false]);
  check('then it opens and the hound is awake', wall.pos === 1 && hound.state !== m.ASLEEP, `${wall.pos} ${hound.state}`);
  g.monsters = []; g.keys.red = false;
  // The red door wants its key.
  g.x = 13.5; g.y = 10.5; g.z = 0; g.a = 0; Object.assign(all, m.nothing()); steps(30, [1, 0, 0, false]);
  check('a key door stays shut without the key', all.locked === 'red' && g.x < 14);
  g.keys.red = true; steps(150, [1, 0, 0, false]);
  check('and opens with it', g.x > 15);
  // The lift goes down under you and the switch ends the level.
  steps(240, [1, 0, 0, false]);
  check('the lift takes you down', g.z < -0.7 && g.x > 18, `${g.z} ${g.x}`);
  g.y = 11.5; Object.assign(all, m.nothing()); steps(60, [1, 0, 0, false]);
  check('the last switch ends the level', all.cleared && all.bonus >= m.POINTS.level && g.won && g.phase === 'over');
  // A shrike flies: over a step no husk can climb.
  g = m.customGame(YARD); m.begin(g); g.monsters = []; g.x = 12.5; g.y = 3.5; g.z = 0; const bird = foe(m.SHRIKE, 9.5, 3.5); bird.z = m.HOVER; bird.state = m.CHASE; steps(60, [0, 0, 0, false]);
  check('a shrike stays in the air', bird.z > 0.25, `${bird.z}`);
  // Harm, armour, a lost life.
  g.monsters = []; g.x = 9; g.y = 6.5; g.z = 0;
  steps(120, [0, 0, 0, false]);
  check('the green pool burns', g.health < 100, `${g.health}`);
  g = m.newGame(); m.startLevel(g, 2); const kept = m.kept(g);
  check('what is kept can be read again', !!m.gameFrom(kept) && m.gameFrom(kept)!.level === 2 && !m.gameFrom({ level: 9, score: 0, lives: 3 }) && !!m.gameFrom({ level: 3, score: 10, lives: 2 }));
}

/** The test player: shoots what it sees, fetches what it needs, throws the switch and walks to the way out. */
function pilot(g: m.Game) {
  const eye = g.z + m.EYE;
  let foe: m.Monster | undefined, fd = 1e9;
  for (const o of g.monsters) {
    if (o.state >= m.DYING || o.kind === m.BARREL) continue;
    const d = Math.hypot(o.x - g.x, o.y - g.y), k = m.KINDS[o.kind];
    if (d < 13 && d < fd && m.sees(g, g.x, g.y, eye, o.x, o.y, o.z + k.tall * 0.6)) { foe = o; fd = d; }
  }
  if (foe) {
    const diff = near(Math.atan2(foe.y - g.y, foe.x - g.x) - g.a), big = m.KINDS[foe.kind].hp >= 200;
    const pick = big && fd > 3 && g.has & (1 << m.LAUNCHER) && g.ammo[m.ROCKETS] ? m.LAUNCHER : fd < 6 && g.has & (1 << m.SHOTGUN) && g.ammo[m.SHELLS] ? m.SHOTGUN : g.has & (1 << m.RIPPER) && g.ammo[m.BULLETS] > 20 ? m.RIPPER : g.ammo[m.BULLETS] ? m.PISTOL : g.has & (1 << m.SHOTGUN) && g.ammo[m.SHELLS] ? m.SHOTGUN : g.ammo[m.ROCKETS] && fd > 3 ? m.LAUNCHER : m.BAR;
    m.choose(g, pick);
    m.turnBy(g, Math.max(-0.14, Math.min(0.14, diff)));
    const melee = !m.KINDS[foe.kind].far;
    let ahead = pick === m.BAR ? 1 : melee && fd < 2.6 ? -1 : 0, aside = g.shots.some((s) => !s.mine) || !melee ? (Math.floor(g.time * 0.9) % 2 ? 1 : -1) : 0;
    // Nobody steps back into the slag.
    const c = Math.cos(g.a), s = Math.sin(g.a), burns = (x: number, y: number) => { const i = cellOf(g, { x, y }); return i >= 0 && i < g.burn.length && g.burn[i] > 0; };
    if (burns(g.x - s * aside * 0.7, g.y + c * aside * 0.7)) aside = burns(g.x + s * aside * 0.7, g.y - c * aside * 0.7) ? 0 : -aside;
    if (burns(g.x + c * ahead * 0.7, g.y + s * ahead * 0.7)) ahead = 0;
    m.setInput(g, ahead, aside, 0, Math.abs(diff) < 0.18);
    return;
  }
  barrels.clear(); for (const o of g.monsters) if (o.kind === m.BARREL && o.state < m.DYING) barrels.add(cellOf(g, o));
  const from = cellOf(g, g), f = reach(g, from);
  // What to fetch, nearest first; then the switch; then the way out.
  let goal = -1, best = 1e9, face = -1;
  const want = (t: m.Item) => t.kind === 'red' || t.kind === 'blue' || t.kind === 'yellow' || (t.kind === 'shotgun' && !(g.has & (1 << m.SHOTGUN))) || (t.kind === 'ripper' && !(g.has & (1 << m.RIPPER))) || (t.kind === 'launcher' && !(g.has & (1 << m.LAUNCHER)))
    || ((t.kind === 'med' || t.kind === 'vial') && g.health <= 70) || (t.kind === 'armour' && g.armour <= 50) || (t.kind === 'clip' && g.ammo[m.BULLETS] < 150) || (t.kind === 'shells' && g.ammo[m.SHELLS] < 40) || (t.kind === 'rockets' && g.ammo[m.ROCKETS] < 15);
  for (const t of g.items) { const i = cellOf(g, t); if (!t.taken && want(t) && f[i] >= 0 && f[i] < best) { best = f[i]; goal = i; } }
  if (goal < 0) for (const kind of [m.SWITCH, m.EXIT]) {
    if (goal >= 0 || (kind === m.SWITCH && g.switched)) continue;
    for (let i = 0; i < g.kind.length; i++) if (g.kind[i] === kind) for (const j of sides(g, i)) if (f[j] >= 0 && f[j] < best) { best = f[j]; goal = j; face = i; }
  }
  if (goal < 0) { m.setInput(g, 0, 0, 0.5, false); return; }
  // The next cell on the shortest way there.
  let to = goal;
  if (from !== goal) { const way = new Int16Array(g.kind.length).fill(-1), q = [from]; way[from] = from; for (let n = 0; n < q.length && way[goal] < 0; n++) for (const j of sides(g, q[n])) if (way[j] < 0 && canGo(g, q[n], j)) { way[j] = q[n]; q.push(j); } while (way[to] !== from && way[to] >= 0) to = way[to]; }
  const at = from === goal && face >= 0 ? face : to;
  // What a monster dropped may lie at the edge of its cell.
  const here = from === goal && face < 0 ? g.items.find((t) => !t.taken && want(t) && cellOf(g, t) === goal) : undefined;
  const tx = here ? here.x : (at % g.w) + 0.5, ty = here ? here.y : Math.floor(at / g.w) + 0.5, diff = near(Math.atan2(ty - g.y, tx - g.x) - g.a);
  m.turnBy(g, Math.max(-0.16, Math.min(0.16, diff)));
  m.setInput(g, Math.abs(diff) < 0.5 ? 1 : 0, 0, 0, false);
}

// The test player walks all the levels, one after the other, with what it carries along.
{
  const g = m.newGame();
  let lost = 0;
  for (let level = 1; level <= m.LEVELS.length; level++) {
    m.begin(g);
    let steps = 0, done = false;
    while (steps < 60 * 60 * 12 && g.phase !== 'over') {
      const what = m.nothing();
      pilot(g); m.step(g, what); steps++;
      if (what.lost) { lost++; m.begin(g); }
      if (what.cleared) { done = true; break; }
    }
    console.log(`level ${level}: ${done ? 'done' : 'NOT done'} in ${Math.round(steps / 60)} s, health ${Math.ceil(g.health)}, lives ${g.lives}, score ${g.score}, at ${g.x.toFixed(1)},${g.y.toFixed(1)} z ${g.z.toFixed(2)} left ${g.left} ammo ${g.ammo} keys ${JSON.stringify(g.keys)}`);
    check(`the test player gets through level ${level}`, done);
    if (!done) break;
  }
  check('the test player ends the game as won', g.won && g.phase === 'over', `${g.won} ${g.phase}`);
  check('and loses no more than one life on the way', lost <= 1, `${lost}`);
  check('the score fits a challenge', g.score > 0 && g.score < 100_000, `${g.score}`);
}

console.log(bad ? `${bad} FAILED` : 'ok cellars');
process.exit(bad ? 1 : 0);
