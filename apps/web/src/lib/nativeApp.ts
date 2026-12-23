// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The page inside the CapeTown app for iPhone and iPad (apps/ios). The app shows this same site in a window of
// its own and tells the page so with `window.capetownApp`. The page may ask the app for a few things that a page
// cannot do there by itself; the whole list is in apps/ios (Bridge in MainViewController.swift). Today that is
// one thing: Google's sign-in, which Google refuses inside an app's own window and iOS offers as a system sheet.
// In a browser none of this exists and every function here says "no".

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
