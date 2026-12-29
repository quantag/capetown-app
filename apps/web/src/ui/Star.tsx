// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { setStar, useFavorites, type StarKind } from '../lib/favorites';
import { Icon } from './icons';

/** The card of a game or a tool with its star, which puts it into Favorites (lib/favorites.ts) and takes it out again. */
export function Starred({ kind, id, name, children }: { kind: StarKind; id: string; name: string; children: ReactNode }) {
  const on = useFavorites().includes(`${kind}:${id}`), what = on ? `Remove ${name} from Favorites` : `Add ${name} to Favorites`;
  return (
    <div className="starred">
      {children}
      <button type="button" className={`cardstar${on ? ' on' : ''}`} name={`star-${kind}-${id}`} aria-pressed={on} aria-label={what} title={what} onClick={() => setStar(kind, id, !on)}>
        <Icon d={<path d="m12 3.600 2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.800z" fill={on ? 'currentColor' : 'none'} />} size={20} stroke={1.8} />
      </button>
    </div>
  );
}
