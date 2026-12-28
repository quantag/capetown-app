// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isLocked, onLock } from '../applock';
import { VaultClosed, vaultRead } from '../vault/apps';
import { keptFor, type Account } from './store';

/**
 * Access tokens while Git's window is open. A token lives in the Vault; it is read from there at the first use and
 * held in memory only, so that a fetch and a push do not each ask for the Vault. It goes when the window is closed,
 * when GateCape locks, and after ten minutes without a use. The time is looked at before a use renews it.
 */
const IDLE_MS = 10 * 60_000;
const held = new Map<string, { secret: string; user: string; host: string; port?: number; used: number }>();
let clock: ReturnType<typeof setInterval> | null = null;
export function dropTokens(): void { held.clear(); if (clock) clearInterval(clock); clock = null; }
onLock(() => { if (isLocked()) dropTokens(); });
const sweep = () => { for (const [id, h] of held) if (Date.now() - h.used >= IDLE_MS) held.delete(id); if (!held.size) dropTokens(); };

/** The token of an account: the one in memory, or the Vault's, which asks the person. */
export async function tokenOf(a: Account): Promise<string> {
  sweep();
  const h = held.get(a.id);
  // The account's own entry may have come from another device in between: a token goes only where it was kept for.
  if (h && h.user === a.user && h.host === a.host && h.port === a.port) { h.used = Date.now(); return h.secret; }
  held.delete(a.id);
  const e = a.vault ? await vaultRead(a.vault, `To sign in to ${a.host} as ${a.user}`) : null;
  if (!e) throw new Error(`The token of ${a.user} at ${a.host} is not in the Vault any more. Add the account again.`);
  if (!keptFor(e, a)) throw new Error('The entry in the Vault was kept for another server or user, so it is not sent here. Add the account again.');
  if (isLocked()) throw new VaultClosed();
  held.set(a.id, { secret: e.secret, user: a.user, host: a.host, port: a.port, used: Date.now() });
  clock ??= setInterval(sweep, 15_000);
  return e.secret;
}
export const forgetToken = (id: string): void => { held.delete(id); };

/** Text from a server, before it is shown: should it repeat the token, in any of the forms it was sent in, it is not to be read there. */
export function masked(text: string, token?: string, user = ''): string {
  if (!token) return text;
  const b = (t: string) => btoa(unescape(encodeURIComponent(t)));
  let out = text;
  for (const x of [b(`${user}:${token}`), b(token), encodeURIComponent(token), token]) if (x.length > 3) out = out.split(x).join('•••').split(x.replace(/=+$/, '')).join('•••');
  return out;
}
