// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dec } from '../bytes';

/** How an IMAP server writes its answers and the names of folders. Nothing here touches a connection. */
export type Tok = string | Uint8Array | null | Tok[];
/** A quoted string, which may be the word NIL and still be a string. */
class Quoted extends String {}

/** Reads the answers of a server: atoms, strings, lists, and text of a given length that follows a line. */
export class Tokens {
  private stack: Tok[][] = [[]];
  /** Adds a line. Answers with the length of the text that follows it, or -1 when the answer is whole. */
  feed(line: string): number {
    for (let i = 0; i < line.length;) {
      const c = line[i], top = this.stack[this.stack.length - 1];
      if (c === ' ') { i++; continue; }
      if (c === '(') { const l: Tok[] = []; top.push(l); this.stack.push(l); i++; continue; }
      if (c === ')') { if (this.stack.length > 1) this.stack.pop(); i++; continue; }
      if (c === '"') {
        let s = ''; i++;
        while (i < line.length && line[i] !== '"') { if (line[i] === '\\') i++; s += line[i++] ?? ''; }
        i++; top.push(new Quoted(s) as unknown as string); continue;
      }
      if (c === '{') {
        const m = /^\{(\d+)\+?\}$/.exec(line.slice(i));
        if (m) return Number(m[1]);
      }
      let s = '', deep = 0;
      // BODY[HEADER.FIELDS (FROM TO)] is one word.
      while (i < line.length && (deep > 0 || !' ()'.includes(line[i]))) { if (line[i] === '[') deep++; else if (line[i] === ']') deep--; s += line[i++]; }
      top.push(s.toUpperCase() === 'NIL' ? null : s);
    }
    return -1;
  }
  text(b: Uint8Array): void { this.stack[this.stack.length - 1].push(b); }
  get all(): Tok[] { return this.stack[0]; }
}
export const str = (t: Tok | undefined): string => (t == null ? '' : t instanceof Uint8Array ? dec.decode(t) : Array.isArray(t) ? '' : String(t));

/** Folder names travel in a 7-bit form of their own (RFC 3501, 5.1.3). */
export function fromUtf7(s: string): string {
  return s.replace(/&([^-]*)-/g, (_m, x: string) => {
    if (!x) return '&';
    try { const b = atob(x.replace(/,/g, '/')); let out = ''; for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode((b.charCodeAt(i) << 8) | b.charCodeAt(i + 1)); return out; } catch { return _m; }
  });
}
export function toUtf7(s: string): string {
  return s.replace(/&/g, '&-').replace(/[^\x20-\x7e]+/g, (x) => {
    let b = ''; for (let i = 0; i < x.length; i++) b += String.fromCharCode(x.charCodeAt(i) >> 8, x.charCodeAt(i) & 255);
    return `&${btoa(b).replace(/=+$/, '').replace(/\//g, ',')}-`;
  });
}
