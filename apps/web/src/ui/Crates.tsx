// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameBest } from '../lib/fame';
import { BANDS, LEVELS, MAX_SECS, cornered, crateAt, doneCount, duelLevel, gameFrom, home, keptFrom, loadCrates, newGame, nextTo, reachable, room, saveCrates, solved, step, undo, wayTo, type CratesState, type Dir, type Game } from '../lib/games/crates';
import { seeded, type DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { Icon } from './icons';
import { alpha, ball, darker, ground, halo, lighter, mix, readPal, slab, type Pal } from './paint';

/** Our own colours for what stands in the room. Mid tones, so they show on a dark and on a light floor. */
const WOOD = '#c98f4b', HOME = '#4a9d62', STUCK = '#c9554b', WORKER = '#3f7fd6';
/** One step takes this long (ms); a row of steps (a tap far away, a held key) runs at this pace. */
const PACE = 85;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0];
interface Hud { level: number; steps: number; pushes: number; home: number; count: number; best: number; top: number; solved: boolean; record: boolean; stuck: boolean; secs: number; allDone: boolean }
interface Ask { text: string; yes: string; go: () => void }

/**
 * Crates, the crate-pushing puzzle for one player (rules, levels and storage in lib/games/crates.ts). The worker
 * walks with swipes or the arrow keys and pushes the crate in front of him; a tap sends him to a place. Nothing
 * leaves the device.
 *
 * As a challenge (`duel`): the challenge's seed picks the level, the same for everyone. The result is the time
 * when every crate stands on a spot, else the number of crates that do.
 */
export function Crates({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const st = useRef<CratesState | null>(null);
  const game = useRef<Game | null>(null);
  const todo = useRef<Dir[]>([]);
  const record = useRef(false);
  const secs = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());
  const sent = useRef(false);
  const [done, setDone] = useState(false);

  const show = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (!duel) fameBest('crates', '', doneCount(s));
    setHud({ level: g.lv, steps: g.steps.length, pushes: g.pushes, home: home(g), count: g.crates.length, best: s.best[g.lv], top: reachable(s), solved: solved(g), record: record.current, stuck: cornered(g) >= 0, secs: secs.current, allDone: s.best.every((b) => b > 0) });
  };
  const end = () => {
    const g = game.current; if (!duel || !g || sent.current) return;
    sent.current = true; todo.current = []; setDone(true); setAsk(null);
    duel.finish(solved(g) ? { v: Math.max(1, secs.current), done: true } : { v: home(g) });
    show();
  };
  const keep = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (duel) { if (!sent.current) { duel.save({ ...keptFrom(g), secs: secs.current }); duel.live?.(home(g)); } return; }
    s.level = g.lv; s.game = g;
    saving.current = saving.current.then(() => saveCrates(s)).catch(() => {});
  };
  /** After a step or a step back: the numbers, the end of the level, the store. */
  const after = (pushed: boolean) => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (solved(g)) {
      todo.current = [];
      if (duel) { end(); return; }
      record.current = !s.best[g.lv] || g.steps.length < s.best[g.lv];
      if (record.current) s.best[g.lv] = g.steps.length;
      keep();
    } else if (pushed) keep();
    show();
  };
  const open = (lv: number) => { sfx('start'); todo.current = []; record.current = false; game.current = newGame(lv); setAsk(null); keep(); show(); canvas.current?.focus(); };
  /** Asks first when steps would be lost. */
  const leave = (text: string, yes: string, go: () => void) => { const g = game.current; if (g && g.pushes > 0 && !solved(g)) { todo.current = []; setAsk({ text, yes, go }); } else go(); };
  const back = () => { const g = game.current; if (!g || sent.current || (solved(g) && !!duel)) return; todo.current = []; if (undo(g)) { sfx('undo'); record.current = false; after(true); } };
  const restart = () => { const g = game.current; if (g && !sent.current) leave('Start this level again? Your steps here are dropped.', 'Start again', () => open(g.lv)); };
  const pick = (lv: number) => { const s = st.current, g = game.current; if (!s || !g || duel || lv < 0 || lv > reachable(s) || lv === g.lv) return; leave(`Go to level ${lv + 1}? Your steps here are dropped.`, 'Go', () => open(lv)); };
  /** The next level that is not done yet (after this one, else from the start); -1 when all are done. */
  const nextOpen = () => { const s = st.current, g = game.current; if (!s || !g) return -1; const n = LEVELS.length; for (let i = 1; i <= n; i++) { const lv = (g.lv + i) % n; if (!s.best[lv]) return lv; } return -1; };

  useEffect(() => {
    let live = true;
    const dev = () => { if (import.meta.env.DEV) (window as unknown as { __crates?: unknown }).__crates = { game, todo }; };
    if (duel) {
      const sv = duel.saved as { lv?: unknown; steps?: unknown; secs?: unknown } | undefined;
      const lv = duelLevel(duel.opt, seeded(duel.seed).rnd), old = gameFrom(sv);
      st.current = { level: lv, best: LEVELS.map(() => 0) };
      game.current = old && old.lv === lv ? old : newGame(lv);
      secs.current = old && old.lv === lv && typeof sv?.secs === 'number' && Number.isSafeInteger(sv.secs) && sv.secs >= 0 ? Math.min(sv.secs, MAX_SECS) : 0;
      dev();
      if (solved(game.current)) end(); else show();
      return () => { keep(); };
    }
    loadCrates().then((s) => { if (!live) return; st.current = s; game.current = s.game ?? newGame(s.level); dev(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The clock of a challenge: runs from the first step to the end, only while the app is on screen.
  useEffect(() => {
    if (!duel) return;
    const t = window.setInterval(() => {
      const g = game.current;
      if (!g || sent.current || (!g.steps && !secs.current) || secs.current >= MAX_SECS || document.visibilityState !== 'visible') return;
      secs.current++;
      if (secs.current % 10 === 0) keep();
      show();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // The room is drawn with the screen; the steps that wait are taken one by one at an even pace.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, lastStep = 0, lastT = 0;
    let col: Pal = readPal(cv);
    const themed = new MutationObserver(() => { col = readPal(cv); });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => {
      const g = game.current; if (!g) return;
      const r = room(g.lv), dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * r.h / r.w);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    };
    const sized = new ResizeObserver(fit); sized.observe(cv);

    // Where things are drawn: they glide to where they stand.
    let shownLv = -1, mx = 0, my = 0;
    let cx: number[] = [], cy: number[] = [];
    const glide = (from: number, to: number, by: number) => (Math.abs(to - from) <= by ? to : from + Math.sign(to - from) * by);
    const draw = (g: Game, dt: number, now: number) => {
      const r = room(g.lv), X = (cell: number) => cell % r.w, Y = (cell: number) => Math.floor(cell / r.w);
      if (shownLv !== g.lv || cx.length !== g.crates.length) { shownLv = g.lv; mx = X(g.me); my = Y(g.me); cx = g.crates.map(X); cy = g.crates.map(Y); fit(); }
      // Fast enough to arrive within one step; a jump of more than two cells (a new level, many steps back) is not drawn as a flight.
      const by = dt * 1000 / PACE * 1.15;
      const to = (from: number, at: number) => (Math.abs(at - from) > 2.5 ? at : glide(from, at, by));
      mx = to(mx, X(g.me)); my = to(my, Y(g.me));
      g.crates.forEach((cell, i) => { cx[i] = to(cx[i], X(cell)); cy[i] = to(cy[i], Y(cell)); });
      const k = cv.width / r.w;
      c.setTransform(k, 0, 0, k, 0, 0);
      ground(c, r.w, r.h, col);
      const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < r.w && y < r.h && !r.wall[y * r.w + x];
      // The floor: tiles a shade off the ground.
      const tile = mix(col.bg, col.text, col.dark ? 0.1 : 0.06);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (isFloor(x, y)) { c.fillStyle = tile; c.beginPath(); c.roundRect(x + 0.03, y + 0.03, 0.94, 0.94, 0.12); c.fill(); }
      // The walls: only those that touch the floor, as blocks.
      const brick = mix(mix(col.bg, col.muted, col.dark ? 0.42 : 0.5), col.game, 0.16);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        if (isFloor(x, y)) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (isFloor(x + dx, y + dy)) { near = true; break; }
        if (near) slab(c, x + 0.02, y + 0.02, 0.96, 0.96, 0.1, brick);
      }
      // The spots: a ring in the game's colour that breathes a little.
      const ring = col.dark ? lighter(col.game, 0.25) : darker(col.game, 0.1);
      for (let cell = 0; cell < r.spot.length; cell++) if (r.spot[cell]) {
        const x = X(cell) + 0.5, y = Y(cell) + 0.5, s = 0.2 + 0.015 * Math.sin(now / 420);
        halo(c, x, y, 0.5, ring, col.dark ? 0.3 : 0.2);
        c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath();
        c.fillStyle = alpha(ring, 0.35); c.fill(); c.strokeStyle = ring; c.lineWidth = 0.06; c.lineJoin = 'round'; c.stroke();
      }
      // The crates: wooden ones; one that stands on a spot turns green and gets a tick, one stuck in a corner turns red.
      const stuck = cornered(g);
      g.crates.forEach((cell, i) => {
        const x = cx[i], y = cy[i], on = r.spot[cell] && Math.abs(x - X(cell)) + Math.abs(y - Y(cell)) < 0.3;
        const wood = on ? HOME : i === stuck ? STUCK : WOOD, dark = darker(wood, 0.42);
        c.beginPath(); c.ellipse(x + 0.5, y + 0.93, 0.4, 0.07, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.28)'; c.fill();
        slab(c, x + 0.09, y + 0.07, 0.82, 0.82, 0.12, wood);
        c.strokeStyle = dark; c.lineWidth = 0.055; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.roundRect(x + 0.09, y + 0.07, 0.82, 0.82, 0.12); c.stroke();
        c.beginPath(); c.roundRect(x + 0.22, y + 0.2, 0.56, 0.56, 0.05); c.stroke();
        if (on) { c.beginPath(); c.moveTo(x + 0.35, y + 0.49); c.lineTo(x + 0.46, y + 0.6); c.lineTo(x + 0.66, y + 0.37); c.strokeStyle = '#fff'; c.lineWidth = 0.09; c.stroke(); }
        else { c.beginPath(); c.moveTo(x + 0.22, y + 0.2); c.lineTo(x + 0.78, y + 0.76); c.moveTo(x + 0.78, y + 0.2); c.lineTo(x + 0.22, y + 0.76); c.stroke(); }
      });
      // The worker: a round fellow with a cap, who looks where he goes.
      const wx = mx + 0.5, wy = my + 0.5, dx = DX[g.dir], dy = DY[g.dir];
      c.beginPath(); c.ellipse(wx, wy + 0.4, 0.3, 0.08, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
      ball(c, wx, wy + 0.02, 0.36, WORKER);
      c.save(); c.beginPath(); c.arc(wx, wy + 0.02, 0.36, 0, Math.PI * 2); c.clip();
      c.fillStyle = darker(WORKER, 0.45); c.fillRect(wx - 0.4, wy - 0.4, 0.8, 0.24 - dy * 0.05);
      c.restore();
      if (dy >= 0) for (const side of [-1, 1]) {
        const ex = wx + dx * 0.15 + (dx ? 0 : 0.14 * side), ey = wy + 0.03 + dy * 0.07;
        if (dx && side < 0) continue;
        c.beginPath(); c.arc(ex, ey, 0.085, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
        c.beginPath(); c.arc(ex + dx * 0.03, ey + dy * 0.03, 0.045, 0, Math.PI * 2); c.fillStyle = '#16181c'; c.fill();
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { lastT = t; return; }
      const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0); lastT = t;
      if (todo.current.length && t - lastStep >= PACE && !sent.current) {
        lastStep = t;
        const was = home(g);
        const how = step(g, todo.current.shift()!);
        if (!how) todo.current = [];
        // A crate that comes to rest on a spot rings; the last one ends the level.
        if (solved(g)) sfx('win'); else if (how === 2) sfx(home(g) > was ? 'score' : 'slide'); else if (how === 1) sfx('tap'); else sfx('nope');
        after(how === 2);
      }
      draw(g, dt, t);
    };

    /** A step from a key or a swipe: at most one more waits behind the one that is being taken. */
    const walk = (d: Dir) => { const g = game.current; if (!g || sent.current || solved(g)) return; if (todo.current.length < 2) todo.current.push(d); else todo.current = [todo.current[0], d]; };
    const name = (e: KeyboardEvent): Dir | 0 => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); walk(d); return; }
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'u' || e.key === 'Backspace') { e.preventDefault(); back(); }
      else if (key === 'r' && !e.repeat) { e.preventDefault(); restart(); }
    };
    window.addEventListener('keydown', onDown);

    // A finger or the mouse. A swipe is a step, and the finger can stay down and go on: every further stretch is
    // one more step. A tap on a free place sends the worker there the shortest way; a tap on the crate next to
    // him pushes it. The play area takes the whole gesture for itself (CSS touch-action: none, and the touch
    // events are cancelled here), so it neither scrolls the page nor starts the browser's own "back" gesture.
    let from: { id: number; x: number; y: number; swiped: boolean } | null = null;
    const stretch = () => { const g = game.current; return g ? Math.max(18, Math.min(44, cv.clientWidth / room(g.lv).w * 0.6)) : 24; };
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
    const move = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < stretch()) return;
      walk(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 4) : (dy > 0 ? 3 : 1));
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: true };
    };
    const up = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const tap = !from.swiped && e.type === 'pointerup'; from = null;
      const g = game.current;
      if (!tap || !g || sent.current || solved(g)) return;
      const r = room(g.lv), box = cv.getBoundingClientRect();
      const x = Math.floor((e.clientX - box.left) / box.width * r.w), y = Math.floor((e.clientY - box.top) / box.height * r.h);
      if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
      const cell = y * r.w + x;
      if (crateAt(g, cell) >= 0) { const d = nextTo(g, cell); if (d) todo.current = [d]; return; }
      const way = wayTo(g, cell);
      if (way) todo.current = way;
    };
    const block = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', block, { passive: false }); el.addEventListener('touchmove', block, { passive: false });
    raf = requestAnimationFrame(frame);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
    };
  }, [!hud]);

  const r = hud ? room(hud.level) : null;
  const next = hud?.solved && !duel ? nextOpen() : -1;
  const status = !hud ? '' : done ? (hud.solved ? `Every crate is home, in ${mmss(hud.secs)}. Your result is in the chat.` : 'You stopped here. Your result is in the chat.')
    : hud.solved ? `Level ${hud.level + 1} done in ${hud.steps} steps.${hud.record ? ' Your best!' : ''}`
    : hud.stuck ? 'A crate is stuck in a corner. Take steps back, or start the level again.'
    : hud.steps ? `${hud.home} of ${hud.count} crates on their spots.` : 'Swipe or use the arrow keys to walk and push. Tap a place to walk there.';
  const focus = () => canvas.current?.focus();
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal crates" onClick={(e) => e.stopPropagation()} data-crates={hud ? (hud.solved ? 'solved' : 'play') : ''} data-level={hud ? hud.level + 1 : ''} data-steps={hud?.steps ?? ''} data-home={hud?.home ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="crates" duel={!!duel} title={duel ? 'Crates challenge' : 'Crates'} about={<>{duel ? 'A challenge: everyone in the chat gets the same level, and the clock runs from your first step. You have one try; your time goes into the chat, end-to-end encrypted. ' : ''}Push every crate onto a marked spot. A crate can only be pushed, never pulled, and only one at a time, so mind the corners. Every step can be taken back. {duel ? '' : `There are ${LEVELS.length} levels, each a little harder; you may open up to three levels past the first one you have not done. The levels and your best results stay on this device; nothing is sent, so it works with no connection too.`}</>} onClose={onClose} />
        <div className="body">
          {hud && r && <>
            <div className="crtop gstats">
              {duel
                ? <div className="gstat"><span className="small muted">Time</span><b data-time>{mmss(hud.secs)}</b></div>
                : <div className="gstat crlevel"><span className="small muted">Level</span><span className="crpick">
                  <button type="button" name="cr-prev" aria-label="The level before" disabled={hud.level <= 0} onClick={() => pick(hud.level - 1)}><Icon d={<path d="M14.500 6 8.500 12l6 6" />} size={18} stroke={2.4} /></button>
                  <b data-level>{hud.level + 1}<i>/{LEVELS.length}</i></b>
                  <button type="button" name="cr-next-level" aria-label="The level after" disabled={hud.level >= hud.top} onClick={() => pick(hud.level + 1)}><Icon d={<path d="M9.500 6l6 6-6 6" />} size={18} stroke={2.4} /></button>
                </span></div>}
              <div className="gstat"><span className="small muted">Steps</span><b data-steps>{hud.steps}</b></div>
              <div className="gstat"><span className="small muted">Crates</span><b data-home>{hud.home}<i>/{hud.count}</i></b></div>
              {!duel && <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best || '–'}</b></div>}
            </div>
            <div className="crarea garea" ref={area} style={{ '--ratio': `${r.w} / ${r.h}` } as React.CSSProperties}>
              <div className="crfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Crates, level ${hud.level + 1}. ${hud.home} of ${hud.count} crates on their spots.`} />
                {hud.solved && (
                  <div className="crover gover">
                    <b>{duel ? 'Every crate is home!' : hud.allDone && next < 0 ? 'Every level is done!' : 'Level done!'}</b>
                    <span>{duel ? `${mmss(hud.secs)}, ${hud.steps} steps` : `${hud.steps} steps, ${hud.pushes} pushes${hud.record ? '. Your best!' : ''}`}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button>
                      : next >= 0 ? <button name="cr-next" onClick={() => open(next)}><Lbl d={G.play}>{next === hud.level + 1 ? 'Next level' : `Level ${next + 1}`}</Lbl></button>
                      : <button name="cr-next" onClick={() => open(0)}><Lbl d={G.again}>Back to level 1</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-crstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {ask ? <><span className="small">{ask.text}</span><button name="cr-ask-yes" className="danger" onClick={ask.go}>{ask.yes}</button><button name="cr-ask-no" className="secondary" onClick={() => { setAsk(null); focus(); }}>Keep playing</button></>
                : duel ? (done ? (hud.solved ? null : <button name="duel-close" onClick={onClose}>Back to the chat</button>) : <>
                  <button name="cr-undo" className="secondary" disabled={!hud.steps} onClick={() => { back(); focus(); }}><Lbl d={G.undo}>Step back</Lbl></button>
                  <button name="cr-restart" className="secondary" disabled={!hud.steps} onClick={restart}><Lbl d={G.again}>Start again</Lbl></button>
                  <button name="duel-finish" className="secondary" onClick={() => { todo.current = []; setAsk({ text: 'Stop here? You have one try.', yes: 'Stop', go: end }); }}><Lbl d={G.flag}>Give up</Lbl></button>
                </>) : <>
                  <button name="cr-undo" className="secondary" disabled={!hud.steps || hud.solved} onClick={() => { back(); focus(); }}><Lbl d={G.undo}>Step back</Lbl></button>
                  <button name="cr-restart" className="secondary" disabled={!hud.steps} onClick={restart}><Lbl d={G.again}>Start again</Lbl></button>
                  {onChallenge && <button name="cr-duel" className="secondary" onClick={() => { todo.current = []; onChallenge((BANDS.find((b) => hud.level <= b.to) ?? BANDS[BANDS.length - 1]).id); }}><Lbl d={G.cup}>Challenge</Lbl></button>}
                </>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
