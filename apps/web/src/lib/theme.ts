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
 * Skins: a look of our own each: colours, shape of the bubbles, what lies behind them, letters, small movements.
 * Each works with Night Mode on and off. The choice is kept on this device. The style, pictures and letters of a
 * skin are in skins/<id>.css and are downloaded only when it is chosen.
 */
/** For the small picture in Settings: ground, their bubble, my bubble, accent, roundness. */
type Prev = readonly [string, string, string, string, number];
interface SkinDef { id: string; name: string; hint: string; dark: Prev; light: Prev; load?: () => Promise<unknown> }
// The names TG, WA and ICQ are the person's own choice; the ids stay, they are stored on people's devices.
export const SKINS = [
  { id: 'classic', name: 'Classic', hint: 'Blue-grey, plain', dark: ['#0e1621', '#182533', '#2b5278', '#2f9e8f', 14], light: ['#e4e9ef', '#ffffff', '#d7ecff', '#2f9e8f', 14] },
  { id: 'breeze', name: 'TG', hint: 'Seaside drawings, bubbles with tails', dark: ['#142838', '#243443', '#4470c0', '#54a9f0', 12], light: ['#bfe6da', '#ffffff', '#dcf6e4', '#2f8fe0', 12], load: () => import('../skins/breeze.css') },
  { id: 'meadow', name: 'WA', hint: 'Green on warm paper', dark: ['#0b1418', '#1e2a31', '#0a5a49', '#1fb48d', 6], light: ['#f1eadd', '#ffffff', '#d8f7cf', '#0b8f6f', 6], load: () => import('../skins/meadow.css') },
  { id: 'y2k', name: 'ICQ', hint: 'A desktop window of 2000', dark: ['#41454e', '#202227', '#202227', '#2a55b0', 0], light: ['#d6d3cb', '#ffffff', '#ffffff', '#1f4fb8', 0], load: () => import('../skins/y2k.css') },
  { id: 'retro', name: 'Retro', hint: 'Green screen, or printer paper', dark: ['#030a05', '#0a2112', '#1c6b38', '#4dff88', 0], light: ['#fbf8ec', '#dfeeda', '#26261f', '#14633c', 0], load: () => import('../skins/retro.css') },
  { id: 'modern', name: 'Modern', hint: 'Aurora and floating panels', dark: ['linear-gradient(140deg, #2d2168, #0c0b14 55%, #0d3a45)', '#232134', 'linear-gradient(120deg, #6a4cf0, #d1499f)', '#9d8cff', 16], light: ['linear-gradient(140deg, #cfc4ff, #ffe3ef 55%, #c8f0f3)', '#ffffff', 'linear-gradient(120deg, #6a4cf0, #d1499f)', '#6a4cf0', 16], load: () => import('../skins/modern.css') },
] as const satisfies readonly SkinDef[];
export type Skin = typeof SKINS[number]['id'];
const SKIN_KEY = 'capetown.skin';
export const getSkin = (): Skin => { const v = localStorage.getItem(SKIN_KEY); return SKINS.some((k) => k.id === v) ? (v as Skin) : 'classic'; };
export function setSkin(k: Skin) {
  k === 'classic' ? localStorage.removeItem(SKIN_KEY) : localStorage.setItem(SKIN_KEY, k);
  applyTheme();
  emit();
}
/** Somebody new starts with TG (id breeze). Whoever already used the app on this device keeps the look they had. */
export function newcomerSkin() { if (!localStorage.getItem(SKIN_KEY)) setSkin('breeze'); }

/** The skin that is on the page now: a chosen one arrives a moment later, when its style has been downloaded. */
let shown: Skin = 'classic';
let icons: ReadonlyMap<unknown, unknown> | null = null;
/** The skin's own drawing of an icon, or the icon itself (ui/icons.tsx). */
export const iconFor = <T,>(d: T): T => (icons?.get(d) as T | undefined) ?? d;
export const iconSet = () => icons;
let ready: Promise<void> = Promise.resolve();
/** Settles when the look chosen on this device is on the page (or could not be fetched). */
export const lookReady = () => ready;

function dress(k: Skin, set: ReadonlyMap<unknown, unknown> | null) {
  shown = k;
  for (const s of SKINS) document.documentElement.classList.toggle(`skin-${s.id}`, s.id !== 'classic' && s.id === k);
  if (icons !== set) { icons = set; emit(); }
  statusBar();
}
function statusBar() {
  const light = getTheme() === 'light';
  const narrow = matchMedia('(max-width: 760px)').matches;
  const own = shown === 'classic' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--bar-top').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', own || (light ? '#ffffff' : narrow ? '#000000' : '#17212b'));
}
export function applyTheme() {
  document.documentElement.classList.toggle('light', getTheme() === 'light');
  const k = getSkin(), def: SkinDef = SKINS.find((x) => x.id === k)!;
  if (!def.load || k === shown) { dress(k, def.load ? icons : null); ready = Promise.resolve(); return; }
  const pixel = k === 'y2k' || k === 'retro';
  ready = Promise.all([def.load(), pixel ? import('../skins/pixelIcons').then((m) => m.pixelIcons) : null])
    .then(([, set]) => { if (getSkin() === k) dress(k, set); })
    .catch(() => { /* no connection and never downloaded before: the look on the page stays */ });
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
/** 'all' and every chat that has a background of its own. */
export const backgroundScopes = (): string[] => ['all', ...Object.keys(store.chats)];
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
