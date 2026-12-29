// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BackSide, Box3, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Object3D, OrthographicCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShaderMaterial, SphereGeometry, Vector3, EdgesGeometry, WebGLRenderTarget, type Material, type Texture, type WebGLRenderer } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELLS, KINDS, LEVELS, SIDE, cellOf, floorCell, inside, isFloor, lay, lookAt, placeOf, refuses, second, taken, type House, type Piece } from '../../lib/city/house';
import { GREAT_TREE, KIND_EDGE, KIND_GROWN, KIND_RETURN, POND, fromPlot, kindHigh, nearKindReturn, plotAt, plots, routeKind, settleKind, toPlot, type KindGrowth, type Plot } from '../../lib/city/kind';
import { lathe } from './houses';
import { CEILING, buildPieces, free, stuffsOf } from './pieces';
import { joined, painted } from './planet';
import { makePortal } from './portal';
import type { Surfaces } from './surfaces';
import { SUN, canvasOf, dice, rounded, textureOf } from './village';
import type { World } from './world';

/**
 * The kind planet (lib/city/kind.ts) as one sees it: a clear morning over a meadow, two pale moons and a rainbow,
 * islands that float in the sky, a great old tree with lights in it, round creatures that hop, and the houses people
 * have built. Fetched when somebody steps through the kind portal and not before.
 *
 * It draws what it is told: which plot has a house, what it is made of and whose name stands on its board. Asking the
 * server and saving is done by lib/city/houses.ts, the buttons are ui/city/KindPanel.tsx.
 */
export interface Tool { /** `lay`: many of a kind with two presses, a row or the walls of a room. */ mode: 'put' | 'lay' | 'take' | 'turn' | 'paint'; kind: number; turn: number; colour: number }
export interface KindWorld extends World {
  /** A plot is taken: whose name stands on its board ('' for none), and its house once that is known. */
  show(n: number, name: string, house: House | null): void;
  /** Free again. */
  clear(n: number): void;
  /** Taken plots near enough to be seen whose house is not known yet, the nearest first. */
  wanted(): number[];
  /** The plot one stands on or beside, with whether it is taken; told whenever it changes. */
  onPlot(l: (at: { n: number; taken: boolean } | null) => void): void;
  /** Building on this plot begins with this house, or ends (null). `changed`: after every piece; `said`: why something can't be done. */
  build(n: number, house: House | null, changed?: (h: House) => void, said?: (why: string) => void, begun?: () => void): void;
  tool: Tool;
  /** Look into the house from above while building. */
  open: boolean;
  undo(): boolean;
  /** Where one stands to look at a plot from the front. */
  front(n: number): [number, number];
  /** Its middle. */
  middle(n: number): { x: number; z: number };
  /** A small picture of every kind of piece, in the order of KINDS, for the buttons. Drawn a few at a time. */
  pictures(): Promise<string[]>;
  /** The plot near which it must not be told where I stand, because my house there shows no name and a nameless figure beside it would be its owner; -1: anywhere, as long as that is not known; 0: nowhere. */
  hush: number;
  readonly secret: boolean;
}
const AIR = '#cfe9f2', MORNING = new Vector3(-0.42, 0.62, -0.66).normalize();

function sky(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: MORNING }, air: { value: new Color(AIR) }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun, air; uniform float t;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float cloud(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03 + 3.1) * 0.26 + noise(p * 4.1 + 7.7) * 0.14 + noise(p * 8.3 + 1.7) * 0.07 + noise(p * 16.9) * 0.03; }
      void moon(inout vec3 k, vec3 v, vec3 at, float size, vec3 hue) {
        float a = acos(clamp(dot(v, at), -1.0, 1.0)) / size; if (a > 1.04) return;
        vec3 u = normalize(cross(vec3(0, 1, 0), at)), w = cross(at, u); vec2 p = vec2(dot(v, u), dot(v, w)) / size;
        float lit = smoothstep(-0.7, 0.6, dot(vec3(p, sqrt(max(0.0, 1.0 - a * a))), normalize(vec3(-0.5, 0.55, 0.5)))); vec3 m = hue * (0.9 + 0.14 * noise(p * 5.0 + size * 40.0) - 0.1 * smoothstep(0.6, 0.8, noise(p * 3.0 + 9.0)));
        k = mix(k, mix(k, m, 0.35 + 0.5 * lit), smoothstep(1.03, 0.98, a));
      }
      void main() {
        vec3 v = normalize(d); float h = max(v.y, 0.0), s = max(dot(v, sun), 0.0);
        vec3 k = mix(air, vec3(0.42, 0.71, 0.90), smoothstep(0.0, 0.28, h)); k = mix(k, vec3(0.17, 0.42, 0.74), smoothstep(0.2, 0.95, h));
        k += vec3(1.0, 0.72, 0.42) * pow(s, 7.0) * 0.16 + vec3(1.0, 0.9, 0.7) * pow(s, 60.0) * 0.4 + vec3(1.0, 0.96, 0.85) * smoothstep(0.9990, 0.9994, s) * 2.0;
        moon(k, v, normalize(vec3(0.62, 0.42, -0.66)), 0.135, vec3(1.0, 0.90, 0.86)); moon(k, v, normalize(vec3(0.36, 0.62, -0.70)), 0.05, vec3(0.86, 0.95, 1.0));
        // A rainbow, faint, over the hills on the right.
        float r = acos(clamp(dot(v, normalize(vec3(0.9, -0.2, -0.15))), -1.0, 1.0)), b = (r - 0.70) / 0.075; if (b > 0.0 && b < 1.0) { vec3 q = clamp(abs(mod((1.0 - b) * 0.78 * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); k = mix(k, q * 0.7 + 0.35, 0.34 * sin(b * 3.1416) * smoothstep(0.0, 0.1, v.y)); }
        if (v.y > 0.0) { vec2 p = v.xz / (v.y + 0.16); float w = cloud(p * 1.25 + t * 0.006), e = cloud(p * 1.25 + t * 0.006 + sun.xz * 0.16); float c = smoothstep(0.50, 0.72, w) * smoothstep(0.02, 0.16, h); k = mix(k, mix(vec3(0.82, 0.87, 0.95), vec3(1.04, 1.02, 0.98), clamp(0.6 + (w - e) * 4.0, 0.0, 1.0)), c * 0.9); }
        gl_FragColor = vec4(k, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
/** An island that floats: rock below, grass on top. */
function island(rnd: () => number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, 4).deleteAttribute('uv').deleteAttribute('normal')), p = g.getAttribute('position') as BufferAttribute, k = rnd() * 9, c = new Color(), rock = new Color('#e0c8b4'), dark = new Color('#b9a0a8'), grass = new Color('#86bf5a');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.16 * Math.sin(x * 4 + k) * Math.cos(z * 3.4 - k) + 0.08 * Math.sin(z * 9 + x * 7 + k); if (y > 0) p.setXYZ(i, x * n, y * 0.13 + 0.03 * Math.sin(x * 6 + k), z * n); else { const m = 1 + 0.3 * Math.sin(x * 9 + k) * Math.cos(z * 8 - k); p.setXYZ(i, x * n, y * 0.62 * m - 0.28 * Math.max(0, 1 - Math.hypot(x, z) * 1.3), z * n); } }
  g.computeVertexNormals(); return painted(g, (_x, y) => (y > 0.0 ? c.copy(grass) : c.copy(rock).lerp(dark, Math.min(1, -y * 1.1))));
}

export function makeKind(look: Surfaces, glow: Texture, renderer: WebGLRenderer): KindWorld {
  const { light } = look, scene = new Scene(), rnd = dice(23), flat = new Object3D(), tint = new Color();
  scene.fog = new Fog(AIR, light ? 40 : 60, light ? 210 : 330);
  const sun = new DirectionalLight('#fff0d2', light ? 2.6 : 3.7), FAR = light ? 34 : 52;
  scene.add(sun, sun.target); sun.castShadow = true;
  { const c = sun.shadow.camera; c.left = c.bottom = -FAR; c.right = c.top = FAR; c.near = 20; c.far = 260; sun.shadow.mapSize.setScalar(light ? 1024 : 2560); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3; }
  scene.add(new HemisphereLight('#d8ecff', '#a8a070', light ? 2.1 : 0.9));
  const heaven = sky(), dome = new Mesh(new SphereGeometry(1400, 48, 32), heaven); dome.renderOrder = -9; dome.frustumCulled = false; scene.add(dome);
  if (!light) { const s = new Scene(), f = new Mesh(new CircleGeometry(900, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#8c9a5c' })); f.position.y = -20; s.add(new Mesh(dome.geometry, heaven), f); const made = new PMREMGenerator(renderer); scene.environment = made.fromScene(s, 0.02, 1, 2000).texture; scene.environmentIntensity = 0.75; made.dispose(); f.geometry.dispose(); (f.material as Material).dispose(); }

  // ---------- the ground ----------
  const n = light ? 150 : 300, size = 2 * (KIND_EDGE + 110), turf = new PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  { const p = turf.getAttribute('position') as BufferAttribute, uv = turf.getAttribute('uv') as BufferAttribute, spring = new Color('#b4dc6a'), deep = new Color('#86c65c'), gold = new Color('#dfe07a'), way = new Color('#f0dcae'), c = new Color();
    for (let i = 0; i < p.count; i++) { let x = p.getX(i) / (size / 2), z = p.getZ(i) / (size / 2); x = x * (0.72 + 0.28 * x * x) * size / 2; z = z * (0.72 + 0.28 * z * z) * size / 2; p.setXYZ(i, x, kindHigh(x, z), z); const d = Math.hypot(x, z), far = d > KIND_EDGE ? (KIND_EDGE + (d - KIND_EDGE) * 0.3) / d : 1; uv.setXY(i, x * far / 4.2, z * far / 4.2); }
    turf.computeVertexNormals();
    painted(turf, (x, _y, z) => { const a = 0.5 + 0.5 * Math.sin(x * 0.07 + Math.sin(z * 0.05) * 2), b = 0.5 + 0.5 * Math.sin(z * 0.11 - x * 0.04 + 2); c.copy(spring).lerp(deep, a * 0.8).lerp(gold, b * b * 0.35); const on = plotAt(x, z), by = plotAt(x, z, 2.4); if (by && !on) c.lerp(way, 0.6); if (Math.hypot(x, z) < 6) c.lerp(way, 0.55); return c; }); }
  const ground = new Mesh(turf, look.solid('grass', { map: look.grey('grass'), color: new Color(1.4, 1.4, 1.4), roughness: 1, envMapIntensity: 0.6 })); ground.receiveShadow = true; scene.add(ground);

  const put = (m: InstancedMesh, i: number, x: number, y: number, z: number, s: number, ry: number, colour?: string | Color, sy = s) => { flat.position.set(x, y, z); flat.rotation.set(0, ry, 0); flat.scale.set(s, sy, s); flat.updateMatrix(); m.setMatrixAt(i, flat.matrix); if (colour) m.setColorAt(i, tint.set(colour as Color)); };
  const many = (g: BufferGeometry, m: Material, count: number, casts = true) => { const o = new InstancedMesh(g, m, Math.max(1, count)); o.count = count; o.castShadow = casts; o.receiveShadow = true; scene.add(o); return o; };
  const plain = look.solid(null, { roughness: 0.7 }), both = look.solid(null, { roughness: 0.8, side: DoubleSide });

  // ---------- the pond ----------
  const lake = new ShaderMaterial({
    transparent: true, uniforms: { t: { value: 0 }, sun: { value: MORNING } },
    vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float t; uniform vec3 sun;
      void main() { vec2 p = w.xz - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)}); float r = length(p) / ${POND.r.toFixed(1)};
        vec3 n = normalize(vec3(0.05 * sin(p.x * 2.7 + t * 1.1 + sin(p.y * 1.7)) + 0.03 * sin(p.y * 5.1 - t * 1.6), 1.0, 0.05 * cos(p.y * 2.3 - t * 0.9 + sin(p.x * 1.9)) + 0.03 * sin(p.x * 4.7 + t)));
        vec3 v = normalize(cameraPosition - w); float f = pow(1.0 - max(dot(n, v), 0.0), 3.0), s = pow(max(dot(reflect(-v, n), sun), 0.0), 90.0);
        vec3 k = mix(vec3(0.16, 0.55, 0.60), vec3(0.45, 0.80, 0.72), smoothstep(0.5, 1.0, r)); k = mix(k, vec3(0.72, 0.88, 0.97), 0.15 + f * 0.75) + vec3(1.3, 1.2, 1.0) * s;
        gl_FragColor = vec4(k, 0.9 * smoothstep(1.06, 0.98, r));
        #include <colorspace_fragment>
      }` });
  const pool = new Mesh(new CircleGeometry(POND.r * 1.08, 48).rotateX(-Math.PI / 2), lake); pool.position.set(POND.x, -0.12, POND.z); scene.add(pool);
  { const l = Array.from({ length: 34 }, (_, i) => ({ a: i / 34 * 6.283 + rnd() * 0.08, s: 0.28 + rnd() * 0.3 })), stones = many(painted(new IcosahedronGeometry(1, 1), () => tint.set('#d8cfc2')), look.solid('plaster', { roughness: 0.9 }), l.length); l.forEach((s, i) => put(stones, i, POND.x + Math.sin(s.a) * (POND.r + 0.25), -0.02, POND.z + Math.cos(s.a) * (POND.r + 0.25), s.s, s.a * 7, undefined, s.s * 0.6)); }

  // ---------- trees and what else grows ----------
  const of = (k: KindGrowth) => KIND_GROWN.filter((g) => g.kind === k), card = (name: 'leaf' | 'blossom') => look.solid(null, { map: look.picture(name), side: DoubleSide, alphaTest: 0.36, roughness: 0.9, envMapIntensity: 0.8, vertexColors: false }), wood = look.solid('bark', { vertexColors: false }), GREENS = [[1.25, 1.35, 0.75], [1.45, 1.35, 0.7], [1.1, 1.3, 0.8]].map(([r, g, b]) => new Color(r, g, b)), PINKS = ['#ffffff', '#ffd9ec', '#fff0d8'];
  const grove = (name: string, leaf: Material, l: { x: number; z: number; a: number; s: number }[], hues: (string | Color)[], small: boolean, casts: boolean) => { if (!l.length) return; const shape = look.trees.find((t) => t.name === name && t.light === small)!, a = many(shape.wood, wood, l.length, casts), b = many(shape.leaves, leaf, l.length, casts); l.forEach((t, i) => { const y = kindHigh(t.x, t.z) - 0.05; put(a, i, t.x, y, t.z, t.s, t.a); put(b, i, t.x, y, t.z, t.s, t.a, hues[Math.floor(t.a * 3.1) % hues.length]); }); };
  const green = card('leaf'), pink = card('blossom');
  // By quarters of the meadow, so that what lies behind one's back is left out.
  for (const qx of [-1, 1]) for (const qz of [-1, 1]) { const here = <T extends { x: number; z: number }>(l: T[]) => l.filter((t) => (t.x < 0 ? -1 : 1) === qx && (t.z < 0 ? -1 : 1) === qz); const trees = here(of('tree')), size = (l: typeof trees) => l.map((t) => ({ ...t, s: t.s * 0.72 })); grove('round', green, size(trees.filter((_, i) => i % 2 === 0)), GREENS, true, true); grove('broad', green, size(trees.filter((_, i) => i % 2 === 1)), GREENS, true, true); grove('bloom', pink, size(here(of('blossom'))), PINKS, true, true); }
  { const far = Array.from({ length: light ? 60 : 240 }, () => { const a = rnd() * 6.283, d = KIND_EDGE + 5 + rnd() * 75; return { x: Math.sin(a) * d, z: Math.cos(a) * d, a: a * 9, s: 0.9 + rnd() * 0.7 }; }); grove('round', green, far.filter((_, i) => i % 3), GREENS, true, false); grove('bloom', pink, far.filter((_, i) => i % 3 === 0), PINKS, true, false); }
  // The great tree in the middle, with lights in its crown.
  { const shape = look.trees.find((t) => t.name === 'broad' && t.light === light)!, a = new Mesh(shape.wood, wood), b = new Mesh(shape.leaves, look.solid(null, { map: look.picture('leaf'), side: DoubleSide, alphaTest: 0.36, vertexColors: false, color: new Color(1.35, 1.35, 0.8) })); for (const m of [a, b]) { m.position.set(GREAT_TREE.x, -0.1, GREAT_TREE.z); m.scale.set(2.1, 1.75, 2.1); m.castShadow = m.receiveShadow = true; scene.add(m); }
    const l = Array.from({ length: 13 }, (_, i) => { const t = i * 2.4, r = 2.6 + (i % 4) * 0.8; return [GREAT_TREE.x + Math.sin(t) * r, 3.6 + (i % 3) * 0.75, GREAT_TREE.z + Math.cos(t) * r] as const; }), cords = many(new CylinderGeometry(0.012, 0.012, 1.4, 4).translate(0, 0.8, 0), new MeshBasicMaterial({ color: '#6a5a48' }), l.length, false), balls = many(new SphereGeometry(0.17, 12, 9), new MeshBasicMaterial({ toneMapped: false }), l.length, false); l.forEach(([x, y, z], i) => { put(cords, i, x, y, z, 1, 0); put(balls, i, x, y, z, 1, 0, ['#ffd27a', '#ffb3c8', '#b9ecff', '#d6ffb0'][i % 4], 1.15); }); }
  // Flowers as high as a person, and mushrooms to sit on.
  { const c = new Color(), leaf = new Color('#6fae4e'), petal = (i: number) => { const g = new SphereGeometry(0.34, 9, 6).scale(1, 0.16, 0.52), a = i / 8 * Math.PI * 2; g.translate(0.4, 0, 0).rotateZ(0.42).rotateY(a).translate(0, 1.9, 0); return painted(g, (x, _y, z) => c.set('#ffffff').lerp(new Color('#ffd0a0'), Math.max(0, 0.6 - Math.hypot(x, z)))); };
    const stem = painted(new CylinderGeometry(0.035, 0.055, 1.9, 7).translate(0, 0.95, 0), () => c.copy(leaf)), leaves = [0, 1, 2].map((i) => painted(new SphereGeometry(0.34, 8, 5).scale(1, 0.07, 0.38).translate(0.33, 0, 0).rotateZ(0.6).rotateY(i * 2.2).translate(0, 0.45 + i * 0.32, 0), () => c.copy(leaf))), heart = painted(new SphereGeometry(0.21, 10, 7).scale(1, 0.6, 1).translate(0, 1.96, 0), () => c.set('#ffcf4a'));
    const l = of('flower'), o = many(joined([stem, heart, ...leaves]), plain, l.length), heads = many(joined(Array.from({ length: 8 }, (_, i) => petal(i))), plain, l.length); l.forEach((t, i) => { const y = kindHigh(t.x, t.z); put(o, i, t.x, y, t.z, t.s, t.a); put(heads, i, t.x, y, t.z, t.s, t.a, ['#ff8fb3', '#ffd05c', '#b79cf2', '#ff9f6b', '#8fd0ff'][i % 5]); });
    const caps = of('cap'), top = painted(lathe([[0.18, 0.62], [0.62, 0.5], [0.8, 0.52], [0.76, 0.66], [0.52, 0.92], [0.24, 1.04], [0.001, 1.07]], 18), () => c.set('#ffffff')), foot = joined([painted(lathe([[0.3, -0.05], [0.25, 0.2], [0.22, 0.6]], 12), () => c.set('#fff3dc')), ...Array.from({ length: 9 }, (_, i) => { const f = 0.12 + (i % 3) * 0.2, a = i * 2.4; return painted(new SphereGeometry(0.085, 7, 5).scale(1, 0.5, 1).translate(Math.sin(a) * f, 1.06 - f * f * 0.72, Math.cos(a) * f), () => c.set('#fffaf0')); })]);
    const a = many(top, plain, caps.length), b = many(foot, plain, caps.length); caps.forEach((t, i) => { const y = kindHigh(t.x, t.z); put(a, i, t.x, y, t.z, t.s, t.a, ['#ef6f62', '#f5a24b', '#9a86e0'][i % 3]); put(b, i, t.x, y, t.z, t.s, t.a); });
    const rocks = of('stone'), o2 = many(painted(new IcosahedronGeometry(1, 2), () => c.set('#d9d0c6')), look.solid('plaster', { roughness: 0.9 }), rocks.length); rocks.forEach((t, i) => put(o2, i, t.x, kindHigh(t.x, t.z) + 0.1 * t.s, t.z, t.s, t.a, undefined, t.s * 0.62)); }
  // Islands in the sky, each with its waterfall and a few trees.
  const isles = new Group(); scene.add(isles);
  { const body = many(island(rnd), look.solid('plaster', { roughness: 1, fog: false }), light ? 4 : 7, false); body.removeFromParent(); isles.add(body); const crowns: { x: number; y: number; z: number; s: number; a: number }[] = [];
    for (let i = 0; i < body.count; i++) { const a = -0.62 + i * 0.93, d = 330 + (i % 3) * 70, y = 92 + (i % 4) * 26, s = 22 + (i % 3) * 9, x = Math.sin(a) * d, z = -Math.cos(a) * d; put(body, i, x, y, z, s, a * 5, undefined, s * 0.95); for (let k = 0; k < 6; k++) { const b = k * 1.3 + i, r = s * (0.25 + (k % 3) * 0.2); crowns.push({ x: x + Math.sin(b) * r, y: y + s * 0.1, z: z + Math.cos(b) * r, s: 1.3 + (k % 2) * 0.5, a: b }); }
    }
    const shape = look.trees.find((t) => t.name === 'round' && t.light)!, w = many(shape.wood, wood, crowns.length, false), g = many(shape.leaves, green, crowns.length, false); crowns.forEach((t, i) => { put(w, i, t.x, t.y, t.z, t.s, t.a); put(g, i, t.x, t.y, t.z, t.s, t.a, GREENS[i % 3]); }); }
  // Grass and small flowers are always round the one who walks; none on the plots.
  const TUFTS = light ? 420 : 1500, FIELD = light ? 36 : 54;
  const tufts = (() => { const c = new Color(), root = new Color('#7fae4a'), end = new Color('#dcef8e'), blade = (i: number) => { const g = new PlaneGeometry(0.055, 0.42, 1, 3).translate(0, 0.21, 0), p = g.getAttribute('position') as BufferAttribute, b = 0.3 + (i % 3) * 0.2; for (let k = 0; k < p.count; k++) { const y = p.getY(k) / 0.42; p.setXYZ(k, p.getX(k) * (1 - y * 0.85) + Math.sin(i * 2.1) * 0.08, y * 0.36, y * y * b * 0.4 + Math.cos(i * 2.1) * 0.08); } const m = g.getAttribute('normal') as BufferAttribute; for (let k = 0; k < m.count; k++) m.setXYZ(k, 0, 1, 0); return painted(g, (_x, y) => c.copy(root).lerp(end, Math.min(1, y * 2.6))).rotateY(i * 1.05); };
    const o = many(joined([0, 1, 2, 3, 4, 5].map(blade)), both, TUFTS, false); o.frustumCulled = false; return o; })();
  const daisies = (() => { const c = new Color(), l: BufferGeometry[] = [painted(new CylinderGeometry(0.008, 0.01, 0.26, 4).translate(0, 0.13, 0), () => c.set('#6fae4e')), painted(new SphereGeometry(0.03, 6, 4).translate(0, 0.27, 0), () => c.set('#ffd04a'))]; for (let i = 0; i < 6; i++) l.push(painted(new SphereGeometry(0.04, 6, 4).scale(1, 0.3, 0.6).translate(0.055, 0.265, 0).rotateY(i * 1.047), () => c.set('#ffffff'))); const o = many(joined(l), plain, Math.floor(TUFTS / 5), false); o.frustumCulled = false; return o; })();
  const field = Array.from({ length: TUFTS + daisies.count }, () => [rnd() * FIELD, rnd() * FIELD, rnd() * 6.28, 0.7 + rnd() * 0.8]); let fieldAt: [number, number] = [1e9, 0];
  const sow = (mx: number, mz: number) => { if (Math.hypot(mx - fieldAt[0], mz - fieldAt[1]) < 2) return; fieldAt = [mx, mz]; const wrap = (v: number, m: number) => ((v - m + FIELD / 2) % FIELD + FIELD) % FIELD - FIELD / 2 + m; field.forEach(([a, b, t, s], i) => { const x = wrap(a, mx), z = wrap(b, mz), edge = 1 - Math.max(0, Math.hypot(x - mx, z - mz) / (FIELD / 2) - 0.7) / 0.3, on = plotAt(x, z, 0.3) || Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5 ? 0 : Math.max(0, Math.min(1, edge)), y = kindHigh(x, z) - 0.02; if (i < TUFTS) put(tufts, i, x, y, z, s * on, t); else put(daisies, i - TUFTS, x, y, z, s * on * 1.2, t, ['#ffffff', '#ffc4dc', '#cfe2ff'][i % 3]); }); for (const o of [tufts, daisies]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } };

  // ---------- creatures ----------
  // Round ones with long ears that hop between the plots, and butterflies.
  const PUFFS = light ? 10 : 20, puffAt = KIND_GROWN.filter((g) => Math.hypot(g.x, g.z) < 90).filter((_, i) => i % 7 === 3).slice(0, PUFFS);
  const puffs = (() => { const c = new Color(), fur = (g: BufferGeometry, k = 1) => painted(g, () => c.setScalar(k)), dark = (g: BufferGeometry) => painted(g, () => c.set('#2b2a33')); const l = [fur(new SphereGeometry(0.34, 18, 13).scale(1, 0.92, 1.02).translate(0, 0.34, 0)), fur(new SphereGeometry(0.1, 9, 7).translate(0, 0.32, -0.35), 1.15), painted(new SphereGeometry(0.21, 12, 9).scale(1, 0.95, 0.4).translate(0, 0.27, 0.25), () => c.set('#fff8ee')), painted(new SphereGeometry(0.03, 7, 5).translate(0, 0.42, 0.35), () => c.set('#f08a9a'))];
    for (const s of [-1, 1]) { l.push(fur(new SphereGeometry(0.075, 9, 8).scale(1, 3.1, 0.55).rotateZ(-s * 0.22).translate(s * 0.14, 0.82, -0.04)), painted(new SphereGeometry(0.05, 8, 7).scale(0.9, 3.1, 0.4).rotateZ(-s * 0.22).translate(s * 0.14, 0.81, -0.005), () => c.set('#ffb9c6')), dark(new SphereGeometry(0.042, 9, 7).translate(s * 0.13, 0.5, 0.28)), painted(new SphereGeometry(0.014, 5, 4).translate(s * 0.13 + 0.012, 0.517, 0.318), () => c.set('#ffffff')), painted(new SphereGeometry(0.045, 7, 5).scale(1, 0.7, 0.4).translate(s * 0.21, 0.4, 0.27), () => c.set('#ffb0bd')), fur(new SphereGeometry(0.1, 8, 6).scale(1, 0.55, 1.5).translate(s * 0.15, 0.05, 0.13), 1.05)); }
    const o = many(joined(l), plain, puffAt.length, false); o.frustumCulled = false; puffAt.forEach((_, i) => o.setColorAt(i, tint.set(['#ffd9b0', '#cfe3ff', '#ffd0de', '#fff1c4', '#dccbff'][i % 5]))); return o; })();
  const spots = many(new CircleGeometry(0.33, 16).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#33401c', transparent: true, opacity: 0.32, depthWrite: false }), puffAt.length, false); spots.frustumCulled = false; const turned = puffAt.map(() => 0);
  const FLIES = light ? 12 : 30, wing = (() => { const g = new CircleGeometry(0.1, 10).scale(0.75, 1.15, 1).translate(0.075, 0.03, 0), h = new CircleGeometry(0.07, 9).translate(0.055, -0.1, 0); return joined([g, h].map((q) => painted(q.rotateX(-Math.PI / 2), (x) => tint.setScalar(x > 0.13 ? 0.55 : 1).clone()))); })();
  const wings = [1, -1].map(() => { const o = many(wing, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }), FLIES, false); o.frustumCulled = false; for (let i = 0; i < FLIES; i++) o.setColorAt(i, tint.set(['#ffb43b', '#6bb8ff', '#ff86b0', '#fff2a0', '#b590ff'][i % 5])); return o; }), flies = Array.from({ length: FLIES }, () => [rnd() * 40, rnd() * 40, rnd() * 6.28, 0.6 + rnd()]);

  // ---------- plots and houses ----------
  const stuffs = stuffsOf(look), SEEN = light ? 58 : 120, BOARDS = light ? 40 : 60;
  interface Built { name: string; house: House | null; all: Map<number, Piece>; group: Group | null; low: Mesh[]; top: Mesh[]; dirty: boolean }
  const built = new Map<number, Built>(), byNo = new Map(plots.map((p) => [p.n, p]));
  const turnOf = (g: Object3D, p: Plot) => { g.rotation.y = p.q * Math.PI / 2; const [x, z] = fromPlot(p, 0, 0); g.position.set(x, 0.02, z); };
  // Free plots: pegs with a ribbon at the corners.
  const pegs = many(joined([painted(new CylinderGeometry(0.045, 0.06, 0.8, 7).translate(0, 0.35, 0), () => tint.set('#fff6e2').clone()), painted(new BoxGeometry(0.1, 0.1, 0.1).translate(0, 0.68, 0), () => tint.set('#ff9db8').clone()), painted(new SphereGeometry(0.07, 8, 6).translate(0, 0.78, 0), () => tint.set('#ffd467').clone())]), plain, plots.length * 4), ropes = many(new BoxGeometry(SIDE, 0.035, 0.035), new MeshBasicMaterial({ color: '#ffd9e4' }), plots.length * 4, false); pegs.frustumCulled = ropes.frustumCulled = false;
  const stake = () => { plots.forEach((p, i) => { const s = built.has(p.n) ? 0 : 1; [[0, 0], [SIDE, 0], [SIDE, SIDE], [0, SIDE]].forEach(([a, b], k) => { const [x, z] = fromPlot(p, a, b); put(pegs, i * 4 + k, x, 0, z, s, 0); const [mx, mz] = fromPlot(p, k % 2 ? (k === 1 ? SIDE : 0) : SIDE / 2, k % 2 ? SIDE / 2 : k ? SIDE : 0); put(ropes, i * 4 + k, mx, 0.56, mz, s, (p.q + (k % 2)) * Math.PI / 2); }); }); pegs.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = true; pegs.computeBoundingSphere(); };
  stake();
  // A board at the front of every plot near by: whose house it is, or that it is free.
  const boards = new Map<number, { all: Group; says: string; close(): void }>();
  const BOARD_AT: [number, number] = [3.2, SIDE + 0.75];
  const board = (p: Plot, says: string, isFree: boolean) => {
    const g = new Group(), [cv, x] = canvasOf(512, 192); x.fillStyle = isFree ? '#fff3d6' : '#8a5c3a'; rounded(x, 6, 6, 500, 180, 34); x.fill(); x.lineWidth = 8; x.strokeStyle = isFree ? '#e8b48a' : '#f3d9a8'; rounded(x, 16, 16, 480, 160, 26); x.stroke();
    x.fillStyle = isFree ? '#8a5c3a' : '#fff6e4'; x.textAlign = 'center'; x.textBaseline = 'middle'; let px = 76; do { x.font = `720 ${px}px "Mona Sans", system-ui, sans-serif`; px -= 4; } while (x.measureText(says).width > 440 && px > 24); x.fillText(says, 256, 100);
    const map = textureOf(cv), face = new Mesh(new PlaneGeometry(1.6, 0.6), new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.3, side: DoubleSide, toneMapped: false })), posts = new Mesh(joined([-1, 1].map((s) => painted(new BoxGeometry(0.08, 1.2, 0.08).translate(s * 0.6, 0.6, -0.05), () => tint.set('#8a5c3a').clone()))), plain); face.position.y = 1.05; posts.castShadow = true; g.add(face, posts);
    const [bx, bz] = fromPlot(p, ...BOARD_AT); g.position.set(bx, kindHigh(bx, bz), bz); g.rotation.y = p.q * Math.PI / 2; scene.add(g);
    return { all: g, says, close() { g.removeFromParent(); map.dispose(); face.geometry.dispose(); face.material.dispose(); posts.geometry.dispose(); } };
  };

  const drop = (b: Built) => { free([...b.low, ...b.top]); b.group?.removeFromParent(); b.group = null; b.low = []; b.top = []; };
  const raise = (p: Plot, b: Built) => { drop(b); b.dirty = false; if (!b.house) return; b.group = new Group(); turnOf(b.group, p); const { low, top } = buildPieces(b.house, stuffs); b.low = low; b.top = top; b.group.add(...low, ...top); scene.add(b.group); renderer.shadowMap.needsUpdate = true; };
  /** Is this cell of a plot shut for a walker? */
  const blocked = (p: Plot, lx: number, lz: number) => { if (lx < 0 || lz < 0 || lx >= SIDE || lz >= SIDE) return false; const all = built.get(p.n)?.all; if (!all) return false; for (let y = 0; y < 2; y++) { const q = all.get(cellOf(lx, y, lz)); if (q && KINDS[q.k].solid) return true; } const f = all.get(floorCell(lx, lz)); return !!f && KINDS[f.k].solid; };
  /** Is there a ceiling over this place? */
  const covered = (p: Plot, lx: number, lz: number) => { const all = built.get(p.n)?.all; if (!all || lx < 0 || lz < 0 || lx >= SIDE || lz >= SIDE) return false; for (let y = 2; y < LEVELS; y++) { const q = all.get(cellOf(lx, y, lz)); if (q && KINDS[q.k].group !== 'garden') return true; } return false; };

  let at: { x: number; z: number } = { x: 0, z: 0 }, plotNow = '', tell: (a: { n: number; taken: boolean } | null) => void = () => {}, shadeAt = new Vector3(1e9, 0, 0), cut: number | null = null, slow = 0;
  // ---------- building ----------
  let mine: { p: Plot; b: Built; changed: (h: House) => void; said: (why: string) => void; begun: () => void; past: Piece[][] } | null = null;
  const cage = new LineSegments(new EdgesGeometry(new BoxGeometry(1.02, 1.02, 1.02)), new LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.95 })), cage2 = new LineSegments(cage.geometry, cage.material); cage.renderOrder = cage2.renderOrder = 5; cage.visible = cage2.visible = false;
  const grid = (() => { const l: number[] = []; for (let i = 0; i <= SIDE; i++) l.push(i, 0, 0, i, 0, SIDE, 0, 0, i, SIDE, 0, i); return new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(l), 3)), new LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false })); })(); grid.visible = false;
  const yard = new Group(); yard.add(cage, cage2, grid); scene.add(yard);
  const local = (p: Plot, ray: Raycaster) => { const o = ray.ray.origin, d = ray.ray.direction, [ox, oz] = toPlot(p, o.x, o.z), [ex, ez] = toPlot(p, o.x + d.x, o.z + d.z); return { o: [ox, o.y - 0.02, oz] as [number, number, number], d: [ex - ox, d.y, ez - oz] as [number, number, number] }; };
  /** What the tool would do where the ray points: the piece it concerns, or the one it would put. */
  const aim = (ray: Raycaster) => {
    if (!mine) return null; const { o, d } = local(mine.p, ray), hit = lookAt(mine.b.all, o, d, cut === mine.p.n ? CEILING : LEVELS); if (!hit) return null;
    const { tool } = world; if (tool.mode !== 'put' && tool.mode !== 'lay') return { old: hit.hit, put: null };
    if (isFloor(tool.kind)) {
      // A floor is laid on the ground, also by pointing at what stands low on it.
      const c = hit.ground ?? (hit.hit && placeOf(hit.hit.c)[1] === 0 ? (([x, , z]) => [x, z] as [number, number])(placeOf(hit.hit.c)) : null); return c ? { old: mine.b.house!.get(floorCell(...c)) ?? null, put: { c: floorCell(...c), k: tool.kind, t: tool.turn, p: tool.colour } } : null;
    }
    // From outside, what stands at the edge has no free place before it.
    return { old: null, put: hit.free ? { c: cellOf(...hit.free), k: tool.kind, t: tool.turn, p: tool.colour } : null };
  };
  const outline = (q: Piece | null, bad = false) => {
    cage.visible = cage2.visible = false; if (!q) return; (cage.material as LineBasicMaterial).color.set(bad ? '#ff5a4a' : '#ffffff');
    [q.c, second(q)].forEach((c, i) => { if (c == null) return; const [x, y, z] = placeOf(c), m = i ? cage2 : cage, f = c >= CELLS; m.position.set(x + 0.5, f ? 0.05 : y + 0.5, z + 0.5); m.scale.set(1, f ? 0.12 : 1, 1); m.visible = true; });
  };
  // Laying many: where the first press was. Another piece or tool in the hand forgets it.
  let first: Piece | null = null;
  const begun = () => { const { tool } = world; if (first && (tool.mode !== 'lay' || tool.kind !== first.k)) first = null; return first; };
  /** One frame round everything between the first press and here. */
  const span = (a: Piece, b: Piece) => { const [ax, y, az] = placeOf(a.c), [bx, , bz] = placeOf(b.c), f = a.c >= CELLS; cage2.visible = false; (cage.material as LineBasicMaterial).color.set('#ffffff'); cage.position.set((ax + bx) / 2 + 0.5, f ? 0.05 : y + 0.5, (az + bz) / 2 + 0.5); cage.scale.set(Math.abs(ax - bx) + 1, f ? 0.12 : 1, Math.abs(az - bz) + 1); cage.visible = true; };
  /** Where I stand on my plot, so that nothing is put on me. */
  const onMe = (q: Piece) => { const [mx, mz] = toPlot(mine!.p, at.x, at.z); return !isFloor(q.k) && KINDS[q.k].solid && [q.c, second(q)].some((c) => c != null && placeOf(c)[1] < 2 && placeOf(c)[0] === Math.floor(mx) && placeOf(c)[2] === Math.floor(mz)); };
  /** Takes pieces away and puts others, as one step that can be taken back. */
  const change = (away: (Piece | null)[], put: Piece[], keep = true) => {
    const { b } = mine!, h = b.house!; if (keep) { mine!.past.push([...h.values()]); if (mine!.past.length > 60) mine!.past.shift(); }
    for (const q of away) if (q) h.delete(q.c); for (const q of put) h.set(q.c, q);
    b.all = taken(h); raise(mine!.p, b); mine!.changed(h);
  };

  // ---------- the pieces as small pictures ----------
  let drawn: Promise<string[]> | null = null;
  const pictures = async () => {
    const S = 96, set = new Scene(), cam = new OrthographicCamera(-0.8, 0.8, 0.8, -0.8, 0.1, 20), to = new WebGLRenderTarget(S, S, { samples: 4 }), raw = new Uint8Array(S * S * 4), cv = document.createElement('canvas'), lamp = new DirectionalLight('#fff0d2', 2.6), out: string[] = []; cv.width = cv.height = S; const x = cv.getContext('2d')!;
    lamp.position.set(-2, 4, 3); set.add(lamp, new HemisphereLight('#e8f2ff', '#c8b890', 2.1)); const curve = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255 <= 0.0031308 ? i / 255 * 12.92 : 1.055 * (i / 255) ** (1 / 2.4) - 0.055)), air = new Color(), size = new Box3();
    for (let i = 0; i < KINDS.length; i++) {
      if (i % 6 === 0) await new Promise((r) => setTimeout(r, 30)); 
      const f = isFloor(i), c = f ? floorCell(6, 6) : cellOf(6, 1, 6), made = buildPieces(new Map([[c, { c, k: i, t: 0, p: KINDS[i].colour }]]), stuffs), l = [...made.low, ...made.top], g = new Group(); g.add(...l); set.add(g);
      size.setFromObject(g); const mid = size.getCenter(new Vector3()), r = Math.max(0.62, size.getSize(new Vector3()).length() / 2); cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.updateProjectionMatrix(); cam.position.copy(mid).add(new Vector3(3.4, 3, 5.2)); cam.lookAt(mid);
      const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(); renderer.getClearColor(air); renderer.setRenderTarget(to); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(set, cam); renderer.readRenderTargetPixels(to, 0, 0, S, S, raw); renderer.setRenderTarget(was); renderer.setClearColor(air, alpha);
      const d = x.createImageData(S, S); for (let y = 0; y < S; y++) for (let k = 0; k < S * 4; k++) { const v = raw[(S - 1 - y) * S * 4 + k]; d.data[y * S * 4 + k] = k % 4 === 3 ? v : curve[v]; } x.putImageData(d, 0, 0); out.push(cv.toDataURL());
      free(l); g.removeFromParent();
    }
    to.dispose(); renderer.shadowMap.needsUpdate = true; return out;
  };

  const back = makePortal(scene, KIND_RETURN, 0, look, glow, ['#0f5c4a', '#8df0b8', '#fff6c8']);
  const world: KindWorld = {
    scene, portals: [KIND_RETURN], high: kindHigh, doorAt: nearKindReturn, shade: [Math.atan2(-MORNING.x, -MORNING.z) - Math.atan2(-SUN.x, -SUN.z), 0.42, MORNING],
    tool: { mode: 'put', kind: 0, turn: 0, colour: 0 }, open: false, hush: 0,
    get secret() { if (world.hush < 1) return world.hush < 0; const p = byNo.get(world.hush); return !!p && Math.max(Math.abs(p.x - at.x), Math.abs(p.z - at.z)) < SIDE / 2 + 20; },
    settle: (x, z) => settleKind(x, z, blocked), route: (a, b) => routeKind(a, b, blocked),
    enter(r) { r.toneMappingExposure = light ? 1.02 : 1.05; r.setClearColor(AIR); shadeAt.set(1e9, 0, 0); },
    sight(x, z, cx, cz, cy) {
      // Along the line, a hand's breadth at a time: the first cell that hides somebody.
      const d = Math.hypot(cx - x, cz - z), steps = Math.ceil(d / 0.2);
      for (let i = 1; i <= steps; i++) { const t = i / steps, px = x + (cx - x) * t, pz = z + (cz - z) * t, y = 1.6 + (cy - 1.6) * t, p = plotAt(px, pz); if (!p) continue; const all = built.get(p.n)?.all; if (!all) continue; const [lx, lz] = toPlot(p, px, pz), ly = Math.floor(y); if (ly >= (cut === p.n ? CEILING : LEVELS) || !inside(Math.floor(lx), ly, Math.floor(lz))) continue; const q = all.get(cellOf(Math.floor(lx), ly, Math.floor(lz))); if (q && (KINDS[q.k].full || KINDS[q.k].group === 'roof' || KINDS[q.k].id === 'window')) return t; }
      return 1;
    },
    pick(ray) { const hit = ray.intersectObjects([back.face, ground], false)[0]; return hit ? { distance: hit.distance, point: hit.point, door: hit.object === back.face ? KIND_RETURN : null } : null; },
    tap(ray) {
      if (!mine) return false; const to = aim(ray); if (!to) return false; const h = mine.b.house!, { tool } = world;
      if (tool.mode === 'lay') {
        const q = to.put, a = begun(); if (!q) { mine.said('That is over the edge of your plot.'); return true; }
        if (!a) { first = q; outline(q); mine.begun(); return true; }
        const l = lay(h, { ...a, p: tool.colour, t: tool.turn }, q).filter((n) => !onMe(n)); first = null; outline(null);
        if (l.length) change([], l); else mine.said('There is no room for that.'); return true;
      }
      if (tool.mode === 'put') {
        const q = to.put; if (!q) { mine.said('That is over the edge of your plot.'); return true; } if (to.old && to.old.k === q.k && to.old.p === q.p) return true;
        const without = new Map(h); if (to.old) without.delete(to.old.c); const why = onMe(q) ? 'You stand there. Step aside first.' : refuses(without, q);
        if (why) { outline(q, true); mine.said(why); return true; } change([to.old], [q]); outline(q); return true;
      }
      const q = to.old; if (!q) { outline(null); return true; }
      if (tool.mode === 'take') { change([q], []); outline(null); }
      else if (tool.mode === 'paint') { if (!KINDS[q.k].plain && q.p !== tool.colour) change([q], [{ ...q, p: tool.colour }]); }
      else { const rest = new Map(h); rest.delete(q.c); let n = { ...q }; for (let i = 0; i < 4; i++) { n = { ...n, t: (n.t + 1) % 4 }; if (!refuses(rest, n)) break; } if (n.t !== q.t) change([q], [n]); else mine.said('It has no room to turn.'); outline(n); }
      return true;
    },
    hover(ray) { if (!mine || !ray) { if (mine && begun()) outline(first); else outline(null); return; } const to = aim(ray), q = to?.put ?? to?.old ?? null; if (begun()) { span(first!, to?.put ?? first!); return; } if (!q || !to?.put) { outline(q); return; } const rest = new Map(mine.b.house!); if (to.old) rest.delete(to.old.c); outline(q, !!refuses(rest, q)); },
    show(n, name, house) {
      const p = byNo.get(n); if (!p || mine?.p.n === n) return; let b = built.get(n); const fresh = !b; if (!b) built.set(n, (b = { name, house: null, all: new Map(), group: null, low: [], top: [], dirty: false }));
      b.name = name; if (house) { b.house = house; b.all = taken(house); b.dirty = true; } if (fresh) stake(); plotNow = ''; slow = 0;
    },
    clear(n) { const b = built.get(n); if (!b || mine?.p.n === n) return; drop(b); built.delete(n); stake(); plotNow = ''; slow = 0; renderer.shadowMap.needsUpdate = true; },
    wanted: () => [...built].filter(([, b]) => !b.house).map(([n]) => ({ n, d: Math.hypot(byNo.get(n)!.x - at.x, byNo.get(n)!.z - at.z) })).filter((q) => q.d < SEEN + 15).sort((a, b) => a.d - b.d).map((q) => q.n),
    onPlot(l) { tell = l; plotNow = ''; },
    build(n, house, changed = () => {}, said = () => {}, begun = () => {}) {
      first = null;
      if (!house) { const m = mine; mine = null; world.open = false; grid.visible = false; outline(null); if (m) m.b.dirty = true; return; }
      const p = byNo.get(n)!; mine = null; world.show(n, built.get(n)?.name ?? '', house); const b = built.get(n)!; b.house = new Map(house); b.all = taken(b.house); mine = { p, b, changed, said, begun, past: [] }; raise(p, b); turnOf(yard, p); yard.position.y = 0.09; grid.visible = true;
    },
    undo() { if (begun()) { first = null; outline(null); return true; } const was = mine?.past.pop(); if (!was) return false; mine!.b.house!.clear(); change([], was, false); outline(null); return true; },
    pictures: () => (drawn ??= pictures().catch(() => { drawn = null; return []; })),
    middle: (n) => { const { x, z } = byNo.get(n)!; return { x, z }; },
    front: (n) => { const p = byNo.get(n)!; return fromPlot(p, SIDE / 2, SIDE + 1.6); },
    tick(clock, me) {
      at = me; heaven.uniforms.t.value = lake.uniforms.t.value = clock; back.tick(clock); dome.position.set(me.x, 0, me.z); sow(me.x, me.z);
      // The sun's shadow is drawn for the part of the meadow one is in, and again when one has walked on.
      if (Math.hypot(me.x - shadeAt.x, me.z - shadeAt.z) > FAR * 0.28) { shadeAt.set(Math.round(me.x), 0, Math.round(me.z)); sun.target.position.copy(shadeAt); sun.position.copy(shadeAt).addScaledVector(MORNING, 120); renderer.shadowMap.needsUpdate = true; }
      puffAt.forEach((g, i) => {
        // It hops round its place; when somebody comes near it turns to them and hops on the spot for joy.
        const d = Math.hypot(me.x - g.x, me.z - g.z), glad = d < 6, a = clock * 0.22 + i * 1.7, R = g.r + 1.15, x = g.x + Math.sin(a) * R, z = g.z + Math.cos(a) * R, on = glad || Math.sin(clock * 0.5 + i * 2.1) > -0.2, hop = on ? Math.abs(Math.sin(clock * (glad ? 5.2 : 4) + i)) : 0, want = glad ? Math.atan2(me.x - x, me.z - z) : a + Math.PI / 2; let t = (want - turned[i]) % (Math.PI * 2); if (t > Math.PI) t -= Math.PI * 2; if (t < -Math.PI) t += Math.PI * 2; turned[i] += t * 0.1;
        const y = kindHigh(x, z), sq = 1 - 0.16 * (1 - Math.min(1, hop * 3)) * (on ? 1 : 0.2); put(puffs, i, x, y + hop * 0.36, z, 1.05 + (1 - sq) * 0.6, turned[i], undefined, sq); put(spots, i, x, y + 0.06, z, 1 - hop * 0.3, 0);
      }); puffs.instanceMatrix.needsUpdate = spots.instanceMatrix.needsUpdate = true;
      flies.forEach(([a, b, p, v], i) => { const wrap = (q: number, m: number) => ((q - m + 20) % 40 + 40) % 40 - 20 + m, x = wrap(a + Math.sin(clock * 0.4 * v + p) * 2.4 + clock * 0.3, me.x), z = wrap(b + Math.cos(clock * 0.33 * v + p * 2) * 2.4, me.z), y = kindHigh(x, z) + 1.1 + 0.6 * Math.sin(clock * 1.1 * v + p), f = Math.sin(clock * 13 * v + p) * 1.05, dir = Math.cos(clock * 0.4 * v + p) * 1.6 + p; flat.rotation.order = 'YXZ'; for (const s of [0, 1]) { flat.position.set(x, y, z); flat.rotation.set(0, dir + (s ? Math.PI : 0), 0.2 + f * (s ? 1 : 1)); flat.scale.set(1.5, 1.5, s ? -1.5 : 1.5); flat.updateMatrix(); wings[s].setMatrixAt(i, flat.matrix); } flat.rotation.order = 'XYZ'; }); for (const w of wings) w.instanceMatrix.needsUpdate = true;
      isles.position.y = Math.sin(clock * 0.15) * 1.2;

      const here = plotAt(me.x, me.z), beside = plotAt(me.x, me.z, 2.2), now = beside ? `${beside.n} ${built.has(beside.n)}` : '-';
      if (now !== plotNow) { plotNow = now; tell(beside ? { n: beside.n, taken: built.has(beside.n) } : null); }
      // Under a roof one looks in from above.
      const [lx, lz] = here ? toPlot(here, me.x, me.z) : [0, 0], was = cut; cut = mine && world.open ? mine.p.n : here && covered(here, Math.floor(lx), Math.floor(lz)) ? here.n : null;
      if (cut !== was) for (const n of [was, cut]) for (const m of (n && built.get(n)?.top) || []) m.visible = n !== cut;
      // Houses come and go with the distance; one is raised at a time, so that walking stays smooth.
      let raised = 0;
      for (const [n, b] of built) { const p = byNo.get(n)!, d = Math.hypot(p.x - me.x, p.z - me.z); if (b.group && d > SEEN + 12) drop(b); else if (b.house && (b.dirty || !b.group) && d < SEEN && !raised) { raise(p, b); raised++; if (cut === n) for (const m of b.top) m.visible = false; } }
      if (slow++ % 20 === 0) for (const p of plots) { const d = Math.hypot(p.x - me.x, p.z - me.z), had = boards.get(p.n), b = built.get(p.n), says = b ? b.name || `House ${p.n}` : `Free plot ${p.n}`; if (had && (d > BOARDS + 6 || had.says !== says)) { had.close(); boards.delete(p.n); } if (d < BOARDS && !boards.has(p.n)) boards.set(p.n, board(p, says, !b)); }
    },
  };
  return world;
}
