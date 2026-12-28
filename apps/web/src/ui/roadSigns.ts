// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { turned, type Dir, type SignId } from '../lib/games/pizza';

/**
 * The road signs of Pizza Driver, drawn here after the ones on the road (German StVO: 205, 206, 209 to 214, 220, 267,
 * 274, 278, 301, 306, 350; 201, 215, 250), because children learn them from this game: shape, colours and symbol must stay true.
 * The one-way arrow has no word on it, as in most countries. `right`, `left` and `siren` are no signs but small pictures.
 */
const RED = '#c4121a', BLUE = '#154889', WHITE = '#fff', BLACK = '#16181c', YELLOW = '#ffce2e';
type C = CanvasRenderingContext2D;
const poly = (c: C, p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); };
const disc = (c: C, r: number, f: string) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fillStyle = f; c.fill(); };
const plate = (c: C, x: number, y: number, w: number, h: number, r: number, f: string) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); };
/** A triangle with round corners and a red edge; `up`: standing on its base. */
function triangle(c: C, up: boolean) {
  const k = up ? 1 : -1; c.lineJoin = 'round';
  poly(c, [0, -0.86 * k, 0.94, 0.76 * k, -0.94, 0.76 * k]); c.lineWidth = 0.16; c.strokeStyle = WHITE; c.stroke(); c.lineWidth = 0.08; c.strokeStyle = RED; c.fillStyle = RED; c.fill(); c.stroke();
  poly(c, [0, -0.46 * k, 0.58, 0.54 * k, -0.58, 0.54 * k]); c.fillStyle = WHITE; c.fill();
}
/** The arrow of a blue sign, as a driver heading north sees it: one shaft and a head for every way that is allowed. */
function arrows(c: C, ways: number[]) {
  c.strokeStyle = WHITE; c.fillStyle = WHITE; c.lineWidth = 0.2; c.lineCap = 'butt';
  const head = (x: number, y: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); poly(c, [0, -0.36, 0.3, 0.1, -0.3, 0.1]); c.fill(); c.restore(); };
  const one = ways.length === 1, up = ways.includes(0), x = one ? (ways[0] === 1 ? -0.3 : ways[0] === 3 ? 0.3 : 0) : 0;
  for (const w of ways) {
    c.beginPath();
    if (w === 0) { c.moveTo(0, 0.68); c.lineTo(0, -0.3); c.stroke(); head(0, -0.4, 0); }
    else { const m = w === 1 ? 1 : -1, y = up ? 0.12 : -0.14; c.moveTo(x, 0.68); c.lineTo(x, y + 0.34); c.quadraticCurveTo(x, y, x + 0.34 * m, y); c.lineTo(x + (one ? 0.55 : 0.4) * m, y); c.stroke(); head(x + (one ? 0.62 : 0.44) * m, y, (m * Math.PI) / 2); }
  }
}
function number(c: C, n: string, f: string) { c.fillStyle = f; c.font = '700 0.86px "Arial Narrow", "Roboto Condensed", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 0, 0.05); }
/** Somebody who walks over the stripes, for the blue sign of a zebra crossing. */
function person(c: C) {
  c.strokeStyle = BLACK; c.fillStyle = BLACK; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.arc(0.04, -0.33, 0.09, 0, 7); c.fill();
  c.lineWidth = 0.17; c.beginPath(); c.moveTo(0.02, -0.15); c.lineTo(-0.01, 0.1); c.stroke();
  c.lineWidth = 0.09; c.beginPath(); c.moveTo(0, 0.1); c.lineTo(0.13, 0.27); c.lineTo(0.17, 0.48); c.moveTo(-0.02, 0.1); c.lineTo(-0.08, 0.3); c.lineTo(-0.22, 0.46); c.stroke();
  c.lineWidth = 0.07; c.beginPath(); c.moveTo(0.05, -0.17); c.lineTo(0.18, 0); c.lineTo(0.27, -0.03); c.moveTo(-0.02, -0.17); c.lineTo(-0.15, 0); c.lineTo(-0.14, 0.13); c.stroke();
}
/** A small car from above, its front to the north. */
function small(c: C, x: number, y: number, a: number, f: string) { c.save(); c.translate(x, y); c.rotate(a); plate(c, -0.13, -0.22, 0.26, 0.46, 0.09, f); c.strokeStyle = BLACK; c.lineWidth = 0.04; c.stroke(); plate(c, -0.09, -0.11, 0.18, 0.1, 0.03, '#cfeaff'); c.restore(); }
function scene(c: C, left: boolean) {
  plate(c, -0.98, -0.98, 1.96, 1.96, 0.24, '#8ccb5a'); c.fillStyle = '#59616f'; c.fillRect(-0.36, -0.98, 0.72, 1.96); c.fillRect(-0.98, -0.36, 1.96, 0.72);
  c.strokeStyle = WHITE; c.lineWidth = 0.03; c.setLineDash([0.1, 0.09]); for (const [x, y] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) { c.beginPath(); c.moveTo(x * 0.4, y * 0.4); c.lineTo(x * 0.96, y * 0.96); c.stroke(); } c.setLineDash([]);
  c.strokeStyle = YELLOW; c.fillStyle = YELLOW; c.lineWidth = 0.09; c.lineCap = 'round';
  if (left) { small(c, 0.18, 0.66, 0, '#e5484d'); small(c, -0.18, -0.66, Math.PI, '#ffd23c'); c.beginPath(); c.moveTo(-0.18, -0.34); c.lineTo(-0.18, 0.34); c.stroke(); poly(c, [-0.32, 0.32, -0.04, 0.32, -0.18, 0.52]); c.fill(); }
  else { small(c, 0.18, 0.66, 0, '#e5484d'); small(c, 0.66, -0.18, -Math.PI / 2, '#ffd23c'); c.beginPath(); c.moveTo(0.34, -0.18); c.lineTo(-0.34, -0.18); c.stroke(); poly(c, [-0.32, -0.32, -0.32, -0.04, -0.52, -0.18]); c.fill(); }
}
export const LAMP = { red: ['#ff3b30', '#5a1d1b'], amber: ['#ffb21a', '#5b431b'], green: ['#2ee06a', '#174a2b'] } as const;
/** A traffic light standing upright, 2 high. */
export function trafficLight(c: C, x: number, y: number, r: number, is: 'green' | 'amber' | 'red' | 'ready') {
  c.save(); c.translate(x, y); c.scale(r, r);
  plate(c, -0.42, -1, 0.84, 2, 0.24, '#23272f'); c.strokeStyle = WHITE; c.lineWidth = 0.08; c.stroke();
  const lamp = (yy: number, k: keyof typeof LAMP, on: boolean) => { c.beginPath(); c.arc(0, yy, 0.25, 0, 7); c.fillStyle = LAMP[k][on ? 0 : 1]; c.fill(); if (on) { c.beginPath(); c.arc(0, yy, 0.36, 0, 7); c.strokeStyle = LAMP[k][0]; c.globalAlpha = 0.45; c.lineWidth = 0.12; c.stroke(); c.globalAlpha = 1; } };
  lamp(-0.62, 'red', is === 'red' || is === 'ready'); lamp(0, 'amber', is === 'amber' || is === 'ready'); lamp(0.62, 'green', is === 'green');
  c.restore();
}
/**
 * Draws a sign around (x, y), `r` half as wide as the sign. Arrows of blue signs point where they lead on the map:
 * `d` is the way the driver is heading (0: the sign as it stands at the road), `ways` the headings that are allowed.
 */
export function drawSign(c: C, id: SignId | 'left', x: number, y: number, r: number, d: Dir = 0, ways: Dir[] = [turned(d, 1)]) {
  if (id === 'light') { trafficLight(c, x, y, r, 'red'); return; }
  c.save(); c.translate(x, y); c.scale(r, r); c.lineJoin = 'miter'; c.lineCap = 'butt';
  switch (id) {
    case 'stop': { const k = Math.tan(Math.PI / 8), o = (q: number) => poly(c, [q * k, -q, q, -q * k, q, q * k, q * k, q, -q * k, q, -q, q * k, -q, -q * k, -q * k, -q]); o(1); c.fillStyle = WHITE; c.fill(); o(0.92); c.fillStyle = RED; c.fill(); c.fillStyle = WHITE; c.font = '700 0.66px "Arial Narrow", "Roboto Condensed", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STOP', 0, 0.05, 1.56); break; }
    case 'yield': triangle(c, false); break;
    case 'next': triangle(c, true); c.fillStyle = BLACK; poly(c, [0, -0.36, 0.17, -0.06, 0.08, -0.06, 0.08, 0.5, -0.08, 0.5, -0.08, -0.06, -0.17, -0.06]); c.fill(); c.fillRect(-0.3, 0.16, 0.6, 0.09); break;
    case 'major': c.rotate(Math.PI / 4); plate(c, -0.72, -0.72, 1.44, 1.44, 0.12, WHITE); c.strokeStyle = BLACK; c.lineWidth = 0.05; c.stroke(); plate(c, -0.46, -0.46, 0.92, 0.92, 0.04, YELLOW); c.lineWidth = 0.04; c.stroke(); break;
    case 'noentry': disc(c, 1, WHITE); disc(c, 0.95, RED); c.fillStyle = WHITE; c.fillRect(-0.72, -0.15, 1.44, 0.3); break;
    case 'oneway': c.rotate(((d - 1) * Math.PI) / 2); plate(c, -1, -0.4, 2, 0.8, 0.08, WHITE); plate(c, -0.96, -0.36, 1.92, 0.72, 0.06, BLUE); c.fillStyle = WHITE; poly(c, [-0.84, -0.11, 0.36, -0.11, 0.36, -0.28, 0.86, 0, 0.36, 0.28, 0.36, 0.11, -0.84, 0.11]); c.fill(); break;
    case 'only': disc(c, 1, WHITE); disc(c, 0.95, BLUE); c.rotate((d * Math.PI) / 2); arrows(c, ways.map((w) => turned(w, -d))); break;
    case 'slow': disc(c, 1, WHITE); disc(c, 0.96, RED); disc(c, 0.71, WHITE); number(c, '30', BLACK); break;
    case 'slowend': disc(c, 1, WHITE); c.lineWidth = 0.05; c.strokeStyle = BLACK; c.beginPath(); c.arc(0, 0, 0.93, 0, 7); c.stroke(); number(c, '30', '#9a9a9a'); c.save(); c.beginPath(); c.arc(0, 0, 0.92, 0, 7); c.clip(); c.rotate(-Math.PI / 4); c.fillStyle = BLACK; for (const o of [-0.17, -0.085, 0, 0.085, 0.17]) c.fillRect(-1, o - 0.024, 2, 0.048); c.restore(); break;
    case 'zebra': plate(c, -0.98, -0.98, 1.96, 1.96, 0.1, WHITE); plate(c, -0.93, -0.93, 1.86, 1.86, 0.08, BLUE); poly(c, [0, -0.76, 0.82, 0.66, -0.82, 0.66]); c.fillStyle = WHITE; c.fill(); c.fillStyle = BLACK; for (const o of [-0.52, -0.26, 0, 0.26, 0.52]) { poly(c, [o * 0.92 - 0.05, 0.44, o * 0.92 + 0.05, 0.44, o * 1.12 + 0.075, 0.63, o * 1.12 - 0.075, 0.63]); c.fill(); } person(c); break;
    case 'closed': disc(c, 1, WHITE); disc(c, 0.96, RED); disc(c, 0.71, WHITE); break;
    case 'round': disc(c, 1, WHITE); disc(c, 0.95, BLUE); c.strokeStyle = WHITE; c.fillStyle = WHITE; c.lineWidth = 0.19;
      // Three arrows one behind the other, against the clock.
      for (const k of [0, 1, 2]) { c.save(); c.rotate((k * Math.PI * 2) / 3); c.beginPath(); c.arc(0, 0, 0.52, 1.5, -0.05, true); c.stroke(); c.translate(0.52 * Math.cos(-0.05), 0.52 * Math.sin(-0.05)); c.rotate(-0.12); poly(c, [-0.27, 0.05, 0.27, 0.05, 0, -0.38]); c.fill(); c.restore(); }
      break;
    case 'rail': for (const k of [1, -1]) { c.save(); c.rotate((k * Math.PI) / 5); plate(c, -1.08, -0.2, 2.16, 0.4, 0.03, '#3a3d44'); c.restore(); }
      for (const k of [1, -1]) { c.save(); c.rotate((k * Math.PI) / 5); plate(c, -1.05, -0.17, 2.1, 0.34, 0.02, WHITE); c.fillStyle = RED; c.fillRect(-1.05, -0.17, 0.42, 0.34); c.fillRect(0.63, -0.17, 0.42, 0.34); c.restore(); }
      break;
    case 'siren': plate(c, -0.98, -0.98, 1.96, 1.96, 0.24, '#26313f'); c.fillStyle = '#4db2ff'; for (const a of [-1.15, -0.57, 0, 0.57, 1.15]) { c.save(); c.translate(0, -0.2); c.rotate(a); c.fillRect(-0.05, -0.68, 0.1, 0.24); c.restore(); }
      plate(c, -0.26, -0.46, 0.52, 0.4, 0.2, '#2f9bff'); plate(c, -0.76, -0.1, 1.5, 0.72, 0.12, WHITE); plate(c, 0.36, 0, 0.32, 0.28, 0.05, '#bfe4fb'); c.fillStyle = RED; c.fillRect(-0.76, 0.34, 1.5, 0.11); c.fillRect(-0.36, -0.03, 0.11, 0.32); c.fillRect(-0.465, 0.075, 0.32, 0.11);
      for (const x of [-0.42, 0.42]) { c.beginPath(); c.arc(x, 0.64, 0.17, 0, 7); c.fillStyle = BLACK; c.fill(); c.beginPath(); c.arc(x, 0.64, 0.07, 0, 7); c.fillStyle = '#aab2bd'; c.fill(); }
      break;
    case 'right': case 'left': scene(c, id === 'left'); break;
  }
  c.restore();
}
