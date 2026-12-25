// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { CARS, COLOURS, COUNT, EDGE, R, ROAD, TOP, order, track, type Car, type Game, type Track } from '../lib/games/buggies';
import { alpha, ball, darker, lighter, readPal, type Pal } from './paint';

/**
 * The picture of a Buggies race: the track seen from above and a little from the side, so that the cars, the
 * tyres and the trees stand up from the ground. The ground (grass, road, kerbs, shadows) is drawn flat and
 * squeezed; everything that has height is drawn after it, the far things first. The cars are toys with faces:
 * eyes on stalks that look where they steer, a grin, an aerial that sways.
 */
const TILT = 0.62, ZK = 0.8, HORIZON = 0.56;
/** The cars are drawn a little larger than the disc that the rules bump with. */
const S = 1.28;
const WORDS = ['BONK!', 'BOING!', 'POW!', 'OOPS!', 'BUMP!'];

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; r: number; col: string; star?: boolean; word?: string }
interface Prop { x: number; y: number; kind: 0 | 1 | 2 | 3; r: number; tone: number }
interface Scene { tr: Track; path: Path2D; tyres: Float32Array; props: Prop[]; mini: Path2D }

const scenes = new Map<string, Scene>();
function scene(tr: Track): Scene {
  const have = scenes.get(tr.id); if (have) return have;
  const path = new Path2D(), mini = new Path2D();
  for (let i = 0; i < tr.n; i++) { if (i) path.lineTo(tr.x[i], tr.y[i]); else path.moveTo(tr.x[i], tr.y[i]); }
  path.closePath();
  for (let i = 0; i < tr.n; i += 3) { if (i) mini.lineTo(tr.x[i], tr.y[i]); else mini.moveTo(tr.x[i], tr.y[i]); }
  mini.closePath();
  // The fence: a tyre every two points along both edges (x, y and which of the two colours).
  const ty: number[] = [];
  for (let i = 0; i < tr.n; i += 2) for (const s of [-1, 1]) {
    // Inside a tight bend the tyres of the inner edge would pile up: leave every other one out there.
    if (tr.k[i] * s > 0.006 && i % 4) continue;
    ty.push(tr.x[i] - tr.ty[i] * s * (EDGE + 8), tr.y[i] + tr.tx[i] * s * (EDGE + 8), (i / 2) % 2);
  }
  // Trees, bushes, flowers and stones beside the track; the same for the same track.
  let seed = 7 + tr.n * 31;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const props: Prop[] = [];
  for (let n = 0; n < 420 && props.length < 150; n++) {
    const x = tr.x0 - 320 + rnd() * (tr.x1 - tr.x0 + 640), y = tr.y0 - 320 + rnd() * (tr.y1 - tr.y0 + 640), kind = (rnd() < 0.3 ? 0 : rnd() < 0.4 ? 1 : rnd() < 0.8 ? 2 : 3) as Prop['kind'];
    const keep = kind === 2 ? EDGE + 22 : EDGE + 46;
    let free = true;
    for (let i = 0; i < tr.n && free; i += 2) if ((x - tr.x[i]) ** 2 + (y - tr.y[i]) ** 2 < keep * keep) free = false;
    for (const p of props) if (free && kind !== 2 && p.kind !== 2 && (x - p.x) ** 2 + (y - p.y) ** 2 < 50 * 50) free = false;
    if (free) props.push({ x, y, kind, r: 0.8 + rnd() * 0.5, tone: rnd() });
  }
  const sc: Scene = { tr, path, tyres: new Float32Array(ty), props, mini };
  scenes.set(tr.id, sc);
  return sc;
}

export interface View {
  /** Draw the race as it stands; `dt` is the time since the last picture. `names` (by car) are written on plates over the cars. */
  draw(g: Game, dt: number, names?: (string | undefined)[]): void;
  /** A bump of the player's car, for stars and a word. */
  bump(g: Game, hard: number): void;
  /** A new race: the camera jumps to the car, the smoke is gone. */
  reset(): void;
  fit(): void;
  retheme(): void;
}

export function makeView(cv: HTMLCanvasElement): View {
  const c = cv.getContext('2d')!;
  let col: Pal = readPal(cv);
  let camX = 0, camY = 0, camSet = false, clock = 0, k = 1, u = 1, goT = 9, lastWord = 0;
  const puffs: Puff[] = [];
  const skids: number[] = [];
  let lastPhase = '';

  const fit = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    u = w / Math.max(1, cv.clientWidth);
    // A narrow field (a phone) looks closer, so the cars stay large enough.
    const css = cv.clientWidth, across = Math.max(340, Math.min(470, 340 + (css - 360) * 0.6), 260 * css / Math.max(1, cv.clientHeight)); // a low, wide field (a phone held sideways) must still show enough road above and below
    k = w / across;
  };
  const X = (x: number) => (x - camX) * k + cv.width / 2;
  const Y = (y: number, z = 0) => (y - camY) * k * TILT + cv.height * HORIZON - z * k * ZK;

  /** A block with a flat top: the sides that face us, then the top, with a dark outline like in a cartoon. */
  const prism = (pts: number[], z0: number, z1: number, top: string, side: string, front?: string) => {
    const n = pts.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; }
    cx /= n; cy /= n;
    c.lineJoin = 'round'; c.lineWidth = Math.max(1, 1.1 * k); c.strokeStyle = darker(side, 0.55);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[j * 2], by = pts[j * 2 + 1];
      let nx = by - ay, ny = -(bx - ax);
      if (nx * ((ax + bx) / 2 - cx) + ny * ((ay + by) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      if (ny <= 0) continue;
      const l = Math.hypot(nx, ny) || 1;
      c.fillStyle = darker(i === 0 && front ? front : side, 0.08 + 0.2 * Math.abs(nx / l));
      c.beginPath(); c.moveTo(X(ax), Y(ay, z0)); c.lineTo(X(bx), Y(by, z0)); c.lineTo(X(bx), Y(by, z1)); c.lineTo(X(ax), Y(ay, z1)); c.closePath(); c.fill(); c.stroke();
    }
    c.fillStyle = top;
    c.beginPath(); for (let i = 0; i < n; i++) { if (i) c.lineTo(X(pts[i * 2]), Y(pts[i * 2 + 1], z1)); else c.moveTo(X(pts[0]), Y(pts[1], z1)); }
    c.closePath(); c.fill(); c.stroke();
  };

  const drawCar = (car: Car, i: number, mine: boolean) => {
    const co = Math.cos(car.h), si = Math.sin(car.h), speed = Math.hypot(car.vx, car.vy);
    const shake = car.bump > 0 ? Math.sin(car.bump * 46) * car.bump * 5 : 0;
    const bob = Math.sin(clock * 24 + i * 2) * 0.5 * Math.min(1, speed / 100) + Math.abs(shake) * 0.8;
    const W = (lx: number, ly: number): [number, number] => [car.x + (lx * co - ly * si) * S, car.y + (lx * si + ly * co) * S];
    const poly = (l: number[]) => { const o: number[] = []; for (let q = 0; q < l.length; q += 2) { const [x, y] = W(l[q], l[q + 1]); o.push(x, y); } return o; };
    const colr = COLOURS[i % COLOURS.length];
    // Four fat wheels; the front ones turn with the steering.
    c.lineCap = 'round';
    for (const [lx, ly, front] of [[8.5, -8.2, 1], [8.5, 8.2, 1], [-8.5, -8.2, 0], [-8.5, 8.2, 0]]) {
      const [wx, wy] = W(lx, ly), a = car.h + (front ? car.steer * 0.55 : 0), dx = Math.cos(a) * 3.4 * S, dy = Math.sin(a) * 3.4 * S;
      c.strokeStyle = '#1d1f24'; c.lineWidth = 7.4 * k * S;
      c.beginPath(); c.moveTo(X(wx - dx), Y(wy - dy, 4.6)); c.lineTo(X(wx + dx), Y(wy + dy, 4.6)); c.stroke();
      c.strokeStyle = '#8f96a3'; c.lineWidth = 2.6 * k * S;
      c.beginPath(); c.moveTo(X(wx), Y(wy, 5.4)); c.lineTo(X(wx) + 0.01, Y(wy, 5.4)); c.stroke();
    }
    c.lineCap = 'butt';
    const z = 4.5 + bob;
    prism(poly([13.5, -4.6, 13.5, 4.6, 9.5, 7.6, -13, 7.6, -13, -7.6, 9.5, -7.6]), z, z + 6.5, colr, darker(colr, 0.12));
    // A grin on the nose, when the nose looks our way.
    if (si > 0.12) {
      const [ax, ay] = W(13.6, -3.4), [bx, by] = W(13.6, 3.4), [mx, my] = W(13.9, 0);
      c.strokeStyle = '#2a1512'; c.lineWidth = Math.max(1, 1.5 * k); c.lineCap = 'round';
      c.beginPath();
      if (car.bump > 0.1) c.ellipse(X(mx), Y(my, z + 3), 1.8 * k * S, 1.5 * k * S, 0, 0, Math.PI * 2);
      else { c.moveTo(X(ax), Y(ay, z + 4.2)); c.quadraticCurveTo(X(mx), Y(my, z + 0.4), X(bx), Y(by, z + 4.2)); }
      c.stroke(); c.lineCap = 'butt';
    }
    const wing = () => {
      prism(poly([-10.5, -8.6, -10.5, 8.6, -14, 8.6, -14, -8.6]), z + 9, z + 10.6, darker(colr, 0.35), darker(colr, 0.5));
      // The aerial with its little ball sways against the gas.
      const [ax, ay] = W(-8, -4.4), sway = -car.gas * 3.2 - shake, [tx, ty] = W(-8 + sway, -4.4 + car.steer * 2.5);
      c.strokeStyle = col.dark ? '#cfd4dc' : '#3a3f48'; c.lineWidth = Math.max(1, 1.1 * k);
      c.beginPath(); c.moveTo(X(ax), Y(ay, z + 12)); c.quadraticCurveTo(X(ax), Y(ay, z + 22), X(tx), Y(ty, z + 29)); c.stroke();
      ball(c, X(tx), Y(ty, z + 29), 2.3 * k * S, lighter(colr, 0.2));
    };
    const cabin = () => prism(poly([4.5, -5.4, 4.5, 5.4, -7.5, 6, -7.5, -6]), z + 6.5, z + 12.5, lighter(colr, 0.22), lighter(colr, 0.05), '#bfe6ff');
    if (si >= 0) { wing(); cabin(); } else { cabin(); wing(); }
    // Eyes on stalks over the windscreen. They look where the car steers, grow when it is bumped, and blink.
    const blink = (clock * 0.31 + i * 0.37) % 1 > 0.965, wide = car.bump > 0.05 ? 1.28 : 1;
    for (const ly of [-3.7, 3.7]) {
      const [ex, ey] = W(5.2, ly), px = X(ex), py = Y(ey, z + 17.5), r = 3.9 * k * S * wide;
      c.strokeStyle = darker(colr, 0.4); c.lineWidth = Math.max(1, 1.6 * k);
      c.beginPath(); c.moveTo(px, Y(ey, z + 12.5)); c.lineTo(px, py); c.stroke();
      c.fillStyle = '#fff'; c.strokeStyle = '#22252b'; c.lineWidth = Math.max(1, 1 * k);
      c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill(); c.stroke();
      if (blink) { c.fillStyle = lighter(colr, 0.1); c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.moveTo(px - r, py); c.lineTo(px + r, py); c.stroke(); continue; }
      const la = car.h + car.steer * 0.7, ox = Math.cos(la) * r * 0.42, oy = Math.sin(la) * r * 0.42 * 0.8;
      c.fillStyle = '#16181c'; c.beginPath(); c.arc(px + ox, py + oy, r * (wide > 1 ? 0.34 : 0.48), 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px + ox - r * 0.15, py + oy - r * 0.18, r * 0.14, 0, Math.PI * 2); c.fill();
    }
  };

  // Stars that circle over a car while it spins.
  const dizzy = (car: Car) => {
    for (let q = 0; q < 4; q++) {
      const a = clock * 7 + q * Math.PI / 2, px = X(car.x + Math.cos(a) * 15), py = Y(car.y + Math.sin(a) * 15, 30), r = 4.2 * u;
      c.beginPath(); for (let w = 0; w < 10; w++) { const b = w * Math.PI / 5 - Math.PI / 2, l = w % 2 ? r * 0.45 : r; c.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); } c.closePath();
      c.fillStyle = '#ffd84a'; c.strokeStyle = '#4a3a08'; c.lineWidth = 0.9 * u; c.fill(); c.stroke();
    }
  };

  // The driver's name on a plate over the car, in the car's colour; mine has a white edge and a tip that points at my car.
  // Plates that would cover each other are moved up, softly, the car in front (lower on the screen) keeps its place.
  const lifts: number[] = [];
  const short = (s: string) => { const a = Array.from(s); return a.length > 14 ? `${a.slice(0, 13).join('')}\u2026` : s; };
  const plates = (g: Game, dt: number, seen: number[], names?: (string | undefined)[]) => {
    const put: { x: number; y: number; w: number }[] = [], h = 17 * u;
    c.font = `800 ${11.5 * u}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const i of [...seen].sort((a, b) => g.cars[b].y - g.cars[a].y)) {
      const car = g.cars[i], mine = i === g.me, text = names?.[i] ? short(names[i]!) : '';
      if (!mine && !text) continue;
      const w = text ? c.measureText(text).width + 14 * u : 0, px = X(car.x), base = Y(car.y, 40) - 6 * u;
      let want = 0;
      for (let q = 0; q < put.length; q++) for (const o of put) if (Math.abs(o.x - px) < (o.w + w) / 2 + 2 * u && Math.abs(o.y - (base - want)) < h + 1 * u) want = base - (o.y - h - 2 * u);
      put.push({ x: px, y: base - want, w });
      lifts[i] = (lifts[i] ?? want) + (want - (lifts[i] ?? want)) * Math.min(1, dt * 12);
      const y = base - lifts[i], colr = COLOURS[i % COLOURS.length];
      if (text) {
        c.fillStyle = darker(colr, 0.42); c.globalAlpha = 0.9; c.beginPath(); c.roundRect(px - w / 2, y - h / 2, w, h, h / 2); c.fill(); c.globalAlpha = 1;
        c.strokeStyle = mine ? '#fff' : colr; c.lineWidth = (mine ? 1.8 : 1.2) * u; c.stroke();
        c.fillStyle = '#fff'; c.fillText(text, px, y + 0.5 * u);
      }
      if (mine) {
        const ty = y + (text ? h / 2 + 2 * u : 0) + Math.sin(clock * 5) * 1.2 * u;
        c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.2 * u; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(px, ty + 6 * u); c.lineTo(px - 5 * u, ty); c.lineTo(px + 5 * u, ty); c.closePath(); c.fill(); c.stroke();
      }
    }
  };

  const drawTyre = (x: number, y: number, tone: number) => {
    const px = X(x), py = Y(y), r = 8 * k, h = 6 * k * ZK;
    c.fillStyle = '#17181c'; c.beginPath(); c.ellipse(px, py, r, r * TILT, 0, 0, Math.PI * 2); c.fill(); c.fillRect(px - r, py - h, r * 2, h);
    c.fillStyle = tone ? '#e5493f' : '#eef0f4'; c.beginPath(); c.ellipse(px, py - h, r, r * TILT, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#17181c'; c.beginPath(); c.ellipse(px, py - h, r * 0.45, r * 0.45 * TILT, 0, 0, Math.PI * 2); c.fill();
  };
  const drawProp = (p: Prop) => {
    const px = X(p.x), py = Y(p.y);
    if (p.kind === 0) {
      const r = 21 * k * p.r, leaf = col.dark ? '#3f8f45' : '#58b356';
      c.fillStyle = col.dark ? '#6b4a2e' : '#8a6038'; c.fillRect(px - 3.2 * k, py - 26 * k * p.r, 6.4 * k, 26 * k * p.r);
      ball(c, px - r * 0.55, py - 30 * k * p.r, r * 0.72, darker(leaf, 0.1)); ball(c, px + r * 0.55, py - 32 * k * p.r, r * 0.7, leaf); ball(c, px, py - 44 * k * p.r, r * 0.9, lighter(leaf, 0.08));
      if (p.tone > 0.55) for (const [ax, ay] of [[-0.5, -30], [0.4, -40], [0.1, -52], [0.7, -30]]) ball(c, px + ax * r, py + ay * k * p.r, 2.6 * k, '#e8483f');
    } else if (p.kind === 1) {
      const r = 11 * k * p.r, leaf = col.dark ? '#357a3c' : '#4aa34c';
      ball(c, px - r * 0.7, py - r * 0.6, r * 0.8, darker(leaf, 0.08)); ball(c, px + r * 0.7, py - r * 0.6, r * 0.8, leaf); ball(c, px, py - r * 1.1, r, lighter(leaf, 0.06));
    } else if (p.kind === 3) {
      // A toadstool.
      c.fillStyle = '#f3ead9'; c.fillRect(px - 2.2 * k, py - 8 * k, 4.4 * k, 8 * k);
      c.fillStyle = '#e8483f'; c.beginPath(); c.ellipse(px, py - 8 * k, 8 * k * p.r, 5.5 * k * p.r, 0, Math.PI, Math.PI * 2); c.closePath(); c.fill();
      c.fillStyle = '#fff'; for (const ax of [-3.4, 0.6, 3.6]) { c.beginPath(); c.arc(px + ax * k * p.r, py - (10 + Math.abs(ax) * 0.3) * k, 1.2 * k, 0, Math.PI * 2); c.fill(); }
    }
  };

  const draw = (g: Game, dt: number, names?: (string | undefined)[]) => {
    const tr = track(g.track), sc = scene(tr), me = g.cars[g.me] ?? g.cars[0];
    clock += dt;
    if (g.phase !== lastPhase) { if (g.phase === 'race' && lastPhase === 'count') goT = 0; lastPhase = g.phase; }
    goT += dt;
    // The camera follows the player's car and looks a little ahead of it.
    const wantX = me.x + me.vx * 0.38, wantY = me.y + me.vy * 0.38;
    if (!camSet) { camX = wantX; camY = wantY; camSet = true; } else { const f = Math.min(1, dt * 4.5); camX += (wantX - camX) * f; camY += (wantY - camY) * f; }
    const cw = cv.width, ch = cv.height;
    const vx0 = camX - cw / 2 / k, vx1 = camX + cw / 2 / k, vy0 = camY - ch * HORIZON / (k * TILT), vy1 = camY + ch * (1 - HORIZON) / (k * TILT);

    // The ground, flat: grass in mown stripes, the rough edge, the kerbs, the road.
    c.setTransform(1, 0, 0, 1, 0, 0);
    const grass = col.dark ? '#2f6b3a' : '#69b85a';
    c.fillStyle = grass; c.fillRect(0, 0, cw, ch);
    c.setTransform(k, 0, 0, k * TILT, cw / 2 - camX * k, ch * HORIZON - camY * k * TILT);
    c.fillStyle = lighter(grass, 0.07);
    for (let bx = Math.floor(vx0 / 260) * 260; bx < vx1; bx += 260) c.fillRect(bx, vy0, 130, vy1 - vy0);
    for (const p of sc.props) {
      if (p.kind !== 2 || p.x < vx0 - 20 || p.x > vx1 + 20 || p.y < vy0 - 20 || p.y > vy1 + 20) continue;
      const tone = p.tone < 0.33 ? '#fff6c9' : p.tone < 0.66 ? '#ffd0e6' : '#fff';
      for (let q = 0; q < 5; q++) { c.fillStyle = tone; c.beginPath(); c.arc(p.x + Math.cos(q * 2.4 + p.tone * 9) * 12 * p.r, p.y + Math.sin(q * 1.7 + p.tone * 5) * 12 * p.r, 2.6, 0, Math.PI * 2); c.fill(); c.fillStyle = '#f2c230'; c.beginPath(); c.arc(p.x + Math.cos(q * 2.4 + p.tone * 9) * 12 * p.r, p.y + Math.sin(q * 1.7 + p.tone * 5) * 12 * p.r, 1, 0, Math.PI * 2); c.fill(); }
    }
    c.lineJoin = 'round'; c.lineCap = 'butt';
    c.strokeStyle = col.dark ? '#8a744d' : '#d8bf86'; c.lineWidth = (EDGE + 4) * 2; c.stroke(sc.path);
    c.strokeStyle = '#f4f4f6'; c.lineWidth = (ROAD + 6) * 2; c.stroke(sc.path);
    c.strokeStyle = '#e5493f'; c.setLineDash([22, 22]); c.stroke(sc.path); c.setLineDash([]);
    c.strokeStyle = col.dark ? '#474c58' : '#6b7180'; c.lineWidth = ROAD * 2; c.stroke(sc.path);
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 3; c.setLineDash([26, 34]); c.stroke(sc.path); c.setLineDash([]);
    // The line: black and white squares across the road at the first point.
    c.save(); c.translate(tr.x[0], tr.y[0]); c.rotate(Math.atan2(tr.ty[0], tr.tx[0]));
    for (let r = 0; r < 12; r++) for (let q = 0; q < 2; q++) { c.fillStyle = (r + q) % 2 ? '#fff' : '#1b1d22'; c.fillRect(q * 8 - 8, -ROAD + r * 8, 8, 8); }
    c.restore();
    // Black marks where tyres slid.
    c.strokeStyle = 'rgba(15,16,20,.28)'; c.lineWidth = 4.5; c.lineCap = 'round'; c.beginPath();
    for (let q = 0; q < skids.length; q += 4) { c.moveTo(skids[q], skids[q + 1]); c.lineTo(skids[q + 2], skids[q + 3]); }
    c.stroke(); c.lineCap = 'butt';
    c.fillStyle = 'rgba(0,0,0,.24)';
    for (const car of g.cars) { c.beginPath(); c.ellipse(car.x + 3, car.y + 4, 17 * S, 11.5 * S, car.h, 0, Math.PI * 2); c.fill(); }
    for (const p of sc.props) if (p.kind !== 2 && p.x > vx0 - 60 && p.x < vx1 + 60 && p.y > vy0 - 30 && p.y < vy1 + 120) { c.beginPath(); c.ellipse(p.x + 4, p.y + 2, (p.kind === 0 ? 24 : 13) * p.r, (p.kind === 0 ? 16 : 9) * p.r, 0, 0, Math.PI * 2); c.fill(); }

    // Smoke, dust and tyre marks come from how the cars move.
    for (let i = 0; i < g.cars.length; i++) {
      const car = g.cars[i], co = Math.cos(car.h), si = Math.sin(car.h), vf = car.vx * co + car.vy * si, vl = -car.vx * si + car.vy * co;
      if (car.x < vx0 - 40 || car.x > vx1 + 40 || car.y < vy0 - 40 || car.y > vy1 + 40 || g.phase === 'count') continue;
      const slide = Math.abs(vl) > 62, spin = car.gas > 0 && vf < 90;
      if ((slide || spin || car.rough) && Math.random() < dt * (car.rough ? 26 : 34) && Math.hypot(car.vx, car.vy) > 25) {
        const bx = car.x - co * 14 + (Math.random() - 0.5) * 12, by = car.y - si * 14 + (Math.random() - 0.5) * 12;
        puffs.push({ x: bx, y: by, z: 4, vx: -car.vx * 0.12 + (Math.random() - 0.5) * 24, vy: -car.vy * 0.12 + (Math.random() - 0.5) * 24, vz: 16 + Math.random() * 14, t: 0, life: 0.5 + Math.random() * 0.3, r: 4 + Math.random() * 3, col: car.rough ? (col.dark ? '#a58d5e' : '#c9ad74') : '#f2f3f6' });
      }
      if (slide && !car.rough) for (const ly of [-8, 8]) { const x = car.x - co * 9 - si * ly, y = car.y - si * 9 + co * ly; skids.push(x - car.vx * dt, y - car.vy * dt, x, y); }
    }
    if (skids.length > 1400) skids.splice(0, skids.length - 1400);
    if (puffs.length > 160) puffs.splice(0, puffs.length - 160);

    // Everything that stands up, the far things first.
    c.setTransform(1, 0, 0, 1, 0, 0);
    const things: { y: number; f: () => void }[] = [];
    for (let q = 0; q < sc.tyres.length; q += 3) { const x = sc.tyres[q], y = sc.tyres[q + 1]; if (x < vx0 - 12 || x > vx1 + 12 || y < vy0 - 12 || y > vy1 + 20) continue; const tone = sc.tyres[q + 2]; things.push({ y, f: () => drawTyre(x, y, tone) }); }
    for (const p of sc.props) if (p.kind !== 2 && p.x > vx0 - 40 && p.x < vx1 + 40 && p.y > vy0 - 20 && p.y < vy1 + 110) things.push({ y: p.y, f: () => drawProp(p) });
    const seen: number[] = [];
    for (let i = 0; i < g.cars.length; i++) { const car = g.cars[i]; if (car.x < vx0 - 40 || car.x > vx1 + 40 || car.y < vy0 - 40 || car.y > vy1 + 70) continue; things.push({ y: car.y, f: () => { drawCar(car, i, i === g.me); if (car.spin > 0) dizzy(car); } }); seen.push(i); }
    // The arch over the line: two posts and a banner.
    {
      const nx = -tr.ty[0], ny = tr.tx[0], ax = tr.x[0] + nx * (ROAD + 12), ay = tr.y[0] + ny * (ROAD + 12), bx = tr.x[0] - nx * (ROAD + 12), by = tr.y[0] - ny * (ROAD + 12);
      if (Math.min(ax, bx) < vx1 + 20 && Math.max(ax, bx) > vx0 - 20 && Math.min(ay, by) < vy1 + 90 && Math.max(ay, by) > vy0 - 20) {
        const post = (x: number, y: number) => () => { c.fillStyle = '#e9ebf0'; c.fillRect(X(x) - 2.5 * k, Y(y, 64), 5 * k, Y(y) - Y(y, 64)); c.fillStyle = '#e5493f'; c.fillRect(X(x) - 2.5 * k, Y(y, 20), 5 * k, Y(y, 10) - Y(y, 20)); c.fillRect(X(x) - 2.5 * k, Y(y, 44), 5 * k, Y(y, 34) - Y(y, 44)); };
        things.push({ y: ay, f: post(ax, ay) }, { y: by, f: post(bx, by) });
        things.push({ y: Math.max(ay, by) + 1, f: () => {
          c.fillStyle = '#20232a'; c.beginPath(); c.moveTo(X(ax), Y(ay, 64)); c.lineTo(X(bx), Y(by, 64)); c.lineTo(X(bx), Y(by, 50)); c.lineTo(X(ax), Y(ay, 50)); c.closePath(); c.fill();
          for (let q = 0; q < 12; q++) { if (q % 2) continue; const f0 = q / 12, f1 = (q + 1) / 12; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(X(ax + (bx - ax) * f0), Y(ay + (by - ay) * f0, 64)); c.lineTo(X(ax + (bx - ax) * f1), Y(ay + (by - ay) * f1, 64)); c.lineTo(X(ax + (bx - ax) * f1), Y(ay + (by - ay) * f1, 57)); c.lineTo(X(ax + (bx - ax) * f0), Y(ay + (by - ay) * f0, 57)); c.closePath(); c.fill(); }
        } });
      }
    }
    things.sort((a, b) => a.y - b.y);
    for (const t of things) t.f();
    plates(g, dt, seen, names);

    for (let q = puffs.length - 1; q >= 0; q--) {
      const p = puffs[q]; p.t += dt;
      if (p.t >= p.life) { puffs.splice(q, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const f = p.t / p.life, px = X(p.x), py = Y(p.y, p.z);
      if (p.word) {
        const sz = (15 + 9 * Math.min(1, f * 5)) * u;
        c.save(); c.translate(px, py); c.rotate(-0.12); c.globalAlpha = 1 - f * f;
        c.font = `900 ${sz}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        c.lineWidth = 5 * u; c.strokeStyle = '#22252b'; c.strokeText(p.word, 0, 0); c.fillStyle = p.col; c.fillText(p.word, 0, 0);
        c.restore(); c.globalAlpha = 1;
      } else if (p.star) {
        c.fillStyle = alpha(p.col, 1 - f); c.beginPath();
        for (let s = 0; s < 10; s++) { const a = s * Math.PI / 5 + p.t * 6, r = (s % 2 ? 0.45 : 1) * p.r * k; if (s) c.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); else c.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); }
        c.closePath(); c.fill();
      } else { c.fillStyle = alpha(p.col, 0.7 * (1 - f)); c.beginPath(); c.arc(px, py, p.r * k * (0.7 + f * 1.3), 0, Math.PI * 2); c.fill(); }
    }

    // The small map with everybody on it.
    const ms = 84 * u, mx = 10 * u, my = 10 * u, sx = (ms - 14 * u) / (tr.x1 - tr.x0), sy = (ms - 14 * u) / (tr.y1 - tr.y0), mk = Math.min(sx, sy);
    c.fillStyle = 'rgba(12,14,18,.5)'; c.beginPath(); c.roundRect(mx, my, ms, ms * 0.86, 12 * u); c.fill();
    const ox = mx + (ms - (tr.x1 - tr.x0) * mk) / 2, oy = my + (ms * 0.86 - (tr.y1 - tr.y0) * mk) / 2;
    c.save(); c.translate(ox - tr.x0 * mk, oy - tr.y0 * mk); c.scale(mk, mk);
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3.4 * u / mk; c.lineJoin = 'round'; c.stroke(sc.mini);
    c.restore();
    const ord = order(g);
    for (let q = CARS - 1; q >= 0; q--) { const i = ord[q], car = g.cars[i]; if (!car) continue; c.fillStyle = COLOURS[i % COLOURS.length]; c.strokeStyle = i === g.me ? '#fff' : 'rgba(0,0,0,.5)'; c.lineWidth = (i === g.me ? 1.6 : 1) * u; c.beginPath(); c.arc(ox + (car.x - tr.x0) * mk, oy + (car.y - tr.y0) * mk, (i === g.me ? 4.2 : 3.2) * u, 0, Math.PI * 2); c.fill(); c.stroke(); }

    // The count before the start, large in the middle.
    const big = (s: string, grow: number, fill: string) => {
      c.save(); c.translate(cw / 2, ch * 0.4); c.scale(grow, grow);
      c.font = `900 ${84 * u}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = 12 * u; c.strokeStyle = '#22252b'; c.strokeText(s, 0, 0); c.fillStyle = fill; c.fillText(s, 0, 0);
      c.restore();
    };
    if (g.phase === 'count' && g.count < COUNT) { const n = Math.ceil(g.count), f = n - g.count; big(String(n), 1.25 - f * 0.35, ['#fff', '#e5493f', '#f2c230', '#f2c230'][n] ?? '#fff'); }
    else if (g.phase === 'race' && goT < 0.9) { c.globalAlpha = Math.min(1, (0.9 - goT) * 4); big('GO!', 1 + goT * 0.5, '#58d66a'); c.globalAlpha = 1; }
    // How fast: a small bar in the corner.
    const sp = Math.min(1, Math.hypot(me.vx, me.vy) / TOP), bw = 64 * u, bx0 = cw - bw - 12 * u, by0 = 14 * u;
    c.fillStyle = 'rgba(12,14,18,.5)'; c.beginPath(); c.roundRect(bx0 - 4 * u, by0 - 4 * u, bw + 8 * u, 16 * u, 8 * u); c.fill();
    c.fillStyle = sp > 0.85 ? '#e5493f' : sp > 0.5 ? '#f2c230' : '#58d66a'; c.beginPath(); c.roundRect(bx0, by0, Math.max(8 * u, bw * sp), 8 * u, 4 * u); c.fill();
  };

  const bump = (g: Game, hard: number) => {
    const me = g.cars[g.me]; if (!me) return;
    for (let q = 0; q < 6; q++) { const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 70; puffs.push({ x: me.x, y: me.y, z: 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 30 + Math.random() * 40, t: 0, life: 0.45 + Math.random() * 0.25, r: 4.5 + Math.random() * 2.5, col: '#ffd84a', star: true }); }
    if (hard > 90 && clock - lastWord > 1.1) { lastWord = clock; puffs.push({ x: me.x, y: me.y, z: 34, vx: 0, vy: 0, vz: 34, t: 0, life: 0.85, r: 0, col: '#ffd84a', word: WORDS[Math.floor(Math.random() * WORDS.length)] }); }
  };

  fit();
  return { draw, bump, fit, reset: () => { camSet = false; puffs.length = 0; skids.length = 0; goT = 9; lastPhase = ''; }, retheme: () => { col = readPal(cv); } };
}
/** The radius of a car, for a test that wants to know how near two cars may come. */
export const CAR_R = R;
