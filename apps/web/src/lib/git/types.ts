// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** What the page and the worker say to each other. Types only. */
export interface Ask { url: string; method: string; headers: Record<string, string>; body: Uint8Array }
export interface Reply { status: number; reason: string; headers: Record<string, string>; body: Uint8Array }
export interface Author { name: string; email: string }
export interface BranchInfo { name: string; oid: string }
export interface Entry { oid: string; mode: string }
export interface TreeChange { path: string; was: Entry | null; now: Entry | null }
/** A path and what is there now: an object of the repository, or bytes. Null: nothing. */
export interface Change { path: string; to: { mode: string; oid?: string; bytes?: Uint8Array } | null }
export interface CommitInfo { oid: string; message: string; name: string; email: string; at: number; parents: string[] }
/** `clash`: text files where both changed the same lines; they carry marks. `odd`: what cannot be joined line by line. */
export type Merged = { how: 'none' | 'forward' | 'apart' } | { how: 'both'; files: Change[]; clash: string[]; odd: string[] };
export type StateFiles = [string, Uint8Array][];
