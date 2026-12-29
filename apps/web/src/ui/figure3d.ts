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
 * `makeFigure` is called. Whoever is drawn is one shape with twenty bones (seven of them move the face), so forty people cost forty calls.
 */
export interface Figure {
  all: Group;
  /**
   * `phase` runs with the steps; `much` from 0 (standing) to 1. `clock`, in seconds, gives it life: it breathes, shifts
   * its weight, looks about and blinks; without it the figure stands still, as a test wants it.
   */
  swing(phase: number, much: number, clock?: number): void;
  /** From now on it sits in a car or stands on a scooter with its hands ahead (null: on foot). `left`: how the bars are turned, -1 to 1. Gives how much higher or lower it is to be put. */
  pose(as: 'car' | 'scooter' | null, left?: number): number;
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
interface Part { pos: Float32Array; nor: Float32Array; uv: Float32Array; bones: Uint8Array; weights: Uint8Array; idx: ArrayLike<number>; colour: Color; /** It moves with the mouth. */ face?: boolean }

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
/** Hands points of a piece over to a bone of the face, by how much `share` says at each of them. */
function hand(p: Part, bone: number, share: (x: number, y: number, z: number) => number): Part {
  p.bones = p.bones.slice(); p.weights = p.weights.slice();
  for (let i = 0; i < p.pos.length / 3; i++) {
    const s = share(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); if (s < 0.02) continue;
    let least = 0; for (let k = 1; k < 4; k++) if (p.weights[i * 4 + k] < p.weights[i * 4 + least]) least = k;
    p.weights[i * 4 + least] = 0; let sum = 0; for (let k = 0; k < 4; k++) sum += p.weights[i * 4 + k] = Math.round(p.weights[i * 4 + k] * (1 - s));
    p.bones[i * 4 + least] = bone; p.weights[i * 4 + least] = 255 - sum;
  }
  return p;
}
const soft = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
/**
 * The body as MakeHuman has it stares a little and spreads its fingers. Here the eyes open wider, the hands hang loosely,
 * and a woman's face gets a narrower jaw and nose. `eye`: how far out, how high; `hy`: the joint of the head.
 */
function sculpt(p: Part, her: number, [ex, ey]: [number, number], hy: number): Part {
  const q = p.pos; let tip = 9;
  for (let i = 0; i < q.length; i += 3) if (Math.abs(q[i]) > 0.17 && q[i + 1] > 0.55) tip = Math.min(tip, q[i + 1]);
  for (let i = 0; i < q.length; i += 3) {
    const side = Math.sign(q[i]) || 1; let x = Math.abs(q[i]), y = q[i + 1], z = q[i + 2];
    if (y > hy - 0.08) {
      if (z > 0.06) {
        const open = Math.exp(-(((x - ex) / 0.025) ** 4) - ((y - ey) / 0.017) ** 4); y += (y - ey) * open * (her ? 0.34 : 0.16);
        if (her) { const nose = Math.exp(-((x / 0.02) ** 4) - ((y - ey + 0.036) / 0.03) ** 4); x *= 1 - 0.16 * nose; z -= 0.004 * nose; const mouth = Math.exp(-((x / 0.03) ** 4) - ((y - hy - 0.0055) / 0.013) ** 4); y += (y - hy - 0.0055) * 0.22 * mouth; z += 0.0015 * mouth; }
      }
      if (her) x *= 1 - 0.11 * soft((hy + 0.03 - y) / 0.06) * soft((z - 0.02) / 0.05);
    } else if (x > 0.15 && y > 0.55 && y < tip + 0.24) {
      const k = soft((tip + 0.125 - y) / 0.12); if (z > 0.105) z = 0.105 + (z - 0.105) * 0.55;
      z = 0.075 + (z - 0.075) * (1 - 0.42 * k); x -= 0.034 * k * k; y += 0.008 * k * k;
    }
    q[i] = side * x; q[i + 1] = y; q[i + 2] = z;
  }
  return p;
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

/**
 * Visitors with no account are known at a glance: all of them are travellers, in sand and khaki, with a wide hat, an orange scarf and a large orange
 * pack on the back. Face, hair and build differ. Nobody can choose the pack, the scarf or their orange on the profile.
 */
export const GUEST_ORANGE = '#f07a1a';
const traveller = (l: Look): Look => ({ ...l, top: 1, bottom: 0, hat: 3, shoes: 2 % SHOES.length, glasses: 0 });
export function makeFigure(own: Look, light = false, guest = false): Figure {
  if (!people) throw new Error('loadPeople first');
  const { head } = people, look = guest ? traveller(own) : own;
  const her = look.body ? 1 : 0, build = look.build, tall = [0.945, 1, 1.055][look.height];
  const joints = head.joints[her * 3 + build], B = (n: string) => head.bones.indexOf(n), HEAD = B('head'), CHEST = B('chest'), high = her ? 1.7 : 1.8;
  const top = guest ? '#c9ad7c' : CLOTHS[look.topColour], bottom = guest ? '#77704f' : CLOTHS[look.bottomColour], hat = guest ? '#d9c08c' : CLOTHS[look.hatColour], hair = new Color(HAIRS[look.hairColour]).multiplyScalar(1.15), dark = '#17181d';
  const worn: string[] = [], parts: Part[] = [], wear = (name: string, colour: string | Color) => { worn.push(name); const p = piece(name, her, build, colour); p.face = name === 'beard' || name === 'moustache'; parts.push(p); };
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
  // Where the eyes are says where the lids, glasses and hats go.
  const eyes = piece('eyes', her, build, '#fff').pos; let ey = 0, ez = 0, ex = 0, eb = 9; for (let i = 0; i < eyes.length; i += 3) { ey += eyes[i + 1]; ez = Math.max(ez, eyes[i + 2]); eb = Math.min(eb, eyes[i + 1]); ex += Math.abs(eyes[i]); } ey /= eyes.length / 3; ex /= eyes.length / 3;
  // The bones of the face come after those of the body: two eyes, the lids, the brows, two corners of the mouth.
  const [EYE_L, EYE_R, LIDS, BROWS, LIP_L, LIP_R] = [0, 1, 2, 3, 4, 5].map((i) => head.bones.length + i), [, hy] = joints[HEAD];
  const lip = (p: Part) => { for (const [b, s] of [[LIP_L, 1], [LIP_R, -1]]) hand(p, b, (x, y, z) => (z < 0.09 ? 0 : 0.95 * Math.exp(-(((x - s * 0.025) / 0.013) ** 2 + ((y - hy - 0.0055) / 0.012) ** 2)))); return p; };
  for (const p of parts) if (p.face) lip(p);
  parts.push(hand(hand(piece('eyes', her, build, '#ffffff'), EYE_L, (x) => (x > 0 ? 1 : 0)), EYE_R, (x) => (x < 0 ? 1 : 0)), hand(piece('brows', her, build, new Color(HAIRS[look.hairColour]).multiplyScalar(0.8)), BROWS, () => 1));
  // The brows a little higher than MakeHuman's, which look cross, and a woman's thinner.
  { const q = parts[parts.length - 1].pos, by = ey + 0.012; for (let i = 1; i < q.length; i += 3) q[i] = by + (q[i] - by) * (her ? 0.72 : 1) + (her ? 0.008 : 0.005); }
  // The body itself, without what is under the clothes.
  { const b = sculpt(piece('body', her, build, SKINS[look.skin]), her, [ex, ey], hy), bits = new Uint16Array(people.raw, people.at + head.under.at, b.idx.length / 3), mask = worn.reduce((m, n) => { const i = head.under.names.indexOf(n); return i < 0 ? m : m | 1 << i; }, 0), idx: number[] = [];
    for (let i = 0; i < bits.length; i++) if (!(bits[i] & mask)) idx.push(b.idx[i * 3], b.idx[i * 3 + 1], b.idx[i * 3 + 2]);
    b.idx = idx; b.colour.multiplyScalar(0.98); parts.push(lip(b)); }

  // The lids: half balls over both eyes, which turn about the one axis through them.
  const er = ey - eb, lidZ = ez - er; for (const s of [-1, 1]) parts.push(fixed(new SphereGeometry(er * 1.045, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), LIDS, new Color(SKINS[look.skin]).multiplyScalar(0.93), s * ex, ey, lidZ));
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

  if (guest) {
    const [, ny, nz] = joints[HEAD], [, cyy] = joints[CHEST], wide = [0.94, 1, 1.1][build], put = (g: BufferGeometry, colour: string | Color, x = 0, y = 0, z = 0) => parts.push(fixed(g, CHEST, colour, x, y, z)), deep = new Color(GUEST_ORANGE).multiplyScalar(0.62), back = nz - 0.2 * wide, mid = (ny + cyy) / 2 - 0.01;
    // The scarf round the neck, with its knot in front.
    put(new TorusGeometry(0.076 * wide, 0.021, 10, 26).scale(1, 1.08, 1).rotateX(Math.PI / 2 + 0.32), GUEST_ORANGE, 0, ny - 0.05, nz + 0.012); put(new SphereGeometry(0.02, 10, 8).scale(1.1, 1.1, 0.9), deep, 0, ny - 0.082, nz + 0.1);
    for (const s of [-1, 1]) put(new BoxGeometry(0.03, 0.085, 0.009).rotateZ(s * 0.3).rotateX(-0.16), GUEST_ORANGE, s * 0.017, ny - 0.13, nz + 0.115);
    // The pack: a round-edged body, its lid, a pocket, the rolled mat on top and the straps.
    put(new SphereGeometry(1, 22, 16).scale(0.158, 0.215, 0.1), GUEST_ORANGE, 0, mid, back); put(new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.166, 0.13, 0.112), deep, 0, mid + 0.09, back); put(new SphereGeometry(1, 16, 12).scale(0.1, 0.085, 0.05), deep, 0, mid - 0.075, back - 0.07);
    put(new CylinderGeometry(0.052, 0.052, 0.38, 18).rotateZ(Math.PI / 2), '#5d7a6b', 0, mid + 0.245, back + 0.01); for (const s of [-1, 1]) put(new CylinderGeometry(0.0545, 0.0545, 0.018, 18).rotateZ(Math.PI / 2), dark, s * 0.11, mid + 0.245, back + 0.01);
    for (const s of [-1, 1]) put(new TorusGeometry(0.128, 0.011, 8, 22, Math.PI * 1.08).rotateZ(-Math.PI / 2 - 0.12).rotateY(-Math.PI / 2).scale(1.3, 1.2, 1), deep, s * 0.108 * wide, mid + 0.02, nz - 0.035);
  }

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
  // The face's own bones hang on the head.
  const face = ([[ex, ey, lidZ], [-ex, ey, lidZ], [0, ey, lidZ], [0, ey + 0.014, ez], [0.025, hy + 0.0055, ez], [-0.025, hy + 0.0055, ez]] as const).map(([x, y, z]) => { const b = new Bone(), [hx, , hz] = joints[HEAD]; b.position.set(x - hx, y - hy, z - hz); at('head').add(b); bone.push(b); return b; });
  const all = new Group(); all.rotation.order = 'YXZ'; body.add(at('hips')); all.add(body); all.updateMatrixWorld(true); body.bind(new Skeleton(bone)); all.scale.setScalar(tall);
  const ground = at('hips').position.y, born = Math.random() * 500, browY = face[3].position.y, lipY = face[4].position.y, lipZ = face[4].position.z, shut = (x: number) => (x > 0 && x < 0.15 ? Math.sin(x / 0.15 * Math.PI) : 0);
  let rides: 'car' | 'scooter' | null = null, bars = 0;
  let was = born, step = 0, run = 0, gaze = 0, glad = 0.45, mine: Material | null = null, cast: SkinnedMesh | null = null; const light3 = { sun: new Vector3(), slope: new Vector3(0, 1, 0), dark: 0.6 };
  return {
    all, top: up * tall,
    pose(as, left = 0) { rides = as; bars = left; return as === 'car' ? 0.47 - ground * tall : as ? 0.185 : 0; },
    swing(phase, much, clock) {
      const alive = clock === undefined ? 0 : 1, t = (clock ?? 0) + born, dt = Math.min(0.1, Math.max(0, t - was)), rate = dt > 0 ? Math.abs(phase - step) / dt : 0; was = t; step = phase;
      // Quick steps are a run: longer strides, high heels, bent elbows, the body leaning into it.
      run += ((rate > 13 ? Math.min(1, (rate - 13) / 4) : 0) * much - run) * Math.min(1, dt * 6);
      const s = Math.sin(phase), c = Math.cos(phase), A = (look.body && look.bottom >= 2 ? 0.36 : look.bottom >= 2 ? 0.4 : 0.56 + 0.2 * run) * much, rest = (1 - much) * alive, sway = look.bottom >= 2 ? 0.2 : 1;
      // Standing, the weight lies on one leg and then, after a while, on the other; the free knee gives.
      const lean = Math.tanh(2.4 * Math.sin(t * 0.42) + 0.8 * Math.sin(t * 0.171)) * rest * sway, breath = Math.sin(t * 1.55) * alive, roll = lean * 0.04, aside = lean * 0.024;
      for (const [k, q, w] of [['L', s, c], ['R', -s, -c]] as const) {
        // The leg that comes forward bends its knee; the one that carries stays nearly straight and pushes off with the toes.
        const side = k === 'L' ? 1 : -1, swung = Math.max(0, w), bend = (0.1 + (0.92 + 0.55 * run) * swung ** 1.3 + 0.14 * Math.max(0, -w)) * much, free = Math.max(0, -side * lean) * 0.2;
        const leg = at(`leg${k}`), arm = at(`arm${k}`);
        leg.rotation.set(-q * A - (0.1 + 0.12 * run) * much - free, 0, -roll - aside / 0.88); at(`shin${k}`).rotation.x = bend + free * 1.9; at(`foot${k}`).rotation.x = (Math.max(0, -q) * 0.5 - 0.3 * Math.max(0, q) * (1 - run) - 0.12 * swung) * much - free * 0.9;
        arm.rotation.set(q * A * (0.8 + 0.3 * run) + 0.02 * breath + 0.05 * rest, 0, side * (0.05 * much + 0.03 * rest + 0.012 * breath)); at(`fore${k}`).rotation.set(-(0.3 + 0.95 * run + 0.3 * Math.max(0, -q)) * much - 0.16 * rest, 0, -side * 0.06 * run);
      }
      const hips = at('hips'), chest = at('chest'), h = at('head');
      hips.position.set(aside - c * 0.016 * much, ground - (0.035 - (0.05 + 0.03 * run) * Math.abs(c)) * much - Math.abs(lean) * 0.003, hips.position.z); hips.rotation.set((0.04 + 0.12 * run) * much, s * 0.1 * much, c * 0.045 * much + roll);
      chest.rotation.set((0.03 + 0.06 * run) * much + 0.013 * breath, -s * 0.22 * much, -c * 0.05 * much - roll * 1.5);
      if (rides) {
        const sits = rides === 'car';
        for (const [k, side] of [['L', 1], ['R', -1]] as const) {
          // In the car the legs reach ahead under the board; on the scooter one foot stands before the other.
          const first = k === 'L'; at(`leg${k}`).rotation.set(sits ? -1.42 : first ? -0.3 : 0.16, 0, sits ? side * 0.05 : -side * 0.05); at(`shin${k}`).rotation.x = sits ? 0.72 : first ? 0.26 : 0.16; at(`foot${k}`).rotation.x = sits ? 0.3 : first ? 0.04 : -0.32;
          // The hands go with the wheel or the bar.
          at(`arm${k}`).rotation.set((sits ? -0.72 : -0.66) - side * bars * (sits ? 0.2 : -0.16), 0, side * (sits ? -0.16 : 0.03)); at(`fore${k}`).rotation.set(sits ? -0.72 : -0.42, 0, side * (sits ? -0.22 : -0.04));
        }
        hips.position.set(0, ground, hips.position.z); hips.rotation.set(sits ? -0.14 : 0.03, 0, 0); chest.rotation.set((sits ? 0.06 : 0.08) + 0.013 * breath, 0, -bars * 0.05);
      }
      // The look wanders: every few seconds it settles somewhere else, the eyes first and the head after them.
      const turn = Math.floor(t / 2.7), luck = (n: number) => { const v = Math.sin((turn + born) * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
      const to = alive && luck(1) > 0.35 ? (luck(2) - 0.5) * (1.1 - 0.75 * much) : 0, nod = alive ? (luck(3) - 0.5) * 0.16 : 0;
      gaze += (to - gaze) * Math.min(1, dt * 3.2);
      h.rotation.set(-(0.06 + 0.14 * run) * much + nod * 0.5, s * 0.11 * much + gaze * 0.75, -c * 0.02 * much + roll * 0.6);
      const [eyeL, eyeR, lids, brows, lipL, lipR] = face, eye = Math.max(-0.4, Math.min(0.4, (to - gaze) * 0.8 + gaze * 0.25));
      for (const e of [eyeL, eyeR]) e.rotation.set(-nod * 0.4, eye, 0);
      // A blink takes a seventh of a second, and the lids follow the look up and down.
      const since = t / 2.7 - turn, blinks = alive * Math.max(shut(since * 2.7 - luck(4) * 1.4), luck(5) > 0.75 ? shut(since * 2.7 - luck(4) * 1.4 - 0.3) : 0);
      lids.rotation.x = -0.42 - nod * 0.4 + blinks * 1.05; brows.position.y = browY + (luck(6) > 0.7 ? 0.0035 : 0) * alive * Math.min(1, since * 6) - blinks * 0.001;
      const smile = 0.45 + (luck(7) > 0.55 ? 0.55 : 0) * alive; glad += (smile - glad) * Math.min(1, alive ? dt * 5 : 1);
      lipL.position.set(0.025 + 0.006 * glad, lipY + 0.0075 * glad, lipZ - 0.004 * glad); lipR.position.set(-0.025 - 0.006 * glad, lipY + 0.0075 * glad, lipZ - 0.004 * glad);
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
