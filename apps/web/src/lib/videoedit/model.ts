// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * VideoEdit: what a film is made of, and where everything stands in time. Plain data and plain functions, with no
 * browser in them: the window (ui/VideoEdit.tsx), the picture (./gl.ts, ./text.ts) and the player (./player.ts) all
 * ask this file which clip is seen at a moment.
 *
 * A film has two video tracks. Track 1 is the film itself: its clips stand one after another with no gaps, and
 * between two of them a transition can lie, during which both are seen (the film gets shorter by its length).
 * Track 2 lies over track 1: its clips stand at any time, smaller or as large as the picture. Sound clips and texts
 * (plain text, credits that roll upwards, a ticker that runs along the bottom) stand at any time as well.
 */
export type Kind = 'video' | 'image' | 'audio';
/** A file that was opened. The file itself is with the player; a film names it by `id`. */
export interface Source { id: string; name: string; kind: Kind; /** Seconds; a picture has none of its own. */ dur: number; w: number; h: number }
export interface Clip {
  id: string; src: string;
  /** The part of the file that is used, in its own seconds. */
  in: number; out: number;
  /** 0.25 to 4: how fast it runs. */
  speed: number;
  /** 0 to 1. */
  volume: number;
  effect: string; /** 0 to 1: how strong the effect is. */ power: number;
  /** Track 1: the transition that leads INTO this clip from the one before it. */
  trans?: { id: string; dur: number };
  /** Track 1: fill the picture (the edges are cut) or show the whole clip (with black bars). */
  fit: 'cover' | 'contain';
  /** Track 2 and sound: where it begins in the film, in seconds. */
  at: number;
  /** Track 2: the middle of the clip in the picture (0 to 1), its size (1 = as wide as the picture) and how much shows through. */
  x: number; y: number; scale: number; opacity: number;
}
export type TextKind = 'text' | 'credits' | 'ticker';
export interface TextItem {
  id: string; kind: TextKind; text: string; at: number; dur: number;
  /** The middle of the text in the picture, 0 to 1. A ticker uses only `y`; credits use neither. */
  x: number; y: number;
  /** Height of a line as a part of the picture's height. */
  size: number;
  color: string; font: string; bold: boolean;
  /** Colour of the line around the letters, or '' for none. */
  outline: string;
  /** Colour of the box behind the text, or '' for none. */
  box: string;
  anim: string;
  /** A ticker: picture widths per second. */
  speed: number;
}
export type Aspect = '9:16' | '16:9' | '1:1' | '4:5';
export interface Project { aspect: Aspect; main: Clip[]; over: Clip[]; audio: Clip[]; texts: TextItem[] }
export type Track = 'main' | 'over' | 'audio';

export const ASPECTS: Record<Aspect, [number, number]> = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] };
export const EMPTY: Project = { aspect: '9:16', main: [], over: [], audio: [], texts: [] };
/** A picture is shown this long when it is added, in seconds; nothing is shorter than MIN. */
export const PICTURE_SECONDS = 3, MIN = 0.2, MAX_FILM = 1800, MAX_CLIPS = 200, MAX_TEXTS = 100, MAX_TEXT = 2000;
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

/** The library of transitions. The picture of each is in ./gl.ts, under the same number. */
export const TRANSITIONS: [id: string, label: string][] = [
  ['fade', 'Fade'], ['black', 'Through black'], ['white', 'Flash'], ['slide-left', 'Slide left'], ['slide-right', 'Slide right'], ['slide-up', 'Slide up'], ['slide-down', 'Slide down'],
  ['push-left', 'Push left'], ['push-right', 'Push right'], ['push-up', 'Push up'], ['push-down', 'Push down'], ['wipe-left', 'Wipe left'], ['wipe-right', 'Wipe right'], ['wipe-up', 'Wipe up'], ['wipe-down', 'Wipe down'],
  ['diagonal', 'Diagonal'], ['circle', 'Circle'], ['circle-close', 'Circle closes'], ['clock', 'Clock'], ['doors', 'Doors'], ['split', 'Split'], ['blinds', 'Blinds'],
  ['zoom', 'Zoom in'], ['zoom-out', 'Zoom out'], ['spin', 'Spin'], ['blur', 'Blur'], ['pixels', 'Pixels'], ['dissolve', 'Dissolve'], ['glitch', 'Glitch'], ['squeeze', 'Squeeze'],
];
/** The library of effects, in the same way. */
export const EFFECTS: [id: string, label: string][] = [
  ['none', 'None'], ['bw', 'Black and white'], ['noir', 'Noir'], ['sepia', 'Sepia'], ['vivid', 'Vivid'], ['warm', 'Warm'], ['cool', 'Cool'], ['faded', 'Faded'], ['duotone', 'Two colours'],
  ['vignette', 'Dark corners'], ['blur', 'Blur'], ['glow', 'Glow'], ['sharp', 'Sharp'], ['grain', 'Film grain'], ['oldfilm', 'Old film'], ['vhs', 'Video tape'], ['rgb', 'Colour split'], ['glitch', 'Glitch'],
  ['pixel', 'Pixels'], ['poster', 'Poster'], ['neon', 'Neon lines'], ['invert', 'Negative'], ['mirror', 'Mirror'], ['four', 'Kaleidoscope'], ['wave', 'Wave'], ['pulse', 'Pulse'], ['shake', 'Shake'], ['zoomin', 'Slow zoom'],
];
export const TEXT_ANIMS: [id: string, label: string][] = [['none', 'None'], ['fade', 'Fade'], ['pop', 'Pop'], ['slide', 'Slide up'], ['type', 'Typed']];
export const FONTS: [id: string, label: string, css: string][] = [
  ['sans', 'Plain', 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'],
  ['serif', 'Serif', 'Georgia, "Times New Roman", Times, serif'],
  ['mono', 'Typewriter', 'ui-monospace, "Cascadia Mono", Menlo, Consolas, "Courier New", monospace'],
  ['round', 'Round', '"Arial Rounded MT Bold", "Varela Round", ui-rounded, "Segoe UI", system-ui, sans-serif'],
  ['narrow', 'Poster', 'Impact, "Arial Narrow Bold", "Haettenschweiler", "Franklin Gothic Bold", sans-serif'],
];
export const TEXT_COLOURS = ['#ffffff', '#000000', '#ffd400', '#ff3b30', '#ff2d92', '#af52de', '#0a84ff', '#30d158', '#ff9f0a'];

let n = 0;
/** A name for a new clip, text or file. Only this window ever sees it. */
export const newId = (): string => `v${Date.now().toString(36)}${(n++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** How long a clip is in the film. */
export const lenOf = (c: Clip): number => Math.max(0, (c.out - c.in) / c.speed);
export function newClip(s: Source, at = 0): Clip {
  return { id: newId(), src: s.id, in: 0, out: s.kind === 'image' ? PICTURE_SECONDS : s.dur, speed: 1, volume: 1, effect: 'none', power: 1, fit: 'cover', at, x: 0.5, y: 0.5, scale: 1, opacity: 1 };
}
/** The ready-made texts: a title, a caption, a name at the lower left, rolling credits and a ticker. */
export const TEXT_PRESETS: [id: string, label: string, make: Partial<TextItem>][] = [
  ['title', 'Title', { kind: 'text', text: 'Your title', y: 0.42, size: 0.075, bold: true, outline: '#000000', anim: 'pop', font: 'narrow' }],
  ['caption', 'Caption', { kind: 'text', text: 'Your text', y: 0.8, size: 0.042, bold: true, box: '#000000', anim: 'fade' }],
  ['name', 'Name plate', { kind: 'text', text: 'Name\nWho they are', x: 0.32, y: 0.84, size: 0.036, bold: true, box: '#0a84ff', anim: 'slide' }],
  ['typed', 'Typed line', { kind: 'text', text: 'Once upon a time…', y: 0.5, size: 0.045, font: 'mono', anim: 'type', outline: '#000000' }],
  ['credits', 'Credits', { kind: 'credits', text: 'Directed by\nYour name\n\nCamera\nYour name\n\nMusic\nYour name\n\nThank you for watching', dur: 8, size: 0.04 }],
  ['ticker', 'Ticker', { kind: 'ticker', text: 'Breaking news: write your own line here', y: 0.92, size: 0.034, bold: true, box: '#d70015', dur: 10, speed: 0.25 }],
];
export function newText(preset: string, at: number): TextItem {
  const p = TEXT_PRESETS.find((x) => x[0] === preset) ?? TEXT_PRESETS[0];
  return { id: newId(), kind: 'text', text: 'Your text', at, dur: 3, x: 0.5, y: 0.5, size: 0.05, color: '#ffffff', font: 'sans', bold: false, outline: '', box: '', anim: 'none', speed: 0.25, ...p[2] };
}

// ---------- where everything stands ----------
export interface Placed { clip: Clip; start: number; end: number; /** Seconds at its beginning that it shares with the clip before it. */ lead: number }
/** How long the transition into clip `i` of track 1 really is: no longer than half of either clip. */
export function leadOf(main: Clip[], i: number): number {
  const c = main[i], t = c?.trans;
  if (!t || i === 0) return 0;
  return r3(Math.max(0, Math.min(t.dur, lenOf(main[i - 1]) / 2, lenOf(c) / 2)));
}
/** Track 1 laid out in time. */
export function layout(main: Clip[]): Placed[] {
  const out: Placed[] = [];
  let t = 0;
  main.forEach((clip, i) => { const lead = leadOf(main, i), start = r3(Math.max(0, t - lead)), end = r3(start + lenOf(clip)); out.push({ clip, start, end, lead }); t = end; });
  return out;
}
export function duration(p: Project): number {
  const l = layout(p.main);
  return r3(Math.max(l.length ? l[l.length - 1].end : 0, ...p.over.map((c) => c.at + lenOf(c)), ...p.audio.map((c) => c.at + lenOf(c)), ...p.texts.map((x) => x.at + x.dur), 0));
}
/** Where a clip of any track begins and ends. */
export function spanOf(p: Project, id: string): { track: Track; start: number; end: number } | null {
  const m = layout(p.main).find((x) => x.clip.id === id);
  if (m) return { track: 'main', start: m.start, end: m.end };
  for (const track of ['over', 'audio'] as const) { const c = p[track].find((x) => x.id === id); if (c) return { track, start: c.at, end: r3(c.at + lenOf(c)) }; }
  return null;
}
export const findClip = (p: Project, id: string | null): Clip | null => (id ? p.main.find((c) => c.id === id) ?? p.over.find((c) => c.id === id) ?? p.audio.find((c) => c.id === id) ?? null : null);
export const trackOf = (p: Project, id: string): Track | null => (p.main.some((c) => c.id === id) ? 'main' : p.over.some((c) => c.id === id) ? 'over' : p.audio.some((c) => c.id === id) ? 'audio' : null);

/** One clip at one moment: which second of its file is seen, and how loud it is. */
export interface Seen { clip: Clip; /** Seconds into its file. */ st: number; gain: number }
export interface Frame {
  a: Seen | null;
  /** During a transition: the clip that comes, and how far the transition is (0 to 1). */
  b: Seen | null; trans: string; p: number;
  over: Seen[]; audio: Seen[];
  texts: { item: TextItem; /** Seconds since it appeared. */ t: number }[];
}
const seen = (c: Clip, start: number, t: number, gain = 1): Seen => ({ clip: c, st: Math.min(Math.max(c.in, c.out - 0.001), c.in + Math.max(0, t - start) * c.speed), gain: c.volume * gain });
/** Everything that is seen and heard at second `t` of the film. */
export function frameAt(p: Project, t: number, placed: Placed[] = layout(p.main)): Frame {
  const f: Frame = { a: null, b: null, trans: 'none', p: 0, over: [], audio: [], texts: [] };
  for (let i = 0; i < placed.length; i++) {
    const m = placed[i], next = placed[i + 1];
    if (t < m.start || t >= m.end && i < placed.length - 1) continue;
    // At its very end the film still shows its last picture; after that, where only texts or sound go on, it is dark.
    if (t > m.end + 0.001) break;
    if (next && next.lead > 0 && t >= next.start) {
      const k = clamp((t - next.start) / next.lead, 0, 1);
      f.a = seen(m.clip, m.start, t, 1 - k); f.b = seen(next.clip, next.start, t, k); f.trans = next.clip.trans!.id; f.p = k;
    } else f.a = seen(m.clip, m.start, t);
    break;
  }
  for (const c of p.over) if (t >= c.at && t < c.at + lenOf(c)) f.over.push(seen(c, c.at, t));
  for (const c of p.audio) if (t >= c.at && t < c.at + lenOf(c)) f.audio.push(seen(c, c.at, t));
  for (const item of p.texts) if (t >= item.at && t < item.at + item.dur) f.texts.push({ item, t: t - item.at });
  return f;
}
/** The clips whose files must be ready within the next seconds, so that nothing waits when they begin. */
export function soon(p: Project, t: number, ahead: number, placed: Placed[] = layout(p.main)): Clip[] {
  const out: Clip[] = [];
  for (const m of placed) if (m.start > t && m.start <= t + ahead) out.push(m.clip);
  for (const c of [...p.over, ...p.audio]) if (c.at > t && c.at <= t + ahead) out.push(c);
  return out;
}
/** The rows the texts need so that no two of them lie on each other in the timeline. */
export function lanes(texts: TextItem[]): Map<string, number> {
  const ends: number[] = [], out = new Map<string, number>();
  for (const x of [...texts].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) {
    let l = ends.findIndex((e) => e <= x.at + 1e-6);
    if (l < 0) l = ends.length;
    ends[l] = x.at + x.dur; out.set(x.id, l);
  }
  return out;
}

// ---------- changes. Each gives a new film and leaves the old one as it was. ----------
const mapClip = (p: Project, id: string, f: (c: Clip) => Clip): Project => ({ ...p, main: p.main.map((c) => (c.id === id ? f(c) : c)), over: p.over.map((c) => (c.id === id ? f(c) : c)), audio: p.audio.map((c) => (c.id === id ? f(c) : c)) });
export const count = (p: Project): number => p.main.length + p.over.length + p.audio.length;
export function addClip(p: Project, s: Source, track: Track, at: number): { p: Project; id: string | null } {
  if (count(p) >= MAX_CLIPS) return { p, id: null };
  const t: Track = s.kind === 'audio' ? 'audio' : track === 'audio' ? 'main' : track, c = newClip(s, t === 'main' ? 0 : r3(Math.max(0, at)));
  if (t === 'over') { c.scale = 0.45; c.x = 0.7; c.y = 0.28; c.volume = s.kind === 'video' ? 1 : 0; }
  return { p: { ...p, [t]: [...p[t], c] }, id: c.id };
}
export function removeClip(p: Project, id: string): Project {
  const i = p.main.findIndex((c) => c.id === id);
  // The clip that follows keeps its transition only if something still stands before it.
  const main = p.main.filter((c) => c.id !== id).map((c, k) => (k === 0 && c.trans ? { ...c, trans: undefined } : c));
  return { ...p, main: i < 0 ? p.main : main, over: p.over.filter((c) => c.id !== id), audio: p.audio.filter((c) => c.id !== id) };
}
export function patchClip(p: Project, id: string, part: Partial<Clip>, s?: Source): Project {
  return mapClip(p, id, (c) => soundClip({ ...c, ...part }, s));
}
/** A clip with every number where it may be. With its file, the used part stays inside the file. */
export function soundClip(c: Clip, s?: Source): Clip {
  const max = s && s.kind !== 'image' ? s.dur : 3600, speed = clamp(c.speed, 0.25, 4), a = clamp(c.in, 0, Math.max(0, max - MIN * speed));
  return { ...c, speed, in: r3(a), out: r3(clamp(c.out, a + MIN * speed, max)), volume: clamp(c.volume, 0, 1), power: clamp(c.power, 0, 1), at: r3(clamp(c.at, 0, MAX_FILM)), x: clamp(c.x, -0.5, 1.5), y: clamp(c.y, -0.5, 1.5), scale: clamp(c.scale, 0.05, 3), opacity: clamp(c.opacity, 0, 1), trans: c.trans ? { id: c.trans.id, dur: clamp(c.trans.dur, 0.1, 3) } : undefined };
}
/** Cuts the clip that stands at second `t` in two. */
export function splitAt(p: Project, id: string, t: number): { p: Project; id: string | null } {
  const sp = spanOf(p, id), c = findClip(p, id);
  if (!sp || !c || t <= sp.start + MIN || t >= sp.end - MIN || count(p) >= MAX_CLIPS) return { p, id: null };
  const cut = r3(c.in + (t - sp.start) * c.speed), first: Clip = { ...c, out: cut }, second: Clip = { ...c, id: newId(), in: cut, at: r3(t), trans: undefined };
  const list = p[sp.track], i = list.findIndex((x) => x.id === id);
  return { p: { ...p, [sp.track]: [...list.slice(0, i), first, second, ...list.slice(i + 1)] }, id: second.id };
}
export function duplicate(p: Project, id: string): { p: Project; id: string | null } {
  const sp = spanOf(p, id), c = findClip(p, id);
  if (!sp || !c || count(p) >= MAX_CLIPS) return { p, id: null };
  const copy: Clip = { ...c, id: newId(), at: sp.track === 'main' ? 0 : sp.end, trans: undefined }, list = p[sp.track], i = list.findIndex((x) => x.id === id);
  return { p: { ...p, [sp.track]: [...list.slice(0, i + 1), copy, ...list.slice(i + 1)] }, id: copy.id };
}
/** Track 1: puts a clip at another place in the row. The transitions stay at their places between clips. */
export function reorder(p: Project, id: string, to: number): Project {
  const from = p.main.findIndex((c) => c.id === id);
  if (from < 0) return p;
  const trans = p.main.map((c) => c.trans), list = p.main.filter((c) => c.id !== id);
  list.splice(clamp(to, 0, list.length), 0, p.main[from]);
  return { ...p, main: list.map((c, i) => ({ ...c, trans: i === 0 ? undefined : trans[i] })) };
}
/** Sets, changes or takes away (id 'none') the transition into a clip of track 1. `all`: between all clips. */
export function setTransition(p: Project, clipId: string | null, id: string, dur: number, all = false): Project {
  const t = id === 'none' ? undefined : { id, dur: clamp(dur, 0.1, 3) };
  return { ...p, main: p.main.map((c, i) => (i > 0 && (all || c.id === clipId) ? { ...c, trans: t } : c)) };
}
export function soundText(x: TextItem): TextItem {
  return { ...x, text: x.text.slice(0, MAX_TEXT), at: r3(clamp(x.at, 0, MAX_FILM)), dur: r3(clamp(x.dur, MIN, 600)), x: clamp(x.x, -0.2, 1.2), y: clamp(x.y, -0.2, 1.2), size: clamp(x.size, 0.015, 0.3), speed: clamp(x.speed, 0.05, 1.5) };
}
export const patchText = (p: Project, id: string, part: Partial<TextItem>): Project => ({ ...p, texts: p.texts.map((x) => (x.id === id ? soundText({ ...x, ...part }) : x)) });
export const removeText = (p: Project, id: string): Project => ({ ...p, texts: p.texts.filter((x) => x.id !== id) });
/** The names of the files a film uses. */
export const used = (p: Project): Set<string> => new Set([...p.main, ...p.over, ...p.audio].map((c) => c.src));
/** 75.5 becomes "1:15.5". */
export function clock(t: number, tenths = true): string {
  const s = Math.max(0, t), m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${(tenths ? r.toFixed(1) : String(Math.floor(r))).padStart(tenths ? 4 : 2, '0')}`;
}
/** The size of the picture in pixels for a height of the shorter side, always even numbers. */
export function sizeFor(aspect: Aspect, side: number): [number, number] {
  const [a, b] = ASPECTS[aspect], k = side / Math.min(a, b), even = (v: number) => Math.round((v * k) / 2) * 2;
  return [even(a), even(b)];
}
