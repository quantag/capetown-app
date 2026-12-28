// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { fameSpec, type FameRun } from './fame';
import { APP_OPEN_URL } from './site';

/**
 * A result made on the public games pages, on its way into the messenger: https://gatecape.app/#record=<game>.
 * <level>.<result>.<mark>. The two are different sites and share no storage, so the link carries it. What follows
 * the # stays in the browser. The mark is the one the game got when it ended, so a link opened twice counts once.
 *
 * Anybody can write such a link, for any number. So it only ever makes an offer (ui/RecordOffer.tsx): nothing is
 * sent before the person sees the game, the result and the name, and presses the button.
 */
const HASH = '#record=';
export const recordLink = (r: FameRun) => `${APP_OPEN_URL}${HASH}${[r.game, r.opt, r.v, r.ref].join('.')}`;

export function readRecord(text: string): FameRun | null {
  const m = /^([a-z]{2,16})\.([a-z0-9]{0,8})\.([1-9]\d{0,8})\.([0-9a-f]{16,32})$/.exec(text);
  const spec = m ? fameSpec(m[1]) : undefined;
  return m && spec?.runs && spec.opts.some((o) => o.id === m[2]) ? { game: spec.id, opt: m[2], v: Number(m[3]), ref: m[4] } : null;
}

// It waits here while the person signs in, which can take a while (a new account, a passkey, approval by another
// device) and can end in the installed app. A day later nobody remembers the game any more.
const KEY = 'capetown.record', DAY = 86_400_000;
const waiting = new Set<() => void>();
function capture() {
  if (!location.hash.startsWith(HASH)) return;
  const r = readRecord(location.hash.slice(HASH.length));
  history.replaceState(history.state, '', location.pathname + location.search);
  if (!r) return;
  try { localStorage.setItem(KEY, JSON.stringify({ r: [r.game, r.opt, r.v, r.ref].join('.'), at: Date.now() })); } catch { return; }
  waiting.forEach((l) => l());
}
/** Called at start-up. */
export function captureRecord() { capture(); window.addEventListener('hashchange', capture); }
export function heldRecord(): FameRun | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { r: string; at: number } | null;
    if (!k) return null;
    const r = Date.now() - k.at < DAY ? readRecord(String(k.r)) : null;
    if (!r) localStorage.removeItem(KEY);
    return r;
  } catch { return null; }
}
export function dropRecord() { try { localStorage.removeItem(KEY); } catch { /* nothing is kept then */ } }
export function onRecord(l: () => void): () => void { waiting.add(l); return () => { waiting.delete(l); }; }
