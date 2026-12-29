// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Talk: two people who meet in the village write to each other, text only, where at least one of them has no account or
 * shows no name. (Two with names use the ordinary chat.) One asks, the other agrees first, and the talk is gone when one
 * of them leaves: nothing of it is kept, on the devices or on a server.
 *
 * The lines go through the village's room on the call server, to that one person alone, encrypted: both make a new key pair
 * for each talk, and from the two come two keys, one for each direction. The keys cannot be read out of the browser and are gone
 * with the talk. We say only that a talk is not saved, not that it is sealed like a chat: the two do not check each
 * other's keys.
 *
 * What the receiver keeps to, whatever the other side sends (agreed with the audit):
 * - An ask counts only from a figure that stands near on the same planet, one at a time, five in an hour from
 *   all together, and none while an app is open, the page is hidden, the app is locked, a call runs or talks are off.
 * - The one who asks sees the same in all these cases: no answer.
 * - A packet is measured before it is opened, a line has 500 characters at most, and every number is used once.
 */
export const LINE_MAX = 500, ASKS_AN_HOUR = 5, ASK_MS = 30_000, NEAR_M = 4, RAW_MAX = 2400, LINES_KEPT = 200, LINES_IN_10S = 12;
const HOUR = 3_600_000, PUB = 65;

/** A line as it is shown: text alone, without the characters that steer a terminal or turn the direction of writing. */
export const clean = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/gu, '').replace(/\n{3,}/g, '\n\n').trim();

export interface Line { mine: boolean; text: string; at: number }
export interface Talking { id: string; name: string; lines: Line[]; /** Why nothing more can be written. */ over?: 'left' | 'ended' }
export interface TalkState {
  /** Somebody asks me. */
  ask: { id: string; name: string } | null;
  /** I asked somebody. `none`: no answer came. */
  asked: { id: string; name: string; none?: true } | null;
  talk: Talking | null;
}
export interface TalkWorld {
  /** My own id in the room, '' while I am in none. */
  me(): string;
  /** Sends to that one person. */
  send(to: string, raw: Uint8Array): void;
  /** That figure stands near me, on the same planet, by its own places. */
  near(id: string): boolean;
  /** May somebody ask me now? */
  open(): boolean;
  changed(s: TalkState): void;
  now?(): number;
}
type Wire = { t: 'ask' | 'yes'; i: string; k: string } | { t: 'off' | 'bye'; i: string } | { t: 'm'; i: string; n: number; c: string };
const text = new TextEncoder(), plain = new TextDecoder('utf-8', { fatal: true });
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Reads what arrived; null for anything that is not exactly one of the five kinds. */
export function readWire(raw: Uint8Array): Wire | null {
  if (!(raw instanceof Uint8Array) || raw.length > RAW_MAX || raw.length < 10) return null;
  let o: Record<string, unknown>;
  try { o = JSON.parse(plain.decode(raw)); } catch { return null; }
  if (!o || typeof o !== 'object' || typeof o.i !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(o.i)) return null;
  if ((o.t === 'ask' || o.t === 'yes') && typeof o.k === 'string' && /^[A-Za-z0-9+/]{87}=$/.test(o.k)) return { t: o.t, i: o.i, k: o.k };
  if (o.t === 'off' || o.t === 'bye') return { t: o.t, i: o.i };
  if (o.t === 'm' && Number.isInteger(o.n) && (o.n as number) > 0 && (o.n as number) < 1e6 && typeof o.c === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(o.c)) return { t: 'm', i: o.i, n: o.n as number, c: o.c };
  return null;
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const pair = () => crypto.subtle.generateKey(CURVE, false, ['deriveBits']) as Promise<CryptoKeyPair>;
const shown = async (k: CryptoKeyPair) => b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)));
/** The two keys of a talk, for me and for the other. Both public keys, both ids and the direction are part of each. */
export async function talkKeys(mine: CryptoKeyPair, myPub: string, theirPub: string, me: string, them: string, i: string): Promise<{ out: CryptoKey; in: CryptoKey }> {
  const raw = un64(theirPub); if (raw.length !== PUB) throw new Error('key');
  const theirs = await crypto.subtle.importKey('raw', raw, CURVE, false, []);
  const base = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256), 'HKDF', false, ['deriveKey']);
  const key = (from: string, fromPub: string, to: string, toPub: string, use: KeyUsage) => crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: text.encode(i), info: text.encode(JSON.stringify(['gatecape-village-talk 1', from, fromPub, to, toPub])) }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
  return { out: await key(me, myPub, them, theirPub, 'encrypt'), in: await key(them, theirPub, me, myPub, 'decrypt') };
}
const nonce = (n: number) => { const v = new Uint8Array(12); new DataView(v.buffer).setUint32(8, n); return v; };

export class Talks {
  private state: TalkState = { ask: null, asked: null, talk: null };
  /** The ask on show, or mine that waits, or the talk that goes on. */
  private asking: { id: string; i: string; k: string } | null = null;
  private waiting: { id: string; i: string; pair: CryptoKeyPair; pub: string } | null = null;
  private on: { id: string; i: string; out: CryptoKey; in: CryptoKey; sent: number; got: number } | null = null;
  private asks: number[] = []; private lines: number[] = [];
  private askEnds: ReturnType<typeof setTimeout> | undefined; private waitEnds: ReturnType<typeof setTimeout> | undefined;
  /** Opened one after the other, so that they stand in the order they were written. */
  private row: Promise<void> = Promise.resolve(); private sending: Promise<void> = Promise.resolve();
  private readonly blocked = new Set<string>();
  constructor(private readonly w: TalkWorld) {}

  private now() { return this.w.now?.() ?? Date.now(); }
  private set(s: Partial<TalkState>) { this.state = { ...this.state, ...s }; this.w.changed(this.state); }
  private tell(to: string, m: Wire) { this.w.send(to, text.encode(JSON.stringify(m))); }
  get(): TalkState { return this.state; }

  /** I press Talk over somebody. */
  async ask(id: string, name: string): Promise<void> {
    if (this.waiting || this.on || this.state.talk || !this.w.me() || this.blocked.has(id)) return;
    // Both pressed Talk at once: that is a yes.
    if (this.asking?.id === id) return this.answer(true);
    this.set({ asked: { id, name } });
    const p = await pair(), pub = await shown(p), i = b64(crypto.getRandomValues(new Uint8Array(12)));
    if (this.state.asked?.id !== id || this.waiting) return;
    this.waiting = { id, i, pair: p, pub }; this.tell(id, { t: 'ask', i, k: pub });
    clearTimeout(this.waitEnds); this.waitEnds = setTimeout(() => { if (this.waiting?.i !== i) return; this.tell(id, { t: 'off', i }); this.waiting = null; this.set({ asked: { id, name, none: true } }); }, ASK_MS);
  }
  /** I take my ask back, or read that no answer came. */
  drop(): void { clearTimeout(this.waitEnds); if (this.waiting) this.tell(this.waiting.id, { t: 'off', i: this.waiting.i }); this.waiting = null; if (this.state.asked) this.set({ asked: null }); }
  /** My answer to the ask on show. No is not told: the other sees that nobody answered. */
  async answer(yes: boolean): Promise<void> {
    const a = this.asking, name = this.state.ask?.name ?? '', me = this.w.me(); clearTimeout(this.askEnds); this.asking = null;
    if (!a || !yes || !me) { if (this.state.ask) this.set({ ask: null }); return; }
    this.drop();
    try {
      const p = await pair(), pub = await shown(p), k = await talkKeys(p, pub, a.k, me, a.id, a.i);
      if (this.on) return;
      this.on = { id: a.id, i: a.i, ...k, sent: 0, got: 0 }; this.lines = [];
      this.tell(a.id, { t: 'yes', i: a.i, k: pub }); this.set({ ask: null, talk: { id: a.id, name, lines: [] } });
    } catch { this.set({ ask: null }); }
  }
  /** Writes a line; false when there is nothing to write or nobody to write to. */
  say(line: string): boolean {
    const c = clean(line).slice(0, LINE_MAX), on = this.on; if (!c || !on) return false;
    const n = ++on.sent;
    this.sending = this.sending.then(async () => {
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(n), additionalData: text.encode(on.i) }, on.out, text.encode(c)));
      if (this.on === on) this.tell(on.id, { t: 'm', i: on.i, n, c: b64(sealed) });
    }).catch(() => {});
    this.add({ mine: true, text: c, at: this.now() });
    return true;
  }
  private add(l: Line) { const t = this.state.talk; if (t) this.set({ talk: { ...t, lines: [...t.lines, l].slice(-LINES_KEPT) } }); }
  /** I close the window: everything of the talk is gone. */
  end(): void { if (this.on) this.tell(this.on.id, { t: 'bye', i: this.on.i }); this.on = null; this.lines = []; if (this.state.talk) this.set({ talk: null }); }
  /** Nobody of that id is heard for the rest of this visit. */
  block(id: string): void { this.blocked.add(id); if (this.asking?.id === id) void this.answer(false); if (this.on?.id === id || this.state.talk?.id === id) this.end(); if (this.state.asked?.id === id) this.drop(); }
  /** Somebody left the room, or (no id) I did. What was said stays on the screen until the window is closed. */
  gone(id?: string): void {
    if (this.asking && (!id || this.asking.id === id)) void this.answer(false);
    if (this.state.asked && (!id || this.state.asked.id === id)) { clearTimeout(this.waitEnds); this.waiting = null; this.set({ asked: null }); }
    if (this.on && (!id || this.on.id === id)) { this.on = null; if (this.state.talk) this.set({ talk: { ...this.state.talk, over: 'left' } }); }
  }
  close(): void { this.drop(); void this.answer(false); this.end(); }

  /** A packet of the talk's own kind arrived. `from` and `name` are the server's word, not the packet's. */
  hear(from: string, name: string, raw: Uint8Array): void {
    if (this.blocked.has(from)) return;
    const m = readWire(raw); if (!m) return;
    if (m.t === 'ask') {
      if (this.asking || this.on || this.state.talk || !this.w.open() || !this.w.near(from)) return;
      const now = this.now(); this.asks = this.asks.filter((t) => now - t < HOUR);
      // Each is counted, also one that the same person repeats; whatever is over the number is dropped without a word.
      if (this.asks.length >= ASKS_AN_HOUR) return;
      // Both asked at once: that is a yes, and one of the two asks counts, the same on both sides.
      if (this.waiting?.id === from && this.w.me() > from) return;
      this.asks.push(now); this.asking = { id: from, i: m.i, k: m.k }; this.set({ ask: { id: from, name } });
      if (this.waiting?.id === from) { void this.answer(true); return; }
      clearTimeout(this.askEnds); this.askEnds = setTimeout(() => { if (this.asking?.i === m.i) void this.answer(false); }, ASK_MS);
    } else if (m.t === 'yes') {
      const w = this.waiting, who = this.state.asked, me = this.w.me(); if (!w || w.id !== from || w.i !== m.i || !who || !me || this.on) return;
      clearTimeout(this.waitEnds); this.waiting = null;
      this.row = this.row.then(async () => {
        const k = await talkKeys(w.pair, w.pub, m.k, me, from, m.i); if (this.on) return;
        this.on = { id: from, i: m.i, ...k, sent: 0, got: 0 }; this.lines = []; this.set({ asked: null, talk: { id: from, name: who.name, lines: [] } });
      }).catch(() => this.set({ asked: null }));
    } else if (m.t === 'off') {
      if (this.asking?.id === from && this.asking.i === m.i) void this.answer(false);
    } else if (m.t === 'bye') {
      if (this.on?.id === from && this.on.i === m.i) this.row = this.row.then(() => { if (this.on?.i !== m.i) return; this.on = null; if (this.state.talk) this.set({ talk: { ...this.state.talk, over: 'ended' } }); });
    } else if (m.t === 'm') {
      // Only the lines of the one I talk to are counted, or somebody else could use up their number. (While the keys are being made it is whom I asked.)
      if (from !== (this.on?.id ?? this.state.asked?.id)) return;
      const now = this.now(); this.lines = this.lines.filter((t) => now - t < 10_000); if (this.lines.length >= LINES_IN_10S) return; this.lines.push(now);
      this.row = this.row.then(async () => {
        const on = this.on; if (!on || on.id !== from || on.i !== m.i || m.n <= on.got) return;
        const got = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(m.n), additionalData: text.encode(on.i) }, on.in, un64(m.c));
        if (this.on !== on || m.n <= on.got) return; on.got = m.n;
        const line = plain.decode(got); if (line.length > LINE_MAX) return;
        const c = clean(line); if (c) this.add({ mine: false, text: c, at: this.now() });
      }).catch(() => { /* not from them, or changed on the way */ });
    }
  }
}
