// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SphereGeometry, Vector3, type Scene, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { covered, route, settle, type City } from '../../lib/city/plan';
import type { Surfaces } from './surfaces';

/**
 * The small visitors of the village: now and then a fox, a hare, a cat or a hedgehog comes from behind a house, looks
 * about and goes its way, one at a time and seldom, so that it is a surprise; and now and then birds fly over or
 * a few of them come down and peck. They are shy or calm and do nothing to anybody. NOTHING THAT CRAWLS ON MANY THIN
 * LEGS (the person's rule, see beasts.ts). Each device has its own; two people do not see the same one.
 */
type Me = { x: number; z: number; yaw: number };
export type Kind = 'fox' | 'hare' | 'cat' | 'hedgehog';
export interface Wild { tick(clock: number, me: Me): void; /** One comes now, near `me`: for pictures and tests. */ call(what: Kind | 'over' | 'land'): void; /** Where the animal is now, if there is one. */ seen(): { kind: Kind; x: number; z: number } | null; birds(): number[][] }

/** One ring of a body: how far along and how high its middle is, half its width and half its height. */
export type Ring = [z: number, y: number, w: number, h: number];
/** A smooth skin over rings; `paint` gets how far along it is (0 to 1) and how far up (-1 to 1). */
export function loft(rings: Ring[], sides: number, paint: (u: number, up: number, c: Color) => void): BufferGeometry {
  const at = (t: number, k: number) => { const n = rings.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, p = (j: number) => rings[Math.max(0, Math.min(n, j))][k], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
  const n = (rings.length - 1) * 4, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = at(t, 0), y = at(t, 1), dz = at(Math.min(1, t + 0.01), 0) - at(Math.max(0, t - 0.01), 0), dy = at(Math.min(1, t + 0.01), 1) - at(Math.max(0, t - 0.01), 1), l = Math.hypot(dz, dy) || 1, w = Math.max(0.001, at(t, 2)), h = Math.max(0.001, at(t, 3));
    for (let s = 0; s <= sides; s++) { const a = s / sides * Math.PI * 2, up = Math.cos(a); pos.push(Math.sin(a) * w, y + up * h * dz / l, z - up * h * dy / l); paint(t, up, c); col.push(c.r, c.g, c.b); }
    if (i < n) for (let s = 0; s < sides; s++) { const p = i * (sides + 1) + s, q = p + sides + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const dye = (g: BufferGeometry, colour: string): BufferGeometry => { g.deleteAttribute('uv'); const n = g.getAttribute('position').count, a = new Float32Array(n * 3), c = new Color(colour); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new BufferAttribute(a, 3)); return g; };
const ball = (r: number, colour: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => dye(new SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), colour);
const sum = (l: BufferGeometry[]) => mergeGeometries(l)!;

interface Shape { body: BufferGeometry; head: BufferGeometry; tail: BufferGeometry | null; legs: [BufferGeometry, BufferGeometry]; /** Where the head, the tail and the legs (front, back) are joined on: [y, z], and for the legs half their distance. */ neck: [number, number]; rump: [number, number]; hips: [x: number, y: number, front: number, back: number] }
/** A leg that hangs from its hip: thick above, thin below, with a paw. */
const leg = (long: number, thick: number, top: string, foot: string, sides: number, bend = 0) => { const a = new Color(top), b = new Color(foot); return sum([loft([[0, thick * 1.5, 0.002, 0.004], [0, thick * 0.9, thick * 0.72, thick * 1.15], [0, 0, thick * 0.95, thick * 1.5], [bend * 0.5, -long * 0.3, thick * 0.85, thick * 1.1], [-bend, -long * 0.62, thick * 0.5, thick * 0.55], [0, -long * 0.93, thick * 0.46, thick * 0.5]], sides, (u, _up, c) => c.copy(a).lerp(b, Math.min(1, Math.max(0, (u - 0.56) * 3.4)))), ball(thick * 0.62, foot, 0, -long + thick * 0.4, thick * 0.35, 0.95, 0.62, 1.5)]); };
const eyes = (x: number, y: number, z: number, r: number, colour = '#120b08'): BufferGeometry[] => [-1, 1].flatMap((e) => [ball(r, colour, e * x, y, z, 0.7, 1, 0.8), ball(r * 0.3, '#ffffff', e * x * 1.08, y + r * 0.5, z + r * 0.62)]);
const ear = (w: number, h: number, colour: string, inner: string, x: number, y: number, z: number, out: number): BufferGeometry[] => [-1, 1].flatMap((e) => [dye(new ConeGeometry(w, h, 10).scale(1, 1, 0.45).translate(0, h / 2, 0).rotateZ(-e * out).translate(e * x, y, z), colour), dye(new ConeGeometry(w * 0.62, h * 0.74, 8).scale(1, 1, 0.3).translate(0, h * 0.4, w * 0.24).rotateZ(-e * out).translate(e * x, y, z), inner)]);
const two = (up: string, low: string, from = -0.45, to = 0.05) => { const a = new Color(up), b = new Color(low); return (_u: number, v: number, c: Color) => { c.copy(b).lerp(a, Math.min(1, Math.max(0, (v - from) / (to - from)))); }; };

function shapeOf(kind: Kind, light: boolean): Shape {
  const S = light ? 12 : 20;
  if (kind === 'fox') {
    const red = '#c9611f', white = '#f3e6d6', dark = '#2c1b16', tail = new Color(red), tip = new Color(white);
    return {
      body: loft([[-0.42, 0.44, 0.02, 0.02], [-0.38, 0.45, 0.1, 0.12], [-0.2, 0.46, 0.125, 0.15], [0.02, 0.45, 0.115, 0.14], [0.22, 0.46, 0.125, 0.17], [0.36, 0.52, 0.09, 0.13], [0.46, 0.6, 0.06, 0.08]], S, two(red, white, -0.95, -0.6)),
      head: sum([loft([[-0.07, -0.04, 0.05, 0.05], [0, 0, 0.1, 0.09], [0.08, 0.01, 0.105, 0.085], [0.16, -0.015, 0.058, 0.052], [0.25, -0.035, 0.03, 0.028], [0.285, -0.036, 0.008, 0.008]], S, two(red, white, -0.35, 0.05)), ball(0.02, dark, 0, -0.02, 0.285), ...eyes(0.057, 0.036, 0.118, 0.0155), ...ear(0.05, 0.13, dark, '#e9c9b0', 0.062, 0.06, 0.0, 0.2)]),
      tail: loft([[0, 0, 0.03, 0.03], [-0.14, -0.05, 0.06, 0.06], [-0.32, -0.1, 0.09, 0.09], [-0.46, -0.09, 0.07, 0.07], [-0.58, -0.05, 0.004, 0.004]], S, (u, _v, c) => c.copy(tail).lerp(tip, Math.min(1, Math.max(0, (u - 0.72) * 8)))),
      legs: [leg(0.42, 0.055, red, dark, 10), leg(0.44, 0.07, red, dark, 10, 0.06)], neck: [0.62, 0.44], rump: [0.5, -0.37], hips: [0.075, 0.42, 0.24, -0.29],
    };
  }
  if (kind === 'cat') {
    const grey = new Color('#8f8a84'), stripe = new Color('#4d4843'), pale = new Color('#efe8de'), coat = (k: number) => (u: number, v: number, c: Color) => { c.copy(grey).lerp(stripe, v > -0.35 ? Math.max(0, Math.sin(u * k)) ** 3 * 0.85 : 0).lerp(pale, Math.min(1, Math.max(0, (-v - 0.55) * 4))); };
    return {
      body: loft([[-0.27, 0.27, 0.015, 0.015], [-0.24, 0.275, 0.07, 0.08], [-0.12, 0.285, 0.085, 0.1], [0.03, 0.28, 0.08, 0.095], [0.16, 0.285, 0.08, 0.1], [0.24, 0.32, 0.06, 0.08], [0.3, 0.36, 0.045, 0.055]], S, coat(38)),
      head: sum([loft([[-0.055, -0.02, 0.03, 0.03], [-0.01, 0, 0.078, 0.07], [0.05, 0, 0.078, 0.066], [0.095, -0.014, 0.045, 0.038], [0.118, -0.016, 0.01, 0.01]], S, coat(24)), ball(0.027, '#efe8de', 0, -0.024, 0.086, 1.2, 0.72, 0.85), ball(0.0085, '#c9766c', 0, -0.012, 0.114), ...[-1, 1].flatMap((e) => [ball(0.0145, '#8fb84a', e * 0.036, 0.014, 0.071, 0.9, 1, 0.75), ball(0.0115, '#14100c', e * 0.0355, 0.014, 0.0755, 0.5, 1, 0.75), ball(0.0035, '#ffffff', e * 0.036, 0.02, 0.0815)]), ...ear(0.034, 0.065, '#6d6862', '#d8a79a', 0.044, 0.048, 0.01, 0.16)]),
      tail: loft([[0, 0, 0.02, 0.02], [-0.1, 0.03, 0.02, 0.02], [-0.17, 0.13, 0.019, 0.019], [-0.17, 0.25, 0.018, 0.018], [-0.13, 0.34, 0.012, 0.012], [-0.12, 0.36, 0.002, 0.002]], 10, (u, _v, c) => c.copy(grey).lerp(stripe, u > 0.85 ? 1 : Math.max(0, Math.sin(u * 40)) ** 3)),
      legs: [leg(0.25, 0.034, '#8f8a84', '#efe8de', 10), leg(0.26, 0.044, '#8f8a84', '#efe8de', 10, 0.04)], neck: [0.385, 0.3], rump: [0.31, -0.24], hips: [0.05, 0.25, 0.17, -0.18],
    };
  }
  if (kind === 'hare') {
    const brown = '#a3805a', pale = '#efe4d2', dark = '#33261c', long = [-1, 1].flatMap((e) => [dye(new SphereGeometry(1, 12, 10).scale(0.03, 0.13, 0.016).translate(0, 0.12, 0).rotateX(-0.28).rotateZ(-e * 0.16).translate(e * 0.032, 0.05, -0.01), brown), dye(new SphereGeometry(1, 10, 8).scale(0.018, 0.1, 0.012).translate(0, 0.115, 0.009).rotateX(-0.28).rotateZ(-e * 0.16).translate(e * 0.032, 0.05, -0.01), '#d9a892'), dye(new SphereGeometry(1, 8, 6).scale(0.021, 0.028, 0.017).translate(0, 0.228, 0).rotateX(-0.28).rotateZ(-e * 0.16).translate(e * 0.032, 0.05, -0.01), dark)]);
    return {
      body: loft([[-0.25, 0.2, 0.02, 0.02], [-0.22, 0.21, 0.09, 0.1], [-0.1, 0.24, 0.115, 0.135], [0.04, 0.23, 0.095, 0.11], [0.15, 0.24, 0.075, 0.09], [0.22, 0.29, 0.05, 0.06]], S, two(brown, pale, -0.85, -0.5)),
      head: sum([loft([[-0.05, -0.02, 0.025, 0.025], [0, 0, 0.06, 0.062], [0.06, -0.005, 0.055, 0.055], [0.11, -0.02, 0.034, 0.035], [0.135, -0.024, 0.006, 0.006]], S, two(brown, pale, -0.7, -0.35)), ball(0.01, dark, 0, -0.01, 0.133), ...eyes(0.05, 0.016, 0.045, 0.0145), ...long]),
      tail: sum([ball(0.045, '#f6efe2', 0, 0.02, -0.02)]),
      legs: [leg(0.2, 0.026, brown, pale, 10), leg(0.21, 0.06, brown, pale, 10, 0.05)], neck: [0.33, 0.21], rump: [0.23, -0.24], hips: [0.055, 0.19, 0.14, -0.13],
    };
  }
  // The hedgehog: a dome of spines over a pale face.
  const pale = '#c8a883', dark = '#4a3828', spines: BufferGeometry[] = [], n = light ? 170 : 420, up = new Vector3(0, 1, 0), dir = new Vector3(), o = new Object3D();
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, h = 1 - f * 1.12, r = Math.sqrt(Math.max(0, 1 - h * h)), a = i * 2.39996; dir.set(Math.cos(a) * r, h, Math.sin(a) * r); if (dir.z > 0.72) continue;
    o.position.set(dir.x * 0.125, 0.13 + dir.y * 0.105, dir.z * 0.17 - 0.01); o.quaternion.setFromUnitVectors(up, dir.clone().add(new Vector3(0, 0.1, -0.75)).normalize()); o.scale.setScalar(1); o.updateMatrix();
    const g = new ConeGeometry(0.0085, 0.075, 4, 1, true).translate(0, 0.03, 0), c = new Float32Array(g.getAttribute('position').count * 3), p = g.getAttribute('position'); g.deleteAttribute('uv');
    for (let k = 0; k < p.count; k++) new Color(p.getY(k) > 0.03 ? '#e6d3b0' : dark).toArray(c, k * 3); g.setAttribute('color', new BufferAttribute(c, 3)); spines.push(g.applyMatrix4(o.matrix));
  }
  return {
    body: sum([loft([[-0.19, 0.12, 0.01, 0.01], [-0.15, 0.125, 0.09, 0.08], [0, 0.13, 0.122, 0.104], [0.11, 0.115, 0.09, 0.08], [0.16, 0.1, 0.05, 0.05]], S, two(dark, pale, -0.75, -0.4)), ...spines]),
    head: sum([loft([[-0.04, 0.01, 0.05, 0.05], [0.02, 0, 0.055, 0.05], [0.07, -0.015, 0.03, 0.028], [0.12, -0.012, 0.012, 0.012], [0.128, -0.011, 0.003, 0.003]], S, two(pale, '#e8d3b4', -0.4, 0.2)), ball(0.0125, '#1a120e', 0, -0.006, 0.128), ...eyes(0.034, 0.014, 0.052, 0.0105), ...[-1, 1].map((e) => ball(0.02, '#a98560', e * 0.047, 0.036, 0.004, 0.8, 1, 0.45))]),
    tail: null, legs: [leg(0.075, 0.021, pale, '#8d6f52', 8), leg(0.075, 0.023, pale, '#8d6f52', 8)], neck: [0.098, 0.15], rump: [0, 0], hips: [0.065, 0.075, 0.09, -0.1],
  };
}

/** Steps a second for a metre a second, how fast it goes and runs, from where it is afraid, and how large it is drawn: a little larger than life, or nobody would see it. */
const WAYS: Record<Kind, { pace: number; walk: number; run: number; shy: number; size: number }> = {
  fox: { pace: 1.5, walk: 1.5, run: 6.5, shy: 5, size: 1.25 }, cat: { pace: 2.2, walk: 1, run: 5, shy: 1.6, size: 1.4 }, hare: { pace: 0.75, walk: 1.7, run: 8, shy: 6, size: 1.45 }, hedgehog: { pace: 5.5, walk: 0.42, run: 0.42, shy: 1.9, size: 1.5 },
};
const KINDS = Object.keys(WAYS) as Kind[];
const between = (a: number, b: number) => a + Math.random() * (b - a);
const turnTo = (from: number, to: number, most: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + Math.max(-most, Math.min(most, d)); };
const BIRDS = 9;

export function makeWild(scene: Scene, city: City, look: Surfaces, glow: Texture): Wild {
  const coat = look.solid(null, { roughness: 0.85, envMapIntensity: 0.7 });
  // ---------- the animal ----------
  interface Animal { kind: Kind; all: Group; hull: Group; head: Group; tail: Group; legs: Group[]; x: number; z: number; a: number; way: [number, number][]; rest: number; stops: number; step: number; gait: number; tuck: number; fled: boolean; old: number }
  let animal: Animal | null = null, nextAnimal = between(25, 70), last: Kind | null = null, before = -1;
  const shapes = new Map<Kind, Shape>(), spot = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glow, color: '#0a0f06', transparent: true, opacity: 0.5, depthWrite: false })); spot.visible = false; scene.add(spot);
  const clear = (x: number, z: number, r = 0.3) => { const [a, b] = settle(city, x, z); return Math.hypot(a - x, b - z) < r; };
  /** A place out of sight from `me`, not far off: behind a house, or else far away at the fence. */
  const hiding = (me: Me, near: number, far: number): [number, number] | null => {
    let other: [number, number] | null = null;
    for (let i = 0; i < 60; i++) { const a = between(0, 6.283), d = between(near, far), x = me.x + Math.sin(a) * d, z = me.z + Math.cos(a) * d; if (Math.hypot(x, z) > city.edge - 1.5 || !clear(x, z)) continue; if (covered(city, me.x, me.z, x, z)) return [x, z]; if (d > far * 0.8) other = [x, z]; }
    return other;
  };
  const ahead = (me: Me, d: number, side: number): [number, number] => settle(city, me.x - Math.sin(me.yaw) * d + Math.cos(me.yaw) * side, me.z - Math.cos(me.yaw) * d - Math.sin(me.yaw) * side);
  const bring = (kind: Kind, me: Me, now = false) => {
    if (animal) scene.remove(animal.all);
    const slow = kind === 'hedgehog', from = now ? ahead(me, 5, -1.2) : slow ? ahead(me, between(11, 16), between(-7, 7)) : hiding(me, 16, 42); if (!from) return;
    let s = shapes.get(kind); if (!s) shapes.set(kind, s = shapeOf(kind, look.light));
    const all = new Group(), hull = new Group(), head = new Group(), tail = new Group(), add = (g: BufferGeometry, into: Group) => { const o = new Mesh(g, coat); o.receiveShadow = true; into.add(o); };
    add(s.body, hull); add(s.head, head); head.position.set(0, ...s.neck); hull.add(head); if (s.tail) add(s.tail, tail); tail.position.set(0, ...s.rump); hull.add(tail);
    const legs = [0, 1, 2, 3].map((i) => { const g = new Group(), [x, y, f, b] = s!.hips; g.position.set(i % 2 ? x : -x, y, i < 2 ? f : b); add(s!.legs[i < 2 ? 0 : 1], g); hull.add(g); return g; });
    all.add(hull); all.scale.setScalar(WAYS[kind].size); scene.add(all); spot.visible = true; last = kind;
    const to = now ? from : ahead(me, between(6, 10), between(-5, 5));
    animal = { kind, all, hull, head, tail, legs, x: from[0], z: from[1], a: now ? me.yaw + 1.2 : Math.atan2(to[0] - from[0], to[1] - from[1]), way: now ? [] : route(city, from, to), rest: now ? 1e9 : 0, stops: 2 + Math.floor(Math.random() * 3), step: 0, gait: 0, tuck: 0, fled: false, old: 0 };
  };
  const gone = () => { if (animal) scene.remove(animal.all); animal = null; spot.visible = false; nextAnimal = between(80, 200); };
  const live = (clock: number, dt: number, me: Me) => {
    if (!animal) { if ((nextAnimal -= dt) < 0) { const l = KINDS.filter((k) => k !== last); bring(l[Math.floor(Math.random() * l.length)], me); if (!animal) nextAnimal = 5; } return; }
    const o = animal, w = WAYS[o.kind], d = Math.hypot(me.x - o.x, me.z - o.z); o.old += dt;
    const afraid = d < w.shy;
    // The hedgehog rolls up; the others run off behind the nearest house.
    if (o.kind === 'hedgehog') o.tuck += ((afraid ? 1 : 0) - o.tuck) * Math.min(1, dt * 5);
    else if (afraid && !o.fled) { o.fled = true; o.rest = 0; const h = hiding(me, 20, 48); if (h) o.way = route(city, [o.x, o.z], h); o.stops = 0; }
    if (!o.way.length && (o.rest -= dt) < 0) {
      if (o.stops-- > 0) { const t = Math.random() < 0.6 ? ahead(me, between(6, 14), between(-9, 9)) : settle(city, o.x + between(-9, 9), o.z + between(-9, 9)); o.way = route(city, [o.x, o.z], t); o.rest = between(1.5, 5); }
      else if (d > 45 || o.old > 150 && d > 25 || covered(city, me.x, me.z, o.x, o.z)) return gone();
      else { const h = hiding(me, 20, 48); if (h) o.way = route(city, [o.x, o.z], h); o.rest = 1; }
    }
    let speed = 0; const t = o.way[0];
    if (t && o.tuck < 0.2) {
      const gap = Math.hypot(t[0] - o.x, t[1] - o.z); if (gap < 0.35) o.way.shift();
      const want = Math.atan2(t[0] - o.x, t[1] - o.z); o.a = turnTo(o.a, want, dt * (o.fled ? 9 : 3.2)); speed = o.fled ? w.run : w.walk;
      const [nx, nz] = settle(city, o.x + Math.sin(o.a) * speed * dt, o.z + Math.cos(o.a) * speed * dt);
      // Held up by something it stands and thinks of another way.
      if (Math.hypot(nx - o.x, nz - o.z) < speed * dt * 0.2) o.way = []; o.x = nx; o.z = nz;
    }
    o.gait += ((speed ? 1 : 0) - o.gait) * Math.min(1, dt * 7); o.step += dt * (speed || w.walk * 0.3) * w.pace * (o.fled ? 0.55 : 1) * Math.PI * 2 / w.size * 0.8;
    const p = o.step, g = o.gait, idle = 1 - g;
    if (o.kind === 'hare' || (o.fled && o.kind !== 'hedgehog')) {
      // Leaps: the front legs together, then the hind legs, and the back bends with them.
      const jump = Math.max(0, Math.sin(p)) * g; o.hull.position.y = jump * (o.kind === 'hare' ? 0.2 : 0.12); o.hull.rotation.x = -Math.cos(p) * 0.22 * g - (o.kind === 'hare' && Math.sin(clock * 0.31) > 0.2 ? 0.5 : 0) * idle;
      o.legs.forEach((l, i) => { l.rotation.x = (i < 2 ? -Math.cos(p - 0.6) * 0.95 : Math.cos(p + 0.5) * 1.05) * g + (o.kind === 'hare' && i > 1 ? -o.hull.rotation.x * idle : 0); });
    } else {
      o.legs.forEach((l, i) => { l.rotation.x = Math.sin(p + (i === 0 || i === 3 ? 0 : Math.PI) + (i < 2 ? 0.5 : 0)) * 0.55 * g; });
      o.hull.position.y = Math.abs(Math.sin(p)) * 0.012 * g - o.tuck * 0.045; o.hull.rotation.x = 0;
    }
    // At rest it looks about, sniffs at the ground, or looks at whoever is near.
    const sniff = Math.max(0, Math.sin(clock * 0.47 + 1)) ** 4, see = d < 11 ? Math.max(-1.1, Math.min(1.1, turnTo(0, Math.atan2(me.x - o.x, me.z - o.z) - o.a, 9))) : Math.sin(clock * 0.7) * 0.7;
    o.head.rotation.y += (see * idle * (1 - sniff) - o.head.rotation.y) * Math.min(1, dt * 4); o.head.rotation.x = (sniff * 0.75 * idle + Math.sin(p * 2) * 0.04 * g) - o.hull.rotation.x * 0.8 + o.tuck * 1.1; o.head.position.z = shapes.get(o.kind)!.neck[1] - o.tuck * 0.09;
    o.tail.rotation.set(o.kind === 'cat' ? Math.sin(clock * 0.9) * 0.12 : o.kind === 'fox' ? (g ? 0.12 * Math.sin(p) : 0) - 0.5 * idle + 0.45 * Number(o.fled) : 0, Math.sin(clock * 1.5) * (o.kind === 'hare' ? 0 : 0.25), 0);
    o.all.position.set(o.x, 0.06, o.z); o.all.rotation.y = o.a;
    spot.position.set(o.x, 0.09, o.z); spot.rotation.y = o.a; const k = w.size * (o.kind === 'fox' ? 1 : o.kind === 'cat' ? 0.62 : 0.55); spot.scale.set(k * 0.75, 1, k * 1.45);
  };

  // ---------- the birds ----------
  const body = sum([
    loft([[-0.2, 0.0, 0.035, 0.006], [-0.11, 0.0, 0.022, 0.014], [-0.06, 0, 0.04, 0.038], [0.02, 0, 0.055, 0.055], [0.08, 0.02, 0.038, 0.04], [0.11, 0.035, 0.036, 0.036], [0.14, 0.035, 0.022, 0.022], [0.15, 0.034, 0.004, 0.004]], look.light ? 8 : 12, two('#ffffff', '#fff6e8', -0.3, 0.1)),
    dye(new ConeGeometry(0.012, 0.045, 6).rotateX(Math.PI / 2).translate(0, 0.032, 0.165), '#e8a13a'), ...[-1, 1].map((e) => ball(0.0065, '#0c0a08', e * 0.026, 0.046, 0.128)),
  ]);
  // A wing: narrow, swept back, its hinge at x = 0.
  const wing = (() => { const g = new BufferGeometry(), p = [0, 0, 0.055, 0, 0, -0.06, 0.13, 0.012, 0.06, 0.14, 0.012, -0.05, 0.25, 0.008, 0.02, 0.24, 0.008, -0.055, 0.34, 0, -0.075]; g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(p.length).fill(1).map((_, i) => (i > 11 ? 0.55 : 0.92)), 3)); g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 4, 6, 5]); g.computeVertexNormals(); return g; })();
  const feather = look.solid(null, { roughness: 0.8, side: DoubleSide, envMapIntensity: 0.8 }), some = (g: BufferGeometry) => { const o = new InstancedMesh(g, feather, BIRDS); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.visible = false; scene.add(o); return o; };
  const bodies = some(body), wings = [some(wing), some(wing)], bird = new Object3D(), arm = new Object3D(), tint = new Color(); arm.matrixAutoUpdate = false; bird.rotation.order = 'YXZ';
  interface Bird { x: number; y: number; z: number; a: number; tilt: number; beat: number; /** What it does: it flies along, comes down, stands, goes up. */ on: 'over' | 'down' | 'stand' | 'up'; t: number; tx: number; tz: number; size: number; off: number }
  let flock: Bird[] = [], nextFlock = between(12, 40), heading = 0, midst = { x: 0, z: 0, y: 0 };
  const send = (what: 'over' | 'land', me: Me, now = false) => {
    const n = what === 'over' ? 5 + Math.floor(Math.random() * (BIRDS - 4)) : 3 + Math.floor(Math.random() * 3), over = what === 'over';
    // Across the view of whoever walks here, from one side to the other, or down onto the ground before them.
    heading = me.yaw + (Math.random() < 0.5 ? 1 : -1) * between(1.2, 1.9); const through = ahead(me, over ? between(18, 34) : 8.5, 0), back = now ? 6 : over ? 110 : 45;
    midst = { x: through[0] - Math.sin(heading) * back, z: through[1] - Math.cos(heading) * back, y: over ? between(13, 21) : 14 };
    const kinds = over ? ['#f4f1ea', '#3b3f4a', '#d9dde2'] : ['#8a6a4a', '#5d6f86', '#b5653a'], colour = kinds[Math.floor(Math.random() * kinds.length)];
    flock = Array.from({ length: n }, (_, i) => { const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, [tx, tz] = over ? [0, 0] : settle(city, through[0] + between(-2.2, 2.2), through[1] + between(-2.2, 2.2)); bodies.setColorAt(i, tint.set(colour)); wings.forEach((w) => w.setColorAt(i, tint.set(colour)));
      return { x: midst.x + Math.cos(heading) * row * 1.25 * side - Math.sin(heading) * row * 1.1 + between(-0.4, 0.4), z: midst.z - Math.sin(heading) * row * 1.25 * side - Math.cos(heading) * row * 1.1 + between(-0.4, 0.4), y: midst.y + between(-0.5, 0.5), a: heading, tilt: 0, beat: between(0, 6), on: over ? 'over' : 'down', t: 0, tx, tz, size: over ? 3.1 : 1.05, off: between(0, 6) }; });
    for (const o of [bodies, ...wings]) { o.count = n; o.visible = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  };
  const fly = (clock: number, dt: number, me: Me) => {
    if (!flock.length) { if ((nextFlock -= dt) < 0) send(Math.random() < 0.62 ? 'over' : 'land', me); return; }
    let left = false;
    // One that is startled takes the others along.
    const up = flock.some((b) => (b.on === 'stand' || b.on === 'down') && (Math.hypot(me.x - b.x, me.z - b.z) < 3.4 && b.y < 2 || b.t > 26 && b.on === 'stand'));
    flock.forEach((b, i) => {
      b.t += dt; let flap = 1, folded = false, speed = 8.5, nod = 0;
      if (up && b.on !== 'up') { b.on = 'up'; b.t = -i * 0.08; b.a = Math.atan2(b.x - me.x, b.z - me.z) + b.off * 0.12 - 0.36; }
      if (b.on === 'over') { b.a = heading + Math.sin(clock * 0.35) * 0.12; b.y += Math.sin(clock * 0.8 + b.off) * 0.25 * dt; flap = Math.sin(clock * 0.55 + b.off * 0.4) > 0.25 ? 0.12 : 1; }
      else if (b.on === 'down') { const gap = Math.hypot(b.tx - b.x, b.tz - b.z); b.a = turnTo(b.a, Math.atan2(b.tx - b.x, b.tz - b.z), dt * 5); speed = Math.max(0.7, Math.min(8.5, gap * 1.5)); b.y += (Math.max(0.14, Math.min(14, gap * 0.42)) - b.y) * Math.min(1, dt * 3); if (gap < 0.25) { b.on = 'stand'; b.t = -b.off; b.y = 0.14; } }
      else if (b.on === 'stand') {
        folded = true; speed = 0; const c = (clock * 0.5 + b.off) % 3; nod = c < 1 ? Math.max(0, Math.sin(c * Math.PI * 4)) * 1.0 : 0; b.y = 0.14;
        // A few small hops now and then.
        if (c > 2.4) { const h = (c - 2.4) / 0.6; speed = 0.8; b.y += Math.abs(Math.sin(h * Math.PI * 3)) * 0.07; b.a = turnTo(b.a, b.off * 2.1 + Math.floor(clock * 0.5 / 3) * 1.7, dt * 4); }
      } else { speed = b.t < 0 ? 0 : Math.min(9, 2 + b.t * 5); if (b.t < 0) folded = true; else b.y += dt * Math.min(5, 1.5 + b.t * 4); }
      b.x += Math.sin(b.a) * speed * dt; b.z += Math.cos(b.a) * speed * dt; b.beat += dt * (b.on === 'over' ? 13 : 24) * (flap < 1 ? 0.2 : 1);
      if (b.on === 'over' ? (b.x - me.x) * Math.sin(heading) + (b.z - me.z) * Math.cos(heading) < 130 : b.on !== 'up' || b.t < 9) left = true;
      bird.position.set(b.x, b.y + (folded ? 0 : Math.sin(b.beat) * 0.02), b.z); bird.rotation.set(nod + (b.on === 'up' ? -0.35 : folded ? -0.3 : 0), b.a, 0); bird.scale.setScalar(b.size); bird.updateMatrix(); bodies.setMatrixAt(i, bird.matrix);
      const lift = Math.sin(b.beat) * 0.75 * flap + 0.12;
      wings.forEach((w, s) => { const e = s ? -1 : 1; arm.position.set(e * (folded ? 0.045 : 0.03), 0.02, 0.01); arm.rotation.set(0, folded ? e * 1.45 : 0, folded ? 0 : e * lift); arm.scale.set(e * (folded ? 0.55 : 1), 1, folded ? 0.5 : 1); arm.updateMatrix(); arm.matrix.premultiply(bird.matrix); w.setMatrixAt(i, arm.matrix); });
    });
    for (const o of [bodies, ...wings]) o.instanceMatrix.needsUpdate = true;
    if (!left) { flock = []; for (const o of [bodies, ...wings]) o.visible = false; nextFlock = between(35, 110); }
  };

  let here: Me = { x: 0, z: 0, yaw: 0 };
  return {
    tick(clock, me) { here = me; const dt = before < 0 ? 0 : Math.min(0.1, Math.max(0, clock - before)); before = clock; live(clock, dt, me); fly(clock, dt, me); },
    call(what) { if (what === 'over' || what === 'land') send(what, here, true); else bring(what, here, true); },
    seen: () => (animal ? { kind: animal.kind, x: animal.x, z: animal.z } : null), birds: () => flock.map((b) => [b.x, b.y, b.z]),
  };
}
