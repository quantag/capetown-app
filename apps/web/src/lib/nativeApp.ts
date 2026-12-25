// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The page inside the CapeTown app for iPhone and iPad (apps/ios). The app shows this same site in a window of
// its own and tells the page so with `window.capetownApp`. The page may ask the app for a few things that a page
// cannot do there by itself; the whole list is in apps/ios (Bridge in MainViewController.swift). Today that is
// one thing: Google's sign-in, which Google refuses inside an app's own window and iOS offers as a system sheet.
// In a browser none of this exists and every function here says "no".

import { sha256 } from '@noble/hashes/sha2.js';

interface Channel {
  postMessage(message: unknown): Promise<unknown>;
}

/** The app this page runs in, or null in a browser. */
export function nativeApp(): { platform: 'ios'; version: string } | null {
  const a = (window as any).capetownApp;
  return a && a.platform === 'ios' && typeof a.version === 'string' ? a : null;
}

function channel(): Channel | null {
  if (!nativeApp()) return null;
  const c = (window as any).webkit?.messageHandlers?.capetown;
  return c && typeof c.postMessage === 'function' ? c : null;
}

/** True when "Continue with Google" must go through the app: we are in the app and the server knows the app's Google client. */
export function nativeGoogle(iosClientId: string | undefined): iosClientId is string {
  return !!iosClientId && !!channel();
}

/**
 * Opens the system's Google sign-in sheet. Resolves with Google's ID token (the same kind of token Google's button
 * gives the page in a browser), or null when the person closed the sheet. Must be called from a tap.
 */
export async function nativeGoogleSignIn(iosClientId: string): Promise<string | null> {
  const c = channel();
  if (!c) throw new Error('Google sign-in is not available here.');
  let answer: any;
  try {
    answer = await c.postMessage({ t: 'google', clientId: iosClientId });
  } catch (e: any) {
    // The app's own words for the person ("Check the connection and try again").
    throw new Error(typeof e?.message === 'string' && e.message ? e.message : 'Google sign-in did not work. Try again.');
  }
  if (answer?.cancelled) return null;
  if (typeof answer?.credential !== 'string' || !answer.credential) throw new Error('Google sign-in did not work. Try again.');
  return answer.credential;
}

// ---------- notices, calls and sharing ----------
// The app never calls into the page. What happens on its side (the person answered on the lock screen, something was
// shared) the page learns by asking `next` and waiting: the app answers when there is something to say.

export type NativeEvent =
  /** The person answered, declined or ended a call on the phone's own call screen. */
  | { e: 'answer' | 'end'; callId: string }
  | { e: 'mute'; callId: string; on: boolean }
  /** A push rang the phone for this call, perhaps while the app is out of sight: look what has come. */
  | { e: 'wake'; callId: string }
  /** Something was shared to CapeTown from another app. */
  | { e: 'shared' };

let can: ReadonlySet<string> = new Set();
/** What this build of the app offers beyond the sign-in: 'push', 'calls', 'share'. Empty in a browser and until the app has answered. */
export const nativeCan = (what: 'push' | 'calls' | 'share') => can.has(what);

async function ask<T = any>(message: object): Promise<T> {
  const c = channel();
  if (!c) throw new Error('Not available here.');
  return (await c.postMessage(message)) as T;
}

const eventListeners = new Set<(e: NativeEvent) => void>();
/** Things that happened before anybody listened (the app was started by answering a call). */
let early: NativeEvent[] = [];
export function onNativeEvent(f: (e: NativeEvent) => void): () => void {
  eventListeners.add(f);
  return () => { eventListeners.delete(f); };
}
/** For the window that shows calls: what happened before it was there. Call it once it listens. */
export function takeEarlyEvents(): NativeEvent[] { const l = early; early = []; kept = false; return l; }
let kept = true;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** False for a call started by an older version of the page, whose ids had another form: that one rings in the page. */
export const canRingPhone = (callId: string) => UUID.test(callId);

const phoneIds = new Map<string, string>();
/**
 * The id a call has on this device's call screen: each device has another one, so that Apple cannot see from the
 * pushes which phones belong together. The server makes the same one (wakeup.ts in apps/server).
 */
export function phoneCallId(callId: string, deviceId: string): string {
  const text = `capetown call ${callId} ${deviceId}`;
  let id = phoneIds.get(text);
  if (!id) {
    const h = sha256(new TextEncoder().encode(text)).slice(0, 16);
    h[6] = (h[6] & 0x0f) | 0x80; h[8] = (h[8] & 0x3f) | 0x80;
    id = [...h].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    if (phoneIds.size > 200) phoneIds.clear();
    phoneIds.set(text, id);
  }
  return id;
}
function eventFrom(x: any): NativeEvent | null {
  if (x?.e === 'shared') return { e: x.e };
  if ((x?.e === 'wake' || x?.e === 'answer' || x?.e === 'end' || x?.e === 'mute') && typeof x.callId === 'string' && UUID.test(x.callId)) return x.e === 'mute' ? { e: 'mute', callId: x.callId, on: x.on === true } : { e: x.e, callId: x.callId };
  return null;
}

let ready: Promise<void> | null = null;
/** Once, at the start of the page: asks what the app can do and starts to listen. In a browser it does nothing. */
export function startNative(): Promise<void> {
  return (ready ??= (async () => {
    if (!channel()) return;
    try {
      const hello = await ask({ t: 'hello' });
      if (Array.isArray(hello?.can)) can = new Set(hello.can.filter((x: unknown) => typeof x === 'string'));
    } catch { return; }
    if (can.has('calls') || can.has('share')) void listen();
  })());
}
async function listen() {
  let failures = 0;
  while (failures < 20) {
    try {
      const e = eventFrom(await ask({ t: 'next' }));
      failures = 0;
      if (!e) continue;
      if (kept && e.e !== 'shared') early = [...early, e].slice(-20);
      for (const f of [...eventListeners]) f(e);
      // Rung by a push while this page shows the sign-in form or waits to be approved: nobody here can take the call.
      if (kept && e.e === 'wake') setTimeout(() => { if (kept) nativeCall('over', e.callId); }, 12_000);
    } catch { failures++; await new Promise((r) => setTimeout(r, 1000)); }
  }
}

export interface NativePush { state: 'on' | 'off' | 'ask'; alert: string | null; voip: string | null }
/** This phone's push addresses. `prompt`: ask the person for permission if they were not asked yet (from a tap only). */
export async function nativePush(prompt = false): Promise<NativePush> {
  const r = await ask({ t: 'push', prompt });
  const token = (x: unknown) => (typeof x === 'string' && /^[0-9a-f]{64,200}$/.test(x) ? x : null);
  return { state: r?.state === 'on' ? 'on' : r?.state === 'off' ? 'off' : 'ask', alert: token(r?.alert), voip: token(r?.voip) };
}

/**
 * Tells the phone's call screen about a call. `ring`: it rings, with this name (empty: App Lock is closed and the
 * screen must not say who). `joined`: this device is in the call now. `over`: it stopped ringing or ended.
 */
export function nativeCall(state: 'ring' | 'joined' | 'over' | 'mute', callId: string, o: { name?: string; video?: boolean; on?: boolean } = {}): void {
  if (!nativeCan('calls') || !UUID.test(callId)) return;
  ask({ t: 'call', state, callId, name: (o.name ?? '').slice(0, 80), video: !!o.video, on: !!o.on }).catch(() => {});
}

/** What another app shared to CapeTown, read from the app piece by piece; it is deleted there once it is here. */
export async function nativeShared(): Promise<{ text: string; files: File[] } | null> {
  if (!nativeCan('share')) return null;
  const s = await ask({ t: 'share' });
  if (!s || typeof s.text !== 'string' || !Array.isArray(s.files)) return null;
  const files: File[] = [];
  for (const [i, f] of s.files.slice(0, 10).entries()) {
    const size = Number(f?.size) || 0, parts: Uint8Array<ArrayBuffer>[] = [];
    let at = 0;
    while (at < size) {
      const chunk: unknown = await ask({ t: 'share-read', file: i, at });
      if (typeof chunk !== 'string' || !chunk) break;
      const bytes = Uint8Array.from(atob(chunk), (c) => c.charCodeAt(0));
      parts.push(bytes); at += bytes.length;
    }
    if (at === size && size > 0) files.push(new File(parts, String(f.name || 'file').slice(0, 200), { type: String(f.type || 'application/octet-stream') }));
  }
  await ask({ t: 'share-done' }).catch(() => {});
  return s.text || files.length ? { text: s.text.slice(0, 4000), files } : null;
}
