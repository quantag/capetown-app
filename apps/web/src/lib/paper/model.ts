// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What a document of the Documents tool is: a tree of plain data in the shape the editor (ProseMirror, ./schema.ts)
 * reads and writes. This file knows the tree without the editor, so the files (./docx.ts, ./odt.ts), the keeping
 * (./store.ts) and the tests work without it.
 *
 * Blocks: paragraph {align}, heading {level 1..3, align}, bullet_list, ordered_list {start} with list_item inside,
 * table > table_row > table_cell | table_header {colspan, rowspan, colwidth}, page_break.
 * Inside a paragraph or heading: text with marks, hard_break, image {src, w, h, alt}.
 * Marks: strong, em, underline, strike, sup, sub, link {href}, color {c}, back {c}, size {pt}, font {f}.
 */
export interface Mark { type: string; attrs?: Record<string, unknown> }
export interface PNode { type: string; attrs?: Record<string, unknown>; content?: PNode[]; text?: string; marks?: Mark[] }
export interface Paper { id: string; name: string; at: number; doc: PNode }
export interface PaperInfo { id: string; name: string; at: number }

export const NAME_MAX = 80;
/** The largest document, as the signs of its JSON: nearly all of it is pictures. */
export const PAPER_MAX = 8_000_000;
/** One picture, as the signs of its data: address. Larger ones are made smaller before they come in (ui). */
export const IMAGE_MAX = 1_500_000;
const NODES_MAX = 200_000, DEEP_MAX = 40;

export type Align = 'center' | 'right' | 'justify';
export const ALIGNS: Align[] = ['center', 'right', 'justify'];
export type Font = 'serif' | 'mono';
/** The sizes on offer, in points. Text with no size is 11. */
export const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 24, 30, 36, 48], BODY_PT = 11;
export const HEADING_PT = [0, 20, 16, 13];

const COLOR = /^#[0-9a-f]{6}$/;
/** A colour as #rrggbb in small letters, or null. */
export const colour = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase(), m = /^#?([0-9a-f]{6})$/.exec(s) ?? /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  return !m ? null : m.length === 2 ? `#${m[1]}` : `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
};
/** Where a link may lead: the web and mail, nothing that runs. */
export const linkHref = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length <= 2000 && /^(https?:\/\/|mailto:)[^\s<>"]+$/i.test(s) ? s : null;
};
/** A picture inside the document: its data itself, of a kind that only shows and never runs. */
export const imageSrc = (v: unknown): string | null => (typeof v === 'string' && v.length <= IMAGE_MAX && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) ? v : null);
export const sizePt = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 4 && v <= 200 ? Math.round(v * 2) / 2 : null);
/** Which of the three kinds of letters a font from another program is. */
export function fontKind(name: string | undefined | null): Font | null {
  if (!name) return null;
  const n = name.toLowerCase();
  if (/courier|consolas|mono|menlo|typewriter|lucida console|fixed/.test(n)) return 'mono';
  if (/sans|arial|helvetica|calibri|verdana|tahoma|segoe|roboto|aptos|carlito|open ?sans|noto sans|inter/.test(n)) return null;
  if (/times|serif|georgia|cambria|garamond|palatino|book|century|caladea|minion|baskerville|constantia|tinos/.test(n)) return 'serif';
  return null;
}

const whole = (v: unknown, from: number, to: number, or: number) => (Number.isInteger(v) ? Math.max(from, Math.min(to, v as number)) : or);
const align = (v: unknown): { align?: Align } => (ALIGNS.includes(v as Align) ? { align: v as Align } : {});

function markFrom(m: any): Mark | null {
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'strong': case 'em': case 'underline': case 'strike': case 'sup': case 'sub': return { type: m.type };
    case 'link': { const href = linkHref(m.attrs?.href); return href ? { type: 'link', attrs: { href } } : null; }
    case 'color': case 'back': { const c = colour(m.attrs?.c); return c && COLOR.test(c) ? { type: m.type, attrs: { c } } : null; }
    case 'size': { const pt = sizePt(m.attrs?.pt); return pt ? { type: 'size', attrs: { pt } } : null; }
    case 'font': return m.attrs?.f === 'serif' || m.attrs?.f === 'mono' ? { type: 'font', attrs: { f: m.attrs.f } } : null;
    default: return null;
  }
}
function marksFrom(list: unknown): Mark[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: Mark[] = [];
  for (const x of list.slice(0, 16)) { const m = markFrom(x); if (m && !out.some((o) => o.type === m.type) && !(m.type === 'sup' && out.some((o) => o.type === 'sub')) && !(m.type === 'sub' && out.some((o) => o.type === 'sup'))) out.push(m); }
  return out.length ? out : undefined;
}

/**
 * A document that came from outside (a link, another device, a file), rebuilt piece by piece: only what a document can
 * have is taken, everything else is left out, and what is left always fits the editor.
 */
export function docFrom(x: unknown): PNode | null {
  let count = 0;
  const inline = (list: unknown): PNode[] => {
    const out: PNode[] = [];
    if (!Array.isArray(list)) return out;
    for (const n of list) {
      if (!n || typeof n !== 'object' || ++count > NODES_MAX) continue;
      if (n.type === 'text') {
        // The editor has no empty text; signs that cannot be typed are left out.
        const text = typeof n.text === 'string' ? n.text.replace(/[\u0000-\u0008\u000a-\u001f\u2028\u2029]/g, '') : '';
        if (text) {
          const marks = marksFrom(n.marks), last = out[out.length - 1];
          // Text with the same looks is one piece, as the editor keeps it.
          if (last?.type === 'text' && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += text; else out.push({ type: 'text', text, ...(marks ? { marks } : {}) });
        }
      } else if (n.type === 'hard_break') out.push({ type: 'hard_break' });
      else if (n.type === 'image') {
        const src = imageSrc(n.attrs?.src);
        if (src) out.push({ type: 'image', attrs: { src, w: whole(Math.round(n.attrs?.w), 8, 4000, 200), h: whole(Math.round(n.attrs?.h), 8, 8000, 200), alt: typeof n.attrs?.alt === 'string' ? n.attrs.alt.slice(0, 300) : '' } });
      }
    }
    return out;
  };
  const blocks = (list: unknown, deep: number): PNode[] => {
    const out: PNode[] = [];
    if (!Array.isArray(list) || deep > DEEP_MAX) return out;
    for (const n of list) {
      if (!n || typeof n !== 'object' || ++count > NODES_MAX) continue;
      if (n.type === 'paragraph') { const content = inline(n.content), a = align(n.attrs?.align); out.push({ type: 'paragraph', ...(a.align ? { attrs: a } : {}), ...(content.length ? { content } : {}) }); }
      else if (n.type === 'heading') { const content = inline(n.content); out.push({ type: 'heading', attrs: { level: whole(n.attrs?.level, 1, 3, 1), ...align(n.attrs?.align) }, ...(content.length ? { content } : {}) }); }
      else if (n.type === 'page_break') out.push({ type: 'page_break' });
      else if (n.type === 'bullet_list' || n.type === 'ordered_list') {
        const items: PNode[] = [];
        for (const li of Array.isArray(n.content) ? n.content : []) {
          if (li?.type !== 'list_item') continue;
          let inside = blocks(li.content, deep + 1).filter((b) => b.type !== 'page_break');
          // An item begins with a paragraph.
          if (inside[0]?.type !== 'paragraph') inside = [{ type: 'paragraph' }, ...inside];
          items.push({ type: 'list_item', content: inside });
        }
        if (items.length) out.push({ type: n.type, ...(n.type === 'ordered_list' ? { attrs: { start: whole(n.attrs?.start, 0, 99999, 1) } } : {}), content: items });
      } else if (n.type === 'table') {
        const rows: PNode[] = [];
        for (const r of (Array.isArray(n.content) ? n.content : []).slice(0, 500)) {
          if (r?.type !== 'table_row') continue;
          const cells: PNode[] = [];
          for (const c of (Array.isArray(r.content) ? r.content : []).slice(0, 63)) {
            if (c?.type !== 'table_cell' && c?.type !== 'table_header') continue;
            let inside = blocks(c.content, deep + 1).filter((b) => b.type !== 'page_break');
            if (!inside.length) inside = [{ type: 'paragraph' }];
            const colspan = whole(c.attrs?.colspan, 1, 63, 1), cw = c.attrs?.colwidth;
            const colwidth = Array.isArray(cw) && cw.length === colspan && cw.every((w: unknown) => Number.isInteger(w) && (w as number) >= 20 && (w as number) <= 2000) ? cw as number[] : null;
            cells.push({ type: c.type, attrs: { colspan, rowspan: whole(c.attrs?.rowspan, 1, 500, 1), colwidth }, content: inside });
          }
          if (cells.length) rows.push({ type: 'table_row', content: cells });
        }
        const t = squared(rows);
        if (t) out.push(t);
      }
    }
    return out;
  };
  if (!x || typeof x !== 'object' || (x as PNode).type !== 'doc') return null;
  const content = blocks((x as PNode).content, 0);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/**
 * A table whose rows all are equally wide and whose joined cells do not run into each other, as the editor needs it.
 * Rows that are too short get empty cells; a table that cannot be mended loses its joins.
 */
function squared(rows: PNode[]): PNode | null {
  if (!rows.length) return null;
  const lay = (rs: PNode[]): number[] | null => {
    const taken: boolean[][] = [], wide: number[] = [];
    for (let r = 0; r < rs.length; r++) {
      let c = 0;
      for (const cell of rs[r].content!) {
        while (taken[r]?.[c]) c++;
        const cs = cell.attrs!.colspan as number, rsn = cell.attrs!.rowspan as number;
        if (r + rsn > rs.length) return null;
        for (let y = r; y < r + rsn; y++) for (let x = c; x < c + cs; x++) { if ((taken[y] ??= [])[x]) return null; taken[y][x] = true; }
        c += cs;
      }
      wide.push((taken[r] ?? []).length);
      for (let x = 0; x < wide[r]; x++) if (!taken[r][x]) return null;
    }
    return wide;
  };
  let wide = lay(rows);
  if (!wide) {
    rows = rows.map((r) => ({ ...r, content: r.content!.map((c) => ({ ...c, attrs: { colspan: 1, rowspan: 1, colwidth: null } })) }));
    wide = lay(rows)!;
  }
  const most = Math.min(63, Math.max(...wide));
  if (most < 1) return null;
  if (wide.some((w) => w !== most)) {
    rows = rows.map((r) => ({ ...r, content: r.content!.map((c) => ({ ...c, attrs: { colspan: 1, rowspan: 1, colwidth: null } })).slice(0, most) }));
    rows = rows.map((r) => ({ ...r, content: [...r.content!, ...Array.from({ length: most - r.content!.length }, (): PNode => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] }))] }));
  }
  return { type: 'table', content: rows };
}

export function paperFrom(x: any): Paper | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || x.id.length > 64) return null;
  const doc = docFrom(x.doc);
  if (!doc) return null;
  return { id: x.id, name: String(x.name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'Document', at: Number.isInteger(x.at) && x.at >= 0 && x.at < 1e15 ? x.at : Date.now(), doc };
}
export const blank = (name: string): Paper => ({ id: crypto.randomUUID(), name: name.slice(0, NAME_MAX), at: Date.now(), doc: { type: 'doc', content: [{ type: 'paragraph' }] } });

/** The words of a document, one line for each paragraph. */
export function plainText(n: PNode): string {
  const lines: string[] = [];
  const walk = (b: PNode) => {
    if (b.type === 'paragraph' || b.type === 'heading') lines.push((b.content ?? []).map((i) => (i.type === 'text' ? i.text : i.type === 'hard_break' ? '\n' : '')).join(''));
    else for (const c of b.content ?? []) walk(c);
  };
  walk(n);
  return lines.join('\n');
}
export function wordCount(n: PNode): number { return plainText(n).split(/\s+/).filter(Boolean).length; }
/** A document from plain text: a paragraph for each line. */
export function fromText(text: string): PNode {
  const lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n').slice(0, 50_000);
  return docFrom({ type: 'doc', content: lines.map((l) => ({ type: 'paragraph', content: l ? [{ type: 'text', text: l.replace(/\t/g, '    ') }] : [] })) })!;
}

// ---------- pictures as bytes ----------
export interface Picture { mime: string; ext: string; bytes: Uint8Array<ArrayBuffer> }
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return s;
}
export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/[^A-Za-z0-9+/]/g, ''), out = new Uint8Array(Math.floor(t.length * 3 / 4));
  let o = 0;
  for (let i = 0; i + 1 < t.length; i += 4) {
    const n = (B64.indexOf(t[i]) << 18) | (B64.indexOf(t[i + 1]) << 12) | ((i + 2 < t.length ? B64.indexOf(t[i + 2]) : 0) << 6) | (i + 3 < t.length ? B64.indexOf(t[i + 3]) : 0);
    out[o++] = n >> 16; if (i + 2 < t.length) out[o++] = (n >> 8) & 255; if (i + 3 < t.length) out[o++] = n & 255;
  }
  return out.slice(0, o);
}
export function pictureOf(src: string): Picture | null {
  const m = /^data:image\/(png|jpeg|gif|webp);base64,(.*)$/.exec(src);
  return m ? { mime: `image/${m[1]}`, ext: m[1] === 'jpeg' ? 'jpg' : m[1], bytes: fromB64(m[2]) } : null;
}
/** The data: address of a picture file from inside a document, by what its first bytes say it is. Null: not a picture we show. */
export function pictureSrc(b: Uint8Array): string | null {
  const kind = b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 ? 'gif' : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 ? 'webp' : null;
  return kind ? `data:image/${kind};base64,${toB64(b)}` : null;
}

/** How a run of text looks in a file of another program, as far as a document here can show it. */
export interface Look { b?: boolean; i?: boolean; u?: boolean; strike?: boolean; color?: string | null; back?: string | null; sz?: number; font?: string; vert?: 'sup' | 'sub' | null }
/** The marks for such a look. `basePt` is the size of plain text in that file: text of that size has no size here. */
export function marksFor(l: Look, href: string | null, basePt: number): Mark[] | undefined {
  const m: Mark[] = [];
  if (href) m.push({ type: 'link', attrs: { href } });
  if (l.b) m.push({ type: 'strong' }); if (l.i) m.push({ type: 'em' }); if (l.u && !href) m.push({ type: 'underline' }); if (l.strike) m.push({ type: 'strike' });
  if (l.vert) m.push({ type: l.vert });
  if (l.color && l.color !== '#000000' && !href) m.push({ type: 'color', attrs: { c: l.color } });
  if (l.back && l.back !== '#ffffff') m.push({ type: 'back', attrs: { c: l.back } });
  const pt = sizePt(l.sz); if (pt && pt !== basePt) m.push({ type: 'size', attrs: { pt } });
  const f = fontKind(l.font); if (f) m.push({ type: 'font', attrs: { f } });
  return m.length ? m : undefined;
}

/** What a file from another program held that a document here cannot: said to the person after opening. */
export type Lost = Set<string>;
export function lostWords(lost: Lost): string {
  const l = [...lost];
  return l.length ? `Opened without: ${l.join(', ')}.` : '';
}
