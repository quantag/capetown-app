// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError } from './api';
import { confirmWithPasskey } from './passkeys';

/** The fixed list of reasons, for a report and for a suspension. */
export const REASONS: { id: string; label: string }[] = [
  { id: 'spam', label: 'Spam or scam' },
  { id: 'harassment', label: 'Harassment or threats' },
  { id: 'impersonation', label: 'Pretending to be someone else' },
  { id: 'sexual', label: 'Unwanted sexual content' },
  { id: 'illegal', label: 'Illegal content' },
  { id: 'other', label: 'Something else' },
];
export const reasonLabel = (id: string) => REASONS.find((r) => r.id === id)?.label ?? 'Something else';

export interface ReportedAccount {
  target: { id: string; name: string; username: string | null; public: boolean; unlisted: boolean; picture: string; joined: string; suspended: boolean; offers?: string[]; needs?: string[]; openToWork?: boolean };
  reports: { id: string; reason: string; note: string; evidence: { text: string; at?: number; mine?: boolean }[]; at: string; channel?: { id: string; title: string; about: string; icon: string | null; listed: boolean } }[];
}
export interface ModMe { role: 'user' | 'moderator' | 'admin'; needsPasskey: boolean; invited: boolean }
export interface TeamMember { id: string; name: string; username: string | null; role?: string; active?: boolean }
export interface SuspendedAccount { id: string; name: string; username: string | null; reason: string; appeal: string | null; until: string | null }
export interface LogRow { id: string; at: string; action: string; detail: string; actor: string; target: string }
export interface Totals { accounts: number; public: number; reported: number; suspended: number; staff: number }

/** Moderation calls need the passkey itself, used in the last few minutes: ask for it when the server says so. */
async function staff<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (!(e instanceof ApiError) || e.body?.code !== 'passkey_required') throw e;
    await confirmWithPasskey();
    return call();
  }
}

export const modMe = () => api<ModMe>('GET', '/mod/me');
export const answerInvite = (accept: boolean) => api('POST', '/mod/invite/answer', { accept });
export const listReports = () => staff(() => api<ReportedAccount[]>('GET', '/mod/reports'));
export const closeReports = (target: string, reports: string[], action: 'dismiss' | 'unlist' | 'suspend', days?: 1 | 7 | 30 | null, reason?: string) =>
  staff(() => api('POST', '/mod/reports/close', { target, reports, action, ...(action === 'suspend' ? { days, reason } : {}) }));
/** Takes a reported public channel out of the catalogue for good; it goes on as a private channel. */
export const closeChannel = (target: string, reports: string[], channel: string) => staff(() => api('POST', '/mod/reports/close', { target, reports, action: 'close-channel', channel }));
export const listSuspended = () => staff(() => api<SuspendedAccount[]>('GET', '/mod/suspended'));
export const liftSuspension = (target: string) => staff(() => api('POST', '/mod/lift', { target }));
export const listTeam = () => staff(() => api<{ team: TeamMember[]; invited: TeamMember[] }>('GET', '/mod/team'));
export const inviteModerator = (username: string) => staff(() => api('POST', '/mod/team', { username }));
export const removeFromTeam = (id: string) => staff(() => api('DELETE', `/mod/team/${id}`));
export const listLog = () => staff(() => api<LogRow[]>('GET', '/mod/log'));
export const totals = () => staff(() => api<Totals>('GET', '/mod/stats'));
