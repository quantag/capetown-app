// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { MIC, TRACKS, eventsIn, lengthOf, stepTime, type Channel, type Song } from './song';

/**
 * How the Pocket Synth sounds, made with Web Audio only: eight instruments, three drum kits, and the desk they run
 * through (echo, room, wear of the tape). The same code plays live and makes the finished file, so what is sent
 * sounds like what was heard. No audio files; the only recording is what the person's own microphone gave.
 */
type Ctx = BaseAudioContext;
/** Something that sounds: let the key go at `t`, or end it at once. `over`: when nothing of it is left. */
export interface Voice { off(t: number): void; kill(t: number): void; over: number }

export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const cutoff = (tone: number) => 80 * 2 ** (tone * 7.9);
const decayOf = (d: number) => 0.04 * 2 ** (d * 7.3);

// ---------- material that is made once ----------
const noises = new Map<number, AudioBuffer>();
/** Two seconds of noise, the same every time (a fixed row of numbers, so that a file can be made twice alike). */
function noise(rate: number): AudioBuffer {
  let b = noises.get(rate);
  if (!b) {
    b = new AudioBuffer({ length: rate * 2, numberOfChannels: 1, sampleRate: rate });
    const d = b.getChannelData(0);
    let s = 22222;
    for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; d[i] = s / 0x40000000 - 1; }
    noises.set(rate, b);
  }
  return b;
}
const waves = new WeakMap<Ctx, Map<string, PeriodicWave>>();
/** One turn of a sound's wave: how strong each overtone is, blended by the first knob. */
function wave(c: Ctx, kind: 'saw' | 'organ' | 'pulse', w: number): PeriodicWave {
  const q = Math.round(w * 24) / 24, k = `${kind}${q}`;
  let m = waves.get(c); if (!m) waves.set(c, (m = new Map()));
  let p = m.get(k);
  if (!p) { const { re, im } = partials(kind, q); m.set(k, (p = c.createPeriodicWave(re, im))); }
  return p;
}
function partials(kind: 'saw' | 'organ' | 'pulse', w: number) {
  const N = 64, re = new Float32Array(N), im = new Float32Array(N);
  if (kind === 'saw') for (let k = 1; k < N; k++) im[k] = (k % 2 ? 1 : 1 - w) / k;
  if (kind === 'pulse') for (let k = 1; k < N; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(Math.PI * k * (0.5 - w * 0.42));
  // The pipes of an organ, counted from the octave below: more of them come in as the knob is turned.
  if (kind === 'organ') for (const [k, a, from] of [[1, 0.5, 0], [2, 1, 0], [3, 0.6, 0.1], [4, 0.7, 0.25], [6, 0.5, 0.45], [8, 0.55, 0.6], [10, 0.3, 0.75], [12, 0.3, 0.8], [16, 0.35, 0.85]]) im[k] = a * Math.max(0, Math.min(1, from ? (w - from) / 0.2 : 1));
  return { re, im };
}

const strings = new Map<string, AudioBuffer>();
/** A plucked string: a burst of noise that runs round in a loop as long as one turn of the wave and wears off. */
function string(rate: number, n: number, pick: number, decay: number): AudioBuffer {
  const p = Math.round(pick * 10) / 10, d = Math.round(decay * 12) / 12, k = `${rate}/${n}/${p}/${d}`;
  let b = strings.get(k);
  if (b) return b;
  const f = hz(n), secs = Math.min(4, 0.35 + decayOf(d)), len = Math.ceil(secs * rate), out = new Float32Array(len);
  // The average of two neighbours delays by half a sample; the rest of a sample is made up by an all-pass filter.
  const period = rate / f - 0.5, N = Math.max(2, Math.floor(period - 0.1)), frac = period - N, ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(N), src = noise(rate).getChannelData(0);
  let low = 0; const soft = 0.12 + p * 0.85;
  for (let i = 0; i < N; i++) { low += (src[i + n * 97] - low) * soft; line[i] = low; }
  // The place where it is picked takes some overtones out.
  const spot = Math.max(1, Math.floor(N * (0.5 - p * 0.38))), picked = line.map((x, i) => x - line[(i + spot) % N]);
  const mean = picked.reduce((a, x) => a + x, 0) / N;
  let top = 0.001; for (let i = 0; i < N; i++) { line[i] = picked[i] - mean; top = Math.max(top, Math.abs(line[i])); }
  const keep = Math.pow(0.001, 1 / (f * secs * 1.1));
  let last = 0, x1 = 0, y1 = 0;
  for (let i = 0, j = 0; i < len; i++) {
    const x = line[j]; out[i] = x / top;
    const avg = (x + last) * 0.5 * keep; last = x;
    const y = ap * avg + x1 - ap * y1; x1 = avg; y1 = y;
    line[j] = y; j = j + 1 === N ? 0 : j + 1;
  }
  const fade = Math.min(len, Math.floor(rate * 0.05)); for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: rate });
  b.copyToChannel(out, 0);
  if (strings.size > 160) strings.delete(strings.keys().next().value!);
  strings.set(k, b);
  return b;
}

export const MIC_RATE = 32000, MIC_SECONDS = 6;
const mics = new Map<string, { fwd: AudioBuffer; back: AudioBuffer }>();
/** A microphone recording as it is stored, ready to be played forwards and backwards. */
export function micBuffer(s: string): { fwd: AudioBuffer; back: AudioBuffer } {
  let m = mics.get(s);
  if (!m) {
    const raw = atob(s), n = Math.max(1, raw.length >> 1), f = new Float32Array(n);
    for (let i = 0; i < raw.length >> 1; i++) { const v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8); f[i] = (v > 32767 ? v - 65536 : v) / 32768; }
    const make = (d: Float32Array<ArrayBuffer>) => { const b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: MIC_RATE }); b.copyToChannel(d, 0); return b; };
    m = { fwd: make(f), back: make(f.slice().reverse()) };
    if (mics.size > 12) mics.delete(mics.keys().next().value!);
    mics.set(s, m);
  }
  return m;
}
export function packMic(d: Float32Array): string {
  let out = '';
  for (let i = 0; i < d.length; i++) { const v = Math.round(Math.max(-1, Math.min(1, d[i])) * 32767) & 0xffff; out += String.fromCharCode(v & 255, v >> 8); }
  return btoa(out);
}

// ---------- the instruments ----------
/** How loud each sound is next to the others. */
const LOUD = [0.3, 0.3, 0.26, 0.26, 0.85, 0.24, 0.22, 0.5];

/** Starts a note of sound `slot` with its eight knobs `p` at time `t`. It sounds until `off`. */
export function startNote(c: Ctx, out: AudioNode, slot: number, p: number[], n: number, vel: number, t: number, mic: string | null): Voice | null {
  const [w, tone, mod, decay, attack, sustain, speed, wide] = p, f = hz(n);
  if (slot === MIC && !mic) return null;
  const amp = c.createGain(), flt = c.createBiquadFilter(), src: AudioScheduledSourceNode[] = [], bend: AudioParam[] = [];
  flt.type = 'lowpass'; flt.Q.value = 0.7;
  const cut = Math.min(20000, cutoff(tone) * 2 ** (((n - 60) / 12) * 0.35));
  flt.frequency.setValueAtTime(cut, t);
  flt.connect(amp); amp.connect(out);

  /** A place left or right for one of several voices that sound together. */
  const side = (x: number): AudioNode => { if (!x) return flt; const s = c.createStereoPanner(); s.pan.value = Math.max(-1, Math.min(1, x)); s.connect(flt); return s; };
  const osc = (freq: number, shape: PeriodicWave | OscillatorType, gain: number, to: AudioNode, cents = 0) => {
    const o = c.createOscillator(), g = c.createGain();
    if (shape instanceof PeriodicWave) o.setPeriodicWave(shape); else o.type = shape;
    o.frequency.value = freq; o.detune.value = cents; g.gain.value = gain;
    o.connect(g); g.connect(to); src.push(o); bend.push(o.detune);
    return o;
  };
  const buffer = (b: AudioBuffer, rate: number, gain: number, to: AudioNode, cents = 0) => {
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate * 2 ** (cents / 1200); g.gain.value = gain;
    s.connect(g); g.connect(to); src.push(s); if (s.detune) bend.push(s.detune);
    return s;
  };
  const dec = decayOf(decay), att = 0.002 + attack * attack * 2;
  let vibrato = mod * mod * 70, rate = 0.3 * 2 ** (speed * 5.5), hold = sustain, offset = 0, /** Where a piece of a recording ends by itself. */ ends = 0;

  if (slot === 0 || slot === 1) {
    // One wave bends another (FM): a clear bell that starts bright and gets rounder.
    vibrato = speed * speed * 60; rate = 5.2;
    const bender = (ratio: number, index: number, end: number, time: number, to: OscillatorNode[]) => {
      const m = c.createOscillator(), g = c.createGain();
      m.frequency.value = f * ratio;
      // High notes take less of it, or they would turn into noise.
      const depth = index * f * Math.min(1, 900 / (f * Math.sqrt(ratio)) + 0.15);
      g.gain.setValueAtTime(depth, t); g.gain.setTargetAtTime(depth * end, t + 0.004, time);
      m.connect(g); for (const o of to) g.connect(o.frequency);
      src.push(m); bend.push(m.detune);
    };
    const l = osc(f, 'sine', 0.6, side(-wide * 0.8), -wide * 7), r = osc(f, 'sine', 0.6, side(wide * 0.8), wide * 7);
    if (slot === 0) bender([1, 2, 3, 3.5, 4, 5, 7, 9, 11][Math.round(w * 8)], mod * mod * 7 * (0.5 + vel * 0.6), 0.15, dec * 0.35, [l, r]);
    else { bender(1, mod * 2.2 * (0.3 + vel * 0.8), 0.25, dec * 0.4, [l, r]); bender(14, w * 0.9 * vel, 0.02, 0.06, [l, r]); }
  } else if (slot === 2) {
    const s = wave(c, 'saw', w);
    osc(f, s, 0.8, flt); osc(f, s, 0.7, side(-wide), -4 - wide * 14); osc(f, s, 0.7, side(wide), 4 + wide * 14);
  } else if (slot === 3) {
    const s = wave(c, 'organ', w);
    osc(f / 2, s, 0.7, side(-wide * 0.7), -wide * 5); osc(f / 2, s, 0.7, side(wide * 0.7), wide * 5);
  } else if (slot === 4) {
    const b = string(c.sampleRate, n, w, decay);
    buffer(b, 1, 0.8, side(-wide * 0.7)); if (wide > 0.03) buffer(b, 1, 0.6, side(wide * 0.7), 3 + wide * 9);
    hold = 1;
    if (sustain > 0) { const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 1.1; body.gain.value = sustain * 10; flt.disconnect(); flt.connect(body); body.connect(amp); }
  } else if (slot === 5) {
    // An octave below the key; the filter opens with each note and closes again.
    osc(f / 2, wave(c, 'saw', w), 0.9, flt); osc(f / 2, wave(c, 'saw', w), 0.5, flt, 8); if (wide > 0.01) osc(f / 2, 'sine', wide * 1.1, amp);
    vibrato = 0; flt.Q.value = 0.7 + speed * speed * 16;
    const top = Math.min(16000, cut * 2 ** (mod * 5 * (0.5 + vel * 0.5)));
    flt.frequency.setValueAtTime(top, t); flt.frequency.setTargetAtTime(cut, t + att, dec * 0.3);
  } else if (slot === 6) {
    const s = wave(c, 'pulse', w);
    osc(f, s, 0.8, side(-wide), -wide * 9); if (wide > 0.03) osc(f, s, 0.8, side(wide), wide * 9);
  } else {
    const m = micBuffer(mic!), back = speed > 0.5, b = back ? m.back : m.fwd;
    // START and END are places in the recording as one sees it; played backwards they change sides.
    const a = Math.min(w, 0.98), z = Math.max(a + 0.01, mod), from = (back ? 1 - z : a) * b.duration, to = (back ? 1 - a : z) * b.duration, pitch = 2 ** ((n - 60) / 12);
    const s = buffer(b, pitch, 0.9, flt);
    offset = from; vibrato = 0;
    if (wide > 0.5) { s.loop = true; s.loopStart = from; s.loopEnd = to; }
    else ends = t + (to - from) / pitch;
  }

  if (vibrato > 0.5) {
    const lfo = c.createOscillator(), g = c.createGain();
    lfo.frequency.value = rate; g.gain.value = vibrato; lfo.connect(g); for (const b of bend) g.connect(b); src.push(lfo);
  }

  const peak = LOUD[slot] * (0.25 + vel * 0.75), tail = Math.max(0.03, Math.min(2.5, dec * 0.45));
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(peak, t + att);
  if (hold < 1) amp.gain.setTargetAtTime(peak * hold, t + att, dec / 3);
  const level = (x: number) => (x <= t ? 0 : x < t + att ? (peak * (x - t)) / att : peak * (hold + (1 - hold) * Math.exp(-(x - t - att) / (dec / 3))));
  for (const s of src) if (s instanceof AudioBufferSourceNode) s.start(t, offset); else s.start(t);
  src[0].onended = () => { amp.disconnect(); flt.disconnect(); for (const s of src) s.disconnect(); };
  const v: Voice = {
    over: Infinity,
    off(at) {
      if (at >= v.over) return;
      at = Math.max(at, t + 0.012);
      amp.gain.cancelScheduledValues(at); amp.gain.setValueAtTime(level(at), at); amp.gain.setTargetAtTime(0, at, tail / 4);
      v.over = at + tail * 1.6; for (const s of src) s.stop(v.over);
    },
    kill(at) {
      if (at >= v.over) return;
      amp.gain.cancelScheduledValues(at); amp.gain.setValueAtTime(level(at), at); amp.gain.linearRampToValueAtTime(0, at + 0.02);
      v.over = at + 0.025; for (const s of src) s.stop(v.over);
    },
  };
  if (ends) {
    // The end of the piece must not click.
    const piece = c.createGain(), done = src[0].onended;
    amp.disconnect(); amp.connect(piece); piece.connect(out);
    piece.gain.setValueAtTime(1, Math.max(t, ends - 0.008)); piece.gain.linearRampToValueAtTime(0, ends);
    src[0].onended = (e) => { piece.disconnect(); done?.call(src[0], e); };
  }
  return v;
}

// ---------- the drums ----------
/** One hit. `k`: tune, tone, level, decay of the pad. */
export function hit(c: Ctx, out: AudioNode, kit: number, pad: number, k: number[], t: number): Voice {
  const g = c.createGain(), src: AudioScheduledSourceNode[] = [], tune = 2 ** ((k[0] - 0.5) * 2), bright = 2 ** ((k[1] - 0.5) * 3), long = 2 ** ((k[3] - 0.5) * 3.6);
  g.gain.value = k[2] * k[2] * 1.5; g.connect(out);
  let end = t;
  const env = (vol: number, d: number, at = 0) => { const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.setValueAtTime(vol, t + at); e.gain.exponentialRampToValueAtTime(0.0005, t + at + d); e.connect(g); end = Math.max(end, t + at + d); return e; };
  const tone = (f: number, to: number, fall: number, d: number, vol: number, type: OscillatorType = 'sine') => {
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * tune, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to * tune, t + fall);
    o.connect(env(vol, d * long)); o.start(t); o.stop(t + d * long + 0.01); src.push(o);
  };
  const hiss = (type: BiquadFilterType, f: number, d: number, vol: number, at = 0, q = 0.8, crush = false) => {
    const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = noise(c.sampleRate); if (crush) s.playbackRate.value = 0.22 * tune; else s.playbackRate.value = Math.min(1.5, Math.max(0.6, tune));
    b.type = type; b.frequency.value = Math.min(16000, f * bright); b.Q.value = q;
    const secs = at + d * (at || d < 0.02 ? 1 : long); s.connect(b); b.connect(env(vol, secs - at, at)); s.start(t + at, 0.05 * pad); s.stop(t + secs + 0.01); src.push(s);
  };
  const box = kit === 0, chip = kit === 2;
  if (pad === 0) { if (chip) tone(180, 40, 0.12, 0.2, 0.9, 'square'); else { tone(box ? 150 : 120, box ? 46 : 52, box ? 0.09 : 0.06, box ? 0.55 : 0.32, 1); hiss('lowpass', box ? 1800 : 3200, 0.015, 0.5); } }
  if (pad === 1) { if (chip) { tone(240, 120, 0.08, 0.1, 0.35, 'square'); hiss('highpass', 900, 0.16, 0.7, 0, 0.7, true); } else { tone(box ? 190 : 210, box ? 170 : 160, 0.05, box ? 0.14 : 0.18, 0.6, box ? 'sine' : 'triangle'); hiss('highpass', box ? 1400 : 900, box ? 0.17 : 0.24, 0.6); } }
  if (pad === 2) { for (const at of [0, 0.011, 0.023]) hiss('bandpass', 1250, 0.018, 1.2, at + 0.0001, 1.2, chip); hiss('bandpass', 1250, box ? 0.16 : 0.22, 1, 0, 1.1, chip); }
  if (pad === 3 || pad === 4) {
    const d = pad === 3 ? 0.05 : 0.34;
    if (chip) hiss('highpass', 5200, d, 0.6, 0, 0.7, true);
    else { hiss('highpass', box ? 7600 : 6200, d, 0.55); if (box) for (const f of [3230, 4110, 5470]) tone(f, f, 0, d * 0.8, 0.035, 'square'); }
  }
  if (pad === 5) tone(chip ? 220 : 165, chip ? 90 : box ? 92 : 105, 0.16, box ? 0.42 : 0.34, chip ? 0.4 : 0.8, chip ? 'square' : 'sine');
  if (pad === 6) { if (chip) { tone(988, 988, 0, 0.05, 0.25, 'square'); tone(1319, 1319, 0, 0.18, 0.2, 'square'); } else { tone(box ? 562 : 830, box ? 562 : 830, 0, 0.22, 0.26, box ? 'square' : 'sine'); tone(box ? 845 : 1245, box ? 845 : 1245, 0, 0.26, 0.24, box ? 'square' : 'sine'); } }
  if (pad === 7) { hiss('bandpass', 6400, 0.045, 0.45, 0.0001, 1.4, chip); hiss('bandpass', 5600, 0.05, 0.6, 0.022, 1.4, chip); }
  let left = src.length; for (const s of src) s.onended = () => { s.disconnect(); if (!--left) g.disconnect(); };
  const v: Voice = { over: end, off: () => {}, kill(at) { if (at >= end) return; g.gain.cancelScheduledValues(at); g.gain.setValueAtTime(g.gain.value, at); g.gain.linearRampToValueAtTime(0, at + 0.012); for (const s of src) try { s.stop(at + 0.015); } catch { /* it has ended */ } } };
  return v;
}

export function click(c: Ctx, out: AudioNode, strong: boolean, vol: number, t: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = strong ? 1760 : 1175; g.gain.setValueAtTime(vol * 0.35, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06);
}

// ---------- the desk ----------
export const ECHO_STEPS = [1, 2, 3, 4, 6, 8];
export const echoSteps = (k: number) => ECHO_STEPS[Math.round(k * (ECHO_STEPS.length - 1))];
const curve = (() => { const n = 1025, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * 2.2) / 2.2; return a; })();
const rooms = new Map<string, AudioBuffer>();
function roomOf(rate: number, size: number): AudioBuffer {
  const q = Math.round(size * 6) / 6, k = `${rate}/${q}`;
  let b = rooms.get(k);
  if (!b) {
    const secs = 0.4 + q * 2.6, len = Math.floor(secs * rate), src = noise(rate).getChannelData(0);
    b = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: rate });
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let low = 0;
      // The highs die first, as between walls.
      for (let i = 0; i < len; i++) { const x = i / len, a = 0.75 - x * 0.6; low += (src[(i * (ch ? 1 : 3) + ch * 7919) % src.length] - low) * a; d[i] = low * Math.pow(1 - x, 1.5) * Math.exp(-4.5 * x) * Math.min(1, i / (rate * 0.004)); }
    }
    rooms.set(k, b);
  }
  return b;
}

/** Five channels (four tracks and the drums), echo and room, the wear of the tape, and the way out. */
export class Desk {
  readonly ins: GainNode[] = [];
  /** After everything: for the click, which is never on the tape. */
  readonly direct: GainNode;
  readonly end: GainNode;
  /** Behind each channel's level, for the meters. */
  readonly levels: GainNode[] = [];
  private pans: StereoPannerNode[] = []; private echos: GainNode[] = []; private sends: GainNode[] = [];
  private delays: DelayNode[]; private feed: GainNode; private conv: ConvolverNode; private drive: GainNode; private back: GainNode; private dull: BiquadFilterNode; private flutter: DelayNode; private wow: GainNode; private master: GainNode;
  private size = -1;
  constructor(private c: Ctx, song: Song) {
    const g = (v = 1) => { const x = c.createGain(); x.gain.value = v; return x; };
    const sum = g(), echo = g(), room = g(0.9);
    this.drive = g(); this.back = g(); this.master = g(); this.end = g(); this.direct = g(); this.feed = g();
    // The echo goes from one side to the other.
    this.delays = [c.createDelay(2.5), c.createDelay(2.5)];
    const [a, b] = this.delays, soft = c.createBiquadFilter(), l = c.createStereoPanner(), r = c.createStereoPanner();
    soft.type = 'lowpass'; soft.frequency.value = 3800; l.pan.value = -0.6; r.pan.value = 0.6;
    echo.connect(a); a.connect(l); a.connect(b); b.connect(r); b.connect(soft); soft.connect(this.feed); this.feed.connect(a); l.connect(sum); r.connect(sum); l.connect(room);
    this.conv = c.createConvolver(); room.connect(this.conv); this.conv.connect(sum);
    const shaper = c.createWaveShaper(); shaper.curve = curve; shaper.oversample = '2x';
    this.dull = c.createBiquadFilter(); this.dull.type = 'lowpass'; this.dull.Q.value = 0.5;
    this.flutter = c.createDelay(0.05); this.wow = g(0);
    for (const [f, d] of [[0.7, 1], [6.3, 0.16]]) { const o = c.createOscillator(), x = g(d); o.frequency.value = f; o.connect(x); x.connect(this.wow); o.start(); }
    this.wow.connect(this.flutter.delayTime);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.18; comp.knee.value = 12;
    sum.connect(this.drive); this.drive.connect(shaper); shaper.connect(this.back); this.back.connect(this.dull); this.dull.connect(this.flutter); this.flutter.connect(comp); comp.connect(this.master); this.master.connect(this.end); this.end.connect(c.destination); this.direct.connect(c.destination);
    for (let i = 0; i <= TRACKS; i++) {
      const inp = g(), level = g(), pan = c.createStereoPanner(), e = g(0), s = g(0);
      inp.connect(level); level.connect(pan); pan.connect(sum); level.connect(e); e.connect(echo); level.connect(s); s.connect(room);
      this.ins.push(inp); this.levels.push(level); this.pans.push(pan); this.echos.push(e); this.sends.push(s);
    }
    this.set(song, true);
  }
  set(s: Song, now = false) {
    const put = (p: AudioParam, v: number, slow = 0.015) => { if (now) p.value = v; else p.setTargetAtTime(v, this.c.currentTime, slow); };
    [...s.tracks, s.drums].forEach((ch: Channel, i) => {
      put(this.levels[i].gain, ch.mute ? 0 : ch.level * ch.level * 2); put(this.pans[i].pan, ch.pan * 2 - 1); put(this.echos[i].gain, ch.echo * 0.8); put(this.sends[i].gain, ch.room * ch.room * 1.6);
    });
    const [time, again, size, vol] = s.fx, d = echoSteps(time) * stepTime(s), w = s.wear;
    for (const x of this.delays) put(x.delayTime, Math.min(2.4, d), 0.05);
    put(this.feed.gain, again * 0.8);
    if (Math.round(size * 6) !== this.size) { this.size = Math.round(size * 6); this.conv.buffer = roomOf(this.c.sampleRate, size); }
    put(this.drive.gain, 0.8 + w * 1.8); put(this.back.gain, 1 / (0.8 + w * 1.2)); put(this.dull.frequency, 19000 * 2 ** (-w * 2.2)); put(this.flutter.delayTime, w * 0.006); put(this.wow.gain, w * w * 0.0028);
    put(this.master.gain, vol * vol * 1.6);
  }
}

// ---------- the finished track ----------
export const RATE = 44100;
/** The whole tape as sound, played `times` times, with the last notes ringing out. */
export async function render(s: Song, times = 1): Promise<AudioBuffer> {
  const step = stepTime(s), long = lengthOf(s) * times, secs = long * step, tail = 4;
  const c = new OfflineAudioContext(2, Math.ceil((secs + tail) * RATE), RATE), desk = new Desk(c, s);
  const all = eventsIn(s, 0, long).sort((a, b) => a.w - b.w); let open: Voice | null = null, i = 0;
  const put = (until: number) => {
    for (; i < all.length && all[i].w * step + 0.01 < until; i++) {
      const e = all[i], t = e.w * step + 0.01;
      if ('note' in e) { const tr = s.tracks[e.track]; startNote(c, desk.ins[e.track], tr.slot, tr.p[tr.slot], e.note.n, e.note.v, t, s.mics[e.track])?.off(Math.min(t + e.d * step, secs + 0.5)); }
      else if ('pad' in e) { if (e.pad === 3 || e.pad === 4) { open?.kill(t); open = null; } const v = hit(c, desk.ins[TRACKS], s.drums.kit, e.pad, s.drums.pads[e.pad], t); if (e.pad === 4) open = v; }
    }
  };
  // Notes are put in second by second, just before they are due: all of a long tape at once takes several times longer.
  if (typeof c.suspend === 'function') { put(1.1); for (let at = 1; at < secs; at++) c.suspend(at).then(() => { put(at + 1.1); return c.resume(); }); } else put(Infinity);
  const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1);
  // What rings on is cut where it can no longer be heard; nothing goes over the top.
  let end = L.length - 1; const min = Math.floor(secs * RATE);
  while (end > min && Math.abs(L[end]) < 0.0015 && Math.abs(R[end]) < 0.0015) end--;
  let top = 0; for (let i = 0; i <= end; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
  const gain = top > 0.97 ? 0.97 / top : 1, fade = Math.floor(RATE * 0.25), out = new AudioBuffer({ length: end + 1, numberOfChannels: 2, sampleRate: RATE });
  for (const [ch, d] of [L, R].entries()) { const o = out.getChannelData(ch); for (let i = 0; i <= end; i++) o[i] = d[i] * gain * (end - i < fade && end > min ? (end - i) / fade : 1); }
  return out;
}

/** A WAV file: 16 bits, which every phone and computer plays. */
export function wav(b: AudioBuffer): Blob {
  const n = b.length, ch = b.numberOfChannels, v = new DataView(new ArrayBuffer(44 + n * ch * 2)), data = Array.from({ length: ch }, (_, i) => b.getChannelData(i));
  const text = (at: number, s: string) => [...s].forEach((x, i) => v.setUint8(at + i, x.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * ch * 2, true);
  let p = 44; for (let i = 0; i < n; i++) for (const d of data) { v.setInt16(p, Math.max(-1, Math.min(1, d[i])) * 32767, true); p += 2; }
  return new Blob([v.buffer as ArrayBuffer], { type: 'audio/wav' });
}
/** How loud it is along the way, for the picture of a voice message. */
export function loudness(b: AudioBuffer, n = 240): number[] {
  const d = b.getChannelData(0), out: number[] = [], w = Math.max(1, Math.floor(d.length / n));
  for (let i = 0; i < n; i++) { let s = 0; for (let k = i * w; k < Math.min(d.length, (i + 1) * w); k++) s += d[k] * d[k]; out.push(Math.sqrt(s / w)); }
  return out;
}

// ---------- for the screen ----------
/** One value of the picture of a sound's wave, `x` in turns. Only drawn, never heard. */
export function drawn(slot: number, p: number[], x: number): number {
  const a = x * Math.PI * 2;
  if (slot === 0) return Math.sin(a + p[2] * 2.2 * Math.sin(a * [1, 2, 3, 3.5, 4, 5, 7, 9, 11][Math.round(p[0] * 8)]));
  if (slot === 1) return Math.sin(a + p[2] * 1.3 * Math.sin(a)) * 0.9 + p[0] * 0.14 * Math.sin(a * 14);
  if (slot === 3) return (Math.sin(a) + 0.5 * Math.sin(a / 2) + p[0] * 0.6 * Math.sin(a * 2) + p[0] * p[0] * 0.5 * Math.sin(a * 4)) / 1.7;
  if (slot === 4) { const y = x - Math.floor(x), k = 0.5 - p[0] * 0.38; return y < k ? (y / k) * 2 - 1 : 1 - ((y - k) / (1 - k)) * 2; }
  if (slot === 6) return x - Math.floor(x) < 0.5 - p[0] * 0.42 ? 0.9 : -0.9;
  const y = x - Math.floor(x), saw = 1 - 2 * y, sq = y < 0.5 ? 0.8 : -0.8; return saw * (1 - p[0]) + sq * p[0];
}
