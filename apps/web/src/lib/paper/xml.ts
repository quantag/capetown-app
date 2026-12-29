// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A small reader for the XML inside .docx, .odt and .pptx files, the same in the browser and in tests without one.
 *
 * It is written for files from strangers: it knows the five named signs and numbered ones, and nothing that a file
 * could define itself, so no file can make it grow text out of nothing or fetch something. A DOCTYPE is stepped over.
 * How deep and how large a file may be is limited.
 *
 * Names come out with a fixed prefix for the namespaces these formats use (w:p, text:p), whatever prefix the file
 * chose for them.
 */
export interface El { name: string; attrs: Record<string, string>; kids: (El | string)[] }

const KNOWN: Record<string, string> = {
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w',
  'http://schemas.openxmlformats.org/presentationml/2006/main': 'p',
  'http://purl.oclc.org/ooxml/presentationml/main': 'p',
  'http://purl.oclc.org/ooxml/wordprocessingml/main': 'w',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r',
  'http://purl.oclc.org/ooxml/officeDocument/relationships': 'r',
  'http://schemas.openxmlformats.org/package/2006/relationships': 'rel',
  'http://schemas.openxmlformats.org/drawingml/2006/main': 'a',
  'http://purl.oclc.org/ooxml/drawingml/main': 'a',
  'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing': 'wp',
  'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing': 'wp',
  'http://schemas.openxmlformats.org/drawingml/2006/picture': 'pic',
  'http://purl.oclc.org/ooxml/drawingml/picture': 'pic',
  'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc',
  'urn:schemas-microsoft-com:vml': 'v',
  'urn:oasis:names:tc:opendocument:xmlns:office:1.0': 'office',
  'urn:oasis:names:tc:opendocument:xmlns:style:1.0': 'style',
  'urn:oasis:names:tc:opendocument:xmlns:text:1.0': 'text',
  'urn:oasis:names:tc:opendocument:xmlns:table:1.0': 'table',
  'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0': 'draw',
  'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0': 'fo',
  'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0': 'svg',
  'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0': 'manifest',
  'http://www.w3.org/1999/xlink': 'xlink',
};
const SIGNS: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const XML_MAX = 40_000_000, DEPTH_MAX = 200;

function plain(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (all, n: string) => {
    if (n[0] !== '#') return SIGNS[n] ?? all;
    const code = n[1] === 'x' ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
    // What XML allows as a sign, and no more.
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff) ? String.fromCodePoint(code) : '';
  });
}

export function parseXml(src: string): El {
  if (src.length > XML_MAX) throw new Error('too large');
  const root: El = { name: '', attrs: {}, kids: [] };
  const stack: El[] = [root], scopes: Record<string, string>[] = [{}];
  const attr = /([^\s=/<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i && stack.length > 1) stack[stack.length - 1].kids.push(plain(src.slice(i, lt)));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); if (e < 0) break; if (stack.length > 1) stack[stack.length - 1].kids.push(src.slice(lt + 9, e)); i = e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt + 2); if (e < 0) break; i = e + 2; continue; }
    if (src.startsWith('<!', lt)) {
      // A DOCTYPE, with whatever it declares between [ and ]: none of it is read.
      let e = lt + 2, deep = 0;
      for (; e < n; e++) { const c = src[e]; if (c === '[') deep++; else if (c === ']') deep--; else if (c === '>' && deep <= 0) break; }
      i = e + 1; continue;
    }
    const gt = src.indexOf('>', lt + 1);
    if (gt < 0) break;
    if (src[lt + 1] === '/') { if (stack.length > 1) { stack.pop(); scopes.pop(); } i = gt + 1; continue; }
    const closed = src[gt - 1] === '/', inner = src.slice(lt + 1, closed ? gt - 1 : gt), sp = inner.search(/\s/);
    const raw = sp < 0 ? inner : inner.slice(0, sp), given: [string, string][] = [];
    let scope = scopes[scopes.length - 1], own = false;
    if (sp >= 0) {
      attr.lastIndex = 0;
      for (let m; (m = attr.exec(inner.slice(sp)));) {
        const v = plain(m[2] ?? m[3] ?? '');
        if (m[1] === 'xmlns' || m[1].startsWith('xmlns:')) { if (!own) { scope = { ...scope }; own = true; } scope[m[1].slice(6)] = v; } else given.push([m[1], v]);
      }
    }
    const named = (q: string, isAttr: boolean): string => {
      const c = q.indexOf(':'), p = c < 0 ? '' : q.slice(0, c), local = c < 0 ? q : q.slice(c + 1);
      // An attribute with no prefix belongs to no namespace.
      if (!p && isAttr) return local;
      const uri = scope[p], k = uri === undefined ? undefined : KNOWN[uri];
      return k ? `${k}:${local}` : q;
    };
    const el: El = { name: named(raw, false), attrs: {}, kids: [] };
    for (const [k, v] of given) el.attrs[named(k, true)] = v;
    stack[stack.length - 1].kids.push(el);
    if (!closed) { if (stack.length > DEPTH_MAX) throw new Error('too deep'); stack.push(el); scopes.push(scope); }
    i = gt + 1;
  }
  const top = root.kids.find((k): k is El => typeof k !== 'string');
  if (!top) throw new Error('not XML');
  return top;
}

/** The elements right under one, all of them or those with a name. */
export const kids = (e: El | undefined, name?: string): El[] => (e ? e.kids.filter((k): k is El => typeof k !== 'string' && (!name || k.name === name)) : []);
export const kid = (e: El | undefined, name: string): El | undefined => e?.kids.find((k): k is El => typeof k !== 'string' && k.name === name);
/** The first element with this name anywhere below. */
export function find(e: El | undefined, name: string): El | undefined {
  if (!e) return undefined;
  for (const k of e.kids) { if (typeof k === 'string') continue; if (k.name === name) return k; const f = find(k, name); if (f) return f; }
  return undefined;
}
export function textOf(e: El): string { let s = ''; for (const k of e.kids) s += typeof k === 'string' ? k : textOf(k); return s; }

/** Text for between tags or inside an attribute. Signs that XML does not allow are left out. */
export const esc = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
