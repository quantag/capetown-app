// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { forgetPlain, kvGet, kvSet } from './storage';

/**
 * App Lock: a passcode (and, if set up, the device's fingerprint or face check) in front of the app on this
 * device. It is a screen lock: it keeps out someone who picks up the unlocked phone or computer. It does not
 * re-encrypt the stored chats, so it is no protection against someone who can copy this browser's data and
 * knows how to read it. The passcode is never stored, only a slow salted hash of it.
 */
export interface LockConfig {
  salt: string;
  hash: string;
  /** Minutes without use before the app locks; 0 locks only when the app is closed or reloaded. */
  idle: number;
  /** A local passkey for unlocking: credential id and public key (SPKI), both base64. */
  cred?: { id: string; pub: string; alg: number };
  fails: number;
  until: number;
}
export const IDLE_CHOICES = [1, 5, 15, 60, 0] as const;
const KEY = 'applock';
const ITER = 310_000;
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let config: LockConfig | null = null;
let locked = false;
let lastUse = Date.now();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const onLock = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const isLocked = () => locked;
export const lockConfig = () => config;

async function derive(passcode: string, salt: Uint8Array): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITER }, k, 256));
}
const save = async () => { await kvSet(KEY, config); emit(); };

/** Called once at start, before anything is shown: a device with App Lock starts locked. */
export async function loadLock(): Promise<void> {
  config = (await kvGet<LockConfig>(KEY)) ?? null;
  locked = !!config;
  emit();
}

export async function enableLock(passcode: string, idle: number): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  config = { salt: b64(salt), hash: await derive(passcode, salt), idle, fails: 0, until: 0, cred: config?.cred };
  lastUse = Date.now();
  await save();
}
export async function disableLock(): Promise<void> {
  config = null;
  locked = false;
  await kvSet(KEY, null);
  emit();
}
export async function setIdle(idle: number): Promise<void> {
  if (!config) return;
  config.idle = idle;
  await save();
}

export function lockNow() {
  if (!config || locked) return;
  locked = true;
  forgetPlain();
  emit();
}

/** Seconds left before another try is allowed. Wrong passcodes slow things down: 5 free tries, then 30 s, doubling. */
export const waitSeconds = () => Math.max(0, Math.ceil(((config?.until ?? 0) - Date.now()) / 1000));

let checking = false;
export async function checkPasscode(passcode: string): Promise<boolean> {
  // One check at a time, so two quick submits can't share one count.
  if (!config || waitSeconds() > 0 || checking) return false;
  checking = true;
  try {
    return await checkInner(passcode);
  } finally {
    checking = false;
  }
}
async function checkInner(passcode: string): Promise<boolean> {
  if (!config) return false;
  const ok = (await derive(passcode, unb64(config.salt))) === config.hash;
  if (ok) {
    config.fails = 0;
    config.until = 0;
  } else {
    config.fails++;
    if (config.fails >= 5) config.until = Date.now() + Math.min(3600, 30 * 2 ** (config.fails - 5)) * 1000;
  }
  await save();
  return ok;
}
export async function unlock(passcode: string): Promise<boolean> {
  if (!(await checkPasscode(passcode))) return false;
  opened();
  return true;
}
function opened() {
  locked = false;
  lastUse = Date.now();
  emit();
}

// ---------- fingerprint / face: a passkey that never leaves this device and is checked right here ----------
export const biometricsSupported = async () =>
  typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false)) === true;

export async function addBiometric(accountName: string): Promise<void> {
  if (!config) throw new Error('Turn on App Lock first.');
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'GateCape App Lock', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `App Lock (${accountName})`, displayName: `App Lock (${accountName})` },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  const r = c?.response as AuthenticatorAttestationResponse | undefined;
  const pub = r?.getPublicKey?.();
  if (!c || !r || !pub) throw new Error('This device did not offer a fingerprint or face check.');
  config.cred = { id: b64(c.rawId), pub: b64(pub), alg: r.getPublicKeyAlgorithm() };
  await save();
}
export async function removeBiometric(): Promise<void> {
  if (!config) return;
  delete config.cred;
  await save();
}

/** ECDSA signatures from WebAuthn are DER; WebCrypto wants the two numbers side by side. */
function derToRaw(der: Uint8Array): Uint8Array {
  let o = 2;
  if (der[1] & 0x80) o += der[1] & 0x7f;
  const int = () => { o++; const len = der[o++]; let v = der.slice(o, o + len); o += len; while (v.length > 32 && v[0] === 0) v = v.slice(1); const out = new Uint8Array(32); out.set(v, 32 - v.length); return out; };
  const r = int(), s = int();
  const out = new Uint8Array(64); out.set(r); out.set(s, 32);
  return out;
}

export async function unlockWithBiometric(): Promise<boolean> {
  const cred = config?.cred;
  if (!cred) return false;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const a = (await navigator.credentials.get({
    publicKey: { challenge, rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: unb64(cred.id) }], userVerification: 'required' },
  })) as PublicKeyCredential | null;
  const r = a?.response as AuthenticatorAssertionResponse | undefined;
  if (!a || !r) return false;
  // Checked here, on the device: right challenge and site, the user was verified, and the signature fits the stored key.
  const client = JSON.parse(new TextDecoder().decode(r.clientDataJSON));
  const auth = new Uint8Array(r.authenticatorData);
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
  if (client.type !== 'webauthn.get' || client.origin !== location.origin) return false;
  if (client.challenge !== b64(challenge).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')) return false;
  if (!rpHash.every((x, i) => x === auth[i]) || (auth[32] & 0x05) !== 0x05) return false;
  const signed = new Uint8Array([...auth, ...new Uint8Array(await crypto.subtle.digest('SHA-256', r.clientDataJSON))]);
  const sig = new Uint8Array(r.signature);
  let ok = false;
  if (cred.alg === -7) {
    const key = await crypto.subtle.importKey('spki', unb64(cred.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(sig) as BufferSource, signed);
  } else if (cred.alg === -257) {
    const key = await crypto.subtle.importKey('spki', unb64(cred.pub), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signed);
  }
  if (ok) opened();
  return ok;
}

/** After the account's owner proved who they are again (sign-in): the passcode is cleared, nothing else is touched. */
export async function resetLockAfterSignIn(): Promise<void> {
  await disableLock();
}

// ---------- locking by time ----------
export function startLockTimer() {
  const check = () => {
    if (config && !locked && config.idle > 0 && Date.now() - lastUse > config.idle * 60_000 && !busy()) lockNow();
  };
  // The time is looked at first: after a sleep the first press or scroll comes before the timer, and must not revive it.
  const used = () => { check(); if (!locked) lastUse = Date.now(); };
  for (const e of ['pointerdown', 'keydown', 'touchstart', 'touchmove', 'wheel'] as const) window.addEventListener(e, used, { capture: true, passive: true });
  setInterval(check, 5000);
  document.addEventListener('visibilitychange', check);
}
/** A running call keeps the app open. */
let busy: () => boolean = () => false;
export const setLockBusyCheck = (f: () => boolean) => (busy = f);
