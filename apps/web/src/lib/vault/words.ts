// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Making passwords, and judging them. Nothing here asks a server: a password is never sent anywhere to be checked. */

/** A fair random number below n (no remainder bias). */
function below(n: number): number {
  const top = Math.floor(0x1_0000_0000 / n) * n, x = new Uint32Array(1);
  do crypto.getRandomValues(x); while (x[0] >= top);
  return x[0] % n;
}
const pick = (s: string) => s[below(s.length)];
// Signs that look alike (l, I, 1, O, 0) are left out: a password is sometimes read from one screen and typed at another.
const SMALL = 'abcdefghijkmnopqrstuvwxyz', BIG = 'ABCDEFGHJKLMNPQRSTUVWXYZ', DIGITS = '23456789', SIGNS = '!#$%&*+-=?@_.:;';
export interface Recipe { length: number; digits: boolean; signs: boolean }
export const RECIPE: Recipe = { length: 20, digits: true, signs: true };
export function makePassword(r: Recipe): string {
  const sets = [SMALL, BIG, ...(r.digits ? [DIGITS] : []), ...(r.signs ? [SIGNS] : [])], all = sets.join('');
  // Drawn as a whole until every kind of sign is in it, so that no place in it is less random than another.
  for (;;) {
    const p = Array.from({ length: Math.max(8, r.length) }, () => pick(all)).join('');
    if (sets.every((s) => [...p].some((c) => s.includes(c)))) return p;
  }
}
/** A master password that can be said aloud and remembered: five made-up words, 63 random bits. */
export const makeMaster = () => Array.from({ length: 5 }, () => pick('bdfghklmnprstvwz') + pick('aeiou') + pick('bdfghklmnprstvwz') + pick('aeiou')).join('-');

const COMMON = 'password passwort passwd kennwort parol qwerty qwertz azerty asdf zxcv iloveyou letmein welcome willkommen admin login master dragon monkey football baseball superman batman princess sunshine shadow michael jordan hunter summer winter spring autumn monday secret hello hallo test user root capetown vault google facebook apple samsung january february march april june july august september october november december love money freedom whatever starwars pokemon computer internet family forever'.split(' ');
const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
const PLAIN: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };
/**
 * About how many bits of guessing a password is worth. Known words, rows of the keyboard, repeats and years count as
 * one cheap guess each. It is a rough measure that errs on the low side for what people make up.
 */
export function strength(p: string, own: string[] = []): number {
  let bits = 0;
  const low = p.toLowerCase(), plain = [...low].map((c) => PLAIN[c] ?? c).join('');
  const known = [...own.map((w) => w.toLowerCase()).filter((w) => w.length >= 3), ...COMMON];
  const size = (/[a-z]/.test(p) ? 26 : 0) + (/[A-Z]/.test(p) ? 26 : 0) + (/\d/.test(p) ? 10 : 0) + (/[^\x00-\x7f]/.test(p) ? 40 : 0) + (/[^A-Za-z0-9\x80-\uffff]/.test(p) ? 25 : 0);
  const per = Math.log2(Math.max(size, 2));
  for (let i = 0; i < p.length;) {
    let n = 0, worth = per;
    for (const w of known) if (w.length > n && (low.startsWith(w, i) || plain.startsWith(w, i))) { n = w.length; worth = 9; }
    const year = /^(19|20)\d\d/.exec(p.slice(i)); if (year && n < 4) { n = 4; worth = 6; }
    for (const row of ROWS) for (const r of [row, [...row].reverse().join('')]) { let m = 0; const s = r.indexOf(low[i]); while (s >= 0 && i + m < low.length && r[s + m] === low[i + m]) m++; if (m >= 3 && m > n) { n = m; worth = 6; } }
    let same = 1; while (p[i + same] === p[i]) same++; if (same >= 3 && same > n) { n = same; worth = per + 1; }
    // A piece that was already there: "abcxabcx".
    for (let m = Math.min(i, p.length - i); m >= 3 && m > n; m--) if (low.slice(0, i).includes(low.slice(i, i + m))) { n = m; worth = 3; }
    bits += worth; i += Math.max(1, n);
  }
  return Math.round(bits);
}
export const WEAK = 45, MASTER_BITS = 55, MASTER_MIN = 8, BOTH_BITS = 30, BOTH_MIN = 8;
/** One of the passwords that very many people use. */
export const isCommon = async (p: string): Promise<boolean> => (await import('./common')).common(p);
export const COMMON_SAYS = 'Very many people use this password, so it is among the first that somebody would try.';
/** Where the password alone opens the Vault, nothing stops a machine that has a copy. */
export const ALONE_SAYS = 'On this device the master password is all that guards the Vault. Whoever copies what this device stores can try passwords on it without limit, with no one noticing. This one would be found quickly.';
export const WEAK_SAYS = 'This password is easy to guess. A few more words would make it much safer.';
/**
 * What rules a master password out, in words for the person. Null: it may be used. Only the length does: `both` means
 * that the Vault needs the device's check as well, so nobody can try passwords on a copy of it, and a shorter one will do.
 */
export function masterFault(p: string, _own: string[] = [], both = true): string | null {
  const min = both ? BOTH_MIN : MASTER_MIN;
  return p.length < min ? `Use at least ${min} characters. Several words in a row are easy to remember.` : null;
}
/**
 * What the person is warned of before such a password is taken (with isCommon, which is asked too). It is a warning and
 * no more: which password guards their Vault is theirs to choose. Somebody who has the phone and its code gets past the
 * check, and then the password is all that is left; that is what the warning is for.
 */
export const masterWeak = (p: string, own: string[] = [], both = true): string | null => (strength(p, own) < (both ? BOTH_BITS : MASTER_BITS) ? (both ? WEAK_SAYS : ALONE_SAYS) : null);
