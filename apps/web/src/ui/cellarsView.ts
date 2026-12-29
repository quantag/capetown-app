// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ASLEEP, ATTACK, BAR, BARREL, CHASE, DEAD, DOOR, DYING, EXIT, EYE, F_LAMP, F_LAVA, F_SKY, F_TOXIC, HOUND, KINDS, LIFT, PAIN, SHRIKE, SWITCH, WALL, WEAPONS, W_EXIT, W_LAMP, W_METAL, W_PANEL, W_ROCK, W_SWITCH, W_SWITCH_ON, openness, sees, slant, type Game } from '../lib/games/cellars';
import { paintFlats, paintSky, paintWalls, SKY_H, SKY_W, TS } from './cellarsPaint';
import { figures, GUN, MUZZLE, SIDES, type Act, type Frame } from './cellarsFigures';

/**
 * The picture of Boom: what you see from where you stand.
 *
 * The level is counted point by point into a small picture (up to 640 points wide, fewer on a slow device), which is
 * then stretched over the canvas. It needs no graphics chip and looks the same on every device. Column by column one
 * look goes out from your eyes through the cells. Of every cell it crosses, the look paints the floor and the ceiling
 * it sees, then the step up or the drop of the ceiling to the next cell, and what is left open of the column narrows
 * until a wall closes it, or a slanted wall inside the cell. Every point remembers how far away it is; what stands in
 * the level is drawn after that, point by point, wherever it is nearer.
 *
 * Light is counted once for every level: each lamp, each pool of slag and the way out shine in their own colour as far
 * as they can see, corners are darker, and the result lies over the level like a cloth (lightMap below). While you
 * play only the distance, a flickering lamp and the flash of a shot change it. All pictures are painted by the program
 * itself when the game opens (cellarsPaint.ts and cellarsFigures.ts); there are no picture files.
 */
/** How wide the picture looks: half the width of the view at one cell's distance. */
const PLANE = 0.7;
/** The widths the picture may have; a device that is too slow for one gets the next. */
const WIDTHS = [640, 512, 400, 320, 256];
/** Points of the light cloth per cell, and how many of them are really counted. */
const LP = 16, LC = 4;
const KEY_COLOURS = { red: '#d8372c', blue: '#3f7be0', yellow: '#e6c02a' };

const sheet = (w: number, h: number) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
/** A picture and its smaller copies, for what is far away: 128, 64, 32 and 16 points. */
function smaller(src: Uint32Array): Uint32Array[] {
  const out = [src];
  for (let size = TS, n = 0; n < 3; n++, size >>= 1) {
    const from = out[n], half = size >> 1, to = new Uint32Array(half * half);
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
      const i = y * 2 * size + x * 2, a = from[i], b = from[i + 1], c = from[i + size], d = from[i + size + 1], mean = (s: number) => (((a >>> s) & 255) + ((b >>> s) & 255) + ((c >>> s) & 255) + ((d >>> s) & 255)) >> 2;
      to[y * half + x] = 0xff000000 | mean(16) << 16 | mean(8) << 8 | mean(0);
    }
    out.push(to);
  }
  return out;
}
interface Paints { walls: Uint32Array[][]; flats: Uint32Array[][]; sky: Uint32Array }
let paints: Paints | null = null;
const painted = (): Paints => paints ?? (paints = { walls: [], flats: [], sky: paintSky() });
/** Paints what a level shows and no level before it did. */
function paintFor(g: Game, P: Paints) {
  const walls = paintWalls(), flats = paintFlats();
  for (const n of new Set([...g.wt, W_ROCK, W_METAL, W_SWITCH_ON])) if (n < walls.length) P.walls[n] ??= smaller(walls[n]);
  for (const n of new Set([...g.ft, ...g.ct])) if (n < flats.length) P.flats[n] ??= smaller(flats[n]);
}
/** Wall pictures with lamps in them: their bright points shine in the dark. */
const SHINES = new Set([W_EXIT, W_LAMP, W_PANEL, W_SWITCH, W_SWITCH_ON]);

/** The light of a level, LP by LP points per cell, as packed colours in which 128 is plain daylight. */
function lightMap(g: Game): Uint32Array {
  const w = g.w, h = g.h, cw = w * LC, ch = h * LC, col = new Float32Array(cw * ch * 3), open = new Uint8Array(cw * ch), air = g.air;
  const shut = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= w || cy >= h || g.kind[cy * w + cx] === WALL || g.kind[cy * w + cx] === SWITCH || g.kind[cy * w + cx] === EXIT;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const cx = Math.floor(x / LC), cy = Math.floor(y / LC), i = cy * w + cx;
    if (shut(cx, cy) || (g.diag[i] && openness(g.diag[i], (x + 0.5) / LC - cx, (y + 0.5) / LC - cy) < -0.1)) continue;
    const l = 0.13 + (g.light[i] / 15) ** 1.15 * 0.95, sky = g.ct[i] === F_SKY, o = (y * cw + x) * 3; open[y * cw + x] = 1;
    col[o] = l * air[0] * (sky ? 1.18 : 1); col[o + 1] = l * air[1] * (sky ? 0.88 : 1); col[o + 2] = l * air[2] * (sky ? 0.82 : 1);
  }
  // Everything that shines: where, how high, its colour and its reach.
  const lamps: number[][] = [];
  for (const d of g.decor) if (d.kind === 'lamp') lamps.push([d.x, d.y, 0.68, 1.15, 0.74, 0.34, 4.6]);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const i = cy * w + cx, x = cx + 0.5, y = cy + 0.5;
    if (shut(cx, cy)) {
      const c = g.kind[i] === EXIT ? [0.25, 0.95, 0.4, 3] : g.kind[i] === SWITCH ? [0.9, 0.3, 0.2, 2.2] : g.wt[i] === W_LAMP ? [1.0, 0.68, 0.32, 4] : g.wt[i] === W_PANEL ? [0.3, 0.42, 0.4, 2] : null;
      if (c) for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!shut(cx + ax, cy + ay)) lamps.push([x + ax * 0.56, y + ay * 0.56, 0.6, ...c]);
      continue;
    }
    if (g.ct[i] === F_LAMP) lamps.push([x, y, Math.max(0.3, g.ce[i] - g.fl[i] - 0.05), 0.62, 0.62, 0.56, 3.4]);
    if ((cx + cy) % 2 === 0) { if (g.ft[i] === F_LAVA) lamps.push([x, y, 0.15, 0.62, 0.26, 0.06, 3]); else if (g.ft[i] === F_TOXIC) lamps.push([x, y, 0.15, 0.1, 0.34, 0.06, 2.4]); }
  }
  for (const [lx, ly, up, r, gr, b, far] of lamps) {
    const lz = g.fl[Math.floor(ly) * w + Math.floor(lx)] + up;
    for (let y = Math.max(0, Math.floor((ly - far) * LC)); y < Math.min(ch, (ly + far) * LC); y++) for (let x = Math.max(0, Math.floor((lx - far) * LC)); x < Math.min(cw, (lx + far) * LC); x++) {
      if (!open[y * cw + x]) continue;
      const px = (x + 0.5) / LC, py = (y + 0.5) / LC, d = Math.hypot(px - lx, py - ly);
      if (d >= far) continue;
      const i = Math.floor(py) * w + Math.floor(px), z = g.fl[i] + Math.min(0.4, (g.ce[i] - g.fl[i]) / 2);
      if (g.kind[i] === DOOR || !sees(g, lx, ly, lz, px, py, z)) continue;
      const k = (1 - d / far) ** 2 * 1.25, o = (y * cw + x) * 3;
      col[o] += r * k; col[o + 1] += gr * k; col[o + 2] += b * k;
    }
  }
  // Soft edges: every point takes a part of its neighbours, then the cloth is drawn finer, darker towards the walls.
  const soft = new Float32Array(col.length);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let n = 0, a = 0, b = 0, c = 0;
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const px = x + u, py = y + v; if (px < 0 || py < 0 || px >= cw || py >= ch || !open[py * cw + px]) continue; const k = u || v ? 1 : 2, o = (py * cw + px) * 3; n += k; a += col[o] * k; b += col[o + 1] * k; c += col[o + 2] * k; }
    // A point inside a wall takes the light in front of it, so that the last points before the wall are not black.
    if (n) { const o = (y * cw + x) * 3; soft[o] = a / n; soft[o + 1] = b / n; soft[o + 2] = c / n; if (!open[y * cw + x]) open[y * cw + x] = 2; }
  }
  const W = w * LP, H = h * LP, out = new Uint32Array(W * H), up = LC / LP;
  const edge = (d: number) => 0.52 + 0.48 * Math.min(1, d / 0.3);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    if (shut(cx, cy)) continue;
    const west = shut(cx - 1, cy), east = shut(cx + 1, cy), north = shut(cx, cy - 1), south = shut(cx, cy + 1), nw = shut(cx - 1, cy - 1), ne = shut(cx + 1, cy - 1), sw = shut(cx - 1, cy + 1), se = shut(cx + 1, cy + 1), dg = g.diag[cy * w + cx];
    for (let v = 0; v < LP; v++) for (let u = 0; u < LP; u++) {
      const fx = (u + 0.5) / LP, fy = (v + 0.5) / LP, gx = (cx * LP + u + 0.5) * up - 0.5, gy = (cy * LP + v + 0.5) * up - 0.5, x0 = Math.floor(gx), y0 = Math.floor(gy);
      let n = 0, a = 0, b = 0, c = 0;
      for (let q = 0; q < 4; q++) { const px = x0 + (q & 1), py = y0 + (q >> 1); if (px < 0 || py < 0 || px >= cw || py >= ch || !open[py * cw + px]) continue; const k = (q & 1 ? gx - x0 : 1 - gx + x0) * (q >> 1 ? gy - y0 : 1 - gy + y0), o = (py * cw + px) * 3; n += k; a += soft[o] * k; b += soft[o + 1] * k; c += soft[o + 2] * k; }
      let k = 128 / (n || 1);
      if (west) k *= edge(fx); if (east) k *= edge(1 - fx); if (north) k *= edge(fy); if (south) k *= edge(1 - fy);
      if (nw && !north && !west) k *= edge(Math.hypot(fx, fy)); if (ne && !north && !east) k *= edge(Math.hypot(1 - fx, fy)); if (sw && !south && !west) k *= edge(Math.hypot(fx, 1 - fy)); if (se && !south && !east) k *= edge(Math.hypot(1 - fx, 1 - fy));
      if (dg) k *= edge(Math.max(0, openness(dg, fx, fy)) * 0.7);
      const pack = (t: number) => Math.max(4, Math.min(255, t * k)) | 0;
      out[(cy * LP + v) * W + cx * LP + u] = pack(c) << 16 | pack(b) << 8 | pack(a);
    }
  }
  return out;
}

export interface CellarsColours { text: string; accent: string }
/** Makes the drawing for one canvas. `draw` paints one picture of the game as it is now. */
export function cellarsView(cv: HTMLCanvasElement) {
  const c = cv.getContext('2d', { alpha: false })!;
  let small = sheet(2, 2), sc = small.getContext('2d')!, image = sc.createImageData(2, 2), dots = new Uint32Array(image.data.buffer), depth = new Float32Array(4);
  const hand = sheet(170 * GUN, 130 * GUN), hc = hand.getContext('2d')!;
  // Which cells have been seen, for the small map, and the light. Both are counted again for a new level and a new life.
  let of: Uint8Array | null = null, seen = new Uint8Array(0), cloth: Uint32Array = new Uint32Array(0);
  // How long the last pictures took, to find the width this device can draw smoothly.
  let size = -1, slow = 0, count = 0;
  let held: HTMLCanvasElement | null = null, shade = -1;
  // Which way a monster looks: where it last walked to.
  const facing = new WeakMap<object, { x: number; y: number; a: number }>();

  interface Seen { x: number; d: number; z: number; tall: number; f: Frame; px: number; py: number; glow: boolean; white: boolean; feet: number; floor: number }
  const draw = (g: Game, now: number, col: CellarsColours) => {
    const began = performance.now();
    const W = cv.width, H = cv.height, P = painted(), F = figures(), t = now / 1000;
    if (size < 0) size = W >= 900 ? 0 : W >= 600 ? 1 : 2;
    const sw = Math.max(80, Math.min(WIDTHS[size], W)), sh = Math.max(2, Math.round(H / W * sw / 2) * 2), half = sh / 2, focal = sw / 2 / PLANE;
    if (small.width !== sw || small.height !== sh) { small = sheet(sw, sh); sc = small.getContext('2d')!; image = sc.createImageData(sw, sh); dots = new Uint32Array(image.data.buffer); depth = new Float32Array(sw * sh); }
    if (of !== g.kind) { of = g.kind; seen = new Uint8Array(g.kind.length); cloth = lightMap(g); paintFor(g, P); }
    const gw = g.w, gh = g.h, fl = g.fl, ce = g.ce, lm = cloth, lw = gw * LP, LS = Math.log2(TS / LP);
    const dx = Math.cos(g.a), dy = Math.sin(g.a), px = -dy * PLANE, py = dx * PLANE;
    // The eyes bob a little with every step.
    const eye = g.view + EYE + Math.sin(g.walked * 5.2) * 0.022;
    const flash = g.flash > 0 ? 190 : 0, drift = (t * 14) | 0, mask = TS - 1, texel = TS / focal * 1.25;
    const sky = P.sky, turn = ((g.a / (Math.PI * 2)) % 1 + 1) % 1;
    // A lamp that is about to die: mostly on, now and then nearly off.
    const beat = Math.sin(t * 11) + Math.sin(t * 17.3) + Math.sin(t * 4.1), dying = beat > 1.1 ? 0.3 : beat > 0.8 ? 0.6 : 1;
    const fade = (d: number, cell: number) => { const v = 256 - d * 10; return ((v < 56 ? 56 : v) * (g.flick[cell] ? dying : 1) + flash / (0.6 + d)) | 0; };

    for (let x = 0; x < sw; x++) {
      const cam = 2 * (x + 0.5) / sw - 1, rx = dx + px * cam, ry = dy + py * cam;
      let cx = Math.floor(g.x), cy = Math.floor(g.y);
      const ddx = rx === 0 ? 1e30 : Math.abs(1 / rx), ddy = ry === 0 ? 1e30 : Math.abs(1 / ry), sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1;
      let tx = rx < 0 ? (g.x - cx) * ddx : (cx + 1 - g.x) * ddx, ty = ry < 0 ? (g.y - cy) * ddy : (cy + 1 - g.y) * ddy;
      let top = 0, bot = sh, cur = cy * gw + cx, was = 0;
      const skyX = ((turn + Math.atan2(cam * PLANE, 1) / (Math.PI * 2) + 1) % 1 * SKY_W * 2 | 0) % SKY_W;
      for (let n = 0; n < 200 && top < bot; n++) {
        let side: number, d: number;
        const here = cur, hx = cx, hy = cy;
        if (tx < ty) { d = tx; tx += ddx; cx += sx; side = 0; } else { d = ty; ty += ddy; cy += sy; side = 1; }
        // A slanted wall inside this cell ends the look before it leaves the cell.
        const dg = g.diag[here], cut = dg ? slant(dg, g.x - hx, g.y - hy, rx, ry, was) : 1e30, cuts = cut < d;
        if (cuts) d = cut;
        was = d;
        if (d < 0.01) d = 0.01;
        seen[here] = 1;
        const fc = fl[here], cc = ce[here];
        // The floor of the cell the look is in.
        if (fc < eye) {
          const from = Math.max(top, Math.ceil(half + (eye - fc) * focal / d - 0.5));
          if (from < bot) {
            const tex = g.ft[here], k = (eye - fc) * focal, pics = P.flats[tex], hot = tex === F_TOXIC || tex === F_LAVA, slide = hot ? (tex === F_LAVA ? drift >> 2 : drift) : 0;
            for (let y = from, o = from * sw + x; y < bot; y++, o += sw) {
              const far = k / (y + 0.5 - half), m = far * texel < 1.7 ? 0 : far * texel < 3.4 ? 1 : far * texel < 6.8 ? 2 : 3, u = ((g.x + rx * far) * TS) | 0, v = ((g.y + ry * far) * TS) | 0;
              const p = pics[m][((v + slide) & mask) >> m << 7 - m | (u & mask) >> m], f = hot ? 256 : fade(far, here), l = hot ? 0xb0b0b0 : lm[(v >> LS) * lw + (u >> LS)];
              const r = (p & 255) * (l & 255) * f >> 15, e = ((p >>> 8) & 255) * ((l >>> 8) & 255) * f >> 15, b = ((p >>> 16) & 255) * (l >>> 16) * f >> 15;
              dots[o] = 0xff000000 | (b > 255 ? 255 : b) << 16 | (e > 255 ? 255 : e) << 8 | (r > 255 ? 255 : r); depth[o] = far;
            }
            bot = from;
          }
        }
        // And its ceiling, or the sky over it.
        if (cc > eye) {
          const to = Math.min(bot, Math.ceil(half - (cc - eye) * focal / d - 0.5));
          if (to > top) {
            const tex = g.ct[here], k = (cc - eye) * focal;
            if (tex === F_SKY) for (let y = top, o = top * sw + x; y < to; y++, o += sw) { dots[o] = sky[Math.min(SKY_H - 1, (y * SKY_H / half) | 0) * SKY_W + skyX]; depth[o] = 1e9; }
            else {
              const pics = P.flats[tex], lit = tex === F_LAMP;
              for (let y = top, o = top * sw + x; y < to; y++, o += sw) {
                const far = k / (half - y - 0.5), m = far * texel < 1.7 ? 0 : far * texel < 3.4 ? 1 : far * texel < 6.8 ? 2 : 3, u = ((g.x + rx * far) * TS) | 0, v = ((g.y + ry * far) * TS) | 0;
                const p = pics[m][(v & mask) >> m << 7 - m | (u & mask) >> m], f = lit ? (g.flick[here] ? 256 * dying | 0 : 256) : fade(far, here) * 7 >> 3, l = lit ? 0x90a0a8 : lm[(v >> LS) * lw + (u >> LS)];
                const r = (p & 255) * (l & 255) * f >> 15, e = ((p >>> 8) & 255) * ((l >>> 8) & 255) * f >> 15, b = ((p >>> 16) & 255) * (l >>> 16) * f >> 15;
                dots[o] = 0xff000000 | (b > 255 ? 255 : b) << 16 | (e > 255 ? 255 : e) << 8 | (r > 255 ? 255 : r); depth[o] = far;
              }
            }
            top = to;
          }
        }
        if (top >= bot) break;
        // What the next cell shows of itself: all of it when it is a wall, else its step up and what hangs down from its ceiling.
        const out = cx < 0 || cy < 0 || cx >= gw || cy >= gh, next = out ? -1 : cy * gw + cx;
        const fn = out ? 0 : fl[next], cn = out ? 0 : ce[next], shut = cuts || cn - fn < 0.01;
        const ex = g.x + d * rx, ey = g.y + d * ry, at = cuts ? (ex - hx) * 1.4142 : side === 0 ? ey : ex, part = at - Math.floor(at), u = Math.min(TS - 1, ((cuts ? rx - ry < 0 : side === 0 ? rx < 0 : ry > 0) ? 1 - part : part) * TS | 0);
        // The light on the wall is that of the floor just before it.
        const qx = Math.min(hx + 0.93, Math.max(hx + 0.07, ex - rx * 0.05)), qy = Math.min(hy + 0.93, Math.max(hy + 0.07, ey - ry * 0.05)), wl = lm[((qy * LP) | 0) * lw + ((qx * LP) | 0)];
        const strength = fade(d, here) * (cuts ? 1.42 : side ? 1.32 : 1.55), lr = (wl & 255) * strength / 128, lg = ((wl >>> 8) & 255) * strength / 128, lb = (wl >>> 16) * strength / 128;
        const each = d / focal, m = each * TS < 1.7 ? 0 : each * TS < 3.4 ? 1 : each * TS < 6.8 ? 2 : 3, um = u >> m, open = g.ct[here] === F_SKY;
        const wall = (y0: number, y1: number, tex: number, peg: number) => {
          const a = Math.max(top, y0), b = Math.min(bot, y1);
          if (b <= a) return;
          const pic = P.walls[tex][m], shines = SHINES.has(tex);
          let z = eye - (a + 0.5 - half) * each;
          for (let y = a, o = a * sw + x; y < b; y++, o += sw, z -= each) {
            const p = pic[((((peg - z) * TS + 65536) & mask) >> m) << 7 - m | um];
            // Darker towards the floor and the ceiling.
            const low = z - fc, high = open ? 1 : cc - z, near = low < high ? low : high, ao = near < 0.22 ? 0.58 + near * 1.9 : 1;
            let pr = p & 255, pg = (p >>> 8) & 255, pb = (p >>> 16) & 255;
            if (!shines || pr + pg + pb < 400) { pr = pr * lr * ao / 256; pg = pg * lg * ao / 256; pb = pb * lb * ao / 256; if (pr > 255) pr = 255; if (pg > 255) pg = 255; if (pb > 255) pb = 255; }
            dots[o] = 0xff000000 | (pb | 0) << 16 | (pg | 0) << 8 | (pr | 0); depth[o] = d;
          }
        };
        const row = (h: number) => Math.ceil(half - (h - eye) * focal / d - 0.5);
        if (shut) {
          if (cuts) { wall(top, bot, g.wt[here], 1); break; }
          if (!out) seen[next] = 1;
          // A door's picture rides with the door; every other wall's picture stays where the wall is.
          if (!out && g.kind[next] === DOOR) { const mv = g.movers[g.moverAt[next]], hidden = mv.secret || mv.trap; wall(row(mv.hi), bot, g.wt[next], hidden ? 1 : fn + 1); wall(top, row(mv.hi), g.wt[here], 1); } else wall(top, bot, out ? 3 : g.wt[next], 1);
          break;
        }
        if (fn > fc) { const y0 = row(fn); wall(y0, row(fc), g.kind[next] === LIFT ? 2 : g.wt[next], fn); if (y0 < bot) bot = y0; }
        if (cn < cc) {
          const y1 = row(cn);
          if (!(open && g.ct[next] === F_SKY)) { if (g.kind[next] === DOOR) { const mv = g.movers[g.moverAt[next]], y = row(mv.hi); wall(row(cc), y, g.wt[here], 1); wall(y, y1, g.wt[next], cn + 1); } else wall(row(cc), y1, g.wt[here], 1); if (y1 > top) top = y1; }
        }
        cur = next;
      }
    }

    // What stands, lies and flies in the level: from far to near, and only where nothing is in front.
    const list: Seen[] = [], halos: number[][] = [];
    const put = (x: number, y: number, z: number, tall: number, f: Frame, glow = false, white = false, feet = 0, floor = 0) => {
      const rx = x - g.x, ry = y - g.y, ahead = rx * dx + ry * dy;
      if (ahead < 0.15) return;
      list.push({ x: (rx * -dy + ry * dx) / PLANE / ahead, d: ahead, z, tall, f, px: x, py: y, glow, white, feet, floor });
    };
    const cellAt = (x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return cx < 0 || cy < 0 || cx >= gw || cy >= gh ? 0 : cy * gw + cx; };
    /** Light in the air around a fire: a soft disc of colour, added to what is behind it. */
    const halo = (x: number, y: number, z: number, r: number, red: number, green: number, blue: number) => { const rx = x - g.x, ry = y - g.y, ahead = rx * dx + ry * dy; if (ahead > 0.2) halos.push([(rx * -dy + ry * dx) / PLANE / ahead, ahead, z, r, red, green, blue]); };
    for (const d of g.decor) {
      const f = F.decor[d.kind], i = cellAt(d.x, d.y);
      put(d.x, d.y, d.kind === 'hang' ? ce[i] - f.tall : fl[i], f.tall, f, d.kind === 'lamp', false, d.kind === 'hang' ? 0 : 0.2, fl[i]);
      if (d.kind === 'lamp') halo(d.x, d.y, fl[i] + 0.65, 0.55, 90, 56, 20);
    }
    for (const i of g.items) if (!i.taken) { const f = F.items[i.kind], z = fl[cellAt(i.x, i.y)], key = i.kind === 'red' || i.kind === 'blue' || i.kind === 'yellow'; put(i.x, i.y, z + (key ? 0.12 + Math.sin(t * 2.4) * 0.03 : 0), f.tall, f, key, false, 0.16, z); if (key) halo(i.x, i.y, z + 0.3, 0.4, i.kind === 'blue' ? 16 : 70, i.kind === 'red' ? 14 : i.kind === 'blue' ? 40 : 56, i.kind === 'blue' ? 90 : 12); }
    let make = 1;
    for (const m of g.monsters) {
      const set = F.monsters[m.kind], k = KINDS[m.kind], floor = fl[cellAt(m.x, m.y)];
      if (m.kind === BARREL) { if (m.state < DYING) put(m.x, m.y, m.z, set.walk[0].tall, set.walk[0], false, m.hurt > 0, k.r * 1.1, floor); continue; }
      // It looks where it walks, at you when it strikes, and somewhere of its own while it sleeps.
      const to = Math.atan2(g.y - m.y, g.x - m.x);
      let look = facing.get(m);
      if (!look) facing.set(m, look = { x: m.x, y: m.y, a: m.x * 7.3 + m.y * 3.1 });
      const gone = Math.hypot(m.x - look.x, m.y - look.y);
      if (m.state === CHASE && gone > 0.05) { look.a = m.kind === SHRIKE ? to : Math.atan2(m.y - look.y, m.x - look.x); look.x = m.x; look.y = m.y; } else if (m.state === ATTACK || m.state === PAIN || (m.state === CHASE && gone < 0.001 && m.wait < 0.4)) look.a = to;
      const side = ((Math.round((look.a - to) / (Math.PI * 2) * SIDES) % SIDES) + SIDES) % SIDES;
      const strikes = m.state === ATTACK && m.t < k.wind * 0.6;
      const stride = m.kind === SHRIKE ? t * 9 + m.x : m.walked * (m.kind === HOUND ? 3.4 : 5);
      const act: Act = m.state === DEAD ? 'dead' : m.state === DYING ? (m.t > 0.3 ? 'die0' : 'die1') : m.state === PAIN ? 'pain' : m.state === ATTACK ? (strikes ? 'attack' : 'aim') : m.state === ASLEEP && m.kind !== SHRIKE ? 'w1' : (['w0', 'w1', 'w2', 'w3'] as Act[])[Math.floor(stride) % 4];
      const f = set.see(act, side, make > 0);
      put(m.x, m.y, m.z, f.tall, f, false, m.hurt > 0 && m.state < DYING, m.state === DEAD ? 0 : k.r * 1.25, floor);
      if (strikes && k.far) halo(m.x, m.y, m.z + k.tall * 0.55, 0.9, 120, 66, 20);
    }
    // The pictures of the monsters are made one by one while the game runs, so that nobody waits for them.
    for (const m of g.monsters) if (make > 0 && F.monsters[m.kind].next()) make--;
    for (const s of g.shots) { const f = F.shots[s.kind][Math.floor(t * 12) % 2]; put(s.x, s.y, s.z - f.tall / 2, f.tall, f, true); if (s.kind === 3) halo(s.x, s.y, s.z, 0.5, 30, 100, 16); else halo(s.x, s.y, s.z, s.kind === 1 ? 0.9 : 0.65, 150, 70, 18); }
    for (const p of g.puffs) { const set = F.puffs[p.kind], f = set[Math.min(set.length - 1, Math.floor((1 - p.t / (p.kind === 2 ? 0.45 : 0.3)) * set.length))]; put(p.x, p.y, p.z - f.tall / 2, f.tall, f, p.kind === 2); if (p.kind === 2) halo(p.x, p.y, p.z, 1.9, 420 * p.t, 220 * p.t, 60 * p.t); }
    list.sort((a, b) => b.d - a.d);
    // First the shadows on the floor, so that nothing floats.
    for (const s of list) {
      if (!s.feet || s.floor >= eye || s.d > 12) continue;
      const cx = sw / 2 * (1 + s.x), cy = half + (eye - s.floor) * focal / s.d, wide = s.feet * focal / s.d, high = Math.max(1, (eye - s.floor) * focal * s.feet / (s.d * s.d));
      for (let y = Math.max(0, Math.ceil(cy - high)); y < Math.min(sh, cy + high); y++) for (let x = Math.max(0, Math.ceil(cx - wide)), o = y * sw + x; x < Math.min(sw, cx + wide); x++, o++) {
        const q = 1 - ((x - cx) / wide) ** 2 - ((y - cy) / high) ** 2;
        if (q <= 0 || Math.abs(depth[o] - s.d) > s.feet * 1.8) continue;
        const p = dots[o], k = 256 - Math.min(150, q * 230) | 0;
        dots[o] = 0xff000000 | (((p >>> 16) & 255) * k >> 8) << 16 | (((p >>> 8) & 255) * k >> 8) << 8 | (p & 255) * k >> 8;
      }
    }
    for (const s of list) {
      const unit = focal / s.d, f = s.f, wide = s.tall * f.w / f.h * unit, high = s.tall * unit;
      const left = sw / 2 * (1 + s.x) - wide / 2, up = half - (s.z + s.tall - eye) * unit;
      const x0 = Math.max(0, Math.ceil(left - 0.5)), x1 = Math.min(sw, Math.ceil(left + wide - 0.5)), y0 = Math.max(0, Math.ceil(up - 0.5)), y1 = Math.min(sh, Math.ceil(up + high - 0.5));
      if (x1 <= x0 || y1 <= y0) continue;
      const cell = cellAt(s.px, s.py), l = lm[((s.py * LP) | 0) * lw + ((s.px * LP) | 0)] ?? 0x808080, k = fade(s.d, cell) * 1.5 / 128;
      const lr = s.glow ? 256 : (l & 255) * k + 14, lg = s.glow ? 256 : ((l >>> 8) & 255) * k + 14, lb = s.glow ? 256 : (l >>> 16) * k + 14, near = s.d - 0.02, pix = f.pix, across = f.w / wide;
      for (let y = y0; y < y1; y++) {
        const fy = Math.min(f.h - 1, ((y + 0.5 - up) / high * f.h) | 0) * f.w;
        let fx = (x0 + 0.5 - left) * across;
        for (let x = x0, o = y * sw + x0; x < x1; x++, o++, fx += across) {
          if (depth[o] < near) continue;
          const p = pix[fy + (fx < f.w - 1 ? fx | 0 : f.w - 1)];
          if (!p) continue;
          if (s.white) { dots[o] = 0xff000000 | Math.min(255, ((p >>> 16) & 255) + 70) << 16 | Math.min(255, ((p >>> 8) & 255) + 70) << 8 | Math.min(255, (p & 255) + 130); continue; }
          const r = (p & 255) * lr / 256, e = ((p >>> 8) & 255) * lg / 256, b = ((p >>> 16) & 255) * lb / 256;
          dots[o] = 0xff000000 | (b > 255 ? 255 : b | 0) << 16 | (e > 255 ? 255 : e | 0) << 8 | (r > 255 ? 255 : r | 0);
        }
      }
    }
    for (const [hx, d, z, r, red, green, blue] of halos) {
      const cx = sw / 2 * (1 + hx), cy = half - (z - eye) * focal / d, R = Math.min(sw * 0.7, r * focal / d);
      for (let y = Math.max(0, Math.ceil(cy - R)); y < Math.min(sh, cy + R); y++) for (let x = Math.max(0, Math.ceil(cx - R)), o = y * sw + x; x < Math.min(sw, cx + R); x++, o++) {
        let q = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (R * R);
        if (q <= 0 || depth[o] < d - r * 0.6) continue;
        q *= q; const p = dots[o], a = (p & 255) + red * q, e = ((p >>> 8) & 255) + green * q, b = ((p >>> 16) & 255) + blue * q;
        dots[o] = 0xff000000 | (b > 255 ? 255 : b | 0) << 16 | (e > 255 ? 255 : e | 0) << 8 | (a > 255 ? 255 : a | 0);
      }
    }
    sc.putImageData(image, 0, 0);

    // Your own hands with the weapon, in the light of the place you stand in.
    const set = F.weapons[g.weapon], w = WEAPONS[g.weapon], since = w.every - g.cool, firing = g.flash > 0 || (g.weapon === BAR && since < 0.2 && g.cool > 0);
    const gun = firing ? set.fire : set.hold, scale = sh / 200 * 1.2 / GUN, own = cellAt(g.x, g.y), ll = lm[((g.y * LP) | 0) * lw + ((g.x * LP) | 0)], bright = Math.min(1, ((ll & 255) + ((ll >>> 8) & 255) + (ll >>> 16)) / 300 * (g.flick[own] ? dying : 1) + 0.3 + (g.flash > 0 ? 0.5 : 0));
    const sway = Math.sin(g.walked * 2.6) * sh * 0.022, dip = Math.abs(Math.cos(g.walked * 2.6)) * sh * 0.022 + (g.want !== g.weapon ? sh * 0.2 : 0) + (g.cool > 0 && !firing && g.weapon !== BAR ? Math.max(0, 1 - since / 0.25) * sh * 0.03 : 0);
    const dark = Math.round((1 - bright) * 32) / 32;
    // Shaded anew only when the weapon or the light on it is another one.
    if (held !== gun || shade !== dark) { held = gun; shade = dark; if (hand.height < gun.height) hand.height = gun.height; }
    hc.globalCompositeOperation = 'copy'; hc.drawImage(gun, 0, 0); hc.globalCompositeOperation = 'source-atop'; hc.fillStyle = `rgba(6,4,8,${(1 - bright).toFixed(2)})`; hc.fillRect(0, 0, gun.width, gun.height);
    const gx = Math.round(sw / 2 - gun.width * scale / 2 + sway), gy = Math.round(sh * 0.925 - gun.height * scale + dip + sh * 0.02), fire = MUZZLE[g.weapon];
    if (g.flash > 0 && fire) {
      // The flash: a star of fire at the barrel, brightest in the middle, a new one for every shot.
      const mx = gx + gun.width * scale / 2 + fire.x * scale * GUN, my = gy + (gun.height - fire.y * GUN) * scale, r = fire.r * scale * GUN;
      sc.globalCompositeOperation = 'lighter';
      const glow = sc.createRadialGradient(mx, my, 0, mx, my, r * 2.4); glow.addColorStop(0, 'rgba(255,170,70,0.75)'); glow.addColorStop(0.3, 'rgba(255,120,30,0.3)'); glow.addColorStop(1, 'rgba(255,90,20,0)'); sc.fillStyle = glow; sc.fillRect(mx - r * 2.4, my - r * 2.4, r * 4.8, r * 4.8);
      for (const [len, tone] of [[1, 'rgba(255,120,30,0.8)'], [0.68, 'rgba(255,200,90,0.9)'], [0.4, 'rgba(255,250,220,1)']] as const) {
        sc.fillStyle = tone; sc.beginPath();
        for (let n = 0; n < 18; n++) { const a = n / 18 * 6.283 + g.seed % 7, q = r * len * (n % 2 ? 0.34 : 0.75 + ((g.seed >>> n) & 3) * 0.16); sc.lineTo(mx + Math.cos(a) * q, my + Math.sin(a) * q); }
        sc.fill();
      }
      sc.globalCompositeOperation = 'source-over';
    }
    sc.imageSmoothingEnabled = true;
    sc.drawImage(hand, 0, 0, gun.width, gun.height, gx, gy, Math.round(gun.width * scale), Math.round(gun.height * scale));
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low';
    c.drawImage(small, 0, 0, sw, sh, 0, 0, W, H);

    // The mark in the middle.
    const u = H / 100, mid = H / 2;
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(W / 2 - u * 0.25, mid - u * 1.6, u * 0.5, u * 1.1); c.fillRect(W / 2 - u * 0.25, mid + u * 0.5, u * 0.5, u * 1.1); c.fillRect(W / 2 - u * 1.6, mid - u * 0.25, u * 1.1, u * 0.5); c.fillRect(W / 2 + u * 0.5, mid - u * 0.25, u * 1.1, u * 0.5);

    // Along the bottom: health, armour, what is in the weapon, and the keys.
    const bh = u * 11, by = H - bh, font = (size: number) => `800 ${Math.round(u * size)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    const iron = c.createLinearGradient(0, by, 0, H); iron.addColorStop(0, '#4a4642'); iron.addColorStop(0.08, '#35312e'); iron.addColorStop(1, '#1c1918'); c.fillStyle = iron; c.fillRect(0, by, W, bh);
    c.fillStyle = 'rgba(255,240,220,0.25)'; c.fillRect(0, by, W, Math.max(1, u * 0.3));
    // Sunk fields in the iron, with rivets between them.
    for (const [x0, x1] of [[1.2 * u, W * 0.24], [W * 0.25, W * 0.48], [W * 0.49, W - u * 19], [W - u * 18, W - u * 1.2]]) { c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(x0, by + u * 1, x1 - x0, bh - u * 1.8); c.fillStyle = 'rgba(255,240,220,0.12)'; c.fillRect(x0, H - u * 0.9, x1 - x0, Math.max(1, u * 0.2)); }
    const cell = (x: number, label: string, value: string, colour: string) => {
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.font = font(2.6); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillText(label, x, by + u * 3.6);
      c.font = font(6); c.fillStyle = colour; c.fillText(value, x, by + u * 9.4);
    };
    const health = Math.ceil(g.health);
    cell(u * 3, 'HEALTH', `${health}`, health > 50 ? '#e9e4d8' : health > 25 ? '#e6c02a' : '#ff5a48');
    cell(W * 0.26, 'ARMOUR', `${g.armour}`, g.armour ? '#8fd08a' : 'rgba(255,255,255,0.35)');
    cell(W * 0.5, w.name.toUpperCase(), w.ammo < 0 ? '--' : `${g.ammo[w.ammo]}`, w.ammo >= 0 && g.ammo[w.ammo] === 0 ? '#ff5a48' : '#e9e4d8');
    (['red', 'blue', 'yellow'] as const).forEach((key, n) => {
      const x = W - u * (16 - n * 4.6), y = by + u * 3.2;
      c.fillStyle = g.keys[key] ? KEY_COLOURS[key] : 'rgba(255,255,255,0.1)'; c.fillRect(x, y, u * 3.4, u * 5);
      if (g.keys[key]) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(x + u * 1.1, y + u * 1, u * 1.2, u * 1.2); c.fillRect(x + u * 1.45, y + u * 2.2, u * 0.5, u * 1.8); }
    });
    // The weapons you own, as small numbers over the bar.
    c.font = font(2.6); c.textAlign = 'center';
    for (let n = 0; n < WEAPONS.length; n++) if (g.has & (1 << n)) { c.fillStyle = n === g.want ? col.accent : 'rgba(255,255,255,0.5)'; c.fillText(`${n + 1}`, Math.min(W * 0.5 + u * 28, W - u * 34) + u * n * 3.4, by + u * 3.6); }

    // A small map of what has been seen so far.
    const mc = Math.max(2, Math.floor(H * 0.26 / Math.max(g.w, g.h))), mx = W - g.w * mc - u * 2, my = u * 2;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(mx - 3, my - 3, g.w * mc + 6, g.h * mc + 6);
    for (let i = 0; i < seen.length; i++) {
      if (!seen[i]) continue;
      const k = g.kind[i], m = g.movers[g.moverAt[i]];
      if (k === WALL && ce[i] - fl[i] < 0.01 || m?.trap && m.pos === 0) c.fillStyle = 'rgba(255,255,255,0.55)';
      else if (k === DOOR) c.fillStyle = m?.key ? KEY_COLOURS[m.key] : m?.secret && m.pos === 0 ? 'rgba(255,255,255,0.55)' : '#b98a4a';
      else if (k === SWITCH) c.fillStyle = g.switched ? '#6fd06a' : '#ff8a3a';
      else if (k === EXIT) c.fillStyle = col.accent;
      else if (k === LIFT) c.fillStyle = 'rgba(120,170,255,0.5)';
      else c.fillStyle = 'rgba(255,255,255,0.1)';
      c.fillRect(mx + (i % g.w) * mc, my + Math.floor(i / g.w) * mc, mc, mc);
    }
    c.fillStyle = col.accent; c.beginPath(); c.arc(mx + g.x * mc, my + g.y * mc, mc * 0.8, 0, Math.PI * 2); c.fill();
    c.strokeStyle = col.accent; c.lineWidth = Math.max(1, mc * 0.5); c.beginPath(); c.moveTo(mx + g.x * mc, my + g.y * mc); c.lineTo(mx + (g.x + dx * 1.8) * mc, my + (g.y + dy * 1.8) * mc); c.stroke();
    // What is still alive, and what has been found.
    c.font = font(2.8); c.textAlign = 'left'; c.textBaseline = 'top'; c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(u * 2, u * 2, u * 30, u * 4.6);
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillText(`KILLS ${g.kills}/${g.foes}  SECRETS ${g.secrets}/${g.hidden}`, u * 3, u * 3);
    // Being hurt shows as a red edge for a moment; a green one in the pool.
    if (g.hit > 0) { const red = c.createRadialGradient(W / 2, mid, H * 0.25, W / 2, mid, Math.hypot(W, H) * 0.55); red.addColorStop(0, 'rgba(190,20,10,0)'); red.addColorStop(1, `rgba(190,20,10,${Math.min(0.8, g.hit * 2.4)})`); c.fillStyle = red; c.fillRect(0, 0, W, H); }
    if (g.health <= 0) { c.fillStyle = 'rgba(120,0,0,0.45)'; c.fillRect(0, 0, W, H); }
    // Twenty pictures in a row that were too slow: from now on a smaller one. A single long one (a level's or a
    // monster's pictures are painted when first shown) says nothing of the device.
    slow += Math.min(60, performance.now() - began); count++;
    if (count >= 20) { const mean = slow / count; if (mean > 11) size = Math.min(WIDTHS.length - 1, size + (mean > 30 ? 2 : 1)); slow = 0; count = 0; }
  };
  return { draw };
}
