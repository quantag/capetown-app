// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, BufferGeometry, CapsuleGeometry as Capsule, CatmullRomCurve3, Color, CylinderGeometry as Cylinder, DynamicDrawUsage, Float32BufferAttribute, Group, LatheGeometry, Matrix4, Mesh, NormalBlending, Object3D, Points, ShaderMaterial, SphereGeometry as Sphere, TorusGeometry as Torus, TubeGeometry, Vector2, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { puff, texture } from './paint';

export type P3 = [number, number, number];
/** How finely round things are cut: less on slow devices. Set it before anything is built. */
let detail = 1;
export const cutTo = (k: number) => { detail = k; };
const lod = (n: number) => (n <= 5 ? n : Math.max(5, Math.round(n * detail)));
export class SphereGeometry extends Sphere { constructor(r: number, w = 16, h = 12, ...rest: [number?, number?, number?, number?]) { super(r, lod(w), h <= 5 ? h : Math.max(4, lod(h)), ...rest); } }
export class TorusGeometry extends Torus { constructor(r: number, t: number, a = 8, b = 20, arc?: number) { super(r, t, a <= 5 ? a : Math.max(4, Math.round(a * detail)), lod(b), arc); } }
export class CapsuleGeometry extends Capsule { constructor(r: number, l: number, a = 4, b = 8) { super(r, l, Math.max(2, Math.round(a * detail)), lod(b)); } }
export class CylinderGeometry extends Cylinder { constructor(a: number, b: number, h: number, n = 12, m = 1, open = false) { super(a, b, h, lod(n), m, open); } }
export const v3 = (p: P3) => new Vector3(...p);
export const lathe = (pts: [number, number][], n = 20) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), lod(n));
export const tube = (pts: P3[], r: number, n = 24, sides = 7, closed = false) => new TubeGeometry(new CatmullRomCurve3(pts.map(v3), closed), n <= 6 ? n : Math.max(6, Math.round(n * detail)), r, Math.max(3, Math.round(sides * detail)), closed);
/** A rope that hangs between two points. */
export const hang = (a: P3, b: P3, sag: number, r: number) => tube([0, 0.25, 0.5, 0.75, 1].map((u): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]), r, 12, 5);
/** A sheet from a rule: u and v run 0..1. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => P3, uv: (u: number, v: number) => [number, number] = (u, v) => [u, v]) {
  nu = lod(nu); nv = lod(nv);
  const p: number[] = [], t: number[] = [], idx: number[] = [], g = new BufferGeometry();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...at(i / nu, j / nv)); t.push(...uv(i / nu, j / nv)); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); } }
  g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(t, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const helper = new Object3D();
export const put = (g: BufferGeometry, p: P3 = [0, 0, 0], r: P3 = [0, 0, 0], s: P3 | number = 1) => { helper.position.set(...p); helper.rotation.set(...r); if (typeof s === 'number') helper.scale.setScalar(s); else helper.scale.set(...s); helper.updateMatrix(); return g.applyMatrix4(helper.matrix as Matrix4); };

/** Collects shapes by material and makes one mesh of each, so that a whole ship is a handful of drawings. */
export class Kit {
  private parts = new Map<Material, BufferGeometry[]>();
  add(m: Material, ...g: BufferGeometry[]) { const l = this.parts.get(m) ?? []; l.push(...g); this.parts.set(m, l); return this; }
  build(shadow = true): Group {
    const out = new Group();
    for (const [m, list] of this.parts) {
      const same = list.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') q.deleteAttribute(k); if (!q.attributes.uv) q.setAttribute('uv', new Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; });
      const mesh = new Mesh(mergeGeometries(same), m); mesh.castShadow = mesh.receiveShadow = shadow; out.add(mesh);
    }
    return out;
  }
}

/** Spray, smoke, fire and splinters: soft points with a life of their own, all in one drawing. */
export function cloudOf(max: number) {
  const g = new BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
  const A = (n: string, a: Float32Array, k: number) => { const b = new BufferAttribute(a, k); b.setUsage(DynamicDrawUsage); g.setAttribute(n, b); return b; };
  const bp = A('position', pos, 3), bc = A('tone', col, 4), bs = A('size', size, 1), scale = { value: 500 };
  const m = new ShaderMaterial({
    uniforms: { map: { value: texture(puff(), { repeat: false }) }, scale }, transparent: true, depthWrite: false, blending: NormalBlending,
    vertexShader: 'attribute vec4 tone; attribute float size; uniform float scale; varying vec4 vT; void main() { vT = tone; vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = min(260.0, size * scale / -q.z); }',
    fragmentShader: 'uniform sampler2D map; varying vec4 vT; void main() { vec4 q = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vT.rgb, vT.a * min(1.0, q.a * 1.35)); if (gl_FragColor.a < .012) discard; \n#include <colorspace_fragment>\n }',
  });
  interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s: number; grow: number; fall: number; c: Color; a: number }
  const list: Bit[] = [], pts = new Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6;
  return {
    mesh: pts, scale,
    add(p: P3, v: P3, life: number, s: number, colour: string, a = 1, fall = 0, grow = 0) { if (list.length >= max) list.shift(); list.push({ x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], t: 0, life, s, grow, fall, c: new Color(colour), a }); },
    clear() { list.length = 0; },
    tick(dt: number) {
      for (let i = list.length - 1; i >= 0; i--) { const b = list[i]; b.t += dt; if (b.t >= b.life) { list.splice(i, 1); continue; } b.vy -= b.fall * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      list.forEach((b, i) => { const u = b.t / b.life; pos[i * 3] = b.x; pos[i * 3 + 1] = b.y; pos[i * 3 + 2] = b.z; col[i * 4] = b.c.r; col[i * 4 + 1] = b.c.g; col[i * 4 + 2] = b.c.b; col[i * 4 + 3] = b.a * Math.min(1, (1 - u) * 1.6) * Math.min(1, u * 12 + 0.3); size[i] = b.s + b.grow * u; });
      g.setDrawRange(0, list.length); bp.needsUpdate = bc.needsUpdate = bs.needsUpdate = true;
    },
  };
}
