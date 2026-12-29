// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AdditiveBlending, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, TorusGeometry, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REACH, coinPlaces } from '../../lib/city/coins';

/**
 * The coins of the day as they lie on the planet (lib/city/coins.ts): gold, turning a little above the ground, with a
 * glow under them. They notice by themselves that the walker has come near and say so once per visit to that spot.
 */
export interface CoinField {
  /** The day whose coins lie there, and which of them are gone already (a bit each). */
  lay(day: string, found: number): void;
  tick(clock: number, me: { x: number; z: number }): void;
  /** Somebody came to a coin that still lies there. */
  onTouch: ((spot: number) => void) | null;
  /** Where they lie now (for the tests). */
  left(): { spot: number; x: number; z: number }[];
  /** The one just taken: it flies up and is gone. */
  take(spot: number): void;
  dispose(): void;
}

function gold(light: boolean): BufferGeometry {
  const sides = light ? 24 : 48, body = new CylinderGeometry(0.4, 0.4, 0.07, sides).rotateX(Math.PI / 2).toNonIndexed(), rim = new TorusGeometry(0.4, 0.05, light ? 6 : 10, sides).toNonIndexed();
  // The mountain of the app's sign, on both faces.
  const m = new Shape(); m.moveTo(-0.27, -0.16); m.lineTo(-0.08, 0.17); m.lineTo(0.02, 0.01); m.lineTo(0.09, 0.09); m.lineTo(0.27, -0.16); m.closePath();
  const hill = new ExtrudeGeometry(m, { depth: 0.11, bevelEnabled: false }).translate(0, 0, -0.055), flat = hill.index ? hill.toNonIndexed() : hill;
  const g = mergeGeometries([body, rim, flat])!; for (const p of [body, rim, flat]) p.dispose(); return g;
}

export function coinField(scene: Scene, high: (x: number, z: number) => number, light: boolean): CoinField {
  const shape = gold(light), metal = new MeshStandardMaterial({ color: '#ffc531', metalness: light ? 0.35 : 0.8, roughness: 0.28, emissive: new Color('#a35a00'), emissiveIntensity: 0.55 });
  const pool = new CircleGeometry(0.75, 24).rotateX(-Math.PI / 2), shine = new MeshBasicMaterial({ color: '#ffb52e', transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, fog: false });
  const all = new Group(); scene.add(all);
  let there: { spot: number; x: number; z: number; y: number; coin: Mesh; spotlight: Mesh; near: boolean; gone: number }[] = [], laid = '', now = 0;
  const clear = (i: number) => { all.remove(there[i].coin, there[i].spotlight); there.splice(i, 1); };
  const field: CoinField = {
    onTouch: null,
    lay(day, found) {
      if (laid !== day) { while (there.length) clear(0); laid = day; coinPlaces(day).forEach(([x, z], spot) => {
        const y = high(x, z), coin = new Mesh(shape, metal), spotlight = new Mesh(pool, shine);
        coin.position.set(x, y + 0.95, z); spotlight.position.set(x, y + 0.06, z); all.add(coin, spotlight);
        there.push({ spot, x, z, y, coin, spotlight, near: false, gone: 0 });
      }); }
      for (let i = there.length; i--;) if (found & (1 << there[i].spot) && !there[i].gone) clear(i);
    },
    take(spot) { const c = there.find((t) => t.spot === spot); if (c && !c.gone) c.gone = now || 0.001; },
    left: () => there.filter((t) => !t.gone).map(({ spot, x, z }) => ({ spot, x, z })),
    tick(clock, me) {
      now = clock;
      for (let i = there.length; i--;) {
        const c = there[i];
        if (c.gone) {
          const t = (clock - c.gone) / 0.6; if (t >= 1 || t < 0) { clear(i); continue; }
          c.coin.position.y = c.y + 0.95 + t * 1.6; c.coin.rotation.y = clock * 14; c.coin.scale.setScalar(1 - t * t); c.spotlight.visible = false; continue;
        }
        c.coin.rotation.y = clock * 1.8 + c.spot; c.coin.position.y = c.y + 0.95 + Math.sin(clock * 2 + c.spot) * 0.1;
        // Once per coming near: whoever stands there, without an account or a connection, is not told again and again.
        const near = Math.hypot(me.x - c.x, me.z - c.z) < (c.near ? REACH + 1 : REACH);
        if (near && !c.near) { c.near = true; field.onTouch?.(c.spot); } else c.near = near;
      }
    },
    dispose() { scene.remove(all); for (const x of [shape, pool]) x.dispose(); for (const x of [metal, shine] as Material[]) x.dispose(); there = []; },
  };
  return field;
}
