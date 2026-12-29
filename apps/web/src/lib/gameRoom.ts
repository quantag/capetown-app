// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { CallState } from './call';
import { beforeCall, callsRunning, joinCall, leaveCall } from './callLoad';
import { engine } from './engine';
import { MAX_PACKET, packRoom, sayText, unpackRoom, type RoomMsg } from './games/race';

/**
 * The room of one game between people: a chat and a voice call for everybody who is in that game right now, and
 * for nobody else. It is a group for the time of the game. Nothing of it is stored: the lines live in the open
 * game windows, and the room is gone when the last window closes.
 *
 * The lines travel on the game's own line between the devices (lib/raceLink.ts): end-to-end encrypted with a key
 * that only the chat's members can make, through the call server with a pass for data only. The voice is an
 * ordinary end-to-end encrypted call (lib/call.ts) in a room of its own that belongs to this one game; it does
 * not ring anywhere. Who goes on voice says so on the line, and the others see a button to join: nothing joins
 * and no microphone opens without a press.
 */
export interface RoomWire { me: string; people(): { id: string; user: string }[]; send(data: Uint8Array): void }
export interface Line { n: number; from: string; mine: boolean; text: string; at: number }
const KEEP = 60, BURST = 6, BURST_MS = 4000, RING_MS = 30_000;

export class GameRoom {
  lines: Line[] = [];
  /** Lines that came while the chat was folded. */
  unread = 0;
  voice: CallState | null = null;
  voiceBusy = false;
  voiceError = '';
  muted = false;
  /** Somebody who was put out of the game (or whom this person blocked): not heard here, and no voice call goes on with them in it. */
  barred: (id: string) => boolean = (id) => engine.blocked.has(id.split(':')[0]!);
  /** The devices that said they are on voice. */
  onVoice = new Set<string>();
  closed = false;
  /** Called when somebody else is the first to go on voice (a short sound in the game window). */
  onRing: (() => void) | null = null;
  private subs = new Set<() => void>();
  private n = 0;
  private seen = new Map<string, number[]>();
  private rang = 0;
  private drop = () => { void this.leaveVoice(); };

  constructor(readonly convId: string, readonly id: string, private wire: RoomWire) {
    // An ordinary call takes the microphone: the game's voice lets go of it first.
    beforeCall.add(this.drop);
  }
  get me(): string { return this.wire.me; }
  listen(f: () => void): () => void { this.subs.add(f); return () => { this.subs.delete(f); }; }
  private changed() { this.subs.forEach((f) => f()); }
  /** Everybody who is in the game now, this device first. */
  people(): { id: string; user: string }[] {
    const all = this.wire.people();
    return [...all.filter((p) => p.id === this.me), ...all.filter((p) => p.id !== this.me)];
  }
  others(): number { return this.wire.people().filter((p) => p.id !== this.me).length; }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  read() { if (this.unread) { this.unread = 0; this.changed(); } }

  say(raw: string): boolean {
    const text = sayText(raw);
    if (!text || this.closed) return false;
    const data = packRoom({ k: 'say', text });
    if (data.length > MAX_PACKET) return false;
    this.wire.send(data);
    this.add(this.me, text, true);
    return true;
  }
  private add(from: string, text: string, mine: boolean) {
    this.lines.push({ n: ++this.n, from, mine, text, at: Date.now() });
    if (this.lines.length > KEEP) this.lines.splice(0, this.lines.length - KEEP);
    if (!mine) this.unread++;
    this.changed();
  }
  /** A message of the room that arrived (already opened and checked by the line). Only from somebody who is in the room. */
  handle(from: string, m: RoomMsg) {
    if (this.closed || from === this.me || !this.wire.people().some((p) => p.id === from)) return;
    // Somebody I blocked is not heard here either: no line, and no word that they are on voice.
    if (engine.blocked.has(from.split(':')[0]) || this.barred(from)) return;
    // Somebody who writes, or goes on and off voice, faster than a person can is cut short.
    const now = Date.now(), t = (this.seen.get(from) ?? []).filter((x) => now - x < BURST_MS);
    if (t.length >= BURST) return;
    t.push(now); this.seen.set(from, t);
    if (m.k === 'voice') {
      const had = this.onVoice.size;
      if (m.on) this.onVoice.add(from); else this.onVoice.delete(from);
      // The sound for a call that begins, and not again for a while whatever arrives.
      if (!had && this.onVoice.size && !this.voice && now - this.rang > RING_MS) { this.rang = now; this.onRing?.(); }
      this.changed();
      return;
    }
    this.add(from, m.text, false);
  }
  /** Somebody came or went. */
  peopleChanged() {
    if (this.closed) return;
    const here = new Set(this.wire.people().map((p) => p.id));
    for (const id of [...this.onVoice]) if (!here.has(id)) this.onVoice.delete(id);
    // Whoever just came learns who is on voice.
    if (this.voice) this.wire.send(packRoom({ k: 'voice', on: true }));
    this.changed();
  }

  /** Is somebody in the voice call who must not be? Then this device does not stay in it. */
  checkVoice(st: CallState | null = this.voice): boolean {
    if (!st || ![...st.room.remoteParticipants.values()].some((p) => this.barred(p.identity))) return true;
    this.voiceError = 'The voice call has ended here: somebody is in it who was put out or blocked.';
    if (this.voice === st) void this.leaveVoice(); else this.changed();
    return false;
  }

  async joinVoice() {
    if (this.voice || this.voiceBusy || this.closed) return;
    this.voiceError = '';
    if (callsRunning()) { this.voiceError = 'You are in a call. End it first.'; this.changed(); return; }
    this.voiceBusy = true; this.changed();
    try {
      const st = await joinCall(this.convId, `game-${this.id}`, false, () => { if (this.voice) this.checkVoice(); this.changed(); }, { side: true });
      if (this.closed || !this.checkVoice(st)) { await leaveCall(st).catch(() => {}); return; }
      this.voice = st; this.muted = false;
      st.room.once('disconnected', () => { if (this.voice === st) { this.voice = null; if (!this.closed) this.wire.send(packRoom({ k: 'voice', on: false })); this.changed(); } });
      this.wire.send(packRoom({ k: 'voice', on: true }));
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      this.voiceError = name === 'NotAllowedError' || name === 'NotFoundError' ? 'The microphone is not available. Allow it for this site and try again.' : e instanceof Error && e.message ? e.message : 'The voice call could not be joined.';
    } finally { this.voiceBusy = false; this.changed(); }
  }
  async leaveVoice() {
    const st = this.voice; if (!st) return;
    this.voice = null;
    if (!this.closed) this.wire.send(packRoom({ k: 'voice', on: false }));
    this.changed();
    await leaveCall(st).catch(() => {});
  }
  async mute(on: boolean) {
    const st = this.voice; if (!st) return;
    await st.room.localParticipant.setMicrophoneEnabled(!on).catch(() => {});
    this.muted = on; this.changed();
  }
  close() {
    if (this.closed) return;
    const st = this.voice;
    if (st) { this.wire.send(packRoom({ k: 'voice', on: false })); this.voice = null; void leaveCall(st).catch(() => {}); }
    this.closed = true; beforeCall.delete(this.drop); this.onVoice.clear();
    this.changed(); this.subs.clear();
  }
}

/**
 * The room of a game that has no line of its own (a board game for two): it opens one. The returned room is
 * closed by its `close`, which also leaves the line.
 */
export async function openRoom(convId: string, id: string): Promise<GameRoom> {
  let room: GameRoom | null = null;
  // The line needs the call library, which is not in the first download.
  const { joinRace } = await import('./raceLink');
  const link = await joinRace(convId, `room-${id}`, {
    packet: (from, kind, data) => { if (kind !== 1) return; const m = unpackRoom(data); if (m) room?.handle(from, m); },
    change: () => room?.peopleChanged(),
    closed: () => room?.close(),
  });
  room = new GameRoom(convId, id, { me: link.me, people: () => link.people(), send: (d) => link.send(1, d) });
  const close = room.close.bind(room);
  room.close = () => { close(); link.close(); };
  return room;
}
