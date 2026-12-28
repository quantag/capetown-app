// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshLambertMaterial, SphereGeometry, TorusGeometry, Vector2, type BufferGeometry, type Material } from 'three';
import { CLOTHS, HAIRS, SHOES, SKINS, type Look } from '../lib/figure/look';

/**
 * Somebody on foot, in three dimensions, by their look (lib/figure/look.ts): a body with shoulders and a waist, a
 * head with a face, hair, hands, shoes, and what they wear. About 1.9 high at medium height, stands on y = 0 and
 * looks along +z. Used by the village (ui/city/view.ts) and by the editor on the profile (ui/FigureEditor.tsx).
 * A few dozen small shapes with no pictures on them, so forty people in sight cost little.
 */
export interface Figure {
  all: Group;
  /** `phase` runs with the steps; `much` from 0 (standing) to 1. */
  swing(phase: number, much: number): void;
  /** How high the top of the head (or hat) is: a name goes over it. */
  top: number;
  /** Frees what the figure holds on the graphics card. */
  close(): void;
}

export function makeFigure(look: Look): Figure {
  const all = new Group(), body = new Group(); all.add(body);
  const made: Material[] = [], shapes: BufferGeometry[] = [];
  const paint = (colour: string, glow = 0.16) => { const m = new MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: glow }); made.push(m); return m; };
  const skin = paint(SKINS[look.skin]), hair = paint(HAIRS[look.hairColour]), top = paint(CLOTHS[look.topColour]), bottom = paint(CLOTHS[look.bottomColour]);
  const shoe = paint(SHOES[look.shoes]), hat = paint(CLOTHS[look.hatColour]), dark = paint('#1c1c22', 0.05), white = paint('#ffffff', 0.3);
  const part = (g: BufferGeometry, m: Material, x: number, y: number, z = 0, to: Group = body) => { shapes.push(g); const o = new Mesh(g, m); o.position.set(x, y, z); to.add(o); return o; };
  const wide = [0.86, 1, 1.17][look.build], dress = look.bottom === 3, skirt = look.bottom === 2 || dress, shorts = look.bottom === 1;
  const bare = look.top === 2 || look.top === 4, upper = dress ? bottom : top;

  // Legs: they swing from the hips. Trousers reach the shoes, shorts and skirts show the leg.
  const leg = (x: number) => {
    const p = new Group(); p.position.set(x, 0.86, 0); body.add(p);
    const cloth = skirt ? skin : bottom;
    if (shorts) { part(new CapsuleGeometry(0.1, 0.2, 3, 10), bottom, 0, -0.16, 0, p); part(new CapsuleGeometry(0.075, 0.42, 3, 10), skin, 0, -0.5, 0, p); }
    else part(new CapsuleGeometry(skirt ? 0.075 : 0.095, 0.56, 3, 10), cloth, 0, -0.4, 0, p);
    part(new SphereGeometry(0.105, 12, 8).scale(1, 0.62, 1.75), shoe, 0, -0.8, 0.055, p);
    return p;
  };
  const legs = [leg(-0.115 * wide), leg(0.115 * wide)];

  // The body is turned from an outline: hips, waist, chest, shoulders, and flattened front to back.
  const outline = (pts: [number, number][]) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r * wide, y)), 18).scale(1, 1, 0.68);
  part(outline([[0.001, 0.9], [0.196, 0.91], [0.19, 1.06], [0.215, 1.26], [0.25, 1.4], [0.235, 1.47], [0.13, 1.53], [0.001, 1.54]]), upper, 0, 0);
  if (!skirt) part(outline([[0.001, 0.76], [0.19, 0.78], [0.216, 0.86], [0.208, 0.95], [0.001, 0.96]]), bottom, 0, 0);
  if (skirt) part(new CylinderGeometry(0.2 * wide, (dress ? 0.36 : 0.31) * wide, dress ? 0.62 : 0.36, 18, 1).scale(1, 1, 0.8), bottom, 0, dress ? 0.66 : 0.79);
  // A jacket is open over a light shirt; a hoodie has its hood on the back and a pocket; a vest shows the arms.
  if (look.top === 1 && !dress) { part(new BoxGeometry(0.1 * wide, 0.5, 0.02), white, 0, 1.25, 0.158); part(new BoxGeometry(0.34 * wide, 0.05, 0.3), top, 0, 1.5, 0.0); }
  if (look.top === 3 && !dress) { part(new SphereGeometry(0.16, 12, 8).scale(1.1, 0.8, 0.8), top, 0, 1.5, -0.13); part(new BoxGeometry(0.24 * wide, 0.11, 0.02), top, 0, 1.0, 0.15); }

  // Arms swing from the shoulders and hang a little outward; a hand at the end.
  const arm = (side: number) => {
    const p = new Group(); p.position.set(side * 0.285 * wide, 1.43, 0); p.rotation.z = side * 0.1; body.add(p);
    if (look.top === 4 && !dress) part(new CapsuleGeometry(0.058, 0.44, 3, 10), skin, 0, -0.27, 0, p);
    else if (bare || dress) { part(new CapsuleGeometry(0.075, 0.12, 3, 10), upper, 0, -0.1, 0, p); part(new CapsuleGeometry(0.056, 0.3, 3, 10), skin, 0, -0.36, 0, p); }
    else part(new CapsuleGeometry(0.07, 0.42, 3, 10), top, 0, -0.26, 0, p);
    part(new SphereGeometry(0.068, 10, 8), skin, 0, -0.6, 0, p);
    return p;
  };
  const arms = [arm(-1), arm(1)];

  // Neck and head. The face: eyes with a light in them, brows, a nose, a mouth, ears.
  part(new CylinderGeometry(0.065, 0.075, 0.1, 10), skin, 0, 1.56);
  const head = new Group(); head.position.set(0, 1.76, 0); body.add(head);
  const R = 0.2;
  part(new SphereGeometry(R, 22, 16).scale(0.95, 1.08, 0.98), skin, 0, 0, 0, head);
  for (const s of [-1, 1]) {
    part(new SphereGeometry(0.036, 10, 8).scale(1, 1.15, 0.5), white, s * 0.07, 0.025, 0.172, head);
    part(new SphereGeometry(0.021, 8, 6).scale(1, 1.1, 0.5), dark, s * 0.07, 0.022, 0.188, head);
    const brow = part(new BoxGeometry(0.06, 0.013, 0.012), hair, s * 0.07, 0.085, 0.178, head); brow.rotation.z = -s * 0.12;
    part(new SphereGeometry(0.038, 8, 6).scale(0.5, 1, 0.8), skin, s * 0.19, 0, 0, head);
  }
  part(new SphereGeometry(0.026, 8, 6).scale(1, 1, 1.1), skin, 0, -0.025, 0.196, head);
  const mouth = part(new TorusGeometry(0.036, 0.008, 5, 10, Math.PI), dark, 0, -0.075, 0.172, head); mouth.rotation.set(0.25, 0, Math.PI);

  // Hair, by its style: a cap of hair over the skull, and what hangs or stands beside it.
  const cap = (down: number, back = 0, grow = 1.06) => part(new SphereGeometry(R * grow, 20, 12, 0, Math.PI * 2, 0, down).scale(0.97, 1.1, 1), hair, 0, 0.012, back, head);
  switch (look.hair) {
    case 1: cap(1.25, -0.012); break;
    case 2: cap(1.3, -0.01); part(new SphereGeometry(R * 1.12, 18, 10, 0, Math.PI * 2, 0.5, 1.5).scale(1, 1.05, 0.86), hair, 0, -0.01, -0.05, head); break;
    case 3: cap(1.3, -0.01); part(new CapsuleGeometry(0.17, 0.3, 4, 12).scale(1.08, 1, 0.5), hair, 0, -0.2, -0.13, head); break;
    case 4: cap(1.3, -0.01); part(new SphereGeometry(0.085, 12, 8), hair, 0, 0.2, -0.1, head); break;
    case 5: for (const [x, y, z, r] of [[0, 0.15, -0.02, 0.15], [-0.13, 0.1, -0.02, 0.11], [0.13, 0.1, -0.02, 0.11], [-0.09, 0.17, -0.09, 0.1], [0.09, 0.17, -0.09, 0.1], [0, 0.08, -0.14, 0.14], [-0.14, 0, -0.1, 0.09], [0.14, 0, -0.1, 0.09], [0, 0.17, 0.08, 0.09]]) part(new SphereGeometry(r, 10, 8), hair, x, y, z, head); break;
    case 6: { cap(1.3, -0.01); const tail = part(new CapsuleGeometry(0.05, 0.26, 3, 8), hair, 0, -0.06, -0.24, head); tail.rotation.x = 0.5; part(new SphereGeometry(0.06, 8, 6), hair, 0, 0.09, -0.2, head); break; }
    case 7: cap(1.15, -0.012, 1.03); for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.36, s = part(new CylinderGeometry(0.001, 0.045, 0.14, 6), hair, Math.sin(a) * 0.15, 0.2 + Math.cos(a) * 0.05 - 0.03, -0.02 + (i % 2) * 0.05, head); s.rotation.z = -a * 0.8; } break;
    default:
  }
  if (look.beard === 1) part(new SphereGeometry(R * 1.02, 16, 10, 0, Math.PI * 2, 1.75, 1.4).scale(0.96, 1.12, 1), hair, 0, 0, 0.012, head);
  if (look.beard === 2) { for (const s of [-1, 1]) { const m = part(new CapsuleGeometry(0.014, 0.05, 2, 6), hair, s * 0.035, -0.052, 0.193, head); m.rotation.z = Math.PI / 2 + s * 0.3; } }

  // On the head and before the eyes.
  let high = 1.76 + R * 1.12 + (look.hair === 5 || look.hair === 7 ? 0.09 : look.hair ? 0.02 : 0);
  switch (look.hat) {
    case 1: part(new SphereGeometry(R * 1.1, 18, 10, 0, Math.PI * 2, 0, 1.25).scale(1, 1.02, 1.02), hat, 0, 0.03, 0, head); part(new CylinderGeometry(0.15, 0.15, 0.016, 14, 1, false, -1.1, 2.2).scale(1, 1, 1.25), hat, 0, 0.1, 0.13, head); high += 0.03; break;
    case 2: part(new SphereGeometry(R * 1.12, 18, 10, 0, Math.PI * 2, 0, 1.35).scale(1, 1.12, 1.02), hat, 0, 0.03, 0, head); part(new TorusGeometry(R * 1.06, 0.03, 6, 20).rotateX(Math.PI / 2), hat, 0, 0.085, 0, head); part(new SphereGeometry(0.05, 8, 6), white, 0, 0.29, 0, head); high += 0.12; break;
    case 3: part(new CylinderGeometry(0.4, 0.42, 0.018, 24), hat, 0, 0.12, 0, head); part(new SphereGeometry(R * 1.05, 18, 10, 0, Math.PI * 2, 0, 1.4).scale(1, 0.95, 1), hat, 0, 0.07, 0, head); high += 0.04; break;
    case 4: part(new CylinderGeometry(0.3, 0.3, 0.02, 22), hat, 0, 0.15, 0, head); part(new CylinderGeometry(0.19, 0.18, 0.3, 18), hat, 0, 0.3, 0, head); part(new CylinderGeometry(0.184, 0.184, 0.05, 18), white, 0, 0.19, 0, head); high += 0.24; break;
    case 5: part(new TorusGeometry(R * 1.08, 0.022, 6, 18, Math.PI), hat, 0, 0.02, 0, head); for (const s of [-1, 1]) part(new CylinderGeometry(0.075, 0.075, 0.05, 12).rotateZ(Math.PI / 2), hat, s * 0.21, 0.0, 0, head); high += 0.03; break;
    default:
  }
  if (look.glasses) {
    const dim = look.glasses === 2;
    for (const s of [-1, 1]) {
      if (dim) part(new CylinderGeometry(0.052, 0.052, 0.012, 12).rotateX(Math.PI / 2), dark, s * 0.072, 0.025, 0.196, head);
      else part(new TorusGeometry(0.048, 0.008, 5, 14), dark, s * 0.072, 0.025, 0.198, head);
      const side = part(new BoxGeometry(0.01, 0.01, 0.2), dark, s * 0.168, 0.03, 0.1, head); side.rotation.y = s * 0.12;
    }
    part(new BoxGeometry(0.05, 0.01, 0.01), dark, 0, 0.03, 0.2, head);
  }

  const tall = [0.92, 1, 1.07][look.height];
  all.scale.setScalar(tall);
  return {
    all, top: high * tall,
    swing(phase, much) {
      const s = Math.sin(phase) * 0.7 * much;
      legs[0].rotation.x = s; legs[1].rotation.x = -s; arms[0].rotation.x = -s * 0.85; arms[1].rotation.x = s * 0.85;
      // A step lifts the body a little and it leans into the walk; the head stays level.
      body.position.y = Math.abs(Math.cos(phase)) * 0.035 * much; body.rotation.x = 0.06 * much; head.rotation.x = -0.05 * much; body.rotation.y = -s * 0.08;
    },
    close() { for (const g of shapes) g.dispose(); for (const m of made) m.dispose(); },
  };
}
