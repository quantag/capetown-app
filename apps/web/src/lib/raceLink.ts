// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Room, RoomEvent, type RemoteParticipant } from 'livekit-client';
import { engine } from './engine';
import { MAX_PACKET, MAX_PIECE } from './games/race';

/**
 * The line between the devices of a race. They meet in a room of the call server, with a pass that allows data
 * packets only: no microphone, no camera. The call server only carries the packets. Each one is encrypted here,
 * before it leaves, with AES-256-GCM under a key that only the chat's members can make:
 *
 *   secret = the chat's MLS exporter (label "capetown-race", "capetown-ahoy" for a battle of ships, "capetown-bomber" for a match of Bomber, "capetown-volley" for volleyball, "capetown-preferans" for a table of cards, "capetown-vr" for a room of VR chat, "capetown-builder" for an island of Builder; context: the race's id), per MLS epoch
 *   key    = HKDF(secret, salt: a random value the sender chose when it joined, info: the sender's user:device)
 *   nonce  = the kind of packet and a counter that only grows
 *
 * So every sender, and every time it joins, has a key of its own, and no key ever sees a nonce twice. The header
 * (kind, epoch, join value, counter, the sender's clock) and the sender's name are covered by the seal.
 *
 * What is refused on arrival: a packet that is too large, from a device whose user is not in the chat, with a
 * counter that did not grow, with an older join value than the one in use, sealed for an epoch this device does
 * not hold (a removed member cannot make the next epoch's key; the old one is forgotten after a few seconds), or
 * one that was held back: each packet carries its sender's clock, and one that took seconds longer than the
 * fastest packet of that sender is dropped. What is known of a sender is kept when it leaves the room, so its old
 * packets cannot be played again as a new arrival; and a sender's first packet must be of the last minutes. A packet that does not open is dropped without a word.
 */
export type Kind = 0 | 1; // 0: a car's place (may get lost), 1: a message (arrives for sure)
const HEAD = 1 + 4 + 16 + 8 + 8;
const LATE_MS = 4000, OLD_KEY_MS = 5000, CLOCKS_MS = 5 * 60_000;
const te = new TextEncoder();

export type RaceLabel = 'capetown-race' | 'capetown-ahoy' | 'capetown-bomber' | 'capetown-volley' | 'capetown-preferans' | 'capetown-vr' | 'capetown-builder';
export interface Person { id: string; user: string; at: number }
export interface RaceLink {
  me: string;
  /** Who is in the room, earliest first: members of the chat only, one device for each user. */
  people(): Person[];
  /** Every device in the room, whoever it is: also those that only listen. */
  everyone(): Person[];
  /** `to`: only the devices named there get it from the call server. */
  send(kind: Kind, data: Uint8Array, to?: string[]): void;
  close(): void;
}
interface Peer { join: string; keys: Map<number, Promise<CryptoKey>>; last: [number, number]; time: number; lead: number }

export async function joinRace(convId: string, raceId: string, on: { packet: (from: string, kind: Kind, data: Uint8Array) => void; change: () => void; closed: () => void; /** Asked before anything is done with a packet: true throws it away at once. For people who were put out or blocked, so that they cannot fill the row the others wait in. */ drop?: (from: string) => boolean }, label: RaceLabel = 'capetown-race'): Promise<RaceLink> {
  const me = engine.myIdentity, most = label === 'capetown-preferans' || label === 'capetown-builder' ? MAX_PIECE : MAX_PACKET;
  // The secret of each epoch this device holds; an older one is forgotten a few seconds after a newer one came.
  const secrets = new Map<number, Promise<CryptoKey>>();
  let epoch = -1;
  const learn = () => {
    const s = engine.raceSecret(convId, raceId, label);
    if (s.epoch === epoch) return;
    const old = epoch; epoch = s.epoch;
    secrets.set(epoch, crypto.subtle.importKey('raw', s.secret as Uint8Array<ArrayBuffer>, 'HKDF', false, ['deriveKey']));
    if (old >= 0) setTimeout(() => { secrets.delete(old); for (const p of peers.values()) p.keys.delete(old); mine.delete(old); }, OLD_KEY_MS);
  };
  const keyFor = async (ep: number, who: string, join: Uint8Array): Promise<CryptoKey> => {
    const base = secrets.get(ep); if (!base) throw new Error('no key for this epoch');
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: join as Uint8Array<ArrayBuffer>, info: te.encode(`${label}-key|${who}`) }, await base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  };
  const peers = new Map<string, Peer>();
  const join = crypto.getRandomValues(new Uint8Array(16)), mine = new Map<number, Promise<CryptoKey>>();
  const counter: [number, number] = [0, 0];
  const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  const nonce = (kind: number, n: number) => { const iv = new Uint8Array(12); iv[0] = kind; new DataView(iv.buffer).setUint32(4, Math.floor(n / 2 ** 32)); new DataView(iv.buffer).setUint32(8, n >>> 0); return iv; };
  const aad = (head: Uint8Array, who: string) => { const w = te.encode(who), a = new Uint8Array(head.length + w.length); a.set(head); a.set(w, head.length); return a; };
  const member = (user: string) => !!engine.conversations.get(convId)?.userIds.includes(user);
  learn();
  const onEpoch = (id: string) => { if (id === convId) { try { learn(); } catch { /* the chat is gone */ } on.change(); } };
  engine.epochListeners.add(onEpoch);

  const { url, token } = await engine.callToken(convId, `race-${raceId}`, 'data');
  // The pass must be the one for data only. A server that has not been updated yet hands out a call's pass.
  let grant: { canPublish?: boolean } | undefined;
  try { grant = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).video; } catch { /* not readable: refused below */ }
  if (!grant || grant.canPublish !== false) { engine.epochListeners.delete(onEpoch); throw new Error('Races between people need the newest server. Please try again later.'); }
  const room = new Room();
  let closed = false;
  const close = () => { if (closed) return; closed = true; engine.epochListeners.delete(onEpoch); engine.wipeListeners.delete(close); room.disconnect().catch(() => {}); };
  engine.wipeListeners.add(close);

  let inbox: Promise<void> = Promise.resolve();
  // For tests: how many packets were taken and how many refused, and the last packet as it went out.
  const stats = { taken: 0, refused: 0, last: null as Uint8Array | null };
  const open = async (from: string, raw: Uint8Array) => { const before = stats.taken; await open1(from, raw); if (stats.taken === before) stats.refused++; };
  const open1 = async (from: string, raw: Uint8Array) => {
    if (raw.length < HEAD + 16 || raw.length > most + HEAD + 16) return;
    const user = from.split(':')[0];
    if (from === me || !member(user)) return;
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), kind = raw[0];
    if (kind !== 0 && kind !== 1) return;
    const ep = v.getUint32(1), jv = raw.slice(5, 21), n = v.getUint32(21) * 2 ** 32 + v.getUint32(25), time = v.getFloat64(29), jh = hex(jv);
    if (!secrets.has(ep) || !Number.isFinite(time)) return;
    let p = peers.get(from);
    const fresh = !p || p.join !== jh;
    // A new join value replaces the old one only if the sender's clock has moved on: an old session played again does not.
    if (p && fresh && time <= p.time) return;
    if (p && !fresh && n <= p.last[kind]) return;
    const lead = Date.now() - time;
    // The first packet of a sender must be of now by this device's clock too (clocks may differ by minutes, not more).
    if (fresh && Math.abs(lead) > CLOCKS_MS) return;
    if (p && !fresh && lead - p.lead > LATE_MS) return;
    const cand: Peer = fresh ? { join: jh, keys: new Map(), last: [0, 0], time: 0, lead } : p!;
    let key = cand.keys.get(ep);
    if (!key) { key = keyFor(ep, from, jv); cand.keys.set(ep, key); }
    let plain: ArrayBuffer;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(kind, n), additionalData: aad(raw.subarray(0, HEAD), from) as Uint8Array<ArrayBuffer> }, await key, raw.subarray(HEAD) as Uint8Array<ArrayBuffer>); } catch { if (fresh) return; cand.keys.delete(ep); return; }
    // Only a packet that opened may move the marks.
    if (fresh) peers.set(from, cand);
    cand.last[kind] = n; cand.time = Math.max(cand.time, time); cand.lead = Math.min(cand.lead, lead);
    stats.taken++;
    if (!closed) on.packet(from, kind as Kind, new Uint8Array(plain));
  };
  // Packets are opened one after another. Somebody who floods the room must not make that row grow without end:
  // beyond a few hundred waiting, new ones are dropped.
  let waiting = 0;
  room.on(RoomEvent.DataReceived, (payload: Uint8Array, p?: RemoteParticipant) => {
    if (!p || on.drop?.(p.identity) || waiting >= 300) { stats.refused++; return; }
    waiting++;
    inbox = inbox.then(() => open(p.identity, payload)).catch(() => {}).then(() => { waiting--; });
  });
  // Whoever stands at the line chose to: their name is open to me now, if it was not before.
  room.on(RoomEvent.ParticipantConnected, (p) => void engine.maybeOpened(p.identity.split(':')[0]!).then(() => on.change()));
  room.on(RoomEvent.ParticipantConnected, on.change).on(RoomEvent.ParticipantDisconnected, on.change);
  room.on(RoomEvent.Disconnected, () => { const was = closed; close(); if (!was) on.closed(); });
  try { await room.connect(url, token, { autoSubscribe: false }); } catch (e) { close(); throw e; }
  for (const p of room.remoteParticipants.values()) void engine.maybeOpened(p.identity.split(':')[0]!).then(() => on.change());
  const joinedAt = Date.now();

  let outbox: Promise<void> = Promise.resolve();
  const send = (kind: Kind, data: Uint8Array, to?: string[]) => {
    if (closed || data.length > most) return;
    const ep = epoch, n = ++counter[kind], head = new Uint8Array(HEAD), v = new DataView(head.buffer);
    head[0] = kind; v.setUint32(1, ep); head.set(join, 5); v.setUint32(21, Math.floor(n / 2 ** 32)); v.setUint32(25, n >>> 0); v.setFloat64(29, Date.now());
    let key = mine.get(ep);
    if (!key) { key = keyFor(ep, me, join); mine.set(ep, key); }
    const k = key;
    outbox = outbox.then(async () => {
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(kind, n), additionalData: aad(head, me) as Uint8Array<ArrayBuffer> }, await k, data as Uint8Array<ArrayBuffer>));
      const out = new Uint8Array(HEAD + sealed.length); out.set(head); out.set(sealed, HEAD);
      stats.last = out;
      if (!closed) await room.localParticipant.publishData(out, { reliable: kind === 1, ...(to ? { destinationIdentities: to } : {}) });
    }).catch(() => {});
  };
  const everyone = (): Person[] => {
    const all: Person[] = [{ id: me, user: me.split(':')[0], at: room.localParticipant.joinedAt?.getTime() ?? joinedAt }];
    for (const p of room.remoteParticipants.values()) all.push({ id: p.identity, user: p.identity.split(':')[0], at: p.joinedAt?.getTime() ?? Date.now() });
    return all.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  };
  const people = (): Person[] => {
    const all = everyone(), seen = new Set<string>();
    return all.filter((p) => member(p.user) && !seen.has(p.user) && !!seen.add(p.user));
  };
  const link: RaceLink = { me, people, everyone, send, close };
  if (import.meta.env.DEV) Object.assign(link, { stats, raw: (b: Uint8Array) => room.localParticipant.publishData(b as Uint8Array<ArrayBuffer>, { reliable: true }) });
  return link;
}
