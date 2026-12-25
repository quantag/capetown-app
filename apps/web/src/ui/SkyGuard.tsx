// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { CHARGE, H, MAX_LIVES, W, aimAt, begin, gameFrom, loadSkyGuard, newGame, pulse, run, saveSkyGuard, setAngle, type Game, type Happened } from '../lib/games/skyguard';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { readPal, type Pal } from './paint';
import { SkyView, type Before } from './skyguardView';

/** How fast the arrow keys turn the barrel, in radians a second. */
const KEY_TURN = 2.3;
interface Hud { score: number; best: number; wave: number; lives: number; phase: Game['phase']; paused: boolean; note: string; charge: number; ground: number }

/**
 * Sky Guard, the game for one player (rules and storage in lib/games/skyguard.ts). The barrel follows a finger
 * or the mouse and fires while it is held; on a keyboard the arrows turn it and Space fires. Nothing leaves the
 * device, so it also works with no connection.
 */
function SkyGuardGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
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
    if (!duel) fameBest('skyguard', '', best.current);
    const n: Hud = { score: g.score, best: best.current, wave: g.wave, lives: g.lives, phase: g.phase, paused: paused.current, note: note.current, charge: g.charge, ground: g.walkers.length };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  // As a challenge: a game from wave 1; what comes down and where comes from the challenge's seed. A game put away goes on
  // from the start of its wave, with the random numbers as they stood there. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const waveN = useRef(0);
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; g.trigger = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over' && g.wave > 1) duel.save({ wave: g.wave, score: g.mark.score, lives: g.mark.lives, charge: g.mark.charge, n: waveN.current }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveSkyGuard(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; g.trigger = false; if (on) keep(); show(); };
  const go = () => { const g = game.current; if (!g) return; if (paused.current) pause(false); else if (g.phase === 'ready') { note.current = ''; begin(g); sfx('start'); show(); } };
  const fresh = () => { game.current = newGame(); if (import.meta.env.DEV) (window as unknown as { __skyguard?: unknown }).__skyguard = game; paused.current = false; note.current = ''; setAsk(false); show(); keep(); canvas.current?.focus(); };
  const blast = () => { const g = game.current; if (g && !paused.current && pulse(g)) { sfx('pulse'); show(); } canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    if (duel) {
      const sv = duel.saved as { wave?: unknown; score?: unknown; lives?: unknown; charge?: unknown; n?: unknown } | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.n) : 0);
      waveN.current = rng.current.n;
      game.current = old ?? newGame();
      if (import.meta.env.DEV) (window as unknown as { __skyguard?: unknown }).__skyguard = game;
      show();
      return () => { keep(); };
    }
    loadSkyGuard().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); if (import.meta.env.DEV) (window as unknown as { __skyguard?: unknown }).__skyguard = game; show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    const keys = new Set<string>();
    let raf = 0, last = 0, carry = 0;
    let col: Pal = readPal(cv);
    const readColours = () => { col = readPal(cv); };
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * H / W); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const view = new SkyView();
    let seen: Game | null = null, was: Before | null = null;
    const draw = (g: Game) => { const k = cv.width / W; c.setTransform(k, 0, 0, k, 0, 0); view.draw(c, g, col); };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the game jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      // The picture compares the game with what it was a frame ago; another game starts with a clean sky.
      if (g !== seen || !was) { seen = g; view.clear(); was = view.before(g); }
      let lost = false;
      if (!paused.current) {
        view.tick(dt);
        const dir = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
        if (dir && g.phase !== 'over') setAngle(g, g.angle + dir * KEY_TURN * dt);
        if (g.phase === 'play') {
          const what: Happened = { hits: 0, lost: false, cleared: false, over: false };
          const ground = g.walkers.length, charge = g.charge, fired = g.fired;
          carry = run(g, carry + dt, rnd, what);
          if (what.over && !duel) fameDone('skyguard', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('boom'); else if (what.cleared) sfx('level'); else if (what.hits) sfx('pop'); else if (g.fired !== fired) sfx('shoot');
          if (what.cleared) note.current = `Wave ${g.wave - 1} done, +${what.bonus}`;
          if (what.cleared) waveN.current = rng.current?.n ?? 0;
          if (what.cleared || what.over) keep();
          if (what.over) end();
          lost = what.lost;
          if (what.hits || what.lost || what.cleared || ground !== g.walkers.length || charge !== g.charge) show();
        } else carry = 0;
      }
      view.after(g, was, lost); was = view.before(g);
      draw(g);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or A and D) turn the barrel, Space fires, X sends the Pulse, P pauses.
    const name = (e: KeyboardEvent) => ({ ArrowLeft: 'left', ArrowRight: 'right', a: 'left', d: 'right' } as Record<string, string>)[keyOf(e)];
    const isFire = (e: KeyboardEvent) => e.key === ' ' || e.key === 'ArrowUp' || keyOf(e) === 'w';
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = name(e);
      if (k) { keys.add(k); e.preventDefault(); return; }
      if (t?.tagName === 'BUTTON') return;
      const g = game.current; if (!g) return;
      if (isFire(e)) { e.preventDefault(); if (g.phase === 'play' && !paused.current) g.trigger = true; else if (!e.repeat) go(); return; }
      if (e.repeat) return;
      if (e.key === 'Enter') { e.preventDefault(); if (g.phase === 'play' && !paused.current) pause(true); else go(); }
      else if (keyOf(e) === 'p') pause(!paused.current);
      else if (keyOf(e) === 'x' || e.key === 'ArrowDown') { e.preventDefault(); if (!paused.current && pulse(g)) { sfx('pulse'); show(); } }
    };
    const onUp = (e: KeyboardEvent) => { const k = name(e); if (k) keys.delete(k); const g = game.current; if (g && isFire(e)) g.trigger = false; };
    const away = () => { keys.clear(); held = null; const g = game.current; if (g) g.trigger = false; pause(true); };
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse: the barrel turns to where the pointer is, and fires while it is held down. The play
    // area takes the whole gesture for itself (CSS touch-action: none, and the touch events are cancelled here),
    // so it neither scrolls the page nor starts the browser's own "back" gesture. A tap starts a waiting wave.
    const aim = (e: PointerEvent) => { const g = game.current; if (!g || paused.current || g.phase === 'over') return; const r = cv.getBoundingClientRect(); if (r.width) aimAt(g, (e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height); };
    let held: number | null = null, starts = false;
    const down = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      held = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      const g = game.current; if (!g) return;
      starts = paused.current || g.phase !== 'play';
      aim(e); if (!starts) g.trigger = true;
    };
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse' || held === e.pointerId) aim(e); };
    const up = (e: PointerEvent) => { if (held !== e.pointerId) return; held = null; const g = game.current; if (g) g.trigger = false; if (starts && e.type === 'pointerup') { go(); aim(e); } };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  const over = hud?.phase === 'over';
  const full = !!hud && hud.charge >= CHARGE;
  const status = !hud ? '' : over ? 'No life left.' : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Tap, click or press Space to start the wave.' : full && hud.ground ? 'The Pulse is ready: it clears the ground.' : 'Aim with your finger, the mouse or the arrow keys. Hold to fire.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal skyguard" onClick={(e) => e.stopPropagation()} data-skyguard={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-wave={hud?.wave ?? ''} data-lives={hud?.lives ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="skyguard" duel={!!duel} title={duel ? 'Paratrooper challenge' : 'Paratrooper'} about={<>{duel ? 'A challenge: everyone in the chat plays from wave 1 against the same sky. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}Planes let jumpers down on parachutes; one who lands walks to your gun and takes a life. Shoot the plane, the jumper or the parachute. Ten hits fill the Pulse, which clears the ground once. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="brktop gstats">
              <div className="brknum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="brknum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="brknum gstat"><span className="small muted">Wave</span><b data-wave>{hud.wave}</b></div>
              <span className="grow" />
              <div className="brklives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="brkarea garea" ref={area}>
              <div className="brkfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Paratrooper, wave ${hud.wave}. Score ${hud.score}.`} />
                {hud.note && !over && <div className="brknote gnote" data-sgnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="brkhint ghint">{hud.paused ? 'Paused. Tap to go on' : `Wave ${hud.wave}. Tap to start`}</div>}
                {over && (
                  <div className="brkover gover">
                    <b>Game over</b>
                    <span>Score {hud.score}, wave {hud.wave}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="sg-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-sgstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel && done ? null : duel && ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="sg-new-yes" className="danger" onClick={fresh}>Start over</button><button name="sg-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <>{duel ? <button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button> : <button name="sg-new" className="secondary" onClick={() => { if ((hud.score > 0 || hud.wave > 1) && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>}
                  <button name="sg-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>
                  <button name="sg-pulse" className={full ? '' : 'secondary'} disabled={!full || !hud.ground || hud.paused || hud.phase !== 'play'} onClick={blast}>Pulse {full ? '' : `${hud.charge}/${CHARGE}`}</button>{!duel && onChallenge && <button name="sg-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const SkyGuard = withRules('skyguard', SkyGuardGame);
