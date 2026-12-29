// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isIP } from 'node:net';

/**
 * The address that limits are counted for. With IPv6 a connection is given a whole network (a /64) and may use any
 * address in it, so the network counts as one caller, as one IPv4 address does.
 */
export function callerAddress(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  // The URL parser writes every spelling of an address in one form, with an embedded IPv4 address as two groups.
  const [head, tail = ''] = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const g = [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right].map((x) => parseInt(x, 16));
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.');
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}

/** The larger IPv6 network an address lies in (a /48), which one customer may hold whole; null for IPv4. */
export function callerNet(ip: string): string | null {
  const a = callerAddress(ip);
  return a.includes(':') ? `${a.split('::')[0]!.split(':').slice(0, 3).join(':')}::/48` : null;
}
