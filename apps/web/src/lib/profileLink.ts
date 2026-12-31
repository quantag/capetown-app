// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from './apiUrl';
import { shownFrom, type Shown } from './business';
import { cleanGallery, type GalleryPhoto } from './gallery';
import { APP_PATH, appSite, linkOrigin } from './place';
import type { Services } from './services';
import { NEW_APP_URL, PAST_APP_URL, SHORT_URL, SITE_URL } from './site';

/**
 * The address of a profile: https://gatecape.app/profiles/<username>.
 *
 * Whoever is signed in gets the profile in the messenger. Whoever is not sees the public page (ui/ProfilePage.tsx),
 * which the server gives for public profiles only (apps/server/src/profiles.ts). /profiles/ alone is Browse People.
 */
const PATH = /^\/profiles(?:\/@?([A-Za-z][A-Za-z0-9_]{2,31})?)?\/?$/;

/** The username in the path of an address, '' for the list of people, null for any other address. */
export function profileOf(path: string): string | null {
  let p = path;
  try { p = decodeURIComponent(path); } catch { return null; }
  const m = PATH.exec(p);
  return m ? m[1] ?? '' : null;
}
/** Every address under /profiles/, also one whose name nobody can have: it still says that there is no such profile. */
export const underProfiles = (path: string) => /^\/profiles(\/|$)/.test(path);

/**
 * The address to give to people: short, https://gatecape.app/@<username>. The first script of a visit
 * (public/boot.js) turns it into /profiles/<username>, which works as ever, so nothing else knows two forms.
 */
export const profileLink = (username: string) => (shortWorks ? `${SHORT_URL}/${username}` : `${linkOrigin()}/@${username}`);
/**
 * The shortest form, https://gcape.me/<username>, is given out only while the server says that address works
 * (ServerConfig.shortLink), so that nobody shares a link that leads nowhere. Addresses of both forms are understood always.
 */
let shortWorks = false;
export function shortLinks(works: boolean) { shortWorks = works; }
/** /@<username> as the path it stands for, anything else as it is. The same rule as in public/boot.js and info/info.js. */
export const longPath = (path: string) => path.replace(/^\/@([A-Za-z][A-Za-z0-9_]{2,31})\/?$/, '/profiles/$1');

/** The profile this window was opened for. Like the address of a game, it stays in the address bar through the sign-in. */
export function openedProfile(): string | null {
  return underProfiles(location.pathname) ? profileOf(location.pathname) ?? '?' : null;
}
export function takeProfileLink(): string | null {
  const name = openedProfile();
  if (name !== null) history.replaceState(null, '', (appSite() ? '/' : APP_PATH) + location.search + location.hash);
  return name;
}

const listeners = new Set<(name: string) => void>();
export function onProfileLink(l: (name: string) => void): () => void { listeners.add(l); return () => listeners.delete(l); }
/** A profile's address written in a chat opens right there, not in another tab. */
export function openProfileHere(url: string): boolean {
  // At the short address a name stands alone, with or without @: gcape.me/<username>.
  if (url.startsWith(`${SHORT_URL}/`)) url = `${NEW_APP_URL}/@${url.slice(SHORT_URL.length + 1).replace(/^@/, '')}`;
  const start = [location.origin, SITE_URL, PAST_APP_URL, NEW_APP_URL].find((o) => url.startsWith(`${o}/profiles/`) || url.startsWith(`${o}/@`));
  // The full stop or bracket after an address in a sentence is not part of it.
  const name = start ? profileOf(longPath(url.slice(start.length).replace(/[?#].*$/, '').replace(/[.,;:!?)\]"'»]+$/, ''))) : null;
  if (!name || !listeners.size) return false;
  listeners.forEach((l) => l(name));
  return true;
}

export interface PublicPhoto extends GalleryPhoto { urls: { file: string; thumb: string } }
export interface PublicProfile { /** The address is a business's: its page (lib/business.ts). */ business?: Shown; /** A private profile: the @username and nothing else. */ private?: boolean; name: string; username: string; picture: string; about: string; status: string; online?: boolean; /** Their date of birth, if everyone may see it. */ birth?: string; /** They set a cover of their own, then (page.ts coverOf). */ cover?: number; /** Their coins: a step such as "50+", or the number if they want it seen. */ coins?: string; links: Record<string, string>; games: string[]; services: Services; gallery: PublicPhoto[] }

/** What the server shows of a public profile to somebody with no account. null: there is none at this address. */
export async function loadPublicProfile(username: string): Promise<PublicProfile | null> {
  const r = await fetch(`${API_URL}/profiles/${encodeURIComponent(username)}`, { credentials: 'omit' }).catch(() => { throw new Error('No connection. Try again.'); });
  if (r.status === 404) return null;
  const b = await r.json().catch(() => null);
  if (!r.ok || !b) throw new Error(b?.error ?? 'The profile could not be loaded right now.');
  const biz = shownFrom(b);
  if (biz) return { business: biz, name: biz.name, username: biz.username, picture: biz.logo, about: biz.about, status: '', links: {}, games: [], services: { offers: [], needs: [], openToWork: false }, gallery: [], ...(biz.cover ? { cover: biz.cover } : {}) };
  if (b.business) return null;
  const urls = new Map<string, PublicPhoto['urls']>((b.gallery as PublicPhoto[]).map((p) => [p.id, p.urls]));
  return { about: '', status: '', links: {}, games: [], ...b, gallery: cleanGallery(b.gallery).map((p) => ({ ...p, urls: urls.get(p.id)! })) };
}
