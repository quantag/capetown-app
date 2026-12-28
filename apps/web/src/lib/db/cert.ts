// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What a database's certificate says about itself, for the question "is this your database?": who it is for, who
 * signed it, and from when until when it holds. Read from the certificate's bytes with a small reader of its own;
 * nothing here decides whether a certificate is trusted (crates/tls-wasm does, and the person). Everything read is
 * data from outside: cut to a sane length, with nothing but plain signs left in it.
 */
export interface CertSays { subject: string; issuer: string; from?: number; to?: number; /** Signed by itself: subject and issuer are the same. */ self: boolean }

interface Node { tag: number; at: number; end: number }
function node(b: Uint8Array, at: number, limit: number): Node {
  if (at + 2 > limit) throw new Error('short');
  const tag = b[at];
  let len = b[at + 1], p = at + 2;
  if (len & 0x80) { const n = len & 0x7f; if (n < 1 || n > 4 || p + n > limit) throw new Error('length'); len = 0; for (let i = 0; i < n; i++) len = len * 256 + b[p++]; }
  if (p + len > limit) throw new Error('long');
  return { tag, at: p, end: p + len };
}
function children(b: Uint8Array, n: Node): Node[] { const out: Node[] = []; for (let at = n.at; at < n.end;) { const c = node(b, at, n.end); out.push(c); at = c.end; } return out; }
const clean = (s: string) => s.replace(/[^\x20-\x7e\u00a0-\ufffc]/g, '').slice(0, 120);
const oid = (b: Uint8Array, n: Node) => Array.from(b.subarray(n.at, n.end)).join('.');
const NAMES: Record<string, string> = { '85.4.3': 'CN', '85.4.10': 'O', '85.4.11': 'OU' };
function name(b: Uint8Array, n: Node): string {
  const parts: Record<string, string> = {};
  for (const set of children(b, n)) for (const pair of children(b, set)) {
    const [k, v] = children(b, pair);
    const key = k && NAMES[oid(b, k)];
    if (!key || !v || parts[key]) continue;
    parts[key] = clean(v.tag === 0x1e ? new TextDecoder('utf-16be').decode(b.subarray(v.at, v.end)) : new TextDecoder().decode(b.subarray(v.at, v.end)));
  }
  return [parts.CN, parts.O, parts.OU].filter(Boolean).join(', ') || '(no name)';
}
function time(b: Uint8Array, n: Node): number | undefined {
  const t = new TextDecoder().decode(b.subarray(n.at, n.end));
  const m = n.tag === 0x17 ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?Z$/.exec(t) : /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?/.exec(t);
  if (!m) return undefined;
  const year = n.tag === 0x17 ? (Number(m[1]) < 50 ? 2000 : 1900) + Number(m[1]) : Number(m[1]);
  const at = Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  return Number.isFinite(at) ? at : undefined;
}

/** Null: the bytes could not be read as a certificate; then only its fingerprint is shown. */
export function readCert(der: Uint8Array): CertSays | null {
  try {
    const cert = node(der, 0, der.length), tbs = children(der, children(der, cert)[0]);
    // The version is there or not; the serial number follows it.
    const i = tbs[0].tag === 0xa0 ? 1 : 0, [, , issuer, validity, subject] = tbs.slice(i);
    const [from, to] = children(der, validity);
    const s = name(der, subject), by = name(der, issuer);
    return { subject: s, issuer: by, from: time(der, from), to: time(der, to), self: der.subarray(subject.at, subject.end).join() === der.subarray(issuer.at, issuer.end).join() };
  } catch { return null; }
}
/** A fingerprint as people compare it: pairs with colons. */
export const pairs = (hexPrint: string): string => (hexPrint.match(/../g) ?? []).join(':').toUpperCase();
