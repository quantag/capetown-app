// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the devices of a VR room tell each other (lib/vr/session.ts carries it, sealed, over the room's line):
 *
 *   a place (may get lost, about 15 a second): where the person stands, where the head looks, where the hands are;
 *   a word (arrives for sure): what kind of figure the person shows, and how its picture is to be read.
 *
 * Everything that arrives is checked here before the room draws it: a number that is no number, a place outside
 * the room or a hand metres away from its head is refused, so nobody can put something where it cannot be.
 * No engine and no drawing here: the public page and the tests use this file too.
 */

/** The floor people can walk on is a circle of this radius, in metres, around the middle of the room. */
export const FLOOR = 7.5;
/** Eyes are never lower or higher than this over the floor. */
export const EYES_MIN = 0.4, EYES_MAX = 2.4;
/** A hand is at most this far from its head. */
export const REACH = 1.3;
/** Places go out this often, in milliseconds. */
export const POSE_MS = 66;

export type Quat = [number, number, number, number];
export type Vec = [number, number, number];
export interface Hand { at: Vec; turn: Quat }
export interface Pose {
  /** The eyes, in the room: x to the right, y up, z towards the viewer of the start. */
  at: Vec;
  /** Where the head looks. */
  turn: Quat;
  /** In a headset right now. */
  vr: boolean;
  left?: Hand;
  right?: Hand;
}

const F_VR = 1, F_LEFT = 2, F_RIGHT = 4;
const HAND = 12 + 8, BASE = 1 + 12 + 8;
export const POSE_MAX = BASE + 2 * HAND;

const putQuat = (v: DataView, o: number, q: Quat) => { for (let i = 0; i < 4; i++) v.setInt16(o + i * 2, Math.round(Math.max(-1, Math.min(1, q[i])) * 32767)); };
const getQuat = (v: DataView, o: number): Quat | null => {
  const q: Quat = [0, 0, 0, 0];
  let n = 0;
  for (let i = 0; i < 4; i++) { q[i] = v.getInt16(o + i * 2) / 32767; n += q[i] * q[i]; }
  // A turn has length one; what is far from it is no turn.
  if (n < 0.8 || n > 1.2) return null;
  const k = 1 / Math.sqrt(n);
  return [q[0] * k, q[1] * k, q[2] * k, q[3] * k];
};
const putVec = (v: DataView, o: number, p: Vec) => { for (let i = 0; i < 3; i++) v.setFloat32(o + i * 4, p[i]); };
const getVec = (v: DataView, o: number): Vec | null => {
  const p: Vec = [v.getFloat32(o), v.getFloat32(o + 4), v.getFloat32(o + 8)];
  return p.every(Number.isFinite) ? p : null;
};

/** Keeps a place on the floor and the eyes at a height a person can have. */
export function onFloor(at: Vec): Vec {
  const r = Math.hypot(at[0], at[2]), k = r > FLOOR ? FLOOR / r : 1;
  return [at[0] * k, Math.max(EYES_MIN, Math.min(EYES_MAX, at[1])), at[2] * k];
}

export function packPose(p: Pose): Uint8Array {
  const out = new Uint8Array(BASE + (p.left ? HAND : 0) + (p.right ? HAND : 0)), v = new DataView(out.buffer);
  out[0] = (p.vr ? F_VR : 0) | (p.left ? F_LEFT : 0) | (p.right ? F_RIGHT : 0);
  putVec(v, 1, p.at); putQuat(v, 13, p.turn);
  let o = BASE;
  for (const h of [p.left, p.right]) if (h) { putVec(v, o, h.at); putQuat(v, o + 12, h.turn); o += HAND; }
  return out;
}

/** The place in a packet, or null when it is not one a person in this room can be at. */
export function unpackPose(data: Uint8Array): Pose | null {
  if (data.length < BASE || data.length > POSE_MAX) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), f = data[0];
  if (f & ~(F_VR | F_LEFT | F_RIGHT)) return null;
  if (data.length !== BASE + (f & F_LEFT ? HAND : 0) + (f & F_RIGHT ? HAND : 0)) return null;
  const at = getVec(v, 1), turn = getQuat(v, 13);
  if (!at || !turn) return null;
  if (Math.hypot(at[0], at[2]) > FLOOR + 0.01 || at[1] < EYES_MIN - 0.01 || at[1] > EYES_MAX + 0.01) return null;
  const pose: Pose = { at, turn, vr: !!(f & F_VR) };
  let o = BASE;
  for (const side of ['left', 'right'] as const) {
    if (!(f & (side === 'left' ? F_LEFT : F_RIGHT))) continue;
    const h = getVec(v, o), t = getQuat(v, o + 12);
    o += HAND;
    if (!h || !t) return null;
    if (Math.hypot(h[0] - at[0], h[1] - at[1], h[2] - at[2]) > REACH) return null;
    pose[side] = { at: h, turn: t };
  }
  return pose;
}

/**
 * How the picture of a figure in three dimensions is to be read. The picture is one video: the colours in its left
 * half and, in its right half, how far every point is from the sensor, as a shade of grey (the nearer, the lighter;
 * black: nothing there).
 */
export interface Figure {
  /** How wide and how high the sensor sees, in degrees. */
  wide: number;
  high: number;
  /** The distances that the lightest and the darkest grey stand for, in metres. */
  near: number;
  far: number;
  /**
   * Where the floor is, when the sensor knows it (a Kinect does): which way is up as the sensor sees it (x to the
   * picture's right, y to its top, z away from the sensor) and how high the sensor is over the floor, in metres.
   * With it the figure stands on the room's floor at its true height; without it the picture's middle is put at
   * chest height.
   */
  floor?: { x: number; y: number; z: number; h: number };
}
export type Word = { k: 'figure'; on: false } | ({ k: 'figure'; on: true } & Figure);
export const WORD_MAX = 320;

/** The lightest grey that still means "nothing there". A video loses exact shades on its way, so the scale starts well above black. */
export const GREY_NONE = 24, GREY_FAR = 40, GREY_NEAR = 250;
/** The shade for a distance, 0 for nothing. */
export const greyOf = (metres: number, f: Pick<Figure, 'near' | 'far'>): number => (!(metres > 0) || metres < f.near || metres > f.far ? 0 : Math.round(GREY_NEAR - ((metres - f.near) / (f.far - f.near)) * (GREY_NEAR - GREY_FAR)));

const num = (x: unknown, lo: number, hi: number): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
export function figureFrom(x: any): Figure | null {
  const wide = num(x?.wide, 10, 150), high = num(x?.high, 10, 150), near = num(x?.near, 0.05, 10), far = num(x?.far, 0.1, 12);
  if (wide === null || high === null || near === null || far === null || far - near < 0.05) return null;
  const out: Figure = { wide, high, near, far };
  if (x?.floor !== undefined) {
    const fx = num(x.floor?.x, -1, 1), fy = num(x.floor?.y, 0.5, 1), fz = num(x.floor?.z, -1, 1), h = num(x.floor?.h, 0.2, 3);
    // Up must be a direction (length one) and mostly up: a sensor lying on its side has no floor to stand on.
    if (fx === null || fy === null || fz === null || h === null || Math.abs(Math.hypot(fx, fy, fz) - 1) > 0.05) return null;
    out.floor = { x: fx, y: fy, z: fz, h };
  }
  return out;
}
const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: true });
export function packWord(w: Word): Uint8Array {
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return te.encode(JSON.stringify(w.on ? { k: 'figure', on: true, wide: r(w.wide), high: r(w.high), near: r(w.near), far: r(w.far), ...(w.floor ? { floor: { x: r(w.floor.x), y: r(w.floor.y), z: r(w.floor.z), h: r(w.floor.h) } } : {}) } : { k: 'figure', on: false }));
}
export function unpackWord(data: Uint8Array): Word | null {
  if (data.length > WORD_MAX) return null;
  let x: any;
  try { x = JSON.parse(td.decode(data)); } catch { return null; }
  if (!x || typeof x !== 'object' || x.k !== 'figure') return null;
  if (x.on === false) return { k: 'figure', on: false };
  const f = x.on === true ? figureFrom(x) : null;
  return f ? { k: 'figure', on: true, ...f } : null;
}

/** A steady colour for a person, from their id: the same on every device. */
export function colourOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  const hue = (h >>> 0) % 360, s = 0.55, l = 0.55;
  const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}
