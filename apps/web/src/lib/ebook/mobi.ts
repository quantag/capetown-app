// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NotABook, SECTIONS_MAX, TOC_MAX, line, pictureType, textLength, tocFromHeadings, type Book, type Res, type TocItem } from './types';

/**
 * Kindle books without a lock: .mobi, .prc, .azw and .azw3. The file is a Palm database, a row of numbered
 * records: the first describes the book, the next ones hold its text (one long piece of HTML, packed), then come the
 * pictures.
 *
 * The older kind (Mobipocket) marks a new chapter with a page break and links by the position of a byte in the
 * text; those positions get names here before the text is cut. The newer kind (KF8, .azw3) holds the chapters as
 * whole pages one after the other, followed by its style sheets, which are left out.
 *
 * Not read: books locked by the shop (DRM), and the rare packing with a dictionary (Huffman), which is said plainly.
 */
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

export const isPalm = (b: Uint8Array) => b.length > 78 && /^(BOOKMOBI|TEXtREAd)$/.test(ascii(b, 60, 8));

/** The packing of Palm documents: bytes that stand for themselves, and pairs that say "the same as n bytes back". */
export function unpackPalm(src: Uint8Array, max: number): Uint8Array {
  const out = new Uint8Array(max);
  let o = 0;
  for (let i = 0; i < src.length && o < max;) {
    const c = src[i++];
    if (c >= 1 && c <= 8) { for (let k = 0; k < c && i < src.length && o < max; k++) out[o++] = src[i++]; }
    else if (c < 0x80) out[o++] = c;
    else if (c >= 0xc0) { out[o++] = 0x20; if (o < max) out[o++] = c ^ 0x80; }
    else if (i < src.length) {
      const v = ((c << 8) | src[i++]) & 0x3fff, dist = v >> 3, len = (v & 7) + 3;
      if (dist === 0 || dist > o) continue;
      for (let k = 0; k < len && o < max; k++, o++) out[o] = out[o - dist];
    }
  }
  return out.subarray(0, o);
}

export function openMobi(bytes: Uint8Array): Book {
  const count = u16(bytes, 76);
  const offs: number[] = [];
  for (let i = 0; i < count; i++) offs.push(u32(bytes, 78 + i * 8));
  const rec = (i: number): Uint8Array => (i >= 0 && i < count && offs[i] <= bytes.length ? bytes.subarray(offs[i], Math.min(i + 1 < count ? offs[i + 1] : bytes.length, bytes.length)) : new Uint8Array(0));
  const head = rec(0);
  if (head.length < 16) throw new NotABook('This Kindle file is damaged and cannot be read.');
  const packing = u16(head, 0), textLen = u32(head, 4), textRecs = u16(head, 8);
  const mobi = head.length >= 132 && ascii(head, 16, 4) === 'MOBI';
  if (mobi && u16(head, 12) !== 0) throw new NotABook('This book is locked by the shop that sold it (DRM) and opens only in that shop\u2019s own reader.');
  if (packing === 17480) throw new NotABook('This Kindle book is packed in a way this reader does not open yet. Books made for a Kindle by other programs open.');
  if (packing !== 1 && packing !== 2) throw new NotABook('This Kindle file is packed in an unknown way.');
  if (textLen > 60_000_000) throw new NotABook('This book is too large to open.');
  const headLen = mobi ? u32(head, 20) : 0, utf8 = mobi && u32(head, 28) === 65001, version = mobi ? u32(head, 36) : 0;
  const firstImage = mobi ? u32(head, 108) : textRecs + 1;
  const extra = mobi && headLen >= 228 && head.length >= 244 ? u16(head, 242) : 0;

  // What the book says about itself.
  const dec = new TextDecoder(utf8 ? 'utf-8' : 'windows-1252');
  let author = '', title = '', coverOff = -1;
  if (mobi && u32(head, 128) & 0x40 && ascii(head, 16 + headLen, 4) === 'EXTH') {
    let at = 16 + headLen + 12;
    for (let n = u32(head, 16 + headLen + 8); n > 0 && at + 8 <= head.length; n--) {
      const type = u32(head, at), len = u32(head, at + 4);
      if (len < 8 || at + len > head.length) break;
      const data = head.subarray(at + 8, at + len);
      if (type === 100 && !author) author = dec.decode(data); else if (type === 503) title = dec.decode(data); else if (type === 201 && data.length >= 4) coverOff = u32(data, 0);
      at += len;
    }
  }
  if (!title && mobi) { const o = u32(head, 84), l = u32(head, 88); if (o + l <= head.length && l < 2000) title = dec.decode(head.subarray(o, o + l)); }
  if (!title) title = ascii(bytes, 0, 32).replace(/\0.*$/, '').replace(/_/g, ' ');

  // The text: every record without the notes that follow it, unpacked, one after the other.
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let i = 1; i <= textRecs && total < textLen; i++) {
    let r = rec(i), end = r.length;
    for (let bit = 15; bit >= 1; bit--) {
      if (!(extra & (1 << bit)) || end <= 0) continue;
      let size = 0;
      for (let k = Math.max(0, end - 4); k < end; k++) { if (r[k] & 0x80) size = 0; size = (size << 7) | (r[k] & 0x7f); }
      end -= Math.min(size, end);
    }
    if (extra & 1 && end > 0) end -= Math.min((r[end - 1] & 3) + 1, end);
    r = r.subarray(0, end);
    const p = packing === 2 ? unpackPalm(r, Math.min(8192, textLen - total)) : r;
    parts.push(p); total += p.length;
  }
  let raw = new Uint8Array(Math.min(total, textLen));
  { let o = 0; for (const p of parts) { const n = Math.min(p.length, raw.length - o); raw.set(p.subarray(0, n), o); o += n; } }

  const picture = (n: number): Res | undefined => { const b = rec(firstImage + n), type = b.length > 12 ? pictureType(b) : ''; return type ? { type, bytes: b } : undefined; };
  const cover = coverOff >= 0 ? picture(coverOff) : undefined;
  const fileOf = (_s: number, href: string): Res | undefined => { const m = /^img:(\d+)$/.exec(href); return m ? picture(Number(m[1]) - 1) : undefined; };
  let markups: string[], toc: TocItem[] = [];
  const where = new Map<string, number>();

  if (version >= 8) {
    // KF8: the pages come first; where they end is told by a table of its own.
    const fdst = rec(u32(head, 192));
    if (fdst.length >= 20 && ascii(fdst, 0, 4) === 'FDST' && u32(fdst, 8) > 0) raw = raw.subarray(u32(fdst, 12), Math.min(u32(fdst, 16), raw.length));
    const text = new TextDecoder('utf-8').decode(raw).replace(/kindle:embed:([0-9A-V]+)(\?[^"'\s>]*)?/gi, (_, n) => `img:${parseInt(n, 32)}`);
    const starts = [...text.matchAll(/<\?xml\b|<html\b/gi)].map((m) => m.index!).filter((at, i, all) => i === 0 || !/^<\?xml/i.test(text.slice(all[i - 1], all[i - 1] + 5)) || at - all[i - 1] > 200);
    const pieces = starts.length ? starts.map((at, i) => text.slice(at, starts[i + 1] ?? text.length)) : [text];
    markups = pieces.map((p) => p.replace(/^[\s\S]*?<\/head>/i, '').replace(/<\/?(body|html)\b[^>]*>/gi, '')).filter((p) => p.trim());
  } else {
    // Mobipocket: links name the byte they lead to. Each such place gets a name before the text is cut and decoded.
    let view = '';
    for (let i = 0; i < raw.length; i += 32768) view += String.fromCharCode(...raw.subarray(i, i + 32768));
    const targets = [...new Set([...view.matchAll(/filepos=["']?(\d+)/gi)].map((m) => Number(m[1])))].filter((n) => n > 0 && n < raw.length).sort((a, b) => a - b);
    const out: Uint8Array[] = [], enc = new TextEncoder();
    let from = 0;
    for (const t of targets) {
      let at = t;
      // Not inside a letter of several bytes, and not inside a tag.
      while (utf8 && at > from && (raw[at] & 0xc0) === 0x80) at--;
      for (let k = at - 1; k >= Math.max(from, at - 400); k--) { if (raw[k] === 0x3e) break; if (raw[k] === 0x3c) { at = k; break; } }
      if (at < from) at = from;
      out.push(raw.subarray(from, at), enc.encode(`<a id="fp${t}"></a>`)); from = at;
    }
    out.push(raw.subarray(from));
    const joined = new Uint8Array(out.reduce((n, p) => n + p.length, 0));
    { let o = 0; for (const p of out) { joined.set(p, o); o += p.length; } }
    const text = dec.decode(joined).replace(/\bfilepos=["']?0*(\d+)["']?/gi, 'href="#fp$1"').replace(/\brecindex=["']?0*(\d+)["']?/gi, 'src="img:$1"');
    const guide = /<reference\b[^>]*type=["']?toc["']?[^>]*href="#fp(\d+)"/i.exec(text) ?? /<reference\b[^>]*href="#fp(\d+)"[^>]*type=["']?toc/i.exec(text);
    markups = text.replace(/<head\b[\s\S]*?<\/head>/i, '').replace(/<\/?(body|html)\b[^>]*>/gi, '').split(/<mbp:pagebreak\b[^>]*>(?:\s*<\/mbp:pagebreak>)?/i).filter((p) => textLength(p) > 0 || /<img\b/i.test(p));
    markups.forEach((m, s) => { for (const x of m.matchAll(/<a id="(fp\d+)"><\/a>/g)) if (!where.has(x[1])) where.set(x[1], s); });
    // The book's own contents page, where its guide names one: its links are the table of contents.
    const page = guide ? where.get(`fp${guide[1]}`) : undefined;
    if (page !== undefined) {
      for (const a of markups[page].matchAll(/<a\b[^>]*href="#(fp\d+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const s = where.get(a[1]), t = line(a[2].replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'), 200);
        if (s !== undefined && t && toc.length < TOC_MAX) toc.push({ title: t, s, id: a[1], depth: 0 });
      }
    }
  }
  markups = markups.slice(0, SECTIONS_MAX);
  if (!markups.length) throw new NotABook('This Kindle file holds no text.');
  if (!toc.length) toc = tocFromHeadings(markups);

  return {
    format: 'mobi', title: line(title), author: line(author), lang: '',
    sections: markups.map((m) => ({ chars: textLength(m) || 1 })), toc,
    ...(cover ? { cover } : {}),
    part: (s) => ({ markup: markups[s], xml: false }),
    file: fileOf,
    where: (_s, href) => { if (!href.startsWith('#')) return undefined; const id = href.slice(1), s = where.get(id); return s === undefined ? undefined : { s, id }; },
  };
}
