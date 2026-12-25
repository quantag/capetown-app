// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { COIN, DOOR, FLAG, H, HEART, PLANK, PLANK_TIME, ROOF, ROWS, SH, SPIKE, SW, TOP, VIEW, type Game } from '../lib/games/rooftops';

/**
 * The picture of Runner (code name rooftops): a town at night in flat, angular shapes. It has its own colours in
 * every skin, like a stage. What lies far away is drawn once per level into a few wide pictures and only moved
 * after that, so a frame is five of those and a handful of plain shapes: no blur, no gradient, no shadow.
 *
 * Lengths are cells. The far scenery is written in units of 1/100 cell, y from the top of the picture.
 */
type C2 = CanvasRenderingContext2D;
const PH = ROWS - TOP, U = 100;
const EDGE = '#ffab6b', AMBER = '#ffb01f', AMBER2 = '#d97a18', RED = '#e23b2c', RED2 = '#8e1c2c', CREAM = '#ffeedd';
const HOUSE = '#0f0b24', SHAFT = '#2d2158';

/** A closed shape from a row of numbers x y x y ... */
const poly = (c: C2, fill: string, ...p: number[]) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < p.length; i += 2) c[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); c.closePath(); c.fill(); };
/** A number from two whole numbers that looks like chance but is always the same. */
const mix = (a: number, b: number) => { let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

interface Look {
  sky: string; low: string; moon: [number, number, number]; glow: string; cloud: string;
  far: string; mid: string; rock: string; rockLit: string; wall: string; wallLit: string;
  back: string; town: string; mist: string; seed: number;
  land: (c: C2, l: Look) => void;
}

// ---- What stands in the distance ----
/** The castle on its cliff, as wide as 530 and as high as the picture; the cliff falls off to the right. */
function castle(c: C2, l: Look) {
  poly(c, l.rock, -400, 300, 60, 296, 140, 345, 310, 355, 340, 432, 400, 507, 440, 552, 470, 640, 505, 760, 505, 1000, -400, 1000);
  poly(c, l.rockLit, -400, 296, 56, 296, 106, 330, 136, 344, 146, 505, 86, 372, 46, 378, -10, 354, -400, 340);
  poly(c, l.rockLit, 216, 346, 262, 345, 288, 503, 246, 420);
  poly(c, l.rockLit, 310, 355, 340, 432, 380, 482, 380, 556, 334, 440);
  poly(c, l.wallLit, 70, 288, 150, 298, 150, 130, 182, 152, 182, 194, 240, 230, 294, 284, 294, 312, 320, 288, 340, 298, 340, 436, 308, 356, 260, 346, 136, 344);
  poly(c, l.wall, 68, 160, 150, 130, 150, 298, 68, 288);
  poly(c, l.wall, 13, 244, 68, 225, 68, 290, 13, 296);
  poly(c, l.wall, 181, 232, 224, 232, 224, 336, 181, 336);
  poly(c, l.wall, 240, 338, 296, 306, 322, 288, 322, 352);
  for (const [x, top, foot, w] of [[130, 0, 134, 17], [229, 72, 246, 18], [205, 131, 226, 9], [156, 101, 134, 4], [314, 180, 296, 15]]) { poly(c, l.wall, x, top, x, foot, x - w, foot); poly(c, l.wallLit, x, top, x + w, foot, x, foot); }
  for (const [x, y, h] of [[112, 193, 40], [120, 191, 40], [128, 189, 40], [37, 253, 30], [240, 269, 28]]) poly(c, EDGE, x, y, x + 4, y - 1, x + 4, y + h - 1, x, y + h);
}
/** A bridge on tall piers from (x0, y0) to (x1, y1); the piers fade into the mist. */
function viaduct(c: C2, l: Look, x0: number, y0: number, x1: number, y1: number, spans: number, deep: number) {
  const at = (t: number) => y0 + (y1 - y0) * t;
  const fade = c.createLinearGradient(0, Math.max(y0, y1), 0, deep); fade.addColorStop(0, l.wallLit); fade.addColorStop(0.45, l.wallLit); fade.addColorStop(1, l.wallLit + '00');
  c.fillStyle = fade; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x1, y1 + 14);
  for (let i = spans; i > 0; i--) {
    const w = (x1 - x0) / spans, r = x0 + w * i - 5, q = r - w + 10, yr = at(i / spans) + 14, yq = at((i - 1) / spans) + 14, d = w * 0.38;
    c.lineTo(r + 1, deep); c.lineTo(r, yr + d); c.quadraticCurveTo(r - 4, yr + 4, r - d, yr + 3); c.lineTo(q + d, yq + 3); c.quadraticCurveTo(q + 4, yq + 4, q, yq + d); c.lineTo(q - 1, deep);
  }
  c.lineTo(x0, y0 + 14); c.closePath(); c.fill();
}
/** A lone crag with a small keep on it. */
function keep(c: C2, l: Look, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  poly(c, l.rock, -110, 170, -62, 90, -46, 30, -22, 2, 40, -2, 78, 38, 118, 60, 170, 130, 190, 170, 190, 700, -110, 700);
  poly(c, l.rockLit, 40, -2, 78, 38, 118, 60, 170, 130, 104, 88, 62, 70);
  poly(c, l.wall, -30, 4, -30, -14, 0, -26, 8, -26, 8, 6); poly(c, l.wallLit, 8, 6, 8, -30, 28, -34, 58, -16, 74, 36, 30, 10);
  for (const [tx, top, w] of [[8, -92, 9], [-9, -62, 5]]) { poly(c, l.wall, tx, top, tx, -16, tx - w, -14); poly(c, l.wallLit, tx, top, tx + w, -14, tx, -16); }
  poly(c, EDGE, -14, -8, -10, -9, -10, 0, -14, 0);
  c.restore();
}
/** A windmill on a hill. */
function mill(c: C2, l: Look, x: number, y: number, s: number, turn: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  poly(c, l.rock, -330, 260, -190, 90, -60, 6, 70, 0, 200, 70, 330, 230, 360, 700, -330, 700);
  poly(c, l.rockLit, 70, 0, 200, 70, 330, 230, 180, 130, 96, 70);
  poly(c, l.wall, -44, 4, -26, -150, 4, -150, 4, 4); poly(c, l.wallLit, 4, 4, 4, -150, 28, -150, 46, 4);
  poly(c, l.wall, -36, -150, 0, -196, 4, -150); poly(c, l.wallLit, 0, -196, 38, -150, 4, -150);
  poly(c, EDGE, -16, -106, -10, -106, -10, -80, -16, -80); poly(c, EDGE, -10, -34, 8, -34, 8, 2, -10, 2);
  c.translate(2, -150);
  for (let i = 0; i < 4; i++) { c.save(); c.rotate(turn + i * Math.PI / 2); poly(c, l.wallLit, -2, 0, 2, 0, 2, -132, -2, -132); poly(c, l.cloud, 4, -30, 26, -34, 26, -130, 4, -130); c.restore(); }
  c.restore();
}
/** A minster with a tall tower. */
function minster(c: C2, l: Look, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  poly(c, l.rock, -260, 160, -200, 60, -120, 0, 330, 0, 400, 80, 460, 200, 460, 800, -260, 800);
  poly(c, l.rockLit, 330, 0, 400, 80, 460, 200, 380, 130, 300, 40);
  poly(c, l.wall, -100, 4, -100, -150, -40, -210, 20, -150, 20, 4); poly(c, l.wallLit, -40, -210, 230, -210, 290, -150, 20, -150);
  poly(c, l.wall, 20, -150, 290, -150, 290, 4, 20, 4);
  for (let i = 0; i < 5; i++) { const wx = 44 + i * 50; poly(c, EDGE, wx, -40, wx, -92, wx + 7, -106, wx + 14, -92, wx + 14, -40); poly(c, l.wallLit, wx + 26, 4, wx + 26, -150, wx + 36, -150, wx + 40, 4); }
  poly(c, l.wall, -140, 4, -140, -330, -96, -330, -96, 4); poly(c, l.wallLit, -96, 4, -96, -330, -66, -318, -66, 4);
  poly(c, l.wall, -150, -326, -104, -500, -96, -326); poly(c, l.wallLit, -104, -500, -56, -314, -96, -326);
  for (const px of [-128, -114]) poly(c, EDGE, px, -290, px + 6, -291, px + 6, -230, px, -230);
  poly(c, EDGE, -50, -110, -40, -130, -30, -110, -40, -90);
  c.restore();
}
const flipped = (c: C2, x: number, f: () => void) => { c.save(); c.translate(x, 0); c.scale(-1, 1); f(); c.restore(); };

/** One look for each level: the same town, another hour and another side of it. */
const LOOKS: Look[] = [
  { sky: '#050b4d', low: '#0a1260', moon: [10.8, 1.75, 1.45], glow: '#ffad75', cloud: '#8573bb', far: '#4a6db2', mid: '#38508f', rock: '#1f205a', rockLit: '#2f3a7a', wall: '#2c2b68', wallLit: '#5d579b', back: '#30498a', town: '#1e2561', mist: '#34508f', seed: 3,
    land: (c, l) => { viaduct(c, l, 380, 485, 745, 540, 5, 735); keep(c, l, 770, 555, 1); castle(c, l); keep(c, l, 1500, 520, 1.25); viaduct(c, l, 1640, 590, 2300, 560, 7, 760); } },
  { sky: '#04233f', low: '#0a3a58', moon: [3.1, 1.9, 1.2], glow: '#ffc27a', cloud: '#5f93a8', far: '#3f8399', mid: '#2c6280', rock: '#123853', rockLit: '#1f5672', wall: '#1c4562', wallLit: '#4a8296', back: '#25587a', town: '#12304e', mist: '#2a6a86', seed: 11,
    land: (c, l) => { mill(c, l, 1560, 520, 0.75, 0.2); mill(c, l, 560, 500, 0.62, 0.62); mill(c, l, 1010, 440, 1, 0.32); } },
  { sky: '#1b0a45', low: '#2c1460', moon: [11.3, 2.1, 1.3], glow: '#ff9d86', cloud: '#a26cb4', far: '#7a5cae', mid: '#583f8c', rock: '#2b1a5c', rockLit: '#45307f', wall: '#392468', wallLit: '#7a549f', back: '#4a3687', town: '#24154f', mist: '#5b3f92', seed: 23,
    land: (c, l) => { keep(c, l, 1580, 560, 1.1); viaduct(c, l, 780, 600, 1500, 580, 8, 760); minster(c, l, 330, 560, 1); } },
  { sky: '#071c3d', low: '#103459', moon: [2.7, 1.8, 1.35], glow: '#ffe0a6', cloud: '#7f9cc4', far: '#7ea3cb', mid: '#4d78a8', rock: '#182f5a', rockLit: '#2c5080', wall: '#234070', wallLit: '#5e83b2', back: '#33608f', town: '#152a52', mist: '#3f6d9c', seed: 37,
    land: (c, l) => { viaduct(c, l, 640, 560, 1240, 500, 7, 760); keep(c, l, 560, 570, 0.9); flipped(c, 1580, () => { castle(c, l); }); } },
  { sky: '#2a1048', low: '#d9583f', moon: [11.3, 3.9, 1.75], glow: '#ffc46b', cloud: '#c4557a', far: '#a04a78', mid: '#73376f', rock: '#33194f', rockLit: '#55296a', wall: '#432058', wallLit: '#8d4377', back: '#5a2c68', town: '#281343', mist: '#8f3f68', seed: 51,
    land: (c, l) => { keep(c, l, 1090, 570, 0.8); viaduct(c, l, 1200, 600, 1700, 580, 6, 760); mill(c, l, 1950, 540, 0.7, 0.5); c.save(); c.translate(0, 60); castle(c, l); c.restore(); } },
];
const lookOf = (level: number) => LOOKS[(level - 1) % LOOKS.length];

/** A mountain ridge across the whole width, in 1/100 cells. */
function ridge(c: C2, colour: string, w: number, seed: number, base: number, high: number) {
  c.fillStyle = colour; c.beginPath(); c.moveTo(0, PH * U);
  let x = -60;
  for (let i = 0; x < w + 200; i++) { const up = i % 2 === 0; c.lineTo(x, base - (up ? high * (0.5 + (mix(i, seed) % 50) / 100) : high * ((mix(i, seed) % 25) / 100))); x += 70 + (mix(i, seed + 1) % 90); }
  c.lineTo(w + 200, PH * U); c.closePath(); c.fill();
}
/** A row of old houses as one dark outline, with chimneys and here and there a lit window. */
function houses(c: C2, colour: string, w: number, seed: number, base: number, size: number, lit: boolean) {
  const slits: number[][] = [];
  c.fillStyle = colour; c.fillRect(0, base + 4 * size, w + 10, PH * U); c.beginPath();
  let x = -30;
  for (let i = 0; x < w + 100; i++) {
    const r = (n: number, m: number) => mix(i * 7 + n, seed) % m;
    const b = (110 + r(1, 110)) * size, h = (50 + r(2, 75)) * size, eave = (20 + r(3, 24)) * size, top = base - h, a = x + b * (0.2 + r(4, 12) / 100), d = x + b * (0.62 + r(5, 18) / 100);
    c.moveTo(x + 6 * size, base + 10 * size); c.lineTo(x + 6 * size, base - eave + 5 * size); c.lineTo(x, base - eave); c.lineTo(x + 8 * size, base - eave - 4 * size); c.lineTo(a, top); c.lineTo(d, top); c.lineTo(x + b, base - eave); c.lineTo(x + b - 6 * size, base - eave + 5 * size); c.lineTo(x + b - 6 * size, base + 10 * size); c.closePath();
    const cx = a + (d - a) * (0.15 + r(6, 50) / 100), cw = 14 * size, ch = 30 * size;
    c.rect(cx, top - ch, cw, ch + 4); c.rect(cx - 3 * size, top - ch, cw + 6 * size, 6 * size);
    if (lit && r(8, 3) > 0) slits.push([a + (d - a) * 0.45, top + 24 * size]);
    if (lit && r(9, 4) === 0) slits.push([a + (d - a) * 0.8, top + 40 * size]);
    x += b * (0.85 + r(7, 45) / 100);
  }
  c.fill();
  for (const [sx, sy] of slits) poly(c, EDGE, sx, sy, sx + 4 * size, sy, sx + 4 * size, sy + 24 * size, sx, sy + 24 * size);
}

// ---- The pictures made once per level ----
interface Layer { cv: HTMLCanvasElement; slow: number; y: number }
function layer(k: number, wide: number, y0: number, slow: number, paint: (c: C2) => void): Layer {
  const cv = document.createElement('canvas'); cv.width = Math.ceil(wide * k); cv.height = Math.ceil((PH - y0) * k);
  const c = cv.getContext('2d')!; c.setTransform(k / U, 0, 0, k / U, 0, -y0 * k); paint(c);
  return { cv, slow, y: Math.round(y0 * k) };
}
function makeLayers(k: number, level: number, w: number): Layer[] {
  const l = lookOf(level), run = Math.max(0, w - VIEW), wide = (slow: number) => VIEW + run * slow + 0.1;
  const px = (slow: number) => wide(slow) * U;
  return [
    layer(k, VIEW, 0, 0, (c) => {
      const s = c.createLinearGradient(0, 0, 0, 7.6 * U); s.addColorStop(0, l.sky); s.addColorStop(0.45, l.sky); s.addColorStop(1, l.low); c.fillStyle = s; c.fillRect(0, 0, VIEW * U, PH * U);
      c.fillStyle = l.glow; c.beginPath(); c.arc(l.moon[0] * U, l.moon[1] * U, l.moon[2] * U, 0, Math.PI * 2); c.fill();
    }),
    layer(k, wide(0.04), 4.2, 0.04, (c) => { ridge(c, l.far, px(0.04), l.seed, 610, 130); ridge(c, l.mid, px(0.04), l.seed + 5, 650, 100); }),
    layer(k, wide(0.08), 0, 0.08, (c) => l.land(c, l)),
    layer(k, wide(0.17), 5.2, 0.17, (c) => houses(c, l.back, px(0.17), l.seed + 9, 690, 0.8, false)),
    layer(k, wide(0.3), 5, 0.3, (c) => {
      houses(c, l.town, px(0.3), l.seed + 2, 716, 1.05, true);
      // Between the houses in front one looks down into the mist of the streets.
      c.globalCompositeOperation = 'source-atop'; const m = c.createLinearGradient(0, 740, 0, PH * U); m.addColorStop(0, l.mist + '00'); m.addColorStop(1, l.mist); c.fillStyle = m; c.fillRect(0, 700, px(0.3), 400); c.globalCompositeOperation = 'source-over';
    }),
  ];
}
/** The houses the runner runs on: neighbouring columns with the same roof and the same foot are one block. */
interface Block { a: number; b: number; top: number; foot: number; left: boolean; right: boolean }
function makeBlocks(g: Game): Block[] {
  const out: Block[] = [], roof = (x: number, y: number) => x >= 0 && x < g.w && y >= 0 && y < ROWS && g.cells[y * g.w + x] === ROOF;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < g.w; x++) {
    if (!roof(x, y) || roof(x, y - 1)) continue;
    const foot = (cx: number) => { let f = y; while (roof(cx, f)) f++; return f; }, f = foot(x);
    let b = x; while (roof(b + 1, y) && !roof(b + 1, y - 1) && foot(b + 1) === f) b++;
    const open = (cx: number) => { for (let r = y; r < f; r++) if (roof(cx, r)) return false; return cx >= 0 && cx < g.w; };
    out.push({ a: x, b: b + 1, top: y, foot: f, left: open(x - 1), right: open(b + 1) });
    x = b;
  }
  return out;
}

// ---- The runner ----
/** How tall the runner is drawn, in cells (the rules use H; there is always room for that). */
const TALL = 1.32;
const SKIN = '#f6cdb0', SKIN2 = '#d79f86', KNIT = '#2f8a86', KNIT2 = '#1d5a66', CLOTH = '#141338', CLOTH2 = '#0b0a22', HAIR = '#0d0c24';
const limb = (c: C2, fill: string, x: number, y: number, x2: number, y2: number, w: number, w2: number) => { const d = Math.hypot(x2 - x, y2 - y) || 1, nx = -(y2 - y) / d / 2, ny = (x2 - x) / d / 2; poly(c, fill, x + nx * w, y + ny * w, x2 + nx * w2, y2 + ny * w2, x2 - nx * w2, y2 - ny * w2, x - nx * w, y - ny * w); c.beginPath(); c.arc(x, y, w / 2, 0, 7); c.arc(x2, y2, w2 / 2, 0, 7); c.fill(); };
interface Pose { lean: number; legs: [number, number][]; arms: [number, number][] }
/** Angles: 0 hangs straight down, positive swings forward; the second one bends the knee back or the elbow forward. */
function poseOf(g: Game, stride: number, now: number): Pose {
  if (!g.ground) return g.vy < 0
    ? { lean: 0.3, legs: [[1.15, 1.35], [-0.45, 0.75]], arms: [[-0.9, 0.7], [1.5, 0.7]] }
    : { lean: 0.16, legs: [[0.75, 0.75], [-0.3, 0.5]], arms: [[-1.5, 0.5], [1.9, 0.4]] };
  if (Math.abs(g.vx) > 0.4) {
    const leg = (p: number): [number, number] => [0.12 + 0.82 * Math.sin(p), 0.22 + 1.25 * Math.max(0, Math.cos(p))], arm = (p: number): [number, number] => [-0.1 + 0.85 * Math.sin(p), 1.15 + 0.35 * Math.sin(p)];
    return { lean: 0.36, legs: [leg(stride), leg(stride + Math.PI)], arms: [arm(stride + Math.PI), arm(stride)] };
  }
  const br = Math.sin(now / 520) * 0.03;
  return { lean: 0.3 + br, legs: [[0.62, 0.72], [-0.52, 0.16]], arms: [[-0.35 + br, 0.35], [0.55 - br, 0.45]] };
}

export class Stage {
  private layers: Layer[] = []; private blocks: Block[] = []; private made = ''; private cam = -1; private stride = 0; private tall = TALL;
  private scarf: { x: number; y: number }[] = [];

  /** Draws one picture. `now` in ms, `dt` in seconds since the last one. */
  draw(c: C2, g: Game, now: number, dt: number) {
    const W = c.canvas.width, k = W / VIEW, key = `${W}:${g.level}`;
    if (this.made !== key) { this.made = key; this.layers = makeLayers(k, g.level, g.w); this.blocks = makeBlocks(g); this.cam = -1; this.scarf = []; }
    const l = lookOf(g.level);
    // The picture follows the runner, a little ahead of where it looks.
    const want = Math.max(0, Math.min(g.w - VIEW, g.x - VIEW / 2 + g.face * 1.5));
    this.cam = this.cam < 0 || Math.abs(want - this.cam) > VIEW ? want : this.cam + (want - this.cam) * Math.min(1, dt * 5);
    const cam = this.cam;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    this.layers.forEach((a, i) => {
      c.drawImage(a.cv, -Math.round(cam * a.slow * k), a.y);
      if (i === 0) { c.setTransform(k, 0, 0, k, 0, 0); this.sky(c, l, cam, now); c.setTransform(1, 0, 0, 1, 0, 0); }
    });
    c.setTransform(k, 0, 0, k, -Math.round(cam * k), -TOP * k);
    this.houses(c, cam);
    this.things(c, g, cam, now);
    this.sweepers(c, g, cam, now);
    if (g.phase !== 'over' || g.won) this.runner(c, g, now, dt);
  }

  /** Long thin clouds that drift across the moon, and three birds. */
  private sky(c: C2, l: Look, cam: number, now: number) {
    const sway = Math.sin(now / 9000) * 0.35 - cam * 0.02, [mx, my, r] = l.moon;
    const cloud = (x: number, y: number, s: number) => poly(c, l.cloud, x, y, x + 1.5 * s, y - 0.3 * s, x + 2.05 * s, y - 0.42 * s, x + 2.4 * s, y - 0.35 * s, x + 3.6 * s, y - 0.44 * s, x + 2.7 * s, y - 0.16 * s, x + 1.4 * s, y - 0.12 * s, x + 1.65 * s, y - 0.03 * s);
    cloud(mx - r * 0.12 + sway, my + r * 0.52, 1.1); cloud(mx - r * 2.4 + sway * 1.5, my + r * 0.95, 0.98); cloud(mx + r * 0.6 + sway * 0.7, my + r * 1.08, 0.8);
    for (let i = 0; i < 3; i++) {
      const x = ((mx + 6.4 + i * 0.5 + now / 9000) % (VIEW + 4)) - 2, y = 1.8 + i * 0.26 + Math.sin(now / 1500 + i) * 0.05, f = 0.02 + 0.07 * Math.sin(now / 170 + i * 1.7);
      poly(c, l.cloud, x - 0.17, y - f, x - 0.05, y - 0.02, x, y + 0.02, x + 0.05, y - 0.02, x + 0.17, y - f, x + 0.02, y + 0.09, x - 0.02, y + 0.09);
    }
  }

  private houses(c: C2, cam: number) {
    for (const h of this.blocks) {
      if (h.b < cam - 0.3 || h.a > cam + VIEW + 0.3) continue;
      const { a, b, top, foot } = h, deep = foot >= ROWS, li = h.left ? (deep ? 0.34 : 0.4) : 0, ri = h.right ? (deep ? 0.34 : 0.4) : 0, lo = h.left ? 0.1 : 0, ro = h.right ? 0.1 : 0;
      // The body: under the eaves the wall stands back a little on a side that is open.
      if (deep) poly(c, HOUSE, a - lo, top, b + ro + (h.right ? 0 : 0.03), top, b - ri * 0.45, top + 0.75, b - ri + (h.right ? 0 : 0.03), top + 1.1, b - ri + (h.right ? 0 : 0.03), foot, a + li, foot, a + li, top + 1.1, a + li * 0.45, top + 0.75);
      else poly(c, HOUSE, a - lo, top, b + ro, top, b - ri, foot - 0.08, a + li, foot - 0.08);
      if (deep) for (let x = a + 1; x < b - 1; x++) {
        const m = mix(x, top + foot) % 7;
        if (m < 2) { const s = Math.min(1.5, b - 0.5 - x); poly(c, SHAFT, x, foot, x, top + 1.15, x + 0.3 * s, top + 0.62, x + 0.82 * s, top + 0.62, x + 0.38 * s, top + 1.08, x + 0.24 * s, foot); x++; }
        else if (m < 4) { c.fillStyle = AMBER; for (let n = 0; n < (m === 2 ? 2 : 1); n++) c.fillRect(x + 0.35 + n * 0.2, top + 1.2, 0.09, 0.55); }
      }
      // The lit edge of the roof.
      c.fillStyle = EDGE; c.fillRect(a - lo, top, b - a + lo + ro + 0.01, 0.075);
    }
  }

  private things(c: C2, g: Game, cam: number, now: number) {
    const c0 = Math.max(0, Math.floor(cam)), c1 = Math.min(g.w - 1, Math.ceil(cam + VIEW));
    for (let y = 0; y < ROWS; y++) for (let x = c0; x <= c1; x++) {
      const i = y * g.w + x, v = g.cells[i];
      if (v === PLANK) {
        const left = g.planks[i], s = left === undefined ? 0 : Math.sin(now / 22 + x) * 0.05;
        c.globalAlpha = left === undefined ? 1 : 0.4 + 0.6 * Math.max(0, left / PLANK_TIME);
        poly(c, '#6b3a34', x + 0.03, y + s, x + 0.97, y + s, x + 0.9, y + 0.27 + s, x + 0.08, y + 0.24 + s); poly(c, '#d98a55', x + 0.03, y + s, x + 0.97, y + s, x + 0.95, y + 0.09 + s, x + 0.05, y + 0.09 + s);
        poly(c, '#3a1d28', x + 0.3, y + 0.09 + s, x + 0.36, y + 0.09 + s, x + 0.34, y + 0.24 + s);
        c.globalAlpha = 1;
      } else if (v === SPIKE) {
        for (let n = 0; n < 3; n++) { const a = x + 0.06 + n * 0.3, t = y + (n === 1 ? 0.34 : 0.46); poly(c, '#ff6a4d', a, y + 1, a + 0.14, t, a + 0.14, y + 1); poly(c, RED2, a + 0.14, y + 1, a + 0.14, t, a + 0.29, y + 1); }
      } else if (v === COIN) {
        // An eight-sided coin on edge, turning slowly.
        const t = Math.cos(now / 420 + x * 0.8), w = 0.09 + 0.11 * Math.abs(t), d = 0.05, cx = x + 0.5, cy = y + 0.5, o = (dx: number, f: string) => poly(c, f, cx - w * 0.5 + dx, cy - 0.27, cx + w * 0.5 + dx, cy - 0.27, cx + w + dx, cy - 0.13, cx + w + dx, cy + 0.13, cx + w * 0.5 + dx, cy + 0.27, cx - w * 0.5 + dx, cy + 0.27, cx - w + dx, cy + 0.13, cx - w + dx, cy - 0.13);
        o(d, AMBER2); o(0, AMBER);
      } else if (v === HEART) {
        const cx = x + 0.5, cy = y + 0.5 + Math.sin(now / 300) * 0.05;
        poly(c, '#ff5a46', cx, cy + 0.32, cx - 0.32, cy - 0.04, cx - 0.3, cy - 0.2, cx - 0.17, cy - 0.29, cx, cy - 0.16); poly(c, '#c02a35', cx, cy + 0.32, cx, cy - 0.16, cx + 0.17, cy - 0.29, cx + 0.3, cy - 0.2, cx + 0.32, cy - 0.04);
      } else if (v === FLAG) {
        const up = g.flag === i, s = Math.sin(now / 220) * 0.04, f = up ? AMBER : '#c9c0f2', f2 = up ? AMBER2 : '#8d82cc';
        poly(c, CREAM, x + 0.27, y + 1, x + 0.29, y - 0.35, x + 0.34, y - 0.35, x + 0.36, y + 1);
        poly(c, f, x + 0.34, y - 0.32, x + 0.72, y - 0.22 + s, x + 0.62, y - 0.02 + s, x + 0.34, y + 0.1); poly(c, f2, x + 0.72, y - 0.22 + s, x + 1.08, y - 0.24 - s, x + 0.92, y - 0.08 - s, x + 1.04, y + 0.08 - s, x + 0.62, y - 0.02 + s);
      } else if (v === DOOR) {
        // A gate of stone with warm light in it.
        poly(c, '#3a2f74', x - 0.2, y + 1, x - 0.2, y + 0.05, x + 0.12, y - 0.42, x + 0.5, y - 0.62, x + 0.5, y + 1); poly(c, '#6a5fa8', x + 0.5, y + 1, x + 0.5, y - 0.62, x + 0.88, y - 0.42, x + 1.2, y + 0.05, x + 1.2, y + 1);
        poly(c, AMBER, x + 0.02, y + 1, x + 0.02, y + 0.14, x + 0.22, y - 0.18, x + 0.5, y - 0.33, x + 0.78, y - 0.18, x + 0.98, y + 0.14, x + 0.98, y + 1);
        poly(c, CREAM, x + 0.24, y + 1, x + 0.24, y + 0.26, x + 0.5, y - 0.02, x + 0.76, y + 0.26, x + 0.76, y + 1);
      }
    }
  }

  /** The sweepers: low machines on a roller, with a lantern in front that shows where they are going. */
  private sweepers(c: C2, g: Game, cam: number, now: number) {
    for (const s of g.sweepers) {
      if (!s.alive || s.x < cam - 1.5 || s.x > cam + VIEW + 1.5) continue;
      c.save(); c.translate(s.x, s.y); c.scale(s.dir, 1);
      const b = Math.sin(now / 60 + s.x0) * 0.008, t = -SH - 0.02 + b;
      c.globalAlpha = 0.28; poly(c, AMBER, 0.34, -0.36, 1.25, -0.52, 1.25, 0, 0.34, -0.2); c.globalAlpha = 1;
      poly(c, '#6a5fa8', -0.2, t, -0.22, t - 0.2, -0.08, t - 0.2, -0.06, t);
      poly(c, '#9d8fd6', -SW, -0.14, -SW + 0.03, t + 0.14, -0.22, t, 0.12, t, SW, -0.32, SW, -0.14); poly(c, '#5b4f9a', -SW, -0.14, -SW + 0.01, t + 0.32, SW, -0.26, SW, -0.14);
      poly(c, '#5b4f9a', -0.16, t + 0.1, 0.04, t + 0.1, 0.04, t + 0.14, -0.16, t + 0.14);
      // The broom in front.
      for (let n = 0; n < 4; n++) { const q = Math.sin(now / 45 + n) * 0.02; poly(c, n % 2 ? '#ff6a4d' : RED, 0.3 + n * 0.035, -0.2, 0.36 + n * 0.035, -0.2, 0.42 + n * 0.06 + q, 0, 0.34 + n * 0.06 + q, 0); }
      poly(c, AMBER, 0.26, -0.4, 0.42, -0.37, 0.42, -0.2, 0.26, -0.2);
      const turn = now / 150;
      for (const wx of [-0.2, 0.18]) { c.fillStyle = HOUSE; c.beginPath(); for (let n = 0; n < 7; n++) c[n ? 'lineTo' : 'moveTo'](wx + Math.cos(turn + n * 0.9) * 0.14, -0.13 + Math.sin(turn + n * 0.9) * 0.13); c.closePath(); c.fill(); poly(c, '#8f83c8', wx - 0.03, -0.16, wx + 0.03, -0.16, wx + 0.03, -0.1, wx - 0.03, -0.1); }
      c.restore();
    }
  }

  private runner(c: C2, g: Game, now: number, dt: number) {
    const f = g.face;
    if (g.ground && Math.abs(g.vx) > 0.4 && g.phase === 'play') this.stride += dt * Math.abs(g.vx) * 2.1;
    // Under a low roof the runner stoops.
    let room = TALL;
    for (let x = Math.floor(g.x - 0.35); x <= Math.floor(g.x + 0.35); x++) for (let r = Math.floor(g.y - H - 0.001); r >= Math.max(0, Math.floor(g.y - TALL)); r--) if (x >= 0 && x < g.w && (g.cells[r * g.w + x] === ROOF || g.cells[r * g.w + x] === PLANK)) room = Math.min(room, g.y - r - 1);
    room = Math.max(H, room); this.tall = room < this.tall ? room : Math.min(room, this.tall + dt * 4);
    const p = poseOf(g, this.stride, now), stoop = this.tall / TALL, T = TALL, lean = p.lean + (1 - stoop) * 1.6;
    // From the hip down and up, in cells, looking right; then the lowest foot is put on the roof.
    const hipY = 0, foot = (a: number, b: number) => { const kx = Math.sin(a) * 0.245 * T, ky = Math.cos(a) * 0.245 * T, s = a - b; return [kx, ky, kx + Math.sin(s) * 0.24 * T, ky + Math.cos(s) * 0.24 * T]; };
    const legs = p.legs.map(([a, b]) => foot(a, b)), low = Math.max(legs[0][3], legs[1][3]) + 0.035 * T;
    const sx = Math.sin(lean) * 0.27 * T, sy = hipY - Math.cos(lean) * 0.27 * T;
    c.save(); c.translate(g.x, g.y); c.scale(f, stoop); c.translate(-0.05, -low);
    const drawLeg = ([kx, ky, fx, fy]: number[], col: string) => { limb(c, col, 0, 0, kx, ky, 0.13 * T, 0.095 * T); limb(c, col, kx, ky, fx, fy, 0.09 * T, 0.055 * T); const d = Math.atan2(fx - kx, fy - ky) * 0.6; c.save(); c.translate(fx, fy); c.rotate(-d); poly(c, CLOTH2, -0.035 * T, -0.03 * T, 0.03 * T, -0.03 * T, 0.105 * T, 0.018 * T, 0.105 * T, 0.036 * T, -0.04 * T, 0.036 * T); c.restore(); };
    const drawArm = ([a, b]: [number, number], knit: string, skin: string) => { const ex = sx + Math.sin(a) * 0.15 * T, ey = sy + 0.03 * T + Math.cos(a) * 0.15 * T, s = a + b, hx = ex + Math.sin(s) * 0.14 * T, hy = ey + Math.cos(s) * 0.14 * T; limb(c, skin, ex, ey, hx, hy, 0.055 * T, 0.045 * T); limb(c, knit, sx, sy + 0.03 * T, ex, ey, 0.085 * T, 0.075 * T); c.fillStyle = skin; c.beginPath(); c.arc(hx, hy, 0.034 * T, 0, 7); c.fill(); };
    drawArm(p.arms[1], KNIT2, SKIN2); drawLeg(legs[1], CLOTH2); drawLeg(legs[0], CLOTH);
    // Body: a knitted jumper, darker on the back.
    const nx = Math.cos(lean), ny = Math.sin(lean);
    poly(c, KNIT, -0.075 * T * nx, -0.075 * T * ny + 0.03, 0.07 * T * nx, 0.07 * T * ny + 0.03, sx + 0.095 * T * nx, sy + 0.095 * T * ny, sx + 0.04 * T * nx, sy - 0.02 * T, sx - 0.085 * T * nx, sy - 0.085 * T * ny);
    poly(c, KNIT2, -0.075 * T * nx, -0.075 * T * ny + 0.03, 0.0, 0.03, sx - 0.02 * T, sy + 0.05 * T, sx - 0.085 * T * nx, sy - 0.085 * T * ny);
    // Head: a face in profile and hair the wind takes.
    c.save(); c.translate(sx + Math.sin(lean) * 0.055 * T, sy - 0.05 * T); c.rotate(lean * 0.25); c.scale(T, T);
    poly(c, SKIN2, -0.035, 0.03, 0.03, 0.04, 0.035, -0.03, -0.03, -0.03);
    poly(c, SKIN, -0.035, -0.02, -0.04, -0.12, 0.055, -0.15, 0.068, -0.1, 0.066, -0.085, 0.094, -0.058, 0.07, -0.05, 0.072, -0.02, 0.055, 0.004, 0.02, -0.002);
    poly(c, HAIR, 0.046, -0.082, 0.05, -0.094, 0.064, -0.09, 0.062, -0.08);
    const w = Math.sin(now / 110) * 0.008;
    poly(c, HAIR, 0.07, -0.125, 0.052, -0.118, 0.015, -0.115, 0.0, -0.07, -0.016, -0.075, -0.02, -0.03, -0.055, -0.045, -0.105, -0.05 + w, -0.08, -0.075, -0.125, -0.095 - w, -0.09, -0.11, -0.12, -0.15 + w, -0.07, -0.15, -0.085, -0.19 - w, -0.03, -0.18, -0.01, -0.205, 0.03, -0.185, 0.075, -0.18, 0.06, -0.16);
    c.restore();
    const neck = { x: g.x + f * (sx + 0.015 * T - 0.05), y: g.y + (sy - 0.035 * T - low) * stoop };
    c.restore();
    this.tail(c, neck, f, now, dt);
    c.save(); c.translate(neck.x, neck.y); c.scale(f, stoop); c.rotate(lean * 0.5);
    poly(c, RED, -0.1 * T, -0.02 * T, 0.0, -0.05 * T, 0.075 * T, -0.02 * T, 0.09 * T, 0.03 * T, 0.0, 0.055 * T, -0.1 * T, 0.045 * T); poly(c, RED2, -0.04 * T, 0.045 * T, 0.09 * T, 0.03 * T, 0.03 * T, 0.075 * T);
    c.restore();
    // The near arm goes over the scarf.
    c.save(); c.translate(g.x, g.y); c.scale(f, stoop); c.translate(-0.05, -low); drawArm(p.arms[0], KNIT, SKIN); c.restore();
  }

  /** The scarf: a chain of points that follows the neck and is carried off by the wind, drawn as a torn ribbon. */
  private tail(c: C2, neck: { x: number; y: number }, f: number, now: number, dt: number): void {
    const N = 9, L = 0.185, s = this.scarf;
    if (s.length !== N || Math.hypot(s[0].x - neck.x, s[0].y - neck.y) > 2) { this.scarf = Array.from({ length: N }, (_, i) => ({ x: neck.x - f * i * L, y: neck.y + i * 0.03 })); return this.tail(c, neck, f, now, dt); }
    s[0].x = neck.x - f * 0.06; s[0].y = neck.y;
    for (let i = 1; i < N; i++) {
      s[i].x -= f * 3.2 * dt; s[i].y += (0.25 + 1.5 * Math.sin(now / 170 - i * 0.85) * (i / N)) * dt;
      const dx = s[i].x - s[i - 1].x, dy = s[i].y - s[i - 1].y, d = Math.hypot(dx, dy) || 1; s[i].x = s[i - 1].x + dx / d * L; s[i].y = s[i - 1].y + dy / d * L;
    }
    const n = (i: number, w: number) => { const a = s[Math.max(0, i - 1)], b = s[Math.min(N - 1, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1, sg = b.x < a.x ? 1 : -1; return [s[i].x + (b.y - a.y) / d * w * sg, s[i].y - (b.x - a.x) / d * w * sg] as const; };
    // Down the lower side is the darker inside of the cloth.
    poly(c, RED2, ...n(0, -0.02), ...n(2, 0.0), ...n(4, 0.02), ...n(4, -0.2), ...n(2, -0.17), ...n(0, -0.08));
    poly(c, RED, ...n(0, 0.08), ...n(2, 0.08), ...n(4, 0.12), ...n(6, 0.17), ...n(8, 0.1), ...n(6, 0.05), ...n(5, 0.0), ...n(6, -0.09), ...n(7, -0.22), ...n(5, -0.2), ...n(4, -0.13), ...n(2, -0.09), ...n(0, -0.06));
  }
}
