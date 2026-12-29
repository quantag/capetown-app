// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Fog, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector3, Vector2, type Material, type Texture, type WebGLRenderer } from 'three';
import { DOOR_H, DOOR_W, GROUND, LAMPS, POST, POST_R, SQUARE, STREET, UPPER, allDoors, fromHouse, fromStreet, type City, type Door } from '../../lib/city/plan';
import { CITY_INFO, CITY_INFO_TITLE } from '../../lib/citySite';
import { boardWidth, buildHouse, cog, hipRoof, lathe, pot, type Moving, type Smoke } from './houses';
import { Stock, beam, box, leafy } from './stock';
import { dyed, type Surfaces } from './surfaces';
import { makeWild, type Wild } from './wild';

/**
 * The village the plan (lib/city/plan.ts) is drawn as: a paved square with the gate and a fountain, small streets with
 * the houses (houses.ts), lanterns, trees and flowers, a lake with ducks, and wooded hills behind the fence. A late
 * afternoon with a low, warm sun. What stands still casts its shadow into one picture, drawn once; people have a
 * painted one (view.ts). The surfaces are pictures of real stone, wood and leaves (surfaces.ts).
 */
export const HAZE = '#dfe2d6';
/** Where the sun stands. Everything's shadow falls away from it. */
export const SUN = new Vector3(-0.66, 0.44, 0.24).normalize();

export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
export const textureOf = (c: HTMLCanvasElement, repeat = false): Texture => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = RepeatWrapping; return t; };
/** Numbers that look random and are the same on every visit. */
export const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export const rounded = (x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) => { x.beginPath(); x.roundRect(l, t, w, h, r); };

/** A soft round light or shade. */
export function glowTexture(): Texture {
  const [c, x] = canvasOf(128, 128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#ffffffcc'); g.addColorStop(0.35, '#ffffff55'); g.addColorStop(1, '#ffffff00');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return textureOf(c);
}

/** The long shadow of somebody who stands, feet at the upper edge; softer the farther it falls. */
export function standingShade(): Texture {
  const [c, x] = canvasOf(128, 320);
  const part = (blur: number, draw: () => void) => { x.save(); x.shadowColor = '#000'; x.shadowBlur = blur; x.shadowOffsetX = 1000; x.translate(-1000, 0); draw(); x.restore(); };
  const line = (x0: number, y0: number, x1: number, y1: number, w: number) => { x.lineCap = 'round'; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
  part(5, () => { line(54, 14, 56, 90, 15); line(74, 14, 72, 90, 15); }); part(8, () => { line(56, 80, 58, 140, 17); line(72, 80, 70, 140, 17); });
  part(11, () => { line(64, 150, 64, 218, 40); line(38, 140, 44, 222, 11); line(90, 140, 84, 222, 11); }); part(14, () => { x.beginPath(); x.ellipse(64, 262, 15, 22, 0, 0, 7); x.fill(); });
  const t = textureOf(c); return t;
}
/** The sign over a door, a painted board: the app's sign in its colour, and its name. Drawn into a cell of the one picture for all signs. */
function drawSign(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, name: string, colour: string, icon?: CanvasImageSource) {
  x.save(); x.translate(l, t);
  rounded(x, 4, 4, w - 8, h - 8, 22); x.fillStyle = '#fff6e2'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#6b4a31'; x.stroke();
  x.beginPath(); x.arc(h / 2 + 4, h / 2, h / 2 - 18, 0, 7); x.fillStyle = colour; x.fill();
  if (icon) x.drawImage(icon, h / 2 + 4 - 30, h / 2 - 30, 60, 60);
  let size = 56; const room = w - h - 28;
  do { x.font = `650 ${size}px "Mona Sans", system-ui, sans-serif`; size -= 2; } while (x.measureText(name).width > room && size > 20);
  x.fillStyle = '#2c1d10'; x.textBaseline = 'middle'; x.fillText(name, h + 2, h / 2 + 2);
  x.restore();
}

/** The name of a folder on a painted board for its house. */
function nameTexture(name: string, colour: string): Texture {
  const [c, x] = canvasOf(1024, 256);
  rounded(x, 10, 22, 1004, 212, 44); x.fillStyle = colour; x.fill(); x.lineWidth = 14; x.strokeStyle = '#fff6e2'; x.stroke();
  let size = 150;
  do { x.font = `750 ${size}px "Mona Sans", system-ui, sans-serif`; size -= 6; } while (x.measureText(name).width > 900 && size > 40);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#00000040'; x.fillText(name, 516, 136); x.fillStyle = '#fffdf5'; x.fillText(name, 512, 132);
  return textureOf(c);
}


/** The sheet on the notice board: the words of its scroll, so that they can be read in a headset too. */
function noticeTexture(): Texture {
  const W = 1200, H = 840, [c, x] = canvasOf(W, H);
  x.fillStyle = '#f6e7c4'; x.fillRect(0, 0, W, H); x.strokeStyle = '#8a5a30'; x.lineWidth = 8; x.strokeRect(22, 22, W - 44, H - 44);
  x.textAlign = 'center'; x.fillStyle = '#3b2413'; x.font = "800 92px Georgia, 'Times New Roman', serif"; x.fillText(CITY_INFO_TITLE, W / 2, 128);
  x.textAlign = 'left'; let y = 200;
  for (const [head, text] of CITY_INFO) {
    x.fillStyle = '#8a4a1c'; x.font = "700 44px Georgia, 'Times New Roman', serif"; x.fillText(head, 70, y); y += 46;
    x.fillStyle = '#3b2413'; x.font = '500 36px "Mona Sans", system-ui, sans-serif'; let line = '';
    for (const w of text.split(' ')) { if (line && x.measureText(`${line} ${w}`).width > W - 140) { x.fillText(line, 70, y); y += 42; line = w; } else line = line ? `${line} ${w}` : w; }
    x.fillText(line, 70, y); y += 64;
  }
  return textureOf(c);
}

/** Flat strips and rings that lie on the ground, joined; `v` says where the cloth is. */
class Floor {
  pos: number[] = []; uv: number[] = []; idx: number[] = [];
  quad(p: [number, number][], t: [number, number][], y: number) { const n = this.pos.length / 3; p.forEach(([x, z], i) => { this.pos.push(x, y, z); this.uv.push(...t[i]); }); this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  mesh(scene: Scene, m: Material, colour = '#ffffff'): Mesh {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.pos.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3)); g.setIndex(this.idx); dyed(g, colour);
    const o = new Mesh(g, m); o.receiveShadow = true; scene.add(o); return o;
  }
}
/** One picture of paving is this many metres wide. */
const SETT = 3;

export interface Village {
  ground: Mesh; leaves: InstancedMesh; signs: Mesh; /** The notice board. */ board: Mesh;
  /** The doors in the order of `leaves`, and the doors in the order of the signs' quads. */
  doors: Door[]; signed: Door[];
  /** What moves by itself: smoke, water, ducks, cogwheels, clocks. `clock` in seconds. */
  tick(clock: number, me: { x: number; z: number; yaw: number }): void;
  /** The animals and birds that come now and then. */
  wild: Wild;
}

export function buildVillage(scene: Scene, city: City, icons: Map<string, CanvasImageSource>, look: Surfaces, renderer: WebGLRenderer): Village {
  const { light } = look, far = city.edge;
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  scene.fog = new Fog(HAZE, far * 1.1, far * 2 + 700);
  const sun = new DirectionalLight('#ffd296', light ? 3.6 : 5.2); sun.position.copy(SUN).multiplyScalar(260); sun.castShadow = true;
  { const c = sun.shadow.camera, r = far + 6; c.left = c.bottom = -r; c.right = c.top = r; c.near = 40; c.far = 520; sun.shadow.mapSize.setScalar(light ? 2048 : 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2; }
  scene.add(sun, sun.target);
  const glow = glowTexture(), flat = new Object3D(), tint = new Color(), rnd = dice(5);
  const put = (mesh: InstancedMesh, i: number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, colour?: string | Color) => {
    flat.position.set(x, y, z); flat.rotation.set(0, ry, 0); flat.scale.set(sx, sy, sz); flat.updateMatrix(); mesh.setMatrixAt(i, flat.matrix); if (colour) mesh.setColorAt(i, tint.set(colour as Color));
  };
  const many = (g: BufferGeometry, m: Material, n: number, casts = true) => { const o = new InstancedMesh(g, m, Math.max(1, n)); o.count = n; o.castShadow = casts; o.receiveShadow = true; scene.add(o); return o; };

  // ---------- the sky and the hills ----------
  const dome = new Mesh(new SphereGeometry(1500, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new MeshBasicMaterial({ map: look.picture('sky'), side: BackSide, fog: false, depthWrite: false, toneMapped: false })); dome.rotation.y = 0.9; dome.renderOrder = -9; scene.add(dome);
  const under = new Mesh(new SphereGeometry(1490, 24, 8, 0, Math.PI * 2, Math.PI / 2, 0.3), new MeshBasicMaterial({ color: HAZE, side: BackSide, fog: false, depthWrite: false, toneMapped: false })); under.renderOrder = -9; scene.add(under);
  const range = new Mesh(new CylinderGeometry(1200, 1200, 270, 64, 1, true), new MeshBasicMaterial({ map: look.picture('hills'), side: BackSide, fog: false, transparent: true, depthWrite: false, toneMapped: false })); range.position.y = 95; range.rotation.y = 0.4; { const uv = range.geometry.getAttribute('uv') as BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setY(k, 0.005 + uv.getY(k) * 0.98); } range.renderOrder = -8; scene.add(range);
  if (light) scene.add(new HemisphereLight('#cfe2fb', '#9a8a68', 1.9));
  else {
    // The sky itself lights the shade, and is what glass and water mirror.
    const around = new Scene(), ground = new Mesh(new CircleGeometry(900, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#8f8468' })); ground.position.y = -20;
    const sky = new Mesh(dome.geometry, new MeshBasicMaterial({ map: look.picture('sky'), side: BackSide })), rim = new Mesh(new CylinderGeometry(700, 700, 90, 24, 1, true), new MeshBasicMaterial({ color: '#8c9466', side: BackSide })); sky.rotation.y = 0.9; around.add(ground, sky, rim);
    const made = new PMREMGenerator(renderer); scene.environment = made.fromScene(around, 0.02, 1, 2000).texture; scene.environmentIntensity = 0.95; made.dispose();
  }

  // ---------- the ground ----------
  const half = far + 60, grass = look.picture('grass');
  const turf = new PlaneGeometry(half * 2, half * 2, 90, 90).rotateX(-Math.PI / 2);
  { const uv = turf.getAttribute('uv') as BufferAttribute, p = turf.getAttribute('position'), c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), n = 0.5 + 0.2 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + 0.2 * Math.sin(z * 0.13 - x * 0.045) + 0.1 * Math.sin(x * 0.31 + z * 0.27); uv.setXY(i, x / 4.2, z / 4.2); tint.set('#f2e6a8').lerp(new Color('#c9dc9a'), n).multiplyScalar(0.92 + n * 0.12).toArray(c, i * 3); }
    turf.setAttribute('color', new BufferAttribute(c, 3)); }
  const lawn = look.solid('grass', { roughness: 1, envMapIntensity: 0.7 });
  const ground = new Mesh(turf, lawn); ground.receiveShadow = true; scene.add(ground);
  const meadow = new Mesh(new CircleGeometry(1300, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#8c9c55' })); meadow.position.y = -0.3; scene.add(meadow);
  const paving = look.solid('setts', { roughness: 0.8, color: new Color(1.24, 1.34, 1.48), normalScale: new Vector2(0.75, 0.75) }), kerb = new Stock();
  const lanes = new Floor(), square = new Floor(), yards = new Floor();
  // The square: the stones lie in rings, each ring as many as go round it.
  { const band = SETT / 2; let r0 = 0.6;
    for (let k = 0; r0 < SQUARE - 0.1; k++) {
      const r1 = Math.min(SQUARE, r0 + band), round = Math.max(1, Math.round(Math.PI * (r0 + r1) / SETT)), n = Math.max(32, Math.round(r1 * 7)), v0 = (k % 2) * 0.5, v1 = v0 + (r1 - r0) / SETT;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, u0 = i / n * round + k * 0.37, u1 = (i + 1) / n * round + k * 0.37; square.quad([[Math.sin(a) * r0, Math.cos(a) * r0], [Math.sin(a) * r1, Math.cos(a) * r1], [Math.sin(b) * r1, Math.cos(b) * r1], [Math.sin(b) * r0, Math.cos(b) * r0]], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]], 0.05); }
      r0 = r1;
    }
    square.quad([[-0.7, -0.7], [-0.7, 0.7], [0.7, 0.7], [0.7, -0.7]], [[0, 0], [0, 0.3], [0.3, 0.3], [0.3, 0]], 0.045); }
  // The streets run on in rows across, kerbs along both edges; round every house lies a yard of the same stone.
  const inYard = (x: number, z: number) => city.buildings.some((b) => fromHouse(b, x, z) < 3.4);
  city.streets.forEach((l, s) => {
    const wide = s === 0 && city.buildings.length ? 2.8 : STREET; let u = 0;
    for (let i = 0; i < l.length - 1; i++) {
      const p = l[i], q = l[i + 1], o = l[Math.max(0, i - 1)], t = l[Math.min(l.length - 1, i + 2)], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const side = (a: [number, number], b: [number, number]): [number, number] => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; };
      const m = side(o, q), n = side(p, t), at = (c: [number, number], d: [number, number], e: number): [number, number] => [c[0] + d[0] * e, c[1] + d[1] * e];
      lanes.quad([at(p, m, -wide), at(p, m, wide), at(q, n, wide), at(q, n, -wide)], [[-wide / SETT, u], [wide / SETT, u], [wide / SETT, u + len / SETT], [-wide / SETT, u + len / SETT]], 0.035); u += len / SETT;
      if (!light) for (const e of [-1, 1]) { const c = at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m, e * (wide + 0.1)); if (Math.hypot(...c) > SQUARE + 0.3 && !inYard(...c)) kerb.add('kerb', box(0.22, 0.2, len + 0.02), '#cfc6b8', c[0], 0.05, c[1], Math.atan2(q[0] - p[0], q[1] - p[1])); }
    }
  });
  for (const b of city.buildings) { const w = b.w / 2 + 3.4, d = b.d / 2 + 3.4, c = Math.cos(b.a), n = Math.sin(b.a), at = (x: number, z: number): [number, number] => [b.x + x * c + z * n, b.z - x * n + z * c]; yards.quad([at(-w, d), at(w, d), at(w, -d), at(-w, -d)], [[-w / SETT, -d / SETT], [w / SETT, -d / SETT], [w / SETT, d / SETT], [-w / SETT, d / SETT]], 0.02); }
  yards.mesh(scene, paving, '#e6d3bd'); lanes.mesh(scene, paving, '#efdcc6'); square.mesh(scene, paving, '#f1ece4');
  for (let i = 0, n = 96; i < n; i++) { const a = i * 2 * Math.PI / n, x = Math.sin(a) * (SQUARE + 0.12), z = Math.cos(a) * (SQUARE + 0.12); if (fromStreet(city, x, z) > STREET + 0.4) kerb.add('kerb', box(2 * Math.PI * SQUARE / n + 0.02, 0.24, 0.26), '#d3cabc', x, 0.07, z, a); }

  // ---------- the houses ----------
  const stock = kerb, smokes: { s: Sprite; at: Smoke; t: number }[] = [], moving: Moving[] = [];
  const doors = allDoors(city).filter((d) => d !== city.gate && d !== city.info && !city.portals.includes(d));
  city.buildings.forEach((b, i) => {
    const h = buildHouse(stock, b, i, light); moving.push(...h.moving);
    for (const at of h.smoke) for (let k = 0; k < 4; k++) { const s = new Sprite(new SpriteMaterial({ map: glow, color: '#f1eee6', transparent: true, depthWrite: false })); scene.add(s); smokes.push({ s, at, t: k / 4 + i * 0.13 }); }
    // Its name on a painted board on all four sides.
    const board = new MeshBasicMaterial({ map: nameTexture(b.folder.name, h.board), transparent: true, alphaTest: 0.4, toneMapped: false });
    for (let k = 0; k < 4; k++) { const a = b.a + k * Math.PI / 2, off = (k % 2 ? b.w : b.d) / 2 + 0.55, w = boardWidth(k % 2 ? b.d : b.w), o = new Mesh(new PlaneGeometry(w, w / 4), board); o.position.set(b.x + Math.sin(a) * off, GROUND + UPPER / 2 + 0.1, b.z + Math.cos(a) * off); o.rotation.y = a; o.castShadow = true; scene.add(o); }
  });
  const leaves = many(new PlaneGeometry(DOOR_W, DOOR_H), look.solid('door', { vertexColors: false, roughness: 0.55 }), doors.length);
  const knobs = many(new SphereGeometry(0.075, 10, 8), look.solid(null, { vertexColors: false, color: '#d8b25a', roughness: 0.3, metalness: 0.9 }), doors.length, false);
  doors.forEach((d, i) => {
    put(leaves, i, d.x + Math.sin(d.a) * 0.06, DOOR_H / 2 + 0.08, d.z + Math.cos(d.a) * 0.06, 1, 1, 1, d.a, tint.set(d.app.colour).lerp(new Color('#b9b2a6'), 0.24));
    put(knobs, i, d.x + Math.sin(d.a) * 0.13 + Math.cos(d.a) * 0.92, 1.45, d.z + Math.cos(d.a) * 0.13 - Math.sin(d.a) * 0.92);
  });
  // All signs are one picture and one shape. A quad's number is its door's, for a click on the sign.
  const CW = 512, CH = 128, COLS = 4, signed: Door[] = [...doors, city.gate, city.gate], rows = Math.ceil(signed.length / COLS);
  const AH = Math.max(256, 2 ** Math.ceil(Math.log2(rows * CH))), [atlas, ax] = canvasOf(CW * COLS, AH);
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  signed.forEach((d, i) => {
    const col = i % COLS, row = Math.floor(i / COLS), gate = d === city.gate, back = gate && i === signed.length - 1;
    drawSign(ax, col * CW, row * CH, CW, CH, d.app.name, d.app.colour, icons.get(d.app.id));
    const a = back ? d.a + Math.PI : d.a, w = gate ? 4.7 : 3.4, h = w / 4, y = gate ? 5.6 : DOOR_H + 0.34 + h / 2, off = gate ? 0.1 : 0.42;
    const cx = d.x + Math.sin(a) * off, cz = d.z + Math.cos(a) * off, tx = Math.cos(a) * w / 2, tz = -Math.sin(a) * w / 2, n = pos.length / 3;
    pos.push(cx - tx, y - h / 2, cz - tz, cx + tx, y - h / 2, cz + tz, cx + tx, y + h / 2, cz + tz, cx - tx, y + h / 2, cz - tz);
    const u0 = col / COLS, u1 = (col + 1) / COLS, v1 = 1 - row * CH / AH, v0 = 1 - (row + 1) * CH / AH;
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  const signGeo = new BufferGeometry(); signGeo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); signGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); signGeo.setIndex(idx);
  const signs = new Mesh(signGeo, new MeshBasicMaterial({ map: textureOf(atlas), transparent: true, alphaTest: 0.05, toneMapped: false })); scene.add(signs);


  // ---------- the gate ----------
  {
    stock.frame(0, 0, 0, 0); const c = '#bcd6cb', pale = '#c9dfd6', wide = POST * 2;
    for (const x of [-POST, POST]) {
      stock.add('smooth', box(2.1, 0.3, 2.1), c, x, 0.15, 0);
      stock.add('smooth', lathe([[1.0, 0.3], [1.02, 0.42], [0.94, 0.54], [0.84, 0.58], [0.8, 0.68], [0.76, 0.76], [0.74, 1.6], [0.72, 3], [0.65, 6.0], [0.72, 6.04], [0.72, 6.12], [0.65, 6.16], [0.64, 6.32], [0.76, 6.42], [0.92, 6.56], [0.93, 6.62]], 40), c, x, 0, 0);
      stock.add('smooth', box(2.0, 0.2, 2.0), pale, x, 6.72, 0);
    }
    // Architrave, frieze and cornice, each a little wider than the one below, and the low gable.
    for (const [w, h, d, y, t] of [[2.1, 0.26, 1.5, 6.95, 0], [2.24, 0.1, 1.64, 7.13, 1], [2.1, 0.5, 1.5, 7.43, 0], [2.4, 0.12, 1.8, 7.74, 1], [2.8, 0.12, 2.2, 7.86, 0], [3.2, 0.16, 2.6, 8.0, 1]]) stock.add('smooth', box(wide + w, h, d), t ? pale : c, 0, y, 0);
    stock.add('smooth', hipRoof(wide + 3.1, 2.5, 0.95), pale, 0, 8.08, 0);
    for (const x of [-1.8, 1.8]) stock.add('metal', new CylinderGeometry(0.035, 0.035, 0.75, 6), '#3a3833', x, 6.45, 0);
    stock.add('timber', beam(4.6, 1.02, 0.14), '#d8b48c', 0, 5.6, 0);
    for (const x of [-POST, POST]) for (const z of [-1.75, 1.75]) pot(stock, x, z, 1, z > 0 ? 'geranium' : 'bush');
  }

  // ---------- the notice board ----------
  const board = new Mesh(new PlaneGeometry(2.9, 2.03), look.solid(null, { vertexColors: false, map: noticeTexture(), roughness: 0.9 }));
  {
    const { x, z, a } = city.info, wood = '#c79a6c', dark = '#8d6a48'; stock.frame(x, 0, z, a);
    for (const e of [-1.62, 1.62]) { stock.add('timber', beam(0.2, 3.25, 0.2), dark, e, 1.6, 0); stock.add('stones', new SphereGeometry(1, 9, 6), '#cfc6b8', e, 0.06, 0, e, 0, 0, 0.36, 0.2, 0.36); }
    stock.add('timber', beam(3.1, 2.2, 0.1), wood, 0, 1.95, -0.01);
    for (const y of [0.87, 3.03]) stock.add('timber', beam(3.24, 0.13, 0.22), dark, 0, y, 0);
    for (const e of [-1, 1]) stock.add('timber', beam(4, 0.08, 0.72), '#b0764c', 0, 3.38, e * 0.3, 0, e * 0.52);
    // Over the roof the sign one sees from afar.
    stock.add('metal', new CylinderGeometry(0.05, 0.05, 0.6, 8), '#3a3833', 0, 3.75, 0); stock.add('smooth', new CylinderGeometry(0.62, 0.62, 0.14, 36).rotateX(Math.PI / 2), '#1f6f8f', 0, 4.55, 0);
    for (const e of [-1, 1]) { stock.add('glow', new SphereGeometry(0.11, 14, 10), '#ffffff', 0, 4.85, e * 0.07, 0, 0, 0, 1, 1, 0.3); stock.add('glow', new BoxGeometry(0.17, 0.5, 0.03), '#ffffff', 0, 4.42, e * 0.075); stock.add('glow', new BoxGeometry(0.33, 0.07, 0.03), '#ffffff', 0, 4.17, e * 0.075); stock.add('glow', new BoxGeometry(0.2, 0.07, 0.03), '#ffffff', -0.06 * e, 4.64, e * 0.075); }
    for (const e of [-1.62, 1.62]) pot(stock, e, 0.62, 0.8, e > 0 ? 'geranium' : 'bush');
    board.position.set(x + Math.sin(a) * 0.075, 1.95, z + Math.cos(a) * 0.075); board.rotation.y = a; board.receiveShadow = true; scene.add(board);
  }

  // ---------- the fountain ----------
  const spring = city.things.find((t) => t.kind === 'fountain'), DROPS = light ? 170 : 420, drops = new Float32Array(DROPS * 3);
  const water = (deep: string) => look.solid(null, { vertexColors: false, color: deep, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.3, normalMap: look.relief('plaster')?.clone() ?? null, normalScale: new Vector2(0.16, 0.16) }) as MeshStandardMaterial;
  const pools: MeshStandardMaterial[] = [];
  let spray: Points | null = null;
  if (spring) {
    const { x, z } = spring, stone = '#e9dfcd'; stock.frame(x, 0, z, 0);
    stock.add('stones', lathe([[2.55, 0], [2.55, 0.16], [2.4, 0.2], [2.36, 0.62], [2.52, 0.68], [2.52, 0.82], [2.12, 0.82], [2.08, 0.4], [0.001, 0.38]], 40), stone);
    stock.add('plaster', lathe([[0.62, 0.38], [0.5, 0.6], [0.3, 0.85], [0.26, 1.5], [0.4, 1.66], [1.22, 1.98], [1.28, 2.06], [1.18, 2.08], [0.3, 1.86], [0.18, 2.1], [0.16, 2.6], [0.28, 2.72], [0.56, 2.86], [0.6, 2.92], [0.52, 2.93], [0.1, 2.84], [0.08, 3.1], [0.001, 3.14]], 32), stone);
    for (const [r, y] of [[2.12, 0.62], [1.14, 2.02], [0.52, 2.9]]) { const m = water('#6f9aa2'), o = new Mesh(new CircleGeometry(r, 36).rotateX(-Math.PI / 2), m); o.position.set(x, y, z); o.receiveShadow = true; scene.add(o); pools.push(m); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(drops, 3).setUsage(DynamicDrawUsage));
    spray = new Points(g, new PointsMaterial({ map: glow, color: '#f4fbff', size: 0.15, transparent: true, opacity: 0.85, depthWrite: false })); spray.position.set(x, 0, z); spray.frustumCulled = false; scene.add(spray);
  }

  // ---------- the lake ----------
  const { lake } = city, ducks: { g: Group; r: number; way: number; at: number; fast: number }[] = [], shore = (a: number, grow = 0) => lake.r - 0.5 + Math.sin(a * 3 + 1) * 0.35 + Math.sin(a * 5) * 0.25 - 0.5 + grow;
  {
    const ringOf = (grow: number, y: number, m: Material, colour: string, uv: number) => { const f = new Floor(), n = 72; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p: [number, number][] = [[lake.x, lake.z], [lake.x + Math.sin(a) * shore(a, grow), lake.z + Math.cos(a) * shore(a, grow)], [lake.x + Math.sin(b) * shore(b, grow), lake.z + Math.cos(b) * shore(b, grow)]]; const k = f.pos.length / 3; for (const [px, pz] of p) { f.pos.push(px, y, pz); f.uv.push(px / uv, pz / uv); } f.idx.push(k, k + 1, k + 2); } return f.mesh(scene, m, colour); };
    ringOf(1.15, 0.02, look.solid('plaster', { roughness: 1 }), '#c9b48a', 3);
    const m = water('#3f6a6c'); pools.push(m); ringOf(0, 0.045, m, '#ffffff', 5);
    stock.frame(lake.x, 0, lake.z, 0);
    // Stones and reeds along the bank, water lilies, and a landing of planks.
    for (let i = 0; i < 46; i++) { const a = i * 2 * Math.PI / 46 + rnd() * 0.08, r = shore(a, 0.35), s = 0.22 + rnd() * 0.42; stock.add('stones', new SphereGeometry(1, 7, 5), '#c9c0b4', Math.sin(a) * r, 0.04, Math.cos(a) * r, rnd() * 6, 0, 0, s * 1.3, s * 0.7, s); }
    for (let i = 0; i < 60; i++) { const a = 0.6 + rnd() * 2.6, r = shore(a, -0.3 - rnd() * 0.9), h = 1.1 + rnd() * 0.9, x = Math.sin(a) * r, z = Math.cos(a) * r; for (let k = 0; k < 4; k++) stock.add('sheet', new PlaneGeometry(0.07, h), ['#7f9a48', '#93a955', '#6c8a3e'][k % 3], x + rnd() * 0.35, h / 2, z + rnd() * 0.35, rnd() * 3, 0, (rnd() - 0.5) * 0.3); if (i % 3 === 0) stock.add('paint', new CapsuleGeometry(0.05, 0.26, 3, 8), '#6b4526', x, h + 0.1, z); }
    for (let i = 0; i < 16; i++) { const a = 1.2 + rnd() * 1.6, r = lake.r * (0.62 + rnd() * 0.2), x = Math.sin(a) * r, z = Math.cos(a) * r; stock.add('sheet', new CircleGeometry(0.3 + rnd() * 0.22, 12, 0.25, 5.8).rotateX(-Math.PI / 2), '#6f9a4c', x, 0.075, z, rnd() * 6); if (i % 3 === 0) for (let k = 0; k < 7; k++) stock.add('paint', new SphereGeometry(0.1, 6, 5).scale(0.5, 0.35, 1.2).rotateX(-0.6).translate(0, 0, 0.09), '#fbe3ee', x, 0.13, z, k * 0.9); }
    { const a = -2.0, c = Math.sin(a), s = Math.cos(a); for (let i = 0; i < 13; i++) { const r = lake.r + 0.6 - i * 0.36; stock.add('timber', beam(1.9, 0.08, 0.32), i % 2 ? '#e8cba8' : '#d6b691', c * r, 0.36, s * r, a); } for (let i = 0; i < 4; i++) for (const e of [-0.88, 0.88]) { const r = lake.r - 0.2 - i * 1.2; stock.add('timber', new CylinderGeometry(0.08, 0.09, 1.3, 8), '#bfa184', c * r + s * e, 0.25, s * r - c * e); } }
    // Ducks: drakes with green heads, brown ducks, and a string of ducklings.
    const part = (g: Group, s: BufferGeometry, m: Material, x: number, y: number, z: number, rx = 0) => { const o = new Mesh(s, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); };
    const stuff = (c: string) => look.solid(null, { vertexColors: false, color: c, roughness: 0.75 }), M = { grey: stuff('#d9d5cb'), brown: stuff('#a07c55'), dark: stuff('#5c4632'), green: stuff('#1f6f4a'), white: stuff('#fbf8f0'), bill: stuff('#e9a227'), chest: stuff('#6e3f28'), chick: stuff('#f4d35e') };
    const duck = (kind: 'drake' | 'duck' | 'chick'): Group => {
      const g = new Group(), body = kind === 'drake' ? M.grey : kind === 'duck' ? M.brown : M.chick, head = kind === 'drake' ? M.green : body;
      part(g, lathe([[0.001, -0.48], [0.12, -0.42], [0.21, -0.22], [0.25, 0.02], [0.2, 0.26], [0.1, 0.4], [0.001, 0.44]], 14).scale(1, 1, 0.8), body, 0, 0.13, 0, Math.PI / 2);
      part(g, new SphereGeometry(0.17, 12, 9), kind === 'drake' ? M.chest : body, 0, 0.18, 0.26); part(g, new ConeGeometry(0.11, 0.26, 8), kind === 'chick' ? body : M.dark, 0, 0.24, -0.46, -2.0);
      for (const e of [-1, 1]) { const w = new Mesh(new SphereGeometry(0.19, 10, 8).scale(0.32, 0.62, 1.35), kind === 'drake' ? M.white : kind === 'duck' ? M.dark : body); w.position.set(e * 0.19, 0.2, -0.06); g.add(w); }
      part(g, new CylinderGeometry(0.065, 0.095, 0.26, 10), head, 0, 0.36, 0.32, 0.18); if (kind === 'drake') part(g, new TorusGeometry(0.085, 0.022, 6, 14).rotateX(Math.PI / 2), M.white, 0, 0.29, 0.31);
      part(g, new SphereGeometry(0.115, 12, 10).scale(0.95, 1, 1.12), head, 0, 0.52, 0.36); part(g, new SphereGeometry(0.06, 8, 6).scale(0.85, 0.35, 1.5), M.bill, 0, 0.49, 0.51); for (const e of [-1, 1]) part(g, new SphereGeometry(0.017, 6, 5), M.dark, e * 0.092, 0.55, 0.41);
      if (kind === 'chick') g.scale.setScalar(0.5); scene.add(g); return g;
    };
    (['drake', 'duck', 'chick', 'chick', 'chick', 'chick', 'drake', 'duck', 'duck'] as const).forEach((k, i) => { const line = i >= 1 && i <= 5; ducks.push({ g: duck(k), r: line ? 8.2 : 4.5 + i * 0.7, way: i % 2 && !line ? -1 : 1, at: line ? (i === 1 ? 0 : -0.075 - (i - 1) * 0.062) : i * 1.9, fast: line ? 0.05 : 0.035 + i * 0.004 }); });
  }

  // ---------- what stands about ----------
  for (const t of city.things) {
    stock.frame(t.x, 0, t.z, t.a);
    if (t.kind === 'lamp') {
      stock.add('metal', lathe([[0.26, 0], [0.26, 0.12], [0.19, 0.2], [0.2, 0.5], [0.13, 0.62], [0.09, 0.95], [0.06, 1.1], [0.05, 3.2], [0.1, 3.28], [0.05, 3.36], [0.13, 3.5], [0.001, 3.52]], 12), '#2a2823');
      stock.add('glow', new CylinderGeometry(0.2, 0.12, 0.46, 6), '#ffdb94', 0, 3.76); stock.add('metal', new ConeGeometry(0.3, 0.26, 6), '#2a2823', 0, 4.12); stock.add('metal', new SphereGeometry(0.06, 8, 6), '#2a2823', 0, 4.28);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; stock.add('metal', new CylinderGeometry(0.014, 0.014, 0.5, 4), '#2a2823', Math.sin(a) * 0.165, 3.76, Math.cos(a) * 0.165, a, 0.16); }
    } else if (t.kind === 'bench') {
      for (let i = 0; i < 4; i++) stock.add('timber', beam(1.8, 0.05, 0.11), '#e0b48a', 0, 0.48, -0.18 + i * 0.13); for (let i = 0; i < 3; i++) stock.add('timber', beam(1.8, 0.11, 0.05), '#e0b48a', 0, 0.68 + i * 0.15, -0.27 - i * 0.03);
      for (const x of [-0.75, 0.75]) { stock.add('metal', new BoxGeometry(0.06, 0.48, 0.05), '#2a2823', x, 0.24, 0.2); stock.add('metal', new BoxGeometry(0.06, 1.05, 0.05), '#2a2823', x, 0.52, -0.27, 0, -0.1); stock.add('metal', new BoxGeometry(0.06, 0.05, 0.55), '#2a2823', x, 0.44, -0.02); }
    } else if (t.kind === 'bush') {
      const s = 0.85 + (Math.floor(t.a * 7) % 5) * 0.1, f = Math.floor(t.a * 3) % 4 === 0 ? 'geranium' : 'bush';
      for (const [x, z, r] of [[0, 0, 1], [0.55, 0.3, 0.8], [-0.5, 0.35, 0.75], [0.1, -0.5, 0.8]]) for (let i = 0; i < 3; i++) stock.add(f, leafy(1.5 * r * s, 1.25 * r * s), '#ffffff', x, 0.52 * r * s, z, i * Math.PI / 3 + x);
    } else if (t.kind === 'cart') {
      stock.add('timber', beam(2.2, 0.08, 1.2), '#e2bc92', 0, 0.72, 0); for (const e of [-0.6, 0.6]) stock.add('timber', beam(2.2, 0.36, 0.06), '#d8b088', 0, 0.92, e); for (const e of [-1.07, 1.07]) stock.add('timber', beam(0.06, 0.36, 1.2), '#d8b088', e, 0.92, 0);
      for (const e of [-0.72, 0.72]) { stock.add('timber', new TorusGeometry(0.52, 0.055, 8, 26), '#a5825f', -0.2, 0.56, e); for (let i = 0; i < 4; i++) stock.add('timber', new BoxGeometry(1, 0.05, 0.04).rotateZ(i * Math.PI / 4), '#a5825f', -0.2, 0.56, e); stock.add('metal', new CylinderGeometry(0.09, 0.09, 0.16, 10).rotateX(Math.PI / 2), '#3a3833', -0.2, 0.56, e); stock.add('timber', beam(1.5, 0.07, 0.07), '#c39d74', 1.75, 0.62, e * 0.7, 0, 0, -0.18); }
      for (let i = 0; i < 9; i++) { const x = -0.8 + (i % 3) * 0.78, z = -0.36 + Math.floor(i / 3) * 0.36; stock.add(i % 2 ? 'geranium' : 'bush', leafy(0.95, 0.85), '#ffffff', x, 1.32, z, i * 0.8); stock.add(i % 2 ? 'geranium' : 'blossom', leafy(0.85, 0.8), '#ffffff', x, 1.3, z, i * 0.8 + 1.5); }
    }
  }

  // ---------- trees ----------
  const card = (name: 'leaf' | 'blossom' | 'geranium' | 'bush', more: object = {}) => look.solid(null, { map: look.picture(name), side: DoubleSide, alphaTest: 0.36, roughness: 0.9, envMapIntensity: 0.8, ...more });
  const inside = city.things.filter((t) => t.kind === 'tree'), beyond: { x: number; z: number; a: number; s: number }[] = [];
  for (let i = 0; i < (light ? 60 : 230); i++) { const a = rnd() * 7, r = far + 5 + rnd() * rnd() * 260; beyond.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, a: a * 9 + i, s: 1 + rnd() * 0.5 }); }
  const GREENS = [[1.25, 1.2, 0.85], [1.35, 1.2, 0.7], [1.1, 1.15, 0.75], [1.45, 1.25, 0.72], [1.0, 1.08, 0.7]].map(([r, g, b]) => new Color(r, g, b));
  const kinds = ['broad', 'round', 'bloom'], kindOf = (a: number) => { const v = Math.floor(Math.abs(a) * 7.31) % 12; return v === 7 ? 2 : v % 2; };
  // The one that blossoms beside the way ahead, as in the picture of the village.
  const near = inside.map((t, i) => ({ x: t.x, z: t.z, a: t.a, s: 0.9 + (Math.floor(t.a * 3.3) % 5) * 0.06, k: i === 2 ? 2 : kindOf(t.a) })), away = beyond.map((t) => ({ ...t, k: kindOf(t.a) }));
  const quarter = (t: { x: number; z: number }) => (t.x < 0 ? 0 : 1) + (t.z < 0 ? 0 : 2);
  for (const [list, small] of [[near, light], [away, true]] as const) for (let q = 0; q < 4; q++) kinds.forEach((name, k) => {
    const mine = list.filter((t) => t.k === k && quarter(t) === q), shape = look.trees.find((t) => t.name === name && t.light === small)!; if (!mine.length) return;
    const wood = many(shape.wood, look.solid('bark', { vertexColors: false }), mine.length, list === near), crown = many(shape.leaves, card(k === 2 ? 'blossom' : 'leaf', { vertexColors: false }), mine.length, list === near);
    mine.forEach((t, i) => { put(wood, i, t.x, 0, t.z, t.s, t.s, t.s, t.a); put(crown, i, t.x, 0, t.z, t.s, t.s, t.s, t.a, k === 2 ? '#ffffff' : GREENS[Math.floor(Math.abs(t.a) * 5.7) % GREENS.length]); });
  });

  // ---------- the fence and beyond ----------
  {
    const R = far + 0.9, n = Math.round(2 * Math.PI * R / 2.4), seg = 2 * R * Math.sin(Math.PI / n), wood = look.solid('timber', { vertexColors: false, map: look.grey('timber'), color: '#8d7355' });
    const posts = many(new BoxGeometry(0.15, 1.15, 0.15).translate(0, 0.575, 0), wood, n), rails = many(new BoxGeometry(1, 0.1, 0.05), wood, n * 2);
    for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n, m = a + Math.PI / n; put(posts, i, Math.sin(a) * R, 0, Math.cos(a) * R, 1, 1, 1, a); for (const [k, y] of [[0, 0.5], [1, 0.92]]) put(rails, i * 2 + k, Math.sin(m) * R * Math.cos(Math.PI / n), y, Math.cos(m) * R * Math.cos(Math.PI / n), seg, 1, 1, m); }
  }
  const sails = new Group();
  {
    const a = -0.9, r = far + 26, x = Math.sin(a) * r, z = Math.cos(a) * r, face = Math.atan2(-x, -z); stock.frame(x, 0, z, face);
    stock.add('plaster', new CylinderGeometry(2.3, 3.6, 12, 16, 1), '#fff6e4', 0, 6); stock.add('stones', new CylinderGeometry(3.62, 3.8, 1.6, 16, 1), '#ffffff', 0, 0.8); stock.add('straw', new ConeGeometry(2.9, 3.2, 16), '#d9b878', 0, 13.6);
    sails.position.set(x + Math.sin(face) * 3.1, 11.2, z + Math.cos(face) * 3.1); sails.rotation.y = face; scene.add(sails);
    const wood = look.solid('timber', { vertexColors: false, map: look.grey('timber'), color: '#8d6f52' }), cloth = look.solid('plaster', { vertexColors: false, side: DoubleSide });
    for (let k = 0; k < 4; k++) { const arm = new Group(); arm.rotation.z = k * Math.PI / 2; sails.add(arm); const p = new Mesh(new BoxGeometry(0.16, 8.6, 0.12), wood), q = new Mesh(new BoxGeometry(1.5, 6.2, 0.05), cloth); p.position.y = 4.3; q.position.set(0.83, 5.3, 0); arm.add(p, q); }
  }

  stock.build(scene, {
    stones: look.solid('stones'), brick: look.solid('brick'), plaster: look.solid('plaster', { roughness: 0.95, normalScale: new Vector2(0.45, 0.45) }), timber: look.solid('timber', { map: look.grey('timber') }), roof: look.solid('roof', { side: DoubleSide, color: new Color(1.25, 1.12, 1.05) }),
    straw: look.solid('grass', { side: DoubleSide, map: look.grey('grass'), roughness: 1 }), slate: look.solid('roof', { side: DoubleSide, map: look.grey('roof') }),
    kerb: look.solid('plaster', { roughness: 0.95, normalScale: new Vector2(0.5, 0.5) }), smooth: look.solid('plaster', { roughness: 0.75, normalScale: new Vector2(0.35, 0.35) }),
    clay: look.solid('plaster', { roughness: 0.8 }), paint: look.solid(null, { roughness: 0.55 }), metal: look.solid(null, { roughness: 0.45, metalness: 0.55 }), gold: look.solid(null, { color: '#e2b04a', roughness: 0.28, metalness: 0.95 }),
    glass: look.solid(null, { color: light ? '#7f98a8' : '#5f7078', roughness: 0.08, metalness: 0.65, envMapIntensity: 1.6 }), dome: look.solid(null, { transparent: true, opacity: 0.42, roughness: 0.05, metalness: 0.3, side: DoubleSide, depthWrite: false }),
    glow: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), sheet: look.solid(null, { side: DoubleSide }),
    geranium: card('geranium'), bush: card('bush'), blossom: card('blossom'),
  }, new Set(['glow', 'dome', 'glass']));

  // ---------- what moves on the houses ----------
  const hands: { o: Mesh; m: Moving }[] = [];
  { const iron = look.solid(null, { vertexColors: false, color: '#c79a55', roughness: 0.4, metalness: 0.7 }), black = new MeshBasicMaterial({ color: '#23262c' });
    for (const m of moving) {
      const o = new Group(); o.position.set(m.x, m.y, m.z); o.rotation.y = m.a; scene.add(o); const turn = new Mesh(); o.add(turn); hands.push({ o: turn, m });
      if (m.kind === 'cog') for (const g of cog(m.r)) turn.add(new Mesh(g, iron)); else turn.add(new Mesh(new BoxGeometry(m.kind === 'hour' ? 0.13 : 0.09, m.kind === 'hour' ? 0.72 : 1.05, 0.03).translate(0, m.kind === 'hour' ? 0.3 : 0.44, m.kind === 'hour' ? 0 : 0.03), black));
    } }

  const wild = makeWild(scene, city, look, glow);
  return {
    ground, leaves, signs, board, doors, signed, wild,
    tick(clock, me) {
      wild.tick(clock, me);
      sails.rotation.z = -clock * 0.5; dome.rotation.y = 0.9 + clock * 0.0012;
      for (const p of smokes) { const t = (clock * 0.14 + p.t) % 1, s = 0.6 + t * 2.6; p.s.position.set(p.at.x + t * t * 2.6, p.at.y + t * 5, p.at.z + t * 1.1); p.s.scale.set(s, s, 1); (p.s.material as SpriteMaterial).opacity = 0.34 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.8; }
      // The water: ripples that drift, drops that rise from the top and fall from bowl to bowl.
      for (const m of pools) if (m.normalMap) { m.normalMap.repeat.setScalar(0.7); m.normalMap.offset.set(clock * 0.018, Math.sin(clock * 0.2) * 0.05 + clock * 0.011); }
      if (spray) {
        for (let i = 0; i < DROPS; i++) {
          const k = i % 3, a = i * 2.39996, t = (clock * (k === 0 ? 0.75 : 1.1) + i * 0.6180339) % 1; let r: number, y: number;
          if (k === 0) { const s = t * 1.25; r = 0.05 + s * 0.42; y = 3.1 + s * 2.7 - s * s * 2.45; if (y < 2.92) y = 2.92; } else if (k === 1) { r = 0.58 + t * 0.34; y = 2.9 - t * t * 0.86; } else { r = 1.26 + t * 0.38; y = 2.04 - t * t * 1.4; }
          drops[i * 3] = Math.sin(a) * r; drops[i * 3 + 1] = y; drops[i * 3 + 2] = Math.cos(a) * r;
        }
        spray.geometry.getAttribute('position').needsUpdate = true;
      }
      for (const d of ducks) { const a = d.at + clock * d.fast * d.way, r = d.r + Math.sin(clock * 0.13 + d.at * 2) * 0.7 * (d.r === 8.2 ? 0 : 1); d.g.position.set(lake.x + Math.sin(a) * r, 0.02 + Math.sin(clock * 1.7 + d.at * 5) * 0.012, lake.z + Math.cos(a) * r); d.g.rotation.y = a + d.way * Math.PI / 2; }
      const now = new Date(), minute = now.getMinutes() + now.getSeconds() / 60;
      for (const { o, m } of hands) o.rotation.z = m.kind === 'cog' ? clock * 0.35 * m.way + (m.way < 0 ? 0.16 : 0) : m.kind === 'hour' ? -(now.getHours() % 12 + minute / 60) * Math.PI / 6 : -minute * Math.PI / 30;
    },
  };
}
