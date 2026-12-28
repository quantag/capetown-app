// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The sounds of the games, synthesised with Web Audio (no audio files, nothing to download).
 *
 * A game calls `sfx('coin')` when something happens. Every sound is a few short notes or a burst of noise. The
 * sounds are on until the person turns them off with the speaker button in the head of any game window; the choice
 * is kept on this device and holds for all games.
 *
 * Good neighbour rules (see lib/audioSession.ts): the app stays "ambient", so a game's sounds mix with music from
 * another app and never stop it, and the audio context sleeps again a moment after the last sound, so nothing of
 * ours is open while the games are quiet.
 */
export type Sfx =
  | 'tap' | 'move' | 'slide' | 'place' | 'pick' | 'card' | 'flip' | 'undo' | 'nope' | 'flag'
  | 'score' | 'join' | 'coin' | 'dot' | 'star' | 'life' | 'key' | 'door' | 'line'
  | 'bounce' | 'wall' | 'brick' | 'land' | 'turn' | 'jump' | 'stomp' | 'shoot' | 'pulse' | 'pop' | 'boom' | 'hurt'
  | 'start' | 'level' | 'win' | 'over' | 'check' | 'take' | 'whistle' | 'chalk'
  | 'swing' | 'pistol' | 'shotgun' | 'ripper' | 'launch' | 'blast' | 'empty' | 'ammo' | 'growl' | 'death' | 'grunt' | 'gate' | 'lever';

const KEY = 'capetown.gamesound';
let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* no storage here: sounds stay on */ }
const listeners = new Set<(on: boolean) => void>();

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* not kept then */ }
  if (!v) sleep();
  for (const f of listeners) f(v);
}
/** Tells every open game window when the sounds are turned on or off. Returns the function that stops it. */
export function onSound(f: (on: boolean) => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

/** The sounds played so far, newest last (read by tests). */
export const played: Sfx[] = [];
(globalThis as any).__capetownSfx = played;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let shh: AudioBuffer | null = null;
const last = new Map<Sfx, number>();
/** The same sound is not started twice within this time (ms): a row of dots would be one long buzz. */
const GAP = 40;
/** The audio context goes to sleep this long (ms) after the last sound was asked for. */
const IDLE = 2500;
const VOLUME = 0.5;

function sleep() {
  if (idle) clearTimeout(idle);
  idle = null;
  if (ctx?.state === 'running') ctx.suspend().catch(() => {});
}

type Wave = 'sine' | 'triangle' | 'square' | 'sawtooth';
/** One note: from `f` gliding to `to` (if given), `d` seconds long, starting `at` seconds from now. */
function note(c: AudioContext, t0: number, f: number, d: number, o: { at?: number; to?: number; wave?: Wave; vol?: number } = {}) {
  const t = t0 + (o.at ?? 0), vol = o.vol ?? 0.2;
  const g = c.createGain(), osc = c.createOscillator();
  osc.type = o.wave ?? 'triangle';
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(g); g.connect(out!);
  osc.start(t); osc.stop(t + d + 0.02);
}
/** A burst of noise through a filter: `d` seconds long, starting `at` seconds from now. */
function hiss(c: AudioContext, t0: number, d: number, o: { at?: number; vol?: number; freq?: number; to?: number; kind?: BiquadFilterType } = {}) {
  if (!shh) {
    shh = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = shh.getChannelData(0);
    // A fixed row of numbers (not Math.random): the same noise every time, and nothing of the device's randomness is used up.
    let s = 22222;
    for (let i = 0; i < data.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; data[i] = s / 0x40000000 - 1; }
  }
  const t = t0 + (o.at ?? 0), vol = o.vol ?? 0.2;
  const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
  src.buffer = shh;
  flt.type = o.kind ?? 'lowpass';
  flt.frequency.setValueAtTime(o.freq ?? 1200, t);
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + d);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(flt); flt.connect(g); g.connect(out!);
  src.start(t, 0, d + 0.02);
}
/** Notes one after the other, `step` seconds apart. */
function run(c: AudioContext, t: number, freqs: number[], step: number, d: number, o: { wave?: Wave; vol?: number } = {}) {
  freqs.forEach((f, i) => note(c, t, f, d, { ...o, at: i * step }));
}

/** How each sound is made. `n` is how much of it happened (rows cleared, cards moved), where that changes the sound. */
const MAKE: Record<Sfx, (c: AudioContext, t: number, n: number) => void> = {
  // The two short calls of a steam engine.
  whistle: (c, t) => { for (const at of [0, 0.2]) { for (const f of [587, 698, 880]) note(c, t, f, at ? 0.32 : 0.13, { at, to: f * 0.97, wave: 'sine', vol: 0.055 }); hiss(c, t, at ? 0.3 : 0.12, { at, vol: 0.035, freq: 3000, kind: 'bandpass' }); } },
  // Quiet sounds of the hand: a tap, a move, a card.
  tap: (c, t) => note(c, t, 620, 0.05, { vol: 0.1 }),
  move: (c, t) => note(c, t, 392, 0.07, { to: 494, vol: 0.13 }),
  slide: (c, t) => { hiss(c, t, 0.08, { vol: 0.09, freq: 900, to: 400 }); note(c, t, 196, 0.07, { wave: 'sine', vol: 0.12 }); },
  // A piece pushed over the board: a dry scrape like chalk on a slate, as long as the piece is on its way (`n` stops).
  chalk: (c, t, n) => { const d = 0.21 * Math.min(4, Math.max(1, n)); hiss(c, t, d, { vol: 0.13, freq: 3400, to: 2100, kind: 'bandpass' }); hiss(c, t, d, { vol: 0.05, freq: 900, to: 600, kind: 'bandpass' }); },
  place: (c, t) => { note(c, t, 220, 0.07, { to: 150, wave: 'sine', vol: 0.22 }); hiss(c, t, 0.03, { vol: 0.08, freq: 2500 }); },
  pick: (c, t) => note(c, t, 523, 0.06, { to: 659, vol: 0.12 }),
  card: (c, t) => hiss(c, t, 0.05, { vol: 0.16, freq: 3200, to: 1400, kind: 'bandpass' }),
  flip: (c, t) => { hiss(c, t, 0.04, { vol: 0.12, freq: 2600, kind: 'bandpass' }); note(c, t, 740, 0.04, { at: 0.03, vol: 0.08 }); },
  undo: (c, t) => note(c, t, 494, 0.09, { to: 330, vol: 0.12 }),
  nope: (c, t) => note(c, t, 150, 0.12, { wave: 'square', vol: 0.07 }),
  flag: (c, t) => run(c, t, [880, 660], 0.05, 0.06, { vol: 0.12 }),
  // Something gained.
  score: (c, t) => run(c, t, [659, 880], 0.06, 0.1, { vol: 0.15 }),
  join: (c, t, n) => note(c, t, 330 * 2 ** (Math.min(11, Math.max(0, n)) / 12), 0.12, { vol: 0.17 }),
  coin: (c, t) => run(c, t, [988, 1319], 0.06, 0.12, { wave: 'square', vol: 0.07 }),
  dot: (c, t) => note(c, t, 520, 0.04, { to: 700, wave: 'square', vol: 0.05 }),
  star: (c, t) => note(c, t, 440, 0.3, { to: 1320, wave: 'square', vol: 0.07 }),
  life: (c, t) => run(c, t, [523, 659, 784, 1047], 0.07, 0.12, { wave: 'square', vol: 0.07 }),
  key: (c, t) => run(c, t, [1175, 1568, 2093], 0.06, 0.12, { vol: 0.13 }),
  door: (c, t) => { note(c, t, 110, 0.4, { to: 70, wave: 'sawtooth', vol: 0.1 }); hiss(c, t, 0.35, { vol: 0.1, freq: 500, to: 200 }); },
  line: (c, t, n) => run(c, t, [523, 659, 784, 1047, 1319].slice(0, Math.min(5, Math.max(2, n + 1))), 0.06, 0.14, { vol: 0.16 }),
  // The action games.
  bounce: (c, t) => note(c, t, 440, 0.05, { wave: 'square', vol: 0.07 }),
  wall: (c, t) => note(c, t, 262, 0.04, { wave: 'square', vol: 0.05 }),
  brick: (c, t) => note(c, t, 660, 0.06, { to: 880, wave: 'square', vol: 0.07 }),
  land: (c, t) => { note(c, t, 160, 0.09, { to: 90, wave: 'sine', vol: 0.25 }); hiss(c, t, 0.04, { vol: 0.07, freq: 1200 }); },
  turn: (c, t) => note(c, t, 500, 0.04, { to: 640, vol: 0.09 }),
  jump: (c, t) => note(c, t, 280, 0.14, { to: 620, wave: 'square', vol: 0.06 }),
  stomp: (c, t) => { note(c, t, 420, 0.1, { to: 140, wave: 'square', vol: 0.08 }); hiss(c, t, 0.05, { vol: 0.1, freq: 1500 }); },
  shoot: (c, t) => { note(c, t, 900, 0.1, { to: 220, wave: 'sawtooth', vol: 0.07 }); hiss(c, t, 0.06, { vol: 0.1, freq: 4000, to: 900 }); },
  pulse: (c, t) => { note(c, t, 120, 0.45, { to: 520, wave: 'sawtooth', vol: 0.09 }); hiss(c, t, 0.45, { vol: 0.13, freq: 300, to: 3000 }); },
  pop: (c, t) => { hiss(c, t, 0.12, { vol: 0.2, freq: 1800, to: 300 }); note(c, t, 300, 0.1, { to: 110, wave: 'sine', vol: 0.15 }); },
  boom: (c, t) => { hiss(c, t, 0.4, { vol: 0.28, freq: 900, to: 120 }); note(c, t, 100, 0.35, { to: 45, wave: 'sine', vol: 0.28 }); },
  hurt: (c, t) => { note(c, t, 330, 0.3, { to: 110, wave: 'sawtooth', vol: 0.1 }); hiss(c, t, 0.1, { vol: 0.1, freq: 700 }); },
  // Beginnings and ends.
  start: (c, t) => run(c, t, [392, 523], 0.07, 0.1, { vol: 0.13 }),
  level: (c, t) => run(c, t, [523, 659, 784, 1047], 0.09, 0.16, { vol: 0.16 }),
  win: (c, t) => { run(c, t, [523, 659, 784, 1047, 784, 1047], 0.11, 0.2, { vol: 0.16 }); note(c, t, 1319, 0.5, { at: 0.66, vol: 0.16 }); },
  over: (c, t) => run(c, t, [392, 330, 262, 196], 0.16, 0.26, { vol: 0.15 }),
  // Boom: what is fired, what growls, what falls, and the heavy doors of the mine.
  swing: (c, t) => hiss(c, t, 0.16, { vol: 0.16, freq: 700, to: 2400, kind: 'bandpass' }),
  pistol: (c, t) => { hiss(c, t, 0.14, { vol: 0.34, freq: 5200, to: 500 }); note(c, t, 190, 0.1, { to: 60, wave: 'square', vol: 0.12 }); },
  shotgun: (c, t) => { hiss(c, t, 0.34, { vol: 0.5, freq: 3800, to: 180 }); note(c, t, 120, 0.24, { to: 38, wave: 'sine', vol: 0.36 }); hiss(c, t, 0.05, { at: 0.42, vol: 0.14, freq: 2600, kind: 'bandpass' }); hiss(c, t, 0.05, { at: 0.55, vol: 0.16, freq: 1900, kind: 'bandpass' }); },
  ripper: (c, t) => { hiss(c, t, 0.08, { vol: 0.26, freq: 4400, to: 700 }); note(c, t, 150, 0.06, { to: 70, wave: 'square', vol: 0.09 }); },
  launch: (c, t) => { hiss(c, t, 0.5, { vol: 0.26, freq: 400, to: 2600, kind: 'bandpass' }); note(c, t, 90, 0.3, { to: 45, wave: 'sine', vol: 0.3 }); },
  blast: (c, t) => { hiss(c, t, 0.9, { vol: 0.5, freq: 1500, to: 60 }); note(c, t, 80, 0.7, { to: 28, wave: 'sine', vol: 0.42 }); hiss(c, t, 0.12, { vol: 0.3, freq: 6000, to: 1200 }); },
  empty: (c, t) => { hiss(c, t, 0.03, { vol: 0.14, freq: 3400, kind: 'bandpass' }); note(c, t, 900, 0.03, { wave: 'square', vol: 0.03 }); },
  ammo: (c, t) => { hiss(c, t, 0.05, { vol: 0.16, freq: 2400, kind: 'bandpass' }); hiss(c, t, 0.06, { at: 0.09, vol: 0.18, freq: 1500, kind: 'bandpass' }); },
  growl: (c, t) => { note(c, t, 88, 0.55, { to: 52, wave: 'sawtooth', vol: 0.17 }); note(c, t, 93, 0.55, { to: 47, wave: 'sawtooth', vol: 0.14 }); hiss(c, t, 0.5, { vol: 0.1, freq: 420, to: 160, kind: 'bandpass' }); },
  death: (c, t) => { note(c, t, 170, 0.6, { to: 38, wave: 'sawtooth', vol: 0.17 }); note(c, t, 121, 0.5, { to: 41, wave: 'square', vol: 0.06 }); hiss(c, t, 0.22, { at: 0.3, vol: 0.24, freq: 700, to: 140 }); },
  grunt: (c, t) => { note(c, t, 165, 0.18, { to: 96, wave: 'sawtooth', vol: 0.14 }); hiss(c, t, 0.1, { vol: 0.12, freq: 900, to: 300 }); },
  gate: (c, t) => { hiss(c, t, 0.7, { vol: 0.16, freq: 260, to: 520 }); note(c, t, 62, 0.65, { to: 74, wave: 'sawtooth', vol: 0.1 }); hiss(c, t, 0.08, { at: 0.66, vol: 0.24, freq: 800, to: 200 }); },
  lever: (c, t) => { hiss(c, t, 0.05, { vol: 0.22, freq: 1800, kind: 'bandpass' }); note(c, t, 210, 0.09, { at: 0.05, to: 110, wave: 'square', vol: 0.09 }); note(c, t, 55, 0.6, { at: 0.12, wave: 'sawtooth', vol: 0.09 }); },
  check: (c, t) => run(c, t, [784, 784], 0.11, 0.08, { wave: 'square', vol: 0.06 }),
  take: (c, t) => { note(c, t, 200, 0.07, { to: 140, wave: 'sine', vol: 0.22 }); note(c, t, 520, 0.06, { at: 0.04, vol: 0.12 }); },
};

/**
 * For a game that acts when the finger comes down: a phone lets sound start only from a finished touch, so the click
 * after it calls this. It wakes the sounds if the phone held them back; otherwise it does nothing.
 */
export function wakeSound() { if (on && idle && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }

/** Plays one of the games' sounds, if the sounds are on. Safe to call from anywhere and as often as a game likes. */
/** Told of every sound a game asks for, also while the sounds are off: 'over' and 'win' mark the end of a game. */
const heard = new Set<(name: Sfx) => void>();
export const onSfx = (f: (name: Sfx) => void) => { heard.add(f); return () => { heard.delete(f); }; };

export function sfx(name: Sfx, n = 1) {
  for (const f of heard) f(name);
  if (!on || typeof AudioContext === 'undefined') return;
  const now = performance.now();
  if (now - (last.get(name) ?? -1e9) < GAP) return;
  last.set(name, now);
  played.push(name);
  if (played.length > 400) played.splice(0, 200);
  try {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = VOLUME;
      out.connect(ctx.destination);
    }
    const c = ctx;
    if (idle) clearTimeout(idle);
    idle = setTimeout(sleep, IDLE);
    const go = () => { if (on && c.state === 'running') MAKE[name](c, c.currentTime + 0.005, n); };
    if (c.state === 'running') go();
    else c.resume().then(go).catch(() => {});
  } catch {
    /* no audio device, or the browser keeps sound back until the first touch */
  }
}
