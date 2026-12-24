// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HS, KINDS, LEVELS, N, clear, ground, standing, type Foe, type Game, type Land } from '../lib/games/rotors';

/**
 * The picture of Rotors. The island is a map of heights and a map of colours; every frame each column of a small
 * picture looks out from the camera over that map, from near to far, and paints what rises above what it has
 * painted so far. All of it is counted here point by point and stretched onto the canvas in one go (the lesson of
 * Cellars: counting in the program is far cheaper than many small drawing calls). The helicopter, the tin army,
 * the shots and the little map are then drawn over it as flat figures, hidden when a hill stands in front.
 */
export interface View { draw(g: Game, dt: number, now: number): void; fit(): void }

const M = N - 1, FAR = 640, NEAR = 90, FOG = 280;
const rgb = (r: number, g: number, b: number) => (0xff000000 | (Math.min(255, Math.max(0, b)) << 16) | (Math.min(255, Math.max(0, g)) << 8) | Math.min(255, Math.max(0, r))) >>> 0;
const noise = (x: number, y: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const SKY_TOP = [58, 132, 214], SKY_LOW = [186, 224, 246];
const HELI = '#f6bd2e', HELI_DARK = '#c98a12', INK = '#22262e', TIN = '#c8473f', TIN_DARK = '#8f2d2a', STEEL = '#6a7080', STEEL_LIGHT = '#9aa1b0';

interface Maps { land: Land; hv: Uint8Array; col: Uint32Array; base: Uint32Array; scorched: Set<number>; t: number }

function paint(l: Land, lv: number): Maps {
  const h = l.h, hv = new Uint8Array(h), col = new Uint32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, b = h[i], n = noise(x, y), big = noise(x >> 3, y >> 3);
    let r: number, g: number, bl: number;
    if (b === 0) {
      const shore = h[y * N + ((x + 5) & M)] | h[y * N + ((x - 5) & M)] | h[((y + 5) & M) * N + x] | h[((y - 5) & M) * N + x];
      const far = shore ? 0 : (h[y * N + ((x + 14) & M)] | h[y * N + ((x - 14) & M)] | h[((y + 14) & M) * N + x] | h[((y - 14) & M) * N + x]) ? 0.5 : 1;
      r = 70 - 40 * far; g = 178 - 62 * far; bl = 196 - 14 * far;
      const k = 0.95 + 0.07 * big + 0.04 * n; r *= k; g *= k; bl *= k;
    } else {
      const u = b * HS + (n - 0.5) * 2.4 + (big - 0.5) * 3;
      if (u < 1.5) { r = 228; g = 208; bl = 152; } else if (u < 13) { r = 124; g = 184; bl = 84; } else if (u < 26) { r = 92; g = 156; bl = 74; } else if (u < 40) { r = 134; g = 128; bl = 100; } else if (u < 54) { r = 150; g = 148; bl = 144; } else { r = 240; g = 244; bl = 248; }
      const sx = h[y * N + ((x + 1) & M)] - h[y * N + ((x - 1) & M)], sy = h[((y + 1) & M) * N + x] - h[((y - 1) & M) * N + x];
      const k = Math.max(0.55, Math.min(1.35, 1 - (sx * 0.9 + sy * 0.5) * 0.085)) * (0.93 + 0.14 * n);
      r *= k; g *= k; bl *= k;
    }
    col[i] = rgb(r | 0, g | 0, bl | 0);
  }
  const put = (x: number, y: number, r: number, g: number, b: number, a = 1) => {
    const i = (y & M) * N + (x & M), c = col[i];
    col[i] = rgb((c & 255) * (1 - a) + r * a, ((c >> 8) & 255) * (1 - a) + g * a, ((c >> 16) & 255) * (1 - a) + b * a);
  };
  // Bare ground where the tin army stands, and the pad with its ring and its H.
  for (const s of l.spots) { if (s.kind === 'drone') continue; const R = s.goal ? 11 : 6; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x, y); if (d <= R) put(s.x + x, s.y + y, 168, 144, 108, Math.min(0.85, (R - d) / 3) * (0.8 + 0.2 * noise(s.x + x, s.y + y))); } }
  for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) {
    const d = Math.hypot(x, y); if (d > 13.5) continue;
    const white = (d > 9.4 && d < 11) || (Math.abs(Math.abs(x) - 4) < 1.2 && Math.abs(y) < 6.2) || (Math.abs(y) < 1.2 && Math.abs(x) < 4);
    const k = 0.94 + 0.08 * noise(l.pad.x + x, l.pad.y + y);
    if (white) put(l.pad.x + x, l.pad.y + y, 246, 246, 240); else put(l.pad.x + x, l.pad.y + y, 120 * k, 126 * k, 136 * k);
  }
  // Trees: small dark green bumps, only in the picture (shots and sight lines do not know them).
  let s = (LEVELS[lv - 1].seed * 2654435761) >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let t = 0; t < 7000; t++) {
    const x = 20 + ((rnd() * (N - 40)) | 0), y = 20 + ((rnd() * (N - 40)) | 0), b = h[y * N + x] * HS, tall = 7 + ((rnd() * 5) | 0);
    if (b < 2.5 || b > 34 || noise(x >> 5, y >> 5) < 0.35) continue;
    if (Math.hypot(x - l.pad.x, y - l.pad.y) < 24 || l.spots.some((p) => Math.hypot(x - p.x, y - p.y) < 13)) continue;
    const k = 0.75 + 0.4 * rnd();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const i = (y + dy) * N + x + dx, mid = dx === 0 && dy === 0, edge = dx !== 0 && dy !== 0;
      hv[i] = Math.min(255, Math.max(hv[i], h[i] + (mid ? tall + 3 : edge ? tall - 3 : tall)));
      col[i] = rgb(40 * k + (mid ? 16 : 0), 108 * k + (mid ? 22 : 0), 54 * k);
    }
    put(x + 2, y + 1, 20, 40, 30, 0.35); put(x + 2, y, 20, 40, 30, 0.3); put(x + 3, y + 1, 20, 40, 30, 0.2);
  }
  return { land: l, hv, col, base: col.slice(), scorched: new Set(), t: 0 };
}

export function rotorsView(cv: HTMLCanvasElement): View {
  const ctx = cv.getContext('2d')!;
  const off = document.createElement('canvas'), octx = off.getContext('2d')!;
  let RW = 0, RH = 0, img: ImageData | null = null, buf = new Uint32Array(0);
  let maps: Maps | null = null, mapsLevel = 0;
  // The camera trails the helicopter and turns a little later than it does.
  let camH = 0, camSet = false, spin = 0, flash = 0, lastArmour = 100, shake = 0;
  const puffs: { x: number; y: number; z: number; t: number }[] = [];

  const fit = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const rw = Math.max(220, Math.min(440, Math.round(cv.clientWidth * 0.8))), rh = Math.max(120, Math.round(rw * h / w));
    if (rw !== RW || rh !== RH) {
      RW = rw; RH = rh; off.width = RW; off.height = RH; img = octx.createImageData(RW, RH); buf = new Uint32Array(img.data.buffer);
    }
  };
  fit();

  const draw = (g: Game, dt: number, now: number) => {
    if (!img || !RW) return;
    if (!maps || maps.land !== g.land) { maps = paint(g.land, g.level); mapsLevel = g.level; camSet = false; puffs.length = 0; }
    // A level that starts again gets its clean ground back.
    if (g.t < maps.t && maps.scorched.size) { maps.col.set(maps.base); maps.scorched.clear(); }
    maps.t = g.t;
    const { hv, col } = maps, l = g.land, h = g.heli;
    g.foes.forEach((f, i) => {
      if (standing(f) || maps!.scorched.has(i)) return;
      maps!.scorched.add(i);
      for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const d = Math.hypot(x, y); if (d > 7) continue; const j = ((Math.round(f.y) + y) & M) * N + ((Math.round(f.x) + x) & M), c = col[j], k = 0.35 + 0.65 * Math.min(1, d / 7 + 0.25 * noise(x + i, y)); col[j] = rgb((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k); }
    });
    void mapsLevel;

    if (!camSet) { camH = h.h; camSet = true; lastArmour = g.armour; }
    camH += Math.atan2(Math.sin(h.h - camH), Math.cos(h.h - camH)) * Math.min(1, dt * 5);
    spin += dt * 28;
    if (g.armour < lastArmour - 0.5) { flash = 1; shake = 1; }
    lastArmour = g.armour; flash = Math.max(0, flash - dt * 2.5); shake = Math.max(0, shake - dt * 4);
    const fx = Math.cos(camH), fy = Math.sin(camH), rx = -fy, ry = fx;
    const cx = h.x - fx * 27, cy = h.y - fy * 27;
    const cz = Math.max(h.z + 8, ground(l, cx, cy) + 4.5, ground(l, cx + fx * 6, cy + fy * 6) + 4, ground(l, cx + fx * 13, cy + fy * 13) + 3);
    const focal = RW * 0.82, horizon = Math.round(RH * 0.42 + (shake ? Math.sin(now / 18) * shake * 2 : 0));
    const fogR = SKY_LOW[0], fogG = SKY_LOW[1], fogB = SKY_LOW[2];

    for (let i = 0; i < RW; i++) {
      const kx = (i + 0.5 - RW / 2) / focal, dx = fx + rx * kx, dy = fy + ry * kx;
      let ymin = RH, z = 1.6, dz = 0.45;
      while (z < FAR && ymin > 0) {
        const px = cx + dx * z, py = cy + dy * z;
        const xi = Math.floor(px), yi = Math.floor(py), r0 = (yi & M) * N, x0 = xi & M;
        let hgt: number, c: number;
        if (z < NEAR) {
          const tx = px - xi, ty = py - yi, r1 = ((yi + 1) & M) * N, x1 = (xi + 1) & M;
          const a = hv[r0 + x0], b = hv[r0 + x1], cc = hv[r1 + x0], d = hv[r1 + x1], top = a + (b - a) * tx;
          hgt = (top + (cc + (d - cc) * tx - top) * ty) * HS;
          const ys = horizon + (cz - hgt) / z * focal;
          if (ys >= ymin) { z += dz; dz *= 1.0135; continue; }
          const ca = col[r0 + x0], cb = col[r0 + x1], c2 = col[r1 + x0], cd = col[r1 + x1];
          const w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
          c = (0xff000000 | (((ca >> 16 & 255) * w0 + (cb >> 16 & 255) * w1 + (c2 >> 16 & 255) * w2 + (cd >> 16 & 255) * w3) << 16) | (((ca >> 8 & 255) * w0 + (cb >> 8 & 255) * w1 + (c2 >> 8 & 255) * w2 + (cd >> 8 & 255) * w3) << 8) | ((ca & 255) * w0 + (cb & 255) * w1 + (c2 & 255) * w2 + (cd & 255) * w3)) >>> 0;
        } else { hgt = hv[r0 + x0] * HS; c = col[r0 + x0]; }
        let ys = Math.floor(horizon + (cz - hgt) / z * focal);
        if (ys < ymin) {
          if (ys < 0) ys = 0;
          if (z > FOG) { const f = Math.min(1, (z - FOG) / (FAR - FOG)), e = f * f; c = (0xff000000 | (((c >> 16 & 255) + (fogB - (c >> 16 & 255)) * e) << 16) | (((c >> 8 & 255) + (fogG - (c >> 8 & 255)) * e) << 8) | ((c & 255) + (fogR - (c & 255)) * e)) >>> 0; }
          for (let y = ys, o = ys * RW + i; y < ymin; y++, o += RW) buf[o] = c;
          ymin = ys;
        }
        z += dz; dz *= 1.0135;
      }
      for (let y = 0, o = i; y < ymin; y++, o += RW) buf[o] = 0;
    }
    octx.putImageData(img, 0, 0);
    const W = cv.width, H = cv.height, S = W / RW;
    // The sky is painted first, with a sun and clouds that stay where they are when you turn; the island goes over it.
    const hz = horizon * S, grad = ctx.createLinearGradient(0, 0, 0, hz);
    grad.addColorStop(0, `rgb(${SKY_TOP})`); grad.addColorStop(1, `rgb(${SKY_LOW})`);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, hz); ctx.fillStyle = `rgb(${SKY_LOW})`; ctx.fillRect(0, hz - 1, W, H - hz + 1);
    const round = (a: number) => Math.atan2(Math.sin(a - camH), Math.cos(a - camH)), fc = focal * S;
    for (let n = 0; n < 9; n++) {
      const a = round(n * 0.7 + (n % 3) * 0.13 + now / 90000); if (Math.abs(a) > 1.2) continue;
      const x = W / 2 + Math.tan(a) * fc, y = hz * (0.22 + 0.5 * noise(n, 7)), r = hz * (0.1 + 0.07 * noise(n, 3));
      if (n === 4) { ctx.beginPath(); ctx.arc(x, hz * 0.3, r * 2.2, 0, 7); ctx.fillStyle = 'rgba(255,250,220,.25)'; ctx.fill(); ctx.beginPath(); ctx.arc(x, hz * 0.3, r * 0.8, 0, 7); ctx.fillStyle = '#fffbe0'; ctx.fill(); continue; }
      ctx.fillStyle = 'rgba(255,255,255,.82)';
      for (const [dx, dy, k] of [[0, 0, 1], [-1.1, 0.25, 0.7], [1.15, 0.2, 0.75], [0.45, -0.45, 0.7], [-0.4, -0.3, 0.6]]) { ctx.beginPath(); ctx.ellipse(x + dx * r, y + dy * r, r * k * 1.25, r * k * 0.62, 0, 0, 7); ctx.fill(); }
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(off, 0, 0, W, H);

    // From the island onto the screen: where, and how many pixels a unit is there.
    const proj = (x: number, y: number, z: number) => {
      const ax = x - cx, ay = y - cy, depth = ax * fx + ay * fy;
      if (depth < 1.2) return null;
      return { x: (RW / 2 + (ax * rx + ay * ry) / depth * focal) * S, y: (horizon + (cz - z) / depth * focal) * S, s: focal / depth * S, depth };
    };
    const seen = (x: number, y: number, z: number) => clear(l, cx, cy, cz, x, y, z);
    const px = Math.max(1, W / 420);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    type Item = { depth: number; go: () => void };
    const items: Item[] = [];
    const line = (w: number) => { ctx.lineWidth = Math.max(px, w); ctx.strokeStyle = INK; ctx.stroke(); };
    const barrel = (x: number, y: number, s: number, a: number, len: number) => {
      const da = a - camH, sx = Math.sin(da), toUs = -Math.cos(da);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sx * len * s, y + Math.max(0, toUs) * len * s * 0.28);
      ctx.lineWidth = Math.max(px * 1.5, s * 0.75); ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = Math.max(px, s * 0.4); ctx.strokeStyle = STEEL_LIGHT; ctx.stroke();
      if (toUs > 0.8) { ctx.beginPath(); ctx.arc(x + sx * len * s, y + toUs * len * s * 0.28, Math.max(px, s * 0.42), 0, 7); ctx.fillStyle = INK; ctx.fill(); }
    };
    const foe = (f: Foe, i: number) => {
      const k = KINDS[f.kind], p = proj(f.x, f.y, f.z); if (!p || p.depth > FAR) return;
      const alive = standing(f);
      if (!seen(f.x, f.y, f.z + (alive ? k.tall : 2))) return;
      items.push({ depth: p.depth, go: () => {
        const s = p.s, x = p.x, y = p.y;
        if (!alive) {
          // A wreck: dark rubble, and smoke for a while.
          ctx.fillStyle = '#2b2a2c'; ctx.beginPath(); ctx.ellipse(x, y - s * 0.7, s * 3.2, s * 1.3, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#4a4442'; ctx.beginPath(); ctx.ellipse(x - s, y - s * 1.3, s * 1.3, s * 0.9, 0, 0, 7); ctx.fill();
          if (f.dead! < 40) for (let n = 0; n < 3; n++) { const t = (now / 2600 + n / 3 + i * 0.37) % 1; ctx.fillStyle = `rgba(60,58,62,${0.5 * (1 - t) * Math.min(1, (40 - f.dead!) / 6)})`; ctx.beginPath(); ctx.arc(x + Math.sin(t * 5 + n) * s * 1.2, y - s * (1.5 + t * 11), s * (1.2 + t * 2.6), 0, 7); ctx.fill(); }
          return;
        }
        if (f.kind === 'tower') {
          ctx.beginPath(); ctx.moveTo(x - s * 3, y); ctx.lineTo(x - s * 2.1, y - s * 5.2); ctx.lineTo(x + s * 2.1, y - s * 5.2); ctx.lineTo(x + s * 3, y); ctx.closePath(); ctx.fillStyle = STEEL; ctx.fill(); line(s * 0.3);
          ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(x - s * 1.8, y - s * 5, s * 1.1, s * 4.8);
          ctx.beginPath(); ctx.rect(x - s * 2.7, y - s * 6.1, s * 5.4, s * 1.1); ctx.fillStyle = STEEL_LIGHT; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.arc(x, y - s * 6.1, s * 1.9, Math.PI, 0); ctx.closePath(); ctx.fillStyle = TIN; ctx.fill(); line(s * 0.3);
          barrel(x, y - s * 6.9, s, f.a, 3.6);
        } else if (f.kind === 'tank') {
          ctx.beginPath(); ctx.roundRect(x - s * 3.4, y - s * 1.5, s * 6.8, s * 1.6, s * 0.7); ctx.fillStyle = '#34363d'; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.roundRect(x - s * 2.9, y - s * 2.9, s * 5.8, s * 1.8, s * 0.5); ctx.fillStyle = TIN; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.arc(x, y - s * 2.9, s * 1.6, Math.PI, 0); ctx.closePath(); ctx.fillStyle = TIN_DARK; ctx.fill(); line(s * 0.3);
          barrel(x, y - s * 3.6, s, f.a, 3.8);
        } else if (f.kind === 'radar') {
          ctx.beginPath(); ctx.rect(x - s * 2.2, y - s * 1.8, s * 4.4, s * 1.8); ctx.fillStyle = TIN; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.moveTo(x - s * 1.5, y - s * 1.8); ctx.lineTo(x, y - s * 6); ctx.lineTo(x + s * 1.5, y - s * 1.8); ctx.moveTo(x - s * 0.8, y - s * 3.6); ctx.lineTo(x + s * 0.8, y - s * 3.6); line(s * 0.45);
          const wide = Math.cos(f.a - camH), w = s * (0.5 + 3.3 * Math.abs(wide));
          ctx.beginPath(); ctx.ellipse(x, y - s * 7, w, s * 3.3, 0, 0, 7); ctx.fillStyle = wide > 0 ? '#eef1f5' : '#aab1bd'; ctx.fill(); line(s * 0.3);
          if (wide > 0) { ctx.beginPath(); ctx.ellipse(x, y - s * 7, w * 0.55, s * 1.8, 0, 0, 7); ctx.strokeStyle = 'rgba(60,70,90,.45)'; ctx.lineWidth = Math.max(px, s * 0.2); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y - s * 7, Math.max(px, s * 0.5), 0, 7); ctx.fillStyle = TIN; ctx.fill(); }
        } else if (f.kind === 'depot') {
          for (const dx of [-3.1, 0, 3.1]) {
            ctx.beginPath(); ctx.rect(x + s * (dx - 1.45), y - s * 4.4, s * 2.9, s * 4.4); ctx.fillStyle = '#ecdfb8'; ctx.fill(); line(s * 0.3);
            ctx.fillStyle = TIN; ctx.fillRect(x + s * (dx - 1.45), y - s * 2.9, s * 2.9, s * 0.9);
            ctx.beginPath(); ctx.ellipse(x + s * dx, y - s * 4.4, s * 1.45, s * 0.6, 0, 0, 7); ctx.fillStyle = '#f7efd6'; ctx.fill(); line(s * 0.3);
          }
        } else {
          const bob = Math.sin(now / 300 + i) * s * 0.3;
          for (const dx of [-2.6, 2.6]) { ctx.beginPath(); ctx.ellipse(x + s * dx, y - s * 1 + bob, s * 1.5, s * 0.35, 0, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fill(); }
          ctx.beginPath(); ctx.ellipse(x, y + bob, s * 3, s * 1.15, 0, 0, 7); ctx.fillStyle = STEEL; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.arc(x, y - s * 0.5 + bob, s * 1.25, Math.PI, 0); ctx.closePath(); ctx.fillStyle = TIN; ctx.fill(); line(s * 0.3);
          ctx.beginPath(); ctx.arc(x, y + s * 0.2 + bob, Math.max(px, s * 0.55), 0, 7); ctx.fillStyle = f.sees ? '#ffe14a' : '#2b2f38'; ctx.fill();
        }
        const top = y - s * (f.kind === 'drone' ? 2.4 : k.tall + 2.2);
        if (f.goal) {
          // A mark over every target, so that it is found from far away.
          const m = Math.max(5 * px, s * 1.3), by = top - m * 1.4 + Math.sin(now / 260 + i) * m * 0.3;
          ctx.beginPath(); ctx.moveTo(x, by - m); ctx.lineTo(x + m * 0.75, by); ctx.lineTo(x, by + m); ctx.lineTo(x - m * 0.75, by); ctx.closePath(); ctx.fillStyle = '#ffd43a'; ctx.fill(); line(px * 1.2);
        }
        if (i === g.lock) {
          const half = Math.max(13 * px, s * (k.tall * 0.55 + 2)), my = y - s * (f.kind === 'drone' ? 0 : k.tall * 0.5), c = half * 0.4;
          ctx.beginPath();
          for (const [ax, ay] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + ax * half, my + ay * (half - c)); ctx.lineTo(x + ax * half, my + ay * half); ctx.lineTo(x + ax * (half - c), my + ay * half); }
          ctx.lineWidth = px * 4; ctx.strokeStyle = 'rgba(20,24,30,.7)'; ctx.stroke(); ctx.lineWidth = px * 2; ctx.strokeStyle = '#fff36b'; ctx.stroke();
          const bw = half * 2, part = Math.max(0, f.hp / k.hp);
          ctx.fillStyle = 'rgba(20,24,30,.7)'; ctx.fillRect(x - half - px, my - half - 7 * px, bw + 2 * px, 5 * px);
          ctx.fillStyle = part > 0.5 ? '#7be05a' : part > 0.25 ? '#ffd43a' : '#ff6a4d'; ctx.fillRect(x - half, my - half - 6 * px, bw * part, 3 * px);
        }
      } });
    };
    g.foes.forEach(foe);

    for (const b of g.shots) {
      const p = proj(b.x, b.y, b.z); if (!p || !seen(b.x, b.y, b.z)) continue;
      if (b.kind === 'rocket') puffs.push({ x: b.x, y: b.y, z: b.z, t: 0 });
      items.push({ depth: p.depth, go: () => {
        if (b.kind === 'bullet') {
          const q = proj(b.x - b.vx * 0.018, b.y - b.vy * 0.018, b.z - b.vz * 0.018) ?? p;
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y); ctx.lineWidth = Math.max(px * 1.6, p.s * 0.4); ctx.strokeStyle = '#fff7b0'; ctx.stroke();
        } else if (b.kind === 'rocket') {
          const r = Math.max(px * 2, p.s * 0.7);
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.7, 0, 7); ctx.fillStyle = 'rgba(255,170,40,.55)'; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); line(px);
        } else {
          const r = Math.max(px * 2.6, p.s * 1);
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 2, 0, 7); ctx.fillStyle = 'rgba(255,80,40,.35)'; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fillStyle = '#ff8a2b'; ctx.fill(); ctx.lineWidth = Math.max(px, r * 0.3); ctx.strokeStyle = '#7a1b12'; ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.35, 0, 7); ctx.fillStyle = '#ffe9a8'; ctx.fill();
        }
      } });
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const f = puffs[i]; f.t += dt; if (f.t > 0.7) { puffs.splice(i, 1); continue; }
      const p = proj(f.x, f.y, f.z + f.t * 2); if (!p) continue;
      items.push({ depth: p.depth + 0.1, go: () => { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(px, p.s * (0.35 + f.t * 1.2)), 0, 7); ctx.fillStyle = `rgba(235,235,235,${0.5 * (1 - f.t / 0.7)})`; ctx.fill(); } });
    }
    for (const b of g.booms) {
      const p = proj(b.x, b.y, b.z); if (!p) continue;
      items.push({ depth: p.depth - 1, go: () => {
        const t = b.t / 1.1, grow = 1 - Math.pow(1 - Math.min(1, b.t / 0.35), 2), r = Math.max(px * 2, p.s * b.size * (0.35 + 0.75 * grow));
        if (b.size > 4) { ctx.beginPath(); ctx.arc(p.x, p.y - r * t * 0.8, r * (1 + t * 0.5), 0, 7); ctx.fillStyle = `rgba(70,66,70,${0.55 * (1 - t)})`; ctx.fill(); }
        if (b.t < 0.5) {
          const a = 1 - b.t / 0.5;
          if (b.size > 4 && b.t < 0.16) { ctx.beginPath(); for (let n = 0; n < 16; n++) { const ang = n * Math.PI / 8 + b.x, rr = n % 2 ? r * 0.9 : r * 1.7; ctx.lineTo(p.x + Math.cos(ang) * rr, p.y + Math.sin(ang) * rr); } ctx.closePath(); ctx.fillStyle = '#fff3a0'; ctx.fill(); }
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fillStyle = `rgba(255,120,30,${a})`; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.66, 0, 7); ctx.fillStyle = `rgba(255,214,70,${a})`; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.33, 0, 7); ctx.fillStyle = `rgba(255,255,240,${a})`; ctx.fill();
        }
      } });
    }

    // Your helicopter, seen from behind and a little from above.
    const hp = proj(h.x, h.y, h.z + 0.4);
    if (hp && g.phase !== 'over') items.push({ depth: hp.depth, go: () => {
      const R = hp.s * 1.9, fwd = (h.vx * Math.cos(h.h) + h.vy * Math.sin(h.h)) / 38, side = (-h.vx * Math.sin(h.h) + h.vy * Math.cos(h.h)) / 19;
      const turn = Math.atan2(Math.sin(h.h - camH), Math.cos(h.h - camH));
      ctx.save(); ctx.translate(hp.x, hp.y - fwd * R * 0.12); ctx.rotate(Math.max(-0.32, Math.min(0.32, h.vh * 0.11 + side * 0.15)));
      const lw = Math.max(px, R * 0.07);
      // Skids.
      for (const sx of [-0.62, 0.62]) { ctx.beginPath(); ctx.moveTo(sx * R * 0.8, R * 0.6); ctx.lineTo(sx * R, R * 1.02); line(lw * 1.3); ctx.beginPath(); ctx.roundRect(sx * R - R * 0.09, R * 0.86, R * 0.18, R * 0.42, R * 0.08); ctx.fillStyle = INK; ctx.fill(); }
      // Stub wings with the rocket pods.
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.rect(sx > 0 ? R * 0.8 : -R * 1.5, R * 0.08, R * 0.7, R * 0.16); ctx.fillStyle = HELI_DARK; ctx.fill(); line(lw);
        ctx.beginPath(); ctx.arc(sx * R * 1.32, R * 0.36, R * 0.2, 0, 7); ctx.fillStyle = g.rockets > 0 ? '#f4f4f0' : '#4a4f5a'; ctx.fill(); line(lw);
        if (g.rockets > 0) { ctx.beginPath(); ctx.arc(sx * R * 1.32, R * 0.36, R * 0.08, 0, 7); ctx.fillStyle = TIN; ctx.fill(); }
      }
      // The body and its glass.
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.95, R * 0.8, 0, 0, 7); ctx.fillStyle = HELI; ctx.fill(); line(lw);
      ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(120,70,0,.28)'; ctx.fillRect(-R, R * 0.28, R * 2, R); ctx.fillStyle = '#fff'; ctx.fillRect(-R, R * 0.12, R * 2, R * 0.12); ctx.restore();
      ctx.beginPath(); ctx.ellipse(-turn * R * 0.5, -R * 0.36, R * 0.68, R * 0.42, 0, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#9fdcf2'; ctx.fill(); line(lw);
      ctx.beginPath(); ctx.ellipse(-turn * R * 0.5 - R * 0.25, -R * 0.52, R * 0.16, R * 0.09, -0.4, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fill();
      // The rotor: a faint disc and two blades.
      const hubY = -R * 0.98 + fwd * R * 0.05;
      ctx.beginPath(); ctx.rect(-R * 0.13, hubY, R * 0.26, R * 0.3); ctx.fillStyle = HELI_DARK; ctx.fill(); line(lw);
      ctx.beginPath(); ctx.ellipse(0, hubY, R * 2.75, R * 0.6, 0, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.stroke();
      ctx.beginPath(); for (const a of [spin, spin + Math.PI / 2]) { ctx.moveTo(-Math.cos(a) * R * 2.75, hubY - Math.sin(a) * R * 0.6); ctx.lineTo(Math.cos(a) * R * 2.75, hubY + Math.sin(a) * R * 0.6); }
      ctx.lineWidth = Math.max(px, R * 0.1); ctx.strokeStyle = 'rgba(30,34,42,.5)'; ctx.stroke();
      // The tail comes towards you.
      const tx = turn * R * 1.3, ty = R * 1.5;
      ctx.beginPath(); ctx.moveTo(-R * 0.2, R * 0.5); ctx.lineTo(R * 0.2, R * 0.5); ctx.lineTo(tx + R * 0.1, ty); ctx.lineTo(tx - R * 0.1, ty); ctx.closePath(); ctx.fillStyle = HELI_DARK; ctx.fill(); line(lw);
      ctx.beginPath(); ctx.moveTo(tx - R * 0.42, ty - R * 0.06); ctx.lineTo(tx + R * 0.42, ty - R * 0.06); line(lw * 2.2);
      ctx.beginPath(); ctx.moveTo(tx - R * 0.09, ty + R * 0.04); ctx.lineTo(tx - R * 0.12, ty - R * 0.42); ctx.lineTo(tx + R * 0.12, ty - R * 0.42); ctx.lineTo(tx + R * 0.09, ty + R * 0.04); ctx.closePath(); ctx.fillStyle = TIN; ctx.fill(); line(lw);
      ctx.beginPath(); ctx.arc(tx + R * 0.24, ty - R * 0.26, R * 0.22, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.stroke();
      ctx.restore();
    } });

    // The shadow under the helicopter tells how high it flies.
    const gz = ground(l, h.x, h.y), sp = proj(h.x, h.y, gz + 0.1);
    if (sp) { ctx.beginPath(); ctx.ellipse(sp.x, sp.y, sp.s * 2.6, sp.s * 2.6 * Math.min(0.6, Math.max(0.2, (cz - gz) / sp.depth)), 0, 0, 7); ctx.fillStyle = 'rgba(10,20,10,.3)'; ctx.fill(); }
    items.sort((a, b) => b.depth - a.depth);
    for (const it of items) it.go();

    // Where the gun points when it holds nothing.
    if (g.lock < 0 && g.phase === 'play') {
      const ax = h.x + Math.cos(h.h) * 90, ay = h.y + Math.sin(h.h) * 90, a = proj(ax, ay, ground(l, ax, ay) + 1);
      if (a) { const r = 7 * px; ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, 7); ctx.moveTo(a.x - r * 1.7, a.y); ctx.lineTo(a.x - r * 0.5, a.y); ctx.moveTo(a.x + r * 0.5, a.y); ctx.lineTo(a.x + r * 1.7, a.y); ctx.lineWidth = px * 3; ctx.strokeStyle = 'rgba(20,24,30,.45)'; ctx.stroke(); ctx.lineWidth = px * 1.4; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.stroke(); }
    }
    if (flash > 0) { const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7); v.addColorStop(0, 'rgba(255,40,30,0)'); v.addColorStop(1, `rgba(255,40,30,${0.55 * flash})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }

    // The little map: you in the middle looking up, targets yellow, guns red, the pad white.
    const mr = Math.max(34 * px, Math.min(W, H) * 0.14), mx = W - mr - 9 * px, my = mr + 9 * px, sc = mr / 400;
    const hx = Math.cos(h.h), hy = Math.sin(h.h);
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fillStyle = 'rgba(12,24,36,.66)'; ctx.fill(); ctx.lineWidth = px * 1.5; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(mx, my, mr * 0.5, 0, 7); ctx.lineWidth = px; ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.stroke();
    const at = (x: number, y: number, keep: boolean) => {
      const ax = x - h.x, ay = y - h.y; let u = (-ax * hy + ay * hx) * sc, v = -(ax * hx + ay * hy) * sc; const d = Math.hypot(u, v), lim = mr - 4 * px;
      if (d > lim) { if (!keep) return null; u *= lim / d; v *= lim / d; }
      return { x: mx + u, y: my + v, out: d > lim };
    };
    g.foes.forEach((f) => {
      if (!standing(f)) return; const p = at(f.x, f.y, f.goal); if (!p) return;
      if (f.goal) { const m = 4.2 * px; ctx.beginPath(); ctx.moveTo(p.x, p.y - m); ctx.lineTo(p.x + m, p.y); ctx.lineTo(p.x, p.y + m); ctx.lineTo(p.x - m, p.y); ctx.closePath(); ctx.fillStyle = '#ffd43a'; ctx.fill(); ctx.lineWidth = px; ctx.strokeStyle = INK; ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, 2.4 * px, 0, 7); ctx.fillStyle = f.sees ? '#ff5a45' : '#d98078'; ctx.fill(); }
    });
    const pp = at(l.pad.x, l.pad.y, true)!, pm = (g.left === 0 ? 4.6 + Math.sin(now / 160) * 1.4 : 3.6) * px;
    ctx.beginPath(); ctx.rect(pp.x - pm, pp.y - pm, pm * 2, pm * 2); ctx.fillStyle = g.left === 0 ? '#7be05a' : '#fff'; ctx.fill(); ctx.lineWidth = px; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx, my - 5.5 * px); ctx.lineTo(mx + 4 * px, my + 4.5 * px); ctx.lineTo(mx, my + 2.2 * px); ctx.lineTo(mx - 4 * px, my + 4.5 * px); ctx.closePath(); ctx.fillStyle = HELI; ctx.fill(); ctx.lineWidth = px; ctx.strokeStyle = INK; ctx.stroke();
  };
  return { draw, fit };
}
