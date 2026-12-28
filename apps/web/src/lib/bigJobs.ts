// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from 'react';
import { ApiError } from './api';
import { bigConfig, downloadBig, dropBig, markSent, newBigUpload, uploadBig, type BigConfig, type BigUpload } from './bigFile';
import { uuid } from './bytes';
import { APPLE } from './emoji';
import { engine, type Message } from './engine';
import { keepFile } from './keepFile';

/** Large files on their way. They go on while other chats are open, but only as long as the app is. */
export interface SendJob { id: string; convId: string; up: BigUpload; caption?: string; p: number; error?: string; tried?: boolean; stop: AbortController }
export interface GetJob { p: number; error?: string; stop: AbortController; ready?: Blob }

const sends = new Map<string, SendJob>(), gets = new Map<string, GetJob>();
const heard = new Set<() => void>();
let version = 0;
const tell = () => { version++; heard.forEach((f) => f()); };
/** Draws again whenever a large file moves on. */
export const useBigJobs = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => version);

const running = () => [...sends.values()].some((j) => !j.error) || [...gets.values()].some((j) => !j.error && !j.ready);
addEventListener('beforeunload', (e) => { if (running()) e.preventDefault(); });
/** Keeps the screen on meanwhile, where the browser can: a phone that goes to sleep stops the transfer. */
let lock: Promise<WakeLockSentinel | null> | null = null;
const awake = () => {
  const on = running();
  if (on && !lock) lock = navigator.wakeLock?.request('screen').catch(() => null) ?? Promise.resolve(null);
  else if (!on && lock) { void lock.then((l) => l?.release().catch(() => {})); lock = null; }
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lock = null; awake(); } });

export const bigSetup = (): BigConfig | null => bigConfig(engine.config);
/** True for a file that our own server would not take and Share-IT does. */
export const isBig = (f: File): boolean => { const c = bigSetup(); return !!c && f.size > c.over; };

export const sendJobs = (convId: string): SendJob[] => [...sends.values()].filter((j) => j.convId === convId);
export function sendBig(convId: string, file: File, caption?: string): void {
  const job: SendJob = { id: uuid(), convId, up: newBigUpload(file, engine.uploadTtl(convId)), caption, p: 0, stop: new AbortController() };
  sends.set(job.id, job);
  void run(job);
}
async function run(job: SendJob): Promise<void> {
  job.error = undefined;
  awake(); tell();
  try {
    const cfg = bigSetup();
    if (!cfg) throw new Error('Large files cannot be sent right now.');
    const ref = await uploadBig(cfg, job.up, job.stop.signal, (p) => { job.p = p; tell(); });
    job.stop.signal.throwIfAborted();
    const again = !!job.tried;
    job.tried = true;
    await markSent(job.up.fileId, true);
    try { await engine.sendFile(job.convId, ref, job.caption, false, { id: job.id }); } catch (e) {
      // A clear refusal means it is not in the chat. Anything else leaves that open, and the file stays.
      if (!again && e instanceof ApiError && e.status < 500) { job.tried = false; await markSent(job.up.fileId, false); }
      throw e;
    }
    sends.delete(job.id);
  } catch (e: any) {
    if (sends.has(job.id)) job.error = e?.message || 'The file was not sent.';
  }
  awake(); tell();
}
export const retrySend = (job: SendJob) => { if (job.error) void run(job); };
export function cancelSend(job: SendJob): void {
  sends.delete(job.id);
  job.stop.abort(new Error('Cancelled'));
  if (!job.tried) dropBig(bigSetup(), job.up.fileId).catch(console.warn);
  awake(); tell();
}

// Downloads are kept by the id of the message, not by the id in the file: that one is the sender's to choose, and with
// somebody else's it would show, and save, one person's file under another one's message.
export const getJob = (m: Message): GetJob | undefined => gets.get(m.id);
export function cancelGet(m: Message): void { const j = gets.get(m.id); gets.delete(m.id); j?.stop.abort(new Error('Cancelled')); awake(); tell(); }
/** Saves what was downloaded (iPhone: only right after a press, so the file waits for one). */
export async function saveReady(m: Message): Promise<void> {
  const j = gets.get(m.id);
  if (!j?.ready || !m.file) return;
  await keepFile(j.ready, m.file.name);
  gets.delete(m.id); tell();
}

/**
 * Downloads a large file. Where the browser can write into a file the person chose (Chrome, Edge), it goes there piece
 * by piece; elsewhere the browser gathers the pieces and saves them at the end.
 */
export async function getBig(m: Message): Promise<void> {
  const f = m.file!;
  const now = gets.get(m.id);
  if (now && !now.error) return;
  const job: GetJob = { p: 0, stop: new AbortController() };
  gets.set(m.id, job); tell();
  let out: { write(b: Uint8Array<ArrayBuffer>): Promise<void>; close(): Promise<void>; abort(): Promise<void> } | null = null;
  try {
    const cfg = bigSetup();
    if (!cfg) throw new Error('This server does not take part in sending large files.');
    const pick = (window as any).showSaveFilePicker;
    if (pick) {
      try { out = await (await pick.call(window, { suggestedName: f.name })).createWritable(); } catch (e: any) {
        if (e?.name === 'AbortError') { gets.delete(m.id); tell(); return; }
        // A name or a place the browser does not like: saved the ordinary way.
      }
    }
    awake();
    const parts: Blob[] = [];
    await downloadBig(cfg, f, job.stop.signal, async (b) => { if (out) await out.write(b); else parts.push(new Blob([b])); }, (p) => { job.p = p; tell(); });
    if (out) await out.close();
    else {
      job.ready = new Blob(parts, { type: 'application/octet-stream' });
      if (!(APPLE && matchMedia('(pointer: coarse)').matches)) { await saveReady(m); }
    }
    if (out) gets.delete(m.id);
  } catch (e: any) {
    await out?.abort().catch(() => {});
    if (gets.get(m.id) === job) job.error = e?.message || 'The file was not downloaded.';
  }
  awake(); tell();
}
