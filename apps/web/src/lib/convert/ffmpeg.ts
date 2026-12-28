// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import { CORE } from './core';
import { extOf, ffmpegArgs, type Format, type Kind, type Options } from './formats';
import type { Job, Told } from './worker';

/**
 * Videos, sound and the picture formats a browser does not write: FFmpeg does them, on the device, in a worker of its
 * own (./worker.ts). The file goes from the window to that worker and back, and nowhere else.
 */
/** Above this a file is not taken: FFmpeg in a browser has 2 GB of memory for everything. */
export const FILE_MAX = 2_000_000_000;
export const canFfmpeg = (): boolean => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';

/** What FFmpeg said, in words for the person. */
function why(told: Extract<Told, { t: 'error' }>): string {
  const log = told.log.join('\n');
  if (told.message === 'load') return 'The converter could not be loaded. Check the connection and try again.';
  if (told.message === 'memory' || /Cannot allocate memory|out of memory|Cannot enlarge memory/i.test(log)) return 'This file is too large to convert on this device. A smaller size or a computer may do it.';
  if (/Invalid data found|moov atom not found|Unknown format|could not find codec parameters|Error opening input/i.test(log)) return 'This file cannot be read: it is damaged, or in a format the converter does not know.';
  if (/does not contain any stream|Output file does not contain|matches no streams/i.test(log)) return 'There is nothing in this file to make that format from, for example no sound.';
  if (/Decoder .* not found|Decoding requested, but no decoder/i.test(log)) return 'The converter does not know how this file is packed.';
  return 'This file could not be converted.';
}

export interface Run { done: Promise<Blob>; stop: () => void }
/** Starts FFmpeg on one file. `part` hears 0 to 1; before the first number the program is still being loaded. */
export function convertMedia(file: Blob, name: string, f: Format, o: Options, source: Kind, part: (p: number | null) => void): Run {
  // The public pages may not run WebAssembly (their Content-Security-Policy).
  if (isGuest()) return { done: Promise.reject(needAccount('Videos and sound are converted in GateCape, with a free account. Pictures and text work right here.')), stop: () => {} };
  const from = `in.${extOf(name).replace(/[^a-z0-9]/g, '') || 'bin'}`, to = `out.${f.ext}`;
  const job: Job = { core: new URL(CORE.dir, location.href).href, start: CORE.start, file, from, to, args: ffmpegArgs(from, to, f, o, source) };
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let stopped = false, end: (e: Error) => void = () => {};
  const done = new Promise<Blob>((ok, bad) => {
    end = bad;
    w.onmessage = ({ data }: MessageEvent<Told>) => {
      if (data.t === 'ready') part(0);
      else if (data.t === 'progress') part(data.part);
      else if (data.t === 'done') { w.terminate(); ok(new Blob([data.bytes], { type: f.mime })); }
      else { w.terminate(); console.warn('ffmpeg:', data.log.slice(-12).join('\n')); bad(new Error(why(data))); }
    };
    w.onerror = (e) => { w.terminate(); if (!stopped) bad(new Error(/memory/i.test(e.message ?? '') ? 'This file is too large to convert on this device. A smaller size or a computer may do it.' : 'The converter could not be loaded. Check the connection and try again.')); };
    w.postMessage(job);
  });
  return { done, stop: () => { stopped = true; w.terminate(); const e = new Error('Stopped.'); e.name = 'AbortError'; end(e); } };
}
