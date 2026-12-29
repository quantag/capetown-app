// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { LineError, openLine, type LineKind, type Shown } from '../tester/line';
import type { Wire } from '../tester/http';

/**
 * One https request of Git, over a line of its own (the server's tester.ts, kind "git"): encrypted from this device to
 * the git server, so GateCape's server sees neither the address behind the host name, nor a token, nor any code. Like
 * lib/tester/http.ts, but for bytes, and for large ones: a clone is one answer.
 */
const KIND: LineKind = {
  path: '/git-line',
  why: {
    admins: 'On this GateCape server Git is open only to its administrators, and this account is not one of them.',
    port: 'GateCape connects to git servers only at the usual port of https (443), or over SSH.',
    places: 'This account has used as many different git servers today as GateCape connects to in a day.',
    unreachable: 'The git server does not answer at this address.',
    name: 'There is no server with this name.',
    quiet: 'The git server sent nothing for a minute, so the line was closed.',
    long: 'This took longer than ten minutes, so the line was closed. Take fewer commits of the history.',
    large: 'This is more than GateCape passes on at once (110 MB). Take fewer commits of the history.',
    much: 'This is more than one account can move through GateCape in a day.',
    private: 'GateCape does not connect to this address. Only git servers that can be reached from the internet work here.',
    own: 'This is the server that GateCape itself runs on. Only its administrators may connect to it from here.',
    off: 'This GateCape server has no line for Git yet: it needs its update.',
  },
};
export interface Asked { method: 'GET' | 'POST'; host: string; port: number; path: string; headers: [string, string][]; body?: Uint8Array; /** The most that may come back. */ max: number }
export interface Got { status: number; reason: string; headers: Record<string, string>; body: Uint8Array }
export type Open = (t: { host: string; port: number; authority: string; path: string }, stop: AbortSignal | undefined, kind: LineKind) => Promise<Wire>;
const HEAD_MAX = 64 * 1024;
const bad = () => new LineError('What came is not an answer of a web server.');

/** The bytes of an answer as they come, taken off the front without copying what waits behind. */
class Reader {
  private parts: Uint8Array[] = []; private at = 0; private have = 0; private over = false;
  constructor(private wire: Wire) {}
  private async more(): Promise<boolean> { if (this.over) return false; const b = await this.wire.read(); if (!b) { this.over = true; return false; } if (b.length) { this.parts.push(b); this.have += b.length; } return true; }
  private take(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let o = 0; o < n;) { const p = this.parts[0], k = Math.min(n - o, p.length - this.at); out.set(p.subarray(this.at, this.at + k), o); o += k; this.at += k; if (this.at === p.length) { this.parts.shift(); this.at = 0; } }
    this.have -= n;
    return out;
  }
  async line(max: number): Promise<string | null> {
    for (;;) {
      let n = 0;
      for (let i = 0; i < this.parts.length; i++) { const p = i ? this.parts[i] : this.parts[i].subarray(this.at), k = p.indexOf(10); if (k >= 0) { const l = this.take(n + k + 1); return new TextDecoder('latin1').decode(l.subarray(0, l.length - (l[l.length - 2] === 13 ? 2 : 1))); } n += p.length; }
      if (n > max) throw bad();
      if (!(await this.more())) return null;
    }
  }
  /** Exactly n bytes; `got` is told how many are there meanwhile. */
  async bytes(n: number, got?: (n: number) => void): Promise<Uint8Array> { while (this.have < n) { if (!(await this.more())) throw new LineError('The git server closed the connection in the middle of its answer.'); got?.(Math.min(n, this.have)); } return this.take(n); }
  async rest(max: number, got?: (n: number) => void): Promise<Uint8Array> { while (await this.more()) { if (this.have > max) throw new LineError(KIND.why!.large); got?.(this.have); } return this.take(this.have); }
}

/** `cert` decides about a certificate that browsers would not take (certs.ts). Without it such a one ends the request. */
export async function ask(a: Asked, stop?: AbortSignal, got?: (bytes: number) => void, cert?: (c: Shown) => string | null, open: Open = openLine): Promise<Got> {
  const authority = `${a.host}${a.port === 443 ? '' : `:${a.port}`}`, body = a.body ?? new Uint8Array(0);
  const lines: [string, string][] = [['Host', authority], ...a.headers, ['Accept-Encoding', 'identity'], ...(a.method === 'POST' ? [['Content-Length', String(body.length)] as [string, string]] : []), ['Connection', 'close']];
  if (!/^\/[\x21-\x7e]*$/.test(a.path) || lines.some(([k, v]) => /[^\x20-\x7e]/.test(k + v))) throw new LineError('This request cannot be sent.');
  const wire = await open({ host: a.host, port: a.port, authority, path: a.path }, stop, cert ? { ...KIND, cert } : KIND);
  try {
    await wire.write(new TextEncoder().encode(`${a.method} ${a.path} HTTP/1.1\r\n${lines.map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`));
    if (body.length) await wire.write(body);
    const r = new Reader(wire);
    for (let round = 0; round < 5; round++) {
      const m = /^HTTP\/1\.[01] (\d{3})(?: (.*))?$/.exec((await r.line(8192)) ?? '');
      if (!m) throw bad();
      const status = Number(m[1]), headers: Record<string, string> = {};
      for (let size = 0; ;) { const l = await r.line(HEAD_MAX); if (l === null) throw bad(); if (!l) break; if ((size += l.length) > HEAD_MAX) throw bad(); const c = l.indexOf(':'); if (c > 0) headers[l.slice(0, c).trim().toLowerCase()] = l.slice(c + 1).trim(); }
      if (status < 200) continue;
      let data = new Uint8Array(0) as Uint8Array;
      if (status === 204 || status === 304) { /* nothing follows */ } else if (/\bchunked\b/i.test(headers['transfer-encoding'] ?? '')) {
        const parts: Uint8Array[] = [];
        let n = 0;
        for (;;) {
          const l = await r.line(1024), size = l !== null && /^[0-9a-f]{1,8}\s*(;|$)/i.test(l) ? parseInt(l, 16) : -1;
          if (size < 0) throw bad();
          if (!size) break;
          if (n + size > a.max) throw new LineError(KIND.why!.large);
          parts.push(await r.bytes(size)); n += size; got?.(n); await r.line(8);
        }
        data = new Uint8Array(n); let o = 0; for (const p of parts) { data.set(p, o); o += p.length; }
      } else if (/^\d+$/.test(headers['content-length'] ?? '')) { const n = Number(headers['content-length']); if (n > a.max) throw new LineError(KIND.why!.large); data = await r.bytes(n, got); } else data = await r.rest(a.max, got);
      return { status, reason: (m[2] ?? '').slice(0, 200), headers, body: data };
    }
    throw bad();
  } finally { wire.close(); }
}
