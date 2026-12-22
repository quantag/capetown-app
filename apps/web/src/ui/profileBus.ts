// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Lets any screen open a person's profile (rendered once, by Main). */
type Listener = (userId: string | null) => void;
const listeners = new Set<Listener>();

export function openProfile(userId: string) {
  listeners.forEach((l) => l(userId));
}
export function closeProfile() {
  listeners.forEach((l) => l(null));
}
export function onProfile(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Opens the background chooser of one chat (rendered once, by Main). */
const bgListeners = new Set<(convId: string) => void>();
export function openBackground(convId: string) { bgListeners.forEach((l) => l(convId)); }
export function onBackground(l: (convId: string) => void): () => void { bgListeners.add(l); return () => bgListeners.delete(l); }

/** Forward: opens the chat picker for one message (rendered once, by Main). */
const fwdListeners = new Set<(messageId: string) => void>();
export function openForward(messageId: string) { fwdListeners.forEach((l) => l(messageId)); }
export function onForward(l: (messageId: string) => void): () => void { fwdListeners.add(l); return () => fwdListeners.delete(l); }
/** The drag type of a message being dragged onto a chat in the list. It carries only the message's id, inside the app. */
export const FORWARD_DRAG = 'application/x-capetown-message';

/** Opens the Report dialog for a person, optionally with one of their messages ticked (rendered once, by Main). */
const reportListeners = new Set<(r: { userId: string; messageId?: string }) => void>();
export function openReport(userId: string, messageId?: string) { reportListeners.forEach((l) => l({ userId, messageId })); }
export function onReport(l: (r: { userId: string; messageId?: string }) => void): () => void { reportListeners.add(l); return () => reportListeners.delete(l); }
