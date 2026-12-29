// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { W, around, isEmpty, newId, type Deck, type Item, type Line, type Slide } from './model';

/** Moving, sizing and ordering of what lies on a slide: numbers only, known without the window (ui/Slides.tsx). */
export type Grip = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const GRIPS: Grip[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const pull = (g: Grip): [number, number] => [g.includes('w') ? -1 : g.includes('e') ? 1 : 0, g.includes('n') ? -1 : g.includes('s') ? 1 : 0];
const SMALL = 10, turned = (x: number, y: number, deg: number): [number, number] => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

/** The item with one of its grips pulled by `dx`, `dy`. What lies across from the grip stays where it is, also when the item is turned. */
export function resized<T extends Item>(i: T, g: Grip, dx: number, dy: number, keep: boolean): T {
  const [gx, gy] = pull(g), rot = i.rot ?? 0, [lx, ly] = turned(dx, dy, -rot);
  let w = Math.max(SMALL, i.w + gx * lx), h = Math.max(SMALL, i.h + gy * ly);
  if (!gx) w = i.w; if (!gy) h = i.h;
  if (keep && gx && gy && i.w > 0 && i.h > 0) { const z = Math.max(w / i.w, h / i.h, SMALL / i.w, SMALL / i.h); w = i.w * z; h = i.h * z; }
  const [sx, sy] = turned((w - i.w) * gx / 2, (h - i.h) * gy / 2, rot);
  return { ...i, w, h, x: i.x + i.w / 2 + sx - w / 2, y: i.y + i.h / 2 + sy - h / 2 };
}
/** The two ends of a line, where they are seen. */
export function ends(l: Line): [number, number, number, number] {
  const cx = l.x + l.w / 2, cy = l.y + l.h / 2, fx = l.fh ? -1 : 1, fy = l.fv ? -1 : 1, a = turned(-fx * l.w / 2, -fy * l.h / 2, l.rot ?? 0), b = turned(fx * l.w / 2, fy * l.h / 2, l.rot ?? 0);
  return [cx + a[0], cy + a[1], cx + b[0], cy + b[1]];
}
export function between(l: Line, x1: number, y1: number, x2: number, y2: number): Line {
  const { rot, fh, fv, ...r } = l;
  return { ...r, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), ...(x2 < x1 ? { fh: true as const } : {}), ...(y2 < y1 ? { fv: true as const } : {}) };
}

export interface Guides { v: number[]; h: number[] }
/** The lines things catch on: the slide's edges, middle and margins, and the edges and middles of the other things. */
export function lines(others: Item[], h: number): Guides {
  const g: Guides = { v: [0, 80, W / 2, W - 80, W], h: [0, h / 2, h] };
  for (const o of others) { if (o.rot) { g.v.push(o.x + o.w / 2); g.h.push(o.y + o.h / 2); continue; } g.v.push(o.x, o.x + o.w / 2, o.x + o.w); g.h.push(o.y, o.y + o.h / 2, o.y + o.h); }
  return g;
}
/** How far to go so that one of `at` lies on one of `on`, when that is not farther than `near`. */
export function snap(at: number[], on: number[], near: number): { by: number; line: number | null } {
  let by = 0, line: number | null = null, best = near;
  for (const a of at) for (const o of on) { const d = Math.abs(o - a); if (d < best) { best = d; by = o - a; line = o; } }
  return { by, line };
}

export type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** One thing lines up with the slide, several with each other. */
export function lined(items: Item[], ids: string[], e: Edge, h: number): Item[] {
  const mine = items.filter((i) => ids.includes(i.id)); if (!mine.length) return items;
  const a = mine.length > 1 ? around(mine) : { x: 0, y: 0, w: W, h };
  return items.map((i) => (!ids.includes(i.id) ? i : { ...i, ...(e === 'left' ? { x: a.x } : e === 'center' ? { x: a.x + (a.w - i.w) / 2 } : e === 'right' ? { x: a.x + a.w - i.w } : e === 'top' ? { y: a.y } : e === 'middle' ? { y: a.y + (a.h - i.h) / 2 } : { y: a.y + a.h - i.h }) }));
}
/** Three things or more, with the same room between them. */
export function spread(items: Item[], ids: string[], way: 'x' | 'y'): Item[] {
  const size = way === 'x' ? 'w' : 'h', mine = items.filter((i) => ids.includes(i.id)).sort((a, b) => a[way] + a[size] / 2 - b[way] - b[size] / 2); if (mine.length < 3) return items;
  const from = mine[0][way], last = mine[mine.length - 1], gap = (last[way] + last[size] - from - mine.reduce((n, i) => n + i[size], 0)) / (mine.length - 1), at = new Map<string, number>();
  let p = from; for (const i of mine) { at.set(i.id, p); p += i[size] + gap; }
  return items.map((i) => (at.has(i.id) ? { ...i, [way]: at.get(i.id)! } : i));
}
/** What lies later in the list covers what lies before it. */
export function stacked(items: Item[], ids: string[], to: 'front' | 'back' | 'up' | 'down'): Item[] {
  const mine = (i: Item) => ids.includes(i.id);
  if (to === 'front') return [...items.filter((i) => !mine(i)), ...items.filter(mine)];
  if (to === 'back') return [...items.filter(mine), ...items.filter((i) => !mine(i))];
  const out = to === 'up' ? [...items].reverse() : [...items];
  for (let n = 1; n < out.length; n++) if (mine(out[n]) && !mine(out[n - 1])) [out[n - 1], out[n]] = [out[n], out[n - 1]];
  return to === 'up' ? out.reverse() : out;
}
export const again = (items: Item[], by: number): Item[] => items.map((i) => ({ ...i, id: newId(), x: i.x + by, y: i.y + by }));
export const copyOf = (s: Slide): Slide => ({ ...s, id: newId(), items: s.items.map((i) => ({ ...i, id: newId() })) });

/** The presentation on slides of another height: places for text grow with them, other things keep their shape. */
export function reshaped(d: Deck, h: number): Deck {
  const k = h / d.h; if (k === 1) return d;
  const move = (i: Item): Item => (i.k === 'box' && i.role && i.role !== 'pic' || i.w >= W * 0.98 ? { ...i, y: i.y * k, h: i.h * k } : { ...i, y: (i.y + i.h / 2) * k - i.h / 2 });
  return { ...d, h, slides: d.slides.map((s) => ({ ...s, items: s.items.map(move) })), ...(d.backs ? { backs: d.backs.map((b) => b.map((i) => ({ ...i, y: i.y * k, h: i.h * k }))) } : {}) };
}
/** Nothing is on it and nothing would be missed: a place for text that holds none. */
export const hollow = (i: Item): boolean => i.k === 'box' && !i.fill && !i.line && isEmpty(i.text);
