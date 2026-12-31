// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureDelete, secureGet, secureSet, secureWritten } from '../storage';
import { SKINS, backgroundScopes, bgFor, loadBackgrounds, setBackground, setSkin, setTheme, type Skin } from '../theme';
import { setMusic } from '../gameMusic';
import { setSound } from '../gameSound';
import { setMessageSound } from '../messageSound';
import { setAnimWanted } from '../animEmoji';
import { dbName, ownKey } from '../accounts';
import { LOOK_KEY } from '../figure/look';
import { FULL, FULL_OK, putFull } from '../fullWindow';
import { COLS, COLS_OK, putCols } from '../mailCols';
import { FAVORITES, favoritesOk, joinFavorites, setFavorites } from '../favorites';
import { OPENED, OPENED_OK } from '../opened';
import { arrived, docsChanged, sound, type ToolItem } from './changed';
import type { DocSync } from './docs';

/**
 * The choices of the app and what the games hold, the same on all of a person's devices, all the time: Night Mode, the
 * skin, the backgrounds of the chats, the sound choices, the rules that were read, the languages of the Translator, and
 * every game's best results and the game that was left open.
 *
 * None of these keeps a version of its own, and they are written in many places. So this file looks at them: when one
 * differs from what it was when it was last looked at, it gets a newer version and goes to the other devices, where the
 * newest wins. It travels like the documents (./docs.ts): lists carry the version only, a device asks for what is newer.
 *
 * Only what is named here travels. No secret is among it: passwords and keys are in the Vault, the App Lock and the
 * accounts of Money stay where they are.
 */
/** Every game's own place in the encrypted store of the device, and the Translator's choice of languages. */
export const GAME_KEYS = ['blocks', 'bricks', 'cellars', 'claim', 'coconuts', 'crates', 'doubles', 'fives', 'hanoi', 'homeguard', 'kingdoms', 'empires', 'fashion', 'maze', 'mines', 'penguins', 'pit', 'pizza', 'preferans', 'python', 'rooftops', 'rotors', 'salvo', 'skyguard', 'solitaire', 'sudoku', 'trains', 'ahoy', 'bomber', 'buggies', 'builder', 'volley'];
const SECURE = [...GAME_KEYS, 'translate', 'mailtree'];
/** The largest single thing that travels, in characters, and how many chats bring their own background. */
export const KEPT_LIMIT = 1_000_000, BG_CHATS = 100;
/** All photos of backgrounds together: a device that was just added gets them all. */
export const BG_ALL = 20_000_000;

/**
 * What in a game's store is a record: it is never lost to another device. Of two devices the better one stays, also
 * when the rest of the store (the game that was left open, the last choice) is taken from the newer one.
 * hi: the larger number. lo: the smaller one, 0 means none yet. Maps: the same for every entry of a table or a list.
 * pairs: every number of an entry on its own. by t: the entry with the smaller `t`, whole. all: both lists together.
 * pages: a list of things with the time `at` they were kept: both lists together, without those either device took out
 * (their times stand in the store's `gone`), newest first.
 */
type Record_ = 'hi' | 'lo' | 'hi map' | 'lo map' | 'lo pairs' | 'lo by t' | 'all' | 'pages';
const BEST: { best: Record_ } = { best: 'hi' }, BEST_MAP: { best: Record_ } = { best: 'hi map' };
export const RECORDS: Record<string, Record<string, Record_>> = {
  blocks: BEST, bricks: BEST, cellars: BEST, claim: BEST, fives: BEST, maze: BEST, pit: BEST, python: BEST, rooftops: BEST, skyguard: BEST, bomber: BEST, builder: BEST, fashion: { best: 'hi', book: 'pages' },
  coconuts: BEST_MAP, trains: BEST_MAP, doubles: BEST_MAP, penguins: BEST_MAP,
  homeguard: { best: 'hi', found: 'all' }, ahoy: { best: 'hi', wins: 'hi' }, volley: { best: 'hi map', wins: 'hi map' },
  kingdoms: { best: 'hi map', won: 'hi' }, empires: BEST_MAP, preferans: { best: 'hi map', won: 'hi', played: 'hi', hints: 'hi' },
  mines: { best: 'lo map' }, crates: { best: 'lo map' }, buggies: { best: 'lo map' }, sudoku: { best: 'lo map', won: 'hi map' },
  hanoi: { best: 'lo pairs' }, solitaire: { best: 'lo by t', won: 'hi map' }, pizza: { stars: 'hi map' },
};
/** How many pages a joined list holds, and how many taken out ones are remembered. */
export const PAGES_MAX = 80, GONE_MAX = 200;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const hi = (a: unknown, b: unknown) => Math.max(num(a), num(b));
const lo = (a: unknown, b: unknown) => (num(a) && num(b) ? Math.min(num(a), num(b)) : num(a) || num(b));
const table = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const names = (...x: unknown[]) => [...new Set(x.flatMap((o) => (table(o) ? Object.keys(o) : [])))].filter((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype').slice(0, 2000);
/** One record of what came, with what is here. What came is given back untouched where it is as good or better. */
function better(how: Record_, here: unknown, came: unknown): unknown {
  if (how === 'hi' || how === 'lo') { const v = (how === 'hi' ? hi : lo)(here, came); return v === num(came) ? came : v; }
  if (how === 'all') {
    if (!Array.isArray(here)) return came;
    const list = Array.isArray(came) ? [...came] : [];
    for (const x of here) if (typeof x === 'string' && x.length <= 60 && list.length < 500 && !list.includes(x)) list.push(x);
    return list.length === (Array.isArray(came) ? came.length : -1) ? came : list;
  }
  if (!table(here)) return came;
  const out: any = Array.isArray(came) ? [...came] : table(came) ? { ...came } : Array.isArray(here) ? [] : {}, was: any = table(came) ? came : {};
  let other = !table(came);
  for (const k of names(came, here)) {
    const a = (here as any)[k], b = was[k];
    let v: unknown = b;
    if (how === 'hi map' || how === 'lo map') v = better(how === 'hi map' ? 'hi' : 'lo', a, b);
    else if (how === 'lo by t') v = table(a) && num(a.t) && (!table(b) || !num(b.t) || num(a.t) < num(b.t)) ? { ...a } : b;
    else if (table(a)) { const pair: any = table(b) ? { ...b } : {}; let moved = !table(b); for (const f of names(a, b)) { const x = lo(a[f], pair[f]); if (x !== num(pair[f])) { pair[f] = x; moved = true; } } if (moved) v = pair; }
    if (v !== b) { out[k] = v; other = true; }
  }
  return other ? out : came;
}
/** The pages of this device joined into the store that came (`out`); true when that changed something. */
function pages(f: string, here: Record<string, unknown>, out: Record<string, unknown>): boolean {
  const list = (x: unknown) => (Array.isArray(x) ? x : []), times = (x: unknown) => list(x).slice(0, GONE_MAX).map(num).filter(Boolean);
  const came = list(out[f]), old = times(out.gone), gone = [...new Set([...old, ...times(here.gone)])].sort((a, b) => b - a).slice(0, GONE_MAX);
  const at = (x: unknown) => (table(x) ? num(x.at) : 0), has = new Set(came.map(at));
  const mine = list(here[f]).filter((x) => at(x) && !has.has(at(x)));
  const all = [...came, ...mine].filter((x) => !gone.includes(at(x)));
  if (gone.length === old.length && all.length === came.length && !mine.length) return false;
  out[f] = all.sort((a, b) => at(b) - at(a)).slice(0, PAGES_MAX); out.gone = gone;
  return true;
}
/** The store of a game as it came from another device, with the records of this device that are better. */
export function withRecords(game: string, here: unknown, came: Record<string, unknown>): Record<string, unknown> {
  const rules = Object.hasOwn(RECORDS, game) ? RECORDS[game] : undefined;
  if (!rules || !table(here) || Array.isArray(here)) return came;
  const out = { ...came };
  let other = false;
  for (const [f, how] of Object.entries(rules)) {
    if (how === 'pages') { if (pages(f, here, out)) other = true; continue; }
    const v = better(how, here[f], came[f]); if (v !== came[f]) { out[f] = v; other = true; }
  }
  return other ? out : came;
}

/** Two lists of names, as one. */
const together = (here: string | null, came: string | null) => [...new Set(`${here ?? ''} ${came ?? ''}`.split(' ').filter(Boolean))].sort().join(' ') || null;
const onOff = (v: string | null) => v === null || v === 'off';
/** The choices in the browser's own store: what a value may be, and how it is put in force. Without `set` it is written as it is. */
const LOCAL: Record<string, { ok: (v: string | null) => boolean; /** Where it is kept, when that is not under its own name. */ at?: () => string; set?: (v: string | null) => void; /** What is here stays, and what comes is added. */ join?: (here: string | null, came: string | null) => string | null }> = {
  'capetown.theme': { ok: (v) => v === null || v === 'light', set: (v) => setTheme(v === 'light' ? 'light' : 'dark') },
  'capetown.skin': { ok: (v) => v === null || SKINS.some((k) => k.id === v), set: (v) => setSkin((v ?? 'classic') as Skin) },
  'capetown.gamemusic': { ok: onOff, set: (v) => setMusic(v !== 'off') },
  'capetown.gamesound': { ok: onOff, set: (v) => setSound(v !== 'off') },
  'capetown.messagesound': { ok: onOff, set: (v) => setMessageSound(v !== 'off') },
  'capetown.animemoji': { ok: onOff, set: (v) => setAnimWanted(v !== 'off') },
  'capetown.recmode': { ok: (v) => v === null || v === 'round' || v === 'voice' },
  'capetown.fives.signs': { ok: (v) => v === null || v === '1' },
  // The background in calls. A picture of one's own is never kept, so it is none of this.
  'capetown.callbg': {
    ok: (v) => { if (v === null) return true; try { const b = JSON.parse(v); return v.length <= 200 && (v === '{"kind":"none"}' || v === '{"kind":"blur"}' || (b?.kind === 'scene' && typeof b.id === 'string' && /^[a-z0-9-]{1,40}$/.test(b.id) && v === JSON.stringify({ kind: 'scene', id: b.id }))); } catch { return false; } },
    // Written at once; the part of the calls, if it is loaded, takes it over, and checks the name of the scene itself.
    set: (v) => {
      if (v === null) localStorage.removeItem('capetown.callbg'); else localStorage.setItem('capetown.callbg', v);
      void import('../callBackground').then((m) => { const b = v ? JSON.parse(v) : { kind: 'none' }; if (b.kind !== 'scene' || m.SCENES.some((x) => x.id === b.id)) m.setBackdrop(b); }).catch(() => {});
    },
  },
  // The village of apps: hidden from the others (`unseen`), chosen under the words that also let the place be told as a
  // shadow (`hidden`, lib/city/ghost.ts), and that the notice about being seen was read.
  'capetown.city.unseen': { ok: (v) => v === null || v === '1' },
  'capetown.city.hidden': { ok: (v) => v === null || v === '1' },
  'capetown.city.told': { ok: (v) => v === null || v === '1' },
  // The later notice, that visitors with no account see one too, was agreed to; and no talks with them.
  'capetown.city.open': { ok: (v) => v === null || v === '1' },
  'capetown.city.notalk': { ok: (v) => v === null || v === '1' },
  // VR chat as two pictures side by side: seen with relaxed eyes (nothing kept) or with crossed ones.
  'capetown.vr.pair': { ok: (v) => v === null || v === 'cross' },
  // My figure in 3D (lib/figure/look.ts): one sign per choice.
  'capetown.figure': { ok: (v) => v === null || /^[0-9a-z]{14}$/.test(v), set: (v) => { if (v === null) localStorage.removeItem(LOOK_KEY); else localStorage.setItem(LOOK_KEY, v); window.dispatchEvent(new Event('capetown-figure')); } },
  // Which tools fill the whole browser window (ui/Full.tsx).
  [FULL]: { ok: (v) => v === null || FULL_OK.test(v), set: putFull },
  // How wide the columns of Mail are (ui/MailCols.tsx).
  [COLS]: { ok: (v) => v === null || COLS_OK.test(v), set: putCols },
  // How many rows a page of DB has (ui/DbGrid.tsx).
  'capetown.db.rows': { ok: (v) => v === null || v === '50' || v === '200' || v === '1000' },
  // How FM shows its panels, and in which order (lib/fm/look.ts).
  'capetown.fm': { ok: (v) => v === null || /^(brief|full)\.(name|type|size|time)\.(up|down)$/.test(v) },
  // How the Calendar and Tasks were last looked at.
  'capetown.calview': { ok: (v) => v === null || v === 'month' || v === 'week' || v === 'day' || v === 'list', at: () => `${dbName()}.calview` },
  'capetown.tasks.view': { ok: (v) => v === null || /^[A-Za-z0-9_-]{1,80}$/.test(v), at: () => `${dbName()}.tasks.view` },
  'capetown.code.wrap': { ok: (v) => v === null || v === '0' || v === '1' },
  // How eBook shows a page (lib/ebook/look.ts, which checks every piece of it again when it reads it).
  'capetown.ebook.look': { ok: (v) => { if (v === null) return true; try { const o = JSON.parse(v); return v.length <= 300 && !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every((x) => typeof x === 'number' || (typeof x === 'string' && x.length <= 12)); } catch { return false; } } },
  'capetown.emoji.recent': { ok: (v) => { if (v === null) return true; try { const a = JSON.parse(v); return v.length <= 2000 && Array.isArray(a) && a.length <= 40 && a.every((x) => typeof x === 'string' && x.length <= 32); } catch { return false; } } },
  // The games and tools that were ever opened (lib/opened.ts): together, those of all devices of this account, whose list stands under its own name.
  [OPENED]: { ok: (v) => v === null || OPENED_OK.test(v), join: together },
  // The stars of Apps (lib/favorites.ts): for every app the later press counts, whichever device it was on.
  [FAVORITES]: { ok: favoritesOk, join: joinFavorites, set: setFavorites },
  // Rules of games that were read on any device are not shown again on another.
  'capetown.rules': { ok: (v) => v === null || (v.length <= 2000 && /^[a-z0-9 -]*$/.test(v)), join: together },
};
/** Money: which entry of the Vault holds the bank's token (its name in the Vault, never the token) and the currency of the sum. What the bank answered stays where it was asked. */
const MONEY = 'm:money';
const moneyNow = async (): Promise<unknown> => { const x = await secureGet<any>('money').catch(() => undefined); return table(x) && typeof x.entry === 'string' && x.entry.length <= 100 ? { entry: x.entry, show: Number.isInteger(x.show) ? x.show : 0 } : null; };
const scopeOk = (s: string) => s === 'all' || /^[A-Za-z0-9_-]{1,80}$/.test(s);
/** A photo as the app itself makes one for a background: a JPEG, PNG or WebP picture inside the address, nothing else. */
const photoOk = (p: unknown): p is string => typeof p === 'string' && p.length <= KEPT_LIMIT && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p);
const rule = (k: string) => (Object.hasOwn(LOCAL, k) ? LOCAL[k] : undefined);
const place = (k: string): string => rule(k)?.at?.() ?? ownKey(k);
const local = (k: string): string | null => { try { return localStorage.getItem(place(k)); } catch { return null; } };

interface State { /** The version of each thing. */ v: Record<string, number>; /** What each was when it was last looked at, in a few letters. */ h: Record<string, string>; owed: string[]; /** Everything was looked at once: what appears from now on is new. */ seen?: true }
const KEY = 'kept-sync', WAIT = 15_000, LOOK_MS = 20_000;
function mark(s: string): string { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return `${s.length}.${h.toString(36)}`; }
/**
 * The version of something that was there before the devices shared it. It comes from what the thing is, so that two
 * devices that hold the same agree at once, and of two that differ both take the same one. Any real change is later.
 */
const before = (m: string) => 1000 + (parseInt(m.split('.')[1], 36) % 1_000_000);

let everything = true;
const written = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();
const turn = <R>(f: () => Promise<R>): Promise<R> => { const p = queue.then(f, f); queue = p.catch(() => {}); return p; };
const read = async (): Promise<State> => { const s = await secureGet<Partial<State>>(KEY).catch(() => undefined); return { v: Object.assign(Object.create(null), s?.v), h: Object.assign(Object.create(null), s?.h), owed: Array.isArray(s?.owed) ? [...s!.owed!] : [], ...(s?.seen ? { seen: true as const } : {}) }; };

/** What a thing is now. Undefined: it is not there and nothing is said about it. Null: it is at its standard. */
async function now(id: string): Promise<unknown> {
  // An account whose 3D person was never chosen here says nothing of it, so that it takes away no choice made elsewhere.
  if (id === 'l:capetown.figure') return local('capetown.figure') ?? undefined;
  if (id.startsWith('l:')) return rule(id.slice(2)) ? local(id.slice(2)) : undefined;
  if (id.startsWith('s:')) { const v = SECURE.includes(id.slice(2)) ? await secureGet<unknown>(id.slice(2)).catch(() => undefined) : undefined; return v === null ? undefined : v; }
  if (id === MONEY) return moneyNow();
  if (id.startsWith('bg:')) {
    const scope = id.slice(3), b = bgFor(scope === 'all' ? undefined : scope);
    if (scope !== 'all' && !b.own) return null;
    if (b.bg.kind === 'default') return null;
    return b.bg.kind === 'photo' ? (b.photo ? { bg: b.bg, photo: b.photo } : undefined) : { bg: b.bg };
  }
  return undefined;
}
/** Looks at everything: what is new or other than before gets a version. True: something is owed to the other devices. */
async function look(s: State): Promise<boolean> {
  await loadBackgrounds().catch(() => {});
  // The encrypted store is read where something was written since the last look, and whole at the first look and when the page comes back.
  const whole = everything || !s.seen, wrote = new Set(written);
  everything = false; written.clear();
  const bgs = whole || [...wrote].some((n) => n.startsWith('chatbg'));
  const ids = new Set<string>([...Object.keys(LOCAL).map((k) => `l:${k}`), ...SECURE.filter((k) => whole || wrote.has(k)).map((k) => `s:${k}`), ...(whole || wrote.has('money') ? [MONEY] : []), ...(!bgs ? [] : [...backgroundScopes().slice(0, BG_CHATS + 1).map((x) => `bg:${x}`), ...Object.keys(s.v).filter((id) => id.startsWith('bg:'))])]);
  let moved = false;
  for (const id of ids) {
    const d = await now(id);
    if (d === undefined) continue;
    let text: string; try { text = JSON.stringify(d); } catch { continue; }
    if (text.length > KEPT_LIMIT) continue;
    const m = mark(text);
    if (s.h[id] === m) continue;
    // A standard that was never anything else loses to any choice that another device made.
    if (!s.seen && s.h[id] === undefined && d === null) { s.h[id] = m; s.v[id] = 1; moved = true; continue; }
    const fresh = !s.seen && s.h[id] === undefined;
    s.v[id] = fresh ? before(m) : Math.max(Date.now(), (s.v[id] ?? 0) + 1);
    if (!fresh && !s.owed.includes(id)) s.owed.push(id);
    s.h[id] = m; moved = true;
  }
  if (moved || !s.seen) { s.seen = true; await secureSet(KEY, s); }
  return s.owed.length > 0;
}
/** Puts in force what another device holds. False: it is not something this device takes. */
async function put(id: string, d: unknown): Promise<boolean> {
  if (id.startsWith('l:')) {
    const k = id.slice(2), r = rule(k);
    if (!r || !(d === null || typeof d === 'string') || !r.ok(d)) return false;
    const v = r.join ? r.join(local(k), d) : d;
    if (r.set) r.set(v); else if (v === null) localStorage.removeItem(place(k)); else localStorage.setItem(place(k), v);
    return true;
  }
  if (id.startsWith('s:')) {
    const k = id.slice(2);
    if (!SECURE.includes(k) || d === null || typeof d !== 'object' || Array.isArray(d) || JSON.stringify(d).length > KEPT_LIMIT) return false;
    await secureSet(k, withRecords(k, await secureGet<unknown>(k).catch(() => undefined), d as Record<string, unknown>));
    return true;
  }
  if (id === MONEY) {
    const x = d as any, here = await secureGet<any>('money').catch(() => undefined);
    if (x === null) { if (here != null) await secureDelete('money'); return true; }
    if (!table(x) || typeof x.entry !== 'string' || !x.entry || x.entry.length > 100 || !Number.isInteger(x.show) || (x.show as number) < 0 || (x.show as number) > 999) return false;
    // Another entry of the Vault is another connection: what the bank answered for the old one is not kept under it.
    await secureSet('money', table(here) && here.entry === x.entry ? { ...here, show: x.show } : { entry: x.entry, show: x.show, rows: {} });
    return true;
  }
  if (id.startsWith('bg:')) {
    const scope = id.slice(3), x = d as any;
    if (!scopeOk(scope)) return false;
    await loadBackgrounds();
    if (x === null) { await setBackground(scope, scope === 'all' ? { kind: 'default' } : null); return true; }
    if (!x || typeof x !== 'object' || !x.bg || typeof x.bg !== 'object') return false;
    if (scope !== 'all' && !bgFor(scope).own && backgroundScopes().length > BG_CHATS) return false;
    if (x.bg.kind === 'photo') {
      if (!photoOk(x.photo)) return false;
      const others = backgroundScopes().filter((o) => o !== scope).reduce((n, o) => n + (bgFor(o === 'all' ? undefined : o).photo?.length ?? 0), 0);
      if (others + x.photo.length > BG_ALL) return false;
      await setBackground(scope, x.bg, x.photo); return true;
    }
    if (x.bg.kind === 'preset') { await setBackground(scope, x.bg); return true; }
    return false;
  }
  return false;
}

let timer: ReturnType<typeof setTimeout> | undefined, taking = false;
const tell = () => { for (const f of [...docsChanged]) try { f(); } catch (e) { console.warn(e); } };
const soon = (ms = WAIT) => { clearTimeout(timer); timer = setTimeout(() => { void turn(async () => look(await read())).then((owed) => { if (owed) tell(); }, () => {}); }, ms); };
// A game wrote its place: looked at once it has been quiet for a while. The browser's own store tells nobody, so it is looked at now and then.
secureWritten.add((name) => { if (taking || !(SECURE.includes(name) || name === 'money' || name.startsWith('chatbg'))) return; written.add(name); soon(); });
if (typeof document !== 'undefined') {
  setInterval(() => { if (!document.hidden) soon(0); }, LOOK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) everything = true; soon(0); });
}

const item = async (id: string, s: State): Promise<ToolItem | null> => { const d = await now(id); return d === undefined || !sound(s.v[id]) ? null : { k: 'kept', id, v: s.v[id], d }; };
export const keptDocs: DocSync = {
  k: 'kept',
  changed: async () => { soon(); },
  removed: async () => { soon(); },
  heads: () => turn(async () => { const s = await read(); await look(s); return Object.entries(s.v).filter(([, v]) => sound(v)).map(([id, v]) => ({ k: 'kept', id, v })); }),
  owed: () => turn(async () => {
    const s = await read(); await look(s);
    const items = (await Promise.all(s.owed.map((id) => item(id, s)))).filter((i): i is ToolItem => !!i);
    return {
      items,
      // What changed again while this was on its way is still owed.
      done: () => turn(async () => { const t = await read(); t.owed = t.owed.filter((id) => { const i = items.find((x) => x.id === id); return !!i && t.v[id] !== i.v; }); await secureSet(KEY, t); }),
    };
  }),
  full: (ids) => turn(async () => { const s = await read(); await look(s); return (await Promise.all(ids.map((id) => item(id, s)))).filter((i): i is ToolItem => !!i); }),
  take: (items) => turn(async () => {
    const mine = items.filter((i) => i.k === 'kept' && typeof i.id === 'string' && i.id.length <= 120 && sound(i.v));
    if (!mine.length) return { changed: false, want: [] };
    // What changed here a moment ago gets its version first, so that it is not lost to something older.
    const s = await read(); await look(s);
    const want: string[] = [];
    let changed = false;
    taking = true;
    try {
      for (const i of mine) {
        if ((s.v[i.id] ?? 0) >= i.v) continue;
        if (i.d === undefined) { want.push(i.id); continue; }
        if (!(await put(i.id, i.d).catch((e) => { console.warn('a choice from another device was not taken', i.id, e); return false; }))) continue;
        const d = await now(i.id), m = mark(JSON.stringify(d ?? null));
        // Joined with what was here (the rules that were read): the joined one is newer than both.
        const joined = m !== mark(JSON.stringify(i.d));
        s.v[i.id] = joined ? Math.max(Date.now(), i.v + 1) : i.v; s.h[i.id] = m;
        s.owed = s.owed.filter((x) => x !== i.id); if (joined) s.owed.push(i.id);
        changed = true;
      }
    } finally { taking = false; }
    await secureSet(KEY, s);
    if (s.owed.length) soon();
    if (changed) arrived();
    return { changed, want };
  }),
};
