// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Where the server is. VITE_API_URL wins; otherwise api.<site host> in production and :8080 locally. Apart from
 * lib/api.ts so that a page with no account (the public halls of fame) can read it without loading the client.
 */
export const API_URL: string =
  import.meta.env.VITE_API_URL ??
  (/^(localhost|127\.|\[::1\])/.test(location.hostname) ? `http://${location.hostname}:8080` : `https://api.${location.hostname.replace(/^www\./, '')}`);
