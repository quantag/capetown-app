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
  body: [324, 0, 410, 563, 103, 84.5, 273, 375.5],
  head: [0, 610, 256, 260, 198.5, 10, 170.5, 173.5],
  upper: [255, 872, 86, 142, 233.5, 118.5, 57.5, 95],
  fore: [343, 872, 197, 124, 134, 185.5, 131.5, 82.5],
  cry: [0, 0, 322, 608, 21, 9, 214.5, 405.5],
  basket: [336, 610, 253, 169, 5.5, 85.5, 168.5, 112.5],
  front: [0, 872, 253, 146, 5.5, 101, 168.5, 97],
  bottle: [258, 610, 76, 195, 4, 6.5, 51, 130],
  broke: [542, 872, 138, 104, 8, 10.5, 92, 69.5],
  neck: [682, 872, 87, 61, 194.5, 23, 58, 40.5],
  bit1: [54, 1020, 44, 32, 107.5, 17, 29, 21],
  bit2: [0, 1020, 52, 43, 143, 25.5, 35, 28.5],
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
  const bone = (n: Part, at: P, joint: P, turn: number) => { c.save(); c.translate(...at); c.rotate(turn); c.scale(k, k); c.translate(-joint[0], -joint[1]); put(c, img, n); c.restore(); };
  bone('upper', from, NEAR, a - Math.atan2(ELBOW[1] - NEAR[1], ELBOW[0] - NEAR[0]));
  bone('fore', e, ELBOW, Math.atan2(h[1] - e[1], h[0] - e[0]) - Math.atan2(HAND[1] - ELBOW[1], HAND[0] - ELBOW[0]));
}

type Mood = 'smile' | 'open' | 'oh';
/** The head: the painted eyes, with lids over them for a blink; brows and mouth are drawn. */
function head(c: C, img: CanvasImageSource, mood: Mood, shut: boolean, turn: number, dy = 0) {
  c.save(); c.translate(240, 104 + dy); c.rotate(turn); c.translate(-240, -104); put(c, img, 'head');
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

/** Her dance, `b` beats in: the same bars as the monkey's, with moves of the arms, hops and turns. */
export function dance(c: C, o: Scene, W: number, b: number) {
  const { s } = o, bar = Math.min(4, Math.floor(b / 4)), q = b % 4, on = Math.PI, pump = Math.abs(Math.sin(b * on)), sway = Math.sin(b * on / 2 + on / 4), reach = (p: P, deg: number, r: number): P => [p[0] + Math.cos(deg * RAD) * r, p[1] + Math.sin(deg * RAD) * r];
  let dx = sway * 18, up = pump * 14, lean = -0.05 - sway * 0.05, face = 1, near: P, far: P, high = false, shut = Math.floor(b) % 4 === 3;
  if (bar === 0) { near = reach(NEAR, 72 - sway * 24, 148); far = reach(FAR, 108 - sway * 24, 140); }
  else if (bar === 1) { const l = 0.5 + 0.5 * Math.sin(b * on); near = reach(NEAR, 78 - 142 * l, 158); far = reach(FAR, 102 + 142 * (1 - l), 148); dx = 0; }
  else if (bar === 2) { const a = b * on * 2; near = [196 + Math.cos(a) * 24, 172 + Math.sin(a) * 18]; far = [196 - Math.cos(a) * 24, 172 - Math.sin(a) * 18]; if (q > 2) { face = Math.cos((q - 2) * on * 2); up += Math.sin((q - 2) / 2 * on) * 46; } dx = 0; }
  else if (bar === 3) { near = reach(NEAR, -66 + sway * 20, 150); far = reach(FAR, 246 + sway * 20, 142); high = true; }
  else { const e = Math.min(1, (b - 16) * 3); up = Math.sin(Math.min(1, (b - 16) / 1.2) * on) * 60; near = reach(NEAR, 40 - 92 * e, 158); far = reach(FAR, 140 + 92 * e, 148); dx = 0; high = true; shut = false; }
  if (Math.abs(face) < 0.12) face = face < 0 ? -0.12 : 0.12;
  const x = W / 2, tall = 1 - pump * 0.02, at = (p: P, h: P): P => { const [mx, my] = moved(p, lean, tall); return [h[0] + mx - p[0], h[1] + my - p[1]]; }, raised = (h: P, p: P) => high || h[1] < p[1];
  shade(c, x + dx * s, o.ground + 24 * s, (150 - up * 0.7) * s, 15 * s, o.shadow, 0.5);
  c.save(); c.translate(x + dx * s, o.H - (BOTTOM - HER[1]) * s - up * s); c.scale(face * s, s); c.translate(-FEET[0], 0);
  const farArm = () => arm(c, o.tones.dark, moved(FAR, lean, tall), at(FAR, far), raised(far, FAR) ? -1 : 1, 0.94), nearArm = () => arm(c, o.tones.cast, moved(NEAR, lean, tall), at(NEAR, near), raised(near, NEAR) ? 1 : -1);
  if (bar !== 2) farArm();
  body(c, o.tones.cast, lean, tall);
  if (bar === 2) farArm();
  const [nx, ny] = moved([240, 104], lean, tall); c.save(); c.translate(nx - 240, ny - 104); head(c, o.tones.cast, 'open', shut, sway * 0.09); c.restore();
  nearArm(); c.restore();
}
/** Bottles that stand in a row beside her while she dances. */
export function row(c: C, o: Scene, x: number, drop: number) {
  for (const [bx, by] of [[-34, -10], [34, -10], [0, 4]]) { shade(c, x + bx * o.s, o.H + (by - 36) * o.s, 34 * o.s, 8 * o.s, o.shadow, 0.5); bottle(c, o.tones.cast, x + bx * o.s, o.H + (by - 36 - HALF * 0.95) * o.s - drop * 200 * o.s, 0.95 * o.s, 0); }
}
