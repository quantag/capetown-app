// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, CircleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, ShaderMaterial, Vector2, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RING_Y, type Door } from '../../lib/city/plan';
import { box } from './stock';
import { dyed, type Surfaces } from './surfaces';

/**
 * A portal: a ring of old stones with signs that glow, and in it a light that turns. One stands in the village, one on
 * the other planet; each shines in the colours of the place it leads to.
 */
export interface Portal { /** What a click or a ray meets. */ face: Mesh; tick(clock: number): void }
const R = 1.95;

export function makePortal(into: Group | import('three').Scene, at: Door, y: number, look: Surfaces, glow: Texture, colours: [string, string, string]): Portal {
  const g = new Group(); g.position.set(at.x, y, at.z); g.rotation.y = at.a; into.add(g);
  const stone = look.solid('plaster', { roughness: 0.92, normalScale: new Vector2(1.5, 1.5) }), stones = [], runes = [], n = 17;
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, wide = 2 * Math.PI * (R + 0.32) / n * 0.93, v = Math.sin(i * 7.3), s = box(wide, 0.6 + v * 0.07, 0.62 + Math.cos(i * 4.1) * 0.07, 1.6);
    // Older stones are a little askew.
    s.rotateZ(v * 0.05).translate(0, R + 0.32, 0).rotateZ(a); stones.push(dyed(s, new Color('#8a8396').multiplyScalar(0.78 + v * 0.14)).translate(0, RING_Y, 0));
    // On every stone a sign: a few strokes, never the same.
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) { const b = Math.floor((v + 1) * 50 + k * 7 + i) % 4, p = new PlaneGeometry(b === 0 ? 0.045 : 0.2, b === 0 ? 0.3 : 0.04); p.rotateZ([0, 0.6, -0.6, 0][b]).translate((k - 1) * 0.07, (k - 1) * 0.1 + R + 0.32, 0.37).rotateZ(a); if (side < 0) p.rotateY(Math.PI); runes.push(p.translate(0, RING_Y, 0)); }
  }
  for (const [w, h, d, ty] of [[5.6, 0.22, 2.6, 0.02], [4.7, 0.2, 1.9, 0.2]]) stones.push(dyed(box(w, h, d, 1.6).translate(0, ty, 0), '#8f8a99'));
  const ring = new Mesh(mergeGeometries(stones)!, stone); ring.castShadow = ring.receiveShadow = true; g.add(ring);
  const signs = new Mesh(mergeGeometries(runes)!, new MeshBasicMaterial({ color: colours[1], toneMapped: false, side: DoubleSide })); g.add(signs);
  const swirl = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { t: { value: 0 }, a: { value: new Color(colours[0]) }, b: { value: new Color(colours[1]) }, c: { value: new Color(colours[2]) } },
    vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p; uniform float t; uniform vec3 a, b, c;
      void main() {
        float r = length(p) / ${(R + 0.05).toFixed(2)}, w = atan(p.y, p.x);
        float turn = w * 3.0 + 7.0 / (r + 0.25) - t * 1.6;
        float arms = 0.5 + 0.5 * sin(turn + 1.3 * sin(w * 2.0 - t * 0.7 + r * 5.0));
        float fine = 0.5 + 0.5 * sin(w * 7.0 - 11.0 / (r + 0.3) + t * 2.3);
        vec3 k = mix(a, b, arms * (0.35 + 0.65 * fine)); k += c * pow(max(0.0, 1.0 - r * 1.5), 2.0) * 1.5; k += b * smoothstep(0.8, 1.0, r) * 0.8;
        gl_FragColor = vec4(k, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const face = new Mesh(new CircleGeometry(R + 0.05, 48), swirl); face.position.y = RING_Y; g.add(face);
  // Its light on the ground on both sides, and around the ring.
  const shine = new MeshBasicMaterial({ map: glow, color: colours[1], transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const pool = new Mesh(new PlaneGeometry(8.5, 8.5).rotateX(-Math.PI / 2), shine); pool.position.y = 0.16; g.add(pool);
  const air = new Mesh(new PlaneGeometry(9, 9), shine.clone()); (air.material as MeshBasicMaterial).opacity = 0.35; air.material.side = DoubleSide; air.position.set(0, RING_Y, -0.02); g.add(air);
  if (!look.light) { const l = new PointLight(colours[1], 14, 11, 1.6); l.position.set(0, RING_Y, 1.4); g.add(l); }
  return { face, tick(clock) { swirl.uniforms.t.value = clock; const beat = 0.5 + 0.12 * Math.sin(clock * 1.7) + 0.05 * Math.sin(clock * 5.3); (shine as MeshBasicMaterial).opacity = beat; (signs.material as Material & { color: Color }).color.set(colours[1]).multiplyScalar(0.75 + beat * 0.6); } };
}
