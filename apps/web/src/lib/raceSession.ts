// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';
import { CARS, NAMES, levelOf, hundredths, newGame, order, track, type Game, type Kind as CarKind } from './games/buggies';
import type { TrackId } from './games/buggies';
import { packMsg, packState, unpackMsg, unpackRoom, unpackState, type CarState, type Race, type RaceRow } from './games/race';
import { GameRoom } from './gameRoom';
import { joinRace, type Person, type RaceLink } from './raceLink';

/**
 * One device's part in a race between people. Everybody who pressed Join waits in the room; the first four (one
 * device for each person) race. Whoever came first starts the race and says who drives which car. From then on
 * every device works out its own car and tells the others where it is; the cars of the others roll on as last
 * told. The computer drives the places that stayed empty, on the device of the first driver who is still there,
 * and takes over the car of somebody who left. Places and times are what the devices say, as in a challenge.
 */
export type Phase = 'joining' | 'lobby' | 'race' | 'full' | 'late' | 'lost' | 'error';
const SEND_MS = 66, WAIT_AFTER_FIRST = 30_000, WAIT_AFTER_LAST = 6000;

export class RaceSession {
  phase: Phase = 'joining';
  error = '';
  game: Game | null = null;
  /** Who drives each car: a device's name, or "" for the computer. */
  slots: string[] = [];
  /** The final order, once the race is settled. */
  final: RaceRow[] | null = null;
  /** The chat and the voice call of the people in this race, for as long as its window is open. */
  room: GameRoom | null = null;
  private link: RaceLink | null = null;
  private closed = false;
  private sentAt = 0;
  private firstDone = 0;
  private lastDone = 0;
  private told = false;
  /** How far each car of another device still is from where it was last told to be. */
  /** Since when each device says it has been waiting; the first word of each stands. */
  private since = new Map<string, number>();
  private mine = 0;
  private beat: ReturnType<typeof setInterval> | undefined;
  private off: { x: number; y: number }[] = Array.from({ length: CARS }, () => ({ x: 0, y: 0 }));

  constructor(private convId: string, private msgId: string, private race: Race & { track: TrackId }, private onChange: () => void) {
    joinRace(convId, race.id, { packet: (from, kind, data) => this.packet(from, kind, data), change: () => this.people(), closed: () => { this.room?.close(); if (this.phase === 'race' && this.game?.phase === 'over') { this.settle(true); return; } if (this.phase === 'lobby' || this.phase === 'race' || this.phase === 'joining') { this.phase = 'lost'; this.onChange(); } } })
      .then((l) => { if (this.closed) { l.close(); return; } this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => l.people(), send: (d) => l.send(1, d) }); this.mine = Date.now(); this.since.set(l.me, this.mine); this.phase = 'lobby'; this.people(); this.beat = setInterval(() => { if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine })); else clearInterval(this.beat); }, 2000); })
      .catch((e) => { this.phase = 'error'; this.error = e instanceof Error ? e.message : 'The race could not be joined.'; this.onChange(); });
  }
  get me(): string { return this.link?.me ?? engine.myIdentity; }
  /** The first four in the room. */
  roster(): Person[] {
    if (!this.link) return [];
    // Who is here and has said since when, in that order: every device comes to the same list.
    return this.link.people().filter((p) => this.since.has(p.id)).map((p) => ({ ...p, at: this.since.get(p.id)! })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, CARS);
  }
  /** First at the line, and everybody who is in the room has said since when (so nobody is first only because the others' word is still on its way). */
  host(): boolean { return this.roster()[0]?.id === this.me && !!this.link && this.link.people().every((p) => this.since.has(p.id)); }
  mySlot(): number { return this.slots.indexOf(this.me); }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  /** The names to write over the cars: every driver's, my own too, and the computer's cars by their colour names. */
  names(): (string | undefined)[] { return this.slots.map((s, i) => (!s ? NAMES[i] : s.split(':')[0] === engine.me?.id ? engine.me.name || 'You' : this.nameOf(s))); }

  private people() {
    if (!this.link || this.closed) return;
    this.room?.peopleChanged();
    if (this.phase === 'lobby') { this.link.send(1, packMsg({ k: 'hello', at: this.mine })); if (!this.roster().some((p) => p.id === this.me)) { this.phase = 'full'; this.leave(); } }
    if (this.phase === 'race') this.owners();
    this.onChange();
  }
  /** Who works out each car now. A car whose device left is the computer's from then on. */
  private owners() {
    const g = this.game; if (!g || !this.link) return;
    const here = new Set(this.link.people().map((p) => p.id));
    const keeper = this.slots.find((s) => s && here.has(s)) ?? this.me;
    for (let i = 0; i < CARS; i++) {
      const s = this.slots[i], owner = s && here.has(s) ? s : keeper;
      const kind: CarKind = owner !== this.me ? 'net' : i === this.mySlot() ? 'me' : 'bot';
      if (g.cars[i].kind !== kind) { g.cars[i].kind = kind; this.off[i] = { x: 0, y: 0 }; }
    }
  }
  private keeper(): string {
    const here = new Set(this.link?.people().map((p) => p.id) ?? []);
    return this.slots.find((s) => s && here.has(s)) ?? this.me;
  }

  /** The first one in the room starts the race for everybody who is there. */
  start() {
    if (this.phase !== 'lobby' || !this.link || !this.host()) return;
    const r = this.roster(), slots = Array.from({ length: CARS }, (_, i) => r[i]?.id ?? '');
    // Who stands where behind the line is drawn by lot.
    const grid = [0, 1, 2, 3];
    for (let i = grid.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [grid[i], grid[j]] = [grid[j], grid[i]]; }
    this.link.send(1, packMsg({ k: 'start', slots, grid }));
    this.begin(slots, grid);
  }
  private begin(slots: string[], grid: number[]) {
    this.slots = slots;
    const mine = this.mySlot();
    if (mine < 0) { this.phase = 'full'; this.leave(); this.onChange(); return; }
    const g = newGame(this.race.track, Math.random, slots.map((_, i) => (i === mine ? 'me' : 'net') as CarKind), grid);
    g.me = mine; g.net = true;
    // The computer drives the empty places, and the car of somebody who leaves, as on Medium.
    const { skills } = levelOf('medium'); let bots = 0;
    g.level = 'medium';
    slots.forEach((_, i) => { if (i !== mine) g.cars[i].skill = skills[bots++ % skills.length]; });
    this.game = g; this.phase = 'race';
    this.owners();
    this.onChange();
  }

  private packet(from: string, kind: 0 | 1, data: Uint8Array) {
    if (this.closed) return;
    if (kind === 1) {
      const said = unpackRoom(data);
      if (said) { this.room?.handle(from, said); return; }
      const m = unpackMsg(data);
      if (!m) return;
      if (m.k === 'hello') { if (!this.since.has(from)) { this.since.set(from, m.at); this.people(); } return; }
      if (this.phase !== 'lobby') return;
      // Only from somebody who is in the room, about people who are in the room.
      const r = this.roster().map((p) => p.id);
      if (!r.includes(from) || !m.slots.includes(from) || !m.slots.every((s) => s === '' || r.includes(s))) return;
      this.begin(m.slots, m.grid);
      return;
    }
    const cars = unpackState(data); if (!cars) return;
    if (this.phase === 'lobby') {
      // Cars are already driving: this race started before this device came.
      if (this.link?.people().some((p) => p.id === from)) { this.phase = 'late'; this.leave(); this.onChange(); }
      return;
    }
    const g = this.game; if (this.phase !== 'race' || !g) return;
    const keeper = this.keeper(), tr = track(g.track);
    for (const s of cars) {
      // A device speaks for its own car, and the keeper for the cars of the computer and of those who left.
      const c = g.cars[s.i], own = this.slots[s.i] === from, kept = from === keeper && c.kind === 'net' && this.slots[s.i] !== from;
      if (!c || c.kind !== 'net' || !(own || kept)) continue;
      const o = this.off[s.i], ex = s.x - c.x, ey = s.y - c.y;
      // A small difference is closed over the next moments; a large one (or the first word) at once.
      if (Math.hypot(ex, ey) > 140 || g.phase === 'count') { c.x = s.x; c.y = s.y; o.x = o.y = 0; } else { o.x = ex; o.y = ey; }
      c.h = s.h; c.vx = s.vx; c.vy = s.vy; c.steer = s.steer; c.gas = s.gas;
      c.u = Math.round(s.prog); c.prog = s.prog; c.idx = ((c.u % tr.n) + tr.n) % tr.n;
      if (s.done >= 0 && c.done === undefined) { c.done = s.done; this.mark(); }
    }
  }
  private mark() { const now = performance.now(); if (!this.firstDone) this.firstDone = now; this.lastDone = now; }

  /** Once a frame, after the race moved on: tell the others, pull their cars to where they said, see whether it is over. */
  tick(now: number) {
    const g = this.game; if (this.phase !== 'race' || !g || !this.link) return;
    // The order stays open until everybody is in: no fixed list from the moment this device's car finished.
    g.result = undefined;
    for (let i = 0; i < CARS; i++) {
      const c = g.cars[i], o = this.off[i];
      if (c.kind === 'net') { c.x += o.x * 0.22; c.y += o.y * 0.22; o.x *= 0.78; o.y *= 0.78; }
      else if (c.done !== undefined && !this.firstDone) this.mark();
    }
    if (g.cars[g.me].done !== undefined && this.lastDone === 0) this.mark();
    if (now - this.sentAt >= SEND_MS) {
      this.sentAt = now;
      const mine: CarState[] = [];
      g.cars.forEach((c, i) => { if (c.kind !== 'net') mine.push({ i, x: c.x, y: c.y, h: c.h, vx: c.vx, vy: c.vy, steer: c.steer, gas: c.gas, prog: c.prog, done: c.done ?? -1 }); });
      if (mine.length) this.link.send(0, packState(mine));
    }
    if (this.final) return;
    const here = new Set(this.link.people().map((p) => p.id));
    const people = this.slots.map((s, i) => (s && here.has(s) ? i : -1)).filter((i) => i >= 0);
    const all = g.cars.every((c) => c.done !== undefined), humans = people.every((i) => g.cars[i].done !== undefined);
    if (all || (humans && now - this.lastDone > WAIT_AFTER_LAST) || (this.firstDone && now - this.firstDone > WAIT_AFTER_FIRST)) this.settle(false);
  }
  private settle(alone: boolean) {
    const g = this.game; if (!g || this.final) return;
    g.result = undefined;
    this.final = order(g).map((i) => ({ u: this.slots[i] ? this.slots[i].split(':')[0] : '', c: i, t: g.cars[i].done !== undefined ? hundredths(g.cars[i].done!) : 0 }));
    // One device writes the result into the chat: the keeper. Alone (the line broke after the finish) nobody does.
    if (!alone && !this.told && this.keeper() === this.me) { this.told = true; engine.raceFinish(this.msgId, this.final).catch(() => {}); }
    this.onChange();
  }
  private leave() { this.room?.close(); this.link?.close(); }
  close() { this.closed = true; clearInterval(this.beat); this.room?.close(); this.link?.close(); }
}
