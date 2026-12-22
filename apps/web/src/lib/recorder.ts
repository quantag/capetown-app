// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { claimAudio } from './audioSession';
/**
 * Voice and round-video recording with MediaRecorder. iPhones record MP4 (AAC/H.264) and Chrome can too, so MP4 is
 * preferred because every browser plays it; WebM/Opus is the fallback where the browser can't write MP4.
 */
export type RecKind = 'voice' | 'round';
export interface Recording { blob: Blob; mime: string; dur: number; wave: number[] }
export interface ActiveRecording {
  kind: RecKind;
  stream: MediaStream;
  startedAt: number;
  /** Current loudness 0..1, for the live meter. */
  level(): number;
  stop(): Promise<Recording>;
  cancel(): void;
}

export const ROUND_MAX_SECONDS = 60;
export const VOICE_MAX_SECONDS = 15 * 60;
const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];

const pick = (types: string[]) => types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? '';
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/** Squeezes loudness samples into `n` bars of 0..31 for the bubble's waveform. */
export function bars(samples: number[], n = 40): number[] {
  if (!samples.length) return new Array(n).fill(2);
  const max = Math.max(0.05, ...samples);
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i * samples.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * samples.length) / n));
    return Math.max(1, Math.min(31, Math.round((Math.max(...samples.slice(a, b)) / max) * 31)));
  });
}

export async function startRecording(kind: RecKind): Promise<ActiveRecording> {
  if (!canRecord()) throw new Error("This browser can't record here.");
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: kind === 'round' ? { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 }, aspectRatio: 1, frameRate: { ideal: 30, max: 30 } } : false,
    })
    .catch((e) => {
      throw new Error(e?.name === 'NotAllowedError' ? `Allow the ${kind === 'round' ? 'camera and microphone' : 'microphone'} to record.` : `Can't start recording: ${e?.message ?? e}`);
    });
  const mime = pick(kind === 'round' ? VIDEO_TYPES : AUDIO_TYPES);
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000, ...(kind === 'round' ? { videoBitsPerSecond: 900_000 } : {}) });
  } catch (e: any) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error(`Can't start recording: ${e?.message ?? e}`);
  }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  // Loudness meter (also gives the waveform).
  const samples: number[] = [];
  let level = 0;
  let ctx: AudioContext | null = null;
  let meter: ReturnType<typeof setInterval> | undefined;
  try {
    ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(an);
    const buf = new Uint8Array(an.fftSize);
    meter = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
      level = peak;
      samples.push(peak);
    }, 60);
  } catch {
    /* no meter: flat waveform */
  }
  const startedAt = Date.now();
  rec.start(1000);
  const releaseAudio = claimAudio('play-and-record');
  const cleanup = () => {
    releaseAudio();
    clearInterval(meter);
    ctx?.close().catch(() => {});
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    kind,
    stream,
    startedAt,
    level: () => level,
    stop: () =>
      new Promise<Recording>((ok, fail) => {
        const dur = (Date.now() - startedAt) / 1000;
        rec.onstop = () => {
          cleanup();
          const type = (rec.mimeType || mime || (kind === 'round' ? 'video/webm' : 'audio/webm')).split(';')[0];
          const blob = new Blob(chunks, { type });
          blob.size ? ok({ blob, mime: type, dur, wave: bars(samples) }) : fail(new Error('Nothing was recorded.'));
        };
        rec.onerror = () => { cleanup(); fail(new Error('Recording failed.')); };
        rec.state === 'inactive' ? rec.onstop!(new Event('stop')) : rec.stop();
      }),
    cancel: () => {
      rec.onstop = null;
      if (rec.state !== 'inactive') rec.stop();
      cleanup();
    },
  };
}
