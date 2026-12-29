// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Sprite, SpriteMaterial, TubeGeometry, Vector3, type Material, type Scene, type Texture } from 'three';
import { GROWN, POOL, high, settlePlanet } from '../../lib/city/planet';
import { lathe } from './houses';
import { eyeball, joined, painted } from './planet';
import type { Surfaces } from './surfaces';
import { dice } from './village';

/**
 * The animals of the other planet. None of them does anybody harm: they look, run away or go their way. Each device
 * lets its own animals live; they are not the same for two people there.
 *
 *  - Striders, as high as a tower, that step over everything on six thin legs.
 *  - Hoppers, balls of fur with one eye: curious from afar, gone when somebody comes near.
 *  - Six-legged deer whose antlers shine; they graze and lift their heads.
 *  - Lanterns that swim through the air like jellyfish.
 *  - A long back that rises out of the pool and goes down again.
 *  - Eyes in the dark that shut when somebody comes near.
 *  - The Tall One. It stands still while it is looked at and is nearer when one looks again, but never close; it is
 *    gone as soon as somebody walks up to it.
 */
type Me = { x: number; z: number; yaw: number };
const UP = new Vector3(0, 1, 0), WEE = 1e-6;
const turnTo = (from: number, to: number, most: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + Math.max(-most, Math.min(most, d)); };

export function makeBeasts(scene: Scene, look: Surfaces, glow: Texture, skin: Material): (clock: number, me: Me) => void {
  const { light } = look, rnd = dice(9), c = new Color(), lamp = new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), wet = look.solid(null, { roughness: 0.1, envMapIntensity: 1.6, emissive: '#241a14' });
  const fur = look.solid(null, { roughness: 1, side: DoubleSide }), hide = look.solid('grass', { map: look.grey('grass'), roughness: 0.75, envMapIntensity: 1.1 });
  const mesh = (g: BufferGeometry, m: Material, into: { add(o: Mesh): unknown }, casts = false) => { const o = new Mesh(g, m); o.castShadow = casts; into.add(o); return o; };
  const plain = (g: BufferGeometry, colour: string, dark = 0) => painted(g, () => c.set(colour).multiplyScalar(1 - dark));
  // A soft dark spot under what moves; the painted shadows of the suns are drawn once and do not move.
  const spot = (r: number) => { const o = mesh(new PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glow, color: '#05020a', transparent: true, opacity: 0.55, depthWrite: false }), scene); return (x: number, z: number, k = 1) => { o.position.set(x, high(x, z) + 0.12, z); o.scale.setScalar(k); o.visible = k > 0.05; }; };

  // Rods between two points: legs.
  const rods = (n: number, g: BufferGeometry, m: Material) => { const o = new InstancedMesh(g, m, n); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; scene.add(o); return o; };
  const m4 = new Matrix4(), q = new Quaternion(), dir = new Vector3(), size = new Vector3();
  const rod = (o: InstancedMesh, i: number, a: Vector3, b: Vector3, thick: number) => { dir.subVectors(b, a); const l = dir.length() || WEE; q.setFromUnitVectors(UP, dir.multiplyScalar(1 / l)); o.setMatrixAt(i, m4.compose(a, q, size.set(thick, l, thick))); };

  const acts: ((clock: number, dt: number, me: Me) => void)[] = [];

  // ---------- striders ----------
  const strider = (R: number, cx: number, cz: number, H: number, speed: number, start: number) => {
    const s = H / 12, body = new Group(); scene.add(body); const back = new Color('#6a5088'), belly = new Color('#c98aa6');
    const hull = painted(new SphereGeometry(1, 30, 22), (_x, y) => c.copy(belly).lerp(back, Math.min(1, Math.max(0, y + 0.55)))), p = hull.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.05 * Math.sin(z * 9) + 0.04 * Math.sin(x * 11 + z * 4); p.setXYZ(i, x * 1.35 * n * (1 - z * 0.12), y * (y > 0 ? 0.95 : 0.7) * n, z * 2.3); } hull.computeVertexNormals(); mesh(hull, skin, body);
    // Plates along the back, a bunch of eyes in front, threads with lights under it.
    const spines = []; for (let i = 0; i < 9; i++) spines.push(plain(new ConeGeometry(0.16, 1.1 - Math.abs(i - 4) * 0.13, 6).rotateX(-0.5).translate(0, 1.2 - Math.abs(i - 4) * 0.075, 1.7 - i * 0.44), '#4b3a63')); mesh(joined(spines), hide, body);
    const lights = []; for (const [x, y, r] of [[0, 0.1, 0.24], [0.42, 0.24, 0.16], [-0.42, 0.24, 0.16], [0.26, -0.24, 0.11], [-0.26, -0.24, 0.11], [0.7, 0, 0.09], [-0.7, 0, 0.09]]) lights.push(plain(new SphereGeometry(r, 12, 9).translate(x, y, 2.18 - Math.abs(x) * 0.42), '#ffcf5a'));
    const threads = [], ends: [number, number, number][] = []; for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.25 + (i % 5) * 0.18, x = Math.sin(a) * r, z = Math.cos(a) * r * 1.8, l = 1.6 + rnd() * 3.4; threads.push(plain(new CylinderGeometry(0.018, 0.03, l, 4).translate(x, -0.5 - l / 2, z), '#7a4c66')); ends.push([x, -0.5 - l, z]); } mesh(joined(threads), hide, body);
    mesh(joined([...lights, ...ends.map(([x, y, z]) => plain(new SphereGeometry(0.1, 8, 6).scale(1, 1.6, 1).translate(x, y, z), '#ff6fb8'))]), lamp, body); body.scale.setScalar(s * 1.15);
    const leg = rods(12, painted(new CylinderGeometry(0.62, 1, 1, light ? 6 : 9).translate(0, 0.5, 0), () => c.set('#7d6296')), hide), joint = rods(12, painted(new SphereGeometry(1, 10, 8), () => c.set('#a9789e')), hide);
    const stride = H * 0.62, hip = new Vector3(), knee = new Vector3(), foot = new Vector3(), next = new Vector3();
    const at = (d: number): [number, number, number] => { const a = start + d / R; return [cx + Math.sin(a) * R, cz + Math.cos(a) * R, a + Math.PI / 2]; };
    const plant = (v: Vector3, k: number, i: number) => { const [x, z, f] = at((k + 0.62) * stride), side = i % 2 ? 1 : -1, along = (Math.floor(i / 2) - 1) * H * 0.42, wide = side * H * (0.36 + (Math.floor(i / 2) === 1 ? 0.1 : 0)); v.set(x + Math.sin(f) * along + Math.cos(f) * wide, 0, z + Math.cos(f) * along - Math.sin(f) * wide); v.y = high(v.x, v.z); };
    acts.push((clock) => {
      const d = clock * speed, [x, z, f] = at(d), bob = Math.sin(d / stride * Math.PI * 4) * 0.02 * H, y = high(x, z) * 0.5 + H * 0.86 + bob; body.position.set(x, y, z); body.rotation.set(Math.sin(clock * 0.5) * 0.04, f, Math.sin(d / stride * Math.PI * 2) * 0.05);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, along = (Math.floor(i / 2) - 1), u = d / stride + ((i + Math.floor(i / 2)) % 2) * 0.5 + Math.floor(i / 2) * 0.08, shift = ((i + Math.floor(i / 2)) % 2) * 0.5 + Math.floor(i / 2) * 0.08, k = Math.floor(u), t = u - k; plant(foot, k - shift, i);
        if (t > 0.64) { const w = (t - 0.64) / 0.36, e = w * w * (3 - 2 * w); plant(next, k + 1 - shift, i); foot.lerp(next, e); foot.y += Math.sin(w * Math.PI) * H * 0.2; }
        const ox = side * 1.1 * s, oz = along * 1.35 * s; hip.set(x + Math.sin(f) * oz + Math.cos(f) * ox, y - 0.1 * s, z + Math.cos(f) * oz - Math.sin(f) * ox);
        knee.lerpVectors(hip, foot, 0.42); knee.x += (foot.x - hip.x) * 0.22; knee.z += (foot.z - hip.z) * 0.22; knee.y = y + H * 0.2 + (foot.y - high(foot.x, foot.z)) * 0.6;
        rod(leg, i * 2, hip, knee, 0.21 * s); rod(leg, i * 2 + 1, knee, foot, 0.15 * s); q.identity(); joint.setMatrixAt(i * 2, m4.compose(knee, q, size.setScalar(0.23 * s))); joint.setMatrixAt(i * 2 + 1, m4.compose(foot, q, size.set(0.34 * s, 0.14 * s, 0.34 * s)));
      }
      leg.instanceMatrix.needsUpdate = joint.instanceMatrix.needsUpdate = true;
    });
  };
  strider(42, 4, -22, 13, 1.5, 2.45); strider(66, 0, 0, 17, -1.7, 0.6);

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

  // ---------- deer with six legs ----------
  {
    const coat = new Color('#8d80a6'), low = new Color('#d9bfdc'), trunk = painted(new CapsuleGeometry(0.42, 1.35, 8, 18).rotateX(Math.PI / 2), (_x, y) => c.copy(low).lerp(coat, Math.min(1, Math.max(0, y * 2 + 0.75)))); { const p = trunk.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = 1 - 0.2 * Math.exp(-((z + 0.25) ** 2) * 5) + (z > 0.4 ? 0.1 : 0); p.setXYZ(i, p.getX(i) * k * 0.86, p.getY(i) * k + (z > 0.5 ? 0.08 : 0), z); } trunk.computeVertexNormals(); }
    const marks = Array.from({ length: 14 }, (_, i) => { const s = i % 2 ? 1 : -1, z = 0.85 - Math.floor(i / 2) * 0.27; return plain(new SphereGeometry(0.035 + (i % 3) * 0.012, 7, 5).translate(s * 0.27, 0.27 + (i % 3) * 0.02, z), '#7fe9ff'); });
    const tail = plain(new ConeGeometry(0.1, 0.5, 7).rotateX(-2.2).translate(0, 0.12, -1.2), '#b59ab8'), body = joined([trunk, tail]), shines = joined(marks);
    const neck = (() => { const t = new TubeGeometry(new CatmullRomCurve3([new Vector3(0, -0.12, -0.12), new Vector3(0, 0.35, 0.22), new Vector3(0, 0.85, 0.36), new Vector3(0, 1.12, 0.5)]), 12, 0.17, 10), h = new CapsuleGeometry(0.135, 0.34, 6, 12).rotateX(Math.PI / 2 + 0.35).translate(0, 1.12, 0.72), l = [t, h].map((g) => painted(g, () => c.copy(coat).lerp(low, 0.15))); for (const s of [-1, 1]) l.push(plain(new SphereGeometry(1, 8, 6).scale(0.05, 0.19, 0.1).rotateZ(s * -1.15).translate(s * 0.24, 1.26, 0.48), '#7a6a90')); return joined(l); })();
    const crown = (() => { const l: BufferGeometry[] = []; for (const s of [-1, 1]) { const curve = new CatmullRomCurve3([new Vector3(s * 0.07, 1.24, 0.5), new Vector3(s * 0.28, 1.6, 0.3), new Vector3(s * 0.52, 1.95, 0.34), new Vector3(s * 0.5, 2.35, 0.52)]); l.push(new TubeGeometry(curve, 12, 0.026, 5)); for (const [u, a] of [[0.35, 0.5], [0.55, -0.4], [0.75, 0.55]]) { const p = curve.getPointAt(u); l.push(new TubeGeometry(new CatmullRomCurve3([p, p.clone().add(new Vector3(s * 0.13, 0.16, a * 0.35)), p.clone().add(new Vector3(s * 0.12, 0.38, a * 0.6))]), 6, 0.018, 4)); } } for (const s of [-1, 1]) l.push(new SphereGeometry(0.035, 8, 6).translate(s * 0.115, 1.19, 0.72)); return joined(l.map((g) => painted(g, (_x, y) => c.set('#2fbfa8').lerp(new Color('#e8fff2'), Math.min(1, Math.max(0, y - 1.35)))))); })();
    const leg = joined([plain(new CylinderGeometry(0.105, 0.055, 0.62, 8).rotateX(0.14).translate(0, -0.3, -0.03), '#8d80a6'), plain(new CylinderGeometry(0.05, 0.035, 0.66, 7).rotateX(-0.12).translate(0, -0.9, -0.03), '#5a5082'), plain(new ConeGeometry(0.06, 0.13, 6).translate(0, -1.24, 0.02), '#17121f')]);
    for (let i = 0; i < 4; i++) {
      const g = new Group(), h = new Group(); scene.add(g); mesh(body, hide, g); mesh(shines, lamp, g); h.position.set(0, 0.16, 0.92); g.add(h); mesh(neck, hide, h); mesh(crown, lamp, h); const legs = [0, 1, 2, 3, 4, 5].map((k) => { const o = mesh(leg, hide, g); o.position.set(k % 2 ? 0.2 : -0.2, -0.12, 0.72 - Math.floor(k / 2) * 0.72); return o; }), under = spot(1.5);
      const s = 1 + rnd() * 0.35, a = -0.9 + i * 0.75, d = 17 + i * 6; let [x, z] = settlePlanet(Math.sin(a) * d, -Math.cos(a) * d), face = rnd() * 6, goal = face, pace = 0, step = 0, rest = 2 + rnd() * 6, bow = 1; g.scale.setScalar(s);
      acts.push((clock, dt, me) => {
        const near = Math.hypot(me.x - x, me.z - z), flees = near < 7.5, seen = near < 17; rest -= dt;
        if (flees) { goal = Math.atan2(x - me.x, z - me.z); rest = 2; } else if (rest < 0) { rest = 4 + rnd() * 9; goal = rnd() * 6.28; }
        const want = flees ? 4.6 : !seen && rest > 6 ? 0.9 : 0; pace += (want - pace) * Math.min(1, dt * 2.5); if (pace > 0.05) { face = turnTo(face, goal, dt * (flees ? 3.5 : 1)); const nx = x + Math.sin(face) * pace * dt, nz = z + Math.cos(face) * pace * dt, [tx, tz] = settlePlanet(nx, nz); if (Math.hypot(tx - nx, tz - nz) > 0.01) goal += dt * 2; x = tx; z = tz; step += pace * dt * 2.1; }
        const head = seen ? -0.05 : pace > 0.3 ? 0.35 : 1.75; bow += (head - bow) * Math.min(1, dt * 2.2); h.rotation.x = bow + Math.sin(clock * 1.3 + i) * 0.03; const look2 = seen && !flees ? turnTo(0, Math.atan2(me.x - x, me.z - z) - face, 1.1) : 0; h.rotation.y += (look2 - h.rotation.y) * Math.min(1, dt * 3);
        const swing = Math.min(1, pace / 1.2) * 0.5; legs.forEach((o, k) => { o.rotation.x = Math.sin(step * 2 + (k % 2) * Math.PI + Math.floor(k / 2) * 2.1) * swing; }); g.position.set(x, high(x, z) + 1.38 * s + Math.abs(Math.sin(step * 2)) * 0.05 * Math.min(1, pace), z); g.rotation.y = face; under(x, z, s);
      });
    }
  }

  // ---------- lanterns that swim in the air ----------
  {
    const bell = painted(lathe([[0.001, 0.62], [0.32, 0.57], [0.62, 0.38], [0.82, 0.06], [0.86, -0.2], [0.8, -0.3], [0.74, -0.18], [0.5, 0.18], [0.001, 0.36]], light ? 20 : 36), (_x, y) => c.set('#3a5fd0').lerp(new Color('#ff9df0'), Math.max(0, 0.5 - y)).multiplyScalar(0.8)), film = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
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
