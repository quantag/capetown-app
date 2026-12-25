// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';
import { MID, begin, dive, finish, givePoint, newGame, type Ball, type Game, type Happened, type Side } from './games/volley';
import { packVolley, packVolleyWord, unpackVolley, unpackVolleyWord, type VolleyMsg } from './games/volleyNet';
import { packMsg, unpackMsg, unpackRoom, type Race, type RaceRow } from './games/race';
import { GameRoom } from './gameRoom';
import { joinRace, type Person, type RaceLink } from './raceLink';

/**
 * One device's part in a volleyball match between two people. They meet as in a race (lib/raceSession.ts): the first
 * two in the room play, whoever came first starts. Each device moves its own player. The ball is worked out by one
 * device at a time, the one on whose side of the net it is, so nobody has to wait for the network when they touch it;
 * at the net the ball is handed over with a word that surely arrives. The device that has the ball also says when a
 * point is made. When the other one falls silent the match waits; if they do not come back the one who stayed wins.
 * What the devices say is taken at their word, as in a challenge.
 */
export type Phase = 'joining' | 'lobby' | 'match' | 'full' | 'late' | 'lost' | 'error';
const SEND_MS = 50, LATE_PACKETS = 8, SILENT_MS = 1500, GIVE_UP_MS = 15_000, GONE_MS = 3000;
const seats = 2;
type Shift = { x: number; y: number };

export class VolleySession {
  phase: Phase = 'joining';
  error = '';
  game: Game | null = null;
  /** The two players, left and right: the devices' names. */
  slots: string[] = [];
  /** The chat and the voice call of the two, for as long as the window is open. */
  room: GameRoom | null = null;
  /** What happened on the other device since the last frame, for the sounds and the picture here. */
  heard: Happened = {};
  /** The other one is silent: the match stands still. */
  waiting = false;
  /** The other one left or did not come back. */
  walkover = false;
  /** How far the ball and the two players are still shown from where they are, so that a correction is a glide. */
  shift = { ball: { x: 0, y: 0 } as Shift, players: [{ x: 0, y: 0 }, { x: 0, y: 0 }] as Shift[] };
  private link: RaceLink | null = null;
  private closed = false;
  private n = 0;
  private sentAt = 0;
  private told = false;
  /** This device made the last point, so it writes the result into the chat. */
  private mineToTell = false;
  private since = new Map<string, number>();
  private mine = 0;
  private beat: ReturnType<typeof setInterval> | undefined;
  private heardAt = 0;
  private goneAt = 0;
  private ranAt = 0;
  private playing = new Map<string, number>();

  constructor(convId: string, private msgId: string, race: Race, private onChange: () => void) {
    const closed = () => { this.room?.close(); if (this.phase === 'joining' || this.phase === 'lobby' || (this.phase === 'match' && this.game?.phase !== 'over')) this.phase = 'lost'; this.onChange(); };
    joinRace(convId, race.id, { packet: (from, kind, data) => this.packet(from, kind, data), change: () => this.people(), closed }, 'capetown-volley')
      .then((l) => {
        if (this.closed) { l.close(); return; }
        this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => l.people(), send: (d) => l.send(1, d) });
        this.mine = Date.now(); this.since.set(l.me, this.mine); this.phase = 'lobby'; this.people();
        this.beat = setInterval(() => { if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine })); else clearInterval(this.beat); }, 2000);
      })
      .catch((e) => { this.phase = 'error'; this.error = e instanceof Error ? e.message : 'The match could not be joined.'; this.onChange(); });
  }
  get me(): string { return this.link?.me ?? engine.myIdentity; }
  private get other(): string { return this.slots[1 - this.game!.me]; }
  /** The first two in the room who have said since when they wait: every device comes to the same list. */
  roster(): Person[] {
    if (!this.link) return [];
    return this.link.people().filter((p) => this.since.has(p.id)).map((p) => ({ ...p, at: this.since.get(p.id)! })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, seats);
  }
  /** The first one may start, once there are two and everybody has said hello. */
  host(): boolean { return this.roster()[0]?.id === this.me && !!this.link && this.link.people().every((p) => this.since.has(p.id)); }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  names(): string[] { return this.slots.map((s) => this.nameOf(s)); }

  private people() {
    if (!this.link || this.closed) return;
    this.room?.peopleChanged();
    if (this.phase === 'lobby') { this.link.send(1, packMsg({ k: 'hello', at: this.mine })); if (!this.roster().some((p) => p.id === this.me)) { this.phase = 'full'; this.leave(); } }
    this.onChange();
  }

  start() {
    const r = this.roster();
    if (this.phase !== 'lobby' || !this.link || !this.host() || r.length < seats) return;
    // Who stands on which side is drawn by lot.
    const two = Math.random() < 0.5 ? [r[0].id, r[1].id] : [r[1].id, r[0].id];
    this.link.send(1, packMsg({ k: 'start', slots: [...two, '', ''], grid: [0, 1, 2, 3] }));
    this.begin(two);
  }
  private begin(slots: string[]) {
    this.slots = slots;
    const mine = slots.indexOf(this.me);
    if (mine < 0) { this.phase = 'full'; this.leave(); this.onChange(); return; }
    const g = newGame('easy', mine ? ['net', 'me'] : ['me', 'net'], mine as Side);
    g.keeps = g.server === g.me;
    this.game = g; this.phase = 'match'; this.heardAt = this.ranAt = performance.now();
    begin(g);
    this.onChange();
  }

  private packet(from: string, kind: 0 | 1, data: Uint8Array) {
    if (this.closed) return;
    if (kind === 1) {
      const said = unpackRoom(data);
      if (said) { this.room?.handle(from, said); return; }
      const w = unpackVolleyWord(data);
      if (w) { this.word(from, w); return; }
      const m = unpackMsg(data);
      if (!m) return;
      if (m.k === 'hello') { if (!this.since.has(from)) { this.since.set(from, m.at); this.people(); } return; }
      if (this.phase !== 'lobby') return;
      // Only from somebody who is in the room, about two people who are in the room.
      const r = this.roster().map((p) => p.id), two = m.slots.slice(0, seats);
      if (r.includes(from) && two.includes(from) && two.every((s) => r.includes(s)) && m.slots.slice(seats).every((s) => s === '')) this.begin(two);
      return;
    }
    const st = unpackVolley(data); if (!st) return;
    // They are already playing: this match started before this device came. One packet is not enough, it can overtake the word that starts it.
    if (this.phase === 'lobby') {
      const n = (this.playing.get(from) ?? 0) + 1; this.playing.set(from, n);
      if (n >= LATE_PACKETS && this.link?.people().some((p) => p.id === from)) { this.phase = 'late'; this.leave(); this.onChange(); }
      return;
    }
    const g = this.game; if (this.phase !== 'match' || !g || g.phase === 'over' || from !== this.other) return;
    this.heardAt = performance.now();
    const i = 1 - g.me, p = g.players[i];
    // Everybody stays on their own side of the net.
    if (i === 0 ? st.x > MID : st.x < MID) return;
    this.glide(this.shift.players[i], p, st);
    // Emptied by a frame only, so in a window at the back it must not grow: one jump a side is enough.
    if (st.air && !p.air && !p.dive && !this.heard.jump?.includes(i as Side)) (this.heard.jump ??= []).push(i as Side);
    p.x = st.x; p.y = st.y; p.vx = st.vx; p.vy = st.vy; p.air = st.air;
    if (st.ball && !g.keeps && st.n === this.n && g.stage !== 'rest') {
      this.put(st.ball.b); g.touch = { side: st.ball.side, n: st.ball.touches };
      if (st.ball.rally && g.stage === 'serve') { g.stage = 'rally'; g.since = 0; }
    }
  }
  /** Remembers how far the picture has to glide when something moves to where the other device says it is. */
  private glide(s: Shift, was: Shift, now: Shift) { s.x += was.x - now.x; s.y += was.y - now.y; if (Math.hypot(s.x, s.y) > 90) s.x = s.y = 0; }
  private put(b: Ball) { const g = this.game!; this.glide(this.shift.ball, g.ball, b); g.ball = { ...b }; }
  private word(from: string, m: VolleyMsg) {
    const g = this.game; if (this.phase !== 'match' || !g || g.phase === 'over' || from !== this.other) return;
    this.heardAt = performance.now();
    // Whoever stayed says that the other one is gone; nobody can give the match to themselves otherwise than by staying.
    if (m.k === 'end') { if (m.winner !== g.me) { this.walkover = true; finish(g, m.winner, this.heard); this.onChange(); } return; }
    if (m.k === 'dive') { const i = (1 - g.me) as Side; this.heard.dive = undefined; dive(g.players[i], i, m.dir, this.heard); return; }
    // The words about the ball are the other one's only while they have it.
    if (g.keeps) return;
    if (m.k === 'hit') {
      if (m.n !== this.n) return;
      this.put(m.b); g.touch = { side: m.by, n: m.touches }; g.stage = 'rally'; g.since = 0; g.gap = 0;
      this.heard.hit = { by: m.by, x: m.b.x, y: m.b.y };
      return;
    }
    if (m.n !== this.n + 1) return;
    if (m.k === 'pass') {
      if (Math.abs(m.b.x - MID) > 80) return;
      this.n = m.n; this.put(m.b); g.stage = 'rally'; g.touch = { side: g.me, n: 0 }; g.gap = 9; g.keeps = true;
      return;
    }
    this.n = m.n; g.score = [...m.score]; g.score[m.to]--;
    if (m.why === 'sand') this.heard.sand = true;
    givePoint(g, m.to, m.why, this.heard); g.keeps = g.server === g.me;
  }

  /** Once a frame, before the match moves on here: may it, or do we wait for the other one? */
  ready(now: number): boolean {
    const g = this.game; if (!g || !this.link || this.phase !== 'match' || g.phase === 'over') return true;
    // This device was asleep itself: the other one gets a moment to be heard again.
    if (now - this.ranAt > SILENT_MS * 0.8) { this.heardAt = now; }
    this.ranAt = now;
    const here = this.link.people().some((p) => p.id === this.other);
    this.goneAt = here ? 0 : this.goneAt || now;
    this.waiting = !here || now - this.heardAt > SILENT_MS;
    if ((this.goneAt && now - this.goneAt > GONE_MS) || now - this.heardAt > GIVE_UP_MS) {
      this.waiting = false; this.walkover = true; this.mineToTell = true;
      this.link.send(1, packVolleyWord({ k: 'end', winner: g.me })); finish(g, g.me, this.heard);
      this.tick(now, {});
    }
    return !this.waiting;
  }
  /** Once a frame, after the match moved on here (`out`): tell the other one. */
  tick(now: number, out: Happened) {
    const g = this.game; if (this.phase !== 'match' || !g || !this.link) return;
    for (const s of [this.shift.ball, ...this.shift.players]) { s.x *= 0.8; s.y *= 0.8; }
    if (out.dive?.includes(g.me)) this.link.send(1, packVolleyWord({ k: 'dive', dir: g.players[g.me].dive || 1 }));
    if (g.keeps && !this.walkover) {
      if (out.hit) this.link.send(1, packVolleyWord({ k: 'hit', n: this.n, by: out.hit.by, touches: Math.max(1, g.touch.n), b: g.ball }));
      if (out.point) {
        this.n++; this.mineToTell = g.phase === 'over';
        this.link.send(1, packVolleyWord({ k: 'point', n: this.n, to: out.point.to, why: out.point.why, score: g.score }));
        g.keeps = g.server === g.me;
      } else if (g.stage === 'rally' && (g.ball.x - MID) * (g.me ? -1 : 1) > 4) {
        this.n++; g.keeps = false;
        this.link.send(1, packVolleyWord({ k: 'pass', n: this.n, b: g.ball }));
      }
    }
    if (g.phase !== 'over') { if (now - this.sentAt >= SEND_MS) { this.sentAt = now; this.link.send(0, packVolley(g, this.n)); } return; }
    if (this.told) return;
    this.told = true;
    if (this.mineToTell) engine.raceFinish(this.msgId, this.rows()).catch(() => {});
    this.onChange();
  }
  /** The result as a card holds it: the winner first, with the points of both. */
  rows(): RaceRow[] { const g = this.game!, w = g.winner as Side; return [w, 1 - w].map((i) => ({ u: this.slots[i].split(':')[0], c: i, t: g.score[i] })); }
  private leave() { this.room?.close(); this.link?.close(); }
  close() { this.closed = true; clearInterval(this.beat); this.leave(); }
}
