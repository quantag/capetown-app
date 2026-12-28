// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import type { UKind } from '../../lib/games/empires';
import { at, join, tint } from './paint';

/**
 * The people of Empires and their horses, put together from round and tapered pieces, each with its own colour. A
 * person is a body with a head, two arms and two legs; what a hand holds belongs to the arm. Arms hang from the
 * shoulder and legs from the hip, which is where they turn (see person() in ./view.ts). Sizes are in tiles.
 */
export const HIP = 0.34, SHOULDER = 0.565, WIDE = 0.098, SADDLE = 0.27;
export interface Figure { body: BufferGeometry; right: BufferGeometry; left: BufferGeometry; leg: BufferGeometry }

const TEAM = ['#234f9e', '#97271e'], DEEP = ['#173a7c', '#711a15'];
const SKIN = '#c08a62', HAIR = '#3d2817', STEEL = '#a9aeb4', DARK = '#6e747b', MAIL = '#7b8086', LEATHER = '#5a3a20', BOOT = '#33231a', WOOD = '#6e4a28', LINEN = '#b3a07c', STRAW = '#c2a45a', BRASS = '#b8903c';
const c = new Color();
const dye = (g: BufferGeometry, hex: string, shade = 0.18) => { g.computeBoundingBox(); const b = g.boundingBox!; c.set(hex); return tint(g, c.r, c.g, c.b, shade, b.min.y, b.max.y); };
const ball = (hex: string, rx: number, ry: number, rz: number, x: number, y: number, z: number, tilt = 0, n = 10) => dye(at(new SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(rx, ry, rz), x, y, z, 0, tilt), hex);
/** A tapered round piece; flat makes it an oval. */
const tube = (hex: string, top: number, low: number, h: number, x: number, y: number, z: number, flat = 1, rx = 0, rz = 0, n = 9) => dye(at(new CylinderGeometry(top, low, h, n).scale(1, 1, flat), x, y, z, 0, rx, rz), hex);
const box = (hex: string, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) => dye(at(new BoxGeometry(w, h, d), x, y, z, ry, rx, rz), hex);
const cone = (hex: string, r: number, h: number, x: number, y: number, z: number, n = 12) => dye(at(new ConeGeometry(r, h, n), x, y, z), hex);

export function figure(k: UKind, o: number): Figure {
  const team = TEAM[o], deep = DEEP[o], armed = k === 'sword' || k === 'knight', body: BufferGeometry[] = [];
  // Trunk: hips, waist, chest, the neck and the head.
  const cloth = k === 'villager' ? LINEN : armed ? MAIL : team;
  body.push(tube(cloth, 0.088, 0.066, 0.17, 0, 0.5, 0, 0.66), ball(cloth, 0.092, 0.045, 0.062, 0, 0.575, 0), tube(cloth, 0.068, 0.078, 0.07, 0, 0.395, 0, 0.72), tube(SKIN, 0.026, 0.03, 0.05, 0, 0.62, 0), ball(SKIN, 0.045, 0.055, 0.05, 0, 0.675, 0.004), ball(SKIN, 0.009, 0.013, 0.012, 0, 0.67, 0.053, 0, 6));
  body.push(tube(LEATHER, 0.074, 0.075, 0.022, 0, 0.425, 0, 0.74), box(BRASS, 0.022, 0.024, 0.01, 0, 0.425, 0.055));
  if (k === 'villager') {
    body.push(tube(LINEN, 0.074, 0.105, 0.13, 0, 0.35, 0, 0.78), tube(team, 0.093, 0.075, 0.13, 0, 0.515, 0, 0.72), box(LINEN, 0.045, 0.12, 0.012, 0, 0.52, 0.06), tube(team, 0.045, 0.05, 0.026, 0, 0.606, 0));
    body.push(ball(HAIR, 0.048, 0.045, 0.05, 0, 0.69, -0.008), tube(STRAW, 0.1, 0.108, 0.012, 0, 0.708, 0, 1, 0, 0, 16), tube(STRAW, 0.042, 0.056, 0.05, 0, 0.735, 0, 1, 0, 0, 12), tube(LEATHER, 0.0555, 0.057, 0.012, 0, 0.718, 0, 1, 0, 0, 12), ball(HAIR, 0.034, 0.03, 0.02, 0, 0.638, 0.036));
  } else if (k === 'archer') {
    body.push(tube(team, 0.076, 0.112, 0.14, 0, 0.345, 0, 0.78), tube(LEATHER, 0.094, 0.077, 0.1, 0, 0.51, 0, 0.72), ball(deep, 0.06, 0.064, 0.062, 0, 0.684, -0.012), cone(deep, 0.075, 0.09, 0, 0.6, -0.004), ball(SKIN, 0.038, 0.046, 0.024, 0, 0.672, 0.036), ball(HAIR, 0.03, 0.026, 0.018, 0, 0.638, 0.044));
    body.push(tube(LEATHER, 0.026, 0.021, 0.2, 0.035, 0.53, -0.085, 1, 0, 0.45), box(LEATHER, 0.02, 0.25, 0.012, 0, 0.51, 0.058, 0, 0.6));
    for (const [dx, dz] of [[0, 0], [0.012, 0.01], [-0.011, 0.008], [0.004, -0.012]]) body.push(tube(WOOD, 0.003, 0.003, 0.07, -0.022 + dx, 0.645, -0.085 + dz, 1, 0, 0.45, 4), box('#d8d2c2', 0.004, 0.03, 0.013, -0.033 + dx, 0.667, -0.085 + dz, 0, 0.45));
  } else {
    // Mail with a coat in the colour of the town, and a helmet with a nose piece.
    body.push(tube(MAIL, 0.077, 0.106, 0.13, 0, 0.35, 0, 0.78), box(team, 0.112, 0.17, 0.012, 0, 0.5, 0.061), box(team, 0.112, 0.17, 0.012, 0, 0.5, -0.061), box(team, 0.1, 0.14, 0.012, 0, 0.345, 0.082, -0.18), box(team, 0.1, 0.14, 0.012, 0, 0.345, -0.082, 0.18), box(BRASS, 0.016, 0.075, 0.008, 0, 0.515, 0.068), box(BRASS, 0.05, 0.016, 0.008, 0, 0.525, 0.068));
    body.push(ball(MAIL, 0.056, 0.06, 0.058, 0, 0.655, -0.012), ball(SKIN, 0.034, 0.044, 0.022, 0, 0.668, 0.036), ball(HAIR, 0.03, 0.026, 0.02, 0, 0.634, 0.04), tube(STEEL, 0.05, 0.058, 0.035, 0, 0.705, -0.002, 1.05, 0, 0, 14), ball(STEEL, 0.051, 0.042, 0.054, 0, 0.722, -0.002, 0, 14), tube(DARK, 0.06, 0.06, 0.011, 0, 0.69, -0.002, 1.05, 0, 0, 14), box(STEEL, 0.012, 0.05, 0.01, 0, 0.675, 0.06));
    for (const s of [-1, 1]) body.push(ball(STEEL, 0.038, 0.027, 0.042, s * WIDE, 0.583, 0));
    if (k === 'knight') body.push(box(deep, 0.17, 0.3, 0.014, 0, 0.44, -0.095, 0.16), ball(deep, 0.09, 0.03, 0.055, 0, 0.592, -0.035), dye(at(new SphereGeometry(1, 8, 6).scale(0.014, 0.05, 0.045), 0, 0.785, -0.012), team), tube(STEEL, 0.006, 0.01, 0.03, 0, 0.768, 0));
    else body.push(box(LEATHER, 0.018, 0.16, 0.02, -0.092, 0.34, -0.02, 0.35));
  }
  // An arm, bent a little at the elbow, with its hand at (0, -0.225, 0.02).
  const arm = (s: number) => [tube(armed ? MAIL : k === 'archer' ? team : LINEN, 0.03, 0.026, 0.12, 0, -0.055, 0), tube(armed ? DARK : k === 'archer' ? LEATHER : SKIN, 0.0245, 0.019, 0.11, 0, -0.16, 0.008, 1, -0.16), ball(SKIN, 0.021, 0.026, 0.021, 0, -0.225, 0.018, 0, 7), ball(armed ? MAIL : k === 'archer' ? team : LINEN, 0.032, 0.03, 0.032, s * 0.002, 0, 0, 0, 8)];
  const right = arm(1), left = arm(-1), hold = (g: BufferGeometry) => { const q = at(g, 0, -0.225, 0.02, 0, 1.25); g.dispose(); return q; };
  if (armed) {
    const L = k === 'knight' ? 0.36 : 0.29;
    right.push(hold(join([tube(LEATHER, 0.008, 0.008, 0.07, 0, 0, 0), ball(BRASS, 0.013, 0.013, 0.013, 0, -0.042, 0, 0, 6), box(BRASS, 0.09, 0.013, 0.018, 0, 0.04, 0), box('#d4d8dc', 0.026, L, 0.007, 0, 0.045 + L / 2, 0), dye(at(new ConeGeometry(0.0135, 0.045, 4).scale(1, 1, 0.3), 0, 0.066 + L, 0), '#d4d8dc')])));
    // The shield stands outside of the forearm and looks to the side.
    const S = (g: BufferGeometry) => at(g, -0.045, -0.15, 0.02, 0, 0, Math.PI / 2);
    left.push(S(tube(WOOD, 0.132, 0.132, 0.014, 0, 0, 0, 1, 0, 0, 20)), S(tube(team, 0.118, 0.122, 0.02, 0, 0.003, 0, 1, 0, 0, 20)), S(dye(at(new TorusGeometry(0.128, 0.01, 6, 22).rotateX(Math.PI / 2), 0, 0.004, 0), DARK)), S(ball(STEEL, 0.036, 0.026, 0.036, 0, 0.012, 0)));
  } else if (k === 'archer') {
    const bow = join([dye(new TorusGeometry(0.2, 0.0085, 5, 16, 2.3).rotateZ(-1.15).toNonIndexed(), WOOD), tube(LEATHER, 0.012, 0.012, 0.05, 0.2, 0, 0), tube('#e8e0cc', 0.002, 0.002, 0.365, 0.081, 0, 0, 1, 0, 0, 4)]);
    left.push(at(bow, -0.02, -0.235, -0.18, -Math.PI / 2, Math.PI / 2));
  } else right.push(hold(join([tube(WOOD, 0.0085, 0.0095, 0.27, 0, 0.085, 0), box(DARK, 0.014, 0.05, 0.075, 0, 0.195, 0.03), box(STEEL, 0.008, 0.07, 0.016, 0, 0.195, 0.07)])));
  // A leg from the hip down, with a boot whose toe looks forward.
  const pants = k === 'villager' ? '#5b4b38' : armed ? MAIL : '#6a5a40', shin = k === 'villager' ? LEATHER : armed ? DARK : BOOT;
  const leg = [tube(pants, 0.044, 0.034, 0.17, 0, -0.075, 0), tube(shin, 0.034, 0.025, 0.15, 0, -0.225, -0.004), tube(BOOT, 0.034, 0.034, 0.025, 0, -0.175, 0), ball(BOOT, 0.027, 0.022, 0.052, 0, -0.318, 0.022), ball(pants, 0.036, 0.034, 0.036, 0, -0.155, 0.003, 0, 8)];
  return { body: join(body), right: join(right), left: join(left), leg: join(leg) };
}
/** A horse with the cloth of its town, and one leg of it. The rider's hip is at SADDLE + HIP. */
export function horse(o: number, coat: string, mane: string): { body: BufferGeometry; leg: BufferGeometry } {
  const team = TEAM[o], b = (rx: number, ry: number, rz: number, x: number, y: number, z: number, tilt = 0, hex = coat) => ball(hex, rx, ry, rz, x, y, z, tilt, 12), list: BufferGeometry[] = [];
  list.push(b(0.12, 0.125, 0.23, 0, 0.44, 0), b(0.118, 0.13, 0.13, 0, 0.455, -0.19), b(0.105, 0.13, 0.12, 0, 0.45, 0.2), tube(coat, 0.05, 0.095, 0.27, 0, 0.595, 0.3, 1.25, 0.62), b(0.05, 0.062, 0.078, 0, 0.71, 0.4, 0.5), tube(coat, 0.029, 0.047, 0.15, 0, 0.665, 0.475, 1.1, 2.15), b(0.031, 0.034, 0.036, 0, 0.632, 0.53));
  for (const s of [-1, 1]) list.push(cone(coat, 0.016, 0.055, s * 0.027, 0.785, 0.385, 5), ball('#120c08', 0.008, 0.011, 0.012, s * 0.047, 0.713, 0.425, 0, 6), box(LEATHER, 0.006, 0.012, 0.16, s * 0.045, 0.668, 0.455, 0.6), box(LEATHER, 0.007, 0.012, 0.36, s * 0.062, 0.66, 0.27, 0.12));
  for (let n = 0; n < 6; n++) list.push(b(0.016, 0.05, 0.045, 0, 0.78 - n * 0.036, 0.345 - n * 0.034, 0.6, mane));
  list.push(b(0.022, 0.05, 0.022, 0, 0.765, 0.43, 0.8, mane), b(0.03, 0.055, 0.04, 0, 0.49, -0.325, 0.4, mane), tube(mane, 0.03, 0.018, 0.24, 0, 0.36, -0.365, 1, 0.2));
  // The cloth hangs over the back to both sides, the saddle lies on it.
  const cloth = new CylinderGeometry(0.133, 0.15, 0.34, 16, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2); list.push(dye(at(cloth, 0, 0.44, -0.08), team, 0.3)); for (const s of [-1, 1]) list.push(box(BRASS, 0.008, 0.016, 0.33, s * 0.147, 0.42, -0.08));
  list.push(b(0.075, 0.03, 0.11, 0, 0.575, -0.03, 0, LEATHER), box(LEATHER, 0.1, 0.055, 0.022, 0, 0.61, -0.13), box(LEATHER, 0.05, 0.05, 0.02, 0, 0.605, 0.075));
  const leg = [tube(coat, 0.052, 0.03, 0.18, 0, -0.07, 0), b(0.029, 0.03, 0.032, 0, -0.165, 0), tube(coat, 0.025, 0.019, 0.17, 0, -0.25, 0), b(0.024, 0.024, 0.027, 0, -0.335, 0.004, 0, '#cfc6b4'), tube('#1f1812', 0.024, 0.032, 0.04, 0, -0.365, 0.008)];
  return { body: join(list), leg: join(leg) };
}
