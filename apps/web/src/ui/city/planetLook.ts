// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, Color, DataTexture, DataUtils, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshLambertMaterial, MeshStandardMaterial, NoColorSpace, RedFormat, RepeatWrapping, SRGBColorSpace, SphereGeometry, TextureLoader, Vector2, Vector3, type Material, type Scene, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { PLANET_EDGE, POOL, RETURN, high } from '../../lib/city/planet';

/**
 * What the planet behind the portal is made of: wet stone, earth, moss and bark (pictures by tools/planet/textures.py),
 * a mist that lies in the hollows and glows towards the suns, and grass and ferns that the graphics chip grows around
 * whoever walks there. A computer gets all of it, with the relief of every stone; a phone the colours, the mist and less grass.
 */
const FILES = import.meta.glob<string>('../../assets/planet/*.webp', { eager: true, query: '?url', import: 'default' });
type Kind = 'rock' | 'earth' | 'moss' | 'bark';
const KINDS: Kind[] = ['rock', 'earth', 'moss', 'bark'];
export interface Cloths { of(k: Kind): Texture; relief(k: Kind): Texture | null; close(): void }
/** `tell` hears how much has arrived, 0 to 1. */
export async function loadCloths(light: boolean, tell: (share: number) => void): Promise<Cloths> {
  const loader = new TextureLoader(), got = new Map<string, Texture>(), names = KINDS.flatMap((k) => (light ? [`${k}-s`] : [k, `${k}-n`])); let done = 0; tell(0);
  await Promise.all(names.map(async (n) => { const t = await loader.loadAsync(FILES[`../../assets/planet/${n}.webp`]); t.colorSpace = n.endsWith('-n') ? NoColorSpace : SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = light ? 2 : 8; got.set(n, t); tell(++done / names.length); }));
  return { of: (k) => got.get(light ? `${k}-s` : k)!, relief: (k) => got.get(`${k}-n`) ?? null, close: () => got.forEach((t) => t.dispose()) };
}

/** The seconds, for everything here that moves. */
export const TIME = { value: 0 };
export const NOISE = `
float nHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float nVal(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(nHash(i), nHash(i + vec2(1.0, 0.0)), f.x), mix(nHash(i + vec2(0.0, 1.0)), nHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float nFbm(vec2 p) { return nVal(p) * 0.55 + nVal(p * 2.13 + 5.2) * 0.28 + nVal(p * 4.37 + 1.7) * 0.17; }
// Where moss and grass grow, 0 to 1, and where water stands. The grass and the ground ask the same.
float mossAt(vec2 p) { return smoothstep(0.36, 0.52, nFbm(p * 0.075 + 3.0)); }
float waterAt(vec2 p) { return smoothstep(0.545, 0.62, nFbm(p * 0.13 + 41.0)) * (1.0 - mossAt(p) * 0.85); }
`;
/** The air: \`red\` and \`blue\` stand where the suns do. Written into a shader once the suns are known. */
export const airOf = (air: Color, red: Vector3, blue: Vector3) => {
  const v = (a: { toArray(): number[] }) => `vec3(${a.toArray().map((x) => x.toFixed(4)).join(', ')})`;
  return `
uniform float mT;
const vec3 RED = ${v(red)}, BLUE = ${v(blue)}, AIR = ${v(air)};
vec3 airTo(vec3 v) { float s = max(dot(v, RED), 0.0), q = max(dot(v, BLUE), 0.0); return AIR + vec3(0.95, 0.26, 0.10) * pow(s, 9.0) * 0.42 + vec3(1.0, 0.42, 0.14) * pow(s, 60.0) * 0.25 + vec3(0.2, 0.45, 0.8) * pow(q, 40.0) * 0.25; }
// How much of the air lies between the eye and w: thick and in drifts near the ground, thin above, and more with every step.
float mistTo(vec3 w) {
  vec3 r = w - cameraPosition; float d = length(r), k = 0.3 * r.y, near = exp(-0.3 * max(cameraPosition.y, 0.0));
  float low = 0.021 * near * d * (abs(k) > 0.001 ? (1.0 - exp(-k)) / k : 1.0);
  low *= 0.35 + 1.3 * nVal(w.xz * 0.06 + vec2(mT * 0.05, mT * 0.02));
  return 1.0 - exp(-low * smoothstep(1.0, 14.0, d) - pow(max(d - 8.0, 0.0) / 150.0, 1.35) * 1.25);
}
`;
};
/** Puts a thing into the air of the planet; `more` may change its shader further. `adds`: it shines, so the air only dims it. */
export function misty<T extends Material>(m: T, air: string, opts: { adds?: boolean; key?: string; more?: (s: WebGLProgramParametersWithUniforms) => void } = {}): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.mT = TIME;
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vMist;\nvoid main() {').replace('#include <fog_vertex>', 'vMist = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vMist;\n${NOISE}${air}\nvoid main() {`)
      .replace('#include <fog_fragment>', opts.adds ? 'gl_FragColor.rgb *= 1.0 - mistTo(vMist);' : 'gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(airTo(normalize(vMist - cameraPosition)), 1.0)).rgb, mistTo(vMist));');
    opts.more?.(s);
  };
  m.customProgramCacheKey = () => `misty ${opts.adds ? 'adds' : ''} ${opts.key ?? ''}`; (m as T & { fog: boolean }).fog = false;
  return m;
}

/** The side of things that is seen: which pictures lie on them, where they are wet. `flat`: the ground; else stones, whose tops are mossy. */
function clothed(cloths: Cloths, light: boolean, air: string, flat: boolean): Material {
  const m = light ? new MeshLambertMaterial() : new MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  return misty(m, air, { key: `cloth ${flat} ${light}`, more: (s) => {
    s.uniforms.tRock = { value: cloths.of('rock') }; s.uniforms.tEarth = { value: cloths.of('earth') }; s.uniforms.tMoss = { value: cloths.of('moss') };
    if (!light) { s.uniforms.tRockN = { value: cloths.relief('rock') }; s.uniforms.tEarthN = { value: cloths.relief('earth') }; s.uniforms.tMossN = { value: cloths.relief('moss') }; }
    s.vertexShader = s.vertexShader.replace('varying vec3 vMist;', 'varying vec3 vMist, vSide;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvSide = transpose(mat3(viewMatrix)) * transformedNormal;');
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vMist;', `varying vec3 vMist, vSide; uniform sampler2D tRock, tEarth, tMoss${light ? '' : ', tRockN, tEarthN, tMossN'};\nfloat gRough = 1.0; vec3 gLean = vec3(0.0);
      // Two sizes of the same picture over each other: nobody sees it repeat.
      vec4 twice(sampler2D t, vec2 p) { return mix(texture2D(t, p), texture2D(t, mat2(0.8, -0.6, 0.6, 0.8) * p * 0.37 + 0.31), 0.42); }`)
      .replace('#include <map_fragment>', `
      vec3 side = normalize(vSide); vec2 g = vMist.xz; float hR = 0.5, hE = 0.5, hM = 0.5, wet = 0.0; vec3 lR = vec3(0.0), lE = vec3(0.0), lM = vec3(0.0), c;
      ${flat ? '' : 'vec3 tw = pow(abs(side), vec3(5.0)); tw /= tw.x + tw.y + tw.z; vec3 q3 = vMist * 0.42;'}
      vec3 cM = ${light ? 'texture2D(tMoss, g * 0.38).rgb' : 'twice(tMoss, g * 0.38).rgb'}, cR = ${flat ? 'twice(tRock, g * 0.19).rgb' : 'texture2D(tRock, q3.zy).rgb * tw.x + texture2D(tRock, q3.xz).rgb * tw.y + texture2D(tRock, q3.xy).rgb * tw.z'};
      ${light ? '' : `{ vec3 n = twice(tMossN, g * 0.38).xyz; lM = vec3(n.x * 2.0 - 1.0, 0.0, 1.0 - n.y * 2.0); hM = n.z; }
      ${flat ? '{ vec3 n = twice(tRockN, g * 0.19).xyz; lR = vec3(n.x * 2.0 - 1.0, 0.0, 1.0 - n.y * 2.0); hR = n.z; }'
        : `{ vec3 a = texture2D(tRockN, q3.zy).xyz, b = texture2D(tRockN, q3.xz).xyz, e = texture2D(tRockN, q3.xy).xyz; lR = vec3(0.0, a.y * 2.0 - 1.0, a.x * 2.0 - 1.0) * tw.x + vec3(b.x * 2.0 - 1.0, 0.0, 1.0 - b.y * 2.0) * tw.y + vec3(e.x * 2.0 - 1.0, e.y * 2.0 - 1.0, 0.0) * tw.z; hR = dot(vec3(a.z, b.z, e.z), tw); }`}`}
      ${flat ? `
      vec3 cE = twice(tEarth, g * 0.27).rgb; ${light ? '' : '{ vec3 n = twice(tEarthN, g * 0.27).xyz; lE = vec3(n.x * 2.0 - 1.0, 0.0, 1.0 - n.y * 2.0); hE = n.z; }'}
      float moss = mossAt(g), steep = 1.0 - side.y, bare = smoothstep(0.42, 0.62, steep * 2.4 + smoothstep(6.0, 15.0, vMist.y) + smoothstep(0.52, 0.72, nFbm(g * 0.17 + 19.0)) * 0.75 + (hR - 0.5) * 0.5);
      moss = smoothstep(0.32, 0.62, moss + (hM - hE) * 0.4); c = mix(mix(cE, cM, moss), cR, bare);
      float lowness = 1.0 - mix(mix(hE, hM, moss), hR, bare); wet = clamp(waterAt(g) * 1.35 - 0.35 + (lowness - 0.5) * 0.9, 0.0, 1.0) * (1.0 - smoothstep(0.012, 0.05, steep)); wet = smoothstep(0.15, 0.5, wet);
      gLean = mix(mix(lE, lM * 0.8, moss), lR * 1.1, bare); gRough = mix(mix(0.5, 0.82, moss), 0.42, bare);
      c *= mix(vec3(0.82, 0.8, 1.1), vec3(1.2, 0.98, 0.92), nFbm(g * 0.045));` : `
      float top = smoothstep(0.5, 0.8, side.y + (hR - 0.5) * 0.7 + (nVal(g * 0.9) - 0.5) * 0.5) * 0.9; c = mix(cR, cM * 1.15, top); gLean = mix(lR * 1.35, lM * 0.8, top); gRough = mix(0.3 + 0.25 * hR, 0.85, top);
      c *= 0.55 + 0.45 * smoothstep(-0.7, 0.4, side.y);`}
      c *= mix(1.0, 0.3, wet); gRough = mix(gRough, 0.035, wet);
      // Water that stands trembles a little.
      gLean = mix(gLean, vec3(nVal(g * 2.3 + mT * 0.5) + nVal(g * 5.1 - mT * 0.7) - 1.0, 0.0, nVal(g * 2.6 - mT * 0.45 + 7.0) + nVal(g * 4.7 + mT * 0.6 + 3.0) - 1.0) * 0.016, wet);
      ${light ? 'c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(1.12, 0.98, 0.94), 0.45) * 1.7;' : ''}
      diffuseColor.rgb = c;`);
    // A phone gets no real mirror: standing water shows the colour of the air above it and the red sun.
    if (light && flat) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 e = normalize(vMist - cameraPosition), m = reflect(e, normalize(vec3(gLean.x * 2.0, 1.0, gLean.z * 2.0))); float low = 1.0 - max(m.y, 0.0);
      vec3 above = mix(vec3(0.05, 0.035, 0.12), airTo(m), low * low); outgoingLight = mix(outgoingLight, above, wet * (0.3 + 0.62 * pow(low, 3.0))); }
      #include <opaque_fragment>`);
    if (!light) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * gLean * 1.15);');
  } });
}
export const groundOf = (cloths: Cloths, light: boolean, air: string) => clothed(cloths, light, air, true);
export const stoneOf = (cloths: Cloths, light: boolean, air: string) => clothed(cloths, light, air, false);
/** Bark, wet like everything here; it lies on a shape by the shape's own places. */
export function barkOf(cloths: Cloths, light: boolean, air: string, round: number, along: number): Material {
  const fit = (t: Texture) => { const c = t.clone(); c.repeat.set(round, along); c.rotation = 0; return c; };
  if (light) return misty(new MeshLambertMaterial({ map: fit(cloths.of('bark')), vertexColors: true, side: DoubleSide }), air, { key: 'bark light' });
  return misty(new MeshStandardMaterial({ map: fit(cloths.of('bark')), normalMap: fit(cloths.relief('bark')!), normalScale: new Vector2(1.4, 1.4), roughness: 0.48, vertexColors: true, side: DoubleSide }), air, { key: 'bark', more: (s) => {
    // The third number of our reliefs is a height, not a part of the lean.
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0; mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize(tbn * mapN);');
  } });
}

// ---------- what the graphics chip grows ----------
const REACH = PLANET_EDGE + 12;
/** The heights of the ground as a picture the chip can read. */
function heights(n: number): DataTexture {
  const d = new Uint16Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = DataUtils.toHalfFloat(high(((i + 0.5) / n * 2 - 1) * REACH, ((j + 0.5) / n * 2 - 1) * REACH));
  const t = new DataTexture(d, n, n, RedFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t;
}
const strip = (parts: number, wide: number, tall: number, lean: number, colour: (u: number, c: Color) => void, into: { pos: number[]; col: number[]; idx: number[] }, at = (x: number, y: number, z: number): [number, number, number] => [x, y, z]) => {
  const c = new Color(), n = into.pos.length / 3;
  for (let i = 0; i <= parts; i++) { const u = i / parts, w = wide * (1 - u ** 1.6); for (const s of i === parts ? [0] : [-1, 1]) { into.pos.push(...at(s * w, u * tall * (1 - lean * u * 0.35), u * u * lean * tall)); colour(u, c); into.col.push(c.r, c.g, c.b); } }
  for (let i = 0; i < parts; i++) { const a = n + i * 2; if (i < parts - 1) into.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else into.idx.push(a, a + 1, a + 2); }
};
const shapeFrom = (p: { pos: number[]; col: number[]; idx: number[] }, count: number, rnd: () => number): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(p.pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(p.col), 3)); g.setIndex(p.idx);
  const seat = new Float32Array(count * 4); for (let i = 0; i < seat.length; i++) seat[i] = rnd(); g.setAttribute('seat', new InstancedBufferAttribute(seat, 4)); g.instanceCount = count; return g;
};
export interface Meadow { /** Grows round this place, ahead of who looks along `yaw`. */ round(x: number, z: number, yaw: number): void; /** A device that cannot keep up gets less of it: 1 all, 0 none. */ ease(share: number): void }
export function makeMeadow(scene: Scene, light: boolean, air: string, red: Vector3, rnd: () => number): Meadow {
  const map = { value: heights(light ? 256 : 512) }, me = { value: new Vector3() }, beds: { g: InstancedBufferGeometry; full: number }[] = [];
  /** `field`: how wide the square is that moves along; `size`: how high; `where`: how thick it grows, from moss and water. */
  const bed = (g: InstancedBufferGeometry, field: number, ahead: number, size: string, where: string, sway: number, shine: number, name: string) => {
    const centre = { value: new Vector2() }, m = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
    misty(m, air, { key: name, more: (s) => {
      Object.assign(s.uniforms, { gHigh: map, gMe: me, gC: centre });
      s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 seat; uniform sampler2D gHigh; uniform vec3 gMe; uniform vec2 gC; uniform float mT; varying float vSeed, vUp;\n${NOISE}\nvoid main() {`)
        .replace('#include <beginnormal_vertex>', `
        vec2 q = mod(seat.xy * ${field.toFixed(1)} - gC + ${(field / 2).toFixed(1)}, ${field.toFixed(1)}) - ${(field / 2).toFixed(1)} + gC; float moss = mossAt(q), water = waterAt(q);
        float grow = (${where}) * smoothstep(${(field / 2).toFixed(1)}, ${(field * 0.36).toFixed(1)}, length(q - gC)) * smoothstep(${(POOL.r - 0.6).toFixed(1)}, ${(POOL.r + 1).toFixed(1)}, length(q - vec2(${POOL.x.toFixed(1)}, ${POOL.z.toFixed(1)}))) * smoothstep(2.6, 4.2, length(q - vec2(${RETURN.x.toFixed(1)}, ${RETURN.z.toFixed(1)}))) * step(length(q), ${(REACH - 1).toFixed(1)});
        float high = (${size}) * grow; float a = seat.z * 6.2832; vec2 to = vec2(sin(a), cos(a)); vec3 b = position; b.xz = vec2(b.x * to.y + b.z * to.x, -b.x * to.x + b.z * to.y);
        float up = b.y; b *= high; vec2 wind = vec2(sin(mT * 1.1 + q.x * 0.21 + q.y * 0.13) + 0.5 * sin(mT * 2.7 + q.x * 0.9 + seat.w * 4.0), cos(mT * 0.9 + q.y * 0.19)) * ${sway.toFixed(3)};
        // It bends away from whoever walks through it.
        vec2 off = q - gMe.xz; float push = smoothstep(1.1, 0.15, length(off)); b.xz += (wind * up * up * high) + normalize(off + 0.001) * push * up * 0.5 * high; b.y *= 1.0 - push * 0.55;
        vec3 grown = vec3(q.x, texture2D(gHigh, q / ${(REACH * 2).toFixed(1)} + 0.5).r - 0.03, q.y) + b; vec3 objectNormal = normalize(vec3(to.x * 0.35, 1.0, to.y * 0.35)); vSeed = seat.w; vUp = up;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = grown;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying float vSeed, vUp;\nvoid main() {')
        // Against the light a blade shines through.
        .replace('#include <emissivemap_fragment>', `{ vec3 v = normalize(vMist - cameraPosition); float s = pow(max(dot(v, RED), 0.0), 3.0); totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.42, 0.2) * s * 1.6 + 0.02) * vUp; ${shine ? `totalEmissiveRadiance += diffuseColor.rgb * smoothstep(0.86, 1.0, vUp) * ${shine.toFixed(1)};` : ''} }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(0.75, 0.9, 1.15), vec3(1.25, 0.85, 0.95), fract(vSeed * 7.3)) * (0.75 + 0.5 * vSeed) * (0.25 + 0.75 * min(1.0, vUp * 1.6));');
    } });
    const o = new Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; scene.add(o); beds.push({ g, full: g.instanceCount });
    return (x: number, z: number, yaw: number) => centre.value.set(x - Math.sin(yaw) * ahead, z - Math.cos(yaw) * ahead);
  };
  const empty = () => ({ pos: [] as number[], col: [] as number[], idx: [] as number[] }), mix = (a: string, b: string, k = 1) => { const p = new Color(a), q = new Color(b); return (u: number, c: Color) => { c.copy(p).lerp(q, u ** k); }; };
  const blade = empty(); strip(light ? 2 : 4, light ? 0.05 : 0.026, 1, 0.55, mix('#2a5a5c', '#9fd0b8'), blade);
  const grow = [bed(shapeFrom(blade, light ? 9000 : 110000, rnd), light ? 30 : 40, light ? 10 : 14, '0.22 + 0.42 * seat.w * seat.w + 0.2 * moss', 'smoothstep(0.02 + 0.5 * seat.w, 0.3 + 0.5 * seat.w, moss) * (1.0 - water)', 0.1, 0, `grass ${light}`)];
  // Ferns: fronds that arch, each with leaves along both sides.
  const fern = empty(), leaf = mix('#2f6660', '#8fd8b8'), rose = new Color('#d88bb4');
  for (let f = 0, n = light ? 5 : 8; f < n; f++) {
    const a = f / n * 6.283 + (f % 2) * 0.3, long = 0.85 + (f % 3) * 0.14, arch = (u: number): [number, number] => [u * long * 0.95, Math.sin(Math.min(1, u * 1.15) * 2.2) * 0.62 * long], turn = (x: number, y: number, z: number): [number, number, number] => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
    const pairs = light ? 6 : 13;
    for (let k = 1; k <= pairs; k++) for (const s of [-1, 1]) { const u = k / (pairs + 0.6), [z, y] = arch(u), wide = Math.sin(u * 2.7 + 0.35) * 0.27 * long, i = fern.pos.length / 3, thick = 0.62 / pairs * long; fern.pos.push(...turn(0, y, z - thick * 0.5), ...turn(s * wide, y - wide * 0.35, z + wide * 0.55), ...turn(0, y, z + thick * 0.55)); const c = new Color(); leaf(u, c); c.lerp(rose, u > 0.8 ? (u - 0.8) * 2.4 : 0); fern.col.push(c.r * 0.7, c.g * 0.7, c.b * 0.7, c.r * 1.25, c.g * 1.25, c.b * 1.25, c.r * 0.8, c.g * 0.8, c.b * 0.8); fern.idx.push(i, i + 1, i + 2); }
  }
  grow.push(bed(shapeFrom(fern, light ? 260 : 1500, rnd), light ? 44 : 74, light ? 15 : 24, '0.5 + 0.75 * seat.w', 'smoothstep(0.25, 0.7, moss) * step(0.42, nVal(q * 0.35 + 9.0)) * (1.0 - water)', 0.05, 0, `fern ${light}`));
  // Thin stems with a drop of light at the end.
  const bell = empty(); strip(4, 0.008, 1, 0.3, mix('#2a4a50', '#7fd8c8', 3), bell);
  { const ball = new SphereGeometry(0.045, 8, 6), p = ball.getAttribute('position'), n = bell.pos.length / 3; for (let i = 0; i < p.count; i++) { bell.pos.push(p.getX(i), p.getY(i) * 1.3 + 0.9, p.getZ(i) + 0.3); bell.col.push(0.35, 1.0, 0.82); } for (const i of Array.from(ball.index!.array)) bell.idx.push(n + i); }
  grow.push(bed(shapeFrom(bell, light ? 130 : 700, rnd), light ? 40 : 60, light ? 14 : 20, '0.4 + 0.6 * seat.w', 'smoothstep(0.3, 0.6, moss) * step(0.5, nVal(q * 0.22 + 31.0))', 0.09, light ? 1.2 : 5, `bell ${light}`));
  return {
    round(x, z, yaw) { me.value.set(x, 0, z); for (const g of grow) g(x, z, yaw); },
    ease(share) { for (const b of beds) b.g.instanceCount = Math.round(b.full * Math.max(0.12, Math.min(1, share))); },
  };
}
