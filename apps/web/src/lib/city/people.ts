// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { RIDES } from './ride';

/**
 * Other people in the city: what one device tells the others about where its person stands, and what is believed of
 * what arrives. The one thing that travels is a packet of six bytes: where (x and z in centimetres), which way the
 * person looks, whether they walk, whether they are in the village or on another planet, and which of the village's cars and scooters they drive. Nothing else is read, whatever arrives: no text, no longer or shorter packet.
 * Who somebody is does not travel in it at all: the name comes from the pass the server signed (lib/city/meet.ts).
 */
export interface Place { x: number; z: number; /** The way the person faces, as a figure's turn. */ face: number; walking: boolean; /** Behind which portal somebody is (PORTALS, lib/city/plan.ts), and x and z are places there; nothing in the village. */ planet?: 0 | 1 | 2; /** The number of the car or scooter they drive (RIDES, ride.ts), only in the village; nothing on foot. */ ride?: number }
export interface Person extends Place { /** Of this visit only. */ id: string; /** "@username", "Guest-12345" for a visitor with no account, or '' for somebody who shows none. */ name: string; /** A visitor with no account, by the server's word in the pass: drawn as a traveller. */ guest?: boolean; /** In the same room as I: one can talk to them. */ here?: boolean; /** An administrator of the service, by the server's word in the pass: drawn with an aura. */ aura?: boolean; /** Drawn pale and see-through: only in an administrator's own view. */ ghost?: boolean; /** Only a dark spot on the ground, no figure: likewise only in an administrator's own view. */ shadow?: boolean }

export const PACKET = 6;
/** At most this many packets a second are taken from one sender, and this many people are shown. */
export const TAKEN_A_SECOND = 15, SHOWN = 40, SHOWN_ADMIN = 120;
/** How often a place is told: while walking, and while standing. */
export const TELL_MS = 125, TELL_STILL_MS = 1000;

export function pack(p: Place): Uint8Array {
  const raw = new Uint8Array(PACKET), v = new DataView(raw.buffer), cm = (m: number) => Math.max(-32767, Math.min(32767, Math.round(m * 100)));
  v.setInt16(0, cm(p.x)); v.setInt16(2, cm(p.z));
  raw[4] = Math.round((((p.face % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 256) & 255;
  raw[5] = (p.walking ? 1 : 0) | (p.planet ?? 0) * 2 | (p.planet ? 0 : p.ride ?? 0) << 3;
  return raw;
}
/** Null for anything that is not exactly such a packet. */
export function unpack(raw: Uint8Array): Place | null {
  if (!(raw instanceof Uint8Array) || raw.length !== PACKET || (raw[5] & 7) > 5 || raw[5] >> 3 > RIDES.length || (raw[5] >> 3 && raw[5] & 6)) return null;
  const v = new DataView(raw.buffer, raw.byteOffset, PACKET);
  return { x: v.getInt16(0) / 100, z: v.getInt16(2) / 100, face: raw[4] / 256 * Math.PI * 2, walking: (raw[5] & 1) === 1, ...(raw[5] & 6 ? { planet: (raw[5] >> 1 & 3) as 1 | 2 } : {}), ...(raw[5] >> 3 ? { ride: raw[5] >> 3 } : {}) };
}
/** A name as the server writes it into a pass; anything else is no name. */
export const shownName = (name: unknown): string => (typeof name === 'string' && /^@[A-Za-z][A-Za-z0-9_]{2,31}$/.test(name) ? name : '');
/** And that of a guest, believed only together with the server's mark for guests. */
export const guestName = (name: unknown): string => (typeof name === 'string' && /^Guest-\d{5}$/.test(name) ? name : 'Guest');

/** The meeting as the city's window sees it. */
export interface Meet {
  /** How the others see this person: "@username", "Guest-12345" or ''. */
  name: string;
  unseen: boolean;
  /** Tell the others where one stands. Does nothing for somebody unseen. */
  tell(p: Place): void;
  /** An administrator who can be seen: walks with an aura and sees everybody. `hidden`: how many walk unseen. */
  admin: boolean; hidden: number;
  /** Called whenever somebody moved, came or left. */
  onPeople(l: (people: Person[]) => void): void;
  /** Somebody of my room left it, or (no id) I am in none any more. */
  onLeft(l: (id?: string) => void): void;
  /** My own id in the room, and the packets of a talk (talk.ts) to and from one person in it. */
  me(): string;
  talk(to: string, raw: Uint8Array): void;
  onTalk(l: (from: string, name: string, raw: Uint8Array) => void): void;
  /** Only with an account: tells the moderators about somebody, and never to meet them again. */
  report?(id: string, reason: string, note: string, lines: { text: string; at: number; mine: boolean }[]): Promise<void>;
  block?(id: string): Promise<void>;
  close(): void;
}
