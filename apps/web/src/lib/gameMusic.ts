// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { GameId } from '../ui/GameKit';
import { audioClaimed, onAudioClaim } from './audioSession';
import { onSfx } from './gameSound';
import type { TuneId } from './music/tunes';

/**
 * The music behind the games: one tune for every game (some share one), FM synthesis like the consoles and sound cards of old (lib/music).
 * No audio files: the tune is computed on the device, in a worker of its own that is only fetched when a game is
 * open with the music on, and then played as one loop, which costs the game nothing.
 *
 * It keeps its place: well below the sounds of the game; silent while the game is paused, over, or not on the
 * screen; silent during a call, a game's voice call, a recording or a voice message (all of them claim the audio,
 * lib/audioSession.ts). The app stays "ambient", so on an iPhone it mixes with another app's music and never stops
 * it. The note button in the head of the window turns it off for all games; the choice is kept on this device.
 */
const TUNE: Record<GameId, TuneId> = {
  volley: 'beach', buggies: 'surf', cellars: 'cellar', ahoy: 'shanty', homeguard: 'tiptoe', kingdoms: 'castle', empires: 'castle',
  bricks: 'arcade', blocks: 'arcade', pit: 'arcade', python: 'hop', maze: 'hop', coconuts: 'hop', trains: 'hop', pizza: 'hop', penguins: 'hop',
  rooftops: 'chase', claim: 'chase', bomber: 'chase', skyguard: 'sortie', rotors: 'sortie', salvo: 'sortie',
  builder: 'still', doubles: 'still', mines: 'still', sudoku: 'still', fives: 'still', crates: 'still', hanoi: 'still', fashion: 'hop',
  solitaire: 'salon', preferans: 'salon', chess: 'salon', checkers: 'salon', reversi: 'salon',
};
/** Where one thinks, the music stays further back. */
const SOFT: TuneId[] = ['still', 'salon'];

const KEY = 'capetown.gamemusic';
let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* no storage here: music stays on */ }
const listeners = new Set<(on: boolean) => void>();
export const musicOn = () => on;
export function setMusic(v: boolean) {
  on = v;
  try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* not kept then */ }
  for (const f of listeners) f(v);
}
/** Tells every open game window when the music is turned on or off. Returns the function that stops it. */
export function onMusic(f: (on: boolean) => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

/** A tune's mean level is 0.13 (fm.ts), so this puts it some decibels under a usual sound of a game. */
const VOLUME = 0.22, FADE = 0.35;
/** The end of a game has the stage for itself this long (ms). */
const HUSH = 3500;

/** A game that counts down: the tune begins anew with the count, and its band comes in when the game does. */
const CUE: Partial<Record<GameId, { count: string; go: string }>> = { buggies: { count: 'count', go: 'race' } };

/**
 * A tune for a special end of a game, heard once from its beginning while the window says so (data-<game>="dance").
 * It is computed when the window says that such an end is near (data-encore="near"), so that it starts on the beat.
 */
const ENCORE: Partial<Record<GameId, TuneId>> = { coconuts: 'fiesta' };

/** What the music does now, for tests. */
const state = { game: '', playing: false, encore: false, level: () => 0 };
if (import.meta.env.DEV) (globalThis as unknown as { __capetownMusic?: unknown }).__capetownMusic = state;

function compute(id: TuneId): { done: Promise<{ rate: number; intro: number; left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> }>; stop: () => void } {
  const w = new Worker(new URL('./music/worker.ts', import.meta.url), { type: 'module' });
  return {
    done: new Promise((yes, no) => { w.onmessage = (e) => { yes(e.data); w.terminate(); }; w.onerror = () => { no(new Error('no music')); w.terminate(); }; w.postMessage(id); }),
    stop: () => w.terminate(),
  };
}

/**
 * Plays a game's tune while its window `win` is open. The window says by itself how the game stands: data-<game> is
 * "paused" or "over" in the games that can be paused. Returns the function that ends the music.
 */
export function playMusic(game: GameId, win: HTMLElement): () => void {
  const id = TUNE[game], loud = SOFT.includes(id) ? VOLUME * 0.7 : VOLUME;
  if (typeof AudioContext === 'undefined' || typeof Worker === 'undefined') return () => {};
  let ctx: AudioContext | null = null, out: GainNode | null = null, src: AudioBufferSourceNode | null = null, job: ReturnType<typeof compute> | null = null, tune: { buf: AudioBuffer; intro: number } | null = null;
  let encore: { buf: AudioBuffer; intro: number } | null = null, encoreJob: ReturnType<typeof compute> | null = null;
  let live = true, failed = false, hushed = false, playing = false, stood = '', hush: ReturnType<typeof setTimeout> | undefined, sleep: ReturnType<typeof setTimeout> | undefined;
  state.game = game;

  const wanted = () => {
    const s = win.dataset[game];
    return live && on && !failed && !hushed && !document.hidden && !audioClaimed() && s !== 'paused' && s !== 'over' && s !== '';
  };
  const make = () => {
    if (job || src) return;
    job = compute(id);
    job.done.then(({ rate, intro, left, right }) => {
      job = null;
      if (!live) return;
      ctx ??= new AudioContext({ latencyHint: 'playback' });
      const buf = ctx.createBuffer(2, left.length, rate);
      buf.copyToChannel(left, 0); buf.copyToChannel(right, 1);
      out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
      tune = { buf, intro };
      from(CUE[game] && win.dataset[game] === CUE[game].go ? intro : 0);
      void ctx.suspend().catch(() => {});
      update();
    }).catch(() => { job = null; failed = true; });
  };
  const prepare = () => {
    const extra = ENCORE[game];
    if (!extra || encore || encoreJob || !on || !ctx || win.dataset.encore !== 'near') return;
    encoreJob = compute(extra);
    encoreJob.done.then(({ rate, left, right }) => {
      if (!live || !ctx) return;
      const buf = ctx.createBuffer(2, left.length, rate); buf.copyToChannel(left, 0); buf.copyToChannel(right, 1); encore = { buf, intro: 0 };
    }).catch(() => { /* the dance goes on to the usual tune */ });
  };
  /** Lets the tune sound from this second on; the encore only once. */
  const from = (at: number, t = tune) => {
    if (!ctx || !out || !t) return;
    src?.stop(); state.encore = t === encore;
    src = ctx.createBufferSource(); src.buffer = t.buf; src.loop = t !== encore; src.loopStart = t.intro; src.loopEnd = t.buf.duration;
    src.connect(out); src.start(0, at);
  };
  const stands = () => {
    const now = win.dataset[game] ?? '', cue = CUE[game], was = stood;
    stood = now;
    if (cue && now !== was && tune) {
      if (now === cue.count) from(0);
      else if (now === cue.go && was === cue.count) from(tune.intro);
      // A new race after a finished one does not wait for the silence to pass.
      if (now === cue.count) { hushed = false; clearTimeout(hush); }
    }
    if (now !== was && now === 'dance' && encore) { hushed = false; clearTimeout(hush); from(0, encore); }
    else if (state.encore && was === 'dance' && now !== 'over') from(tune?.intro ?? 0);
    else if (state.encore && was === 'over' && now !== 'over') from(tune?.intro ?? 0);
    update();
  };
  const fade = (to: number) => { if (!ctx || !out) return; const g = out.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + FADE); };
  const update = () => {
    const want = wanted();
    if (want && !src) return make();
    prepare();
    if (!ctx || want === playing) return;
    playing = want; state.playing = want;
    clearTimeout(sleep);
    if (want) { void ctx.resume().catch(() => {}); fade(loud); }
    else {
      // Fades, then the audio sleeps, and the tune goes on from the same place later. A call or a hidden page is not kept waiting.
      if (document.hidden || audioClaimed()) { out!.gain.cancelScheduledValues(0); out!.gain.value = 0; void ctx.suspend().catch(() => {}); return; }
      fade(0);
      sleep = setTimeout(() => { if (!playing) void ctx?.suspend().catch(() => {}); }, FADE * 1000 + 50);
    }
  };
  state.level = () => (playing && ctx?.state === 'running' ? out!.gain.value : 0);

  // A phone holds sound back until a touch has ended, and after a call an iPhone may leave the audio "interrupted".
  const wake = () => { if (playing && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}); };
  const watch = new MutationObserver(stands);
  watch.observe(win, { attributes: true, attributeFilter: [`data-${game}`, 'data-encore'] });
  const offs = [
    onMusic(update), onAudioClaim(update),
    onSfx((s) => {
      if (s !== 'over' && s !== 'win') return;
      hushed = true; update();
      clearTimeout(hush); hush = setTimeout(() => { hushed = false; update(); }, HUSH);
    }),
  ];
  document.addEventListener('visibilitychange', update);
  window.addEventListener('pointerup', wake, true); window.addEventListener('keydown', wake, true);
  stands();
  return () => {
    live = false; playing = false; state.playing = false; state.game = ''; state.level = () => 0;
    clearTimeout(hush); clearTimeout(sleep); watch.disconnect(); offs.forEach((f) => f()); job?.stop(); encoreJob?.stop(); state.encore = false;
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('pointerup', wake, true); window.removeEventListener('keydown', wake, true);
    void ctx?.close().catch(() => {});
  };
}
