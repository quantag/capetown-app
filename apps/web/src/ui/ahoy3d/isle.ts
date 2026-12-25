// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferGeometry, type Material } from 'three';
import { ISLE } from '../../lib/games/ahoy';
import { TAU, ground, seeded, texture } from './paint';
import { CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, Kit, lathe, put, sheet, tube, type P3 } from './bits';
import type { Stuff } from './stuff';

const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x: number, z: number) => Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(z * 0.27 - x * 0.09) * 0.5;
/** The ground of a round island: how high it is at a place, counted from its middle. */
export const lay = (R: number, top: number) => (x: number, z: number) => { const r = Math.hypot(x, z) + bump(x * 1.3 + R, z * 1.3) * 2.2; return -5 + 6 * step(R + 9, R - 3, r) + 2.4 * step(R - 2, R - 14, r) + (top - 3.4) * step(R - 12, R - 30, r) + bump(x * 2, z * 2) * 0.22 * step(R, R - 20, r); };

let soil: MeshStandardMaterial | undefined;
function terrain(R: number, top: number, grass: number): Mesh {
  const at = lay(R, top), g = sheet(72, 26, (a, v) => { const r = (1 - v) * (R + 9), q = a * TAU, x = Math.cos(q) * r, z = Math.sin(q) * r; return [x, at(x, z), z]; }, (a, v) => { const r = (1 - v) * (R + 9), q = a * TAU; return [Math.cos(q) * r / 22, Math.sin(q) * r / 22]; });
  const p = g.attributes.position, col = new Float32Array(p.count * 3), wet = new Color('#b98f58'), sand = new Color('#f7d795'), lush = new Color('#6cc138'), deep = new Color('#3d9a35'), c = new Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = bump(x * 2.6, z * 2.2); c.copy(wet).lerp(sand, step(-0.4, 1.5, y)); if (grass) c.lerp(lush, step(R - 9, R - 14, Math.hypot(x, z) + n * 3.4)).lerp(deep, step(-0.1, 0.9, n) * 0.5 * step(R - 12, R - 18, Math.hypot(x, z))); c.toArray(col, i * 3); }
  g.setAttribute('color', new BufferAttribute(col, 3)); soil ??= new MeshStandardMaterial({ map: texture(ground()), vertexColors: true, roughness: 0.95 }); soil.bumpMap = soil.map; soil.bumpScale = 2;
  const m = new Mesh(g, soil); m.receiveShadow = true; return m;
}
export function boulder(size: number, seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(size, 2), p = g.attributes.position, r = seeded(seed), a = r() * 9, b = r() * 9;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / size, y = p.getY(i) / size, z = p.getZ(i) / size, k = 1 + 0.2 * Math.sin(x * 3.1 + a) * Math.cos(z * 2.7 + b) + 0.13 * Math.sin(y * 5 + a + x * 4) + 0.06 * Math.sin(z * 9 + b); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.78, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
}
/** Two or three crossed cards of leaves; their light comes from above, so the crossing is not seen. */
function cards(size: number, at: P3, turn: number): BufferGeometry[] {
  return [0, 1, 2].map((i) => { const g = put(new PlaneGeometry(size * 1.25, size), [at[0], at[1] + size * 0.36, at[2]], [0, turn + i * TAU / 6, 0]), n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); return g; });
}
export function palm(k: Kit, m: Stuff, at: P3, tall: number, lean: P3, seed: number) {
  const r = seeded(seed), top: P3 = [at[0] + lean[0], at[1] + tall, at[2] + lean[2]], mid: P3 = [at[0] + lean[0] * 0.25, at[1] + tall * 0.5, at[2] + lean[2] * 0.25];
  const g = tube([[at[0], at[1] - 1.5, at[2]], mid, top], 1, 18, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = Math.max(0, Math.min(1, (p.getY(i) - at[1] + 1.5) / (tall + 1.5))), k2 = 1.35 - u * 0.62; const cx = mid[0] * 0 + (u < 0.5 ? at[0] + (mid[0] - at[0]) * u * 2 : mid[0] + (top[0] - mid[0]) * (u * 2 - 1)), cz = u < 0.5 ? at[2] + (mid[2] - at[2]) * u * 2 : mid[2] + (top[2] - mid[2]) * (u * 2 - 1); p.setX(i, cx + (p.getX(i) - cx) * k2); p.setZ(i, cz + (p.getZ(i) - cz) * k2); } g.computeVertexNormals(); k.add(m.bark, g);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.5; k.add(m.nut, put(new SphereGeometry(0.95, 12, 9), [top[0] + Math.cos(a) * 1.05, top[1] - 0.9, top[2] + Math.sin(a) * 1.05])); }
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + r() * 0.3, len = 9.5 + r() * 3, rise = i % 2 ? 2.4 : 4.6, c = Math.cos(a), s = Math.sin(a); k.add(m.leaf, sheet(8, 2, (u, v) => { const o = u * len, y = rise * Math.sin(u * 1.7) - u * u * 6.4, w = (v - 0.5) * 5, y2 = -Math.abs(v - 0.5) * 2.2; return [top[0] + c * o - s * w, top[1] + y + y2, top[2] + s * o + c * w]; })); }
}

/** A harbour's island, looked at from the water (its front is towards -x). Things in the owner's colour are kept apart, so that they can change. */
export function buildIsle(m: Stuff, owner: number, seed: number) {
  const all = new Group(), k = new Kit(), top = 8, h = lay(ISLE - 1, top), r = seeded(seed + 3), tinted: { mesh: Mesh | InstancedMesh; of: Material[] }[] = [];
  const own = (g: BufferGeometry | BufferGeometry[], of: Material[]) => { const q = new Kit(); q.add(of[owner], ...(Array.isArray(g) ? g : [g])); const o = q.build().children[0] as Mesh; all.add(o); tinted.push({ mesh: o, of }); return o; };
  all.add(terrain(ISLE - 1, top, 1));
  // The cottage: thick round walls, an arched door with a golden knob, windows with shutters, a roof of round tiles, a chimney.
  const X = 4, Z = 9, y0 = h(X, Z) - 1, W = 12, D = 15, H = 14, oval = (a: number, s: number, w = W, d = D): [number, number] => { const c = Math.cos(a), q = Math.sin(a), e = 0.62; return [Math.sign(c) * Math.abs(c) ** e * w * s, Math.sign(q) * Math.abs(q) ** e * d * s]; };
  k.add(m.plaster, sheet(56, 8, (a, v) => { const [x, z] = oval(-a * TAU, 1.06 - 0.1 * v + 0.03 * Math.sin(v * Math.PI)); return [X + x, y0 + v * H, Z + z]; }, (a, v) => [a * 5, v]));
  const front = X - W * 1.045, door = (w: number, hh: number, x: number): BufferGeometry => sheet(12, 6, (u, v) => { const t = u * 2 - 1, arch = hh - w * 0.55 + w * 0.55 * Math.sqrt(Math.max(0, 1 - t * t)); return [x, y0 + 0.8 + (1 - v) * arch, Z + t * w]; });
  k.add(m.stoneTop, tube(Array.from({ length: 15 }, (_, i): P3 => { const a = i / 14 * Math.PI; return [front - 0.15, i === 0 || i === 14 ? y0 : y0 + 5.6 + Math.sin(a) * 2.5, Z + Math.cos(a) * 3.3]; }), 0.62, 40, 7)); own(door(2.9, 8, front - 0.35), m.tint); k.add(m.gold, put(new SphereGeometry(0.42, 10, 8), [front - 0.6, y0 + 4.2, Z + 1.7])); for (const z of [-1.4, 0, 1.4]) k.add(m.dark, put(new BoxGeometry(0.16, 6.6, 0.16), [front - 0.4, y0 + 4, Z + z]));
  for (const z of [-8.3, 8.3]) { k.add(m.glass, put(new BoxGeometry(0.5, 3.4, 3), [front + 0.3, y0 + 7.4, Z + z])); k.add(m.timber, put(new BoxGeometry(0.7, 0.5, 4), [front, y0 + 5.5, Z + z]), put(new BoxGeometry(0.7, 0.5, 4), [front, y0 + 9.3, Z + z]), put(new BoxGeometry(0.6, 3.6, 0.3), [front, y0 + 7.4, Z + z]), put(new BoxGeometry(0.6, 0.3, 3), [front, y0 + 7.4, Z + z])); for (const e of [-2.35, 2.35]) own(put(new BoxGeometry(0.5, 3.9, 1.5), [front - 0.1, y0 + 7.4, Z + z + e]), m.tint); }
  const roofAt = (v: number): [number, number] => [1.32 - 0.98 * v ** 0.85, y0 + H - 1.4 + 11 * Math.sin(v * 1.42) * 1.0]; own(sheet(56, 8, (a, v) => { const [s, y] = roofAt(v), [x, z] = oval(-a * TAU, s, W * (1 - v * 0.35), D); return [X + x, y - 0.3, Z + z]; }), m.roof); const [ts, tY] = roofAt(1); own(put(new SphereGeometry(1, 20, 10), [X, tY - 0.2, Z], [0, 0, 0], [W * 0.65 * ts * 1.15, 1.6, D * ts * 1.15]), m.roof);
  const spots: Matrix4[] = [], o = new Object3D(); for (let j = 0; j < 12; j++) {
    const v = j / 12, [s, y] = roofAt(v), n = Math.round(33 * (1 - v * 0.6)), way = [0]; for (let i = 1; i <= 240; i++) { const p = oval((i - 1) / 240 * TAU, s, W * (1 - v * 0.35), D), q = oval(i / 240 * TAU, s, W * (1 - v * 0.35), D); way.push(way[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    // The tiles stand at equal steps along the edge, not at equal angles.
    let w = 0; for (let i = 0; i < n; i++) { const want = (i + (j % 2) / 2) / n * way[240]; while (way[w + 1] < want) w++; const a = (w + (want - way[w]) / (way[w + 1] - way[w] || 1)) / 240 * TAU, [x, z] = oval(a, s, W * (1 - v * 0.35), D), [x2, z2] = oval(a + 0.02, s, W * (1 - v * 0.35), D), out = Math.atan2(-(x2 - x), z2 - z); o.position.set(X + x, y + 0.15, Z + z); o.rotation.set(0, 0, 0); o.rotateY(-out); o.rotateZ(-0.62 - (1 - v) * 0.38); o.scale.set(1.9, 0.55, 1.75); o.updateMatrix(); spots.push(o.matrix.clone()); } }
  const tiles = new InstancedMesh(new SphereGeometry(1, 9, 5, 0, TAU, 0, Math.PI * 0.55), m.roof[owner], spots.length), shade = new Color(); spots.forEach((q, i) => { tiles.setMatrixAt(i, q); tiles.setColorAt(i, shade.setScalar(0.72 + r() * 0.42)); }); tiles.receiveShadow = true; all.add(tiles); tinted.push({ mesh: tiles, of: m.roof });
  const chim: P3 = [X + 2, y0 + H + 9, Z + 7.5]; k.add(m.brick, put(new BoxGeometry(3.8, 9, 3.8), chim)); k.add(m.stoneTop, put(new BoxGeometry(4.8, 1, 4.8), [chim[0], chim[1] + 4.6, chim[2]])); k.add(m.hole, put(new BoxGeometry(2.6, 0.2, 2.6), [chim[0], chim[1] + 5.15, chim[2]]));
  // Stepping stones to the pier, the pier itself.
  for (let i = 0; i < 6; i++) { const x = front - 4 - i * 4.4, z = Z * (1 - i / 5.5) + (i % 2 ? 1 : -1); k.add(m.stoneTop, put(new CylinderGeometry(2.1, 2.3, 0.7, 9), [x, h(x, z) + 0.12, z], [0, i, 0], [1, 1, 1.2])); }
  for (let i = 0; i < 11; i++) k.add(m.deck, put(new BoxGeometry(1.75, 0.6, 9.4 + (i % 3) * 0.3), [-(ISLE - 9) - i * 1.95, 3.4, (i % 2 ? 0.12 : -0.12)])); for (const x of [-(ISLE - 8), -(ISLE + 1), -(ISLE + 10.4)]) for (const z of [-4.6, 4.6]) { k.add(m.timber, put(new CylinderGeometry(0.7, 0.8, 10, 10), [x, 2, z])); k.add(m.rope, put(new TorusGeometry(0.8, 0.2, 6, 14), [x, 5.6, z], [Math.PI / 2, 0, 0]), put(new TorusGeometry(0.8, 0.2, 6, 14), [x, 5.2, z], [Math.PI / 2, 0, 0])); k.add(m.gold, put(new SphereGeometry(0.75, 10, 8), [x, 7.1, z])); }
  for (const z of [-4.6, 4.6]) k.add(m.timber, put(new BoxGeometry(18.5, 0.5, 0.5), [-(ISLE + 1), 5.9, z]));
  // Palms, bushes with flowers, rocks, shells, crabs.
  palm(k, m, [6, h(6, 34), 34], 30, [-3, 0, 6], 1); palm(k, m, [16, h(16, -30), -30], 33, [-4, 0, -7], 2); palm(k, m, [-14, h(-14, 36), 36], 22, [-5, 0, 3], 5); palm(k, m, [26, h(26, 12), 12], 34, [6, 0, 4], 7);
  const bushes: [number, number, number, number][] = [[-10, 27, 8, 1], [-13, 21, 6, 0], [-9, -9, 8, 2], [-14, -13, 6.5, 0], [-4, -13, 9, 0], [6, -11, 10, 1], [-22, 28, 6, 3], [0, 30, 10, 0], [14, 30, 11, 0], [18, -14, 11, 0], [-30, 18, 5.5, 2], [-26, -36, 7, 1], [-18, -38, 8, 0], [-38, -12, 5.5, 3], [4, -34, 9, 0], [24, -24, 10, 2], [-34, 27, 5, 0], [22, 26, 11, 0], [-6, 40, 7, 1]];
  for (const [x, z, s, f] of bushes) k.add(m.bush[f], ...cards(s, [x, h(x, z) - 0.4, z], r() * 3));
  for (const [x, z, s] of [[-30, 40, 6], [-37, 34, 4], [-36, -39, 6.5], [-45, -31, 4], [20, 46, 8], [-20, 49, 5], [10, -50, 8], [-24, -47, 4], [44, 20, 9], [40, -26, 9], [-47, 22, 2.6]]) k.add(m.rock, put(boulder(s, x * 3 + z), [x, h(x, z) + s * 0.18, z], [0, x, 0]));
  for (const [x, z, a] of [[-44, 13, 0.4], [-47, -11, 2], [-43, 24, 1.1]]) k.add(m.shell, put(lathe([[0, 0], [0.5, 0.4], [0.6, 0.8], [1, 1.2], [1.05, 1.7], [1.5, 2.2], [1.2, 3], [0, 3.6]], 10), [x, h(x, z) + 0.8, z], [1.3, a, 0.4], 0.9));
  // The round tower for the cannon.
  const tx = -(ISLE - 15), tz = -23, ty = h(tx, tz) - 1.5; k.add(m.stone, put(lathe([[0, 0], [9.4, 0], [8.2, 5], [7.7, 11.5], [8.6, 12.4], [8.8, 15], [0, 15]], 30), [tx, ty, tz])); k.add(m.stoneTop, put(new TorusGeometry(8.4, 0.55, 8, 34), [tx, ty + 12, tz], [Math.PI / 2, 0, 0])); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.add(m.stone, put(new BoxGeometry(2, 2.8, 3.2), [tx + Math.cos(a) * 7.8, ty + 16.2, tz + Math.sin(a) * 7.8], [0, -a, 0])); }
  own(sheet(5, 6, (u, v) => { const w = (u - 0.5) * 6.6, low = 8.4 - (1 - Math.abs(u * 2 - 1)) * 0 , y = 11.6 - v * (low - 1.6 + (1 - Math.abs(u * 2 - 1)) * 1.9); return [tx - Math.sqrt(8.4 ** 2 - w * w) - 0.35, ty + y, tz + w]; }, (u, v) => [0.22 + u * 0.56, 1 - v]), m.anchor); k.add(m.gold, tube([[tx - 8.2, ty + 11.8, tz - 3.8], [tx - 9.1, ty + 11.8, tz], [tx - 8.2, ty + 11.8, tz + 3.8]], 0.25, 10, 6));
  // The flagpole.
  const fx = 14, fz = -15, fy = h(fx, fz); k.add(m.timber, put(new CylinderGeometry(0.6, 0.85, 42, 12), [fx, fy + 20, fz])); k.add(m.gold, put(new SphereGeometry(1.4, 16, 12), [fx, fy + 42, fz]), put(new TorusGeometry(0.85, 0.3, 6, 16), [fx, fy + 27, fz], [Math.PI / 2, 0, 0])); all.add(k.build());
  const fg = sheet(14, 5, (u, v) => [0, -v * 12, u * 19], (u, v) => [u, 1 - v]), fl = new Mesh(fg, m.anchor[owner]); fl.position.set(fx, fy + 41, fz); fl.castShadow = true; all.add(fl); tinted.push({ mesh: fl, of: m.anchor });
  // The cannon turns on the tower.
  const gun = new Group(), g = new Kit(), lie: P3 = [0, 0, -Math.PI / 2]; g.add(m.iron, put(lathe([[0, -3], [1.2, -2.8], [2.4, -1.6], [2.7, 0], [2.5, 4], [2.2, 8.6], [2.9, 9.6], [2.9, 11], [1.75, 11], [1.7, 8], [0, 8]], 26), [0, 0, 0], lie)); g.add(m.hole, put(new CylinderGeometry(1.72, 1.72, 0.1, 20), [9.8, 0, 0], lie)); g.add(m.gold, ...[[0.4, 2.7], [4.2, 2.5], [8.4, 2.35]].map(([x, q]) => put(new TorusGeometry(q, 0.32, 8, 26), [x, 0, 0], [0, Math.PI / 2, 0]))); const tubeG = g.build(); tubeG.rotation.z = 0.24; gun.add(tubeG); const base = new Kit(); for (const z of [-2.8, 2.8]) base.add(m.timber, put(new BoxGeometry(7, 2.6, 1), [-0.5, -2, z])); gun.add(base.build()); gun.position.set(tx, ty + 18.6, tz); all.add(gun);
  // Two crabs walk on the beach.
  const crabs = [[-46, 30], [-49, -8]].map(([x, z]) => { const q = new Kit(); q.add(m.crab, put(new SphereGeometry(1.25, 14, 10), [0, 1, 0], [0, 0, 0], [0.85, 0.62, 1.2])); for (const s of [-1, 1]) { q.add(m.crab, put(new SphereGeometry(0.6, 10, 8), [-0.9, 2, s * 1.9], [0, 0, 0], [1, 1.1, 0.7]), put(new CapsuleGeometry(0.17, 1, 3, 6), [-0.5, 1.4, s * 1.5], [s * -0.9, 0, 0])); for (let i = 0; i < 3; i++) q.add(m.crab, put(new CapsuleGeometry(0.14, 1.1, 3, 6), [(i - 1) * 0.6, 0.6, s * 1.6], [s * 0.9, 0, 0])); q.add(m.white, put(new SphereGeometry(0.34, 10, 8), [-0.7, 2.05, s * 0.45])); q.add(m.black, put(new SphereGeometry(0.17, 8, 6), [-0.98, 2.1, s * 0.45])); } const c = q.build(); c.position.set(x, h(x, z), z); c.userData = { x, z }; c.scale.setScalar(1.25); all.add(c); return c; });
  let of = owner;
  return {
    all, gun, tubeG, chimney: [chim[0], chim[1] + 6, chim[2]] as P3, muzzle: [tx, ty + 19, tz] as P3,
    own(i: number) { if (i === of) return; of = i; for (const t of tinted) t.mesh.material = t.of[i]; },
    live(t: number) {
      const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getZ(i) / 19; p.setX(i, Math.sin(t * 4 - u * 5 + seed) * 1.5 * u); } p.needsUpdate = true; fg.computeVertexNormals();
      crabs.forEach((c, i) => { const s = Math.sin(t * 0.5 + i * 2 + seed), z = c.userData.z + s * 5; c.position.set(c.userData.x, h(c.userData.x, z) + Math.abs(Math.sin(t * 9)) * 0.12 * Math.abs(Math.cos(t * 0.5 + i * 2 + seed)), z); });
    },
  };
}
export type IsleModel = ReturnType<typeof buildIsle>;
/** The rocks of the open sea, and the islet with two palms in its middle. */
export function buildRock(m: Stuff, R: number, green: boolean, seed: number) {
  const all = new Group(), k = new Kit();
  if (green) { const h = lay(R - 1, 5); all.add(terrain(R - 1, 5, 1)); palm(k, m, [4, h(4, -3), -3], 25, [4, 0, -4], 3); palm(k, m, [-4, h(-4, 4), 4], 19, [-5, 0, 3], 4); for (const [x, z, s, f] of [[0, 7, 6, 1], [8, 2, 6, 0], [-8, -4, 6, 3], [2, -9, 5, 0]]) k.add(m.bush[f], ...cards(s, [x, h(x, z) - 0.3, z], x)); for (const [x, z, s] of [[-20, 8, 5], [14, 17, 4], [16, -15, 5]]) k.add(m.rock, put(boulder(s, x + seed), [x, h(x, z) + 1, z])); } else { k.add(m.rock, put(boulder(R * 0.92, seed), [0, 2, 0], [0, 0, 0], [1, 1.15, 1]), put(boulder(R * 0.5, seed + 1), [R * 0.62, 1, R * 0.4]), put(boulder(R * 0.42, seed + 2), [-R * 0.6, 1, R * 0.5]), put(boulder(R * 0.4, seed + 5), [-R * 0.2, 0.5, -R * 0.85])); k.add(m.bush[0], ...cards(5, [2, R * 0.86, 1], 1)); }
  all.add(k.build()); return all;
}
