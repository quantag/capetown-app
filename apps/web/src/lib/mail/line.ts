// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import init, { Tls } from './pkg/capetown_tls.js';
import wasmUrl from './pkg/capetown_tls_bg.wasm?url';
import { getToken } from '../api';
import { API_URL } from '../apiUrl';
import { enc, unb64 } from '../bytes';

/**
 * One connection of the Mail tool to a mail server. A page cannot open one itself, so GateCape's server passes the bytes
 * on (apps/server/src/mail.ts). The encryption to the mail server (TLS) starts and ends here in the browser
 * (crates/tls-wasm), and the mail server's certificate is checked here: GateCape's server sees neither the password
 * nor the letters. Nothing but the request to start TLS is ever sent before it has started.
 */
let ready: Promise<unknown> | null = null;
const loadTls = () => (ready ??= init({ module_or_path: wasmUrl }).catch((e: unknown) => { ready = null; throw e; }));

/** 'tls': encrypted from the first byte. 'starttls': the mail server greets first and is then asked to encrypt. */
export type Security = 'tls' | 'starttls';
/**
 * What signs in at a mail server: a password, or a token that the provider's own sign-in gave for a short time
 * (OAuth; oauth.ts). A token goes as XOAUTH2.
 */
export type Secret = string | { bearer: string };
/** What XOAUTH2 sends: the user and the token, base64. */
export const xoauth2 = (user: string, token: string): string => btoa(`user=${user}\x01auth=Bearer ${token}\x01\x01`);
const SIGNED_OUT = 'The mail server did not accept the sign-in of your provider. Sign in there again.';
/** The words for a refused sign-in. */
export const refusedWords = (secret: Secret, said: string, sending = false): string =>
  (typeof secret === 'string' ? `${sending ? 'The server for sending' : 'The mail server'} did not accept the user name and password. It said: ${said}` : SIGNED_OUT);
export interface Place { host: string; port: number; security: Security }

const WHY: Record<string, string> = {
  unauthorized: 'GateCape did not open the line: this device is signed out or not approved yet. Sign in again and try once more.',
  admins: 'On this GateCape server Mail is open only to its administrators, and this account is not one of them.',
  busy: 'Too many connections in a short time. Please wait a minute and try again.',
  address: 'This is not an address of a mail server.',
  port: 'GateCape connects only to the ports of mail programs: 993 or 143 (IMAP), 995 or 110 (POP3), 465 or 587 (sending).',
  name: 'There is no server with this name.',
  private: 'GateCape does not connect to this address. Only mail servers that can be reached from the internet work here.',
  own: 'This is the server that GateCape itself runs on. Only its administrators may connect to it from here.',
  'not-yet': 'GateCape\u2019s server cannot open connections yet. Please try again in a few minutes.',
  unreachable: 'The mail server does not answer at this address and port.',
  much: 'This is more than one account can move through GateCape in a day.',
  quiet: 'Nothing came for five minutes, so the line was closed.',
  long: 'Sending took longer than five minutes, so the line was closed. The letter may not have been sent.',
  large: 'This letter is larger than GateCape passes on for sending.',
};
/** `kind` 'certificate': the mail server could not show that it is the one that was asked for. */
export class LineError extends Error { constructor(message: string, public kind: 'line' | 'certificate' | 'closed' = 'line') { super(message); } }

const FRAME = 32 * 1024, WAIT_MS = 60_000, HIGH = 1024 * 1024;
/** The tests play the mail servers with an authority of their own. Only a development build reads it. */
const testRoot = (): Uint8Array | undefined => { try { const r = import.meta.env.DEV && localStorage.getItem('mail-test-root'); return r ? unb64(r) : undefined; } catch { return undefined; } };

export class Line {
  private tls: Tls | null = null;
  private parts: Uint8Array[] = [];
  private wake: (() => void) | null = null;
  private error: LineError | null = null;
  private shaken: (() => void) | null = null;
  /** Called when the line ends by itself. */
  onEnd: ((e: LineError) => void) | null = null;

  private constructor(private ws: WebSocket, readonly place: Place) {}

  /** Opens the line; with 'tls' the encryption is up when this is done. */
  static async open(place: Place): Promise<Line> {
    if (isGuest()) throw needAccount('Mail goes from your device through GateCape to your mail server, and that works with a free GateCape account.');
    await loadTls();
    const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/mail`);
    ws.binaryType = 'arraybuffer';
    const line = new Line(ws, place);
    await new Promise<void>((done, fail) => {
      ws.onopen = () => ws.send(JSON.stringify({ token: getToken(), host: place.host, port: place.port }));
      ws.onmessage = (e) => { if (typeof e.data === 'string') done(); else line.got(new Uint8Array(e.data)); };
      ws.onclose = (e) => { const x = new LineError(WHY[e.reason] ?? 'The connection to the mail server was lost.', e.reason in WHY ? 'line' : 'closed'); line.fail(x); fail(x); };
    });
    ws.onmessage = (e) => { if (typeof e.data !== 'string') line.got(new Uint8Array(e.data)); };
    if (place.security === 'tls') await line.startTls();
    return line;
  }

  get encrypted(): boolean { return !!this.tls && !this.tls.handshaking(); }

  /** Starts TLS and checks the certificate for the name of the server. */
  async startTls(): Promise<void> {
    if (this.tls) return;
    if (this.parts.length) throw new LineError('The mail server sent something before the encryption began. That is not safe, so the connection was closed.', 'certificate');
    try { this.tls = new Tls(this.place.host, testRoot()); } catch (e: any) { throw new LineError(String(e?.message ?? e)); }
    const done = new Promise<void>((ok) => { this.shaken = ok; });
    this.flush();
    await this.within(done);
    if (this.error) throw this.error;
  }

  private got(b: Uint8Array): void {
    if (this.error) return;
    if (!this.tls) { this.parts.push(b); this.wake?.(); return; }
    try {
      const plain = this.tls.feed(b);
      this.flush();
      if (plain.length) this.parts.push(plain);
    } catch (e: any) {
      const m = String(e?.message ?? e);
      return this.fail(m.startsWith('certificate:')
        ? new LineError(`The certificate of ${this.place.host} was not accepted: ${m.slice(12).trim()} Nothing was sent to it.`, 'certificate')
        : new LineError(`The encrypted connection to ${this.place.host} failed (${m}).`));
    }
    if (this.shaken && !this.tls.handshaking()) { this.shaken(); this.shaken = null; }
    this.wake?.();
  }

  private fail(e: LineError): void {
    if (this.error) return;
    this.error = e;
    this.shaken?.(); this.wake?.();
    try { this.ws.close(); } catch { /* gone */ }
    this.onEnd?.(e);
  }

  private flush(): void {
    const out = this.tls!.take();
    for (let i = 0; i < out.length; i += FRAME) this.ws.send(out.subarray(i, i + FRAME) as Uint8Array<ArrayBuffer>);
  }

  private async within<T>(p: Promise<T>): Promise<T> {
    let late: ReturnType<typeof setTimeout> | undefined;
    const no = new Promise<never>((_, fail) => { late = setTimeout(() => { const e = new LineError('The mail server does not answer.'); this.fail(e); fail(e); }, WAIT_MS); });
    try { return await Promise.race([p, no]); } finally { clearTimeout(late); }
  }

  /** Before TLS only one whole command at a time may be written: GateCape's server passes nothing else. */
  async write(data: string | Uint8Array): Promise<void> {
    if (this.error) throw this.error;
    const b = typeof data === 'string' ? enc.encode(data) : data;
    if (!this.tls) { this.ws.send(b as Uint8Array<ArrayBuffer>); return; }
    // In pieces, so that a large letter does not lie in memory three times, and the line keeps up.
    for (let i = 0; i < b.length; i += 256 * 1024) {
      this.tls.write(b.subarray(i, i + 256 * 1024));
      this.flush();
      while (this.ws.bufferedAmount > HIGH && !this.error) await new Promise((r) => setTimeout(r, 30));
      if (this.error) throw this.error;
    }
  }

  private async more(): Promise<void> {
    if (this.error) throw this.error;
    await this.within(new Promise<void>((ok) => { this.wake = ok; }));
    this.wake = null;
    if (this.error && !this.parts.length) throw this.error;
  }

  /** One line, without its end. */
  async readLine(max = 1024 * 1024): Promise<Uint8Array> {
    for (;;) {
      for (let i = 0, n = 0; i < this.parts.length; n += this.parts[i++].length) {
        const at = this.parts[i].indexOf(10);
        if (at >= 0) { const all = await this.readBytes(n + at + 1); return all.subarray(0, all.length - (all[all.length - 2] === 13 ? 2 : 1)); }
        if (n > max) throw new LineError('The mail server sent something that is no answer.');
      }
      await this.more();
    }
  }

  async readBytes(n: number, each?: (have: number) => void): Promise<Uint8Array> {
    const out = new Uint8Array(n);
    for (let have = 0; have < n;) {
      const p = this.parts[0];
      if (!p) { await this.more(); continue; }
      const take = Math.min(p.length, n - have);
      out.set(p.subarray(0, take), have);
      have += take;
      if (take === p.length) this.parts.shift(); else this.parts[0] = p.subarray(take);
      each?.(have);
    }
    return out;
  }

  close(): void {
    if (this.error) return;
    this.error = new LineError('The connection was closed.', 'closed');
    try { if (this.tls && this.ws.readyState === WebSocket.OPEN) { this.tls.close(); this.flush(); } } catch { /* gone */ }
    try { this.ws.close(); } catch { /* gone */ }
    this.wake?.();
  }
}
