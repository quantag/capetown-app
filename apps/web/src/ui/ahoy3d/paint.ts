// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';

/**
 * The materials of the pirate game are painted here at run time, on small canvases: planks, cloth, plaster, stone,
 * leaves. No picture is loaded from anywhere, and every drawing is our own.
 */
type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;
/** Random numbers that are the same every time, so that every device paints the same island. */
export const seeded = (a: number) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const mix = (a: string, b: string, t: number) => { const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), x = p(a), y = p(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('')}`; };

export function canvas(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void, read = false) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d', { willReadFrequently: read })!, w, h); return cv;
}
export function texture(cv: HTMLCanvasElement | HTMLImageElement, opt: { repeat?: boolean; data?: boolean; u?: number; v?: number } = {}) {
  const t = new CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = opt.data ? NoColorSpace : SRGBColorSpace; t.wrapS = t.wrapT = opt.repeat === false ? ClampToEdgeWrapping : RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.repeat.set(opt.u ?? 1, opt.v ?? 1);
  return t;
}

/** Soft noise that fits to itself at the edges, 0..1. */
export function noise(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o, r = seeded(seed + o * 17), g = Float32Array.from({ length: n * n }, r);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * n, v = y / size * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n;
      out[y * size + x] += amp * ((g[j * n + i] * (1 - s) + g[j * n + i1] * s) * (1 - t) + (g[j1 * n + i] * (1 - s) + g[j1 * n + i1] * s) * t);
    }
    sum += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Ripples for the water: how the surface leans (red, green), how high it is (blue), and a second noise for foam (alpha is kept full). */
export function ripples(size: number) {
  const h = noise(size, 6, 5, 3), at = (x: number, y: number) => h[((y + size) % size) * size + (x + size) % size];
  return canvas(size, size, (c) => {
    const d = c.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      d.data[i] = 128 + (at(x + 1, y) - at(x - 1, y)) * size * 5; d.data[i + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) * size * 5; d.data[i + 2] = Math.max(0, Math.min(255, (at(x, y) - 0.5) * 420 + 128)); d.data[i + 3] = 255;
    }
    c.putImageData(d, 0, 0);
  });
}

const speckle = (c: Ctx, w: number, h: number, n: number, colours: string[], r: number, alpha: number, rnd: () => number) => { c.globalAlpha = alpha; for (let i = 0; i < n; i++) { c.fillStyle = colours[Math.floor(rnd() * colours.length)]; c.beginPath(); c.ellipse(rnd() * w, rnd() * h, r * (0.4 + rnd()), r * (0.3 + rnd() * 0.7), rnd() * 3, 0, TAU); c.fill(); } c.globalAlpha = 1; };

/** Planks that run along u, with grain, seams, nails and worn upper edges. */
export const planks = (rows: number, tones: string[], seed = 5, size = 512) => canvas(size, size, (c, w, h) => {
  const r = seeded(seed), ph = h / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * w * 0.5; const y = i * ph;
    while (x < w) {
      const len = w * (0.45 + r() * 0.5), base = tones[Math.floor(r() * tones.length)];
      c.save(); c.beginPath(); c.rect(x, y, len, ph); c.clip();
      const g = c.createLinearGradient(0, y, 0, y + ph); g.addColorStop(0, mix(base, '#ffd9a0', 0.35)); g.addColorStop(0.18, base); g.addColorStop(0.8, mix(base, '#3a1a08', 0.14)); g.addColorStop(1, mix(base, '#2a1206', 0.5));
      c.fillStyle = g; c.fillRect(x, y, len, ph);
      for (let k = 0; k < 13; k++) { const yy = y + r() * ph, b = (r() - 0.5) * ph * 0.3; c.beginPath(); c.moveTo(x, yy); c.bezierCurveTo(x + len * 0.3, yy + b, x + len * 0.6, yy - b, x + len, yy + b * 0.4); c.lineWidth = 0.6 + r() * 2; c.strokeStyle = r() < 0.62 ? mix(base, '#301505', 0.55) : mix(base, '#ffe2b0', 0.45); c.globalAlpha = 0.2 + r() * 0.3; c.stroke(); }
      if (r() < 0.5) { const kx = x + len * (0.2 + r() * 0.6), ky = y + ph * (0.3 + r() * 0.4); for (let k = 3; k > 0; k--) { c.globalAlpha = 0.35; c.strokeStyle = mix(base, '#2a1206', 0.7); c.lineWidth = 1.6; c.beginPath(); c.ellipse(kx, ky, ph * 0.11 * k, ph * 0.06 * k, 0, 0, TAU); c.stroke(); } }
      c.globalAlpha = 0.85; c.fillStyle = '#2c1407'; c.fillRect(x + len - 2, y, 3, ph); c.globalAlpha = 1;
      for (const nx of [x + 9, x + len - 11]) for (const ny of [y + ph * 0.27, y + ph * 0.73]) { c.fillStyle = '#2a1508'; c.beginPath(); c.arc(nx, ny, Math.min(3.2, ph * 0.06), 0, TAU); c.fill(); c.fillStyle = 'rgba(255,225,170,.6)'; c.beginPath(); c.arc(nx - 1, ny - 1, Math.min(1.3, ph * 0.025), 0, TAU); c.fill(); }
      c.restore(); x += len;
    }
    c.fillStyle = '#241006'; c.globalAlpha = 0.9; c.fillRect(0, y - 1.5, w, 3); c.globalAlpha = 1;
  }
});

/** Woven cloth: threads, soft folds, a little dirt. */
const weave = (c: Ctx, w: number, h: number, seed: number) => {
  const r = seeded(seed);
  c.globalAlpha = 0.07; for (let x = 0; x < w; x += 3) { c.fillStyle = x % 6 ? '#000' : '#fff'; c.fillRect(x, 0, 1, h); } for (let y = 0; y < h; y += 3) { c.fillStyle = y % 6 ? '#000' : '#fff'; c.fillRect(0, y, w, 1); }
  for (let i = 0; i < 9; i++) { const x = r() * w, ww = w * (0.05 + r() * 0.1), g = c.createLinearGradient(x, 0, x + ww, 0); g.addColorStop(0, 'rgba(60,30,10,0)'); g.addColorStop(0.5, 'rgba(60,30,10,1)'); g.addColorStop(1, 'rgba(60,30,10,0)'); c.globalAlpha = 0.09; c.fillStyle = g; c.fillRect(x, 0, ww, h); }
  c.globalAlpha = 1;
};
/** Our pirates' sign: a round white face with a patch, over two crossed spoons. */
export const sign = (c: Ctx, x: number, y: number, r: number, bones: boolean) => {
  const INK = '#1b1a22'; c.lineCap = 'round'; c.lineJoin = 'round';
  if (bones) for (const [k, col] of [[0.5, INK], [0.36, '#fffaf0']] as const) { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = r * k; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x - d * r * 1.35, y + r * 0.95); c.lineTo(x + d * r * 1.35, y - r * 0.55); c.stroke(); for (const e of [-1, 1]) for (const q of [-0.2, 0.2]) { c.beginPath(); c.arc(x + d * e * r * (1.42 + q * 0.3), y - e * r * 0.75 + r * 0.2 + q * r, r * (k * 0.5 + 0.04), 0, TAU); c.fill(); } } }
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#fffaf0'; c.fill(); c.lineWidth = r * 0.13; c.strokeStyle = INK; c.stroke();
  c.fillStyle = INK; c.beginPath(); c.ellipse(x - r * 0.36, y - r * 0.06, r * 0.14, r * 0.19, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(x + r * 0.36, y - r * 0.05, r * 0.3, r * 0.26, 0, 0, TAU); c.fill();
  c.lineWidth = r * 0.12; c.beginPath(); c.moveTo(x - r * 0.88, y - r * 0.4); c.lineTo(x + r * 0.92, y - r * 0.3); c.stroke(); c.beginPath(); c.arc(x, y + r * 0.16, r * 0.45, 0.3, Math.PI - 0.3); c.stroke();
};
const stitches = (c: Ctx, w: number, h: number, m: number, colour: string) => { c.setLineDash([w * 0.032, w * 0.022]); c.lineWidth = Math.max(2, w * 0.011); c.strokeStyle = colour; c.strokeRect(m, m, w - 2 * m, h - 2 * m); c.setLineDash([]); };
export const sail = (colour: string, seed: number) => canvas(512, 512, (c, w, h) => {
  for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? '#fbf1da' : mix(colour, '#ffffff', 0.04); c.fillRect(w * i / 7, 0, w / 7 + 1, h); c.fillStyle = 'rgba(70,40,10,.3)'; c.fillRect(w * i / 7 - 1, 0, 2.5, h); }
  weave(c, w, h, seed); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(80,45,10,.28)'); g.addColorStop(0.16, 'rgba(80,45,10,0)'); g.addColorStop(0.85, 'rgba(80,45,10,0)'); g.addColorStop(1, 'rgba(80,45,10,.25)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  stitches(c, w, h, 14, 'rgba(120,80,35,.75)'); sign(c, w / 2, h * 0.5, w * 0.17, false);
});
export const flag = (colour: string, mark: 'sign' | 'anchor' | '') => canvas(384, 256, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, mix(colour, '#ffffff', 0.08)); g.addColorStop(1, mix(colour, '#200010', 0.18)); c.fillStyle = g; c.fillRect(0, 0, w, h); weave(c, w, h, 9);
  stitches(c, w, h, 14, mix(colour, '#ffe9a8', 0.75)); if (mark === 'sign') sign(c, w / 2, h / 2 + 4, h * 0.25, true); if (mark === 'anchor') anchor(c, w / 2, h / 2, h * 0.32, '#fff');
});
export const anchor = (c: Ctx, x: number, y: number, r: number, colour: string) => {
  c.save(); c.translate(x, y); c.strokeStyle = c.fillStyle = colour; c.lineCap = 'butt'; c.lineJoin = 'round';
  c.lineWidth = r * 0.2; c.beginPath(); c.arc(0, -r * 0.86, r * 0.17, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(0, -r * 0.7); c.lineTo(0, r * 0.85); c.stroke(); c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * 0.44, -r * 0.42); c.lineTo(r * 0.44, -r * 0.42); c.stroke();
  c.beginPath(); c.moveTo(-r * 0.92, r * 0.18); c.quadraticCurveTo(-r * 0.7, r * 0.98, 0, r * 0.98); c.quadraticCurveTo(r * 0.7, r * 0.98, r * 0.92, r * 0.18); c.quadraticCurveTo(r * 0.55, r * 0.68, 0, r * 0.68); c.quadraticCurveTo(-r * 0.55, r * 0.68, -r * 0.92, r * 0.18); c.fill();
  for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * r * 1.02, -r * 0.08); c.lineTo(d * r * 1.12, r * 0.42); c.lineTo(d * r * 0.66, r * 0.3); c.closePath(); c.fill(); }
  c.restore();
};
/** Cloth or leather in one colour (white is tinted by the material). */
export const cloth = () => canvas(256, 256, (c, w, h) => { c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h); weave(c, w, h, 21); speckle(c, w, h, 90, ['#000', '#fff'], 9, 0.05, seeded(8)); });
/** Hair: long strands from the crown down. */
export const hair = () => canvas(256, 256, (c, w, h) => { const r = seeded(4); c.fillStyle = '#d8d8d8'; c.fillRect(0, 0, w, h); for (let i = 0; i < 190; i++) { const x = r() * w; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + (r() - 0.5) * 26, h * 0.3, x + (r() - 0.5) * 26, h * 0.7, x + (r() - 0.5) * 18, h); c.lineWidth = 1 + r() * 4; c.strokeStyle = r() < 0.5 ? '#ffffff' : '#6d6d6d'; c.globalAlpha = 0.16 + r() * 0.3; c.stroke(); } c.globalAlpha = 1; });
/** Clear places get the colour of leaves too, or every edge would have a dark rim. */
const bleed = (cv: HTMLCanvasElement) => { const c = cv.getContext('2d')!, d = c.getImageData(0, 0, cv.width, cv.height); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 6) { d.data[i] = 85; d.data[i + 1] = 170; d.data[i + 2] = 40; d.data[i + 3] = 6; } c.putImageData(d, 0, 0); return cv; };
export const plaster = () => canvas(256, 256, (c, w, h) => { c.fillStyle = '#f6e6c4'; c.fillRect(0, 0, w, h); const r = seeded(12); speckle(c, w, h, 260, ['#fff6de', '#e2c692', '#d8b67c', '#fffbee'], 13, 0.13, r); for (let i = 0; i < 6; i++) { let x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 4; k++) c.lineTo(x += (r() - 0.5) * 26, y += r() * 14); c.lineWidth = 1.2; c.strokeStyle = 'rgba(140,100,50,.35)'; c.stroke(); } });
/** Walls of stones or bricks with light mortar and a bright upper edge on every stone. */
export const wall = (cols: number, rows: number, tones: string[], mortar: string, seed: number) => canvas(512, 512, (c, w, h) => {
  const r = seeded(seed), cw = w / cols, rh = h / rows; c.fillStyle = mortar; c.fillRect(0, 0, w, h);
  for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
    const x = (i + (j % 2 ? 0.5 : 0)) * cw + 2.5, y = j * rh + 2.5, ww = cw - 5, hh = rh - 5, base = tones[Math.floor(r() * tones.length)];
    const paint = (dx: number) => { const g = c.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, mix(base, '#ffffff', 0.42)); g.addColorStop(0.22, base); g.addColorStop(1, mix(base, '#1a1c30', 0.38)); c.fillStyle = g; c.beginPath(); c.roundRect(x + dx, y, ww, hh, Math.min(ww, hh) * 0.22); c.fill(); };
    paint(0); if (i === cols - 1 || i === -1) paint(i === -1 ? w : -w);
  }
  speckle(c, w, h, 420, ['#fff', '#202436'], 4, 0.1, r);
});
export const rock = () => canvas(256, 256, (c, w, h) => { const r = seeded(31); c.fillStyle = '#9a8f86'; c.fillRect(0, 0, w, h); speckle(c, w, h, 420, ['#b9aca0', '#7a7078', '#c8bcae', '#665f6c'], 20, 0.16, r); for (let i = 0; i < 16; i++) { let x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) c.lineTo(x += (r() - 0.5) * 44, y += r() * 24); c.lineWidth = 1 + r() * 2; c.strokeStyle = 'rgba(50,42,54,.5)'; c.stroke(); } });
/** Grey grain that is multiplied with the colours of the ground. */
export const ground = () => canvas(256, 256, (c, w, h) => { const r = seeded(77); c.fillStyle = '#e6e6e6'; c.fillRect(0, 0, w, h); speckle(c, w, h, 1300, ['#ffffff', '#a8a8a0', '#c9c9c0', '#8f9088'], 5, 0.3, r); });
export const bark = () => canvas(128, 256, (c, w, h) => { const r = seeded(6); for (let y = 0; y < h; y += 20) { const g = c.createLinearGradient(0, y, 0, y + 20); g.addColorStop(0, '#5f3b1a'); g.addColorStop(0.25, '#c08a4c'); g.addColorStop(0.75, '#96622f'); g.addColorStop(1, '#4d2d12'); c.fillStyle = g; c.fillRect(0, y, w, 20); } c.globalAlpha = 0.25; for (let i = 0; i < 120; i++) { c.fillStyle = r() < 0.5 ? '#3a200c' : '#e8b878'; c.fillRect(r() * w, r() * h, 1.5, 6 + r() * 12); } c.globalAlpha = 1; });
/** One leaf of a palm: a rib with many narrow leaves; the rest is clear. */
export const frond = () => bleed(canvas(256, 128, (c, w, h) => {
  const r = seeded(14); c.lineCap = 'round';
  for (let k = 0; k < 2; k++) for (let i = 0; i < 34; i++) for (const d of [-1, 1]) {
    const u = i / 34, x = 6 + u * (w - 40), len = h * 0.5 * Math.sin(Math.min(1, u * 1.15 + 0.16) * Math.PI) ** 0.6, ex = x + 28 + r() * 14, ey = h / 2 + d * len;
    c.beginPath(); c.moveTo(x, h / 2); c.quadraticCurveTo(x + 14, h / 2 + d * len * 0.72, ex, ey); c.quadraticCurveTo(x + 24, h / 2 + d * len * 0.5, x + 9, h / 2); c.closePath(); c.fillStyle = mix(['#2c8a2e', '#4cab35', '#77c83f'][Math.floor(r() * 3)], d > 0 ? '#0e4a26' : '#d9f27a', k ? 0.16 : 0.38); c.fill();
  }
  c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w - 10, h / 2); c.lineWidth = 5; c.strokeStyle = '#b6d468'; c.stroke();
}, true));
/** A cushion of leaves, for bushes, with or without a big flower. */
export const bush = (flower: string) => bleed(canvas(256, 256, (c, w, h) => {
  const r = seeded(flower ? 40 + flower.charCodeAt(2) : 22);
  for (let i = 0; i < 130; i++) { const u = i / 130, a = r() * TAU, d = Math.sqrt(r()) * w * 0.4 * (1 - u * 0.35), x = w / 2 + Math.cos(a) * d, y = h * 0.56 + Math.sin(a) * d * 0.8 - u * 14, s = 15 + r() * 15; c.save(); c.translate(x, y); c.rotate(Math.atan2(y - h * 0.75, x - w / 2) + (r() - 0.5)); c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.62, s, 0); c.quadraticCurveTo(0, s * 0.62, -s, 0); c.fillStyle = mix(mix('#1f7a34', '#4fbf3c', r()), '#c8f25a', u * u * 0.8); c.fill(); c.strokeStyle = 'rgba(8,50,24,.4)'; c.lineWidth = 1.2; c.stroke(); c.restore(); }
  if (flower) for (const [x, y, s] of [[0.36, 0.42, 30], [0.63, 0.33, 36], [0.56, 0.62, 26]]) { for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + x * 9, px = x * w + Math.cos(a) * s * 0.55, py = y * h + Math.sin(a) * s * 0.55, g = c.createRadialGradient(x * w, y * h, 2, px, py, s * 0.7); g.addColorStop(0, mix(flower, '#6b0020', 0.4)); g.addColorStop(0.5, flower); g.addColorStop(1, mix(flower, '#ffffff', 0.45)); c.beginPath(); c.ellipse(px, py, s * 0.56, s * 0.4, a, 0, TAU); c.fillStyle = g; c.fill(); } c.beginPath(); c.arc(x * w, y * h, s * 0.2, 0, TAU); c.fillStyle = '#ffe14a'; c.fill(); }
}, true));
export const feather = (colour: string) => canvas(128, 256, (c, w, h) => { const r = seeded(3); for (let i = 0; i < 90; i++) for (const d of [-1, 1]) { const u = i / 90, y = h * (0.05 + u * 0.8), len = w * 0.46 * Math.sin(Math.min(1, u + 0.12) * Math.PI) ** 0.6; c.beginPath(); c.moveTo(w / 2, y + 22); c.quadraticCurveTo(w / 2 + d * len * 0.6, y + 14, w / 2 + d * len, y - 4 + r() * 8); c.lineWidth = 3.4; c.strokeStyle = mix(colour, r() < 0.4 ? '#b8720a' : '#ffffff', r() * 0.45); c.stroke(); } c.beginPath(); c.moveTo(w / 2, 14); c.lineTo(w / 2, h); c.lineWidth = 3.5; c.strokeStyle = '#fff3c4'; c.stroke(); });
export const puff = () => canvas(128, 128, (c, w) => { const r = seeded(19); for (let i = 0; i < 26; i++) { const a = r() * TAU, d = r() * w * 0.2, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, s = w * (0.12 + r() * 0.16), g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); } });

/** The sky all round: blue, heaped clouds lit from the side of the sun, haze and far islands at its lower edge. u is the direction, v from the horizon up. */
export const heavens = (w: number, h: number, sunU: number) => canvas(w, h, (c) => {
  const r = seeded(57), g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0f55c4'); g.addColorStop(0.4, '#2f86e6'); g.addColorStop(0.78, '#7cc3f7'); g.addColorStop(1, '#d6f0fb'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const soft = (x: number, y: number, s: number, col: string, a: number) => { for (const dx of [-w, 0, w]) { if (x + dx < -s || x + dx > w + s) continue; const q = c.createRadialGradient(x + dx, y, 0, x + dx, y, s); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(0.78, `rgba(${col},${a * 0.9})`); q.addColorStop(1, `rgba(${col},0)`); c.fillStyle = q; c.beginPath(); c.arc(x + dx, y, s, 0, TAU); c.fill(); } };
  soft(sunU * w, h * 0.36, h * 0.75, '255,244,200', 0.5);
  const cloud = (cx: number, base: number, cw: number, ch: number) => {
    const lit = Math.sign(((sunU * w - cx + w * 1.5) % w) - w / 2) || 1, heaps = Array.from({ length: 5 }, () => ({ x: (r() - 0.5) * 1.5, t: 0.45 + r() * 0.55 }));
    const top = (u: number) => Math.max(...heaps.map((q) => q.t * Math.max(0, 1 - ((u - q.x) / 0.42) ** 2)), 0.16 * (1 - u * u));
    const lumps = Array.from({ length: 210 }, () => { const u = (r() + r() + r()) / 1.5 - 1, v = r() ** 0.8 * top(u); return { x: cx + u * cw * 0.55, y: base - v * ch, v, s: ch * (0.075 + 0.11 * (1 - v)) * (0.7 + r() * 0.7) }; }).sort((a, b) => b.v - a.v);
    for (const l of lumps) soft(l.x - lit * l.s * 0.22, l.y + l.s * 0.3, l.s * 1.16, '134,170,214', 0.5);
    for (const l of lumps) { const k = Math.min(1, l.v * 1.3 + 0.25); soft(l.x, l.y, l.s, `${Math.round(196 + 59 * k)},${Math.round(214 + 38 * k)},${Math.round(240 + 8 * k)}`, 0.62); soft(l.x + lit * l.s * 0.26, l.y - l.s * 0.3, l.s * 0.62, '255,252,242', 0.8); }
    for (let i = 0; i < 26; i++) soft(cx + (r() - 0.5) * cw * 1.15, base + (r() - 0.6) * ch * 0.1, ch * (0.05 + r() * 0.08), '206,226,246', 0.55);
  };
  for (let i = 0; i < 22; i++) cloud((i + 0.2 + r() * 0.6) / 22 * w, h * (0.9 + r() * 0.05), h * (0.6 + r() * 0.6), h * (0.12 + r() * 0.14));
  for (let i = 0; i < 11; i++) cloud((i + 0.15 + r() * 0.7) / 11 * w, h * (0.79 + r() * 0.13), h * (0.6 + r() * 0.6), h * (0.2 + r() * 0.2));
  const hz = c.createLinearGradient(0, h * 0.82, 0, h); hz.addColorStop(0, 'rgba(214,240,251,0)'); hz.addColorStop(1, 'rgba(206,238,250,.85)'); c.fillStyle = hz; c.fillRect(0, h * 0.82, w, h * 0.18);
  for (let i = 0; i < 26; i++) {
    const x = (i + 0.2 + r() * 0.6) / 26 * w, iw = h * (0.22 + r() * 0.42), ih = h * (0.035 + r() * 0.07), far = r() * 0.4 + 0.18, p = Array.from({ length: 23 }, (_, k) => { const u = k / 22; return Math.sin(u * Math.PI) ** 0.7 * (0.45 + 0.55 * Math.abs(Math.sin(u * 5 + i * 1.7))) * (0.86 + r() * 0.28); });
    for (const dx of [-w, 0, w]) {
      const shape = () => { c.beginPath(); c.moveTo(x + dx - iw / 2, h); p.forEach((q, k) => c.lineTo(x + dx - iw / 2 + iw * k / 22, h - q * ih)); c.lineTo(x + dx + iw / 2, h); c.closePath(); };
      shape(); const q = c.createLinearGradient(0, h - ih, 0, h); q.addColorStop(0, mix('#4f9a4a', '#a8d4ee', far)); q.addColorStop(0.6, mix('#6fa85a', '#a8d4ee', far)); q.addColorStop(1, mix('#c0a27c', '#a8d4ee', far)); c.fillStyle = q; c.fill();
      if (dx === 0) { c.save(); shape(); c.clip(); for (let k = 0; k < 60; k++) { c.fillStyle = mix(r() < 0.5 ? '#2f7a44' : '#b7d468', '#a8d4ee', far + 0.1); c.globalAlpha = 0.5; c.beginPath(); c.arc(x + (r() - 0.5) * iw, h - r() * ih * 0.9, ih * (0.03 + r() * 0.08), 0, TAU); c.fill(); } c.restore(); c.globalAlpha = 1; }
    }
  }
});
