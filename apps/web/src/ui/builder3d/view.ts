// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DataArrayTexture, DoubleSide, EdgesGeometry, Group, HemisphereLight, DirectionalLight, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, LineBasicMaterial, LineSegments, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Sprite, SpriteMaterial, Object3D, PerspectiveCamera, RGBAFormat, Scene, ShaderMaterial, Sphere, SphereGeometry, SRGBColorSpace, CanvasTexture, PlaneGeometry, Vector3, WebGLRenderer, type Material } from 'three';
import { ACROSS, CHUNK, DAY_S, EYE, OUT, SEA, SIZE, WATER, at, cell, daylight, hold, inside, isCube, isDoor, isNight, isPlant, look, tool as toolNow, toolOf, CHART, ISLES, isleAt, type Game, type Happened, type Kind } from '../../lib/games/builder';
import { TILE, TILES, DUSTY, signCanvas, tileData, toolCanvas } from './tiles';
import { oneCube, partOf } from './mesh';

/**
 * The picture of Builder with three.js. The world is drawn part by part with one small shader: light was worked out
 * by the rules (lib/games/builder.ts), so nothing here casts a shadow and an ordinary phone keeps up. Creatures are
 * round, made of a few simple shapes with a dark line around them.
 */
/** Somebody else on the island. `n` gives the colour. */
export interface Friend { n: number; id: string; name: string; x: number; y: number; z: number; yaw: number; pitch: number; boat: boolean; out: boolean; hurt: boolean; digs: boolean; hold: number; step: number }
export const FRIENDS = ['#ff7a59', '#2f9ff0', '#8a63e0', '#2fae5a'];
export interface View { /** The others who play here. */ friends: Friend[]; draw: (g: Game, dt: number, input: { dig: boolean; dir: [number, number, number] | null }, still: boolean) => void; happened: (g: Game, o: Happened) => void; fit: () => void; ray: (x: number, y: number) => [number, number, number]; world: (g: Game, told: (done: number) => boolean) => Promise<boolean>; dispose: () => void }
/** A colour for the shaders here, whose numbers go to the screen as they are. */
const raw = (c: string) => new Color().setStyle(c, LinearSRGBColorSpace);
const wait = () => new Promise<void>((r) => setTimeout(r));

const LIGHT = /* glsl */`
uniform vec3 uDay; uniform vec3 uFog; uniform vec2 uFar; uniform float uTime;
float curve(float v) { return v * v * .82 + v * .18; }
vec3 light(float sky, float lamp) { return max(uDay * curve(sky), vec3(1.12, .92, .62) * curve(lamp)) + vec3(.13, .13, .17); }
`;
const CUBES_V = /* glsl */`
precision highp float; attribute vec4 aAt; attribute vec4 aLit; varying vec3 vUv; varying vec3 vL; varying float vD;
${LIGHT}
void main() {
  float c = aLit.w; vUv = vec3(c == 1. || c == 2. ? 1. : 0., c > 1.5 ? 1. : 0., aAt.w); vL = light(aLit.x / 255., aLit.y / 255.) * (aLit.z / 255.);
  #ifdef HELD
  vec4 p = modelViewMatrix * vec4(position, 1.); vD = 0.;
  #else
  vec4 p = modelViewMatrix * vec4(aAt.xyz * vec3(.125, .25, .125), 1.); vD = length(p.xyz);
  #endif
  gl_Position = projectionMatrix * p;
}`;
const CUBES_F = /* glsl */`
precision highp float; precision highp sampler2DArray; uniform sampler2DArray uTiles; varying vec3 vUv; varying vec3 vL; varying float vD;
${LIGHT}
void main() { vec4 q = texture(uTiles, vec3(vUv.xy, floor(vUv.z + .5))); if (q.a < .5) discard; vec3 col = min(q.rgb * vL, vec3(1.)); gl_FragColor = vec4(mix(col, uFog, smoothstep(uFar.x, uFar.y, vD)), 1.); }`;

export async function builder3d(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, coarse: boolean): Promise<View> {
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true }); renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene(), camera = new PerspectiveCamera(70, 1, 0.08, 420); camera.rotation.order = 'YXZ'; scene.add(camera);
  const tiles = new DataArrayTexture(tileData(), TILE, TILE, TILES); tiles.format = RGBAFormat; tiles.magFilter = LinearFilter; tiles.minFilter = LinearMipmapLinearFilter; tiles.generateMipmaps = true; tiles.anisotropy = coarse ? 2 : 8; tiles.needsUpdate = true;
  const shared = { uTiles: { value: tiles }, uDay: { value: new Color(1, 1, 1) }, uFog: { value: raw('#bfe6fb') }, uFar: { value: { x: 0, y: 0 } }, uTime: { value: 0 } };
  const skin = new ShaderMaterial({ uniforms: shared, vertexShader: CUBES_V, fragmentShader: CUBES_F });
  const heldSkin = new ShaderMaterial({ uniforms: { ...shared, uDay: { value: new Color(1, 1, 1) } }, vertexShader: CUBES_V, fragmentShader: CUBES_F, defines: { HELD: 1 }, side: DoubleSide });
  // The sea: the same water inside the world and round it, denser the further out.
  const sea = new ShaderMaterial({
    uniforms: { ...shared }, transparent: true, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */`precision highp float; attribute vec4 aAt; varying vec3 vP; varying float vS; void main() { vec4 w = modelMatrix * vec4(aAt.x * .125, aAt.y * .25 - .14, aAt.z * .125, 1.); vP = w.xyz; vS = aAt.w / 255.; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`precision highp float; varying vec3 vP; varying float vS; ${LIGHT}
      void main() { vec2 q = vP.xz, m = abs(q - vec2(${SIZE / 2}.)); float vD = length(vP - cameraPosition), r = length(m), rim = smoothstep(${(SIZE * 0.31).toFixed(1)}, ${(SIZE * 0.42).toFixed(1)}, max(m.x, m.y)), out1 = max(rim, smoothstep(${(SIZE * 0.44).toFixed(1)}, ${(SIZE * 0.55).toFixed(1)}, r));
        float a = sin(q.x * 1.1 + uTime * .9 + sin(q.y * .7 + uTime * .5) * 1.4), b = sin(q.y * 1.4 - uTime * .7 + sin(q.x * .6 - uTime * .4) * 1.6);
        float line = smoothstep(.82, .97, a * b) * (1. - smoothstep(18., 60., vD)); vec3 col = mix(vec3(.18, .74, .86), vec3(.07, .47, .77), out1);
        col = mix(col, vec3(.93, 1., 1.), line * .55) * light(vS, 0.); gl_FragColor = vec4(mix(col, uFog, smoothstep(uFar.x * 1.2, uFar.y * 1.5, vD)), mix(.66, 1., max(out1, smoothstep(30., 90., vD) * .6))); }`,
  });

  // All faces share one list of corners.
  let quads = 0, index = new BufferAttribute(new Uint32Array(0), 1);
  const enough = (n: number) => { if (n <= quads) return; quads = Math.max(8192, Math.ceil(n * 1.5)); const a = new Uint32Array(quads * 6); for (let i = 0; i < quads; i++) a.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); index = new BufferAttribute(a, 1); for (const p of parts) for (const m of [p.solid, p.water]) m.geometry.setIndex(index); };
  const parts = Array.from({ length: ACROSS * ACROSS }, (_, i) => {
    const mk = (m: Material) => { const q = new Mesh(new BufferGeometry(), m); q.position.set((i % ACROSS) * CHUNK, 0, Math.floor(i / ACROSS) * CHUNK); q.matrixAutoUpdate = false; q.updateMatrix(); q.visible = false; scene.add(q); return q; };
    const solid = mk(skin), water = mk(sea); water.renderOrder = 2; return { solid, water };
  });
  const paint = (g: Game, i: number) => {
    const p = partOf(g.world, i % ACROSS, Math.floor(i / ACROSS)), { solid, water } = parts[i]; enough(Math.max(p.quads, p.water.length / 16));
    const set = (m: Mesh, n: number, data: [string, Uint8Array][], low: number, high: number) => { m.geometry.dispose(); const q = new BufferGeometry(); for (const [name, d] of data) q.setAttribute(name, new BufferAttribute(d, 4)); q.setIndex(index); q.setDrawRange(0, n * 6); q.boundingSphere = new Sphere(new Vector3(CHUNK / 2, (low + high) / 2, CHUNK / 2), Math.hypot(CHUNK * 0.71, (high - low) / 2 + 1)); m.geometry = q; };
    set(solid, p.quads, [['aAt', p.pos], ['aLit', p.lit]], p.low, p.high); set(water, p.water.length / 16, [['aAt', p.water]], SEA, SEA + 1);
  };
  // The sea all round, as four wide strips.
  { const R = 420, a: number[] = [], strip = (x0: number, z0: number, x1: number, z1: number) => a.push(...[[x0, z1], [x1, z1], [x1, z0], [x0, z0]].flatMap(([x, z]) => [x * 8, (SEA + 1) * 4, z * 8, 255])); strip(-R, -R, SIZE + R, 0); strip(-R, SIZE, SIZE + R, SIZE + R); strip(-R, 0, 0, SIZE); strip(SIZE, 0, SIZE + R, SIZE); const q = new BufferGeometry(); q.setAttribute('aAt', new BufferAttribute(new Float32Array(a), 4)); q.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11, 12, 13, 14, 12, 14, 15]); const m = new Mesh(q, sea); m.frustumCulled = false; m.renderOrder = 2; scene.add(m); }

  // The sky: colours from the horizon up, a sun with a warm ring, a moon, stars.
  const heaven = { uTop: { value: new Color() }, uLow: { value: new Color() }, uSun: { value: new Vector3() }, uDark: { value: 0 } };
  const dome = new Mesh(new SphereGeometry(300, 32, 20), new ShaderMaterial({ uniforms: heaven, side: BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: /* glsl */`precision highp float; varying vec3 vP; uniform vec3 uTop, uLow, uSun; uniform float uDark;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
    void main() { vec3 d = normalize(vP); vec3 col = mix(uLow, uTop, smoothstep(-.02, .55, d.y)); float s = dot(d, uSun);
      col = mix(col, vec3(1., .78, .42), smoothstep(.8, 1., s) * .35 * step(-.2, uSun.y)); col = mix(col, vec3(1., .72, .2), smoothstep(.9945, .9952, s)); col = mix(col, vec3(1., .93, .5), smoothstep(.9958, .9964, s));
      float m = dot(d, -uSun); vec3 e = d * 90., c = floor(e); float h = hash(c); vec3 o = fract(e) - .5; col += uDark * step(.985, h) * smoothstep(.34, .1, length(o)) * vec3(1., .96, .8) * smoothstep(0., .2, d.y);
      float moon = smoothstep(.9962, .9968, m), bite = smoothstep(.9962, .9968, dot(d, normalize(-uSun + vec3(.045, .03, 0.)))); col = mix(col, vec3(1., .97, .84), moon * (1. - bite * .82)); gl_FragColor = vec4(col, 1.); }` }));
  dome.renderOrder = -2; dome.frustumCulled = false; scene.add(dome);
  // Flat little clouds that drift by.
  const cloudM = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, fog: false }), clouds = new InstancedMesh(new BoxGeometry(1, 1, 1), cloudM, 60); clouds.frustumCulled = false; scene.add(clouds);
  const o3 = new Object3D(); { const r = (n: number) => { const v = Math.sin(n * 91.7) * 4371.3; return v - Math.floor(v); }; for (let i = 0; i < 60; i++) { const c = Math.floor(i / 5), q = i % 5; o3.position.set(r(c) * 340 - 170 + (q - 2) * 7, 70 + r(c + 40) * 14 + (q % 2) * 1.6, r(c + 80) * 340 - 170 + (r(i + 200) - 0.5) * 11); o3.scale.set(11 + r(i) * 8, 2.6 + r(i + 99) * 1.6, 8 + r(i + 60) * 6); o3.updateMatrix(); clouds.setMatrixAt(i, o3.matrix); } }

  // The creatures.
  const hemi = new HemisphereLight('#ffffff', '#8f86a8', 2.4), sun = new DirectionalLight('#fff4dd', 1.5); sun.position.set(0.6, 1, 0.5); scene.add(hemi, sun);
  const coat = new MeshLambertMaterial({ vertexColors: true }), ink = new MeshBasicMaterial({ color: '#241c33', side: BackSide });
  const G3 = { ball: new SphereGeometry(1, 16, 11), cone: new ConeGeometry(1, 1, 10), pill: new CapsuleGeometry(1, 0.9, 5, 14), box: new BoxGeometry(1, 1, 1), ring: new CylinderGeometry(1, 1, 1, 14) };
  type V3 = [number, number, number];
  /**
   * One limb of a creature. Its shapes are melted into one coloured body and one dark line round it, so that a limb
   * costs two drawings, however many shapes it has.
   */
  const limb = (name: string, at3: V3, make: (add: (geo: keyof typeof G3, col: string, p: V3, s: V3, line?: number, turn?: V3) => void) => void) => {
    const seen: number[][] = [[], [], []], line: number[][] = [[], []], idx: number[] = [], idl: number[] = [], m = new Matrix4(), tintC = new Color(), v = new Vector3();
    make((geo, col, p, sz, w = 0, turn = [0, 0, 0]) => {
      const q = G3[geo], P = q.getAttribute('position'), N = q.getAttribute('normal'), I = q.index!; tintC.set(col); o3.position.set(...p); o3.rotation.set(...turn);
      const put = (grow: number, to: number[], ids: number[], full: boolean) => {
        o3.scale.set(sz[0] + grow, sz[1] + grow, sz[2] + grow); o3.updateMatrix(); m.copy(o3.matrix); const from = to.length / 3; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); to.push(v.x, v.y, v.z); if (full) { v.fromBufferAttribute(N, i); v.set(v.x / o3.scale.x, v.y / o3.scale.y, v.z / o3.scale.z).applyEuler(o3.rotation).normalize(); seen[1].push(v.x, v.y, v.z); seen[2].push(tintC.r, tintC.g, tintC.b); } else line[1].push(0, 1, 0); }
        for (let i = 0; i < I.count; i++) ids.push(from + I.getX(i));
      };
      put(0, seen[0], idx, true); if (w) put(w, line[0], idl, false);
    });
    const out = new Group(); out.name = name; out.position.set(...at3);
    const mk = (a: number[][], ids: number[], mat: Material) => { if (!ids.length) return; const g = new BufferGeometry(); ['position', 'normal', 'color'].forEach((n, i) => a[i] && g.setAttribute(n, new BufferAttribute(new Float32Array(a[i]), 3))); g.setIndex(ids); out.add(new Mesh(g, mat)); };
    mk(seen, idx, coat); mk(line, idl, ink); return out;
  };
  const W1 = '#ffffff', B1 = '#1d1528', pair = (f: (s: number) => void) => { f(-1); f(1); };
  /** What a kind looks like. Limbs with these names move: body, foot, arm, lid; `gift` shows while there is something to take, `face` while it is awake. */
  const LOOKS: Record<Kind, (to: Group) => void> = {
    grumble: (to) => brute(to, '#8b5fd6', '#c9a9ff', '#5d3aa6', false), king: (to) => { brute(to, '#5a3fc0', '#a98bff', '#38237e', true); to.scale.setScalar(2.05); },
    sproing: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => {
        add('ball', '#ff8fc4', [0, 0.52, 0], [0.34, 0.3, 0.33], 0.026); add('ball', '#ffd0e6', [0, 0.45, 0.12], [0.22, 0.18, 0.24]);
        pair((s) => { add('ball', W1, [s * 0.15, 0.78, 0.1], [0.13, 0.14, 0.12], 0.02); add('ball', B1, [s * 0.15, 0.79, 0.2], [0.055, 0.07, 0.04]); add('ball', '#e0609c', [s * 0.33, 0.5, 0], [0.07, 0.12, 0.07], 0.018); });
        add('ball', '#7c2350', [0, 0.52, 0.31], [0.16, 0.045, 0.05]); add('ball', '#ff5f8f', [0, 0.5, 0.33], [0.08, 0.025, 0.04]);
      })); to.add(limb('coil', [0, 0, 0], (add) => { for (let i = 0; i < 4; i++) add('ring', i % 2 ? '#c9cede' : '#8e94ad', [0, 0.04 + i * 0.068, 0], [0.2 - i * 0.012, 0.045, 0.2 - i * 0.012], 0.02, [0.12, 0, i % 2 ? 0.14 : -0.14]); }));
    },
    puffcap: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => {
        add('pill', '#fdf0d6', [0, 0.42, 0], [0.2, 0.2, 0.19], 0.024); add('ball', '#3aa79c', [0, 0.82, 0], [0.42, 0.29, 0.42], 0.028); add('ball', '#f6dfb4', [0, 0.71, 0], [0.36, 0.1, 0.36]);
        for (const [x, y, z, q] of [[0.2, 0.97, 0.22, 0.09], [-0.16, 1.02, 0.18, 0.075], [0.02, 1.09, -0.08, 0.09], [-0.32, 0.86, 0.02, 0.07], [0.3, 0.92, -0.12, 0.08]]) add('ball', '#eafff6', [x, y, z], [q, q * 0.6, q]);
        pair((s) => { add('ball', W1, [s * 0.09, 0.5, 0.165], [0.07, 0.08, 0.05], 0.012); add('ball', B1, [s * 0.08, 0.49, 0.21], [0.03, 0.04, 0.02]); add('ball', '#b98a4e', [s * 0.1, 0.59, 0.19], [0.075, 0.02, 0.03], 0, [0, 0, s * 0.4]); });
        add('ball', '#6b3b2a', [0, 0.35, 0.2], [0.045, 0.055, 0.03]);
      })); pair((s) => to.add(limb('foot', [s * 0.12, 0.05, 0.03], (add) => add('ball', '#e0b878', [0, 0.02, 0.02], [0.1, 0.06, 0.13], 0.018))));
    },
    flit: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => {
        add('ball', '#2b4c7e', [0, 0.26, 0], [0.24, 0.22, 0.22], 0.022); add('ball', '#7fb0e8', [0, 0.21, 0.08], [0.15, 0.14, 0.16]);
        pair((s) => { add('cone', '#2b4c7e', [s * 0.13, 0.5, 0], [0.075, 0.2, 0.05], 0.018, [0, 0, -s * 0.25]); add('ball', '#ffe36a', [s * 0.095, 0.32, 0.17], [0.075, 0.085, 0.05], 0.012); add('ball', B1, [s * 0.085, 0.32, 0.215], [0.03, 0.045, 0.02]); add('cone', W1, [s * 0.04, 0.17, 0.23], [0.018, 0.05, 0.015], 0, [Math.PI, 0, 0]); });
      })); pair((s) => to.add(limb('wing', [s * 0.2, 0.3, 0], (add) => { add('ball', '#4a78bb', [s * 0.24, 0.02, 0], [0.26, 0.03, 0.17], 0.018); add('ball', '#7fb0e8', [s * 0.3, 0.035, 0.02], [0.14, 0.02, 0.09]); })));
    },
    rockling: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => { add('box', '#9aa0b1', [0, 0.46, 0], [0.86, 0.8, 0.84], 0.05); add('box', '#b4bac8', [0, 0.87, 0], [0.7, 0.06, 0.68]); add('box', '#868ca0', [0.3, 0.3, 0.42], [0.16, 0.12, 0.04]); add('box', '#868ca0', [-0.26, 0.7, -0.42], [0.2, 0.12, 0.04]); add('cone', '#b06cf5', [0.2, 0.98, -0.1], [0.1, 0.26, 0.1], 0.02, [0, 0, -0.3]); add('cone', '#d3a5ff', [0.02, 0.96, -0.2], [0.07, 0.2, 0.07], 0.02, [0.2, 0, 0.2]); }));
      to.add(limb('face', [0, 0, 0], (add) => { pair((s) => { add('ball', '#fff2a8', [s * 0.19, 0.58, 0.42], [0.12, 0.12, 0.05], 0.016); add('ball', B1, [s * 0.17, 0.56, 0.462], [0.05, 0.06, 0.02]); add('box', '#6d7389', [s * 0.2, 0.71, 0.45], [0.27, 0.08, 0.1], 0.016, [0, 0, s * 0.35]); }); add('box', '#3b3048', [0, 0.31, 0.42], [0.38, 0.1, 0.03]); pair((s) => add('box', '#f3f4fa', [s * 0.09, 0.33, 0.435], [0.09, 0.07, 0.03])); }));
      pair((s) => to.add(limb('foot', [s * 0.24, 0.05, 0.05], (add) => add('box', '#6d7389', [0, 0, 0.03], [0.26, 0.12, 0.34], 0.03))));
    },
    penguin: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => { add('pill', '#2f3a55', [0, 0.46, 0], [0.24, 0.245, 0.23], 0.024); add('ball', '#fff8ea', [0, 0.38, 0.09], [0.185, 0.27, 0.165]); pair((s) => { add('ball', '#fff8ea', [s * 0.085, 0.67, 0.13], [0.09, 0.1, 0.1]); add('ball', B1, [s * 0.09, 0.69, 0.222], [0.03, 0.038, 0.02]); }); add('cone', '#ff9a2e', [0, 0.62, 0.28], [0.055, 0.15, 0.045], 0.014, [Math.PI / 2, 0, 0]); }));
      pair((s) => { to.add(limb('arm', [s * 0.235, 0.52, 0], (add) => add('ball', '#2f3a55', [s * 0.02, -0.13, 0], [0.045, 0.17, 0.09], 0.018)), limb('foot', [s * 0.1, 0.04, 0.05], (add) => add('ball', '#ff9a2e', [0, 0, 0.03], [0.085, 0.04, 0.12], 0.016))); });
    },
    sheep: (to) => {
      const head = (add: Parameters<Parameters<typeof limb>[2]>[0]) => { add('ball', '#6b5b95', [0, 0.68, 0.46], [0.17, 0.19, 0.18], 0.022); add('ball', '#f7c6d9', [0, 0.6, 0.6], [0.09, 0.07, 0.06]); pair((s) => { add('ball', '#6b5b95', [s * 0.21, 0.74, 0.4], [0.1, 0.045, 0.06], 0.018, [0, 0, -s * 0.4]); add('ball', W1, [s * 0.075, 0.73, 0.6], [0.05, 0.055, 0.04]); add('ball', B1, [s * 0.072, 0.73, 0.637], [0.024, 0.032, 0.015]); }); };
      to.add(limb('body', [0, 0, 0], (add) => { add('ball', '#e7c9dd', [0, 0.5, -0.02], [0.24, 0.23, 0.36], 0.022); head(add); }));
      to.add(limb('gift', [0, 0, 0], (add) => { for (const [x, y, z, q] of [[0, 0.56, -0.05, 0.36], [0.2, 0.52, 0.17, 0.2], [-0.2, 0.52, 0.17, 0.2], [0.22, 0.54, -0.26, 0.21], [-0.22, 0.54, -0.26, 0.21], [0, 0.8, 0.1, 0.2], [0, 0.78, -0.22, 0.2], [0, 0.93, 0.4, 0.12]]) add('ball', '#fffaff', [x, y, z], [q, q * 0.9, q], 0.026); }));
      for (const z of [0.2, -0.24]) pair((s) => to.add(limb('foot', [s * 0.15, 0.2, z], (add) => add('pill', '#6b5b95', [0, 0, 0], [0.065, 0.13, 0.065], 0.018))));
    },
    hen: (to) => {
      to.add(limb('body', [0, 0, 0], (add) => { add('ball', '#ffb347', [0, 0.3, 0], [0.2, 0.19, 0.24], 0.022); add('ball', '#ffe2ae', [0, 0.24, 0.07], [0.15, 0.13, 0.18]); add('ball', '#ffb347', [0, 0.48, 0.15], [0.12, 0.13, 0.12], 0.02); for (const a of [-0.5, 0, 0.5]) add('ball', '#2f9fa8', [a * 0.12, 0.44, -0.23], [0.04, 0.14, 0.05], 0.016, [-0.7, 0, a]); for (const z of [0.09, 0.16, 0.22]) add('ball', '#ea4f47', [0, 0.61, z], [0.028, 0.05, 0.035], 0.012); add('cone', '#ff8020', [0, 0.47, 0.3], [0.04, 0.1, 0.035], 0.012, [Math.PI / 2, 0, 0]); pair((s) => add('ball', B1, [s * 0.075, 0.51, 0.245], [0.02, 0.026, 0.015])); }));
      pair((s) => { to.add(limb('arm', [s * 0.19, 0.36, -0.01], (add) => add('ball', '#f0962c', [s * 0.01, -0.07, -0.02], [0.035, 0.1, 0.14], 0.016)), limb('foot', [s * 0.07, 0.04, 0.02], (add) => { add('box', '#ff8020', [0, 0.05, 0], [0.025, 0.13, 0.025]); add('ball', '#ff8020', [0, -0.02, 0.03], [0.045, 0.015, 0.06]); })); });
      to.add(limb('gift', [0.02, 0, -0.42], (add) => add('ball', '#fffaf0', [0, 0.1, 0], [0.085, 0.11, 0.085], 0.018)));
    },
  };
  function brute(to: Group, fur: string, belly: string, foot: string, king: boolean) {
    to.add(limb('body', [0, 0, 0], (add) => {
      add('ball', fur, [0, 0.5, 0], [0.42, 0.4, 0.4], 0.028); add('ball', belly, [0, 0.42, 0.14], [0.27, 0.25, 0.29]);
      pair((s) => { add('cone', '#ffe08a', [s * (king ? 0.3 : 0.2), king ? 0.82 : 0.93, 0], [0.075, 0.24, 0.075], 0.024, [0, 0, -s * (king ? 0.8 : 0.3)]); add('ball', king ? '#ffe9a0' : W1, [s * 0.15, 0.62, 0.32], [0.115, 0.13, 0.08], 0.016); add('ball', B1, [s * 0.13, 0.61, 0.39], [0.05, 0.062, 0.03]); add('cone', W1, [s * 0.055, 0.425, 0.44], [0.024, 0.05, 0.02], 0, [Math.PI, 0, 0]); });
      add('ball', '#5a1d3c', [0, 0.4, 0.405], [0.11, 0.05, 0.035]);
      if (king) { add('ring', '#ffc93f', [0, 0.92, 0], [0.24, 0.1, 0.24], 0.022); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; add('cone', '#ffc93f', [Math.sin(a) * 0.2, 1.03, Math.cos(a) * 0.2], [0.06, 0.17, 0.06], 0.018); add('ball', i % 2 ? '#ea4f47' : '#46d0ff', [Math.sin(a) * 0.245, 0.92, Math.cos(a) * 0.245], [0.032, 0.032, 0.032]); } add('ball', '#d23b4e', [0, 0.45, -0.24], [0.44, 0.42, 0.24], 0.026); }
    }));
    pair((s) => { to.add(limb('lid', [s * 0.155, 0.7, 0.325], (add) => add('ball', fur, [0, 0, 0], [0.135, 0.06, 0.09], 0, [0, 0, s * 0.35])), limb('arm', [s * 0.41, 0.48, 0.02], (add) => add('ball', fur, [s * 0.05, -0.09, 0], [0.075, 0.15, 0.075], 0.022)), limb('foot', [s * 0.18, 0.09, 0.03], (add) => add('ball', foot, [0, 0, 0.03], [0.12, 0.085, 0.16], 0.022))); });
  }
  /** A person: a round head under a wide hat, a jacket and boots. The jacket and the band of the hat have the player's colour. */
  function person(to: Group, col: string) {
    to.add(limb('body', [0, 0, 0], (add) => {
      add('pill', col, [0, 0.82, 0], [0.24, 0.22, 0.19], 0.026); add('box', '#7a4a2a', [0, 0.62, 0], [0.47, 0.08, 0.38], 0.016); add('box', '#ffd34d', [0, 0.62, 0.19], [0.1, 0.09, 0.03]);
      add('ball', '#f2c19a', [0, 1.35, 0], [0.27, 0.27, 0.26], 0.026); add('ball', '#5b3420', [0, 1.4, -0.07], [0.275, 0.24, 0.225]);
      pair((s) => { add('ball', W1, [s * 0.1, 1.37, 0.22], [0.065, 0.075, 0.04]); add('ball', B1, [s * 0.095, 1.365, 0.253], [0.03, 0.04, 0.015]); add('ball', '#f2a184', [s * 0.17, 1.27, 0.19], [0.045, 0.03, 0.03]); }); add('ball', '#e0a27a', [0, 1.31, 0.26], [0.035, 0.03, 0.035]); add('ball', '#8a3b34', [0, 1.225, 0.23], [0.06, 0.018, 0.02]);
      add('ring', '#d9a55a', [0, 1.53, 0], [0.4, 0.045, 0.4], 0.022); add('ball', '#d9a55a', [0, 1.55, 0], [0.24, 0.2, 0.24], 0.022); add('ring', col, [0, 1.585, 0], [0.245, 0.07, 0.245]);
    }));
    pair((s) => { to.add(limb('arm', [s * 0.27, 1.02, 0], (add) => { add('pill', col, [s * 0.03, -0.16, 0], [0.07, 0.17, 0.07], 0.02); add('ball', '#f2c19a', [s * 0.03, -0.36, 0], [0.075, 0.075, 0.075], 0.018); }), limb('foot', [s * 0.12, 0.5, 0], (add) => { add('pill', '#4a5b8a', [0, -0.17, 0], [0.095, 0.17, 0.095], 0.02); add('ball', '#5b3420', [0, -0.42, 0.04], [0.105, 0.08, 0.15], 0.02); })); });
  }
  const mates = new Map<string, { all: Group; body: Object3D; arms: Object3D[]; feet: Object3D[]; tag: Sprite; held: Sprite; n: number; name: string }>(), people = new Map<number, Group>();
  const tagOf = (name: string, col: string) => { const q = document.createElement('canvas'); q.width = 256; q.height = 56; const c = q.getContext('2d')!; c.font = '800 30px system-ui, sans-serif'; let t = [...name].slice(0, 22).join(''); while (t.length > 1 && c.measureText(t).width > 216) t = t.slice(0, -1); const w = c.measureText(t).width + 30; c.fillStyle = 'rgba(28,24,48,.8)'; c.beginPath(); c.roundRect(128 - w / 2, 4, w, 46, 14); c.fill(); c.fillStyle = col; c.fillRect(128 - w / 2 + 12, 43, w - 24, 4); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 128, 25); const x = new CanvasTexture(q); x.colorSpace = SRGBColorSpace; const s = new Sprite(new SpriteMaterial({ map: x, transparent: true, depthWrite: false, fog: false })); s.renderOrder = 4; s.position.y = 2.02; return s; };
  const dropMate = (id: string) => { const d = mates.get(id); if (!d) return; scene.remove(d.all); const m = d.tag.material; m.map?.dispose(); m.dispose(); mates.delete(id); };
  const drawMates = (list: Friend[], me: Game['me'], t: number) => {
    for (const id of [...mates.keys()]) if (!list.some((f) => f.id === id)) dropMate(id);
    for (const f of list) {
      let d = mates.get(f.id); if (d && (d.n !== f.n || d.name !== f.name)) { dropMate(f.id); d = undefined; }
      if (!d) { let model = people.get(f.n); if (!model) { model = new Group(); person(model, FRIENDS[f.n] ?? FRIENDS[0]); people.set(f.n, model); } const all = new Group(); all.add(...model.clone(true).children); const of = (n: string) => all.children.filter((c) => c.name === n), tag = tagOf(f.name, FRIENDS[f.n] ?? FRIENDS[0]), held = new Sprite(); held.scale.setScalar(0.42); held.position.set(-0.36, 0.72, 0.3); held.visible = false; all.add(tag, held); mates.set(f.id, d = { all, body: of('body')[0], arms: of('arm'), feet: of('foot'), tag, held, n: f.n, name: f.name }); scene.add(all); }
      const far1 = Math.hypot(f.x - me.x, f.z - me.z), go = f.boat || f.out ? 0 : Math.sin(f.step * 2.6) * 0.75; d.all.position.set(f.x, f.y + (f.boat ? 0.05 : 0), f.z); d.all.rotation.set(f.out ? -Math.PI / 2 : 0, f.yaw + Math.PI, 0, 'YXZ');
      d.feet.forEach((q, i) => { q.rotation.x = f.boat ? -1.35 : (i ? 1 : -1) * go; }); d.arms.forEach((q, i) => { q.rotation.x = f.digs && !i ? -1.3 + Math.sin(t * 16) * 0.5 : f.boat ? -0.9 + Math.sin(f.step * 2) * 0.3 : (i ? -1 : 1) * go * 0.7 - (f.hold && !i ? 0.7 : 0); }); d.body.rotation.x = f.boat ? 0 : Math.max(-0.25, Math.min(0.25, -f.pitch * 0.25)); d.body.scale.setScalar(f.hurt ? 1.06 : 1);
      // The name keeps its size from afar, so that friends find each other.
      const w = Math.max(1.1, far1 * 0.13); d.tag.scale.set(w, w * 56 / 256, 1); d.tag.position.y = f.out ? 0.6 : 1.9 + w * 0.12; d.tag.visible = far1 < 200; d.held.visible = f.hold > 0 && far1 < 30 && !f.boat && !f.out; if (d.held.visible) d.held.material = signM(f.hold);
    }
  };
  interface Doll { all: Group; size: number; body: Object3D; feet: Object3D[]; arms: Object3D[]; wings: Object3D[]; lids: Object3D[]; coil?: Object3D; gift?: Object3D; face?: Object3D; home: number[] }
  const kinds = new Map<Kind, Group>();
  const doll = (kind: Kind): Doll => {
    let model = kinds.get(kind); if (!model) { model = new Group(); LOOKS[kind](model); kinds.set(kind, model); }
    const all = model.clone(true), of = (n: string) => all.children.filter((c) => c.name === n), feet = of('foot'); scene.add(all);
    return { all, size: all.scale.x, body: of('body')[0], feet, arms: of('arm'), wings: of('wing'), lids: of('lid'), coil: of('coil')[0], gift: of('gift')[0], face: of('face')[0], home: feet.map((f) => f.position.y) };
  };
  const dolls = new Map<number, Doll>();

  // Boats: a hull of planks, two benches and the oars.
  const boatModel = new Group(); {
    boatModel.add(limb('body', [0, 0, 0], (add) => {
      add('box', '#c98f4e', [0, 0.02, 0], [0.86, 0.12, 1.5], 0.03); add('box', '#b97f42', [0, 0.05, -0.9], [0.68, 0.12, 0.42], 0.03);
      pair((s) => { add('box', '#dfa964', [s * 0.45, 0.2, 0.02], [0.1, 0.34, 1.52], 0.03); add('box', '#e5b270', [s * 0.47, 0.39, 0.02], [0.16, 0.07, 1.56], 0.025); add('box', '#dfa964', [s * 0.24, 0.22, -0.98], [0.1, 0.34, 0.66], 0.03, [0, -s * 0.72, 0]); });
      add('box', '#dfa964', [0, 0.2, 0.78], [0.9, 0.36, 0.1], 0.03); add('box', '#8a5a2c', [0, 0.26, 0.42], [0.84, 0.06, 0.24], 0.02); add('box', '#8a5a2c', [0, 0.26, -0.42], [0.84, 0.06, 0.2], 0.02); add('box', '#ea4f47', [0, 0.42, -1.2], [0.1, 0.16, 0.1], 0.025);
    }));
    pair((s) => boatModel.add(limb('oar', [s * 0.5, 0.44, 0], (add) => { add('ring', '#8a5a2c', [s * 0.42, -0.1, 0], [0.035, 1.25, 0.035], 0.016, [0, 0, s * 1.35]); add('box', '#e5b270', [s * 1.05, -0.25, 0], [0.34, 0.05, 0.17], 0.02, [0, 0, -s * 0.22]); })));
  }
  const boats: { all: Group; oars: Object3D[] }[] = []; let oarT = 0;
  // The next islands on the horizon: flat pictures in the haze, each at its true place, so that it grows as one comes nearer.
  const horizon = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dz]) => { const far1 = SIZE / 2 + SIZE + 2 * OUT - 40, m = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false }), q = new Mesh(new PlaneGeometry(1, 1), m); q.position.set(SIZE / 2 + dx * far1, 0, SIZE / 2 + dz * far1); q.rotation.y = dx ? -dx * Math.PI / 2 : dz > 0 ? Math.PI : 0; q.renderOrder = -1; q.visible = false; scene.add(q); return { q, m, dx, dz }; });
  const horizons = (g: Game) => horizon.forEach(({ q, m, dx, dz }) => {
    const x = g.world.isle[0] + dx, z = g.world.isle[1] + dz; m.map?.dispose(); m.map = null; q.visible = Math.max(Math.abs(x), Math.abs(z)) <= CHART; if (!q.visible) return;
    const is = ISLES[isleAt(g.world.seed, x, z)], c = document.createElement('canvas'); c.width = 256; c.height = 64; const p = c.getContext('2d')!; let s = (g.world.seed ^ (x * 7919 + z * 104729)) >>> 0; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32, kind = isleAt(g.world.seed, x, z), line = Array.from({ length: 65 }, (_, i) => { const e = Math.min(1, Math.min(i, 64 - i) / 14), u = Math.abs(i - 32) / 32; return e * (kind === 'fire' ? Math.max(0.12, 1 - u * 1.9 + (u < 0.07 ? -0.14 : 0)) : kind === 'needles' ? (i % 9 < 4 ? 0.5 + r() * 0.1 + (i % 4) * 0.12 : 0.06) : kind === 'dunes' && u < 0.24 ? 1 - u * 3.4 : kind === 'home' ? (i > 18 && i < 40 ? 0.95 : 0.35) : 0.35 + r() * 0.3 + (1 - u) * 0.3); });
    const draw1 = (k: number, col: string) => { p.fillStyle = col; p.beginPath(); p.moveTo(0, 64); line.forEach((h, i) => p.lineTo(i * 4, 64 - h * 58 * k)); p.lineTo(256, 64); p.fill(); }; draw1(1, is.top); draw1(0.62, is.low);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; m.map = t; m.needsUpdate = true; q.scale.set(108, is.high * 1.12, 1); q.position.y = SEA + 0.8 + is.high * 0.56;
  });

  // Pebbles and spores in the air.
  const shots = new InstancedMesh(G3.ball, new MeshBasicMaterial(), 16); shots.frustumCulled = false; scene.add(shots); for (let i = 0; i < 16; i++) shots.setColorAt(i, new Color());

  // What lies on the ground: the sign of the thing, always turned to the eyes. One material for each kind.
  const lying: Sprite[] = [], signs = new Map<number, SpriteMaterial>();
  const signM = (k: number) => { let m = signs.get(k); if (!m) { const t = new CanvasTexture(signCanvas(k)); t.colorSpace = SRGBColorSpace; signs.set(k, m = new SpriteMaterial({ map: t, alphaTest: 0.35 })); } return m; };

  // Crumbs that fly, the frame round the cube one looks at, and its cracks.
  const crumbs = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 90); crumbs.frustumCulled = false; scene.add(crumbs);
  const bits = Array.from({ length: 90 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, s: 0 })); let bitN = 0; const tint = new Color(); for (let i = 0; i < 90; i++) crumbs.setColorAt(i, tint);
  const crumble = (x: number, y: number, z: number, cols: string[], n: number, wide = 0.8, up = 3) => { for (let i = 0; i < n; i++) { const b = bits[bitN]; Object.assign(b, { x: x + (Math.random() - 0.5) * wide, y: y + (Math.random() - 0.5) * wide, z: z + (Math.random() - 0.5) * wide, vx: (Math.random() - 0.5) * 3.4, vy: Math.random() * up, vz: (Math.random() - 0.5) * 3.4, t: 0.45 + Math.random() * 0.4, s: 0.07 + Math.random() * 0.09 }); crumbs.setColorAt(bitN, tint.set(cols[i % cols.length])); bitN = (bitN + 1) % 90; } crumbs.instanceColor!.needsUpdate = true; };
  const frame = new LineSegments(new EdgesGeometry(new BoxGeometry(1.008, 1.008, 1.008)), new LineBasicMaterial({ color: '#1d1830', transparent: true, opacity: 0.8 })); scene.add(frame);
  const cracks = [0, 1, 2, 3].map((n) => { const q = document.createElement('canvas'); q.width = q.height = 64; const c = q.getContext('2d')!; c.strokeStyle = 'rgba(30,22,50,.75)'; c.lineWidth = 3.4; c.lineCap = c.lineJoin = 'round'; const go = [[[32, 32], [22, 20], [24, 8]], [[32, 32], [46, 38], [58, 34]], [[32, 32], [28, 46], [14, 54]], [[46, 38], [50, 52]], [[22, 20], [8, 24]], [[28, 46], [36, 60]], [[32, 32], [44, 20], [54, 8]], [[14, 54], [4, 44]]].slice(0, 2 + n * 2); for (const l of go) { c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); } const t = new CanvasTexture(q); return t; });
  const crackM = new MeshBasicMaterial({ transparent: true, map: cracks[0], depthWrite: false }), crack = new Mesh(new BoxGeometry(1.012, 1.012, 1.012), crackM); scene.add(crack);

  // What is in the hand, at the lower right, in front of everything.
  const hand = new Group(); camera.add(hand); let holding = -1; const heldMesh = new Mesh(new BufferGeometry(), heldSkin); heldMesh.frustumCulled = false; heldMesh.renderOrder = 5; hand.add(heldMesh);
  let swing = 0, tool = 0, fight = false, W = 1, H = 1, slow = 1, pace = 1 / 60, paceT = 0, bob = 0, eyeY = 0, shake = 0, dead = false, inSea = false;
  /** Things that are no cubes, and the tool one works with, are held as flat pictures. */
  const flatM = new MeshBasicMaterial({ transparent: true, alphaTest: 0.3, side: DoubleSide, depthTest: false }), flatThing = new Mesh(new PlaneGeometry(1, 1), flatM); flatThing.renderOrder = 6; flatThing.visible = false; hand.add(flatThing);
  const pictures = new Map<HTMLCanvasElement, CanvasTexture>(), show = (q: HTMLCanvasElement) => { let t = pictures.get(q); if (!t) { t = new CanvasTexture(q); t.colorSpace = SRGBColorSpace; pictures.set(q, t); } if (flatM.map !== t) { const first = !flatM.map; flatM.map = t; if (first) flatM.needsUpdate = true; } };
  const heldNow = (k: number) => { holding = k; if (!isCube(k)) return; const q = oneCube(k), geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(q.pos, 3)); geo.setAttribute('aAt', new BufferAttribute(q.tile, 4)); geo.setAttribute('aLit', new BufferAttribute(q.lit, 4)); const n = q.pos.length / 12, a: number[] = []; for (let i = 0; i < n; i++) a.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); geo.setIndex(a); heldMesh.geometry.dispose(); heldMesh.geometry = geo; };

  const fit = () => { W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2) * slow); renderer.setSize(W, H, false); camera.aspect = W / H; camera.fov = W > H ? 66 : Math.min(84, 2 * Math.atan(Math.tan(27 * Math.PI / 180) * H / W) * 180 / Math.PI); camera.updateProjectionMatrix(); };
  fit();
  /** How far one can see. A phone draws less. */
  const far = coarse ? 112 : 150;
  const lost = (e: Event) => { e.preventDefault(); dead = true; }, found = () => { dead = false; fit(); }; canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', found);
  const v3 = new Vector3(), day = { top: raw('#3f9ff0'), low: raw('#c6ebfd') }, dusk = { top: raw('#7a6cc4'), low: raw('#ffb27a') }, dark = { top: raw('#141b4a'), low: raw('#33407f') }, sunny = new Color(1, 0.99, 0.94), moonlit = new Color(0.36, 0.42, 0.72), deep = raw('#2f93b8'), cloudy = new Color('#4a5796');

  const draw: View['draw'] = (g, dt, input, still) => {
    if (dead) return;
    if (dt > 0) { pace += (dt - pace) * 0.05; paceT += dt; if (paceT > 2.5 && pace > 1 / 38 && slow > 0.5) { paceT = 0; pace = 1 / 60; slow -= 0.17; fit(); } }
    shared.uTime.value += dt;
    // What was changed: near parts at once, then a few more with every picture.
    if (g.world.dirty.size) { const near = Math.floor(g.me.x / CHUNK) + Math.floor(g.me.z / CHUNK) * ACROSS, t0 = performance.now(), list = [...g.world.dirty].sort((a, b) => Math.abs(a - near) - Math.abs(b - near)); for (const [n, i] of list.entries()) { if (n && performance.now() - t0 > 7) break; g.world.dirty.delete(i); paint(g, i); } }

    // The time of day.
    const l = daylight(g.time), warm = Math.max(0, 1 - Math.abs(l - 0.5) * 2), a = (g.time / 0.68) * Math.PI;
    heaven.uTop.value.copy(dark.top).lerp(day.top, l).lerp(dusk.top, warm * 0.6); heaven.uLow.value.copy(dark.low).lerp(day.low, l).lerp(dusk.low, warm * 0.85);
    heaven.uSun.value.set(Math.cos(a) * 0.9, Math.sin(a), -0.45).normalize(); heaven.uDark.value = 1 - l; shared.uDay.value.copy(moonlit).lerp(sunny, l); shared.uFog.value.copy(heaven.uLow.value);
    hemi.intensity = 1.5 + l * 0.9; sun.intensity = 0.3 + l * 1.3; cloudM.color.copy(cloudy).lerp(tint.set('#ffffff'), 0.25 + l * 0.75); cloudM.opacity = 0.35 + l * 0.5; clouds.position.set(g.me.x + ((g.time * DAY_S * 0.8) % 40) - 20, 0, g.me.z);

    // The eyes.
    const me = g.me, wet = cell(g.world, Math.floor(me.x), Math.floor(me.y + EYE), Math.floor(me.z)) === WATER; inSea = wet;
    if (wet) shared.uFog.value.copy(deep).multiplyScalar(0.4 + l * 0.6); shared.uFar.value.x = wet ? 2 : far * 0.45; shared.uFar.value.y = wet ? 26 : far;
    eyeY = Math.abs(me.y - eyeY) > 1.5 ? me.y : eyeY + (me.y - eyeY) * Math.min(1, dt * 16); bob += (Math.sin(me.step * 2.1) * 0.035 * (me.ground ? 1 : 0) - bob) * Math.min(1, dt * 14); shake = Math.max(0, shake - dt * 3);
    camera.position.set(me.x, eyeY + EYE + bob, me.z); camera.rotation.set(me.pitch, me.yaw, Math.sin(shake * 18) * shake * 0.05); camera.updateMatrixWorld(); dome.position.copy(camera.position);

    // Who else is there.
    for (const [id, d] of dolls) if (!g.mobs.some((m) => m.id === id)) { scene.remove(d.all); dolls.delete(id); }
    for (const m of g.mobs) {
      let d = dolls.get(m.id); if (!d) dolls.set(m.id, d = doll(m.kind)); d.all.visible = Math.hypot(m.x - me.x, m.z - me.z) < 56; if (!d.all.visible) continue;
      const bird = m.kind === 'penguin' || m.kind === 'hen', go = m.walk && !m.wet ? Math.sin(m.t * (bird ? 11 : m.kind === 'king' ? 8 : 13)) : 0, jolt = m.hurt < 0.3 ? 1 - m.hurt / 0.3 : 0, turn = m.kind === 'rockling' && !m.awake ? Math.round(m.h / (Math.PI / 2)) * Math.PI / 2 : m.h;
      d.all.position.set(m.x, m.y, m.z); d.all.rotation.y += Math.atan2(Math.sin(turn - d.all.rotation.y), Math.cos(turn - d.all.rotation.y)) * Math.min(1, dt * 9);
      d.all.scale.set(d.size * (1 + jolt * 0.25), d.size * (1 - jolt * 0.3), d.size * (1 + jolt * 0.25));
      if (d.gift) d.gift.visible = m.gift <= 0; if (d.face) d.face.visible = m.awake; d.lids.forEach((q) => { q.scale.y = Math.sin(m.t * 0.9) > 0.985 ? 2.2 : 1; });
      d.feet.forEach((f, i) => { f.visible = !d.face || m.awake; f.position.y = d.home[i] + Math.max(0, (i + (i >> 1)) % 2 ? go : -go) * 0.09; }); d.arms.forEach((q, i) => { q.rotation.z = (i ? 1 : -1) * (m.hurt < 1.2 && bird ? 1.2 + Math.sin(m.t * 30) * 0.4 : 0.18 + Math.abs(go) * 0.3); });
      d.wings.forEach((q, i) => { q.rotation.z = (i ? 1 : -1) * Math.sin(m.t * 22) * 0.75; });
      if (d.coil) { const up = m.ground ? 1 - Math.max(0, 0.35 - m.gift) * 1.4 : 1 + Math.min(0.9, Math.abs(m.vy) * 0.1); d.coil.scale.y = up; d.body.position.y = (up - 1) * 0.28; } else { d.body.rotation.z = go * (bird ? 0.16 : 0.07); d.body.position.y = Math.abs(go) * 0.05; if (m.kind !== 'rockling') d.body.scale.y = 1 + Math.sin(m.t * 3) * 0.015; if (d.gift && m.kind === 'sheep') { d.gift.position.y = d.body.position.y; d.gift.rotation.z = d.body.rotation.z; } }
    }
    drawMates(self.friends, me, shared.uTime.value);
    // Boats rock on the waves; the oars go while one rows.
    oarT += dt * Math.min(9, Math.abs(me.boat?.v ?? 0)) * 0.55;
    g.boats.forEach((q, i) => { let d = boats[i]; if (!d) { const all = boatModel.clone(true); boats.push(d = { all, oars: all.children.filter((c) => c.name === 'oar') }); scene.add(all); } const w = Math.sin(shared.uTime.value * 1.5 + q.id) * 0.03; d.all.visible = Math.hypot(q.x - me.x, q.z - me.z) < 90; d.all.position.set(q.x, SEA + 0.78 + w, q.z); d.all.rotation.set(w * 0.8, q.h, w * 1.2); d.oars.forEach((o, n) => { const s = n ? 1 : -1, mine = q === me.boat || self.friends.some((f) => f.boat && Math.hypot(f.x - q.x, f.z - q.z) < 0.9); o.rotation.set(0, mine ? Math.sin(oarT) * 0.5 * s : 0.5 * s, mine ? Math.cos(oarT) * 0.22 * s : 0.16 * s); }); });
    for (let i = g.boats.length; i < boats.length; i++) boats[i].all.visible = false;
    for (const { m, q } of horizon) if (q.visible) { m.color.copy(shared.uDay.value); m.opacity = wet ? 0 : 0.3 + Math.max(0, 1 - Math.hypot(q.position.x - me.x, q.position.z - me.z) / 260) * 0.9; }
    for (let i = 0; i < 16; i++) { const q = g.shots[i]; o3.rotation.set(0, 0, 0); o3.position.set(q?.x ?? 0, q?.y ?? -9, q?.z ?? 0); o3.scale.setScalar(q ? (q.mine ? 0.08 : 0.13 + Math.sin(q.t * 20) * 0.02) : 0); o3.updateMatrix(); shots.setMatrixAt(i, o3.matrix); if (q) shots.setColorAt(i, tint.set(q.mine ? '#dfe3ee' : '#7ff0c8')); } shots.instanceMatrix.needsUpdate = true; if (g.shots.length) shots.instanceColor!.needsUpdate = true;
    g.drops.forEach((q, i) => { let s = lying[i]; if (!s) { lying.push(s = new Sprite(signM(q.k))); scene.add(s); } s.material = signM(q.k); s.visible = Math.hypot(q.x - me.x, q.z - me.z) < 40; s.position.set(q.x, q.y + 0.27 + Math.sin(q.t * 2.6) * 0.05, q.z); s.scale.setScalar(q.n > 1 ? 0.46 : 0.38); });
    for (let i = g.drops.length; i < lying.length; i++) lying[i].visible = false; for (const m of signs.values()) m.color.setScalar(0.42 + l * 0.58);
    // What is too far away to be seen is not drawn.
    parts.forEach((p, i) => { const on = Math.hypot((i % ACROSS + 0.5) * CHUNK - me.x, (Math.floor(i / ACROSS) + 0.5) * CHUNK - me.z) < far + 12; p.solid.visible = on && p.solid.geometry.drawRange.count > 0; p.water.visible = on && p.water.geometry.drawRange.count > 0; });

    // The cube one looks at.
    const t = input.dir && g.phase === 'play' && !still ? look(g, input.dir) : null; frame.visible = !!t; crack.visible = false;
    if (t) { frame.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5); if (g.dig && g.dig.p > 0.04 && g.dig.i === at(t.x, t.y, t.z)) { crack.visible = true; crack.position.copy(frame.position); crackM.map = cracks[Math.min(3, Math.floor(g.dig.p * 4))]; } }

    bits.forEach((b, i) => { b.t -= dt; const on = b.t > 0; if (on) { b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; } o3.position.set(b.x, b.y, b.z); o3.rotation.set(b.t * 9, b.t * 7, 0); o3.scale.setScalar(on ? b.s * Math.min(1, b.t * 4) : 0); o3.updateMatrix(); crumbs.setMatrixAt(i, o3.matrix); }); crumbs.instanceMatrix.needsUpdate = true;

    // The hand.
    const k = hold(g); if (holding !== k) heldNow(k); swing = Math.max(0, swing - dt * 4.2); if (input.dig && !swing) swing = 1;
    // While one digs or fights, the pick or the sword is in the hand. On a phone the bar shows what one holds.
    tool = input.dig ? 0.35 : Math.max(0, tool - dt); const held = toolOf(k), sword = toolNow(g, 'sword').l, level = held?.[0] === 'sword' || (fight && sword) ? sword : toolNow(g, 'pick').l, work = tool > 0 && level > 0 && g.mode === 'adventure', thing = !work && !coarse && k > 0 && !me.boat;
    heldMesh.visible = thing && isCube(k); flatThing.visible = work || (thing && !isCube(k)); if (work) show(toolCanvas(held?.[0] === 'sword' || (fight && sword) ? 'sword' : 'pick', level)); else if (flatThing.visible) show(signCanvas(k));
    const s = Math.sin(swing * Math.PI), near = Math.min(1, W / H), i = [Math.floor(me.x), Math.floor(me.y + 1), Math.floor(me.z)] as const, here = inside(...i) ? Math.max(l * 0.62 + 0.38, 0) * Math.max(0.35, g.world.sky[at(...i)] / 15) + (g.world.lamp[at(...i)] / 15) * 0.5 : 1;
    (heldSkin.uniforms.uDay.value as Color).setScalar(Math.min(1, here)); hand.position.set(0.36 * near + 0.06 - s * 0.12, -0.33 + bob * 0.5 + s * 0.1, -0.62 - s * 0.16); heldMesh.scale.setScalar(0.17); heldMesh.rotation.set(0.12 - s * 0.7, isPlant(k) || isDoor(k) ? -0.25 : 0.72, 0); flatM.color.setScalar(Math.min(1, here + 0.15)); flatThing.scale.setScalar(work ? 0.36 : 0.24); flatThing.position.set(0, work ? 0.09 : 0.02, 0); flatThing.rotation.set(-s * 0.9, -0.35, work ? 0.5 + s * 0.9 : 0);
    renderer.render(scene, camera);
    if (import.meta.env.DEV) (window as unknown as { __builderInfo?: unknown }).__builderInfo = { ...renderer.info.render, slow, sea: inSea, night: isNight(g.time) };
  };
  const PUFF: Partial<Record<Kind, string[]>> = { grumble: ['#8b5fd6', '#c9a9ff', '#ffe08a'], king: ['#5a3fc0', '#ffc93f', '#ea4f47', '#ffffff'], sproing: ['#ff8fc4', '#ffd0e6', '#c9cede'], puffcap: ['#3aa79c', '#eafff6', '#fdf0d6'], flit: ['#2b4c7e', '#7fb0e8', '#ffe36a'], rockling: ['#9aa0b1', '#b4bac8', '#b06cf5'], hen: ['#ffb347', '#ffe2ae', '#ffffff'], sheep: ['#ffffff', '#fffaff', '#e7c9dd'], penguin: ['#2f3a55', '#fff8ea', '#bff0ff'] };
  const self: View = {
    friends: [], draw, fit,
    happened: (g, o) => {
      if (o.dug && o.at) crumble(o.at[0] + 0.5, o.at[1] + 0.5, o.at[2] + 0.5, DUSTY[o.dug] ?? ['#fff'], 14); else if (o.tick && o.at) { const d = [g.me.x - o.at[0] - 0.5, g.me.y + EYE - o.at[1] - 0.5, g.me.z - o.at[2] - 0.5], m = Math.max(...d.map(Math.abs)); crumble(o.at[0] + 0.5 + d[0] / m * 0.55, o.at[1] + 0.5 + d[1] / m * 0.55, o.at[2] + 0.5 + d[2] / m * 0.55, DUSTY[o.tick] ?? ['#fff'], 3, 0.4, 2); }
      if (o.put || o.ate) swing = 1; for (const q of o.popped ?? []) crumble(q.x, q.y + 0.5, q.z, PUFF[q.kind] ?? ['#fff'], q.kind === 'king' ? 60 : 24, q.kind === 'king' ? 1.8 : 0.7, 5); if (o.hit) fight = true; else if (o.tick || o.dug) fight = false; if (o.shot) swing = 1; if (o.gift && o.at) crumble(o.at[0] + 0.5, o.at[1] + 0.7, o.at[2] + 0.5, DUSTY[o.gift] ?? ['#fff'], 14); if (o.hurt) shake = 1;
      if (o.splash) crumble(g.me.x, SEA + 1, g.me.z, ['#ffffff', '#bff0ff'], 22, 1.2, 5);
    },
    ray: (x, y) => { v3.set(x / W * 2 - 1, 1 - y / H * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return [v3.x, v3.y, v3.z]; },
    world: async (g, told) => { for (const d of dolls.values()) scene.remove(d.all); dolls.clear(); eyeY = g.me.y; horizons(g); let t0 = performance.now(); for (let i = 0; i < parts.length; i++) { paint(g, i); if (performance.now() - t0 > 24) { if (!told((i + 1) / parts.length)) return false; await wait(); t0 = performance.now(); } } g.world.dirty.clear(); try { await renderer.compileAsync(scene, camera); } catch { /* they are made with the first picture then */ } return told(1); },
    dispose: () => { canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', found); scene.traverse((q) => { const m = q as Mesh; m.geometry?.dispose?.(); for (const x of [m.material].flat()) (x as Material | undefined)?.dispose?.(); }); for (const t of pictures.values()) t.dispose(); for (const m of signs.values()) { m.map?.dispose(); m.dispose(); } for (const id of [...mates.keys()]) dropMate(id); for (const m of [...kinds.values(), ...people.values()]) m.traverse((q) => (q as Mesh).geometry?.dispose?.()); for (const q of Object.values(G3)) q.dispose(); tiles.dispose(); renderer.dispose(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  return self;
}
