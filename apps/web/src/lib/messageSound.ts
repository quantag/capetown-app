// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { audioClaimed } from './audioSession';
import { getSkin, type Skin } from './theme';

/**
 * The short sound of a new message while the app is open. Every skin has its own; Classic has none, as before.
 * All are made here with Web Audio: no files, nothing copied from another app. The switch is in Settings,
 * Notifications and Sounds, and is kept on this device. A call or a playing message is never disturbed.
 */
const KEY = 'capetown.messagesound';
export const messageSoundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setMessageSound(on: boolean) {
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* not kept then */ }
}
/** [start, length, from Hz, to Hz, loudness, wave] */
type Note = readonly [number, number, number, number, number, OscillatorType];
const SOUND: Partial<Record<Skin, readonly Note[]>> = {
  // Two drops of water.
  breeze: [[0, 0.09, 620, 1050, 0.10, 'sine'], [0.09, 0.16, 930, 1400, 0.08, 'sine']],
  // A wooden knock and a small bird.
  meadow: [[0, 0.05, 420, 300, 0.12, 'triangle'], [0.07, 0.07, 1900, 2500, 0.035, 'sine'], [0.16, 0.09, 2100, 1800, 0.035, 'sine']],
  // A toy spring: boing, up and down, and a hiccup.
  y2k: [[0, 0.13, 180, 520, 0.09, 'square'], [0.13, 0.12, 520, 240, 0.08, 'square'], [0.31, 0.06, 660, 990, 0.07, 'square']],
  // A terminal: two clicks of the relay and a beep.
  retro: [[0, 0.012, 90, 60, 0.15, 'square'], [0.05, 0.012, 90, 60, 0.12, 'square'], [0.09, 0.11, 960, 960, 0.05, 'square']],
  // Glass: a high fifth that fades slowly.
  modern: [[0, 0.5, 1175, 1175, 0.06, 'sine'], [0.06, 0.6, 1760, 1760, 0.045, 'sine'], [0, 0.2, 587, 587, 0.04, 'triangle']],
};
/** The sounds played so far, newest last (read by tests). */
export const played: Skin[] = [];
(globalThis as any).__capetownMessageSounds = played;

let ctx: AudioContext | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let last = -1e9;
export function messageSound(skin: Skin = getSkin(), asked = false) {
  const notes = SOUND[skin];
  const now = performance.now();
  // Not more than one in a moment: a busy group would rattle.
  if (!notes || typeof AudioContext === 'undefined' || (!asked && (!messageSoundOn() || audioClaimed() || now - last < 1200))) return;
  last = now;
  played.push(skin);
  if (played.length > 100) played.splice(0, 50);
  try {
    const c = (ctx ??= new AudioContext());
    clearTimeout(idle);
    // The audio sleeps again a moment later, so nothing of ours stays open.
    idle = setTimeout(() => { if (c.state === 'running') c.suspend().catch(() => {}); }, 1500);
    const go = () => {
      if (c.state !== 'running' || performance.now() - now > 800) return; // held back until a much later touch: too late
      for (const [at, d, from, to, vol, wave] of notes) {
        const t = c.currentTime + 0.01 + at, o = c.createOscillator(), g = c.createGain();
        o.type = wave;
        o.frequency.setValueAtTime(from, t);
        if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + d);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.008, d / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + d + 0.02);
      }
    };
    if (c.state === 'running') go(); else c.resume().then(go).catch(() => {});
  } catch { /* no audio device */ }
}
