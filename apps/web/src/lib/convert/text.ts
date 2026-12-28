// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { md5, sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

/**
 * The usual ways to write a text or a file in other signs, and back: Base64, hex, the signs of web addresses and so on.
 * Everything is worked out here, on the device; nothing in this file knows a server, and nothing is kept.
 *
 * A way that packs bytes (Base64, Base32, hex, binary) works on any bytes, so a file can go in and come out. The
 * other ways change the letters of a text.
 */
export class Unreadable extends Error {}
const no = (why: string): never => { throw new Unreadable(why); };

const enc = new TextEncoder();
export const bytesOf = (text: string): Uint8Array<ArrayBuffer> => enc.encode(text);
/** The text in these bytes, or null when they are no UTF-8 text (a picture, a key). */
export function textOf(bytes: Uint8Array): string | null {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

// ---------- bytes in other signs ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toBase64(b: Uint8Array, url = false): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0), left = b.length - i;
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (left > 1 ? B64[(n >> 6) & 63] : '=') + (left > 2 ? B64[n & 63] : '=');
  }
  return url ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out;
}
/** Reads both alphabets, with or without the = at the end, and with line breaks in it, as mail and keys have them. */
function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const t = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const bad = /[^A-Za-z0-9+/]/.exec(t);
  if (bad) no(`This is not Base64: it has the sign "${bad[0]}" in it.`);
  if (t.length % 4 === 1) no('This is not Base64: a sign is missing at the end.');
  const out = new Uint8Array(Math.floor((t.length * 3) / 4));
  let n = 0, bits = 0, at = 0;
  for (const c of t) { n = (n << 6) | B64.indexOf(c); bits += 6; if (bits >= 8) { bits -= 8; out[at++] = (n >> bits) & 255; } }
  return out;
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function toBase32(b: Uint8Array): string {
  let out = '', n = 0, bits = 0;
  for (const x of b) { n = (n << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; out += B32[(n >> bits) & 31]; } n &= (1 << bits) - 1; }
  if (bits) out += B32[(n << (5 - bits)) & 31];
  return out + '='.repeat((8 - (out.length % 8)) % 8);
}
function fromBase32(text: string): Uint8Array<ArrayBuffer> {
  const t = text.replace(/[\s-]+/g, '').replace(/=+$/, '').toUpperCase();
  const bad = /[^A-Z2-7]/.exec(t);
  if (bad) no(`This is not Base32: it has the sign "${bad[0]}" in it.`);
  const out = new Uint8Array(Math.floor((t.length * 5) / 8));
  let n = 0, bits = 0, at = 0;
  for (const c of t) { n = (n << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; out[at++] = (n >> bits) & 255; n &= (1 << bits) - 1; } }
  return out;
}
const toHex = (b: Uint8Array): string => { let s = ''; for (const x of b) s += x.toString(16).padStart(2, '0'); return s; };
function fromHex(text: string): Uint8Array<ArrayBuffer> {
  // As programs print it: "de ad be ef", "0xDE, 0xAD", "de:ad:be:ef", "\xde\xad".
  const t = text.replace(/\\x|0x/gi, '').replace(/[\s,:;-]+/g, '');
  const bad = /[^0-9a-f]/i.exec(t);
  if (bad) no(`This is not hex: it has the sign "${bad[0]}" in it.`);
  if (t.length % 2) no('This is not hex: it has an odd number of signs.');
  const out = new Uint8Array(t.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(t.slice(i * 2, i * 2 + 2), 16);
  return out;
}
const toBinary = (b: Uint8Array): string => { const p: string[] = []; for (const x of b) p.push(x.toString(2).padStart(8, '0')); return p.join(' '); };
function fromBinary(text: string): Uint8Array<ArrayBuffer> {
  const t = text.replace(/\s+/g, '');
  const bad = /[^01]/.exec(t);
  if (bad) no(`This is not binary: it has the sign "${bad[0]}" in it.`);
  if (t.length % 8) no('This is not binary: the ones and zeros do not make whole bytes.');
  const out = new Uint8Array(t.length / 8);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(t.slice(i * 8, i * 8 + 8), 2);
  return out;
}

// ---------- letters in other letters ----------
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', euro: '\u20ac', pound: '\u00a3', yen: '\u00a5', cent: '\u00a2', sect: '\u00a7', deg: '\u00b0', plusmn: '\u00b1', times: '\u00d7', divide: '\u00f7', laquo: '\u00ab', raquo: '\u00bb', ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', bull: '\u2022', hellip: '\u2026', middot: '\u00b7', para: '\u00b6', micro: '\u00b5', szlig: '\u00df', auml: '\u00e4', ouml: '\u00f6', uuml: '\u00fc', Auml: '\u00c4', Ouml: '\u00d6', Uuml: '\u00dc', eacute: '\u00e9', egrave: '\u00e8', agrave: '\u00e0', ccedil: '\u00e7', ntilde: '\u00f1', larr: '\u2190', rarr: '\u2192', uarr: '\u2191', darr: '\u2193', hearts: '\u2665', infin: '\u221e', ne: '\u2260', le: '\u2264', ge: '\u2265' };
const htmlIn = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const point = (n: number, whole: string) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : whole);
const htmlOut = (t: string) => t.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,10}));/g, (whole, dec, hex, name) => (dec ? point(Number(dec), whole) : hex ? point(parseInt(hex, 16), whole) : NAMED[name] ?? whole));

const urlIn = (t: string) => { try { return encodeURIComponent(t).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); } catch { return no('This text has half a sign in it and cannot be written for an address.'); } };
function urlOut(t: string): string {
  // A + stands for a space in what a form sends. A lone % stays as it is, as browsers read it.
  const bytes: number[] = [], src = bytesOf(t.replace(/\+/g, ' '));
  const hex = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
  for (let i = 0; i < src.length; i++) {
    if (src[i] === 37 && hex(src[i + 1]) && hex(src[i + 2])) { bytes.push(parseInt(String.fromCharCode(src[i + 1], src[i + 2]), 16)); i += 2; } else bytes.push(src[i]);
  }
  return textOf(new Uint8Array(bytes)) ?? no('What these % signs stand for is not text.');
}

const escIn = (t: string) => {
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i), ch = t[i];
    out += ch === '\\' ? '\\\\' : ch === '"' ? '\\"' : ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t' : c < 32 || c > 126 ? `\\u${c.toString(16).padStart(4, '0')}` : ch;
  }
  return out;
};
const escOut = (t: string) => t.replace(/\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (whole, long, u, x, one) => {
  if (long) return point(parseInt(long, 16), whole);
  if (u || x) return String.fromCharCode(parseInt(u ?? x, 16));
  return ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' } as Record<string, string>)[one] ?? one;
});

/** Quoted-printable, the way mail writes letters beyond ASCII. Lines are folded at 76 signs. */
function qpIn(t: string): string {
  const lines = t.replace(/\r\n?/g, '\n').split('\n').map((line) => {
    const b = bytesOf(line);
    let out = '', len = 0;
    b.forEach((x, i) => {
      const end = i === b.length - 1, plain = (x >= 33 && x <= 126 && x !== 61) || ((x === 32 || x === 9) && !end);
      const piece = plain ? String.fromCharCode(x) : `=${x.toString(16).toUpperCase().padStart(2, '0')}`;
      if (len + piece.length > 75) { out += '=\r\n'; len = 0; }
      out += piece; len += piece.length;
    });
    return out;
  });
  return lines.join('\r\n');
}
function qpOut(t: string): string {
  const src = t.replace(/=[ \t]*\r?\n/g, ''), bytes: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const m = src[i] === '=' ? /^[0-9A-Fa-f]{2}/.exec(src.slice(i + 1, i + 3)) : null;
    if (m) { bytes.push(parseInt(m[0], 16)); i += 2; } else for (const x of bytesOf(src[i])) bytes.push(x);
  }
  // Half a sign of two code units was cut apart by the loop above; put together again by the decoder.
  return textOf(new Uint8Array(bytes)) ?? no('What these = signs stand for is not text.');
}
const rot13 = (t: string) => t.replace(/[A-Za-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - (c < 'a' ? 65 : 97) + 13) % 26) + (c < 'a' ? 65 : 97)));

// ---------- the list ----------
export interface Codec {
  id: string; name: string;
  /** What it is for, a few words. */
  hint: string;
  /** Packs bytes: a file can go in, and what comes out may be a file. */
  bytes?: { encode: (b: Uint8Array) => string; decode: (t: string) => Uint8Array<ArrayBuffer> };
  /** Changes the letters of a text. */
  text?: { encode: (t: string) => string; decode: (t: string) => string };
}
export const CODECS: Codec[] = [
  { id: 'base64', name: 'Base64', hint: 'bytes as letters, in mail, keys and data: addresses', bytes: { encode: (b) => toBase64(b), decode: fromBase64 } },
  { id: 'base64url', name: 'Base64 URL', hint: 'Base64 for addresses and tokens: - and _ and no =', bytes: { encode: (b) => toBase64(b, true), decode: fromBase64 } },
  { id: 'url', name: 'URL', hint: '%20 and the like, for web addresses', text: { encode: urlIn, decode: urlOut } },
  { id: 'html', name: 'HTML', hint: '&lt; &amp; and the like, for web pages', text: { encode: htmlIn, decode: htmlOut } },
  { id: 'hex', name: 'Hex', hint: 'each byte as two signs, 0 to f', bytes: { encode: toHex, decode: fromHex } },
  { id: 'escape', name: '\\u escapes', hint: 'text as a program or JSON writes it', text: { encode: escIn, decode: escOut } },
  { id: 'base32', name: 'Base32', hint: 'capital letters and 2 to 7, as in codes for sign-in apps', bytes: { encode: toBase32, decode: fromBase32 } },
  { id: 'binary', name: 'Binary', hint: 'each byte as eight ones and zeros', bytes: { encode: toBinary, decode: fromBinary } },
  { id: 'qp', name: 'Quoted-printable', hint: '=C3=A4 and the like, as in mail', text: { encode: qpIn, decode: qpOut } },
  { id: 'rot13', name: 'ROT13', hint: 'every letter moved by 13; twice gives the text back', text: { encode: rot13, decode: rot13 } },
];
export const codec = (id: string): Codec => CODECS.find((c) => c.id === id) ?? CODECS[0];

export interface Out { text: string; /** Decoded bytes that are no text: they can be saved as a file. `text` then shows them as hex. */ file?: Uint8Array<ArrayBuffer> }
/** Encodes a text, or the bytes of a file. */
export function encode(c: Codec, input: string | Uint8Array): string {
  if (c.bytes) return c.bytes.encode(typeof input === 'string' ? bytesOf(input) : input);
  const t = typeof input === 'string' ? input : textOf(input);
  if (t === null) return no(`${c.name} is for text, and this file is not text. Base64 and hex take any file.`);
  return c.text!.encode(t);
}
export function decode(c: Codec, input: string): Out {
  if (c.text) return { text: c.text.decode(input) };
  const b = c.bytes!.decode(input), t = textOf(b);
  return t === null ? { text: toHex(b).replace(/(..)/g, '$1 ').trim(), file: b } : { text: t };
}

// ---------- reading a token, and sums ----------
export interface Token { header: unknown; payload: unknown; /** The times in it, as dates. */ times: { name: string; at: Date }[]; signed: boolean }
/** What is written in a JSON Web Token (three parts with dots). It is only read: whether its signature is right cannot be known without the key. */
export function readToken(text: string): Token | null {
  const parts = text.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3 && parts.length !== 2) return null;
  try {
    const part = (p: string) => JSON.parse(textOf(fromBase64(p)) ?? 'x');
    const header = part(parts[0]), payload = part(parts[1]);
    if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') return null;
    const names: Record<string, string> = { iat: 'Made', nbf: 'Good from', exp: 'Good until' };
    const times = Object.entries(names).flatMap(([k, name]) => { const v = (payload as any)[k]; return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e11 ? [{ name, at: new Date(v * 1000) }] : []; });
    return { header, payload, times, signed: !!parts[2] };
  } catch { return null; }
}

export const SUMS = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'] as const;
/** The sums of a text or a file, as hex. MD5 and SHA-1 are for comparing with old lists only: they protect nothing any more. */
export function sums(input: string | Uint8Array): Record<(typeof SUMS)[number], string> {
  const b = typeof input === 'string' ? bytesOf(input) : input;
  return { MD5: toHex(md5(b)), 'SHA-1': toHex(sha1(b)), 'SHA-256': toHex(sha256(b)), 'SHA-512': toHex(sha512(b)) };
}
