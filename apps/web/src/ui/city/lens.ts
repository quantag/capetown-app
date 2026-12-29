// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HalfFloatType, Vector2, Vector3, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * How a picture is taken behind the portal on a computer: what is bright glows into what is round it, and the light of
 * a low sun falls in shafts past whatever stands before it. Not on phones, and not in a headset.
 */
export interface Lens { paint(renderer: WebGLRenderer, scene: Scene, camera: Camera): void; close(): void }
export function makeLens(renderer: WebGLRenderer, sun: Vector3): Lens {
  const size = renderer.getDrawingBufferSize(new Vector2()), target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4, stencilBuffer: true });
  const composer = new EffectComposer(renderer, target); composer.setPixelRatio(1);
  const first = new RenderPass(null as unknown as Scene, null as unknown as Camera), bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.2, 0.7, 1.0);
  const shafts = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sun: { value: new Vector2() }, much: { value: 0 }, wide: { value: 1 } },
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform vec2 sun; uniform float much, wide;
      void main() {
        vec3 c = texture2D(tDiffuse, u).rgb;
        if (much > 0.0) {
          vec2 step = (sun - u) / 26.0 * 0.9, p = u + step * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec3 sum = vec3(0.0); float k = 1.0;
          for (int i = 0; i < 26; i++) { vec3 s = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb; sum += min(max(s - 0.7, 0.0), 1.2) * k; k *= 0.955; p += step; }
          float far = length((sun - u) * vec2(wide, 1.0)); c += sum / 26.0 * vec3(1.0, 0.62, 0.42) * much * smoothstep(1.3, 0.1, far);
        }
        // Darker towards the corners, and a breath of blue in the dark.
        float e = length((u - 0.5) * vec2(1.1, 1.0)); c *= 1.0 - 0.42 * smoothstep(0.35, 0.95, e);
        c = mix(c, c * vec3(0.94, 0.97, 1.1), smoothstep(0.25, 0.0, dot(c, vec3(0.3, 0.6, 0.1))));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  for (const p of [first, bloom, shafts, new OutputPass()]) composer.addPass(p);
  const now = new Vector2(), at = new Vector3(), look = new Vector3();
  return {
    paint(r, scene, camera) {
      r.getDrawingBufferSize(now); if (!now.equals(size)) { size.copy(now); composer.setSize(now.x, now.y); }
      first.scene = scene; first.camera = camera; camera.getWorldDirection(look); const ahead = look.dot(sun);
      at.copy(sun).multiplyScalar(1000).add(camera.position).project(camera); shafts.uniforms.sun.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5); shafts.uniforms.wide.value = size.x / size.y;
      shafts.uniforms.much.value = Math.max(0, Math.min(1, (ahead - 0.25) * 2)) * 0.3; composer.render();
    },
    close() { composer.dispose(); target.dispose(); bloom.dispose(); },
  };
}
