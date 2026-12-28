// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dbName } from '../accounts';

/**
 * A log of what the device's check (Windows Hello, Face ID, a fingerprint) was asked and what it answered, for finding
 * out why it fails on some device. It stays on the device, in the browser's storage, and goes nowhere by itself: the
 * person reads it in the Vault and copies it if they want to show it to somebody.
 *
 * RULE: never in it are the key a check gives out (the PRF result), a salt, a challenge, a password, a recovery code, a
 * whole passkey id or the account's name. Of a passkey only the first signs of its id, to tell two apart.
 */
const KEY = () => `${dbName()}.vault-facelog`, LINES = 300, LINE_MAX = 600;
type Line = { t: number; s: string };
const read = (): Line[] => { try { const x = JSON.parse(localStorage.getItem(KEY()) ?? '[]'); return Array.isArray(x) ? x.filter((l) => l && typeof l.t === 'number' && typeof l.s === 'string') : []; } catch { return []; } };
export const logged = new Set<() => void>();
export function faceLog(step: string, what: Record<string, unknown> = {}): void {
  try {
    const s = `${step} ${Object.entries(what).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(' ')}`.trim().slice(0, LINE_MAX);
    localStorage.setItem(KEY(), JSON.stringify([...read(), { t: Date.now(), s }].slice(-LINES)));
    logged.forEach((f) => f());
  } catch { /* private mode, or full: the log is not worth an error */ }
}
export const faceLogText = (): string => read().map((l) => `${new Date(l.t).toISOString()} ${l.s}`).join('\n');
export const faceLogHas = (): boolean => read().length > 0;
/** Sign-out and "erase this device": the log and the marks about this device's check go with everything else. */
export function faceMarksClear(): void { try { for (const k of ['vault-face-begun', 'vault-noface']) localStorage.removeItem(`${dbName()}.${k}`); } catch { /* nothing kept */ } faceLogClear(); }
export function faceLogClear(): void { try { localStorage.removeItem(KEY()); } catch { /* nothing to clear */ } logged.forEach((f) => f()); }

export const focused = (): boolean | undefined => { try { return document.hasFocus(); } catch { return undefined; } };
const short = (id: ArrayBuffer | undefined) => (id ? [...new Uint8Array(id).slice(0, 4)].map((x) => x.toString(16).padStart(2, '0')).join('') + `…(${id.byteLength})` : 'none');
export const errorOf = (e: any) => ({ error: String(e?.name ?? 'Error'), text: String(e?.message ?? e).slice(0, 300) });
/** What a made passkey says about itself. */
export function madeOf(c: PublicKeyCredential): Record<string, unknown> {
  try { return made(c); } catch (e) { return errorOf(e); }
}
function made(c: PublicKeyCredential) {
  const r = c.response as AuthenticatorAttestationResponse, x = c.getClientExtensionResults() as any;
  let alg: unknown, transports: unknown, flags: unknown;
  try { alg = r.getPublicKeyAlgorithm?.(); } catch { /* older browser */ }
  try { transports = r.getTransports?.(); } catch { /* older browser */ }
  try { const d = new Uint8Array(r.getAuthenticatorData?.() ?? new ArrayBuffer(0)); if (d.length > 32) flags = `0x${d[32].toString(16)}`; } catch { /* older browser */ }
  return { id: short(c.rawId), by: c.authenticatorAttachment ?? 'unknown', alg, transports, flags, prfEnabled: x?.prf?.enabled, prfAtOnce: x?.prf?.results?.first ? 'yes' : undefined, credProps: x?.credProps };
}
/** What an answer of a passkey says about itself. Whether a key came, never the key. */
export function answerOf(a: PublicKeyCredential): { id?: string; prf: string } & Record<string, unknown> {
  try { return answer(a); } catch (e) { return { ...errorOf(e), prf: 'unknown' }; }
}
function answer(a: PublicKeyCredential) {
  const r = a.response as AuthenticatorAssertionResponse, x = a.getClientExtensionResults() as any, out = x?.prf?.results?.first;
  let flags: unknown; try { const d = new Uint8Array(r.authenticatorData); if (d.length > 32) flags = `0x${d[32].toString(16)}`; } catch { /* nothing */ }
  return { id: short(a.rawId), by: a.authenticatorAttachment ?? 'unknown', flags, prf: out ? `yes(${out.byteLength ?? out.buffer?.byteLength})` : x?.prf ? 'empty' : 'none' };
}
/** The browser, the system and what they say they can do. Written once before a try. */
export async function faceLogDevice(rp: string): Promise<void> {
  const P = typeof PublicKeyCredential === 'undefined' ? null : (PublicKeyCredential as any), n = navigator as any;
  let high: any = null, caps: any = null, uvpaa: unknown = null, cond: unknown = null;
  try { high = await n.userAgentData?.getHighEntropyValues?.(['platform', 'platformVersion', 'architecture', 'bitness', 'fullVersionList', 'model']); } catch { /* not given */ }
  try { caps = await P?.getClientCapabilities?.(); } catch (e) { caps = errorOf(e); }
  try { uvpaa = await P?.isUserVerifyingPlatformAuthenticatorAvailable?.(); } catch (e) { uvpaa = errorOf(e); }
  try { cond = await P?.isConditionalMediationAvailable?.(); } catch { /* not given */ }
  faceLog('device', {
    ua: navigator.userAgent, platform: high?.platform, platformVersion: high?.platformVersion, arch: high?.architecture, bits: high?.bitness,
    browser: (high?.fullVersionList ?? []).filter((b: any) => !/Not/.test(b.brand)).map((b: any) => `${b.brand} ${b.version}`).join(', '),
    page: location.origin, rp, secure: window.isSecureContext, focus: document.hasFocus(), frame: window.top !== window.self,
  });
  faceLog('abilities', { webauthn: !!P, platformCheck: uvpaa, autofill: cond, signalUnknown: typeof P?.signalUnknownCredential === 'function', capabilities: caps ?? 'not told' });
}

// ---------- tries, each on a press ----------
export type Try = { id: string; name: string; says: string; algs: number[]; platform: boolean; prfAtMake: boolean; loose?: boolean; own?: boolean };
/** Each makes a passkey for testing only, uses it once plainly and once for a key, and asks the browser to take it out again. */
export const TRIES: Try[] = [
  { id: 'vault', name: 'Test 1: as the Vault asks', says: 'This device, ES256 or RS256, with a key.', algs: [-7, -257], platform: true, prfAtMake: true },
  { id: 'rsa', name: 'Test 2: RSA key only', says: 'This device, RS256 alone, with a key.', algs: [-257], platform: true, prfAtMake: true },
  { id: 'ec', name: 'Test 3: elliptic key only', says: 'This device, ES256 alone, with a key.', algs: [-7], platform: true, prfAtMake: true },
  { id: 'plain', name: 'Test 4: no key asked when it is made', says: 'This device, as most sites make a passkey; the key is asked only afterwards.', algs: [-7, -257], platform: true, prfAtMake: false },
  { id: 'any', name: 'Test 5: any place for the passkey', says: 'The browser offers where to keep it: its own password manager, a phone or a security key.', algs: [-7, -257], platform: false, prfAtMake: true },
  { id: 'loose', name: 'Test 6: as a simple test site asks', says: 'Any place, the check and a kept passkey only preferred, no key asked when it is made.', algs: [-7, -257], platform: false, prfAtMake: false, loose: true },
  { id: 'own', name: 'Test 7: a passkey of this page\'s own address', says: 'As the Vault asks, but the passkey belongs to the address in the address bar. It differs from Test 1 only where the Vault\'s passkey belongs to another address of GateCape.', algs: [-7, -257], platform: true, prfAtMake: true, own: true },
];
const rand = (n = 32) => crypto.getRandomValues(new Uint8Array(n));
export async function faceTry(t: Try, vaultRp: string): Promise<boolean> {
  const rp = t.own ? location.hostname : vaultRp;
  await faceLogDevice(rp);
  const sel: AuthenticatorSelectionCriteria = { ...(t.platform ? { authenticatorAttachment: 'platform' as const } : {}), ...(t.loose ? { userVerification: 'preferred' as const, residentKey: 'preferred' as const } : { userVerification: 'required' as const, residentKey: 'required' as const, requireResidentKey: true }) };
  faceLog(`[${t.id}] make asked`, { rp, algs: t.algs, selection: sel, prf: t.prfAtMake, attestation: 'none' });
  let c: PublicKeyCredential | null;
  try {
    c = (await navigator.credentials.create({ publicKey: {
      challenge: rand(), rp: { name: 'GateCape check', id: rp }, user: { id: rand(), name: `GateCape check ${t.id}`, displayName: `GateCape check ${t.id}` },
      pubKeyCredParams: t.algs.map((alg) => ({ type: 'public-key' as const, alg })), authenticatorSelection: sel, attestation: 'none',
      extensions: { credProps: true, ...(t.prfAtMake ? { prf: {} } : {}) } as AuthenticationExtensionsClientInputs,
    } })) as PublicKeyCredential | null;
  } catch (e) { faceLog(`[${t.id}] make FAILED`, errorOf(e)); return false; }
  if (!c) { faceLog(`[${t.id}] make gave nothing`); return false; }
  faceLog(`[${t.id}] made`, madeOf(c));
  const transports = (() => { try { return (c!.response as AuthenticatorAttestationResponse).getTransports?.() as AuthenticatorTransport[] | undefined; } catch { return undefined; } })();
  const use = async (name: string, prf: boolean, hint: boolean): Promise<boolean> => {
    faceLog(`[${t.id}] ${name} asked`, { rp, prf, transports: hint ? transports ?? [] : 'not named' });
    try {
      const a = (await navigator.credentials.get({ publicKey: {
        challenge: rand(), rpId: rp, userVerification: t.loose ? 'preferred' : 'required',
        allowCredentials: [{ type: 'public-key', id: c!.rawId, ...(hint && transports?.length ? { transports } : {}) }],
        ...(prf ? { extensions: { prf: { eval: { first: rand() } } } as AuthenticationExtensionsClientInputs } : {}),
      } })) as PublicKeyCredential | null;
      if (!a) { faceLog(`[${t.id}] ${name} gave nothing`); return false; }
      const said = answerOf(a); faceLog(`[${t.id}] ${name} answered`, said);
      return !prf || said.prf.startsWith('yes');
    } catch (e) { faceLog(`[${t.id}] ${name} FAILED`, errorOf(e)); return false; }
  };
  const plain = await use('use without a key', false, true);
  const key = await use('use for a key', true, true);
  const bare = key ? true : await use('use for a key, no transports named', true, false);
  try { await (PublicKeyCredential as any).signalUnknownCredential?.({ rpId: rp, credentialId: btoa(String.fromCharCode(...new Uint8Array(c.rawId))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }); faceLog(`[${t.id}] the test passkey was given back`); }
  catch (e) { faceLog(`[${t.id}] the test passkey stays in the list`, errorOf(e)); }
  faceLog(`[${t.id}] RESULT`, { plain, key: key || bare, onlyWithoutTransports: !key && bare ? true : undefined });
  return key || bare;
}
