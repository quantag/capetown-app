// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { LEVELS, MAX_LIVES, ROWS, TOP, VIEW, begin, gameFrom, kept, loadRooftops, newGame, nothing, run, saveRooftops, setInput, type Game } from '../lib/games/rooftops';
import type { DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { Stage } from './runnerArt';

interface Hud { score: number; best: number; level: number; lives: number; coins: number; coinsAll: number; phase: Game['phase']; paused: boolean; note: string; won: boolean }
/**
 * Rooftops, the run-and-jump game for one player (rules, levels and storage in lib/games/rooftops.ts). On a
 * computer you run with the arrow keys or A and D and jump with Space, the up arrow or W; on a phone there are
 * three buttons under the field. Nothing leaves the device, so it also works with no connection.
 */
function RooftopsGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // What is held down: on the keyboard and on the buttons under the field.
  const keys = useRef({ left: false, right: false, jump: false });
  const pad = useRef({ left: false, right: false, jump: false });

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    if (!duel) fameBest('rooftops', '', best.current);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.coins === g.coins && h.phase === g.phase && h.paused === paused.current && h.note === note.current && h.won === g.won
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, coins: g.coins, coinsAll: g.coinsAll, phase: g.phase, paused: paused.current, note: note.current, won: g.won }));
  };
  // As a challenge: a game from the first roof. The levels have no chance in them, so everyone gets the very same run; the score at the end is the result.
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save(kept(g)); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveRooftops(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) { keys.current = { left: false, right: false, jump: false }; pad.current = { left: false, right: false, jump: false }; keep(); } show(); };
  /** Hands what is held to the game. A fresh press also sets a waiting runner off and ends a pause. */
  const held = (fresh: boolean) => {
    const g = game.current; if (!g || g.phase === 'over') return;
    const k = keys.current, p = pad.current, l = k.left || p.left, r = k.right || p.right;
    setInput(g, l === r ? 0 : l ? -1 : 1, k.jump || p.jump);
    if (!fresh) return;
    if (paused.current) pause(false);
    if (g.phase === 'ready') { note.current = ''; begin(g); }
    show();
  };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __rooftops?: unknown }).__rooftops = game; };
    if (duel) {
      game.current = gameFrom(duel.saved as Parameters<typeof gameFrom>[0]) ?? newGame();
      hook(); show();
      return () => { keep(); };
    }
    loadRooftops().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); hook(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d', { alpha: false }); if (!c) return;
    let raf = 0, last = 0, carry = 0;
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.min(1680, Math.round(cv.clientWidth * dpr))), h = Math.round(w * (ROWS - TOP) / VIEW); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const stage = new Stage();
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anybody jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const what = nothing(), level = g.level;
        carry = run(g, carry + dt, what);
        if (what.over && !duel) fameDone('rooftops', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('hurt'); else if (what.cleared) sfx('level'); else if (what.heart) sfx('life'); else if (what.flag) sfx('flag'); else if (what.stomped) sfx('stomp'); else if (what.coins) sfx('coin'); else if (what.jumped) sfx('jump');
        if (what.heart) note.current = 'One more life';
        if (what.flag) note.current = 'Flag reached';
        if (what.lost) note.current = '';
        if (what.cleared) note.current = `${LEVELS[level - 1].name} done: +${what.bonus}`;
        if (what.lost || what.cleared) { keys.current.jump = false; pad.current.jump = false; held(false); keep(); }
        if (what.over) end();
        show();
      } else carry = 0;
      stage.draw(c, g, t, dt);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows or A and D run, Space, the up arrow or W jump, P pauses.
    const which = (e: KeyboardEvent) => ({ ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'jump', w: 'jump', ' ': 'jump' } as Record<string, 'left' | 'right' | 'jump'>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !(e.key === ' ' && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { keys.current[k] = true; held(true); } return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      if (keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k && keys.current[k]) { keys.current[k] = false; held(false); } };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // The play area takes every touch for itself (CSS touch-action: none, and the touch events are cancelled
    // here), so a thumb on a button neither scrolls the page nor starts the browser's own "back" gesture.
    // A tap on the picture sets a waiting runner off and ends a pause.
    const tap = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('button')) return; const g = game.current; if (g && (paused.current || g.phase === 'ready')) held(true); };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.mzover')) e.preventDefault(); };
    el.addEventListener('pointerup', tap);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerup', tap);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  // A button under the field is held as long as its finger is on it; two fingers can hold two buttons.
  const press = (k: 'left' | 'right' | 'jump') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } pad.current[k] = true; held(true); },
    onPointerUp: () => { pad.current[k] = false; held(false); },
    onPointerCancel: () => { pad.current[k] = false; held(false); },
    onLostPointerCapture: () => { if (pad.current[k]) { pad.current[k] = false; held(false); } },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const over = hud?.phase === 'over';
  const name = hud ? LEVELS[hud.level - 1].name : '';
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? (hud.won ? 'You crossed the whole town.' : 'No life left.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Run right to the door. Jump over the gaps and the spikes.' : 'Jump on a sweeper to switch it off. A loose plank holds only a moment.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal rooftops" onClick={(e) => e.stopPropagation()} data-rooftops={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-won={hud?.won ? '' : undefined} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="rooftops" duel={!!duel} title={duel ? 'Runner challenge' : 'Runner'} about={<>{duel ? 'A challenge: everyone in the chat runs the same five levels from the first roof. You have one try; your score goes into the chat, end-to-end encrypted.' : 'Arrow keys or A and D run, Space jumps: the longer you hold, the higher. Coins, switched-off sweepers and a fast run bring points. The game and your best score stay on this device; nothing is sent, so it works with no connection too.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="mztop gstats">
              <div className="mznum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="mznum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="mznum gstat"><span className="small muted">Level</span><b data-level>{hud.level}/{LEVELS.length}</b></div>
              <div className="mznum gstat"><span className="small muted">Coins</span><b data-coins>{hud.coins}/{hud.coinsAll}</b></div>
              <span className="grow" />
              <div className="mzlives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="rfarea" ref={area}>
              <div className="garea"><div className="rffield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Runner, level ${hud.level}: ${name}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="mznote gnote" data-rfnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="mzhint ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : `Level ${hud.level}: ${name}`}</div>}
                {over && (
                  <div className="mzover gover">
                    <b>{hud.won ? 'You made it!' : done && hud.lives > 0 ? 'Finished' : 'Game over'}</b>
                    <span>Score {hud.score}{hud.won ? '' : `, level ${hud.level}`}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="rf-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div></div>
              <div className="rfpad">
                <button name="rf-left" className="secondary" aria-label="Left" disabled={over} {...press('left')}><Icon d={I.blkLeft} /></button>
                <button name="rf-right" className="secondary" aria-label="Right" disabled={over} {...press('right')}><Icon d={I.blkRight} /></button>
                <span className="grow" />
                <button name="rf-jump" className="secondary" aria-label="Jump" disabled={over} {...press('jump')}><Icon d={I.rfJump} /></button>
              </div>
            </div>
            <div className="gstatus" data-rfstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="rf-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="rf-new-yes" className="danger" onClick={fresh}>Start over</button><button name="rf-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="rf-new" className="secondary" onClick={() => { if ((hud.score > 0 || hud.level > 1) && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="rf-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="rf-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Rooftops = withRules('rooftops', RooftopsGame);
