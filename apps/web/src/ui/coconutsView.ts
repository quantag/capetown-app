// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The picture of Coconuts: a beach under the flat mountain, four palms with bamboo chutes, the monkey with its basket,
 * and the crab. The painted parts lie in two files (assets/coconuts): the beach, and one sheet with everything that
 * is cut out. The sky, the sun, the monkey's face, the light of the time of day and the crab are drawn here. The
 * scene has its own colours in every skin.
 *
 * The field is W units wide; its height follows the shape of the canvas (wide on a computer, tall on a phone). The
 * parts keep the places they had in the painted picture (its pixels, "art" below); plan() says how large a pixel is
 * and the left group of palms stands at the left edge, its mirror image at the right one.
 */
import partsUrl from '../assets/coconuts/parts.webp';
import beachUrl from '../assets/coconuts/beach.webp';
import { HALT, type Game, type Happened } from '../lib/games/coconuts';
import { blink } from './cast';
import { picture, shade, sheet, tinted, type C, type P, type Rect } from './coconutsArt';
import * as beer from './coconutsBeer';

export const W = 400;
const INK = '#1d1a2b', TAU = Math.PI * 2;

/** Where each part lies in the sheet (x, y, w, h) and in its own frame of the painted picture (x, y, w, h). */
const PART = {
  stand: [0, 0, 373, 790, 3, 168.5, 248.5, 527],
  tall: [375, 0, 397, 329, 3, 16, 264.5, 219.5],
  short: [0, 792, 238, 277, 3, 251.5, 159, 184.5],
  head: [478, 792, 307, 250, 118.5, 13, 204.5, 167],
  body: [240, 792, 236, 263, 153.5, 168.5, 157, 175.5],
  arm: [690, 1249, 179, 87, 142.5, 174.5, 119.5, 58],
  tail: [787, 792, 130, 183, 263.5, 169, 87, 122],
  basket: [0, 1249, 221, 151, 5, 161.5, 147.5, 100.5],
  front: [223, 1249, 221, 125, 5, 178.5, 147.5, 83.5],
  fist: [286, 1402, 49, 65, 120, 179, 32.5, 43.5],
  cloud: [446, 1249, 242, 113, 6, 6.5, 161, 75.5],
  nut: [871, 1249, 84, 84, 0, 0, 56, 56],
  halfL: [92, 1402, 87, 73, 9, 15.5, 58, 48.5],
  halfR: [0, 1402, 90, 74, 2, 16.5, 60, 49],
  armFar: [181, 1402, 103, 70, 142.5, 180.5, 68.5, 46.5],
  mount: [0, 1071, 857, 176, 0, 0, 857, 176],
} satisfies Record<string, Rect>;
type Part = keyof typeof PART;
/** Corners of the frames in the painted picture: the palms, the monkey; the bottom of the picture and the horizon. */
const PALMS: P = [20, 460], MONKEY: P = [222, 810], BOTTOM = 1222, HORIZON = 873, EDGE = 28;

let art: { parts: HTMLImageElement; beach: HTMLImageElement } | null = null, loading: Promise<void> | null = null;
/** Resolves when the painted parts are here; until then only the sky is drawn. */
export function artReady(): Promise<void> {
  loading ??= (async () => { const p = picture(partsUrl), b = picture(beachUrl); await Promise.all([p.ready, b.ready]); art = { parts: p.img, beach: b.img }; })();
  return loading;
}

/** `far` lies over the mountain and the beach, `near` over the palms, `cast` over the monkey: each colour is multiplied in. */
interface Look { sky: [string, string, string]; far?: string; near?: string; cast?: string; cloud: number; sun: { x: number; y: number; r: number; c: string; glow: string }; path: string; night?: boolean; shade: string }
/** Morning, afternoon, evening, night: a new one with every hundred coconuts. */
const LOOKS: Look[] = [
  { sky: ['#0585e6', '#38a9f5', '#a4dcfb'], cloud: 1, sun: { x: 0.695, y: 0.175, r: 16, c: '#ffe23c', glow: '255,232,120' }, path: '255,255,255', shade: '110,62,14' },
  { sky: ['#1f7fd0', '#7cc3ea', '#ffe6b0'], far: '#fff0d2', near: '#fff1d6', cast: '#fff6e6', cloud: 0.95, sun: { x: 0.36, y: 0.22, r: 18, c: '#fff0a0', glow: '255,236,160' }, path: '255,240,190', shade: '110,62,14' },
  { sky: ['#4a3490', '#d95b8c', '#ffc070'], far: '#ffb091', near: '#eba08c', cast: '#ffd6bd', cloud: 0.75, sun: { x: 0.62, y: 0.36, r: 23, c: '#ffd76e', glow: '255,176,90' }, path: '255,214,130', shade: '80,24,50' },
  { sky: ['#0a1038', '#1f2d72', '#4a6bb0'], far: '#5b6cb4', near: '#6674b4', cast: '#a9b0dc', cloud: 0.22, sun: { x: 0.68, y: 0.17, r: 16, c: '#f6f1d8', glow: '190,208,255' }, path: '214,226,255', night: true, shade: '8,8,44' },
];
export const LOOKS_N = LOOKS.length;

interface Chute { from: P; to: P }
interface Plan { H: number; u: number; s: number; ground: number; sea: number; chutes: Chute[] }
/** Where everything stands in a field of this height: `s` units for a pixel of the painted picture. */
export function plan(H: number): Plan {
  const s = Math.min(W / 857, (H + 4) / (BOTTOM - 470)), at = (x: number, y: number): P => [(x - EDGE) * s, H - (BOTTOM - y) * s], m = ([x, y]: P): P => [W - x, y];
  const left: Chute[] = [{ from: at(122, 683), to: at(260, 769) }, { from: at(66, 857), to: at(259, 955) }];
  return { H, s, u: s * 2.74, ground: at(0, 1146)[1], sea: at(0, HORIZON)[1], chutes: [...left, ...left.map((q) => ({ from: m(q.from), to: m(q.to) }))] };
}
/** The middle of a coconut on chute `c`, `p` of the way down. */
export function nutAt(pl: Plan, c: number, p: number): P {
  const q = pl.chutes[c];
  return [q.from[0] + (q.to[0] - q.from[0]) * p, q.from[1] + (q.to[1] - q.from[1]) * p - 38 * pl.s];
}
/** The middle of the basket's opening when it is held under chute `c`. */
export function basketAt(pl: Plan, c: number): P {
  const q = pl.chutes[c], d = c < 2 ? 1 : -1;
  return [q.to[0] + d * 46 * pl.s, q.to[1] + 38 * pl.s];
}
/** The dance at the end: beats a minute and how many beats, as in the tune `fiesta` (lib/music). */
const BPM = 124, BEATS = 18;
/** The radius of a coconut in pixels of the painted picture. */
const NUT = 26;

/** A part at its place in its frame; `s` units for a pixel, the frame's corner at 0,0. */
function put(c: C, src: CanvasImageSource, n: Part, s = 1) { const [x, y, w, h, X, Y, sw, sh] = PART[n]; c.drawImage(src, x, y, w, h, X * s, Y * s, sw * s, sh * s); }

interface Bit { kind: 'crack' | 'crab' | 'plus' | 'dust'; x: number; y: number; c: number; age: number; life: number }
/** The colours of one time of day, made when it comes. */
interface Paint { far: CanvasImageSource; near: CanvasImageSource; cast: CanvasImageSource; beach: CanvasImageSource }

export class CoconutsView {
  private time = 0;
  private pl: Plan = plan(300);
  private baked = new Map<number, HTMLCanvasElement>();
  private paints = new Map<number, Paint>();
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
  /** Seconds since the dance began, or -1. */
  private party = -1;
  /** A dance was danced: no tears after it. */
  private proud = false;
  /** On which side the last one was missed, -1 left. */
  private fell = -1;
  /** The second character (coconutsBeer.ts), for players of 18 and over: who may choose her is decided by the window. */
  private her = false;
  private tones = new Map<number, beer.Tones>();
  set beer(on: boolean) { this.her = on; if (on) void beer.beerReady(); }
  /** The monkey stays until the other pictures are here. */
  private get bottles() { return this.her && beer.beerHere(); }

  constructor() { void artReady(); }

  /** Begins the dance at the end of a good game; `dancing` tells when it is over. */
  dance() { this.party = 0; this.proud = true; this.bits = []; this.sad = 0; }
  /** Seconds danced so far. A tap skips the dance only after a moment: the last taps of the game still come in. */
  get danced() { return this.party; }
  stopDance() { this.party = -1; }
  get dancing() { return this.party >= 0 && this.party * BPM / 60 < BEATS; }

  clear() { this.party = -1; this.proud = false; this.bits = []; this.hand = null; this.sad = this.glad = this.give = this.crab = 0; this.shake = [0, 0, 0, 0]; }

  /** What the rules just did, turned into things to see. */
  happened(g: Game, w: Happened) {
    const { pl } = this;
    if (w.started) this.shake[g.last] = 1;
    if (w.caught) { this.give = 1; const [x, y] = basketAt(pl, g.at); this.bits.push({ kind: 'plus', x, y: y - 16 * pl.u, c: g.at, age: 0, life: 0.6 }); }
    if (w.gift) this.glad = 2.2;
    if (w.miss) {
      const q = pl.chutes[w.miss.c], x = q.to[0] + (w.miss.c < 2 ? 9 : -9) * pl.u;
      this.sad = HALT + 0.5; this.fell = w.miss.c < 2 ? -1 : 1;
      this.bits.push({ kind: w.miss.crab ? 'crab' : 'crack', x, y: q.to[1], c: w.miss.c, age: 0, life: w.miss.crab ? 2.4 : 3 });
    }
  }
  tick(dt: number, g: Game) {
    this.time += dt; if (this.party >= 0) this.party += dt;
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
    if (size !== this.size) { this.size = size; this.pl = plan(ph / k); this.baked.clear(); this.hand = [...basketAt(this.pl, g.at)]; }
    const pl = this.pl, { s } = pl, want = Math.floor(g.score / 100) % LOOKS.length, L = LOOKS[want];
    if (want !== this.look) { this.before = this.look; this.look = want; this.fade = this.before < 0 ? 1 : 0; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingQuality = 'high';
    if (!art) { c.setTransform(k, 0, 0, k, 0, 0); this.sky(c, L); return; }
    if (this.fade < 1) { c.drawImage(this.scene(this.before, k), 0, 0); c.globalAlpha = this.fade; }
    c.drawImage(this.scene(want, k), 0, 0); c.globalAlpha = 1;
    // Only the pictures of this time of day, and of the one that fades out, are kept.
    if (this.fade >= 1) for (const m of [this.baked, this.paints, this.tones]) for (const i of m.keys()) if (i !== want) m.delete(i);
    c.setTransform(k, 0, 0, k, 0, 0);
    const paint = this.paint(want);
    this.moving(c, L, paint);
    for (const side of [0, 1]) {
      c.save(); if (side) { c.translate(W, 0); c.scale(-1, 1); }
      c.translate((PALMS[0] - EDGE) * s, pl.H - (BOTTOM - PALMS[1]) * s); c.scale(s, s);
      put(c, paint.near, 'stand');
      // The crowns sway around the top of their trunks: the tall one behind, the short one in front.
      for (const n of [0, 1]) {
        const i = side * 2 + n, a = Math.sin(this.time * 1.1 + i * 1.9) * 0.014 + Math.sin(this.time * 30) * 0.04 * this.shake[i] + (this.dancing ? Math.sin(this.party * BPM / 60 * Math.PI + side * Math.PI) * 0.035 : 0), [px, py] = n ? [40, 338] : [78, 140];
        c.save(); c.translate(px, py); c.rotate(a); c.translate(-px, -py); if (!n) c.translate(-25, 9); put(c, paint.near, n ? 'short' : 'tall'); c.restore();
      }
      c.restore();
    }
    for (const b of this.bits) if (b.kind === 'crack') this.crack(c, b, paint, L);
    const her = this.bottles ? this.scenery(want, L, g) : null;
    if (this.dancing) { this.show(c, g, paint, L, her); return; }
    this.crabHome(c, L);
    if (!her) this.monkey(c, g, paint, L);
    // She kneels exactly as long as the game stands still, and at the end of a game that was not danced.
    else if (this.sad > 0.5) beer.cry(c, her, W, this.fell, HALT + 0.5 - this.sad);
    else if (g.phase === 'over' && !this.proud) beer.cry(c, her, W, this.fell, 1);
    else this.woman(c, g, her);
    for (const n of g.nuts) {
      const dir = n.c < 2 ? 1 : -1, q = pl.chutes[n.c];
      let [x, y] = nutAt(pl, n.c, n.p);
      if (n.off > 0) { x += dir * n.off * 60 * pl.u; y += (n.off * 60 + 420 * n.off * n.off) * pl.u; }
      else if (n.p < 0.06) y -= (1 - n.p / 0.06) * 13 * pl.u;
      if (n.p > 0.12 && !n.off) this.streaks(c, x, y, Math.atan2(q.to[1] - q.from[1], q.to[0] - q.from[0]), dir, Math.min(1, (n.p - 0.12) * 5));
      // A bottle slides down with its bottom first, a little lower than a coconut's middle, and tumbles at the end.
      if (her) beer.bottle(c, her.tones.cast, x, y + 10 * s, 0.76 * s, Math.atan2(q.to[1] - q.from[1], q.to[0] - q.from[0]) - Math.PI / 2 + Math.sin(this.time * 23 + n.c) * 0.03 - dir * n.off * 5, L.night);
      else this.nut(c, paint, x, y, NUT * s, n.p * (q.to[0] - q.from[0]) / (NUT * s), L.night);
    }
    for (const b of this.bits) if (b.kind === 'crab') this.thief(c, b, paint); else if (b.kind === 'plus') this.plus(c, b);
  }

  private paint(i: number): Paint {
    let p = this.paints.get(i);
    if (!p) { const L = LOOKS[i]; p = { far: tinted(art!.parts, L.far), near: tinted(art!.parts, L.near), cast: tinted(art!.parts, L.cast), beach: tinted(art!.beach, L.far) }; this.paints.set(i, p); }
    return p;
  }

  private scenery(i: number, L: Look, g: Game): beer.Scene {
    let tones = this.tones.get(i); if (!tones) { tones = beer.beerTones(L.cast); this.tones.set(i, tones); }
    return { s: this.pl.s, H: this.pl.H, ground: this.pl.ground, t: this.time, tones, shadow: L.shade, caught: g.score };
  }
  /** The woman stands where the monkey would, turned to the side of the basket. */
  private woman(c: C, g: Game, o: beer.Scene) {
    const { pl } = this, hand = this.hand ?? basketAt(pl, g.at), low = basketAt(pl, 1), up = basketAt(pl, 0), lift = Math.max(0, Math.min(1, (low[1] - hand[1]) / (low[1] - up[1])));
    const home = low[0] + 149 * pl.s, face = Math.abs(this.side) < 0.2 ? (this.side < 0 ? 0.2 : -0.2) : -this.side, glad = this.glad > 0 || (g.phase === 'over' && this.proud);
    const hop = (glad ? Math.abs(Math.sin(this.time * 9)) * 18 : 0) + Math.sin(Math.min(1, 1 - Math.abs(this.side)) * Math.PI) * 12;
    beer.stand(c, o, { x: W / 2 + this.side * (W / 2 - home), face, lift, rise: lift * 186, give: this.give, hop, glad, near: g.phase === 'play' && g.nuts.some((n) => n.p > 0.8 && n.c !== g.at) });
  }

  private sky(c: C, L: Look) {
    const { H, sea, s } = this.pl, g = c.createLinearGradient(0, 0, 0, sea);
    g.addColorStop(0, L.sky[0]); g.addColorStop(0.55, L.sky[1]); g.addColorStop(1, L.sky[2]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    if (L.night) for (let n = 0; n < 90; n++) { c.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.7})`; c.beginPath(); c.arc(rnd() * W, rnd() * sea * 0.85, 0.3 + rnd() * 0.8, 0, TAU); c.fill(); }
    // The sun or the moon, with its light.
    const x = L.sun.x * W, y = L.sun.y * H, R = L.sun.r * Math.min(1, s / 0.42), glow = c.createRadialGradient(x, y, R * 0.8, x, y, R * 4.6);
    glow.addColorStop(0, `rgba(${L.sun.glow},.8)`); glow.addColorStop(0.16, `rgba(${L.sun.glow},.42)`); glow.addColorStop(0.45, `rgba(${L.sun.glow},.13)`); glow.addColorStop(1, `rgba(${L.sun.glow},0)`);
    c.fillStyle = glow; c.fillRect(0, 0, W, sea);
    const ball = c.createRadialGradient(x - R * 0.3, y - R * 0.35, 0, x, y, R); ball.addColorStop(0, '#fffde0'); ball.addColorStop(0.6, L.sun.c); ball.addColorStop(1, L.sun.c);
    c.beginPath(); c.arc(x, y, R, 0, TAU); c.fillStyle = ball; c.fill();
    if (L.night) { c.fillStyle = 'rgba(150,150,170,.3)'; for (const [a, b, q] of [[-5, -4, 3.4], [6, 3, 2.6], [-2, 7, 2]]) { c.beginPath(); c.arc(x + a, y + b, q, 0, TAU); c.fill(); } }
  }

  /** Everything that stands still behind the palms, painted once. */
  private scene(i: number, k: number) {
    let e = this.baked.get(i);
    if (e) return e;
    e = sheet(W * k, this.pl.H * k); this.baked.set(i, e);
    const c = e.getContext('2d')!, L = LOOKS[i], p = this.paint(i), { H, s, sea, ground } = this.pl, beach = art!.beach;
    c.imageSmoothingQuality = 'high'; c.scale(k, k); this.sky(c, L);
    // The flat mountain of home with its cloth of cloud; the low coast beside it goes on to both edges.
    const [mx, my, mw, mh] = PART.mount, low = 22, y = sea - (mh - 3) * s;
    c.drawImage(p.far, mx, my + mh - low, mw, low, 0, sea - (low - 3) * s, W, low * s);
    c.drawImage(p.far, mx, my, mw, mh, W / 2 - 429 * s, y, mw * s, mh * s);
    c.drawImage(p.beach, 0, 0, beach.naturalWidth, beach.naturalHeight, 0, sea, W, H - sea);
    // The light of a low sun, or of the moon, on the water.
    if (i) { const x = L.sun.x * W; let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let q = sea + 2 * s; q < ground - 105 * s; q += 5 * s) { const w = (16 + rnd() * 34) * s * (1 + (q - sea) / (130 * s)), g = c.createLinearGradient(x - w, 0, x + w, 0); g.addColorStop(0, `rgba(${L.path},0)`); g.addColorStop(0.5, `rgba(${L.path},${0.3 + rnd() * 0.45})`); g.addColorStop(1, `rgba(${L.path},0)`); c.fillStyle = g; c.fillRect(x - w + (rnd() - 0.5) * 14 * s, q, w * 2, 2.6 * s); } }
    // What the palms and the poles throw on the sand.
    for (const d of [0, 1]) {
      c.save(); if (d) { c.translate(W, 0); c.scale(-1, 1); }
      const at = (x: number, y: number): P => [(x - EDGE) * s, H - (BOTTOM - y) * s];
      shade(c, ...at(120, 1140), 130 * s, 20 * s, L.shade, 0.42); shade(c, ...at(190, 1122), 90 * s, 13 * s, L.shade, 0.36); shade(c, ...at(228, 1140), 52 * s, 6 * s, L.shade, 0.4); shade(c, ...at(60, 1196), 130 * s, 17 * s, L.shade, 0.24);
      c.restore();
    }
    return e;
  }

  /** Clouds that drift, glints on the water, fireflies at night. */
  private moving(c: C, L: Look, p: Paint) {
    const { u, s, H, sea, ground } = this.pl, t = this.time, [x, y, w, h, , , sw, sh] = PART.cloud;
    c.globalAlpha = L.cloud;
    for (const [at, high, k, v] of [[108, 0.05, 1, 2.2], [235, 0.235, 0.72, 1.6], [345, 0.03, 0.55, 1.3]]) c.drawImage(p.far, x, y, w, h, ((at + t * v) % (W + 100)) - 90, high * H, sw * s * k, sh * s * k);
    for (let i = 0; i < 16; i++) {
      const a = Math.sin(t * 1.7 + i * 2.3); if (a <= 0) continue;
      const gx = (i * 83 + 30) % W, gy = sea + (8 + (i * 37) % 110) * s, r = (2.5 + i % 3) * s; c.globalAlpha = a * (L.night ? 0.45 : 0.8); c.fillStyle = '#fff';
      c.beginPath(); c.ellipse(gx, gy, r * 2.6, r * 0.55, 0, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    if (L.night) for (let i = 0; i < 9; i++) { const fx = 200 + Math.sin(t * 0.4 + i * 2.1) * (60 + i * 14), fy = ground - (30 + i * 13) * u + Math.sin(t * 0.9 + i) * 9, a = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7); c.fillStyle = `rgba(240,255,140,${0.25 * a})`; c.beginPath(); c.arc(fx, fy, 4.5, 0, TAU); c.fill(); c.fillStyle = `rgba(250,255,190,${a})`; c.beginPath(); c.arc(fx, fy, 1.2, 0, TAU); c.fill(); }
  }

  /** `moonlit`: at night a coconut on its way has a rim of light, so that it stands out from the dark. */
  private nut(c: C, p: Paint, x: number, y: number, r: number, turn: number, moonlit = false) {
    if (this.bottles) { beer.bottle(c, this.tones.get(this.look)!.cast, x, y, (r / NUT) * 0.76, turn, moonlit); return; }
    const [sx, sy, sw, sh] = PART.nut;
    c.save(); c.translate(x, y);
    if (moonlit) { const g = c.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.6); g.addColorStop(0, 'rgba(255,238,190,.85)'); g.addColorStop(1, 'rgba(255,238,190,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 1.6, 0, TAU); c.fill(); }
    c.save(); c.rotate(turn); c.drawImage(moonlit ? art!.parts : p.cast, sx, sy, sw, sh, -r * 1.077, -r * 1.077, r * 2.154, r * 2.154); c.restore();
    // The light stays above while the coconut turns.
    const g = c.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r); g.addColorStop(0, 'rgba(255,226,180,.34)'); g.addColorStop(0.45, 'rgba(255,226,180,0)'); g.addColorStop(0.7, 'rgba(30,10,0,0)'); g.addColorStop(1, 'rgba(30,10,0,.38)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.restore();
  }
  /** Two thin lines of air behind a coconut that rolls. */
  private streaks(c: C, x: number, y: number, a: number, dir: number, much: number) {
    const r = NUT * this.pl.s; c.save(); c.translate(x, y); c.rotate(a); c.lineCap = 'round';
    for (const [h, l] of [[-0.75, 2.5], [-0.25, 3.1]]) { const g = c.createLinearGradient(-r, 0, -r * l, 0); g.addColorStop(0, `rgba(255,255,255,${0.75 * much})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.strokeStyle = g; c.lineWidth = r * 0.09; c.beginPath(); c.moveTo(-r * 0.95, h * r * dir); c.quadraticCurveTo(-r * 1.7, (h - 0.24) * r * dir, -r * l, (h - 0.1) * r * dir); c.stroke(); }
    c.restore();
  }

  /** The monkey. It is painted looking left and holding the basket low; to the right it is mirrored, and for an upper chute it stretches. */
  private monkey(c: C, g: Game, p: Paint, L: Look) {
    const pl = this.pl, { s, H, ground } = pl, t = this.time, hand = this.hand ?? basketAt(pl, g.at), low = basketAt(pl, 1), up = basketAt(pl, 0);
    const sad = this.sad > 0 || (g.phase === 'over' && !this.proud), glad = this.glad > 0 || (g.phase === 'over' && this.proud), img = p.cast;
    const lift = Math.max(0, Math.min(1, (low[1] - hand[1]) / (low[1] - up[1]))), hop = glad ? Math.abs(Math.sin(t * 9)) * 20 : 0, breath = Math.sin(t * 3) * 1.6, dip = this.give * 7;
    // Its feet: right of the basket on the left side, left of it on the right one.
    const FEET = 208, face = Math.abs(this.side) < 0.2 ? (this.side < 0 ? 0.2 : -0.2) : -this.side;
    const home = low[0] + (MONKEY[0] + FEET - 300.5) * s, x = W / 2 + this.side * (W / 2 - home), step = Math.sin(Math.min(1, 1 - Math.abs(this.side)) * Math.PI) * 14;
    shade(c, x, ground - 3 * s, 122 * s, 15 * s, L.shade, 0.55);
    c.save(); c.translate(x, H - (BOTTOM - MONKEY[1]) * s - (hop + step) * s); c.scale(face * s, s); c.translate(-FEET, 0);
    // From here on: pixels of the monkey's own frame.
    const by = lift * 10, bx = lift * 20, B: P = [lift * 1, -lift * 186 + dip + breath * 0.4];
    c.save(); c.translate(278 + bx, 272); c.rotate(Math.sin(t * 2.2) * 0.05 + (glad ? Math.sin(t * 12) * 0.08 : 0)); c.translate(-278, -272); put(c, img, 'tail'); c.restore();
    const arm = (n: 'arm' | 'armFar', from: P, to: P) => this.arm(c, img, n, from, to);
    arm('armFar', [182 + bx, 196 + by], [B[0] + 24 + lift * 26, B[1] + 210]);
    c.save(); c.translate(FEET, 334); c.transform(1, 0, -lift * 0.13, 1 + breath * 0.002, 0, 0); c.translate(-FEET, -334); put(c, img, 'body'); c.restore();
    arm('arm', [245 + bx, 200 + by], [B[0] + 146, B[1] + 206]);
    const back = () => { c.save(); c.translate(...B); put(c, img, 'basket'); c.restore(); };
    if (lift < 0.5) back();
    this.head(c, g, img, { sad, glad, lift, breath, x, face });
    if (lift >= 0.5) back();
    // What has been caught lies in the basket, up to a small heap.
    const full = g.score === 0 ? 0 : 1 + ((g.score - 1) % 10 >> 1), heap: P[] = [[52, 184], [104, 185], [78, 180], [64, 166], [92, 166]];
    for (let i = 0; i < Math.min(full, heap.length); i++) this.nut(c, p, B[0] + heap[i][0], B[1] + heap[i][1], 24, i * 2.1 - 0.4);
    c.save(); c.translate(...B); put(c, img, 'front'); c.restore();
    c.restore();
  }

  /** An arm from the shoulder to the hand: the sleeve only turns, the fur stretches. */
  private arm(c: C, img: CanvasImageSource, n: 'arm' | 'armFar', from: P, to: P) {
    const [sx, sy, sw, sh, X, Y, w, h] = PART[n], k = sw / w, a = Math.atan2(to[1] - from[1], to[0] - from[0]) - Math.PI - (n === 'arm' ? 0.07 : 0.03), far = Math.hypot(to[0] - from[0], to[1] - from[1]) + 6, cut = n === 'arm' ? 212 : X + w, S = 245, SY = 200;
    c.save(); c.translate(...from); c.rotate(a);
    const end = n === 'arm' ? 33 : 0; c.drawImage(img, sx, sy, (cut - X) * k, sh, -far, Y - SY, far - end + 0.5, h);
    if (n === 'arm') c.drawImage(img, sx + (cut - X) * k, sy, sw - (cut - X) * k, sh, cut - S, Y - SY, w - (cut - X), h);
    c.restore();
  }

  /** The dance: four bars of moves of our own and a last pose, a heap of coconuts on each side, the crab dances too. */
  private show(c: C, g: Game, p: Paint, L: Look, her: beer.Scene | null) {
    const { s, H, ground, u } = this.pl, img = p.cast, b = this.party * BPM / 60, bar = Math.min(4, Math.floor(b / 4)), q = b % 4, on = Math.PI, pump = Math.abs(Math.sin(b * on)), sway = Math.sin(b * on / 2 + on / 4);
    // Into the middle first; from then on the feet stay near it.
    const come = Math.min(1, b * 1.5), at = this.hand ? (this.hand[0] < W / 2 ? -1 : 1) * 30 * (1 - come) : 0;
    let dx = sway * 26, up = pump * 12, lean = -sway * 0.1, face = 1, near: P, far: P, tilt = sway * 0.12;
    if (bar === 0) { near = [250 + sway * 70, 262 - Math.abs(sway) * 22]; far = [170 + sway * 70, 262 - Math.abs(sway) * 22]; }
    else if (bar === 1) { const l = 0.5 + 0.5 * Math.sin(b * on); near = [330 + l * 12, 250 - l * 205]; far = [100 - (1 - l) * 12, 250 - (1 - l) * 205]; dx = sway * 14; }
    else if (bar === 2) { const a = b * on * 2; near = [172 + Math.cos(a) * 26, 226 + Math.sin(a) * 20]; far = [172 - Math.cos(a) * 26, 226 - Math.sin(a) * 20]; if (q > 2) { face = Math.cos((q - 2) * on * 2); up += Math.sin((q - 2) / 2 * on) * 46; } dx = 0; lean = 0; }
    else if (bar === 3) { near = [312 + sway * 58, 34 + Math.abs(sway) * 16]; far = [120 + sway * 58, 34 + Math.abs(sway) * 16]; dx = sway * 34; lean = -sway * 0.15; }
    else { const e = Math.min(1, (b - 16) * 3); up = Math.sin(Math.min(1, (b - 16) / 1.2) * on) * 60; near = [300 + e * 60, 110 - e * 80]; far = [130 - e * 60, 110 - e * 80]; dx = 0; lean = 0; tilt = 0; }
    if (Math.abs(face) < 0.12) face = face < 0 ? -0.12 : 0.12;
    const hide = b < 0.3 ? 0.3 : 1, FEET = 208, x = W / 2 + at;
    if (her) for (const d of [-1, 1]) beer.row(c, her, W / 2 + d * 236 * s, Math.max(0, 1 - b * 1.6));
    else for (const d of [-1, 1]) for (const [hx, hy] of [[-31, 0], [0, 0], [31, 0], [-15, -40], [16, -40], [0, -78]]) { const drop = Math.max(0, 1 - b * 1.6 + (hy + 78) * -0.004); if (!hy) shade(c, W / 2 + (d * 196 + hx) * s, H - 42 * s, 38 * s, 9 * s, L.shade, 0.5); this.nut(c, p, W / 2 + (d * 196 + hx) * s, H - (60 - hy) * s - drop * 200 * s, NUT * 0.8 * s, hx * 0.09 + d, false); }
    // The crab claps along at the front.
    const crab = () => {
      if (b <= 2) return;
      const rise = Math.min(1, (b - 2) * 1.5), cx = W / 2 - (her ? 150 : 118) * s + sway * 8 * s; shade(c, cx, H - 24 * s, 46 * s, 10 * s, L.shade, 0.5); this.crabAt(c, cx, H - 24 * s + (1 - rise) * 60 * s - pump * 6 * s, u * 0.9 * rise, b * 0.08, 0.5 + 0.5 * pump);
    };
    if (!her) crab();
    if (her) { beer.dance(c, her, W, b); crab(); }
    else {
      shade(c, x + dx * s, ground - 3 * s, (122 - up * 0.7) * s, (15 - up * 0.08) * s, L.shade, 0.55 * hide);
      c.save(); c.translate(x + dx * s, H - (BOTTOM - MONKEY[1]) * s - up * s); c.scale(face * s, s);
      c.translate(0, 336); c.transform(1, 0, lean, 1 - pump * 0.035, 0, 0); c.translate(-FEET, -336);
      c.save(); c.translate(278, 272); c.rotate(Math.sin(b * on) * 0.16); c.translate(-278, -272); put(c, img, 'tail'); c.restore();
      const hand = (h: P) => { const [, , , , X, Y, w, l] = PART.fist; c.save(); c.translate(h[0] - X - w / 2, h[1] - Y - l / 2); put(c, img, 'fist'); c.restore(); };
      const low = (h: P) => h[1] > 175;
      // A hand held up passes behind the head, a low one in front of the body.
      if (!low(far)) { this.arm(c, img, 'armFar', [182, 196], far); hand(far); }
      put(c, img, 'body');
      if (!low(near)) { this.arm(c, img, 'arm', [245, 200], near); hand(near); }
      if (low(far)) { this.arm(c, img, 'armFar', [182, 200], far); hand(far); }
      if (low(near)) { this.arm(c, img, 'arm', [245, 200], near); hand(near); }
      this.head(c, g, img, { sad: false, glad: true, lift: 0, breath: pump * -4, x, face: 1, tilt, joy: true });
      c.restore();
    }
    // Paper flakes that fall.
    const tones = ['#ffd23f', '#ff5a5f', '#38c6e8', '#7bd84a', '#ff8fd0'];
    for (let i = 0; i < 44; i++) { const fall = b * 0.5 - (i % 11) * 0.22; if (fall <= 0) continue; const fx = (i * 97) % W + Math.sin(b + i) * 7, fy = (fall * (52 + (i * 13) % 30)) * (H / 400) - 10; if (fy > H) continue; c.save(); c.translate(fx, fy); c.rotate(b * 1.3 + i); c.scale(1, Math.cos(b * 2.2 + i * 1.7)); c.fillStyle = tones[i % 5]; c.fillRect(-2.6, -1.7, 5.2, 3.4); c.restore(); }
  }

  /** The monkey's head alone, looking at the player. */
  portrait(c: C) { this.head(c, { nuts: [] } as unknown as Game, art!.parts, { sad: false, glad: false, lift: 0, breath: 0, x: 0, face: 1, tilt: 0 }); }
  /** The head with its face: the eyes follow the coconut that is furthest down. */
  private head(c: C, g: Game, img: CanvasImageSource, m: { sad: boolean; glad: boolean; lift: number; breath: number; x: number; face: number; tilt?: number; joy?: boolean }) {
    const { sad, glad, lift } = m, t = this.time, { s } = this.pl, open = glad || this.give > 0;
    c.save(); c.translate(205 + lift * 40, 172 + lift * 6 + m.breath + (sad ? 4 : 0)); c.rotate(lift * 0.13 + (sad ? -0.05 : 0) + (m.tilt ?? (glad ? Math.sin(t * 9) * 0.05 : 0))); c.translate(-205, -172);
    put(c, img, 'head');
    const next = g.nuts.reduce<{ c: number; p: number } | null>((a, n) => (!a || n.p > a.p ? n : a), null);
    let lx = -0.7, ly = 0.1; if (next) { const [nx, ny] = nutAt(this.pl, next.c, next.p), dx = (nx - m.x) * Math.sign(m.face), dy = ny - (this.pl.ground - 235 * s), l = Math.hypot(dx, dy) || 1; lx = dx / l; ly = dy / l; }
    if (sad) { lx = -0.5; ly = 0.55; }
    const shut = m.joy ? Math.floor(this.party * BPM / 60) % 4 === 3 : blink(t, 2) || glad, brown = '#3b2010';
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [x, y, rx, ry] of [[180.5, 103, 15.5, 17.5], [227, 105, 18.5, 19]]) {
      if (shut) { c.strokeStyle = brown; c.lineWidth = 3.4; c.beginPath(); c.moveTo(x - rx * 0.8, y + 3); c.quadraticCurveTo(x, y + (glad ? -12 : 12), x + rx * 0.8, y + 3); c.stroke(); continue; }
      c.beginPath(); c.ellipse(x, y, rx + 1.6, ry + 1.6, 0, 0, TAU); c.fillStyle = brown; c.fill();
      c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.clip();
      const w = c.createRadialGradient(x - 2, y - 2, rx * 0.3, x, y, ry * 1.1); w.addColorStop(0, '#ffffff'); w.addColorStop(0.7, '#f3f1ee'); w.addColorStop(1, '#b9b4b0'); c.fillStyle = w; c.fillRect(x - rx, y - ry, rx * 2, ry * 2);
      const r = rx * 0.7, px = x + lx * rx * 0.36, py = y + ly * ry * 0.36, iris = c.createLinearGradient(0, py - r, 0, py + r); iris.addColorStop(0, '#1c0d06'); iris.addColorStop(0.5, '#4a2510'); iris.addColorStop(1, '#a5622a');
      c.beginPath(); c.arc(px, py, r, 0, TAU); c.fillStyle = iris; c.fill(); c.beginPath(); c.arc(px, py - r * 0.06, r * 0.62, 0, TAU); c.fillStyle = '#0d0808'; c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px + r * 0.28, py - r * 0.42, r * 0.27, 0, TAU); c.fill(); c.globalAlpha = 0.6; c.beginPath(); c.arc(px - r * 0.34, py + r * 0.42, r * 0.12, 0, TAU); c.fill(); c.globalAlpha = 1;
      c.fillStyle = 'rgba(40,20,10,.22)'; c.beginPath(); c.ellipse(x, y - ry * 1.12, rx * 1.2, ry * 0.6, 0, 0, TAU); c.fill(); c.restore();
    }
    // The brows go up in the middle when it is sad.
    c.strokeStyle = '#4b2b17'; c.lineWidth = 4.4; const lifted = open ? -4 : 0; c.beginPath();
    if (sad) { c.moveTo(166, 82); c.quadraticCurveTo(182, 80, 192, 71); c.moveTo(217, 71); c.quadraticCurveTo(226, 81, 243, 84); }
    else { c.moveTo(167, 81 + lifted); c.quadraticCurveTo(177, 71 + lifted, 192, 77 + lifted); c.moveTo(216, 77 + lifted); c.quadraticCurveTo(231, 70 + lifted, 244, 82 + lifted); }
    c.stroke();
    c.strokeStyle = c.fillStyle = '#5a1d14'; c.lineWidth = 2.8; c.beginPath();
    if (sad) { c.moveTo(178.500, 153); c.quadraticCurveTo(200, 130, 221.500, 156); c.stroke(); }
    else if (open) {
      c.moveTo(177, 143); c.quadraticCurveTo(200, 150, 223, 143); c.quadraticCurveTo(218, 168, 200, 168); c.quadraticCurveTo(182, 168, 177, 143); c.closePath(); c.fill(); c.save(); c.clip();
      c.fillStyle = '#f0707a'; c.beginPath(); c.ellipse(200, 168, 13, 9, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(177, 141); c.quadraticCurveTo(200, 150, 223, 141); c.lineTo(221, 148); c.quadraticCurveTo(200, 156, 179, 148); c.fill(); c.restore(); c.lineWidth = 2; c.stroke();
    } else { c.moveTo(179, 145); c.quadraticCurveTo(200, 164, 222, 145); c.stroke(); }
    c.restore();
  }

  /** The crab: `lift` 0 (under the sand) to 1. */
  private crabAt(c: C, x: number, y: number, k: number, walk: number, claws = 0) {
    c.save(); c.translate(x, y); c.scale(k, k); c.lineJoin = 'round'; c.lineCap = 'round';
    const line = '#7d1d10', shell = (x0: number, y0: number, r: number) => { const g = c.createRadialGradient(x0 - r * 0.35, y0 - r * 0.45, r * 0.1, x0, y0, r); g.addColorStop(0, '#ffb08a'); g.addColorStop(0.4, '#f4593a'); g.addColorStop(1, '#b52a18'); return g; };
    for (const q of [-1, 1]) {
      for (let i = 0; i < 3; i++) { const l = Math.sin(walk * 20 + i * 2 + q) * (walk ? 2.4 : 0); c.beginPath(); c.moveTo(q * 10, -4 + i * 1.5); c.quadraticCurveTo(q * (18 + i), -9 + i * 3, q * (20 - i * 2.4) + l, 1.5); c.strokeStyle = line; c.lineWidth = 3; c.stroke(); c.strokeStyle = '#dd4a2e'; c.lineWidth = 1.9; c.stroke(); }
      const cy = -13 - claws * 9, cx = q * (18 - claws * 6); c.beginPath(); c.moveTo(q * 11, -7); c.lineTo(cx, cy + 3); c.strokeStyle = line; c.lineWidth = 4.2; c.stroke(); c.strokeStyle = '#ea5234'; c.lineWidth = 3; c.stroke();
      c.beginPath(); c.arc(cx, cy, 5.4, -Math.PI / 2 + 0.45, -Math.PI / 2 - 0.45 + TAU); c.lineTo(cx, cy + 0.5); c.closePath(); c.fillStyle = shell(cx, cy, 5.8); c.fill(); c.strokeStyle = line; c.lineWidth = 0.7; c.stroke();
      c.beginPath(); c.moveTo(q * 4.4, -10); c.lineTo(q * 5, -16); c.strokeStyle = '#d6442a'; c.lineWidth = 2.2; c.stroke();
    }
    c.beginPath(); c.ellipse(0, -5, 13.5, 8.6, 0, 0, TAU); c.fillStyle = shell(0, -5, 14); c.fill(); c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = 'rgba(255,240,220,.55)'; c.beginPath(); c.ellipse(-5.5, -9.6, 3.8, 1.5, -0.35, 0, TAU); c.fill(); c.fillStyle = 'rgba(120,20,8,.3)'; for (const [a, b] of [[6, -8], [8.500, -5.500], [4, -5.500]]) { c.beginPath(); c.arc(a, b, 0.8, 0, TAU); c.fill(); }
    const shut = blink(this.time, 5);
    for (const q of [-1, 1]) {
      if (shut) { c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(q * 5 - 3, -17); c.quadraticCurveTo(q * 5, -15.500, q * 5 + 3, -17); c.stroke(); continue; }
      const e = c.createRadialGradient(q * 5 - 1, -18.500, 0.5, q * 5, -17.500, 3.6); e.addColorStop(0, '#fff'); e.addColorStop(0.75, '#f1efec'); e.addColorStop(1, '#a9a3a0'); c.beginPath(); c.arc(q * 5, -17.5, 3.5, 0, TAU); c.fillStyle = e; c.fill();
      c.fillStyle = '#170c08'; c.beginPath(); c.arc(q * 5, -18.4, 1.9, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(q * 5 + 0.7, -19.1, 0.65, 0, TAU); c.fill();
    }
    c.beginPath(); c.moveTo(-3.6, -4.4); c.quadraticCurveTo(0, -1.2, 3.6, -4.4); c.strokeStyle = '#5a130a'; c.lineWidth = 1.3; c.stroke();
    c.restore();
  }
  private home(): P { return [W / 2 - 78 * this.pl.u, this.pl.H - 9 * this.pl.u]; }
  /** While it is out it sits in its hole in the sand, waiting. */
  private crabHome(c: C, L: Look) {
    const { u } = this.pl, [x, y] = this.home(), up = this.crab;
    // The hole is there only while the crab is out.
    if (up < 0.03) return;
    shade(c, x, y, 25 * u * up, 7.5 * u * up, L.shade, 0.8);
    c.save(); c.beginPath(); c.rect(x - 40 * u, y - 60 * u, 80 * u, 60 * u); c.ellipse(x, y, 17 * u, 4.4 * u, 0, 0, Math.PI); c.clip();
    this.crabAt(c, x, y + (1 - up) * 32 * u + Math.sin(this.time * 4) * 0.8 * u, u, 0, 0.35 + 0.35 * Math.sin(this.time * 6)); c.restore();
  }
  /** It runs to the coconut and carries it off over its head. */
  private thief(c: C, b: Bit, p: Paint) {
    const { u, ground } = this.pl, [hx] = this.home(), y = ground + 12 * u, out = b.c < 2 ? -30 : W + 30, r = NUT * this.pl.s, land = 0.34;
    const fall = Math.min(1, b.age / land), carry = Math.max(0, (b.age - 0.55) / (b.life - 0.55)), come = Math.min(1, b.age / 0.5);
    const x = carry > 0 ? b.x + (out - b.x) * carry : hx + (b.x - hx) * come;
    this.crabAt(c, x, y, u, b.age, 0.9);
    this.nut(c, p, carry > 0 ? x : b.x, carry > 0 ? y - 32 * u : b.y + (y - 32 * u - b.y) * fall * fall, r, b.age * 3);
  }
  private crack(c: C, b: Bit, p: Paint, L: Look) {
    const { u, ground } = this.pl, y = ground + 10 * u, fall = 0.2, r = NUT * this.pl.s;
    if (b.age < fall) { const f = b.age / fall; this.nut(c, p, b.x, b.y + (y - r - b.y) * (0.25 + 0.75 * f * f), r, b.age * 14); return; }
    const a = b.age - fall, open = Math.min(1, a / 0.25), gone = Math.max(0, Math.min(1, (b.life - b.age) / 0.6));
    c.save(); c.globalAlpha = gone;
    c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.ellipse(b.x, y + 1 * u, 21 * u * open, 4 * u * open, 0, 0, TAU); c.fill();
    if (a < 0.45) { c.globalAlpha = 1 - a / 0.45; for (let i = 0; i < 9; i++) { const q = Math.PI * (1 + (i + 0.5) / 9), v = (30 + (i % 3) * 14) * u; c.beginPath(); c.arc(b.x + Math.cos(q) * v * a * 2.4, y + Math.sin(q) * v * a * 3 + 150 * a * a * u, (3 - (i % 3) * 0.7) * u, 0, TAU); c.fill(); } c.globalAlpha = gone; }
    if (this.bottles) { c.globalAlpha = gone; beer.broken(c, this.tones.get(this.look)!.cast, b.x - (b.c < 2 ? 22 : -22) * this.pl.s, y - 12 * this.pl.s, 0.8 * this.pl.s, b.c < 2 ? 1 : -1, open, L.shade); c.restore(); return; }
    c.globalAlpha = gone; const { s } = this.pl, jump = Math.sin(open * Math.PI) * 7 * u;
    for (const [n, d] of [['halfL', -1], ['halfR', 1]] as const) { const [sx, sy, sw, sh, , , w, h] = PART[n], x = b.x + d * 31 * s * open; shade(c, x + 4 * s, y + 9 * s, 36 * s, 9 * s, L.shade, 0.5); c.save(); c.translate(x, y - 14 * s - jump); c.rotate(d * (1 - open) * 0.6); c.drawImage(p.cast, sx, sy, sw, sh, -w * s / 2, -h * s / 2, w * s, h * s); c.restore(); }
    c.restore();
  }
  private plus(c: C, b: Bit) {
    const { u } = this.pl, f = b.age / b.life;
    c.save(); c.globalAlpha = 1 - f * f; c.font = `800 ${14 * u}px system-ui, sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 2.6 * u; c.fillStyle = '#ffe25a';
    const y = b.y - f * 22 * u; c.strokeText('+1', b.x, y); c.fillText('+1', b.x, y); c.restore();
  }
}

/** The face of a character for a button, 96 pixels wide. */
export async function faceOf(who: 'monkey' | 'beer'): Promise<(c: C) => void> {
  if (who === 'beer') { await beer.beerReady(); return beer.face; }
  await artReady();
  return (c) => { const v = new CoconutsView(); c.save(); c.scale(0.44, 0.44); c.translate(-112, 4); v.portrait(c); c.restore(); };
}
