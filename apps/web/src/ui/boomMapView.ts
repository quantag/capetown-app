// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { DECOR, FOES, ITEMS } from '../lib/games/cellars';
import { NOT_FLOOR, SKY, STEP, floorAt, height, isWall, signAt, thingAt, width, type BoomMap, type Floor } from '../lib/boomedit/model';
import { figures, type Frame } from './cellarsFigures';
import { TS, paintFlats, paintWalls } from './cellarsPaint';

/**
 * How BoomEditor draws a map from above (ui/BoomEdit.tsx), with the game's own pictures of walls, floors and figures.
 * A floor is as bright as its light, its height stands on it as a number, and a line marks every step: a thin one that
 * can be climbed, a thick one that cannot.
 */
export const KEYS: Record<string, string> = { r: '#d8372c', b: '#3f7be0', y: '#e6c02a', '(': '#d8372c', ')': '#3f7be0', '&': '#e6c02a' };
const WALL_PIC: Record<string, number> = { B: 1, M: 2, R: 3, W: 4, A: 13, K: 14, I: 15, C: 16, H: 17, N: 18, D: 5, r: 6, b: 7, y: 8, T: 9, X: 11, G: 12 };

const sheet = (w: number, h: number, pix: Uint32Array) => {
  const k = document.createElement('canvas'); k.width = w; k.height = h;
  const c = k.getContext('2d')!, im = c.createImageData(w, h);
  new Uint32Array(im.data.buffer).set(pix); c.putImageData(im, 0, 0);
  return k;
};
const solid = (pix: Uint32Array) => { const out = new Uint32Array(pix.length); for (let i = 0; i < pix.length; i++) out[i] = pix[i] | 0xff000000; return out; };
type Pics = Record<number, HTMLCanvasElement | undefined>;
let made: { walls: Pics; flats: Pics } | null = null;
/** The pictures of walls and floors, each painted when it is first shown (cellarsPaint.ts paints that way too). */
export function pics() {
  if (made) return made;
  const once = (list: Uint32Array[], own?: (n: number) => HTMLCanvasElement | null) => {
    const out: Pics = {};
    for (let n = 0; n < list.length; n++) Object.defineProperty(out, n, { configurable: true, enumerable: true, get: () => { const v = own?.(n) ?? sheet(TS, TS, solid(list[n])); Object.defineProperty(out, n, { value: v, enumerable: true }); return v; } });
    return out;
  };
  // The sky is no picture of a floor: here it is a plain evening.
  const sky = () => { const k = document.createElement('canvas'); k.width = k.height = TS; const c = k.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, TS); g.addColorStop(0, '#24365c'); g.addColorStop(1, '#a8644a'); c.fillStyle = g; c.fillRect(0, 0, TS, TS); return k; };
  return (made = { walls: once(paintWalls()), flats: once(paintFlats(), (n) => (n === SKY ? sky() : null)) });
}
const things = new Map<string, HTMLCanvasElement | null>();
/** The picture of a thing; an item goes before a door of the same sign. */
export function thingPic(k: string): HTMLCanvasElement | null {
  let p = things.get(k);
  if (p === undefined) {
    const F = figures(), f: Frame | undefined = Object.hasOwn(ITEMS, k) ? F.items[ITEMS[k]] : Object.hasOwn(FOES, k) ? F.monsters[FOES[k]]?.walk[0] : Object.hasOwn(DECOR, k) ? F.decor[DECOR[k]] : undefined;
    things.set(k, (p = f ? sheet(f.w, f.h, f.pix) : null));
  }
  return p;
}
export const wallPic = (m: Pick<BoomMap, 'wall'>, sign: string) => (pics().walls[WALL_PIC[sign] ?? m.wall] ?? pics().walls[0])!;

type Ctx = CanvasRenderingContext2D;
/** A thing in a square of k points: as high as it is, in the middle, never wider than the square. */
export function drawThing(c: Ctx, k: string, x: number, y: number, size: number, face = 0) {
  if (k === 'P') {
    c.save(); c.translate(x + size / 2, y + size / 2); c.rotate(face);
    c.beginPath(); c.arc(0, 0, size * 0.4, 0, Math.PI * 2); c.fillStyle = '#2f9e8f'; c.fill(); c.lineWidth = Math.max(1, size * 0.06); c.strokeStyle = '#fff'; c.stroke();
    c.beginPath(); c.moveTo(size * 0.27, 0); c.lineTo(-size * 0.15, -size * 0.18); c.lineTo(-size * 0.06, 0); c.lineTo(-size * 0.15, size * 0.18); c.closePath(); c.fillStyle = '#fff'; c.fill();
    c.restore(); return;
  }
  const p = thingPic(k); if (!p) return;
  const s = Math.min((size * 0.94) / p.width, (size * 0.94) / p.height), w = p.width * s, h = p.height * s;
  c.drawImage(p, x + (size - w) / 2, y + (size - h) / 2, w, h);
}
function drawSign(c: Ctx, m: BoomMap, x: number, y: number, s: string, px: number, py: number, k: number) {
  const shade = (a: number) => { c.fillStyle = `rgba(0,0,0,${a})`; c.fillRect(px, py, k, k); };
  if (s === 'E') {
    c.drawImage(pics().flats[2]!, px, py, k, k); shade(0.15);
    c.strokeStyle = '#8fc0ff'; c.lineWidth = Math.max(1.5, k * 0.08); c.strokeRect(px + k * 0.1, py + k * 0.1, k * 0.8, k * 0.8);
    c.beginPath(); c.moveTo(px + k * 0.3, py + k * 0.42); c.lineTo(px + k * 0.5, py + k * 0.24); c.lineTo(px + k * 0.7, py + k * 0.42); c.moveTo(px + k * 0.3, py + k * 0.58); c.lineTo(px + k * 0.5, py + k * 0.76); c.lineTo(px + k * 0.7, py + k * 0.58); c.stroke();
    return;
  }
  if (s === '/') {
    // The corner between two walls is filled, as the game does it.
    const wall = (ax: number, ay: number) => { const o = signAt(m, x + ax, y + ay); return NOT_FLOOR.has(o) && !'DrbyGSE()&/'.includes(o); }, north = wall(0, -1), west = wall(-1, 0);
    const f = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ax, ay]) => floorAt(m, x + ax, y + ay)).find(Boolean);
    c.drawImage(pics().flats[f?.ft ?? m.floor] ?? pics().flats[0]!, px, py, k, k); shade(0.6 * (1 - (f?.l ?? 9) / 15));
    const p: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]; p.splice(((north ? (west ? 0 : 1) : west ? 3 : 2) + 2) % 4, 1);
    c.save(); c.beginPath(); p.forEach(([u, v], n) => (n ? c.lineTo(px + u * k, py + v * k) : c.moveTo(px + u * k, py + v * k))); c.closePath(); c.clip(); c.drawImage(wallPic(m, '#'), px, py, k, k); shade(0.25); c.restore();
    return;
  }
  const door = 'DrbyG'.includes(s);
  c.drawImage(wallPic(m, s), px, py, k, k);
  if (!door && s !== 'T' && s !== 'X') shade(0.25);
  const frame = (colour: string, dash = false) => { c.save(); if (dash) c.setLineDash([k * 0.18, k * 0.12]); c.strokeStyle = colour; const l = Math.max(1.5, k * 0.1); c.lineWidth = l; c.strokeRect(px + l / 2, py + l / 2, k - l, k - l); c.restore(); };
  if (door) frame(KEYS[s] ?? (s === 'G' ? '#ff8a3a' : '#b98a4a')); else if (s === 'S') frame('#c9a3ff', true); else if (KEYS[s]) frame(KEYS[s], true); else if (s === 'T') frame('#ff8a3a'); else if (s === 'X') frame('#4fd08a');
}
function drawFloor(c: Ctx, f: Floor, px: number, py: number, k: number) {
  c.drawImage(pics().flats[f.ft] ?? pics().flats[0]!, px, py, k, k);
  c.fillStyle = `rgba(0,0,0,${0.62 * (1 - f.l / 15)})`; c.fillRect(px, py, k, k);
  if (f.ct === SKY && k > 9) { c.fillStyle = '#7fb4ff'; c.beginPath(); c.moveTo(px + k, py); c.lineTo(px + k, py + k * 0.2); c.lineTo(px + k - k * 0.2, py); c.fill(); }
}
export interface Look { /** Points per cell, and where the map's corner lies. */ k: number; x: number; y: number; grid?: boolean; /** A whole map: its rooms are outlined, and solid rock is darker. */ rooms?: boolean; numbers?: boolean; w: number; h: number }
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Draws the part of the map that is in sight. */
export function drawMap(c: Ctx, m: BoomMap, v: Look) {
  const { k } = v, w = width(m), h = height(m), x0 = Math.max(0, Math.floor(-v.x / k)), y0 = Math.max(0, Math.floor(-v.y / k)), x1 = Math.min(w, Math.ceil((v.w - v.x) / k)), y1 = Math.min(h, Math.ceil((v.h - v.y) / k));
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'medium';
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const f = floorAt(m, x, y), px = v.x + x * k, py = v.y + y * k;
    if (f) { drawFloor(c, f, px, py, k); continue; }
    const s = signAt(m, x, y); drawSign(c, m, x, y, s, px, py, k);
    // Rock with no room beside it steps back, so that the rooms stand out.
    if (v.rooms && isWall(s) && !AROUND.some(([ax, ay]) => !isWall(signAt(m, x + ax, y + ay)))) { c.fillStyle = 'rgba(12,13,17,0.62)'; c.fillRect(px, py, k + 0.5, k + 0.5); }
  }
  if (v.grid && k >= 8) {
    c.strokeStyle = 'rgba(255,255,255,0.09)'; c.lineWidth = 1; c.beginPath();
    for (let x = x0; x <= x1; x++) { const q = Math.round(v.x + x * k) + 0.5; c.moveTo(q, v.y + y0 * k); c.lineTo(q, v.y + y1 * k); }
    for (let y = y0; y <= y1; y++) { const q = Math.round(v.y + y * k) + 0.5; c.moveTo(v.x + x0 * k, q); c.lineTo(v.x + x1 * k, q); }
    c.stroke();
  }
  // The outline of the rooms.
  if (v.rooms) {
    c.strokeStyle = 'rgba(255,236,200,0.75)'; c.lineWidth = Math.max(1, k * 0.06); c.beginPath();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!isWall(signAt(m, x, y))) for (const [ax, ay] of SIDES) if (isWall(signAt(m, x + ax, y + ay))) {
      const px = v.x + (x + (ax > 0 ? 1 : 0)) * k, py = v.y + (y + (ay > 0 ? 1 : 0)) * k; c.moveTo(px, py); c.lineTo(px + (ax ? 0 : k), py + (ax ? k : 0));
    }
    c.stroke();
  }
  // Steps between floors.
  if (k >= 6) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const a = floorAt(m, x, y); if (!a) continue;
    for (const [ax, ay] of [[1, 0], [0, 1]]) {
      const b = floorAt(m, x + ax, y + ay), d = b ? Math.abs(b.f - a.f) : 0; if (d < 0.01) continue;
      const steep = d > STEP + 0.02; c.strokeStyle = steep ? '#ffb347' : 'rgba(255,255,255,0.55)'; c.lineWidth = steep ? Math.max(2, k * 0.1) : 1;
      c.beginPath(); c.moveTo(v.x + (x + ax) * k, v.y + (y + ay) * k); c.lineTo(v.x + (x + 1) * k, v.y + (y + 1) * k); c.stroke();
    }
  }
  if (v.numbers && k >= 26) {
    c.font = `600 ${Math.round(Math.min(13, k * 0.27))}px system-ui, sans-serif`; c.textAlign = 'left'; c.textBaseline = 'bottom';
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const f = floorAt(m, x, y); if (!f || !f.f || thingAt(m, x, y)) continue; const t = `${f.f > 0 ? '+' : '\u2212'}${Math.abs(f.f)}`, px = v.x + x * k + 3, py = v.y + (y + 1) * k - 1; c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillText(t, px + 1, py + 1); c.fillStyle = '#fff'; c.fillText(t, px, py); }
  }
  for (const t of m.things) if (t.x >= x0 && t.x < x1 && t.y >= y0 && t.y < y1) drawThing(c, t.k, v.x + t.x * k, v.y + t.y * k, k, m.face);
}
/** The whole map in a small picture. */
export function drawSmall(cv: HTMLCanvasElement, m: BoomMap) {
  const c = cv.getContext('2d')!, k = Math.min(cv.width / width(m), cv.height / height(m));
  c.fillStyle = '#15161a'; c.fillRect(0, 0, cv.width, cv.height);
  drawMap(c, m, { k, x: (cv.width - k * width(m)) / 2, y: (cv.height - k * height(m)) / 2, w: cv.width, h: cv.height, rooms: true });
}
