// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Mail (Apps, Tools): hands the provider's answer to the Mail window and takes it out of the address bar.
(function () {
  var q = location.search.slice(1);
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* stays */ }
  // Only an answer of a provider: a state, and a code or an error.
  var p = new URLSearchParams(q);
  if (!p.get('state') || !(p.get('code') || p.get('error'))) return;
  try { var c = new BroadcastChannel('gatecape-mail-signin'); c.postMessage(q); c.close(); } catch (e) { /* the Mail window says that it took too long */ }
  setTimeout(function () { window.close(); }, 300);
})();
