// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Connection, GaveUp, type Host } from '../ssh/client';
import { hostId, keptBefore, loadBook, title, vaultSite, type Server } from '../ssh/store';
import { Sftp, SftpError, joined, nameOf, parentOf, rawOf, showOf, type Attrs, type Entry } from '../ssh/sftp';
import { VaultClosed, vaultRead } from '../vault/apps';
import { OPEN_BYTES, type Remote } from './store';

/**
 * Files on the person's own servers, for the code editor: through the SSH client's saved server, its checked key and
 * its password or key from the Vault, as the Monitor's look inside. Only in the messenger, never on the public pages.
 *
 * Like the Monitor it has no window to ask questions in, so it goes on only where nothing needs asking: the server's
 * key must be the one that was checked in the SSH client (an unknown or changed key stops it before any password is
 * read), and the password or key must be in the Vault, which asks for itself. Everything else is said in words.
 *
 * One line per server, used again by the next file, closed after four minutes with nothing asked. To GateCape's
 * relay it is a connection like a terminal's, with the same limits. All file work is SFTP (lib/ssh/sftp.ts); there is
 * no way from here to run a command.
 */
const IDLE_MS = 240_000;
export { showOf, parentOf, joined, nameOf, type Entry };
export const servers = async (): Promise<{ id: string; title: string; ready: boolean }[]> => { const b = await loadBook(); return b.servers.map((s) => ({ id: s.id, title: title(s), ready: !!b.hosts[hostId(s)] })); };

/** Where a saved server leads: the user, the address, the port, and the VPN profile it goes through. */
const placeOf = (s: Server) => `${s.user}@${hostId(s)}`;

export interface Line { sftp: Sftp; server: Server; /** user@host, to show. */ title: string; /** user@host:port, to compare. */ at: string; /** The folder the server starts in. */ home: string; /** The user id of the signed-in user, where the server tells it. */ me?: number; close: () => void }
const lines = new Map<string, Promise<Line>>();

/** The line to a server: the one that is open, or a new one. `say` gets the steps of connecting. */
export function lineTo(sshId: string, say: (text: string) => void = () => {}): Promise<Line> {
  const had = lines.get(sshId);
  if (had) return had.then((l) => (l.sftp.ended ? fresh(sshId, say) : l), () => fresh(sshId, say));
  return fresh(sshId, say);
}
function fresh(sshId: string, say: (text: string) => void): Promise<Line> {
  const p = connect(sshId, say);
  lines.set(sshId, p);
  p.catch(() => { if (lines.get(sshId) === p) lines.delete(sshId); });
  return p;
}
/** Closes every line: the code editor was closed. */
export function closeLines(): void { for (const p of lines.values()) void p.then((l) => l.close(), () => {}); lines.clear(); }

async function connect(sshId: string, say: (text: string) => void): Promise<Line> {
  const book = await loadBook(), server = book.servers.find((s) => s.id === sshId);
  if (!server) throw new Error('This server is not in the SSH client any more. Add it there again.');
  const known = book.hosts[hostId(server)];
  if (!known) throw new Error('Connect to this server in the SSH client once and check its key there. After that the code editor can open its files.');
  let why = '';
  const host: Host = {
    say,
    newKey: async () => { why = 'The server shows another key than the one you checked. Nothing was sent to it. Open it in the SSH client to see what changed.'; return false; },
    ask: async (q) => { why = `The server asks for something to be typed (${q.title}). The code editor signs in only with a password or a key from the Vault: keep it there in the SSH client.`; return null; },
    keepPassword: async () => {},
    fromSafe: async () => { why = 'The password or key of this server is kept on this device only, behind its own check. Move it to the Vault in the SSH client, and the code editor can use it.'; return 'closed'; },
    forget: () => {},
    fromVault: (id, what) => vaultRead(id, what, (e) => (e.kind === 'password' && keptBefore(e, server) ? vaultSite(server) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) { why = 'The Vault was not opened, so the code editor did not sign in.'; return 'closed' as const; } throw e; }),
    data: async () => {},
    size: () => ({ cols: 80, rows: 24 }),
    open: () => {},
  };
  const conn = new Connection(server, book.keys.find((k) => k.id === server.keyId), known, host);
  return new Promise<Line>((done, fail) => {
    let sftp: Sftp | null = null, idle: ReturnType<typeof setTimeout> | undefined, settled = false;
    const close = () => { clearTimeout(idle); sftp?.end(); conn.close(); };
    const run = conn.subsystem('sftp', (send) => {
      const s = (sftp = new Sftp((b) => send(b)));
      s.onUse = () => { clearTimeout(idle); idle = setTimeout(close, IDLE_MS); };
      void (async () => {
        await s.init();
        const home = await s.realpath('.');
        const me = (await s.stat(home).catch(() => ({} as Attrs))).uid;
        settled = true;
        done({ sftp: s, server, title: `${server.user}@${server.host}`, at: placeOf(server), home, me, close });
      })().catch((e) => { settled = true; close(); fail(e); });
      return (b) => s.feed(b);
    });
    run.then(() => { sftp?.end(); if (!settled) fail(new Error(why || 'The server closed the connection before any file could be asked for. It may not offer SFTP.')); },
      (e: Error) => { sftp?.end(new SftpError(why || e.message)); if (!settled) fail(new Error(e instanceof GaveUp ? why || 'Not connected.' : why || e.message)); })
      .finally(() => clearTimeout(idle));
  });
}

const sha = async (b: Uint8Array<ArrayBuffer>): Promise<string> => rawOf(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).split('').map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

/** Reads a text file of a server. `path` may be a link: what comes back names the real file. */
export async function readRemote(line: Line, path: string): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> {
  const real = await line.sftp.realpath(path);
  let got;
  try { got = await line.sftp.read(real, OPEN_BYTES); } catch (e: any) { throw new Error(e.message === 'too large' ? `"${showOf(nameOf(real))}" is too large: files up to 4 MB can be opened.` : e.message); }
  return { remote: { server: line.server.id, title: line.title, at: line.at, path: real, hash: await sha(got.bytes) }, bytes: got.bytes };
}

/**
 * Writes a file back. 'changed': the file on the server is not the one that was opened any more (somebody else, or a
 * program, wrote it); nothing was written, and `force` writes over it all the same. How it writes, and why two ways,
 * is told at Sftp.writeBack.
 */
export async function writeRemote(remote: Remote, data: Uint8Array<ArrayBuffer>, force: boolean, say: (text: string) => void = () => {}): Promise<{ remote: Remote; how: 'renamed' | 'inplace' } | 'changed'> {
  // The saved server may have been changed since the file was opened (another address, port or user under the same
  // entry, also from another device): the file goes back only to where it came from. Asked before anything is sent,
  // and again of the line that is used.
  const entry = (await loadBook()).servers.find((x) => x.id === remote.server);
  const moved = (now: string) => new Error(`This file was opened from ${showOf(remote.title)}, and that server's entry in the SSH client leads to ${showOf(now)} now. Nothing was written. Open the file again from the server you mean.`);
  if (entry && placeOf(entry) !== remote.at) throw moved(placeOf(entry));
  const line = await lineTo(remote.server, say);
  if (line.at !== remote.at) throw moved(line.at);
  say('Saving…');
  // The link may point elsewhere by now: the file that is written is the one that was opened, or nothing.
  const real = await line.sftp.realpath(remote.path);
  if (real !== remote.path) throw new Error('This path leads to another file now than when it was opened. Open it again from the server.');
  let now;
  try { now = await line.sftp.read(real, OPEN_BYTES * 4); } catch (e: any) { throw new Error(e.message === 'too large' ? 'The file on the server has grown very large since it was opened, so it was not written over.' : e.message); }
  if (!force && (await sha(now.bytes)) !== remote.hash) return 'changed';
  const listed = (await line.sftp.list(parentOf(real)).catch(() => null))?.entries.find((e) => e.raw === nameOf(real));
  const r = await line.sftp.writeBack(real, data, { bytes: now.bytes, attrs: now.attrs, links: listed?.links, extra: listed?.extra }, line.me);
  return { remote: { ...remote, hash: await sha(data) }, how: r.how };
}
