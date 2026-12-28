// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AmbientLight, BackSide, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NoColorSpace, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, RepeatWrapping, RingGeometry, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, StereoCamera, Texture, TorusGeometry, Vector2, Vector3, Vector4, VideoTexture, WebGLRenderer } from 'three';
import { HALF_H, HALF_W } from './depth';
import { FLOOR, GREY_FAR, GREY_NEAR, GREY_NONE, REACH, onFloor, type Figure, type Hand, type Pose, type Vec } from './pose';

/**
 * The room of VR chat, drawn with three.js: a wooden terrace on a small island at sea, and the people in it. One and
 * the same room is seen on a flat screen (drag to look, keys or the stick to walk), in a headset (WebXR: any headset
 * whose browser offers "immersive-vr") and, where a device can show its surroundings, in the person's own room
 * ("immersive-ar": the scenery is left out, the people stay).
 *
 * A person is a small figure in their colour: body, head with a dark visor that shows where they look, hands when
 * their device tracks them, their name above. Somebody who shows a figure in three dimensions (lib/vr/depth.ts)
 * stands there as that figure instead: a surface made from their picture, every point as far as the sensor saw it.
 *
 * Nothing here knows of accounts or the network: places come in and go out as lib/vr/pose.ts describes them.
 */
export interface Person { id: string; name: string; colour: number }
export type Kind = 'vr' | 'ar';
export type Pair = 'apart' | 'cross';
export interface World {
  /** Who is in the room besides me. Whoever is not in the list any more is taken away. */
  people(list: Person[]): void;
  /** Where somebody is now. */
  place(id: string, pose: Pose): void;
  /** The picture of somebody's figure in three dimensions and how to read it; null: the small figure again. */
  figure(id: string, picture: HTMLVideoElement | HTMLCanvasElement | null, how?: Figure): void;
  speaking(ids: Set<string>): void;
  /** Where I am, for the others. */
  mine(): Pose;
  /** Where my ears are and where somebody stands, for the sound. */
  ears(): { at: Vec; ahead: Vec; up: Vec };
  whereIs(id: string): Vec | null;
  /** Whether somebody stands there as a figure in three dimensions. */
  asFigure(id: string): boolean;
  /** How high over the floor that figure's sensor says it is; 0: not known. */
  floorOf(id: string): number;
  /** Walking: how much forward and to the right, each from -1 to 1 (the stick on a touch screen). */
  walk(ahead: number, right: number): void;
  /** Which kinds of headset view this device offers. */
  offers(): Promise<Kind[]>;
  /** Into the headset. Must be called from a press. */
  enter(kind: Kind): Promise<void>;
  leave(): void;
  inside(): Kind | null;
  /**
   * Depth without a headset: the screen shows two pictures side by side, one for each eye, and the eyes lay them over
   * each other. `apart`: the left picture is for the left eye, seen with relaxed eyes (or through a cardboard
   * viewer); `cross`: they change places, for eyes that are crossed. `size`: how wide each picture is, in CSS pixels.
   */
  pair(way: Pair | null, size?: number): void;
  paired(): Pair | null;
  fit(): void;
  /** One picture, after `dt` seconds. The room paints by itself unless it was made `still` (tests). */
  frame(dt: number): void;
  close(): void;
}

// Between the eyes of a grown person, in metres.
const BETWEEN = 0.063;
// Room over and under the two pictures, for the dots that help the eyes.
const DOTS = 24;
const EYES = 1.6, SPEED = 2.2, TURN = Math.PI / 6, TABLE = 1.3;
const GX = 160, GY = 120;

const FIGURE_V = /* glsl */`
uniform sampler2D uMap; uniform vec2 uTan; uniform vec3 uRange; uniform vec2 uStep; uniform vec4 uFloor; uniform float uEdge;
varying vec2 vUv; varying float vOk; varying float vD;
float grey(vec2 uv) { return texture2D(uMap, vec2(.5 + clamp(uv.x, .004, .996) * .5, clamp(uv.y, 0., 1.))).r * 255.; }
void main() {
  vUv = uv;
  float g = grey(uv);
  // A corner that lies just outside the figure takes the distance of the figure beside it, so that the surface
  // reaches the outline; where the outline runs is decided point by point when it is painted.
  float a = grey(uv + vec2(uStep.x, 0.)), b = grey(uv - vec2(uStep.x, 0.)), c0 = grey(uv + vec2(0., uStep.y)), e = grey(uv - vec2(0., uStep.y));
  float most = max(max(g, max(a, b)), max(c0, e)), least = min(min(g, min(a, b)), min(c0, e));
  // At an outline the shades are mixed with the black beside them on their way and would say "far away": there the
  // nearest of the neighbours counts.
  if (most - least > uEdge) g = most;
  vOk = g < ${GREY_NONE}. ? 0. : 1.;
  float d = uRange.x + clamp((${GREY_NEAR}. - g) / ${GREY_NEAR - GREY_FAR}., 0., 1.) * (uRange.y - uRange.x);
  if (vOk < .5) d = uRange.z;
  vD = d;
  // As the sensor saw it: to the right, up, away.
  vec3 c = vec3((uv.x - .5) * 2. * uTan.x * d, (uv.y - .5) * 2. * uTan.y * d, d);
  vec3 p = vec3(c.x, c.y, uRange.z - c.z);
  if (uFloor.w > 0.) {
    // The sensor knows the floor: every point gets its true height over it, however the sensor is tilted.
    vec3 n = uFloor.xyz; vec3 f = normalize(vec3(0., 0., 1.) - n.z * n); vec3 r = cross(n, f);
    p = vec3(dot(c, r), dot(c, n) + uFloor.w, uRange.z - dot(c, f));
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const FIGURE_F = /* glsl */`
uniform sampler2D uMap; uniform vec2 uPx; uniform float uEdge; varying vec2 vUv; varying float vOk; varying float vD;
float grey(vec2 uv) { return texture2D(uMap, vec2(.5 + clamp(uv.x, .004, .996) * .5, clamp(uv.y, 0., 1.))).r * 255.; }
void main() {
  // No surface where there was nothing, and none stretched between a near point and a far one. The shades right
  // at an outline are mixed with black on their way and say a wrong distance: a point beside nothing is left out.
  if (vOk < .5 || fwidth(vD) > .05) discard;
  float g = grey(vUv), a = grey(vUv + vec2(uPx.x, 0.)), b = grey(vUv - vec2(uPx.x, 0.)), c = grey(vUv + vec2(0., uPx.y)), e = grey(vUv - vec2(0., uPx.y));
  float most = max(max(g, max(a, b)), max(c, e)), least = min(min(g, min(a, b)), min(c, e));
  if (least < ${GREY_NONE}. || most - least > uEdge) discard;
  gl_FragColor = vec4(texture2D(uMap, vec2(clamp(vUv.x, .004, .996) * .5, vUv.y)).rgb, 1.);
}`;

function planks(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d')!;
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 8; i++) {
    const l = 58 + rnd() * 10;
    x.fillStyle = `hsl(${26 + rnd() * 6} 42% ${l}%)`; x.fillRect(0, i * 32, 256, 32);
    x.fillStyle = 'rgba(60,35,15,.35)'; x.fillRect(0, i * 32, 256, 2);
    x.fillRect(Math.floor(rnd() * 240), i * 32, 2, 32);
    x.strokeStyle = 'rgba(90,55,25,.18)'; x.lineWidth = 1;
    for (let k = 0; k < 4; k++) { const y = i * 32 + 5 + rnd() * 24; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(80, y + rnd() * 4 - 2, 170, y + rnd() * 4 - 2, 256, y); x.stroke(); }
  }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(5, 5); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function label(name: string): Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d')!;
  x.font = '600 44px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let text = name;
  while (text.length > 1 && x.measureText(text).width > 440) text = `${text.slice(0, -2)}…`;
  const w = Math.min(500, x.measureText(text).width + 48);
  x.fillStyle = 'rgba(16,24,36,.72)'; x.beginPath(); x.roundRect((512 - w) / 2, 12, w, 72, 36); x.fill();
  x.fillStyle = '#fff'; x.fillText(text, 256, 50);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.minFilter = LinearFilter;
  const s = new Sprite(new SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(0.9, 0.17, 1); s.renderOrder = 5;
  return s;
}

interface Body {
  who: Person; root: Group; small: Group; torso: Mesh; head: Group; hands: [Mesh, Mesh]; name: Sprite; ring: Mesh;
  /** Where it is heading, and whether it was placed at all yet. */
  to: Pose | null; shown: boolean; at: Vector3; turn: Quaternion;
  fig: { mesh: Mesh; tex: Texture; how: Figure } | null;
}

export function makeWorld(canvas: HTMLCanvasElement, opts: { still?: boolean; onChange?: () => void; /** Where to stand at first (x, z), looking at the middle. */ start?: [number, number] } = {}): World {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const scene = new Scene();
  const rig = new Group(), camera = new PerspectiveCamera(70, 1, 0.05, 600);
  camera.rotation.order = 'YXZ'; camera.position.set(0, EYES, 0);
  rig.add(camera); scene.add(rig);
  // Everybody starts at the rail, looking at the middle; where exactly is the person's own chance.
  { const a = opts.start ? Math.atan2(opts.start[0], opts.start[1]) : Math.random() * Math.PI * 2, r = opts.start ? Math.hypot(opts.start[0], opts.start[1]) : 3.2; rig.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); rig.rotation.y = a; }

  // ---- the scenery ----
  const scenery = new Group(); scene.add(scenery);
  const sky = new Mesh(new SphereGeometry(500, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`varying vec3 vP;
      void main() { vec3 d = normalize(vP); vec3 sun = normalize(vec3(-.55, .28, -.78));
        vec3 col = mix(vec3(1., .80, .62), vec3(.33, .58, .87), smoothstep(-.02, .5, d.y));
        col = mix(col, vec3(.16, .36, .62), smoothstep(-.01, -.2, d.y));
        float s = dot(d, sun); col = mix(col, vec3(1., .86, .6), smoothstep(.9, 1., s) * .45); col = mix(col, vec3(1., .97, .86), smoothstep(.9972, .9980, s));
        gl_FragColor = vec4(col, 1.); }`,
  }));
  scenery.add(sky);
  const sea = new Mesh(new CircleGeometry(480, 48), new MeshBasicMaterial({ color: 0x2a7fae })); sea.rotation.x = -Math.PI / 2; sea.position.y = -2.2; scenery.add(sea);
  const lamb = (c: number) => new MeshLambertMaterial({ color: c });
  const isle = new Mesh(new CylinderGeometry(15, 19, 2.4, 40), lamb(0x6fae5a)); isle.position.y = -1.35; scenery.add(isle);
  const sand = new Mesh(new CylinderGeometry(19.5, 23, 0.6, 40), lamb(0xead9a6)); sand.position.y = -2.1; scenery.add(sand);
  const deck = new Mesh(new CylinderGeometry(FLOOR + 0.6, FLOOR + 0.6, 0.24, 48), [lamb(0x8a6238), new MeshLambertMaterial({ map: planks() }), lamb(0x8a6238)]); deck.position.y = -0.12; scenery.add(deck);
  const rail = new Mesh(new TorusGeometry(FLOOR + 0.45, 0.04, 8, 64), lamb(0x6d4a28)); rail.rotation.x = Math.PI / 2; rail.position.y = 0.95; scenery.add(rail);
  { const n = 28, posts = new InstancedMesh(new CylinderGeometry(0.045, 0.045, 0.95, 8), lamb(0x6d4a28), n), m = new Matrix4();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; m.makeTranslation(Math.sin(a) * (FLOOR + 0.45), 0.475, Math.cos(a) * (FLOOR + 0.45)); posts.setMatrixAt(i, m); }
    scenery.add(posts); }
  const table = new Mesh(new CylinderGeometry(0.75, 0.65, 0.5, 24), lamb(0xb9b3a7)); table.position.y = 0.25; scenery.add(table);
  const fire = new Mesh(new SphereGeometry(0.2, 16, 12), new MeshBasicMaterial({ color: 0xffb24a })); fire.position.y = 0.62; fire.scale.y = 1.25; scenery.add(fire);
  const glow = new PointLight(0xffa24a, 6, 9, 1.6); glow.position.y = 0.9; scenery.add(glow);
  { const n = 6, seats = new InstancedMesh(new CylinderGeometry(0.26, 0.22, 0.42, 16), lamb(0xc9573d), n), m = new Matrix4();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.3; m.makeTranslation(Math.sin(a) * 2.3, 0.21, Math.cos(a) * 2.3); seats.setMatrixAt(i, m); }
    scenery.add(seats); }
  { // Palms beyond the rail, and a few islands far out.
    let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const trunk = new CylinderGeometry(0.1, 0.16, 1, 8), crown = new ConeGeometry(1.5, 0.9, 9), trunkSkin = lamb(0x8a6a44), leaf = lamb(0x3f8f4a);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.4, r = FLOOR + 2.2 + rnd() * 4, h = 3.2 + rnd() * 2.2;
      const t = new Mesh(trunk, trunkSkin); t.scale.y = h; t.position.set(Math.sin(a) * r, h / 2 - 0.2, Math.cos(a) * r); t.rotation.z = (rnd() - 0.5) * 0.25; scenery.add(t);
      for (let k = 0; k < 2; k++) { const c = new Mesh(crown, leaf); c.position.set(t.position.x, h - 0.1 + k * 0.35, t.position.z); c.scale.setScalar(1 - k * 0.3); c.rotation.y = rnd() * 3; scenery.add(c); }
    }
    const far = lamb(0x5d9a72);
    for (let i = 0; i < 5; i++) { const a = rnd() * Math.PI * 2, r = 150 + rnd() * 160, m = new Mesh(new SphereGeometry(1, 16, 8), far); m.scale.set(22 + rnd() * 30, 6 + rnd() * 9, 18 + rnd() * 20); m.position.set(Math.sin(a) * r, -2.4, Math.cos(a) * r); scenery.add(m); }
    const cloud = new MeshBasicMaterial({ color: 0xfff4e6, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 9; i++) { const a = rnd() * Math.PI * 2, r = 180 + rnd() * 160, m = new Mesh(new SphereGeometry(1, 12, 8), cloud); m.scale.set(30 + rnd() * 34, 5 + rnd() * 4, 16 + rnd() * 14); m.position.set(Math.sin(a) * r, 60 + rnd() * 60, Math.cos(a) * r); scenery.add(m); }
  }
  // Light stays when the scenery goes (in the person's own room): the people must be seen there too.
  scene.add(new HemisphereLight(0xdcecff, 0x8a7a5a, 1.5), new AmbientLight(0xffffff, 0.35));
  const sun = new DirectionalLight(0xffe2b8, 2.2); sun.position.set(-5.5, 6, -7.8); scene.add(sun);

  // ---- the people ----
  const bodies = new Map<string, Body>();
  const torsoShape = new CapsuleGeometry(0.2, 0.42, 6, 14), headShape = new SphereGeometry(0.135, 20, 14), visorShape = new SphereGeometry(0.139, 20, 8, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.2), handShape = new SphereGeometry(0.055, 12, 8), ringShape = new RingGeometry(0.3, 0.36, 32);
  const dark = new MeshLambertMaterial({ color: 0x1b2430 }), skin = new MeshLambertMaterial({ color: 0xf1e6d6 }), ringSkin = new MeshBasicMaterial({ color: 0x41d18a, side: DoubleSide, transparent: true, opacity: 0.9 });
  const figureShape = new PlaneGeometry(1, 1, GX, GY); figureShape.translate(0.5, 0.5, 0);
  // The plane's own corners run from 0 to 1 already (uv); the shader places the points.
  const make = (who: Person): Body => {
    const root = new Group(), small = new Group(), coat = new MeshLambertMaterial({ color: who.colour });
    const torso = new Mesh(torsoShape, coat), head = new Group();
    const ball = new Mesh(headShape, skin), visor = new Mesh(visorShape, dark);
    // The visor is a band round the front of the head: a head looks along its own -z.
    visor.rotation.x = Math.PI / 2; visor.rotation.z = 0; visor.scale.set(1, 1, 1);
    const band = new Group(); band.add(visor); band.rotation.x = -Math.PI / 2 + 0.05; band.scale.set(1, 1, 1);
    head.add(ball, band);
    const hands: [Mesh, Mesh] = [new Mesh(handShape, coat), new Mesh(handShape, coat)];
    const name = label(who.name), ring = new Mesh(ringShape, ringSkin);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false;
    small.add(torso, head, hands[0], hands[1]);
    root.add(small, name, ring); root.visible = false;
    scene.add(root);
    return { who, root, small, torso, head, hands, name, ring, to: null, shown: false, at: new Vector3(), turn: new Quaternion(), fig: null };
  };
  const dropFigure = (b: Body) => { if (!b.fig) return; b.root.remove(b.fig.mesh); (b.fig.mesh.material as ShaderMaterial).dispose(); b.fig.tex.dispose(); b.fig = null; b.small.visible = true; };
  const drop = (b: Body) => { dropFigure(b); scene.remove(b.root); (b.torso.material as MeshLambertMaterial).dispose(); const m = b.name.material; m.map?.dispose(); m.dispose(); };

  const yawOf = (q: Quaternion) => { const f = new Vector3(0, 0, -1).applyQuaternion(q); return Math.atan2(-f.x, -f.z); };
  const v3 = new Vector3(), q4 = new Quaternion();
  const settle = (b: Body, k: number) => {
    const p = b.to; if (!p) return;
    v3.set(p.at[0], p.at[1], p.at[2]); q4.set(p.turn[0], p.turn[1], p.turn[2], p.turn[3]);
    if (!b.shown) { b.at.copy(v3); b.turn.copy(q4); b.shown = true; b.root.visible = true; } else { b.at.lerp(v3, k); b.turn.slerp(q4, k); }
    const yaw = yawOf(b.turn);
    b.root.position.set(b.at.x, 0, b.at.z);
    b.head.position.set(0, b.at.y, 0);
    // The head turns as the person's does; the root does not turn, so undo nothing.
    b.head.quaternion.copy(b.turn);
    b.torso.position.set(0, Math.max(0.5, b.at.y - 0.62), 0); b.torso.rotation.y = yaw;
    b.name.position.set(0, b.at.y + 0.42, 0);
    (['left', 'right'] as const).forEach((side, i) => {
      const h: Hand | undefined = p[side], m = b.hands[i];
      m.visible = !!h;
      if (h) { v3.set(h.at[0] - b.at.x, h.at[1], h.at[2] - b.at.z); if (m.userData.set) m.position.lerp(v3, k); else { m.position.copy(v3); m.userData.set = true; } } else m.userData.set = false;
    });
    if (b.fig) {
      // The figure stands where the person stands and faces where they look; its picture's middle is a little under the eyes.
      const f = b.fig, mid = (f.how.near + f.how.far) / 2, tall = 2 * Math.tan((f.how.high * Math.PI) / 360) * mid;
      f.mesh.rotation.y = yaw + Math.PI;
      f.mesh.position.set(0, f.how.floor ? 0 : Math.max(tall / 2 - 0.05, b.at.y - 0.12), 0);
      if (f.tex instanceof CanvasTexture) f.tex.needsUpdate = true;
    }
  };

  // ---- walking and looking ----
  const keys = new Set<string>(); let stick: [number, number] = [0, 0], pitch = 0;
  const key = (e: KeyboardEvent, down: boolean) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'q', 'e'].includes(k)) return;
    if (down) keys.add(k); else keys.delete(k);
    e.preventDefault();
  };
  const keyDown = (e: KeyboardEvent) => key(e, true), keyUp = (e: KeyboardEvent) => key(e, false), blur = () => keys.clear();
  window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', blur);
  let drag: { id: number; x: number; y: number } | null = null;
  const down = (e: PointerEvent) => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); };
  const moved = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    const k = 0.0045;
    rig.rotation.y -= (e.clientX - drag.x) * k; pitch = Math.max(-1.2, Math.min(1.2, pitch - (e.clientY - drag.y) * k));
    drag.x = e.clientX; drag.y = e.clientY;
  };
  const up = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', moved); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.style.touchAction = 'none';

  let kind: Kind | null = null, session: XRSession | null = null, snapped = false;
  const eyes = new Vector3(), gaze = new Quaternion(), ahead = new Vector3(), side = new Vector3();
  // In a headset too: three.js keeps this camera at the head, and it hangs in the rig, so it is right at once after a
  // step or a turn, where renderer.xr.getCamera() still says the old one (and, with one eye, keeps saying it).
  const look = () => { camera.getWorldPosition(eyes); camera.getWorldQuaternion(gaze); };
  const step = (dt: number) => {
    let f = stick[0], r = stick[1], turn = 0;
    if (keys.has('w') || keys.has('ArrowUp')) f += 1;
    if (keys.has('s') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('d')) r += 1;
    if (keys.has('a')) r -= 1;
    if (keys.has('ArrowLeft') || keys.has('q')) turn += 1;
    if (keys.has('ArrowRight') || keys.has('e')) turn -= 1;
    if (session) {
      // A controller's stick: the left one walks, the right one turns in steps, as headsets have it.
      for (const src of session.inputSources) {
        const a = src.gamepad?.axes; if (!a || a.length < 4) continue;
        if (src.handedness === 'left') { r += a[2]; f -= a[3]; }
        else if (src.handedness === 'right') { if (Math.abs(a[2]) > 0.6) { if (!snapped) { rig.rotation.y -= Math.sign(a[2]) * TURN; snapped = true; } } else if (Math.abs(a[2]) < 0.3) snapped = false; }
      }
    } else camera.rotation.x = pitch;
    rig.rotation.y += turn * 1.8 * dt;
    look();
    const n = Math.hypot(f, r);
    if (n > 0.08) {
      const k = (Math.min(1, n) / n) * SPEED * dt;
      ahead.set(0, 0, -1).applyQuaternion(gaze); ahead.y = 0; ahead.normalize(); side.set(-ahead.z, 0, ahead.x);
      rig.position.addScaledVector(ahead, f * k).addScaledVector(side, r * k);
    }
    // The floor ends at the rail and the table stands in the middle: the eyes stay over the planks, also when the
    // person walks in their own room with a headset on.
    look();
    const d = Math.hypot(eyes.x, eyes.z);
    if (d > FLOOR) { rig.position.x -= eyes.x * (1 - FLOOR / d); rig.position.z -= eyes.z * (1 - FLOOR / d); }
    else if (d < TABLE && kind !== 'ar') { const k = d > 0.001 ? TABLE / d - 1 : 0; rig.position.x += d > 0.001 ? eyes.x * k : TABLE; rig.position.z += eyes.z * k; }
  };

  // ---- two pictures side by side ----
  let two: Pair | null = null, wide = 300;
  const stereo = new StereoCamera(), full = new Vector2(), black = new Color(0), dot = new Color(0xffffff), clear = new Color();
  // What is far away lies at the same place in both pictures: relaxed eyes then never have to turn outwards.
  stereo.eyeSep = BETWEEN; camera.focus = 1000;
  const boxes = () => {
    renderer.getSize(full);
    const w = Math.floor(Math.min(full.x / 2, wide)), h = Math.floor(Math.min(full.y - 2 * DOTS, w * 1.25));
    return { w, h, x: Math.round(full.x / 2) - w, y: Math.round((full.y - h) / 2) };
  };
  const drawPair = () => {
    const { w, h, x, y } = boxes(); if (w < 1 || h < 1) return;
    scene.updateMatrixWorld(); stereo.update(camera);
    const alpha = renderer.getClearAlpha(); renderer.getClearColor(clear);
    const area = (ax: number, ay: number, aw: number, ah: number) => { renderer.setViewport(ax, ay, aw, ah); renderer.setScissor(ax, ay, aw, ah); };
    renderer.setScissorTest(false); renderer.setClearColor(black, 1); renderer.clear(); renderer.setScissorTest(true);
    for (const i of [0, 1]) {
      area(x + i * w, y, w, h); renderer.render(scene, (i === 0) === (two === 'apart') ? stereo.cameraL : stereo.cameraR);
      // A white dot over the middle of each picture: when the eyes lay the pictures over each other, a third one stands between the two.
      area(Math.round(x + (i + 0.5) * w) - 4, y + h + 8, 8, 8); renderer.setClearColor(dot, 1); renderer.clear(); renderer.setClearColor(black, 1);
    }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, full.x, full.y); renderer.setClearColor(clear, alpha);
  };

  let t0 = performance.now(), closed = false, clock = 0;
  const draw = (dt: number, paint = true) => {
    clock += dt;
    step(dt);
    const k = 1 - Math.exp(-dt * 12);
    for (const b of bodies.values()) settle(b, k);
    fire.scale.setScalar(1 + Math.sin(clock * 9) * 0.06); fire.scale.y *= 1.25; glow.intensity = 6 + Math.sin(clock * 11) * 0.8;
    if (!paint) return;
    if (two && !renderer.xr.isPresenting) drawPair(); else renderer.render(scene, camera);
  };
  const loop = () => { const now = performance.now(), dt = Math.min(0.1, (now - t0) / 1000); t0 = now; if (!closed) draw(dt); };
  // Made `still` (tests on machines that draw 3D by hand), everything moves as usual but nothing is painted until `frame` is called.
  const quiet = opts.still ? setInterval(() => { if (!closed) draw(0.05, false); }, 50) : undefined;
  if (!opts.still) renderer.setAnimationLoop(loop);

  const fit = () => {
    if (renderer.xr.isPresenting) return;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    if (two) { const b = boxes(); camera.aspect = b.w / Math.max(1, b.h); } else camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const watch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
  watch?.observe(canvas); fit();

  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  const ended = () => {
    session = null; kind = null; scenery.visible = true; renderer.setClearAlpha(1);
    // Back on the screen the person stands where they stood in the headset.
    camera.position.set(0, EYES, 0); camera.quaternion.identity(); pitch = 0;
    fit(); opts.onChange?.();
  };
  const vec = (v: Vector3): Vec => [v.x, v.y, v.z];
  const grips = [0, 1].map((i) => { const g = renderer.xr.getControllerGrip(i); g.userData.side = ''; g.addEventListener('connected', (e: any) => { g.userData.side = e.data?.handedness ?? ''; }); g.addEventListener('disconnected', () => { g.userData.side = ''; }); rig.add(g); return g; });
  // My own hands, so that I see where they are.
  for (const g of grips) g.add(new Mesh(handShape, skin));

  return {
    people(list) {
      const here = new Set(list.map((p) => p.id));
      for (const [id, b] of bodies) if (!here.has(id)) { drop(b); bodies.delete(id); }
      for (const p of list) {
        const b = bodies.get(p.id);
        if (!b) bodies.set(p.id, make(p));
        else if (b.who.name !== p.name) { const m = b.name.material; m.map?.dispose(); m.dispose(); b.root.remove(b.name); b.name = label(p.name); b.root.add(b.name); b.who = p; }
      }
    },
    place(id, pose) { const b = bodies.get(id); if (b) b.to = pose; },
    figure(id, picture, how) {
      const b = bodies.get(id); if (!b) return;
      dropFigure(b);
      if (!picture || !how) return;
      const tex = picture instanceof HTMLVideoElement ? new VideoTexture(picture) : new CanvasTexture(picture);
      tex.colorSpace = NoColorSpace; tex.minFilter = tex.magFilter = LinearFilter; tex.generateMipmaps = false;
      const rad = Math.PI / 360;
      const mat = new ShaderMaterial({ vertexShader: FIGURE_V, fragmentShader: FIGURE_F, side: DoubleSide, uniforms: { uMap: { value: tex }, uTan: { value: { x: Math.tan(how.wide * rad), y: Math.tan(how.high * rad) } }, uRange: { value: new Vector3(how.near, how.far, (how.near + how.far) / 2) }, uStep: { value: { x: 1 / GX, y: 1 / GY } }, uFloor: { value: how.floor ? new Vector4(how.floor.x, how.floor.y, how.floor.z, how.floor.h) : new Vector4(0, 1, 0, 0) }, uPx: { value: { x: 2 / HALF_W, y: 2 / HALF_H } }, uEdge: { value: Math.min(120, (0.12 / (how.far - how.near)) * (GREY_NEAR - GREY_FAR)) } } });
      const mesh = new Mesh(figureShape, mat); mesh.frustumCulled = false;
      b.root.add(mesh); b.fig = { mesh, tex, how }; b.small.visible = false;
    },
    speaking(ids) { for (const [id, b] of bodies) b.ring.visible = ids.has(id); },
    mine() {
      look();
      const at = onFloor(vec(eyes));
      const pose: Pose = { at, turn: [gaze.x, gaze.y, gaze.z, gaze.w], vr: !!kind };
      if (kind) for (const g of grips) {
        const s = g.userData.side as string; if ((s !== 'left' && s !== 'right') || !g.visible) continue;
        g.getWorldPosition(v3); g.getWorldQuaternion(q4);
        if (Math.hypot(v3.x - at[0], v3.y - at[1], v3.z - at[2]) > REACH - 0.05) continue;
        pose[s] = { at: vec(v3), turn: [q4.x, q4.y, q4.z, q4.w] };
      }
      return pose;
    },
    ears() { look(); return { at: vec(eyes), ahead: vec(ahead.set(0, 0, -1).applyQuaternion(gaze)), up: vec(side.set(0, 1, 0).applyQuaternion(gaze)) }; },
    whereIs(id) { const b = bodies.get(id); return b?.shown ? [b.at.x, b.at.y, b.at.z] : null; },
    asFigure: (id) => !!bodies.get(id)?.fig,
    floorOf: (id) => bodies.get(id)?.fig?.how.floor?.h ?? 0,
    walk(a, r) { stick = [Math.max(-1, Math.min(1, a)), Math.max(-1, Math.min(1, r))]; },
    async offers() {
      if (!xr?.isSessionSupported) return [];
      const got: Kind[] = [];
      for (const [k, mode] of [['vr', 'immersive-vr'], ['ar', 'immersive-ar']] as const) { try { if (await xr.isSessionSupported(mode)) got.push(k); } catch { /* not allowed here */ } }
      return got;
    },
    async enter(k) {
      if (session || !xr) return;
      const s = await xr.requestSession(k === 'vr' ? 'immersive-vr' : 'immersive-ar', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      session = s; kind = k;
      s.addEventListener('end', ended);
      // In the person's own room only the people are drawn.
      scenery.visible = k === 'vr'; renderer.setClearAlpha(k === 'vr' ? 1 : 0);
      // The headset says where the eyes are over the floor; the camera must not add its own height to that.
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
      await renderer.xr.setSession(s);
      opts.onChange?.();
    },
    leave() { void session?.end().catch(() => {}); },
    inside: () => kind,
    pair(way, size) { two = way; if (size) wide = Math.max(80, size); fit(); },
    paired: () => two,
    fit,
    frame(dt) { draw(dt); },
    close() {
      if (closed) return; closed = true;
      renderer.setAnimationLoop(null); if (quiet) clearInterval(quiet); void session?.end().catch(() => {});
      watch?.disconnect();
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', moved); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      for (const b of bodies.values()) drop(b);
      bodies.clear();
      scene.traverse((o: Object3D) => { const m = o as Mesh; m.geometry?.dispose?.(); const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of mats) { (x as MeshLambertMaterial).map?.dispose?.(); x.dispose(); } });
      renderer.dispose();
    },
  };
}
