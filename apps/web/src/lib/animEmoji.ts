// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Animated emoji: a message of one to three emoji plays their animation. The animations are files of our own
 * site (public/emoji-anim, Noto Emoji Animation by Google, CC BY 4.0), fetched one by one only when such a
 * message is on screen, and the player is loaded only then too. Nothing is requested from anyone else.
 */
const KEY = 'capetown.animemoji';
export const animWanted = () => localStorage.getItem(KEY) !== 'off';
export const setAnimWanted = (on: boolean) => (on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, 'off'));
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const animEnabled = () => animWanted() && !reducedMotion();

export const emojiCode = (e: string) => [...e].map((c) => c.codePointAt(0)!.toString(16)).join('_');

let index: Promise<Set<string>> | null = null;
const available = () => (index ??= fetch('/emoji-anim/index.json').then((r) => (r.ok ? r.json() : [])).then((l: string[]) => new Set(l)).catch(() => new Set<string>()));

const data = new Map<string, Promise<unknown | null>>();
/** The animation for an emoji, or null when there is none. */
export async function emojiAnimation(e: string): Promise<unknown | null> {
  const set = await available();
  // Some are filed with the variation selector, some without.
  const code = [emojiCode(e), emojiCode(e.replace(/\uFE0F/g, '')), emojiCode(e) + '_fe0f'].find((c) => set.has(c));
  if (!code) return null;
  if (!data.has(code)) data.set(code, fetch(`/emoji-anim/${code}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return data.get(code)!;
}

let player: Promise<any> | null = null;
export const lottie = () => (player ??= import('lottie-web/build/player/lottie_light').then((m) => m.default ?? m));

/** Splits a short emoji-only text into its emoji. */
export function splitEmoji(text: string): string[] {
  const S = (Intl as any).Segmenter;
  const parts: string[] = S ? [...new S().segment(text.trim())].map((x: any) => x.segment) : [...text.trim()];
  return parts.filter((p) => p.trim());
}
