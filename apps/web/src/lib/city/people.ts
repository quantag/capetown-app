// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Other people in the city: what one device tells the others about where its person stands, and what is believed of
 * what arrives. The one thing that travels is a packet of six bytes: where (x and z in centimetres), which way the
 * person looks, whether they walk, and whether they are in the village or on the other planet. Nothing else is read, whatever arrives: no text, no longer or shorter packet.
 * Who somebody is does not travel in it at all: the name comes from the pass the server signed (lib/city/meet.ts).
 */
export interface Place { x: number; z: number; /** The way the person faces, as a figure's turn. */ face: number; walking: boolean; /** On the other planet (lib/city/planet.ts), and x and z are places there. */ planet?: boolean }
export interface Person extends Place { /** Of this visit only. */ id: string; /** "@username", or '' for somebody who shows none. */ name: string; /** An administrator of the service, by the server's word in the pass: drawn with an aura. */ aura?: boolean; /** Drawn pale and see-through: only in an administrator's own view. */ ghost?: boolean; /** Only a dark spot on the ground, no figure: likewise only in an administrator's own view. */ shadow?: boolean }

export const PACKET = 6;
/** At most this many packets a second are taken from one sender, and this many people are shown. */
export const TAKEN_A_SECOND = 15, SHOWN = 40, SHOWN_ADMIN = 120;
/** How often a place is told: while walking, and while standing. */
export const TELL_MS = 125, TELL_STILL_MS = 1000;

export function pack(p: Place): Uint8Array {
  const raw = new Uint8Array(PACKET), v = new DataView(raw.buffer), cm = (m: number) => Math.max(-32767, Math.min(32767, Math.round(m * 100)));
  v.setInt16(0, cm(p.x)); v.setInt16(2, cm(p.z));
  raw[4] = Math.round((((p.face % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 256) & 255;
  raw[5] = (p.walking ? 1 : 0) | (p.planet ? 2 : 0);
  return raw;
}
/** Null for anything that is not exactly such a packet. */
export function unpack(raw: Uint8Array): Place | null {
  if (!(raw instanceof Uint8Array) || raw.length !== PACKET || raw[5] > 3) return null;
  const v = new DataView(raw.buffer, raw.byteOffset, PACKET);
  return { x: v.getInt16(0) / 100, z: v.getInt16(2) / 100, face: raw[4] / 256 * Math.PI * 2, walking: (raw[5] & 1) === 1, ...(raw[5] & 2 ? { planet: true } : {}) };
}
/** A name as the server writes it into a pass; anything else is no name. */
export const shownName = (name: unknown): string => (typeof name === 'string' && /^@[A-Za-z][A-Za-z0-9_]{2,31}$/.test(name) ? name : '');

/** The meeting as the city's window sees it. */
export interface Meet {
  /** How the others see this person: "@username" or ''. */
  name: string;
  unseen: boolean;
  /** Tell the others where one stands. Does nothing for somebody unseen. */
  tell(p: Place): void;
  /** An administrator who can be seen: walks with an aura and sees everybody. `hidden`: how many walk unseen. */
  admin: boolean; hidden: number;
  /** Called whenever somebody moved, came or left. */
  onPeople(l: (people: Person[]) => void): void;
  close(): void;
}
