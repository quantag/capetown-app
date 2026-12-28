// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, unb64 } from '../bytes';
import { nativeApp } from '../nativeApp';
import { PAST_APP_URL, SITE_URL } from '../site';
import { answerOf, errorOf, faceLog, focused, madeOf } from './facelog';

/**
 * The fingerprint or face check, the first half of opening the Vault. It is a passkey used for its PRF: after the check
 * the device gives out a value that nothing else can give, and the device secret is wrapped with it (crypto.ts). So the
 * check is not a question that code could answer "yes" to; without it there is no key. The system may take the phone's
 * code or the computer's PIN in place of a finger or a face, and a page can't forbid that or see it. That is one reason
 * why the master password is asked for as well.
 *
 * The passkey has a random user id of its own. With the account's id it could take the place of the passkey for
 * signing in. The server never hears of it. It is `residentKey: required` because Android gives a PRF only then.
 */
type Prf = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } };
/**
 * The address the passkey belongs to. The passkeys for signing in belong to the old address, also when they are used at
 * the new one; the Vault's would be offered there at every sign-in, where it is worth nothing. So at the old address
 * (where the Windows program still opens) the Vault's passkey belongs to getcapetown.app, which allows that in its
 * /.well-known/webauthn. That name stays, whatever address comes later: another one would shut the Vaults made there.
 * Everywhere else the passkey belongs to the page's own address.
 */
const SIGN_IN_RP = new URL(SITE_URL).hostname;
export const rpId = () => (location.hostname.replace(/^www\./, '') === SIGN_IN_RP ? new URL(PAST_APP_URL).hostname : location.hostname);
export const faceMaybe = async (): Promise<boolean> =>
  typeof PublicKeyCredential !== 'undefined' && !nativeApp() && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false)) === true;

/** A clear no, where nothing went wrong while asking: only then may something be deleted because of it. */
export const faceNever = async (): Promise<boolean> =>
  typeof PublicKeyCredential === 'undefined' || !!nativeApp() || (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => null)) === false;

/** What the person knows this check as. */
export function faceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID or Touch ID';
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return 'fingerprint or face';
}
export class FaceCancelled extends Error {}
const cancelled = (e: any) => { if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return new FaceCancelled('Cancelled.'); return e instanceof Error ? e : new Error(String(e)); };

/** Passkeys made here of which the device said at once that it gives no key with them. */
const noKey = new Set<string>();
export const saidNoKey = (cred: string) => noKey.has(cred);
const url64 = (b: string) => b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** A passkey that was made and is of no use: where the browser can, it is taken out of the person's list of passkeys. Nothing is lost if it can't. */
export function dropFace(cred: string): void {
  try { void (PublicKeyCredential as any).signalUnknownCredential?.({ rpId: rpId(), credentialId: url64(cred) })?.catch?.(() => {}); } catch { /* an older browser */ }
}
/** `name`: what the person sees it as among their passkeys. The SSH client has one of its own. */
export async function makeFace(account: string, name = 'GateCape Vault', called?: string): Promise<string> {
  // In the system's list of passkeys: which Vault, of which account.
  const shown = called && !called.includes(account) ? `${called} (${account})` : called || `${name} (${account})`;
  try {
    faceLog('make asked', { for: name, rp: rpId(), algs: [-7, -257], attachment: 'platform', userVerification: 'required', residentKey: 'required', prf: true, focus: focused() });
    const c = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name, id: rpId() },
        user: { id: crypto.getRandomValues(new Uint8Array(32)), name: shown, displayName: shown },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'required', requireResidentKey: true },
        attestation: 'none',
        extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (!c) { faceLog('make gave nothing'); throw new FaceCancelled('Cancelled.'); }
    faceLog('made', madeOf(c));
    // A clear no at once (Windows Hello before its update of 2026, for one): then it is not asked for a key at all, which there ends in an error of the system.
    if ((c.getClientExtensionResults() as Prf | undefined)?.prf?.enabled === false) noKey.add(b64(c.rawId));
    return b64(c.rawId);
  } catch (e) { if (!(e instanceof FaceCancelled)) faceLog('make FAILED', errorOf(e)); throw cancelled(e); }
}
/** Runs the check. Null: this browser or device gives no PRF, so it can't guard the Vault. */
export async function askFace(cred: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  // Windows Hello says at making that it gives no key (prf.enabled false) and gives one all the same when it is used: seen on
  // Windows 11 from the update of February 2026 on. So that answer is not believed; the passkey is asked once.
  if (noKey.has(cred)) faceLog('it said at making that it gives no key; asked all the same');
  try {
    faceLog('use asked', { rp: rpId(), prf: true, transports: ['internal'], userVerification: 'required', focus: focused() });
    const a = (await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: rpId(), userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: unb64(cred), transports: ['internal'] }],
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (a) faceLog('use answered', answerOf(a)); else faceLog('use gave nothing');
    const out = (a?.getClientExtensionResults() as Prf | undefined)?.prf?.results?.first;
    if (!out) return null;
    const raw = out instanceof ArrayBuffer ? new Uint8Array(out) : new Uint8Array(out.buffer as ArrayBuffer, out.byteOffset, out.byteLength);
    return raw.length === 32 ? raw.slice() : null;
  } catch (e) { faceLog('use FAILED', errorOf(e)); throw cancelled(e); }
}
