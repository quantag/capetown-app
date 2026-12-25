// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Runs before the page is drawn. The page's words are written into index.html for search engines and for the
// first moment of a visit to the home page. A window that opens the messenger (the address /app, the installed app,
// our iOS and Windows programs, a hidden frame of another account) must not show them flash by before the chats:
// mark the page so that they stay hidden. The same rules as src/lib/place.ts.
// www.getcapetown.app is only a way to getcapetown.app: accounts and keys belong to one address.
if (location.hostname === 'www.getcapetown.app') location.replace('https://getcapetown.app' + location.pathname + location.search + location.hash);
try {
  var has = (localStorage.getItem('capetown.accounts') || '[]') !== '[]';
  var installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var wrapped = installed || !!window.capetownApp || !!(window.chrome && window.chrome.webview);
  var special = /^#(bg=|service$)/.test(location.hash) || /[?&]share=/.test(location.search) || (has && /[?&]i=/.test(location.search));
  if (/^(getcapetown\.app|(www\.)?capetown-app\.site)$/.test(location.hostname) || wrapped || special || window.top !== window || /^\/app(\/|$)/.test(location.pathname)) document.documentElement.classList.add('known');
} catch (e) { /* storage blocked: show the page */ }
