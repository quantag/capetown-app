// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { prepare, type Page } from './clean';
import { paperOf, type Look } from './look';
import type { Book } from './types';

/**
 * The page of the reader: one section of a book inside a frame.
 *
 * The frame is the second wall around a book's own HTML (the first is ./clean.ts). It is sandboxed without the right
 * to run scripts, to send forms, to open windows or to lead the app's window elsewhere, and the page in it carries a
 * policy of its own that lets it load nothing but pictures the reader hands it as bytes. It keeps the app's origin
 * only so that the reader, from outside, can lay the text out in pages, find where the person is, and hear taps.
 *
 * Pages are columns: the text flows into columns as wide as the frame, and turning a page moves the row of columns.
 * The place in a book is kept as "section, and the n-th sign of its text": that holds when the letters get larger or
 * the book is opened on a phone, where every page breaks elsewhere.
 */
export interface Pos {
  s: number;
  /** The first sign of the section that is on the page, counted over its text. */
  o: number;
  /** How many pages the page shown is away from the page of that sign: other than 0 only among pages of pictures. */
  k: number;
  page: number; pages: number;
}
export type At = { o: number; k?: number } | { id: string } | { end: true } | { find: number; length: number };
export interface Hooks {
  moved(p: Pos): void;
  /** A link to a web page was pressed. */
  web(url: string): void;
  /** A link inside the book was pressed: the view has gone there. */
  jumped(from: Pos): void;
  /** A tap that turns no page. */
  tap(): void;
  key(e: KeyboardEvent): void;
  failed(text: string): void;
}

const POLICY = "default-src 'none'; img-src blob: data:; style-src 'unsafe-inline'";
const BASE = `
html{margin:0;padding:0;-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
body{overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto;text-rendering:optimizeLegibility}
img{max-width:100%;height:auto;break-inside:avoid}
table{max-width:100%;border-collapse:collapse}
pre{white-space:pre-wrap}
h1,h2,h3,h4,h5,h6{break-after:avoid;line-height:1.25;hyphens:none;-webkit-hyphens:none}
blockquote{margin:1em 1.5em}
a{color:inherit;text-decoration:none}
.rd-comic{margin:0;height:100%;display:flex;align-items:center;justify-content:center}
[data-rd-end]{height:0;overflow:hidden;break-before:avoid}
`;
const STACK = { serif: 'Charter,"Iowan Old Style","Palatino Linotype",Georgia,"Times New Roman",serif', sans: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif' } as const;
const LINES = [1.35, 1.55, 1.8], EDGES = [[14, 12], [26, 22], [44, 30]];
const WEB = /^(https?:\/\/|mailto:)/i;

export class View {
  private doc: Document | null = null;
  private page: Page | null = null;
  private urls: string[] = [];
  private token = 0;
  private texts: Text[] = [];
  private sums: number[] = [];
  private shift = 0;
  private w = 0; private h = 0;
  private swiped = 0; private wheeled = 0;
  private settle = 0;
  private watch: ResizeObserver;
  private cache = new Map<number, Page>();
  private mark: { o: number; length: number } | null = null;
  pos: Pos = { s: 0, o: 0, k: 0, page: 0, pages: 1 };
  ready = false;

  constructor(private frame: HTMLIFrameElement, private book: Book, private look: Look, private dark: boolean, private hooks: Hooks) {
    this.watch = new ResizeObserver(() => { if (this.ready && (Math.abs(frame.clientWidth - this.w) > 1 || Math.abs(frame.clientHeight - this.h) > 1)) this.fit(); });
    this.watch.observe(frame);
  }
  destroy() { this.ready = false; this.token++; this.watch.disconnect(); clearTimeout(this.settle); this.forget(); this.frame.srcdoc = ''; }
  private forget() { for (const u of this.urls) URL.revokeObjectURL(u); this.urls = []; }
  private get paged() { return this.look.flow === 'pages'; }
  private get comic() { return this.book.format === 'cbz'; }

  /** The section as a page, cleaned. The last few are kept: turning back over a chapter's edge is common. */
  prepared(s: number): Page {
    let p = this.cache.get(s);
    if (!p) { p = prepare(this.book, s); this.cache.set(s, p); if (this.cache.size > 4) this.cache.delete(this.cache.keys().next().value!); }
    return p;
  }

  /** Shows section `s` at a place in it. */
  async open(s: number, at: At = { o: 0 }): Promise<void> {
    const mine = ++this.token, n = this.book.sections.length;
    s = Math.max(0, Math.min(n - 1, s));
    this.ready = false;
    let page: Page;
    try { page = this.prepared(s); } catch (e: any) { this.hooks.failed(`This part of the book cannot be shown. ${e?.message ?? ''}`); page = { html: '<p>This part of the book cannot be shown.</p>', css: '', images: new Map() }; }
    const lang = /^[a-zA-Z-]{2,12}$/.test(this.book.lang) ? ` lang="${this.book.lang}"` : '';
    const html = `<!doctype html><html${lang} translate="no"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="referrer" content="no-referrer"><style>${BASE}</style><style>${page.css.replace(/<\/style/gi, '')}</style><style id="rd-look"></style></head><body>${page.html}<div data-rd-end></div></body></html>`;
    await new Promise<void>((done) => { const on = () => { this.frame.removeEventListener('load', on); done(); }; this.frame.addEventListener('load', on); this.frame.srcdoc = html; });
    if (mine !== this.token) return;
    const doc = this.frame.contentDocument;
    if (!doc) { this.hooks.failed('The page could not be shown.'); return; }
    this.forget();
    this.doc = doc; this.page = page; this.pos = { s, o: 0, k: 0, page: 0, pages: 1 }; this.shift = 0; this.mark = null;
    // The pictures of the book, as bytes of this device.
    const waits: Promise<unknown>[] = [];
    for (const img of doc.querySelectorAll<HTMLImageElement>('img[data-res]')) {
      const res = page.images.get(img.dataset.res ?? '');
      if (!res) continue;
      const url = URL.createObjectURL(new Blob([res.bytes as Uint8Array<ArrayBuffer>], { type: res.type }));
      this.urls.push(url);
      waits.push(new Promise((ok) => { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); }));
      img.src = url;
    }
    this.listen(doc);
    this.style();
    // A moment for the pictures: their sizes decide where the pages break. Late ones lay the pages out again.
    let late = false;
    await Promise.race([Promise.all(waits), new Promise((ok) => setTimeout(() => { late = true; ok(0); }, 1200))]);
    if (mine !== this.token) return;
    if (late) void Promise.all(waits).then(() => { if (mine === this.token) this.fit(); });
    this.measure();
    this.place(at);
    this.ready = true;
    this.told();
  }

  private listen(doc: Document) {
    doc.addEventListener('click', (e) => {
      const a = (e.target as Element | null)?.closest?.('a');
      if (a) {
        e.preventDefault();
        const web = a.getAttribute('data-web'), s = a.getAttribute('data-s');
        if (web && WEB.test(web)) return this.hooks.web(web);
        if (s !== null && /^\d+$/.test(s)) { const from = { ...this.pos }, id = a.getAttribute('data-id') ?? undefined, to = Number(s); void (to === this.pos.s ? Promise.resolve(this.go(id ? { id } : { o: 0 })) : this.open(to, id ? { id } : { o: 0 })).then(() => this.hooks.jumped(from)); return; }
      }
      if (doc.getSelection()?.toString() || Date.now() - this.swiped < 400) return;
      const x = (e as MouseEvent).clientX;
      if (!this.paged) return this.hooks.tap();
      if (x < this.w * 0.3) this.prev(); else if (x > this.w * 0.7) this.next(); else this.hooks.tap();
    });
    doc.addEventListener('keydown', (e) => this.hooks.key(e));
    let sx = 0, sy = 0;
    doc.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    doc.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (!this.paged || Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.6 || doc.getSelection()?.toString()) return;
      this.swiped = Date.now();
      if (dx < 0) this.next(); else this.prev();
    }, { passive: true });
    doc.addEventListener('wheel', (e) => {
      if (!this.paged || e.ctrlKey) return;
      e.preventDefault();
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(d) < 8 || Date.now() - this.wheeled < 220) return;
      this.wheeled = Date.now();
      if (d > 0) this.next(); else this.prev();
    }, { passive: false });
    doc.addEventListener('scroll', () => { if (!this.paged) this.later(); }, { passive: true });
  }

  /** The reader's own style, after the book's: the size of the letters, the colours, and the pages. */
  private style() {
    const doc = this.doc; if (!doc) return;
    const l = this.look, paper = paperOf(l, this.dark);
    this.w = this.frame.clientWidth; this.h = this.frame.clientHeight;
    const [mh, mv] = this.comic ? [0, 0] : EDGES[this.w < 520 ? Math.min(l.edges, 1) : l.edges].map((v, i) => (i === 0 && this.w >= 900 ? v * 1.6 : v));
    const cols = this.paged && !this.comic && this.w >= 1000 ? 2 : 1, colw = Math.max(120, (this.w - 2 * mh * cols) / cols);
    const font = l.font === 'book' ? '' : STACK[l.font];
    doc.getElementById('rd-look')!.textContent = `
html{font-size:${l.size}% !important;background:${paper.bg} !important;color:${paper.fg} !important;height:100% !important;width:auto !important}
body{background:transparent !important;color:${paper.fg} !important;font-size:1rem !important;line-height:${LINES[l.lines]} !important;margin:0 !important;border:0 !important;${font ? `font-family:${font} !important;` : ''}}
body *{color:inherit !important;background-color:transparent !important;${font ? 'font-family:inherit !important;' : ''}}
pre,code,tt,kbd,samp{font-family:ui-monospace,Menlo,Consolas,monospace !important}
p,li,dd,blockquote{line-height:inherit !important}
a[data-s],a[data-web]{color:${paper.link} !important;cursor:pointer}
::highlight(rd-found){background-color:#ffd54a;color:#1a1a1a}
::selection{background:${paper.link}55}
${this.paged ? `
html{overflow:hidden !important}
body{height:${this.h}px !important;width:auto !important;max-width:none !important;min-width:0 !important;box-sizing:border-box !important;padding:${mv}px ${mh}px !important;column-width:${colw}px !important;column-gap:${2 * mh}px !important;column-fill:auto !important;overflow:visible !important}
img{max-height:${Math.max(80, this.h - 2 * mv)}px !important;object-fit:contain}
` : `
html{overflow-x:hidden !important;overflow-y:auto !important}
body{height:auto !important;max-width:44em !important;margin:0 auto !important;box-sizing:border-box !important;padding:${mv}px ${mh}px ${Math.round(this.h * 0.4)}px !important}
.rd-comic{height:auto}
`}`;
    this.margin = mv;
  }
  private margin = 0;

  private measure() {
    const doc = this.doc; if (!doc) return;
    this.texts = []; this.sums = [0];
    const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(), sum = 0; n; n = walk.nextNode()) { this.texts.push(n as Text); sum += (n as Text).length; this.sums.push(sum); }
    if (this.paged) {
      const end = doc.querySelector('[data-rd-end]')?.getBoundingClientRect();
      this.pos.pages = this.comic ? 1 : Math.max(1, end ? Math.floor((end.left + this.shift + 1) / this.w) + 1 : 1);
    } else this.pos.pages = Math.max(1, Math.ceil(doc.documentElement.scrollHeight / Math.max(1, this.h)));
  }
  private turn(page: number) {
    const doc = this.doc; if (!doc) return;
    this.pos.page = Math.max(0, Math.min(this.pos.pages - 1, page));
    this.shift = this.pos.page * this.w;
    doc.body.style.transform = this.shift ? `translateX(${-this.shift}px)` : '';
  }
  private rect(i: number, k: number): DOMRect | null {
    const t = this.texts[i]; if (!t || !this.doc) return null;
    const r = this.doc.createRange();
    r.setStart(t, Math.min(k, t.length)); r.setEnd(t, Math.min(k + 1, t.length));
    const q = r.getClientRects()[0];
    return q && (q.width || q.height) ? q : null;
  }
  /** Where a sign of the text is, in columns from the start of the section (pages) or pixels from its top (scroll). */
  private spot(o: number): number | null {
    if (!this.texts.length) return null;
    let i = this.sums.findIndex((s, n) => n > 0 && s > o) - 1;
    if (i < 0) i = this.texts.length - 1;
    let k = o - (this.sums[i] ?? 0);
    for (let tries = 0; i < this.texts.length && tries < 400; tries++) {
      const r = this.rect(i, k);
      if (r) return this.paged ? Math.floor((r.left + this.shift + 1) / this.w) : r.top + this.doc!.documentElement.scrollTop;
      if (++k >= this.texts[i].length) { i++; k = 0; }
    }
    return null;
  }
  private place(at: At) {
    const doc = this.doc; if (!doc) return;
    let spot: number | null = null, back = 0;
    if ('end' in at) spot = this.paged ? this.pos.pages - 1 : doc.documentElement.scrollHeight;
    else if ('id' in at) {
      let el: Element | null = doc.getElementById(at.id);
      for (let n = 0; el && n < 6; n++) { const r = el.getClientRects()[0]; if (r) { spot = this.paged ? Math.floor((r.left + this.shift + 1) / this.w) : r.top + doc.documentElement.scrollTop; break; } el = el.nextElementSibling ?? el.parentElement; }
    } else if ('find' in at) { spot = this.spot(at.find); this.mark = { o: at.find, length: at.length }; }
    else if (at.o > 0 || at.k !== undefined) { spot = this.spot(at.o) ?? (this.texts.length ? null : 0); back = at.k ?? 0; }
    if (this.paged) this.turn((spot ?? 0) + back);
    else doc.documentElement.scrollTop = Math.max(0, (spot ?? 0) - this.margin);
    this.paint();
    this.where();
    // A place that was asked for by its sign stays that sign, though the page it is on begins a little earlier:
    // otherwise every new layout (larger letters, another device) would move the place back by up to a page.
    if ('o' in at && at.o > 0 && spot !== null) { this.pos.o = at.o; this.pos.k = this.paged ? back : 0; }
  }
  /** Marks what the search found. */
  private paint() {
    const win = this.doc?.defaultView as any, m = this.mark;
    if (!win?.CSS?.highlights || !win.Highlight) return;
    win.CSS.highlights.delete('rd-found');
    if (!m || !this.doc) return;
    const find = (o: number): [Text, number] | null => { let i = this.sums.findIndex((s, n) => n > 0 && s > o) - 1; if (i < 0) i = this.texts.length - 1; return this.texts[i] ? [this.texts[i], Math.min(o - this.sums[i], this.texts[i].length)] : null; };
    const a = find(m.o), b = find(m.o + m.length - 1);
    if (!a || !b) return;
    const r = this.doc.createRange(); r.setStart(a[0], a[1]); r.setEnd(b[0], Math.min(b[1] + 1, b[0].length));
    win.CSS.highlights.set('rd-found', new win.Highlight(r));
  }
  /** Finds the first sign of text on the page that is shown. */
  private where() {
    const doc = this.doc; if (!doc) return;
    if (!this.paged) { const top = doc.documentElement.scrollTop; this.pos.page = Math.min(this.pos.pages - 1, Math.round(top / Math.max(1, this.h))); }
    const seen = (r: DOMRect) => (this.paged ? r.right > 1 : r.bottom > 1), here = (r: DOMRect) => (this.paged ? r.left > -1 : r.bottom > 1);
    const range = doc.createRange();
    this.pos.o = this.sums[this.sums.length - 1] ?? 0; this.pos.k = 0;
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i];
      if (!t.length) continue;
      range.selectNodeContents(t);
      const box = range.getBoundingClientRect();
      if (!(box.width || box.height) || !seen(box)) continue;
      // Inside this piece of text: the first sign that is on the page or after it.
      let lo = 0, hi = t.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1, r = this.rect(i, mid); if (r && here(r)) hi = mid; else lo = mid + 1; }
      this.pos.o = this.sums[i] + lo;
      if (this.paged) { const r = this.rect(i, lo); this.pos.k = r ? this.pos.page - Math.floor((r.left + this.shift + 1) / this.w) : 0; }
      return;
    }
    // No text from here on (a section that ends in pictures): the place is its last sign, and this many pages after it.
    const all = this.sums[this.sums.length - 1] ?? 0;
    this.pos.o = Math.max(0, all - 1);
    if (this.paged && all > 0) { const last = this.spot(this.pos.o); this.pos.k = last === null ? 0 : this.pos.page - last; } else if (this.paged) this.pos.k = this.pos.page;
  }
  private told() { if (this.ready && this.seen()) this.hooks.moved({ ...this.pos }); }
  /** A frame that is not shown (the window is closing, or hidden) has no pages to count. */
  private seen() { return this.frame.isConnected && this.frame.clientWidth > 40 && this.frame.clientHeight > 40; }
  private later() { clearTimeout(this.settle); this.settle = window.setTimeout(() => { if (!this.ready || !this.seen()) return; this.where(); this.told(); }, 120); }

  /** Lays the pages out again, at the same place in the text: the window, the letters or the pictures changed. */
  fit() {
    if (!this.doc || !this.ready || !this.seen()) return;
    const o = this.pos.o, k = this.pos.k;
    this.shift = 0; this.doc.body.style.transform = '';
    this.style(); this.measure();
    this.place({ o, k });
    this.told();
  }
  setLook(look: Look, dark: boolean) { this.look = look; this.dark = dark; this.fit(); }

  go(at: At) { if (!this.ready) return; this.place(at); this.told(); }
  next() {
    if (!this.ready || !this.doc) return;
    this.mark = null;
    if (this.paged) { if (this.pos.page < this.pos.pages - 1) { this.turn(this.pos.page + 1); this.paint(); this.where(); return this.told(); } }
    else { const el = this.doc.documentElement; if (el.scrollTop + this.h < el.scrollHeight - this.h * 0.4 - 4) { el.scrollTop += Math.round(this.h * 0.88); return; } }
    if (this.pos.s < this.book.sections.length - 1) void this.open(this.pos.s + 1);
  }
  prev() {
    if (!this.ready || !this.doc) return;
    this.mark = null;
    if (this.paged) { if (this.pos.page > 0) { this.turn(this.pos.page - 1); this.paint(); this.where(); return this.told(); } }
    else { const el = this.doc.documentElement; if (el.scrollTop > 4) { el.scrollTop -= Math.round(this.h * 0.88); return; } }
    if (this.pos.s > 0) void this.open(this.pos.s - 1, { end: true });
  }
  /** A few words from the page that is shown, for a bookmark. */
  words(n = 90): string {
    let i = this.sums.findIndex((s, k) => k > 0 && s > this.pos.o) - 1;
    if (i < 0) return '';
    let out = this.texts[i].data.slice(this.pos.o - this.sums[i]);
    while (out.length < n && ++i < this.texts.length) out += ` ${this.texts[i].data}`;
    return out.replace(/\s+/g, ' ').trim().slice(0, n);
  }
  focus() { try { this.frame.contentWindow?.focus(); } catch { /* the frame is gone */ } }
}
