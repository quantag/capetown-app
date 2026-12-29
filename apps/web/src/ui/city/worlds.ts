// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Texture, WebGLRenderer } from 'three';
import type { Keeper } from '../../lib/city/houses';
import type { Surfaces } from './surfaces';
import type { CityView } from './view';
import type { World } from './world';

/**
 * The places behind the portals of the village. A portal stands there when it is in PORTALS (lib/city/plan.ts), which
 * also says its number in the packet of a place; here is what lies behind it. Everything of such a place is
 * fetched when somebody goes through its portal and not before, so nothing here imports it directly.
 */
export interface Behind {
  /** For the page (data-where), and what is said to somebody who has just come. */
  where: string;
  note: string;
  /** The three colours of its portal in the village: the dark, the light, the middle. */
  colours: [string, string, string];
  /** Fetches the place and builds it. `tell` may be told how much has arrived, 0 to 1; the page shows it. */
  make(): Promise<(look: Surfaces, glow: Texture, renderer: WebGLRenderer, tell: (share: number) => void) => World | Promise<World>>;
  /** Buttons of its own over the picture, a React.lazy component. `account`: one is signed in; `keeper`: with a house of one's own to build; `hand`: a phone or tablet. */
  panel?: LazyExoticComponent<ComponentType<{ world: World; view: CityView; account: boolean; keeper?: Keeper; hand: boolean }>>;
  /** What one hears there; it keeps to the speaker button of the games. */
  sound?(): Promise<() => { rest(on: boolean): void; close(): void }>;
}
/** By the id of the portal's door. */
export const BEHIND: Record<string, Behind> = {
  portal: {
    where: 'planet', note: 'Another planet, with two suns. Something here is watching you, but nothing will hurt you. The portal behind you leads back.', colours: ['#1c0b45', '#a26bff', '#b9fff0'],
    make: () => Promise.all([import('./planet'), import('./planetLook')]).then(([p, l]) => async (look, glow, renderer, tell) => p.makePlanet(look, glow, renderer, await l.loadCloths(look.light, tell))), sound: () => import('./planetSound').then((m) => m.planetSound),
    panel: lazy(() => import('./CoinsPanel')),
  },
  kind: {
    where: 'kind', note: 'A kind planet. People build houses here, and everybody may look at them. The portal behind you leads back.', colours: ['#0f5c4a', '#8df0b8', '#fff6c8'],
    make: () => import('./kind').then((m) => m.makeKind), panel: lazy(() => import('./KindPanel')),
  },
};
