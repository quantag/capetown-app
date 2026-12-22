// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Where each chat was left, so it opens there again: the id of the message at the top of the view and how far it
// was scrolled past, or nothing when the chat was at its newest message. Kept on this device only, per account;
// a message id is a random number and says nothing about the chat.
import { dbName } from './accounts';

export interface Anchor { id: string; off: number }
const KEY = () => `${dbName()}.scrollpos`;
const MAX = 200;
let cache: Record<string, Anchor> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function all(): Record<string, Anchor> {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY()) ?? '{}') ?? {}; } catch { cache = {}; }
  return cache!;
}
export function leftAt(conv: string): Anchor | undefined {
  const a = all()[conv];
  return a && typeof a.id === 'string' && typeof a.off === 'number' ? a : undefined;
}
/** null: the chat is at its newest message. */
export function setLeftAt(conv: string, a: Anchor | null): void {
  const m = all();
  if (!a && !m[conv]) return;
  delete m[conv];
  if (a) m[conv] = a; // re-added last, so the oldest entries are the ones dropped
  const keys = Object.keys(m);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete m[k];
  clearTimeout(timer);
  timer = setTimeout(() => { try { localStorage.setItem(KEY(), JSON.stringify(m)); } catch { /* full or private mode */ } }, 400);
}
/** The message at the top of the list's view, or null when the list is at its end. */
export function anchorOf(list: HTMLElement): Anchor | null {
  if (list.scrollHeight - list.scrollTop - list.clientHeight < 40) return null;
  const top = list.getBoundingClientRect().top;
  for (const el of list.querySelectorAll<HTMLElement>('[data-mid]')) {
    const r = el.getBoundingClientRect();
    if (r.bottom > top + 1) return { id: el.dataset.mid!, off: Math.round(top - r.top) };
  }
  return null;
}
/** Puts the list back at an anchor. False when its message is not in the list (deleted, or not loaded). */
export function applyAnchor(list: HTMLElement, a: Anchor): boolean {
  const el = list.querySelector<HTMLElement>(`[data-mid="${CSS.escape(a.id)}"]`);
  if (!el) return false;
  list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top + a.off;
  return true;
}
/** Sign-out, revoked device, deleted account: nothing of the account stays behind. */
export function forgetPositions(): void {
  clearTimeout(timer);
  cache = {};
  try { localStorage.removeItem(KEY()); } catch { /* private mode */ }
}
