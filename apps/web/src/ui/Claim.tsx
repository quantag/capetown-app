// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { COLS, LAND, LINE, MAX_LIVES, R, ROWS, TARGET, gameFrom, launch, loadClaim, newGame, run, saveClaim, setDir, stop, type Dir, type Game, type Happened } from '../lib/games/claim';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { I, Icon } from './icons';

/** Our own colours for what moves on the field. Mid tones, so they show on a dark and on a light field. */
const BALL = '#dc7330', CRAWLER = '#d15a9a';
/** How far a finger has to travel before it counts as a swipe, in screen pixels. */
const SWIPE = 14;
interface Hud { score: number; best: number; level: number; lives: number; percent: number; phase: Game['phase']; paused: boolean; note: string }

/**
 * Claim, the land capture game for one player (rules and storage in lib/games/claim.ts). The player is steered
 * with swipes or the arrow keys. Nothing leaves the device, so it also works with no connection.
 */
export function Claim({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.percent === g.percent && h.phase === g.phase && h.paused === paused.current && h.note === note.current
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, percent: g.percent, phase: g.phase, paused: paused.current, note: note.current }));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  // As a challenge: a game from level 1; where the balls start and how they fly comes from the challenge's seed. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save({ level: g.level, score: g.score, lives: g.lives, cells: g.cells.map((v) => (v === LAND ? 1 : 0)).join(''), n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveClaim(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) keep(); show(); };
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; launch(g); show(); } };
  /** A direction from the keys or a swipe. It also starts a waiting level and ends a pause. */
  const steer = (d: Dir) => { const g = game.current; if (!g || g.phase === 'over') return; go(); setDir(g, d); };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown; n?: unknown } | undefined;
      rng.current = seeded(duel.seed, sv && Number(sv.n) > 0 ? Number(sv.n) : 0);
      game.current = (sv ? gameFrom(sv, rng.current.rnd) : undefined) ?? newGame((rng.current = seeded(duel.seed)).rnd);
      if (import.meta.env.DEV) (window as unknown as { __claim?: unknown }).__claim = game;
      show();
      return () => { keep(); };
    }
    loadClaim().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); if (import.meta.env.DEV) (window as unknown as { __claim?: unknown }).__claim = game; show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0;
    let col = { bg: '#000', card: '#222', text: '#fff', accent: '#2f9e8f', border: '#333', muted: '#888' };
    const readColours = () => { const s = getComputedStyle(cv), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d; col = { bg: v('--bg', col.bg), card: v('--card', col.card), text: v('--text', col.text), accent: v('--accent', col.accent), border: v('--border', col.border), muted: v('--muted', col.muted) }; };
    readColours();
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * ROWS / COLS); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const draw = (g: Game) => {
      const k = cv.width / COLS;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = col.bg; c.fillRect(0, 0, COLS, ROWS);
      // Land, as one shape (rows in runs that overlap a little), so that no seams show between cells.
      c.fillStyle = col.accent; c.globalAlpha = 0.92; c.beginPath();
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (g.cells[y * COLS + x] !== LAND) continue;
        let e = x; while (e + 1 < COLS && g.cells[y * COLS + e + 1] === LAND) e++;
        c.rect(x, y, e - x + 1, 1.03); x = e;
      }
      c.fill();
      c.globalAlpha = 1;
      // The line the player is drawing.
      c.fillStyle = col.text;
      for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === LINE) { c.beginPath(); c.roundRect((i % COLS) + 0.2, Math.floor(i / COLS) + 0.2, 0.6, 0.6, 0.15); c.fill(); }
      for (const b of g.balls) { c.beginPath(); c.arc(b.x, b.y, R + 0.18, 0, Math.PI * 2); c.fillStyle = BALL; c.fill(); c.strokeStyle = col.bg; c.lineWidth = 0.08; c.stroke(); }
      for (const m of g.crawlers) {
        c.beginPath(); c.moveTo(m.x, m.y - R - 0.25); c.lineTo(m.x + R + 0.25, m.y); c.lineTo(m.x, m.y + R + 0.25); c.lineTo(m.x - R - 0.25, m.y); c.closePath();
        c.fillStyle = CRAWLER; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.1; c.stroke();
      }
      // The player, between the cell it left and the cell it is going to.
      const t = Math.min(1, g.part), px = g.fromX + (g.x - g.fromX) * t, py = g.fromY + (g.y - g.fromY) * t;
      c.beginPath(); c.roundRect(px - 0.1, py - 0.1, 1.2, 1.2, 0.35); c.fillStyle = col.text; c.fill(); c.strokeStyle = col.bg; c.lineWidth = 0.14; c.stroke();
      c.beginPath(); c.roundRect(px + 0.28, py + 0.28, 0.44, 0.44, 0.12); c.fillStyle = col.accent; c.fill();
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const what: Happened = { claimed: 0, lost: false, cleared: false, over: false };
        carry = run(g, carry + dt, rnd, what);
        if (what.claimed) note.current = `+${what.claimed}`;
        if (what.lost) { note.current = ''; held.length = 0; }
        if (what.cleared) { note.current = `Level ${g.level - 1} done`; held.length = 0; }
        if (what.claimed || what.lost || what.cleared) keep();
        if (what.over) end();
        if (what.claimed || what.lost || what.cleared || what.over) show();
      } else carry = 0;
      draw(g);
    };

    // Keys on a computer: the arrows (or W A S D) walk while they are held. Space starts and pauses.
    const held: Dir[] = [];
    const name = (e: KeyboardEvent): Dir => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); if (e.repeat && held.includes(d)) return; if (!held.includes(d)) held.push(d); steer(d); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      const g = game.current; if (!g) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (e.key.toLowerCase() === 'p') pause(!paused.current);
    };
    const onUp = (e: KeyboardEvent) => {
      const d = name(e), i = held.indexOf(d); if (!d || i < 0) return;
      held.splice(i, 1);
      const g = game.current; if (!g) return;
      if (held.length) setDir(g, held[held.length - 1]); else stop(g);
    };
    const away = () => { held.length = 0; const g = game.current; if (g) stop(g); pause(true); };
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: a swipe sets the direction, and the player keeps walking that way; the finger can
    // stay down and steer on. A tap starts the level, ends a pause, or asks the player to stand still. The play
    // area takes the whole gesture for itself (CSS touch-action: none, and the touch events are cancelled
    // here), so it neither scrolls the page nor starts the browser's own "back" gesture.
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
      const g = game.current; if (!tap || !g) return;
      if (g.phase === 'play' && !paused.current) stop(g); else go();
    };
    const block = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', block, { passive: false }); el.addEventListener('touchmove', block, { passive: false });
    raf = requestAnimationFrame(frame);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const status = !hud ? '' : over ? 'No life left.' : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Swipe or press an arrow key to start.' : 'Swipe or use the arrow keys. Leave the land to draw a line, and get back before a ball touches it.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal claim" onClick={(e) => e.stopPropagation()} data-claim={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <header><b>{duel ? 'Claim challenge' : 'Claim'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {hud && <>
            <div className="clmtop">
              <div className="clmnum"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="clmnum"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="clmnum"><span className="small muted">Level</span><b data-level>{hud.level}</b></div>
              <div className="clmnum"><span className="small muted">Claimed</span><b><span data-percent>{hud.percent}</span>%<span className="small muted clmof"> of {TARGET}%</span></b></div>
              <div className="clmlives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="clmarea" ref={area}>
              <div className="clmfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Claim, level ${hud.level}. ${hud.percent}% claimed. Score ${hud.score}.`} />
                {hud.note && !over && <div className="clmnote" data-clmnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="clmhint">{hud.paused ? 'Paused. Tap to go on' : `Level ${hud.level}. Swipe to start`}</div>}
                {over && (
                  <div className="clmover">
                    <b>Game over</b>
                    <span>Score {hud.score}, level {hud.level}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="clm-again" onClick={fresh}>New game</button>}
                  </div>
                )}
              </div>
            </div>
            <div className="small muted" data-clmstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}>Finish now</button>
                  <button name="clm-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? 'Go on' : 'Pause'}</button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="clm-new-yes" className="danger" onClick={fresh}>Start over</button><button name="clm-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="clm-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}>New game</button>
                  <button name="clm-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}>{hud.paused ? 'Go on' : 'Pause'}</button>{onChallenge && <button name="clm-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}>Challenge a chat</button>}</>}
            </div>
            <p className="small muted clmabout">{duel ? 'A challenge: everyone in the chat plays from level 1 with the same balls. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Claim {TARGET}% of the water to finish a level; each level adds a ball, and later crawlers walk the land. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</p>
          </>}
        </div>
      </div>
    </div>
  );
}
