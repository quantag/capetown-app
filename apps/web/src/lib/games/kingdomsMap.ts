// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Kingdoms, the land: makes a new map from a seed. A river runs from the mountains to the sea and splits the land;
 * three home castles, nine free ones, villages and ruins stand in it, and roads with bridges join all the castles.
 */
export const W = 38, H = 26;
/** One letter per tile: '.' grass, 'f' forest, 'h' hills, 'm' mountain, '~' sea, 'r' river, '#' the walls of a castle. */
export type Ground = '.' | 'f' | 'h' | 'm' | '~' | 'r' | '#';
export interface Land {
  ground: string;
  /** '1' where a road runs; on a river tile that is a bridge. */
  road: string;
  /** The river from its spring to the sea, tile by tile. */
  river: [number, number][];
}
export interface Spot { x: number; y: number }
export interface Made { land: Land; homes: Spot[]; free: Spot[]; villages: Spot[]; ruins: Spot[] }
export const at = (x: number, y: number) => y * W + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
export const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Smooth noise between 0 and 1 over the tiles, from a small table of random numbers. */
function noise(rnd: () => number, step: number) {
  const n = 64, t = Array.from({ length: n * n }, rnd), s = (v: number) => v * v * (3 - 2 * v);
  return (x: number, y: number) => {
    const a = x / step + 7, b = y / step + 7, i = Math.floor(a), j = Math.floor(b), u = s(a - i), v = s(b - j);
    const g = (p: number, q: number) => t[(q % n) * n + (p % n)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
}

/** The tiles a castle's walls stand on; its gate is (x, y). */
export const walls = (c: Spot): [number, number][] => [[c.x - 1, c.y - 1], [c.x, c.y - 1], [c.x + 1, c.y - 1], [c.x - 1, c.y], [c.x + 1, c.y]];

function attempt(rnd: () => number): Made | undefined {
  const fx = rnd() < 0.5, fy = rnd() < 0.5;
  const F = (x: number, y: number): [number, number] => [fx ? W - 1 - x : x, fy ? H - 1 - y : y];
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const g: Ground[] = Array(W * H).fill('.');
  const n1 = noise(rnd, 4), n2 = noise(rnd, 3), n3 = noise(rnd, 2.2);
  // The land as if the sea were at the bottom left, turned over by F.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sea = x / 13 + (H - 1 - y) / 7.5 + (n1(x, y) - 0.5) * 0.7;
    const peak = y - 2.4 - (n1(x + 9, y) - 0.5) * 4 + Math.max(0, x - 15) * 0.6;
    const [a, b] = F(x, y);
    g[at(a, b)] = sea < 1 ? '~' : peak < 0 ? 'm' : n2(x, y) > 0.6 || peak < 1.2 ? 'f' : n3(x + 20, y) > 0.8 ? 'h' : '.';
  }
  // The river, tile by tile, always to a neighbour that shares a side, until it meets the sea.
  const bends = [[int(20, 24), 0], [int(19, 23), 5], [int(15, 18), 10], [int(16, 19), 15], [int(12, 14), 20], [int(9, 11), H - 1]];
  const river: [number, number][] = [];
  let [cx, cy] = bends[0], met = false;
  const wet = () => { const [a, b] = F(cx, cy); if (g[at(a, b)] === '~') { met = true; river.push([a, b]); return; } g[at(a, b)] = 'r'; river.push([a, b]); };
  wet();
  for (const [tx, ty] of bends.slice(1)) while (!met && (cx !== tx || cy !== ty)) {
    const dx = tx - cx, dy = ty - cy;
    if (dy && (Math.abs(dy) >= Math.abs(dx) ? rnd() < 0.72 : rnd() < 0.3) || !dx) cy += Math.sign(dy); else cx += Math.sign(dx);
    wet();
  }
  if (!met) return undefined;
  // Which bank a tile is on: everything the first castle reaches without crossing the water.
  const flat = (x: number, y: number) => inside(x, y) && g[at(x, y)] !== '~' && g[at(x, y)] !== 'r';
  const fits = (c: Spot) => { for (let y = c.y - 2; y <= c.y + 1; y++) for (let x = c.x - 2; x <= c.x + 2; x++) if (!flat(x, y)) return false; return c.y >= 3 && c.y < H - 2; };
  const homes: Spot[] = [];
  for (const [x, y, r] of [[4, 10, 2], [32, 6, 2], [32, 19, 2]]) {
    let c: Spot | undefined;
    for (let k = 0; k < 60 && !c; k++) { const [a, b] = F(x + int(-1, 1), y + int(-r, r)); if (fits({ x: a, y: b })) c = { x: a, y: b }; }
    if (!c) return undefined;
    homes.push(c);
  }
  const bank = new Set<number>([at(homes[0].x, homes[0].y)]);
  for (const i of bank) for (const [dx, dy] of DIRS.slice(0, 4)) { const x = i % W + dx, y = Math.floor(i / W) + dy; if (flat(x, y)) bank.add(at(x, y)); }
  const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.25);
  const free: Spot[] = [];
  const pick = (want: number, near: boolean) => {
    for (let k = 0, gap = 8; want && k < 900; k++) {
      if (k % 100 === 99) gap -= 0.35;
      const c = { x: int(3, W - 4), y: int(3, H - 3) };
      if (bank.has(at(c.x, c.y)) !== near || !fits(c) || [...homes, ...free].some((o) => far(o, c) < gap)) continue;
      free.push(c); want--;
    }
    return !want;
  };
  if (!pick(3, true) || !pick(6, false)) return undefined;
  const all = [...homes, ...free];
  for (const c of all) {
    for (let y = c.y - 2; y <= c.y + 1; y++) for (let x = c.x - 2; x <= c.x + 2; x++) if (g[at(x, y)] === 'm' || g[at(x, y)] === 'h' || (y >= c.y - 1 && g[at(x, y)] === 'f')) g[at(x, y)] = '.';
    for (const [x, y] of walls(c)) g[at(x, y)] = '#';
  }
  // Roads: the shortest net that joins every castle, and a few more so that there is a choice of way.
  const road = Array(W * H).fill('0');
  const pairs = all.flatMap((a, i) => all.slice(i + 1).map((b, j) => ({ a: i, b: i + 1 + j, d: far(a, b) }))).sort((p, q) => p.d - q.d);
  const group = all.map((_, i) => i), extra: typeof pairs = [], net: typeof pairs = [];
  for (const p of pairs) { if (group[p.a] !== group[p.b]) { const old = group[p.b]; for (let i = 0; i < group.length; i++) if (group[i] === old) group[i] = group[p.a]; net.push(p); } else if (extra.length < 4 && p.d < 13) extra.push(p); }
  const lay = (a: Spot, b: Spot) => {
    const cost = Array(W * H).fill(Infinity), prev: number[][] = Array(W * H), done = new Set<number>();
    cost[at(a.x, a.y)] = 0;
    const open = new Set([at(a.x, a.y)]), goal = at(b.x, b.y);
    while (open.size) {
      let i = -1; for (const o of open) if (i < 0 || cost[o] < cost[i]) i = o;
      if (i === goal) break;
      open.delete(i); done.add(i);
      const x = i % W, y = Math.floor(i / W);
      for (const [dx, dy] of DIRS) {
        let nx = x + dx, ny = y + dy, c = 0; const over: number[] = [];
        // Over the water only straight ahead: that is where a bridge comes.
        while (inside(nx, ny) && g[at(nx, ny)] === 'r' && !(dx && dy) && over.length < 2) { over.push(at(nx, ny)); c += road[at(nx, ny)] === '1' ? 1 : 10; nx += dx; ny += dy; }
        if (!inside(nx, ny)) continue;
        const j = at(nx, ny), t = g[j];
        if (t === 'r' || t === '~' || t === '#' || done.has(j)) continue;
        c += (road[j] === '1' ? 0.45 : t === '.' ? 1 : t === 'f' ? 1.5 : t === 'h' ? 2 : 9) * (dx && dy ? 1.35 : 1) + n3(nx, ny + 30) * 0.5;
        if (cost[i] + c < cost[j]) { cost[j] = cost[i] + c; prev[j] = [i, ...over]; open.add(j); }
      }
    }
    if (cost[goal] === Infinity) return false;
    for (let i = goal; ;) { road[i] = '1'; if (g[i] !== 'r') g[i] = '.'; const p = prev[i]; if (!p) return true; for (const o of p.slice(1)) road[o] = '1'; i = p[0]; }
  };
  for (const p of [...net, ...extra]) if (!lay(all[p.a], all[p.b])) return undefined;
  const beside = (c: Spot) => DIRS.some(([dx, dy]) => inside(c.x + dx, c.y + dy) && road[at(c.x + dx, c.y + dy)] === '1');
  const sites: Spot[] = [];
  const site = (want: number, near: boolean, onRoad: boolean) => {
    const got: Spot[] = [];
    for (let k = 0; k < 1500 && got.length < want; k++) {
      const c = { x: int(2, W - 3), y: int(2, H - 3) }, i = at(c.x, c.y);
      if (bank.has(i) !== near || road[i] === '1' || beside(c) !== onRoad || !(g[i] === '.' || (!onRoad && (g[i] === 'f' || g[i] === 'h')))) continue;
      if (DIRS.some(([dx, dy]) => !flat(c.x + dx, c.y + dy)) || all.some((o) => far(o, { x: c.x, y: c.y + 0.5 }) < 3.4) || sites.some((o) => far(o, c) < 4)) continue;
      got.push(c); sites.push(c);
      for (const dx of [-1, 0, 1]) if (g[at(c.x + dx, c.y)] !== '#') g[at(c.x + dx, c.y)] = '.';
    }
    return got.length === want ? got : undefined;
  };
  const v1 = site(3, true, true), v2 = site(5, false, true), r1 = site(1, true, false), r2 = site(3, false, false);
  if (!v1 || !v2 || !r1 || !r2) return undefined;
  // Everything can be walked to from the first castle.
  const seen = new Set([at(homes[0].x, homes[0].y)]);
  for (const i of seen) for (const [dx, dy] of DIRS) { const x = i % W + dx, y = Math.floor(i / W) + dy, j = at(x, y); if (inside(x, y) && (road[j] === '1' || g[j] === '.' || g[j] === 'f' || g[j] === 'h')) seen.add(j); }
  if (![...all, ...sites].every((c) => seen.has(at(c.x, c.y)))) return undefined;
  return { land: { ground: g.join(''), road: road.join(''), river }, homes, free, villages: [...v1, ...v2], ruins: [...r1, ...r2] };
}

/** A new land; tries again until everything has its place. */
export function makeLand(rnd: () => number): Made { for (;;) { const m = attempt(rnd); if (m) return m; } }
