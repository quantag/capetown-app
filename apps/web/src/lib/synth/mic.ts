// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { claimAudio } from '../audioSession';
import { MIC_RATE, MIC_SECONDS, packMic } from './sound';

export interface MicTake { /** Loudness now, 0..1. */ level(): number; /** Seconds so far. */ time(): number; stop(): Promise<string>; cancel(): void }

/**
 * Records a short sound for the Mic instrument. Unlike a voice message, nothing is cleaned out of it: a clap or a
 * whistle would be taken for noise. Silence before and after is cut off and the sound is made as loud as the others.
 */
export async function recordMic(onFull: () => void): Promise<MicTake> {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't record here.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    .catch((e) => { throw new Error(e?.name === 'NotAllowedError' ? 'Allow the microphone to record a sound.' : `Can't start recording: ${e?.message ?? e}`); });
  const mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  let rec: MediaRecorder;
  try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128_000 }); } catch (e: any) { stream.getTracks().forEach((t) => t.stop()); throw new Error(`Can't start recording: ${e?.message ?? e}`); }
  const chunks: Blob[] = [], release = claimAudio('play-and-record'), ctx = new AudioContext(), meter = ctx.createAnalyser(), buf = new Float32Array(256);
  meter.fftSize = 256; ctx.createMediaStreamSource(stream).connect(meter);
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(500);
  const began = performance.now(), full = setTimeout(onFull, MIC_SECONDS * 1000);
  const clean = () => { clearTimeout(full); release(); ctx.close().catch(() => {}); stream.getTracks().forEach((t) => t.stop()); };
  return {
    level: () => { meter.getFloatTimeDomainData(buf); return Math.min(1, buf.reduce((a, x) => Math.max(a, Math.abs(x)), 0)); },
    time: () => (performance.now() - began) / 1000,
    cancel: () => { rec.onstop = null; if (rec.state !== 'inactive') rec.stop(); clean(); },
    stop: () => new Promise<string>((ok, fail) => {
      rec.onstop = async () => {
        clean();
        try {
          const c = new OfflineAudioContext(1, MIC_RATE, MIC_RATE), b = await c.decodeAudioData(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer());
          ok(packMic(trim(b)));
        } catch (e: any) { fail(e instanceof Quiet ? e : new Error('This recording could not be used. Try again.')); }
      };
      if (rec.state === 'inactive') rec.onstop(new Event('stop')); else rec.stop();
    }),
  };
}
class Quiet extends Error {}

/** One channel, without the silence at both ends, and loud. */
export function trim(b: Pick<AudioBuffer, 'length' | 'numberOfChannels' | 'getChannelData'>): Float32Array {
  const n = b.length, d = new Float32Array(n);
  for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] += x[i] / b.numberOfChannels; }
  const top = d.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
  if (top < 0.004) throw new Quiet('Nothing was heard. Come closer to the microphone and try again.');
  const gate = top * 0.06; let from = 0, to = n;
  while (from < to && Math.abs(d[from]) < gate) from++;
  while (to > from && Math.abs(d[to - 1]) < gate) to--;
  from = Math.max(0, from - Math.floor(MIC_RATE * 0.01)); to = Math.min(n, to + Math.floor(MIC_RATE * 0.06), from + MIC_RATE * MIC_SECONDS);
  const out = d.slice(from, to), fade = Math.min(out.length >> 1, 200);
  for (let i = 0; i < out.length; i++) out[i] *= (0.95 / top) * Math.min(1, i / 60, (out.length - 1 - i) / fade);
  return out;
}
