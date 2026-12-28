// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { allowed, workUrl, type Remote, type Service } from './remote';
import type { Ask, Reply } from './types';
import type { Work } from './worker';

/**
 * The page's side of the worker that reads repositories (worker.ts). The worker has no network: what it asks for comes
 * here, is held against the open repository's own addresses (remote.ts, allowed), and goes out through a Door, which is
 * there only while an action of the person runs that needs the server. Pushing needs a door of its own.
 */
export interface Door {
  /** Whether git-receive-pack may be asked for: only while a push runs that the person pressed. */
  pushing: boolean;
  /** One request of git, with only the headers of HEADERS. */
  go: (service: Service, first: boolean, headers: [string, string][], body: Uint8Array) => Promise<Reply>;
  close: () => void;
}
/** What of the worker's headers goes out. It cannot set any other. */
const HEADERS: Record<string, string> = { 'content-type': 'Content-Type', accept: 'Accept', 'git-protocol': 'Git-Protocol' };
export const headersOf = (h: Record<string, string>): [string, string][] => Object.entries(h).flatMap(([k, v]) => { const n = Object.hasOwn(HEADERS, k.toLowerCase()) ? HEADERS[k.toLowerCase()] : undefined; return n && /^[\x20-\x7e]{1,200}$/.test(String(v)) ? [[n, String(v)] as [string, string]] : []; });

/** `code`: 'denied', 'behind', 'large', 'unsafe', 'older', 'stopped', … (worker.ts, words). */
export class GitError extends Error { constructor(message: string, public code?: string) { super(message); } }
export const stopped = () => new GitError('Stopped.', 'stopped');
type Calls = { [K in keyof Work]: Work[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never };
export type Say = (text: string, part?: number) => void;
/** An action that is not done by then has met a repository that is made to keep it busy. */
const LIMIT_MS = 12 * 60_000;

export class Engine {
  private w: Worker;
  private n = 0;
  private waiting = new Map<number, { ok: (r: any) => void; bad: (e: Error) => void }>();
  private door: Door | null = null;
  private late: ReturnType<typeof setTimeout> | undefined;
  /** Why nothing can be asked of it any more: it was stopped. */
  over: Error | null = null;
  say: Say = () => {};
  /** The work of the worker, called as if it were here. */
  readonly do: Calls;

  constructor(readonly remote: Remote) {
    this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.w.onmessage = (e: MessageEvent<any>) => this.heard(e.data);
    this.w.onerror = () => this.end(new GitError('Git could not be started here, or ran out of memory.'));
    this.do = new Proxy({} as Calls, { get: (_t, what: string) => (...args: unknown[]) => this.call(what, args) });
  }
  private call(what: string, args: unknown[]): Promise<any> {
    if (this.over) return Promise.reject(this.over);
    return new Promise((ok, bad) => {
      const id = ++this.n;
      this.waiting.set(id, { ok, bad });
      this.late ??= setTimeout(() => this.end(new GitError('This took too long, so it was stopped.')), LIMIT_MS);
      this.w.postMessage({ id, what, args });
    });
  }
  private heard(d: any): void {
    if (d.done !== undefined) {
      const w = this.waiting.get(d.done);
      this.waiting.delete(d.done);
      if (!this.waiting.size) { clearTimeout(this.late); this.late = undefined; }
      if (d.bad) w?.bad(new GitError(String(d.bad.text), d.bad.code)); else w?.ok(d.r);
    } else if (d.ask) void this.asked(d.ask as Ask, Number(d.n));
    else if (typeof d.say === 'string') this.say(d.say.slice(0, 200), typeof d.part === 'number' ? Math.min(1, Math.max(0, d.part)) : undefined);
  }
  private async asked(a: Ask, n: number): Promise<void> {
    const door = this.door, answer = (x: { reply: Reply } | { bad: string }) => { if (!this.over) this.w.postMessage({ answer: n, ...x }, 'reply' in x ? [x.reply.body.buffer as ArrayBuffer] : []); };
    const may = door && allowed(this.remote, String(a.method), String(a.url), door.pushing);
    if (!door || !may) return answer({ bad: 'This request does not belong to the open repository, so it was not sent.' });
    try { answer({ reply: await door.go(may.service, may.first, headersOf(a.headers ?? {}), a.body instanceof Uint8Array ? a.body : new Uint8Array(0)) }); } catch (e: any) { answer({ bad: String(e?.message ?? e) }); }
  }
  /** Lets the worker reach the server while `f` runs, and no longer. */
  async through<T>(door: Door, f: () => Promise<T>): Promise<T> {
    if (this.door) throw new Error('Something else is on its way already.');
    this.door = door;
    try { return await f(); } finally { this.door = null; door.close(); }
  }
  /** Stops at once, whatever it does. After that it is gone; the repository is opened anew from the Disk. */
  end(why: Error = stopped()): void {
    if (this.over) return;
    this.over = why;
    clearTimeout(this.late);
    this.w.terminate(); this.door?.close();
    for (const x of this.waiting.values()) x.bad(why);
    this.waiting.clear();
  }
  begin(): Promise<void> { return this.do.start(workUrl(this.remote)) as Promise<void>; }
}
