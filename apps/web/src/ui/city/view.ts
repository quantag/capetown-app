// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, BufferGeometry, Group, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, RingGeometry, Scene, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer, type Material, type Texture } from 'three';
import { SHOWN, SHOWN_ADMIN, type Person } from '../../lib/city/people';
import { GROUND, POST, UPPER, doorAt, into, route, settle, type City, type Door } from '../../lib/city/plan';
import { lookFor, myLook, wordOf, type Look } from '../../lib/figure/look';
import { makeFigure, type Figure } from '../figure3d';
import type { Surfaces } from './surfaces';
import { HAZE, SUN, buildVillage, canvasOf, glowTexture, rounded, standingShade, textureOf } from './village';

/**
 * The walking in the village of apps (lib/city/plan.ts), the people in it and the camera, with three.js. The village
 * itself, its houses and everything that stands and grows there, is drawn by ./village.ts; a person by
 * ../figure3d.ts.
 *
 * Walking: W A S D or the arrow keys (A and D turn, Q and E step sideways, Shift runs), a drag looks around, the
 * wheel moves the camera, a stick for the thumb (`stick`), a gamepad; a click or tap on a door or on the ground
 * walks there by itself, round the corners. The keys and the stick are those of the VR chat (lib/vr/world.ts).
 */
export interface CityView {
  /** The canvas changed its size. */
  fit(): void;
  /** Walk to this door by the shortest way; `now` stands there at once. */
  go(door: Door, now?: boolean): void;
  /** The thumb's stick: ahead and turn, each from -1 to 1. */
  stick(ahead: number, turn: number): void;
  /** While something lies over the city (an app that was opened), it neither moves nor paints. */
  pause(on: boolean): void;
  /** One picture now: for a city made `still`. */
  frame(): void;
  where(): { x: number; z: number; yaw: number; /** The way the figure faces, and whether it walks: what others are told. */ face: number; walking: boolean };
  /** The other people who are here now (lib/city/people.ts). Every place is put through the city's own walls; only the nearest are shown. */
  people(list: Person[]): void;
  /** My own figure, and over it what others see of me: my name and photo, or nothing. */
  dress(look: Look, tag?: { name: string; photo?: CanvasImageSource }): void;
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
  /** A click on somebody who shows a name. */
  onPerson?: (name: string) => void;
  /** My own figure to begin with. */
  look?: Look;
  /** What the public profile of somebody with this name shows: the figure they made and their photo. */
  lookOf?: (name: string) => Promise<{ look?: Look; photo?: CanvasImageSource } | null>;
  /** Everything moves as usual but a picture is painted only every two seconds (and by `frame`), and a coarse one where the light version is drawn: for tests on machines that draw 3D by hand. */
  still?: boolean;
  /** A phone or tablet: fewer pixels, a wider view. */
  hand?: boolean;
  /** The headset took over the picture, or gave it back. */
  onVr?: (on: boolean) => void;
}

/** The light around an administrator: a golden ring on the ground that shines, and sparks that rise. */
interface Aura { at(x: number, z: number, clock: number): void; close(): void }
function makeAura(scene: Scene, glow: Texture): Aura {
  const g = new Group(), shine = new MeshBasicMaterial({ map: glow, color: '#ffc24a', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const pool = new Mesh(new PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), shine); pool.position.y = 0.1; g.add(pool);
  const floor = new Mesh(new RingGeometry(0.76, 0.86, 56).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffc53d', transparent: true, depthWrite: false, toneMapped: false })); floor.position.y = 0.11; g.add(floor);
  const sparks = Array.from({ length: 7 }, (_, i) => { const s = new Sprite(new SpriteMaterial({ map: glow, color: '#fff2b8', transparent: true, blending: AdditiveBlending, depthWrite: false })); s.userData.i = i; g.add(s); return s; });
  scene.add(g);
  return {
    at(x, z, clock) {
      g.position.set(x, 0, z); const beat = Math.sin(clock * 2.2);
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
  rounded(x, l, 8, w, 80, 40); x.fillStyle = '#03141ce0'; x.fill();
  if (photo) { x.save(); x.beginPath(); x.arc(l + 40, 48, 34, 0, 7); x.clip(); try { x.drawImage(photo, l + 6, 14, 68, 68); } catch { /* a picture that cannot be drawn is left out */ } x.restore(); x.lineWidth = 3; x.strokeStyle = '#ffffff'; x.beginPath(); x.arc(l + 40, 48, 34, 0, 7); x.stroke(); }
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(name, l + 28 + (photo ? 62 : 0), 50, text);
  const s = new Sprite(new SpriteMaterial({ map: textureOf(c), transparent: true, depthWrite: false }));
  s.scale.set(3.2, 0.6, 1); s.position.y = high + 0.5;
  return s;
}

const KEYS: Record<string, string> = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyQ: 'stepLeft', KeyE: 'stepRight', ShiftLeft: 'run', ShiftRight: 'run' };

export function makeCity(canvas: HTMLCanvasElement, city: City, icons: Map<string, CanvasImageSource>, surfaces: Surfaces, opts: CityOptions): CityView {
  const renderer = new WebGLRenderer({ canvas, antialias: !opts.hand, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.setClearColor(HAZE);
  const scene = new Scene(), camera = new PerspectiveCamera(56, 1, 0.3, 3200);
  const { ground, leaves, signs, doors, signed, tick } = buildVillage(scene, city, icons, surfaces, renderer);
  const glow = glowTexture(), { light } = surfaces;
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

  // Other people: each walks towards the last place they told.
  interface Other { who: Figure; name: string; aura: Aura | null; ghost: boolean; shadow: boolean; tag: Sprite | null; shade: Mesh; x: number; z: number; face: number; tx: number; tz: number; tface: number; walking: boolean; phase: number; much: number }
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
  const ask = (name: string) => {
    if (shown.has(name) || !opts.lookOf) return;
    shown.set(name, {});
    void opts.lookOf(name).then((got) => { if (closed || !got) return; shown.set(name, got); for (const o of others.values()) if (o.name === name) dress(o); }).catch(() => {});
  };

  let x = city.start.x, z = city.start.z, yaw = city.start.a, pitch = 0.2, zoom = opts.hand ? 9.5 : 8, dist = zoom, faces = Math.PI, phase = 0, moving = 0;
  let near: Door | null = null, way: [number, number][] | null = null, goal: Door | null = null, mark: [number, number] | null = null;
  let paused = false, closed = false, clock = 0, last = performance.now();
  const held: Record<string, boolean> = {}, thumb = { ahead: 0, turn: 0 };
  let padDown = false;

  const typing = (e: Event) => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
  const keyDown = (e: KeyboardEvent) => {
    if (paused || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = KEYS[e.code];
    if (k) { held[k] = true; e.preventDefault(); } else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') && near && !(e.target as HTMLElement)?.closest?.('a, button')) { e.preventDefault(); opts.onOpen(); }
  };
  const keyUp = (e: KeyboardEvent) => { const k = KEYS[e.code]; if (k) held[k] = false; };
  const blur = () => { for (const k of Object.keys(held)) held[k] = false; thumb.ahead = thumb.turn = 0; };
  window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', blur);

  // A drag looks around; a press that did not move is a click on what lies under it.
  const ray = new Raycaster(), tip = new Vector2();
  let drag: { id: number; x: number; y: number; moved: number; at: number } | null = null;
  const walkTo = (to: [number, number], door: Door | null) => { const [tx, tz] = settle(city, to[0], to[1]); way = route(city, [x, z], [tx, tz]); goal = door; mark = door ? null : [tx, tz]; };
  /** What the ray points at is acted on. `jump`: in a headset one is there at once, and the door one stands at opens. */
  const act = (jump: boolean) => {
    const hit = ray.intersectObjects([leaves, signs, ground], false)[0];
    // Somebody who stands nearer than what is behind them.
    if (!jump) for (const o of others.values()) { const h = o.name ? ray.intersectObject(o.who.all, true)[0] : undefined; if (h && (!hit || h.distance < hit.distance)) return opts.onPerson?.(o.name); }
    if (!hit) return;
    const door = hit.object === leaves && hit.instanceId !== undefined ? doors[hit.instanceId] : hit.object === signs && hit.faceIndex != null ? signed[Math.floor(hit.faceIndex / 2)] : Math.hypot(hit.point.x, hit.point.z) < POST + 1 ? city.gate : null;
    if (door) { if (jump && near === door) return openFromVr(); return api.go(door, jump); }
    if (jump) { [x, z] = settle(city, hit.point.x, hit.point.z); way = null; goal = null; mark = null; return; }
    walkTo([hit.point.x, hit.point.z], null);
  };
  const click = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    tip.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(tip, camera);
    act(false);
  };
  // A headset's controllers: each shows a ray, and its trigger acts on what the ray points at.
  const turned = new Matrix4(), gaze = new Vector3();
  const openFromVr = () => { const s = session; if (!s) return opts.onOpen(); void s.end().catch(() => {}).then(() => opts.onOpen()); };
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
  const moved = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved > 8) { yaw -= dx * 0.0052; pitch = Math.min(1.15, Math.max(0.02, pitch + dy * 0.004)); }
  };
  const up = (e: PointerEvent) => { if (drag?.id !== e.pointerId) return; const d = drag; drag = null; if (e.type === 'pointerup' && d.moved <= 8 && performance.now() - d.at < 600) click(e.clientX, e.clientY); };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.min(22, Math.max(3.2, zoom * (e.deltaY > 0 ? 1.12 : 0.89))); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', moved); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('wheel', wheel, { passive: false });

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
    ahead = Math.max(-1, Math.min(1, ahead)); aside = Math.max(-1, Math.min(1, aside));
    if (ahead || aside || turn) { way = null; goal = null; mark = null; }
    yaw += Math.max(-1, Math.min(1, turn)) * 2.3 * dt;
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
    const [nx, nz] = settle(city, x + vx * dt, z + vz * dt), went = Math.hypot(nx - x, nz - z) / dt;
    x = nx; z = nz;
    moving += ((went > 0.4 ? Math.min(1, went / 5) : 0) - moving) * Math.min(1, dt * 10);
    if (went > 0.4) { phase += went * dt * 1.9; faces = turnTo(faces, Math.atan2(vx, vz), 12 * dt); } else if (session) faces = headYaw() + Math.PI;
    for (const o of others.values()) {
      const d = Math.hypot(o.tx - o.x, o.tz - o.z), k = Math.min(1, dt * 7);
      // Too far to have walked: they are simply there.
      if (d > 12) { o.x = o.tx; o.z = o.tz; } else { o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; }
      o.face = turnTo(o.face, o.tface, 10 * dt); o.much += ((o.walking || d > 0.3 ? 1 : 0) - o.much) * Math.min(1, dt * 8); o.phase += dt * 10 * o.much;
      o.who.all.position.set(o.x, 0, o.z); o.who.all.rotation.y = o.face; o.who.swing(o.phase, o.much); o.shade.position.set(o.x, 0.09, o.z); o.aura?.at(o.x, o.z, clock);
    }
    const now = doorAt(city, x, z);
    if (now !== near) { near = now; opts.onNear(near); }
  };

  /** How far along the line from the walker to the camera the first wall stands, from 0 to 1 (1: none). */
  const sight = (cx: number, cz: number, cy: number) => {
    let best = 1;
    for (const b of city.buildings) {
      if (cy > GROUND + UPPER + (b.h - GROUND - UPPER) * 0.5) continue;
      const [ax, az] = into(b, x, z), [bx, bz] = into(b, cx, cz), hw = b.w / 2 + 0.35, hd = b.d / 2 + 0.35;
      let t0 = 0, t1 = 1, hit = true;
      for (const [from, d, h] of [[ax, bx - ax, hw], [az, bz - az, hd]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(from) >= h) hit = false; continue; }
        let u = (-h - from) / d, v = (h - from) / d; if (u > v) [u, v] = [v, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      }
      if (hit && t0 < t1) best = Math.min(best, t0);
    }
    return best;
  };
  const eye = new Vector3();
  const place = (dt: number) => {
    me.all.position.set(x, 0, z); me.all.rotation.y = faces; me.swing(phase, moving); tick(clock);
    blob.position.x = x; blob.position.z = z; halo?.at(x, z, clock);
    if (session) {
      // The headset says where the eyes are; the frame they hang in stands where the walker stands.
      rig.position.set(x, 0, z); rig.rotation.y = yaw; me.all.visible = false;
      hint.visible = !!near; if (near) hint.position.set(near.x + Math.sin(near.a) * 0.4, 2.2, near.z + Math.cos(near.a) * 0.4);
      ring.visible = !!near; if (near) { ring.position.x = near.sx; ring.position.z = near.sz; (ring.material as MeshBasicMaterial).color.set(near.app.colour); }
      return;
    }
    const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dz = Math.cos(yaw) * cp, dy = Math.sin(pitch);
    const free = sight(x + dx * zoom, z + dz * zoom, 1.7 + dy * zoom) * zoom - 0.4, want = Math.max(1.4, Math.min(zoom, free));
    dist = want < dist ? want : dist + (want - dist) * Math.min(1, dt * 3);
    camera.position.set(x + dx * dist, 1.7 + dy * dist + 0.5, z + dz * dist);
    camera.lookAt(eye.set(x, 1.75, z));
    const at = near ? [near.sx, near.sz] : mark;
    ring.visible = !!at;
    if (at) { ring.position.x = at[0]; ring.position.z = at[1]; (ring.material as MeshBasicMaterial).color.set(near ? near.app.colour : '#ffffff'); (ring.material as MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.sin(clock * 4); const s = near ? 1 : 0.55; ring.scale.set(s, 1, s); }
  };
  const paint = () => { if (!closed) renderer.render(scene, camera); };
  const loop = () => {
    const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (paused) return;
    clock += dt; step(dt); place(dt); paint();
  };
  let ticks = 0;
  const quiet = opts.still ? setInterval(() => { if (closed || paused) return; clock += 0.05; step(0.05); if (++ticks % 40 === 0) { place(1); paint(); } }, 50) : undefined;
  if (!opts.still) renderer.setAnimationLoop(loop);

  const api: CityView = {
    fit() {
      if (session) return;
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setPixelRatio(opts.still && light ? 0.5 : Math.min(window.devicePixelRatio || 1, opts.hand ? 1.5 : 2)); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = w < h ? 74 : 56; camera.updateProjectionMatrix();
      if (opts.still) { place(1); paint(); }
    },
    go(door, now) {
      if (now) { x = door.sx; z = door.sz; yaw = door.a; faces = door.a + Math.PI; way = null; goal = null; mark = null; dist = zoom; return; }
      // Already there: only turn to it.
      if (Math.hypot(door.sx - x, door.sz - z) < 0.3) { goal = door; return; }
      walkTo([door.sx, door.sz], door);
    },
    stick(ahead, turn) { thumb.ahead = ahead; thumb.turn = turn; },
    pause(on) { paused = on; if (on) { blur(); void session?.end().catch(() => {}); } else last = performance.now(); },
    frame() { place(1); paint(); },
    where: () => ({ x, z, yaw, face: faces, walking: moving > 0.15 }),
    people(list) {
      const nearest = [...list].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, halo ? SHOWN_ADMIN : SHOWN), here = new Set(nearest.map((p) => p.id));
      for (const id of [...others.keys()]) if (!here.has(id)) leave(id);
      for (const p of nearest) {
        if (![p.x, p.z, p.face].every(Number.isFinite)) continue;
        const [tx, tz] = settle(city, p.x, p.z);
        let o = others.get(p.id);
        if (o && (o.name !== p.name || !!o.aura !== !!p.aura || o.ghost !== !!p.ghost || o.shadow !== !!p.shadow)) { leave(p.id); o = undefined; }
        if (!o) {
          // Somebody with no name looks different on every visit: nothing about them can be followed.
          const shade = new Mesh(blob.geometry, blob.material); shade.position.set(tx, 0.09, tz);
          o = { who: makeFigure(lookFor(p.id), light), name: p.name, aura: p.aura ? makeAura(scene, glow) : null, ghost: !!p.ghost, shadow: !!p.shadow, tag: null, shade, x: tx, z: tz, face: p.face, tx, tz, tface: p.face, walking: false, phase: 0, much: 0 };
          if (p.ghost) { o.who.ghost(); shade.visible = false; }
          if (p.shadow) { o.who.all.visible = false; shade.material = dark; shade.scale.set(1.15, 1, 1.15); }
          o.who.all.position.set(tx, 0, tz); scene.add(o.who.all, shade); others.set(p.id, o);
          if (p.name) { o.tag = nameTag(p.name, o.who.top); o.who.all.add(o.tag); o.tag.scale.multiplyScalar(1 / o.who.all.scale.x); o.tag.position.y /= o.who.all.scale.x; if (shown.get(p.name)?.look || shown.get(p.name)?.photo) dress(o); else ask(p.name); }
        }
        o.tx = tx; o.tz = tz; o.tface = p.face; o.walking = p.walking;
      }
    },
    aura(on) { if (on === !!halo) return; halo?.close(); halo = on ? makeAura(scene, glow) : null; halo?.at(x, z, clock); },
    dress(look, tag) {
      const at = me.all.position.clone(); scene.remove(me.all); dropTag(mine); mine = null; me.close();
      me = makeFigure(look, light); me.all.position.copy(at); me.all.rotation.y = faces; scene.add(me.all);
      if (tag) { mine = nameTag(tag.name, me.top, tag.photo); me.all.add(mine); mine.scale.multiplyScalar(1 / me.all.scale.x); mine.position.y /= me.all.scale.x; }
      if (opts.still) { place(1); paint(); }
    },
    looks: () => Object.fromEntries([...others.values()].filter((o) => o.name).map((o) => { const got = shown.get(o.name); return [o.name, { look: got?.look ? wordOf(got.look) : '', photo: !!got?.photo }]; })),
    async enterVr() {
      if (session || !xr) return;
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
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', moved); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('wheel', wheel);
      scene.traverse((o) => {
        const m = o as Mesh; m.geometry?.dispose?.();
        for (const mat of ([] as Material[]).concat(m.material ?? [])) { for (const v of Object.values(mat)) (v as Texture | null)?.isTexture && (v as Texture).dispose(); mat.dispose(); }
      });
      renderer.dispose();
    },
  };
  // A browser that is already in a headset when the page opens (it came from another page in VR) says so: no press is needed then.
  // Quest's browser does that only with a flag its user switched on (webxr-navigation-permission), so nobody is promised it.
  const granted = () => { void api.enterVr().catch(() => {}); };
  xr?.addEventListener?.('sessiongranted', granted);
  void hands;
  api.fit();
  // For pictures of the village from anywhere, while developing.
  if (import.meta.env.DEV) Object.assign(api, { cost: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }), plan: () => city.buildings.map((b) => ({ ...b, id: b.folder.id, doors: [], folder: null })), shot(from: [number, number, number], to: [number, number, number]) { place(1); me.all.visible = false; camera.position.set(...from); camera.lookAt(...to); paint(); me.all.visible = true; } });
  return api;
}
