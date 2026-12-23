// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BRICK, BRUTE, DOOR, EMPTY, HEALTH, KINDS, SPITTER, STONE, cast, hit, sees, type Game } from '../lib/games/cellars';

/**
 * The picture of Cellars: what you see from where you stand.
 *
 * The cellar itself is counted point by point into a picture of half the screen's sharpness, which is then
 * stretched over the canvas in one go; that costs the same on every device, with or without a fast graphics
 * chip. First the floor and the ceiling: every row of the picture lies at one distance. Then the walls, column
 * by column: for every column one look from your place to the first wall, and a strip of that wall's picture
 * as tall as the wall is near. Over that come what stands and lies in the cellars, from far to near and
 * hidden where a wall is nearer, then your own hand with the wand, and the numbers.
 *
 * The cellars are dark. Light comes from the lamp you carry (it reaches a few cells) and from torches on the
 * walls; how much of it falls on every corner of every cell is counted once per level. All the wall, floor and
 * ceiling pictures are painted here by the program itself when the game opens; there are no picture files.
 */
const GOLD = '#e0a526', RED = '#d95a48', DARK = '#161b24', GREEN = '#5fb24c', PURPLE = '#8f66dc', ORANGE = '#e08a2e';
/** How wide the picture looks: half the width of the view at one cell's distance. */
const PLANE = 0.66;
/** The colour of the dark, and how many steps from dark to full light a wall picture is kept in. */
const NIGHT = [7, 9, 15], STEPS = 14;
/** The lamp in your hand: how bright next to you, and how fast it fades with the distance. The cellar's own dim light. */
const LAMP = 0.9, FADE = 0.15, DIM = 0.06;
/** Side of a wall picture and of a floor picture, in pixels. */
const TS = 128, FS = 64;

type Ctx = CanvasRenderingContext2D;
const sheet = (w: number, h: number) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
/** Numbers that look like chance but are the same every time, so the walls look the same on every device. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = (a: number, b: number) => { let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const tone = (r: number, g: number, b: number, k: number) => `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
/** Fine grain over a whole picture, so that no surface is flat. */
function grain(x: Ctx, size: number, amount: number, r: () => number) {
  const im = x.getImageData(0, 0, size, size), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(im, 0, 0);
}
/** One stone or brick: its own shade, lighter at the top, with a lit edge above and a dark one below. Drawn twice where it runs over the right edge, so the picture repeats without a seam. */
function block(x: Ctx, bx: number, by: number, w: number, h: number, rgb: number[], k: number, round: number) {
  for (const off of bx + w > TS ? [0, -TS] : [0]) {
    const g = x.createLinearGradient(0, by, 0, by + h);
    g.addColorStop(0, tone(rgb[0], rgb[1], rgb[2], k * 1.12)); g.addColorStop(1, tone(rgb[0], rgb[1], rgb[2], k * 0.84));
    x.fillStyle = g; x.beginPath(); x.roundRect(bx + off + 1.5, by + 1.5, w - 3, h - 3, round); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(bx + off + 3, by + 2, w - 6, 1.5);
    x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(bx + off + 3, by + h - 3.5, w - 6, 1.5);
  }
}
function stones(r: () => number) {
  const k = sheet(TS, TS), x = k.getContext('2d')!;
  x.fillStyle = '#20252d'; x.fillRect(0, 0, TS, TS);
  for (let row = 0; row < 2; row++) for (let n = 0; n < 2; n++) block(x, n * 64 + row * 32, row * 64, 64, 64, [112, 126, 146], 0.82 + r() * 0.3, 5);
  // Pits and a crack or two.
  for (let n = 0; n < 70; n++) { x.fillStyle = r() < 0.6 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.1)'; x.fillRect(r() * TS, r() * TS, 1 + r() * 2, 1 + r() * 2); }
  x.strokeStyle = 'rgba(0,0,0,0.4)'; x.lineWidth = 1;
  for (let n = 0; n < 2; n++) { let px = 12 + r() * 100, py = 8 + r() * 30; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 5; s++) { px += (r() - 0.5) * 12; py += 4 + r() * 6; x.lineTo(px, py); } x.stroke(); }
  grain(x, TS, 18, r);
  return k;
}
function moss(base: HTMLCanvasElement, r: () => number) {
  const k = sheet(TS, TS), x = k.getContext('2d')!;
  x.drawImage(base, 0, 0);
  for (let n = 0; n < 60; n++) { const low = r() * r(); x.fillStyle = `rgba(${60 + r() * 30},${118 + r() * 40},${58 + r() * 20},${0.25 + r() * 0.35})`; x.beginPath(); x.arc(r() * TS, TS - low * 70, 2 + r() * 6, 0, Math.PI * 2); x.fill(); }
  // Damp runs down from the joint.
  for (let n = 0; n < 4; n++) { const px = r() * TS; x.fillStyle = 'rgba(10,20,26,0.22)'; x.fillRect(px, 62, 2 + r() * 2, 20 + r() * 40); }
  return k;
}
function torch(base: HTMLCanvasElement, flick: number) {
  const k = sheet(TS, TS), x = k.getContext('2d')!;
  x.drawImage(base, 0, 0);
  // The light it throws on its own wall.
  const g = x.createRadialGradient(64, 40, 2, 64, 44, 62);
  g.addColorStop(0, 'rgba(255,196,96,0.75)'); g.addColorStop(0.4, 'rgba(255,150,50,0.28)'); g.addColorStop(1, 'rgba(255,140,40,0)');
  x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(0, 0, TS, TS); x.globalCompositeOperation = 'source-over';
  // An iron holder with a wooden stick in it.
  x.fillStyle = '#15181d'; x.fillRect(60, 66, 8, 30); x.fillRect(52, 92, 24, 5);
  x.beginPath(); x.moveTo(52, 60); x.lineTo(76, 60); x.lineTo(71, 70); x.lineTo(57, 70); x.closePath(); x.fill();
  x.fillStyle = '#6b4424'; x.fillRect(60.5, 50, 7, 12);
  // The flame, two shapes one in the other; it leans a little from picture to picture.
  const lean = flick ? 3 : -2, tall = flick ? 30 : 26;
  const flame = (w: number, h: number, colour: string) => { x.fillStyle = colour; x.beginPath(); x.moveTo(64 - w, 54); x.bezierCurveTo(64 - w * 1.3, 54 - h * 0.5, 64 + lean - 2, 54 - h * 0.7, 64 + lean, 54 - h); x.bezierCurveTo(64 + lean + 2, 54 - h * 0.6, 64 + w * 1.3, 54 - h * 0.5, 64 + w, 54); x.quadraticCurveTo(64, 60, 64 - w, 54); x.fill(); };
  flame(9, tall, '#ff8a1e'); flame(6, tall * 0.72, '#ffc23a'); flame(3, tall * 0.42, '#fff3c0');
  return k;
}
function bricks(r: () => number, worn: boolean) {
  const k = sheet(TS, TS), x = k.getContext('2d')!;
  x.fillStyle = '#2c201c'; x.fillRect(0, 0, TS, TS);
  for (let row = 0; row < 8; row++) for (let n = 0; n < 4; n++) {
    const dark = worn && r() < 0.14;
    block(x, n * 32 + (row % 2) * 16, row * 16, 32, 16, dark ? [92, 58, 50] : [172 + r() * 18, 92 + r() * 16, 66 + r() * 12], 0.8 + r() * 0.3, 2);
  }
  for (let n = 0; n < 50; n++) { x.fillStyle = r() < 0.7 ? 'rgba(0,0,0,0.2)' : 'rgba(255,230,200,0.12)'; x.fillRect(r() * TS, r() * TS, 1 + r() * 2, 1 + r()); }
  if (worn) for (let n = 0; n < 26; n++) { const low = r() * r(); x.fillStyle = `rgba(70,${110 + r() * 40},62,${0.2 + r() * 0.3})`; x.beginPath(); x.arc(r() * TS, TS - low * 50, 2 + r() * 5, 0, Math.PI * 2); x.fill(); }
  grain(x, TS, 16, r);
  return k;
}
function door(r: () => number) {
  const k = sheet(TS, TS), x = k.getContext('2d')!;
  // Four planks with their grain.
  for (let n = 0; n < 4; n++) {
    const s = 0.85 + r() * 0.3, g = x.createLinearGradient(n * 32, 0, n * 32 + 32, 0);
    g.addColorStop(0, tone(150, 98, 48, s * 0.8)); g.addColorStop(0.5, tone(150, 98, 48, s * 1.08)); g.addColorStop(1, tone(150, 98, 48, s * 0.78));
    x.fillStyle = g; x.fillRect(n * 32, 0, 32, TS);
    x.strokeStyle = 'rgba(50,28,10,0.35)'; x.lineWidth = 1;
    for (let l = 0; l < 4; l++) { const px = n * 32 + 4 + r() * 24; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + (r() - 0.5) * 8, 40, px + (r() - 0.5) * 8, 90, px + (r() - 0.5) * 4, TS); x.stroke(); }
    x.fillStyle = 'rgba(20,10,4,0.75)'; x.fillRect(n * 32, 0, 1.5, TS);
  }
  // A stone frame at both sides and on top, two iron bands with rivets, and a brass lock.
  x.fillStyle = '#2a2f38'; x.fillRect(0, 0, 7, TS); x.fillRect(TS - 7, 0, 7, TS); x.fillRect(0, 0, TS, 7);
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(7, 7, TS - 14, 1.5);
  for (const by of [26, 92]) {
    x.fillStyle = '#1d2128'; x.fillRect(7, by, TS - 14, 12);
    x.fillStyle = 'rgba(255,255,255,0.14)'; x.fillRect(7, by, TS - 14, 1.5);
    x.fillStyle = '#8b93a0'; for (let n = 0; n < 6; n++) { x.beginPath(); x.arc(17 + n * 19, by + 6, 2, 0, Math.PI * 2); x.fill(); }
  }
  x.fillStyle = '#7a5410'; x.beginPath(); x.roundRect(88, 54, 20, 26, 3); x.fill();
  x.fillStyle = GOLD; x.beginPath(); x.roundRect(89.5, 55.5, 17, 23, 2.5); x.fill();
  x.fillStyle = '#1a1206'; x.beginPath(); x.arc(98, 64, 3, 0, Math.PI * 2); x.fill(); x.fillRect(96.8, 64, 2.4, 8);
  grain(x, TS, 12, r);
  return k;
}
/** A floor or ceiling picture as three lists of numbers (red, green, blue), which the point-by-point drawing reads fastest. */
function ground(paint: (x: Ctx, r: () => number) => void, seed: number) {
  const k = sheet(FS, FS), x = k.getContext('2d', { willReadFrequently: true })!, r = dice(seed);
  paint(x, r); grain(x, FS, 14, r);
  const d = x.getImageData(0, 0, FS, FS).data, n = FS * FS, red = new Uint8Array(n), green = new Uint8Array(n), blue = new Uint8Array(n);
  for (let i = 0; i < n; i++) { red[i] = d[i * 4]; green[i] = d[i * 4 + 1]; blue[i] = d[i * 4 + 2]; }
  return { red, green, blue };
}
const flags = (x: Ctx, r: () => number) => {
  // Stone slabs, two to a cell, each row moved half a slab.
  x.fillStyle = '#17191d'; x.fillRect(0, 0, FS, FS);
  for (let row = 0; row < 2; row++) for (let n = 0; n < 2; n++) for (const off of [0, -FS]) {
    const s = 0.8 + r() * 0.35;
    x.fillStyle = tone(104, 108, 116, s); x.beginPath(); x.roundRect(n * 32 + row * 16 + off + 1, row * 32 + 1, 30, 30, 3); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(n * 32 + row * 16 + off + 3, row * 32 + 2, 26, 1);
  }
  for (let n = 0; n < 40; n++) { x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(r() * FS, r() * FS, 1 + r() * 2, 1 + r() * 2); }
};
const planks = (x: Ctx, r: () => number) => {
  // Boards overhead, with a heavy beam across every cell.
  for (let n = 0; n < 4; n++) { x.fillStyle = tone(96, 66, 40, 0.75 + r() * 0.4); x.fillRect(n * 16, 0, 16, FS); x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(n * 16, 0, 1.5, FS); }
  x.fillStyle = '#2a1c10'; x.fillRect(0, 0, FS, 9); x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(0, 9, FS, 1); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 10, FS, 3);
};

interface Paints { walls: HTMLCanvasElement[]; floor: ReturnType<typeof ground>; roof: ReturnType<typeof ground> }
// The wall pictures by number.
const P_STONE = 0, P_MOSS = 1, P_TORCH = 2, P_TORCH2 = 3, P_BRICK = 4, P_WORN = 5, P_DOOR = 6;
let paints: Paints | null = null;
/** Every wall picture in every step of light, as plain numbers (one per point), made when first needed. */
const lit: (Uint32Array | undefined)[] = [];
let plain: Uint8ClampedArray[] = [];
function painted(): Paints {
  if (paints) return paints;
  const plain = stones(dice(11));
  paints = { walls: [plain, moss(plain, dice(23)), torch(plain, 0), torch(plain, 1), bricks(dice(37), false), bricks(dice(41), true), door(dice(53))], floor: ground(flags, 61), roof: ground(planks, 73) };
  return paints;
}
function shaded(picture: number, step: number): Uint32Array {
  const at = picture * STEPS + step;
  let k = lit[at];
  if (!k) {
    if (!plain.length) plain = painted().walls.map((w) => w.getContext('2d')!.getImageData(0, 0, TS, TS).data);
    const d = plain[picture], b = Math.round((step + 1) / STEPS * 256);
    k = lit[at] = new Uint32Array(TS * TS);
    for (let i = 0; i < k.length; i++) k[i] = 0xff000000 | ((NIGHT[2] + (((d[i * 4 + 2] - NIGHT[2]) * b) >> 8)) << 16) | ((NIGHT[1] + (((d[i * 4 + 1] - NIGHT[1]) * b) >> 8)) << 8) | (NIGHT[0] + (((d[i * 4] - NIGHT[0]) * b) >> 8));
  }
  return k;
}

export interface CellarsColours { text: string; accent: string }
/** Makes the drawing for one canvas. `draw` paints one picture of the game as it is now. */
export function cellarsView(cv: HTMLCanvasElement) {
  const c = cv.getContext('2d', { alpha: false })!;
  const look = hit();
  let depth = new Float32Array(0);
  // The small picture for floor and ceiling.
  let small = sheet(2, 2), sc = small.getContext('2d')!, image = sc.createImageData(2, 2), dots = new Uint32Array(image.data.buffer);
  let dim = new Float32Array(0);
  // What belongs to one level: which wall picture every cell wears, the light on every corner and in every
  // cell, and which walls have been seen (for the small map). Counted again for a new level, a new life, and
  // when the door opens (light then falls through it).
  let of: number[] | null = null, doors = -1;
  let wear = new Uint8Array(0), corner = new Float32Array(0), glow = new Float32Array(0), seen = new Uint8Array(0);
  const learn = (g: Game, fresh: boolean) => {
    const w = g.w, h = g.h, n = w * h, open = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && g.cells[y * w + x] === EMPTY;
    if (fresh) { seen = new Uint8Array(n); wear = new Uint8Array(n); }
    // Torches: on stone walls that face a room, spread out so that no two hang close together.
    const hung: { x: number; y: number; lx: number; ly: number }[] = [];
    const places: { i: number; key: number }[] = [];
    for (let i = 0; i < n; i++) {
      const x = i % w, y = Math.floor(i / w), key = mix(i, g.level * 7919);
      if (g.cells[i] === BRICK) wear[i] = key % 3 === 0 ? P_WORN : P_BRICK;
      else if (g.cells[i] === DOOR) wear[i] = P_DOOR;
      else if (g.cells[i] === STONE) { wear[i] = key % 4 === 0 ? P_MOSS : P_STONE; if (open(x + 1, y) || open(x - 1, y) || open(x, y + 1) || open(x, y - 1)) places.push({ i, key }); }
    }
    places.sort((a, b) => a.key - b.key);
    for (const p of places) {
      const x = p.i % w, y = Math.floor(p.i / w);
      if (hung.some((t) => Math.hypot(t.x - x, t.y - y) < 4.3)) continue;
      const to = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([ax, ay]) => open(x + ax, y + ay))!;
      hung.push({ x, y, lx: x + to[0] + 0.5, ly: y + to[1] + 0.5 }); wear[p.i] = P_TORCH;
    }
    // Light in every open cell: the cellar's own dim light, and every torch that can be seen from there.
    glow = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (g.cells[i] !== EMPTY) continue;
      const x = (i % w) + 0.5, y = Math.floor(i / w) + 0.5;
      let sum = DIM;
      for (const t of hung) { const d = Math.hypot(t.lx - x, t.ly - y); if (d < 6 && sees(g, t.lx, t.ly, x, y)) sum += 0.95 / (1 + d * d * 0.42); }
      glow[i] = sum;
    }
    // On a corner: the middle of the open cells that meet there, so that light changes smoothly over a floor.
    corner = new Float32Array((w + 1) * (h + 1));
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
      let sum = 0, count = 0;
      for (const [ax, ay] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (open(x + ax, y + ay)) { sum += glow[(y + ay) * w + x + ax]; count++; }
      corner[y * (w + 1) + x] = count ? sum / count : 0;
    }
  };
  /** The light that torches throw on a place. */
  const lightAt = (g: Game, x: number, y: number) => {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h) return 0;
    const ux = x - cx, uy = y - cy, i = cy * (g.w + 1) + cx, top = corner[i] + (corner[i + 1] - corner[i]) * ux, low = corner[i + g.w + 1] + (corner[i + g.w + 2] - corner[i + g.w + 1]) * ux;
    return top + (low - top) * uy;
  };

  // The figures. Each is drawn in cells: 0, 0 is the spot on the floor it stands on, up is minus.
  const eye = (x: number, y: number, r: number, lx: number) => {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = r * 0.18; c.stroke();
    c.fillStyle = DARK; c.beginPath(); c.arc(x + lx * r * 0.35, y + r * 0.1, r * 0.52, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x + lx * r * 0.35 - r * 0.18, y - r * 0.12, r * 0.16, 0, Math.PI * 2); c.fill();
  };
  const shadow = (r: number) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.scale(1, 0.24); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.restore(); };
  /** A body colour that is round: light where the lamp falls, dark at the foot and at the edge. */
  const round = (colour: string, r: number, h: number, flash: boolean) => {
    if (flash) return '#fff';
    const g = c.createRadialGradient(-r * 0.35, -h * 0.72, r * 0.08, 0, -h * 0.45, Math.max(r, h) * 1.15);
    g.addColorStop(0, '#fff'); g.addColorStop(0.12, colour); g.addColorStop(0.62, colour); g.addColorStop(1, DARK);
    return g;
  };
  const outline = (w: number) => { c.strokeStyle = 'rgba(8,10,16,0.75)'; c.lineWidth = w; c.lineJoin = 'round'; c.stroke(); };
  const blob = (r: number, h: number, colour: string, flash: boolean) => {
    c.beginPath(); c.moveTo(-r, 0); c.bezierCurveTo(-r * 1.25, -h * 1.33, r * 1.25, -h * 1.33, r, 0); c.quadraticCurveTo(0, h * 0.08, -r, 0); c.closePath();
    c.globalAlpha *= 0.92; c.fillStyle = round(colour, r, h, flash); c.fill(); c.globalAlpha /= 0.92; outline(0.025);
    // A shine on the wet skin.
    c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.ellipse(-r * 0.36, -h * 0.74, r * 0.24, r * 0.1, -0.5, 0, Math.PI * 2); c.fill();
  };
  const figure = (kind: number, t: number, flash: boolean, wait: number) => {
    const beat = Math.sin(t * 5);
    if (kind === SPITTER) {
      // A tall one with one eye and a round mouth, which opens before it spits.
      shadow(0.34);
      c.fillStyle = flash ? '#fff' : PURPLE; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 0.22, -0.79 + beat * 0.012, 0.055, 0, Math.PI * 2); c.fill(); outline(0.02); }
      c.beginPath(); c.moveTo(-0.2, 0); c.bezierCurveTo(-0.16, -0.25, -0.3, -0.5, -0.26, -0.6 + beat * 0.01); c.arc(0, -0.58 + beat * 0.01, 0.26, Math.PI, 0); c.bezierCurveTo(0.3, -0.5, 0.16, -0.25, 0.2, 0); c.quadraticCurveTo(0, 0.04, -0.2, 0); c.closePath();
      c.fillStyle = round(PURPLE, 0.3, 0.84, flash); c.fill(); outline(0.025);
      eye(0, -0.63 + beat * 0.01, 0.115, 0);
      c.fillStyle = DARK; c.beginPath(); c.arc(0, -0.4, wait < 0.4 ? 0.09 : 0.045, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(-0.13, -0.74, 0.06, 0.03, -0.6, 0, Math.PI * 2); c.fill();
    } else if (kind === BRUTE) {
      // A big one with a frown and two teeth.
      const r = 0.42 - beat * 0.02, h = 0.8 + beat * 0.04;
      shadow(0.5); blob(r, h, ORANGE, flash);
      eye(-0.15, -0.5, 0.08, 0.6); eye(0.15, -0.5, 0.08, -0.6);
      c.strokeStyle = DARK; c.lineWidth = 0.05; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-0.28, -0.67); c.lineTo(-0.07, -0.58); c.moveTo(0.28, -0.67); c.lineTo(0.07, -0.58); c.stroke();
      c.fillStyle = DARK; c.beginPath(); c.moveTo(-0.19, -0.27); c.quadraticCurveTo(0, -0.36, 0.19, -0.27); c.quadraticCurveTo(0, -0.2, -0.19, -0.27); c.fill();
      c.fillStyle = '#fff'; for (const s of [-0.1, 0.045]) { c.beginPath(); c.moveTo(s, -0.3); c.lineTo(s + 0.055, -0.3); c.lineTo(s + 0.0275, -0.215); c.closePath(); c.fill(); }
    } else {
      // A small round one that wobbles.
      const r = 0.3 - beat * 0.02, h = 0.46 + beat * 0.04;
      shadow(0.36); blob(r, h, GREEN, flash);
      eye(-0.09, -h * 0.5, 0.064, 0.3); eye(0.09, -h * 0.5, 0.064, -0.3);
      c.strokeStyle = DARK; c.lineWidth = 0.03; c.lineCap = 'round'; c.beginPath(); c.arc(0, -h * 0.3, 0.05, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    }
  };
  /** A soft light around something that shines by itself. */
  const halo = (y: number, r: number, colour: string, strength: number) => {
    const g = c.createRadialGradient(0, y, 0, 0, y, r); g.addColorStop(0, colour); g.addColorStop(1, 'rgba(0,0,0,0)');
    const a = c.globalAlpha; c.globalAlpha = strength; c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.arc(0, y, r, 0, Math.PI * 2); c.fill(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = a;
  };
  const thing = (kind: string, t: number, col: CellarsColours) => {
    const up = -0.32 + Math.sin(t * 3) * 0.03;
    if (kind === 'exit') {
      // The way down: a stone arch with steps that lead into a light of the skin's own colour.
      halo(-0.42, 0.75, col.accent, 0.5 + Math.sin(t * 2) * 0.08);
      c.beginPath(); c.moveTo(-0.4, 0); c.lineTo(-0.4, -0.5); c.arc(0, -0.5, 0.4, Math.PI, 0); c.lineTo(0.4, 0); c.closePath(); c.fillStyle = '#39414f'; c.fill(); outline(0.03);
      c.beginPath(); c.moveTo(-0.29, 0); c.lineTo(-0.29, -0.5); c.arc(0, -0.5, 0.29, Math.PI, 0); c.lineTo(0.29, 0); c.closePath();
      const g = c.createLinearGradient(0, -0.8, 0, 0); g.addColorStop(0, DARK); g.addColorStop(1, col.accent); c.fillStyle = DARK; c.fill(); c.globalAlpha *= 0.75; c.fillStyle = g; c.fill(); c.globalAlpha /= 0.75;
      c.strokeStyle = 'rgba(8,10,16,0.6)'; c.lineWidth = 0.03; c.beginPath(); for (let n = 0; n < 4; n++) { const y = -0.06 - n * 0.1; c.moveTo(-0.29, y); c.lineTo(0.29, y); } c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 0.02; c.beginPath(); c.arc(0, -0.5, 0.345, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      return;
    }
    if (kind === 'spit') {
      halo(-0.42, 0.26, PURPLE, 0.7);
      c.fillStyle = round(PURPLE, 0.1, 0.84, false); c.beginPath(); c.arc(0, -0.42, 0.095, 0, Math.PI * 2); c.fill(); outline(0.015);
      return;
    }
    shadow(0.18);
    if (kind === 'key') {
      halo(up, 0.34, GOLD, 0.55);
      const path = () => { c.beginPath(); c.arc(-0.11, up, 0.075, 0, Math.PI * 2); c.moveTo(-0.035, up); c.lineTo(0.2, up); c.moveTo(0.1, up); c.lineTo(0.1, up + 0.08); c.moveTo(0.18, up); c.lineTo(0.18, up + 0.08); };
      c.lineCap = 'round'; c.strokeStyle = '#5a3d06'; c.lineWidth = 0.085; path(); c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 0.05; path(); c.stroke();
      c.strokeStyle = '#fff1b8'; c.lineWidth = 0.014; c.beginPath(); c.arc(-0.11, up, 0.075, Math.PI * 1.1, Math.PI * 1.6); c.stroke();
    } else if (kind === 'heart') {
      const y = up + 0.02, beat = 1 + Math.max(0, Math.sin(t * 6)) * 0.06;
      halo(up, 0.36, RED, 0.5);
      c.save(); c.translate(0, y); c.scale(beat, beat);
      c.beginPath(); c.moveTo(0, 0.15); c.bezierCurveTo(-0.28, -0.03, -0.11, -0.24, 0, -0.08); c.bezierCurveTo(0.11, -0.24, 0.28, -0.03, 0, 0.15);
      const g = c.createRadialGradient(-0.06, -0.08, 0.01, 0, 0, 0.24); g.addColorStop(0, '#ffb3a6'); g.addColorStop(0.35, RED); g.addColorStop(1, '#7a2118'); c.fillStyle = g; c.fill(); outline(0.02);
      c.restore();
    } else {
      // A cut stone with four faces.
      halo(up, 0.32, col.accent, 0.55);
      c.beginPath(); c.moveTo(0, up - 0.15); c.lineTo(0.115, up - 0.02); c.lineTo(0, up + 0.15); c.lineTo(-0.115, up - 0.02); c.closePath(); c.fillStyle = col.accent; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.moveTo(0, up - 0.15); c.lineTo(-0.115, up - 0.02); c.lineTo(0, up - 0.02); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.moveTo(0, up - 0.15); c.lineTo(0.115, up - 0.02); c.lineTo(0, up - 0.02); c.closePath(); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.moveTo(0.115, up - 0.02); c.lineTo(0, up + 0.15); c.lineTo(0, up - 0.02); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0, up - 0.15); c.lineTo(0.115, up - 0.02); c.lineTo(0, up + 0.15); c.lineTo(-0.115, up - 0.02); c.closePath(); outline(0.018);
    }
  };

  interface Seen { x: number; d: number; half: number; kind: number | string; flash: boolean; wait: number; dying: number; n: number; light: number }
  const draw = (g: Game, now: number, col: CellarsColours) => {
    const W = cv.width, H = cv.height, mid = H / 2, t = now / 1000, P = painted();
    // The small picture: half the canvas, and never more points than a phone counts through in time.
    const sw = Math.max(40, Math.min(520, Math.ceil(W / 2))), sh = Math.max(2, Math.ceil(H / W * sw / 2) * 2), half = sh / 2;
    const cols = sw, cw = W / cols, tall = W / 2 / PLANE;
    if (depth.length !== cols) depth = new Float32Array(cols);
    const shut = g.cells.reduce((n, v) => n + (v === DOOR ? 1 : 0), 0);
    if (of !== g.cells || seen.length !== g.cells.length) { of = g.cells; doors = shut; learn(g, true); } else if (doors !== shut) { doors = shut; learn(g, false); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    const dx = Math.cos(g.a), dy = Math.sin(g.a), px = -dy * PLANE, py = dx * PLANE;
    // A spark lights the cellar up for a moment.
    const lamp = LAMP * (1 + (g.flash > 0 ? g.flash / 0.12 * 0.9 : 0));

    // Floor and ceiling. Every row of the small picture lies at one distance; along it the floor is walked in equal steps.
    if (small.width !== sw || small.height !== sh) { small = sheet(sw, sh); sc = small.getContext('2d')!; image = sc.createImageData(sw, sh); dots = new Uint32Array(image.data.buffer); }
    // The sides of the picture are darker, as in the light of a lamp: counted into the light, column by column and row by row.
    if (dim.length !== sw) { dim = new Float32Array(sw); for (let x = 0; x < sw; x++) { const k = 2 * (x + 0.5) / sw - 1; dim[x] = 1 - 0.42 * k * k * k * k - 0.1 * k * k; } }
    const night = 0xff000000 | (NIGHT[2] << 16) | (NIGHT[1] << 8) | NIGHT[0], fl = P.floor, rf = P.roof, gw = g.w, gh = g.h, across = gw + 1;
    for (let y = 0; y < half; y++) {
      const far = sw / 2 / PLANE / 2 / (y + 0.5), rowF = (half + y) * sw, rowC = (half - 1 - y) * sw;
      if (far > 18) { dots.fill(night, rowC, rowC + sw); dots.fill(night, rowF, rowF + sw); continue; }
      const rim = 1 - 0.3 * ((y + 0.5) / half) ** 3, mine = lamp / (1 + far * far * FADE), stepX = far * 2 * px / sw, stepY = far * 2 * py / sw;
      let fx = g.x + far * (dx - px) + stepX / 2, fy = g.y + far * (dy - py) + stepY / 2;
      for (let x = 0; x < sw; x++, fx += stepX, fy += stepY) {
        const cx = Math.floor(fx), cy = Math.floor(fy), ux = fx - cx, uy = fy - cy;
        let b = mine;
        if (cx >= 0 && cy >= 0 && cx < gw && cy < gh) { const i = cy * across + cx, top = corner[i] + (corner[i + 1] - corner[i]) * ux, low = corner[i + across] + (corner[i + across + 1] - corner[i + across]) * ux; b += top + (low - top) * uy; }
        b *= dim[x] * rim;
        const k = b >= 1 ? 256 : (b * 256) | 0, k2 = (k * 205) >> 8, at = ((uy * FS) | 0) * FS + ((ux * FS) | 0);
        dots[rowF + x] = 0xff000000 | ((NIGHT[2] + (((fl.blue[at] - NIGHT[2]) * k) >> 8)) << 16) | ((NIGHT[1] + (((fl.green[at] - NIGHT[1]) * k) >> 8)) << 8) | (NIGHT[0] + (((fl.red[at] - NIGHT[0]) * k) >> 8));
        dots[rowC + x] = 0xff000000 | ((NIGHT[2] + (((rf.blue[at] - NIGHT[2]) * k2) >> 8)) << 16) | ((NIGHT[1] + (((rf.green[at] - NIGHT[1]) * k2) >> 8)) << 8) | (NIGHT[0] + (((rf.red[at] - NIGHT[0]) * k2) >> 8));
      }
    }

    // The walls, column by column: a strip of the wall's picture, as light as the place it stands in.
    const flick = Math.floor(t * 7) % 2, tallS = sw / 2 / PLANE;
    for (let i = 0; i < cols; i++) {
      const cam = 2 * (i + 0.5) / cols - 1, rx = dx + px * cam, ry = dy + py * cam;
      cast(g, g.x, g.y, rx, ry, look);
      const d = Math.max(0.05, look.dist); depth[i] = d;
      if (look.cell < 0) continue;
      seen[look.cell] = 1;
      let picture = g.cells[look.cell] === DOOR ? P_DOOR : wear[look.cell];
      let b = lamp / (1 + d * d * FADE) + lightAt(g, g.x + rx * (d - 0.02), g.y + ry * (d - 0.02));
      if (look.side) b *= 0.8;
      if (picture === P_TORCH) { picture += flick; if (b < 0.85) b = 0.85; }
      b *= dim[i];
      // Seen from the other side a wall's picture runs the other way, so that its lock and its torch stay where they are.
      const u = (look.side === 0 ? rx < 0 : ry > 0) ? 1 - look.u : look.u;
      const strip = shaded(picture, b >= 1 ? STEPS - 1 : Math.max(0, (b * STEPS) | 0)), tx = Math.min(TS - 1, (u * TS) | 0);
      const high = tallS / d, top = half - high / 2, y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(sh, Math.ceil(top + high - 0.5)), each = TS / high;
      let ty = (y0 + 0.5 - top) * each;
      for (let y = y0, o = y0 * sw + i; y < y1; y++, o += sw, ty += each) dots[o] = strip[((ty & 127) << 7) + tx];
    }
    sc.putImageData(image, 0, 0);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low';
    c.drawImage(small, 0, 0, sw, sh, 0, 0, W, H);

    // What stands and lies in the cellars: from far to near, and only where no wall is in front.
    const list: Seen[] = [];
    const put = (x: number, y: number, half2: number, kind: number | string, flash = false, wait = 9, dying = 0, n = 0) => {
      const rx = x - g.x, ry = y - g.y, ahead = rx * dx + ry * dy;
      if (ahead < 0.12) return;
      list.push({ x: (rx * -dy + ry * dx) / PLANE / ahead, d: ahead, half: half2, kind, flash, wait, dying, n, light: lamp / (1 + ahead * ahead * FADE) + lightAt(g, x, y) });
    };
    put(g.exit.x, g.exit.y, 0.8, 'exit');
    for (const i of g.items) if (!i.taken) put(i.x, i.y, 0.4, i.kind);
    g.monsters.forEach((m, n) => { if (!m.dead) put(m.x, m.y, KINDS[m.kind].r + 0.25, m.kind, m.hurt > 0, m.wait, m.dying, n); });
    for (const s of g.spits) put(s.x, s.y, 0.28, 'spit');
    list.sort((a, b) => b.d - a.d);
    for (const s of list) {
      const unit = tall / s.d, sx = W / 2 * (1 + s.x), x0 = Math.max(0, Math.floor((sx - s.half * unit) / cw)), x1 = Math.min(cols - 1, Math.floor((sx + s.half * unit) / cw));
      if (x1 < x0) continue;
      c.save(); c.beginPath();
      let open = -1, any = false;
      for (let i = x0; i <= x1 + 1; i++) {
        const free = i <= x1 && depth[i] > s.d;
        if (free && open < 0) open = i;
        if (!free && open >= 0) { c.rect(Math.floor(open * cw), 0, Math.floor(i * cw) - Math.floor(open * cw), H); open = -1; any = true; }
      }
      if (!any) { c.restore(); continue; }
      c.clip();
      c.translate(sx, mid + unit / 2); c.scale(unit, unit);
      // What shines by itself is seen from afar; a slime only as far as light falls on it.
      c.globalAlpha = typeof s.kind === 'string' ? Math.min(1, 0.55 + s.light) : Math.min(1, 0.22 + s.light * 1.25);
      if (typeof s.kind === 'string') thing(s.kind, t, col);
      else if (s.dying > 0) {
        // Popped: it swells, fades, and leaves a ring of drops.
        const gone = 1 - s.dying / 0.4;
        c.globalAlpha *= 1 - gone; c.save(); c.scale(1 + gone * 0.5, 1 + gone * 0.5); figure(s.kind, t + s.n, true, 9); c.restore();
        c.fillStyle = '#fff'; for (let b = 0; b < 8; b++) { const a = b * 0.79 + s.n; c.beginPath(); c.arc(Math.cos(a) * gone * 0.55, -0.35 + Math.sin(a) * gone * 0.45, 0.045 * (1 - gone * 0.5), 0, Math.PI * 2); c.fill(); }
      } else figure(s.kind, t + s.n * 1.7, s.flash, s.wait);
      c.restore();
    }
    c.globalAlpha = 1;

    // Your own hand: the wand with its glowing tip, the spark, and the mark in the middle.
    const sway = Math.sin(g.walked * 5) * H * 0.012, dip = Math.abs(Math.cos(g.walked * 5)) * H * 0.012, kick = g.flash > 0 ? H * 0.02 : 0;
    const tipX = W * 0.6 + sway, tipY = H * 0.74 + dip + kick, footX = W * 0.7 + sway, footY = H * 1.06;
    c.lineCap = 'round';
    c.strokeStyle = '#0c0e13'; c.lineWidth = H * 0.066; c.beginPath(); c.moveTo(footX, footY); c.lineTo(tipX, tipY); c.stroke();
    const wood = c.createLinearGradient(tipX - H * 0.03, tipY, tipX + H * 0.03, tipY + H * 0.01); wood.addColorStop(0, '#b27a3f'); wood.addColorStop(0.5, '#8a5a2b'); wood.addColorStop(1, '#4f3115');
    c.strokeStyle = wood; c.lineWidth = H * 0.048; c.beginPath(); c.moveTo(footX, footY); c.lineTo(tipX, tipY); c.stroke();
    // A brass ring under the tip.
    const along = (k: number) => [tipX + (footX - tipX) * k, tipY + (footY - tipY) * k];
    c.lineCap = 'butt'; c.strokeStyle = GOLD; c.lineWidth = H * 0.052; c.beginPath(); c.moveTo(...(along(0.1) as [number, number])); c.lineTo(...(along(0.16) as [number, number])); c.stroke(); c.lineCap = 'round';
    const f = g.flash > 0 ? g.flash / 0.12 : 0, pulse = 0.85 + Math.sin(t * 4) * 0.15;
    c.globalCompositeOperation = 'lighter';
    const shine = c.createRadialGradient(tipX, tipY, 0, tipX, tipY, H * (0.13 + f * 0.14)); shine.addColorStop(0, `rgba(255,214,120,${0.55 * pulse + f * 0.4})`); shine.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = shine; c.beginPath(); c.arc(tipX, tipY, H * (0.13 + f * 0.14), 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'source-over';
    const stone = c.createRadialGradient(tipX - H * 0.01, tipY - H * 0.012, 0, tipX, tipY, H * 0.034); stone.addColorStop(0, '#fff7d6'); stone.addColorStop(0.5, '#ffcf5a'); stone.addColorStop(1, '#b9740d');
    c.fillStyle = stone; c.beginPath(); c.arc(tipX, tipY, H * 0.032, 0, Math.PI * 2); c.fill();
    if (f > 0) {
      // The spark: a jagged line to the middle, bright inside and glowing outside.
      const bolt = () => { c.beginPath(); c.moveTo(tipX, tipY); for (let n = 1; n <= 5; n++) { const k = n / 5, j = n < 5 ? Math.sin(now / 9 + n * 2.3) * H * 0.022 : 0; c.lineTo(tipX + (W / 2 - tipX) * k + j, tipY + (mid - tipY) * k - j); } };
      c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
      c.globalAlpha = f * 0.45; c.strokeStyle = '#ffb347'; c.lineWidth = H * 0.035; bolt(); c.stroke();
      c.globalAlpha = f; c.strokeStyle = '#fff6d0'; c.lineWidth = H * 0.01; bolt(); c.stroke();
      const burst = c.createRadialGradient(W / 2, mid, 0, W / 2, mid, H * 0.07); burst.addColorStop(0, 'rgba(255,246,208,1)'); burst.addColorStop(1, 'rgba(255,170,60,0)');
      c.fillStyle = burst; c.beginPath(); c.arc(W / 2, mid, H * 0.07, 0, Math.PI * 2); c.fill();
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = Math.max(2, H * 0.009); c.beginPath(); c.arc(W / 2, mid, H * 0.012, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#fff'; c.globalAlpha = 0.85; c.lineWidth = Math.max(1, H * 0.0045); c.beginPath(); c.arc(W / 2, mid, H * 0.012, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;

    // Health along the bottom, the key when you have it, and a small map of the walls seen so far.
    const u = H / 100, bx = u * 3, by = H - u * 6.5, bw = W * 0.26;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.beginPath(); c.roundRect(bx - u * 0.5, by - u * 0.5, bw + u, u * 4, u * 2); c.fill();
    if (g.health > 0) {
      const fill = c.createLinearGradient(0, by, 0, by + u * 3), tint = g.health > 30 ? ['#8be276', GREEN, '#2f7a25'] : ['#ff9a8a', RED, '#8a2a1d'];
      fill.addColorStop(0, tint[0]); fill.addColorStop(0.5, tint[1]); fill.addColorStop(1, tint[2]);
      c.fillStyle = fill; c.beginPath(); c.roundRect(bx, by, Math.max(u * 3, bw * g.health / HEALTH), u * 3, u * 1.5); c.fill();
    }
    if (g.key) { c.save(); c.translate(bx + bw + u * 7, by + u * 16.2); c.scale(u * 28, u * 28); c.lineCap = 'round'; const path = () => { c.beginPath(); c.arc(-0.11, -0.52, 0.075, 0, Math.PI * 2); c.moveTo(-0.035, -0.52); c.lineTo(0.2, -0.52); c.moveTo(0.1, -0.52); c.lineTo(0.1, -0.44); c.moveTo(0.18, -0.52); c.lineTo(0.18, -0.44); }; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 0.09; path(); c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 0.055; path(); c.stroke(); c.restore(); }
    const cell = Math.max(2, Math.floor(H * 0.3 / Math.max(g.w, g.h))), mx = W - g.w * cell - u * 2.5, my = u * 2.5;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.roundRect(mx - 4, my - 4, g.w * cell + 8, g.h * cell + 8, 5); c.fill();
    for (let i = 0; i < seen.length; i++) {
      if (!seen[i] || !g.cells[i]) continue;
      c.fillStyle = g.cells[i] === DOOR ? GOLD : 'rgba(255,255,255,0.62)';
      c.fillRect(mx + (i % g.w) * cell, my + Math.floor(i / g.w) * cell, cell, cell);
    }
    c.fillStyle = col.accent; c.beginPath(); c.arc(mx + g.x * cell, my + g.y * cell, cell * 0.8, 0, Math.PI * 2); c.fill();
    c.strokeStyle = col.accent; c.lineWidth = Math.max(1, cell * 0.5); c.beginPath(); c.moveTo(mx + g.x * cell, my + g.y * cell); c.lineTo(mx + (g.x + dx * 1.6) * cell, my + (g.y + dy * 1.6) * cell); c.stroke();
    // Being hurt shows as a red edge for a moment.
    if (g.hit > 0) { const red = c.createRadialGradient(W / 2, mid, H * 0.3, W / 2, mid, Math.hypot(W, H) * 0.55); red.addColorStop(0, 'rgba(217,90,72,0)'); red.addColorStop(1, `rgba(217,90,72,${Math.min(0.75, g.hit * 2.2)})`); c.fillStyle = red; c.fillRect(0, 0, W, H); }
  };
  return { draw };
}
