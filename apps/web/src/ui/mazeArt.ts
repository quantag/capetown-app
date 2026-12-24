// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { alpha, darker, lighter } from './paint';

/**
 * The figures of Maze, drawn by hand on the canvas: you (a square fellow on two feet) and the four monsters that
 * chase you. They are our own: Burr, a spiky ball with one eye; Slug, a jelly with eyes on stalks; Imp, a grumpy
 * triangle on two feet; and Flap, a round thing with wings and fangs. Everything is drawn around 0,0 in cells
 * (a figure is a little under one cell wide), so the caller moves the canvas to the figure's place first.
 */
export const MONSTERS = ['#e0559b', '#8a6cf0', '#e8792e', '#3f97e6'];
export const MONSTER_NAMES = ['Burr', 'Slug', 'Imp', 'Flap'];
const ICE = '#a9cdea', INK = '#1c2530';
/** A spot inside each monster's body (and yours) that always shows the plain body colour; the tests read it. */
/** The figures are drawn this much larger than their own measures: the corridors have the room. */
const SIZE = 1.25;
export const MONSTER_SPOT = ([[-0.2, 0.08], [-0.26, 0.14], [0, -0.22], [0, -0.14]] as [number, number][]).map(([x, y]) => [x * SIZE, y * SIZE] as [number, number]);
export const HERO_SPOT: [number, number] = [-0.22 * SIZE, 0.2 * SIZE];

export interface Look {
  /** The clock, in milliseconds. */
  now: number;
  /** Which way the figure looks: a vector of length 0 to 1. */
  lx: number; ly: number;
  /** How far the figure has walked, in cells: it drives the feet and the wobble. */
  walk: number;
  moving: boolean;
  /** Frozen by a star; `thaw` is on in the moments it flickers back to its own colour. */
  frozen?: boolean; thaw?: boolean;
  /** Still waiting at its place: faded, eyes shut. */
  asleep?: boolean;
}
type C = CanvasRenderingContext2D;

function fillBody(c: C, colour: string, top: number, bottom: number) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, lighter(colour, 0.2)); g.addColorStop(0.4, colour); g.addColorStop(1, darker(colour, 0.28));
  c.fillStyle = g; c.fill();
  c.strokeStyle = darker(colour, 0.55); c.lineWidth = 0.045; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
}
/** Every figure blinks now and then, each at its own moment. */
const blinks = (now: number, who: number) => (now + who * 870) % 3400 < 130;
function eye(c: C, x: number, y: number, r: number, l: Look, who: number) {
  if (l.asleep || (!l.frozen && blinks(l.now, who))) {
    c.beginPath(); c.arc(x, y - r * 0.2, r * 0.8, 0.15 * Math.PI, 0.85 * Math.PI); c.strokeStyle = INK; c.lineWidth = 0.045; c.lineCap = 'round'; c.stroke();
    return;
  }
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = alpha(INK, 0.55); c.lineWidth = 0.025; c.stroke();
  // Frozen: a small pupil that stares straight ahead.
  const pr = l.frozen ? r * 0.3 : r * 0.56, px = l.frozen ? 0 : l.lx * r * 0.42, py = l.frozen ? 0 : l.ly * r * 0.42;
  c.beginPath(); c.arc(x + px, y + py, pr, 0, Math.PI * 2); c.fillStyle = INK; c.fill();
  if (!l.frozen) { c.beginPath(); c.arc(x + px - pr * 0.35, y + py - pr * 0.4, pr * 0.3, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); }
}
/** The mouth of a frozen monster: a shivering wavy line. */
function chatter(c: C, y: number, w: number) {
  c.beginPath();
  for (let i = 0; i <= 4; i++) c[i ? 'lineTo' : 'moveTo'](-w + (i * w) / 2, y + (i % 2 ? -0.03 : 0.03));
  c.strokeStyle = INK; c.lineWidth = 0.04; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
}
function foot(c: C, x: number, y: number, colour: string) {
  c.beginPath(); c.ellipse(x, y, 0.1, 0.06, 0, 0, Math.PI * 2); c.fillStyle = darker(colour, 0.5); c.fill();
}
function sparkle(c: C, x: number, y: number, r: number) {
  c.beginPath();
  for (let a = 0; a < 8; a++) { const rr = a % 2 ? r * 0.35 : r, an = (a * Math.PI) / 4; c[a ? 'lineTo' : 'moveTo'](x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  c.closePath(); c.fillStyle = '#fff'; c.fill();
}

function burr(c: C, col: string, l: Look, still: boolean) {
  const n = 9, spin = still ? 0.2 : l.now / 1500;
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const an = spin + (i * Math.PI) / n, r = i % 2 ? 0.3 : 0.43 * (still ? 1 : 1 + 0.06 * Math.sin(l.now / 170 + i));
    c[i ? 'lineTo' : 'moveTo'](Math.cos(an) * r, Math.sin(an) * r);
  }
  c.closePath(); fillBody(c, col, -0.43, 0.43);
  eye(c, 0, -0.03, 0.17, l, 0);
  if (l.frozen) { chatter(c, 0.21, 0.09); return; }
  // A grin with two teeth.
  c.beginPath(); c.arc(0, 0.15, 0.1, 0.1 * Math.PI, 0.9 * Math.PI); c.closePath(); c.fillStyle = INK; c.fill();
  c.fillStyle = '#fff'; c.fillRect(-0.055, 0.18, 0.04, 0.045); c.fillRect(0.015, 0.18, 0.04, 0.045);
}

function slug(c: C, col: string, l: Look, still: boolean) {
  const s = still ? 0 : 0.09 * Math.sin(l.walk * Math.PI * 2 + (l.moving ? 0 : l.now / 300));
  const bob = still ? 0 : 0.025 * Math.sin(l.now / 210);
  // The stalks first, then the body over their feet, then the eyes on top.
  c.strokeStyle = darker(col, 0.25); c.lineWidth = 0.09; c.lineCap = 'round';
  for (const e of [-1, 1]) { c.beginPath(); c.moveTo(e * 0.13, 0); c.quadraticCurveTo(e * 0.13, -0.16, e * (0.17 + l.lx * 0.03 * e), -0.27 + bob * e); c.stroke(); }
  c.beginPath(); c.ellipse(0, 0.14, 0.4 * (1 + s), 0.26 * (1 - s), 0, 0, Math.PI * 2); fillBody(c, col, -0.12, 0.4);
  c.beginPath(); c.ellipse(-0.14, 0.02, 0.12, 0.045, -0.3, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.28)'; c.fill();
  for (const e of [-1, 1]) eye(c, e * (0.17 + l.lx * 0.03 * e), -0.27 + bob * e, 0.12, l, 1 + (e + 1) * 0.1);
  if (l.frozen) { chatter(c, 0.2, 0.11); return; }
  c.beginPath(); c.arc(0, 0.12, 0.13, 0.18 * Math.PI, 0.82 * Math.PI); c.strokeStyle = INK; c.lineWidth = 0.045; c.stroke();
}

function imp(c: C, col: string, l: Look, still: boolean) {
  const hop = still ? 0 : -0.05 * Math.abs(Math.sin(l.walk * Math.PI * 2 + (l.moving ? 0 : l.now / 260)));
  const f = still ? 0 : Math.sin(l.walk * Math.PI * 2);
  foot(c, -0.16 + 0.03 * f, 0.41, col); foot(c, 0.16 + 0.03 * f, 0.41 + (l.moving ? -0.03 * Math.max(0, f) : 0), col);
  c.save(); c.translate(0, hop);
  c.beginPath(); c.moveTo(-0.3, 0.36); c.arcTo(-0.44, 0.36, 0, -0.44, 0.1); c.arcTo(0, -0.44, 0.44, 0.36, 0.1); c.arcTo(0.44, 0.36, 0, 0.36, 0.1); c.closePath();
  fillBody(c, col, -0.42, 0.36);
  eye(c, -0.12, 0.06, 0.09, l, 2); eye(c, 0.12, 0.06, 0.09, l, 2);
  if (!l.asleep) {
    // One angry brow across both eyes.
    c.beginPath(); c.moveTo(-0.24, -0.1); c.lineTo(0, -0.01); c.lineTo(0.24, -0.1); c.strokeStyle = INK; c.lineWidth = 0.055; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
  }
  if (l.frozen) chatter(c, 0.25, 0.12);
  else {
    c.beginPath(); c.roundRect(-0.16, 0.19, 0.32, 0.1, 0.03); c.fillStyle = INK; c.fill();
    c.beginPath(); for (let i = 0; i <= 6; i++) c[i ? 'lineTo' : 'moveTo'](-0.135 + i * 0.045, i % 2 ? 0.265 : 0.205);
    c.strokeStyle = '#fff'; c.lineWidth = 0.03; c.lineJoin = 'miter'; c.stroke();
  }
  c.restore();
}

function flap(c: C, col: string, l: Look, still: boolean) {
  const f = still ? -0.4 : Math.sin(l.now / 95), up = still ? 0 : 0.03 * f;
  // The wings beat behind the body.
  for (const e of [-1, 1]) {
    c.beginPath(); c.moveTo(e * 0.16, -0.04);
    c.lineTo(e * 0.47, -0.13 - 0.14 * f);
    c.quadraticCurveTo(e * 0.4, 0.02 - 0.05 * f, e * 0.38, 0.1 - 0.04 * f);
    c.quadraticCurveTo(e * 0.32, 0.02, e * 0.27, 0.14);
    c.quadraticCurveTo(e * 0.22, 0.06, e * 0.14, 0.14);
    c.closePath(); fillBody(c, darker(col, 0.18), -0.3, 0.15);
  }
  c.save(); c.translate(0, up);
  for (const e of [-1, 1]) { c.beginPath(); c.moveTo(e * 0.07, -0.2); c.lineTo(e * 0.21, -0.4); c.lineTo(e * 0.25, -0.1); c.closePath(); fillBody(c, col, -0.4, -0.1); }
  c.beginPath(); c.arc(0, 0.04, 0.27, 0, Math.PI * 2); fillBody(c, col, -0.23, 0.31);
  eye(c, -0.1, 0.01, 0.085, l, 3); eye(c, 0.1, 0.01, 0.085, l, 3);
  if (l.frozen) chatter(c, 0.19, 0.09);
  else {
    c.beginPath(); c.moveTo(-0.11, 0.15); c.quadraticCurveTo(0, 0.2, 0.11, 0.15); c.strokeStyle = INK; c.lineWidth = 0.04; c.lineCap = 'round'; c.stroke();
    c.fillStyle = '#fff';
    for (const e of [-1, 1]) { c.beginPath(); c.moveTo(e * 0.035, 0.17); c.lineTo(e * 0.095, 0.16); c.lineTo(e * 0.065, 0.25); c.closePath(); c.fill(); }
  }
  c.restore();
}

const KINDS = [burr, slug, imp, flap];
/** Draws monster number `kind` around 0,0. */
export function drawMonster(c: C, kind: number, l: Look) {
  const k = ((kind % KINDS.length) + KINDS.length) % KINDS.length;
  const icy = !!l.frozen && !l.thaw, still = !!l.frozen || !!l.asleep;
  c.save(); c.scale(SIZE, SIZE);
  if (l.asleep) c.globalAlpha *= 0.5;
  // A frozen monster shivers on the spot.
  if (l.frozen) c.translate(0.018 * Math.sin(l.now / 28), 0);
  KINDS[k](c, icy ? ICE : MONSTERS[k], l, still);
  if (icy) { sparkle(c, 0.3, -0.34, 0.09 + 0.02 * Math.sin(l.now / 200)); sparkle(c, -0.34, -0.2, 0.06); }
  if (l.asleep) {
    // A little "z" drifts up.
    const t = (l.now / 1600 + k * 0.3) % 1;
    c.globalAlpha *= 1 - t; c.strokeStyle = '#fff'; c.lineWidth = 0.035; c.lineJoin = 'round'; c.lineCap = 'round';
    const zx = 0.3 + 0.06 * t, zy = -0.3 - 0.16 * t, z = 0.06;
    c.beginPath(); c.moveTo(zx - z, zy - z); c.lineTo(zx + z, zy - z); c.lineTo(zx - z, zy + z); c.lineTo(zx + z, zy + z); c.stroke();
  }
  c.restore();
}

/**
 * Draws you around 0,0: a square fellow in the skin's colour, on two feet, with a feeler that swings behind.
 * `glad` (the monsters are frozen) gives it a wide open smile.
 */
export function drawHero(c: C, colour: string, l: Look, glad: boolean) {
  const cyc = l.walk * Math.PI * 2, f = l.moving ? Math.sin(cyc) : 0;
  const hop = l.moving ? -0.045 * Math.abs(Math.sin(cyc)) : -0.02 * (1 + Math.sin(l.now / 320));
  const sq = l.moving ? 0.03 * Math.cos(cyc * 2) : 0;
  c.save(); c.scale(SIZE, SIZE);
  foot(c, -0.15 + 0.05 * f, 0.39, colour); foot(c, 0.15 - 0.05 * f, 0.39, colour);
  c.save(); c.translate(0, hop);
  // The feeler leans against the way you run.
  const tx = -l.lx * 0.1 + 0.03 * Math.sin(l.now / 240), ty = -0.5 + Math.abs(l.lx) * 0.03;
  c.beginPath(); c.moveTo(0, -0.3); c.quadraticCurveTo(0, -0.42, tx, ty); c.strokeStyle = darker(colour, 0.45); c.lineWidth = 0.045; c.lineCap = 'round'; c.stroke();
  c.beginPath(); c.arc(tx, ty, 0.06, 0, Math.PI * 2); c.fillStyle = '#ffd35a'; c.fill(); c.strokeStyle = darker('#ffd35a', 0.5); c.lineWidth = 0.025; c.stroke();
  const w = 0.35 * (1 + sq), h = 0.34 * (1 - sq);
  c.beginPath(); c.roundRect(-w, -h, w * 2, h * 2, 0.15); fillBody(c, colour, -h, h);
  c.beginPath(); c.roundRect(-w + 0.07, -h + 0.05, w * 2 - 0.14, 0.07, 0.035); c.fillStyle = 'rgba(255,255,255,.3)'; c.fill();
  const ex = l.lx * 0.07, ey = -0.06 + l.ly * 0.07;
  eye(c, -0.14 + ex, ey, 0.105, l, 5); eye(c, 0.14 + ex, ey, 0.105, l, 5);
  if (glad) { c.beginPath(); c.arc(ex, 0.1 + l.ly * 0.03, 0.1, 0, Math.PI); c.closePath(); c.fillStyle = INK; c.fill(); }
  else { c.beginPath(); c.arc(ex, 0.08 + l.ly * 0.03, 0.09, 0.2 * Math.PI, 0.8 * Math.PI); c.strokeStyle = INK; c.lineWidth = 0.04; c.lineCap = 'round'; c.stroke(); }
  c.restore();
  c.restore();
}
