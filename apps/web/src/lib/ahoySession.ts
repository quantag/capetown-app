// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';
import { SAFE_S, SHIPS, SKILLS, addBall, addGunBall, begin, end, newGame, type Game, type Happened, type Kind } from './games/ahoy';
import { packBattle, packWord, shipState, standings, unpackBattle, unpackWord, type BattleMsg } from './games/ahoyNet';
import { packMsg, unpackMsg, unpackRoom, type Race, type RaceRow } from './games/race';
import { GameRoom } from './gameRoom';
import { joinRace, type Person, type RaceLink } from './raceLink';

/**
 * One device's part in a battle of Ahoy between people. They meet as in a race (lib/raceSession.ts): the first four
 * in the room play, whoever came first starts. From then on every device works out its own ship, and only that
 * device says whether its ship was hit; the others see what it tells. The first player who is still there keeps the
 * battle: that device steers the computer's ships and those of players who left, and decides about the harbours,
 * the time and the end. A device that falls silent (its app went to the background) counts as gone until it is back,
 * and one that comes back first listens to how the battle went on before it speaks again. What the devices say is taken at their word, as in a challenge.
 */
export type Phase = 'joining' | 'lobby' | 'battle' | 'full' | 'late' | 'lost' | 'error';
const SEND_MS = 66, SHOT_MS = 400, SUNK_MS = 5000, GUN_MS = 2500, LATE_PACKETS = 8, SILENT_MS = 3000, LISTEN_MS = 1200;

export class AhoySession {
  phase: Phase = 'joining';
  error = '';
  game: Game | null = null;
  /** Who sails each ship: a device's name, or "" for the computer. */
  slots: string[] = [];
  /** The chat and the voice call of the people in this battle, for as long as its window is open. */
  room: GameRoom | null = null;
  /** What happened on other devices since the last frame, for the sounds and the words here. */
  heard: Happened = {};
  private link: RaceLink | null = null;
  private closed = false;
  private sentAt = 0;
  private told = false;
  private since = new Map<string, number>();
  private mine = 0;
  private beat: ReturnType<typeof setInterval> | undefined;
  /** How far each ship of another device still is from where it was last told to be. */
  private off = Array.from({ length: SHIPS }, () => ({ x: 0, y: 0 }));
  /** When each device was last heard, when this one last ran, and until when it only listens. */
  private heardAt = new Map<string, number>();
  private ranAt = 0;
  private listenTill = 0;
  private shotAt: number[] = Array.from({ length: SHIPS }, () => 0);
  private gunFiredAt: number[] = Array.from({ length: SHIPS }, () => -GUN_MS);
  private sunkAt: number[] = Array.from({ length: SHIPS }, () => -SUNK_MS);
  /** Ships whose last sinking has been counted: nobody can sink them again. */
  private gone = new Set<number>();
  /** How many packets of a battle came from each person while this device waited in the lobby. */
  private sailing = new Map<string, number>();

  constructor(convId: string, private msgId: string, race: Race, private onChange: () => void) {
    const closed = () => { this.room?.close(); if (this.phase === 'joining' || this.phase === 'lobby' || (this.phase === 'battle' && this.game?.phase !== 'over')) this.phase = 'lost'; this.onChange(); };
    joinRace(convId, race.id, { packet: (from, kind, data) => this.packet(from, kind, data), change: () => this.people(), closed }, 'capetown-ahoy')
      .then((l) => {
        if (this.closed) { l.close(); return; }
        this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => l.people(), send: (d) => l.send(1, d) });
        this.mine = Date.now(); this.since.set(l.me, this.mine); this.phase = 'lobby'; this.people();
        this.beat = setInterval(() => { if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine })); else clearInterval(this.beat); }, 2000);
      })
      .catch((e) => { this.phase = 'error'; this.error = e instanceof Error ? e.message : 'The battle could not be joined.'; this.onChange(); });
  }
  get me(): string { return this.link?.me ?? engine.myIdentity; }
  /** The first four in the room who have said since when they wait: every device comes to the same list. */
  roster(): Person[] {
    if (!this.link) return [];
    return this.link.people().filter((p) => this.since.has(p.id)).map((p) => ({ ...p, at: this.since.get(p.id)! })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, SHIPS);
  }
  host(): boolean { return this.roster()[0]?.id === this.me && !!this.link && this.link.people().every((p) => this.since.has(p.id)); }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  /** The names to write over the ships of the others. */
  names(): (string | undefined)[] { return this.slots.map((s) => (s && s !== this.me ? this.nameOf(s) : undefined)); }

  private people() {
    if (!this.link || this.closed) return;
    this.room?.peopleChanged();
    if (this.phase === 'lobby') { this.link.send(1, packMsg({ k: 'hello', at: this.mine })); if (!this.roster().some((p) => p.id === this.me)) { this.phase = 'full'; this.leave(); } }
    if (this.phase === 'battle') this.owners();
    this.onChange();
  }
  /** The device that keeps the battle: the first player who is still in the room. */
  private keeper(): string { const here = this.awake(); return this.slots.find((s) => s && here.has(s)) ?? this.me; }
  /** The players who are in the room and can be heard. */
  private awake(): Set<string> {
    const now = performance.now();
    return new Set((this.link?.people() ?? []).map((p) => p.id).filter((id) => (id === this.me ? now >= this.listenTill : now - (this.heardAt.get(id) ?? 0) < SILENT_MS)));
  }
  /** Who works out each ship now. The ship of somebody who left is the computer's from then on. */
  private owners() {
    const g = this.game; if (!g || !this.link) return;
    const here = this.awake(), listening = performance.now() < this.listenTill, first = this.keeper();
    // While it listens, this device decides nothing, even if nobody else is awake.
    const keeper = listening && first === this.me ? '' : first;
    g.keeper = keeper === this.me;
    g.ships.forEach((s, i) => {
      const who = this.slots[i], owner = who && here.has(who) ? who : keeper;
      const kind: Kind = owner !== this.me ? 'net' : i === g.me ? 'me' : 'bot';
      if (s.kind !== kind) { s.kind = kind; this.off[i] = { x: 0, y: 0 }; if (kind === 'bot') { s.holding = false; s.charge = 0; } }
    });
  }

  /** The first one in the room starts the battle for everybody who is there. */
  start() {
    if (this.phase !== 'lobby' || !this.link || !this.host()) return;
    const r = this.roster(), slots = Array.from({ length: SHIPS }, (_, i) => r[i]?.id ?? '');
    // Who gets which harbour is drawn by lot, so that two people are not always neighbours.
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    this.link.send(1, packMsg({ k: 'start', slots, grid: [0, 1, 2, 3] }));
    this.begin(slots);
  }
  private begin(slots: string[]) {
    this.slots = slots;
    const mine = slots.indexOf(this.me);
    if (mine < 0) { this.phase = 'full'; this.leave(); this.onChange(); return; }
    const g = newGame(slots.map((_, i) => (i === mine ? 'me' : 'net')), mine);
    g.net = true;
    let bots = 0;
    slots.forEach((s, i) => { g.ships[i].safe = SAFE_S; g.ships[i].skill = SKILLS[s ? 1 : bots++ % SKILLS.length]; });
    this.game = g; this.phase = 'battle';
    const now = performance.now(); for (const s of slots) if (s) this.heardAt.set(s, now);
    this.ranAt = now;
    this.owners(); begin(g);
    this.onChange();
  }

  /** May this device speak for ship `i`? A player for their own, the keeper for the computer's and for those who left. */
  private speaks(from: string, i: number): boolean {
    const g = this.game; if (!g || g.ships[i].kind !== 'net') return false;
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
    const st = unpackBattle(data); if (!st) return;
    this.heardAt.set(from, performance.now());
    // Ships are already sailing: this battle started before this device came. One packet is not enough, it can overtake
    // the word that starts the battle.
    if (this.phase === 'lobby') {
      const n = (this.sailing.get(from) ?? 0) + 1; this.sailing.set(from, n);
      if (n >= LATE_PACKETS && this.link?.people().some((p) => p.id === from)) { this.phase = 'late'; this.leave(); this.onChange(); }
      return;
    }
    const g = this.game; if (this.phase !== 'battle' || !g || g.phase === 'over') return;
    for (const n of st.ships) {
      if (!this.speaks(from, n.i)) continue;
      const s = g.ships[n.i], o = this.off[n.i], ex = n.x - s.x, ey = n.y - s.y;
      // A small difference is closed over the next moments; a large one, or a ship that is back, at once.
      if (Math.hypot(ex, ey) > 60 || n.alive !== s.alive) { s.x = n.x; s.y = n.y; o.x = o.y = 0; } else { o.x = ex; o.y = ey; }
      if (n.alive && n.hp < s.hp) { s.hurt = 0; (this.heard.hit ??= []).push(n.i); }
      if (n.alive && !s.alive) { s.hurt = s.fired = 9; }
      if (!n.alive && s.alive) s.down = 0;
      s.h = n.h; s.v = n.v; s.turn = n.turn; s.charge = n.charge; s.holding = n.holding; s.back = n.back; s.safe = n.safe; s.hp = n.hp; s.alive = n.alive; s.out = n.out; s.spare = n.spare;
    }
    if (st.world && from === this.keeper()) {
      if (Math.abs(st.world.t - g.t) > 0.5) g.t = st.world.t;
      st.world.ports.forEach((p, n) => { const q = g.ports[n]; if (q.owner !== p.owner) { (this.heard.took ??= []).push({ port: n, by: p.owner, from: q.owner }); g.ships[p.owner].taken++; } q.owner = p.owner; q.taker = p.taker; q.prog = p.prog; });
    }
  }
  private word(from: string, m: BattleMsg) {
    const g = this.game; if (this.phase !== 'battle' || !g || g.phase === 'over') return;
    if (m.k === 'end') { if (from === this.keeper()) { g.t = m.t; end(g, m.winner, this.heard); this.onChange(); } return; }
    if (m.k === 'gun') {
      // The cannons are the keeper's to fire, each loaded again after a while.
      const now = performance.now();
      if (from !== this.keeper() || now - this.gunFiredAt[m.n] < GUN_MS) return;
      this.gunFiredAt[m.n] = now; addGunBall(g, m); (this.heard.gun ??= []).push({ n: m.n, x: m.x, y: m.y });
      return;
    }
    if (m.k === 'shot') {
      const now = performance.now(), s = g.ships[m.by];
      // One gun, loaded again after a moment, on the ship that is said to have fired.
      if (!this.speaks(from, m.by) || !s.alive || now - this.shotAt[m.by] < SHOT_MS || Math.hypot(m.x - s.x, m.y - s.y) > 60) return;
      this.shotAt[m.by] = now; addBall(g, m); (this.heard.shot ??= []).push(m);
      return;
    }
    // A ship that went down is away for a while, and one that is out does not go down again.
    const now = performance.now();
    if (!this.speaks(from, m.i) || m.by === m.i || this.gone.has(m.i) || now - this.sunkAt[m.i] < SUNK_MS) return;
    this.sunkAt[m.i] = now; if (g.ships[m.i].out) this.gone.add(m.i);
    if (m.by >= 0) g.ships[m.by].sunk++;
    (this.heard.sunk ??= []).push({ i: m.i, by: m.by });
  }

  /** Once a frame, after the battle moved on here (`out`): tell the others, and pull their ships to where they said. */
  tick(now: number, out: Happened) {
    const g = this.game; if (this.phase !== 'battle' || !g || !this.link) return;
    if (now - this.ranAt > SILENT_MS * 0.8 && g.phase === 'play') this.listenTill = now + LISTEN_MS;
    this.ranAt = now;
    if (g.phase === 'play') this.owners();
    for (const s of out.shot ?? []) this.link.send(1, packWord({ k: 'shot', by: s.by, x: s.x, y: s.y, h: s.h, c: s.c }));
    for (const s of out.gun ?? []) this.link.send(1, packWord({ k: 'gun', n: s.n, x: s.x, y: s.y }));
    for (const s of out.sunk ?? []) if (s.i !== s.by) this.link.send(1, packWord({ k: 'sunk', i: s.i, by: s.by }));
    g.ships.forEach((s, i) => { const o = this.off[i]; if (s.kind === 'net') { s.x += o.x * 0.2; s.y += o.y * 0.2; o.x *= 0.8; o.y *= 0.8; } });
    const over = g.phase === 'over';
    if (over || now - this.sentAt >= SEND_MS) {
      const own = g.ships.map((s, i) => ({ s, i })).filter((x) => x.s.kind !== 'net');
      if (!over && own.length && now >= this.listenTill) { this.sentAt = now; this.link.send(0, packBattle(own.map((x) => shipState(x.s, x.i)), g.keeper ? g : undefined)); }
    }
    if (!over || this.told) return;
    this.told = true;
    // The keeper says that it is over, and writes the result into the chat.
    if (g.keeper && g.winner >= 0) { this.link.send(1, packWord({ k: 'end', winner: g.winner, t: g.t })); engine.raceFinish(this.msgId, this.rows()).catch(() => {}); }
    this.onChange();
  }
  /** The result as a card holds it: from first to last, with the length of the battle at the winner. */
  rows(): RaceRow[] {
    const g = this.game!;
    return standings(g).map((i) => ({ u: this.slots[i] ? this.slots[i].split(':')[0] : '', c: i, t: i === g.winner ? Math.max(1, Math.round(g.t * 100)) : 0 }));
  }
  private leave() { this.room?.close(); this.link?.close(); }
  close() { this.closed = true; clearInterval(this.beat); this.leave(); }
}
