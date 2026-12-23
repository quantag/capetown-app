// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { COLS, ROWS, boxSize, cellsOf, down, drop, gameFrom, levelOf, loadBlocks, move, newGame, nothing, pieceColour, pieceName, resting, saveBlocks, shape, tick, turn, type Game, type Happened } from '../lib/games/blocks';
import { I, Icon } from './icons';

/** Our own colours for the pieces. They are mid tones, so they show on a dark and on a light field. */
export const BLOCK_COLOURS = ['#2fa89a', '#3d8fd9', '#7d6be0', '#d15a9a', '#dc7330', '#bd8e16', '#5c9f3c'];
/** One cell of the field, in drawing units. */
const U = 20;
const W = COLS * U, H = ROWS * U;
interface Hud { score: number; best: number; rows: number; next: string; phase: Game['phase']; paused: boolean; fresh: boolean; note: string }

/** A piece shown small, for the "Next" box. */
function Mini({ k, size }: { k: number; size: number }) {
  const cells = shape(k), xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
  return (
    <span className="blkmini" data-piece={pieceName(k)} style={{ width: w * size, height: h * size }}>
      {cells.map(([x, y], i) => <i key={i} style={{ left: (x - x0) * size, top: (y - y0) * size, width: size - 2, height: size - 2, background: BLOCK_COLOURS[pieceColour(k) - 1] }} />)}
    </span>
  );
}

/**
 * Blocks, the game for one player (rules and storage in lib/games/blocks.ts). Keys on a computer, a finger on the
 * field or the buttons under it on a phone. Nothing leaves the device, so it also works with no connection.
 */
export function Blocks({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(true);
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const holding = useRef<{ wait?: number; every?: number }>({});

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    const next = g.next.join(), fresh = g.score === 0;
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.rows === g.rows && h.next === next && h.phase === g.phase && h.paused === paused.current && h.fresh === fresh && h.note === note.current
      ? h : { score: g.score, best: best.current, rows: g.rows, next, phase: g.phase, paused: paused.current, fresh, note: note.current }));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  // As a challenge: the row of pieces comes from the challenge's seed, so everyone gets the same pieces in the same order. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase === 'play' && g.cur) duel.save({ cells: [...g.cells], cur: { ...g.cur }, next: [...g.next], score: g.score, rows: g.rows, n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveBlocks(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || g.phase !== 'play') return; paused.current = on; if (on) keep(); else note.current = ''; show(); };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };
  /** A move of the player. Nothing moves while the game is paused or over. */
  const act = (f: (g: Game, what: Happened) => void) => {
    const g = game.current; if (!g || paused.current || g.phase !== 'play') return;
    const what = nothing(); f(g, what); after(what);
  };
  const after = (what: Happened) => {
    if (what.rows) { note.current = what.rows === 1 ? '1 row' : `${what.rows} rows`; noteAt.current = performance.now(); }
    if (what.rows || what.over || (duel && what.landed)) keep();
    if (what.over) end();
    if (what.landed || what.over) show();
  };
  const left = () => act((g) => { move(g, -1); });
  const right = () => act((g) => { move(g, 1); });
  const round = () => act((g) => { turn(g); });
  const lower = () => act((g, what) => { down(g, rnd, what); });
  const fall = () => act((g, what) => drop(g, rnd, what));

  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as (Parameters<typeof gameFrom>[0] & { n?: unknown }) | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.n) : 0);
      game.current = old ?? newGame(rng.current.rnd);
      if (import.meta.env.DEV) (window as unknown as { __blocks?: unknown }).__blocks = game;
      show();
      return () => { keep(); };
    }
    loadBlocks().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); if (import.meta.env.DEV) (window as unknown as { __blocks?: unknown }).__blocks = game; show(); });
    return () => { live = false; release(); keep(); };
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
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * H / W); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const block = (x: number, y: number, colour: string) => {
      c.beginPath(); c.roundRect(x * U + 1.25, y * U + 1.25, U - 2.5, U - 2.5, 5); c.fillStyle = colour; c.fill();
      c.beginPath(); c.roundRect(x * U + 5.5, y * U + 5.5, U - 11, U - 11, 2.5); c.fillStyle = 'rgba(255,255,255,.3)'; c.fill();
    };
    const draw = (g: Game) => {
      const k = cv.width / W;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = col.bg; c.fillRect(0, 0, W, H);
      // A small mark where four cells meet, so that columns are easy to follow.
      c.fillStyle = col.border;
      for (let y = 1; y < ROWS; y++) for (let x = 1; x < COLS; x++) c.fillRect(x * U - 0.75, y * U - 0.75, 1.5, 1.5);
      for (let i = 0; i < g.cells.length; i++) { const v = g.cells[i]; if (v) block(i % COLS, Math.floor(i / COLS), BLOCK_COLOURS[v - 1]); }
      if (!g.cur) return;
      const rest = resting(g);
      if (rest && rest.y !== g.cur.y) {
        c.strokeStyle = col.muted; c.lineWidth = 1.25; c.setLineDash([3, 3]);
        for (const [x, y] of cellsOf(rest)) if (y >= 0) { c.beginPath(); c.roundRect(x * U + 2.5, y * U + 2.5, U - 5, U - 5, 4); c.stroke(); }
        c.setLineDash([]);
      }
      for (const [x, y] of cellsOf(g.cur)) if (y >= 0) block(x, y, BLOCK_COLOURS[pieceColour(g.cur.k) - 1]);
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the piece jump.
      const dt = Math.min(0.1, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') { const what = nothing(); tick(g, dt, rnd, what); after(what); }
      // The word about the rows just cleared stays for a moment only.
      if (note.current && t - noteAt.current > 1600) { note.current = ''; show(); }
      draw(g);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or W A S D) move and turn the piece, Space lets it fall, P pauses.
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const g = game.current; if (!g) return;
      if (key === 'ArrowLeft' || key === 'a') { e.preventDefault(); left(); }
      else if (key === 'ArrowRight' || key === 'd') { e.preventDefault(); right(); }
      else if (key === 'ArrowDown' || key === 's') { e.preventDefault(); lower(); }
      else if (key === 'ArrowUp' || key === 'w') { e.preventDefault(); if (!e.repeat) round(); }
      else if (t?.tagName === 'BUTTON' || e.repeat) return;
      else if (key === ' ' || key === 'Enter') { e.preventDefault(); if (paused.current) pause(false); else if (key === ' ') fall(); }
      else if (key === 'p') pause(!paused.current);
    };
    const away = () => { release(); pause(true); };
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse on the field: a tap turns the piece, a drag to the side moves it column by column,
    // a swipe down lets it fall. The field takes the whole gesture for itself (CSS touch-action: none, and the
    // touch events are cancelled here), so it neither scrolls the page nor starts the browser's "back" gesture.
    let held: { id: number; x0: number; y0: number; x: number; moved: boolean; fell: boolean } | null = null;
    const start = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      held = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, moved: false, fell: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    };
    const drag = (e: PointerEvent) => {
      const h = held; if (!h || h.id !== e.pointerId || h.fell || paused.current) return;
      const cell = cv.getBoundingClientRect().width / COLS; if (!cell) return;
      while (e.clientX - h.x >= cell) { right(); h.x += cell; h.moved = true; }
      while (h.x - e.clientX >= cell) { left(); h.x -= cell; h.moved = true; }
      const dy = e.clientY - h.y0;
      if (!h.moved && dy > cell * 2.2 && dy > Math.abs(e.clientX - h.x0) * 1.5) { h.fell = true; fall(); }
    };
    const end = (e: PointerEvent) => {
      const h = held; if (!h || h.id !== e.pointerId) return;
      held = null;
      if (e.type !== 'pointerup' || h.moved || h.fell || Math.hypot(e.clientX - h.x0, e.clientY - h.y0) > 10) return;
      if (paused.current) pause(false); else round();
    };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', start); el.addEventListener('pointermove', drag);
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', start); el.removeEventListener('pointermove', drag);
      el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  // The buttons under the field: one press is one step; a held button repeats it.
  const release = () => { window.clearTimeout(holding.current.wait); window.clearInterval(holding.current.every); holding.current = {}; };
  const press = (f: () => void, again: boolean) => ({
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; release(); f(); if (again) holding.current.wait = window.setTimeout(() => { holding.current.every = window.setInterval(f, 70); }, 240); },
    onPointerUp: release, onPointerLeave: release, onPointerCancel: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Enter or Space on a button that has the focus.
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) f(); },
  });

  const over = hud?.phase === 'over';
  const level = hud ? levelOf(hud.rows) : 1;
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No room for the next piece.' : hud.paused ? (hud.fresh ? 'Tap the field or press Space to start.' : 'Paused.') : 'Fill a row from side to side and it vanishes.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal blocks" onClick={(e) => e.stopPropagation()} data-blocks={hud ? (over ? 'over' : hud.paused ? 'paused' : 'play') : ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <header><b>{duel ? 'Blocks challenge' : 'Blocks'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {hud && <>
            <div className="blkrow">
              <div className="blkarea" ref={area}>
                <div className="blkfield">
                  <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Blocks, level ${level}. Score ${hud.score}.`} />
                  {hud.note && !over && !hud.paused && <div className="blknote" data-blknote>{hud.note}</div>}
                  {!over && hud.paused && <div className="blkhint">{hud.fresh ? 'Tap to start' : 'Paused. Tap to go on'}</div>}
                  {over && (
                    <div className="blkover">
                      <b>Game over</b>
                      <span>Score {hud.score}, {hud.rows === 1 ? '1 row' : `${hud.rows} rows`}</span>
                      {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="blk-again" onClick={fresh}>New game</button>}
                    </div>
                  )}
                </div>
              </div>
              <div className="blkside">
                <div className="blknum blknext" data-next={hud.next}><span className="small muted">Next</span>{hud.next.split(',').map((k, i) => <span key={i} className="blkslot"><Mini k={Number(k)} size={i ? 9 : 13} /></span>)}</div>
                <div className="blknum"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
                {!duel && <div className="blknum"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
                <div className="blknum"><span className="small muted">Level</span><b data-level>{level}</b></div>
                <div className="blknum"><span className="small muted">Rows</span><b data-rows>{hud.rows}</b></div>
              </div>
            </div>
            <div className="blkpad">
              <button name="blk-left" className="secondary" aria-label="Left" disabled={over || hud.paused} {...press(left, true)}><Icon d={I.blkLeft} /></button>
              <button name="blk-turn" className="secondary" aria-label="Turn" disabled={over || hud.paused} {...press(round, false)}><Icon d={I.blkTurn} /></button>
              <button name="blk-right" className="secondary" aria-label="Right" disabled={over || hud.paused} {...press(right, true)}><Icon d={I.blkRight} /></button>
              <button name="blk-down" className="secondary" aria-label="Down" disabled={over || hud.paused} {...press(lower, true)}><Icon d={I.blkDown} /></button>
              <button name="blk-drop" className="secondary" aria-label="Drop" disabled={over || hud.paused} {...press(fall, false)}><Icon d={I.blkDrop} /></button>
            </div>
            <div className="small muted" data-blkstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}>Finish now</button>
                  <button name="blk-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="blk-new-yes" className="danger" onClick={fresh}>Start over</button><button name="blk-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="blk-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}>New game</button>
                  <button name="blk-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</button>{onChallenge && <button name="blk-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}>Challenge a chat</button>}</>}
            </div>
            <p className="small muted blkabout">{duel ? 'A challenge: everyone in the chat gets the same pieces in the same order. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Arrow keys move and turn the piece, Space lets it fall; on a phone tap to turn, drag to move, swipe down to let it fall. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</p>
          </>}
        </div>
      </div>
    </div>
  );
}
