// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * gatecape.com in several languages. The pages are written in English, and only there (pages.ts, help.ts, topics.ts ...).
 * The build takes a finished English page apart into passages, looks each one up in info/lang/<code>.json (English to
 * translation) and writes the page again below /<code>/. So nobody who changes a page has to think of the languages:
 *
 * - A passage with no translation stays English and is marked as English. The build lists it.
 * - When too much of a page has none (MOSTLY), the page is not published in that language: its address leads to the
 *   English one, and the menu leads to the home page of that language.
 * - `pnpm --filter @capetown/web langs` prints what is missing, ready to be filled in, and what is no longer used.
 *
 * In the files, a link or another tag with attributes is a numbered tag, <1>like this</1>, in the order of the English
 * text; the translation may put them in another order but has to have the same ones. Tags without attributes stay as
 * they are. A number may be written {n} in both, so that a count can change ("All {n} games").
 *
 * The name of a game or tool may be written {app} in both ("Play {app}"), so that a sentence every app has is translated once.
 *
 * Names of buttons and menus in the app stay English: the app itself is in English. Privacy and "What's new" are
 * English only (ENGLISH_ONLY): the English Privacy text is the one that counts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LANGUAGES } from '../src/lib/siteLanguages';
import { SITE_GAMES } from '../src/lib/gamesSite';
import { SITE_TOOLS } from '../src/lib/toolsSite';

export { LANGUAGES };
export const OTHERS = LANGUAGES.filter((l) => l.code !== 'en');
/** Pages that are published in English only, whatever the files hold. */
export const ENGLISH_ONLY = ['/privacy/', '/whats-new/', '/404'];
/** The share of a page's words that must be translated for it to be published in a language. */
const MOSTLY = 0.95;

// ---------- a page taken apart ----------
/** Tags that belong to a sentence. All others end it. */
const INLINE = /^(a|b|code|kbd|em|i|small|u|s)$/;
/** What is not text for people. */
const CLOSED = /^(svg|style|script|pre|code|kbd|time)$/;
const TOKENS = /<!--[^]*?-->|<\/?([a-z][a-z0-9]*)\b[^>]*>|[^<]+/gi;
type Token = { t: string; tag?: string; end?: boolean; block?: boolean };
const cut = (html: string): Token[] => {
  const raw = [...html.matchAll(TOKENS)], out: Token[] = [];
  for (let i = 0; i < raw.length; i++) {
    const tag = raw[i][1]?.toLowerCase();
    // A picture, a style and the like are one piece, never looked into.
    if (tag && /^(svg|style|script|pre)$/.test(tag) && !raw[i][0].startsWith('</')) {
      let t = '';
      for (; i < raw.length; i++) { t += raw[i][0]; if (raw[i][0].toLowerCase() === `</${tag}>`) break; }
      out.push({ t, tag: 'svg' });
    } else out.push({ t: raw[i][0], tag, end: raw[i][0].startsWith('</') });
  }
  // A link around a whole card (a picture, a name, a text in a block of its own) is no part of a sentence.
  const open: { at: Token; block: boolean }[] = [];
  for (const x of out) {
    if (!x.tag || x.tag === 'svg') continue;
    if (!INLINE.test(x.tag)) open.forEach((o) => { o.block = true; });
    else if (!x.end) open.push({ at: x, block: false });
    else { const o = open.pop(); if (o?.block) o.at.block = x.block = true; }
  }
  return out;
};
const words = (t: string) => t.replace(/<[^>]+>|&[a-z#0-9]+;/gi, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
const squeeze = (t: string) => t.replace(/[ \n\t]+/g, ' ').trim();

export type Lookup = (key: string) => string | undefined;
/** Every passage goes through `say`, with its English as the files write it. */
const passages = (html: string, say: (key: string, attribute?: boolean) => string): string => {
  const run = (list: Token[]): string => {
    const text = list.map((x) => x.t).join('');
    if (!/\p{L}/u.test(text.replace(/<[^>]+>/g, ''))) return text;
    // Without a word outside the inner tags these are neighbours (links of a row), not one sentence: each by itself.
    let deep = 0, bare = false; const parts: Token[][] = [];
    for (const x of list) {
      if (x.tag && x.tag !== 'svg' && !x.end) deep++;
      if (!deep || !parts.length || (deep === 1 && x.tag && !x.end && x.tag !== 'svg')) parts.push([]);
      parts[parts.length - 1].push(x);
      if (!deep && !x.tag && /[\p{L}\p{N}]/u.test(x.t)) bare = true;
      if (x.end) deep--;
    }
    if (!bare) return parts.map((p) => {
      if (p.length < 3 || !p[0].tag || p[0].tag === 'svg') return p.map((x) => x.t).join('');
      if (CLOSED.test(p[0].tag)) return p.map((x) => x.t).join('');
      return p[0].t + run(p.slice(1, -1)) + p[p.length - 1].t;
    }).join('');
    const tags: { open: string; close: string }[] = [], open: (number | '')[] = [];
    const key = list.map((x) => {
      if (!x.tag) return x.t;
      if (x.end) { const n = open.pop(); return n ? `</${n}>` : x.t; }
      if (x.tag !== 'svg' && /^<[a-z]+>$/i.test(x.t)) { open.push(''); return x.t; }
      tags.push({ open: x.t, close: x.tag === 'svg' ? '' : `</${x.tag}>` });
      if (x.tag === 'svg') return `<${tags.length}/>`;
      open.push(tags.length); return `<${tags.length}>`;
    }).join('');
    const said = say(squeeze(key)).replace(/<(\/?)(\d+)(\/?)>/g, (_, end, n) => (end ? tags[n - 1].close : tags[n - 1].open));
    return /^\s*/.exec(key)![0] + said + /\s*$/.exec(key)![0];
  };
  let out = '', held: Token[] = [];
  const flush = () => { out += run(held); held = []; };
  for (const x of cut(html)) {
    if (x.tag && x.tag !== 'svg' && (x.block || !INLINE.test(x.tag))) { flush(); out += x.t; } else held.push(x);
  }
  flush();
  // What is read aloud or shown on a pause of the mouse.
  for (const name of ['alt', 'title', 'aria-label']) out = out.replace(new RegExp(`(<[a-z][^>]*? ${name}=")([^"]*\\p{L}[^"]*)"`, 'giu'), (_, a, t) => `${a}${say(t, true).replace(/<[^>]+>/g, '')}"`);
  return out;
};

// ---------- the files ----------
const files = new Map<string, Record<string, string>>();
export const fileOf = (code: string) => fileURLToPath(new URL(`./lang/${code}.json`, import.meta.url));
const dictionary = (code: string): Record<string, string> => {
  if (!files.has(code)) { let d = {}; try { d = JSON.parse(readFileSync(fileOf(code), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; } files.set(code, d); }
  return files.get(code)!;
};
const tagsOf = (t: string) => (t.match(/<[^>]+>/g) ?? []).sort().join();
/** A name with nothing to translate: the same in every language. */
const SAME = /^(GateCape|Android|FreeBSD|Linux|macOS|Windows|iPhone|iPad|Share.IT|PhotoEdit|MultiAI|Astro|eBook|Git|DJ|Sudoku|MLS|OpenMLS|[A-Z]{2,4}|\p{L}|[^\p{L}]*)$/u;
/** The names of the apps, the longest first, so that "Boats" is not found as "Boat". */
const APPS = [...SITE_GAMES, ...SITE_TOOLS].map((x) => x.name).sort((a, b) => b.length - a.length);
/** A passage in the form that stands for every app, and the app it was. */
export const general = (key: string): [key: string, app: string] | undefined => {
  for (const app of APPS) for (let at = key.indexOf(app); at >= 0; at = key.indexOf(app, at + 1)) {
    if (/[\p{L}\p{N}]/u.test(key[at - 1] ?? '') || /[\p{L}\p{N}]/u.test(key[at + app.length] ?? '')) continue;
    return [key.slice(0, at) + '{app}' + key.slice(at + app.length), app];
  }
};
const lookup = (code: string): Lookup => {
  const d = dictionary(code);
  const find = (key: string): string | undefined => {
    if (d[key] !== undefined) return d[key];
    if (SAME.test(key)) return key;
    const n: string[] = [], t = d[key.replace(/\d+/g, (x) => { n.push(x); return '{n}'; })];
    if (n.length && t !== undefined) return t.replace(/\{n\}/g, () => n.shift()!);
    const g = general(key);
    // A name with no translation is the same in every language.
    return g && d[g[0]]?.replace('{app}', () => d[g[1]] ?? g[1]);
  };
  return find;
};
export interface Gap { key: string; page: string }

interface Words { path: string; title: string; description: string; keywords?: string[]; body: string; ld?: object }
export interface Translated<T> { page: T; share: number; gaps: Gap[]; used: Set<string> }
export const translatePage = <T extends Words>(p: T, code: string): Translated<T> => {
  const find = lookup(code), gaps: Gap[] = [], used = new Set<string>(), plain = new Map<string, string>(); let all = 0, done = 0;
  const say = (key: string, attribute = false) => {
    used.add(key);
    const t = find(key), n = words(key); all += n;
    if (t === undefined) { gaps.push({ key, page: p.path }); return !attribute && n > 3 ? `<span lang="en" dir="ltr">${key}</span>` : key; }
    if (tagsOf(t) !== tagsOf(key)) throw new Error(`info/lang/${code}.json: other tags than in the English text: ${key}`);
    done += n; plain.set(strip(key), strip(t)); return t;
  };
  const strip = (t: string) => t.replace(/<[^>]+>/g, '');
  const head = (t: string) => { used.add(t); const s = find(t); all += words(t); if (s === undefined) gaps.push({ key: t, page: p.path }); else done += words(t); return s ?? t; };
  const title = head(p.title), description = head(p.description), body = passages(p.body, say);
  // The facts for search engines: only when each sentence in them is known; half a translation would be worse than none.
  let whole = true;
  const facts = (v: unknown, name = ''): unknown => {
    if (Array.isArray(v)) return v.map((x) => facts(x, name));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, facts(x, k)]));
    if (typeof v !== 'string' || !/^(name|text|description|slogan|featureList)$/.test(name)) return v;
    used.add(v);
    const e = v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), t = plain.get(v) ?? plain.get(e) ?? find(v) ?? find(e);
    if (t === undefined) whole = false;
    return t ?? v;
  };
  const ld = p.ld && facts(p.ld);
  // Keywords are the English searches; the words of the page itself are enough in the others.
  return { page: { ...p, title, description, body, keywords: undefined, ld: whole && ld ? (Array.isArray(ld) ? ld.map((x, i) => (i ? x : { ...x, inLanguage: code })) : { ...ld, inLanguage: code }) : undefined }, share: all ? done / all : 1, gaps, used };
};
/** The frame around a page (header and footer). */
export const translateHtml = (html: string, code: string, gaps?: Gap[], used?: Set<string>): string => passages(html, (key) => { used?.add(key); const t = lookup(code)(key); if (t === undefined) gaps?.push({ key, page: 'frame' }); return t ?? key; });

/** The pages of the site in every language they are ready in. */
export interface Edition<T> { code: string; pages: T[]; forward: string[]; gaps: Gap[]; used: Set<string> }
export const editions = <T extends Words>(pages: T[]): Edition<T>[] => OTHERS.map(({ code }) => {
  const e: Edition<T> = { code, pages: [], forward: [], gaps: [], used: new Set() };
  for (const p of pages.filter((x) => !ENGLISH_ONLY.includes(x.path))) {
    const t = translatePage(p, code);
    e.gaps.push(...t.gaps); t.used.forEach((x) => e.used.add(x));
    if (t.share >= MOSTLY) e.pages.push(t.page); else e.forward.push(p.path);
  }
  return e;
});
/** Links from a translated page to a page that exists in its language stay in it. An app itself opens on its English page. */
export const keepLanguage = (html: string, code: string, ready: Set<string>) => html.replace(/(<a\b[^>]*? href=")(\/[^"#?]*)(?!#(?:play|try)"|[^"#?])/g, (all, a, path) => (ready.has(path) ? `${a}/${code}${path}` : all));
