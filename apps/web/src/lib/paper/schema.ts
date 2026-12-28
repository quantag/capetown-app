// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Schema, type DOMOutputSpec, type MarkSpec, type Node, type NodeSpec } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';
import { ALIGNS, colour, fontKind, imageSrc, linkHref, sizePt, type Align } from './model';

/**
 * What the editor (ProseMirror) lets a document be: exactly the tree of ./model.ts. Whatever is pasted or dropped in
 * from another program or a web page goes through the rules here, so only these blocks and looks come in: no scripts,
 * no frames, no pictures that would be fetched from somewhere (a picture is taken only when it carries its own data).
 */
const alignOf = (dom: HTMLElement): Align | null => { const a = dom.style.textAlign || dom.getAttribute('align') || ''; return a === 'end' ? 'right' : ALIGNS.includes(a as Align) ? a as Align : null; };
const aligned = (n: Node): Record<string, string> => (n.attrs.align ? { style: `text-align:${n.attrs.align}` } : {});
/** A colour as a style sheet gives it (rgb(…) or #…) as #rrggbb; null for none and for see-through. */
function cssColour(v: string): string | null {
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(v.trim());
  if (!m) return colour(v);
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
  return `#${[m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('')}`;
}

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'block+' },
  paragraph: { group: 'block flow', content: 'inline*', attrs: { align: { default: null } }, parseDOM: [{ tag: 'p', getAttrs: (d) => ({ align: alignOf(d as HTMLElement) }) }], toDOM: (n): DOMOutputSpec => ['p', aligned(n), 0] },
  heading: {
    group: 'block flow', content: 'inline*', defining: true, attrs: { level: { default: 1 }, align: { default: null } },
    parseDOM: [1, 2, 3, 4, 5, 6].map((l) => ({ tag: `h${l}`, getAttrs: (d: HTMLElement | string) => ({ level: Math.min(3, l), align: alignOf(d as HTMLElement) }) })),
    toDOM: (n): DOMOutputSpec => [`h${n.attrs.level}`, aligned(n), 0],
  },
  bullet_list: { group: 'block flow', content: 'list_item+', parseDOM: [{ tag: 'ul' }], toDOM: (): DOMOutputSpec => ['ul', 0] },
  ordered_list: {
    group: 'block flow', content: 'list_item+', attrs: { start: { default: 1 } },
    parseDOM: [{ tag: 'ol', getAttrs: (d) => ({ start: Math.max(0, Math.min(99999, Number((d as HTMLElement).getAttribute('start')) || 1)) }) }],
    toDOM: (n): DOMOutputSpec => ['ol', n.attrs.start === 1 ? {} : { start: n.attrs.start }, 0],
  },
  list_item: { content: 'paragraph flow*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: (): DOMOutputSpec => ['li', 0] },
  page_break: { group: 'block', atom: true, selectable: true, parseDOM: [{ tag: 'div.ppbreak' }], toDOM: (): DOMOutputSpec => ['div', { class: 'ppbreak', 'aria-label': 'Page break' }] },
  ...tableNodes({ tableGroup: 'block flow', cellContent: 'flow+', cellAttributes: {} }),
  text: { group: 'inline' },
  image: {
    group: 'inline', inline: true, draggable: true, attrs: { src: {}, w: { default: 200 }, h: { default: 200 }, alt: { default: '' } },
    parseDOM: [{ tag: 'img[src]', getAttrs: (d) => {
      const el = d as HTMLImageElement, src = imageSrc(el.getAttribute('src'));
      if (!src) return false;
      const w = Number(el.getAttribute('width')) || parseFloat(el.style.width) || 300, h = Number(el.getAttribute('height')) || parseFloat(el.style.height) || Math.round(w * 2 / 3);
      return { src, w: Math.max(8, Math.min(4000, Math.round(w))), h: Math.max(8, Math.min(8000, Math.round(h))), alt: (el.getAttribute('alt') ?? '').slice(0, 300) };
    } }],
    toDOM: (n): DOMOutputSpec => ['img', { src: n.attrs.src, width: n.attrs.w, height: n.attrs.h, alt: n.attrs.alt, draggable: 'false' }],
  },
  hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: (): DOMOutputSpec => ['br'] },
};

const span = (style: string): DOMOutputSpec => ['span', { style }, 0];
const marks: Record<string, MarkSpec> = {
  link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (d) => { const href = linkHref((d as HTMLElement).getAttribute('href')); return href ? { href } : false; } }], toDOM: (m): DOMOutputSpec => ['a', { href: m.attrs.href, rel: 'noopener noreferrer nofollow', target: '_blank' }, 0] },
  strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (d) => (d as HTMLElement).style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v as string) && null }], toDOM: (): DOMOutputSpec => ['strong', 0] },
  em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: (): DOMOutputSpec => ['em', 0] },
  underline: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration', getAttrs: (v) => /underline/.test(v as string) && null }, { style: 'text-decoration-line', getAttrs: (v) => /underline/.test(v as string) && null }], toDOM: (): DOMOutputSpec => ['u', 0] },
  strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration', getAttrs: (v) => /line-through/.test(v as string) && null }], toDOM: (): DOMOutputSpec => ['s', 0] },
  sup: { excludes: 'sub', parseDOM: [{ tag: 'sup' }, { style: 'vertical-align=super' }], toDOM: (): DOMOutputSpec => ['sup', 0] },
  sub: { excludes: 'sup', parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }], toDOM: (): DOMOutputSpec => ['sub', 0] },
  color: { attrs: { c: {} }, parseDOM: [{ style: 'color', getAttrs: (v) => { const c = cssColour(v as string); return c && c !== '#000000' ? { c } : false; } }], toDOM: (m) => span(`color:${m.attrs.c}`) },
  back: { attrs: { c: {} }, parseDOM: [{ tag: 'mark', attrs: { c: '#fff2a8' } }, { style: 'background-color', getAttrs: (v) => { const c = cssColour(v as string); return c && c !== '#ffffff' ? { c } : false; } }], toDOM: (m) => span(`background-color:${m.attrs.c}`) },
  // Text copied from a web page nearly always names the size of plain text: that is not a size somebody chose.
  size: { attrs: { pt: {} }, parseDOM: [{ style: 'font-size', getAttrs: (v) => { const m = /^([\d.]+)(pt|px)$/.exec(v as string), pt = m ? sizePt(Number(m[1]) * (m[2] === 'px' ? 0.75 : 1)) : null; return pt && (pt < 10 || pt > 12.5) ? { pt } : false; } }], toDOM: (m) => span(`font-size:${m.attrs.pt}pt`) },
  font: { attrs: { f: {} }, parseDOM: [{ tag: 'span.ppmono', attrs: { f: 'mono' } }, { tag: 'span.ppserif', attrs: { f: 'serif' } }, { tag: 'code', attrs: { f: 'mono' } }, { tag: 'tt', attrs: { f: 'mono' } }, { style: 'font-family', getAttrs: (v) => { const f = fontKind(String(v).split(',')[0]); return f ? { f } : false; } }], toDOM: (m): DOMOutputSpec => ['span', { class: m.attrs.f === 'mono' ? 'ppmono' : 'ppserif' }, 0] },
};

export const schema = new Schema({ nodes, marks });
