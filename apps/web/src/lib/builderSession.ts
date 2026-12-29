// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from './engine';
import { AIR, BOX, CHEST, GUESTS, LAYER, SIZE, SLOTS, digsIn, everybody, farewell, guestDigs, guestHits, guestLifts, guestUses, heard, hold, hurt, isKept, keep, laid, make, mayOpen, moved, pickCube, putBack, RECIPES, send as sendOver, shift, toss, undo, wake, welcome, type Bag, type Game, type Happened, type KeptWorld, type Marks, type Mob, type Pose } from './games/builder';
import { AHEAD, PER_PACK, PIECE, WHOLE_MAX, askFrom, cubesFrom, cutFrom, liesFrom, pack, packCubes, packCut, packLies, packPose, packState, poseFrom, stateFrom, wholeFrom, wholeOf, wordFrom, type Ask, type At, type Here, type Place, type Seen, type State, type Word, type You } from './games/builderNet';
import { ISLE, unpackRoom, type Race } from './games/race';
import { GameRoom } from './gameRoom';
import { inSight } from './looking';
import { joinRace, type RaceLink } from './raceLink';
import { secureDelete, secureGet, secureSet } from './storage';

/**
 * Playing together on an island of Builder. The island is its owner's and is played on one device: the one on which
 * the owner opened it (the card names it). A guest's device moves only its own player and asks for everything else
 * (lib/games/builderNet.ts); the owner's device looks whether the guest could really do that from there, does it, and
 * tells everybody what changed. So nothing a guest's device says can change the island by itself, and two devices
 * never have to agree.
 *
 * Who comes in: in a chat of two whoever takes the card; in a group the owner lets each person in, once for a sitting.
 * Somebody who was put out, or whom this person blocked, is not heard by any device any more: their packets are thrown
 * away before anything is done with them. As a member of the chat such a person could still listen; the windows say so.
 * While the owner's window is hidden or behind the App Lock the island stands still and nothing of it is sent: whoever
 * comes to the door is told to wait. Only the game's chat and voice go on.
 */
const SEND_MS = 100, LIES_MS = 350, WISHES = 12, CUBES = 6, FLOOD = 90, SILENT_MS = 3500, SPARE = 0.5, ASKS = 70, AWAY_MS = 4000, BEFORE = 'builder-before';
const userOf = (id: string) => id.split(':')[0]!;
const nameOf = (id: string) => { const u = userOf(id); return u === engine.me?.id ? 'You' : engine.nameOf(u); };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** So many a second, and a few more at once. */
class Rate { private n: number; private at = performance.now(); constructor(private per: number, private most = per) { this.n = most; } ok(): boolean { const now = performance.now(); this.n = Math.min(this.most, this.n + (now - this.at) / 1000 * this.per); this.at = now; if (this.n < 1) return false; this.n--; return true; } }
/** Nobody gets more packets through than a game needs: the rest is thrown away unread. */
class Gate { private all = new Map<string, Rate>(); constructor(private barred: (id: string) => boolean, private free: (id: string) => boolean = () => false) {} drop = (id: string): boolean => { if (this.barred(id)) return true; if (this.free(id)) return false; let r = this.all.get(id); if (!r) { if (this.all.size > 200) return true; this.all.set(id, r = new Rate(FLOOD, FLOOD * 2)); } return !r.ok(); }; }

/** Somebody in the picture. */
export interface Shown extends Seen { name: string; id: string; step: number }
/** Somebody in the list of people. `watch`: is in the room and has no part in the game. */
export interface Listed { id: string; user: string; name: string; n: number; state: 'owner' | 'in' | 'coming' | 'asks' | 'watch' }

// ---- The owner's side.
interface Guest { id: string; user: string; n: number; state: 'asks' | 'coming' | 'in'; q?: Game; marks: Marks; whole: Uint8Array; wants: number; inWord?: Word; cameAt: number; wish: Rate; cube: Rate; log: Rate; poseAt: number; spare: number; burst: number; heardAt: number; digAt: number; hitAt: number; backAt: number; box: number; boxSig: string; sig: string }
export interface Before { at: number; mode: Game['mode']; kept: KeptWorld }
/** The island as it was before the last visit, if there was one. */
export const beforeVisit = (): Promise<Before | undefined> => secureGet<Before>(BEFORE).then((b) => (b && typeof b.at === 'number' && isKept(b.kept) ? b : undefined), () => undefined);
export const forgetBefore = () => secureDelete(BEFORE).catch(() => {});
export { putBack };

export class IsleHost {
  readonly host = true;
  phase: 'joining' | 'open' | 'error' | 'closed' = 'joining';
  error = '';
  room: GameRoom | null = null;
  /** What guests did since the last picture, for the sounds and the crumbs here. */
  seen: Happened[] = [];
  /** How often each guest changed the island in this sitting, also of those who have left: it can be taken back. */
  did = new Map<string, Marks>();
  still = false;
  private link: RaceLink | null = null;
  private guests = new Map<string, Guest>();
  private admitted = new Set<string>(); private refused = new Set<string>(); private out = new Set<string>();
  private told = 0; private sentAt = 0; private liesAt = 0; private lay = 0; private paused = false;
  private gate = new Gate((id) => this.barred(id));
  private direct: boolean;

  constructor(private convId: string, race: Race, private g: Game, private onChange: () => void) {
    const c = engine.conversations.get(convId); this.direct = c?.kind === 'direct'; g.world.told = []; g.rights = { build: true, chests: false }; g.kin = g.kin.filter(([u]) => !engine.blocked.has(u));
    if (race.track !== ISLE || race.host !== engine.myIdentity) { this.phase = 'error'; this.error = 'This card belongs to another device.'; return; }
    // The whole island as it is now, in a place of its own: it can be put back after the visit.
    const before: Before = { at: Date.now(), mode: g.mode, kept: structuredClone(keep(g)) };
    void secureSet(BEFORE, before).then(() => joinRace(convId, race.id, { packet: (from, kind, d) => this.packet(from, kind, d), change: () => this.people(), closed: () => this.end('error', 'The connection was lost, so the island is closed for others. Your game goes on.'), drop: this.gate.drop }, 'capetown-builder'))
      .then((l) => {
        if (this.phase !== 'joining') { l.close(); return; }
        this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => this.inside(), send: (d) => l.send(1, d) }); this.room.barred = (id) => this.barred(id); this.phase = 'open'; this.people();
      })
      .catch((e) => this.end('error', e instanceof Error ? e.message : 'The island could not be opened.'));
  }
  private barred(id: string): boolean { const u = userOf(id); return this.out.has(u) || engine.blocked.has(u); }
  /** Those who are in the game: they hear and are heard in its chat. */
  private inside() { const ids = new Set([this.link!.me, ...[...this.guests.values()].filter((x) => x.state === 'in').map((x) => x.id)]); return this.link!.everyone().filter((p) => ids.has(p.id)); }
  list(): Listed[] {
    if (!this.link) return [];
    return this.link.everyone().map((p): Listed => { const x = this.guests.get(p.id); return { id: p.id, user: p.user, name: nameOf(p.id), n: p.id === this.link!.me ? 0 : x?.n ?? -1, state: p.id === this.link!.me ? 'owner' : x?.state ?? 'watch' }; });
  }
  asking(): Listed[] { return this.list().filter((p) => p.state === 'asks'); }
  /** Is anybody playing here now besides the owner? */
  busy(): boolean { return this.g.folk.length > 0; }
  get rights() { return this.g.rights; }
  allow(what: 'build' | 'chests', on: boolean) { this.g.rights = { ...this.g.rights, [what]: on }; if (what === 'chests' && !on) for (const x of this.guests.values()) if (x.box >= 0 && x.q && !mayOpen(x.q, x.box)) x.box = -1; this.who(); this.onChange(); }

  private say(w: Word, to?: string[]) { this.link?.send(1, pack(w), to); }
  private who() { if (this.resting) return; const l: Here[] = [{ n: 0, id: this.link!.me }, ...[...this.guests.values()].filter((x) => x.state === 'in').map((x) => ({ n: x.n, id: x.id }))]; this.say({ k: 'who', l, ...this.g.rights }); }
  private people() {
    if (!this.link || this.phase !== 'open') return;
    const here = new Set(this.link.everyone().map((p) => p.id)); let less = false;
    for (const x of [...this.guests.values()]) if (!here.has(x.id)) { this.gone(x); less = true; }
    if (less) this.who(); this.room?.peopleChanged(); this.room?.checkVoice(); this.onChange();
  }
  private gone(x: Guest, forGood = false) { this.guests.delete(x.id); if (x.q) farewell(this.g, x.q, forGood); }

  // ---- Who comes in.
  private hello(from: string) {
    const user = userOf(from), old = this.guests.get(from), c = engine.conversations.get(this.convId);
    if (user === engine.me?.id || !c?.userIds.includes(user)) { this.say({ k: 'no', why: 'no' }, [from]); return; }
    if (old) { if (old.state === 'asks') this.say({ k: 'wait' }, [from]); else if (old.state === 'coming' && old.inWord) this.say(old.inWord, [from]); else if (old.state === 'in' && Date.now() - old.cameAt > 8000) { this.gone(old); void this.enter(from); } return; }
    if (this.refused.has(user)) { this.say({ k: 'no', why: 'no' }, [from]); return; }
    // One device for each person.
    if ([...this.guests.values()].some((x) => x.user === user)) { this.say({ k: 'no', why: 'full' }, [from]); return; }
    if (this.direct || this.admitted.has(user)) { void this.enter(from); return; }
    if (this.asking().length >= 8) return;
    this.guests.set(from, this.fresh(from, 'asks')); this.say({ k: 'wait' }, [from]); this.onChange();
  }
  private fresh(id: string, state: Guest['state']): Guest { const user = userOf(id), marks = this.did.get(user) ?? new Map(); return { id, user, n: -1, state, marks, whole: new Uint8Array(), wants: 0, cameAt: Date.now(), wish: new Rate(WISHES, WISHES + 6), cube: new Rate(CUBES, CUBES + 2), log: new Rate(3), poseAt: 0, spare: SPARE, burst: 0, heardAt: 0, digAt: 0, hitAt: 0, backAt: 0, box: -1, boxSig: '', sig: '' }; }
  letIn(id: string) { const x = this.guests.get(id); if (x?.state !== 'asks') return; this.admitted.add(x.user); this.guests.delete(id); void this.enter(id); this.onChange(); }
  refuse(id: string) { const x = this.guests.get(id); if (x?.state !== 'asks') return; this.refused.add(x.user); this.guests.delete(id); this.say({ k: 'no', why: 'no' }, [id]); this.onChange(); }
  private async enter(id: string) {
    const used = [...this.guests.values()].filter((x) => x.state !== 'asks').map((x) => x.n), n = [1, 2, 3].find((i) => !used.includes(i)); const g = this.g, w = g.world;
    if (!n || used.length >= GUESTS) { this.say({ k: 'no', why: 'full' }, [id]); return; }
    const x = this.fresh(id, 'coming'); x.n = n; x.whole = wholeOf(w.edits); const told = w.told!.length;
    if (x.whole.length > WHOLE_MAX) { this.say({ k: 'no', why: 'full' }, [id]); return; }
    this.guests.set(id, x); this.onChange();
    const sum = hex(await crypto.subtle.digest('SHA-256', x.whole as Uint8Array<ArrayBuffer>)); if (this.guests.get(id) !== x) return;
    if (this.resting) { this.guests.delete(id); return; }
    x.inWord = { k: 'in', n, v: w.made, seed: w.seed, isle: [...w.isle], mode: g.mode, time: Math.min(1, g.time), day: g.day, size: x.whole.length, sum, told }; this.say(x.inWord, [id]);
    if (this.out.size) this.say({ k: 'out', u: [...this.out].slice(-20) }, [id]);
  }
  /** Out for this sitting: not heard by any device any more, the voice call ends for everybody. The bag stays here. */
  putOut(user: string, forGood = false) {
    if (user === engine.me?.id) return;
    const ids = [...this.guests.values()].filter((x) => x.user === user); this.out.add(user); for (const x of ids) { this.say({ k: 'no', why: 'out' }, [x.id]); this.gone(x, forGood); }
    if (forGood) this.g.kin = this.g.kin.filter(([u]) => u !== user);
    this.say({ k: 'out', u: [...this.out].slice(-20) }); this.who(); void this.room?.leaveVoice(); this.people();
  }
  /** Takes back what one person changed in this sitting. */
  undo(user: string): number { const m = this.did.get(user); if (!m) return 0; const n = undo(this.g, m); this.onChange(); return n; }

  // ---- What guests ask.
  private packet(from: string, kind: 0 | 1, data: Uint8Array) {
    if (this.phase !== 'open') return; const x = this.guests.get(from);
    if (kind === 0) { const p = poseFrom(data); if (p && x?.state === 'in' && !this.resting) this.pose(x, p); return; }
    const said = unpackRoom(data); if (said) { if (x?.state === 'in') this.room?.handle(from, said); return; }
    const a = askFrom(data); if (!a) return;
    // The owner is away: the guest asks again by itself.
    if (this.resting) { if (a.k === 'hello') this.say({ k: 'wait' }, [from]); else if (x) x.sig = ''; return; }
    if (a.k === 'hello') { this.hello(from); return; }
    if (!x || x.state === 'asks') return;
    if (a.k === 'want') { const d = x.whole.subarray(a.p * PIECE, (a.p + 1) * PIECE); if (x.state === 'coming' && d.length && x.wants++ < x.whole.length / PIECE * 3 + 30) this.link!.send(1, packCut(a.p, d), [from]); return; }
    if (a.k === 'from') { if (x.log.ok()) this.changes(a.n, 8, [from]); return; }
    if (a.k === 'ready') { if (x.state === 'coming') { x.state = 'in'; x.whole = new Uint8Array(); x.q = welcome(this.g, x.user); this.did.set(x.user, x.marks); x.poseAt = x.heardAt = performance.now(); x.cameAt = Date.now(); this.you(x, true); this.who(); this.room?.peopleChanged(); this.onChange(); } else if (x.q && x.log.ok()) { this.you(x, true); this.who(); } return; }
    if (x.q && x.wish.ok()) this.wish(x, x.q, a); else if (x.q) x.sig = '';
  }
  private pose(x: Guest, p: Pose): boolean {
    const now = performance.now(), q = x.q!; x.heardAt = now; if (q.phase !== 'play') return false;
    // Time not used for walking is saved up, half a second of it; after a gap in the line all of the gap for a moment,
    // because then the packets come all at once.
    const gap = Math.min(3, (now - x.poseAt) / 1000), have = Math.max(Math.min(SPARE, x.spare + gap), gap, now < x.burst ? x.spare : 0), used = moved(q, p, have);
    if (used !== undefined) { if (gap > SPARE) x.burst = now + 500; x.spare = have - used; x.poseAt = now; return true; }
    // Not to be reached in that time: back to where the player is.
    if (now - x.backAt > 700) { x.backAt = now; this.you(x, true); } return false;
  }
  private stands(x: Guest, at: At): boolean { const m = x.q!.me; return this.pose(x, { x: at[0], y: at[1], z: at[2], yaw: at[3], pitch: at[4], slot: at[5], fly: m.fly, ground: m.ground, boat: !!m.boat, h: m.boat?.h ?? 0 }); }
  private wish(x: Guest, q: Game, a: Ask) {
    const now = performance.now(), o = heard(q), before = this.g.world.told!.length, chest = (): Bag | undefined => (x.box >= 0 && this.near(q, x.box) ? this.g.chests.get(x.box) : undefined), bag = (p: Place) => (p[0] === 'b' ? q.bag : chest());
    // Whatever comes of it, the guest is told how the bag is now.
    x.sig = '';
    if (a.k === 'wake') { if (q.phase === 'out') { wake(q); this.you(x, true); } return; }
    if (q.phase !== 'play') return;
    switch (a.k) {
      case 'use': if (this.stands(x, a.at) && (x.cube.ok())) { guestUses(q, a.d, a.f === 1, x.marks); if (o.open === 'chest') { x.box = o.chest!; x.boxSig = ''; } } break;
      case 'dig': { if (!this.stands(x, a.at) || !x.cube.ok()) break; const w = this.g.world, need = digsIn(q, w.cells[a.i]) * 1000; if (!need || now - x.digAt < need * 0.8 - 90) break; if (w.cells[a.i] === CHEST && x.box === a.i) x.box = -1; if (guestDigs(q, a.i, a.d, x.marks)) x.digAt = now; break; }
      case 'hit': if (now - x.hitAt >= 300 && this.stands(x, a.at) && guestHits(q, a.m, a.d, Math.random)) x.hitAt = now; break;
      case 'lift': if (this.stands(x, a.at)) guestLifts(q, a.b); break;
      case 'fell': q.me.safe = 0; hurt(q, a.n, o, false); break;
      case 'shut': x.box = -1; break;
      case 'shift': { const f = bag(a.a), t = bag(a.b); if (f && t) shift(f, a.a[1], t, a.b[1], a.n); break; }
      case 'send': { const f = bag(a.a); if (f) sendOver(q, f, a.a[1], x.box >= 0 ? chest() : undefined); break; }
      case 'all': { const f = chest(); if (f) f.forEach((_, i) => sendOver(q, f, i, f)); break; }
      case 'throw': { const f = bag(a.a); if (f && this.stands(x, a.at)) toss(q, f, a.a[1], a.n); break; }
      case 'make': make(q, RECIPES.find((r) => r.id === a.r)!, o); break;
      case 'pick': if (q.mode === 'free') { if (a.c) pickCube(q, a.c, a.s); else q.bag[a.s] = null; } break;
    }
    if (this.g.world.told!.length !== before) this.flush();
  }
  private near(q: Game, i: number) { const y = Math.floor(i / LAYER), r = i % LAYER; return this.g.world.cells[i] === CHEST && mayOpen(q, i) && Math.hypot(r % SIZE + 0.5 - q.me.x, y - q.me.y, Math.floor(r / SIZE) + 0.5 - q.me.z) < 8; }

  // ---- What the owner's device tells.
  private changes(from: number, packs: number, to?: string[]) { const l = this.g.world.told!; for (let n = 0; n < packs && from < l.length; n++, from += PER_PACK) this.link!.send(1, packCubes(from, l.slice(from, from + PER_PACK)), to); return Math.min(from, l.length); }
  private flush() { if (this.g.folk.length || [...this.guests.values()].some((x) => x.state === 'coming')) this.told = this.changes(this.told, 6); else this.told = this.g.world.told!.length; }
  private you(x: Guest, place = false) {
    const q = x.q!, y: You = { hp: q.hp, food: Math.max(0, Math.round(q.food * 100) / 100), safe: Math.min(5, Math.round(q.me.safe * 100) / 100), phase: q.phase === 'out' ? 1 : 0, boat: q.me.boat?.id ?? 0, bag: q.bag.slice(0, 64), ...(place ? { at: [q.me.x, q.me.y, q.me.z] as [number, number, number], h: q.me.yaw } : {}) };
    x.sig = this.sig(q); this.say({ k: 'you', y }, [x.id]);
  }
  private sig(q: Game) { return `${q.hp} ${Math.ceil(q.food)} ${q.phase} ${q.me.boat?.id ?? 0} ${q.bag.map((s) => (s ? `${s.k}.${s.n}.${s.w ?? ''}` : '')).join()}`; }
  /** How everybody on the island looks from here, without the owner. */
  shown(): Shown[] { return [...this.guests.values()].filter((x) => x.q).map((x) => ({ ...this.look(x.q!, x.n), name: nameOf(x.id), id: x.id, step: x.q!.me.step })); }
  private look(q: Game, n: number): Seen { const m = q.me; return { n, x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: Math.max(-1.6, Math.min(1.6, m.pitch)), fly: m.fly, boat: !!m.boat, out: q.phase === 'out', hurt: m.since < 0.4, digs: !!q.dig, hold: hold(q) }; }
  /** Does the island stand still, because nobody looks at this window? */
  get frozen(): boolean { return this.phase === 'open' && !inSight(); }
  /** Nobody looks at this window, or nobody did at the last picture: nothing is carried out and nothing told. */
  private get resting(): boolean { return this.paused || this.frozen; }
  /** Once a picture, after the game went on here (`mine`: what happened to the owner). */
  tick(now: number, mine: Happened) {
    const g = this.g; if (this.phase !== 'open' || !this.link) return;
    if (this.frozen) { if (!this.paused) this.halt(); return; }
    if (this.paused) { this.paused = false; for (const x of this.guests.values()) x.poseAt = now; this.who(); }
    if (g.world.told!.length > this.told) this.flush();
    const own = this.public(mine), all = [...this.guests.values()].filter((x) => x.q); if (own && all.length) this.say({ k: 'seen', o: own });
    for (const x of [...this.guests.values()]) {
      if (engine.blocked.has(x.user)) { this.putOut(x.user, true); continue; }
      const q = x.q; if (!q) continue;
      // A device that is silent (its window is hidden) stands there and nothing happens to it.
      if (now - x.heardAt > AWAY_MS) q.me.safe = Math.max(q.me.safe, 0.5);
      const o = q.out; q.out = undefined;
      if (o?.open === 'chest') this.box(x, q);
      if (x.sig !== this.sig(q)) this.you(x);
      if (o && Object.keys(o).length) { this.say({ k: 'hap', o }, [x.id]); const p = this.public(o); if (p) { this.seen.push(p); const to = all.filter((y) => y !== x).map((y) => y.id); if (to.length) this.say({ k: 'seen', o: p }, to); } }
      if (x.box >= 0 && now - this.sentAt >= SEND_MS) { if (!this.near(q, x.box)) x.box = -1; else this.box(x, q); }
    }
    if (!g.folk.length || now - this.sentAt < SEND_MS) return; this.sentAt = now;
    const st: State = { time: Math.min(0.9999, g.time), day: g.day, told: g.world.told!.length, folk: [this.look(g, 0), ...this.shown()], mobs: g.mobs.filter((m) => everybody(g).some(({ me }) => Math.hypot(m.x - me.x, m.z - me.z) < 60)).map((m) => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, z: m.z, h: m.h, walk: m.walk, awake: m.awake, gift: m.gift > 0, hurt: m.hurt < 0.25, ground: m.ground, hp: m.hp })), boats: g.boats, shots: g.shots };
    this.link.send(0, packState(st));
    if (now - this.liesAt > LIES_MS && (g.drops.length || this.lay)) { this.liesAt = now; this.lay = g.drops.length; this.link.send(0, packLies(g.drops)); if (!g.drops.length) this.link.send(1, packLies([])); }
  }
  /** A chest goes only to the device that opened it, and only while it may. */
  private box(x: Guest, q: Game) { const b = this.g.chests.get(x.box); if (!b || !mayOpen(q, x.box)) return; const s = b.map((v) => (v ? `${v.k}.${v.n}.${v.w ?? ''}` : '')).join(); if (s === x.boxSig) return; x.boxSig = s; this.say({ k: 'box', i: x.box, b: b.slice(0, BOX * 4) }, [x.id]); }
  /** What everybody near may see and hear of what happened to one. */
  private public(o: Happened): Happened | undefined { const p: Happened = {}; if ((o.dug || o.put) && o.at) { p.at = o.at; if (o.dug) p.dug = o.dug; if (o.put) p.put = o.put; } if (o.popped) p.popped = o.popped; if (o.door) p.door = true; if (o.shot) p.shot = true; if (o.spat) p.spat = true; if (o.king) p.king = true; if (o.squeak) p.squeak = true; if (o.dawn) p.dawn = true; return Object.keys(p).length ? p : undefined; }
  /** The window goes out of sight: one last word, then nothing until it is back. */
  halt() { if (this.paused || this.phase !== 'open') return; this.paused = true; this.say({ k: 'still' }); }
  private end(phase: 'error' | 'closed', why = '') {
    if (this.phase === 'closed' || this.phase === 'error') return; this.phase = phase; this.error = why;
    for (const x of [...this.guests.values()]) this.gone(x); this.g.folk = []; this.g.world.told = undefined; this.g.rights = { build: true, chests: true };
    this.room?.close(); this.link?.close(); this.onChange();
  }
  /** Closes the island for others. */
  close() { if (this.phase === 'open') this.say({ k: 'bye' }); const l = this.link; if (l && this.phase === 'open') { this.link = { ...l, close: () => { setTimeout(() => l.close(), 400); } }; } this.end('closed'); }
}

// ---- A guest's side.
export type VisitPhase = 'joining' | 'asking' | 'waiting' | 'coming' | 'making' | 'play' | 'gone' | 'full' | 'no' | 'out' | 'lost' | 'error';
export interface Terms { n: number; v: 1 | 2; seed: number; isle: [number, number]; mode: Game['mode']; time: number; day: number; edits: Map<number, number> }
export class IsleVisit {
  readonly host = false;
  phase: VisitPhase = 'joining';
  error = '';
  room: GameRoom | null = null;
  rights = { build: true, chests: false };
  /** How much of the island is here, 0 to 1. */
  done = 0;
  /** What the owner's device said happened, since the last picture. */
  heard: (Happened & { /** To this player. */ mine?: boolean })[] = [];
  owner: string;
  private link: RaceLink | null = null;
  private g: Game | null = null;
  private terms: (Omit<Terms, 'edits'> & { size: number; sum: string }) | null = null;
  private cuts = new Map<number, Uint8Array>(); private asked = new Map<number, number>();
  private have = 0; private askAt = 0; private stateAt = 0; private poseAt = 0; private out = new Set<string>(); private beat: ReturnType<typeof setInterval>;
  private since = Date.now(); private here: Here[] = []; private folk = new Map<number, Shown & { tx: number; ty: number; tz: number }>(); private aims = new Map<number, { x: number; y: number; z: number; h: number }>(); private boat = 0; private halted = false; private wakes = 0;
  private gate = new Gate((id) => this.barred(id), (id) => id === this.owner);

  constructor(convId: string, race: Race, sender: string, private onChange: () => void, private onTerms: (t: Terms) => void) {
    this.owner = race.host ?? ''; this.beat = setInterval(() => this.nudge(), 500);
    // The card must name a device of the person who sent it, and nobody is a guest on an island of their own.
    if (race.track !== ISLE || !this.owner || userOf(this.owner) !== sender || sender === engine.me?.id) { this.over('error', 'This card cannot be used here.'); return; }
    joinRace(convId, race.id, { packet: (from, kind, d) => this.packet(from, kind, d), change: () => this.people(), closed: () => this.over('lost'), drop: this.gate.drop }, 'capetown-builder')
      .then((l) => { if (this.phase !== 'joining') { l.close(); return; } this.link = l; this.room = new GameRoom(convId, race.id, { me: l.me, people: () => this.inside(), send: (d) => l.send(1, d) }); this.room.barred = (id) => this.barred(id); this.phase = 'asking'; this.since = Date.now(); this.ask({ k: 'hello' }); this.people(); })
      .catch((e) => this.over('error', e instanceof Error ? e.message : 'The island could not be reached.'));
  }
  get name(): string { return engine.nameOf(userOf(this.owner)); }
  private barred(id: string) { const u = userOf(id); return this.out.has(u) || engine.blocked.has(u); }
  private inside() { const ids = new Set([this.link!.me, ...this.here.map((h) => h.id)]); return this.link!.everyone().filter((p) => ids.has(p.id)); }
  list(): Listed[] { if (!this.link) return []; return this.link.everyone().map((p): Listed => { const n = this.here.find((h) => h.id === p.id)?.n ?? -1; return { id: p.id, user: p.user, name: nameOf(p.id), n, state: p.id === this.owner ? 'owner' : n > 0 ? 'in' : 'watch' }; }); }
  private ask(a: Ask) { this.link?.send(1, pack(a), [this.owner]); }
  private people() { if (!this.link) return; this.room?.peopleChanged(); this.room?.checkVoice(); if (this.phase !== 'asking' && !this.link.everyone().some((p) => p.id === this.owner)) this.over('gone'); this.onChange(); }
  /** Twice a second: asks again for what did not come. */
  private nudge() {
    if (!this.link) return; const now = Date.now();
    if (this.phase === 'asking' || this.phase === 'waiting') { if (this.phase === 'asking' && now - this.since > 9000) { this.over('gone'); return; } if (now - this.askAt > 2500) { this.askAt = now; this.ask({ k: 'hello' }); } }
    if (this.phase === 'coming') { if (now - this.since > 90_000) { this.over('lost'); return; } this.more(now); }
    if (this.phase === 'play' && !this.wakes && now - this.askAt > 2000) { this.askAt = now; this.ask({ k: 'ready' }); }
    if (this.phase === 'play' && this.still !== this.halted) { this.halted = this.still; this.onChange(); }
  }
  private pace = new Rate(ASKS, AHEAD * 2); private later: ReturnType<typeof setTimeout> | undefined;
  /** Asks for the next pieces, no faster than the owner's device lets through. */
  private more(now: number) {
    if (this.phase !== 'coming') return;
    const t = this.terms!, all = Math.ceil(t.size / PIECE); let open = 0; for (const [p, at] of this.asked) { if (this.cuts.has(p)) this.asked.delete(p); else if (now - at > 2500) { this.asked.set(p, now); this.ask({ k: 'want', p }); open++; } else open++; }
    for (let p = 0; p < all && open < AHEAD; p++) if (!this.cuts.has(p) && !this.asked.has(p)) { if (!this.pace.ok()) { clearTimeout(this.later); this.later = setTimeout(() => this.more(Date.now()), 40); return; } this.asked.set(p, now); this.ask({ k: 'want', p }); open++; }
  }
  private async whole() {
    const t = this.terms!, b = new Uint8Array(t.size); for (const [p, d] of this.cuts) b.set(d.subarray(0, t.size - p * PIECE), p * PIECE); this.cuts.clear(); this.phase = 'making'; this.onChange();
    const sum = hex(await crypto.subtle.digest('SHA-256', b)), edits = sum === t.sum ? wholeFrom(b) : undefined; if (this.phase !== 'making') return;
    if (!edits) { this.over('error', 'The island did not arrive whole. Please try again.'); return; } this.onTerms({ ...t, edits });
  }
  /** The island is made and drawn here: from now on this device plays. */
  ready(g: Game) { if (this.phase !== 'making') return; this.g = g; g.away = true; g.mobs = []; g.drops = []; g.boats = []; g.phase = 'ready'; this.phase = 'play'; this.askAt = Date.now(); this.stateAt = performance.now(); this.ask({ k: 'ready' }); this.ask({ k: 'from', n: this.have }); this.onChange(); }

  private packet(from: string, kind: 0 | 1, d: Uint8Array) {
    if (this.link === null) return;
    if (kind === 1) { const said = unpackRoom(d); if (said) { this.room?.handle(from, said); return; } }
    // Everything else is the owner's word, from that one device.
    if (from !== this.owner) return;
    const g = this.g;
    if (d[0] === 123) { const w = wordFrom(d); if (w) this.word(w); return; }
    const cut = cutFrom(d); if (cut) { const t = this.terms; if (this.phase !== 'coming' || !t || !this.asked.has(cut.p) || cut.d.length !== Math.min(PIECE, t.size - cut.p * PIECE)) return; this.cuts.set(cut.p, cut.d); this.since = Date.now(); this.done = this.cuts.size * PIECE / t.size; if (this.cuts.size >= Math.ceil(t.size / PIECE)) void this.whole(); else { this.more(Date.now()); this.onChange(); } return; }
    if (!g || this.phase !== 'play') return;
    const c = cubesFrom(d); if (c) { if (c.from > this.have) { this.lacks(); return; } const l = c.l.slice(this.have - c.from); if (l.length) { this.have += l.length; laid(g.world, l); } return; }
    const st = stateFrom(d); if (st) { this.state(g, st); return; }
    const lies = liesFrom(d); if (lies) { const old = new Map(g.drops.map((q) => [q.id, q])); g.drops = lies.map((q) => ({ vx: 0, vy: 0, vz: 0, ground: true, wet: false, wait: 1, t: old.get(q.id)?.t ?? 0, ...q })); }
  }
  private lacks() { const now = Date.now(); if (now - this.askAt > 400) { this.askAt = now; this.ask({ k: 'from', n: this.have }); } }
  private word(w: Word) {
    const g = this.g;
    if (w.k === 'out') { for (const u of w.u) if (u !== engine.me?.id && u !== userOf(this.owner)) this.out.add(u); void this.room?.leaveVoice(); this.here = this.here.filter((h) => !this.barred(h.id)); this.people(); return; }
    if (w.k === 'bye') { this.over('gone'); return; }
    if (w.k === 'no') { if (this.phase === 'asking' || this.phase === 'waiting' || w.why === 'out') this.over(w.why); return; }
    if (w.k === 'wait') { if (this.phase === 'asking') { this.phase = 'waiting'; this.onChange(); } return; }
    if (w.k === 'in') { if (this.phase !== 'asking' && this.phase !== 'waiting') return; const { n, v, seed, isle, mode, time, day, size, sum } = w; this.terms = { n, v, seed, isle, mode, time, day, size, sum }; this.have = w.told; this.phase = 'coming'; this.since = Date.now(); this.onChange(); if (!size) void this.whole(); else this.more(Date.now()); return; }
    if (w.k === 'who') { this.here = w.l.filter((h) => !this.barred(h.id)); this.rights = { build: w.build, chests: w.chests }; for (const n of this.folk.keys()) if (!this.here.some((h) => h.n === n)) this.folk.delete(n); this.people(); return; }
    if (w.k === 'still') { this.stateAt = 0; this.nudge(); return; }
    if (!g || this.phase !== 'play') return;
    if (w.k === 'you') {
      const y = w.y, m = g.me; this.wakes++; g.hp = y.hp; g.food = y.food; g.bag = y.bag; this.boat = y.boat; m.safe = y.safe; if (y.phase) { g.phase = 'out'; m.boat = null; } else if (g.phase !== 'play') g.phase = 'play'; if (!y.boat && m.boat && performance.now() - this.aboardAt > 1500) m.boat = null;
      if (y.at) { Object.assign(m, { x: y.at[0], y: y.at[1], z: y.at[2], vy: 0, fell: y.at[1], air: 16 }); if (this.wakes === 1) { m.yaw = y.h!; this.onChange(); } if (!y.boat) m.boat = null; }
      return;
    }
    if (w.k === 'box') { g.chests.clear(); g.chests.set(w.i, w.b); return; }
    if (w.k === 'hap') { const o = w.o; if (o.aboard) { const b = g.boats.find((q) => q.id === this.boat); if (b) { g.me.boat = b; g.me.vy = 0; g.me.yaw = b.h; this.aboardAt = performance.now(); } } if (o.hurt && !o.out && !g.me.fly && !g.me.boat && g.me.ground) { g.me.vy = 4; g.me.ground = false; g.me.fell = g.me.y; } this.hear({ ...o, mine: true }); return; }
    if (w.k === 'seen') { const p = g.me, o = w.o, at = o.at ?? (o.popped ? [o.popped[0].x, 0, o.popped[0].z] : null); if (!at || Math.hypot(at[0] - p.x, at[2] - p.z) < 40) this.hear(o); }
  }
  /** A hidden window takes nothing from this list, so only the newest stay. */
  private hear(o: Happened & { mine?: boolean }) { this.heard.push(o); if (this.heard.length > 50) this.heard.shift(); }
  private aboardAt = 0;
  private state(g: Game, s: State) {
    this.stateAt = performance.now(); if (s.told > this.have) this.lacks();
    if (Math.abs(s.time - g.time) > 0.004) g.time = s.time; g.day = s.day;
    const old = new Map(g.mobs.map((m) => [m.id, m]));
    g.mobs = s.mobs.map((n) => { let m = old.get(n.id); if (!m || m.kind !== n.kind) m = { id: n.id, kind: n.kind, x: n.x, y: n.y, z: n.z, vy: 0, ground: n.ground, wet: false, h: n.h, hp: n.hp, hurt: 9, push: [0, 0], think: 0, walk: false, t: n.id % 7, gift: 0, awake: false } as Mob; this.aims.set(n.id, { x: n.x, y: n.y, z: n.z, h: n.h }); m.vy = (n.y - m.y) * 8; m.walk = n.walk; m.awake = n.awake; m.gift = n.gift ? 1 : 0; m.ground = n.ground; m.hp = n.hp; if (n.hurt && m.hurt > 0.6) m.hurt = 0; return m; });
    const boats = new Map(g.boats.map((b) => [b.id, b])); g.boats = s.boats.map((n) => { const b = boats.get(n.id) ?? { ...n, v: 0 }; if (b !== g.me.boat) this.aims.set(-n.id, { x: n.x, y: 0, z: n.z, h: n.h }); return b; }); if (g.me.boat && !g.boats.includes(g.me.boat)) g.boats.push(g.me.boat);
    for (const id of this.aims.keys()) if (id > 0 ? !g.mobs.some((m) => m.id === id) : !g.boats.some((b) => b.id === -id)) this.aims.delete(id);
    g.shots = s.shots.map((q, i) => ({ vx: 0, vy: 0, vz: 0, t: g.shots[i]?.t ?? 0, ...q }));
    for (const p of s.folk) { const h = this.here.find((q) => q.n === p.n); if (!h || h.id === this.link!.me) continue; const o = this.folk.get(p.n); if (o && o.id === h.id && Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) < 6) Object.assign(o, { ...p, x: o.x, y: o.y, z: o.z, yaw: o.yaw + Math.atan2(Math.sin(p.yaw - o.yaw), Math.cos(p.yaw - o.yaw)) * 0.7, tx: p.x, ty: p.y, tz: p.z }); else this.folk.set(p.n, { ...p, name: nameOf(h.id), id: h.id, step: 0, tx: p.x, ty: p.y, tz: p.z }); }
  }
  /** Has the owner's device gone silent, or is this window itself out of sight? Then nothing moves here. */
  get still(): boolean { return this.phase === 'play' && (performance.now() - this.stateAt > SILENT_MS || !inSight()); }
  shown(): Shown[] { return [...this.folk.values()]; }
  /** Once a picture: what the owner's device said is reached little by little, and it is told where this player is. */
  tick(now: number, dt: number, out: Happened) {
    const g = this.g; if (!g || this.phase !== 'play' || !this.link) return; const k = Math.min(1, dt * 11), to = (o: { x: number; z: number; h: number; y?: number }, a: { x: number; y: number; z: number; h: number }) => { const far = Math.hypot(a.x - o.x, a.z - o.z) > 5 ? 1 : k; o.x += (a.x - o.x) * far; o.z += (a.z - o.z) * far; if (o.y !== undefined) o.y += (a.y - o.y) * far; o.h += Math.atan2(Math.sin(a.h - o.h), Math.cos(a.h - o.h)) * k; };
    for (const m of g.mobs) { const a = this.aims.get(m.id); if (a) to(m, a); } for (const b of g.boats) { const a = this.aims.get(-b.id); if (a && b !== g.me.boat) to(b, a); }
    for (const p of this.folk.values()) { const x = p.x, z = p.z; p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.z += (p.tz - p.z) * k; p.step += Math.hypot(p.x - x, p.z - z); }
    if (!inSight()) return; const a = out.asks, m = g.me; if (a) { const at = this.at(g), d = this.dir; if (a.dig !== undefined) this.ask({ k: 'dig', at, d, i: a.dig }); if (a.hit !== undefined) this.ask({ k: 'hit', at, d, m: a.hit }); if (a.boat !== undefined) this.ask({ k: 'lift', at, b: a.boat }); if (a.fell) this.ask({ k: 'fell', n: a.fell }); }
    if (g.phase === 'play' && this.wakes && now - this.poseAt >= SEND_MS) { this.poseAt = now; this.link.send(0, packPose({ x: m.x, y: m.y, z: m.z, yaw: m.yaw % (Math.PI * 2), pitch: m.pitch, fly: m.fly, ground: m.ground, boat: !!m.boat, h: (m.boat?.h ?? 0) % (Math.PI * 2), slot: g.slot }), [this.owner]); }
  }
  /** Where one looks, kept with every picture for the wishes. */
  dir: [number, number, number] = [0, 0, -1];
  private at(g: Game): At { const m = g.me; return [m.x, m.y, m.z, m.yaw % (Math.PI * 2), m.pitch, g.slot].map((v) => Math.round(v * 1000) / 1000) as At; }
  use(d: [number, number, number], first: boolean) { const g = this.g; if (g && this.phase === 'play' && !this.still) this.ask({ k: 'use', at: this.at(g), d, f: first ? 1 : 0 }); }
  shift(a: Place, b: Place, n: number) { this.ask({ k: 'shift', a, b, n }); }
  send(a: Place) { this.ask({ k: 'send', a }); }
  takeAll() { this.ask({ k: 'all' }); }
  throwOut(a: Place, n: number) { const g = this.g; if (g) this.ask({ k: 'throw', at: this.at(g), a, n }); }
  make(r: string) { this.ask({ k: 'make', r }); }
  pick(slot: number, c: number) { if (slot >= 0 && slot < SLOTS) this.ask({ k: 'pick', s: slot, c: c || AIR }); }
  wake() { this.ask({ k: 'wake' }); }
  shut() { this.ask({ k: 'shut' }); }
  private over(phase: VisitPhase, why = '') { if (['gone', 'full', 'no', 'out', 'lost', 'error'].includes(this.phase)) return; this.phase = phase; this.error = why; clearInterval(this.beat); clearTimeout(this.later); this.room?.close(); this.link?.close(); this.onChange(); }
  close() { this.over('gone'); }
}
export type Together = IsleHost | IsleVisit;
