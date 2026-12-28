// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { engine } from '../lib/engine';
import { joinCity } from '../lib/city/meet';
import { openProfileHere, profileLink } from '../lib/profileLink';
import { publishLook, shownLook } from '../lib/figure/shown';
import type { CityApp } from '../lib/city/plan';
import City from './City';

/**
 * The city of apps inside the messenger (the card "GateCape City" on the Apps tab, and the address /city/). A door
 * opens the game or tool in the account, the way its card in Apps does (`onOpen`). The window of whatever is open
 * lies over the city, which waits until no window is left: every window of the messenger is a `.backdrop`.
 */
export default function CityInApp({ onOpen, onLeave }: { onOpen: (app: CityApp) => void; onLeave: () => void }) {
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const look = () => setCovered(!!document.querySelector('.backdrop'));
    const watch = new MutationObserver(look); watch.observe(document.body, { childList: true, subtree: true });
    look();
    return () => watch.disconnect();
  }, []);
  // Escape leaves the city, when nothing lies over it that Escape closes first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.backdrop')) onLeave(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onLeave]);
  // Others are met only where the server hands out passes for it; a click on somebody with a name opens their profile.
  const meet = useMemo(() => (engine.config.city ? { join: joinCity, profile: (name: string) => { openProfileHere(profileLink(name.slice(1))); }, lookOf: (name: string) => shownLook(name), publish: publishLook } : undefined), []);
  return <City paused={covered} onOpen={onOpen} onLeave={onLeave} meet={meet} />;
}
