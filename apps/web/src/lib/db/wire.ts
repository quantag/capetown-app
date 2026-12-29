// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { hex, md5 } from './md5';

/**
 * PostgreSQL's protocol (version 3), spoken here in the browser, for DB in Apps, Tools. It runs over a pipe that is
 * already protected (line.ts): TLS that ends in this browser, or an SSH tunnel, or both. GateCape's server sees none of
 * it. This file imports nothing of the app, so the tests run it against a real database without a browser.
 *
 * Signing in (the audit's rules):
 *  - SCRAM-SHA-256 is taken when the database offers it. The password itself never leaves the device then, and the
 *    database's last word is checked: a wrong or missing signature means that something else than the right database
 *    answered, and it ends there.
 *  - md5 and a password in the clear are older ways. They are answered only because the pipe is protected; where the
 *    pipe is a tunnel with no TLS inside, a password in the clear goes out only after `plain()` has said yes.
 *  - Nothing else is answered (Kerberos, SSPI and the like).
 *
 * Everything a database sends (cells, names of columns, notices, errors) is data from outside. It is given on as text
 * and never run or read as anything else; how much of it is kept has caps (Caps), and a statement can be stopped.
 */
export interface Pipe {
  write(b: Uint8Array): void;
  /** The next bytes; null at the end. */
  read(): Promise<Uint8Array | null>;
  close(): void;
  /** Whether TLS stands on it. False only inside an SSH tunnel to a database that offers none. */
  tls: boolean;
}

/** What a database said went wrong, in its own fields. */
export class PgError extends Error {
  constructor(public fields: Record<string, string>) { super(fields.M ?? 'The database reported an error.'); }
  get code(): string { return this.fields.C ?? ''; }
  get detail(): string | undefined { return this.fields.D; }
  get hint(): string | undefined { return this.fields.H; }
  /** Where in the statement, counted in characters from 1. */
  get position(): number | undefined { const p = Number(this.fields.P); return Number.isInteger(p) && p > 0 ? p : undefined; }
}
/** The connection itself failed, or the sign-in could not be done. `kind` 'password': the database refused the password. */
export class DbError extends Error { constructor(message: string, public kind: 'line' | 'password' | 'sign-in' | 'closed' | 'stopped' = 'line') { super(message); } }

export interface Column { name: string; /** The type's number in pg_type. */ type: number; /** The table it comes from (pg_class), 0 if none. */ table: number; /** Its number in that table, 0 if none. */ attr: number }
export interface Result {
  columns: Column[];
  /** null is NULL. A cell longer than the cap is cut; `cut` counts such cells. */
  rows: (string | null)[][];
  /** The database's word at the end: "SELECT 12", "UPDATE 3", "CREATE TABLE". */
  tag: string;
  /** Rows that came and were not kept, over the cap. */
  dropped: number;
  cut: number;
}
export interface Answer { results: Result[]; notices: string[]; /** The statement was stopped here because the answer grew over the cap. */ over?: true; /** 'I' idle, 'T' inside a transaction, 'E' inside a failed one. */ state: string; error?: PgError; ms: number }
export interface Caps { rows: number; cell: number; bytes: number; /** The most signs kept of all rows together; rows after that are counted and not kept. */ held?: number }
export const CAPS: Caps = { rows: 1000, cell: 20_000, bytes: 64 * 1024 * 1024 };

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: false });
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const cat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const int32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n); return b; };
const int16 = (n: number) => { const b = new Uint8Array(2); new DataView(b.buffer).setInt16(0, n); return b; };
const cstr = (s: string) => cat(enc.encode(s), new Uint8Array(1));
/** A message: its letter, its length, its body. */
const msg = (type: string, ...body: Uint8Array[]) => { const b = cat(...body); return cat(enc.encode(type), int32(b.length + 4), b); };

// ---------- SCRAM-SHA-256 (RFC 5802, RFC 7677) ----------
const hmac = async (key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data));
/** The first message of the client, and what answers the server's. Apart from the line, so that the tests can check it against the RFC's example. */
/** PostgreSQL takes the user from the start of the connection and wants the name here empty; `name` is for the RFC's example. */
export function scram(password: string, nonce = b64(crypto.getRandomValues(new Uint8Array(18))), name = '') {
  const bare = `n=${name},r=${nonce}`;
  return {
    first: `n,,${bare}`,
    /** Gives the client's last message and the signature that the server's last message must carry. */
    async answer(serverFirst: string): Promise<{ final: string; server: string }> {
      const f = Object.fromEntries(serverFirst.split(',').map((p) => [p[0], p.slice(2)]));
      const iter = Number(f.i);
      if (!f.r || !f.r.startsWith(nonce) || f.r.length <= nonce.length || !f.s || !Number.isInteger(iter) || iter < 1 || iter > 10_000_000) throw new DbError('The database answered the sign-in in a way that is not right. Nothing more was sent.', 'sign-in');
      const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
      const salted = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(f.s) as Uint8Array<ArrayBuffer>, iterations: iter }, key, 256));
      const clientKey = await hmac(salted, enc.encode('Client Key')), stored = new Uint8Array(await crypto.subtle.digest('SHA-256', clientKey));
      const without = `c=biws,r=${f.r}`, all = enc.encode(`${bare},${serverFirst},${without}`);
      const sig = await hmac(stored, all), proof = clientKey.map((x, i) => x ^ sig[i]);
      const server = b64(await hmac(await hmac(salted, enc.encode('Server Key')), all));
      return { final: `${without},p=${b64(proof)}`, server };
    },
  };
}
/** PostgreSQL's old "md5" answer. */
export const md5Answer = (user: string, password: string, salt: Uint8Array): string => `md5${hex(md5(cat(enc.encode(hex(md5(enc.encode(password + user)))), salt)))}`;

// ---------- the connection ----------
export interface SignIn {
  user: string;
  database: string;
  /** Asked only when the database wants a password. Null: the person gave up. */
  password: () => Promise<string | null>;
  /** The database wants the password in the clear, and no TLS stands (a tunnel only). True: send it. */
  plain: () => Promise<boolean>;
}
interface Message { type: string; body: Uint8Array }

export class Session {
  private left: Uint8Array = new Uint8Array(0);
  private busy: Promise<unknown> = Promise.resolve();
  private over: DbError | null = null;
  /** What the database tells about itself: server_version, server_encoding, and so on. */
  params: Record<string, string> = {};
  /** The numbers that a request to stop a statement must carry. */
  backend: { pid: number; key: number } | null = null;
  /** How the sign-in was done, for the person who wants to know. */
  how = '';
  state = 'I';
  constructor(private pipe: Pipe) {}

  get ended(): boolean { return !!this.over; }
  close(): void {
    if (this.over) return;
    this.over = new DbError('The connection was closed.', 'closed');
    try { this.pipe.write(msg('X')); } catch { /* gone */ }
    this.pipe.close();
  }
  private dead(e: DbError): DbError { if (!this.over) { this.over = e; this.pipe.close(); } return this.over; }

  private async need(n: number): Promise<void> {
    while (this.left.length < n) {
      const more = await this.pipe.read().catch((e) => { throw this.dead(e instanceof DbError ? e : new DbError(String(e?.message ?? e))); });
      if (!more) throw this.dead(new DbError('The database closed the connection.', 'closed'));
      this.left = this.left.length ? cat(this.left, more) : more;
    }
  }
  private async next(): Promise<Message> {
    await this.need(5);
    const v = new DataView(this.left.buffer, this.left.byteOffset), len = v.getInt32(1), type = String.fromCharCode(this.left[0]);
    if (len < 4 || len > 0x3fffffff) throw this.dead(new DbError('What came is not PostgreSQL\u2019s protocol.'));
    await this.need(1 + len);
    const body = this.left.subarray(5, 1 + len);
    this.left = this.left.subarray(1 + len);
    return { type, body };
  }
  private static fields(b: Uint8Array): Record<string, string> {
    const f: Record<string, string> = {};
    for (let at = 0; at < b.length && b[at] !== 0;) { const k = String.fromCharCode(b[at]); let end = at + 1; while (end < b.length && b[end] !== 0) end++; f[k] = dec.decode(b.subarray(at + 1, end)); at = end + 1; }
    return f;
  }

  /** Signs in. After it the session takes statements. */
  async start(s: SignIn): Promise<void> {
    const pairs = { user: s.user, database: s.database || s.user, application_name: 'GateCape', client_encoding: 'UTF8' };
    const body = cat(int32(196608), ...Object.entries(pairs).flatMap(([k, v]) => [cstr(k), cstr(v)]), new Uint8Array(1));
    this.pipe.write(cat(int32(body.length + 4), body));
    let expect: string | null = null, proven = false, sasl = false;
    const password = async (): Promise<string> => { const p = await s.password(); if (p === null) { this.close(); throw new DbError('Not connected.', 'stopped'); } return p; };
    for (;;) {
      const m = await this.next();
      if (m.type === 'E') { const e = new PgError(Session.fields(m.body)); this.dead(new DbError(e.message)); throw /^28/.test(e.code) ? new DbError(e.message, 'password') : e; }
      if (m.type === 'N') continue;
      if (m.type === 'S') { const [k, v] = dec.decode(m.body).split('\0'); this.params[k] = v ?? ''; continue; }
      if (m.type === 'K') { const v = new DataView(m.body.buffer, m.body.byteOffset); this.backend = { pid: v.getInt32(0), key: v.getInt32(4) }; continue; }
      if (m.type === 'Z') { this.state = String.fromCharCode(m.body[0]); return; }
      if (m.type !== 'R') continue;
      const v = new DataView(m.body.buffer, m.body.byteOffset, m.body.byteLength), code = v.getInt32(0);
      if (code === 0) {
        // With SCRAM the database must have shown that it knows the password too, before it says "welcome".
        if (sasl && !proven) throw this.dead(new DbError('The database let this device in without showing that it is the right one. The connection was closed.', 'sign-in'));
        if (!this.how) this.how = 'no password asked';
      } else if (code === 3) {
        if (!this.pipe.tls && !(await s.plain())) { this.close(); throw new DbError('Not connected: the password was not sent.', 'stopped'); }
        this.pipe.write(msg('p', cstr(await password())));
        this.how = 'password';
      } else if (code === 5) {
        this.pipe.write(msg('p', cstr(md5Answer(s.user, await password(), m.body.subarray(4, 8)))));
        this.how = 'md5';
      } else if (code === 10) {
        const offered = dec.decode(m.body.subarray(4)).split('\0').filter(Boolean);
        if (!offered.includes('SCRAM-SHA-256')) throw this.dead(new DbError(`The database offers only ways of signing in that do not work here (${offered.join(', ').slice(0, 100)}).`, 'sign-in'));
        const sc = scram(await password());
        const first = enc.encode(sc.first);
        this.pipe.write(msg('p', cstr('SCRAM-SHA-256'), int32(first.length), first));
        sasl = true;
        const c = await this.next();
        if (c.type === 'E') { const e = new PgError(Session.fields(c.body)); this.dead(new DbError(e.message)); throw new DbError(e.message, 'password'); }
        if (c.type !== 'R' || new DataView(c.body.buffer, c.body.byteOffset).getInt32(0) !== 11) throw this.dead(new DbError('The database answered the sign-in in a way that is not right. Nothing more was sent.', 'sign-in'));
        let a;
        try { a = await sc.answer(dec.decode(c.body.subarray(4))); } catch (e) { throw this.dead(e instanceof DbError ? e : new DbError(String(e))); }
        expect = a.server;
        this.pipe.write(msg('p', enc.encode(a.final)));
        this.how = 'SCRAM-SHA-256';
      } else if (code === 12) {
        const f = Object.fromEntries(dec.decode(m.body.subarray(4)).split(',').map((p) => [p[0], p.slice(2)]));
        if (!expect || f.v !== expect) throw this.dead(new DbError('The database could not show that it knows the password too, so it may not be the right one. The connection was closed.', 'sign-in'));
        proven = true;
      } else {
        throw this.dead(new DbError('The database asks for a way of signing in that does not work here (Kerberos, SSPI or the like).', 'sign-in'));
      }
    }
  }

  /** One at a time: a statement waits for the one before it. */
  private turn<T>(f: () => Promise<T>): Promise<T> {
    const run = this.busy.then(() => { if (this.over) throw this.over; return f(); });
    this.busy = run.catch(() => {});
    return run;
  }
  /** The state once everything that was asked before is answered. While a statement runs, `state` is still that of the one before it. */
  async idle(): Promise<string> {
    for (;;) { const last = this.busy; await last; if (last === this.busy) { if (this.over) throw this.over; return this.state; } }
  }

  /**
   * Runs what was typed, as it is: one statement or several. Every result comes back, and an error of the database
   * comes back in `error` with what was done before it. `stop` is called once when the answer grows over the cap in
   * bytes: it should ask the database to stop the statement (line.ts opens a second connection for that).
   */
  run(sql: string, caps: Caps = CAPS, stop?: () => void): Promise<Answer> {
    return this.turn(async () => {
      this.pipe.write(msg('Q', cstr(sql)));
      return this.collect(caps, stop);
    });
  }

  /** One statement with values apart from its text ($1, $2 ...): for what the app itself asks, so that no name or value of a database can ever become part of a statement. */
  ask(sql: string, values: (string | null)[] = [], caps: Caps = CAPS): Promise<Answer> {
    return this.turn(async () => {
      const vals = values.map((v) => (v === null ? int32(-1) : (() => { const b = enc.encode(v); return cat(int32(b.length), b); })()));
      this.pipe.write(cat(
        msg('P', cstr(''), cstr(sql), int16(0)),
        msg('B', cstr(''), cstr(''), int16(0), int16(values.length), ...vals, int16(0)),
        msg('D', enc.encode('P'), cstr('')),
        msg('E', cstr(''), int32(0)),
        msg('S'),
      ));
      return this.collect(caps, undefined, true);
    });
  }
  /** As `ask`, for one result; an error of the database is thrown. */
  async rows(sql: string, values: (string | null)[] = [], caps: Caps = { ...CAPS, rows: 5000 }): Promise<Result> {
    const a = await this.ask(sql, values, caps);
    if (a.error) throw a.error;
    return a.results[0] ?? { columns: [], rows: [], tag: '', dropped: 0, cut: 0 };
  }

  private async collect(caps: Caps, stop?: () => void, apart = false): Promise<Answer> {
    const started = Date.now(), a: Answer = { results: [], notices: [], state: 'I', ms: 0 };
    let now: Result | null = null, bytes = 0, held = 0;
    for (;;) {
      const m = await this.next();
      bytes += m.body.length + 5;
      if (bytes > caps.bytes && !a.over) { a.over = true; stop?.(); }
      switch (m.type) {
        case 'T': {
          const v = new DataView(m.body.buffer, m.body.byteOffset, m.body.byteLength), n = v.getInt16(0), columns: Column[] = [];
          for (let i = 0, at = 2; i < n; i++) { let end = at; while (m.body[end] !== 0) end++; columns.push({ name: dec.decode(m.body.subarray(at, end)), table: v.getInt32(end + 1), attr: v.getInt16(end + 5), type: v.getInt32(end + 7) }); at = end + 19; }
          now = { columns, rows: [], tag: '', dropped: 0, cut: 0 };
          break;
        }
        case 'D': {
          if (!now) now = { columns: [], rows: [], tag: '', dropped: 0, cut: 0 };
          if (now.rows.length >= caps.rows || a.over || held > (caps.held ?? Infinity)) { now.dropped++; break; }
          const v = new DataView(m.body.buffer, m.body.byteOffset, m.body.byteLength), n = v.getInt16(0), row: (string | null)[] = [];
          for (let i = 0, at = 2; i < n; i++) {
            const len = v.getInt32(at); at += 4;
            if (len < 0) { row.push(null); continue; }
            // A cell is cut by bytes before it is read as text, so that one huge cell costs no more than the cap.
            const keep = Math.min(len, caps.cell * 4);
            let t = dec.decode(m.body.subarray(at, at + keep));
            if (t.length > caps.cell || keep < len) { t = t.slice(0, caps.cell); now.cut++; }
            row.push(t); held += t.length; at += len;
          }
          now.rows.push(row);
          break;
        }
        case 'C': { const tag = dec.decode(m.body.subarray(0, Math.max(0, m.body.length - 1))); if (now) { now.tag = tag; a.results.push(now); } else a.results.push({ columns: [], rows: [], tag, dropped: 0, cut: 0 }); now = null; break; }
        case 'I': a.results.push({ columns: [], rows: [], tag: '', dropped: 0, cut: 0 }); now = null; break;
        case 'E': a.error = new PgError(Session.fields(m.body)); if (now) { a.results.push(now); now = null; } break;
        case 'N': { const f = Session.fields(m.body); if (a.notices.length < 200) a.notices.push(`${f.S ?? 'NOTICE'}: ${(f.M ?? '').slice(0, 2000)}`); break; }
        case 'S': { const [k, v] = dec.decode(m.body).split('\0'); this.params[k] = v ?? ''; break; }
        // COPY ... FROM STDIN: there is nothing to send from here, so the database is told that it failed.
        // (With values apart, the end mark that went out before was dropped by the database while it waited: once more.)
        case 'G': this.pipe.write(cat(msg('f', cstr('COPY FROM STDIN is not offered by this client')), ...(apart ? [msg('S')] : []))); break;
        // COPY ... TO STDOUT: what comes is counted and not kept.
        case 'H': case 'W': now = now ?? { columns: [], rows: [], tag: '', dropped: 0, cut: 0 }; break;
        case 'd': if (now) now.dropped++; break;
        case 'Z': this.state = a.state = String.fromCharCode(m.body[0]); a.ms = Date.now() - started; return a;
        default: break; // '1' '2' 'n' 'c' 's' 'A' and the like: nothing to keep
      }
    }
  }
}

/** The 16 bytes that ask a database to stop what a session is doing. They go over a connection of their own. */
export const cancelRequest = (b: { pid: number; key: number }): Uint8Array => cat(int32(16), int32(80877102), int32(b.pid), int32(b.key));
/** The request for encryption, the first bytes of every connection of this client. */
export const SSL_REQUEST = new Uint8Array([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);

/** A name of a table or column inside a statement. */
export const ident = (name: string): string => `"${name.replace(/"/g, '""')}"`;

/** What kind of value a column holds, by the number of its type, for how a cell is shown. Unknown numbers are text. */
export function kindOf(type: number): 'number' | 'bool' | 'time' | 'json' | 'bytes' | 'text' {
  if ([20, 21, 23, 26, 700, 701, 790, 1700].includes(type)) return 'number';
  if (type === 16) return 'bool';
  if ([1082, 1083, 1114, 1184, 1186, 1266].includes(type)) return 'time';
  if (type === 114 || type === 3802) return 'json';
  if (type === 17) return 'bytes';
  return 'text';
}
