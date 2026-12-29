// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from './apiUrl';
import { api } from './api';
import { seekName, type SeekGame } from './seek';

/**
 * The public page of a public profile, https://gatecape.app/profiles/<username> (ui/ProfilePage.tsx): its own lines,
 * links and wanted games, and for every part the owner's switch "show on my public page". The server keeps it and
 * leaves out what is switched off (apps/server/src/profiles.ts); nothing here is encrypted, by the owner's choice.
 */
export const PARTS = ['name', 'photo', 'about', 'status', 'online', 'links', 'offers', 'needs', 'games', 'gallery', 'coins', 'coinsexact'] as const;
export type Part = (typeof PARTS)[number];
export interface Page { about: string; status: string; links: Record<string, string>; games: string[]; show: Record<Part, boolean> }
export const ABOUT_LEN = 200, STATUS_LEN = 80;

/** Links lead to these sites only. What is kept is the name there; the address is always made here. */
export const SITES: { id: string; name: string; at: (name: string) => string; ok: RegExp; host: RegExp }[] = [
  { id: 'instagram', name: 'Instagram', at: (n) => `https://www.instagram.com/${n}/`, ok: /^[A-Za-z0-9._]{1,30}$/, host: /^(?:www\.)?instagram\.com\/([^/?#]+)/i },
  { id: 'facebook', name: 'Facebook', at: (n) => `https://www.facebook.com/${n}`, ok: /^[A-Za-z0-9.]{5,50}$/, host: /^(?:www\.|m\.)?facebook\.com\/([^/?#]+)/i },
  { id: 'patreon', name: 'Patreon', at: (n) => `https://www.patreon.com/${n}`, ok: /^[A-Za-z0-9_]{1,64}$/, host: /^(?:www\.)?patreon\.com\/(?:c\/)?([^/?#]+)/i },
  { id: 'tiktok', name: 'TikTok', at: (n) => `https://www.tiktok.com/@${n}`, ok: /^[A-Za-z0-9._]{2,24}$/, host: /^(?:www\.)?tiktok\.com\/@?([^/?#]+)/i },
  { id: 'youtube', name: 'YouTube', at: (n) => `https://www.youtube.com/@${n}`, ok: /^[A-Za-z0-9._-]{3,30}$/, host: /^(?:www\.|m\.)?youtube\.com\/@([^/?#]+)/i },
  { id: 'linkedin', name: 'LinkedIn', at: (n) => `https://www.linkedin.com/in/${n}`, ok: /^[A-Za-z0-9-]{3,100}$/, host: /^(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#]+)/i },
  { id: 'orcid', name: 'ORCID', at: (n) => `https://orcid.org/${n}`, ok: /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/, host: /^(?:www\.)?orcid\.org\/([^/?#]+)/i },
  { id: 'researchgate', name: 'ResearchGate', at: (n) => `https://www.researchgate.net/profile/${n}`, ok: /^[A-Za-z0-9_-]{2,100}$/, host: /^(?:www\.)?researchgate\.net\/profile\/([^/?#]+)/i },
];
/** The name on a site out of what somebody typed or pasted: the name, @name, or the address of their page there. null: neither. */
export function nameOn(site: (typeof SITES)[number], typed: string): string | null {
  const t = typed.trim();
  if (!t) return '';
  const m = site.host.exec(t.replace(/^https?:\/\//i, ''));
  const name = m ? m[1] : t.replace(/^@/, '');
  return site.ok.test(name) ? name : null;
}

/** The games two people can play with each other, by the names people see. */
export const PLAY: SeekGame[] = ['chess', 'checkers', 'reversi', 'salvo', 'buggies', 'ahoy', 'bomber', 'volley'];
export const playName = (id: string) => ((PLAY as string[]).includes(id) ? seekName(id as SeekGame) : '');

/** `cover`: when I set a cover of my own; without it my page has the one everybody has. `birth`: the date of birth, when everyone may see it. */
export const myPage = () => api<Page & { cover?: number; birth?: string }>('GET', '/me/page');
/** The size a cover is drawn in before it is sent. */
export const COVER_W = 1500, COVER_H = 500;
export async function saveCover(jpeg: Blob): Promise<number> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return (await api<{ cover: number }>('PUT', '/me/cover', { jpeg: btoa(bin) })).cover;
}
export const removeCover = () => api<{ ok: true }>('DELETE', '/me/cover');
/**
 * Somebody's own cover as an address this page may show ('' when it cannot be had). It is fetched, not linked: the
 * site shows pictures from itself only. `at` changes with every new cover, so an old one is not shown from the cache.
 */
export async function coverOf(username: string, at: number): Promise<string> {
  const r = await fetch(`${API_URL}/profiles/${encodeURIComponent(username)}/cover?v=${at}`, { credentials: 'omit' }).catch(() => null);
  if (!r?.ok || !/^image\/jpeg/.test(r.headers.get('content-type') ?? '')) return '';
  return URL.createObjectURL(await r.blob());
}
export const savePage = (p: Page) => api<Page>('POST', '/me/page', p);

/** What somebody who is not signed in pressed on a page, kept through the sign-in in this tab only. */
const GO = 'capetown.profile.go';
export function wantChat(username: string) { try { sessionStorage.setItem(GO, username.toLowerCase()); } catch { /* the profile opens instead */ } }
export function takeWantChat(username: string): boolean {
  try { const v = sessionStorage.getItem(GO); sessionStorage.removeItem(GO); return v === username.toLowerCase(); } catch { return false; }
}
export function wantsChat(username: string): boolean { try { return sessionStorage.getItem(GO) === username.toLowerCase(); } catch { return false; } }

/** For an admin: every part of somebody's page as the server keeps it, with the owner's switches. */
export interface WholePage extends Page { offers: string[]; needs: string[]; openToWork: boolean; public: boolean; birth?: string }
export const pageOf = (userId: string) => api<WholePage>('GET', `/users/${userId}/page`);
