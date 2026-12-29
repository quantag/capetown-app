// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import { keyOf } from '../lib/games/keys';
import { BUILDS, CAN_BUILD, LEVELS, N, TRAINS, UNITS, afford, buildOf, canPlace, capOf, clock, costText, idlers, keepable, loadEmpires, midOf, newGame, order, place, popOf, run, saveEmpires, score, sizeOf, train, unitOf, whatAt, type BKind, type Game, type Kept, type Level, type UKind } from '../lib/games/empires';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import type { Hud, View } from './empires3d/view';
import poster from './empires3d/poster.webp';

const LEVEL_NAME: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const WHY = { cost: 'Not enough for that yet.', room: 'No room: build a House first.', full: 'That is enough in the queue.', no: '' };
const PING = { move: '#7dffa0', hit: '#ff6a5a', gather: '#ffe27a', build: '#ffe27a', farm: '#ffe27a', '': '#7dffa0' };

/**
 * Empires, the strategy game in real time for one player against a town of the computer (rules and the computer in
 * lib/games/empires.ts, the picture in ui/empires3d). With a mouse: the left button chooses, a pull moves the map, a
 * pull with Shift held draws a frame round several people, the right button sends them. With a finger: a tap chooses,
 * a tap elsewhere sends, a pull moves the map and two fingers bring it nearer. The Frame button makes every pull a frame. The game is kept now and then, and when the window is closed.
 */
function EmpiresGame({ onClose }: { onClose: () => void }) {
  const [, redraw] = useState(0);
  const again = () => redraw((n) => n + 1);
  const [stage, setStage] = useState<'' | 'new' | 'play' | 'none'>('');
  const [note, setNote] = useState<{ text: string; at?: { x: number; y: number } } | null>(null);
  const [boxing, setBoxing] = useState(false);
  const kept = useRef<Kept>({ level: 'easy', best: {} });
  const game = useRef<Game | null>(null);
  const view = useRef<View | null>(null);
  const hud = useRef<Hud>({ sel: [] });
  const placing = useRef<{ k: BKind; x: number; y: number; set: boolean } | null>(null);
  const paused = useRef(false);
  const menu = useRef(false);
  const boxMode = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  const say = (text: string, at?: { x: number; y: number }, ms = 4000) => { setNote({ text, at }); clearTimeout(noteTimer.current); noteTimer.current = setTimeout(() => setNote(null), ms); };
  const keep = () => { const g = game.current, k = kept.current; k.game = g && !g.end ? keepable(g) : undefined; void saveEmpires({ ...k }).catch(() => {}); };
  const start = (level: Level, old?: Game) => {
    const g = old ?? newGame(level); kept.current.level = g.level; game.current = g; hud.current = { sel: [] }; placing.current = null; paused.current = false; menu.current = false;
    view.current?.world(g); if (!old) { sfx('start'); keep(); } setStage('play'); canvas.current?.focus();
  };
  const mine = () => { const g = game.current; return g ? hud.current.sel.map((id) => unitOf(g, id)).filter((u) => !!u && u.o === 0) as NonNullable<ReturnType<typeof unitOf>>[] : []; };
  const choose = (ids: number[], b?: number) => { hud.current.sel = ids; hud.current.selB = b; placing.current = null; again(); };
  const send = (x: number, y: number, unit?: number) => {
    const g = game.current, v = view.current; if (!g || !v) return;
    const t = unit !== undefined ? { x, y, unit } : whatAt(g, x, y, 0), said = order(g, hud.current.sel, t);
    if (said) { v.ping(x, y, PING[said]); sfx(said === 'hit' ? 'turn' : 'move'); }
  };
  /** A press on the picture: with the left button or a finger. */
  const press = (px: number, py: number, finger: boolean, more: boolean, twice: boolean) => {
    const g = game.current, v = view.current; if (!g || !v || g.end) return;
    const hit = v.pick(px, py, finger ? 34 : 22, g), p = placing.current;
    if (p) { const s = sizeOf(p.k); p.x = Math.round(hit.x - s / 2); p.y = Math.round(hit.y - s / 2); p.set = true; if (!finger) build(); again(); return; }
    const u = hit.unit !== undefined ? unitOf(g, hit.unit) : undefined, h = hud.current;
    if (u && u.o === 0) {
      if (twice) choose(v.inBox(g, [0, 0, 1e5, 1e5]).filter((id) => unitOf(g, id)?.k === u.k));
      else choose(more ? (h.sel.includes(u.id) ? h.sel.filter((id) => id !== u.id) : [...h.sel, u.id]) : [u.id]);
      sfx('pick'); return;
    }
    const t = u ? { x: hit.x, y: hit.y, unit: u.id } : whatAt(g, hit.x, hit.y, 0), b = t.build !== undefined ? buildOf(g, t.build) : undefined;
    if (finger && h.sel.length) {
      const work = b && b.o === 0 && mine().some((q) => q.k === 'villager') && (!b.built || b.hp < BUILDS[b.k].hp || b.k === 'farm' || (b.k === 'hall' && mine().some((q) => q.load > 0)));
      if (!b || b.o !== 0 || work) { send(hit.x, hit.y, u?.id); return; }
    }
    if (b && b.o === 0) { choose([], b.id); sfx('pick'); return; }
    if (finger && h.selB !== undefined && !u && !b) { rally(hit.x, hit.y); return; }
    if (h.sel.length || h.selB !== undefined) choose([]);
  };
  const rally = (x: number, y: number) => { const g = game.current, b = g && hud.current.selB !== undefined ? buildOf(g, hud.current.selB) : undefined; if (b && b.o === 0 && TRAINS[b.k]) { b.rally = { x, y }; view.current?.ping(x, y, '#9ad0ff'); sfx('flag'); } };
  const build = () => {
    const g = game.current, p = placing.current; if (!g || !p) return;
    if (!afford(g, 0, BUILDS[p.k].cost)) { say(WHY.cost); sfx('nope'); return; }
    if (!canPlace(g, 0, p.k, p.x, p.y)) { say('It cannot stand there.'); sfx('nope'); return; }
    place(g, 0, p.k, p.x, p.y, mine().filter((u) => u.k === 'villager').map((u) => u.id)); sfx('place'); placing.current = null; again();
  };
  const make = (k: UKind) => { const g = game.current, id = hud.current.selB; if (!g || id === undefined) return; const why = train(g, id, k); if (why) { say(WHY[why]); sfx('nope'); } else sfx('tap'); again(); };
  const plan = (k: BKind) => {
    const g = game.current, v = view.current; if (!g || !v) return;
    if (!afford(g, 0, BUILDS[k].cost)) { say(`${BUILDS[k].name} costs ${costText(BUILDS[k].cost)}.`); sfx('nope'); return; }
    const c = v.pick(canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2, 0, g), s = sizeOf(k);
    placing.current = { k, x: Math.round(c.x - s / 2), y: Math.round(c.y - s / 2), set: false }; say(touch ? 'Tap where it should stand, then Build here.' : 'Click where it should stand. Esc: not now.', undefined, 6000); again();
  };
  const idle = () => { const g = game.current; if (!g) return; const l = idlers(g), cur = l.findIndex((u) => hud.current.sel.includes(u.id)), u = l[(cur + 1) % Math.max(1, l.length)]; if (u) { choose([u.id]); view.current?.look(u.x, u.y); } };
  const army = () => { const g = game.current; if (!g) return; const l = g.units.filter((u) => u.o === 0 && u.k !== 'villager'); if (l.length) choose(l.map((u) => u.id)); else say('No soldiers yet: build a Barracks.'); };
  const home = () => { const g = game.current, b = g?.builds.find((q) => q.o === 0 && q.k === 'hall'); if (b) { const m = midOf(b); view.current?.look(m.x, m.y); choose([], b.id); } };
  const pause = (on = !paused.current) => { paused.current = on; if (on) keep(); again(); };
  const act = useRef({ press, send, rally, build, idle, army, home, pause, choose, say, keep, again }); act.current = { press, send, rally, build, idle, army, home, pause, choose, say, keep, again };

  useEffect(() => { let alive = true; loadEmpires().then((k) => { if (!alive) return; kept.current = k; setStage((s) => (s === 'none' ? s : 'new')); }); return () => { alive = false; }; }, []);
  // The picture, the clock and the hands: one loop for all of it.
  useEffect(() => {
    const cv = canvas.current, ov = over.current; if (!cv || !ov) return;
    let v: View | null = null, raf = 0, last = performance.now(), dead = false, kept30 = 0, miniAt = 0, hudAt = 0;
    const held = new Set<string>();
    import('./empires3d/view').then((m) => {
      if (dead) return;
      try { v = m.empires3d(cv, ov, touch); } catch { setStage('none'); return; }
      view.current = v; if (game.current) v.world(game.current);
      if (import.meta.env.DEV) Object.assign(window, { __empires: { game, view: v, hud, placing, act } });
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now; const g = game.current; if (!g || !v) return;
        const live = !paused.current && !menu.current && !g.end;
        if (live) {
          run(g, dt);
          for (const e of g.ev) { v.happened(g, e); if (e.t === 'alarm') { act.current.say('Your people are under attack!', { x: e.x, y: e.y }, 7000); sfx('check'); } else if (e.t === 'fall') sfx('boom'); else if (e.t === 'built' && !e.o) sfx('level'); else if (e.t === 'trained' && !e.o) sfx('join'); else if (e.t === 'chop' && Math.random() < 0.25) sfx('tap'); else if (e.t === 'die' && !e.o) sfx('hurt'); }
          g.ev.length = 0;
          if (g.end) { const pts = score(g), k = kept.current; sfx(g.end === 'won' ? 'win' : 'over'); if (pts) { fameDone('empires', g.level, pts); if (pts > (k.best[g.level] ?? 0)) k.best[g.level] = pts; } hud.current = { sel: [] }; placing.current = null; act.current.keep(); act.current.again(); }
          const sp = 26 * dt * (held.has('shift') ? 2 : 1); let dx = 0, dy = 0; if (held.has('left') || held.has('a')) dx -= sp; if (held.has('right') || held.has('d')) dx += sp; if (held.has('up') || held.has('w')) dy -= sp; if (held.has('down') || held.has('s')) dy += sp; if (dx || dy) v.pan(dx * 30, dy * 30);
          if ((kept30 += dt) > 30) { kept30 = 0; act.current.keep(); }
        }
        const h = hud.current, p = placing.current; h.sel = h.sel.filter((id) => unitOf(g, id)); if (h.selB !== undefined && !buildOf(g, h.selB)) h.selB = undefined;
        h.ghost = p ? { k: p.k, x: p.x, y: p.y, ok: canPlace(g, 0, p.k, p.x, p.y) } : undefined;
        v.draw(g, live ? dt : 0, h);
        if (now - miniAt > 250 && mini.current) { miniAt = now; v.mini(mini.current, g); }
        if (now - hudAt > 200) { hudAt = now; act.current.again(); }
      };
      raf = requestAnimationFrame(loop);
    }).catch(() => setStage('none'));
    const at = (e: { clientX: number; clientY: number }) => { const b = ov.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const fingers = new Map<number, { x: number; y: number }>(); let from: { x: number; y: number; id: number; btn: number; box: boolean } | null = null, moved = false, gap = 0, lastTap = { t: 0, x: 0, y: 0 };
    const down = (e: PointerEvent) => {
      cv.focus(); const p = at(e); fingers.set(e.pointerId, p); try { ov.setPointerCapture(e.pointerId); } catch { /* gone */ }
      if (fingers.size === 2) { const [a, b] = [...fingers.values()]; gap = Math.hypot(a.x - b.x, a.y - b.y); moved = true; hud.current.box = undefined; return; }
      from = { ...p, id: e.pointerId, btn: e.button, box: boxMode.current || (e.pointerType === 'mouse' && e.shiftKey) }; moved = false;
    };
    const mv = (e: PointerEvent) => {
      const p = at(e), g = game.current, pl = placing.current;
      if (!fingers.has(e.pointerId)) { if (pl && g && v && e.pointerType === 'mouse') { const h = v.pick(p.x, p.y, 0, g), s = sizeOf(pl.k); pl.x = Math.round(h.x - s / 2); pl.y = Math.round(h.y - s / 2); } return; }
      const was = fingers.get(e.pointerId)!; fingers.set(e.pointerId, p);
      if (fingers.size === 2) { const [a, b] = [...fingers.values()], now = Math.hypot(a.x - b.x, a.y - b.y); if (gap > 0 && now > 0) v?.zoom(gap / now); gap = now; v?.pan((was.x - p.x) / 2, (was.y - p.y) / 2); return; }
      if (!from || from.id !== e.pointerId) return;
      if (!moved && Math.hypot(p.x - from.x, p.y - from.y) < (e.pointerType === 'mouse' ? 5 : 10)) return;
      moved = true;
      if (from.btn === 2) return;
      if (from.box && from.btn === 0 && !placing.current) hud.current.box = [from.x, from.y, p.x, p.y]; else { ov.classList.add('pulled'); v?.pan(was.x - p.x, was.y - p.y); }
    };
    const up = (e: PointerEvent) => {
      const p = at(e), had = fingers.delete(e.pointerId), g = game.current; ov.classList.remove('pulled'); if (!had || !from || from.id !== e.pointerId) { if (!fingers.size) from = null; return; }
      const f = from; from = null; const box = hud.current.box; hud.current.box = undefined;
      if (e.type === 'pointercancel' || !g || !v || paused.current || menu.current) return;
      if (box) { const ids = v.inBox(g, box); if (ids.length) { act.current.choose(ids); sfx('pick'); } return; }
      if (moved) return;
      if (e.pointerType === 'mouse' && f.btn === 2) { const h = v.pick(p.x, p.y, 22, g); if (placing.current) { placing.current = null; return; } if (hud.current.sel.length) act.current.send(h.x, h.y, h.unit); else act.current.rally(h.x, h.y); return; }
      if (e.pointerType === 'mouse' && f.btn !== 0) return;
      const now = performance.now(), twice = now - lastTap.t < 380 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 24; lastTap = { t: now, x: p.x, y: p.y };
      act.current.press(p.x, p.y, e.pointerType !== 'mouse', e.shiftKey, twice);
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); v?.zoom(e.deltaY > 0 ? 1.12 : 0.89); };
    const menuKey = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return; const k = keyOf(e); if (e.type === 'keyup') { held.delete(k); return; }
      if (['left', 'right', 'up', 'down', 'a', 'd', 'w', 's', 'shift'].includes(k)) { held.add(k); if (k !== 'shift') e.preventDefault(); return; }
      if (k === 'escape' && (placing.current || hud.current.sel.length || hud.current.selB !== undefined)) { e.stopPropagation(); act.current.choose([]); }
      else if (k === 'p') act.current.pause(); else if (k === '.') act.current.idle(); else if (k === 'h') act.current.home();
    };
    const blur = () => held.clear(), hide = () => { if (document.hidden && game.current && !game.current.end) act.current.pause(true); };
    ov.addEventListener('pointerdown', down); ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up); ov.addEventListener('wheel', wheel, { passive: false }); ov.addEventListener('contextmenu', menuKey);
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true); window.addEventListener('blur', blur); document.addEventListener('visibilitychange', hide);
    return () => {
      dead = true; cancelAnimationFrame(raf); act.current.keep(); v?.dispose(); view.current = null; clearTimeout(noteTimer.current);
      ov.removeEventListener('pointerdown', down); ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); ov.removeEventListener('pointercancel', up); ov.removeEventListener('wheel', wheel); ov.removeEventListener('contextmenu', menuKey);
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKey, true); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  const g = stage === 'play' ? game.current : null, k = kept.current, h = hud.current, p = placing.current, us = mine(), b = g && h.selB !== undefined ? buildOf(g, h.selB) : undefined;
  const res = g?.res[0], pop = g ? popOf(g, 0) : 0, cap = g ? capOf(g, 0) : 0, idleN = g ? idlers(g).length : 0, vill = us.filter((u) => u.k === 'villager'), over2 = !!g?.end;
  const state = stage === '' ? '' : stage === 'none' ? 'none' : !g || menu.current ? 'new' : g.end ? 'over' : paused.current ? 'paused' : 'play';
  const kinds = [...new Set(us.map((u) => u.k))], title = p ? BUILDS[p.k].name : b ? BUILDS[b.k].name : us.length === 1 ? UNITS[us[0].k].name : us.length ? `${us.length} people` : 'Your town';
  const info = p ? `${costText(BUILDS[p.k].cost)}: ${BUILDS[p.k].note}` : b ? (b.built ? `${Math.ceil(b.hp)} of ${BUILDS[b.k].hp}. ${b.queue.length ? `Training: ${b.queue.map((q) => UNITS[q].name).join(', ')}` : BUILDS[b.k].note}` : `Being built: ${Math.round(b.prog * 100)}%`) : us.length === 1 ? `${Math.ceil(us[0].hp)} of ${UNITS[us[0].k].hp}, ${us[0].load ? `carries ${us[0].load} ${us[0].carry}` : UNITS[us[0].k].note}` : us.length ? kinds.map((q) => `${us.filter((u) => u.k === q).length} ${us.filter((u) => u.k === q).length === 1 ? UNITS[q].name.toLowerCase() : UNITS[q].many}`).join(', ') : idleN ? `${idleN} of your villagers ${idleN === 1 ? 'has' : 'have'} nothing to do.` : touch ? 'Tap somebody, then tap where to go or what to do.' : 'Click somebody, then right-click where to go or what to do. Pull the land to move the map.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal empires" onClick={(e) => e.stopPropagation()} data-empires={state} data-level={g?.level ?? ''} data-food={res?.food ?? ''} data-wood={res?.wood ?? ''} data-gold={res?.gold ?? ''} data-pop={g ? pop : ''} data-sel={us.length} data-selb={b?.k ?? ''} data-placing={p?.k ?? ''}>
        <GameHead game="empires" fameOpt={g?.level ?? k.level} title="Empires" about={<>You begin with a Town Hall and four villagers; in the far corner the computer does the same. Villagers gather food from bushes and farms, wood from trees and gold from the rocks, and they build. Houses make room for more people, the Barracks trains swordsmen, archers and knights, towers guard the town. Whoever loses the Town Hall has lost. With a mouse: click to choose, right-click to send. Pull the land to move the map (the arrow keys and the small map do it too), and turn the wheel to come nearer. Hold Shift and pull a frame round several people to choose them all, or press Frame first. With a finger: tap to choose, tap again to send, pull to move the map, two fingers to come nearer, and Frame to choose several. What you have not seen is dark. The game is kept when you leave.</>} onClose={onClose} />
        <div className="body">
          <div className="embar" aria-label="What your town has">
            <span className="emres food" title="Food"><i />Food <b>{res?.food ?? 0}</b></span><span className="emres wood" title="Wood"><i />Wood <b>{res?.wood ?? 0}</b></span><span className="emres gold" title="Gold"><i />Gold <b>{res?.gold ?? 0}</b></span>
            <span className={`emres pop${g && pop >= cap ? ' full' : ''}`} title="People, and how many the town has room for"><i />People <b>{pop}/{cap}</b></span><span className="emclock">{g ? clock(g.time) : ''}</span>
          </div>
          <div className="garea emmap">
            <div className="gfield">
              <canvas ref={canvas} tabIndex={0} role="img" aria-label="The land with your town" />
              <canvas ref={over} className="emover" />
              {stage === 'none' && <div className="gover"><b>No 3D picture here</b><span>This browser or device cannot draw the land. Try another browser.</span></div>}
              {g && !over2 && !menu.current && note && <button type="button" className="gnote emnote" name="em-note" data-emnote onClick={() => { if (note.at) view.current?.look(note.at.x, note.at.y); }}>{note.text}</button>}
              {g && !over2 && !menu.current && paused.current && <div className="gover empause"><b>Paused</b><button name="em-resume" onClick={() => pause(false)}>Go on</button></div>}
              {stage !== '' && stage !== 'none' && (!g || over2 || menu.current) && (
                <div className="gover emover2" style={g ? undefined : { background: `linear-gradient(rgba(14, 12, 10, .5), rgba(14, 12, 10, .62)), url(${poster}) center / cover` }}>
                  <b>{menu.current ? 'A new game?' : !g ? 'Two towns, one land' : g.end === 'won' ? 'Their Town Hall has fallen!' : 'Your Town Hall has fallen'}</b>
                  <span>{menu.current ? 'A new game ends the one you are playing.' : !g ? 'Gather, build, train soldiers, and take the Town Hall in the far corner.' : g.end === 'won' ? `Won in ${clock(g.time)}: ${score(g)} points. Another land?` : `You held out for ${clock(g.time)}. Try another land?`}</span>
                  {!g && k.game && <button name="em-continue" onClick={() => start(k.game!.level, k.game)}>Go on with your game ({LEVEL_NAME[k.game.level]}, {clock(k.game.time)})</button>}
                  <div className="emlevels">{LEVELS.map((l) => <button key={l} name={`em-start-${l}`} className={l === k.level && !(!g && k.game) ? '' : 'secondary'} onClick={() => start(l)}>{LEVEL_NAME[l]}{k.best[l] ? <small>best {k.best[l]}</small> : null}</button>)}</div>
                  {menu.current && <button name="em-back" className="secondary" onClick={() => { menu.current = false; again(); }}>Keep playing</button>}
                </div>
              )}
            </div>
          </div>
          <div className="empanel">
            <div className="emmini"><canvas ref={mini} width={192} height={192} aria-label="Small map" onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); view.current?.look((e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N + 4); }} onPointerMove={(e) => { if (!e.buttons) return; const r = e.currentTarget.getBoundingClientRect(); view.current?.look((e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N + 4); }} /></div>
            <div className="emcard">
              <div className="emwho"><b data-emwho>{title}</b><span data-eminfo>{g ? info : ''}</span></div>
              <div className="emdo">
                {g && !over2 && p && <><button name="em-build-here" disabled={!p.set && touch} onClick={build}>Build here</button><button name="em-build-no" className="secondary" onClick={() => choose(h.sel)}>Not now</button></>}
                {g && !over2 && !p && vill.length > 0 && CAN_BUILD.map((q) => <button key={q} name={`em-plan-${q}`} className="secondary" aria-disabled={!afford(g, 0, BUILDS[q].cost)} title={`${BUILDS[q].name}: ${BUILDS[q].note}`} onClick={() => plan(q)}>{BUILDS[q].name}<small>{costText(BUILDS[q].cost)}</small></button>)}
                {g && !over2 && !p && b && b.o === 0 && b.built && (TRAINS[b.k] ?? []).map((q) => <button key={q} name={`em-train-${q}`} className="secondary" aria-disabled={!afford(g, 0, UNITS[q].cost) || pop >= cap} title={`${UNITS[q].name}: ${UNITS[q].note}`} onClick={() => make(q)}>{UNITS[q].name}<small>{costText(UNITS[q].cost)}</small></button>)}
                {g && b && b.queue.length > 0 && <span className="emqueue" data-emqueue={b.queue.length}><i style={{ width: `${Math.min(100, b.qt / UNITS[b.queue[0]].time * 100)}%` }} /></span>}
              </div>
            </div>
            <div className="emacts gameacts">
              <button name="em-idle" className="secondary" disabled={!g || over2 || !idleN} onClick={idle} title="The next villager with nothing to do">Idle{idleN ? ` ${idleN}` : ''}</button>
              <button name="em-army" className="secondary" disabled={!g || over2} onClick={army} title="All your soldiers">Army</button>
              <button name="em-home" className="secondary" disabled={!g || over2} onClick={home} title="Your Town Hall">Town</button>
              <button name="em-box" className={boxing ? '' : 'secondary'} aria-pressed={boxing} disabled={!g || over2} onClick={() => { boxMode.current = !boxing; setBoxing(!boxing); say(!boxing ? 'Pull a frame round your people.' : 'A pull moves the map again.'); }} title={touch ? 'A pull draws a frame round several people' : 'A pull draws a frame round several people (or hold Shift)'}>Frame</button>
              <button name="em-pause" className="secondary" disabled={!g || over2} onClick={() => pause()}><Lbl d={G.play}>{paused.current ? 'Go on' : 'Pause'}</Lbl></button>
              <button name="em-new" className="secondary" disabled={!g} onClick={() => { if (g?.end) return; menu.current = true; keep(); again(); }}><Lbl d={G.again}>New</Lbl></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Empires = withRules('empires', EmpiresGame);
