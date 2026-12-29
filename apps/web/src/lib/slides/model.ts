// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { colour, imageSrc, linkHref, sizePt } from '../paper/model';

/**
 * What a presentation of the Slides tool is: plain data, known without the window and without the editor, so that the
 * files (./pptxRead.ts, ./pptxWrite.ts), the keeping (./store.ts) and the tests work with it alone.
 *
 * A slide is 1280 units wide and `h` high (720 for a wide screen); one unit is one pixel at 96 to the inch, which is
 * 9525 of the units in a .pptx file. Sizes of letters are points, as in every such program.
 *
 * Colours are written out (#rrggbb) or name a colour of the theme (`bg`, `fg`, `soft`, `a1` ... `a6`), so that another
 * theme changes everything that was not coloured by hand.
 */
export const W = 1280, NAME_MAX = 80;
export type Token = 'bg' | 'fg' | 'soft' | 'a1' | 'a2' | 'a3' | 'a4' | 'a5' | 'a6';
export const TOKENS: Token[] = ['bg', 'fg', 'soft', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
export type Font = 'sans' | 'serif' | 'mono';
export const FONTS: Font[] = ['sans', 'serif', 'mono'];

export interface Mark { type: 'strong' | 'em' | 'underline' | 'strike' | 'link' | 'color' | 'size' | 'font'; attrs?: Record<string, unknown> }
export interface Inline { type: 'text' | 'hard_break'; text?: string; marks?: Mark[] }
export type Align = 'center' | 'right' | 'justify';
export type List = 'bullet' | 'number';
/** A paragraph, in the shape the text editor (./text.ts) reads and writes. */
export interface Para { type: 'paragraph'; attrs: { align: Align | null; list: List | null; lvl: number }; content?: Inline[] }

export const SHAPES = ['none', 'rect', 'round', 'ellipse', 'triangle', 'rtri', 'diamond', 'pent', 'hex', 'star', 'arrow', 'up', 'down', 'arrow2', 'chevron', 'para', 'trap', 'plus', 'bubble', 'heart', 'path'] as const;
export type Shape = (typeof SHAPES)[number];
export type Role = 'title' | 'sub' | 'body' | 'pic';

interface Placed { id: string; x: number; y: number; w: number; h: number; /** Degrees, clockwise. */ rot?: number; /** Mirrored left to right, top to bottom. */ fh?: true; fv?: true }
/** Text, a shape, or a shape with text in it. */
export interface Box extends Placed {
  k: 'box'; shape: Shape;
  /** The outline of shape 'path': M, L, C, Q and Z on a field of 1000 by 1000. */
  path?: string;
  /** How round the corners of shape 'round' are, as a part of the shorter side. */
  r?: number;
  fill?: string; /** How much of the fill covers, 0 to 1. */ op?: number; line?: string; lw?: number;
  text: Para[]; v?: 'middle' | 'bottom';
  /** The size, colour and letters of all text that has none of its own. */
  pt: number; color?: string; font?: Font; bold?: true;
  /** What it is on its slide: a title takes the theme's letters for titles; an empty one with a role is a place to fill. */
  role?: Role;
  /** Text too long for its place is shown smaller by this. */
  fit?: number;
  /** One line that does not break. */
  nowrap?: true;
}
export interface Pic extends Placed { k: 'pic'; /** A name in `pics` of the deck. */ pic: string; alt: string }
/** From the upper left corner to the lower right one; mirrored for the other ways. */
export interface Line extends Placed { k: 'line'; line: string; lw: number; from?: true; to?: true; dash?: true }
export type Item = Box | Pic | Line;

export const LAYOUTS = ['title', 'text', 'two', 'picture', 'section', 'big', 'head', 'blank'] as const;
export type Layout = (typeof LAYOUTS)[number];
export interface Slide {
  id: string; lay: Layout; items: Item[]; notes?: string; bg?: string;
  /** What lies behind everything, from the file it was opened from: a place in `backs`. */
  back?: number;
  /** Left out when it is presented. */
  hidden?: true;
}
export interface Palette { bg: string; fg: string; soft: string; a1: string; a2: string; a3: string; a4: string; a5: string; a6: string; head: Font; body: Font }
export const THEME_IDS = ['white', 'dark', 'blue', 'green', 'warm', 'red', 'violet', 'paper'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export interface Deck {
  id: string; name: string; at: number; h: number; theme: ThemeId;
  /** The colours and letters of the file it was opened from, in place of the theme's. */
  own?: Palette;
  backs?: Item[][];
  /** Every picture once, however often it is shown. */
  pics: Record<string, string>;
  slides: Slide[];
}
export interface DeckInfo { id: string; name: string; at: number }

/** The largest presentation, as the signs of its JSON: nearly all of it is pictures. */
export const DECK_MAX = 12_000_000, SLIDES_MAX = 300, ITEMS_MAX = 400, NOTES_MAX = 8000;
const TEXT_MAX = 20_000, PARAS_MAX = 400, PICS_MAX = 400, FAR = 20_000;

export const newId = (): string => crypto.randomUUID().slice(0, 13);
export const isToken = (v: unknown): v is Token => TOKENS.includes(v as Token);
/** A colour of the theme or one written out; undefined for anything else. */
export const tint = (v: unknown): string | undefined => (isToken(v) ? v : colour(v) ?? undefined);

// ---------- text ----------
export const para = (text = '', list: List | null = null, lvl = 0, marks?: Mark[]): Para => ({ type: 'paragraph', attrs: { align: null, list, lvl }, ...(text ? { content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] } : {}) });
export const paraText = (p: Para): string => (p.content ?? []).map((n) => (n.type === 'text' ? n.text ?? '' : '\n')).join('');
export const plain = (t: Para[]): string => t.map(paraText).join('\n');
export const isEmpty = (t: Para[]): boolean => !t.some((p) => p.content?.length);

function markFrom(m: any): Mark | null {
  switch (m?.type) {
    case 'strong': case 'em': case 'underline': case 'strike': return { type: m.type };
    case 'link': { const href = linkHref(m.attrs?.href); return href ? { type: 'link', attrs: { href } } : null; }
    case 'color': { const c = tint(m.attrs?.c); return c ? { type: 'color', attrs: { c } } : null; }
    case 'size': { const pt = sizePt(m.attrs?.pt); return pt ? { type: 'size', attrs: { pt } } : null; }
    case 'font': return FONTS.includes(m.attrs?.f) ? { type: 'font', attrs: { f: m.attrs.f } } : null;
    default: return null;
  }
}
/** Paragraphs from outside, rebuilt piece by piece. There is always at least one. */
export function textFrom(x: unknown): Para[] {
  const out: Para[] = [];
  let left = TEXT_MAX;
  for (const p of Array.isArray(x) ? x.slice(0, PARAS_MAX) : []) {
    if (!p || typeof p !== 'object') continue;
    const content: Inline[] = [];
    for (const n of Array.isArray(p.content) ? p.content : []) {
      if (n?.type === 'hard_break') { if (left-- > 0) content.push({ type: 'hard_break' }); continue; }
      if (n?.type !== 'text' || typeof n.text !== 'string') continue;
      const text = n.text.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u2028\u2029]/g, '').slice(0, Math.max(0, left));
      if (!text) continue;
      left -= text.length;
      const marks: Mark[] = [];
      for (const m of Array.isArray(n.marks) ? n.marks.slice(0, 12) : []) { const k = markFrom(m); if (k && !marks.some((o) => o.type === k.type)) marks.push(k); }
      const last = content[content.length - 1];
      if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text; else content.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
    }
    const a = p.attrs ?? {};
    out.push({ type: 'paragraph', attrs: { align: a.align === 'center' || a.align === 'right' || a.align === 'justify' ? a.align : null, list: a.list === 'bullet' || a.list === 'number' ? a.list : null, lvl: Number.isInteger(a.lvl) ? Math.max(0, Math.min(4, a.lvl)) : 0 }, ...(content.length ? { content } : {}) });
  }
  return out.length ? out : [para()];
}

// ---------- the whole, from outside ----------
const num = (v: unknown, from: number, to: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(from, Math.min(to, Math.round(v * 100) / 100)) : or);
const word = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const idFrom = (v: unknown): string => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : newId());
/** The outline of a free shape: letters and numbers of a path and nothing else. */
export const pathFrom = (v: unknown): string | null => (typeof v === 'string' && v.length <= 60_000 && /^M[MLCQZ\d. -]*$/.test(v) ? v : null);

function itemFrom(x: any, pics: Record<string, string>): Item | null {
  if (!x || typeof x !== 'object') return null;
  const at: Placed = { id: idFrom(x.id), x: num(x.x, -FAR, FAR, 0), y: num(x.y, -FAR, FAR, 0), w: num(x.w, 0, FAR, 100), h: num(x.h, 0, FAR, 100) };
  const rot = num(x.rot, -3600, 3600, 0) % 360; if (rot) at.rot = rot;
  if (x.fh === true) at.fh = true; if (x.fv === true) at.fv = true;
  if (x.k === 'pic') return typeof x.pic === 'string' && Object.hasOwn(pics, x.pic) ? { k: 'pic', ...at, pic: x.pic, alt: word(x.alt, 300) } : null;
  if (x.k === 'line') return { k: 'line', ...at, line: tint(x.line) ?? 'fg', lw: num(x.lw, 0.5, 60, 3), ...(x.from === true ? { from: true as const } : {}), ...(x.to === true ? { to: true as const } : {}), ...(x.dash === true ? { dash: true as const } : {}) };
  if (x.k !== 'box') return null;
  let shape: Shape = SHAPES.includes(x.shape) ? x.shape : 'rect';
  const path = shape === 'path' ? pathFrom(x.path) : null;
  if (shape === 'path' && !path) shape = 'rect';
  const fill = tint(x.fill), line = tint(x.line), color = tint(x.color), op = num(x.op, 0, 1, 1), fit = num(x.fit, 0.2, 1, 1);
  return {
    k: 'box', ...at, shape, ...(path ? { path } : {}), ...(typeof x.r === 'number' ? { r: num(x.r, 0, 0.5, 0.1667) } : {}),
    ...(fill ? { fill } : {}), ...(op < 1 ? { op } : {}), ...(line ? { line, lw: num(x.lw, 0.25, 60, 2) } : {}),
    text: textFrom(x.text), ...(x.v === 'middle' || x.v === 'bottom' ? { v: x.v } : {}), pt: sizePt(x.pt) ?? 18, ...(color ? { color } : {}),
    ...(FONTS.includes(x.font) ? { font: x.font } : {}), ...(x.bold === true ? { bold: true as const } : {}), ...(['title', 'sub', 'body', 'pic'].includes(x.role) ? { role: x.role } : {}), ...(fit < 1 ? { fit } : {}), ...(x.nowrap === true ? { nowrap: true as const } : {}),
  };
}
const itemsFrom = (x: unknown, pics: Record<string, string>): Item[] => {
  const seen = new Set<string>();
  return (Array.isArray(x) ? x.slice(0, ITEMS_MAX) : []).flatMap((i) => { const m = itemFrom(i, pics); if (!m) return []; if (seen.has(m.id)) m.id = newId(); seen.add(m.id); return [m]; });
};
export function paletteFrom(x: any): Palette | null {
  if (!x || typeof x !== 'object') return null;
  const c: Record<string, string> = {};
  for (const t of TOKENS) { const v = colour(x[t]); if (!v) return null; c[t] = v; }
  return { ...(c as unknown as Palette), head: FONTS.includes(x.head) ? x.head : 'sans', body: FONTS.includes(x.body) ? x.body : 'sans' };
}

/**
 * A presentation that came from outside (a file, a link, another device), rebuilt piece by piece: only what a
 * presentation can have is taken. Null: it is none.
 */
export function deckFrom(x: any): Deck | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || x.id.length > 64 || !Array.isArray(x.slides)) return null;
  const pics: Record<string, string> = {};
  for (const [k, v] of Object.entries(x.pics && typeof x.pics === 'object' ? x.pics : {}).slice(0, PICS_MAX)) { const src = imageSrc(v); if (src && /^[\w-]{1,40}$/.test(k) && k !== '__proto__') pics[k] = src; }
  const backs = (Array.isArray(x.backs) ? x.backs.slice(0, SLIDES_MAX) : []).map((b: unknown) => itemsFrom(b, pics)), seen = new Set<string>();
  const slides = x.slides.slice(0, SLIDES_MAX).filter((s: any) => s && typeof s === 'object').map((s: any): Slide => {
    let id = idFrom(s.id); if (seen.has(id)) id = newId(); seen.add(id);
    const bg = tint(s.bg), notes = word(s.notes, NOTES_MAX).replace(/[\u0000-\u0009\u000b-\u001f]/g, '');
    return { id, lay: LAYOUTS.includes(s.lay) ? s.lay : 'blank', items: itemsFrom(s.items, pics), ...(notes ? { notes } : {}), ...(bg ? { bg } : {}), ...(Number.isInteger(s.back) && backs[s.back]?.length ? { back: s.back } : {}), ...(s.hidden === true ? { hidden: true as const } : {}) };
  });
  if (!slides.length) slides.push({ id: newId(), lay: 'blank', items: [] });
  const own = paletteFrom(x.own);
  return prune({
    id: x.id, name: word(x.name, 400).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'Presentation', at: Number.isInteger(x.at) && x.at >= 0 && x.at < 1e15 ? x.at : Date.now(),
    h: Math.round(num(x.h, 300, 2600, 720)), theme: THEME_IDS.includes(x.theme) ? x.theme : 'white', ...(own ? { own } : {}), ...(backs.some((b: Item[]) => b.length) ? { backs } : {}), pics, slides,
  });
}
/** Without the pictures nothing shows any more. */
export function prune(d: Deck): Deck {
  const used = new Set<string>(), look = (l: Item[]) => l.forEach((i) => { if (i.k === 'pic') used.add(i.pic); });
  d.slides.forEach((s) => look(s.items)); d.backs?.forEach(look);
  const names = Object.keys(d.pics);
  return names.every((k) => used.has(k)) ? d : { ...d, pics: Object.fromEntries(names.filter((k) => used.has(k)).map((k) => [k, d.pics[k]])) };
}

// ---------- layouts ----------
export const LAYOUT_NAMES: Record<Layout, string> = { title: 'Title', text: 'Title and text', two: 'Two columns', picture: 'Text and picture', section: 'New part', big: 'Big words', head: 'Only a title', blank: 'Empty' };
const box = (role: Role | undefined, x: number, y: number, w: number, h: number, pt: number, more: Partial<Box> = {}): Box => ({ k: 'box', id: newId(), shape: 'none', x, y, w, h, pt, text: [para('', role === 'body' ? 'bullet' : null)], ...(role ? { role } : {}), ...more });
/** The places a layout offers, on a slide `h` high. */
export function places(lay: Layout, h: number): Box[] {
  const k = h / 720, head = (more: Partial<Box> = {}) => box('title', 80, 44 * k, 1120, 100 * k, 36, { v: 'middle', bold: true, ...more }), top = 172 * k, tall = 476 * k;
  switch (lay) {
    case 'title': return [box('title', 100, 190 * k, 1000, 190 * k, 54, { v: 'bottom', bold: true }), box('sub', 100, 396 * k, 1000, 110 * k, 24, { color: 'soft' })];
    case 'text': return [head(), box('body', 80, top, 1120, tall, 24)];
    case 'two': return [head(), box('body', 80, top, 540, tall, 22), box('body', 660, top, 540, tall, 22)];
    case 'picture': return [head(), box('body', 80, top, 500, tall, 22), box('pic', 620, top, 580, tall, 18, { v: 'middle' })];
    case 'section': return [box('title', 100, 230 * k, 1080, 170 * k, 48, { v: 'bottom', bold: true, color: 'bg' }), box('sub', 100, 414 * k, 1080, 90 * k, 22, { color: 'bg' })];
    case 'big': return [box('title', 120, 130 * k, 1040, 460 * k, 48, { v: 'middle', bold: true, text: [{ ...para(), attrs: { align: 'center', list: null, lvl: 0 } }] })];
    case 'head': return [head()];
    default: return [];
  }
}
export const newSlide = (lay: Layout, h: number): Slide => ({ id: newId(), lay, items: places(lay, h), ...(lay === 'section' ? { bg: 'a1' } : {}) });
/** The slide in another layout: what is written moves to its new places, what else lies on the slide stays where it is. */
export function relay(s: Slide, lay: Layout, h: number): Slide {
  const rest = [...s.items], fresh = places(lay, h), take = (role: Role): Box | undefined => { const i = rest.findIndex((o) => o.k === 'box' && o.role === role && !isEmpty(o.text)); return i < 0 ? undefined : (rest.splice(i, 1)[0] as Box); };
  // The first picture goes to the place for one.
  const placed = fresh.map((p): Item => {
    if (p.role === 'pic') { const i = rest.findIndex((o) => o.k === 'pic'); if (i < 0) return p; const c = rest.splice(i, 1)[0] as Pic, z = Math.min(p.w / c.w, p.h / c.h); return { ...c, w: c.w * z, h: c.h * z, x: p.x + (p.w - c.w * z) / 2, y: p.y + (p.h - c.h * z) / 2 }; }
    const old = take(p.role!) ?? (p.role === 'sub' ? take('body') : p.role === 'body' ? take('sub') : undefined);
    if (!old) return p;
    // A subtitle has no dots before its lines, a list has them.
    const text = old.role === p.role ? old.text : old.text.map((t) => ({ ...t, attrs: { ...t.attrs, list: p.role === 'body' ? 'bullet' as const : null } }));
    return { ...p, id: old.id, text };
  });
  const { bg, ...bare } = s;
  return { ...bare, lay, items: [...placed, ...rest.filter((o) => !(o.k === 'box' && o.role && isEmpty(o.text) && !o.fill && !o.line))], ...(lay === 'section' ? { bg: 'a1' } : s.lay === 'section' || !bg ? {} : { bg }) };
}
export const blank = (name: string, theme: ThemeId = 'white'): Deck => ({ id: crypto.randomUUID(), name: name.slice(0, NAME_MAX), at: Date.now(), h: 720, theme, pics: {}, slides: [newSlide('title', 720)] });
/** What the one who made it keeps to themselves: notes, and slides left out when it is presented. */
export const hasOwn = (d: Deck): boolean => d.slides.some((s) => s.notes || s.hidden);
/** The presentation as others may have it: without those. When every slide is left out, all stay, with no notes. */
export function forOthers(d: Deck): Deck {
  const shown = d.slides.filter((s) => !s.hidden);
  return prune({ ...d, slides: (shown.length ? shown : d.slides).map(({ notes: _, ...s }) => s) });
}
/** What a slide is called where it is named: its title, or the first words on it. */
export function slideName(s: Slide): string {
  const boxes = s.items.filter((i): i is Box => i.k === 'box' && !isEmpty(i.text)), t = boxes.find((b) => b.role === 'title') ?? boxes[0];
  return t ? plain(t.text).replace(/\s+/g, ' ').trim().slice(0, 80) : '';
}
/** The part of the box around some items that no turning is counted in. */
export function around(items: Item[]): { x: number; y: number; w: number; h: number } {
  const x = Math.min(...items.map((i) => i.x)), y = Math.min(...items.map((i) => i.y));
  return { x, y, w: Math.max(...items.map((i) => i.x + i.w)) - x, h: Math.max(...items.map((i) => i.y + i.h)) - y };
}
