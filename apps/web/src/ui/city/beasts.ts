// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, SplineCurve, Sprite, SpriteMaterial, TubeGeometry, Vector2, Vector3, type Material, type Scene, type Texture } from 'three';
import { GROWN, POOL, high, settlePlanet } from '../../lib/city/planet';
import { lathe } from './houses';
import { eyeball, joined, painted } from './planet';
import type { Surfaces } from './surfaces';
import { dice } from './village';
import { loft, type Ring } from './wild';

/**
 * The animals of the other planet. None of them does anybody harm: they look, run away or go their way. NOTHING HERE MAY
 * LOOK LIKE A SPIDER or crawl on many thin legs (the person's rule, 2026-12-29: people are afraid of them). Each device
 * lets its own animals live; they are not the same for two people there.
 *
 *  - Wanderers, as high as a house, calm giants with a long neck and a small garden on their back.
 *  - Hoppers, balls of fur with one eye: curious from afar, gone when somebody comes near.
 *  - Deer whose antlers shine; they graze and lift their heads.
 *  - Lanterns that swim through the air like jellyfish.
 *  - A long back that rises out of the pool and goes down again.
 *  - Eyes in the dark that shut when somebody comes near.
 *  - The Tall One. It stands still while it is looked at and is nearer when one looks again, but never close; it is
 *    gone as soon as somebody walks up to it.
 */
type Me = { x: number; z: number; yaw: number };
const UP = new Vector3(0, 1, 0), WEE = 1e-6;
const turnTo = (from: number, to: number, most: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + Math.max(-most, Math.min(most, d)); };

export function makeBeasts(scene: Scene, look: Surfaces, glow: Texture, skin: Material, mist: <T extends Material>(m: T, adds?: boolean) => T): (clock: number, me: Me) => void {
  const { light } = look, rnd = dice(9), c = new Color(), lamp = mist(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })), wet = mist(look.solid(null, { roughness: 0.05, envMapIntensity: 1.8, emissive: '#241a14' })); if (!light) lamp.color.multiplyScalar(2);
  const fur = mist(look.solid(null, { roughness: 1, side: DoubleSide })), hide = mist(look.solid(null, { roughness: 0.55, envMapIntensity: 1 }));
  const mesh = (g: BufferGeometry, m: Material, into: { add(o: Mesh): unknown }, casts = false) => { const o = new Mesh(g, m); o.castShadow = casts; into.add(o); return o; };
  const plain = (g: BufferGeometry, colour: string, dark = 0) => painted(g, () => c.set(colour).multiplyScalar(1 - dark));
  // A soft dark spot under what moves; the painted shadows of the suns are drawn once and do not move.
  const spot = (r: number) => { const o = mesh(new PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glow, color: '#05020a', transparent: true, opacity: 0.55, depthWrite: false }), scene); return (x: number, z: number, k = 1) => { o.position.set(x, high(x, z) + 0.12, z); o.scale.setScalar(k); o.visible = k > 0.05; }; };

  // Rods between two points: legs.
  const rods = (n: number, g: BufferGeometry, m: Material) => { const o = new InstancedMesh(g, m, n); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; scene.add(o); return o; };
  const m4 = new Matrix4(), q = new Quaternion(), dir = new Vector3(), size = new Vector3();
  const rod = (o: InstancedMesh, i: number, a: Vector3, b: Vector3, thick: number) => { dir.subVectors(b, a); const l = dir.length() || WEE; q.setFromUnitVectors(UP, dir.multiplyScalar(1 / l)); o.setMatrixAt(i, m4.compose(a, q, size.set(thick, l, thick))); };

  const acts: ((clock: number, dt: number, me: Me) => void)[] = [];

  // ---------- wanderers ----------
  // A rope of flesh that grows thinner: necks and tails.
  const taper = (pts: [number, number, number][], from: number, to: number, colour: (u: number, up: number) => Color): BufferGeometry => {
    const curve = new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z))), rings = light ? 14 : 26, sides = light ? 9 : 16, g = new TubeGeometry(curve, rings, 1, sides), p = g.getAttribute('position') as BufferAttribute, mid = new Vector3(), col = new Float32Array(p.count * 3);
    for (let i = 0; i <= rings; i++) { const u = i / rings, r = from + (to - from) * u ** 0.75; curve.getPointAt(u, mid); for (let k = 0; k <= sides; k++) { const v = i * (sides + 1) + k, y = p.getY(v) - mid.y; p.setXYZ(v, mid.x + (p.getX(v) - mid.x) * r, mid.y + y * r, mid.z + (p.getZ(v) - mid.z) * r); colour(u, y).toArray(col, v * 3); } }
    g.setAttribute('color', new BufferAttribute(col, 3)); return g;
  };
  const wanderer = (R: number, cx: number, cz: number, s: number, speed: number, start: number, coat: string, below: string) => {
    const body = new Group(), neck = new Group(), tail = new Group(); scene.add(body); body.scale.setScalar(s); const back = new Color(coat), belly = new Color(below), shade = (up: number) => c.copy(belly).lerp(back, Math.min(1, Math.max(0, up * 0.9 + 0.6)));
    const hull = painted(new SphereGeometry(1, light ? 24 : 40, light ? 16 : 28), (_x, y) => shade(y)), p = hull.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.025 * Math.sin(z * 8 + x * 3) + 0.02 * Math.sin(x * 12); p.setXYZ(i, x * 1.75 * n, y * (y > 0 ? 1.75 : 1.45) * n, z * 3.2); } hull.computeVertexNormals(); mesh(hull, skin, body);
    // A small garden grows on its back, and lights run along its sides.
    const caps: BufferGeometry[] = [], lights: BufferGeometry[] = [];
    for (const [x, z, h] of [[0.1, 1.2, 1], [-0.5, 0.2, 1.5], [0.55, -0.4, 0.8], [0, -1.3, 1.25], [-0.45, -1.9, 0.7]]) { const y = 1.75 * Math.sqrt(Math.max(0, 1 - (x / 1.75) ** 2 - (z / 3.2) ** 2)) - 0.1; caps.push(plain(new CylinderGeometry(0.07 * h, 0.11 * h, 0.9 * h, 8).translate(x, y + 0.45 * h, z), '#d9c4d8'), plain(new SphereGeometry(0.46 * h, 16, 8, 0, 6.284, 0, 1.45).scale(1, 0.72, 1).translate(x, y + 0.82 * h, z), '#c24a80')); for (let k = 0; k < 4; k++) lights.push(plain(new SphereGeometry(0.05 * h, 7, 5).translate(x + Math.sin(k * 1.7 + z) * 0.27 * h, y + 1.08 * h, z + Math.cos(k * 1.7 + z) * 0.27 * h), '#ffe9a8')); }
    for (let i = 0; i < 14; i++) { const side = i % 2 ? 1 : -1, z = 2.2 - Math.floor(i / 2) * 0.72, y = 0.35 + 0.18 * Math.sin(i); lights.push(plain(new SphereGeometry(0.09 + (i % 3) * 0.03, 9, 7).translate(side * 1.72 * Math.sqrt(1 - (z / 3.2) ** 2 - (y / 1.75) ** 2), y, z), '#7fe9ff')); }
    mesh(joined(caps), skin, body); mesh(joined(lights), lamp, body);
    neck.position.set(0, 0.45, 2.5); tail.position.set(0, 0.2, -2.7); body.add(neck, tail);
    const head = painted(new SphereGeometry(1, 22, 16).scale(0.56, 0.5, 0.92), (_x, y) => shade(y * 1.6)).translate(0, 5.3, 3.75), feelers = [-1, 1].map((k) => plain(new TubeGeometry(new CatmullRomCurve3([new Vector3(k * 0.2, 5.65, 3.6), new Vector3(k * 0.34, 6.3, 3.5), new Vector3(k * 0.5, 6.65, 3.85)]), 8, 0.045, 5), coat));
    mesh(joined([taper([[0, -0.5, -0.6], [0, 0.7, 0.9], [0, 2.7, 1.8], [0, 4.5, 2.5], [0, 5.25, 3.4]], 1.15, 0.42, (_u, up) => shade(up)), head, ...feelers]), skin, neck);
    // Calm eyes, half shut, and two small lamps on its feelers.
    mesh(joined([-1, 1].flatMap((k) => [plain(new SphereGeometry(0.13, 12, 9).translate(k * 0.45, 5.42, 4.05), '#ffcf6a'), plain(new SphereGeometry(0.15, 10, 8).translate(k * 0.5, 6.72, 3.9), '#ff9ad8')])), lamp, neck);
    mesh(taper([[0, 0, 0.5], [0, -0.35, -1.6], [0, -1.5, -3.6], [0, -1.9, -5.8]], 1.05, 0.07, (_u, up) => shade(up)), skin, tail);
    // Four legs like pillars.
    const upper = painted(lathe([[0.001, 0.35], [0.5, 0.3], [0.72, -0.2], [0.6, -1.2], [0.47, -2.1], [0.001, -2.25]], light ? 12 : 18), (_x, y) => c.copy(belly).lerp(back, 0.8 + y * 0.12)), lower = joined([painted(lathe([[0.001, 0.25], [0.46, 0.1], [0.45, -0.7], [0.5, -1.5], [0.66, -1.86], [0.66, -2], [0.001, -2]], light ? 12 : 18), (_x, y) => c.copy(belly).lerp(back, 0.55 + y * 0.12)), ...[-1, 0, 1].map((k) => plain(new SphereGeometry(0.17, 8, 6).scale(1, 0.75, 1).translate(k * 0.3, -1.88, 0.56 - Math.abs(k) * 0.1), '#e8d6e4'))]);
    const legs = [0, 1, 2, 3].map((k) => { const hip = new Group(), knee = new Group(); hip.position.set(k % 2 ? 1.05 : -1.05, -0.9, k < 2 ? 1.75 : -1.75); knee.position.y = -2.05; mesh(upper, skin, hip); mesh(lower, skin, knee); hip.add(knee); body.add(hip); return { hip, knee, shift: [0.25, 0.75, 0, 0.5][k] }; }), under = spot(4.6 * s), STEP = 4.4 * s;
    acts.push((clock) => {
      const d = clock * speed, a = start + d / R, x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R, f = a + (speed > 0 ? Math.PI / 2 : -Math.PI / 2), u = Math.abs(d) / STEP, y = high(x, z);
      body.position.set(x, y + (4.92 + 0.07 * Math.sin(u * Math.PI * 4)) * s, z); body.rotation.set(0, f, Math.sin(u * Math.PI * 2) * 0.025);
      // Three feet carry while the fourth is lifted and set down ahead.
      for (const l of legs) { const t = (u + l.shift) % 1, w = t < 0.75 ? 0 : (t - 0.75) / 0.25, ease = w * w * (3 - 2 * w), at = t < 0.75 ? 0.36 - t / 0.75 * 0.72 : -0.36 + ease * 0.72, lift = Math.sin(w * Math.PI); l.hip.rotation.x = -at - lift * 0.22; l.knee.rotation.x = lift * 0.62; }
      neck.rotation.set(0.1 + Math.sin(clock * 0.31 + start) * 0.14, Math.sin(clock * 0.19 + start * 2) * 0.32, 0); tail.rotation.set(Math.sin(clock * 0.4) * 0.05, Math.sin(clock * 0.47 + start) * 0.24, 0); under(x, z);
    });
  };
  wanderer(42, 4, -22, 1, 1.15, 2.45, '#5c6fa8', '#e0b2c4'); wanderer(66, 0, 0, 1.4, -1.35, 0.6, '#7d5a9a', '#d8c0a8');

  // ---------- hoppers ----------
  {
    const ball = (coat: string, tip: string) => {
      const l: BufferGeometry[] = [plain(new SphereGeometry(0.44, 18, 14), coat, 0.45)], n = light ? 170 : 560, a = new Color(coat), b = new Color(tip), v = new Vector3();
      for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), w = i * 2.39996; v.set(Math.sin(w) * r, y, Math.cos(w) * r); if (v.z > 0.72 && Math.abs(v.y - 0.12) < 0.5) continue; const h = 0.2 + rnd() * 0.12, g = new ConeGeometry(0.036, h, 3, 1, true).translate(0, h / 2, 0); painted(g, (_x, gy) => c.copy(a).lerp(b, gy / h)); g.applyQuaternion(q.setFromUnitVectors(UP, v.clone().add(new Vector3((rnd() - 0.5) * 0.5, -0.45, -0.3)).normalize())).translate(v.x * 0.42, v.y * 0.42, v.z * 0.42); l.push(g); }
      // Ears like a hare's, that hang a little.
      for (const s of [-1, 1]) { const ear = new SphereGeometry(1, 10, 8).scale(0.085, 0.36, 0.035).translate(0, 0.34, 0); painted(ear, (_x, y) => c.copy(a).lerp(b, y * 1.2)); l.push(ear.rotateX(-0.35).rotateZ(s * -0.5).translate(s * 0.2, 0.34, -0.06)); l.push(plain(new CapsuleGeometry(0.085, 0.26, 4, 8).rotateX(Math.PI / 2).translate(s * 0.2, -0.44, 0.1), coat, 0.5)); }
      return joined(l);
    };
    const coats = [ball('#7d3f8a', '#ff9ad8'), ball('#23606e', '#a4fff0'), ball('#8a4a28', '#ffd48a')], eye = eyeball('#58f0b8', '#f6ead6', light ? 16 : 24).scale(0.27, 0.27, 0.2);
    for (let i = 0; i < (light ? 7 : 10); i++) {
      const g = new Group(); scene.add(g); mesh(coats[i % 3], fur, g); const o = mesh(eye, wet, g); o.position.set(0, 0.09, 0.33); const lid = mesh(plain(new SphereGeometry(1, 14, 8, 0, 6.284, 0, Math.PI / 2).scale(0.29, 0.29, 0.23), ['#6a3474', '#1c4f5b', '#74401f'][i % 3]), fur, g); lid.position.copy(o.position); const under = spot(0.75);
      const s = 0.75 + rnd() * 0.6, a = rnd() * 6.28, d = 12 + rnd() * 30; let [x, z] = settlePlanet(Math.sin(a) * d, -Math.abs(Math.cos(a) * d)), face = rnd() * 6, hop = 1, wait = rnd() * 3, far = 1.5, blink = rnd() * 4; g.scale.setScalar(s);
      acts.push((clock, dt, me) => {
        const mx = me.x - x, mz = me.z - z, near = Math.hypot(mx, mz), afraid = near < 6;
        if (hop >= 1) { wait -= dt * (afraid ? 9 : 1); const to = near < 24 && !afraid ? Math.atan2(mx, mz) : face; if (!afraid) face = turnTo(face, to, dt * 3); if (wait <= 0) { hop = 0; far = afraid ? 3.4 : 1.6; wait = afraid ? 0.02 : 1.2 + rnd() * 4; face = afraid ? Math.atan2(-mx, -mz) + (rnd() - 0.5) * 0.9 : near > 13 && near < 34 ? Math.atan2(mx, mz) + (rnd() - 0.5) : near < 13 ? face + 1.5 + rnd() : rnd() * 6.28; } }
        else { hop = Math.min(1, hop + dt * (afraid ? 2.6 : 1.9)); [x, z] = settlePlanet(x + Math.sin(face) * far * dt * 2.1, z + Math.cos(face) * far * dt * 2.1); }
        const up = hop < 1 ? Math.sin(hop * Math.PI) : 0, sit = hop < 1 ? 1 + up * 0.14 : 1 + Math.sin(clock * 2.6 + i) * 0.025; g.position.set(x, high(x, z) + 0.5 * s * sit + up * far * 0.42, z); g.rotation.y = face; g.rotation.x = hop < 1 ? (hop - 0.5) * 0.7 : 0; g.scale.set(s * (2 - sit), s * sit, s * (2 - sit)); under(x, z, s * (1 - up * 0.45));
        blink -= dt; if (blink < 0) blink = 2 + rnd() * 5; const shut = blink < 0.16 ? 1 : 0; lid.rotation.x = -1.15 + shut * 2.2;
      });
    }
  }

  // ---------- deer ----------
  {
    const coat = new Color('#7d6fa0'), low = new Color('#e2c8dc'), dark = new Color('#3b2f58'), S = light ? 12 : 26;
    // Darker along the back, pale below, with faint bands across the flanks.
    const fell = (bands: number) => (u: number, up: number, k: Color) => { k.copy(low).lerp(coat, Math.min(1, Math.max(0, up * 1.5 + 0.95))).lerp(dark, Math.max(0, up - 0.55) * 1.5 + (bands ? Math.max(0, Math.sin(u * bands)) ** 4 * 0.4 * Math.max(0, 1 - Math.abs(up - 0.25) * 1.3) : 0)); };
    const marks = Array.from({ length: 14 }, (_, i) => { const s = i % 2 ? 1 : -1, z = 0.7 - Math.floor(i / 2) * 0.24; return plain(new SphereGeometry(0.028 + (i % 3) * 0.01, 9, 7).translate(s * 0.225, 0.19 + (i % 3) * 0.02, z), '#7fe9ff'); });
    const tail = loft([[-0.98, 0.12, 0.05, 0.05], [-1.08, 0.06, 0.07, 0.06], [-1.18, -0.08, 0.06, 0.05], [-1.21, -0.24, 0.004, 0.004]], 10, (_u, _v, k) => { k.copy(low); });
    const body = joined([loft([[-1.03, 0.1, 0.02, 0.02], [-0.99, 0.08, 0.15, 0.17], [-0.8, 0.05, 0.245, 0.31], [-0.45, 0.01, 0.235, 0.29], [-0.05, -0.04, 0.265, 0.33], [0.35, -0.03, 0.26, 0.37], [0.66, 0.05, 0.215, 0.35], [0.9, 0.18, 0.15, 0.25], [1.05, 0.32, 0.1, 0.16]], S, fell(46)), tail]), shines = joined(marks);
    const neck = joined([loft([[-0.22, -0.2, 0.13, 0.22], [-0.02, 0.06, 0.135, 0.2], [0.12, 0.4, 0.105, 0.14], [0.24, 0.76, 0.085, 0.11], [0.33, 1.02, 0.08, 0.095], [0.42, 1.14, 0.05, 0.055]], S, fell(0)),
      loft([[0.29, 1.13, 0.02, 0.02], [0.34, 1.155, 0.09, 0.1], [0.48, 1.165, 0.108, 0.115], [0.62, 1.115, 0.08, 0.088], [0.8, 1.035, 0.056, 0.06], [0.92, 0.985, 0.052, 0.05], [0.97, 0.965, 0.01, 0.01]], S, fell(0)), plain(new SphereGeometry(0.036, 10, 8).scale(1.2, 0.8, 0.7).translate(0, 1.0, 0.95), '#17121f'),
      ...[-1, 1].flatMap((s) => [plain(new SphereGeometry(1, 12, 10).scale(0.045, 0.17, 0.02).translate(0, 0.15, 0).rotateZ(s * -1.05).translate(s * 0.07, 1.2, 0.36), '#6a5c8c'), plain(new SphereGeometry(1, 10, 8).scale(0.028, 0.13, 0.012).translate(0, 0.15, 0.014).rotateZ(s * -1.05).translate(s * 0.07, 1.2, 0.36), '#e2b6c8')])]);
    const crown = (() => { const l: BufferGeometry[] = []; for (const s of [-1, 1]) { const curve = new CatmullRomCurve3([new Vector3(s * 0.07, 1.24, 0.5), new Vector3(s * 0.28, 1.6, 0.3), new Vector3(s * 0.52, 1.95, 0.34), new Vector3(s * 0.5, 2.35, 0.52)]); l.push(new TubeGeometry(curve, 12, 0.026, 5)); for (const [u, a] of [[0.35, 0.5], [0.55, -0.4], [0.75, 0.55]]) { const p = curve.getPointAt(u); l.push(new TubeGeometry(new CatmullRomCurve3([p, p.clone().add(new Vector3(s * 0.13, 0.16, a * 0.35)), p.clone().add(new Vector3(s * 0.12, 0.38, a * 0.6))]), 6, 0.018, 4)); } } for (const s of [-1, 1]) l.push(new SphereGeometry(0.026, 10, 8).translate(s * 0.092, 1.185, 0.54)); return joined(l.map((g) => painted(g, (_x, y) => c.set('#2fbfa8').lerp(new Color('#e8fff2'), Math.min(1, Math.max(0, y - 1.35)))))); })();
    const shank = (rings: Ring[]) => joined([loft(rings, light ? 8 : 16, (u, _v, k) => { k.copy(coat).lerp(dark, Math.min(1, Math.max(0, (u - 0.45) * 2.4))); }), plain(new CylinderGeometry(0.036, 0.052, 0.1, 10).translate(0, -1.23, 0.02), '#17121f')]);
    const fore = shank([[0, 0.26, 0.01, 0.02], [0, 0.16, 0.075, 0.13], [0.01, -0.06, 0.095, 0.17], [0.02, -0.34, 0.066, 0.1], [0, -0.62, 0.046, 0.055], [-0.01, -0.68, 0.04, 0.046], [-0.01, -0.92, 0.028, 0.034], [0, -1.12, 0.034, 0.042], [0.02, -1.2, 0.036, 0.042]]);
    const hind = shank([[0, 0.28, 0.01, 0.02], [-0.02, 0.16, 0.09, 0.18], [0.02, -0.08, 0.115, 0.21], [0.05, -0.32, 0.075, 0.12], [-0.06, -0.54, 0.046, 0.062], [-0.11, -0.64, 0.04, 0.05], [-0.07, -0.9, 0.029, 0.036], [-0.02, -1.12, 0.034, 0.042], [0.02, -1.2, 0.036, 0.042]]);
    for (let i = 0; i < 4; i++) {
      const g = new Group(), h = new Group(); scene.add(g); mesh(body, hide, g); mesh(shines, lamp, g); h.position.set(0, 0.16, 0.92); g.add(h); mesh(neck, hide, h); mesh(crown, lamp, h); const legs = [0, 1, 2, 3].map((k) => { const o = mesh(k < 2 ? fore : hind, hide, g); o.position.set(k % 2 ? 0.13 : -0.13, -0.12, 0.66 - Math.floor(k / 2) * 1.32); return o; }), under = spot(1.5);
      const s = 1 + rnd() * 0.35, a = -0.9 + i * 0.75, d = 17 + i * 6; let [x, z] = settlePlanet(Math.sin(a) * d, -Math.cos(a) * d), face = rnd() * 6, goal = face, pace = 0, step = 0, rest = 2 + rnd() * 6, bow = 1; g.scale.setScalar(s);
      acts.push((clock, dt, me) => {
        const near = Math.hypot(me.x - x, me.z - z), flees = near < 7.5, seen = near < 17; rest -= dt;
        if (flees) { goal = Math.atan2(x - me.x, z - me.z); rest = 2; } else if (rest < 0) { rest = 4 + rnd() * 9; goal = rnd() * 6.28; }
        const want = flees ? 4.6 : !seen && rest > 6 ? 0.9 : 0; pace += (want - pace) * Math.min(1, dt * 2.5); if (pace > 0.05) { face = turnTo(face, goal, dt * (flees ? 3.5 : 1)); const nx = x + Math.sin(face) * pace * dt, nz = z + Math.cos(face) * pace * dt, [tx, tz] = settlePlanet(nx, nz); if (Math.hypot(tx - nx, tz - nz) > 0.01) goal += dt * 2; x = tx; z = tz; step += pace * dt * 2.1; }
        const head = seen ? -0.05 : pace > 0.3 ? 0.35 : 1.75; bow += (head - bow) * Math.min(1, dt * 2.2); h.rotation.x = bow + Math.sin(clock * 1.3 + i) * 0.03; const look2 = seen && !flees ? turnTo(0, Math.atan2(me.x - x, me.z - z) - face, 1.1) : 0; h.rotation.y += (look2 - h.rotation.y) * Math.min(1, dt * 3);
        const swing = Math.min(1, pace / 1.2) * 0.5; legs.forEach((o, k) => { o.rotation.x = Math.sin(step * 2 + (k % 2) * Math.PI + Math.floor(k / 2) * 1.7) * swing; }); g.position.set(x, high(x, z) + 1.38 * s + Math.abs(Math.sin(step * 2)) * 0.05 * Math.min(1, pace), z); g.rotation.y = face; under(x, z, s);
      });
    }
  }

  // ---------- lanterns that swim in the air ----------
  {
    const dome = new SplineCurve([[0.001, 0.62], [0.32, 0.57], [0.62, 0.38], [0.82, 0.06], [0.86, -0.2], [0.8, -0.3], [0.74, -0.18], [0.5, 0.18], [0.001, 0.36]].map(([r, y]) => new Vector2(r, y))).getPoints(light ? 16 : 40).map((o): [number, number] => [Math.max(0.001, o.x), o.y]), bell = painted(lathe(dome, light ? 20 : 48), (_x, y) => c.set('#3a5fd0').lerp(new Color('#ff9df0'), Math.max(0, 0.5 - y)).multiplyScalar(0.8)), film = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
    const ribbon = (w: number, l: number, colour: string) => { const g = new PlaneGeometry(w, l, 1, 12).translate(0, -l / 2, 0), p = g.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / l; p.setXYZ(i, p.getX(i) * (1 + y * 0.85) + Math.sin(y * 9) * 0.1 * -y, p.getY(i), Math.cos(y * 7) * 0.12 * -y); } return painted(g, (_x, y) => c.set(colour).multiplyScalar(1 + y / l * 0.9)); };
    const inner = joined([0, 1, 2, 3].map((i) => ribbon(0.3, 1.9, '#ffb0ea').translate(0.12, 0.2, 0).rotateY(i * Math.PI / 2))), outer = joined(Array.from({ length: 12 }, (_, i) => ribbon(0.05, 2.6 + (i % 4) * 0.7, '#7fd4ff').translate(0.76, -0.2, 0).rotateY(i * Math.PI / 6)));
    for (let i = 0; i < (light ? 6 : 9); i++) {
      const g = new Group(), t = new Group(), r = 9 + i * 6.5, h = 4.2 + (i * 37 % 7) * 1.25, s = 0.7 + (i * 53 % 5) * 0.28, w = (i % 2 ? 1 : -1) * (0.035 + 0.01 * (i % 3)); scene.add(g); const b = mesh(bell, film, g); mesh(inner, film, t); mesh(outer, film, t); g.add(t); const halo = new Sprite(new SpriteMaterial({ map: glow, color: '#a98bff', transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false })); halo.scale.setScalar(4.2); g.add(halo); g.scale.setScalar(s);
      acts.push((clock) => { const a = i * 2.1 + clock * w, x = Math.sin(a) * r + Math.sin(clock * 0.11 + i) * 4, z = -14 + Math.cos(a) * r, beat = Math.sin(clock * 1.5 + i * 1.7); g.position.set(x, high(x, z) + h + beat * 0.28 + Math.sin(clock * 0.23 + i) * 1.1, z); b.scale.set(1 + beat * 0.1, 1 - beat * 0.13, 1 + beat * 0.1); t.scale.y = 1 + beat * 0.09; t.rotation.set(Math.sin(clock * 0.7 + i) * 0.13, clock * 0.1, Math.cos(clock * 0.6 + i) * 0.13); });
    }
  }

  // ---------- the long back in the pool ----------
  {
    const N = 34, ring = painted(new SphereGeometry(1, light ? 12 : 18, light ? 8 : 12), (_x, y, z) => c.set('#3f8f92').lerp(new Color('#c07a6a'), Math.max(0, -y)).multiplyScalar(0.8 + 0.25 * Math.sin(z * 5))), fins = rods(N, joined([plain(new ConeGeometry(0.3, 1.1, 5).scale(0.25, 1, 1).translate(0, 1.25, 0), '#ff8a5a')]), lamp), o = rods(N, ring, skin), at = new Vector3(), ahead = new Vector3();
    const way = (v: Vector3, t: number) => { const a = t * 0.42, r = POOL.r * 0.56; v.set(POOL.x + Math.sin(a) * r, -0.9 + Math.sin(t * 1.35) * 2.5 + Math.sin(t * 0.37) * 1.1 - 0.5, POOL.z + Math.cos(a) * r); };
    acts.push((clock) => { for (let i = 0; i < N; i++) { const t = clock * 0.55 - i * 0.105; way(at, t); way(ahead, t + 0.05); dir.subVectors(ahead, at).normalize(); q.setFromUnitVectors(new Vector3(0, 0, 1), dir); const k = i === 0 ? 0.62 : (0.75 - 0.6 * (i / N) ** 1.6) * (i < 3 ? 0.9 : 1); o.setMatrixAt(i, m4.compose(at, q, size.set(k, k, k * 1.25))); fins.setMatrixAt(i, m4.compose(at, q, size.setScalar(i > 1 && i % 2 ? k : 0.0001))); } o.instanceMatrix.needsUpdate = fins.instanceMatrix.needsUpdate = true; });
  }

  // ---------- eyes in the dark ----------
  {
    const homes = GROWN.filter((g) => g.kind === 'tree' && Math.hypot(g.x, g.z) > 24).slice(0, 14), pair = joined([-1, 1].map((s) => plain(new SphereGeometry(0.075, 10, 8).scale(1.25, 0.8, 0.5).rotateZ(s * 0.35).translate(s * 0.17, 0, 0), '#ffffff'))), o = rods(homes.length, pair, new MeshBasicMaterial({ color: '#ff5a3c', toneMapped: false, fog: false })), open = homes.map(() => 0), at = new Vector3();
    acts.push((clock, dt, me) => { homes.forEach((t, i) => { const d = Math.hypot(me.x - t.x, me.z - t.z), a = Math.atan2(me.x - t.x, me.z - t.z), awake = d > 15 && d < 60 && Math.sin(clock * 0.13 + i * 2.2) > -0.35, b = (clock * 0.17 + i * 0.31) % 1; open[i] += ((awake && b > 0.03 ? 1 : 0) - open[i]) * Math.min(1, dt * 9); const x = t.x + Math.sin(a + 0.5) * (t.r + 0.5), z = t.z + Math.cos(a + 0.5) * (t.r + 0.5); at.set(x, high(x, z) + 0.9 + (i % 4) * 0.55, z); q.setFromAxisAngle(UP, a); o.setMatrixAt(i, m4.compose(at, q, size.set(1.25, Math.max(0.0001, open[i] * 1.25), 1.25))); }); o.instanceMatrix.needsUpdate = true; });
  }

  // ---------- the Tall One ----------
  {
    const g = new Group(); scene.add(g); const black = look.solid(null, { roughness: 1, envMapIntensity: 0.25, side: DoubleSide });
    const robe = painted(lathe([[0.62, 0], [0.5, 0.25], [0.4, 0.9], [0.33, 1.7], [0.3, 2.35], [0.36, 2.75], [0.3, 2.95], [0.13, 3.05], [0.14, 3.15], [0.2, 3.32], [0.19, 3.55], [0.1, 3.72], [0.001, 3.76]], 26), (_x, y) => c.set('#0d0914').lerp(new Color('#2a1c33'), Math.max(0, 1 - y) * 0.6)), p = robe.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = y < 2.6 ? 1 + 0.13 * Math.sin(a * 9 + y * 1.3) * (1 - y / 3.4) : 1; p.setXYZ(i, x * k, y + (y < 0.1 ? 0.12 * Math.sin(a * 7) : 0), z * k); } robe.computeVertexNormals();
    const arms = [-1, 1].flatMap((s) => [new TubeGeometry(new CatmullRomCurve3([new Vector3(s * 0.3, 2.72, 0), new Vector3(s * 0.52, 2.1, 0.05), new Vector3(s * 0.5, 1.3, 0.16), new Vector3(s * 0.46, 0.75, 0.24)]), 12, 0.055, 6), ...[0, 1, 2, 3].map((f) => new ConeGeometry(0.02, 0.42, 4).rotateX(Math.PI - 0.15).translate(s * 0.46 + (f - 1.5) * 0.045, 0.56, 0.27))]).map((a) => plain(a, '#0f0b16')), horns = [-1, 1].map((s) => plain(new TubeGeometry(new CatmullRomCurve3([new Vector3(s * 0.12, 3.6, 0), new Vector3(s * 0.34, 3.86, -0.05), new Vector3(s * 0.36, 4.3, 0.04)]), 8, 0.032, 5), '#0f0b16'));
    mesh(joined([robe, ...arms, ...horns]), black, g); const eyes = mesh(joined([-1, 1].map((s) => plain(new SphereGeometry(0.034, 10, 8).scale(1, 1.25, 0.6).translate(s * 0.075, 3.44, 0.185), '#ffffff'))), new MeshBasicMaterial({ color: '#dff6ff', toneMapped: false, fog: false }), g); const under = spot(1.4);
    let x = 0, z = 0, here = 0, wait = 14, still = 0; g.visible = false;
    acts.push((_clock, dt, me) => {
      const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz), fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), seen = (dx * fx + dz * fz) / (d || 1) > 0.62;
      if (!here) { g.visible = false; under(0, 0, 0); wait -= dt; if (wait > 0) return; const a = me.yaw + Math.PI + (rnd() - 0.5) * 1.6, r = 34; [x, z] = settlePlanet(me.x - Math.sin(a) * r, me.z - Math.cos(a) * r); if (Math.hypot(x - me.x, z - me.z) < 22 || Math.hypot(x, z) < 16) { wait = 1; return; } here = 1; still = 0; return; }
      // Looked at, it stands. Not looked at, it comes, but no nearer than this.
      if (seen) still += dt; else if (d > 13) { const v = Math.min(5.2 * dt, d - 13); [x, z] = settlePlanet(x - dx / d * v, z - dz / d * v); }
      if (d < 9.5 || still > 26 || d > 70) { here = 0; wait = 18 + rnd() * 25; return; }
      g.visible = true; g.position.set(x, high(x, z) - 0.05, z); g.rotation.y = Math.atan2(me.x - x, me.z - z); eyes.visible = rnd() > 0.012; under(x, z, 1);
    });
  }

  let was = 0;
  return (clock, me) => { const dt = Math.min(0.12, Math.max(0.001, clock - was)); was = clock; for (const act of acts) act(clock, dt, me); };
}
