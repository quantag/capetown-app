// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { applyTheme, getSkin, lookReady } from './lib/theme';
import { installEscape } from './lib/escape';
import { surviveTranslation } from './lib/translated';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './styles.css';
import './emoji-font.css';
import { APPLE } from './lib/emoji';
import { captureInvite } from './lib/invite';
import { initPlace } from './lib/place';
import { captureShare } from './lib/shareLink';
import { captureRecord } from './lib/record';
import { captureWork } from './lib/handOver';

import { activeSlot, isBackground } from './lib/accounts';
import { runBackground } from './lib/background';
import { startLockTimer } from './lib/applock';
import { finishSignOuts } from './lib/signout';
import { startNative } from './lib/nativeApp';

initPlace();
if (!isBackground) { captureInvite(); captureShare(); captureRecord(); captureWork(); void startNative(); finishSignOuts(); }
import { unlockAudioOnGesture } from './lib/tones';
import { startAudioSession } from './lib/audioSession';
import { startUpdateChecks } from './lib/update';
import { watchInstall } from './lib/install';
import { dropFieldWithKeyboard } from './lib/keyboard';

if (!APPLE) document.documentElement.classList.add('emoji-noto');
if (!isBackground) { startAudioSession(); unlockAudioOnGesture(); }

// A file dropped anywhere outside a chat must not replace the app with the file (the browser's default).
for (const ev of ['dragover', 'drop'] as const) {
  window.addEventListener(ev, (e) => {
    if ([...(e.dataTransfer?.types ?? [])].some((t) => t === 'Files' || t === 'text/uri-list')) e.preventDefault();
  });
}
if (!isBackground) startUpdateChecks();
if (!isBackground) watchInstall();

if (!isBackground && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(console.error);
}

// Fit the app to the visible area so the composer stays above the on-screen keyboard (iOS).
// Pin the app to the *visible* part of the screen. When the iOS keyboard opens, the visual viewport shrinks and
// iOS may also scroll the page to the focused field; following both height and offsetTop keeps the header at the
// top and the composer right above the keyboard (no double compensation, no gap).
const vv = window.visualViewport;
if (vv) {
  let fullHeight = vv.height;
  let lastHeight = 0;
  const root = document.documentElement;
  const fit = () => {
    fullHeight = Math.max(fullHeight, vv.height);
    root.style.setProperty('--app-height', `${Math.round(vv.height)}px`);
    // The visible part can start lower only by as much as it is smaller than the page. An iPhone sometimes keeps an
    // old offset after its keyboard or its video player has closed, which pushed the whole app down.
    const top = Math.max(0, Math.min(vv.offsetTop, root.clientHeight - vv.height));
    root.style.setProperty('--app-top', `${Math.round(top)}px`);
    root.classList.toggle('kb-open', vv.height < fullHeight * 0.8);
    if (Math.abs(vv.height - lastHeight) > 1) {
      lastHeight = vv.height;
      // Keep the latest messages in view when the keyboard opens or closes.
      requestAnimationFrame(() => {
        const m = document.querySelector('.messages');
        if (m) m.scrollTop = m.scrollHeight;
      });
    }
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  // Coming back from the phone's own screens (video player, share sheet, photo picker) tells no viewport event.
  const back = () => setTimeout(() => {
    if (vv.height >= root.clientHeight - 1) window.scrollTo(0, 0);
    fit();
  }, 350);
  for (const ev of ['webkitendfullscreen', 'fullscreenchange', 'visibilitychange', 'focusout']) document.addEventListener(ev, back, true);
  window.addEventListener('focus', back);
  window.addEventListener('pageshow', back);
  window.addEventListener('orientationchange', () => {
    fullHeight = 0;
    setTimeout(fit, 300);
  });
  fit();
  dropFieldWithKeyboard(vv);
}

// Title bar / status bar colour follows the theme: blue-grey on wide screens, black on phones (see styles.css).
applyTheme();
installEscape();
surviveTranslation();
window.matchMedia('(max-width: 760px)').addEventListener('change', applyTheme);
window.addEventListener('storage', (e) => { if (e.key === 'capetown.theme' || e.key === 'capetown.skin') applyTheme(); });

if (isBackground) {
  // Another account of this device, kept up to date inside a hidden frame of the open app. It shows nothing.
  runBackground();
} else {
  // This window now runs the account: a hidden frame that was keeping it up to date steps aside.
  navigator.locks?.request(`capetown-run-${activeSlot}`, { steal: true }, () => new Promise(() => {})).catch(() => {});
  startLockTimer();
  // The chosen skin first, so that the app does not change its clothes before the person's eyes; but never wait long.
  const start = () => createRoot(document.getElementById('root')!).render(<App />);
  if (getSkin() === 'classic') start();
  else void Promise.race([lookReady(), new Promise((r) => setTimeout(r, 1200))]).then(start);
}
