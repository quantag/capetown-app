// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Drawing helpers the canvas games share, so that their fields look like one set: the same ground behind the game,
 * the same lit blocks and balls. All colours start from the skin's variables and the game's own colour (--game), so
 * every game follows every skin and Night Mode.
 */
export interface Pal {
  bg: string; card: string; text: string; accent: string; border: string; muted: string;
  /** The game's own colour (CSS --game). */
  game: string;
  /** Night Mode (a dark ground). */
  dark: boolean;
}

let probe: CanvasRenderingContext2D | null = null;
/** Any CSS colour as [r, g, b]. */
export function rgb(colour: string): [number, number, number] {
  if (/^#[0-9a-f]{6}$/i.test(colour)) return [parseInt(colour.slice(1, 3), 16), parseInt(colour.slice(3, 5), 16), parseInt(colour.slice(5, 7), 16)];
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!probe) return [128, 128, 128];
  probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = colour; probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
const two = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const memo = new Map<string, string>();
/** `a` with a share `t` (0..1) of `b` mixed in, as #rrggbb. */
export function mix(a: string, b: string, t: number): string {
  const key = `${a}|${b}|${t}`;
  let v = memo.get(key);
  if (!v) {
    const x = rgb(a), y = rgb(b);
    v = `#${two(x[0] + (y[0] - x[0]) * t)}${two(x[1] + (y[1] - x[1]) * t)}${two(x[2] + (y[2] - x[2]) * t)}`;
    if (memo.size > 600) memo.clear();
    memo.set(key, v);
  }
  return v;
}
export const lighter = (colour: string, t: number) => mix(colour, '#ffffff', t);
export const darker = (colour: string, t: number) => mix(colour, '#000000', t);
/** A colour with an alpha, for soft light and shade. */
export function alpha(colour: string, a: number): string { const [r, g, b] = rgb(colour); return `rgba(${r},${g},${b},${a})`; }

/** The skin's colours and the game's colour, read from the element's CSS variables. */
export function readPal(el: Element): Pal {
  const s = getComputedStyle(el), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  const bg = v('--bg', '#000');
  const [r, g, b] = rgb(bg);
  return { bg, card: v('--card', '#222'), text: v('--text', '#fff'), accent: v('--accent', '#2f9e8f'), border: v('--border', '#333'), muted: v('--muted', '#888'), game: v('--game', v('--accent', '#2f9e8f')), dark: r * 0.3 + g * 0.59 + b * 0.11 < 128 };
}

/**
 * The ground of a field, `w` by `h` in the game's own units: the skin's background, a breath of the game's colour
 * from above, and (with `cell`) faint dots at the cell corners, so that distances can be read.
 */
export function ground(c: CanvasRenderingContext2D, w: number, h: number, p: Pal, cell = 0) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(p.bg, p.game, p.dark ? 0.2 : 0.1));
  g.addColorStop(0.55, mix(p.bg, p.game, p.dark ? 0.07 : 0.04));
  g.addColorStop(1, p.bg);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (cell > 0) {
    c.fillStyle = alpha(p.text, p.dark ? 0.1 : 0.14);
    const r = cell * 0.045;
    for (let y = cell; y < h - cell / 2; y += cell) for (let x = cell; x < w - cell / 2; x += cell) c.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

/** A lit block: lighter above, darker below, a thin shine along the top. */
export function slab(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, colour: string) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, lighter(colour, 0.22)); g.addColorStop(0.5, colour); g.addColorStop(1, darker(colour, 0.24));
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = g; c.fill();
  const e = Math.min(w, h) * 0.12;
  c.beginPath(); c.roundRect(x + e, y + e * 0.7, w - e * 2, Math.max(e * 0.9, h * 0.16), Math.min(r, e)); c.fillStyle = 'rgba(255,255,255,.3)'; c.fill();
}

/** A lit ball. */
export function ball(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, lighter(colour, 0.55)); g.addColorStop(0.55, colour); g.addColorStop(1, darker(colour, 0.3));
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = g; c.fill();
}

/** A soft round light under or around something. */
export function halo(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, a = 0.35) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(colour, a)); g.addColorStop(1, alpha(colour, 0));
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
