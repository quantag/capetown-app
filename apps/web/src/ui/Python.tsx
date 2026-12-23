// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { BERRY, COLS, ROWS, cellX, cellY, gameFrom, keptFrom, launch, loadPython, newGame, run, savePython, turn, type Dir, type Game, type Happened } from '../lib/games/python';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { I, Icon } from './icons';

/** Our own colours for what lies on the field. Mid tones, so they show on a dark and on a light field. */
const APPLE_RED = '#d9534a', LEAF = '#4f9a52', GOLD = '#e0a526';
/** How far a finger has to travel before it counts as a swipe, in screen pixels. */
const SWIPE = 14;
interface Hud { score: number; best: number; len: number; phase: Game['phase']; paused: boolean; note: string; full: boolean; berry: boolean }

/**
 * Python, the snake game for one player (rules and storage in lib/games/python.ts). The python is turned with
 * swipes or the arrow keys. Nothing leaves the device, so it also works with no connection.
 */
export function Python({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.len === g.snake.length && h.phase === g.phase && h.paused === paused.current && h.note === note.current && h.full === g.full && h.berry === g.berry >= 0
      ? h : { score: g.score, best: best.current, len: g.snake.length, phase: g.phase, paused: paused.current, note: note.current, full: g.full, berry: g.berry >= 0 }));
  };
  // As a challenge: where the apples, berries and stones appear comes from the challenge's seed. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save({ ...keptFrom(g), n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => savePython(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) keep(); show(); };
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; launch(g); show(); } };
  /** A turn from the keys or a swipe. It also starts a waiting game and ends a pause. */
  const steer = (d: Dir) => { const g = game.current; if (!g || g.phase === 'over') return; turn(g, d); go(); };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    const dev = () => { if (import.meta.env.DEV) (window as unknown as { __python?: unknown }).__python = game; };
    if (duel) {
      const sv = duel.saved as (Parameters<typeof gameFrom>[0] & { n?: unknown }) | undefined;
      const old = sv && Number(sv.n) > 0 ? gameFrom(sv) : undefined;
      rng.current = seeded(duel.seed, old ? Number(sv!.n) : 0);
      game.current = old ?? newGame(rng.current.rnd);
      dev(); show();
      return () => { keep(); };
    }
    loadPython().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); dev(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0;
    let col = { bg: '#000', card: '#222', text: '#fff', accent: '#2f9e8f', border: '#333', muted: '#888' };
    const readColours = () => { const s = getComputedStyle(cv), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d; col = { bg: v('--bg', col.bg), card: v('--card', col.card), text: v('--text', col.text), accent: v('--accent', col.accent), border: v('--border', col.border), muted: v('--muted', col.muted) }; };
    readColours();
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * ROWS / COLS); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const mid = (cell: number): [number, number] => [cellX(cell) + 0.5, cellY(cell) + 0.5];
    const draw = (g: Game, now: number) => {
      const k = cv.width / COLS;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = col.bg; c.fillRect(0, 0, COLS, ROWS);
      // A faint chequer, so that the cells can be counted.
      c.fillStyle = col.card; c.globalAlpha = 0.35;
      for (let y = 0; y < ROWS; y++) for (let x = y % 2; x < COLS; x += 2) c.fillRect(x, y, 1, 1);
      c.globalAlpha = 1;
      for (const s of g.stones) { const [x, y] = mid(s); c.beginPath(); c.roundRect(x - 0.4, y - 0.4, 0.8, 0.8, 0.22); c.fillStyle = col.muted; c.fill(); c.strokeStyle = col.text; c.globalAlpha = 0.35; c.lineWidth = 0.07; c.stroke(); c.globalAlpha = 1; }
      if (g.food >= 0) {
        const [x, y] = mid(g.food);
        c.beginPath(); c.arc(x, y + 0.05, 0.34, 0, Math.PI * 2); c.fillStyle = APPLE_RED; c.fill();
        c.beginPath(); c.ellipse(x + 0.14, y - 0.3, 0.17, 0.08, -0.6, 0, Math.PI * 2); c.fillStyle = LEAF; c.fill();
      }
      // The golden berry breathes, and blinks when it is about to go.
      if (g.berry >= 0 && (g.berryLeft > 12 || Math.floor(now / 160) % 2 === 0)) {
        const [x, y] = mid(g.berry), r = 0.44 + 0.05 * Math.sin(now / 180);
        c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
        c.fillStyle = GOLD; c.fill(); c.strokeStyle = col.bg; c.lineWidth = 0.07; c.stroke();
      }
      // The python, as one line through its cells; head and tail end are between two cells while it moves.
      const n = g.snake.length, t = Math.min(1, Math.max(0, g.part));
      const [hx1, hy1] = mid(g.snake[0]), [hx0, hy0] = mid(g.snake[1]);
      const hx = hx0 + (hx1 - hx0) * t, hy = hy0 + (hy1 - hy0) * t;
      const [tx1, ty1] = mid(g.snake[n - 1]), [tx0, ty0] = mid(g.tailFrom);
      const path = () => {
        c.beginPath(); c.moveTo(hx, hy);
        for (let i = 1; i < n; i++) { const [x, y] = mid(g.snake[i]); c.lineTo(x, y); }
        c.lineTo(tx0 + (tx1 - tx0) * t, ty0 + (ty1 - ty0) * t);
      };
      c.lineCap = 'round'; c.lineJoin = 'round';
      path(); c.strokeStyle = col.bg; c.lineWidth = 0.92; c.stroke();
      path(); c.strokeStyle = col.accent; c.lineWidth = 0.76; c.stroke();
      // Its pattern: marks along the back, which travel with the body.
      path(); c.setLineDash([0.02, 0.98]); c.lineDashOffset = -0.75; c.strokeStyle = col.bg; c.globalAlpha = 0.5; c.lineWidth = 0.3; c.stroke();
      c.setLineDash([]); c.lineDashOffset = 0; c.globalAlpha = 1;
      // The head, with eyes that look where it goes.
      const dx = [0, 0, 1, 0, -1][g.dir], dy = [0, -1, 0, 1, 0][g.dir];
      c.beginPath(); c.arc(hx, hy, 0.46, 0, Math.PI * 2); c.fillStyle = col.accent; c.fill(); c.strokeStyle = col.bg; c.lineWidth = 0.08; c.stroke();
      for (const side of [-1, 1]) {
        const ex = hx + dx * 0.16 - dy * 0.2 * side, ey = hy + dy * 0.16 + dx * 0.2 * side;
        c.beginPath(); c.arc(ex, ey, 0.13, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
        c.beginPath(); c.arc(ex + dx * 0.05, ey + dy * 0.05, 0.065, 0, Math.PI * 2); c.fillStyle = '#16181c'; c.fill();
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the python jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const had = g.berry >= 0;
        const what: Happened = run(g, dt, rnd);
        if (what.berry) note.current = `+${BERRY}`;
        else if (what.stone) note.current = 'A stone';
        else if (what.ate) note.current = '';
        if (what.ate || what.berry) keep();
        if (what.over) { if (duel) end(); else keep(); }
        if (what.ate || what.berry || what.over || had !== (g.berry >= 0)) show();
      }
      draw(g, t);
    };

    // Keys on a computer: the arrows (or W A S D) turn. Space starts and pauses.
    const name = (e: KeyboardEvent): Dir | 0 => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); if (!e.repeat) steer(d); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      const g = game.current; if (!g) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (e.key.toLowerCase() === 'p') pause(!paused.current);
    };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: a swipe turns the python, and the finger can stay down and turn on. A tap starts
    // the game or ends a pause. The play area takes the whole gesture for itself (CSS touch-action: none, and
    // the touch events are cancelled here), so it neither scrolls the page nor starts the browser's own "back"
    // gesture.
    let from: { id: number; x: number; y: number; swiped: boolean } | null = null;
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
    const move = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 4) : (dy > 0 ? 3 : 1));
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: true };
    };
    const up = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const tap = !from.swiped && e.type === 'pointerup'; from = null;
      if (tap) go();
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
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const status = !hud ? '' : over ? (hud.full ? 'The field is full.' : 'The python ran into something.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Swipe or press an arrow key to start.' : hud.berry ? `A golden berry: ${BERRY} points, but it does not lie there for long.` : 'Swipe or use the arrow keys to turn. Keep away from the wall, the stones and your own tail.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal python" onClick={(e) => e.stopPropagation()} data-python={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-len={hud?.len ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <header><b>{duel ? 'Python challenge' : 'Python'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {hud && <>
            <div className="pytop">
              <div className="pynum"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="pynum"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="pynum"><span className="small muted">Length</span><b data-len>{hud.len}</b></div>
            </div>
            <div className="pyarea" ref={area}>
              <div className="pyfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Python. Length ${hud.len}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="pynote" data-pynote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="pyhint">{hud.paused ? 'Paused. Tap to go on' : hud.score > 0 ? 'Swipe or tap to go on' : 'Swipe to start'}</div>}
                {over && (
                  <div className="pyover">
                    <b>{hud.full ? 'The whole field!' : 'Game over'}</b>
                    <span>Score {hud.score}, length {hud.len}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="py-again" onClick={fresh}>New game</button>}
                  </div>
                )}
              </div>
            </div>
            <div className="small muted" data-pystatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}>Finish now</button>
                  <button name="py-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? 'Go on' : 'Pause'}</button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="py-new-yes" className="danger" onClick={fresh}>Start over</button><button name="py-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="py-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}>New game</button>
                  <button name="py-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? 'Go on' : 'Pause'}</button>{onChallenge && <button name="py-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}>Challenge a chat</button>}</>}
            </div>
            <p className="small muted pyabout">{duel ? 'A challenge: everyone in the chat starts with the same python, and apples, berries and stones come from the same row of numbers. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}An apple is 10 points and makes the python longer and faster; a golden berry is {BERRY}. Every eighth apple brings a stone. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</p>
          </>}
        </div>
      </div>
    </div>
  );
}
