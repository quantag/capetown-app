// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { PAGE_PX, unpack } from './docx';
import { BODY_PT, HEADING_PT, colour, fromB64, linkHref, marksFor, pictureOf, pictureSrc, type Look, type Lost, type PNode, type Paper } from './model';
import { esc, find, kid, kids, parseXml, textOf, type El } from './xml';

/**
 * OpenDocument text files (.odt), the format of OpenOffice and LibreOffice Writer, written and read here on the device.
 * The same is kept and the same is left out as with Word files (./docx.ts).
 */
export const ODT_MIME = 'application/vnd.oasis.opendocument.text';
const CM = 2.54 / 96, cm = (px: number) => `${(px * CM).toFixed(3)}cm`;
const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.3"';
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const FONT = { serif: 'Times New Roman', mono: 'Courier New' } as const;
const FACES = '<office:font-face-decls><style:font-face style:name="Arial" svg:font-family="Arial" style:font-family-generic="swiss" style:font-pitch="variable"/><style:font-face style:name="Times New Roman" svg:font-family="&apos;Times New Roman&apos;" style:font-family-generic="roman" style:font-pitch="variable"/><style:font-face style:name="Courier New" svg:font-family="&apos;Courier New&apos;" style:font-family-generic="modern" style:font-pitch="fixed"/></office:font-face-decls>';
const has = (n: PNode, type: string) => n.marks?.find((m) => m.type === type);

// ---------- writing ----------
export function toOdt(p: Paper): Uint8Array<ArrayBuffer> {
  const auto: string[] = [], named = new Map<string, string>(), pictures: Zippable = {}, listed: string[] = [];
  let pics = 0, tables = 0, breakNext = false;
  /** One automatic style for each look that occurs. */
  const style = (prefix: string, family: string, parent: string, props: string): string => {
    const key = `${family}|${parent}|${props}`;
    let name = named.get(key);
    if (!name) { name = `${prefix}${named.size + 1}`; named.set(key, name); auto.push(`<style:style style:name="${name}" style:family="${family}"${parent ? ` style:parent-style-name="${parent}"` : ''}>${props}</style:style>`); }
    return name;
  };
  const three = (name: string, v: string) => `${name.replace('style:', 'fo:')}="${v}" ${name}-asian="${v}" ${name}-complex="${v}"`;
  const span = (n: PNode, bold: boolean): string => {
    const font = has(n, 'font')?.attrs?.f as keyof typeof FONT | undefined, c = has(n, 'color')?.attrs?.c, back = has(n, 'back')?.attrs?.c, pt = has(n, 'size')?.attrs?.pt;
    const props = [
      has(n, 'strong') || bold ? three('style:font-weight', 'bold') : '', has(n, 'em') ? three('style:font-style', 'italic') : '',
      has(n, 'underline') ? 'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : '',
      has(n, 'strike') ? 'style:text-line-through-style="solid" style:text-line-through-type="single"' : '',
      c ? `fo:color="${c}"` : '', back ? `fo:background-color="${back}"` : '', pt ? three('style:font-size', `${pt}pt`) : '',
      font && FONT[font] ? `style:font-name="${FONT[font]}" style:font-name-complex="${FONT[font]}"` : '',
      has(n, 'sup') ? 'style:text-position="super 58%"' : has(n, 'sub') ? 'style:text-position="sub 58%"' : '',
    ].filter(Boolean).join(' ');
    return props ? style('T', 'text', '', `<style:text-properties ${props}/>`) : '';
  };
  /** Text as the format wants it: more than one space in a row, and a space at the start, are written as signs of their own. */
  const text = (t: string): string => {
    let out = '', i = 0;
    for (const part of t.split(/( +|\t)/)) {
      if (!part) continue;
      if (part === '\t') out += '<text:tab/>';
      else if (part[0] === ' ') { const lead = i === 0; const n = lead ? part.length : part.length - 1; out += `${lead ? '' : ' '}${n ? `<text:s${n > 1 ? ` text:c="${n}"` : ''}/>` : ''}`; }
      else out += esc(part);
      i++;
    }
    return out;
  };
  const one = (n: PNode, bold: boolean): string => {
    if (n.type === 'hard_break') return '<text:line-break/>';
    if (n.type === 'image') {
      const pic = pictureOf(String(n.attrs?.src));
      if (!pic) return '';
      const name = `Pictures/${++pics}.${pic.ext}`;
      pictures[name] = [pic.bytes, { level: 0 }]; listed.push(`<manifest:file-entry manifest:full-path="${name}" manifest:media-type="${pic.mime}"/>`);
      const alt = String(n.attrs?.alt ?? '');
      return `<draw:frame draw:name="Image${pics}" text:anchor-type="as-char" svg:width="${cm(Number(n.attrs?.w))}" svg:height="${cm(Number(n.attrs?.h))}" draw:z-index="${pics}"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad" draw:mime-type="${pic.mime}"/>${alt ? `<svg:title>${esc(alt)}</svg:title>` : ''}</draw:frame>`;
    }
    const s = span(n, bold), t = text(n.text ?? '');
    return s ? `<text:span text:style-name="${s}">${t}</text:span>` : t;
  };
  const inline = (list: PNode[] | undefined, bold: boolean): string => {
    let out = '';
    const all = list ?? [];
    for (let i = 0; i < all.length;) {
      const href = linkHref(has(all[i], 'link')?.attrs?.href);
      if (!href) { out += one(all[i++], bold); continue; }
      let inside = '';
      for (; i < all.length && has(all[i], 'link')?.attrs?.href === href; i++) inside += one(all[i], bold);
      out += `<text:a xlink:type="simple" xlink:href="${esc(href)}" text:style-name="Internet_20_link" text:visited-style-name="Internet_20_link">${inside}</text:a>`;
    }
    return out;
  };
  const para = (n: PNode, bold: boolean): string => {
    const h = n.type === 'heading' ? Number(n.attrs?.level) : 0, parent = h ? `Heading_20_${h}` : 'Standard', a = n.attrs?.align;
    const props = [a ? `fo:text-align="${a === 'right' ? 'end' : a}"` : '', breakNext ? 'fo:break-before="page"' : ''].filter(Boolean).join(' ');
    breakNext = false;
    const name = props ? style('P', 'paragraph', parent, `<style:paragraph-properties ${props}/>`) : parent, tag = h ? 'text:h' : 'text:p';
    return `<${tag} text:style-name="${name}"${h ? ` text:outline-level="${h}"` : ''}>${inline(n.content, bold)}</${tag}>`;
  };
  const list = (n: PNode, bold: boolean): string => {
    const start = n.type === 'ordered_list' ? Number(n.attrs?.start ?? 1) : 1;
    return `<text:list text:style-name="${n.type === 'ordered_list' ? 'LN' : 'LB'}">${(n.content ?? []).map((item, i) => `<text:list-item${i === 0 && start !== 1 ? ` text:start-value="${start}"` : ''}>${(item.content ?? []).map((b) => block(b, bold)).join('')}</text:list-item>`).join('')}</text:list>`;
  };
  const table = (n: PNode): string => {
    const rows = n.content ?? [], cols = (rows[0]?.content ?? []).reduce((s, c) => s + Number(c.attrs?.colspan ?? 1), 0), id = ++tables;
    const px: number[] = [];
    for (const r of rows) { let c = 0; for (const cell of r.content ?? []) { const w = cell.attrs?.colwidth as number[] | null, cs = Number(cell.attrs?.colspan ?? 1); if (w) w.forEach((x, i) => { px[c + i] ??= x; }); c += cs; } }
    let full = true; for (let c = 0; c < cols; c++) if (!px[c]) full = false;
    const sum = px.reduce((a, b) => a + b, 0), k = full ? Math.min(1, PAGE_PX / sum) : 1, w = Array.from({ length: cols }, (_, c) => (full ? px[c] * k : PAGE_PX / cols));
    const tname = style('Tbl', 'table', '', `<style:table-properties style:width="${cm(w.reduce((a, b) => a + b, 0))}" table:align="left"/>`);
    const cname = (head: boolean) => style('Cell', 'table-cell', '', `<style:table-cell-properties fo:padding="0.15cm" fo:border="0.5pt solid #000000"${head ? ' fo:background-color="#f2f2f2"' : ''}/>`);
    let out = `<table:table table:name="Table${id}" table:style-name="${tname}">${w.map((x) => `<table:table-column table:style-name="${style('Col', 'table-column', '', `<style:table-column-properties style:column-width="${cm(x)}"/>`)}"/>`).join('')}`;
    // Which places a cell from a row above reaches into.
    const taken: boolean[][] = [];
    let heads = true, body = '', top = '';
    rows.forEach((r, y) => {
      const cells = [...(r.content ?? [])], head = heads && cells.length > 0 && cells.every((c) => c.type === 'table_header');
      if (!head) heads = false;
      let row = '<table:table-row>';
      for (let c = 0; c < cols; c++) {
        if (taken[y]?.[c]) { row += '<table:covered-table-cell/>'; continue; }
        const cell = cells.shift();
        if (!cell) { row += `<table:table-cell table:style-name="${cname(false)}" office:value-type="string"><text:p text:style-name="Standard"/></table:table-cell>`; continue; }
        const cs = Number(cell.attrs?.colspan ?? 1), rs = Number(cell.attrs?.rowspan ?? 1), th = cell.type === 'table_header';
        for (let yy = y; yy < y + rs; yy++) for (let xx = c; xx < c + cs; xx++) if (yy !== y || xx !== c) (taken[yy] ??= [])[xx] = true;
        row += `<table:table-cell table:style-name="${cname(th)}"${cs > 1 ? ` table:number-columns-spanned="${cs}"` : ''}${rs > 1 ? ` table:number-rows-spanned="${rs}"` : ''} office:value-type="string">${(cell.content ?? []).map((b) => block(b, th)).join('')}</table:table-cell>`;
      }
      row += '</table:table-row>';
      if (head) top += row; else body += row;
    });
    // A table of heading rows only has no body, which the format does not allow.
    if (!body) { body = top; top = ''; }
    return `${out}${top ? `<table:table-header-rows>${top}</table:table-header-rows>` : ''}${body}</table:table>`;
  };
  const block = (n: PNode, bold: boolean): string => {
    if (n.type === 'paragraph' || n.type === 'heading') return para(n, bold);
    if (n.type === 'bullet_list' || n.type === 'ordered_list') return list(n, bold);
    if (n.type === 'page_break') { breakNext = true; return ''; }
    if (n.type === 'table') { const before = breakNext ? para({ type: 'paragraph' }, false) : ''; return `${before}${table(n)}`; }
    return '';
  };
  let body = (p.doc.content ?? []).map((b) => block(b, false)).join('');
  if (breakNext) body += para({ type: 'paragraph' }, false);

  const lvl = (l: number, inner: string, tag: string, attrs: string) => `<text:list-level-style-${tag} text:level="${l + 1}" ${attrs}><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(1.27 + 0.635 * l).toFixed(3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(1.27 + 0.635 * l).toFixed(3)}cm"/></style:list-level-properties>${inner}</text:list-level-style-${tag}>`;
  const nine = (f: (l: number) => string) => Array.from({ length: 9 }, (_, l) => f(l)).join('');
  const lists = `<text:list-style style:name="LB">${nine((l) => lvl(l, '', 'bullet', `text:bullet-char="${['\u2022', '\u25e6', '\u25aa'][l % 3]}"`))}</text:list-style><text:list-style style:name="LN">${nine((l) => lvl(l, '', 'number', `style:num-suffix="." style:num-format="${['1', 'a', 'i'][l % 3]}"`))}</text:list-style>`;
  const heading = (l: number) => `<style:style style:name="Heading_20_${l}" style:display-name="Heading ${l}" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:default-outline-level="${l}" style:class="text"><style:paragraph-properties fo:margin-top="${l === 1 ? '0.56' : '0.42'}cm" fo:margin-bottom="0.21cm" fo:keep-with-next="always"/><style:text-properties ${three('style:font-size', `${HEADING_PT[l]}pt`)} ${three('style:font-weight', 'bold')}/></style:style>`;
  const styles = `${HEAD}<office:document-styles ${NS}>${FACES}<office:styles>`
    + `<style:default-style style:family="paragraph"><style:paragraph-properties style:tab-stop-distance="1.27cm"/><style:text-properties style:font-name="Arial" style:font-name-asian="Arial" style:font-name-complex="Arial" ${three('style:font-size', `${BODY_PT}pt`)} fo:language="en" fo:country="US"/></style:default-style>`
    + '<style:style style:name="Standard" style:family="paragraph" style:class="text"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.282cm" fo:line-height="115%"/></style:style>'
    + heading(1) + heading(2) + heading(3)
    + '<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#0563c1" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>'
    + '</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21.001cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles>'
    + '<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>';
  const content = `${HEAD}<office:document-content ${NS}>${FACES}<office:automatic-styles>${auto.join('')}${lists}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  const meta = `${HEAD}<office:document-meta ${NS}><office:meta><dc:title>${esc(p.name)}</dc:title><dc:date>${new Date(p.at).toISOString().slice(0, 19)}</dc:date></office:meta></office:document-meta>`;
  const manifest = `${HEAD}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${ODT_MIME}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${listed.join('')}</manifest:manifest>`;
  // The name of the format comes first and unpacked: programs know the file by it.
  return zipSync({ mimetype: [strToU8(ODT_MIME), { level: 0 }], 'content.xml': strToU8(content), 'styles.xml': strToU8(styles), 'meta.xml': strToU8(meta), 'META-INF/manifest.xml': strToU8(manifest), ...pictures }, { level: 6 }) as Uint8Array<ArrayBuffer>;
}

// ---------- reading ----------
/** A length of the format (cm, mm, in, pt, px) in pixels. */
function px(v: string | undefined): number {
  const m = /^(-?[\d.]+)(cm|mm|in|pt|px|pc)?$/.exec(v ?? ''); if (!m) return 0;
  const n = Number(m[1]);
  return m[2] === 'cm' ? n / CM : m[2] === 'mm' ? n / CM / 10 : m[2] === 'in' ? n * 96 : m[2] === 'pt' ? n * 96 / 72 : m[2] === 'pc' ? n * 16 : n;
}
function look(tp: El | undefined): Look {
  if (!tp) return {};
  const a = tp.attrs, l: Look = {};
  const w = a['fo:font-weight']; if (w) l.b = w === 'bold' || Number(w) >= 600;
  const s = a['fo:font-style']; if (s) l.i = s === 'italic' || s === 'oblique';
  const u = a['style:text-underline-style']; if (u) l.u = u !== 'none';
  const st = a['style:text-line-through-style'] ?? a['style:text-line-through-type']; if (st) l.strike = st !== 'none';
  if (a['fo:color']) l.color = colour(a['fo:color']);
  if (a['fo:background-color']) l.back = colour(a['fo:background-color']);
  const size = /^([\d.]+)pt$/.exec(a['fo:font-size'] ?? ''); if (size) l.sz = Number(size[1]);
  const f = a['style:font-name'] ?? a['fo:font-family']; if (f) l.font = f;
  const pos = a['style:text-position']; if (pos) l.vert = /^(super|[1-9])/.test(pos) ? 'sup' : /^(sub|-)/.test(pos) ? 'sub' : null;
  return l;
}

export function fromOdt(bytes: Uint8Array): { doc: PNode; lost: Lost } {
  const lost: Lost = new Set();
  const files = unpack(bytes, (n) => /^(content|styles)\.xml$/.test(n) || /^Pictures\/[^/]+\.(png|jpe?g|gif|webp)$/i.test(n) || n === 'mimetype');
  const xml = (name: string): El | undefined => { const f = files[name]; if (!f) return undefined; try { return parseXml(strFromU8(f)); } catch { return undefined; } };
  const content = xml('content.xml'), stylesDoc = xml('styles.xml'), body = kid(kid(content, 'office:body'), 'office:text');
  if (!body) throw new Error(files.mimetype && !strFromU8(files.mimetype).includes('opendocument.text') ? 'This is not a text document.' : 'This is not an OpenDocument text file.');

  const styles = new Map<string, El>(), listStyles = new Map<string, El>();
  let defaults: Look = {};
  for (const group of [kid(stylesDoc, 'office:styles'), kid(stylesDoc, 'office:automatic-styles'), kid(content, 'office:automatic-styles')]) {
    for (const s of kids(group)) {
      if (s.name === 'style:style') styles.set(`${s.attrs['style:family']}|${s.attrs['style:name']}`, s);
      else if (s.name === 'text:list-style') listStyles.set(s.attrs['style:name'], s);
      else if (s.name === 'style:default-style' && s.attrs['style:family'] === 'paragraph') defaults = look(kid(s, 'style:text-properties'));
    }
  }
  const chain = (family: string, name: string | undefined): El[] => { const out: El[] = []; for (let n = 0; name && n < 20; n++) { const s = styles.get(`${family}|${name}`); if (!s) break; out.unshift(s); name = s.attrs['style:parent-style-name']; } return out; };
  const merged = (ls: Look[]): Look => Object.assign({}, ...ls);
  const looks = (els: El[]) => els.map((s) => look(kid(s, 'style:text-properties')));
  const basePt = merged([defaults, ...looks(chain('paragraph', 'Standard'))]).sz ?? 12;
  const paraProp = (els: El[], name: string): string | undefined => [...els].reverse().map((s) => kid(s, 'style:paragraph-properties')?.attrs[name]).find((x) => x !== undefined);

  const picture = (frame: El): PNode | null => {
    const im = kid(frame, 'draw:image');
    if (!im) { lost.add(kid(frame, 'draw:text-box') ? 'text boxes' : 'charts and embedded objects'); return null; }
    const href = im.attrs['xlink:href'], data = kid(im, 'office:binary-data');
    const b = data ? fromB64(textOf(data)) : href ? files[href.replace(/^\.\//, '')] : undefined, src = b && pictureSrc(b);
    if (!src) { lost.add('pictures of a kind that cannot be shown here'); return null; }
    const w = px(frame.attrs['svg:width']) || 300, h = px(frame.attrs['svg:height']) || 200, k = Math.min(1, PAGE_PX / w);
    if (frame.attrs['text:anchor-type'] && frame.attrs['text:anchor-type'] !== 'as-char') lost.add('how text runs around pictures');
    return { type: 'image', attrs: { src, w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)), alt: textOf(kid(frame, 'svg:title') ?? kid(frame, 'svg:desc') ?? { name: '', attrs: {}, kids: [] }) } };
  };
  /** The state of one paragraph while it is read: the format folds spaces together, also over the ends of spans. */
  interface Ctx { space: boolean }
  const inline = (e: El, ls: Look[], href: string | null, c: Ctx, out: PNode[]): void => {
    const marks = marksFor(merged(ls), href, basePt);
    const put = (t: string) => { if (t) out.push({ type: 'text', text: t, ...(marks ? { marks } : {}) }); };
    for (const k of e.kids) {
      if (typeof k === 'string') {
        let t = k.replace(/[ \t\r\n]+/g, ' ');
        if (c.space && t[0] === ' ') t = t.slice(1);
        if (t) { c.space = t.endsWith(' '); put(t); }
        continue;
      }
      switch (k.name) {
        case 'text:s': put(' '.repeat(Math.max(1, Math.min(1000, Number(k.attrs['text:c']) || 1)))); c.space = true; break;
        case 'text:tab': put('\t'); c.space = false; break;
        case 'text:line-break': out.push({ type: 'hard_break' }); c.space = true; break;
        case 'text:span': inline(k, [...ls, ...looks(chain('text', k.attrs['text:style-name']))], href, c, out); break;
        case 'text:a': inline(k, ls, linkHref(k.attrs['xlink:href']) ?? href, c, out); break;
        case 'draw:frame': { const im = picture(k); if (im) { out.push(im); c.space = false; } break; }
        case 'text:note': lost.add('footnotes'); break;
        case 'office:annotation': case 'office:annotation-end': lost.add('comments'); break;
        case 'text:change': case 'text:change-start': case 'text:change-end': case 'text:soft-page-break': case 'text:bookmark': case 'text:bookmark-start': case 'text:bookmark-end': break;
        default: if (k.name.startsWith('text:')) inline(k, ls, href, c, out); else if (k.name.startsWith('draw:')) lost.add('charts and shapes'); break;
      }
    }
  };
  const blocks = (e: El, deep: number, listStyle: string | undefined, level: number): PNode[] => {
    const out: PNode[] = [];
    if (deep > 30) return out;
    for (const k of kids(e)) {
      if (k.name === 'text:p' || k.name === 'text:h') {
        const st = chain('paragraph', k.attrs['text:style-name']);
        const h = k.name === 'text:h' ? Math.max(1, Math.min(3, Number(k.attrs['text:outline-level']) || 1)) : 0;
        const inner: PNode[] = [];
        inline(k, h ? [] : [defaults, ...looks(st)], null, { space: true }, inner);
        const a = paraProp(st, 'fo:text-align'), align = a === 'center' ? 'center' : a === 'end' || a === 'right' ? 'right' : a === 'justify' ? 'justify' : undefined;
        const own = styles.get(`paragraph|${k.attrs['text:style-name']}`);
        if (out.length && (kid(own, 'style:paragraph-properties')?.attrs['fo:break-before'] === 'page' || own?.attrs['style:master-page-name'])) out.push({ type: 'page_break' });
        else if (!out.length && deep === 0 && kid(own, 'style:paragraph-properties')?.attrs['fo:break-before'] === 'page') out.push({ type: 'page_break' });
        out.push(h ? { type: 'heading', attrs: { level: h, align }, content: inner } : { type: 'paragraph', attrs: { align }, content: inner });
        if (kid(own, 'style:paragraph-properties')?.attrs['fo:break-after'] === 'page') out.push({ type: 'page_break' });
      } else if (k.name === 'text:list') {
        // One list of the file can be several here: an item may name a style of its own, and LibreOffice writes a
        // list inside an item of another list as an item with no text, which belongs to the item before it.
        let now: { node: PNode; style: string | undefined } | null = null;
        for (const item of kids(k)) {
          if (item.name !== 'text:list-item' && item.name !== 'text:list-header') continue;
          const name = item.attrs['text:style-override'] ?? k.attrs['text:style-name'] ?? listStyle;
          const inner = blocks(item, deep + 1, name, level + 1);
          const before = now?.node ?? out[out.length - 1], host = before && (before.type === 'bullet_list' || before.type === 'ordered_list') ? before.content![before.content!.length - 1] : undefined;
          if (inner.length && host && inner.every((x) => x.type === 'bullet_list' || x.type === 'ordered_list')) { host.content!.push(...inner); continue; }
          if (!now || now.style !== name) {
            const l: El | undefined = kids(listStyles.get(name ?? '')).find((x) => x.attrs['text:level'] === String(level + 1));
            const ordered: boolean = l?.name === 'text:list-level-style-number' && (l.attrs['style:num-format'] ?? '1') !== '';
            const start: number = Number(item.attrs['text:start-value']) || Number(l?.attrs['text:start-value']) || 1;
            now = { node: ordered ? { type: 'ordered_list', attrs: { start }, content: [] } : { type: 'bullet_list', content: [] }, style: name };
            out.push(now.node);
          }
          now.node.content!.push({ type: 'list_item', content: inner });
        }
      } else if (k.name === 'table:table') { const t = table(k, deep); if (t) out.push(t); }
      else if (k.name === 'text:section' || k.name === 'text:index-body' || k.name === 'text:table-of-content' || k.name === 'text:alphabetical-index' || k.name === 'text:illustration-index' || k.name === 'text:bibliography' || k.name === 'text:user-index') out.push(...blocks(k, deep + 1, listStyle, level));
      else if (k.name === 'draw:frame') { const im = picture(k); if (im) out.push({ type: 'paragraph', content: [im] }); }
      else if (k.name === 'text:tracked-changes') lost.add('tracked changes (taken as accepted)');
    }
    return out;
  };
  const table = (t: El, deep: number): PNode | null => {
    const widths: number[] = [];
    const cols = (e: El) => { for (const c of kids(e)) { if (c.name === 'table:table-column') { const w = px(kid(styles.get(`table-column|${c.attrs['table:style-name']}`), 'style:table-column-properties')?.attrs['style:column-width']); for (let i = 0; i < Math.min(63, Number(c.attrs['table:number-columns-repeated']) || 1); i++) widths.push(w); } else if (c.name === 'table:table-columns' || c.name === 'table:table-header-columns' || c.name === 'table:table-column-group') cols(c); } };
    cols(t);
    const sum = widths.reduce((a, b) => a + b, 0), wpx = widths.length && widths.every((w) => w > 0) && widths.some((w) => Math.abs(w - widths[0]) > 2) ? widths.map((w) => Math.max(30, Math.round(w * Math.min(1, PAGE_PX / sum)))) : null;
    const rows: PNode[] = [];
    const walk = (e: El, head: boolean) => {
      for (const r of kids(e)) {
        if (r.name === 'table:table-header-rows') walk(r, true);
        else if (r.name === 'table:table-rows' || r.name === 'table:table-row-group') walk(r, head);
        else if (r.name === 'table:table-row' && rows.length < 500) {
          const cells: PNode[] = [];
          let c = 0;
          for (const cell of kids(r)) {
            const rep = Math.min(63, Number(cell.attrs['table:number-columns-repeated']) || 1);
            if (cell.name === 'table:covered-table-cell') { c += rep; continue; }
            if (cell.name !== 'table:table-cell') continue;
            for (let i = 0; i < rep && c < 63; i++) {
              const cs = Math.max(1, Math.min(63 - c, Number(cell.attrs['table:number-columns-spanned']) || 1)), rs = Math.max(1, Math.min(500, Number(cell.attrs['table:number-rows-spanned']) || 1));
              let inner = blocks(cell, deep + 1, undefined, 0);
              if (head) inner = unbold(inner);
              const w = wpx ? wpx.slice(c, c + cs) : null;
              cells.push({ type: head ? 'table_header' : 'table_cell', attrs: { colspan: cs, rowspan: rs, colwidth: w && w.length === cs ? w : null }, content: inner.length ? inner : [{ type: 'paragraph' }] });
              c += cs;
            }
          }
          if (cells.length) rows.push({ type: 'table_row', content: cells });
        }
      }
    };
    walk(t, false);
    rows.forEach((r, i) => r.content!.forEach((cell) => { cell.attrs!.rowspan = Math.min(cell.attrs!.rowspan as number, rows.length - i); }));
    return rows.length ? { type: 'table', content: rows } : null;
  };
  const unbold = (list: PNode[]): PNode[] => list.map((n) => ({ ...n, ...(n.marks ? { marks: n.marks.filter((m) => m.type !== 'strong') } : {}), ...(n.content ? { content: unbold(n.content) } : {}) }));

  for (const m of kids(kid(stylesDoc, 'office:master-styles'), 'style:master-page')) for (const part of ['style:header', 'style:footer', 'style:header-first', 'style:footer-first']) { const e = kid(m, part); if (e && textOf(e).trim()) lost.add('headers and footers'); }
  if (find(kid(stylesDoc, 'office:automatic-styles'), 'style:columns')?.attrs['fo:column-count'] && Number(find(kid(stylesDoc, 'office:automatic-styles'), 'style:columns')!.attrs['fo:column-count']) > 1) lost.add('columns of text');
  const out = blocks(body, 0, undefined, 0);
  return { doc: { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }, lost };
}
