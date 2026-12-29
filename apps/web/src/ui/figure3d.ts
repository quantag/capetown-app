// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Bone, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, EqualStencilFunc, Group, IncrementStencilOp, LatheGeometry, MeshLambertMaterial, MeshStandardMaterial, SRGBColorSpace, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, SphereGeometry, TextureLoader, TorusGeometry, Vector2, Vector3, type Material, type Texture } from 'three';
import { gunzipSync } from 'fflate';
import DATA from '../assets/city/people.bin.gz?url';
import PICTURE from '../assets/city/people.webp?url';
import { CLOTHS, HAIRS, SHOES, SKINS, type Look } from '../lib/figure/look';

/**
 * Somebody on foot, in three dimensions, by their look (lib/figure/look.ts): a body with natural proportions, hair,
 * clothes, shoes, a hat, glasses. Stands on y = 0 and looks along +z. Used by the village (ui/city/view.ts) and by the
 * editor on the profile (ui/FigureEditor.tsx), so both show the same person.
 *
 * The bodies, clothes and hair are MakeHuman's (CC0, see NOTICE), made ready by tools/city/people.py: one file with the
 * shapes and one picture for all of them. They are fetched by `loadPeople`, which must have come back before
 * `makeFigure` is called. Whoever is drawn is one shape with thirteen bones, so forty people cost forty calls.
 */
export interface Figure {
  all: Group;
  /** `phase` runs with the steps; `much` from 0 (standing) to 1. */
  swing(phase: number, much: number): void;
  /** How high the top of the head (or hat) is: a name goes over it. */
  top: number;
  /** A pale figure one can see through. */
  ghost(): void;
  /**
   * Its shadow on the ground, moving as it moves: the same shape laid flat along the light of a sun that stands at
   * `sun`, on ground with this slope (its upright). Null: none. One more call for the graphics card, no shadow picture.
   */
  shade(sun: Vector3 | null, slope: Vector3, dark: number): void;
  /** Frees what the figure holds on the graphics card. */
  close(): void;
}

interface PieceHead { name: string; n: number; tris: number; idx: number; uv: number; bones: number; weights: number; pos: number[]; nor: number[]; slim: [number, number][]; broad: [number, number][] }
interface Head { bones: string[]; joints: [number, number, number][][]; under: { names: string[]; at: number }; pieces: PieceHead[] }
interface People { head: Head; raw: ArrayBuffer; at: number; picture: Texture; pieces: Map<string, PieceHead> }
let people: People | null = null, coming: Promise<void> | null = null;
/** Fetches the shapes and the picture, once. */
export function loadPeople(): Promise<void> {
  return coming ??= (async () => {
    const [bytes, picture] = await Promise.all([fetch(DATA).then(async (r) => { if (!r.ok) throw new Error('The people did not arrive.'); return new Uint8Array(await r.arrayBuffer()); }), new TextureLoader().loadAsync(PICTURE)]);
    // Some servers unpack it on the way.
    const flat = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes, raw = flat.slice().buffer, n = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as Head;
    picture.colorSpace = SRGBColorSpace; picture.anisotropy = 4;
    people = { head, raw, at: 4 + n + (-n & 3), picture, pieces: new Map(head.pieces.map((p) => [p.name, p])) };
  })().catch((e: unknown) => { coming = null; throw e; });
}

/** The point of the picture where the cloth is plain, for what has no picture of its own. */
const PLAIN: [number, number] = [(1536 + 128) / 2048, 1 - (1536 + 128) / 2048];
interface Part { pos: Float32Array; nor: Float32Array; uv: Float32Array; bones: Uint8Array; weights: Uint8Array; idx: ArrayLike<number>; colour: Color }

/** A piece on the body of this shape: `her` picks one of the two bodies, `build` slim, regular or broad. */
function piece(name: string, her: number, build: number, colour: string | Color): Part {
  const { raw, at, pieces } = people!, p = pieces.get(name)!, n = p.n, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const q = new Int16Array(raw, at + p.pos[her], n * 3), m = new Int8Array(raw, at + p.nor[her], n * 3), u = new Uint16Array(raw, at + p.uv, n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = q[i] / 32767 * 2.2; nor[i] = m[i] / 127; }
  if (build !== 1) { const [from, most] = (build ? p.broad : p.slim)[her], d = new Int8Array(raw, at + from, n * 3); for (let i = 0; i < n * 3; i++) pos[i] += d[i] / 127 * most; }
  for (let i = 0; i < n * 2; i++) uv[i] = u[i] / 65535;
  return { pos, nor, uv, bones: new Uint8Array(raw, at + p.bones, n * 4), weights: new Uint8Array(raw, at + p.weights, n * 4), idx: new Uint16Array(raw, at + p.idx, p.tris * 3), colour: new Color(colour) };
}
/** A made shape that moves with one bone. */
function fixed(g: BufferGeometry, bone: number, colour: string | Color, x = 0, y = 0, z = 0): Part {
  g.translate(x, y, z); const n = g.getAttribute('position').count, uv = new Float32Array(n * 2), bones = new Uint8Array(n * 4), weights = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { uv.set(PLAIN, i * 2); bones[i * 4] = bone; weights[i * 4] = 255; }
  const idx = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
  return { pos: g.getAttribute('position').array as Float32Array, nor: g.getAttribute('normal').array as Float32Array, uv, bones, weights, idx, colour: new Color(colour) };
}
const turned = (pts: [number, number][], n = 28) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), n);

const stuffs = new Map<string, Material>();
const stuff = (light: boolean): Material => {
  const k = light ? 'light' : 'full'; let m = stuffs.get(k);
  if (!m) { const o = { map: people!.picture, vertexColors: true, alphaTest: 0.42, side: DoubleSide }; m = light ? new MeshLambertMaterial(o) : new MeshStandardMaterial({ ...o, roughness: 0.78, metalness: 0, envMapIntensity: 0.9 }); stuffs.set(k, m); }
  return m;
};

/** Lays a figure flat on the ground along the light. The stencil lets each point grow dark only once, however many limbs lie over it. */
let flat: ShaderMaterial | null = null;
const shadow = (): ShaderMaterial => flat ??= new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: EqualStencilFunc, stencilZPass: IncrementStencilOp,
  uniforms: { map: { value: people!.picture }, sun: { value: new Vector3() }, slope: { value: new Vector3() }, dark: { value: 0.6 } },
  vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    uniform vec3 sun, slope; varying vec2 at; varying float far;
    void main() {
      #include <begin_vertex>
      #include <skinbase_vertex>
      #include <skinning_vertex>
      vec4 w = modelMatrix * vec4(transformed, 1.0); vec3 foot = modelMatrix[3].xyz + slope * 0.07;
      float up = dot(w.xyz - foot, slope); w.xyz -= sun * max(up, 0.0) / max(dot(sun, slope), 0.12); far = up; at = uv;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: 'uniform sampler2D map; uniform float dark; varying vec2 at; varying float far; void main() { if (texture2D(map, at).a < 0.42) discard; gl_FragColor = vec4(0.03, 0.03, 0.06, dark * (1.0 - 0.3 * clamp(far / 1.8, 0.0, 1.0))); }',
});

export function makeFigure(look: Look, light = false): Figure {
  if (!people) throw new Error('loadPeople first');
  const { head } = people;
  // One of two bodies: the look does not ask which, so what is worn and how the hair is decides; a beard has the last word.
  const her = !look.beard && (look.bottom >= 2 || [2, 3, 4, 6].includes(look.hair)) ? 1 : 0, build = look.build, tall = [0.945, 1, 1.055][look.height];
  const joints = head.joints[her * 3 + build], B = (n: string) => head.bones.indexOf(n), HEAD = B('head'), CHEST = B('chest'), high = her ? 1.7 : 1.8;
  const top = CLOTHS[look.topColour], bottom = CLOTHS[look.bottomColour], hat = CLOTHS[look.hatColour], hair = new Color(HAIRS[look.hairColour]).multiplyScalar(1.15), dark = '#17181d';
  const worn: string[] = [], parts: Part[] = [], wear = (name: string, colour: string | Color) => { worn.push(name); parts.push(piece(name, her, build, colour)); };
  const dress = look.bottom === 3;
  if (dress) wear('dress', bottom);
  else {
    if (look.top === 1) { wear('jacket', top); wear('shirt', '#f3efe6'); } else wear(['sweater', '', 'tshirt', 'sweater', 'vest'][look.top], top);
    wear(['trousers', 'shorts', 'skirt'][look.bottom], bottom);
  }
  wear('shoes', SHOES[look.shoes]); wear('socks', look.shoes === 0 ? '#3a3b40' : '#ece8df');
  // Under a hat the hair lies flat.
  const covered = look.hat >= 1 && look.hat <= 4, style = covered && [4, 5, 7].includes(look.hair) ? 1 : look.hair;
  if (style) wear(`hair${style}`, hair);
  if (look.beard) wear(look.beard === 1 ? 'beard' : 'moustache', hair); if (look.beard === 1) wear('moustache', hair);
  parts.push(piece('eyes', her, build, '#ffffff'), piece('brows', her, build, new Color(HAIRS[look.hairColour]).multiplyScalar(0.8)));
  // The body itself, without what is under the clothes.
  { const b = piece('body', her, build, SKINS[look.skin]), bits = new Uint16Array(people.raw, people.at + head.under.at, b.idx.length / 3), mask = worn.reduce((m, n) => { const i = head.under.names.indexOf(n); return i < 0 ? m : m | 1 << i; }, 0), idx: number[] = [];
    for (let i = 0; i < bits.length; i++) if (!(bits[i] & mask)) idx.push(b.idx[i * 3], b.idx[i * 3 + 1], b.idx[i * 3 + 2]);
    b.idx = idx; b.colour.multiplyScalar(0.98); parts.push(b); }

  // Where the eyes are says where glasses and hats go.
  const eyes = piece('eyes', her, build, '#fff').pos; let ey = 0, ez = 0, ex = 0; for (let i = 0; i < eyes.length; i += 3) { ey += eyes[i + 1]; ez = Math.max(ez, eyes[i + 2]); ex += Math.abs(eyes[i]); } ey /= eyes.length / 3; ex /= eyes.length / 3;
  const cy = high - 0.105, cz = ez - 0.093, on = (g: BufferGeometry, colour: string | Color, x = 0, y = 0, z = 0) => parts.push(fixed(g, HEAD, colour, x, y, z));
  // Over the hair: a little larger than the skull, longer than wide.
  const over = 1 + (look.hair ? 0.15 : 0), shell = (r: number, y0: number, h: number) => { const pts: [number, number][] = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; pts.push([Math.max(0.0001, Math.cos(a) * r), y0 + Math.sin(a) * h]); } return turned(pts, 28).scale(0.88 * over, 1, 1.08 * over); };
  let up = high + (style === 5 ? 0.05 : style ? 0.02 : 0);
  switch (look.hat) {
    case 1: on(shell(0.105, 0, 0.112), hat, 0, cy + 0.008, cz); on(new CylinderGeometry(0.1, 0.1, 0.008, 24, 1, false, -1.25, 2.5).scale(0.95, 1, 1.15).rotateX(0.14), hat, 0, cy + 0.02, cz + 0.075); on(new SphereGeometry(0.008, 8, 6), hat, 0, cy + 0.12, cz); up = cy + 0.125; break;
    case 2: on(shell(0.107, 0, 0.145), hat, 0, cy + 0.0, cz); on(turned([[0.104, 0], [0.112, 0.006], [0.112, 0.044], [0.104, 0.05]]).scale(0.89 * over, 1, 1.09 * over), new Color(hat).multiplyScalar(0.85), 0, cy - 0.004, cz); on(new SphereGeometry(0.03, 14, 10), '#f3efe6', 0, cy + 0.165, cz); up = cy + 0.19; break;
    case 3: on(turned([[0.215, -0.012], [0.21, -0.006], [0.12, 0.012], [0.104, 0.014], [0.098, 0.07], [0.08, 0.1], [0.0001, 0.11]]).scale(0.92 * over, 1, 1.06 * over), hat, 0, cy + 0.045, cz); on(turned([[0.108, 0.014], [0.104, 0.045]]).scale(0.92 * over, 1, 1.06 * over), dark, 0, cy + 0.045, cz); up = cy + 0.16; break;
    case 4: on(turned([[0.165, 0.012], [0.16, 0.004], [0.1, 0], [0.097, 0.01], [0.098, 0.06], [0.108, 0.17], [0.104, 0.175], [0.0001, 0.176]]).scale(0.93 * over, 1, 1.07 * over), hat, 0, cy + 0.05, cz); on(turned([[0.1, 0.008], [0.1015, 0.04]]).scale(0.93 * over, 1, 1.07 * over), '#f3efe6', 0, cy + 0.05, cz); up = cy + 0.23; break;
    case 5: on(new TorusGeometry(0.1, 0.009, 8, 24, Math.PI).scale(0.92 * over, 1.12 * over, 1.6), hat, 0, cy + 0.0, cz); for (const s of [-1, 1]) on(new CylinderGeometry(0.036, 0.04, 0.032, 20).rotateZ(Math.PI / 2), hat, s * 0.088 * over, cy - 0.02, cz + 0.004); up += 0.015; break;
    default:
  }
  if (look.glasses) {
    const frame = look.glasses === 2 ? dark : '#2a2522';
    for (const s of [-1, 1]) {
      on(new TorusGeometry(0.021, 0.0017, 6, 22).scale(1.08, 0.9, 1), frame, s * ex, ey, ez + 0.014);
      if (look.glasses === 2) on(new CylinderGeometry(0.021, 0.021, 0.002, 22).rotateX(Math.PI / 2).scale(1.08, 0.9, 1), '#0c0d11', s * ex, ey, ez + 0.013);
      on(new BoxGeometry(0.003, 0.004, 0.1), frame, s * (ex + 0.031), ey + 0.004, ez - 0.036);
    }
    on(new BoxGeometry(ex * 2 - 0.042, 0.003, 0.003), frame, 0, ey + 0.004, ez + 0.016);
  }
  // A hood lies on the back and round the neck.
  if (look.top === 3 && !dress) { const [, ny, nz] = joints[HEAD], wide = [0.94, 1, 1.1][build]; parts.push(fixed(new TorusGeometry(0.078 * wide, 0.024, 10, 26).scale(1, 1.05, 0.9).rotateX(Math.PI / 2 + 0.5), CHEST, top, 0, ny - 0.062, nz + 0.004), fixed(new SphereGeometry(0.1, 18, 12).scale(1.02 * wide, 1.05, 0.5), CHEST, top, 0, ny - 0.115, nz - 0.092)); }

  // ---------- all of it as one shape ----------
  const n = parts.reduce((s, p) => s + p.pos.length / 3, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), bones = new Uint8Array(n * 4), weights = new Uint8Array(n * 4), col = new Float32Array(n * 3), idx = new Uint32Array(parts.reduce((s, p) => s + p.idx.length, 0));
  let v = 0, t = 0;
  for (const p of parts) {
    pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); uv.set(p.uv, v * 2); bones.set(p.bones, v * 4); weights.set(p.weights, v * 4);
    const c = p.pos.length / 3; for (let i = 0; i < c; i++) p.colour.toArray(col, (v + i) * 3);
    for (let i = 0; i < p.idx.length; i++) idx[t++] = p.idx[i] + v; v += c;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new BufferAttribute(bones, 4)); g.setAttribute('skinWeight', new BufferAttribute(weights, 4, true)); g.setIndex(new BufferAttribute(idx, 1));
  const body = new SkinnedMesh(g, stuff(light)), bone = head.bones.map(() => new Bone()), at = (n: string) => bone[B(n)];
  g.boundingSphere = new Sphere(new Vector3(0, 1, 0), 1.3); body.boundingSphere = g.boundingSphere.clone();
  const up1: Record<string, string> = { chest: 'hips', head: 'chest', armL: 'chest', armR: 'chest', foreL: 'armL', foreR: 'armR', legL: 'hips', legR: 'hips', shinL: 'legL', shinR: 'legR', footL: 'shinL', footR: 'shinR' };
  head.bones.forEach((name, i) => { const own = joints[i], p = up1[name], from = p ? joints[B(p)] : [0, 0, 0]; bone[i].position.set(own[0] - from[0], own[1] - from[1], own[2] - from[2]); if (p) at(p).add(bone[i]); });
  const all = new Group(); body.add(at('hips')); all.add(body); all.updateMatrixWorld(true); body.bind(new Skeleton(bone)); all.scale.setScalar(tall);
  const ground = at('hips').position.y; let mine: Material | null = null, cast: SkinnedMesh | null = null; const light3 = { sun: new Vector3(), slope: new Vector3(0, 1, 0), dark: 0.6 };
  return {
    all, top: up * tall,
    swing(phase, much) {
      const s = Math.sin(phase), c = Math.cos(phase), A = (look.bottom >= 2 ? 0.36 : 0.62) * much;
      for (const [k, q, w] of [['L', s, c], ['R', -s, -c]] as const) {
        // The leg that comes forward bends its knee; the one that carries stays nearly straight and pushes off with the toes.
        const bend = (0.12 + 0.95 * Math.max(0, w) ** 1.3 + 0.12 * Math.max(0, -w)) * much;
        at(`leg${k}`).rotation.x = -q * A - 0.1 * much; at(`shin${k}`).rotation.x = bend; at(`foot${k}`).rotation.x = (Math.max(0, -q) * 0.45 - 0.12 * Math.max(0, w)) * much;
        at(`arm${k}`).rotation.x = q * A * 0.85; at(`arm${k}`).rotation.z = 0; at(`fore${k}`).rotation.x = -(0.55 + 0.25 * Math.max(0, -q)) * much;
      }
      const hips = at('hips'), chest = at('chest'), h = at('head');
      hips.position.y = ground - (0.035 - 0.05 * Math.abs(c)) * much; hips.rotation.set(0.05 * much, s * 0.09 * much, c * 0.03 * much); chest.rotation.set(0.03 * much, -s * 0.2 * much, -c * 0.03 * much); h.rotation.set(-0.07 * much, s * 0.11 * much, 0);
    },
    shade(sun, slope, dark) {
      if (!sun) { if (cast) cast.visible = false; return; }
      light3.sun.copy(sun); light3.slope.copy(slope); light3.dark = dark;
      if (!cast) {
        cast = new SkinnedMesh(g, shadow()); cast.bind(body.skeleton, body.bindMatrix); cast.boundingSphere = new Sphere(new Vector3(0, 0.6, 0), 5); cast.raycast = () => {}; all.add(cast);
        // One material for everybody: each figure puts its own light into it before it is drawn.
        cast.onBeforeRender = (_r, _s, _c, _g, m) => { const u = (m as ShaderMaterial).uniforms; u.sun.value.copy(light3.sun); u.slope.value.copy(light3.slope); u.dark.value = light3.dark; (m as ShaderMaterial).uniformsNeedUpdate = true; };
      }
      cast.visible = true;
    },
    ghost() {
      const m = stuff(light).clone() as MeshLambertMaterial; m.emissive.set('#5fb8ff'); m.emissiveIntensity = 0.55; m.transparent = true; m.opacity = 0.46; m.alphaTest = 0.2; mine = m; body.material = m;
      const pale = new Color('#a9dcff'); for (let i = 0; i < n; i++) pale.toArray(col, i * 3); g.getAttribute('color').needsUpdate = true;
    },
    close() { g.dispose(); body.skeleton.dispose(); mine?.dispose(); },
  };
}
