// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A date of birth on a profile: "1990-05-14", or "--05-14" for somebody who keeps the year to themselves (as in a
 * card of Contacts). Who sees it is the owner's choice, and until they choose, nobody does:
 *   me        only on my own devices, end-to-end encrypted between them
 *   chats     also the people I have a chat of two with, end-to-end encrypted (Engine.setBirth)
 *   everyone  also on my public page, where the server can read it (apps/server/src/profiles.ts)
 */
export type BirthFor = 'me' | 'chats' | 'everyone';
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FORM = /^(\d{4}|-)-(\d{2})-(\d{2})$/;

/** A day somebody can have been born on: it is in the calendar, not before 1900 and not still to come. */
export function isBirth(v: unknown, now = Date.now()): v is string {
  const m = typeof v === 'string' ? FORM.exec(v) : null;
  if (!m) return false;
  // Without a year the 29th of February is a day too. A day of grace: it is tomorrow already somewhere.
  const year = m[1] === '-' ? 2000 : +m[1], at = new Date(Date.UTC(year, +m[2] - 1, +m[3]));
  return year >= 1900 && at.getUTCMonth() === +m[2] - 1 && at.getUTCDate() === +m[3] && at.getTime() <= now + 86_400_000;
}
/** "14 May 1990", or "14 May" without a year. */
export const birthWords = (v: string): string => { const m = FORM.exec(v); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]}${m[1] === '-' ? '' : ` ${m[1]}`}` : v; };
/**
 * Whether somebody born then is `years` old today, by this device's calendar. No date, a date without its year and
 * one that cannot be read all mean no. It is what the person typed, not a proof of age.
 */
export function isAged(birth: unknown, years: number, now = new Date()): boolean {
  if (!isBirth(birth, now.getTime()) || birth.startsWith('-')) return false;
  const [y, m, d] = birth.split('-').map(Number), had = now.getMonth() + 1 > m || (now.getMonth() + 1 === m && now.getDate() >= d);
  return now.getFullYear() - y - (had ? 0 : 1) >= years;
}
