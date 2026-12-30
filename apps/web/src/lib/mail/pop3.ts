// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, concat, dec, enc } from '../bytes';
import { Line, LineError, refusedWords, xoauth2, type Place, type Secret } from './line';
import { Refused } from './imap';

/**
 * POP3: one box of letters, no folders, no marks. A server lets one program in at a time and deletes only when that
 * program says goodbye, so a visit is short: sign in, do one thing, leave (`visit`).
 */
export interface Item { /** Its number in this visit. */ n: number; /** The name the server gives it for good. */ id: string; size: number }

/** With the head come the first lines of the body: the list shows its first words. */
const START_LINES = 40;
export class Pop3 {
  private constructor(private line: Line) {}

  private async ok(command?: string | Uint8Array): Promise<string> {
    if (command !== undefined) await this.line.write(typeof command === 'string' ? `${command}\r\n` : command);
    const l = dec.decode(await this.line.readLine());
    if (l.startsWith('+')) return l.replace(/^\+(OK)?\s*/, '');
    throw new Refused(l.replace(/^-ERR\s*/i, '') || 'The mail server refused.');
  }
  /** Lines up to the one with a single dot. */
  private async lines(each?: (have: number) => void): Promise<Uint8Array> {
    const parts: Uint8Array[] = [], end = enc.encode('\r\n');
    for (let have = 0; ;) {
      const l = await this.line.readLine(64 * 1024 * 1024);
      if (l.length === 1 && l[0] === 46) break;
      parts.push(l[0] === 46 ? l.subarray(1) : l, end);
      have += l.length + 2;
      if (have > 64 * 1024 * 1024) throw new LineError('This letter is too large to open here.');
      each?.(have);
    }
    return concat(...parts);
  }

  static async connect(place: Place, user: string, password: Secret): Promise<Pop3> {
    const line = await Line.open(place), me = new Pop3(line);
    try {
      try { await me.ok(); } catch (e) { if (e instanceof Refused) throw new Refused('The mail server did not greet as a POP3 server does.'); throw e; }
      if (place.security === 'starttls') { await me.ok('STLS'); await line.startTls(); }
      if (!line.encrypted) throw new LineError('The connection is not encrypted, so the password was not sent.', 'certificate');
      try {
        // In one piece each, and base64 where the server knows it, so that every sign of a password arrives as it is.
        await me.line.write('CAPA\r\n');
        const first = dec.decode(await me.line.readLine());
        const caps = first.startsWith('+') ? dec.decode(await me.lines()).toUpperCase() : '';
        if (typeof password !== 'string') { await me.ok('AUTH XOAUTH2'); await me.ok(xoauth2(user, password.bearer)); }
        else if (/^SASL\b.*\bPLAIN\b/m.test(caps)) await me.ok(`AUTH PLAIN ${b64(enc.encode(`\0${user}\0${password}`))}`);
        else { await me.ok(`USER ${user}`); await me.ok(`PASS ${password}`); }
      } catch (e) { if (e instanceof Refused) throw new Refused(refusedWords(password, e.message), true); throw e; }
      return me;
    } catch (e) { line.close(); throw e; }
  }

  /** Every letter in the box, oldest first. */
  async list(): Promise<Item[]> {
    await this.ok('LIST');
    const sizes = new Map<number, number>();
    for (const l of dec.decode(await this.lines()).split('\r\n')) { const m = /^(\d+) (\d+)/.exec(l); if (m) sizes.set(Number(m[1]), Number(m[2])); }
    const ids = new Map<number, string>();
    try { await this.ok('UIDL'); for (const l of dec.decode(await this.lines()).split('\r\n')) { const m = /^(\d+) (\S+)/.exec(l); if (m) ids.set(Number(m[1]), m[2]); } } catch (e) { if (!(e instanceof Refused)) throw e; }
    // A server without lasting names: number and size have to do, which holds as long as nothing is deleted elsewhere.
    return [...sizes].map(([n, size]) => ({ n, size, id: ids.get(n) ?? `n${n}-${size}` })).sort((a, b) => a.n - b.n);
  }
  /** The head of a letter. */
  async head(n: number): Promise<Uint8Array> { await this.ok(`TOP ${n} ${START_LINES}`); return this.lines(); }
  async letter(n: number, each?: (have: number) => void): Promise<Uint8Array> { await this.ok(`RETR ${n}`); return this.lines(each); }
  async erase(n: number): Promise<void> { await this.ok(`DELE ${n}`); }
  /** Goodbye: only now the server deletes what was marked. */
  async leave(): Promise<void> { try { await this.ok('QUIT'); } finally { this.line.close(); } }
  drop(): void { this.line.close(); }
}
