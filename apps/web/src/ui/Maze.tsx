// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { COLS, MAX_LIVES, ROWS, gameFrom, loadMaze, newGame, nothing, place, run, saveMaze, steer, type Dir, type Game } from '../lib/games/maze';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { GOLD, HERO, ICE, PIXEL_FONT, drawMaze, type Fx } from './mazeArt';

/** How far (in screen pixels) a finger must move to count as a swipe. */
const SWIPE = 18;
interface Hud { score: number; best: number; level: number; lives: number; phase: Game['phase']; paused: boolean; note: string; frozen: boolean }

/**
 * Maze, the game for one player (rules, mazes and storage in lib/games/maze.ts). You steer with swipes, the
 * arrow keys or W A S D. Nothing leaves the device, so it also works with no connection.
 */
function MazeGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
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
    if (!duel) fameBest('maze', '', best.current);
    const frozen = g.frozen > 0;
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.phase === g.phase && h.paused === paused.current && h.note === note.current && h.frozen === frozen
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, phase: g.phase, paused: paused.current, note: note.current, frozen }));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  // As a challenge: a game from level 1; every turn the chasers take at random comes from the challenge's seed. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save({ level: g.level, score: g.score, lives: g.lives, cells: [...g.cells], n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveMaze(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) keep(); show(); };
  const turn = (d: Dir) => { const g = game.current; if (!g || g.phase === 'over') return; if (paused.current) pause(false); if (g.phase === 'ready') note.current = ''; steer(g, d); show(); };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown; n?: unknown } | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.n) : 0);
      game.current = old ?? newGame();
      if (import.meta.env.DEV) (window as unknown as { __maze?: unknown }).__maze = game;
      show();
      return () => { keep(); };
    }
    loadMaze().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); if (import.meta.env.DEV) (window as unknown as { __maze?: unknown }).__maze = game; show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0;
    let fx: Fx[] = [];
    void document.fonts?.load(`600 20px "${PIXEL_FONT}"`).catch(() => {});
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * ROWS / COLS); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anybody jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const what = nothing(), was = place(g.me), had = g.score;
        carry = run(g, carry + dt, rnd, what);
        const here = what.lost || what.cleared ? was : place(g.me), fxAt = { x: here.x + 0.5, y: here.y + 0.5, at: t, text: '' };
        if (what.star) fx.push({ ...fxAt, kind: 'ring', for: 600, colour: ICE });
        if (what.caught) { fx.push({ ...fxAt, kind: 'bits', for: 550, colour: ICE }); fx.push({ ...fxAt, kind: 'text', for: 900, colour: GOLD, text: `+${g.score - had - (what.ate ? 10 : 0)}` }); }
        if (what.lost) fx.push({ ...fxAt, kind: 'bits', for: 700, colour: HERO });
        if (what.over && !duel) fameDone('maze', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('hurt'); else if (what.cleared) sfx('level'); else if (what.life) sfx('life'); else if (what.caught) sfx('stomp'); else if (what.star) sfx('star'); else if (what.ate) sfx('dot');
        if (what.life) note.current = 'One more life';
        if (what.lost) note.current = '';
        if (what.cleared) note.current = `Level ${g.level - 1} done`;
        if (what.lost || what.cleared) keep();
        if (what.over) end();
        show();
      } else carry = 0;
      fx = fx.filter((f) => t - f.at < f.for);
      drawMaze(c, cv.width, cv.height, g, t, g.phase === 'play' && !paused.current, fx);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or W A S D) steer, Space and P pause.
    const dirOf = (e: KeyboardEvent) => ({ ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 } as Record<string, Dir>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = dirOf(e);
      if (d !== undefined) { e.preventDefault(); turn(d); return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      if (e.key === ' ' || keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: swipe the way you want to go; one long stroke can turn several times. The play
    // area takes the whole gesture for itself (CSS touch-action: none, and the touch events are cancelled
    // here), so it neither scrolls the page nor starts the browser's own "back" gesture.
    let held: number | null = null, ox = 0, oy = 0, swiped = false;
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; held = e.pointerId; ox = e.clientX; oy = e.clientY; swiped = false; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
    const move = (e: PointerEvent) => {
      if (held !== e.pointerId) return;
      const dx = e.clientX - ox, dy = e.clientY - oy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
      ox = e.clientX; oy = e.clientY; swiped = true;
    };
    const up = (e: PointerEvent) => { if (held !== e.pointerId) return; held = null; if (e.type === 'pointerup' && !swiped && paused.current) pause(false); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No life left.' : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Swipe or press an arrow key to set off.' : hud.frozen ? 'The chasers are frozen: touch one to send it back.' : 'Pick up every dot. Keep away from the chasers.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal maze" onClick={(e) => e.stopPropagation()} data-maze={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="maze" duel={!!duel} title={duel ? 'Maze challenge' : 'Maze'} about={<>{duel ? 'A challenge: everyone in the chat plays from level 1 with the same chasers. You have one try; your score goes into the chat, end-to-end encrypted.' : 'A star freezes the chasers for a few seconds. The game and your best score stay on this device; nothing is sent, so it works with no connection too. With "Challenge" your friends play the same game and the chat ranks the scores.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="mztop gstats">
              <div className="mznum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="mznum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="mznum gstat"><span className="small muted">Level</span><b data-level>{hud.level}</b></div>
              <span className="grow" />
              <div className="mzlives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="mzarea garea" ref={area}>
              <div className="mzfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Maze, level ${hud.level}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="mznote gnote" data-mznote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="mzhint ghint">{hud.paused ? <><em>Paused.</em> Tap to go on</> : <><em>Level {hud.level}.</em> Swipe or press an arrow</>}</div>}
                {over && (
                  <div className="mzover gover">
                    <b>{done && hud.lives > 0 ? 'Finished' : 'Game over'}</b>
                    <span>Score {hud.score}, level {hud.level}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="mz-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-mzstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="mz-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="mz-new-yes" className="danger" onClick={fresh}>Start over</button><button name="mz-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="mz-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="mz-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="mz-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Maze = withRules('maze', MazeGame);
