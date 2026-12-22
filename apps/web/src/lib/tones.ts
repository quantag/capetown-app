// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { getPrefs } from './mediaPrefs';
import { APPLE } from './emoji';
import { claimAudio, hasAudioSession } from './audioSession';

/**
 * Call tones synthesised with Web Audio (no audio files):
 *  - ring:     incoming call, two short warbling bursts then a pause
 *  - ring-urgent: an urgent call, faster and higher bursts with shorter pauses
 *  - ring-quiet:  a quiet call, one soft two-note chime, played once
 *  - ringback: caller hears 440+480 Hz, 2 s on / 4 s off while the other side rings
 */
const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
type Tone = 'ring' | 'ring-urgent' | 'ring-quiet' | 'ringback';

let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let current: Tone | null = null;
let master: GainNode | null = null;
let release: (() => void) | null = null;

async function context(): Promise<AudioContext> {
  ctx ??= new AudioContext();
  const sink = getPrefs().audiooutput;
  if (sink && sink !== 'default' && 'setSinkId' in ctx) {
    await (ctx as any).setSinkId(sink).catch(() => {});
  }
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  return ctx;
}

function beep(c: AudioContext, freqs: number[], start: number, dur: number, gain = 0.12) {
  const g = c.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.02);
  g.gain.setValueAtTime(gain, start + dur - 0.03);
  g.gain.linearRampToValueAtTime(0, start + dur);
  g.connect(master ?? c.destination);
  for (const f of freqs) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(g);
    o.start(start);
    o.stop(start + dur);
  }
}

function pattern(c: AudioContext, tone: Tone) {
  const t = c.currentTime + 0.05;
  if (tone === 'ringback') {
    beep(c, [440, 480], t, 2, 0.08);
  } else if (tone === 'ring-urgent') {
    for (let i = 0; i < 3; i++) {
      const s = t + i * 0.36;
      for (let j = 0; j < 6; j++) beep(c, [j % 2 ? 1568 : 1175], s + j * 0.045, 0.045, 0.14);
    }
  } else if (tone === 'ring-quiet') {
    beep(c, [659], t, 0.35, 0.035);
    beep(c, [523], t + 0.3, 0.6, 0.035);
  } else {
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.5;
      for (let j = 0; j < 8; j++) beep(c, [j % 2 ? 1046 : 880], s + j * 0.05, 0.05, 0.1);
    }
  }
}

export async function playTone(tone: Tone) {
  if (current === tone) return;
  stopTone();
  current = tone;
  try {
    // A ringing call may take the audio over from other apps; the tone the caller hears too.
    release ??= claimAudio('playback');
    const c = await context();
    if (current !== tone) return;
    // Without an earlier touch the browser keeps the sound back: let the first touch during the ring start it.
    if (c.state !== 'running') {
      const go = () => { for (const e of EVENTS) window.removeEventListener(e, go, true); if (current) c.resume().catch(() => {}); };
      for (const e of EVENTS) window.addEventListener(e, go, true);
    }
    master = c.createGain();
    master.connect(c.destination);
    pattern(c, tone);
    if (tone !== 'ring-quiet') timer = setInterval(() => pattern(c, tone), tone === 'ringback' ? 6000 : tone === 'ring-urgent' ? 1600 : 3000);
    played.push(tone);
  } catch {
    /* autoplay blocked or no audio device */
  }
}

/** The tones started so far, newest last (read by tests). */
export const played: Tone[] = [];
(globalThis as any).__capetownTones = played;

export function stopTone() {
  current = null;
  if (timer) clearInterval(timer);
  timer = null;
  // Disconnecting the master gain cuts any burst that is still scheduled.
  master?.disconnect();
  master = null;
  // Give the audio back and go quiet, so music from another app is not held up by an idle audio context.
  release?.();
  release = null;
  if (ctx?.state === 'running') ctx.suspend().catch(() => {});
}

/**
 * Browsers (iOS above all) only let audio start after a user gesture. Resume the audio context on the first tap,
 * so an incoming call can ring later without one.
 */
export function unlockAudioOnGesture() {
  // On an iPhone or iPad nothing is started while idle: any audio activity there, even a silent one, can stop the
  // music of another app. A ring tone starts with the call itself (see playTone), aloud from the first touch.
  if (IOS) return;
  const unlock = () => {
    context()
      .then((c) => {
        if (APPLE && hasAudioSession()) {
          // Safari wants one real (silent) sound from a tap. The app is "ambient" now, so this mixes with other audio.
          const b = c.createBuffer(1, 1, 22050);
          const s = c.createBufferSource();
          s.buffer = b;
          s.connect(c.destination);
          s.start();
        }
        if (c.state === 'running') {
          for (const e of EVENTS) window.removeEventListener(e, unlock, true);
          if (!current) c.suspend().catch(() => {});
        }
      })
      .catch(() => {});
  };
  for (const e of EVENTS) window.addEventListener(e, unlock, true);
}
const EVENTS = ['pointerdown', 'touchend', 'keydown'] as const;
