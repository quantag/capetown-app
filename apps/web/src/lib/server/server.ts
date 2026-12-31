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
/** The last six are for a data node (a server that keeps files or copies of the database): `to` is its id, for 'data-limit' its id and a number of GB. */
export type Action = { do: 'restart' | 'out' | 'in' | 'count' | 'data-on' | 'data-off' | 'copies-on' | 'copies-off' | 'data-limit' | 'data-undo'; to: string };
export const forData = (a: Action) => a.do.startsWith('data-') || a.do.startsWith('copies-');
/** What is asked of a data node and is done a day later, unless it is called back. */
export interface Waiting extends Action { id: string; at: number; due: number }
export type How = 'ok' | 'last' | 'gone' | 'room' | 'memory' | 'busy' | 'failed' | 'limit' | 'waits';
export interface Done extends Action { id: string; at: number; ended: number; how: How }
/** `pc`: what the one file of the app PC takes of this drive (0: it is not here), `pcUsed`: how much of it the machines have filled. */
export interface Drive { at: string; total: number; free: number; used: number; holds: ('system' | 'database' | 'files')[]; pc?: number; pcUsed?: number }
export interface Door {
  at: number; docker: boolean; most: number; nodes: DoorNode[]; services: (Facts & { name: 'db' | 'redis' | 'calls' | 'monitor' })[];
  disk: { free: number; total: number }; /** The drives of the machine; none from a service of before 1.316. */ drives?: Drive[]; doing: (Action & { id: string; at: number }) | null; done: Done[]; /** None from a service of before 1.327. */ waiting?: Waiting[];
}
/** `names`: the admin's own names for the servers, by id ('main', 'mirror', or the id of a node elsewhere). */
export interface Runs { server: string; kind: string; of: string; state: 'ok' | 'off' | 'emptying' | 'failed' | string; at: number; note: string; facts: { files?: number; bytes?: number; free?: number; total?: number; room?: number; left?: number; trialAt?: number }; trial: '' | 'ok' | 'bad' }
/** `services`: what the other servers do for this one (none from a server of before 1.325); `copies`: on how many servers each file is kept, 0: not said. */
export type Servers = Backend & { door: Door | null; names?: Record<string, string>; services?: Runs[]; copies?: number };
/** Gives a server a name, or takes it away with ''. Answers all names. */
export const rename = (id: string, name: string) => staffCall(() => api<{ names: Record<string, string> }>('PUT', '/control/name', { id, name })).then((r) => r.names);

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
/** How a server is called on the page: its id until the page says otherwise. */
export type Named = (id: string) => string;
const self: Named = (id) => id;
const node = (a: Action) => a.to.split(' ')[0], gb = (a: Action) => a.to.split(' ')[1] ?? '';
/** What is asked of a data node, as the middle of a sentence: "takes no new files". */
export const wishText = (a: Action): string => (a.do === 'data-off' ? 'takes no new files' : a.do === 'copies-off' ? 'takes no more copies of the database' : a.do === 'data-limit' ? `may hold at most ${gb(a)} GB of files` : a.do === 'data-on' ? 'takes new files again' : a.do === 'copies-on' ? 'takes copies of the database' : 'goes on as it is');
/** "Restarting api-2", for what is under way. */
export const doingText = (a: Action, name: Named = self): string => (forData(a) ? (a.do === 'data-undo' ? `Calling back what was asked of ${name(node(a))}` : `Asking that ${name(node(a))} ${wishText(a)}`)
  : a.do === 'restart' ? `Restarting ${named(a.to)}` : a.do === 'out' ? `Taking ${a.to} out` : a.do === 'in' ? `Putting ${a.to} back` : `Changing to ${a.to} ${a.to === '1' ? 'node' : 'nodes'}`);
/** "api-2 restarted", for what is over. */
export const doneText = (a: Action, name: Named = self): string => (forData(a) ? (a.do === 'data-undo' ? `What was asked of ${name(node(a))} was called back` : `${name(node(a))} ${wishText(a)}`)
  : a.do === 'restart' ? `${named(a.to)} restarted` : a.do === 'out' ? `${a.to} taken out` : a.do === 'in' ? `${a.to} put back` : `${a.to} ${a.to === '1' ? 'node' : 'nodes'} on this server`);
export const HOW: Record<How, string> = {
  ok: 'done', last: 'not done: no other node of this server would be left to answer', gone: 'not done: it is not there any more', room: 'not done: the database has no room for so many', memory: 'not done: too little free memory on the server', busy: 'not done: the server was being updated just then',
  failed: 'did not work: the reason stands in the log on the server', limit: 'not done: too many actions in one hour', waits: 'asked. It is done a day later and can be called back until then',
};
/** How it ended, in words; what waits is no failure. */
export const howText = (d: Done): string => (forData(d) && d.how === 'last' ? (d.do === 'copies-off' ? 'not done: no other server takes copies of the database' : 'not done: no other server would take the files')
  : forData(d) && d.how === 'gone' ? (d.do === 'data-undo' ? 'nothing was waiting' : 'not done: there is no such server') : forData(d) && d.how === 'limit' ? 'not done: too much is waiting already' : HOW[d.how]);
/** What a press will do, in the words of the question before it. */
export function question(a: Action, d: Door, name: Named = self): { title: string; text: string; yes: string } {
  if (forData(a)) {
    const n = name(node(a)), LATER = 'This makes things less safe, so it is not done now: it takes effect in 24 hours, the monitor tells the support account at once, and until then you can call it back here.';
    if (a.do === 'data-off') return { title: `${n}: take no new files?`, text: `The files that are there stay, new ones are not sent there any more. ${LATER}`, yes: 'Ask for it' };
    if (a.do === 'copies-off') return { title: `${n}: no more copies of the database?`, text: `The copies that are there stay until they are old, new ones are not sent there any more. ${LATER}`, yes: 'Ask for it' };
    if (a.do === 'data-limit') return { title: `${n}: at most ${gb(a)} GB of files?`, text: 'It will hold no more than that. Every change of the limit takes effect in 24 hours; the monitor tells the support account at once, and until then you can call it back here.', yes: 'Ask for it' };
    if (a.do === 'data-on') return { title: `${n}: take new files again?`, text: 'It gets every uploaded file again, beginning with those it missed. This is done at once.', yes: 'Switch on' };
    if (a.do === 'copies-on') return { title: `${n}: take copies of the database?`, text: 'It gets an encrypted copy of the database every few minutes. It cannot read them. This is done at once.', yes: 'Switch on' };
    return { title: `Call back what was asked of ${n}?`, text: 'Everything that waits for this server is dropped, and it goes on as it is now.', yes: 'Call back' };
  }
  const here = d.nodes.filter((n) => !n.away), others = here.some((n) => n.name !== a.to && n.ready && !n.out);
  if (a.do === 'restart' && a.to === 'calls') return { title: 'Restart Calls?', text: 'Every call that is under way ends. New calls work again after a few seconds.', yes: 'Restart' };
  if (a.do === 'restart' && a.to === 'monitor') return { title: 'Restart the Monitor?', text: 'For a few seconds nobody watches the servers. Nothing else is affected.', yes: 'Restart' };
  if (a.do === 'restart') return { title: `Restart ${a.to}?`, text: others ? 'Its open connections move to the other nodes. This takes about ten seconds.' : 'No other node answers right now, so GateCape is away until this one runs again, about ten seconds.', yes: 'Restart' };
  if (a.do === 'out') return { title: `Take ${a.to} out?`, text: 'It gets no new requests until you put it back, also after an update. It goes on running, and connections that are open stay.', yes: 'Take out' };
  if (a.do === 'in') return { title: `Put ${a.to} back?`, text: 'It gets requests again like the others.', yes: 'Put back' };
  const n = Number(a.to), more = n > here.length;
  return { title: more ? 'Add a node?' : `Take api-${here.length} away?`, text: more ? `Then ${n} nodes run on this server. The new one starts in about half a minute.` : `Then ${n} ${n === 1 ? 'node runs' : 'nodes run'} on this server. Its open connections move to the others.`, yes: more ? 'Add' : 'Take away' };
}
