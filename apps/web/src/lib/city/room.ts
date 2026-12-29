// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Room, RoomEvent, type RemoteParticipant } from 'livekit-client';
import { TAKEN_A_SECOND, guestName, pack, shownName, unpack, type Person, type Place } from './people';

/**
 * What is the same for everybody in a room of the village, with an account (meet.ts) or without (meetGuest.ts): who is
 * there, by the server's word in their pass, and the two things that travel. A place is six bytes and has no topic; a
 * packet of a talk (talk.ts) has its own topic and goes to one person. Neither is ever read as the other.
 */
export const TALK_TOPIC = 'talk';
const TALK_A_SECOND = 10;
/** The pass must be one for data alone: a server that hands out anything else is not believed. */
export function dataOnly(token: string): boolean {
  let grant: { canPublish?: boolean; room?: string } | undefined;
  try { grant = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video; } catch { /* refused */ }
  return !!grant && grant.canPublish === false && /^city\.\d+$/.test(grant.room ?? '');
}
export const isAura = (who: RemoteParticipant) => who.metadata === 'aura';
/** Who somebody is: "@username", "Guest-12345" for a guest by the server's own mark, or ''. */
const nameOf = (who: RemoteParticipant) => (who.metadata === 'guest' ? guestName(who.name) : shownName(who.name));

export interface Heard {
  /** Is this the room I stand in myself? */
  mine(r: Room): boolean;
  /** I am an administrator who can be seen: whoever has no name is drawn pale. */
  admin(): boolean;
  put(p: Person): void;
  left(id: string): void;
  talk(from: string, name: string, raw: Uint8Array): void;
}
export function listen(r: Room, on: Heard): void {
  const taken = new Map<string, { at: number; n: number }>();
  const often = (key: string, most: number) => { const now = Date.now(), t = taken.get(key); if (!t || now - t.at >= 1000) { taken.set(key, { at: now, n: 1 }); return false; } return ++t.n > most; };
  r.on(RoomEvent.DataReceived, (raw: Uint8Array, from?: RemoteParticipant, _kind?: unknown, topic?: string) => {
    if (!from || !from.identity.startsWith('city-')) return;
    if (topic === TALK_TOPIC) { if (on.mine(r) && !often(`talk ${from.identity}`, TALK_A_SECOND)) on.talk(from.identity, nameOf(from), raw); return; }
    // An administrator is in every room, and drawn once: from the one that is mine.
    if (topic || (!on.mine(r) && isAura(from))) return;
    const p = unpack(raw); if (!p || often(from.identity, TAKEN_A_SECOND)) return;
    const name = nameOf(from), guest = from.metadata === 'guest';
    on.put({ ...p, id: from.identity, name, ...(guest ? { guest: true } : isAura(from) ? { aura: true } : on.admin() && !name ? { ghost: true } : {}), ...(on.mine(r) ? { here: true } : {}) });
  });
  r.on(RoomEvent.ParticipantDisconnected, (who: RemoteParticipant) => { taken.delete(who.identity); taken.delete(`talk ${who.identity}`); on.left(who.identity); });
}
const up = (r: Room | null): r is Room => r?.state === 'connected';
export const tellPlace = (r: Room | null, p: Place) => { if (up(r)) void r.localParticipant.publishData(pack(p) as Uint8Array<ArrayBuffer>, { reliable: false }).catch(() => {}); };
export const tellTalk = (r: Room | null, to: string, raw: Uint8Array) => { if (up(r)) void r.localParticipant.publishData(raw as Uint8Array<ArrayBuffer>, { reliable: true, topic: TALK_TOPIC, destinationIdentities: [to] }).catch(() => {}); };
