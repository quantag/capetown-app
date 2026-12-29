// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Several accounts in one app. Each account has its own local database (keys, history, settings, queued
 * messages), so nothing crosses over. The first account keeps the database the app always used, which means
 * existing installations need no migration at all. One account is active per window; switching reloads the app
 * with the other account's database.
 *
 * The small list kept here (name, photo, unread count per account) is only for the switcher.
 */
export const MAX_ACCOUNTS = 3;
const ACTIVE = 'capetown.account';
const LIST = 'capetown.accounts';

export interface AccountEntry { slot: number; id: string; name: string; username?: string; avatar?: string; unread: number }

const read = (): AccountEntry[] => {
  try {
    const v = JSON.parse(localStorage.getItem(LIST) ?? '[]');
    return Array.isArray(v) ? v.filter((a) => Number.isInteger(a?.slot) && a.slot >= 0 && a.slot < MAX_ACCOUNTS) : [];
  } catch {
    return [];
  }
};
const write = (list: AccountEntry[]) => localStorage.setItem(LIST, JSON.stringify(list.sort((a, b) => a.slot - b.slot)));

/** The slot this window works with. Read once at start: a switch always reloads. */
/**
 * A hidden frame inside the open app runs one of the other accounts ("#bg=<slot>"), so its messages and calls
 * arrive too. Only honoured inside a frame of the app's own origin.
 */
const backgroundSlot: number | null = (() => {
  try {
    if (typeof window === 'undefined' || window.top === window || window.parent.location.origin !== location.origin) return null;
    const m = /^#bg=([0-9])$/.exec(location.hash);
    return m && Number(m[1]) < MAX_ACCOUNTS ? Number(m[1]) : null;
  } catch {
    return null;
  }
})();
export const isBackground = backgroundSlot !== null;

export const activeSlot: number = (() => {
  if (backgroundSlot !== null) return backgroundSlot;
  const n = Number(typeof localStorage === 'undefined' ? 0 : localStorage.getItem(ACTIVE) ?? 0);
  return Number.isInteger(n) && n >= 0 && n < MAX_ACCOUNTS ? n : 0;
})();

/** Slot 0 is the database every existing installation already has. */
export const dbName = (slot = activeSlot) => (slot === 0 ? 'capetown' : `capetown-${slot + 1}`);

/**
 * What the browser's own store holds of ONE account, not of the browser: the apps it opened, its Favorites, its 3D person, and whether it
 * hides from others in the village. The first account keeps the name `capetown.<rest>`, any other has `<its database>.<rest>`.
 * Read and write such a thing only through `ownKey`; between a person's devices it travels under the common name (lib/tools/kept.ts).
 */
const OWN = ['capetown.opened', 'capetown.favorites', 'capetown.favorites.told', 'capetown.figure', 'capetown.city.unseen', 'capetown.city.hidden', 'capetown.city.told', 'capetown.city.open', 'capetown.city.notalk'];
export const ownKey = (k: string, slot = activeSlot): string => (slot && OWN.includes(k) ? `${dbName(slot)}${k.slice('capetown'.length)}` : k);
// Until 1.272 the accounts of a browser shared these. Whoever hid stays hidden in every one of them; nothing else is taken over.
if (activeSlot) try {
  const done = `${dbName()}.own`;
  if (!localStorage.getItem(done)) {
    for (const k of ['capetown.city.unseen', 'capetown.city.hidden']) if (localStorage.getItem(k) === '1') localStorage.setItem(ownKey(k), '1');
    localStorage.setItem(done, '1');
  }
} catch { /* no storage here */ }

export const accounts = (): AccountEntry[] => read();
export const otherAccounts = (): AccountEntry[] => read().filter((a) => a.slot !== activeSlot);

/** Called by the running account whenever its name, photo or unread count changes. */
export function rememberActive(e: Omit<AccountEntry, 'slot'>) {
  const list = read().filter((a) => a.slot !== activeSlot);
  const next = { ...e, slot: activeSlot };
  const old = read().find((a) => a.slot === activeSlot);
  if (old && JSON.stringify(old) === JSON.stringify(next)) return;
  write([...list, next]);
}

export function switchTo(slot: number) {
  if (isBackground) return;
  localStorage.setItem(ACTIVE, String(slot));
  location.reload();
}

/** Opens the sign-in screen on a free slot. Returns false when all slots are used. */
export function addAccount(): boolean {
  const used = new Set(read().map((a) => a.slot));
  used.add(activeSlot);
  const free = [...Array(MAX_ACCOUNTS).keys()].find((s) => !used.has(s));
  if (free === undefined) return false;
  switchTo(free);
  return true;
}

/**
 * The active account signed out or was deleted (its database is already wiped): forget it and continue with
 * another account if there is one. Returns true when it switched (the page is reloading).
 */
export function forgetActive(): boolean {
  const rest = read().filter((a) => a.slot !== activeSlot);
  write(rest);
  if (isBackground) return true;
  const next = rest[0];
  localStorage.setItem(ACTIVE, String(next ? next.slot : 0));
  return !!next;
}

/** Unread messages in the accounts that are not open, as last seen by each of them. */
export const otherUnread = (): number => otherAccounts().reduce((n, a) => n + (a.unread || 0), 0);

/** The unread count of the account this window (or hidden frame) runs. */
export function rememberUnread(unread: number) {
  const list = read();
  const mine = list.find((a) => a.slot === activeSlot);
  if (!mine || mine.unread === unread) return;
  mine.unread = unread;
  write(list);
}

/** A call ringing on another account, reported by its hidden frame. */
export interface BackgroundCall { slot: number; convId: string; callId: string; video: boolean; mode?: 'urgent' | 'quiet'; from: string; group?: string; /** Its id on the iPhone's call screen (lib/nativeApp.ts). */ phoneId?: string }
const ANSWER = 'capetown.answer';
/** Answering a call of another account: remember it, switch, and the account joins the call when it opens. */
export function answerOn(c: BackgroundCall) {
  sessionStorage.setItem(ANSWER, JSON.stringify({ slot: c.slot, convId: c.convId, callId: c.callId, video: c.video, at: Date.now() }));
  switchTo(c.slot);
}
export function takeAnswer(): { convId: string; callId: string; video: boolean } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(ANSWER) ?? 'null');
    sessionStorage.removeItem(ANSWER);
    return v && v.slot === activeSlot && Date.now() - v.at < 60_000 ? v : null;
  } catch {
    return null;
  }
}
