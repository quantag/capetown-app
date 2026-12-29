// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { VaultClosed, vaultExists, vaultEdit, vaultKeep, vaultRead, vaultRemove } from '../vault/apps';
import { partsOf, type Parsed, type Secrets } from './ovpn';
import { change, loadBook, nameFor, openEntry, remotesOf, vaultEntry, type Profile } from './store';
import { endTunnel, tunnelFor, type Tunnel } from './line';

/**
 * The private parts of VPN profiles, which are in the Vault and nowhere else: keeping them when a profile is added,
 * reading them for a connection, changing the user name and password, removing them with the profile.
 */
export class NoVault extends Error { constructor() { super('The private parts of a profile are kept in the Vault, and this device has none yet. Make a Vault first (Apps, Tools, Vault), then add the profile.'); } }
const said = (e: unknown, what: string): Error => (e instanceof VaultClosed ? new Error(`The Vault was not opened, so ${what}.`) : e as Error);

/** Adds a profile that was read from a file. Its private parts go to the Vault first; without them there, nothing is kept. */
export async function addProfile(parsed: Parsed, name: string, extra: Secrets = {}): Promise<Profile> {
  const secrets: Secrets = { ...parsed.secrets, ...extra }, parts = partsOf(secrets);
  const id = crypto.randomUUID();
  const p: Profile = { id, name: name.trim() || nameFor(await loadBook(), parsed), text: parsed.text, parts };
  if (parts.length) {
    if (!(await vaultExists())) throw new NoVault();
    try { [p.vault] = await vaultKeep([vaultEntry(p, parsed.remotes, secrets)], `To keep the keys of the VPN profile "${p.name}"`); } catch (e) { throw said(e, 'the profile was not added'); }
  }
  await change((b) => { b.profiles = [...b.profiles, p]; });
  return p;
}

/** The private parts of a profile, read from the Vault right before a connection. The Vault asks the person. */
export async function secretsOf(p: Profile, read: typeof vaultRead = vaultRead): Promise<Secrets> {
  if (!p.vault) return {};
  let e;
  try { e = await read(p.vault, `To connect to the VPN "${p.name}"`); } catch (x) { throw said(x, 'the VPN was not connected'); }
  if (!e) throw new Error(`The keys of the VPN profile "${p.name}" are not in the Vault any more. Remove the profile and add it again from its file.`);
  const s = openEntry(p, e);
  if (!s) throw new Error(`The Vault\u2019s entry of the VPN profile "${p.name}" was kept for other servers than the profile names now, so it is not used. Remove the profile and add it again from its file.`);
  return s;
}

/** Sets or clears the user name and password of a profile. The other private parts stay as they are. The Vault is asked once. */
export async function setLogin(p: Profile, user: string, password: string): Promise<Profile> {
  if (!(await vaultExists())) throw new NoVault();
  let parts: string[] = [], vault: string | undefined;
  try {
    vault = await vaultEdit(p.vault, `To keep the user name and password of the VPN "${p.name}"`, (old) => {
      const had = old ? openEntry(p, old) : {};
      if (!had) throw new Error(`The Vault\u2019s entry of the VPN profile "${p.name}" was kept for other servers than the profile names now, so it is not changed. Remove the profile and add it again from its file.`);
      const secrets: Secrets = had;
      if (p.vault && !old) throw new Error(`The keys of the VPN profile "${p.name}" are not in the Vault any more. Remove the profile and add it again from its file.`);
      if (user && password) { secrets.user = user; secrets.password = password; } else { delete secrets.user; delete secrets.password; }
      parts = partsOf(secrets);
      return parts.length ? vaultEntry(p, remotesOf(p), secrets) : null;
    });
  } catch (e) { throw said(e, 'nothing was changed'); }
  endTunnel(p.id);
  const b = await change((b) => { const x = b.profiles.find((y) => y.id === p.id); if (x) { x.parts = parts; if (vault) x.vault = vault; else delete x.vault; } });
  return b.profiles.find((y) => y.id === p.id) ?? p;
}

export async function renameProfile(p: Profile, name: string): Promise<void> {
  await change((b) => { const x = b.profiles.find((y) => y.id === p.id); if (x && name.trim()) x.name = name.trim().slice(0, 60); });
}

/** Removes a profile, and its private parts from the Vault. `kept`: the Vault was not opened, so its entry is still there. */
export async function removeProfile(p: Profile): Promise<{ kept: boolean }> {
  endTunnel(p.id);
  let kept = false;
  if (p.vault) { try { await vaultRemove(p.vault, `To remove the keys of the VPN profile "${p.name}"`); } catch { kept = true; } }
  await change((b) => { b.profiles = b.profiles.filter((x) => x.id !== p.id); });
  return { kept };
}

/** The Vault's entry of a profile, for vaultTogether (lib/vault/apps.ts). */
export const vpnNeed = async (id: string): Promise<{ id?: string }> => ({ id: (await loadBook()).profiles.find((x) => x.id === id)?.vault });
/** The tunnel of a profile by its id, for the SSH client: the one that stands, or a new one. */
export async function tunnelOf(id: string, say: (what: string) => void, read?: typeof vaultRead): Promise<Tunnel> {
  const p = (await loadBook()).profiles.find((x) => x.id === id);
  if (!p) throw new Error('The VPN profile of this server is not on this device. It may have been removed; choose another one in the server\u2019s settings.');
  return tunnelFor(p.id, p.text, () => secretsOf(p, read), say);
}
/** Connects and says what the VPN server gave; the tunnel ends by itself a minute later if nothing uses it. */
export async function tryProfile(p: Profile, say: (what: string) => void): Promise<string> {
  const t = await tunnelFor(p.id, p.text, () => secretsOf(p), say);
  return t.given;
}
