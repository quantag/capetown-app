// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Door, Say } from './engine';
import { judged, type Certs } from './certs';
import { ask } from './http';
import { pathOk, type Remote } from './remote';
import { masked } from './tokens';

/** The most that one answer may be: what the server's line lets through. */
const MAX = 110 * 1024 * 1024;
const AGENT: [string, string] = ['User-Agent', 'git/2.0 (GateCape)'];
const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;

/**
 * The way to a git server over https, for one action. The token is put in here, on the page's side, and only for the
 * repository's own host. A server may answer the very first request with another path of the same host (a repository
 * that was renamed); then this action goes on there and it is said. Any other forwarding is not followed.
 * `certs`: what the person has accepted for this server, and the question about a certificate browsers would not take.
 */
export function httpsDoor(r: Remote, pushing: boolean, sign: { user: string; token: string } | null, stop: AbortSignal, say: Say, moved: (path: string) => void, certs: Certs): Door {
  let path = `/${r.path}`, open = true;
  const auth: [string, string][] = sign ? [['Authorization', `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${sign.user}:${sign.token}`)))}`]] : [];
  const one = (tail: string, first: boolean, headers: [string, string][], body: Uint8Array) => judged(r, certs, stop, (cert) => ask({ method: first ? 'GET' : 'POST', host: r.host, port: r.port ?? 443, path: path + tail, headers: [...headers, AGENT, ...auth], ...(first ? {} : { body }), max: MAX }, stop, (n) => { if (n > 100_000) say(`Received ${mb(n)}`); }, cert));
  return {
    pushing,
    async go(service, first, headers, body) {
      if (!open) throw new Error('The connection was closed.');
      const tail = first ? `/info/refs?service=${service}` : `/${service}`;
      if (!first && body.length > 100_000) say(`Sending ${mb(body.length)}`);
      try {
        let a = await one(tail, first, headers, body);
        if (first && [301, 302, 303, 307, 308].includes(a.status)) {
          const to = samePlace(r, a.headers.location ?? '', tail);
          if (!to) throw new Error('The server sends this address on to another place. Look up the address of the repository there and use that one; nothing was sent on.');
          path = `/${to}`; moved(to);
          a = await one(tail, first, headers, body);
        }
        if (a.status >= 300 && a.status < 400) throw new Error('The server sends this request on to another place, and that is not followed.');
        return { ...a, reason: masked(a.reason, sign?.token, sign?.user) };
      } catch (e: any) { throw new Error(masked(String(e?.message ?? e), sign?.token, sign?.user)); }
    },
    close() { open = false; },
  };
}
/** The path a server names instead, if it is on this very host and still git's own first question. */
export function samePlace(r: Remote, location: string, tail: string): string | null {
  const own = `https://${r.host}${r.port ? `:${r.port}` : ''}`;
  let u: URL;
  try { u = new URL(location, own); } catch { return null; }
  if (u.protocol !== 'https:' || u.origin !== new URL(own).origin || (u.port || '443') !== '443' || u.username || u.password || !(u.pathname + u.search).endsWith(tail)) return null;
  const p = u.pathname.slice(1, u.pathname.length - tail.split('?')[0].length);
  return pathOk(p) ? p : null;
}
