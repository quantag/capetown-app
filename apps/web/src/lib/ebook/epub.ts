// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { NotABook, SECTIONS_MAX, TOC_MAX, decode, els, kids, line, textLength, tocFromHeadings, typeByName, xml, xmlEncoding, type Book, type TocItem } from './types';
import { resolve } from './zip';

/**
 * EPUB, versions 2 and 3: a packed folder of XHTML chapters with a list that puts them in order (the "package"),
 * and a table of contents as a page of its own (version 3) or as an NCX file (version 2).
 *
 * A book that a shop locked to its own reader (DRM) has its chapters encrypted. That is told by META-INF/encryption.xml;
 * the two ways of merely scrambling fonts, which free books use, are not that.
 */
const FONT_ONLY = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);
const LOCKED = 'This book is locked by the shop that sold it (DRM) and opens only in that shop\u2019s own reader.';

export function openEpub(files: Map<string, Uint8Array>): Book {
  // Some packers write another case than the book's own lists name.
  const lower = new Map([...files.keys()].map((k) => [k.toLowerCase(), k]));
  const get = (path: string) => files.get(path) ?? files.get(lower.get(path.toLowerCase()) ?? '');

  const enc = get('META-INF/encryption.xml');
  if (enc) {
    let methods: string[];
    try { methods = els(xml(enc), 'EncryptionMethod').map((e) => e.getAttribute('Algorithm') ?? ''); } catch { throw new NotABook(LOCKED); }
    if (methods.some((m) => !FONT_ONLY.has(m))) throw new NotABook(LOCKED);
  }

  const container = get('META-INF/container.xml');
  let opfPath = container ? els(xml(container), 'rootfile')[0]?.getAttribute('full-path') ?? '' : '';
  if (!get(opfPath)) opfPath = [...files.keys()].find((n) => /\.opf$/i.test(n)) ?? '';
  const opfBytes = get(opfPath);
  if (!opfBytes) throw new NotABook('This EPUB has no list of its chapters, so it cannot be read.');
  const opf = xml(opfBytes);

  interface Item { id: string; path: string; type: string; props: string }
  const items: Item[] = els(opf, 'item').map((e) => ({ id: e.getAttribute('id') ?? '', path: resolve(opfPath, e.getAttribute('href') ?? '')?.path ?? '', type: (e.getAttribute('media-type') ?? '').toLowerCase(), props: ` ${e.getAttribute('properties') ?? ''} ` })).filter((i) => i.path);
  const byId = new Map(items.map((i) => [i.id, i]));
  const isPage = (i: Item) => /xhtml|html/.test(i.type) || /\.x?html?$/i.test(i.path);
  const spineEl = els(opf, 'spine')[0];
  const spine = (spineEl ? kids(spineEl, 'itemref') : []).map((r) => byId.get(r.getAttribute('idref') ?? '')).filter((i): i is Item => !!i && isPage(i) && !!get(i.path)).slice(0, SECTIONS_MAX);
  if (!spine.length) throw new NotABook('This EPUB has no chapters that can be read.');
  const index = new Map(spine.map((i, s) => [i.path.toLowerCase(), s]));

  const meta = (name: string) => els(opf, name).map((e) => line(e.textContent)).filter(Boolean);
  const markups = spine.map((i) => { const b = get(i.path)!; return decode(b, xmlEncoding(b)); });

  // The cover: named by the package in the way of version 3 or of version 2, or simply called "cover".
  const picture = (i: Item | undefined) => (i && /^image\//.test(i.type || typeByName(i.path)) && get(i.path) ? i : undefined);
  const coverItem = picture(items.find((i) => i.props.includes(' cover-image '))) ?? picture(byId.get(els(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content') ?? '')) ?? picture(items.find((i) => /cover/i.test(i.id) || /cover[^/]*$/i.test(i.path)));

  // The table of contents.
  const toc: TocItem[] = [];
  const add = (title: string, base: string, href: string | null, depth: number) => {
    const at = href ? resolve(base, href) : null, s = at ? index.get(at.path.toLowerCase()) : undefined;
    if (s !== undefined && title && toc.length < TOC_MAX) toc.push({ title: line(title, 200), s, ...(at!.frag ? { id: at!.frag } : {}), depth: Math.min(depth, 4) });
  };
  const nav = items.find((i) => i.props.includes(' nav ') && get(i.path));
  const ncx = items.find((i) => i.type === 'application/x-dtbncx+xml' && get(i.path)) ?? byId.get(spineEl?.getAttribute('toc') ?? '');
  try {
    if (nav) {
      const d = xml(get(nav.path)!), navs = els(d, 'nav');
      const main = navs.find((n) => (n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? n.getAttribute('epub:type')) === 'toc') ?? navs[0];
      const walk = (ol: Element | undefined, depth: number) => {
        for (const li of ol ? kids(ol, 'li') : []) {
          const a = kids(li, 'a')[0] ?? kids(li, 'span')[0];
          if (a) add(a.textContent ?? '', nav.path, a.getAttribute('href'), depth);
          walk(kids(li, 'ol')[0], depth + 1);
        }
      };
      if (main) walk(kids(main, 'ol')[0], 0);
    }
    if (!toc.length && ncx && get(ncx.path)) {
      const d = xml(get(ncx.path)!);
      const walk = (parent: Element, depth: number) => {
        for (const p of kids(parent, 'navPoint')) {
          add(els(p, 'text')[0]?.textContent ?? '', ncx.path, kids(p, 'content')[0]?.getAttribute('src') ?? null, depth);
          walk(p, depth + 1);
        }
      };
      const map = els(d, 'navMap')[0];
      if (map) walk(map, 0);
    }
  } catch { /* a damaged table of contents: the headings do instead */ }

  const fileAt = (s: number, href: string) => { const at = resolve(spine[s].path, href); return at ? { at, bytes: get(at.path) } : undefined; };
  return {
    format: 'epub',
    title: meta('title')[0] ?? '', author: meta('creator').slice(0, 5).join(', '), lang: meta('language')[0] ?? '',
    sections: markups.map((m) => ({ chars: textLength(m) })),
    toc: toc.length ? toc : tocFromHeadings(markups),
    ...(coverItem ? { cover: { type: coverItem.type || typeByName(coverItem.path), bytes: get(coverItem.path)! } } : {}),
    part: (s) => ({ markup: markups[s], xml: true }),
    file: (s, href) => { const f = fileAt(s, href); return f?.bytes ? { type: items.find((i) => i.path.toLowerCase() === f.at.path.toLowerCase())?.type || typeByName(f.at.path), bytes: f.bytes } : undefined; },
    where: (s, href) => { const at = resolve(spine[s].path, href), to = at ? index.get(at.path.toLowerCase()) : undefined; return to === undefined ? undefined : { s: to, ...(at!.frag ? { id: at!.frag } : {}) }; },
  };
}
