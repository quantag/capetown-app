// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { BENCH, EGG, EYE, FOOD, GLASS, GOALS, HP, KILN, MOBS, NAMES, RECIPES, SLING, SLOTS, STEP, STONE, WATER, WOOL, build, cell, editsOf, fromChest, held, hold, isHandy, isKept, isNight, keep, lacks, look, lookMob, make, makeWorld, near, newGame, nextGoal, resume, run, toChest, toSlot, wake, type Game, type Happened, type Input, type KeptWorld, type Mode, type Recipe, type Things, type Tool } from '../lib/games/builder';
import { keyOf } from '../lib/games/keys';
import { sfx } from '../lib/gameSound';
import { secureGet, secureSet } from '../lib/storage';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';
import { withRules } from './Rules';
import { signOf, toolSign } from './builder3d/tiles';
import type { View } from './builder3d/view';
import poster from './builder3d/poster.webp';

const KEY = 'builder';
interface Kept { best: number; adventure?: KeptWorld; free?: KeptWorld }
interface Hud { mode: Mode; phase: Game['phase']; paused: boolean; hp: number; food: number; day: number; night: boolean; points: number; best: number; hold: number; slot: number; tools: string; fly: boolean; goal: number; quick: string; things: string; note: string; water: boolean; king: number }
/** What lies over the picture: the bag, what can be made, or a chest. */
type Panel = 'bag' | 'make' | 'chest' | null;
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
function BuilderGame({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState<'open' | 'menu' | 'load' | 'play'>('open');
  const [load, setLoad] = useState(0);
  const [hud, setHud] = useState<Hud | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const chest = useRef(-1);
  const [ask, setAsk] = useState(false);
  const [fail, setFail] = useState('');
  const game = useRef<Game | null>(null);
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

  const show = () => {
    const g = game.current; if (!g) return;
    const free = g.mode === 'free', count = (c: Things) => Object.entries(c).map(([k, n]) => `${k}:${n}`).join(' '), king = g.mobs.find((m) => m.kind === 'king');
    const n: Hud = { mode: g.mode, phase: g.phase, paused: paused.current, hp: g.hp, food: Math.ceil(g.food), day: g.day, night: isNight(g.time), points: g.points, best: g.best, hold: hold(g), slot: g.slot, tools: `${g.tools.pick}${g.tools.sword}${g.tools.shield}`, fly: g.me.fly, goal: free ? -1 : nextGoal(g), quick: g.quick.map((k) => `${k}:${free || !k ? '' : g.inv[k] ?? 0}`).join(' '), things: `${count(g.inv)}|${count(g.chests.get(chest.current) ?? {})}`, note: note.current, water: cell(g.world, Math.floor(g.me.x), Math.floor(g.me.y + EYE), Math.floor(g.me.z)) === WATER, king: king && Math.hypot(king.x - g.me.x, king.z - g.me.z) < 30 ? Math.max(1, Math.round(king.hp / MOBS.king.hp * 100)) : 0 };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const save = () => {
    const g = game.current; if (!g || g.phase === 'ready') return; savedAt.current = performance.now();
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
  const open = (what: Panel) => { if (what) pause(true); setPanel(what); if (!what) { chest.current = -1; pause(false); canvas.current?.focus({ preventScroll: true }); lock(); } };

  /** The graphics chip and the program for the picture. Asked for as soon as the window opens, while the menu stands. */
  const picture = () => (making.current ??= (async () => {
    const cv = canvas.current!; let gl: WebGL2RenderingContext | null = null;
    try { gl = cv.getContext('webgl2', { antialias: !touch || devicePixelRatio < 2, powerPreference: 'high-performance' }); } catch { /* none here */ }
    if (!gl) throw new Error(NO3D);
    const m = await import('./builder3d/view'); return m.builder3d(cv, gl, touch);
  })());
  const enter = async (mode: Mode, seed?: number) => {
    setStage('load'); setLoad(0.02); setAsk(false); setPanel(null); chest.current = -1; sfx('start'); letGo(); lock();
    try {
      const old = seed === undefined ? kept.current[mode] : undefined, k = isKept(old) ? old : undefined;
      const v = await picture(); if (!alive.current) { v.dispose(); return; } view.current = v; setLoad(0.15);
      const it = makeWorld(k?.seed ?? seed ?? Math.floor(Math.random() * 2 ** 31), k ? editsOf(k) : undefined);
      let r = it.next(), t = performance.now();
      while (!r.done) { if (performance.now() - t > 24) { setLoad(0.15 + r.value * 0.4); await new Promise((q) => setTimeout(q)); if (!alive.current) return; t = performance.now(); } r = it.next(); }
      const g = k ? resume(r.value, mode, k, kept.current.best) : newGame(r.value, mode, kept.current.best);
      setLoad(0.55); v.fit(); if (!(await v.world(g, (d) => { if (alive.current) setLoad(0.55 + d * 0.45); return alive.current; }))) return;
      g.phase = 'play'; game.current = g; paused.current = false; note.current = '';
      if (import.meta.env.DEV) Object.assign(window, { __builder: game, __builderView: v });
      if (!k) say(mode === 'free' ? 'Every cube is yours. Build!' : 'Your island. Begin with a tree');
      setStage('play'); show(); save(); canvas.current?.focus({ preventScroll: true });
    } catch (e) { if (alive.current) { unlock(); setFail(e instanceof Error && e.message === NO3D ? NO3D : 'The picture could not be loaded. Check the connection and try again.'); making.current = null; setStage('menu'); } }
  };
  const toMenu = () => { pause(true); save(); setStage('menu'); setAsk(false); sfx('tap'); };
  const wakeUp = () => { const g = game.current; if (!g || g.phase !== 'out') return; wake(g); sfx('start'); say('Good morning! Everything you had is still yours'); save(); show(); canvas.current?.focus({ preventScroll: true }); lock(); };
  const choose = (slot: number) => { const g = game.current; if (!g) return; g.slot = (slot + SLOTS) % SLOTS; sfx('pick'); show(); };
  /** `first`: a fresh press, not a button that is still held. */
  const place = (at?: [number, number], first = true) => {
    const g = game.current, v = view.current, cv = canvas.current; if (!g || !v || !cv || paused.current || g.phase !== 'play') return;
    const o: Happened = {}, d = at ? v.ray(...at) : v.ray(cv.clientWidth / 2, cv.clientHeight / 2);
    build(g, d, o, first); if (first) laying.current = at ? 0 : performance.now() + 320; if (o.hard) sfx('nope'); hear(g, o); show();
    if (o.open) { if (o.open === 'chest') chest.current = o.chest!; sfx('flip'); open(o.open); }
  };
  const doMake = (r: Recipe) => { const g = game.current; if (!g) return; const o: Happened = {}; if (make(g, r, o)) { sfx(r.tool ? 'star' : 'score'); const at = g.quick.indexOf(r.gives); if (r.gives && at >= 0) g.slot = at; hear(g, o); show(); } };
  const move = (act: (g: Game) => void) => { const g = game.current; if (!g) return; act(g); sfx('pick'); show(); };

  /** Sounds and words for what just happened. */
  const hear = (g: Game, o: Happened) => {
    view.current?.happened(g, o);
    if (o.dug) sfx(o.dug === STONE ? 'land' : o.dug === GLASS ? 'flip' : 'pop'); else if (o.hit) sfx('stomp'); else if (o.squeak) sfx('turn'); else if (o.tick) sfx('tap');
    if (o.put) sfx('place'); if (o.ate || o.heal) sfx('life'); if (o.splash) sfx('slide'); if (o.jump) sfx('move'); if (o.bounce) sfx('bounce'); if (o.land) sfx('land'); if (o.popped) sfx('pop'); if (o.door) sfx('door'); if (o.shot) sfx('shoot'); if (o.spat) sfx('move');
    if (o.says) say(o.says); if (o.gift) { sfx('coin'); say(o.gift === WOOL ? 'Two bales of wool' : o.gift === EGG ? 'A fresh egg' : ''); }
    if (o.night && g.mode === 'adventure') { sfx('check'); say(g.day < 2 ? 'Night falls. Monsters come out: stay in the light, or hit them' : 'Night falls. Monsters come out'); }
    if (o.slept) { sfx('level'); say(`Good morning! Day ${g.day}`); } else if (o.dawn && g.mode === 'adventure') { sfx('level'); say(`Morning! Night ${g.day} is over`); }
    if (o.king) { sfx('boom'); say('The ground shakes. The King of the Grumbles is coming!'); }
    if (o.goal !== undefined) { sfx('level'); say(GOALS[o.goal][1]); }
    if (o.hurt) { try { navigator.vibrate?.(o.out ? [60, 40, 90] : 45); } catch { /* not on this device */ } if (!o.out) sfx('hurt'); field.current?.animate?.([{ boxShadow: 'inset 0 0 90px 30px rgba(230,30,50,.75)' }, { boxShadow: 'inset 0 0 90px 30px rgba(230,30,50,0)' }], { duration: 420, pseudoElement: '::before' }); }
    if (o.out) { letGo(); unlock(); setPanel(null); sfx('over'); note.current = ''; if (g.points > 0) fameDone('builder', '', g.points); save(); }
  };

  useEffect(() => {
    alive.current = true;
    secureGet<Kept>(KEY).catch(() => undefined).then((k) => { if (!alive.current) return; if (k && typeof k === 'object') kept.current = { best: Number(k.best) || 0, adventure: isKept(k.adventure) ? k.adventure : undefined, free: isKept(k.free) ? k.free : undefined }; setStage('menu'); });
    picture().catch(() => { making.current = null; });
    return () => { alive.current = false; save(); if (document.pointerLockElement) document.exitPointerLock(); making.current?.then((v) => v.dispose(), () => {}); view.current = null; };
  }, []);

  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let raf = 0, last = 0, carry = 0; const mid = () => [cv.clientWidth / 2, cv.clientHeight / 2] as [number, number];
    const sized = new ResizeObserver(() => view.current?.fit()); sized.observe(cv);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current, v = view.current, dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
      if (!g || !v) return;
      const go = g.phase === 'play' && !paused.current, d = dig.current, k = keys.current, n = (a: Key, b: Key) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0);
      const dir = v.ray(...(d.at ?? mid()));
      if (go) {
        g.me.yaw += n('turnl', 'turnr') * dt * 2.4;
        const input: Input = { side: n('right', 'left') + stick.current.x, ahead: n('up', 'down') - stick.current.y, jump: k.has('jump') || held1.current.jump, down: k.has('sink') || held1.current.sink, dig: d.on || !!poke.current, dir: poke.current ?? dir }, out: Happened = {};
        const ran = carry + dt >= STEP; carry = run(g, carry + dt, input, Math.random, out); if (ran) poke.current = null;
        hear(g, out);
        if (laying.current && now > laying.current) { laying.current = now + 190; place(undefined, false); }
        if (now - savedAt.current > 20000) save();
      } else carry = 0;
      if (note.current && now - noteAt.current > 3200) note.current = '';
      show(); v.draw(g, go ? dt : 0, { dig: go && (d.on || !!poke.current), dir }, false);
    };
    raf = requestAnimationFrame(frame);

    const turn = (x: number, y: number, k: number) => { const g = game.current; if (!g || paused.current || g.phase !== 'play') return; g.me.yaw -= x * k; g.me.pitch = Math.max(-1.55, Math.min(1.55, g.me.pitch - y * k)); };
    const which = (e: KeyboardEvent) => (e.key === 'Shift' ? 'sink' : ({ ArrowLeft: 'turnl', a: 'left', ArrowRight: 'turnr', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'jump', c: 'sink' } as Record<string, Key>)[keyOf(e)]);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null, g = game.current; if ((t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || !g || g.phase !== 'play') return;
      const key = keyOf(e), w = which(e); if (el.querySelector('[data-bubag]')) return;
      if (w && !(key === ' ' && t?.tagName === 'BUTTON' && paused.current)) { e.preventDefault(); if (!e.repeat) { if (paused.current && w !== 'sink') { pause(false); lock(); } keys.current.add(w); } return; }
      if (e.repeat) return;
      if (/^[1-8]$/.test(key)) choose(Number(key) - 1);
      else if (key === 'e') { e.preventDefault(); open('bag'); }
      else if (key === 'f' && g.mode === 'free') { g.me.fly = !g.me.fly; show(); }
      else if (key === 'p') { if (paused.current) { pause(false); lock(); } else pause(true); }
    };
    const onUp = (e: KeyboardEvent) => { const w = which(e); if (w) keys.current.delete(w); };
    const away = () => pause(true), hidden = () => { if (document.hidden) { away(); save(); } };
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
      if (tap) { const g = game.current, v = view.current; if (!g || !v) return; const d = v.ray(...spot(e)); const m = lookMob(g, d); if (m && MOBS[m.kind].bad && hold(g) !== SLING) poke.current = d; else if (m || look(g, d) || hold(g) === SLING || FOOD[hold(g)]) place(spot(e)); }
    };
    // A second mouse button while the first is held comes only as a mouse event.
    const mouse = (e: MouseEvent) => { if (e.button === 2 && holds() && dig.current.on && !paused.current) { dig.current.on = false; place(); } };
    const wheel = (e: WheelEvent) => { if (paused.current || !game.current) return; e.preventDefault(); if (Math.abs(e.deltaY) > 3) choose(game.current.slot + (e.deltaY > 0 ? 1 : -1)); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover, .bubag, .bumenu')) e.preventDefault(); }, menu = (e: Event) => e.preventDefault();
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
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || keyOf(e) === 'e') { e.preventDefault(); e.stopImmediatePropagation(); open(null); } else if (/^[1-8]$/.test(keyOf(e))) choose(Number(keyOf(e)) - 1); };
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

  const quick = (hud?.quick ?? '').split(' ').filter(Boolean).map((q) => q.split(':')).map(([k, n]) => ({ k: Number(k), n }));
  const playing = stage === 'play', out = hud?.phase === 'out', g = game.current;
  const card = (mode: Mode, title: string, text: string) => { const k = kept.current[mode]; return <button key={mode} name={`bu-${mode}`} onClick={() => { setFail(''); if (game.current?.mode === mode && view.current && game.current.phase !== 'ready') { setStage('play'); sfx('start'); pause(false); lock(); } else void enter(mode); }}><b>{title}</b><span>{k ? `Go on: day ${k.day}` : text}</span></button>; };
  const heart = 'M12 21C5 15.500 2 12 2 7.800A5.300 5.300 0 0 1 12 5.500 5.300 5.300 0 0 1 22 7.800C22 12 19 15.500 12 21z', fruit = 'M12 8c-4-3-9-1-9 5 0 5 4 9 6.500 9 1.200 0 1.500-.6 2.500-.6s1.300.6 2.500.6C17 22 21 18 21 13c0-6-5-8-9-5zM12 7c0-3 1-4.500 3-5.500';
  /** Five signs, each worth two. */
  const row = (kind: string, d: string, n: number, label: string) => <div className={`burow ${kind}`} role="img" aria-label={`${label}: ${n} of 10`}>{[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24"><path d={d} />{n > i * 2 && <path d={d} className="on" style={n === i * 2 + 1 ? { clipPath: 'inset(-3px 50% -3px -3px)' } : undefined} />}</svg>)}</div>;
  const bar = (name: string) => quick.map(({ k, n }, i) => <button key={i} name={`${name}-${i + 1}`} className={hud!.slot === i ? 'on' : ''} aria-pressed={hud!.slot === i} aria-label={k ? `${NAMES[k]}${n ? `, ${n}` : ''}` : `Place ${i + 1}, empty`} title={k ? NAMES[k] : ''} onClick={() => { choose(i); if (!panel) canvas.current?.focus({ preventScroll: true }); }}>{k > 0 && <img src={signOf(k)} alt="" draggable={false} />}{n && <i>{n}</i>}</button>);
  const cells = (list: [number, number | ''][], name: string, act: (g: Game, k: number) => void, off?: (k: number) => boolean) => <div className="bucells">{list.map(([k, n]) => <button key={k} name={`${name}-${k}`} aria-label={`${NAMES[k]}${n ? `, ${n}` : ''}`} className={off?.(k) ? 'raw' : quick.some((q) => q.k === k) && name === 'bu-item' ? 'in' : ''} onClick={() => move((q) => act(q, k))}><img src={signOf(k)} alt="" draggable={false} /><span>{NAMES[k]}</span>{n !== '' && <i>{n}</i>}</button>)}</div>;
  const mine = (q: Game) => held(q).map((k) => [k, q.mode === 'free' ? '' : q.inv[k]] as [number, number | '']);
  const makeable = (q: Game) => { const rank = { '': 0, bench: 1, kiln: 1, things: 2, have: 9 }; return RECIPES.map((x) => ({ x, no: lacks(q, x) })).filter(({ x, no }) => no !== 'have' && !(x.tool && x.tool[1] > q.tools[x.tool[0]] + 1)).sort((a, b) => rank[a.no] - rank[b.no]); };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal builder" onClick={(e) => e.stopPropagation()} data-builder={stage === 'play' ? (out ? 'out' : hud?.paused ? 'paused' : 'play') : stage} data-mode={hud?.mode} data-hp={hud?.hp} data-hold={hud?.hold} data-day={hud?.day}>
        <GameHead game="builder" title="Builder" fameOpt="" about={<>An island made of cubes, all yours. The left mouse button digs and hits, the right one puts a cube down, opens doors and chests, eats and shoots. On a phone hold a finger on a cube to dig it and tap to build; the round buttons do the same at the cross in the middle. In the Adventure you collect what you need. Trunks become planks, planks a workbench, and beside it come better picks, swords, a shield, a sling, doors, chests and a bed. A kiln melts copper with coal, makes glass and brick, and cooks. Coal, copper, crystals and sunstone lie in the rock, the best of it deepest down; each needs a better pick. What you hold lies in the bar: tap a place in it, then a thing in the bag. You get hungry: eat apples, carrots from your own garden, eggs, or something cooked, and your hearts come back by themselves. Sheep give wool and hens give eggs. At night, and in dark caves at any time, monsters come: Grumbles run at you, Sproings leap, Puffcaps spit spores from afar, Flits fly, and a Rockling looks like a stone until you are near. Every fifth night their King comes. Monsters stay out of the light of torches and lamps, cannot open doors, and burst in the morning sun. A bed takes you through the night and is where you wake up when you are knocked out: things and buildings stay, only the points begin again. A night gives 100 points, a goal 20, a chest in the ruins 30, a monster 10 to 40, the King 300. In Free building every cube is there without end, you can fly, and there are no monsters. On a computer: W A S D walk, the mouse looks round, Space jumps, Shift climbs down a rope, E opens the bag, 1 to 8 or the wheel choose, F flies in Free building, P or Esc pauses. Both worlds are kept on this device only.</>} onClose={onClose} />
        <div className="body">
          <div className="garea buarea" ref={area}>
            <div ref={field} className={`gfield${hud?.water && playing ? ' wet' : ''}`}>
              <canvas ref={canvas} tabIndex={0} role="img" aria-label="Builder, an island made of cubes" />
              {playing && hud && !out && <>
                <i className="bucross" aria-hidden="true" />
                <div className="butop">
                  {hud.mode === 'adventure' ? <div className="bulife">{row('hearts', heart, hud.hp, 'Health')}{row('food', fruit, hud.food, 'Food')}</div> : <button type="button" name="bu-fly" className={`bupill bufly${hud.fly ? ' on' : ''}`} aria-pressed={hud.fly} onClick={() => { const q = game.current; if (q) { q.me.fly = !q.me.fly; if (q.me.fly && q.me.ground) q.me.y += 0.3; sfx('jump'); show(); canvas.current?.focus({ preventScroll: true }); } }}><Icon d={WING} size={20} stroke={2.6} /><b>{hud.fly ? 'Flying' : 'Fly'}</b></button>}
                  <div className="bupill" data-buday><svg viewBox="0 0 24 24" aria-hidden="true">{hud.night ? <path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10z" fill="#ffe9a8" /> : <><circle cx="12" cy="12" r="5" fill="#ffc93a" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="#ffc93a" strokeWidth="2.2" strokeLinecap="round" /></>}</svg><b>{hud.night ? 'Night' : 'Day'} {hud.day}</b></div>
                  {hud.mode === 'adventure' && <div className="bupill" data-bupoints><b data-score>{hud.points}</b><span>points</span></div>}
                </div>
                {hud.king > 0 && <div className="buking" role="img" aria-label={`The King of the Grumbles: ${hud.king} percent`}><b>King of the Grumbles</b><i><u style={{ width: `${hud.king}%` }} /></i></div>}
                {touch && <>
                  <div className="buleft" data-bustick role="group" aria-label="Walk" {...onStick}><div className="buplate" ref={plate}><i /></div></div>
                  <button type="button" name="bu-dig" className="buround dig" tabIndex={-1} aria-label="Dig: hold" {...thumb(() => { dig.current = { on: true, at: null }; }, () => { dig.current = { on: false, at: null }; })}><img src={toolSign('pick', Number(hud.tools[0]) || 1)} alt="" draggable={false} /></button>
                  <button type="button" name="bu-build" className="buround build" tabIndex={-1} aria-label={FOOD[hud.hold] ? 'Eat' : hud.hold === SLING ? 'Shoot' : 'Build or use'} {...thumb(() => place(), () => { laying.current = 0; })}>{hud.hold ? <img src={signOf(hud.hold)} alt="" draggable={false} /> : <Icon d={HOME} size={26} stroke={2.2} />}</button>
                  <button type="button" name="bu-jump" className="buround jump" tabIndex={-1} aria-label={hud.fly ? 'Up' : 'Jump'} {...thumb(() => { held1.current.jump = true; }, () => { held1.current.jump = false; })}><Icon d={WING} size={28} stroke={2.6} /></button>
                  {hud.fly && <button type="button" name="bu-sink" className="buround sink" tabIndex={-1} aria-label="Down" {...thumb(() => { held1.current.sink = true; }, () => { held1.current.sink = false; })}><Icon d={<path d="M12 4v15M6 13l6 6 6-6" />} size={24} stroke={2.6} /></button>}
                </>}
                {hud.note && !panel && <div className="gnote" data-bunote>{hud.note}</div>}
                {hud.paused && !panel && !ask && <div className="ghint">Paused. {touch ? 'Tap' : 'Click'} to go on</div>}
              </>}
              {!playing && <div className="buload" data-buload={stage === 'load' ? Math.round(load * 100) : stage}>
                <img src={poster} alt="" decoding="async" />
                {stage === 'load' && <div className="bubar" role="progressbar" aria-label="Making the island" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(load * 100)}><b>Making the island…</b><i><u style={{ transform: `scaleX(${Math.max(0.04, load)})` }} /></i></div>}
                {stage === 'menu' && <div className="bumenu">{fail && <p role="alert" data-bufail>{fail}</p>}{card('adventure', 'Adventure', 'Collect, make things, fight monsters')}{card('free', 'Free building', 'Every cube, flying, no monsters')}</div>}
              </div>}
              {playing && out && <div className="gover" data-buout><b>Knocked out!</b><span>{hud!.points} points, day {hud!.day}{hud!.points > 0 && hud!.points >= hud!.best ? ', your best' : ''}</span><span>Your things and your buildings are still there.</span><button name="bu-wake" onClick={wakeUp}><Lbl d={G.play}>Wake up</Lbl></button></div>}
              {playing && panel && g && hud && <div className="bubag" data-bubag={panel} role="dialog" aria-label="Bag">
                <header>{panel === 'chest' ? <b>Chest</b> : <div role="tablist"><button name="bu-tab-bag" role="tab" aria-selected={panel === 'bag'} onClick={() => setPanel('bag')}>Bag</button>{g.mode === 'adventure' && <button name="bu-tab-make" role="tab" aria-selected={panel === 'make'} onClick={() => setPanel('make')}>Make</button>}</div>}<button name="bu-bag-close" onClick={() => open(null)}>Back</button></header>
                {panel === 'bag' && <div className="bupage">
                  <div className="buquick">{bar('bu-place')}</div>
                  <p className="small">{g.mode === 'free' ? 'Choose a place in the bar, then a cube for it.' : 'Choose a place in the bar, then a thing for it. Pale things are only there to make something from.'}</p>
                  {g.mode === 'adventure' && <div className="butools">{(['pick', 'sword', 'shield'] as Tool[]).map((t) => g.tools[t] > 0 && <span key={t}><img src={toolSign(t, g.tools[t])} alt="" />{RECIPES.find((x) => x.tool?.[0] === t && x.tool[1] === g.tools[t])!.name}</span>)}{!g.tools.pick && <span>No tools yet: open Make</span>}</div>}
                  {cells(mine(g), 'bu-item', toSlot, (k) => !isHandy(k))}
                </div>}
                {panel === 'make' && <div className="bupage">
                  {(near(g, BENCH) || near(g, KILN)) && <p className="small">Beside you: {[near(g, BENCH) && 'a workbench', near(g, KILN) && 'a kiln'].filter(Boolean).join(' and ')}.</p>}
                  <ul>{makeable(g).map(({ x, no }) => <li key={x.id} className={no ? '' : 'on'}><button name={`bu-make-${x.id}`} disabled={!!no} onClick={() => doMake(x)}><img src={x.tool ? toolSign(...x.tool) : signOf(x.gives)} alt="" /><span><b>{x.name}{x.n > 1 ? ` ×${x.n}` : ''}</b><small>{x.needs.map(([k, n]) => <em key={k} className={(g.inv[k] ?? 0) >= n ? 'ok' : ''}><img src={signOf(k)} alt={NAMES[k]} title={NAMES[k]} />{Math.min(g.inv[k] ?? 0, 999)}/{n}</em>)}{x.at && !near(g, x.at === 'bench' ? BENCH : KILN) && <em className="at"><img src={signOf(x.at === 'bench' ? BENCH : KILN)} alt="" />{x.at === 'bench' ? 'beside a workbench' : 'beside a kiln'}</em>}</small></span></button></li>)}</ul>
                </div>}
                {panel === 'chest' && <div className="bupage">
                  <h4>In the chest <button name="bu-take-all" onClick={() => move((q) => { for (const k of Object.keys(q.chests.get(chest.current) ?? {})) fromChest(q, chest.current, Number(k)); })}>Take all</button></h4>
                  {Object.keys(g.chests.get(chest.current) ?? {}).length ? cells(Object.entries(g.chests.get(chest.current)!).map(([k, n]) => [Number(k), n]), 'bu-out', (q, k) => fromChest(q, chest.current, k)) : <p className="small">Empty. Tap a thing below to put it in.</p>}
                  <h4>In your bag</h4>{cells(mine(g), 'bu-in', (q, k) => toChest(q, chest.current, k))}
                </div>}
              </div>}
            </div>
          </div>
          {playing && hud && <div className="bubar2">
            <button name="bu-bag" className="bubagbtn" onClick={() => open(panel ? null : 'bag')} disabled={out} aria-expanded={!!panel}><Icon d={BAG} size={22} stroke={2.2} /><span>Bag</span></button>
            <div className="buquick" role="group" aria-label="What is in your hand">{bar('bu-slot')}</div>
          </div>}
          {playing && hud && <div className="gstatus bustatus" aria-live="polite" data-bugoal={hud.goal}>{hud.mode === 'free' ? (hud.hold ? NAMES[hud.hold] : '') : hud.goal < 0 ? 'All goals done. The island is yours.' : <><b>Next:</b> {GOALS[hud.goal][0]}</>}</div>}
          {playing && hud && <div className="gameacts">
            {ask ? <><span className="small">A new island? This one and what you built on it are gone.</span><button name="bu-new-yes" className="danger" onClick={() => void enter(hud.mode, Math.floor(Math.random() * 2 ** 31))}>New island</button><button name="bu-new-no" className="secondary" onClick={() => { setAsk(false); }}>Keep this one</button></> : <>
              <button name="bu-pause" className="secondary" disabled={out} onClick={() => { if (hud.paused) { pause(false); lock(); } else pause(true); canvas.current?.focus({ preventScroll: true }); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
              <button name="bu-menu" className="secondary" title="Adventure or free building" disabled={out} onClick={toMenu}><Lbl d={I.apps}>Menu</Lbl></button>
              <button name="bu-new" className="secondary" aria-label="New island" title="A new island" onClick={() => { setPanel(null); pause(true); setAsk(true); }}><Lbl d={G.again}>New</Lbl></button>
            </>}
          </div>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Builder = withRules('builder', BuilderGame);
