// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';

/**
 * The official CapeTown account, the one Help offers to write to.
 *
 * The app shows the official mark only for the account whose id AND identity key are written here, in the
 * build. The server's word is not enough: it hands out both the profile and the key, so a wrong database row or
 * a compromised API could otherwise present any account as official. A name or @username never earns the mark.
 * `keys` may hold a second key ahead of a planned key change. After an identity reset the key no longer matches
 * and the mark is gone until a build with the new key is published; that is intended.
 *
 * Limit: this build is served by the same host as the API, so the mark does not protect against someone who
 * can replace the site itself.
 *
 * While `id` is empty there is no official account: no mark anywhere and no Contact support button.
 * Fill both in from `official-cli status` on the server once the account is set up.
 */
export const OFFICIAL: { id: string; keys: string[] } = {
  // From `server-setup.sh support status` on 2026-12-22.
  id: '7e14977c-6e67-4427-a327-29dd8b5dc8dd',
  keys: ['nkMJzz2v7E1qcnIU5iipyRPAe0FgfaiTROb1RBmedRs='],
};

// Tests set their own account here; only a development build listens to it.
const pinned = (): { id: string; keys: string[] } => {
  if (import.meta.env.DEV) {
    try {
      // An entry with an empty id stands for "no official account".
      const t = JSON.parse(localStorage.getItem('capetown.dev.official') ?? 'null');
      if (t && typeof t.id === 'string') return { id: t.id, keys: Array.isArray(t.keys) ? t.keys : [] };
    } catch { /* not set */ }
  }
  return OFFICIAL;
};

// A changed key for the official account is never taken unless it is one of the keys in this build.
engine.pinnedKeys = (userId) => (pinned().id && userId === pinned().id ? pinned().keys : null);

/** The official account's id, or null while there is none. */
export const officialId = (): string | null => pinned().id || null;

/** True when this user is the official account and the key this device holds for it is a pinned one. */
export function isOfficial(userId: string | null | undefined): boolean {
  const o = pinned();
  if (!userId || !o.id || userId !== o.id) return false;
  const c = engine.contacts.get(userId);
  return !!c && !c.changedKey && o.keys.includes(c.identityKey);
}
