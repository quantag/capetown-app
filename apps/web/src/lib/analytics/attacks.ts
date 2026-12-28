// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { staffCall } from '../moderation';

/** Analytics, Attacks: what the server's attacks.ts answers, and its words for people. Reading only. */
export interface Attacks {
  at: number; days: number; step: 'hour' | 'day';
  /** Today so far, and a usual whole day of the week before. */
  today: number; usual: number;
  series: { at: string; n: number }[];
  list: { kind: string; what: string; n: number }[];
  /** null: not kept on this server. */
  addresses: { address: string; n: number; last: string; signin: boolean; scan: boolean }[] | null;
  /** When the host last counted its part; null: it does not. */
  host: number | null;
}
export const attacks = (days: number) => staffCall(() => api<Attacks>('GET', `/mod/admin/attacks?days=${days}`));

export const KINDS: { id: string; name: string; about: string }[] = [
  { id: 'signin', name: 'Refused sign-ins', about: 'Also a mistyped code or a sign-in that took too long. Many at once are guesses.' },
  { id: 'scan', name: 'Searches for holes at the API', about: 'Somebody asks for files and programs that we do not have.' },
  { id: 'site', name: 'Searches for holes on the web sites', about: 'The same at our web addresses.' },
  { id: 'ssh', name: 'SSH port of the server', about: 'Failed tries to get in, and addresses that were shut out for it.' },
  { id: 'limit', name: 'Too many requests', about: 'A limit was reached. One busy person or a shared network can do it too.' },
  { id: 'token', name: 'Requests without a valid sign-in', about: 'Mostly old installed apps. Not counted as attacks.' },
];
const LIMITS: Record<string, string> = {
  'second-step': 'Codes and passkeys', auth: 'Sign-in', 'qr-claim': 'QR code', sealed: 'Outside check', lookup: 'Finding people', browse: 'Browsing people', all: 'Everything together',
  devices: 'New devices', upload: 'Uploads', reset: 'Resetting an identity', report: 'Reports', mod: 'Staff pages', visit: 'Visits',
};
export const whatName = (kind: string, what: string): string => (kind === 'limit' ? LIMITS[what] ?? what : what);
