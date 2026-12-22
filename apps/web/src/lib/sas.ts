// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Short Authentication String for calls: four characters that everyone in a call sees and reads aloud.
 *
 * Why a commit-then-reveal exchange (as in ZRTP, RFC 6189 §4.4.1 and §7): four characters are under 20 bits. If the
 * code came straight from the MLS key, someone in the middle who runs two separate groups (one with each side) could
 * try group states offline until both codes match. Here every device first sends a hash commitment to a fresh
 * random value and reveals the value only after it holds a commitment from every other device of the round. The
 * code is HMAC(MLS exporter secret of the epoch, round, device list, all revealed values). An attacker must fix its
 * values before it learns the honest ones, so it gets one blind guess per round: 1 in 923,521.
 *
 * A device runs at most ONE unfinished round at a time and at most MAX_ROUNDS rounds per call. Without that, an
 * attacker could open many rounds at once with each side, learn every would-be code before revealing anything,
 * and complete only a pair that happens to match. With it, an attacker between two sides can line up about
 * 2 x MAX_ROUNDS pairs of codes in a call: roughly 20 in 923,521.
 *
 * What a matching code proves: the devices that compared it share the same MLS group state for this call (same
 * group, epoch, member keys), so the media key is not known to someone relaying between two separate groups.
 * What it does not prove: that no extra device was added to the same group (that device would show the same code;
 * the member list and Safety Number cover it), that a device is free of malware, or that the voice reading the
 * code is the person (the people on the call judge that).
 *
 * This file has no dependency on the app, so the protocol can be tested on its own.
 */
export type SasWire = { t: 'sas'; callId: string; round: string; epoch: number } & (
  | { s: 'start'; at: number; list: string[] }
  | { s: 'commit'; c: string }
  | { s: 'reveal'; r: string }
);

export interface SasView {
  /** alone: nobody to compare with yet. verifying: exchange running. ok: `code` is set. failed: no code. */
  status: 'alone' | 'verifying' | 'ok' | 'failed';
  code?: string;
  /** For `failed`: why, in words for the call screen. */
  reason?: string;
}

export interface SasEnv {
  /** This device, as `userId:deviceId` (the MLS credential). */
  me: string;
  callId: string;
  /** Sends to everyone in the conversation over MLS. */
  send(w: SasWire): Promise<void>;
  /** MLS exporter secret of the conversation's current epoch for this context. */
  secret(context: string): Uint8Array;
  epoch(): number;
  onChange(): void;
}

/** No look-alikes: no 0/O, 1/I/L. 31 symbols, so 31^4 = 923,521 codes. */
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROUND_TIMEOUT = 8000;
const ATTEMPTS = 3;
/** Rounds a device takes part in per call. See the header for the bound this gives. */
const MAX_ROUNDS = 10;
const MAX_DEVICES = 60;

const enc = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function commitment(round: string, id: string, r: Uint8Array): Promise<string> {
  const head = enc.encode(`capetown-sas-commit|${round}|${id}|`);
  const data = new Uint8Array(head.length + r.length);
  data.set(head);
  data.set(r, head.length);
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
}

interface Round {
  id: string;
  epoch: number;
  at: number;
  list: string[];
  key: string;
  myR: Uint8Array;
  commits: Map<string, string>;
  reveals: Map<string, string>;
  early: Map<string, string>;
  revealed: boolean;
  seen: number;
  code?: string;
  dead?: boolean;
}

export class Sas {
  private rounds = new Map<string, Round>();
  private participants: string[] = [];
  private attempts = new Map<string, number>();
  private total = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(private env: SasEnv) {}

  /** The devices currently in the call (this one included). */
  setParticipants(ids: string[]) {
    const list = [...new Set([...ids, this.env.me])].sort();
    if (list.join() === this.participants.join()) return;
    this.participants = list;
    this.plan();
  }

  /** Call when the conversation's MLS epoch changed: the old code no longer describes the key in use. */
  epochChanged() {
    this.plan();
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }

  private keyNow(): string {
    return `${this.env.epoch()}|${this.participants.join()}`;
  }

  /** The round on screen: the newest one for exactly the devices and epoch of the call as this device sees it. */
  private current(): Round | undefined {
    const key = this.keyNow();
    let best: Round | undefined;
    for (const r of this.rounds.values()) {
      if (r.key !== key || r.dead) continue;
      if (!best || r.at > best.at || (r.at === best.at && r.id < best.id)) best = r;
    }
    return best;
  }

  view(): SasView {
    if (this.participants.length < 2) return { status: 'alone' };
    const r = this.current();
    if (r?.code) return { status: 'ok', code: r.code };
    if (r) return { status: 'verifying' };
    if (this.total >= MAX_ROUNDS) return { status: 'failed', reason: 'Too many attempts in this call.' };
    if ((this.attempts.get(this.keyNow()) ?? 0) >= ATTEMPTS) return { status: 'failed', reason: "No code: someone's app did not answer. It may be out of date." };
    return { status: 'verifying' };
  }

  /** Starts a round when none fits the call. Devices wait in order of their ids, so normally only one starts. */
  private plan() {
    clearTimeout(this.timer);
    if (this.closed) return;
    this.env.onChange();
    if (this.participants.length < 2 || this.participants.length > MAX_DEVICES) return;
    const cur = this.current();
    if (cur?.code) return;
    const key = this.keyNow();
    if (cur) {
      // A round is running: look again when it should have finished.
      this.timer = setTimeout(() => {
        if (!cur.code) cur.dead = true;
        this.plan();
      }, Math.max(0, cur.seen + ROUND_TIMEOUT - Date.now()) + 50);
      return;
    }
    if (this.total >= MAX_ROUNDS || (this.attempts.get(key) ?? 0) >= ATTEMPTS) return;
    const rank = this.participants.indexOf(this.env.me);
    this.timer = setTimeout(() => {
      if (this.closed || this.keyNow() !== key || this.current()) return this.plan();
      this.attempts.set(key, (this.attempts.get(key) ?? 0) + 1);
      const w: SasWire = { t: 'sas', callId: this.env.callId, round: b64(crypto.getRandomValues(new Uint8Array(16))), epoch: this.env.epoch(), s: 'start', at: Date.now(), list: this.participants };
      this.handle(this.env.me, w);
      this.env.send(w).catch(() => {});
    }, 300 + rank * 2500);
  }

  /** A message from `from` (the MLS-authenticated sender, `userId:deviceId`). Also used for this device's own. */
  handle(from: string, w: SasWire) {
    this.queue = this.queue.then(() => this.step(from, w)).catch((e) => console.warn('sas', e));
    return this.queue;
  }

  private async step(from: string, w: SasWire) {
    if (this.closed || w.callId !== this.env.callId || typeof w.round !== 'string' || w.round.length > 64) return;
    if (w.s === 'start') {
      if (this.rounds.has(w.round) || this.total >= MAX_ROUNDS || w.epoch !== this.env.epoch()) return;
      const list = w.list;
      if (!Array.isArray(list) || list.length < 2 || list.length > MAX_DEVICES || list.some((x) => typeof x !== 'string' || x.length > 100)) return;
      if ([...list].sort().join() !== list.join() || new Set(list).size !== list.length || !list.includes(this.env.me) || !list.includes(from)) return;
      // Only one unfinished round at a time. Of two, the lower id wins on every device, so two honest starts
      // sent at the same moment converge; the loser is dead for good and can never produce a code.
      const open = [...this.rounds.values()].find((x) => !x.dead && !x.code);
      if (open) {
        if (w.round >= open.id) return;
        open.dead = true;
      }
      this.total++;
      const r: Round = {
        id: w.round, epoch: w.epoch, at: typeof w.at === 'number' ? w.at : 0, list, key: `${w.epoch}|${list.join()}`,
        myR: crypto.getRandomValues(new Uint8Array(32)), commits: new Map(), reveals: new Map(), early: new Map(), revealed: false, seen: Date.now(),
      };
      this.rounds.set(r.id, r);
      // Every round ends: with a code in time, or dead.
      setTimeout(() => {
        if (r.code || r.dead) return;
        r.dead = true;
        if (!this.closed) this.plan();
      }, ROUND_TIMEOUT);
      const c = await commitment(r.id, this.env.me, r.myR);
      r.commits.set(this.env.me, c);
      this.env.send({ t: 'sas', callId: this.env.callId, round: r.id, epoch: r.epoch, s: 'commit', c }).catch(() => {});
      this.plan();
      return;
    }
    const r = this.rounds.get(w.round);
    if (!r || r.dead || r.code || !r.list.includes(from) || from === this.env.me) return;
    if (w.s === 'commit') {
      if (typeof w.c !== 'string' || w.c.length > 64 || r.commits.has(from)) return; // a commitment can never be replaced
      r.commits.set(from, w.c);
      const early = r.early.get(from);
      if (early) await this.acceptReveal(r, from, early);
    } else if (w.s === 'reveal') {
      if (typeof w.r !== 'string' || w.r.length > 64) return;
      if (!r.commits.has(from)) r.early.set(from, w.r);
      else await this.acceptReveal(r, from, w.r);
    }
    // Reveal my value only once every other device of the round is committed.
    if (!r.revealed && r.list.every((id) => r.commits.has(id))) {
      r.revealed = true;
      r.reveals.set(this.env.me, b64(r.myR));
      this.env.send({ t: 'sas', callId: this.env.callId, round: r.id, epoch: r.epoch, s: 'reveal', r: b64(r.myR) }).catch(() => {});
    }
    if (r.revealed && !r.code && r.list.every((id) => r.reveals.has(id))) await this.finish(r);
  }

  private async acceptReveal(r: Round, from: string, value: string) {
    if (r.reveals.has(from)) return;
    let raw: Uint8Array;
    try {
      raw = unb64(value);
    } catch {
      return;
    }
    if (raw.length !== 32 || (await commitment(r.id, from, raw)) !== r.commits.get(from)) {
      r.dead = true; // the value does not match what was committed
      this.plan();
      return;
    }
    r.reveals.set(from, value);
  }

  private async finish(r: Round) {
    if (this.env.epoch() !== r.epoch) {
      r.dead = true; // the key changed during the exchange: this code would describe the old one
      return this.plan();
    }
    const secret = this.env.secret(`${this.env.callId}|${r.id}`);
    const key = await crypto.subtle.importKey('raw', secret as Uint8Array<ArrayBuffer>, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const msg = enc.encode(JSON.stringify(['capetown-sas', this.env.callId, r.id, r.epoch, r.list, r.list.map((id) => r.reveals.get(id))]));
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    let n = 0n;
    for (const b of mac.subarray(0, 8)) n = (n << 8n) | BigInt(b);
    const size = BigInt(ALPHABET.length);
    n %= size ** 4n;
    let code = '';
    for (let i = 0; i < 4; i++) {
      code = ALPHABET[Number(n % size)] + code;
      n /= size;
    }
    r.code = code;
    this.plan();
  }
}
