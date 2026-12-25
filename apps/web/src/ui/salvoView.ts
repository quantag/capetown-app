// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { H, MIN_POWER, R, W, WALK, WATER, WEAPONS, human, numbers, preview, type Game } from '../lib/games/salvo';
import { alpha, darker, lighter, mix } from './paint';

/**
 * How Artillery (code id "salvo") looks: a jungle at night, a hill of earth with moss along every edge, glossy
 * fighters. Everything is painted here by the program, there are no picture files. To stay quick on a weak phone
 * the heavy parts are painted once and kept as pictures:
 *   back   the sky, the moon, the clouds and the jungle; painted again only when the field changes its shape
 *   earth  the inside of the hill with its roots, stones and finds; once for each hill
 *   land   the earth cut to the shape of the hill, with the moss; a new crater repaints only its own surroundings
 * and the fighters' bodies, the moss tufts, smoke and glows are small ready pictures. A frame lays the pictures
 * over each other and draws what moves. All chance comes from the number of the hill, so the two people of a
 * battle over the network see the same land. Nothing here changes the game.
 */
export interface Pull { x0: number; y0: number; x1: number; y1: number }
export interface SalvoView {
  /** Fits the picture to the canvas; gives how much sky (in the game's units) shows above the land. */
  fit(): number;
  draw(g: Game, dt: number, pull: Pull | null): void;
  /** 0 full, 1 and 2 plainer: lowered by itself when the frames come too slowly. */
  level(): number;
}

/** How much larger a fighter is drawn than its circle in the rules asks for. */
const BIG = 1.22;
/** Painted pixels for one unit of the game. */
const S = 2;
const TAU = Math.PI * 2;
export const TEAM_COLOURS = ['#2f9bff', '#ff8a1f'];
const BODY = [['#2f7fe8', '#1fb5bd', '#7a48d8'], ['#f47a1c', '#f5b417', '#e23a5c']];
type Ctx = CanvasRenderingContext2D;
type Rnd = () => number;

const sheet = (w: number, h: number, k = 1): [HTMLCanvasElement, Ctx] => {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  const c = cv.getContext('2d')!; c.scale(k, k);
  return [cv, c];
};
const hash = (n: number) => { let t = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); t = Math.imul(t ^ (t >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
const disc = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, turn = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, TAU); c.fill(); };
function radial(c: Ctx, x: number, y: number, r: number, stops: [number, string][]) { const g = c.createRadialGradient(x, y, 0, x, y, r); for (const [at, col] of stops) g.addColorStop(at, col); return g; }
function upright(c: Ctx, y0: number, y1: number, stops: [number, string][]) { const g = c.createLinearGradient(0, y0, 0, y1); for (const [at, col] of stops) g.addColorStop(at, col); return g; }

// ---- small ready pictures ----
function glowSprite(colour: string): HTMLCanvasElement {
  const [cv, c] = sheet(64, 64);
  c.fillStyle = radial(c, 32, 32, 32, [[0, alpha('#ffffff', 0.95)], [0.12, alpha(colour, 0.9)], [0.4, alpha(colour, 0.28)], [1, alpha(colour, 0)]]);
  c.fillRect(0, 0, 64, 64);
  return cv;
}
function smokeSprite(): HTMLCanvasElement {
  const [cv, c] = sheet(64, 64), r = numbers(5);
  for (let i = 0; i < 16; i++) { const a = r() * TAU, d = r() * 15, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, q = 9 + r() * 8; c.fillStyle = radial(c, x, y - 2, q, [[0, 'rgba(214,204,232,.34)'], [0.6, 'rgba(128,112,164,.2)'], [1, 'rgba(90,76,130,0)']]); disc(c, x, y, q); }
  return cv;
}
/** A tuft of moss: a soft mound with short blades that point up. Three tones: deep, middle, sunlit. */
const TUFT = 20;
function tuftSprite(seed: number, tone: 0 | 1 | 2): HTMLCanvasElement {
  const [cv, c] = sheet(TUFT, TUFT, 3), r = numbers(seed), mid = TUFT / 2;
  const base = ['#20400f', '#3b6f17', '#5f9a20'][tone], tips = [['#2c5512', '#386a17'], ['#4d8a1c', '#66a526', '#3f7717'], ['#86c22f', '#a6d845', '#6fae27', '#c6ec6a']][tone];
  c.fillStyle = radial(c, mid, mid + 1.5, 7, [[0, base], [0.65, alpha(base, 0.95)], [1, alpha(base, 0)]]); disc(c, mid, mid + 1.5, 7);
  c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = mid + (r() - 0.5) * 12, y = mid + 4.6 - r() * 6.4, lean = (x - mid) * 0.16 + (r() - 0.5) * 2, len = 2 + r() * (tone === 2 ? 3.4 : 2.6);
    c.strokeStyle = tips[Math.floor(r() * tips.length)]; c.lineWidth = 0.45 + r() * 0.5;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + lean * 0.3, y - len * 0.6, x + lean, y - len); c.stroke();
  }
  return cv;
}
/** A fighter's body, lit from the upper left: the ball, its spots, the gloss and the feet. 40 by 40 units, the feet stand at y 36. */
const BODY_BOX = 40, BODY_FOOT = 36;
function bodySprite(tone: string, seed: number): HTMLCanvasElement {
  const [cv, c] = sheet(BODY_BOX, BODY_BOX, 5), r = numbers(seed), x = 20, cy = BODY_FOOT - 13, rad = 11.6, ink = darker(tone, 0.72);
  for (const d of [-1, 1]) for (const [ox, q] of [[-2.1, 1.7], [0, 2], [2.1, 1.7]]) { c.fillStyle = ink; disc(c, x + d * 5 + ox, BODY_FOOT - 1.6, q + 0.5); c.fillStyle = radial(c, x + d * 5 + ox - 0.5, BODY_FOOT - 2.4, q * 1.6, [[0, lighter(tone, 0.25)], [1, darker(tone, 0.35)]]); disc(c, x + d * 5 + ox, BODY_FOOT - 1.6, q); }
  c.fillStyle = ink; disc(c, x, cy, rad + 0.7);
  c.save(); c.beginPath(); c.arc(x, cy, rad, 0, TAU); c.clip();
  const ball = c.createRadialGradient(x - 4.4, cy - 5.2, 0.5, x - 1, cy - 1, rad * 1.28);
  ball.addColorStop(0, lighter(tone, 0.42)); ball.addColorStop(0.32, lighter(tone, 0.1)); ball.addColorStop(0.7, darker(tone, 0.14)); ball.addColorStop(1, darker(tone, 0.58));
  c.fillStyle = ball; c.fillRect(0, 0, BODY_BOX, BODY_BOX);
  for (let i = 0; i < 17; i++) { const a = r() * TAU, d = rad * (0.45 + r() * 0.5); c.fillStyle = alpha(lighter(tone, 0.5), 0.3 + r() * 0.25); oval(c, x + Math.cos(a) * d, cy + Math.sin(a) * d, 0.5 + r() * 1, 0.4 + r() * 0.8, a); }
  // Light that the moss and the moon throw back from below and from the right.
  c.strokeStyle = alpha(lighter(tone, 0.6), 0.55); c.lineWidth = 1.1; c.beginPath(); c.arc(x, cy, rad - 1.1, 0.15, 1.45); c.stroke();
  c.restore();
  c.fillStyle = 'rgba(255,255,255,.62)'; oval(c, x - 5.2, cy - 7, 3, 1.5, -0.6); c.fillStyle = 'rgba(255,255,255,.85)'; disc(c, x - 8, cy - 4, 0.75);
  return cv;
}

// ---- things that lie in the earth or grow on it ----
function stone(c: Ctx, r: Rnd, x: number, y: number, q: number) {
  const tone = ['#6d5c50', '#7b6a5e', '#5c5150', '#84705c'][Math.floor(r() * 4)], turn = (r() - 0.5) * 0.9, flat = 0.62 + r() * 0.2, n = 9, bumps = Array.from({ length: n }, () => 0.88 + r() * 0.2);
  const shape = (k: number) => { c.beginPath(); for (let i = 0; i <= n; i++) { const a = (i % n) / n * TAU, b = ((i % n) + 0.5) / n * TAU, m = bumps[i % n] * q * k, m2 = (bumps[i % n] + bumps[(i + 1) % n]) / 2 * q * k * 1.03; if (!i) c.moveTo(Math.cos(a) * m, Math.sin(a) * m * flat); else c.lineTo(Math.cos(a) * m, Math.sin(a) * m * flat); if (i < n) c.lineTo(Math.cos(b) * m2, Math.sin(b) * m2 * flat); } c.closePath(); };
  c.save(); c.translate(x, y); c.rotate(turn);
  c.save(); c.translate(0.8, 1.4); c.fillStyle = 'rgba(18,8,4,.7)'; shape(1.1); c.fill(); c.restore();
  const g = c.createRadialGradient(-q * 0.35, -q * 0.4, q * 0.1, 0, 0, q * 1.1); g.addColorStop(0, lighter(tone, 0.32)); g.addColorStop(0.55, tone); g.addColorStop(1, darker(tone, 0.6));
  c.fillStyle = g; shape(1); c.fill(); c.strokeStyle = '#1d110b'; c.lineWidth = 0.8; c.stroke();
  c.strokeStyle = 'rgba(20,10,6,.4)'; c.lineWidth = 0.5; c.beginPath(); c.moveTo(-q * 0.5, q * 0.05); c.lineTo(-q * 0.05, q * 0.2); c.lineTo(q * 0.4, -q * 0.05); c.stroke();
  c.fillStyle = 'rgba(255,240,220,.28)'; oval(c, -q * 0.3, -q * 0.32 * flat, q * 0.34, q * 0.12, -0.25);
  c.restore();
}
function crystal(c: Ctx, x: number, y: number, len: number, w: number, turn: number, tone: string) {
  c.save(); c.translate(x, y); c.rotate(turn);
  const face = (pts: number[], fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); };
  c.strokeStyle = darker(tone, 0.65); c.lineWidth = 1.1; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-w, 0); c.lineTo(-w, -len * 0.72); c.lineTo(-w * 0.15, -len); c.lineTo(w, -len * 0.66); c.lineTo(w, 0); c.closePath(); c.stroke();
  face([-w, 0, -w, -len * 0.72, -w * 0.15, -len, -w * 0.1, 0], upright(c, -len, 0, [[0, lighter(tone, 0.75)], [1, tone]]));
  face([-w * 0.1, 0, -w * 0.15, -len, w * 0.45, -len * 0.82, w * 0.45, 0], upright(c, -len, 0, [[0, lighter(tone, 0.4)], [1, darker(tone, 0.2)]]));
  face([w * 0.45, 0, w * 0.45, -len * 0.82, w, -len * 0.66, w, 0], upright(c, -len, 0, [[0, tone], [1, darker(tone, 0.5)]]));
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 0.45; c.beginPath(); c.moveTo(-w * 0.8, -len * 0.15); c.lineTo(-w * 0.8, -len * 0.68); c.lineTo(-w * 0.15, -len * 0.96); c.stroke();
  c.restore();
}
function hollow(c: Ctx, r: Rnd, x: number, y: number, rx: number, ry: number, glow: string) {
  c.save(); c.beginPath();
  for (let i = 0; i <= 22; i++) { const a = i / 22 * TAU, q = 0.93 + 0.09 * Math.sin(a * 5 + x) + (i % 22 ? r() * 0.03 : 0); c.lineTo(x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q); }
  c.closePath(); c.strokeStyle = '#1a0c07'; c.lineWidth = 3; c.stroke(); c.strokeStyle = 'rgba(150,100,62,.55)'; c.lineWidth = 0.9; c.stroke();
  c.clip(); c.fillStyle = '#150a18'; c.fillRect(x - rx - 2, y - ry - 2, rx * 2 + 4, ry * 2 + 4);
  c.fillStyle = radial(c, x, y + ry * 0.35, rx * 1.1, [[0, alpha(glow, 0.7)], [0.5, alpha(glow, 0.25)], [1, alpha(glow, 0)]]); c.fillRect(x - rx - 2, y - ry - 2, rx * 2 + 4, ry * 2 + 4);
  c.restore();
}
function mushroom(c: Ctx, x: number, y: number, q: number, lean: number) {
  c.fillStyle = radial(c, x + lean * q, y - q * 1.1, q * 2.4, [[0, 'rgba(255,168,50,.5)'], [0.5, 'rgba(255,140,30,.16)'], [1, 'rgba(255,130,20,0)']]); disc(c, x + lean * q, y - q * 1.1, q * 2.4);
  const tx = x + lean * q, ty = y - q * 1.35;
  c.lineCap = 'round'; c.strokeStyle = '#7a3f12'; c.lineWidth = q * 0.46; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x, y - q * 0.7, tx, ty); c.stroke();
  c.strokeStyle = '#ffe2a4'; c.lineWidth = q * 0.3; c.stroke();
  c.fillStyle = '#7a3608'; c.beginPath(); c.ellipse(tx, ty + 0.2, q * 1.08, q * 0.86, lean * 0.4, Math.PI - 0.1, TAU + 0.1); c.closePath(); c.fill();
  c.fillStyle = radial(c, tx - q * 0.3, ty - q * 0.45, q * 1.3, [[0, '#fff0b0'], [0.4, '#ffb640'], [1, '#d4650c']]); c.beginPath(); c.ellipse(tx, ty, q, q * 0.76, lean * 0.4, Math.PI, TAU); c.closePath(); c.fill();
  c.fillStyle = '#ffd98a'; oval(c, tx, ty, q * 0.98, q * 0.2, lean * 0.4);
  c.fillStyle = 'rgba(255,250,220,.8)'; for (const [dx, dy, s] of [[-0.42, -0.35, 0.12], [0.08, -0.55, 0.13], [0.48, -0.26, 0.09]]) disc(c, tx + dx * q, ty + dy * q, q * s);
}
function blossom(c: Ctx, x: number, y: number, q: number, tone: string, turn: number, petals = 5) {
  for (let i = 0; i < petals; i++) { const a = turn + i / petals * TAU, px = x + Math.cos(a) * q * 0.62, py = y + Math.sin(a) * q * 0.62; c.fillStyle = darker(tone, 0.5); oval(c, px, py, q * 0.62, q * 0.44, a); c.fillStyle = radial(c, x, y, q * 1.25, [[0, darker(tone, 0.25)], [0.45, tone], [1, lighter(tone, 0.5)]]); oval(c, px, py, q * 0.54, q * 0.36, a); }
  c.fillStyle = '#b8720c'; disc(c, x, y, q * 0.28); c.fillStyle = '#ffe36a'; disc(c, x - q * 0.04, y - q * 0.05, q * 0.2);
}
function leaf(c: Ctx, x: number, y: number, q: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn);
  const heart = () => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-q * 0.9, -q * 0.35, -q * 0.75, -q * 1.25, 0, -q * 1.35); c.bezierCurveTo(q * 0.75, -q * 1.25, q * 0.9, -q * 0.35, 0, 0); };
  heart(); c.strokeStyle = '#0e2a16'; c.lineWidth = 1; c.stroke(); c.fillStyle = upright(c, -q * 1.35, 0, [[0, '#7fc49a'], [0.5, '#3a8f63'], [1, '#1c5a3d']]); c.fill();
  c.strokeStyle = 'rgba(205,245,215,.6)'; c.lineWidth = 0.45; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -q * 1.2); for (const d of [-1, 1]) for (const v of [0.35, 0.65]) { c.moveTo(0, -q * v); c.lineTo(d * q * 0.42, -q * (v + 0.3)); } c.stroke();
  c.fillStyle = 'rgba(230,255,245,.85)'; disc(c, -q * 0.3, -q * 0.8, q * 0.09); disc(c, q * 0.25, -q * 0.5, q * 0.07);
  c.restore();
}
function shell(c: Ctx, x: number, y: number, q: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn);
  c.fillStyle = '#1d110a'; oval(c, 0.6, 1, q * 1.08, q * 1.02);
  c.fillStyle = radial(c, -q * 0.3, -q * 0.35, q * 1.5, [[0, '#cbb393'], [0.6, '#94795a'], [1, '#54402d']]); disc(c, 0, 0, q);
  c.strokeStyle = 'rgba(52,34,20,.9)'; c.lineWidth = q * 0.09; c.beginPath(); for (let i = 0; i <= 90; i++) { const a = i / 90 * TAU * 2.6, d = q * (0.97 - i / 90 * 0.88); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); } c.stroke();
  c.lineWidth = q * 0.05; c.beginPath(); for (let i = 0; i < 38; i++) { const a = i / 38 * TAU * 1.9, d = q * (0.95 - i / 38 * 0.62), e = d * 0.72; c.moveTo(Math.cos(a) * d, Math.sin(a) * d); c.lineTo(Math.cos(a + 0.12) * e, Math.sin(a + 0.12) * e); } c.stroke();
  c.strokeStyle = 'rgba(255,238,205,.45)'; c.lineWidth = q * 0.07; c.beginPath(); c.arc(0, 0, q * 0.9, Math.PI * 1.05, Math.PI * 1.6); c.stroke();
  c.restore();
}
function trilobite(c: Ctx, x: number, y: number, q: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn);
  c.fillStyle = '#1d110a'; oval(c, 0.6, 1, q * 1.16, q * 0.7); c.fillStyle = radial(c, -q * 0.2, -q * 0.3, q * 1.4, [[0, '#cdb594'], [0.6, '#92775a'], [1, '#503b29']]); oval(c, 0, 0, q * 1.1, q * 0.62);
  c.strokeStyle = 'rgba(48,30,18,.9)'; c.lineWidth = q * 0.07;
  c.beginPath(); c.moveTo(-q * 0.55, -q * 0.55); c.quadraticCurveTo(-q * 0.28, 0, -q * 0.55, q * 0.55); for (let i = 0; i < 7; i++) { const px = -q * 0.3 + i * q * 0.18, h = q * (0.58 - i * 0.055); c.moveTo(px, -h); c.quadraticCurveTo(px + q * 0.14, 0, px, h); } c.moveTo(-q * 0.4, -q * 0.2); c.lineTo(q * 0.95, -q * 0.1); c.moveTo(-q * 0.4, q * 0.2); c.lineTo(q * 0.95, q * 0.1); c.stroke();
  c.restore();
}
function coin(c: Ctx, x: number, y: number, q: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn);
  c.fillStyle = radial(c, 0, 0, q * 2, [[0, 'rgba(255,200,60,.35)'], [1, 'rgba(255,190,40,0)']]); disc(c, 0, 0, q * 2);
  c.fillStyle = '#3d2204'; disc(c, 0.4, 0.8, q * 1.1); c.fillStyle = radial(c, -q * 0.4, -q * 0.4, q * 1.6, [[0, '#fff0a0'], [0.45, '#eeb02c'], [1, '#8a4f08']]); disc(c, 0, 0, q);
  c.strokeStyle = '#8a5508'; c.lineWidth = q * 0.1; c.beginPath(); c.arc(0, 0, q * 0.78, 0, TAU); c.stroke();
  c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i / 10 * TAU, d = q * (i % 2 ? 0.26 : 0.6); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); } c.closePath(); c.fillStyle = '#ffe27a'; c.fill(); c.lineWidth = q * 0.08; c.stroke();
  c.restore();
}
function oldKey(c: Ctx, x: number, y: number, q: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn); c.lineCap = 'round'; c.lineJoin = 'round';
  const path = () => { c.beginPath(); for (const [dx, dy] of [[-0.42, 0], [0.2, -0.34], [0.2, 0.34]]) { c.moveTo(-q * 0.75 + dx * q * 0.7 + q * 0.24, dy * q * 0.8); c.arc(-q * 0.75 + dx * q * 0.7, dy * q * 0.8, q * 0.24, 0, TAU); } c.moveTo(-q * 0.4, 0); c.lineTo(q, 0); c.moveTo(q * 0.92, 0); c.lineTo(q * 0.92, q * 0.38); c.moveTo(q * 0.62, 0); c.lineTo(q * 0.62, q * 0.3); };
  path(); c.strokeStyle = '#2b1703'; c.lineWidth = q * 0.34; c.stroke(); path(); c.strokeStyle = '#d99a22'; c.lineWidth = q * 0.19; c.stroke();
  c.save(); c.translate(-0.2, -q * 0.05); path(); c.strokeStyle = 'rgba(255,240,160,.85)'; c.lineWidth = q * 0.06; c.stroke(); c.restore();
  c.restore();
}
function gem(c: Ctx, x: number, y: number, q: number, tone: string, turn: number) {
  c.fillStyle = radial(c, x, y, q * 2.3, [[0, alpha(tone, 0.45)], [1, alpha(tone, 0)]]); disc(c, x, y, q * 2.3);
  c.save(); c.translate(x, y); c.rotate(turn);
  const at = (i: number, d: number): [number, number] => [Math.cos(i / 6 * TAU) * d, Math.sin(i / 6 * TAU) * d * 0.86];
  for (let i = 0; i < 6; i++) { c.fillStyle = [lighter(tone, 0.55), lighter(tone, 0.2), darker(tone, 0.25), darker(tone, 0.5), tone, lighter(tone, 0.4)][(i + 3) % 6]; c.beginPath(); c.moveTo(...at(i, q * 0.5)); c.lineTo(...at(i, q)); c.lineTo(...at(i + 1, q)); c.lineTo(...at(i + 1, q * 0.5)); c.closePath(); c.fill(); }
  c.fillStyle = lighter(tone, 0.3); c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(...at(i, q * 0.5)); c.closePath(); c.fill();
  c.strokeStyle = darker(tone, 0.72); c.lineWidth = 0.8; c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(...at(i, q)); c.closePath(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.9)'; oval(c, -q * 0.3, -q * 0.34, q * 0.2, q * 0.1, -0.5);
  c.restore();
}

/** A soft pattern of light and dark crumbs that fits to itself at its edges. */
function soilTile(): HTMLCanvasElement {
  const n = 256, [cv, c] = sheet(n, n), im = c.createImageData(n, n), r = numbers(77);
  const f = new Float32Array(n * n);
  for (const [cells, amp] of [[6, 0.42], [16, 0.3], [40, 0.24], [90, 0.2]]) {
    const v = Array.from({ length: cells * cells }, () => r());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const gx = x / n * cells, gy = y / n * cells, x0 = gx | 0, y0 = gy | 0, tx = gx - x0, ty = gy - y0, x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      f[y * n + x] += amp * ((v[y0 * cells + x0] * (1 - sx) + v[y0 * cells + x1] * sx) * (1 - sy) + (v[y1 * cells + x0] * (1 - sx) + v[y1 * cells + x1] * sx) * sy);
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = f[y * n + x], lit = (h - f[((y + 2) % n) * n + (x + 2) % n]) * 2.6, t = Math.max(0.12, Math.min(1.7, 0.36 + h * 0.6 + lit)), i = (y * n + x) * 4;
    im.data[i] = 126 * t; im.data[i + 1] = 74 * t; im.data[i + 2] = 42 * t; im.data[i + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  return cv;
}

// ---- the jungle behind ----
function fern(c: Ctx, x: number, y: number, len: number, a: number, bend: number, colour: string) {
  const n = 17; let px = x, py = y, dir = a;
  c.fillStyle = colour; c.strokeStyle = colour; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const t = i / n, st = len / n, nx = px + Math.cos(dir) * st, ny = py + Math.sin(dir) * st;
    c.lineWidth = Math.max(0.5, len * 0.018 * (1 - t)); c.beginPath(); c.moveTo(px, py); c.lineTo(nx, ny); c.stroke();
    const l = len * 0.3 * Math.sin(Math.PI * (0.16 + t * 0.84)) * (1 - t * 0.25);
    for (const s of [-1, 1]) { const la = dir + s * (1.12 - t * 0.35), ex = nx + Math.cos(la) * l, ey = ny + Math.sin(la) * l + l * 0.16, w = l * 0.13; c.beginPath(); c.moveTo(nx, ny); c.quadraticCurveTo((nx + ex) / 2 - Math.sin(la) * w, (ny + ey) / 2 + Math.cos(la) * w, ex, ey); c.quadraticCurveTo((nx + ex) / 2 + Math.sin(la) * w, (ny + ey) / 2 - Math.cos(la) * w, nx, ny); c.fill(); }
    px = nx; py = ny; dir += bend / n;
  }
}
function bigFlower(c: Ctx, x: number, y: number, q: number, foot: number, dim: number) {
  c.strokeStyle = mix('#1c1a5a', '#4a3aa0', dim); c.lineWidth = q * 0.09; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - q * 0.2, y + (foot - y) * 0.5, x - q * 0.7, foot); c.stroke();
  c.fillStyle = radial(c, x, y - q * 0.2, q * 2, [[0, `rgba(200,120,255,${0.4 - dim * 0.15})`], [1, 'rgba(150,90,240,0)']]); disc(c, x, y - q * 0.2, q * 2);
  // The petals lie on a dish that is seen from a little above: first those at the far side, then the near ones.
  const at = (th: number, l: number, w: number): [number, number] => [x + (Math.cos(th) * l - Math.sin(th) * w) * q, y + ((Math.sin(th) * l + Math.cos(th) * w) * 0.46 - l * l * 0.34) * q];
  const petals = Array.from({ length: 8 }, (_, i) => 0.25 + i / 8 * TAU).sort((a, b) => Math.sin(a) - Math.sin(b));
  for (const th of petals) {
    const near = (Math.sin(th) + 1) / 2, tip = at(th, 1.12, 0), g = c.createLinearGradient(x, y, tip[0], tip[1]);
    g.addColorStop(0, mix('#ffb8f0', '#8a70e0', dim)); g.addColorStop(0.35, mix(near > 0.5 ? '#c47af2' : '#9a55d8', '#6a5ac8', dim)); g.addColorStop(1, mix(near > 0.5 ? '#a86cf0' : '#8450d2', '#6358c0', dim));
    c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(...at(th, 0.4, 0.2), ...at(th, 0.8, 0.46), ...at(th, 1.08, 0.2)); c.quadraticCurveTo(...at(th, 1.1, 0.06), ...at(th, 1.05, 0)); c.quadraticCurveTo(...at(th, 1.1, -0.06), ...at(th, 1.08, -0.2)); c.bezierCurveTo(...at(th, 0.8, -0.46), ...at(th, 0.4, -0.2), x, y); c.fill();
    c.strokeStyle = `rgba(232,190,255,${0.55 - dim * 0.4})`; c.lineWidth = q * 0.018; c.stroke();
    c.strokeStyle = `rgba(92,36,160,${0.4 - dim * 0.25})`; c.beginPath(); for (const d of [-0.2, -0.07, 0.07, 0.2]) { c.moveTo(...at(th, 0.22, d * 0.3)); c.quadraticCurveTo(...at(th, 0.6, d), ...at(th, 0.95, d * 0.9)); } c.stroke();
  }
  c.fillStyle = radial(c, x, y - q * 0.06, q * 0.42, [[0, 'rgba(255,225,150,.95)'], [0.4, 'rgba(255,180,190,.5)'], [1, 'rgba(255,150,220,0)']]); disc(c, x, y - q * 0.06, q * 0.42);
  for (let i = 0; i < 14; i++) { const th = i / 14 * TAU, d = i % 2 ? 0.2 : 0.12; c.fillStyle = i % 3 ? '#ffe9a0' : '#ffb45e'; disc(c, x + Math.cos(th) * q * d, y - q * 0.09 + Math.sin(th) * q * d * 0.5, q * 0.034); }
}
function cloud(c: Ctx, r: Rnd, x: number, y: number, q: number, side: 1 | -1) {
  // A few big heaps, high at the edge of the picture and thin inwards. Painted on a sheet of its own: first the
  // solid shape, then broad soft light from above inside it, so that it reads as one body and not as single balls.
  const w = q * 3.2, h = q * 1.7, [cv, k] = sheet(w, h, S), base = h * 0.86, heaps: [number, number, number][] = [];
  for (let i = 0; i < 60; i++) { const t = i / 60, high = Math.pow(1 - t, 0.8) * (0.62 + 0.38 * Math.abs(Math.sin(t * 8.5 + 1.1))), s = q * (0.07 + 0.2 * (1 - t)) * (0.7 + r() * 0.5); heaps.push([t * q * 2.6, base - r() * high * q * 0.95, s]); }
  for (const [px, py, s] of heaps) { k.fillStyle = radial(k, px, py, s * 1.12, [[0, '#6a43c4'], [0.8, '#6a43c4'], [1, 'rgba(106,67,196,0)']]); disc(k, px, py, s * 1.12); }
  k.globalCompositeOperation = 'source-atop';
  heaps.sort((a, b) => a[1] - b[1]);
  for (const [px, py, s] of heaps) {
    const up = Math.max(0, Math.min(1, (base - py) / q));
    k.fillStyle = radial(k, px + s * 0.1, py + s * 0.55, s * 1.3, [[0, 'rgba(72,44,166,.4)'], [1, 'rgba(72,44,166,0)']]); disc(k, px, py + s * 0.4, s * 1.4);
    k.fillStyle = radial(k, px - s * 0.1, py - s * 0.45, s * 1.05, [[0, `rgba(222,170,255,${0.3 + up * 0.4})`], [0.6, `rgba(176,122,246,${0.2 + up * 0.1})`], [1, 'rgba(150,100,230,0)']]); disc(k, px, py - s * 0.2, s * 1.2);
  }
  k.globalCompositeOperation = 'destination-out'; k.fillStyle = upright(k, h * 0.62, h, [[0, 'rgba(0,0,0,0)'], [1, '#000']]); k.fillRect(0, h * 0.62, w, h * 0.4);
  c.save(); c.translate(x, y - base); c.scale(side, 1); c.globalAlpha = 0.92; c.drawImage(cv, 0, 0, w, h); c.restore();
}
/** The night sky and the jungle. `sky`: the units of sky above the land's own field. */
function paintBack(sky: number): HTMLCanvasElement {
  const ht = H + sky, [cv, c] = sheet(W, ht, S), r = numbers(2024);
  c.fillStyle = upright(c, 0, ht, [[0, '#0c0838'], [0.28, '#1a1268'], [0.52, '#332a9c'], [0.7, '#4d47bd'], [0.86, '#352f92'], [1, '#1c1858']]); c.fillRect(0, 0, W, ht);
  // The Milky Way: a bent band from the middle left up to the upper right.
  const deep = sky + 235, band = (t: number): [number, number] => [150 + t * 420, deep * (0.86 - t * 0.78) + Math.sin(t * 9) * deep * 0.06];
  for (let i = 0; i < 150; i++) { const [x, y] = band(r()), q = 9 + r() * 24; c.fillStyle = radial(c, x, y, q, [[0, 'rgba(148,104,255,.085)'], [1, 'rgba(130,90,240,0)']]); disc(c, x + (r() - 0.5) * 16, y + (r() - 0.5) * 16, q); }
  for (let i = 0; i < 1900; i++) { const [x, y] = band(r()), d = (r() + r() + r() - 1.5) * 34; c.fillStyle = `rgba(${215 + r() * 40},${190 + r() * 50},255,${0.15 + r() * 0.6})`; const q = r() < 0.06 ? 0.75 : 0.22 + r() * 0.3; c.fillRect(x + d * 0.5 + (r() - 0.5) * 14, y + d, q * 2, q * 2); }
  for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * deep, q = 0.3 + r() * r() * 1.1; c.fillStyle = `rgba(235,235,255,${(0.35 + r() * 0.6) * (1 - y / deep * 0.6)})`; disc(c, x, y, q); if (q > 1.05) { c.fillStyle = radial(c, x, y, q * 6, [[0, 'rgba(190,190,255,.55)'], [1, 'rgba(150,150,255,0)']]); disc(c, x, y, q * 6); c.fillStyle = 'rgba(255,255,255,.85)'; oval(c, x, y, q * 4.2, 0.28); oval(c, x, y, 0.28, q * 4.2); } }
  // The moon.
  const mx = 82, my = 34 + deep * 0.12, mq = 27;
  c.fillStyle = radial(c, mx, my, 88, [[0, 'rgba(255,225,190,.34)'], [0.4, 'rgba(200,170,255,.14)'], [1, 'rgba(150,120,255,0)']]); disc(c, mx, my, 88);
  c.save(); c.translate(mx, my); c.rotate(-0.5); c.beginPath(); c.arc(0, 0, mq, Math.PI * 0.36, Math.PI * 1.64); c.arc(mq * 0.4, 0, mq * 0.907, Math.PI * 1.519, Math.PI * 0.481, true); c.closePath(); c.fillStyle = upright(c, -mq, mq, [[0, '#fff8e4'], [1, '#ffd9a0']]); c.shadowColor = 'rgba(255,225,170,.9)'; c.shadowBlur = 22; c.fill(); c.restore();
  cloud(c, r, -14, deep * 0.62, 62, 1); cloud(c, r, W + 16, deep * 0.58, 74, -1);
  // The jungle, from the misty far side to the dark near side; mist lies between the rows.
  const rows: [number, string, number][] = [[212, '#4a45b4', 15], [246, '#373399', 20], [292, '#282478', 26], [346, '#1a1858', 30]];
  rows.forEach(([base, tone, bump], n) => {
    const y0 = sky + base, dip = (x: number) => y0 + Math.cos((x / W - 0.5) * TAU) * 24 + Math.sin(x * 0.021 + n * 2.1) * 9;
    c.fillStyle = tone;
    for (let x = -10; x < W + 20; x += bump * 0.5) disc(c, x, dip(x) + (r() - 0.5) * bump * 0.7, bump * (0.45 + r() * 0.35));
    c.beginPath(); c.moveTo(-10, ht); for (let x = -10; x <= W + 10; x += 10) c.lineTo(x, dip(x)); c.lineTo(W + 10, ht); c.closePath(); c.fill();
    for (let i = 0; i < 5; i++) { const x = r() * W, y = dip(x), h = bump * (1.3 + r() * 1.3); c.strokeStyle = tone; c.lineWidth = bump * 0.09; c.beginPath(); c.moveTo(x, y + 8); c.quadraticCurveTo(x + 3, y - h * 0.5, x + h * 0.12, y - h); c.stroke(); for (let k = 0; k < 7; k++) fern(c, x + h * 0.12, y - h, h * 0.75, Math.PI + k * Math.PI / 6, k < 3 ? -0.9 : 0.9, tone); }
    if (n === 0) { bigFlower(c, 376, sky + 226, 27, y0 + 60, 0.45); }
    if (n === 1) { bigFlower(c, 176, sky + 214, 32, y0 + 70, 0.2); bigFlower(c, 560, sky + 180, 30, y0 + 70, 0.3); }
    if (n === 2) { bigFlower(c, 138, sky + 158, 52, y0 + 60, 0); fern(c, 236, y0 + 24, 96, -1.05, 1.2, tone); fern(c, 420, y0 + 30, 90, -2.1, -1.2, tone); }
    if (n === 3) { for (const [x, a, b, l] of [[-12, -0.8, 1.1, 150], [-14, -0.2, 0.9, 120], [-8, -1.3, 1.3, 110], [W + 12, -2.35, -1.1, 150], [W + 14, -2.95, -0.9, 120], [W + 8, -1.85, -1.3, 110]]) fern(c, x, sky + 186, l, a, b, '#17155a'); }
    c.fillStyle = upright(c, y0 - 24, y0 + 74, [[0, 'rgba(110,98,226,0)'], [0.6, `rgba(112,100,226,${0.34 - n * 0.05})`], [1, 'rgba(90,80,200,0)']]); c.fillRect(0, y0 - 24, W, 98);
  });
  return cv;
}

// ---- the hill ----
interface Find { x: number; y: number; q: number; kind: number }
/** The inside of the hill, over the whole field; the shape is cut out of it later. */
function paintEarth(g: Game, tile: HTMLCanvasElement, tufts: HTMLCanvasElement[][]): HTMLCanvasElement {
  const [cv, c] = sheet(W, H, S), r = numbers(g.land ^ 0x5a17), top = (x: number) => g.top[Math.max(0, Math.min(W - 1, Math.round(x)))];
  c.save(); c.scale(1 / S, 1 / S); c.fillStyle = c.createPattern(tile, 'repeat')!; c.fillRect(0, 0, W * S, H * S); c.restore();
  // Darker with the depth below the moss, and a few warm places.
  for (let i = 0; i < 16; i++) { const x = r() * W, y = 180 + r() * 250, q = 30 + r() * 50; c.fillStyle = radial(c, x, y, q, [[0, i % 2 ? 'rgba(20,8,4,.42)' : 'rgba(178,102,52,.2)'], [1, 'rgba(20,8,4,0)']]); disc(c, x, y, q); }
  c.fillStyle = upright(c, 130, H, [[0, 'rgba(24,10,6,0)'], [1, 'rgba(18,7,8,.4)']]); c.fillRect(0, 0, W, H);
  // Roots: they start under the moss, wander down and sideways, get thinner and branch.
  type Seg = [number, number, number, number, number]; const segs: Seg[] = [];
  const root = (x: number, y: number, a: number, w: number, deep: number) => {
    const home = a;
    while (w > 0.7 && y < H + 6 && x > -10 && x < W + 10 && segs.length < 1100) {
      a += (r() - 0.5) * 0.7 + (home - a) * 0.12; if (y < top(x) + 12) a += Math.cos(a) >= 0 ? 0.35 : -0.35;
      const nx = x + Math.cos(a) * 7, ny = y + Math.sin(a) * 7; segs.push([x, y, nx, ny, w]); x = nx; y = ny; w *= 0.972;
      if (deep < 2 && r() < 0.13) root(x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), w * 0.66, deep + 1);
    }
  };
  for (let i = 0; i < 15; i++) { const x = (i + r()) * W / 15; root(x, top(x) + 9, Math.PI / 2 + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.85), 3.4 + r() * 5, 0); }
  c.lineCap = 'round';
  const line = (dx: number, dy: number, k: number, colour: (w: number) => string) => { for (const [x, y, nx, ny, w] of segs) { c.strokeStyle = colour(w); c.lineWidth = w * k; c.beginPath(); c.moveTo(x + dx * w, y + dy * w); c.lineTo(nx + dx * w, ny + dy * w); c.stroke(); } };
  line(0.12, 0.3, 1.5, () => 'rgba(18,8,4,.62)'); line(0, 0, 1, () => '#5f3820'); line(-0.08, -0.16, 0.56, () => '#865432'); line(-0.12, -0.28, 0.16, () => 'rgba(205,146,94,.6)');
  // Finds and stones, each in a place of its own, well under the surface and above the water.
  const finds: Find[] = [], put = (kind: number, q: number, tries = 60) => {
    for (let i = 0; i < tries; i++) {
      const x = q + 6 + r() * (W - 2 * q - 12), roof = Math.max(top(x - q), top(x), top(x + q)) + q + (kind ? 15 : 11), floor = WATER + 3 - q * 0.8;
      if (roof > floor) continue;
      const y = roof + r() * (floor - roof);
      if (finds.every((f) => Math.hypot(f.x - x, f.y - y) > f.q + q + 5)) { const f = { x, y, q, kind }; finds.push(f); return; }
    }
  };
  put(1, 34); put(2, 30); put(2, 24); put(3, 22); put(4, 18); put(5, 17); if (r() < 0.6) put(1, 24); put(6, 11); put(7, 14); put(8, 6.5); put(9, 6); put(10, 7); if (r() < 0.5) put(6, 9); put(4, 10); put(9, 5); put(8, 5);
  for (let i = 0; i < 34; i++) put(0, i < 12 ? 9 + r() * 8 : 3 + r() * 4, 24);
  for (const { x, y, q, kind } of finds) {
    if (kind === 0) stone(c, r, x, y, q);
    else if (kind === 1) { hollow(c, r, x, y, q, q * 0.74, '#b44cff'); for (const [d, l, w, a] of [[-0.6, 0.5, 0.1, -0.5], [0.62, 0.5, 0.1, 0.5], [-0.34, 0.8, 0.13, -0.26], [0.36, 0.86, 0.14, 0.24], [0, 1.05, 0.16, 0.02], [-0.14, 0.45, 0.1, -0.1], [0.2, 0.42, 0.1, 0.12]]) crystal(c, x + d * q, y + q * 0.52, q * l, q * w, a, '#9a3cf0'); stone(c, r, x - q * 0.7, y + q * 0.56, 4); stone(c, r, x + q * 0.6, y + q * 0.6, 5); }
    else if (kind === 2) {
      hollow(c, r, x, y, q, q * 0.72, '#ff9a2c');
      for (let i = -4; i <= 4; i++) for (const t of [0, 1, 2]) { const s = 12; c.drawImage(tufts[t][Math.floor(r() * 4)], x + i * q * 0.2 - s / 2, y + q * 0.5 - s / 2 - t * 1.4 + Math.abs(i) * 0.4, s, s); }
      mushroom(c, x - q * 0.42, y + q * 0.5, q * 0.24, -0.25); mushroom(c, x + q * 0.46, y + q * 0.52, q * 0.2, 0.3); mushroom(c, x + q * 0.04, y + q * 0.52, q * 0.4, 0.06);
    } else if (kind === 3) { hollow(c, r, x, y, q, q * 0.8, '#a9b4ff'); for (const [d, l, w, a] of [[-0.42, 0.62, 0.13, -0.42], [0.42, 0.7, 0.13, 0.38], [0, 1.12, 0.17, -0.04]]) crystal(c, x + d * q, y + q * 0.6, q * l, q * w, a, '#a7a2dc'); }
    else if (kind === 4) shell(c, x, y, q, r() * TAU); else if (kind === 5) trilobite(c, x, y, q, (r() - 0.5) * 1.6); else if (kind === 6) coin(c, x, y, q, (r() - 0.5) * 0.7); else if (kind === 7) oldKey(c, x, y, q, -0.9 + (r() - 0.5) * 0.9);
    else gem(c, x, y, q, ['#e8203c', '#1fb55e', '#3a86f0'][kind - 8], r() * TAU);
  }
  return cv;
}
/** One point of the hill's edge: where it is, which way is out, a number of its own. */
interface Edge { x: number; y: number; nx: number; ny: number; id: number }
const inHole = (g: Game, x: number, y: number, skip: number, slack: number) => { for (let j = 0; j + 2 < g.craters.length; j += 3) if (j !== skip && (x - g.craters[j]) ** 2 + (y - g.craters[j + 1]) ** 2 < (g.craters[j + 2] - slack) ** 2) return true; return false; };
function edges(g: Game, x0: number, x1: number, y0: number, y1: number): Edge[] {
  const out: Edge[] = [], T = g.top, at = (x: number) => T[Math.max(0, Math.min(W - 1, x))];
  let run = 0;
  for (let x = 0; x < W; x++) {
    const slope = (at(x + 4) - at(x - 4)) / 8; run += Math.hypot(1, slope);
    if (run < 2.2) continue; run = 0;
    if (x < x0 || x > x1 || T[x] < y0 || T[x] > y1 || inHole(g, x, T[x], -1, 0.5)) continue;
    const l = Math.hypot(1, slope); out.push({ x, y: T[x], nx: slope / l, ny: -1 / l, id: x });
  }
  for (let j = 0; j + 2 < g.craters.length; j += 3) {
    const cx = g.craters[j], cy = g.craters[j + 1], q = g.craters[j + 2];
    if (cx + q < x0 || cx - q > x1 || cy + q < y0 || cy - q > y1) continue;
    const n = Math.round(TAU * q / 2.2);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, ca = Math.cos(a), sa = Math.sin(a), x = cx + ca * q, y = cy + sa * q;
      if (x < x0 || x > x1 || y < y0 || y > y1 || x < 0 || x >= W || y > H || y < at(Math.round(x)) + 0.5 || inHole(g, x, y, j, 0.5)) continue;
      out.push({ x, y, nx: -ca, ny: -sa, id: 1000 + j * 131 + i });
    }
  }
  return out;
}
/** Paints a part of the hill: the earth in its shape, then the moss along the edge and what grows on it. */
function paintLand(c: Ctx, g: Game, earth: HTMLCanvasElement, tufts: HTMLCanvasElement[][], ax: number, ay: number, bx: number, by: number) {
  const x0 = Math.max(0, Math.floor(ax)), y0 = Math.max(0, Math.floor(ay)), x1 = Math.min(W, Math.ceil(bx)), y1 = Math.min(H, Math.ceil(by));
  if (x1 <= x0 || y1 <= y0) return;
  const M = 22;
  c.save(); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip(); c.clearRect(x0, y0, x1 - x0, y1 - y0);
  c.fillStyle = '#000'; c.beginPath(); c.moveTo(0, g.top[0]); for (let x = 1; x < W; x++) c.lineTo(x, g.top[x]); c.lineTo(W, g.top[W - 1]); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
  c.globalCompositeOperation = 'source-in'; c.drawImage(earth, 0, 0, W, H);
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
  for (let j = 0; j + 2 < g.craters.length; j += 3) disc(c, g.craters[j], g.craters[j + 1], g.craters[j + 2]);
  const es = edges(g, x0 - M, x1 + M, y0 - M, y1 + M);
  const tuft = (e: Edge, tone: 0 | 1 | 2, inward: number, size: number) => {
    const p = hash(e.id * 7 + tone * 3 + g.land), x = e.x - e.nx * inward, y = e.y - e.ny * inward;
    // The blades point outwards, but on a steep side they droop towards straight up; under a ledge they hang.
    const turn = Math.atan2(e.nx, -e.ny) * (e.ny < 0.3 ? 0.82 : 1) + (p - 0.5) * 0.5;
    c.save(); c.translate(x, y); c.rotate(turn); c.drawImage(tufts[tone][Math.floor(p * 997) % 6], -size / 2, -size / 2, size, size); c.restore();
  };
  // Inside the land only: a shadow under the moss, then the moss itself, thick where it lies and thin on the walls.
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(14,6,3,.2)'; for (const e of es) disc(c, e.x - e.nx * 6, e.y - e.ny * 6, e.ny < -0.3 ? 15 : 9);
  const lie = (e: Edge) => Math.max(0, Math.min(1, (0.25 - e.ny) / 0.95));
  for (const e of es) { const k = lie(e), p = hash(e.id * 13 + g.land); if (e.ny < 0.55) tuft(e, 0, 1 + k * 11 + p * p * 9 * k, 14 + k * 7); }
  for (const e of es) { const k = lie(e), p = hash(e.id * 17 + g.land); if (e.ny < 0.6) tuft(e, 1, 0.5 + k * 6 + p * 5 * k, 12 + k * 5); }
  c.globalCompositeOperation = 'source-over';
  for (const e of es) if (e.ny >= 0.55) { if (hash(e.id * 5 + g.land) < 0.5) tuft(e, 1, 1.4, 8); } else tuft(e, 1, 1.6, 10.5);
  for (const e of es) { const k = lie(e); if (e.ny < 0.45 && hash(e.id * 3 + g.land) < 0.62 + k * 0.4) tuft(e, 2, 1.4 + k * 0.9, 8.5 + k * 3.5); }
  // Light on the topmost blades, dew, and flowers where the ground is flat enough to stand on.
  for (const e of es) {
    const p = hash(e.id * 29 + g.land), q = hash(e.id * 31 + g.land), k = lie(e);
    if (k > 0.35 && p < 0.16) { c.fillStyle = 'rgba(235,255,210,.8)'; disc(c, e.x - e.nx * (1 + q * 5), e.y - e.ny * (1 + q * 5), 0.42); }
    if (e.y > WATER - 8 || e.id >= 1000 || e.ny > -0.45) continue;
    if (q < 0.05) { const n = 1 + Math.floor(p * 3); for (let i = 0; i < n; i++) blossom(c, e.x + (i - 1) * 4.6, e.y + 2 - hash(e.id + i) * 3.5, 2.7, ['#ffffff', '#ffffff', '#b06cf5', '#ff7cc4'][Math.floor(p * 4)], p * 6 + i, 6); }
    else if (q > 0.955) for (let i = 0; i < 2 + Math.floor(p * 2); i++) blossom(c, e.x - e.nx * 9 + (i - 1) * 7, e.y + 12 + (i % 2) * 6, 3.7, ['#7d6cf5', '#f06cc0', '#6a8cff'][Math.floor(p * 3)], p * 5 + i);
    else if (q > 0.93) leaf(c, e.x, e.y + 15, 6.5, (p - 0.5) * 1.8);
    else if (q > 0.918) { mushroom(c, e.x, e.y + 1.5, 2.6 + p * 1.4, (p - 0.5) * 0.5); mushroom(c, e.x + 5, e.y + 2.6, 2.1, 0.25); }
  }
  c.restore();
}

// ---- what moves ----
interface Bit { x: number; y: number; vx: number; vy: number; t: number; life: number; q: number; kind: 0 | 1 | 2; tone: string }

export function salvoView(cv: HTMLCanvasElement): SalvoView {
  const c = cv.getContext('2d', { alpha: false })!;
  const tile = soilTile(), tufts = ([0, 1, 2] as const).map((t) => Array.from({ length: 6 }, (_, i) => tuftSprite(31 + i * 7 + t * 101, t)));
  const bodies = BODY.map((team, t) => team.map((tone, k) => bodySprite(tone, 9 + t * 10 + k)));
  const glow = { warm: glowSprite('#ffb648'), blue: glowSprite('#5cc8ff'), white: glowSprite('#cfe0ff'), fire: glowSprite('#ff7a26') }, smoke = smokeSprite();
  const [land, lc] = sheet(W, H, S);
  let back: HTMLCanvasElement | null = null, backSky = -1, earth: HTMLCanvasElement | null = null, earthOf = -1;
  let shape: { land: number; craters: string; n: number } | null = null;
  let sky = 0, css = 1, k = 1, clock = 0, level = 0;
  const bits: Bit[] = [], seen = new WeakSet<object>();
  // Slow frames in a row lower the level: fewer pixels first, then fewer lights.
  let slow = 0, frames = 0;
  // The night and the land laid together at the size of the screen, so that a frame begins with one plain copy.
  const [still, sc] = sheet(1, 1); let stale = true;
  const cards = new Map<string, HTMLCanvasElement>();

  const fit = () => {
    const dpr = Math.min([3, 1.5, 1][level], window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; still.width = w; still.height = h; stale = true; cards.clear(); }
    k = w / W; sky = Math.max(0, h / k - H); css = Math.max(0.2, cv.clientWidth / W);
    return sky;
  };
  /** Lays the night and the land into the still picture, whole or only one part of it (in units, from the top). */
  const lay = (x: number, y: number, w: number, h: number) => {
    if (!back) return;
    const x0 = Math.floor(x * k), y0 = Math.floor(y * k);
    sc.save(); sc.setTransform(1, 0, 0, 1, 0, 0); sc.beginPath(); sc.rect(x0, y0, Math.ceil(w * k) + 1, Math.ceil(h * k) + 1); sc.clip(); sc.setTransform(k, 0, 0, k, 0, 0); sc.imageSmoothingQuality = 'high'; sc.drawImage(back, 0, 0, W, H + sky); sc.drawImage(land, 0, sky, W, H); sc.restore();
  };
  const makeLand = (g: Game) => {
    if (earthOf !== g.land || !earth) { earth = paintEarth(g, tile, tufts); earthOf = g.land; }
    const n = g.craters.length, was = shape;
    if (was && was.land === g.land && was.n === n) return;
    if (was && was.land === g.land && n > was.n && g.craters.slice(0, was.n).join() === was.craters) for (let j = was.n; j + 2 < n; j += 3) { const q = g.craters[j + 2] + 26, x = g.craters[j] - q, y = g.craters[j + 1] - q; paintLand(lc, g, earth, tufts, x, y, x + 2 * q, y + 2 * q); if (!stale) lay(x, y + sky, 2 * q, 2 * q); }
    else { paintLand(lc, g, earth, tufts, 0, 0, W, H); stale = true; }
    shape = { land: g.land, n, craters: g.craters.join() };
  };
  /** Outlined words; each is painted once and kept, as strokes round letters are slow. */
  const words = (s: string, x: number, y: number, fill: string, px: number) => {
    const key = `${s}|${fill}|${px.toFixed(1)}`; let card = cards.get(key);
    if (!card) {
      const face = `900 ${px}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`; c.font = face;
      let t: Ctx; [card, t] = sheet(c.measureText(s).width + px * 0.8, px * 1.7, k);
      t.font = face; t.textAlign = 'center'; t.lineJoin = 'round'; t.lineWidth = px * 0.36; t.strokeStyle = '#070510';
      const mid = card.width / k / 2; t.strokeText(s, mid, px * 1.2); t.fillStyle = fill; t.fillText(s, mid, px * 1.2);
      if (cards.size > 60) cards.clear();
      cards.set(key, card);
    }
    const w = card.width / k; c.drawImage(card, x - w / 2, y - px * 1.2, w, card.height / k);
  };
  const light = (sprite: HTMLCanvasElement, x: number, y: number, q: number, a: number) => { c.globalAlpha = Math.max(0, Math.min(1, a)); c.drawImage(sprite, x - q, y - q, q * 2, q * 2); c.globalAlpha = 1; };

  const eye = (x: number, y: number, q: number, lx: number, ly: number, shut: boolean, tone: string) => {
    c.fillStyle = darker(tone, 0.72); disc(c, x, y, q + 0.7);
    if (shut) { c.fillStyle = tone; disc(c, x, y, q); c.strokeStyle = darker(tone, 0.7); c.lineWidth = 0.9; c.beginPath(); c.arc(x, y - q * 0.2, q * 0.75, 0.3, Math.PI - 0.3); c.stroke(); return; }
    c.fillStyle = '#fff'; disc(c, x, y, q); c.fillStyle = 'rgba(120,120,190,.28)'; c.beginPath(); c.arc(x, y, q, 0.2, Math.PI - 0.6); c.quadraticCurveTo(x, y + q * 0.35, x + q * 0.95, y + q * 0.2); c.fill();
    const px = x + lx * q * 0.4, py = y + ly * q * 0.4;
    c.fillStyle = '#4a2a18'; disc(c, px, py, q * 0.56); c.fillStyle = '#0b0710'; disc(c, px, py, q * 0.43);
    c.fillStyle = '#fff'; disc(c, px - q * 0.18, py - q * 0.2, q * 0.17); disc(c, px + q * 0.17, py + q * 0.16, q * 0.08);
  };
  const fighter = (u: Game['units'][number], i: number, lx: number, ly: number) => {
    const kind = (i >> 1) % 3, tone = BODY[u.team][kind], x = u.x, foot = u.y + R + 1, low = u.hp < 35, shut = !u.air && (clock + i * 1.3) % 3.7 < 0.13;
    const b = u.air ? 1.1 : 1 + 0.03 * Math.sin(clock * 3.6 + i * 1.7), wide = 1 / b, cy = foot - 13 * b, top = cy - 11 * b, ink = darker(tone, 0.72);
    if (!u.air) { c.fillStyle = 'rgba(4,10,4,.42)'; oval(c, x, foot - 0.6, 12, 2.6); }
    // Drawn a little larger than the rules' own circle, about the feet.
    c.save(); c.translate(x, foot); c.scale(BIG, BIG); c.translate(-x, -foot); c.lineCap = 'round';
    const limb = (x0: number, y0: number, x1: number, y1: number, w: number) => { c.strokeStyle = ink; c.lineWidth = w + 1.3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.strokeStyle = tone; c.lineWidth = w; c.stroke(); };
    if (u.air) for (const d of [-1, 1]) limb(x + d * 9.5, cy - 1, x + d * 15, cy - 7 + Math.sin(clock * 22 + d) * 2, 2.4);
    const sway = Math.sin(clock * 2.4 + i) * 0.7;
    if (kind === 0) for (const d of [-1, 1]) limb(x + d * 4, top + 3, x + d * 5.6 + sway * 0.4, top - 4, 2);
    if (kind === 1) for (const d of [-1, 1]) { limb(x + d * 2.4, top + 2, x + d * 5 + sway, top - 4.6, 1); c.fillStyle = ink; disc(c, x + d * 5.2 + sway, top - 5.4, 2.1); c.fillStyle = lighter(tone, 0.25); disc(c, x + d * 5.2 + sway, top - 5.4, 1.5); }
    if (kind === 2) for (const d of [-1, 1]) { c.fillStyle = lighter(tone, 0.35); c.strokeStyle = ink; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x + d * 9.6, top + 6); c.quadraticCurveTo(x + d * 11.6, top + 0.5, x + d * 9.4, top - 3.4); c.quadraticCurveTo(x + d * 6.6, top - 0.6, x + d * 4.8, top + 2.2); c.closePath(); c.fill(); c.stroke(); }
    c.save(); c.translate(x, foot); c.scale(wide, b); c.drawImage(bodies[u.team][kind], -20, -BODY_FOOT, BODY_BOX, BODY_BOX); c.restore();
    // The mouth: laughing with teeth, worried when badly hurt, a round one in the air.
    const mx = x + lx * 2, my = cy + (kind === 1 ? 5.4 : kind === 0 ? 1.6 : 3.8);
    if (u.air) { c.fillStyle = '#2a0a12'; oval(c, mx, my, 2.7, 3.4); c.fillStyle = '#e0485c'; oval(c, mx, my + 1.8, 1.7, 1.2); }
    else if (low) { c.strokeStyle = '#2a0a12'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(mx - 4, my + 2.4); c.quadraticCurveTo(mx - 1.6, my - 0.8, mx, my + 1.3); c.quadraticCurveTo(mx + 1.6, my + 3, mx + 4, my + 1); c.stroke(); }
    else {
      const w = kind === 2 ? 6.2 : 5, h = kind === 2 ? 5 : 5.6;
      c.save(); c.beginPath(); c.moveTo(mx - w, my - 0.6); c.quadraticCurveTo(mx, my + 1, mx + w, my - 0.6); c.quadraticCurveTo(mx + w * 0.5, my + h, mx, my + h); c.quadraticCurveTo(mx - w * 0.5, my + h, mx - w, my - 0.6); c.closePath();
      c.fillStyle = '#3a0a16'; c.fill(); c.strokeStyle = ink; c.lineWidth = 1; c.stroke(); c.clip(); c.fillStyle = '#ee5a6c'; oval(c, mx + 0.6, my + h, w * 0.55, 1.9);
      c.fillStyle = '#fffaf0'; if (kind === 2) for (const t of [-3.9, -0.4, 2.6]) { c.beginPath(); c.moveTo(mx + t - 1.3, my - 1); c.lineTo(mx + t, my + 2.5); c.lineTo(mx + t + 1.3, my - 1); c.fill(); } else { c.fillRect(mx - 2.7, my - 1, 2.2, 2.6); c.fillRect(mx - 0.1, my - 1, 2, 2.4); }
      c.restore();
    }
    if (kind === 0) { eye(x - 5.6 + sway * 0.4, top - 4.6, 4.3, lx, ly, shut, tone); eye(x + 5.6 + sway * 0.4, top - 4.6, 4.3, lx, ly, shut, tone); }
    else if (kind === 1) eye(x + lx * 1.4, cy - 3, 6, lx, ly, shut, tone);
    else { eye(x - 4.5 + lx * 1.2, cy - 4, 4.6, lx, ly, shut, tone); eye(x + 4.9 + lx * 1.2, cy - 4.4, 3.8, lx, ly, shut, tone); }
    c.restore();
  };

  const burst = (g: Game) => {
    for (const f of g.fx) {
      if (seen.has(f)) continue; seen.add(f);
      const n = Math.round((f.water ? 14 : Math.min(26, f.r * 0.6)) * [1, 0.7, 0.45][level]);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * Math.random(), v = 50 + Math.random() * (f.water ? 90 : 60 + f.r * 3);
        bits.push(f.water ? { x: f.x, y: WATER, vx: Math.cos(a) * v * 0.45, vy: Math.sin(a) * v * 1.3, t: 0, life: 0.8, q: 0.8 + Math.random() * 1.4, kind: 2, tone: '#bfe6ff' } : { x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.7 + Math.random() * 0.6, q: 1 + Math.random() * 2.2, kind: 0, tone: ['#6a4024', '#8d5a33', '#4c8a1e', '#3d2414'][i % 4] });
      }
      if (!f.water) for (let i = 0; i < 5 + f.r / 8; i++) { const a = Math.random() * TAU, d = Math.random() * f.r * 0.6; bits.push({ x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d, vx: Math.cos(a) * 16, vy: -14 - Math.random() * 18, t: -Math.random() * 0.12, life: 0.9 + Math.random() * 0.7, q: f.r * (0.4 + Math.random() * 0.4), kind: 1, tone: '' }); }
    }
    if (bits.length > 160) bits.splice(0, bits.length - 160);
  };

  const draw = (g: Game, dt: number, pull: Pull | null) => {
    clock += dt;
    frames++; if (dt > 0.027) slow++;
    if (frames >= 45) { if (slow > 24 && level < 2) { level++; fit(); } frames = slow = 0; }
    if (!back || Math.abs(backSky - sky) > 1.5) { back = paintBack(sky); backSky = sky; stale = true; }
    makeLand(g); burst(g);
    if (stale) { lay(0, 0, W, H + sky); stale = false; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(still, 0, 0);
    c.setTransform(k, 0, 0, k, 0, sky * k);
    const label = Math.max(12.5, 13.5 / css);
    // Fireflies, in the air over the hill.
    for (let i = 0; i < [16, 9, 5][level]; i++) { const a = hash(i + 3), b = hash(i + 91), x = (a * W + Math.sin(clock * (0.2 + b * 0.3) + i) * 26 + W) % W, y = 120 + b * 210 + Math.sin(clock * 0.5 + i * 2) * 12; if (y > g.top[Math.floor(x) % W] - 6) continue; light(glow.warm, x, y, 5.5 + b * 4, 0.35 + 0.6 * Math.max(0, Math.sin(clock * (0.8 + a) + i * 1.9))); }
    const t = g.team, me = g.units[g.who], aiming = g.phase === 'aim' && !me.dead, a = g.angle[t], p = g.power[t];
    if (aiming) {
      // A ring of light on the ground around the fighter whose turn it is.
      const y = me.y + R, q = 17.5 + Math.sin(clock * 4) * 0.7, tone = me.team ? '#ffc24a' : '#57d2ff';
      light(me.team ? glow.warm : glow.blue, me.x, y, 25, 0.5);
      c.strokeStyle = alpha(tone, 0.4); c.lineWidth = 4; c.beginPath(); c.ellipse(me.x, y, q, 4.6, 0, 0, TAU); c.stroke(); c.strokeStyle = tone; c.lineWidth = 1.7; c.stroke();
    }
    for (let i = 0; i < g.units.length; i++) {
      const u = g.units[i]; if (u.dead) continue;
      const act = aiming && i === g.who, at = act ? { x: u.x + Math.cos(a) * 50, y: u.y - Math.sin(a) * 50 } : g.shot ?? (aiming ? me : { x: W / 2, y: u.y });
      const far = Math.hypot(at.x - u.x, at.y - u.y) || 1;
      fighter(u, i, (at.x - u.x) / far, (at.y - u.y) / far);
      if (act && g.walk < WALK) { c.fillStyle = 'rgba(5,3,16,.75)'; c.beginPath(); c.roundRect(u.x - 13, u.y + R + 6, 26, 4, 2); c.fill(); c.fillStyle = TEAM_COLOURS[u.team]; c.beginPath(); c.roundRect(u.x - 12, u.y + R + 7, Math.max(2, 24 * g.walk / WALK), 2, 1); c.fill(); }
    }
    if (aiming && !me.air) {
      const ca = Math.cos(a), sa = -Math.sin(a), mx = me.x + ca * 13, my = me.y - 3 + sa * 13, len = 14 + 46 * p, tone = mix('#ffc83a', '#ff2f2f', Math.pow((p - MIN_POWER) / (1 - MIN_POWER), 0.6));
      // The barrel.
      c.lineCap = 'butt'; for (const [w, col] of [[7.4, '#120c22'], [5.4, '#6f7690'], [2, '#c3cbe0']] as [number, string][]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(me.x + ca * 5, me.y - 3 + sa * 5); c.lineTo(me.x + ca * 17, me.y - 3 + sa * 17); c.stroke(); }
      c.strokeStyle = '#120c22'; c.lineWidth = 9; c.beginPath(); c.moveTo(mx + ca * 2, my + sa * 2); c.lineTo(mx + ca * 6, my + sa * 6); c.stroke(); c.strokeStyle = '#f0b53a'; c.lineWidth = 7; c.beginPath(); c.moveTo(mx + ca * 2.8, my + sa * 2.8); c.lineTo(mx + ca * 5.2, my + sa * 5.2); c.stroke();
      if (human(g)) for (const [i, pt] of preview(g, 12).entries()) { if (Math.hypot(pt.x - mx, pt.y - my) < len + 10) continue; c.fillStyle = 'rgba(8,5,30,.55)'; disc(c, pt.x, pt.y, 2.7 - i * 0.07); c.fillStyle = '#fff'; disc(c, pt.x, pt.y, 1.9 - i * 0.07); }
      // The arrow: the longer and redder, the stronger.
      const sx = mx + ca * 6, sy = my + sa * 6, ex = mx + ca * len, ey = my + sa * len, tip = 11;
      const arrow = (w: number, grow: number, col: string) => { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke(); c.beginPath(); c.moveTo(ex + ca * (tip + grow), ey + sa * (tip + grow)); c.lineTo(ex - sa * (5.4 + grow) - ca * (2 + grow), ey + ca * (5.4 + grow) - sa * (2 + grow)); c.lineTo(ex + sa * (5.4 + grow) - ca * (2 + grow), ey - ca * (5.4 + grow) - sa * (2 + grow)); c.closePath(); c.fill(); };
      arrow(5.6, 1.6, 'rgba(24,4,20,.85)'); arrow(3.4, 0, tone); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(sx + sa * 0.9, sy - ca * 0.9); c.lineTo(ex + sa * 0.9, ey - ca * 0.9); c.stroke();
    }
    // The numbers stand above everything on the land; of two that would cover each other one moves up.
    const tags = g.units.map((u, i) => ({ x: u.x, y: u.y + R - [42, 40, 34][(i >> 1) % 3], dead: u.dead }));
    for (let i = 0; i < tags.length; i++) for (let tries = 0; tries < 4; tries++) { const o = tags.find((m, j) => j < i && !m.dead && Math.abs(m.x - tags[i].x) < label * 2.1 && Math.abs(m.y - tags[i].y) < label * 0.98); if (!o) break; tags[i].y = o.y - label; }
    for (let i = 0; i < g.units.length; i++) {
      const u = g.units[i]; if (u.dead) continue;
      const y = tags[i].y, act = aiming && i === g.who, up = act && Math.sin(a) > 0.72 ? 1 : 0, x = u.x - (up ? (Math.cos(a) >= 0 ? 1 : -1) * label * 1.5 : 0);
      words(String(u.hp), Math.max(label, Math.min(W - label, x)), y, TEAM_COLOURS[u.team], label);
      if (act) { const by = y - label - 3 + Math.sin(clock * 5) * 1.8; c.beginPath(); c.moveTo(x, by + 4); c.lineTo(x - 6, by - 4); c.lineTo(x + 6, by - 4); c.closePath(); c.lineJoin = 'round'; c.strokeStyle = '#070510'; c.lineWidth = 4; c.stroke(); c.fillStyle = TEAM_COLOURS[u.team]; c.fill(); }
    }
    if (pull) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.6; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(pull.x0, pull.y0); c.lineTo(pull.x1, pull.y1); c.stroke(); c.setLineDash([]); c.fillStyle = 'rgba(255,255,255,.7)'; disc(c, pull.x0, pull.y0, 3.4); }
    const s = g.shot;
    if (s) {
      const w = WEAPONS[s.w], big = s.w === 2 ? 1.45 : 1;
      if (w.fuse) {
        c.save(); c.translate(s.x, s.y); c.rotate(s.t * 7); c.fillStyle = '#07050f'; disc(c, 0, 0, 6.2); c.fillStyle = radial(c, -2, -2, 8, [[0, '#8b93b8'], [0.4, '#3a3f5c'], [1, '#14152a']]); disc(c, 0, 0, 5.4); c.fillStyle = '#d99a22'; c.fillRect(-1.6, -7.8, 3.2, 2.8); c.restore();
        const fx = s.x + Math.sin(s.t * 7) * 10, fy = s.y - Math.cos(s.t * 7) * 10; light(glow.fire, fx, fy, 6 + Math.random() * 3, 1);
        words(String(Math.max(1, Math.ceil(w.fuse - s.t))), s.x, s.y - 14, '#ffffff', label);
      } else {
        if (dt > 0 && level < 2) bits.push({ x: s.x, y: s.y, vx: 0, vy: -6, t: 0, life: 0.55, q: 5.5 * big, kind: 1, tone: '' });
        c.save(); c.translate(s.x, s.y); c.rotate(Math.atan2(s.vy, s.vx)); c.scale(big, big);
        c.globalAlpha = 0.9; c.drawImage(glow.fire, -19, -8, 18, 16); c.globalAlpha = 1;
        const body = s.w === 2 ? '#e0352f' : '#dfe6f5';
        c.fillStyle = '#0a0616'; c.beginPath(); c.moveTo(8.6, 0); c.quadraticCurveTo(4, -4.4, -4, -3.6); c.lineTo(-8, -6.4); c.lineTo(-7, 0); c.lineTo(-8, 6.4); c.lineTo(-4, 3.6); c.quadraticCurveTo(4, 4.4, 8.6, 0); c.fill();
        c.fillStyle = s.w === 2 ? '#3a3f5c' : '#e0352f'; c.beginPath(); c.moveTo(-2, -2.4); c.lineTo(-7, -5); c.lineTo(-6.2, 0); c.lineTo(-7, 5); c.lineTo(-2, 2.4); c.fill();
        c.fillStyle = upright(c, -3, 3, [[0, lighter(body, 0.5)], [0.5, body], [1, darker(body, 0.4)]]); c.beginPath(); c.moveTo(3, -2.9); c.quadraticCurveTo(-1, -3.2, -5, -2.5); c.lineTo(-5, 2.5); c.quadraticCurveTo(-1, 3.2, 3, 2.9); c.fill();
        c.fillStyle = s.w === 2 ? '#ffc83a' : '#e0352f'; c.beginPath(); c.moveTo(7.6, 0); c.quadraticCurveTo(5.4, -2.4, 3, -2.9); c.lineTo(3, 2.9); c.quadraticCurveTo(5.4, 2.4, 7.6, 0); c.fill();
        c.restore();
      }
    }
    for (const f of g.fx) {
      if (f.water) { const q = f.t / 0.6; c.strokeStyle = `rgba(225,245,255,${0.9 * (1 - q)})`; c.lineWidth = 2; for (const d of [1, 0.6]) { c.beginPath(); c.ellipse(f.x, WATER + 1, f.r * 1.7 * q * d + 2, 3.4 * q * d + 0.6, 0, 0, TAU); c.stroke(); } continue; }
      const q = f.t / 0.6, r = f.r * (0.6 + 0.75 * Math.min(1, q * 1.8));
      light(glow.fire, f.x, f.y, r * 1.9, 1 - q); light(glow.warm, f.x, f.y, r * 1.2, 1.3 * (1 - q * 1.4)); if (q < 0.3) light(glow.white, f.x, f.y, r * 1.3, 1 - q * 3.3);
      c.strokeStyle = `rgba(255,226,170,${0.75 * (1 - q)})`; c.lineWidth = 3 * (1 - q) + 0.5; c.beginPath(); c.arc(f.x, f.y, f.r * (0.7 + q * 1.1), 0, TAU); c.stroke();
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } if (b.t < 0) continue;
      if (b.kind !== 1) b.vy += 320 * dt; b.x += b.vx * dt; b.y += b.vy * dt; const q = b.t / b.life;
      if (b.kind === 1) { c.globalAlpha = (1 - q) * 0.85; const z = b.q * (0.7 + q * 0.9); c.drawImage(smoke, b.x - z, b.y - z, z * 2, z * 2); } else { c.globalAlpha = Math.min(1, (1 - q) * 2.5); c.fillStyle = b.tone; disc(c, b.x, b.y, b.q); }
    }
    c.globalAlpha = 1;
    // The water: rows of waves one before the other, light running along them, sparks of the moon.
    const row = (y: number, h: number, len: number, v: number, fill: string | CanvasGradient, crest: string | null) => {
      const at = (x: number) => y + Math.sin(x / len + clock * v) * h + Math.sin(x / len * 0.43 - clock * v * 0.6 + 2) * h * 0.8;
      c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 10) c.lineTo(x, at(x)); c.lineTo(W, H); c.closePath(); c.fillStyle = fill; c.fill();
      if (crest) { c.beginPath(); for (let x = 0; x <= W; x += 10) c.lineTo(x, at(x)); c.strokeStyle = crest; c.lineWidth = 1.1; c.stroke(); }
    };
    row(WATER - 1, 1.5, 17, 1.5, upright(c, WATER - 4, H, [[0, 'rgba(72,166,255,.72)'], [0.4, 'rgba(26,92,214,.86)'], [1, '#0a2a86']]), 'rgba(196,234,255,.85)');
    row(WATER + 5, 1.7, 23, -1.1, 'rgba(18,74,190,.55)', 'rgba(120,196,255,.55)');
    row(WATER + 11, 1.9, 31, 0.9, 'rgba(9,42,140,.6)', 'rgba(92,164,255,.45)');
    for (let i = 0; i < [12, 7, 4][level]; i++) { const b = hash(i + 400), x = (hash(i + 300) * W + clock * (5 + b * 7)) % W, tw = Math.max(0, Math.sin(clock * (1.4 + b) + i * 2.3)); if (tw < 0.05) continue; const y = WATER + 2 + b * 13, q = 7 * tw; c.globalAlpha = tw; c.drawImage(glow.white, x - q, y - q * 0.5, q * 2, q); c.fillStyle = '#fff'; c.fillRect(x - q * 0.7, y - 0.3, q * 1.4, 0.6); c.fillRect(x - 0.3, y - q * 0.35, 0.6, q * 0.7); c.globalAlpha = 1; }
    for (const o of g.pops) { c.globalAlpha = Math.max(0, Math.min(1, 2 - o.t / 0.65)); words(`\u2212${o.n}`, o.x, o.y - 16 - o.t * 24, '#ff4a3a', label + 4); c.globalAlpha = 1; }
    // The wind: a white arrow in the upper corner, the longer the stronger.
    const wl = Math.abs(g.wind) * 46 + 12, wx = W - 24 - label * 1.6, wy = 20 - sky + (label - 12.5), wq = label * 1.05;
    words(g.wind ? 'WIND' : 'NO WIND', g.wind ? wx : wx - label * 0.8, wy, '#ffffff', wq);
    if (g.wind) { const d = Math.sign(g.wind), y = wy + 9; for (const [w, col] of [[6, '#070510'], [2.8, '#ffffff']] as [number, string][]) { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(wx - d * wl / 2, y); c.lineTo(wx + d * wl / 2, y); c.stroke(); c.lineWidth = w - 2.4; c.beginPath(); c.moveTo(wx + d * (wl / 2 + 7), y); c.lineTo(wx + d * wl / 2, y - 4.5); c.lineTo(wx + d * wl / 2, y + 4.5); c.closePath(); c.fill(); if (w > 4) c.stroke(); } }
  };
  return { fit, draw, level: () => level };
}
