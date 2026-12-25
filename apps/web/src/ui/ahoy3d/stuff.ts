// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Color, DoubleSide, MeshStandardMaterial, type Texture } from 'three';
import { COLOURS } from '../../lib/games/ahoy';
import * as paint from './paint';

/** All materials of the scene, made once. What is in a pirate's colour comes in four. */
export function stuff() {
  const T = paint.texture, std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial({ roughness: 0.75, metalness: 0, ...o });
  const turned = (t: Texture) => { t.rotation = Math.PI / 2; t.repeat.set(1, 2); return t; };
  const withBump = (t: Texture, o: object, bump = 1) => std({ map: t, bumpMap: t, bumpScale: bump, ...o });
  const hullT = T(paint.planks(7, ['#8a4f24', '#9b5b2a', '#7b431d', '#a5652f'])), deckT = T(paint.planks(8, ['#c98f4e', '#d69c58', '#bd8142', '#cf9450'], 11)), clothT = T(paint.cloth()), hairT = T(paint.hair());
  const brick = T(paint.wall(5, 9, ['#c4573a', '#b24a33', '#d1694a'], '#e6cfae', 5)), stoneT = T(paint.wall(7, 5, ['#8d93a3', '#a1a6b3', '#7b8092', '#b1b2ba'], '#4b4d5c', 8), { u: 2 }), feather = T(paint.feather('#ffc21f'), { repeat: false }), leaf = T(paint.frond(), { repeat: false });
  const each = <R,>(f: (c: string, i: number) => R) => COLOURS.map(f);
  const rich = ['#d92a26', '#1f6fe0', '#f5b312', '#35a13f'];
  return {
    rich,
    hull: withBump(hullT, { roughness: 0.62 }, 1.6), deck: withBump(deckT, { roughness: 0.7 }, 1.2), dark: withBump(hullT, { color: '#8d6a55' }), timber: withBump(deckT, { color: '#b98658' }),
    gold: std({ color: '#ffbe3d', metalness: 0.92, roughness: 0.27 }), iron: std({ color: '#2b2d38', metalness: 0.72, roughness: 0.34 }), hole: std({ color: '#07070a', roughness: 1 }), steel: std({ color: '#c9d3df', metalness: 0.9, roughness: 0.25 }),
    rope: std({ color: '#d9ae6c', roughness: 0.95 }), glass: std({ color: '#ffd873', emissive: '#ff9d1c', emissiveIntensity: 0.75, roughness: 0.3 }), night: std({ color: '#13203a', roughness: 0.15 }),
    sail: each((_, i) => std({ map: T(paint.sail(rich[i], 60 + i), { repeat: false }), side: DoubleSide, roughness: 0.92 })),
    sign: each((_, i) => std({ map: T(paint.flag(rich[i], 'sign'), { repeat: false }), side: DoubleSide, roughness: 0.85 })), anchor: each((_, i) => std({ map: T(paint.flag(rich[i], 'anchor'), { repeat: false }), side: DoubleSide, roughness: 0.85 })), plain: each((_, i) => std({ map: T(paint.flag(rich[i], ''), { repeat: false }), side: DoubleSide, roughness: 0.85 })),
    coat: each((_, i) => std({ map: clothT, bumpMap: clothT, color: new Color(rich[i]).multiplyScalar(0.86), roughness: 0.82 })), tint: each((_, i) => std({ color: rich[i], roughness: 0.45 })), white: std({ color: '#fbf6ea', roughness: 0.5 }), shirt: std({ map: clothT, color: '#fff6e6' }), leather: std({ map: clothT, color: '#5b3419', roughness: 0.6 }), hat: std({ map: clothT, bumpMap: clothT, color: '#2a2430', roughness: 0.85 }),
    skin: ['#f4bd92', '#dc9a68', '#f7cda4', '#c08250'].map((c) => std({ color: c, roughness: 0.55 })), hair: ['#b5481c', '#2c2731', '#e8892a', '#dfe3ea'].map((c) => std({ map: hairT, bumpMap: hairT, bumpScale: 2, color: c, roughness: 0.6 })), feather: std({ map: feather, emissive: '#ffffff', emissiveMap: feather, emissiveIntensity: 0.35, alphaTest: 0.3, side: DoubleSide, roughness: 0.8 }), black: std({ color: '#0d0d12', roughness: 0.2 }),
    roof: each((_, i) => std({ color: new Color(rich[i]).lerp(new Color('#ffffff'), 0.08), roughness: 0.5, vertexColors: false })), plaster: withBump(T(paint.plaster()), {}, 1.5), brick: withBump(brick, {}, 2), stone: withBump(stoneT, { roughness: 0.85 }, 3), stoneTop: std({ color: '#b9bcc8', roughness: 0.85 }), rock: withBump(T(paint.rock()), { flatShading: true, roughness: 0.9 }, 2), bark: withBump(turned(T(paint.bark())), {}, 2),
    leaf: std({ map: leaf, alphaTest: 0.4, side: DoubleSide, roughness: 0.6 }), nut: std({ color: '#6b3d1c', roughness: 0.7 }), bush: ['', '#ff4a5c', '#ff8a2a', '#ff5fa8'].map((f) => std({ map: T(paint.bush(f), { repeat: false }), alphaTest: 0.45, side: DoubleSide, roughness: 0.75 })),
    crab: std({ color: '#e23b22', roughness: 0.35 }), shell: std({ color: '#ffc2ae', roughness: 0.35 }), green: std({ color: '#3fbf3a', roughness: 0.6 }), dolphin: std({ color: '#5f8fd6', roughness: 0.25 }), belly: std({ color: '#eef4ff', roughness: 0.3 }),
  };
}
export type Stuff = ReturnType<typeof stuff>;
