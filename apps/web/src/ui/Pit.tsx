// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { keyOf } from '../lib/games/keys';
import { useEffect, useRef, useState } from 'react';
import { fameDone } from '../lib/fame';
import { seeded, type DuelRun, type Seeded } from '../lib/games/duel';
import { DEEP, LONG, WIDE, at, down, drop, gameFrom, keptOf, levelOf, loadPit, move, newGame, nothing, pieceColour, pieceName, savePit, shape, tick, turn, type Axis, type Cube, type Game, type Happened, type KeptGame } from '../lib/games/pit';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { sfx } from '../lib/gameSound';
import { I, Icon } from './icons';
import { alpha, darker, lighter, mix, readPal, type Pal } from './paint';
import { INK } from './cast';

/** Our own colours for the falling pieces. */
export const PIT_COLOURS = ['#2fb3c2', '#3d8fd9', '#7d6be0', '#de4f72', '#e2673a', '#e39a22', '#4faa55'];
/** The colour of each layer of landed cubes, from the floor up, so that the height of the heap can be read. */
export const PIT_LAYERS = ['#3d8fd9', '#2fb3c2', '#4faa55', '#bd8e16', '#dc7330', '#de4f72', '#b06bd6', '#7377e6', '#2fa89a', '#e2673a'];
/** The field is a square of S drawing units. The eye is EYE cells above the rim, so the floor looks much smaller. */
const S = 300, EDGE = 7, CELL = (S - EDGE * 2) / WIDE, EYE = 8;
type P2 = [number, number];
/** A place in the pit as a point of the picture. */
export const pitSee = (x: number, y: number, z: number): P2 => { const k = EYE / (EYE + z); return [S / 2 + (x - WIDE / 2) * CELL * k, S / 2 + (y - LONG / 2) * CELL * k]; };
const see = pitSee;
interface Hud { score: number; best: number; layers: number; next: number; phase: Game['phase']; paused: boolean; fresh: boolean; note: string }

/** A piece shown small and flat, as seen from above, for the "Next" box. A darker cell has a second cube under it. */
function Mini({ k, size }: { k: number; size: number }) {
  const flat = new Map<string, { x: number; y: number; n: number }>();
  for (const [x, y] of shape(k)) { const key = `${x},${y}`, f = flat.get(key); if (f) f.n++; else flat.set(key, { x, y, n: 1 }); }
  const cells = [...flat.values()], xs = cells.map((c) => c.x), ys = cells.map((c) => c.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
  return (
    <span className="pitmini" data-piece={pieceName(k)} style={{ width: w * size, height: h * size }}>
      {cells.map((c, i) => <i key={i} className={c.n > 1 ? 'two' : undefined} style={{ left: (c.x - x0) * size, top: (c.y - y0) * size, width: size - 2, height: size - 2, '--c': PIT_COLOURS[pieceColour(k) - 1] } as React.CSSProperties} />)}
    </span>
  );
}

/**
 * Pit, the falling-pieces game in three dimensions (rules and storage in lib/games/pit.ts). The player looks down
 * into the pit; the falling piece is see-through, so what lies under it stays in sight. Keys on a computer, a finger
 * on the field and the buttons under it on a phone. Nothing leaves the device, so it also works with no connection.
 */
function PitGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [ask, setAsk] = useState(false);
  const game = useRef<Game | null>(null);
  const best = useRef(0);
  const paused = useRef(true);
  const note = useRef('');
  const noteAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  // How the piece is drawn: it glides to where the rules have put it, and a turn is shown as a turn.
  const seen = useRef<{ x: number; y: number; z: number } | null>(null);
  const spun = useRef<{ axis: Axis; dir: number; at: number } | null>(null);

  const show = () => {
    const g = game.current; if (!g) return;
    if (duel && !sent.current) duel.live?.(g.score);
    best.current = Math.max(best.current, g.score);
    const fresh = g.score === 0;
    setHud((h) => (h && h.score === g.score && h.best === best.current && h.layers === g.layers && h.next === g.next && h.phase === g.phase && h.paused === paused.current && h.fresh === fresh && h.note === note.current
      ? h : { score: g.score, best: best.current, layers: g.layers, next: g.next, phase: g.phase, paused: paused.current, fresh, note: note.current }));
  };
  // As a challenge: the row of pieces comes from the challenge's seed, so everyone gets the same pieces in the same order. The score at the end is the result.
  const rng = useRef<Seeded | null>(null);
  const rnd = () => (rng.current ? rng.current.rnd() : Math.random());
  const sent = useRef(false);
  const [done, setDone] = useState(false);
  const end = () => { const g = game.current; if (!duel || !g || sent.current) return; sent.current = true; paused.current = false; if (g.phase !== 'over') g.phase = 'over'; setDone(true); setAsk(false); duel.finish({ v: g.score }); show(); };
  // One write after the other, so that an older state can never land on top of a newer one.
  const keep = () => {
    const g = game.current;
    if (duel) { if (g && !sent.current && g.phase === 'play' && g.cur) duel.save({ ...keptOf(g), n: rng.current?.n ?? 0 }); return; }
    if (g) { const b = Math.max(best.current, g.score); saving.current = saving.current.then(() => savePit(b, g)).catch(() => {}); }
  };
  const pause = (on: boolean) => { const g = game.current; if (!g || paused.current === on || g.phase !== 'play') return; paused.current = on; if (on) keep(); else note.current = ''; show(); };
  const fresh = () => { game.current = newGame(rnd); seen.current = null; spun.current = null; paused.current = false; note.current = ''; setAsk(false); sfx('start'); show(); keep(); canvas.current?.focus(); };
  /** A move of the player. Nothing moves while the game is paused or over. */
  const act = (f: (g: Game, what: Happened) => void) => {
    const g = game.current; if (!g || paused.current || g.phase !== 'play') return;
    const what = nothing(); f(g, what); after(what);
  };
  const after = (what: Happened) => {
    if (what.landed) { seen.current = null; spun.current = null; }
    if (what.over && !duel && game.current) fameDone('pit', '', game.current.score);
    if (what.over) sfx('over'); else if (what.layers) sfx('line', what.layers); else if (what.landed) sfx('land');
    if (what.layers) { note.current = what.layers === 1 ? '1 layer' : `${what.layers} layers`; noteAt.current = performance.now(); }
    if (what.layers || what.over || (duel && what.landed)) keep();
    if (what.over) end();
    if (what.landed || what.over) show();
  };
  const step = (dx: number, dy: number) => act((g) => { if (move(g, dx, dy)) sfx('tap'); });
  const round = (axis: Axis, dir = 1) => act((g) => { if (turn(g, axis, dir)) { spun.current = { axis, dir, at: performance.now() }; sfx('turn'); } else sfx('nope'); });
  const fall = () => act((g, what) => drop(g, rnd, what));
  const lower = () => act((g, what) => { down(g, rnd, what); });

  useEffect(() => {
    let live = true;
    const hook = () => { if (import.meta.env.DEV) (window as unknown as { __pit?: unknown }).__pit = game; };
    if (duel) {
      const sv = duel.saved as (Partial<KeptGame> & { n?: unknown }) | undefined;
      const old = gameFrom(sv);
      rng.current = seeded(duel.seed, old ? Number(sv?.n) : 0);
      game.current = old ?? newGame(rng.current.rnd);
      hook(); show();
      return () => { keep(); };
    }
    loadPit().then((s) => { if (!live) return; best.current = s.best; game.current = s.game ?? newGame(); hook(); show(); });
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
    const fit = () => { const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)); if (cv.width !== w || cv.height !== w) { cv.width = w; cv.height = w; } };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();

    const quad = (a: P2, b: P2, d: P2, e: P2) => { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.closePath(); };
    /** The empty pit: four walls and the floor, each with a grid, lit from the upper left. */
    const pit = () => {
      c.fillStyle = col.bg; c.fillRect(0, 0, S, S);
      const base = mix(col.bg, col.game, col.dark ? 0.2 : 0.16);
      const r = [see(0, 0, 0), see(WIDE, 0, 0), see(WIDE, LONG, 0), see(0, LONG, 0)], f = [see(0, 0, DEEP), see(WIDE, 0, DEEP), see(WIDE, LONG, DEEP), see(0, LONG, DEEP)];
      const shade = col.dark ? [lighter(base, 0.07), darker(base, 0.2), darker(base, 0.3), lighter(base, 0.02)] : [lighter(base, 0.3), darker(base, 0.05), darker(base, 0.1), lighter(base, 0.16)];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(r[i], r[j], f[j], f[i]); c.fillStyle = shade[i]; c.fill(); }
      quad(f[0], f[1], f[2], f[3]); c.fillStyle = mix(col.bg, col.game, col.dark ? 0.05 : 0.03); c.fill();
      c.strokeStyle = alpha(col.text, col.dark ? 0.16 : 0.2); c.lineWidth = 0.7;
      c.beginPath();
      for (let z = 1; z <= DEEP; z++) { const a = see(0, 0, z), b = see(WIDE, LONG, z); c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
      for (let i = 0; i <= WIDE; i++) for (const y of [0, LONG]) { const a = see(i, y, 0), b = see(i, y, DEEP); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      for (let i = 1; i < LONG; i++) for (const x of [0, WIDE]) { const a = see(x, i, 0), b = see(x, i, DEEP); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      for (let i = 1; i < WIDE; i++) { const a = see(i, 0, DEEP), b = see(i, LONG, DEEP); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      for (let i = 1; i < LONG; i++) { const a = see(0, i, DEEP), b = see(WIDE, i, DEEP); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      c.stroke();
    };
    /** The landed cubes, from the floor up. Of each cube the lid shows, and the sides that face the middle of the pit. */
    const heap = (g: Game) => {
      const ink = INK(col);
      c.lineJoin = 'round';
      const full = (x: number, y: number, z: number) => x >= 0 && x < WIDE && y >= 0 && y < LONG && !!g.cells[at(x, y, z)];
      for (let z = DEEP - 1; z >= 0; z--) {
        const tone = PIT_LAYERS[(DEEP - 1 - z) % PIT_LAYERS.length], lid = mix(col.dark ? tone : darker(tone, 0.1), col.bg, z / DEEP * 0.22);
        const k = EYE / (EYE + z);
        c.lineWidth = Math.max(0.6, 1.5 * k); c.strokeStyle = ink;
        for (let y = 0; y < LONG; y++) for (let x = 0; x < WIDE; x++) {
          if (!g.cells[at(x, y, z)]) continue;
          if (x + 0.5 < WIDE / 2 && !full(x + 1, y, z)) { quad(see(x + 1, y, z), see(x + 1, y + 1, z), see(x + 1, y + 1, z + 1), see(x + 1, y, z + 1)); c.fillStyle = darker(lid, 0.3); c.fill(); c.stroke(); }
          if (x + 0.5 > WIDE / 2 && !full(x - 1, y, z)) { quad(see(x, y, z), see(x, y + 1, z), see(x, y + 1, z + 1), see(x, y, z + 1)); c.fillStyle = darker(lid, 0.18); c.fill(); c.stroke(); }
          if (y + 0.5 < LONG / 2 && !full(x, y + 1, z)) { quad(see(x, y + 1, z), see(x + 1, y + 1, z), see(x + 1, y + 1, z + 1), see(x, y + 1, z + 1)); c.fillStyle = darker(lid, 0.36); c.fill(); c.stroke(); }
          if (y + 0.5 > LONG / 2 && !full(x, y - 1, z)) { quad(see(x, y, z), see(x + 1, y, z), see(x + 1, y, z + 1), see(x, y, z + 1)); c.fillStyle = darker(lid, 0.12); c.fill(); c.stroke(); }
        }
        for (let y = 0; y < LONG; y++) for (let x = 0; x < WIDE; x++) {
          if (!g.cells[at(x, y, z)]) continue;
          const a = see(x, y, z), b = see(x + 1, y + 1, z), w = b[0] - a[0];
          c.beginPath(); c.rect(a[0], a[1], w, w); c.fillStyle = lid; c.fill(); c.stroke();
          // The small shine every cartoon block has.
          c.fillStyle = lighter(lid, 0.36); c.beginPath(); c.roundRect(a[0] + w * 0.14, a[1] + w * 0.13, w * 0.3, w * 0.11, w * 0.05); c.fill();
        }
      }
    };
    /** The falling piece, see-through: glass faces with bright edges and its mark on the walls. */
    const DIRS: Cube[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const CORNERS: Record<string, Cube[]> = {
      '1,0,0': [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], '-1,0,0': [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]],
      '0,1,0': [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], '0,-1,0': [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
      '0,0,1': [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], '0,0,-1': [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    };
    const piece = (g: Game, t: number, dt: number) => {
      const p = g.cur; if (!p) return;
      // Glide to where the piece is; a new piece is there at once.
      const s = seen.current ?? (seen.current = { x: p.x, y: p.y, z: p.z });
      const pull = 1 - Math.exp(-dt * 30);
      s.x += (p.x - s.x) * pull; s.y += (p.y - s.y) * pull; s.z += (p.z - s.z) * pull;
      // A turn that has just been made is still on its way: the cubes are drawn a part of the quarter turn back.
      let back = 0, axis: Axis = 'z';
      if (spun.current) { const part = (t - spun.current.at) / 140; if (part >= 1) spun.current = null; else { back = -spun.current.dir * (Math.PI / 2) * (1 - part) * (1 - part); axis = spun.current.axis; } }
      const cos = Math.cos(back), sin = Math.sin(back);
      const place = (x: number, y: number, z: number): Cube => {
        // Around the middle of the turning cube.
        let a = x - 0.5, b = y - 0.5, d = z - 0.5;
        if (back) {
          if (axis === 'z') [a, b] = [a * cos - b * sin, a * sin + b * cos];
          else if (axis === 'x') [b, d] = [b * cos - d * sin, b * sin + d * cos];
          else [d, a] = [d * cos - a * sin, d * sin + a * cos];
        }
        return [s.x + 0.5 + a, s.y + 0.5 + b, s.z + 0.5 + d];
      };
      const tone = PIT_COLOURS[pieceColour(p.k) - 1], bright = col.dark ? lighter(tone, 0.6) : darker(tone, 0.3);
      // Its mark on the four walls shows how deep it is.
      const marks = new Set<string>();
      c.fillStyle = alpha(tone, col.dark ? 0.5 : 0.55);
      for (const [x, y, z] of p.cubes) {
        const zz = s.z + z;
        for (const [key, a, b, d, e] of [
          [`t${x},${z}`, see(s.x + x, 0, zz), see(s.x + x + 1, 0, zz), see(s.x + x + 1, 0, zz + 1), see(s.x + x, 0, zz + 1)],
          [`b${x},${z}`, see(s.x + x, LONG, zz), see(s.x + x + 1, LONG, zz), see(s.x + x + 1, LONG, zz + 1), see(s.x + x, LONG, zz + 1)],
          [`l${y},${z}`, see(0, s.y + y, zz), see(0, s.y + y + 1, zz), see(0, s.y + y + 1, zz + 1), see(0, s.y + y, zz + 1)],
          [`r${y},${z}`, see(WIDE, s.y + y, zz), see(WIDE, s.y + y + 1, zz), see(WIDE, s.y + y + 1, zz + 1), see(WIDE, s.y + y, zz + 1)],
        ] as [string, P2, P2, P2, P2][]) { if (marks.has(key)) continue; marks.add(key); quad(a, b, d, e); c.fill(); }
      }
      // Every outer face of the piece, the deepest first.
      const has = new Set(p.cubes.map((q) => q.join()));
      const faces: { pts: Cube[]; deep: number; lid: number }[] = [];
      for (const [x, y, z] of p.cubes) for (const d of DIRS) {
        if (has.has([x + d[0], y + d[1], z + d[2]].join())) continue;
        const pts = CORNERS[d.join()].map(([a, b, e]) => place(x + a, y + b, z + e));
        faces.push({ pts, deep: (pts[0][2] + pts[1][2] + pts[2][2] + pts[3][2]) / 4, lid: d[2] });
      }
      faces.sort((a, b) => b.deep - a.deep);
      c.lineJoin = 'round';
      for (const f of faces) {
        const q = f.pts.map(([x, y, z]) => see(x, y, z));
        quad(q[0], q[1], q[2], q[3]);
        c.fillStyle = alpha(tone, f.lid < 0 ? 0.3 : f.lid > 0 ? 0.1 : 0.17); c.fill();
        c.strokeStyle = alpha(bright, f.lid < 0 ? 1 : 0.6); c.lineWidth = f.lid < 0 ? 1.9 : 1.1; c.stroke();
      }
    };
    const draw = (g: Game, t: number, dt: number) => {
      const k = cv.width / S;
      c.setTransform(k, 0, 0, k, 0, 0);
      pit(); heap(g); piece(g, t, dt);
      // The rim of the pit, on top of everything that reaches it.
      c.strokeStyle = mix(col.game, col.text, 0.25); c.lineWidth = 2.2; c.lineJoin = 'round';
      const a = see(0, 0, 0), b = see(WIDE, LONG, 0); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = t; return; }
      // A long gap (the tab was in the background) must not let the piece jump.
      const dt = Math.min(0.1, last ? (t - last) / 1000 : 0); last = t;
      if (!paused.current && g.phase === 'play') { const what = nothing(); tick(g, dt, rnd, what); after(what); }
      // The word about the layers just cleared stays for a moment only.
      if (note.current && t - noteAt.current > 1600) { note.current = ''; show(); }
      draw(g, t, dt);
    };
    raf = requestAnimationFrame(frame);

    // Keys on a computer: arrows (or W A S D) move the piece, Q E R turn it around the three axes (with Shift the
    // other way), Space lets it fall, P pauses.
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const key = keyOf(e), dir = e.shiftKey ? -1 : 1;
      if (!game.current) return;
      if (key === 'ArrowLeft' || key === 'a') { e.preventDefault(); step(-1, 0); }
      else if (key === 'ArrowRight' || key === 'd') { e.preventDefault(); step(1, 0); }
      else if (key === 'ArrowUp' || key === 'w') { e.preventDefault(); step(0, -1); }
      else if (key === 'ArrowDown' || key === 's') { e.preventDefault(); step(0, 1); }
      else if (key === 'q') { if (!e.repeat) round('z', dir); }
      else if (key === 'e') { if (!e.repeat) round('y', dir); }
      else if (key === 'r') { if (!e.repeat) round('x', dir); }
      else if (key === 'f') lower();
      else if (t?.tagName === 'BUTTON' || e.repeat) return;
      else if (key === ' ' || key === 'Enter') { e.preventDefault(); if (paused.current) pause(false); else if (key === ' ') fall(); }
      else if (key === 'p') pause(!paused.current);
    };
    const away = () => pause(true);
    const hidden = () => { if (document.hidden) away(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);

    // A finger or the mouse on the field: a tap turns the piece flat, a drag moves it cell by cell in all four
    // directions. The field takes the whole gesture for itself (CSS touch-action: none, and the touch events are
    // cancelled here), so it neither scrolls the page nor starts the browser's "back" gesture.
    let held: { id: number; x0: number; y0: number; x: number; y: number; moved: boolean } | null = null;
    const start = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target as HTMLElement).closest('button')) return;
      held = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    };
    const drag = (e: PointerEvent) => {
      const h = held; if (!h || h.id !== e.pointerId || paused.current) return;
      // A cell as wide as it looks half way down the pit.
      const cell = cv.getBoundingClientRect().width / WIDE * 0.62; if (!cell) return;
      while (e.clientX - h.x >= cell) { step(1, 0); h.x += cell; h.moved = true; }
      while (h.x - e.clientX >= cell) { step(-1, 0); h.x -= cell; h.moved = true; }
      while (e.clientY - h.y >= cell) { step(0, 1); h.y += cell; h.moved = true; }
      while (h.y - e.clientY >= cell) { step(0, -1); h.y -= cell; h.moved = true; }
    };
    const lift = (e: PointerEvent) => {
      const h = held; if (!h || h.id !== e.pointerId) return;
      held = null;
      if (e.type !== 'pointerup' || h.moved || Math.hypot(e.clientX - h.x0, e.clientY - h.y0) > 10) return;
      if (paused.current) pause(false); else round('z');
    };
    const stop = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('button')) e.preventDefault(); };
    el.addEventListener('pointerdown', start); el.addEventListener('pointermove', drag);
    el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift);
    el.addEventListener('touchstart', stop, { passive: false }); el.addEventListener('touchmove', stop, { passive: false });
    cv.focus();
    return () => {
      cancelAnimationFrame(raf); themed.disconnect(); sized.disconnect();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden);
      el.removeEventListener('pointerdown', start); el.removeEventListener('pointermove', drag);
      el.removeEventListener('pointerup', lift); el.removeEventListener('pointercancel', lift);
      el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop);
    };
  }, [!hud]);

  // The buttons under the field: one press is one step.
  const press = (f: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; f(); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Enter or Space on a button that has the focus.
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) f(); },
  });

  const over = hud?.phase === 'over';
  const level = hud ? levelOf(hud.layers) : 1;
  const off = !hud || over || hud.paused;
  const status = !hud ? '' : done ? 'Your result is in the chat.' : over ? 'No room for the next piece.' : hud.paused ? (hud.fresh ? 'Tap the pit or press Space to start.' : 'Paused.') : 'Fill a layer from wall to wall and it vanishes.';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal pit" onClick={(e) => e.stopPropagation()} data-pit={hud ? (over ? 'over' : hud.paused ? 'paused' : 'play') : ''} data-duel={duel ? (done ? 'done' : 'play') : undefined}>
        <GameHead game="pit" duel={!!duel} title={duel ? '3D Blocks challenge' : '3D Blocks'} about={<>{duel ? 'A challenge: everyone in the chat gets the same pieces in the same order. You have one try; your score goes into the chat, end-to-end encrypted. ' : ''}You look down into a pit, and see-through pieces sink away from you. Fill a whole layer and it vanishes; the colour of a cube tells how high it lies. Arrow keys or W A S D move the piece; Q turns it flat, E tips it sideways, R tips it over (with Shift the other way); F sinks it one layer and Space lets it fall. On a phone drag to move, tap to turn, and use the buttons under the pit. The marks on the walls show how deep the piece is. The game and your best score stay on this device; nothing is sent, so it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="pittop gstats">
              <div className="gstat"><span className="small muted">Score</span><b data-score>{hud.score}</b></div>
              {!duel && <div className="gstat pitbest"><span className="small muted">Best</span><b data-best>{hud.best}</b></div>}
              <div className="gstat"><span className="small muted">Level</span><b data-level>{level}</b></div>
              <div className="gstat"><span className="small muted">Layers</span><b data-layers>{hud.layers}</b></div>
              <div className="gstat pitnext" data-next={pieceName(hud.next)}><span className="small muted">Next</span><span className="pitslot"><Mini k={hud.next} size={11} /></span></div>
            </div>
            <div className="pitarea garea" ref={area}>
              <div className="pitfield gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`3D Blocks, level ${level}. Score ${hud.score}.`} />
                {hud.note && !over && !hud.paused && <div className="gnote" data-pitnote>{hud.note}</div>}
                {!over && hud.paused && <div className="ghint">{hud.fresh ? 'Tap to start' : 'Paused. Tap to go on'}</div>}
                {over && (
                  <div className="gover">
                    <b>Game over</b>
                    <span>Score {hud.score}, {hud.layers === 1 ? '1 layer' : `${hud.layers} layers`}</span>
                    {duel ? <button name="duel-close" onClick={onClose}>Back to the chat</button> : <button name="pit-again" onClick={fresh}><Lbl d={G.again}>New game</Lbl></button>}
                  </div>
                )}
              </div>
            </div>
            <div className="pitpad">
              <button name="pit-turn" className="secondary" disabled={off} {...press(() => round('z'))}><Icon d={I.blkTurn} /><span>Turn</span></button>
              <button name="pit-side" className="secondary" disabled={off} {...press(() => round('y'))}><Icon d={I.pitSide} /><span>Tip side</span></button>
              <button name="pit-over" className="secondary" disabled={off} {...press(() => round('x'))}><Icon d={I.pitOver} /><span>Tip over</span></button>
              <button name="pit-drop" className="pitdrop" disabled={off} {...press(fall)}><Icon d={I.blkDrop} /><span>Drop</span></button>
            </div>
            <div className="gstatus" data-pitstatus aria-live="polite">{status}</div>
            <div className="gameacts">
              {duel ? (done ? null : ask
                ? <><span className="small">Finish with {hud.score}? You have one try.</span><button name="duel-finish-yes" onClick={end}>Finish</button><button name="duel-finish-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="duel-finish" className="secondary" onClick={() => { pause(true); setAsk(true); }}><Lbl d={G.flag}>Finish now</Lbl></button>
                  <button name="pit-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button></>)
                : ask
                ? <><span className="small">Start over? This game is lost.</span><button name="pit-new-yes" className="danger" onClick={fresh}>Start over</button><button name="pit-new-no" className="secondary" onClick={() => { setAsk(false); canvas.current?.focus(); }}>Keep playing</button></>
                : <><button name="pit-new" className="secondary" onClick={() => { if (hud.score > 0 && !over) { pause(true); setAsk(true); } else fresh(); }}><Lbl d={G.again}>New game</Lbl></button>
                  <button name="pit-pause" className="secondary" disabled={over} onClick={() => { pause(!hud.paused); canvas.current?.focus(); }}><Lbl d={hud.paused ? G.play : G.pause}>{hud.paused ? (hud.fresh ? 'Start' : 'Go on') : 'Pause'}</Lbl></button>{onChallenge && <button name="pit-duel" className="secondary" onClick={() => { pause(true); onChallenge(); }}><Lbl d={G.duel}>Challenge</Lbl></button>}</>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Pit = withRules('pit', PitGame);
