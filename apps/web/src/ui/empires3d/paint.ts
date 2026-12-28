// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, LinearFilter, RGBAFormat, LinearMipmapLinearFilter, Matrix4, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BERRY, GOLD, N, ROCK, TREE, WATER, fbm, heightAt, type Land } from '../../lib/games/empires';

/**
 * Everything of Empires that is painted and not modelled: stone, wood, roofs and fields as small pictures made here
 * (no picture file is downloaded), the relief that goes with each of them, and the colours of the whole land.
 */
const canvasOf = (S: number) => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** The relief of a picture: what is bright stands out. */
export function reliefOf(src: HTMLCanvasElement, strength: number): CanvasTexture {
  const S = src.width, d = src.getContext('2d')!.getImageData(0, 0, S, S).data, out = canvasOf(S), ctx = out.getContext('2d')!, img = ctx.createImageData(S, S), o = img.data;
  const lum = (x: number, y: number) => { const i = (((y + S) % S) * S + ((x + S) % S)) * 4; return (d[i] * 0.3 + d[i + 1] * 0.5 + d[i + 2] * 0.2) / 255; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength, dy = (lum(x, y + 1) - lum(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(out); t.wrapS = t.wrapT = RepeatWrapping; return t;
}
export interface Skin { map: CanvasTexture; relief: CanvasTexture }
function skin(S: number, strength: number, draw: (c: CanvasRenderingContext2D, S: number) => void): Skin {
  const cv = canvasOf(S), c = cv.getContext('2d')!; draw(c, S);
  const map = new CanvasTexture(cv); map.colorSpace = SRGBColorSpace; map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 4;
  return { map, relief: reliefOf(cv, strength) };
}
/** Small spots all over, so that no wall is one flat colour. */
const grain = (c: CanvasRenderingContext2D, S: number, n: number, dark: string, light: string, size = 2) => { for (let i = 0; i < n; i++) { c.fillStyle = Math.random() < 0.5 ? dark : light; c.globalAlpha = rnd(0.04, 0.16); c.fillRect(rnd(0, S), rnd(0, S), rnd(1, size), rnd(1, size)); } c.globalAlpha = 1; };
const grey = (v: number, warm = 6) => `rgb(${v + warm},${v},${v - warm})`;

export function skins() {
  const stone = skin(256, 5, (c, S) => {
    c.fillStyle = '#5d584f'; c.fillRect(0, 0, S, S);
    for (let r = 0; r < 8; r++) for (let x = -40 + (r % 2) * 22; x < S;) { const w = rnd(34, 62); c.fillStyle = grey(rnd(128, 178), rnd(2, 10)); c.fillRect(x + 2, r * 32 + 2, w - 3, 29); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x + 2, r * 32 + 2, w - 3, 3); c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x + 2, r * 32 + 27, w - 3, 4); x += w; }
    grain(c, S, 2600, '#2f2a24', '#efe9da', 3);
  });
  const planks = skin(256, 4, (c, S) => {
    for (let x = 0; x < S; x += 32) { const v = rnd(0, 26); c.fillStyle = `rgb(${118 + v},${84 + v * 0.8},${52 + v * 0.5})`; c.fillRect(x, 0, 32, S); c.fillStyle = '#2c1c10'; c.fillRect(x, 0, 2, S); for (let n = 0; n < 9; n++) { c.fillStyle = `rgba(40,24,10,${rnd(0.06, 0.2)})`; c.fillRect(x + rnd(3, 30), 0, 1, S); } }
    grain(c, S, 900, '#24150a', '#e2c79a', 2);
  });
  const tiles = skin(256, 6, (c, S) => {
    c.fillStyle = '#33190f'; c.fillRect(0, 0, S, S);
    for (let r = 0; r < 12; r++) for (let x = -16 + (r % 2) * 11; x < S; x += 22) { const v = rnd(-26, 24), old = Math.random() < 0.12 ? 26 : 0; c.fillStyle = `rgb(${134 + v - old},${74 + v * 0.7},${54 + v * 0.55})`; c.beginPath(); c.roundRect(x + 1, r * 21.4 - 4, 20, 24, [0, 0, 9, 9]); c.fill(); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x + 1, r * 21.4 + 17, 20, 3); }
    grain(c, S, 2600, '#1c0f0a', '#d9b796', 3); for (let n = 0; n < 26; n++) { c.fillStyle = `rgba(74,84,48,${rnd(0.06, 0.2)})`; c.beginPath(); c.ellipse(rnd(0, S), rnd(0, S), rnd(6, 26), rnd(4, 12), 0, 0, 7); c.fill(); }
  });
  const thatch = skin(256, 4, (c, S) => {
    c.fillStyle = '#8d7440'; c.fillRect(0, 0, S, S);
    for (let n = 0; n < 2600; n++) { const v = rnd(-38, 30); c.strokeStyle = `rgba(${142 + v},${120 + v},${76 + v * 0.7},${rnd(0.35, 0.9)})`; c.lineWidth = rnd(0.8, 2); const x = rnd(0, S), y = rnd(-20, S); c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd(-3, 3), y + rnd(14, 40)); c.stroke(); }
    for (let r = 1; r < 4; r++) { c.fillStyle = 'rgba(40,28,10,.3)'; c.fillRect(0, r * 64 - 3, S, 5); }
  });
  const plaster = skin(256, 3, (c, S) => {
    c.fillStyle = '#d6cbb0'; c.fillRect(0, 0, S, S); grain(c, S, 1800, '#7c6f55', '#fffaf0', 5);
    c.strokeStyle = '#4a321e'; c.lineWidth = 15; c.strokeRect(6, 6, S - 12, S - 12); c.lineWidth = 12; c.beginPath(); c.moveTo(S / 2, 0); c.lineTo(S / 2, S); c.moveTo(0, S * 0.56); c.lineTo(S, S * 0.56); c.moveTo(10, S * 0.56); c.lineTo(S / 2, S - 8); c.moveTo(S - 10, S * 0.56); c.lineTo(S / 2, S - 8); c.stroke();
    c.fillStyle = '#2b2620'; c.fillRect(S * 0.16, S * 0.14, S * 0.2, S * 0.3); c.fillRect(S * 0.64, S * 0.14, S * 0.2, S * 0.3); c.fillStyle = '#c9a24a'; c.globalAlpha = 0.5; c.fillRect(S * 0.18, S * 0.16, S * 0.07, S * 0.26); c.fillRect(S * 0.66, S * 0.16, S * 0.07, S * 0.26); c.globalAlpha = 1;
  });
  const field = skin(256, 5, (c, S) => {
    c.fillStyle = '#5b4026'; c.fillRect(0, 0, S, S); grain(c, S, 2200, '#2c1c0e', '#a98b62', 3);
    for (let y = 8; y < S; y += 26) { c.fillStyle = 'rgba(30,18,8,.4)'; c.fillRect(0, y + 13, S, 7); for (let x = 0; x < S; x += rnd(5, 9)) { c.fillStyle = `rgb(${rnd(88, 140)},${rnd(140, 180)},${rnd(40, 70)})`; c.beginPath(); c.ellipse(x, y + rnd(-2, 2), rnd(3, 5), rnd(4, 7), rnd(0, 3), 0, 7); c.fill(); } }
  });
  const leaves = skin(128, 3, (c, S) => { c.fillStyle = '#7d9562'; c.fillRect(0, 0, S, S); for (let n = 0; n < 900; n++) { const v = rnd(-60, 70); c.fillStyle = `rgba(${150 + v},${190 + v},${120 + v},${rnd(0.3, 0.9)})`; c.beginPath(); c.ellipse(rnd(0, S), rnd(0, S), rnd(2, 5), rnd(1, 3), rnd(0, 3), 0, 7); c.fill(); } });
  const rock = skin(128, 6, (c, S) => { c.fillStyle = '#8c8880'; c.fillRect(0, 0, S, S); grain(c, S, 1500, '#3a3630', '#f4f0e6', 7); for (let n = 0; n < 16; n++) { c.strokeStyle = 'rgba(30,26,22,.4)'; c.lineWidth = rnd(0.6, 1.6); c.beginPath(); let x = rnd(0, S), y = rnd(0, S); c.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd(-16, 16); y += rnd(4, 18); c.lineTo(x, y); } c.stroke(); } });
  // The ground from near: blades and crumbs, the same in every direction, brightness only.
  const ground = skin(256, 7, (c, S) => { c.fillStyle = '#808080'; c.fillRect(0, 0, S, S); for (let n = 0; n < 5200; n++) { const v = Math.floor(rnd(70, 190)); c.strokeStyle = `rgba(${v},${v},${v},${rnd(0.25, 0.7)})`; c.lineWidth = rnd(0.6, 1.6); const x = rnd(0, S), y = rnd(0, S), a = rnd(0, 6.3), l = rnd(2, 7); for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { c.beginPath(); c.moveTo(x + ox, y + oy); c.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); c.stroke(); } } });
  const ripples = skin(256, 2.2, (c, S) => { const img = c.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (const [fx, fy, p] of [[3, 1, 0], [1, 4, 2], [5, 3, 4], [2, 7, 1], [7, 2, 3]]) v += Math.sin((x * fx + y * fy) / S * 6.2832 + p + Math.sin((x * fy - y * fx) / S * 6.2832) * 1.3); const g = 128 + v * 22, i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = g; img.data[i + 3] = 255; } c.putImageData(img, 0, 0); });
  // A soft round spot for smoke and dust.
  const puffC = canvasOf(64), pc = puffC.getContext('2d')!, gr = pc.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); pc.fillStyle = gr; pc.fillRect(0, 0, 64, 64);
  const puff: Texture = new CanvasTexture(puffC);
  // Cut-out pictures for what grows: the colour comes from the tree, here is only light and dark. The strip at the
  // bottom is solid, for trunks.
  const cut = (S: number, draw: (c: CanvasRenderingContext2D, S: number) => void) => {
    const cv = canvasOf(S), c = cv.getContext('2d')!; draw(c, S); const d = c.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = y >= S - 6 ? 255 : d[i + 3]; for (let k = 0; k < 3; k++) out[o + k] = a === 0 ? 120 : y >= S - 6 ? 200 : d[i + k]; out[o + 3] = a; }
    const t = new DataTexture(out, S, S, RGBAFormat); t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
  };
  const leaf = (c: CanvasRenderingContext2D, x: number, y: number, a: number, l: number, v: number) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = `rgb(${v},${v},${v * 0.9})`; c.beginPath(); c.moveTo(0, -l); c.quadraticCurveTo(l * 0.62, -l * 0.1, 0, l); c.quadraticCurveTo(-l * 0.62, -l * 0.1, 0, -l); c.fill(); c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, -l); c.lineTo(0, l); c.stroke(); c.restore(); };
  const foliage = cut(256, (c, S) => { for (let n = 0; n < 330; n++) { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * S * 0.42, k = n / 330; leaf(c, S / 2 + Math.cos(a) * r, S / 2 - 3 + Math.sin(a) * r, rnd(0, 6.283), rnd(9, 15), 96 + k * 110 + rnd(-24, 24)); } });
  const needles = cut(256, (c, S) => {
    const twig = (x: number, y: number, a: number, l: number, deep: number) => { const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l; c.strokeStyle = '#6b6152'; c.lineWidth = deep ? 1.5 : 3; c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke(); for (let t = 0.04; t < 1; t += 5 / l) for (const s of [-1, 1]) { const v = rnd(110, 215), q = a + s * rnd(0.6, 1), m = 13 * (1 - t * 0.45); c.strokeStyle = `rgb(${v},${v},${v * 0.95})`; c.lineWidth = 2.1; const X = x + Math.cos(a) * l * t, Y = y + Math.sin(a) * l * t; c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(q) * m, Y + Math.sin(q) * m); c.stroke(); } };
    for (let n = 0; n < 7; n++) { const t = 0.1 + n * 0.12; for (const s of [-1, 1]) twig(S / 2, S * 0.05 + t * S * 0.85, Math.PI / 2 + s * 1, S * 0.42 * (1 - t * 0.55), 1); } twig(S / 2, 6, Math.PI / 2, S * 0.88, 0);
  });
  const blades = cut(128, (c, S) => { for (let n = 0; n < 46; n++) { const v = rnd(120, 225), x = rnd(S * 0.18, S * 0.82), h = rnd(S * 0.35, S * 0.86), b = rnd(-22, 22); c.fillStyle = `rgb(${v},${v},${v * 0.85})`; c.beginPath(); c.moveTo(x - 2.4, S - 6); c.quadraticCurveTo(x + b * 0.2, S - h * 0.6, x + b, S - h); c.quadraticCurveTo(x + b * 0.3 + 2, S - h * 0.55, x + 2.4, S - 6); c.fill(); } });
  // Trodden earth: mottled, with a ragged edge that goes over into the grass.
  const earthC = canvasOf(256), ec = earthC.getContext('2d')!, ei = ec.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const r = Math.hypot(x - 128, y - 128) / 128, n = fbm(x * 0.045, y * 0.045, 3, 4), m = fbm(x * 0.2, y * 0.2, 8, 2), a = Math.min(1, Math.max(0, (1 - r - (n - 0.3) * 0.9) * 2.6)), i = (y * 256 + x) * 4, k = 0.72 + m * 0.5; ei.data[i] = 118 * k; ei.data[i + 1] = 98 * k; ei.data[i + 2] = 68 * k; ei.data[i + 3] = Math.min(1, (1 - r) * 5) * a * 225; }
  ec.putImageData(ei, 0, 0); const earth: Texture = new CanvasTexture(earthC); earth.colorSpace = SRGBColorSpace;
  return { stone, planks, tiles, thatch, plaster, field, leaves, rock, ground, ripples, puff, earth, foliage, needles, blades };
}

const C = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const GRASS_A = C('#55702f'), GRASS_B = C('#667c38'), DRY = C('#8c8750'), FLOOR = C('#474326'), SAND = C('#c9b98b'), BED = C('#6e7a58'), DEEP = C('#1f4650'), STONE_A = C('#8f8b82'), STONE_B = C('#6b665d'), DIRT = C('#8d7650');
/** The colours of the whole land as one picture, seen from above: meadows, dry spots, the floor of the woods, sand at the water, rock. */
export function landPicture(land: Land, seed: number, S: number, bases: { x: number; y: number }[]): CanvasTexture {
  const cv = canvasOf(S), ctx = cv.getContext('2d')!, img = ctx.createImageData(S, S), o = img.data;
  const wood = new Float32Array(N * N), rock = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { wood[i] = land.kind[i] === TREE ? 1 : land.kind[i] === BERRY ? 0.5 : 0; rock[i] = land.kind[i] === ROCK ? 1 : land.kind[i] === GOLD ? 0.7 : 0; }
  const soft = (a: Float32Array, x: number, y: number) => { const fx = Math.min(N - 1.001, Math.max(0, x - 0.5)), fy = Math.min(N - 1.001, Math.max(0, y - 0.5)), xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, v = fy - yi, i = yi * N + xi; return a[i] * (1 - u) * (1 - v) + a[i + 1] * u * (1 - v) + a[i + N] * (1 - u) * v + a[i + N + 1] * u * v; };
  const step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const col = [0, 0, 0], to = (c: number[], t: number) => { col[0] += (c[0] - col[0]) * t; col[1] += (c[1] - col[1]) * t; col[2] += (c[2] - col[2]) * t; };
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = (px + 0.5) / S * N, y = (py + 0.5) / S * N, h = heightAt(land, x, y), big = fbm(x * 0.11, y * 0.11, seed + 9, 3), fine = fbm(x * 1.7, y * 1.7, seed + 4, 2);
    col[0] = GRASS_A[0]; col[1] = GRASS_A[1]; col[2] = GRASS_A[2];
    to(GRASS_B, step(0.35, 0.7, fine)); to(DRY, step(0.52, 0.78, big) * 0.75);
    to(FLOOR, Math.min(1, soft(wood, x, y) * 1.1) * 0.8);
    let town = 0; for (const b of bases) town = Math.max(town, 1 - step(2.5, 7, Math.hypot(x - b.x, y - b.y))); to(DIRT, town * (0.35 + fine * 0.5));
    const r = soft(rock, x, y); if (r > 0.02) { to(fbm(x * 0.9, y * 3.1, seed + 2, 2) > 0.5 ? STONE_A : STONE_B, step(0.15, 0.6, r)); }
    to(SAND, 1 - step(0.06, 0.42, h));
    if (h < 0.04) { to(BED, step(0.04, -0.2, h)); to(DEEP, step(-0.2, -1.6, h)); }
    const k = 0.86 + fine * 0.28, i = (py * S + px) * 4;
    o[i] = col[0] * k; o[i + 1] = col[1] * k; o[i + 2] = col[2] * k; o[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.minFilter = LinearMipmapLinearFilter; t.flipY = false;
  return t;
}
/** The colours of the small map: one dot per tile. */
export function miniPicture(land: Land): HTMLCanvasElement {
  const cv = canvasOf(N), ctx = cv.getContext('2d')!, img = ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const k = land.kind[i], c = k === WATER ? [46, 104, 128] : k === TREE ? [44, 84, 40] : k === ROCK ? [120, 116, 108] : k === GOLD ? [226, 186, 60] : k === BERRY ? [170, 60, 80] : [104 + land.tone[i] * 14, 142 + land.tone[i] * 10, 70]; img.data.set([c[0], c[1], c[2], 255], i * 4); }
  ctx.putImageData(img, 0, 0); return cv;
}

// ---------- shapes ----------
const M = new Matrix4();
/** A shape put somewhere, turned, ready to be joined with others. */
export function at(g: BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g.clone();
  if (rx) q.applyMatrix4(M.makeRotationX(rx)); if (rz) q.applyMatrix4(M.makeRotationZ(rz)); if (ry) q.applyMatrix4(M.makeRotationY(ry));
  q.applyMatrix4(M.makeTranslation(x, y, z)); return q;
}
/** One colour for every corner of a shape, darker towards the ground if asked. */
export function tint(g: BufferGeometry, r: number, gr: number, b: number, shade = 0, low = 0, high = 1): BufferGeometry {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 1 - shade * (1 - Math.min(1, Math.max(0, (p.getY(i) - low) / (high - low)))); c[i * 3] = r * k; c[i * 3 + 1] = gr * k; c[i * 3 + 2] = b * k; }
  g.setAttribute('color', new BufferAttribute(c, 3)); return g;
}
export const join = (list: BufferGeometry[]) => { const g = mergeGeometries(list, false)!; for (const q of list) q.dispose(); return g; };
/** A roof with two slopes; the ridge runs along x. */
export function gable(w: number, d: number, h: number, rep = 2): BufferGeometry {
  const a = w / 2, b = d / 2, s = Math.hypot(b, h) / d * rep;
  const pos = [-a, 0, b, a, 0, b, a, h, 0, -a, 0, b, a, h, 0, -a, h, 0, a, 0, -b, -a, 0, -b, -a, h, 0, a, 0, -b, -a, h, 0, a, h, 0, -a, 0, -b, -a, 0, b, -a, h, 0, a, 0, b, a, 0, -b, a, h, 0];
  const uv = [0, 0, rep, 0, rep, s, 0, 0, rep, s, 0, s, 0, 0, rep, 0, rep, s, 0, 0, rep, s, 0, s, 0, 0, 1, 0, 0.5, 0.6, 0, 0, 1, 0, 0.5, 0.6];
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); return g;
}
/** Pushes the corners of a round shape in and out, so that it looks grown and not turned. */
export function lumpy(g: BufferGeometry, amount: number, seed: number, freq = 2.2, round = false): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (fbm(x * freq + 7, y * freq + z * freq * 1.3 + 3, seed, 2) - 0.5) * 2 * amount; p.setXYZ(i, x * k, y * k, z * k); }
  if (!round) g.computeVertexNormals();
  return g;
}
/** A flat piece with a cut-out picture, turned outwards, lit as if it were part of a round crown. */
export function card(w: number, h: number, x: number, y: number, z: number, ry: number, rx: number, rz: number, cx: number, cy: number, cz: number, shade: number): BufferGeometry {
  const g = new BufferGeometry(), a = w / 2, b = h / 2; g.setAttribute('position', new BufferAttribute(new Float32Array([-a, -b, 0, a, -b, 0, a, b, 0, -a, -b, 0, a, b, 0, -a, b, 0]), 3));
  const lo = 0.03; g.setAttribute('uv', new BufferAttribute(new Float32Array([0, lo, 1, lo, 1, 1, 0, lo, 1, 1, 0, 1]), 2));
  if (rz) g.applyMatrix4(M.makeRotationZ(rz)); if (rx) g.applyMatrix4(M.makeRotationX(rx)); if (ry) g.applyMatrix4(M.makeRotationY(ry)); g.applyMatrix4(M.makeTranslation(x, y, z));
  const p = g.getAttribute('position'), n = new Float32Array(18), c = new Float32Array(18);
  for (let i = 0; i < 6; i++) { const X = p.getX(i) - cx, Y = p.getY(i) - cy + 0.15, Z = p.getZ(i) - cz, l = Math.hypot(X, Y, Z) || 1; n.set([X / l, Y / l, Z / l], i * 3); c.set([shade, shade, shade], i * 3); }
  g.setAttribute('normal', new BufferAttribute(n, 3)); g.setAttribute('color', new BufferAttribute(c, 3)); return g;
}
/** Points a shape at the solid strip of a cut-out picture. */
export function solid(g: BufferGeometry): BufferGeometry { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.008); return g; }
