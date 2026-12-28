// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ASLEEP, ATTACK, BAR, BARREL, DEAD, DOOR, DYING, EXIT, EYE, F_SKY, F_TOXIC, HOUND, KINDS, LIFT, PAIN, SWITCH, WALL, WEAPONS, type Game } from '../lib/games/cellars';
import { paintFlats, paintSky, paintWalls, SKY_H, SKY_W, TS } from './cellarsPaint';
import { figures, type Frame } from './cellarsFigures';

/**
 * The picture of Boom: what you see from where you stand.
 *
 * The level is counted point by point into a small picture (at most 360 points wide), which is then stretched
 * over the canvas with hard edges, so it looks the same and costs the same on every device, with or without a
 * fast graphics chip. Column by column one look goes out from your eyes through the cells. Of every cell it
 * crosses, the look paints the floor and the ceiling it sees, then the step up or the drop of the ceiling to
 * the next cell, and what is left open of the column narrows until a wall closes it. Every point remembers how
 * far away it is; what stands in the level is drawn after that, point by point, wherever it is nearer.
 *
 * Light belongs to the room: every cell has its own, things farther away are darker, and a shot lights the
 * place up for a moment. All pictures are painted by the program itself when the game opens (cellarsPaint.ts
 * and cellarsFigures.ts); there are no picture files.
 */
/** How wide the picture looks: half the width of the view at one cell's distance. */
const PLANE = 0.7;
/** Steps of light, and how fast it falls with the distance. */
const LV = 16, FALL = 0.5;
const KEY_COLOURS = { red: '#d8372c', blue: '#3f7be0', yellow: '#e6c02a' };

const sheet = (w: number, h: number) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
/** A picture in one step of light, as plain numbers (one per point). */
function dimmed(src: Uint32Array, level: number): Uint32Array {
  const k = Math.round(256 * ((level + 1) / LV) ** 0.85), out = new Uint32Array(src.length);
  for (let i = 0; i < src.length; i++) { const p = src[i]; out[i] = 0xff000000 | ((((p >>> 16) & 255) * k >> 8) << 16) | ((((p >>> 8) & 255) * k >> 8) << 8) | ((p & 255) * k >> 8); }
  return out;
}
interface Paints { walls: Uint32Array[]; flats: Uint32Array[]; sky: Uint32Array; litWalls: (Uint32Array | undefined)[]; litFlats: (Uint32Array | undefined)[] }
let paints: Paints | null = null;
const painted = (): Paints => paints ?? (paints = { walls: paintWalls(), flats: paintFlats(), sky: paintSky(), litWalls: [], litFlats: [] });
const litWall = (P: Paints, tex: number, level: number) => P.litWalls[tex * LV + level] ?? (P.litWalls[tex * LV + level] = dimmed(P.walls[tex], level));
const litFlat = (P: Paints, tex: number, level: number) => P.litFlats[tex * LV + level] ?? (P.litFlats[tex * LV + level] = dimmed(P.flats[tex], level));

export interface CellarsColours { text: string; accent: string }
/** Makes the drawing for one canvas. `draw` paints one picture of the game as it is now. */
export function cellarsView(cv: HTMLCanvasElement) {
  const c = cv.getContext('2d', { alpha: false })!;
  let small = sheet(2, 2), sc = small.getContext('2d')!, image = sc.createImageData(2, 2), dots = new Uint32Array(image.data.buffer), depth = new Float32Array(4);
  // Which cells have been seen, for the small map. Counted again for a new level and a new life.
  let of: Uint8Array | null = null, seen = new Uint8Array(0);

  interface Seen { x: number; d: number; z: number; tall: number; f: Frame; light: number; glow: boolean; white: boolean }
  const draw = (g: Game, now: number, col: CellarsColours) => {
    const W = cv.width, H = cv.height, P = painted(), F = figures(), t = now / 1000;
    const sw = Math.max(80, Math.min(360, Math.ceil(W / 2))), sh = Math.max(2, Math.round(H / W * sw / 2) * 2), half = sh / 2, focal = sw / 2 / PLANE;
    if (small.width !== sw || small.height !== sh) { small = sheet(sw, sh); sc = small.getContext('2d')!; image = sc.createImageData(sw, sh); dots = new Uint32Array(image.data.buffer); depth = new Float32Array(sw * sh); }
    if (of !== g.kind) { of = g.kind; seen = new Uint8Array(g.kind.length); }
    const gw = g.w, gh = g.h, fl = g.fl, ce = g.ce, light = g.light;
    const dx = Math.cos(g.a), dy = Math.sin(g.a), px = -dy * PLANE, py = dx * PLANE;
    // The eyes bob a little with every step.
    const eye = g.view + EYE + Math.sin(g.walked * 5.2) * 0.022;
    const extra = g.flash > 0 ? 3 : 0, drift = (t * 9) | 0;
    const sky = P.sky, turn = ((g.a / (Math.PI * 2)) % 1 + 1) % 1;
    const lvl = (base: number, d: number) => { const v = (base + 2 + extra - d * FALL) | 0; return v < 0 ? 0 : v > LV - 1 ? LV - 1 : v; };

    for (let x = 0; x < sw; x++) {
      const cam = 2 * (x + 0.5) / sw - 1, rx = dx + px * cam, ry = dy + py * cam;
      let cx = Math.floor(g.x), cy = Math.floor(g.y);
      const ddx = rx === 0 ? 1e30 : Math.abs(1 / rx), ddy = ry === 0 ? 1e30 : Math.abs(1 / ry), sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1;
      let tx = rx < 0 ? (g.x - cx) * ddx : (cx + 1 - g.x) * ddx, ty = ry < 0 ? (g.y - cy) * ddy : (cy + 1 - g.y) * ddy;
      let top = 0, bot = sh, cur = cy * gw + cx;
      const skyX = ((turn + Math.atan2(cam * PLANE, 1) / (Math.PI * 2) + 1) % 1 * SKY_W * 2 | 0) % SKY_W;
      for (let n = 0; n < 200 && top < bot; n++) {
        let side: number, d: number;
        if (tx < ty) { d = tx; tx += ddx; cx += sx; side = 0; } else { d = ty; ty += ddy; cy += sy; side = 1; }
        if (d < 0.01) d = 0.01;
        seen[cur] = 1;
        const fc = fl[cur], cc = ce[cur], base = light[cur];
        // The floor of the cell the look is in.
        if (fc < eye) {
          const from = Math.max(top, Math.ceil(half + (eye - fc) * focal / d - 0.5));
          if (from < bot) {
            const tex = g.ft[cur], k = (eye - fc) * focal, slide = tex === F_TOXIC ? drift : 0;
            for (let y = from, o = from * sw + x; y < bot; y++, o += sw) {
              const far = k / (y + 0.5 - half), pic = litFlat(P, tex, tex === F_TOXIC ? Math.max(9, lvl(base, far)) : lvl(base, far));
              dots[o] = pic[(((((g.y + ry * far) * TS) | 0) + slide) & 63) << 6 | ((((g.x + rx * far) * TS) | 0) & 63)]; depth[o] = far;
            }
            bot = from;
          }
        }
        // And its ceiling, or the sky over it.
        if (cc > eye) {
          const to = Math.min(bot, Math.ceil(half - (cc - eye) * focal / d - 0.5));
          if (to > top) {
            const tex = g.ct[cur], k = (cc - eye) * focal;
            if (tex === F_SKY) for (let y = top, o = top * sw + x; y < to; y++, o += sw) { dots[o] = sky[Math.min(SKY_H - 1, (y * SKY_H / half) | 0) * SKY_W + skyX]; depth[o] = 1e9; }
            else for (let y = top, o = top * sw + x; y < to; y++, o += sw) {
              const far = k / (half - y - 0.5), pic = litFlat(P, tex, lvl(base - 1, far));
              dots[o] = pic[((((g.y + ry * far) * TS) | 0) & 63) << 6 | ((((g.x + rx * far) * TS) | 0) & 63)]; depth[o] = far;
            }
            top = to;
          }
        }
        if (top >= bot) break;
        // What the next cell shows of itself: all of it when it is a wall, else its step up and what hangs down from its ceiling.
        const out = cx < 0 || cy < 0 || cx >= gw || cy >= gh, next = out ? -1 : cy * gw + cx;
        const fn = out ? 0 : fl[next], cn = out ? 0 : ce[next], shut = cn - fn < 0.01;
        const at = side === 0 ? g.y + d * ry : g.x + d * rx, part = at - Math.floor(at), u = Math.min(TS - 1, ((side === 0 ? rx < 0 : ry > 0) ? 1 - part : part) * TS | 0);
        const wallLevel = lvl(base - side, d), each = d / focal * TS;
        const wall = (y0: number, y1: number, tex: number, peg: number) => {
          const a = Math.max(top, y0), b = Math.min(bot, y1);
          if (b <= a) return;
          const strip = litWall(P, tex, wallLevel);
          let v = (peg - eye) * TS + (a + 0.5 - half) * each + 64000;
          for (let y = a, o = a * sw + x; y < b; y++, o += sw, v += each) { dots[o] = strip[((v & 63) << 6) | u]; depth[o] = d; }
        };
        const row = (h: number) => Math.ceil(half - (h - eye) * focal / d - 0.5);
        if (shut) {
          if (!out) seen[next] = 1;
          // A door's picture rides with the door; every other wall's picture stays where the wall is.
          if (!out && g.kind[next] === DOOR) { const hi = g.movers[g.moverAt[next]].hi; wall(row(hi), bot, g.wt[next], g.movers[g.moverAt[next]].secret ? 1 : fn + 1); wall(top, row(hi), g.wt[cur], 1); } else wall(top, bot, out ? 3 : g.wt[next], 1);
          break;
        }
        if (fn > fc) { const y0 = row(fn); wall(y0, row(fc), g.kind[next] === LIFT ? 2 : g.wt[next], fn); if (y0 < bot) bot = y0; }
        if (cn < cc) {
          const y1 = row(cn);
          if (!(g.ct[cur] === F_SKY && g.ct[next] === F_SKY)) { if (g.kind[next] === DOOR) { const m = g.movers[g.moverAt[next]], y = row(m.hi); wall(row(cc), y, g.wt[cur], 1); wall(y, y1, g.wt[next], cn + 1); } else wall(row(cc), y1, g.wt[cur], 1); if (y1 > top) top = y1; }
        }
        cur = next;
      }
    }

    // What stands, lies and flies in the level: from far to near, and only where nothing is in front.
    const list: Seen[] = [];
    const put = (x: number, y: number, z: number, tall: number, f: Frame, base: number, glow = false, white = false) => {
      const rx = x - g.x, ry = y - g.y, ahead = rx * dx + ry * dy;
      if (ahead < 0.15) return;
      list.push({ x: (rx * -dy + ry * dx) / PLANE / ahead, d: ahead, z, tall, f, light: base, glow, white });
    };
    const lightAt = (x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return cx < 0 || cy < 0 || cx >= gw || cy >= gh ? 8 : light[cy * gw + cx]; };
    const floorOf = (x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return cx < 0 || cy < 0 || cx >= gw || cy >= gh ? 0 : fl[cy * gw + cx]; };
    for (const d of g.decor) {
      const f = F.decor[d.kind], i = Math.floor(d.y) * gw + Math.floor(d.x);
      put(d.x, d.y, d.kind === 'hang' ? ce[i] - f.tall : fl[i], f.tall, f, light[i], d.kind === 'lamp');
    }
    for (const i of g.items) if (!i.taken) { const f = F.items[i.kind]; put(i.x, i.y, floorOf(i.x, i.y), f.tall, f, lightAt(i.x, i.y) + 2); }
    for (const m of g.monsters) {
      const set = F.monsters[m.kind], k = KINDS[m.kind];
      let f: Frame;
      if (m.kind === BARREL) { if (m.state >= DYING) continue; f = set.walk[0]; }
      else if (m.state === DEAD) f = set.dead;
      else if (m.state === DYING) f = m.t > 0.28 ? set.die[0] : set.die[1];
      else if (m.state === PAIN) f = set.pain;
      else if (m.state === ATTACK) f = m.t < k.wind * 0.6 ? set.attack : set.aim;
      else f = set.walk[m.state === ASLEEP ? 0 : Math.floor(m.walked * (m.kind === HOUND ? 2.2 : 3.2)) % 2];
      put(m.x, m.y, m.z, f.tall, f, lightAt(m.x, m.y), m.state === ATTACK && m.t < k.wind * 0.6 && k.far, m.hurt > 0 && m.state < DYING);
    }
    for (const s of g.shots) { const f = F.shots[s.kind][Math.floor(t * 12) % 2]; put(s.x, s.y, s.z - f.tall / 2, f.tall, f, 15, true); }
    for (const p of g.puffs) { const set = F.puffs[p.kind], f = set[Math.min(set.length - 1, Math.floor((1 - p.t / (p.kind === 2 ? 0.45 : 0.3)) * set.length))]; put(p.x, p.y, p.z - f.tall / 2, f.tall, f, p.kind === 2 ? 15 : lightAt(p.x, p.y), p.kind === 2); }
    list.sort((a, b) => b.d - a.d);
    for (const s of list) {
      const unit = focal / s.d, f = s.f, wide = s.tall * f.w / f.h * unit, high = s.tall * unit;
      const left = sw / 2 * (1 + s.x) - wide / 2, up = half - (s.z + s.tall - eye) * unit;
      const x0 = Math.max(0, Math.ceil(left - 0.5)), x1 = Math.min(sw, Math.ceil(left + wide - 0.5)), y0 = Math.max(0, Math.ceil(up - 0.5)), y1 = Math.min(sh, Math.ceil(up + high - 0.5));
      if (x1 <= x0 || y1 <= y0) continue;
      const k = s.glow ? 256 : Math.round(256 * ((lvl(s.light, s.d) + 1) / LV) ** 0.85), near = s.d - 0.02, pix = f.pix;
      for (let y = y0; y < y1; y++) {
        const fy = Math.min(f.h - 1, ((y + 0.5 - up) / high * f.h) | 0) * f.w;
        for (let x = x0, o = y * sw + x0; x < x1; x++, o++) {
          if (depth[o] < near) continue;
          const p = pix[fy + Math.min(f.w - 1, ((x + 0.5 - left) / wide * f.w) | 0)];
          if (!p) continue;
          dots[o] = s.white ? 0xffe8e8ff : 0xff000000 | ((((p >>> 16) & 255) * k >> 8) << 16) | ((((p >>> 8) & 255) * k >> 8) << 8) | ((p & 255) * k >> 8);
        }
      }
    }
    sc.putImageData(image, 0, 0);

    // Your own hands with the weapon, drawn into the small picture so that it is of one piece with the rest.
    const set = F.weapons[g.weapon], w = WEAPONS[g.weapon], since = w.every - g.cool, firing = g.flash > 0 || (g.weapon === BAR && since < 0.2 && g.cool > 0);
    const gun = firing ? set.fire : set.hold, scale = sh / 200 * 1.25;
    const sway = Math.sin(g.walked * 2.6) * sh * 0.022, dip = Math.abs(Math.cos(g.walked * 2.6)) * sh * 0.022 + (g.want !== g.weapon ? sh * 0.2 : 0) + (g.cool > 0 && !firing && g.weapon !== BAR ? Math.max(0, 1 - since / 0.25) * sh * 0.03 : 0);
    sc.imageSmoothingEnabled = false;
    sc.drawImage(gun, Math.round(sw / 2 - gun.width * scale / 2 + sway), Math.round(sh - gun.height * scale + dip + sh * 0.02), Math.round(gun.width * scale), Math.round(gun.height * scale));
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.imageSmoothingEnabled = false;
    c.drawImage(small, 0, 0, sw, sh, 0, 0, W, H);

    // The mark in the middle.
    const u = H / 100, mid = H / 2;
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(W / 2 - u * 0.25, mid - u * 1.6, u * 0.5, u * 1.1); c.fillRect(W / 2 - u * 0.25, mid + u * 0.5, u * 0.5, u * 1.1); c.fillRect(W / 2 - u * 1.6, mid - u * 0.25, u * 1.1, u * 0.5); c.fillRect(W / 2 + u * 0.5, mid - u * 0.25, u * 1.1, u * 0.5);

    // Along the bottom: health, armour, what is in the weapon, and the keys.
    const bh = u * 11, by = H - bh, font = (size: number) => `800 ${Math.round(u * size)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    c.fillStyle = 'rgba(8,8,10,0.72)'; c.fillRect(0, by, W, bh); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(0, by, W, Math.max(1, u * 0.25));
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
    for (let n = 0; n < WEAPONS.length; n++) if (g.has & (1 << n)) { c.fillStyle = n === g.want ? col.accent : 'rgba(255,255,255,0.5)'; c.fillText(`${n + 1}`, W * 0.5 + u * (n * 3.4 + 28), by + u * 3.6); }

    // A small map of what has been seen so far.
    const mc = Math.max(2, Math.floor(H * 0.26 / Math.max(g.w, g.h))), mx = W - g.w * mc - u * 2, my = u * 2;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(mx - 3, my - 3, g.w * mc + 6, g.h * mc + 6);
    for (let i = 0; i < seen.length; i++) {
      if (!seen[i]) continue;
      const k = g.kind[i], m = g.movers[g.moverAt[i]];
      if (k === WALL && ce[i] - fl[i] < 0.01) c.fillStyle = 'rgba(255,255,255,0.55)';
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
  };
  return { draw };
}
