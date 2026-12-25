// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameBest } from '../lib/fame';
import { BANDS, LEVELS, MAX_SECS, cornered, crateAt, doneCount, duelLevel, gameFrom, home, keptFrom, loadCrates, newGame, nextTo, reachable, room, saveCrates, solved, step, undo, wayTo, type CratesState, type Dir, type Game } from '../lib/games/crates';
import { seeded, type DuelRun } from '../lib/games/duel';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { Icon } from './icons';
import { alpha, darker, ground, halo, lighter, mix, readPal, slab, type Pal } from './paint';

/** Our own colours for the deck and what stands on it: the pirate, the chests, the gold. Mid tones, so they show in a dark and in a light skin. */
const WOOD = '#9a5f2e', HOME = '#3f9a5a', STUCK = '#b8463e', GOLD = '#f2bd2c', DECK = '#a9713d', CROSS = '#d8443a', SHIRT = '#d6453d', SKIN = '#f2bf94';
/** One step takes this long (ms); a row of steps (a tap far away, a held key) runs at this pace. */
const PACE = 85;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0];
interface Hud { level: number; steps: number; pushes: number; home: number; count: number; best: number; top: number; solved: boolean; record: boolean; stuck: boolean; secs: number; allDone: boolean }
interface Ask { text: string; yes: string; go: () => void }

/**
 * Crates, the pushing puzzle for one player (rules, levels and storage in lib/games/crates.ts). It is drawn as a
 * cartoon pirate who pushes chests of gold onto the crosses of his map; in the rules they are the worker, the
 * crates and the spots. He walks with swipes or the arrow keys and pushes the chest in front of him; a tap sends him to a place. Nothing
 * leaves the device.
 *
 * As a challenge (`duel`): the challenge's seed picks the level, the same for everyone. The result is the time
 * when every crate stands on a spot, else the number of crates that do.
 */
function CratesGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const st = useRef<CratesState | null>(null);
  const game = useRef<Game | null>(null);
  const todo = useRef<Dir[]>([]);
  const record = useRef(false);
  const secs = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());
  const sent = useRef(false);
  const [done, setDone] = useState(false);

  const show = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (!duel) fameBest('crates', '', doneCount(s));
    setHud({ level: g.lv, steps: g.steps.length, pushes: g.pushes, home: home(g), count: g.crates.length, best: s.best[g.lv], top: reachable(s), solved: solved(g), record: record.current, stuck: cornered(g) >= 0, secs: secs.current, allDone: s.best.every((b) => b > 0) });
  };
  const end = () => {
    const g = game.current; if (!duel || !g || sent.current) return;
    sent.current = true; todo.current = []; setDone(true); setAsk(null);
    duel.finish(solved(g) ? { v: Math.max(1, secs.current), done: true } : { v: home(g) });
    show();
  };
  const keep = () => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (duel) { if (!sent.current) { duel.save({ ...keptFrom(g), secs: secs.current }); duel.live?.(home(g)); } return; }
    s.level = g.lv; s.game = g;
    saving.current = saving.current.then(() => saveCrates(s)).catch(() => {});
  };
  /** After a step or a step back: the numbers, the end of the level, the store. */
  const after = (pushed: boolean) => {
    const g = game.current, s = st.current; if (!g || !s) return;
    if (solved(g)) {
      todo.current = [];
      if (duel) { end(); return; }
      record.current = !s.best[g.lv] || g.steps.length < s.best[g.lv];
      if (record.current) s.best[g.lv] = g.steps.length;
      keep();
    } else if (pushed) keep();
    show();
  };
  const open = (lv: number) => { sfx('start'); todo.current = []; record.current = false; game.current = newGame(lv); setAsk(null); keep(); show(); canvas.current?.focus(); };
  /** Asks first when steps would be lost. */
  const leave = (text: string, yes: string, go: () => void) => { const g = game.current; if (g && g.pushes > 0 && !solved(g)) { todo.current = []; setAsk({ text, yes, go }); } else go(); };
  const back = () => { const g = game.current; if (!g || sent.current || (solved(g) && !!duel)) return; todo.current = []; if (undo(g)) { sfx('undo'); record.current = false; after(true); } };
  const restart = () => { const g = game.current; if (g && !sent.current) leave('Start this level again? Your steps here are dropped.', 'Start again', () => open(g.lv)); };
  const pick = (lv: number) => { const s = st.current, g = game.current; if (!s || !g || duel || lv < 0 || lv > reachable(s) || lv === g.lv) return; leave(`Go to level ${lv + 1}? Your steps here are dropped.`, 'Go', () => open(lv)); };
  /** The next level that is not done yet (after this one, else from the start); -1 when all are done. */
  const nextOpen = () => { const s = st.current, g = game.current; if (!s || !g) return -1; const n = LEVELS.length; for (let i = 1; i <= n; i++) { const lv = (g.lv + i) % n; if (!s.best[lv]) return lv; } return -1; };

  useEffect(() => {
    let live = true;
    const dev = () => { if (import.meta.env.DEV) (window as unknown as { __crates?: unknown }).__crates = { game, todo }; };
    if (duel) {
      const sv = duel.saved as { lv?: unknown; steps?: unknown; secs?: unknown } | undefined;
      const lv = duelLevel(duel.opt, seeded(duel.seed).rnd), old = gameFrom(sv);
      st.current = { level: lv, best: LEVELS.map(() => 0) };
      game.current = old && old.lv === lv ? old : newGame(lv);
      secs.current = old && old.lv === lv && typeof sv?.secs === 'number' && Number.isSafeInteger(sv.secs) && sv.secs >= 0 ? Math.min(sv.secs, MAX_SECS) : 0;
      dev();
      if (solved(game.current)) end(); else show();
      return () => { keep(); };
    }
    loadCrates().then((s) => { if (!live) return; st.current = s; game.current = s.game ?? newGame(s.level); dev(); show(); });
    return () => { live = false; keep(); };
  }, []);

  // The clock of a challenge: runs from the first step to the end, only while the app is on screen.
  useEffect(() => {
    if (!duel) return;
    const t = window.setInterval(() => {
      const g = game.current;
      if (!g || sent.current || (!g.steps && !secs.current) || secs.current >= MAX_SECS || document.visibilityState !== 'visible') return;
      secs.current++;
      if (secs.current % 10 === 0) keep();
      show();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // The room is drawn with the screen; the steps that wait are taken one by one at an even pace.
  useEffect(() => {
    const cv = canvas.current, el = area.current; if (!cv || !el) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, lastStep = 0, lastT = 0;
    let col: Pal = readPal(cv);
    const themed = new MutationObserver(() => { col = readPal(cv); });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fit = () => {
      const g = game.current; if (!g) return;
      const r = room(g.lv), dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.round(w * r.h / r.w);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    };
    const sized = new ResizeObserver(fit); sized.observe(cv);

    // Where things are drawn: they glide to where they stand.
    let shownLv = -1, mx = 0, my = 0;
    let cx: number[] = [], cy: number[] = [];
    const glide = (from: number, to: number, by: number) => (Math.abs(to - from) <= by ? to : from + Math.sign(to - from) * by);
    const draw = (g: Game, dt: number, now: number) => {
      const r = room(g.lv), X = (cell: number) => cell % r.w, Y = (cell: number) => Math.floor(cell / r.w);
      if (shownLv !== g.lv || cx.length !== g.crates.length) { shownLv = g.lv; mx = X(g.me); my = Y(g.me); cx = g.crates.map(X); cy = g.crates.map(Y); fit(); }
      // Fast enough to arrive within one step; a jump of more than two cells (a new level, many steps back) is not drawn as a flight.
      const by = dt * 1000 / PACE * 1.15;
      const to = (from: number, at: number) => (Math.abs(at - from) > 2.5 ? at : glide(from, at, by));
      mx = to(mx, X(g.me)); my = to(my, Y(g.me));
      g.crates.forEach((cell, i) => { cx[i] = to(cx[i], X(cell)); cy[i] = to(cy[i], Y(cell)); });
      const k = cv.width / r.w;
      c.setTransform(k, 0, 0, k, 0, 0);
      ground(c, r.w, r.h, col);
      const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < r.w && y < r.h && !r.wall[y * r.w + x];
      // The floor: the planks of a ship's deck, in a warm wood that follows the skin.
      const plank = mix(col.bg, DECK, col.dark ? 0.34 : 0.42), seam = alpha(darker(plank, 0.55), col.dark ? 0.55 : 0.3);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (isFloor(x, y)) {
        c.fillStyle = (x + y) % 2 ? plank : lighter(plank, col.dark ? 0.05 : 0.1); c.fillRect(x, y, 1, 1);
        c.strokeStyle = seam; c.lineWidth = 0.025; c.lineCap = 'butt';
        c.beginPath(); c.moveTo(x, y + 0.5); c.lineTo(x + 1, y + 0.5); c.moveTo(x, y + 1); c.lineTo(x + 1, y + 1);
        // The planks' ends, set off from row to row, with a nail at each.
        const cut = (x * 7 + y * 3) % 2 ? 0.3 : 0.7;
        c.moveTo(x + cut, y); c.lineTo(x + cut, y + 0.5); c.moveTo(x + 1 - cut, y + 0.5); c.lineTo(x + 1 - cut, y + 1); c.stroke();
        c.fillStyle = seam; c.fillRect(x + cut + 0.05, y + 0.22, 0.04, 0.04); c.fillRect(x + 1 - cut + 0.05, y + 0.72, 0.04, 0.04);
      }
      // The walls: only those that touch the floor, as blocks of stone.
      const brick = mix(mix(col.bg, col.muted, col.dark ? 0.42 : 0.5), col.game, 0.16);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        if (isFloor(x, y)) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (isFloor(x + dx, y + dy)) { near = true; break; }
        if (near) slab(c, x + 0.02, y + 0.02, 0.96, 0.96, 0.1, brick);
      }
      // The spots: a red cross, as on a treasure map, in a ring of dashes that turns slowly.
      for (let cell = 0; cell < r.spot.length; cell++) if (r.spot[cell]) {
        const x = X(cell) + 0.5, y = Y(cell) + 0.5, s = 0.17 + 0.012 * Math.sin(now / 420);
        halo(c, x, y, 0.5, CROSS, col.dark ? 0.26 : 0.16);
        c.lineCap = 'round';
        c.strokeStyle = alpha('#000000', 0.25); c.lineWidth = 0.14;
        c.beginPath(); c.moveTo(x - s, y - s + 0.03); c.lineTo(x + s, y + s + 0.03); c.moveTo(x + s, y - s + 0.03); c.lineTo(x - s, y + s + 0.03); c.stroke();
        c.strokeStyle = CROSS; c.lineWidth = 0.11;
        c.beginPath(); c.moveTo(x - s, y - s); c.lineTo(x + s, y + s); c.moveTo(x + s, y - s); c.lineTo(x - s, y + s); c.stroke();
        c.save(); c.translate(x, y); c.rotate(now / 2600); c.setLineDash([0.1, 0.12]); c.lineWidth = 0.035; c.strokeStyle = alpha(CROSS, 0.8);
        c.beginPath(); c.arc(0, 0, 0.36, 0, Math.PI * 2); c.stroke(); c.restore();
      }
      // The chests: open, heaped with gold. One on its spot shines and gets a green tick; one stuck in a corner turns red.
      const stuck = cornered(g);
      const coin = (x: number, y: number, rr: number) => {
        c.beginPath(); c.ellipse(x, y, rr, rr * 0.78, 0, 0, Math.PI * 2); c.fillStyle = darker(GOLD, 0.3); c.fill();
        c.beginPath(); c.ellipse(x, y - rr * 0.16, rr * 0.92, rr * 0.7, 0, 0, Math.PI * 2); c.fillStyle = GOLD; c.fill();
        c.beginPath(); c.ellipse(x - rr * 0.2, y - rr * 0.3, rr * 0.4, rr * 0.22, -0.4, 0, Math.PI * 2); c.fillStyle = lighter(GOLD, 0.6); c.fill();
      };
      const star = (x: number, y: number, rr: number) => {
        if (rr <= 0.01) return;
        c.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? rr * 0.3 : rr; c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); }
        c.closePath(); c.fillStyle = '#fff8d8'; c.fill();
      };
      g.crates.forEach((cell, i) => {
        const x = cx[i], y = cy[i], on = r.spot[cell] && Math.abs(x - X(cell)) + Math.abs(y - Y(cell)) < 0.3;
        const wood = i === stuck ? STUCK : WOOD, dark = darker(wood, 0.55), band = i === stuck ? lighter(STUCK, 0.35) : GOLD;
        if (on) halo(c, x + 0.5, y + 0.45, 0.85, GOLD, 0.4 + 0.1 * Math.sin(now / 300 + i));
        c.beginPath(); c.ellipse(x + 0.5, y + 0.92, 0.42, 0.07, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.32)'; c.fill();
        c.lineJoin = 'round'; c.lineCap = 'round';
        // The lid, thrown open behind the box.
        c.beginPath(); c.roundRect(x + 0.13, y + 0.1, 0.74, 0.36, [0.2, 0.2, 0.02, 0.02]); c.fillStyle = darker(wood, 0.3); c.fill(); c.strokeStyle = dark; c.lineWidth = 0.045; c.stroke();
        c.beginPath(); c.roundRect(x + 0.2, y + 0.17, 0.6, 0.3, [0.14, 0.14, 0, 0]); c.fillStyle = darker(wood, 0.62); c.fill();
        c.fillStyle = band; c.fillRect(x + 0.24, y + 0.115, 0.07, 0.07); c.fillRect(x + 0.69, y + 0.115, 0.07, 0.07);
        // The gold: a heap of coins that stands out over the rim.
        for (const [ox, oy, rr] of [[0.3, 0.42, 0.1], [0.5, 0.4, 0.11], [0.7, 0.42, 0.1], [0.4, 0.33, 0.1], [0.6, 0.33, 0.1], [0.5, 0.27, 0.095]]) coin(x + ox, y + oy, rr);
        // The box, with its bands and its lock.
        const gb = c.createLinearGradient(0, y + 0.46, 0, y + 0.9);
        gb.addColorStop(0, lighter(wood, 0.18)); gb.addColorStop(1, darker(wood, 0.25));
        c.beginPath(); c.roundRect(x + 0.1, y + 0.46, 0.8, 0.43, [0.03, 0.03, 0.09, 0.09]); c.fillStyle = gb; c.fill();
        c.strokeStyle = alpha(dark, 0.5); c.lineWidth = 0.02;
        c.beginPath(); c.moveTo(x + 0.12, y + 0.68); c.lineTo(x + 0.88, y + 0.68); c.moveTo(x + 0.12, y + 0.79); c.lineTo(x + 0.88, y + 0.79); c.stroke();
        c.fillStyle = band; c.fillRect(x + 0.1, y + 0.46, 0.8, 0.075); c.fillRect(x + 0.2, y + 0.46, 0.085, 0.43); c.fillRect(x + 0.715, y + 0.46, 0.085, 0.43);
        c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 0.12, y + 0.47, 0.76, 0.02);
        c.beginPath(); c.roundRect(x + 0.1, y + 0.46, 0.8, 0.43, [0.03, 0.03, 0.09, 0.09]); c.strokeStyle = dark; c.lineWidth = 0.045; c.stroke();
        c.beginPath(); c.roundRect(x + 0.43, y + 0.49, 0.14, 0.17, 0.04); c.fillStyle = band; c.fill(); c.lineWidth = 0.03; c.stroke();
        c.beginPath(); c.arc(x + 0.5, y + 0.565, 0.025, 0, Math.PI * 2); c.fillStyle = dark; c.fill(); c.fillRect(x + 0.49, y + 0.57, 0.02, 0.055);
        // The gold twinkles.
        if (i !== stuck) { const tw = (now / 700 + i * 0.37) % 1; star(x + 0.36 + 0.3 * ((i * 5 + Math.floor(now / 700)) % 3) / 2, y + 0.28, 0.1 * Math.sin(tw * Math.PI)); }
        if (on) {
          c.beginPath(); c.arc(x + 0.82, y + 0.2, 0.15, 0, Math.PI * 2); c.fillStyle = HOME; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.035; c.stroke();
          c.beginPath(); c.moveTo(x + 0.75, y + 0.2); c.lineTo(x + 0.805, y + 0.255); c.lineTo(x + 0.89, y + 0.15); c.lineWidth = 0.055; c.stroke();
        }
      });
      // The pirate: a cartoon fellow in a striped shirt, with a three-cornered hat, an eye patch and a big grin.
      // He looks where he goes, and bobs while he walks.
      const dx = DX[g.dir], dy = DY[g.dir];
      const moving = Math.abs(mx - X(g.me)) + Math.abs(my - Y(g.me)) > 0.01;
      const bob = moving ? Math.sin(now / 55) * 0.025 : Math.sin(now / 600) * 0.008;
      const wx = mx + 0.5, wy = my + 0.5 + bob, ink = '#1d1a22';
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); c.ellipse(mx + 0.5, my + 0.93, 0.27, 0.06, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.32)'; c.fill();
      // Boots, stepping in turn.
      const stepA = moving ? Math.sin(now / 55) * 0.035 : 0;
      c.fillStyle = ink;
      c.beginPath(); c.ellipse(mx + 0.39 + dx * 0.03, my + 0.9 + stepA, 0.1, 0.055, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(mx + 0.61 + dx * 0.03, my + 0.9 - stepA, 0.1, 0.055, 0, 0, Math.PI * 2); c.fill();
      // The shirt: white with red stripes, a belt with a gold buckle, hands that reach forward when he looks sideways.
      c.save();
      c.beginPath(); c.roundRect(wx - 0.21, wy + 0.1, 0.42, 0.31, [0.13, 0.13, 0.07, 0.07]); c.fillStyle = '#f4f1ea'; c.fill(); c.clip();
      c.fillStyle = SHIRT; for (let i = 0; i < 3; i++) c.fillRect(wx - 0.25, wy + 0.15 + i * 0.085, 0.5, 0.04);
      c.fillStyle = '#4a3324'; c.fillRect(wx - 0.25, wy + 0.345, 0.5, 0.065);
      c.restore();
      c.beginPath(); c.roundRect(wx - 0.21, wy + 0.1, 0.42, 0.31, [0.13, 0.13, 0.07, 0.07]); c.strokeStyle = ink; c.lineWidth = 0.035; c.stroke();
      if (dy >= 0) { c.fillStyle = GOLD; c.fillRect(wx - 0.04 + dx * 0.1, wy + 0.345, 0.08, 0.065); }
      for (const side of [-1, 1]) {
        const hx = wx + side * 0.24 + dx * 0.07, hy = wy + 0.26 + (dy > 0 ? 0.03 : dy < 0 ? -0.05 : 0);
        c.beginPath(); c.arc(hx, hy, 0.065, 0, Math.PI * 2); c.fillStyle = SKIN; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.03; c.stroke();
      }
      // The head.
      const hy0 = wy - 0.1;
      c.beginPath(); c.arc(wx, hy0, 0.25, 0, Math.PI * 2); c.fillStyle = SKIN; c.fill(); c.strokeStyle = ink; c.lineWidth = 0.035; c.stroke();
      c.save(); c.beginPath(); c.arc(wx, hy0, 0.235, 0, Math.PI * 2); c.clip();
      // The red scarf under the hat.
      c.fillStyle = SHIRT; c.fillRect(wx - 0.3, hy0 - 0.3, 0.6, dy < 0 ? 0.42 : 0.2);
      if (dy >= 0) {
        const fx = wx + dx * 0.1;
        // Cheeks, the eye, the patch with its strap, the grin with one gold tooth.
        c.fillStyle = alpha('#e8604a', 0.45);
        c.beginPath(); c.arc(fx - 0.15, hy0 + 0.08, 0.05, 0, Math.PI * 2); c.arc(fx + 0.15, hy0 + 0.08, 0.05, 0, Math.PI * 2); c.fill();
        c.strokeStyle = ink; c.lineWidth = 0.028; c.beginPath(); c.moveTo(wx - 0.26, hy0 - 0.12); c.lineTo(wx + 0.26, hy0 + 0.0); c.stroke();
        c.beginPath(); c.ellipse(fx + 0.09, hy0 - 0.02, 0.07, 0.065, 0, 0, Math.PI * 2); c.fillStyle = ink; c.fill();
        c.beginPath(); c.arc(fx - 0.09, hy0 - 0.02, 0.065, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 0.02; c.stroke();
        c.beginPath(); c.arc(fx - 0.09 + dx * 0.02, hy0 - 0.01 + dy * 0.015, 0.032, 0, Math.PI * 2); c.fillStyle = ink; c.fill();
        c.beginPath(); c.moveTo(fx - 0.11, hy0 + 0.09); c.quadraticCurveTo(fx, hy0 + 0.22, fx + 0.11, hy0 + 0.09); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 0.025; c.strokeStyle = ink; c.stroke();
        c.fillStyle = GOLD; c.fillRect(fx + 0.01, hy0 + 0.095, 0.04, 0.04);
      } else {
        // From behind: the knot of the scarf.
        c.fillStyle = darker(SHIRT, 0.25); c.beginPath(); c.arc(wx, hy0 + 0.12, 0.05, 0, Math.PI * 2); c.fill();
      }
      c.restore();
      if (dy < 0) { c.fillStyle = SHIRT; c.strokeStyle = ink; c.lineWidth = 0.025; for (const side of [-1, 1]) { c.beginPath(); c.moveTo(wx, hy0 + 0.12); c.lineTo(wx + side * 0.1, hy0 + 0.27); c.lineTo(wx + side * 0.02, hy0 + 0.24); c.closePath(); c.fill(); c.stroke(); } }
      // The hat: black, three-cornered, with a gold edge and a small skull.
      c.beginPath(); c.moveTo(wx - 0.36, hy0 - 0.13); c.quadraticCurveTo(wx - 0.2, hy0 - 0.2, wx - 0.17, hy0 - 0.36); c.quadraticCurveTo(wx, hy0 - 0.5, wx + 0.17, hy0 - 0.36);
      c.quadraticCurveTo(wx + 0.2, hy0 - 0.2, wx + 0.36, hy0 - 0.13); c.quadraticCurveTo(wx, hy0 - 0.02, wx - 0.36, hy0 - 0.13); c.closePath();
      c.fillStyle = ink; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 0.02; c.stroke();
      c.beginPath(); c.moveTo(wx - 0.33, hy0 - 0.13); c.quadraticCurveTo(wx, hy0 - 0.035, wx + 0.33, hy0 - 0.13); c.strokeStyle = GOLD; c.lineWidth = 0.03; c.stroke();
      if (dy >= 0) {
        const sx = wx + dx * 0.06, sy = hy0 - 0.27;
        c.strokeStyle = '#f4f1ea'; c.lineWidth = 0.028; c.beginPath(); c.moveTo(sx - 0.075, sy - 0.035); c.lineTo(sx + 0.075, sy + 0.065); c.moveTo(sx + 0.075, sy - 0.035); c.lineTo(sx - 0.075, sy + 0.065); c.stroke();
        c.beginPath(); c.arc(sx, sy, 0.055, 0, Math.PI * 2); c.fillStyle = '#f4f1ea'; c.fill();
        c.fillStyle = ink; c.fillRect(sx - 0.03, sy - 0.015, 0.02, 0.02); c.fillRect(sx + 0.01, sy - 0.015, 0.02, 0.02);
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { lastT = t; return; }
      const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0); lastT = t;
      if (todo.current.length && t - lastStep >= PACE && !sent.current) {
        lastStep = t;
        const was = home(g);
        const how = step(g, todo.current.shift()!);
        if (!how) todo.current = [];
        // A crate that comes to rest on a spot rings; the last one ends the level.
        if (solved(g)) sfx('win'); else if (how === 2) sfx(home(g) > was ? 'score' : 'slide'); else if (how === 1) sfx('tap'); else sfx('nope');
        after(how === 2);
      }
      draw(g, dt, t);
    };

    /** A step from a key or a swipe: at most one more waits behind the one that is being taken. */
    const walk = (d: Dir) => { const g = game.current; if (!g || sent.current || solved(g)) return; if (todo.current.length < 2) todo.current.push(d); else todo.current = [todo.current[0], d]; };
    const name = (e: KeyboardEvent): Dir | 0 => (({ ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, w: 1, d: 2, s: 3, a: 4 } as Record<string, Dir>)[keyOf(e)] ?? 0);
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const d = name(e);
      if (d) { e.preventDefault(); walk(d); return; }
      const key = keyOf(e);
      if (key === 'z' || key === 'u' || e.key === 'Backspace') { e.preventDefault(); back(); }
      else if (key === 'r' && !e.repeat) { e.preventDefault(); restart(); }
    };
    window.addEventListener('keydown', onDown);

    // A finger or the mouse. A swipe is a step, and the finger can stay down and go on: every further stretch is
    // one more step. A tap on a free place sends the worker there the shortest way; a tap on the crate next to
    // him pushes it. The play area takes the whole gesture for itself (CSS touch-action: none, and the touch
    // events are cancelled here), so it neither scrolls the page nor starts the browser's own "back" gesture.
    let from: { id: number; x: number; y: number; swiped: boolean } | null = null;
    const stretch = () => { const g = game.current; return g ? Math.max(18, Math.min(44, cv.clientWidth / room(g.lv).w * 0.6)) : 24; };
    const down = (e: PointerEvent) => { if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false }; try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
    const move = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < stretch()) return;
      walk(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 4) : (dy > 0 ? 3 : 1));
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: true };
    };
    const up = (e: PointerEvent) => {
      if (!from || from.id !== e.pointerId) return;
      const tap = !from.swiped && e.type === 'pointerup'; from = null;
      const g = game.current;
      if (!tap || !g || sent.current || solved(g)) return;
      const r = room(g.lv), box = cv.getBoundingClientRect();
      const x = Math.floor((e.clientX - box.left) / box.width * r.w), y = Math.floor((e.clientY - box.top) / box.height * r.h);
      if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
      const cell = y * r.w + x;
      if (crateAt(g, cell) >= 0) { const d = nextTo(g, cell); if (d) todo.current = [d]; return; }
      const way = wayTo(g, cell);
      if (way) todo.current = way;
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
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', block); el.removeEventListener('touchmove', block);
    };
  }, [!hud]);

  const r = hud ? room(hud.level) : null;
  const next = hud?.solved && !duel ? nextOpen() : -1;
  const status = !hud ? '' : done ? (hud.solved ? `Every chest is home, in ${mmss(hud.secs)}. Your result is in the chat.` : 'You stopped here. Your result is in the chat.')
    : hud.solved ? `Level ${hud.level + 1} done in ${hud.steps} steps.${hud.record ? ' Your best!' : ''}`
    : hud.stuck ? 'A chest is stuck in a corner. Take steps back, or start the level again.'
    : hud.steps ? `${hud.home} of ${hud.count} chests on their crosses.` : 'Swipe or use the arrow keys to walk and push. Tap a place to walk there.';
  const focus = () => canvas.current?.focus();
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal crates" onClick={(e) => e.stopPropagation()} data-crates={hud ? (hud.solved ? 'solved' : 'play') : ''} data-level={hud ? hud.level + 1 : ''} data-steps={hud?.steps ?? ''} data-home={hud?.home ?? ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="crates" duel={!!duel} title={duel ? 'Treasure challenge' : 'Treasure'} about={<>{duel ? 'A challenge: everyone in the chat gets the same level, and the clock runs from your first step. You have one try; your time goes into the chat, end-to-end encrypted. ' : ''}The pirate pushes every chest of gold onto a red cross. A chest can only be pushed, never pulled, and only one at a time, so mind the corners. Every step can be taken back. {duel ? '' : `There are ${LEVELS.length} levels, each a little harder; you may open up to three levels past the first one you have not done. The levels and your best results stay on this device; nothing is sent, so it works with no connection too.`}</>} onClose={onClose} />
        <div className="body">
          {hud && r && <>
            <div className="crtop gstats">
              {duel
                ? <div className="gstat"><span className="small muted">Time</span><b data-time>{mmss(hud.secs)}</b></div>
                : <div className="gstat crlevel"><span className="small muted">Level</span><span className="crpick">
                  <button type="button" name="cr-prev" aria-label="The level before" disabled={hud.level <= 0} onClick={() => pick(hud.level - 1)}><Icon d={<path d="M14.500 6 8.500 12l6 6" />} size={18} stroke={2.4} /></button>
                  <b data-level>{hud.level + 1}<i>/{LEVELS.length}</i></b>
                  <button type="button" name="cr-next-level" aria-label="The level after" disabled={hud.level >= hud.top} onClick={() => pick(hud.level + 1)}><Icon d={<path d="M9.500 6l6 6-6 6" />} size={18} stroke={2.4} /></button>
                </span></div>}
              <div className="gstat"><span className="small muted">Steps</span><b data-steps>{hud.steps}</b></div>
              <div className="gstat"><span className="small muted">Chests</span><b data-home>{hud.home}<i>/{hud.count}</i></b></div>
              {!duel && <div className="gstat"><span className="small muted">Best</span><b data-best>{hud.best || '–'}</b></div>}
            </div>
            <div className="crarea garea" ref={area} style={{ '--ratio': `${r.w} / ${r.h}` } as React.CSSProperties}>
              <div className="crfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Treasure, level ${hud.level + 1}. ${hud.home} of ${hud.count} chests of gold on their crosses.`} />
                {hud.solved && (
                  <div className="crover gover">
                    <b>{duel ? 'Every chest is home!' : hud.allDone && next < 0 ? 'Every level is done!' : 'Level done!'}</b>
                    <span>{duel ? `${mmss(hud.secs)}, ${hud.steps} steps` : `${hud.steps} steps, ${hud.pushes} pushes${hud.record ? '. Your best!' : ''}`}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button>
                      : next >= 0 ? <button name="cr-next" onClick={() => open(next)}><Lbl d={G.play}>{next === hud.level + 1 ? 'Next level' : `Level ${next + 1}`}</Lbl></button>
                      : <button name="cr-next" onClick={() => open(0)}><Lbl d={G.again}>Back to level 1</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="gstatus" data-crstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {ask ? <><span className="small">{ask.text}</span><button name="cr-ask-yes" className="danger" onClick={ask.go}>{ask.yes}</button><button name="cr-ask-no" className="secondary" onClick={() => { setAsk(null); focus(); }}>Keep playing</button></>
                : duel ? (done ? (hud.solved ? null : <button name="duel-close" onClick={onClose}>Back to the chat</button>) : <>
                  <button name="cr-undo" className="secondary" disabled={!hud.steps} onClick={() => { back(); focus(); }}><Lbl d={G.undo}>Step back</Lbl></button>
                  <button name="cr-restart" className="secondary" disabled={!hud.steps} onClick={restart}><Lbl d={G.again}>Start again</Lbl></button>
                  <button name="duel-finish" className="secondary" onClick={() => { todo.current = []; setAsk({ text: 'Stop here? You have one try.', yes: 'Stop', go: end }); }}><Lbl d={G.flag}>Give up</Lbl></button>
                </>) : <>
                  <button name="cr-undo" className="secondary" disabled={!hud.steps || hud.solved} onClick={() => { back(); focus(); }}><Lbl d={G.undo}>Step back</Lbl></button>
                  <button name="cr-restart" className="secondary" disabled={!hud.steps} onClick={restart}><Lbl d={G.again}>Start again</Lbl></button>
                  {onChallenge && <button name="cr-duel" className="secondary" onClick={() => { todo.current = []; onChallenge((BANDS.find((b) => hud.level <= b.to) ?? BANDS[BANDS.length - 1]).id); }}><Lbl d={G.duel}>Challenge</Lbl></button>}
                </>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Crates = withRules('crates', CratesGame);
