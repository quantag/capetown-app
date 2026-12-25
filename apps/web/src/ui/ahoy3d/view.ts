// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Fog, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Shape, SRGBColorSpace, Texture, Vector3, WebGLRenderer, type Material } from 'three';
import { HARBOUR, HP, ROCKS, SEA, STORM_S, gunAt, landing, newPorts, rangeOf, type Game } from '../../lib/games/ahoy';
import type { View } from '../ahoyView';
import { TAU, anchor, canvas, texture } from './paint';
import { CapsuleGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, Kit, cloudOf, cutTo, lathe, put, sheet, type P3 } from './bits';
import { buildIsle, buildRock } from './isle';
import { buildPirate } from './pirate';
import { sky } from './sky';
import { DECK, buildShip } from './ship';
import { stuff } from './stuff';
import { SWELL, afloat, clock, disc, swell, water } from './water';

/** 0: everything. 1: softer shadows, fewer points. 2: no shadows, a simple sea, for slow phones. What a device could not keep up with once is not tried again. */
let known = -1;
const DOTS = [2, 1.5, 1];

/** Thrown inside the building when the window was closed meanwhile. */
const CLOSED = new Error('closed');

/**
 * The picture of the pirate game with real light: the same game, drawn with WebGL on `gl`; names, hearts and the map go
 * on `over`. It is built piece by piece, and the browser may draw and answer in between: `told` hears how far it is
 * (0 to 1) and says whether to go on. `heavens` is the baked sky; `first` is the game that will be shown.
 */
export async function ahoy3d(over: HTMLCanvasElement, gl: HTMLCanvasElement, context: WebGL2RenderingContext, heavens: Promise<HTMLImageElement | null>, first: () => Game | null, told: (done: number) => boolean): Promise<View & { dispose(): void }> {
  const PIECES = 17; let piece = 0, since = performance.now();
  const breathe = () => new Promise<void>((ok) => { const go = () => { clearTimeout(t); setTimeout(ok); }, t = setTimeout(ok, 120); requestAnimationFrame(go); });
  const rest = async (say = Math.min(0.99, ++piece / PIECES)) => { if (!told(say)) { renderer.dispose(); renderer.forceContextLoss(); throw CLOSED; } if (performance.now() - since > 12) { await breathe(); since = performance.now(); } };
  const weigh = (q: Object3D) => { let n = 0; q.traverse((o) => { if (o instanceof Mesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o instanceof InstancedMesh ? o.count : 1); }); return Math.round(n); };
  const dev = import.meta.env.DEV ? (window as unknown as { __ahoyLevel?: number }) : {};
  const hand = matchMedia('(pointer: coarse)').matches; if (known < 0) known = hand ? 1 : 0;
  let level = dev.__ahoyLevel ?? known;
  const renderer = new WebGLRenderer({ canvas: gl, context });
  // Asking every shader for its errors makes the browser wait for each one in turn.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.08; renderer.shadowMap.enabled = level < 2; renderer.shadowMap.type = PCFShadowMap;
  cutTo([0.8, 0.58, 0.45][level]);
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, 2, 3200), m = stuff(); await rest();
  const heaven = sky(renderer, scene, level, await heavens); await rest(); scene.fog = new Fog('#c4e9f7', 330, 1500);
  const ports0 = newPorts(), sea = water([...ports0.map((p) => ({ x: p.x, y: p.y, r: 53 })), ...ROCKS.map((r) => ({ x: r.x, y: r.y, r: r.palm ? r.r - 3 : r.r }))], 4, level); scene.add(sea.mesh); await rest();

  // Islands and rocks stand still.
  const isles: ReturnType<typeof buildIsle>[] = []; for (const [i, p] of ports0.entries()) { const q = buildIsle(m, i, i * 7); q.all.position.set(p.x, 0, p.y); q.all.rotation.y = -p.a; scene.add(q.all); isles.push(q); await rest(); }
  const rocks = ROCKS.map((r, i) => { const q = buildRock(m, r.r, !!r.palm, i * 5 + 2); q.position.set(r.x, 0, r.y); q.rotation.y = i * 1.7; scene.add(q); return q; });
  await rest();

  // Paint on the water: pools, rings. Each is a net of points that lies on the waves.
  const onSea = (frag: string, uniforms: Record<string, { value: unknown }>, net: BufferGeometry, order: number) => { const mesh = new Mesh(net, new ShaderMaterial({ uniforms: { uTime: clock, ...uniforms }, transparent: true, depthWrite: false, side: DoubleSide, vertexShader: `uniform float uTime; varying vec2 vP; ${SWELL} void main() { vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); w.y = swell(w.xz, uTime) + .16; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .0006 * gl_Position.w; }`, fragmentShader: `uniform float uTime; varying vec2 vP; ${frag}` })); mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh); return mesh; };
  const mark = texture(canvas(256, 256, (c, w) => anchor(c, w / 2, w / 2, w * 0.42, '#fff')), { repeat: false }), net = disc(14, 40, 0.06, 1), rich = m.rich.map((c) => new Color(c));
  const pools = ports0.map((p) => { const q = onSea(`uniform vec3 uCol, uTaker; uniform float uProg, uHot, uTurn; uniform sampler2D uMark;
    void main() { float r = length(vP), a = atan(vP.y, vP.x); vec3 c = mix(uCol, vec3(.45, .85, 1.0), .12); float al = mix(.26, .44, uHot) * smoothstep(1.0, .93, r) + smoothstep(.72, 1.0, r) * .16;
      for (int k = 0; k < 3; k++) { float u = fract(uTime * .22 + float(k) / 3.0), q = 1.0 - u * .8; float l = smoothstep(.014, .0, abs(r - q)) * sin(u * 3.14159) * mix(.3, .8, uHot); c = mix(c, vec3(.8, .96, 1.0), l); al = max(al, l * .8); }
      if (uProg > 0.0) { float w = mod(a - uTurn + 9.42478, 6.28318) / 6.28318; if (w < uProg && r < .955) { c = mix(uTaker, vec3(1.0), .06); al = .66; } if (r < .955 && abs(w - uProg) * r * 6.28 < .02) { c = vec3(1.0); al = .95; } }
      float cs = cos(uTurn), sn = sin(uTurn); vec2 q = vec2(-vP.x * sn + vP.y * cs, vP.x * cs + vP.y * sn) / .84 + .5; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float t = texture2D(uMark, q).a; c = mix(c, vec3(.97, .99, 1.0), t * .92); al = max(al, t * .86); }
      gl_FragColor = vec4(c, al);
      #include <colorspace_fragment>
    }`, { uCol: { value: rich[0] }, uTaker: { value: rich[0] }, uProg: { value: 0 }, uHot: { value: 1 }, uTurn: { value: 0 }, uMark: { value: mark } }, net, 1); q.position.set(p.hx, 0, p.hy); q.scale.setScalar(HARBOUR); return q; });
  const ringShader = `uniform vec3 uCol; uniform float uGo, uFill; void main() { float r = length(vP), w = .02, e = max(smoothstep(w, w * .55, abs(r - .56)), smoothstep(w, w * .55, abs(r - (.56 + uGo * .4)))), h = max(smoothstep(w * 2.0, 0.0, abs(r - .56)), smoothstep(w * 2.0, 0.0, abs(r - (.56 + uGo * .4)))) * .45; vec3 c = mix(uCol, vec3(1.0, .93, .85), smoothstep(w * .5, 0.0, abs(r - .56)) * .55); float al = max(max(e, h), r < .56 ? uFill : 0.0); if (al < .01) discard; gl_FragColor = vec4(r < .53 && e < .1 ? uCol * .55 : c, al);
      #include <colorspace_fragment>
    }`;
  const ring = (col: string) => { const q = onSea(ringShader, { uCol: { value: new Color(col) }, uGo: { value: 0 }, uFill: { value: 0.38 } }, net, 3); q.visible = false; return q; }, reds = Array.from({ length: 4 }, () => ring('#ff2a20')), aim = ring('#ffe640');
  const dots = new InstancedMesh(new SphereGeometry(0.55, 10, 8), new MeshStandardMaterial({ color: '#ffe640', emissive: '#ffb400', emissiveIntensity: 0.8 }), 11); dots.frustumCulled = false; dots.visible = false; scene.add(dots);

  // Buoys round every harbour with a striped float between them, and the red and white ones at the edge of the sea.
  const o = new Object3D(), many = (g: BufferGeometry, mat: Material, n: number) => { const q = new InstancedMesh(g, afloat(mat), n); q.frustumCulled = false; scene.add(q); return q; }, each = 10, all = each * 4, SEG = 40;
  const glossy = (c: string) => new MeshStandardMaterial({ color: c, roughness: 0.32 }), bodyG = lathe([[0, -1.2], [2.9, -1], [3.2, 0], [3, 0.7], [2.7, 1.4]], 22), topG = lathe([[2.2, 3.2], [1.6, 4.3], [0.7, 5], [0, 5.2]], 22), bandG = lathe([[2.72, 1.4], [2.55, 2.3], [2.2, 3.2]], 22);
  const buoys = { low: many(bodyG, glossy('#ffffff'), all), top: many(topG, glossy('#ffffff'), all), band: many(bandG, glossy('#fff8ea'), all), foot: many(put(new TorusGeometry(3.15, 0.34, 7, 24), [0, -0.1, 0], [Math.PI / 2, 0, 0]), glossy('#fff8ea'), all), pole: many(put(new CylinderGeometry(0.2, 0.2, 6, 8), [0, 8, 0]), m.iron.clone(), all), flag: many(put(sheet(5, 2, (u, v) => [0.2 + u * 5, 11 - v * 3.2 * (1 - u) - u * 1.6, Math.sin(u * 4) * 0.3]), [0, 0, 0]), Object.assign(glossy('#ffffff'), { side: DoubleSide }), all), a: many(put(new CapsuleGeometry(0.85, 6.2, 4, 10), [0, 0.35, 0], [Math.PI / 2, 0, 0]), glossy('#ffffff'), SEG * 2), b: many(put(new CapsuleGeometry(0.85, 6.2, 4, 10), [0, 0.35, 0], [Math.PI / 2, 0, 0]), glossy('#fff8ea'), SEG * 2) };
  ports0.forEach((p, n) => {
    for (let k = 0; k < each; k++) { const a = p.a + Math.PI + (k - 4.5) * 0.46; o.position.set(p.hx + Math.cos(a) * HARBOUR, 0, p.hy + Math.sin(a) * HARBOUR); o.rotation.set(0, k * 1.9, 0); o.scale.setScalar(0.82); o.updateMatrix(); for (const q of [buoys.low, buoys.top, buoys.band, buoys.foot, buoys.pole, buoys.flag]) q.setMatrixAt(n * each + k, o.matrix); }
    for (let k = 0; k < SEG; k++) { const a = p.a + k / SEG * TAU; o.position.set(p.hx + Math.cos(a) * HARBOUR, 0, p.hy + Math.sin(a) * HARBOUR); o.rotation.set(0, -a, 0); o.scale.set(1, 1, 0.98); o.updateMatrix(); (k % 2 ? buoys.a : buoys.b).setMatrixAt(n * SEG / 2 + (k >> 1), o.matrix); }
  });
  const paintPort = (n: number, i: number) => { for (let k = 0; k < each; k++) for (const q of [buoys.low, buoys.top, buoys.flag]) q.setColorAt(n * each + k, rich[i]); for (let k = 0; k < SEG / 2; k++) buoys.a.setColorAt(n * SEG / 2 + k, rich[i]); for (const q of [buoys.low, buoys.top, buoys.flag, buoys.a]) if (q.instanceColor) q.instanceColor.needsUpdate = true; };
  const edge = many(lathe([[0, -1], [2.2, -0.8], [2.4, 0.4], [1.4, 2.4], [0, 3]], 14), glossy('#ffffff'), 40); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; o.position.set(Math.cos(a) * (SEA + 14), 0, Math.sin(a) * (SEA + 14)); o.rotation.set(0, 0, 0); o.scale.setScalar(1.2); o.updateMatrix(); edge.setMatrixAt(i, o.matrix); edge.setColorAt(i, new Color(i % 2 ? '#ffffff' : '#ef3a2a')); }

  // The arrow over a harbour that can be taken: enamel in a golden frame.
  const arrowShape = (k: number) => { const s = new Shape(); s.moveTo(-1.5 - k, 6 + k); s.lineTo(1.5 + k, 6 + k); s.lineTo(1.5 + k, 1 + k); s.lineTo(4.3 + k * 2.3, 1 + k); s.lineTo(0, -4 - k * 1.45); s.lineTo(-4.3 - k * 2.3, 1 + k); s.lineTo(-1.5 - k, 1 + k); s.closePath(); return s; };
  const frameG = new ExtrudeGeometry(arrowShape(0.55), { depth: 1, bevelSize: 0.3, bevelThickness: 0.4, bevelSegments: 3 }), coreG = new ExtrudeGeometry(arrowShape(-0.1), { depth: 2.1, bevelSize: 0.25, bevelThickness: 0.35, bevelSegments: 3 }); frameG.translate(0, 0, -0.5); coreG.translate(0, 0, -1.05);
  const arrows = ports0.map((p) => { const g = new Group(), core = new Mesh(coreG, m.tint[0]); g.add(new Mesh(frameG, m.gold), core); g.position.set(p.hx, 40, p.hy); scene.add(g); return { g, core }; });
  await rest();

  // Ships with their pirates. Whose ship is seen from behind is only known when the game starts, so that one is built then.
  type Boat = ReturnType<typeof buildShip> & { crew: ReturnType<typeof buildPirate>; own: boolean; fade: Material[] };
  const boats: (Boat | undefined)[] = [undefined, undefined, undefined, undefined];
  const boat = (i: number, own: boolean): Boat => {
    const had = boats[i]; if (had && had.own === own) return had;
    if (had) { scene.remove(had.all); had.all.traverse((q) => { if (q instanceof Mesh) q.geometry.dispose(); }); had.barrel.dispose(); }
    const s = buildShip(m, i, own), crew = buildPirate(m, i); crew.all.position.set(...s.foot); crew.all.scale.setScalar(own ? 0.82 : 0.95); s.all.add(crew.all); s.all.rotation.order = 'YZX'; scene.add(s.all);
    return boats[i] = Object.assign(s, { crew, own, fade: [] });
  };
  { const me = first()?.me ?? 0; for (let i = 0; i < 4; i++) { boat(i, i === me); await rest(); } }
  const shots = Array.from({ length: 16 }, () => { const q = new Mesh(new SphereGeometry(1.75, 18, 14), m.iron); q.castShadow = true; q.visible = false; scene.add(q); return q; });
  // Animals: a dolphin and its calf that jump, octopuses that look at you and dive, a turtle, gulls.
  const dolphin = (() => { const k = new Kit(); k.add(m.dolphin, sheet(14, 14, (a, v) => { const x = 6 - v * 12, w = 1.7 * Math.sin(Math.min(1, v * 1.06 + 0.03) * Math.PI) ** 0.72, q = -a * TAU; return [x, Math.sin(q) * w - (v - 0.45) ** 2 * 3, Math.cos(q) * w * 0.85]; }), put(new SphereGeometry(1, 12, 8), [6.3, -0.7, 0], [0, 0, 0], [1.3, 0.35, 0.5]), put(new SphereGeometry(1, 12, 8), [-0.4, 2, 0], [0, 0, 0.6], [0.6, 1.5, 0.16]), put(new SphereGeometry(1, 12, 8), [-6.4, -1, 0], [0, 0, 0], [1.1, 0.2, 2.5])); k.add(m.belly, put(new SphereGeometry(1, 16, 10), [1.4, -0.75, 0], [0, 0, 0.05], [4.1, 1.1, 1.15])); for (const z of [-1, 1]) { k.add(m.dolphin, put(new SphereGeometry(1, 10, 8), [1.8, -1.2, z * 1.6], [z * 0.6, 0, 0.5], [0.6, 0.18, 1.3])); k.add(m.black, put(new SphereGeometry(0.24, 8, 6), [4.4, -0.15, z * 1.13])); } return k.build(); })();
  const pod = [1, 0.7].map((s) => { const g = dolphin.clone(); g.scale.setScalar(s); g.visible = false; g.rotation.order = 'YZX'; scene.add(g); return g; }), leap = { x: 0, y: 0, h: 0, t: 9 }; let leapAt = 2.5;
  const octo = ([[150, -210], [-230, 130], [40, 300], [-90, -330], [330, 60]] as const).map(([x, y], n) => { const mat = new MeshStandardMaterial({ color: ['#ef5f92', '#9a6fe6', '#ff8a45', '#35b6a0', '#ef5f92'][n], roughness: 0.32 }), k = new Kit(); k.add(mat, put(new SphereGeometry(4.6, 24, 18), [0, 3.6, 0], [0, 0, 0], [0.95, 1.12, 1])); for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; k.add(mat, put(new CapsuleGeometry(0.95, 4.6, 5, 10), [Math.cos(a) * 6.6, 0.6, Math.sin(a) * 6.6], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5])); } for (const z of [-1.7, 1.7]) { k.add(m.white, put(new SphereGeometry(1.3, 14, 10), [3.6, 4.2, z], [0, 0, 0], [0.6, 1.1, 1])); k.add(m.black, put(new SphereGeometry(0.66, 12, 8), [4.32, 4.2, z], [0, 0, 0], [0.4, 1.1, 1])); } k.add(m.black, put(new TorusGeometry(0.8, 0.16, 6, 14, Math.PI), [4.45, 2.6, 0], [0, Math.PI / 2, Math.PI])); const g = k.build(); g.position.set(x, 0, y); scene.add(g); return g; });
  const turtle = (() => { const k = new Kit(); k.add(m.green, put(new SphereGeometry(1, 12, 8), [3.4, 0.2, 0], [0, 0, 0], [1.1, 0.75, 0.8]), ...[[1.8, 2.4, 0.5], [1.8, -2.4, -0.5], [-2, 2, 1], [-2, -2, -1]].map(([x, z, a]) => put(new SphereGeometry(1, 10, 6), [x, 0, z], [0, a, 0], [0.7, 0.16, 1.5]))); k.add(m.nut, put(new SphereGeometry(2.6, 18, 10, 0, TAU, 0, Math.PI / 2), [0, 0, 0], [0, 0, 0], [1.1, 0.55, 0.95])); for (const z of [-0.6, 0.6]) k.add(m.black, put(new SphereGeometry(0.16, 6, 6), [4, 0.5, z])); const g = k.build(); scene.add(g); return g; })();
  // Fish just under the surface, seen through it.
  const fishT = ['#ffd23a', '#ff8a3a', '#ff5f7d'].map((col) => texture(canvas(128, 64, (q) => { q.translate(60, 32); q.fillStyle = col; q.beginPath(); q.moveTo(44, 0); q.quadraticCurveTo(10, -30, -30, -3); q.lineTo(-54, -20); q.lineTo(-46, 0); q.lineTo(-54, 20); q.lineTo(-30, 3); q.quadraticCurveTo(10, 30, 44, 0); q.fill(); q.fillStyle = 'rgba(20,30,60,.75)'; for (const x of [-14, 2, 18]) q.fillRect(x, -15 + Math.abs(x - 4) * 0.4, 6, 30 - Math.abs(x - 4) * 0.8); q.beginPath(); q.arc(32, -4, 3.4, 0, TAU); q.fill(); }), { repeat: false }));
  const fish = Array.from({ length: level > 1 ? 0 : 18 }, (_, i) => { const q = onSea('uniform sampler2D uPic; void main() { vec4 q = texture2D(uPic, vec2(vP.x + .5, .5 - vP.y)); gl_FragColor = vec4(mix(q.rgb, vec3(.05, .55, .7), .32), q.a * .72); }', { uPic: { value: fishT[Math.floor(i / 6)] } }, put(new PlaneGeometry(1, 1, 4, 1), [0, 0, 0], [-Math.PI / 2, 0, 0]), 0); q.scale.set(5.4, 1, 2.7); return q; });
  /** Brings a place that swims through the whole sea into a square round the ship. */
  const near = (v: number, mid: number, size: number) => mid + ((((v - mid) / size + 0.5) % 1) + 1) % 1 * size - size / 2;
  const gullM = new MeshStandardMaterial({ color: '#ffffff', side: DoubleSide, roughness: 0.8 }), gulls = Array.from({ length: 6 }, (_, i) => { const g = new Group(), k = new Kit(); k.add(gullM, put(new SphereGeometry(1, 10, 8), [0, 0, 0], [0, 0, 0], [2.2, 0.6, 0.6])); k.add(m.gold, put(new SphereGeometry(0.3, 6, 6), [2.3, 0, 0], [0, 0, 0], [1.6, 0.6, 0.6])); g.add(k.build(false)); const w = [-1, 1].map((z) => { const q = new Mesh(sheet(4, 1, (u, v) => [0.8 - v * 1.8 * (1 - u * 0.6) - u * 0.7, u * 0.4, z * u * 4.6]), gullM); g.add(q); return q; }); scene.add(g); return { g, w, i }; });
  const bits = cloudOf(level > 1 ? 160 : 420); scene.add(bits.mesh);
  const blaze = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial({ color: '#ffd060', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); blaze.visible = false; scene.add(blaze);
  await rest();

  const c = over.getContext('2d')!;
  let W = 1, H = 1, camH = 0, camX = 0, camY = 0, set = false, shake = 0, flash = 0, look = 0, lastHp = HP, pace = 1 / 60, paceT = 0, sprayT = 0, smokeT = 0, storm = 0, dead = false, slow = 1;
  const seen = new WeakSet<object>(), eyesAt = new Vector3(), tmp = new Vector3();
  const fit = () => {
    const w = Math.max(1, over.clientWidth), h = Math.max(1, over.clientHeight), d = Math.min(2, window.devicePixelRatio || 1); W = Math.round(w * d); H = Math.round(h * d); if (over.width !== W || over.height !== H) { over.width = W; over.height = H; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DOTS[level] * slow)); renderer.setSize(w, h, false); camera.aspect = w / h;
    const tall = h > w, focal = tall ? h * 0.62 : Math.min(w * 0.72, h * 1.02); camera.fov = 2 * Math.atan(h / 2 / focal) * 180 / Math.PI; camera.updateProjectionMatrix(); bits.scale.value = focal * renderer.getPixelRatio(); camera.userData = { tall, pitch: Math.atan((0.5 - (tall ? 0.3 : 0.27)) * h / focal) };
  };
  fit();
  const reset = () => { set = false; shake = flash = look = 0; lastHp = HP; bits.clear(); };
  const lost = (e: Event) => { e.preventDefault(); dead = true; }, found = () => { dead = false; fit(); }; gl.addEventListener('webglcontextlost', lost); gl.addEventListener('webglcontextrestored', found);
  const R = () => Math.random() - 0.5;
  const splash = (x: number, z: number, big: number) => { for (let i = 0; i < 26 * big; i++) { const a = Math.random() * TAU, s = Math.random() * 9 * big; bits.add([x, 0.5, z], [Math.cos(a) * s, 15 + Math.random() * 20 * big, Math.sin(a) * s], 0.7 + Math.random() * 0.6, 2 + Math.random() * 2.6, '#f4fcff', 0.95, 42, 2); } for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; bits.add([x, 0.8, z], [Math.cos(a) * 14, 1, Math.sin(a) * 14], 0.8, 3.2, '#e4f7ff', 0.8, 0, 4); } };

  const draw = (g: Game, dt: number, now: number, names?: (string | undefined)[]) => {
    if (dead) return;
    clock.value += dt; const t = clock.value;
    // Slow for more than a second: a simpler picture from now on.
    if (dt > 0 && dev.__ahoyLevel === undefined) { pace += (dt - pace) * 0.05; paceT += dt; if (paceT > 1.5 && pace > 1 / 40) { paceT = 0; pace = 1 / 60; if (level < 2) { level++; known = Math.max(known, level); if (level === 2) heaven.light.castShadow = false; fit(); } else if (slow > 0.7) { slow -= 0.15; fit(); } } }
    const eyes = g.watch ?? g.me, me = g.ships[eyes]; if (!set) { set = true; camH = me.h; camX = me.x; camY = me.y; lastHp = me.hp; }
    const jump = Math.hypot(me.x - camX, me.y - camY) > 60, ease = jump ? 1 : Math.min(1, dt * 9); camX += (me.x - camX) * ease; camY += (me.y - camY) * ease; camH += Math.atan2(Math.sin(me.h - camH), Math.cos(me.h - camH)) * (jump ? 1 : Math.min(1, dt * 4.5));
    if (me.hp < lastHp) { shake = 1; flash = 1; } lastHp = me.hp; shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 2.2); look = Math.max(0, look - dt);
    const { tall, pitch } = camera.userData as { tall: boolean; pitch: number }, back = tall ? 42 : 37, high = tall ? 29 : 25, fx = Math.cos(camH), fy = Math.sin(camH);
    eyesAt.set(camX - fx * back, high + Math.sin(t * 1.3) * 0.25, camY - fy * back); camera.position.copy(eyesAt); camera.rotation.set(-pitch + Math.sin(now / 21) * shake * 0.012, -camH - Math.PI / 2, Math.sin(t * 0.7) * 0.006 + me.turn * 0.012, 'YXZ'); camera.updateMatrixWorld();
    sea.mesh.position.set(eyesAt.x, 0, eyesAt.z); heaven.follow(eyesAt, camX + fx * 45, camY + fy * 45);
    const inside = (x: number, y: number, r: number) => Math.hypot(x - eyesAt.x, y - eyesAt.z) < r + 5;
    smokeT -= dt; sprayT -= dt; const puffs = smokeT <= 0, spray = sprayT <= 0; if (puffs) smokeT = 0.28; if (spray) sprayT = level > 1 ? 0.09 : 0.04;

    g.ports.forEach((p, n) => {
      const q = isles[n], hot = p.owner !== eyes, d = Math.hypot(p.hx - me.x, p.hy - me.y); q.all.visible = !inside(p.x, p.y, 50); if (q.all.userData.of !== p.owner) { q.all.userData.of = p.owner; q.own(p.owner); paintPort(n, p.owner); arrows[n].core.material = m.tint[p.owner]; }
      if (d < 520) q.live(t); q.gun.rotation.y = p.a - p.aim; q.gun.position.y = isleY(q); q.tubeG.rotation.z = p.quiet > 0 ? -0.24 : 0.24; q.tubeG.position.x = p.fired < 0.35 ? -(1 - p.fired / 0.35) * 3.5 : 0;
      const u = (pools[n].material as ShaderMaterial).uniforms; u.uCol.value = rich[p.owner]; u.uTaker.value = rich[Math.max(0, p.taker)]; u.uProg.value = p.taker >= 0 ? p.prog : 0; u.uHot.value = hot ? 1 : 0; u.uTurn.value = camH;
      const w = arrows[n].g; w.visible = hot && d > HARBOUR + 25; if (w.visible) { const far = Math.max(1, d / 170); w.position.y = 33 + Math.sin(t * 3.2 + n) * 2.4 + far * 4; w.scale.setScalar(1.15 * far); w.rotation.y = -camH - Math.PI / 2 + Math.sin(t * 1.5) * 0.22; }
      if (puffs && d < 420) { q.all.updateMatrixWorld(); tmp.set(...q.chimney).applyMatrix4(q.all.matrixWorld); bits.add([tmp.x, tmp.y, tmp.z], [1.5 + R(), 5, 1 + R()], 3, 3, '#ffffff', 0.55, 0, 8); if (p.quiet > 0) { const s = gunAt(p); bits.add([s.x + R() * 5, 24, s.y + R() * 5], [R() * 3, 8, R() * 3], 1.8, 5, '#3c3a44', 0.75, 0, 9); } }
    });
    ROCKS.forEach((r, i) => { rocks[i].visible = !inside(r.x, r.y, r.r); });

    g.ships.forEach((s, i) => {
      const own = i === eyes, b = boat(i, own), gone = !s.alive; b.all.visible = !gone || s.down < 2.6; sea.set(i, { x: s.x, y: s.y, h: s.h, v: s.v, bend: s.v > 5 ? s.turn * 1.55 * (0.5 + 0.5 * s.v / 56) / s.v * 0.5 : 0, on: gone ? 0 : 1 }); if (!b.all.visible) return;
      const cs = Math.cos(s.h), sn = Math.sin(s.h), up = (k: number) => swell(s.x + cs * k, s.y + sn * k, t), roll = s.turn * 0.17 * s.v / 56 + (swell(s.x - sn * 6, s.y + cs * 6, t) - swell(s.x + sn * 6, s.y - cs * 6, t)) * 0.05 + (s.hurt < 0.6 ? Math.sin(s.hurt * 30) * 0.2 * (0.6 - s.hurt) : 0);
      b.all.position.set(s.x, swell(s.x, s.y, t) * 0.85 + 0.35 - (gone ? s.down * s.down * 3.4 : 0), s.y); b.all.rotation.set(-roll, -s.h, (up(10) - up(-10)) * 0.045 + s.v / 56 * 0.035 + (gone ? s.down * 0.32 : 0) + (s.fired < 0.3 ? 0.08 * (1 - s.fired / 0.3) : 0));
      b.all.scale.setScalar(s.safe > 0 && !gone ? 1 + Math.sin(t * 14) * 0.025 : 1); b.blow(t, s.v); b.holes.forEach((q, k) => { q.visible = HP - s.hp > k; });
      const burn = s.holding ? s.charge : 0, kick = s.fired < 0.25 ? (1 - s.fired / 0.25) * 2.8 : 0; b.gun.scale.setScalar(1 + burn * 0.16 + (burn > 0.98 ? Math.sin(t * 40) * 0.03 : 0)); b.gun.position.x = 4.4 - kick; b.barrel.emissive.setRGB(burn * 0.85, burn * burn * 0.16, 0);
      const cheer = own && look > 0; b.crew.all.rotation.y = cheer ? Math.PI * Math.min(1, look * 4) : 0; b.crew.pose(t, gone || cheer || s.hurt < 0.5, s.hurt < 0.8 || s.fired < 0.5, dt);
      const at = (x: number, y: number, z: number): P3 => { tmp.set(x, y, z).applyMatrix4(b.all.matrixWorld); return [tmp.x, tmp.y, tmp.z]; }; b.all.updateMatrixWorld();
      if (burn && spray) bits.add(at(2, DECK + 5.8, 0), [R() * 9, 7 + Math.random() * 6, R() * 9], 0.35, 1.1 + Math.random(), Math.random() < 0.5 ? '#ffe05a' : '#ff7a1a', 1, 16);
      if (spray && !gone && s.v > 14 && Math.hypot(s.x - camX, s.y - camY) < 260) for (const z of [1, -1]) { const k = s.v / 56; bits.add(at(10.5 + R() * 2, 0.6, z * 1.6), [cs * s.v * 0.55 - sn * z * (7 + Math.random() * 6) * k, (5 + Math.random() * 8) * k, sn * s.v * 0.55 + cs * z * (7 + Math.random() * 6) * k], 0.6 + Math.random() * 0.4, 1.2 + Math.random() * 1.7, '#f3fbff', 0.8, 19, 2.6); }
      if (puffs && s.alive && s.hp === 1) bits.add(at(-3, 7, 2), [R() * 3, 8, R() * 3], 1.7, 3, '#35343d', 0.6, 0, 8);
      if (gone && spray) bits.add([s.x + R() * 20, 0.5, s.y + R() * 20], [R() * 4, 5 + Math.random() * 7, R() * 4], 0.8, 2, '#ffffff', 0.8, 12, 3);
    });
    shots.forEach((q, k) => { const b = g.balls[k]; q.visible = !!b; if (b) { q.position.set(b.x, b.z + (b.gun !== undefined ? 16 * Math.max(0, 1 - b.t / b.T) : 3 * Math.max(0, 1 - b.t / b.T)), b.y); if (spray) bits.add([q.position.x, q.position.y, q.position.z], [0, 1, 0], 0.55, 2, '#e8edf2', 0.4, 0, 2.5); } });
    let red = 0; for (const b of g.balls) if (b.gun !== undefined && red < reds.length) { const left = b.T - b.t, q = reds[red++]; q.visible = true; q.position.set(b.x + b.vx * left, 0, b.y + b.vy * left); q.scale.setScalar(12 / 0.56); (q.material as ShaderMaterial).uniforms.uGo.value = left / b.T; } for (; red < reds.length; red++) reds[red].visible = false;
    const aiming = me.alive && me.holding && g.phase === 'play'; aim.visible = dots.visible = aiming;
    if (aiming) { const l = landing(me, me.charge), ox = me.x + Math.cos(me.h) * 14, oy = me.y + Math.sin(me.h) * 14, top = 4 + 26 * me.charge; aim.position.set(l.x, 0, l.y); aim.scale.setScalar(12 / 0.56); (aim.material as ShaderMaterial).uniforms.uFill.value = 0.14; (aim.material as ShaderMaterial).uniforms.uGo.value = 0; for (let n = 1; n < 12; n++) { const u = n / 12; o.position.set(ox + (l.x - ox) * u, 8 * (1 - u) + top * 4 * u * (1 - u), oy + (l.y - oy) * u); o.rotation.set(0, 0, 0); o.scale.setScalar(0.8 + 1.1 * u); o.updateMatrix(); dots.setMatrixAt(n - 1, o.matrix); } dots.instanceMatrix.needsUpdate = true; }

    // What happened since the last picture: every effect of the rules is turned into fire, smoke and water once.
    blaze.visible = false;
    for (const f of g.fx) {
      if (f.kind === 'hit' && f.t < 0.13) { blaze.visible = true; blaze.position.set(f.x, f.z + 3, f.y); blaze.scale.setScalar(3 + f.t * 55); (blaze.material as MeshBasicMaterial).opacity = 1 - f.t / 0.13; }
      if (seen.has(f)) continue; seen.add(f); if (f.t > 0.3) continue;
      if (f.kind === 'splash') splash(f.x, f.y, 1);
      else if (f.kind === 'smoke') { const isle = f.z > 10; for (let i = 0; i < 12; i++) bits.add([f.x + R() * 2, f.z + (isle ? 9 : 4), f.y + R() * 2], [R() * 12, 3 + Math.random() * 6, R() * 12], 0.9 + Math.random() * 0.6, 3 + Math.random() * 2, i % 3 ? '#f2f0ec' : '#b9b4b0', 0.75, 0, 9); for (let i = 0; i < 7; i++) bits.add([f.x, f.z + (isle ? 9 : 4), f.y], [R() * 26, R() * 16 + 4, R() * 26], 0.22, 5, '#ffc84a', 1); }
      else { const hot = f.kind === 'hit'; for (let i = 0; i < (hot ? 20 : 9); i++) bits.add([f.x + R() * 4, f.z + 2, f.y + R() * 4], [R() * 24, 6 + Math.random() * 14, R() * 24], 0.5 + Math.random() * 0.5, 4 + Math.random() * 3, hot ? (['#ffdf6b', '#ff9a2a', '#ff5a1a'] as const)[i % 3] : '#dcc08a', 0.95, 8, 5); for (let i = 0; i < 12; i++) bits.add([f.x, f.z + 3, f.y], [R() * 12, 7 + Math.random() * 9, R() * 12], 1.4 + Math.random(), 4, hot ? '#46424a' : '#c9b48c', 0.6, 0, 11); if (hot) for (let i = 0; i < 16; i++) bits.add([f.x, f.z + 3, f.y], [R() * 40, 14 + Math.random() * 20, R() * 40], 1.1, 1.3, '#8a4f24', 1, 46); }
    }
    // The animals.
    const dry = (x: number, y: number) => Math.hypot(x, y) < SEA && g.ports.every((p) => Math.hypot(p.x - x, p.y - y) > 82) && ROCKS.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + 20);
    leapAt -= dt; leap.t += dt; if (leapAt <= 0) { leapAt = 4.5 + Math.random() * 4; const a = camH + R() * 0.9, d = 90 + Math.random() * 90, x = camX + Math.cos(a) * d, y = camY + Math.sin(a) * d; if (dry(x, y)) { leap.x = x; leap.y = y; leap.h = camH + (Math.random() < 0.5 ? 1 : -1) * (1.2 + Math.random() * 0.6); leap.t = 0; splash(x - Math.cos(leap.h) * 17, y - Math.sin(leap.h) * 17, 0.6); } }
    pod.forEach((q, i) => { const u = (leap.t - i * 0.35) / 1.5; q.visible = u > 0 && u < 1.1; if (!q.visible) return; const w = (u - 0.5) * 36 - i * 7; q.position.set(leap.x + Math.cos(leap.h) * w + i * 12, Math.sin(u * Math.PI) * 13 - 2, leap.y + Math.sin(leap.h) * w + i * 12); q.rotation.set(0, -leap.h, (0.5 - u) * 2); if (u > 0.97 && !q.userData.in) splash(q.position.x, q.position.z, 0.6); q.userData.in = u > 0.97; });
    octo.forEach((q, n) => { const close = Math.min(...g.ships.filter((s) => s.alive).map((s) => Math.hypot(s.x - q.position.x, s.y - q.position.z)), 999), to = close < 46 ? -14 : -1.2 + Math.sin(t * 0.8 + n * 2) * 0.8; q.position.y += (to + swell(q.position.x, q.position.z, t) - q.position.y) * Math.min(1, dt * 3); q.rotation.y = -Math.atan2(eyesAt.z - q.position.z, eyesAt.x - q.position.x); });
    { const x = near(t * 5, camX, 260), y = near(t * 2.2 + 40, camY, 260); turtle.visible = dry(x, y); turtle.position.set(x, swell(x, y, t) - 0.2, y); turtle.rotation.y = -Math.atan2(2.2, 5); turtle.rotation.x = Math.sin(t * 2) * 0.1; }
    fish.forEach((q, i) => { const s = Math.floor(i / 6), a = s * 2.1 + 0.5, k = i % 6, x = near(Math.cos(a) * t * 7 + s * 70 + (k % 3) * 9 + Math.sin(t * 0.7 + k) * 2, camX, 190), y = near(Math.sin(a) * t * 7 + s * 40 + Math.floor(k / 3) * 8 + (k % 3) * 4 + Math.cos(t * 0.6 + k) * 2, camY, 190); q.visible = dry(x, y); q.position.set(x, 0, y); q.rotation.y = -a + Math.sin(t * 7 + k) * 0.13; });
    if (g.t > STORM_S - 4 || storm > 0) { const to = g.phase === 'ready' ? 0 : Math.max(0, Math.min(1, (g.t - STORM_S + 4) / 8)); if (to !== storm) { storm = to; heaven.gloom(storm); sea.storm(storm); } }
    gulls.forEach(({ g: q, w, i }) => { const a = t * (0.12 + i * 0.015) + i * 1.3, r = 70 + i * 26; q.position.set(camX + fx * 190 + Math.cos(a) * r, 52 + i * 7 + Math.sin(t + i) * 3, camY + fy * 190 + Math.sin(a) * r); q.rotation.y = -(a + Math.PI / 2); q.scale.setScalar(1.3); const f = Math.sin(t * (6 + i * 0.4)) * (Math.sin(t * 0.6 + i) > -0.2 ? 0.55 : 0.08); w[0].rotation.x = f + 0.15; w[1].rotation.x = -f - 0.15; });
    bits.tick(dt); renderer.render(scene, camera); hud(g, eyes, names);
    if (import.meta.env.DEV) (window as unknown as { __ahoyInfo?: unknown }).__ahoyInfo = { ...renderer.info.render, level, slow, isle: weigh(isles[0].all), ships: boats.map((b) => b && weigh(b.all)), crew: boats.map((b) => b && weigh(b.crew.all)), sea: weigh(sea.mesh), rock: weigh(rocks[0]), buoys: Object.values(buoys).reduce((n, b) => n + weigh(b), 0), octo: weigh(octo[0]) };
  };
  const isleY = (q: (typeof isles)[number]) => q.muzzle[1] - 0.4;

  // Everything that is written over the picture.
  const proj = (x: number, y: number, z: number) => { tmp.set(x, z, y).project(camera); return tmp.z > 1 || tmp.z < -1 ? null : { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H }; };
  let board: HTMLCanvasElement | undefined;
  const bead = (x: number, y: number, r: number, col: string, on: boolean) => { c.beginPath(); c.arc(x, y, r * 1.28, 0, TAU); c.fillStyle = '#3a2408'; c.fill(); c.beginPath(); c.arc(x, y, r * 1.14, 0, TAU); c.fillStyle = '#f0b93e'; c.fill(); const q = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); q.addColorStop(0, on ? '#ffffff' : '#c3ccd8'); q.addColorStop(0.35, on ? col : '#76808f'); q.addColorStop(1, on ? col : '#525b69'); c.beginPath(); c.arc(x, y, r * 0.92, 0, TAU); c.fillStyle = q; c.fill(); };
  const hud = (g: Game, eyes: number, names?: (string | undefined)[]) => {
    const px = Math.max(1, Math.min(W, H) / 380), me = g.ships[eyes]; c.clearRect(0, 0, W, H);
    g.ships.forEach((s, i) => { if (i === eyes || !s.alive) return; const p = proj(s.x, s.y, 31); if (!p) return; const r = 5.2 * px, y = Math.max(p.y, r * 4); for (let k = 0; k < HP; k++) bead(p.x + (k - 1) * r * 2.9, y, r, m.rich[i], k < s.hp); const nm = names?.[i]; if (nm) { c.font = `700 ${Math.round(12 * px)}px system-ui, sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = px * 3; c.strokeStyle = 'rgba(20,28,40,.75)'; c.strokeText(nm.slice(0, 18), p.x, y - r * 2.4); c.fillStyle = '#fff'; c.fillText(nm.slice(0, 18), p.x, y - r * 2.4); } });
    if (me.holding && g.phase === 'play') { const w = Math.min(W * 0.44, 190 * px), h = 9 * px, x = W / 2 - w / 2, y = H * 0.93; c.beginPath(); c.roundRect(x - px * 3, y - px * 3, w + px * 6, h + px * 6, h); c.fillStyle = '#c98f2a'; c.fill(); c.beginPath(); c.roundRect(x - px * 1.5, y - px * 1.5, w + px * 3, h + px * 3, h); c.fillStyle = '#231a14'; c.fill(); const q = c.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, '#ffe95a'); q.addColorStop(0.6, '#ff9d20'); q.addColorStop(1, '#ff3a20'); c.beginPath(); c.roundRect(x, y, Math.max(h, w * me.charge), h, h / 2); c.fillStyle = q; c.fill(); }
    if (flash > 0) { const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7); v.addColorStop(0, 'rgba(255,60,40,0)'); v.addColorStop(1, `rgba(255,60,40,${0.5 * flash})`); c.fillStyle = v; c.fillRect(0, 0, W, H); }
    // The map in its brass frame. The frame is painted once.
    const mr = Math.max(38 * px, Math.min(W, H) * 0.142), edgeW = mr * 0.13, mx = W - mr - edgeW * 1.9, my = mr + edgeW * 1.9, sc = mr * 0.96 / (SEA + 30), ch = Math.cos(camH), sh = Math.sin(camH), size = Math.ceil((mr + edgeW * 1.9) * 2);
    if (!board || board.width !== size) board = canvas(size, size, (b, s) => {
      b.translate(s / 2, s / 2); const q = b.createRadialGradient(-mr * 0.3, -mr * 0.4, mr * 0.1, 0, 0, mr); q.addColorStop(0, '#1d6f9e'); q.addColorStop(1, '#0b3557'); b.beginPath(); b.arc(0, 0, mr, 0, TAU); b.fillStyle = q; b.fill();
      b.strokeStyle = 'rgba(170,220,240,.14)'; b.lineWidth = px * 0.7; for (const r of [0.33, 0.66]) { b.beginPath(); b.arc(0, 0, mr * r, 0, TAU); b.stroke(); } for (let i = 0; i < 4; i++) { b.rotate(Math.PI / 4); b.beginPath(); b.moveTo(-mr, 0); b.lineTo(mr, 0); b.stroke(); } b.rotate(-Math.PI);
      const rim = (r: number, w: number, k: number) => { const n = b.createLinearGradient(-mr, -mr, mr, mr); for (let i = 0; i <= 8; i++) n.addColorStop(i / 8, (i + k) % 2 ? '#8f5a14' : i % 4 ? '#e9ab38' : '#fff0b0'); b.beginPath(); b.arc(0, 0, r, 0, TAU); b.lineWidth = w; b.strokeStyle = n; b.stroke(); }; b.beginPath(); b.arc(0, 0, mr + edgeW * 0.5, 0, TAU); b.lineWidth = edgeW * 1.35; b.strokeStyle = '#3a2208'; b.stroke(); rim(mr + edgeW * 0.5, edgeW, 0); rim(mr + edgeW * 0.5, edgeW * 0.42, 1);
      const gold = (x: number, y: number, r: number) => { const n = b.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); n.addColorStop(0, '#fff6cf'); n.addColorStop(0.5, '#e0a030'); n.addColorStop(1, '#7a4a10'); return n; }; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, x = Math.cos(a) * (mr + edgeW * 0.5), y = Math.sin(a) * (mr + edgeW * 0.5), r = edgeW * 0.17; if (i % 4) { b.beginPath(); b.arc(x, y, r, 0, TAU); b.fillStyle = gold(x, y, r); b.fill(); } }
      for (let i = 0; i < 4; i++) { b.save(); b.rotate(i * Math.PI / 2); b.translate(0, -(mr + edgeW * 0.55)); const r = edgeW * 1.25; b.beginPath(); b.moveTo(0, -r); b.lineTo(r * 0.72, 0); b.lineTo(0, r); b.lineTo(-r * 0.72, 0); b.closePath(); b.fillStyle = gold(0, 0, r); b.fill(); b.lineWidth = px * 0.9; b.strokeStyle = '#3a2208'; b.stroke(); b.restore(); }
    });
    c.drawImage(board, mx - size / 2, my - size / 2); const on = (x: number, y: number) => ({ x: mx + (-x * sh + y * ch) * sc, y: my - (x * ch + y * sh) * sc });
    for (const r of ROCKS) { const p = on(r.x, r.y); c.beginPath(); c.arc(p.x, p.y, Math.max(1.6 * px, r.r * sc), 0, TAU); c.fillStyle = '#e8d59a'; c.fill(); }
    for (const p of g.ports) { const w = on(p.hx, p.hy); c.beginPath(); c.arc(w.x, w.y, HARBOUR * sc * 1.1, 0, TAU); c.fillStyle = m.rich[p.owner]; c.globalAlpha = 0.6; c.fill(); c.globalAlpha = 1; c.lineWidth = px * 0.8; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke(); const q = on(p.x, p.y), r = 6 * px; c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fillStyle = m.rich[p.owner]; c.fill(); if (p.prog > 0 && p.taker >= 0) { c.beginPath(); c.moveTo(q.x, q.y); c.arc(q.x, q.y, r, -Math.PI / 2, -Math.PI / 2 + p.prog * TAU); c.closePath(); c.fillStyle = m.rich[p.taker]; c.fill(); } c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.lineWidth = px * 1.4; c.strokeStyle = '#fff'; c.stroke(); }
    g.ships.forEach((s, i) => { if (!s.alive) return; const p = on(s.x, s.y), r = (i === eyes ? 5.6 : 4.6) * px; if (i === eyes && s.holding) { const e = on(s.x + Math.cos(s.h) * rangeOf(s.charge), s.y + Math.sin(s.h) * rangeOf(s.charge)); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(e.x, e.y); c.lineWidth = px; c.strokeStyle = '#fff36b'; c.stroke(); } c.save(); c.translate(p.x, p.y); c.rotate(s.h - camH); c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.72, r * 0.8); c.lineTo(-r * 0.72, r * 0.8); c.closePath(); c.fillStyle = m.rich[i]; c.fill(); c.lineWidth = px * 1.2; c.strokeStyle = i === eyes ? '#fff' : '#101a28'; c.stroke(); c.restore(); });
  };
  // The shaders are made beside the page where the browser can do that, and the paintings go to the graphics chip one by one.
  await Promise.race([renderer.compileAsync(scene, camera), new Promise((ok) => setTimeout(ok, 6000))]); await rest();
  const pics = new Set<Texture>(); scene.traverse((q) => { if (q instanceof Mesh) for (const x of (Array.isArray(q.material) ? q.material : [q.material]) as Material[]) for (const v of [...Object.values(x), ...(x instanceof ShaderMaterial ? Object.values(x.uniforms).map((n) => n.value) : [])]) if (v instanceof Texture && !v.isRenderTargetTexture) pics.add(v); });
  for (const q of pics) { renderer.initTexture(q); await rest(0.97); }
  fit();
  return {
    draw, fit, reset, cheer: () => { look = 1.6; },
    dispose() { gl.removeEventListener('webglcontextlost', lost); gl.removeEventListener('webglcontextrestored', found); heaven.dispose(); scene.traverse((q) => { if (q instanceof Mesh) { q.geometry.dispose(); for (const x of Array.isArray(q.material) ? q.material : [q.material]) { for (const v of Object.values(x)) if (v && typeof v === 'object' && 'isTexture' in v) (v as unknown as { dispose(): void }).dispose(); x.dispose(); } } }); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
