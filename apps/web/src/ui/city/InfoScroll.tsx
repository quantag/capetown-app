// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { APP_URL, INFO_URL } from '../../lib/site';
import { CITY_INFO, CITY_INFO_TITLE } from '../../lib/citySite';
import { I, Icon } from '../icons';

/**
 * At the notice board on the square: what this world is, on the paper scroll of the doors (DoorScroll.tsx), with the
 * same words as on the board. It opens at every visit to the board and goes when one walks on; put away, one reads it
 * again by coming back. `guest`: on the information site, where the way in is an address of its own.
 */
export function InfoScroll({ guest }: { guest: boolean }) {
  const [here, setHere] = useState(false), [away, setAway] = useState(false);
  useEffect(() => { const t = setTimeout(() => setHere(true), 300); return () => clearTimeout(t); }, []);
  if (!here || away) return null;
  return (
    <div className="rscroll cyscroll cyinfo" role="note" aria-label={CITY_INFO_TITLE} data-scroll="info">
      <i className="rrod" aria-hidden="true" />
      <div className="rpaper">
        <h2>{CITY_INFO_TITLE}</h2>
        <dl>{CITY_INFO.map(([head, text]) => <div key={head}><dt>{head}</dt><dd>{text}</dd></div>)}</dl>
        <p><a href={`${INFO_URL}/privacy/`} target="_blank" rel="noopener noreferrer">Privacy</a>{guest && <a href={APP_URL}>Sign in</a>}</p>
        <button type="button" name="scrollaway" aria-label="Put the scroll away" title="Put the scroll away" onClick={() => setAway(true)}><Icon d={I.close} size={18} stroke={2.4} /></button>
      </div>
      <i className="rrod" aria-hidden="true" />
    </div>
  );
}
