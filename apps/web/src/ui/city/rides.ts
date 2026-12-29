// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HABITS, type RideKind } from '../../lib/city/ride';
import { canvasOf } from './village';

/**
 * The two cars and three electric scooters of the village (lib/city/ride.ts), all made here: open cars as they were
 * built long ago, with loose wings over the wheels, and slim scooters to stand on. The point they stand on is where the
 * driver is; they look along +z, as a figure does.
 */
export interface RideBody {
  all: Group;
  /** So many metres rolled, and how the front wheels stand (-1 to 1, left is more). */
  roll(metres: number, steer: number): void;
  close(): void;
}

type Paint = string | Color;
/** Gathers the shapes of one stuff, each with its colour. */
class Heap {
  private l: BufferGeometry[] = [];
  put(g: BufferGeometry, colour: Paint, x = 0, y = 0, z = 0): this {
    g.translate(x, y, z); const f = g.index ? g.toNonIndexed() : g; if (f !== g) g.dispose();
    const n = f.getAttribute('position').count, c = new Color(colour), col = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    f.setAttribute('color', new BufferAttribute(col, 3)); for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'color'].includes(k)) f.deleteAttribute(k);
    this.l.push(f); return this;
  }
  done(): BufferGeometry { const g = mergeGeometries(this.l); for (const x of this.l) x.dispose(); return g; }
}
/** A skin over cross-sections along z. Each is half an outline from the middle below, outwards, to the middle on top. */
function skin(sections: { z: number; half: [number, number][] }[]): BufferGeometry {
  const rows = sections.map(({ z, half }) => [...half.map(([x, y]) => [x, y, z]), ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y, z])]), n = rows[0].length, pos = rows.flat(2), idx: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = r * n + i, b = r * n + j, c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
  // Both ends are closed from their middle.
  for (const [r, turn] of [[0, 0], [rows.length - 1, 1]]) { const m = pos.length / 3, h = sections[r].half; pos.push(0, (h[0][1] + h[h.length - 1][1]) / 2, sections[r].z); for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; if (turn) idx.push(m, a, b); else idx.push(m, b, a); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const tube = (r: number, from: [number, number, number], to: [number, number, number]): BufferGeometry => {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(dx, dy, dz), g = new CylinderGeometry(r, r, l, 12);
  g.rotateX(Math.acos(dy / l)).rotateY(Math.atan2(dx, dz)); return g.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
};
const CHROME = '#dfe3e6', RUBBER = '#1b1c1f', LEATHER = '#8a5230';

/** A wheel that turns about x: tyre, a bright rim and spokes. */
function wheel(r: number, wide: number, rim: Paint, spokes: number): BufferGeometry {
  const h = new Heap(), t = Math.min(wide * 0.5, r * 0.3);
  h.put(new TorusGeometry(r - t, t, 12, 32).rotateY(Math.PI / 2).scale(wide / t / 2, 1, 1), RUBBER);
  h.put(new CylinderGeometry(r - t * 1.5, r - t * 1.5, wide * 0.72, 28, 1, true).rotateZ(Math.PI / 2), rim); h.put(new TorusGeometry(r - t * 1.55, t * 0.22, 8, 28).rotateY(Math.PI / 2), CHROME, wide * 0.36); h.put(new TorusGeometry(r - t * 1.55, t * 0.22, 8, 28).rotateY(Math.PI / 2), CHROME, -wide * 0.36);
  h.put(new CylinderGeometry(r * 0.18, r * 0.18, wide * 0.9, 16).rotateZ(Math.PI / 2), CHROME);
  for (let i = 0; i < spokes; i++) h.put(new BoxGeometry(wide * 0.2, (r - t * 1.5) * 2, r * 0.05).rotateX(i * Math.PI / spokes), rim);
  return h.done();
}

function car(paint: Paint, trim: Paint): { shiny: BufferGeometry; plain: BufferGeometry; glass: BufferGeometry; wheels: { g: BufferGeometry; x: number; y: number; z: number; front: boolean }[]; hand: { g: BufferGeometry; x: number; y: number; z: number; tilt: number } } {
  const shiny = new Heap(), plain = new Heap(), R = 0.31;
  // The body: half outlines with a rounded sill; ahead and behind it is closed over, between it lies open. `lid`: how high the closing or the floor lies.
  const cut = (z: number, w: number, low: number, sill: number, lid: number, crown: number, open: number): { z: number; half: [number, number][] } => ({ z, half: [
    [0, low], [w * 0.7, low], [w * 0.92, low + 0.05], [w, low + 0.16], [w * 1.0, sill - 0.1], [w * 0.97, sill - 0.03], [w * 0.92, sill], [w * open, sill + (lid > sill ? (lid - sill) * 0.55 : 0)], [w * open * 0.96, lid > sill ? lid : (sill + lid) / 2], [w * open * 0.5, lid + crown * 0.8], [0, lid + crown]] });
  shiny.put(skin([
    cut(-1.5, 0.2, 0.42, 0.56, 0.58, 0.01, 0.6), cut(-1.44, 0.34, 0.34, 0.64, 0.67, 0.02, 0.6), cut(-1.25, 0.47, 0.27, 0.72, 0.76, 0.03, 0.66), cut(-0.95, 0.56, 0.24, 0.76, 0.81, 0.03, 0.7), cut(-0.74, 0.6, 0.23, 0.78, 0.82, 0.02, 0.76),
    cut(-0.7, 0.6, 0.23, 0.78, 0.36, 0, 0.84), cut(-0.2, 0.62, 0.23, 0.72, 0.34, 0, 0.86), cut(0.32, 0.6, 0.23, 0.74, 0.34, 0, 0.85),
    cut(0.36, 0.6, 0.23, 0.78, 0.83, 0.03, 0.74), cut(0.6, 0.55, 0.24, 0.77, 0.83, 0.03, 0.7), cut(1.0, 0.45, 0.26, 0.74, 0.8, 0.03, 0.66), cut(1.3, 0.37, 0.28, 0.72, 0.77, 0.02, 0.66), cut(1.42, 0.33, 0.31, 0.69, 0.74, 0.01, 0.66),
  ]), paint);
  // A band of the second colour along the bonnet, and the slits beside it.
  shiny.put(new BoxGeometry(0.1, 0.012, 1.0).rotateX(0.045), trim, 0, 0.842, 0.86);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) shiny.put(new BoxGeometry(0.012, 0.16, 0.022).rotateX(-0.3), '#1c1d21', s * (0.547 - i * 0.024), 0.6, 0.62 + i * 0.085);
  // The wings over the wheels, and the boards between them.
  for (const s of [-1, 1]) {
    for (const [z, from, arc] of [[0.98, -0.25, 3.0], [-0.95, 0.15, 3.0]]) shiny.put(new TorusGeometry(R + 0.075, 0.05, 12, 26, arc).scale(1, 1, 2.6).rotateZ(from).rotateY(-Math.PI / 2), paint, s * 0.71, 0.33, z);
    shiny.put(new BoxGeometry(0.22, 0.035, 1.16), trim, s * 0.72, 0.255, 0.02); shiny.put(new BoxGeometry(0.235, 0.016, 1.18), CHROME, s * 0.72, 0.238, 0.02);
    // Lamps ahead, on a bar beside the grille, and red ones behind.
    shiny.put(new SphereGeometry(0.115, 20, 14).scale(1, 1, 1.05), paint, s * 0.47, 0.71, 1.25); shiny.put(new TorusGeometry(0.108, 0.014, 10, 26), CHROME, s * 0.47, 0.71, 1.31); plain.put(new SphereGeometry(0.1, 18, 10, 0, Math.PI * 2, 0, 1.1).rotateX(Math.PI / 2), '#fff6d8', s * 0.47, 0.71, 1.29);
    shiny.put(tube(0.014, [0, 0.64, 1.28], [s * 0.45, 0.64, 1.27]), CHROME); plain.put(new SphereGeometry(0.04, 14, 10), '#d5202a', s * 0.42, 0.6, -1.4); shiny.put(new TorusGeometry(0.04, 0.008, 8, 18), CHROME, s * 0.42, 0.6, -1.42);
    // The frame of the windscreen.
    shiny.put(tube(0.014, [s * 0.47, 0.8, 0.42], [s * 0.44, 1.13, 0.3]), CHROME);
  }
  shiny.put(tube(0.014, [-0.44, 1.13, 0.3], [0.44, 1.13, 0.3]), CHROME); shiny.put(tube(0.014, [-0.47, 0.83, 0.42], [0.47, 0.83, 0.42]), CHROME);
  // The grille, the cap over it, bumpers, a filler and the handles of the doors.
  shiny.put(new CylinderGeometry(0.27, 0.27, 0.07, 32).rotateX(Math.PI / 2).scale(0.92, 1, 1), CHROME, 0, 0.53, 1.41); plain.put(new CylinderGeometry(0.235, 0.235, 0.08, 32).rotateX(Math.PI / 2).scale(0.92, 1, 1), '#121317', 0, 0.53, 1.415);
  for (let i = -4; i <= 4; i++) shiny.put(new BoxGeometry(0.01, 2 * Math.sqrt(0.225 ** 2 - (i * 0.048) ** 2), 0.012), CHROME, i * 0.045, 0.53, 1.457); shiny.put(new SphereGeometry(0.028, 12, 10), CHROME, 0, 0.82, 1.4);
  for (const [z, w] of [[1.55, 0.72], [-1.6, 0.66]]) { shiny.put(new CapsuleGeometry(0.035, w * 2, 6, 14).rotateZ(Math.PI / 2), CHROME, 0, 0.36, z); for (const s of [-1, 1]) shiny.put(new BoxGeometry(0.03, 0.03, 0.2), CHROME, s * 0.24, 0.36, z - Math.sign(z) * 0.1); }
  for (const s of [-1, 1]) shiny.put(new CapsuleGeometry(0.009, 0.09, 4, 8).rotateX(Math.PI / 2), CHROME, s * 0.612, 0.66, -0.36);
  // The spare wheel behind.
  plain.put(wheel(0.27, 0.13, trim, 4).rotateY(Math.PI / 2).rotateX(0.24), '#26272b', 0, 0.68, -1.46); shiny.put(new CylinderGeometry(0.1, 0.1, 0.02, 24).rotateX(Math.PI / 2 + 0.24), CHROME, 0, 0.7, -1.54);
  // Inside: the floor, two seats with seams, the board with its clocks.
  plain.put(new BoxGeometry(1.0, 0.02, 1.02), '#3a2c22', 0, 0.355, -0.19);
  for (const s of [-1, 1]) { plain.put(new CapsuleGeometry(0.075, 0.3, 6, 14).rotateZ(Math.PI / 2).scale(1, 1, 3), LEATHER, s * 0.27, 0.44, -0.3); for (let i = -2; i <= 2; i++) plain.put(new CapsuleGeometry(0.052, 0.36, 6, 12).scale(1, 1, 1.2).rotateX(-0.22), LEATHER, s * 0.27 + i * 0.084, 0.68, -0.58); plain.put(new CapsuleGeometry(0.045, 0.4, 6, 12).rotateZ(Math.PI / 2), '#75442a', s * 0.27, 0.9, -0.63); }
  plain.put(new BoxGeometry(0.98, 0.17, 0.03).rotateX(-0.12), '#5b3520', 0, 0.74, 0.34); for (const x of [0.17, 0.27, 0.37]) { plain.put(new CircleGeometry(0.036, 20).rotateY(Math.PI), '#f4efe2', x, 0.76, 0.318); shiny.put(new TorusGeometry(0.037, 0.005, 6, 20), CHROME, x, 0.76, 0.318); }
  const glass = new BufferGeometry(); glass.setAttribute('position', new BufferAttribute(new Float32Array([-0.47, 0.83, 0.42, 0.47, 0.83, 0.42, 0.44, 1.13, 0.3, -0.44, 1.13, 0.3]), 3)); glass.setIndex([0, 1, 2, 0, 2, 3]); glass.computeVertexNormals();
  const hand = new Heap(); hand.put(new TorusGeometry(0.165, 0.014, 10, 30), '#2b1a10'); for (let i = 0; i < 3; i++) hand.put(new BoxGeometry(0.018, 0.16, 0.01).translate(0, 0.08, 0).rotateZ(i * Math.PI * 2 / 3), CHROME); hand.put(new SphereGeometry(0.028, 12, 8).scale(1, 1, 0.6), CHROME); shiny.put(tube(0.014, [0.27, 0.78, 0.09], [0.27, 0.66, 0.36]), CHROME);
  const at = (g: BufferGeometry) => g; const wheels = [-1, 1].flatMap((s) => [1, -1].map((f) => ({ g: at(wheel(R, 0.15, trim, 6)), x: s * 0.71, y: R, z: f > 0 ? 0.98 : -0.95, front: f > 0 })));
  return { shiny: shiny.done(), plain: plain.done(), glass, wheels, hand: { g: hand.done(), x: 0.27, y: 0.79, z: 0.085, tilt: 0.42 } };
}

function scooter(paint: Paint): { shiny: BufferGeometry; plain: BufferGeometry; wheels: { g: BufferGeometry; x: number; y: number; z: number; front: boolean }[]; turns: { shiny: BufferGeometry; plain: BufferGeometry; z: number } } {
  const shiny = new Heap(), plain = new Heap(), R = 0.115;
  shiny.put(new CapsuleGeometry(0.075, 0.62, 8, 20).rotateX(Math.PI / 2).scale(1.05, 0.42, 1), paint, 0, 0.145, 0.0); plain.put(new BoxGeometry(0.13, 0.012, 0.6), '#25272c', 0, 0.178, 0.0); for (let i = 0; i < 9; i++) plain.put(new BoxGeometry(0.11, 0.005, 0.012), '#454950', 0, 0.186, -0.26 + i * 0.065);
  shiny.put(tube(0.026, [0, 0.15, 0.33], [0, 0.29, 0.475]), paint); shiny.put(new TorusGeometry(R + 0.022, 0.012, 8, 18, 1.9).scale(1, 1, 3).rotateY(-Math.PI / 2).rotateX(-0.6), paint, 0, R, -0.46); plain.put(new SphereGeometry(0.02, 10, 8).scale(1.4, 0.8, 0.6), '#e0262e', 0, 0.225, -0.565);
  for (const s of [-1, 1]) shiny.put(tube(0.011, [s * 0.052, 0.145, -0.33], [s * 0.052, R, -0.46]), '#5c6168');
  // What turns with the handlebar: seen from the front wheel's own place.
  const a = new Heap(), b = new Heap(), top: [number, number, number] = [0, 1.06, -0.13];
  a.put(tube(0.021, [0, 0.27, -0.005], top), paint); for (const s of [-1, 1]) a.put(tube(0.011, [s * 0.05, 0.28, 0], [s * 0.05, R, 0.02]), '#5c6168'); a.put(new BoxGeometry(0.125, 0.026, 0.05), '#5c6168', 0, 0.285, 0); a.put(new TorusGeometry(R + 0.022, 0.012, 8, 18, 1.8).scale(1, 1, 3).rotateY(-Math.PI / 2).rotateX(0.1), paint, 0, R, 0.02);
  a.put(tube(0.013, [-0.25, 1.08, -0.15], [0.25, 1.08, -0.15]), '#c9ced3'); for (const s of [-1, 1]) { b.put(new CapsuleGeometry(0.019, 0.09, 6, 12).rotateZ(Math.PI / 2), RUBBER, s * 0.225, 1.08, -0.15); a.put(tube(0.005, [s * 0.16, 1.08, -0.14], [s * 0.225, 1.06, -0.09]), '#c9ced3'); }
  b.put(new BoxGeometry(0.075, 0.03, 0.055).rotateX(0.35), '#101114', 0, 1.1, -0.15); b.put(new BoxGeometry(0.05, 0.002, 0.03).rotateX(0.35), '#7dffc0', 0, 1.115, -0.153); a.put(new CylinderGeometry(0.032, 0.026, 0.05, 18).rotateX(Math.PI / 2), '#25272c', 0, 0.98, -0.08); b.put(new CircleGeometry(0.027, 18), '#fff6d8', 0, 0.98, -0.054);
  return { shiny: shiny.done(), plain: plain.done(), wheels: [{ g: wheel(R, 0.052, '#3a3d43', 5), x: 0, y: R, z: 0.52, front: true }, { g: wheel(R, 0.052, '#3a3d43', 5), x: 0, y: R, z: -0.46, front: false }], turns: { shiny: a.done(), plain: b.done(), z: 0.5 } };
}

let stuffs: { shiny: Material; plain: Material; glass: Material; shade: Material } | null = null, users = 0;
const stuff = (light: boolean) => stuffs ??= (() => {
  const [c, g] = canvasOf(128, 128), d = g.createRadialGradient(64, 64, 8, 64, 64, 64); d.addColorStop(0, '#fff'); d.addColorStop(0.55, '#ffffffc0'); d.addColorStop(1, '#fff0'); g.fillStyle = d; g.fillRect(0, 0, 128, 128);
  return {
    shiny: light ? new MeshLambertMaterial({ vertexColors: true, side: 2 }) : new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.32, side: 2, envMapIntensity: 1.15 }),
    plain: light ? new MeshLambertMaterial({ vertexColors: true }) : new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }),
    glass: new MeshBasicMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.2, side: 2, depthWrite: false }),
    shade: new MeshBasicMaterial({ map: new CanvasTexture(c), color: '#10131c', transparent: true, opacity: 0.72, depthWrite: false }),
  };
})();

/** The colours by number: no two look the same. */
const PAINTS: [string, string][] = [['#b3262b', '#f1e6cf'], ['#1fae8a', ''], ['#23607f', '#f3e3bd'], ['#f0b32c', ''], ['#e9edf0', '']];
export function makeRide(kind: RideKind, n: number, light: boolean): RideBody {
  const { shiny, plain, glass, shade } = stuff(light), all = new Group(), body = new Group(), made: BufferGeometry[] = [], [mx, mz] = HABITS[kind].mid, [paint, trim] = PAINTS[n % PAINTS.length]; users++;
  const mesh = (g: BufferGeometry, m: Material, into: Group = body) => { made.push(g); const x = new Mesh(g, m); into.add(x); return x; };
  body.position.set(mx, 0, mz); all.add(body);
  const dark = mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade, all); dark.position.set(mx, 0.075, mz); dark.raycast = () => {}; if (kind === 'car') dark.scale.set(2.3, 1, 4.1); else dark.scale.set(0.5, 1, 1.5);
  const spun: Group[] = [], steered: Group[] = []; let gone = 0;
  const put = (w: { g: BufferGeometry; x: number; y: number; z: number; front: boolean }) => { const at = new Group(), s = new Group(); at.position.set(w.x, w.y, w.z); at.add(s); mesh(w.g, plain, s); spun.push(s); if (w.front) steered.push(at); body.add(at); };
  let hand: Mesh | null = null, R = 0.31;
  if (kind === 'car') {
    const c = car(paint, trim); mesh(c.shiny, shiny); mesh(c.plain, plain); mesh(c.glass, glass).raycast = () => {}; c.wheels.forEach(put);
    const at = new Group(); at.position.set(c.hand.x, c.hand.y, c.hand.z); at.rotation.x = -c.hand.tilt; hand = mesh(c.hand.g, plain, at); body.add(at);
  } else {
    const c = scooter(paint); R = 0.115; mesh(c.shiny, shiny); mesh(c.plain, plain); c.wheels.forEach(put);
    const bar = new Group(); bar.position.z = c.turns.z; mesh(c.turns.shiny, shiny, bar); mesh(c.turns.plain, plain, bar); body.add(bar); steered.push(bar);
  }
  return {
    all,
    roll(metres, steer) { gone = (gone + metres / R) % (Math.PI * 2); for (const s of spun) s.rotation.x = gone; for (const s of steered) s.rotation.y = steer * (kind === 'car' ? 0.42 : 0.35); if (hand) hand.rotation.z = -steer * 1.1; },
    close() { for (const g of made) g.dispose(); if (!--users && stuffs) { for (const m of Object.values(stuffs)) { (m as MeshBasicMaterial).map?.dispose(); m.dispose(); } stuffs = null; } },
  };
}
