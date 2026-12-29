// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The second character of Coconuts, for players of 18 and over: a woman on the beach who catches bottles. The rules,
 * the places and the times are those of the monkey (coconutsView.ts); only the figure, the basket and what rolls
 * are painted differently. The parts lie in one sheet (assets/coconuts/beer.webp), fetched only when she is chosen.
 *
 * She is put together from a body, a head and two arms of two bones each: a hand is given its place, and the elbow
 * follows. Pixels are those of the painted picture; her own frame begins at HER, BOTTOM is the edge of the picture.
 */
import beerUrl from '../assets/coconuts/beer.webp';
import { blink } from './cast';
import { picture, shade, tinted, type C, type P, type Rect } from './coconutsArt';

const PART = {
  long: [418, 1043, 314, 67, 0, 11.5, 209, 44.5],
  body: [324, 0, 410, 563, 103, 84.5, 273, 375.5],
  head: [510, 872, 164, 144, 198.5, 12, 109.5, 96],
  upper: [676, 872, 86, 142, 233.5, 118.5, 57.5, 95],
  fore: [0, 1043, 197, 124, 134, 185.5, 131.5, 82.5],
  cry: [0, 0, 322, 608, 21, 9, 214.5, 405.5],
  basket: [0, 872, 253, 169, 5.5, 85.5, 168.5, 112.5],
  front: [255, 872, 253, 146, 5.5, 101, 168.5, 97],
  bottle: [581, 610, 76, 195, 4, 6.5, 51, 130],
  broke: [199, 1043, 138, 104, 8, 10.5, 92, 69.5],
  neck: [0, 1169, 87, 61, 194.5, 23, 58, 40.5],
  bit1: [143, 1169, 44, 32, 107.5, 17, 29, 21],
  bit2: [89, 1169, 52, 43, 143, 25.5, 35, 28.5],
  torso: [234, 610, 163, 236, 183, 85.5, 108.5, 157],
  tail: [0, 610, 148, 260, 270.5, 10, 98.5, 173.5],
  leg: [150, 610, 82, 245, 12, 59.5, 55, 163.5],
  foot: [339, 1043, 77, 73, 324.5, 411.5, 51.5, 48.5],
  skirt: [399, 610, 180, 222, 30, 9, 120, 148],
} satisfies Record<string, Rect>;
type Part = keyof typeof PART;
const HER: P = [240, 750], KNEEL: P = [330, 780], BOTTOM = 1222, TAU = Math.PI * 2, RAD = Math.PI / 180;
/** In her frame: the shoulders, the point between the feet, the middle of the basket's rim; in the picture of an arm: shoulder, elbow, hand. */
const NEAR: P = [273, 138], FAR: P = [193, 137], FEET: P = [240, 452], RIM: P = [91, 235], ELBOW: P = [250, 199], HAND: P = [158, 245];
/** The middle of the rim in the basket's own frame, and half the length of a bottle. */
const MID: P = [88, 108], HALF = 65;

let art: HTMLImageElement | null = null, loading: Promise<void> | null = null;
/** Resolves when her parts are here. */
export function beerReady(): Promise<void> {
  loading ??= (async () => { const p = picture(beerUrl); await p.ready; art = p.img; })();
  return loading;
}
export const beerHere = () => !!art;
/** Her face for a button, 96 pixels wide. */
export function face(c: C) { c.save(); c.scale(0.68, 0.68); c.translate(-186, 0); head(c, art!, 'smile', false, 0); c.restore(); }

export interface Tones { cast: CanvasImageSource; dark: CanvasImageSource }
/** Her colours at one time of day; the arm behind the body is a little darker. */
export function beerTones(tone?: string): Tones {
  const part = (i: number) => parseInt((tone ?? '#ffffff').slice(1 + i * 2, 3 + i * 2), 16);
  return { cast: tinted(art!, tone), dark: tinted(art!, `rgb(${[0.8, 0.74, 0.74].map((k, i) => Math.round(part(i) * k)).join()})`) };
}
const put = (c: C, src: CanvasImageSource, n: Part) => { const [x, y, w, h, X, Y, sw, sh] = PART[n]; c.drawImage(src, x, y, w, h, X, Y, sw, sh); };

/** A part drawn in thin rows, each moved aside and stretched by what `at` says for its height: hair and cloth that swing. */
function rows(c: C, img: CanvasImageSource, n: Part, at: (y: number) => [dx: number, wide: number], mid = 0) {
  const [sx, sy, sw, sh, X, Y, w, h] = PART[n], q = sh / h, step = 3;
  for (let y = 0; y < h; y += step) { const [dx, k] = at(Y + y), d = Math.min(step + 0.7, h - y); c.drawImage(img, sx, sy + y * q, sw, d * q, mid + (X - mid) * k + dx, Y + y, w * k, d); }
}

/** A bottle around its middle, `s` units for a pixel; `turn` 0 stands upright. `flip` keeps its label readable in a mirrored scene. */
export function bottle(c: C, img: CanvasImageSource, x: number, y: number, s: number, turn: number, glow = false, flip = false) {
  const [sx, sy, sw, sh, , , w, h] = PART.bottle;
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(flip ? -s : s, s);
  if (glow) { c.save(); c.scale(0.52, 1); const g = c.createRadialGradient(0, 0, 30, 0, 0, 92); g.addColorStop(0, 'rgba(255,238,190,.8)'); g.addColorStop(1, 'rgba(255,238,190,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 92, 0, TAU); c.fill(); c.restore(); }
  c.drawImage(glow ? art! : img, sx, sy, sw, sh, -w / 2, -h / 2, w, h); c.restore();
}

/** An arm with its shoulder at `from` and its hand at `to`; `bend` says to which side the elbow goes. */
function arm(c: C, img: CanvasImageSource, from: P, to: P, bend: 1 | -1, k = 1) {
  const A = Math.hypot(ELBOW[0] - NEAR[0], ELBOW[1] - NEAR[1]) * k, B = Math.hypot(HAND[0] - ELBOW[0], HAND[1] - ELBOW[1]) * k;
  const dir = Math.atan2(to[1] - from[1], to[0] - from[0]), d = Math.max(B - A + 2, Math.min(A + B - 0.5, Math.hypot(to[0] - from[0], to[1] - from[1])));
  const a = dir + bend * Math.acos((A * A + d * d - B * B) / (2 * A * d)), e: P = [from[0] + Math.cos(a) * A, from[1] + Math.sin(a) * A], h: P = [from[0] + Math.cos(dir) * d, from[1] + Math.sin(dir) * d];
  // The painted arm bends to one side; for the other one both bones are mirrored along their length.
  const bone = (n: Part, at: P, joint: P, next: P, turn: number) => {
    c.save(); c.translate(...at); c.rotate(turn); c.scale(k, bend < 0 ? k : -k); c.rotate(-Math.atan2(next[1] - joint[1], next[0] - joint[0])); c.translate(-joint[0], -joint[1]); put(c, img, n); c.restore();
  };
  bone('upper', from, NEAR, ELBOW, a);
  bone('fore', e, ELBOW, HAND, Math.atan2(h[1] - e[1], h[0] - e[0]));
}

type Mood = 'smile' | 'open' | 'oh';
/** The head: the painted eyes, with lids over them for a blink; brows and mouth are drawn. */
function head(c: C, img: CanvasImageSource, mood: Mood, shut: boolean, turn: number, dy = 0, swing = 0) {
  c.save(); c.translate(240, 104 + dy); c.rotate(turn); c.translate(-240, -104);
  // The ponytail hangs behind the head; `swing` is how far its end has gone to the side.
  if (swing) rows(c, img, 'tail', (y) => [swing * Math.max(0, (y - 40) / 140) ** 1.5, 1]); else put(c, img, 'tail');
  put(c, img, 'head');
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (shut) for (const [x, y, rx, ry, a] of [[239.5, 61, 13.5, 10.5, 0.12], [214.5, 55, 8, 9.5, 0.1]]) {
    c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = '#dc8850'; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fill();
    c.strokeStyle = '#2c150c'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-rx * 0.85, 2); c.quadraticCurveTo(0, mood === 'open' ? -8 : 9, rx * 0.95, 2); c.stroke(); c.restore();
  }
  const up = mood === 'smile' ? 0 : -2.5;
  c.strokeStyle = '#3a2014'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(231, 44 + up); c.quadraticCurveTo(242, 36 + up, 254, 47 + up); c.stroke(); c.lineWidth = 2.8; c.beginPath(); c.moveTo(208.5, 42 + up); c.quadraticCurveTo(214, 36 + up, 222, 40 + up); c.stroke();
  c.strokeStyle = '#9c3a2c'; c.fillStyle = '#6a1a1a'; c.lineWidth = 2.6;
  if (mood === 'smile') { c.beginPath(); c.moveTo(205, 81); c.quadraticCurveTo(211, 91, 226, 84); c.stroke(); }
  else if (mood === 'oh') { c.beginPath(); c.ellipse(212, 85, 4.6, 5.6, 0.1, 0, TAU); c.fill(); c.stroke(); }
  else {
    c.beginPath(); c.moveTo(203.5, 78); c.quadraticCurveTo(214, 83, 228, 80); c.quadraticCurveTo(224, 96, 212, 95); c.quadraticCurveTo(204, 92, 203.5, 78); c.closePath(); c.fill();
    c.save(); c.clip(); c.fillStyle = '#e0676c'; c.beginPath(); c.ellipse(213, 96, 8, 5, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(202, 76); c.quadraticCurveTo(214, 83, 229, 78); c.lineTo(226, 84.5); c.quadraticCurveTo(214, 88, 204, 83); c.fill(); c.restore(); c.stroke();
  }
  c.restore();
}
/** The body, leaning and stretching over the feet; gives where a point of it has come to. */
function body(c: C, img: CanvasImageSource, lean: number, tall: number) {
  c.save(); c.translate(...FEET); c.transform(1, 0, lean, tall, 0, 0); c.translate(-FEET[0], -FEET[1]); put(c, img, 'body'); c.restore();
}
const moved = ([x, y]: P, lean: number, tall: number): P => [x + lean * (y - FEET[1]), FEET[1] + (y - FEET[1]) * tall];

/** What lies in the basket: up to four bottles that stick out. The basket's rim is around 0,0. */
function basket(c: C, img: CanvasImageSource, caught: number, flip: boolean) {
  c.save(); c.translate(-MID[0], -MID[1]); put(c, img, 'basket'); c.restore();
  const full = caught ? 1 + Math.floor(((caught - 1) % 10) / 3) : 0;
  for (const [x, y, a] of [[-22, -34, -0.14], [24, -33, 0.16], [-46, -20, -0.3], [2, -24, 0.02]].slice(4 - full)) bottle(c, img, x, y, 0.92, a, false, flip);
  c.save(); c.translate(-MID[0], -MID[1]); put(c, img, 'front'); c.restore();
}

export interface Scene {
  /** Units for a pixel, the field's height, the ground, seconds. */
  s: number; H: number; ground: number; t: number; tones: Tones; shadow: string; caught: number;
}
/** She stands and catches: `x` between the feet, `face` 1 to the left, `lift` 0 for a lower chute to 1 for an upper one. */
export function stand(c: C, o: Scene, m: { x: number; face: number; lift: number; rise: number; give: number; hop: number; glad: boolean; near: boolean }) {
  const { s } = o, breath = Math.sin(o.t * 3), lean = -m.lift * 0.1, tall = 1 + m.lift * 0.045 + breath * 0.003, up = (p: P) => moved(p, lean, tall);
  shade(c, m.x, o.ground + 24 * s, 150 * s, 15 * s, o.shadow, 0.5);
  c.save(); c.translate(m.x, o.H - (BOTTOM - HER[1]) * s - m.hop * s); c.scale(m.face * s, s); c.translate(-FEET[0], 0);
  const B: P = [RIM[0], RIM[1] - m.rise + m.give * 7 + breath * 0.5];
  arm(c, o.tones.dark, up(FAR), [B[0] + 26, B[1] - 20], -1, 0.94);
  body(c, o.tones.cast, lean, tall);
  const [nx, ny] = up([240, 104]);
  c.save(); c.translate(nx - 240, ny - 104); head(c, o.tones.cast, m.glad || m.give > 0 ? 'open' : m.near ? 'oh' : 'smile', m.glad || blink(o.t, 2), m.lift * 0.07 - (1 - m.lift) * 0.07 + (m.glad ? Math.sin(o.t * 9) * 0.05 : 0), breath * 0.6); c.restore();
  c.save(); c.translate(...B); basket(c, o.tones.cast, o.caught, m.face < 0); c.restore();
  arm(c, o.tones.cast, up(NEAR), [B[0] + 67, B[1] + 10], -1);
  c.restore();
}

/** After a miss: she kneels beside her basket and cries, `d` -1 when the bottle broke on the left. `a`: seconds since. */
export function cry(c: C, o: Scene, W: number, d: number, a: number) {
  const { s } = o, x = W / 2, y = o.H - (BOTTOM - KNEEL[1]) * s, in_ = Math.min(1, a / 0.14), sob = Math.sin(o.t * 17) * 1.6 * (0.5 + 0.5 * Math.sin(o.t * 2.3));
  shade(c, x, o.H - 36 * s, 150 * s, 17 * s, o.shadow, 0.55); shade(c, x - d * 196 * s, o.H - 30 * s, 100 * s, 14 * s, o.shadow, 0.5);
  c.save(); c.translate(x - d * 196 * s, o.H - (BOTTOM - 1113) * s); c.scale(-d * s, s); basket(c, o.tones.cast, o.caught, d > 0); c.restore();
  c.save(); c.translate(x, y + 410 * s); c.scale(-d * s, s * (1.12 - 0.12 * in_)); c.translate(-122, -410 + sob); put(c, o.tones.cast, 'cry');
  // Tears in two arcs, and what drops from them.
  c.lineCap = 'round';
  for (const [q, ex, ey] of [[-1, 40, 138], [1, 128, 136]]) for (let i = 0; i < 7; i++) {
    const f = (o.t * 1.5 + i / 7 + (q > 0 ? 0.07 : 0)) % 1, tx = ex + q * (8 + 46 * f), ty = ey - 26 * f + 210 * f * f, r = 5.2 * (1 - f * 0.35);
    c.globalAlpha = Math.min(1, (1 - f) * 3) * 0.92; c.fillStyle = '#6fd0f7'; c.beginPath(); c.moveTo(tx, ty - r * 2); c.quadraticCurveTo(tx + r * 1.3, ty, tx, ty + r); c.quadraticCurveTo(tx - r * 1.3, ty, tx, ty - r * 2); c.fill();
    c.fillStyle = '#e9faff'; c.beginPath(); c.arc(tx - r * 0.2, ty - r * 0.1, r * 0.3, 0, TAU); c.fill();
  }
  c.restore();
}

/** What is left of a bottle on the sand, `open` 0 to 1, around its middle; `d` 1 with the neck to the right. */
export function broken(c: C, img: CanvasImageSource, x: number, y: number, s: number, d: number, open: number, shadow: string) {
  const jump = Math.sin(open * Math.PI) * 22;
  shade(c, x - d * 40 * s, y + 24 * s, 74 * s, 12 * s, shadow, 0.5);
  c.fillStyle = 'rgba(236,170,44,.75)'; c.beginPath(); c.ellipse(x + d * 14 * s, y + 24 * s, 92 * s * open, 13 * s * open, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,248,228,.92)'; for (const [fx, fy, r] of [[-86, 27, 15], [-58, 31, 18], [-26, 33, 16], [10, 33, 13], [44, 31, 12], [76, 27, 9], [34, 17, 9], [98, 22, 7]]) { c.beginPath(); c.ellipse(x + d * fx * s * open, y + fy * s, r * 1.5 * s * open, r * 0.5 * s * open, 0, 0, TAU); c.fill(); }
  for (const [n, px, py, turn] of [['broke', -46, 0, -0.5], ['bit1', 34, 6, 1.4], ['bit2', 58, 20, -1.2], ['neck', 102, 8, 0.9]] as const) {
    const [sx, sy, sw, sh, , , w, h] = PART[n]; c.save(); c.translate(x + d * px * s * open, y + (py - jump * (n === 'broke' ? 0.5 : 1)) * s); c.scale(d * s, s); c.rotate(turn * (1 - open)); c.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h); c.restore();
  }
}

const ease = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const mix = (a: number, z: number, k: number) => a + (z - a) * k;
/** A limb of the dance: its picture, the way it lies there, its middle line, where it begins, the joint, the end and the last pixel. */
interface Limb { part: Part; down: boolean; mid: number; from: number; joint: number; end: number; last: number }
const ARM: Limb = { part: 'long', down: false, mid: 30, from: 14, joint: 94, end: 172, last: 209 }, LEG: Limb = { part: 'leg', down: true, mid: 40, from: 0, joint: 104, end: 222, last: 222 };
/**
 * Draws a limb from `a` to `z` in thin slices along a soft curve, so that no joint shows a seam. The joint is pushed out by
 * `bend` pixels, to the right of the way from a to z when positive; past the end it goes on, turned by `tip`.
 */
function limb(c: C, img: CanvasImageSource, l: Limb, a: P, z: P, bend: number, flip: boolean, wide: number, tip = 0) {
  const [sx, sy, sw, sh, X, Y, w, h] = PART[l.part], A = l.joint - l.from, B = l.end - l.joint, len = Math.hypot(z[0] - a[0], z[1] - a[1]), dir = Math.atan2(z[1] - a[1], z[0] - a[0]);
  const a1 = Math.atan2(bend, len * A / (A + B)), a2 = -Math.atan2(bend, len * B / (A + B)), soft = A * 0.55, turn = (u: number) => mix(a1, a2, ease((u - l.joint + soft) / (2 * soft))) + tip * ease((u - l.end + 22) / 30);
  // The curve is walked once to see where it ends, then laid on the way from a to z.
  const step = 3, first = l.down ? Y : X, path: [number, number, number, number][] = []; let x = 0, y = 0, ex = 0, ey = 0;
  for (let u = Math.min(l.from, first); u < l.last; u += step) { const t = turn(u); if (u < l.from) { x = (u - l.from) * Math.cos(t); y = (u - l.from) * Math.sin(t); } path.push([u, x, y, t]); x += Math.cos(t) * step; y += Math.sin(t) * step; if (u < l.end) { ex = x; ey = y; } }
  const k = len / Math.hypot(ex, ey), q = l.down ? sh / h : sw / w, side = flip ? -1 : 1;
  c.save(); c.translate(...a); c.rotate(dir - Math.atan2(ey, ex));
  for (const [u, px, py, t] of path) {
    if (u < first) continue;
    const at = (u - first) * q, d = Math.min(step + 1.2, l.last - u); if (d <= 0) continue;
    c.save(); c.translate(px * k, py * k); c.rotate(t);
    if (l.down) { c.rotate(-Math.PI / 2); c.scale(side * wide, k); c.drawImage(img, sx, sy + at, sw, d * q, X - l.mid, 0, w, d); }
    else { c.scale(k, side * wide); c.drawImage(img, sx + at, sy, d * q, sh, 0, Y - l.mid, d, h); }
    c.restore();
  }
  c.restore();
}

/** Where a foot is in the four beats of a step to the right and one to the left: its place, how high, how far the heel is up. The left foot does the same two beats later, mirrored. */
function foot(b: number): { x: number; up: number; heel: number } {
  const q = ((b % 4) + 4) % 4, out = ease((q - 0.65) / 0.6), join = ease((q - 3.35) / 0.6), going = q < 2 ? Math.sin(out * Math.PI) : Math.sin(join * Math.PI);
  return { x: q < 0.65 || q > 3.35 ? mix(-14, 50, q < 2 ? out : 1 - join) : mix(-14, 50, out), up: going * 9, heel: q > 2 ? ease((q - 3.6) / 0.4) : 1 - ease((q - 0.5) / 0.5) };
}

/**
 * Her dance, `b` beats in, in a pareo: upright, two beats to each side. One foot steps out and the other one comes to it; the hips
 * go first, chest, head, arms and hair follow a little later each. Her arms are up, the wrists lightly crossed over
 * her head; at the end she hops with open arms. All of it is a function of the beat, so nothing jumps.
 */
export function dance(c: C, o: Scene, W: number, b: number) {
  const { s } = o, PI = Math.PI, on = (v: number) => ease((v - 0.3) / 1.5) * (1 - ease((v - 15.4) / 0.9)), sway = (late: number) => -Math.cos((b - late) * PI / 2) * on(b - late);
  const go = on(b), arms = ease(b / 1.7), end = ease((b - 15.7) / 0.8), air = Math.max(0, Math.min(1, (b - 16) / 1.1)), up = Math.sin(air * PI) * 46;
  const crouch = Math.sin(ease((b - 15.4) / 0.7) * PI) * 13 + Math.sin(ease((b - 17) / 0.9) * PI) * 11, idle = end * Math.sin((b - 17) * PI) * ease(b - 17.5);
  const dip = 4 + go * 3.2 * (1 + Math.cos(b * TAU)) + crouch + idle * 1.5;
  // Hips, waist, neck: the shoulders lean against the hips.
  const hips = sway(0), chest = sway(0.18), top = sway(0.3), tilt = -hips * 0.075, waist: P = [240 + hips * 35, 200 + dip], neck: P = [240 + chest * 25, 82 + dip * 1.12 + Math.abs(hips) * 1.5], lean = chest * 0.06;
  const hip = (d: number): P => [240 + hips * 39 + d * 18, 240 + dip + d * 18 * tilt];
  const spine = (y: number): [P, number] => {
    const t = (232 - y) / 120, k = Math.max(0, Math.min(1, t)), curve = Math.sin(k * PI) * (hips - top) * 3;
    return [[mix(waist[0], neck[0], t) + curve, mix(waist[1], neck[1], t)], mix(tilt, lean, ease(k))];
  };
  const onBody = (x: number, y: number): P => { const [p, a] = spine(y), dx = x - (253 - (232 - y) * 17 / 120); return [p[0] + Math.cos(a) * dx, p[1] + Math.sin(a) * dx]; };
  const x = W / 2, S = s * 0.95;
  shade(c, x + hips * 26 * s, o.H - (BOTTOM - 1200) * s, (92 - up * 0.6) * s, 13 * s, o.shadow, 0.5);
  c.save(); c.translate(x, o.H - (BOTTOM - HER[1] - 457) * s - up * s); c.scale(S, S); c.translate(-240, -457);

  let spread = 0;
  // Legs and feet; `d` 1 is the foot on the right of the picture.
  for (const d of [-1, 1]) {
    const f = foot(d > 0 ? b : b - 2), fx = 240 + d * mix(mix(20, f.x, go), 36, end), heel = Math.max(f.heel * go, up / 46), h = 30 + heel * 11, sole = 457 - f.up * go + (up > 0 ? Math.sin(air * PI) * 4 : 0), ankle: P = [fx + d * 1, sole - h];
    spread = Math.max(spread, (d * (ankle[0] - waist[0]) - 30) / 60);
    const a = hip(d), slack = Math.max(0, 192 - Math.hypot(ankle[0] - a[0], ankle[1] - a[1]));
    limb(c, o.tones.cast, LEG, a, ankle, -d * Math.min(13, 2 + slack * 0.45) * (heel > 0.4 && !up ? -0.6 : 1), d < 0, 0.86);
    c.save(); c.translate(fx, sole); c.scale(d * 0.86, h / 35); c.translate(-352, -457); put(c, o.tones.cast, 'foot'); c.restore();
  }
  // The arm on the left passes behind her.
  const hand = (d: number): P => {
    const wide = 11 + 7 * Math.cos(b * PI) * go, over: P = [240 + top * 25 + sway(0.45) * 20 - d * wide, -70 + dip + 4 * Math.cos((b - 0.3) * TAU) * go];
    const at = onBody(d > 0 ? 268 : 199, 134), r = mix(75, -72, arms) * RAD, low: P = [at[0] + d * Math.cos(r) * 156, at[1] + Math.sin(r) * 156], k = ease((b - 0.9) / 1.1), open: P = [240 + d * (112 + idle * 6), -34 + dip];
    return [mix(mix(low[0], over[0], k), open[0], end), mix(mix(low[1], over[1], k), open[1], end)];
  };
  const wave = (sway(0.7) - sway(0.35)) * 0.5, bent = (d: number) => d * mix(mix(8, 47 + sway(0.45) * d * 7, ease((b - 0.7) / 1.2)), 20, end);
  const far = onBody(199, 136), fz = hand(-1); limb(c, o.tones.dark, ARM, far, fz, bent(-1), false, 1, wave);
  // Chest and waist, in rows along the spine.
  { const [sx, sy, sw, sh, X, Y, w, h] = PART.torso, q = sh / h;
    for (let y = h - 3; y > -3; y -= 3) { const v = Math.max(0, y), [p, a] = spine(Y + v), d = Math.min(4.2, h - v); c.save(); c.translate(...p); c.rotate(a); c.drawImage(o.tones.cast, sx, sy + v * q, sw, d * q, X - (253 - (232 - Y - v) * 17 / 120), 0, w, d); c.restore(); } }
  // The pareo: tight at the waist, its hem comes later than the hips and opens in the hop.
  const hem = (sway(0.4) - hips) * 13 - hips * 13, flare = up / 46 * 0.16 + spread * 0.22;
  c.save(); c.translate(waist[0], waist[1] - 2); c.rotate(tilt); c.translate(-90, -14);
  rows(c, o.tones.cast, 'skirt', (y) => { const v = Math.max(0, (y - 40) / 117); return [hem * v ** 1.4 + Math.sin(b * PI - v * 3) * 1.6 * v * go, 1 + flare * v]; }, 90); c.restore();
  const near = onBody(268, 138), nz = hand(1); limb(c, o.tones.cast, ARM, near, nz, bent(1), true, 1, wave);
  const n = onBody(240, 106); c.save(); c.translate(n[0] - 240, n[1] - 104);
  head(c, o.tones.cast, 'open', (b > 5 && b < 7) || (b > 11 && b < 13) || blink(o.t, 2), sway(0.42) * 0.085 + 0.03, 0, (sway(0.95) - sway(0.35)) * 17 - sway(0.42) * 8 - up * 0.15); c.restore();
  c.restore();
}
/** Bottles that stand in a row beside her while she dances. */
export function row(c: C, o: Scene, x: number, drop: number) {
  for (const [bx, by] of [[-34, -10], [34, -10], [0, 4]]) { shade(c, x + bx * o.s, o.H + (by - 36) * o.s, 34 * o.s, 8 * o.s, o.shadow, 0.5); bottle(c, o.tones.cast, x + bx * o.s, o.H + (by - 36 - HALF * 0.95) * o.s - drop * 200 * o.s, 0.95 * o.s, 0); }
}
