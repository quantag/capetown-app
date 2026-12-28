// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The note of a string, to tune by ear: a short plucked sound. It has overtones on purpose: the small loudspeaker of
 * a phone cannot play the low notes of a guitar or a bass themselves, and the ear finds the note from the overtones.
 */
let ctx: AudioContext | null = null;
let last: { gain: GainNode; end: number } | null = null;
export const TONE_S = 2.4;

/** Plays it. Must be called from a press: a browser starts no sound by itself. */
export function pluck(hz: number): void {
  if (typeof AudioContext === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    // The note before this one stops quickly, so that two strings never sound against each other.
    if (last && last.end > now) { last.gain.gain.cancelScheduledValues(now); last.gain.gain.setTargetAtTime(0, now, 0.02); }
    const out = ctx.createGain(), low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.setValueAtTime(Math.min(9000, hz * 14), now); low.frequency.exponentialRampToValueAtTime(Math.min(6000, Math.max(700, hz * 5)), now + TONE_S);
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.5, now + 0.006); out.gain.exponentialRampToValueAtTime(0.001, now + TONE_S);
    for (const [type, gain] of [['triangle', 0.8], ['sawtooth', hz < 120 ? 0.5 : 0.22]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = hz; g.gain.value = gain;
      o.connect(g).connect(low); o.start(now); o.stop(now + TONE_S + 0.05);
    }
    low.connect(out).connect(ctx.destination);
    last = { gain: out, end: now + TONE_S };
  } catch { /* no sound then */ }
}
/** Whether a note of ours still sounds: the microphone would hear it. */
export const sounding = (): boolean => !!ctx && !!last && last.end - 1.2 > ctx.currentTime;
export function hush(): void {
  if (ctx && last) { try { last.gain.gain.cancelScheduledValues(ctx.currentTime); last.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch { /* gone */ } last = null; }
}
