// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ownKey } from './accounts';
import { api } from './api';
import { mayTell } from './appUse';
import { favorites } from './favorites';

/**
 * Tells the server which apps have a star, so that the page of an app can say how many people have it in Favorites. The
 * server keeps a mark for each and shows only the sum (its favorites.ts). All stars are sent, some seconds after the last press (or what came from another device), and only
 * when they are others than those told last from this device, or once a week (the server may have lost them: a suspension, a
 * new key). What fails is sent at the next change or start. With App Use switched off nothing is sent.
 */
const TOLD = ownKey('capetown.favorites.told'), WAIT = 8000, WEEK = 7 * 86_400_000;

/** Returns what calls it off. */
export function tellFavorites(): () => void {
  const apps = [...favorites()].sort(), now = apps.join(' ');
  try {
    // "<the week it was told in>|<the list>"
    const [week, told = ''] = (localStorage.getItem(TOLD) ?? '').split('|');
    if (told === now && (!now || week === String(Math.floor(Date.now() / WEEK)))) return () => {};
  } catch { return () => {}; }
  const t = setTimeout(() => {
    void (async () => {
      if (!(await mayTell())) return;
      const { kept } = await api<{ kept: boolean }>('PUT', '/me/favorites', { apps });
      if (kept) localStorage.setItem(TOLD, `${Math.floor(Date.now() / WEEK)}|${now}`);
    })().catch(() => { /* the next time */ });
  }, WAIT);
  return () => clearTimeout(t);
}
/** After App Use was switched: the server has none of them now, or may have them again. */
export const forgetTold = (): void => { try { localStorage.removeItem(TOLD); } catch { /* private mode */ } };
