// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest, fameDone } from '../lib/fame';
import { COIN, DOOR, FLAG, H, HEART, LEVELS, MAX_LIVES, PLANK, PLANK_TIME, ROOF, ROWS, SH, SPIKE, SW, TOP, VIEW, begin, gameFrom, kept, loadRooftops, newGame, nothing, run, saveRooftops, setInput, type Game } from '../lib/games/rooftops';
import type { DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { alpha, ball, darker, ground, halo, lighter, readPal, slab, type Pal } from './paint';
import { INK, blink, eye, face, oddball, toonBall, toonBox } from './cast';

/** Our own colours for what stands on the roofs. They are mid tones, so they show on a dark and on a light sky. */
const GOLD = '#c8860f', RED = '#d0604e', WOOD = '#b07a3c', SWEEPER = '#7d6be0', SKIN = '#eebf8f', DARK = '#1c2530';
interface Hud { score: number; best: number; level: number; lives: number; coins: number; coinsAll: number; phase: Game['phase']; paused: boolean; note: string; won: boolean }
/** A number from two whole numbers that looks like chance but is always the same: which windows are lit, how high a far house is. */
const mix = (a: number, b: number) => { let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

/**
 * Rooftops, the run-and-jump game for one player (rules, levels and storage in lib/games/rooftops.ts). On a
 * computer you run with the arrow keys or A and D and jump with Space, the up arrow or W; on a phone there are
 * three buttons under the field. Nothing leaves the device, so it also works with no connection.
 */
export function Rooftops({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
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
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0, cam = -1, stride = 0;
    let col: Pal = readPal(cv);
    const readColours = () => { col = readPal(cv); };
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * (ROWS - TOP) / VIEW); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    // Everything is drawn in cells. The picture follows the runner, a little ahead of where it looks.
    const draw = (g: Game, now: number, dt: number) => {
      const k = cv.width / VIEW;
      const want = Math.max(0, Math.min(g.w - VIEW, g.x - VIEW / 2 + g.face * 1.5));
      cam = cam < 0 || Math.abs(want - cam) > VIEW ? want : cam + (want - cam) * Math.min(1, dt * 5);
      c.setTransform(k, 0, 0, k, 0, 0);
      c.globalAlpha = 1; c.lineJoin = 'round'; c.lineCap = 'round';
      // The evening sky: warm light along the horizon, the low sun, and two rows of far houses that pass more
      // slowly than the roofs in front.
      ground(c, VIEW, ROWS, col);
      const dusk = c.createLinearGradient(0, ROWS * 0.25, 0, ROWS - TOP); dusk.addColorStop(0, alpha(col.game, 0)); dusk.addColorStop(1, alpha(col.game, col.dark ? 0.42 : 0.3));
      c.fillStyle = dusk; c.fillRect(0, 0, VIEW, ROWS);
      halo(c, VIEW * 0.76, 1.9, 3.6, GOLD, col.dark ? 0.3 : 0.4);
      c.globalAlpha = col.dark ? 0.8 : 0.92; toonBall(c, VIEW * 0.76, 1.9, 1.05, GOLD, darker(GOLD, 0.5), 0.07); face(c, VIEW * 0.76, 1.95, 0.8, { shut: true, mood: 'smile' });
      for (const [slow, wide, faint, low] of [[0.25, 2.6, 0.13, 3], [0.5, 1.9, 0.2, 1.5]] as const) {
        c.globalAlpha = faint; c.fillStyle = col.muted;
        const off = cam * slow;
        for (let i = Math.floor(off / wide) - 1; (i - 1) * wide - off < VIEW; i++) {
          const h = low + (mix(i, slow * 100) % 30) / 10, x = i * wide - off, w = wide * (0.7 + (mix(i, 7) % 3) / 10);
          c.fillRect(x, ROWS - TOP - h, w, h);
          if (mix(i, 3) % 3 === 0) c.fillRect(x + w * 0.3, ROWS - TOP - h - 0.35, w * 0.4, 0.35);
        }
      }
      c.globalAlpha = 1;
      c.translate(-cam, -TOP);
      const c0 = Math.max(0, Math.floor(cam)), c1 = Math.min(g.w - 1, Math.ceil(cam + VIEW));
      const at = (x: number, y: number) => (x < 0 || x >= g.w || y < 0 || y >= ROWS ? 0 : g.cells[y * g.w + x]);
      // The houses: walls with windows, and a light edge where a roof is open to the sky.
      c.beginPath();
      for (let y = 0; y < ROWS; y++) for (let x = c0; x <= c1; x++) if (at(x, y) === ROOF) c.rect(x, y, 1.02, 1.02);
      c.fillStyle = col.bg; c.fill();
      c.globalAlpha = 0.42; c.fillStyle = col.muted; c.fill(); c.globalAlpha = 1;
      for (let y = 0; y < ROWS; y++) for (let x = c0; x <= c1; x++) {
        if (at(x, y) !== ROOF) continue;
        if (at(x, y - 1) === ROOF && at(x - 1, y) === ROOF && at(x + 1, y) === ROOF) {
          const m = mix(x, y) % 5;
          if (m < 2) { if (!m) halo(c, x + 0.5, y + 0.47, 0.75, GOLD, 0.22); c.globalAlpha = m ? 0.3 : 0.85; c.fillStyle = m ? col.bg : GOLD; c.beginPath(); c.roundRect(x + 0.3, y + 0.2, 0.4, 0.55, 0.05); c.fill(); c.globalAlpha = 1; }
        }
      }
      // The roof's edge: a strip of tiles in the game's own colour with a light line on top.
      const tiles = col.dark ? lighter(col.game, 0.25) : darker(col.game, 0.1);
      for (let y = 0; y < ROWS; y++) for (let x = c0; x <= c1; x++) if (at(x, y) === ROOF && at(x, y - 1) !== ROOF) { const l = at(x - 1, y) === ROOF ? 0 : 0.1, r = at(x + 1, y) === ROOF ? 0 : 0.1; c.fillStyle = tiles; c.fillRect(x - l, y, 1.02 + l + r, 0.24); c.fillStyle = alpha(col.text, 0.85); c.fillRect(x - l, y, 1.02 + l + r, 0.06); c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x, y + 0.24, 1.02, 0.1); }
      // What lies and stands on them.
      for (let y = 0; y < ROWS; y++) for (let x = c0; x <= c1; x++) {
        const i = y * g.w + x, v = g.cells[i];
        if (v === PLANK) {
          const left = g.planks[i], shake = left === undefined ? 0 : Math.sin(now / 22 + x) * 0.05;
          c.globalAlpha = left === undefined ? 1 : 0.45 + 0.55 * Math.max(0, left / PLANK_TIME);
          c.fillStyle = WOOD; c.fillRect(x + 0.02, y + shake, 0.96, 0.3);
          c.fillStyle = DARK; c.globalAlpha *= 0.35; c.fillRect(x + 0.14, y + shake + 0.1, 0.08, 0.1); c.fillRect(x + 0.78, y + shake + 0.1, 0.08, 0.1);
          c.globalAlpha = 1;
        } else if (v === SPIKE) {
          c.fillStyle = RED; c.beginPath();
          for (let n = 0; n < 3; n++) { const sx = x + 0.08 + n * 0.28; c.moveTo(sx, y + 1); c.lineTo(sx + 0.14, y + 0.42); c.lineTo(sx + 0.28, y + 1); }
          c.fill();
        } else if (v === COIN) {
          const turn = Math.max(0.25, Math.abs(Math.cos(now / 320 + x * 0.7)));
          halo(c, x + 0.5, y + 0.5, 0.6, GOLD, 0.35);
          c.fillStyle = GOLD; c.beginPath(); c.ellipse(x + 0.5, y + 0.5, 0.24 * turn, 0.24, 0, 0, Math.PI * 2); c.fill();
          c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(x + 0.5 - 0.07 * turn, y + 0.42, 0.06 * turn, 0.09, 0, 0, Math.PI * 2); c.fill();
          c.strokeStyle = col.bg; c.globalAlpha = 0.6; c.lineWidth = 0.045; c.beginPath(); c.ellipse(x + 0.5, y + 0.5, 0.11 * turn, 0.11, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
        } else if (v === HEART) {
          const cx = x + 0.5, cy = y + 0.5 + Math.sin(now / 260) * 0.05;
          c.fillStyle = RED; c.beginPath(); c.moveTo(cx, cy + 0.27); c.bezierCurveTo(cx - 0.5, cy - 0.05, cx - 0.2, cy - 0.42, cx, cy - 0.14); c.bezierCurveTo(cx + 0.2, cy - 0.42, cx + 0.5, cy - 0.05, cx, cy + 0.27); c.fill();
        } else if (v === FLAG) {
          const up = g.flag === i;
          c.strokeStyle = col.text; c.lineWidth = 0.07; c.beginPath(); c.moveTo(x + 0.3, y + 1); c.lineTo(x + 0.3, y + 0.05); c.stroke();
          c.fillStyle = up ? col.accent : col.muted; c.beginPath(); c.moveTo(x + 0.34, y + 0.08); c.lineTo(x + 0.92, y + 0.26 + (up ? Math.sin(now / 200) * 0.03 : 0)); c.lineTo(x + 0.34, y + 0.46); c.closePath(); c.fill();
        } else if (v === DOOR) {
          c.beginPath(); c.moveTo(x + 0.1, y + 1); c.lineTo(x + 0.1, y + 0.4); c.arc(x + 0.5, y + 0.4, 0.4, Math.PI, 0); c.lineTo(x + 0.9, y + 1); c.closePath();
          c.fillStyle = col.accent; c.globalAlpha = 0.3; c.fill(); c.globalAlpha = 1;
          c.strokeStyle = col.accent; c.lineWidth = 0.09; c.stroke();
          c.fillStyle = GOLD; c.beginPath(); c.arc(x + 0.7, y + 0.62, 0.06, 0, Math.PI * 2); c.fill();
        }
      }
      // The sweepers: small machines on two wheels with one eye.
      for (const s of g.sweepers) {
        if (!s.alive || s.x < cam - 1 || s.x > cam + VIEW + 1) continue;
        const sink = INK(col);
        c.strokeStyle = sink; c.lineWidth = 0.06; c.beginPath(); c.moveTo(s.x, s.y - SH); c.lineTo(s.x - s.dir * 0.1, s.y - SH - 0.2); c.stroke();
        c.fillStyle = '#f2c230'; c.beginPath(); c.arc(s.x - s.dir * 0.1, s.y - SH - 0.22, 0.07, 0, Math.PI * 2); c.fill(); c.stroke();
        toonBox(c, s.x - SW, s.y - SH, SW * 2, SH - 0.12, 0.18, SWEEPER, sink, 0.055);
        c.fillStyle = sink; for (const e of [-1, 1]) { c.beginPath(); c.arc(s.x + e * 0.2, s.y - 0.1, 0.11, 0, Math.PI * 2); c.fill(); }
        // One big cross eye under a brow.
        eye(c, s.x + s.dir * 0.1, s.y - SH * 0.6, 0.17, s.dir, 0.2, blink(now / 1000, s.x));
        c.strokeStyle = sink; c.lineWidth = 0.06; c.beginPath(); c.moveTo(s.x + s.dir * 0.1 - s.dir * 0.2, s.y - SH * 0.6 - 0.24); c.lineTo(s.x + s.dir * 0.1 + s.dir * 0.2, s.y - SH * 0.6 - 0.13); c.stroke();
      }
      // The runner: body in the skin's own colour, a red scarf that flies behind.
      if (g.phase !== 'over' || g.won) {
        const x = g.x, y = g.y, f = g.face, moving = Math.abs(g.vx) > 0.4;
        if (g.ground && moving && g.phase === 'play') stride += dt * Math.abs(g.vx) * 2.6;
        const swing = !g.ground ? 0.16 : moving ? Math.sin(stride) * 0.2 : 0;
        // The runner is an oddball of the town, in the skin's own colour.
        void swing;
        oddball(c, x, y, H * 0.92, 5, col.accent, { t: now / 1000, dir: f, ly: g.ground ? 0 : g.vy < 0 ? -0.6 : 0.6, air: !g.ground, walk: g.ground && moving ? stride / (Math.PI * 2) : undefined, mood: g.ground ? 'smile' : 'oh' });
        const wave = Math.sin(now / 90) * 0.05, back = -f * (0.3 + Math.min(0.25, Math.abs(g.vx) * 0.05));
        c.strokeStyle = RED; c.lineWidth = 0.1;
        c.beginPath(); c.moveTo(x - 0.17, y - 0.66); c.lineTo(x + 0.17, y - 0.66); c.stroke();
        c.lineWidth = 0.08; c.beginPath(); c.moveTo(x - f * 0.15, y - 0.66); c.quadraticCurveTo(x + back * 0.6, y - 0.72 + wave, x + back, y - 0.6 - wave + Math.max(-0.2, Math.min(0.2, -g.vy * 0.012))); c.stroke();
      }
    };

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
      draw(g, t, dt);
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
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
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
        <GameHead game="rooftops" duel={!!duel} title={duel ? 'Rooftops challenge' : 'Rooftops'} about={<>{duel ? 'A challenge: everyone in the chat runs the same five levels from the first roof. You have one try; your score goes into the chat, end-to-end encrypted.' : 'Arrow keys or A and D run, Space jumps: the longer you hold, the higher. Coins, switched-off sweepers and a fast run bring points. The game and your best score stay on this device; nothing is sent, so it works with no connection too.'}</>} onClose={onClose} />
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
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Rooftops, level ${hud.level}: ${name}. Score ${hud.score}.`} />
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
