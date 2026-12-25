// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { claimAudio } from '../audioSession';
import { Desk, click, hit, startNote, type Voice } from './sound';
import { MIC, PADS, TRACKS, addNote, clicksIn, eventsIn, lengthOf, played, setStep, stepTime, unwarp, warp, type Note, type Song } from './song';

/** How far ahead (seconds) notes are handed to the audio clock, and how often that is looked after (ms). */
const AHEAD = 0.13, EVERY = 25;
/** The audio sleeps again this long (ms) after the last sound: nothing of ours stays open while it is quiet. */
const IDLE = 8000;
const VOICES = 28, UNDO = 100;

interface Held { n: number; v: number; track: number; from: number; voice: Voice | null }

/**
 * The running machine: the tape in it, the keys that are down, playing and recording. The window (ui/Synth.tsx)
 * reads its fields and is told by `onChange` when something it shows has changed. Every change of the tape goes
 * through `apply`, so that Undo can take it back.
 */
export class Machine {
  playing = false; recording = false; /** The track the keys play. */ track = 0; octave = 0; hold = false;
  /** The pattern on the Drum page, and whether that page is open: then it is heard in every bar. */
  pat = 1; drumPage = false;
  onChange = () => {};
  /** Keys that are down or held, for the lights. */
  readonly held = new Map<number, Held>();
  /** When a pad was last hit, by performance.now(), for the lights. */
  readonly lit = new Array(PADS).fill(-1e9);
  private ctx: AudioContext | null = null; private desk: Desk | null = null;
  private master: [AnalyserNode, AnalyserNode] | null = null; private meters: AnalyserNode[] = [];
  private buf = new Float32Array(512);
  private voices = new Set<Voice>(); private hats: Voice | null = null;
  private timer: ReturnType<typeof setInterval> | null = null; private idle: ReturnType<typeof setTimeout> | null = null; private release: (() => void) | null = null;
  /** The audio time at which step `pos0` sounds, and up to which step everything is handed over. */
  private t0 = 0; private pos0 = 0; private next = 0; /** Where Play begins. */ start = 0;
  /** Notes just recorded, with the step they were played at: they are not played a second time in the same round. */
  private fresh = new Map<Note, number>(); private freshHits: { pad: number; w: number }[] = [];
  private past: Song[] = []; private ahead: Song[] = []; private lastKey = ''; private take = 0;

  constructor(public song: Song) {}

  // ---------- changes ----------
  /** `key`: changes with the same key in a row (one turn of a knob, one recording) are taken back together. */
  apply(s: Song, key = '') {
    if (s === this.song) return;
    if (!key || key !== this.lastKey) this.past = [...this.past.slice(1 - UNDO), this.song];
    this.lastKey = key; this.ahead = [];
    this.put({ ...s, at: Date.now() });
  }
  /** Ends a run of changes that are taken back together. */
  seal() { this.lastKey = ''; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.ahead.length > 0; }
  undo() { const s = this.past.pop(); if (s) { this.ahead.push(this.song); this.lastKey = ''; this.put({ ...s, name: this.song.name, at: Date.now() }); } }
  redo() { const s = this.ahead.pop(); if (s) { this.past.push(this.song); this.lastKey = ''; this.put({ ...s, name: this.song.name, at: Date.now() }); } }
  private put(s: Song) {
    const old = this.song;
    if (this.playing && this.ctx && (old.bpm !== s.bpm || old.swing !== s.swing)) { const t = this.timeAt(this.next); this.pos0 = this.next; this.t0 = t; }
    this.song = s;
    if (this.start >= lengthOf(s)) this.start = 0;
    this.desk?.set(s);
    this.onChange();
  }

  // ---------- the audio ----------
  private wake(): AudioContext {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
      this.desk = new Desk(c, this.song);
      const split = c.createChannelSplitter(2), an = () => { const a = c.createAnalyser(); a.fftSize = 512; a.minDecibels = -78; a.maxDecibels = -14; return a; };
      this.desk.end.connect(split); this.master = [an(), an()]; split.connect(this.master[0], 0); split.connect(this.master[1], 1);
      this.meters = this.desk.levels.map((l) => { const a = an(); l.connect(a); return a; });
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    this.release ??= claimAudio('playback');
    this.rest();
    return this.ctx;
  }
  /** Lets the audio sleep after a while, unless something is going on. */
  private rest() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (this.playing || this.held.size) return this.rest(); this.sleep(); }, IDLE);
  }
  private sleep() { if (this.idle) clearTimeout(this.idle); this.idle = null; this.release?.(); this.release = null; if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {}); }
  /** Quiet at once: the window closes, or the microphone listens. */
  hush() { this.stop(); this.letAll(); this.sleep(); }
  close() { this.hush(); this.onChange = () => {}; this.ctx?.close().catch(() => {}); this.ctx = null; this.desk = null; this.master = null; this.meters = []; }

  private keep(v: Voice | null) {
    if (!v) return;
    const now = this.ctx!.currentTime;
    for (const x of this.voices) if (x.over < now) this.voices.delete(x);
    // Too many at once would stutter on a phone: the oldest goes.
    if (this.voices.size >= VOICES) { const old = this.voices.values().next().value!; old.kill(now); this.voices.delete(old); }
    this.voices.add(v);
  }
  private note(track: number, n: number, v: number, t: number) {
    const s = this.song, tr = s.tracks[track], x = startNote(this.ctx!, this.desk!.ins[track], tr.slot, tr.p[tr.slot], n, v, t, s.mics[track]);
    this.keep(x); return x;
  }
  private drum(pad: number, t: number) {
    const d = this.song.drums;
    // A closed hat ends an open one, as the foot does.
    if (pad === 3 || pad === 4) { this.hats?.kill(t); this.hats = null; }
    const v = hit(this.ctx!, this.desk!.ins[TRACKS], d.kit, pad, d.pads[pad], t);
    if (pad === 4) this.hats = v;
    this.keep(v);
    const wait = (t - this.ctx!.currentTime) * 1000; this.lit[pad] = performance.now() + Math.max(0, wait);
  }

  // ---------- time ----------
  private posAt(t: number) { return this.pos0 + (t - this.t0) / stepTime(this.song); }
  private timeAt(w: number) { return this.t0 + (w - this.pos0) * stepTime(this.song); }
  /** What is heard now left the clock a moment ago. */
  private lag() { const c = this.ctx as AudioContext & { outputLatency?: number }; return Math.min(0.25, c?.outputLatency || c?.baseLatency || 0); }
  /** Steps since the tape began to run; below zero while counting in. */
  now(): number { return this.playing && this.ctx ? this.posAt(this.ctx.currentTime - this.lag()) : this.start; }
  /** Where on the tape that is. */
  place(): number { const L = lengthOf(this.song), w = this.now(); return w < 0 ? 0 : w % L; }
  /** Moves the tape to a step. */
  seek(at: number) {
    this.start = Math.max(0, Math.min(lengthOf(this.song) - 1, at));
    if (this.playing) { this.cut(); this.t0 = this.ctx!.currentTime + 0.05; this.pos0 = this.next = this.start; this.fresh.clear(); this.freshHits = []; }
    this.onChange();
  }

  play(record = false) {
    if (this.playing) return;
    const c = this.wake();
    this.playing = true; this.recording = record;
    if (record) this.take++;
    this.seal();
    // Recording from a standstill counts one bar in.
    this.pos0 = this.next = record ? this.start - 16 : this.start;
    this.t0 = c.currentTime + 0.08; this.fresh.clear(); this.freshHits = [];
    this.from = this.start;
    this.timer = setInterval(() => this.tick(), EVERY); this.tick();
    this.onChange();
  }
  /** Nothing of the tape sounds before this step (counting in). */
  private from = 0;
  record() {
    if (!this.playing) return this.play(true);
    this.recording = !this.recording;
    if (this.recording) { this.take++; this.seal(); for (const h of this.held.values()) h.from = this.now(); } else this.finish();
    this.onChange();
  }
  /** Keys still down when recording ends are written as far as they went. */
  private finish() { const now = this.now(); for (const h of this.held.values()) this.write(h, now); this.seal(); }
  stop() {
    if (!this.playing) return;
    if (this.recording) this.finish();
    this.playing = this.recording = false;
    if (this.timer) clearInterval(this.timer); this.timer = null;
    this.cut(); this.rest(); this.onChange();
  }
  /** Ends everything the tape plays; keys that are down go on. */
  private cut() { const keys = new Set([...this.held.values()].map((h) => h.voice)); for (const v of this.voices) if (!keys.has(v)) { v.kill(this.ctx!.currentTime); this.voices.delete(v); } }
  private tick() {
    const c = this.ctx; if (!c || c.state !== 'running') { if (c && this.next === this.pos0) this.t0 = c.currentTime + 0.08; return; }
    const s = this.song, step = stepTime(s), to = this.posAt(c.currentTime + AHEAD);
    // The page was held up: go on from now instead of playing all that was missed at once.
    if (this.next < this.posAt(c.currentTime) - 1) this.next = this.posAt(c.currentTime);
    if (to <= this.next) return;
    for (const e of eventsIn(s, Math.max(this.from, this.next), to, this.drumPage ? this.pat : undefined)) {
      const t = Math.max(c.currentTime, this.timeAt(e.w));
      if ('note' in e) { const f = this.fresh.get(e.note); if (f !== undefined) { if (Math.abs(e.w - f) < 2) continue; this.fresh.delete(e.note); } this.note(e.track, e.note.n, e.note.v, t)?.off(t + e.d * step); }
      else if ('pad' in e) { const i = this.freshHits.findIndex((x) => x.pad === e.pad && Math.abs(x.w - e.w) < 0.01); if (i >= 0) this.freshHits.splice(i, 1); else this.drum(e.pad, t); }
    }
    if (this.recording && s.click > 0) for (const e of clicksIn(this.next, to)) if ('click' in e) click(c, this.desk!.direct, e.click === 2, s.click, Math.max(c.currentTime, this.timeAt(e.w)));
    this.next = to;
  }

  // ---------- the keys ----------
  /** A key goes down. With HOLD, the same key again lets it go. */
  down(n: number, v = 0.8) {
    const h = this.held.get(n);
    if (h) { this.let(n); if (this.hold) return; }
    const c = this.wake();
    if (this.song.tracks[this.track].slot === MIC && !this.song.mics[this.track]) return;
    this.held.set(n, { n, v, track: this.track, from: this.now(), voice: this.note(this.track, n, v, c.currentTime + 0.002) });
    this.onChange();
  }
  up(n: number) { if (!this.hold) this.let(n); }
  private let(n: number) {
    const h = this.held.get(n); if (!h) return;
    this.held.delete(n);
    if (this.ctx) h.voice?.off(this.ctx.currentTime);
    if (this.recording) this.write(h, this.now());
    this.rest(); this.onChange();
  }
  letAll() { for (const n of [...this.held.keys()]) this.let(n); }
  setHold(on: boolean) { this.hold = on; if (!on) this.letAll(); this.onChange(); }
  private write(h: Held, to: number) {
    // Played a little before the first beat counts as on it.
    if (to <= this.from || h.from < this.from - 1.5) return;
    const from = Math.max(this.from, h.from), note = played(this.song, h.n, h.v, from, Math.max(to, from));
    this.fresh.set(note, from);
    this.apply(addNote(this.song, h.track, note), `take${this.take}`);
  }
  /** A pad is hit; while recording it is written into the pattern that is shown. */
  pad(pad: number) {
    const c = this.wake(); this.drum(pad, c.currentTime + 0.002);
    if (this.recording) {
      const w = this.now(); if (w < this.from - 0.7) return;
      const L = lengthOf(this.song), even = Math.round(unwarp(Math.max(0, w), this.song.swing));
      // Its step may still lie ahead of the clock: it has just been heard and is not played again there.
      this.freshHits = [...this.freshHits.filter((x) => w - x.w < 4), { pad, w: warp(even, this.song.swing) }];
      this.apply(setStep(this.song, this.pat, pad, (even % L) % 16, true), `take${this.take}`);
    }
  }

  // ---------- for the lights ----------
  private peak(a: AnalyserNode) { a.getFloatTimeDomainData(this.buf); let p = 0; for (const x of this.buf) p = Math.max(p, Math.abs(x)); return p; }
  get awake() { return this.ctx?.state === 'running'; }
  /** Loudness left and right, 0..1. */
  loud(): [number, number] { return this.master && this.awake ? [this.peak(this.master[0]), this.peak(this.master[1])] : [0, 0]; }
  loudOf(i: number): number { return this.meters[i] && this.awake ? this.peak(this.meters[i]) : 0; }
  /** The sound as it is now, for the screen. */
  scope(): Float32Array | null { if (!this.master || !this.awake) return null; this.master[0].getFloatTimeDomainData(this.buf); return this.buf; }
  spectrum(into: Uint8Array<ArrayBuffer>) { if (this.master && this.awake) this.master[0].getByteFrequencyData(into); else into.fill(0); }
}
