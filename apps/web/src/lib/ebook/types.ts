// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A book as the reader sees it, whatever file it came from. A book is a row of sections (chapters, or the pages of a
 * comic); each is read and shown on its own, so a long book costs no more than its chapter.
 *
 * Nothing in here is trusted. The words of a section are whatever the file held: they reach the page only through
 * ./clean.ts, which rebuilds them, and inside a frame that can run nothing and load nothing (./view.ts).
 */
export type Format = 'epub' | 'fb2' | 'mobi' | 'txt' | 'cbz';
export const FORMAT_NAME: Record<Format, string> = { epub: 'EPUB', fb2: 'FictionBook', mobi: 'Kindle', txt: 'Text', cbz: 'Comic' };

/** A file inside a book: a picture or a style sheet. */
export interface Res { type: string; bytes: Uint8Array }
/** A section as the file wrote it. `xml`: it claims to be XHTML and is read strictly first. `css`: styles of the reader's own for it. */
export interface Part { markup: string; xml: boolean; css?: string }
/** One line of the table of contents: section `s`, and the place in it that has this `id`. */
export interface TocItem { title: string; s: number; id?: string; depth: number }

export interface Book {
  format: Format;
  title: string; author: string; lang: string;
  /** `chars` is about how much there is to read in it, for "34 %". */
  sections: { chars: number }[];
  toc: TocItem[];
  cover?: Res;
  part(s: number): Part;
  /** A picture or a style sheet that section `s` names with `href`. */
  file(s: number, href: string): Res | undefined;
  /** Where a link of section `s` leads inside the book. */
  where(s: number, href: string): { s: number; id?: string } | undefined;
}

/** What a file is not, said so that the person knows what to do. */
export class NotABook extends Error { constructor(text: string) { super(text); this.name = 'NotABook'; } }

export const OPEN_MAX = 80_000_000, UNPACKED_MAX = 400_000_000, SECTIONS_MAX = 5000, TOC_MAX = 3000, TITLE_MAX = 300;

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A title or a name from a file: one line of a sane length. */
// eslint-disable-next-line no-control-regex
export const line = (s: string | null | undefined, max = TITLE_MAX): string => (s ?? '').replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** About how many signs of text a piece of markup holds. */
export const textLength = (markup: string): number => markup.replace(/<head[\s>][\s\S]*?<\/head>/i, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').length;

const PICTURE: [number[], string][] = [[[0xff, 0xd8, 0xff], 'image/jpeg'], [[0x89, 0x50, 0x4e, 0x47], 'image/png'], [[0x47, 0x49, 0x46, 0x38], 'image/gif'], [[0x42, 0x4d], 'image/bmp']];
/** What kind of picture these bytes are, by their first bytes; empty: none the reader shows. */
export function pictureType(b: Uint8Array): string {
  for (const [magic, type] of PICTURE) if (magic.every((v, i) => b[i] === v)) return type;
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
export const typeByName = (name: string): string => ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', css: 'text/css' } as Record<string, string>)[name.split('.').pop()!.toLowerCase()] ?? '';

/**
 * The bytes of a text as text. A file says its encoding in its first bytes or in its first line (`declared`); where it
 * says nothing, UTF-8 is tried, and what is not UTF-8 is read as Cyrillic or Western European, whichever its bytes
 * look like: Cyrillic text is nearly all high bytes, Western text has a few between plain letters.
 */
export function decode(bytes: Uint8Array, declared?: string): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (declared && !/^utf-?8$/i.test(declared)) try { return new TextDecoder(declared).decode(bytes); } catch { /* an unknown name: guessed below */ }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* not UTF-8 */ }
  let high = 0, letters = 0;
  const n = Math.min(bytes.length, 60_000);
  for (let i = 0; i < n; i++) { const c = bytes[i]; if (c >= 0xc0) { high++; letters++; } else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) letters++; }
  return new TextDecoder(letters && high / letters > 0.4 ? 'windows-1251' : 'windows-1252').decode(bytes);
}
/** The encoding an XML file names in its first line. */
export function xmlEncoding(bytes: Uint8Array): string | undefined {
  let head = '';
  for (let i = 0; i < Math.min(bytes.length, 200); i++) head += String.fromCharCode(bytes[i]);
  return /^[^>]*encoding\s*=\s*["']([\w.-]+)["']/.exec(head)?.[1];
}
/** An XML file as a document. Throws when it is not well formed. */
export function xml(bytes: Uint8Array): Document {
  const d = new DOMParser().parseFromString(decode(bytes, xmlEncoding(bytes)).replace(/^\s+/, ''), 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new NotABook('A part of this book is damaged and cannot be read.');
  return d;
}
/** The elements of this name anywhere under `root`, whatever their namespace. */
export const els = (root: Document | Element, name: string): Element[] => [...root.getElementsByTagNameNS('*', name)];
/** The child elements of this name. */
export const kids = (el: Element, name?: string): Element[] => [...el.children].filter((c) => !name || c.localName === name);

/** A table of contents made from the headings of the sections, for a book that brings none. */
export function tocFromHeadings(markups: string[]): TocItem[] {
  const toc: TocItem[] = [];
  markups.forEach((m, s) => {
    const h = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/i.exec(m), title = h ? line(h[2].replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))), 200) : '';
    if (title) toc.push({ title, s, depth: 0 });
  });
  return toc.slice(0, TOC_MAX);
}
