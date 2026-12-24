// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The public games pages, /games/ and /games/<id>/: the games of the Apps tab for everyone, with no account. This
// is a program of its own next to the messenger (see games/index.html and vite.config.ts): it loads no encryption,
// no connection to the server and no account, only the page and the one game that is opened.
import { guestStore } from '../lib/storage';
import { fameGuest } from '../lib/fame';
import { applyTheme } from '../lib/theme';
import { installEscape } from '../lib/escape';
import { createRoot } from 'react-dom/client';
import { GamesSite } from '../ui/GamesSite';
import '../styles.css';

// Saved games and best scores of a visitor live in their own database, apart from any account on this device.
guestStore();
fameGuest();
applyTheme();
installEscape();
window.matchMedia('(max-width: 760px)').addEventListener('change', applyTheme);
createRoot(document.getElementById('root')!).render(<GamesSite />);
