// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect } from 'react';
import { INFO_URL } from '../lib/site';
import Market from './Market';

/**
 * The Market at its own address, /market/ and /market/<id>, for somebody who is not signed in: the list and the
 * listings as everybody may read them, and the way into GateCape. A signed-in person gets the tool in the messenger
 * instead (lib/place.ts). Selling and writing to a seller lead to the sign-in; the address stays, so the same
 * listing opens after it.
 */
export default function MarketPage({ start, onSignIn }: { start?: string; onSignIn: () => void }) {
  useEffect(() => {
    // Listings are for whoever has the address; search engines are asked to leave them out.
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex';
    document.head.append(m);
    const was = document.title;
    document.title = 'Market on GateCape';
    return () => { m.remove(); document.title = was; };
  }, []);
  return (
    <div className="marketpage">
      <header><a className="ppbrand" href={INFO_URL}><img src="/icon.svg" width="28" height="28" alt="" /> <b>GateCape</b></a><button className="link" name="mksignin" onClick={onSignIn}>Sign in</button></header>
      <Market visitor={{ onSignIn }} start={start} onClose={() => { location.assign(INFO_URL); }} />
    </div>
  );
}
