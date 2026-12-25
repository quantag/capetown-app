// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HS, KINDS, LEVELS, N, clear, ground, standing, type Foe, type Game, type Land } from '../lib/games/rotors';
import { models, type PropKind } from './rotorsModels';

/**
 * The picture of Rotors. The island is a map of heights and a map of colours; every frame each column of a small
 * picture looks out from the camera over that map, from near to far, and paints what rises above what it has
 * painted so far. All of it is counted here point by point and stretched onto the canvas in one go (the lesson of
 * Cellars: counting in the program is far cheaper than many small drawing calls). Far away the colours come from
 * smaller copies of the map, so they do not flicker, and the woods are bumps in the ground; near by every tree is a
 * little drawing of its own. The solid things (the tin army, its bases, your helicopter) are in rotorsModels.ts.
 * A slow device gets a coarser picture by itself.
 */
export interface View { draw(g: Game, dt: number, now: number): void; fit(): void }

const M = N - 1, FAR = 640, NEAR = 90, FOG = 280;
/** How far away a tree is still a drawing of its own, by how coarse the picture is. */
const TREES = [170, 150, 130];
const rgb = (r: number, g: number, b: number) => (0xff000000 | (Math.min(255, Math.max(0, b)) << 16) | (Math.min(255, Math.max(0, g)) << 8) | Math.min(255, Math.max(0, r))) >>> 0;
const noise = (x: number, y: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const SKY_TOP = [58, 132, 214], SKY_LOW = [186, 224, 246];
const HELI = '#f6bd2e', INK = '#1d222b';

interface Tree { x: number; y: number; z: number; size: number; kind: number }
interface Prop { kind: PropKind; x: number; y: number; z: number; a: number; base: number }
/** `wood`: the trees in squares of WOOD units, so that only those near the camera are looked at. `small`: the colours at a half and a quarter of the size. */
interface Maps { land: Land; hv: Uint8Array; col: Uint32Array; base: Uint32Array; half: Uint32Array; quarter: Uint32Array; wood: Tree[][]; props: Prop[]; scorched: Set<number>; t: number }
const WOOD = 32, WN = N / WOOD;
/** One step smaller: every point is the middle of four. */
function shrink(from: Uint32Array, n: number, to: Uint32Array, x0 = 0, y0 = 0, x1 = n / 2, y1 = n / 2) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * 2 * n + x * 2, a = from[i], b = from[i + 1], c = from[i + n], d = from[i + n + 1];
    to[y * n / 2 + x] = (0xff000000 | (((a >> 16 & 255) + (b >> 16 & 255) + (c >> 16 & 255) + (d >> 16 & 255)) >> 2 << 16) | (((a >> 8 & 255) + (b >> 8 & 255) + (c >> 8 & 255) + (d >> 8 & 255)) >> 2 << 8) | (((a & 255) + (b & 255) + (c & 255) + (d & 255)) >> 2)) >>> 0;
  }
}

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
  // Bare ground where the tin army stands, paths between its places, the round a tank has worn, and shadows.
  const dirt = (x: number, y: number, R: number, a: number, dark = 1) => { for (let v = -Math.ceil(R); v <= R; v++) for (let u = -Math.ceil(R); u <= R; u++) { const d = Math.hypot(u, v); if (d <= R && h[((Math.round(y) + v) & M) * N + ((Math.round(x) + u) & M)]) put(Math.round(x) + u, Math.round(y) + v, 186 * dark, 156 * dark, 112 * dark, Math.min(a, (R - d + 0.6) / 2.4) * (0.8 + 0.2 * noise(x + u | 0, y + v | 0))); } };
  const goals = l.spots.filter((q) => q.goal);
  for (const q of l.spots) {
    if (q.kind === 'drone') continue;
    if (!q.goal) { const g0 = goals[q.base], d = Math.hypot(q.x - g0.x, q.y - g0.y), n = Math.ceil(d / 1.5), bend = (noise(q.x, q.y) - 0.5) * 14; for (let i = 0; i <= n; i++) { const u = i / n, w = Math.sin(u * Math.PI) * bend; dirt(g0.x + (q.x - g0.x) * u - (q.y - g0.y) / d * w, g0.y + (q.y - g0.y) * u + (q.x - g0.x) / d * w, 1.9, 0.4); } }
    if (q.kind === 'tank') for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283; for (const r of [6.7, 11.3]) dirt(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, 1.1, 0.5, 0.78); }
    else dirt(q.x, q.y, q.goal ? 13 : 7.5, 0.85);
    if (q.kind !== 'tank') for (let v = -7; v <= 7; v++) for (let u = -7; u <= 7; u++) { const d = Math.hypot(u - 1.5, v - 1.2); if (d < 5.6) put(q.x + u, q.y + v, 60, 48, 40, 0.42 * Math.min(1, (5.6 - d) / 1.6)); }
  }
  // Things that lie about: only in the picture, nothing hits them.
  const props: Prop[] = [], put2 = (kind: PropKind, x: number, y: number, a: number, base: number) => { const z = ground(l, x, y); if (z > 0.9) props.push({ kind, x, y, z, a, base }); };
  goals.forEach((q, b) => {
    const kinds: [PropKind, number][] = [['flag', 10.5], ['tent', 14], ['crates', 11], ['drums', 10], ['bags', 12.5], ['tent', 15], ['bags', 12.5]];
    kinds.forEach(([kind, r], i) => {
      for (let t = 0; t < 8; t++) {
        const a = (i / kinds.length + t * 0.29 + noise(q.x + i, q.y)) * 6.283, x = q.x + Math.cos(a) * r, y = q.y + Math.sin(a) * r, z = ground(l, x, y);
        if (z < 1 || Math.abs(ground(l, x + 2, y) - z) + Math.abs(ground(l, x, y + 2) - z) > 1.6 || props.some((p) => Math.hypot(p.x - x, p.y - y) < 5.5) || l.spots.some((p) => p !== q && Math.hypot(p.x - x, p.y - y) < (p.kind === 'tank' ? 15 : 7.5))) continue;
        put2(kind, x, y, kind === 'bags' ? a - Math.PI / 2 : a + 0.4, b); break;
      }
    });
  });
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283; put2('lamp', l.pad.x + Math.cos(a) * 12.6, l.pad.y + Math.sin(a) * 12.6, a, -1); }
  let hut = 0, flat2 = 1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, x = l.pad.x + Math.cos(a) * 21, y = l.pad.y + Math.sin(a) * 21, z = ground(l, x, y), e = z < 1.2 ? 99 : Math.abs(ground(l, x + 4, y) - z) + Math.abs(ground(l, x, y + 4) - z) + Math.abs(ground(l, x - 4, y) - z) + Math.abs(ground(l, x, y - 4) - z); if (e < flat2) { flat2 = e; hut = a; } }
  dirt(l.pad.x + Math.cos(hut) * 17, l.pad.y + Math.sin(hut) * 17, 6, 0.7); put2('hut', l.pad.x + Math.cos(hut) * 21, l.pad.y + Math.sin(hut) * 21, hut + Math.PI, -1);
  put2('sock', l.pad.x + Math.cos(hut + 0.75) * 16, l.pad.y + Math.sin(hut + 0.75) * 16, 0, -1); put2('drums', l.pad.x + Math.cos(hut - 0.55) * 18, l.pad.y + Math.sin(hut - 0.55) * 18, hut, -1);
  for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) {
    const d = Math.hypot(x, y); if (d > 13.5) continue;
    const white = (d > 9.4 && d < 11) || (Math.abs(Math.abs(x) - 4) < 1.2 && Math.abs(y) < 6.2) || (Math.abs(y) < 1.2 && Math.abs(x) < 4);
    const k = 0.94 + 0.08 * noise(l.pad.x + x, l.pad.y + y);
    if (white) put(l.pad.x + x, l.pad.y + y, 246, 246, 240); else put(l.pad.x + x, l.pad.y + y, 120 * k, 126 * k, 136 * k);
  }
  // Trees: far away dark green bumps in the ground, near by little drawings; only in the picture (shots and sight lines do not know them).
  const wood: Tree[][] = Array.from({ length: WN * WN }, () => []);
  let s = (LEVELS[lv - 1].seed * 2654435761) >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let t = 0; t < 7000; t++) {
    const x = 20 + ((rnd() * (N - 40)) | 0), y = 20 + ((rnd() * (N - 40)) | 0), b = h[y * N + x] * HS, tall = 7 + ((rnd() * 5) | 0);
    if (b < 1.6 || b > 46 || noise(x >> 5, y >> 5) < 0.35) continue;
    if (Math.hypot(x - l.pad.x, y - l.pad.y) < 24 || l.spots.some((p) => Math.hypot(x - p.x, y - p.y) < (p.kind === 'tank' || p.goal ? 16 : 9)) || props.some((p) => Math.hypot(x - p.x, y - p.y) < 6.5)) continue;
    const k = 0.75 + 0.4 * rnd();
    // Palms by the beach, round trees and firs in the green, rocks higher up.
    const kind = b < 3 ? 2 : b > 27 ? (t % 3 ? 3 : 0) : t % 5 < 2 ? 1 : 0;
    wood[(y / WOOD | 0) * WN + (x / WOOD | 0)].push({ x, y, z: b, size: (kind === 3 ? 1.6 : 4.2) + 2 * rnd(), kind });
    if (kind === 3) { put(x, y, 120, 118, 114, 0.8); continue; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const i = (y + dy) * N + x + dx, mid = dx === 0 && dy === 0, edge = dx !== 0 && dy !== 0;
      hv[i] = Math.min(255, Math.max(hv[i], h[i] + (mid ? tall + 3 : edge ? tall - 3 : tall)));
      col[i] = rgb(40 * k + (mid ? 16 : 0), 108 * k + (mid ? 22 : 0), 54 * k);
    }
    put(x + 2, y + 1, 20, 40, 30, 0.35); put(x + 2, y, 20, 40, 30, 0.3); put(x + 3, y + 1, 20, 40, 30, 0.2);
  }
  const half = new Uint32Array(N * N / 4), quarter = new Uint32Array(N * N / 16); shrink(col, N, half); shrink(half, N / 2, quarter);
  return { land: l, hv, col, base: col.slice(), half, quarter, wood, props, scorched: new Set(), t: 0 };
}

/** The near trees, each drawn once and then only copied: a fir, a round tree, a palm, a rock, a tuft of grass, flowers. */
function saplings(): HTMLCanvasElement[] {
  return Array.from({ length: 6 }, (_, kind) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160;
    const c = cv.getContext('2d')!; c.translate(64, 154); c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    const draw = (col: string, w = 5) => { c.lineWidth = w; c.stroke(); c.fillStyle = col; c.fill(); };
    if (kind < 3) { c.fillStyle = 'rgba(12,30,14,.28)'; c.beginPath(); c.ellipse(8, -3, 42, 7, 0, 0, 7); c.fill(); }
    if (kind === 0) {
      c.beginPath(); c.rect(-7, -28, 14, 27); draw('#8a5a35');
      [[-20, 50, 52], [-56, 41, 48], [-92, 30, 50]].forEach(([y, w, h], i) => { c.beginPath(); c.moveTo(0, y - h); c.quadraticCurveTo(w * 0.5, y - h * 0.4, w, y); c.quadraticCurveTo(w * 0.5, y + 9, 0, y + 5); c.quadraticCurveTo(-w * 0.5, y + 9, -w, y); c.quadraticCurveTo(-w * 0.5, y - h * 0.4, 0, y - h); c.closePath(); draw(['#2f7d46', '#38924f', '#46a65b'][i]); c.save(); c.clip(); c.fillStyle = 'rgba(8,40,24,.22)'; c.fillRect(w * 0.12, y - h, w, h + 12); c.restore(); });
    } else if (kind === 1) {
      c.beginPath(); c.rect(-7, -50, 14, 49); draw('#94623a');
      const blob = () => { c.beginPath(); for (const [x, y, r] of [[0, -96, 40], [-30, -72, 27], [30, -72, 27], [0, -66, 28]]) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } };
      blob(); c.lineWidth = 10; c.stroke(); blob(); c.fillStyle = '#5bb552'; c.fill(); c.save(); blob(); c.clip(); c.fillStyle = 'rgba(10,60,24,.25)'; c.beginPath(); c.ellipse(22, -58, 56, 32, -0.3, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,220,.32)'; c.beginPath(); c.ellipse(-16, -112, 15, 9, -0.5, 0, 7); c.fill(); c.restore();
    } else if (kind === 2) {
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-4, -60, 12, -104); c.lineWidth = 17; c.stroke(); c.lineWidth = 10; c.strokeStyle = '#c2965a'; c.stroke(); c.strokeStyle = INK;
      for (let n = 0; n < 7; n++) { const a = -Math.PI * (n / 6), x = 12 + Math.cos(a) * 46, y = -104 + Math.sin(a) * 22 + 22; c.beginPath(); c.moveTo(12, -106); c.quadraticCurveTo((12 + x) / 2, Math.min(-106, y) - 24, x, y); c.quadraticCurveTo((12 + x) / 2, Math.min(-106, y) - 2, 12, -106); c.closePath(); draw(n % 2 ? '#48a94f' : '#62c15b', 4); }
      for (const x of [6, 18]) { c.beginPath(); c.arc(x, -98, 6, 0, 7); draw('#7c4a2a', 3); }
    } else if (kind === 3) {
      c.beginPath(); c.moveTo(-54, 0); c.lineTo(-44, -46); c.lineTo(-12, -78); c.lineTo(26, -66); c.lineTo(52, -26); c.lineTo(56, 0); c.closePath(); draw('#a9a69e', 7); c.beginPath(); c.moveTo(-12, -78); c.lineTo(26, -66); c.lineTo(8, -36); c.lineTo(-44, -46); c.closePath(); c.fillStyle = '#cfccc3'; c.fill(); c.beginPath(); c.moveTo(8, -36); c.lineTo(26, -66); c.lineTo(52, -26); c.lineTo(56, 0); c.lineTo(20, 0); c.closePath(); c.fillStyle = '#85837d'; c.fill();
    } else {
      for (let n = 0; n < 7; n++) { const a = (n - 3) * 0.24; c.beginPath(); c.moveTo(n * 5 - 21, 0); c.quadraticCurveTo(n * 5 - 15 + a * 20, -34, a * 95, -62 + Math.abs(n - 3) * 9); c.quadraticCurveTo(n * 5 - 6 + a * 20, -28, n * 5 - 9, 0); c.closePath(); c.fillStyle = n % 2 ? '#4f9c43' : '#7cc45c'; c.fill(); }
      if (kind === 5) for (const [x, y, col] of [[-26, -58, '#ffe05a'], [4, -76, '#ff8fa8'], [30, -52, '#fff']] as const) { c.beginPath(); for (let n = 0; n < 5; n++) { const a = n / 5 * 6.283; c.moveTo(x + Math.cos(a) * 9 + 8, y + Math.sin(a) * 9); c.arc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 8, 0, 7); } c.fillStyle = col; c.fill(); c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = '#e79a2a'; c.fill(); }
    }
    return cv;
  });
}

export function rotorsView(cv: HTMLCanvasElement): View {
  const ctx = cv.getContext('2d')!;
  const off = document.createElement('canvas'), octx = off.getContext('2d')!;
  let RW = 0, RH = 0, img: ImageData | null = null, buf = new Uint32Array(0);
  let maps: Maps | null = null;
  const solids = models(ctx), plants = saplings();
  // A slow device gets a coarser picture instead of a jerky one: fewer points, then also fewer plants.
  let coarse = 0, pace = 1 / 60, paceT = 0;
  // The camera trails the helicopter and turns a little later than it does.
  let camH = 0, camSet = false, spin = 0, flash = 0, lastArmour = 100, shake = 0;
  const puffs: { x: number; y: number; z: number; t: number }[] = [];

  const fit = () => {
    const dpr = Math.min([2, 1.5, 1.15][coarse], window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const rw = Math.max(170, Math.round(Math.max(220, Math.min(440, Math.round(cv.clientWidth * 0.8))) * [1, 0.8, 0.62][coarse])), rh = Math.max(120, Math.round(rw * h / w));
    if (rw !== RW || rh !== RH) {
      RW = rw; RH = rh; off.width = RW; off.height = RH; img = octx.createImageData(RW, RH); buf = new Uint32Array(img.data.buffer);
    }
  };
  fit();

  const draw = (g: Game, dt: number, now: number) => {
    if (!img || !RW) return;
    if (!maps || maps.land !== g.land) { maps = paint(g.land, g.level); paceT = -1; camSet = false; puffs.length = 0; }
    // A level that starts again gets its clean ground back.
    if (g.t < maps.t && maps.scorched.size) { maps.col.set(maps.base); shrink(maps.col, N, maps.half); shrink(maps.half, N / 2, maps.quarter); maps.scorched.clear(); }
    maps.t = g.t;
    const { hv, col, half, quarter } = maps, near = g.land.h, trees = TREES[coarse], l = g.land, h = g.heli;
    g.foes.forEach((f, i) => {
      if (standing(f) || maps!.scorched.has(i)) return;
      maps!.scorched.add(i);
      for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const d = Math.hypot(x, y); if (d > 7) continue; const j = ((Math.round(f.y) + y) & M) * N + ((Math.round(f.x) + x) & M), c = col[j], k = 0.35 + 0.65 * Math.min(1, d / 7 + 0.25 * noise(x + i, y)); col[j] = rgb((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k); }
      const qx = Math.max(0, Math.round(f.x) - 12 >> 2), qy = Math.max(0, Math.round(f.y) - 12 >> 2); shrink(maps!.col, N, maps!.half, qx * 2, qy * 2, Math.min(N / 2, qx * 2 + 14), Math.min(N / 2, qy * 2 + 14)); shrink(maps!.half, N / 2, maps!.quarter, qx, qy, Math.min(N / 4, qx + 7), Math.min(N / 4, qy + 7));
    });
    if (dt > 0) { pace += (dt - pace) * 0.05; paceT += dt; if (coarse < 2 && paceT > 1.5 && pace > 1 / 42) { coarse++; paceT = 0; pace = 1 / 60; fit(); } }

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
          const a = near[r0 + x0], b = near[r0 + x1], cc = near[r1 + x0], d = near[r1 + x1], top = a + (b - a) * tx;
          hgt = (top + (cc + (d - cc) * tx - top) * ty) * HS;
          const ys = horizon + (cz - hgt) / z * focal;
          if (ys >= ymin) { z += dz; dz *= 1.0135; continue; }
          const ca = col[r0 + x0], cb = col[r0 + x1], c2 = col[r1 + x0], cd = col[r1 + x1];
          const w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
          c = (0xff000000 | (((ca >> 16 & 255) * w0 + (cb >> 16 & 255) * w1 + (c2 >> 16 & 255) * w2 + (cd >> 16 & 255) * w3) << 16) | (((ca >> 8 & 255) * w0 + (cb >> 8 & 255) * w1 + (c2 >> 8 & 255) * w2 + (cd >> 8 & 255) * w3) << 8) | ((ca & 255) * w0 + (cb & 255) * w1 + (c2 & 255) * w2 + (cd & 255) * w3)) >>> 0;
        } else { hgt = (z < trees ? near : hv)[r0 + x0] * HS; c = z > 230 ? quarter[((yi & M) >> 2) * (N / 4) + (x0 >> 2)] : z > 125 ? half[((yi & M) >> 1) * (N / 2) + (x0 >> 1)] : col[r0 + x0]; }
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
    solids.begin({ cx, cy, cz, fx, fy, f: focal * S, mx: W / 2, hy: horizon * S, px });
    const line = (w: number) => { ctx.lineWidth = Math.max(px, w); ctx.strokeStyle = INK; ctx.stroke(); };
    // Plants near by. The far ones are bumps in the ground; at the seam both are the same size.
    const plant = (kind: number, x: number, y: number, z: number, size: number) => {
      const p = proj(x, y, z); if (!p || p.depth < 7 || p.depth > trees + 6) return;
      const hgt = size * p.s, wid = hgt * 0.8; if (p.x + wid < 0 || p.x - wid > W || p.y < 0 || p.y - hgt > H) return;
      items.push({ depth: p.depth, go: () => { ctx.globalAlpha = Math.min(1, (p.depth - 7) / 6, kind > 3 ? (46 - p.depth) / 8 : 1); ctx.drawImage(plants[kind], p.x - wid / 2, p.y - hgt * 0.962, wid, hgt); ctx.globalAlpha = 1; } });
    };
    const wx = Math.floor((cx + fx * trees / 2) / WOOD), wy = Math.floor((cy + fy * trees / 2) / WOOD), wr = Math.ceil(trees * 0.75 / WOOD);
    for (let j = Math.max(0, wy - wr); j <= Math.min(WN - 1, wy + wr); j++) for (let i = Math.max(0, wx - wr); i <= Math.min(WN - 1, wx + wr); i++) for (const t of maps.wood[j * WN + i]) { const d = (t.x - cx) * fx + (t.y - cy) * fy; if (d < 7 || d > trees + 6 || Math.abs((t.x - cx) * rx + (t.y - cy) * ry) > d * 0.66 + 4 || !seen(t.x, t.y, t.z + t.size * 0.8)) continue; plant(t.kind, t.x, t.y, t.z, t.size); }
    // Grass and flowers right in front of you: they show how fast you fly.
    if (coarse < 2) { const G = 6, gx = Math.floor((cx + fx * 27) / G), gy = Math.floor((cy + fy * 27) / G); for (let j = gy - 5; j <= gy + 5; j++) for (let i = gx - 5; i <= gx + 5; i++) { const n = noise(i, j); if (n < 0.45) continue; const x = (i + noise(j, i)) * G, y = (j + n) * G, z = ground(l, x, y); if (z < 2 || z > 25) continue; const d = (x - cx) * fx + (y - cy) * fy; if (d < 8 || d > 46 || (col[(Math.round(y) & M) * N + (Math.round(x) & M)] & 255) > 150) continue; plant(n > 0.88 ? 5 : 4, x, y, z, 1.3 + n * 0.5); } }
    // What lies about the bases and the pad. A big thing right before the camera would hide everything, so it is left out.
    const wind = 0.7 + Math.sin(now / 4000) * 0.3;
    for (const q of maps.props) {
      const p = proj(q.x, q.y, q.z), big = q.kind === 'tent' || q.kind === 'hut'; if (!p || p.depth > 260 || p.depth < (big ? 24 : 8) || p.x < -p.s * 6 || p.x > W + p.s * 6 || p.s < px * 1.1 || !seen(q.x, q.y, q.z + 3)) continue;
      items.push({ depth: p.depth, go: () => solids.prop(q.kind, q.x, q.y, q.z, q.a, now, wind) });
    }
    const foe = (f: Foe, i: number) => {
      const k = KINDS[f.kind], p = proj(f.x, f.y, f.z); if (!p || p.depth > FAR || p.depth < (f.kind === 'drone' ? 6 : 20) || p.x < -p.s * 9 || p.x > W + p.s * 9) return;
      const alive = standing(f);
      if (!seen(f.x, f.y, f.z + (alive ? k.tall : 2))) return;
      items.push({ depth: p.depth, go: () => {
        const s = p.s, x = p.x, y = p.y;
        if (!alive) { solids.wreck(f, i, now); return; }
        if (f.kind === 'drone') { const z = ground(l, f.x, f.y), q = proj(f.x, f.y, z); if (q && seen(f.x, f.y, z + 1)) { ctx.beginPath(); ctx.ellipse(q.x, q.y, q.s * 2.6, q.s * 2.6 * Math.min(0.6, Math.max(0.12, (cz - z) / q.depth)), 0, 0, 7); ctx.fillStyle = 'rgba(10,20,10,.28)'; ctx.fill(); } }
        solids.foe(f, i, now, h);
        const top = y - s * (f.kind === 'drone' ? 2.4 : f.kind === 'radar' ? 11.6 : k.tall + 2.2);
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
      const fwd = (h.vx * Math.cos(h.h) + h.vy * Math.sin(h.h)) / 38, side = (-h.vx * Math.sin(h.h) + h.vy * Math.cos(h.h)) / 19;
      solids.heli(h.x, h.y, h.z + 0.4, h.h, -0.2 * fwd, Math.max(-0.45, Math.min(0.45, h.vh * 0.14 + side * 0.22)), spin, g.rockets);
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
