// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isLocked, onLock } from '../applock';
import { Connection, GaveUp, type Answer, type Host, type Question } from '../ssh/client';
import { change, hostId, keptBefore, loadBook, passwordEntry, title, vaultNeed, vaultSite, type HostKey, type Server } from '../ssh/store';
import { Sftp, SftpError, joined, nameOf, parentOf, rawOf, showOf, type Attrs, type Entry } from '../ssh/sftp';
import { VaultClosed, endLease, vaultKeep, vaultTogether } from '../vault/apps';
import { tunnelOf, vpnNeed } from '../vpn/keys';
import { OPEN_BYTES, type Remote } from './store';

/**
 * Files on the person's own servers, for the code editor and FM: through the SSH client's saved server, its checked key and
 * its password or key from the Vault, as the Monitor's look inside. Only in the messenger, never on the public pages.
 *
 * Like the Monitor the code editor has no window to ask questions in, so there it goes on only where nothing needs
 * asking: the server's key must be the one that was checked in the SSH client (an unknown or changed key stops it
 * before any password is read), and the password or key must be in the Vault, which asks for itself. Everything else is
 * said in words. FM gives `asks` (ui/FmServer.tsx): the server's key is shown and confirmed there, and a password typed.
 * Neither way keeps a password or a key anywhere but in the Vault, and after a lock of GateCape nothing is asked any more.
 *
 * One line per server, used again by the next file, closed after four minutes with nothing asked. To GateCape's
 * relay it is a connection like a terminal's, with the same limits. All file work is SFTP (lib/ssh/sftp.ts); there is
 * no way from here to run a command.
 */
const IDLE_MS = 240_000;
/** The person's PC (../pc/files.ts) stands beside the servers under this id. It has no entry in the SSH client. */
const PC = 'pc', PC_AT = 'root@pc';
/** The windows a caller has for the questions of a connection. */
export interface Asks {
  /** The server's key is new, or another one than before (`was`). Answers whether to go on. */
  newKey: (s: Server, now: HostKey, was?: HostKey) => Promise<boolean>;
  ask: (q: Question) => Promise<Answer | null>;
  /** Said when something could not be kept. */
  note: (text: string) => void;
  /** Whether the window is still there: with nobody to see it, nothing is asked. */
  live: () => boolean;
  /** How long a line stays with nothing asked. */
  idle: number;
}
let locks = 0;
onLock(() => { if (isLocked()) locks++; });
export { showOf, parentOf, joined, nameOf, type Entry };
export const servers = async (): Promise<{ id: string; title: string; ready: boolean }[]> => { const b = await loadBook(); return b.servers.map((s) => ({ id: s.id, title: title(s), ready: !!b.hosts[hostId(s)] })); };

/** Where a saved server leads: the user, the address, the port, and the VPN profile it goes through. */
const placeOf = (s: Server) => `${s.user}@${hostId(s)}`;

export interface Line { sftp: Sftp; server: Server; /** user@host, to show. */ title: string; /** user@host:port, to compare. */ at: string; /** The folder the server starts in. */ home: string; /** The user id of the signed-in user, where the server tells it. */ me?: number; /** The key it showed: two entries with the same one lead to the same machine. */ print: string; /** Done when the line is gone, for whatever reason. */ over: Promise<void>; close: () => void }
const lines = new Map<string, Promise<Line>>();

/** The line to a server: the one that is open, or a new one. `say` gets the steps of connecting. */
export function lineTo(sshId: string, say: (text: string) => void = () => {}, asks?: Asks): Promise<Line> {
  const had = lines.get(sshId), was = locks, again = () => (locks === was ? fresh(sshId, say, asks) : Promise.reject(new VaultClosed()));
  if (had) return had.then((l) => (l.sftp.ended ? again() : l), again);
  return fresh(sshId, say, asks);
}
function fresh(sshId: string, say: (text: string) => void, asks?: Asks): Promise<Line> {
  const p = connect(sshId, say, asks);
  lines.set(sshId, p);
  p.catch(() => { if (lines.get(sshId) === p) lines.delete(sshId); });
  return p;
}
/** Closes every line: the code editor or FM was closed. */
export function closeLines(): void { for (const p of lines.values()) void p.then((l) => l.close(), () => {}); lines.clear(); }

async function connect(sshId: string, say: (text: string) => void, asks?: Asks): Promise<Line> {
  const was = locks, shut = () => locks !== was || isLocked() || (!!asks && !asks.live());
  if (sshId === PC) {
    if (shut()) throw new VaultClosed();
    const l = await (await import('../pc/files')).pcLine(say, asks?.idle ?? IDLE_MS);
    if (shut()) { l.close(); throw new VaultClosed(); }
    return { ...l, server: { id: PC, name: 'PC', host: PC, port: 22, user: 'root', auth: 'password' }, title: 'PC', at: PC_AT, me: 0, print: PC_AT };
  }
  const book = await loadBook(), server = book.servers.find((s) => s.id === sshId);
  if (!server) throw new Error('This server is not in the SSH client any more. Add it there again.');
  const known = book.hosts[hostId(server)];
  let print = known?.print ?? '';
  if (!known && !asks) throw new Error('Connect to this server in the SSH client once and check its key there. After that the code editor can open its files.');
  let why = '';
  // Behind a VPN its keys and the server's are two entries of the Vault: one question for both, as in the SSH client.
  const vault = vaultTogether(server.via ? [await vpnNeed(server.via), known ? vaultNeed(server, book.keys) : {}] : [], `To connect to ${title(server)} through its VPN`);
  const host: Host = {
    say,
    newKey: async (now) => {
      if (asks) {
        if (shut() || !(await asks.newKey(server, now, known)) || shut()) return false;
        await change((b) => { b.hosts[hostId(server)] = now; });
        print = now.print;
        return true;
      }
      why = 'The server shows another key than the one you checked. Nothing was sent to it. Open it in the SSH client to see what changed.'; return false;
    },
    ask: async (q) => { if (asks) { const a = shut() ? null : await asks.ask(q); return shut() ? null : a; } why = `The server asks for something to be typed (${q.title}). The code editor signs in only with a password or a key from the Vault: keep it there in the SSH client.`; return null; },
    keepPassword: async (password, where, from) => {
      if (!asks || where !== 'vault' || shut()) return;
      try {
        const [id] = await vaultKeep([{ ...passwordEntry(server, password), from }], `To keep the password of ${title(server)}`);
        await change((b) => { const s = b.servers.find((x) => x.id === server.id); if (!s || s.auth !== 'password' || hostId(s) !== hostId(server) || s.user !== server.user) return; delete s.password; delete s.sealed; delete s.came; s.vault = id; });
      } catch (e) { asks.note(e instanceof VaultClosed ? 'The password was not kept: the Vault was not opened.' : 'The password could not be kept.'); }
    },
    // Kept on this device alone, from before there was a Vault: a password can be typed, and goes into the Vault then.
    fromSafe: async (what) => { if (asks && what === 'password') return 'type'; why = 'The password or key of this server is kept on this device only, behind its own check. Move it to the Vault in the SSH client, and it can be used here.'; return 'closed'; },
    forget: () => {},
    fromVault: async (id, what) => (shut() ? 'closed' as const : vault.read(id, what, (e) => (e.kind === 'password' && keptBefore(e, server) ? vaultSite(server) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) { if (!asks) why = 'The Vault was not opened, so the code editor did not sign in.'; return 'closed' as const; } throw e; })),
    data: async () => {},
    size: () => ({ cols: 80, rows: 24 }),
    open: () => { vault.end(); endLease(); },
  };
  const conn = new Connection(server, book.keys.find((k) => k.id === server.keyId), known, host, server.via ? (tell) => tunnelOf(server.via!, tell, async (...a) => { if (shut()) throw new VaultClosed(); return vault.read(...a); }) : undefined);
  let gone = () => {};
  const over = new Promise<void>((ok) => { gone = ok; });
  return new Promise<Line>((done, fail) => {
    let sftp: Sftp | null = null, idle: ReturnType<typeof setTimeout> | undefined, settled = false;
    const close = () => { clearTimeout(idle); sftp?.end(); conn.close(); };
    const run = conn.subsystem('sftp', (send) => {
      const s = (sftp = new Sftp((b) => send(b)));
      s.onUse = () => { clearTimeout(idle); idle = setTimeout(close, asks?.idle ?? IDLE_MS); };
      void (async () => {
        await s.init();
        const home = await s.realpath('.');
        const me = (await s.stat(home).catch(() => ({} as Attrs))).uid;
        settled = true;
        // GateCape was locked while it connected: a line that nobody sees is not kept.
        if (shut()) { close(); fail(new VaultClosed()); return; }
        done({ sftp: s, server, title: `${server.user}@${server.host}`, at: placeOf(server), home, me, print, over, close });
      })().catch((e) => { settled = true; close(); fail(e); });
      return (b) => s.feed(b);
    });
    run.then(() => { sftp?.end(); if (!settled) fail(new Error(why || 'The server closed the connection before any file could be asked for. It may not offer SFTP.')); },
      (e: Error) => { sftp?.end(new SftpError(why || e.message)); if (!settled) fail(e instanceof GaveUp && asks && !why ? new VaultClosed() : new Error(e instanceof GaveUp ? why || 'Not connected.' : why || e.message)); })
      .finally(() => { clearTimeout(idle); vault.end(); if (asks) endLease(); gone(); });
  });
}

const sha = async (b: Uint8Array<ArrayBuffer>): Promise<string> => rawOf(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).split('').map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

/** What a file that was just written there is, for the next save. `path` is its real path. */
export const remoteAt = async (line: Line, path: string, data: Uint8Array<ArrayBuffer>): Promise<Remote> => ({ server: line.server.id, title: line.title, at: line.at, path, hash: await sha(data) });

/** Reads a text file of a server. `path` may be a link: what comes back names the real file. */
export async function readRemote(line: Line, path: string): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> {
  const real = await line.sftp.realpath(path);
  let got;
  try { got = await line.sftp.read(real, OPEN_BYTES); } catch (e: any) { throw new Error(e.message === 'too large' ? `"${showOf(nameOf(real))}" is too large: files up to 4 MB can be opened.` : e.message); }
  return { remote: { server: line.server.id, title: line.title, at: line.at, path: real, hash: await sha(got.bytes) }, bytes: got.bytes };
}

/**
 * The line for something that belongs to one server. The saved server may have been changed since (another address,
 * port or user under the same entry, also from another device): a text goes only to where it was opened or begun. Asked
 * before anything is sent, and again of the line that is used.
 */
export async function lineBack(to: { server: string; at: string; title: string }, what: string, say: (text: string) => void, asks?: Asks): Promise<Line> {
  const entry = (await loadBook()).servers.find((x) => x.id === to.server);
  const moved = (now: string) => new Error(`This ${what} ${showOf(to.title)}, and that server's entry in the SSH client leads to ${showOf(now)} now. Nothing was written. Open the ${what.split(' ')[0]} again from the server you mean.`);
  if (entry && placeOf(entry) !== to.at) throw moved(placeOf(entry));
  const line = await lineTo(to.server, say, asks);
  if (line.at !== to.at) throw moved(line.at);
  return line;
}

/**
 * Writes a file back. 'changed': the file on the server is not the one that was opened any more (somebody else, or a
 * program, wrote it); nothing was written, and `force` writes over it all the same. How it writes, and why two ways,
 * is told at Sftp.writeBack.
 */
export async function writeRemote(remote: Remote, data: Uint8Array<ArrayBuffer>, force: boolean, say: (text: string) => void = () => {}, asks?: Asks): Promise<{ remote: Remote; how: 'renamed' | 'inplace' } | 'changed'> {
  const line = await lineBack(remote, 'file was opened from', say, asks);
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
