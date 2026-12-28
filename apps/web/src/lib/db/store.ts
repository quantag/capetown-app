// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';

/**
 * What DB keeps (Apps, Tools): the person's connections to PostgreSQL databases, their saved statements, and the
 * certificates the databases have shown. It is in the same encrypted store as GateCape's own keys, and never on
 * GateCape's server. The connections, the statements and the certificates go to the person's other devices,
 * end-to-end encrypted as the Vault does (lib/tools/sync.ts).
 *
 * No password is kept here, on no device and in no form: a password is an entry of the Vault, and here is only the id
 * of that entry. The entry names the place it is for (vaultSite) inside the Vault's own encryption, and a password is
 * sent only where that place is the connection's own (keptFor): so nothing that another device says, and nothing that
 * is changed in this list, can point a password at another database.
 */
export interface Conn {
  id: string; name: string; host: string; port: number; user: string; database: string;
  /** Through an SSH tunnel: the id of the server in the SSH client (lib/ssh/store.ts). Then `host` is the database's address as that server sees it, such as 127.0.0.1. */
  ssh?: string;
  /** The id of the password's entry in the Vault. */
  vault?: string;
  /** Its version, for the other devices. */
  v?: number;
}
/** A statement the person kept, to load into the editor. It never runs by itself. */
export interface Kept { id: string; name: string; sql: string; v?: number }
export interface Book {
  conns: Conn[]; kept: Kept[];
  /** The certificate a database has shown, by place (placeId): the SHA-256 of it, in hex. */
  certs: Record<string, string>;
  /** Places inside a tunnel where the person agreed that the password goes without TLS. This device only. */
  plain?: Record<string, true>;
  /** Deleted connections and statements: id and version, so that another device does not bring them back. */
  gone?: Record<string, number>; goneKept?: Record<string, number>;
}

const NAME = 'db';
export const CONNS_MAX = 200, KEPT_MAX = 300, CERTS_MAX = 500, SQL_MAX = 100_000;
const empty = (): Book => ({ conns: [], kept: [], certs: {} });
export const loadBook = async (): Promise<Book> => ({ ...empty(), ...(await secureGet<Partial<Book>>(NAME)) });
const pubConn = (c: Conn) => ({ name: c.name, host: c.host, port: c.port, user: c.user, database: c.database, ...(c.ssh ? { ssh: c.ssh } : {}), ...(c.vault ? { vault: c.vault } : {}) });
const pubKept = (k: Kept) => ({ name: k.name, sql: k.sql });

let last: Promise<unknown> = Promise.resolve();
function alter(f: (b: Book) => boolean | void): Promise<Book> {
  let told = false;
  const run = async () => { const b = await loadBook(); told = f(b) === true; await secureSet(NAME, b); return b; };
  const next = last.then(() => (globalThis.navigator?.locks ? navigator.locks.request('gatecape-db', run) as Promise<Book> : run()));
  last = next.catch(() => {});
  return next.then((b) => { if (told) touched(); return b; });
}
/** Changes what is kept. One change after the other, also between two windows of the app. What the other devices should know gets its version here. */
export const change = (f: (b: Book) => void): Promise<Book> => alter((b) => {
  const was = structuredClone({ conns: b.conns, kept: b.kept, certs: b.certs });
  f(b);
  // A connection that leads elsewhere now is another place: the password's entry stays in the Vault, and is not named here any more.
  for (const c of b.conns) { const o = was.conns.find((x) => x.id === c.id); if (o && c.vault && c.vault === o.vault && vaultSite(o) !== vaultSite(c)) delete c.vault; }
  const used = new Set(b.conns.map(placeId));
  for (const p of Object.keys(b.certs)) if (!used.has(p)) delete b.certs[p];
  for (const p of Object.keys(b.plain ?? {})) if (!used.has(p)) delete b.plain![p];
  const c = stamp(was.conns, b.conns, (b.gone ??= {}), pubConn), k = stamp(was.kept, b.kept, (b.goneKept ??= {}), pubKept);
  return c || k || Object.entries(b.certs).some(([id, p]) => was.certs[id] !== p);
});

// ---------- what the other devices get ----------
const isHost = (x: unknown): x is string => text(x, 253, 1) && /^[a-z0-9_.:-]+$/i.test(x);
const isPort = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 65535;
const isPrint = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
/** Everything of the list that the other devices get. No password: only the id of its entry in the Vault. */
export async function dbItems(): Promise<ToolItem[]> {
  const b = await loadBook(), used = new Set(b.conns.map(placeId));
  return [...itemsOf('db.conn', b.conns, b.gone ?? {}, pubConn), ...itemsOf('db.kept', b.kept, b.goneKept ?? {}, pubKept),
    ...Object.entries(b.certs).filter(([id]) => used.has(id)).map(([id, print]) => ({ k: 'db.cert', id, v: 1, d: { print } }))];
}
/**
 * Takes what another device of mine says. The newest version of a connection or a statement wins. A certificate is
 * only ever added for a place that has none here; one that is known here is never replaced by what another device
 * says. Nothing that arrives is ever connected to or run by itself. True: something changed.
 */
export async function takeDb(items: ToolItem[]): Promise<boolean> {
  let changed = false;
  await alter((b) => {
    const conns = merge(b.conns, (b.gone ??= {}), items.filter((i) => i.k === 'db.conn'), CONNS_MAX, (id, d: any) => {
      if (!d || !text(d.name, 60) || !isHost(d.host) || !isPort(d.port) || !text(d.user, 100, 1) || !text(d.database, 100) || (d.ssh !== undefined && !isId(d.ssh)) || (d.vault !== undefined && !isId(d.vault))) return null;
      return { id, name: d.name, host: d.host.toLowerCase(), port: d.port, user: d.user, database: d.database, ...(d.ssh ? { ssh: d.ssh as string } : {}), ...(d.vault ? { vault: d.vault as string } : {}) };
    });
    b.conns = conns.list;
    const kept = merge(b.kept, (b.goneKept ??= {}), items.filter((i) => i.k === 'db.kept'), KEPT_MAX, (id, d: any) => (d && text(d.name, 80, 1) && typeof d.sql === 'string' && d.sql.length <= SQL_MAX ? { id, name: d.name, sql: d.sql } : null));
    b.kept = kept.list;
    const used = new Set(b.conns.map(placeId));
    let certs = false;
    for (const i of items) {
      if (i.k !== 'db.cert' || typeof i.id !== 'string' || !used.has(i.id) || b.certs[i.id] || !isPrint((i.d as any)?.print) || Object.keys(b.certs).length >= CERTS_MAX) continue;
      b.certs[i.id] = (i.d as { print: string }).print; certs = true;
    }
    for (const p of Object.keys(b.certs)) if (!used.has(p)) delete b.certs[p];
    for (const p of Object.keys(b.plain ?? {})) if (!used.has(p)) delete b.plain![p];
    changed = conns.changed || kept.changed || certs;
  });
  if (changed) arrived();
  return changed;
}

// ---------- places ----------
type Where = Pick<Conn, 'host' | 'port' | 'ssh'>;
/** Where a connection leads: the database's address and port, and the SSH server it is reached through. The same address behind another SSH server is another database. */
export const placeId = (c: Where) => `${c.host}:${c.port}${c.ssh ? `@${c.ssh}` : ''}`;
/** What a password's entry in the Vault says it is for. Each part is encoded, so that no user name can read as part of an address. */
export const vaultSite = (c: Where & Pick<Conn, 'user'>) => `postgres://${encodeURIComponent(c.user)}@${encodeURIComponent(c.host)}:${c.port}${c.ssh ? `/ssh/${encodeURIComponent(c.ssh)}` : ''}`;
/** Whether an entry of the Vault was kept for this user at this database. */
export const keptFor = (e: { kind?: string; user: string; site: string }, c: Where & Pick<Conn, 'user'>) => !!e.site && e.site === vaultSite(c) && e.user === c.user;
export const entryFor = (c: Conn, secret: string) => ({ kind: 'password' as const, name: `DB ${title(c)}`, user: c.user, site: vaultSite(c), note: `PostgreSQL database at ${c.host}:${c.port}${c.ssh ? ', through an SSH tunnel' : ''}`, secret });
export const title = (c: Pick<Conn, 'name' | 'user' | 'host' | 'database'>) => c.name || `${c.database || c.user}@${c.host}`;

/**
 * Reads what people paste: "postgres://user:password@host:5432/shop?sslmode=require", "host:5432/shop", or just a
 * name. A password in it is given apart, to be kept in the Vault or dropped, and never becomes part of the list.
 */
export function readAddress(t: string): { host: string; port?: number; user?: string; database?: string; password?: string } {
  const s = t.trim();
  const m = /^(?:postgres(?:ql)?:\/\/)?(?:([^:@/\s]*)(?::([^@/\s]*))?@)?(\[[^\]]+\]|[^:/?\s]+)(?::(\d+))?(?:\/([^?\s]*))?(?:\?\S*)?$/i.exec(s);
  if (!m) return { host: s.toLowerCase() };
  const d = (x: string | undefined) => { if (!x) return undefined; try { return decodeURIComponent(x); } catch { return x; } };
  const port = m[4] ? Number(m[4]) : undefined;
  return { host: m[3].replace(/^\[|\]$/g, '').toLowerCase(), ...(port && port <= 65535 ? { port } : {}), ...(d(m[1]) ? { user: d(m[1]) } : {}), ...(d(m[5]) ? { database: d(m[5]) } : {}), ...(d(m[2]) ? { password: d(m[2]) } : {}) };
}
