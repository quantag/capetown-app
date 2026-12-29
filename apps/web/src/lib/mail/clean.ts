// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import createDOMPurify from 'dompurify';
import { b64 } from '../bytes';
import type { FileOut } from './mime';

/**
 * A letter comes from a stranger, and its HTML is written to be shown by a mail program: it is treated as hostile.
 * Here it is reduced to text, layout and pictures that came inside the letter itself:
 *  - no scripts, forms, frames, sounds, videos or anything that loads something;
 *  - no picture from another site: fetching one tells the sender that, when and where the letter was opened. Those
 *    the person asks for are fetched by lib/mail/pictures.ts and come in here as data (`loaded`);
 *  - links stay, but only to web pages and mail addresses, and the window shows where one leads before it is opened.
 * The window then shows the result in a frame that may run nothing and load nothing (ui/Mail.tsx), so each of the
 * two would hold without the other.
 */
const PICTURES = /^image\/(png|jpeg|gif|webp|bmp)$/i;
const INSIDE = /^data:image\/(png|jpeg|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i;
/** A picture that nobody could see: it is there to be fetched. */
const counter = (el: Element) => { const n = (k: string) => { const v = el.getAttribute(k); return v !== null && /^\s*\d/.test(v) ? parseFloat(v) : Infinity; }; return n('width') <= 2 || n('height') <= 2; };
const LINK = /^(https?:\/\/|mailto:)/i;

/** `far`: the addresses of pictures at other sites that can be asked for; one that says it is a dot of a pixel or two is no picture but a counter, and is not among them. */
export function clean(html: string, files: FileOut[], loaded?: Map<string, string>): { html: string; /** Pictures from other sites that were left out. */ blocked: number; far: string[] } {
  const inside = new Map(files.filter((f) => f.inside && PICTURES.test(f.type)).map((f) => [f.inside!.toLowerCase(), f]));
  let blocked = 0;
  const far = new Set<string>();
  // An instance of its own: the hooks are for letters only.
  const purify = createDOMPurify(window);
  purify.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (el.tagName === 'IMG') {
      const src = (el.getAttribute('src') ?? '').trim(), f = /^cid:/i.test(src) ? inside.get(decodeSafe(src.slice(4)).toLowerCase()) : undefined;
      if (f) el.setAttribute('src', `data:${f.type.toLowerCase()};base64,${b64(f.data)}`);
      else if (!INSIDE.test(src)) {
        const has = loaded?.get(src);
        if (has && INSIDE.test(has)) el.setAttribute('src', has);
        else {
          if (src) blocked++;
          if (counter(el)) el.setAttribute('style', 'display:none');
          else if (/^(https?:)?\/\//i.test(src)) far.add(src);
          el.removeAttribute('src');
        }
      }
      el.removeAttribute('srcset');
    }
    if (el.hasAttribute?.('href')) {
      const href = (el.getAttribute('href') ?? '').trim();
      if (el.tagName !== 'A' || !LINK.test(href)) el.removeAttribute('href');
      else { el.setAttribute('rel', 'noopener noreferrer nofollow'); el.setAttribute('target', '_blank'); }
    }
    // A style can ask for a picture too.
    const style = el.getAttribute?.('style');
    if (style && /url\s*\(|expression|@import|\\/i.test(style)) { if (/url\s*\(/i.test(style)) blocked++; el.removeAttribute('style'); }
  });
  const out = purify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'option', 'textarea', 'label', 'fieldset', 'audio', 'video', 'source', 'track', 'picture', 'map', 'area', 'dialog', 'details', 'summary', 'nav', 'template', 'slot'],
    FORBID_ATTR: ['srcset', 'background', 'poster', 'ping', 'action', 'formaction', 'id', 'name', 'usemap', 'tabindex', 'autofocus', 'contenteditable', 'draggable', 'loading'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, ALLOW_UNKNOWN_PROTOCOLS: false,
  });
  purify.removeAllHooks();
  return { html: out, blocked, far: [...far] };
}
const decodeSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** The page inside the frame. Its own policy forbids everything but what `clean` leaves: text, styles on elements, pictures that are in the page. */
export const framed = (body: string) => `<!doctype html><html translate="no"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><meta name="referrer" content="no-referrer"><style>html{color-scheme:light}body{margin:0;padding:14px 16px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1b1f24;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #c9d1da;color:#4a5560}a{color:#1c63b8}img:not([src]){display:inline-block;min-width:18px;min-height:18px;border:1px dashed #b8c0c9;border-radius:4px}</style></head><body>${body}</body></html>`;

/** A link in a letter, split so that the window can show where it really leads. */
export function linkParts(href: string): { host: string; rest: string; mail?: string } | null {
  if (/^mailto:/i.test(href)) return { host: '', rest: '', mail: decodeSafe(href.slice(7).split('?')[0]) };
  try { const u = new URL(href); return /^https?:$/.test(u.protocol) ? { host: u.hostname, rest: u.pathname + u.search + u.hash } : null; } catch { return null; }
}

/** The words of a letter that came in HTML only, for quoting it in an answer. Read in a document of its own, where nothing runs or loads. */
export function plainOf(html: string): string {
  const d = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr|\/blockquote)\b[^>]*>/gi, '$&\n'), 'text/html');
  for (const e of d.querySelectorAll('script,style,head,title,template')) e.remove();
  return (d.body?.textContent ?? '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
