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

/** Forward: opens the chat picker for one or several messages, oldest first (rendered once, by Main). */
const fwdListeners = new Set<(messageIds: string[]) => void>();
export function openForward(messageIds: string[]) { fwdListeners.forEach((l) => l(messageIds)); }
export function onForward(l: (messageIds: string[]) => void): () => void { fwdListeners.add(l); return () => fwdListeners.delete(l); }
/** The drag type of a message being dragged onto a chat in the list. It carries only the message's id, inside the app. */
export const FORWARD_DRAG = 'application/x-capetown-message';

/** Opens the Report dialog for a person, optionally with one of their messages ticked (rendered once, by Main). */
export interface ReportAsk { userId: string; messageId?: string; /** One of their public photos or videos. */ mediaId?: string }
const reportListeners = new Set<(r: ReportAsk) => void>();
export function openReport(userId: string, messageId?: string, mediaId?: string) { reportListeners.forEach((l) => l({ userId, messageId, mediaId })); }
export function onReport(l: (r: ReportAsk) => void): () => void { reportListeners.add(l); return () => reportListeners.delete(l); }

/** From the calendar to a chat, a call, or back to the calendar at a moment (handled once, by Main). */
export type Go = { to: 'message'; conv: string; /** The message to show; none: the chat as it opens. */ id?: string; /** Words to put into the message field. Nothing is sent. */ text?: string } | { to: 'call'; conv: string; video: boolean } | { to: 'calendar'; at?: number } | { to: 'boomedit' } | { to: 'tasks'; id?: string } | { /** The Mail tool; with `write`, a new letter to this address. */ to: 'mail'; write?: string } | { to: 'disk' } | { /** Contacts, at the card with this id, or at the person of the messenger with it. */ to: 'contacts'; id?: string } | { /** The Market, at the listing with this id. */ to: 'market'; id?: string; /** Or the shop of a business to open, by the business's id. */ shop?: string };
const goListeners = new Set<(g: Go) => void>();
let wanted: number | undefined, wantedTask: string | undefined, wantedMail: string | undefined, wantedCard: string | undefined, wantedListing: string | undefined;
/** The moment the calendar was opened for, once. */
export function takeCalendarAt(): number | undefined { const t = wanted; wanted = undefined; return t; }
/** The task the Tasks tool was opened for, once. */
export function takeTaskId(): string | undefined { const t = wantedTask; wantedTask = undefined; return t; }
/** The address Mail was opened to write to, once. */
export function takeMailTo(): string | undefined { const t = wantedMail; wantedMail = undefined; return t; }
/** The card Contacts was opened for, once. */
export function takeCardId(): string | undefined { const t = wantedCard; wantedCard = undefined; return t; }
/** The listing the Market was opened for, once. */
export function takeMarketId(): string | undefined { const t = wantedListing; wantedListing = undefined; return t; }
/** The same without taking it: a window reads it while it is drawn and takes it once it stands. */
export const marketWanted = (): string | undefined => wantedListing;
export function wantMarket(id: string | undefined) { wantedListing = id; }
export function go(g: Go) { if (g.to === 'market') wantedListing = g.shop ? `shop:${g.shop}` : g.id; if (g.to === 'calendar') wanted = g.at; if (g.to === 'tasks') wantedTask = g.id; if (g.to === 'mail') wantedMail = g.write; if (g.to === 'contacts') wantedCard = g.id; goListeners.forEach((l) => l(g)); }
export function onGo(l: (g: Go) => void): () => void { goListeners.add(l); return () => goListeners.delete(l); }
