// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BURN, COLOURS, CRATE, FUSE, H, ROCK, SPIRAL, W, at, closesIn, type Game, type Happened } from '../lib/games/bomber';
import { HIGH, LOOKS, T, album, groundPic, isFind, type Pic } from './bomberArt';

/**
 * Draws Bomber on a canvas. The picture is W by H cells of T dots; the canvas is a whole number of times larger, so
 * every dot is a clean square, and the browser fits it to the window. The ground with its blocks is painted once
 * for a round and touched up when a cell changes; everything that moves is put down fresh in each frame.
 */
interface Bit { x: number; y: number; vx: number; vy: number; z: number; vz: number; t: number; life: number; c: string; s: number }
interface Word { x: number; y: number; t: number; text: string; c: string }
export interface View { fit: () => void; frame: (g: Game, now: number, still: boolean, names?: (string | undefined)[]) => void; happened: (g: Game, h: Happened) => void; reset: () => void }

export function bomberView(cv: HTMLCanvasElement): View {
  const c = cv.getContext('2d')!, pics = album();
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let k = 3, bits: Bit[] = [], words: Word[] = [], shake = 0, last = 0;
  let base: HTMLCanvasElement | null = null, baseOf = '', seen = new Uint8Array(0);
  const puffs: { x: number; y: number; t: number }[] = [];
  const fit = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1), n = Math.max(1, Math.min(5, Math.ceil(cv.clientWidth * dpr / (W * T) - 0.15)));
    if (cv.width !== W * T * n) { cv.width = W * T * n; cv.height = H * T * n; }
    k = n;
  };
  const put = (p: Pic, x: number, y: number) => c.drawImage(p, Math.round(x * k) / k, Math.round(y * k) / k);

  /** One cell of the kept picture: its ground, the shade of what stands above it, and what stands on it. */
  const cell = (b: CanvasRenderingContext2D, g: Game, ground: Pic, x: number, y: number) => {
    const v = g.cells[at(x, y)], th = (g.round - 1) % LOOKS.length;
    b.drawImage(ground, x * T, y * T, T, T, x * T, y * T, T, T);
    if (v === ROCK) b.drawImage(pics.block(th), x * T, y * T);
    else if (v === CRATE) b.drawImage(pics.crate(th), x * T, y * T);
    else {
      const up = y > 0 && g.cells[at(x, y - 1)]; if (up === ROCK || up === CRATE) { b.fillStyle = 'rgba(8,16,30,.3)'; b.fillRect(x * T, y * T, T, 4); }
      const left = x > 0 && g.cells[at(x - 1, y)]; if (left === ROCK || left === CRATE) { b.fillStyle = 'rgba(8,16,30,.16)'; b.fillRect(x * T, y * T, 2, T); }
    }
  };
  let floor: Pic | null = null;
  const settle = (g: Game) => {
    const id = `${g.round}.${g.seed}`;
    if (id !== baseOf || !base) {
      baseOf = id; floor = groundPic((g.round - 1) % LOOKS.length, W, H, g.seed % 99991);
      base = document.createElement('canvas'); base.width = W * T; base.height = H * T; seen = new Uint8Array(W * H).fill(255); bits = []; words = [];
    }
    const b = base.getContext('2d')!;
    for (let n = 0; n < seen.length; n++) if (seen[n] !== g.cells[n]) {
      const x = n % W, y = (n / W) | 0; seen[n] = g.cells[n];
      cell(b, g, floor!, x, y); if (y + 1 < H) cell(b, g, floor!, x, y + 1); if (x + 1 < W) cell(b, g, floor!, x + 1, y);
    }
  };
  const burst = (x: number, y: number, n: number, colours: string[], fast: number, size = 2) => { if (calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (0.4 + Math.random()) * fast; bits.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, z: 4, vz: 30 + Math.random() * 60, t: 0, life: 0.4 + Math.random() * 0.45, c: colours[i % colours.length], s: 1 + Math.floor(Math.random() * size) }); } };

  const frame = (g: Game, now: number, still: boolean, names?: (string | undefined)[]) => {
    fit(); settle(g);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
    c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false; c.globalAlpha = 1;
    shake = Math.max(0, shake - dt * 5);
    if (shake > 0 && !calm) c.translate(Math.round(Math.sin(now / 17) * shake * 2 * k) / k, Math.round(Math.cos(now / 13) * shake * 2 * k) / k);
    c.drawImage(base!, 0, 0);
    // The fourth mine lies in the night; what moves and burns stays bright.
    if ((g.round - 1) % LOOKS.length === 3) { c.fillStyle = 'rgba(14,16,60,.2)'; c.fillRect(0, 0, W * T, H * T); }
    // A shadow grows where the roof will come down next.
    if (g.phase === 'play' && g.t > 60) for (let n = g.closed; n < SPIRAL.length; n++) { const s = closesIn(g, SPIRAL[n]); if (s > 1.6) break; const x = SPIRAL[n] % W, y = (SPIRAL[n] / W) | 0, r = Math.round((1 - s / 1.6) * 11); if (g.cells[at(x, y)] === ROCK) continue; c.fillStyle = 'rgba(10,8,16,.5)'; c.fillRect(x * T + 12 - r, y * T + 12 - r, r * 2, r * 2); }
    // The finds lie and bob a little.
    for (let n = 0; n < g.cells.length; n++) if (isFind(g.cells[n])) { const x = n % W, y = (n / W) | 0; c.fillStyle = 'rgba(8,16,30,.3)'; c.fillRect(x * T + 4, y * T + 20, 16, 3); put(pics.find(g.cells[n]), x * T, y * T - 1 - (still ? 0 : Math.round(1 + Math.sin(now / 260 + x + y)))); }
    // The charges.
    for (const b of g.bombs) {
      const age = FUSE - b.left, hot = b.left < 0.5 && Math.floor(b.left * 14) % 2 === 0, s = b.left < 0.12 ? 3 : 1 + Math.sin(age * (5 + age * 2.2)) * 1.1;
      put(pics.bomb(Math.max(0, Math.min(3, Math.round(s))), hot), b.x * T, b.y * T - 1);
      put(pics.spark(Math.floor(now / 70)), b.x * T + 13, b.y * T - 5);
      if (!still && Math.random() < 0.25) bits.push({ x: b.x * T + 18, y: b.y * T + 1, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 10, z: 2, vz: 20, t: 0, life: 0.3, c: Math.random() < 0.5 ? '#ffd83a' : '#ff8a12', s: 1 });
    }
    // The fire: cells that burn together grow into one shape.
    const arms = new Map<number, { a: number; t: number }>();
    for (const f of g.fire) {
      const n = at(f.x, f.y), q = arms.get(n) ?? { a: 0, t: 9 }, far = f.tip ? 0 : f.d < 0 ? 0 : 1 << f.d;
      q.a |= f.d < 0 ? 0 : far | (1 << ((f.d + 2) % 4)); q.t = Math.min(q.t, f.t); arms.set(n, q);
    }
    for (const f of g.fire) if (f.d < 0) { const q = arms.get(at(f.x, f.y))!; [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], d) => { const o = arms.get(at(f.x + dx, f.y + dy)); if (o && o.a & (1 << ((d + 2) % 4))) q.a |= 1 << d; }); }
    if (arms.size) {
      c.globalCompositeOperation = 'lighter';
      for (const [n, q] of arms) { if (g.cells[n] === ROCK) continue; const x = n % W * T + 12, y = ((n / W) | 0) * T + 12, l = c.createRadialGradient(x, y, 4, x, y, 34); l.addColorStop(0, `rgba(255,150,40,${0.22 * (1 - q.t / BURN)})`); l.addColorStop(1, 'rgba(255,120,30,0)'); c.fillStyle = l; c.fillRect(x - 34, y - 34, 68, 68); }
      c.globalCompositeOperation = 'source-over';
      for (const [n, q] of arms) { const u = q.t / BURN, stage = u < 0.1 ? 0 : u < 0.5 ? 1 : u < 0.7 ? 2 : u < 0.87 ? 3 : 4; put(pics.fire(q.a, stage, Math.floor(now / 60) % 3), n % W * T, ((n / W) | 0) * T); }
    }
    // The miners, the ones further back first.
    g.who.map((m, i) => ({ m, i })).sort((a, b) => a.m.y - b.m.y).forEach(({ m, i }) => {
      const x = m.x * T - 1, y = m.y * T - (HIGH - T) - 2;
      if (!m.alive) {
        // Knocked out: tossed up, turning black with soot, then gone in a puff.
        const u = m.down / 0.9; if (u >= 1) { if (!puffs.some((p) => p.x === m.x && p.y === m.y)) { puffs.push({ x: m.x, y: m.y, t: 0 }); burst(m.x, m.y, 14, ['#ffffff', '#d9dee8', '#aab2c2'], 40); } return; }
        put(pics.miner(i, 2, 0, 1), x + (Math.floor(now / 50) % 2 ? 1 : -1), y - Math.sin(u * Math.PI) * 12); return;
      }
      c.fillStyle = 'rgba(8,16,30,.35)'; c.fillRect(Math.round(x * k) / k + 6, Math.round((m.y * T + 20) * k) / k, 14, 3);
      if (m.safe > 0 && Math.floor(now / 70) % 2) c.globalAlpha = 0.45;
      const win = g.phase === 'won' && g.winner === i, step = m.moving ? [0, 1, 0, 2][Math.floor(now / (105 - m.shoes * 8)) % 4] : 0;
      put(pics.miner(i, win ? 2 : m.dir, win ? 1 + Math.floor(now / 160) % 2 : step), x, y - (win ? Math.abs(Math.sin(now / 130)) * 5 : 0));
      c.globalAlpha = 1;
      if (m.shield) for (let n = 0; n < 26; n++) { const an = n / 26 * 6.283 + (still ? 0 : now / 900); c.fillStyle = n % 3 ? '#8ce1ff' : '#ffffff'; c.fillRect(Math.round(m.x * T + 11 + Math.cos(an) * 14), Math.round(m.y * T + 7 + Math.sin(an) * 17), 2, 2); }
      // Who am I: an arrow over my head as the round begins.
      if (i === g.me && g.t < 2.5 && g.phase !== 'over') { const ay = Math.max(2, y - 9) + Math.round(Math.sin(now / 140) * 1.5); for (let n = 0; n < 5; n++) { c.fillStyle = '#10131c'; c.fillRect(x + 7 + n, ay + n, 12 - n * 2, 2); } for (let n = 0; n < 4; n++) { c.fillStyle = COLOURS[i]; c.fillRect(x + 9 + n, ay + n, 8 - n * 2, 1); } }
    });
    // Splinters, sparks and smoke.
    bits = bits.filter((b) => b.t < b.life);
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 260 * dt; if (b.z < 0) { b.z = 0; b.vz *= -0.35; b.vx *= 0.6; b.vy *= 0.6; } c.fillStyle = b.c; c.fillRect(Math.round(b.x), Math.round(b.y - b.z), b.s, b.s); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    // Names and points in clean letters.
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const write = (s: string, x: number, y: number, size: number, colour: string, a = 1) => { c.globalAlpha = a; c.font = `800 ${Math.round(size * k)}px system-ui, sans-serif`; const w = c.measureText(s).width / 2 + 4; const X = Math.max(w, Math.min(cv.width - w, x * k)); c.lineWidth = 3 * k; c.strokeStyle = '#10131c'; c.strokeText(s, X, y * k); c.fillStyle = colour; c.fillText(s, X, y * k); c.globalAlpha = 1; };
    if (names) g.who.forEach((m, i) => { if (m.alive && names[i]) write(names[i]!.slice(0, 14), m.x * T + 12, Math.max(9, m.y * T - 10), 7.5, '#fff'); });
    words = words.filter((w) => w.t < 0.9);
    for (const w of words) { w.t += dt; write(w.text, w.x * T + 12, w.y * T + 6 - w.t * 16, 9, w.c, w.t < 0.6 ? 1 : (0.9 - w.t) / 0.3); }
    for (const p of puffs) p.t += dt;
  };
  const happened = (g: Game, h: Happened) => {
    const L = LOOKS[(g.round - 1) % LOOKS.length];
    for (const b of h.boom ?? []) { shake = Math.min(1.6, shake + 0.7); burst(b.x, b.y, 22, ['#ffef5a', '#ff8a12', '#ffffff', '#5b5f6c'], 110); }
    for (const b of h.broke ?? []) burst(b.x, b.y, 14, L.crate.slice(0, 3) as string[], 70, 4);
    for (const b of h.fell ?? []) { shake = Math.min(1.2, shake + 0.35); burst(b.x, b.y, 8, [L.block[1], L.block[3], '#d9dee8'], 60, 3); }
    for (const q of h.got ?? []) if (q.i === g.me) words.push({ x: q.x, y: q.y, t: 0, text: ['', '', '', 'Bomb +1', 'Longer fire', 'Faster', 'Shield'][q.what], c: '#ffe27a' });
    for (const o of h.out ?? []) if (o.by === g.me && o.i !== g.me && !g.net) words.push({ x: g.who[o.i].x, y: g.who[o.i].y, t: 0, text: '+200', c: '#fff' });
    for (const i of h.saved ?? []) burst(g.who[i].x, g.who[i].y, 16, ['#ffffff', '#8ce1ff'], 90);
  };
  return { fit, frame, happened, reset: () => { bits = []; words = []; puffs.length = 0; shake = 0; } };
}

