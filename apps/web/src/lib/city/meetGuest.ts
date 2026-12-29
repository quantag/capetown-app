// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Room, RoomEvent } from 'livekit-client';
import { API_URL } from '../apiUrl';
import { lookOf, type Look } from '../figure/look';
import { visitId } from './ghost';
import { guestName, type Meet, type Person } from './people';
import { dataOnly, listen, tellPlace, tellTalk } from './room';

/**
 * The village on the information site, met by a visitor with no account: a pass from our server for a data-only room,
 * under a name made up there ("Guest-12345"). Loaded and asked for only after the visitor pressed "Meet others". Without
 * credentials, and every request is plain text (apps/server/src/city.ts). The seat's key is known to this page alone.
 */
const ask = async <T,>(path: string, body: string): Promise<T> => {
  const r = await fetch(`${API_URL}/city/guest${path}`, { method: 'POST', credentials: 'omit', referrerPolicy: 'strict-origin', headers: { 'content-type': 'text/plain' }, body });
  if (!r.ok) throw new Error('No connection.');
  return r.json() as Promise<T>;
};
interface Pass { full?: true; url: string; token: string; seat: string; key: string; name: string; stayMs: number }

/** Null: there is no place for a guest now, and one walks alone. */
export async function joinAsGuest(): Promise<Meet | null> {
  let closed = false, room: Room | null = null, mine = '', timer: ReturnType<typeof setInterval> | undefined, again: ReturnType<typeof setTimeout> | undefined;
  let listener: (people: Person[]) => void = () => {}, left: (id?: string) => void = () => {}, said: (from: string, name: string, raw: Uint8Array) => void = () => {};
  const people = new Map<string, Person>(), say = () => listener([...people.values()]);
  const leave = () => { if (mine) void ask('/leave', mine).catch(() => {}); mine = ''; };
  const meet: Meet = {
    name: '', unseen: false, admin: false, hidden: 0,
    tell(p) { tellPlace(room, p); }, onPeople(l) { listener = l; say(); }, onLeft(l) { left = l; }, onTalk(l) { said = l; },
    me: () => (room?.state === 'connected' ? room.localParticipant.identity : ''), talk(to, raw) { tellTalk(room, to, raw); },
    close() { closed = true; clearInterval(timer); clearTimeout(again); const r = room; room = null; void r?.disconnect().catch(() => {}); leave(); },
  };
  seated = () => mine;
  const enter = async (): Promise<boolean> => {
    const pass = await ask<Pass>('', visitId());
    if (pass.full) return false;
    mine = `${pass.seat}.${pass.key}`;
    if (closed) { leave(); return false; }
    if (!dataOnly(pass.token)) { leave(); throw new Error('Not such a pass.'); }
    meet.name = guestName(pass.name);
    const r = new Room(); room = r; people.clear();
    listen(r, { mine: (x) => x === room, admin: () => false, put(p) { people.set(p.id, p); say(); }, left(id) { if (people.delete(id)) say(); left(id); }, talk: (from, name, raw) => said(from, name, raw) });
    r.on(RoomEvent.Disconnected, () => { if (closed || room !== r) return; people.clear(); say(); left(); clearInterval(timer); again = setTimeout(() => { void enter().catch(() => {}); }, 6000); });
    try { await r.connect(pass.url, pass.token); } catch (e) { room = null; leave(); throw e; }
    clearInterval(timer);
    timer = setInterval(() => { void ask<{ gone?: true }>('/stay', mine).then((a) => { if (a.gone && room === r) void r.disconnect(); }).catch(() => {}); }, pass.stayMs);
    return true;
  };
  return await enter() ? meet : null;
}

let seated = () => '';
/** The 3D person of somebody with a name in my room. Their photo is shown on their profile, and not here. */
export async function guestLook(name: string): Promise<{ look?: Look } | null> {
  const s = seated(); if (!s) return null;
  const a = await ask<{ figure?: string }>('/look', `${s}.${name}`).catch(() => null);
  const look = a?.figure ? lookOf(a.figure) : null;
  return look && { look };
}
