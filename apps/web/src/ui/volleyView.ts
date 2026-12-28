// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BALL_R, BODY_UP, GROUND, H, MID, NET_TOP, TOUCHES, W, ringAt, type Game, type Happened, type Side } from '../lib/games/volley';

/**
 * The picture of Volleyball: a beach in pixel art. The scene is painted on a small canvas, one pixel for each point
 * of the court (400 by 300), and enlarged without smoothing. All of it is drawn here, there are no picture files:
 * a shape is drawn four times as large with the canvas's own lines and curves, then one point out of four is taken
 * and a dark line is put round it (`bake`), which gives clean pixels. What does not move is painted once and kept.
 */
type C = CanvasRenderingContext2D;
type Rgb = [number, number, number];
const INK = '#15203a', HORIZON = 166, SHORE = 228;
const TEAL = ['#08767f', '#0f9f9b', '#22cdb4', '#52e8cc', '#b4fbea'], ORANGE = ['#b4500c', '#e2740f', '#ff9a1f', '#ffb94c', '#ffe3a6'], BOOT = ['#5b2f14', '#7d4520', '#9c5c2c', '#bd7a40', '#dba064'], RED = ['#8c1026', '#bd1a34', '#e42e45', '#f65a66', '#ff9aa0'];
const hex = (s: string): Rgb => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function sheet(w: number, h: number, read = false): [HTMLCanvasElement, C] {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  return [cv, cv.getContext('2d', { willReadFrequently: read })!];
}
/** A row of numbers that is the same every time, for grains of sand and the like. */
export const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const FINE = 4;
/** Draws large, takes one point out of four in each direction, and puts a dark line round it. */
function bake(w: number, h: number, draw: (c: C) => void, line: string | null = INK): HTMLCanvasElement {
  const [, big] = sheet(w * FINE, h * FINE, true), [cv, c] = sheet(w, h);
  big.scale(FINE, FINE); big.lineJoin = big.lineCap = 'round'; draw(big);
  const from = big.getImageData(0, 0, w * FINE, h * FINE).data, to = c.createImageData(w, h), d = to.data, ink = line ? hex(line) : [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y * FINE + 2) * w * FINE + x * FINE + 2) * 4, o = (y * w + x) * 4;
    if (from[i + 3] > 127) { d[o] = from[i]; d[o + 1] = from[i + 1]; d[o + 2] = from[i + 2]; d[o + 3] = 255; }
  }
  if (line) {
    const full = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] === 255, edge: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1))) edge.push((y * w + x) * 4);
    for (const o of edge) { d[o] = ink[0]; d[o + 1] = ink[1]; d[o + 2] = ink[2]; d[o + 3] = 255; }
  }
  c.putImageData(to, 0, 0);
  return cv;
}
const oval = (c: C, x: number, y: number, rx: number, ry: number, colour: string, turn = 0) => { c.fillStyle = colour; c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, 7); c.fill(); };
/** A round thing in five shades, lit from the upper left (`l` is -1 where the drawing is mirrored). */
function orb(c: C, x: number, y: number, rx: number, ry: number, ramp: string[], l = 1) {
  c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.clip();
  c.fillStyle = ramp[0]; c.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  oval(c, x - rx * 0.08 * l, y - ry * 0.1, rx * 0.98, ry * 0.96, ramp[1]);
  oval(c, x - rx * 0.14 * l, y - ry * 0.2, rx * 0.88, ry * 0.86, ramp[2]);
  oval(c, x - rx * 0.3 * l, y - ry * 0.4, rx * 0.5, ry * 0.42, ramp[3]);
  oval(c, x - rx * 0.46 * l, y - ry * 0.56, rx * 0.2, ry * 0.15, ramp[4], -0.5 * l);
  c.restore();
}
function poly(c: C, pts: number[], fill: string) { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); }
function stroke(c: C, colour: string, w: number, path: (c: C) => void) { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); path(c); c.stroke(); }

// ---- The two players -------------------------------------------------------------------------------------------

/** What a player is doing in the picture. */
export type Pose = 'stand' | 'run' | 'up' | 'down' | 'land' | 'glad' | 'sad' | 'dive' | 'lie';
const FW = 124, FH = 92, FX = 62, FY = 84;
interface Look { /** The side of a dive. */ dir?: number; pose: Pose; step: number; lx: number; ly: number; blink: boolean }
function figure(who: Side, l: Look): HTMLCanvasElement {
  return bake(FW, FH, (c) => {
    // Both are drawn looking to the right; the one on the right side is mirrored, but the sun stays where it is.
    const lies = l.pose === 'lie', flat = lies || l.pose === 'dive', m = flat ? l.dir! : who ? -1 : 1, ramp = who ? ORANGE : TEAL;
    c.translate(FX, FY); c.scale(m, 1);
    if (flat) { c.translate(-4, lies ? -19 : -22); c.rotate(lies ? 1.38 : 1.05); c.translate(0, 31); }
    const { pose, step } = l, swing = pose === 'run' ? [0, 1, 0, -1][step] : 0, air = pose === 'up' || pose === 'down' || flat;
    const squash = pose === 'land' ? 3 : pose === 'stand' ? step * 0.8 : pose === 'up' ? -1.2 : 0;
    const by = -31 + squash - (pose === 'run' ? Math.abs(swing) * 1.5 : 0), rx = 22 + squash * 0.7, ry = 22 - squash * 0.7;
    const boot = (x: number, y: number, turn = 0) => { c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = INK; c.beginPath(); c.roundRect(-9, -6.5, 19, 13, 6); c.fill(); c.beginPath(); c.roundRect(-8, -5.5, 17, 11, 5); c.clip(); c.fillStyle = BOOT[1]; c.fillRect(-9, -7, 20, 14); oval(c, -1, -3, 8, 4.5, BOOT[2]); oval(c, -2 * m, -4, 3.5, 1.6, BOOT[3]); c.fillStyle = BOOT[0]; c.fillRect(-9, 3.6, 20, 3); c.restore(); };
    const arm = (x: number, y: number) => { oval(c, x, by + y, 8.1, 7.4, INK); orb(c, x, by + y, 7, 6.3, ramp, m); };
    // The far arm and the feet, the body over them, the near arm last.
    if (air) { boot(-12, by + 25, pose === 'up' ? 0.5 : 0.2); boot(9, by + 24, pose === 'up' ? 0.25 : -0.15); }
    else { boot(-11 + swing * 7, -5 - (swing > 0 ? 3 : 0)); boot(10 - swing * 7, -5 - (swing < 0 ? 3 : 0)); }
    if (pose === 'glad') arm(-23, -14); else if (flat) arm(-21, 10); else if (air) arm(-25, pose === 'up' ? 9 : -4); else if (pose === 'sad') arm(-22, 12); else arm(-24 - swing * 2, 7 - swing * 3);
    oval(c, 0, by, rx + 1, ry + 1, INK); orb(c, 0, by, rx, ry, ramp, m);
    // The face looks towards the net.
    const fx = 6, ey = by - 5;
    for (const e of [-1, 1]) {
      const x = fx + e * 7.4;
      if (l.blink) { stroke(c, INK, 1.8, (k) => { k.moveTo(x - 4, ey); k.quadraticCurveTo(x, ey + 3, x + 4, ey); }); continue; }
      oval(c, x, ey, 6.4, 8.2, INK); oval(c, x, ey, 5.4, 7.2, '#ffffff');
      const px = x + l.lx * 2 * m, py = ey + l.ly * 2.8;
      oval(c, px, py, 3.2, 4.4, INK); oval(c, px - 1 * m, py - 1.8, 1.2, 1.4, '#ffffff');
    }
    if (pose === 'sad' || lies) stroke(c, INK, 1.8, (k) => { k.moveTo(fx - 4, by + 13); k.quadraticCurveTo(fx + 1, by + 7, fx + 6, by + 13); });
    else {
      const wide = pose === 'glad' || pose === 'up' ? 1.25 : 1;
      c.save(); c.translate(fx + 1, by + 5.5); c.scale(wide, wide); c.fillStyle = INK; c.beginPath(); c.moveTo(-7, -0.5); c.quadraticCurveTo(0, 2.5, 7, -1.5); c.quadraticCurveTo(6, 9.5, 0, 9.5); c.quadraticCurveTo(-6, 9, -7, -0.5); c.fill();
      c.save(); c.clip(); c.fillStyle = '#7d1022'; c.fillRect(-6, 1.5, 12, 9); oval(c, 0.5, 8.5, 4.2, 3.4, '#ff7484'); c.restore(); c.restore();
      oval(c, fx - 14, by + 4, 2.6, 1.6, ramp[4]); oval(c, fx + 14.5, by + 3, 2.2, 1.5, ramp[4]);
    }
    if (who) bandana(c, by, m, step + (pose === 'run' || air ? 1 : 0)); else hat(c, by - (pose === 'down' ? 2 : 0));
    if (pose === 'glad') arm(24, -15); else if (flat) arm(23, -17); else if (air) arm(24, pose === 'up' ? -13 : -8); else if (pose === 'sad') arm(23, 12); else arm(24 + swing * 2, 7 + swing * 3);
  });
}
/** The captain's hat, black with a gold edge and a skull. */
function hat(c: C, by: number) {
  c.save(); c.translate(-1, by - 1); c.scale(0.94, 0.88);
  const brim = (k: C) => { k.moveTo(-34, -6); k.quadraticCurveTo(-36, -14, -30, -17); k.quadraticCurveTo(-24, -21, -22, -32); k.quadraticCurveTo(-12, -44, 2, -40); k.quadraticCurveTo(12, -37, 18, -31); k.quadraticCurveTo(23, -29, 25, -30); k.quadraticCurveTo(29, -23, 25, -14); k.quadraticCurveTo(14, -22, -2, -20); k.quadraticCurveTo(-18, -18, -25, -4); k.quadraticCurveTo(-31, -1, -34, -6); };
  stroke(c, INK, 2.4, brim); c.fillStyle = '#20222e'; c.beginPath(); brim(c); c.fill();
  c.save(); c.beginPath(); brim(c); c.clip();
  oval(c, -8, -38, 16, 7, '#3d4256'); oval(c, -28, -14, 4, 5, '#3d4256');
  stroke(c, '#8a4d10', 6.4, brim); stroke(c, '#f2a62a', 4.4, brim); stroke(c, '#ffd968', 1.6, (k) => { k.moveTo(-31, -15); k.quadraticCurveTo(-23, -21, -21, -32); k.quadraticCurveTo(-12, -42, 2, -38.5); });
  c.restore();
  oval(c, 0, -31, 6.6, 5.6, '#fdf8ea'); c.fillStyle = '#fdf8ea'; c.fillRect(-3.6, -27.5, 7.2, 5); oval(c, -2.6, -30.5, 1.7, 1.9, INK); oval(c, 2.6, -30.5, 1.7, 1.9, INK);
  c.fillStyle = INK; c.fillRect(-0.7, -25.5, 1.4, 3);
  c.restore();
}
/** The red scarf of the other one, tied at the back. */
function bandana(c: C, by: number, m: number, flutter: number) {
  const f = flutter % 2 ? 3 : 0;
  c.save(); c.translate(0, by);
  poly(c, [-20, -11, -34, -20 - f, -38, -13 - f, -30, -9, -40, -3 + f, -34, 4 + f, -20, -6], RED[1]);
  poly(c, [-22, -11, -33, -18 - f, -35, -14 - f, -25, -9], RED[3]); poly(c, [-24, -7, -36, -2 + f, -33, 1 + f, -22, -6], RED[2]);
  const cap = (k: C) => { k.moveTo(-23, -5); k.bezierCurveTo(-24, -34, 20, -36, 22, -11); k.quadraticCurveTo(12, -20, -2, -17); k.quadraticCurveTo(-14, -14, -23, -5); };
  stroke(c, INK, 2.2, cap); c.beginPath(); cap(c); c.fillStyle = RED[1]; c.fill(); c.save(); c.clip();
  oval(c, -2 - 3 * m, -20, 21, 10, RED[2]); oval(c, -3 - 7 * m, -24, 9, 3.4, RED[3], -0.2); oval(c, -5 - 8 * m, -25, 3.4, 1.4, RED[4], -0.2);
  stroke(c, RED[0], 1.2, (k) => { k.moveTo(-20, -9); k.quadraticCurveTo(-6, -20, 20, -15); });
  c.restore(); oval(c, -22, -8, 5.4, 5.8, INK); oval(c, -22, -8, 4.4, 4.8, RED[2]); oval(c, -23, -9.500, 2, 1.8, RED[3]); c.restore();
}
const figures = new Map<string, HTMLCanvasElement>();
function picture(who: Side, l: Look): HTMLCanvasElement {
  const key = [who, l.dir ?? 0, l.pose, l.step, l.lx, l.ly, +l.blink].join(); let p = figures.get(key);
  if (!p) figures.set(key, p = figure(who, l));
  return p;
}

// ---- The ball ---------------------------------------------------------------------------------------------------

const TURNS = 12;
const balls: HTMLCanvasElement[] = [];
/** Three panels of blue and white bands, over the whole of the ball. */
export function ballPanels(c: C) {
  const third = (Math.PI * 2) / 3; c.fillStyle = '#ffffff'; c.fillRect(-BALL_R * 1.5, -BALL_R * 1.5, BALL_R * 3, BALL_R * 3);
  for (let k = 0; k < 3; k++) {
    c.save(); c.rotate(k * third); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(10, -4, 20, -14); c.lineTo(30, 10); c.lineTo(2, 34); c.quadraticCurveTo(-6, 12, 0, 0); c.clip();
    for (const [r, colour] of [[24, '#ffffff'], [20.5, '#2f7ff0'], [15.5, '#ffffff'], [10.5, '#1f66e0'], [5.5, '#ffffff']] as const) oval(c, 21, 12, r, r, colour);
    c.restore();
    c.save(); c.rotate(k * third); stroke(c, '#123a94', 1.3, (q) => { q.moveTo(0, 0); q.quadraticCurveTo(10, -4, 20, -14); }); c.restore();
  }
}
/** The ball, turned: three panels of blue and white bands, so a third of a turn brings it back to itself. */
function ballAt(a: number): HTMLCanvasElement {
  const third = (Math.PI * 2) / 3, n = Math.floor(((((a % third) + third) % third) / third) * TURNS) % TURNS;
  return balls[n] ??= bake(BALL_R * 2 + 4, BALL_R * 2 + 4, (c) => {
    const R = BALL_R; c.translate(R + 2, R + 2);
    c.beginPath(); c.arc(0, 0, R, 0, 7); c.clip();
    c.save(); c.rotate((n / TURNS) * third); ballPanels(c); c.restore();
    // The shadow side stays below, whichever way the ball is turned.
    c.globalCompositeOperation = 'multiply'; c.fillStyle = '#b9c4ea'; c.beginPath(); c.arc(0, 0, R + 1, 0, 7); c.arc(-3.500, -4.500, R - 0.500, 0, 7, true); c.fill('evenodd');
    c.globalCompositeOperation = 'source-over'; oval(c, -8, -9, 3.2, 2.1, '#ffffff', -0.7);
  });
}

// ---- The beach --------------------------------------------------------------------------------------------------

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** One of the colours of a row, `t` from 0 to 1: between two of them the pixels are mixed like threads. */
const shade = (row: Rgb[], t: number, x: number, y: number): Rgb => { const v = Math.max(0, Math.min(0.9999, t)) * (row.length - 1), i = Math.floor(v); return row[Math.min(row.length - 1, i + (v - i > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 ? 1 : 0))]; };
/** Soft hills and valleys between 0 and 1. */
function noise(seed: number) {
  const r = seeded(seed), g = Array.from({ length: 4096 }, r), at = (x: number, y: number) => g[(((y & 63) << 6) | (x & 63)) & 4095], s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
const LEAF = ['#0b5a34', '#15803a', '#3aa93a', '#7dd043', '#c8ee6a'];
/** One leaf of a palm: a bent spine with narrow blades on both sides. */
function frond(c: C, x: number, y: number, a: number, len: number, droop: number, tone: number) {
  const P = (t: number): [number, number] => [x + Math.cos(a) * len * t, y + Math.sin(a) * len * t + droop * t * t], n = Math.max(7, Math.round(len / 3.6));
  for (const side of [1, -1]) for (let i = 1; i <= n; i++) {
    const t = i / n, [px, py] = P(t - 0.5 / n), [qx, qy] = P(t), dir = Math.atan2(qy - py, qx - px), l = len * 0.36 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI * 0.86) + 2;
    const b = dir + side * 0.85, ex = px + Math.cos(b) * l, ey = py + Math.sin(b) * l + l * 0.34, w = len / n * 0.75;
    poly(c, [px - Math.cos(dir) * w, py - Math.sin(dir) * w, ex, ey, px + Math.cos(dir) * w, py + Math.sin(dir) * w], LEAF[Math.max(0, Math.min(4, tone + (side * Math.cos(a) > 0 ? -1 : 0) + (i % 3 === 0 ? 1 : 0)))]);
  }
  stroke(c, LEAF[Math.min(4, tone + 1)], Math.max(0.9, len / 34), (k) => { k.moveTo(x, y); for (let t = 0.1; t <= 1; t += 0.1) k.lineTo(...P(t)); });
}
/** A palm: a trunk with rings from (x0, y0) up to (x1, y1), and its crown. */
function palm(c: C, x0: number, y0: number, x1: number, y1: number, w: number, len: number, leaves: [number, number, number][]) {
  const bend = (x1 - x0) * 0.35;
  const Q = (t: number): [number, number] => [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + bend * 0.3) + t * t * x1, y0 + (y1 - y0) * t];
  const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / (w * 0.62)));
  for (let i = 0; i < n; i++) { const [px, py] = Q(i / n), [qx, qy] = Q((i + 1) / n), r = (w / 2) * (1.15 - 0.4 * (i / n)); poly(c, [px - r * 0.86, py, px + r * 0.86, py, qx + r * 1.08, qy, qx - r * 1.08, qy], '#7a4319'); poly(c, [px - r * 0.8, py, px + r * 0.2, py, qx + r * 0.3, qy + 0.3, qx - r, qy + 0.3], '#c98a45'); poly(c, [px - r * 0.8, py, px - r * 0.3, py, qx - r * 0.35, qy + 0.3, qx - r, qy + 0.3], '#e9b56c'); }
  for (const [a, k, tone] of leaves) frond(c, x1, y1, a, len * k, len * k * 0.55, tone);
  oval(c, x1 - w * 0.4, y1 + w * 0.5, w * 0.36, w * 0.36, '#6b3a16'); oval(c, x1 + w * 0.4, y1 + w * 0.55, w * 0.36, w * 0.36, '#8a5020');
}
const CROWN: [number, number, number][] = [[-2.5, 0.85, 1], [-0.65, 0.85, 1], [3.05, 1, 2], [0.1, 1, 2], [-1.75, 0.75, 2], [-1.2, 0.8, 3], [2.55, 0.85, 3], [0.6, 0.85, 3]];

/** Heaps of round puffs on a flat foot, lit from above. */
function cloud(w: number, h: number, seed: number): HTMLCanvasElement {
  const r = seeded(seed), puffs: [number, number, number][] = [];
  // Big heads in the middle, small ones towards the ends, no two alike.
  const n = Math.max(6, Math.round(w / 9));
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, top = Math.sin(t * Math.PI), q = h * (0.1 + top * 0.2 * (0.55 + r() * 0.75)); puffs.push([w * (0.12 + 0.76 * t), h * 0.9 - q * 0.8 - h * 0.36 * top * top * r(), q]); }
  return bake(w, h, (c) => {
    c.beginPath(); c.rect(0, 0, w, h * 0.93); c.clip();
    for (const [dy, k, colour] of [[1.5, 1.05, '#8fc3f4'], [0, 1, '#c6e2fb'], [-1.2, 0.86, '#e6f3fe'], [-2.4, 0.62, '#ffffff']] as const) for (const [x, y, q] of puffs) { oval(c, x - (1 - k) * q * 0.7, y + dy, q * k, q * k, colour); if (k === 1) c.fillRect(x - q, y, q * 2, h); }
    c.fillStyle = '#a9d2f7'; c.fillRect(0, h * 0.88, w * 0.34, 1.2); c.fillRect(w * 0.6, h * 0.885, w * 0.4, 1.2); c.fillStyle = '#d9ecfd'; c.fillRect(w * 0.2, h * 0.84, w * 0.62, 1.5);
  }, null);
}
/** Everything that stands still: the sky, the sea without its waves, the island, the sand and what lies in it. */
function scenery(): HTMLCanvasElement {
  const [cv, c] = sheet(W, H), im = c.createImageData(W, H), d = im.data, r = seeded(7), n1 = noise(3), n2 = noise(11);
  const sky = ['#0a5fe8', '#0f6bee', '#1878f2', '#2487f5', '#3799f8', '#52adfa', '#78c3fb', '#a3d8fc'].map(hex);
  const sea = ['#0f4c9e', '#0f5cae', '#1070ba', '#1488c4', '#1ba3cb', '#2cbccd', '#52d2cf', '#8be4d6'].map(hex);
  const sand = ['#ffdc8a', '#fbcf74', '#f6c264', '#f0b355', '#e8a347', '#dd933c'].map(hex), wet = ['#c98a46', '#d89d55'].map(hex);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let q: Rgb;
    if (y < HORIZON) q = shade(sky, (y / HORIZON) ** 1.5, x, y);
    else if (y < SHORE) { const t = (y - HORIZON) / (SHORE - HORIZON); q = shade(sea, t * 0.95 + (n1(x / (9 + t * 26), y / (1 + t * 2.4)) - 0.5) * (0.1 + t * 0.34), x, y); }
    else {
      const t = (y - SHORE) / (H - SHORE); q = y < SHORE + 5 ? shade(wet, (y - SHORE) / 5, x, y) : shade(sand, 0.12 + t * 0.62 + (n2(x / 22, y / 5) - 0.5) * 0.5, x, y);
      const g = r(); if (g < 0.035) q = mix(q, [150, 84, 30], 0.32); else if (g > 0.965) q = mix(q, [255, 246, 200], 0.6);
    }
    const o = (y * W + x) * 4; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  // Far out: the island with its palms.
  c.drawImage(bake(100, 46, (k) => {
    k.beginPath(); k.rect(0, 0, 100, 44); k.clip();
    for (const [x, y, w, h, q] of [[50, 42, 48, 7, 0], [34, 40, 22, 11, 0], [66, 40, 25, 12, 0], [52, 38, 25, 17, 0]] as const) oval(k, x, y, w, h, LEAF[q]);
    const g = seeded(5); for (let i = 0; i < 90; i++) { const x = 12 + g() * 76, top = 40 - 17 * Math.sqrt(Math.max(0, 1 - ((x - 52) / 38) ** 2)); oval(k, x, top + 2 + g() * (41 - top), 3 + g() * 2, 1.8 + g(), LEAF[1 + Math.floor(g() * 2.6)]); }
    for (let i = 0; i < 40; i++) { const x = 3 + g() * 94; oval(k, x, 40 + g() * 4, 3.4, 2.4, ['#a86f42', '#c98f58', '#e6b984', '#f3d3a4'][Math.floor(g() * 4)]); }
    palm(k, 32, 28, 28, 14, 2.6, 10, CROWN); palm(k, 44, 24, 47, 8, 2.6, 11, CROWN);
  }, '#1a5a4a'), 218, HORIZON - 43);
  // On the left: rocks, bushes and a palm.
  c.drawImage(bake(64, 92, (k) => {
    palm(k, 14, 72, 22, 22, 7, 23, CROWN);
    const g = seeded(9);
    for (let i = 0; i < 46; i++) oval(k, g() * 34, 60 + g() * 15 + i * 0.05, 5.5, 4, LEAF[1 + Math.floor(g() * 3)]);
    for (const [x, y, w] of [[2, 82, 10], [16, 80, 9], [30, 82, 8], [41, 84, 6], [10, 86, 9], [24, 86, 8]] as const) { oval(k, x, y, w, 6.5, '#7c5238'); oval(k, x - 1, y - 1.5, w * 0.85, 4.6, '#b98a62'); oval(k, x - 2, y - 3, w * 0.5, 2.2, '#e6c196'); }
  }), -6, 130);
  // In the sand: a shell, a starfish, a sea snail and pebbles.
  c.fillStyle = 'rgba(120,62,20,.35)'; for (const [x, y, w] of [[31, 285, 22], [233, 283, 26], [351, 285, 24]]) c.fillRect(x, y, w, 2);
  c.drawImage(bake(30, 24, (k) => { k.translate(15, 20); k.fillStyle = '#f59db4'; k.beginPath(); k.moveTo(-4, 1); k.quadraticCurveTo(-15, -6, -11, -12); k.quadraticCurveTo(0, -22, 11, -12); k.quadraticCurveTo(15, -6, 4, 1); k.fill(); for (let i = -2; i <= 2; i++) { stroke(k, '#ffd6e0', 2.2, (q) => { q.moveTo(i * 0.8, -1); q.lineTo(i * 4.6, -14 + Math.abs(i) * 1.6); }); stroke(k, '#c85f80', 0.9, (q) => { q.moveTo(i * 0.8 + 1, -1); q.lineTo(i * 4.6 + 2.4, -13 + Math.abs(i) * 1.6); }); } poly(k, [-6, 0, 6, 0, 4, 3, -4, 3], '#e77f9b'); }, '#6e2440'), 27, 265);
  c.drawImage(bake(34, 32, (k) => { k.translate(17, 17); const arm = (R: number, q: number, colour: string) => { k.fillStyle = colour; k.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + 0.12 + (i * Math.PI) / 5, l = i % 2 ? q : R; k.lineTo(Math.cos(a) * l, Math.sin(a) * l); } k.closePath(); k.lineWidth = 3; k.strokeStyle = colour; k.stroke(); k.fill(); }; arm(13.5, 5.5, '#d8431f'); arm(11.5, 4, '#f4693a'); for (let i = 0; i < 5; i++) for (const l of [3, 7, 10.5]) { const a = -Math.PI / 2 + 0.12 + (i * Math.PI * 2) / 5; oval(k, Math.cos(a) * l, Math.sin(a) * l, 1, 1, '#ffc27a'); } }, '#7a1f10'), 229, 257);
  c.drawImage(bake(32, 22, (k) => { k.translate(16, 12); k.rotate(-0.32); for (const [x, w, q] of [[-11, 2.4, '#d9a877'], [-7, 3.6, '#f3d9b4'], [-2, 5.2, '#e2b888'], [4, 6.6, '#f8e6c8']] as const) oval(k, x, 0, w * 0.75, w, q); oval(k, 7, 1, 4, 5, '#b8764c'); oval(k, 7.5, 1.4, 2.2, 3.2, '#7c4226'); }, '#6b3c20'), 346, 266);
  for (const [x, y, s] of [[14, 265, 4], [69, 284, 3], [156, 274, 2.6], [304, 282, 4], [383, 255, 4], [117, 268, 1.6], [330, 262, 1.6], [201, 291, 2.4], [287, 262, 1.6]]) c.drawImage(bake(12, 9, (k) => { oval(k, 6, 5, s, s * 0.62, '#a98e78'); oval(k, 5.4, 4.4, s * 0.6, s * 0.3, '#e2cfb9'); }, '#6e4a2c'), x - 6, y - 5);
  return cv;
}
/** The leaves that hang into the picture at the top, on the left; the right side is the mirror of it. */
const corner = () => bake(104, 74, (c) => palm(c, -22, 74, 22, -4, 17, 60, [[2.4, 0.8, 1], [0.9, 0.95, 1], [1.5, 0.75, 2], [0.05, 1.12, 2], [0.45, 1, 3], [2.0, 0.7, 2], [1.12, 0.72, 3], [-0.25, 0.8, 3]]));
const ship = () => bake(36, 40, (c) => {
  stroke(c, '#6b3a18', 1.8, (k) => { k.moveTo(18, 30); k.lineTo(18, 3); });
  for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? '#e8433f' : '#fbeedd'; c.beginPath(); const x = 9.5 + i * 3.6; c.moveTo(x, 11); c.quadraticCurveTo(x - 1.6, 17, x, 23.5); c.lineTo(x + 3.7, 23.5); c.quadraticCurveTo(x + 2.2, 17, x + 3.7, 11); c.fill(); }
  poly(c, [18.6, 2, 28, 3, 26.5, 5.5, 28, 8.5, 18.6, 8], '#20222e'); c.fillStyle = '#ffffff'; c.fillRect(22, 4, 2.2, 2.2);
  c.fillStyle = '#7b431d'; c.beginPath(); c.moveTo(4, 26); c.quadraticCurveTo(18, 31, 32, 25); c.quadraticCurveTo(31, 34, 27, 37); c.lineTo(10, 37); c.quadraticCurveTo(5, 34, 4, 26); c.fill();
  stroke(c, '#c07a3a', 1.5, (k) => { k.moveTo(5.5, 28.5); k.quadraticCurveTo(18, 33, 31, 27.500); }); for (const x of [12, 17.5, 23]) oval(c, x, 34, 1, 1, '#ffd968');
}, '#3a1f12');
/** The board with the score, on two ropes. */
const board = () => bake(156, 50, (c) => {
  for (const x of [15, 141]) for (let y = -2; y < 10; y += 3) oval(c, x + (y % 2 ? 0.8 : -0.8), y, 2.6, 2, y % 2 ? '#d9a25c' : '#b67a3c');
  c.fillStyle = '#9c5b26'; c.beginPath(); c.roundRect(2, 9, 152, 38, 5); c.fill();
  c.fillStyle = '#d08a42'; c.fillRect(5, 10, 146, 2.4); c.fillStyle = '#6e3a16'; c.fillRect(5, 43.500, 146, 2.6);
  c.fillStyle = '#4a2512'; c.beginPath(); c.roundRect(13, 14, 130, 28, 3); c.fill(); c.fillStyle = '#5c3018'; for (const y of [16, 22.5, 29, 35.5]) c.fillRect(15, y, 126, 4.600);
  for (const x of [9, 147]) for (const y of [15.5, 40]) { oval(c, x, y, 4.4, 4.2, '#a8640f'); oval(c, x - 0.4, y - 0.6, 3.2, 3, '#f5b63a'); oval(c, x - 1.2, y - 1.4, 1.1, 1, '#fff0b0'); }
  c.fillStyle = '#7a441c'; for (const x of [2, 146]) c.fillRect(x, 26, 8, 1.2);
});
/** The post in the middle, and the net that runs away from us behind it. */
const NET_AT = { x: MID - 16, y: NET_TOP - 10 };
const mesh = () => bake(44, 116, (c) => {
  c.translate(16, 10);
  const top = (x: number) => 9 + (x - 6) * 0.3, low = (x: number) => 66 - (x - 6) * 0.32;
  for (let x = 8; x <= 20; x += 3.9) stroke(c, '#eef4ff', 1.1, (k) => { k.moveTo(x, top(x)); k.lineTo(x, low(x)); });
  for (let i = 1; i < 9; i++) stroke(c, '#dfe9fb', 1.1, (k) => { k.moveTo(6, 9 + (57 * i) / 9); k.lineTo(20, top(20) + ((low(20) - top(20)) * i) / 9); });
  for (const f of [top, low]) for (const [w, colour] of [[4.6, '#6b4a2c'], [3, '#fff3d6']] as const) stroke(c, colour, w, (k) => { k.moveTo(6, f(6)); k.lineTo(20, f(20)); });
}, null);
const net = () => bake(44, 116, (c) => {
  c.translate(16, 10);
  c.fillStyle = '#8a4b1e'; c.fillRect(-6, 0, 12, 101); c.fillStyle = '#c07a3a'; c.fillRect(-4.500, 0, 6, 101); c.fillStyle = '#e0a05a'; c.fillRect(-3.500, 0, 2, 101); c.fillStyle = '#5e2f12'; for (const [x, y, h] of [[1, 24, 17], [-1, 48, 11], [2, 66, 15], [0, 40, 5]]) c.fillRect(x, y, 1, h);
  for (const y of [6, 9, 84, 87.500]) { c.fillStyle = '#a8703a'; c.beginPath(); c.roundRect(-7.500, y, 15, 3.4, 1.700); c.fill(); c.fillStyle = '#f0cd8c'; c.fillRect(-6.5, y + 0.3, 10, 1.4); }
  orb(c, 0, 0, 7, 7, ['#6b3614', '#8f4f20', '#b97436', '#dc9c58', '#ffdca4']);
}, '#33190c');

/** Seven rows of five pixels for each digit. */
const FONT = ['01110110111101111011110111101101110', '00110011100011000110001100011001111', '01110110110001100110011001100011111', '11111000110011000110000111101101110', '00011001110101110011111110001100011', '11111110001111000011000111101101110', '01110110001100011110110111101101110', '11111000110001100110001100110001100', '01110110111101101110110111101101110', '01110110111101101111000110001101110'];
function number(c: C, n: number, x: number, y: number, s: number) {
  const word = String(Math.min(99, n)).padStart(2, '0');
  [...word].forEach((ch, i) => { const f = FONT[+ch]; for (const [o, colour] of [[2, '#1f0d06'], [0, '#ffffff']] as const) { c.fillStyle = colour; for (let k = 0; k < 35; k++) if (f[k] === '1') c.fillRect(x + i * 6 * s + (k % 5) * s + o, y + Math.floor(k / 5) * s + o, s, s); } });
}
/** A flat shadow in the sand, in whole pixels. */
function shadow(c: C, x: number, y: number, w: number, a: number) { c.fillStyle = `rgba(112,56,22,${a})`; const h = Math.max(2, Math.round(w * 0.2)); for (let i = -h; i <= h; i++) { const l = Math.round(w * Math.sqrt(1 - (i / (h + 0.5)) ** 2)); c.fillRect(Math.round(x) - l, Math.round(y) + i, l * 2, 1); } }
/** A flat ring in the sand, white with a dark edge. */
function ring(c: C, x: number, y: number, w: number) { for (const [l, h, colour] of [[w + 1, 0.3, INK], [w, 0.28, '#ffffff']] as const) { c.fillStyle = colour; for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2; c.fillRect(Math.round(x + Math.cos(a) * l) - 1, Math.round(y + Math.sin(a) * l * h) - (colour === INK ? 1 : 0), 2, colour === INK ? 3 : 1); } } }

interface Set { back: HTMLCanvasElement; corner: HTMLCanvasElement; ship: HTMLCanvasElement; board: HTMLCanvasElement; net: HTMLCanvasElement; mesh: HTMLCanvasElement; clouds: { im: HTMLCanvasElement; x: number; y: number; v: number }[]; waves: { x: number; y: number; w: number; p: number; f: number; j: number[] }[] }
let kept: Set | null = null;
function things(): Set {
  if (kept) return kept;
  const r = seeded(21), waves: Set['waves'] = [];
  for (let i = 0; i < 62; i++) { const t = r() ** 0.8, w = 5 + t * 34 * (0.5 + r()); waves.push({ x: r() * W, y: HORIZON + 3 + t * (SHORE - HORIZON - 12), w, p: r() * 7, f: 0.5 + r() * 0.6, j: Array.from({ length: Math.ceil(w / 3) + 1 }, () => Math.round((r() - 0.5) * (1 + t * 3))) }); }
  return kept = {
    back: scenery(), corner: corner(), ship: ship(), board: board(), net: net(), mesh: mesh(), waves,
    clouds: [[100, 36, 14, 50, 1], [112, 46, 290, 58, 2], [48, 16, -6, 94, 3], [38, 13, 268, 106, 4], [40, 11, 128, 153, 5], [36, 11, 366, 146, 6]].map(([w, h, x, y, s]) => ({ im: cloud(w, h, s * 17), x, y, v: w / 60 })),
  };
}

/** The names stand in the sand under the feet, in the device's own letters. `k` is the pixels for one point of the court. */
export function nameTags(out: C, g: Game, k: number, names?: (string | undefined)[]) {
  names?.forEach((n, i) => {
    if (!n) return;
    const t = [...n].length > 16 ? `${[...n].slice(0, 15).join('')}…` : n;
    out.font = `700 ${11 * k}px system-ui, sans-serif`; out.textAlign = 'center'; out.textBaseline = 'middle'; const w = out.measureText(t).width + 12 * k, x = Math.max(w / 2 + 2 * k, Math.min(out.canvas.width - w / 2 - 2 * k, g.players[i].x * k)), y = (GROUND + 15) * k;
    out.fillStyle = 'rgba(21,32,58,.78)'; out.beginPath(); out.roundRect(x - w / 2, y - 8 * k, w, 16 * k, 5 * k); out.fill(); out.fillStyle = '#ffffff'; out.fillText(t, x, y + 0.5 * k);
  });
}

interface Grain { x: number; y: number; vx: number; vy: number; t: number; c: string }
export interface View { fit(): void; draw(g: Game, dt: number, now: number, names?: (string | undefined)[]): void; happened(g: Game, h: Happened): void; reset(): void }

export function volleyView(cv: HTMLCanvasElement): View {
  const out = cv.getContext('2d')!, [small, c] = sheet(W, H), s = things();
  let grains: Grain[] = [], burst: { x: number; y: number; t: number } | null = null;
  const landed = [9, 9], walked = [0, 0];
  const fit = () => {
    // Whole steps of enlargement, so that all pixels are the same size; the browser brings it to the exact size.
    const dpr = Math.min(3, window.devicePixelRatio || 1), k = Math.max(1, Math.min(6, Math.ceil((cv.clientWidth * dpr) / W - 0.15)));
    if (cv.width !== W * k) { cv.width = W * k; cv.height = H * k; }
  };
  fit();
  const dust = (x: number, y: number, n: number, up: number) => { for (let i = 0; i < n; i++) grains.push({ x: x + (Math.random() - 0.5) * 22, y: y - 1, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * up - 20, t: 0.35 + Math.random() * 0.35, c: ['#ffe39a', '#f2b850', '#c98234'][i % 3] }); if (grains.length > 160) grains = grains.slice(-160); };

  function scene(g: Game, now: number) {
    const t = now / 1000, X = (v: number) => Math.round(v);
    c.drawImage(s.back, 0, 0);
    for (const k of s.clouds) { const span = W + k.im.width; c.drawImage(k.im, X(((((k.x + k.im.width + t * k.v) % span) + span) % span) - k.im.width), k.y); }
    // The island stands before the clouds, so its part of the picture is laid over them again.
    c.drawImage(s.back, 216, HORIZON - 40, 104, 44, 216, HORIZON - 40, 104, 44); c.drawImage(s.back, 0, 150, 46, 20, 0, 150, 46, 20);
    const sx = 326 + Math.sin(t / 19) * 22, sy = HORIZON - 34 + Math.round(Math.sin(t * 1.1));
    c.save(); c.beginPath(); c.rect(0, 0, W, HORIZON + 3); c.clip(); c.drawImage(s.ship, X(sx), sy); c.restore(); c.fillStyle = '#dff3ff'; for (let i = 0; i < 9; i++) c.fillRect(X(sx + 3 + i * 3.4), HORIZON + 2 + ((i + X(t * 2)) & 1), 3, 1);
    // The waves: broken white lines that come and go, wider and lower the nearer they are.
    for (const w of s.waves) {
      const life = Math.sin(t * w.f + w.p), near = (w.y - HORIZON) / (SHORE - HORIZON); if (life < -0.35 || (w.y > 200 && w.x < 48)) continue;
      const n = Math.round((w.j.length - 1) * Math.min(1, life + 0.6)), x0 = w.x + Math.sin(t * 0.4 + w.p) * 7 * near - n * 1.5, y0 = X(w.y + life * near * 1.6);
      for (let i = 0; i < n; i++) { const edge = i < 2 || i > n - 3; c.fillStyle = edge || near < 0.25 ? '#8fdcf0' : '#f4fdff'; c.fillRect(X(x0 + i * 3), y0 + w.j[i], 3, 1); if (near > 0.5 && !edge) { c.fillStyle = '#a5ece9'; c.fillRect(X(x0 + i * 3), y0 + w.j[i] + 1, 3, 1); } }
    }
    // The foam at the edge of the sand runs up and back.
    const run = Math.sin(t * 0.8) * 2.4;
    for (let x = 0; x < W; x += 2) {
      const e = SHORE - 2 + run + Math.sin(x * 0.045 + t * 0.5) * 2 + Math.sin(x * 0.13 - t * 0.3) * 1.2 + ((x * 7919) % 5 === 0 ? 1 : 0), y = X(e);
      c.fillStyle = '#7fdfd8'; c.fillRect(x, SHORE - 8, 2, Math.max(0, y - SHORE + 6)); c.fillStyle = '#ffffff'; c.fillRect(x, y - 3, 2, 3); if ((x * 31) % 7 < 3) c.fillRect(x, y - 6, 2, 1); if ((x * 17) % 11 < 4) c.fillRect(x, y - 8, 2, 1); c.fillStyle = '#b57c40'; c.fillRect(x, y, 2, 1);
    }
    c.drawImage(s.corner, 0, 0); c.save(); c.translate(W, 0); c.scale(-1, 1); c.drawImage(s.corner, 0, 0); c.restore();
    c.drawImage(s.board, 122, -2); number(c, g.score[0], 145, 18, 3); number(c, g.score[1], 222, 18, 3); c.fillStyle = '#1f0d06'; c.fillRect(193, 28, 18, 5); c.fillStyle = '#ffffff'; c.fillRect(191, 26, 18, 5);
    // How many touches this side has had: three small lights under its number.
    if (g.phase === 'play' && g.stage === 'rally') for (let i = 0; i < TOUCHES; i++) { const x = (g.touch.side ? 230 : 153) + i * 7; c.fillStyle = INK; c.fillRect(x - 1, 46, 6, 6); c.fillStyle = i < g.touch.n ? (g.touch.n >= TOUCHES ? '#ff5a4a' : '#ffd23c') : '#7b88a8'; c.fillRect(x, 47, 4, 4); }
  }
  function draw(g: Game, dt: number, now: number, names?: (string | undefined)[]) {
    scene(g, now);
    const b = g.ball, up = (y: number) => Math.max(0, Math.min(1, (GROUND - y) / 190));
    shadow(c, MID + 1, NET_TOP + 101, 15, 0.42);
    for (const p of g.players) shadow(c, p.x, GROUND + 1, 24 - up(p.y) * 22, 0.42);
    shadow(c, Math.max(16, Math.min(W - 16, b.x)), GROUND + 3, 16 - up(b.y) * 9, 0.4);
    // Where the ball comes down: a ring in the sand to stand in.
    const at = ringAt(g); if (at !== undefined) ring(c, at, GROUND + 3, 19 + (Math.floor(now / 200) % 2));
    c.drawImage(s.mesh, NET_AT.x, NET_AT.y); c.drawImage(s.net, NET_AT.x, NET_AT.y);
    g.players.forEach((p, i) => {
      const who = i as Side; landed[i] += dt; if (Math.abs(p.vx) > 25 && !p.air) walked[i] += Math.abs(p.vx) * dt; else walked[i] = 0;
      const won = (g.phase === 'over' && g.winner === who) || (g.phase === 'play' && g.stage === 'rest' && g.server === who), lost = !won && (g.phase === 'over' || (g.phase === 'play' && g.stage === 'rest'));
      const pose: Pose = p.dive ? (p.air ? 'dive' : 'lie') : p.air && !(won && g.phase === 'over') ? (p.vy < 0 ? 'up' : 'down') : landed[i] < 0.1 ? 'land' : Math.abs(p.vx) > 25 ? 'run' : won ? 'glad' : lost ? 'sad' : 'stand';
      const step = pose === 'run' ? Math.floor(walked[i] / 11) % 4 : pose === 'stand' ? Math.floor(now / 420 + i) % 2 : pose === 'up' || pose === 'down' ? Math.floor(now / 90) % 2 : 0;
      const dx = b.x - p.x, dy = b.y - (p.y - BODY_UP), far = Math.hypot(dx, dy) || 1;
      const look: Look = { dir: p.dive, pose, step, lx: Math.round((dx / far) * 1.2), ly: Math.round((dy / far) * 1.2), blink: (now + i * 1300) % 3700 < 110 };
      look.lx = Math.max(-1, Math.min(1, look.lx)); look.ly = Math.max(-1, Math.min(1, look.ly));
      c.drawImage(picture(who, look), Math.round(p.x) - FX, Math.round(p.y) - FY);
    });
    if (g.phase !== 'ready' || Math.floor(now / 500) % 6) c.drawImage(ballAt(b.a), Math.round(b.x) - BALL_R - 2, Math.round(b.y + (g.stage === 'serve' ? Math.sin(now / 260) * 1.6 : 0)) - BALL_R - 2);
    // Above the picture: an arrow says where the ball is.
    if (b.y < -BALL_R) { const x = Math.round(b.x); for (const [o, colour] of [[1, INK], [0, '#ffffff']] as const) { c.fillStyle = colour; for (let i = 0; i < 6 + o; i++) c.fillRect(x - i - o, 3 - o + i, i * 2 + 1 + o * 2, 1 + o); } }
    if (burst) { burst.t += dt; const k = burst.t / 0.16; if (k >= 1) burst = null; else { c.fillStyle = '#ffffff'; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, l = 8 + k * 11; c.fillRect(Math.round(burst.x + Math.cos(a) * l) - 1, Math.round(burst.y + Math.sin(a) * l) - 1, 2, 2); } } }
    grains = grains.filter((q) => (q.t -= dt) > 0); for (const q of grains) { q.vy += 420 * dt; q.x += q.vx * dt; q.y = Math.min(GROUND + 6, q.y + q.vy * dt); c.fillStyle = q.c; c.fillRect(Math.round(q.x), Math.round(q.y), 2, 2); }

    const k = cv.width / W; out.imageSmoothingEnabled = false; out.drawImage(small, 0, 0, cv.width, cv.height);
    nameTags(out, g, k, names);
  }
  const happened = (g: Game, h: Happened) => {
    if (h.hit) burst = { x: (h.hit.x + g.players[h.hit.by].x) / 2, y: (h.hit.y + g.players[h.hit.by].y - BODY_UP) / 2, t: 0 };
    for (const i of h.jump ?? []) dust(g.players[i].x, GROUND, 7, 90);
    for (const i of h.land ?? []) { landed[i] = 0; dust(g.players[i].x, GROUND, g.players[i].dive ? 16 : 5, g.players[i].dive ? 130 : 60); }
    for (const i of h.dive ?? []) dust(g.players[i].x, GROUND, 10, 110);
    if (h.sand) dust(g.ball.x, GROUND, 16, 150);
  };
  return { fit, draw, happened, reset: () => { grains = []; burst = null; } };
}
