// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { config } from './config.js';
import { isNew, isOwn } from './newcomer.js';
import { getJson, giveBack, setJson, take } from './shared.js';

/**
 * The counts of the lines this server opens for people (SSH, Mail, VPN, Tester and its kinds, DB), the same over all
 * API nodes. Only how many sockets are open right now is counted by each node for itself, beside the sockets.
 */
const MIN = 60_000, DAY = 24 * 3_600_000;
export interface LineLimits { minute: number; day: number; /** Different places a day. */ places: number }

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const quarter = (l: LineLimits): LineLimits => ({ minute: Math.ceil(l.minute / 4), day: Math.ceil(l.day / 4), places: Math.ceil(l.places / 4) });

const today = () => Math.floor(Date.now() / DAY);

/**
 * Takes a place in every count a new line needs. Null: taken. Else the word for what is used up; what was taken
 * before it is given back. `name` begins every count, so that two kinds of line share none; `allPerDay` is for the
 * whole kind together.
 */
export async function takeLine(name: string, who: [string, LineLimits][], to: string, allPerDay?: number): Promise<'busy' | 'day' | 'places' | null> {
  const took: string[] = [];
  const back = async (why: 'busy' | 'day' | 'places') => { await Promise.all(took.map((k) => giveBack(k).catch(() => {}))); return why; };
  // Accounts made here cost nobody anything (newcomer.ts): all of them share one count, and a new one has a quarter of
  // what others have. Only its own entry is made smaller, never that of an address, a target or the whole kind.
  const account = who.find(([k]) => UUID.test(k))?.[0];
  const own = !!account && (await isOwn(account)), fresh = own && (await isNew(account!));
  if (own) {
    if (!(await take(`${name}-own`, config.own.linesPerDay, DAY))) return back('busy');
    took.push(`${name}-own`);
  }
  for (const [k, full] of who) {
    const max = fresh && k === account ? quarter(full) : full;
    // The different places first: a refusal there must not use up the day's lines. While the shared store does not
    // answer they are not looked at; the numbers below go on, in this node's memory. So somebody who repairs this
    // server through its own SSH client still gets in.
    const key = `${name}-places:${k}:${today()}`, seen = await getJson<string[]>(key).then((l) => l ?? [], () => null);
    if (seen && !seen.includes(to)) { if (seen.length >= max.places) return back('places'); await setJson(key, [...seen, to], DAY).catch(() => {}); }
    if (!(await take(`${name}-m:${k}`, max.minute, MIN))) return back('busy');
    took.push(`${name}-m:${k}`);
    if (!(await take(`${name}-d:${k}`, max.day, DAY))) return back('day');
    took.push(`${name}-d:${k}`);
  }
  if (allPerDay !== undefined && !(await take(`${name}-all`, allPerDay, DAY))) return back('busy');
  return null;
}

/** Bytes of a day's budget are taken in pieces of this size, not with every frame. */
const PIECE = 1024 * 1024;
/**
 * Bytes a day out of one budget. `spend` answers at once: it uses what was taken before and takes the next piece
 * meanwhile, so what passes beyond the budget is no more than what arrives within one question to the shared store.
 */
export class Budget {
  private left = 0;
  private asking = false;
  private over = false;
  private closed = false;
  private piece: number;
  constructor(private key: string, private max: number) { this.piece = Math.max(1, Math.min(PIECE, Math.floor(max / 20))); }
  /** Takes the first piece. False: the day's budget is used up. */
  async open(): Promise<boolean> { await this.more(); return !this.over; }
  spend(n: number): boolean {
    this.left -= n;
    if (this.left < this.piece / 2 && !this.asking && !this.over) void this.more();
    return !this.over;
  }
  private async more(): Promise<void> {
    this.asking = true;
    const n = this.piece + Math.max(0, -this.left);
    // Counted in this node's memory while the shared store does not answer (shared.ts), so this never fails.
    if (await take(this.key, this.max, DAY, n)) { this.left += n; if (this.closed) this.close(); } else this.over = true;
    this.asking = false;
  }
  /** The line has ended: what was taken and not used goes back. */
  close(): void {
    this.closed = true;
    if (this.asking || this.left <= 0) return;
    const n = Math.floor(this.left);
    this.left = 0;
    if (n > 0) void giveBack(this.key, n).catch(() => {});
  }
}
