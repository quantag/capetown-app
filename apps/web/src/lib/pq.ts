// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Post-quantum protection for chats: the hybrid key exchange X-Wing (ML-KEM-768 + X25519) as the MLS ciphersuite.
 * The goal is that traffic recorded today cannot be decrypted later with a quantum computer. The hybrid is at least
 * as strong as today's X25519: an attacker has to break both parts.
 *
 * What stays classical, on purpose and said plainly: signatures (Ed25519 device and identity keys), TLS to the
 * server, Google sign-in and passkeys. Those protect against someone tampering now, which a future quantum computer
 * cannot do backwards in time. Local storage and files use AES-256, which quantum computers do not break.
 *
 * How a chat moves. An MLS group keeps its ciphersuite for life, so a chat gets a second group:
 *  - It is each person's choice (Settings, Privacy and Security), off by default. A chat uses it only when everyone
 *    in the chat has turned it on. People tell each other inside the chat, end-to-end encrypted, so the server
 *    neither learns the choice nor can fake it.
 *  - Every device publishes post-quantum key packages next to its classical ones. That is how others see it is able.
 *  - Once everyone has chosen it and every device in the chat is able, one member creates the group "<chat id>~<random>" with the same devices
 *    and submits it through the chat's normal commit route, so the server's ordering lets exactly one such move win.
 *  - A device accepts the new group only for a chat it is in, only if it is post-quantum, and only if it holds the
 *    same people and no device that is not already in the chat with the same signature key. The chat keeps its id,
 *    history, members and settings; only the keys underneath change.
 *  - It is one-way. Nothing in the app moves a chat back to a classical group, and MLS itself refuses classical key
 *    packages in a post-quantum group. Turning the option off later only stops further chats from moving.
 *  - The old group is kept for 30 days (as long as the server holds undelivered messages), so a message sent by a
 *    device that had not yet heard of the move still arrives. Only messages are read from it, never commits, and
 *    only from a sender who is in the chat's current group; it is dropped as soon as anyone is removed from the chat.
 *
 * The ciphersuites are an IETF draft (draft-ietf-mls-pq-ciphersuites) and OpenMLS 0.9 implements an earlier draft of
 * them, so this stays off for users until the final version is in a stable OpenMLS release. See docs/POST-QUANTUM.md.
 */
import type { MlsClient } from './mls';

/**
 * Whether this build offers post-quantum encryption at all. It must stay false while the module still has the
 * pre-final suite (OpenMLS 0.9): key packages published under it would have to be purged, and groups made with it
 * cannot be read by the next OpenMLS. The server has its own switch (PQ_KEY_PACKAGES), and both must be on.
 * After a build with this on has been live, never go back to a build that lacks this code: such a build would keep
 * using the old groups of chats that have moved.
 */
const PQ_AVAILABLE = false;

/**
 * Tests set localStorage 'capetown.pq' to '1'. Only the development server reads it: in a published build nobody,
 * and no script on the page, can make this available from the browser.
 */
export function pqAvailable(): boolean {
  if (PQ_AVAILABLE) return true;
  if (import.meta.env?.DEV) {
    try {
      return localStorage.getItem('capetown.pq') === '1';
    } catch {}
  }
  return false;
}

/** The person's choice in Settings, Privacy and Security (off unless they turn it on). Set by the engine. */
let chosen = false;
export function setPqChoice(on: boolean) {
  chosen = on;
}

/**
 * off:   not offered. No post-quantum key packages, no post-quantum groups.
 * ready: offered, and the person has not turned it on. The device publishes post-quantum key packages and follows
 *        a chat that moves, so that a chat can move as soon as the last person in it turns the option on, and so
 *        that a device added later can join chats that already moved. It starts nothing itself.
 * on:    the person turned it on. A chat moves once everyone in it has (they tell each other inside the chat, see
 *        the `pq` message in the engine), and a new chat with people who have is post-quantum from the start.
 */
export type PqMode = 'off' | 'ready' | 'on';
export function pqMode(): PqMode {
  if (!pqAvailable()) return 'off';
  return chosen ? 'on' : 'ready';
}

/** How long a chat's earlier group is kept after a move: the server's inbox keeps undelivered messages this long. */
export const OLD_GROUP_DAYS = 30;
/** Post-quantum key packages are about 9 times larger than classical ones, so fewer are kept ready. */
export const PQ_KEY_PACKAGE_TARGET = 30;
export const PQ_KEY_PACKAGE_LOW = 10;
/** A move that could not be completed is tried again no sooner than this (each try uses up key packages). */
export const PQ_RETRY_MS = 10 * 60 * 1000;

/** Id of the group a chat moves to. Devices accept a second group for a chat only under such an id. */
export function successorId(convId: string, random: string): string {
  return `${convId}~${random}`;
}
export function isSuccessorOf(groupId: string, convId: string): boolean {
  return groupId.length > convId.length + 1 && groupId.startsWith(`${convId}~`);
}

/**
 * The MLS client, addressed by chat id. A chat's group id equals the chat id until the chat moves to a
 * post-quantum group; `groupOf` gives the group a chat uses now. `raw` addresses groups by their own id.
 */
export class ChatMls {
  constructor(readonly raw: MlsClient, private groupOf: (convId: string) => string) {}

  get identity(): string { return this.raw.identity; }
  get signaturePublicKey(): Uint8Array { return this.raw.signaturePublicKey; }
  /** A certificate for another device of mine, signed with this device's key under a fixed label. */
  signDeviceCert(newDeviceSignatureKey: Uint8Array): Uint8Array { return this.raw.signDeviceCert(newDeviceSignatureKey); }
  signChannelCharter(body: string): Uint8Array { return this.raw.signChannelCharter(body); }
  exportState(): Uint8Array { return this.raw.exportState(); }
  keyPackages(count: number, pq = false): Uint8Array[] { return this.raw.keyPackages(count, pq) as Uint8Array[]; }
  inspectKeyPackage(kp: Uint8Array): { identity: string; signatureKey: Uint8Array; pq: boolean } { return this.raw.inspectKeyPackage(kp) as any; }
  join(welcome: Uint8Array): string { return this.raw.join(welcome); }
  process(message: Uint8Array): any { return this.raw.process(message); }
  processApplicationOnly(message: Uint8Array): { kind: 'application' | 'ignored'; sender?: string; signatureKey?: Uint8Array; data?: Uint8Array } { return this.raw.processApplicationOnly(message) as any; }

  groupId(convId: string): string { return this.groupOf(convId); }
  hasGroup(convId: string): boolean { return this.raw.hasGroup(this.groupOf(convId)); }
  isPq(convId: string): boolean { return this.raw.isPq(this.groupOf(convId)); }
  createGroup(convId: string, pq = false): void { this.raw.createGroup(this.groupOf(convId), pq); }
  addMembers(convId: string, keyPackages: Uint8Array[]): any { return this.raw.addMembers(this.groupOf(convId), keyPackages); }
  removeMembers(convId: string, identities: string[]): Uint8Array { return this.raw.removeMembers(this.groupOf(convId), identities); }
  selfUpdate(convId: string): Uint8Array { return this.raw.selfUpdate(this.groupOf(convId)); }
  mergePending(convId: string): void { this.raw.mergePending(this.groupOf(convId)); }
  clearPending(convId: string): void { this.raw.clearPending(this.groupOf(convId)); }
  encrypt(convId: string, plaintext: Uint8Array): Uint8Array { return this.raw.encrypt(this.groupOf(convId), plaintext); }
  /** MLS epoch of the chat's current group. It starts again from 0 in a new group; see Conversation.epochBase. */
  epoch(convId: string): number { return this.raw.epoch(this.groupOf(convId)); }
  members(convId: string): any[] { return this.raw.members(this.groupOf(convId)); }
  exportSecret(convId: string, label: string, context: Uint8Array, length: number): Uint8Array { return this.raw.exportSecret(this.groupOf(convId), label, context, length); }
  deleteGroup(convId: string): void { this.raw.deleteGroup(this.groupOf(convId)); }
}
