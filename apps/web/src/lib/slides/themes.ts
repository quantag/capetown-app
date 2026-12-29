// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { para, type Box, type Deck, type Font, type Palette, type Shape, type Slide, type ThemeId } from './model';

/** The looks of a presentation: its colours, its letters, and a few plain shapes behind the text. */
export interface Theme extends Palette { id: ThemeId; name: string; /** Behind a title slide, and behind the others. */ first: Box[]; rest: Box[] }

const bit = (shape: Shape, x: number, y: number, w: number, h: number, fill: string, op?: number): Box => ({ k: 'box', id: `${shape}${x}.${y}.${w}`.replace(/[^\w-]/g, '-'), shape, x, y, w, h, fill, ...(op ? { op } : {}), text: [para()], pt: 18 });
const look = (id: ThemeId, name: string, c: string, head: Font, body: Font, first: Box[], rest: Box[]): Theme => { const [bg, fg, soft, a1, a2, a3, a4, a5, a6] = c.split(' ').map((x) => `#${x}`); return { id, name, bg, fg, soft, a1, a2, a3, a4, a5, a6, head, body, first, rest }; };

export const THEMES: Record<ThemeId, Theme> = {
  white: look('white', 'White', 'ffffff 1d2430 5f6878 2f62b8 d9622b 2b8a57 e0a526 7a4fc0 0f8a9d', 'sans', 'sans', [bit('rect', 0, 0, 30, 720, 'a1'), bit('rect', 110, 384, 120, 6, 'a2')], [bit('rect', 0, 52, 14, 84, 'a1')]),
  dark: look('dark', 'Dark', '131a24 f3f6fa 9fadbf 58a6ff ff9152 4fd08a ffcf5c b392f0 4fd1d9', 'sans', 'sans', [bit('ellipse', 900, 330, 620, 620, 'a1', 0.16), bit('ellipse', 1060, 200, 300, 300, 'a5', 0.2)], [bit('ellipse', 1120, 570, 300, 300, 'a1', 0.12)]),
  blue: look('blue', 'Blue', '103463 ffffff b8cdec ffd24a 6fc3ff 7be0b0 ff9d6e d0b3ff 6fe3e1', 'sans', 'sans', [bit('rtri', 0, 420, 420, 300, 'a2', 0.18), bit('rect', 110, 384, 120, 6, 'a1')], [bit('rect', 0, 704, 1280, 16, 'a1')]),
  green: look('green', 'Green', 'f3f8f1 1b3325 55705f 2f8f5b c9872a 3f7fae a8442f 6f5fb0 1f8a86', 'sans', 'sans', [bit('rect', 1130, 0, 150, 720, 'a1'), bit('ellipse', 1055, 520, 150, 150, 'a2')], [bit('rect', 1256, 0, 24, 720, 'a1')]),
  warm: look('warm', 'Warm', 'fff6ec 40241a 846455 d9562b e2a029 5d8a3c 3a7ca5 9b4a8c c23b4e', 'sans', 'sans', [bit('ellipse', 960, -190, 520, 520, 'a2', 0.55), bit('ellipse', 1090, 190, 260, 260, 'a1', 0.85)], [bit('ellipse', 1160, -90, 210, 210, 'a2', 0.55)]),
  red: look('red', 'Red', 'ffffff 22191a 6f6163 c4202f 2b3a4a e08a1e 2f7f79 7a5aa8 3f6fb5', 'sans', 'sans', [bit('rect', 0, 600, 1280, 120, 'a1'), bit('rect', 0, 584, 1280, 6, 'a2')], [bit('rect', 0, 0, 1280, 14, 'a1')]),
  violet: look('violet', 'Violet', '221540 fbf8ff c0b2dd ff7ab8 8f7bff 5fd6d0 ffd166 7ee081 ff9f68', 'sans', 'sans', [bit('triangle', 820, 250, 620, 470, 'a2', 0.3), bit('triangle', 1010, 420, 420, 300, 'a1', 0.45)], [bit('triangle', 1110, 620, 170, 100, 'a1', 0.45)]),
  paper: look('paper', 'Paper', 'fbf7ee 2c261f 756853 98382a 2f5d74 5f7434 b3812a 6b4a78 3d7a74', 'serif', 'serif', [bit('rect', 100, 80, 1080, 3, 'fg'), bit('rect', 100, 88, 1080, 1.5, 'fg'), bit('rect', 100, 640, 1080, 1.5, 'fg')], [bit('rect', 80, 150, 1120, 1.5, 'fg'), bit('rect', 80, 680, 1120, 1.5, 'soft')]),
};
export const palette = (d: Pick<Deck, 'own' | 'theme'>): Palette => d.own ?? THEMES[d.theme];
/** What lies behind a slide by its theme. A slide in a colour of its own and an empty one have nothing there. */
export function decor(d: Pick<Deck, 'own' | 'theme' | 'h'>, s: Pick<Slide, 'lay' | 'bg'>): Box[] {
  if (d.own || s.bg || s.lay === 'blank') return [];
  const k = d.h / 720, l = s.lay === 'title' ? THEMES[d.theme].first : s.lay === 'big' && d.theme === 'paper' ? [] : THEMES[d.theme].rest;
  return k === 1 ? l : l.map((b) => ({ ...b, y: b.y * k, h: b.shape === 'ellipse' ? b.h : b.h * k }));
}
/** The presentation in another theme. What the file it came from had put behind the slides goes with its colours. */
export function dress(d: Deck, theme: ThemeId): Deck {
  const { own, backs, ...rest } = d;
  return { ...rest, theme, slides: own || backs ? d.slides.map(({ back, bg, ...s }) => ({ ...s, ...(s.lay === 'section' && bg ? { bg } : {}) })) : d.slides };
}

const part = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
export const mix = (a: string, b: string, t: number): string => `#${[0, 1, 2].map((i) => Math.round(part(a, i) * (1 - t) + part(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
/** A colour written out. */
export const hex = (p: Palette, c: string): string => (c[0] === '#' ? c : (p as unknown as Record<string, string>)[c] ?? p.fg);
export const FAMILY: Record<Font, string> = { sans: "Arial, Helvetica, 'Liberation Sans', sans-serif", serif: "Georgia, 'Times New Roman', 'Liberation Serif', serif", mono: "'Courier New', Courier, 'Liberation Mono', monospace" };
/** The same letters as other programs name them. */
export const FACE: Record<Font, string> = { sans: 'Arial', serif: 'Georgia', mono: 'Courier New' };
