// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NotABook, SECTIONS_MAX, TOC_MAX, decode, els, esc, kids, line, pictureType, xmlEncoding, type Book, type Res, type TocItem } from './types';

/**
 * FictionBook (.fb2): one XML file that holds the whole book, its pictures included (as base64 at the end). Its
 * elements say what a piece of text is (a title, a verse, an epigraph), not how it looks, so the reader gives them
 * its own look (FB2_CSS). Here the file becomes sections of plain HTML: one per chapter, the cover first, the notes last.
 */
export const FB2_CSS = `
.fb-title{text-align:center;margin:1.6em 0 1em;line-height:1.25}
.fb-subtitle{text-align:center;font-weight:bold;margin:1.2em 0 .6em;text-indent:0}
.fb-empty{height:1em}
.fb-epigraph{margin:1em 0 1em 35%;font-style:italic;font-size:.93em}
.fb-cite{margin:1em 2em;font-size:.95em}
.fb-annotation{margin:1em 0;font-size:.95em}
.fb-poem{margin:1em 0 1em 12%}
.fb-stanza{margin:0 0 .9em}
.fb-v{margin:0;text-indent:0}
.fb-author{text-align:right;font-style:italic;margin:.3em 0;text-indent:0}
.fb-image{text-align:center;text-indent:0;margin:1em 0}
.fb-cover{text-align:center;margin:0}
.fb-note{margin:0 0 1em}
p{margin:0;text-indent:1.5em;text-align:justify}
h1,h2,h3,h4,h5{text-indent:0}
table{border-collapse:collapse;margin:1em auto}td,th{border:1px solid currentColor;padding:.2em .5em;text-indent:0}
sup,sub{font-size:.75em;line-height:0}
`;

const INLINE: Record<string, string> = { emphasis: 'em', strong: 'strong', strikethrough: 's', sub: 'sub', sup: 'sup', code: 'code' };
const hrefOf = (el: Element) => { for (const a of el.attributes) if (a.localName === 'href') return a.value.trim(); return ''; };
const idAttr = (el: Element) => { const id = el.getAttribute('id'); return id ? ` id="${esc(id)}"` : ''; };

export function openFb2(bytes: Uint8Array): Book {
  const text = decode(bytes, xmlEncoding(bytes)).replace(/^\s+/, '');
  const doc = new DOMParser().parseFromString(text, 'application/xml'), root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || root?.localName !== 'FictionBook') throw new NotABook('This FictionBook file is damaged and cannot be read.');

  // The pictures, by their id. They are unpacked when a page asks for one.
  const binaries = new Map<string, Element>();
  for (const b of kids(root, 'binary')) { const id = b.getAttribute('id'); if (id) binaries.set(id, b); }
  const made = new Map<string, Res | undefined>();
  const picture = (href: string): Res | undefined => {
    const id = href.replace(/^#/, '');
    if (!made.has(id)) {
      let res: Res | undefined;
      const el = binaries.get(id);
      try { if (el) { const bin = atob((el.textContent ?? '').replace(/\s+/g, '')), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); const type = pictureType(b); if (type) res = { type, bytes: b }; } } catch { /* not base64: no picture */ }
      made.set(id, res);
    }
    return made.get(id);
  };

  const info = els(root, 'title-info')[0];
  const first = (name: string) => line(info ? els(info, name)[0]?.textContent : '');
  const authors = (info ? kids(info, 'author') : []).map((a) => line(['first-name', 'middle-name', 'last-name'].map((n) => kids(a, n)[0]?.textContent ?? '').join(' ')) || line(kids(a, 'nickname')[0]?.textContent)).filter(Boolean);
  const coverHref = info ? hrefOf(els(info, 'coverpage')[0]?.getElementsByTagNameNS('*', 'image')[0] ?? doc.createElement('x')) : '';
  const cover = coverHref ? picture(coverHref) : undefined;

  const inline = (node: Node): string => {
    if (node.nodeType === 3) return esc(node.nodeValue ?? '');
    if (node.nodeType !== 1) return '';
    const el = node as Element, inside = () => [...el.childNodes].map(inline).join('');
    const tag = INLINE[el.localName];
    if (tag) return `<${tag}>${inside()}</${tag}>`;
    if (el.localName === 'a') { const h = hrefOf(el); return `<a${h ? ` href="${esc(h)}"` : ''}${el.getAttribute('type') === 'note' ? ' class="fb-noteref"' : ''}>${inside()}</a>`; }
    if (el.localName === 'image') { const h = hrefOf(el); return h ? `<img src="${esc(h)}" alt="">` : ''; }
    return inside();
  };
  const titleText = (el: Element) => line(kids(el, 'p').map((p) => p.textContent ?? '').join(' ') || el.textContent, 200);

  /** A section, counted for the table of contents; `s` is the section of the book it lands in. */
  const toc: TocItem[] = [];
  let made_ids = 0;
  const block = (el: Element, depth: number, s: number): string => {
    const all = (d = depth) => kids(el).map((c) => block(c, d, s)).join('\n');
    switch (el.localName) {
      case 'p': return `<p${idAttr(el)}>${[...el.childNodes].map(inline).join('')}</p>`;
      case 'v': return `<p class="fb-v"${idAttr(el)}>${[...el.childNodes].map(inline).join('')}</p>`;
      case 'subtitle': return `<p class="fb-subtitle"${idAttr(el)}>${[...el.childNodes].map(inline).join('')}</p>`;
      case 'text-author': case 'date': return `<p class="fb-author">${[...el.childNodes].map(inline).join('')}</p>`;
      case 'empty-line': return '<div class="fb-empty"></div>';
      case 'title': { const h = Math.min(depth + 1, 5); return `<h${h} class="fb-title">${kids(el).map((c) => (c.localName === 'p' ? [...c.childNodes].map(inline).join('') : '')).filter(Boolean).join('<br>')}</h${h}>`; }
      case 'epigraph': return `<blockquote class="fb-epigraph"${idAttr(el)}>${all()}</blockquote>`;
      case 'cite': return `<blockquote class="fb-cite"${idAttr(el)}>${all()}</blockquote>`;
      case 'annotation': return `<div class="fb-annotation"${idAttr(el)}>${all()}</div>`;
      case 'poem': return `<div class="fb-poem"${idAttr(el)}>${all()}</div>`;
      case 'stanza': return `<div class="fb-stanza">${all()}</div>`;
      case 'image': { const h = hrefOf(el); return h ? `<p class="fb-image"${idAttr(el)}><img src="${esc(h)}" alt="${esc(el.getAttribute('alt') ?? '')}"></p>` : ''; }
      case 'table': return `<table${idAttr(el)}>${kids(el, 'tr').map((tr) => `<tr>${kids(tr).filter((c) => c.localName === 'td' || c.localName === 'th').map((c) => { const span = ['colspan', 'rowspan'].map((a) => (/^\d{1,3}$/.test(c.getAttribute(a) ?? '') ? ` ${a}="${c.getAttribute(a)}"` : '')).join(''); return `<${c.localName}${span}>${[...c.childNodes].map(inline).join('')}</${c.localName}>`; }).join('')}</tr>`).join('')}</table>`;
      case 'section': {
        let id = el.getAttribute('id');
        const t = kids(el, 'title')[0];
        if (t && toc.length < TOC_MAX) { if (!id) id = `fb-s${++made_ids}`; toc.push({ title: titleText(t), s, id, depth: Math.min(depth - 1, 4) }); }
        return `<div class="fb-section"${id ? ` id="${esc(id)}"` : ''}>${all(depth + 1)}</div>`;
      }
      default: return '';
    }
  };

  /** The sections of the book: a part with chapters inside is cut into its chapters, two levels deep. */
  const units: { markup: string }[] = [];
  const cut = (el: Element, depth: number) => {
    const inner = kids(el, 'section');
    if (!inner.length || depth > 2 || units.length >= SECTIONS_MAX) { const s = units.length; units.push({ markup: '' }); units[s].markup = block(el, depth, s); return; }
    const own = kids(el).filter((c) => c.localName !== 'section');
    if (own.length) {
      const s = units.length, t = kids(el, 'title')[0];
      let id = el.getAttribute('id');
      if (t && toc.length < TOC_MAX) { if (!id) id = `fb-s${++made_ids}`; toc.push({ title: titleText(t), s, id, depth: depth - 1 }); }
      units.push({ markup: `<div class="fb-section"${id ? ` id="${esc(id)}"` : ''}>${own.map((c) => block(c, depth + 1, s)).join('\n')}</div>` });
    }
    for (const c of inner) cut(c, depth + 1);
  };
  if (cover) units.push({ markup: `<p class="fb-cover"><img src="${esc(coverHref)}" alt="Cover"></p>` });
  const bodies = kids(root, 'body');
  if (!bodies.length) throw new NotABook('This FictionBook file holds no text.');
  for (const body of bodies) {
    const name = body.getAttribute('name'), own = kids(body).filter((c) => c.localName !== 'section');
    if (name) {
      // Notes and the like: one section, each note under its id, so that a link in the text finds it.
      const s = units.length, t = kids(body, 'title')[0];
      units.push({ markup: '' });
      units[s].markup = `${t ? block(t, 1, s) : ''}${kids(body, 'section').map((n) => `<div class="fb-note"${idAttr(n)}>${kids(n).map((c) => block(c, 3, s)).join('\n')}</div>`).join('\n')}`;
      if (toc.length < TOC_MAX) toc.push({ title: t ? titleText(t) : name === 'notes' ? 'Notes' : line(name, 200), s, depth: 0 });
      continue;
    }
    if (own.length) { const s = units.length; units.push({ markup: '' }); units[s].markup = own.map((c) => block(c, 1, s)).join('\n'); }
    for (const sec of kids(body, 'section')) cut(sec, 1);
  }
  if (!units.length) throw new NotABook('This FictionBook file holds no text.');

  // A file whose chapters have no titles of their own (one that was made from another format): a chapter that begins
  // with a short line in bold is known by that line.
  if (!toc.length) units.forEach((u, s) => { const m = /^(?:<div[^>]*>|<\/div>|\s)*<p><strong>([^<]{1,80})<\/strong><\/p>/.exec(u.markup); if (m && toc.length < TOC_MAX) toc.push({ title: line(m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"'), 200), s, depth: 0 }); });

  // Where every id is, for the links between sections (to a note and back).
  const where = new Map<string, number>();
  units.forEach((u, s) => { for (const m of u.markup.matchAll(/ id="([^"]*)"/g)) { const id = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); if (!where.has(id)) where.set(id, s); } });

  return {
    format: 'fb2', title: first('book-title'), author: authors.slice(0, 5).join(', '), lang: first('lang'),
    sections: units.map((u) => ({ chars: u.markup.replace(/<[^>]*>/g, '').length || 1 })), toc,
    ...(cover ? { cover } : {}),
    part: (s) => ({ markup: units[s].markup, xml: false, css: FB2_CSS }),
    file: (_s, href) => (href.startsWith('#') ? picture(href) : undefined),
    where: (_s, href) => { if (!href.startsWith('#')) return undefined; const id = href.slice(1), s = where.get(id); return s === undefined ? undefined : { s, id }; },
  };
}
