// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, SphereGeometry, Sprite, SpriteMaterial, type Material, type Scene, type Texture } from 'three';
import { DOOR_H, DOOR_W, GROUND, LAMPS, PITCH, POST, POST_R, UPPER, allDoors, into, type Building, type City, type Door } from '../../lib/city/plan';

/**
 * The village the plan (lib/city/plan.ts) is drawn as: one house per folder of Apps with timber walls, shutters and
 * a tiled roof with a smoking chimney, a wooden door with a sign for every app, a cobbled square with the gate, a
 * well, a cart, benches and lanterns, trees between the houses, and beyond the fence fields, a windmill, a pond,
 * hills and mountains. A bright afternoon. Nothing casts a real shadow (they are painted on the ground) and what
 * is there many times is one shape drawn many times, so an ordinary phone keeps up.
 */
export const HAZE = '#d3e8ee';
/** The colours of the houses' shutters and name boards, one after another: the warm colour of the gate first. */
const FOLDER_COLOURS = ['#e8792b', '#1f9fb0', '#7a63e0', '#3f9e63', '#e0527a', '#c99a1e', '#3b82e0', '#c46a3d', '#3fae9a', '#a765d8'];
const ROOFS = ['#c5573c', '#8f5b3d', '#5f7d92', '#b98a45', '#a8473e', '#6f8f5a', '#7b6c94', '#b8683a'];
const WOOD = '#6b4a31', PLASTER = '#f5ecda';
const TILE = PITCH / 2;

export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
export const textureOf = (c: HTMLCanvasElement, repeat = false): Texture => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = RepeatWrapping; return t; };
/** Numbers that look random and are the same on every visit. */
export const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export const rounded = (x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) => { x.beginPath(); x.roundRect(l, t, w, h, r); };

/** A soft round light or shade. */
export function glowTexture(): Texture {
  const [c, x] = canvasOf(128, 128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#ffffffcc'); g.addColorStop(0.35, '#ffffff55'); g.addColorStop(1, '#ffffff00');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return textureOf(c);
}

const speckle = (x: CanvasRenderingContext2D, w: number, h: number, n: number, rnd: () => number, light = '#ffffff12', shade = '#0000000e') => { for (let i = 0; i < n; i++) { x.fillStyle = rnd() < 0.5 ? light : shade; x.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3); } };

/** One stretch of a ground-floor wall, half a door's pitch wide: plaster between timber posts on a stone foot, a window with a box of flowers. */
function groundWall(colour: string, seed: number): Texture {
  const W = 128, H = 256, [c, x] = canvasOf(W, H), rnd = dice(seed), m = H / GROUND;
  x.fillStyle = PLASTER; x.fillRect(0, 0, W, H); speckle(x, W, H, 260, rnd);
  // The stone foot.
  const foot = H - 0.55 * m; x.fillStyle = '#8d8a84'; x.fillRect(0, foot, W, H - foot);
  for (let r = 0; r < 2; r++) for (let i = -1; i < 5; i++) { x.fillStyle = ['#a09c95', '#959089', '#aaa59c'][Math.floor(rnd() * 3)]; rounded(x, i * 32 + (r ? 14 : 0) + 1, foot + r * 15 + 1, 30, 13, 4); x.fill(); }
  // Timber: the posts at both edges, a beam on top and one under the window, a strut.
  x.fillStyle = WOOD; x.fillRect(0, 0, 7, foot); x.fillRect(W - 7, 0, 7, foot); x.fillRect(0, 0, W, 11); x.fillRect(0, H - 1.25 * m, W, 8);
  x.save(); x.translate(7, H - 1.25 * m + 8); x.rotate(Math.atan2(foot - (H - 1.25 * m + 8), W - 14)); x.fillRect(0, -4, 140, 8); x.restore();
  // The window: a painted frame, panes that mirror the sky, a box of flowers under it.
  const wl = 30, wt = H - 3.15 * m, ww = W - 60, wh = 1.75 * m;
  x.fillStyle = colour; x.fillRect(wl - 6, wt - 6, ww + 12, wh + 12);
  const g = x.createLinearGradient(0, wt, 0, wt + wh); g.addColorStop(0, '#9fd3ea'); g.addColorStop(0.55, '#d8eef5'); g.addColorStop(1, '#f6e4bd');
  x.fillStyle = g; x.fillRect(wl, wt, ww, wh);
  x.fillStyle = '#fffaf0'; x.fillRect(wl + ww / 2 - 2, wt, 4, wh); x.fillRect(wl, wt + wh * 0.42, ww, 4);
  x.fillStyle = '#ffffff55'; x.beginPath(); x.moveTo(wl + 4, wt + wh * 0.4); x.lineTo(wl + 26, wt + 4); x.lineTo(wl + 34, wt + 4); x.lineTo(wl + 4, wt + wh * 0.55); x.fill();
  x.fillStyle = '#7a4f2e'; x.fillRect(wl - 10, wt + wh + 6, ww + 20, 13);
  for (let i = 0; i < 26; i++) { x.fillStyle = ['#3f8f3a', '#5aa845', '#2f7a33'][i % 3]; x.beginPath(); x.arc(wl - 8 + rnd() * (ww + 16), wt + wh + 4 - rnd() * 8, 4 + rnd() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 14; i++) { x.fillStyle = ['#e5484d', '#ffd23f', '#ffffff', '#ff8fb3', colour][i % 5]; x.beginPath(); x.arc(wl - 8 + rnd() * (ww + 16), wt + wh + 1 - rnd() * 9, 2.6, 0, 7); x.fill(); }
  return textureOf(c, true);
}

/** Two stretches of the storey under the roof: a window with shutters, and plaster crossed by timbers. */
function upperWall(colour: string, seed: number): Texture {
  const W = 256, H = 128, [c, x] = canvasOf(W, H), rnd = dice(seed);
  x.fillStyle = PLASTER; x.fillRect(0, 0, W, H); speckle(x, W, H, 260, rnd);
  x.fillStyle = WOOD; x.fillRect(0, 0, W, 9); x.fillRect(0, H - 12, W, 12);
  for (const px of [0, 124, 249]) x.fillRect(px, 0, 7, H);
  x.lineWidth = 7; x.strokeStyle = WOOD; x.beginPath(); x.moveTo(131, 9); x.lineTo(249, H - 12); x.moveTo(249, 9); x.lineTo(131, H - 12); x.stroke();
  const wl = 46, wt = 28, ww = 38, wh = 62;
  x.fillStyle = '#fffaf0'; x.fillRect(wl - 4, wt - 4, ww + 8, wh + 8);
  const g = x.createLinearGradient(0, wt, 0, wt + wh); g.addColorStop(0, '#8fc7e2'); g.addColorStop(1, '#e6f3f6'); x.fillStyle = g; x.fillRect(wl, wt, ww, wh);
  x.fillStyle = '#fffaf0'; x.fillRect(wl + ww / 2 - 1.5, wt, 3, wh); x.fillRect(wl, wt + wh / 2 - 1.5, ww, 3);
  for (const sl of [wl - 4 - 22, wl + ww + 4]) { x.fillStyle = colour; x.fillRect(sl, wt - 4, 22, wh + 8); x.fillStyle = '#00000026'; for (let y = wt; y < wt + wh; y += 7) x.fillRect(sl + 3, y, 16, 2); }
  return textureOf(c, true);
}

/** Roof tiles in rows, pale: the roof's own colour is laid over them. */
function roofTexture(): Texture {
  const [c, x] = canvasOf(128, 128), rnd = dice(21);
  x.fillStyle = '#e9e9e9'; x.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) for (let i = -1; i < 8; i++) {
    const l = i * 16 + (r % 2 ? 8 : 0), t = r * 16, v = 205 + Math.floor(rnd() * 50);
    x.fillStyle = `rgb(${v},${v},${v})`; rounded(x, l + 0.5, t - 4, 15, 20, 6); x.fill();
    x.fillStyle = '#00000030'; x.fillRect(l, t + 14, 16, 2);
  }
  return textureOf(c, true);
}

/** A door of planks with a small window, pale: the door's own colour is laid over it as its paint. */
function doorTexture(): Texture {
  const [c, x] = canvasOf(128, 176);
  x.fillStyle = '#d9d2c4'; x.fillRect(0, 0, 128, 176);
  x.fillStyle = '#ffffff'; rounded(x, 9, 9, 110, 167, 10); x.fill();
  x.fillStyle = '#00000022'; for (let i = 1; i < 5; i++) x.fillRect(9 + i * 22 - 1, 12, 2, 164);
  x.fillStyle = '#00000030'; x.fillRect(9, 60, 110, 5); x.fillRect(9, 132, 110, 5);
  rounded(x, 42, 20, 44, 30, 10); x.fillStyle = '#5c6870'; x.fill(); x.fillStyle = '#cfe6ee'; rounded(x, 46, 24, 36, 22, 7); x.fill();
  x.fillStyle = '#3a3a3a'; x.beginPath(); x.arc(102, 100, 5.5, 0, 7); x.fill();
  return textureOf(c);
}

/** The sign over a door, a painted board: the app's sign in its colour, and its name. Drawn into a cell of the one picture for all signs. */
function drawSign(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, name: string, colour: string, icon?: CanvasImageSource) {
  x.save(); x.translate(l, t);
  rounded(x, 4, 4, w - 8, h - 8, 22); x.fillStyle = '#fff6e2'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#6b4a31'; x.stroke();
  x.beginPath(); x.arc(h / 2 + 4, h / 2, h / 2 - 18, 0, 7); x.fillStyle = colour; x.fill();
  if (icon) x.drawImage(icon, h / 2 + 4 - 30, h / 2 - 30, 60, 60);
  let size = 56; const room = w - h - 28;
  do { x.font = `650 ${size}px "Mona Sans", system-ui, sans-serif`; size -= 2; } while (x.measureText(name).width > room && size > 20);
  x.fillStyle = '#2c1d10'; x.textBaseline = 'middle'; x.fillText(name, h + 2, h / 2 + 2);
  x.restore();
}

/** The name of a folder on a painted board for its house. */
function nameTexture(name: string, colour: string): Texture {
  const [c, x] = canvasOf(1024, 256);
  rounded(x, 10, 22, 1004, 212, 44); x.fillStyle = colour; x.fill(); x.lineWidth = 14; x.strokeStyle = '#fff6e2'; x.stroke();
  let size = 150;
  do { x.font = `750 ${size}px "Mona Sans", system-ui, sans-serif`; size -= 6; } while (x.measureText(name).width > 900 && size > 40);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#00000040'; x.fillText(name, 516, 136); x.fillStyle = '#fffdf5'; x.fillText(name, 512, 132);
  return textureOf(c);
}

const GRASS = '#86b85c';
/** The ground seen from above: grass with flowers, earth paths to every house, the cobbled square, and the shade of everything that stands. */
function groundTexture(city: City, half: number, N: number): Texture {
  const [c, x] = canvasOf(N, N), k = N / (2 * half), px = (v: number) => (v + half) * k, rnd = dice(3);
  x.fillStyle = GRASS; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 520; i++) {
    const cx = rnd() * N, cy = rnd() * N, r = (4 + rnd() * 11) * k, g = x.createRadialGradient(cx, cy, 0, cx, cy, r), tone = ['#9bcb66', '#74a94f', '#a7cf6e', '#6fa552'][i % 4];
    g.addColorStop(0, `${tone}88`); g.addColorStop(1, `${tone}00`); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (let i = 0; i < N * 9; i++) { x.fillStyle = rnd() < 0.5 ? '#ffffff10' : '#1e4a1218'; x.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 2, 2 + rnd() * 3); }
  const onPath = (wx: number, wz: number) => {
    if (Math.hypot(wx, wz) < LAMPS + 1.5) return true;
    for (const b of city.buildings) {
      const [lx, lz] = into(b, wx, wz), h = b.s / 2 + 4.2; if (Math.abs(lx) < h && Math.abs(lz) < h) return true;
      const dx = b.x, dz = b.z, t = Math.max(0, Math.min(1, (wx * dx + wz * dz) / (dx * dx + dz * dz))); if (Math.hypot(wx - dx * t, wz - dz * t) < 3.6) return true;
    }
    return false;
  };
  // Flowers in the grass.
  for (let i = 0; i < 5200; i++) {
    const wx = (rnd() * 2 - 1) * half, wz = (rnd() * 2 - 1) * half; if (onPath(wx, wz)) continue;
    x.fillStyle = ['#ffffff', '#ffe45c', '#ff8fb3', '#e5484d', '#b48cff', '#ffb347'][Math.floor(rnd() * 6)]; x.beginPath(); x.arc(px(wx), px(wz), Math.max(1.1, 0.11 * k), 0, 7); x.fill();
  }
  // Earth paths: from the square to every house and round it, an edge of darker earth first.
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const [colour, wide, grow] of [['#a9895a', 6.4, 8.1], ['#d2b381', 5.4, 7.3]] as const) {
    x.strokeStyle = colour; x.fillStyle = colour;
    for (const b of city.buildings) { x.lineWidth = wide * k; x.beginPath(); x.moveTo(N / 2, N / 2); x.lineTo(px(b.x), px(b.z)); x.stroke(); }
    for (const b of city.buildings) { x.save(); x.translate(px(b.x), px(b.z)); x.rotate(-b.a); const s = (b.s + grow) * k; rounded(x, -s / 2, -s / 2, s, s, 2.4 * k); x.fill(); x.restore(); }
    x.beginPath(); x.arc(N / 2, N / 2, (LAMPS + (grow - 6.2)) * k, 0, 7); x.fill();
  }
  for (let i = 0; i < N * 5; i++) { const wx = (rnd() * 2 - 1) * half, wz = (rnd() * 2 - 1) * half; if (!onPath(wx, wz)) continue; x.fillStyle = rnd() < 0.5 ? '#ffffff26' : '#6b4f2a2e'; x.fillRect(px(wx), px(wz), 1 + rnd() * 2.5, 1 + rnd() * 2.5); }
  // The square: cobbles laid in rings.
  x.beginPath(); x.arc(N / 2, N / 2, LAMPS * k, 0, 7); x.fillStyle = '#9d968a'; x.fill();
  for (let r = 0.9; r < LAMPS - 0.2; r += 0.62) {
    const n = Math.max(6, Math.round(2 * Math.PI * r / 0.72)), off = rnd() * 7;
    for (let i = 0; i < n; i++) {
      const a = off + i * 2 * Math.PI / n, v = 178 + Math.floor(rnd() * 46);
      x.save(); x.translate(N / 2 + Math.sin(a) * r * k, N / 2 + Math.cos(a) * r * k); x.rotate(-a);
      x.fillStyle = `rgb(${v + 8},${v + 2},${v - 12})`; rounded(x, -0.31 * k, -0.25 * k, 0.62 * k, 0.5 * k, 0.14 * k); x.fill(); x.restore();
    }
  }
  x.lineWidth = 0.35 * k; x.strokeStyle = '#7d766b'; x.beginPath(); x.arc(N / 2, N / 2, LAMPS * k, 0, 7); x.stroke();
  // Shade, falling away from the sun: of the houses, of the gate, and of what stands about.
  x.fillStyle = '#12220f38';
  for (const b of city.buildings) { const far = b.h * 0.42; x.save(); x.translate(px(b.x + far * 0.8), px(b.z + far * 0.6)); x.rotate(-b.a); const s = (b.s + 1.6) * k; rounded(x, -s / 2, -s / 2, s, s, 1.2 * k); x.fill(); x.restore(); }
  for (const t of city.things) { const r = t.kind === "tree" ? 1.9 : t.kind === 'lamp' ? 0.5 : t.r * 1.2, far = t.kind === "tree" ? 0.9 : 0.4; x.beginPath(); x.ellipse(px(t.x + far * 0.8), px(t.z + far * 0.6), r * k, r * 0.8 * k, 0.6, 0, 7); x.fill(); }
  for (const sx of [-POST, POST]) { x.beginPath(); x.ellipse(px(sx + 1.6), px(1.2), 2.2 * k, 1 * k, 0.6, 0, 7); x.fill(); }
  // A mat in its colour before every door.
  for (const b of city.buildings) for (const d of b.doors) {
    x.save(); x.translate(px(d.x + Math.sin(d.a) * 1.15), px(d.z + Math.cos(d.a) * 1.15)); x.rotate(-d.a);
    rounded(x, -1.05 * k, -0.75 * k, 2.1 * k, 1.5 * k, 0.25 * k); x.fillStyle = d.app.colour; x.fill(); x.lineWidth = 0.1 * k; x.strokeStyle = '#ffffffaa'; x.stroke();
    x.restore();
  }
  const t = textureOf(c); t.anisotropy = 8;
  return t;
}

/** Mountains for the far end of the world, one of them with a flat top. */
function mountainTexture(): Texture {
  const W = 2048, H = 256, [c, x] = canvasOf(W, H), rnd = dice(17);
  for (const [colour, base, rough, table] of [['#9db9c9', 150, 70, true], ['#86a7b6', 185, 45, false]] as const) {
    x.fillStyle = colour; x.beginPath(); x.moveTo(0, H);
    let y = base; const first = base;
    for (let i = 0; i <= 128; i++) {
      const at = i * W / 128;
      if (table && i > 40 && i < 58) y = 62 + rnd() * 3; else y += (base - y) * 0.2 + (rnd() - 0.5) * rough * 0.5;
      if (i > 120) y += (first - y) * 0.35;
      x.lineTo(at, i === 128 ? first : y);
    }
    x.lineTo(W, H); x.fill();
  }
  const g = x.createLinearGradient(0, 150, 0, H); g.addColorStop(0, '#d3e8ee00'); g.addColorStop(1, '#d3e8ee'); x.fillStyle = g; x.fillRect(0, 150, W, H - 150);
  const t = textureOf(c); t.wrapS = RepeatWrapping; return t;
}

function cloudTexture(): Texture {
  const [c, x] = canvasOf(256, 128), rnd = dice(9);
  for (let i = 0; i < 9; i++) { const cx = 50 + rnd() * 156, cy = 58 + rnd() * 26, r = 26 + rnd() * 26, g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, '#ffffffee'); g.addColorStop(0.6, '#ffffff88'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); }
  return textureOf(c);
}

/** A roof with four slopes and a ridge, over a square of half-width `w`. */
function hipRoof(w: number, high: number, ridge: number): BufferGeometry {
  const A = [-w, 0, -w], B = [w, 0, -w], C = [w, 0, w], D = [-w, 0, w], R1 = [-ridge, high, 0], R2 = [ridge, high, 0];
  const long = Math.hypot(w, high) / 1.5, short = Math.hypot(w - ridge, high) / 1.5, u = (v: number) => v / 1.5;
  const pos: number[] = [], uv: number[] = [];
  const tri = (p: number[][], t: number[][]) => { for (const q of p) pos.push(...q); for (const q of t) uv.push(...q); };
  tri([D, C, R2], [[u(-w), 0], [u(w), 0], [u(ridge), long]]); tri([D, R2, R1], [[u(-w), 0], [u(ridge), long], [u(-ridge), long]]);
  tri([B, A, R1], [[u(-w), 0], [u(w), 0], [u(ridge), long]]); tri([B, R1, R2], [[u(-w), 0], [u(ridge), long], [u(-ridge), long]]);
  tri([C, B, R2], [[u(-w), 0], [u(w), 0], [0, short]]); tri([A, D, R1], [[u(-w), 0], [u(w), 0], [0, short]]);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals();
  return g;
}

export interface Village {
  ground: Mesh; leaves: InstancedMesh; signs: Mesh;
  /** The doors in the order of `leaves`, and the doors in the order of the signs' quads. */
  doors: Door[]; signed: Door[];
  /** What moves by itself: smoke, the windmill, clouds, ducks. `clock` in seconds. */
  tick(clock: number): void;
}

export function buildVillage(scene: Scene, city: City, icons: Map<string, CanvasImageSource>, hand: boolean): Village {
  scene.fog = new Fog(HAZE, city.edge * 1.3, city.edge * 2 + 620);
  scene.add(new HemisphereLight('#eaf6ff', '#7c9460', 2.05));
  const sun = new DirectionalLight('#fff1d2', 1.75); sun.position.set(-80, 110, -60); scene.add(sun);
  const glow = glowTexture(), flat = new Object3D(), tint = new Color(), rnd = dice(5);
  const lambert = (colour: string, more: object = {}) => new MeshLambertMaterial({ color: colour, ...more });
  const put = (mesh: InstancedMesh, i: number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, colour?: string | Color) => {
    flat.position.set(x, y, z); flat.rotation.set(0, ry, 0); flat.scale.set(sx, sy, sz); flat.updateMatrix(); mesh.setMatrixAt(i, flat.matrix); if (colour) mesh.setColorAt(i, tint.set(colour));
  };
  const add = (to: Group | Scene, g: BufferGeometry, m: Material | Material[], x: number, y: number, z: number, ry = 0) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; to.add(o); return o; };

  // ---------- sky, sun, clouds, mountains ----------
  {
    const [c, x] = canvasOf(4, 256), g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#2f7fc9'); g.addColorStop(0.3, '#6fb0e0'); g.addColorStop(0.47, '#cfe8f2'); g.addColorStop(0.5, HAZE); g.addColorStop(1, HAZE);
    x.fillStyle = g; x.fillRect(0, 0, 4, 256);
    scene.add(new Mesh(new SphereGeometry(1500, 24, 16), new MeshBasicMaterial({ map: textureOf(c), side: BackSide, fog: false, depthWrite: false })));
    const disc = new Sprite(new SpriteMaterial({ map: glow, color: '#fff4cf', fog: false, depthWrite: false, blending: AdditiveBlending })); disc.position.set(-640, 700, -480); disc.scale.setScalar(520); scene.add(disc);
    const range = new Mesh(new CylinderGeometry(1250, 1250, 300, 48, 1, true), new MeshBasicMaterial({ map: mountainTexture(), side: BackSide, fog: false, transparent: true, depthWrite: false })); range.position.y = 118; scene.add(range);
  }
  const clouds = new Group(); scene.add(clouds);
  { const map = cloudTexture(); for (let i = 0; i < 18; i++) { const a = rnd() * 7, r = 420 + rnd() * 620, s = new Sprite(new SpriteMaterial({ map, fog: false, depthWrite: false, opacity: 0.85 + rnd() * 0.15 })); s.position.set(Math.sin(a) * r, 230 + rnd() * 240, Math.cos(a) * r); const w = 230 + rnd() * 260; s.scale.set(w, w * 0.42, 1); clouds.add(s); } }

  // ---------- ground ----------
  const half = city.edge + 8;
  const ground = new Mesh(new PlaneGeometry(half * 2, half * 2), new MeshBasicMaterial({ map: groundTexture(city, half, hand ? 2048 : 4096) }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const meadow = new Mesh(new CircleGeometry(1500, 48), new MeshBasicMaterial({ color: GRASS })); meadow.rotation.x = -Math.PI / 2; meadow.position.y = -0.06; scene.add(meadow);

  // ---------- houses ----------
  const tiles = roofTexture(), timber = lambert(WOOD), brick = lambert('#9c5a44'), stone = lambert('#b9b4aa'), smokes: { s: Sprite; x: number; y: number; z: number; at: number }[] = [];
  const smokeMap = glow;
  /** A box whose four walls show `map` once every `wide` metres, counted from the middle of each wall. */
  const walls = (s: number, h: number, map: Texture, wide: number, top: Material) => {
    const g = new BoxGeometry(s, h, s), uv = g.getAttribute('uv') as BufferAttribute;
    // The box's faces come as +x, -x, +y, -y, +z, -z, four corners each.
    for (let i = 0; i < 24; i++) if (i < 8 || i >= 16) uv.setX(i, (uv.getX(i) - 0.5) * s / wide + 0.5);
    const wall = lambert('#ffffff', { map });
    return new Mesh(g, [wall, wall, top, top, wall, wall]);
  };
  city.buildings.forEach((b: Building, i) => {
    const g = new Group(), colour = FOLDER_COLOURS[i % FOLDER_COLOURS.length], s = b.s, up = s + 0.5, high = b.h - GROUND - UPPER;
    g.position.set(b.x, 0, b.z); g.rotation.y = b.a;
    const low = walls(s, GROUND, groundWall(colour, 31 + i), TILE, timber); low.position.y = GROUND / 2; g.add(low);
    add(g, new BoxGeometry(up + 0.2, 0.3, up + 0.2), timber, 0, GROUND + 0.05, 0);
    const top = walls(up, UPPER, upperWall(colour, 61 + i), TILE * 2, timber); top.position.y = GROUND + UPPER / 2 + 0.1; g.add(top);
    for (const [cx, cz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { add(g, new BoxGeometry(0.36, GROUND, 0.36), timber, cx * s / 2, GROUND / 2, cz * s / 2); add(g, new BoxGeometry(0.3, UPPER, 0.3), timber, cx * up / 2, GROUND + UPPER / 2 + 0.1, cz * up / 2); }
    const roofColour = ROOFS[i % ROOFS.length], roof = lambert(roofColour, { map: tiles, side: DoubleSide });
    add(g, hipRoof(up / 2 + 1, high, s * 0.24), roof, 0, GROUND + UPPER + 0.1, 0);
    add(g, new BoxGeometry(s * 0.48 + 0.5, 0.28, 0.42), lambert(new Color(roofColour).multiplyScalar(0.72).getStyle()), 0, GROUND + UPPER + 0.1 + high, 0);
    // A chimney with smoke; the largest houses have two, and a little tower with a vane on the ridge.
    const stacks = s > 24 ? [[-s * 0.2, s * 0.14], [s * 0.2, -s * 0.14]] : [[s * 0.17, -s * 0.13]];
    for (const [cx, cz] of stacks) {
      const y = GROUND + UPPER + high * 0.78;
      add(g, new BoxGeometry(1, high * 0.9, 1), brick, cx, y, cz); add(g, new BoxGeometry(1.25, 0.22, 1.25), stone, cx, y + high * 0.45 + 0.1, cz);
      const c = Math.cos(b.a), sn = Math.sin(b.a), wx = b.x + cx * c + cz * sn, wz = b.z - cx * sn + cz * c;
      for (let k = 0; k < 4; k++) { const p = new Sprite(new SpriteMaterial({ map: smokeMap, color: '#f4f4f0', transparent: true, depthWrite: false })); scene.add(p); smokes.push({ s: p, x: wx, y: y + high * 0.45 + 0.4, z: wz, at: k / 4 + i * 0.13 }); }
    }
    if (s > 24) {
      const y = GROUND + UPPER + 0.1 + high;
      add(g, new BoxGeometry(2.6, 2.4, 2.6), lambert(PLASTER), 0, y + 1, 0); add(g, new ConeGeometry(2.5, 2.6, 4).rotateY(Math.PI / 4), roof, 0, y + 3.5, 0);
      add(g, new CylinderGeometry(0.04, 0.04, 1.6, 5), timber, 0, y + 5.4, 0); add(g, new BoxGeometry(1, 0.34, 0.04), lambert(colour), 0.3, y + 5.9, 0);
    }
    // Its name on a painted board on all four sides, under the eaves.
    const w = Math.min(s - 4, 9.6), board = new MeshBasicMaterial({ map: nameTexture(b.folder.name, colour), transparent: true, alphaTest: 0.4 });
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; add(g, new PlaneGeometry(w, w / 4), board, Math.sin(a) * (up / 2 + 0.08), GROUND + UPPER / 2 + 0.15, Math.cos(a) * (up / 2 + 0.08), a); }
    scene.add(g);
  });

  // ---------- doors and their signs ----------
  const doors = allDoors(city).filter((d) => d !== city.gate);
  const leaves = new InstancedMesh(new PlaneGeometry(DOOR_W, DOOR_H), new MeshBasicMaterial({ map: doorTexture() }), Math.max(1, doors.length));
  const steps = new InstancedMesh(new BoxGeometry(DOOR_W + 0.5, 0.16, 0.7), stone, Math.max(1, doors.length));
  leaves.count = steps.count = doors.length;
  doors.forEach((d, i) => {
    put(leaves, i, d.x + Math.sin(d.a) * 0.05, DOOR_H / 2, d.z + Math.cos(d.a) * 0.05, 1, 1, 1, d.a, tint.set(d.app.colour).lerp(new Color('#ffffff'), 0.12));
    put(steps, i, d.x + Math.sin(d.a) * 0.3, 0.08, d.z + Math.cos(d.a) * 0.3, 1, 1, 1, d.a);
  });
  scene.add(leaves, steps);
  // All signs are one picture and one shape. A quad's number is its door's, for a click on the sign.
  const CW = 512, CH = 128, COLS = 4, signed: Door[] = [...doors, city.gate, city.gate], rows = Math.ceil(signed.length / COLS);
  const AH = Math.max(256, 2 ** Math.ceil(Math.log2(rows * CH))), [atlas, ax] = canvasOf(CW * COLS, AH);
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  signed.forEach((d, i) => {
    const col = i % COLS, row = Math.floor(i / COLS), gate = d === city.gate, back = gate && i === signed.length - 1;
    drawSign(ax, col * CW, row * CH, CW, CH, d.app.name, d.app.colour, icons.get(d.app.id));
    const a = back ? d.a + Math.PI : d.a, w = gate ? 4.2 : 3.7, h = w / 4, y = gate ? 5.35 : DOOR_H + 0.16 + h / 2, off = gate ? 0.72 : 0.12;
    const cx = d.x + Math.sin(a) * off, cz = d.z + Math.cos(a) * off, tx = Math.cos(a) * w / 2, tz = -Math.sin(a) * w / 2, n = pos.length / 3;
    pos.push(cx - tx, y - h / 2, cz - tz, cx + tx, y - h / 2, cz + tz, cx + tx, y + h / 2, cz + tz, cx - tx, y + h / 2, cz - tz);
    const u0 = col / COLS, u1 = (col + 1) / COLS, v1 = 1 - row * CH / AH, v0 = 1 - (row + 1) * CH / AH;
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  const signGeo = new BufferGeometry(); signGeo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); signGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); signGeo.setIndex(idx);
  const signs = new Mesh(signGeo, new MeshBasicMaterial({ map: textureOf(atlas), transparent: true, alphaTest: 0.05 })); scene.add(signs);

  // ---------- the gate ----------
  {
    const ice = lambert('#e3f5f8', { emissive: '#2b7f90', emissiveIntensity: 0.25 });
    for (const x of [-POST, POST]) add(scene, new CylinderGeometry(POST_R * 0.62, POST_R, 6.2, 6), ice, x, 3.1, 0);
    add(scene, new BoxGeometry(POST * 2 + 2.2, 0.8, 1.3), ice, 0, 6.5, 0);
    // A gable of snow over it, as on the picture of the gate.
    add(scene, new CylinderGeometry(0.01, POST + 1.6, 2.4, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.28), lambert('#ffffff', { emissive: '#8fb3bd', emissiveIntensity: 0.3 }), 0, 8.1, 0);
    add(scene, new PlaneGeometry(POST * 2 - POST_R * 1.4, 5.9), new MeshBasicMaterial({ color: '#ffb15f', transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false }), 0, 3, 0);
  }

  // ---------- what stands about ----------
  const count = (kind: string) => city.things.filter((t) => t.kind === kind).length;
  const farTrees = hand ? 120 : 230, nTrees = count('tree') + farTrees;
  const trunks = new InstancedMesh(new CylinderGeometry(0.17, 0.27, 2.4, 6).translate(0, 1.2, 0), lambert('#7a5636'), nTrees);
  const crowns = new InstancedMesh(new SphereGeometry(1, 7, 5), lambert('#ffffff', { flatShading: true }), nTrees * 3);
  const GREENS = ['#4f9a3c', '#5fae45', '#3f8a3a', '#6cb84c', '#4a9440', '#78bd55'], BLOOM = ['#f7b7cf', '#fff1f5', '#f0a13c', '#d9d04a'];
  let tree = 0;
  const plant = (x: number, z: number, a: number, big: number) => {
    const special = Math.floor(a * 7.3) % 7 === 0, base = special ? BLOOM[Math.floor(a * 3.1) % BLOOM.length] : GREENS[Math.floor(a * 5.7) % GREENS.length];
    put(trunks, tree, x, 0, z, big, big, big, a);
    [[0, 3.5, 0, 1.55], [0.85, 2.9, 0.3, 1.15], [-0.7, 3.0, -0.5, 1.2]].forEach(([ox, oy, oz, r], k) => {
      const c = Math.cos(a), sn = Math.sin(a);
      put(crowns, tree * 3 + k, x + (ox * c + oz * sn) * big, oy * big, z + (-ox * sn + oz * c) * big, r * big, r * big * 0.92, r * big, a + k, tint.set(base).multiplyScalar(k === 0 ? 1 : 0.88 + k * 0.04));
    });
    tree++;
  };
  const lampN = count('lamp'), poles = new InstancedMesh(new CylinderGeometry(0.07, 0.11, 3.5, 6).translate(0, 1.75, 0), lambert('#3c3a36'), Math.max(1, lampN)), lights = new InstancedMesh(new BoxGeometry(0.42, 0.56, 0.42), new MeshBasicMaterial({ color: '#ffe2a0' }), Math.max(1, lampN)), hoods = new InstancedMesh(new ConeGeometry(0.42, 0.34, 4).rotateY(Math.PI / 4), lambert('#3c3a36'), Math.max(1, lampN));
  let lamp = 0;
  const plank = lambert('#9a6b42'), hay = lambert('#e3c35a');
  for (const t of city.things) {
    if (t.kind === 'tree') plant(t.x, t.z, t.a, 0.9 + (Math.floor(t.a * 3.3) % 5) * 0.07);
    else if (t.kind === 'lamp') { put(poles, lamp, t.x, 0, t.z); put(lights, lamp, t.x, 3.75, t.z); put(hoods, lamp, t.x, 4.2, t.z); lamp++; }
    else {
      const g = new Group(); g.position.set(t.x, 0, t.z); g.rotation.y = t.a; scene.add(g);
      if (t.kind === 'bench') {
        add(g, new BoxGeometry(1.7, 0.09, 0.5), plank, 0, 0.5, 0); add(g, new BoxGeometry(1.7, 0.5, 0.08), plank, 0, 0.9, -0.24);
        for (const sx of [-0.7, 0.7]) add(g, new BoxGeometry(0.09, 0.5, 0.46), timber, sx, 0.25, 0);
      } else if (t.kind === 'well') {
        add(g, new CylinderGeometry(1.1, 1.2, 1, 14, 1, true), lambert('#a7a39b', { side: DoubleSide }), 0, 0.5, 0); add(g, new CylinderGeometry(1.18, 1.18, 0.14, 14), stone, 0, 1.02, 0).scale.set(1, 1, 1);
        add(g, new CircleGeometry(1.02, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2f6f8f' }), 0, 0.7, 0);
        for (const sx of [-1, 1]) add(g, new BoxGeometry(0.16, 2.5, 0.16), timber, sx, 1.25, 0);
        add(g, new CylinderGeometry(0.09, 0.09, 2.1, 6).rotateZ(Math.PI / 2), timber, 0, 2.05, 0); add(g, new ConeGeometry(1.75, 1, 4).rotateY(Math.PI / 4), lambert(ROOFS[0], { map: tiles }), 0, 3, 0);
        add(g, new CylinderGeometry(0.2, 0.16, 0.34, 8), plank, 0.25, 1.35, 0); add(g, new CylinderGeometry(0.012, 0.012, 0.6, 4), timber, 0.25, 1.75, 0);
      } else {
        // A hand cart with hay and pumpkins.
        add(g, new BoxGeometry(2.2, 0.5, 1.2), plank, 0, 0.95, 0); add(g, new SphereGeometry(0.75, 8, 6).scale(1.25, 0.6, 0.75), hay, -0.2, 1.3, 0);
        for (const sz of [-0.68, 0.68]) add(g, new CylinderGeometry(0.55, 0.55, 0.1, 12).rotateX(Math.PI / 2), timber, -0.25, 0.55, sz);
        for (const sz of [-0.5, 0.5]) add(g, new BoxGeometry(1.5, 0.07, 0.07), timber, 1.7, 0.85, sz).rotation.z = -0.22;
        for (const [px, pz, r] of [[0.75, 0.25, 0.26], [0.7, -0.3, 0.22], [1.6, 1.2, 0.3]]) add(g, new SphereGeometry(r, 8, 6).scale(1, 0.8, 1), lambert('#e8892b'), px, pz > 1 ? r * 0.8 : 1.32, pz > 1 ? 0.9 : pz);
      }
    }
  }
  scene.add(poles, lights, hoods);

  // ---------- beyond the fence ----------
  const R = city.edge + 0.9;
  {
    const n = Math.round(2 * Math.PI * R / 2.4), posts = new InstancedMesh(new BoxGeometry(0.15, 1.15, 0.15).translate(0, 0.575, 0), lambert('#b08a5c'), n), rails = new InstancedMesh(new BoxGeometry(1, 0.09, 0.05), lambert('#c29a68'), n * 2), seg = 2 * R * Math.sin(Math.PI / n);
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n, m = a + Math.PI / n;
      put(posts, i, Math.sin(a) * R, 0, Math.cos(a) * R, 1, 1, 1, a);
      for (const [k, y] of [[0, 0.5], [1, 0.92]]) put(rails, i * 2 + k, Math.sin(m) * R * Math.cos(Math.PI / n), y, Math.cos(m) * R * Math.cos(Math.PI / n), seg, 1, 1, m);
    }
    scene.add(posts, rails);
  }
  // Fields, cottages, haystacks and trees as far as one sees; hills behind them.
  const pondA = 2.2, millA = -0.9, pondR = R + 17, millR = R + 24;
  {
    const fields = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff' }), 22), FIELD = ['#e6cf6a', '#a9d36b', '#c9a877', '#b7a3df', '#d8e07a', '#8fc46a'];
    for (let i = 0; i < 22; i++) { const a = rnd() * 7, r = R + 45 + rnd() * 330; put(fields, i, Math.sin(a) * r, 0.02 + i * 0.002, Math.cos(a) * r, 40 + rnd() * 60, 1, 30 + rnd() * 50, rnd() * 3, FIELD[i % FIELD.length]); }
    const homes = 24, cots = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lambert('#ffffff'), homes), caps = new InstancedMesh(new ConeGeometry(0.82, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), lambert('#ffffff'), homes);
    for (let i = 0; i < homes; i++) { const a = rnd() * 7, r = R + 30 + rnd() * 260, s = 6 + rnd() * 5, ry = rnd() * 3; const x = Math.sin(a) * r, z = Math.cos(a) * r; put(cots, i, x, 0, z, s, 3.6, s, ry, PLASTER); put(caps, i, x, 3.6, z, s, 3 + rnd() * 1.5, s, ry, ROOFS[i % ROOFS.length]); }
    const stacks = new InstancedMesh(new SphereGeometry(1, 8, 6), hay, 16);
    for (let i = 0; i < 16; i++) { const a = rnd() * 7, r = R + 6 + rnd() * 60; put(stacks, i, Math.sin(a) * r, 0.5, Math.cos(a) * r, 1.6, 1.5, 1.6); }
    for (let i = 0; i < farTrees; i++) {
      const a = rnd() * 7, r = R + 3 + rnd() * rnd() * 330, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.hypot(x - Math.sin(pondA) * pondR, z - Math.cos(pondA) * pondR) < 15 || Math.hypot(x - Math.sin(millA) * millR, z - Math.cos(millA) * millR) < 9) { plant(Math.sin(a) * (r + 40), Math.cos(a) * (r + 40), a * 9, 1.1); continue; }
      plant(x, z, a * 9 + i, 0.95 + rnd() * 0.75);
    }
    const hills = new InstancedMesh(new SphereGeometry(1, 16, 8), lambert('#ffffff'), 14);
    for (let i = 0; i < 14; i++) { const a = i * 0.449 + rnd() * 0.2, r = R + 330 + rnd() * 260, s = 130 + rnd() * 130; put(hills, i, Math.sin(a) * r, -8, Math.cos(a) * r, s, s * (0.2 + rnd() * 0.16), s, 0, ['#7fb35a', '#8cbf63', '#74a955'][i % 3]); }
    scene.add(fields, cots, caps, stacks, hills);
  }
  trunks.count = tree; crowns.count = tree * 3; scene.add(trunks, crowns);
  // The pond with its ducks.
  const ducks: Group[] = [], px = Math.sin(pondA) * pondR, pz = Math.cos(pondA) * pondR;
  {
    const sand = add(scene, new CircleGeometry(10.4, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#d8c79a' }), px, 0.03, pz); sand.scale.set(1.35, 1, 1);
    const water = add(scene, new CircleGeometry(9.6, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#63b4d8' }), px, 0.05, pz); water.scale.set(1.35, 1, 1);
    const white = lambert('#ffffff'), beak = lambert('#f0932b');
    for (let i = 0; i < 4; i++) { const d = new Group(); add(d, new SphereGeometry(0.34, 8, 6).scale(1, 0.7, 1.5), white, 0, 0.2, 0); add(d, new SphereGeometry(0.19, 8, 6), white, 0, 0.52, 0.36); add(d, new ConeGeometry(0.07, 0.2, 5).rotateX(Math.PI / 2), beak, 0, 0.5, 0.6); scene.add(d); ducks.push(d); }
  }
  // The windmill.
  const sails = new Group();
  {
    const mx = Math.sin(millA) * millR, mz = Math.cos(millA) * millR, face = Math.atan2(-mx, -mz), g = new Group(); g.position.set(mx, 0, mz); g.rotation.y = face; scene.add(g);
    add(g, new CylinderGeometry(2.3, 3.6, 12, 8), lambert('#f1e7d2'), 0, 6, 0); add(g, new ConeGeometry(2.9, 3.2, 8), lambert(ROOFS[4]), 0, 13.6, 0);
    add(g, new PlaneGeometry(1.3, 2.4), new MeshBasicMaterial({ color: '#6b4a31' }), 0, 1.2, 3.5).rotation.x = -0.12;
    sails.position.set(0, 11.2, 3.1); g.add(sails);
    add(sails, new CylinderGeometry(0.3, 0.3, 0.8, 8).rotateX(Math.PI / 2), timber, 0, 0, 0);
    for (let k = 0; k < 4; k++) { const arm = new Group(); arm.rotation.z = k * Math.PI / 2; sails.add(arm); add(arm, new BoxGeometry(0.16, 8.6, 0.12), timber, 0, 4.3, 0); add(arm, new BoxGeometry(1.5, 6.2, 0.05), lambert('#fbf6ea', { side: DoubleSide }), 0.83, 5.3, 0); }
  }

  return {
    ground, leaves, signs, doors, signed,
    tick(clock) {
      sails.rotation.z = -clock * 0.5; clouds.rotation.y = clock * 0.004;
      for (const p of smokes) {
        const t = (clock * 0.16 + p.at) % 1, s = 0.7 + t * 2.6;
        p.s.position.set(p.x + t * t * 2.6, p.y + t * 5.5, p.z + t * 1.1); p.s.scale.set(s, s, 1); (p.s.material as SpriteMaterial).opacity = 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.8;
      }
      ducks.forEach((d, i) => { const a = clock * 0.14 * (i % 2 ? 1 : -1) + i * 1.7, r = 3 + i * 1.5; d.position.set(px + Math.sin(a) * r * 1.3, 0.05, pz + Math.cos(a) * r); d.rotation.y = a + (i % 2 ? Math.PI / 2 : -Math.PI / 2); });
    },
  };
}
