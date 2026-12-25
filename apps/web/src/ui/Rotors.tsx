// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { keyOf } from '../lib/games/keys';
import { ARMOUR, LEVELS, MAX_LIVES, ROCKETS, begin, idle, loadRotors, newGame, nothing, pilot, run, saveRotors, setInput, type Game } from '../lib/games/rotors';
import { sfx } from '../lib/gameSound';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { rotorsView } from './rotorsView';

interface Hud { score: number; best: number; level: number; lives: number; armour: number; rockets: number; left: number; phase: Game['phase']; paused: boolean; note: string; won: boolean; landed: boolean }
type Key = 'fwd' | 'back' | 'left' | 'right' | 'sl' | 'sr' | 'up' | 'down' | 'gun' | 'rocket';
const NO_KEYS = (): Record<Key, boolean> => ({ fwd: false, back: false, left: false, right: false, sl: false, sr: false, up: false, down: false, gun: false, rocket: false });

/**
 * Rotors, the helicopter game for one player (rules, islands and storage in lib/games/rotors.ts, the picture in
 * rotorsView.ts). On a computer you fly with W A S D or the arrow keys, R and F go up and down, Space is the gun
 * and Enter a rocket; on a phone there is a stick for one thumb and four buttons for the other. Nothing leaves
 * the device, so it also works with no connection.
 */
function RotorsGame({ onClose }: { onClose: () => void; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const knob = useRef<HTMLElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // What is held: keys, the stick and the buttons under the picture. A rocket asked for by a tap waits here until a step has taken it.
  const keys = useRef(NO_KEYS());
  const stick = useRef({ x: 0, y: 0 });
  const pad = useRef({ up: false, down: false, gun: false, rocket: false });
  const tap = useRef(false);

  const show = () => {
    const g = game.current; if (!g) return;
    best.current = Math.max(best.current, g.score);
    const n: Hud = { score: g.score, best: best.current, level: g.level, lives: g.lives, armour: Math.ceil(g.armour), rockets: g.rockets, left: g.left, phase: g.phase, paused: paused.current, note: note.current, won: g.won, landed: g.landed };
    setHud((h) => (h && (Object.keys(n) as (keyof Hud)[]).every((k) => h[k] === n[k]) ? h : n));
  };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => { const g = game.current; if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveRotors(b, g)).catch(() => {}); } };
  const say = (s: string) => { note.current = s; noteAt.current = performance.now(); };
  const letGo = () => { keys.current = NO_KEYS(); stick.current = { x: 0, y: 0 }; pad.current = { up: false, down: false, gun: false, rocket: false }; tap.current = false; if (knob.current) knob.current.style.transform = ''; };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) { letGo(); held(false); keep(); } show(); };
  /** Hands what is held to the game. A fresh press also starts a waiting level and ends a pause. */
  const held = (fresh: boolean) => {
    const g = game.current; if (!g || g.phase === 'over') return;
    const k = keys.current, s = stick.current, p = pad.current, n = (a: boolean, b: boolean) => (a ? 1 : 0) - (b ? 1 : 0);
    setInput(g, { fwd: n(k.fwd, k.back) - s.y, turn: n(k.right, k.left) + s.x, side: n(k.sr, k.sl), lift: n(k.up || p.up, k.down || p.down), gun: k.gun || p.gun, rocket: k.rocket || p.rocket || tap.current });
    if (!fresh) return;
    if (paused.current) pause(false);
    if (g.phase === 'ready') { note.current = ''; begin(g); sfx('start'); }
    show();
  };
  const fresh = () => { game.current = newGame(); hook(); paused.current = false; note.current = ''; letGo(); setAsk(false); show(); keep(); canvas.current?.focus(); };
  const hook = () => { if (import.meta.env.DEV) (window as unknown as { __rotors?: unknown }).__rotors = game; };

  useEffect(() => {
    let live = true;
    loadRotors().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); hook(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let raf = 0, last = 0, carry = 0, shots = 0;
    const view = rotorsView(cv);
    const sized = new ResizeObserver(() => view.fit()); sized.observe(cv);
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      const on = !paused.current && g.phase === 'play';
      if (on) {
        const what = nothing(), level = g.level;
        held(false);
        // For tests: the computer's pilot at the controls.
        if (import.meta.env.DEV && (window as unknown as { __rotorsPilot?: boolean }).__rotorsPilot) setInput(g, pilot(g));
        carry = run(g, carry + dt, what);
        if (what.rocket || what.empty || what.lost || what.cleared || g.phase !== 'play') tap.current = false;
        if (what.over) { fameDone('rotors', '', g.score); sfx(g.won ? 'win' : 'over'); }
        else if (what.lost) sfx('boom'); else if (what.cleared) sfx('level'); else if (what.boom) sfx('boom'); else if (what.hurt) sfx('hurt'); else if (what.rocket) sfx('pulse'); else if (what.empty) sfx('nope'); else if (what.full) sfx('life'); else if (what.landed) sfx('land'); else if (what.hit) sfx('pop'); else if (what.shot && shots++ % 2 === 0) sfx('shoot');
        if (what.empty) say('No rockets left. The pad has more');
        if (what.goal && !what.home) say(g.left === 1 ? 'Target down. One to go' : `Target down. ${g.left} to go`);
        if (what.home) say('All targets down. Fly home and land on the pad');
        if (what.full) say('Mended and loaded');
        if (what.lost && !what.over) say('');
        if (what.cleared && !what.over) say(`${LEVELS[level - 1].name} done: +${what.bonus}`);
        if (what.lost || what.cleared) { letGo(); held(false); keep(); }
        if (note.current && g.phase === 'play' && t - noteAt.current > 2600) note.current = '';
        show();
      } else carry = 0;
      view.draw(g, on ? dt : 0, t);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: W and S or the up and down arrows fly forward and back, A and D or the left and right
    // arrows turn, Q and E slide sideways, R and F rise and sink, Space is the gun, Enter or X a rocket, P pauses.
    const which = (e: KeyboardEvent) => ({ ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', q: 'sl', e: 'sr', r: 'up', PageUp: 'up', f: 'down', PageDown: 'down', ' ': 'gun', Enter: 'rocket', x: 'rocket' } as Record<string, Key>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !((e.key === ' ' || e.key === 'Enter') && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { keys.current[k] = true; if (k === 'rocket') tap.current = true; held(true); } return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      if (keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k && keys.current[k]) { keys.current[k] = false; held(false); } };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    // A touch or a click on the picture starts a waiting level and ends a pause.
    const down = () => { const g = game.current; if (g && (paused.current || g.phase === 'ready')) held(true); cv.focus(); };
    cv.addEventListener('pointerdown', down);
    // The play area takes every touch for itself, so a thumb neither scrolls the page nor starts the browser's own "back" gesture.
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.gover')) e.preventDefault(); };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    el.addEventListener('contextmenu', menu);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      cv.removeEventListener('pointerdown', down);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
      el.removeEventListener('contextmenu', menu);
    };
  }, [!hud]);

  // The stick under the picture: up and down fly forward and back, left and right turn. It follows the thumb while it is held.
  const lean = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), half = r.width / 2;
    let x = (e.clientX - r.left - half) / (half * 0.7), y = (e.clientY - r.top - half) / (half * 0.7);
    const far = Math.hypot(x, y);
    if (far > 1) { x /= far; y /= far; }
    if (knob.current) knob.current.style.transform = `translate(${x * half * 0.5}px, ${y * half * 0.5}px)`;
    // A little play in the middle, so that flying straight does not turn.
    const play = (v: number) => (Math.abs(v) < 0.22 ? 0 : (v - Math.sign(v) * 0.22) / 0.78);
    stick.current = { x: play(x), y: play(y) };
  };
  const stickOff = () => { stick.current = { x: 0, y: 0 }; if (knob.current) knob.current.style.transform = ''; held(false); };
  const onStick = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } lean(e); held(true); },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { lean(e); held(false); } },
    onPointerUp: stickOff, onPointerCancel: stickOff, onLostPointerCapture: stickOff,
  };
  const over = hud?.phase === 'over';
  const btn = (k: 'up' | 'down' | 'gun' | 'rocket', label: string, text: string, d: string) => {
    const offNow = () => { if (pad.current[k]) { pad.current[k] = false; held(false); } };
    return (
      <button type="button" name={`rt-${k}`} className={`rtbtn rt${k}`} aria-label={label} disabled={over} onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } pad.current[k] = true; if (k === 'rocket') tap.current = true; held(true); }}
        onPointerUp={offNow} onPointerCancel={offNow} onLostPointerCapture={offNow}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
        <span>{text}</span>
      </button>
    );
  };

  const name = hud ? LEVELS[hud.level - 1].name : '';
  const status = !hud ? '' : over ? (hud.won ? 'All five islands are free.' : 'No helicopter left.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Knock out the marked targets, then land on your pad again.' : hud.left === 0 ? 'All targets down. Fly home (the green mark on the map) and land on the pad.' : hud.landed && (hud.armour < ARMOUR || hud.rockets < ROCKETS) ? 'On the pad: mending and loading.' : `${hud.left === 1 ? 'One target is' : `${hud.left} targets are`} left: the yellow marks. A hill between you and a gun keeps you safe.`;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal rotors" onClick={(e) => e.stopPropagation()} data-rotors={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-left={hud?.left ?? ''} data-won={hud?.won ? '' : undefined}>
        <GameHead game="rotors" fameOpt="" title="Helicopter" about={<>You fly a small helicopter over an island. Knock out every marked target of the tin army, radar dishes and fuel stores, then fly home and land on your pad. Gun towers, tanks and drones guard them, but a gun that cannot see you does not shoot: keep a hill between you and it. The gun and the rockets aim by themselves at what stands in the yellow corners in front of you. Standing low on the pad mends the armour and loads rockets. On a computer: W and S or the arrow keys fly forward and back, A and D turn, Q and E slide sideways, R and F go up and down, Space is the gun, Enter or X a rocket, P pauses. On a phone: the stick flies, the buttons do the rest. Five islands, three helicopters. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="gstats rtstats">
              <div className="gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              <div className="gstat rtbest"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>
              <div className="gstat"><span className="small muted">Island</span><b data-level>{hud.level}/{LEVELS.length}</b></div>
              <div className="gstat"><span className="small muted">Armour</span><b data-armour className={hud.armour <= 30 ? 'rtlow' : ''}>{hud.armour}</b></div>
              <div className="gstat"><span className="small muted">Rockets</span><b data-rockets>{hud.rockets}</b></div>
              <span className="grow" />
              <div className="glives" role="img" aria-label={`Helicopters: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="rtarea" ref={area}>
              <div className="garea"><div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Helicopter, island ${hud.level}: ${name}. Armour ${hud.armour}, ${hud.left} targets left, score ${hud.score}.`} />
                {hud.note && !over && <div className="gnote" data-rtnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : `Island ${hud.level}: ${name}`}</div>}
                {over && (
                  <div className="gover">
                    <b>{hud.won ? 'Mission done!' : 'Game over'}</b>
                    <span>Score {hud.score}{hud.won ? '' : `, island ${hud.level}`}</span>
                    <button name="rt-again" onClick={() => { sfx('tap'); fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  </div>
                )}
              </div></div>
              <div className="rtpad">
                <div className="clstick" data-rtstick role="group" aria-label="Fly and turn" {...(over ? {} : onStick)}><i ref={knob} /></div>
                <span className="grow" />
                <div className="rtbtns">
                  {btn('up', 'Up', 'Up', 'M6 14.500l6-6 6 6')}{btn('rocket', 'Rocket', 'Rocket', 'M5 19l4.500-4.500M9 15l-1.500-4L16 4l4 4-7 8.500z')}
                  {btn('down', 'Down', 'Down', 'M6 9.500l6 6 6-6')}{btn('gun', 'Gun', 'Gun', 'M12 3v4M12 17v4M3 12h4M17 12h4M12 12h.010')}
                </div>
              </div>
            </div>
            <div className="gstatus" data-rtstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {ask
                ? <><span className="small">Start over? This game is lost.</span><button name="rt-new-yes" className="danger" onClick={fresh}>Start over</button><button name="rt-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="rt-new" className="secondary" onClick={() => { if ((hud.score > 0 || hud.level > 1) && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="rt-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Rotors = withRules('rotors', RotorsGame);
