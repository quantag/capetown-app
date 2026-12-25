// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How Hanoi is drawn: wooden discs on brass pegs, on a carved table in front of a sunset (hanoiScene.ts). The field
 * is 400 units wide and as high as the canvas asks for. The view keeps where every disc is on the screen and lets it
 * travel to where the rules say it is: up off its peg, across, and down. The colours are the same in every skin.
 */
import { GOAL, allowed, topOf, type Game, type Peg } from '../lib/games/hanoi';
import { boat, brass, lantern, paintScene, table } from './hanoiScene';
import { alpha, darker, halo, lighter } from './paint';

export const W = 400;
const PEGS = [76, 200, 324];
const YELLOW = '#f2bf27', ORANGE = '#ee7f22', RED = '#dd3f43', ROSE = '#e0709c', VIOLET = '#8456c4', GREEN = '#7cb342', TEAL = '#23ab8e', BLUE = '#2450b8';
/** The colours from the smallest disc to the largest, for each size of the tower. */
const COLOURS: Record<number, string[]> = {
  4: [YELLOW, RED, TEAL, BLUE], 5: [YELLOW, ORANGE, RED, TEAL, BLUE], 6: [YELLOW, ORANGE, RED, VIOLET, TEAL, BLUE],
  7: [YELLOW, ORANGE, RED, ROSE, VIOLET, TEAL, BLUE], 8: [YELLOW, ORANGE, RED, ROSE, VIOLET, GREEN, TEAL, BLUE],
};

/** mid: where the pegs stand; disc: how thick a disc is; top: the tops of the pegs; hang: where a disc in the hand waits. */
export interface Plan { mid: number; disc: number; top: number; hang: number }
export function plan(h: number, n: number): Plan {
  const mid = table(h).mid, disc = Math.min(27, (mid - Math.max(64, h * 0.27)) / (n + 1.9)), top = mid - disc * (n + 0.9);
  return { mid, disc, top, hang: top - disc - 9 };
}
export const pegX = (p: number) => PEGS[p];
export const pegAt = (x: number): Peg => (x < (PEGS[0] + PEGS[1]) / 2 ? 0 : x < (PEGS[1] + PEGS[2]) / 2 ? 1 : 2);
/** Half the width of disc `d` of `n`. */
export const discR = (d: number, n: number) => 21 + (d - 1) * (36 / Math.max(1, n - 1));

/** What the player is doing: a disc taken off peg `sel`, held by a finger at `drag`, the peg the keys point at; `no` runs down after a move that is not allowed. */
export interface Hand { sel: Peg | -1; drag: { x: number; y: number } | null; at: Peg | -1; no: number }

export class HanoiView {
  /** For each disc the middle of its upper face. */
  private x: number[] = []; private y: number[] = [];
  private n = 0;
  private scene: HTMLCanvasElement | null = null;
  private pics = new Map<string, { cv: HTMLCanvasElement; ox: number; oy: number }>();
  private calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Discs that are still on their way. */
  moving = false;

  tick(dt: number, g: Game, h: number, hand: Hand) {
    const p = plan(h, g.n), fresh = this.n !== g.n;
    if (fresh) { this.n = g.n; this.x = Array(g.n + 1).fill(0); this.y = Array(g.n + 1).fill(0); }
    this.moving = false;
    const by = dt * 1100;
    const to = (a: number, b: number, s: number) => (Math.abs(b - a) <= s ? b : a + Math.sign(b - a) * s);
    g.pegs.forEach((peg, i) => peg.forEach((d, k) => {
      const held = hand.sel === i && k === peg.length - 1;
      const tx = held && hand.drag ? hand.drag.x : pegX(i), ty = held ? (hand.drag ? hand.drag.y - p.disc / 2 : p.hang) : p.mid - (k + 1) * p.disc;
      if (fresh) { this.x[d] = tx; this.y[d] = ty; return; }
      if (held && hand.drag) { const q = Math.min(1, dt * 30); this.x[d] += (tx - this.x[d]) * q; this.y[d] += (ty - this.y[d]) * q; this.moving = true; return; }
      // Another peg: first up over the pegs, then across, then down.
      if (Math.abs(this.x[d] - tx) > 0.5) { if (this.y[d] > p.hang + 0.5) this.y[d] = to(this.y[d], p.hang, by); else { this.y[d] = to(this.y[d], p.hang, by); this.x[d] = to(this.x[d], tx, by); } }
      else { this.x[d] = tx; this.y[d] = to(this.y[d], ty, by); }
      if (this.x[d] !== tx || this.y[d] !== ty) this.moving = true;
    }));
  }

  draw(c: CanvasRenderingContext2D, g: Game, h: number, hand: Hand, t: number) {
    const cw = c.canvas.width, ch = c.canvas.height, k = cw / W, p = plan(h, g.n), now = this.calm ? 0 : t;
    if (!this.scene || this.scene.width !== cw || this.scene.height !== ch) {
      this.scene = document.createElement('canvas'); this.scene.width = cw; this.scene.height = ch; this.pics.clear();
      const s = this.scene.getContext('2d')!; s.scale(k, k); paintScene(s, h, PEGS);
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.scene, 0, 0); c.restore();
    c.lineCap = 'round'; c.lineJoin = 'round';
    this.air(c, h, k, now);

    const carried = hand.sel >= 0 ? topOf(g, hand.sel as Peg) : 0;
    // Where the disc in the hand may go: a ring of light on the table and an arrow over the peg. The goal keeps a faint ring.
    const over = hand.drag ? pegAt(hand.drag.x) : hand.at;
    for (let i = 0; i < 3; i++) {
      const may = carried > 0 && allowed(g, hand.sel as Peg, i as Peg), aim = over === i, base = p.mid + 1;
      const ring = (a: number, colour: string) => { c.beginPath(); c.ellipse(pegX(i), base, 40, 10.5, 0, 0, Math.PI * 2); c.strokeStyle = alpha(colour, a * 0.35); c.lineWidth = 5; c.stroke(); c.strokeStyle = alpha(colour, a); c.lineWidth = 1.5; c.stroke(); };
      if (may) ring(aim || !hand.drag ? 0.75 + 0.25 * Math.sin(now / 180) : 0.45, '#ffe48f');
      else if (carried && aim && hand.sel !== i) ring(0.9, '#ff6a55');
      else if (i === GOAL || (hand.at === i && !carried)) ring(hand.at === i ? 0.8 : 0.4, '#ffe48f');
    }
    for (let i = 0; i < 3; i++) this.peg(c, pegX(i), p.top, p.mid);
    // Bottom discs first; after each one the part of its peg that stands out of the hole is drawn again.
    const order = Array.from({ length: g.n }, (_, i) => i + 1).filter((d) => d !== carried).sort((a, b) => this.y[b] - this.y[a]);
    for (const d of order) this.disc(c, d, g.n, p, k, 0);
    if (carried) {
      if (!hand.drag) for (let i = 0; i < 3; i++) if (i !== hand.sel && allowed(g, hand.sel as Peg, i as Peg)) this.arrow(c, pegX(i), p.top - 16 + 2 * Math.sin(now / 200));
      const x = this.x[carried], y = this.y[carried];
      halo(c, x, y + p.disc / 2, 48, '#ffe48f', 0.5);
      this.disc(c, carried, g.n, p, k, hand.no > 0 ? Math.sin(hand.no * 40) * 5 : 0);
      if (!this.calm) for (let i = 0; i < 9; i++) { const q = (t / 1500 + i * 0.37) % 1, sx = x + (((i * 53) % 90) - 45), sy = y + 26 - q * 46; this.star(c, sx, sy, 2.6 * Math.sin(q * Math.PI)); }
    }
  }

  /** What moves around the table: lanterns that swing, a boat, petals on the wind. */
  private air(c: CanvasRenderingContext2D, h: number, k: number, t: number) {
    const T = table(h), size = Math.min(1.15, h / 330);
    const bx = 262 + Math.sin(t / 17000) * 16, by = T.back - 41;
    const pic = (name: string, w: number, hh: number, ox: number, oy: number, paint: (c: CanvasRenderingContext2D) => void) => this.sprite(name, w, hh, ox, oy, k * 1.15, paint);
    const put = (s: { cv: HTMLCanvasElement; ox: number; oy: number }) => c.drawImage(s.cv, -s.ox, -s.oy, s.cv.width / (k * 1.15), s.cv.height / (k * 1.15));
    c.save(); c.translate(bx, by + Math.sin(t / 900) * 0.4); c.scale(0.9, 0.9); put(pic('boat', 26, 14, 13, 7, boat)); c.restore();
    for (const [x, off] of [[31, 0], [W - 31, 1.7]]) {
      halo(c, x, 20 + 16 * size, 42 * size, '#ff9a4a', 0.4 + 0.05 * Math.sin(t / 500 + off));
      c.save(); c.translate(x, 18); c.scale(size, size); c.translate(0, -14); c.rotate(Math.sin(t / 1500 + off) * 0.035); c.translate(0, 14); put(pic('lantern', 38, 76, 19, 18, lantern)); c.restore();
    }
    for (let i = 0; i < 5; i++) {
      const q = ((t / 15000) + i * 0.23) % 1, x = 60 + i * 47 + q * 90 + Math.sin(t / 900 + i) * 6, y = -8 + q * (T.back + 6);
      c.save(); c.translate(x, y); c.rotate(t / 1200 + i); c.globalAlpha = Math.min(1, q * 8, (1 - q) * 8) * 0.9; c.scale(1, 0.5 + 0.4 * Math.sin(t / 700 + i * 2));
      c.fillStyle = '#f7a8bf'; c.beginPath(); c.ellipse(0, 0, 2.7, 1.8, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
  }
  private sprite(name: string, w: number, hh: number, ox: number, oy: number, k: number, paint: (c: CanvasRenderingContext2D) => void) {
    let s = this.pics.get(name);
    if (!s) { const cv = document.createElement('canvas'); cv.width = Math.ceil(w * k); cv.height = Math.ceil(hh * k); const c = cv.getContext('2d')!; c.setTransform(k, 0, 0, k, ox * k, oy * k); paint(c); s = { cv, ox, oy }; this.pics.set(name, s); }
    return s;
  }

  private peg(c: CanvasRenderingContext2D, x: number, top: number, to: number) {
    const r = 4;
    if (to <= top + 2) return;
    c.beginPath(); c.moveTo(x - r, top + 5); c.lineTo(x - r, to); c.ellipse(x, to, r, 1.3, 0, Math.PI, 0, true); c.lineTo(x + r, top + 5); c.closePath();
    c.fillStyle = brass(c, x - r, x + r); c.fill(); c.strokeStyle = 'rgba(60,34,6,.75)'; c.lineWidth = 0.7; c.stroke();
    c.beginPath(); c.roundRect(x - r - 0.7, top + 4, r * 2 + 1.4, 3, 1.2); c.fill(); c.stroke();
    const g = c.createRadialGradient(x - 1.5, top - 2, 0.4, x, top, 5); g.addColorStop(0, '#fff6cf'); g.addColorStop(0.45, '#dcab4e'); g.addColorStop(1, '#7a5118');
    c.beginPath(); c.arc(x, top, 4.7, 0, Math.PI * 2); c.fillStyle = g; c.fill(); c.stroke();
  }

  private disc(c: CanvasRenderingContext2D, d: number, n: number, p: Plan, k: number, dx: number) {
    const x = this.x[d], y = this.y[d], r = discR(d, n), th = p.disc, s = this.sprite(`d${d}/${n}`, r * 2 + 12, th + r * 0.44 + 12, r + 6, r * 0.22 + 4, k, (q) => paintDisc(q, r, th, COLOURS[n][d - 1]));
    c.drawImage(s.cv, x + dx - s.ox, y - s.oy, s.cv.width / k, s.cv.height / k);
    const i = PEGS.findIndex((q) => Math.abs(q - x) < 1);
    if (i >= 0 && y > p.top) this.peg(c, PEGS[i], p.top, y + 0.6);
  }
  private arrow(c: CanvasRenderingContext2D, x: number, y: number) {
    halo(c, x, y, 16, '#ffe48f', 0.5);
    c.beginPath(); c.moveTo(x - 1.6, y - 8); c.lineTo(x + 1.6, y - 8); c.lineTo(x + 1.6, y); c.lineTo(x + 5, y); c.lineTo(x, y + 7); c.lineTo(x - 5, y); c.lineTo(x - 1.6, y); c.closePath(); c.fillStyle = '#fff3c0'; c.fill(); c.strokeStyle = 'rgba(150,95,15,.8)'; c.lineWidth = 0.8; c.stroke();
  }
  private star(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    if (r <= 0.05) return;
    c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * 0.28 : r; c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } c.closePath(); c.fillStyle = '#fff6cc'; c.fill();
  }
}

/** A thick wooden disc with a hole; (0, 0) is the middle of its upper face. */
function paintDisc(c: CanvasRenderingContext2D, r: number, th: number, colour: string) {
  const ry = r * 0.2, b = Math.min(2.2, th * 0.16);
  // The side, a little bulged, with a soft shadow under it.
  c.save(); c.shadowColor = 'rgba(25,6,2,.55)'; c.shadowBlur = 5; c.shadowOffsetY = 2.5;
  c.beginPath(); c.moveTo(-r + b, 0); c.bezierCurveTo(-r - b * 0.6, th * 0.2, -r - b * 0.6, th * 0.8, -r + b, th); c.ellipse(0, th, r - b, ry, 0, Math.PI, 0, true); c.bezierCurveTo(r + b * 0.6, th * 0.8, r + b * 0.6, th * 0.2, r - b, 0); c.closePath();
  const side = c.createLinearGradient(-r, 0, r, 0);
  side.addColorStop(0, darker(colour, 0.38)); side.addColorStop(0.22, colour); side.addColorStop(0.42, lighter(colour, 0.2)); side.addColorStop(0.7, darker(colour, 0.08)); side.addColorStop(1, darker(colour, 0.46));
  c.fillStyle = side; c.fill(); c.restore();
  c.save(); c.clip();
  const low = c.createLinearGradient(0, ry * 0.5, 0, th + ry); low.addColorStop(0, 'rgba(255,255,255,.14)'); low.addColorStop(0.35, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,.34)'); c.fillStyle = low; c.fillRect(-r - 3, 0, r * 2 + 6, th + ry + 2);
  // The grain of the wood runs around the disc.
  let s = Math.round(r * 97); const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  for (let i = 0; i < 20; i++) { const a = rnd() * 2.4 + 0.1, l = 0.25 + rnd() * 0.9; c.strokeStyle = alpha(rnd() < 0.65 ? darker(colour, 0.5) : lighter(colour, 0.5), 0.14 + rnd() * 0.16); c.lineWidth = 0.3 + rnd() * 0.45; c.beginPath(); c.ellipse(0, rnd() * th, r, ry, 0, a, a + l); c.stroke(); }
  c.restore();
  // The upper face.
  c.beginPath(); c.ellipse(0, 0, r - b * 0.6, ry, 0, 0, Math.PI * 2);
  const face = c.createLinearGradient(-r, -ry, r * 0.7, ry); face.addColorStop(0, lighter(colour, 0.12)); face.addColorStop(0.45, lighter(colour, 0.3)); face.addColorStop(1, darker(colour, 0.04)); c.fillStyle = face; c.fill();
  c.save(); c.clip(); for (let i = 0; i < 14; i++) { const y = (rnd() - 0.5) * ry * 2, x = (rnd() - 0.7) * r * 1.6; c.strokeStyle = alpha(darker(colour, 0.45), 0.12 + rnd() * 0.14); c.lineWidth = 0.35; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + r * 0.4, y - 0.7, x + r * 0.9, y); c.stroke(); } c.restore();
  c.strokeStyle = alpha(lighter(colour, 0.65), 0.75); c.lineWidth = 0.8; c.beginPath(); c.ellipse(0, 0.3, r - b * 0.8, ry - 0.3, 0, 0.12, Math.PI - 0.12); c.stroke();
  // The hole.
  c.beginPath(); c.ellipse(0, 0, 6.4, Math.min(2.6, ry * 0.52), 0, 0, Math.PI * 2); const hole = c.createLinearGradient(0, -2.6, 0, 2.6); hole.addColorStop(0, darker(colour, 0.78)); hole.addColorStop(1, darker(colour, 0.45)); c.fillStyle = hole; c.fill();
}
