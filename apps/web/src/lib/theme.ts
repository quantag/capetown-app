// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from './storage';

/** Night Mode: dark is the default; the choice is kept on this device. */
export type Theme = 'dark' | 'light';
const KEY = 'capetown.theme';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const onTheme = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getTheme = (): Theme => (localStorage.getItem(KEY) === 'light' ? 'light' : 'dark');
/**
 * Skins: colour sets and shapes of our own (styles.css, "Skins"). Each works with Night Mode on and off. The
 * choice is kept on this device.
 */
export const SKINS = [
  { id: 'classic', name: 'Classic', hint: 'Blue-grey with teal', dark: ['#0e1621', '#182533', '#2b5278', '#2f9e8f', 14], light: ['#e4e9ef', '#ffffff', '#d7ecff', '#2f9e8f', 14] },
  { id: 'meadow', name: 'Meadow', hint: 'Green, squarer bubbles', dark: ['#0c1519', '#202c33', '#0b5c4b', '#19a884', 7], light: ['#efe9df', '#ffffff', '#d9fdd3', '#0b8069', 7] },
  { id: 'modern', name: 'Modern', hint: 'Violet, round shapes', dark: ['#0f0f14', '#22222e', '#5446c9', '#8b7cf6', 16], light: ['#eeeef7', '#ffffff', '#e6e2ff', '#6a5af0', 16] },
] as const;
export type Skin = typeof SKINS[number]['id'];
const SKIN_KEY = 'capetown.skin';
export const getSkin = (): Skin => { const v = localStorage.getItem(SKIN_KEY); return SKINS.some((k) => k.id === v) ? (v as Skin) : 'classic'; };
export function setSkin(k: Skin) {
  k === 'classic' ? localStorage.removeItem(SKIN_KEY) : localStorage.setItem(SKIN_KEY, k);
  applyTheme();
  emit();
}
export function applyTheme() {
  const light = getTheme() === 'light';
  document.documentElement.classList.toggle('light', light);
  for (const k of SKINS) document.documentElement.classList.toggle(`skin-${k.id}`, k.id !== 'classic' && k.id === getSkin());
  const narrow = matchMedia('(max-width: 760px)').matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ffffff' : narrow ? '#000000' : '#17212b');
}
export function setTheme(t: Theme) {
  t === 'light' ? localStorage.setItem(KEY, 'light') : localStorage.removeItem(KEY);
  applyTheme();
  emit();
}

/**
 * Chat backgrounds. Our own colours, gradients and patterns (plain CSS, nothing downloaded), or the person's own
 * photo. The choice and the photo stay on this device, the photo inside the encrypted local store; nobody else
 * sees them and nothing is uploaded.
 */
export interface Bg { kind: 'default' | 'preset' | 'photo'; id?: string; dim?: number; blur?: number }
export const PRESETS: { id: string; name: string; dark: string; light: string }[] = [
  { id: 'ocean', name: 'Ocean', dark: 'linear-gradient(160deg, #0b2a4a, #0e4d5c 55%, #12303f)', light: 'linear-gradient(160deg, #cfe8ff, #c9f1ee 55%, #e3f0ff)' },
  { id: 'dusk', name: 'Dusk', dark: 'linear-gradient(170deg, #2a1b3d, #44233f 50%, #1b2440)', light: 'linear-gradient(170deg, #f3d9f0, #ffe1d2 50%, #dfe4ff)' },
  { id: 'forest', name: 'Forest', dark: 'linear-gradient(150deg, #10301f, #1d4a34 60%, #14262a)', light: 'linear-gradient(150deg, #d6f2dc, #e8f6cf 60%, #d3efe6)' },
  { id: 'sand', name: 'Sand', dark: 'linear-gradient(140deg, #3a2c1a, #4a3a26 55%, #2c2620)', light: 'linear-gradient(140deg, #f7ead2, #f3dcc0 55%, #f9f1e2)' },
  { id: 'slate', name: 'Slate', dark: '#1b2733', light: '#e6ebf0' },
  { id: 'dots', name: 'Dots', dark: 'radial-gradient(rgba(255,255,255,.07) 1.6px, transparent 1.7px) 0 0 / 22px 22px, #101a25', light: 'radial-gradient(rgba(0,40,80,.10) 1.6px, transparent 1.7px) 0 0 / 22px 22px, #eef3f8' },
  { id: 'grid', name: 'Grid', dark: 'linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px) 0 0 / 28px 28px, #0f1822', light: 'linear-gradient(rgba(0,40,80,.07) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, rgba(0,40,80,.07) 1px, transparent 1px) 0 0 / 28px 28px, #f1f5f9' },
  { id: 'waves', name: 'Waves', dark: 'repeating-radial-gradient(circle at 50% 130%, rgba(78,164,246,.10) 0 14px, transparent 14px 28px), #0e1a28', light: 'repeating-radial-gradient(circle at 50% 130%, rgba(51,144,236,.12) 0 14px, transparent 14px 28px), #edf5fd' },
];
interface Store { all: Bg; chats: Record<string, Bg> }
let store: Store = { all: { kind: 'default' }, chats: {} };
const photos = new Map<string, string>();
let loaded: Promise<void> | null = null;

const clean = (b: any): Bg => {
  if (b?.kind === 'preset' && PRESETS.some((p) => p.id === b.id)) return { kind: 'preset', id: b.id };
  if (b?.kind === 'photo') return { kind: 'photo', dim: Math.min(80, Math.max(0, Number(b.dim) || 0)), blur: Math.min(20, Math.max(0, Number(b.blur) || 0)) };
  return { kind: 'default' };
};
export function loadBackgrounds(): Promise<void> {
  return (loaded ??= (async () => {
    const s = await secureGet<Store>('chatbg').catch(() => undefined);
    if (s) store = { all: clean(s.all), chats: Object.fromEntries(Object.entries(s.chats ?? {}).map(([k, v]) => [k, clean(v)])) };
    for (const scope of ['all', ...Object.keys(store.chats)]) {
      const b = scope === 'all' ? store.all : store.chats[scope];
      if (b.kind === 'photo') { const p = await secureGet<string>(`chatbg-photo:${scope}`).catch(() => undefined); if (p) photos.set(scope, p); }
    }
    emit();
  })());
}
/**
 * The background of a chat. It is a property of the chat: each chat has its own, or the standard one.
 * (v1.22 briefly offered one for all chats; a choice made then still shows in chats without their own.)
 */
export function bgFor(convId?: string): { bg: Bg; photo?: string; own: boolean } {
  const own = convId ? store.chats[convId] : undefined;
  if (own) return { bg: own, photo: photos.get(convId!), own: true };
  return { bg: store.all, photo: photos.get('all'), own: false };
}
/** `scope` is 'all' or a chat id. `photo` is a data URL (already made small). null removes a chat's own background. */
export async function setBackground(scope: string, bg: Bg | null, photo?: string) {
  await loadBackgrounds();
  if (scope === 'all') store.all = clean(bg);
  else if (bg) store.chats[scope] = clean(bg);
  else delete store.chats[scope];
  if (bg?.kind === 'photo' && photo) { photos.set(scope, photo); await secureSet(`chatbg-photo:${scope}`, photo); }
  if (!bg || bg.kind !== 'photo') { photos.delete(scope); await secureSet(`chatbg-photo:${scope}`, null); }
  await secureSet('chatbg', store);
  emit();
}
export const presetCss = (id: string | undefined, theme: Theme) => { const p = PRESETS.find((x) => x.id === id); return p ? p[theme] : undefined; };

/** Scales a chosen picture down so it is quick to draw and small to keep. */
export async function photoForBackground(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.82);
}
