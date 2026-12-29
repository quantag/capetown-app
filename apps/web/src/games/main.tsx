// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public pages of the Apps tab, its games and tools for everyone with no account: below /apps/ on the information
// site (lib/addresses.ts), at /games/ and /tools/ beside a messenger (ON_INFO in lib/site.ts). This is a program of its own next to the messenger (see games/index.html and vite.config.ts): it loads no encryption,
// no connection to the server and no account, only the page and the one game that is opened.
import { guestStore } from '../lib/storage';
import { guestHost } from '../lib/guestHost';
import { fameGuest } from '../lib/fame';
import { applyTheme } from '../lib/theme';
import { installEscape } from '../lib/escape';
import { surviveTranslation } from '../lib/translated';
import { createRoot } from 'react-dom/client';
import { GamesSite, loadAppPage } from '../ui/GamesSite';
import { leaveForApps, leaveOldGames } from '../lib/place';
import { ON_INFO } from '../lib/site';
import { named, present } from '../lib/addresses';
import { chosenPage } from '../lib/siteLanguage';
import { isOpenHash } from '../lib/appPages/hash';
import '../styles.css';

async function start() {
  // In the language that was chosen before, unless the address opens the app itself.
  const there = ON_INFO && !isOpenHash(location.hash) ? chosenPage(location.pathname) : undefined;
  if (there) { location.replace(there + location.search + location.hash); return; }
  // An address of before, such as /tools/vr/ or /tools/#vr: the same page under its address of today (lib/addresses.ts).
  const at = named(location.pathname, location.hash);
  if (ON_INFO && at) { const now = present(at); if (now !== location.pathname) history.replaceState(null, '', now + location.search + (at.folder ? '' : location.hash)); }
  // The synthesizer stood among the games for a while.
  else if (/^\/games\/synth(\/|$)/.test(location.pathname)) history.replaceState(null, '', '/tools/synth/' + location.search + location.hash);
  // Saved games and best scores of a visitor live in their own database, apart from any account on this device.
  guestStore();
  guestHost();
  fameGuest();
  applyTheme();
  installEscape();
  surviveTranslation();
  window.matchMedia('(max-width: 760px)').addEventListener('change', applyTheme);
  // The written page stays until the program has the same words: nothing flashes.
  if (at?.app && !at.fame) await loadAppPage().catch(() => { /* drawn later, or not */ });
  createRoot(document.getElementById('root')!).render(<GamesSite />);
}
// At the messenger's address: into the messenger. At a past address: on to the same page of the information site.
if (!leaveForApps()) void leaveOldGames().then((left) => { if (!left) return start(); });
