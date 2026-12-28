// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Taken } from '../lib/files/device';

/**
 * The person's Disk for an app that opens and saves files, beside the files of the device (lib/files/device.ts). The
 * app calls `open` or `save` and puts `window` at the end of its own outermost element, or beside it. It calls this
 * once, in the component that lives as long as the app's window, and hands it on to its parts: the Disk's key is let go
 * when that component goes. The windows and everything of
 * the Disk (ui/DiskFiles.tsx, lib/disk) are fetched at the first call.
 *
 * With no account (`guest`, the public pages) `on` is false: the app shows no Disk there.
 */
const DiskOpen = lazy(() => import('./DiskFiles').then((m) => ({ default: m.DiskOpen })));
const DiskSave = lazy(() => import('./DiskFiles').then((m) => ({ default: m.DiskSave })));

export interface OpenWish {
  /** Which files the app can open, by name and by what the Disk says they are. The others are counted, not listed. */
  fits?: (name: string, type: string) => boolean;
  /** Files larger than this are shown but cannot be chosen. */
  maxBytes?: number;
  /** More than one file at a time, at most this many. */
  many?: number;
}
export interface SaveWish { name: string; /** Made when the person presses Save, not before. */ make: () => Blob | Promise<Blob> }
type Job = { kind: 'open'; wish: OpenWish; done: (t: Taken) => void } | { kind: 'save'; wish: SaveWish; done: (path: string | null) => void };
const NONE: Taken = { files: [], refused: [] };

/** For `fits`: by the endings of a list as a file input takes it, ".docx,.odt". */
export const byEnding = (list: string) => { const ends = list.split(',').map((x) => x.trim().toLowerCase()).filter((x) => x.startsWith('.')); return (name: string) => ends.some((e) => name.toLowerCase().endsWith(e)); };

export interface DiskDoor {
  on: boolean;
  /** Lets the person choose files on their Disk. Nothing chosen: no files. */
  open: (wish?: OpenWish) => Promise<Taken>;
  /** Lets the person choose a folder and a name, and puts the file there. Gives where it is ("/Work/plan.docx"), or null when they chose nothing. */
  save: (name: string, make: SaveWish['make']) => Promise<string | null>;
  /** Whoever asked is gone: the window closes with nothing chosen. */
  cancel: () => void;
  window: ReactNode;
}
export function useDisk(guest = false): DiskDoor {
  const [job, setJob] = useState<Job | null>(null);
  const now = useRef<Job | null>(null), used = useRef(false);
  const drop = (j: Job | null) => { if (j?.kind === 'open') j.done(NONE); else j?.done(null); };
  const start = useCallback((j: Job) => { drop(now.current); now.current = j; used.current = true; setJob(j); }, []);
  // The app is closed: whoever still waits is answered, and the Disk's key is let go.
  useEffect(() => () => { drop(now.current); now.current = null; if (used.current) void import('../lib/disk/files').then((m) => m.closeDisk()); }, []);
  const open = useCallback((wish: OpenWish = {}) => new Promise<Taken>((done) => start({ kind: 'open', wish, done })), [start]);
  const save = useCallback((name: string, make: SaveWish['make']) => new Promise<string | null>((done) => start({ kind: 'save', wish: { name, make }, done })), [start]);
  const cancel = useCallback(() => { const j = now.current; now.current = null; if (j) { setJob(null); drop(j); } }, []);
  /** The window has an answer, or was closed without one. */
  const end = (j: Job, answer: () => void) => { if (now.current !== j) return; now.current = null; setJob(null); answer(); };
  return {
    on: !guest, open, save, cancel,
    // A press in the window must not reach the app behind it, which would close.
    window: job && <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}><Suspense fallback={null}>{job.kind === 'open'
      ? <DiskOpen wish={job.wish} onTaken={(t) => end(job, () => job.done(t))} onClose={() => end(job, () => job.done(NONE))} />
      : <DiskSave wish={job.wish} onSaved={(s) => end(job, () => job.done(s.path))} onClose={() => end(job, () => job.done(null))} />}</Suspense></div>,
  };
}
