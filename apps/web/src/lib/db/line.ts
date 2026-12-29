// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import init, { Tls } from '../mail/pkg/capetown_tls.js';
import wasmUrl from '../mail/pkg/capetown_tls_bg.wasm?url';
import { getToken } from '../api';
import { API_URL } from '../apiUrl';
import { unb64 } from '../bytes';
import { Connection, GaveUp, type Host } from '../ssh/client';
import { hostId, keptBefore, loadBook as loadSsh, vaultSite as sshSite } from '../ssh/store';
import { VaultClosed, vaultRead } from '../vault/apps';
import { readCert, type CertSays } from './cert';
import { DbError, SSL_REQUEST, cancelRequest, type Pipe } from './wire';

/**
 * The two ways DB reaches a database (wire.ts speaks over what this gives).
 *
 * Directly: a page cannot open a connection itself, so GateCape's server passes the bytes on (apps/server/src/pg.ts).
 * The encryption (TLS) begins and ends here in the browser (crates/tls-wasm): the first bytes are PostgreSQL's request
 * for it, and the server passes nothing else before it stands. A database that offers none is not reached this way.
 *
 * Through an SSH tunnel: over a server saved in the SSH client, exactly as the code editor reaches files. The server's
 * key must be the one that was checked there, its password or key comes from the Vault, and no question is asked from
 * here. The SSH server connects onwards to the database ("ssh -L"); GateCape's SSH line carries it, and sees SSH.
 * Inside the tunnel TLS is taken when the database offers it, and done without when it says no.
 *
 * Certificates: databases seldom have one that browsers trust (their own authority, or signed by themselves). So a
 * certificate is treated as the SSH client treats a server's key (`judge`): one that the browsers' authorities vouch
 * for needs no question; any other is shown to the person the first time and kept, and one that differs from the kept
 * one ends the connection, with no way to go on from the question. Nothing of a sign-in is sent before that is settled.
 */
let ready: Promise<unknown> | null = null;
const loadTls = () => (ready ??= init({ module_or_path: wasmUrl }).catch((e: unknown) => { ready = null; throw e; }));

const WHY: Record<string, string> = {
  unauthorized: 'GateCape did not open the line: this device is signed out or not approved yet. Sign in again and try once more.',
  admins: 'On this GateCape server DB is open only to its administrators, and this account is not one of them.',
  busy: 'Too many connections in a short time or at once. Please wait a minute and try again.',
  day: 'This account has opened as many connections as GateCape passes on in a day. Tomorrow it works again.',
  places: 'This account has connected to as many different databases today as GateCape passes on in a day.',
  crowded: 'Too many connections go to this database through GateCape right now. Please try again later.',
  address: 'This is not an address of a database on the internet. A database that is only reachable from its own server works through an SSH tunnel: choose the server under "Connect through".',
  port: 'GateCape connects to databases only at ports from 1024 up (PostgreSQL\u2019s own is 5432).',
  name: 'There is no server with this name.',
  private: 'GateCape does not connect to this address: it is not one on the internet. A database inside a private network works through an SSH tunnel: choose a server under "Connect through".',
  own: 'This is the server that GateCape itself runs on. Only its administrators may connect to it from here.',
  'not-yet': 'GateCape\u2019s server cannot open connections yet. Please try again in a few minutes.',
  unreachable: 'Nothing answers at this address and port. The database may listen only on its own server (then use an SSH tunnel), or a firewall may stand in between.',
  'no-tls': 'This database does not offer an encrypted connection (ssl is off there), and GateCape passes on nothing that is not encrypted. Turn ssl on at the database, or connect through an SSH tunnel.',
  'not-db': 'Something answers at this port, but not as a PostgreSQL database does.',
  much: 'This is more than one account can move through GateCape in a day.',
  quiet: 'Nothing moved for ten minutes, so the line was closed.',
  long: 'The connection was open for twelve hours, which is as long as GateCape keeps one. Please connect again.',
  protocol: 'The line was closed because something came through it that does not belong there.',
};

/** Bytes that came, waiting to be read. */
class Feed {
  private q: Uint8Array[] = [];
  private wake: (() => void) | null = null;
  private done: Error | null | undefined;
  push(b: Uint8Array): void { if (this.done === undefined) { this.q.push(b); this.wake?.(); } }
  /** The end. With an error, the next read throws it once what came before has been read. */
  end(e: Error | null = null): void { if (this.done === undefined) { this.done = e; this.wake?.(); } }
  get ended(): boolean { return this.done !== undefined; }
  async read(): Promise<Uint8Array | null> {
    for (;;) {
      if (this.q.length) return this.q.shift()!;
      if (this.done !== undefined) { if (this.done) throw this.done; return null; }
      await new Promise<void>((ok) => { this.wake = ok; });
      this.wake = null;
    }
  }
}
/** A connection before TLS: bytes out, bytes in. */
interface Raw { write: (b: Uint8Array) => void; read: () => Promise<Uint8Array | null>; close: () => void }

/** What a database showed as its certificate. */
export interface Shown { /** SHA-256 of the certificate, in hex. */ print: string; /** The authorities that browsers trust vouch for it, for this name. */ trusted: boolean; says: CertSays | null; host: string }
/** Null: go on. Else the words for why not; the connection ends and nothing was sent. */
export type Judge = (c: Shown) => Promise<string | null>;

/** The tests play databases with an authority of their own. Only a development build reads it. */
const testRoot = (): Uint8Array | undefined => { try { const r = import.meta.env.DEV && localStorage.getItem('mail-test-root'); return r ? unb64(r) : undefined; } catch { return undefined; } };
const FRAME = 32 * 1024;

/** TLS over a connection. The certificate is judged before this returns, so before anything of a sign-in is written. */
async function secured(raw: Raw, host: string, judge: Judge): Promise<Pipe & { info: string; print: string }> {
  await loadTls();
  let tls: Tls;
  try { tls = Tls.shown(host, testRoot()); } catch (e: any) { raw.close(); throw new DbError(String(e?.message ?? e)); }
  const flush = () => { const out = tls.take(); for (let i = 0; i < out.length; i += FRAME) raw.write(out.subarray(i, i + FRAME)); };
  const failed = (e: any) => new DbError(e instanceof DbError ? e.message : `The encrypted connection to ${host} failed (${String(e?.message ?? e)}).`, e instanceof DbError ? e.kind : 'line');
  const early: Uint8Array[] = [];
  try {
    flush();
    while (tls.handshaking()) {
      const b = await raw.read();
      if (!b) throw new DbError(`${host} closed the connection before the encryption stood.`);
      const plain = tls.feed(b); flush();
      if (plain.length) early.push(plain);
    }
    const der = tls.cert(), print = tls.print();
    if (!print) throw new DbError('The database showed no certificate.');
    const no = await judge({ print, trusted: tls.trusted(), says: readCert(der), host });
    if (no) throw new DbError(no, 'stopped');
  } catch (e) { raw.close(); throw failed(e); }
  let closed = false;
  return {
    tls: true, info: tls.info(), print: tls.print(),
    write(b) { if (closed) return; for (let i = 0; i < b.length; i += 256 * 1024) { tls.write(b.subarray(i, i + 256 * 1024)); flush(); } },
    async read() {
      for (;;) {
        if (early.length) return early.shift()!;
        const b = await raw.read();
        if (!b) return null;
        let plain: Uint8Array;
        try { plain = tls.feed(b); flush(); } catch (e) { raw.close(); throw failed(e); }
        if (plain.length) return plain;
      }
    },
    close() { if (closed) return; closed = true; try { tls.close(); flush(); } catch { /* gone */ } raw.close(); },
  };
}

/** The line through GateCape's server, up to the point where the database has said yes to encryption. */
function directRaw(host: string, port: number): Promise<Raw> {
  return new Promise((done, fail) => {
    const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/pg`), feed = new Feed();
    ws.binaryType = 'arraybuffer';
    let settled = false;
    const raw: Raw = {
      write: (b) => { if (ws.readyState === WebSocket.OPEN) ws.send(b as Uint8Array<ArrayBuffer>); },
      read: () => feed.read(),
      close: () => { feed.end(new DbError('The connection was closed.', 'closed')); try { ws.close(); } catch { /* gone */ } },
    };
    ws.onopen = () => ws.send(JSON.stringify({ token: getToken(), host, port }));
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return feed.push(new Uint8Array(e.data));
      let t = ''; try { t = JSON.parse(e.data).t; } catch { /* not ours */ }
      if (t === 'open') ws.send(SSL_REQUEST);
      else if (t === 'tls' && !settled) { settled = true; done(raw); }
    };
    ws.onclose = (e) => {
      const why = WHY[e.reason], err = new DbError(why ?? (e.reason === 'closed' ? 'The database closed the connection.' : 'The connection to GateCape\u2019s server was lost.'), why ? 'line' : 'closed');
      feed.end(err);
      if (!settled) { settled = true; fail(err); }
    };
  });
}

export interface Way {
  pipe: Pipe;
  /** "TLSv1_3 TLS13_AES_256_GCM_SHA384", "SSH tunnel", or both. */
  info: string;
  /** Asks the database to stop what the session with these numbers is doing. Over a connection of its own. */
  stop: (backend: { pid: number; key: number }) => Promise<void>;
  /** Called when the way ends by itself (the tunnel's server hung up). */
  ended: Promise<void>;
}

/** Directly, through GateCape's line. */
export async function direct(host: string, port: number, judge: Judge): Promise<Way> {
  const pipe = await secured(await directRaw(host, port), host, judge);
  return {
    pipe, info: pipe.info, ended: new Promise(() => {}),
    async stop(backend) {
      // The same database again: only the very certificate of the session is taken, and nobody is asked.
      const p = await secured(await directRaw(host, port), host, async (c) => (c.print === pipe.print ? null : 'The database showed another certificate.'));
      p.write(cancelRequest(backend));
      setTimeout(() => p.close(), 1500);
    },
  };
}

/**
 * Through a server of the SSH client. `host` and `port` are the database's as that server sees them. `inside` judges
 * the database's certificate if it offers TLS inside the tunnel.
 */
export async function tunnel(sshId: string, host: string, port: number, inside: Judge, say: (text: string) => void = () => {}, read: typeof vaultRead = vaultRead): Promise<Way> {
  const book = await loadSsh(), server = book.servers.find((s) => s.id === sshId);
  if (!server) throw new DbError('The SSH server of this connection is not in the SSH client any more. Choose another one in the connection\u2019s settings.');
  if (server.via) throw new DbError('This SSH server is reached through a VPN profile. Tunnels through such servers are not built yet.');
  const known = book.hosts[hostId(server)];
  if (!known) throw new DbError('Connect to this server in the SSH client once and check its key there. After that DB can go through it.');
  let why = '';
  const h: Host = {
    say,
    newKey: async () => { why = 'The SSH server shows another key than the one you checked. Nothing was sent to it. Open it in the SSH client to see what changed.'; return false; },
    ask: async (q) => { why = `The SSH server asks for something to be typed (${q.title}). DB signs in to it only with a password or a key from the Vault: keep it there in the SSH client.`; return null; },
    keepPassword: async () => {},
    fromSafe: async () => { why = 'The password or key of the SSH server is kept on this device only, behind its own check. Move it to the Vault in the SSH client, and DB can use it.'; return 'closed'; },
    forget: () => {},
    fromVault: (id, what) => read(id, what, (e) => (e.kind === 'password' && keptBefore(e, server) ? sshSite(server) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) { why = 'The Vault was not opened, so DB did not sign in to the SSH server.'; return 'closed' as const; } throw e; }),
    data: async () => {},
    size: () => ({ cols: 80, rows: 24 }),
    open: () => {},
  };
  const conn = new Connection(server, book.keys.find((k) => k.id === server.keyId), known, h);
  const feed = new Feed();
  let over: () => void = () => {};
  const ended = new Promise<void>((ok) => { over = ok; });
  const opened = await new Promise<{ raw: Raw; knock: (b: Uint8Array) => Promise<void> }>((done, fail) => {
    let settled = false;
    conn.forward(host, port, (send, knock) => {
      settled = true;
      done({ raw: { write: send, read: () => feed.read(), close: () => { feed.end(new DbError('The connection was closed.', 'closed')); conn.close(); } }, knock });
      return (b) => feed.push(b);
    }).then(() => { feed.end(); if (!settled) fail(new DbError(why || 'The SSH server closed the connection.')); },
      (e: Error) => { const err = new DbError(e instanceof GaveUp ? why || 'Not connected.' : why || e.message, e instanceof GaveUp && !why ? 'stopped' : 'line'); feed.end(err); if (!settled) fail(err); })
      .finally(() => over());
  });
  const { raw, knock } = opened;
  say('Asking the database…');
  // PostgreSQL's request for encryption, here too. 'S': TLS inside the tunnel. 'N': the tunnel alone carries it.
  let first: Uint8Array | null;
  try { raw.write(SSL_REQUEST); first = await raw.read(); } catch (e) { raw.close(); throw e; }
  if (!first || first.length !== 1 || (first[0] !== 0x53 && first[0] !== 0x4e)) { raw.close(); throw new DbError(first ? `Something answers at ${host}:${port} behind the SSH server, but not as a PostgreSQL database does.` : `The SSH server reached ${host}:${port}, and that closed at once. Is it the database's address and port, as the server sees them?`); }
  const stop = (backend: { pid: number; key: number }) => knock(cancelRequest(backend));
  if (first[0] === 0x4e) return { pipe: { tls: false, write: raw.write, read: raw.read, close: raw.close }, info: 'SSH tunnel, no TLS inside', stop, ended };
  const pipe = await secured(raw, host, inside);
  return { pipe, info: `SSH tunnel, ${pipe.info} inside`, stop, ended };
}
