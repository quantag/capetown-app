// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { AIR_S, BENCH, BOAT, CHART, CUBES, EGG, EYE, FOOD, GLASS, GOALS, HP, HUNGRY, ISLES, KILN, MOBS, NAMES, RECIPES, SIZE, SLING, SLOTS, STEP, STONE, WATER, WOOL, arrive, build, cell, count, editsOf, hold, isKept, isNight, isleAt, isleOf, keep, lacks, lasts, look, lookBoat, lookMob, make, makeWorld, near, newGame, nextGoal, pickCube, putBack, resume, roam, run, seen, send, shift, tool, toss, waits, wake, type Bag, type Game, type Happened, type Input, type KeptWorld, type Mode, type Recipe, type Stack, type Tool } from '../lib/games/builder';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureDelete, secureGet, secureSet } from '../lib/storage';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';
import { withRules } from './Rules';
import { signOf, toolSign } from './builder3d/tiles';
import type { IsleHost, IsleVisit, Terms, Together } from '../lib/builderSession';
import type { Conversation } from '../lib/engine';
import type { View } from './builder3d/view';
import poster from './builder3d/poster.webp';

const KEY = 'builder', BEFORE = 'builder-before';
/** Playing together: what is only in the messenger (ui/BuilderTogether.tsx), loaded when it is wanted. */
export type Kit = typeof import('./BuilderTogether');
export interface Friends { load: () => Promise<Kit>; title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined }
/** This window shows somebody else's island. */
export interface Visit { kit: Kit; open: (onChange: () => void, onTerms: (t: Terms) => void) => IsleVisit }
interface Kept { best: number; adventure?: KeptWorld; free?: KeptWorld }
interface Hud { mode: Mode; phase: Game['phase']; paused: boolean; hp: number; food: number; day: number; night: boolean; points: number; best: number; hold: number; slot: number; tools: string; air: number; fly: boolean; goal: number; quick: string; things: string; note: string; water: boolean; king: number; /** On the sea: where the boat looks, in steps of a sixteenth. */ row: number; boat: boolean }
/** What lies over the picture: the bag with what can be made, or the bag with an open chest. */
type Panel = 'bag' | 'chest' | null;
/** A place in the open window: in the bag, in the chest, or one of the endless cubes of Free building. */
type Spot = { in: 'bag' | 'box' | 'all'; i: number };
type Key = 'left' | 'right' | 'up' | 'down' | 'turnl' | 'turnr' | 'jump' | 'sink';
const BAG = <><path d="M6 9h12l1.500 11h-15zM9 9V7a3 3 0 0 1 6 0v2" /><path d="M9.500 13h5" /></>;
const HOME = <path d="M4 11 12 4l8 7M6 9.500V20h12V9.500M10 20v-6h4v6" />;
const WING = <path d="M12 20V5M6 11l6-6 6 6" />;
/** Why no picture can be drawn here, in words. */
const NO3D = 'This device or browser cannot draw 3D pictures (WebGL 2), which this game needs.';

/**
 * Builder, the island of cubes for one player (the world and its rules in lib/games/builder.ts, the picture in
 * ui/builder3d). On a computer the mouse looks round, its left button digs and its right one builds; on a phone the
 * left thumb walks, the right one looks round, and a cube can be held to dig it or tapped to build on it. Two worlds
 * are kept on the device, one for each way to play.
 */
function BuilderGame({ onClose, friends, visit }: { onClose: () => void; friends?: Friends; visit?: Visit }) {
  const [stage, setStage] = useState<'open' | 'menu' | 'load' | 'play'>('open');
  const [load, setLoad] = useState(0);
  const [bound, setBound] = useState('');
  const [hud, setHud] = useState<Hud | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const chest = useRef(-1);
  /** What was taken up in the window and has not been put down yet: from where, and how many of it. */
  const carry = useRef<(Spot & Stack) | null>(null);
  const press = useRef<{ at: Spot; x: number; y: number; id: number; moved: boolean } | null>(null);
  const over = useRef<Spot | null>(null);
  const ghost = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null);
  const [recipe, setRecipe] = useState('');
  const order = useRef<string[]>([]);
  const [, again] = useState(0);
  const [ask, setAsk] = useState(false);
  const [fail, setFail] = useState('');
  const game = useRef<Game | null>(null);
  /** The others on the island: the owner's side or a guest's side of the line. */
  /** Opened to others in this window: this game is counted already. */
  const openedOnce = useRef(false);
  const ses = useRef<Together | null>(null), kit = useRef<Kit | null>(visit?.kit ?? null);
  const guest = () => (ses.current && !ses.current.host ? ses.current : null), open1 = () => (ses.current?.host && ses.current.phase === 'open' ? ses.current : null);
  /** Does the island go on whatever this player does? */
  const shared = () => !!open1() || guest()?.phase === 'play';
  const [asking, setAsking] = useState(false), [crowd, setCrowd] = useState(false), [before, setBefore] = useState<{ at: number; mode: Mode; kept: KeptWorld } | null>(null), [sure, setSure] = useState(false);
  const kept = useRef<Kept>({ best: 0 });
  const paused = useRef(false);
  const note = useRef('');
  const noteAt = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  const making = useRef<Promise<View> | null>(null);
  const alive = useRef(true);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const savedAt = useRef(0);
  const keys = useRef(new Set<Key>());
  const stick = useRef({ x: 0, y: 0 });
  /** Digging: with the button (or the mouse) at the middle of the picture, or where a finger lies. */
  const dig = useRef<{ on: boolean; at: [number, number] | null }>({ on: false, at: null });
  /** The other hand, while its button is held: when it puts the next cube down. */
  const laying = useRef(0);
  const poke = useRef<[number, number, number] | null>(null);
  const held1 = useRef({ jump: false, sink: false });
  const locked = useRef(false), noLock = useRef(false), quietUnlock = useRef(false);
  const touch = useRef(typeof matchMedia === 'function' && matchMedia('(hover: none), (pointer: coarse)').matches).current;

  /** How much is left of a tool, in steps of a twentieth; nothing for what does not wear out and for a new one. */
  const wornOf = (s: Stack) => (s.w && s.w < lasts(s.k) ? Math.max(1, Math.round(s.w / lasts(s.k) * 20)) : '');
  const show = () => {
    const g = game.current; if (!g) return;
    const free = g.mode === 'free', all = (b: Bag) => b.map((s) => (s ? `${s.k}:${s.n}:${wornOf(s)}` : '')).join(' '), king = g.mobs.find((m) => m.kind === 'king');
    const n: Hud = { mode: g.mode, phase: g.phase, paused: paused.current, hp: g.hp, food: Math.ceil(g.food), day: g.day, night: isNight(g.time), points: g.points, best: g.best, hold: hold(g), slot: g.slot, tools: `${tool(g, 'pick').l}${tool(g, 'sword').l}${tool(g, 'shield').l}`, air: Math.ceil(g.me.air / AIR_S * 16), fly: g.me.fly, goal: free ? -1 : nextGoal(g), quick: g.bag.slice(0, SLOTS).map((s) => (s ? `${s.k}:${free ? '' : s.n}:${wornOf(s)}` : '0:')).join(' '), things: `${all(g.bag)}|${all(g.chests.get(chest.current) ?? [])}`, note: note.current, water: cell(g.world, Math.floor(g.me.x), Math.floor(g.me.y + EYE), Math.floor(g.me.z)) === WATER, king: king && Math.hypot(king.x - g.me.x, king.z - g.me.z) < 30 ? Math.max(1, Math.round(king.hp / MOBS.king.hp * 100)) : 0, row: g.me.boat || g.me.x < 0 || g.me.z < 0 || g.me.x > SIZE || g.me.z > SIZE ? ((Math.round((g.me.boat?.h ?? g.me.yaw) / Math.PI * 8) % 16) + 16) % 16 : -1, boat: !!g.me.boat };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const save = () => {
    const g = game.current; if (!g || g.phase === 'ready' || visit) return; savedAt.current = performance.now();
    if (g.phase === 'out') wakeCopy(g); else kept.current[g.mode] = keep(g);
    kept.current.best = Math.max(kept.current.best, g.best);
    const copy = { ...kept.current }; saving.current = saving.current.then(() => secureSet(KEY, copy)).catch(() => {});
  };
  /** Closed while knocked out: the next visit begins after waking up. */
  const wakeCopy = (g: Game) => { const c = { ...g, me: { ...g.me }, mobs: [] } as Game; wake(c); kept.current[g.mode] = keep(c); };
  const stickOff = () => { stick.current = { x: 0, y: 0 }; const p = plate.current; if (p) { p.style.left = p.style.top = ''; p.classList.remove('on'); (p.firstElementChild as HTMLElement).style.transform = ''; } };
  const letGo = () => { keys.current.clear(); dig.current = { on: false, at: null }; laying.current = 0; held1.current = { jump: false, sink: false }; stickOff(); };
  const unlock = () => { if (document.pointerLockElement) { quietUnlock.current = true; document.exitPointerLock(); } };
  const lock = () => {
    const cv = canvas.current; if (touch || !cv || document.pointerLockElement === cv) return;
    if (!cv.requestPointerLock) { noLock.current = true; return; }
    try { const p = cv.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { noLock.current = true; }); } catch { noLock.current = true; }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || g.phase !== 'play' || paused.current === on) return; paused.current = on; if (on) { letGo(); unlock(); save(); } show(); };
  const leaveChest = () => { if (chest.current >= 0) guest()?.shut(); };
  const open = (what: Panel) => { if (what) { pause(true); sortRecipes(); } carry.current = press.current = over.current = null; setPanel(what); if (!what) { leaveChest(); chest.current = -1; pause(false); canvas.current?.focus({ preventScroll: true }); lock(); } };

  /** The graphics chip and the program for the picture. Asked for as soon as the window opens, while the menu stands. */
  const picture = () => (making.current ??= (async () => {
    const cv = canvas.current!; let gl: WebGL2RenderingContext | null = null;
    try { gl = cv.getContext('webgl2', { antialias: !touch || devicePixelRatio < 2, powerPreference: 'high-performance' }); } catch { /* none here */ }
    if (!gl) throw new Error(NO3D);
    const m = await import('./builder3d/view'); return m.builder3d(cv, gl, touch);
  })());
  /** Makes an island bit by bit, so that the bar moves. Nothing if the window was closed meanwhile. */
  const grow = async (it: ReturnType<typeof makeWorld>, from: number) => {
    let r = it.next(), t = performance.now();
    while (!r.done) { if (performance.now() - t > 24) { setLoad(from + r.value * (0.55 - from)); await new Promise((q) => setTimeout(q)); if (!alive.current) return null; t = performance.now(); } r = it.next(); }
    return r.value;
  };
  /** Over the sea to the next island. While it is made nothing moves (phase 'ready'), and what was kept before stays. */
  const sail = async ([dx, dz]: [number, number]) => {
    const g = game.current, v = view.current; if (!g || !v || g.phase !== 'play') return; save(); g.phase = 'ready';
    const isle: [number, number] = [g.world.isle[0] + dx, g.world.isle[1] + dz], name = ISLES[isleAt(g.world.seed, ...isle)].name, o: Happened = {};
    setBound(seen(g).has(`${isle}`) ? name : 'an island on the horizon'); setLoad(0.04); setStage('load'); sfx('slide');
    try {
      await new Promise((q) => setTimeout(q, 30)); const world = await grow(makeWorld(g.world.seed, waits(g, isle), isle, g.world.made), 0.04); if (!world) return;
      const fresh = arrive(g, world, dx, dz, o); setLoad(0.55); if (!(await v.world(g, (d) => { if (alive.current) setLoad(0.55 + d * 0.45); return alive.current; }))) return;
      g.phase = 'play'; setStage('play'); hear(g, o); if (o.goal === undefined) sfx('level'); say(fresh ? `Land ahead: ${name}!` : isle[0] || isle[1] ? name : 'Home again'); save(); show(); canvas.current?.focus({ preventScroll: true }); if (document.hidden) pause(true);
    } catch { if (alive.current) { game.current = null; unlock(); setFail('The next island could not be made. Go on from where you were.'); setStage('menu'); } }
  };
  const enter = async (mode: Mode, seed?: number) => {
    setStage('load'); setBound(''); setLoad(0.02); setAsk(false); setPanel(null); chest.current = -1; sfx('start'); letGo(); lock();
    try {
      const old = seed === undefined ? kept.current[mode] : undefined, k = isKept(old) ? old : undefined;
      const v = await picture(); if (!alive.current) { v.dispose(); return; } view.current = v; setLoad(0.15);
      const it = makeWorld(k?.seed ?? seed ?? Math.floor(Math.random() * 2 ** 31), k ? editsOf(k) : undefined, k ? isleOf(k) : undefined, k?.v);
      const world = await grow(it, 0.15); if (!world) return;
      const g = k ? resume(world, mode, k, kept.current.best) : newGame(world, mode, kept.current.best);
      setLoad(0.55); v.fit(); if (!(await v.world(g, (d) => { if (alive.current) setLoad(0.55 + d * 0.45); return alive.current; }))) return;
      g.phase = 'play'; game.current = g; paused.current = false; note.current = '';
      if (import.meta.env.DEV) Object.assign(window, { __builder: game, __builderView: v });
      if (!k) say(mode === 'free' ? 'Every cube is yours. Build!' : 'Your island. Begin with a tree');
      setStage('play'); show(); save(); canvas.current?.focus({ preventScroll: true });
    } catch (e) { if (alive.current) { unlock(); setFail(e instanceof Error && e.message === NO3D ? NO3D : 'The picture could not be loaded. Check the connection and try again.'); making.current = null; setStage('menu'); } }
  };
  // ---- Others on the island.
  const changed = () => { if (alive.current) again((v) => v + 1); };
  /** The island goes out into a chat: whoever takes the card can come. */
  const invite = async (c: Conversation) => {
    setAsking(false); const g = game.current, k = kit.current; if (!g || !k || ses.current) return;
    try { const s = await k.openIsle(c.id, g, () => { if (s && ses.current === s && s.phase === 'error') { say(s.error); ses.current = null; setCrowd(false); if (view.current) view.current.friends = []; } changed(); }); if (!alive.current) { s.close(); return; } ses.current = s; openedOnce.current = true; if (import.meta.env.DEV) Object.assign(window, { __builderSes: s }); setCrowd(true); changed(); }
    catch (e) { say(e instanceof Error ? e.message : 'The island could not be opened.'); show(); }
  };
  const together = async () => {
    const g = game.current; if (!g || !friends) return; pause(true); if (ses.current) { setCrowd(true); return; }
    try { kit.current ??= await friends.load(); if (alive.current) setAsking(true); } catch { say('This part could not be loaded. Check the connection and try again.'); show(); }
  };
  const shutIsle = () => { const s = ses.current; if (!s) return; if (visit) { onClose(); return; } s.close(); ses.current = null; setCrowd(false); if (view.current) view.current.friends = []; readBefore(); save(); say('Your island is yours alone again'); show(); };
  const readBefore = () => { if (!visit) void secureGet<{ at: number; mode: Mode; kept: KeptWorld }>(BEFORE).then((b) => { if (alive.current) setBefore(b && isKept(b.kept) ? b : null); }).catch(() => {}); };
  const forget = () => { void secureDelete(BEFORE).catch(() => {}); setBefore(null); setSure(false); };
  const restore = () => {
    if (!before || ses.current) return; const k = kept.current[before.mode]; if (!isKept(k)) return;
    game.current = null; kept.current[before.mode] = putBack(k, before.kept); const copy = { ...kept.current }; saving.current = saving.current.then(() => secureSet(KEY, copy)).catch(() => {}); forget(); void enter(before.mode);
  };
  /** The island of somebody else has arrived: it is made here from its seed and its changes, like one's own. */
  const land = async (t: Terms) => {
    try {
      const v = await picture(); if (!alive.current) { v.dispose(); return; } view.current = v; setBound(''); setLoad(0.15); setStage('load');
      const world = await grow(makeWorld(t.seed, t.edits, t.isle, t.v), 0.15); if (!world) return; const g = newGame(world, t.mode); g.time = t.time; g.day = t.day; v.fit();
      if (!(await v.world(g, (d) => { if (alive.current) setLoad(0.55 + d * 0.45); return alive.current; }))) return; const s = guest(); if (!s || s.phase !== 'making') return;
      game.current = g; paused.current = false; s.ready(g); if (import.meta.env.DEV) Object.assign(window, { __builder: game, __builderView: v, __builderSes: s }); say(`Welcome to ${s.name}'s island`); setStage('play'); show(); canvas.current?.focus({ preventScroll: true });
    } catch (e) { if (alive.current) { setFail(e instanceof Error && e.message === NO3D ? NO3D : 'The picture could not be loaded. Check the connection and try again.'); ses.current?.close(); setStage('menu'); } }
  };
  /** What somebody else did nearby. */
  const around = (g: Game, o: Happened) => { const p = o.at ?? (o.popped?.[0] ? [o.popped[0].x, o.popped[0].y, o.popped[0].z] : null), near1 = !p || Math.hypot(p[0] - g.me.x, p[2] - g.me.z) < 18; view.current?.happened(g, { ...(o.dug ? { dug: o.dug, at: o.at } : {}), popped: o.popped }); if (near1) { if (o.dug || o.popped) sfx('pop'); if (o.put) sfx('place'); if (o.door) sfx('door'); if (o.shot) sfx('shoot'); if (o.squeak) sfx('turn'); } if (o.king) { sfx('boom'); say('The ground shakes. The King of the Grumbles is coming!'); } if (o.dawn) sfx('level'); };
  const toMenu = () => { pause(true); save(); setStage('menu'); setAsk(false); sfx('tap'); };
  const wakeUp = () => { const g = game.current; if (!g || g.phase !== 'out') return; const s = guest(); if (s) { s.wake(); sfx('start'); say('Good morning! Everything you had is still yours'); lock(); return; } wake(g); sfx('start'); say('Good morning! Everything you had is still yours'); save(); show(); canvas.current?.focus({ preventScroll: true }); lock(); };
  const choose = (slot: number) => { const g = game.current; if (!g) return; g.slot = (slot + SLOTS) % SLOTS; sfx('pick'); show(); };
  /** `first`: a fresh press, not a button that is still held. */
  const place = (at?: [number, number], first = true) => {
    const g = game.current, v = view.current, cv = canvas.current; if (!g || !v || !cv || paused.current || g.phase !== 'play') return;
    const o: Happened = {}, d = at ? v.ray(...at) : v.ray(cv.clientWidth / 2, cv.clientHeight / 2), s = guest();
    if (s) { s.use(d, first); if (first) laying.current = at ? 0 : performance.now() + 320; return; }
    build(g, d, o, first); if (first) laying.current = at ? 0 : performance.now() + 320; if (o.hard) sfx('nope'); hear(g, o); show(); opened(o);
  };
  const opened = (o: Happened) => { if (o.open) { if (o.open === 'chest') chest.current = o.chest!; sfx('flip'); open(o.open === 'chest' ? 'chest' : 'bag'); } };
  const doMake = (r: Recipe) => { const g = game.current; if (!g) return; const o: Happened = {}; carry.current = null; if (make(g, r, o)) { guest()?.make(r.id); sfx(r.tool ? 'star' : 'score'); hear(g, o); if (r.tool) { const next = makeable(g).find((x) => !x.no); setRecipe(next?.x.id ?? ''); } show(); } else sfx('nope'); };
  /** What can be made or nearly. The better tool comes after the one before it. */
  const makeable = (q: Game) => RECIPES.map((x) => ({ x, no: lacks(q, x) })).filter(({ x, no }) => !x.tool || (x.tool[1] >= tool(q, x.tool[0]).l && (x.tool[1] <= tool(q, x.tool[0]).l + 1 || no !== 'things')));
  /** What can be made now stands first. The order is found when the bag is opened and stays, so that nothing jumps about under a finger. */
  const sortRecipes = () => { const g = game.current; if (!g) return; const rank = { '': 0, bench: 1, kiln: 1, things: 2 }, l = makeable(g).sort((a, b) => rank[a.no] - rank[b.no]); order.current = l.map(({ x }) => x.id); setRecipe(l[0]?.x.id ?? ''); };

  // ---- The window with the places: a thing is dragged from place to place, or taken up with one tap and put down with the next.
  const bagOf = (g: Game, at: Spot) => (at.in === 'box' ? g.chests.get(chest.current) ?? [] : g.bag);
  const lies = (g: Game, at: Spot): Stack | null => (at.in === 'all' ? { k: at.i, n: 1 } : bagOf(g, at)[at.i] ?? null);
  const same = (a: Spot | null, b: Spot | null) => !!a && !!b && a.in === b.in && a.i === b.i;
  const take = (g: Game, at: Spot, n = Infinity) => { const s = lies(g, at); if (!s) return; carry.current = { ...at, k: s.k, n: Math.min(n, s.n) }; sfx('pick'); };
  const where = (at: Spot): ['b' | 'c', number] => [at.in === 'box' ? 'c' : 'b', at.i];
  const put = (g: Game, at: Spot, n = Infinity) => {
    const c = carry.current; if (!c) return;
    if (at.in === 'all') { carry.current = null; if (c.in === 'bag' && g.mode === 'free') { g.bag[c.i] = null; guest()?.pick(c.i, 0); } sfx('pick'); return; }
    if (c.in === 'all') { pickCube(g, c.k, at.i); guest()?.pick(at.i, c.k); carry.current = null; sfx('place'); return; }
    const went = shift(bagOf(g, c), c.i, bagOf(g, at), at.i, Math.min(n, c.n)), left = c.n - went, rest = lies(g, c);
    if (!went) { sfx('nope'); return; } guest()?.shift(where(c), where(at), went);
    carry.current = left > 0 && rest?.k === c.k ? { ...c, n: left } : null; sfx('place');
  };
  const put1 = (g: Game, at: Spot, slot: number) => { const went = shift(bagOf(g, at), at.i, g.bag, slot); if (went) guest()?.shift(where(at), ['b', slot], went); };
  const throwOut = (g: Game, at: Spot, n: number) => { const s = at.in === 'all' ? null : bagOf(g, at)[at.i], many = Math.min(n, s?.n ?? 0); if (many && toss(g, bagOf(g, at), at.i, many)) { guest()?.throwOut(where(at), many); sfx('move'); } };
  const throwCarried = () => { const g = game.current, c = carry.current; if (!g || !c) return; if (c.in !== 'all') throwOut(g, c, c.n); carry.current = null; show(); again((v) => v + 1); };
  const spotAt = (x: number, y: number): Spot | 'card' | null => { const el = document.elementFromPoint(x, y), q = el?.closest<HTMLElement>('[data-spot]'); if (q) { const [w, i] = q.dataset.spot!.split('-'); return { in: w as Spot['in'], i: Number(i) }; } return el?.closest('.bucard') ? 'card' : null; };
  const float = (x: number, y: number) => { const q = ghost.current, b = shade.current?.getBoundingClientRect(); if (q && b) q.style.transform = `translate(${x - b.left}px, ${y - b.top}px)`; };
  const tapped = (g: Game, at: Spot) => { const c = carry.current; if (!c) take(g, at); else if (same(c, at)) { carry.current = null; sfx('pick'); } else put(g, at); };
  const places = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = game.current; if (!g || press.current) return; float(e.clientX, e.clientY);
      if (e.target === e.currentTarget) { e.preventDefault(); if (carry.current) throwCarried(); else open(null); return; }
      const at = spotAt(e.clientX, e.clientY); if (!at || at === 'card') return;
      if (e.button === 2) { const s = lies(g, at); if (carry.current) { if (!same(carry.current, at)) put(g, at, 1); } else if (s) take(g, at, Math.ceil(s.n / 2)); }
      else if (e.shiftKey && !carry.current && at.in !== 'all') { send(g, bagOf(g, at), at.i, panel === 'chest' ? g.chests.get(chest.current) : undefined); guest()?.send(where(at)); sfx('place'); }
      else { press.current = { at, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } }
      show(); again((v) => v + 1);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = game.current, p = press.current; if (!g) return; float(e.clientX, e.clientY);
      if (e.pointerType === 'mouse' && !p) { const at = spotAt(e.clientX, e.clientY); over.current = at && at !== 'card' ? at : null; }
      if (p && p.id === e.pointerId && !p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) { p.moved = true; if (!carry.current) take(g, p.at); again((v) => v + 1); }
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = game.current, p = press.current; if (!g || !p || p.id !== e.pointerId) return; press.current = null;
      const at = spotAt(e.clientX, e.clientY);
      if (!p.moved) tapped(g, p.at);
      else if (!at) { throwCarried(); return; }
      else if (at !== 'card' && !same(at, carry.current)) { put(g, at); carry.current = null; } else carry.current = null;
      show(); again((v) => v + 1);
    },
    onPointerCancel: () => { press.current = carry.current = null; again((v) => v + 1); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  /** Sounds and words for what just happened. */
  const hear = (g: Game, o: Happened) => {
    view.current?.happened(g, o);
    if (o.dug) sfx(o.dug === STONE ? 'land' : o.dug === GLASS ? 'flip' : 'pop'); else if (o.squeak) sfx('turn'); else if (o.hit) sfx('stomp'); else if (o.tick) sfx('tap');
    if (o.put) sfx('place'); if (o.ate || o.heal) sfx('life'); if (o.splash) sfx('slide'); if (o.jump) sfx('move'); if (o.bounce) sfx('bounce'); if (o.land) sfx('land'); if (o.popped) sfx('pop'); if (o.door) sfx('door'); if (o.shot) sfx('shoot'); if (o.spat) sfx('move');
    if (o.got) sfx('pick'); if (o.broke) { sfx('nope'); say(`Your ${NAMES[o.broke].toLowerCase()} broke. Make a new one`); } if (o.gasp) { sfx('check'); say(touch ? 'Your air runs out: hold the arrow to swim up' : 'Your air runs out: hold Space to swim up'); }
    if (o.hungry) { sfx('check'); say(g.bag.some((s) => s && FOOD[s.k]) ? `You are hungry. Take food in your hand and ${touch ? 'tap' : 'press the right button'}` : 'You are hungry. Look for food'); } if (o.says) say(o.says); if (o.gift) { sfx('coin'); say(o.gift === WOOL ? 'Two bales of wool' : o.gift === EGG ? 'A fresh egg' : ''); }
    if (o.aboard) { sfx('door'); say(touch ? 'The stick rows and steers. Out: the arrow' : 'W and S row, A and D steer, Space gets you out'); } if (o.ashore) sfx('move'); if (o.put === BOAT) say(touch ? 'Tap the boat to get in' : 'Get in with the right button');
    if (o.night && g.mode === 'adventure') { sfx('check'); say(g.day < 2 ? 'Night falls. Monsters come out: stay in the light, or hit them' : 'Night falls. Monsters come out'); }
    if (o.slept) { sfx('level'); say(`Good morning! Day ${g.day}`); } else if (o.dawn && g.mode === 'adventure') { sfx('level'); say(`Morning! Night ${g.day} is over`); }
    if (o.king) { sfx('boom'); say('The ground shakes. The King of the Grumbles is coming!'); }
    if (o.goal !== undefined) { sfx('level'); say(GOALS[o.goal][1]); }
    if (o.hurt) { try { navigator.vibrate?.(o.out ? [60, 40, 90] : 45); } catch { /* not on this device */ } if (!o.out) sfx('hurt'); field.current?.animate?.([{ boxShadow: 'inset 0 0 90px 30px rgba(230,30,50,.75)' }, { boxShadow: 'inset 0 0 90px 30px rgba(230,30,50,0)' }], { duration: 420, pseudoElement: '::before' }); }
    if (o.out) { letGo(); unlock(); setPanel(null); sfx('over'); note.current = ''; if (g.points > 0) fameDone('builder', '', g.points); save(); }
  };

  useEffect(() => {
    alive.current = true;
    if (visit) { setStage('load'); ses.current = visit.open(changed, (t) => void land(t)); if (import.meta.env.DEV) Object.assign(window, { __builderSes: ses.current }); } else readBefore();
    if (!visit) secureGet<Kept>(KEY).catch(() => undefined).then((k) => { if (!alive.current) return; if (k && typeof k === 'object') kept.current = { best: Number(k.best) || 0, adventure: isKept(k.adventure) ? k.adventure : undefined, free: isKept(k.free) ? k.free : undefined }; setStage('menu'); });
    picture().catch(() => { making.current = null; });
    return () => { alive.current = false; save(); ses.current?.close(); ses.current = null; if (document.pointerLockElement) document.exitPointerLock(); making.current?.then((v) => v.dispose(), () => {}); view.current = null; };
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let raf = 0, last = 0, carry = 0; const mid = () => [cv.clientWidth / 2, cv.clientHeight / 2] as [number, number];
    const sized = new ResizeObserver(() => view.current?.fit()); sized.observe(cv);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current, v = view.current, dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      if (!g || !v || g.phase === 'ready') return;
      const s = ses.current, host = open1(), here = guest(), still = !!host?.frozen || !!here?.still, go = !still && ((g.phase === 'play' && (!paused.current || shared())) || (g.phase === 'out' && !!host)), d = dig.current, k = keys.current, n = (a: Key, b: Key) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0);
      const dir = v.ray(...(d.at ?? mid()));
      if (go) {
        g.me.yaw += n('turnl', 'turnr') * dt * 2.4;
        const input: Input = { side: n('right', 'left') + stick.current.x, ahead: n('up', 'down') - stick.current.y, jump: k.has('jump') || held1.current.jump, down: k.has('sink') || held1.current.sink, dig: d.on || !!poke.current, dir: poke.current ?? dir }, out: Happened = {};
        const ran = carry + dt >= STEP; carry = (here ? roam : run)(g, carry + dt, input, Math.random, out); if (ran) poke.current = null;
        hear(g, out);
        if (here) { here.dir = input.dir; here.tick(now, dt, out); for (const o of here.heard.splice(0)) { if (o.mine) { hear(g, o); opened(o); } else around(g, o); } } else if (host) { host.tick(now, out); for (const o of host.seen.splice(0)) around(g, o); }
        if (out.sail) void sail(out.sail);
        if (laying.current && now > laying.current) { laying.current = now + 190; place(undefined, false); }
        if (now - savedAt.current > 20000) save();
      } else { carry = 0; if (host) host.tick(now, {}); }
      if (s) v.friends = s.shown();
      if (note.current && now - noteAt.current > 3200) note.current = '';
      show(); v.draw(g, go ? dt : 0, { dig: go && g.phase === 'play' && (d.on || !!poke.current), dir }, false);
    };
    raf = requestAnimationFrame(frame);

    const turn = (x: number, y: number, k: number) => { const g = game.current; if (!g || paused.current || g.phase !== 'play') return; g.me.yaw -= x * k; g.me.pitch = Math.max(-1.55, Math.min(1.55, g.me.pitch - y * k)); };
    const which = (e: KeyboardEvent) => (e.key === 'Shift' ? 'sink' : ({ ArrowLeft: 'turnl', a: 'left', ArrowRight: 'turnr', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'jump', c: 'sink' } as Record<string, Key>)[keyOf(e)]);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null, g = game.current; if ((t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || !g || g.phase !== 'play' || document.querySelector('[data-racestart=isle]')) return;
      const key = keyOf(e), w = which(e); if (el.parentElement?.querySelector('[data-bubag]')) return;
      if (w && !(key === ' ' && t?.tagName === 'BUTTON' && paused.current)) { e.preventDefault(); if (!e.repeat) { if (paused.current && w !== 'sink') { pause(false); lock(); } keys.current.add(w); } return; }
      if (e.repeat) return;
      const knock = open1()?.asking()[0]; if (knock && (key === 'y' || key === 'n')) { if (key === 'y') open1()!.letIn(knock.id); else open1()!.refuse(knock.id); sfx('tap'); return; }
      if (/^[1-8]$/.test(key)) choose(Number(key) - 1);
      else if (key === 'e') { e.preventDefault(); open('bag'); }
      else if (key === 'q') { if (!paused.current) { throwOut(g, { in: 'bag', i: g.slot }, e.shiftKey ? Infinity : 1); show(); } }
      else if (key === 'u' || key === 'F11') { e.preventDefault(); el.closest('.builder')?.querySelector<HTMLElement>('[name=game-full]')?.click(); }
      else if (key === 'f' && g.mode === 'free') { g.me.fly = !g.me.fly; show(); }
      else if (key === 'p') { if (paused.current) { pause(false); lock(); } else pause(true); }
    };
    const onUp = (e: KeyboardEvent) => { const w = which(e); if (w) keys.current.delete(w); };
    const away = () => pause(true), hidden = () => { if (document.hidden) { open1()?.halt(); away(); save(); } };
    const lockChange = () => { const on = document.pointerLockElement === cv; if (on) noLock.current = false; else if (locked.current && !quietUnlock.current) pause(true); quietUnlock.current = false; locked.current = on; if (!on) { dig.current.on = false; laying.current = 0; } };
    const lockFail = () => { noLock.current = true; };

    // The mouse. Held fast by the picture it looks round freely; where a browser does not allow that, dragging turns.
    let from: { x: number; y: number; far: number } | null = null, slow: ReturnType<typeof setTimeout> | undefined;
    // Fingers on the picture: moving looks round, lying still digs what is under the finger, a short tap builds there.
    const fingers = new Map<number, { x: number; y: number; x0: number; y0: number; t: number; moved: boolean; timer?: ReturnType<typeof setTimeout> }>();
    const spot = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    /** Asked of the browser itself: its event comes only with the next picture, which can be late on a slow machine. */
    const holds = () => document.pointerLockElement === cv;
    const press = (e: PointerEvent) => {
      const g = game.current; if (!g || g.phase !== 'play') return; cv.focus({ preventScroll: true });
      if (paused.current) { pause(false); lock(); return; }
      if (e.pointerType !== 'mouse') {
        try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
        const f = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, moved: false, timer: undefined as ReturnType<typeof setTimeout> | undefined }, at = spot(e);
        f.timer = setTimeout(() => { if (!f.moved && fingers.has(e.pointerId) && !dig.current.on) dig.current = { on: true, at }; }, 230); fingers.set(e.pointerId, f); return;
      }
      if (!holds() && !noLock.current) { lock(); return; }
      if (!holds()) lock();
      if (e.button === 2) { place(holds() ? undefined : spot(e)); return; }
      if (e.button === 0) { if (holds()) dig.current = { on: true, at: null }; else { from = { x: e.clientX, y: e.clientY, far: 0 }; const at = spot(e); slow = setTimeout(() => { if (from && from.far < 6) dig.current = { on: true, at }; }, 120); } }
    };
    const slide = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        // With one button down, the browser tells of the other one as a move.
        if (holds()) { turn(e.movementX, e.movementY, 0.0023); return; }
        if (from) { from.far += Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y); if (!dig.current.on) turn(e.clientX - from.x, e.clientY - from.y, 0.005); else dig.current.at = spot(e); from.x = e.clientX; from.y = e.clientY; } return;
      }
      const f = fingers.get(e.pointerId); if (!f) return;
      if (!f.moved && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > 9) f.moved = true;
      if (f.moved) turn(e.clientX - f.x, e.clientY - f.y, 0.0062); f.x = e.clientX; f.y = e.clientY; if (dig.current.at) dig.current.at = spot(e);
    };
    const lift = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') { if (e.button === 2 || !(e.buttons & 2)) laying.current = 0; if (e.button === 0) { from = null; clearTimeout(slow); if (dig.current.on) dig.current = { on: false, at: null }; } return; }
      const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); clearTimeout(f.timer);
      // How long the finger really lay there: on a slow phone the timer may have gone off before the lifting was heard of.
      const tap = e.type === 'pointerup' && !f.moved && e.timeStamp - f.t < 230;
      if (dig.current.at) { dig.current = { on: false, at: null }; if (!tap) return; }
      if (tap) { const g = game.current, v = view.current; if (!g || !v) return; const d = v.ray(...spot(e)); const m = lookMob(g, d); if (m && MOBS[m.kind].bad && hold(g) !== SLING) poke.current = d; else if (m || look(g, d) || lookBoat(g, d) || hold(g) === BOAT || hold(g) === SLING || FOOD[hold(g)]) place(spot(e)); }
    };
    // A second mouse button while the first is held comes only as a mouse event.
    const mouse = (e: MouseEvent) => { if (e.button === 2 && holds() && dig.current.on && !paused.current) { dig.current.on = false; place(); } };
    const wheel = (e: WheelEvent) => { if (paused.current || !game.current) return; e.preventDefault(); if (Math.abs(e.deltaY) > 3) choose(game.current.slot + (e.deltaY > 0 ? 1 : -1)); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover, .bumenu')) e.preventDefault(); }, menu = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp); window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', save);
    document.addEventListener('pointerlockchange', lockChange); document.addEventListener('pointerlockerror', lockFail);
    cv.addEventListener('pointerdown', press); cv.addEventListener('pointermove', slide); window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift); cv.addEventListener('mousedown', mouse); cv.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false }); el.addEventListener('contextmenu', menu);
    return () => {
      cancelAnimationFrame(raf); sized.disconnect(); clearTimeout(slow);
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', save);
      document.removeEventListener('pointerlockchange', lockChange); document.removeEventListener('pointerlockerror', lockFail);
      cv.removeEventListener('pointerdown', press); cv.removeEventListener('pointermove', slide); window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift); cv.removeEventListener('mousedown', mouse); cv.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop); el.removeEventListener('contextmenu', menu);
    };
  }, []);

  // Escape closes the bag first, then the window (lib/escape.ts).
  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || keyOf(e) === 'e') { e.preventDefault(); e.stopImmediatePropagation(); open(null); return; }
      // Over a place: a number sends it into that place of the bar, Q throws one of it out (with Shift all of them).
      const g = game.current, key = keyOf(e), at = over.current; if (!g || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-8]$/.test(key)) { const slot = Number(key) - 1; if (at && !carry.current && lies(g, at)) { if (at.in === 'all') { pickCube(g, at.i, slot); guest()?.pick(slot, at.i); } else put1(g, at, slot); sfx('place'); show(); } else choose(slot); }
      else if (key === 'q') { if (carry.current) throwCarried(); else if (at) { throwOut(g, at, e.shiftKey ? Infinity : 1); show(); } }
    };
    window.addEventListener('keydown', onKey, true); return () => window.removeEventListener('keydown', onKey, true);
  }, [panel]);

  // The stick for the left thumb: its plate comes to where the thumb lands.
  const at = useRef({ x: 0, y: 0 });
  const lean = (e: React.PointerEvent) => {
    const R = 46; let x = (e.clientX - at.current.x) / R, y = (e.clientY - at.current.y) / R; const far = Math.hypot(x, y); if (far > 1) { x /= far; y /= far; }
    const k = plate.current?.firstElementChild as HTMLElement | null; if (k) k.style.transform = `translate(${x * R * 0.8}px, ${y * R * 0.8}px)`;
    stick.current = far < 0.16 ? { x: 0, y: 0 } : { x, y };
  };
  const onStick = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      if (paused.current) pause(false);
      const r = e.currentTarget.getBoundingClientRect(), p = plate.current, half = 62, x = Math.max(half, Math.min(r.width - half, e.clientX - r.left)), y = Math.max(half, Math.min(r.height - half, e.clientY - r.top));
      if (p) { p.style.left = `${x - half}px`; p.style.top = `${y - half}px`; p.classList.add('on'); }
      at.current = { x: r.left + x, y: r.top + y }; lean(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) lean(e); },
    onPointerUp: stickOff, onPointerCancel: stickOff, onLostPointerCapture: stickOff,
  };
  /** A round button for the right thumb. While it is held, moving the thumb still looks round. */
  const thumb = (down: () => void, up?: () => void) => {
    const off = () => up?.();
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } if (paused.current) { pause(false); return; } e.currentTarget.dataset.x = String(e.clientX); e.currentTarget.dataset.y = String(e.clientY); down(); },
      onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => { const el = e.currentTarget, g = game.current; if (!el.hasPointerCapture(e.pointerId) || !g || paused.current) return; const dx = e.clientX - Number(el.dataset.x), dy = e.clientY - Number(el.dataset.y); if (Math.hypot(dx, dy) < 5 && !el.dataset.far) return; el.dataset.far = '1'; g.me.yaw -= dx * 0.0062; g.me.pitch = Math.max(-1.55, Math.min(1.55, g.me.pitch - dy * 0.0062)); el.dataset.x = String(e.clientX); el.dataset.y = String(e.clientY); },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => { delete e.currentTarget.dataset.far; off(); }, onPointerCancel: off, onLostPointerCapture: off,
    };
  };

  const quick = (hud?.quick ?? '').split(' ').filter(Boolean).map((q) => q.split(':')).map(([k, n, w]) => ({ k: Number(k), n: n === '1' ? '' : n, w: Number(w) || 0 }));
  const playing = stage === 'play', out = hud?.phase === 'out', g = game.current, s = ses.current, host = s?.host ? s : null, away1 = s && !s.host ? s : null, over1 = !!away1 && ['gone', 'full', 'no', 'out', 'lost', 'error'].includes(away1.phase), Kit1 = kit.current, others = s ? s.list().filter((p) => p.state === 'in' || p.state === 'owner').length - 1 : 0;
  const card = (mode: Mode, title: string, text: string) => { const k = kept.current[mode]; return <button key={mode} name={`bu-${mode}`} onClick={() => { setFail(''); if (game.current?.mode === mode && view.current && game.current.phase !== 'ready') { setStage('play'); sfx('start'); pause(false); lock(); } else void enter(mode); }}><b>{title}</b><span>{k ? `Go on: day ${k.day}` : text}</span></button>; };
  const heart = 'M12 21C5 15.500 2 12 2 7.800A5.300 5.300 0 0 1 12 5.500 5.300 5.300 0 0 1 22 7.800C22 12 19 15.500 12 21z', fruit = 'M12 8c-4-3-9-1-9 5 0 5 4 9 6.500 9 1.200 0 1.500-.6 2.500-.6s1.300.6 2.500.6C17 22 21 18 21 13c0-6-5-8-9-5zM12 7c0-3 1-4.500 3-5.500';
  /** Eight signs, each worth two. */
  const row = (kind: string, d: string, n: number, label: string) => <div className={`burow ${kind}`} role="img" aria-label={`${label}: ${n} of ${HP}`}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <svg key={i} viewBox="0 0 24 24"><path d={d} />{n > i * 2 && <path d={d} className="on" style={n === i * 2 + 1 ? { clipPath: 'inset(-3px 50% -3px -3px)' } : undefined} />}</svg>)}</div>;
  const worn = (w: number) => w > 0 && <u className="buworn1"><s style={{ width: `${w * 5}%`, background: w > 10 ? '#5fd068' : w > 5 ? '#ffc53a' : '#ff5a4d' }} /></u>;
  const bar = (name: string) => quick.map(({ k, n, w }, i) => <button key={i} name={`${name}-${i + 1}`} className={hud!.slot === i ? 'on' : ''} aria-pressed={hud!.slot === i} aria-label={k ? `${NAMES[k]}${n ? `, ${n}` : ''}` : `Place ${i + 1}, empty`} title={k ? NAMES[k] : ''} onClick={() => { choose(i); if (!panel) canvas.current?.focus({ preventScroll: true }); }}>{k > 0 && <img src={signOf(k)} alt="" draggable={false} />}{n && <i>{n}</i>}{worn(w)}</button>);
  const c = carry.current;
  /** One place of the window. What has been taken up is missing there until it is put down. */
  const spot = (w: Spot['in'], i: number, name: string, st: Stack | null, on = false) => {
    const mine = same(c, { in: w, i }), n = st ? (mine && w !== 'all' ? st.n - c!.n : st.n) : 0;
    return <button key={`${w}${i}`} name={name} data-spot={`${w}-${i}`} className={`buspot${mine ? ' up' : ''}${on ? ' on' : ''}`} aria-label={st ? `${NAMES[st.k]}${g?.mode === 'free' ? '' : `, ${st.n}`}` : 'Empty place'} aria-pressed={mine} title={st ? NAMES[st.k] : undefined} onClick={(e) => { if (e.detail === 0 && g) { tapped(g, { in: w, i }); show(); again((v) => v + 1); } }}>{st && <img src={signOf(st.k)} alt="" draggable={false} className={mine && !n ? 'pale' : ''} />}{n > 1 && <i>{n}</i>}{st && worn(Number(wornOf(st)) || 0)}</button>;
  };
  const list = g && panel === 'bag' && g.mode === 'adventure' ? makeable(g).sort((a, b) => { const at = (id: string) => { const n = order.current.indexOf(id); return n < 0 ? 999 : n; }; return at(a.x.id) - at(b.x.id); }) : [], wish = list.find(({ x }) => x.id === recipe) ?? list[0];
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal builder" onClick={(e) => e.stopPropagation()} data-builder={stage === 'play' ? (out ? 'out' : hud?.paused ? 'paused' : 'play') : stage} data-mode={hud?.mode} data-hp={hud?.hp} data-hold={hud?.hold} data-day={hud?.day} data-net={s?.phase} data-others={s ? others : undefined}>
        <GameHead game="builder" title="Builder" fameOpt="" duel={!!s || !!visit} counted={!openedOnce.current} fame={!s && !visit} about={<>An island made of cubes, all yours. The left mouse button digs and hits, the right one puts a cube down, opens doors and chests, eats and shoots. On a phone hold a finger on a cube to dig it and tap to build; the round buttons do the same at the cross in the middle. In the Adventure you collect what you need. Trunks become planks, planks a workbench, and beside it come picks, swords, a shield, a sling, doors, chests, a bed and a boat. The first pick is made of wood: bare hands only break stone to dust. A kiln melts copper with coal, makes glass and brick, and cooks. Coal, copper, crystals and sunstone lie in the rock, the best of it deepest down; each needs a better pick. The bag has places for stacks of things, and its lowest row is the bar in your hand. Drag things from place to place, or tap one and then a place; drag a thing out of the window to throw it out. What lies on the ground is picked up by walking over it. You get hungry: eat apples, carrots from your own garden, or something cooked, and your hearts come back by themselves. Sheep give wool and hens give eggs to whoever is kind to them (the right button, or a tap). Hit them and they run; beaten ones leave meat, feathers, wool or fish, and new ones come after a while. Mushrooms grow on earth and grass. At night, and in dark caves at any time, monsters come: Grumbles run at you, Sproings leap, Puffcaps spit spores from afar, Flits fly, and a Rockling looks like a stone until you are near. Every fifth night their King comes. Monsters stay out of the light of torches and lamps, cannot open doors, and burst in the morning sun. A bed takes you through the night and is where you wake up when you are knocked out: things and buildings stay, only the points begin again. Under water your air runs out: come up before the bubbles are gone. Picks, swords and shields wear out and break; better ones last longer, and the line on them shows how much is left. The one in your hand is used, or else the best one in the bag. A night gives 100 points, a goal 20, an old chest 30, a new island 50, a monster 10 to 40, the King 300. Out on the sea lie more islands, eighty of them, of eight kinds: Palm Ring, Fire Mountain, Ice Island, Green Forest, Stone Needles, Mushroom Island, Red Dunes and the Old Village. Make a boat out of eight planks, put it on the water, get in (the right button, or a tap) and row to one on the horizon; jumping gets you out, and hitting the boat takes it up again. The chart shows where you are, where home is, and which islands you have not seen yet. Each has buildings of its own: huts, wrecks, towers, lighthouses, mines, a temple, a pyramid, a fort, a windmill, igloos and more, and in each kind of building other things lie in the chests. A ring of stones hides something under its middle. Do not step on embers. In Free building every cube is there without end, you can fly, and there are no monsters. On a computer: W A S D walk, the mouse looks round, Space jumps, Shift climbs down a rope, E opens the bag, Q throws out what you hold (with Shift the whole stack), 1 to 8 or the wheel choose, F flies in Free building, U is for the full screen, P or Esc pauses. Both worlds are kept as you leave them, with everything you built on every island. With Friends you open your island in a chat while you play: up to three others come to you, everybody digs and builds on the same island, and it stays yours. You can put somebody out, take back what one of them did, and after the visit put the whole island back as it was.</>} onClose={onClose} />
        <div className="body">
          <div className="garea buarea" ref={area}>
            <div ref={field} className={`gfield${hud?.water && playing ? ' wet' : ''}`}>
              <canvas ref={canvas} tabIndex={0} role="img" aria-label="Builder, an island made of cubes" />
              {playing && hud && !out && <>
                <i className="bucross" aria-hidden="true" />
                <div className="butop">
                  {hud.mode === 'adventure' ? <div className="bulife">{row('hearts', heart, hud.hp, 'Health')}{row('food', fruit, hud.food, 'Food')}{hud.air < 16 && row('air', 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', hud.air, 'Air')}</div> : <button type="button" name="bu-fly" className={`bupill bufly${hud.fly ? ' on' : ''}`} aria-pressed={hud.fly} onClick={() => { const q = game.current; if (q) { q.me.fly = !q.me.fly; if (q.me.fly && q.me.ground) q.me.y += 0.3; sfx('jump'); show(); canvas.current?.focus({ preventScroll: true }); } }}><Icon d={WING} size={20} stroke={2.6} /><b>{hud.fly ? 'Flying' : 'Fly'}</b></button>}
                  <div className="bupill" data-buday><svg viewBox="0 0 24 24" aria-hidden="true">{hud.night ? <path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10z" fill="#ffe9a8" /> : <><circle cx="12" cy="12" r="5" fill="#ffc93a" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="#ffc93a" strokeWidth="2.2" strokeLinecap="round" /></>}</svg><b>{hud.night ? 'Night' : 'Day'} {hud.day}</b></div>
                  {hud.mode === 'adventure' && !away1 && <div className="bupill" data-bupoints><b data-score>{hud.points}</b><span>points</span></div>}
                </div>
                {(s || others > 0) && <button type="button" name="bu-crowd" className="bupill bucrew" data-bucrew={others} onClick={() => { pause(true); setCrowd(true); }}><Icon d={I.group} size={18} stroke={2.4} /><b>{others + 1}</b><span>{away1 ? away1.name : others ? 'here' : 'open'}</span></button>}
                {host && Kit1 && !crowd && <Kit1.Knock s={host} keys={!touch} />}
                {hud.row >= 0 && g && <Chart g={g} row={hud.row} />}
                {hud.king > 0 && <div className="buking" role="img" aria-label={`The King of the Grumbles: ${hud.king} percent`}><b>King of the Grumbles</b><i><u style={{ width: `${hud.king}%` }} /></i></div>}
                {touch && <>
                  <div className="buleft" data-bustick role="group" aria-label="Walk" {...onStick}><div className="buplate" ref={plate}><i /></div></div>
                  <button type="button" name="bu-dig" className="buround dig" tabIndex={-1} aria-label="Dig: hold" {...thumb(() => { dig.current = { on: true, at: null }; }, () => { dig.current = { on: false, at: null }; })}><img src={toolSign('pick', Number(hud.tools[0]) || 1)} alt="" draggable={false} /></button>
                  <button type="button" name="bu-build" className="buround build" tabIndex={-1} aria-label={FOOD[hud.hold] ? 'Eat' : hud.hold === SLING ? 'Shoot' : 'Build or use'} {...thumb(() => place(), () => { laying.current = 0; })}>{hud.hold ? <img src={signOf(hud.hold)} alt="" draggable={false} /> : <Icon d={HOME} size={26} stroke={2.2} />}</button>
                  <button type="button" name="bu-jump" className="buround jump" tabIndex={-1} aria-label={hud.boat ? 'Get out of the boat' : hud.fly ? 'Up' : 'Jump'} {...thumb(() => { held1.current.jump = true; }, () => { held1.current.jump = false; })}><Icon d={WING} size={28} stroke={2.6} /></button>
                  {hud.fly && <button type="button" name="bu-sink" className="buround sink" tabIndex={-1} aria-label="Down" {...thumb(() => { held1.current.sink = true; }, () => { held1.current.sink = false; })}><Icon d={<path d="M12 4v15M6 13l6 6 6-6" />} size={24} stroke={2.6} /></button>}
                </>}
                {hud.note && !panel && <div className="gnote" data-bunote>{hud.note}</div>}
                {away1?.still && !over1 ? <div className="ghint" data-bustill>{away1.name}'s island stands still for now. It goes on when {away1.name} looks at it again.</div> : hud.paused && !panel && !ask && !crowd && !asking && <div className="ghint">{s ? 'You stand still, the island goes on.' : 'Paused.'} {touch ? 'Tap' : 'Click'} to go on</div>}
              </>}
              {!playing && <div className="buload" data-buload={stage === 'load' ? Math.round(load * 100) : stage}>
                <img src={poster} alt="" decoding="async" />
                {stage === 'load' && away1 && !over1 && (away1.phase === 'joining' || away1.phase === 'asking' || away1.phase === 'waiting') && <div className="bubar" data-buask={away1.phase}><b>{away1.phase === 'waiting' ? `Waiting for ${away1.name} to let you in…` : `Going to ${away1.name}'s island…`}</b></div>}
                {stage === 'load' && (!away1 || away1.phase === 'coming' || away1.phase === 'making') && <div className="bubar" role="progressbar" aria-label="Making the island" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((away1?.phase === 'coming' ? away1.done * 0.15 : load) * 100)}><b>{bound ? `Sailing to ${bound}…` : away1?.phase === 'coming' ? `${away1.name}'s island is coming…` : 'Making the island…'}</b><i><u style={{ transform: `scaleX(${Math.max(0.04, away1?.phase === 'coming' ? away1.done * 0.15 : load)})` }} /></i></div>}
                {stage === 'menu' && visit && <div className="bumenu">{fail && <p role="alert" data-bufail>{fail}</p>}</div>}
                {stage === 'menu' && !visit && <div className="bumenu">{fail && <p role="alert" data-bufail>{fail}</p>}{card('adventure', 'Adventure', 'Collect, make things, fight monsters')}{card('free', 'Free building', 'Every cube, flying, no monsters')}
                  {before && kept.current[before.mode]?.seed === before.kept.seed && <div className="bubefore" data-bubefore>{sure ? <><span>The island becomes what it was on {new Date(before.at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}, before others came. What you built there since then goes too. Your bag stays.</span><button name="bu-restore-yes" className="danger" onClick={restore}>Put it back</button><button name="bu-restore-no" className="secondary" onClick={() => setSure(false)}>Not now</button></> : <><span>Others were on your island.</span><button name="bu-restore" className="secondary" onClick={() => setSure(true)}>Put the island back as it was before the visit</button><button name="bu-restore-forget" className="secondary" onClick={forget}>Keep it as it is</button></>}</div>}</div>}
              </div>}
              {over1 && <div className="gover" data-buover={away1!.phase}><b>{away1!.phase === 'out' ? 'You were put out' : away1!.phase === 'full' ? 'The island is full' : away1!.phase === 'no' ? 'Not this time' : away1!.phase === 'gone' ? `${away1!.name}'s island is not open` : 'The visit is over'}</b><span>{away1!.phase === 'out' ? `${away1!.name} has ended your visit.` : away1!.phase === 'full' ? 'Four people can play at the same time. Try again when somebody has left.' : away1!.phase === 'no' ? `${away1!.name} lets nobody in just now.` : away1!.phase === 'gone' ? `It is open only while ${away1!.name} plays.` : away1!.error || 'The connection was lost. Take the card in the chat again.'}</span><button name="bu-leave" onClick={onClose}>Close</button></div>}
              {playing && out && <div className="gover" data-buout><b>Knocked out!</b><span>{hud!.points} points, day {hud!.day}{hud!.points > 0 && hud!.points >= hud!.best ? ', your best' : ''}</span><span>Your things and your buildings are still there.</span><button name="bu-wake" onClick={wakeUp}><Lbl d={G.play}>Wake up</Lbl></button></div>}
            </div>
          </div>
          {playing && hud && <div className="bubar2">
            <button name="bu-bag" className="bubagbtn" onClick={() => open(panel ? null : 'bag')} disabled={out} aria-expanded={!!panel}><Icon d={BAG} size={22} stroke={2.2} /><span>Bag</span></button>
            <div className="buquick" role="group" aria-label="What is in your hand">{bar('bu-slot')}</div>
          </div>}
          {playing && hud && <div className="gstatus bustatus" aria-live="polite" data-bugoal={hud.goal}>{hud.mode === 'free' ? (hud.hold ? NAMES[hud.hold] : '') : hud.food <= HUNGRY ? <><b>Hungry?</b> {g?.bag.some((s) => s && FOOD[s.k]) ? `Take food in your hand and ${touch ? 'tap' : 'press the right button'}.` : 'Apples fall from the leaves of round trees. Animals leave meat and fish. High grass has seeds for carrots.'}</> : away1 ? <>You are on <b>{away1.name}'s</b> island. {away1.rights.build ? 'Dig and build together.' : 'Building is switched off for guests just now.'}</> : hud.goal < 0 ? 'All goals done. The island is yours.' : <><b>Next:</b> {GOALS[hud.goal][0]}</>}</div>}
          {crowd && s && Kit1 && !over1 && <Kit1.Crowd s={s} onStop={shutIsle} onClose={() => { setCrowd(false); pause(false); canvas.current?.focus({ preventScroll: true }); lock(); }} onUndone={(n, who) => { say(n ? `${n} ${n === 1 ? 'cube is' : 'cubes are'} as before ${who} came` : 'There was nothing left to undo'); show(); }} />}
          {asking && Kit1 && friends && <Kit1.PickChat title={friends.title} photo={friends.photo} onPick={(c) => void invite(c)} onClose={() => setAsking(false)} />}
          {playing && panel && g && hud && <div className={`bubag ${c ? 'busy' : ''}`} ref={shade} data-bubag={panel} {...places}>
            <p className="buout" aria-hidden="true">{c && c.in !== 'all' ? 'Throw it out here' : ''}</p>
            <div className="bucard" role="dialog" aria-label={panel === 'chest' ? 'Chest' : 'Bag'}>
              <header><b>{panel === 'chest' ? 'Chest' : 'Bag'}</b>{panel === 'chest' && <button name="bu-take-all" onClick={() => { const box = g.chests.get(chest.current); carry.current = null; if (box) box.forEach((_, i) => send(g, box, i, box)); guest()?.takeAll(); sfx('place'); show(); }}>Take all</button>}<button name="bu-bag-close" onClick={() => open(null)}>Back</button></header>
              {panel === 'chest' ? <div className="buspots box">{(g.chests.get(chest.current) ?? []).map((q, i) => spot('box', i, `bu-box-${i + 1}`, q))}</div>
                : g.mode === 'free' ? <div className="buspots all">{CUBES.map((k) => spot('all', k, `bu-item-${k}`, { k, n: 1 }))}</div>
                  : <div className="bumake">
                    <div className="buworn">{(['pick', 'sword', 'shield'] as Tool[]).map((t) => { const { l } = tool(g, t), name = l ? `In use: ${RECIPES.find((x) => x.tool?.[0] === t && x.tool[1] === l)!.name}` : `No ${t} yet`; return <span key={t} role="img" aria-label={name} title={name} className={l ? 'on' : ''}><img src={toolSign(t, l || 1)} alt="" /></span>; })}</div>
                    <div className="burecipes" role="group" aria-label="What can be made">{list.map(({ x, no }) => <button key={x.id} name={`bu-make-${x.id}`} className={`${no ? '' : 'can'}${wish?.x.id === x.id ? ' on' : ''}`} aria-label={`${x.name}${no ? '' : ', can be made'}`} aria-pressed={wish?.x.id === x.id} title={x.name} onClick={() => { setRecipe(x.id); sfx('pick'); }}><img src={signOf(x.gives)} alt="" draggable={false} />{x.n > 1 && <i>{x.n}</i>}</button>)}</div>
                    {wish && <div className="buwish"><span><b>{wish.x.name}{wish.x.n > 1 ? ` ×${wish.x.n}` : ''}</b><small>{wish.x.needs.map(([k, n]) => { const own = count(g.bag, k); return <em key={k} className={own >= n ? 'ok' : ''}><img src={signOf(k)} alt={NAMES[k]} title={NAMES[k]} />{own}/{n}</em>; })}{wish.x.at && !near(g, wish.x.at === 'bench' ? BENCH : KILN) && <em>{wish.x.at === 'bench' ? 'beside a workbench' : 'beside a kiln'}</em>}</small></span><button name="bu-do-make" disabled={!!wish.no} onClick={() => doMake(wish.x)}>Make</button></div>}
                  </div>}
              <div className="buhand" aria-live="polite">{c ? <><b>{NAMES[c.k]}{c.in !== 'all' && c.n > 1 ? ` ×${c.n}` : ''}</b>{c.in !== 'all' && g.mode === 'adventure' && <>
                {c.n > 1 && <button name="bu-half" onClick={() => { carry.current = { ...c, n: Math.ceil(c.n / 2) }; sfx('pick'); again((v) => v + 1); }}>Half</button>}
                <button name="bu-send" onClick={() => { send(g, bagOf(g, c), c.i, panel === 'chest' ? g.chests.get(chest.current) : undefined); guest()?.send(where(c)); carry.current = null; sfx('place'); show(); again((v) => v + 1); }}>{panel === 'chest' ? (c.in === 'box' ? 'To the bag' : 'To the chest') : c.i < SLOTS ? 'Out of the bar' : 'To the bar'}</button>
                <button name="bu-throw" onClick={throwCarried}>Throw out</button></>}</> : <span>{g.mode === 'free' ? 'Drag a cube into the bar, or tap it and then a place.' : touch ? 'Drag things about, or tap one and then a place.' : 'Drag or click. Right button: half. Shift: send over. Q: throw out.'}</span>}</div>
              {g.mode === 'adventure' && <div className="buspots">{g.bag.slice(SLOTS).map((q, i) => spot('bag', i + SLOTS, `bu-cell-${i + SLOTS + 1}`, q))}</div>}
              <div className="buspots bar">{g.bag.slice(0, SLOTS).map((q, i) => spot('bag', i, `bu-place-${i + 1}`, q, hud.slot === i))}</div>
            </div>
            <div className={`bughost${c && (!touch || press.current?.moved) ? ' on' : ''}`} ref={ghost} aria-hidden="true">{c && <><img src={signOf(c.k)} alt="" />{c.in !== 'all' && c.n > 1 && <i>{c.n}</i>}</>}</div>
          </div>}
          {playing && hud && <div className="gameacts">
            {ask ? <><span className="small">A new island? This one and what you built on it are gone.</span><button name="bu-new-yes" className="danger" onClick={() => void enter(hud.mode, Math.floor(Math.random() * 2 ** 31))}>New island</button><button name="bu-new-no" className="secondary" onClick={() => { setAsk(false); }}>Keep this one</button></> : <>
              {friends && <button name="bu-friends" className="secondary" title="Let friends come to your island" disabled={out} onClick={() => void together()}><Lbl d={I.group}>{host ? 'Who is here' : 'Friends'}</Lbl></button>}
              {!s && <><button name="bu-pause" className="secondary" disabled={out} onClick={() => { if (hud.paused) { pause(false); lock(); } else pause(true); canvas.current?.focus({ preventScroll: true }); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
              <button name="bu-menu" className="secondary" title="Adventure or free building" disabled={out} onClick={toMenu}><Lbl d={I.apps}>Menu</Lbl></button>
              <button name="bu-new" className="secondary" aria-label="New island" title="A new island" onClick={() => { setPanel(null); pause(true); setAsk(true); }}><Lbl d={G.again}>New</Lbl></button></>}
              {away1 && <button name="bu-who" className="secondary" onClick={() => { pause(true); setCrowd(true); }}><Lbl d={I.group}>Who is here</Lbl></button>}
            </>}
          </div>}
        </div>
      </div>
    </div>
  );
}

/** The chart: the islands round about. Those one has been to have their colours, the others are still white. */
function Chart({ g, row }: { g: Game; row: number }) {
  const [X, Z] = g.world.isle, been = seen(g), here = [X + (g.me.x - SIZE / 2) / (SIZE + 68), Z + (g.me.z - SIZE / 2) / (SIZE + 68)], cx = Math.max(-CHART + 1, Math.min(CHART - 1, X)), cz = Math.max(-CHART + 1, Math.min(CHART - 1, Z)), all = [];
  for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) all.push([x, z]);
  const at = (v: number, c: number) => 48 + (v - c) * 29;
  return <svg className="buchart" viewBox="0 0 96 96" role="img" aria-label={`Chart. You are at ${ISLES[g.world.kind].name}`} data-buchart={`${X},${Z}`}>
    {all.map(([x, z]) => { const is = ISLES[isleAt(g.world.seed, x, z)], known = been.has(`${x},${z}`); return <g key={`${x},${z}`} transform={`translate(${at(x, cx)} ${at(z, cz)})`}><path d="M-10 2c-1-7 4-10 9-10 7 0 12 3 11 9 0 6-5 8-10 8-6 0-9-2-10-7z" fill={known ? is.low : 'rgba(255,255,255,.55)'} stroke="rgba(20,40,80,.55)" strokeWidth="1.5" />{known ? (x || z ? <circle r="4" fill={is.top} /> : <path d="M-6 0 0-6 6 0M-4-1v6h8v-6" fill="#fff" stroke="#3a2a4a" strokeWidth="1.6" strokeLinejoin="round" />) : <text textAnchor="middle" y="4.500" fontSize="12" fontWeight="800" fill="#4b6a92">?</text>}</g>; })}
    <path d="M0-7 5 6 0 3-5 6z" fill="#ffcf3a" stroke="#3a2a4a" strokeWidth="1.8" strokeLinejoin="round" transform={`translate(${at(here[0], cx)} ${at(here[1], cz)}) rotate(${-row * 22.5})`} />
  </svg>;
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Builder = withRules('builder', BuilderGame);
