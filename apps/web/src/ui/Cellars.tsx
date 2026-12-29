// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { BAR, LAUNCHER, LEVELS, MAX_LIVES, RIPPER, SHOTGUN, WEAPONS, begin, choose, customGame, gameFrom, kept, loadCellars, mapOf, newGame, nothing, run, saveCellars, setInput, turnBy, type Game, type Happened, type Level } from '../lib/games/cellars';
import { cellarsView } from './cellarsView';
import type { DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx, type Sfx } from '../lib/gameSound';
import { I, Icon } from './icons';

interface Hud { score: number; best: number; level: number; lives: number; health: number; kills: number; foes: number; secrets: number; hidden: number; weapon: number; phase: Game['phase']; paused: boolean; note: string; won: boolean }

/** What is heard of a moment: the loudest thing that happened, and beside it the shot itself. */
function sounds(what: Happened): Sfx[] {
  const out: Sfx[] = [];
  if (what.shot) out.push(what.shot === BAR + 1 ? 'swing' : what.shot === SHOTGUN + 1 ? 'shotgun' : what.shot === RIPPER + 1 ? 'ripper' : what.shot === LAUNCHER + 1 ? 'launch' : 'pistol');
  if (what.over) out.push('over'); else if (what.cleared) out.push('level'); else if (what.lost || what.hurt) out.push('grunt');
  if (what.blast) out.push('blast'); else if (what.killed) out.push('death'); else if (what.woke || what.growl > 0) out.push('growl'); else if (what.growl < 0) out.push('pistol');
  if (what.secret) out.push('life'); else if (what.key) out.push('key'); else if (what.door) out.push('gate'); else if (what.sw || what.lift) out.push('lever'); else if (what.weapon || what.item) out.push('ammo'); else if (what.gold) out.push('coin'); else if (what.empty) out.push('empty');
  return out;
}

/** The mark of BoomEditor (ui/toolList.tsx), as a plan of rooms. */
const EDIT = <path d="M3.500 3.500h17v17h-17zM3.500 9.500H9v4M14.500 3.500V9M9 20.500V17M13.500 13.500h7" />;

/**
 * Boom, the first-person shooter for one player (rules, levels and storage in lib/games/cellars.ts; the code keeps
 * the id "cellars"). The picture itself is drawn in cellarsView.ts. On a computer you walk with W A S D or the arrow
 * keys, the mouse turns and shoots, 1 to 5 or the wheel change the weapon; on a phone there is a stick for one
 * thumb, two buttons for the other, and a drag over the picture turns. Nothing leaves the device, so it also works
 * with no connection.
 */
function CellarsGame({ onClose, duel, onChallenge, onEditor, map }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void; /** Opens BoomEditor, for maps of one's own. */ onEditor?: () => void; /** A map made in the editor: it is played alone, and nothing of it is kept or counted. */ map?: Level }) {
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
    if (!duel && !map) fameBest('cellars', '', best.current);
    const health = Math.ceil(g.health);
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.level === g.level && h.lives === g.lives && h.health === health && h.kills === g.kills && h.secrets === g.secrets && h.weapon === g.want && h.phase === g.phase && h.paused === paused.current && h.note === note.current && h.won === g.won
      ? h : { score: g.score, best: best.current, level: g.level, lives: g.lives, health, kills: g.kills, foes: g.foes, secrets: g.secrets, hidden: g.hidden, weapon: g.want, phase: g.phase, paused: paused.current, note: note.current, won: g.won }));
  };
  // As a challenge: a game from the first level. Nothing in the mine is left to chance, so everyone gets the very same game; the score at the end is the result.
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current;
    if (map) return;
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
  const take = (w: number | 'next') => { const g = game.current; if (!g || g.phase === 'over') return; const was = g.want; choose(g, w); if (g.want !== was) sfx('ammo'); show(); };
  const fresh = () => { game.current = map ? customGame(map) : newGame(); paused.current = false; note.current = ''; letGo(); setAsk(false); show(); keep(); canvas.current?.focus(); };

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __cellars?: unknown }).__cellars = game; };
    if (map) { game.current = customGame(map); hook(); show(); return; }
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
    let raf = 0, last = 0, carry = 0, said = '', until = 0;
    // The mine keeps its own colours; from the skin comes only your mark on the map.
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
        if (what.over && !duel && !map) fameDone('cellars', '', g.score);
        for (const name of sounds(what)) sfx(name);
        // A door that stays shut is run into on every step; it is told once.
        if (what.locked && note.current !== `Locked. Find the ${what.locked} key`) { sfx('nope'); note.current = `Locked. Find the ${what.locked} key`; }
        if (what.gold) note.current = 'Gold';
        if (what.item && !what.weapon) note.current = 'Supplies';
        if (what.weapon) note.current = `You have the ${WEAPONS[g.want].name.toLowerCase()}`;
        if (what.key) note.current = 'You have a key';
        if (what.sw) note.current = 'Somewhere a gate opens';
        if (what.secret) note.current = 'You found a secret';
        if (note.current) { if (note.current !== said) { said = note.current; until = t + 2600; } else if (t > until) { note.current = ''; said = ''; } } else said = '';
        if (what.lost) note.current = '';
        if (what.cleared) note.current = `${mapOf(g, level).name} done: +${what.bonus}`;
        if (what.lost || what.cleared) { letGo(); held(false); keep(); }
        if (what.over) end();
        show();
      } else carry = 0;
      draw(g, t);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: W and S or the up and down arrows walk, A and D step sideways, the left and right
    // arrows (or Q and E) turn, Space shoots, 1 to 5 take a weapon, P pauses.
    type Key = keyof typeof keys.current;
    const which = (e: KeyboardEvent) => ({ ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', a: 'left', d: 'right', ArrowLeft: 'tl', q: 'tl', ArrowRight: 'tr', e: 'tr', ' ': 'fire', f: 'fire' } as Record<string, Key>)[keyOf(e)];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !(e.key === ' ' && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { keys.current[k] = true; held(true); } return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      if (/^[1-5]$/.test(keyOf(e))) { e.preventDefault(); take(Number(keyOf(e)) - 1); return; }
      if (keyOf(e) === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k && keys.current[k]) { keys.current[k] = false; held(false); } };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    // The wheel walks through the weapons, one for each notch.
    let notch = -Infinity;
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (e.timeStamp - notch < 160 || !e.deltaY) return; notch = e.timeStamp; take('next'); };
    cv.addEventListener('wheel', wheel, { passive: false });
    // On a computer the first click takes the mouse in: from then on it turns without being dragged, until Escape
    // gives it back, which also pauses. Where the browser does not allow that, dragging turns.
    const locked = () => document.pointerLockElement === cv;
    const lock = () => { try { void Promise.resolve(cv.requestPointerLock() as unknown).catch(() => {}); } catch { /* dragging turns */ } };
    let had = false;
    const lockChange = () => { if (locked()) had = true; else if (had) { had = false; press.current.mouse = false; held(false); pause(true); } };
    // Until the browser says that the mouse is taken in, a move is its own jump to the middle, not the hand's.
    const turned = (e: MouseEvent) => { const g = game.current; if (had && locked() && g && !paused.current && g.phase === 'play') turnBy(g, e.movementX * 0.0032); };
    document.addEventListener('pointerlockchange', lockChange); cv.addEventListener('mousemove', turned);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // On the picture: dragging turns. The mouse also shoots while its left or right button is down; a
    // finger shoots once with a short tap. The first touch of a waiting level or a pause only starts it.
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
      // A click is one shot even when it is over, or the browser takes the mouse in, before the next step of the game.
      if (mouse && !woke) press.current.mouse = press.current.tap = true;
      held(true); cv.focus();
      if (mouse && !locked()) lock();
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
      if (!locked() && !paused.current && g.phase === 'play') turnBy(g, by / Math.max(1, cv.clientWidth) * 2.6);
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
      cv.removeEventListener('wheel', wheel); document.removeEventListener('pointerlockchange', lockChange); cv.removeEventListener('mousemove', turned); if (locked()) document.exitPointerLock();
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
  // The button shoots as long as its finger is on it.
  const fireOff = () => { if (press.current.pad) { press.current.pad = false; held(false); } };
  const onFire = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } press.current.pad = true; held(true); },
    onPointerUp: fireOff, onPointerCancel: fireOff, onLostPointerCapture: fireOff,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const over = hud?.phase === 'over';
  const name = hud ? (map ?? LEVELS[hud.level - 1]).name : '';
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? (hud.won ? 'The mine is quiet. You are out.' : 'No life left.') : hud.paused ? 'Paused.' : hud.phase === 'ready' ? 'Find the way out. Coloured doors want their key.' : `Shot ${hud.kills} of ${hud.foes}, secrets ${hud.secrets} of ${hud.hidden}. ${WEAPONS[hud.weapon].name} in hand.`;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal gside cellars" onClick={(e) => e.stopPropagation()} data-cellars={hud ? (hud.paused ? 'paused' : hud.phase) : ''} data-level={hud?.level ?? ''} data-lives={hud?.lives ?? ''} data-won={hud?.won ? '' : undefined} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="cellars" duel={!!duel} fame={!map} counted={!map} coins={!map} title={duel ? 'Boom challenge' : map ? map.name : 'Boom'} about={<>{duel ? 'A challenge: everyone in the chat goes through the same six levels from the first one. You have one try; your score goes into the chat, end-to-end encrypted.' : 'A first-person shooter with blood and monsters, for players from 16. W A S D or the arrow keys walk, the mouse turns and shoots (Escape gives the mouse back), Space shoots too, 1 to 5 or the wheel change the weapon. Walk into doors, lifts and switches to use them. Kills, gold, secrets and a fast way out bring points. The game and your best score stay on this device, so it works with no connection too.'}</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="mztop gstats">
              <div className="mznum gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && !map && <div className="mznum gstat"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="mznum gstat"><span className="small muted">Level</span><b data-level>{map ? '1/1' : `${hud.level}/${LEVELS.length}`}</b></div>
              <div className="mznum gstat"><span className="small muted">Health</span><b data-health>{hud.health}</b></div>
              <span className="grow" />
              <div className="mzlives glives" role="img" aria-label={`Lives: ${hud.lives}`}>{Array.from({ length: MAX_LIVES }, (_, i) => <i key={i} className={i < hud.lives ? 'on' : ''} />)}</div>
            </div>
            <div className="clarea" ref={area}>
              <div className="garea"><div className="clfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Boom, level ${hud.level}: ${name}. Health ${hud.health}, score ${hud.score}.`} />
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
                <button name="cl-next" className="secondary" aria-label={`Change weapon, now ${WEAPONS[hud.weapon].name}`} disabled={over} onPointerDown={() => take('next')} onContextMenu={(e) => e.preventDefault()}><Icon d={I.clNext} /></button>
                <button name="cl-fire" className="secondary" aria-label="Shoot" disabled={over} {...onFire}><Icon d={I.clSpark} /></button>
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
                  <button name="cl-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && !map && <button name="cl-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}{onEditor && !map && <button name="cl-editor" className="secondary" onClick={onEditor}><Lbl d={EDIT}>Map editor</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Cellars = withRules('cellars', CellarsGame);
