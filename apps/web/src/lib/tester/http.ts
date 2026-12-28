// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Answer } from './checks';

/**
 * HTTP/1.1 for the Tester, written and read on the device: one request over one connection. The connection is a
 * `Wire` (line.ts: through GateCape's server, encrypted from here to the service), so this file knows nothing of how
 * the bytes travel. Redirects are not followed: a 3xx is the answer.
 */
export interface Wire { write(b: Uint8Array): Promise<void>; /** The next bytes; null when the other side has closed. */ read(): Promise<Uint8Array | null>; close(): void }
export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type Method = (typeof METHODS)[number];
/** The two more that a calendar server is asked with (lib/calendar/dav.ts). The Tester does not offer them. */
export const DAV_METHODS = ['PROPFIND', 'REPORT'] as const;
export interface Ask { method: Method | (typeof DAV_METHODS)[number]; url: string; headers: [string, string][]; body: string }
/** What came back. `text` is empty for something that is no text (`binary`). */
export interface Got extends Answer { type: string; cut?: true; binary?: true; /** Until the connection stood, encryption included, in ms. */ connectMs: number }

export class HttpError extends Error { constructor(message: string, public kind: 'address' | 'request' | 'answer' = 'answer') { super(message); } }

export const BODY_MAX = 4 * 1024 * 1024, SENT_MAX = 512 * 1024;
const HEAD_MAX = 64 * 1024, TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
/** Set by this file, whatever the request says. */
const OURS = ['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'proxy-connection', 'keep-alive', 'expect'];
const enc = new TextEncoder(), latin = new TextDecoder('latin1');

export interface Target { host: string; port: number; /** As the Host header has it. */ authority: string; path: string }
/** Where a request goes. Throws with words for an address that cannot be asked. */
export function target(url: string): Target {
  const s = url.trim();
  if (!s) throw new HttpError('The request has no address.', 'address');
  if (/^http:\/\//i.test(s)) throw new HttpError('Only https addresses can be tested for now. Plain http will work for services behind a VPN.', 'address');
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new HttpError('This is not an address.', 'address'); }
  if (u.protocol !== 'https:') throw new HttpError('Only https addresses can be tested.', 'address');
  if (u.username || u.password) throw new HttpError('Write the user and password as an Authorization header, not into the address.', 'address');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new HttpError('This is not an address.', 'address');
  return { host, port: u.port ? Number(u.port) : 443, authority: u.host, path: `${u.pathname || '/'}${u.search}` };
}

/** The request as it goes over the wire. */
export function requestBytes(a: Ask, t: Target = target(a.url), max = SENT_MAX): Uint8Array {
  if (!(METHODS as readonly string[]).includes(a.method) && !(DAV_METHODS as readonly string[]).includes(a.method)) throw new HttpError('This kind of request cannot be sent.', 'request');
  const body = a.method === 'GET' || a.method === 'HEAD' ? new Uint8Array(0) : enc.encode(a.body);
  if (body.length > max) throw new HttpError(max === SENT_MAX ? 'The body is larger than 512 KB.' : 'This is more than can be sent at once.', 'request');
  const lines: [string, string][] = [['Host', t.authority]], have = new Set<string>();
  for (const [k0, v0] of a.headers) {
    const k = k0.trim(), v = v0.trim();
    if (!k && !v) continue;
    if (!TOKEN.test(k)) throw new HttpError(`"${k}" cannot be the name of a header.`, 'request');
    if (/[\r\n\0]/.test(v) || /[^\x09\x20-\x7e\x80-\xff]/.test(v)) throw new HttpError(`The header ${k} has a sign that cannot be sent. Only Latin letters and signs fit into a header.`, 'request');
    if (OURS.includes(k.toLowerCase())) continue;
    have.add(k.toLowerCase()); lines.push([k, v]);
  }
  if (!have.has('user-agent')) lines.push(['User-Agent', 'GateCape-Tester/1']);
  if (!have.has('accept')) lines.push(['Accept', '*/*']);
  if (!have.has('accept-encoding')) lines.push(['Accept-Encoding', 'identity']);
  if (body.length && !have.has('content-type')) lines.push(['Content-Type', /^\s*[{[]/.test(a.body) ? 'application/json' : 'text/plain; charset=utf-8']);
  if (body.length || ['POST', 'PUT', 'PATCH'].includes(a.method)) lines.push(['Content-Length', String(body.length)]);
  lines.push(['Connection', 'close']);
  const head = `${a.method} ${t.path} HTTP/1.1\r\n${lines.map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`;
  // A header may carry Latin-1; everything else was refused above.
  const h = Uint8Array.from(head, (c) => c.charCodeAt(0) & 0xff), out = new Uint8Array(h.length + body.length);
  out.set(h); out.set(body, h.length);
  return out;
}

/** Bytes as they come, with what is needed to read lines and counted pieces from them. */
class Reader {
  private buf = new Uint8Array(0);
  private over = false;
  constructor(private wire: Wire) {}
  private async more(): Promise<boolean> {
    if (this.over) return false;
    const b = await this.wire.read();
    if (!b) { this.over = true; return false; }
    const n = new Uint8Array(this.buf.length + b.length); n.set(this.buf); n.set(b, this.buf.length); this.buf = n;
    return true;
  }
  /** One line without its end, as Latin-1. Null: the connection ended before one came. */
  async line(max = HEAD_MAX): Promise<string | null> {
    for (let from = 0; ;) {
      const at = this.buf.indexOf(10, from);
      if (at >= 0) { const l = this.buf.subarray(0, at > 0 && this.buf[at - 1] === 13 ? at - 1 : at); this.buf = this.buf.subarray(at + 1); return latin.decode(l); }
      if (this.buf.length > max) throw new HttpError('What came is not an answer of a web service.');
      from = this.buf.length;
      if (!(await this.more())) return null;
    }
  }
  /** Up to n bytes; fewer when the connection ended. */
  async bytes(n: number): Promise<Uint8Array> {
    while (this.buf.length < n && (await this.more())) { /* gathering */ }
    const out = this.buf.subarray(0, n); this.buf = this.buf.subarray(out.length);
    return out;
  }
  /** What has come, or what comes next, at most `max` bytes. Null: the end. */
  async some(max = Infinity): Promise<Uint8Array | null> {
    if (!this.buf.length && !(await this.more())) return null;
    const out = this.buf.subarray(0, max); this.buf = this.buf.subarray(out.length);
    return out;
  }
  /** Everything until the end, at most `max` bytes. */
  async rest(max: number): Promise<{ data: Uint8Array; cut: boolean }> {
    while (this.buf.length <= max && (await this.more())) { /* gathering */ }
    return { data: this.buf.subarray(0, max), cut: this.buf.length > max };
  }
}

async function unpack(data: Uint8Array, how: 'gzip' | 'deflate'): Promise<Uint8Array> {
  const out: Uint8Array[] = []; let n = 0;
  const r = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream(how)).getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; if (n > 2 * BODY_MAX) { void r.cancel(); break; } }
  const all = new Uint8Array(Math.min(n, 2 * BODY_MAX)); let at = 0;
  for (const p of out) { const part = p.subarray(0, all.length - at); all.set(part, at); at += part.length; }
  return all;
}
const TEXTUAL = /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|x-ndjson|graphql|problem\+json|[a-z0-9.+-]*\+(json|xml))|image\/svg\+xml)/i;
/** Whether bytes with no named kind read as text. */
const looksText = (b: Uint8Array) => { const s = b.subarray(0, 2000); let odd = 0; for (const c of s) if (c === 0 || (c < 9) || (c > 13 && c < 32 && c !== 27)) odd++; return odd === 0; };

/** The first lines of an answer: its status and headers. */
async function readHead(r: Reader): Promise<{ status: number; reason: string; headers: [string, string][] }> {
  let status = 0, reason = '', headers: [string, string][] = [];
  for (let round = 0; ; round++) {
    const first = await r.line(8192);
    if (first === null) throw new HttpError(round ? 'The service closed the connection in the middle of its answer.' : 'The service closed the connection without an answer.');
    const m = /^HTTP\/1\.[01] (\d{3})(?: (.*))?$/.exec(first);
    if (!m) throw new HttpError('What came is not an answer of a web service (HTTP/1.1).');
    status = Number(m[1]); reason = (m[2] ?? '').slice(0, 200); headers = [];
    for (let size = 0; ;) {
      const l = await r.line();
      if (l === null) throw new HttpError('The service closed the connection in the middle of its answer.');
      if (!l) break;
      if ((size += l.length) > HEAD_MAX || headers.length >= 200) throw new HttpError('The answer has more headers than fit here.');
      const c = l.indexOf(':');
      if (c > 0) headers.push([l.slice(0, c).trim().toLowerCase(), l.slice(c + 1).trim()]);
    }
    // "Go on" and the like come before the real answer.
    if (status >= 200 || status === 101 || round > 4) break;
  }
  return { status, reason, headers };
}
/** Reads one answer. `head`: the request was a HEAD, so no body follows. */
export async function readAnswer(wire: Wire, head = false): Promise<Omit<Got, 'ms' | 'connectMs'>> {
  const r = new Reader(wire);
  const { status, reason, headers } = await readHead(r);
  const h = (n: string) => headers.find(([k]) => k === n)?.[1];
  let data = new Uint8Array(0), cut = false;
  if (!head && status >= 200 && status !== 204 && status !== 304) {
    if (/\bchunked\b/i.test(h('transfer-encoding') ?? '')) {
      const parts: Uint8Array[] = []; let n = 0;
      for (;;) {
        const l = await r.line(1024);
        if (l === null) break;
        const size = parseInt(l.split(';')[0].trim(), 16);
        if (!Number.isFinite(size) || size < 0) throw new HttpError('The answer is broken (its pieces cannot be read).');
        if (size === 0) break;
        if (n + size > BODY_MAX) { parts.push(await r.bytes(BODY_MAX - n)); n = BODY_MAX; cut = true; break; }
        const b = await r.bytes(size); parts.push(b); n += b.length;
        if (b.length < size) break;
        await r.line(8);
      }
      data = new Uint8Array(n); let o = 0; for (const p of parts) { data.set(p, o); o += p.length; }
    } else {
      const len = h('content-length');
      if (len !== undefined && /^\d+$/.test(len)) { const want = Number(len); data = (await r.bytes(Math.min(want, BODY_MAX))).slice(); cut = want > BODY_MAX; }
      else { const x = await r.rest(BODY_MAX); data = x.data.slice(); cut = x.cut; }
    }
  }
  const size = data.length, type = (h('content-type') ?? '').slice(0, 200), packed = (h('content-encoding') ?? '').trim().toLowerCase();
  let binary = false;
  if (packed === 'gzip' || packed === 'x-gzip' || packed === 'deflate') { try { data = (await unpack(data, packed === 'deflate' ? 'deflate' : 'gzip')) as Uint8Array<ArrayBuffer>; } catch { binary = true; } }
  else if (packed && packed !== 'identity') binary = true;
  if (!binary) binary = type ? !TEXTUAL.test(type) && !looksText(data) : !looksText(data);
  let text = '';
  if (!binary) {
    const cs = /charset\s*=\s*"?([\w.:-]+)/i.exec(type)?.[1] ?? 'utf-8';
    try { text = new TextDecoder(cs).decode(data); } catch { text = new TextDecoder().decode(data); }
  }
  return { status, reason, headers, text, size, type, ...(cut ? { cut: true as const } : {}), ...(binary ? { binary: true as const } : {}) };
}

/** Sends one request and reads its answer. `open` makes the connection to where the request goes. */
export async function send(a: Ask, open: (t: Target) => Promise<Wire>): Promise<Got> {
  const t = target(a.url), bytes = requestBytes(a, t);
  const began = performance.now(), wire = await open(t), connected = performance.now();
  try {
    await wire.write(bytes);
    const got = await readAnswer(wire, a.method === 'HEAD');
    return { ...got, ms: Math.round(performance.now() - connected), connectMs: Math.round(connected - began) };
  } finally { wire.close(); }
}

/** The most one request of `sendStream` may carry. */
export const STREAM_SENT_MAX = 1_800_000;
/**
 * Sends one request and gives its answer piece by piece as it comes (MultiAI: an answer that is still being written).
 * The connection is closed when the pieces were read to their end, or when the reader stops early.
 */
export async function sendStream(a: Ask, open: (t: Target) => Promise<Wire>): Promise<{ status: number; headers: [string, string][]; body: AsyncGenerator<Uint8Array> }> {
  const t = target(a.url), bytes = requestBytes(a, t, STREAM_SENT_MAX), wire = await open(t);
  try {
    await wire.write(bytes);
    const r = new Reader(wire), { status, headers } = await readHead(r), h = (n: string) => headers.find(([k]) => k === n)?.[1];
    const packed = (h('content-encoding') ?? 'identity').trim().toLowerCase();
    if (packed && packed !== 'identity') throw new HttpError('The service sent a packed answer, which was not asked for.');
    const chunked = /\bchunked\b/i.test(h('transfer-encoding') ?? ''), length = h('content-length');
    async function* pieces(): AsyncGenerator<Uint8Array> {
      const part = async function* (n: number) { while (n > 0) { const b = await r.some(n); if (!b) throw new HttpError('The service closed the connection in the middle of its answer.'); n -= b.length; yield b; } };
      try {
        if (status === 204 || status === 304) return;
        if (chunked) for (;;) {
          const l = await r.line(1024), size = l === null ? NaN : parseInt(l.split(';')[0].trim(), 16);
          if (!Number.isFinite(size) || size < 0) throw new HttpError('The answer is broken (its pieces cannot be read).');
          if (!size) return;
          yield* part(size); await r.line(8);
        }
        if (length !== undefined && /^\d+$/.test(length)) return yield* part(Number(length));
        for (;;) { const b = await r.some(); if (!b) return; yield b; }
      } finally { wire.close(); }
    }
    return { status, headers, body: pieces() };
  } catch (e) { wire.close(); throw e; }
}
