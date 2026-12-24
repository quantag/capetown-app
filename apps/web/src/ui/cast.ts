// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The cartoon cast the games share, so that they are one world: the oddballs (little round folk of CapeTown) and the
 * way everything is drawn. The style: flat, friendly colours, a dark line around every thing, a small shine, round
 * eyes that look at what is going on, and a mouth that says how it feels.
 *
 * Every size is given in the units of the game that draws (cells or points), so the same fellow fits any field.
 * All of it is our own drawing.
 */
import { darker, lighter, type Pal } from './paint';

/** The dark line around every thing. */
export const INK = (p: Pal) => (p.dark ? '#0b0f16' : '#1b2230');
const DARK = '#1b1410', MOUTH = '#2a1414';

/** The colours oddballs come in. A game picks by number, so the same number is the same fellow everywhere. */
export const TONES = ['#3d8fd9', '#e2673a', '#2fb3c2', '#e39a22', '#7377e6', '#de4f72', '#4faa55', '#b06bd6'];

export type Mood = 'smile' | 'grin' | 'oh' | 'sad' | 'teeth' | 'flat' | 'none';

/** True for a short moment now and then; `seed` keeps neighbours from blinking together. */
export const blink = (t: number, seed = 0) => (t + seed * 1.3) % 3.7 < 0.13;

/** One round eye of radius `r` that looks towards (lx, ly), each -1..1. */
export function eye(c: CanvasRenderingContext2D, x: number, y: number, r: number, lx = 0, ly = 0, shut = false) {
  if (shut) { c.strokeStyle = DARK; c.lineWidth = r * 0.3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - r * 0.9, y); c.quadraticCurveTo(x, y + r * 0.5, x + r * 0.9, y); c.stroke(); c.lineCap = 'butt'; return; }
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = DARK; c.lineWidth = r * 0.26; c.stroke();
  const px = x + lx * r * 0.4, py = y + ly * r * 0.4;
  c.fillStyle = DARK; c.beginPath(); c.arc(px, py, r * 0.52, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(px - r * 0.16, py - r * 0.2, r * 0.17, 0, Math.PI * 2); c.fill();
}

/** A mouth `w` wide with its middle at (x, y). */
export function mouth(c: CanvasRenderingContext2D, x: number, y: number, w: number, mood: Mood) {
  if (mood === 'none') return;
  const h = w / 2;
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (mood === 'oh') { c.fillStyle = MOUTH; c.beginPath(); c.ellipse(x, y, h * 0.5, h * 0.66, 0, 0, Math.PI * 2); c.fill(); }
  else if (mood === 'grin' || mood === 'teeth') {
    c.fillStyle = MOUTH; c.beginPath(); c.moveTo(x - h, y - h * 0.3); c.quadraticCurveTo(x, y + h * 1.1, x + h, y - h * 0.3); c.closePath(); c.fill();
    c.fillStyle = '#fff';
    if (mood === 'teeth') { c.fillRect(x - h * 0.5, y - h * 0.28, h * 0.4, h * 0.42); c.fillRect(x + h * 0.1, y - h * 0.28, h * 0.4, h * 0.42); }
    else { c.fillStyle = '#ef6a7a'; c.beginPath(); c.ellipse(x, y + h * 0.3, h * 0.42, h * 0.2, 0, 0, Math.PI * 2); c.fill(); }
  } else {
    c.strokeStyle = MOUTH; c.lineWidth = Math.max(w * 0.16, 0.001); c.beginPath();
    if (mood === 'sad') { c.moveTo(x - h, y + h * 0.3); c.quadraticCurveTo(x, y - h * 0.5, x + h, y + h * 0.3); }
    else if (mood === 'flat') { c.moveTo(x - h * 0.8, y); c.lineTo(x + h * 0.8, y); }
    else { c.moveTo(x - h, y - h * 0.2); c.quadraticCurveTo(x, y + h * 0.7, x + h, y - h * 0.2); }
    c.stroke();
  }
  c.lineCap = 'butt';
}

export interface Look { lx?: number; ly?: number; shut?: boolean; mood?: Mood }

/**
 * A face on anything: two eyes and a mouth around (x, y); `s` is about half the width of the thing that wears it.
 */
export function face(c: CanvasRenderingContext2D, x: number, y: number, s: number, look: Look = {}) {
  const { lx = 0, ly = 0, shut = false, mood = 'smile' } = look;
  eye(c, x - s * 0.36 + lx * s * 0.08, y - s * 0.12, s * 0.27, lx, ly, shut);
  eye(c, x + s * 0.36 + lx * s * 0.08, y - s * 0.12, s * 0.27, lx, ly, shut);
  mouth(c, x + lx * s * 0.1, y + s * 0.42, s * 0.5, mood);
}

/** A cartoon block: one flat colour, a darker foot, a shine in the corner and the dark line around it. */
export function toonBox(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, colour: string, ink: string, line: number) {
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = colour; c.fill();
  c.save(); c.clip();
  c.fillStyle = darker(colour, 0.2); c.fillRect(x, y + h * 0.72, w, h * 0.28);
  c.fillStyle = lighter(colour, 0.38);
  c.beginPath(); c.roundRect(x + line * 1.6, y + line * 1.5, Math.max(line, w * 0.3), Math.max(line * 0.8, h * 0.14), h * 0.07); c.fill();
  c.restore();
  c.beginPath(); c.roundRect(x, y, w, h, r); c.strokeStyle = ink; c.lineWidth = line; c.lineJoin = 'round'; c.stroke();
}

/** A cartoon ball: flat colour, a darker moon below, a shine, the dark line. */
export function toonBall(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, ink: string, line: number) {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = darker(colour, 0.2); c.fill();
  c.save(); c.clip(); c.beginPath(); c.arc(x - r * 0.12, y - r * 0.18, r * 0.98, 0, Math.PI * 2); c.fillStyle = colour; c.fill(); c.restore();
  c.beginPath(); c.ellipse(x - r * 0.38, y - r * 0.45, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2); c.fillStyle = lighter(colour, 0.5); c.fill();
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.strokeStyle = ink; c.lineWidth = line; c.stroke();
}

export interface Pose extends Look {
  /** Seconds, for breathing and blinking. */
  t?: number;
  /** In the air: arms up, a round mouth. */
  air?: boolean;
  /** Steps, 0..1 again and again, while it walks. */
  walk?: number;
  /** Which way it faces: -1 left, 1 right. */
  dir?: number;
}

/** The kinds of oddball. The same number is the same fellow in every game. */
export const KINDS = 6;

/**
 * An oddball that stands with its feet at (x, foot) and is about `s` tall. Six kinds by number: eyes on stalks, one
 * big eye under a tuft, a wide one with horns, a tall one with a propeller cap, a round one with feelers and a
 * square one with a bow.
 */
export function oddball(c: CanvasRenderingContext2D, x: number, foot: number, s: number, kind: number, tone: string, pose: Pose = {}) {
  const k = ((kind % KINDS) + KINDS) % KINDS, t = pose.t ?? 0, u = s / 20;
  const lx = pose.lx ?? (pose.dir ?? 0) * 0.7, ly = pose.ly ?? 0;
  const breath = pose.air ? 1.1 : 1 + 0.05 * Math.sin(t * 4 + kind * 1.7);
  const rx = [9, 7.6, 10.6, 7.8, 9.4, 8.6][k] * u / breath, ry = [8.6, 10.6, 7.4, 10, 9, 8.8][k] * u * breath;
  const step = pose.walk === undefined ? 0 : Math.sin(pose.walk * Math.PI * 2);
  const cy = foot - ry - Math.abs(step) * u * 0.8, top = cy - ry;
  const shut = pose.shut ?? (!pose.air && blink(t, kind)), ink = darker(tone, 0.55);
  const mood: Mood = pose.mood ?? (pose.air ? 'oh' : k === 2 ? 'teeth' : 'smile');
  // Feet, and arms up in the air.
  c.fillStyle = ink;
  c.beginPath(); c.ellipse(x - rx * 0.45 + step * u * 2, foot - u * 0.6, u * 3.1, u * 1.8, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(x + rx * 0.45 - step * u * 2, foot - u * 0.6, u * 3.1, u * 1.8, 0, 0, Math.PI * 2); c.fill();
  c.lineCap = 'round'; c.strokeStyle = ink;
  if (pose.air) { c.lineWidth = u * 1.9; c.beginPath(); c.moveTo(x - rx + u, cy); c.lineTo(x - rx - u * 4, cy - u * 6); c.moveTo(x + rx - u, cy); c.lineTo(x + rx + u * 4, cy - u * 6); c.stroke(); }
  // What grows on the head, behind the body.
  if (k === 0) { c.lineWidth = u * 1.6; c.beginPath(); c.moveTo(x - u * 3, top + u * 2); c.lineTo(x - u * 4.4, top - u * 3.5); c.moveTo(x + u * 3, top + u * 2); c.lineTo(x + u * 4.4, top - u * 3.5); c.stroke(); }
  if (k === 1) { c.lineWidth = u * 1.3; c.beginPath(); for (const d of [-1, 0, 1]) { c.moveTo(x + d * u * 1.5, top + u * 1.5); c.quadraticCurveTo(x + d * u * 3, top - u * 3, x + d * u * 4.5 + Math.sin(t * 3 + kind) * u * 0.8, top - u * 4.5); } c.stroke(); }
  if (k === 2) { c.fillStyle = lighter(tone, 0.6); c.strokeStyle = ink; c.lineWidth = u * 0.9; c.lineJoin = 'round'; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x + d * rx * 0.78, top + u * 3.6); c.lineTo(x + d * rx * 0.62, top - u * 3.2); c.lineTo(x + d * rx * 0.28, top + u * 1.6); c.closePath(); c.fill(); c.stroke(); } }
  if (k === 4) { c.lineWidth = u * 1.1; c.strokeStyle = ink; for (const d of [-1, 1]) { const ex = x + d * u * 5.4 + Math.sin(t * 2.4 + d) * u * 0.6, ey = top - u * 4.6; c.beginPath(); c.moveTo(x + d * u * 2.6, top + u * 1.6); c.quadraticCurveTo(x + d * u * 3, top - u * 3, ex, ey); c.stroke(); c.fillStyle = lighter(tone, 0.55); c.beginPath(); c.arc(ex, ey, u * 1.5, 0, Math.PI * 2); c.fill(); c.stroke(); } }
  // The body.
  c.beginPath();
  if (k === 5) c.roundRect(x - rx, cy - ry, rx * 2, ry * 2, rx * 0.5); else c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = darker(tone, 0.16); c.fill();
  c.save(); c.clip(); c.beginPath(); c.ellipse(x - rx * 0.1, cy - ry * 0.16, rx * 1.02, ry * 0.98, 0, 0, Math.PI * 2); c.fillStyle = tone; c.fill();
  c.beginPath(); c.ellipse(x - rx * 0.42, cy - ry * 0.6, rx * 0.26, ry * 0.13, -0.5, 0, Math.PI * 2); c.fillStyle = lighter(tone, 0.45); c.fill(); c.restore();
  c.beginPath();
  if (k === 5) c.roundRect(x - rx, cy - ry, rx * 2, ry * 2, rx * 0.5); else c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
  c.strokeStyle = ink; c.lineWidth = u * 1.4; c.stroke();
  // What sits on the head, in front.
  if (k === 3) {
    c.fillStyle = '#e04646'; c.strokeStyle = ink; c.lineWidth = u * 0.9;
    c.beginPath(); c.ellipse(x, top + u * 1.6, rx * 0.72, u * 3, 0, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.lineWidth = u * 1; c.beginPath(); c.moveTo(x, top - u * 1.4); c.lineTo(x, top - u * 3.4); c.stroke();
    const sp = Math.cos(t * 14 + kind) * u * 5;
    c.lineWidth = u * 1.4; c.strokeStyle = '#f2c230'; c.beginPath(); c.moveTo(x - sp, top - u * 3.6); c.lineTo(x + sp, top - u * 3.6); c.stroke();
  }
  if (k === 5) { c.fillStyle = '#f2c230'; c.strokeStyle = ink; c.lineWidth = u * 0.8; c.lineJoin = 'round'; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x, top - u * 0.4); c.lineTo(x + d * u * 4.4, top - u * 3); c.lineTo(x + d * u * 4.4, top + u * 2); c.closePath(); c.fill(); c.stroke(); } c.beginPath(); c.arc(x, top - u * 0.4, u * 1.3, 0, Math.PI * 2); c.fill(); c.stroke(); }
  // The face.
  mouth(c, x + lx * u * 1.4, cy + ry * 0.5, k === 2 ? u * 9 : u * 5.6, mood);
  if (k === 0) { eye(c, x - u * 4.4, top - u * 4.2, u * 3.3, lx, ly, shut); eye(c, x + u * 4.4, top - u * 4.2, u * 3.3, lx, ly, shut); }
  else if (k === 1) eye(c, x + lx * u * 0.8, cy - ry * 0.28, u * 4.7, lx, ly, shut);
  else if (k === 2) { eye(c, x - u * 3.6 + lx * u, cy - ry * 0.3, u * 3.5, lx, ly, shut); eye(c, x + u * 3.8 + lx * u, cy - ry * 0.36, u * 2.5, lx, ly, shut); }
  else { eye(c, x - u * 3.2 + lx * u, cy - ry * 0.22, u * 2.9, lx, ly, shut); eye(c, x + u * 3.2 + lx * u, cy - ry * 0.22, u * 2.9, lx, ly, shut); }
  c.lineCap = 'butt';
}
