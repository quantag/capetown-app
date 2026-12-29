// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { REASONS } from './reasons';
import { API_URL, api, ApiError, getToken } from './api';
import type { FileRef } from './engine';
import { confirmWithPasskey } from './passkeys';

/** The fixed list of reasons, for a report and for a suspension. */
export { REASONS };
export const reasonLabel = (id: string) => REASONS.find((r) => r.id === id)?.label ?? 'Something else';

export interface ReportedAccount {
  target: { id: string; name: string; username: string | null; public: boolean; unlisted: boolean; picture: string; joined: string; suspended: boolean; offers?: string[]; needs?: string[]; openToWork?: boolean;
    /** Their public page as anybody sees it: the shown parts, and when they set a cover of their own. */
    page?: { about: string; status: string; links: Record<string, string>; games: string[]; birth?: string; cover?: number } };
  reports: { id: string; reason: string; note: string; evidence: { text: string; at?: number; mine?: boolean }[]; at: string; channel?: { id: string; title: string; about: string; icon: string | null; listed: boolean }; media?: { id: string; file?: FileRef; thumb?: FileRef; caption?: string; dur?: number };
    /** About one listing in the Market; without `title` it is not there any more. */
    listing?: { id: string; title?: string; body?: string; price?: number | null; currency?: string; place?: string; kind?: string; photos?: number; state?: string; /** Of a business: who of it typed the listing. */ typedBy?: { id: string; name: string } } ;
    /** About their house on the kind planet: what the reporter saw, in pieces ('' once that was erased), and whether they still have the plot. */
    house?: { plot: number; body: string; up: boolean };
    /** About a business this person owns; without `username` it has been deleted since. */
    business?: { id: string; username?: string; name?: string; category?: string; about?: string; removed?: boolean } }[];
}
export type Role = 'user' | 'moderator' | 'admin';
export interface ModMe { role: Role; needsPasskey: boolean; invited: boolean }
export interface TeamMember { id: string; name: string; username: string | null; role?: string; active?: boolean }
export interface SuspendedAccount { id: string; name: string; username: string | null; reason: string; appeal: string | null; until: string | null }
export interface LogRow { id: string; at: string; action: string; detail: string; actor: string; target: string }
export interface Totals { accounts: number; public: number; reported: number; suspended: number; staff: number }

/** Moderation calls need the passkey itself, used in the last few minutes: ask for it when the server says so. */
export async function staffCall<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (!(e instanceof ApiError) || e.body?.code !== 'passkey_required') throw e;
    await confirmWithPasskey();
    return call();
  }
}

/** The role shown on somebody's profile. Not a staff call: everybody may see who is an admin or a moderator. */
export const roleOf = async (userId: string): Promise<Role> => {
  const { role } = await api<{ role: Role }>('GET', `/users/${userId}/role`);
  return role === 'admin' || role === 'moderator' ? role : 'user';
};
export const modMe = () => api<ModMe>('GET', '/mod/me');
export const answerInvite = (accept: boolean) => api('POST', '/mod/invite/answer', { accept });
export const listReports = () => staffCall(() => api<ReportedAccount[]>('GET', '/mod/reports'));
export const closeReports = (target: string, reports: string[], action: 'dismiss' | 'unlist' | 'suspend', days?: 1 | 7 | 30 | null, reason?: string) =>
  staffCall(() => api('POST', '/mod/reports/close', { target, reports, action, ...(action === 'suspend' ? { days, reason } : {}) }));
/** Takes a reported public channel out of the catalogue for good; it goes on as a private channel. */
export const closeChannel = (target: string, reports: string[], channel: string) => staffCall(() => api('POST', '/mod/reports/close', { target, reports, action: 'close-channel', channel }));
/** Takes one reported public photo or video down. Its owner is told why. */
/** Takes a reported business down (no page, no new chats) and closes the reports that were on screen. */
export const removeBusiness = (target: string, reports: string[], username: string) =>
  staffCall(async () => { await api('PUT', `/mod/businesses/${encodeURIComponent(username)}`, { removed: true }); return api('POST', '/mod/reports/close', { target, reports, action: 'dismiss' }); });
export const removeListing = (target: string, reports: string[], listing: string, reason: string) => staffCall(() => api('POST', '/mod/reports/close', { target, reports, action: 'remove-listing', listing, reason }));
/** Takes the house down that these reports are about. Its owner sees the reason, and takes no plot for a month. */
export const removeHouse = (target: string, reports: string[], reason: string) => staffCall(() => api('POST', '/mod/reports/close', { target, reports, action: 'remove-house', reason }));
/** A photo of a reported listing, as an address the page may show ('' when it cannot be had). Give it back with URL.revokeObjectURL. */
export async function listingPhoto(listing: string, n: number): Promise<string> {
  const r = await fetch(`${API_URL}/mod/market/${listing}/photo/${n}`, { headers: { authorization: `Bearer ${getToken() ?? ''}` } }).catch(() => null);
  if (!r?.ok || !/^image\/jpeg/.test(r.headers.get('content-type') ?? '')) return '';
  return URL.createObjectURL(await r.blob());
}
export const removeMedia = (target: string, reports: string[], media: string, reason: string) => staffCall(() => api('POST', '/mod/reports/close', { target, reports, action: 'remove-media', media, reason }));
export const listSuspended = () => staffCall(() => api<SuspendedAccount[]>('GET', '/mod/suspended'));
export const liftSuspension = (target: string) => staffCall(() => api('POST', '/mod/lift', { target }));
export const listTeam = () => staffCall(() => api<{ team: TeamMember[]; invited: TeamMember[] }>('GET', '/mod/team'));
export const inviteModerator = (username: string) => staffCall(() => api('POST', '/mod/team', { username }));
export const removeFromTeam = (id: string) => staffCall(() => api('DELETE', `/mod/team/${id}`));
export const listLog = () => staffCall(() => api<LogRow[]>('GET', '/mod/log'));
export const totals = () => staffCall(() => api<Totals>('GET', '/mod/stats'));
