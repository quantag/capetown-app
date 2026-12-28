// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { nameOf, STATIONS, type Sat } from '../lib/astro/orbits';
import type { Look } from '../lib/astro/sats';
import { altAz, lift, type Seen, type Stars } from '../lib/astro/sky';

/**
 * The map of the sky in Astro: the whole dome over a place as one sees it lying on one's back, the zenith in the middle
 * and the horizon as the rim. North is up, and east is to the LEFT, as on every star chart held over the head.
 *
 * Its colours are the sky's own and the same for every skin.
 */
export interface Scene {
  /** Turns star directions into directions over the place (lib/astro/sky.ts turn). */
  m: Float64Array;
  stars: Stars | null;
  bodies: Seen[];
  sats: { sat: Sat; l: Look; /** Where it goes in the next minutes: altitude and azimuth, pair by pair. */ trail?: number[] }[];
  lines: boolean; names: boolean;
  /** The Moon's phase angle and how its lit side is turned (lib/astro/sky.ts moonTilt). */
  moonAngle: number; moonTilt: number;
  /** What is marked: the id of a body, "sat:<number>" or "star:<index>". */
  picked: string | null;
}
export interface View { zoom: number; /** The middle of the picture, in the map's own measure: the horizon is 1 from the zenith. */ x: number; y: number }
export interface Hit { key: string; name: string; x: number; y: number; r: number }

const R = Math.PI / 180;
/** From altitude and azimuth to the flat map: 0,0 is the zenith, the horizon lies at distance 1. */
export const flat = (alt: number, az: number): [number, number] => { const r = Math.tan(((90 - alt) * R) / 2); return [-r * Math.sin(az * R), -r * Math.cos(az * R)]; };
export const ZOOM_MAX = 6;
/** Keeps the picture inside the dome. */
export function clampView(v: View): View {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, v.zoom)), reach = 1 - 1 / zoom, d = Math.hypot(v.x, v.y);
  return d > reach ? { zoom, x: reach ? (v.x / d) * reach : 0, y: reach ? (v.y / d) * reach : 0 } : { zoom, x: v.x, y: v.y };
}

/** The lit part of the Moon, on a circle of radius 1 around 0,0 with the Sun to the right: `lit` is the part of the disc that shines. */
export function moonShape(lit: number): string {
  const k = Math.min(1, Math.max(0, lit)), rx = Math.abs(1 - 2 * k).toFixed(3);
  return `M0 -1A1 1 0 0 1 0 1A${rx} 1 0 0 ${k > 0.5 ? 1 : 0} 0 -1Z`;
}

/** The colour of a star from its colour index: blue ones hot, orange ones cool. */
function starColour(bv: number): string {
  if (bv < -0.1) return '#b9ccff';
  if (bv < 0.2) return '#dbe4ff';
  if (bv < 0.6) return '#fff9ef';
  if (bv < 1.0) return '#ffeccb';
  if (bv < 1.4) return '#ffd7a1';
  return '#ffc08a';
}

const SKY: [number, string, string][] = [
  // The Sun's altitude from where on, the colour at the zenith, the colour at the horizon.
  [6, '#2f74c0', '#8cc0ee'],
  [0, '#28588f', '#d9a36b'],
  [-6, '#14274f', '#7a5c6e'],
  [-12, '#0a1634', '#24345c'],
  [-90, '#050b1c', '#0e1a36'],
];
const mix = (a: string, b: string, k: number): string => {
  const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k)).join(',')})`;
};
function skyColours(sunAlt: number): [string, string] {
  if (sunAlt >= SKY[0][0]) return [SKY[0][1], SKY[0][2]];
  for (let i = 1; i < SKY.length; i++) if (sunAlt >= SKY[i][0]) { const k = (sunAlt - SKY[i][0]) / (SKY[i - 1][0] - SKY[i][0]); return [mix(SKY[i][1], SKY[i - 1][1], k), mix(SKY[i][2], SKY[i - 1][2], k)]; }
  return [SKY[4][1], SKY[4][2]];
}
/** The faintest star the eye finds, by how far the Sun is down. */
export const faintest = (sunAlt: number): number => (sunAlt > -0.8 ? -9 : sunAlt > -6 ? -1.5 + ((-0.8 - sunAlt) / 5.2) * 3 : sunAlt > -12 ? 1.5 + ((-6 - sunAlt) / 6) * 2.5 : sunAlt > -18 ? 4 + ((-12 - sunAlt) / 6) * 1.5 : 5.5);

/**
 * Draws the sky. `size` is the canvas's side in CSS pixels. Gives back what can be pressed, the nearest first to be
 * found by the caller: bodies, satellites and the stars that have a name.
 */
export function draw(c: HTMLCanvasElement, size: number, s: Scene, view: View): Hit[] {
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(size * ratio);
  if (c.width !== px || c.height !== px) { c.width = px; c.height = px; }
  const g = c.getContext('2d')!, hits: Hit[] = [];
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, size, size);
  const mid = size / 2, rim = mid - 16, scale = rim * view.zoom;
  const X = (x: number) => mid + (x - view.x) * scale, Y = (y: number) => mid + (y - view.y) * scale;
  const sun = s.bodies.find((b) => b.id === 'sun'), sunAlt = sun?.alt ?? -30, day = sunAlt > -3;
  const ink = day ? 'rgba(10,25,50,.85)' : 'rgba(226,234,255,.92)', soft = day ? 'rgba(10,25,50,.5)' : 'rgba(170,190,235,.62)', faint = day ? 'rgba(10,25,50,.16)' : 'rgba(150,175,230,.2)';
  const font = (n: number, w = 500) => `${w} ${n}px system-ui, -apple-system, "Segoe UI", sans-serif`;

  // The dome.
  g.save();
  g.beginPath(); g.arc(mid, mid, rim, 0, 7); g.clip();
  const [top, low] = skyColours(sunAlt), grad = g.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), scale);
  grad.addColorStop(0, top); grad.addColorStop(0.55, top); grad.addColorStop(1, low);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);

  // Circles of altitude 30 and 60 degrees and the four directions, faint.
  g.strokeStyle = faint; g.lineWidth = 1;
  for (const alt of [30, 60]) { g.beginPath(); g.arc(X(0), Y(0), Math.tan(((90 - alt) * R) / 2) * scale, 0, 7); g.stroke(); }
  g.beginPath(); g.moveTo(X(-1), Y(0)); g.lineTo(X(1), Y(0)); g.moveTo(X(0), Y(-1)); g.lineTo(X(0), Y(1)); g.stroke();
  if (view.zoom > 1.3) { g.fillStyle = soft; g.font = font(10.5); g.textAlign = 'left'; g.textBaseline = 'bottom'; for (const alt of [30, 60]) g.fillText(`${alt}°`, X(0) + 4, Y(-Math.tan(((90 - alt) * R) / 2)) - 2); }

  const inside = (x: number, y: number, pad = 0) => x > -pad && y > -pad && x < size + pad && y < size + pad;
  const limit = faintest(sunAlt), st = s.stars;
  if (st) {
    // The figures of the constellations.
    if (s.lines) {
      g.strokeStyle = day ? 'rgba(20,40,80,.22)' : 'rgba(120,160,235,.38)'; g.lineWidth = 1; g.lineJoin = 'round';
      g.beginPath();
      for (const con of st.cons) for (const l of con.lines) {
        let pen = false;
        for (let i = 0; i < l.length; i += 3) {
          const p = altAz(s.m, l[i], l[i + 1], l[i + 2]);
          // Far under the horizon the map runs away to infinity: the line stops there.
          if (p.alt < -25) { pen = false; continue; }
          const [x, y] = flat(p.alt, p.az);
          if (pen) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y));
          pen = true;
        }
      }
      g.stroke();
    }
    // The stars, the brightest last so that they lie on top.
    const grow = 0.75 + view.zoom * 0.25;
    for (let i = st.n - 1; i >= 0; i--) {
      const mag = st.mag[i];
      if (mag > limit) continue;
      const p = altAz(s.m, st.vec[i * 3], st.vec[i * 3 + 1], st.vec[i * 3 + 2]), alt = p.alt + lift(p.alt);
      if (alt < 0) continue;
      const [fx, fy] = flat(alt, p.az), x = X(fx), y = Y(fy);
      if (!inside(x, y, 4)) continue;
      const r = Math.max(0.55, (5.9 - mag) * 0.5) * grow, dim = Math.min(1, 0.35 + (limit - mag) * 0.3);
      g.globalAlpha = Math.max(0.25, dim); g.fillStyle = starColour(st.bv[i]);
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      const name = st.names.get(i);
      if (name) {
        hits.push({ key: `star:${i}`, name, x, y, r: r + 6 });
        if (s.picked === `star:${i}`) { g.globalAlpha = 1; g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.stroke(); }
        const shown = s.picked === `star:${i}` || (s.names && mag < (view.zoom >= 3.5 ? 3.6 : view.zoom >= 2 ? 2.7 : size < 440 ? 0.7 : 1.3) && !/^.\s/.test(name) && !/^\S+ [A-Z][a-z]{2}$/.test(name));
        if (shown) { g.globalAlpha = 1; g.fillStyle = soft; g.font = font(11); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, x + r + 4, y); }
      }
    }
    g.globalAlpha = 1;
    // The names of the constellations: the well-known ones always, the rest when one looks closer.
    if (s.names && s.lines) {
      g.font = font(view.zoom >= 2 ? 12 : 10.5, 600); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = day ? 'rgba(20,40,80,.5)' : 'rgba(140,175,245,.7)';
      for (const con of st.cons) {
        if (con.rank > (view.zoom >= 2.2 ? 3 : view.zoom >= 1.4 ? 2 : 1)) continue;
        const p = altAz(s.m, con.at[0], con.at[1], con.at[2]);
        if (p.alt < 8) continue;
        const [fx, fy] = flat(p.alt, p.az), x = X(fx), y = Y(fy);
        if (inside(x, y, 30)) g.fillText(con.name.toUpperCase(), x, y);
      }
    }
  }

  // Satellites: a small square, bright when the Sun shines on it.
  for (const { sat, l, trail } of s.sats) {
    if (l.alt < 0) continue;
    const key = `sat:${sat.id}`, station = !!STATIONS[sat.id], on = s.picked === key;
    if (trail && (station || on)) {
      g.strokeStyle = day ? 'rgba(10,25,50,.45)' : 'rgba(255,255,255,.5)'; g.lineWidth = 1.2; g.setLineDash([3, 4]); g.beginPath();
      let pen = false;
      for (let i = 0; i < trail.length; i += 2) { if (trail[i] < 0) { pen = false; continue; } const [x, y] = flat(trail[i], trail[i + 1]); if (pen) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); pen = true; }
      g.stroke(); g.setLineDash([]);
    }
    const [fx, fy] = flat(l.alt, l.az), x = X(fx), y = Y(fy), r = station ? 3.4 : 2.2;
    if (!inside(x, y, 6)) continue;
    g.fillStyle = l.lit ? (day ? '#0d2a55' : '#ffffff') : (day ? 'rgba(10,25,50,.4)' : 'rgba(200,210,235,.4)');
    g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-r, -r, r * 2, r * 2); g.restore();
    hits.push({ key, name: nameOf(sat), x, y, r: 10 });
    if (on) { g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke(); }
    if (station || on || view.zoom >= 3) { g.fillStyle = ink; g.font = font(11, 600); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(nameOf(sat), x + 8, y); }
  }

  // The Sun, the Moon and the planets.
  for (const b of [...s.bodies].sort((a, z) => (a.id === 'sun' ? -1 : z.id === 'sun' ? 1 : z.mag - a.mag))) {
    if (b.alt < -0.9) continue;
    const [fx, fy] = flat(Math.max(0, b.alt), b.az), x = X(fx), y = Y(fy);
    if (!inside(x, y, 30)) continue;
    let r = 4.5;
    if (b.id === 'sun') {
      r = 11;
      const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * 4.5);
      glow.addColorStop(0, 'rgba(255,236,160,.75)'); glow.addColorStop(1, 'rgba(255,236,160,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, r * 4.5, 0, 7); g.fill();
      g.fillStyle = '#fff3b8'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    } else if (b.id === 'moon') {
      r = 10;
      // "Up" at the Moon points to the zenith, which is the middle of the map; growing azimuth runs across it.
      const d = Math.hypot(fx, fy) || 1, ux = -fx / d, uy = -fy / d, ax = -Math.cos(b.az * R), ay = Math.sin(b.az * R), tl = s.moonTilt * R;
      const sx = Math.cos(tl) * ux + Math.sin(tl) * ax, sy = Math.cos(tl) * uy + Math.sin(tl) * ay;
      g.save(); g.translate(x, y);
      g.fillStyle = day ? 'rgba(255,255,255,.28)' : '#2b3350'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      g.rotate(Math.atan2(sy, sx)); g.scale(r, r);
      g.fillStyle = '#f4f1e4'; g.fill(new Path2D(moonShape(b.lit)));
      g.restore();
    } else {
      r = b.mag < -3 ? 5.5 : b.mag < 0 ? 4.6 : b.mag < 2 ? 3.8 : 3;
      if (!day && b.mag < 1) { const glow = g.createRadialGradient(x, y, r * 0.5, x, y, r * 3); glow.addColorStop(0, 'rgba(255,255,255,.35)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill(); }
      g.fillStyle = b.colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      if (day) { g.strokeStyle = 'rgba(10,25,50,.55)'; g.lineWidth = 1; g.stroke(); }
      if (b.id === 'saturn') { g.strokeStyle = b.colour; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, y, r * 2, r * 0.7, -0.4, 0, 7); g.stroke(); }
    }
    hits.push({ key: b.id, name: b.name, x, y, r: Math.max(12, r + 6) });
    if (s.picked === b.id) { g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.stroke(); }
    if (s.names || s.picked === b.id) {
      // When another one stands close by on the right, the name goes to the left, so that neither covers the other.
      const crowded = s.bodies.some((o) => { if (o === b || o.alt < 0) return false; const [ox, oy] = flat(o.alt, o.az), dx = X(ox) - x; return dx > 0 && dx < 64 && Math.abs(Y(oy) - y) < 13; });
      g.fillStyle = ink; g.font = font(12, 600); g.textAlign = crowded ? 'right' : 'left'; g.textBaseline = 'middle'; g.fillText(b.name, crowded ? x - r - 5 : x + r + 5, y);
    }
  }
  g.restore();

  // The rim: the horizon, with the four directions.
  g.strokeStyle = day ? 'rgba(20,40,80,.5)' : 'rgba(150,175,230,.55)'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(mid, mid, rim, 0, 7); g.stroke();
  if (view.zoom === 1) {
    g.font = font(12.5, 700); g.textAlign = 'center'; g.textBaseline = 'middle';
    const css = getComputedStyle(c);
    for (const [word, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const) {
      const [x, y] = flat(0, az);
      g.fillStyle = word === 'N' ? '#e5484d' : css.getPropertyValue('--muted') || '#888';
      g.fillText(word, mid + x * (rim + 9), mid + y * (rim + 9));
    }
  }
  return hits;
}
