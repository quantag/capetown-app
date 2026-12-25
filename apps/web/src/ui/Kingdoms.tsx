// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import { keyOf } from '../lib/games/keys';
import { KINDS, LEVELS, REALMS, TRAIN, armyAt, canHire, castleAt, castleOn, command, field, heroOf, hire, income, loadKingdoms, march, movesOf, newGame, nextTurn, odds, order, pathTo, saveKingdoms, score, setMake, shelter, siteAt, think, upkeep, HEROES, VILLAGE_GOLD, type Army, type Castle, type Game, type Kept, type Kind, type Level, type March, type Step } from '../lib/games/kingdoms';
import { H, W, inside } from '../lib/games/kingdomsMap';
import { G, GameHead, Lbl } from './GameKit';
import { bust, castle as castlePic, crest, icon, portrait, type Pix } from './kingdomsArt';
import { KingdomsView } from './kingdomsView';
import { withRules } from './Rules';

const LEVEL_NAME: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const pics = new Map<string, string>();
/** A pixel picture as the address of an image, painted once. */
function pic(key: string, make: () => Pix): string { let s = pics.get(key); if (!s) { s = make().canvas().toDataURL(); pics.set(key, s); } return s; }
const bustPic = (k: Kind, o: number) => pic(`b${k}${o}`, () => bust(k, o));
const facePic = (o: number, name: string) => { const i = Math.max(0, HEROES[o].indexOf(name)); return pic(`f${o}${i}`, () => portrait(o, i)); };
const men = (n: number) => `${n} ${n === 1 ? 'soldier' : 'soldiers'}`;

interface Aim { x: number; y: number; way: Step[]; /** a foe or a foreign castle at the end */ strike: boolean; /** likely to win, 0 to 1 */ p: number; today: boolean; /** also something of ours that could be opened instead */ own: boolean }

/**
 * Kingdoms, the strategy game in turns for one player against two kingdoms of the computer (rules, computer and
 * storage in lib/games/kingdoms.ts, the pictures in kingdomsArt.ts, kingdomsLand.ts and kingdomsView.ts). A tap on
 * an army chooses it, a tap on the map shows the way, and March sends it. The game is kept after every march.
 */
function KingdomsGame({ onClose }: { onClose: () => void }) {
  const [, redraw] = useState(0);
  const again = () => redraw((n) => n + 1);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const kept = useRef<Kept | null>(null);
  const game = useRef<Game | null>(null);
  const sel = useRef<{ id: number; pick: number[] } | null>(null);
  const spot = useRef<Castle | null>(null);
  const aim = useRef<Aim | null>(null);
  /** The way to where the mouse is, drawn before the click. */
  const ghost = useRef<Step[] | undefined>(undefined);
  const reach = useRef<{ key: string; f: ReturnType<typeof field> } | null>(null);
  const working = useRef(false);
  /** What the bar shows while a march is on screen: the game is already past it, and the bar must not tell the end. */
  const hold = useRef<{ gold: number; earn: number; own: number; armies: number } | null>(null);
  const news = useRef<string[]>([]);
  /** When the others began, so that a double tap on End Turn does not skip them. */
  const began = useRef(0);
  const live = useRef(true);
  const view = useRef<KingdomsView>(null as unknown as KingdomsView);
  view.current ??= new KingdomsView();
  const canvas = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const bar = (g: Game) => ({ gold: g.gold[0], earn: income(g, 0) - upkeep(g, 0), own: g.castles.filter((x) => x.o === 0).length, armies: g.armies.filter((x) => x.o === 0).length });
  const army = (): Army | undefined => { const g = game.current, s = sel.current; return g && s ? g.armies.find((a) => a.id === s.id && a.o === 0) : undefined; };
  const picked = () => { const a = army(); return a ? sel.current!.pick.filter((i) => i < a.u.length) : []; };
  const pickedUnits = () => { const a = army(); return a ? picked().map((i) => a.u[i]) : []; };
  const keep = () => {
    const k = kept.current, g = game.current; if (!k) return;
    k.game = g && !g.end ? g : undefined;
    const copy = structuredClone(k);
    saving.current = saving.current.then(() => saveKingdoms(copy)).catch(() => {});
  };
  /** The ways of the chosen army, counted once for each place it stands. */
  const ways = () => { const g = game.current, a = army(); if (!g || !a) return undefined; const key = `${g.day}|${a.id}|${a.x},${a.y}|${g.armies.length}|${g.castles.map((c) => c.o).join('')}`; if (reach.current?.key !== key) reach.current = { key, f: field(g, 0, a.x, a.y) }; return reach.current.f; };

  const drop = () => { ghost.current = undefined; sel.current = null; spot.current = null; aim.current = null; };
  const choose = (x: number, y: number) => {
    const g = game.current; if (!g) return;
    const a = armyAt(g, x, y), c = castleAt(g, x, y); drop();
    if (c && c.o === 0) spot.current = c;
    if (a && a.o === 0) {
      let pick = a.u.map((_, i) => i).filter((i) => a.u[i].m > 0);
      // In a castle somebody stays at home, unless the player says otherwise.
      if (c && pick.length === a.u.length && pick.length > 1) pick = pick.slice(1);
      sel.current = { id: a.id, pick };
      if (a.to) lay(a.to[0], a.to[1]);
    }
    sfx('pick'); setNote(''); again();
  };
  /** Shows the way to a tile, if there is one. */
  const lay = (x: number, y: number): boolean => {
    const g = game.current, a = army(), f = ways(), u = pickedUnits(); aim.current = null;
    if (!g || !a || !f || !u.length || (x === a.x && y === a.y)) return false;
    const way = pathTo(f, x, y); if (!way.length) return false;
    const foe = armyAt(g, x, y), c = castleAt(g, x, y), strike = (!!foe && foe.o !== 0) || (!!c && c.o !== 0);
    aim.current = { x, y, way, strike, p: strike ? odds(u, foe?.u ?? [], shelter(g, x, y)) : 1, today: way[way.length - 1].c <= movesOf(u), own: !strike && (!!foe || !!c) };
    return true;
  };
  const about = (x: number, y: number): string => {
    const g = game.current; if (!g || !inside(x, y)) return '';
    const c = castleOn(g, x, y), a = c ? armyAt(g, c.x, c.y) : armyAt(g, x, y), s = siteAt(g, x, y);
    if (c) return `${c.name}, ${c.o === 0 ? 'your castle' : c.o === 3 ? 'a free castle' : `a castle of the ${REALMS[c.o]}`}: ${a ? men(a.u.length) : 'nobody'} inside, ${c.gold} gold a day.`;
    if (a) return a.o === 0 ? `Your army: ${men(a.u.length)}.` : `An army of the ${REALMS[a.o]}: ${men(a.u.length)}${heroOf(a.u) ? `, led by ${heroOf(a.u)!.n}` : ''}.`;
    if (s) return s.k === 'village' ? `A village${s.o === 0 ? ' of yours' : s.o < 3 ? ` of the ${REALMS[s.o]}` : ''}: ${VILLAGE_GOLD} gold a day for whoever visited it last.` : s.done ? 'Old ruins, already searched.' : 'Old ruins. A hero may find something here.';
    return '';
  };
  const press = (x: number, y: number, mouse: boolean) => {
    const g = game.current; if (!g || !inside(x, y)) return;
    if (working.current) { view.current.skip(); return; }
    if (g.end) return;
    const c = castleOn(g, x, y); if (c) { x = c.x; y = c.y; }
    const a = armyAt(g, x, y), own = (!!a && a.o === 0) || (!!c && c.o === 0), me = army();
    if (me && me.x === x && me.y === y) { if (aim.current) { aim.current = null; again(); } else { drop(); again(); } return; }
    if (me && movesOf(pickedUnits()) > 0) {
      const was = aim.current;
      if (was && was.x === x && was.y === y) { go(); return; }
      if (lay(x, y)) {
        const now = aim.current as Aim | null;
        // With a mouse the way is already on the map before the click, so open ground needs no second one.
        if (mouse && now && !now.strike && !now.own) { go(); return; }
        sfx('tap'); setNote(about(x, y)); again(); return;
      }
      if (!own) { sfx('nope'); setNote('No way leads there.'); aim.current = null; again(); return; }
    }
    if (own) { choose(x, y); return; }
    drop(); setNote(about(x, y)); sfx('tap'); again();
  };

  /** Shows a march with its sounds and says what came of it. */
  const show = async (m: March) => {
    const g = game.current!, v = view.current, mine = m.o === 0, met = mine || m.battle?.od === 0 || m.was === 0;
    // Of the others' marches only those that matter to the player are shown at leisure, with the camera on them. The
    // rest pass by if they happen to be in sight: following every one of them made the map jump about.
    const close = mine || met ? undefined : nearing(g, m), watch = !mine && (met || !!m.castle || !!close);
    const glance = !mine && !watch && v.sees(...m.from) && m.way.every((s) => v.sees(s.x, s.y));
    if (mine || (!view.current.rush && (watch || glance))) {
      if (!mine) { setNote(watch ? tell(m, close) : ''); again(); }
      if (m.way.length && !glance) sfx('move');
      await v.play(m, met, mine ? 'mine' : watch ? 'watch' : 'pass');
    }
    hold.current = null; if (!live.current) return;
    if (m.battle && met) sfx((m.battle.won ? m.battle.oa : m.battle.od) === 0 ? 'level' : 'hurt');
    const say: string[] = [];
    if (m.castle) { const who = mine ? 'You take' : `The ${REALMS[m.o]} take`; say.push(`${who} ${m.castle.name}${m.was === 0 ? ' from you' : m.was! < 3 ? ` from the ${REALMS[m.was!]}` : ''}!`); if (met) sfx(mine ? 'flag' : 'hurt'); }
    else if (m.battle && met) say.push(mine ? (m.battle.won ? 'The field is yours.' : 'Your army is lost.') : m.battle.won ? `The ${REALMS[m.o]} beat your army.` : `You beat off the ${REALMS[m.o]}.`);
    if (mine && m.find) { say.push(m.find); sfx('star'); }
    if (mine && m.villages) { say.push(`The village is yours: ${VILLAGE_GOLD} gold a day.`); sfx('coin'); }
    if (m.fallen !== undefined && m.fallen > 0) say.push(`The kingdom of the ${REALMS[m.fallen]} is no more.`);
    if (say.length) { setNote(say.join(' ')); if (!mine) news.current.push(...say); }
    if (watch && !view.current.rush && !g.end) { again(); await v.rest(m, say.length ? 1.1 : 0.5); if (!live.current) return; }
    if (g.end) finish();
  };
  /** What of the player's an army of the others has just come close to: the name of a castle, or an army. */
  const nearing = (g: Game, m: March): string | undefined => {
    const e = m.way[m.way.length - 1]; if (!e || m.units.length < 2) return undefined;
    const away = (q: { x: number; y: number }, x: number, y: number) => Math.hypot(q.x - x, q.y - y);
    const ours = [...g.castles.filter((c) => c.o === 0).map((c) => ({ x: c.x, y: c.y, n: c.name })), ...g.armies.filter((a) => a.o === 0).map((a) => ({ x: a.x, y: a.y, n: 'your army' }))];
    const by = ours.filter((q) => away(q, e.x, e.y) <= 4).sort((p, q) => away(p, e.x, e.y) - away(q, e.x, e.y))[0];
    return by && !ours.some((q) => away(q, ...m.from) <= 4) ? by.n : undefined;
  };
  /** Said while an army of the others marches, without telling how it ends. */
  const tell = (m: March, close?: string): string => {
    const to = m.castle?.name ?? m.battle?.castle, goal = to ? `march on ${to}` : m.battle ? 'attack your army' : `come close to ${close}`;
    return `The ${REALMS[m.o]}: ${men(m.battle?.att.length ?? m.units.length)} ${m.units.length === 1 ? goal.replace(/^(march|attack|come)/, (s) => (s === 'march' ? 'marches' : `${s}s`)) : goal}.`;
  };
  const finish = () => {
    const g = game.current!, k = kept.current!; drop();
    if (g.end === 'won') { const s = score(g); k.best[g.level] = Math.max(k.best[g.level] ?? 0, s); k.won++; sfx('win'); fameDone('kingdoms', g.level, s); } else sfx('over');
    keep();
  };
  const work = async (f: () => Promise<void>) => { if (working.current) return; working.current = true; setBusy(true); try { await f(); } finally { working.current = false; if (live.current) { setBusy(false); again(); } } };
  const go = () => work(async () => {
    const g = game.current, a = army(), t = aim.current; if (!g || !a || !t) return;
    const was = bar(g), m = march(g, a.id, picked(), t.way); aim.current = null;
    if (!m) { sfx('nope'); setNote('Too tired for that step. They go on tomorrow.'); return; }
    spot.current = null; ghost.current = undefined;
    const me = g.armies.find((q) => q.id === m.id);
    // Whoever has not arrived goes on tomorrow.
    if (me && !m.battle && (me.x !== t.x || me.y !== t.y)) me.to = [t.x, t.y];
    sel.current = null; hold.current = was; setNote(''); again();
    await show(m); hold.current = null; keep();
    const now = g.armies.find((q) => q.id === m.id && q.o === 0);
    if (now && !g.end) { sel.current = { id: now.id, pick: now.u.map((_, i) => i).filter((i) => m.units.includes(now.u[i])) }; const c = castleAt(g, now.x, now.y); if (c) spot.current = c; }
  });
  /** The two other kingdoms play, then a new day begins. */
  const foes = async () => {
    const g = game.current; if (!g) return;
    const back = { ...view.current.cam }; news.current = []; view.current.rush = false; began.current = performance.now();
    while (g.turn !== 0 && !g.end) {
      setNote(''); again();
      // The game is past a march before it is shown, so the bar waits for it.
      let was = bar(g);
      for (const m of think(g, g.turn)) { hold.current = was; await show(m); hold.current = null; was = bar(g); if (!live.current || g.end) return; }
      nextTurn(g); keep();
    }
    if (g.end) return;
    view.current.rush = false; view.current.back(back);
    const n = income(g, 0) - upkeep(g, 0); sfx('coin'); setNote(`Day ${g.day}. ${n >= 0 ? `${n} gold came in.` : `Your soldiers cost ${-n} gold more than you earn.`} ${news.current.join(' ')}`); again();
    for (const a of [...g.armies]) if (a.o === 0 && a.to) {
      const [x, y] = a.to, way = pathTo(field(g, 0, a.x, a.y), x, y), foe = armyAt(g, x, y), c = castleAt(g, x, y);
      // They never start a battle on their own: before a foe they stop and wait for a word.
      if ((foe && foe.o !== 0) || (c && c.o !== 0)) way.pop();
      const m = way.length ? march(g, a.id, a.u.map((_, i) => i), way) : undefined;
      if (!m) { a.to = undefined; continue; }
      const me = g.armies.find((q) => q.id === m.id); if (me && (me.x !== x || me.y !== y) && m.way.length < way.length) me.to = [x, y];
      await show(m); if (!live.current) return;
    }
    keep();
  };
  const endTurn = () => work(async () => { const g = game.current; if (!g || g.end || g.turn) return; drop(); sfx('turn'); nextTurn(g); keep(); await foes(); });
  const skipAll = () => { if (performance.now() - began.current < 600) return; view.current.rush = true; view.current.skip(); again(); };
  const waiting = () => { const g = game.current; return g ? g.armies.filter((a) => a.o === 0 && !a.to && movesOf(a.u) > 0 && !(castleAt(g, a.x, a.y) && a.u.length < 2)) : []; };
  const next = () => {
    const g = game.current, l = waiting(); if (!g || working.current) return;
    if (!l.length) { setNote('Everybody has had their orders. End the turn.'); return; }
    const i = l.findIndex((a) => a.id === sel.current?.id), a = l[(i + 1) % l.length]; choose(a.x, a.y); view.current.look(a.x, a.y);
  };
  const start = (level: Level) => {
    const k = kept.current!; k.level = level; drop(); setMenu(false);
    const g = game.current = newGame(level, (Math.random() * 2 ** 31) | 0);
    const c = g.castles[0]; view.current.look(c.x, c.y, true); choose(c.x, c.y); sfx('start');
    setNote('Your hero stands in Stagholm. Tap a grey castle nearby, then Attack.'); keep(); again(); canvas.current?.focus();
  };
  const toggle = (i: number) => { const s = sel.current, a = army(); if (!s || !a || working.current) return; const t = aim.current; s.pick = s.pick.includes(i) ? s.pick.filter((q) => q !== i) : [...s.pick, i]; if (t) lay(t.x, t.y); sfx('tap'); again(); };
  const make = (c: Castle, k: Kind) => { if (working.current) return; setMake(c, c.make === k ? '' : k); sfx('tap'); keep(); again(); };
  const callHero = (c: Castle) => { const g = game.current!; if (working.current || !hire(g, c)) return; sfx('life'); keep(); choose(c.x, c.y); };

  const act = useRef({ press, next, endTurn, go, drop }); act.current = { press, next, endTurn, go, drop };

  useEffect(() => {
    live.current = true;
    if (import.meta.env.DEV) (window as unknown as { __kingdoms?: unknown }).__kingdoms = { game, view: view.current, again, drop, kept };
    loadKingdoms().then((k) => {
      if (!live.current) return;
      kept.current = k; game.current = k.game ?? null; const g = game.current;
      if (g) { const a = g.armies.find((q) => q.o === 0 && heroOf(q.u)) ?? g.castles.find((c) => c.o === 0); if (a) view.current.look(a.x, a.y, true); setNote(`Welcome back. It is day ${g.day}.`); }
      setReady(true);
      // Closed while the others were playing: they finish first.
      if (g && g.turn) void work(foes);
    });
    return () => { live.current = false; view.current.stop(); keep(); };
  }, []);

  useEffect(() => {
    const cv = canvas.current; if (!cv || !ready) return;
    const c = cv.getContext('2d'); if (!c) return;
    const v = view.current, dpr = Math.min(3, window.devicePixelRatio || 1);
    let raf = 0, last = 0, zoom = 0, heard = -1, drawnMini = 0;
    // Whole steps only, so that every pixel of the pictures is a clean square.
    const base = () => Math.max(1, Math.round((cv.clientWidth < 560 || cv.clientHeight < 420 ? 1.4 : 2) * dpr));
    const fit = () => { cv.width = Math.max(1, Math.round(cv.clientWidth * dpr)); cv.height = Math.max(1, Math.round(cv.clientHeight * dpr)); v.size(cv.width, cv.height, Math.min(Math.ceil(5 * dpr), Math.max(Math.ceil(dpr * 0.6), base() + zoom))); };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const g0 = game.current; if (g0) { const a = army() ?? g0.armies.find((q) => q.o === 0 && heroOf(q.u)); if (a) v.look(a.x, a.y, true); }
    const keys = new Set<string>();
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) return;
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (keys.size) { const s = 420 * dt, l = keys.has('ArrowLeft') || keys.has('a'), r = keys.has('ArrowRight') || keys.has('d'), u = keys.has('ArrowUp') || keys.has('w'), d = keys.has('ArrowDown') || keys.has('s'); v.pan((Number(r) - Number(l)) * s, (Number(d) - Number(u)) * s); }
      const a = army(), u = pickedUnits(), w = aim.current;
      v.draw(c, g, { army: a, spot: spot.current ?? undefined, reach: a && u.length ? ways()?.cost : undefined, mp: movesOf(u), way: w?.way ?? (working.current ? undefined : ghost.current), strike: w?.strike }, dt, t);
      const b = v.blow; if (b !== heard) { if (b > 0 && b > heard) sfx(b % 2 ? 'stomp' : 'wall'); heard = b; }
      if (mini.current && !hold.current && !v.playing && t - drawnMini > 120) { drawnMini = t; v.mini(mini.current, g); }
    };
    raf = requestAnimationFrame(frame);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null; if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      const k = keyOf(e);
      if (/^Arrow/.test(k) || /^[wasd]$/.test(k)) { e.preventDefault(); keys.add(k); }
      else if (k === 'n') { if (!e.repeat) act.current.next(); }
      else if (k === 'e') { if (!e.repeat) act.current.endTurn(); }
      else if (k === ' ' && el?.tagName !== 'BUTTON') { e.preventDefault(); if (e.repeat) return; if (working.current) v.skip(); else if (aim.current) act.current.go(); }
    };
    const offKey = (e: KeyboardEvent) => { keys.delete(keyOf(e)); }, blur = () => keys.clear();
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', offKey); window.addEventListener('blur', blur);

    // One finger moves the map, a short tap is an order, two fingers or the wheel make the map larger or smaller.
    const px = (e: { clientX: number; clientY: number }) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * cv.width, y: (e.clientY - b.top) / b.height * cv.height }; };
    const fingers = new Map<number, { x: number; y: number }>(); let moved = false, gap = 0, hover = '';
    const zoomBy = (n: number) => { const was = v.z; zoom += n; fit(); if (v.z === was) zoom -= n; };
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button) return; if (!fingers.size) moved = false; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } if (fingers.size === 2) { const [p, q] = [...fingers.values()]; gap = Math.hypot(p.x - q.x, p.y - q.y); moved = true; } };
    const mv = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) {
        // The mouse over the map shows the way before the click.
        if (e.pointerType !== 'mouse' || working.current || !game.current) return;
        const q = px(e), t = v.tile(q.x, q.y), key = `${t.x},${t.y}`; if (key === hover) return; hover = key;
        const text = about(t.x, t.y); if (text) setNote(text);
        const to = castleOn(game.current, t.x, t.y) ?? t, f = army() && pickedUnits().length ? ways() : undefined; ghost.current = f ? pathTo(f, to.x, to.y) : undefined;
        return;
      }
      if (fingers.size === 2) { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); const [p, q] = [...fingers.values()], now = Math.hypot(p.x - q.x, p.y - q.y); if (now > gap * 1.25) { zoomBy(1); gap = now; } else if (now < gap / 1.25) { zoomBy(-1); gap = now; } return; }
      if (!moved && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 8) return;
      moved = true; const s = cv.width / cv.clientWidth / v.z; v.pan((f.x - e.clientX) * s, (f.y - e.clientY) * s); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => { if (!fingers.delete(e.pointerId) || moved || e.type === 'pointercancel') return; const q = px(e), t = v.tile(q.x, q.y); act.current.press(t.x, t.y, e.pointerType === 'mouse'); };
    let rolled = 0; const wheel = (e: WheelEvent) => { e.preventDefault(); rolled += e.deltaY; if (Math.abs(rolled) > 60) { zoomBy(rolled < 0 ? 1 : -1); rolled = 0; } };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', offKey); window.removeEventListener('blur', blur);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel);
    };
  }, [ready]);

  const jump = (e: React.PointerEvent<HTMLCanvasElement>) => { if (e.type === 'pointermove' && !e.buttons) return; const b = e.currentTarget.getBoundingClientRect(); view.current.look((e.clientX - b.left) / b.width * W - 0.5, (e.clientY - b.top) / b.height * H, true); };
  const g = game.current, k = kept.current, a = army(), c = spot.current, t = aim.current, u = pickedUnits(), hero = a && heroOf(a.u);
  const mp = movesOf(u), full = u.length ? Math.min(...u.map((x) => KINDS[x.k].moves)) : 0;
  const now = hold.current ?? (g ? bar(g) : { gold: 0, earn: 0, own: 0, armies: 0 }), { earn, own } = now, over = !!g?.end && !busy;
  const why = g && c ? canHire(g, c) : '';
  const strong = a ? order([...a.u])[a.u.length - 1] : undefined;
  const face = hero ? facePic(0, hero.n ?? '') : c ? pic(`c${c.home}`, () => castlePic(0, c.home, 0)) : strong ? bustPic(strong.k, 0) : pic('crest', () => crest(0));
  const who = c && !(t && a) ? c.name : hero ? hero.n! : a ? 'Your army' : 'The Stag kingdom';
  const chance = t ? (t.p >= 0.9 ? 'almost sure' : t.p >= 0.7 ? 'good' : t.p >= 0.45 ? 'even' : t.p >= 0.2 ? 'poor' : 'hopeless') : '';
  const foe = g && t?.strike ? armyAt(g, t.x, t.y) : undefined;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal kingdoms" onClick={(e) => e.stopPropagation()} data-kingdoms={!ready ? '' : !g ? 'new' : busy ? 'busy' : g.end || 'play'} data-day={g?.day ?? ''} data-castles={own} data-gold={g?.gold[0] ?? ''} data-sel={a ? a.id : ''} data-aim={t ? (t.strike ? 'attack' : 'march') : ''}>
        <GameHead game="kingdoms" fameOpt={g?.level ?? k?.level} title="Kingdoms" about={<>You are the Stag, in blue. The Lion and the Sun, played by the computer, want the same land. Take castles: each brings gold every day and trains soldiers. A kingdom without a castle is out, and you win when both are. Tap an army, tap where it should go, and march; roads are fastest, forest and hills slow, water needs a bridge. Tap the soldiers of an army to send only some of them. Before an attack you see your chances. In a battle the weakest go first, walls help the defenders, and a hero makes the whole army stronger, more so after victories. Villages bring gold to whoever visited them last, and a hero may find something in ruins. Soldiers cost a little gold every day. End Turn lets the others play: you see the marches that concern you, a tap on the map skips one, Skip all of them. On a computer the arrow keys or W A S D move the map, N goes to the next army, Space marches, E ends the turn. On Easy the others earn less gold than you, on Medium the same, on Hard more. The game is kept on this device after every march, so you can close it at any time.</>} onClose={onClose} />
        <div className="body">
          {ready && <>
            <div className="kgbar">
              <img src={pic('crest', () => crest(0))} alt="" />
              <span>Day <b data-day-now>{g?.day ?? 1}</b></span>
              <span title="Gold, and what comes in every day"><img src={pic('gold', () => icon('gold'))} alt="Gold" /><b>{now.gold}</b><i className={earn < 0 ? 'bad' : ''}>{earn >= 0 ? '+' : ''}{earn}</i></span>
              <span title="Your castles"><img src={pic('castle', () => icon('castle'))} alt="Castles" /><b>{own}</b></span>
              <span title="Your armies"><img src={pic('army', () => icon('army'))} alt="Armies" /><b>{now.armies}</b></span>
            </div>
            <div className="kgmain">
              <div className="garea kgmap">
                <div className="gfield">
                  <canvas ref={canvas} tabIndex={0} role="img" aria-label={g ? `Map of the land, day ${g.day}. You hold ${own} of 12 castles, the Lion ${g.castles.filter((x) => x.o === 1).length}, the Sun ${g.castles.filter((x) => x.o === 2).length}.` : 'Map of the land'} />
                  {g && !over && !menu && <div className="kgnote" data-kgnote aria-live="polite">{note || (busy && g.turn ? `The ${REALMS[g.turn]} kingdom is moving…` :  'Tap an army or a castle of yours.')}</div>}
                  {g && !g.end && !busy && !menu && t && (
                    <div className="kgask" data-chance={t.strike ? Math.round(t.p * 100) : undefined}>
                      <span>{t.strike ? <>{foe ? `${men(foe.u.length)} ${foe.o === 3 || castleAt(g, t.x, t.y) ? 'inside' : 'there'}` : 'Nobody inside'}. Your chances: <b className={t.p >= 0.7 ? 'good' : t.p >= 0.45 ? '' : 'bad'}>{chance}, {Math.round(t.p * 100)}%</b></> : t.today ? 'They get there today.' : `They arrive in ${1 + Math.ceil((t.way[t.way.length - 1].c - mp) / Math.max(1, full))} days.`}</span>
                      <button name="kg-go" onClick={() => go()}>{t.strike && t.today ? 'Attack' : 'March'}</button>
                      {t.own && <button name="kg-open" className="secondary" onClick={() => choose(t.x, t.y)}>Open</button>}
                      <button name="kg-no" className="secondary" aria-label="Not there" onClick={() => { aim.current = null; again(); }}>✕</button>
                    </div>
                  )}
                  {(!g || over || menu) && (
                    <div className="gover kgover">
                      <b>{menu || !g ? 'Three kingdoms, one land' : g.end === 'won' ? 'The land is yours!' : 'Your last castle has fallen'}</b>
                      <span>{menu ? 'A new game ends the one you are playing.' : !g ? 'You are the Stag. Take the castles of the Lion and the Sun.' : g.end === 'won' ? `Won on day ${g.day}: ${score(g)} points. Another land?` : `You held out for ${g.day} days. Try another land?`}</span>
                      <div className="kglevels">{LEVELS.map((l) => <button key={l} name={`kg-start-${l}`} className={l === (k?.level ?? 'easy') ? '' : 'secondary'} onClick={() => start(l)}>{LEVEL_NAME[l]}{k?.best[l] ? <small>best {k.best[l]}</small> : null}</button>)}</div>
                      {menu && <button name="kg-back" className="secondary" onClick={() => setMenu(false)}>Keep playing</button>}
                    </div>
                  )}
                </div>
              </div>
              <div className="kgside">
                <div className="kgmini"><canvas ref={mini} onPointerDown={jump} onPointerMove={jump} aria-label="Small map" /></div>
                <div className="kgcard">
                  <div className="kgface"><img src={face} alt="" className={hero ? 'full' : ''} /></div>
                  <div className="kgwho"><b data-kgwho>{who}</b>
                    <span>{c && !(t && a) ? `${c.gold} gold a day` : hero ? `+${command(hero)} for the whole army` : a ? men(a.u.length) : g ? `${own} of 12 castles` : ''}</span></div>
                  {c && !t && <div className="kgtrain" role="group" aria-label="What this castle trains">{TRAIN.map((q) => <button key={q} name={`kg-make-${q}`} className={c.make === q ? 'on' : 'secondary'} aria-pressed={c.make === q} title={`${KINDS[q].name}: strength ${KINDS[q].str}, ${KINDS[q].moves} moves, ${KINDS[q].days === 1 ? '1 day' : `${KINDS[q].days} days`}, ${KINDS[q].cost} gold, then ${KINDS[q].keep} a day. ${KINDS[q].note}.`} aria-label={`Train ${KINDS[q].many}, ${KINDS[q].cost} gold each`} disabled={busy} onClick={() => make(c, q)}><img src={bustPic(q, 0)} alt="" /><small>{KINDS[q].cost}</small></button>)}</div>}
                  {c && !t && <span className="kgsay" data-kgmake>{c.make ? `${KINDS[c.make].name}, ${KINDS[c.make].note}. ${c.left > 1 ? `Ready in ${c.left} days.` : 'Ready tomorrow.'}` : 'Nobody is being trained.'}</span>}
                  {c && !t && why !== 'alive' && <button name="kg-hero" className="kghero" disabled={!!why || busy} onClick={() => callHero(c)}>{why === 'room' ? 'No room for a hero' : `Call a hero, ${KINDS.h.cost} gold`}</button>}
                  {a && <div className="kgunits" role="group" aria-label="Who goes along">{a.u.map((x, i) => <button key={i} name={`kg-unit-${i}`} data-kind={x.k} className={picked().includes(i) ? 'on' : ''} aria-pressed={picked().includes(i)} title={`${x.n ?? KINDS[x.k].name}: strength ${KINDS[x.k].str}, ${x.m} of ${KINDS[x.k].moves} moves left. ${KINDS[x.k].note}.`} aria-label={`${x.n ?? KINDS[x.k].name}, ${x.m} moves left`} disabled={busy} onClick={() => toggle(i)}><img src={bustPic(x.k, 0)} alt="" /></button>)}</div>}
                  {a && <div className="kgmoves" data-moves={mp}><span className="kgpips" aria-hidden="true">{Array.from({ length: full }, (_, i) => <i key={i} className={i < mp ? 'on' : ''} />)}</span><span>{u.length ? `Moves ${mp}/${full}` : 'Tap who goes along'}</span></div>}
                  {!a && !c && <span className="kgsay">{g ? 'Tap an army or a castle of yours. Drag the map to look around.' : 'Choose how strong the others are.'}</span>}
                </div>
                <div className="kgacts">
                  <button name="kg-new" className="secondary" disabled={!g || busy} onClick={() => { if (g?.end) return; setMenu(true); }}><Lbl d={G.again}>New</Lbl></button>
                  <button name="kg-next" className="secondary" disabled={!g || !!g.end || busy} onClick={next}><Lbl d={G.play}>Next army</Lbl></button>
                  {g && busy && g.turn && !g.end
                    ? <button name="kg-skip" className="kgend secondary" disabled={view.current.rush} onClick={skipAll} title="Go straight to your next day. A tap on the map skips one march.">Skip</button>
                    : <button name="kg-end" className="kgend" disabled={!g || !!g.end || busy} onClick={endTurn}>End Turn</button>}
                </div>
              </div>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Kingdoms = withRules('kingdoms', KingdomsGame);
