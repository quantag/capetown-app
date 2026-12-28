// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { API_URL } from '../apiUrl';
import { APP_URL } from '../site';

/**
 * The Market, a tool in Apps: things people sell, give away or look for (apps/server/src/market.ts). The list and
 * every listing are open to everybody, with no account, so they are read here without one: no token goes along and
 * the server cannot tell who looks. Publishing and writing to a seller go through the account (api()), which asks
 * for the sign-in by itself on the public pages.
 */
export const KINDS = ['sell', 'want'] as const;
export type Kind = (typeof KINDS)[number];
export const CATEGORIES: { id: string; name: string }[] = [
  { id: 'electronics', name: 'Electronics' }, { id: 'home', name: 'Home and garden' }, { id: 'clothing', name: 'Clothing' }, { id: 'kids', name: 'Children' },
  { id: 'vehicles', name: 'Vehicles' }, { id: 'sport', name: 'Sport and hobby' }, { id: 'books', name: 'Books and music' }, { id: 'property', name: 'Property' },
  { id: 'services', name: 'Services' }, { id: 'other', name: 'Other' },
];
export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? 'Other';
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'UAH', 'PLN', 'CZK', 'SEK', 'NOK', 'DKK', 'CAD', 'AUD'];
export const PHOTOS_MAX = 6, TITLE_MAX = 80, BODY_MAX = 3000, PLACE_MAX = 60;

export type State = 'open' | 'sold' | 'closed';
interface Base { id: string; kind: Kind; title: string; /** In hundredths. null: not said. 0: for free. */ price: number | null; currency: string; category: string; place: string; state: State; photos: number; photosAt: number; at: number }
/** A listing as everybody sees it. In the list it comes without its text. */
export interface Listing extends Base { body?: string; /** Its owner has not renewed it for 60 days. */ ended?: boolean; seller: Seller }
/** Whose listing it is. Of a business (its shop): the business's id, and with the whole listing its logo. */
export interface Seller { name: string; username: string | null; business?: string; logo?: string }
/** A business as the Market shows it over its shop. */
export interface Shop { id: string; username: string; name: string; logo: string }
export type ShopRole = 'owner' | 'admin' | 'staff';
/** One of my own. */
export interface Mine extends Base { body: string; /** It is in the list until then. */ until: number; /** A moderator took it down, for this reason. */ removed?: string; /** It belongs to a business I am in; staff neither change its price nor delete it. */ business?: { id: string; name: string; role: ShopRole } }
export type NewPhoto = { jpeg: Blob; thumb: Blob } | { keep: number };
export interface Draft { kind: Kind; title: string; body: string; price: number | null; currency: string; category: string; place: string; photos: NewPhoto[]; /** A new listing only: the business it is published for. */ business?: string }

const ID = /^[a-z2-9]{10}$/;
export const isListingId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);
/** The address of a listing, for everybody. */
export const listingLink = (id: string) => `${APP_URL}/market/${id}`;

export function priceText(l: { price: number | null; currency: string; kind: Kind }): string {
  if (l.price === null) return l.kind === 'want' ? 'Wanted' : 'Price on request';
  if (l.price === 0) return l.kind === 'want' ? 'Wanted' : 'Free';
  const whole = l.price % 100 === 0;
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: l.currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(l.price / 100); } catch { return `${(l.price / 100).toFixed(whole ? 0 : 2)} ${l.currency}`; }
}
/** What somebody typed as a price, in hundredths. '' is "not said"; undefined: not a price. */
export function priceOf(typed: string): number | null | undefined {
  const t = typed.trim().replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}
export const priceTyped = (price: number | null) => (price === null ? '' : price % 100 === 0 ? String(price / 100) : (price / 100).toFixed(2));

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;
/** A logo is shown only if it is what a logo may be: a small JPEG, written out in the address itself. */
const logoOf = (x: unknown) => (typeof x === 'string' && x.length <= 120_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(x) ? x : '');
/** What the server sent, taken as data: only the fields a listing has, each of its kind. null: not a listing. */
function listingOf(x: any): Listing | null {
  if (!x || !isListingId(x.id) || !KINDS.includes(x.kind) || typeof x.title !== 'string') return null;
  const price = x.price === null ? null : Number.isSafeInteger(x.price) && x.price >= 0 ? x.price as number : null;
  const photos = Number.isInteger(x.photos) ? Math.min(Math.max(x.photos, 0), PHOTOS_MAX) : 0;
  return {
    id: x.id, kind: x.kind, title: str(x.title, TITLE_MAX), ...(typeof x.body === 'string' ? { body: str(x.body, BODY_MAX) } : {}), price, currency: CURRENCIES.includes(x.currency) ? x.currency : 'EUR',
    category: str(x.category, 20), place: str(x.place, PLACE_MAX), state: x.state === 'sold' ? 'sold' : x.state === 'closed' ? 'closed' : 'open', photos, photosAt: Number(x.photosAt) || 0, at: Number(x.at) || 0,
    ...(x.ended === true ? { ended: true } : {}),
    seller: {
      name: str(x.seller?.name, 100), username: typeof x.seller?.username === 'string' && NAME.test(x.seller.username) ? x.seller.username : null,
      ...(typeof x.seller?.business === 'string' && UUID.test(x.seller.business) ? { business: x.seller.business, ...(logoOf(x.seller.logo) ? { logo: logoOf(x.seller.logo) } : {}) } : {}),
    },
  };
}

async function open(path: string): Promise<{ status: number; body: any }> {
  const r = await fetch(API_URL + path, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => { throw new Error('No connection. Try again.'); });
  if (r.status === 429) throw new Error('That was a lot at once. Try again in a minute.');
  return { status: r.status, body: await r.json().catch(() => null) };
}
export interface Ask { q?: string; category?: string; kind?: Kind; before?: string }
/** A page of the list, newest first. `next` leads to the page after it. */
export async function loadListings(ask: Ask): Promise<{ listings: Listing[]; next?: string }> {
  const q = new URLSearchParams();
  if (ask.q?.trim()) q.set('q', ask.q.trim().slice(0, 60));
  if (ask.category) q.set('category', ask.category);
  if (ask.kind) q.set('kind', ask.kind);
  if (ask.before) q.set('before', ask.before);
  const { status, body } = await open(`/market${q.size ? `?${q}` : ''}`);
  if (status === 404) throw new Error('This server has no Market yet.');
  if (status !== 200 || !Array.isArray(body?.listings)) throw new Error('The Market cannot be loaded right now.');
  return { listings: (body.listings as unknown[]).map(listingOf).filter((l): l is Listing => !!l), ...(typeof body.next === 'string' ? { next: body.next } : {}) };
}
/** One listing by its id. null: there is none (any more). */
export async function loadListing(id: string): Promise<Listing | null> {
  if (!isListingId(id)) return null;
  const { status, body } = await open(`/market/${id}`);
  if (status === 404) return null;
  const l = status === 200 ? listingOf(body) : null;
  if (!l) throw new Error('The listing cannot be loaded right now.');
  return l;
}
/** The shop of a business: what it has in the list now. null: there is no such shop (any more). */
export async function loadShop(id: string, before?: string): Promise<{ business: Shop; count: number; listings: Listing[]; next?: string } | null> {
  if (!UUID.test(id)) return null;
  const { status, body } = await open(`/market/business/${id}${before ? `?before=${encodeURIComponent(before)}` : ''}`);
  if (status === 404) return null;
  const b = body?.business;
  if (status !== 200 || !Array.isArray(body?.listings) || b?.id !== id || typeof b.name !== 'string' || typeof b.username !== 'string' || !NAME.test(b.username)) throw new Error('The shop cannot be loaded right now.');
  return {
    business: { id, username: b.username, name: str(b.name, 100), logo: logoOf(b.logo) }, count: Number.isInteger(body.count) && body.count >= 0 ? body.count : 0,
    listings: (body.listings as unknown[]).map(listingOf).filter((l): l is Listing => !!l), ...(typeof body.next === 'string' ? { next: body.next } : {}),
  };
}
/**
 * A photo as an address this page may show ('' when it cannot be had). It is fetched, not linked: the site shows
 * pictures from itself only. Whoever asks for it gives it back with URL.revokeObjectURL.
 */
export async function photoOf(l: { id: string; photosAt: number }, n: number, small: boolean, stop?: AbortSignal): Promise<string> {
  const r = await fetch(`${API_URL}/market/${l.id}/photo/${n}?v=${l.photosAt}${small ? '&small' : ''}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop }).catch(() => null);
  if (!r?.ok || !/^image\/jpeg/.test(r.headers.get('content-type') ?? '')) return '';
  return URL.createObjectURL(await r.blob());
}

// ---------- my own ----------
const b64 = async (b: Blob): Promise<string> => {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const sent = async (d: Draft) => ({ ...d, title: d.title.trim(), body: d.body.trim(), place: d.place.trim(), photos: await Promise.all(d.photos.map(async (p) => ('keep' in p ? p : { jpeg: await b64(p.jpeg), thumb: await b64(p.thumb) }))) });
export const myListings = () => api<Mine[]>('GET', '/me/market');
export const publish = async (d: Draft) => api<Mine>('POST', '/me/market', await sent(d));
export const change = async (id: string, d: Draft) => api<Mine>('PUT', `/me/market/${id}`, await sent(d));
export const setState = (id: string, state: State) => api<Mine>('POST', `/me/market/${id}/state`, { state });
export const remove = (id: string) => api<{ ok: true }>('DELETE', `/me/market/${id}`);
/** Whom to write to about a listing: the account's id to start the chat with, or the business whose listing it is. */
export const sellerOf = (id: string) => api<{ userId?: string; business?: string }>('POST', `/market/${id}/contact`);
/** What stands in the message field when somebody writes to a seller. Nothing is sent before they press Send. */
export const firstWords = (l: { id: string; title: string }) => `Hello! I am writing about "${l.title}": ${listingLink(l.id)}\n`;

/** What can be wrong with a listing, by the names the moderators' reasons have. */
export const REPORT_REASONS: { id: string; label: string }[] = [
  { id: 'spam', label: 'A scam, or spam' }, { id: 'illegal', label: 'Something that must not be sold' }, { id: 'sexual', label: 'Sexual content' }, { id: 'other', label: 'Something else' },
];
export const reportListing = (id: string, reason: string, note: string) => api<{ ok: true }>('POST', '/reports', { listing: id, reason, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}) });

// ---------- photos ----------
const PHOTO_EDGE = 1600, PHOTO_BYTES = 380 * 1024, THUMB_EDGE = 400, THUMB_BYTES = 55 * 1024;
const jpegOf = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
async function drawn(img: ImageBitmap, edge: number, bytes: number): Promise<Blob> {
  for (let e = edge; e >= 200; e = Math.round(e * 0.8)) {
    const k = Math.min(1, e / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d')!;
    // No see-through parts in a JPEG: they would come out black.
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.86, 0.76, 0.64, 0.5]) { const b = await jpegOf(c, q); if (b && b.size <= bytes) return b; }
  }
  throw new Error('This picture cannot be made small enough.');
}
/**
 * A photo as a listing takes it: drawn anew, so nothing of the file but the picture itself is left (no place, time
 * or camera), at most 1600 points on its long side, with a small one for the list.
 */
export async function photoFrom(file: Blob): Promise<{ jpeg: Blob; thumb: Blob }> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This file is not a picture the browser can read.'); });
  try {
    if (Math.min(img.width, img.height) < 100) throw new Error('This picture is too small.');
    if (Math.max(img.width, img.height) / Math.min(img.width, img.height) > 4) throw new Error('This picture is too narrow. Choose one closer to a square.');
    return { jpeg: await drawn(img, PHOTO_EDGE, PHOTO_BYTES), thumb: await drawn(img, THUMB_EDGE, THUMB_BYTES) };
  } finally { img.close(); }
}
