// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { DisconnectReason, Room, RoomEvent, type RemoteParticipant } from 'livekit-client';
import { api } from '../api';
import { TAKEN_A_SECOND, pack, shownName, unpack, type Meet, type Person, type Place } from './people';

/**
 * The room in which signed-in people see each other walk in the city. Only in an account: the server hands out a
 * pass (apps/server/src/city.ts) for a data-only room of the call server. The pass decides who one is to the others:
 * a random id for this visit and a name the server signed, "@username" or none. Nothing in a packet is believed
 * about that, nor about the aura of an administrator, which is a word in the pass too.
 *
 * An administrator who can be seen gets passes to the other rooms as well, and asks every two seconds where those
 * walk who are in no room: visitors of the information site, and as shadows those who hid from the others.
 */
const LOOK_MS = 2000;
export async function joinCity(unseen: boolean): Promise<Meet> {
  let closed = false, room: Room | null = null, seat = '', timer: ReturnType<typeof setInterval> | undefined, again: ReturnType<typeof setTimeout> | undefined, looking: ReturnType<typeof setInterval> | undefined;
  let listener: (people: Person[]) => void = () => {};
  const further = new Map<string, Room>(); let ghosts: Person[] = [];
  const people = new Map<string, Person>(), taken = new Map<string, { at: number; n: number }>();
  const say = () => listener([...people.values(), ...ghosts]);
  const meet: Meet = {
    name: '', unseen, admin: false, hidden: 0,
    tell(p: Place) { if (!unseen) for (const r of [room, ...further.values()]) if (r?.state === 'connected') void r.localParticipant.publishData(pack(p) as Uint8Array<ArrayBuffer>, { reliable: false }).catch(() => {}); },
    onPeople(l) { listener = l; say(); },
    close() { closed = true; clearInterval(timer); clearTimeout(again); leaveFurther(); const r = room; room = null; void r?.disconnect().catch(() => {}); if (seat) void api('POST', '/city/leave', { seat }).catch(() => {}); },
  };
  const leaveFurther = () => { clearInterval(looking); const all = [...further.values()]; further.clear(); ghosts = []; for (const r of all) void r.disconnect().catch(() => {}); };
  // The pass must be one for data alone: a server that hands out anything else is not believed.
  const dataOnly = (token: string) => {
    let grant: { canPublish?: boolean; room?: string } | undefined;
    try { grant = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video; } catch { /* refused */ }
    return !!grant && grant.canPublish === false && /^city\.\d+$/.test(grant.room ?? '');
  };
  const hear = (r: Room) => {
    // An administrator is in every room, and drawn once: from the one that is mine.
    const aura = (who: RemoteParticipant) => who.metadata === 'aura';
    r.on(RoomEvent.DataReceived, (raw: Uint8Array, from?: RemoteParticipant) => {
      if (!from || !from.identity.startsWith('city-') || (r !== room && aura(from))) return;
      const p = unpack(raw); if (!p) return;
      const now = Date.now(), t = taken.get(from.identity);
      if (!t || now - t.at >= 1000) taken.set(from.identity, { at: now, n: 1 }); else if (++t.n > TAKEN_A_SECOND) return;
      const name = shownName(from.name);
      people.set(from.identity, { ...p, id: from.identity, name, ...(aura(from) ? { aura: true } : meet.admin && !name ? { ghost: true } : {}) });
      say();
    });
    r.on(RoomEvent.ParticipantDisconnected, (who: RemoteParticipant) => { taken.delete(who.identity); if (people.delete(who.identity)) say(); });
  };
  const lookAround = async (main: Room) => {
    const a = await api<{ ghosts: { n: number; p: string; shadow?: true }[]; unseen: number; more: boolean }>('GET', '/city/ghosts');
    if (closed || room !== main) return;
    ghosts = a.ghosts.flatMap((g) => { const p = unpack(Uint8Array.from(atob(g.p), (c) => c.charCodeAt(0))); return p ? [{ ...p, id: `ghost-${g.n}`, name: '', ...(g.shadow ? { shadow: true } : { ghost: true }) }] : []; });
    meet.hidden = a.unseen; say();
    if (!a.more) return;
    const got = await api<{ rooms: { seat: string; token: string }[] }>('POST', '/city/rooms', { seat });
    for (const pass of got.rooms) {
      if (closed || room !== main) return;
      if (!dataOnly(pass.token)) continue;
      const r = new Room(); further.set(pass.seat, r); hear(r);
      r.on(RoomEvent.Disconnected, (why) => {
        if (further.get(pass.seat) !== r) return;
        further.delete(pass.seat);
        for (const who of r.remoteParticipants.keys()) people.delete(who);
        say();
        // Put out, because nobody is left there: well. Cut off: everything anew.
        if (why !== DisconnectReason.PARTICIPANT_REMOVED && why !== DisconnectReason.ROOM_DELETED && room === main) void main.disconnect();
      });
      await r.connect(url, pass.token).catch(() => { further.delete(pass.seat); });
    }
  };
  let url = '';
  const enter = async () => {
    const pass = await api<{ url: string; token: string; seat: string; name: string; admin?: boolean; stayMs: number }>('POST', '/city/pass', { unseen });
    if (import.meta.env.DEV) Object.assign(window, { __cityPass: pass.token });
    if (closed) { void api('POST', '/city/leave', { seat: pass.seat }).catch(() => {}); return; }
    if (!dataOnly(pass.token)) throw new Error('The city needs the newest server. Please try again later.');
    seat = pass.seat; url = pass.url; meet.name = shownName(pass.name); meet.admin = pass.admin === true && !unseen;
    const r = new Room(); room = r; people.clear(); taken.clear();
    hear(r);
    // Put out (the seat ended, or the account entered elsewhere) or cut off: once more after a moment, with a new pass.
    r.on(RoomEvent.Disconnected, () => { if (closed || room !== r) return; leaveFurther(); people.clear(); say(); clearInterval(timer); again = setTimeout(() => { void enter().catch(() => {}); }, 4000); });
    await r.connect(pass.url, pass.token);
    clearInterval(timer);
    timer = setInterval(() => { void api<{ gone?: boolean }>('POST', '/city/stay', { seat }).then((a) => { if (a.gone && room === r) void r.disconnect(); }).catch(() => {}); }, pass.stayMs);
    if (!meet.admin) return;
    let busy = false;
    const look = () => { if (busy || document.hidden || room !== r) return; busy = true; void lookAround(r).catch(() => {}).finally(() => { busy = false; }); };
    clearInterval(looking); looking = setInterval(look, LOOK_MS); look();
  };
  await enter();
  return meet;
}
