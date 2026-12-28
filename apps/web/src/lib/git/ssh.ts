// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Connection, GaveUp, makeKey, type Host } from '../ssh/client';
import { change as changeSsh, hostId, loadBook, type HostKey, type Key, type Server } from '../ssh/store';
import { VaultClosed, vaultKeep, vaultRead } from '../vault/apps';
import type { Door, Say } from './engine';
import type { Remote } from './remote';
import { GITHUB } from './github';

/**
 * The way to a git server over SSH, for one action: through the SSH client's own connection (lib/ssh/client.ts), with
 * a key of its list whose private half is in the Vault. The server's key is checked first, before the Vault is asked.
 */

/**
 * GitHub's own host keys, so that nobody has to compare them by hand. GitHub publishes them at
 * https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints ;
 * compared with that page on 2026-12-28 (a copy of it from 2026-10-26). For github.com only these are taken.
 */
export const GITHUB_KEYS: HostKey[] = [
  { type: 'ssh-ed25519', print: 'SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU' },
  { type: 'ecdsa-sha2-nistp256', print: 'SHA256:p2QAMXNIC1TJYWeIOttrVc98/R1BUFWu3/LiyKgUfQM' },
  { type: 'rsa', print: 'SHA256:uNiVztksCsDhcc0u9e8BujQXVUpKZIDTMczCvj3tD2s' },
];
const MAX = 110 * 1024 * 1024;
const enc = new TextEncoder();
const FLUSH = enc.encode('0000');
/** Where the server's list of branches ends in what came, or -1: git's lines each say how long they are, and one of length 0 is the end. */
export function endOfList(b: Uint8Array): number {
  for (let at = 0; at + 4 <= b.length;) {
    const n = parseInt(new TextDecoder('latin1').decode(b.subarray(at, at + 4)), 16);
    if (n === 0) return at + 4;
    if (!(n >= 4)) throw new Error('What answers at this address is not a git server.');
    at += n;
  }
  return -1;
}
/** The keys that can be used here: those whose private half is in the Vault. */
export const usableKeys = async (): Promise<Key[]> => (await loadBook()).keys.filter((k) => k.vault && !k.away);
/** Makes a key for a git server: the private half goes into the Vault, the public half is for the server's own page. */
export async function newGitKey(host: string): Promise<Key> {
  const name = `Git ${host}`, k = await makeKey('gatecape-git');
  const [vault] = await vaultKeep([{ kind: 'ssh', name, public: k.public, print: k.print, secret: k.private, note: `SSH key for git at ${host}` }], 'To keep your new key');
  const key: Key = { id: crypto.randomUUID(), name, type: k.type, public: k.public, print: k.print, text: '', locked: false, vault };
  await changeSsh((b) => { b.keys.push(key); });
  return key;
}

/** `ask`: shows a server's key that is not known yet, and asks whether to go on. */
export async function sshDoor(r: Remote, pushing: boolean, keyId: string, say: Say, ask: (host: string, key: HostKey, had?: HostKey) => Promise<boolean>): Promise<Door> {
  const server: Server = { id: 'git', name: '', host: r.host, port: r.port ?? 22, user: r.user ?? 'git', auth: 'key', keyId }, book = await loadBook(), key = book.keys.find((k) => k.id === keyId);
  if (!key) throw new Error('The SSH key of this account is not in the list of the SSH client any more. Choose another one under Accounts.');
  if (!key.vault) throw new Error(`The private half of the key "${key.name}" is not in the Vault. Move it there in the SSH client, or choose another key.`);
  const github = r.host === GITHUB, hid = hostId(server), had = github ? undefined : book.hosts[hid];
  let why = '';
  const host: Host = {
    say,
    newKey: async (k) => {
      if (github) { if (GITHUB_KEYS.some((x) => x.print === k.print)) return true; why = 'The server at github.com shows a key that is not one of GitHub’s. Somebody may stand in between, so nothing was sent.'; return false; }
      if (!(await ask(r.host, k, had))) { why = 'Not connected: the key of the server was not accepted.'; return false; }
      await changeSsh((b) => { b.hosts[hid] = { type: k.type, print: k.print }; });
      return true;
    },
    ask: async (q) => { why = /passphrase/i.test(q.title) ? `The key "${key.name}" has a passphrase that is not in the Vault with it. Add it there, or use another key.` : 'The server did not accept this key. Add its public half to your account at the git server.'; return null; },
    keepPassword: async () => {}, forget: () => {},
    fromSafe: async () => 'closed',
    fromVault: (id, what) => vaultRead(id, what).then((e) => (e && e.kind === 'ssh' ? { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note } : null), (e) => { if (e instanceof VaultClosed) { why = e.message; return 'closed' as const; } throw e; }),
    data: async () => {}, size: () => ({ cols: 80, rows: 24 }), open: () => {},
  };
  const conn = new Connection(server, key, had ?? (github ? { type: GITHUB_KEYS[0].type, print: GITHUB_KEYS[0].print } : undefined), host);
  type Run = Parameters<Parameters<Connection['git']>[0]>[0];
  const plain = (e: any) => {
    const m = String(e?.message ?? e), said = /^said: ([\s\S]*)$/.exec(m)?.[1];
    if (said !== undefined) return new Error(/not found|does not appear to be a git repository|permission|denied|access rights/i.test(said) ? 'There is no such repository, or this key may not do this there.' : `The server said: ${said.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, 500)}`);
    return new Error(why || (e instanceof GaveUp || /takes only a key|did not accept the key/.test(m) ? 'The server did not accept this key. Add its public half to your account at the git server.' : m));
  };
  let end!: () => void, line: Promise<Run> | null = null, now: { send: (b: Uint8Array) => void; parts: Uint8Array[]; size: number; done: Promise<void>; more: () => void } | null = null;
  const closed = new Promise<void>((ok) => { end = ok; });
  const connect = () => (line ??= new Promise<Run>((ok, bad) => { conn.git(async (run) => { ok(run); await closed; }).then(() => bad(new Error(why || 'Not connected.')), bad); }));
  const all = (n: NonNullable<typeof now>) => { if (n.parts.length > 1) { const b = new Uint8Array(n.size); let at = 0; for (const p of n.parts) { b.set(p, at); at += p.length; } n.parts = [b]; } return n.parts[0] ?? new Uint8Array(0); };
  return {
    pushing,
    async go(service, first, _headers, body) {
      try {
        const run = await connect();
        if (first) {
          // The list alone was wanted the time before: git is told that nothing more comes.
          if (now) { const was = now; now = null; was.send(FLUSH); await was.done.catch(() => {}); }
          const n = (now = { send: (_b: Uint8Array): void => {}, parts: [] as Uint8Array[], size: 0, done: Promise.resolve(), more: () => {} });
          let over = false;
          n.done = run(service === 'git-receive-pack', r.path, (send) => { n.send = send; }, (b) => {
            if ((n.size += b.length) > MAX) { why = 'This is more than GateCape passes on at once (110 MB). Take fewer commits of the history.'; conn.close(); return; }
            n.parts.push(b.slice()); if (n.size > 100_000) say(`Received ${(n.size / 1_048_576).toFixed(1)} MB`); n.more();
          });
          n.done.catch(() => {}).finally(() => { over = true; n.more(); });
          for (;;) {
            const got = all(n), stop = endOfList(got);
            if (stop >= 0) {
              n.parts = [got.slice(stop)]; n.size = got.length - stop;
              const head = enc.encode(`# service=${service}\n`), whole = new Uint8Array(4 + head.length + 4 + stop);
              whole.set(enc.encode((head.length + 4).toString(16).padStart(4, '0'))); whole.set(head, 4); whole.set(FLUSH, 4 + head.length); whole.set(got.subarray(0, stop), 8 + head.length);
              return { status: 200, reason: '', headers: { 'content-type': `application/x-${service}-advertisement` }, body: whole };
            }
            if (over) { await n.done; throw new Error('The server closed the connection before it named its branches.'); }
            await new Promise<void>((ok) => { n.more = ok; if (over) ok(); });
          }
        }
        const n = now;
        if (!n) throw new Error('The connection to the server is gone.');
        now = null;
        for (let i = 0; i < body.length; i += 32 * 1024) n.send(body.subarray(i, i + 32 * 1024));
        await n.done;
        return { status: 200, reason: '', headers: { 'content-type': `application/x-${service}-result` }, body: all(n) };
      } catch (e) { throw plain(why ? new Error(why) : e); }
    },
    close() { if (now) { try { now.send(FLUSH); } catch { /* gone */ } } end(); conn.close(); },
  };
}
