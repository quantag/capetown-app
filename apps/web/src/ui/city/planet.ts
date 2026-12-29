// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, Scene, ShaderMaterial, SphereGeometry, TubeGeometry, Vector2, Vector3, type Material, type Texture, type WebGLRenderer } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROWN, PLANET_EDGE, POOL, RETURN, high, nearReturn, routePlanet, settlePlanet, type Growth } from '../../lib/city/planet';
import { makeBeasts } from './beasts';
import { coinField } from './coins';
import type { CoinWorld } from './CoinsPanel';
import { lathe } from './houses';
import { makeLens } from './lens';
import { NOISE, TIME, airOf, barkOf, groundOf, makeMeadow, misty, stoneOf, type Cloths } from './planetLook';
import { makePortal } from './portal';
import type { Surfaces } from './surfaces';
import { SUN, dice } from './village';
import type { World } from './world';

/**
 * The other planet (lib/city/planet.ts) as one sees it: a violet dusk under two suns, a large red one that sets and a
 * small blue one above it, a ring across the sky, bare trees that curl, mushrooms as high as houses, plants with an
 * eye that looks after whoever passes, a pool that shines, and the animals of ./beasts.ts. This file is fetched when
 * somebody goes through the portal and not before; its stone, earth, bark, mist and grass are in ./planetLook.ts, and
 * the glow and the shafts of light, for computers only, in ./lens.ts.
 */
/** Where the two suns stand. */
export const RED = new Vector3(-0.17, 0.135, -0.97).normalize(), BLUE = new Vector3(0.17, 0.3, -0.92).normalize();
/** Shadows would be endless with the sun as low as it is drawn. */
const LOW = RED.clone().setY(0.42).normalize();
const AIR = '#5a3358';

/** Lays a colour over each corner by where the corner is. */
export function painted(g: BufferGeometry, colour: (x: number, y: number, z: number, i: number) => Color): BufferGeometry {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) colour(p.getX(i), p.getY(i), p.getZ(i), i).toArray(c, i * 3);
  g.setAttribute('color', new BufferAttribute(c, 3)); return g;
}
/** Shapes joined into one. What a shape lacks, as the picture's places on it, is filled with nothing. */
export const joined = (l: BufferGeometry[]): BufferGeometry => mergeGeometries(l.map((g) => { const o = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(o.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) o.deleteAttribute(n); if (!o.getAttribute('uv')) o.setAttribute('uv', new BufferAttribute(new Float32Array(o.getAttribute('position').count * 2), 2)); return o; }))!;

/** The sky as a part of a shader: its colour in the direction v. The pool mirrors it. `strong`: how much brighter than white the suns are, for the glow round them. */
const HEAVEN = `uniform vec3 red, blue, air; uniform float t, strong;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = hash(vec3(i, 1.0)), b = hash(vec3(i + vec2(1, 0), 1.0)), c = hash(vec3(i + vec2(0, 1), 1.0)), e = hash(vec3(i + vec2(1, 1), 1.0)); return mix(mix(a, b, f.x), mix(c, e, f.x), f.y); }
      float cloud(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.0) * 0.27 + noise(p * 4.3 + 7.0) * 0.15 + noise(p * 8.9) * 0.08; }
      vec3 heavenly(vec3 v) {
        float h = max(v.y, 0.0), s = dot(v, red), q = dot(v, blue);
        vec3 k = mix(air, vec3(0.105, 0.05, 0.19), smoothstep(0.0, 0.32, h)); k = mix(k, vec3(0.012, 0.016, 0.055), smoothstep(0.25, 0.95, h));
        // Glow around the suns, warm low and cold above.
        k += vec3(0.95, 0.26, 0.10) * pow(max(s, 0.0), 9.0) * 0.55 * (1.0 - smoothstep(0.0, 0.6, h)); k += vec3(1.0, 0.42, 0.14) * pow(max(s, 0.0), 90.0) * 0.55;
        k += vec3(0.20, 0.45, 0.80) * pow(max(q, 0.0), 40.0) * 0.4; k += vec3(0.5, 0.8, 1.0) * pow(max(q, 0.0), 700.0) * 0.9;
        // Stars, more of them away from the light, and some that flicker.
        vec3 g = v * 190.0, c = floor(g); float n = hash(c); if (n > 0.9965) { float o = length(fract(g) - 0.5); k += vec3(0.8, 0.85, 1.0) * smoothstep(0.34, 0.0, o) * smoothstep(0.08, 0.4, h) * (0.6 + 0.4 * sin(t * (1.0 + n * 3.0) + n * 900.0)); }
        // A ring round the planet, edge on, across the whole sky.
        float r = dot(v, normalize(vec3(0.42, 0.56, 0.71))) + 0.13, band = smoothstep(0.075, 0.06, abs(r)); float lines = 0.45 + 0.55 * noise(vec2(r * 230.0, 1.0)) * (0.6 + 0.4 * noise(vec2(r * 60.0, 9.0))); lines *= smoothstep(0.004, 0.009, abs(r - 0.022));
        k += vec3(0.62, 0.5, 0.66) * band * lines * 0.19 * smoothstep(0.02, 0.4, h);
        // The suns themselves: the red one large, with darker belts and an edge that fades.
        float a = acos(clamp(s, -1.0, 1.0)) / 0.105; if (a < 1.03) { float belt = 0.84 + 0.16 * noise(vec2(v.y * 120.0, v.x * 14.0 + t * 0.05)); vec3 sun = mix(vec3(1.9, 0.92, 0.34), vec3(1.3, 0.22, 0.08), smoothstep(0.1, 1.0, a)) * belt; k = mix(sun * strong, k, smoothstep(0.96, 1.03, a)); }
        k = mix(k, vec3(1.7, 1.95, 2.2) * strong, smoothstep(0.033, 0.029, acos(clamp(q, -1.0, 1.0))));
        // Thin clouds that pass before them.
        float w = cloud(vec2(atan(v.x, -v.z) * 5.0 + t * 0.008, v.y * 26.0)); w = smoothstep(0.52, 0.8, w) * smoothstep(0.55, 0.05, h) * smoothstep(0.0, 0.05, h);
        k = mix(k, air * 0.72 + vec3(0.75, 0.22, 0.12) * pow(max(s, 0.0), 14.0), w * 0.72);
        return k;
      }
`;

function sky(strong: number): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { red: { value: RED }, blue: { value: BLUE }, air: { value: new Color(AIR) }, t: TIME, strong: { value: strong } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d;
${HEAVEN}
      void main() { gl_FragColor = vec4(heavenly(normalize(d)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
/** A mushroom as high as a house: its stem, its hat, and what glows on it. */
function shroom(rnd: () => number, light: boolean): { body: BufferGeometry; glow: BufferGeometry } {
  const lean = (g: BufferGeometry) => { const p = g.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * 0.035); } g.computeVertexNormals(); return g; };
  const pale = new Color('#b7a3b5'), dark = new Color('#7a6085'), hat = new Color('#a83f72'), rim = new Color('#c4607e'), c = new Color();
  const stem = painted(lathe([[0.5, -0.4], [0.42, 0.1], [0.27, 0.7], [0.2, 1.6], [0.19, 2.4], [0.24, 3.0], [0.33, 3.25]], 14), (_x, y) => c.copy(dark).lerp(pale, Math.min(1, y / 2.6)));
  const skirt = painted(lathe([[0.2, 2.35], [0.42, 2.18], [0.55, 2.0], [0.54, 1.98], [0.21, 2.25]], 18), () => c.copy(pale));
  const top = painted(lathe([[0.3, 3.2], [1.0, 3.02], [1.62, 2.86], [1.74, 2.9], [1.7, 3.05], [1.45, 3.42], [1.0, 3.78], [0.5, 4.0], [0.001, 4.07]], light ? 18 : 28), (x, y, z) => c.copy(hat).lerp(rim, Math.max(0, Math.min(1, (3.35 - y) * 1.6)) * 0.8).multiplyScalar(0.85 + 0.15 * Math.sin(Math.atan2(x, z) * 9)));
  const glow: BufferGeometry[] = [];
  // The gills under the hat, and spots on it.
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, g = new PlaneGeometry(1.25, 0.1); g.translate(0.98, 0, 0).rotateZ(-0.125).translate(0, 3.16, 0).rotateY(a); glow.push(painted(g, () => c.set('#ffffff').multiplyScalar(0.55))); }
  for (let i = 0; i < 13; i++) { const a = rnd() * 6.28, f = 0.2 + rnd() * 0.72, r = f * 1.55, y = 4.06 - f * f * 0.98; glow.push(painted(new SphereGeometry(0.06 + rnd() * 0.08, 8, 6).scale(1, 0.45, 1).translate(Math.sin(a) * r, y, Math.cos(a) * r), () => c.set('#ffffff'))); }
  return { body: lean(mergeVertices(joined([stem, skirt, top]))), glow: lean(joined(glow)) };
}
/** A bare tree whose branches curl in at their ends. */
function curl(rnd: () => number, light: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [], beards: Vector3[] = [], c = new Color(), low = new Color('#8a7a90'), up = new Color('#d8bcc8');
  const limb = (from: Vector3, dir: Vector3, len: number, thick: number, depth: number) => {
    const pts: Vector3[] = [from.clone()], at = from.clone(), d = dir.clone().normalize(), axis = new Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5).normalize(), n = 9, twist = (depth ? 0.32 : 0.1) * (0.7 + rnd() * 0.7);
    for (let i = 0; i < n; i++) { d.applyAxisAngle(axis, twist * (0.35 + (i / n) ** 2 * (depth ? 2.6 : 1.5))); at.addScaledVector(d, len / n * (1 - 0.35 * i / n)); pts.push(at.clone()); }
    const rings = light ? 7 : 16, sides = light ? 4 : 7, g = new TubeGeometry(new CatmullRomCurve3(pts), rings, thick, sides), p = g.getAttribute('position') as BufferAttribute, curve = new CatmullRomCurve3(pts), mid = new Vector3();
    // Thinner towards the end.
    for (let i = 0; i <= rings; i++) { curve.getPointAt(i / rings, mid); const k = (1 - i / rings) ** 0.8 * 0.96 + 0.04; for (let j = 0; j <= sides; j++) { const v = i * (sides + 1) + j; p.setXYZ(v, mid.x + (p.getX(v) - mid.x) * k, mid.y + (p.getY(v) - mid.y) * k, mid.z + (p.getZ(v) - mid.z) * k); } }
    parts.push(painted(g, (_x, y) => c.copy(low).lerp(up, Math.min(1, Math.max(0, y / 6)))));
    if (depth) for (let i = 0; i < (light ? 1 : 3); i++) beards.push(curve.getPointAt(0.25 + rnd() * 0.6));
    if (depth < 2) for (let i = 0, m = depth ? 2 : 5; i < m; i++) { const u = depth ? 0.3 + i * 0.3 : 0.42 + i * 0.12, a = i * 2.4 + rnd(); limb(curve.getPointAt(u), curve.getTangentAt(u).multiplyScalar(0.7).add(new Vector3(Math.sin(a), 0.25 + rnd() * 0.3, Math.cos(a))), len * (depth ? 0.5 : 0.52), thick * (1 - u) ** 0.8 * 0.72, depth + 1); }
  };
  limb(new Vector3(0, -0.3, 0), new Vector3((rnd() - 0.5) * 0.4, 1, (rnd() - 0.5) * 0.4), 6.6, 0.34, 0);
  // Beards of moss that hang from the branches.
  for (const at of beards) { const l = 0.5 + rnd() * 1.3, g = new PlaneGeometry(0.1 + rnd() * 0.12, l, 1, 4).translate(0, -l / 2, 0), q = g.getAttribute('position') as BufferAttribute, w = rnd() * 6; for (let i = 0; i < q.count; i++) { const y = q.getY(i) / l; q.setX(i, q.getX(i) * (1 + y * 0.85) + Math.sin(y * 5 + w) * 0.06 * -y); } g.computeVertexNormals(); parts.push(painted(g.rotateY(w).translate(at.x, at.y, at.z), (_x, y) => c.set('#3f8f84').lerp(new Color('#9fe0c0'), Math.min(1, Math.max(0, (at.y - y) / l))))); }
  // Roots that hold on to the ground.
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + rnd() * 0.5; parts.push(painted(new ConeGeometry(0.17, 1.5, 5).rotateX(1.9).translate(0, 0.1, 0.62).rotateY(a), () => c.copy(low))); }
  return joined(parts);
}
const crystal = (rnd: () => number): BufferGeometry => {
  const l: BufferGeometry[] = [], c = new Color(), foot = new Color('#3a55b0'), tip = new Color('#8ff2ff');
  for (let i = 0; i < 7; i++) { const h = i ? 0.8 + rnd() * 1.6 : 3.1, r = i ? 0.14 + rnd() * 0.16 : 0.36, a = i * 1.05 + rnd(), g = joined([new CylinderGeometry(r * 0.8, r, h * 0.8, 6, 1, true).translate(0, h * 0.4, 0), new ConeGeometry(r * 0.8, h * 0.24, 6, 1, true).translate(0, h * 0.92, 0)]); painted(g, (_x, y) => c.copy(foot).lerp(tip, Math.max(0, y / h) ** 1.6)); l.push(g.rotateX(i ? 0.35 + rnd() * 0.45 : 0.06).rotateY(a)); }
  const g = joined(l); g.computeVertexNormals(); return g;
};
/** A stone: broken faces, ledges and cracks. The pictures lie on it by where it stands (stoneOf). */
const rock = (rnd: () => number, fine: number): BufferGeometry => {
  const g = mergeVertices(new IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal')), p = g.getAttribute('position') as BufferAttribute, k = rnd() * 9, v = new Vector3();
  const faces = Array.from({ length: 11 }, () => ({ n: new Vector3(rnd() - 0.5, (rnd() - 0.4) * 0.9, rnd() - 0.5).normalize(), d: 0.66 + rnd() * 0.24 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); let r = 1.12; for (const f of faces) { const c = v.dot(f.n); if (c > 0.05) r = Math.min(r, f.d / c); }
    const x = v.x * r, y = v.y * r, z = v.z * r, ledge = Math.abs(((y * 3.1 + x * 0.6 + k) % 1 + 1) % 1 - 0.5), n = 1 + 0.05 * Math.sin(x * 5 + k) * Math.cos(z * 4.4 - k) + 0.026 * Math.sin(y * 13 + x * 9 + k) * Math.sin(z * 11) + (ledge < 0.09 ? -0.035 : 0) + 0.012 * Math.sin(x * 31 + y * 27) * Math.cos(z * 29);
    p.setXYZ(i, x * n * 1.12, y * n * 0.9 + 0.22, z * n);
  }
  g.computeVertexNormals(); return g;
};
/** An eyeball that looks along +z, with a slit like a goat's. */
export function eyeball(iris: string, white = '#e9d9c4', detail = 26): BufferGeometry {
  const c = new Color(), i = new Color(iris), w = new Color(white), vein = new Color('#a8433f');
  return painted(new SphereGeometry(1, detail, Math.round(detail * 0.8)).rotateX(Math.PI / 2), (x, y, z) => { const a = Math.acos(Math.max(-1, Math.min(1, z))); if (a < 0.62 && Math.abs(x) < 0.1 + (0.5 - Math.abs(y)) * 0.12 && Math.abs(y) < 0.46) return c.set('#07040a'); if (a < 0.66) return c.copy(i).multiplyScalar(a > 0.56 ? 0.45 : 0.75 + 0.5 * Math.abs(Math.sin(Math.atan2(y, x) * 9))); return c.copy(w).lerp(vein, Math.max(0, (a - 1.1) * 0.55)); });
}

export function makePlanet(look: Surfaces, glow: Texture, renderer: WebGLRenderer, cloths: Cloths): CoinWorld {
  const { light } = look, scene = new Scene(), rnd = dice(41), flat = new Object3D(), tint = new Color(), air = airOf(new Color(AIR), RED, BLUE), mist = <T extends Material>(m: T, adds = false) => misty(m, air, { adds });
  scene.fog = new Fog(AIR, 14, 175);
  const sun = new DirectionalLight('#ff8a4c', light ? 4 : 3.6), cold = new DirectionalLight('#6fb4ff', light ? 1.7 : 2.7);
  sun.position.copy(RED).setY(0.3).normalize().multiplyScalar(200); cold.position.copy(BLUE).setX(0.8).setZ(0.1).multiplyScalar(200); scene.add(sun, sun.target, cold);
  sun.castShadow = true; { const c = sun.shadow.camera, r = PLANET_EDGE + 6; c.left = c.bottom = -r; c.right = c.top = r; c.near = 40; c.far = 380; sun.shadow.mapSize.setScalar(light ? 2048 : 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.09; sun.shadow.radius = 3; }
  scene.add(new HemisphereLight('#7a5fb0', '#3b2233', light ? 2.4 : 1.9));
  const heaven = sky(light ? 1 : 1.5), dome = new Mesh(new SphereGeometry(1400, 48, 32), heaven); dome.renderOrder = -9; dome.frustumCulled = false; scene.add(dome);
  if (!light) { const s = new Scene(), d = new Mesh(dome.geometry, heaven), f = new Mesh(new CircleGeometry(900, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2b1a30' })); f.position.y = -20; s.add(d, f); const made = new PMREMGenerator(renderer); scene.environment = made.fromScene(s, 0.03, 1, 2000).texture; scene.environmentIntensity = 0.7; made.dispose(); f.geometry.dispose(); (f.material as Material).dispose(); }

  // ---------- the ground ----------
  const n = light ? 120 : 300, size = 2 * (PLANET_EDGE + 95), turf = new PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  { const p = turf.getAttribute('position') as BufferAttribute, uv = turf.getAttribute('uv') as BufferAttribute;
    // Closer together in the middle, where one walks, than in the mountains.
    for (let i = 0; i < p.count; i++) { let x = p.getX(i) / (size / 2), z = p.getZ(i) / (size / 2); x = x * (0.62 + 0.38 * x * x) * size / 2; z = z * (0.62 + 0.38 * z * z) * size / 2; p.setXYZ(i, x, high(x, z), z); uv.setXY(i, x / 4.6, z / 4.6); }
    turf.computeVertexNormals(); }
  const ground = new Mesh(turf, groundOf(cloths, light, air)); ground.receiveShadow = true; scene.add(ground);

  // ---------- the pool ----------
  const lake = new ShaderMaterial({
    transparent: true, uniforms: { mT: TIME, t: TIME, red: { value: RED }, blue: { value: BLUE }, air: { value: new Color(AIR) }, strong: { value: light ? 1 : 1.5 } },
    vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w;\n${HEAVEN}\n${NOISE}${air}
      void main() {
        vec2 p = w.xz - vec2(${POOL.x.toFixed(1)}, ${POOL.z.toFixed(1)}); float r = length(p) / ${POOL.r.toFixed(1)};
        vec3 v = normalize(cameraPosition - w); float still = 1.0 / (1.0 + 0.05 * length(cameraPosition - w));
        vec2 a = vec2(nFbm(p * 0.9 + t * 0.21), nFbm(p * 0.9 + 17.0 - t * 0.17)) - 0.5, b = vec2(nVal(p * 3.7 - t * 0.6), nVal(p * 3.7 + 9.0 + t * 0.5)) - 0.5;
        vec3 n = normalize(vec3((a.x * 0.16 + b.x * 0.05) * still, 1.0, (a.y * 0.16 + b.y * 0.05) * still)), m = reflect(-v, n); m.y = abs(m.y);
        float f = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        // Under the mirror: dark water, and veins of light that wander along the ground.
        float veins = pow(1.0 - abs(2.0 * nFbm(p * 0.23 + vec2(t * 0.03, -t * 0.02)) - 1.0), 9.0);
        vec3 k = mix(vec3(0.002, 0.02, 0.028), vec3(0.01, 0.75, 0.6), veins * 0.55 * smoothstep(0.1, 0.6, dot(n, v)) + smoothstep(0.8, 1.0, r) * 0.12); k = mix(k, heavenly(normalize(m)), f);
        k = mix(k, airTo(-v), mistTo(w));
        gl_FragColor = vec4(k, 0.97 * smoothstep(1.03, 0.98, r));
        #include <colorspace_fragment>
      }`,
  });
  const pool = new Mesh(new CircleGeometry(POOL.r * 1.05, 64).rotateX(-Math.PI / 2), lake), level = -0.55; pool.position.set(POOL.x, level, POOL.z); scene.add(pool);

  // ---------- what grows ----------
  const put = (m: InstancedMesh, i: number, x: number, y: number, z: number, s: number, ry: number, colour?: string | Color, sy = s) => { flat.position.set(x, y, z); flat.rotation.set(0, ry, 0); flat.scale.set(s, sy, s); flat.updateMatrix(); m.setMatrixAt(i, flat.matrix); if (colour) m.setColorAt(i, tint.set(colour as Color)); };
  const many = (g: BufferGeometry, m: Material, count: number, casts = true) => { const o = new InstancedMesh(g, m, Math.max(1, count)); o.count = count; o.castShadow = casts; o.receiveShadow = casts; scene.add(o); return o; };
  const of = (k: Growth) => GROWN.filter((g) => g.kind === k), beam = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide }), LAMPS = ['#58ffd0', '#ff77c8', '#79c8ff', '#ffd27a'];
  const skin = mist(look.solid('plaster', { side: DoubleSide, roughness: 0.34, envMapIntensity: 1.2, normalScale: new Vector2(0.5, 0.5) })), bark = barkOf(cloths, light, air, 5, 1), stone = stoneOf(cloths, light, air), gem = mist(look.solid(null, { roughness: 0.06, metalness: 0.1, envMapIntensity: 1.9, emissive: '#1a6a98', emissiveIntensity: light ? 0.9 : 1.5 }));
  mist(beam); if (!light) beam.color.multiplyScalar(2.2);
  { const g = shroom(rnd, light), l = of('shroom'), body = many(g.body, skin, l.length), shines = many(g.glow, beam, l.length, false); l.forEach((o, i) => { const y = high(o.x, o.z); put(body, i, o.x, y, o.z, o.s, o.a, ['#ffffff', '#c9a6ff', '#a6d8e6'][i % 3]); put(shines, i, o.x, y, o.z, o.s, o.a, tint.set(LAMPS[i % 3])); }); }
  const sorts = <T extends Growth>(k: T, makes: (() => BufferGeometry)[], m: Material) => makes.forEach((make, s) => { const l = of(k).filter((_, i) => i % makes.length === s), o = many(make(), m, l.length); l.forEach((t, i) => put(o, i, t.x, high(t.x, t.z), t.z, t.s, t.a)); });
  sorts('tree', [1, 2, 3].map(() => () => curl(rnd, light)), bark); sorts('crystal', [1, 2].map(() => () => crystal(rnd)), gem); sorts('rock', [1, 2, 3].map(() => () => rock(rnd, light ? 4 : 13)), stone);
  // Needles of stone where nobody comes, one behind the other into the mist, and pebbles everywhere.
  { const far = Array.from({ length: light ? 16 : 34 }, (_, i) => { const a = i * 2.39996 + rnd() * 0.5, d = PLANET_EDGE + 7 + rnd() * 42; return { x: Math.sin(a) * d, z: Math.cos(a) * d, a: rnd() * 6, s: 2.2 + rnd() * 3.4, t: 7 + rnd() * rnd() * 17 }; }).filter((o) => Math.abs(Math.atan2(o.x, -o.z)) > 0.3), o = many(rock(rnd, light ? 4 : 13), stone, far.length, false); far.forEach((t, i) => put(o, i, t.x, high(t.x, t.z) + t.t * 0.35, t.z, t.s, t.a, undefined, t.t)); }
  { const count = light ? 160 : 1400, o = many(rock(rnd, 2), stone, count, false); o.receiveShadow = true; for (let i = 0; i < count; i++) { const a = rnd() * 6.283, d = 3.5 + Math.sqrt(rnd()) * PLANET_EDGE, x = Math.sin(a) * d, z = Math.cos(a) * d, s = 0.04 + rnd() ** 4 * 0.34; put(o, i, x, high(x, z) - s * 0.2, z, Math.hypot(x - POOL.x, z - POOL.z) < POOL.r ? 0 : s, rnd() * 6, undefined, s * (0.5 + rnd() * 0.5)); } }
  // More of the trees and rocks where nobody comes, up the slopes.
  { const far = Array.from({ length: light ? 26 : 110 }, () => { const a = rnd() * 6.283, d = PLANET_EDGE + 5 + rnd() * 34; return { x: Math.sin(a) * d, z: Math.cos(a) * d, a: a * 9, s: 1 + rnd() * 0.9 }; }), o = many(curl(rnd, true), bark, far.length, false); far.forEach((t, i) => put(o, i, t.x, high(t.x, t.z) - 0.3, t.z, t.s, t.a)); }
  // The light of what shines lies on the ground round it.
  { const l = [...of('crystal').map((g) => ({ ...g, c: '#2f8fd0', w: 6 * g.s })), ...of('shroom').map((g, i) => ({ ...g, c: LAMPS[i % 3], w: 7.5 * g.s }))], m = new MeshBasicMaterial({ map: glow, transparent: true, opacity: light ? 0.35 : 0.5, blending: AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), o = many(new PlaneGeometry(1, 1, 6, 6).rotateX(-Math.PI / 2), mist(m, true), l.length, false); l.forEach((g, i) => put(o, i, g.x, high(g.x, g.z) + 0.14, g.z, g.w, 0, tint.set(g.c))); }
  const meadow = makeMeadow(scene, light, air, RED, rnd);

  // ---------- plants with an eye ----------
  const eyes = of('eye'), stalk = painted(lathe([[0.17, -0.2], [0.09, 0.2], [0.055, 0.9], [0.06, 1.45], [0.13, 1.62], [0.2, 1.7]], 9), (_x, y) => tint.set('#2f5a4a').lerp(new Color('#b06a86'), Math.min(1, Math.max(0, y - 0.7)))), stalks = many(stalk, skin, eyes.length), balls = many(eyeball('#ffb52e', undefined, light ? 16 : 26), mist(look.solid(null, { roughness: 0.04, metalness: 0.05, envMapIntensity: 1.8, emissive: '#3a2a18' })), eyes.length, false), lids = many(new SphereGeometry(1.06, 18, 10, 0, 6.284, 0, 1.35), mist(look.solid(null, { vertexColors: false, color: '#8a4a68', side: DoubleSide, roughness: 0.4 })), eyes.length, false);
  eyes.forEach((e, i) => put(stalks, i, e.x, high(e.x, e.z), e.z, e.s, e.a)); balls.frustumCulled = lids.frustumCulled = false;
  const faces = eyes.map((e) => ({ turn: e.a, tip: 0 }));

  // ---------- dust that shines ----------
  const DUST = light ? 160 : 420, dust = new Float32Array(DUST * 3), seeds = Array.from({ length: DUST }, () => [rnd() * 60 - 30, rnd() * 9, rnd() * 60 - 30, rnd() * 6]);
  const specks = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(dust, 3)), new PointsMaterial({ map: glow, color: '#8dffe0', size: 0.17, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); specks.frustumCulled = false; scene.add(specks);

  const back = makePortal(scene, RETURN, 0, look, glow, ['#3a1206', '#ffb45a', '#d8ffd0']);
  const beasts = makeBeasts(scene, look, glow, skin, mist), lens = light ? null : makeLens(renderer, RED), coins = coinField(scene, high, light); let share = 1;

  return {
    coins, scene, portals: [RETURN], high, settle: settlePlanet, route: routePlanet, doorAt: nearReturn, shade: [Math.atan2(-RED.x, -RED.z) - Math.atan2(-SUN.x, -SUN.z), 0.75, LOW],
    enter(r) { r.toneMappingExposure = light ? 1.12 : 0.78; r.setClearColor(AIR); },
    ...(lens ? { paint: (r, camera) => (share > 0.55 ? lens.paint(r, scene, camera) : r.render(scene, camera)) } : {}),
    ease(k) { share = k; meadow.ease(k); },
    close() { lens?.close(); cloths.close(); },
    sight(x, z, cx, cz, cy) { let best = 1; for (const g of GROWN) if ((g.kind === 'rock' && g.s > 1) || g.kind === 'crystal') { if (cy > high(g.x, g.z) + g.s * 1.6 + 1) continue; best = Math.min(best, hitRound(x, z, cx, cz, g.x, g.z, g.r)); } return best; },
    pick(ray) { const hit = ray.intersectObjects([back.face, ground], false)[0]; return hit ? { distance: hit.distance, point: hit.point, door: hit.object === back.face ? RETURN : null } : null; },
    tick(clock, me) {
      TIME.value = clock; meadow.round(me.x, me.z, me.yaw); back.tick(clock); dome.position.set(me.x, 0, me.z);
      eyes.forEach((e, i) => {
        // Every eye follows whoever is near, slowly, and shuts for a moment now and then. Nobody near: it dreams.
        const y = high(e.x, e.z) + 1.86 * e.s, d = Math.hypot(me.x - e.x, me.z - e.z), f = faces[i], want = d < 26 ? Math.atan2(me.x - e.x, me.z - e.z) : e.a + Math.sin(clock * 0.3 + i) * 0.8; let t = (want - f.turn) % (Math.PI * 2); if (t > Math.PI) t -= Math.PI * 2; if (t < -Math.PI) t += Math.PI * 2; f.turn += t * 0.06; f.tip += ((d < 26 ? Math.atan2(y - high(me.x, me.z) - 1.5, d) : 0.25) - f.tip) * 0.06;
        const b = (clock * 0.21 + i * 0.377) % 1, shut = b < 0.035 ? Math.sin(b / 0.035 * Math.PI) : d < 3.2 ? 0.75 : 0, s = 0.27 * e.s;
        flat.rotation.order = 'YXZ'; flat.position.set(e.x, y, e.z); flat.rotation.set(f.tip, f.turn, 0); flat.scale.setScalar(s); flat.updateMatrix(); balls.setMatrixAt(i, flat.matrix);
        flat.rotation.set(-0.75 + shut * 1.5, f.turn, 0); flat.updateMatrix(); lids.setMatrixAt(i, flat.matrix); flat.rotation.order = 'XYZ';
      });
      balls.instanceMatrix.needsUpdate = lids.instanceMatrix.needsUpdate = true;
      // The dust is always round the one who walks.
      seeds.forEach(([sx, sy, sz, p], i) => { const wrap = (v: number, m: number) => ((v - m + 30) % 60 + 60) % 60 - 30 + m, x = wrap(sx + Math.sin(clock * 0.21 + p) * 1.6 + clock * 0.25, me.x), z = wrap(sz + Math.cos(clock * 0.17 + p * 2) * 1.6, me.z); dust[i * 3] = x; dust[i * 3 + 1] = high(x, z) + 0.3 + sy * (0.8 + 0.2 * Math.sin(clock * 0.3 + p)); dust[i * 3 + 2] = z; }); specks.geometry.getAttribute('position').needsUpdate = true;
      beasts(clock, me); coins.tick(clock, me);
    },
  };
}
/** How far along a line a round thing stands in the way, from 0 to 1. */
function hitRound(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = ((cx - ax) * dx + (cz - az) * dz) / l2, off = Math.hypot(ax + dx * t - cx, az + dz * t - cz);
  if (off >= r || t < 0) return 1;
  const k = t - Math.sqrt((r * r - off * off) / l2); return k > 0 && k < 1 ? k : 1;
}
