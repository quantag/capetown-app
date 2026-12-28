// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { claimAudio } from '../audioSession';
import { isGuest, needAccount } from '../guest';
import { pitch, type Heard } from './pitch';

/** The microphone while the Tuner listens. What it hears is looked at here, on the device, and then dropped: nothing is recorded, kept or sent. */
export interface Ear {
  /** The note that sounds now, between these pitches, or null. Notes below about 55 Hz need the longer piece. */
  hear(low: number, high: number): Heard | null;
  stop(): void;
}

/** About 85 ms of sound: more than two periods of the lowest string of a guitar, and fresh enough for a needle. */
const SHORT_S = 0.085;

export async function listen(): Promise<Ear> {
  // The public pages may not use a microphone at all (Permissions-Policy of gatecape.com).
  if (isGuest()) throw needAccount('Listening through the microphone works with a free GateCape account.');
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') throw new Error("This browser can't listen here.");
  // Nothing that cleans up a voice: it would take a long note for noise and turn it down.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    .catch((e) => { throw new Error(e?.name === 'NotAllowedError' ? 'Allow the microphone, so that the Tuner can hear the string.' : e?.name === 'NotFoundError' ? 'No microphone was found.' : `The microphone can't be used: ${e?.message ?? e}`); });
  const release = claimAudio('play-and-record');
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch (e) { release(); stream.getTracks().forEach((t) => t.stop()); throw e; }
  const meter = ctx.createAnalyser(), rate = ctx.sampleRate;
  // The long piece is twice the short one, rounded up to what the browser offers.
  const short = 2 ** Math.ceil(Math.log2(rate * SHORT_S));
  meter.fftSize = Math.min(32768, short * 2); meter.smoothingTimeConstant = 0;
  ctx.createMediaStreamSource(stream).connect(meter);
  void ctx.resume().catch(() => {});
  const buf = new Float32Array(meter.fftSize);
  let over = false;
  return {
    hear(low, high) {
      if (over) return null;
      meter.getFloatTimeDomainData(buf);
      const need = Math.ceil((rate / low) * 2.6);
      return pitch(need > short ? buf : buf.subarray(buf.length - short), rate, low, high);
    },
    stop() {
      if (over) return;
      over = true; release(); stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => {});
    },
  };
}
