// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import { TAU } from './paint';
import { CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, Kit, lathe, put, sheet, tube, type P3 } from './bits';
import type { Stuff } from './stuff';

/** The four pirates, about ten units tall, looking along x. Red: beard, feather and parrot. Blue: scarf and earring. Yellow: tall hat and plaits. Green: the old one with a monocle. */
const HAT = ['three', 'scarf', 'tall', 'three'] as const;
const ball = (r: number, p: P3, s: P3 | number = 1) => put(new SphereGeometry(r, 20, 14), p, [0, 0, 0], s);

export function buildPirate(m: Stuff, n: number) {
  const k = new Kit(), skin = m.skin[n], hair = m.hair[n], coat = m.coat[n];
  // Boots, a coat that opens in front over a striped shirt, a belt.
  for (const z of [-1.35, 1.35]) { k.add(m.leather, ball(1.05, [0.35, 0.75, z], [1.35, 0.75, 0.95]), put(new CylinderGeometry(0.95, 0.85, 1.2, 14), [0, 1.3, z])); k.add(m.gold, put(new TorusGeometry(0.93, 0.13, 6, 18), [0, 1.85, z], [Math.PI / 2, 0, 0])); }
  k.add(m.shirt, put(lathe([[0, 1.5], [2.5, 1.7], [2.75, 3], [2.4, 4.6], [1.5, 5.6], [0, 5.8]], 26), [0.12, 0, 0]));
  for (const y of [2.6, 3.5, 4.4]) k.add(coat, put(new TorusGeometry(y > 4 ? 2.42 : 2.7, 0.2, 6, 30), [0.14, y, 0], [Math.PI / 2, 0, 0]));
  const open = 0.62, coatAt = (a: number, v: number): P3 => { const y = 5.7 - v * 4.7, r = 1.55 + 1.25 * Math.sin(Math.min(1, v * 1.5) * Math.PI / 2) + 0.75 * v * v + 0.1 * Math.sin(a * 9) * v * v, q = open + a * (TAU - 2 * open); return [Math.cos(q) * r, y, Math.sin(q) * r]; };
  k.add(coat, sheet(40, 9, (a, v) => coatAt(a, v), (a, v) => [a * 4, v * 2]), sheet(40, 9, (a, v) => { const p = coatAt(1 - a, v); return [p[0] * 0.965, p[1], p[2] * 0.965]; }));
  k.add(m.gold, tube(Array.from({ length: 25 }, (_, i) => coatAt(i / 24, 1)), 0.17, 60, 6), tube(Array.from({ length: 9 }, (_, i) => coatAt(0, i / 8)), 0.16, 20, 6), tube(Array.from({ length: 9 }, (_, i) => coatAt(1, i / 8)), 0.16, 20, 6), tube(Array.from({ length: 25 }, (_, i) => { const p = coatAt(i / 24, 0.42); return [p[0] * 1.02, p[1], p[2] * 1.02] as P3; }), 0.11, 60, 5));
  for (const z of [-1.1, 1.1]) for (const y of [2.5]) k.add(m.gold, ball(0.36, [-2.93, y + 0.35, z], [0.5, 1, 1])); k.add(m.leather, put(new TorusGeometry(2.72, 0.3, 6, 30), [0.1, 3, 0], [Math.PI / 2, 0, 0], [1, 1, 1.5])); k.add(m.gold, put(new TorusGeometry(0.5, 0.15, 6, 4), [2.95, 3, 0], [0, Math.PI / 2, 0]));
  // Golden shoulders with fringes.
  for (const z of [-1, 1]) { k.add(m.gold, ball(1.05, [0, 5.15, z * 2.2], [1, 0.42, 1.1])); for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI; k.add(m.gold, put(new CapsuleGeometry(0.13, 0.4, 3, 6), [Math.cos(a) * 0.95, 4.85, z * (2.2 + Math.sin(a) * 1.05)])); } }
  // The head: big and round, hair behind, a face in front.
  const hy = 7.6; k.add(skin, ball(2.55, [0, hy, 0], [1, 0.95, 1.06]), ball(0.62, [2.62, hy - 0.35, 0]), ball(0.5, [0, hy - 0.2, 2.6]), ball(0.5, [0, hy - 0.2, -2.6]));
  k.add(hair, put(new SphereGeometry(2.72, 26, 18, 0, TAU, 0, Math.PI * 0.78), [-0.42, hy - 0.1, 0], [0, 0, 0], [1, 1.02, 1.1])); for (let i = 0; i < 9; i++) { const z = (i - 4) * 0.58; k.add(hair, put(new CapsuleGeometry(0.52, 1.5, 4, 8), [-1.95 + Math.abs(z) * 0.28, hy - 2, z], [0, 0, -0.12])); }
  if (n !== 1) { k.add(hair, put(lathe([[0, 0], [0.5, 0.5], [0.78, 1.6], [0.6, 2.9], [0, 3.2]], 12), [-3.05, 2.4, 0], [0, 0, -0.08])); for (const z of [-1, 1]) k.add(m.tint[n], ball(0.62, [-3, 5.6, z * 0.72], [0.55, 0.85, 1.15])); k.add(m.tint[n], ball(0.4, [-3.1, 5.6, 0])); }
  for (const z of [-0.95, 0.95]) {
    if (z > 0 && (n === 0 || n === 2)) { k.add(m.black, ball(0.86, [2.05, hy + 0.35, z], [0.5, 0.95, 1])); continue; }
    k.add(m.white, ball(0.78, [2.02, hy + 0.38, z], [0.55, 1.05, 1])); k.add(m.black, ball(0.4, [2.4, hy + 0.36, z * 0.94], [0.4, 1.05, 1])); k.add(m.white, ball(0.13, [2.58, hy + 0.55, z * 0.94 + 0.12])); k.add(hair, put(new CapsuleGeometry(0.17, 0.95, 3, 8), [2.3, hy + 1.35, z], [Math.PI / 2 + z * 0.22, 0, 0]));
  }
  if (n === 0 || n === 2) k.add(m.black, put(new TorusGeometry(2.62, 0.1, 5, 40), [0, hy + 0.55, 0], [Math.PI / 2 - 0.18, 0, 0], [1, 1.05, 1])); if (n === 3) k.add(m.gold, put(new TorusGeometry(0.95, 0.13, 8, 24), [2.32, hy + 0.36, 0.95], [0, Math.PI / 2, 0])); if (n === 1) k.add(m.gold, put(new TorusGeometry(0.5, 0.12, 6, 18), [0, hy - 1, 2.75]));
  // Moustaches and beards.
  for (const z of [-1, 1]) k.add(hair, put(new CapsuleGeometry(n === 1 ? 0.2 : 0.42, 1.1, 4, 8), [2.4, hy - 0.98 + (n === 1 ? 0.12 : 0), z * 0.75], [Math.PI / 2 + z * (n === 1 ? -0.4 : 0.35), 0, 0]));
  if (n === 0 || n === 3) for (let j = 0; j < 3; j++) for (let i = 0; i < 7 - j; i++) { const a = (i - (6 - j) / 2) * 0.36; k.add(hair, put(new CapsuleGeometry(0.46, 0.9, 4, 8), [Math.cos(a) * (2.3 - j * 0.1), hy - 1.75 - j * 0.75, Math.sin(a) * 2.35], [0, 0, 0.25])); }
  if (n === 2) for (const z of [-0.8, 0.8]) for (let i = 0; i < 4; i++) k.add(i === 3 ? m.tint[n] : hair, ball(0.56 - i * 0.07, [2.25 + i * 0.05, hy - 1.8 - i * 0.72, z]));
  // Hats.
  const ty = hy + 1.25;
  if (HAT[n] === 'scarf') {
    k.add(m.tint[n], put(new SphereGeometry(2.86, 26, 12, 0, TAU, 0, Math.PI * 0.44), [-0.12, hy + 0.25, 0], [0, 0, 0.12], [1, 0.98, 1.07])); for (let i = 0; i < 13; i++) { const a = i * 2.4, p = 0.35 + (i % 3) * 0.33; k.add(m.white, ball(0.24, [-0.12 + Math.cos(a) * Math.sin(p) * 2.86, hy + 0.27 + Math.cos(p) * 2.8, Math.sin(a) * Math.sin(p) * 3.04])); }
    k.add(m.tint[n], ball(0.6, [-2.75, hy + 0.7, 0.4])); for (const z of [0, 0.9]) k.add(m.tint[n], tube([[-2.8, hy + 0.7, 0.4], [-3.5, hy - 0.3, 0.6 + z * 0.5], [-3.7, hy - 1.7, 0.5 + z]], 0.33, 10, 6));
  } else {
    if (HAT[n] === 'tall') { k.add(m.hat, put(lathe([[0, 5], [1.7, 4.9], [2, 4.4], [2.3, 0], [0, 0]], 24), [0, ty, 0])); k.add(m.tint[n], put(new CylinderGeometry(2.3, 2.38, 1, 24, 1, true), [0, ty + 0.9, 0])); k.add(m.gold, put(new TorusGeometry(0.55, 0.16, 6, 4), [2.35, ty + 0.9, 0], [Math.PI / 4, Math.PI / 2, 0])); } else k.add(m.hat, put(new SphereGeometry(2.45, 24, 12, 0, TAU, 0, Math.PI / 2), [0, ty - 0.1, 0], [0, 0, 0], [1, 1.12, 1.08]));
    // The brim: turned up on three sides, with a golden edge.
    const three = HAT[n] === 'three', brim = (a: number, v: number): P3 => { const q = a * TAU, up = three ? Math.max(0, Math.cos((q - Math.PI) * 1.5 + Math.PI / 2 * 0)) ** 1 : 0.18, fold = three ? 0.5 + 0.5 * Math.cos(3 * (q - Math.PI)) : 0; const r = 2.3 + v * (three ? 2.1 - 1.25 * fold : 1.7), h = three ? v * v * (0.35 + 2.5 * fold) - 0.1 : 0.25 * v * v + up * 0; return [Math.cos(q) * r, ty + h, Math.sin(q) * r * 1.06]; };
    k.add(m.hat, sheet(48, 5, brim, (a, v) => [a * 6, v]), sheet(48, 5, (a, v) => { const p = brim(1 - a, v); return [p[0], p[1] - 0.16, p[2]]; })); k.add(m.gold, tube(Array.from({ length: 48 }, (_, i) => brim(i / 48, 1)), 0.2, 110, 6, true)); if (three) k.add(m.coat[n], put(new TorusGeometry(2.55, 0.34, 6, 36), [-0.1, ty - 0.25, 0], [Math.PI / 2, 0, 0], [1, 1.05, 1]));
    if (n !== 2) k.add(m.feather, sheet(4, 12, (u, v) => { const w = 1 - v; return [-1.4 - w * 1.1 - w * w * 0.8 + (u - 0.5) * 0.6, ty + 1.4 + Math.sin(w * 1.7) * 5.4 + (u - 0.5) * w * 1.4, 1.5 + w * w * 3.6 + (u - 0.5) * 3.2]; }, (u, v) => [u, 1 - v]));
  }
  const all = new Group(), body = k.build(); all.add(body);
  // Arms that can be thrown up: one hand, one hook.
  const arms = [-1, 1].map((z) => {
    const q = new Kit(); q.add(coat, put(new CapsuleGeometry(0.85, 1.5, 5, 12), [0.35, -0.75, z * 0.75], [z * -0.75, 0, 0.35])); q.add(m.gold, put(new CylinderGeometry(1.02, 1.02, 0.6, 16), [0.72, -1.5, z * 1.55], [z * -0.75, 0, 0.35])); const hand: P3 = [1.05, -2.05, z * 2.05];
    if (z < 0) q.add(skin, ball(0.78, hand)); else { q.add(m.steel, put(new TorusGeometry(0.62, 0.17, 8, 18, Math.PI * 1.45), [hand[0] + 0.2, hand[1] - 0.5, hand[2]], [0, 0.4, 0.4])); q.add(m.leather, ball(0.6, hand)); }
    const g = q.build(); g.position.set(0, 5, z * 2.15); all.add(g); return g;
  });
  let parrot: Group | undefined, wings: Mesh[] = [];
  if (n === 0 || n === 3) {
    const q = new Kit(), c: Material = n ? m.crab : m.green, c2: Material = n ? m.tint[2] : m.tint[3]; q.add(c, ball(0.95, [0, 1, 0], [0.9, 1.3, 0.85]), ball(0.82, [0.25, 2.45, 0])); q.add(m.tint[1], put(new CapsuleGeometry(0.26, 1.5, 3, 6), [-0.7, -0.4, 0], [0, 0, -0.35])); q.add(m.gold, put(new SphereGeometry(0.46, 12, 10), [1.05, 2.35, 0], [0, 0, -0.5], [1, 0.8, 0.6]), ball(0.28, [1.28, 2, 0], [0.7, 1, 0.6])); for (const z of [-1, 1]) { q.add(m.white, ball(0.3, [0.55, 2.65, z * 0.62], [1, 1, 0.5])); q.add(m.black, ball(0.16, [0.62, 2.65, z * 0.74], [1, 1, 0.5])); }
    parrot = q.build(); wings = [-1, 1].map((z) => { const w = new Mesh(ball(0.8, [-0.15, -0.5, z * 0.12], [0.75, 1.15, 0.28]) as BufferGeometry, c2); w.position.set(0, 1.6, z * 0.72); w.castShadow = true; parrot!.add(w); return w; }); parrot.position.set(-0.4, 5.6, -3); parrot.scale.setScalar(1.25); parrot.rotation.y = 2.5; all.add(parrot);
  }
  return {
    all,
    pose(t: number, up: boolean, startled: boolean, dt: number) {
      const w = Math.min(1, dt * 12); arms.forEach((g, i) => { const z = i ? 1 : -1, to = up ? z * -(2.3 + Math.sin(t * 13 + i) * 0.25) : z * Math.sin(t * 1.7 + i) * 0.06; g.rotation.x += (to - g.rotation.x) * w; });
      body.scale.set(1, 1 + Math.sin(t * 2.4 + n) * 0.012, 1);
      if (parrot) { parrot.rotation.y = 2.5 + Math.sin(t * 0.8) * 0.8; parrot.position.y = 5.6 + Math.abs(Math.sin(t * 2)) * 0.12; wings.forEach((g, i) => { g.rotation.x = (i ? 1 : -1) * -(startled || up ? 1.1 + Math.sin(t * 26) * 0.7 : 0.06); }); }
    },
  };
}
