// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deserialize, serialize } from 'node:v8';

/**
 * What this device keeps: one folder of the person's own (mode 0700) with
 *   store.db   an SQLite file. Every value in it is sealed with AES-256-GCM; only the names of the values, the ids of
 *              messages and chats, and sizes can be seen.
 *   key        the key for that. As it is, or itself sealed with a passphrase (`capetown passphrase`).
 * With no passphrase whoever can read both files can read the chats, exactly as with an SSH key that has none.
 *
 * Only one process may use the store: two that go on from the same MLS state would use the same message keys twice.
 * SQLite's exclusive lock sees to it, and the system lets go of it when a process ends, however it ends.
 */
export const dataDir = (): string =>
  resolve(process.env.CAPETOWN_DIR || join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'capetown'));

export class StoreBusy extends Error { constructor() { super('GateCape is already running with this account.'); } }
export class NeedsPassphrase extends Error { constructor() { super('This account is locked with a passphrase.'); } }

interface KeyFile { v: 1; raw?: string; salt?: string; iv?: string; ct?: string }
const SCRYPT = { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

function seal(key: Buffer, data: Uint8Array, aad: string): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
}
function unseal(key: Buffer, box: Uint8Array, aad: string): Buffer {
  const b = Buffer.from(box.buffer, box.byteOffset, box.byteLength);
  if (b.length < 28) throw new Error('a damaged entry in the store');
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)).setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(b.length - 16));
  return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]);
}

/** Written next to the old file first, so a crash leaves one of the two whole. */
function writePrivate(file: string, text: string) {
  const tmp = `${file}.${process.pid}.new`;
  const fd = openSync(tmp, 'wx', 0o600);
  try { writeSync(fd, text); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
}

export type Table = 'kv' | 'secure' | 'local';

export class Store {
  private constructor(readonly dir: string, private db: DatabaseSync, private key: Buffer) {}

  static exists(dir = dataDir()): boolean { return existsSync(join(dir, 'store.db')) && existsSync(join(dir, 'key')); }
  static locked(dir = dataDir()): boolean {
    try { return !(JSON.parse(readFileSync(join(dir, 'key'), 'utf8')) as KeyFile).raw; } catch { return false; }
  }

  static open(dir = dataDir(), passphrase?: string): Store {
    const fresh = !!mkdirSync(dir, { recursive: true, mode: 0o700 }), mac = process.platform === 'darwin';
    // A copy that comes back from Time Machine would go on from an old MLS state, and use message keys twice.
    if (fresh && mac) spawnSync('/usr/bin/tmutil', ['addexclusion', dir], { stdio: 'ignore', timeout: 5000 });
    const st = lstatSync(dir);
    if (!st.isDirectory()) throw new Error(`${dir} is not a folder.`);
    if (process.getuid && st.uid !== process.getuid()) throw new Error(`${dir} belongs to another user.`);
    if (st.mode & 0o077) chmodSync(dir, 0o700);
    const db = new DatabaseSync(join(dir, 'store.db'), { timeout: 0 });
    try {
      // On a Mac a plain fsync leaves the data in the drive's own cache, which a power cut empties.
      if (mac) db.exec('PRAGMA fullfsync=ON; PRAGMA checkpoint_fullfsync=ON;');
      // Exclusive before anything else is read. FULL: what was used up for a sent message must not come back after a power cut.
      db.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; BEGIN IMMEDIATE; COMMIT;');
    } catch (e) {
      db.close();
      if (/locked|busy/i.test(String(e))) throw new StoreBusy();
      throw e;
    }
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS kv (name TEXT PRIMARY KEY, box BLOB NOT NULL) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS secure (name TEXT PRIMARY KEY, box BLOB NOT NULL) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS local (name TEXT PRIMARY KEY, box BLOB NOT NULL) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, conv TEXT NOT NULL, box BLOB NOT NULL) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS messages_conv ON messages (conv);`);
      return new Store(dir, db, Store.readKey(dir, passphrase));
    } catch (e) { db.close(); throw e; }
  }

  private static readKey(dir: string, passphrase?: string): Buffer {
    const file = join(dir, 'key');
    if (!existsSync(file)) {
      const raw = randomBytes(32);
      writePrivate(file, JSON.stringify({ v: 1, raw: raw.toString('base64') } satisfies KeyFile));
      return raw;
    }
    if (lstatSync(file).mode & 0o077) chmodSync(file, 0o600);
    const k = JSON.parse(readFileSync(file, 'utf8')) as KeyFile;
    if (k.v !== 1) throw new Error('The store was made by a newer GateCape. Update this one.');
    if (k.raw) return Buffer.from(k.raw, 'base64');
    if (passphrase === undefined) throw new NeedsPassphrase();
    try { return unseal(scryptSync(passphrase, Buffer.from(k.salt!, 'base64'), 32, SCRYPT), Buffer.from(k.ct!, 'base64'), 'capetown-key'); }
    catch { throw new Error('Wrong passphrase.'); }
  }

  /** Locks the key with a passphrase, or with '' keeps it as it is. The stored chats need no rewriting. */
  setPassphrase(passphrase: string) {
    let k: KeyFile;
    if (passphrase) {
      const salt = randomBytes(16);
      k = { v: 1, salt: salt.toString('base64'), ct: seal(scryptSync(passphrase, salt, 32, SCRYPT), this.key, 'capetown-key').toString('base64') };
    } else k = { v: 1, raw: this.key.toString('base64') };
    writePrivate(join(this.dir, 'key'), JSON.stringify(k));
  }

  getBytes(t: Table, name: string): Buffer | undefined {
    const r = this.db.prepare(`SELECT box FROM ${t} WHERE name=?`).get(name) as { box: Uint8Array } | undefined;
    return r && unseal(this.key, r.box, `${t}:${name}`);
  }
  setBytes(t: Table, name: string, data: Uint8Array) {
    this.db.prepare(`INSERT INTO ${t} (name, box) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET box=excluded.box`).run(name, seal(this.key, data, `${t}:${name}`));
  }
  get<T>(t: Table, name: string): T | undefined { const b = this.getBytes(t, name); return b && (deserialize(b) as T); }
  set(t: Table, name: string, v: unknown) { this.setBytes(t, name, serialize(v)); }
  delete(t: Table, name: string) { this.db.prepare(`DELETE FROM ${t} WHERE name=?`).run(name); }
  names(t: Table): string[] { return (this.db.prepare(`SELECT name FROM ${t}`).all() as { name: string }[]).map((r) => r.name); }

  putMessage(m: { id: string; conv: string }) {
    this.db.prepare('INSERT INTO messages (id, conv, box) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET conv=excluded.conv, box=excluded.box')
      .run(m.id, m.conv, seal(this.key, serialize(m), `msg:${m.id}`));
  }
  private read<T>(r: { id: string; box: Uint8Array }): T { return deserialize(unseal(this.key, r.box, `msg:${r.id}`)) as T; }
  getMessage<T>(id: string): T | undefined {
    const r = this.db.prepare('SELECT id, box FROM messages WHERE id=?').get(id) as { id: string; box: Uint8Array } | undefined;
    return r && this.read<T>(r);
  }
  messageIds(): string[] { return (this.db.prepare('SELECT id FROM messages').all() as { id: string }[]).map((r) => r.id); }
  deleteMessage(id: string) { this.db.prepare('DELETE FROM messages WHERE id=?').run(id); }
  listMessages<T>(conv: string): T[] {
    const out: T[] = [];
    for (const r of this.db.prepare('SELECT id, box FROM messages WHERE conv=?').all(conv) as { id: string; box: Uint8Array }[]) {
      try { out.push(this.read<T>(r)); } catch (e) { console.warn('unreadable local message', r.id, e); }
    }
    return out;
  }

  /** Signed out, or removed from the account: nothing of it stays, and what is stored next gets a new key. */
  wipe() {
    this.db.exec('BEGIN; DELETE FROM kv; DELETE FROM secure; DELETE FROM local; DELETE FROM messages; COMMIT; PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);');
    rmSync(join(this.dir, 'key'), { force: true });
    this.key = Store.readKey(this.dir);
  }
  close() { this.db.close(); }
}

let current: Store | null = null;
export const useStore = (s: Store) => { current = s; };
export function store(): Store {
  if (!current) throw new Error('the store is not open');
  return current;
}
