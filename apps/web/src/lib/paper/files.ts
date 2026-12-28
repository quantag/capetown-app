// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import DOMPurify from 'dompurify';
import { DOMParser as Reader } from 'prosemirror-model';
import { DOCX_MIME, PAGE_PX, fromDocx, toDocx } from './docx';
import { IMAGE_MAX, NAME_MAX, PAPER_MAX, docFrom, fromText, imageSrc, lostWords, type PNode, type Paper } from './model';
import { ODT_MIME, fromOdt, toOdt } from './odt';
import { schema } from './schema';

/** Files in and out of the Documents tool, in a browser: opening one of any kind we read, pictures made to fit, saving, printing. */
export const OPENS = '.docx,.odt,.txt,.html,.htm,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,text/plain,text/html';
export const FILE_MAX = 30_000_000;
export type Kind = 'docx' | 'odt';
export const KINDS: Record<Kind, { ext: string; mime: string; label: string }> = { docx: { ext: 'docx', mime: DOCX_MIME, label: 'Word file (.docx)' }, odt: { ext: 'odt', mime: ODT_MIME, label: 'OpenDocument file (.odt)' } };

const decoded = (src: string): Promise<HTMLImageElement> => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('This picture could not be read.')); im.src = src; });
/**
 * A picture as the document keeps it: no wider than the page is shown, no more points than a printer needs for that
 * width, and no larger than a document can carry. A photo becomes a JPEG; a drawing with see-through parts stays PNG.
 */
export async function fitImage(src: string, w?: number, h?: number): Promise<{ src: string; w: number; h: number }> {
  // Only a picture that is already here: one written out in full, or one of this page's own. An address from a file
  // would make opening a document a request to a stranger's server (audit).
  if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(src) && !src.startsWith(`blob:${location.origin}/`)) throw new Error('This picture could not be read.');
  const im = await decoded(src), nw = im.naturalWidth, nh = im.naturalHeight;
  if (!nw || !nh) throw new Error('This picture could not be read.');
  let sw = w ?? nw, sh = h ?? nh;
  if (sw > PAGE_PX) { sh = sh * PAGE_PX / sw; sw = PAGE_PX; }
  const shown = { w: Math.max(8, Math.round(sw)), h: Math.max(8, Math.round(sh)) };
  if (imageSrc(src) && src.length <= 400_000 && Math.max(nw, nh) <= 1600) return { src, ...shown };
  for (let side = Math.min(1600, Math.max(nw, nh)), q = 0.86; side >= 200; side = Math.round(side * 0.7), q = Math.max(0.6, q - 0.08)) {
    const k = side / Math.max(nw, nh), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0, c.width, c.height);
    // See-through anywhere? Looked for on a small copy.
    const t = document.createElement('canvas'); t.width = t.height = 32; const tg = t.getContext('2d')!; tg.drawImage(im, 0, 0, 32, 32);
    const clear = !/^data:image\/jpeg/.test(src) && tg.getImageData(0, 0, 32, 32).data.some((v, i) => i % 4 === 3 && v < 250);
    let out = clear ? c.toDataURL('image/png') : '';
    if (!out || out.length > IMAGE_MAX) { if (clear) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } out = c.toDataURL('image/jpeg', q); }
    if (imageSrc(out) && out.length <= Math.min(IMAGE_MAX, 600_000)) return { src: out, ...shown };
  }
  throw new Error('This picture is too large.');
}
/** A picture file somebody chose, pasted or dropped. */
export async function imageFile(f: File): Promise<{ src: string; w: number; h: number; alt: string }> {
  if (!/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(f.type)) throw new Error('Only pictures can be put in: PNG, JPEG, GIF or WebP.');
  if (f.size > 40_000_000) throw new Error('This picture is too large.');
  const url = URL.createObjectURL(f);
  try {
    // A small one of a kind the document keeps goes in as it is; everything else is drawn anew.
    const raw = /^image\/(png|jpeg|gif|webp)$/.test(f.type) && f.size < 290_000 ? await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); }) : url;
    return { ...(await fitImage(raw)), alt: '' };
  } finally { URL.revokeObjectURL(url); }
}
/** Makes every picture of a document from outside fit; one that cannot be read is left out and counted. */
async function fitted(doc: PNode): Promise<{ doc: PNode; dropped: number }> {
  let dropped = 0;
  const walk = async (n: PNode): Promise<PNode | null> => {
    if (n.type === 'image') { try { const a = n.attrs ?? {}; return { ...n, attrs: { ...a, ...(await fitImage(String(a.src), Number(a.w) || undefined, Number(a.h) || undefined)) } }; } catch { dropped++; return null; } }
    if (!n.content) return n;
    const content: PNode[] = [];
    for (const c of n.content) { const x = await walk(c); if (x) content.push(x); }
    return { ...n, content };
  };
  return { doc: (await walk(doc))!, dropped };
}

/** A file from the device as a document, and in words what of it could not be kept. */
export async function openFile(f: File): Promise<{ name: string; doc: PNode; note: string }> {
  if (f.size > FILE_MAX) throw new Error('This file is too large: up to 30 MB can be opened.');
  const bytes = new Uint8Array(await f.arrayBuffer()), ext = /\.([^.]+)$/.exec(f.name)?.[1]?.toLowerCase() ?? '';
  const name = (f.name.replace(/\.[^.]*$/, '').replace(/\s+/g, ' ').trim() || 'Document').slice(0, NAME_MAX);
  let raw: PNode, lost = new Set<string>();
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    // Packed: a Word or an OpenDocument file, whatever its name says.
    let made: { doc: PNode; lost: Set<string> } | null = null;
    for (const read of ext === 'odt' ? [fromOdt, fromDocx] : [fromDocx, fromOdt]) { try { made = read(bytes); break; } catch (e: any) { if (/too large/.test(e?.message)) throw e; } }
    if (!made) throw new Error('This file could not be opened. Documents opens Word files (.docx), OpenDocument files (.odt) and plain text.');
    raw = made.doc; lost = made.lost;
  } else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('This is a file of an old Word (.doc). Open it in another program and save it as .docx or .odt first.');
  else if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) throw new Error('A PDF cannot be opened here.');
  else if (bytes[0] === 0x7b && bytes[1] === 0x5c && bytes[2] === 0x72 && bytes[3] === 0x74) throw new Error('RTF files cannot be opened. Save it as .docx or .odt first.');
  else {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'windows-1252').decode(bytes); }
    if (text.includes('\u0000')) throw new Error('This file could not be opened. Documents opens Word files (.docx), OpenDocument files (.odt) and plain text.');
    if (ext === 'html' || ext === 'htm' || /^\s*<(!doctype html|html)/i.test(text)) {
      // A page from somewhere: cleaned first, then read on a page of its own that shows and fetches nothing.
      const page = document.implementation.createHTMLDocument('');
      page.body.innerHTML = DOMPurify.sanitize(text, { FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'svg', 'math'] });
      raw = Reader.fromSchema(schema).parse(page.body).toJSON() as PNode;
    } else raw = fromText(text);
  }
  const { doc: sized, dropped } = await fitted(raw);
  if (dropped) lost.add(dropped === 1 ? 'a picture that could not be read' : `${dropped} pictures that could not be read`);
  const doc = docFrom(sized);
  if (!doc) throw new Error('This file could not be opened.');
  if (JSON.stringify(doc).length > PAPER_MAX) throw new Error('This document is too large to keep here: its pictures take too much room.');
  return { name, doc, note: lostWords(lost) };
}

export const fileName = (p: Pick<Paper, 'name'>, ext: string) => `${p.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Document'}.${ext}`;
export const asFile = (p: Paper, kind: Kind): File => new File([kind === 'docx' ? toDocx(p) : toOdt(p)], fileName(p, KINDS[kind].ext), { type: KINDS[kind].mime });
export function download(f: File): void {
  const url = URL.createObjectURL(f), a = document.createElement('a');
  a.href = url; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What the page looks like on paper; the window's style sheet (ui/paper.css) says the same for the screen. */
const PRINT = `@page { size: A4; margin: 2cm; } html, body { margin: 0; background: #fff; }
body { font: 11pt/1.5 Arial, Helvetica, sans-serif; color: #000; overflow-wrap: break-word; white-space: pre-wrap; tab-size: 8; }
p { margin: 0 0 8pt; min-height: 1em; } h1, h2, h3 { margin: 14pt 0 6pt; line-height: 1.25; break-after: avoid; } h1 { font-size: 20pt; } h2 { font-size: 16pt; } h3 { font-size: 13pt; }
ul, ol { margin: 0 0 8pt; padding-left: 2em; } li p { margin-bottom: 3pt; } a { color: #0563c1; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; margin: 0 0 8pt; } td, th { border: 0.5pt solid #000; padding: 3pt 5pt; vertical-align: top; text-align: left; } th { background: #f2f2f2; } td p, th p { margin: 0; }
img { max-width: 100%; height: auto; } .ppserif { font-family: 'Times New Roman', Times, serif; } .ppmono { font-family: 'Courier New', Courier, monospace; }
.ppbreak { break-after: page; height: 0; } .ProseMirror-gapcursor, .column-resize-handle { display: none; }`;
/** Prints what the editor shows, on a page of its own inside the window: the browser's print window can also make a PDF of it. */
export function print(page: HTMLElement, title: string): void {
  document.querySelector('iframe.ppprint')?.remove();
  const frame = document.createElement('iframe');
  frame.className = 'ppprint'; frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const d = frame.contentDocument!;
  d.title = title;
  const style = d.createElement('style'); style.textContent = PRINT; d.head.appendChild(style);
  // A copy of what is shown: it holds only what a document can hold.
  d.body.appendChild(d.importNode(page, true)).removeAttribute('contenteditable');
  const w = frame.contentWindow!;
  w.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500));
  setTimeout(() => { w.focus(); w.print(); }, 50);
}
