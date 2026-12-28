// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The two decks of the DJ app, computed sample by sample: speed, a hand on the record, loops, jumps, and one deck
 * that follows the beat of the other. Plain numbers with no browser parts, so that a test can run it; in the app it runs
 * in the browser's own sound thread (deck.worklet.ts), where nothing the window does can make it stumble.
 */

/** Where the beats of a track lie: the time of one first beat (of a bar) in seconds, and how many come in a minute. */
export interface Grid { bpm: number; first: number }
export interface Pcm { left: Int16Array; right?: Int16Array; /** Samples a second: always those of the sound thread. */ rate: number }
/** Work of the decks that belongs to the beat: a gate that opens and closes, and a coarser sound. 0 to 1, 0 is off. */
export interface Chop { gate: number; /** Beats of one opening and closing. */ beats: number; crush: number }

export type Order =
  | { do: 'load'; pcm: Pcm; grid: Grid | null; gain: number }
  | { do: 'grid'; grid: Grid | null }
  | { do: 'play'; on: boolean; /** Seconds until it stands still, like a record whose motor was switched off. */ brake?: number }
  | { do: 'seek'; to: number; /** Keep the place within the beat, so that a jump does not leave the rhythm. */ inBeat?: boolean }
  | { do: 'tempo'; rate: number }
  | { do: 'key'; keep: boolean }
  | { do: 'bend'; by: number }
  | { do: 'loop'; from: number; to: number } | { do: 'loop'; from?: undefined }
  | { do: 'touch'; on: boolean } | { do: 'drag'; by: number }
  | { do: 'reverse'; on: boolean }
  | { do: 'sync'; on: boolean }
  | { do: 'chop'; chop: Chop };

/** What the window is told, some dozen times a second. Places are in seconds of the track. */
export interface Told { at: number; speed: number; /** The tempo in force: with Sync it is the other deck's. */ rate: number; playing: boolean; loop: boolean; /** Raised by one when the track ran to its end. */ ends: number }

const FADE = 220;
const mod = (x: number, n: number) => x - Math.floor(x / n) * n;

export class Deck {
  private l: Int16Array = new Int16Array(0);
  private r: Int16Array = this.l;
  private len = 0;
  grid: Grid | null = null;
  gain = 1;
  /** The place in the track, in samples. */
  pos = 0;
  playing = false;
  /** The tempo that was set, 1 is the track's own. */
  rate = 1;
  sync = false;
  ends = 0;
  private keep = true;
  private bend = 0;
  private from = 0;
  private to = 0;
  looping = false;
  private touch = false;
  private hand = 0;
  private back = false;
  private brake = 0;
  /** The speed at this very moment: 0 stands still, -1 runs backwards. */
  speed = 0;
  /** Loudness of the deck's own switch, so that a start or a stop does not click. */
  private open = 0;
  // After a jump the old place is heard on for a few milliseconds, getting quieter.
  private ghost = 0;
  private ghostAt = 0;
  private ghostSpeed = 0;
  // Keeping the key: short pieces of the track at its own speed, laid over each other.
  private grain = 0;
  private hop: number;
  private a = 0;
  private b = 0;
  private stretching = false;
  chop: Chop = { gate: 0, beats: 0.5, crush: 0 };
  private held = 0; private heldL = 0; private heldR = 0; private gateNow = 1;

  constructor(readonly sr: number) { this.hop = Math.round(sr * 0.032); }

  get loaded() { return this.len > 0; }
  get scratching() { return this.touch; }
  /** Samples of one beat of the track. */
  get beat() { return this.grid ? (60 / this.grid.bpm) * this.sr : 0; }
  /** How far into the beat it is, 0 to 1. */
  get phase() { const b = this.beat; return b ? mod(this.pos - this.grid!.first * this.sr, b) / b : 0; }

  order(o: Order, other: Deck): void {
    switch (o.do) {
      case 'load':
        this.l = o.pcm.left; this.r = o.pcm.right ?? o.pcm.left; this.len = this.l.length; this.grid = o.grid; this.gain = o.gain;
        this.pos = 0; this.playing = false; this.speed = 0; this.open = 0; this.ghost = 0; this.looping = false; this.touch = false; this.back = false; this.stretching = false; this.rate = 1;
        break;
      case 'grid': this.grid = o.grid; break;
      case 'play':
        if (o.on && this.len) {
          if (this.pos >= this.len - 1) this.jump(0);
          this.playing = true; this.brake = 0;
          if (this.sync) this.meet(other);
        } else if (!o.on) { this.playing = false; this.brake = o.brake ? 1 / (o.brake * this.sr) : 0; }
        break;
      case 'seek': {
        let to = o.to * this.sr;
        if (o.inBeat && this.playing && this.beat) to += (this.phase > 0.5 ? this.phase - 1 : this.phase) * this.beat;
        this.jump(to);
        // Out of the loop means the loop is over.
        if (this.looping && (this.pos < this.from || this.pos >= this.to)) this.looping = false;
        break;
      }
      case 'tempo': this.rate = Math.max(0.25, Math.min(4, o.rate)); break;
      case 'key': this.keep = o.keep; break;
      case 'bend': this.bend = Math.max(-0.2, Math.min(0.2, o.by)); break;
      case 'loop':
        if (o.from === undefined) { this.looping = false; break; }
        this.from = Math.max(0, o.from * this.sr); this.to = Math.min(this.len, o.to * this.sr);
        this.looping = this.to - this.from >= 64;
        if (this.looping && this.pos >= this.to) this.jump(this.from + mod(this.pos - this.from, this.to - this.from));
        break;
      case 'touch': this.touch = o.on && this.len > 0; this.hand = this.pos; break;
      case 'drag': if (this.touch) this.hand = Math.max(0, Math.min(this.len - 1, this.hand + o.by * this.sr)); break;
      case 'reverse': this.back = o.on; break;
      case 'sync': this.sync = o.on; if (o.on && this.playing && !this.touch) this.meet(other); break;
      case 'chop': this.chop = o.chop; break;
    }
  }

  /** The tempo that is in force: with Sync the one that makes the beats of both decks equally fast. */
  tempo(other: Deck): number {
    if (!this.sync || !this.grid || !other.grid) return this.rate;
    const want = other.grid.bpm * other.rate;
    let r = want / this.grid.bpm;
    // A track of 87 and one of 174 beats go together: every second beat meets.
    while (r > Math.SQRT2) r /= 2;
    while (r < Math.SQRT1_2) r *= 2;
    return r;
  }
  /** How far this deck is off the other's beat, in beats, -0.5 to 0.5. */
  off(other: Deck): number {
    if (!this.grid || !other.grid) return 0;
    const mine = this.grid.bpm * this.tempo(other), theirs = other.grid.bpm * other.rate;
    // With one deck at double time, only a beat that both have can be compared: that of the slower one.
    const k = Math.round(Math.log2(mine / theirs));
    const p = (d: Deck, n: number) => mod((d.pos - d.grid!.first * d.sr) / d.beat, n) / n;
    const x = p(other, k < 0 ? 2 ** -k : 1) - p(this, k > 0 ? 2 ** k : 1);
    return (x - Math.round(x)) * (k > 0 ? 2 ** k : 1);
  }
  /** Onto the other's beat at once, by the shorter way. */
  private meet(other: Deck) {
    if (!other.playing || !this.grid || !other.grid) return;
    const to = this.pos + this.off(other) * this.beat;
    this.jump(to < 0 ? to + this.beat : to);
  }
  private jump(to: number) {
    if (this.open > 0.01) { this.ghost = FADE; this.ghostAt = this.stretching ? this.b + this.grain : this.pos; this.ghostSpeed = this.stretching ? 1 : this.speed; }
    this.pos = Math.max(0, Math.min(this.len - 1, to)); this.stretching = false;
  }

  private read(d: Int16Array, p: number): number {
    const i = Math.floor(p), f = p - i;
    if (i < 1 || i + 2 >= this.len) return i >= 0 && i < this.len ? d[i] / 32768 : 0;
    const a = d[i - 1], b = d[i], c = d[i + 1], e = d[i + 2];
    // A curve through four samples: at another speed a straight line would dull the high notes.
    const k = 0.5 * (c - a), m = a - 2.5 * b + 2 * c - 0.5 * e, n = 0.5 * (e - a) + 1.5 * (b - c);
    return (((n * f + m) * f + k) * f + b) / 32768;
  }
  /** The start of the next piece near `want`, where it goes on most like `like` does. */
  private fit(like: number, want: number): number {
    const span = Math.round(this.sr * 0.007), n = Math.round(this.sr * 0.01), d = this.l;
    const A = Math.floor(like), B = Math.floor(want);
    if (A < 0 || A + n >= this.len || B - span < 0 || B + span + n >= this.len) return want;
    let best = -Infinity, at = 0;
    const score = (s: number, step: number) => { let x = 0, e = 1; for (let i = 0; i < n; i += step) { const u = d[A + i], v = d[B + s + i]; x += u * v; e += v * v; } return x / Math.sqrt(e); };
    for (let s = -span; s <= span; s += 6) { const x = score(s, 8); if (x > best) { best = x; at = s; } }
    const mid = at;
    for (let s = mid - 5; s <= mid + 5; s++) { const x = score(s, 5); if (x > best) { best = x; at = s; } }
    return B + at;
  }

  /** Adds `n` samples to `L` and `R`. */
  run(L: Float32Array, R: Float32Array, n: number, other: Deck): void {
    if (!this.len) return;
    let tempo = this.tempo(other);
    // Drifting apart is made good so slowly that nobody hears it.
    const tiny = this.looping && this.to - this.from < this.beat * 0.99;
    if (this.sync && !tiny && this.playing && other.playing && !this.touch && !other.touch && !this.back && !other.back) tempo *= 1 + Math.max(-0.03, Math.min(0.03, this.off(other) * 0.4));
    const goal = this.touch ? 0 : this.playing ? tempo * (1 + this.bend) * (this.back ? -1 : 1) : 0;
    const soft = 1 - Math.exp(-1 / (this.sr * 0.004)), hand = 1 - Math.exp(-1 / (this.sr * 0.006)), gap = 1 / (this.sr * 0.004);
    const stretch = this.keep && this.playing && !this.touch && !this.back && !this.brake && Math.abs(goal - 1) > 0.0005 && Math.abs(this.speed - goal) < 0.05;
    if (stretch !== this.stretching) {
      if (this.open > 0.01 && this.stretching) { this.ghost = FADE; this.ghostAt = this.b + this.grain; this.ghostSpeed = 1; }
      this.stretching = stretch;
      if (stretch) { this.grain = 0; this.a = this.b = this.pos; }
    }
    const { gate, beats, crush } = this.chop, beat = this.beat || this.sr / 2, step = crush ? Math.round(1 + crush * crush * 28) : 1, bits = 2 ** (15 - crush * 10);
    for (let i = 0; i < n; i++) {
      if (this.touch) {
        // The record follows the hand, a few milliseconds behind it.
        const want = (this.hand - this.pos) / (this.sr * 0.012);
        this.speed += (Math.max(-12, Math.min(12, want)) - this.speed) * hand;
      } else if (this.brake) { this.speed -= Math.sign(this.speed) * this.brake; if (Math.abs(this.speed) <= this.brake) { this.speed = 0; this.brake = 0; } }
      else this.speed += (goal - this.speed) * soft;
      const on = this.touch || this.playing || this.brake > 0;
      this.open = on ? Math.min(1, this.open + gap) : Math.max(0, this.open - gap);
      if (!this.open) { if (!on) this.speed = 0; if (this.ghost) this.ghost--; continue; }

      let x: number, y: number;
      if (this.stretching) {
        // Two pieces at a time: one fades out while the next, a little further on, fades in.
        if (this.grain >= this.hop) { this.grain = 0; const like = this.b + this.hop; this.a = like; this.b = this.fit(like, this.pos); }
        const w = 0.5 - 0.5 * Math.cos((Math.PI * this.grain) / this.hop), pa = this.a + this.grain, pb = this.b + this.grain;
        x = this.read(this.l, pa) * (1 - w) + this.read(this.l, pb) * w; y = this.read(this.r, pa) * (1 - w) + this.read(this.r, pb) * w;
        this.grain++;
      } else { x = this.read(this.l, this.pos); y = this.read(this.r, this.pos); }
      if (this.ghost) {
        const w = this.ghost / FADE; this.ghost--;
        x = x * (1 - w) + this.read(this.l, this.ghostAt) * w; y = y * (1 - w) + this.read(this.r, this.ghostAt) * w;
        this.ghostAt += this.ghostSpeed;
      }
      this.pos += this.speed;
      if (this.looping && !this.touch && (this.speed >= 0 ? this.pos >= this.to : this.pos < this.from)) this.jump(this.pos + (this.speed >= 0 ? this.from - this.to : this.to - this.from));
      if (this.pos >= this.len - 1 || this.pos < 0) {
        this.pos = Math.max(0, Math.min(this.len - 1, this.pos));
        if (!this.touch && this.playing) { this.playing = false; this.speed = 0; if (this.pos > 0) this.ends++; }
      }

      if (crush) {
        if (++this.held >= step) { this.held = 0; this.heldL = Math.round(x * bits) / bits; this.heldR = Math.round(y * bits) / bits; }
        x = this.heldL; y = this.heldR;
      }
      const shut = gate && mod((this.pos - (this.grid?.first ?? 0) * this.sr) / beat, beats) >= beats / 2 ? 1 - gate : 1;
      this.gateNow += (shut - this.gateNow) * soft;
      const g = this.open * this.gain * this.gateNow;
      L[i] += x * g; R[i] += y * g;
    }
  }
  told(other: Deck): Told { return { at: this.pos / this.sr, speed: this.speed, rate: this.tempo(other), playing: this.playing, loop: this.looping, ends: this.ends }; }
}
