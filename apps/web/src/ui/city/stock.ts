// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { dyed } from './surfaces';

/** A box whose faces carry their cloth at its true size: one picture every `tile` metres. */
export function box(w: number, h: number, d: number, tile = 2.4): BufferGeometry {
  const g = new BoxGeometry(w, h, d), uv = g.getAttribute('uv') as BufferAttribute;
  // The faces come as +x, -x, +y, -y, +z, -z, four corners each.
  for (let i = 0; i < 24; i++) { const f = i >> 2, [a, b] = f < 2 ? [d, h] : f < 4 ? [w, d] : [w, h]; uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile); }
  return g;
}
/** A card with leaves or flowers on it. It takes the light as if it lay open to the sky, whichever way it stands. */
export function leafy(w: number, h: number): BufferGeometry {
  const g = new PlaneGeometry(w, h), n = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}
/** A beam: its grain runs along its length, whichever way that is. */
export function beam(w: number, h: number, d: number): BufferGeometry {
  const long = Math.max(w, h, d), g = box(w, h, d, 1.2), uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < 24; i++) { const f = i >> 2, along = f < 2 ? d === long : f < 4 ? w === long : w === long; if (along) uv.setXY(i, uv.getY(i), uv.getX(i)); }
  return g;
}

/**
 * All the still things of the village. What is made of the same stuff is put together into one shape, so that a
 * house with its beams, windows and flower boxes costs the graphics card no more calls than a wall.
 */
export class Stock {
  private parts = new Map<string, BufferGeometry[]>();
  private at = new Matrix4();
  private one = new Matrix4();
  private q = new Quaternion(); private e = new Euler(); private p = new Vector3(); private s = new Vector3();
  /** The frame in which the next things are put: a house's own. */
  frame(x: number, y: number, z: number, ry: number) { this.at.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), this.s.set(1, 1, 1)); }
  add(stuff: string, g: BufferGeometry, colour: string | Color = '#ffffff', x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    this.one.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(sx, sy, sz)).premultiply(this.at);
    if (!g.index) { const n = g.getAttribute('position').count; g.setIndex(Array.from({ length: n }, (_, i) => i)); }
    dyed(g, colour).applyMatrix4(this.one);
    const list = this.parts.get(stuff); if (list) list.push(g); else this.parts.set(stuff, [g]);
  }
  /** Puts everything into the scene, each stuff with its material. */
  build(scene: Scene, stuffs: Record<string, Material>, plain: Set<string> = new Set()): Mesh[] {
    const out: Mesh[] = [];
    // What stands on the same side of the village goes together, so that what lies behind one's back is left out.
    const bySide = new Map<string, BufferGeometry[]>(), mid = new Vector3();
    for (const [stuff, list] of this.parts) for (const g of list) {
      g.computeBoundingBox(); g.boundingBox!.getCenter(mid); const near = Math.hypot(mid.x, mid.z) < 20, side = near ? 'square' : `${Math.floor((Math.atan2(mid.x, mid.z) / Math.PI + 1) * 3) % 6}`, k = `${stuff} ${side}`;
      const l = bySide.get(k); if (l) l.push(g); else bySide.set(k, [g]);
    }
    for (const [k, list] of bySide) {
      const stuff = k.split(' ')[0], g = mergeGeometries(list.map((x) => { for (const n of Object.keys(x.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) x.deleteAttribute(n); return x; }));
      for (const x of list) x.dispose();
      if (!g || !stuffs[stuff]) throw new Error(`Nothing to make ${stuff} of.`);
      const m = new Mesh(g, stuffs[stuff]); m.castShadow = !plain.has(stuff); m.receiveShadow = true; scene.add(m); out.push(m);
    }
    this.parts.clear();
    return out;
  }
}
