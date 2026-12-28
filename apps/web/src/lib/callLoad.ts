// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The calls part (lib/call.ts, the call screen and the call library under them) is a third of the app's code and
 * is needed only in a call. It is not in the first download: it is fetched in the background soon after the app
 * has started (preloadCalls), so that it is there before anybody rings, and whoever needs it earlier waits for
 * that same fetch. What must answer at once and without the library lives here.
 */
import type { CallState } from './call';

type CallLib = typeof import('./call');
let lib: Promise<CallLib> | null = null;
let tries = 0;
/** The calls part, fetched once. A fetch that failed (no connection at that moment) is tried again on the next ask. */
export function callLib(): Promise<CallLib> {
  return (lib ??= import('./call').catch((e) => { lib = null; throw e; }));
}
/** The call screen, fetched together with the calls part. */
export function callScreen(): Promise<typeof import('../ui/CallView')> { return import('../ui/CallView'); }

/**
 * Fetches the calls part in the background: at once when a call is already ringing, otherwise a moment after the
 * start so that it does not compete with the chat list. With a poor connection it keeps trying, each time later.
 */
export function preloadCalls(soon = false): void {
  if (lib) return;
  const go = () => {
    callLib().then(() => { void callScreen().catch(() => {}); }, () => {
      const wait = Math.min(60_000, 2000 * 2 ** tries++);
      setTimeout(go, wait);
    });
  };
  if (soon) go(); else setTimeout(go, 1500);
}

export const joinCall: CallLib['joinCall'] = async (...a) => {
  // The screen is fetched beside the part itself, so that it is there when the call is.
  const [l] = await Promise.all([callLib(), callScreen().catch(() => null)]);
  return l.joinCall(...a);
};
export const leaveCall: CallLib['leaveCall'] = async (...a) => (await callLib()).leaveCall(...a);
/** Has the people of a call counted again (lib/call.ts sets `people` on the state). */
export function refreshPeople(state: CallState) { (state as any).people?.(); }

/** Whether this browser can encrypt a call end to end (the same test the call library makes). */
export function callsSupported(): boolean {
  const w = typeof window !== 'undefined' ? (window as any) : undefined;
  return !!w && (typeof w.RTCRtpScriptTransform !== 'undefined' || (typeof w.RTCRtpSender !== 'undefined' && typeof w.RTCRtpSender.prototype.createEncodedStreams !== 'undefined'));
}

/**
 * A game's voice (lib/gameRoom.ts) is a call beside the ordinary ones: it gives way when an ordinary call is
 * joined, and it does not start while one is running.
 */
export const beforeCall = new Set<() => void>();
let running = 0;
export const callsRunning = (): number => running;
/** lib/call.ts counts the ordinary calls that are being joined or running. */
export const countCall = (by: 1 | -1) => { running += by; };
