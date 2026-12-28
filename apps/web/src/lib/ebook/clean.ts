// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import createDOMPurify from 'dompurify';
import { decode, type Book, type Res } from './types';

/**
 * A book is a file from a stranger, and its chapters are HTML written by whoever made the file: they are treated as
 * hostile, like a letter in Mail. A chapter is reduced here to text, layout and the pictures that are inside the book:
 *  - no scripts, forms, frames, sounds, videos, and nothing that loads anything from anywhere;
 *  - pictures only from the book itself: the page gets them as bytes that the reader hands over (`images`);
 *  - links inside the book are turned into "section and place" for the reader to follow; links to web pages stay as
 *    text with an address that the reader asks about before it opens; every other kind is removed;
 *  - the book's style sheets are read by the browser's own parser and written out again rule by rule, without
 *    anything that fetches (url, @import, @font-face) and without what would break the pages (fixed places, heights).
 * The reader then shows the result in a frame that may run nothing and load nothing (./view.ts), so each of the two
 * would hold without the other.
 */
export interface Page { html: string; css: string; /** The pictures of this section: what `data-res` on an img names. */ images: Map<string, Res> }

const PICTURES = /^image\/(png|jpeg|gif|webp|bmp|svg\+xml)$/i;
const WEB = /^(https?:\/\/|mailto:)/i;
const CSS_MAX = 600_000, PAGE_MAX = 6_000_000;
/** What a book's style may not decide: where things stand on the page and how tall they are. That is the reader's. */
const NOT_THE_BOOKS = /^(position|inset.*|top|right|bottom|left|z-index|float-offset|columns?|column-.*|overflow.*|height|min-height|max-height|block-size|min-block-size|max-block-size|cursor|content|pointer-events|writing-mode|zoom|transform.*|animation.*|transition.*|filter|backdrop-filter|will-change|contain.*|container.*|resize|user-select|-webkit-user-select|page-break-.*|break-.*|orphans|widows)$/;
const FETCHES = /url\s*\(|image-set|cross-fade|element\s*\(|expression|@import|\\|attr\s*\(|var\s*\(|env\s*\(/i;

/** A style sheet of a book, rule by rule, with only what the reader lets a book decide. */
export function cleanCss(text: string): string {
  if (text.length > CSS_MAX || typeof CSSStyleSheet === 'undefined') return '';
  let sheet: CSSStyleSheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(text); } catch { return ''; }
  const out: string[] = [];
  let left = 6000;
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (left-- <= 0) return;
      if (rule instanceof CSSStyleRule) {
        const keep: string[] = [];
        for (const name of rule.style) {
          if (name.startsWith('--') || NOT_THE_BOOKS.test(name)) continue;
          let v = rule.style.getPropertyValue(name);
          if (!v || v.length > 300 || FETCHES.test(v) || /[{}<>;]/.test(v)) continue;
          // A size in points or pixels would not follow the size the reader is set to.
          if (name === 'font-size') { const m = /^([\d.]+)(px|pt)$/.exec(v); if (m) v = `${(Number(m[1]) / (m[2] === 'px' ? 16 : 12)).toFixed(3)}em`; }
          if (name === 'line-height' && /^[\d.]+(px|pt)$/.test(v)) continue;
          keep.push(`${name}:${v}`);
        }
        const sel = rule.selectorText;
        if (keep.length && sel.length < 500 && !/[{}<;@\\]/.test(sel)) out.push(`${sel}{${keep.join(';')}}`);
      } else if (rule instanceof CSSMediaRule) {
        // Rules for print or for another kind of screen are not for here; plain "screen" and "all" are.
        if (/^(all|screen)?$/i.test(rule.conditionText.trim())) walk(rule.cssRules);
      }
    }
  };
  walk(sheet.cssRules);
  return out.join('\n');
}

const decodeSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Section `s` of a book as the page gets it. */
export function prepare(book: Book, s: number): Page {
  const part = book.part(s), images = new Map<string, Res>();
  let doc: Document | null = null;
  if (part.markup.length > PAGE_MAX) return { html: '<p>This chapter is too long to be shown.</p>', css: '', images };
  if (part.xml) { doc = new DOMParser().parseFromString(part.markup.replace(/^\s+/, ''), 'application/xhtml+xml'); if (doc.getElementsByTagName('parsererror').length) doc = null; }
  // Read in a document of its own, where nothing runs and nothing is fetched.
  doc ??= new DOMParser().parseFromString(part.markup, 'text/html');
  const body = doc.getElementsByTagNameNS('*', 'body')[0] ?? doc.documentElement;

  // The book's own look.
  let css = part.css ?? '';
  if (book.format === 'epub') {
    for (const el of [...doc.getElementsByTagNameNS('*', 'link'), ...doc.getElementsByTagNameNS('*', 'style')]) {
      if (css.length > CSS_MAX) break;
      if (el.localName === 'style') { css += `\n${cleanCss(el.textContent ?? '')}`; continue; }
      if (!/\bstylesheet\b/i.test(el.getAttribute('rel') ?? '') || /\balternate\b/i.test(el.getAttribute('rel') ?? '')) continue;
      const f = book.file(s, el.getAttribute('href') ?? '');
      if (f && f.bytes.length <= CSS_MAX) css += `\n${cleanCss(decode(f.bytes))}`;
    }
  }

  // A cover is often a drawing that only frames one picture: the picture is shown.
  for (const svg of [...body.getElementsByTagNameNS('*', 'svg')]) {
    const pics = [...svg.getElementsByTagNameNS('*', 'image')];
    for (const p of pics) { const img = doc.createElementNS('http://www.w3.org/1999/xhtml', 'img'); img.setAttribute('src', p.getAttribute('href') ?? p.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? ''); img.setAttribute('alt', ''); svg.parentNode?.insertBefore(img, svg); }
    svg.remove();
  }
  let n = 0;
  for (const img of [...body.getElementsByTagNameNS('*', 'img')]) {
    const src = (img.getAttribute('src') ?? '').trim(), f = src && !/^data:/i.test(src) ? book.file(s, src) : undefined;
    img.removeAttribute('src'); img.removeAttribute('srcset'); img.removeAttribute('data-res');
    if (f && PICTURES.test(f.type) && n < 2000) { const key = `p${n++}`; images.set(key, f); img.setAttribute('data-res', key); }
  }
  for (const a of [...body.getElementsByTagNameNS('*', 'a')]) {
    // Older books mark a place with a name; the page finds places by id.
    const name = a.getAttribute('name'); if (name && !a.getAttribute('id')) a.setAttribute('id', name);
    a.removeAttribute('data-s'); a.removeAttribute('data-id'); a.removeAttribute('data-web');
    const href = (a.getAttribute('href') ?? a.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '').trim();
    if (!href) continue;
    a.removeAttribute('href');
    if (WEB.test(href)) { a.setAttribute('data-web', href.slice(0, 2000)); continue; }
    const to = book.where(s, href) ?? (href.startsWith('#') ? { s, id: decodeSafe(href.slice(1)) } : undefined);
    if (to) { a.setAttribute('data-s', String(to.s)); if (to.id) a.setAttribute('data-id', to.id); }
  }

  // Into a page of HTML: what was read as XML would otherwise be written out as XML, which a page reads differently.
  const holder = document.implementation.createHTMLDocument(''), box = holder.createElement('div');
  for (const c of [...body.childNodes]) box.appendChild(holder.importNode(c, true));

  // An instance of its own: the hooks are for books only.
  const purify = createDOMPurify(window);
  purify.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (!el.getAttribute) return;
    for (const name of ['src', 'srcset', 'href', 'xlink:href', 'action', 'poster', 'background']) if (el.hasAttribute(name)) el.removeAttribute(name);
    const style = el.getAttribute('style');
    if (style) {
      // The same rules as for a style sheet.
      const kept = cleanCss(`x{${style}}`).replace(/^x\{|\}$/g, '');
      if (kept) el.setAttribute('style', kept); else el.removeAttribute('style');
    }
    if (el.tagName === 'A' && (el.hasAttribute('data-s') || el.hasAttribute('data-web'))) el.setAttribute('href', '#');
  });
  const html = purify.sanitize(box.innerHTML, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'link', 'meta', 'base', 'form', 'input', 'button', 'select', 'option', 'textarea', 'label', 'fieldset', 'audio', 'video', 'source', 'track', 'picture', 'map', 'area', 'dialog', 'template', 'slot', 'iframe', 'frame', 'object', 'embed', 'svg', 'math', 'canvas', 'noscript'],
    FORBID_ATTR: ['srcset', 'background', 'poster', 'ping', 'action', 'formaction', 'usemap', 'tabindex', 'autofocus', 'contenteditable', 'draggable', 'loading', 'target', 'download', 'referrerpolicy', 'name'],
    ALLOW_ARIA_ATTR: false, ALLOW_UNKNOWN_PROTOCOLS: false,
  });
  purify.removeAllHooks();
  return { html, css, images };
}

/** The plain words of a section, for the search. Read in a document of its own, where nothing runs or loads. */
export function wordsOf(page: Page): string {
  // With its body named, as the page of the reader has it: the signs are then counted the same way in both.
  const d = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${page.html}</body></html>`, 'text/html');
  return d.body?.textContent ?? '';
}
