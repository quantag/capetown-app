// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public pages of the Apps tab, its games and tools for everyone with no account: /games/, /games/<id>/,
// /tools/ ... and, on the information site, /apps/ with both (ON_INFO in lib/site.ts). This is a program of its own next to the messenger (see games/index.html and vite.config.ts): it loads no encryption,
// no connection to the server and no account, only the page and the one game that is opened.
import { guestStore } from '../lib/storage';
import { guestHost } from '../lib/guestHost';
import { fameGuest } from '../lib/fame';
import { applyTheme } from '../lib/theme';
import { installEscape } from '../lib/escape';
import { createRoot } from 'react-dom/client';
import { GamesSite } from '../ui/GamesSite';
import { leaveForApps, leaveOldGames } from '../lib/place';
import { ON_INFO } from '../lib/site';
import '../styles.css';

function start() {
  // The information site had them below /apps/ for a while: such a link shows the same page under its new address.
  if (ON_INFO && /^\/apps\/(games|tools)(\/|$)/.test(location.pathname)) history.replaceState(null, '', location.pathname.slice(5) + location.search + location.hash);
  // The synthesizer stood among the games for a while.
  if (/^\/games\/synth(\/|$)/.test(location.pathname)) history.replaceState(null, '', '/tools/synth/' + location.search + location.hash);
  // Saved games and best scores of a visitor live in their own database, apart from any account on this device.
  guestStore();
  guestHost();
  fameGuest();
  applyTheme();
  installEscape();
  window.matchMedia('(max-width: 760px)').addEventListener('change', applyTheme);
  createRoot(document.getElementById('root')!).render(<GamesSite />);
}
// At the messenger's address: into the messenger. At a past address: on to the same page of the information site.
if (!leaveForApps()) void leaveOldGames().then((left) => { if (!left) start(); });
