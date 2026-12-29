// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import init, { Tls } from '../mail/pkg/capetown_tls.js';
import wasmUrl from '../mail/pkg/capetown_tls_bg.wasm?url';
import { getToken } from '../api';
import { API_URL } from '../apiUrl';
import { unb64 } from '../bytes';
import type { Target, Wire } from './http';

/**
 * One connection of the Tester to a service. A page cannot open one itself, so GateCape's server passes the bytes on
 * (apps/server/src/tester.ts), as it does for Mail. The encryption (TLS) starts and ends here in the browser
 * (crates/tls-wasm) and the service's certificate is checked here, for the name that was asked: GateCape's server
 * sees neither the address behind the host name, nor a header, a token, a body or an answer. Nothing is ever sent
 * before the encryption stands. A certificate that browsers would not take ends the connection; only Git (LineKind.cert)
 * may go on with one, and only with the very one that the person has looked at and accepted for that server.
 */
let ready: Promise<unknown> | null = null;
const loadTls = () => (ready ??= init({ module_or_path: wasmUrl }).catch((e: unknown) => { ready = null; throw e; }));

const WHY: Record<string, string> = {
  unauthorized: 'GateCape did not open the line: this device is signed out or not approved yet. Sign in again and try once more.',
  admins: 'On this GateCape server the Tester is open only to its administrators, and this account is not one of them.',
  busy: 'Too many requests in a short time. Please wait a minute and try again.',
  day: 'This account has sent as many requests as GateCape passes on in a day. Tomorrow it works again.',
  places: 'This account has asked as many different services today as GateCape passes on in a day.',
  crowded: 'Too many requests go to this service through GateCape right now. Please try again in a minute.',
  address: 'This is not an address of a service.',
  port: 'GateCape connects only to port 443 and to ports from 1024 up.',
  name: 'There is no server with this name.',
  private: 'GateCape does not connect to this address. Only services that can be reached from the internet work here; those behind a VPN will follow.',
  own: 'This is the server that GateCape itself runs on. Only its administrators may send requests to it from here.',
  'not-yet': 'GateCape\u2019s server cannot open connections yet. Please try again in a few minutes.',
  unreachable: 'The service does not answer at this address and port.',
  much: 'This is more than one account can move through GateCape in a day.',
  quiet: 'The service sent nothing for half a minute, so the line was closed.',
  long: 'The answer took longer than a minute, so the line was closed.',
  large: 'This is more than GateCape passes on in one request.',
  off: 'This GateCape server has no Tester.',
};
/** `kind` 'certificate': the service could not show that it is the one that was asked for. */
export class LineError extends Error { constructor(message: string, public kind: 'line' | 'certificate' | 'closed' | 'stopped' = 'line') { super(message); } }

const FRAME = 32 * 1024, WAIT_MS = 30_000;
/** The tests play the services with an authority of their own. Only a development build reads it. */
const testRoot = (): Uint8Array | undefined => { try { const r = import.meta.env.DEV && localStorage.getItem('mail-test-root'); return r ? unb64(r) : undefined; } catch { return undefined; } };

/** Another tool's use of the same kind of line (the Calendar): its address at GateCape's server, and its own words where the Tester's do not fit. */
export interface LineKind { path: string; why?: Record<string, string>; /** How long the service may be silent, where the usual half minute is too short. */ wait?: number;
  /** Decides about the certificate, after the handshake and before a single byte is written. Null: go on. Else the words for why not. Without it only a certificate that browsers take will do. */
  cert?: (c: Shown) => string | null }
/** The certificate a service showed. `faults`: what is wrong with it (crates/tls-wasm); none if the authorities that browsers trust vouch for it. */
export interface Shown { /** SHA-256 of the certificate, in hex. */ print: string; trusted: boolean; faults: string[]; der: Uint8Array }
/** Opens an encrypted connection to a service. `stop` ends it at any moment. */
export async function openLine(t: Target, stop?: AbortSignal, kind: LineKind = { path: '/tester' }): Promise<Wire> {
  const why = (r: string): string | undefined => kind.why?.[r] ?? WHY[r];
  if (stop?.aborted) throw new LineError('Stopped.', 'stopped');
  if (isGuest()) throw needAccount('The connection goes from your device through GateCape to the other server, and that works with a free GateCape account.');
  await loadTls();
  const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}${kind.path}`);
  ws.binaryType = 'arraybuffer';
  let tls: Tls | null = null, error: LineError | null = null, ended = false, wake: (() => void) | null = null;
  const parts: Uint8Array[] = [];
  const fail = (e: LineError) => { if (error) return; error = e; try { ws.close(); } catch { /* gone */ } wake?.(); };
  const flush = () => { const out = tls!.take(); for (let i = 0; i < out.length; i += FRAME) ws.send(out.subarray(i, i + FRAME) as Uint8Array<ArrayBuffer>); };
  const onStop = () => fail(new LineError('Stopped.', 'stopped'));
  stop?.addEventListener('abort', onStop);
  const got = (b: Uint8Array) => {
    if (error || !tls) return;
    try { const plain = tls.feed(b); flush(); if (plain.length) parts.push(plain); } catch (e: any) {
      const m = String(e?.message ?? e);
      return fail(m.startsWith('certificate:')
        ? new LineError(`The certificate of ${t.host} was not accepted: ${m.slice(12).trim()} Nothing was sent to it.`, 'certificate')
        : new LineError(`The encrypted connection to ${t.host} failed (${m}).`));
    }
    wake?.();
  };
  const wait = async (until: () => boolean) => {
    while (!until() && !error && !ended) {
      let late: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((ok) => { wake = ok; late = setTimeout(() => { fail(new LineError('The service does not answer.')); ok(); }, tls && !tls.handshaking() ? kind.wait ?? WAIT_MS : WAIT_MS); });
      clearTimeout(late); wake = null;
    }
  };
  let opened = false;
  ws.onopen = () => ws.send(JSON.stringify({ token: getToken(), host: t.host, port: t.port }));
  ws.onmessage = (e) => { if (typeof e.data === 'string') { opened = true; wake?.(); } else got(new Uint8Array(e.data)); };
  ws.onclose = (e) => {
    // The service closing after its answer is the normal end of a request.
    if (e.reason === 'closed' && opened) { ended = true; wake?.(); return; }
    fail(new LineError(why(e.reason) ?? 'The connection to GateCape\u2019s server was lost.', why(e.reason) ? 'line' : 'closed'));
    ended = true;
  };
  try {
    await wait(() => opened);
    if (error) throw error;
    if (!opened) throw new LineError('The service does not answer at this address and port.');
    try { tls = kind.cert ? Tls.shown(t.host, testRoot()) : new Tls(t.host, testRoot()); } catch (e: any) { throw new LineError(String(e?.message ?? e)); }
    flush();
    await wait(() => !tls!.handshaking());
    if (error) throw error;
    if (tls.handshaking()) throw new LineError(`${t.host} closed the connection before the encryption stood. Is this an https service?`);
    if (kind.cert) {
      const print = tls.print(), no = print ? kind.cert({ print, trusted: tls.trusted(), faults: tls.faults().split(',').filter(Boolean), der: tls.cert() }) : `${t.host} showed no certificate.`;
      if (no) throw new LineError(no, 'certificate');
    }
  } catch (e) { stop?.removeEventListener('abort', onStop); try { ws.close(); } catch { /* gone */ } throw e; }
  return {
    async write(b) {
      if (error) throw error;
      for (let i = 0; i < b.length; i += 256 * 1024) { tls!.write(b.subarray(i, i + 256 * 1024)); flush(); }
    },
    async read() {
      await wait(() => parts.length > 0);
      if (parts.length) return parts.shift()!;
      if (error) throw error;
      return null;
    },
    close() {
      stop?.removeEventListener('abort', onStop);
      if (error || ended) return;
      error = new LineError('The connection was closed.', 'closed');
      try { if (ws.readyState === WebSocket.OPEN) { tls!.close(); flush(); } } catch { /* gone */ }
      try { ws.close(); } catch { /* gone */ }
      wake?.();
    },
  };
}
