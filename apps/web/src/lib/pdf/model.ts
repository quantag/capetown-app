// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * PDFs, a tool in Apps: what a PDF that is being worked on is. The file itself is never changed while it is open:
 * the work is a list of its pages (which, in what order, turned how) and a list of marks laid over them (a signature,
 * typed words, a drawing, a picture). Only saving writes them into a new file (./write.ts).
 *
 * Plain data and arithmetic only: this file runs in Node for the tests too.
 *
 * Where a mark sits: in the page's own frame, which is the page as the file shows it (the file's own turn applied),
 * in PDF points (1/72 inch), origin top left, y downwards. A page that the person turns here keeps this frame, so a
 * mark turns with its page like ink on paper. `rot` is the mark's own turn inside that frame, clockwise.
 */
export type Turn = 0 | 90 | 180 | 270;
export const turned = (t: number): Turn => ((((Math.round(t / 90) * 90) % 360) + 360) % 360) as Turn;

/** One page of the work: page `n` (from 0) of the file `src`. `w` and `h` are its size in points as the file shows it. */
export interface Page { id: string; src: number; n: number; turn: Turn; w: number; h: number }

/** Lines drawn by hand, in a box of `w` by `h` units; a line is x0, y0, x1, y1 and so on. */
export interface Ink { w: number; h: number; lines: number[][]; /** How thick the pen is, in the same units. */ pen: number }

interface Placed { id: string; page: string; /** The middle. */ x: number; y: number; rot: Turn }
export type Mark = Placed & (
  | { kind: 'ink'; w: number; h: number; ink: Ink; colour: string }
  | { kind: 'text'; text: string; /** Height of the letters in points. */ size: number; colour: string }
  | { kind: 'image'; w: number; h: number; /** A data: address of a PNG or JPEG picture. */ src: string }
);

export interface Work { id: string; name: string; at: number; pages: Page[]; marks: Mark[]; /** How many files it is made of. */ srcs: number }
export interface WorkInfo { id: string; name: string; at: number; pages: number; bytes: number }

/** A signature kept for the next time. */
export interface Sign { id: string; ink: Ink; colour: string; v?: number }

export const NAME_MAX = 120, FILE_MAX = 60_000_000, PAGES_MAX = 2000, MARKS_MAX = 2000, SRCS_MAX = 20, WORKS_MAX = 40;
export const TEXT_MAX = 2000, IMAGE_MAX = 1_500_000, SIGNS_MAX = 5, LINES_MAX = 600, POINTS_MAX = 60_000;
export const COLOURS: [string, string][] = [['#111111', 'Black'], ['#1a3fa8', 'Blue'], ['#c0261c', 'Red'], ['#16793a', 'Green']];
const isColour = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const num = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const isTurn = (x: unknown): x is Turn => x === 0 || x === 90 || x === 180 || x === 270;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);

/** A name as a file may have it everywhere, always ending in .pdf. */
export function cleanName(s: string): string {
  // eslint-disable-next-line no-control-regex
  const t = s.replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.pdf$/i, '').slice(0, NAME_MAX - 4).replace(/[. ]+$/, '');
  return `${t || 'Document'}.pdf`;
}
/** The first bytes of every PDF, which may come after a little rubbish. */
export function isPdf(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 1024);
  for (let i = 0; i + 4 < head.length; i++) if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) return true;
  return false;
}

// ---------- ink ----------
/** Lines from outside (another device, the store), checked number by number. Null: not ink. */
export function inkFrom(x: any): Ink | null {
  if (!x || typeof x !== 'object' || !num(x.w, 1, 100_000) || !num(x.h, 1, 100_000) || !num(x.pen, 0.05, 1000) || !Array.isArray(x.lines) || !x.lines.length || x.lines.length > LINES_MAX) return null;
  let points = 0;
  const lines: number[][] = [];
  for (const l of x.lines) {
    if (!Array.isArray(l) || l.length < 2 || l.length % 2 || (points += l.length) > POINTS_MAX * 2) return null;
    for (const v of l) if (!num(v, -100_000, 200_000)) return null;
    lines.push(l.map((v: number) => Math.round(v * 100) / 100));
  }
  return { w: x.w, h: x.h, pen: x.pen, lines };
}
/**
 * Lines as they were drawn somewhere, cut to the box they fill, with room for the pen. Null: nothing was drawn.
 * Points that lie on top of each other are thinned out: a finger that rests gives hundreds of them.
 */
export function inkOf(drawn: number[][], pen: number): { ink: Ink; x: number; y: number } | null {
  const lines = drawn.filter((l) => l.length >= 2).map((l) => {
    const out = [l[0], l[1]];
    for (let i = 2; i + 1 < l.length; i += 2) { const dx = l[i] - out[out.length - 2], dy = l[i + 1] - out[out.length - 1]; if (dx * dx + dy * dy >= pen * pen * 0.09 || i + 2 >= l.length) out.push(l[i], l[i + 1]); }
    return out;
  }).slice(0, LINES_MAX);
  if (!lines.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); }
  x0 -= pen; y0 -= pen; x1 += pen; y1 += pen;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { ink: { w: r(x1 - x0), h: r(y1 - y0), pen, lines: lines.map((l) => l.map((v, i) => r(v - (i % 2 ? y0 : x0)))) }, x: x0, y: y0 };
}
/**
 * One line as steps of a path: a start, then curves through the middles between the points, which rounds the corners
 * a finger makes. A single point is a dot. `put` gets 'M' x y, 'L' x y or 'Q' cx cy x y.
 */
export function trace(l: number[], put: (op: 'M' | 'L' | 'Q', ...v: number[]) => void): void {
  const n = l.length / 2;
  put('M', l[0], l[1]);
  if (n === 1) { put('L', l[0] + 0.01, l[1]); return; }
  if (n === 2) { put('L', l[2], l[3]); return; }
  put('L', (l[0] + l[2]) / 2, (l[1] + l[3]) / 2);
  for (let i = 1; i < n - 1; i++) put('Q', l[i * 2], l[i * 2 + 1], (l[i * 2] + l[i * 2 + 2]) / 2, (l[i * 2 + 1] + l[i * 2 + 3]) / 2);
  put('L', l[n * 2 - 2], l[n * 2 - 1]);
}
/** The lines as the `d` of an SVG path. */
export function inkPath(ink: Ink): string {
  const out: string[] = [];
  for (const l of ink.lines) trace(l, (op, ...v) => out.push(op + v.map((x) => Math.round(x * 100) / 100).join(' ')));
  return out.join('');
}
/** A tick and a cross, for the boxes of a form. */
export const TICK: Ink = { w: 100, h: 100, pen: 11, lines: [[14, 56, 40, 82, 87, 18]] };
export const CROSS: Ink = { w: 100, h: 100, pen: 11, lines: [[18, 18, 82, 82], [82, 18, 18, 82]] };

// ---------- text ----------
export const LINE = 1.25;
/** The box a text fills, in points. `wide` measures one line at the size 1 (a canvas in the browser; the tests give their own). */
export function textBox(text: string, size: number, wide: (line: string) => number): { w: number; h: number } {
  const lines = text.split('\n');
  return { w: Math.max(size * 0.5, ...lines.map((l) => wide(l) * size)), h: lines.length * size * LINE };
}

// ---------- where things are ----------
/** The size of a page as it is shown, after the person's own turn. */
export const shown = (p: Pick<Page, 'w' | 'h' | 'turn'>): { w: number; h: number } => (p.turn % 180 ? { w: p.h, h: p.w } : { w: p.w, h: p.h });
/**
 * A point of the shown page (from its middle, x right, y down, in points) in the page's own frame. Turning the page
 * clockwise by `turn` on the screen is undone here.
 */
export function intoPage(p: Pick<Page, 'w' | 'h' | 'turn'>, dx: number, dy: number): { x: number; y: number } {
  const [x, y] = p.turn === 90 ? [dy, -dx] : p.turn === 180 ? [-dx, -dy] : p.turn === 270 ? [-dy, dx] : [dx, dy];
  return { x: x + p.w / 2, y: y + p.h / 2 };
}
/** A movement on the screen as a movement in the page's own frame. */
export function moveInPage(turn: Turn, dx: number, dy: number): { x: number; y: number } {
  return turn === 90 ? { x: dy, y: -dx } : turn === 180 ? { x: -dx, y: -dy } : turn === 270 ? { x: -dy, y: dx } : { x: dx, y: dy };
}
/** The turn that makes a new mark stand upright on a page that is shown turned. */
export const upright = (turn: Turn): Turn => turned(360 - turn);
/** Keeps the middle of a mark on its page. */
export const onPage = (p: Pick<Page, 'w' | 'h'>, x: number, y: number): { x: number; y: number } => ({ x: Math.min(p.w, Math.max(0, x)), y: Math.min(p.h, Math.max(0, y)) });

/**
 * For the file: the six numbers of the matrix that takes a mark's own frame (origin in its middle, x right, y UP,
 * in points, before its turn) into the page's user space. `box` is the page's visible box in user space (x, y of its
 * lower left corner, width, height) and `own` the turn the file itself gives the page.
 */
export function markMatrix(box: { x: number; y: number; w: number; h: number }, own: Turn, m: { x: number; y: number; rot: Turn }): [number, number, number, number, number, number] {
  // The page's own frame (y down) into user space (y up): one of four.
  const A = own === 90 ? [0, 1, 1, 0] : own === 180 ? [-1, 0, 0, 1] : own === 270 ? [0, -1, -1, 0] : [1, 0, 0, -1];
  const t = own === 90 ? [box.x, box.y] : own === 180 ? [box.x + box.w, box.y] : own === 270 ? [box.x + box.w, box.y + box.h] : [box.x, box.y + box.h];
  // The mark's turn, clockwise where y goes down, after its frame is flipped to y down.
  const c = [1, 0, -1, 0][m.rot / 90], s = [0, 1, 0, -1][m.rot / 90];
  // M = A * [c -s; s c] * [1 0; 0 -1]
  const b11 = c, b12 = s, b21 = s, b22 = -c;
  const a = A[0] * b11 + A[1] * b21, cc = A[0] * b12 + A[1] * b22, b = A[2] * b11 + A[3] * b21, d = A[2] * b12 + A[3] * b22;
  return [a + 0, b + 0, cc + 0, d + 0, A[0] * m.x + A[1] * m.y + t[0], A[2] * m.x + A[3] * m.y + t[1]];
}

// ---------- from outside ----------
function markFrom(x: any, pages: Set<string>): Mark | null {
  if (!x || typeof x !== 'object' || !isId(x.id) || !pages.has(x.page) || !num(x.x, -20_000, 40_000) || !num(x.y, -20_000, 40_000) || !isTurn(x.rot)) return null;
  const at = { id: x.id as string, page: x.page as string, x: x.x as number, y: x.y as number, rot: x.rot as Turn };
  if (x.kind === 'ink') { const ink = inkFrom(x.ink); return ink && num(x.w, 0.5, 20_000) && num(x.h, 0.5, 20_000) && isColour(x.colour) ? { ...at, kind: 'ink', w: x.w, h: x.h, ink, colour: x.colour } : null; }
  if (x.kind === 'text') return typeof x.text === 'string' && x.text.length > 0 && x.text.length <= TEXT_MAX && num(x.size, 2, 400) && isColour(x.colour) ? { ...at, kind: 'text', text: x.text, size: x.size, colour: x.colour } : null;
  if (x.kind === 'image') return typeof x.src === 'string' && x.src.length <= IMAGE_MAX && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(x.src) && num(x.w, 0.5, 20_000) && num(x.h, 0.5, 20_000) ? { ...at, kind: 'image', w: x.w, h: x.h, src: x.src } : null;
  return null;
}
/** A work as it was kept, checked piece by piece; what does not fit is left out. Null: not a work. */
export function workFrom(x: any): Work | null {
  if (!x || typeof x !== 'object' || !isId(x.id) || typeof x.name !== 'string' || !num(x.at, 1, 1e14) || !Number.isInteger(x.srcs) || x.srcs < 1 || x.srcs > SRCS_MAX || !Array.isArray(x.pages) || !Array.isArray(x.marks)) return null;
  const pages: Page[] = [];
  for (const p of x.pages.slice(0, PAGES_MAX)) if (p && isId(p.id) && Number.isInteger(p.src) && p.src >= 0 && p.src < x.srcs && Number.isInteger(p.n) && p.n >= 0 && p.n < 100_000 && isTurn(p.turn) && num(p.w, 1, 20_000) && num(p.h, 1, 20_000)) pages.push({ id: p.id, src: p.src, n: p.n, turn: p.turn, w: p.w, h: p.h });
  const ids = new Set(pages.map((p) => p.id));
  const marks = x.marks.slice(0, MARKS_MAX).map((m: unknown) => markFrom(m, ids)).filter((m: Mark | null): m is Mark => !!m);
  return { id: x.id, name: cleanName(x.name), at: x.at, pages, marks, srcs: x.srcs };
}
export function signFrom(x: any): Sign | null {
  const ink = inkFrom(x?.ink);
  return ink && isId(x.id) && isColour(x.colour) ? { id: x.id, ink, colour: x.colour } : null;
}
