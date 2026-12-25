// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';
import { FLOOR, FUSE, MINERS, addBomb, bombAt, catchUp, decide, knock, newGame, newSeed, setRound, standings, type Game, type Happened, type Kind, CRATE, at } from './games/bomber';
import { minerState, packMatch, packWord, unpackMatch, unpackWord, type BomberMsg, type World } from './games/bomberNet';
import { packMsg, unpackMsg, unpackRoom, type Race, type RaceRow } from './games/race';
import { GameRoom } from './gameRoom';
import { joinRace, type Person, type RaceLink } from './raceLink';

/**
 * One device's part in a match of Bomber between people. They meet as in a race (lib/raceSession.ts): the first four
 * in the room play, whoever came first starts. Every device makes the same field from the round's seed, works out its
 * own miner, and only that device says whether its miner was hit; a charge is told once and burns down everywhere.
 * The first player who is still there keeps the match: that device moves the computer's miners and those of players
 * who left, decides who won a round, starts the next, and its field counts where two devices differ. A device that
 * falls silent (its app went to the background) counts as gone until it is back, and one that comes back first
 * listens to how the match went on. What the devices say is taken at their word, as in a challenge.
 */
export type Phase = 'joining' | 'lobby' | 'battle' | 'full' | 'late' | 'lost' | 'error';
const SEND_MS = 60, LATE_PACKETS = 8, SILENT_MS = 3000, LISTEN_MS = 1200, LEAD_S = 3, DIFFER_MS = 700;

export class BomberSession {
  phase: Phase = 'joining';
  error = '';
  game: Game | null = null;
  /** Who plays each miner: a device's name, or "" for the computer. */
  slots: string[] = [];
  /** The chat and the voice call of the people in this match, for as long as its window is open. */
  room: GameRoom | null = null;
  /** What happened on other devices since the last frame, for the sounds and the picture here. */
  heard: Happened = {};
  private link: RaceLink | null = null;
  private closed = false;
  private sentAt = 0;
  private told = false;
  private since = new Map<string, number>();
  private mine = 0;
  private beat: ReturnType<typeof setInterval> | undefined;
  /** How far each miner of another device still is from where it was last told to be. */
  private off = Array.from({ length: MINERS }, () => ({ x: 0, y: 0 }));
  /** When each device was last heard, when this one last ran, and until when it only listens. */
  private heardAt = new Map<string, number>();
  private ranAt = 0;
  private listenTill = 0;
  /** Since when a cell here differs from the keeper's. */
  private odd = new Map<number, number>();
  /** How many packets of a match came from each person while this device waited in the lobby. */
  private playing = new Map<string, number>();

  constructor(convId: string, private msgId: string, race: Race, private onChange: () => void) {
    const closed = () => { this.room?.close(); if (this.phase === 'joining' || this.phase === 'lobby' || (this.phase === 'battle' && this.game?.phase !== 'over')) this.phase = 'lost'; this.onChange(); };
    joinRace(convId, race.id, { packet: (from, kind, data) => this.packet(from, kind, data), change: () => this.people(), closed }, 'capetown-bomber')
      .then((l) => {
        if (this.closed) { l.close(); return; }
        this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => l.people(), send: (d) => l.send(1, d) });
        this.mine = Date.now(); this.since.set(l.me, this.mine); this.phase = 'lobby'; this.people();
        this.beat = setInterval(() => { if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine })); else clearInterval(this.beat); }, 2000);
      })
      .catch((e) => { this.phase = 'error'; this.error = e instanceof Error ? e.message : 'The match could not be joined.'; this.onChange(); });
  }
  get me(): string { return this.link?.me ?? engine.myIdentity; }
  /** The first four in the room who have said since when they wait: every device comes to the same list. */
  roster(): Person[] {
    if (!this.link) return [];
    return this.link.people().filter((p) => this.since.has(p.id)).map((p) => ({ ...p, at: this.since.get(p.id)! })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, MINERS);
  }
  host(): boolean { return this.roster()[0]?.id === this.me && !!this.link && this.link.people().every((p) => this.since.has(p.id)); }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  /** The names to write over the miners of the others. */
  names(): (string | undefined)[] { return this.slots.map((s) => (s && s !== this.me ? this.nameOf(s) : undefined)); }

  private people() {
    if (!this.link || this.closed) return;
    this.room?.peopleChanged();
    if (this.phase === 'lobby') { this.link.send(1, packMsg({ k: 'hello', at: this.mine })); if (!this.roster().some((p) => p.id === this.me)) { this.phase = 'full'; this.leave(); } }
    if (this.phase === 'battle') this.owners();
    this.onChange();
  }
  /** Does this device only listen now: it stood still a moment ago, or still does? */
  private listening(now = performance.now()): boolean { return now < this.listenTill || now - this.ranAt > SILENT_MS * 0.8; }
  /** The device that keeps the match: the first player who is still in the room. */
  private keeper(): string { const here = this.awake(); return this.slots.find((s) => s && here.has(s)) ?? this.me; }
  /** The players who are in the room and can be heard. */
  private awake(): Set<string> {
    const now = performance.now();
    return new Set((this.link?.people() ?? []).map((p) => p.id).filter((id) => (id === this.me ? !this.listening(now) : now - (this.heardAt.get(id) ?? 0) < SILENT_MS)));
  }
  /** Who works out each miner now. The miner of somebody who left is the computer's from then on. */
  private owners() {
    const g = this.game; if (!g || !this.link) return;
    const here = this.awake(), first = this.keeper();
    // While it listens, this device decides nothing, even if nobody else is awake.
    const keeper = this.listening() && first === this.me ? '' : first;
    g.keeper = keeper === this.me;
    g.who.forEach((m, i) => {
      const who = this.slots[i], owner = who && here.has(who) ? who : keeper;
      const kind: Kind = owner !== this.me ? 'net' : i === g.me ? 'me' : 'bot';
      if (m.kind !== kind) { m.kind = kind; this.off[i] = { x: 0, y: 0 }; m.tx = Math.round(m.x); m.ty = Math.round(m.y); if (kind === 'bot') { m.x = m.tx; m.y = m.ty; } }
    });
  }

  /** The first one in the room starts the match for everybody who is there. */
  start() {
    if (this.phase !== 'lobby' || !this.link || !this.host()) return;
    const r = this.roster(), slots = Array.from({ length: MINERS }, (_, i) => r[i]?.id ?? '');
    this.link.send(1, packMsg({ k: 'start', slots, grid: [0, 1, 2, 3] }));
    this.begin(slots);
    this.round(1);
  }
  private begin(slots: string[]) {
    this.slots = slots;
    const mine = slots.indexOf(this.me);
    if (mine < 0) { this.phase = 'full'; this.leave(); this.onChange(); return; }
    const g = newGame(() => 0, slots.map((_, i) => (i === mine ? 'me' : 'net')), mine);
    g.net = true; g.phase = 'play';
    // The first round begins with its seed, which the starter tells right after this; until then nobody moves.
    g.t = -60;
    let bots = 0;
    slots.forEach((s, i) => { g.who[i].skill = s ? 0.6 : [0.75, 0.55, 0.4][bots++ % 3]; });
    this.game = g; this.phase = 'battle';
    const now = performance.now(); for (const s of slots) if (s) this.heardAt.set(s, now);
    this.ranAt = now;
    this.owners(); this.onChange();
  }
  /** The keeper makes the next round. */
  private round(n: number) {
    const seed = newSeed(Math.random);
    this.fresh(n, seed);
    this.link?.send(1, packWord({ k: 'round', n, seed }));
  }
  private fresh(n: number, seed: number) { const g = this.game!; setRound(g, n, seed, LEAD_S); this.odd.clear(); this.off.forEach((o) => { o.x = o.y = 0; }); this.heard = { next: true }; this.owners(); this.onChange(); }

  /** May this device speak for miner `i`? A player for their own, the keeper for the computer's and for those who left. */
  private speaks(from: string, i: number): boolean {
    const g = this.game; if (!g || g.who[i].kind !== 'net') return false;
    const who = this.slots[i];
    return who === from || (from === this.keeper() && !(who && this.awake().has(who)));
  }
  private packet(from: string, kind: 0 | 1, data: Uint8Array) {
    if (this.closed) return;
    if (kind === 1) {
      const said = unpackRoom(data);
      if (said) { this.room?.handle(from, said); return; }
      const w = unpackWord(data);
      if (w) { this.word(from, w); return; }
      const m = unpackMsg(data);
      if (!m) return;
      if (m.k === 'hello') { if (!this.since.has(from)) { this.since.set(from, m.at); this.people(); } return; }
      if (this.phase !== 'lobby') return;
      // Only from somebody who is in the room, about people who are in the room.
      const r = this.roster().map((p) => p.id);
      if (r.includes(from) && m.slots.includes(from) && m.slots.every((s) => s === '' || r.includes(s))) this.begin(m.slots);
      return;
    }
    const st = unpackMatch(data); if (!st) return;
    this.heardAt.set(from, performance.now());
    // Miners are already running: this match started before this device came. One packet is not enough, it can overtake
    // the word that starts the match.
    if (this.phase === 'lobby') {
      const n = (this.playing.get(from) ?? 0) + 1; this.playing.set(from, n);
      if (n >= LATE_PACKETS && this.link?.people().some((p) => p.id === from)) { this.phase = 'late'; this.leave(); this.onChange(); }
      return;
    }
    const g = this.game; if (this.phase !== 'battle' || !g || g.phase === 'over') return;
    if (st.world && from === this.keeper()) this.world(st.world);
    for (const n of st.miners) {
      if (!this.speaks(from, n.i)) continue;
      const m = g.who[n.i], o = this.off[n.i], ex = n.x - m.x, ey = n.y - m.y;
      // A small difference is closed over the next moments; a large one at once.
      if (Math.hypot(ex, ey) > 1.6) { m.x = n.x; m.y = n.y; o.x = o.y = 0; } else { o.x = ex; o.y = ey; }
      m.dir = n.dir; m.moving = n.moving; m.shield = n.shield; m.bombs = n.bombs; m.reach = n.reach; m.shoes = n.shoes; m.safe = n.safe;
      // Being knocked out comes as a word; the state only repeats it for a device that missed it.
      if (!n.alive && m.alive && g.t > 0.5) { m.alive = false; m.down = 0; }
    }
  }
  /** The match as its keeper has it. */
  private world(w: World) {
    const g = this.game!;
    // A round this device has not heard of.
    if (w.round > g.round || (w.round === g.round && w.seed !== g.seed)) { this.fresh(w.round, w.seed); g.t = w.t; }
    if (w.round !== g.round) return;
    // Who won a round comes as a word; the state repeats the count only when both are past that word, or before it.
    if (w.won === (g.phase === 'won')) g.wins = w.wins;
    g.total = w.total;
    if (Math.abs(w.t - g.t) > 0.8) catchUp(g, w.t); else g.t += (w.t - g.t) * 0.1;
    const now = performance.now();
    for (let n = 0; n < g.cells.length; n++) {
      if (g.cells[n] === w.cells[n]) { this.odd.delete(n); continue; }
      const s = this.odd.get(n);
      if (s === undefined) this.odd.set(n, now); else if (now - s > DIFFER_MS) { g.cells[n] = w.cells[n]; this.odd.delete(n); }
    }
  }
  private word(from: string, m: BomberMsg) {
    const g = this.game; if (this.phase !== 'battle' || !g || g.phase === 'over') return;
    if (m.k === 'round') { if (from === this.keeper() && (m.n > g.round || (m.n === g.round && m.seed !== g.seed))) this.fresh(m.n, m.seed); return; }
    if (m.n !== g.round) return;
    if (m.k === 'won') { if (from === this.keeper() && g.phase === 'play') { g.total = m.total; decide(g, m.w, this.heard); this.onChange(); } return; }
    if (m.k === 'bomb') {
      const q = g.who[m.by];
      // From a miner who is there, still has a charge, and has not run far since.
      if (!this.speaks(from, m.by) || !q.alive || Math.hypot(q.x - m.x, q.y - m.y) > 2.5 || g.bombs.filter((b) => b.by === m.by).length > q.bombs || bombAt(g, m.x, m.y)) return;
      const left = Math.max(FUSE - 0.7, Math.min(FUSE, FUSE - (g.t - m.t)));
      if (g.cells[at(m.x, m.y)] === CRATE) g.cells[at(m.x, m.y)] = FLOOR;
      if (addBomb(g, { by: m.by, x: m.x, y: m.y, reach: m.r }, left)) (this.heard.bomb ??= []).push({ by: m.by, x: m.x, y: m.y, reach: m.r });
      return;
    }
    if (!this.speaks(from, m.i)) return;
    if (m.k === 'got') { const c = at(m.x, m.y), q = g.who[m.i]; if (Math.hypot(q.x - m.x, q.y - m.y) <= 2.5 && g.cells[c] > CRATE) g.cells[c] = FLOOR; return; }
    knock(g, m.i, m.by, this.heard);
  }

  /** Once a frame, after the match moved on here (`out`): tell the others, and pull their miners to where they said. */
  tick(now: number, out: Happened) {
    const g = this.game; if (this.phase !== 'battle' || !g || !this.link) return;
    if (now - this.ranAt > SILENT_MS * 0.8 && g.phase !== 'over') this.listenTill = now + LISTEN_MS;
    this.ranAt = now;
    if (g.phase !== 'over') this.owners();
    const say = (m: BomberMsg) => this.link!.send(1, packWord(m)), n = g.round;
    for (const b of out.bomb ?? []) say({ k: 'bomb', n, by: b.by, x: b.x, y: b.y, r: b.reach, t: Math.max(0, g.t) });
    for (const q of out.got ?? []) say({ k: 'got', n, i: q.i, x: q.x, y: q.y });
    for (const o of out.out ?? []) say({ k: 'out', n, i: o.i, by: o.by });
    if (out.won) say({ k: 'won', n, w: this.lastWinner(g, out), total: g.total });
    g.who.forEach((m, i) => { const o = this.off[i]; if (m.kind === 'net') { m.x += o.x * 0.25; m.y += o.y * 0.25; o.x *= 0.75; o.y *= 0.75; } });
    const over = g.phase === 'over';
    if (!over && now - this.sentAt >= SEND_MS && now >= this.listenTill) {
      const own = g.who.map((m, i) => ({ m, i })).filter((x) => x.m.kind !== 'net');
      if (own.length || g.keeper) { this.sentAt = now; this.link.send(0, packMatch(own.map((x) => minerState(x.m, x.i)), g.keeper ? g : undefined)); }
    }
    if (g.phase === 'won' && g.keeper && g.pause <= 0) this.round(g.round + 1);
    if (!over || this.told) return;
    this.told = true;
    // The keeper writes the result into the chat.
    if (g.keeper) engine.raceFinish(this.msgId, this.rows()).catch(() => {});
    this.onChange();
  }
  /** Who won the round that was just decided here. When the match is over `winner` names the winner of the match. */
  private lastWinner(g: Game, out: Happened): number { return out.over ? g.last : g.winner; }
  /** The result as a card holds it: from first to last, with the length of the match at the winner. */
  rows(): RaceRow[] {
    const g = this.game!;
    return standings(g).map((i, n) => ({ u: this.slots[i] ? this.slots[i].split(':')[0] : '', c: i, t: n ? 0 : Math.max(1, Math.round(g.total * 100)) }));
  }
  private leave() { this.room?.close(); this.link?.close(); }
  close() { this.closed = true; clearInterval(this.beat); this.leave(); }
}
