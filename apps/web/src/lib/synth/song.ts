// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What a tape of the Pocket Synth is, and everything about it that needs no sound: notes, patterns, swing, which
 * events fall into a stretch of time, and reading a stored tape back. All knobs are numbers from 0 to 1.
 *
 * Time is counted in steps, sixteen to a bar. `at` of a note is where it was played on an even grid; swing moves
 * every second step later when it is played (`warp`), so the swing can be turned at any time.
 */
export const STEPS = 16, TRACKS = 4, PADS = 8, PATTERNS = 8, SLOTS = 8, MAX_BARS = 32, MAX_NOTES = 2000, BPM_MIN = 60, BPM_MAX = 200, NAME_MAX = 60;

export interface Note { /** MIDI number, 60 = middle C. */ n: number; at: number; len: number; /** How hard, 0..1. */ v: number }
/** How loud a track is and where it goes: the four knobs of the mixer. */
export interface Channel { level: number; pan: number; echo: number; room: number; mute: boolean }
export interface Track extends Channel { /** Which of the eight sounds. */ slot: number; /** The eight knobs of each sound, so that a sound keeps its settings when another is tried. */ p: number[][]; notes: Note[] }
export interface Drums extends Channel { kit: number; /** Tune, tone, level, decay of each pad. */ pads: number[][]; /** Patterns, each with one 16-bit row per pad. */ pats: number[][] }
export interface Song {
  id: string; name: string; at: number; bpm: number; swing: number; click: number; wear: number; bars: number; snap: boolean;
  /** Which drum pattern each bar plays: 0 none, 1 to 8. */
  lane: number[];
  tracks: Track[]; drums: Drums;
  /** Echo time, repeats, size of the room, volume of it all. */
  fx: number[];
  /** What the microphone recorded, per track: 16-bit samples as base64. */
  mics: (string | null)[];
}

export interface Engine { name: string; labels: string[]; preset: number[] }
/** The eight sounds. Knobs: four, and with SHIFT four more. */
export const ENGINES: Engine[] = [
  { name: 'Glass FM', labels: ['WAVE', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'SUSTAIN', 'VIBRATO', 'WIDE'], preset: [0.38, 0.82, 0.42, 0.68, 0, 0.12, 0, 0.35] },
  { name: 'Electric', labels: ['TINE', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'SUSTAIN', 'VIBRATO', 'WIDE'], preset: [0.45, 0.72, 0.4, 0.72, 0, 0.1, 0, 0.3] },
  { name: 'Strings', labels: ['WAVE', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'SUSTAIN', 'SPEED', 'WIDE'], preset: [0.1, 0.6, 0.22, 0.66, 0.5, 0.85, 0.52, 0.7] },
  { name: 'Organ', labels: ['BARS', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'SUSTAIN', 'SPEED', 'WIDE'], preset: [0.45, 0.75, 0.25, 0.2, 0.05, 0.95, 0.78, 0.25] },
  { name: 'Pluck', labels: ['PICK', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'BODY', 'SPEED', 'WIDE'], preset: [0.6, 0.85, 0, 0.74, 0, 0.4, 0.5, 0.25] },
  { name: 'Bass', labels: ['WAVE', 'TONE', 'BITE', 'DECAY', 'ATTACK', 'SUSTAIN', 'RESO', 'SUB'], preset: [0.25, 0.32, 0.45, 0.45, 0, 0.45, 0.35, 0.6] },
  { name: 'Chip', labels: ['PULSE', 'TONE', 'MOD', 'DECAY', 'ATTACK', 'SUSTAIN', 'SPEED', 'WIDE'], preset: [0.35, 0.9, 0.15, 0.4, 0, 0.5, 0.75, 0.1] },
  { name: 'Mic', labels: ['START', 'TONE', 'END', 'DECAY', 'ATTACK', 'SUSTAIN', 'REVERSE', 'LOOP'], preset: [0, 1, 1, 0.4, 0, 1, 0, 0] },
];
export const MIC = 7;
export const KITS = ['Box kit', 'Room kit', 'Chip kit'];
export const PAD_NAMES = ['Kick', 'Snare', 'Clap', 'Hat', 'Open hat', 'Tom', 'Bell', 'Shaker'];

const channel = (level: number, echo = 0, room = 0.12, pan = 0.5): Channel => ({ level, pan, echo, room, mute: false });
const track = (slot: number, c: Channel): Track => ({ ...c, slot, p: ENGINES.map((e) => [...e.preset]), notes: [] });

export function blank(name: string): Song {
  return {
    id: crypto.randomUUID(), name, at: Date.now(), bpm: 120, swing: 0, click: 0.5, wear: 0.1, bars: 4, snap: true, lane: [1, 1, 1, 1],
    tracks: [track(0, channel(0.7, 0.15, 0.2)), track(5, channel(0.75, 0, 0.05)), track(2, channel(0.6, 0, 0.3)), track(4, channel(0.7, 0.2, 0.15))],
    drums: { ...channel(0.75, 0, 0.08), kit: 0, pads: PAD_NAMES.map(() => [0.5, 0.5, 0.75, 0.5]), pats: Array.from({ length: PATTERNS }, () => new Array(PADS).fill(0)) },
    fx: [0.45, 0.4, 0.4, 0.75], mics: [null, null, null, null],
  };
}

// ---------- time ----------
/** Where an even position sounds with swing: the first step of each pair gets longer, the second shorter. */
export function warp(at: number, swing: number): number {
  const s = swing * 0.5, pair = Math.floor(at / 2) * 2, p = at - pair;
  return pair + (p < 1 ? p * (1 + s) : 1 + s + (p - 1) * (1 - s));
}
export function unwarp(w: number, swing: number): number {
  const s = swing * 0.5, pair = Math.floor(w / 2) * 2, p = w - pair;
  return pair + (p < 1 + s ? p / (1 + s) : 1 + (p - 1 - s) / (1 - s));
}
/** Seconds of one step. */
export const stepTime = (s: Pick<Song, 'bpm'>) => 15 / s.bpm;
export const lengthOf = (s: Pick<Song, 'bars'>) => s.bars * STEPS;

export type Ev = { /** Steps since the tape began to run, over all rounds. */ w: number } & ({ track: number; note: Note; /** Steps it lasts. */ d: number } | { pad: number } | { click: 1 | 2 });

/**
 * Everything that begins from step `a` up to (not with) step `b`, the tape running round and round. `pat`: this drum
 * pattern in every bar, whatever the lane says (the Drum page plays the pattern being made).
 */
export function eventsIn(s: Song, a: number, b: number, pat?: number): Ev[] {
  const out: Ev[] = [], L = lengthOf(s);
  a = Math.max(0, a);
  for (let k = Math.floor(a / L); k * L < b; k++) {
    s.tracks.forEach((t, track) => {
      for (const note of t.notes) {
        if (note.at >= L) continue;
        const w = k * L + warp(note.at, s.swing);
        if (w >= a && w < b) out.push({ w, track, note, d: warp(note.at + note.len, s.swing) - warp(note.at, s.swing) });
      }
    });
    for (let i = 0; i < L; i++) {
      const w = k * L + warp(i, s.swing);
      if (w < a || w >= b) continue;
      const which = pat ?? s.lane[Math.floor(i / STEPS)] ?? 0;
      if (which) s.drums.pats[which - 1].forEach((row, pad) => { if (row & (1 << (i % STEPS))) out.push({ w, pad }); });
    }
  }
  return out;
}
/** The beats of the click from `a` to `b`, also before the tape begins (counting in). */
export function clicksIn(a: number, b: number): Ev[] {
  const out: Ev[] = [];
  for (let i = Math.ceil(a / 4) * 4; i < b; i += 4) out.push({ w: i, click: i % STEPS === 0 ? 2 : 1 });
  return out;
}

// ---------- changes ----------
export const withTrack = (s: Song, i: number, c: Partial<Track>): Song => ({ ...s, tracks: s.tracks.map((t, k) => (k === i ? { ...t, ...c } : t)) });
export const withDrums = (s: Song, c: Partial<Drums>): Song => ({ ...s, drums: { ...s.drums, ...c } });

/** A note that was played from `from` to `to` (steps since the start, with swing), as it lies on the tape. */
export function played(s: Song, n: number, v: number, from: number, to: number): Note {
  const L = lengthOf(s), round = Math.floor(from / L) * L;
  let at = unwarp(from - round, s.swing), len = Math.max(0.25, to - from);
  if (s.snap) { at = Math.round(at); len = Math.max(0.5, Math.round(len * 2) / 2); }
  at = ((at % L) + L) % L;
  return { n, v, at, len: Math.min(len, L) };
}
/** Puts a note on a track. The same key again at the same place takes the place of the older one. */
export function addNote(s: Song, i: number, note: Note): Song {
  const notes = s.tracks[i].notes.filter((x) => !(x.n === note.n && Math.abs(x.at - note.at) < 0.3));
  if (notes.length >= MAX_NOTES) return s;
  return withTrack(s, i, { notes: [...notes, note].sort((a, b) => a.at - b.at) });
}
export function setStep(s: Song, pat: number, pad: number, step: number, on: boolean): Song {
  const row = s.drums.pats[pat - 1][pad], next = on ? row | (1 << step) : row & ~(1 << step);
  return next === row ? s : withDrums(s, { pats: s.drums.pats.map((p, i) => (i === pat - 1 ? p.map((r, k) => (k === pad ? next : r)) : p)) });
}
/** Another length. New bars get the drums of the last one; notes behind the end stay and come back with the length. */
export function setBars(s: Song, bars: number): Song {
  bars = Math.max(1, Math.min(MAX_BARS, bars));
  if (bars === s.bars) return s;
  return { ...s, bars, lane: Array.from({ length: bars }, (_, i) => s.lane[i] ?? s.lane[s.bars - 1] ?? 0) };
}
/** Twice as long, with everything on it a second time. */
export function double(s: Song): Song {
  if (s.bars * 2 > MAX_BARS) return s;
  const L = lengthOf(s);
  return {
    ...s, bars: s.bars * 2, lane: [...s.lane.slice(0, s.bars), ...s.lane.slice(0, s.bars)],
    tracks: s.tracks.map((t) => { const now = t.notes.filter((n) => n.at < L); return { ...t, notes: [...now, ...now.map((n) => ({ ...n, at: n.at + L }))].slice(0, MAX_NOTES) }; }),
  };
}
export const isEmpty = (s: Song) => s.tracks.every((t) => !t.notes.some((n) => n.at < lengthOf(s))) && !s.lane.some((p) => p && s.drums.pats[p - 1].some(Boolean));

// ---------- reading a stored tape ----------
const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
const nums = (x: unknown, d: number[], lo = 0, hi = 1) => d.map((v, i) => num(Array.isArray(x) ? x[i] : undefined, lo, hi, v));
/** A stored tape, with anything odd in it put right, so that the machine never meets a value it cannot play. */
export function songFrom(x: any): Song | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string') return null;
  const d = blank('Tape'), ch = (c: any, b: Channel): Channel => ({ level: num(c?.level, 0, 1, b.level), pan: num(c?.pan, 0, 1, b.pan), echo: num(c?.echo, 0, 1, b.echo), room: num(c?.room, 0, 1, b.room), mute: c?.mute === true });
  const bars = Math.round(num(x.bars, 1, MAX_BARS, 4));
  return {
    id: x.id, name: String(x.name ?? 'Tape').slice(0, NAME_MAX), at: num(x.at, 0, 1e15, Date.now()), bpm: Math.round(num(x.bpm, BPM_MIN, BPM_MAX, 120)), swing: num(x.swing, 0, 1, 0), click: num(x.click, 0, 1, 0.5), wear: num(x.wear, 0, 1, 0.1),
    bars, snap: x.snap !== false, lane: Array.from({ length: bars }, (_, i) => Math.round(num(x.lane?.[i], 0, PATTERNS, 0))),
    tracks: d.tracks.map((t, i) => {
      const o = x.tracks?.[i];
      return {
        ...ch(o, t), slot: Math.round(num(o?.slot, 0, SLOTS - 1, t.slot)), p: t.p.map((p, k) => nums(o?.p?.[k], p)),
        notes: (Array.isArray(o?.notes) ? o.notes : []).slice(0, MAX_NOTES).map((n: any): Note => ({ n: Math.round(num(n?.n, 0, 127, 60)), at: num(n?.at, 0, MAX_BARS * STEPS, 0), len: num(n?.len, 0.1, MAX_BARS * STEPS, 1), v: num(n?.v, 0, 1, 0.8) })),
      };
    }),
    drums: { ...ch(x.drums, d.drums), kit: Math.round(num(x.drums?.kit, 0, KITS.length - 1, 0)), pads: d.drums.pads.map((p, i) => nums(x.drums?.pads?.[i], p)), pats: d.drums.pats.map((p, i) => nums(x.drums?.pats?.[i], p, 0, 0xffff).map(Math.round)) },
    fx: nums(x.fx, d.fx), mics: d.mics.map((_, i) => (typeof x.mics?.[i] === 'string' ? x.mics[i] : null)),
  };
}

// ---------- the tape one starts with ----------
/** A short tune of our own, so that the first press on Play gives music and shows what the pages are for. */
export function demo(): Song {
  const s = blank('Demo');
  const row = (x: string) => [...x.replace(/ /g, '')].reduce((m, c, i) => (c === 'x' ? m | (1 << i) : m), 0);
  s.bpm = 104; s.swing = 0.18; s.bars = 8; s.lane = [1, 1, 1, 2, 1, 1, 1, 2]; s.wear = 0.2;
  s.drums.pats[0] = ['x... ..x. x... ....', '.... x... .... x...', '.... .... .... x...', 'x.x. x.x. x.x. x.x.', '.... .... .... ..x.', '', '', '.x.x .x.x .x.x .x.x'].map(row);
  s.drums.pats[1] = ['x... ..x. x... ..x.', '.... x... .... x..x', '.... .... .... x...', 'x.x. x.x. x.x. x...', '.... .... .... ..x.', '.... .... ..x. xx..', '', '.x.x .x.x .x.x .x.x'].map(row);
  // Am, F, C, G, and the second time round Em before the end.
  const chords = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62], [57, 60, 64], [53, 57, 60], [55, 59, 64], [55, 59, 62]];
  const roots = [45, 41, 48, 43, 45, 41, 40, 43];
  const [glass, bass, strings, pluck] = s.tracks;
  chords.forEach((c, bar) => {
    const b = bar * STEPS;
    for (const n of c) strings.notes.push({ n, at: b, len: 15.5, v: 0.6 });
    for (const [at, up, len] of [[0, 0, 2.5], [3, 0, 1], [6, 12, 1.5], [8, 0, 2], [11, 7, 1], [14, 12, 1.5]]) bass.notes.push({ n: roots[bar] + up, at: b + at, len, v: up ? 0.65 : 0.9 });
    const up = [c[0] + 12, c[1] + 12, c[2] + 12, c[1] + 12, c[2] + 12, c[0] + 24, c[2] + 12, c[1] + 12];
    up.forEach((n, i) => pluck.notes.push({ n, at: b + i * 2, len: 1.5, v: i % 4 === 0 ? 0.8 : 0.55 }));
  });
  const tune: [number, number, number][] = [
    [4, 76, 2], [6, 79, 2], [8, 81, 5], [14, 79, 2], [16, 76, 6], [24, 72, 3], [28, 74, 3], [32, 76, 8], [44, 74, 2], [46, 72, 2], [48, 74, 10],
    [68, 76, 2], [70, 79, 2], [72, 81, 4], [76, 84, 4], [80, 81, 6], [88, 79, 3], [92, 76, 3], [96, 79, 6], [104, 76, 3], [108, 74, 3], [112, 74, 5], [118, 71, 2], [120, 74, 7],
  ];
  for (const [at, n, len] of tune) glass.notes.push({ n, at, len, v: 0.75 });
  glass.echo = 0.35; glass.room = 0.35; glass.level = 0.62; bass.level = 0.72; strings.level = 0.45; pluck.level = 0.66; pluck.pan = 0.62; pluck.echo = 0.25; strings.pan = 0.42;
  return s;
}
