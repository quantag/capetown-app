// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Effect, Item, Kind } from '../lib/games/homeguard';
import { darker, lighter, mix } from './paint';
import trainUrl from '../assets/homeguard/train.webp';

/**
 * The figures and things of Home Guard: the boy, four kinds of burglars and the twelve things for traps, all drawn
 * by code in the manner of the house (dark line, soft light from above). Units are the points of the house picture.
 */
type C = CanvasRenderingContext2D;
export const LINE = '#2a1719';
const TAU = Math.PI * 2;
export const picture = (url: string) => { const i = new Image(); i.src = url; return i; };
let train: HTMLImageElement | undefined;
export const trainPicture = () => (train ??= picture(trainUrl));

/** A shape with the dark line and light from above. */
function shape(c: C, colour: string, y0: number, y1: number, path: () => void, line = 3.4, low = darker(colour, 0.26)) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, lighter(colour, 0.2)); g.addColorStop(0.45, colour); g.addColorStop(1, low);
  c.beginPath(); path(); c.lineJoin = 'round'; c.strokeStyle = LINE; c.lineWidth = line * 2; c.stroke(); c.fillStyle = g; c.fill();
}
function limb(c: C, pts: [number, number, number, number, number, number], w: number, colour: string) {
  const go = () => { c.beginPath(); c.moveTo(pts[0], pts[1]); c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); c.stroke(); };
  c.lineCap = 'round'; c.strokeStyle = LINE; c.lineWidth = w + 6; go(); c.strokeStyle = colour; c.lineWidth = w; go();
  c.save(); c.translate(-w * 0.16, -w * 0.18); c.strokeStyle = lighter(colour, 0.22); c.lineWidth = w * 0.3; go(); c.restore(); c.lineCap = 'butt';
}
const dot = (c: C, x: number, y: number, r: number, colour: string, line = 3) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = colour; c.strokeStyle = LINE; c.lineWidth = line * 2; c.stroke(); c.fill(); };

export interface Look {
  /** Where he faces. */
  dx: number; dy: number;
  moving: boolean; t: number; run?: boolean;
  pose?: 'reach' | 'fall' | 'stuck' | 'dizzy' | 'scared' | 'flap' | 'tangled' | 'laugh' | 'panic' | 'cheer' | 'creep' | 'soaked' | 'push';
  /** 0..1 through the pose. */
  at?: number;
  sack?: boolean; wear?: Effect[]; faint?: boolean;
}
interface Who { skin: string; top: string; stripes?: string; trousers: string; shoes: string; hat?: string; hair?: string; size: number; wide: number; mask?: boolean; pompon?: boolean; stubble?: boolean }
export const WHO: Record<Kind | 'boy', Who> = {
  boy: { skin: '#f6c39b', top: '#d9343a', stripes: '#fbeadb', trousers: '#2f62a8', shoes: '#eba42b', hair: '#4a2c24', size: 0.98, wide: 1 },
  lanky: { skin: '#eeb48e', top: '#4b474d', trousers: '#6b4a35', shoes: '#3a2a26', hat: '#8d4a2b', size: 1.1, wide: 0.98, stubble: true, pompon: true },
  stout: { skin: '#f2bb93', top: '#7f9440', trousers: '#384863', shoes: '#4c3327', hat: '#3c4048', size: 1.02, wide: 1.2, stubble: true, pompon: true },
  big: { skin: '#e3a27c', top: '#8c3b34', trousers: '#3f3a45', shoes: '#2f2526', hat: '#2f5a63', size: 1.3, wide: 1.3, stubble: true },
  sneak: { skin: '#f3c6a5', top: '#5b4a86', trousers: '#2c2a3c', shoes: '#1f1d29', hat: '#29273a', size: 1.02, wide: 0.86, mask: true },
};

/** A person with his feet at (0, 0) of the current drawing. */
export function person(c: C, id: Kind | 'boy', k: Look) {
  const w = WHO[id], boy = id === 'boy', pose = k.pose, at = k.at ?? 0, t = k.t;
  const side = Math.abs(k.dx) > Math.abs(k.dy) * 0.85, back = !side && k.dy < 0, flip = side && k.dx < 0;
  const rate = k.run ? 15 : 10.5, s = k.moving ? Math.sin(t * rate) : 0, bob = k.moving ? Math.abs(Math.cos(t * rate)) * 3.4 : Math.sin(t * 2.4) * 0.7;
  c.save();
  c.scale(w.size, w.size);
  // The shadow stays on the floor whatever he does.
  c.fillStyle = 'rgba(38,16,14,.32)'; c.beginPath(); c.ellipse(4, 0, pose === 'fall' ? 44 : 27 * w.wide, pose === 'fall' ? 12 : 9.5, 0, 0, TAU); c.fill();
  if (pose === 'fall') { const up = Math.min(1, at / 0.16), a = up * -1.5, hop = Math.sin(Math.min(1, at / 0.22) * Math.PI) * 30; c.translate(up * (flip ? -20 : 20), -hop - 9 * up); c.rotate(flip ? -a : a); }
  if (pose === 'scared') c.translate(Math.sin(t * 50) * 1.6, -Math.sin(Math.min(1, at / 0.3) * Math.PI) * 34);
  if (pose === 'dizzy') c.rotate(Math.sin(t * 7) * 0.1);
  if (pose === 'stuck') c.rotate(Math.sin(t * 9) * 0.09);
  if (flip) c.scale(-1, 1);
  const lean = side ? (k.run ? 0.17 : pose === 'creep' ? 0.1 : pose === 'push' ? 0.2 : k.moving ? 0.07 : 0) : 0;
  const ww = w.wide, hip = -31, chest = -60 - bob, hx = side ? 3 + lean * 40 : 0, hy = -83 - bob;
  const arms = pose === 'panic' || pose === 'scared' || pose === 'cheer';

  // The sack, behind him when he comes towards us or goes sideways.
  const sack = () => { const sx = side ? -26 * ww : 14, sy = -52 - bob; shape(c, '#c79a62', sy - 26, sy + 28, () => { c.moveTo(sx - 4, sy - 25); c.bezierCurveTo(sx - 34, sy - 14, sx - 34, sy + 27, sx - 2, sy + 28); c.bezierCurveTo(sx + 28, sy + 28, sx + 27, sy - 12, sx + 5, sy - 25); c.quadraticCurveTo(sx + 12, sy - 35, sx + 1, sy - 34); c.quadraticCurveTo(sx - 12, sy - 36, sx - 4, sy - 25); }); c.strokeStyle = '#8a5c2f'; c.lineWidth = 3; c.beginPath(); c.moveTo(sx - 6, sy - 24); c.lineTo(sx + 7, sy - 24); c.stroke(); };
  if (k.sack && !back) sack();

  // Legs.
  const kick = pose === 'fall' ? Math.sin(t * 13) * 7 : 0;
  const leg = (q: number, front: boolean) => {
    const sw = s * q;
    if (side) {
      const fx = sw * 17 + (pose === 'fall' ? q * 6 : 0) + (k.moving ? 0 : q * 4), fy = -5 - Math.max(0, -Math.cos(t * rate) * q) * (k.moving ? 8 : 0) + kick * q;
      limb(c, [q * 3 + lean * 6, hip, (q * 3 + fx) / 2 + 5, -18, fx, fy - 5], 11.5 * Math.sqrt(ww), front ? w.trousers : darker(w.trousers, 0.18));
      shape(c, w.shoes, fy - 8, fy + 5, () => c.roundRect(fx - 8, fy - 7, 22, 12, 6), 2.6);
      if (boy) { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(fx - 7, fy + 2, 20, 3, 1.5); c.fill(); }
    } else {
      const lift = Math.max(0, sw) * 9, fx = q * 9.5 * ww;
      limb(c, [q * 8 * ww, hip, q * 9 * ww, -18, fx, -9 - lift + kick * q], 12 * Math.sqrt(ww), w.trousers);
      shape(c, w.shoes, -12 - lift, 3 - lift, () => c.roundRect(fx - 9, -10 - lift + kick * q, 18, 12, 6), 2.6);
      if (boy) { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(fx - 7, -1.5 - lift + kick * q, 14, 3, 1.5); c.fill(); }
    }
  };
  leg(-1, false); leg(1, true);

  // Arms: behind the body first, in front of it later.
  const sh = 17 * ww;
  const arm = (q: number) => {
    let hxx: number, hyy: number, ex: number, ey: number; const y0 = chest + 6;
    if (side) {
      const x0 = q * 3 + lean * 30;
      if (arms) { hxx = x0 + q * 12 + 6; hyy = chest - 34 + Math.sin(t * 22 + q) * 6; ex = x0 + 14; ey = chest - 8; }
      else if (pose === 'reach' || pose === 'push' || pose === 'creep') { const r = pose === 'creep' ? 24 : 29; hxx = x0 + r; hyy = chest + 8 + (pose === 'reach' ? Math.sin(t * 16 + q * 1.6) * 6 : q * 3 + Math.sin(t * 5 + q) * 2); ex = x0 + 10; ey = chest + 20; }
      else if (k.sack) { hxx = x0 - 12; hyy = chest + 2; ex = x0 + 16; ey = chest + 14; }
      else if (pose === 'flap') { hxx = x0 + q * 26; hyy = chest + 4 + Math.sin(t * 24) * 18; ex = x0 + q * 14; ey = chest + 2; }
      else if (pose === 'laugh') { hxx = x0 + 14; hyy = chest + 22; ex = x0 + 18; ey = chest + 12; }
      else { const sw = -s * q; hxx = x0 + sw * (k.run ? 21 : 14) + 3; hyy = chest + (k.run ? 15 : 24) - Math.abs(sw) * 3; ex = x0 + sw * 6 - 4; ey = chest + 18; }
    } else {
      const x0 = q * sh;
      if (arms) { hxx = q * (sh + 14); hyy = chest - 30 + Math.sin(t * 22 + q) * 6; ex = q * (sh + 15); ey = chest - 4; }
      else if (pose === 'flap') { hxx = q * (sh + 24); hyy = chest + 6 + Math.sin(t * 24) * 20; ex = q * (sh + 14); ey = chest + 2; }
      else if (pose === 'reach' || pose === 'push') { hxx = q * (sh - 5); hyy = chest + (back ? -6 : 16) + Math.sin(t * 16 + q * 1.6) * 5; ex = q * (sh + 9); ey = chest + 10; }
      else if (pose === 'creep') { hxx = q * (sh + 1); hyy = chest + 8 + Math.sin(t * 5 + q) * 3; ex = q * (sh + 9); ey = chest + 15; }
      else if (pose === 'laugh') { hxx = q * 7; hyy = chest + 22; ex = q * (sh + 9); ey = chest + 18; }
      else { hxx = q * (sh + 5); hyy = chest + 25 + s * q * 7; ex = q * (sh + 7); ey = chest + 14; }
      if (x0 === 0) return;
    }
    const x0 = side ? q * 3 + lean * 30 : q * sh * 0.9;
    limb(c, [x0, y0, ex, ey, hxx, hyy], 10.5, w.top);
    if (w.stripes && !arms) { c.save(); c.strokeStyle = w.stripes; c.lineWidth = 3.2; const mx = (x0 + 2 * ex + hxx) / 4, my = (y0 + 2 * ey + hyy) / 4, a = Math.atan2(hyy - y0, hxx - x0) + Math.PI / 2; c.beginPath(); c.moveTo(mx - Math.cos(a) * 5, my - Math.sin(a) * 5); c.lineTo(mx + Math.cos(a) * 5, my + Math.sin(a) * 5); c.stroke(); c.restore(); }
    dot(c, hxx, hyy, 6.6, boy ? w.skin : '#2d2a30', 2.7);
  };
  if (side) arm(-1); else if (back) { arm(-1); arm(1); }

  // The body.
  const bx = side ? lean * 18 : 0, bw = (side ? 15 : 18) * ww;
  const torso = () => { c.moveTo(bx - bw + 4 + lean * 14, chest - 3); c.quadraticCurveTo(bx + lean * 14, chest - 8, bx + bw - 4 + lean * 14, chest - 3); c.quadraticCurveTo(bx + bw + 5, chest + 14, bx + bw + (id === 'stout' || id === 'big' ? 3 : 0), hip + 1); c.quadraticCurveTo(bx, hip + 7, bx - bw - (id === 'stout' || id === 'big' ? 3 : 0), hip + 1); c.quadraticCurveTo(bx - bw - 4, chest + 14, bx - bw + 4 + lean * 14, chest - 3); c.closePath(); };
  shape(c, w.top, chest - 6, hip + 6, torso);
  if (w.stripes) { c.save(); c.beginPath(); torso(); c.clip(); c.strokeStyle = w.stripes; c.lineWidth = 4.4; for (let i = 0; i < 3; i++) { const y = chest + 6 + i * 10; c.beginPath(); c.moveTo(bx - bw - 8, y + 1); c.quadraticCurveTo(bx, y + 5, bx + bw + 8, y + 1); c.stroke(); } c.restore(); }
  else if (!back) { c.strokeStyle = darker(w.top, 0.4); c.lineWidth = 2.2; c.beginPath(); c.moveTo(bx + (side ? 9 : 0) + lean * 12, chest - 1); c.lineTo(bx + (side ? 9 : 0), hip + 3); c.stroke(); }
  if (k.wear?.includes('feathers')) for (let i = 0; i < 9; i++) feather(c, bx - bw + (i * 11.3) % (bw * 2), chest + 2 + (i * 17) % 26, 1 + i, 0.8);
  if (k.sack && back) sack();

  // The head.
  c.save(); c.translate(hx, hy); if (pose === 'laugh') c.rotate(Math.sin(t * 16) * 0.07 - 0.1); if (pose === 'dizzy') c.rotate(Math.sin(t * 6 + 1) * 0.16);
  head(c, id, side ? 'side' : back ? 'back' : 'front', k);
  c.restore();

  if (side) arm(1); else if (!back) { arm(-1); arm(1); }
  if (pose === 'tangled' || k.wear?.includes('tangle')) {
    const n = pose === 'tangled' ? 4 : 2; c.strokeStyle = '#1f5a35'; c.lineWidth = 3;
    for (let i = 0; i < n; i++) { const y = chest + 4 + i * 11; c.beginPath(); c.moveTo(-bw - 9, y); c.quadraticCurveTo(0, y + 12, bw + 9, y - 3); c.stroke(); for (let j = 0; j < 4; j++) { const f = (j + 0.5) / 4; bulb(c, -bw - 9 + (bw * 2 + 18) * f, y + 4 + Math.sin(f * Math.PI) * 3, (i + j) % 4, t); } }
  }
  if (pose === 'stuck' || k.wear?.includes('stuck')) { c.fillStyle = '#e8f3c4'; c.strokeStyle = LINE; c.lineWidth = 2.4; c.beginPath(); c.ellipse(0, 1, pose === 'stuck' ? 30 : 13, pose === 'stuck' ? 8 : 5, 0, 0, TAU); c.fill(); c.stroke(); }
  c.restore();
}
const BULBS = ['#ffd84a', '#ff5a5a', '#5ad1ff', '#7bea6a'];
function bulb(c: C, x: number, y: number, i: number, t: number) { const on = Math.sin(t * 7 + i * 2 + x) > -0.3; c.fillStyle = on ? BULBS[i] : darker(BULBS[i], 0.4); c.beginPath(); c.arc(x, y, 3.4, 0, TAU); c.fill(); if (on) { c.save(); c.globalAlpha = 0.35; c.beginPath(); c.arc(x, y, 7, 0, TAU); c.fill(); c.restore(); } }
export function feather(c: C, x: number, y: number, seed: number, s = 1) { c.save(); c.translate(x, y); c.rotate(seed * 1.9); c.scale(s, s); c.fillStyle = '#fffdf6'; c.strokeStyle = '#a39a90'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 0, 8, 3.4, 0, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-8, 0); c.lineTo(9, 0); c.stroke(); c.restore(); }

function eyes(c: C, x: number, y: number, r: number, lx: number, shut: boolean, wide: boolean) {
  const q = wide ? 1.35 : 1;
  if (shut) { c.strokeStyle = LINE; c.lineWidth = 2.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - r, y + 1); c.quadraticCurveTo(x, y - r, x + r, y + 1); c.stroke(); c.lineCap = 'butt'; return; }
  c.fillStyle = '#fff'; c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, r * q, r * 1.15 * q, 0, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#20130f'; c.beginPath(); c.arc(x + lx * r * 0.35, y + r * 0.12, r * (wide ? 0.42 : 0.58), 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x + lx * r * 0.35 - r * 0.2, y - r * 0.15, r * 0.2, 0, TAU); c.fill();
}
/** A head with its middle at (0, 0). `view` is where we see it from. */
export function head(c: C, id: Kind | 'boy', view: 'front' | 'side' | 'back', k: Pick<Look, 't' | 'pose' | 'wear' | 'at'>) {
  const w = WHO[id], pose = k.pose, t = k.t, back = view === 'back', side = view === 'side';
  const wide = pose === 'scared' || pose === 'panic' || pose === 'fall', shut = pose === 'laugh' || (t * 0.9 + w.size * 7) % 3.4 < 0.1;
  // Ears.
  if (!side) { dot(c, -24, 3, 5.4, w.skin, 2.6); dot(c, 24, 3, 5.4, w.skin, 2.6); }
  shape(c, w.skin, -24, 24, () => c.ellipse(side ? 2 : 0, 1, 24, 23, 0, 0, TAU), 3.4, mix(w.skin, '#e2754c', 0.26));
  if (!back) {
    const f = side ? 1 : 0;
    // Cheeks, eyes, nose, mouth.
    c.fillStyle = 'rgba(236,98,78,.3)'; c.beginPath(); c.arc(side ? 9 : -13, 10, 4.6, 0, TAU); if (!side) c.arc(13, 10, 4.6, 0, TAU); c.fill();
    if (w.stubble) { c.fillStyle = 'rgba(70,45,45,.3)'; c.beginPath(); c.ellipse(side ? 11 : 0, 15, side ? 13 : 15, 8, 0, 0, TAU); c.fill(); }
    if (w.mask) { c.fillStyle = '#1c1a26'; c.beginPath(); c.roundRect(side ? -4 : -22, -8, side ? 30 : 44, 14, 7); c.fill(); }
    if (side) { eyes(c, 15, -1, 5.4, 0.8, shut, wide); if (id === 'boy') eyes(c, 3, -1, 0, 0, false, false); }
    else { eyes(c, -9, -1, 5.6, 0, shut, wide); eyes(c, 9, -1, 5.6, 0, shut, wide); }
    if (id === 'boy') {
      c.strokeStyle = '#1d1414'; c.lineWidth = 3; c.beginPath();
      if (side) { c.ellipse(15, -0.5, 8.4, 9, 0, 0, TAU); c.moveTo(6.6, -1); c.lineTo(-12, -3); } else { c.arc(-9.6, -0.5, 8.6, 0, TAU); c.moveTo(18.2, -0.5); c.arc(9.6, -0.5, 8.6, 0, TAU); c.moveTo(-1.4, -1.5); c.lineTo(1.4, -1.5); }
      c.stroke();
    } else {
      c.strokeStyle = LINE; c.lineWidth = 3.2; c.lineCap = 'round'; c.beginPath(); const up = wide ? -5 : 0, tilt = wide ? -3 : 3;
      if (side) { c.moveTo(8, -9 + up - tilt * 0.3); c.lineTo(21, -8 + up + tilt * 0.6); } else { c.moveTo(-16, -9 + up - tilt); c.lineTo(-4, -8 + up + tilt * 0.5); c.moveTo(16, -9 + up - tilt); c.lineTo(4, -8 + up + tilt * 0.5); }
      c.stroke(); c.lineCap = 'butt';
    }
    // Nose.
    const nr = id === 'boy' ? 3 : id === 'big' ? 6.4 : 5; c.fillStyle = darker(w.skin, 0.1); c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); if (side) c.arc(25, 5, nr, -1.9, 1.9); else c.arc(0, 6, nr, 0, TAU); c.fill(); if (side || id !== 'boy') c.stroke();
    // Mouth.
    const mx = f * 16; c.lineWidth = 2.6; c.strokeStyle = LINE; c.lineCap = 'round';
    if (wide) { c.fillStyle = '#5a1616'; c.beginPath(); c.ellipse(mx, 16, side ? 4 : 6, 6, 0, 0, TAU); c.fill(); c.stroke(); }
    else if (pose === 'laugh' || pose === 'cheer') { c.fillStyle = '#6a1b1b'; c.beginPath(); c.moveTo(mx - 7, 12); c.quadraticCurveTo(mx, 25, mx + 6, 12); c.closePath(); c.fill(); c.stroke(); }
    else if (pose === 'dizzy' || pose === 'stuck' || pose === 'tangled' || pose === 'soaked' || pose === 'flap') { c.beginPath(); c.moveTo(mx - 6, 16); c.quadraticCurveTo(mx - 3, 12, mx, 16); c.quadraticCurveTo(mx + 3, 19, mx + 6, 15); c.stroke(); }
    else { c.beginPath(); c.moveTo(mx - 5, 13.5); c.quadraticCurveTo(mx, id === 'boy' ? 18 : 16, mx + 5, 13); c.stroke(); }
    c.lineCap = 'butt';
  }
  if (w.hair) {
    const wind = Math.sin(t * 9) * 1.2;
    shape(c, w.hair, -34, back ? 18 : 2, () => {
      c.moveTo(-26, back ? 12 : side ? 8 : 0); c.quadraticCurveTo(-34, -4, -28, -12); c.lineTo(-35 + wind, -16); c.quadraticCurveTo(-27, -21, -25, -24); c.lineTo(-27 + wind, -33); c.quadraticCurveTo(-16, -32, -13, -32); c.lineTo(-8 + wind, -41); c.quadraticCurveTo(-2, -35, 3, -34); c.lineTo(14 + wind, -40); c.quadraticCurveTo(14, -33, 17, -30); c.lineTo(28 + wind, -31); c.quadraticCurveTo(24, -24, 26, -20); c.lineTo(33 + wind, -14);
      if (back) { c.quadraticCurveTo(29, -8, 27, 12); c.quadraticCurveTo(16, 22, 0, 20); c.quadraticCurveTo(-16, 22, -26, 12); }
      else if (side) { c.quadraticCurveTo(27, -12, 24, -9); c.lineTo(17, -15); c.lineTo(11, -9); c.lineTo(2, -14); c.quadraticCurveTo(0, -2, -3, 4); c.quadraticCurveTo(-10, 16, -18, 17); c.quadraticCurveTo(-24, 14, -26, 8); }
      else { c.quadraticCurveTo(27, -8, 25, 0); c.lineTo(20, -12); c.lineTo(11, -8); c.lineTo(5, -15); c.lineTo(-4, -8); c.lineTo(-11, -14); c.lineTo(-20, -9); c.lineTo(-26, 0); }
      c.closePath();
    });
    c.strokeStyle = lighter(w.hair, 0.22); c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-14, -26); c.quadraticCurveTo(-20, -20, -21, -13); c.moveTo(-3, -29); c.quadraticCurveTo(-8, -24, -9, -18); c.stroke(); c.lineCap = 'butt';
  }
  if (w.hat && !k.wear?.includes('soak')) {
    if (w.pompon) dot(c, side ? -2 : 0, -31, 6.5, lighter(w.hat, 0.12), 2.8);
    const low = back ? 4 : -8;
    shape(c, w.hat, -32, low, () => { c.moveTo(-26, low - 3); c.bezierCurveTo(-28, -38, 28, -38, 26, low - 3); c.closePath(); });
    c.strokeStyle = darker(w.hat, 0.3); c.lineWidth = 2; c.beginPath(); for (const x of [-15, -5, 5, 15]) { c.moveTo(x * 0.55, -28); c.quadraticCurveTo(x * 1.15, -20, x * 1.2, low - 5); } c.stroke();
    shape(c, lighter(w.hat, 0.08), low - 8, low + 3, () => c.roundRect(-28, low - 8, 56, 11, 5.5), 2.8);
    c.strokeStyle = darker(w.hat, 0.28); c.lineWidth = 1.8; c.beginPath(); for (let x = -21; x <= 21; x += 7) { c.moveTo(x, low - 6); c.lineTo(x, low + 1); } c.stroke();
  }
  if (k.wear?.includes('soak')) { c.save(); c.translate(0, -17); c.rotate(-0.12); shape(c, '#9fb4c6', -22, 12, () => { c.moveTo(-20, -22); c.lineTo(20, -22); c.lineTo(28, 12); c.lineTo(-28, 12); c.closePath(); }); c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 4; c.beginPath(); c.moveTo(-13, -16); c.lineTo(-18, 6); c.stroke(); c.strokeStyle = LINE; c.lineWidth = 2.4; c.beginPath(); c.arc(0, 11, 26, 0.15, Math.PI - 0.15); c.stroke(); c.restore(); }
  if (k.wear?.includes('bonk') && !k.wear.includes('soak')) { dot(c, 11, -33, 7.5, '#f08a86', 2.6); c.strokeStyle = '#fff6e6'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(7, -36); c.lineTo(15, -31); c.moveTo(14, -37); c.lineTo(8, -30); c.stroke(); }
  if (k.wear?.includes('feathers')) { feather(c, -16, -22, 2, 1.1); feather(c, 14, -26, 5, 1.1); feather(c, 2, 20, 8, 0.8); }
}

/** A thing for traps, about 48 wide, with its middle at (0, 0). */
export function thing(c: C, id: Item, t = 0) {
  const st = (colour: string, lw: number) => { c.strokeStyle = colour; c.lineWidth = lw; };
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (id === 'rope') {
    for (const r of [17, 10.5]) { c.beginPath(); c.ellipse(0, 2, r + 2, r * 0.82 + 2, 0, 0, TAU); st(LINE, 11); c.stroke(); st('#d3a05c', 6.6); c.stroke(); st('#a8763a', 1.6); for (let a = 0; a < TAU; a += 0.42) { c.beginPath(); c.moveTo(Math.cos(a) * (r - 0.6), 2 + Math.sin(a) * (r * 0.82 - 0.6)); c.lineTo(Math.cos(a + 0.2) * (r + 4.6), 2 + Math.sin(a + 0.2) * (r * 0.82 + 4.6)); c.stroke(); } }
    limb(c, [14, 11, 21, 15, 22, 21], 6, '#d3a05c');
  } else if (id === 'bucket') {
    c.beginPath(); c.arc(0, -11, 19, Math.PI * 1.05, Math.PI * 1.95); st(LINE, 7); c.stroke(); st('#dfe6ec', 3); c.stroke();
    shape(c, '#7fa3c4', -14, 22, () => { c.moveTo(-20, -11); c.lineTo(20, -11); c.lineTo(14, 21); c.quadraticCurveTo(0, 25, -14, 21); c.closePath(); });
    c.beginPath(); c.ellipse(0, -11, 20, 6.5, 0, 0, TAU); c.fillStyle = '#4db4ea'; c.fill(); st(LINE, 3); c.stroke(); st('#c9efff', 2.4); c.beginPath(); c.ellipse(-3, -11.500, 10, 2.6, 0, Math.PI, TAU); c.stroke(); st('rgba(255,255,255,.55)', 4); c.beginPath(); c.moveTo(-12, -1); c.lineTo(-9, 15); c.stroke();
  } else if (id === 'marbles') {
    const m: [number, number, number, string][] = [[-13, 6, 8, '#3f9be0'], [3, 11, 8.5, '#e2553f'], [16, 3, 7.5, '#4fb457'], [-3, -5, 8, '#f0b42e'], [11, -11, 6.5, '#a463d6'], [-15, -10, 6, '#ef7fae']];
    for (const [x, y, r, col] of m) { dot(c, x, y, r, col, 2.4); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.4, r * 0.28, 0, TAU); c.fill(); st('rgba(255,255,255,.45)', 1.8); c.beginPath(); c.arc(x, y, r * 0.55, 0.3, 1.9); c.stroke(); }
  } else if (id === 'glue') {
    shape(c, '#f6f3ea', -10, 22, () => c.roundRect(-13, -9, 26, 31, 6)); shape(c, '#e8622e', -22, -8, () => { c.moveTo(-4, -21); c.lineTo(4, -21); c.lineTo(10, -9); c.lineTo(-10, -9); c.closePath(); }, 3);
    c.fillStyle = '#e8622e'; c.fillRect(-13, 0, 26, 12); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 6, 4.4, 0, TAU); c.fill(); shape(c, '#eef6cf', 14, 24, () => c.ellipse(14, 19, 8, 4.6, 0, 0, TAU), 2.4);
  } else if (id === 'pillow') {
    shape(c, '#f7efe2', -16, 18, () => { c.moveTo(-23, -14); c.quadraticCurveTo(0, -9, 23, -14); c.quadraticCurveTo(18, 2, 23, 17); c.quadraticCurveTo(0, 12, -23, 17); c.quadraticCurveTo(-18, 2, -23, -14); c.closePath(); });
    st('#d9c6ae', 2.4); c.beginPath(); c.moveTo(-14, -7); c.quadraticCurveTo(-8, -3, -7, 2); c.moveTo(14, 9); c.quadraticCurveTo(9, 6, 7, 2); c.stroke(); feather(c, 17, -18, 3, 0.9);
  } else if (id === 'skate') {
    c.rotate(-0.16); for (const x of [-13, 13]) { dot(c, x, 11, 6, '#f4e3c0', 2.6); dot(c, x, 11, 1.6, '#8a7a60', 0.5); }
    shape(c, '#2fae9b', -4, 6, () => { c.moveTo(-26, -7); c.quadraticCurveTo(-20, 0, -14, 0); c.lineTo(14, 0); c.quadraticCurveTo(20, 0, 26, -7); c.lineTo(28, -2); c.quadraticCurveTo(22, 7, 14, 7); c.lineTo(-14, 7); c.quadraticCurveTo(-22, 7, -28, -2); c.closePath(); }); st('#ffe07a', 2.6); c.beginPath(); c.moveTo(-8, 3.5); c.lineTo(8, 3.5); c.stroke();
  } else if (id === 'soap') {
    shape(c, '#f29ac0', -6, 16, () => c.roundRect(-20, -5, 40, 21, 9)); st('#fbd0e2', 3); c.beginPath(); c.roundRect(-13, 1, 26, 9, 4.5); c.stroke();
    for (const [x, y, r] of [[-12, -13, 6], [2, -17, 8], [14, -11, 5]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = 'rgba(214,242,255,.85)'; c.fill(); st('#5b86a6', 2); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.35, r * 0.24, 0, TAU); c.fill(); }
  } else if (id === 'pan') {
    limb(c, [8, 8, 15, 15, 21, 21], 6.5, '#a8623a'); shape(c, '#4a4d57', -21, 16, () => c.ellipse(-4, -3, 19, 18, 0, 0, TAU)); c.beginPath(); c.ellipse(-4, -3, 13.5, 12.5, 0, 0, TAU); c.fillStyle = '#2f3139'; c.fill(); st('rgba(255,255,255,.35)', 3); c.beginPath(); c.arc(-4, -3, 9, 3.4, 4.6); c.stroke();
  } else if (id === 'train') {
    const p = trainPicture(); if (p.complete && p.naturalWidth) c.drawImage(p, -29, -18, 58, 58 * p.naturalHeight / p.naturalWidth);
  } else if (id === 'fan') {
    limb(c, [0, 6, 0, 12, 0, 19], 6, '#8fa0ae'); shape(c, '#6f8496', 15, 23, () => c.roundRect(-13, 16, 26, 7, 3.5), 2.8);
    c.beginPath(); c.arc(0, -5, 18, 0, TAU); c.fillStyle = 'rgba(224,240,250,.9)'; c.fill(); st(LINE, 7); c.stroke(); st('#aebcc8', 3); c.stroke();
    c.save(); c.translate(0, -5); c.rotate(t * 14); for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.fillStyle = '#3f8fc9'; c.beginPath(); c.ellipse(0, -8.500, 4.600, 7.500, 0.4, 0, TAU); c.fill(); } c.restore(); dot(c, 0, -5, 3.4, '#f0b42e', 1.6);
  } else if (id === 'lights') {
    const p = () => { c.beginPath(); c.moveTo(-23, -10); c.bezierCurveTo(-10, 16, -4, -18, 4, 2); c.bezierCurveTo(10, 18, 18, 4, 23, -12); }; p(); st(LINE, 6.5); c.stroke(); st('#2f8a4d', 3); c.stroke();
    [[-19, -1], [-10, 5], [-1, -3], [7, 11], [16, 5], [22, -7]].forEach(([x, y], i) => { c.strokeStyle = LINE; c.lineWidth = 3; c.beginPath(); c.arc(x, y + 3, 4.2, 0, TAU); c.stroke(); bulb(c, x, y + 3, i % 4, t); });
  } else {
    limb(c, [10, -11, 14, -19, 18, -24], 2.4, '#c7d0d8'); shape(c, '#d9563f', -12, 17, () => c.roundRect(-23, -11, 46, 28, 6)); dot(c, -10, 3, 8.5, '#3a2b2b', 1.6); st('#7a6358', 1.6); for (const r of [3, 6]) { c.beginPath(); c.arc(-10, 3, r, 0, TAU); c.stroke(); }
    c.fillStyle = '#ffeab0'; c.beginPath(); c.roundRect(4, -5, 14, 8, 2); c.fill(); st('#c23b2a', 1.8); c.beginPath(); c.moveTo(12, -4); c.lineTo(12, 2); c.stroke(); dot(c, 7, 10, 2.6, '#ffe07a', 1.2); dot(c, 15, 10, 2.6, '#ffe07a', 1.2);
  }
  c.restore();
}

const urls = new Map<string, string>();
/** A thing as a picture for the bag and the notebook. */
export function thingURL(id: Item): string {
  let u = urls.get(id);
  if (!u) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 144; const c = cv.getContext('2d')!; c.translate(72, 72); c.scale(2.35, 2.35); thing(c, id, 0.3); u = cv.toDataURL();
    // The train is a picture of its own: until it is there, its drawing is not kept.
    if (id === 'train' && !(trainPicture().complete && trainPicture().naturalWidth)) return u;
    urls.set(id, u);
  }
  return u;
}
