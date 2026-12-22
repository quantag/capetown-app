// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Runs before the page is drawn. The page's words are written into index.html for search engines and for the
// first moment of a new visitor. Someone who already has an account on this device, or runs the installed app,
// must not see them flash by before their chats open: mark the page so that they stay hidden.
try {
  var has = (localStorage.getItem('capetown.accounts') || '[]') !== '[]';
  var installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (has || installed || /^#bg=/.test(location.hash)) document.documentElement.classList.add('known');
} catch (e) { /* storage blocked: show the page */ }
