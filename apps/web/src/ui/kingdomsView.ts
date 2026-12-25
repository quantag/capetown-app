// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { H, W, at } from '../lib/games/kingdomsMap';
import { REALMS, castleAt, heroOf, isRoad, type Army, type Battle, type Game, type Kind, type March, type Step, type Unit } from '../lib/games/kingdoms';
import { COAT, castle, icon, man, pennant, ruin, ship, village, Pix, MAN_W } from './kingdomsArt';
import { T, paintLand, type Painted } from './kingdomsLand';

/** What the window wants marked on the map. */
export interface Marks { army?: Army; spot?: { x: number; y: number }; /** what the chosen army can reach today: cost per tile */ reach?: number[]; mp: number; way?: Step[]; strike?: boolean }
/** How a march is shown: mine quickly; a foe's that concerns the player slowly, with the camera on it; any other foe's in passing, the camera stays. */
export type Pace = 'mine' | 'watch' | 'pass';
interface Walk { m: March; pts: [number, number][]; /** seconds since it began */ t: number; /** seconds it stands still first, so that the eye finds it */ lead: number; /** tiles a second */ speed: number; pace: Pace; done: () => void }
interface Scene { b: Battle; t: number; step: number; done: () => void }

const FLAGS = 4, LW = W * T, LH = H * T;
const strongest = (u: Unit[]): Kind => (heroOf(u) ? 'h' : u.some((x) => x.k === 'k') ? 'k' : u.some((x) => x.k === 'r') ? 'r' : u.some((x) => x.k === 'a') ? 'a' : 's');

/** Draws the map of Kingdoms, the marches and the battles. One pixel of the pictures is `z` pixels of the screen. */
export class KingdomsView {
  cam = { x: LW / 2, y: LH / 2 };
  z = 2;
  /** The player does not want to watch the others today: nothing more of them is shown. */
  rush = false;
  private want: { x: number; y: number } | null = null;
  private land?: Painted; private of?: Game['land'];
  private small?: HTMLCanvasElement;
  private pics = new Map<string, HTMLCanvasElement>();
  private walk: Walk | null = null;
  private scene: Scene | null = null;
  private pause: { left: number; x: number; y: number; o: number; done: () => void } | null = null;
  private w = 1; private h = 1;

  private pic(key: string, make: () => Pix) { let c = this.pics.get(key); if (!c) { c = make().canvas(); this.pics.set(key, c); } return c; }
  private man(k: Kind, o: number, f: number) { return this.pic(`m${k}${o}${f}`, () => man(k, o, f)); }

  size(w: number, h: number, z: number) { this.w = w; this.h = h; this.z = z; this.clamp(); }
  private clamp() {
    const a = this.w / this.z / 2, b = this.h / this.z / 2;
    this.cam.x = a * 2 >= LW ? LW / 2 : Math.min(LW - a, Math.max(a, this.cam.x)); this.cam.y = b * 2 >= LH ? LH / 2 : Math.min(LH - b, Math.max(b, this.cam.y));
  }
  pan(dx: number, dy: number) { this.want = null; this.cam.x += dx; this.cam.y += dy; this.clamp(); }
  /** Moves the view over a tile, at once or gliding. */
  look(x: number, y: number, now = false) { const p = { x: x * T + T / 2, y: y * T }; if (now) { this.cam = p; this.want = null; this.clamp(); } else this.want = p; }
  /** Glides back to where the camera was. */
  back(p: { x: number; y: number }) { this.want = { ...p }; }
  /** Moves the camera so that a whole way is in sight, or its beginning if it is too long. Says if it had to move. */
  private frame(pts: [number, number][]): boolean {
    if (pts.every(([x, y]) => this.sees(x, y, 1))) return false;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if ((x1 - x0 + 3) * T * this.z <= this.w && (y1 - y0 + 3) * T * this.z <= this.h) this.look((x0 + x1) / 2, (y0 + y1) / 2); else this.look(pts[0][0], pts[0][1]);
    return true;
  }
  /** The tile under a point of the canvas, in its own pixels. */
  tile(px: number, py: number) { return { x: Math.floor((this.cam.x + (px - this.w / 2) / this.z) / T), y: Math.floor((this.cam.y + (py - this.h / 2) / this.z) / T) }; }
  sees(x: number, y: number, m = 0) { return Math.abs(x * T + T / 2 - this.cam.x) < this.w / this.z / 2 - m * T && Math.abs(y * T + T / 2 - this.cam.y) < this.h / this.z / 2 - m * T; }
  get part() { return { x: (this.cam.x - this.w / this.z / 2) / LW, y: (this.cam.y - this.h / this.z / 2) / LH, w: this.w / this.z / LW, h: this.h / this.z / LH }; }

  /** Shows a march, and the battle at its end when the player is in it. The game is already past it. */
  async play(m: March, full: boolean, pace: Pace) {
    const way = m.battle?.won ? m.way.slice(0, -1) : m.way;
    const pts = [m.from, ...way.map((s): [number, number] => [s.x, s.y])], n = way.length;
    // The place of the battle belongs in sight as well.
    const lead = pace !== 'watch' ? 0 : this.frame(m.battle ? [...pts, [m.battle.x, m.battle.y]] : pts) ? 0.6 : 0.35;
    const speed = pace === 'mine' ? 9 : pace === 'watch' ? Math.max(5.5, n / 2.2) : Math.max(6, n / 1.4);
    if (n || lead) await new Promise<void>((done) => { this.walk = { m, pts, t: 0, lead, speed, pace, done }; });
    if (m.battle && full && !(this.rush && m.o)) { this.walk = this.walk ?? { m, pts: [pts[n]], t: 0, lead, speed, pace, done: () => {} }; await new Promise<void>((done) => { this.scene = { b: m.battle!, t: 0, step: Math.max(0.16, Math.min(0.34, 5 / m.battle!.blows.length)), done }; }); }
    this.walk = null;
  }
  /** A moment to see what came of a march, with a frame around the place. */
  rest(m: March, seconds: number) { const e = m.battle?.won || !m.way.length ? m.battle ?? { x: m.from[0], y: m.from[1] } : m.way[m.way.length - 1]; return new Promise<void>((done) => { this.pause = { left: seconds, x: e.x, y: e.y, o: m.o, done }; }); }
  /** Ends what is being shown at once. */
  skip() { if (this.pause) this.pause.left = 0; else if (this.scene) this.scene.t = Math.max(this.scene.t, this.scene.b.blows.length * this.scene.step + 0.5); else if (this.walk) this.walk.t = 1e6; }
  get fighting() { return !!this.scene; }
  get playing() { return !!(this.walk || this.scene); }
  stop() { this.walk?.done(); this.scene?.done(); this.pause?.done(); this.walk = this.scene = this.pause = null; }

  draw(c: CanvasRenderingContext2D, g: Game, marks: Marks, dt: number, now: number) {
    if (this.of !== g.land) { this.of = g.land; this.land = paintLand(g); this.small = undefined; }
    if (this.want) { const k = Math.min(1, dt * (this.walk?.pace === 'watch' ? 5 : 7)), dx = this.want.x - this.cam.x, dy = this.want.y - this.cam.y; const a = { ...this.cam }; this.cam.x += dx * k; this.cam.y += dy * k; this.clamp(); if (Math.hypot(this.cam.x - a.x, this.cam.y - a.y) < 0.15) this.want = null; }
    const { z } = this, ox = Math.round(this.w / 2 - this.cam.x * z), oy = Math.round(this.h / 2 - this.cam.y * z);
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false; c.globalAlpha = 1;
    c.fillStyle = '#17202a'; c.fillRect(0, 0, this.w, this.h);
    c.setTransform(z, 0, 0, z, ox, oy);
    c.drawImage(this.land!.canvas, 0, 0);
    const n = Math.floor(now / 220) % FLAGS, flick = Math.floor(now / 160);
    c.fillStyle = '#e8fbff'; this.land!.glints.forEach(([x, y], i) => { if ((i * 7 + flick) % 23 < 3) c.fillRect(x, y, 3, 1); });
    if (this.land!.sea) { const [x, y] = this.land!.sea; c.drawImage(this.pic('ship', ship), Math.round(x - 20 + Math.sin(now / 5200) * 14), Math.round(y - 26 + Math.sin(now / 700) * 1.4)); }
    // What the chosen army can reach today.
    if (marks.reach) { c.fillStyle = 'rgba(255, 246, 170, .2)'; for (let i = 0; i < W * H; i++) if (marks.reach[i] <= marks.mp && marks.reach[i] > 0) c.fillRect((i % W) * T + 1, Math.floor(i / W) * T + 1, T - 1, T - 1); }
    if (marks.way) for (const s of marks.way) {
      const today = s.c <= marks.mp, x = s.x * T + 12, y = s.y * T + 13;
      c.fillStyle = '#5c3608'; c.fillRect(x - 3, y - 2, 6, 4); c.fillRect(x - 2, y - 3, 4, 6);
      c.fillStyle = today ? '#ffc928' : '#b9bdc6'; c.fillRect(x - 2, y - 2, 4, 4); c.fillStyle = today ? '#fff3a8' : '#eef1f5'; c.fillRect(x - 2, y - 2, 2, 2);
    }
    // Everything that stands, from the back to the front.
    const w = this.walk, hide = w ? w.m.id : -1, list: { y: number; f: () => void }[] = [];
    const image = (p: HTMLCanvasElement, x: number, y: number) => c.drawImage(p, Math.round(x), Math.round(y));
    for (const s of g.sites) {
      const x = s.x * T + 12, y = s.y * T + 24, o = w && w.m.villages && w.pts.some((p) => p[0] === s.x && p[1] === s.y) ? 3 : s.o;
      if (s.k === 'village') { const p = this.pic(`v${s.x % 2}${s.y % 3}`, () => village(s.y % 3 + 2, s.x % 2 === 0)); list.push({ y: y - 6, f: () => { image(p, x - 30, y - 41); if (o < 3) image(this.pic(`p${o}${n}`, () => pennant(o, n)), x + 2, y - 46); } }); }
      else { const p = this.pic('ruin', () => ruin(2)); list.push({ y: y - 6, f: () => { c.globalAlpha = 1; image(p, x - 25, y - 48); if (!s.done && (flick + s.x * 5) % 14 < 3) { c.fillStyle = '#fff3a8'; c.fillRect(x - 3, y - 11, 2, 2); c.fillRect(x - 5, y - 10, 6, 1); c.fillRect(x - 2, y - 13, 1, 6); } } }); }
    }
    for (const q of g.castles) { const o = w && w.m.castle === q ? w.m.was! : q.o; list.push({ y: q.y * T + 20, f: () => image(this.pic(`c${o}${q.home}${n}`, () => castle(o, q.home, n)), q.x * T + 12 - 44, q.y * T + 25 - 92) }); }
    const one = (u: Unit[], o: number, x: number, y: number, f: number, back: boolean, badge = true) => {
      const p = this.man(strongest(u), o, f);
      c.fillStyle = 'rgba(8, 20, 12, .35)'; c.fillRect(Math.round(x) - 9, Math.round(y) + 9, 19, 3);
      if (back) { c.save(); c.translate(Math.round(x) + MAN_W / 2, Math.round(y) - 24); c.scale(-1, 1); c.drawImage(p, 0, 0); c.restore(); } else image(p, x - MAN_W / 2, y - 24);
      if (badge) this.badge(c, o, u.length, Math.round(x), Math.round(y) + 9);
    };
    const show = (u: Unit[], o: number, x: number, y: number) => { const cx = x * T + 12, cy = y * T + 12; list.push({ y: cy + 9, f: () => (castleAt(g, x, y) ? this.badge(c, o, u.length, cx, cy + 6) : one(u, o, cx, cy, 0, o > 0)) }); };
    for (const a of g.armies) if (a.id !== hide) show(a.u, a.o, a.x, a.y);
    if (w?.m.battle) show(w.m.battle.def, w.m.battle.od, w.m.battle.x, w.m.battle.y);
    let ring = this.pause && { x: this.pause.x * T, y: this.pause.y * T, o: this.pause.o };
    if (w) {
      w.t += dt;
      const gone = Math.max(0, w.t - w.lead) * w.speed, i = Math.min(w.pts.length - 1, Math.floor(gone)), k = Math.min(1, gone - i), a = w.pts[i], b = w.pts[Math.min(w.pts.length - 1, i + 1)];
      const x = (a[0] + (b[0] - a[0]) * k) * T + 12, y = (a[1] + (b[1] - a[1]) * k) * T + 12;
      // During a battle the units are taken from the battle, for by now some of them are gone.
      list.push({ y: y + 9.5, f: () => one(w.m.battle?.att ?? w.m.units, w.m.o, x, y, gone ? Math.floor(gone * 2) % 2 : 0, b[0] === a[0] ? w.m.o > 0 : b[0] < a[0]) });
      if (w.pace === 'watch' && gone && !this.scene && !this.sees(Math.floor(x / T), Math.floor(y / T), 2)) this.want = { x, y };
      if (i >= w.pts.length - 1 && w.t >= w.lead && !this.scene) w.done();
      if (w.pace === 'watch' && !this.scene) ring = { x: x - 12, y: y - 12, o: w.m.o };
    }
    list.sort((a, b) => a.y - b.y).forEach((q) => q.f());
    // Corners in the colour of the kingdom around the army to watch.
    if (ring) { const x = Math.round(ring.x) - 5, y = Math.round(ring.y) - 9, e = T + 10; for (const [col, d] of [['#14121c', 1], [COAT[ring.o][1], 0]] as [string, number][]) { c.fillStyle = col; for (const a of [0, 1]) for (const b of [0, 1]) { c.fillRect(x + a * (e - 7) - d, y + b * (e - 2) - d, 7 + d * 2, 2 + d * 2); c.fillRect(x + a * (e - 2) - d, y + b * (e - 7) - d, 2 + d * 2, 7 + d * 2); } } }
    if (this.pause && (this.pause.left -= dt) <= 0) { const p = this.pause; this.pause = null; p.done(); }
    const box = (x: number, y: number) => { const e = Math.floor(now / 400) % 2; c.fillStyle = '#6b4208'; c.fillRect(x * T - 2, y * T - 2, T + 5, 1); c.fillRect(x * T - 2, y * T + T + 2, T + 5, 1); c.fillRect(x * T - 2, y * T - 2, 1, T + 5); c.fillRect(x * T + T + 2, y * T - 2, 1, T + 5); c.fillStyle = e ? '#ffe45a' : '#ffc928'; for (const d of [0, T + 2]) { c.fillRect(x * T - 1, y * T - 1 + d, T + 3, 1); c.fillRect(x * T - 1 + d, y * T - 1, 1, T + 3); } };
    if (marks.army && !w) { const a = marks.army; box(a.x, a.y); this.badge(c, a.o, a.u.length, a.x * T + 12, a.y * T + (castleAt(g, a.x, a.y) ? 18 : 21)); } else if (marks.spot && !w) box(marks.spot.x, marks.spot.y);
    const end = marks.way?.[marks.way.length - 1];
    if (end && !w) { if (marks.strike) { const y = end.y * T - 8 + Math.round(Math.sin(now / 160)); c.fillStyle = '#2a1420'; c.fillRect(end.x * T + 3, y - 3, 18, 18); c.fillStyle = '#e8c55a'; c.fillRect(end.x * T + 4, y - 2, 16, 16); c.fillStyle = '#5c0c1e'; c.fillRect(end.x * T + 5, y - 1, 14, 14); image(this.pic('swords', () => icon('army')), end.x * T + 6, y); } else box(end.x, end.y); }
    if (this.scene) this.battle(c, g, dt, now);
  }

  /** The shield with the number of soldiers. */
  private badge(c: CanvasRenderingContext2D, o: number, n: number, x: number, y: number) {
    const p = this.pic(`b${o}${n}`, () => {
      const q = new Pix(13, 15), k = COAT[o]; q.poly([1, 1, 12, 1, 12, 9, 6.5, 14, 1, 9], '#f3e3b0'); q.poly([2, 2, 11, 2, 11, 8.5, 6.5, 12.5, 2, 8.5], k[2]);
      const D = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111'][n] ?? '';
      [...D].forEach((v, i) => { if (v === '1') q.set(5 + (i % 3), 3 + Math.floor(i / 3), '#ffffff'); }); return q.edge();
    });
    c.drawImage(p, x - 6, y);
  }

  /** The battle in a frame over the map: the first of each side stand against each other. */
  private battle(c: CanvasRenderingContext2D, g: Game, dt: number, now: number) {
    const s = this.scene!, b = s.b; s.t += dt;
    const BW = 230, BH = 132, z = Math.max(1, Math.floor(Math.min(this.w * 0.96 / BW, this.h * 0.94 / BH) * 2) / 2), ox = Math.round((this.w - BW * z) / 2), oy = Math.round((this.h - BH * z) / 2);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(8, 10, 18, .6)'; c.fillRect(0, 0, this.w, this.h);
    c.setTransform(z, 0, 0, z, ox, oy);
    c.fillStyle = '#1c1410'; c.fillRect(0, 0, BW, BH); c.fillStyle = '#c99a3c'; c.fillRect(1, 1, BW - 2, BH - 2); c.fillStyle = '#ffe08a'; c.fillRect(1, 1, BW - 2, 1); c.fillStyle = '#3a2416'; c.fillRect(3, 3, BW - 6, BH - 6);
    c.save(); c.beginPath(); c.rect(5, 20, BW - 10, BH - 25); c.clip();
    c.fillStyle = '#7cc4ee'; c.fillRect(5, 20, BW - 10, 40); c.fillStyle = '#a9dcf5'; c.fillRect(5, 38, BW - 10, 22); c.fillStyle = '#f4fbff'; for (const [x, y, q] of [[24, 28, 26], [30, 25, 13], [92, 34, 30], [99, 31, 14], [170, 27, 22]]) c.fillRect(x, y, q, 3); c.fillStyle = '#4b9a24'; c.fillRect(5, 58, BW - 10, 70); c.fillStyle = '#58a82a'; for (let i = 0; i < 90; i++) c.fillRect(5 + (i * 53) % 220, 60 + (i * 29) % 66, 4, 1);
    const hold = castleAt(g, b.x, b.y);
    if (b.castle && hold) c.drawImage(this.pic(`c${b.od}${hold.home}0`, () => castle(b.od, hold.home, 0)), 138, 6);
    else for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#1f6330' : '#38862f'; const x = 8 + i * 19, h = 10 + (i * 7) % 9; for (let k = 0; k < h; k++) c.fillRect(x - Math.floor(k / 2), 60 - h + k, Math.floor(k / 2) * 2 + 1, 1); }
    // How the battle stands after so many blows.
    const n = Math.min(b.blows.length, Math.floor(s.t / s.step)), k = s.t / s.step - n, cur = b.blows[n];
    const out = [0, 0], hurt = [0, 0]; for (let i = 0; i < n; i++) { const q = b.blows[i]; if (q.out) { out[q.side]++; hurt[q.side] = 0; } else hurt[q.side]++; }
    ([b.att, b.def] as Unit[][]).forEach((u, side) => {
      const o = side ? b.od : b.oa, dir = side ? -1 : 1;
      // Back rows first, so that nearer ones stand before those behind them.
      const rows = u.map((_, i) => i).slice(out[side]).sort((p, q) => (p === out[side] ? 9 : (p - out[side] - 1) % 3) - (q === out[side] ? 9 : (q - out[side] - 1) % 3));
      for (const i of rows) {
        const r = i - out[side], front = r === 0, x0 = 115 - dir * (front ? 20 : 48 + Math.floor((r - 1) / 3) * 24 + ((r - 1) % 3) * 5), y0 = front ? 108 : 86 + ((r - 1) % 3) * 17;
        const strikes = front && cur && cur.side !== side, struck = front && cur?.side === side, lunge = strikes ? Math.sin(Math.min(1, k * 1.4) * Math.PI) * 9 : 0, falls = struck && cur!.out && k > 0.5;
        const x = x0 + dir * lunge - (struck && k > 0.45 ? dir * 3 : 0), y = y0 + (falls ? (k - 0.5) * 14 : 0) - (n >= b.blows.length ? Math.abs(Math.sin(now / 130 + i)) * 3 : 0);
        c.globalAlpha = falls ? Math.max(0, 1 - (k - 0.5) * 2) : 1;
        c.fillStyle = 'rgba(8, 20, 12, .35)'; c.fillRect(Math.round(x) - 9, Math.round(y0) + 10, 19, 3);
        c.save(); c.translate(Math.round(x), Math.round(y) - 24); c.scale(dir, 1); c.drawImage(this.man(u[i].k, o, strikes ? 1 : 0), -MAN_W / 2, 0); c.restore();
        if (front) for (let q = 0; q < 2; q++) { c.fillStyle = '#1c1a24'; c.fillRect(Math.round(x) - 7 + q * 8, y0 + 14, 7, 4); c.fillStyle = q < 2 - hurt[side] - (struck && k > 0.5 ? 1 : 0) ? '#7be04a' : '#7a2430'; c.fillRect(Math.round(x) - 6 + q * 8, y0 + 15, 5, 2); }
        if (struck && k > 0.4 && k < 0.75) { c.fillStyle = '#fff6c0'; for (const [a, d] of [[0, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]]) c.fillRect(Math.round(x) + a - 1, y0 - 8 + d - 1, 3, 3); }
        c.globalAlpha = 1;
      }
    });
    c.restore();
    // The title, in the letters of the page, so it is sharp.
    c.setTransform(1, 0, 0, 1, ox, oy); c.textAlign = 'center'; c.textBaseline = 'middle';
    const over = n >= b.blows.length, name = (o: number) => (o === 0 ? 'you' : o === 3 ? 'the free castle' : `the ${REALMS[o]}`);
    let text = over ? (b.won ? (b.oa === 0 ? 'Victory!' : `${name(b.oa)} win`) : b.od === 0 ? 'The attack is beaten off!' : 'The attack failed') : b.castle ? `${name(b.oa)} attack ${b.castle}` : `${name(b.oa)} against ${name(b.od)}`;
    text = text[0].toUpperCase() + text.slice(1);
    let f = Math.round(11 * z); do { c.font = `700 ${f}px Georgia, 'Times New Roman', serif`; f--; } while (f > 8 && c.measureText(text).width > (BW - 24) * z);
    c.fillStyle = '#1c1410'; c.fillText(text, BW * z / 2, 12.5 * z); c.fillStyle = '#ffe9b0'; c.fillText(text, BW * z / 2, 11.5 * z);
    if (s.t > b.blows.length * s.step + 1.1) { this.scene = null; s.done(); }
  }
  /** Which blow of the battle on screen is being struck; the window makes the sounds. */
  get blow() { return this.scene ? Math.min(this.scene.b.blows.length, Math.floor(this.scene.t / this.scene.step + 0.5)) : -1; }

  /** The small map: the land, whose castles and armies are where, and the part that is on screen. */
  mini(cv: HTMLCanvasElement, g: Game) {
    const K = 4; if (cv.width !== W * K) { cv.width = W * K; cv.height = H * K; }
    const c = cv.getContext('2d'); if (!c) return;
    if (!this.small || this.of !== g.land) {
      const p = new Pix(W * K, H * K), col: Record<string, string[]> = { '.': ['#5fae30', '#58a52b'], f: ['#2b7431', '#3f8f34'], h: ['#8f9a72', '#6fa544'], m: ['#b9b4bd', '#f1f6fb'], '~': ['#1c66b8', '#2274c6'], r: ['#2f8fe0', '#3f9fe8'], '#': ['#5fae30', '#58a52b'] };
      for (let y = 0; y < H * K; y++) for (let x = 0; x < W * K; x++) { const i = at(Math.floor(x / K), Math.floor(y / K)), t = g.land.ground[i]; p.set(x, y, col[t][(x * 5 + y * 3) % 7 < 3 ? 1 : 0]); }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isRoad(g, x, y)) p.rect(x * K + 1, y * K + 1, 2, 2, '#e2bf7c');
      this.small = p.canvas();
    }
    c.drawImage(this.small, 0, 0);
    for (const s of g.sites) { c.fillStyle = '#2a2018'; c.fillRect(s.x * K, s.y * K, 4, 4); c.fillStyle = s.k === 'ruin' ? (s.done ? '#77727c' : '#d9d5c9') : s.o < 3 ? COAT[s.o][1] : '#f2d9a2'; c.fillRect(s.x * K + 1, s.y * K + 1, 2, 2); }
    for (const q of g.castles) { const x = q.x * K - 3, y = q.y * K - 5; c.fillStyle = '#14121c'; c.fillRect(x - 1, y - 1, 12, 11); c.fillStyle = COAT[q.o][q.o === 3 ? 0 : 1]; c.fillRect(x, y + 3, 10, 6); for (const d of [0, 4, 8]) c.fillRect(x + d, y, 2, 4); c.fillStyle = '#14121c'; c.fillRect(x + 4, y + 6, 2, 3); }
    for (const a of g.armies) if (a.o < 3 && !castleAt(g, a.x, a.y)) { c.fillStyle = '#fff'; c.fillRect(a.x * K - 1, a.y * K - 1, 6, 6); c.fillStyle = COAT[a.o][1]; c.fillRect(a.x * K, a.y * K, 4, 4); }
    const v = this.part; c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(Math.max(1, v.x * cv.width), Math.max(1, v.y * cv.height), Math.min(cv.width - 2, v.w * cv.width), Math.min(cv.height - 2, v.h * cv.height));
  }
}
