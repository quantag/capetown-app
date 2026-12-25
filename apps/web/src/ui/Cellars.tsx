// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { LEVELS, MAX_LIVES, begin, gameFrom, kept, loadCellars, newGame, nothing, run, saveCellars, setInput, turnBy, type Game } from '../lib/games/cellars';
import { cellarsView } from './cellarsView';
import type { DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

interface Hud { score: number; best: number; level: number; lives: number; health: number; left: number; key: boolean; phase: Game['phase']; paused: boolean; note: string; won: boolean }

/**
 * Cellars, the small first-person game for one player (rules, levels and storage in lib/games/cellars.ts).
 * The picture itself is drawn in cellarsView.ts. On a computer you walk with W A S D or the arrow keys and send sparks with
 * Space or the mouse; on a phone there is a stick for one thumb and a button for the other. Nothing leaves
 * the device, so it also works with no connection.
 */
function CellarsGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(false);
  const note = useRef('');
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const knob = useRef<HTMLElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // What is held: keys, the stick and the button under the picture, the mouse on the picture, and a tap on it.
  const keys = useRef({ fwd: false, back: false, left: false, right: false, tl: false, tr: false, fire: false });
  const stick = useRef({ x: 0, y: 0 });
  const press = useRef({ pad: false, mouse: false, tap: false });

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    if (!duel) fameBest('cellars', '', best.current);
    const health = Math.ceil(g.health);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.health === health && h.left === g.left && h.key === g.key && h.phase === g.phase && h.paused === paused.current && h.note === note.current && h.won === g.won
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, health, left: g.left, key: g.key, phase: g.phase, paused: paused.current, note: note.current, won: g.won }));
  };
  // As a challenge: a game from the first cellar. Nothing in the cellars is left to chance, so everyone gets the very same game; the score at the end is the result.
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase !== 'over') duel.save(kept(g)); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => saveCellars(b, g)).catch(() => {}); }
  };
  const letGo = () => {
    keys.current = { fwd: false, back: false, left: false, right: false, tl: false, tr: false, fire: false };
    stick.current = { x: 0, y: 0 }; press.current = { pad: false, mouse: false, tap: false };
    if (knob.current) knob.current.style.transform = '';
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || (on && g.phase !== 'play')) return; paused.current = on; if (on) { letGo(); held(false); keep(); } show(); };
  /** Hands what is held to the game. A fresh press also starts a waiting level and ends a pause. */
  const held = (fresh: boolean) => {
    const g = game.current; if (!g || g.phase === 'over') return;
    const k = keys.current, s = stick.current, p = press.current;
    setInput(g, (k.fwd ? 1 : 0) - (k.back ? 1 : 0) - s.y, (k.right ? 1 : 0) - (k.left ? 1 : 0), (k.tr ? 1 : 0) - (k.tl ? 1 : 0) + s.x, k.fire || p.pad || p.mouse || p.tap);
    if (!fresh) return;
    if (paused.current) pause(false);
    if (g.phase === 'ready') { note.current = ''; begin(g); }
    show();
  };
  const fresh = () => { game.current = newGame(); paused.current = false; note.current = ''; letGo(); setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __cellars?: unknown }).__cellars = game; };
    if (duel) {
      game.current = gameFrom(duel.saved as Parameters<typeof gameFrom>[0]) ?? newGame();
      hook(); show();
      return () => { keep(); };
    }
    loadCellars().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); hook(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The game runs with the screen: each frame moves it on by the time that passed, then draws it.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    let raf = 0, last = 0, carry = 0;
    // The cellars keep their own dark; from the skin come only the colour of the gems, of the way down and of your mark on the map.
    let col = { text: '#fff', accent: '#2f9e8f' };
    const readColours = () => { const s = getComputedStyle(cv), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d; col = { text: v('--text', col.text), accent: v('--accent', col.accent) }; };
    readColours();
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // The picture is drawn at the screen's own sharpness, but never wider than a phone can fill smoothly.
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const view = cellarsView(cv);
    const draw = (g: Game, now: number) => view.draw(g, now, col);

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let anything jump.
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') {
        const what = nothing(), level = g.level;
        held(false);
        carry = run(g, carry + dt, what);
        // A tap is kept until its spark is out. A frame that comes too early to make a step (a fast
        // screen, an uneven frame) must not swallow it, and a tap during the reload waits for its end.
        if (what.shot || what.lost || what.cleared || g.phase !== 'play') press.current.tap = false;
        if (what.over && !duel) fameDone('cellars', '', g.score);
        if (what.over) sfx('over'); else if (what.lost) sfx('hurt'); else if (what.cleared) sfx('level'); else if (what.hurt) sfx('hurt'); else if (what.key) sfx('key'); else if (what.door) sfx('door'); else if (what.heart) sfx('life'); else if (what.gems) sfx('coin'); else if (what.popped) sfx('pop'); else if (what.shot) sfx('shoot'); else if (what.locked && !g.key && note.current !== 'Locked. Find the key') sfx('nope');
        if (what.locked && !g.key) note.current = 'Locked. Find the key';
        if (what.gems) note.current = 'A gem';
        if (what.heart) note.current = 'That feels better';
        if (what.key) note.current = 'You have the key';
        if (what.door) note.current = 'The door is open';
        if (what.lost) note.current = '';
        if (what.cleared) note.current = `${LEVELS[level - 1].name} done: +${what.bonus}`;
        if (what.lost || what.cleared) { letGo(); held(false); keep(); }
        if (what.over) end();
        show();
      } else carry = 0;
      draw(g, t);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: W and S or the up and down arrows walk, A and D step sideways, the left and right
    // arrows (or Q and E) turn, Space sends a spark, P pauses.
    type Key = keyof typeof keys.current;
    const which = (e: KeyboardEvent) => ({ ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', a: 'left', d: 'right', ArrowLeft: 'tl', q: 'tl', ArrowRight: 'tr', e: 'tr', ' ': 'fire', f: 'fire' } as Record<string, Key>)[keyOf(e)];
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

    // On the picture: dragging turns. The mouse also sends sparks while its left or right button is down; a
    // finger sends one with a short tap. The first touch of a waiting level or a pause only starts it.
    // The browser reports only the first button pressed as "down" and the last one let go as "up"; what
    // changes in between comes as a move, so the buttons held are compared there.
    const FIRE = 1 | 2; // the left and the right button in PointerEvent.buttons
    let drag: { id: number; x: number; moved: number; at: number; mouse: boolean; buttons: number; woke: boolean } | null = null;
    let released = -Infinity; // when the mouse was last let go
    const down = (e: PointerEvent) => {
      const g = game.current; if (!g || g.phase === 'over' || drag) return;
      const woke = paused.current || g.phase === 'ready', mouse = e.pointerType === 'mouse';
      if (mouse && !(e.buttons & FIRE)) return;
      try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      drag = { id: e.pointerId, x: e.clientX, moved: 0, at: e.timeStamp, mouse, buttons: e.buttons, woke };
      if (mouse && !woke) press.current.mouse = true;
      held(true); cv.focus();
    };
    const move = (e: PointerEvent) => {
      const g = game.current; if (!drag || drag.id !== e.pointerId || !g) return;
      const by = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(by);
      if (drag.mouse && e.buttons !== drag.buttons) {
        const fresh = e.buttons & ~drag.buttons & FIRE, woke = paused.current || g.phase === 'ready';
        drag.buttons = e.buttons;
        if (fresh) { press.current.mouse = !woke; held(true); }
        else if (!(e.buttons & FIRE)) { press.current.mouse = false; held(false); }
      }
      if (!paused.current && g.phase === 'play') turnBy(g, by / Math.max(1, cv.clientWidth) * 2.6);
    };
    const up = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.mouse) { press.current.mouse = false; released = e.timeStamp; }
      else if (!drag.woke && drag.moved < 10 && e.timeStamp - drag.at < 300) press.current.tap = true;
      drag = null; held(false);
    };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    // The play area takes every touch for itself (CSS touch-action: none, and the touch events are cancelled
    // here), so a thumb neither scrolls the page nor starts the browser's own "back" gesture.
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.mzover')) e.preventDefault(); };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    el.addEventListener('contextmenu', menu);
    // A drag with the right button may end beside the picture; the browser's menu must not open there either.
    const menuOutside = (e: Event) => { if (drag?.mouse || e.timeStamp - released < 100) e.preventDefault(); };
    window.addEventListener('contextmenu', menuOutside, true);
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
      el.removeEventListener('contextmenu', menu); window.removeEventListener('contextmenu', menuOutside, true);
    };
  }, [!hud]);

  // The stick under the picture: up and down walk, left and right turn. It follows the thumb while it is held.
  const lean = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), half = r.width / 2;
    let x = (e.clientX - r.left - half) / (half * 0.7), y = (e.clientY - r.top - half) / (half * 0.7);
    const far = Math.hypot(x, y);
    if (far > 1) { x /= far; y /= far; }
    if (knob.current) knob.current.style.transform = `translate(${x * half * 0.5}px, ${y * half * 0.5}px)`;
    // A little play in the middle, so that walking straight does not turn.
    const play = (v: number) => (Math.abs(v) < 0.22 ? 0 : (v - Math.sign(v) * 0.22) / 0.78);
    stick.current = { x: play(x) * 0.9, y: play(y) };
  };
  const stickOff = () => { stick.current = { x: 0, y: 0 }; if (knob.current) knob.current.style.transform = ''; held(false); };
  const onStick = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } lean(e); held(true); },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { lean(e); held(false); } },
    onPointerUp: stickOff, onPointerCancel: stickOff, onLostPointerCapture: stickOff,
  };
  // The spark button sends sparks as long as its finger is on it.
  const fireOff = () => { if (press.current.pad) { press.current.pad = false; held(false); } };
  const onFire = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } press.current.pad = true; held(true); },
    onPointerUp: fireOff, onPointerCancel: fireOff, onLostPointerCapture: fireOff,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const over = hud?.phase === 'over';
  const name = hud ? LEVELS[hud.level - 1].name : '';
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? (hud.won ? 'You are through all four cellars.' : 'No life left.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Find the key, open the door, reach the way down.' : hud.key ? 'You have the key. The door is gold on the map.' : `Find the key. ${hud.left > 1 ? `${hud.left} slimes are still about in this cellar.` : hud.left ? 'One slime is still about in this cellar.' : 'This cellar is quiet now.'}`;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal cellars" onClick={(e) => e.stopPropagation()} data-cellars={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-won={hud?.won ? '' : undefined} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="cellars" duel={!!duel} title={duel ? 'Dungeon challenge' : 'Dungeon'} about={<>{duel ? 'A challenge: everyone in the chat walks the same four cellars from the first one. You have one try; your score goes into the chat, end-to-end encrypted.' : 'W and S or the arrow keys walk, A and D step sideways, the left and right arrows or the mouse turn, Space or a click with the left or right mouse button sends a spark. Popped slimes, gems and a fast way through bring points. The game and your best score stay on this device, so it works with no connection too.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="mztop gstats">
              <div className="mznum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="mznum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="mznum gstat"><span className="small muted">Level</span><b data-level>{hud.level}/{LEVELS.length}</b></div>
              <div className="mznum gstat"><span className="small muted">Health</span><b data-health>{hud.health}</b></div>
              <span className="grow" />
              <div className="mzlives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="clarea" ref={area}>
              <div className="garea"><div className="clfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Dungeon, level ${hud.level}: ${name}. Health ${hud.health}, score ${hud.score}.`} />
                {hud.note && !over && <div className="mznote gnote" data-clnote>{hud.note}</div>}
                {!over && (hud.paused || hud.phase === 'ready') && <div className="mzhint ghint">{hud.paused ? 'Paused. Tap or press a key to go on' : `Level ${hud.level}: ${name}`}</div>}
                {over && (
                  <div className="mzover gover">
                    <b>{hud.won ? 'You made it!' : done && hud.lives > 0 ? 'Finished' : 'Game over'}</b>
                    <span>Score {hud.score}{hud.won ? '' : `, level ${hud.level}`}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="cl-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div></div>
              <div className="clpad">
                <div className="clstick" data-clstick role="group" aria-label="Walk and turn" {...(over ? {} : onStick)}><i ref={knob} /></div>
                <span className="grow" />
                <button name="cl-fire" className="secondary" aria-label="Spark" disabled={over} {...onFire}><Icon d={I.clSpark} /></button>
              </div>
            </div>
            <div className="gstatus" data-clstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="cl-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="cl-new-yes" className="danger" onClick={fresh}>Start over</button><button name="cl-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="cl-new" className="secondary" onClick={() => { if ((hud.score > 0 || hud.level > 1) && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="cl-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="cl-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Cellars = withRules('cellars', CellarsGame);
