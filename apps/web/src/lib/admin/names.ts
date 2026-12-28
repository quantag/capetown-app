// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { SITE_GAMES } from '../gamesSite';

/** Games for two in a chat have ids the public list does not carry under the same name. */
const GAME_NAMES: Record<string, string> = Object.fromEntries(SITE_GAMES.map((g) => [g.id, g.name]));

/** 'g:python' to { name: 'Snake', kind: 'Game' }; a tool's name comes from the list the window gives. */
export function appName(app: string, tools: Record<string, string>): { name: string; kind: 'Game' | 'Tool' } {
  const id = app.slice(2);
  return app.startsWith('t:') ? { name: tools[id] ?? id, kind: 'Tool' } : { name: GAME_NAMES[id] ?? id, kind: 'Game' };
}

/** The server's bands of how long an app was in front (appuse.ts). */
export const longName = (band: number): string => ['under 1 min', '1 to 5 min', '5 to 15 min', '15 to 30 min', '30 to 60 min', 'over 1 hour'][band] ?? '';
/** The start of an opening, known to a quarter of an hour: "about 14:15". */
export const startOf = (iso: string): string => `about ${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
