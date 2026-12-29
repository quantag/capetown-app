// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ownKey } from '../accounts';

/**
 * How somebody's figure in 3D looks: build, skin, hair, clothes, hat, glasses. Plain data, no drawing (that is
 * ui/figure3d.ts), so the server's rule for it and the tests read the same list.
 *
 * A look is written as a short word of digits and small letters, one sign per choice in the order of PARTS, for
 * example "1123410250000". Reading it can not fail and can not carry anything else: a sign that is no choice of
 * its part counts as the first choice, and whatever does not fit the pattern is no look at all. That is what makes
 * it safe to show a look that came from somebody else.
 */
export const SKINS = ['#f6d3b8', '#ecbe98', '#d9a273', '#b97c4e', '#8d5a36', '#5c3a24'];
export const HAIRS = ['#1d1a1c', '#4a2f20', '#7a4a2a', '#b5793a', '#e3c16a', '#c0452c', '#9aa0a8', '#f1f1ee', '#3b6fd6', '#d64f9a'];
export const CLOTHS = ['#ff9d4a', '#e5484d', '#d64f9a', '#9b87ff', '#4a7dff', '#35c8d6', '#2f9e6e', '#8fce4a', '#f2c94c', '#f3efe6', '#7d8790', '#2b3440', '#7a4a2a', '#1d1a1c'];
export const SHOES = ['#2b2b30', '#f3efe6', '#7a4a2a', '#e5484d', '#4a7dff'];

export interface Choice { id: string; name: string }
const named = (...names: string[]): Choice[] => names.map((name) => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name }));
export const BODIES = named('Man', 'Woman');
export const BUILDS = named('Slim', 'Regular', 'Broad');
export const HEIGHTS = named('Short', 'Medium', 'Tall');
export const HAIR_STYLES = named('None', 'Short', 'Bob', 'Long', 'Bun', 'Curls', 'Ponytail', 'Spiky');
export const BEARDS = named('None', 'Beard', 'Moustache');
export const TOPS = named('Sweater', 'Jacket', 'T-shirt', 'Hoodie', 'Vest');
export const BOTTOMS = named('Trousers', 'Shorts', 'Skirt', 'Dress');
export const HATS = named('None', 'Cap', 'Beanie', 'Sun hat', 'Top hat', 'Headphones');
export const GLASSES = named('None', 'Glasses', 'Sunglasses');

/** Every choice of a look, in the order of its signs. `colours`: the part is a colour, shown as a swatch. */
export const PARTS = [
  { key: 'build', name: 'Build', n: BUILDS.length, of: BUILDS },
  { key: 'height', name: 'Height', n: HEIGHTS.length, of: HEIGHTS },
  { key: 'skin', name: 'Skin', n: SKINS.length, colours: SKINS },
  { key: 'hair', name: 'Hair', n: HAIR_STYLES.length, of: HAIR_STYLES },
  { key: 'hairColour', name: 'Hair colour', n: HAIRS.length, colours: HAIRS },
  { key: 'beard', name: 'Beard', n: BEARDS.length, of: BEARDS },
  { key: 'top', name: 'Top', n: TOPS.length, of: TOPS },
  { key: 'topColour', name: 'Top colour', n: CLOTHS.length, colours: CLOTHS },
  { key: 'bottom', name: 'Bottom', n: BOTTOMS.length, of: BOTTOMS },
  { key: 'bottomColour', name: 'Bottom colour', n: CLOTHS.length, colours: CLOTHS },
  { key: 'shoes', name: 'Shoes', n: SHOES.length, colours: SHOES },
  { key: 'hat', name: 'Hat', n: HATS.length, of: HATS },
  { key: 'hatColour', name: 'Hat colour', n: CLOTHS.length, colours: CLOTHS },
  { key: 'glasses', name: 'Glasses', n: GLASSES.length, of: GLASSES },
] as const satisfies readonly { key: string; name: string; n: number; of?: Choice[]; colours?: string[] }[];
type SignKey = (typeof PARTS)[number]['key'];
export type LookKey = 'body' | SignKey;
/** What the editor offers: the body first. In the written look it has no sign of its own but shares the one of `build`. */
export const CHOICES = [{ key: 'body', name: 'Body', n: BODIES.length, of: BODIES }, ...PARTS] as const;
export type Look = Record<LookKey, number>;

/**
 * Until 1.272 nobody chose the body: hair, skirt and beard decided it, unasked, and with it the height. Looks written
 * then keep the body they were shown with (signs 0 to 2 of `build`); new ones say it: 3 to 5 a man, 6 to 8 a woman.
 */
const bodyThen = (l: Omit<Look, 'body'>): number => (!l.beard && (l.bottom >= 2 || [2, 3, 4, 6].includes(l.hair)) ? 1 : 0);

/** The pattern of a written look, also the server's (apps/server/src/profiles.ts). */
export const LOOK = new RegExp(`^[0-9a-z]{${PARTS.length}}$`);
const SIGNS = '0123456789abcdefghijklmnopqrstuvwxyz';

export const lookOf = (word: string): Look | null => {
  if (!LOOK.test(word)) return null;
  const look = {} as Look;
  PARTS.forEach((p, i) => { const v = SIGNS.indexOf(word[i]); look[p.key] = v < p.n ? v : 0; });
  const b = SIGNS.indexOf(word[0]);
  if (b >= 3 && b < 9) { look.build = b % 3; look.body = Math.floor(b / 3) - 1; } else look.body = bodyThen(look);
  return look;
};
const within = (v: number, n: number) => Math.min(n - 1, Math.max(0, v | 0));
export const wordOf = (look: Look): string => PARTS.map((p) => SIGNS[within(look[p.key], p.n) + (p.key === 'build' ? 3 + 3 * within(look.body, 2) : 0)]).join('');

/** A look out of any word, always the same for the same word: for somebody who chose none, and for people with no name. */
export function lookFor(seed: string): Look {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const next = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const look = {} as Look;
  for (const p of PARTS) look[p.key] = Math.floor(next() * p.n);
  // Most people wear neither a hat nor glasses, nor a beard.
  if (next() < 0.6) look.hat = 0;
  if (next() < 0.7) look.glasses = 0;
  if (next() < 0.75) look.beard = 0;
  look.body = bodyThen(look);
  // Hair in the colours hair has, mostly.
  if (next() < 0.85) look.hairColour = look.hairColour % 6;
  return look;
}
/** The figure everybody has before choosing: the orange coat of the first city. */
export const FIRST_LOOK: Look = { body: 0, build: 1, height: 1, skin: 1, hair: 1, hairColour: 0, beard: 0, top: 0, topColour: 0, bottom: 0, bottomColour: 11, shoes: 0, hat: 0, hatColour: 0, glasses: 0 };

/** Where my own look is kept on this device; it travels to my other devices with the other settings (lib/tools/kept.ts). Every account has its own. */
export const LOOK_KEY = ownKey('capetown.figure');
/** Whether a look was chosen here, or came from another device. */
export const choseLook = (): boolean => { try { return !!lookOf(localStorage.getItem(LOOK_KEY) ?? ''); } catch { return false; } };
export function myLook(): Look { try { return lookOf(localStorage.getItem(LOOK_KEY) ?? '') ?? FIRST_LOOK; } catch { return FIRST_LOOK; } }
export function keepLook(look: Look) { try { localStorage.setItem(LOOK_KEY, wordOf(look)); } catch { /* not kept then */ } window.dispatchEvent(new Event('capetown-figure')); }
