// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

export interface EmojiGroup { name: string; key: string; list: { e: string; n: string }[] }

const KEYS: Record<string, string> = {
  'Smileys & Emotion': 'smileys', 'People & Body': 'people', 'Animals & Nature': 'nature', 'Food & Drink': 'food',
  'Travel & Places': 'travel', Activities: 'activity', Objects: 'objects', Symbols: 'symbols', Flags: 'flags',
};
let groups: Promise<EmojiGroup[]> | null = null;
/** The full Unicode emoji list by group (unicode-emoji-json, MIT), loaded only when the picker first opens. */
export function emojiGroups(): Promise<EmojiGroup[]> {
  groups ??= import('unicode-emoji-json/data-by-group.json').then((m) =>
    ((m.default ?? m) as unknown as { name: string; emojis: { emoji: string; name: string }[] }[]).map((g) => ({
      name: g.name, key: KEYS[g.name] ?? 'symbols', list: g.emojis.map((x) => ({ e: x.emoji, n: x.name })),
    })));
  return groups;
}

/** Apple devices draw their own emoji; elsewhere we use Noto Color Emoji so everyone sees the same glossy set. */
export const APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

const RECENT_KEY = 'capetown.emoji.recent';
export function recentEmoji(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]').slice(0, 40);
  } catch {
    return [];
  }
}
export function rememberEmoji(e: string) {
  const list = [e, ...recentEmoji().filter((x) => x !== e)].slice(0, 40);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

/** A message that is only 1 to 3 emoji is shown larger, like in other messengers. */
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s*){1,3}$/u;
export const isOnlyEmoji = (t: string) => t.length <= 40 && ONLY_EMOJI.test(t.trim());
