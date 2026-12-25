// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The picture of Coconuts: a beach with four palms, bamboo chutes, the monkey with its basket, and the crab. All of
 * it is our own drawing. What stands still (sky, sea, sand, trunks, chutes) is painted once per time of day and
 * size and then only copied; the crowns of the palms are painted once too and only turned. The scene has its own
 * colours in every skin.
 *
 * The field is W units wide; its height follows the shape of the canvas (wide on a computer, tall on a phone).
 */
import { HALT, type Game, type Happened } from '../lib/games/coconuts';
import { blink, eye } from './cast';
import { darker, lighter, mix } from './paint';

export const W = 400;
const INK = '#1d1a2b', TAU = Math.PI * 2;
type C = CanvasRenderingContext2D;
type P = [number, number];

interface Look { sky: [string, string, string]; sea: [string, string]; sand: [string, string]; hill: string; far: string; leaf: string; cloud: string; sun: { x: number; y: number; r: number; c: string; glow: string }; night?: boolean; shade: string }
/** Morning, midday, evening, night: a new one with every hundred coconuts. */
const LOOKS: Look[] = [
  { sky: ['#5cc3ee', '#a9e3f2', '#fdf0cf'], sea: ['#2fb0c4', '#7fdcd2'], sand: ['#f8dfa4', '#e6bd74'], hill: '#5aa384', far: '#8fc6cf', leaf: '#3fa755', cloud: '#ffffff', sun: { x: 0.73, y: 0.19, r: 17, c: '#ffe27a', glow: '255,240,170' }, shade: '120,70,20' },
  { sky: ['#1f8fe0', '#55b9f2', '#c4ecfb'], sea: ['#1684c4', '#4fd0d8'], sand: ['#ffe9b8', '#efc983'], hill: '#3f9a63', far: '#6fb3d6', leaf: '#2f9e4a', cloud: '#ffffff', sun: { x: 0.5, y: 0.13, r: 16, c: '#fff3a8', glow: '255,250,200' }, shade: '120,70,20' },
  { sky: ['#5b3b8f', '#e0608a', '#ffc36b'], sea: ['#8a4f9c', '#ff9f77'], sand: ['#eab98a', '#c07f62'], hill: '#5a3f7d', far: '#9a5b98', leaf: '#3d7a50', cloud: '#ffb9a6', sun: { x: 0.62, y: 0.42, r: 26, c: '#ffd36a', glow: '255,180,90' }, shade: '70,20,60' },
  { sky: ['#0d1440', '#26347a', '#4a6bb0'], sea: ['#1b3a7a', '#3f7fae'], sand: ['#8f93b8', '#5f638f'], hill: '#1d2b5c', far: '#33488a', leaf: '#23704f', cloud: '#5b6fae', sun: { x: 0.7, y: 0.18, r: 17, c: '#f6f1d8', glow: '200,215,255' }, night: true, shade: '10,10,50' },
];
export const LOOKS_N = LOOKS.length;

interface Chute { from: P; to: P }
interface Plan { H: number; u: number; ground: number; sea: number; chutes: Chute[]; crowns: { x: number; y: number; s: number; foot: number }[] }
/** Where everything stands in a field of this height. */
export function plan(H: number): Plan {
  const u = Math.max(0.9, Math.min(1.28, H / 300)), ground = H - 36 * u;
  const up = ground - 132 * u, low = ground - 60 * u, lip = 200 - 72 * u;
  const left: Chute[] = [{ from: [44, up - 40 * u], to: [lip, up] }, { from: [22, low - 38 * u], to: [lip, low] }];
  const crowns = [{ x: 40, y: up - 58 * u, s: u, foot: 74 }, { x: 13, y: low - 55 * u, s: u * 0.86, foot: 30 }];
  const m = ([x, y]: P): P => [W - x, y];
  return {
    H, u, ground, sea: ground - 74 * u,
    chutes: [left[0], left[1], ...left.map((q) => ({ from: m(q.from), to: m(q.to) }))],
    crowns: [...crowns, ...crowns.map((k) => ({ ...k, x: W - k.x, foot: W - k.foot }))],
  };
}
/** The middle of a coconut on chute `c`, `p` of the way down. */
export function nutAt(pl: Plan, c: number, p: number): P {
  const q = pl.chutes[c], r = 8.6 * pl.u;
  return [q.from[0] + (q.to[0] - q.from[0]) * p, q.from[1] + (q.to[1] - q.from[1]) * p - r - 3 * pl.u];
}
/** The middle of the basket's opening when it is held under chute `c`. */
export function basketAt(pl: Plan, c: number): P {
  const q = pl.chutes[c], d = c < 2 ? 1 : -1;
  return [q.to[0] + d * 15 * pl.u, q.to[1] + 15 * pl.u];
}

/** `moonlit`: at night a coconut on its way is paler and has a rim of light, so that it stands out from the dark. */
function coconut(c: C, x: number, y: number, r: number, turn: number, moonlit = false) {
  c.save(); c.translate(x, y);
  if (moonlit) { c.beginPath(); c.arc(0, 0, r * 1.34, 0, TAU); c.fillStyle = 'rgba(255,238,190,.55)'; c.fill(); }
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = moonlit ? '#d39a63' : '#8a5530'; c.fill();
  c.save(); c.clip();
  c.beginPath(); c.arc(r * 0.25, r * 0.35, r * 1.02, 0, TAU); c.arc(-r * 0.12, -r * 0.18, r, 0, TAU, true); c.fillStyle = moonlit ? '#a06a3c' : '#623719'; c.fill();
  c.rotate(turn);
  c.strokeStyle = moonlit ? '#9a6236' : '#6b3f20'; c.lineWidth = r * 0.12; c.beginPath();
  for (const a of [-0.55, 0, 0.55]) { c.moveTo(-r, a * r * 1.3); c.quadraticCurveTo(0, a * r * 0.7, r, a * r * 1.3); }
  c.stroke();
  c.fillStyle = '#3a1f0e'; for (const [a, b] of [[0.38, -0.24], [0.38, 0.24], [0.72, 0]]) { c.beginPath(); c.arc(a * r, b * r, r * 0.15, 0, TAU); c.fill(); }
  c.restore();
  c.beginPath(); c.ellipse(-r * 0.36, -r * 0.46, r * 0.26, r * 0.14, -0.6, 0, TAU); c.fillStyle = '#cf9a6a'; c.fill();
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.strokeStyle = INK; c.lineWidth = r * 0.2; c.stroke();
  c.restore();
}
/** One half of a cracked coconut, open side up. */
function half(c: C, x: number, y: number, r: number, turn: number) {
  c.save(); c.translate(x, y); c.rotate(turn); c.lineWidth = r * 0.2; c.strokeStyle = INK; c.lineJoin = 'round';
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI); c.closePath(); c.fillStyle = '#8a5530'; c.fill(); c.stroke();
  c.beginPath(); c.ellipse(0, 0, r, r * 0.34, 0, 0, TAU); c.fillStyle = '#fffaf0'; c.fill(); c.stroke();
  c.beginPath(); c.ellipse(0, r * 0.05, r * 0.6, r * 0.17, 0, 0, TAU); c.fillStyle = '#dfeef0'; c.fill();
  c.restore();
}

/** One palm leaf from the middle outwards: a bent spine with leaflets that hang down. */
function leaf(c: C, a: number, len: number, tone: string, w: number) {
  const ex = Math.cos(a) * len, ey = Math.sin(a) * len * 0.72 + len * 0.36, mx = Math.cos(a) * len * 0.56, my = Math.sin(a) * len * 0.95 - len * 0.12;
  const at = (t: number): P => [2 * t * (1 - t) * mx + t * t * ex, 2 * t * (1 - t) * my + t * t * ey];
  const n = 11, side = (s: number) => {
    const pts: P[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, [x, y] = at(t), [x2, y2] = at(Math.min(1, t + 0.03)), [x1, y1] = at(Math.max(0, t - 0.03));
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, wide = w * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7;
      const nx = -dy / l * s, ny = dx / l * s;
      // The tip of a leaflet points along the leaf, then the edge cuts back in towards the spine.
      pts.push([x + nx * wide * 0.42, y + ny * wide * 0.42], [x + nx * wide + dx / l * w * 0.62, y + ny * wide + dy / l * w * 0.62 + w * 0.14]);
    }
    return pts;
  };
  const path = (pts: P[], back = false) => { for (const [x, y] of back ? pts.reverse() : pts) c.lineTo(x, y); };
  c.beginPath(); c.moveTo(0, 0); path(side(1)); c.lineTo(ex, ey); path(side(-1), true); c.closePath();
  c.fillStyle = tone; c.fill(); c.strokeStyle = darker(tone, 0.62); c.lineWidth = 1.1; c.lineJoin = 'round'; c.stroke();
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(mx, my, ex, ey); c.strokeStyle = lighter(tone, 0.35); c.lineWidth = 1.5; c.stroke();
}
function crown(c: C, tone: string) {
  const back = [-2.75, -2.2, -1.57, -0.95, -0.4], front = [-3.3, -2.5, -0.65, 0.16, 2.72, 0.42];
  for (const a of back) leaf(c, a, 44, darker(tone, 0.22), 8);
  for (const [x, y] of [[-7, 5], [7, 6], [0, 9]]) coconut(c, x, y, 6.4, x);
  for (const a of front) leaf(c, a, 47, tone, 8.5);
}

const sheet = (w: number, h: number) => { const e = document.createElement('canvas'); e.width = Math.max(1, Math.round(w)); e.height = Math.max(1, Math.round(h)); return e; };

interface Bit { kind: 'crack' | 'crab' | 'plus' | 'dust'; x: number; y: number; c: number; age: number; life: number }

export class CoconutsView {
  private time = 0;
  private pl: Plan = plan(300);
  private baked = new Map<number, HTMLCanvasElement>();
  private tops = new Map<number, HTMLCanvasElement>();
  private size = '';
  private look = -1;
  private before = -1;
  private fade = 1;
  /** Where the basket is drawn; it glides to where the rules have it. */
  private hand: P | null = null;
  private side = -1;
  private bits: Bit[] = [];
  /** How much each crown still shakes, how much the basket gives after a catch, and the monkey's mood. */
  private shake = [0, 0, 0, 0];
  private give = 0;
  private sad = 0;
  private glad = 0;
  private crab = 0;

  clear() { this.bits = []; this.hand = null; this.sad = this.glad = this.give = this.crab = 0; this.shake = [0, 0, 0, 0]; }

  /** What the rules just did, turned into things to see. */
  happened(g: Game, w: Happened) {
    const { pl } = this;
    if (w.started) this.shake[g.last] = 1;
    if (w.caught) { this.give = 1; const [x, y] = basketAt(pl, g.at); this.bits.push({ kind: 'plus', x, y: y - 16 * pl.u, c: g.at, age: 0, life: 0.6 }); }
    if (w.gift) this.glad = 2.2;
    if (w.miss) {
      const q = pl.chutes[w.miss.c], x = q.to[0] + (w.miss.c < 2 ? 9 : -9) * pl.u;
      this.sad = HALT + 0.5;
      this.bits.push({ kind: w.miss.crab ? 'crab' : 'crack', x, y: q.to[1], c: w.miss.c, age: 0, life: w.miss.crab ? 2.4 : 3 });
    }
  }
  tick(dt: number, g: Game) {
    this.time += dt;
    this.fade = Math.min(1, this.fade + dt / 1.4);
    this.give = Math.max(0, this.give - dt * 6); this.sad = Math.max(0, this.sad - dt); this.glad = Math.max(0, this.glad - dt);
    this.crab += ((g.crab > 0 && !this.bits.some((b) => b.kind === 'crab') ? 1 : 0) - this.crab) * Math.min(1, dt * 7);
    this.shake = this.shake.map((v) => Math.max(0, v - dt * 2.4));
    for (const b of this.bits) b.age += dt;
    this.bits = this.bits.filter((b) => b.age < b.life);
    const to = basketAt(this.pl, g.at);
    if (!this.hand) this.hand = [...to];
    // Quick enough that the basket is there before the eye can doubt it.
    const pull = 1 - Math.exp(-dt * 34);
    this.hand[0] += (to[0] - this.hand[0]) * pull; this.hand[1] += (to[1] - this.hand[1]) * pull;
    this.side += ((g.at < 2 ? -1 : 1) - this.side) * (1 - Math.exp(-dt * 26));
  }

  draw(c: C, g: Game) {
    const pw = c.canvas.width, ph = c.canvas.height, k = pw / W, size = `${pw}x${ph}`;
    if (size !== this.size) { this.size = size; this.pl = plan(ph / k); this.baked.clear(); this.tops.clear(); this.hand = [...basketAt(this.pl, g.at)]; }
    const pl = this.pl, u = pl.u, want = Math.floor(g.score / 100) % LOOKS.length;
    if (want !== this.look) { this.before = this.look; this.look = want; this.fade = this.before < 0 ? 1 : 0; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    if (this.fade < 1) { c.drawImage(this.scene(this.before, k), 0, 0); c.globalAlpha = this.fade; }
    c.drawImage(this.scene(this.look, k), 0, 0); c.globalAlpha = 1;
    c.setTransform(k, 0, 0, k, 0, 0);
    this.moving(c, LOOKS[want]);
    // The crowns: the lower palm of each side stands in front.
    for (const i of [0, 2, 1, 3]) {
      const q = pl.crowns[i], top = this.top(want, k), r = 62;
      const sway = Math.sin(this.time * 1.1 + i * 1.9) * 0.025 + Math.sin(this.time * 30) * 0.05 * this.shake[i];
      c.save(); c.translate(q.x, q.y); c.scale((i < 2 ? 1 : -1) * q.s, q.s); c.rotate(sway); c.drawImage(top, -r, -r, r * 2, r * 2); c.restore();
    }
    for (const b of this.bits) if (b.kind === 'crack') this.crack(c, b);
    this.crabHome(c);
    this.monkey(c, g);
    for (const n of g.nuts) {
      const r = 8.6 * u, dir = n.c < 2 ? 1 : -1;
      let [x, y] = nutAt(pl, n.c, n.p);
      if (n.off > 0) { x += dir * n.off * 60 * u; y += (n.off * 60 + 420 * n.off * n.off) * u; }
      else if (n.p < 0.06) { y -= (1 - n.p / 0.06) * 13 * u; }
      coconut(c, x, y, r, n.p * (pl.chutes[n.c].to[0] - pl.chutes[n.c].from[0]) / r, LOOKS[want].night);
    }
    for (const b of this.bits) if (b.kind === 'crab') this.thief(c, b); else if (b.kind === 'plus') this.plus(c, b);
  }

  private top(i: number, k: number) {
    let e = this.tops.get(i);
    if (!e) { const s = 124 * k * this.pl.u; e = sheet(s, s); const c = e.getContext('2d')!; c.scale(s / 124, s / 124); c.translate(62, 62); crown(c, LOOKS[i].leaf); this.tops.set(i, e); }
    return e;
  }

  /** Everything that stands still, painted once. */
  private scene(i: number, k: number) {
    let e = this.baked.get(i);
    if (e) return e;
    e = sheet(W * k, this.pl.H * k); this.baked.set(i, e);
    const c = e.getContext('2d')!, L = LOOKS[i], { H, u, ground, sea, chutes, crowns } = this.pl;
    c.scale(k, k);
    const sky = c.createLinearGradient(0, 0, 0, sea); sky.addColorStop(0, L.sky[0]); sky.addColorStop(0.55, L.sky[1]); sky.addColorStop(1, L.sky[2]);
    c.fillStyle = sky; c.fillRect(0, 0, W, sea + 1);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    if (L.night) for (let n = 0; n < 70; n++) { c.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.7})`; c.beginPath(); c.arc(rnd() * W, rnd() * sea * 0.85, 0.4 + rnd() * 0.9, 0, TAU); c.fill(); }
    // The sun or the moon, with its light.
    const sx = L.sun.x * W, sy = L.sun.y * H, glow = c.createRadialGradient(sx, sy, 0, sx, sy, L.sun.r * 5);
    glow.addColorStop(0, `rgba(${L.sun.glow},.75)`); glow.addColorStop(0.3, `rgba(${L.sun.glow},.28)`); glow.addColorStop(1, `rgba(${L.sun.glow},0)`);
    c.save(); c.beginPath(); c.rect(0, 0, W, sea); c.clip();
    c.fillStyle = glow; c.fillRect(0, 0, W, sea);
    c.beginPath(); c.arc(sx, sy, L.sun.r, 0, TAU); c.fillStyle = L.sun.c; c.fill();
    if (L.night) { c.fillStyle = 'rgba(150,150,170,.35)'; for (const [a, b, r] of [[-5, -4, 3.4], [6, 3, 2.6], [-2, 7, 2]]) { c.beginPath(); c.arc(sx + a, sy + b, r, 0, TAU); c.fill(); } }
    c.restore();
    // The flat mountain of home, far away, with its cloth of cloud, and a green island nearer by.
    const far = c.createLinearGradient(0, sea - 62 * u, 0, sea); far.addColorStop(0, L.far); far.addColorStop(1, mix(L.far, L.sky[2], 0.45));
    c.fillStyle = far; c.beginPath(); c.moveTo(96, sea);
    for (const [x, y] of [[112, 12], [124, 20], [138, 45], [146, 52], [178, 54], [214, 52], [240, 54], [247, 46], [258, 24], [268, 19], [276, 33], [285, 37], [294, 20], [312, 7], [326, 0]]) c.lineTo(x, sea - y * u);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath();
    for (const [x, a, b] of [[156, 44, 26], [172, 47, 30], [190, 45, 24], [207, 46, 32], [224, 47, 27]]) { c.moveTo(x, sea - a * u); c.lineTo(x - 3, sea - b * u); } c.stroke();
    c.fillStyle = L.cloud; c.globalAlpha = L.night ? 0.55 : 0.92; c.beginPath();
    for (const [x, y, r] of [[150, 53, 5], [161, 56, 7], [174, 56, 6], [188, 57, 8], [203, 55, 6.5], [217, 57, 7], [231, 55, 6], [240, 53, 4]]) { c.moveTo(x + r * 1.5, sea - y * u); c.ellipse(x, sea - y * u, r * 1.5, r * 0.72, 0, 0, TAU); } c.fill(); c.globalAlpha = 1;
    // Sea.
    const water = c.createLinearGradient(0, sea, 0, ground - 10 * u); water.addColorStop(0, L.sea[0]); water.addColorStop(1, L.sea[1]);
    c.fillStyle = water; c.fillRect(0, sea, W, ground - sea + 10);
    const path = c.createLinearGradient(sx - 40, 0, sx + 40, 0); path.addColorStop(0, `rgba(${L.sun.glow},0)`); path.addColorStop(0.5, `rgba(${L.sun.glow},.5)`); path.addColorStop(1, `rgba(${L.sun.glow},0)`);
    c.fillStyle = path; for (let y = sea + 2; y < ground - 14 * u; y += 4.2 * u) { const w = 13 + rnd() * 20; c.fillRect(sx - w + rnd() * 8 - 4, y, w * 2, 1.6 * u); }
    // The beach: a wet edge, dry sand, dots and ripples, a starfish and two shells.
    const edge = (y: number, bow: number) => { c.beginPath(); c.moveTo(0, y - bow); c.bezierCurveTo(W * 0.25, y + bow, W * 0.4, y + bow * 0.4, W * 0.55, y + bow); c.bezierCurveTo(W * 0.72, y + bow * 1.6, W * 0.85, y - bow, W, y - bow * 0.6); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); };
    edge(ground - 20 * u, 4 * u); c.fillStyle = 'rgba(255,255,255,.75)'; c.fill();
    edge(ground - 17 * u, 4 * u); c.fillStyle = darker(L.sand[1], 0.08); c.fill();
    const sand = c.createLinearGradient(0, ground - 14 * u, 0, H); sand.addColorStop(0, L.sand[0]); sand.addColorStop(1, L.sand[1]);
    edge(ground - 12 * u, 4 * u); c.fillStyle = sand; c.fill();
    for (let n = 0; n < 90; n++) { c.fillStyle = n % 3 ? `rgba(${L.shade},.16)` : 'rgba(255,255,255,.3)'; c.beginPath(); c.arc(rnd() * W, ground - 6 * u + rnd() * (H - ground + 4 * u), 0.5 + rnd() * 0.7, 0, TAU); c.fill(); }
    c.save(); c.translate(262, H - 11 * u); c.scale(u, u); c.rotate(0.3); c.beginPath(); for (let n = 0; n < 10; n++) { const r = n % 2 ? 2.8 : 7, a = n / 10 * TAU; c.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8); } c.closePath(); c.lineJoin = 'round'; c.fillStyle = L.night ? '#b3617e' : '#f0705a'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke(); c.restore();
    // Trunks: the tall palm of each side behind, the short one in front.
    const trunk = (n: number) => {
      const q = crowns[n], foot = ground + (n % 2 ? 9 : -3) * u, w = 6.2 * q.s, d = n < 2 ? 1 : -1, tone = L.night ? mix('#a8764a', '#2a2f66', 0.42) : '#a8764a';
      const cx = q.foot - d * 6, cy = (q.y + foot) / 2, at = (t: number): P => [(1 - t) ** 2 * q.foot + 2 * t * (1 - t) * cx + t * t * q.x, (1 - t) ** 2 * foot + 2 * t * (1 - t) * cy + t * t * q.y];
      c.fillStyle = `rgba(${L.shade},.25)`; c.beginPath(); c.ellipse(q.foot + d * 6, foot + 1, 20 * u, 4 * u, 0, 0, TAU); c.fill();
      const l: P[] = [], r: P[] = [], N = 14;
      for (let j = 0; j <= N; j++) { const t = j / N, [x, y] = at(t), h = w * (1.5 - 0.62 * t) * (j === 0 ? 1.25 : 1); l.push([x - h, y]); r.push([x + h, y]); }
      c.beginPath(); for (const [x, y] of l) c.lineTo(x, y); for (const [x, y] of [...r].reverse()) c.lineTo(x, y); c.closePath(); c.fillStyle = tone; c.fill();
      c.save(); c.clip(); c.fillStyle = darker(tone, 0.22); c.beginPath(); r.forEach(([x, y]) => c.lineTo(x + 1, y)); [...r].reverse().forEach(([x, y], j) => c.lineTo(x - w * (0.7 + 0.03 * j), y)); c.closePath(); c.fill();
      c.strokeStyle = darker(tone, 0.42); c.lineWidth = 1.3 * u; c.beginPath(); for (let j = 1; j < N; j++) { const [x, y] = l[j], [x2] = r[j]; c.moveTo(x, y); c.quadraticCurveTo((x + x2) / 2, y + 4 * u, x2, y); } c.stroke(); c.restore();
      c.beginPath(); for (const [x, y] of l) c.lineTo(x, y); for (const [x, y] of [...r].reverse()) c.lineTo(x, y); c.closePath(); c.strokeStyle = INK; c.lineWidth = 1.7; c.lineJoin = 'round'; c.stroke();
    };
    /** A bamboo chute on two props, tied with rope. */
    const chute = (n: number) => {
      const { from: [x0, y0], to: [x1, y1] } = chutes[n], tone = L.night ? '#8f9a58' : '#d9c25a', d = n < 2 ? 1 : -1, foot = ground + (n % 2 ? 4 : -4) * u;
      const at = (t: number): P => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      const pole = (a: P, b: P, w: number, col: string) => { c.lineCap = 'round'; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = INK; c.lineWidth = w + 2.6; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
      const [px, py] = at(0.74);
      pole([px - d * 3 * u, n % 2 ? foot : chutes[n + 1].from[1] + (chutes[n + 1].to[1] - chutes[n + 1].from[1]) * 0.72], [px, py], 3.4 * u, darker(tone, 0.28));
      pole([x0 - d * 6, y0 - 2.6 * u], [x1, y1], 6 * u, tone);
      c.lineWidth = 1.7 * u; c.strokeStyle = lighter(tone, 0.45); c.beginPath(); c.moveTo(x0, y0 - 1.6 * u); c.lineTo(x1 - d * 3, y1 - 1.8 * u); c.stroke();
      c.strokeStyle = darker(tone, 0.45); c.lineWidth = 1.4 * u; c.beginPath(); for (const t of [0.16, 0.38, 0.6, 0.84]) { const [x, y] = at(t); c.moveTo(x + d * 1.2, y - 3 * u); c.lineTo(x - d * 1.2, y + 3 * u); } c.stroke();
      c.strokeStyle = '#f6ead0'; c.lineWidth = 1.9 * u; c.beginPath(); for (const o of [-2.4, 0, 2.4]) { c.moveTo(px + o * u, py - 4.4 * u); c.lineTo(px + (o - d * 1.4) * u, py + 4.6 * u); } c.stroke();
      c.beginPath(); c.arc(x1, y1, 3.6 * u, 0, TAU); c.fillStyle = darker(tone, 0.12); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke(); c.beginPath(); c.arc(x1, y1, 1.5 * u, 0, TAU); c.fillStyle = darker(tone, 0.6); c.fill();
    };
    trunk(0); trunk(2); chute(0); chute(2); trunk(1); trunk(3); chute(1); chute(3);
    return e;
  }

  /** Clouds that drift, foam at the edge of the water, fireflies at night. */
  private moving(c: C, L: Look) {
    const { u, H, ground } = this.pl, t = this.time;
    c.fillStyle = L.cloud; c.globalAlpha = L.night ? 0.35 : 0.8;
    for (const [x, y, s, v] of [[70, 0.1, 1, 3], [250, 0.06, 0.8, 2.2], [330, 0.25, 0.7, 2.6]]) {
      const cx = ((x + t * v) % (W + 90)) - 45, cy = y * H;
      c.beginPath(); for (const [a, b, r] of [[-15, 2, 7], [-5, -3, 10], [7, -1, 9], [17, 3, 6]]) { c.moveTo(cx + a * s + r * s, cy + b * s); c.arc(cx + a * s, cy + b * s, r * s, 0, TAU); } c.roundRect(cx - 21 * s, cy + 1 * s, 44 * s, 8 * s, 4 * s); c.fill();
    }
    c.globalAlpha = 0.55; c.strokeStyle = '#fff'; c.lineWidth = 1.5 * u; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 7; i++) { const x = (i * 61 + 20 + Math.sin(t * 0.7 + i) * 7) % W, y = ground - (30 + (i * 17) % 34) * u; c.moveTo(x - 7, y); c.quadraticCurveTo(x, y - 2.6 * u, x + 7, y); }
    c.stroke(); c.globalAlpha = 1;
    if (L.night) for (let i = 0; i < 9; i++) { const x = 200 + Math.sin(t * 0.4 + i * 2.1) * (60 + i * 14), y = ground - (30 + i * 13) * u + Math.sin(t * 0.9 + i) * 9, a = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7); c.fillStyle = `rgba(240,255,140,${0.25 * a})`; c.beginPath(); c.arc(x, y, 4.5, 0, TAU); c.fill(); c.fillStyle = `rgba(250,255,190,${a})`; c.beginPath(); c.arc(x, y, 1.2, 0, TAU); c.fill(); }
  }

  private basket(c: C, x: number, y: number, u: number, full: number, front: boolean) {
    const w = 23 * u, h = 25 * u;
    c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 1.8 * u;
    if (!front) { c.beginPath(); c.ellipse(x, y, w, 6 * u, 0, 0, TAU); c.fillStyle = '#7a4a1e'; c.fill(); c.stroke(); return; }
    // What has been caught lies in it, up to a small heap.
    const heap: P[] = [[-9, 2], [9, 2], [0, 0], [-5, -6], [6, -6]];
    c.save(); c.beginPath(); c.rect(x - w, y - 40 * u, w * 2, 40 * u); c.ellipse(x, y, w - 1, 6 * u, 0, 0, Math.PI); c.clip();
    for (let i = 0; i < Math.min(full, heap.length); i++) coconut(c, x + heap[i][0] * u, y + heap[i][1] * u, 7.4 * u, i * 2);
    c.restore();
    const body = () => { c.beginPath(); c.moveTo(x - w, y); c.ellipse(x, y, w, 6 * u, 0, Math.PI, 0, true); c.quadraticCurveTo(x + w * 0.95, y + h, x + w * 0.6, y + h); c.lineTo(x - w * 0.6, y + h); c.quadraticCurveTo(x - w * 0.95, y + h, x - w, y); c.closePath(); };
    body(); c.fillStyle = '#e0a24c'; c.fill();
    c.save(); c.clip();
    for (let row = 0; row < 4; row++) for (let i = -4; i <= 4; i++) { c.fillStyle = (row + i) & 1 ? '#c98534' : '#efbb68'; c.beginPath(); c.roundRect(x + (i * 7 - 3.2) * u, y + (4 + row * 6 + (1 - (i / 4) ** 2) * 2.4) * u, 6.2 * u, 4.6 * u, 1.6 * u); c.fill(); }
    c.fillStyle = 'rgba(60,20,0,.2)'; c.fillRect(x + w * 0.45, y, w, h); c.restore();
    body(); c.stroke();
    c.beginPath(); c.ellipse(x, y, w + 0.5 * u, 6.4 * u, 0, Math.PI * 1.02, -Math.PI * 0.02, true); c.lineWidth = 5 * u; c.strokeStyle = INK; c.stroke(); c.lineWidth = 2.7 * u; c.strokeStyle = '#f4c878'; c.stroke();
  }

  private monkey(c: C, g: Game) {
    const { u, ground } = this.pl, t = this.time, hand = this.hand ?? basketAt(this.pl, g.at), s = this.side, sad = this.sad > 0 || g.phase === 'over', glad = this.glad > 0;
    const fur = '#8b5631', dark = '#6d3f20', skin = '#f3c795';
    const hop = glad ? Math.abs(Math.sin(t * 9)) * 9 * u : 0, breath = Math.sin(t * 3) * 0.8 * u;
    const bx = 200 + s * 5 * u, foot = ground + 5 * u - hop, by = foot - 34 * u, hx = 200 + s * 9 * u, hy = foot - 78 * u + breath + (sad ? 3 * u : 0);
    const bkY = hand[1] + this.give * 4 * u - hop;
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.fillStyle = 'rgba(40,20,20,.22)'; c.beginPath(); c.ellipse(200, ground + 7 * u, 30 * u, 5 * u, 0, 0, TAU); c.fill();
    const limb = (pts: () => void, w: number, col: string) => { c.beginPath(); pts(); c.strokeStyle = INK; c.lineWidth = w + 3.2 * u; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
    // The tail curls behind, on the side away from the basket.
    const d = s < 0 ? 1 : -1, wag = Math.sin(t * 2.2) * 4 * u;
    limb(() => { c.moveTo(bx + d * 10 * u, foot - 18 * u); c.bezierCurveTo(bx + d * 44 * u, foot - 10 * u, bx + d * 50 * u + wag, foot - 46 * u, bx + d * 34 * u + wag, foot - 50 * u); c.bezierCurveTo(bx + d * 23 * u + wag, foot - 52 * u, bx + d * 24 * u + wag, foot - 37 * u, bx + d * 33 * u + wag, foot - 39 * u); }, 4.6 * u, fur);
    this.basket(c, hand[0], bkY, u, 0, false);
    // Legs and feet.
    for (const q of [-1, 1]) {
      limb(() => { c.moveTo(bx + q * 9 * u, foot - 20 * u); c.quadraticCurveTo(200 + q * 18 * u, foot - 13 * u, 200 + q * 13 * u, foot - 3 * u); }, 8 * u, dark);
      c.beginPath(); c.ellipse(200 + q * 17 * u, foot - 1.5 * u, 10 * u, 4.8 * u, 0, 0, TAU); c.fillStyle = skin; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.7 * u; c.stroke();
    }
    // The body with a red waistcoat.
    c.beginPath(); c.ellipse(bx, by, 20 * u, 24 * u, 0, 0, TAU); c.fillStyle = fur; c.fill();
    c.save(); c.clip(); c.beginPath(); c.ellipse(bx + s * 3 * u, by + 5 * u, 12.5 * u, 17 * u, 0, 0, TAU); c.fillStyle = skin; c.fill();
    c.fillStyle = '#e2483d'; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(bx + q * 26 * u, by - 26 * u); c.lineTo(bx + q * (3 + s * q * 2) * u, by - 24 * u); c.quadraticCurveTo(bx + q * (13 + s * q * 3) * u, by - 4 * u, bx + q * (10 + s * q * 3) * u, by + 10 * u); c.lineTo(bx + q * 26 * u, by + 12 * u); c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.4 * u; c.stroke(); }
    c.fillStyle = '#ffd257'; for (const y of [-7, 2]) { c.beginPath(); c.arc(bx + (15 + s * 3) * u, by + y * u, 1.6 * u, 0, TAU); c.fill(); }
    c.restore(); c.beginPath(); c.ellipse(bx, by, 20 * u, 24 * u, 0, 0, TAU); c.strokeStyle = INK; c.lineWidth = 1.9 * u; c.stroke();
    // The arm further away, behind the head when it reaches up.
    const grip = (q: number): P => [hand[0] + q * 21 * u, bkY + 7 * u], near = s < 0 ? -1 : 1;
    const arm = (from: P, to: P, bend: number) => { const mx = (from[0] + to[0]) / 2 + bend * 0.4, my = (from[1] + to[1]) / 2 + Math.abs(bend); limb(() => { c.moveTo(...from); c.quadraticCurveTo(mx, my, ...to); }, 7.4 * u, fur); c.beginPath(); c.arc(to[0], to[1], 5 * u, 0, TAU); c.fillStyle = skin; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6 * u; c.stroke(); };
    arm([bx + near * 14 * u, by - 14 * u], grip(near), near * 9 * u);
    // Reaching up, both arms go behind the head, so that the face stays in sight.
    const far = () => arm([bx - near * 10 * u, by - 13 * u], grip(-near), near * 7 * u), up = hand[1] < hy + 4 * u;
    if (up) far();
    // Head: ears, face, tuft.
    const next = g.nuts.reduce<{ c: number; p: number } | null>((a, n) => (!a || n.p > a.p ? n : a), null);
    let lx = s * 0.8, ly = -0.2; if (next) { const [nx, ny] = nutAt(this.pl, next.c, next.p), l = Math.hypot(nx - hx, ny - hy) || 1; lx = (nx - hx) / l; ly = (ny - hy) / l; }
    if (sad) { ly = 0.8; lx = s * 0.6; }
    for (const q of [-1, 1]) { c.beginPath(); c.arc(hx + q * 24 * u, hy - 1 * u, 9.6 * u, 0, TAU); c.fillStyle = fur; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.9 * u; c.stroke(); c.beginPath(); c.arc(hx + q * 24 * u, hy - 0.5 * u, 5.4 * u, 0, TAU); c.fillStyle = '#eda98a'; c.fill(); }
    c.fillStyle = fur; c.strokeStyle = INK; c.lineWidth = 1.7 * u; c.beginPath(); c.moveTo(hx - 7 * u, hy - 20 * u); c.quadraticCurveTo(hx - 8 * u, hy - 32 * u, hx - 1 * u, hy - 28 * u); c.quadraticCurveTo(hx + 3 * u, hy - 37 * u, hx + 5 * u, hy - 28 * u); c.quadraticCurveTo(hx + 12 * u, hy - 30 * u, hx + 8 * u, hy - 19 * u); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(hx, hy, 24 * u, 23 * u, 0, 0, TAU); c.fillStyle = fur; c.fill();
    const fx = hx + s * 3.6 * u;
    c.save(); c.clip(); c.fillStyle = lighter(fur, 0.16); c.beginPath(); c.ellipse(hx - 9 * u, hy - 15 * u, 7 * u, 4 * u, -0.5, 0, TAU); c.fill();
    c.fillStyle = skin; c.beginPath(); c.arc(fx - 7.4 * u, hy - 4 * u, 9.6 * u, 0, TAU); c.arc(fx + 7.4 * u, hy - 4 * u, 9.6 * u, 0, TAU); c.fill(); c.beginPath(); c.ellipse(fx, hy + 9 * u, 16.5 * u, 11.5 * u, 0, 0, TAU); c.fill(); c.restore();
    c.beginPath(); c.ellipse(hx, hy, 24 * u, 23 * u, 0, 0, TAU); c.strokeStyle = INK; c.lineWidth = 1.9 * u; c.stroke();
    const shut = blink(t, 2) || glad;
    for (const q of [-1, 1]) eye(c, fx + q * 6.8 * u, hy - 4.5 * u, 5.4 * u, lx, ly, shut);
    c.strokeStyle = dark; c.lineWidth = 2.2 * u; c.beginPath(); for (const q of [-1, 1]) { c.moveTo(fx + q * 3.6 * u, hy - (sad ? 14.5 : 12.5) * u); c.lineTo(fx + q * 11 * u, hy - (sad ? 11.5 : 13.5) * u); } c.stroke();
    c.fillStyle = '#5a2f18'; for (const q of [-1, 1]) { c.beginPath(); c.ellipse(fx + q * 2.3 * u, hy + 4.6 * u, 1.1 * u, 1.5 * u, 0, 0, TAU); c.fill(); }
    c.strokeStyle = '#4a1d14'; c.fillStyle = '#4a1d14'; c.lineWidth = 1.8 * u; c.beginPath();
    if (sad) { c.moveTo(fx - 7 * u, hy + 14.5 * u); c.quadraticCurveTo(fx, hy + 8 * u, fx + 7 * u, hy + 14.5 * u); c.stroke(); }
    else if (glad || this.give > 0) { c.moveTo(fx - 9 * u, hy + 9.5 * u); c.quadraticCurveTo(fx, hy + 23 * u, fx + 9 * u, hy + 9.5 * u); c.closePath(); c.fill(); c.beginPath(); c.ellipse(fx, hy + 14.6 * u, 3.8 * u, 1.7 * u, 0, 0, TAU); c.fillStyle = '#f0707a'; c.fill(); }
    else { c.moveTo(fx - 8.5 * u, hy + 10 * u); c.quadraticCurveTo(fx, hy + 16.5 * u, fx + 8.5 * u, hy + 10 * u); c.stroke(); }
    this.basket(c, hand[0], bkY, u, g.score === 0 ? 0 : 1 + (g.score - 1) % 10 / 2 | 0, true);
    if (!up) far();
    for (const q of [-1, 1]) { const [ax, ay] = grip(q); c.beginPath(); c.arc(ax, ay, 5 * u, 0, TAU); c.fillStyle = skin; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6 * u; c.stroke(); }
    c.lineCap = 'butt';
  }

  /** The crab: `lift` 0 (under the sand) to 1. */
  private crabAt(c: C, x: number, y: number, k: number, walk: number, claws = 0) {
    c.save(); c.translate(x, y); c.scale(k, k); c.lineJoin = 'round'; c.lineCap = 'round';
    const red = '#ee5a3c';
    for (const q of [-1, 1]) {
      for (let i = 0; i < 3; i++) { const l = Math.sin(walk * 20 + i * 2 + q) * (walk ? 2.4 : 0); c.beginPath(); c.moveTo(q * 10, -4 + i * 1.5); c.quadraticCurveTo(q * (18 + i), -9 + i * 3, q * (20 - i * 2.4) + l, 1.5); c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); c.strokeStyle = darker(red, 0.15); c.lineWidth = 2; c.stroke(); }
      const cy = -13 - claws * 9, cx = q * (18 - claws * 6); c.beginPath(); c.moveTo(q * 11, -7); c.lineTo(cx, cy + 3); c.strokeStyle = INK; c.lineWidth = 5; c.stroke(); c.strokeStyle = red; c.lineWidth = 2.8; c.stroke();
      c.beginPath(); c.arc(cx, cy, 5.4, -Math.PI / 2 + 0.45, -Math.PI / 2 - 0.45 + TAU); c.lineTo(cx, cy + 0.5); c.closePath(); c.fillStyle = red; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke();
      c.beginPath(); c.moveTo(q * 4.4, -10); c.lineTo(q * 5, -16); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    }
    c.beginPath(); c.ellipse(0, -5, 13.5, 8.6, 0, 0, TAU); c.fillStyle = red; c.fill(); c.save(); c.clip(); c.fillStyle = darker(red, 0.18); c.fillRect(-14, -1.5, 28, 8); c.fillStyle = lighter(red, 0.4); c.beginPath(); c.ellipse(-6, -9.500, 3.6, 1.6, -0.4, 0, TAU); c.fill(); c.restore();
    c.beginPath(); c.ellipse(0, -5, 13.5, 8.6, 0, 0, TAU); c.strokeStyle = INK; c.lineWidth = 1.7; c.stroke();
    for (const q of [-1, 1]) eye(c, q * 5, -17.5, 3.5, 0, -0.5, blink(this.time, 5));
    c.beginPath(); c.moveTo(-3.6, -4.4); c.quadraticCurveTo(0, -1.2, 3.6, -4.4); c.strokeStyle = '#4a1410'; c.lineWidth = 1.4; c.stroke();
    c.restore();
  }
  private home(): P { return [W / 2 - 78 * this.pl.u, this.pl.H - 9 * this.pl.u]; }
  /** While it is out it sits in its hole in the sand, waiting. */
  private crabHome(c: C) {
    const { u } = this.pl, [x, y] = this.home(), up = this.crab;
    c.fillStyle = 'rgba(70,35,15,.5)'; c.beginPath(); c.ellipse(x, y, 17 * u, 4.4 * u, 0, 0, TAU); c.fill();
    if (up < 0.03) return;
    c.save(); c.beginPath(); c.rect(x - 40 * u, y - 60 * u, 80 * u, 60 * u); c.ellipse(x, y, 17 * u, 4.4 * u, 0, 0, Math.PI); c.clip();
    this.crabAt(c, x, y + (1 - up) * 32 * u + Math.sin(this.time * 4) * 0.8 * u, u, 0, 0.35 + 0.35 * Math.sin(this.time * 6)); c.restore();
  }
  /** It runs to the coconut and carries it off over its head. */
  private thief(c: C, b: Bit) {
    const { u, ground } = this.pl, [hx] = this.home(), y = ground + 12 * u, out = b.c < 2 ? -30 : W + 30, r = 8.6 * u, land = 0.34;
    const fall = Math.min(1, b.age / land), carry = Math.max(0, (b.age - 0.55) / (b.life - 0.55)), come = Math.min(1, b.age / 0.5);
    const x = carry > 0 ? b.x + (out - b.x) * carry : hx + (b.x - hx) * come;
    this.crabAt(c, x, y, u, b.age, 0.9);
    coconut(c, carry > 0 ? x : b.x, carry > 0 ? y - 32 * u : b.y + (y - 32 * u - b.y) * fall * fall, r, b.age * 3);
  }
  private crack(c: C, b: Bit) {
    const { u, ground } = this.pl, y = ground + 10 * u, fall = 0.2, r = 8.6 * u;
    if (b.age < fall) { const f = b.age / fall; coconut(c, b.x, b.y + (y - r - b.y) * (0.25 + 0.75 * f * f), r, b.age * 14); return; }
    const a = b.age - fall, open = Math.min(1, a / 0.25), gone = Math.max(0, Math.min(1, (b.life - b.age) / 0.6));
    c.save(); c.globalAlpha = gone;
    c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(b.x, y + 1 * u, 21 * u * open, 5 * u * open, 0, 0, TAU); c.fill();
    if (a < 0.45) { c.globalAlpha = 1 - a / 0.45; for (let i = 0; i < 9; i++) { const q = Math.PI * (1 + (i + 0.5) / 9), v = (30 + (i % 3) * 14) * u; c.beginPath(); c.arc(b.x + Math.cos(q) * v * a * 2.4, y + Math.sin(q) * v * a * 3 + 150 * a * a * u, (3 - (i % 3) * 0.7) * u, 0, TAU); c.fill(); } c.globalAlpha = gone; }
    half(c, b.x - 11 * u * open, y - 5 * u - Math.sin(open * Math.PI) * 7 * u, r, -0.35 * open); half(c, b.x + 11 * u * open, y - 5 * u - Math.sin(open * Math.PI) * 7 * u, r, 0.35 * open);
    c.restore();
  }
  private plus(c: C, b: Bit) {
    const { u } = this.pl, f = b.age / b.life;
    c.save(); c.globalAlpha = 1 - f * f; c.font = `800 ${14 * u}px system-ui, sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 3.4 * u; c.fillStyle = '#fff3a0';
    const y = b.y - f * 22 * u; c.strokeText('+1', b.x, y); c.fillText('+1', b.x, y); c.restore();
  }
}
