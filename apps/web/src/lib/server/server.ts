// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import type { Backend } from '../backend';
import { staffCall } from '../moderation';
import { friendly } from '../passkeys';

/**
 * The app "Server" (Apps, Tools, for the admin): the servers right now, and the few things that can be done to them
 * (the server's control.ts). `door` is null where the service that does them is not there: the app then only shows.
 */
export type Run = 'running' | 'restarting' | 'exited' | 'paused' | 'created' | 'dead' | 'missing' | 'away' | 'other';
export interface Facts { run: Run; since: number; restarts: number; mem: number; health: '' | 'healthy' | 'unhealthy' | 'starting' }
export interface DoorNode extends Facts { name: string; id: string; away: boolean; ready: boolean; out: boolean }
export type Action = { do: 'restart' | 'out' | 'in' | 'count'; to: string };
export type How = 'ok' | 'last' | 'gone' | 'room' | 'memory' | 'busy' | 'failed' | 'limit';
export interface Done extends Action { id: string; at: number; ended: number; how: How }
export interface Door {
  at: number; docker: boolean; most: number; nodes: DoorNode[]; services: (Facts & { name: 'db' | 'redis' | 'calls' | 'monitor' })[];
  disk: { free: number; total: number }; doing: (Action & { id: string; at: number }) | null; done: Done[];
}
export type Servers = Backend & { door: Door | null };

/** The first call may ask for the passkey; `quiet` never does. */
export const servers = (quiet = false) => (quiet ? api<Servers>('GET', '/control') : staffCall(() => api<Servers>('GET', '/control')));

/** Asks for the passkey for exactly this action, and hands it to the server. Answers its number in the list of what was done. */
export async function press(action: Action): Promise<string> {
  try {
    const { startAuthentication } = await import('@simplewebauthn/browser');
    const optionsJSON = await api('POST', '/control/ask', action);
    return (await api<{ id: string }>('POST', '/control/do', { response: await startAuthentication({ optionsJSON }) })).id;
  } catch (e) {
    throw friendly(e);
  }
}

export const SERVICES: Record<string, string> = { db: 'Database', redis: 'Redis', calls: 'Calls', monitor: 'Monitor' };
const named = (to: string) => SERVICES[to] ?? to;
/** "Restarting api-2", for what is under way. */
export const doingText = (a: Action): string => (a.do === 'restart' ? `Restarting ${named(a.to)}` : a.do === 'out' ? `Taking ${a.to} out` : a.do === 'in' ? `Putting ${a.to} back` : `Changing to ${a.to} ${a.to === '1' ? 'node' : 'nodes'}`);
/** "api-2 restarted", for what is over. */
export const doneText = (a: Action): string => (a.do === 'restart' ? `${named(a.to)} restarted` : a.do === 'out' ? `${a.to} taken out` : a.do === 'in' ? `${a.to} put back` : `${a.to} ${a.to === '1' ? 'node' : 'nodes'} on this server`);
export const HOW: Record<How, string> = {
  ok: 'done', last: 'not done: no other node of this server would be left to answer', gone: 'not done: it is not there any more', room: 'not done: the database has no room for so many', memory: 'not done: too little free memory on the server', busy: 'not done: the server was being updated just then',
  failed: 'did not work: the reason stands in the log on the server', limit: 'not done: too many actions in one hour',
};
/** What a press will do, in the words of the question before it. */
export function question(a: Action, d: Door): { title: string; text: string; yes: string } {
  const here = d.nodes.filter((n) => !n.away), others = here.some((n) => n.name !== a.to && n.ready && !n.out);
  if (a.do === 'restart' && a.to === 'calls') return { title: 'Restart Calls?', text: 'Every call that is under way ends. New calls work again after a few seconds.', yes: 'Restart' };
  if (a.do === 'restart' && a.to === 'monitor') return { title: 'Restart the Monitor?', text: 'For a few seconds nobody watches the servers. Nothing else is affected.', yes: 'Restart' };
  if (a.do === 'restart') return { title: `Restart ${a.to}?`, text: others ? 'Its open connections move to the other nodes. This takes about ten seconds.' : 'No other node answers right now, so GateCape is away until this one runs again, about ten seconds.', yes: 'Restart' };
  if (a.do === 'out') return { title: `Take ${a.to} out?`, text: 'It gets no new requests until you put it back, also after an update. It goes on running, and connections that are open stay.', yes: 'Take out' };
  if (a.do === 'in') return { title: `Put ${a.to} back?`, text: 'It gets requests again like the others.', yes: 'Put back' };
  const n = Number(a.to), more = n > here.length;
  return { title: more ? 'Add a node?' : `Take api-${here.length} away?`, text: more ? `Then ${n} nodes run on this server. The new one starts in about half a minute.` : `Then ${n} ${n === 1 ? 'node runs' : 'nodes run'} on this server. Its open connections move to the others.`, yes: more ? 'Add' : 'Take away' };
}
