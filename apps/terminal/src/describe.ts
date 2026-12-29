// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine, type Message } from './client';
import { clean } from './text';
import { gameName } from '../../web/src/lib/games';
import { duelName } from '../../web/src/lib/games/duel';
import { clock, dateTime } from '../../web/src/lib/time';

export const size = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);
const secs = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** What a message says, in words. What a terminal cannot show is named, with where to open it. */
export function describe(m: Message): string {
  const words = clean(m.text ?? '', true).trim(), under = words ? `\n${words}` : '';
  const once = clean(m.onceKind ?? 'message');
  if (m.once) return m.mine ? `[View-once ${once}]` : m.opened ? `[View-once ${once}, opened]` : `[View-once ${once}: open it on your phone or in the browser]`;
  if (m.sched) return `[${m.sched.cancelled ? 'Cancelled' : 'Scheduled'} ${m.sched.video ? 'video' : 'voice'} call, ${dateTime(m.sched.when)}${m.sched.topic ? `: ${clean(m.sched.topic)}` : ''}]`;
  if (m.todo) return `[Task${m.todo.done ? ', done' : ''}: ${clean(m.todo.title)}${m.todo.due ? `, due ${clean(m.todo.due)}` : ''}]`;
  if (m.sticker) return `[Sticker: ${clean(m.sticker)}]`;
  if (m.game) return `[${gameName(m.game.kind)}: play it in the app]`;
  if (m.duel) return `[${duelName(m.duel.game)} challenge: play it in the app]`;
  if (m.race) return '[A game for several players: play it in the app]';
  if (m.loc) return `[${m.loc.live ? 'Live location' : 'Location'}] https://www.openstreetmap.org/?mlat=${m.loc.lat.toFixed(5)}&mlon=${m.loc.lon.toFixed(5)}`;
  if (m.card) return `[Contact: ${clean(m.card.name)}${m.card.username ? ` @${clean(m.card.username)}` : ''}]`;
  if (m.type === 'call') {
    const c = m.call!;
    return c.action === 'invite' ? `[${c.mode === 'urgent' ? 'Urgent ' : ''}${c.video ? 'Video' : 'Voice'} call]` : c.action === 'move' ? '[The call moved to a group]' : '[Call ended]';
  }
  if (m.type === 'file' && m.file) {
    if (m.voice) return `[Voice message, ${secs(m.voice.dur)}]${under}`;
    if (m.round) return `[Video message, ${secs(m.round.dur)}]${under}`;
    if (m.mysticker) return '[Sticker]';
    const kind = /^image\//.test(m.file.mime) ? 'Photo' : /^video\//.test(m.file.mime) ? 'Video' : 'File';
    return `[${kind}: ${clean(m.file.name)}, ${size(m.file.size)}]${under}`;
  }
  return `${m.story ? `[Reply to a story: ${clean(m.story)}] ` : ''}${words}`;
}

export const oneLine = (m: Message): string => describe(m).replace(/\s*\n\s*/g, ' ');

/** For scripts (`capetown read --json`). */
export function plain(m: Message) {
  return {
    id: m.id, at: new Date(m.at).toISOString(), from: m.from, name: engine.nameOf(m.from), mine: m.mine, type: m.type, text: m.once ? undefined : m.text, says: describe(m),
    ...(m.file && !m.once ? { file: { name: m.file.name, size: m.file.size, type: m.file.mime } } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}), ...(m.edited ? { edited: true } : {}),
  };
}

export const TODAY = (ms: number) => new Date(ms).toDateString() === new Date().toDateString();
export const shortTime = (ms: number): string => {
  if (!ms) return '';
  if (TODAY(ms)) return clock(ms);
  return Date.now() - ms < 6 * 86_400_000 ? new Date(ms).toLocaleDateString([], { weekday: 'short' }) : new Date(ms).toLocaleDateString([], { day: '2-digit', month: '2-digit' });
};
export { clock };
