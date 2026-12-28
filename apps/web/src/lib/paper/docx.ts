// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { BODY_PT, HEADING_PT, colour, linkHref, marksFor, pictureOf, pictureSrc, type Look, type Lost, type PNode, type Paper } from './model';
import { esc, find, kid, kids, parseXml, textOf, type El } from './xml';

/**
 * Word files (.docx), written and read here on the device.
 *
 * Written: paragraphs and headings with their alignment, the looks of text, links, lists inside lists, tables with
 * joined cells, pictures, page breaks, on A4 with margins of 2 cm.
 * Read: the same. Everything else a Word file can hold is left out, and `lost` names what the person would miss:
 * headers and footers, footnotes, comments, text boxes, charts. Tracked changes are taken as accepted. Fonts become
 * one of three kinds of letters; spacing, indents and the page layout are not kept.
 */
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** The text width of the page here and in the files: A4 less 2 cm on each side, in pixels and in twentieths of a point. */
export const PAGE_PX = 642, PAGE_TW = 9638;
const EMU = 9525, UNPACKED_MAX = 80_000_000;

const FONT = { serif: 'Times New Roman', mono: 'Courier New' } as const;
const has = (n: PNode, type: string) => n.marks?.find((m) => m.type === type);

// ---------- writing ----------
export function toDocx(p: Paper): Uint8Array<ArrayBuffer> {
  const rels: string[] = [], media: Zippable = {}, nums: string[] = [];
  let rid = 10, pic = 0, numId = 1, breakNext = false;
  const rel = (type: string, target: string, outside = false) => { const id = `rId${++rid}`; rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${esc(target)}"${outside ? ' TargetMode="External"' : ''}/>`); return id; };

  const rPr = (n: PNode, o: { bold?: boolean; link?: boolean }): string => {
    const font = has(n, 'font')?.attrs?.f as keyof typeof FONT | undefined, c = has(n, 'color')?.attrs?.c as string | undefined, back = has(n, 'back')?.attrs?.c as string | undefined, pt = has(n, 'size')?.attrs?.pt as number | undefined;
    const s = (o.link ? '<w:rStyle w:val="Hyperlink"/>' : '')
      + (font && FONT[font] ? `<w:rFonts w:ascii="${FONT[font]}" w:hAnsi="${FONT[font]}" w:cs="${FONT[font]}"/>` : '')
      + (has(n, 'strong') || o.bold ? '<w:b/><w:bCs/>' : '') + (has(n, 'em') ? '<w:i/><w:iCs/>' : '') + (has(n, 'strike') ? '<w:strike/>' : '')
      + (c ? `<w:color w:val="${c.slice(1).toUpperCase()}"/>` : '') + (pt ? `<w:sz w:val="${Math.round(pt * 2)}"/><w:szCs w:val="${Math.round(pt * 2)}"/>` : '')
      + (has(n, 'underline') ? '<w:u w:val="single"/>' : '') + (back ? `<w:shd w:val="clear" w:color="auto" w:fill="${back.slice(1).toUpperCase()}"/>` : '')
      + (has(n, 'sup') ? '<w:vertAlign w:val="superscript"/>' : has(n, 'sub') ? '<w:vertAlign w:val="subscript"/>' : '');
    return s ? `<w:rPr>${s}</w:rPr>` : '';
  };
  const run = (n: PNode, o: { bold?: boolean; link?: boolean }): string => {
    if (n.type === 'hard_break') return '<w:r><w:br/></w:r>';
    if (n.type === 'image') {
      const p = pictureOf(String(n.attrs?.src));
      if (!p) return '';
      const name = `image${++pic}.${p.ext}`, id = rel('image', `media/${name}`), cx = Math.round(Number(n.attrs?.w) * EMU), cy = Math.round(Number(n.attrs?.h) * EMU), alt = esc(String(n.attrs?.alt ?? ''));
      media[`word/media/${name}`] = [p.bytes, { level: 0 }];
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pic}" name="Picture ${pic}" descr="${alt}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${pic}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    const pr = rPr(n, o);
    return (n.text ?? '').split('\t').map((t, i) => `${i ? `<w:r>${pr}<w:tab/></w:r>` : ''}${t ? `<w:r>${pr}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>` : ''}`).join('');
  };
  const runs = (list: PNode[] | undefined, bold: boolean): string => {
    let out = '';
    const all = list ?? [];
    for (let i = 0; i < all.length;) {
      const href = linkHref(has(all[i], 'link')?.attrs?.href);
      if (!href) { out += run(all[i++], { bold }); continue; }
      let inside = '';
      for (; i < all.length && has(all[i], 'link')?.attrs?.href === href; i++) inside += run(all[i], { bold, link: true });
      out += `<w:hyperlink r:id="${rel('hyperlink', href, true)}" w:history="1">${inside}</w:hyperlink>`;
    }
    return out;
  };
  interface In { num?: { id: number; lvl: number }; indent?: number; bold?: boolean }
  const para = (n: PNode, o: In): string => {
    const jc = n.attrs?.align === 'justify' ? 'both' : n.attrs?.align;
    const pr = (n.type === 'heading' ? `<w:pStyle w:val="Heading${n.attrs?.level}"/>` : o.num ? '<w:pStyle w:val="ListParagraph"/>' : '')
      + (breakNext ? '<w:pageBreakBefore/>' : '')
      + (o.num ? `<w:numPr><w:ilvl w:val="${o.num.lvl}"/><w:numId w:val="${o.num.id}"/></w:numPr>` : '')
      + (o.indent ? `<w:ind w:left="${o.indent}"/>` : '') + (jc ? `<w:jc w:val="${jc}"/>` : '');
    breakNext = false;
    return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${runs(n.content, !!o.bold)}</w:p>`;
  };
  const list = (n: PNode, lvl: number, bold: boolean): string => {
    const l = Math.min(lvl, 8);
    let id = 1;
    if (n.type === 'ordered_list') { id = ++numId; nums.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="${Number(n.attrs?.start ?? 1)}"/></w:lvlOverride></w:num>`); }
    let out = '';
    for (const item of n.content ?? []) {
      let first = true;
      for (const b of item.content ?? []) {
        if (b.type === 'paragraph' && first) out += para(b, { num: { id, lvl: l }, bold });
        else out += block(b, { indent: 720 * (l + 1), bold }, lvl + 1);
        first = false;
      }
    }
    return out;
  };
  const table = (n: PNode): string => {
    const rows = n.content ?? [], cols = (rows[0]?.content ?? []).reduce((s, c) => s + Number(c.attrs?.colspan ?? 1), 0);
    // The widths the person pulled, where every column has one; else all the same.
    const px: number[] = [];
    for (const r of rows) { let c = 0; for (const cell of r.content ?? []) { const w = cell.attrs?.colwidth as number[] | null, cs = Number(cell.attrs?.colspan ?? 1); if (w) w.forEach((x, i) => { px[c + i] ??= x; }); c += cs; } }
    let full = true; for (let c = 0; c < cols; c++) if (!px[c]) full = false;
    const sum = px.reduce((a, b) => a + b, 0), tw = Array.from({ length: cols }, (_, c) => (full ? Math.round(px[c] * Math.min(15, PAGE_TW / sum)) : Math.floor(PAGE_TW / cols)));
    const width = (c: number, span: number) => tw.slice(c, c + span).reduce((a, b) => a + b, 0);
    // Cells that reach down from a row above: how many rows more, and how wide.
    const down: ({ left: number; span: number } | undefined)[] = [];
    let out = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${full ? tw.reduce((a, b) => a + b, 0) : 5000}" w:type="${full ? 'dxa' : 'pct'}"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${tw.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
    for (const r of rows) {
      const cells = [...(r.content ?? [])], head = cells.length > 0 && cells.every((c) => c.type === 'table_header');
      out += `<w:tr>${head ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}`;
      for (let c = 0; c < cols;) {
        const d = down[c];
        if (d && d.left > 0) { out += `<w:tc><w:tcPr><w:tcW w:w="${width(c, d.span)}" w:type="dxa"/>${d.span > 1 ? `<w:gridSpan w:val="${d.span}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`; d.left--; c += d.span; continue; }
        const cell = cells.shift();
        if (!cell) { out += `<w:tc><w:tcPr><w:tcW w:w="${width(c, 1)}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`; c++; continue; }
        const span = Number(cell.attrs?.colspan ?? 1), rs = Number(cell.attrs?.rowspan ?? 1), th = cell.type === 'table_header';
        down[c] = rs > 1 ? { left: rs - 1, span } : undefined;
        const inside = (cell.content ?? []).map((b) => block(b, { bold: th }, 0)).join('');
        out += `<w:tc><w:tcPr><w:tcW w:w="${width(c, span)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${rs > 1 ? '<w:vMerge w:val="restart"/>' : ''}${th ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}</w:tcPr>${inside}${inside.endsWith('</w:p>') ? '' : '<w:p/>'}</w:tc>`;
        c += span;
      }
      out += '</w:tr>';
    }
    return `${out}</w:tbl>`;
  };
  const block = (n: PNode, o: In, lvl: number): string => {
    if (n.type === 'paragraph' || n.type === 'heading') return para(n, o);
    if (n.type === 'bullet_list' || n.type === 'ordered_list') return list(n, lvl, !!o.bold);
    if (n.type === 'page_break') { breakNext = true; return ''; }
    // A table cannot carry the break itself: a paragraph of its own does.
    if (n.type === 'table') { const before = breakNext ? para({ type: 'paragraph' }, {}) : ''; return `${before}${table(n)}`; }
    return '';
  };
  let body = '';
  const top = p.doc.content ?? [];
  top.forEach((b, i) => { body += block(b, {}, 0); if (b.type === 'table' && top[i + 1]?.type === 'table') body += '<w:p/>'; });
  if (breakNext) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const heading = (l: number) => `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${l === 1 ? 320 : 240}" w:after="120"/><w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${HEADING_PT[l] * 2}"/><w:szCs w:val="${HEADING_PT[l] * 2}"/></w:rPr></w:style>`;
  const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="${BODY_PT * 2}"/><w:szCs w:val="${BODY_PT * 2}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + heading(1) + heading(2) + heading(3)
    + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>'
    + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
    + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr></w:style>'
    + '</w:styles>';
  const level = (l: number, fmt: string, text: string) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  const nine = (f: (l: number) => string) => Array.from({ length: 9 }, (_, l) => f(l)).join('');
  const numbering = `${HEAD}<w:numbering ${NS}>`
    + `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${nine((l) => level(l, 'bullet', ['\u2022', '\u25e6', '\u25aa'][l % 3]))}</w:abstractNum>`
    + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${nine((l) => level(l, ['decimal', 'lowerLetter', 'lowerRoman'][l % 3], `%${l + 1}.`))}</w:abstractNum>`
    + `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${nums.join('')}</w:numbering>`;
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const kinds = new Set(Object.keys(media).map((k) => k.slice(k.lastIndexOf('.') + 1)));
  const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...kinds].map((k) => `<Default Extension="${k}" ContentType="${MIME[k]}"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'docProps/core.xml': strToU8(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(p.name)}</dc:title><dcterms:modified xsi:type="dcterms:W3CDTF">${new Date(p.at).toISOString().slice(0, 19)}Z</dcterms:modified></cp:coreProperties>`),
    'word/document.xml': strToU8(`${HEAD}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`),
    'word/styles.xml': strToU8(styles),
    'word/numbering.xml': strToU8(numbering),
    'word/_rels/document.xml.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`),
    ...media,
  };
  return zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>;
}

// ---------- reading ----------
/** The files of a packed document that are read, each no larger than it says and all together within a limit. */
export function unpack(bytes: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  return unzipSync(bytes, { filter: (f) => { if (!wanted(f.name) || f.originalSize > UNPACKED_MAX) return false; total += f.originalSize; if (total > UNPACKED_MAX) throw new Error('This file is too large when unpacked.'); return true; } });
}

const HIGHLIGHT: Record<string, string> = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' };
const on = (e: El | undefined): boolean | undefined => (e ? !/^(0|false|off)$/.test(e.attrs['w:val'] ?? '') : undefined);
const val = (e: El | undefined) => e?.attrs['w:val'];
function look(rPr: El | undefined): Look {
  if (!rPr) return {};
  const l: Look = {};
  const b = on(kid(rPr, 'w:b')), i = on(kid(rPr, 'w:i')), s = on(kid(rPr, 'w:strike')) ?? on(kid(rPr, 'w:dstrike')), u = kid(rPr, 'w:u');
  if (b !== undefined) l.b = b; if (i !== undefined) l.i = i; if (s !== undefined) l.strike = s;
  if (u) l.u = (val(u) ?? 'single') !== 'none';
  const c = kid(rPr, 'w:color'); if (c) l.color = colour(val(c));
  const hi = kid(rPr, 'w:highlight'), shd = kid(rPr, 'w:shd');
  if (hi) l.back = HIGHLIGHT[val(hi) ?? ''] ?? null; else if (shd) l.back = colour(shd.attrs['w:fill']);
  const sz = Number(val(kid(rPr, 'w:sz'))); if (sz > 0) l.sz = sz / 2;
  const f = kid(rPr, 'w:rFonts'); if (f && (f.attrs['w:ascii'] || f.attrs['w:hAnsi'])) l.font = f.attrs['w:ascii'] || f.attrs['w:hAnsi'];
  const v = val(kid(rPr, 'w:vertAlign')); if (v) l.vert = v === 'superscript' ? 'sup' : v === 'subscript' ? 'sub' : null;
  return l;
}

export function fromDocx(bytes: Uint8Array): { doc: PNode; lost: Lost } {
  const lost: Lost = new Set();
  const files = unpack(bytes, (n) => /\.(xml|rels|png|jpe?g|gif|webp)$/i.test(n) && !/^(customXml|docProps)\//.test(n));
  const xml = (name: string): El | undefined => { const f = files[name]; if (!f) return undefined; try { return parseXml(strFromU8(f)); } catch { return undefined; } };
  // Where the text is: the package says so, and nearly always it is word/document.xml.
  const main = kids(xml('_rels/.rels')).find((r) => /\/officeDocument$/.test(r.attrs.Type ?? ''))?.attrs.Target?.replace(/^\//, '') ?? 'word/document.xml';
  const dir = main.includes('/') ? main.slice(0, main.lastIndexOf('/') + 1) : '', file = main.slice(dir.length);
  const root = xml(main), body = kid(root, 'w:body');
  if (!body) throw new Error('This is not a Word document.');
  const targets = new Map<string, { target: string; outside: boolean }>();
  for (const r of kids(xml(`${dir}_rels/${file}.rels`))) targets.set(r.attrs.Id, { target: r.attrs.Target ?? '', outside: r.attrs.TargetMode === 'External' });
  const part = (t: string) => (t.startsWith('/') ? t.slice(1) : `${dir}${t}`.replace(/[^/]+\/\.\.\//g, ''));

  // Styles: what a paragraph or a run gets from its style and the styles that one is built on.
  const styleEls = new Map<string, El>(), stylesRoot = xml(`${dir}styles.xml`);
  let normal: string | undefined;
  for (const s of kids(stylesRoot, 'w:style')) { styleEls.set(s.attrs['w:styleId'], s); if (s.attrs['w:type'] === 'paragraph' && /^(1|true|on)$/.test(s.attrs['w:default'] ?? '')) normal = s.attrs['w:styleId']; }
  const chain = (id: string | undefined): El[] => { const out: El[] = []; for (let n = 0; id && n < 20; n++) { const s = styleEls.get(id); if (!s) break; out.unshift(s); id = val(kid(s, 'w:basedOn')); } return out; };
  const merged = (ls: Look[]): Look => Object.assign({}, ...ls);
  const defaults = look(kid(kid(kid(stylesRoot, 'w:docDefaults'), 'w:rPrDefault'), 'w:rPr'));
  const base = merged([defaults, ...chain(normal).map((s) => look(kid(s, 'w:rPr')))]);
  const basePt = base.sz ?? 10;
  const headingOf = (pPr: El | undefined, styles: El[]): number => {
    for (const s of [...styles].reverse()) {
      const name = val(kid(s, 'w:name')) ?? '', m = /^heading ([1-9])$/i.exec(name) ?? /^Heading([1-9])$/.exec(s.attrs['w:styleId'] ?? '');
      if (m) return Math.min(3, Number(m[1]));
      if (/^title$/i.test(name)) return 1;
    }
    const o = val(kid(pPr, 'w:outlineLvl')) ?? [...styles].reverse().map((s) => val(kid(kid(s, 'w:pPr'), 'w:outlineLvl'))).find((x) => x !== undefined);
    return o !== undefined && Number(o) >= 0 && Number(o) < 9 ? Math.min(3, Number(o) + 1) : 0;
  };

  // Lists: which number format and start each level of each list has.
  const abstract = new Map<string, El>(), numOf = new Map<string, El>(), numRoot = xml(`${dir}numbering.xml`);
  for (const a of kids(numRoot, 'w:abstractNum')) abstract.set(a.attrs['w:abstractNumId'], a);
  for (const n of kids(numRoot, 'w:num')) numOf.set(n.attrs['w:numId'], n);
  /** `list` names the list a numbered paragraph belongs to: programs give every restart, and some every item, a number of its own, and the form behind them is what they share. */
  const listKind = (numId: string, lvl: number): { ordered: boolean; start: number; list: string } | null => {
    const num = numOf.get(numId); if (!num) return null;
    const over = kids(num, 'w:lvlOverride').find((o) => o.attrs['w:ilvl'] === String(lvl)), form = val(kid(num, 'w:abstractNumId')) ?? '';
    const l = kid(over, 'w:lvl') ?? kids(abstract.get(form), 'w:lvl').find((x) => x.attrs['w:ilvl'] === String(lvl));
    const fmt = val(kid(l, 'w:numFmt')) ?? 'decimal';
    if (fmt === 'none') return null;
    return { ordered: fmt !== 'bullet', start: Number(val(kid(over, 'w:startOverride')) ?? val(kid(l, 'w:start')) ?? 1) || 1, list: form };
  };

  const image = (rid: string | undefined, sized: El | undefined): PNode | null => {
    const t = rid ? targets.get(rid) : undefined, data = t && !t.outside ? files[part(t.target)] : undefined, src = data && pictureSrc(data);
    if (!src) { lost.add('pictures of a kind that cannot be shown here'); return null; }
    const ext = find(sized, 'wp:extent') ?? find(sized, 'a:ext');
    const w = Math.round(Number(ext?.attrs.cx) / EMU) || 300, h = Math.round(Number(ext?.attrs.cy) / EMU) || 200, k = Math.min(1, PAGE_PX / w);
    return { type: 'image', attrs: { src, w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)), alt: find(sized, 'wp:docPr')?.attrs.descr || find(sized, 'wp:docPr')?.attrs.title || '' } };
  };
  const drawing = (d: El): PNode | null => {
    if (find(d, 'wp:anchor')) lost.add('how text runs around pictures');
    const blip = find(d, 'a:blip');
    if (!blip) { lost.add('charts and shapes'); return null; }
    return image(blip.attrs['r:embed'], d);
  };

  interface Ctx { styleLooks: Look[]; heading: boolean }
  const inline = (e: El, c: Ctx, href: string | null, out: PNode[]): void => {
    for (const k of kids(e)) {
      switch (k.name) {
        case 'w:r': {
          const rPr = kid(k, 'w:rPr'), l = merged([...c.styleLooks, ...(c.heading ? [] : chain(val(kid(rPr, 'w:rStyle'))).map((s) => look(kid(s, 'w:rPr')))), look(rPr)]), marks = marksFor(l, href, basePt);
          const text = (t: string) => { if (t) out.push({ type: 'text', text: t, ...(marks ? { marks } : {}) }); };
          for (const x of kids(k)) {
            if (x.name === 'w:t') text(textOf(x));
            else if (x.name === 'w:tab') text('\t');
            else if (x.name === 'w:noBreakHyphen') text('\u2011');
            else if (x.name === 'w:br' || x.name === 'w:cr') {
              if (x.attrs['w:type'] === 'page') out.push({ type: 'page_break' }); else if (x.attrs['w:type'] !== 'column') out.push({ type: 'hard_break' });
            } else if (x.name === 'w:drawing') { const im = drawing(x); if (im) out.push(im); }
            else if (x.name === 'w:pict' || x.name === 'w:object') { const d = find(x, 'v:imagedata'); const im = d ? image(d.attrs['r:id'], undefined) : (lost.add('text boxes and embedded objects'), null); if (im) out.push(im); }
            else if (x.name === 'w:footnoteReference' || x.name === 'w:endnoteReference') lost.add('footnotes');
            else if (x.name === 'w:commentReference') lost.add('comments');
            else if (x.name === 'mc:AlternateContent') { const d = find(kid(x, 'mc:Choice'), 'w:drawing'), im = d && find(d, 'pic:pic') ? drawing(d) : (lost.add('text boxes and shapes'), null); if (im) out.push(im); }
          }
          break;
        }
        case 'w:hyperlink': { const t = targets.get(k.attrs['r:id'] ?? ''); inline(k, c, (t?.outside ? linkHref(t.target) : null) ?? href, out); break; }
        case 'w:ins': case 'w:moveTo': lost.add('tracked changes (taken as accepted)'); inline(k, c, href, out); break;
        case 'w:del': case 'w:moveFrom': lost.add('tracked changes (taken as accepted)'); break;
        case 'w:smartTag': case 'w:fldSimple': case 'w:customXml': case 'w:bdo': case 'w:dir': inline(k, c, href, out); break;
        case 'w:sdt': { const sc = kid(k, 'w:sdtContent'); if (sc) inline(sc, c, href, out); break; }
        default: break;
      }
    }
  };

  /** The number each numbered list has reached, for one that goes on after other text. */
  const counted = new Map<string, number>();
  const blocks = (e: El, deep: number): PNode[] => {
    const out: PNode[] = [];
    let open: { node: PNode; ordered: boolean; numId: string }[] = [];
    for (const k of kids(e)) {
      if (k.name === 'w:sdt' || k.name === 'w:customXml' || k.name === 'w:ins' || k.name === 'w:moveTo') { const inner = k.name === 'w:sdt' ? kid(k, 'w:sdtContent') : k; if (inner) out.push(...blocks(inner, deep + 1)); open = []; continue; }
      if (k.name === 'w:tbl') { open = []; if (deep < 12) { const t = table(k, deep); if (t) out.push(t); } continue; }
      if (k.name !== 'w:p') continue;
      const pPr = kid(k, 'w:pPr'), styles = chain(val(kid(pPr, 'w:pStyle')) ?? normal), level = headingOf(pPr, styles);
      const c: Ctx = { styleLooks: level ? [] : [defaults, ...styles.map((s) => look(kid(s, 'w:rPr')))], heading: !!level };
      const content: PNode[] = [];
      inline(k, c, null, content);
      const jcOf = (p: El | undefined) => val(kid(p, 'w:jc')), jc = jcOf(pPr) ?? [...styles].reverse().map((s) => jcOf(kid(s, 'w:pPr'))).find(Boolean);
      const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'justify' : undefined;
      // A page break inside a paragraph parts it in two.
      const pieces: PNode[][] = [[]];
      for (const n of content) if (n.type === 'page_break') pieces.push([]); else pieces[pieces.length - 1].push(n);
      if (on(kid(pPr, 'w:pageBreakBefore'))) pieces.unshift([]);
      const numPr = kid(pPr, 'w:numPr') ?? [...styles].reverse().map((s) => kid(kid(s, 'w:pPr'), 'w:numPr')).find(Boolean);
      const numId = val(kid(numPr, 'w:numId')) ?? '0', kind = !level && numId !== '0' ? listKind(numId, Number(val(kid(numPr, 'w:ilvl')) ?? 0)) : null;
      pieces.forEach((piece, i) => {
        if (i > 0) { out.push({ type: 'page_break' }); open = []; }
        // Nothing before the break, or nothing after it: no empty paragraph for that.
        if (!piece.length && pieces.length > 1 && (i === 0 || i === pieces.length - 1) && !(i === pieces.length - 1 && pieces.slice(0, -1).every((x) => !x.length))) return;
        const node: PNode = level ? { type: 'heading', attrs: { level, align }, content: piece } : { type: 'paragraph', attrs: { align }, content: piece };
        if (!kind) { open = []; out.push(node); return; }
        const lvl = Math.min(Number(val(kid(numPr, 'w:ilvl')) ?? 0) || 0, open.length, 8);
        open.length = Math.min(open.length, lvl + 1);
        if (open.length === lvl + 1 && (open[lvl].ordered !== kind.ordered || (lvl === 0 && open[lvl].numId !== kind.list))) open.length = lvl;
        if (open.length === lvl) {
          const had = lvl === 0 && kind.ordered ? counted.get(numId) ?? 0 : 0;
          const l: PNode = kind.ordered ? { type: 'ordered_list', attrs: { start: had ? had + 1 : kind.start }, content: [] } : { type: 'bullet_list', content: [] };
          if (lvl === 0) out.push(l); else { const items = open[lvl - 1].node.content!; items[items.length - 1].content!.push(l); }
          open.push({ node: l, ordered: kind.ordered, numId: kind.list });
        }
        open[lvl].node.content!.push({ type: 'list_item', content: [node] });
        if (lvl === 0 && kind.ordered) counted.set(numId, (open[0].node.attrs!.start as number) + open[0].node.content!.length - 1);
      });
    }
    return out;
  };
  const table = (t: El, deep: number): PNode | null => {
    const grid = kids(kid(t, 'w:tblGrid'), 'w:gridCol').map((g) => Number(g.attrs['w:w']) || 0), sum = grid.reduce((a, b) => a + b, 0);
    // Columns that are all equally wide are what a table has by itself: no widths are kept for them.
    const px = grid.length && grid.every((w) => w > 0) && grid.some((w) => Math.abs(w - grid[0]) > 30) ? grid.map((w) => Math.max(30, Math.round(w * Math.min(1 / 15, PAGE_PX / sum)))) : null;
    const rows: PNode[] = [], above: (PNode | undefined)[] = [];
    for (const tr of kids(t).flatMap((x) => (x.name === 'w:tr' ? [x] : x.name === 'w:sdt' ? kids(kid(x, 'w:sdtContent'), 'w:tr') : []))) {
      const trPr = kid(tr, 'w:trPr'), head = !!on(kid(trPr, 'w:tblHeader')), cells: PNode[] = [];
      let c = 0;
      const empty = (n: number) => { for (let i = 0; i < n && c < 63; i++) { const cell: PNode = { type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: px?.[c] ? [px[c]] : null }, content: [{ type: 'paragraph' }] }; cells.push(cell); above[c++] = cell; } };
      empty(Number(val(kid(trPr, 'w:gridBefore'))) || 0);
      for (const tc of kids(tr).flatMap((x) => (x.name === 'w:tc' ? [x] : x.name === 'w:sdt' ? kids(kid(x, 'w:sdtContent'), 'w:tc') : []))) {
        const tcPr = kid(tc, 'w:tcPr'), span = Math.max(1, Math.min(63 - c, Number(val(kid(tcPr, 'w:gridSpan'))) || 1)), vm = kid(tcPr, 'w:vMerge');
        if (span < 1) break;
        if (vm && (val(vm) ?? 'continue') !== 'restart' && above[c]) { (above[c]!.attrs!.rowspan as number)++; c += span; continue; }
        let content = blocks(tc, deep + 1);
        if (head) content = unbold(content);
        const w = px ? px.slice(c, c + span) : null;
        const cell: PNode = { type: head ? 'table_header' : 'table_cell', attrs: { colspan: span, rowspan: 1, colwidth: w && w.length === span ? w : null }, content: content.length ? content : [{ type: 'paragraph' }] };
        cells.push(cell);
        for (let i = 0; i < span; i++) above[c + i] = i === 0 ? cell : undefined;
        c += span;
      }
      empty(Number(val(kid(trPr, 'w:gridAfter'))) || 0);
      if (cells.length) rows.push({ type: 'table_row', content: cells });
      // A row of joined cells only: its cells belong to the rows above and it holds none of its own.
    }
    // A cell may not reach below the last row.
    rows.forEach((r, i) => r.content!.forEach((cell) => { cell.attrs!.rowspan = Math.min(cell.attrs!.rowspan as number, rows.length - i); }));
    return rows.length ? { type: 'table', content: rows } : null;
  };
  /** The heading row of a table is bold by itself here. */
  const unbold = (list: PNode[]): PNode[] => list.map((n) => ({ ...n, ...(n.marks ? { marks: n.marks.filter((m) => m.type !== 'strong') } : {}), ...(n.content ? { content: unbold(n.content) } : {}) }));

  const names = Object.keys(files);
  const words = (re: RegExp) => names.some((n) => re.test(n) && /<w:t[ >]/.test(strFromU8(files[n])));
  if (words(/^word\/(header|footer)\d*\.xml$/)) lost.add('headers and footers');
  if (names.some((n) => /^word\/comments\.xml$/.test(n))) lost.add('comments');
  if (Number(kid(find(body, 'w:sectPr'), 'w:cols')?.attrs['w:num']) > 1) lost.add('columns of text');
  const content = blocks(body, 0);
  return { doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }, lost };
}
