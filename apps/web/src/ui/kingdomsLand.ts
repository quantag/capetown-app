// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { H, W, at, type Ground } from '../lib/games/kingdomsMap';
import { castleAt, type Game } from '../lib/games/kingdoms';
import { Pix, bridge, fir, hex, inkOf, mixed, peak, rand, rock, type RGB } from './kingdomsArt';

/** The land of Kingdoms as one pixel picture: grass, water, sand and roads by distance, then all that stands on it. */
export const T = 24;
export interface Painted { canvas: HTMLCanvasElement; /** where the water glitters */ glints: [number, number][]; /** a place at sea for the ship */ sea?: [number, number] }

const near = (n: number, i: number) => Math.min(n - 1, Math.max(0, i));
/** Rounds the corners of a line of points. */
function soft(p: [number, number][], times = 2): [number, number][] {
  for (; times; times--) { const q: [number, number][] = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } q.push(p[p.length - 1]); p = q; }
  return p;
}
/** For every pixel the distance to the nearest of the lines, as far as `r`. */
function reach(lines: [number, number][][], w: number, h: number, r: number): Float32Array {
  const d = new Float32Array(w * h).fill(99);
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], vx = bx - ax, vy = by - ay, n = vx * vx + vy * vy || 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(h - 1, Math.max(ay, by) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(w - 1, Math.max(ax, bx) + r); x++) {
      const t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / n)), q = Math.hypot(x - ax - t * vx, y - ay - t * vy);
      if (q < d[y * w + x]) d[y * w + x] = q;
    }
  }
  return d;
}

export function paintLand(g: Game): Painted {
  const w = W * T, h = H * T, p = new Pix(w, h), r = rand(g.castles.reduce((n, c) => n * 31 + c.x * 7 + c.y, 17)), L = g.land;
  const tab = Float32Array.from({ length: 4096 }, r), s = (v: number) => v * v * (3 - 2 * v);
  const noise = (x: number, y: number, k: number) => { const a = x / k, b = y / k, i = Math.floor(a), j = Math.floor(b), u = s(a - i), v = s(b - j), q = (m: number, n: number) => tab[((n & 63) << 6) | (m & 63)]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  const g0 = (x: number, y: number) => L.ground[at(near(W, x), near(H, y))] as Ground, road = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && L.road[at(x, y)] === '1';
  const mid = (x: number, y: number): [number, number] => [x * T + T / 2, y * T + T / 2];
  // The river begins beyond the edge and runs on into the sea.
  const pts = L.river.map(([x, y]) => mid(x, y)); if (pts.length) pts.unshift([pts[0][0], L.river[0][1] === 0 ? -T : L.river[0][1] === H - 1 ? h + T : pts[0][1]]);
  if (pts.length > 2) { const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]]; pts.push([b[0] + (b[0] - a[0]) * 2, b[1] + (b[1] - a[1]) * 2]); }
  const river = reach(pts.length > 1 ? [soft(pts, 3)] : [], w, h, 18);
  const ways: [number, number][][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (road(x, y)) {
    const gate = (i: number, j: number): [number, number] => (castleAt(g, i, j) ? [mid(i, j)[0], mid(i, j)[1] + 8] : mid(i, j));
    if (road(x + 1, y)) ways.push([gate(x, y), gate(x + 1, y)]);
    if (road(x, y + 1)) ways.push([gate(x, y), gate(x, y + 1)]);
    for (const dx of [1, -1]) if (road(x + dx, y + 1) && !road(x + dx, y) && !road(x, y + 1)) ways.push([gate(x, y), gate(x + dx, y + 1)]);
  }
  const way = reach(ways, w, h, 8);
  const sea = (x: number, y: number) => { const a = (x - T / 2) / T, b = (y - T / 2) / T, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, q = (m: number, n: number) => (g0(m, n) === '~' ? 1 : 0); return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  const pal = (l: string[]): RGB[] => l.map(hex), GRASS = pal(['#3f8a1f', '#4b9a24', '#58a82a', '#68b732', '#7cc63c']), DEEP = pal(['#114a94', '#165caa', '#1c70c0', '#2a88d4', '#4aa8e6', '#8fd4f6']), SAND = pal(['#c79f5e', '#e2c083', '#f2d9a2']), BANK = pal(['#6e5232', '#9c7a48', '#c9a768']), ROAD = pal(['#a8803f', '#cfa45c', '#e2bf7c', '#f0d69c']);
  const step = (l: RGB[], v: number) => l[Math.min(l.length - 1, Math.max(0, Math.floor(v)))];
  const glints: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, fine = tab[(x * 7 + y * 131) & 4095], wob = (noise(x, y, 7) - 0.5) * 5, sv = sea(x, y) + (noise(x, y, 9) - 0.5) * 0.34;
    let c: RGB;
    if (sv > 0.5) {
      const deep = Math.min(1, (sv - 0.5) * 2.4), wave = Math.sin(y * 0.9 + noise(x, y, 16) * 14) > 0.82 && noise(x + 50, y, 6) > 0.55;
      c = sv < 0.54 ? (fine > 0.4 ? [236, 250, 255] : DEEP[5]) : step(DEEP, 4.4 - deep * 3.4 + (fine - 0.5) * 0.5 + (wave ? 1 : 0));
      if (deep > 0.4 && fine > 0.995) glints.push([x, y]);
    } else if (river[i] + wob * 0.3 < 8.5) {
      const d = river[i] + wob * 0.3, streak = noise(x, y, 5) + noise(x + 90, y + 30, 11);
      c = step(DEEP, 3.6 - (d < 4 ? 0.8 : 0) + (streak > 1.25 ? 1 : 0) + (fine - 0.5) * 0.7 + (d > 7.3 ? 1 : 0));
      if (d < 5 && fine > 0.992) glints.push([x, y]);
    } else if (river[i] + wob * 0.3 < 12 && sv < 0.34) c = step(BANK, (river[i] - 8.2) * 0.8 + (fine - 0.5) * 1.6);
    else if (sv > 0.27) c = step(SAND, 2.4 - (sv > 0.45 ? 1 : 0) + (fine - 0.6) * 1.4);
    else {
      const lush = noise(x, y, 40) * 1.6 + noise(x + 200, y, 10) * 1.2 + (fine - 0.5) * 1.5;
      c = step(GRASS, 0.7 + lush);
      if (sv > 0.23) c = mixed(c, GRASS[0], 0.6);
      if (way[i] + wob * 0.22 < 4.4) { const q = way[i] + wob * 0.22; c = q > 3.5 ? ROAD[0] : step(ROAD, 1.6 + (fine - 0.5) * 1.8 + (noise(x, y, 3) > 0.62 ? 0.8 : 0)); }
      else if (way[i] < 6) c = mixed(c, GRASS[0], 0.5);
      // A thin net of tiles, as on a map for a game.
      if (x % T === 0 || y % T === 0) c = mixed(c, [16, 60, 20], 0.2);
    }
    p.px[i] = inkOf(c);
  }
  // Everything that stands, from the back to the front.
  const firs = Array.from({ length: 9 }, (_, i) => fir(i + 1)), rocks = Array.from({ length: 5 }, (_, i) => rock(i + 1, 14 + i * 2)), peaks = Array.from({ length: 9 }, (_, i) => peak(i + 3, 40 + Math.floor(i / 3) * 20 + (i % 3) * 4, 25 + Math.floor(i / 3) * 20 + (i % 3) * 2));
  // How many tiles of mountain lie behind this one: a peak never hides the open land behind the range.
  const behind = (x: number, y: number) => { let n = 0; while (n < 2 && (y - n - 1 < 0 || g0(x, y - n - 1) === 'm')) n++; return n; };
  const things: { y: number; x: number; s: Pix }[] = [], put = (list: Pix[], x: number, y: number) => { const q = list[Math.floor(r() * list.length)]; things.push({ x: Math.round(x - q.w / 2), y: Math.round(y), s: q }); };
  const dry = (x: number, y: number, m = 8) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return true; const i = y * w + x; return river[i] > 12 && way[i] > m && sea(x, y) < 0.3; };
  const clear = (x: number, y: number) => !g.castles.some((c) => Math.abs(x - c.x * T - 12) < 50 && y > c.y * T - 56 && y < c.y * T + 32) && !g.sites.some((q) => Math.abs(x - q.x * T - 12) < 32 && y > q.y * T - 18 && y < q.y * T + 30);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = g0(x, y), [a, b] = mid(x, y);
    if (t === 'f') for (const [dx, dy] of [[-7, -5], [6, -6], [-3, 5], [8, 7]]) { const q = a + dx + (r() - 0.5) * 6, z = b + dy + 5 + (r() - 0.5) * 5; if (dry(q, z) && clear(q, z)) put(firs, q, z); }
    if (t === 'm') { if ((x + y * 2) % 3 !== 1 || r() < 0.25) { const k = behind(x, y); put(peaks.slice(k * 3, k * 3 + 3), a + (r() - 0.5) * 12, b + 12); }; if (r() < 0.12 && g0(x, y + 1) !== 'm') put(firs, a, b + 14); }
    if (t === 'h') { for (let k = 0; k < 2; k++) { const q = a + (k ? 7 : -5) + (r() - 0.5) * 6, z = b + (k ? 8 : 1); if (dry(q, z) && clear(q, z)) put(rocks, q, z); } }
    if (t === '~' && r() < 0.05 && sea(a, b) < 1.1 && sea(a + 20, b) > 0.8) put(rocks, a, b);
    if (t === '.') {
      const q = a + (r() - 0.5) * 16, z = b + (r() - 0.5) * 16, k = r();
      if (dry(q, z, 9) && clear(q, z)) {
        if (k < 0.07) put(firs, q, z + 5);
        else if (k < 0.34) { const col = ['#ffffff', '#ffe14d', '#ffb0d0', '#ffe14d'][Math.floor(r() * 4)]; for (let n = 0; n < 7; n++) { const fx = q + (r() - 0.5) * 16, fy = z + (r() - 0.5) * 9; if (dry(fx, fy, 6)) { p.set(fx, fy + 1, '#2f7420'); p.set(fx, fy, col); if (n % 2) p.set(fx + 1, fy, col); } } }
        else if (k < 0.7) for (let n = 0; n < 4; n++) { const fx = q + (r() - 0.5) * 14, fy = z + (r() - 0.5) * 10; if (dry(fx, fy, 6)) { p.set(fx, fy, '#2f7a1c'); p.set(fx + 1, fy - 1, '#93d64c'); p.set(fx + 2, fy, '#2f7a1c'); } }
      }
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (road(x, y) && g0(x, y) === 'r') { const [a, b] = mid(x, y), across = road(x - 1, y) || road(x + 1, y), s1 = bridge(across && !(road(x, y - 1) && road(x, y + 1))); p.put(s1, a - 18, b - 17); }
  for (const t of things.sort((q, z) => q.y - z.y)) {
    // A soft shadow on the ground, then the thing itself.
    for (let i = 2; i < t.s.w - 2; i++) for (let j = -1; j < 2; j++) { const x = t.x + i + 2, y = t.y + j, k = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && ((x + y) & 1 || !j)) { const v = p.px[k]; p.px[k] = inkOf([(v & 255) * 0.62, ((v >> 8) & 255) * 0.66, ((v >> 16) & 255) * 0.72]); } }
    p.put(t.s, t.x, t.y - t.s.h + 1);
  }
  let spot: [number, number] | undefined, far = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g0(x, y) === '~') { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (y + j >= 0 && y + j < H && x + i >= 0 && x + i < W && g0(x + i, y + j) === '~') n++; if (n > far) { far = n; spot = mid(x, y); } }
  return { canvas: p.canvas(), glints, sea: spot };
}
