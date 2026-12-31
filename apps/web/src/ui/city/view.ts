// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HABITS, RIDES, TAKE_M, WAITS_S, drive, off, parked, round, type RideKind } from '../../lib/city/ride';
import { makeRide } from './rides';
import { AdditiveBlending, BufferGeometry, Group, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, RingGeometry, Scene, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer, type Material, type Texture } from 'three';
import { SHOWN, SHOWN_ADMIN, type Person } from '../../lib/city/people';
import { GROUND, OUT_PORTAL, POST, RING_Y, UPPER, doorAt, into, route, settle, worldOf, type City, type Door } from '../../lib/city/plan';
import { lookFor, myLook, wordOf, type Look } from '../../lib/figure/look';
import { makeFigure, type Figure } from '../figure3d';
import { makePortal } from './portal';
import { BEHIND } from './worlds';
import type { Surfaces } from './surfaces';
import { before, type World } from './world';
import { HAZE, SUN, buildVillage, canvasOf, glowTexture, rounded, standingShade, textureOf } from './village';
import { solidTo } from './houses';

/**
 * The walking in the village of apps (lib/city/plan.ts), the people in it and the camera, with three.js. The village
 * itself, its houses and everything that stands and grows there, is drawn by ./village.ts; a person by
 * ../figure3d.ts. Through the portal one comes to another planet (./planet.ts), which is fetched only then; the
 * walking is the same there (./world.ts).
 *
 * Walking: W A S D or the arrow keys (A and D step sideways, the arrows left and right turn, Shift runs), a drag looks around, the
 * wheel moves the camera, a stick for the thumb (`stick`), a gamepad; a click or tap on a door or on the ground
 * walks there by itself, round the corners. The keys and the stick are those of the VR chat (lib/vr/world.ts).
 */
export interface CityView {
  /** The canvas changed its size. */
  fit(): void;
  /** Walk to this door by the shortest way; `now` stands there at once. */
  go(door: Door, now?: boolean): void;
  /** Walk to this place, or as near to it as one can stand. */
  walk(x: number, z: number): void;
  /** Something lies over the lowest `px` pixels of the picture: what one looks at moves up into the rest. `to`: turns that way, and as long as something lies there one looks at the middle between oneself and it. */
  lift(px: number, to?: { x: number; z: number }): void;
  /** Takes the car or scooter one stands at, or gets off the one one drives. */
  ride(): void;
  /** The cars and scooters: where each is, and who has it ('me', somebody's id, or nobody). */
  rides(): { n: number; kind: RideKind; x: number; z: number; by: string }[];
  /** How far off the ground somebody is drawn, me with no id. */
  floats(id?: string): number;
  /** The thumb's stick: ahead and turn, each from -1 to 1. */
  stick(ahead: number, turn: number): void;
  /** While something lies over the city (an app that was opened), it neither moves nor paints. */
  pause(on: boolean): void;
  /** One picture now: for a city made `still`. */
  frame(): void;
  where(): { x: number; z: number; yaw: number; /** The way the figure faces, and whether it walks: what others are told. */ face: number; walking: boolean; /** Behind which portal, 0 in the village. */ planet: 0 | 1 | 2; /** The car or scooter one drives, 0 on foot. */ ride: number };
  /** Through the portal: to the other planet, or back. Comes back when one is there; fails when the planet did not arrive. */
  travel(portal?: Door): Promise<void>;
  /** The place one is in now. */
  world(): World;
  /** The other people who are here now (lib/city/people.ts). Every place is put through the city's own walls; only the nearest are shown. */
  people(list: Person[]): void;
  /** My own figure, and over it what others see of me: my name and photo, or nothing. */
  dress(look: Look, tag?: { name: string; photo?: CanvasImageSource }, guest?: boolean): void;
  /** Where over the head of somebody something can stand, in pixels of the picture; null when they are not seen. */
  over(id: string): { x: number; y: number } | null;
  /** The aura of an administrator around my own figure, as the others see it. */
  aura(on: boolean): void;
  /** What is drawn for the people with a name, by that name: the figure their profile shows ('' while it is any figure) and whether their photo is beside the name. */
  looks(): Record<string, { look: string; photo: boolean }>;
  /** In a headset: the village all around, seen with one's own eyes. Must be called from a press. */
  enterVr(): Promise<void>;
  leaveVr(): void;
  close(): void;
}
/** Can this device show the village in a headset? */
export const vrOffered = async (): Promise<boolean> => { try { return !!(await (navigator as Navigator & { xr?: XRSystem }).xr?.isSessionSupported('immersive-vr')); } catch { return false; } };
export interface CityOptions {
  /** The door one stands at changed (null: none). */
  onNear: (door: Door | null) => void;
  /** Enter, E or the gamepad's button at a door. */
  onOpen: () => void;
  /** One stands at a car or scooter that is free, or drives it (`on`), or neither (null). */
  onRide?: (ride: { kind: RideKind; on: boolean } | null) => void;
  /** A click on somebody who shows a name. */
  onPerson?: (name: string) => void;
  /** My own id among the others, while I am among them. */
  myId?: () => string;
  /** My own figure to begin with. */
  look?: Look;
  /** What the public profile of somebody with this name shows: the figure they made and their photo. */
  lookOf?: (name: string, again?: boolean) => Promise<{ look?: Look; photo?: CanvasImageSource } | null>;
  /** Everything moves as usual but a picture is painted only every two seconds (and by `frame`), and a coarse one where the light version is drawn: for tests on machines that draw 3D by hand. */
  still?: boolean;
  /** A phone or tablet: fewer pixels, a wider view. */
  hand?: boolean;
  /** One goes through a portal, by walking into it or by a press in a headset. */
  onPortal?: (portal: Door) => void;
  /** How much of the place behind a portal has arrived, 0 to 1. */
  onLoad?: (share: number) => void;
  /** The headset took over the picture, or gave it back. */
  onVr?: (on: boolean) => void;
  /** How much is drawn (lib/city/detail.ts); without it the full sharpness, smoothed except on a phone, eased while the device cannot keep up. */
  picture?: { scale: number; smooth: boolean; adapt: boolean };
  /** The full picture is too much for this device even with the fewest pixels: called once. */
  onWeak?: () => void;
  /** Where one stands to begin with, instead of the gate: after the picture was built anew. */
  at?: { x: number; z: number; yaw: number };
}

/** The light around an administrator: a golden ring on the ground that shines, and sparks that rise. */
interface Aura { at(x: number, z: number, clock: number, y?: number): void; close(): void }
function makeAura(scene: Scene, glow: Texture): Aura {
  const g = new Group(), shine = new MeshBasicMaterial({ map: glow, color: '#ffc24a', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const pool = new Mesh(new PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), shine); pool.position.y = 0.1; g.add(pool);
  const floor = new Mesh(new RingGeometry(0.76, 0.86, 56).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffc53d', transparent: true, depthWrite: false, toneMapped: false })); floor.position.y = 0.11; g.add(floor);
  const sparks = Array.from({ length: 7 }, (_, i) => { const s = new Sprite(new SpriteMaterial({ map: glow, color: '#fff2b8', transparent: true, blending: AdditiveBlending, depthWrite: false })); s.userData.i = i; g.add(s); return s; });
  scene.add(g);
  return {
    at(x, z, clock, y = 0) {
      g.position.set(x, y, z); const beat = Math.sin(clock * 2.2);
      shine.opacity = 0.62 + beat * 0.14; (floor.material as MeshBasicMaterial).opacity = 0.75 + beat * 0.2;
      for (const s of sparks) { const i = s.userData.i as number, t = (clock * 0.35 + i / 7) % 1, a = i * 2.4 + clock * 0.8; s.position.set(Math.sin(a) * 0.75, t * 2.3, Math.cos(a) * 0.75); s.scale.setScalar(0.26 * Math.sin(Math.PI * t) + 0.02); }
    },
    close() { scene.remove(g); floor.geometry.dispose(); pool.geometry.dispose(); (floor.material as Material).dispose(); shine.dispose(); for (const s of sparks) s.material.dispose(); },
  };
}

/** A name over a head, with the photo of the profile before it when there is one. */
function nameTag(name: string, high: number, photo?: CanvasImageSource): Sprite {
  const [c, x] = canvasOf(512, 96);
  x.font = '650 50px "Mona Sans", system-ui, sans-serif';
  const text = Math.min(photo ? 400 : 480, x.measureText(name).width), w = text + 56 + (photo ? 76 : 0), l = (512 - w) / 2;
  rounded(x, l, 8, w, 80, 40); x.fillStyle = name.startsWith('Guest') ? '#8a3f00f0' : '#03141ce0'; x.fill();
  if (photo) { x.save(); x.beginPath(); x.arc(l + 40, 48, 34, 0, 7); x.clip(); try { x.drawImage(photo, l + 6, 14, 68, 68); } catch { /* a picture that cannot be drawn is left out */ } x.restore(); x.lineWidth = 3; x.strokeStyle = '#ffffff'; x.beginPath(); x.arc(l + 40, 48, 34, 0, 7); x.stroke(); }
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(name, l + 28 + (photo ? 62 : 0), 50, text);
  const s = new Sprite(new SpriteMaterial({ map: textureOf(c), transparent: true, depthWrite: false }));
  s.scale.set(3.2, 0.6, 1); s.position.y = high + 0.5;
  return s;
}

const KEYS: Record<string, string> = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'stepLeft', ArrowLeft: 'left', KeyD: 'stepRight', ArrowRight: 'right', KeyQ: 'stepLeft', KeyE: 'stepRight', ShiftLeft: 'run', ShiftRight: 'run' };

export function makeCity(canvas: HTMLCanvasElement, city: City, icons: Map<string, CanvasImageSource>, surfaces: Surfaces, opts: CityOptions): CityView {
  const renderer = new WebGLRenderer({ canvas, antialias: opts.picture?.smooth ?? !opts.hand, stencil: true, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.setClearColor(HAZE);
  const village = new Scene(), camera = new PerspectiveCamera(56, 1, 0.3, 3200);
  const { ground, leaves, signs, board, doors, signed, tick, wild } = buildVillage(village, city, icons, surfaces, renderer);
  const glow = glowTexture(), { light } = surfaces;
  const aways = city.portals.filter((d) => BEHIND[d.app.id]).map((door) => ({ door, ...makePortal(village, door, 0, surfaces, glow, BEHIND[door.app.id].colours) }));
  const home: World = {
    scene: village, portals: aways.map((p) => p.door), shade: [0, 0.6, SUN], high: () => 0,
    enter: (r) => { r.toneMappingExposure = 1.18; r.setClearColor(HAZE); },
    settle: (x, z) => settle(city, x, z), route: (from, to) => route(city, from, to), doorAt: (x, z) => doorAt(city, x, z),
    sight(x, z, cx, cz, cy) {
      let best = 1;
      for (const b of city.buildings) if (cy <= solidTo(b)) best = Math.min(best, before(...into(b, x, z), ...into(b, cx, cz), b.w / 2 + 0.35, b.d / 2 + 0.35));
      return best;
    },
    pick(ray) {
      const hit = ray.intersectObjects([leaves, signs, board, ...aways.map((p) => p.face), ground], false)[0]; if (!hit) return null;
      const ring = aways.find((p) => p.face === hit.object), door = hit.object === board ? city.info : ring ? ring.door : hit.object === leaves && hit.instanceId !== undefined ? doors[hit.instanceId] : hit.object === signs && hit.faceIndex != null ? signed[Math.floor(hit.faceIndex / 2)] : Math.hypot(hit.point.x, hit.point.z) < POST + 1 ? city.gate : null;
      return { distance: hit.distance, point: hit.point, door };
    },
    tick: (clock, me) => { tick(clock, me); for (const p of aways) p.tick(clock); },
  };
  let on = home, behind = '', scene = village; const worlds = new Map<string, World>();
  // In a headset the eyes are the camera: it hangs in a frame that stands where the walker stands.
  const rig = new Group(); scene.add(rig); rig.add(camera);
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  let session: XRSession | null = null, snapped = false, pressed = false;

  // ---------- the walker ----------
  let me = makeFigure(opts.look ?? myLook(), light); scene.add(me.all);
  let mine: Sprite | null = null;
  // A person's shadow: painted, and long, because the sun stands low; it falls the way the shadows of the houses fall.
  const blob = new Mesh(new PlaneGeometry(1.15, 3.05).rotateX(-Math.PI / 2).translate(0, 0, 1.4).rotateY(Math.atan2(-SUN.x, -SUN.z)), new MeshBasicMaterial({ map: standingShade(), color: '#10131c', transparent: true, opacity: 0.6, depthWrite: false })); blob.position.y = 0.09; scene.add(blob);
  const ring = new Mesh(new RingGeometry(0.95, 1.12, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false })); ring.position.y = 0.1; ring.visible = false; scene.add(ring);

  // On uneven ground what lies flat under somebody lies along the slope.
  const upright = new Vector3(0, 1, 0), slope = new Vector3(), spin = new Quaternion();
  const lay = (m: Mesh, px: number, pz: number, over: number, turn = 0) => {
    const y = on.high(px, pz); m.position.set(px, y + over, pz);
    if (on === home) { m.quaternion.identity(); return; }
    slope.set(y - on.high(px + 0.5, pz), 0.5, y - on.high(px, pz + 0.5)).normalize(); m.quaternion.setFromUnitVectors(upright, slope).multiply(spin.setFromAxisAngle(upright, turn));
  };

  /** So many people have a shadow that moves with them, the nearest first; the others have the painted one. */
  const CAST = light ? 6 : 16, CAST_FAR = 26, level = new Vector3();
  const castBy = (who: Figure, spot: Mesh, px: number, pz: number, yes: boolean) => {
    spot.visible = !yes; if (!yes) return who.shade(null, upright, 0);
    const y = on.high(px, pz); level.set(y - on.high(px + 0.5, pz), 0.5, y - on.high(px, pz + 0.5)).normalize(); who.shade(on.shade[2], level, on.shade[1]);
  };

  // Other people: each walks towards the last place they told.
  interface Other { who: Figure; name: string; aura: Aura | null; guest: boolean; ghost: boolean; shadow: boolean; tag: Sprite | null; shade: Mesh; x: number; z: number; face: number; tx: number; tz: number; tface: number; walking: boolean; ride: number; /** How far off the ground: an administrator floats. */ up: number; lean: number; phase: number; much: number; /** Metres a second, about. */ pace: number }
  const others = new Map<string, Other>();
  const dropTag = (t: Sprite | null) => { if (!t) return; t.removeFromParent(); t.material.map?.dispose(); t.material.dispose(); };
  const leave = (id: string) => { const o = others.get(id); if (!o) return; scene.remove(o.who.all, o.shade); dropTag(o.tag); o.aura?.close(); o.who.close(); others.delete(id); };
  let halo: Aura | null = null;
  const dark = new MeshBasicMaterial({ map: blob.material.map, color: '#000', transparent: true, opacity: 0.85, depthWrite: false });
  // What a public profile shows of its owner, asked for once per name: the figure they made and their photo.
  const shown = new Map<string, { look?: Look; photo?: CanvasImageSource }>();
  const dress = (o: Other) => {
    const got = shown.get(o.name); if (!got) return;
    if (got.look) { const at = o.who.all.position.clone(), turn = o.who.all.rotation.y; scene.remove(o.who.all); dropTag(o.tag); o.who.close(); o.who = makeFigure(got.look, light); o.who.all.position.copy(at); o.who.all.rotation.y = turn; scene.add(o.who.all); o.tag = null; }
    if (!o.tag || got.photo) { dropTag(o.tag); o.tag = nameTag(o.name, o.who.top, got.photo); o.who.all.add(o.tag); o.tag.scale.multiplyScalar(1 / o.who.all.scale.x); o.tag.position.y /= o.who.all.scale.x; }
  };
  // Asked again whenever somebody comes in, since they may have changed their figure in between; until the answer they look as before.
  const askedAt = new Map<string, number>();
  const ask = (name: string) => {
    const t = performance.now(), last = askedAt.get(name);
    if (!opts.lookOf || (last !== undefined && t - last < 1000)) return;
    askedAt.set(name, t); if (!shown.has(name)) shown.set(name, {});
    void opts.lookOf(name, last !== undefined).then((got) => { if (closed || !got) return; shown.set(name, got); for (const o of others.values()) if (o.name === name) dress(o); }).catch(() => {});
  };

  // An administrator, known by the pass the server signed, floats half a metre above the ground and hardly stirs; the shadow stays below.
  const FLOAT = 0.5; let risen = 0, lean = 0;
  const bob = (seed: number) => (opts.still ? 0 : Math.sin(clock * 1.5 + seed) * 0.05);
  // ---------- the cars and scooters ----------
  // `by`: 'me', the id of whoever says they drive it, or nobody; `since`: when that began or ended.
  const rides = parked(city).map((spot, i) => { const body = makeRide(RIDES[i], i, light); village.add(body.all); return { n: i + 1, kind: RIDES[i], spot, body, ...spot, turn: 0, by: '', since: -WAITS_S }; });
  type Ride = (typeof rides)[number];
  let riding: Ride | null = null, offered: Ride | null = null, wish: Ride | null = null;
  const rideAt = (r: Ride, dt: number) => { r.body.all.position.set(r.x, 0, r.z); r.body.all.rotation.set(0, r.face, r.kind === 'scooter' ? (r.by ? -r.turn * Math.min(1, Math.abs(r.v) / 6) * 0.2 : 0.11) : 0); r.body.roll(r.v * dt, r.turn); };
  for (const r of rides) rideAt(r, 0);
  /** Where one can walk: round what stands parked, too. */
  const clear = (px: number, pz: number): [number, number] => { const [a, b] = on.settle(px, pz); return on === home ? on.settle(...round(rides.filter((r) => r !== riding && !r.by), a, b)) : [a, b]; };
  const say = () => opts.onRide?.(riding ? { kind: riding.kind, on: true } : offered ? { kind: offered.kind, on: false } : null);
  const getOn = (r: Ride) => {
    if (r.by || on !== home || session) return;
    riding = r; r.by = 'me'; r.since = clock; r.v = 0; wish = null; way = null; goal = null; mark = null; x = r.x; z = r.z; faces = r.face; moving = 0; say();
  };
  const getOff = () => {
    const r = riding; if (!r) return; riding = null; offered = null; r.by = ''; r.since = clock; r.v = 0; r.turn = 0; me.pose(null); me.all.rotation.z = 0;
    // Beside it, on the side where there is room.
    const [ml, ma] = HABITS[r.kind].mid, w = r.kind === 'car' ? 1.7 : 0.9;
    let best = clear(x, z), least = Infinity;
    for (const [l, a] of [[w, 0], [-w, 0], [0, -w - 1.2], [0, w + 1.2]]) { const p = off(x, z, r.face, ml + l, ma + a), q = clear(...p), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < least - 0.05) { least = d; best = q; } }
    [x, z] = best; rideAt(r, 0); say();
  };
  const toggle = () => { if (riding) getOff(); else if (offered) getOn(offered); };

  let lifted = 0, watched: { x: number; z: number } | null = null;
  let [x, z] = opts.at ? home.settle(opts.at.x, opts.at.z) : [city.start.x, city.start.z], yaw = opts.at?.yaw ?? city.start.a, pitch = 0.2, zoom = opts.hand ? 9.5 : 8, dist = zoom, faces = Math.PI, phase = 0, moving = 0, life: number | undefined;
  let near: Door | null = null, way: [number, number][] | null = null, goal: Door | null = null, mark: [number, number] | null = null;
  let told: Person[] = [], through = false;
  let paused = false, closed = false, clock = 0, last = performance.now();
  const held: Record<string, boolean> = {}, thumb = { ahead: 0, turn: 0 };
  let padDown = false;

  const typing = (e: Event) => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
  const keyDown = (e: KeyboardEvent) => {
    if (paused || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = KEYS[e.code];
    if (k) { held[k] = true; e.preventDefault(); } else if ((e.code === 'KeyF' || (e.code === 'Enter' && !near)) && (riding || offered) && !(e.target as HTMLElement)?.closest?.('a, button')) { e.preventDefault(); if (!e.repeat) toggle(); } else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') && near && !(e.target as HTMLElement)?.closest?.('a, button')) { e.preventDefault(); opts.onOpen(); }
  };
  const keyUp = (e: KeyboardEvent) => { const k = KEYS[e.code]; if (k) held[k] = false; };
  const blur = () => { for (const k of Object.keys(held)) held[k] = false; thumb.ahead = thumb.turn = 0; };
  window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', blur);

  // A drag looks around; a press that did not move is a click on what lies under it.
  const ray = new Raycaster(), tip = new Vector2();
  let drag: { id: number; x: number; y: number; moved: number; at: number } | null = null;
  const walkTo = (to: [number, number], door: Door | null) => { getOff(); wish = null; const [tx, tz] = clear(to[0], to[1]); way = on.route([x, z], [tx, tz]); goal = door; mark = door ? null : [tx, tz]; };
  /** What the ray points at is acted on. `jump`: in a headset one is there at once, and the door one stands at opens. */
  const act = (jump: boolean) => {
    const hit = on.pick(ray);
    // A car or scooter: at once when one stands at it, else one walks there and takes it. Somebody who drives does not walk off by a click beside the way.
    if (on === home && !jump) {
      let r: Ride | null = null, d = hit?.distance ?? Infinity; for (const q of rides) { const h = ray.intersectObject(q.body.all, true)[0]; if (h && h.distance < d) { d = h.distance; r = q; } }
      if (r && (r === riding || !r.by)) { if (r === riding || r === offered) return toggle(); if (!riding) { const [l, a] = HABITS[r.kind].mid; walkTo(off(r.x, r.z, r.face, l + (r.kind === 'car' ? 1.7 : 0.9), a), null); wish = r; } return; }
    }
    // Somebody who stands nearer than what is behind them.
    if (!jump) for (const o of others.values()) { const h = o.name ? ray.intersectObject(o.who.all, true)[0] : undefined; if (h && (!hit || h.distance < hit.distance)) return opts.onPerson?.(o.name); }
    if (!hit || (riding && !hit.door)) return;
    const { door } = hit;
    if (door) { if (jump && near === door) return openFromVr(); return api.go(door, jump); }
    if (jump) { [x, z] = on.settle(hit.point.x, hit.point.z); way = null; goal = null; mark = null; return; }
    walkTo([hit.point.x, hit.point.z], null);
  };
  const aim = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    tip.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(tip, camera);
  };
  const click = (cx: number, cy: number) => { aim(cx, cy); if (!on.tap?.(ray)) act(false); };
  // A headset's controllers: each shows a ray, and its trigger acts on what the ray points at.
  const turned = new Matrix4(), gaze = new Vector3();
  const openFromVr = () => { const s = session; if (near && on.portals.includes(near)) return opts.onPortal?.(near); if (!s) return opts.onOpen(); void s.end().catch(() => {}).then(() => opts.onOpen()); };
  const hands = [0, 1].map((i) => {
    const c = renderer.xr.getController(i);
    c.addEventListener('selectstart', () => { turned.identity().extractRotation(c.matrixWorld); ray.ray.origin.setFromMatrixPosition(c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(turned); act(true); });
    const beam = new Line(new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]), new LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 })); beam.scale.z = 14; c.add(beam);
    rig.add(c); return c;
  });
  // Read from the camera in the frame, which three.js keeps where the head is: the headset's own camera forgets the frame's turn when it has one eye only.
  const headYaw = () => { camera.getWorldDirection(gaze); return Math.atan2(-gaze.x, -gaze.z); };
  // Said at a door while in a headset, where the page's own button cannot be seen.
  const hint = (() => {
    const [c, g] = canvasOf(512, 96); rounded(g, 4, 8, 504, 80, 40); g.fillStyle = '#03141ce0'; g.fill();
    g.font = '650 40px "Mona Sans", system-ui, sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Trigger on the door opens it', 256, 50, 480);
    const sp = new Sprite(new SpriteMaterial({ map: textureOf(c), transparent: true, depthTest: false, depthWrite: false })); sp.scale.set(2.4, 0.45, 1); sp.visible = false; scene.add(sp); return sp;
  })();
  const down = (e: PointerEvent) => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: performance.now() }; canvas.setPointerCapture(e.pointerId); };
  const away = () => on.hover?.(null);
  const moved = (e: PointerEvent) => {
    if (!drag && on.hover && e.pointerType === 'mouse') { aim(e.clientX, e.clientY); on.hover(ray); }
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved > 8) { away(); yaw -= dx * 0.0052; pitch = Math.min(1.15, Math.max(0.02, pitch + dy * 0.004)); }
  };
  const up = (e: PointerEvent) => { if (drag?.id !== e.pointerId) return; const d = drag; drag = null; if (e.type === 'pointerup' && d.moved <= 8 && performance.now() - d.at < 600) click(e.clientX, e.clientY); };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.min(22, Math.max(3.2, zoom * (e.deltaY > 0 ? 1.12 : 0.89))); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', moved); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('pointerleave', away);

  const turnTo = (from: number, to: number, most: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + Math.max(-most, Math.min(most, d)); };
  const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);

  const step = (dt: number) => {
    let ahead = (held.ahead ? 1 : 0) - (held.back ? 1 : 0) + thumb.ahead, turn = (held.left ? 1 : 0) - (held.right ? 1 : 0) - thumb.turn, aside = (held.stepRight ? 1 : 0) - (held.stepLeft ? 1 : 0), run = !!held.run;
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected && p.axes.length >= 2);
    if (pad) {
      ahead -= dead(pad.axes[1]); aside += dead(pad.axes[0]); turn -= dead(pad.axes[2] ?? 0); run ||= !!pad.buttons[1]?.pressed || !!pad.buttons[7]?.pressed;
      const press = !!pad.buttons[0]?.pressed; if (press && !padDown && near) opts.onOpen(); padDown = press;
    }
    if (session) {
      // The left stick walks where one looks, the right one turns in steps, as headsets have it; A or X opens the door one stands at.
      for (const src of session.inputSources) {
        const g = src.gamepad, a = g?.axes; if (!g || !a || a.length < 4) continue;
        if (src.handedness === 'left') { aside += dead(a[2]); ahead -= dead(a[3]); }
        else if (src.handedness === 'right') { if (Math.abs(a[2]) > 0.6) { if (!snapped) { yaw -= Math.sign(a[2]) * Math.PI / 6; snapped = true; } } else if (Math.abs(a[2]) < 0.3) snapped = false; }
        const press = !!g.buttons[4]?.pressed; if (src.handedness === 'right') { if (press && !pressed && near) openFromVr(); pressed = press; }
      }
    }
    if (through) ahead = aside = turn = 0;
    if (riding) return steer(dt, ahead, turn - aside);
    ahead = Math.max(-1, Math.min(1, ahead)); aside = Math.max(-1, Math.min(1, aside));
    if (ahead || aside || turn) { way = null; goal = null; mark = null; wish = null; }
    yaw += Math.max(-1, Math.min(1, turn)) * 2.3 * dt;
    // People breathe, look about and blink; under a test they stand still.
    life = opts.still ? undefined : clock;
    let vx = 0, vz = 0;
    if (ahead || aside) {
      const speed = session ? 3.4 : run ? 9.5 : 5.4, looks = session ? headYaw() : yaw, fx = -Math.sin(looks), fz = -Math.cos(looks);
      vx = (fx * ahead - fz * aside) * speed; vz = (fz * ahead + fx * aside) * speed;
    } else if (way) {
      const [tx, tz] = way[0], d = Math.hypot(tx - x, tz - z), go = Math.min(d, 10.5 * dt);
      if (d < 0.2) { way.shift(); if (!way.length) { way = null; mark = null; } } else { vx = (tx - x) / d * go / dt; vz = (tz - z) / d * go / dt; yaw = turnTo(yaw, Math.atan2(-(tx - x), -(tz - z)), 2.6 * dt); }
    } else if (goal) {
      // Arrived: turn to the door.
      yaw = turnTo(yaw, goal.a, 3.5 * dt); faces = turnTo(faces, goal.a + Math.PI, 8 * dt);
      if (Math.abs(turnTo(yaw, goal.a, 9) - yaw) < 0.01) goal = null;
    }
    if (wish && !way) { const r = wish; wish = null; if (!r.by && Math.hypot(r.x - x, r.z - z) < TAKE_M + 1) return getOn(r); }
    const [nx, nz] = clear(x + vx * dt, z + vz * dt), went = Math.hypot(nx - x, nz - z) / dt;
    x = nx; z = nz;
    // Whoever turns on the spot takes small steps doing it.
    const facing = faces;
    if (went > 0.4) { phase += went * dt * 1.9; faces = turnTo(faces, Math.atan2(vx, vz), 12 * dt); } else if (session) faces = headYaw() + Math.PI;
    const spun = went > 0.4 || session ? 0 : Math.abs(faces - facing) / Math.max(dt, 0.001);
    if (spun > 0.8) phase += Math.min(spun, 5) * dt * 1.8;
    moving += ((went > 0.4 ? Math.min(1, went / 5) : spun > 0.8 ? 0.3 : 0) - moving) * Math.min(1, dt * 10);
    around(dt);
  };
  /** At the wheel: the same keys and stick, but it rolls. */
  const steer = (dt: number, ahead: number, left: number) => {
    const r = riding!, want = Math.max(-1, Math.min(1, left)); life = opts.still ? undefined : clock;
    r.turn += (want - r.turn) * Math.min(1, dt * 7);
    Object.assign(r, drive(r, r.kind, Math.max(-1, Math.min(1, ahead)), r.turn, dt, (px, pz) => { const [a, b] = home.settle(px, pz); return round(rides.filter((q) => q !== r && !q.by), a, b); }));
    x = r.x; z = r.z; moving = 0;
    // The camera comes round behind, unless one is looking about.
    yaw += r.face - faces; faces = r.face; if (!drag && Math.abs(r.v) > 0.6) yaw = turnTo(yaw, faces + Math.PI, (0.6 + Math.abs(r.v) * 0.16) * dt);
    around(dt);
  };
  /** What goes on around me: the others, the cars and scooters, the portals and the doors. */
  const around = (dt: number) => {
    let casting = 0;
    for (const o of others.values()) {
      const d = Math.hypot(o.tx - o.x, o.tz - o.z), k = Math.min(1, dt * 7);
      // Too far to have walked: they are simply there.
      if (d > 12) { o.x = o.tx; o.z = o.tz; } else { o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; }
      const was = o.face; o.face = turnTo(o.face, o.tface, 10 * dt); const drives = o.ride > 0, floats = !!o.aura && !drives, walks = !drives && !floats && (o.walking || d > 0.3), spun = !walks && !floats && Math.abs(o.face - was) > 0.8 * dt;
      o.pace += (Math.min(11, d * 7) - o.pace) * Math.min(1, dt * 4); o.much += ((walks ? 1 : spun ? 0.3 : 0) - o.much) * Math.min(1, dt * 8); o.phase += dt * (walks ? Math.max(8, o.pace * 1.9) : 7) * o.much;
      o.up += ((floats ? FLOAT : 0) - o.up) * Math.min(1, dt * 4); o.lean += ((floats && (o.walking || d > 0.3) ? 0.13 : 0) - o.lean) * Math.min(1, dt * 4); o.who.all.rotation.x = o.lean; const oy = on.high(o.x, o.z) + o.who.pose(drives ? RIDES[o.ride - 1] : null) + o.up + (floats ? bob(1) : 0); o.who.all.position.set(o.x, oy, o.z); o.who.all.rotation.y = o.face; o.who.swing(o.phase, o.much, life); lay(o.shade, o.x, o.z, 0.09, on.shade[0]); o.aura?.at(o.x, o.z, clock, on.high(o.x, o.z));
      if (drives) { o.who.shade(null, upright, 0); o.shade.visible = false; } else if (!o.ghost && !o.shadow) castBy(o.who, o.shade, o.x, o.z, o.up < 0.02 && casting < CAST && Math.hypot(o.x - x, o.z - z) < CAST_FAR && ++casting > 0);
    }
    if (on === home) for (const r of rides) {
      const o = r.by && r !== riding ? others.get(r.by) : undefined;
      if (o) { const was = r.face; r.v = Math.hypot(o.x - r.x, o.z - r.z) / Math.max(dt, 0.001) * (Math.sin(o.face) * (o.x - r.x) + Math.cos(o.face) * (o.z - r.z) < 0 ? -1 : 1); r.x = o.x; r.z = o.z; r.face = o.face; const swing = (turnTo(was, r.face, 9) - was) / Math.max(dt, 0.001); r.turn += (Math.max(-1, Math.min(1, swing / 1.3)) - r.turn) * Math.min(1, dt * 6); }
      // Left alone for a while it is back at its place, when nobody is beside it.
      else if (!r.by && clock - r.since > WAITS_S && (r.x !== r.spot.x || r.z !== r.spot.z) && Math.hypot(r.x - x, r.z - z) > 6) Object.assign(r, r.spot, { turn: 0 });
      rideAt(r, dt);
    }
    const free = riding || on !== home || session || through ? null : rides.reduce<Ride | null>((best, r) => { const [mx, mz] = off(r.x, r.z, r.face, ...HABITS[r.kind].mid), d = Math.hypot(mx - x, mz - z); return !r.by && d < TAKE_M && (!best || d < Math.hypot(best.x - x, best.z - z)) ? r : best; }, null);
    if (free !== offered) { offered = free; if (!riding) say(); }
    // Into the ring is through it.
    if (!through) for (const p of on.portals) { const [px, pz] = into(p, x, z); if (Math.abs(px) < 1.6 && Math.abs(pz) < 0.45) { through = true; way = null; goal = null; mark = null; opts.onPortal?.(p); break; } }
    const now = riding && Math.abs(riding.v) > 2.5 ? null : on.doorAt(x, z);
    if (now !== near) { near = now; opts.onNear(near); }
  };

  /** How much of the line from the walker to the camera is free, from 0 to 1. A portal stands in the way like a wall. */
  const sight = (cx: number, cz: number, cy: number) => {
    let free = on.sight(x, z, cx, cz, cy);
    for (const p of on.portals) if (cy <= on.high(p.x, p.z) + RING_Y * 2 + 1) free = Math.min(free, before(...into(p, x, z), ...into(p, cx, cz), 2.7, 0.5));
    return free;
  };
  const eye = new Vector3();
  const place = (dt: number) => {
    const y = on.high(x, z);
    const floats = !!halo && !riding && !session; risen += ((floats ? FLOAT : 0) - risen) * Math.min(1, dt * 4); lean += ((floats ? 0.13 * moving : 0) - lean) * Math.min(1, dt * 6);
    me.all.position.set(x, y + me.pose(riding?.kind ?? null, riding?.turn) + risen + (floats ? bob(0) : 0), z); me.all.rotation.set(lean, faces, riding ? riding.body.all.rotation.z : 0); me.swing(phase, floats ? 0 : moving, life); on.tick(clock, { x, z, yaw: session ? headYaw() : yaw });
    lay(blob, x, z, 0.09, on.shade[0]); castBy(me, blob, x, z, !session && risen < 0.02); if (riding) { me.shade(null, upright, 0); blob.visible = false; } halo?.at(x, z, clock, y);
    if (session) {
      // The headset says where the eyes are; the frame they hang in stands where the walker stands.
      rig.position.set(x, y, z); rig.rotation.y = yaw; me.all.visible = false;
      hint.visible = !!near; if (near) hint.position.set(near.x + Math.sin(near.a) * 0.4, on.high(near.x, near.z) + 2.2, near.z + Math.cos(near.a) * 0.4);
      ring.visible = !!near; if (near) { lay(ring, near.sx, near.sz, 0.1); (ring.material as MeshBasicMaterial).color.set(near.app.colour); }
      return;
    }
    const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dz = Math.cos(yaw) * cp, dy = Math.sin(pitch);
    const free = sight(x + dx * zoom, z + dz * zoom, y + 1.7 + dy * zoom) * zoom - 0.4, want = Math.max(1.4, Math.min(zoom, free));
    dist = want < dist ? want : dist + (want - dist) * Math.min(1, dt * 3);
    const cx = x + dx * dist, cz = z + dz * dist; camera.position.set(cx, Math.max(y + 1.7 + dy * dist + 0.5, on.high(cx, cz) + 0.6), cz);
    if (watched && Math.hypot(watched.x - x, watched.z - z) < 16) eye.set(x + (watched.x - x) * 0.5, y + 1.6, z + (watched.z - z) * 0.5); else eye.set(x, y + 1.75 + risen * 0.6, z); camera.lookAt(eye);
    const at = near ? [near.sx, near.sz] : mark;
    ring.visible = !!at;
    if (at) { lay(ring, at[0], at[1], 0.1); (ring.material as MeshBasicMaterial).color.set(near ? near.app.colour : '#ffffff'); (ring.material as MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.sin(clock * 4); const s = near ? 1 : 0.55; ring.scale.set(s, 1, s); }
  };
  const paint = () => { if (closed) return; if (on.paint && !session) on.paint(renderer, camera); else renderer.render(scene, camera); };
  const loop = () => {
    const t = performance.now(), ms = t - last, dt = Math.min(0.05, ms / 1000); last = t;
    if (paused) return;
    keepUp(ms);
    clock += dt; step(dt); place(dt); paint();
  };
  // A device that cannot keep up paints fewer pixels, step by step; that is hardly seen, a jerk is.
  const most = Math.min(window.devicePixelRatio || 1, opts.hand ? 1.5 : 2) * (opts.picture?.scale ?? 1), floor = Math.min(most, 0.7 * (opts.picture?.scale ?? 1)), adapt = opts.picture?.adapt ?? true; let sharp = most, least = 1, weakTold = false; const ease = () => on.ease?.(sharp / most * least); let slow = 0, frames = 0, calm = 1500, long = 0;
  const keepUp = (ms: number) => {
    // The first moments after one came in, and a pause of the whole page, say nothing.
    // One long gap is a pause of the page; several in a row are a machine that paints that slowly, and it most of all needs less.
    if (!adapt || session) return;
    if (ms <= 400) long = 0; else if (++long < 3) return;
    const took = Math.min(ms, 1000);
    if (calm > 0) { calm -= took; return; }
    slow += took; if (++frames < 40 && (slow < 3000 || frames < 3)) return;
    if (slow / frames > 23 && sharp > floor) { sharp = Math.max(floor, sharp * 0.84); ease(); api.fit(); calm = 1000; }
    else if (slow / frames > 23) {
      // Fewer pixels were not enough: the lighter picture is, and only who built this one can change to it (ui/City.tsx).
      if (!light && !weakTold) { weakTold = true; opts.onWeak?.(); }
      if (least > 0.1) { least *= 0.7; ease(); calm = 1000; }
    }
    slow = 0; frames = 0;
  };
  let ticks = 0;
  const quiet = opts.still ? setInterval(() => { if (closed || paused) return; clock += 0.05; step(0.05); if (++ticks % 40 === 0) { place(1); paint(); } }, 50) : undefined;
  if (!opts.still) renderer.setAnimationLoop(loop);

  const api: CityView = {
    fit() {
      if (session) return;
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setPixelRatio(opts.still && light ? 0.5 * (opts.picture?.scale ?? 1) : sharp); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = w < h ? 74 : 56; if (lifted) camera.setViewOffset(w, h, 0, Math.min(lifted, h * 0.6) / 2, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix();
      if (opts.still) { place(1); paint(); }
    },
    go(door, now) {
      getOff(); wish = null;
      if (now) { x = door.sx; z = door.sz; yaw = door.a; faces = door.a + Math.PI; way = null; goal = null; mark = null; dist = zoom; return; }
      // Already there: only turn to it.
      if (Math.hypot(door.sx - x, door.sz - z) < 0.3) { goal = door; return; }
      walkTo([door.sx, door.sz], door);
    },
    lift(px, to) { lifted = px; if (!px) watched = null; if (to) { watched = to; if (Math.hypot(x - to.x, z - to.z) > 1) yaw = Math.atan2(x - to.x, z - to.z); pitch = Math.max(pitch, 0.5); } api.fit(); },
    walk(tx, tz) { walkTo([tx, tz], null); },
    floats: (id) => (id ? others.get(id)?.up ?? 0 : risen), ride: toggle, rides: () => rides.map((r) => ({ n: r.n, kind: r.kind, x: r.x, z: r.z, by: r.by })),
    stick(ahead, turn) { thumb.ahead = ahead; thumb.turn = turn; },
    pause(on) { paused = on; if (on) { if (riding) riding.v = 0; blur(); void session?.end().catch(() => {}); } else last = performance.now(); },
    frame() { place(1); paint(); },
    where: () => ({ x, z, yaw, face: faces, walking: riding ? Math.abs(riding.v) > 0.3 : moving > 0.15, planet: worldOf(behind), ride: riding?.n ?? 0 }),
    world: () => on,
    async travel(portal) {
      const from = portal ?? on.portals[0], to = on === home ? from.app.id : ''; if (to && !BEHIND[to]) return;
      getOff(); wish = null; through = true; blur(); way = null; goal = null; mark = null;
      try {
        if (to && !worlds.has(to)) { const make = await BEHIND[to].make(); if (closed) return; const place = await make(surfaces, glow, renderer, opts.onLoad ?? (() => {})); if (closed) return; worlds.set(to, place); }
      } catch (e) { through = false; if (!closed) { x = from.sx; z = from.sz; } throw e; }
      if (closed) return;
      for (const id of [...others.keys()]) leave(id);
      const aura = !!halo; halo?.close(); halo = null;
      on.hover?.(null); const came = behind; behind = to; on = to ? worlds.get(to)! : home; scene = on.scene; on.enter(renderer); ease(); renderer.shadowMap.needsUpdate = true;
      scene.add(me.all, blob, ring, hint, rig); blob.material.opacity = on.shade[1];
      if (aura) halo = makeAura(scene, glow);
      // One comes out in front of the other portal and looks away from it.
      const exit = (to ? null : on.portals.find((p) => p.app.id === came)) ?? on.portals[0];
      [x, z] = on.settle(exit.x + Math.sin(exit.a) * OUT_PORTAL, exit.z + Math.cos(exit.a) * OUT_PORTAL); yaw = exit.a + Math.PI; faces = exit.a; pitch = on === home ? 0.2 : 0.1; dist = 6; near = null; opts.onNear(null);
      through = false; calm = 1500; api.people(told); last = performance.now(); place(1); paint();
    },
    people(list) {
      told = list;
      // Who drives what, by their own word. Two who took the same one at the same moment: the one with the smaller id keeps it, but nobody takes it from under somebody later.
      const at = new Map<number, Person>(); for (const p of list) { if (!p.ride || p.planet) continue; const had = at.get(p.ride), by = rides[p.ride - 1].by; if (!had || p.id === by || (had.id !== by && p.id < had.id)) at.set(p.ride, p); }
      for (const r of rides) {
        const p = at.get(r.n);
        if (r === riding) { if (p && clock - r.since < 1.5 && !p.ghost && p.id < (opts.myId?.() ?? '')) getOff(); else continue; }
        if (p) { if (r.by !== p.id) { r.by = p.id; r.since = clock; } if (!others.has(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z)) { [r.x, r.z] = home.settle(p.x, p.z); r.face = p.face; } } else if (r.by) { r.by = ''; r.since = clock; r.v = 0; r.turn = 0; }
      }
      const nearest = list.filter((p) => (p.planet ?? 0) === worldOf(behind)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, halo ? SHOWN_ADMIN : SHOWN), here = new Set(nearest.map((p) => p.id));
      for (const id of [...others.keys()]) if (!here.has(id)) leave(id);
      for (const p of nearest) {
        if (![p.x, p.z, p.face].every(Number.isFinite)) continue;
        const [tx, tz] = on.settle(p.x, p.z);
        let o = others.get(p.id);
        if (o && (o.name !== p.name || !!o.aura !== !!p.aura || o.guest !== !!p.guest || o.ghost !== !!p.ghost || o.shadow !== !!p.shadow)) { leave(p.id); o = undefined; }
        if (!o) {
          // Somebody with no name looks different on every visit: nothing about them can be followed.
          const shade = new Mesh(blob.geometry, blob.material); lay(shade, tx, tz, 0.09, on.shade[0]);
          o = { who: makeFigure(lookFor(p.id), light, p.guest), name: p.name, guest: !!p.guest, aura: p.aura ? makeAura(scene, glow) : null, ghost: !!p.ghost, shadow: !!p.shadow, tag: null, shade, x: tx, z: tz, face: p.face, tx, tz, tface: p.face, walking: false, ride: 0, up: p.aura ? FLOAT : 0, lean: 0, phase: 0, much: 0, pace: 0 };
          if (p.ghost) { o.who.ghost(); shade.visible = false; }
          if (p.shadow) { o.who.all.visible = false; shade.material = dark; shade.scale.set(1.15, 1, 1.15); }
          o.who.all.position.set(tx, on.high(tx, tz), tz); scene.add(o.who.all, shade); others.set(p.id, o);
          if (p.name) { o.tag = nameTag(p.name, o.who.top); o.who.all.add(o.tag); o.tag.scale.multiplyScalar(1 / o.who.all.scale.x); o.tag.position.y /= o.who.all.scale.x; if (shown.get(p.name)?.look || shown.get(p.name)?.photo) dress(o); if (!p.guest) ask(p.name); }
        }
        o.tx = tx; o.tz = tz; o.tface = p.face; o.walking = p.walking; o.ride = p.planet || at.get(p.ride ?? 0) !== p || rides[p.ride! - 1] === riding ? 0 : p.ride!; if (!o.ride) o.who.all.rotation.z = 0;
      }
    },
    aura(shows) { if (shows === !!halo) return; halo?.close(); halo = shows ? makeAura(scene, glow) : null; halo?.at(x, z, clock, on.high(x, z)); },
    over(id) {
      const o = others.get(id), w = canvas.clientWidth, h = canvas.clientHeight; if (!o || session || !o.who.all.visible) return null;
      camera.updateMatrixWorld(); const v = new Vector3(o.x, on.high(o.x, o.z) + o.up + o.who.top + (o.tag ? 0.95 : 0.35), o.z).project(camera);
      return v.z > 1 || Math.abs(v.x) > 1.1 ? null : { x: Math.max(70, Math.min(w - 70, (v.x + 1) / 2 * w)), y: Math.max(130, Math.min(h - 60, (1 - v.y) / 2 * h)) };
    },
    dress(look, tag, guest) {
      const at = me.all.position.clone(); scene.remove(me.all); dropTag(mine); mine = null; me.close();
      me = makeFigure(look, light, guest); me.all.position.copy(at); me.all.rotation.y = faces; scene.add(me.all);
      if (tag) { mine = nameTag(tag.name, me.top, tag.photo); me.all.add(mine); mine.scale.multiplyScalar(1 / me.all.scale.x); mine.position.y /= me.all.scale.x; }
      if (opts.still) { place(1); paint(); }
    },
    looks: () => Object.fromEntries([...others.values()].filter((o) => o.name).map((o) => { const got = shown.get(o.name); return [o.name, { look: got?.look ? wordOf(got.look) : '', photo: !!got?.photo }]; })),
    async enterVr() {
      if (session || !xr) return;
      getOff();
      const s = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      session = s;
      s.addEventListener('end', () => {
        // Back on the screen one stands where one stood in the headset.
        session = null; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); me.all.visible = true; hint.visible = false; dist = zoom;
        api.fit(); opts.onVr?.(false);
      });
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); way = null; goal = null; mark = null;
      await renderer.xr.setSession(s);
      opts.onVr?.(true);
    },
    leaveVr() { void session?.end().catch(() => {}); },
    close() {
      closed = true; void session?.end().catch(() => {}); xr?.removeEventListener?.('sessiongranted', granted); clearInterval(quiet); renderer.setAnimationLoop(null);
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', moved); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('pointerleave', away);
      for (const w of [home, ...worlds.values()]) w.scene.traverse((o) => {
        const m = o as Mesh; m.geometry?.dispose?.();
        for (const mat of ([] as Material[]).concat(m.material ?? [])) { for (const v of Object.values(mat)) (v as Texture | null)?.isTexture && (v as Texture).dispose(); mat.dispose(); }
      });
      for (const r of rides) r.body.close(); worlds.forEach((w) => w.close?.()); renderer.dispose();
    },
  };
  // A browser that is already in a headset when the page opens (it came from another page in VR) says so: no press is needed then.
  // Quest's browser does that only with a flag its user switched on (webxr-navigation-permission), so nobody is promised it.
  const granted = () => { void api.enterVr().catch(() => {}); };
  xr?.addEventListener?.('sessiongranted', granted);
  void hands;
  api.fit();
  // For pictures of the village from anywhere, while developing.
  if (import.meta.env.DEV) Object.assign(api, { screen: (px: number, py: number, pz: number) => { place(1); camera.updateMatrixWorld(); const v = new Vector3(px, py, pz).project(camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, cost: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }), portalAt: () => ({ ...on.portals[0] }), wild, seenHere: () => others.size, plan: () => city.buildings.map((b) => ({ ...b, id: b.folder.id, doors: [], folder: null })), shot(from: [number, number, number], to: [number, number, number], at?: number) { if (at !== undefined) clock = at; place(1); me.all.visible = false; camera.position.set(...from); camera.lookAt(...to); paint(); me.all.visible = true; } });
  return api;
}
