// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';

/** Services a person with a public profile offers and needs, and "open to work". Public and readable by the server. */
export interface Services { offers: string[]; needs: string[]; openToWork: boolean }
/** What the server tells of a public profile for its card: the services, and the date of birth if its owner shows it to everyone. */
export interface Shown extends Services { birth?: string; /** Their coins: a step such as "50+", or the number if they want it seen. */ coins?: string }
export const SERVICES_MAX = 8;
export const SERVICE_LEN = 60;
export const noServices = (s: Services | null | undefined) => !s || (!s.openToWork && !s.offers.length && !s.needs.length);

export const myServices = () => api<Services>('GET', '/me/services');
export const saveServices = (s: Services) => api<Services>('POST', '/me/services', s);
const cache = new Map<string, { at: number; s: Shown }>();
/** A public profile's services, for its card. Kept for a minute so opening a profile twice asks once. */
export async function servicesOf(userId: string): Promise<Shown> {
  const c = cache.get(userId);
  if (c && Date.now() - c.at < 60_000) return c.s;
  const s = await api<Shown>('GET', `/users/${userId}/services`);
  cache.set(userId, { at: Date.now(), s });
  return s;
}
