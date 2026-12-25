// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3, Vector4, type Material, type Texture } from 'three';
import { SUN } from './sky';
import { ripples, texture } from './paint';

/** How high the water stands at a place. The same three swells are worked out here, for ships and buoys, and in the shader. */
export const swell = (x: number, y: number, t: number) => Math.sin(x * 0.085 + y * 0.05 + t * 1.25) * 0.85 + Math.sin(y * 0.13 - x * 0.045 + t * 1.6) * 0.55 + Math.sin((x + y) * 0.21 - t * 2.1) * 0.28;
export const SWELL = /* glsl */`
float swell(vec2 p, float t) { return sin(p.x * .085 + p.y * .05 + t * 1.25) * .85 + sin(p.y * .13 - p.x * .045 + t * 1.6) * .55 + sin((p.x + p.y) * .21 - t * 2.1) * .28; }
vec2 slope(vec2 p, float t) { float a = cos(p.x * .085 + p.y * .05 + t * 1.25) * .85, b = cos(p.y * .13 - p.x * .045 + t * 1.6) * .55, c = cos((p.x + p.y) * .21 - t * 2.1) * .28; return vec2(a * .085 - b * .045 + c * .21, a * .05 + b * .13 + c * .21); }
`;
export const clock = { value: 0 };
/** Lets anything made of an ordinary material float: its points ride up and down with the water below them. */
export function afloat<T extends Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = `uniform float uTime;\n${SWELL}\n${s.vertexShader}`.replace('#include <project_vertex>', `
      vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp; wp.y += swell(wp.xz, uTime);
      vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'afloat';
  return m;
}
/** A net of points round the camera, fine near it and coarse at the horizon. */
export function disc(rings: number, spokes: number, near: number, far: number) {
  const g = new BufferGeometry(), p = new Float32Array((rings + 1) * spokes * 3), idx: number[] = [];
  for (let i = 0; i <= rings; i++) { const r = i ? near * (far / near) ** ((i - 1) / (rings - 1)) : 0; for (let j = 0; j < spokes; j++) { const a = (j + (i % 2) / 2) / spokes * Math.PI * 2, k = (i * spokes + j) * 3; p[k] = Math.cos(a) * r; p[k + 2] = Math.sin(a) * r; } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < spokes; j++) { const a = i * spokes + j, b = i * spokes + (j + 1) % spokes, c = a + spokes, d = b + spokes; idx.push(a, b, c, b, d, c); }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(idx); return g;
}

/** Land that the water gets shallow and foamy at (x, z, radius), and hulls that leave foam (x, z, heading, speed). */
export interface Hull { x: number; y: number; h: number; v: number; bend: number; on: number }
export function water(lands: { x: number; y: number; r: number }[], hulls: number, level: number) {
  const c = (s: string) => new Color(s), at = Array.from({ length: hulls }, () => new Vector4()), how = Array.from({ length: hulls }, () => new Vector3());
  const u = { uTime: clock, uNoise: { value: texture(ripples(level > 1 ? 128 : 256), { data: true }) as Texture }, uSun: { value: SUN }, uLand: { value: lands.map((l) => new Vector3(l.x, l.y, l.r)) }, uHull: { value: at }, uHow: { value: how }, uDeep: { value: c('#0b5cab') }, uMid: { value: c('#12a0c4') }, uShal: { value: c('#4be3d2') }, uSky: { value: c('#5db2ee') }, uHaze: { value: c('#c4e9f7') }, uStorm: { value: 0 } };
  const m = new ShaderMaterial({
    uniforms: u, defines: { LANDS: lands.length, HULLS: hulls, FINE: level < 2 ? 1 : 0 },
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vP; varying float vH; ${SWELL}
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); float d = distance(w.xz, cameraPosition.xz), k = 1.0 - smoothstep(260.0, 620.0, d); vH = swell(w.xz, uTime) * k; w.y = vH; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSun, uDeep, uMid, uShal, uSky, uHaze; uniform vec3 uLand[LANDS]; uniform float uStorm; uniform vec4 uHull[HULLS]; uniform vec3 uHow[HULLS];
      varying vec3 vP; varying float vH; ${SWELL}
      void main() {
        vec2 p = vP.xz; vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; float t = uTime;
        vec4 n1 = texture2D(uNoise, p * .021 + vec2(t * .018, t * .011)), n2 = texture2D(uNoise, p * .057 + vec2(-t * .026, t * .021));
        float near = exp(-dist * .0065);
        vec2 lean = slope(p, t) * (1.0 - smoothstep(260.0, 620.0, dist)) * 1.6 + (n1.xy - .5) * (.26 + .2 * near) + (n2.xy - .5) * .3 * near;
        #if FINE
          vec4 n3 = texture2D(uNoise, p * .17 + vec2(t * .05, -t * .037)); lean += (n3.xy - .5) * .2 * exp(-dist * .016);
        #else
          vec4 n3 = n2;
        #endif
        vec3 N = normalize(vec3(-lean.x, 1.0, -lean.y));
        float shore = 1e5; for (int i = 0; i < LANDS; i++) shore = min(shore, distance(p, uLand[i].xy) - uLand[i].z);
        // Colour: deep blue in the troughs and far off, green-blue where light comes through the crests, turquoise over sand.
        float crest = clamp(vH * .3 + .38 + (n1.z - .5) * .7, 0.0, 1.0);
        vec3 col = mix(uDeep, uMid, crest * .85 + .12);
        float thin = pow(clamp(dot(normalize(vec3(-V.x, 0.0, -V.z)), vec3(lean.x, 0.0, lean.y)) * 1.5 + .22, 0.0, 1.0), 1.6) * near;
        col = mix(col, uShal * .82, thin * .55 * crest);
        col = mix(col, uShal, exp(-max(shore, 0.0) * .055) * .82);
        // The web of light on the ground, seen through the water near you.
        float web = 1.0 - abs(texture2D(uNoise, p * .034 + vec2(t * .02, 0.0)).z - texture2D(uNoise, p * .031 + vec2(.4, .3 - t * .023)).z) * 5.0;
        col += uShal * pow(max(web, 0.0), 3.0) * .7 * (.2 * near + .22 * exp(-max(shore, 0.0) * .05));
        // What the surface throws back: the sky, and the sun as a road of glints.
        float F = .03 + .9 * pow(1.0 - max(dot(N, V), 0.0), 4.0); F = min(F, .5);
        vec3 R = reflect(-V, N); col = mix(col, mix(uHaze, uSky, clamp(R.y * 2.2, 0.0, 1.0)), F);
        vec3 S = normalize(vec3(uSun.x, .3, uSun.z)); float sp = max(dot(R, S), 0.0);
        col += vec3(1.0, .93, .72) * (pow(sp, 260.0) * 3.2 + pow(sp, 34.0) * .2);
        col += vec3(1.0, .97, .88) * pow(max(dot(N, normalize(uSun + V)), 0.0), 300.0) * 2.2 * (1.0 - uStorm);
        // Little stars of light on the tops of the ripples, and a pale edge where a crest is about to break.
        float star = smoothstep(.80, .9, n2.z * .55 + n3.z * .5) * smoothstep(-.2, 1.1, vH); col += vec3(.9, 1.0, 1.0) * star * .3 * near;
        float lip = smoothstep(.07, .0, abs(vH + (n1.z - .5) * 1.5 - .92)) * smoothstep(.42, .62, n2.z) * exp(-dist * .006); col = mix(col, vec3(.93, 1.0, 1.0), lip * .55);
        // Foam: on breaking crests, along every beach in slow rings, round the hulls and behind them.
        float grain = n2.z * .6 + n3.z * .5, foam = smoothstep(1.02, 1.5, vH * .52 + n1.z * .72 + (n2.z - .5) * .5) * .62 * exp(-dist * .0035);
        float lap = shore + (n1.z - .5) * 9.0; foam += smoothstep(3.6, 0.0, lap) * (.55 + grain * .6); foam += smoothstep(.62, 1.0, sin(lap * .55 - t * 1.1)) * smoothstep(17.0, 3.0, lap) * grain * .85;
        float shade = 0.0;
        for (int i = 0; i < HULLS; i++) {
          vec4 q = uHull[i]; vec3 o = uHow[i]; if (o.y < .01) continue; vec2 d = p - q.xy; if (dot(d, d) > 9000.0) continue;
          float cs = cos(q.z), sn = sin(q.z); vec2 l = vec2(d.x * cs + d.y * sn, -d.x * sn + d.y * cs); float go = clamp(q.w / 50.0, 0.0, 1.2);
          float back = max(0.0, -l.x); l.y -= o.x * back * back; float a = abs(l.y);
          float body = length(vec2(l.x / 13.5, l.y / 6.2)), rim = smoothstep(1.34, .92, body + (n2.z - .5) * .55);
          float arm = 4.6 + max(0.0, 8.0 - l.x) * .34, ridge = exp(-pow((a - arm) / (1.1 + back * .035), 2.0)) * step(l.x, 11.0) * exp(-max(0.0, 9.0 - l.x) * .03);
          float trail = smoothstep(5.0 + back * .07, 1.0, a) * step(l.x, -7.0) * exp(-back * .026);
          foam += o.y * (rim * (.3 + .75 * go) + (ridge * 1.25 + trail * .85) * go * smoothstep(.22, .72, grain + .1));
          vec2 sh = p - q.xy + uSun.xz * 7.0; sh = vec2(sh.x * cs + sh.y * sn, -sh.x * sn + sh.y * cs); shade = max(shade, o.y * smoothstep(1.5, .55, length(vec2(sh.x / 14.0, sh.y / 8.0))));
        }
        col *= 1.0 - shade * .42;
        foam = clamp(foam, 0.0, 1.0); col = mix(col, vec3(.96, .99, 1.0) * (.78 + .26 * grain + .1 * N.x), foam * .93);
        col = mix(col, uHaze, smoothstep(330.0, 1250.0, dist) * .8); col = mix(col, vec3(dot(col, vec3(.3, .5, .2))) * vec3(.62, .78, .9), uStorm * .62);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(disc(level > 1 ? 60 : 96, level > 1 ? 72 : 128, 3, 1480), m); mesh.frustumCulled = false; mesh.renderOrder = -5;
  return { mesh, storm(k: number) { u.uStorm.value = k; }, set(i: number, h: Hull) { at[i].set(h.x, h.y, h.h, h.v); how[i].set(h.bend, h.on, 0); } };
}
