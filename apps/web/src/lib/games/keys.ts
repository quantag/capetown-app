// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The name of a pressed key for the games, the same in every keyboard layout. A Latin letter comes back in lower
 * case. With a layout that types other letters (Russian, Greek, Hebrew and so on) the letter printed on that key
 * of a Latin keyboard comes back instead, so W A S D, P and the rest work wherever they sit on the keyboard.
 * Every other key (arrows, Space, digits, Enter) comes back as the browser names it.
 */
export function keyOf(e: { key: string; code?: string }): string {
  const k = e.key;
  if (k.length !== 1) return k;
  if (/^[a-z]$/i.test(k)) return k.toLowerCase();
  const m = /^Key([A-Z])$/.exec(e.code ?? '');
  return m ? m[1].toLowerCase() : k.toLowerCase();
}
