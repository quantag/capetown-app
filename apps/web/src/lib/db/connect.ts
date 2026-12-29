// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { loadBook as loadSsh, vaultNeed } from '../ssh/store';
import { VaultClosed, endLease, vaultExists, vaultKeep, vaultTogether, type OneOpening } from '../vault/apps';
import { direct, tunnel, type Shown, type Way } from './line';
import { change, entryFor, keptFor, loadBook, placeId, title, type Conn } from './store';
import { DbError, Session } from './wire';

/**
 * Connecting to one database: the way there (line.ts), the certificate, the password, the sign-in (wire.ts). The
 * window (ui/Db.tsx) only answers the questions.
 *
 * The password is read from the Vault right before it is used and kept nowhere after that; a database that is opened
 * again asks the Vault again. An entry is sent only if it names this very user and place itself (keptFor), whatever
 * the list of connections says, and whoever wrote the entry's id into it (another device may have).
 */
export interface Typed { password: string; /** Keep it in the Vault after the database took it. */ keep: boolean; /** The password was chosen from this entry of the Vault. */ from?: string }
export interface Ui {
  say: (text: string) => void;
  /** Asks for the password. Null: the person gave up. */
  password: (q: { error?: string; mayKeep: boolean }) => Promise<Typed | null>;
  /** A certificate that nobody vouches for, seen for the first time. True: it is the person's database. */
  certificate: (c: Shown) => Promise<boolean>;
  /** The database wants the password in the clear inside a tunnel with no TLS. True: send it. */
  plain: () => Promise<boolean>;
}
export interface Live { session: Session; way: Way; conn: Conn; database: string; /** A line for the person who wants to know how it is protected and signed in. */ info: string; note?: string; close: () => void; stop: () => Promise<void> }

const TRIES = 3;
export const CHANGED = 'The database shows another certificate than the one that was kept for it. Nothing was sent. If you have renewed the certificate yourself, open the connection\u2019s settings and press "Forget the certificate"; then it is shown to you again.';

export async function connect(conn: Conn, database: string | undefined, ui: Ui): Promise<Live> {
  // Through a tunnel two entries of the Vault are wanted, the SSH server's and the database's: one question for both.
  // The SSH server's comes first, after its key was found to be the checked one; the database's is held until the
  // database's certificate was judged, and sent only then.
  const ssh = conn.ssh ? await loadSsh() : undefined, server = ssh?.servers.find((s) => s.id === conn.ssh);
  const both = vaultTogether(server ? [vaultNeed(server, ssh!.keys), { id: conn.vault }] : [], `To sign in to ${title(conn)} and to its SSH server`);
  try { return await reach(conn, database, ui, both.read); } finally { both.end(); }
}
async function reach(conn: Conn, database: string | undefined, ui: Ui, read: OneOpening['read']): Promise<Live> {
  const place = placeId(conn), where = title(conn);
  let error: string | undefined, vault = conn.vault, note: string | undefined;
  for (let n = 0; ; n++) {
    const book = await loadBook(), known = book.certs[place];
    let seen: string | null = null;
    let moved: string | undefined;
    ui.say(conn.ssh ? 'Connecting to the SSH server…' : 'Connecting…');
    const way = conn.ssh
      // Inside the tunnel the SSH server has been checked already: a first certificate is kept without a question.
      ? await tunnel(conn.ssh, conn.host, conn.port, async (c) => { if (known && known !== c.print) return CHANGED; if (!known) seen = c.print; return null; }, ui.say, read)
      : await direct(conn.host, conn.port, async (c) => {
        if (c.trusted) {
          // A certificate that the authorities vouch for passes as in any browser. If this place had shown another one before, the person is told, and the new one is the one kept.
          if (known && known !== c.print) { moved = `The certificate of this database changed and is vouched for by ${c.says?.issuer || 'a trusted authority'}.`; seen = c.print; }
          return null;
        }
        if (known) return known === c.print ? null : CHANGED;
        if (!(await ui.certificate(c))) return 'Not connected.';
        seen = c.print;
        return null;
      });
    if (seen) { const print: string = seen; await change((b) => { if (b.conns.some((c) => placeId(c) === place) && (!b.certs[place] || moved)) b.certs[place] = print; }); }
    ui.say('Signing in…');
    const session = new Session(way.pipe);
    let typed: Typed | null = null, fromVault = false;
    try {
      await session.start({
        user: conn.user, database: database || conn.database || conn.user,
        password: async () => {
          if (vault && !error) {
            let e;
            try { e = await read(vault, `To sign in to ${where}`); } catch (x) { if (x instanceof VaultClosed) return null; throw x; }
            if (!e) error = 'The password is not in the Vault any more.';
            else if (e.kind !== 'password' || !keptFor(e, conn)) error = 'The password in the Vault was kept for another database or user, so it is not sent here.';
            else { fromVault = true; return e.secret; }
            vault = undefined;
          }
          typed = await ui.password({ error, mayKeep: await vaultExists().catch(() => false) });
          return typed?.password ?? null;
        },
        plain: async () => {
          if ((await loadBook()).plain?.[place]) return true;
          if (!(await ui.plain())) return false;
          await change((b) => { if (b.conns.some((c) => placeId(c) === place)) (b.plain ??= {})[place] = true; });
          return true;
        },
      });
    } catch (e) {
      way.pipe.close();
      endLease();
      if (!(e instanceof DbError) || e.kind !== 'password' || n + 1 >= TRIES) throw e;
      // Refused: once more, typed. The entry in the Vault is left as it is.
      error = fromVault ? 'The database did not accept the password from the Vault. If it is a new one now, type it here.' : 'The database did not accept this password.';
      vault = undefined;
      continue;
    }
    const got = typed as Typed | null;
    if (got?.keep) {
      try {
        const [id] = await vaultKeep([{ ...entryFor(conn, got.password), from: got.from }], `To keep the password of ${where}`);
        await change((b) => { const c = b.conns.find((x) => x.id === conn.id); if (c && placeId(c) === place && c.user === conn.user) c.vault = id; });
      } catch (x) { note = x instanceof VaultClosed ? 'The Vault was not opened, so the password is not kept. It is asked again next time.' : `The password could not be kept in the Vault (${x instanceof Error ? x.message : String(x)}).`; }
    } else endLease();
    const v = session.params.server_version;
    return {
      session, way, conn, database: database || conn.database || conn.user, note: [moved, note].filter(Boolean).join(' ') || undefined,
      info: [v && `PostgreSQL ${v}`, way.info, `signed in with ${session.how}`].filter(Boolean).join(' · '),
      close: () => session.close(),
      stop: async () => { if (session.backend) await way.stop(session.backend); },
    };
  }
}
