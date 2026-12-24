// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { BERRY, COLS, ROWS, cellX, cellY, stepDir, gameFrom, keptFrom, launch, loadPython, newGame, run, savePython, turn, type Dir, type Game, type Happened } from '../lib/games/python';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { alpha, ball, darker, ground, halo, lighter, mix, readPal, slab, type Pal } from './paint';
import { INK, blink, eye, face, mouth, toonBall, toonBox } from './cast';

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
    if (!duel) fameBest('python', '', best.current);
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
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; launch(g); sfx('start'); show(); } };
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
    let col: Pal = readPal(cv);
    const readColours = () => { col = readPal(cv); };
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * ROWS / COLS); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const mid = (cell: number): [number, number] => [cellX(cell) + 0.5, cellY(cell) + 0.5];
    const draw = (g: Game, now: number) => {
      const k = cv.width / COLS;
      c.setTransform(k, 0, 0, k, 0, 0);
      ground(c, COLS, ROWS, col);
      // A faint chequer, so that the cells can be counted.
      c.fillStyle = alpha(col.text, col.dark ? 0.035 : 0.045);
      for (let y = 0; y < ROWS; y++) for (let x = y % 2; x < COLS; x += 2) c.fillRect(x, y, 1, 1);
      const ink = INK(col), clock = now / 1000, [headX, headY] = mid(g.snake[0]);
      for (const s of g.stones) {
        const [x, y] = mid(s);
        c.beginPath(); c.ellipse(x, y + 0.36, 0.4, 0.12, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
        // A stone: a grey grump, fast asleep.
        toonBox(c, x - 0.42, y - 0.42, 0.84, 0.8, 0.28, mix(col.muted, col.dark ? '#ffffff' : '#000000', 0.08), ink, 0.07);
        face(c, x, y - 0.02, 0.4, { shut: true, mood: 'flat' });
      }
      if (g.food >= 0) {
        const [x, y] = mid(g.food);
        halo(c, x, y, 1.1, APPLE_RED, col.dark ? 0.3 : 0.16);
        c.beginPath(); c.ellipse(x, y + 0.4, 0.3, 0.09, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
        toonBall(c, x, y + 0.05, 0.38, APPLE_RED, ink, 0.07);
        c.beginPath(); c.moveTo(x, y - 0.26); c.lineTo(x + 0.04, y - 0.44); c.strokeStyle = '#6b4a2b'; c.lineWidth = 0.07; c.lineCap = 'round'; c.stroke();
        c.beginPath(); c.ellipse(x + 0.17, y - 0.36, 0.17, 0.08, -0.6, 0, Math.PI * 2); c.fillStyle = LEAF; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.045; c.stroke();
        // The apple watches the python come, and is not glad when it is close.
        { const dx = headX - x, dy = headY - y, d = Math.hypot(dx, dy) || 1; face(c, x, y + 0.06, 0.34, { lx: dx / d, ly: dy / d, shut: blink(clock, 2), mood: d < 4 ? 'oh' : 'smile' }); }
      }
      // The golden berry breathes, and blinks when it is about to go.
      if (g.berry >= 0 && (g.berryLeft > 12 || Math.floor(now / 160) % 2 === 0)) {
        const [x, y] = mid(g.berry), r = 0.44 + 0.05 * Math.sin(now / 180);
        halo(c, x, y, 1.4, GOLD, 0.45);
        c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
        const gg = c.createLinearGradient(x - r, y - r, x + r, y + r); gg.addColorStop(0, lighter(GOLD, 0.5)); gg.addColorStop(0.5, GOLD); gg.addColorStop(1, darker(GOLD, 0.25));
        c.fillStyle = gg; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.07; c.lineJoin = 'round'; c.stroke();
        face(c, x, y, 0.3, { shut: blink(clock, 4), mood: 'grin' });
      }
      // The python, as one line through its cells; head and tail end are between two cells while it moves.
      const n = g.snake.length, t = Math.min(1, Math.max(0, g.part));
      // A python that went over the edge is in two places. So its line is laid out as if the field went on
      // for ever (each cell one step from the one before), and then drawn once for every copy of the field
      // it reaches: what sticks out on one side shows on the opposite side.
      const SX = [0, 0, 1, 0, -1], SY = [0, -1, 0, 1, 0];
      const pts: [number, number][] = [mid(g.snake[0])];
      for (let i = 1; i < n; i++) { const d = stepDir(g.snake[i - 1], g.snake[i]), [px, py] = pts[i - 1]; pts.push([px + SX[d], py + SY[d]]); }
      const hx = pts[1][0] + (pts[0][0] - pts[1][0]) * t, hy = pts[1][1] + (pts[0][1] - pts[1][1]) * t;
      const td = stepDir(g.snake[n - 1], g.tailFrom), [lx, ly] = pts[n - 1];
      const tx = lx + SX[td] * (1 - t), ty = ly + SY[td] * (1 - t);
      const path = () => {
        c.beginPath(); c.moveTo(hx, hy);
        for (let i = 1; i < n; i++) c.lineTo(pts[i][0], pts[i][1]);
        c.lineTo(tx, ty);
      };
      let x0 = Math.min(hx, tx), x1 = Math.max(hx, tx), y0 = Math.min(hy, ty), y1 = Math.max(hy, ty);
      for (const [px, py] of pts) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
      const copies: [number, number][] = [];
      for (let ox = -Math.floor((x1 + 1) / COLS); ox <= -Math.floor((x0 - 1) / COLS); ox++) for (let oy = -Math.floor((y1 + 1) / ROWS); oy <= -Math.floor((y0 - 1) / ROWS); oy++) copies.push([ox * COLS, oy * ROWS]);
      /** Draws on every copy of the field the python reaches. */
      const everywhere = (paint: () => void) => { for (const [ox, oy] of copies) { c.save(); c.translate(ox, oy); paint(); c.restore(); } };
      c.lineCap = 'round'; c.lineJoin = 'round';
      const skin = col.dark ? col.game : darker(col.game, 0.34), edge = darker(skin, 0.5);
      everywhere(() => { c.save(); c.translate(0.06, 0.12); path(); c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 0.86; c.stroke(); c.restore(); });
      everywhere(() => { path(); c.strokeStyle = ink; c.lineWidth = 0.9; c.stroke(); });
      everywhere(() => { path(); c.strokeStyle = skin; c.lineWidth = 0.74; c.stroke(); });
      everywhere(() => { path(); c.strokeStyle = lighter(skin, 0.3); c.lineWidth = 0.3; c.stroke(); });
      // Its pattern: marks along the back, which travel with the body.
      everywhere(() => { path(); c.setLineDash([0.02, 0.98]); c.lineDashOffset = -0.75; c.strokeStyle = edge; c.globalAlpha = 0.7; c.lineWidth = 0.3; c.stroke(); });
      c.setLineDash([]); c.lineDashOffset = 0; c.globalAlpha = 1;
      // The head, with eyes that look where it goes.
      const dx = [0, 0, 1, 0, -1][g.dir], dy = [0, -1, 0, 1, 0][g.dir];
      everywhere(() => {
        // A forked tongue, in and out.
        if (clock % 1.6 < 0.35) { const tl = 0.78; c.strokeStyle = '#e8475c'; c.lineWidth = 0.08; c.beginPath(); c.moveTo(hx + dx * 0.4, hy + dy * 0.4); c.lineTo(hx + dx * tl, hy + dy * tl); c.lineTo(hx + dx * (tl + 0.14) - dy * 0.12, hy + dy * (tl + 0.14) + dx * 0.12); c.moveTo(hx + dx * tl, hy + dy * tl); c.lineTo(hx + dx * (tl + 0.14) + dy * 0.12, hy + dy * (tl + 0.14) - dx * 0.12); c.stroke(); }
        toonBall(c, hx, hy, 0.5, skin, ink, 0.09);
        // Big round eyes on top of the head, and a smile on the side it goes to.
        const shut = blink(clock, 1);
        for (const side of [-1, 1]) eye(c, hx - dx * 0.08 - dy * 0.27 * side, hy - dy * 0.08 + dx * 0.27 * side, 0.22, dx, dy, shut);
        if (dy === 0) mouth(c, hx + dx * 0.24, hy + 0.3, 0.26, 'smile');
      });
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the python jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const had = g.berry >= 0;
        const what: Happened = run(g, dt, rnd);
        if (what.over && !duel) fameDone('python', '', g.score);
        if (what.over) sfx('over'); else if (what.berry) sfx('star'); else if (what.ate) sfx('coin'); else if (what.stone) sfx('wall');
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
    const name = (e: KeyboardEvent): Dir | 0 => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[keyOf(e)] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); if (!e.repeat) steer(d); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      const g = game.current; if (!g) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (keyOf(e) === 'p') pause(!paused.current);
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
  const status = !hud ? '' : over ? (hud.full ? 'The field is full.' : 'The python ran into something.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Swipe or press an arrow key to start.' : hud.berry ? `A golden berry: ${BERRY} points, but it does not lie there for long.` : 'Swipe or use the arrow keys to turn. Out on one side, back in on the other. Keep away from the stones and your own tail.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal python" onClick={(e) => e.stopPropagation()} data-python={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-len={hud?.len ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="python" duel={!!duel} title={duel ? 'Python challenge' : 'Python'} about={<>{duel ? 'A challenge: everyone in the chat starts with the same python, and apples, berries and stones come from the same row of numbers. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}An apple is 10 points and makes the python longer and faster; a golden berry is {BERRY}. Every eighth apple brings a stone. The field has no wall: a python that leaves it on one side comes back in on the opposite side. The game ends at a stone or at its own body. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="pytop gstats">
              <div className="pynum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="pynum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="pynum gstat"><span className="small muted">Length</span><b data-len>{hud.len}</b></div>
            </div>
            <div className="pyarea garea" ref={area}>
              <div className="pyfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Python. Length ${hud.len}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="pynote gnote" data-pynote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="pyhint ghint">{hud.paused ? 'Paused. Tap to go on' : hud.score > 0 ? 'Swipe or tap to go on' : 'Swipe to start'}</div>}
                {over && (
                  <div className="pyover gover">
                    <b>{hud.full ? 'The whole field!' : 'Game over'}</b>
                    <span>Score {hud.score}, length {hud.len}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="py-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-pystatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="py-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="py-new-yes" className="danger" onClick={fresh}>Start over</button><button name="py-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="py-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="py-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="py-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
