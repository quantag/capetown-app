// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import {
  LineCapStyle, LineJoinStyle, PDFDocument, PDFInvalidObject, PDFName, PDFPageTree, PDFStream, appendQuadraticCurve, concatTransformationMatrix, degrees, lineTo, moveTo, popGraphicsState,
  pushGraphicsState, rgb, setLineCap, setLineJoin, setLineWidth, setStrokingColor, stroke, type PDFImage, type PDFOperator, type PDFPage,
} from '@cantoo/pdf-lib';
import { markMatrix, trace, turned, type Mark, type Page, type Turn } from './model';

/**
 * Writes the work into a new PDF file, on the device (pdf-lib, MIT). The first file is the base: it keeps what it is
 * beyond its pages (its form, its bookmarks, its title), and its pages are put into the new order; pages of the other
 * files are copied into it. Then each mark is drawn on top of its page: lines as lines, pictures as pictures.
 *
 * Typed words are put in as a picture of them (`textPicture`, drawn by the browser), so that every alphabet comes out
 * as it was seen; the standard fonts of a PDF know only Western European letters.
 */
export interface Source { bytes: Uint8Array; password?: string }
export interface TextPicture { png: Uint8Array; w: number; h: number }
export type Picture = (m: Extract<Mark, { kind: 'text' }>) => Promise<TextPicture>;

export class NeedsPassword extends Error { constructor(public src: number) { super('This file is locked with a password.'); this.name = 'NeedsPassword'; } }

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];
const load = async (s: Source, n: number): Promise<PDFDocument> => {
  let doc: PDFDocument;
  try { doc = await PDFDocument.load(s.bytes, { updateMetadata: false, ...(s.password !== undefined ? { password: s.password } : {}) }); }
  catch (e: any) { if (/encrypt|password/i.test(String(e?.message ?? e))) throw new NeedsPassword(n); throw e; }
  // A file's old table of contents is a dead object once the file is read, and a new one is written with the file.
  // Left in, the one of a file that was locked still says "locked", and the written file could not be read again here.
  // (In a file that was locked the library cannot read that table at all, and holds it as bytes it did not understand.)
  const xref = (bytes: Uint8Array) => { let t = ''; for (let i = 0; i < Math.min(bytes.length, 600); i++) t += String.fromCharCode(bytes[i]); return /\/Type\s*\/XRef\b/.test(t); };
  const dead = doc.context.enumerateIndirectObjects().filter(([, o]) => (o instanceof PDFStream && o.dict.get(PDFName.of('Type')) === PDFName.of('XRef')) || (o instanceof PDFInvalidObject && xref((o as unknown as { data: Uint8Array }).data)));
  for (const [ref] of dead) doc.context.delete(ref);
  return doc;
};
const hex = (c: string) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);
const bytesOf = (data: string): Uint8Array => { const b = atob(data.slice(data.indexOf(',') + 1)), out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };

export async function writePdf(sources: Source[], pages: Page[], marks: Mark[], textPicture: Picture): Promise<Uint8Array<ArrayBuffer>> {
  if (!pages.length) throw new Error('A PDF needs at least one page.');
  const base = await load(sources[0], 0), mine = base.getPages();
  const same = pages.length === mine.length && pages.every((p, i) => p.src === 0 && p.n === i);
  const out: PDFPage[] = [];
  if (same) out.push(...mine);
  else {
    // What a page takes from the nodes above it (its size, its turn) is written onto the page itself before it moves.
    for (const p of mine) for (const k of INHERITED) { const name = PDFName.of(k), v = p.node.getInheritableAttribute(name); if (v && !p.node.get(name)) p.node.set(name, v); }
    const others = new Map<number, PDFDocument>();
    for (const p of pages) {
      if (p.src === 0) { if (!mine[p.n]) throw new Error('A page of this file is missing.'); out.push(mine[p.n]); continue; }
      let doc = others.get(p.src);
      if (!doc) { if (!sources[p.src]) throw new Error('A file of this work is missing.'); doc = await load(sources[p.src], p.src); others.set(p.src, doc); }
      if (p.n >= doc.getPageCount()) throw new Error('A page of this file is missing.');
      out.push((await base.copyPages(doc, [p.n]))[0]);
    }
    if (new Set(out).size !== out.length) throw new Error('A page cannot be in a PDF twice.');
    // A new, flat list of the pages takes the place of the file's own: files nest theirs in ways that taking pages out
    // and putting them back one by one does not survive.
    const tree = PDFPageTree.withContext(base.context), ref = base.context.register(tree);
    for (const p of out) { tree.pushLeafNode(p.ref); p.node.setParent(ref); }
    base.catalog.set(PDFName.of('Pages'), ref);
  }
  const images = new Map<string, PDFImage>();
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], page = out[i], own = turned(page.getRotation().angle);
    if (p.turn) page.setRotation(degrees((own + p.turn) % 360));
    const crop = page.getCropBox(), box = { x: crop.x, y: crop.y, w: crop.width, h: crop.height };
    for (const m of marks) {
      if (m.page !== p.id) continue;
      const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...markMatrix(box, own as Turn, m))];
      if (m.kind === 'ink') {
        // The ink's own units into the mark's box, y upwards.
        const sx = m.w / m.ink.w, sy = m.h / m.ink.h, X = (x: number) => x * sx - m.w / 2, Y = (y: number) => m.h / 2 - y * sy;
        ops.push(setStrokingColor(hex(m.colour)), setLineWidth(m.ink.pen * Math.sqrt(sx * sy)), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round));
        for (const l of m.ink.lines) trace(l, (op, ...v) => ops.push(op === 'M' ? moveTo(X(v[0]), Y(v[1])) : op === 'L' ? lineTo(X(v[0]), Y(v[1])) : appendQuadraticCurve(X(v[0]), Y(v[1]), X(v[2]), Y(v[3]))));
        ops.push(stroke(), popGraphicsState());
        page.pushOperators(...ops);
        continue;
      }
      let image: PDFImage, w: number, h: number;
      if (m.kind === 'image') {
        image = images.get(m.src) ?? await (m.src.startsWith('data:image/png') ? base.embedPng(bytesOf(m.src)) : base.embedJpg(bytesOf(m.src)));
        images.set(m.src, image); w = m.w; h = m.h;
      } else { const t = await textPicture(m); image = await base.embedPng(t.png); w = t.w; h = t.h; }
      page.pushOperators(...ops);
      page.drawImage(image, { x: -w / 2, y: -h / 2, width: w, height: h });
      page.pushOperators(popGraphicsState());
    }
  }
  return await base.save() as Uint8Array<ArrayBuffer>;
}

/** How many pages a file has, and whether it can be worked on at all: asked before a file is taken in. */
export async function check(s: Source): Promise<number> { return (await load(s, 0)).getPageCount(); }
