// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { COLOURS, HARBOUR, HP, ISLE, ROCKS, SEA, gunAt, landing, rangeOf, type Game, type Port, type Ship } from '../lib/games/ahoy';
import { eye, mouth } from './cast';
import { pirate } from './ahoyPirate';
import { darker, lighter } from './paint';

/**
 * The picture of Ahoy: the sea as you see it from just behind your own little ship, with your pirate at the stern
 * and the gun at the bow. Ships, houses and islands are small solid shapes: their faces are turned, clipped at the
 * camera and painted from far to near, each with the dark line of our cartoon world. The pirates are flat drawings
 * that always face the right way, and a round map in the corner shows whose harbour is whose.
 */
export interface View { draw(g: Game, dt: number, now: number, names?: (string | undefined)[]): void; fit(): void; reset(): void; cheer(): void; dispose?(): void }

type V3 = [number, number, number];
interface Face { p: V3[]; c: string }
const INK = '#1d2430', WOOD = '#b0733c', PLANK = '#d9a566', SAND = '#f0d99a', GRASS = '#77bd57', STONE = '#8f97a5', IRON = '#454d5c';
const TAU = Math.PI * 2;
const ring = (x: number, y: number, r: number, z: number, n = 18): V3[] => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * r, y + Math.sin(i / n * TAU) * r, z]);

/** The hull, in the ship's own directions: x to the bow, y to starboard, z up. Cut across at four places. */
const CUTS = [{ x: -10, w: 4.4, k: 3, z: 6.6 }, { x: -6, w: 5.2, k: 3.7, z: 5.2 }, { x: 0, w: 5.5, k: 3.9, z: 4.5 }, { x: 5, w: 4.7, k: 3.1, z: 4.6 }, { x: 9, w: 2.9, k: 1.6, z: 5.5 }, { x: 12, w: 0.5, k: 0.3, z: 6.8 }];
const GOLD = '#f2c14e', ROPE = '#c9a469';
/** A point on the ship's side: `u` 0 at the keel, 1 at the rail. */
function side(x: number, s: number, u: number): V3 {
  let i = 0; while (i < CUTS.length - 2 && x > CUTS[i + 1].x) i++;
  const a = CUTS[i], b = CUTS[i + 1], t = (x - a.x) / (b.x - a.x), w = a.w + (b.w - a.w) * t, k = a.k + (b.k - a.k) * t, z = a.z + (b.z - a.z) * t;
  return [x - (1 - u) * Math.max(0, x - 6) * 0.45, s * (k + (w - k) * u), -1 + (z + 1) * u];
}
function hull(colour: string): Face[] {
  const f: Face[] = [];
  for (let i = 0; i < CUTS.length - 1; i++) for (const s of [1, -1]) for (const [lo, hi, col] of [[0, 0.55, WOOD], [0.55, 0.9, colour], [0.9, 1, GOLD]] as const) {
    const q = [side(CUTS[i].x, s, lo), side(CUTS[i + 1].x, s, lo), side(CUTS[i + 1].x, s, hi), side(CUTS[i].x, s, hi)];
    f.push({ p: s > 0 ? q : q.reverse(), c: col });
  }
  const a = CUTS[0];
  f.push({ p: [[a.x, a.k, -1], [a.x, -a.k, -1], [a.x, -a.w, a.z], [a.x, a.w, a.z]], c: darker(WOOD, 0.12) });
  return f;
}
const HULLS = COLOURS.map(hull);
const FOAM: V3[] = [...CUTS.map((c): V3 => [c.x * 1.08, -c.w - 0.9, 0]), ...CUTS.map((c): V3 => [c.x * 1.08, c.w + 0.9, 0]).reverse()];
/** How high the water stands at a place: three swells that run across each other. Only the picture knows of them. */
const swell = (x: number, y: number, t: number) => Math.sin(x * 0.085 + y * 0.05 + t * 1.25) * 0.85 + Math.sin(y * 0.13 - x * 0.045 + t * 1.6) * 0.55 + Math.sin((x + y) * 0.21 - t * 2.1) * 0.28;
const DECK: V3[] = [...CUTS.map((c): V3 => [c.x, -c.w * 0.86, 3.4]), ...CUTS.map((c): V3 => [c.x, c.w * 0.86, 3.4]).reverse()];

export function ahoyView(cv: HTMLCanvasElement): View {
  const c = cv.getContext('2d')!;
  let W = 1, H = 1, camH = 0, camX = 0, camY = 0, set = false, clock = 0, shake = 0, flash = 0, look = 0, lastHp = HP;
  const wake: { x: number; y: number; h: number; t: number }[] = [];
  let wakeAt = 0, leapAt = 2.5;
  const leap = { x: 0, y: 0, h: 0, t: 9 };
  // A slow device gets a coarser picture instead of a jerky one: fewer points, then also a wider net of waves.
  let coarse = 0, pace = 1 / 60, paceT = 0;
  const fit = () => {
    const d = Math.min([2, 1.5, 1.15][coarse], window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * d)), h = Math.max(1, Math.round(cv.clientHeight * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    W = w; H = h;
  };
  fit();
  const reset = () => { set = false; wake.length = 0; shake = flash = look = 0; lastHp = HP; };

  const draw = (g: Game, dt: number, now: number, names?: (string | undefined)[]) => {
    clock += dt;
    if (dt > 0) { pace += (dt - pace) * 0.05; paceT += dt; if (coarse < 2 && paceT > 1.2 && pace > 1 / 42) { coarse++; paceT = 0; pace = 1 / 60; fit(); } }
    const eyes = g.watch ?? g.me, me = g.ships[eyes], px = Math.max(1, Math.min(W, H) / 380);
    if (!set) { set = true; camH = me.h; camX = me.x; camY = me.y; lastHp = me.hp; }
    // The camera follows a little late; when your ship is back in a harbour it goes there at once.
    const jump = Math.hypot(me.x - camX, me.y - camY) > 60, ease = jump ? 1 : Math.min(1, dt * 9);
    camX += (me.x - camX) * ease; camY += (me.y - camY) * ease;
    camH += Math.atan2(Math.sin(me.h - camH), Math.cos(me.h - camH)) * (jump ? 1 : Math.min(1, dt * 4.5));
    if (me.hp < lastHp) { shake = 1; flash = 1; }
    lastHp = me.hp; shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 2.2); look = Math.max(0, look - dt);
    const tall = H > W, back = tall ? 44 : 40, high = tall ? 29 : 25;
    const fx = Math.cos(camH), fy = Math.sin(camH), rx = -fy, ry = fx;
    const cx = camX - fx * back, cy = camY - fy * back, cz = high + Math.sin(clock * 1.3) * 0.25;
    const focal = tall ? H * 0.62 : Math.min(W * 0.72, H * 1.02), hz = H * (tall ? 0.3 : 0.27) + Math.sin(now / 21) * shake * 5 * px;
    /** Into the camera's own directions: right, up, away. */
    const cam = (p: V3): V3 => { const ax = p[0] - cx, ay = p[1] - cy; return [ax * rx + ay * ry, p[2] - cz, ax * fx + ay * fy]; };
    const NEAR = 3;
    const flat = (q: V3) => ({ x: W / 2 + q[0] / q[2] * focal, y: hz - q[1] / q[2] * focal });
    const proj = (x: number, y: number, z: number) => { const q = cam([x, y, z]); return q[2] < NEAR ? null : { ...flat(q), s: focal / q[2], d: q[2] }; };
    /** The outline of a shape on the screen, cut off where it would come behind the camera. */
    const path = (pts: V3[]) => {
      const q = pts.map(cam), out: V3[] = [];
      q.forEach((a, i) => {
        const b = q[(i + 1) % q.length];
        if (a[2] >= NEAR) out.push(a);
        if ((a[2] >= NEAR) !== (b[2] >= NEAR)) { const u = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, NEAR]); }
      });
      if (out.length < 3) return false;
      c.beginPath(); out.forEach((a, i) => { const s = flat(a); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); c.closePath();
      return true;
    };
    const fill = (pts: V3[], colour: string, line = 0, ink = INK) => { if (!path(pts)) return; c.fillStyle = colour; c.fill(); if (line) { c.lineWidth = line; c.strokeStyle = ink; c.stroke(); } };
    /** Solid shapes: only the faces that look at the camera, far ones first, shaded by where they look. */
    const solid = (faces: Face[], line: number, sort = true, seam = 1) => {
      const seen = faces.map((f) => {
        const [a, b, d] = f.p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
        const m = f.p.reduce((s, q) => [s[0] + q[0] / f.p.length, s[1] + q[1] / f.p.length, s[2] + q[2] / f.p.length], [0, 0, 0]);
        return { f, n, l, front: n[0] * (cx - m[0]) + n[1] * (cy - m[1]) + n[2] * (cz - m[2]) > 0, d: Math.hypot(m[0] - cx, m[1] - cy, m[2] - cz) };
      }).filter((x) => x.front);
      if (sort) seen.sort((a, b) => b.d - a.d);
      for (const { f, n, l } of seen) { const lit = (n[0] * 0.45 - n[1] * 0.3 + n[2] * 0.84) / l; fill(f.p, lit < 0 ? darker(f.c, Math.min(0.32, -lit * 0.4)) : f.c, line * seam); }
    };
    const box = (x: number, y: number, a: number, hw: number, hd: number, z0: number, z1: number, colour: string): Face[] => {
      const co = Math.cos(a), si = Math.sin(a), at = (u: number, v: number, z: number): V3 => [x + co * u - si * v, y + si * u + co * v, z];
      const q = [[hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]];
      return [...q.map((p, i): Face => { const n = q[(i + 1) % 4]; return { p: [at(p[0], p[1], z0), at(n[0], n[1], z0), at(n[0], n[1], z1), at(p[0], p[1], z1)], c: colour }; }), { p: q.map((p) => at(p[0], p[1], z1)), c: colour }];
    };
    const thick = (d: number, w = 0.34) => Math.max(px * 0.8, Math.min(px * 3, focal / d * w));

    // Sky, sun, clouds; then the water, darker towards you.
    let gr = c.createLinearGradient(0, 0, 0, hz); gr.addColorStop(0, '#4aa3e8'); gr.addColorStop(1, '#c9ecfb');
    c.fillStyle = gr; c.fillRect(0, 0, W, hz + 1);
    for (let n = 0; n < 11; n++) {
      const a = Math.atan2(Math.sin(n * 0.571 + 0.2 - camH), Math.cos(n * 0.571 + 0.2 - camH)); if (Math.abs(a) > 1.25) continue;
      const x = W / 2 + Math.tan(a) * focal, y = hz * (0.3 + 0.4 * ((n * 0.37) % 1)), r = Math.min(W, H) * (0.032 + 0.02 * ((n * 0.61) % 1));
      if (n === 3) {
        c.fillStyle = 'rgba(255,240,170,.4)'; c.beginPath(); c.arc(x, y, r * 2, 0, TAU); c.fill();
        c.fillStyle = '#ffe27a'; c.strokeStyle = INK; c.lineWidth = px; c.beginPath(); c.arc(x, y, r * 1.4, 0, TAU); c.fill(); c.stroke();
        continue;
      }
      c.beginPath(); for (const [dx, dy, k] of [[0, 0, 1], [-1.2, 0.3, 0.7], [1.25, 0.25, 0.75], [0.5, -0.5, 0.7]]) { c.moveTo(x + (dx + k * 1.2) * r, y + dy * r); c.ellipse(x + dx * r, y + dy * r, r * k * 1.2, r * k * 0.7, 0, 0, TAU); }
      c.strokeStyle = 'rgba(70,120,160,.35)'; c.lineWidth = px * 2; c.stroke(); c.fillStyle = '#fff'; c.fill();
    }
    for (let n = 0; n < 5; n++) {
      const a0 = n * 1.31 + clock * (0.03 + n * 0.006), a = Math.atan2(Math.sin(a0 - camH), Math.cos(a0 - camH)); if (Math.abs(a) > 1.1) continue;
      const x = W / 2 + Math.tan(a) * focal, y = hz * (0.45 + 0.09 * n + 0.05 * Math.sin(clock * 0.9 + n)), r = Math.min(W, H) * (0.02 + 0.004 * (n % 3)), flap = Math.sin(clock * (5 + n * 0.4) + n) * (Math.sin(clock * 0.5 + n) > 0 ? 1 : 0.15) * r * 0.6;
      c.beginPath(); c.moveTo(x - r * 1.5, y - flap); c.quadraticCurveTo(x - r * 0.7, y - r * 0.6, x, y); c.quadraticCurveTo(x + r * 0.7, y - r * 0.6, x + r * 1.5, y - flap); c.quadraticCurveTo(x + r * 0.6, y - r * 0.1, x, y + r * 0.3); c.quadraticCurveTo(x - r * 0.6, y - r * 0.1, x - r * 1.5, y - flap); c.closePath();
      c.lineWidth = px * 1.6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(); c.fillStyle = '#fff'; c.fill();
    }
    gr = c.createLinearGradient(0, hz, 0, H); gr.addColorStop(0, '#7fd6e6'); gr.addColorStop(0.12, '#38b3d6'); gr.addColorStop(1, '#1777b4');
    c.fillStyle = gr; c.fillRect(0, hz, W, H - hz);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // The swell: the water is a net of flat pieces that rise and fall; those turned to the sun are lighter. The net
    // stands still in the sea, so that you see how fast you sail. A fine one near you, a coarse one further off.
    const LEVELS = 7, tone: Path2D[] = Array.from({ length: LEVELS * 2 + 1 }, () => new Path2D()), used = new Set<number>();
    for (const [size, from, to] of [[30, 105, 430], [coarse ? 14 : 9.5, 0, coarse > 1 ? 120 : 165]] as const) {
      const mxx = camX + fx * to * 0.42, myy = camY + fy * to * 0.42, i0 = Math.floor((mxx - to * 0.75) / size), j0 = Math.floor((myy - to * 0.75) / size), n = Math.ceil(to * 1.5 / size) + 1;
      const pts = new Array<{ x: number; y: number; h: number } | null | undefined>(n * n);
      const at = (i: number, j: number) => {
        const k = i * n + j; let q = pts[k];
        if (q === undefined) { const x = (i0 + i) * size, y = (j0 + j) * size, h = swell(x, y, clock), p = proj(x, y, h); q = pts[k] = p && { x: p.x, y: p.y, h }; }
        return q;
      };
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
        const x = (i0 + i + 0.5) * size, y = (j0 + j + 0.5) * size, d = (x - cx) * fx + (y - cy) * fy; if (d < 8 || d > to || d < from) continue;
        if (Math.abs((x - cx) * rx + (y - cy) * ry) > d * W / focal / 2 + size * 1.5) continue;
        const a = at(i, j), b = at(i + 1, j), e = at(i + 1, j + 1), f = at(i, j + 1); if (!a || !b || !e || !f) continue;
        const near = Math.min(1, (to - d) / (to * 0.35)) * (from ? Math.min(1, (d - from) / 60) : 1);
        for (const [q, w, v, slope] of [[a, b, e, (b.h - a.h) * 0.8 + (e.h - b.h) * 0.6], [a, e, f, (e.h - f.h) * 0.8 + (f.h - a.h) * 0.6]] as const) {
          const l = Math.round(Math.max(-1, Math.min(1, (slope * (from ? 0.42 : 0.62) + q.h * 0.16))) * near * LEVELS); if (!l) continue;
          const path = tone[l + LEVELS]; used.add(l); path.moveTo(q.x, q.y); path.lineTo(w.x, w.y); path.lineTo(v.x, v.y); path.closePath();
        }
      }
    }
    for (const l of used) { c.fillStyle = l > 0 ? `rgba(190,245,255,${l / LEVELS * 0.3})` : `rgba(6,60,120,${-l / LEVELS * 0.26})`; c.fill(tone[l + LEVELS]); }
    // The sun's road on the water.
    const sa = Math.atan2(Math.sin(3 * 0.571 + 0.2 - camH), Math.cos(3 * 0.571 + 0.2 - camH));
    if (Math.abs(sa) < 1.1) {
      c.fillStyle = '#fff6c9'; c.globalAlpha = 0.75; c.beginPath();
      for (let n = 0; n < 26; n++) {
        const k = (n * 0.618) % 1, y = hz + (H - hz) * (0.015 + 0.42 * (n / 26) ** 1.6), wide = (0.012 + (y - hz) / H * 0.16) * W, x = W / 2 + Math.tan(sa) * focal + (k - 0.5) * wide * 2, on = Math.sin(clock * (2 + k * 2) + n * 2.4); if (on < 0) continue;
        const w = on * W * (0.006 + (y - hz) / H * 0.03); c.moveTo(x + w, y); c.ellipse(x, y, w, Math.max(px * 0.5, w * 0.16), 0, 0, TAU);
      }
      c.fill(); c.globalAlpha = 1;
    }
    // White caps: they come up where the swell is high and run out again behind it.
    const GRID = 22;
    for (let far = 0; far < 2; far++) {
      c.beginPath();
      const reach = far ? 250 : 110, i0 = Math.floor((camX - reach) / GRID), j0 = Math.floor((camY - reach) / GRID), n = Math.ceil(reach * 2 / GRID);
      for (let i = i0; i <= i0 + n; i++) for (let j = j0; j <= j0 + n; j++) {
        const k = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1, x = (i + k) * GRID, y = (j + ((k * 7) % 1)) * GRID, h = swell(x, y, clock); if (h < 0.1) continue;
        const p = proj(x, y, h); if (!p || p.d > reach || (far ? p.d < 110 : p.d >= 110) || p.x < -20 || p.x > W + 20 || Math.hypot(x, y) > SEA + 120) continue;
        const w = p.s * Math.min(1, h) * (2.4 + 1.6 * k); if (w < px) continue;
        c.moveTo(p.x - w, p.y); c.quadraticCurveTo(p.x - w * 0.5, p.y - w * 0.45, p.x, p.y); c.quadraticCurveTo(p.x + w * 0.5, p.y - w * 0.45, p.x + w, p.y);
      }
      c.lineWidth = px * (far ? 1.2 : 2.2); c.strokeStyle = far ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.7)'; c.stroke();
    }

    // Land the camera itself is in (it trails behind your ship) is not drawn, or it would hide everything.
    const inside = (x: number, y: number, r: number) => Math.hypot(x - cx, y - cy) < r + 6;
    // On the water: harbours, foam round the land, the wakes, where your ball will come down.
    const onWater = (x: number, y: number, r: number, colour: string, w: number) => { if (path(ring(x, y, r, 0, 28))) { c.lineWidth = w; c.strokeStyle = colour; c.stroke(); } };
    g.ports.forEach((p) => {
      // The water of a harbour: a coloured pool with a bright rim and an anchor on it, rings that run inwards where
      // there is something to take, and the part that is already taken, filled like a clock.
      const d = Math.hypot(p.hx - cx, p.hy - cy), w = Math.max(px * 1.6, Math.min(px * 6, focal / d * 1.5)), hot = p.owner !== eyes, col = COLOURS[p.owner];
      fill(ring(p.hx, p.hy, HARBOUR, 0, 32), `${col}${hot ? '80' : '4d'}`);
      if (hot) for (let k = 0; k < 3; k++) { const u = (clock * 0.3 + k / 3) % 1; c.globalAlpha = 0.75 * Math.sin(u * Math.PI); onWater(p.hx, p.hy, HARBOUR * (1 - u * 0.75), lighter(col, 0.45), w * 0.6); c.globalAlpha = 1; }
      onWater(p.hx, p.hy, HARBOUR, INK, w * 1.7); onWater(p.hx, p.hy, HARBOUR, '#fff', w); c.setLineDash([w * 4, w * 3]); c.lineDashOffset = -clock * w * 2.5; onWater(p.hx, p.hy, HARBOUR, col, w); c.setLineDash([]);
      if (p.prog > 0 && p.taker >= 0) { const pie: V3[] = [[p.hx, p.hy, 0], ...Array.from({ length: 33 }, (_, i): V3 => { const a = camH - Math.PI + i / 32 * p.prog * TAU; return [p.hx + Math.cos(a) * HARBOUR * 0.94, p.hy + Math.sin(a) * HARBOUR * 0.94, 0]; })]; fill(pie, `${COLOURS[p.taker]}cc`, w * 0.6, '#fff'); }
      const an = (u: number, v: number): V3 => [p.hx + (u * rx + v * fx) * 15, p.hy + (u * ry + v * fy) * 15, 0], line = (pts: V3[]) => { const q = pts.map((v) => proj(...v)); if (q.some((v) => !v)) return; c.beginPath(); q.forEach((v, n) => { if (n) c.lineTo(v!.x, v!.y); else c.moveTo(v!.x, v!.y); }); c.lineWidth = w * 1.5; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke(); };
      line([an(0, 0.75), an(0, -1)]); line([an(-0.5, 0.4), an(0.5, 0.4)]); line(Array.from({ length: 9 }, (_, n) => { const a = Math.PI * (1.08 + n / 8 * 0.84); return an(Math.cos(a) * 0.95, Math.sin(a) * 0.95 - 0.05); })); line(Array.from({ length: 9 }, (_, n) => an(Math.cos(n / 8 * TAU) * 0.22, 0.97 + Math.sin(n / 8 * TAU) * 0.22)));
      if (!inside(p.x, p.y, ISLE)) fill(ring(p.x, p.y, ISLE + 5 + Math.sin(clock * 1.4 + p.a) * 1.4, 0), 'rgba(255,255,255,.5)');
    });
    for (const r of ROCKS) if (!inside(r.x, r.y, r.r)) fill(ring(r.x, r.y, r.r + 3 + Math.sin(clock * 1.4 + r.x) * 0.9, 0, 14), 'rgba(255,255,255,.5)');
    wakeAt -= dt;
    if (wakeAt <= 0) { wakeAt = 0.11; for (const s of g.ships) if (s.alive && s.v > 12) wake.push({ x: s.x - Math.cos(s.h) * 9, y: s.y - Math.sin(s.h) * 9, h: s.h, t: 0 }); }
    for (let i = wake.length - 1; i >= 0; i--) {
      const w = wake[i]; w.t += dt; if (w.t > 1.8) { wake.splice(i, 1); continue; }
      const p = proj(w.x, w.y, 0); if (!p || p.d > 320 || p.d < 16) continue;
      const out = 2.6 + w.t * 5, fade = 1 - w.t / 1.8;
      c.fillStyle = `rgba(255,255,255,${0.26 * fade})`; c.beginPath(); c.ellipse(p.x, p.y, p.s * (1.8 + w.t * 2.4), Math.max(0.5, p.s * (1.8 + w.t * 2.4) * high / p.d), 0, 0, TAU); c.fill();
      c.fillStyle = `rgba(255,255,255,${0.75 * fade})`;
      for (const q of [1, -1]) { const e = proj(w.x - Math.sin(w.h) * out * q, w.y + Math.cos(w.h) * out * q, 0.2); if (e) { const r = e.s * (1.3 - w.t * 0.45); c.beginPath(); c.ellipse(e.x, e.y, r, Math.max(0.5, r * 0.55), 0, 0, TAU); c.fill(); } }
    }
    // Where the ball of a cannon will come down: a red ring that closes.
    for (const b of g.balls) if (b.gun !== undefined) { const left = b.T - b.t, x = b.x + b.vx * left, y = b.y + b.vy * left; fill(ring(x, y, 12, 0), 'rgba(255,60,40,.35)'); onWater(x, y, 12, '#fff', px * 4); onWater(x, y, 12, '#ff3c28', px * 2.4); onWater(x, y, 12 + left / b.T * 16, '#ff3c28', px * 1.8); }
    if (me.alive && me.holding && g.phase === 'play') {
      const l = landing(me, me.charge), ox = me.x + Math.cos(me.h) * 12, oy = me.y + Math.sin(me.h) * 12, top = 4 + 26 * me.charge;
      onWater(l.x, l.y, 12, 'rgba(20,28,40,.65)', px * 5); onWater(l.x, l.y, 12, '#fff36b', px * 2.6); onWater(l.x, l.y, 4, '#fff36b', px * 2);
      for (let n = 1; n < 12; n++) { const u = n / 12, p = proj(ox + (l.x - ox) * u, oy + (l.y - oy) * u, 5 * (1 - u) + top * 4 * u * (1 - u)); if (p) { c.beginPath(); c.arc(p.x, p.y, px * 2.4, 0, TAU); c.fillStyle = '#fff36b'; c.fill(); c.lineWidth = px * 0.8; c.strokeStyle = 'rgba(20,28,40,.7)'; c.stroke(); } }
    }

    const items: { d: number; go: () => void }[] = [];
    const add = (x: number, y: number, go: () => void, near = 0) => { const d = (x - cx) * fx + (y - cy) * fy; if (d > -60) items.push({ d: d - near, go }); };
    // Buoys in the owner's colour round every harbour, and over those that are not yours an arrow that says: in here.
    g.ports.forEach((p, n) => {
      const col = COLOURS[p.owner];
      for (let k = 0; k < 10; k++) {
        const a = p.a + Math.PI + (k - 4.5) * 0.46, x = p.hx + Math.cos(a) * HARBOUR, y = p.hy + Math.sin(a) * HARBOUR, q = proj(x, y, swell(x, y, clock)); if (!q || q.d < 14 || q.d > 520) continue;
        add(x, y, () => {
          const r = q.s * 2, tilt = Math.sin(clock * 1.8 + k + n) * 0.14, lw = Math.max(px * 0.8, r * 0.18); c.save(); c.translate(q.x, q.y); c.rotate(tilt);
          c.beginPath(); c.moveTo(0, -r * 1.6); c.lineTo(0, -r * 4.4); c.lineWidth = lw * 1.8; c.strokeStyle = INK; c.stroke();
          c.beginPath(); c.moveTo(0, -r * 4.5); c.lineTo(r * 2.1, -r * 3.7); c.lineTo(0, -r * 2.9); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = lw; c.stroke();
          c.beginPath(); c.moveTo(-r * 1.2, 0); c.quadraticCurveTo(-r, -r * 2, 0, -r * 2); c.quadraticCurveTo(r, -r * 2, r * 1.2, 0); c.quadraticCurveTo(0, r * 0.6, -r * 1.2, 0); c.fillStyle = col; c.fill(); c.save(); c.clip(); c.fillStyle = '#fff'; c.fillRect(-r * 1.3, -r * 1.15, r * 2.6, r * 0.55); c.restore(); c.stroke(); c.restore();
        });
      }
      if (p.owner === eyes || Math.hypot(me.x - p.hx, me.y - p.hy) < HARBOUR + 25) return;
      const q = proj(p.hx, p.hy, 34 + Math.sin(clock * 3.2 + n) * 3); if (!q || q.d < 30) return;
      add(p.hx, p.hy, () => { const r = Math.max(9 * px, Math.min(24 * px, q.s * 6)), y = q.y; c.lineJoin = 'round'; c.beginPath(); c.moveTo(q.x - r * 0.42, y - r * 1.5); c.lineTo(q.x + r * 0.42, y - r * 1.5); c.lineTo(q.x + r * 0.42, y - r * 0.6); c.lineTo(q.x + r, y - r * 0.6); c.lineTo(q.x, y + r * 0.6); c.lineTo(q.x - r, y - r * 0.6); c.lineTo(q.x - r * 0.42, y - r * 0.6); c.closePath(); c.lineWidth = px * 6; c.strokeStyle = INK; c.stroke(); c.lineWidth = px * 3.2; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = col; c.fill(); });
    });
    // The edge of the sea: striped buoys.
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * TAU, x = Math.cos(a) * (SEA + 14), y = Math.sin(a) * (SEA + 14), p = proj(x, y, swell(x, y, clock)); if (!p || p.d > 700) continue;
      add(x, y, () => { const r = p.s * 2.4; c.beginPath(); c.ellipse(p.x, p.y - r * 0.5, r, r * 1.1, 0, 0, TAU); c.fillStyle = i % 2 ? '#fff' : '#ef5a4a'; c.fill(); c.lineWidth = Math.max(px * 0.7, r * 0.18); c.strokeStyle = INK; c.stroke(); });
    }

    // Life in the sea: a dolphin that jumps now and then, and shy octopuses that look at you and dive when you come close.
    const dry = (x: number, y: number) => Math.hypot(x, y) < SEA && g.ports.every((p) => Math.hypot(p.x - x, p.y - y) > ISLE + 25) && ROCKS.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + 20);
    leapAt -= dt; leap.t += dt;
    if (leapAt <= 0) {
      leapAt = 4.5 + Math.random() * 4; const a = camH + (Math.random() - 0.5) * 0.9, d = 90 + Math.random() * 90, x = camX + Math.cos(a) * d, y = camY + Math.sin(a) * d;
      if (dry(x, y)) { leap.x = x; leap.y = y; leap.h = camH + (Math.random() < 0.5 ? 1 : -1) * (1.2 + Math.random() * 0.6); leap.t = 0; }
    }
    if (leap.t < 2.4) for (const [lag, size] of [[0, 1], [0.35, 0.72]]) {
      const u = (leap.t - lag) / 1.5; if (u < 0 || u > 1.25) continue;
      const way = (u - 0.5) * 34 - lag * 20, x = leap.x + Math.cos(leap.h) * way + lag * 14, y = leap.y + Math.sin(leap.h) * way + lag * 14;
      add(x, y, () => {
        const z = Math.sin(Math.min(1, u) * Math.PI) * 11 * size, p = proj(x, y, z), w = proj(x, y, 0); if (!p || !w) return;
        const right = Math.cos(leap.h) * rx + Math.sin(leap.h) * ry > 0 ? 1 : -1, k = p.s * 5.4 * size;
        if (u < 0.2 || u > 0.8) { const q = u < 0.2 ? u / 0.2 : Math.min(1, (u - 0.8) / 0.45); c.globalAlpha = 1 - q; c.fillStyle = '#fff'; for (let n = 0; n < 6; n++) { const a = -Math.PI * (0.1 + 0.16 * n); c.beginPath(); c.arc(w.x + Math.cos(a) * k * (0.4 + q), w.y + Math.sin(a) * k * (0.3 + q * 0.9), k * 0.16, 0, TAU); c.fill(); } c.globalAlpha = 1; }
        if (u > 1) return;
        c.save(); c.beginPath(); c.rect(0, 0, W, w.y); c.clip(); c.translate(p.x, p.y); c.scale(right, 1); c.rotate((u - 0.5) * 1.9);
        c.beginPath(); c.moveTo(-k * 1.05, k * 0.1); c.quadraticCurveTo(-k * 0.2, -k * 0.75, k * 0.75, -k * 0.15); c.quadraticCurveTo(k * 1.15, -k * 0.02, k * 1.2, k * 0.14); c.quadraticCurveTo(k * 0.3, k * 0.5, -k * 1.05, k * 0.1);
        c.moveTo(-k * 0.95, k * 0.1); c.quadraticCurveTo(-k * 1.4, -k * 0.2, -k * 1.5, -k * 0.35); c.quadraticCurveTo(-k * 1.3, k * 0.1, -k * 1.45, k * 0.5); c.closePath();
        c.moveTo(-k * 0.2, -k * 0.35); c.quadraticCurveTo(-k * 0.3, -k * 0.8, -k * 0.5, -k * 0.85); c.quadraticCurveTo(-k * 0.45, -k * 0.5, -k * 0.55, -k * 0.2); c.closePath();
        c.lineWidth = Math.max(px * 1.4, k * 0.12); c.strokeStyle = INK; c.stroke(); c.fillStyle = '#6d8fd0'; c.fill();
        c.beginPath(); c.moveTo(k * 1.1, k * 0.16); c.quadraticCurveTo(k * 0.3, k * 0.42, -k * 0.6, k * 0.16); c.quadraticCurveTo(k * 0.3, k * 0.12, k * 1.1, k * 0.16); c.fillStyle = '#e6eefc'; c.fill();
        eye(c, k * 0.55, -k * 0.08, k * 0.15, 0.4, 0); c.restore();
      });
    }
    for (const [n, x, y] of [[0, 150, -210], [1, -230, 130], [2, 40, 300], [3, -90, -330], [4, 330, 60]]) {
      if (!dry(x, y)) continue;
      const close = Math.min(...g.ships.filter((q) => q.alive).map((q) => Math.hypot(q.x - x, q.y - y))), out = Math.max(0, Math.min(1, (close - 34) / 22)) * (0.75 + 0.25 * Math.sin(clock * 0.8 + n * 2)); if (out <= 0.05) continue;
      add(x, y, () => {
        const w = proj(x, y, swell(x, y, clock)); if (!w || w.d > 330) return;
        const r = w.s * 4.6, col = ['#e8729a', '#9a78dc', '#f0935a', '#58b7a2', '#e8729a'][n], up = w.y - r * (2.1 * out - 1.1), line = Math.max(px, r * 0.14);
        c.save(); c.beginPath(); c.rect(0, 0, W, w.y); c.clip(); c.lineCap = 'round';
        for (const d of [-1, 1]) { const tx = w.x + d * r * 1.75, sway = Math.sin(clock * 2.4 + n + d) * r * 0.35; c.beginPath(); c.moveTo(tx, w.y + r * 0.4); c.quadraticCurveTo(tx + d * r * 0.5, w.y - r * out, tx + sway, w.y - r * 1.25 * out); c.lineWidth = r * 0.42 + line * 2; c.strokeStyle = INK; c.stroke(); c.lineWidth = r * 0.42; c.strokeStyle = col; c.stroke(); }
        c.beginPath(); c.ellipse(w.x, up, r, r * 1.15, 0, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = line; c.strokeStyle = INK; c.stroke();
        c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(w.x - r * 0.4, up - r * 0.65, r * 0.25, r * 0.16, -0.5, 0, TAU); c.fill();
        const lk = Math.max(-1, Math.min(1, (W / 2 - w.x) / W * 3)); for (const d of [-1, 1]) eye(c, w.x + d * r * 0.4, up, r * 0.3, lk, 0.5, (clock + n) % 3.3 < 0.13); mouth(c, w.x, up + r * 0.55, r * 0.6, 'smile');
        c.restore(); c.beginPath(); c.ellipse(w.x, w.y, r * 1.35, r * 0.3, 0, 0, TAU); c.lineWidth = px * 1.6; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke();
      });
    }

    const palm = (x: number, y: number, z: number, tallness: number, lean: number) => {
      const a = proj(x, y, z), b = proj(x + lean, y - lean, z + tallness); if (!a || !b) return;
      c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo(a.x, (a.y + b.y) / 2, b.x, b.y);
      c.lineWidth = b.s * 2.3; c.strokeStyle = INK; c.stroke(); c.lineWidth = b.s * 1.6; c.strokeStyle = '#b98a50'; c.stroke();
      for (let n = 0; n < 6; n++) {
        const t = n / 6 * TAU + 0.4, ex = b.x + Math.cos(t) * b.s * 8, ey = b.y + Math.sin(t) * b.s * 2.6 + b.s * (2.4 + Math.sin(clock * 1.7 + n) * 0.5);
        c.beginPath(); c.moveTo(b.x, b.y); c.quadraticCurveTo((b.x + ex) / 2, Math.min(b.y, ey) - b.s * 3.4, ex, ey); c.quadraticCurveTo((b.x + ex) / 2, Math.min(b.y, ey) - b.s * 0.6, b.x, b.y);
        c.fillStyle = n % 2 ? '#4aa84f' : '#5cbf5a'; c.fill(); c.lineWidth = Math.max(px * 0.7, b.s * 0.3); c.strokeStyle = INK; c.stroke();
      }
    };
    /** A low hill: rings that get smaller as they rise. */
    const hill = (x: number, y: number, rings: [number, number, string][], line: number) => {
      rings.forEach(([r, z, col], i) => {
        const nx = rings[i + 1], n = 18, lo = ring(x, y, r, z, n);
        if (!nx) { fill(lo, col, line); return; }
        const hi = ring(x, y, nx[0], nx[1], n), f: Face[] = [];
        for (let k = 0; k < n; k++) { const m = (k + 1) % n; f.push({ p: [lo[k], lo[m], hi[m], hi[k]], c: col }); }
        // The outline of the whole, then the ground over it with no lines between its parts.
        solid(f, line * 2); solid(f.map((q) => ({ ...q })), 0);
        fill(hi, col);
      });
    };
    const isle = (p: Port, n: number) => {
      const d = Math.hypot(p.x - cx, p.y - cy), l = thick(d), col = COLOURS[p.owner], a = p.a, tx = -Math.sin(a), ty = Math.cos(a);
      hill(p.x, p.y, [[ISLE, 0, SAND], [ISLE - 7, 4, SAND], [ISLE - 14, 5, GRASS], [ISLE - 26, 13, GRASS]], l);
      const parts: { d: number; go: () => void }[] = [];
      const part = (x: number, y: number, go: () => void) => parts.push({ d: (x - cx) * fx + (y - cy) * fy, go });
      // The pier, from the beach into the harbour.
      const qx = p.x - Math.cos(a) * (ISLE + 6), qy = p.y - Math.sin(a) * (ISLE + 6);
      part(qx, qy, () => solid(box(qx, qy, a, 14, 3.4, 2, 3.4, PLANK), l));
      for (const [u, v, h, e] of [[-18, 30, 19, 3], [20, -34, 22, -4], [22, 26, 17, 3]]) { const x = p.x + Math.cos(a) * u + tx * v, y = p.y + Math.sin(a) * u + ty * v; part(x, y, () => palm(x, y, 5, h, e)); }
      // The house: a box with a roof in the owner's colour, a door and two windows that are eyes.
      const hx = p.x + tx * 9, hy = p.y + ty * 9, hw = 11, hd = 14, z0 = 11, z1 = 28, co = Math.cos(a), si = Math.sin(a);
      const at = (u: number, v: number, z: number): V3 => [hx + co * u - si * v, hy + si * u + co * v, z];
      part(hx, hy, () => {
        solid(box(hx, hy, a, hw, hd, z0, z1, '#fbf0d8'), l);
        const e = 1.8, roof: Face[] = [
          { p: [at(-hw - e, hd + e, z1 - 0.5), at(-hw - e, -hd - e, z1 - 0.5), at(0, -hd - e, z1 + 10), at(0, hd + e, z1 + 10)], c: col },
          { p: [at(hw + e, -hd - e, z1 - 0.5), at(hw + e, hd + e, z1 - 0.5), at(0, hd + e, z1 + 10), at(0, -hd - e, z1 + 10)], c: col },
          { p: [at(hw, -hd, z1), at(0, -hd, z1 + 9), at(-hw, -hd, z1)], c: '#fbf0d8' }, { p: [at(-hw, hd, z1), at(0, hd, z1 + 9), at(hw, hd, z1)], c: '#fbf0d8' },
        ];
        // The side that looks at the harbour carries the door.
        if ((cx - hx) * -co + (cy - hy) * -si > hw) {
          fill([at(-hw - 0.1, -2.6, z0), at(-hw - 0.1, -2.6, 19), at(-hw - 0.1, 2.6, 19), at(-hw - 0.1, 2.6, z0)], darker(col, 0.2), l);
        }
        solid(roof, l);
        // The chimney, with smoke that says somebody is at home.
        const kx = at(3, 7, 0); solid(box(kx[0], kx[1], a, 1.8, 1.8, z1 + 3, z1 + 13, '#b9604a'), l);
        for (let k = 0; k < 4; k++) { const u = (clock * 0.22 + k / 4) % 1, o = proj(kx[0] + u * 5, kx[1] + u * 3, z1 + 14 + u * 17); if (o) { c.beginPath(); c.arc(o.x, o.y, o.s * (1.3 + u * 2.6), 0, TAU); c.fillStyle = `rgba(255,255,255,${0.75 * (1 - u)})`; c.fill(); } }
      });
      // The cannon that keeps strangers away: a round stone tower with a band in the owner's colour. It looks where it aims.
      const gq = gunAt(p);
      part(gq.x, gq.y, () => {
        const wall = (r0: number, r1: number, za: number, zb: number, colour: string): Face[] => { const lo = ring(gq.x, gq.y, r0, za, 12), hi = ring(gq.x, gq.y, r1, zb, 12); return lo.map((v, k) => ({ p: [v, lo[(k + 1) % 12], hi[(k + 1) % 12], hi[k]], c: colour })); };
        solid(wall(8.5, 7.4, 2, 9, STONE), l, true, 0.5); solid(wall(7.4, 7.1, 9, 11.6, col), l, true, 0.5); solid(wall(7.1, 8, 11.6, 14, lighter(STONE, 0.1)), l, true, 0.5); fill(ring(gq.x, gq.y, 8, 14, 12), '#b9c0cc', l);
        const teeth = Array.from({ length: 8 }, (_, k) => k / 8 * TAU).map((b): [number, number] => [gq.x + Math.cos(b) * 7, gq.y + Math.sin(b) * 7]).sort((m, q) => ((q[0] - cx) * fx + (q[1] - cy) * fy) - ((m[0] - cx) * fx + (m[1] - cy) * fy));
        teeth.slice(0, 4).forEach(([x, y]) => solid(box(x, y, a, 1.5, 1.5, 14, 16.6, STONE), l * 0.8));
        const kick = p.fired < 0.3 ? (1 - p.fired / 0.3) * 3 : 0, droop = p.quiet > 0 ? -4 : 3, ax = Math.cos(p.aim), ay = Math.sin(p.aim), u = proj(gq.x - ax * (3 + kick), gq.y - ay * (3 + kick), 17.5), v = proj(gq.x + ax * (11 - kick), gq.y + ay * (11 - kick), 17.5 + droop);
        if (u && v) {
          const wd = u.s * 5.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(u.x, u.y); c.lineTo(v.x, v.y); c.lineWidth = wd + l * 2; c.strokeStyle = INK; c.stroke(); c.lineWidth = wd; c.strokeStyle = IRON; c.stroke();
          c.beginPath(); c.arc(v.x, v.y, wd * 0.6, 0, TAU); c.fillStyle = (cx - gq.x) * ax + (cy - gq.y) * ay > 0 ? '#14171d' : lighter(IRON, 0.12); c.fill(); c.lineWidth = l * 1.2; c.strokeStyle = INK; c.stroke();
        }
        teeth.slice(4).forEach(([x, y]) => solid(box(x, y, a, 1.5, 1.5, 14, 16.6, STONE), l * 0.8));
        if (p.quiet > 0) for (let k = 0; k < 4; k++) { const t = (clock * 0.6 + k / 4) % 1, o = proj(gq.x + Math.sin(k * 2 + t * 3) * 3, gq.y, 18 + t * 16); if (o) { c.beginPath(); c.arc(o.x, o.y, o.s * (1.6 + t * 3), 0, TAU); c.fillStyle = `rgba(60,66,80,${0.6 * (1 - t)})`; c.fill(); } }
      });
      // The flag, big enough to be read from the other side of the sea.
      const gx = p.x - tx * 17 + Math.cos(a) * 16, gy = p.y - ty * 17 + Math.sin(a) * 16;
      part(gx, gy, () => flag(gx, gy, 9, 46, col, 21, 13, n));
      parts.sort((u, v) => v.d - u.d); for (const q of parts) q.go();
    };
    const flag = (x: number, y: number, z0: number, z1: number, col: string, w: number, h: number, n: number) => {
      const a = proj(x, y, z0), b = proj(x, y, z1); if (!a || !b) return;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineWidth = Math.max(px * 1.6, b.s * 1.5); c.strokeStyle = INK; c.stroke(); c.lineWidth = Math.max(px * 0.7, b.s * 0.8); c.strokeStyle = '#e8d7b2'; c.stroke();
      const s = b.s, fw = w * s, fh = h * s, wv = (u: number) => Math.sin(clock * 5 + n - u * 4) * fh * 0.1 * u;
      c.beginPath(); c.moveTo(b.x, b.y); for (let i = 1; i <= 8; i++) c.lineTo(b.x + fw * i / 8, b.y + wv(i / 8)); for (let i = 8; i >= 0; i--) c.lineTo(b.x + fw * i / 8, b.y + fh + wv(i / 8)); c.closePath();
      c.fillStyle = col; c.fill(); c.lineWidth = Math.max(px * 0.9, s * 0.5); c.strokeStyle = INK; c.stroke();
      if (fh > 9 * px) smiley(b.x + fw * 0.5, b.y + fh * 0.5 + wv(0.5), fh * 0.3);
    };
    /** Our pirates' sign: a round white face with a patch over one eye, over two crossed spoons. */
    const smiley = (x: number, y: number, r: number) => {
      c.lineCap = 'round'; c.strokeStyle = '#fff'; c.lineWidth = r * 0.32; c.beginPath(); c.moveTo(x - r * 1.3, y + r * 1.05); c.lineTo(x + r * 1.3, y - r * 0.2); c.moveTo(x + r * 1.3, y + r * 1.05); c.lineTo(x - r * 1.3, y - r * 0.2); c.stroke();
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = r * 0.14; c.strokeStyle = INK; c.stroke();
      c.fillStyle = INK; c.beginPath(); c.arc(x - r * 0.36, y - r * 0.1, r * 0.17, 0, TAU); c.fill(); c.beginPath(); c.ellipse(x + r * 0.36, y - r * 0.08, r * 0.3, r * 0.26, 0, 0, TAU); c.fill();
      c.lineWidth = r * 0.13; c.beginPath(); c.moveTo(x - r * 0.8, y - r * 0.55); c.lineTo(x + r * 0.95, y - r * 0.2); c.stroke();
      c.beginPath(); c.arc(x, y + r * 0.2, r * 0.42, 0.25, Math.PI - 0.25); c.stroke();
    };
    const ship = (s: Ship, i: number) => {
      const own = i === eyes, d = Math.hypot(s.x - cx, s.y - cy), l = thick(d), col = COLOURS[i], gone = !s.alive;
      if (gone && s.down > 2.6) return;
      // It rocks on the waves, leans in a turn, and goes down by the stern.
      const sinkZ = gone ? -s.down * s.down * 2.6 : 0, roll = s.turn * 0.16 * (s.v / 56) + Math.sin(clock * 1.7 + i * 2) * 0.05 + (s.hurt < 0.6 ? Math.sin(s.hurt * 30) * 0.2 * (0.6 - s.hurt) : 0), pitch = (swell(s.x + Math.cos(s.h) * 9, s.y + Math.sin(s.h) * 9, clock) - swell(s.x - Math.cos(s.h) * 9, s.y - Math.sin(s.h) * 9, clock)) * 0.035 + s.v / 56 * 0.04 + (gone ? s.down * 0.32 : 0) + (s.fired < 0.3 ? 0.08 * (1 - s.fired / 0.3) : 0);
      const ch = Math.cos(s.h), sh = Math.sin(s.h), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch), z0 = 0.4 + swell(s.x, s.y, clock) * 0.8 + sinkZ;
      const at = (p: V3): V3 => { const y = p[1] * cr - p[2] * sr, z = p[1] * sr + p[2] * cr, x = p[0] * cp - z * sp, zz = p[0] * sp + z * cp; return [s.x + ch * x - sh * y, s.y + sh * x + ch * y, zz + z0]; };
      const turn = Math.atan2(Math.sin(s.h - camH), Math.cos(s.h - camH));
      c.save();
      if (s.safe > 0 && s.alive) c.globalAlpha = 0.55 + 0.35 * Math.sin(clock * 14);
      if (gone) { c.globalAlpha = Math.max(0, 1 - Math.max(0, s.down - 1.6)); }
      // Foam along the hull, higher at the bow the faster it goes.
      if (!gone) {
        fill(FOAM.map(([x, y], n): V3 => { const k = 1 + 0.12 * Math.sin(clock * 5 + n * 1.9); return [s.x + ch * x * k - sh * y * k, s.y + sh * x * k + ch * y * k, z0 - 0.4]; }), 'rgba(255,255,255,.6)');
        if (s.v > 14) for (const q of [1, -1]) for (let n = 0; n < 4; n++) {
          const u = (clock * 1.8 + n / 4 + (q > 0 ? 0.12 : 0)) % 1, x = 11 - u * 9, y = q * (1.2 + u * 6.4), p = proj(s.x + ch * x - sh * y, s.y + sh * x + ch * y, z0 + Math.sin(u * Math.PI) * 2.6 * s.v / 56); if (!p) continue;
          c.beginPath(); c.arc(p.x, p.y, p.s * (1.15 - u * 0.6) * (0.5 + s.v / 80), 0, TAU); c.fillStyle = `rgba(255,255,255,${0.95 - u * 0.6})`; c.fill();
        }
      }
      solid(HULLS[i].map((f) => ({ p: f.p.map(at), c: f.c })), l, true, 0.45);
      // Where the camera stands, seen from the ship: which side and which end it looks at.
      const lx = (cx - s.x) * ch + (cy - s.y) * sh, ly = -(cx - s.x) * sh + (cy - s.y) * ch, fine = d < 190;
      const rope = (pts: V3[], colour: string, w: number, edge = false) => {
        const q = pts.map((v) => proj(...at(v))); if (q.some((v) => !v)) return;
        c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); q.forEach((v, n) => { if (n) c.lineTo(v!.x, v!.y); else c.moveTo(v!.x, v!.y); });
        const k = Math.max(px * 0.7, q[0]!.s * w); if (edge) { c.lineWidth = k + l * 1.5; c.strokeStyle = INK; c.stroke(); } c.lineWidth = k; c.strokeStyle = colour; c.stroke();
      };
      const near = CUTS.map((q) => q.x).slice(0, -1);
      if (fine) for (const q of [1, -1]) if (ly * q > 5) {
        // The seams of the planks, round windows with a golden rim.
        for (const u of [0.2, 0.38]) rope([...near, 11].map((x) => side(x, q, u)), darker(WOOD, 0.3), 0.18);
        for (const x of [-6.5, -2, 2.5]) { const o = proj(...at(side(x, q, 0.72))); if (o) { const w = Math.min(1, Math.abs(ly) / 30) * 0.5 + 0.5; c.beginPath(); c.ellipse(o.x, o.y, o.s * w, o.s, 0, 0, TAU); c.fillStyle = '#2a3a55'; c.fill(); c.lineWidth = Math.max(px, o.s * 0.42); c.strokeStyle = GOLD; c.stroke(); } }
      }
      if (fine && lx < -11) {
        // The stern: seams, two lit windows, a golden sill, the rudder.
        const a = CUTS[0], x = a.x - 0.08, b = (y: number, z: number): V3 => [x, y, z];
        for (const z of [0.6, 1.9]) rope([b(-3.5, z), b(3.5, z)], darker(WOOD, 0.35), 0.2);
        for (const y of [-1.9, 1.9]) { fill([b(y - 1.15, 2.7), b(y + 1.15, 2.7), b(y + 1.15, 5), b(y, 5.6), b(y - 1.15, 5)].map(at), '#ffe08a', l); rope([b(y, 2.7), b(y, 5.5)], WOOD, 0.22); rope([b(y - 1.1, 3.9), b(y + 1.1, 3.9)], WOOD, 0.22); }
        rope([b(-3.7, 2.2), b(3.7, 2.2)], GOLD, 0.45, true); rope([b(-4.4, 6.6), b(4.4, 6.6)], GOLD, 0.6, true); rope([b(0, 1.6), b(0, -0.6)], darker(WOOD, 0.25), 1, true);
      }
      fill(DECK.map(at), PLANK, l);
      if (fine) for (const y of [-2.7, -0.9, 0.9, 2.7]) rope([[-9.6, y * 0.82, 3.45], [-3, y, 3.45], [Math.abs(y) > 2 ? 5 : 8.6, y * 0.85, 3.45]], darker(PLANK, 0.2), 0.14);
      // A railing on posts along both sides: the far one now, the near one over everything on the deck.
      const rail = (q: number) => { for (const x of [-9.6, -6, -2, 2, 5.4]) { const o = side(x, q, 1); rope([o, [o[0], o[1], o[2] + 1.7]], PLANK, 0.5, true); } rope([-9.8, -6, -2, 2, 6].map((x): V3 => { const o = side(x, q, 1); return [o[0], o[1], o[2] + 1.8]; }), COLOURS[i], 0.6, true); };
      const mine = ly >= 0 ? 1 : -1; if (fine) { rail(-mine); if (own) rail(mine); }
      const parts: { p: V3; go: () => void }[] = [];
      if (fine) {
        // What lies about on the deck: a barrel, a heap of balls, a chest with gold.
        parts.push({ p: [1.2, -3.2, 4], go: () => {
          const a = proj(...at([1.2, -3.2, 3.4])), b = proj(...at([1.2, -3.2, 6.6])); if (!a || !b) return; const w = a.s * 1.25, m = (a.y + b.y) / 2;
          c.beginPath(); c.moveTo(b.x - w * 0.85, b.y); c.quadraticCurveTo(a.x - w * 1.25, m, a.x - w * 0.85, a.y); c.quadraticCurveTo(a.x, a.y + w * 0.6, a.x + w * 0.85, a.y); c.quadraticCurveTo(a.x + w * 1.25, m, b.x + w * 0.85, b.y); c.closePath(); c.fillStyle = '#a5632f'; c.fill(); c.lineWidth = l; c.strokeStyle = INK; c.stroke();
          c.lineWidth = Math.max(px * 0.7, w * 0.22); c.strokeStyle = '#6d7686'; for (const k of [0.3, 0.72]) { const y = b.y + (a.y - b.y) * k; c.beginPath(); c.moveTo(a.x - w, y); c.quadraticCurveTo(a.x, y + w * 0.5, a.x + w, y); c.stroke(); }
          c.beginPath(); c.ellipse(b.x, b.y, w * 0.85, w * 0.45, 0, 0, TAU); c.fillStyle = '#c98548'; c.fill(); c.lineWidth = l; c.strokeStyle = INK; c.stroke();
        } });
        parts.push({ p: [3, 3, 4], go: () => { for (const [x, y, z] of [[3.8, 2.4, 4.1], [2.4, 2.4, 4.1], [3, 3.5, 4.1], [3, 2.8, 5.2]]) { const o = proj(...at([x, y, z])); if (!o) continue; const r = o.s * 0.78; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fillStyle = '#343b49'; c.fill(); c.lineWidth = l * 0.8; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(o.x - r * 0.3, o.y - r * 0.35, r * 0.25, 0, TAU); c.fillStyle = '#aeb7c6'; c.fill(); } } });
        parts.push({ p: [-3, 3.2, 4.4], go: () => {
          const bx = (x0: number, x1: number, y0: number, y1: number, za: number, zb: number, col: string): Face[] => { const q: [number, number][] = [[x1, y0], [x1, y1], [x0, y1], [x0, y0]]; return [...q.map((v, n): Face => { const m = q[(n + 1) % 4]; return { p: [at([v[0], v[1], za]), at([m[0], m[1], za]), at([m[0], m[1], zb]), at([v[0], v[1], zb])], c: col }; }), { p: q.map((v) => at([v[0], v[1], zb])), c: col }]; };
          solid(bx(-4.4, -1.8, 2.2, 4.2, 3.4, 5, '#9a5a2b'), l); fill([[-4.1, 2.5, 5.05], [-2.1, 2.5, 5.05], [-2.1, 3.9, 5.05], [-4.1, 3.9, 5.05]].map((v) => at(v as V3)), GOLD);
          for (const [x, y] of [[-3.6, 2.8], [-2.7, 3.1], [-3.2, 3.6]]) { const o = proj(...at([x, y, 5.3])); if (o) { c.beginPath(); c.arc(o.x, o.y, o.s * 0.5, 0, TAU); c.fillStyle = '#ffe27a'; c.fill(); c.lineWidth = l * 0.6; c.strokeStyle = INK; c.stroke(); } }
        } });
        // The lantern at the stern.
        if (!own) parts.push({ p: [-9.8, -3.6, 8], go: () => {
          rope([[-9.6, -3.6, 6.4], [-9.6, -3.6, 8.2]], IRON, 0.4, true); const o = proj(...at([-9.6, -3.6, 9.2])); if (!o) return; const r = o.s;
          c.fillStyle = `rgba(255,226,122,${0.28 + 0.08 * Math.sin(clock * 9 + i)})`; c.beginPath(); c.arc(o.x, o.y, r * 2.3, 0, TAU); c.fill();
          c.beginPath(); c.roundRect(o.x - r * 0.85, o.y - r, r * 1.7, r * 2, r * 0.5); c.fillStyle = '#ffe27a'; c.fill(); c.lineWidth = l; c.strokeStyle = INK; c.stroke();
          c.beginPath(); c.moveTo(o.x - r * 1.1, o.y - r * 0.9); c.lineTo(o.x, o.y - r * 1.9); c.lineTo(o.x + r * 1.1, o.y - r * 0.9); c.closePath(); c.fillStyle = IRON; c.fill(); c.stroke();
        } });
      }
      // The gun at the bow: it swells while the fuse burns, and jumps back when it fires.
      const kick = s.fired < 0.25 ? (1 - s.fired / 0.25) * 2.4 : 0, burn = s.holding ? s.charge : 0;
      parts.push({ p: [7, 0, 5], go: () => {
        const a = at([2.5 - kick, 0, 6.4]), b = at([11.5 - kick, 0, 9]), pa = proj(...a), pb = proj(...b), w = at([4.6 - kick, 0, 5]), pw = proj(...w); if (!pa || !pb || !pw) return;
        const k = 1 + burn * 0.28 + (burn > 0.98 ? Math.sin(clock * 40) * 0.05 : 0), wd = pb.s * 4 * k;
        for (const y of [-2.5, 2.5]) { const q = proj(...at([4.6 - kick, y, 5])); if (!q) continue; c.beginPath(); c.arc(q.x, q.y, q.s * 1.9, 0, TAU); c.fillStyle = '#8a5a2e'; c.fill(); c.lineWidth = l; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(q.x, q.y, q.s * 0.6, 0, TAU); c.fillStyle = GOLD; c.fill(); }
        c.lineCap = 'round'; c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.lineWidth = wd + l * 2; c.strokeStyle = INK; c.stroke(); c.lineWidth = wd; c.strokeStyle = burn ? `rgb(${69 + 170 * burn},${77 + 20 * burn},${92 - 40 * burn})` : IRON; c.stroke();
        // Golden hoops, and a light line along the barrel.
        for (const u of [0.3, 0.68]) { const x = pa.x + (pb.x - pa.x) * u, y = pa.y + (pb.y - pa.y) * u, a0 = Math.atan2(pb.y - pa.y, pb.x - pa.x) + Math.PI / 2, w2 = wd * 0.5; c.lineCap = 'butt'; c.beginPath(); c.moveTo(x - Math.cos(a0) * w2, y - Math.sin(a0) * w2); c.lineTo(x + Math.cos(a0) * w2, y + Math.sin(a0) * w2); c.lineWidth = Math.max(px, wd * 0.16); c.strokeStyle = GOLD; c.stroke(); c.lineCap = 'round'; }
        c.beginPath(); c.moveTo(pa.x - wd * 0.24, pa.y); c.lineTo(pb.x - wd * 0.24, pb.y); c.lineWidth = wd * 0.12; c.strokeStyle = 'rgba(255,255,255,.35)'; c.stroke();
        const towards = -Math.cos(turn);
        c.beginPath(); c.ellipse(pb.x, pb.y, wd * 0.62, wd * (0.4 + 0.22 * Math.abs(towards)), 0, 0, TAU); c.fillStyle = towards > 0 ? '#14171d' : lighter(IRON, 0.12); c.fill(); c.lineWidth = l * 1.4; c.strokeStyle = INK; c.stroke();
        if (burn) { const r = pa.s * (1 + Math.random() * 0.8); c.beginPath(); for (let n = 0; n < 10; n++) { const q = n / 10 * TAU + clock * 9, rr = n % 2 ? r * 0.45 : r * 1.4; c.lineTo(pa.x + Math.cos(q) * rr, pa.y - wd * 0.6 + Math.sin(q) * rr); } c.closePath(); c.fillStyle = '#ffd43a'; c.fill(); c.lineWidth = px * 0.8; c.strokeStyle = '#e2672a'; c.stroke(); }
      } });
      // The mast and the striped sail. Your own ship shows only its flag, at the stern: a sail would hide where you shoot.
      if (own) parts.push({ p: [-8, 3.4, 9], go: () => {
        const q = at([-8, 3.4, 5.6]), b = at([-8, 3.4, 12.6]); flag(q[0], q[1], q[2], b[2], col, 5.4, 3.6, i);
      } });
      else parts.push({ p: [0.5, 0, 9], go: () => {
        const a = proj(...at([0.5, 0, 3.4])), b = proj(...at([0.5, 0, 21])); if (!a || !b) return;
        if (fine) {
          // Bowsprit with a small sail, ropes from the mast to the rails with rungs to climb.
          rope([[10, 0, 6], [17, 0, 9]], '#8a5a2e', 0.8, true);
          fill([[15.6, 0, 8.6], [2, 0, 17.4], [6.4, 1.6, 8.8]].map((v) => at(v as V3)), lighter(col, 0.25), l);
          for (const q of [1, -1]) { rope([[-3.4, q * 5.2, 5], [0.5, 0, 17.4]], ROPE, 0.2); rope([[-0.6, q * 5.4, 4.8], [0.5, 0, 17.4]], ROPE, 0.2); for (const u of [0.2, 0.4, 0.6]) rope([[-3.4 + 3.9 * u, q * 5.2 * (1 - u), 5 + 12.4 * u], [-0.6 + 1.1 * u, q * 5.4 * (1 - u), 4.8 + 12.6 * u]], ROPE, 0.16); }
          rope([[-9.6, 0, 6.8], [0.5, 0, 19]], ROPE, 0.18);
        }
        c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineWidth = b.s * 1 + l; c.strokeStyle = INK; c.stroke(); c.lineWidth = b.s * 0.9; c.strokeStyle = '#8a5a2e'; c.stroke();
        const top = 16.6, low = 8.2, belly = 1.4 + 1.6 * Math.min(1, s.v / 50), n = 6;
        const pt = (k: number, z: number): V3 => at([0.8 + belly * Math.sin(k / n * Math.PI) * (z === top ? 0.35 : 1), -5.4 + 10.8 * k / n, z]);
        for (let k = 0; k < n; k++) fill([pt(k, top), pt(k + 1, top), pt(k + 1, low), pt(k, low)], k % 2 ? '#fff' : col);
        const all: V3[] = []; for (let k = 0; k <= n; k++) all.push(pt(k, top)); for (let k = n; k >= 0; k--) all.push(pt(k, low));
        if (path(all)) { c.lineWidth = l; c.strokeStyle = INK; c.stroke(); }
        // The yards the sail hangs on, a patch, and a hole for every ball it took.
        rope([[0.6, -6.1, top], [0.6, 6.1, top]], '#8a5a2e', 0.7, true); rope([[0.6, -5.9, low], [0.6, 5.9, low]], '#8a5a2e', 0.55, true);
        if (fine) {
          fill([pt(4.5, 10.9), pt(5.5, 11.2), pt(5.4, 9.2), pt(4.4, 9)], '#e8cf9a', l * 0.7);
          for (let k = 0; k < HP - s.hp; k++) { const o = proj(...pt(k ? 5 : 1, k ? 14.6 : 10)); if (o) { c.beginPath(); for (let n = 0; n < 9; n++) { const a1 = n / 9 * TAU, r = o.s * (n % 2 ? 0.8 : 1.4); c.lineTo(o.x + Math.cos(a1) * r, o.y + Math.sin(a1) * r); } c.closePath(); c.fillStyle = '#3a6f93'; c.fill(); c.lineWidth = l * 0.8; c.strokeStyle = INK; c.stroke(); } }
          // The crow's nest.
          const u = proj(...at([0.5, 0, 17.6])), v = proj(...at([0.5, 0, 19.4])); if (u && v) { c.beginPath(); c.moveTo(u.x - u.s * 1.1, u.y); c.lineTo(u.x + u.s * 1.1, u.y); c.lineTo(v.x + v.s * 1.7, v.y); c.lineTo(v.x - v.s * 1.7, v.y); c.closePath(); c.fillStyle = WOOD; c.fill(); c.lineWidth = l; c.strokeStyle = INK; c.stroke(); rope([[0.5, -1.7, 19.4], [0.5, 1.7, 19.4]], GOLD, 0.4); }
        }
        const m = proj(...at([0.8 + belly, 0, (top + low) / 2])); if (m && m.s * 3 > 4 * px) smiley(m.x, m.y, m.s * 2.1);
        // The pennant at the top.
        const w = b.s * 5, wv = Math.sin(clock * 6 + i) * b.s * 0.7; c.beginPath(); c.moveTo(b.x, b.y - b.s * 0.4); c.lineTo(b.x + w, b.y + b.s * 1.1 + wv); c.lineTo(b.x, b.y + b.s * 2.6); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = l * 0.8; c.strokeStyle = INK; c.stroke();
      } });
      parts.push({ p: [-6, 0, 6], go: () => {
        const f = proj(...at([-6.4, own ? -1.6 : 0, 3.6])); if (!f) return;
        const cheerful = own && look > 0, face = cheerful ? Math.PI : turn;
        pirate(c, clock, px, f.x, f.y, f.s * (own ? 7.4 : 10), i, face, gone || s.hurt < 0.7 ? 'oh' : cheerful || s.fired < 0.8 ? 'grin' : s.holding ? 'teeth' : 'smile', gone || cheerful || s.hurt < 0.5);
      } });
      parts.map((q) => { const w = at(q.p); return { q, d: (w[0] - cx) * fx + (w[1] - cy) * fy }; }).sort((a, b) => b.d - a.d).forEach(({ q }) => q.go());
      if (fine && !own) rail(mine);
      // One ball from going down: it smokes.
      if (s.alive && s.hp === 1) for (let n = 0; n < 3; n++) { const u = (clock * 0.55 + n / 3) % 1, o = proj(...at([-4 - u * 5, 2.6, 5 + u * 12])); if (o) { c.beginPath(); c.arc(o.x + Math.sin(u * 6 + n) * o.s, o.y, o.s * (0.7 + u * 1.7), 0, TAU); c.fillStyle = `rgba(70,76,90,${0.5 * (1 - u)})`; c.fill(); } }
      c.restore();
      if (s.alive && !own) {
        const t = proj(s.x, s.y, 28); if (!t) return;
        const r = Math.max(3 * px, Math.min(5.5 * px, t.s * 1.5)), y = Math.max(t.y, r * 4);
        for (let k = 0; k < HP; k++) { c.beginPath(); c.arc(t.x + (k - 1) * r * 2.5, y, r, 0, TAU); c.fillStyle = k < s.hp ? col : 'rgba(20,28,40,.35)'; c.fill(); c.lineWidth = px; c.strokeStyle = INK; c.stroke(); }
        const nm = names?.[i]; if (nm) { c.font = `700 ${Math.round(12 * px)}px system-ui, sans-serif`; c.textAlign = 'center'; c.lineWidth = px * 3; c.strokeStyle = 'rgba(20,28,40,.75)'; c.strokeText(nm.slice(0, 18), t.x, y - r * 2); c.fillStyle = '#fff'; c.fillText(nm.slice(0, 18), t.x, y - r * 2); }
      }
    };

    g.ports.forEach((p, n) => { if (!inside(p.x, p.y, ISLE)) add(p.x, p.y, () => isle(p, n)); });
    ROCKS.forEach((r) => { if (!inside(r.x, r.y, r.r)) add(r.x, r.y, () => {
      const l = thick(Math.hypot(r.x - cx, r.y - cy));
      if (r.palm) { hill(r.x, r.y, [[r.r, 0, SAND], [r.r - 8, 4, SAND], [r.r - 15, 6, GRASS]], l); palm(r.x + 5, r.y - 3, 5, 20, 3); palm(r.x - 5, r.y + 5, 5, 15, -3); }
      else hill(r.x, r.y, [[r.r, 0, STONE], [r.r * 0.72, 9, STONE], [r.r * 0.3, 15, lighter(STONE, 0.12)]], l);
    }); });
    g.ships.forEach((s, i) => add(s.x, s.y, () => ship(s, i)));
    for (const b of g.balls) add(b.x, b.y, () => {
      const w = proj(b.x, b.y, 0), p = proj(b.x, b.y, b.z); if (!p || !w) return;
      c.beginPath(); c.ellipse(w.x, w.y, w.s * 1.8, Math.max(0.5, w.s * 1.8 * cz / w.d), 0, 0, TAU); c.fillStyle = 'rgba(10,30,50,.3)'; c.fill();
      const r = Math.max(2.4 * px, p.s * 1.9); c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fillStyle = '#2b2f3b'; c.fill(); c.lineWidth = Math.max(px, r * 0.2); c.strokeStyle = COLOURS[b.by]; c.stroke();
      c.beginPath(); c.arc(p.x - r * 0.35, p.y - r * 0.35, r * 0.25, 0, TAU); c.fillStyle = '#fff'; c.fill();
    });
    for (const f of g.fx) add(f.x, f.y, () => {
      const u = f.t / 0.9, p = proj(f.x, f.y, f.z); if (!p) return;
      const s = Math.min(p.s, 7 * px);
      if (f.kind === 'smoke') { for (let n = 0; n < 4; n++) { c.beginPath(); c.arc(p.x + Math.cos(n * 1.9) * s * (1 + 4 * u), p.y - s * 6 * u + Math.sin(n * 1.9) * s * 2, s * (1.4 + 2.4 * u), 0, TAU); c.fillStyle = `rgba(245,245,245,${0.7 * (1 - u)})`; c.fill(); } }
      else if (f.kind === 'splash') {
        const r = s * (2 + 7 * u); c.beginPath(); c.ellipse(p.x, p.y, r, r * 0.35, 0, 0, TAU); c.lineWidth = px * 2; c.strokeStyle = `rgba(255,255,255,${1 - u})`; c.stroke();
        for (let n = 0; n < 7; n++) { const a = -Math.PI * (0.15 + 0.7 * n / 6), h = s * 9 * (u * 2.4 - u * u * 2.8); c.beginPath(); c.arc(p.x + Math.cos(a) * s * 7 * u, p.y + Math.sin(a) * h, s * 0.9 * (1 - u) + px, 0, TAU); c.fillStyle = '#fff'; c.fill(); }
      } else {
        const r = s * (3 + 5 * Math.sqrt(u)), hot = f.kind === 'hit';
        c.globalAlpha = 1 - u; c.beginPath(); for (let n = 0; n < 16; n++) { const a = n / 16 * TAU, rr = n % 2 ? r * 0.55 : r; c.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr); } c.closePath();
        c.fillStyle = hot ? '#ffb02e' : '#d9c08a'; c.fill(); c.lineWidth = px * 1.6; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(p.x, p.y, r * 0.4, 0, TAU); c.fillStyle = hot ? '#fff6b8' : '#fff'; c.fill(); c.globalAlpha = 1;
      }
    }, 8);
    items.sort((a, b) => b.d - a.d);
    for (const it of items) it.go();

    // How far the fuse has burnt.
    if (me.holding && g.phase === 'play') {
      const p = proj(me.x, me.y, 0); if (p) {
        const w = Math.min(W * 0.44, 190 * px), h = 9 * px, x = W / 2 - w / 2, y = Math.min(H - h * 2.2, p.y + 34 * px);
        c.beginPath(); c.roundRect(x - px * 2, y - px * 2, w + px * 4, h + px * 4, h); c.fillStyle = INK; c.fill();
        c.beginPath(); c.roundRect(x, y, Math.max(h, w * me.charge), h, h / 2); c.fillStyle = me.charge > 0.8 ? '#ff6a4d' : me.charge > 0.45 ? '#ffb02e' : '#ffe14a'; c.fill();
      }
    }
    if (flash > 0) { const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7); v.addColorStop(0, 'rgba(255,60,40,0)'); v.addColorStop(1, `rgba(255,60,40,${0.5 * flash})`); c.fillStyle = v; c.fillRect(0, 0, W, H); }

    // The map: your ship in its place with the bow up, harbours as flags in their owner's colour.
    const mr = Math.max(38 * px, Math.min(W, H) * 0.145), mx = W - mr - 8 * px, my = mr + 8 * px, sc = mr / (SEA + 30), ch = Math.cos(camH), sh = Math.sin(camH);
    const on = (x: number, y: number) => ({ x: mx + (-x * sh + y * ch) * sc, y: my - (x * ch + y * sh) * sc });
    c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fillStyle = 'rgba(16,74,112,.8)'; c.fill(); c.lineWidth = px * 2; c.strokeStyle = 'rgba(255,255,255,.85)'; c.stroke();
    for (const r of ROCKS) { const p = on(r.x, r.y); c.beginPath(); c.arc(p.x, p.y, Math.max(1.5 * px, r.r * sc), 0, TAU); c.fillStyle = 'rgba(240,217,154,.7)'; c.fill(); }
    for (const p of g.ports) {
      const m = on(p.hx, p.hy); c.beginPath(); c.arc(m.x, m.y, HARBOUR * sc, 0, TAU); c.fillStyle = `${COLOURS[p.owner]}88`; c.fill(); c.lineWidth = px * 0.8; c.strokeStyle = 'rgba(255,255,255,.7)'; c.stroke();
      const q = on(p.x, p.y), r = 6 * px; c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fillStyle = COLOURS[p.owner]; c.fill(); c.lineWidth = px * 1.4; c.strokeStyle = '#fff'; c.stroke();
      if (p.prog > 0 && p.taker >= 0) { c.beginPath(); c.moveTo(q.x, q.y); c.arc(q.x, q.y, r, -Math.PI / 2, -Math.PI / 2 + p.prog * TAU); c.closePath(); c.fillStyle = COLOURS[p.taker]; c.fill(); }
    }
    g.ships.forEach((s, i) => {
      if (!s.alive) return; const p = on(s.x, s.y), a = s.h - camH, r = (i === eyes ? 5.6 : 4.4) * px;
      c.save(); c.translate(p.x, p.y); c.rotate(a); c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.7, r * 0.8); c.lineTo(-r * 0.7, r * 0.8); c.closePath(); c.fillStyle = COLOURS[i]; c.fill(); c.lineWidth = px * 1.2; c.strokeStyle = i === eyes ? '#fff' : INK; c.stroke(); c.restore();
      if (i === eyes && s.holding) { const e = on(s.x + Math.cos(s.h) * rangeOf(s.charge), s.y + Math.sin(s.h) * rangeOf(s.charge)); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(e.x, e.y); c.lineWidth = px; c.strokeStyle = '#fff36b'; c.stroke(); }
    });
  };
  return { draw, fit, reset, cheer: () => { look = 1.6; } };
}
