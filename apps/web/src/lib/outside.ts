// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';
import { engine } from './engine';

/**
 * Signing in through Microsoft or ORCID. The page leaves for the service and comes back with a result in the
 * address. Before it leaves, it makes a secret and keeps it in this tab; the server hands the result over for
 * that secret alone, so a link carrying somebody else's finished sign-in does nothing here (the server's oidc.ts).
 */
const KEY = 'capetown.outside';
export type Outside = 'microsoft' | 'orcid';
type Mode = 'login' | 'add';
export interface OutsideProof { kind: Outside; ticket: string; verifier: string }
export const OUTSIDE_NAME: Record<Outside, string> = { microsoft: 'Microsoft', orcid: 'ORCID' };

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * The services this server is set up for, in the order they are offered (after Google). None inside the iPhone
 * or Windows program: their own windows do not come back from another site the same way.
 */
export function outsideOffered(): Outside[] {
  if ((window as any).capetownApp) return [];
  const c = engine.config;
  return (['microsoft', 'orcid'] as Outside[]).filter((k) => c?.[k]);
}

export async function outsideStart(kind: Outside, mode: Mode): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const { url } = await api<{ url: string }>('POST', `/auth/${kind}/start`, { challenge, path: location.pathname });
  sessionStorage.setItem(KEY, JSON.stringify({ kind, mode, verifier }));
  location.assign(url);
}

const HASH = /^#signin(-error)?=(microsoft|orcid)\.([A-Za-z0-9_-]{1,200})$/;
const kept = (): { kind?: Outside; mode?: Mode; verifier?: string } => {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
};

/** Whether the page has just come back from a service for this purpose (without taking the result). */
export const outsideBack = (mode: Mode): boolean => HASH.test(location.hash) && kept().mode === mode;

/**
 * Takes the result out of the address, once. Null: the page did not come back from a service for this purpose.
 * A result that this tab did not ask for is dropped without a word.
 */
export function outsideReturn(mode: Mode): OutsideProof | { error: string } | null {
  const m = HASH.exec(location.hash);
  if (!m) return null;
  const k = kept();
  // Kept for the other screen. The sign-in screen leaves it alone (it may only be showing for a moment while the
  // app opens); inside the app a result meant for signing in is of no use and goes out of the address.
  if (k.mode && k.mode !== mode && mode === 'login') return null;
  const mine = !k.mode || k.mode === mode;
  history.replaceState(null, '', location.pathname + location.search);
  sessionStorage.removeItem(KEY);
  const kind = m[2] as Outside;
  if (!mine || !k.verifier || k.kind !== kind) return null;
  if (m[1]) return { error: m[3] === 'denied' ? `${OUTSIDE_NAME[kind]} was not allowed to confirm who you are, so nothing was changed.` : `Signing in with ${OUTSIDE_NAME[kind]} did not work. Try again.` };
  return { kind, ticket: m[3]!, verifier: k.verifier };
}
