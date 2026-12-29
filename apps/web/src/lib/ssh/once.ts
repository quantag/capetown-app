// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Connection, type Host } from './client';
import { hostId, keptBefore, loadBook, vaultNeed, vaultSite } from './store';
import { VaultClosed, vaultTogether } from '../vault/apps';
import { tunnelOf, vpnNeed } from '../vpn/keys';

/**
 * One command on a server of the SSH client, from another tool (the Monitor's look inside, the commands of Projects):
 * its saved server, its checked key, its password or key from the Vault. Only on the person's press, never by itself.
 * Such a tool has no window to ask questions in, so it goes on only where nothing needs to be asked: the server's key
 * must be the one that was checked in the SSH client (an unknown or changed key stops it, before any password is
 * read), and the password or key must be in the Vault, which asks for itself, or be a key that is kept without a
 * check. Everything else is said in words, with where to go. `who` and `what` are for those words.
 */
export function onServer(sshId: string, command: string, o: { who: string; what: string; can: string; max?: number }, say: (text: string) => void): { done: Promise<{ status?: number; out: string }>; stop: () => void } {
  let line: Connection | null = null, stopped = false;
  const { who } = o, Who = who[0].toUpperCase() + who.slice(1);
  const done = (async () => {
    const book = await loadBook(), server = book.servers.find((s) => s.id === sshId);
    if (!server) throw new Error('This server is not in the SSH client any more. Add it there again, and choose it here.');
    const known = book.hosts[hostId(server)];
    if (!known) throw new Error(`Connect to this server in the SSH client once and check its key there. After that ${who} can ${o.can}.`);
    let why = '';
    // Behind a VPN its keys and the server's are two entries: one question for both.
    const vault = vaultTogether(server.via ? [await vpnNeed(server.via), vaultNeed(server, book.keys)] : [], `${o.what} ${server.name || server.host} through its VPN`);
    const host: Host = {
      say: (t) => { if (!stopped) say(t); },
      newKey: async () => { why = 'The server shows another key than the one you checked. Nothing was sent to it. Open it in the SSH client to see what changed.'; return false; },
      ask: async (q) => { why = `The server asks for something to be typed (${q.title}). ${Who} signs in only with a password or a key from the Vault: keep it there in the SSH client.`; return null; },
      keepPassword: async () => {},
      fromSafe: async () => { why = `The password or key of this server is kept on this device only, behind its own check. Move it to the Vault in the SSH client, and ${who} can use it.`; return 'closed'; },
      forget: () => {},
      fromVault: (id, what) => vault.read(id, what, (e) => (e.kind === 'password' && keptBefore(e, server) ? vaultSite(server) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) { why = `The Vault was not opened, so ${who} did not sign in.`; return 'closed' as const; } throw e; }),
      data: async () => {},
      size: () => ({ cols: 80, rows: 24 }),
      // Signed in: what was read of the Vault for it is not held any longer.
      open: () => vault.end(),
    };
    if (stopped) throw new Error('Stopped.');
    // A server behind a VPN: through the tunnel of its profile, as the SSH client goes. The press that started this is what lets the Vault ask.
    line = new Connection(server, book.keys.find((k) => k.id === server.keyId), known, host, server.via ? (what) => tunnelOf(server.via!, what, vault.read) : undefined);
    return await line.once(command, o.max).catch((e: Error) => { throw new Error(stopped ? 'Stopped.' : why || e.message); }).finally(() => vault.end());
  })();
  return { done, stop: () => { stopped = true; line?.close(); } };
}
