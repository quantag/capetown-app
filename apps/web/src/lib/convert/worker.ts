// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: GPL-2.0-or-later
//
// This file, unlike the rest of GateCape, is free software under the GNU General Public License, version 2 or
// (at your option) any later version: it is what loads and starts FFmpeg. It comes with no warranty. The licence:
// ./GPL-2.0.txt. It is served with FFmpeg's source, under /sources/ffmpeg-core-0.13.0/ of the site.

/**
 * The worker that FFmpeg runs in, one for each file. It gets the file and the words for FFmpeg, and answers with how
 * far it is and at last with the new file. The file is read where it lies (no copy in memory), and the worker is
 * thrown away afterwards, or when the person presses Stop: that is the only way to stop FFmpeg, and it leaves nothing behind.
 */
export interface Job { core: string; start: string; file: Blob; from: string; to: string; args: string[] }
export type Told = { t: 'ready' } | { t: 'progress'; part: number } | { t: 'done'; bytes: Uint8Array<ArrayBuffer> } | { t: 'error'; message: string; log: string[] };

const post = (m: Told, move: Transferable[] = []) => (self as unknown as { postMessage: (m: Told, t: Transferable[]) => void }).postMessage(m, move);

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const log: string[] = [];
  try {
    const create = (await import(/* @vite-ignore */ data.core + data.start)).default;
    const m = await create({ locateFile: (p: string) => data.core + p });
    m.setLogger(({ message }: { message: string }) => { log.push(message); if (log.length > 60) log.shift(); });
    m.setProgress(({ progress }: { progress: number }) => { if (progress >= 0 && progress <= 1) post({ t: 'progress', part: progress }); });
    post({ t: 'ready' });
    m.FS.mkdir('/in'); m.FS.mkdir('/out');
    m.FS.mount(m.FS.filesystems.WORKERFS, { blobs: [{ name: data.from, data: data.file }] }, '/in');
    const args = data.args.map((a) => (a === data.from ? `/in/${data.from}` : a === data.to ? `/out/${data.to}` : a));
    let ret = m.exec(...args);
    if (ret instanceof Promise) ret = await ret;
    const made = ret === 0 && m.FS.analyzePath(`/out/${data.to}`).exists ? (m.FS.readFile(`/out/${data.to}`) as Uint8Array) : null;
    if (!made?.length) return post({ t: 'error', message: 'ffmpeg', log });
    // A copy outside FFmpeg's own memory, which cannot be handed over.
    const bytes = new Uint8Array(made.length); bytes.set(made);
    post({ t: 'done', bytes }, [bytes.buffer]);
  } catch (e: any) {
    post({ t: 'error', message: /memory|allocat|Aborted\(OOM/i.test(String(e?.message ?? e)) ? 'memory' : e?.name === 'TypeError' || /import|fetch|load/i.test(String(e?.message)) ? 'load' : 'ffmpeg', log: [...log, String(e?.message ?? e)] });
  }
};
