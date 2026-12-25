// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { COLS, LAND, LINE, MAX_LIVES, R, ROWS, TARGET, gameFrom, launch, loadClaim, newGame, run, saveClaim, setDir, stop, type Dir, type Game, type Happened } from '../lib/games/claim';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { alpha, ball, darker, halo, lighter } from './paint';

/** The colours of the scene: raised violet land over dark water, in the dark and in the light look alike. */
const LAND_COLOUR = '#a98aec', BALL = '#ff7a14', CRAWLER = '#ffc23d';
/** How far a finger has to travel before it counts as a swipe, in screen pixels. */
const SWIPE = 14;
interface Hud { score: number; best: number; level: number; lives: number; percent: number; phase: Game['phase']; paused: boolean; note: string }

/** The edges of the land as closed loops of corner points, with the land always on the right hand. */
function outline(cells: number[]): [number, number][][] {
  const land = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && cells[y * COLS + x] === LAND;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], W = COLS + 1;
  // For every grid point, the directions (right, down, left, up) in which an edge leaves it.
  const out = new Map<number, number[]>();
  const add = (x: number, y: number, d: number) => { const k = y * W + x, l = out.get(k); if (l) l.push(d); else out.set(k, [d]); };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (!land(x, y)) continue;
    if (!land(x, y - 1)) add(x, y, 0);
    if (!land(x + 1, y)) add(x + 1, y, 1);
    if (!land(x, y + 1)) add(x + 1, y + 1, 2);
    if (!land(x - 1, y)) add(x, y + 1, 3);
  }
  const loops: [number, number][][] = [];
  for (const [start, dirs] of out) while (dirs.length) {
    const loop: [number, number][] = [], first = dirs[0];
    let x = start % W, y = Math.floor(start / W), d = first;
    for (;;) {
      const l = out.get(y * W + x)!; l.splice(l.indexOf(d), 1);
      x += DX[d]; y += DY[d];
      // Where two pieces of land meet only at a corner, turning right stays on the same piece.
      const end = y * W + x === start, next = out.get(y * W + x) ?? [], right = (d + 1) % 4;
      const n = next.includes(right) ? right : next.length ? next[0] : -1;
      if (end && (n < 0 || n !== right)) { if (d !== first) loop.push([x, y]); break; }
      if (n !== d) loop.push([x, y]);
      d = n;
    }
    loops.push(loop);
  }
  return loops;
}
/** The loops as one path with rounded corners. */
function trace(c: CanvasRenderingContext2D, loops: [number, number][][]) {
  c.beginPath();
  for (const p of loops) {
    const n = p.length, [ax, ay] = p[n - 1], [bx, by] = p[0];
    c.moveTo((ax + bx) / 2, (ay + by) / 2);
    for (let i = 0; i < n; i++) { const [x, y] = p[i], [u, v] = p[(i + 1) % n]; c.arcTo(x, y, (x + u) / 2, (y + v) / 2, 0.42); }
    c.closePath();
  }
}
/** A soft round shadow. */
function shade(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 1.4); g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.4, 0, Math.PI * 2); c.fill();
}
/** Dark water with short ripples. */
function paintWater(c: CanvasRenderingContext2D) {
  const g = c.createLinearGradient(0, 0, 0, ROWS); g.addColorStop(0, '#142033'); g.addColorStop(1, '#0b1120');
  c.fillStyle = g; c.fillRect(0, 0, COLS, ROWS);
  c.strokeStyle = 'rgba(150,170,205,.26)'; c.lineWidth = 0.1; c.lineCap = 'round'; c.beginPath();
  for (let y = 2, row = 0; y < ROWS; y += 3, row++) for (let x = row % 2 ? 1 : 4; x < COLS; x += 6) { c.moveTo(x, y); c.quadraticCurveTo(x + 0.75, y - 0.55, x + 1.5, y); }
  c.stroke();
}
/** The land: a violet plate that stands above the water, with a shadow, a dark side and a light rim. */
function paintLand(c: CanvasRenderingContext2D, loops: [number, number][][], k: number) {
  trace(c, loops);
  c.save(); c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 1.1 * k; c.shadowOffsetX = 0.15 * k; c.shadowOffsetY = 0.7 * k; c.fillStyle = '#4b2d8c'; c.fill(); c.restore();
  // The side of the plate: the same shape, a little lower and wider.
  c.save(); c.translate(0, 0.34); trace(c, loops); c.fillStyle = '#4b2d8c'; c.fill(); c.strokeStyle = '#4b2d8c'; c.lineWidth = 0.3; c.stroke(); c.restore();
  trace(c, loops);
  const g = c.createLinearGradient(0, 0, COLS, ROWS); g.addColorStop(0, '#cdb2ff'); g.addColorStop(0.3, '#b596f3'); g.addColorStop(1, '#9873da');
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.lineWidth = 0.62; c.strokeStyle = 'rgba(105,66,176,.5)'; c.stroke();
  c.lineWidth = 0.3; c.strokeStyle = '#dccbff'; c.stroke();
  c.restore();
}

/**
 * Claim, the land capture game for one player (rules and storage in lib/games/claim.ts). The player is steered
 * with swipes or the arrow keys. Nothing leaves the device, so it also works with no connection.
 */
function ClaimGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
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
    if (!duel) fameBest('claim', '', best.current);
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
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; launch(g); sfx('start'); show(); } };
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
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * ROWS / COLS); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    // The water and the land change only when a piece is claimed, so they are painted once and kept.
    const still = document.createElement('canvas');
    let painted = '';
    const scene = (g: Game) => {
      const key = `${cv.width}|${g.cells.map((v) => (v === LAND ? 1 : 0)).join('')}`;
      if (key === painted) return;
      painted = key; still.width = cv.width; still.height = cv.height;
      const q = still.getContext('2d'); if (!q) return;
      const k = cv.width / COLS;
      q.setTransform(k, 0, 0, k, 0, 0);
      paintWater(q); paintLand(q, outline(g.cells), k);
    };

    const draw = (g: Game) => {
      const k = cv.width / COLS;
      scene(g);
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(still, 0, 0);
      c.setTransform(k, 0, 0, k, 0, 0);
      // The line the player is drawing: small lights.
      for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === LINE) {
        const x = i % COLS, y = Math.floor(i / COLS);
        c.fillStyle = alpha(LAND_COLOUR, 0.4); c.beginPath(); c.roundRect(x, y, 1, 1, 0.3); c.fill();
        c.fillStyle = '#f4efff'; c.beginPath(); c.roundRect(x + 0.2, y + 0.2, 0.6, 0.6, 0.2); c.fill();
      }
      for (const b of g.balls) { halo(c, b.x, b.y, 2, BALL, 0.45); shade(c, b.x + 0.25, b.y + 0.55, 0.75); ball(c, b.x, b.y, R + 0.3, BALL); }
      for (const m of g.crawlers) {
        const r = R + 0.35;
        shade(c, m.x + 0.1, m.y + 0.35, r);
        c.beginPath(); c.moveTo(m.x, m.y - r); c.lineTo(m.x + r, m.y); c.lineTo(m.x, m.y + r); c.lineTo(m.x - r, m.y); c.closePath();
        const cg = c.createLinearGradient(m.x, m.y - r, m.x, m.y + r); cg.addColorStop(0, lighter(CRAWLER, 0.45)); cg.addColorStop(1, darker(CRAWLER, 0.12));
        c.fillStyle = cg; c.fill(); c.strokeStyle = '#3a1c05'; c.lineWidth = 0.1; c.lineJoin = 'round'; c.stroke();
      }
      // The player, between the cell it left and the cell it is going to: a white key with a violet mark.
      const t = Math.min(1, g.part), inside = (v: number, n: number) => Math.max(0.25, Math.min(n - 1.4, v));
      const px = inside(g.fromX + (g.x - g.fromX) * t, COLS), py = inside(g.fromY + (g.y - g.fromY) * t, ROWS);
      shade(c, px + 0.6, py + 1.05, 1.05);
      c.fillStyle = '#9a93ab'; c.beginPath(); c.roundRect(px - 0.25, py - 0.1, 1.5, 1.5, 0.36); c.fill();
      const pg = c.createLinearGradient(0, py - 0.25, 0, py + 1.25); pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#dcd8e6');
      c.fillStyle = pg; c.beginPath(); c.roundRect(px - 0.25, py - 0.25, 1.5, 1.5, 0.36); c.fill();
      c.fillStyle = '#8a63d8'; c.beginPath(); c.roundRect(px + 0.23, py + 0.23, 0.54, 0.54, 0.1); c.fill();
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const what: Happened = { claimed: 0, lost: false, cleared: false, over: false };
        carry = run(g, carry + dt, rnd, what);
        if (what.over && !duel) fameDone('claim', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('hurt'); else if (what.cleared) sfx('level'); else if (what.claimed) sfx('score');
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
    const name = (e: KeyboardEvent): Dir => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[keyOf(e)] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); if (e.repeat && held.includes(d)) return; if (!held.includes(d)) held.push(d); steer(d); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      const g = game.current; if (!g) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (keyOf(e) === 'p') pause(!paused.current);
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
      cancelAnimationFrame(raf); sized.disconnect();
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
        <GameHead game="claim" duel={!!duel} title={duel ? 'Honix challenge' : 'Honix'} about={<>{duel ? 'A challenge: everyone in the chat plays from level 1 with the same balls. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Claim {TARGET}% of the water to finish a level; each level adds a ball, and later crawlers walk the land. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="clmtop gstats">
              <div className="clmnum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="clmnum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="clmnum gstat"><span className="small muted">Level</span><b data-level>{hud.level}</b></div>
              <div className="clmnum gstat"><span className="small muted">Claimed</span><b><span data-percent>{hud.percent}</span>%<span className="small muted clmof"> of {TARGET}%</span></b></div>
              <div className="clmlives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="clmarea garea" ref={area}>
              <div className="clmfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Honix, level ${hud.level}. ${hud.percent}% claimed. Score ${hud.score}.`} />
                {hud.note && !over && <div className="clmnote gnote" data-clmnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="clmhint ghint">{hud.paused ? 'Paused. Tap to go on' : `Level ${hud.level}. Swipe to start`}</div>}
                {over && (
                  <div className="clmover gover">
                    <b>Game over</b>
                    <span>Score {hud.score}, level {hud.level}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="clm-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-clmstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="clm-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="clm-new-yes" className="danger" onClick={fresh}>Start over</button><button name="clm-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="clm-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="clm-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="clm-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Claim = withRules('claim', ClaimGame);
