// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A page opened by a link in another app often shows in that app's own small browser. Passkeys do not work there (on
 * the iPhone such a window serves only addresses that belong to the app around it, on Android only when the app asks for
 * it), and Google refuses to sign anybody in. So the sign-in offers the way into the real browser, to the same address.
 */
const ua = () => navigator.userAgent;
const ios = () => /iPhone|iPad|iPod/.test(ua());
const android = () => /Android/.test(ua());

/** Whether this page stands in another app's window. Our own programs and the installed app do not count. */
export function insideOtherApp(): boolean {
  if (typeof window === 'undefined' || (window as any).capetownApp || (navigator as any).standalone || matchMedia('(display-mode: standalone)').matches) return false;
  const a = ua();
  if (/Instagram|Barcelona|FBAN|FBAV|FB_IAB|FBIOS|FB4A|IABMV|BytedanceWebview|musical_ly|TikTok|trill_|aweme|Snapchat|LinkedInApp|Twitter|Pinterest|Line\/|MicroMessenger/i.test(a)) return ios() || android();
  if (android()) return /; wv\)/.test(a);
  // Safari and every browser on the iPhone say "Safari/"; a bare window of an app does not.
  return ios() && !/Safari\//.test(a);
}
export const realBrowser = () => (ios() ? 'Safari' : 'your browser');

/** ?message=1 in the address of a profile: somebody pressed Message there and is on the way to the real browser. */
const ASK = 'message';
export function takeMessageAsk(): boolean {
  const q = new URLSearchParams(location.search);
  if (!q.has(ASK)) return false;
  q.delete(ASK);
  history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  return true;
}
/** The address to go on at. Only our own page and this one mark: nothing else in the address is passed on. */
export const goOnAt = (message: boolean) => `${location.origin}${location.pathname}${message ? `?${ASK}=1` : ''}`;

/** What the button leads to. Each is an address that the app around the page or the phone itself understands; none is sure. */
export function wayOut(url: string): string {
  if (android()) return `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  if (/Barcelona/.test(ua())) return `barcelona://extbrowser/?url=${encodeURIComponent(url)}`;
  if (/Instagram/.test(ua())) return `instagram://extbrowser/?url=${encodeURIComponent(url)}`;
  return `x-safari-${url}`;
}
