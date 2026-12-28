// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Being a good neighbour to other apps' audio (music, podcasts), above all on the iPhone.
 *
 * Safari lets a page say what kind of audio it makes (navigator.audioSession.type). While nothing of ours is
 * playing the app is "ambient": its sounds mix with whatever else is playing and never stop it. Only a call, a
 * recording, a ringing call or a voice or video message that the person plays takes the audio over, and gives it
 * back when it ends. Browsers without this setting ignore all of it.
 */
type Kind = 'ambient' | 'playback' | 'play-and-record';
const session = (): { type: string } | undefined => (typeof navigator !== 'undefined' ? (navigator as any).audioSession : undefined);
export const hasAudioSession = () => !!session();

const claims = new Map<number, Kind>();
let next = 1;
const watchers = new Set<() => void>();
/** Whether a call, a recording or a message being played has the audio now. The games' music is silent meanwhile. */
export const audioClaimed = () => claims.size > 0;
/** How many have it: whoever holds it himself (the DJ app) sees by this that somebody else came. */
export const audioClaims = (): number => claims.size;
/** Tells when that changes. Returns the function that stops it. */
export function onAudioClaim(f: () => void): () => void { watchers.add(f); return () => { watchers.delete(f); }; }
function apply() {
  for (const f of watchers) f();
  const s = session();
  if (!s) return;
  const kinds = [...claims.values()];
  const want: Kind = kinds.includes('play-and-record') ? 'play-and-record' : kinds.includes('playback') ? 'playback' : 'ambient';
  try { if (s.type !== want) s.type = want; } catch { /* a type this Safari doesn't know */ }
}

/** Takes the audio for something that really plays or records. Call the returned function when it is over. */
export function claimAudio(kind: Exclude<Kind, 'ambient'>): () => void {
  const id = next++;
  claims.set(id, kind);
  apply();
  return () => { if (claims.delete(id)) apply(); };
}

/** At start: mix with other apps until something of ours really plays; follow videos with sound in the page. */
export function startAudioSession() {
  apply();
  const playing = new Map<EventTarget, () => void>();
  const on = (e: Event) => {
    const el = e.target as HTMLMediaElement;
    if (!(el instanceof HTMLMediaElement) || el.muted || el.volume === 0 || playing.has(el) || (el as HTMLVideoElement).srcObject) return;
    playing.set(el, claimAudio('playback'));
    // A video taken off the page tells only itself that it stopped.
    for (const ev of ['pause', 'ended', 'emptied']) el.addEventListener(ev, off);
  };
  const off = (e: Event) => { playing.get(e.target!)?.(); playing.delete(e.target!); for (const ev of ['pause', 'ended', 'emptied']) e.target!.removeEventListener(ev, off); };
  document.addEventListener('play', on, true);
  document.addEventListener('pause', off, true);
  document.addEventListener('ended', off, true);
  document.addEventListener('emptied', off, true);
}
