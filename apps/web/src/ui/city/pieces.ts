// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, Matrix4, Mesh, SphereGeometry, TorusGeometry, Vector3, type Material, type Object3D } from 'three';
import { AHEAD, COLOURS, KINDS, cellOf, floorCell, inside, placeOf, type House, type Piece } from '../../lib/city/house';
import type { Surfaces } from './surfaces';

/**
 * How the pieces of a house (lib/city/house.ts) look. Walls of the same stuff grow together into one wall: faces
 * nobody can see are left out, the cloth runs on from piece to piece, corners lie in a soft shade, and a timber frame
 * is laid round the whole wall and not round each piece. All pieces of a house become one shape per stuff, in two
 * halves: what lies below the ceiling and what lies above, so that whoever is inside can look in from above.
 */
export type Stuff = 'plaster' | 'timber' | 'brick' | 'stones' | 'setts' | 'roof' | 'none' | 'grass' | 'glass' | 'shine' | 'leaf' | 'blossom' | 'water';
export type Stuffs = Record<Stuff, Material>;
/** From this level on a house is above the ceiling. */
export const CEILING = 3;

class Bag {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  geometry(): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(new BufferAttribute(this.pos.length / 3 > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); return g;
  }
}
/** Round shapes, made once and put into many houses. */
const shapes = new Map<string, BufferGeometry>();
const shape = (k: string, make: () => BufferGeometry) => { let g = shapes.get(k); if (!g) shapes.set(k, (g = make())); return g; };
const ball = (n = 1) => shape(`ball${n}`, () => new IcosahedronGeometry(1, n + 1));
const tube = (top = 1, n = 10) => shape(`tube${top}/${n}`, () => new CylinderGeometry(top, 1, 1, n));
const cone = (n = 10) => shape(`cone${n}`, () => new ConeGeometry(1, 1, n));
const hoop = () => shape('hoop', () => new TorusGeometry(1, 0.09, 5, 14).rotateX(Math.PI / 2));
/** A lump of leaves: a ball that is not quite round, darker below. */
const lump = () => shape('lump', () => { const g = new SphereGeometry(1, 12, 9), p = g.getAttribute('position') as BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.07 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4.5 - y * 2); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; });

const colour = COLOURS.map(([, h]) => new Color(h)), WHITE = new Color('#ffffff'), WOOD = new Color('#8a5c3a'), BEAM = new Color('#6a4630'), LEAF = new Color('#6aa84a'), IRON = new Color('#3d4650'), GOLD = new Color('#ffd98a'), PANE = new Color('#bfe6f5');
const tint = new Color(), at3 = new Vector3(), no3 = new Vector3();
/** The faces of a cell: outwards, and the two ways along it. */
const FACES: { n: [number, number, number]; u: [number, number, number]; v: [number, number, number] }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }, { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }, { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const METRE: Partial<Record<Stuff, number>> = { plaster: 3, brick: 2, stones: 2.4, setts: 2.2, timber: 1.6, roof: 2, grass: 3 };

/** Writes pieces into bags. Everything is said in the piece's own cell: x and z from -0.5 to 0.5, y from 0, its front at +z. */
class Pen {
  private bags = new Map<string, Bag>();
  private m = new Matrix4(); private c = 1; private s = 0; private x = 0; private y = 0; private z = 0; half = 'low';
  frame(q: Piece) { const [x, y, z] = placeOf(q.c); this.x = x + 0.5; this.y = y; this.z = z + 0.5; const [sx, cz] = AHEAD[q.t]; this.s = sx; this.c = cz; this.half = y >= CEILING ? 'top' : 'low'; }
  bag(stuff: Stuff): Bag { const k = `${this.half} ${stuff}`; let b = this.bags.get(k); if (!b) this.bags.set(k, (b = new Bag())); return b; }
  /** Four corners, counter-clockwise from outside, in the cell's own frame; `shade` darkens each. */
  quad(stuff: Stuff, p: [number, number, number][], col: Color, uv?: [number, number][], shade?: number[]) {
    const b = this.bag(stuff), from = b.pos.length / 3, w = p.map((v) => this.out(v));
    at3.set(w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]); no3.set(w[w.length - 1][0] - w[0][0], w[w.length - 1][1] - w[0][1], w[w.length - 1][2] - w[0][2]); at3.cross(no3).normalize();
    w.forEach((v, i) => { b.pos.push(...v); b.nor.push(at3.x, at3.y, at3.z); const [a, c] = uv ? uv[i] : [i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0]; b.uv.push(a, c); const k = shade ? shade[i] : 1; b.col.push(col.r * k, col.g * k, col.b * k); });
    if (p.length === 3) b.idx.push(from, from + 1, from + 2);
    else if (shade && shade[0] + shade[2] < shade[1] + shade[3]) b.idx.push(from + 1, from + 2, from + 3, from + 1, from + 3, from); else b.idx.push(from, from + 1, from + 2, from, from + 2, from + 3);
  }
  out([x, y, z]: [number, number, number]): [number, number, number] { return [this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c]; }
  /** A box by its middle and size. Its grain runs along its longest side. */
  box(stuff: Stuff, x: number, y: number, z: number, w: number, h: number, d: number, col: Color, skip = '') {
    const t = 1 / (METRE[stuff] ?? 1), H = [w / 2, h / 2, d / 2], long = Math.max(w, h, d);
    FACES.forEach((f, i) => {
      if (skip.includes('xXyYzZ'[[1, 0, 3, 2, 5, 4][i]])) return;
      const c = (a: number, b: number): [number, number, number] => [x + f.n[0] * H[0] + (f.u[0] * a) * H[0] + f.v[0] * b * H[0], y + f.n[1] * H[1] + f.u[1] * a * H[1] + f.v[1] * b * H[1], z + f.n[2] * H[2] + f.u[2] * a * H[2] + f.v[2] * b * H[2]];
      const lu = 2 * Math.abs(f.u[0] * H[0] + f.u[1] * H[1] + f.u[2] * H[2]), lv = 2 * Math.abs(f.v[0] * H[0] + f.v[1] * H[1] + f.v[2] * H[2]), turn = stuff === 'timber' && lu === long, o = (x * 7 + z * 3 + y) * t;
      const uv = ([[0, 0], [lu, 0], [lu, lv], [0, lv]] as [number, number][]).map(([a, b]): [number, number] => (turn ? [o + b * t, a * t] : [o + a * t, b * t]));
      this.quad(stuff, [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], col, uv, i === 3 ? [0.6, 0.6, 0.6, 0.6] : undefined);
    });
  }
  /** A slanting beam in the plane of the front. */
  slant(x: number, y: number, z: number, w: number, h: number, d: number, col: Color, rz: number) { this.put('timber', shape('beam', () => new BoxGeometry(1, 1, 1)), x, y, z, w, h, d, col, 0, rz); }
  /** A round shape, moved, turned and stretched. */
  put(stuff: Stuff, g: BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, col: Color, rx = 0, rz = 0, low = 1) {
    const b = this.bag(stuff), from = b.pos.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    const e = this.m.makeRotationX(rx); if (rz) e.multiply(new Matrix4().makeRotationZ(rz));
    for (let i = 0; i < p.count; i++) {
      at3.set(p.getX(i) * sx, p.getY(i) * sy, p.getZ(i) * sz).applyMatrix4(e); no3.set(n.getX(i) / sx, n.getY(i) / sy, n.getZ(i) / sz).transformDirection(e);
      const [wx, wy, wz] = this.out([at3.x + x, at3.y + y, at3.z + z]); b.pos.push(wx, wy, wz); b.nor.push(no3.x * this.c + no3.z * this.s, no3.y, -no3.x * this.s + no3.z * this.c); b.uv.push((uv?.getX(i) ?? 0) * 2, uv?.getY(i) ?? 0);
      const k = low + (1 - low) * (n.getY(i) * 0.5 + 0.5); b.col.push(col.r * k, col.g * k, col.b * k);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(from + g.index.getX(i)); else for (let i = 0; i < p.count; i++) b.idx.push(from + i);
  }
  build(stuffs: Stuffs): { low: Mesh[]; top: Mesh[] } {
    const out = { low: [] as Mesh[], top: [] as Mesh[] };
    for (const [k, b] of this.bags) { if (!b.pos.length) continue; const [half, stuff] = k.split(' ') as ['low' | 'top', Stuff], m = new Mesh(b.geometry(), stuffs[stuff]); m.castShadow = stuff !== 'glass' && stuff !== 'shine' && stuff !== 'water'; m.receiveShadow = stuff !== 'shine'; m.userData.stuff = stuff; out[half].push(m); }
    return out;
  }
}

/** The cloth of the pieces that are whole walls. */
const CLOTH: Record<string, Stuff> = { plaster: 'plaster', timber: 'plaster', brick: 'brick', stone: 'stones', plank: 'timber' };
const lighter = (c: Color, k: number) => tint.copy(c).lerp(WHITE, k).clone(), darker = (c: Color, k: number) => c.clone().multiplyScalar(k);

export function buildPieces(h: House, stuffs: Stuffs): { low: Mesh[]; top: Mesh[] } {
  const pen = new Pen();
  const kindAt = (x: number, y: number, z: number): string => (inside(x, y, z) ? (h.has(cellOf(x, y, z)) ? KINDS[h.get(cellOf(x, y, z))!.k].id : '') : ''), full = (x: number, y: number, z: number) => y < 0 || (inside(x, y, z) && !!KINDS[h.get(cellOf(x, y, z))?.k ?? -1]?.full);
  /** A whole wall's cell: its open faces, shaded where other walls stand close. */
  const cube = (q: Piece, id: string) => {
    const [x, y, z] = placeOf(q.c), stuff = CLOTH[id], col = colour[q.p], m = METRE[stuff]!; pen.frame({ ...q, t: 0 });
    FACES.forEach((f, i) => {
      const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2];
      // Where the upper half can be taken off, the wall below it has a top.
      if (full(nx, ny, nz) && !(i === 2 && ny === CEILING)) return;
      const corner = (a: number, b: number): [number, number, number] => [(f.n[0] + f.u[0] * a + f.v[0] * b) / 2, 0.5 + (f.n[1] + f.u[1] * a + f.v[1] * b) / 2, (f.n[2] + f.u[2] * a + f.v[2] * b) / 2];
      const shade = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => { const s = full(nx + f.u[0] * a, ny + f.u[1] * a, nz + f.u[2] * a) ? 1 : 0, t = full(nx + f.v[0] * b, ny + f.v[1] * b, nz + f.v[2] * b) ? 1 : 0, c = s && t ? 1 : full(nx + f.u[0] * a + f.v[0] * b, ny + f.u[1] * a + f.v[1] * b, nz + f.u[2] * a + f.v[2] * b) ? 1 : 0; return [1, 0.85, 0.72, 0.6][s + t + c]; });
      const uv = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]): [number, number] => { const p = corner(a, b), w = [x + p[0], y + p[1], z + p[2]], g: [number, number] = [(w[0] * f.u[0] + w[1] * f.u[1] + w[2] * f.u[2]) / m, (w[0] * f.v[0] + w[1] * f.v[1] + w[2] * f.v[2]) / m]; return id === 'plank' && f.v[1] ? [g[1], g[0]] : g; });
      pen.quad(stuff, [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], id === 'brick' || id === 'stone' ? lighter(col, 0.15) : col, uv, shade);
      if (id !== 'timber' || i === 2 || i === 3 || /slope|ridge|corner/.test(kindAt(nx, ny, nz))) return;
      // The frame: a beam where the timber wall ends, and one standing in every second metre.
      const same = (a: number, b: number) => kindAt(x + f.u[0] * a, y + b, z + f.u[2] * a) === 'timber' && !full(nx + f.u[0] * a, ny + b, nz + f.u[2] * a), wall = (a: number) => { const n = kindAt(x + f.u[0] * a, y, z + f.u[2] * a); return n === 'timber' || n === 'window' || n === 'door' || n === 'arch'; };
      const bar = (a: number, b: number, w: number, t: number) => pen.box('timber', f.n[0] * 0.5 + f.u[0] * a, 0.5 + b, f.n[2] * 0.5 + f.u[2] * a, f.n[0] ? 0.09 : w, t, f.n[2] ? 0.09 : w, BEAM);
      const L = same(-1, 0), R = same(1, 0), U = same(0, 1), D = same(0, -1), along = Math.round(x * f.u[0] + z * f.u[2]);
      if (!L) bar(-0.43, 0, 0.14, 1); if (!R) bar(0.43, 0, 0.14, 1); if (!U) bar(0, 0.44, 1, 0.13); if (!D && y === 0) bar(0, -0.43, 1, 0.14); else if (!D && !wall(0)) bar(0, -0.44, 1, 0.12);
      if (L && along % 2 === 0) bar(-0.5, 0, 0.11, 1);
      // A slanting one at the end of a wall.
      if (L !== R && U && D && y % 3 === 1) { const e = L ? 1 : -1; pen.frame({ ...q, t: f.n[2] > 0 ? 0 : f.n[0] > 0 ? 1 : f.n[2] < 0 ? 2 : 3 }); pen.slant(e * 0.02, 0.5, 0.5, 1.28, 0.12, 0.09, BEAM, e * -0.85); pen.frame({ ...q, t: 0 }); }
    });
  };
  const legs = (w: number, d: number, high: number, c: Color, t = 0.07) => { for (const a of [-1, 1]) for (const b of [-1, 1]) pen.box('timber', a * w, high / 2, b * d, t, high, t, c); };
  const flower = (x: number, z: number, high: number, c: Color, s = 1) => { pen.box('none', x, high / 2, z, 0.025, high, 0.025, LEAF); for (let i = 0; i < 5; i++) { const a = i * 1.257; pen.put('none', ball(0), x + Math.sin(a) * 0.055 * s, high, z + Math.cos(a) * 0.055 * s, 0.045 * s, 0.03 * s, 0.045 * s, c); } pen.put('none', ball(0), x, high + 0.015 * s, z, 0.035 * s, 0.03 * s, 0.035 * s, GOLD); };
  const slope = (c: Color) => { pen.quad('roof', [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]].map((v) => v as [number, number, number]), c, [[0, 0], [0.5, 0], [0.5, 0.707], [0, 0.707]]); };

  for (const q of h.values()) {
    const { id } = KINDS[q.k], [x, y, z] = placeOf(q.c), c = colour[q.p];
    if (CLOTH[id]) { cube(q, id); continue; }
    pen.frame(q);
    const [ax, az] = AHEAD[q.t], beside = (s: number) => kindAt(x + az * s, y, z - ax * s), rnd = (n: number) => { const v = Math.sin(q.c * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
    switch (id) {
      case 'glass': { FACES.forEach((f, i) => { const n = kindAt(x + f.n[0], y + f.n[1], z + f.n[2]); if (n === 'glass' || full(x + f.n[0], y + f.n[1], z + f.n[2])) return; pen.frame({ ...q, t: 0 }); const o = [f.n[0] * 0.49, 0.5 + f.n[1] * 0.49, f.n[2] * 0.49]; const p = (a: number, b: number): [number, number, number] => [o[0] + (f.u[0] * a + f.v[0] * b) / 2, o[1] + (f.u[1] * a + f.v[1] * b) / 2, o[2] + (f.u[2] * a + f.v[2] * b) / 2]; pen.quad('glass', [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], c); if (i > 1 && i < 4) return; pen.box('none', o[0], 0.02, o[2], f.n[0] ? 0.05 : 1, 0.05, f.n[2] ? 0.05 : 1, WHITE); pen.box('none', o[0] - f.u[0] * 0.48, 0.5, o[2] - f.u[2] * 0.48, 0.05, 1, 0.05, WHITE); }); break; }
      case 'window': {
        // The wall round it, the frame, the panes, shutters and a box of flowers.
        const W = 0.31; for (const [px, py, w, hi] of [[-0.41, 0.5, 0.18, 1], [0.41, 0.5, 0.18, 1], [0, 0.09, 0.64, 0.18], [0, 0.93, 0.64, 0.14]]) pen.box('plaster', px, py, 0, w, hi, 0.999, c);
        for (const s of [0.36, -0.36]) { pen.box('none', 0, 0.52, s, 0.05, 0.68, 0.05, WHITE); pen.box('none', 0, 0.56, s, 0.64, 0.05, 0.05, WHITE); for (const e of [-1, 1]) { pen.box('none', e * W, 0.52, s, 0.06, 0.7, 0.07, WHITE); pen.box('none', 0, 0.52 + e * 0.34, s, 0.64, 0.06, 0.07, WHITE); } }
        pen.quad('glass', [[-W, 0.18, 0.36], [W, 0.18, 0.36], [W, 0.86, 0.36], [-W, 0.86, 0.36]], PANE);
        for (const e of [-1, 1]) { pen.box('none', e * 0.42, 0.52, 0.525, 0.17, 0.74, 0.04, colour[(q.p + 10) % 16]); for (let i = 0; i < 4; i++) pen.box('none', e * 0.42, 0.28 + i * 0.16, 0.55, 0.12, 0.05, 0.02, lighter(colour[(q.p + 10) % 16], 0.25)); }
        pen.box('timber', 0, 0.12, 0.6, 0.66, 0.14, 0.18, WOOD); for (let i = 0; i < 6; i++) { pen.put('leaf', ball(0), -0.27 + i * 0.108, 0.22, 0.6, 0.08, 0.07, 0.08, LEAF); pen.put('none', ball(0), -0.27 + i * 0.108, 0.27 + (i % 2) * 0.03, 0.62, 0.045, 0.045, 0.045, i % 3 ? colour[6] : colour[4]); } break; }
      case 'door': {
        // It stands open: whoever comes walks in.
        for (const e of [-1, 1]) pen.box('timber', e * 0.46, 1, 0, 0.08, 2, 0.98, BEAM); pen.box('timber', 0, 1.95, 0, 1, 0.1, 0.98, BEAM); pen.box('setts', 0, 0.02, 0, 0.9, 0.04, 1.2, lighter(colour[13], 0.2));
        pen.box('timber', -0.4, 0.96, 0.92, 0.06, 1.84, 0.84, lighter(c, 0.12)); pen.box('none', -0.36, 1.3, 0.92, 0.03, 0.5, 0.5, lighter(c, 0.4)); pen.put('none', ball(0), -0.35, 0.92, 1.24, 0.04, 0.04, 0.04, GOLD);
        for (const yy of [0.3, 1.6]) pen.box('none', -0.365, yy, 0.8, 0.02, 0.05, 0.55, IRON); pen.box('none', 0, 0.045, 0.75, 0.62, 0.02, 0.36, colour[(q.p + 6) % 16]); break; }
      case 'arch': { for (const e of [-1, 1]) { pen.box('plaster', e * 0.42, 0.5, 0, 0.16, 1, 0.999, c); for (let i = 0; i < 3; i++) pen.box('plaster', e * (0.29 - i * 0.03 + i * 0.1 - 0.0), 0.7 + i * 0.1, 0, 0.1 + 0.0, 0.1, 0.99, c); } pen.box('plaster', 0, 0.95, 0, 0.7, 0.1, 0.999, c); break; }
      case 'post': pen.box('timber', 0, 0.5, 0, 0.2, 1, 0.2, c); if (kindAt(x, y - 1, z) !== 'post') pen.box('timber', 0, 0.07, 0, 0.32, 0.14, 0.32, darker(c, 0.85)); if (kindAt(x, y + 1, z) !== 'post') { pen.box('timber', 0, 0.94, 0, 0.32, 0.12, 0.32, darker(c, 0.85)); } break;
      case 'fence': {
        pen.frame({ ...q, t: 0 }); pen.box('timber', 0, 0.44, 0, 0.12, 0.88, 0.12, c); pen.put('none', cone(4), 0, 0.94, 0, 0.1, 0.12, 0.1, c); let any = false;
        for (const [dx, dz] of AHEAD) { const n = kindAt(x + dx, y, z + dz); if (n !== 'fence' && !full(x + dx, y, z + dz) && n !== 'post') continue; any = true; for (const yy of [0.28, 0.64]) pen.box('timber', dx * 0.27, yy, dz * 0.27, dx ? 0.46 : 0.05, 0.09, dz ? 0.46 : 0.05, darker(c, 0.93)); pen.box('timber', dx * 0.3, 0.42, dz * 0.3, dx ? 0.14 : 0.045, 0.78, dz ? 0.14 : 0.045, c); }
        if (!any) pen.box('timber', 0, 0.6, 0, 0.7, 0.09, 0.05, c); break; }
      case 'slab': pen.box('stones', 0, 0.25, 0, 1, 0.5, 1, lighter(c, 0.15)); break;
      case 'slope': case 'ridge': case 'corner': case 'tip': {
        const k = lighter(c, 0.08), wood = lighter(WOOD, 0.2);
        const under = !full(x, y - 1, z) && kindAt(x, y - 1, z) === '';
        if (id === 'slope') {
          slope(k);
          for (const s of [-1, 1]) { const n = beside(s); if (n === 'slope' || full(x + az * s, y, z - ax * s)) continue; const e = s * 0.5; pen.quad('timber', s > 0 ? [[e, 0, 0.5], [e, 0, -0.5], [e, 1, -0.5]] : [[e, 0, -0.5], [e, 0, 0.5], [e, 1, -0.5]], wood, [[0, 0], [0.6, 0], [0.6, 0.6]]); }
          if (!full(x - ax, y, z - az)) pen.quad('timber', [[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]], wood);
          if (kindAt(x + ax, y - 1, z + az) !== 'slope' && kindAt(x + ax, y - 1, z + az) !== 'corner') pen.box('timber', 0, 0.0, 0.5, 1, 0.09, 0.08, WOOD);
        } else if (id === 'ridge') {
          // The ridge runs the way the piece faces.
          for (const s of [-1, 1]) pen.quad('roof', s > 0 ? [[0.5, 0, 0.5], [0.5, 0, -0.5], [0, 0.5, -0.5], [0, 0.5, 0.5]] : [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [0, 0.5, 0.5], [0, 0.5, -0.5]], k, [[0, 0], [0.5, 0], [0.5, 0.354], [0, 0.354]]);
          for (const s of [-1, 1]) if (kindAt(x + ax * s, y, z + az * s) !== 'ridge') pen.quad('timber', s > 0 ? [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0, 0.5, 0.5]] : [[0.5, 0, -0.5], [-0.5, 0, -0.5], [0, 0.5, -0.5]], wood);
          pen.put('roof', tube(1, 6), 0, 0.5, 0, 0.09, 1.02, 0.09, darker(c, 0.8), Math.PI / 2);
        } else if (id === 'corner') {
          // Turn 0 closes the corner where the roof that looks to +z meets the one that looks to -x... seen from above its high point lies at the inner corner.
          const a: [number, number, number] = [-0.5, 0, 0.5], b: [number, number, number] = [0.5, 0, 0.5], d: [number, number, number] = [0.5, 0, -0.5], top: [number, number, number] = [-0.5, 1, -0.5];
          pen.quad('roof', [a, b, top], k, [[0, 0], [0.5, 0], [0, 0.707]]); pen.quad('roof', [b, d, top], k, [[0, 0], [0.5, 0], [0.5, 0.707]]);
          pen.quad('timber', [[0.5, 0, -0.5], [-0.5, 0, -0.5], top], wood); pen.quad('timber', [[-0.5, 0, -0.5], a, top], wood);
        } else { const e: [number, number, number][] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]]; for (let i = 0; i < 4; i++) pen.quad('roof', [e[i], e[(i + 1) % 4], [0, 0.95, 0]], k, [[0, 0], [0.5, 0], [0.25, 0.5]]); pen.put('none', ball(1), 0, 1, 0, 0.09, 0.11, 0.09, GOLD); }
        if (under) pen.quad('timber', [[-0.5, 0.002, -0.5], [0.5, 0.002, -0.5], [0.5, 0.002, 0.5], [-0.5, 0.002, 0.5]], darker(wood, 0.75)); break; }
      case 'chimney': pen.box('brick', 0, 0.5, 0, 0.56, 1, 0.56, lighter(c, 0.15)); if (kindAt(x, y + 1, z) !== 'chimney') { pen.box('stones', 0, 0.96, 0, 0.72, 0.12, 0.72, lighter(colour[13], 0.2)); pen.put('none', tube(0.8, 8), 0, 1.1, 0, 0.13, 0.24, 0.13, darker(colour[4], 0.8)); } break;
      case 'bed': {
        pen.box('timber', 0, 0.2, 0.5, 0.92, 0.22, 1.9, WOOD); pen.box('timber', 0, 0.45, -0.44, 0.98, 0.9, 0.08, WOOD); pen.box('timber', 0, 0.3, 1.44, 0.98, 0.6, 0.08, WOOD); pen.box('none', 0, 0.38, 0.5, 0.84, 0.16, 1.8, WHITE);
        pen.put('none', lump(), 0, 0.5, -0.18, 0.33, 0.1, 0.2, WHITE, 0, 0, 0.8); pen.box('none', 0, 0.44, 0.78, 0.9, 0.14, 1.24, c); pen.box('none', 0, 0.52, 0.2, 0.9, 0.03, 0.18, lighter(c, 0.55)); for (let i = 0; i < 6; i++) pen.put('none', ball(0), -0.28 + (i % 3) * 0.28, 0.51, 0.55 + Math.floor(i / 3) * 0.42, 0.06, 0.02, 0.06, lighter(c, 0.5)); break; }
      case 'table': pen.box('timber', 0, 0.7, 0, 0.94, 0.07, 0.94, c); legs(0.38, 0.38, 0.68, darker(c, 0.85)); pen.put('none', tube(0.8, 10), 0, 0.76, 0, 0.09, 0.07, 0.09, colour[8]); flower(0, 0, 0.98, colour[6], 1.5); pen.put('none', tube(1, 12), 0.27, 0.745, 0.2, 0.11, 0.015, 0.11, WHITE); pen.put('none', ball(0), 0.27, 0.79, 0.2, 0.06, 0.05, 0.06, colour[4]); break;
      case 'chair': pen.box('timber', 0, 0.44, 0, 0.5, 0.06, 0.5, c); legs(0.21, 0.21, 0.42, darker(c, 0.85), 0.055); for (const e of [-0.21, 0, 0.21]) pen.box('timber', e, 0.72, -0.22, 0.06, 0.54, 0.05, c); pen.box('timber', 0, 0.96, -0.22, 0.52, 0.1, 0.06, c); pen.put('none', lump(), 0, 0.5, 0.01, 0.23, 0.055, 0.23, colour[(q.p + 5) % 16]); break;
      case 'sofa': { pen.box('none', 0.5, 0.24, 0.04, 1.86, 0.3, 0.8, darker(c, 0.9)); for (const e of [0.08, 0.92]) { pen.put('none', lump(), e, 0.44, 0.08, 0.43, 0.13, 0.4, c, 0, 0, 0.8); pen.put('none', lump(), e, 0.72, -0.28, 0.42, 0.32, 0.17, c, 0.15, 0, 0.8); } for (const e of [-0.4, 1.4]) pen.put('none', tube(1, 12), e, 0.48, 0.04, 0.14, 0.78, 0.14, c, Math.PI / 2); pen.put('none', lump(), 0.05, 0.62, 0.04, 0.17, 0.17, 0.09, colour[(q.p + 11) % 16], 0.5); for (const e of [-0.35, 1.35]) for (const d of [-0.3, 0.36]) pen.put('none', tube(0.7, 6), e, 0.05, d, 0.05, 0.1, 0.05, WOOD); break; }
      case 'shelf': { const w = darker(c, 0.95); for (const e of [-1, 1]) pen.box('timber', e * 0.46, 0.5, -0.25, 0.06, 1, 0.42, w); pen.box('timber', 0, 0.5, -0.46, 0.94, 1, 0.04, darker(c, 0.7)); for (let i = 0; i < 4; i++) { pen.box('timber', 0, 0.03 + i * 0.315, -0.25, 0.94, 0.045, 0.42, w); if (i === 3) break; let px = -0.4; for (let n = 0; px < 0.36; n++) { const t = 0.05 + rnd(i * 20 + n) * 0.05, hi = 0.17 + rnd(i * 31 + n) * 0.08; if (rnd(i * 7 + n * 3) > 0.12) pen.box('none', px + t / 2, 0.055 + i * 0.315 + hi / 2, -0.22, t * 0.9, hi, 0.27, colour[[4, 14, 10, 2, 5, 13, 8, 12][Math.floor(rnd(n + i * 11) * 8)]]); px += t; } } break; }
      case 'chest': pen.box('timber', 0, 0.24, 0, 0.84, 0.42, 0.56, c); pen.put('timber', tube(1, 14), 0, 0.45, 0, 0.28, 0.84, 0.28, lighter(c, 0.1), 0, Math.PI / 2); for (const e of [-0.3, 0.3]) { pen.box('none', e, 0.24, 0, 0.07, 0.44, 0.58, GOLD); pen.put('none', tube(1, 14), e, 0.45, 0, 0.29, 0.07, 0.29, GOLD, 0, Math.PI / 2); } pen.box('none', 0, 0.44, 0.29, 0.12, 0.14, 0.04, GOLD); break;
      case 'stove': pen.box('none', 0, 0.46, -0.04, 0.9, 0.84, 0.86, c); pen.box('none', 0, 0.9, -0.04, 0.96, 0.05, 0.92, lighter(c, 0.3)); for (const a of [-0.22, 0.22]) for (const b of [-0.24, 0.16]) pen.put('none', tube(1, 12), a, 0.93, b, 0.14, 0.02, 0.14, IRON); pen.box('shine', 0, 0.4, 0.395, 0.5, 0.26, 0.02, colour[3]); pen.box('none', 0, 0.66, 0.42, 0.6, 0.04, 0.04, GOLD); pen.put('none', tube(1.05, 12), 0.22, 1.02, 0.16, 0.13, 0.16, 0.13, colour[4]); pen.put('none', cone(12), 0.22, 1.13, 0.16, 0.14, 0.07, 0.14, darker(colour[4], 0.8)); break;
      case 'fire': pen.box('brick', 0, 0.12, -0.1, 0.98, 0.24, 0.78, lighter(c, 0.1)); for (const e of [-1, 1]) pen.box('stones', e * 0.38, 0.5, -0.12, 0.22, 0.6, 0.7, lighter(c, 0.2)); pen.box('stones', 0, 0.86, -0.12, 0.98, 0.2, 0.74, lighter(c, 0.2)); pen.box('timber', 0, 0.98, -0.08, 1, 0.06, 0.84, WOOD); pen.box('none', 0, 0.5, -0.42, 0.6, 0.6, 0.06, darker(IRON, 0.5)); for (const a of [-0.4, 0.4]) pen.put('timber', tube(1, 7), 0, 0.3, -0.05, 0.06, 0.42, 0.06, BEAM, 0, Math.PI / 2 + a * 0.6); for (let i = 0; i < 5; i++) pen.put('shine', cone(6), (i - 2) * 0.09, 0.4 + (i % 2 ? 0.02 : 0.1), -0.05, 0.075, 0.24 + (2 - Math.abs(i - 2)) * 0.09, 0.075, i % 2 ? colour[2] : colour[3]); break;
      case 'lamp': pen.put('none', tube(0.9, 12), 0, 0.02, 0, 0.17, 0.04, 0.17, IRON); pen.put('none', tube(1, 6), 0, 0.42, 0, 0.022, 0.8, 0.022, IRON); pen.put('shine', tube(0.62, 14), 0, 0.84, 0, 0.23, 0.26, 0.23, lighter(c, 0.35)); break;
      case 'plant': pen.put('none', tube(1.35, 12), 0, 0.17, 0, 0.17, 0.34, 0.17, c); pen.put('none', tube(1, 12), 0, 0.34, 0, 0.24, 0.05, 0.24, lighter(c, 0.2)); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.1 + (i % 3) * 0.07; pen.put('none', ball(1), Math.sin(a) * r, 0.52 + (i % 4) * 0.1, Math.cos(a) * r, 0.05, 0.24, 0.11, i % 2 ? LEAF : darker(LEAF, 0.8), Math.cos(a) * 0.6, -Math.sin(a) * 0.6); } break;
      case 'bath': pen.put('none', lump(), 0, 0.33, 0.5, 0.45, 0.33, 0.92, WHITE); pen.box('none', 0, 0.58, 0.5, 0.86, 0.16, 1.72, WHITE); pen.box('water', 0, 0.6, 0.5, 0.7, 0.135, 1.56, colour[8]); for (let i = 0; i < 12; i++) pen.put('none', ball(1), (rnd(i) - 0.5) * 0.55, 0.69, 0.1 + rnd(i + 20) * 0.95, 0.09 + rnd(i + 40) * 0.05, 0.07, 0.09, WHITE); pen.put('none', tube(1, 8), 0, 0.82, -0.3, 0.03, 0.36, 0.03, GOLD); pen.box('none', 0, 0.98, -0.2, 0.05, 0.05, 0.2, GOLD); pen.put('none', ball(1), 0.18, 0.76, 1, 0.07, 0.06, 0.09, colour[2]); pen.put('none', ball(0), 0.18, 0.84, 0.95, 0.045, 0.045, 0.045, colour[2]); break;
      case 'easel': pen.box('timber', 0, 0.55, -0.44, 0.92, 0.76, 0.06, WOOD); pen.box('none', 0, 0.55, -0.4, 0.78, 0.62, 0.02, lighter(c, 0.35)); pen.put('none', ball(1), 0.2, 0.7, -0.395, 0.08, 0.08, 0.012, colour[2]); for (const [px, s, k] of [[-0.18, 0.24, 9], [0.14, 0.18, 10]] as const) pen.quad('none', [[px - s, 0.25, -0.386 + s * 0.02], [px + s, 0.25, -0.386 + s * 0.02], [px, 0.25 + s * 1.5, -0.386 + s * 0.02]], colour[k]); break;
      case 'cat': { const d = darker(c, 0.78); pen.put('none', lump(), 0, 0.17, -0.05, 0.17, 0.17, 0.27, c, 0, 0, 0.8); pen.put('none', lump(), 0, 0.36, 0.2, 0.145, 0.13, 0.13, c, 0, 0, 0.85); for (const e of [-1, 1]) { pen.put('none', cone(4), e * 0.085, 0.5, 0.19, 0.05, 0.11, 0.035, c); pen.put('none', ball(0), e * 0.055, 0.38, 0.322, 0.02, 0.026, 0.012, IRON); pen.put('none', ball(0), e * 0.08, 0.05, 0.2, 0.05, 0.05, 0.08, lighter(c, 0.5)); } pen.put('none', ball(0), 0, 0.345, 0.33, 0.018, 0.013, 0.012, colour[6]); pen.put('none', lump(), 0, 0.31, 0.29, 0.07, 0.05, 0.05, lighter(c, 0.6)); for (let i = 0; i < 6; i++) pen.put('none', ball(0), 0.1 + i * 0.045, 0.06 + i * i * 0.011, -0.28 + i * 0.012, 0.045, 0.045, 0.045, i % 2 ? d : c); for (const b of [-0.18, -0.06, 0.06]) pen.put('none', hoop(), 0, 0.18, b, 0.12, 0.1, 0.12, d, Math.PI / 2); break; }
      case 'tree': case 'blossom': { const s = 0.92 + rnd(1) * 0.16, l = id === 'tree' ? c : lighter(c, 0.15); pen.put('timber', tube(0.6, 7), 0, 0.55, 0, 0.13, 1.1, 0.13, WOOD); for (const [a, b, d, r] of [[0, 1.75, 0, 0.72], [0.42, 1.4, 0.15, 0.46], [-0.4, 1.5, 0.1, 0.48], [0.05, 1.42, -0.42, 0.46], [0.02, 1.38, 0.42, 0.42]]) pen.put(id === 'tree' ? 'leaf' : 'blossom', lump(), a * s, b * s, d * s, r * s, r * 0.9 * s, r * s, l, 0, 0, 0.55); if (id === 'tree') for (let i = 0; i < 9; i++) { const a = i * 2.4, u = 1.2 + (i % 4) * 0.23, r = Math.sqrt(Math.max(0.04, 0.56 - (u - 1.6) ** 2)) * 1.02; pen.put('none', ball(0), Math.sin(a) * r, u, Math.cos(a) * r, 0.065, 0.065, 0.065, colour[4]); } break; }
      case 'fir': pen.put('timber', tube(0.8, 7), 0, 0.2, 0, 0.11, 0.4, 0.11, WOOD); for (let i = 0; i < 4; i++) pen.put('leaf', cone(11), 0, 0.68 + i * 0.42, 0, 0.68 - i * 0.14, 0.82 - i * 0.08, 0.68 - i * 0.14, lighter(darker(c, 0.62), i * 0.05), 0, 0, 0.6); break;
      case 'bush': for (const [a, b, d, r] of [[0, 0.38, 0, 0.42], [0.24, 0.28, 0.16, 0.28], [-0.24, 0.3, 0.1, 0.3], [0.02, 0.28, -0.25, 0.28]]) pen.put('leaf', lump(), a, b, d, r, r * 0.92, r, c, 0, 0, 0.55); for (let i = 0; i < 7; i++) { const a = i * 2.4, u = 0.32 + (i % 3) * 0.14, r = 0.44 - (i % 3) * 0.08; pen.put('none', ball(0), Math.sin(a) * r, u, Math.cos(a) * r, 0.045, 0.045, 0.045, colour[6]); } break;
      case 'flowers': for (let i = 0; i < 8; i++) flower((rnd(i) - 0.5) * 0.78, (rnd(i + 9) - 0.5) * 0.78, 0.2 + rnd(i + 18) * 0.24, i % 3 === 2 ? lighter(c, 0.45) : c, 1.35); break;
      case 'sunflower': pen.box('none', 0, 0.7, 0, 0.05, 1.4, 0.05, LEAF); for (let i = 0; i < 4; i++) { const a = i * 1.7; pen.put('none', ball(1), Math.sin(a) * 0.16, 0.35 + i * 0.22, Math.cos(a) * 0.16, 0.17, 0.03, 0.09, LEAF, 0.3, 0.3); } for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; pen.put('none', ball(0), Math.cos(a) * 0.22, 1.42 + Math.sin(a) * 0.22, 0.07, 0.09, 0.09, 0.02, c); } pen.put('none', ball(1), 0, 1.42, 0.08, 0.16, 0.16, 0.05, BEAM); break;
      case 'mushroom': pen.put('none', tube(0.75, 10), 0, 0.22, 0, 0.16, 0.44, 0.16, colour[1]); pen.put('none', lump(), 0, 0.46, 0, 0.44, 0.3, 0.44, c, 0, 0, 0.6); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = i ? 0.2 + (i % 2) * 0.12 : 0; pen.put('none', ball(0), Math.sin(a) * r, 0.46 + 0.3 * Math.sqrt(1 - (r / 0.44) ** 2), Math.cos(a) * r, 0.055, 0.03, 0.055, WHITE); } break;
      case 'lantern': pen.put('none', tube(0.7, 8), 0, 0.08, 0, 0.14, 0.16, 0.14, IRON); pen.put('none', tube(1, 6), 0, 0.75, 0, 0.035, 1.4, 0.035, IRON); pen.box('none', 0, 1.42, 0, 0.26, 0.04, 0.26, IRON); pen.box('shine', 0, 1.58, 0, 0.18, 0.26, 0.18, lighter(c, 0.4)); for (const a of [-1, 1]) for (const b of [-1, 1]) pen.box('none', a * 0.11, 1.58, b * 0.11, 0.025, 0.3, 0.025, IRON); pen.put('none', cone(4), 0, 1.82, 0, 0.22, 0.18, 0.22, IRON); break;
      case 'bench': for (let i = 0; i < 3; i++) pen.box('timber', 0.5, 0.44, -0.14 + i * 0.16, 1.7, 0.05, 0.13, c); for (let i = 0; i < 2; i++) pen.box('timber', 0.5, 0.66 + i * 0.18, -0.26, 1.7, 0.13, 0.05, c); for (const e of [-0.22, 1.22]) { pen.box('none', e, 0.22, 0.14, 0.06, 0.44, 0.06, IRON); pen.box('none', e, 0.46, -0.24, 0.06, 0.92, 0.06, IRON); pen.box('none', e, 0.4, -0.05, 0.06, 0.05, 0.44, IRON); } break;
      case 'swing': pen.box('timber', 0, 0.6, 0, 0.08, 1.2, 0.08, WOOD); pen.box('timber', 0, 1.4, 0, 0.38, 0.4, 0.36, c); for (const e of [-1, 1]) pen.quad('roof', e > 0 ? [[0.3, 1.55, 0.27], [0.3, 1.55, -0.27], [0, 1.85, -0.27], [0, 1.85, 0.27]] : [[-0.3, 1.55, -0.27], [-0.3, 1.55, 0.27], [0, 1.85, 0.27], [0, 1.85, -0.27]], colour[4], [[0, 0], [0.4, 0], [0.4, 0.3], [0, 0.3]]); for (const e of [-1, 1]) pen.quad('timber', e > 0 ? [[-0.19, 1.6, 0.18], [0.19, 1.6, 0.18], [0, 1.82, 0.18]] : [[0.19, 1.6, -0.18], [-0.19, 1.6, -0.18], [0, 1.82, -0.18]], c); pen.put('none', tube(1, 12), 0, 1.42, 0.18, 0.08, 0.02, 0.08, darker(IRON, 0.5), Math.PI / 2); pen.put('none', ball(1), 0.12, 1.25, 0.26, 0.07, 0.07, 0.09, colour[8]); pen.put('none', ball(0), 0.12, 1.33, 0.32, 0.05, 0.05, 0.05, colour[8]); pen.put('none', cone(4), 0.12, 1.32, 0.38, 0.018, 0.05, 0.018, colour[3], Math.PI / 2); pen.box('timber', 0, 1.18, 0.1, 0.5, 0.04, 0.56, WOOD); break;
      case 'barrel': pen.put('timber', tube(0.86, 14), 0, 0.64, 0, 0.37, 0.46, 0.37, c); pen.put('timber', tube(1 / 0.86, 14), 0, 0.2, 0, 0.318, 0.42, 0.318, c); for (const [yy, r] of [[0.14, 0.33], [0.41, 0.375], [0.72, 0.35]]) pen.put('none', hoop(), 0, yy, 0, r, 0.35, r, IRON); break;
      case 'snowman': for (const [yy, r] of [[0.38, 0.42], [0.98, 0.3], [1.42, 0.21]]) pen.put('none', ball(2), 0, yy, 0, r, r, r, WHITE, 0, 0, 0.82); pen.put('none', cone(7), 0, 1.42, 0.3, 0.035, 0.22, 0.035, colour[3], Math.PI / 2); for (const e of [-1, 1]) pen.put('none', ball(0), e * 0.075, 1.49, 0.185, 0.025, 0.025, 0.015, IRON); for (let i = 0; i < 3; i++) pen.put('none', ball(0), 0, 0.86 + i * 0.12, 0.29 - Math.abs(i - 1) * 0.02, 0.03, 0.03, 0.02, IRON); pen.put('none', hoop(), 0, 1.24, 0, 0.21, 0.6, 0.21, colour[4]); pen.put('none', tube(1, 12), 0, 1.6, 0, 0.24, 0.03, 0.24, IRON); pen.put('none', tube(1, 12), 0, 1.74, 0, 0.15, 0.26, 0.15, IRON); break;
      case 'boards': pen.box('timber', 0, 0.02, 0, 1, 0.05, 1, c, 'y'); for (let i = 1; i < 4; i++) pen.box('none', -0.5 + i * 0.25, 0.046, 0, 0.012, 0.002, 1, darker(c, 0.5), 'y'); break;
      case 'tiles': pen.box('none', 0, 0.015, 0, 1, 0.05, 1, darker(c, 0.6), 'y'); for (const a of [-0.25, 0.25]) for (const b of [-0.25, 0.25]) pen.box('none', a, 0.025, b, 0.475, 0.05, 0.475, a * b > 0 ? c : lighter(darker(c, 0.82), 0.12), 'y'); break;
      case 'setts': { const o = (v: number) => v / 2.2; pen.frame({ ...q, t: 0 }); pen.quad('setts', [[-0.5, 0.04, 0.5], [0.5, 0.04, 0.5], [0.5, 0.04, -0.5], [-0.5, 0.04, -0.5]], lighter(c, 0.25), [[o(x), o(-z)], [o(x + 1), o(-z)], [o(x + 1), o(1 - z)], [o(x), o(1 - z)]]); break; }
      case 'rug': { pen.frame({ ...q, t: 0 }); const F = (dx: number, dz: number) => inside(x + dx, 0, z + dz) && KINDS[h.get(floorCell(x + dx, z + dz))?.k ?? -1]?.id === 'rug'; pen.box('none', 0, 0.035, 0, 1, 0.05, 1, c, 'y'); AHEAD.forEach(([dx, dz]) => { if (!F(dx, dz)) { pen.box('none', dx * 0.42, 0.062, dz * 0.42, dx ? 0.09 : 1, 0.006, dz ? 0.09 : 1, lighter(c, 0.6), 'y'); } }); pen.put('none', tube(1, 4), 0, 0.062, 0, 0.24, 0.006, 0.24, lighter(c, 0.45)); break; }
      case 'water': { pen.frame({ ...q, t: 0 }); pen.quad('water', [[-0.5, 0.05, 0.5], [0.5, 0.05, 0.5], [0.5, 0.05, -0.5], [-0.5, 0.05, -0.5]], colour[8]); AHEAD.forEach(([dx, dz]) => { if (!(inside(x + dx, 0, z + dz) && KINDS[h.get(floorCell(x + dx, z + dz))?.k ?? -1]?.id === 'water')) for (let i = -1; i <= 1; i++) pen.put('none', lump(), dx * 0.45 + dz * i * 0.33, 0.06, dz * 0.45 + dx * i * 0.33, 0.17 + rnd(i + 3) * 0.05, 0.12, 0.17, lighter(colour[13], rnd(i + 7) * 0.4), 0, 0, 0.7); }); if (rnd(5) > 0.5) { pen.put('none', tube(1, 9), 0.1, 0.065, -0.1, 0.17, 0.012, 0.17, LEAF); if (rnd(6) > 0.4) pen.put('none', ball(0), 0.1, 0.11, -0.1, 0.07, 0.05, 0.07, colour[6]); } break; }
      case 'bed-soil': pen.box('none', 0, 0.04, 0, 1, 0.09, 1, darker(BEAM, 0.8), 'y'); for (let i = 0; i < 9; i++) flower(-0.33 + (i % 3) * 0.33 + (rnd(i) - 0.5) * 0.1, -0.33 + Math.floor(i / 3) * 0.33 + (rnd(i + 9) - 0.5) * 0.1, 0.22 + rnd(i + 4) * 0.12, i % 2 ? c : lighter(c, 0.4), 1.25); break;
      default: break;
    }
  }
  return pen.build(stuffs);
}

export function stuffsOf(look: Surfaces): Stuffs {
  const dye = (n: 'plaster' | 'timber' | 'brick' | 'stones' | 'setts' | 'roof' | 'grass', more: object = {}) => look.solid(n, { map: look.grey(n), color: '#ffffff', ...more });
  // The greys are brought to one middle brightness; a little light on top gives the palette its own colours back.
  const up = { color: new Color(1.8, 1.8, 1.8) };
  return {
    plaster: dye('plaster', up), timber: dye('timber', up), brick: dye('brick', up), stones: dye('stones', up), setts: dye('setts', up), roof: dye('roof', up), grass: dye('grass'),
    none: look.solid(null, { roughness: 0.62 }), leaf: look.solid(null, { roughness: 0.95 }), blossom: look.solid(null, { roughness: 0.9 }),
    glass: look.solid(null, { transparent: true, opacity: 0.42, roughness: 0.08, envMapIntensity: 1.6, depthWrite: false }), shine: look.solid(null, { emissive: '#ffc46b', emissiveIntensity: 0.75 }), water: look.solid(null, { transparent: true, opacity: 0.8, roughness: 0.06, envMapIntensity: 1.5 }),
  };
}
export const free = (l: Object3D[]) => { for (const m of l) { m.removeFromParent(); (m as Mesh).geometry.dispose(); } };
