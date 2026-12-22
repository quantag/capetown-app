// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Invite links: https://<site>/?i=<my user id>. The id is a random code (never the email or the @username), so a
 * private profile can share a link without becoming searchable. Our server sends no invitations and never learns
 * who was invited: the person shares the link themselves in the app they choose.
 */
const KEY = 'capetown.invite';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const inviteLink = (userId: string) => `${location.origin}/?i=${userId}`;
export const inviteText = (name: string) => `${name} invites you to CapeTown, an end-to-end encrypted messenger for chats and calls.`;

/** Called at start-up: remembers an invite from the address bar (it must survive sign-in) and cleans the URL. */
export function captureInvite() {
  const p = new URLSearchParams(location.search);
  const i = p.get('i');
  if (!i) return;
  if (UUID.test(i)) localStorage.setItem(KEY, i.toLowerCase());
  p.delete('i');
  history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '') + location.hash);
}

/** The inviter's user id, once: the app opens their profile after sign-in. */
export function takeInvite(): string | null {
  const i = localStorage.getItem(KEY);
  if (i) localStorage.removeItem(KEY);
  return i;
}

/** True while an invite waits for sign-in (the home page says so). */
export const hasInvite = () => !!localStorage.getItem(KEY);
