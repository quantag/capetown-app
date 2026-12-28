// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Copying a secret. After a minute the clipboard is emptied where that is possible and safe: a page may write to it only
 * while it is in front, and usually can't see what lies on it. So it is emptied only if the person has not left the page
 * since (nothing else can have been copied), or if the browser lets us look and it is still our text. Never blindly:
 * that would wipe out something the person has copied elsewhere in the meantime.
 */
const AFTER_MS = 60_000;
let last = 0;
export async function copySecret(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  const mine = ++last;
  let left = false;
  const gone = () => { left = true; };
  window.addEventListener('blur', gone); document.addEventListener('visibilitychange', gone); document.addEventListener('copy', gone, true);
  setTimeout(async () => {
    window.removeEventListener('blur', gone); document.removeEventListener('visibilitychange', gone); document.removeEventListener('copy', gone, true);
    if (mine !== last || !document.hasFocus()) return;
    try {
      if (left) {
        const p = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
        if (p.state !== 'granted' || (await navigator.clipboard.readText()) !== text) return;
      }
      await navigator.clipboard.writeText('');
    } catch { /* this browser does not allow it */ }
  }, AFTER_MS);
}
/** Something that is no secret (a user name, a public key). It also ends the wait for the secret copied before. */
export const copyPlain = (text: string): Promise<void> => { last++; return navigator.clipboard.writeText(text); };
