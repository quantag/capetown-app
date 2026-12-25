// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { eye, mouth, type Mood } from './cast';
import { darker, lighter } from './paint';
import { COLOURS } from '../lib/games/ahoy';

const INK = '#1d2430', GOLD = '#f2c14e', TAU = Math.PI * 2;
/**
 * The four pirates of Ahoy. Red: the captain, a big beard, a feather and a parrot. Blue: a head scarf, an earring and
 * a thin moustache. Green: a tall hat and a ginger beard in two plaits. Yellow: the old one, a grey beard and a monocle.
 */
const CREW = [
  { wide: 9, skin: '#f3c9a0', hair: '#a4431f', hat: 'three', beard: 'big', eye: 'patch', parrot: '#4fb848' },
  { wide: 7.8, skin: '#e2a877', hair: '#2c2a33', hat: 'scarf', beard: 'thin', eye: 'both', parrot: '' },
  { wide: 8.2, skin: '#f7d9b4', hair: '#e08a2c', hat: 'tall', beard: 'plaits', eye: 'patch', parrot: '' },
  { wide: 9.6, skin: '#c98f62', hair: '#d9dde4', hat: 'three', beard: 'grey', eye: 'glass', parrot: '#ef5a4a' },
] as const;

/** A pirate with the feet at (x, foot), `s` tall. `turn` is where he looks: 0 away from you, π straight at you. */
export function pirate(c: CanvasRenderingContext2D, clock: number, px: number, x: number, foot: number, s: number, n: number, turn: number, mood: Mood, up: boolean) {
  const w = CREW[n], u = s / 20, col = COLOURS[n], coat = darker(col, 0.28), front = -Math.cos(turn), sx = Math.sin(turn), t = clock + n * 1.3, br = 1 + 0.04 * Math.sin(t * 4), wide = w.wide * u;
  const cy = foot - 9 * u * br, lw = Math.max(px * 0.8, u * 1.1), back = front < 0.1;
  c.lineJoin = 'round'; c.lineCap = 'round';
  const ink = (k = 1) => { c.lineWidth = lw * k; c.strokeStyle = INK; c.stroke(); };
  const paint = (colour: string, k = 1) => { c.fillStyle = colour; c.fill(); if (k) ink(k); };
  const dot = (dx: number, y: number, r: number, colour: string, k = 0.6) => { c.beginPath(); c.arc(dx, y, r, 0, TAU); paint(colour, k); };

  // The sabre at the belt sticks out behind.
  c.beginPath(); c.moveTo(x + wide * 0.7, cy + u * 3); c.quadraticCurveTo(x + wide * 1.5, cy + u * 5, x + wide * 1.75, cy + u * 9.5); c.lineWidth = u * 1.9 + lw; c.strokeStyle = INK; c.stroke(); c.lineWidth = u * 1.7; c.strokeStyle = '#cdd5e0'; c.stroke();
  dot(x + wide * 0.8, cy + u * 3, u * 1.2, GOLD);
  // A wooden leg with rings, a boot with a turned-down top.
  c.lineWidth = u * 2.4 + lw; c.strokeStyle = INK; c.beginPath(); c.moveTo(x - u * 3.6, foot - u * 3.4); c.lineTo(x - u * 3.6, foot); c.stroke(); c.lineWidth = u * 2.2; c.strokeStyle = '#b57a42'; c.stroke();
  c.beginPath(); c.ellipse(x + u * 4, foot - u * 0.7, u * 3.2, u * 1.9, 0, 0, TAU); paint('#5a3a22', 0.8); c.beginPath(); c.ellipse(x + u * 3.4, foot - u * 2.4, u * 2.6, u * 1.1, 0, 0, TAU); paint('#7d5433', 0.7);

  // Arms in coat sleeves with golden cuffs: a hand, and a hook. Up when there is something to cheer about.
  for (const d of [-1, 1]) {
    const hx = x + d * (wide + u * 3.6), hy = cy + (up ? -u * 8 - Math.sin(t * 12) * u * 1.4 : u * 1.5);
    if (d > 0) { c.lineWidth = u * 1.3 + lw * 0.8; c.strokeStyle = INK; c.beginPath(); c.arc(hx + u * 1.2, hy - u * 2.4, u * 1.9, Math.PI * 0.6, Math.PI * 2.1); c.stroke(); c.lineWidth = u * 1.2; c.strokeStyle = '#d3dae4'; c.stroke(); } else dot(hx - u * 0.8, hy, u * 2, w.skin, 0.7);
    c.beginPath(); c.moveTo(x + d * wide * 0.75, cy + u * 0.6); c.lineTo(hx - d * u * 0.6, hy); c.lineWidth = u * 4; c.strokeStyle = INK; c.stroke(); c.lineWidth = u * 2.7; c.strokeStyle = coat; c.stroke();
    dot(hx - d * u * 0.5, hy, u * 1.35, GOLD, 0.6);
  }

  // The round body. In front the coat is open over a striped shirt; behind it is all coat, with a slit.
  const body = () => { c.beginPath(); c.ellipse(x, cy, wide, 9.4 * u * br, 0, 0, TAU); };
  body(); c.fillStyle = w.skin; c.fill(); c.save(); c.clip();
  const neck = cy + u * 1.4;
  c.fillStyle = '#fff'; c.fillRect(x - wide, neck, wide * 2, u * 10); c.fillStyle = col; for (const k of [0.4, 3.2, 6]) c.fillRect(x - wide, neck + u * k, wide * 2, u * 1.4);
  const lapel = (a: number, b: number) => { c.beginPath(); c.moveTo(a, neck - u); c.lineTo(b, neck - u); c.lineTo(b, foot); c.lineTo(a, foot); c.closePath(); paint(coat, 0.7); };
  if (back) {
    lapel(x - wide * 1.1, x + wide * 1.1);
    c.beginPath(); c.moveTo(x, cy + u * 5.4); c.lineTo(x, foot); ink(0.7);
    c.strokeStyle = GOLD; c.lineWidth = u * 0.7; c.beginPath(); c.moveTo(x - wide, neck + u * 0.2); c.quadraticCurveTo(x, neck + u * 1.8, x + wide, neck + u * 0.2); c.stroke();
  } else { const m = x + sx * wide * 0.45; lapel(x - wide * 1.1, m - wide * 0.42); lapel(m + wide * 0.42, x + wide * 1.1); }
  // The belt.
  c.fillStyle = '#4a3020'; c.fillRect(x - wide, cy + u * 4.1, wide * 2, u * 1.9); c.fillStyle = INK; c.fillRect(x - wide, cy + u * 4, wide * 2, lw * 0.35); c.fillRect(x - wide, cy + u * 6, wide * 2, lw * 0.35);
  if (!back) { c.beginPath(); c.rect(x + sx * wide * 0.45 - u * 1.5, cy + u * 3.8, u * 3, u * 2.5); c.lineWidth = u * 0.9; c.strokeStyle = GOLD; c.stroke(); } else for (const d of [-1, 1]) { c.fillStyle = GOLD; c.beginPath(); c.arc(x + d * u * 2.6, cy + u * 5, u * 0.7, 0, TAU); c.fill(); }
  // Hair from behind, with a light in it.
  if (back) { c.beginPath(); c.ellipse(x - sx * wide * 0.3, cy - u * 3, wide * 0.95, u * 5, 0, 0, TAU); paint(w.hair, 0.6); c.strokeStyle = lighter(w.hair, 0.22); c.lineWidth = u * 0.8; for (const d of [-0.45, 0, 0.45]) { c.beginPath(); c.moveTo(x + d * wide, cy - u * 5); c.quadraticCurveTo(x + d * wide * 1.3, cy - u * 1.6, x + d * wide * 1.1, cy + u * 0.8); c.stroke(); } }
  c.restore(); body(); ink();
  if (back) {
    // A pigtail with a bow.
    const sw = Math.sin(t * 3) * u * 0.9; c.beginPath(); c.moveTo(x - u * 1.7, cy + u * 1); c.quadraticCurveTo(x - u * 2 + sw, cy + u * 4, x + sw, cy + u * 6.6); c.quadraticCurveTo(x + u * 2 + sw, cy + u * 4, x + u * 1.7, cy + u); c.closePath(); paint(w.hair, 0.8);
    for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x, cy + u * 1.4); c.lineTo(x + d * u * 2.6, cy + u * 0.2); c.lineTo(x + d * u * 2.6, cy + u * 2.8); c.closePath(); paint(col, 0.7); }
  }
  // Golden shoulders.
  for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * wide * 0.86, cy - u * 0.4, u * 2.1, u * 1.2, d * 0.35, 0, TAU); paint(GOLD, 0.7); }

  if (front > -0.25) {
    const ox = x + sx * wide * 0.5, k = 0.6 + 0.4 * Math.max(0, front);
    // The beard first, the face over it.
    c.beginPath();
    if (w.beard === 'big' || w.beard === 'grey') { const low = w.beard === 'big' ? 8.6 : 7.4; c.moveTo(ox - u * 7 * k, cy - u * 0.4); for (let i = 0; i <= 6; i++) c.quadraticCurveTo(ox + (-7.4 + (i + 0) * 2.3) * u * k, cy + u * (low - Math.abs(i - 3) * 1.2 + 1), ox + (-5.8 + i * 2.1) * u * k, cy + u * (low - 1.2 - Math.abs(i - 2.6) * 1.2)); c.lineTo(ox + u * 7 * k, cy - u * 0.4); c.quadraticCurveTo(ox, cy + u * 2.2, ox - u * 7 * k, cy - u * 0.4); paint(w.hair, 0.8); }
    if (w.beard === 'plaits') for (const d of [-1, 1]) for (let i = 0; i < 3; i++) dot(ox + d * u * (2.6 + i * 0.3) * k, cy + u * (4.6 + i * 1.9), u * (1.6 - i * 0.25), i === 2 ? col : w.hair, 0.6);
    // Rosy cheeks, eyes, and whatever he has over the second one.
    c.fillStyle = 'rgba(240,90,80,.35)'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(ox + d * u * 5 * k, cy - u * 0.2, u * 1.5 * k, u, 0, 0, TAU); c.fill(); }
    const blink = (t % 3.7) < 0.13; eye(c, ox - u * 3.3 * k, cy - u * 2.8, u * 2.5, sx * 0.5, 0.1, blink);
    if (w.eye === 'patch') { c.beginPath(); c.moveTo(ox - u * 5 * k, cy - u * 6); c.lineTo(ox + u * 7 * k, cy - u * 2.6); c.lineWidth = u * 0.7; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.ellipse(ox + u * 3.4 * k, cy - u * 2.7, u * 2.6 * k, u * 2.3, 0, 0, TAU); paint('#2b2f3b', 0.5); c.beginPath(); c.arc(ox + u * 2.7 * k, cy - u * 3.4, u * 0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,.4)'; c.fill(); }
    else { eye(c, ox + u * 3.3 * k, cy - u * 2.8, u * 2.5, sx * 0.5, 0.1, blink); if (w.eye === 'glass') { c.beginPath(); c.arc(ox + u * 3.3 * k, cy - u * 2.8, u * 3, 0, TAU); c.lineWidth = u * 0.9; c.strokeStyle = GOLD; c.stroke(); c.beginPath(); c.moveTo(ox + u * 5.8 * k, cy - u * 1.2); c.lineTo(ox + u * 7 * k, cy + u * 3); c.lineWidth = u * 0.5; c.stroke(); } }
    c.strokeStyle = darker(w.hair, 0.15); c.lineWidth = u * 1.2; for (const d of [-1, 1]) { if (d > 0 && w.eye === 'patch') continue; const lift = mood === 'oh' ? 1.2 : mood === 'teeth' ? -0.6 : 0.3; c.beginPath(); c.moveTo(ox + d * u * 5.2 * k, cy - u * (5.4 + lift * 0.4)); c.lineTo(ox + d * u * 1.8 * k, cy - u * (5.4 + (mood === 'teeth' ? -0.8 : lift))); c.stroke(); }
    mouth(c, ox, cy + u * 3.4, u * 4.6, mood); if (mood === 'grin') { c.fillStyle = GOLD; c.fillRect(ox + u * 0.7, cy + u * 3.1, u * 0.9, u * 0.9); }
    // The moustache under a big round nose.
    const tip = w.beard === 'thin' ? -1.4 : 1.4; c.beginPath(); c.moveTo(ox - u * 5.4 * k, cy + u * tip); c.quadraticCurveTo(ox - u * 2.6, cy + u * 3, ox, cy + u * 0.9); c.quadraticCurveTo(ox + u * 2.6, cy + u * 3, ox + u * 5.4 * k, cy + u * tip); c.lineWidth = u * (w.beard === 'thin' ? 1.1 : 2) + lw * 0.8; c.strokeStyle = INK; c.stroke(); c.lineWidth = u * (w.beard === 'thin' ? 1 : 1.9); c.strokeStyle = w.hair; c.stroke();
    dot(ox, cy - u * 0.4, u * 1.75, darker(w.skin, 0.12)); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(ox - u * 0.6, cy - u, u * 0.45, 0, TAU); c.fill();
  }
  if (w.hat === 'scarf') { const e = x + (back ? 1 : -1) * wide * 0.93; c.beginPath(); c.arc(e, cy - u * 0.2, u * 1.1, 0, TAU); c.lineWidth = u * 0.8; c.strokeStyle = GOLD; c.stroke(); }

  // The hats.
  const top = cy - 7 * u * br;
  if (w.hat === 'scarf') {
    const d = back ? 1 : -1, sway = Math.sin(t * 5) * u; for (const k of [0, 1]) { c.beginPath(); c.moveTo(x + d * wide * 0.8, top + u * 0.8); c.quadraticCurveTo(x + d * wide * 1.3, top + u * (0.4 + k), x + d * (wide * 1.5 + k * u), top + u * (3 + k * 2) + sway); c.lineTo(x + d * wide * 0.95, top + u * 2.2); c.closePath(); paint(col, 0.8); }
    c.beginPath(); c.moveTo(x - wide * 0.92, top + u * 2.2); c.quadraticCurveTo(x - wide * 0.85, top - u * 4.4, x, top - u * 4.6); c.quadraticCurveTo(x + wide * 0.85, top - u * 4.4, x + wide * 0.92, top + u * 2.2); c.quadraticCurveTo(x, top - u * 0.6, x - wide * 0.92, top + u * 2.2); c.closePath(); paint(col);
    c.fillStyle = '#fff'; for (const [a, b] of [[-0.5, -1.4], [0, -2.9], [0.5, -1.4], [-0.2, -0.9], [0.24, -1.3]]) { c.beginPath(); c.arc(x + a * wide, top + b * u, u * 0.7, 0, TAU); c.fill(); }
  } else {
    // The feather waves behind the hat.
    const fw = Math.sin(t * 4) * u * 0.8, d = back ? 1 : -1, fx = x + d * wide * 0.5, fy = top - u * 4; c.beginPath(); c.moveTo(fx, fy); c.quadraticCurveTo(fx + d * u * 1, fy - u * 6, fx + d * u * 7 + fw, fy - u * 5.6); c.quadraticCurveTo(fx + d * u * 5, fy - u * 1.6, fx, fy); c.closePath(); paint(n ? '#fff' : '#ffe27a', 0.7);
    if (w.hat === 'tall') { c.beginPath(); c.moveTo(x - wide * 0.72, top); c.lineTo(x - wide * 0.56, top - u * 8.4); c.quadraticCurveTo(x, top - u * 9.6, x + wide * 0.56, top - u * 8.4); c.lineTo(x + wide * 0.72, top); c.closePath(); paint('#2b2f3b'); c.beginPath(); c.moveTo(x - wide * 0.7, top - u * 1.4); c.quadraticCurveTo(x, top - u * 3, x + wide * 0.7, top - u * 1.4); c.lineWidth = u * 2; c.strokeStyle = col; c.stroke(); }
    c.beginPath(); c.moveTo(x - wide * 1.24, top + u * 1.4);
    if (w.hat === 'three') { c.quadraticCurveTo(x - wide * 1.0, top - u * 4.4, x - wide * 0.45, top - u * 4.6); c.quadraticCurveTo(x, top - u * 9, x + wide * 0.45, top - u * 4.6); c.quadraticCurveTo(x + wide * 1.0, top - u * 4.4, x + wide * 1.24, top + u * 1.4); } else { c.quadraticCurveTo(x, top - u * 3, x + wide * 1.24, top + u * 1.4); }
    c.quadraticCurveTo(x, top + u * (w.hat === 'tall' ? 2 : -1.8) , x - wide * 1.24, top + u * 1.4); c.closePath(); paint('#2b2f3b');
    c.lineWidth = u * 0.9; c.strokeStyle = GOLD; c.beginPath(); c.moveTo(x - wide * 1.12, top + u * 0.5); c.quadraticCurveTo(x, top - u * (w.hat === 'tall' ? 0.2 : 2.8), x + wide * 1.12, top + u * 0.5); c.stroke();
    // In front a small skull, behind a ribbon in the ship's colour.
    if (front > 0.2) { const kx = x + sx * u * 2, ky = top - u * (w.hat === 'tall' ? 5.6 : 4); c.fillStyle = '#fff'; c.beginPath(); c.arc(kx, ky, u * 1.7, 0, TAU); c.fill(); c.fillRect(kx - u, ky + u, u * 2, u * 1.3); c.fillStyle = INK; for (const q of [-1, 1]) { c.beginPath(); c.arc(kx + q * u * 0.7, ky, u * 0.45, 0, TAU); c.fill(); } }
    else if (w.hat === 'three') { c.beginPath(); c.moveTo(x - wide * 0.8, top - u * 1.6); c.quadraticCurveTo(x, top - u * 4.6, x + wide * 0.8, top - u * 1.6); c.lineWidth = u * 1.1; c.strokeStyle = col; c.stroke(); }
  }
  // The parrot on the shoulder looks about, and flaps when there is a bang.
  if (w.parrot) {
    const qx = x - wide * 1.05, qy = cy - u * 3.6 + Math.abs(Math.sin(t * 3)) * -u * 0.4, look = Math.sin(t * 0.9) > 0 ? 1 : -1, flap = up || mood === 'oh' ? Math.sin(t * 22) : 0;
    c.beginPath(); c.moveTo(qx - u * 0.8, qy + u * 2); c.lineTo(qx - u * 1.6, qy + u * 5.6); c.lineTo(qx + u * 0.8, qy + u * 2.4); c.closePath(); paint('#3f7fe0', 0.6);
    c.beginPath(); c.ellipse(qx, qy, u * 2.1, u * 3.1, 0, 0, TAU); paint(w.parrot, 0.7); c.beginPath(); c.ellipse(qx - u * (1.1 + Math.abs(flap)), qy + u * (0.8 - flap * 1.6), u * 1.1, u * 2, 0.3 + flap * 0.7, 0, TAU); paint(darker(w.parrot, 0.15), 0.6);
    c.beginPath(); c.moveTo(qx + look * u * 1.4, qy - u * 2.2); c.quadraticCurveTo(qx + look * u * 3.6, qy - u * 2, qx + look * u * 2.4, qy - u * 0.2); c.quadraticCurveTo(qx + look * u * 1.8, qy - u * 0.8, qx + look * u * 1.4, qy - u * 0.8); c.closePath(); paint(GOLD, 0.6);
    eye(c, qx + look * u * 0.5, qy - u * 1.6, u * 1, look * 0.5, 0, (t % 2.9) < 0.12);
  }
}
