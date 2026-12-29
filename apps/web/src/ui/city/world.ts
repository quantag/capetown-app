// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Camera, Raycaster, Scene, Vector3, WebGLRenderer } from 'three';
import type { Door } from '../../lib/city/plan';

/** A place one walks in: the village or what lies behind a portal (worlds.ts). view.ts does the walking, the people and the camera in all. */
export interface World {
  scene: Scene;
  /** Its own light and air: called when somebody comes in. */
  enter(renderer: WebGLRenderer): void;
  settle(x: number, z: number): [number, number];
  route(from: [number, number], to: [number, number]): [number, number][];
  doorAt(x: number, z: number): Door | null;
  /** How high the ground is. */
  high(x: number, z: number): number;
  /** How far along the line from the walker to the camera, which is at the height `cy`, the first wall stands: 0 to 1 (1: none). */
  sight(x: number, z: number, cx: number, cz: number, cy: number): number;
  /** What the ray meets first: a door, or a point of the ground. */
  pick(ray: Raycaster): { distance: number; point: Vector3; door: Door | null } | null;
  /** What moves by itself; `me` is where I walk and look. */
  tick(clock: number, me: { x: number; z: number; yaw: number }): void;
  /** Its own way to put the picture on the screen, with glow and shafts of light (lens.ts). Without it, and in a headset, the scene is painted as it is. */
  paint?(renderer: WebGLRenderer, camera: Camera): void;
  /** This device cannot keep up: paint less. 1 is all of it, towards 0 less. */
  ease?(share: number): void;
  /** Gives back what hangs on no thing in the scene. */
  close?(): void;
  /** A press on something of this place itself; true when it was one, and then nobody walks there. */
  tap?(ray: Raycaster): boolean;
  /** The mouse moves over it with no button held; null when it leaves the picture, begins to drag, or one leaves the place. */
  hover?(ray: Raycaster | null): void;
  /** True while others must not be told where I am: it would say more than my place does. */
  secret?: boolean;
  /** The portals that stand in it. */
  portals: Door[];
  /** The way the shadow of a person falls: the painted one of somebody far off as a turn from the village's, how dark it is, and where the sun stands that casts it. */
  shade: [turn: number, dark: number, sun: Vector3];
}
/** The part of the line from (ax, az) to (bx, bz), both in a box's own frame, that lies before the box: 0 to 1, 1 when it misses it. */
export function before(ax: number, az: number, bx: number, bz: number, hw: number, hd: number): number {
  let t0 = 0, t1 = 1;
  for (const [from, d, h] of [[ax, bx - ax, hw], [az, bz - az, hd]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(from) >= h) return 1; continue; }
    let u = (-h - from) / d, v = (h - from) / d; if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
  }
  return t0 < t1 ? t0 : 1;
}
