// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError } from './api';
import { SITE_URL } from './site';

/**
 * Passkeys (Face ID, Touch ID, Windows Hello, a security key). The server checks every response; this file only
 * talks to the browser's WebAuthn dialog. The library is loaded when first needed.
 */
const lib = () => import('@simplewebauthn/browser');

export interface PasskeyInfo { id: string; name: string; createdAt: string; lastUsed: string | null }
export interface PasskeyList { passkeys: PasskeyInfo[]; recoveryCodesLeft: number }

export const passkeysSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential;

/** The browser's own messages are technical; these are the two cases people actually hit. */
function friendly(e: any): Error {
  if (e instanceof ApiError) return e;
  if (e?.name === 'NotAllowedError') return new Error('Cancelled, or the passkey prompt timed out.');
  if (e?.name === 'InvalidStateError') return new Error('This device already has a passkey for your account.');
  // The passkeys belong to capetown-app.site. At the new address the browser has to ask that site first (its
  // /.well-known/webauthn), which not every browser can do.
  if (e?.name === 'SecurityError') return new Error(`This browser cannot use your passkey at this address yet. Use a recovery code, or open ${new URL(SITE_URL).host}/app#stay in a new tab.`);
  return e instanceof Error ? e : new Error(String(e));
}

export const listPasskeys = () => api<PasskeyList>('GET', '/passkeys');

/** Proves it's me with a passkey, for the next few minutes of sensitive actions. */
export async function confirmWithPasskey(): Promise<void> {
  try {
    const { startAuthentication } = await lib();
    const optionsJSON = await api('POST', '/auth/confirm/options');
    await api('POST', '/auth/confirm', { response: await startAuthentication({ optionsJSON }) });
  } catch (e) {
    throw friendly(e);
  }
}
export const confirmWithCode = (code: string) => api('POST', '/auth/confirm', { code });

/** Runs an action; if the server wants a fresh confirmation first, asks for the passkey and tries once more. */
export async function withConfirm<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (e) {
    if (!(e instanceof ApiError) || e.body?.code !== 'confirm_required') throw e;
    await confirmWithPasskey();
    return action();
  }
}

/** Adds a passkey. The first one also returns the recovery codes, which are shown only once. */
export async function addPasskey(name: string): Promise<string[] | undefined> {
  try {
    const { startRegistration } = await lib();
    return await withConfirm(async () => {
      const optionsJSON = await api('POST', '/passkeys/register/options');
      const response = await startRegistration({ optionsJSON });
      return (await api<{ recoveryCodes?: string[] }>('POST', '/passkeys/register/verify', { response, name })).recoveryCodes;
    });
  } catch (e) {
    throw friendly(e);
  }
}
export const removePasskey = (id: string) => withConfirm(() => api('DELETE', `/passkeys/${encodeURIComponent(id)}`));
export const renamePasskey = (id: string, name: string) => api('POST', `/passkeys/${encodeURIComponent(id)}/name`, { name });
export const newRecoveryCodes = () => withConfirm(() => api<{ recoveryCodes: string[] }>('POST', '/passkeys/recovery-codes')).then((r) => r.recoveryCodes);

/** Sign-in assertion: with a ticket it is the second step after Google, without one the passkey signs in alone. */
export async function passkeyAssertion(ticket?: string): Promise<{ token: string; user: any }> {
  try {
    const { startAuthentication } = await lib();
    const optionsJSON = await api('POST', '/auth/passkey/options', { ticket });
    return await api('POST', '/auth/passkey/verify', { response: await startAuthentication({ optionsJSON }), ticket });
  } catch (e) {
    throw friendly(e);
  }
}
