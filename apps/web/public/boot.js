// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Runs before the page is drawn. The page's words are written into index.html for search engines and for the
// first moment of a visit to the home page. A window that opens the messenger (the address /app, /apps/..., /profiles/... or /market/..., the installed app,
// our iOS and Windows programs, a hidden frame of another account) must not show them flash by before the chats:
// mark the page so that they stay hidden. The same rules as src/lib/place.ts.
// www. is only a way to the address without it: accounts and keys belong to one address.
if (/^www\.(gatecape|getcapetown)\.app$/.test(location.hostname)) location.replace('https://' + location.hostname.slice(4) + location.pathname + location.search + location.hash);
// The short address of a profile, /@<username>, is /profiles/<username> (src/lib/profileLink.ts). It is put right
// here, before anything reads the address, so that the rest knows one form only. Only a name that a username can be.
var short = /^\/@([A-Za-z][A-Za-z0-9_]{2,31})\/?$/.exec(location.pathname);
if (short) history.replaceState(null, '', '/profiles/' + short[1] + location.search + location.hash);
// "Enter" on gatecape.com leads here first (info/info.js): whoever has an account in this browser walks in its own village, as
// themselves; anybody else goes on to the public one. The public site learns nothing by it: it is only opened, or not.
// The address is /apps/city/: /city/ itself is a written page of the public village there, which runs no boot.js and sends on to /apps/city/.
if (location.hash === '#enter' && /^\/(apps\/)?city\/?$/.test(location.pathname)) {
  var mine = false;
  try { mine = (localStorage.getItem('capetown.accounts') || '[]') !== '[]'; } catch (e) { /* storage blocked: nobody is signed in */ }
  if (mine) history.replaceState(null, '', location.pathname); else location.replace('https://gatecape.com/city/');
}
try {
  var has = (localStorage.getItem('capetown.accounts') || '[]') !== '[]';
  var installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var wrapped = installed || !!window.capetownApp || !!(window.chrome && window.chrome.webview);
  var special = /^#(bg=|service$)/.test(location.hash) || /[?&]share=/.test(location.search) || (has && /[?&]i=/.test(location.search));
  if (/^(gatecape\.app|getcapetown\.app|(www\.)?capetown-app\.site)$/.test(location.hostname) || wrapped || special || window.top !== window || /^\/(apps?|profiles|market)(\/|$)/.test(location.pathname)) document.documentElement.classList.add('known');
} catch (e) { /* storage blocked: show the page */ }
