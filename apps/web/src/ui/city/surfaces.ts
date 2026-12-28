// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BufferAttribute, BufferGeometry, CanvasTexture, Color, MeshLambertMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three';
import TREES from '../../assets/city/trees.bin?url';

/**
 * What the village is covered with: pictures of stone, tiles, plaster, wood, leaves, sky and hills
 * (made by tools/city/textures.py, their sources stand in NOTICE) and the grown shapes of its trees
 * (tools/city/trees.mjs). They are downloaded when the village is entered and not before.
 */
const FILES = import.meta.glob<string>('../../assets/city/*.webp', { eager: true, query: '?url', import: 'default' });
const urlOf = (name: string) => FILES[`../../assets/city/${name}.webp`];

export type Cloth = 'setts' | 'stones' | 'roof' | 'plaster' | 'brick' | 'timber' | 'door' | 'grass' | 'bark';
const CLOTHS: Cloth[] = ['setts', 'stones', 'roof', 'plaster', 'brick', 'timber', 'door', 'grass', 'bark'];
const CARDS = ['leaf', 'blossom', 'geranium', 'bush', 'sky', 'hills'] as const;
export type Card = (typeof CARDS)[number];

export interface TreeShape { name: string; light: boolean; wood: BufferGeometry; leaves: BufferGeometry }
export interface Surfaces {
  /** Phones and headsets: plainer light, and the relief of the paving only. */
  light: boolean;
  /** A solid thing in this cloth, or in none. The colour of each corner is laid over it. */
  solid(cloth: Cloth | null, more?: object): Material;
  picture(name: Cloth | Card): Texture;
  relief(name: Cloth): Texture | null;
  /** The same picture without its colour, to be dyed: slates from tiles, straw from grass. */
  grey(name: Cloth): Texture;
  trees: TreeShape[];
  close(): void;
}

type Part = Record<'pos' | 'nor' | 'uv' | 'idx', [number, number]>;
function treesOf(raw: ArrayBuffer): TreeShape[] {
  const bytes = new Uint8Array(raw), end = bytes.indexOf(10) + 1, head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { scale: number; trees: { name: string; light: boolean; wood: Part; leaves: Part }[] };
  const shape = (p: Part, grow = 1) => {
    const g = new BufferGeometry();
    const pos = Float32Array.from(new Int16Array(raw, end + p.pos[0], p.pos[1]), (v) => v / 32767 * head.scale);
    // Twigs with their leaves are drawn on cards of four corners each; a little larger, they close the crown.
    if (grow !== 1) for (let i = 0; i + 11 < pos.length; i += 12) for (let k = 0; k < 3; k++) { const m = (pos[i + k] + pos[i + 3 + k] + pos[i + 6 + k] + pos[i + 9 + k]) / 4; for (let c = 0; c < 12; c += 3) pos[i + c + k] = m + (pos[i + c + k] - m) * grow; }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(raw, end + p.nor[0], p.nor[1]), 4, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(raw, end + p.uv[0], p.uv[1]), 2));
    g.setIndex(new BufferAttribute(new Uint16Array(raw, end + p.idx[0], p.idx[1]), 1));
    return g;
  };
  return head.trees.map((t) => ({ name: t.name, light: t.light, wood: shape(t.wood), leaves: shape(t.leaves, t.light ? 1.75 : 1.5) }));
}

export async function loadSurfaces(light: boolean): Promise<Surfaces> {
  const loader = new TextureLoader(), got = new Map<string, Texture>();
  const relief = (c: Cloth) => c !== 'grass' && (!light || c === 'setts');
  const names = [...CLOTHS, ...CARDS, ...CLOTHS.filter(relief).map((c) => `${c}-n`)];
  const [raw] = await Promise.all([
    fetch(TREES).then((r) => { if (!r.ok) throw new Error('The trees did not arrive.'); return r.arrayBuffer(); }),
    ...names.map(async (n) => { const t = await loader.loadAsync(urlOf(n)); t.colorSpace = n.endsWith('-n') ? NoColorSpace : SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = light ? 4 : 12; got.set(n, t); }),
  ]);
  const trees = treesOf(raw);
  return {
    light, trees,
    picture: (n) => got.get(n)!,
    relief: (n) => got.get(`${n}-n`) ?? null,
    grey(n) {
      const old = got.get(`${n}-grey`); if (old) return old;
      const from = got.get(n)!, img = from.image as HTMLImageElement, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!; c.width = img.width; c.height = img.height; x.drawImage(img, 0, 0);
      const px = x.getImageData(0, 0, c.width, c.height), d = px.data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.4 + d[i + 1] * 0.45 + d[i + 2] * 0.15; d[i] = v; sum += v; }
      // Brought to one middle brightness, so that a dye looks the same on every cloth.
      const lift = 185 / (sum / (d.length / 4)); for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = Math.min(255, d[i] * lift); }
      x.putImageData(px, 0, 0);
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = from.anisotropy; got.set(`${n}-grey`, t); return t;
    },
    solid(cloth, more = {}) {
      const map = cloth ? got.get(cloth)! : null, normalMap = cloth ? got.get(`${cloth}-n`) ?? null : null;
      if (light) { const { roughness: _r, metalness: _m, envMapIntensity: _e, ...rest } = more as Record<string, unknown>; return new MeshLambertMaterial({ vertexColors: true, map, normalMap, ...rest }); }
      return new MeshStandardMaterial({ vertexColors: true, map, normalMap, roughness: 0.88, metalness: 0, ...more });
    },
    close() { for (const t of got.values()) t.dispose(); for (const t of trees) { t.wood.dispose(); t.leaves.dispose(); } },
  };
}

const tint = new Color();
/** Lays one colour over every corner of a shape. */
export function dyed(g: BufferGeometry, colour: string | Color): BufferGeometry {
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3); tint.set(colour);
  for (let i = 0; i < n; i++) tint.toArray(c, i * 3);
  g.setAttribute('color', new BufferAttribute(c, 3));
  return g;
}
