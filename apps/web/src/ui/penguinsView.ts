// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AIR, H, ROCK, SNOW, W, at, type Game, type Penguin } from '../lib/games/penguins';
import { alpha, darker, lighter, mix, type Pal } from './paint';
import { INK, blink } from './cast';

/**
 * The picture of Penguins: a cold evening, rock and snow in cartoon blocks with one dark line around them, the hole
 * in the ice the penguins hop out of, the nest of pebbles with its little flag, and the penguins themselves. All of
 * it is our own drawing. Sizes are in cells; the caller sets the scale.
 */
const BODY = '#27324a', BELLY = '#f6f4ee', BEAK = '#f29a2e', HAT = '#f2c230', SCARF = '#de4f72', WATER = '#2c7fb8', FLAG = '#e2673a';

/** A number that stays the same for a cell, 0..1, to scatter small marks. */
const speck = (x: number, y: number, n = 0) => { const v = Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v); };

function sky(c: CanvasRenderingContext2D, p: Pal, now: number) {
  const g = c.createLinearGradient(0, 0, 0, H);
  const top = p.dark ? '#141c38' : '#9fd3ee', low = p.dark ? '#3a3560' : '#e9f4f6';
  g.addColorStop(0, mix(top, p.bg, 0.15)); g.addColorStop(1, mix(low, p.bg, 0.15));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // Far mountains of ice, and a slow fall of snow.
  c.fillStyle = alpha(p.dark ? '#8aa2d8' : '#ffffff', p.dark ? 0.16 : 0.55);
  c.beginPath(); c.moveTo(0, H);
  for (const [x, y] of [[0, 6.2], [1.6, 4.1], [3, 5.6], [4.6, 3.2], [6.4, 5.8], [8, 4.4], [9.6, 6], [11.4, 3.6], [13, 5.5], [14.4, 4.3], [16, 6]]) c.lineTo(x, y);
  c.lineTo(W, H); c.closePath(); c.fill();
  c.fillStyle = alpha('#ffffff', p.dark ? 0.6 : 0.85);
  for (let i = 0; i < 34; i++) {
    const x = (speck(i, 1) * W + Math.sin(now / 1900 + i) * 0.25 + W) % W, y = (speck(i, 2) * H + now / (5200 + 2600 * speck(i, 3))) % H;
    c.beginPath(); c.arc(x, y, 0.028 + 0.03 * speck(i, 4), 0, Math.PI * 2); c.fill();
  }
}

function ground(c: CanvasRenderingContext2D, g: Game, p: Pal) {
  const ink = INK(p), rock = p.dark ? '#4d5b7c' : '#6f7f9f', snow = p.dark ? '#dfe8f5' : '#ffffff';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = g.cells[y * W + x]; if (k === AIR) continue;
    const base = k === ROCK ? rock : snow;
    c.fillStyle = base; c.fillRect(x - 0.01, y - 0.01, 1.02, 1.02);
    if (k === ROCK) {
      // Cracks and a darker foot, so that rock reads as heavy.
      c.fillStyle = darker(rock, 0.14); c.fillRect(x, y + 0.62, 1, 0.38);
      c.strokeStyle = alpha(darker(rock, 0.5), 0.55); c.lineWidth = 0.035; c.lineCap = 'round';
      const a = speck(x, y), b = speck(x, y, 1);
      c.beginPath(); c.moveTo(x + 0.15 + a * 0.3, y + 0.2 + b * 0.2); c.lineTo(x + 0.4 + a * 0.3, y + 0.42 + b * 0.2); c.lineTo(x + 0.32 + a * 0.3, y + 0.62 + b * 0.2); c.stroke();
    } else {
      c.fillStyle = mix(snow, '#8fb6e6', 0.28); c.fillRect(x, y + 0.7, 1, 0.3);
      c.fillStyle = alpha('#8fb6e6', 0.5);
      for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(x + 0.2 + speck(x, y, i) * 0.6, y + 0.25 + speck(x, y, i + 5) * 0.35, 0.035, 0, Math.PI * 2); c.fill(); }
    }
  }
  // Snow lies on every top that is open to the sky; then the dark line where anything solid meets the air.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = g.cells[y * W + x]; if (k === AIR) continue;
    if (k === ROCK && at(g, x, y - 1) === AIR && y > 0) {
      c.fillStyle = snow; c.beginPath(); c.roundRect(x - 0.02, y - 0.05, 1.04, 0.24, [0.08, 0.08, 0.1, 0.1]); c.fill();
    }
  }
  c.strokeStyle = ink; c.lineWidth = 0.06; c.lineCap = 'round';
  c.beginPath();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = g.cells[y * W + x]; if (k === AIR) continue;
    if (y > 0 && g.cells[(y - 1) * W + x] === AIR) { c.moveTo(x, y); c.lineTo(x + 1, y); }
    if (y < H - 1 && g.cells[(y + 1) * W + x] === AIR) { c.moveTo(x, y + 1); c.lineTo(x + 1, y + 1); }
    if (x > 0 && g.cells[y * W + x - 1] === AIR) { c.moveTo(x, y); c.lineTo(x, y + 1); }
    if (x < W - 1 && g.cells[y * W + x + 1] === AIR) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + 1); }
    // Where snow lies against rock: a thin line, so the player sees what can be dug.
    if (k === SNOW) {
      c.stroke(); c.beginPath(); c.lineWidth = 0.03; c.strokeStyle = alpha(ink, 0.45);
      if (at(g, x + 1, y) === ROCK && x < W - 1) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + 1); }
      if (at(g, x - 1, y) === ROCK && x > 0) { c.moveTo(x, y); c.lineTo(x, y + 1); }
      if (at(g, x, y + 1) === ROCK && y < H - 1) { c.moveTo(x, y + 1); c.lineTo(x + 1, y + 1); }
      if (at(g, x, y - 1) === ROCK) { c.moveTo(x, y); c.lineTo(x + 1, y); }
      c.stroke(); c.beginPath(); c.lineWidth = 0.06; c.strokeStyle = ink;
    }
  }
  c.stroke();
}

/** The hole in the ice: a ring of blue ice around dark water, standing on the ground like a low well. */
function hole(c: CanvasRenderingContext2D, g: Game, p: Pal, now: number) {
  const x = (g.hole % W) + 0.5, y = Math.floor(g.hole / W) + 1, ink = INK(p);
  c.beginPath(); c.ellipse(x, y - 0.1, 0.62, 0.2, 0, 0, Math.PI * 2); c.fillStyle = '#bfe3f7'; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.05; c.stroke();
  c.beginPath(); c.ellipse(x, y - 0.12, 0.44, 0.12, 0, 0, Math.PI * 2); c.fillStyle = darker(WATER, 0.35); c.fill(); c.lineWidth = 0.035; c.stroke();
  c.strokeStyle = alpha('#ffffff', 0.55); c.lineWidth = 0.03;
  const s = 0.5 + 0.5 * Math.sin(now / 600);
  c.beginPath(); c.ellipse(x, y - 0.12, 0.16 + 0.14 * s, 0.04 + 0.04 * s, 0, 0, Math.PI * 2); c.stroke();
}

/** The nest: a ring of pebbles with a flag, and a warm light so that it is found at once. */
function nest(c: CanvasRenderingContext2D, g: Game, p: Pal, now: number) {
  const x = (g.nest % W) + 0.5, y = Math.floor(g.nest / W) + 1, ink = INK(p);
  const glow = c.createRadialGradient(x, y - 0.4, 0, x, y - 0.4, 1.3);
  glow.addColorStop(0, alpha('#ffd96a', 0.42 + 0.1 * Math.sin(now / 500))); glow.addColorStop(1, alpha('#ffd96a', 0));
  c.fillStyle = glow; c.fillRect(x - 1.3, y - 1.7, 2.6, 2.6);
  c.strokeStyle = ink; c.lineWidth = 0.05; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x + 0.34, y - 0.1); c.lineTo(x + 0.34, y - 1.25); c.stroke();
  const wave = Math.sin(now / 260) * 0.05;
  c.beginPath(); c.moveTo(x + 0.34, y - 1.25); c.quadraticCurveTo(x + 0.6, y - 1.2 + wave, x + 0.82, y - 1.05 - wave); c.quadraticCurveTo(x + 0.6, y - 0.98 + wave, x + 0.34, y - 0.86); c.closePath();
  c.fillStyle = FLAG; c.fill(); c.lineWidth = 0.04; c.stroke();
  const stones = ['#9aa3b8', '#c2b8a6', '#7f8aa3', '#b0a590', '#8c95ab', '#cabfa8', '#939cb3'];
  stones.forEach((col, i) => {
    const a = Math.PI + (i / (stones.length - 1)) * Math.PI, sx = x + Math.cos(a) * 0.42 * (i % 2 ? 1 : 0.92), sy = y - 0.1 + Math.sin(a) * 0.07 + (i % 2 ? 0.02 : -0.03);
    c.beginPath(); c.ellipse(sx, sy, 0.13, 0.1, 0, 0, Math.PI * 2); c.fillStyle = col; c.fill(); c.lineWidth = 0.035; c.strokeStyle = ink; c.stroke();
  });
}

/** One penguin with its feet at (x, y). `f` is how far it is into its step, 0..1. */
function penguin(c: CanvasRenderingContext2D, q: Penguin, x: number, y: number, p: Pal, now: number, i: number, mark: boolean) {
  const ink = INK(p), falling = q.fall > 0 || q.y > q.py, stop = q.doing === 'stop', work = q.doing !== 'walk' && !stop;
  const moving = q.x !== q.px || q.y !== q.py;
  const sway = stop || falling ? 0 : Math.sin(now / 90 + i * 1.7) * (moving ? 0.09 : 0.03);
  const d = stop ? 0 : q.dir;
  if (mark) {
    c.beginPath(); c.ellipse(x, y - 0.42, 0.56, 0.62, 0, 0, Math.PI * 2); c.strokeStyle = alpha('#ffd96a', 0.95); c.lineWidth = 0.07; c.setLineDash([0.16, 0.12]); c.lineDashOffset = -now / 260; c.stroke(); c.setLineDash([]);
  }
  c.save(); c.translate(x, y); c.rotate(sway);
  c.lineJoin = 'round'; c.lineCap = 'round';
  // Feet.
  c.fillStyle = BEAK; c.strokeStyle = ink; c.lineWidth = 0.03;
  const lift = moving && !falling ? Math.sin(now / 90 + i * 1.7) * 0.03 : 0;
  c.beginPath(); c.ellipse(-0.13 + d * 0.04, -0.03 - Math.max(0, lift), 0.12, 0.055, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.beginPath(); c.ellipse(0.13 + d * 0.04, -0.03 - Math.max(0, -lift), 0.12, 0.055, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  // Wings: at the sides, held wide by one who stops the others, and spread above the head in a fall with open wings.
  const wing = (side: number) => {
    c.save(); c.translate(side * 0.25, -0.5);
    const a = q.glide && falling ? -2.2 + Math.sin(now / 70 + side) * 0.15 : stop ? -1.25 : falling ? -1.9 : work ? -0.5 + Math.sin(now / 80) * 0.5 : -0.12;
    c.rotate(side * -a);
    c.beginPath(); c.ellipse(0, 0.17, 0.085, 0.2, 0, 0, Math.PI * 2); c.fillStyle = BODY; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.035; c.stroke();
    c.restore();
  };
  wing(-1); wing(1);
  // Body and belly.
  c.beginPath(); c.ellipse(0, -0.42, 0.29, 0.4, 0, 0, Math.PI * 2); c.fillStyle = BODY; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.045; c.stroke();
  c.beginPath(); c.ellipse(d * 0.07, -0.34, 0.2, 0.29, 0, 0, Math.PI * 2); c.fillStyle = BELLY; c.fill();
  // The face: two eyes that look where it goes, and the beak.
  const ex = d * 0.09, ey = -0.6, shut = blink(now / 1000, i);
  for (const s of [-1, 1]) {
    if (shut) { c.strokeStyle = ink; c.lineWidth = 0.03; c.beginPath(); c.moveTo(ex + s * 0.1 - 0.045, ey); c.lineTo(ex + s * 0.1 + 0.045, ey); c.stroke(); continue; }
    c.beginPath(); c.arc(ex + s * 0.1, ey, 0.065, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
    c.beginPath(); c.arc(ex + s * 0.1 + d * 0.022, ey + (falling ? 0.02 : 0), 0.034, 0, Math.PI * 2); c.fillStyle = '#10141d'; c.fill();
  }
  c.beginPath(); c.moveTo(ex - 0.06, ey + 0.08); c.lineTo(ex + 0.06, ey + 0.08); c.lineTo(ex + d * 0.1, ey + 0.17); c.closePath(); c.fillStyle = BEAK; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.028; c.stroke();
  // What it is busy with: a yellow helmet for work, a scarf for the one who stops the others.
  if (work) {
    c.beginPath(); c.moveTo(-0.24, -0.72); c.quadraticCurveTo(0, -1.02, 0.24, -0.72); c.closePath(); c.fillStyle = HAT; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.035; c.stroke();
    c.beginPath(); c.moveTo(-0.3, -0.72); c.lineTo(0.3, -0.72); c.lineWidth = 0.05; c.stroke();
  }
  if (stop) {
    c.beginPath(); c.roundRect(-0.25, -0.5, 0.5, 0.1, 0.05); c.fillStyle = SCARF; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.03; c.stroke();
    c.beginPath(); c.roundRect(0.08, -0.45, 0.1, 0.24, 0.04); c.fill(); c.stroke();
  }
  c.restore();
}

/** Things that fly for a moment: snow thrown up by a digger, a heart over the nest, a puff where a penguin was lost. */
export interface Puff { x: number; y: number; at: number; kind: 'snow' | 'home' | 'lost' }

export function drawPenguins(c: CanvasRenderingContext2D, g: Game, p: Pal, now: number, f: number, puffs: Puff[], marked: number) {
  sky(c, p, now);
  ground(c, g, p);
  hole(c, g, p, now);
  nest(c, g, p, now);
  g.pens.forEach((q, i) => {
    if (q.end) return;
    // A hop out of the hole: the first step of a penguin rises out of the water.
    const x = q.px + (q.x - q.px) * f + 0.5, y = q.py + (q.y - q.py) * f + 1;
    penguin(c, q, x, y, p, now, i, i === marked);
  });
  for (const u of puffs) {
    const t = (now - u.at) / 700; if (t < 0 || t > 1) continue;
    if (u.kind === 'snow') {
      c.fillStyle = alpha('#ffffff', 1 - t);
      for (let i = 0; i < 5; i++) { const a = -Math.PI * (0.15 + 0.7 * speck(u.x, u.y, i)); c.beginPath(); c.arc(u.x + Math.cos(a) * t * 0.7, u.y + Math.sin(a) * t * 0.7 + t * t * 0.5, 0.07 * (1 - t * 0.5), 0, Math.PI * 2); c.fill(); }
    } else if (u.kind === 'home') {
      const y = u.y - 0.6 - t * 0.9, s = 0.16 + 0.05 * Math.sin(t * Math.PI);
      c.fillStyle = alpha('#de4f72', 1 - t * t);
      c.beginPath(); c.moveTo(u.x, y + s); c.bezierCurveTo(u.x - s * 2, y - s * 0.4, u.x - s * 0.6, y - s * 1.5, u.x, y - s * 0.5); c.bezierCurveTo(u.x + s * 0.6, y - s * 1.5, u.x + s * 2, y - s * 0.4, u.x, y + s); c.fill();
    } else {
      c.strokeStyle = alpha(lighter(BODY, 0.5), 1 - t); c.lineWidth = 0.06; c.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.beginPath(); c.moveTo(u.x + Math.cos(a) * (0.15 + t * 0.3), u.y - 0.4 + Math.sin(a) * (0.15 + t * 0.3)); c.lineTo(u.x + Math.cos(a) * (0.3 + t * 0.45), u.y - 0.4 + Math.sin(a) * (0.3 + t * 0.45)); c.stroke(); }
    }
  }
}
