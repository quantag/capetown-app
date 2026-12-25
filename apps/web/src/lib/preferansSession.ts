// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine, type Message } from './engine';
import { b64, unb64 } from './bytes';
import * as H from './games/hiddenDeal';
import { MAX_MESSAGE, PreferansTable, plainWork, type Have, type Work } from './games/preferansTable';
import { totals, type Game, type Seat } from './games/preferans';
import { MAX_PIECE, packMsg, poolOf, unpackMsg, unpackRoom, type Race, type RaceRow, type TableTrack } from './games/race';
import { GameRoom } from './gameRoom';
import { joinRace, type Person, type RaceLink } from './raceLink';
import { getMessage, secureDelete, secureGet, secureSet } from './storage';

/**
 * One device's part at a table of Preferans between three people. They meet as in a race (lib/raceLink.ts); how the
 * cards are dealt so that nobody sees another hand is in lib/games/preferansTable.ts. This file brings the devices
 * together, carries the table's messages in pieces, asks again for what got lost, and keeps the match, so that a
 * closed app can come back to the same cards.
 *
 * Every member of the chat can make the packet keys of the line, so the table does not rely on them. Each device
 * makes keys of its own for the match and announces them in a message in the chat ('seat'), whose sender is known
 * from the chat's encryption. Only what is signed with those keys counts at the table.
 */
export type Phase = 'joining' | 'lobby' | 'table' | 'full' | 'late' | 'elsewhere' | 'error';
const BEAT_MS = 2000, AWAY_MS = 120_000, AGAIN_MS = 3000, ANSWER_MS = 1500, LATE_WORDS = 3, OPEN_PARTS = 4;
interface Kept { sign: string; box: string; salt?: string; slots?: string[]; table?: unknown }
interface StartWord { k: 'table'; salt: string; slots: string[] }
const te = new TextEncoder(), td = new TextDecoder();
const KEY = (id: string) => `preferans-net:${id}`, LIST = 'preferans-nets', KEEP_MS = 4 * 24 * 3600_000;

/** Two workers, so that a move is not kept waiting while the next cards are mixed. */
function besides(): Work & { stop(): void } {
  let w: Worker | null = null, n = 0;
  const open = new Map<number, { ok: (x: unknown) => void; bad: (e: Error) => void; again: () => Promise<unknown> }>();
  try {
    w = new Worker(new URL('./preferansWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ n: number; ok?: unknown; bad?: string }>) => { const p = open.get(e.data.n); open.delete(e.data.n); if (e.data.bad !== undefined) p?.bad(new H.Bad(e.data.bad)); else p?.ok(e.data.ok); };
    // A browser that cannot run it does the same work in the page.
    w.onerror = () => { w = null; for (const p of open.values()) p.again().then(p.ok, p.bad); open.clear(); };
  } catch { w = null; }
  const ask = (what: keyof Work, args: unknown[]) => {
    const here = () => (plainWork[what] as (...a: unknown[]) => Promise<unknown>)(...args);
    if (!w) return here();
    return new Promise((ok, bad) => { const id = ++n; open.set(id, { ok, bad, again: here }); w!.postMessage({ n: id, what, args }); });
  };
  return { shuffle: (...a) => ask('shuffle', a) as Promise<Uint8Array>, checkShuffle: (...a) => ask('checkShuffle', a) as Promise<boolean>, shares: (...a) => ask('shares', a) as Promise<Uint8Array[]>, checkShares: (...a) => ask('checkShares', a) as Promise<boolean>, stop: () => { w?.terminate(); w = null; open.clear(); } };
}
const int = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;
function haveFrom(x: unknown): Have | undefined {
  const h = x as Have | undefined;
  if (!h || !int(h.n, 9) || !Array.isArray(h.l) || h.l.length > 6 || !h.l.every((l) => Array.isArray(l) && l.length === 4 && int(l[0], 2) && int(l[1], 1e6) && int(l[2], 60_000) && int(l[3], 7))) return undefined;
  return h;
}

export class PreferansSession {
  phase: Phase = 'joining';
  error = '';
  table: PreferansTable | null = null;
  slots: string[] = [];
  room: GameRoom | null = null;
  /** The line is down and is being made again. */
  offline = false;
  readonly size: number;
  private keys!: H.MatchKeys;
  private kept!: Kept;
  private link: RaceLink | null = null;
  private closed = false;
  private mine = 0;
  private since = new Map<string, number>();
  private beat: ReturnType<typeof setInterval> | undefined;
  private works: ReturnType<typeof besides>[] = [];
  private parts = new Map<string, { n: number; got: Map<number, Uint8Array>; from: string }>();
  private sentNo = 0;
  private asked = new Map<number, string>();
  private gave = new Map<number, number>();
  private late = new Map<string, number>();
  private goneAt = new Map<number, number>();
  private release: (() => void) | undefined;
  private told = false;
  private sitting = false;
  private endedAt = 0;
  private members = () => this.checkMembers();

  constructor(private convId: string, private msgId: string, private race: Race, private onChange: () => void) {
    this.size = poolOf(race.track as TableTrack);
    void this.begin().catch((e) => { if (this.closed) return; this.phase = 'error'; this.error = e instanceof Error ? e.message : 'The table could not be joined.'; this.onChange(); });
  }
  get me(): string { return engine.myIdentity; }
  get seat(): Seat { return (this.table?.me ?? 0) as Seat; }
  nameOf(id: string): string { const u = id.split(':')[0]; return u === engine.me?.id ? 'You' : engine.nameOf(u); }
  names(): string[] { return this.slots.map((s) => this.nameOf(s)); }

  private async begin() {
    // One window at a time: two of them would say different things with the same keys.
    if (navigator.locks && !await new Promise<boolean>((ok) => { void navigator.locks.request(`capetown-${KEY(this.race.id)}`, { ifAvailable: true }, (l) => { if (!l) { ok(false); return; } return new Promise<void>((done) => { this.release = done; ok(true); }); }); })) { this.phase = 'elsewhere'; this.onChange(); return; }
    if (this.closed) { this.release?.(); return; }
    await tidy(this.race.id);
    const k = await secureGet<Kept>(KEY(this.race.id));
    if (k) { this.kept = k; this.keys = { sign: unb64(k.sign), box: unb64(k.box) }; }
    else { this.keys = H.newMatchKeys(); this.kept = { sign: b64(this.keys.sign), box: b64(this.keys.box) }; await this.keep(); }
    if (this.closed) return;
    if (this.kept.slots && this.kept.salt) await this.sit(this.kept.salt, this.kept.slots, this.kept.table);
    if (this.closed) return;
    engine.epochListeners.add(this.members);
    if (this.table?.end) this.forgetKeys(); else await this.connect();
    this.beat = setInterval(() => this.tick(), BEAT_MS);
    this.onChange();
  }
  private keep() { return secureSet(KEY(this.race.id), this.kept); }

  private async connect() {
    const l = await joinRace(this.convId, this.race.id, { packet: (from, kind, data) => { if (kind === 1) this.packet(from, data); }, change: () => this.people(), closed: () => this.lost() }, 'capetown-preferans');
    if (this.closed) { l.close(); return; }
    // After the pass was given, so that a server without the right one leaves no word in the chat.
    if (!this.table) await engine.raceSeat(this.msgId, b64(H.matchPub(this.keys)));
    if (this.closed) { l.close(); return; }
    this.link = l; this.offline = false;
    this.room ??= new GameRoom(this.convId, this.race.id, { me: l.me, people: () => this.link?.people() ?? [], send: (d) => this.link?.send(1, d) });
    this.mine ||= Date.now(); this.since.set(l.me, this.mine);
    if (!this.table) this.phase = 'lobby';
    this.people(); this.tick();
  }
  /** The line broke: the match waits, and the line is made again as long as the window is open. */
  private lost() {
    this.link = null; if (this.closed) return;
    this.offline = true; this.onChange();
    const again = () => { if (this.closed || this.link || this.table?.end) return; this.connect().catch(() => { setTimeout(again, AGAIN_MS * 2); }); };
    setTimeout(again, AGAIN_MS);
  }

  // ---- before the match ----
  /** Who is here and has said since when: every device comes to the same list. */
  roster(): Person[] {
    if (!this.link) return [];
    return this.link.people().filter((p) => this.since.has(p.id)).map((p) => ({ ...p, at: this.since.get(p.id)! })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, 3);
  }
  host(): boolean { return this.phase === 'lobby' && this.roster()[0]?.id === this.me; }
  private people() {
    if (this.closed) return;
    this.room?.peopleChanged();
    if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine }));
    this.onChange();
  }
  async start() {
    const r = this.roster();
    if (!this.host() || r.length < 3) return;
    const slots = r.map((p) => p.id), salt = b64(H.random(16));
    // Who sits where is drawn by lot.
    for (let i = 2; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    await this.sit(salt, slots);
    this.tellStart();
  }
  private tellStart() { if (this.kept.slots) this.link?.send(1, te.encode(JSON.stringify({ k: 'table', salt: this.kept.salt!, slots: this.kept.slots } satisfies StartWord))); }
  /** Sits down, at a new table or at one that was kept. */
  private async sit(salt: string, slots: string[], state?: unknown): Promise<void> {
    // One at a time: the same table made twice would speak with two voices.
    if (this.sitting) return;
    this.sitting = true;
    try { await this.sitDown(salt, slots, state); } finally { this.sitting = false; }
  }
  private async sitDown(salt: string, slots: string[], state?: unknown): Promise<void> {
    const m = await getMessage<Message>(this.msgId), known = m?.race?.seats ?? {}, allowed = new Set(engine.raceDevices(this.convId)), me = slots.indexOf(this.me);
    if (me < 0) { this.phase = 'full'; this.leaveLine(); this.onChange(); return; }
    // The keys come from the chat, never from whoever starts the match. A message may still be on its way: the start is told again.
    if (!state && !slots.every((s) => known[s] && allowed.has(s))) return;
    if (slots.some((s) => !known[s])) throw new Error('This match cannot be taken up again on this device.');
    this.table?.close(); this.works.forEach((w) => w.stop()); this.works = [besides(), besides()];
    this.kept = { ...this.kept, salt, slots, table: undefined }; this.slots = slots;
    const t = new PreferansTable({ card: this.race.id, size: this.size, salt: unb64(salt), seats: slots.map((s) => ({ user: s.split(':')[0], device: s.split(':')[1], pub: unb64(known[s]) })), me: me as Seat, keys: this.keys }, {
      send: (x) => this.send(x), change: () => { if (this.table === t) this.changed(); },
      save: async (s) => { if (this.table !== t && this.table) return; this.kept.table = s; await this.keep(); },
      mixing: this.works[0], playing: this.works[1],
    });
    if (state) await t.restore(state); else await this.keep();
    if (this.closed) { t.close(); return; }
    this.table = t; this.phase = 'table'; this.goneAt.clear(); this.asked.clear();
    if (t.end) this.told = true;
    t.go(); this.checkMembers(); this.onChange();
  }

  // ---- the line ----
  private send(m: Uint8Array) {
    const room = MAX_PIECE - 7, n = Math.max(1, Math.ceil(m.length / room)), id = ++this.sentNo;
    for (let i = 0; i < n; i++) { const h = new Uint8Array(7); h[0] = 1; new DataView(h.buffer).setUint32(1, id); h[5] = i; h[6] = n; this.link?.send(1, H.cat(h, m.subarray(i * room, i * room + room))); }
  }
  private packet(from: string, data: Uint8Array) {
    if (this.closed) return;
    if (data[0] === 1) { this.piece(from, data); return; }
    const said = unpackRoom(data);
    if (said) { this.room?.handle(from, said); return; }
    const hello = unpackMsg(data);
    if (hello?.k === 'hello') {
      if (!this.since.has(from)) { this.since.set(from, hello.at); this.people(); }
      if (this.slots.includes(from) && !this.table?.end) this.tellStart();
      return;
    }
    let w: { k?: unknown; salt?: unknown; slots?: unknown; h?: unknown };
    try { w = JSON.parse(td.decode(data)); } catch { return; }
    if (w?.k === 'have') {
      const h = haveFrom(w.h), seat = this.slots.indexOf(from); if (!h) return;
      if (this.table && seat >= 0) {
        // What is only on its way is not sent again: they have to lack the same thing twice.
        const now = JSON.stringify(h), again = this.asked.get(seat) === now; this.asked.set(seat, now);
        const at = Date.now(), may = again && at - (this.gave.get(seat) ?? 0) > ANSWER_MS; if (may) this.gave.set(seat, at);
        this.table.heard(seat as Seat, h, (m) => { if (may) this.send(m); });
      } else if (this.phase === 'lobby') {
        const n = (this.late.get(from) ?? 0) + 1; this.late.set(from, n);
        // They have been playing for a while and nobody has told this device to sit down.
        if (n >= LATE_WORDS && this.link?.people().some((p) => p.id === from)) { this.phase = 'late'; this.leaveLine(); this.onChange(); }
      }
      return;
    }
    if (w?.k === 'table') this.hearStart(from, w);
  }
  private hearStart(from: string, w: { salt?: unknown; slots?: unknown }) {
    const s = w.slots;
    if (typeof w.salt !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(w.salt) || !Array.isArray(s) || s.length !== 3 || !s.every((x) => typeof x === 'string' && x.length <= 120) || new Set(s.map((x: string) => x.split(':')[0])).size !== 3 || !s.includes(from)) return;
    if (this.phase === 'lobby') { void this.sit(w.salt, s as string[]).catch(() => {}); return; }
    // Two started at once: the smaller number counts, as long as nothing but the first word was said at the other table.
    if (this.table && !this.table.begun() && this.kept.salt !== w.salt && w.salt < this.kept.salt! && s.includes(this.me)) void this.sit(w.salt, s as string[]).catch(() => {});
  }
  private piece(from: string, d: Uint8Array) {
    if (!this.table || !this.slots.includes(from) || d.length < 8) return;
    const id = new DataView(d.buffer, d.byteOffset).getUint32(1), i = d[5], n = d[6], k = `${from}/${id}`;
    if (!n || i >= n || n > Math.ceil(MAX_MESSAGE / (MAX_PIECE - 7))) return;
    if (n === 1) { this.table.take(d.slice(7)); return; }
    let p = this.parts.get(k);
    if (!p) {
      // Only a few unfinished messages of each sender are held; the oldest goes.
      const theirs = [...this.parts].filter(([, x]) => x.from === from); if (theirs.length >= OPEN_PARTS) this.parts.delete(theirs[0][0]);
      this.parts.set(k, p = { n, got: new Map(), from });
    }
    if (p.n !== n) return;
    p.got.set(i, d.slice(7));
    if (p.got.size === n) { this.parts.delete(k); this.table.take(H.cat(...Array.from({ length: n }, (_, q) => p!.got.get(q)!))); }
  }
  private tick() {
    if (this.closed) return;
    if (this.phase === 'lobby') this.link?.send(1, packMsg({ k: 'hello', at: this.mine }));
    const t = this.table; if (!t) return;
    if (!t.begun() && !t.end) this.tellStart();
    if (this.link) this.link.send(1, te.encode(JSON.stringify({ k: 'have', h: t.have() })));
    const here = new Set(this.link?.people().map((p) => p.id));
    this.slots.forEach((s, i) => { if (s === this.me || !this.link || here.has(s)) this.goneAt.delete(i); else if (!this.goneAt.has(i)) this.goneAt.set(i, Date.now()); });
    if (t.end) this.tell();
    this.onChange();
  }
  private changed() {
    if (this.table?.end) {
      // The last word to the others is out by then.
      if (!this.endedAt) { this.endedAt = Date.now(); setTimeout(() => { if (!this.closed) this.forgetKeys(); }, 1500); }
      this.tell();
    }
    this.onChange();
  }

  // ---- somebody is away ----
  /** Who is not at the table right now, and whether it has lasted long enough to go on without them. */
  away(): { seat: Seat; long: boolean }[] { return [...this.goneAt].map(([seat, at]) => ({ seat: seat as Seat, long: Date.now() - at >= AWAY_MS })); }
  private checkMembers() {
    const t = this.table; if (!t || t.end) return;
    let all: string[]; try { all = (engine.raceDevices(this.convId)); } catch { return; }
    const i = this.slots.findIndex((s) => !all.includes(s)); if (i >= 0) t.drop(i as Seat);
  }

  // ---- the result ----
  /** What everybody has won or lost by the last deal that all three have signed. */
  rows(): RaceRow[] {
    const t = this.table!, sum = totals(t.sheet), left = t.end && t.end.why !== 'over' && t.end.why !== 'copy' ? t.end.seat : undefined;
    return [0, 1, 2].sort((a, b) => sum[b] - sum[a]).map((s) => ({ u: this.slots[s].split(':')[0], c: s, t: sum[s], ...(left === s ? { x: 1 as const } : {}) }));
  }
  /** One device writes the result on the card: the first seat that is here; the others only if that did not happen. */
  private tell() {
    const t = this.table!;
    // Whoever sat here believes their own sheet, not what somebody else says came out.
    if (t.last && t.end && t.end.why !== 'copy') void engine.raceOwnResult(this.msgId, this.rows()).catch(() => {});
    if (this.told || !t.last || t.end?.why === 'copy') return;
    const first = [0, 1, 2].filter((s) => s !== t.end?.seat && (s === t.me || !this.goneAt.has(s)))[0];
    if (first !== t.me && Date.now() - this.endedAt < 8000) return;
    this.told = true; engine.raceFinish(this.msgId, this.rows()).catch(() => {});
  }
  view(): Game | undefined { return this.table?.view(); }
  private leaveLine() { this.room?.close(); this.link?.close(); this.link = null; }
  /** The keys end with the match; what was signed with them is kept as it was. */
  private forgetKeys() { if (!this.table?.end || !this.kept) return; const none = b64(new Uint8Array(32)); this.kept = { ...this.kept, sign: none, box: none }; void this.keep().catch(() => {}); }
  close() { this.closed = true; clearInterval(this.beat); engine.epochListeners.delete(this.members); this.table?.close(); this.forgetKeys(); this.works.forEach((w) => w.stop()); this.leaveLine(); this.release?.(); }
}

/** Matches of cards that can no longer be joined are forgotten, with their keys. */
async function tidy(id: string) {
  const list = (await secureGet<Record<string, number>>(LIST).catch(() => undefined)) ?? {}, now = Date.now();
  for (const [k, at] of Object.entries(list)) if (k !== id && now - at > KEEP_MS) { delete list[k]; await secureDelete(KEY(k)).catch(() => {}); }
  list[id] ??= now;
  await secureSet(LIST, list);
}
