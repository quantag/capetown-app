// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { COLS, DOT, DX, DY, ROWS, STAR, WALL, place, type Game } from '../lib/games/maze';

/**
 * The picture of Maze: neon tubes on black, drawn in real pixels. The whole scene is painted on a small canvas with
 * CELL pixels to a cell and then enlarged without smoothing, so every pixel is the same size; the glow of the tubes
 * is a second small canvas that is enlarged smoothly under it.
 *
 * The figures are our own: you (a square fellow with a feeler, on two feet) and four monsters: Burr, a spiky ball
 * with one eye; Slug, a jelly with eyes on stalks; Imp, a grumpy triangle on two feet; and Flap, a round thing with
 * wings and fangs. Each is a small set of rules that say which pixel gets which colour.
 */
export const CELL = 13;
const PW = COLS * CELL, PH = ROWS * CELL, MID = (CELL - 1) / 2;
/** The field is the same night in every skin: neon needs the dark. */
export const FIELD = '#05040d';
export const HERO = '#5dffa0', ICE = '#a8e4ff', GOLD = '#ffd23c';
export const MONSTERS = ['#ff4fa8', '#b07bff', '#ff8a2b', '#35c4ff'];
/** A spot of plain body colour on each monster and on you, in cells from the middle; the tests read it. */
const spot = (x: number, y: number): [number, number] => [x / CELL, y / CELL];
export const MONSTER_SPOT = [spot(-4, 0), spot(-4, 3), spot(0, -4), spot(0, -2)];
export const HERO_SPOT = spot(-4, 3);

type C = CanvasRenderingContext2D;
type Rgb = [number, number, number];
const INK = '#130f2b', WHITE = '#ffffff';
const hex = (s: string): Rgb => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (colour: string, to: string, t: number) => { const [r, g, b] = blend(hex(colour), hex(to), t).map(Math.round); return `rgb(${r},${g},${b})`; };
function sheet(w: number, h: number): [HTMLCanvasElement, C] {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  return [cv, cv.getContext('2d')!];
}

/** The tubes' colours, top and bottom of the field: another pair on every level, then round again. */
const TUBES: [string, string][] = [['#22a7ff', '#a24bff'], ['#ff4fb4', '#7a5cff'], ['#1fe0b0', '#2b8cff'], ['#ff9a3c', '#ff3f86']];
interface Walls { key: string; lines: HTMLCanvasElement; glow: HTMLCanvasElement }
let walls: Walls | null = null;
/**
 * The walls of a level. For every pixel we take its distance to the middle line of the nearest wall: the middle line
 * itself is the bright core of the tube, a ring four pixels out is its glass, and the light falls off from both.
 */
function wallsOf(g: Game): Walls {
  const isWall = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g.cells[y * COLS + x] === WALL;
  const key = `${g.level % TUBES.length}|${g.cells.map((v) => (v === WALL ? 1 : 0)).join('')}`;
  if (walls?.key === key) return walls;
  const [lines, a] = sheet(PW, PH), [glow, b] = sheet(PW, PH);
  const la = a.createImageData(PW, PH), gl = b.createImageData(PW, PH);
  const [top, low] = TUBES[(g.level - 1) % TUBES.length].map(hex) as [Rgb, Rgb], white: Rgb = [255, 255, 255];
  for (let py = 0; py < PH; py++) for (let px = 0; px < PW; px++) {
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
    let d = 99;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      if (!isWall(x, y)) continue;
      const mx = px - (x * CELL + MID), my = py - (y * CELL + MID);
      // To the cell's middle, and along the wall to the neighbours on its right and below.
      const right = isWall(x + 1, y) ? CELL : 0, down = isWall(x, y + 1) ? CELL : 0, left = isWall(x - 1, y) ? -CELL : 0, up = isWall(x, y - 1) ? -CELL : 0;
      d = Math.min(d, Math.hypot(mx - Math.max(left, Math.min(right, mx)), my), Math.hypot(mx, my - Math.max(up, Math.min(down, my))));
    }
    const colour = blend(top, low, py / PH), i = (py * PW + px) * 4;
    const set = (im: ImageData, [r, gr, bl]: Rgb, al: number) => { im.data[i] = r; im.data[i + 1] = gr; im.data[i + 2] = bl; im.data[i + 3] = al; };
    if (d < 0.5) set(la, blend(colour, white, 0.62), 255);
    else if (Math.abs(d - 4) < 0.5) set(la, blend(colour, white, 0.12), 255);
    const light = 0.42 * Math.exp(-Math.abs(d - 4) / 1.5) + 0.3 * Math.exp(-d / 1.6) + (d < 4 ? 0.1 : 0);
    set(gl, colour, Math.round(255 * Math.min(0.7, light)));
  }
  a.putImageData(la, 0, 0); b.putImageData(gl, 0, 0);
  walls = { key, lines, glow };
  return walls;
}

/** How a figure looks right now. lx, ly: where it looks (-1, 0 or 1); step: 0 to 3, the picture of its walk. */
interface Look { lx: number; ly: number; step: number; frozen?: boolean; icy?: boolean; asleep?: boolean; blink?: boolean }
type Paint = (x: number, y: number, w: number, h: number, colour: string) => void;
const HALF = 9, SIDE = HALF * 2 + 1;
/** Fills every pixel for which `inside` is true: light along the top, dark along the bottom, the body between. */
function shape(c: Paint, colour: string, inside: (x: number, y: number) => boolean) {
  const light = shade(colour, WHITE, 0.45), dark = shade(colour, '#0a0420', 0.38);
  for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) if (inside(x, y)) c(x, y, 1, 1, !inside(x, y - 1) ? light : !inside(x, y + 1) ? dark : colour);
}
/** An eye, 3 pixels wide and 4 high, around x, y. */
function eye(c: Paint, x: number, y: number, l: Look) {
  if (l.asleep || l.blink) { c(x - 1, y + 1, 3, 1, INK); return; }
  c(x - 1, y - 2, 3, 4, WHITE);
  if (l.frozen) c(x, y - 1, 1, 1, INK);
  else c(l.lx < 0 ? x - 1 : x, l.ly < 0 ? y - 2 : l.ly > 0 ? y : y - 1, l.lx ? 2 : 1, 2, INK);
}
const chatter = (c: Paint, y: number, n: number) => { for (let x = -n; x <= n; x++) c(x, y + (Math.abs(x) % 2), 1, 1, INK); };

function burr(c: Paint, col: string, l: Look) {
  const turn = (l.step / 4) * (Math.PI / 4);
  shape(c, col, (x, y) => { const r = Math.hypot(x, y); if (r < 5.3) return true; const a = Math.atan2(y, x) + turn, f = Math.abs((((a / (Math.PI / 4)) % 1) + 1) % 1 - 0.5) * 2; return r < 4.6 + 3.6 * f; });
  if (l.asleep || l.blink) c(-2, 0, 5, 1, INK);
  else {
    c(-1, -3, 3, 5, WHITE); c(-2, -2, 5, 3, WHITE);
    if (l.frozen) c(0, -1, 1, 1, INK); else c((l.lx > 0 ? 0 : -1), (l.ly > 0 ? -1 : -2), 2, 2, INK);
  }
  if (l.frozen) chatter(c, 3, 2); else if (!l.asleep) { c(-2, 3, 5, 1, INK); c(-1, 3, 1, 1, WHITE); c(1, 3, 1, 1, WHITE); }
}
function slug(c: Paint, col: string, l: Look) {
  const s = l.step % 2;
  const stalk = shade(col, '#0a0420', 0.25);
  c(-3, -4, 1, 5, stalk); c(3, -4, 1, 5, stalk);
  shape(c, col, (x, y) => y <= 6 && (x / (6.6 + s * 0.9)) ** 2 + ((y - 3) / (4.2 - s * 0.7)) ** 2 < 1);
  // A lid around each eye, so that the pupils show against the night.
  for (const e of [-3, 3]) { c(e - 1, -8 + s, 3, 6, stalk); c(e - 2, -7 + s, 5, 4, stalk); eye(c, e, -5 + s, l); }
  if (l.frozen) chatter(c, 3, 3); else { c(-2, 3, 1, 1, INK); c(2, 3, 1, 1, INK); c(-1, 4, 3, 1, INK); }
}
function imp(c: Paint, col: string, l: Look) {
  const s = l.step % 2, up = -s;
  const boot = shade(col, '#0a0420', 0.45);
  c(-4, 6 + (l.step === 1 ? -1 : 0), 3, 1, boot); c(2, 6 + (l.step === 3 ? -1 : 0), 3, 1, boot);
  shape(c, col, (x, y) => y - up >= -7 && y - up <= 5 && Math.abs(x) <= (y - up + 7) * 0.52 + 0.6);
  eye(c, -2, up, l); eye(c, 2, up, l);
  if (!l.asleep) { c(-4, up - 2, 2, 1, INK); c(-2, up - 1, 2, 1, INK); c(0, up, 1, 1, INK); c(1, up - 1, 2, 1, INK); c(3, up - 2, 2, 1, INK); }
  if (l.frozen) chatter(c, up + 3, 3); else for (let x = -3; x <= 3; x++) { c(x, up + 3, 1, 1, INK); c(x, up + 4, 1, 1, x % 2 ? WHITE : INK); }
}
function flap(c: Paint, col: string, l: Look) {
  const beat = l.frozen || l.asleep ? 0 : [-3, 0, 3, 0][l.step], wing = shade(col, '#0a0420', 0.22);
  for (const e of [-1, 1]) for (let i = 0; i < 5; i++) { const y = Math.round((beat * i) / 4); c(e * (4 + i), y - 1, 1, i === 4 ? 1 : 4 - (i % 2), wing); }
  shape(c, col, (x, y) => Math.hypot(x, y - 1) < 5.2 || (y <= -3 && y >= -7 && Math.abs(Math.abs(x) - 3) <= (y + 7) * 0.4 + 0.6));
  eye(c, -2, 0, l); eye(c, 2, 0, l);
  if (l.frozen) chatter(c, 3, 2); else { c(-2, 3, 5, 1, INK); c(-2, 4, 1, 1, WHITE); c(2, 4, 1, 1, WHITE); }
}
function hero(c: Paint, col: string, l: Look, glad: boolean) {
  const s = l.step % 2, up = -s, boot = shade(col, '#0a0420', 0.5);
  c(-4 + (l.step === 1 ? 1 : 0), 6 - (l.step === 1 ? 1 : 0), 3, 1, boot); c(2 - (l.step === 3 ? 1 : 0), 6 - (l.step === 3 ? 1 : 0), 3, 1, boot);
  // The feeler bends back when you run.
  c(0, up - 6, 1, 2, boot); c(-l.lx - (l.lx > 0 ? 1 : 0), up - 8, 2, 2, GOLD);
  shape(c, col, (x, y) => Math.abs(x) <= 5 && y - up >= -5 && y - up <= 5 && !(Math.abs(x) === 5 && Math.abs(y - up) === 5));
  eye(c, -2 + l.lx, up - 1 + l.ly, l); eye(c, 2 + l.lx, up - 1 + l.ly, l);
  if (glad) { c(-2 + l.lx, up + 2, 5, 1, INK); c(-1 + l.lx, up + 3, 3, 1, INK); } else { c(-1 + l.lx, up + 3, 3, 1, INK); }
}

const KINDS = [burr, slug, imp, flap];
/** Every picture of a figure is painted once and kept. */
const kept = new Map<string, HTMLCanvasElement>();
function picture(who: number, l: Look, glad = false): HTMLCanvasElement {
  const key = [who, l.lx, l.ly, l.step, +!!l.frozen, +!!l.icy, +!!l.asleep, +!!l.blink, +glad].join();
  let p = kept.get(key);
  if (!p) {
    const [cv, c] = sheet(SIDE, SIDE);
    const paint: Paint = (x, y, w, h, colour) => { c.fillStyle = colour; c.fillRect(x + HALF, y + HALF, w, h); };
    if (who < 0) hero(paint, HERO, l, glad); else KINDS[who](paint, l.icy ? ICE : MONSTERS[who], l);
    kept.set(key, p = cv);
  }
  return p;
}

const STAR_ROWS = [
  ['.....#.....', '.....#.....', '.....#.....', '....#o#....', '...#ooo#...', '###ooooo###', '...#ooo#...', '....#o#....', '.....#.....', '.....#.....', '.....#.....'],
  ['...........', '.....#.....', '.....#.....', '....#o#....', '....ooo....', '.##ooooo##.', '....ooo....', '....#o#....', '.....#.....', '.....#.....', '...........'],
];
const Z_ROWS = ['###', '.#.', '###'];
function rows(c: C, x: number, y: number, r: string[], colours: Record<string, string>) {
  r.forEach((line, j) => { for (let i = 0; i < line.length; i++) if (colours[line[i]]) { c.fillStyle = colours[line[i]]; c.fillRect(x + i, y + j, 1, 1); } });
}
function shine(c: C, x: number, y: number, r: number, colour: string, a: number) {
  const [red, gr, bl] = hex(colour), g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${red},${gr},${bl},${a})`); g.addColorStop(1, `rgba(${red},${gr},${bl},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Something that just happened, fading out; x and y in cells. */
export interface Fx { kind: 'ring' | 'bits' | 'text'; x: number; y: number; at: number; for: number; colour: string; text: string }
/** The pixel letters, for the canvas and the signs on the field (CSS .maze). */
export const PIXEL_FONT = 'CapeTown Pixel';
let scene: [HTMLCanvasElement, C] | null = null;

/** Paints the whole field on a canvas of any size with the shape COLS by ROWS. */
export function drawMaze(c: C, w: number, h: number, g: Game, now: number, moving: boolean, fx: Fx[]) {
  const k = w / COLS, wall = wallsOf(g);
  scene ??= sheet(PW, PH);
  const [cv, s] = scene;
  s.clearRect(0, 0, PW, PH);
  s.drawImage(wall.lines, 0, 0);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  c.fillStyle = FIELD; c.fillRect(0, 0, w, h);
  c.imageSmoothingEnabled = true; c.drawImage(wall.glow, 0, 0, w, h);

  const beat = Math.floor(now / 260) % 2;
  for (let i = 0; i < g.cells.length; i++) {
    const v = g.cells[i]; if (v !== DOT && v !== STAR) continue;
    const x = i % COLS, y = Math.floor(i / COLS), px = x * CELL + MID, py = y * CELL + MID;
    if (v === DOT) { s.fillStyle = '#ffe9d2'; s.fillRect(px - 1, py - 1, 3, 3); continue; }
    shine(c, (x + 0.5) * k, (y + 0.5) * k, k * (beat ? 0.95 : 1.1), GOLD, 0.38);
    rows(s, px - 5, py - 5, STAR_ROWS[beat], { '#': GOLD, o: '#fff6cf' });
  }

  const me = place(g.me), at = (v: number) => Math.round(v * CELL + MID);
  g.chasers.forEach((ch, i) => {
    const q = place(ch), who = i % KINDS.length, asleep = ch.wait > 0, frozen = g.frozen > 0 && !asleep;
    // Frozen ones turn to ice and flicker shortly before they move again.
    const icy = frozen && !(g.frozen < 1.5 && Math.floor(now / 150) % 2 === 1);
    const dx = me.x - q.x, dy = me.y - q.y, side = Math.abs(dx) >= Math.abs(dy);
    const look: Look = { lx: side ? Math.sign(dx) : 0, ly: side ? 0 : Math.sign(dy), step: frozen || asleep ? 0 : Math.floor(now / 130 + i) % 4, frozen, icy, asleep, blink: !frozen && (now + i * 870) % 3400 < 130 };
    const x = at(q.x) + (frozen ? Math.floor(now / 60) % 2 : 0), y = at(q.y);
    if (!asleep) shine(c, (q.x + 0.5) * k, (q.y + 0.5) * k, k * 1.05, icy ? ICE : MONSTERS[who], 0.34);
    s.globalAlpha = asleep ? 0.5 : 1;
    s.drawImage(picture(who, look), x - HALF, y - HALF);
    s.globalAlpha = 1;
    if (icy) { s.fillStyle = WHITE; s.fillRect(x + 6, y - 7, 1, 3); s.fillRect(x + 5, y - 6, 3, 1); s.fillRect(x - 7, y - 3, 1, 1); }
    if (asleep) rows(s, x + 5, y - 7 - Math.floor(now / 400 + i) % 3, Z_ROWS, { '#': '#d9d4ff' });
  });

  const d = g.me.dir, run = moving && d >= 0;
  const look: Look = { lx: d < 0 ? 0 : DX[d], ly: d < 0 ? 0 : DY[d], step: run ? Math.floor((me.x + me.y) * 4 + 400) % 4 : 0, blink: now % 3100 < 130 };
  shine(c, (me.x + 0.5) * k, (me.y + 0.5) * k, k * 1.2, HERO, 0.36);
  s.drawImage(picture(-1, look, g.frozen > 0), at(me.x) - HALF, at(me.y) - HALF);

  // What just happened: a ring of sparks, shards, the points won.
  for (const f of fx) {
    const t = (now - f.at) / f.for; if (t < 0 || t >= 1 || f.kind === 'text') continue;
    const n = f.kind === 'ring' ? 20 : 9;
    s.fillStyle = f.colour; s.globalAlpha = 1 - t;
    for (let i = 0; i < n; i++) {
      const an = f.kind === 'ring' ? (i * Math.PI * 2) / n : i * 0.7 + f.x * 3, r = f.kind === 'ring' ? 4 + 24 * t : 3 + (10 + 3 * (i % 3)) * t, sz = t < 0.5 ? 2 : 1;
      s.fillRect(Math.round(f.x * CELL + Math.cos(an) * r), Math.round(f.y * CELL + Math.sin(an) * r + (f.kind === 'bits' ? 5 * t * t : 0)), sz, sz);
    }
    s.globalAlpha = 1;
  }
  c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, w, h);
  for (const f of fx) {
    const t = (now - f.at) / f.for; if (t < 0 || t >= 1 || f.kind !== 'text') continue;
    c.font = `600 ${Math.round(k * 0.66)}px "${PIXEL_FONT}", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const x = Math.min(w - k * 1.2, Math.max(k * 1.2, f.x * k)), y = (f.y - 0.6 - 0.8 * t) * k;
    c.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3; c.lineWidth = k * 0.12; c.strokeStyle = FIELD; c.strokeText(f.text, x, y); c.fillStyle = f.colour; c.fillText(f.text, x, y); c.globalAlpha = 1;
  }
}
