// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The pixel pictures of Bomber, made dot by dot here (no picture files): five grounds, steel blocks, crates, finds,
 * the charge, the cross of fire, and four miners of our own in hard hats with a lamp: Red with a big beard, Blue with
 * goggles, Green with plaits, Yellow with a grey moustache. One cell is T by T dots. Every picture is drawn once
 * and kept; bomberView.ts only puts them down, so a frame is cheap.
 */
import { CRATE, FAR, MORE, SHIELD, SHOES } from '../lib/games/bomber';

export const T = 24;
const OUT = '#10131c';
type C = CanvasRenderingContext2D;
export type Pic = HTMLCanvasElement;
const make = (w: number, h: number, paint: (c: C) => void): Pic => { const p = document.createElement('canvas'); p.width = w; p.height = h; const c = p.getContext('2d')!; paint(c); return p; };
/** A box of dots. */
const px = (c: C, colour: string, x: number, y: number, w = 1, h = 1) => { c.fillStyle = colour; c.fillRect(x, y, w, h); };
/** Repeatable little chances, so that a picture is the same every time. */
const chance = (n: number) => { let a = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d); a ^= a >>> 15; a = Math.imul(a, 0x85ebca6b); a ^= a >>> 13; return (a >>> 0) / 4294967296; };
/** A picture out of letters: each letter is a colour of `key`, anything else is empty. */
function rows(c: C, x: number, y: number, art: string[], key: Record<string, string>, flip = false) {
  art.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const k = key[r[i]]; if (k) px(c, k, x + (flip ? r.length - 1 - i : i), y + j); } });
}
/** The dark line of one dot around everything that is painted. */
function outline(p: Pic, colour = OUT): Pic {
  const { width: w, height: h } = p, src = p.getContext('2d')!.getImageData(0, 0, w, h).data;
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 100;
  return make(w, h, (c) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1))) px(c, colour, x, y); c.drawImage(p, 0, 0); });
}

// ---------- the grounds ----------
interface Theme { a: string; b: string; blade: string; bladeHi: string; deco: 'grass' | 'snow' | 'sand' | 'flowers' | 'ember'; block: [string, string, string, string, string]; crate: [string, string, string, string]; edge: string }
/** Block: light edge, top, face, side, foot. Crate: light, wood, shade, gap. */
export const LOOKS: Theme[] = [
  { a: '#63d316', b: '#3ba41c', blade: '#2b8a16', bladeHi: '#a5f04a', deco: 'grass', block: ['#dcebff', '#a9c4f2', '#7f9fe0', '#5f7fc6', '#2e4379'], crate: ['#ffc759', '#ee9c22', '#b86a12', '#6d3a0c'], edge: '#1d6b12' },
  { a: '#f3d68a', b: '#e2b964', blade: '#b98b3a', bladeHi: '#fff0b8', deco: 'sand', block: ['#ffe9cf', '#e8b48a', '#cf8a60', '#a96545', '#5e3226'], crate: ['#ffe08a', '#d9a441', '#97691f', '#523510'], edge: '#a87a32' },
  { a: '#eef7ff', b: '#cfe3f6', blade: '#9dbfdd', bladeHi: '#ffffff', deco: 'snow', block: ['#ffffff', '#bdeaf7', '#83c9e8', '#569fcb', '#285a86'], crate: ['#ffb27a', '#d9743c', '#97431f', '#54220f'], edge: '#8fb2d2' },
  { a: '#2d6a6a', b: '#22535a', blade: '#1a4149', bladeHi: '#66d6a8', deco: 'flowers', block: ['#d9c9ff', '#a58ae6', '#7d63c6', '#5b459e', '#2b2059'], crate: ['#ffcf70', '#c98a35', '#875217', '#46280c'], edge: '#16353c' },
  { a: '#5d4a4c', b: '#4a393d', blade: '#ff7a2a', bladeHi: '#ffd45a', deco: 'ember', block: ['#c9ced9', '#8c93a5', '#686f82', '#4b5163', '#23262f'], crate: ['#ffb84d', '#d4822a', '#8d4c14', '#4b260a'], edge: '#2c2024' },
];
/** The whole ground of a field, checked in half cells, with a little growing here and there. */
export function groundPic(theme: number, w: number, h: number, seed: number): Pic {
  const L = LOOKS[theme], q = T / 2;
  return make(w * T, h * T, (c) => {
    for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) px(c, (x + y) % 2 ? L.b : L.a, x * q, y * q, q, q);
    // Loose dots, so that the squares are no flat colour.
    for (let n = 0; n < w * h * 7; n++) { const x = Math.floor(chance(seed + n * 3) * w * T), y = Math.floor(chance(seed + n * 3 + 1) * h * T); c.globalAlpha = 0.35; px(c, n % 2 ? L.bladeHi : L.blade, x, y); c.globalAlpha = 1; }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = chance(seed * 7 + y * 31 + x * 17); if (k > 0.42) continue;
      const a = x * T + 3 + Math.floor(chance(seed + x * 5 + y * 11) * 10), b = y * T + 8 + Math.floor(chance(seed + x * 13 + y * 3) * 9);
      if (L.deco === 'grass' || (L.deco === 'flowers' && k > 0.14)) rows(c, a, b, ['...h.....', 'b..bb..h.', 'bb.bb.bb.', '.bbbbbb..', '..bbbb...'], { b: L.blade, h: L.bladeHi });
      else if (L.deco === 'flowers') rows(c, a, b, ['.p.', 'pyp', '.p.', '.b.', 'bb.'], { p: k < 0.07 ? '#ff8fc8' : '#ffe27a', y: '#fff6d0', b: L.bladeHi });
      else if (L.deco === 'sand') { if (k < 0.2) rows(c, a, b, ['bbb...bbb', '...bbb...'], { b: L.blade }); else rows(c, a, b, ['.hh.', 'hbbb', 'bbbb'], { b: L.blade, h: L.bladeHi }); }
      else if (L.deco === 'snow') rows(c, a, b, k < 0.2 ? ['..hh..', '.hhhh.', 'bbbbbb'] : ['b.b', '.b.', 'b.b'], { b: L.blade, h: L.bladeHi });
      else rows(c, a, b, k < 0.2 ? ['b.....', '.bh...', '..bhb.', '....bb'] : ['.dd.', 'dddd'], { b: L.blade, h: L.bladeHi, d: '#362a2d' });
    }
  });
}
/** A corner is cut off, and the block has a dark line around it. */
const plate = (c: C, colour: string) => { px(c, colour, 1, 0, T - 2, T); px(c, colour, 0, 1, T, T - 2); };
export function blockPic(theme: number): Pic {
  const [hi, top, face, side, foot] = LOOKS[theme].block;
  return make(T, T, (c) => {
    plate(c, OUT);
    px(c, face, 1, 1, T - 2, T - 2);
    // Four slopes around a flat face.
    for (let n = 0; n < 5; n++) { px(c, top, 1 + n, 1 + n, T - 2 - n * 2, 1); px(c, n < 3 ? top : face, 1 + n, 1 + n, 1, T - 2 - n * 2); px(c, side, T - 2 - n, 1 + n, 1, T - 2 - n * 2); px(c, foot, 1 + n, T - 2 - n, T - 2 - n * 2, 1); }
    px(c, face, 6, 6, T - 12, T - 12);
    px(c, hi, 2, 1, T - 5, 1); px(c, hi, 1, 2, 1, T - 7); px(c, hi, 6, 6, T - 12, 1); px(c, hi, 6, 6, 1, 7);
    // Light across the steel.
    for (let n = 0; n < 9; n++) { px(c, top, 7 + n, 16 - n, 2, 1); if (n > 1 && n < 7) px(c, hi, 9 + n, 17 - n, 1, 1); }
    px(c, hi, 3, 3, 2, 1); px(c, hi, 3, 4); px(c, side, 7, T - 7, T - 13, 1);
  });
}
export function cratePic(theme: number): Pic {
  const [hi, wood, shade, gap] = LOOKS[theme].crate;
  return make(T, T, (c) => {
    plate(c, OUT); px(c, wood, 1, 1, T - 2, T - 2);
    px(c, gap, 4, 4, T - 8, T - 8);
    for (let n = 0; n < 3; n++) px(c, shade, 5 + n * 5, 4, 4, T - 8);
    // The cross: two boards with a dark line beside them, the second one over the first.
    for (const d of [1, -1]) for (let n = -2; n < T - 6; n++) { const y = d > 0 ? T - 5 - n : 4 + n; if (y < 4 || y > T - 5) continue; const x = 2 + n; px(c, gap, x, y, 6, 1); px(c, wood, x + 1, y, 4, 1); px(c, hi, x + (d > 0 ? 1 : 4), y, 1, 1); }
    // The frame on top of the cross, with its light and its nails.
    for (const [x, y, w, h] of [[1, 1, T - 2, 4], [1, T - 5, T - 2, 4], [1, 1, 3, T - 2], [T - 4, 1, 3, T - 2]]) px(c, wood, x, y, w, h);
    px(c, hi, 1, 1, T - 2, 1); px(c, hi, 1, 1, 1, T - 2); px(c, shade, 4, 4, T - 8, 1); px(c, gap, 4, 5, T - 8, 1); px(c, hi, 4, T - 5, T - 8, 1); px(c, gap, 4, T - 6, T - 8, 1); px(c, gap, 4, 5, 1, T - 10); px(c, gap, T - 5, 5, 1, T - 10); px(c, shade, 1, T - 2, T - 2, 1); px(c, shade, T - 2, 2, 1, T - 3);
    for (const [x, y] of [[2, 2], [T - 4, 2], [2, T - 4], [T - 4, T - 4]]) { px(c, OUT, x, y, 2, 2); px(c, '#e9eef7', x, y); }
  });
}

// ---------- the finds ----------
const SIGN: Record<number, { c: [string, string, string]; art: string[] }> = {
  [MORE]: { c: ['#a77bff', '#6d32d8', '#3f1690'], art: ['.........w', '..w.....ww', '..w....w.w', 'wwwww....w', '..w......w', '..w......w', '........www'] },
  [FAR]: { c: ['#ffc14d', '#f0741b', '#9c3a08'], art: ['....w.....', '...ww..w..', '..wwww.w..', '.wwwwwwww.', '.wwyywwww.', '.wyyyywww.', '.wwyyywww.', '..wwwwww..'] },
  [SHOES]: { c: ['#ff7d92', '#e01e42', '#8c0c28'], art: ['w....w....', '.ww...ww..', '..ww...ww.', '...ww...ww', '...ww...ww', '..ww...ww.', '.ww...ww..', 'w....w....'] },
  [SHIELD]: { c: ['#7fd8ff', '#1f8fd8', '#0c4f86'], art: ['wwww.wwww.', 'wyyw.wyyw.', 'wyywwwyyw.', 'wyyyyyyyw.', 'wyyyyyyyw.', '.wyyyyyw..', '..wyyyw...', '...www....'] },
};
export function findPic(what: number): Pic {
  const { c: [hi, mid, low], art } = SIGN[what];
  return make(T, T, (c) => {
    px(c, OUT, 3, 1, T - 6, T - 2); px(c, OUT, 1, 3, T - 2, T - 6); px(c, OUT, 2, 2, T - 4, T - 4);
    px(c, mid, 3, 2, T - 6, T - 4); px(c, mid, 2, 3, T - 4, T - 6);
    px(c, hi, 3, 2, T - 6, 1); px(c, hi, 2, 3, 1, T - 7); px(c, low, 3, T - 4, T - 6, 2); px(c, low, T - 3, 4, 1, T - 8); px(c, '#ffffff', 4, 4, 2, 1); px(c, '#ffffff', 4, 5);
    const w = Math.max(...art.map((r) => r.length)), x = Math.round((T - w) / 2), y = Math.round((T - art.length) / 2) - 1;
    rows(c, x, y + 1, art.map((r) => r.replace(/[wy]/g, 's')), { s: low }); rows(c, x, y, art, { w: '#ffffff', y: mid });
  });
}

// ---------- the charge ----------
/** Three sizes: it breathes while the fuse burns; `hot` just before it goes off. */
export function bombPic(size: number, hot: boolean): Pic {
  const r = 7 + size * 0.8, cx = 11.5, cy = 14.5 - size * 0.3;
  return make(T, T + 2, (c) => {
    c.globalAlpha = 0.3; px(c, '#000', 5, 22, 14, 2); px(c, '#000', 7, 21, 10, 4); c.globalAlpha = 1;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - cx, y - cy); if (d > r + 0.9) continue;
      const l = (x - cx) * 0.55 + (y - cy) * 0.75;
      px(c, d > r - 0.2 ? '#05060d' : hot ? (l < -3 ? '#ff9a7a' : l < 2 ? '#e0402c' : '#8e1c1c') : l < -4.5 ? '#56649a' : l < 0 ? '#2b3563' : l < 4 ? '#1a2145' : '#0d1128', x, y);
    }
    rows(c, 7, 9 - Math.round(size * 0.6), ['.ww', 'www', 'ww.', 'w..'], { w: '#eef4ff' });
    // The neck and the cord.
    px(c, OUT, 12, 5, 6, 4); px(c, '#8f9bb8', 13, 6, 4, 2); px(c, '#dfe7f7', 13, 6, 2, 1);
    rows(c, 15, 2, ['..aa', '.ab.', 'ab..', 'b...'], { a: '#f3c464', b: '#a8691c' });
  });
}
export const sparkPics = (): Pic[] => [0, 1, 2].map((n) => make(11, 11, (c) => rows(c, 0, 0, [
  ['.....o.....', '..o..y..o..', '...y.y.y...', '....www....', '.oyywwwyyo.', '....www....', '...y.y.y...', '..o..y..o..', '.....o.....'],
  ['...........', '.o...o...o.', '..y..y..y..', '...ywwwy...', '...wwwww...', '...ywwwy...', '..y..y..y..', '.o...o...o.', '...........'],
  ['.....r.....', '.....y.....', '..r.www.r..', '...wwwww...', 'ry.wwwww.yr', '...wwwww...', '..r.www.r..', '.....y.....', '.....r.....'],
][n], { w: '#ffffff', y: '#ffd83a', o: '#ff7a1a', r: '#e02f14' })));

// ---------- the cross of fire ----------
const HEAT = ['#ffffff', '#fffbd0', '#ffef5a', '#ffc21f', '#ff8a12', '#f04a10', '#b51d0c'];
export const FLAMES = 3, STAGES = 5;
/**
 * One cell of fire. `arms`: the sides from which it goes on (bit 0 up, 1 right, 2 down, 3 left). `stage`: it swells
 * fast, stands, and thins out. The rim is ragged and different in each of the three pictures.
 */
export function firePic(arms: number, stage: number, n: number): Pic {
  const half = [7, 11.6, 10.4, 7.5, 4][stage];
  return make(T, T, (c) => {
    const mid = (T - 1) / 2;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = x - mid, dy = y - mid, rag = (k: number, s: number) => 1.9 * (chance((k >> 1) * 7 + s * 131 + n * 977) - 0.5) + 0.7 * Math.sin(k * 0.52 + n * 2.1 + s) - 0.7;
      // How deep inside the flame: the best of the round middle and the arms.
      let deep = half - Math.hypot(dx, dy) * 1.02 + rag(Math.round(Math.atan2(dy, dx) * 6) + 40, 9) * 0.7;
      if (arms & 1 && dy <= 0) deep = Math.max(deep, half - Math.abs(dx) + rag(y, dx > 0 ? 1 : 2));
      if (arms & 4 && dy >= 0) deep = Math.max(deep, half - Math.abs(dx) + rag(y, dx > 0 ? 3 : 4));
      if (arms & 8 && dx <= 0) deep = Math.max(deep, half - Math.abs(dy) + rag(x, dy > 0 ? 5 : 6));
      if (arms & 2 && dx >= 0) deep = Math.max(deep, half - Math.abs(dy) + rag(x, dy > 0 ? 7 : 8));
      if (deep <= 0) continue;
      const share = deep / half, k = share > 0.72 ? 0 : share > 0.6 ? 1 : share > 0.46 ? 2 : share > 0.33 ? 3 : share > 0.2 ? 4 : share > 0.09 ? 5 : 6;
      px(c, HEAT[Math.min(6, k + (stage === 4 ? 2 : stage === 3 ? 1 : 0))], x, y);
    }
  });
}

// ---------- the miners ----------
export const HIGH = 32;
interface Look { hat: [string, string, string]; suit: [string, string, string]; hair: string; skin: [string, string] }
const MINERS: Look[] = [
  { hat: ['#ff9a80', '#e5432d', '#9c2015'], suit: ['#e8604a', '#c23423', '#7f1c13'], hair: '#8a3f14', skin: ['#ffd2a6', '#e09b68'] },
  { hat: ['#8cc4ff', '#2f7fe4', '#154a99'], suit: ['#4f93e8', '#2563bd', '#143c7d'], hair: '#4a2c1a', skin: ['#d99a68', '#a8693d'] },
  { hat: ['#a5ec90', '#3fb04c', '#1c6d2c'], suit: ['#5cc766', '#2f8f3d', '#185a26'], hair: '#f0a83a', skin: ['#ffdcb8', '#e6a77c'] },
  { hat: ['#fff0a0', '#f4bd24', '#a8780c'], suit: ['#f7cf4c', '#cc951a', '#84590a'], hair: '#c9d0dc', skin: ['#f4bd92', '#c98659'] },
];
/** One miner. `dir` 0 back, 1 right, 2 front, 3 left; `foot` 0 stands, 1 and 2 step; `mood` 1 knocked out. */
export function minerPic(who: number, dir: number, foot: number, mood = 0): Pic {
  const M = MINERS[who], [h1, h2, h3] = M.hat, [s1, s2, s3] = M.suit, [k1, k2] = M.skin, bob = foot ? 1 : 0;
  const p = make(T + 2, HIGH, (c) => {
    const face = dir === 2, back = dir === 0, y = 3 - bob + 1;
    // Boots.
    const boot = (x: number, up: number) => { px(c, '#5a3a22', x, 27 - up, 5, 3); px(c, '#8a5c36', x, 27 - up, 3, 1); px(c, '#2f1d10', x, 29 - up, 5, 1); };
    if (face || back) { boot(7, foot === 1 ? 2 : 0); boot(14, foot === 2 ? 2 : 0); } else if (foot === 0) { boot(9, 0); boot(12, 0); } else { boot(foot === 1 ? 6 : 8, foot === 1 ? 1 : 0); boot(foot === 1 ? 15 : 13, foot === 1 ? 0 : 1); }
    // Overalls with a belt and braces over a light shirt.
    px(c, '#eef1f6', 7, y + 15, 12, 4); px(c, '#c2c9d6', 7, y + 18, 12, 1);
    px(c, s2, 7, y + 18, 12, 6); px(c, s1, 7, y + 18, 3, 5); px(c, s3, 7, y + 23, 12, 1); px(c, s3, 17, y + 18, 2, 5);
    if (!back) { px(c, s2, 9, y + 15, 8, 4); px(c, s1, 9, y + 15, 2, 3); px(c, '#ffd95e', face ? 10 : 12, y + 17); px(c, '#ffd95e', face ? 15 : 15, y + 17); } else { px(c, s3, 9, y + 14, 2, 5); px(c, s3, 15, y + 14, 2, 5); px(c, '#6b4527', 10, y + 16, 6, 6); px(c, '#99683d', 10, y + 16, 6, 2); px(c, '#ffd95e', 12, y + 18, 2, 1); }
    px(c, '#4a2f1a', 7, y + 21, 12, 1); if (!back) px(c, '#ffd95e', 12, y + 21, 2, 1);
    // Arms with work gloves.
    const glove = '#f2e3c0', arm = (x: number, d: number) => { px(c, '#eef1f6', x, y + 16 + d, 3, 3); px(c, glove, x - (x < 12 ? 1 : 0), y + 18 + d, 4, 4); px(c, '#c6ad78', x - (x < 12 ? 1 : 0), y + 21 + d, 4, 1); };
    if (mood) { px(c, glove, 2, y + 8, 4, 4); px(c, '#eef1f6', 4, y + 12, 3, 5); px(c, glove, 20, y + 8, 4, 4); px(c, '#eef1f6', 19, y + 12, 3, 5); }
    else if (face || back) { arm(4, foot === 1 ? -1 : foot === 2 ? 1 : 0); arm(19, foot === 2 ? -1 : foot === 1 ? 1 : 0); }
    // The head.
    const hy = y + 6;
    px(c, back ? M.hair : k1, 6, hy, 14, 9); px(c, back ? M.hair : k1, 7, hy + 9, 12, 1); if (!back) { px(c, k2, 7, hy + 9, 12, 1); px(c, k2, 6, hy + 1, 14, 1); }
    if (face) {
      px(c, k1, 5, hy + 3, 1, 3); px(c, k1, 20, hy + 3, 1, 3);
      if (mood) { for (const e of [8, 15]) rows(c, e, hy + 2, ['d.d', '.d.', 'd.d'], { d: OUT }); px(c, '#6b1e1e', 11, hy + 6, 4, 3); }
      else {
        for (const e of [8, 15]) { px(c, '#ffffff', e, hy + 2, 3, 4); px(c, OUT, e + (e < 12 ? 1 : 0), hy + 3, 2, 3); px(c, '#ffffff', e + (e < 12 ? 1 : 0), hy + 3); }
        px(c, k2, 12, hy + 5, 2, 2); px(c, '#f0866a', 6, hy + 6, 2, 1); px(c, '#f0866a', 18, hy + 6, 2, 1);
        if (who === 2) px(c, '#8a2f24', 11, hy + 8, 4, 1);
      }
      if (who === 0) { px(c, M.hair, 6, hy + 7, 14, 4); px(c, M.hair, 8, hy + 11, 10, 2); px(c, '#b45a22', 7, hy + 7, 4, 1); px(c, '#b45a22', 9, hy + 10, 2, 2); px(c, '#6b1e1e', 11, hy + 8, 4, 1); if (mood) px(c, '#6b1e1e', 11, hy + 7, 4, 3); }
      if (who === 1 && !mood) { px(c, '#2c3546', 6, hy + 1, 14, 1); for (const e of [7, 14]) { px(c, '#2c3546', e, hy + 1, 5, 6); px(c, '#a6ecff', e + 1, hy + 2, 3, 4); px(c, '#ffffff', e + 1, hy + 2, 1, 2); px(c, OUT, e + 2, hy + 4, 2, 2); } px(c, '#7a3a24', 11, hy + 8, 4, 1); }
      if (who === 3) { px(c, M.hair, 8, hy + 7, 10, 2); px(c, M.hair, 6, hy + 8, 3, 2); px(c, M.hair, 17, hy + 8, 3, 2); px(c, '#ffffff', 9, hy + 7, 3, 1); }
    } else if (!back) {
      // From the side, looking right (left is the same picture turned over).
      px(c, M.hair, 6, hy, 4, 7); px(c, k1, 9, hy + 3, 2, 3); px(c, k2, 9, hy + 4); px(c, k1, 20, hy + 4, 2, 3); px(c, k2, 20, hy + 6, 2, 1);
      px(c, '#ffffff', 15, hy + 2, 3, 4); px(c, OUT, 16, hy + 3, 2, 3); px(c, '#ffffff', 16, hy + 3); px(c, '#f0866a', 13, hy + 6, 2, 1);
      if (who === 0) { px(c, M.hair, 9, hy + 7, 11, 4); px(c, M.hair, 11, hy + 11, 8, 2); px(c, '#b45a22', 11, hy + 7, 4, 1); px(c, '#6b1e1e', 17, hy + 8, 3, 1); }
      if (who === 1) { px(c, '#2c3546', 6, hy + 2, 8, 2); px(c, '#2c3546', 13, hy + 1, 6, 6); px(c, '#a6ecff', 14, hy + 2, 4, 4); px(c, '#ffffff', 14, hy + 2, 1, 2); px(c, OUT, 16, hy + 4, 2, 2); px(c, '#7a3a24', 17, hy + 8, 3, 1); }
      if (who === 2) px(c, '#8a2f24', 17, hy + 8, 3, 1);
      if (who === 3) { px(c, M.hair, 14, hy + 7, 7, 2); px(c, M.hair, 13, hy + 8, 3, 2); px(c, '#ffffff', 16, hy + 7, 3, 1); }
      if (!mood) { const d = foot === 1 ? 3 : foot === 2 ? -3 : 0; px(c, '#eef1f6', 11 + Math.round(d / 2), y + 16, 4, 3); px(c, glove, 11 + d, y + 18, 4, 4); px(c, '#c6ad78', 11 + d, y + 21, 4, 1); }
    }
    // Green's plaits hang over the shoulders.
    if (who === 2) for (const x of face ? [4, 20] : back ? [6, 18] : [6]) { px(c, M.hair, x, hy + 5, 2, 8); px(c, '#ffd27a', x, hy + 6, 1, 6); px(c, '#e0356b', x, hy + 11, 2, 1); }
    // The hard hat: a dome, a ridge, a brim and the lamp.
    px(c, h2, 8, y - 1, 10, 1); px(c, h2, 6, y, 14, 2); px(c, h2, 5, y + 2, 16, 4); px(c, h1, 7, y, 4, 2); px(c, h1, 6, y + 2, 3, 3); px(c, '#ffffff', 8, y + 1, 2, 1); px(c, h3, 18, y + 2, 3, 4); px(c, h3, 17, y, 2, 2);
    if (face || back) { px(c, h1, 12, y - 2, 2, 4); px(c, h3, 14, y - 1, 1, 4); px(c, h3, 4, y + 5, 18, 2); px(c, h1, 4, y + 5, 14, 1); } else { px(c, h1, 9, y - 2, 8, 1); px(c, h3, 5, y + 5, 19, 2); px(c, h1, 6, y + 5, 16, 1); }
    if (face) { px(c, OUT, 10, y + 1, 6, 5); px(c, '#fff7c2', 11, y + 2, 4, 3); px(c, '#ffffff', 11, y + 2, 2, 1); px(c, '#f5c542', 11, y + 4, 4, 1); }
    else if (!back) { px(c, OUT, 19, y + 1, 4, 5); px(c, '#fff7c2', 20, y + 2, 3, 3); px(c, '#f5c542', 20, y + 4, 3, 1); }
  });
  const q = outline(p);
  return dir === 3 ? make(q.width, q.height, (c) => { c.translate(q.width, 0); c.scale(-1, 1); c.drawImage(q, 0, 0); }) : q;
}
export const isFind = (v: number) => v > CRATE;

/** All pictures of a ground, kept while the game is open. */
export function album() {
  const kept = new Map<string, Pic>();
  const of = (key: string, f: () => Pic) => { let p = kept.get(key); if (!p) kept.set(key, p = f()); return p; };
  let sparks: Pic[] | undefined;
  return {
    block: (t: number) => of(`b${t}`, () => blockPic(t)), crate: (t: number) => of(`c${t}`, () => cratePic(t)), find: (w: number) => of(`f${w}`, () => findPic(w)),
    bomb: (s: number, hot: boolean) => of(`o${s}${hot}`, () => bombPic(s, hot)), fire: (a: number, s: number, n: number) => of(`x${a}.${s}.${n}`, () => firePic(a, s, n)),
    miner: (w: number, d: number, f: number, m = 0) => of(`m${w}${d}${f}${m}`, () => minerPic(w, d, f, m)), spark: (n: number) => (sparks ??= sparkPics())[n % 3],
  };
}
export type Album = ReturnType<typeof album>;
