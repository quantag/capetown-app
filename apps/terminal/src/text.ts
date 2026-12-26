// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Text on a terminal. Everything somebody else wrote (messages, names, titles, file names) goes through clean():
// a terminal obeys control characters, so a message must never be able to bring any.

const TAGS_OUTSIDE_FLAG = /(?<!\u{1F3F4}[\u{E0020}-\u{E007E}]*)[\u{E0000}-\u{E007F}]/gu;

/** Removes everything a terminal could take for a command, and marks that turn or hide text. Newlines stay when asked. */
export function clean(s: unknown, lines = false): string {
  const t = String(s ?? '').replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/\t/g, '    ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, '')
    .replace(TAGS_OUTSIDE_FLAG, '').toWellFormed();
  return lines ? t : t.replace(/\n+/g, ' ');
}

/** JSON for scripts: valid JSON, and harmless when it is printed on a terminal after all. */
export const safeJson = (v: unknown): string =>
  JSON.stringify(v).replace(/[\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export function split(s: string): string[] {
  if (/^[\x20-\x7e]*$/.test(s)) return [...s];
  // A letter can carry any number of marks; more than a few are only there to run over the neighbours.
  return [...graphemes.segment(s)].map((g) => { const p = [...g.segment]; return p.length > 16 ? p.slice(0, 16).join('') : g.segment; });
}

const WIDE: [number, number][] = [
  [0x1100, 0x115f], [0x2329, 0x232a], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xa960, 0xa97f],
  [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x17000, 0x18cff], [0x1b000, 0x1b2ff], [0x20000, 0x3fffd],
];
export function charWidth(g: string): number {
  const c = g.codePointAt(0) ?? 0;
  if (c < 0x7f) return g.includes('\ufe0f') ? 2 : 1;
  if (/^\p{M}|^\u200d|^\ufe0f/u.test(g)) return 0;
  if (/^\p{Emoji_Presentation}|^\p{Regional_Indicator}|^\p{Extended_Pictographic}\ufe0f/u.test(g)) return 2;
  return WIDE.some(([a, b]) => c >= a && c <= b) ? 2 : 1;
}
export const width = (s: string): number => split(s).reduce((n, g) => n + charWidth(g), 0);

/** Cuts to `w` columns, with … when something is missing. */
export function cut(s: string, w: number): string {
  if (w <= 0) return '';
  if (width(s) <= w) return s;
  let out = '', n = 0;
  for (const g of split(s)) { const k = charWidth(g); if (n + k > w - 1) break; out += g; n += k; }
  return `${out}…`;
}
export const fill = (s: string, w: number): string => { const t = cut(s, w); return t + ' '.repeat(Math.max(0, w - width(t))); };

/** Breaks text into lines of at most `w` columns, at spaces where there are some. */
export function wrap(text: string, w: number): string[] {
  const out: string[] = [];
  if (w < 2) w = 2;
  for (const para of text.split('\n')) {
    let line = '', n = 0;
    for (const word of para.split(/(?<= )(?=[^ ])/)) {
      const k = width(word.trimEnd());
      if (n && n + k > w) { out.push(line.trimEnd()); line = ''; n = 0; }
      if (k <= w) { line += word; n += width(word); continue; }
      for (const g of split(word)) {
        const c = charWidth(g);
        if (n + c > w) { out.push(line); line = ''; n = 0; }
        line += g; n += c;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** A file name somebody else chose, made safe to create in a folder: no path, no hidden file, nothing odd. */
export function fileName(s: string): string {
  const t = clean(s).replace(/[/\\]/g, '_').replace(/[<>:"|?*]/g, '_').replace(/^[.\s-]+/, '').trim();
  const dot = t.lastIndexOf('.'), ext = dot > 0 && t.length - dot <= 12 ? t.slice(dot) : '';
  let base = ext ? t.slice(0, dot) : t;
  while (Buffer.byteLength(base) > 180) base = [...base].slice(0, -1).join('');
  return `${base || 'file'}${ext}`;
}
