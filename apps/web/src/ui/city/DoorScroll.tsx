// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { siteGame } from '../../lib/gamesSite';
import { siteTool } from '../../lib/toolsSite';
import { brief, wasOpened } from '../../lib/opened';
import type { CityApp } from '../../lib/city/plan';
import { I, Icon } from '../icons';

const put = new Set<string>();

/**
 * At the door of a game or tool that this person has never opened: a small paper scroll that says what it is, like the
 * one with a game's rules (ui/Rules.tsx). It is in nobody's way: one walks on, looks around and opens the door as
 * without it, and it goes when one leaves the door. Put away, it stays away until the page is loaded again.
 */
export function DoorScroll({ app }: { app: CityApp }) {
  const [here, setHere] = useState(false), [away, setAway] = useState(() => put.has(app.id));
  // Somebody who only walks past is shown nothing.
  useEffect(() => { const t = setTimeout(() => setHere(true), 450); return () => clearTimeout(t); }, []);
  const words = app.kind === 'game' ? siteGame(app.id)?.lead : app.kind === 'tool' ? siteTool(app.id)?.lead : undefined;
  if (!here || away || !words || wasOpened(app.kind === 'game' ? 'g' : 't', app.id)) return null;
  return (
    <div className="rscroll cyscroll" translate="yes" role="note" aria-label={`About ${app.name}`} data-scroll={app.id}>
      <i className="rrod" aria-hidden="true" />
      <div className="rpaper">
        <h2>{app.name}</h2>
        <p>{brief(words)}</p>
        <button type="button" name="scrollaway" aria-label="Put the scroll away" title="Put the scroll away" onClick={() => { put.add(app.id); setAway(true); }}><Icon d={I.close} size={18} stroke={2.4} /></button>
      </div>
      <i className="rrod" aria-hidden="true" />
    </div>
  );
}
