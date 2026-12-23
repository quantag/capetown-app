// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { BRICK, BRUTE, DOOR, HEALTH, KINDS, LEVELS, MAX_LIVES, SPITTER, STONE, begin, cast, gameFrom, hit, kept, loadCellars, newGame, nothing, run, saveCellars, setInput, turnBy, type Game } from '../lib/games/cellars';
import type { DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { I, Icon } from './icons';

/** Our own colours for the walls and for what lives in the cellars. They are mid tones, so they show in a dark and in a light skin. */
const WALLS: Record<number, string> = { [STONE]: '#6f7f93', [BRICK]: '#a8644a', [DOOR]: '#9a6a33' };
const GOLD = '#d39a1c', RED = '#d0604e', DARK = '#1c2530', WOOD = '#8a5a2b', GREEN = '#5fae4e', PURPLE = '#8a63d2', ORANGE = '#d9822b';
/** How wide the picture looks: half the width of the view at one cell's distance. */
const PLANE = 0.66;
/** Shades of a wall from near to far, and how many cells one shade covers. */
const SHADES = 24, SHADE_STEP = 0.5;
interface Hud { score: number; best: number; level: number; lives: number; health: number; left: number; key: boolean; phase: Game['phase']; paused: boolean; note: string; won: boolean }
type Rgb = [number, number, number];
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: Rgb) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

/**
 * Cellars, the small first-person game for one player (rules, levels and storage in lib/games/cellars.ts).
 * The picture is drawn column by column from the level's grid: for every column one look from your place to
 * the first wall; the nearer the wall, the taller it is drawn. What stands in the cellars is drawn over that,
 * hidden where a wall is nearer. On a computer you walk with W A S D or the arrow keys and send sparks with
 * Space or the mouse; on a phone there is a stick for one thumb and a button for the other. Nothing leaves
 * the device, so it also works with no connection.
 */
export function Cellars({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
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
    const c = cv.getContext('2d', { alpha: false }); if (!c) return;
    let raf = 0, last = 0, carry = 0;
    let col = { bg: '#000', text: '#fff', accent: '#2f9e8f', muted: '#888' };
    // The wall colours for every shade, counted once for a skin: far walls fade into the skin's background.
    let shades: Record<number, string[][]> = {}, lines: Record<number, string[][]> = {};
    let sky: CanvasGradient | null = null, floor: CanvasGradient | null = null, skyFor = 0;
    const rgb = (v: string): Rgb => { c.fillStyle = '#000'; c.fillStyle = v; const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(c.fillStyle)); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0]; };
    const readColours = () => {
      const s = getComputedStyle(cv), v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
      col = { bg: v('--bg', col.bg), text: v('--text', col.text), accent: v('--accent', col.accent), muted: v('--muted', col.muted) };
      const fog = rgb(col.bg);
      shades = {}; lines = {};
      for (const kind of [STONE, BRICK, DOOR]) {
        const base = rgb(WALLS[kind]);
        shades[kind] = [0, 1].map((side) => Array.from({ length: SHADES }, (_, n) => css(blend(blend(base, [0, 0, 0], side ? 0.2 : 0), fog, Math.min(0.8, n * SHADE_STEP / 17)))));
        lines[kind] = [0, 1].map((side) => Array.from({ length: SHADES }, (_, n) => css(blend(blend(base, [0, 0, 0], side ? 0.45 : 0.3), fog, Math.min(0.8, n * SHADE_STEP / 17)))));
      }
      skyFor = 0;
    };
    readColours();
    const themed = new MutationObserver(readColours);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // The picture is drawn at the screen's own sharpness, but never wider than a phone can fill smoothly.
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; skyFor = 0; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const look = hit();
    let depth = new Float32Array(0);
    // Which walls have been seen, for the small map; it starts empty with every level and every new life.
    let seen = new Uint8Array(0), seenOf: number[] | null = null;

    // The figures. Each is drawn in cells: 0, 0 is the spot on the floor it stands on, up is minus.
    const eye = (x: number, y: number, r: number, lx: number) => {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = DARK; c.beginPath(); c.arc(x + lx * r * 0.35, y + r * 0.1, r * 0.5, 0, Math.PI * 2); c.fill();
    };
    const shadow = (r: number) => { c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(0, 0, r, r * 0.22, 0, 0, Math.PI * 2); c.fill(); };
    const blob = (r: number, h: number, colour: string) => { c.fillStyle = colour; c.beginPath(); c.moveTo(-r, 0); c.bezierCurveTo(-r * 1.25, -h * 1.33, r * 1.25, -h * 1.33, r, 0); c.closePath(); c.fill(); };
    const figure = (kind: number, t: number, lit: boolean, wait: number) => {
      const beat = Math.sin(t * 5);
      if (kind === SPITTER) {
        // A tall one with one eye and a round mouth, which opens before it spits.
        shadow(0.3);
        c.fillStyle = lit ? '#fff' : PURPLE; c.beginPath(); c.roundRect(-0.17, -0.5, 0.34, 0.5, 0.1); c.fill();
        c.beginPath(); c.arc(0, -0.56 + beat * 0.01, 0.26, 0, Math.PI * 2); c.fill();
        eye(0, -0.63 + beat * 0.01, 0.11, 0);
        c.fillStyle = DARK; c.beginPath(); c.arc(0, -0.42, wait < 0.4 ? 0.09 : 0.045, 0, Math.PI * 2); c.fill();
        c.fillStyle = lit ? '#fff' : PURPLE; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 0.22, -0.78, 0.05, 0, Math.PI * 2); c.fill(); }
      } else if (kind === BRUTE) {
        // A big one with a frown and two teeth.
        const r = 0.42 - beat * 0.02, h = 0.8 + beat * 0.04;
        shadow(0.46); blob(r, h, lit ? '#fff' : ORANGE);
        eye(-0.15, -0.5, 0.075, 0.6); eye(0.15, -0.5, 0.075, -0.6);
        c.strokeStyle = DARK; c.lineWidth = 0.045; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-0.27, -0.66); c.lineTo(-0.07, -0.58); c.moveTo(0.27, -0.66); c.lineTo(0.07, -0.58); c.stroke();
        c.beginPath(); c.moveTo(-0.17, -0.27); c.quadraticCurveTo(0, -0.34, 0.17, -0.27); c.stroke();
        c.fillStyle = '#fff'; c.fillRect(-0.1, -0.3, 0.055, 0.075); c.fillRect(0.045, -0.3, 0.055, 0.075);
      } else {
        // A small round one that wobbles.
        const r = 0.3 - beat * 0.02, h = 0.46 + beat * 0.04;
        shadow(0.32); blob(r, h, lit ? '#fff' : GREEN);
        c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(-0.1, -h * 0.72, 0.07, 0.035, -0.5, 0, Math.PI * 2); c.fill();
        eye(-0.09, -h * 0.5, 0.06, 0.3); eye(0.09, -h * 0.5, 0.06, -0.3);
        c.strokeStyle = DARK; c.lineWidth = 0.03; c.lineCap = 'round'; c.beginPath(); c.arc(0, -h * 0.3, 0.05, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      }
    };
    const thing = (kind: string, t: number) => {
      const up = -0.32 + Math.sin(t * 3) * 0.03;
      if (kind === 'exit') {
        // The way down: an arch with steps, lit in the skin's own colour.
        c.fillStyle = col.accent; c.globalAlpha *= 0.3; c.beginPath(); c.arc(0, -0.5, 0.52, 0, Math.PI * 2); c.fill(); c.globalAlpha /= 0.3;
        c.beginPath(); c.moveTo(-0.33, 0); c.lineTo(-0.33, -0.5); c.arc(0, -0.5, 0.33, Math.PI, 0); c.lineTo(0.33, 0); c.closePath();
        c.fillStyle = DARK; c.fill(); c.strokeStyle = col.accent; c.lineWidth = 0.07; c.lineJoin = 'round'; c.stroke();
        c.lineWidth = 0.045; c.beginPath(); for (let n = 0; n < 3; n++) { const w = 0.24 - n * 0.06, y = -0.08 - n * 0.14; c.moveTo(-w, y); c.lineTo(w, y); } c.stroke();
        return;
      }
      shadow(0.16);
      if (kind === 'key') {
        c.strokeStyle = GOLD; c.lineWidth = 0.055; c.lineCap = 'round';
        c.beginPath(); c.arc(-0.11, up, 0.075, 0, Math.PI * 2); c.moveTo(-0.035, up); c.lineTo(0.2, up); c.moveTo(0.1, up); c.lineTo(0.1, up + 0.08); c.moveTo(0.18, up); c.lineTo(0.18, up + 0.08); c.stroke();
      } else if (kind === 'heart') {
        const y = up + 0.02;
        c.fillStyle = RED; c.beginPath(); c.moveTo(0, y + 0.15); c.bezierCurveTo(-0.28, y - 0.03, -0.11, y - 0.24, 0, y - 0.08); c.bezierCurveTo(0.11, y - 0.24, 0.28, y - 0.03, 0, y + 0.15); c.fill();
      } else if (kind === 'gem') {
        c.fillStyle = col.accent; c.beginPath(); c.moveTo(0, up - 0.14); c.lineTo(0.11, up); c.lineTo(0, up + 0.14); c.lineTo(-0.11, up); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.moveTo(0, up - 0.14); c.lineTo(0.11, up); c.lineTo(0, up); c.closePath(); c.fill();
      } else {
        c.fillStyle = PURPLE; c.beginPath(); c.arc(0, -0.42, 0.09, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.arc(-0.03, -0.45, 0.03, 0, Math.PI * 2); c.fill();
      }
    };

    interface Seen { x: number; y: number; d: number; half: number; kind: number | string; lit: boolean; wait: number; dying: number; n: number }
    const draw = (g: Game, now: number) => {
      const W = cv.width, H = cv.height, mid = H / 2, t = now / 1000;
      const cols = Math.max(40, Math.min(640, Math.ceil(W / 2))), cw = W / cols, tall = W / 2 / PLANE;
      if (depth.length !== cols) depth = new Float32Array(cols);
      if (seenOf !== g.cells || seen.length !== g.cells.length) { seen = new Uint8Array(g.cells.length); seenOf = g.cells; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
      if (skyFor !== H || !sky || !floor) {
        const fog = rgb(col.bg), far = rgb(col.muted);
        sky = c.createLinearGradient(0, 0, 0, mid); sky.addColorStop(0, css(blend(fog, far, 0.42))); sky.addColorStop(1, css(blend(fog, far, 0.06)));
        floor = c.createLinearGradient(0, mid, 0, H); floor.addColorStop(0, css(blend(fog, far, 0.08))); floor.addColorStop(1, css(blend(fog, far, 0.62)));
        skyFor = H;
      }
      c.fillStyle = sky; c.fillRect(0, 0, W, mid);
      c.fillStyle = floor; c.fillRect(0, mid, W, H - mid);

      // The walls, column by column.
      const dx = Math.cos(g.a), dy = Math.sin(g.a), px = -dy * PLANE, py = dx * PLANE;
      for (let i = 0; i < cols; i++) {
        const cam = 2 * (i + 0.5) / cols - 1;
        cast(g, g.x, g.y, dx + px * cam, dy + py * cam, look);
        const d = Math.max(0.05, look.dist); depth[i] = d;
        if (look.cell < 0) continue;
        seen[look.cell] = 1;
        const high = tall / d, top = mid - high / 2, x = Math.floor(i * cw), wide = Math.floor((i + 1) * cw) - x;
        const shade = Math.min(SHADES - 1, Math.floor(d / SHADE_STEP)), kind = look.kind;
        c.fillStyle = shades[kind][look.side][shade]; c.fillRect(x, top, wide, high);
        if (high < 18) continue;
        c.fillStyle = lines[kind][look.side][shade];
        if (kind === DOOR) {
          // Planks, a frame, and a lock plate.
          const u = look.u, plank = (u * 4) % 1;
          if (u < 0.07 || u > 0.93 || plank < 0.07) c.fillRect(x, top, wide, high);
          c.fillRect(x, top, wide, high * 0.05);
          if (u > 0.74 && u < 0.88) { c.fillStyle = GOLD; c.globalAlpha = 1 - Math.min(0.8, d / 12); c.fillRect(x, top + high * 0.46, wide, high * 0.13); c.globalAlpha = 1; }
          continue;
        }
        // Stones in two rows, bricks in four; the joints of one row sit over the middle of the next.
        const rows = kind === BRICK ? 4 : 2, across = (look.u * rows / 2) % 1, line = Math.max(1, high * 0.022);
        for (let r = 1; r < rows; r++) c.fillRect(x, top + high * r / rows - line / 2, wide, line);
        const joint = 0.035 * rows;
        if (across < joint) for (let r = 0; r < rows; r += 2) c.fillRect(x, top + high * r / rows, wide, high / rows);
        else if (across > 0.5 && across < 0.5 + joint) for (let r = 1; r < rows; r += 2) c.fillRect(x, top + high * r / rows, wide, high / rows);
      }

      // What stands and lies in the cellars: from far to near, and only where no wall is in front.
      const list: Seen[] = [];
      const put = (x: number, y: number, half: number, kind: number | string, lit = false, wait = 9, dying = 0, n = 0) => {
        const rx = x - g.x, ry = y - g.y, ahead = rx * dx + ry * dy;
        if (ahead < 0.12) return;
        list.push({ x: (rx * -dy + ry * dx) / PLANE / ahead, y: 0, d: ahead, half, kind, lit, wait, dying, n });
      };
      put(g.exit.x, g.exit.y, 0.55, 'exit');
      for (const i of g.items) if (!i.taken) put(i.x, i.y, 0.3, i.kind);
      g.monsters.forEach((m, n) => { if (!m.dead) put(m.x, m.y, KINDS[m.kind].r + 0.2, m.kind, m.hurt > 0, m.wait, m.dying, n); });
      for (const s of g.spits) put(s.x, s.y, 0.12, 'spit');
      list.sort((a, b) => b.d - a.d);
      for (const s of list) {
        const unit = tall / s.d, sx = W / 2 * (1 + s.x), x0 = Math.max(0, Math.floor((sx - s.half * unit) / cw)), x1 = Math.min(cols - 1, Math.floor((sx + s.half * unit) / cw));
        if (x1 < x0) continue;
        c.save(); c.beginPath();
        let open = -1, any = false;
        for (let i = x0; i <= x1 + 1; i++) {
          const free = i <= x1 && depth[i] > s.d;
          if (free && open < 0) open = i;
          if (!free && open >= 0) { c.rect(Math.floor(open * cw), 0, Math.floor(i * cw) - Math.floor(open * cw), H); open = -1; any = true; }
        }
        if (!any) { c.restore(); continue; }
        c.clip();
        c.translate(sx, mid + unit / 2); c.scale(unit, unit);
        c.globalAlpha = 1 - Math.max(0, Math.min(0.6, (s.d - 6) / 16));
        if (typeof s.kind === 'string') thing(s.kind, t);
        else if (s.dying > 0) {
          // Popped: it swells, fades, and leaves a few bubbles.
          const gone = 1 - s.dying / 0.4;
          c.globalAlpha *= 1 - gone; c.save(); c.scale(1 + gone * 0.5, 1 + gone * 0.5); figure(s.kind, t + s.n, true, 9); c.restore();
          c.fillStyle = '#fff'; for (let b = 0; b < 6; b++) { const a = b * 1.05 + s.n; c.beginPath(); c.arc(Math.cos(a) * gone * 0.5, -0.35 + Math.sin(a) * gone * 0.4, 0.04, 0, Math.PI * 2); c.fill(); }
        } else figure(s.kind, t + s.n * 1.7, s.lit, s.wait);
        c.restore();
      }
      c.globalAlpha = 1;

      // Your own hand: the wand, its spark, and the mark in the middle.
      const sway = Math.sin(g.walked * 5) * H * 0.012, dip = Math.abs(Math.cos(g.walked * 5)) * H * 0.012, kick = g.flash > 0 ? H * 0.02 : 0;
      const tipX = W * 0.6 + sway, tipY = H * 0.74 + dip + kick;
      c.lineCap = 'round';
      c.strokeStyle = DARK; c.lineWidth = H * 0.062; c.beginPath(); c.moveTo(W * 0.7 + sway, H * 1.06); c.lineTo(tipX, tipY); c.stroke();
      c.strokeStyle = WOOD; c.lineWidth = H * 0.045; c.beginPath(); c.moveTo(W * 0.7 + sway, H * 1.06); c.lineTo(tipX, tipY); c.stroke();
      c.fillStyle = GOLD; c.beginPath(); c.arc(tipX, tipY, H * 0.03, 0, Math.PI * 2); c.fill();
      if (g.flash > 0) {
        const f = g.flash / 0.12;
        c.globalAlpha = f; c.strokeStyle = '#fff3c4'; c.lineWidth = H * 0.012;
        c.beginPath(); c.moveTo(tipX, tipY);
        for (let n = 1; n <= 4; n++) { const k = n / 4, j = n < 4 ? Math.sin(now / 9 + n * 2.3) * H * 0.02 : 0; c.lineTo(tipX + (W / 2 - tipX) * k + j, tipY + (mid - tipY) * k - j); }
        c.stroke();
        c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(tipX, tipY, H * 0.055, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(W / 2, mid, H * 0.02, 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
      }
      c.strokeStyle = col.text; c.globalAlpha = 0.75; c.lineWidth = Math.max(1, H * 0.005); c.beginPath(); c.arc(W / 2, mid, H * 0.012, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;

      // Health along the bottom, the key when you have it, and a small map of the walls seen so far.
      const u = H / 100, bx = u * 3, by = H - u * 6, bw = W * 0.26;
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.roundRect(bx, by, bw, u * 3, u * 1.5); c.fill();
      if (g.health > 0) { c.fillStyle = g.health > 30 ? GREEN : RED; c.beginPath(); c.roundRect(bx, by, Math.max(u * 3, bw * g.health / HEALTH), u * 3, u * 1.5); c.fill(); }
      if (g.key) { c.save(); c.translate(bx + bw + u * 7, by + u * 16); c.scale(u * 28, u * 28); c.strokeStyle = GOLD; c.lineWidth = 0.055; c.lineCap = 'round'; c.beginPath(); c.arc(-0.11, -0.52, 0.075, 0, Math.PI * 2); c.moveTo(-0.035, -0.52); c.lineTo(0.2, -0.52); c.moveTo(0.1, -0.52); c.lineTo(0.1, -0.44); c.moveTo(0.18, -0.52); c.lineTo(0.18, -0.44); c.stroke(); c.restore(); }
      const cell = Math.max(2, Math.floor(H * 0.3 / Math.max(g.w, g.h))), mx = W - g.w * cell - u * 2, my = u * 2;
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(mx - 2, my - 2, g.w * cell + 4, g.h * cell + 4);
      for (let i = 0; i < seen.length; i++) {
        if (!seen[i] || !g.cells[i]) continue;
        c.fillStyle = g.cells[i] === DOOR ? GOLD : 'rgba(255,255,255,0.6)';
        c.fillRect(mx + (i % g.w) * cell, my + Math.floor(i / g.w) * cell, cell, cell);
      }
      c.fillStyle = col.accent; c.beginPath(); c.arc(mx + g.x * cell, my + g.y * cell, cell * 0.8, 0, Math.PI * 2); c.fill();
      c.strokeStyle = col.accent; c.lineWidth = Math.max(1, cell * 0.5); c.beginPath(); c.moveTo(mx + g.x * cell, my + g.y * cell); c.lineTo(mx + (g.x + dx * 1.6) * cell, my + (g.y + dy * 1.6) * cell); c.stroke();
      // Being hurt shows as a red edge for a moment.
      if (g.hit > 0) { c.globalAlpha = Math.min(0.45, g.hit); c.strokeStyle = RED; c.lineWidth = H * 0.12; c.strokeRect(0, 0, W, H); c.globalAlpha = 1; }
    };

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
    const which = (e: KeyboardEvent) => ({ ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', a: 'left', d: 'right', ArrowLeft: 'tl', q: 'tl', ArrowRight: 'tr', e: 'tr', ' ': 'fire', f: 'fire' } as Record<string, Key>)[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = which(e);
      if (k && !(e.key === ' ' && t?.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) { keys.current[k] = true; held(true); } return; }
      if (t?.tagName === 'BUTTON' || e.repeat) return;
      if (e.key.toLowerCase() === 'p') { e.preventDefault(); pause(!paused.current); }
    };
    const onUp = (e: KeyboardEvent) => { const k = which(e); if (k && keys.current[k]) { keys.current[k] = false; held(false); } };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown); window.addEventListener('keyup', onUp);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // On the picture: dragging turns. The mouse also sends sparks while its button is down; a finger sends
    // one with a short tap. The first touch of a waiting level or a pause only starts it.
    let drag: { id: number; x: number; moved: number; at: number; mouse: boolean; woke: boolean } | null = null;
    const down = (e: PointerEvent) => {
      const g = game.current; if (!g || g.phase === 'over' || drag) return;
      const woke = paused.current || g.phase === 'ready', mouse = e.pointerType === 'mouse';
      if (mouse && e.button !== 0) return;
      try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      drag = { id: e.pointerId, x: e.clientX, moved: 0, at: e.timeStamp, mouse, woke };
      if (mouse && !woke) press.current.mouse = true;
      held(true); cv.focus();
    };
    const move = (e: PointerEvent) => {
      const g = game.current; if (!drag || drag.id !== e.pointerId || !g) return;
      const by = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(by);
      if (!paused.current && g.phase === 'play') turnBy(g, by / Math.max(1, cv.clientWidth) * 2.6);
    };
    const up = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.mouse) press.current.mouse = false;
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
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
      el.removeEventListener('contextmenu', menu);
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
        <GameHead game="cellars" title={duel ? 'Cellars challenge' : 'Cellars'} about={<>{duel ? 'A challenge: everyone in the chat walks the same four cellars from the first one. You have one try; your score goes into the chat, end-to-end encrypted.' : 'W and S or the arrow keys walk, A and D step sideways, the left and right arrows or the mouse turn, Space or a click sends a spark. Popped slimes, gems and a fast way through bring points. The game and your best score stay on this device; nothing is sent, so it works with no connection too.'}</>} onClose={onClose} />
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
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Cellars, level ${hud.level}: ${name}. Health ${hud.health}, score ${hud.score}.`} />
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
                  <button name="cl-pause" className="secondary" disabled={over || (hud.phase !== 'play' && !hud.paused)} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? 'Go on' : 'Pause'}</Lbl></button>{onChallenge && <button name="cl-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.cup}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
