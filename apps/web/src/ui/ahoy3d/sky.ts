// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BackSide, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PMREMGenerator, RepeatWrapping, Scene, SphereGeometry, Sprite, SpriteMaterial, Vector3, type WebGLRenderer } from 'three';
import { TAU, canvas, heavens, texture } from './paint';

/** Where the sun stands: over the horizon, seen from anywhere. */
export const SUN = new Vector3(-0.5, 0.86, -0.4).normalize();
const FAR = 1500, TOP = 690;

/** The painted sky, the sun with its glow, the light that comes from both, and what shiny things reflect. */
export function sky(renderer: WebGLRenderer, scene: Scene, level: number, baked: HTMLImageElement | null) {
  const az = Math.atan2(SUN.z, SUN.x), u = ((Math.PI / 2 - az) / TAU + 1) % 1;
  // The sky was painted once by heavens() and saved: twenty thousand soft dots take a phone seconds. Painted here only if the file did not come.
  const pic = texture(baked ?? heavens(4096, 352, u)); pic.wrapS = RepeatWrapping; pic.generateMipmaps = false; pic.minFilter = pic.magFilter;
  const all = new Group(), wall = new Mesh(new CylinderGeometry(FAR * 0.86, FAR, TOP, 48, 1, true), new MeshBasicMaterial({ map: pic, side: BackSide, depthWrite: false, fog: false, toneMapped: false }));
  wall.position.y = TOP / 2 - 4; const lid = new Mesh(new SphereGeometry(FAR * 0.87, 24, 8, 0, TAU, 0, Math.PI / 2), new MeshBasicMaterial({ color: '#0f55c4', side: BackSide, depthWrite: false, fog: false, toneMapped: false })); lid.scale.y = 0.35; lid.position.y = TOP - 8;
  all.add(wall, lid);
  // The sun is a disc of light with soft rays; it is a thing, so it has no face.
  const glow = texture(canvas(512, 512, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(0.15, 'rgba(255,246,190,1)'); g.addColorStop(0.19, 'rgba(255,222,120,.72)'); g.addColorStop(0.45, 'rgba(255,200,90,.2)'); g.addColorStop(1, 'rgba(255,190,80,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w);
    c.translate(w / 2, w / 2); for (let i = 0; i < 28; i++) { c.rotate(TAU / 28); const len = w * (i % 2 ? 0.47 : 0.36), q = c.createLinearGradient(0, 0, len, 0); q.addColorStop(0.3, 'rgba(255,230,150,.32)'); q.addColorStop(1, 'rgba(255,230,150,0)'); c.fillStyle = q; c.beginPath(); c.moveTo(0, -w * 0.02); c.lineTo(len, 0); c.lineTo(0, w * 0.02); c.fill(); }
  }), { repeat: false });
  const sun = new Sprite(new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); const dir = new Vector3(SUN.x, 0.27, SUN.z).normalize(); sun.position.copy(dir.multiplyScalar(1200)); sun.scale.setScalar(620); all.add(sun);
  all.renderOrder = -10; wall.renderOrder = lid.renderOrder = -10; sun.renderOrder = -9; all.traverse((o) => { o.frustumCulled = false; }); scene.add(all);

  const light = new DirectionalLight('#fff1d2', 3), fill = new HemisphereLight('#dcefff', '#c9a98a', 1.7), hand = new DirectionalLight('#ffe9cc', 1.35); scene.add(light, light.target, fill, hand, hand.target);
  if (level < 2) { light.castShadow = true; const s = light.shadow; s.mapSize.setScalar(level ? 1024 : 2048); s.camera.near = 10; s.camera.far = 420; s.camera.left = s.camera.bottom = -95; s.camera.right = s.camera.top = 95; s.bias = -0.0006; s.normalBias = 0.35; s.radius = 3; }
  // Reflections: this very sky over a blue floor, blurred.
  const room = new Scene(), wall2 = wall.clone(), floor = new Mesh(new SphereGeometry(FAR, 16, 8, 0, TAU, Math.PI / 2, Math.PI / 2), new MeshBasicMaterial({ color: '#1f7fa8', side: BackSide })), lamp = new Mesh(new SphereGeometry(110, 12, 8), new MeshBasicMaterial({ color: '#ffffff' })); (lamp.material as MeshBasicMaterial).color.setScalar(14); lamp.position.copy(SUN).multiplyScalar(1100); room.add(wall2, lid.clone(), floor, lamp);
  const pm = new PMREMGenerator(renderer), env = pm.fromScene(room, 0.02, 1, 3000); scene.environment = env.texture; scene.environmentIntensity = 0.55; pm.dispose();
  const grey = new Color('#8b95a6'), white = new Color('#ffffff'), tone = new Color();
  return {
    light, all,
    /** The storm late in a battle: 0 fair weather, 1 dark clouds. */
    gloom(k: number) { tone.copy(white).lerp(grey, k * 0.75); (wall.material as MeshBasicMaterial).color.copy(tone); (lid.material as MeshBasicMaterial).color.set('#0f55c4').lerp(grey, k * 0.8); sun.material.opacity = 1 - k; light.intensity = 3 - 1.7 * k; hand.intensity = 1.35 - 0.5 * k; fill.intensity = 1.7 - 0.4 * k; },
    /** Keeps the sky round the camera and the shadows round the place that is looked at. */
    follow(cam: Vector3, x: number, z: number) {
      // A soft light from behind the camera's left shoulder, so that nothing turns its dark side to you.
      const ax = x - cam.x, az = z - cam.z, l = Math.hypot(ax, az) || 1; hand.target.position.set(x, 0, z); hand.position.set(x - ax / l * 80 + az / l * 60, 70, z - az / l * 80 - ax / l * 60);
      all.position.set(cam.x, 0, cam.z); light.target.position.set(x, 0, z); light.position.set(x + SUN.x * 200, SUN.y * 200, z + SUN.z * 200); },
    dispose() { env.dispose(); },
  };
}
