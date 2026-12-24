// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { CHARGE, DART, DRIFTER, FOOT, GROUND, H, SHIP, SHOT, TX, TY, W, WEIGHT, tip, type Dart, type Drifter, type Game, type Ship, type Walker, type Weight } from '../lib/games/skyguard';
import { alpha, ball, darker, ground, halo, lighter, mix, type Pal } from './paint';

/**
 * The picture of Sky Guard: the sky, the planes, the little oddballs under their parachutes, the gun, and
 * everything that only the eye needs (bursts, smoke, a canopy drifting off, the gun's kick). The rules know
 * nothing of this file; it looks at the game before and after each run of steps and shows what changed.
 * All drawing is our own.
 */

/** Our own colours for the planes and the parachutes they let down. Mid tones: they show on a dark and on a light sky. */
export const COLOURS = ['#2fa89a', '#3d8fd9', '#7d6be0', '#d15a9a', '#dc7330', '#bd8e16'];
/** Faces of the six kinds of jumper: nobody says they have to be the colour of people. */
const SKINS = ['#ffd9b0', '#ffe27a', '#b9f0c8', '#ffc9de', '#cfd9ff', '#ffcf9e'];
/** The outline that makes it a cartoon. */
const INK = (p: Pal) => (p.dark ? '#0b0f16' : '#1b2230');

type FxKind = 'boom' | 'puff' | 'dust' | 'chute' | 'sparks' | 'zap';
interface Fx { kind: FxKind; x: number; y: number; t: number; life: number; colour: string; size: number; seed: number }
/** What was in the game before a run of steps: the things themselves (the rules move them in place) and who still had a canopy. */
export interface Before { ships: Ship[]; drifters: Drifter[]; whole: Set<Drifter>; walkers: Walker[]; darts: Dart[]; weights: Weight[]; fired: number }

/** A number from 0 to 1 that is always the same for the same `n`: for stars, debris and the like. */
const chance = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

export class SkyView {
  private fx: Fx[] = [];
  private who = new WeakMap<Walker, number>();
  /** Seconds the picture has been running (it stands still while the game is paused). */
  time = 0;
  /** 1 right after a shot, falling to 0: the barrel's kick and the flash at its mouth. */
  private kick = 0;
  /** 1 right after a lost life, falling to 0. */
  private hurt = 0;

  before(g: Game): Before {
    return { ships: [...g.ships], drifters: [...g.drifters], whole: new Set(g.drifters.filter((d) => !d.cut)), walkers: [...g.walkers], darts: [...g.darts], weights: [...g.weights], fired: g.fired };
  }

  /** Compares the game with what it was and starts the effects for what happened in between. */
  after(g: Game, b: Before, lost: boolean): void {
    const add = (kind: FxKind, x: number, y: number, life: number, colour: string, size = 1) => { if (this.fx.length < 60) this.fx.push({ kind, x, y, t: 0, life, colour, size, seed: Math.floor(this.time * 1000 + x * 7 + y * 13) }); };
    if (g.fired !== b.fired) this.kick = 1;
    if (lost) this.hurt = 1;
    for (const s of b.ships) if (!g.ships.includes(s) && s.x > -SHIP.w && s.x < W + SHIP.w) add('boom', s.x, s.y, 0.7, COLOURS[s.colour], 1.25);
    for (const d of b.darts) if (!g.darts.includes(d) && d.x > 0 && d.x < W) add('boom', d.x, DART.y, 0.55, '#f2a53a', 0.8);
    for (const d of b.drifters) {
      const gone = !g.drifters.includes(d);
      if (gone && d.y + DRIFTER.r < GROUND - 2) { add('puff', d.x, d.y, 0.45, COLOURS[d.colour]); if (!d.cut) add('chute', d.x, d.y - DRIFTER.top, 1.5, COLOURS[d.colour]); }
      else if (gone && d.cut) add('dust', d.x, GROUND, 0.55, '#b9a58a');
      else if (!gone && d.cut && b.whole.has(d)) { add('chute', d.x, d.y - DRIFTER.top, 1.5, COLOURS[d.colour]); add('sparks', d.x, d.y - DRIFTER.top, 0.3, COLOURS[d.colour], 0.7); }
    }
    for (const k of b.weights) if (!g.weights.includes(k)) {
      if (k.y >= GROUND - 1) add('dust', k.x, GROUND, 0.5, '#b9a58a');
      else if (lost && Math.hypot(k.x - TX, k.y - TY) < 30) add('boom', TX, TY - 4, 0.6, '#f2a53a', 1);
      else add('boom', k.x, k.y, 0.45, '#f2a53a', 0.6);
    }
    for (const k of b.walkers) if (!g.walkers.includes(k)) {
      if (Math.abs(k.x - TX) <= FOOT + 2) add('sparks', k.x, GROUND - 8, 0.4, '#f2a53a', 1);
      else add('zap', k.x, GROUND - 8, 0.5, '#8fd3ff');
    }
  }

  /** Moves the picture's own clock on. */
  tick(dt: number): void {
    this.time += dt;
    this.kick = Math.max(0, this.kick - dt * 7);
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    for (let i = this.fx.length - 1; i >= 0; i--) { this.fx[i].t += dt; if (this.fx[i].t >= this.fx[i].life) this.fx.splice(i, 1); }
  }

  /** A new game: nothing of the old one stays in the air. */
  clear(): void { this.fx = []; this.kick = 0; this.hurt = 0; }

  draw(c: CanvasRenderingContext2D, g: Game, p: Pal): void {
    const t = this.time;
    c.save();
    // A lost life shakes the picture a little.
    if (this.hurt > 0.55) c.translate(Math.sin(t * 90) * 2.2 * this.hurt, Math.cos(t * 70) * 1.4 * this.hurt);
    this.sky(c, p, t);
    this.land(c, g, p);
    for (const s of g.ships) plane(c, s, p, t);
    for (const d of g.darts) jet(c, d, p, t);
    for (const f of this.fx) if (f.kind === 'chute') looseCanopy(c, f, p);
    for (const d of g.drifters) {
      const sway = Math.sin(t * 2.1 + d.x * 0.37);
      if (d.cut) person(c, d.x, d.y, p, { arms: 'flail', legs: Math.sin(t * 17 + d.x), lean: Math.sin(t * 9 + d.x) * 0.5, kind: d.colour, t });
      else { canopy(c, d.x, d.y - DRIFTER.top, COLOURS[d.colour], p, sway); person(c, d.x, d.y, p, { arms: 'up', legs: sway * 0.35, lean: sway * 0.06, kind: d.colour, t }); }
    }
    for (const k of g.weights) bomb(c, k);
    for (const k of g.walkers) {
      // The rules do not say who a walker is, so the picture remembers it from where it landed.
      let kind = this.who.get(k); if (kind === undefined) { kind = Math.abs(Math.floor(k.x * 3)) % 6; this.who.set(k, kind); }
      const dir = Math.sign(TX - k.x) || 1, hop = Math.abs(Math.sin(t * 11 + k.x));
      person(c, k.x, GROUND - 12 - hop * 1.2, p, { arms: 'walk', legs: Math.sin(t * 11 + k.x), lean: dir * 0.12, kind, dir, t });
    }
    for (const s of g.shots) {
      const len = Math.hypot(s.vx, s.vy) || 1, bx = s.x - s.vx / len * 9, by = s.y - s.vy / len * 9;
      const tr = c.createLinearGradient(bx, by, s.x, s.y); tr.addColorStop(0, 'rgba(255,176,64,0)'); tr.addColorStop(1, p.dark ? 'rgba(255,214,130,.95)' : 'rgba(214,96,20,.95)');
      c.strokeStyle = tr; c.lineWidth = 2.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(bx, by); c.lineTo(s.x, s.y); c.stroke(); c.lineCap = 'butt';
      halo(c, s.x, s.y, SHOT.r * 3.5, '#ffb040', p.dark ? 0.5 : 0.3);
      c.beginPath(); c.arc(s.x, s.y, SHOT.r * 0.8, 0, Math.PI * 2); c.fillStyle = p.text; c.fill();
    }
    this.gun(c, g, p);
    for (const f of this.fx) if (f.kind !== 'chute') effect(c, f, p);
    if (g.flash > 0) {
      const f = 1 - g.flash / 0.45;
      c.globalAlpha = 1 - f; c.strokeStyle = '#8fd3ff'; c.lineWidth = 3.5 - f * 2;
      c.beginPath(); c.ellipse(TX, GROUND, 20 + f * (W / 2), 4 + f * 18, 0, Math.PI, Math.PI * 2); c.stroke();
      c.strokeStyle = p.accent; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(TX, GROUND, 10 + f * (W / 2.4), 2 + f * 10, 0, Math.PI, Math.PI * 2); c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();
    if (this.hurt > 0) {
      const v = c.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7);
      v.addColorStop(0, 'rgba(226,60,50,0)'); v.addColorStop(1, `rgba(226,60,50,${0.5 * this.hurt})`);
      c.fillStyle = v; c.fillRect(0, 0, W, H);
    }
  }

  /** The sky: at night stars and a moon, by day a sun and slow clouds. */
  private sky(c: CanvasRenderingContext2D, p: Pal, t: number): void {
    ground(c, W, H, p);
    if (p.dark) {
      for (let i = 0; i < 60; i++) {
        const sx = chance(i) * W, sy = chance(i + 100) * (GROUND - 70), big = i % 6 === 0;
        c.globalAlpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * (0.8 + chance(i + 200) * 2) + i));
        c.fillStyle = p.text; c.beginPath(); c.arc(sx, sy, big ? 0.9 : 0.5, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
      halo(c, 266, 54, 46, '#cfe0ff', 0.22);
      ball(c, 266, 54, 13, '#dfe7f5');
      c.fillStyle = 'rgba(120,135,165,.35)';
      for (const [mx, my, mr] of [[262, 50, 3], [271, 58, 2.2], [264, 60, 1.4]]) { c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.fill(); }
    } else {
      halo(c, 266, 54, 60, '#ffd76a', 0.45);
      ball(c, 266, 54, 13, '#ffcf4a');
    }
    // Clouds drift slowly from left to right and come round again.
    c.fillStyle = p.dark ? alpha(mix(p.bg, '#9fb2d0', 0.35), 0.4) : 'rgba(255,255,255,.85)';
    for (const [x0, cy, cw, sp] of [[40, 64, 30, 3.2], [190, 128, 40, 2.1], [120, 30, 24, 4.1], [300, 268, 34, 1.6]]) {
      const cx = ((x0 + t * sp + cw * 2) % (W + cw * 4)) - cw * 2;
      c.beginPath();
      c.ellipse(cx, cy, cw, cw * 0.26, 0, 0, Math.PI * 2); c.ellipse(cx - cw * 0.35, cy - cw * 0.14, cw * 0.42, cw * 0.24, 0, 0, Math.PI * 2);
      c.ellipse(cx + cw * 0.3, cy - cw * 0.2, cw * 0.5, cw * 0.3, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  /** Far hills, the roofs of a town with lit windows, and the ground with the Pulse meter in it. */
  private land(c: CanvasRenderingContext2D, g: Game, p: Pal): void {
    for (const [base, amp, len, share] of [[52, 16, 0.021, p.dark ? 0.16 : 0.12], [30, 11, 0.037, p.dark ? 0.24 : 0.2]] as const) {
      c.fillStyle = mix(p.bg, p.game, share); c.beginPath(); c.moveTo(0, GROUND);
      for (let x = 0; x <= W; x += 4) c.lineTo(x, GROUND - base - Math.sin(x * len + base) * amp - Math.sin(x * len * 2.3 + 1) * amp * 0.4);
      c.lineTo(W, GROUND); c.closePath(); c.fill();
    }
    const roofs = mix(p.bg, p.game, p.dark ? 0.34 : 0.32);
    for (let x = 0, i = 0; x < W; i++) {
      const bw = 14 + (i * 7) % 16, bh = 9 + (i * 13) % 26;
      // The town leaves room for the gun.
      if (x + bw < TX - 26 || x > TX + 26) {
        c.fillStyle = roofs; c.fillRect(x, GROUND - bh, bw - 1, bh);
        if (i % 3 === 0) { c.beginPath(); c.moveTo(x - 1, GROUND - bh); c.lineTo(x + (bw - 1) / 2, GROUND - bh - 6); c.lineTo(x + bw, GROUND - bh); c.closePath(); c.fill(); }
        c.fillStyle = p.dark ? 'rgba(255,214,130,.75)' : alpha(p.bg, 0.7);
        for (let wy = GROUND - bh + 4, r = 0; wy < GROUND - 5; wy += 7, r++) for (let wx = x + 3, q = 0; wx < x + bw - 4; wx += 5, q++) if (chance(i * 31 + r * 7 + q) > (p.dark ? 0.55 : 0.3)) c.fillRect(wx, wy, 2.2, 3);
      }
      x += bw;
    }
    const gg = c.createLinearGradient(0, GROUND, 0, H);
    gg.addColorStop(0, p.dark ? mix('#3d6b46', p.bg, 0.35) : '#7fba6a'); gg.addColorStop(0.3, p.dark ? mix('#4a4236', p.bg, 0.3) : '#b89a72'); gg.addColorStop(1, p.dark ? mix('#2c2822', p.bg, 0.4) : '#9c8362');
    c.fillStyle = gg; c.fillRect(0, GROUND, W, H - GROUND);
    c.strokeStyle = p.dark ? '#5d9a63' : '#5a9a4a'; c.lineWidth = 1; c.beginPath();
    for (let x = 3; x < W; x += 7) { const hgt = 2 + chance(x) * 3; c.moveTo(x, GROUND + 1); c.lineTo(x - 1.2, GROUND - hgt); c.moveTo(x + 1.5, GROUND + 1); c.lineTo(x + 2.4, GROUND - hgt * 0.7); }
    c.stroke();
    c.fillStyle = 'rgba(0,0,0,.16)';
    for (let i = 0; i < 26; i++) c.fillRect(chance(i + 400) * W, GROUND + 9 + chance(i + 500) * (H - GROUND - 12), 2.4, 1.2);
    // The Pulse meter.
    const mw = 120, mx = TX - mw / 2, my = GROUND + 14;
    c.beginPath(); c.roundRect(mx - 1.5, my - 1.5, mw + 3, 9, 4.5); c.fillStyle = 'rgba(0,0,0,.35)'; c.fill();
    if (g.charge > 0) {
      const full = g.charge >= CHARGE;
      c.beginPath(); c.roundRect(mx, my, mw * g.charge / CHARGE, 6, 3); c.fillStyle = full ? '#8fd3ff' : 'rgba(255,255,255,.6)'; c.fill();
      if (full) halo(c, TX, my + 3, mw * 0.6, '#8fd3ff', 0.3 + 0.2 * Math.sin(this.time * 6));
    }
  }

  /** The gun: sandbags, a riveted foot, a dome that turns with the barrel, and the barrel with its kick. */
  private gun(c: CanvasRenderingContext2D, g: Game, p: Pal): void {
    const sin = Math.sin(g.angle), cos = Math.cos(g.angle), back = this.kick * 3.5, end = tip(g);
    c.fillStyle = p.dark ? '#8b7a5c' : '#b79f73'; c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 0.6;
    for (const [bx, by] of [[-27, 0], [-19, 0], [-23, -5], [19, 0], [27, 0], [23, -5]]) { c.beginPath(); c.ellipse(TX + bx, GROUND - 3 + by, 5, 3, 0, 0, Math.PI * 2); c.fill(); c.stroke(); }
    // The barrel, drawn first so that the dome covers its root.
    const x0 = TX - sin * back, y0 = TY + cos * back, x1 = end.x - sin * back, y1 = end.y + cos * back;
    c.lineCap = 'round';
    c.strokeStyle = p.dark ? 'rgba(0,0,0,.55)' : 'rgba(0,0,0,.35)'; c.lineWidth = 7.5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.strokeStyle = p.text; c.lineWidth = 5.5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.lineCap = 'butt';
    c.strokeStyle = mix(p.text, p.bg, 0.45); c.lineWidth = 7; c.beginPath(); c.moveTo(x1 - sin * 4.5, y1 + cos * 4.5); c.lineTo(x1 - sin * 1.5, y1 + cos * 1.5); c.stroke();
    if (this.kick > 0.45) {
      const fx = end.x + sin * 5, fy = end.y - cos * 5, r = 4 + this.kick * 5;
      halo(c, fx, fy, r * 2.4, '#ffb040', 0.7);
      c.fillStyle = '#fff3c4'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = g.angle + i * Math.PI / 5, rr = i % 2 ? r * 0.4 : r; c.lineTo(fx + Math.sin(a) * rr, fy - Math.cos(a) * rr); }
      c.closePath(); c.fill();
    }
    const body = c.createLinearGradient(TX - FOOT, 0, TX + FOOT, 0); body.addColorStop(0, lighter(p.accent, 0.25)); body.addColorStop(0.55, p.accent); body.addColorStop(1, darker(p.accent, 0.38));
    c.fillStyle = body;
    c.beginPath(); c.moveTo(TX - FOOT - 3, GROUND); c.lineTo(TX - FOOT + 1, TY + 3); c.lineTo(TX + FOOT - 1, TY + 3); c.lineTo(TX + FOOT + 3, GROUND); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(TX - FOOT - 1.5, GROUND - 5, FOOT * 2 + 3, 5);
    c.fillStyle = 'rgba(255,255,255,.4)';
    for (const rx of [-9, -3, 3, 9]) { c.beginPath(); c.arc(TX + rx, GROUND - 2.5, 0.9, 0, Math.PI * 2); c.fill(); }
    c.beginPath(); c.roundRect(TX - FOOT + 4, TY + 7, FOOT * 2 - 8, 2.2, 1.1); c.fill();
    const dome = c.createRadialGradient(TX - 4, TY - 5, 1, TX, TY, 12); dome.addColorStop(0, lighter(p.accent, 0.45)); dome.addColorStop(0.6, p.accent); dome.addColorStop(1, darker(p.accent, 0.4));
    c.fillStyle = dome; c.beginPath(); c.arc(TX, TY + 3, 11, Math.PI, Math.PI * 2); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(TX, TY, 2.2, 0, Math.PI * 2); c.fill();
  }
}

/** A plane out of a cartoon: a fat body, a spinning propeller, a wing, wheels, and a pilot who looks out. */
function plane(c: CanvasRenderingContext2D, s: Ship, p: Pal, t: number): void {
  // By day the planes are a shade deeper, so that they stand out against a light sky.
  const col = p.dark ? COLOURS[s.colour] : darker(COLOURS[s.colour], 0.14), bob = Math.sin(t * 2.3 + s.y) * 1, ink = INK(p);
  c.save(); c.translate(s.x, s.y + bob); c.scale(s.dir, 1); c.rotate(Math.sin(t * 1.9 + s.y) * 0.05);
  c.lineJoin = 'round'; c.strokeStyle = ink; c.lineWidth = 0.9;
  // The tail: a fin up and a small wing behind.
  c.fillStyle = darker(col, 0.18);
  c.beginPath(); c.moveTo(-13, -3); c.quadraticCurveTo(-19, -14, -22, -11); c.lineTo(-19, -1); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.ellipse(-18, 0.5, 5, 1.8, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  // The wheels.
  c.lineWidth = 1.1; c.beginPath(); c.moveTo(3, 6); c.lineTo(5, 10.5); c.stroke();
  c.fillStyle = ink; c.beginPath(); c.arc(5.4, 11, 2.3, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#c9d1dc'; c.beginPath(); c.arc(5.4, 11, 0.9, 0, Math.PI * 2); c.fill();
  // The body: round at the nose, thin at the tail, a light belly.
  c.lineWidth = 0.9;
  const body = new Path2D(); body.moveTo(19, 0); body.bezierCurveTo(19, -9, 6, -9, -4, -6.5); body.quadraticCurveTo(-16, -4, -21, -2); body.lineTo(-21, 1.5); body.quadraticCurveTo(-10, 8, 4, 8); body.bezierCurveTo(14, 8, 19, 6, 19, 0); body.closePath();
  const hull = c.createLinearGradient(0, -9, 0, 8); hull.addColorStop(0, lighter(col, 0.3)); hull.addColorStop(0.5, col); hull.addColorStop(1, darker(col, 0.25));
  c.fillStyle = hull; c.fill(body);
  c.save(); c.clip(body);
  c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(4, 9.5, 17, 4.5, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(13.5, -9); c.lineTo(16, -9); c.lineTo(16, 9); c.lineTo(13.5, 9); c.closePath(); c.fill();
  c.restore();
  c.stroke(body);
  // The pilot under a glass hood.
  c.fillStyle = p.dark ? 'rgba(190,225,255,.5)' : 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(2, -6.6, 5.2, Math.PI, Math.PI * 2); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = SKINS[(s.colour + 3) % 6]; c.beginPath(); c.arc(2.4, -7.6, 2.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#6b4a2e'; c.beginPath(); c.arc(2.4, -8.1, 2.7, Math.PI, Math.PI * 2); c.closePath(); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(3.6, -7.6, 1.1, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#10151d'; c.beginPath(); c.arc(4, -7.5, 0.5, 0, Math.PI * 2); c.fill();
  // The wing on this side, and a door for the jumpers.
  c.fillStyle = p.dark ? lighter(col, 0.14) : darker(col, 0.3); c.beginPath(); c.ellipse(-1, 2.6, 9.5, 2.7, -0.08, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(-1, 1.6, 6.5, 0.8, -0.08, 0, Math.PI * 2); c.fill();
  // The propeller: a nose cap and a blur of blades.
  const blade = Math.abs(Math.sin(t * 45 + s.y));
  c.fillStyle = alpha(p.text, 0.16); c.beginPath(); c.ellipse(21, 0, 1.6, 10, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = alpha(p.text, 0.8); c.lineWidth = 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(21, -10 * blade); c.lineTo(21, 10 * blade); c.stroke(); c.lineCap = 'butt';
  c.strokeStyle = ink; c.lineWidth = 0.9; c.fillStyle = '#e2483d'; c.beginPath(); c.ellipse(20, 0, 2.6, 2.4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.restore();
}

/** A dart: a small fast plane with swept wings and a flame behind it. */
function jet(c: CanvasRenderingContext2D, k: Dart, p: Pal, t: number): void {
  const d = k.dir, y = DART.y, body = p.dark ? '#e6ecf3' : '#2b3340';
  const fl = 6 + Math.sin(t * 60) * 2.5;
  const fg = c.createLinearGradient(k.x - d * DART.w, 0, k.x - d * (DART.w + fl), 0); fg.addColorStop(0, 'rgba(255,196,80,.95)'); fg.addColorStop(1, 'rgba(255,90,40,0)');
  c.fillStyle = fg; c.beginPath(); c.moveTo(k.x - d * (DART.w - 1), y - 1.8); c.lineTo(k.x - d * (DART.w + fl), y); c.lineTo(k.x - d * (DART.w - 1), y + 1.8); c.closePath(); c.fill();
  c.fillStyle = mix(body, p.bg, 0.3);
  c.beginPath(); c.moveTo(k.x + d * 2, y); c.lineTo(k.x - d * 7, y - DART.h - 2); c.lineTo(k.x - d * 10, y - DART.h - 2); c.lineTo(k.x - d * 5, y); c.lineTo(k.x - d * 10, y + DART.h + 2); c.lineTo(k.x - d * 7, y + DART.h + 2); c.closePath(); c.fill();
  c.fillStyle = body;
  c.beginPath(); c.moveTo(k.x + d * (DART.w + 2), y); c.quadraticCurveTo(k.x + d * 4, y - 3.4, k.x - d * DART.w, y - 2.2); c.lineTo(k.x - d * DART.w, y + 2.2); c.quadraticCurveTo(k.x + d * 4, y + 3.4, k.x + d * (DART.w + 2), y); c.fill();
  c.beginPath(); c.moveTo(k.x - d * (DART.w - 4), y - 1.5); c.lineTo(k.x - d * (DART.w + 1), y - DART.h - 1.5); c.lineTo(k.x - d * (DART.w - 1), y - 1.5); c.closePath(); c.fill();
  // A cross eye and a row of teeth: the dart means it.
  c.fillStyle = '#fff'; c.beginPath(); c.arc(k.x + d * 6, y - 1, 1.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e2483d'; c.beginPath(); c.arc(k.x + d * 6.5, y - 0.8, 0.7, 0, Math.PI * 2); c.fill();
  c.strokeStyle = body; c.lineWidth = 0.8; c.beginPath(); c.moveTo(k.x + d * 3.8, y - 2.6); c.lineTo(k.x + d * 7.8, y - 1.4); c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(k.x + d * 12, y + 0.6);
  for (let i = 0; i < 4; i++) { c.lineTo(k.x + d * (11 - i * 1.4), y + 2.2); c.lineTo(k.x + d * (10.3 - i * 1.4), y + 0.9); }
  c.closePath(); c.fill();
  c.fillStyle = '#e2483d'; c.fillRect(k.x - d * 4 - 1, y + 1, 2, 1.1);
}

/** A parachute: a dome of gores with a scalloped edge and its lines down to the shoulders. `sway` is -1 to 1. */
function canopy(c: CanvasRenderingContext2D, x: number, cy: number, col: string, p: Pal, sway: number): void {
  const R = DRIFTER.canopy + 2.5, px = x + sway * 1.2, edge = cy + 1.5;
  c.strokeStyle = alpha(p.text, p.dark ? 0.55 : 0.5); c.lineWidth = 0.55; c.beginPath();
  for (const e of [-1, -0.5, 0, 0.5, 1]) { c.moveTo(px + e * R, edge); c.lineTo(x + Math.sign(e) * 4.6, cy + DRIFTER.top - 1.8); }
  c.stroke();
  c.save();
  c.beginPath(); c.moveTo(px - R, edge);
  c.bezierCurveTo(px - R, cy - R * 1.15, px + R, cy - R * 1.15, px + R, edge);
  for (let i = 3; i >= 0; i--) c.quadraticCurveTo(px - R + (i + 0.5) * R / 2, edge - 3.2, px - R + i * R / 2, edge);
  c.closePath(); c.clip();
  const dome = c.createLinearGradient(0, cy - R, 0, edge); dome.addColorStop(0, lighter(col, 0.35)); dome.addColorStop(1, darker(col, 0.12));
  c.fillStyle = dome; c.fillRect(px - R, cy - R - 2, R * 2, R + 6);
  // Every second gore is light.
  c.fillStyle = 'rgba(255,255,255,.55)';
  for (const i of [0, 2]) { const a = px - R + i * R / 2 + R / 2, b = a + R / 2; c.beginPath(); c.moveTo(a, edge); c.quadraticCurveTo(px + (a - px) * 0.55, cy - R * 0.9, px, cy - R); c.quadraticCurveTo(px + (b - px) * 0.55, cy - R * 0.9, b, edge); c.closePath(); c.fill(); }
  c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(px + R * 0.45, cy - R, R, R + 6);
  c.restore();
  c.strokeStyle = p.dark ? darker(col, 0.55) : INK(p); c.lineWidth = 0.8; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(px - R, edge);
  c.bezierCurveTo(px - R, cy - R * 1.15, px + R, cy - R * 1.15, px + R, edge);
  for (let i = 3; i >= 0; i--) c.quadraticCurveTo(px - R + (i + 0.5) * R / 2, edge - 3.2, px - R + i * R / 2, edge);
  c.closePath(); c.stroke();
}

interface Pose { arms: 'up' | 'walk' | 'flail'; legs: number; lean: number; kind: number; dir?: number; t: number }
/**
 * A little oddball out of a cartoon, about 21 units tall, with the middle of the body near (x, y): a big head with
 * round eyes, a small body in the colour of the parachute, short legs in red boots. Each of the six kinds wears
 * something of its own on the head.
 */
function person(c: CanvasRenderingContext2D, x: number, y: number, p: Pal, pose: Pose): void {
  const k = ((pose.kind % 6) + 6) % 6, ink = INK(p), suit = p.dark ? COLOURS[k] : darker(COLOURS[k], 0.32), skin = SKINS[k], limb = p.dark ? '#dfe6ee' : ink;
  const dir = pose.dir ?? 0, fall = pose.arms === 'flail';
  c.save(); c.translate(x, y + 2.5); c.rotate(pose.lean); c.scale(1.35, 1.35);
  c.lineCap = 'round'; c.lineJoin = 'round';
  // Short legs and red boots.
  const sw = pose.legs * 2.2;
  c.strokeStyle = limb; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-1.3, 3.6); c.lineTo(-1.3 + sw, 6.4); c.moveTo(1.3, 3.6); c.lineTo(1.3 - sw, 6.4); c.stroke();
  c.fillStyle = '#e2483d';
  for (const fx of [-1.3 + sw, 1.3 - sw]) { c.beginPath(); c.ellipse(fx + dir * 0.7, 6.9, 1.7, 1.1, 0, 0, Math.PI * 2); c.fill(); }
  // Arms with round hands.
  const hands: [number, number][] = pose.arms === 'up' ? [[-3.6, -3.2], [3.6, -3.2]] : fall ? [[-5.4, -1.5 + pose.legs * 3], [5.4, -1.5 - pose.legs * 3]] : [[-3.2 - pose.legs * 1.5, 3.4], [3.2 + pose.legs * 1.5, 3.4]];
  c.strokeStyle = limb; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-2.3, 0.6); c.lineTo(hands[0][0], hands[0][1]); c.moveTo(2.3, 0.6); c.lineTo(hands[1][0], hands[1][1]); c.stroke();
  c.fillStyle = skin; for (const [hx, hy] of hands) { c.beginPath(); c.arc(hx, hy, 1, 0, Math.PI * 2); c.fill(); }
  // The body.
  c.strokeStyle = ink; c.lineWidth = 0.6;
  c.fillStyle = suit; c.beginPath(); c.ellipse(0, 2, 2.9, 3.1, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(0, 2.4, 0.7, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(0, 0.6, 0.5, 0, Math.PI * 2); c.fill();
  // The head, far too big for the body.
  c.fillStyle = skin; c.beginPath(); c.arc(0, -3.9, 4, 0, Math.PI * 2); c.fill(); c.stroke();
  const er = fall ? 1.75 : 1.45, lx = dir * 0.5, ly = fall ? 0 : pose.arms === 'up' ? 0.45 : 0;
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(-1.6, -4.5, er, 0, Math.PI * 2); c.fill(); c.stroke();
  c.beginPath(); c.arc(1.6, -4.5, er * (k % 2 ? 1 : 0.8), 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = '#10151d'; const pr = fall ? 0.4 : 0.7;
  c.beginPath(); c.arc(-1.6 + lx, -4.5 + ly, pr, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(1.6 + lx, -4.5 + ly, pr, 0, Math.PI * 2); c.fill();
  if (fall) { c.fillStyle = '#10151d'; c.beginPath(); c.ellipse(0, -1.6, 1.3, 1.6, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e2483d'; c.beginPath(); c.ellipse(0, -0.9, 0.8, 0.7, 0, 0, Math.PI * 2); c.fill(); }
  else if (pose.arms === 'walk') { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-1.7 + lx, -2.5, 3.4, 1.4, 0.6); c.fill(); c.stroke(); c.beginPath(); c.moveTo(lx, -2.5); c.lineTo(lx, -1.1); c.stroke(); }
  else { c.lineWidth = 0.7; c.beginPath(); c.arc(0, -2.9, 1.7, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); c.lineWidth = 0.6; }
  // What it wears on its head.
  if (k === 0) {
    c.fillStyle = '#e2483d'; c.beginPath(); c.arc(0, -6.3, 3.3, Math.PI, Math.PI * 2); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, -9.6); c.lineTo(0, -10.8); c.stroke();
    const w = Math.cos(pose.t * 30) * 2.6; c.strokeStyle = '#ffd24a'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-w, -10.9); c.lineTo(w, -10.9); c.stroke();
  } else if (k === 1) {
    c.fillStyle = '#7a5433'; c.beginPath(); c.arc(0, -5.2, 4.2, Math.PI * 1.05, Math.PI * 1.95); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(-3.9, -3.2, 1, 1.9, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.ellipse(3.9, -3.2, 1, 1.9, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#9ad8ff'; c.beginPath(); c.roundRect(-2.6, -8.2, 5.2, 1.7, 0.8); c.fill(); c.stroke();
  } else if (k === 2) {
    c.fillStyle = '#ff5fa8'; c.beginPath(); c.moveTo(-2.6, -7); for (let i = 0; i < 4; i++) { c.lineTo(-1.9 + i * 1.5, -10.6 + (i % 2)); c.lineTo(-1.1 + i * 1.5, -7.4); } c.closePath(); c.fill(); c.stroke();
  } else if (k === 3) {
    c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(0, -7.9); c.lineTo(-3.4, -10); c.lineTo(-3.4, -6.4); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, -7.9); c.lineTo(3.4, -10); c.lineTo(3.4, -6.4); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, -7.9, 0.9, 0, Math.PI * 2); c.fill(); c.stroke();
  } else if (k === 4) {
    const wob = Math.sin(pose.t * 7 + x) * 0.6;
    c.beginPath(); c.moveTo(-1.6, -7.5); c.lineTo(-2.6 + wob, -10.4); c.moveTo(1.6, -7.5); c.lineTo(2.6 + wob, -10.4); c.stroke();
    c.fillStyle = '#7dffb0'; c.beginPath(); c.arc(-2.6 + wob, -10.6, 1, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.arc(2.6 + wob, -10.6, 1, 0, Math.PI * 2); c.fill(); c.stroke();
  } else {
    c.fillStyle = '#b4bdc9'; c.beginPath(); c.arc(0, -6.2, 3.6, Math.PI, Math.PI * 2); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.roundRect(-4.6, -6.6, 9.2, 1.1, 0.5); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, -10, 0.8, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#5a3a22'; c.beginPath(); c.ellipse(-1.3, -2.9, 1.5, 0.7, -0.3, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(1.3, -2.9, 1.5, 0.7, 0.3, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/** What a dart throws: a small bomb, nose first. */
function bomb(c: CanvasRenderingContext2D, k: Weight): void {
  const a = Math.atan2(k.vy, k.vx);
  c.save(); c.translate(k.x, k.y); c.rotate(a);
  c.fillStyle = '#8a97a8'; c.beginPath(); c.moveTo(-WEIGHT.r - 4, -4); c.lineTo(-WEIGHT.r + 1, 0); c.lineTo(-WEIGHT.r - 4, 4); c.closePath(); c.fill();
  c.restore();
  ball(c, k.x, k.y, WEIGHT.r, '#5b6a7c');
  c.beginPath(); c.arc(k.x, k.y, WEIGHT.r, 0, Math.PI * 2); c.strokeStyle = '#c3cedb'; c.lineWidth = 1.2; c.stroke();
  c.fillStyle = '#e2483d'; c.beginPath(); c.arc(k.x + Math.cos(a) * (WEIGHT.r - 1), k.y + Math.sin(a) * (WEIGHT.r - 1), 1.5, 0, Math.PI * 2); c.fill();
}

/** A canopy without its jumper: it tips over, drifts off and fades. */
function looseCanopy(c: CanvasRenderingContext2D, f: Fx, p: Pal): void {
  const k = f.t / f.life, side = f.seed % 2 ? 1 : -1;
  c.save(); c.globalAlpha = 1 - k * k;
  c.translate(f.x + side * k * 26, f.y + k * 20 - Math.sin(k * Math.PI) * 6); c.rotate(side * k * 1.3); c.scale(1 - k * 0.25, 1 - k * 0.45);
  canopy(c, 0, 0, f.colour, p, 0);
  c.restore();
}

/** Bursts, smoke, sparks and dust. */
function effect(c: CanvasRenderingContext2D, f: Fx, p: Pal): void {
  const k = f.t / f.life, s = f.size;
  if (f.kind === 'boom') {
    halo(c, f.x, f.y, (16 + k * 26) * s, '#ffb040', 0.75 * (1 - k));
    if (k < 0.5) { c.globalAlpha = 1 - k * 2; c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(f.x, f.y, (4 + k * 18) * s, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = (1 - k) * 0.9; c.strokeStyle = '#ff8a3c'; c.lineWidth = 2.2 * (1 - k) + 0.4;
    c.beginPath(); c.arc(f.x, f.y, (6 + k * 24) * s, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 9; i++) {
      const a = chance(f.seed + i) * Math.PI * 2, v = (26 + chance(f.seed + i + 50) * 44) * s, dx = Math.cos(a) * v * f.t, dy = Math.sin(a) * v * f.t + 70 * f.t * f.t;
      c.globalAlpha = 1 - k; c.fillStyle = i % 3 ? f.colour : (p.dark ? '#e6ecf3' : '#3a4658');
      c.save(); c.translate(f.x + dx, f.y + dy); c.rotate(a + f.t * 9); c.fillRect(-1.6 * s, -1 * s, 3.2 * s, 2 * s); c.restore();
    }
    for (let i = 0; i < 4; i++) {
      const a = chance(f.seed + i + 90) * Math.PI * 2;
      c.globalAlpha = 0.35 * (1 - k); c.fillStyle = p.dark ? '#9aa3b0' : '#6c7482';
      c.beginPath(); c.arc(f.x + Math.cos(a) * 8 * k * s, f.y + Math.sin(a) * 6 * k * s - k * 12, (3 + k * 6) * s, 0, Math.PI * 2); c.fill();
    }
  } else if (f.kind === 'puff' || f.kind === 'sparks' || f.kind === 'zap') {
    const n = f.kind === 'puff' ? 7 : 6, col = f.kind === 'zap' ? '#8fd3ff' : f.colour;
    if (f.kind !== 'sparks') { c.globalAlpha = 0.6 * (1 - k); c.strokeStyle = f.kind === 'zap' ? '#8fd3ff' : alpha(p.text, 0.9); c.lineWidth = 1.4; c.beginPath(); c.arc(f.x, f.y, 3 + k * 11, 0, Math.PI * 2); c.stroke(); }
    for (let i = 0; i < n; i++) {
      const a = chance(f.seed + i) * Math.PI * 2, v = 22 + chance(f.seed + i + 9) * 30;
      c.globalAlpha = 1 - k; c.fillStyle = i % 2 ? col : '#fff3c4';
      c.beginPath(); c.arc(f.x + Math.cos(a) * v * f.t, f.y + Math.sin(a) * v * f.t + 50 * f.t * f.t, 1.3 * s * (1 - k * 0.5), 0, Math.PI * 2); c.fill();
    }
  } else if (f.kind === 'dust') {
    c.fillStyle = f.colour;
    for (let i = 0; i < 6; i++) {
      const dx = (chance(f.seed + i) - 0.5) * 26 * k;
      c.globalAlpha = 0.55 * (1 - k); c.beginPath(); c.arc(f.x + dx, GROUND - 1 - Math.sin(k * Math.PI) * (3 + chance(f.seed + i + 5) * 7), 2 + k * 3, 0, Math.PI * 2); c.fill();
    }
  }
  c.globalAlpha = 1;
}
