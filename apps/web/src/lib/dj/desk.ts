// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { audioClaims, claimAudio, onAudioClaim } from '../audioSession';
import type { Picked } from '../files/device';
import type { Wave } from './analyse';
import { SECONDS_MAX, cleanMarks, first, none, type Choice, type Marks } from './choice';
import { OWN, SOUNDS } from './compose';
import deckUrl from './deck.worklet.ts?worker&url';
import type { Grid, Order, Pcm, Told } from './player';
import { readMarks, writeMarks } from './store';
import type { Done, Job } from './work';

/**
 * The DJ desk: two decks, a mixer with a crossfader, effects, pads and a recording of the mix. The decks run in the
 * browser's sound thread (player.ts); everything behind them is Web Audio. The window (ui/Dj.tsx) shows what stands
 * here and calls its functions.
 *
 *   deck > gain > low, mid, high > filter > effects > fader > crossfader > limiter > master > loudspeaker
 */
export type Side = 0 | 1;
export type Eq = 'low' | 'mid' | 'high';
export const FX = ['echo', 'room', 'flanger', 'gate', 'crush'] as const;
export type Fx = (typeof FX)[number];
export const FX_BEATS = [0.25, 0.5, 0.75, 1, 2];
export const LOOPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];

export interface Track { id: string; name: string; /** One of ours. */ own?: string; bytes?: Uint8Array<ArrayBuffer>; type?: string; seconds?: number; bpm?: number }
export interface DeckState {
  track: Track | null; busy: boolean; error: string | null;
  seconds: number; wave: Wave | null; grid: Grid | null; marks: Marks;
  playing: boolean; looping: boolean; loop: { from: number; to: number; beats: number } | null;
  /** The tempo that was set, 1 is the track's own. */ rate: number;
  sync: boolean; listen: boolean; reverse: boolean;
  gain: number; low: number; mid: number; high: number; filter: number; volume: number;
  fx: Record<Fx, boolean>; amount: number; beats: number;
}
const fresh = (): DeckState => ({ track: null, busy: false, error: null, seconds: 0, wave: null, grid: null, marks: none(), playing: false, looping: false, loop: null, rate: 1, sync: false, listen: false, reverse: false, gain: 0, low: 0, mid: 0, high: 0, filter: 0, volume: 1, fx: { echo: false, room: false, flanger: false, gate: false, crush: false }, amount: 0.5, beats: 0.5 });

interface Channel { gain: GainNode; low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode; lp: BiquadFilterNode; hp: BiquadFilterNode; dry: GainNode; echo: GainNode; delay: DelayNode; back: GainNode; room: GainNode; flange: GainNode; fader: GainNode; cross: GainNode; listen: GainNode; meter: AnalyserNode }

const IDLE: Told = { at: 0, speed: 0, rate: 1, playing: false, loop: false, ends: 0 };
const SOFT = 0.012;
/** A knob from -1 to 1 as decibels: all the way down the notes are gone. */
export const knobDb = (x: number) => (x >= 0 ? x * 9 : x <= -0.98 ? -60 : -34 * Math.abs(x) ** 1.6);
/** How loud each side is at a place of the crossfader, 0 to 1. */
export const crossGains = (x: number, sharp: boolean): [number, number] => (sharp ? [Math.min(1, (1 - x) * 12), Math.min(1, x * 12)] : [Math.min(1, Math.cos((x * Math.PI) / 2) * Math.SQRT2), Math.min(1, Math.sin((x * Math.PI) / 2) * Math.SQRT2)]);

function ask<T>(job: Job, move: Transferable[] = []): { done: Promise<T>; stop: () => void } {
  const w = new Worker(new URL('./work.ts', import.meta.url), { type: 'module' });
  let no: (e: Error) => void;
  return {
    done: new Promise<T>((yes, fail) => { no = fail; w.onmessage = (e) => { yes(e.data); w.terminate(); }; w.onerror = () => { fail(new Error('This track could not be read.')); w.terminate(); }; w.postMessage(job, move); }),
    stop: () => { w.terminate(); no(new Error('stopped')); },
  };
}
/** The fingerprint of a track, in the form the list of the other devices wants for an id. */
async function printOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** The most bytes of a file that does not tell its length. */
const UNKNOWN_MAX = 40_000_000;
/** How long a file plays, asked before it is unpacked: an hour of music would fill the memory of a phone. */
const lengthOf = (bytes: Uint8Array<ArrayBuffer>, type?: string) => new Promise<number | null>((done) => {
  const a = document.createElement('audio'), url = URL.createObjectURL(new Blob([bytes], type ? { type } : {}));
  const end = (x: number | null) => { clearTimeout(t); a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); URL.revokeObjectURL(url); done(x); };
  const t = setTimeout(() => end(null), 4000);
  a.preload = 'metadata'; a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? a.duration : null); a.onerror = () => end(null); a.src = url;
});

export const RECORD_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && RECORD_TYPES.some((t) => MediaRecorder.isTypeSupported(t));

export class Desk {
  readonly ctx: AudioContext;
  decks: [DeckState, DeckState] = [fresh(), fresh()];
  cross = 0.5;
  master = 0.8;
  set: Choice = first();
  /** The desk is at work and cannot be used yet, or cannot be used at all. */
  ready = false;
  failed: string | null = null;
  version = 0;
  /** A mix that goes over to the other deck by itself. */
  gliding: Side | null = null;
  recording: { since: number } | null = null;
  tracks: Track[] = [];
  private listeners = new Set<() => void>();
  private node: AudioWorkletNode | null = null;
  private ch: Channel[] = [];
  private sum!: GainNode; private limit!: DynamicsCompressorNode; private out!: GainNode; private plain!: GainNode; private cable!: GainNode; private cueBus!: GainNode;
  private told: [Told, Told] = [IDLE, IDLE];
  private toldAt = 0;
  private jobs: ({ stop: () => void } | null)[] = [null, null];
  private turn = [0, 0];
  private queue: { deck: Side; order: Order }[] = [];
  private release: (() => void) | null = null;
  private claiming = false;
  private offClaim: () => void;
  private pads: AudioBuffer[] | null = null;
  private sounding = new Map<number, AudioBufferSourceNode>();
  private held: [boolean, boolean] = [false, false];
  private glide: ReturnType<typeof setInterval> | null = null;
  private recorder: MediaRecorder | null = null;
  private closed = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private meterBuf = new Float32Array(512);

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    // A call, a recording or a voice message takes the sound: the decks stop, as a player would.
    this.offClaim = onAudioClaim(() => { if (!this.claiming && audioClaims() > (this.release ? 1 : 0)) for (const i of [0, 1] as Side[]) if (this.decks[i].playing) this.stop(i); });
    void this.start().catch((e) => { console.warn(e); this.failed = 'The sound of this browser could not be started.'; this.tell(); });
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  private tell() { this.version++; for (const f of this.listeners) f(); }
  private edit(i: Side, x: Partial<DeckState>) { Object.assign(this.decks[i], x); this.tell(); }
  private later(f: () => void, s: number) { const t = setTimeout(() => { this.timers.delete(t); if (!this.closed) f(); }, s * 1000); this.timers.add(t); }

  private async start() {
    const c = this.ctx;
    if (!c.audioWorklet) throw new Error('no worklet');
    this.build();
    await c.audioWorklet.addModule(deckUrl);
    if (this.closed) return;
    const n = (this.node = new AudioWorkletNode(c, 'dj-decks', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] }));
    n.port.onmessage = (e: MessageEvent<{ t: number; decks: [Told, Told] }>) => this.hear(e.data);
    n.onprocessorerror = () => { this.failed = 'The sound stopped. Close DJ and open it again.'; this.tell(); };
    n.connect(this.ch[0].gain, 0); n.connect(this.ch[1].gain, 1);
    for (const q of this.queue.splice(0)) this.order(q.deck, q.order);
    this.ready = true; this.tell();
  }

  private build() {
    const c = this.ctx, g = (v = 1) => { const x = c.createGain(); x.gain.value = v; return x; };
    const f = (type: BiquadFilterType, hz: number, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = hz; x.Q.value = q; return x; };
    this.sum = g(0.85); this.limit = c.createDynamicsCompressor(); this.out = g(this.master); this.plain = g(1); this.cable = g(0); this.cueBus = g(1);
    this.limit.threshold.value = -2; this.limit.knee.value = 1; this.limit.ratio.value = 20; this.limit.attack.value = 0.002; this.limit.release.value = 0.12;
    this.sum.connect(this.limit); this.limit.connect(this.out);
    this.out.connect(this.plain); this.plain.connect(c.destination);
    // By a splitter cable: the mix in one ear, the deck that is listened to beforehand in the other.
    const l = g(), r = g(), pair = c.createChannelMerger(2);
    for (const x of [l, r]) { x.channelCount = 1; x.channelCountMode = 'explicit'; }
    this.out.connect(l); this.cueBus.connect(r); l.connect(pair, 0, 0); r.connect(pair, 0, 1); pair.connect(this.cable); this.cable.connect(c.destination);
    // The sound of a room: noise that dies away.
    const n = Math.round(c.sampleRate * 2.2), hall = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: c.sampleRate });
    for (let k = 0; k < 2; k++) { const d = hall.getChannelData(k); let soft = 0; for (let i = 0; i < n; i++) { const t = i / n; soft += (Math.random() * 2 - 1 - soft) * (0.75 - 0.55 * t); d[i] = soft * (1 - t) ** 3.2; } }
    for (let i = 0; i < 2; i++) {
      const h: Channel = { gain: g(), low: f('lowshelf', 220), mid: f('peaking', 1000, 0.55), high: f('highshelf', 3600), lp: f('lowpass', 22000), hp: f('highpass', 10), dry: g(), echo: g(0), delay: c.createDelay(4), back: g(0), room: g(0), flange: g(0), fader: g(), cross: g(), listen: g(0), meter: c.createAnalyser() };
      h.gain.connect(h.low).connect(h.mid).connect(h.high).connect(h.lp).connect(h.hp).connect(h.dry).connect(h.fader).connect(h.cross).connect(this.sum);
      // The echo is fed from before `dry`, so that it can go on when the track itself is taken away.
      const thin = f('highpass', 180), dull = f('lowpass', 5200);
      h.hp.connect(h.echo).connect(h.delay).connect(thin).connect(dull); dull.connect(h.back).connect(h.delay); dull.connect(h.fader);
      const hallNode = c.createConvolver(); hallNode.buffer = hall; h.hp.connect(h.room).connect(hallNode).connect(h.fader);
      const comb = c.createDelay(0.05), turn = c.createOscillator(), deep = g(0.0022), again = g(0.6); comb.delayTime.value = 0.0034; turn.frequency.value = 0.18; turn.connect(deep).connect(comb.delayTime); turn.start();
      h.hp.connect(h.flange).connect(comb).connect(h.fader); comb.connect(again).connect(comb);
      h.dry.connect(h.listen).connect(this.cueBus);
      h.meter.fftSize = 512; h.fader.connect(h.meter);
      this.ch.push(h);
    }
    this.mix(); this.apply(0); this.apply(1);
  }
  private to(p: AudioParam, v: number, s = SOFT) { p.setTargetAtTime(v, this.ctx.currentTime, s); }

  /** The knobs of one side, as they stand in its state. */
  private apply(i: Side) {
    const d = this.decks[i], h = this.ch[i]; if (!h) return;
    this.to(h.gain.gain, 10 ** ((d.gain * 12) / 20));
    this.to(h.low.gain, knobDb(d.low)); this.to(h.mid.gain, knobDb(d.mid)); this.to(h.high.gain, knobDb(d.high));
    const x = Math.abs(d.filter) < 0.03 ? 0 : d.filter;
    this.to(h.lp.frequency, x < 0 ? 20000 * 2 ** (x * 8.2) : 22000, 0.02); this.to(h.hp.frequency, x > 0 ? 20 * 2 ** (x * 8.6) : 10, 0.02);
    this.to(h.lp.Q, x < 0 ? 0.7 + 5 * -x : 0.7); this.to(h.hp.Q, x > 0 ? 0.7 + 5 * x : 0.7);
    this.to(h.fader.gain, d.volume ** 1.7);
    this.to(h.listen.gain, d.listen ? 1 : 0);
    const a = d.amount;
    this.to(h.echo.gain, d.fx.echo ? 0.25 + a * 0.75 : 0); this.to(h.back.gain, d.fx.echo ? 0.25 + a * 0.55 : 0.5);
    this.to(h.room.gain, d.fx.room ? 0.15 + a * 0.85 : 0); this.to(h.flange.gain, d.fx.flanger ? 0.3 + a * 0.6 : 0);
    this.order(i, { do: 'chop', chop: { gate: d.fx.gate ? 0.5 + a / 2 : 0, beats: d.beats, crush: d.fx.crush ? 0.2 + a * 0.8 : 0 } });
    this.timing(i);
  }
  private timing(i: Side) { const b = 60 / (this.bpm(i) || 120); if (this.ch[i]) this.to(this.ch[i].delay.delayTime, Math.min(3.9, b * this.decks[i].beats), 0.03); }
  private mix() {
    const [a, b] = crossGains(this.cross, this.set.sharp);
    if (this.ch[1]) { this.to(this.ch[0].cross.gain, a, 0.006); this.to(this.ch[1].cross.gain, b, 0.006); this.to(this.out.gain, this.master ** 1.5); this.to(this.plain.gain, this.set.split ? 0 : 1); this.to(this.cable.gain, this.set.split ? 1 : 0); }
  }

  private order(deck: Side, order: Order, move: Transferable[] = []) {
    if (!this.node) { this.queue = order.do === 'chop' ? [...this.queue.filter((q) => q.deck !== deck || q.order.do !== 'chop'), { deck, order }] : [...this.queue, { deck, order }]; return; }
    this.node.port.postMessage({ deck, order }, move);
  }
  private hear(m: { t: number; decks: [Told, Told] }) {
    const was = this.told; this.told = m.decks; this.toldAt = m.t;
    let changed = false;
    for (const i of [0, 1] as Side[]) {
      const d = this.decks[i], n = m.decks[i];
      if (n.ends !== was[i].ends) { d.playing = false; changed = true; }
      if (d.loop && d.looping && !n.loop && was[i].loop) { d.looping = false; d.loop = null; changed = true; }
      if (Math.abs(n.rate - was[i].rate) > 1e-6) { this.timing(i); changed = true; }
    }
    if (changed) { this.claim(); this.tell(); }
  }
  private claim() {
    const on = this.decks[0].playing || this.decks[1].playing;
    if (on && !this.release) { this.claiming = true; try { this.release = claimAudio('playback'); } finally { this.claiming = false; } }
    else if (!on && this.release) { const r = this.release; this.release = null; r(); }
  }
  /** Browsers start sound only after a press, and an iPhone takes it away during a call. Called with every press in the window. */
  wake() { if (this.ctx.state !== 'running' && !this.closed) void this.ctx.resume().catch(() => {}); }

  // ---------- what the window asks many times a second ----------
  /** Where the needle is at this moment, in seconds. */
  at(i: Side): number {
    const n = this.told[i], d = this.decks[i], ahead = Math.max(0, Math.min(0.1, this.ctx.currentTime - this.toldAt));
    let x = n.at + (this.ctx.state === 'running' ? ahead * n.speed : 0);
    if (n.loop && d.loop && x >= d.loop.to) x -= d.loop.to - d.loop.from;
    return Math.max(0, Math.min(d.seconds, x));
  }
  /** The tempo in force: with Sync that of the other deck. */
  rate(i: Side): number { const d = this.decks[i]; return d.sync && this.ready ? this.told[i].rate : d.rate; }
  bpm(i: Side): number { const g = this.decks[i].grid; return g ? g.bpm * this.rate(i) : 0; }
  level(i: Side): number { const m = this.ch[i]?.meter; if (!m || !this.decks[i].track) return 0; m.getFloatTimeDomainData(this.meterBuf); let t = 0; for (const x of this.meterBuf) if (x > t) t = x; return Math.min(1, t); }

  // ---------- tracks ----------
  async own() {
    this.tracks = await Promise.all(OWN.map(async (o) => ({ id: await printOf(new TextEncoder().encode(`gatecape dj ${o.id}`)), name: o.name, own: o.id, bpm: o.bpm, seconds: (o.bars * 240) / o.bpm })));
    this.tell();
  }
  /** Files of the person go on top of the list. Gives those that are new or were there already. */
  async add(files: Picked[]): Promise<Track[]> {
    const out: Track[] = [];
    for (const f of files) {
      const id = await printOf(f.bytes), had = this.tracks.find((t) => t.id === id);
      out.push(had ?? { id, name: f.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 200) || 'Track', bytes: f.bytes, type: f.type });
    }
    const add = out.filter((t, k) => !this.tracks.includes(t) && out.findIndex((x) => x.id === t.id) === k);
    this.tracks = [...add, ...this.tracks]; this.tell();
    return out;
  }
  remove(t: Track) { this.tracks = this.tracks.filter((x) => x !== t); this.tell(); }

  async load(i: Side, t: Track): Promise<void> {
    if (this.decks[i].playing) return;
    const n = ++this.turn[i]; this.jobs[i]?.stop(); this.jobs[i] = null;
    const mine = () => !this.closed && this.turn[i] === n;
    this.edit(i, { busy: true, error: null });
    try {
      let job: ReturnType<typeof ask<Done>>;
      if (t.own) job = ask<Done>({ make: t.own, rate: this.ctx.sampleRate });
      else {
        const long = await lengthOf(t.bytes!, t.type); if (!mine()) return;
        // A recording often does not tell its length: a big one is refused before it is unpacked and fills the memory.
        if (long === null && t.bytes!.length > UNKNOWN_MAX) throw new Error('This file does not tell how long it is, and it is too big for a deck.');
        if (long !== null && long > SECONDS_MAX) throw new Error('This is longer than 15 minutes, more than a deck can hold.');
        let b: AudioBuffer;
        try { b = await this.ctx.decodeAudioData(t.bytes!.slice().buffer); } catch { throw new Error('This browser cannot play this file.'); }
        if (!mine()) return;
        if (b.duration > SECONDS_MAX + 1) throw new Error('This is longer than 15 minutes, more than a deck can hold.');
        if (b.length < 64) throw new Error('There is no sound in this file.');
        const left = b.getChannelData(0).slice(), right = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : undefined;
        job = ask<Done>({ left, right, rate: b.sampleRate }, [left.buffer, ...(right ? [right.buffer] : [])]);
      }
      this.jobs[i] = job;
      const got = await job.done, marks = await readMarks(t.id).catch(none);
      if (!mine()) return;
      this.jobs[i] = null;
      const grid = marks.grid ?? got.grid, d = this.decks[i];
      t.seconds = got.seconds; if (grid) t.bpm = grid.bpm;
      this.found.set(t.id, got.grid);
      const move = [got.pcm.left.buffer, ...(got.pcm.right ? [got.pcm.right.buffer] : [])] as Transferable[];
      this.order(i, { do: 'load', pcm: got.pcm as Pcm, grid, gain: got.gain }, move);
      this.told[i] = { ...IDLE, ends: this.told[i].ends };
      this.order(i, { do: 'key', keep: this.set.key }); if (d.reverse) this.order(i, { do: 'reverse', on: false });
      if (marks.cue) this.order(i, { do: 'seek', to: marks.cue });
      this.edit(i, { track: t, busy: false, seconds: got.seconds, wave: got.wave, grid, marks, playing: false, looping: false, loop: null, rate: 1, reverse: false });
      this.timing(i);
    } catch (e: any) { if (mine()) { this.jobs[i] = null; this.edit(i, { busy: false, error: e?.message ?? 'This track could not be opened.' }); } }
  }
  private found = new Map<string, Grid | null>();
  /** Another device of mine changed the marks of a track that lies on a deck. */
  async reread() {
    for (const i of [0, 1] as Side[]) {
      const t = this.decks[i].track; if (!t) continue;
      const m = await readMarks(t.id).catch(() => null);
      if (m && !this.closed && this.decks[i].track === t && JSON.stringify(m) !== JSON.stringify(cleanMarks(this.decks[i].marks))) { const grid = m.grid ?? this.found.get(t.id) ?? null; this.order(i, { do: 'grid', grid }); this.edit(i, { marks: m, grid }); }
    }
  }
  private mark(i: Side, x: Partial<Marks>) { const d = this.decks[i]; d.marks = { ...d.marks, ...x }; this.tell(); if (d.track) void writeMarks(d.track.id, d.marks).catch(() => {}); }

  // ---------- playing ----------
  play(i: Side) {
    const d = this.decks[i]; if (!d.track || !this.ready) return;
    this.wake(); this.held[i] = false;
    if (d.playing) return;
    this.order(i, { do: 'play', on: true }); d.playing = true; this.claim(); this.tell();
  }
  stop(i: Side, brake?: number) {
    this.held[i] = false;
    if (this.gliding !== null) this.endGlide();
    this.order(i, { do: 'play', on: false, brake }); this.decks[i].playing = false; this.claim(); this.tell();
  }
  toggle(i: Side) { if (this.held[i]) { this.held[i] = false; this.tell(); } else if (this.decks[i].playing) this.stop(i); else this.play(i); }
  /** The beat nearest to a place. */
  snap(i: Side, t: number): number { const g = this.decks[i].grid; if (!g || !this.set.snap) return t; const b = 60 / g.bpm, x = g.first + Math.round((t - g.first) / b) * b; return x < 0 ? x + b : Math.min(x, this.decks[i].seconds); }
  seek(i: Side, t: number, inBeat = false) { if (this.decks[i].track) this.order(i, { do: 'seek', to: t, inBeat }); }
  /** Cue, as on every player: playing, it goes back to the cue point and waits; there, it plays as long as it is held; elsewhere, it puts the cue point here. */
  cueDown(i: Side) {
    const d = this.decks[i]; if (!d.track) return; this.wake();
    if (d.playing) { this.stop(i); this.seek(i, d.marks.cue); }
    else if (Math.abs(this.at(i) - d.marks.cue) < 0.03) { this.play(i); this.held[i] = true; }
    else { const t = this.snap(i, this.at(i)); this.mark(i, { cue: t }); this.seek(i, t); }
  }
  cueUp(i: Side) { if (this.held[i]) { this.stop(i); this.seek(i, this.decks[i].marks.cue); } }
  hot(i: Side, k: number, clear: boolean) {
    const d = this.decks[i], c = d.marks.cues[k]; if (!d.track) return; this.wake();
    if (clear || c === null) this.mark(i, { cues: d.marks.cues.map((x, n) => (n === k ? (clear ? null : this.snap(i, this.at(i))) : x)) });
    else this.seek(i, c, this.set.snap);
  }
  loop(i: Side, beats: number) {
    const d = this.decks[i]; if (!d.track) return; this.wake();
    if (d.looping && d.loop?.beats === beats) { this.order(i, { do: 'loop' }); d.looping = false; d.loop = null; this.tell(); return; }
    const b = 60 / (d.grid?.bpm ?? 120), g0 = d.grid?.first ?? 0, unit = this.set.snap ? Math.min(1, beats) * b : 0, now = this.at(i);
    const from = d.looping && d.loop ? d.loop.from : unit ? Math.max(0, g0 + Math.floor((now - g0) / unit + 0.02) * unit) : now, to = from + beats * b;
    if (to > d.seconds) return;
    this.order(i, { do: 'loop', from, to }); d.loop = { from, to, beats }; d.looping = true; this.tell();
  }
  touch(i: Side, on: boolean) { if (on) this.wake(); if (this.decks[i].track) this.order(i, { do: 'touch', on }); }
  drag(i: Side, by: number) { this.order(i, { do: 'drag', by }); }
  bend(i: Side, by: number) { this.order(i, { do: 'bend', by }); }
  tempo(i: Side, rate: number) { const d = this.decks[i]; d.rate = rate; if (d.sync) { d.sync = false; this.order(i, { do: 'sync', on: false }); } this.order(i, { do: 'tempo', rate }); this.tell(); this.timing(i); }
  sync(i: Side, on = !this.decks[i].sync) {
    const j = (1 - i) as Side, d = this.decks[i], o = this.decks[j]; this.wake();
    if (on && o.sync) { o.rate = this.rate(j); o.sync = false; this.order(j, { do: 'tempo', rate: o.rate }); this.order(j, { do: 'sync', on: false }); }
    // Left again, it keeps the tempo it had with the other.
    if (!on) { d.rate = this.rate(i); this.order(i, { do: 'tempo', rate: d.rate }); }
    d.sync = on; this.order(i, { do: 'sync', on }); this.tell();
  }
  reverse(i: Side, on: boolean) { if (this.decks[i].reverse === on) return; this.order(i, { do: 'reverse', on }); this.edit(i, { reverse: on }); }
  /** The track goes away in its own echo. */
  echoOut(i: Side) {
    const d = this.decks[i], h = this.ch[i]; if (!d.playing || !h) return;
    const beat = 60 / (this.bpm(i) || 120);
    this.to(h.delay.delayTime, beat * 0.75, 0.01); this.to(h.back.gain, 0.72); this.to(h.echo.gain, 1);
    this.later(() => { this.to(h.dry.gain, 0, 0.02); this.to(h.echo.gain, 0, 0.02); }, beat);
    this.later(() => { this.stop(i); this.later(() => this.to(h.dry.gain, 1), 0.1); }, beat * 2);
    this.later(() => this.apply(i), beat * 9);
  }
  // ---------- the beat, corrected by hand ----------
  grid(i: Side, g: Grid | null) {
    const d = this.decks[i]; if (!d.track) return;
    const c = g && cleanMarks({ grid: g }).grid; if (g && !c) return;
    const grid = c ?? this.found.get(d.track.id) ?? null;
    d.grid = grid; if (grid) d.track.bpm = grid.bpm;
    this.order(i, { do: 'grid', grid }); this.mark(i, { grid: c ?? undefined }); this.timing(i);
  }

  // ---------- the mixer ----------
  turnKnob(i: Side, x: Partial<Pick<DeckState, 'gain' | Eq | 'filter' | 'volume' | 'amount' | 'beats' | 'listen'>>) { Object.assign(this.decks[i], x); this.apply(i); this.tell(); }
  toggleFx(i: Side, f: Fx) { const d = this.decks[i]; d.fx = { ...d.fx, [f]: !d.fx[f] }; this.wake(); this.apply(i); this.tell(); }
  fade(x: number, byHand = true) { if (byHand && this.gliding !== null) this.endGlide(); this.cross = Math.max(0, Math.min(1, x)); this.mix(); this.tell(); }
  loud(x: number) { this.master = x; this.mix(); this.tell(); }
  choose(c: Choice) { const key = c.key !== this.set.key; this.set = c; this.mix(); if (key) for (const i of [0, 1] as Side[]) this.order(i, { do: 'key', keep: c.key }); this.tell(); }

  /** Which way "Mix" would go: from the deck that is heard to the other one. Null: nothing to go to. */
  way(): Side | null {
    const [a, b] = this.decks, from: Side | null = a.playing && b.playing ? (this.cross <= 0.5 ? 0 : 1) : a.playing ? 0 : b.playing ? 1 : null;
    return from === null || !this.decks[1 - from].track || this.decks[1 - from].busy ? null : ((1 - from) as Side);
  }
  /** Goes over to the other deck by itself: in time with the beat, over 32 beats, the low notes changed in the middle. */
  mixOver() {
    if (this.gliding !== null) { this.endGlide(); return; }
    const to = this.way(); if (to === null) return;
    const from = (1 - to) as Side, a = this.decks[from], b = this.decks[to], beat = 60 / (this.bpm(from) || 120), g = a.grid;
    if (g && b.grid && !b.sync && !b.playing) this.sync(to, true);
    const lowA = a.low, lowB = b.low, start = this.cross, end = to;
    this.gliding = to; this.lows = to === 1 ? [lowA, lowB] : [lowB, lowA];
    // It comes in with the first beat of a bar.
    const bar = g ? (4 * 60) / g.bpm : 0, into = bar ? (this.at(from) - g!.first) % bar : 0, wait = b.playing || !bar ? 0 : ((bar - ((into + bar) % bar)) / this.rate(from)) % (bar / this.rate(from));
    if (!b.playing) { this.turnKnob(to, { low: -1 }); this.fade(from, false); }
    const t0 = this.ctx.currentTime + wait, long = beat * 32, x0 = b.playing ? start : from;
    let begun = b.playing;
    this.glide = setInterval(() => {
      const u = (this.ctx.currentTime - t0) / long;
      if (u < 0) return;
      if (!begun) { begun = true; this.play(to); }
      if (u >= 1) { this.fade(end, false); this.endGlide(); this.stop(from); return; }
      this.fade(x0 + (end - x0) * Math.min(1, u * 1.02), false);
      const s = Math.max(0, Math.min(1, (u - 0.5) * 16));
      a.low = lowA + (-1 - lowA) * s; b.low = -1 + (lowB + 1) * s; this.apply(from); this.apply(to);
    }, 40);
    this.tell();
  }
  private lows: [number, number] = [0, 0];
  private endGlide() {
    if (this.glide) clearInterval(this.glide);
    this.glide = null; this.gliding = null; this.decks[0].low = this.lows[0]; this.decks[1].low = this.lows[1]; this.apply(0); this.apply(1); this.tell();
  }

  // ---------- pads with sounds ----------
  private getting: Promise<void> | null = null;
  getPads(): Promise<void> {
    return (this.getting ??= ask<Float32Array<ArrayBuffer>[]>({ pads: true, rate: this.ctx.sampleRate }).done.then((l) => { this.pads = l.map((d) => { const b = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: this.ctx.sampleRate }); b.copyToChannel(d, 0); return b; }); }).catch((e) => { this.getting = null; console.warn(e); }));
  }
  /** Plays one of SOUNDS; pressed again it begins anew. */
  async pad(k: number) {
    this.wake(); await this.getPads();
    if (this.closed || !this.pads?.[k] || k >= SOUNDS.length) return;
    this.sounding.get(k)?.stop();
    const s = this.ctx.createBufferSource(), v = this.ctx.createGain(); v.gain.value = 0.75; s.buffer = this.pads[k]; s.connect(v).connect(this.sum); s.start();
    this.sounding.set(k, s); s.onended = () => { if (this.sounding.get(k) === s) this.sounding.delete(k); };
  }

  // ---------- recording ----------
  record() {
    if (this.recorder) return;
    this.wake();
    const type = RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported(t)), to = this.ctx.createMediaStreamDestination(), parts: Blob[] = [];
    // What the room hears, before the splitter cable.
    this.out.connect(to);
    const r = new MediaRecorder(to.stream, { mimeType: type, audioBitsPerSecond: 192_000 });
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    this.finish = new Promise((done) => { r.onstop = () => { this.out.disconnect(to); done(new Blob(parts, { type: (r.mimeType || type || 'audio/webm').split(';')[0] })); }; });
    r.start(1000); this.recorder = r; this.recording = { since: this.ctx.currentTime }; this.tell();
  }
  private finish: Promise<Blob> | null = null;
  recorded(): number { return this.recording ? this.ctx.currentTime - this.recording.since : 0; }
  async endRecord(): Promise<{ blob: Blob; seconds: number } | null> {
    const r = this.recorder; if (!r) return null;
    const seconds = this.recorded(); this.recorder = null; this.recording = null; this.tell();
    if (r.state !== 'inactive') r.stop();
    return { blob: await this.finish!, seconds };
  }

  close() {
    this.closed = true; this.offClaim();
    if (this.glide) clearInterval(this.glide);
    for (const t of this.timers) clearTimeout(t);
    for (const j of this.jobs) j?.stop();
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.release?.(); this.release = null;
    this.node?.port.postMessage('end'); this.node?.disconnect();
    void this.ctx.close().catch(() => {});
    this.listeners.clear();
  }
}
