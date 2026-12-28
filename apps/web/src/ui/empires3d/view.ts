// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, ConeGeometry, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Quaternion, RedFormat, RingGeometry, SRGBColorSpace, Scene, ShaderChunk, ShaderMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Material, type Texture } from 'three';
import { BUILDS, GOLD, BERRY, N, ROCK, TREE, UNITS, fbm, heightAt, landOf, midOf, sizeOf, visOf, type BKind, type Building, type Ev, type Game, type UKind, type Unit } from '../../lib/games/empires';
import { HIP, SADDLE, SHOULDER, WIDE, figure, horse } from './people';
import { at, card, solid, gable, join, landPicture, lumpy, miniPicture, skins, tint } from './paint';

/**
 * The picture of Empires with three.js: a land with relief and painted ground, water that mirrors the sky, woods,
 * rocks, a town of stone, timber and thatch, and people made of a few round parts that walk, chop and fight. One sun
 * throws shadows. Everything is made here from shapes and painted pictures, so the game downloads no model file.
 * What the player has not seen is dark; what was seen and is out of sight now is dim.
 */
export interface Hud { sel: number[]; selB?: number; ghost?: { k: BKind; x: number; y: number; ok: boolean }; box?: [number, number, number, number] }
export interface View {
  draw: (g: Game, dt: number, hud: Hud) => void; fit: () => void; pan: (dx: number, dy: number) => void; zoom: (f: number) => void; look: (x: number, y: number) => void;
  pick: (px: number, py: number, pad: number, g: Game) => { x: number; y: number; unit?: number };
  at: (x: number, y: number, g: Game) => { x: number; y: number; on: boolean };
  inBox: (g: Game, box: [number, number, number, number]) => number[]; ping: (x: number, y: number, col: string) => void; happened: (g: Game, e: Ev) => void;
  mini: (cv: HTMLCanvasElement, g: Game) => void; world: (g: Game) => void; dispose: () => void; frames: number; stats: () => { calls: number; tris: number }; /** Without woods, grass and shadows: for the tests, which have no graphics chip. */ bare: () => void;
}
const TEAM = ['#2f6fd6', '#c8372d'], SUN = new Vector3(-0.55, 1, 0.42).normalize();
const FOW = /* glsl */`{ vec2 q = vW / ${N}.; float s = texture2D(uFow, q).r; vec2 e = smoothstep(vec2(0.), vec2(.012), q) * smoothstep(vec2(0.), vec2(.012), 1. - q); s *= e.x * e.y;
  float seen = smoothstep(.0, .45, s), now = smoothstep(.5, 1., s); vec3 flat1 = vec3(dot(outgoingLight, vec3(.3, .5, .2)));
  outgoingLight = mix(flat1 * vec3(.16, .19, .25), mix(mix(flat1, outgoingLight, .55) * .5, outgoingLight, now), seen); }`;

export function empires3d(canvas: HTMLCanvasElement, over: HTMLCanvasElement, coarse: boolean): View {
  const renderer = new WebGLRenderer({ canvas, antialias: !coarse || devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.98; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), haze = new Color('#b9cbd6'); scene.background = haze; scene.fog = new Fog(haze, 60, 150);
  const camera = new PerspectiveCamera(34, 1, 1, 260), PITCH = 0.92; let dist = 24; const target = new Vector3(N / 2, 0, N / 2);
  const P = skins();
  const fowData = new Uint8Array(N * N), fowTex = new DataTexture(fowData, N, N, RedFormat); fowTex.magFilter = fowTex.minFilter = LinearFilter; fowTex.wrapS = fowTex.wrapT = ClampToEdgeWrapping; fowTex.needsUpdate = true;
  const shown = new Float32Array(N * N), uFow = { value: fowTex as Texture }, uDetail = { value: P.ground.map as Texture }, uTime = { value: 0 };
  /** Every surface gets the dark of what is not seen; the ground also its grain from near. */
  const lit = <T extends Material>(m: T, ground = false, plant = false): T => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFow = uFow; if (plant) sh.uniforms.uTime = uTime; if (ground) sh.uniforms.uDetail = uDetail;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vW;${plant ? ' uniform float uTime;' : ''}`).replace('#include <begin_vertex>', plant ? '#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ float w = uTime * 1.3 + instanceMatrix[3].x * .5 + instanceMatrix[3].z * .3; transformed.x += (sin(w) + .5 * sin(w * 2.7 + position.z * 4.)) * .022 * position.y; }\n#endif' : '#include <begin_vertex>').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw = instanceMatrix * w;\n#endif\nvW = (modelMatrix * w).xz; }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vW; uniform sampler2D uFow;${ground ? ' uniform sampler2D uDetail;' : ''}`)
        .replace('#include <map_fragment>', `#include <map_fragment>${ground ? '\ndiffuseColor.rgb *= .28 + 1.5 * texture2D(uDetail, vW * .5).g * (.55 + .9 * texture2D(uDetail, vW * .083).g);' : ''}`)
        .replace('#include <normal_fragment_begin>', plant ? ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0') : '#include <normal_fragment_begin>')
        .replace('#include <opaque_fragment>', `${FOW}\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => (ground ? 'empires-ground' : plant ? 'empires-plant' : 'empires');
    return m;
  };
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => lit(new MeshStandardMaterial(o));
  const skinned = (s: { map: Texture; relief: Texture }, rx: number, ry: number, rough = 0.9, more: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => { const map = s.map.clone(), normalMap = s.relief.clone(); map.repeat.set(rx, ry); normalMap.repeat.set(rx, ry); return std({ map, normalMap, roughness: rough, metalness: 0, ...more }); };

  // The sky is only there to be mirrored and to light the shade.
  { const pm = new PMREMGenerator(renderer), sky = new Scene(); sky.add(new Mesh(new SphereGeometry(40, 24, 12), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 p; void main() { vec3 d = normalize(p); vec3 c = mix(vec3(.78, .86, .95), vec3(.2, .42, .85), smoothstep(0., .75, d.y)); c = mix(vec3(.3, .32, .22), c, smoothstep(-.12, .03, d.y)); c += vec3(1., .88, .66) * pow(max(0., dot(d, vec3(${SUN.x.toFixed(3)}, ${SUN.y.toFixed(3)}, ${SUN.z.toFixed(3)}))), 60.) * 6.; gl_FragColor = vec4(c, 1.); }` })));
    scene.environment = pm.fromScene(sky, 0.02).texture; scene.environmentIntensity = 0.5; pm.dispose(); }
  const sun = new DirectionalLight('#fff0d8', 3.1); sun.castShadow = true; sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; scene.add(sun, sun.target);
  scene.add(new HemisphereLight('#bcd6ff', '#5b5a3a', 0.85));

  const M = {
    stone: skinned(P.stone, 2, 1), wall: skinned(P.stone, 3, 3), planks: skinned(P.planks, 1, 1, 0.85), tiles: skinned(P.tiles, 1.5, 1, 0.8), thatch: skinned(P.thatch, 1, 1, 0.95), plaster: skinned(P.plaster, 1, 1, 0.9), field: skinned(P.field, 1, 1, 1),
    dark: std({ color: '#2a1d12', roughness: 0.9 }), team: TEAM.map((c) => std({ color: c, roughness: 0.75, side: DoubleSide })),
    ...(() => { const cutOut = (map: Texture, alphaTest: number) => lit(new MeshStandardMaterial({ map, alphaTest, vertexColors: true, side: DoubleSide, roughness: 1, envMapIntensity: 0.6 }), false, true); return { foliage: cutOut(P.foliage, 0.42), needle: cutOut(P.needles, 0.34), blade: cutOut(P.blades, 0.4) }; })(),
    leaf: skinned(P.leaves, 2, 2, 0.95, { vertexColors: true }), dirt: std({ map: P.earth, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), rock: skinned(P.rock, 1, 1, 0.95, { vertexColors: true, flatShading: true }), nugget: std({ color: '#f2c14a', roughness: 0.28, metalness: 1 }),
    body: std({ roughness: 0.75 }), folk: std({ vertexColors: true, roughness: 0.62, metalness: 0.12, side: DoubleSide }),
  };
  const B = (w: number, h: number, d: number) => new BoxGeometry(w, h, d), Cy = (a: number, b: number, h: number, n = 10) => new CylinderGeometry(a, b, h, n), Co = (r: number, h: number, n = 10) => new ConeGeometry(r, h, n);
  /** A model: shapes sorted by what they are made of, joined to one mesh each. */
  const kit = () => {
    const parts = new Map<Material, BufferGeometry[]>();
    const add = (m: Material, g: BufferGeometry) => { g.deleteAttribute('color'); (parts.get(m) ?? parts.set(m, []).get(m)!).push(g); };
    const done = () => { const g = new Group(); for (const [m, list] of parts) { const q = new Mesh(join(list), m); q.castShadow = q.receiveShadow = true; g.add(q); } return g; };
    return { add, done };
  };
  const model = (k: BKind, o: number): Group => {
    const K = kit(), T = M.team[o], pole = (x: number, y: number, z: number, h = 1.2) => { K.add(M.dark, at(Cy(0.03, 0.03, h, 5), x, y + h / 2, z)); K.add(T, at(B(0.6, 0.34, 0.02), x + 0.32, y + h - 0.2, z)); };
    if (k === 'hall') {
      K.add(M.stone, at(B(3.6, 1.2, 2.9), 0, -0.5, 0)); K.add(M.stone, at(B(3.4, 1.5, 2.6), 0, 0.75, 0)); K.add(M.plaster, at(B(3.52, 0.95, 2.72), 0, 1.95, 0)); K.add(M.tiles, at(gable(3.95, 3.3, 1.35, 3), 0, 2.4, 0));
      K.add(M.stone, at(Cy(0.62, 0.72, 3.9, 12), 1.38, 1.6, 1.02)); K.add(M.stone, at(Cy(0.74, 0.62, 0.3, 12), 1.38, 3.6, 1.02)); K.add(M.tiles, at(Co(0.88, 1.15, 12), 1.38, 4.3, 1.02));
      K.add(M.dark, at(B(0.62, 1.05, 0.1), -0.45, 0.52, 1.3)); K.add(M.planks, at(B(0.5, 0.93, 0.06), -0.45, 0.5, 1.34)); K.add(M.stone, at(B(1, 0.14, 0.5), -0.45, 0.07, 1.5));
      K.add(M.plaster, at(B(1.25, 0.95, 0.7), -0.45, 1.98, 1.45)); K.add(M.tiles, at(gable(1.5, 1.5, 0.8, 1), -0.45, 2.42, 1.15, Math.PI / 2)); for (const x of [-0.98, 0.08]) K.add(M.planks, at(B(0.12, 1.5, 0.12), x, 0.75, 1.72)); K.add(M.planks, at(B(4.05, 0.12, 0.12), 0, 3.74, 0));
      K.add(M.stone, at(B(0.34, 1, 0.34), -1.15, 3.2, -0.6)); K.add(T, at(B(0.3, 0.85, 0.03), -1.4, 1.5, 1.38)); K.add(T, at(B(0.3, 0.85, 0.03), 0.42, 1.5, 1.38)); pole(1.38, 4.8, 1.02, 1.1);
    } else if (k === 'house') {
      K.add(M.stone, at(B(1.5, 1, 1.25), 0, -0.4, 0)); K.add(M.plaster, at(B(1.42, 0.9, 1.16), 0, 0.5, 0)); K.add(M.thatch, at(gable(1.75, 1.6, 0.85, 1), 0, 0.93, 0));
      K.add(M.stone, at(B(0.2, 0.6, 0.2), 0.42, 1.35, -0.25)); K.add(M.planks, at(B(0.28, 0.52, 0.05), 0, 0.3, 0.6)); K.add(T, at(B(0.2, 0.2, 0.03), 0.45, 0.62, 0.6));
    } else if (k === 'barracks') {
      K.add(M.stone, at(B(2.7, 1.2, 1.9), 0, -0.5, -0.35)); K.add(M.wall, at(B(2.55, 1.15, 1.75), 0, 0.58, -0.35)); K.add(M.tiles, at(gable(2.85, 2.2, 0.95, 2), 0, 1.15, -0.35));
      for (let x = -1.3; x <= 1.31; x += 0.2) if (Math.abs(x) > 0.3) K.add(M.planks, at(Cy(0.07, 0.08, 0.75 + 0.1 * Math.sin(x * 9), 5), x, 0.36, 1.28));
      for (let z = 0.62; z < 1.3; z += 0.2) for (const x of [-1.3, 1.3]) K.add(M.planks, at(Cy(0.07, 0.08, 0.72, 5), x, 0.36, z));
      K.add(M.dark, at(B(0.6, 0.85, 0.08), 0, 0.42, 0.54)); K.add(T, at(B(0.34, 0.8, 0.03), -0.8, 0.75, 0.55)); K.add(T, at(B(0.34, 0.8, 0.03), 0.8, 0.75, 0.55));
      K.add(M.planks, at(Cy(0.04, 0.04, 0.7, 5), 0.75, 0.35, 0.95)); K.add(M.thatch, at(Cy(0.13, 0.13, 0.3, 8), 0.75, 0.6, 0.95)); K.add(M.planks, at(B(0.5, 0.05, 0.05), 0.75, 0.62, 0.95)); pole(-1.2, 1.3, -0.3, 1.2);
    } else if (k === 'tower') {
      K.add(M.stone, at(Cy(0.8, 0.86, 1, 12), 0, -0.4, 0)); K.add(M.wall, at(Cy(0.6, 0.74, 3.3, 12), 0, 1.65, 0)); K.add(M.stone, at(Cy(0.8, 0.66, 0.36, 12), 0, 3.42, 0));
      for (let n = 0; n < 8; n++) { const a = n / 8 * 6.283; K.add(M.stone, at(B(0.24, 0.3, 0.2), Math.sin(a) * 0.7, 3.74, Math.cos(a) * 0.7, a)); }
      for (let n = 0; n < 4; n++) { const a = n / 4 * 6.283 + 0.8; K.add(M.planks, at(Cy(0.04, 0.04, 0.7, 5), Math.sin(a) * 0.5, 3.95, Math.cos(a) * 0.5)); }
      K.add(M.tiles, at(Co(0.85, 0.75, 12), 0, 4.65, 0)); K.add(M.dark, at(B(0.3, 0.55, 0.08), 0, 0.3, 0.7)); pole(0, 5, 0, 0.9);
    } else {
      K.add(M.field, at(B(2.8, 0.5, 2.8), 0, -0.19, 0));
      for (let n = -3; n <= 3; n++) for (const [x, z] of [[n * 0.47, -1.42], [n * 0.47, 1.42], [-1.42, n * 0.47], [1.42, n * 0.47]]) K.add(M.planks, at(Cy(0.035, 0.04, 0.4, 5), x, 0.2, z));
      for (const [x, z, r] of [[0, -1.42, 0], [0, 1.42, 0], [-1.42, 0, 1.571], [1.42, 0, 1.571]]) { K.add(M.planks, at(B(2.84, 0.04, 0.03), x, 0.3, z, r)); K.add(M.planks, at(B(2.84, 0.04, 0.03), x, 0.16, z, r)); }
      K.add(M.thatch, at(Co(0.32, 0.5, 9), 1, 0.3, -1)); K.add(M.thatch, at(Co(0.26, 0.4, 9), 0.6, 0.25, -1.1)); K.add(T, at(B(0.16, 0.16, 0.03), -1.42, 0.5, 1.42));
    }
    return K.done();
  };
  const scaffold = (s: number) => { const K = kit(), r = s / 2 - 0.25; for (const [x, z] of [[-r, -r], [r, -r], [-r, r], [r, r]]) K.add(M.planks, at(Cy(0.04, 0.05, 2, 5), x, 1, z)); for (const y of [0.7, 1.5]) for (const [x, z, a] of [[0, -r, 0], [0, r, 0], [-r, 0, 1.571], [r, 0, 1.571]]) K.add(M.planks, at(B(s - 0.4, 0.05, 0.05), x, y, z, a)); return K.done(); };

  // ---------- the land ----------
  let landMesh: Mesh | undefined, water: Mesh | undefined, mini: HTMLCanvasElement | undefined, worldOf = -1;
  const nature: { mesh: InstancedMesh; n: number; i: number }[] = [], holders: InstancedMesh[] = [], tufts = new Map<number, { mesh: InstancedMesh; n: number }[]>();
  const ZERO = new Matrix4().makeScale(0, 0, 0), mat = new Matrix4(), quat = new Quaternion(), eul = new Euler(), pos = new Vector3(), scl = new Vector3(), col = new Color();
  const shapes = (() => {
    const ico = (r: number, d: number) => new IcosahedronGeometry(r, d);
    let q = 0; const r01 = () => { q = (q * 16807 + 12345) % 2147483647; return q / 2147483647; };
    /** A fir: whorls of hanging branches, shorter towards the top. */
    const firOf = (seed: number) => {
      q = seed * 7919; const list = [solid(tint(at(Cy(0.03, 0.11, 2.3, 6), 0, 1.15, 0), 0.62, 0.42, 0.3))], rows = coarse ? 6 : 9;
      for (let k = 0; k < rows; k++) { const t = k / (rows - 1), y = 0.42 + t * 1.85, l = 0.92 * (1 - t) ** 0.85 + 0.2, n = coarse ? 5 : 7; for (let m = 0; m < n; m++) { const a = (m + r01() * 0.5) / n * 6.283 + k * 0.9, L = l * (0.85 + r01() * 0.3); list.push(card(L * 0.95, L, Math.sin(a) * L * 0.42, y - L * 0.13, Math.cos(a) * L * 0.42, a, -1.18 + r01() * 0.2, 0, 0, y - 0.35, 0, 0.6 + t * 0.35 + r01() * 0.12)); } }
      for (const a of [0, 1.571]) list.push(card(0.34, 0.6, 0, 2.38, 0, a, Math.PI, 0, 0, 2.2, 0, 1)); return join(list);
    };
    /** A broad tree: a few crowns of leaves on a trunk. */
    const oakOf = (seed: number) => {
      q = seed * 104729; const list = [solid(tint(at(Cy(0.07, 0.14, 1.1, 7), 0, 0.55, 0), 0.75, 0.56, 0.42)), solid(tint(at(Cy(0.03, 0.06, 0.8, 5), 0.2, 1.1, 0.05, 0, 0, -0.6), 0.7, 0.5, 0.38)), solid(tint(at(Cy(0.03, 0.06, 0.8, 5), -0.2, 1.1, -0.06, 0, 0, 0.6), 0.7, 0.5, 0.38))];
      for (const [x, y, z, r] of [[0, 1.72, 0, 0.6], [0.42, 1.4, 0.2, 0.46], [-0.42, 1.36, -0.16, 0.48], [0.05, 1.35, 0.46, 0.42], [-0.06, 1.4, -0.48, 0.42]]) for (let m = 0, n = coarse ? 8 : 15; m < n; m++) {
        const u = r01() * 2 - 0.75, a = r01() * 6.283, v = Math.max(-0.8, Math.min(1, u)), c = Math.sqrt(1 - v * v), S = r * (1.05 + r01() * 0.4) * (coarse ? 1.25 : 1), X = x + Math.sin(a) * c * r * 0.72, Y = y + v * r * 0.66, Z = z + Math.cos(a) * c * r * 0.72;
        list.push(card(S, S, X, Y, Z, a + (r01() - 0.5) * 0.9, -v * 1.1 + (r01() - 0.5) * 0.7, r01() * 6.283, 0, 1.25, 0, 0.5 + 0.5 * Math.min(1, Math.max(0, (Y - 0.9) / 1.1)) + (r01() - 0.5) * 0.14));
      }
      return join(list);
    };
    const firs = [firOf(1), firOf(2)], oaks = [oakOf(1), oakOf(2), oakOf(3)];
    const tuft = join([0, 1.05, 2.1].map((a) => { const c = card(0.5, 0.34, 0, 0.15, 0, a, 0, 0, 0, -3, 0, 1); return c; }));
    const bush = join([...Array.from({ length: coarse ? 12 : 22 }, () => { const a = r01() * 6.283, v = r01(), c = Math.sqrt(1 - v * v), S = 0.42; return card(S, S, Math.sin(a) * c * 0.24, 0.2 + v * 0.26, Math.cos(a) * c * 0.24, a, -v * 1.1, r01() * 6.283, 0, 0.1, 0, 0.6 + v * 0.4); }), ...Array.from({ length: 16 }, (_, n) => { const a = n * 2.4, y = 0.2 + (n % 5) * 0.09, r = 0.36 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.3) / 0.36) ** 2)); return solid(tint(at(ico(0.05, 1), Math.sin(a) * r, y + 0.04, Math.cos(a) * r), 2.6, 0.2, 0.36)); })]);
    const ore = tint(at(lumpy(ico(0.5, 1), 0.28, 5, 1.7), 0, 0.22, 0), 1, 1, 1, 0.25, 0, 0.7);
    const nuggets = join(Array.from({ length: 7 }, (_, n) => { const a = n * 0.9, y = 0.28 + (n % 3) * 0.14; return at(lumpy(ico(0.1 + (n % 2) * 0.04, 0), 0.2, n, 5), Math.sin(a) * 0.36, y, Math.cos(a) * 0.36); }));
    const boulder = tint(at(lumpy(ico(0.62, 1), 0.3, 12, 1.5), 0, 0.18, 0), 1, 1, 1, 0.3, 0, 0.8);
    return { firs, oaks, tuft, bush, ore, nuggets, boulder };
  })();
  const world = (g: Game) => {
    if (worldOf === g.seed) return; worldOf = g.seed;
    const land = landOf(g), OUT = 26, STEPS = (N + OUT * 2) * 2, geo = new PlaneGeometry(N + OUT * 2, N + OUT * 2, STEPS, STEPS); geo.rotateX(-Math.PI / 2); geo.translate(N / 2, 0, N / 2);
    const p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(land, x, z) + (fbm(x * 0.9, z * 0.9, g.seed + 21, 2) - 0.5) * 0.12); uv.setXY(i, x / N, z / N); }
    geo.computeVertexNormals();
    for (const m of [landMesh, water, ...holders]) if (m) { scene.remove(m); m.geometry.dispose(); } holders.length = 0; nature.length = 0;
    const picture = landPicture(land, g.seed, coarse ? 512 : 1024, g.base), ground = lit(new MeshStandardMaterial({ map: picture, roughness: 1, metalness: 0 }), true);
    landMesh = new Mesh(geo, ground); landMesh.receiveShadow = true; scene.add(landMesh);
    const ripple = P.ripples.relief; ripple.repeat.set(34, 34);
    water = new Mesh(new PlaneGeometry(N + OUT * 2, N + OUT * 2).rotateX(-Math.PI / 2).translate(N / 2, 0, N / 2), std({ color: '#2d6f80', roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.78, normalMap: ripple, normalScale: new Vector2(0.8, 0.8), envMapIntensity: 2.2 })); water.receiveShadow = true; scene.add(water);
    mini = miniPicture(land);
    // What grows and lies on the land: one mesh per kind, drawn in one go.
    const spots: Record<string, number[]> = { fir: [], oak: [], bush: [], ore: [], boulder: [] };
    for (let i = 0; i < N * N; i++) { const k = land.kind[i], x = i % N, y = (i - x) / N; if (k === TREE) (fbm(x * 0.07, y * 0.07, g.seed + 77, 2) + (land.h[i] > 2.4 ? 0.12 : 0) > 0.52 ? spots.fir : spots.oak).push(i); else if (k === BERRY) spots.bush.push(i); else if (k === GOLD) spots.ore.push(i); else if (k === ROCK) spots.boulder.push(i); }
    // Everything that grows is cut into squares of the land, so that only what is near the picture is drawn.
    const PART = 16, plant = (all: number[], shape: BufferGeometry[], m: Material, size: [number, number], spread: number, dye: (t: number) => Color, counted = true, shadow = true, more = 1) => {
      const sorted = new Map<number, number[]>(); for (const i of all) { const v = shape.length > 1 ? Math.floor(land.tone[i] * 97) % shape.length : 0, key = (Math.floor((i % N) / PART) + Math.floor(i / N / PART) * 8) * 8 + v; (sorted.get(key) ?? sorted.set(key, []).get(key)!).push(i); }
      for (const [key, list] of sorted) {
        const mesh = new InstancedMesh(shape[key % 8].clone(), m, list.length * more); mesh.castShadow = shadow; mesh.receiveShadow = true;
        list.forEach((i, k) => { for (let e = 0; e < more; e++) {
          const n = k * more + e, t = more > 1 ? Math.random() : land.tone[i], t2 = more > 1 ? Math.random() : (t * 7.31) % 1, x = (i % N) + 0.5 + (t - 0.5) * spread, z = Math.floor(i / N) + 0.5 + (t2 - 0.5) * spread, s = size[0] + (size[1] - size[0]) * ((t2 * 3.7) % 1);
          mat.compose(pos.set(x, heightAt(land, x, z) - 0.03, z), quat.setFromEuler(eul.set(0, t * 40, 0)), scl.set(s, s * (0.88 + t * 0.3), s)); mesh.setMatrixAt(n, mat); mesh.setColorAt(n, dye(t));
          if (counted) nature.push({ mesh, n, i }); if (more > 1) (tufts.get(i) ?? tufts.set(i, []).get(i)!).push({ mesh, n });
        } });
        mesh.computeBoundingSphere(); if (counted) for (const i of list) if (!(g.left[i] > 0)) { const q = nature.find((o) => o.mesh === mesh && o.i === i)!; mesh.setMatrixAt(q.n, ZERO); q.n = -1; }
        mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; scene.add(mesh); holders.push(mesh);
      }
    };
    tufts.clear();
    plant(spots.fir, shapes.firs, M.needle, [0.95, 1.5], 0.5, (t) => col.setRGB(0.13 + t * 0.07, 0.22 + t * 0.09, 0.11 + t * 0.04));
    plant(spots.oak, shapes.oaks, M.foliage, [0.9, 1.35], 0.5, (t) => col.setRGB(0.17 + t * 0.15, 0.32 + t * 0.1, 0.09 + t * 0.05));
    plant(spots.bush, [shapes.bush], M.foliage, [0.95, 1.2], 0.3, () => col.setRGB(0.24, 0.36, 0.13));
    plant(spots.ore, [shapes.ore], M.rock, [0.9, 1.15], 0.1, (t) => col.setRGB(0.5 + t * 0.1, 0.47 + t * 0.1, 0.42 + t * 0.1));
    plant(spots.ore, [shapes.nuggets], M.nugget, [0.9, 1.15], 0.1, () => col.setRGB(1, 1, 1));
    plant(spots.boulder, [shapes.boulder], M.rock, [0.7, 1.5], 0.6, (t) => col.setRGB(0.5 + t * 0.14, 0.49 + t * 0.13, 0.45 + t * 0.12), false);
    if (!coarse) { const grass: number[] = []; for (let i = 0; i < N * N; i++) if (land.kind[i] === 0 && land.h[i] > 0.35) grass.push(i); plant(grass, [shapes.tuft], M.blade, [0.6, 1.25], 1.9, (t) => (t < 0.012 ? col.setRGB(0.6, 0.5, 0.16) : t > 0.995 ? col.setRGB(0.6, 0.6, 0.55) : col.setRGB(0.2 + t * 0.1, 0.27 + t * 0.07, 0.09)), false, false, 5); }
    shown.fill(0); target.set(g.base[0].x, 0, g.base[0].y - 1);
    for (const b of houses.values()) scene.remove(b.grp, b.scaf); houses.clear(); smooth.clear();
  };

  // ---------- people ----------
  const mk = (g: BufferGeometry, m: Material, n: number) => { const q = new InstancedMesh(g, m, n); q.instanceMatrix.setUsage(DynamicDrawUsage); q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; q.count = 0; q.setColorAt(0, col.set('#fff')); scene.add(q); return q; };
  // Bodies, arms and legs of every kind of people in both colours, and four horses: one mesh each.
  const figures = [0, 1].map((o) => Object.fromEntries((Object.keys(UNITS) as UKind[]).map((k) => { const f = figure(k, o); return [k, { body: mk(f.body, M.folk, 70), right: mk(f.right, M.folk, 70), left: mk(f.left, M.folk, 70), leg: mk(f.leg, M.folk, 140) }]; })) as Record<UKind, Record<'body' | 'right' | 'left' | 'leg', InstancedMesh>>);
  const COATS = [['#6a4326', '#1f1510'], ['#3a291d', '#15100c'], ['#8a6a48', '#d8c9a8'], ['#b9b2a4', '#6d675d']], horses = [0, 1].map((o) => COATS.map(([a, b]) => { const h = horse(o, a, b); return { body: mk(h.body, M.folk, 40), leg: mk(h.leg, M.folk, 160) }; }));
  const balls = mk(new SphereGeometry(0.5, 10, 8), M.body, 90), woods = mk(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), M.body, 500), moving = [...figures.flatMap((f) => Object.values(f).flatMap((q) => Object.values(q))), ...horses.flat().flatMap((q) => [q.body, q.leg]), balls, woods];
  const count = new Map<InstancedMesh, number>(), root = new Matrix4();
  const put = (q: InstancedMesh, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, c: Color) => { const n = count.get(q) ?? 0; if (n >= q.instanceMatrix.count) return; mat.compose(pos.set(x, y, z), quat.setFromEuler(eul.set(rx, ry, rz)), scl.set(sx, sy, sz)).premultiply(root); q.setMatrixAt(n, mat); q.setColorAt(n, c); count.set(q, n + 1); };
  const cc = (h: string) => new Color(h), WOODC = cc('#6b4a2a'), SACK: Record<string, Color> = { wood: cc('#7a5a34'), gold: cc('#e8be4a'), food: cc('#8c2f3c') }, WHITE = cc('#ffffff'), TEAMC = TEAM.map(cc), SHADES = [1, 0.9, 1.08, 0.96, 1.04].map((v) => new Color(v, v, v));
  const smooth = new Map<number, { x: number; y: number; f: number; t: number; seen: number }>();
  const person = (u: Unit, s: { x: number; y: number; f: number; t: number }, land: ReturnType<typeof landOf>) => {
    const rider = u.k === 'knight', S = rider ? 1.32 : 1.4, walking = u.act === 'walk', ph = s.t * (rider ? 11 : 9.5) + u.id, sw = walking ? Math.sin(ph) : 0, F = figures[u.o][u.k], tone = SHADES[u.id % 5];
    root.compose(pos.set(s.x, heightAt(land, s.x, s.y), s.y), quat.setFromEuler(eul.set(0, s.f, 0)), scl.set(S, S, S));
    let up = 0;
    if (rider) {
      const h = horses[u.o][u.id % 4], bounce = walking ? Math.abs(Math.cos(ph)) * 0.03 : 0; up = SADDLE + bounce;
      put(h.body, 0, bounce, 0, walking ? Math.sin(ph) * 0.05 : 0, 0, 0, 1, 1, 1, tone);
      for (const [x, z, k] of [[-0.062, 0.21, 0], [0.062, 0.21, 0.9], [-0.062, -0.22, 3], [0.062, -0.22, 3.9]]) put(h.leg, x, 0.385 + bounce * 0.5, z, walking ? Math.sin(ph + k) * 0.62 : 0, 0, 0, 1, 1, 1, tone);
      for (const k of [-1, 1]) put(F.leg, k * 0.075, HIP + up, 0.01, -0.85, 0, k * 0.42, 1, 1, 1, tone);
    } else {
      up = walking ? Math.abs(Math.cos(ph)) * 0.014 : 0;
      for (const k of [-1, 1]) put(F.leg, k * 0.042, HIP + up, 0, u.act === 'fight' ? k * -0.32 : u.act === 'work' ? k * 0.2 : sw * k * 0.62, 0, 0, 1, 1, 1, tone);
    }
    // The body leans into the work and turns with the steps; the right arm swings the axe or the sword.
    const breath = Math.sin(s.t * 1.7 + u.id) * 0.012, hit = u.act === 'fight' ? 1 - Math.min(1, u.cd / UNITS[u.k].cd) : 0, chop = Math.sin(s.t * 7 + u.id);
    const lean = u.act === 'work' ? 0.2 + chop * 0.1 : walking && !rider ? 0.07 : breath, twist = u.act === 'fight' && u.k !== 'archer' ? (hit < 0.2 ? 0.45 - hit * 4 : -0.35 + hit * 0.8) : sw * 0.09;
    let ra = walking && !rider ? -sw * 0.5 : -0.12, la = walking && !rider ? sw * 0.5 : 0.05;
    if (rider) { ra = -0.5; la = -0.75; }
    if (u.act === 'fight') { if (u.k === 'archer') { la = -1.5; ra = hit < 0.12 ? -1.5 : -1.35; } else ra = hit < 0.2 ? -2.7 + hit * 11 : -0.5 - (hit - 0.2) * 2.75; }
    else if (u.act === 'work') { ra = -1.35 + chop * 0.75; la = -0.7 + chop * 0.35; } else if (u.k === 'sword') la = -0.45;
    put(F.body, 0, up, 0, lean, twist, 0, 1, 1, 1, tone);
    const sy = SHOULDER * Math.cos(lean) + up, sz = SHOULDER * Math.sin(lean), cx = WIDE * Math.cos(twist), cz = WIDE * Math.sin(twist);
    put(F.right, cx + 0.012, sy, sz - cz, ra, twist, 0.1, 1, 1, 1, tone); put(F.left, -cx - 0.012, sy, sz + cz, la, twist, -0.1, 1, 1, 1, tone);
    if (u.k === 'villager' && u.load > 0 && u.carry && u.act !== 'work') put(balls, 0, 0.5 + up, -0.13, 0.2, 0, 0, 0.17, 0.22, 0.15, SACK[u.carry]);
  };

  // ---------- houses, marks, smoke ----------
  const houses = new Map<number, { grp: Group; scaf: Group; b: Building; y: number }>();
  const rings = new InstancedMesh(new RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, fog: false }), 220); rings.frustumCulled = false; rings.renderOrder = 3; rings.setColorAt(0, WHITE); scene.add(rings);
  const ghost = new Mesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false })); ghost.visible = false; scene.add(ghost);
  const pings: { x: number; y: number; t: number; c: Color }[] = [];
  const PUFFS = 260, pp = new Float32Array(PUFFS * 3), pi = new Float32Array(PUFFS * 3), pv = new Float32Array(PUFFS * 4); let pn = 0;
  const puffGeo = new BufferGeometry(); puffGeo.setAttribute('position', new BufferAttribute(pp, 3).setUsage(DynamicDrawUsage)); puffGeo.setAttribute('aInfo', new BufferAttribute(pi, 3).setUsage(DynamicDrawUsage));
  const puffMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { uMap: { value: P.puff }, uScale: { value: 400 } },
    vertexShader: 'attribute vec3 aInfo; varying vec3 vI; uniform float uScale; void main() { vI = aInfo; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = aInfo.y * (.5 + aInfo.x) * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D uMap; varying vec3 vI; void main() { if (vI.x >= 1.) discard; float a = texture2D(uMap, gl_PointCoord).a * (1. - vI.x) * .7; gl_FragColor = vec4(vec3(vI.z), a); }' });
  const puffs = new Points(puffGeo, puffMat); puffs.frustumCulled = false; puffs.renderOrder = 4; scene.add(puffs); pi.fill(1); void AdditiveBlending;
  const puff = (x: number, y: number, z: number, size: number, shade: number, up = 0.5, spread = 0.25) => { const n = pn++ % PUFFS; pp[n * 3] = x; pp[n * 3 + 1] = y; pp[n * 3 + 2] = z; pi[n * 3] = 0; pi[n * 3 + 1] = size; pi[n * 3 + 2] = shade; pv[n * 4] = (Math.random() - 0.5) * spread; pv[n * 4 + 1] = up * (0.6 + Math.random() * 0.6); pv[n * 4 + 2] = (Math.random() - 0.5) * spread; pv[n * 4 + 3] = 0.6 + Math.random() * 0.5; };

  const ctx = over.getContext('2d')!; let W = 1, H = 1, ratio = 1, smokeAt = 0, natureAt = 0, clockT = 0, lower = 1, slowSince = 0, lastAt = 0, mean = 16;
  const fit = () => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; ratio = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2) * lower; if (w === W && h === H && over.width === Math.round(w * ratio)) return; W = w; H = h; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); over.width = Math.round(w * ratio); over.height = Math.round(h * ratio); camera.aspect = w / h; camera.updateProjectionMatrix(); puffMat.uniforms.uScale.value = h * ratio * 0.9; };
  const place = () => { target.x = Math.min(N - 3, Math.max(3, target.x)); target.z = Math.min(N - 2, Math.max(4, target.z)); camera.position.set(target.x, target.y + dist * Math.sin(PITCH), target.z + dist * Math.cos(PITCH)); camera.lookAt(target); camera.updateMatrixWorld(); };
  const v3 = new Vector3(), screen = (x: number, y: number, z: number) => { v3.set(x, y, z).project(camera); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, on: v3.z < 1 }; };
  /** Where a point of the screen meets the land. */
  const groundAt = (px: number, py: number, land: ReturnType<typeof landOf>) => {
    const o = camera.position, d = v3.set(px / W * 2 - 1, 1 - py / H * 2, 0.5).unproject(camera).sub(o).normalize().clone(), hAt = (t: number) => o.y + d.y * t - Math.max(0, heightAt(land, o.x + d.x * t, o.z + d.z * t));
    let a = 0, b = 0; for (let t = 2; t < 240; t += 0.6) { if (hAt(t) <= 0) { b = t; break; } a = t; } if (!b) b = a + 1;
    for (let n = 0; n < 10; n++) { const m = (a + b) / 2; if (hAt(m) > 0) a = m; else b = m; }
    return { x: o.x + d.x * b, y: o.z + d.z * b };
  };

  const draw = (g: Game, dt: number, hud: Hud) => {
    world(g); fit(); clockT += dt;
    // A device that cannot keep up gets a less sharp picture, step by step, and in the end shadows that lag a little.
    const now = performance.now(), took = now - lastAt; lastAt = now; if (took < 400) mean += (took - mean) * 0.05;
    if (mean < 30 || lower <= 0.55) slowSince = now; else if (now - slowSince > 2500) { lower *= 0.8; slowSince = now; mean = 16; }
    renderer.shadowMap.autoUpdate = lower > 0.6 || view.frames % 3 === 0;
    const land = landOf(g), vis = visOf(g);
    target.y += (Math.max(0, heightAt(land, target.x, target.z)) - target.y) * Math.min(1, dt * 4); place();
    const r = dist * 0.95 + 8; sun.position.copy(target).addScaledVector(SUN, 70); sun.target.position.copy(target); const sc = sun.shadow.camera; if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 10; sc.far = 150; sc.updateProjectionMatrix(); }
    if (water) { const n = (water.material as MeshStandardMaterial).normalMap!; n.offset.set(clockT * 0.012, clockT * 0.007); }
    uTime.value = clockT;
    // What is seen comes up softly.
    let changed = false; for (let i = 0; i < N * N; i++) { const want = vis[i] === 2 ? 255 : vis[i] ? 128 : 0, d = want - shown[i]; if (d) { shown[i] = Math.abs(d) < 3 ? want : shown[i] + d * Math.min(1, dt * 5); fowData[i] = shown[i]; changed = true; } } if (changed) fowTex.needsUpdate = true;
    if (clockT - natureAt > 0.25) { natureAt = clockT; for (const q of nature) if (q.n >= 0 && !(g.left[q.i] > 0)) { q.mesh.setMatrixAt(q.n, ZERO); q.mesh.instanceMatrix.needsUpdate = true; q.n = -1; puff((q.i % N) + 0.5, heightAt(land, (q.i % N) + 0.5, Math.floor(q.i / N) + 0.5) + 0.4, Math.floor(q.i / N) + 0.5, 1.2, 0.6); } }
    // People.
    count.clear(); let nr = 0; const ring = (x: number, z: number, s: number, c: Color) => { if (nr >= 220) return; mat.compose(pos.set(x, Math.max(0, heightAt(land, x, z)) + 0.06, z), quat.identity(), scl.set(s, 1, s)); rings.setMatrixAt(nr, mat); rings.setColorAt(nr++, c); };
    const bars: { x: number; y: number; w: number; v: number; o: number }[] = [], live = new Set<number>(), sel = new Set(hud.sel);
    for (const u of g.units) {
      let s = smooth.get(u.id); if (!s) { s = { x: u.x, y: u.y, f: u.f, t: 0, seen: 0 }; smooth.set(u.id, s); }
      live.add(u.id); const k = Math.min(1, dt * 13); s.x += (u.x - s.x) * k; s.y += (u.y - s.y) * k; let df = u.f - s.f; df = Math.atan2(Math.sin(df), Math.cos(df)); s.f += df * Math.min(1, dt * 10); s.t += dt;
      if (u.o && vis[Math.floor(u.y) * N + Math.floor(u.x)] < 2) continue;
      person(u, s, land);
      const picked = sel.has(u.id); if (picked) ring(s.x, s.y, u.k === 'knight' ? 0.52 : 0.38, u.o ? TEAMC[1] : WHITE);
      if (u.hp < UNITS[u.k].hp) { const p = screen(s.x, heightAt(land, s.x, s.y) + (u.k === 'knight' ? 1.55 : 1.2), s.y); if (p.on) bars.push({ x: p.x, y: p.y, w: 26, v: u.hp / UNITS[u.k].hp, o: u.o }); }
    }
    for (const id of smooth.keys()) if (!live.has(id)) smooth.delete(id);
    for (const s of g.shots) { const t = s.t / s.T, x = s.x + (s.tx - s.x) * t, z = s.y + (s.ty - s.y) * t, arc = (q: number) => heightAt(land, s.x, s.y) * (1 - q) + heightAt(land, s.tx, s.ty) * q + 0.6 + s.high * (1 - q) + Math.sin(q * Math.PI) * 1.4, y = arc(t), y2 = arc(t + 0.05), n = count.get(woods) ?? 0; if (n >= 500) break; v3.set((s.tx - s.x) * 0.05, y2 - y, (s.ty - s.y) * 0.05).normalize(); mat.compose(pos.set(x, y, z), quat.setFromUnitVectors(scl.set(0, 1, 0), v3), scl.set(0.025, 0.5, 0.025)); woods.setMatrixAt(n, mat); woods.setColorAt(n, WOODC); count.set(woods, n + 1); }
    for (const q of moving) { q.count = count.get(q) ?? 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; }
    // Houses: what is being built rises inside its scaffold, what burns smokes.
    const smoke = clockT - smokeAt > 0.14; if (smoke) smokeAt = clockT;
    for (const b of g.builds) {
      if (b.o && !b.seen) continue;
      let h = houses.get(b.id); const s = sizeOf(b), m = midOf(b);
      if (!h) { let lo = 1e9; for (let y = b.y; y <= b.y + s; y++) for (let x = b.x; x <= b.x + s; x++) lo = Math.min(lo, heightAt(land, x, y)); const y = b.k === 'farm' ? heightAt(land, m.x, m.y) + 0.08 : lo + 0.42; h = { grp: model(b.k, b.o), scaf: scaffold(s), b, y }; h.grp.position.set(m.x, y, m.y); h.scaf.position.set(m.x, y, m.y); if (b.k === 'house') h.grp.rotation.y = (b.id % 4) * Math.PI / 2; scene.add(h.grp, h.scaf); houses.set(b.id, h);
        // Trodden earth round the walls, and no grass inside them.
        for (let Y = b.y; Y < b.y + s; Y++) for (let X = b.x; X < b.x + s; X++) for (const q of tufts.get(Y * N + X) ?? []) { q.mesh.setMatrixAt(q.n, ZERO); q.mesh.instanceMatrix.needsUpdate = true; }
        const D = s * 1.9, dg = new PlaneGeometry(D, D, 12, 12).rotateX(-Math.PI / 2), dp = dg.getAttribute('position'); for (let n = 0; n < dp.count; n++) dp.setY(n, heightAt(land, m.x + dp.getX(n), m.y + dp.getZ(n)) + 0.07 - y); dg.computeVertexNormals(); const dm = new Mesh(dg, M.dirt); dm.receiveShadow = true; dm.renderOrder = 1; if (b.k === 'house') dm.rotation.y = -h.grp.rotation.y; h.grp.add(dm); }
      h.b = b; h.grp.scale.y = b.built ? 1 : Math.max(0.08, b.prog); h.scaf.visible = !b.built && b.k !== 'farm';
      const hurt = b.hp / BUILDS[b.k].hp;
      if (b.built && hurt < 0.6 && smoke && vis[Math.floor(m.y) * N + Math.floor(m.x)] === 2) puff(m.x + (Math.random() - 0.5) * s * 0.5, h.y + 1.2 + Math.random(), m.y + (Math.random() - 0.5) * s * 0.4, hurt < 0.3 ? 2.6 : 1.7, hurt < 0.3 ? 0.12 : 0.3, 1.5);
      if (hud.selB === b.id) ring(m.x, m.y, s * 0.74, b.o ? TEAMC[1] : WHITE);
      if (hud.selB === b.id || hurt < 1 || !b.built) { const p = screen(m.x, h.y + (b.k === 'farm' ? 0.8 : b.k === 'tower' ? 5.2 : b.k === 'hall' ? 4.2 : 2.3), m.y); if (p.on) bars.push({ x: p.x, y: p.y, w: 44, v: hurt, o: b.built ? b.o : 2 }); }
    }
    for (const [id, h] of houses) if (!g.builds.includes(h.b)) { scene.remove(h.grp, h.scaf); h.grp.traverse((q) => (q as Mesh).geometry?.dispose()); h.scaf.traverse((q) => (q as Mesh).geometry?.dispose()); houses.delete(id); }
    for (let i = pings.length - 1; i >= 0; i--) { const p = pings[i]; p.t += dt; if (p.t > 0.6) pings.splice(i, 1); else ring(p.x, p.y, 0.7 - p.t, p.c); }
    rings.count = nr; rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    const gh = hud.ghost; ghost.visible = !!gh; if (gh) { const s = sizeOf(gh.k); ghost.scale.set(s, 1.2, s); ghost.position.set(gh.x + s / 2, Math.max(0, heightAt(land, gh.x + s / 2, gh.y + s / 2)), gh.y + s / 2); (ghost.material as MeshBasicMaterial).color.set(gh.ok ? '#52d46a' : '#e0463c'); }
    for (let n = 0; n < PUFFS; n++) if (pi[n * 3] < 1) { pi[n * 3] = Math.min(1, pi[n * 3] + dt / (1.6 * pv[n * 4 + 3])); pp[n * 3] += pv[n * 4] * dt; pp[n * 3 + 1] += pv[n * 4 + 1] * dt; pp[n * 3 + 2] += pv[n * 4 + 2] * dt; }
    puffGeo.attributes.position.needsUpdate = true; puffGeo.attributes.aInfo.needsUpdate = true;
    renderer.render(scene, camera); view.frames++;
    // Over the picture: how much life is left, and the frame that gathers people.
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, W, H);
    for (const q of bars) { ctx.fillStyle = 'rgba(12,14,18,.75)'; ctx.fillRect(q.x - q.w / 2 - 1, q.y - 3, q.w + 2, 6); ctx.fillStyle = q.o === 2 ? '#e8c14a' : q.v > 0.55 ? '#5fd35a' : q.v > 0.28 ? '#f0b83a' : '#ec4b3c'; ctx.fillRect(q.x - q.w / 2, q.y - 2, q.w * Math.max(0, Math.min(1, q.v)), 4); }
    if (hud.box) { const [x0, y0, x1, y1] = hud.box; ctx.strokeStyle = '#eafff0'; ctx.lineWidth = 1.5; ctx.fillStyle = 'rgba(120,255,160,.14)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }
  };

  const view: View = {
    draw, fit, world, frames: 0,
    pan: (dx, dy) => { const k = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / H; target.x += dx * k; target.z += dy * k / Math.sin(PITCH); },
    zoom: (f) => { dist = Math.min(coarse ? 34 : 40, Math.max(9, dist * f)); },
    look: (x, y) => { target.x = x; target.z = y; },
    pick: (px, py, pad, g) => {
      const land = landOf(g), vis = visOf(g); let best = pad, unit: number | undefined;
      for (const u of g.units) { if (u.o && vis[Math.floor(u.y) * N + Math.floor(u.x)] < 2) continue; const s = smooth.get(u.id) ?? u, p = screen(s.x, heightAt(land, s.x, s.y) + 0.45, s.y), d = Math.hypot(p.x - px, (p.y - py) * 0.7); if (p.on && d < best) { best = d; unit = u.id; } }
      return { ...groundAt(px, py, land), unit };
    },
    at: (x, y, g) => screen(x, Math.max(0, heightAt(landOf(g), x, y)), y),
    inBox: (g, [x0, y0, x1, y1]) => { const land = landOf(g), a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1); return g.units.filter((u) => { if (u.o) return false; const p = screen(u.x, heightAt(land, u.x, u.y) + 0.4, u.y); return p.on && p.x >= a && p.x <= b && p.y >= c && p.y <= d; }).map((u) => u.id); },
    ping: (x, y, c) => { pings.push({ x, y, t: 0, c: new Color(c) }); },
    happened: (g, e) => {
      if (e.o && visOf(g)[Math.floor(e.y) * N + Math.floor(e.x)] < 2) return; const h = heightAt(landOf(g), e.x, e.y);
      if (e.t === 'die') for (let n = 0; n < 5; n++) puff(e.x, h + 0.3, e.y, 1.1, 0.55, 0.5, 0.8);
      else if (e.t === 'fall') for (let n = 0; n < 26; n++) puff(e.x + (Math.random() - 0.5) * 3, h + Math.random() * 1.5, e.y + (Math.random() - 0.5) * 3, 3, 0.25 + Math.random() * 0.4, 1.2, 1.6);
      else if (e.t === 'built') for (let n = 0; n < 8; n++) puff(e.x + (Math.random() - 0.5) * 2, h + 0.2, e.y + (Math.random() - 0.5) * 2, 1.5, 0.8, 0.4, 1);
    },
    mini: (cv, g) => {
      if (!mini) return; const c = cv.getContext('2d')!, S = cv.width, k = S / N, vis = visOf(g), land = landOf(g);
      c.imageSmoothingEnabled = false; c.drawImage(mini, 0, 0, S, S);
      c.fillStyle = 'rgba(6,10,16,.9)'; for (let y = 0; y < N; y++) for (let x = 0; x < N;) { if (vis[y * N + x]) { x++; continue; } let e = x; while (e < N && !vis[y * N + e]) e++; c.fillRect(x * k, y * k, (e - x) * k, k + 0.5); x = e; }
      for (const b of g.builds) if (!b.o || b.seen) { c.fillStyle = b.o ? '#ff5a4a' : '#6fb4ff'; const s = sizeOf(b); c.fillRect(b.x * k, b.y * k, s * k, s * k); }
      for (const u of g.units) if (!u.o || vis[Math.floor(u.y) * N + Math.floor(u.x)] === 2) { c.fillStyle = u.o ? '#ff7a6a' : '#ffffff'; c.fillRect(u.x * k - 1, u.y * k - 1, 2.4, 2.4); }
      c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.beginPath(); [[0, 0], [W, 0], [W, H], [0, H]].forEach(([x, y], n) => { const p = groundAt(x, y, land); if (n) c.lineTo(p.x * k, p.y * k); else c.moveTo(p.x * k, p.y * k); }); c.closePath(); c.stroke();
    },
    stats: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
    bare: () => { for (const m of holders) m.visible = false; sun.castShadow = false; },
    dispose: () => { scene.traverse((q) => { const m = q as Mesh; m.geometry?.dispose(); }); for (const m of Object.values(M).flat()) { const q = m as MeshStandardMaterial; q.map?.dispose(); q.normalMap?.dispose(); q.dispose(); } for (const s of Object.values(P)) { if ('map' in s) { s.map.dispose(); s.relief.dispose(); } else (s as Texture).dispose(); } scene.environment?.dispose(); fowTex.dispose(); renderer.dispose(); },
  };
  place();
  return view;
}
