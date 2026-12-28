// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Room, RoomEvent, type RemoteParticipant } from 'livekit-client';
import { api } from '../api';
import { TAKEN_A_SECOND, pack, shownName, unpack, type Meet, type Person, type Place } from './people';

/**
 * The room in which signed-in people see each other walk in the city. Only in an account: the server hands out a
 * pass (apps/server/src/city.ts) for a data-only room of the call server. The pass decides who one is to the others:
 * a random id for this visit and a name the server signed, "@username" or none. Nothing in a packet is believed
 * about that.
 */
export async function joinCity(unseen: boolean): Promise<Meet> {
  let closed = false, room: Room | null = null, seat = '', timer: ReturnType<typeof setInterval> | undefined, again: ReturnType<typeof setTimeout> | undefined;
  let listener: (people: Person[]) => void = () => {};
  const people = new Map<string, Person>(), taken = new Map<string, { at: number; n: number }>();
  const say = () => listener([...people.values()]);
  const meet: Meet = {
    name: '', unseen,
    tell(p: Place) { if (!unseen && room?.state === 'connected') void room.localParticipant.publishData(pack(p) as Uint8Array<ArrayBuffer>, { reliable: false }).catch(() => {}); },
    onPeople(l) { listener = l; say(); },
    close() { closed = true; clearInterval(timer); clearTimeout(again); const r = room; room = null; void r?.disconnect().catch(() => {}); if (seat) void api('POST', '/city/leave', { seat }).catch(() => {}); },
  };
  const enter = async () => {
    const pass = await api<{ url: string; token: string; seat: string; name: string; stayMs: number }>('POST', '/city/pass', { unseen });
    if (import.meta.env.DEV) Object.assign(window, { __cityPass: pass.token });
    if (closed) { void api('POST', '/city/leave', { seat: pass.seat }).catch(() => {}); return; }
    // The pass must be one for data alone: a server that hands out anything else is not believed.
    let grant: { canPublish?: boolean; room?: string } | undefined;
    try { grant = JSON.parse(atob(pass.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video; } catch { /* refused below */ }
    if (!grant || grant.canPublish !== false || !/^city\.\d+$/.test(grant.room ?? '')) throw new Error('The city needs the newest server. Please try again later.');
    seat = pass.seat; meet.name = shownName(pass.name);
    const r = new Room(); room = r; people.clear(); taken.clear();
    r.on(RoomEvent.DataReceived, (raw: Uint8Array, from?: RemoteParticipant) => {
      if (!from || !from.identity.startsWith('city-')) return;
      const p = unpack(raw); if (!p) return;
      const now = Date.now(), t = taken.get(from.identity);
      if (!t || now - t.at >= 1000) taken.set(from.identity, { at: now, n: 1 }); else if (++t.n > TAKEN_A_SECOND) return;
      people.set(from.identity, { ...p, id: from.identity, name: shownName(from.name) });
      say();
    });
    r.on(RoomEvent.ParticipantDisconnected, (who: RemoteParticipant) => { taken.delete(who.identity); if (people.delete(who.identity)) say(); });
    // Put out (the seat ended, or the account entered elsewhere) or cut off: once more after a moment, with a new pass.
    r.on(RoomEvent.Disconnected, () => { if (closed || room !== r) return; people.clear(); say(); clearInterval(timer); again = setTimeout(() => { void enter().catch(() => {}); }, 4000); });
    await r.connect(pass.url, pass.token);
    clearInterval(timer);
    timer = setInterval(() => { void api<{ gone?: boolean }>('POST', '/city/stay', { seat }).then((a) => { if (a.gone && room === r) void r.disconnect(); }).catch(() => {}); }, pass.stayMs);
  };
  await enter();
  return meet;
}
