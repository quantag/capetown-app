// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { onServer } from '../ssh/once';
import type { Command, Ran } from './store';

/** What a command may print before it is ended. */
const OUT_MAX = 4 * 1024 * 1024;
/** Runs a command of a project on its server, on a press. It passed if it ended with 0. What it prints as errors stands among the rest, in order. */
export function runCommand(c: Command, say: (text: string) => void): { done: Promise<Ran>; stop: () => void } {
  const began = Date.now(), { done, stop } = onServer(c.server, `exec 2>&1\n${c.command}`, { who: 'Projects', what: 'To run a command on', can: 'run commands there', max: OUT_MAX }, say);
  return {
    stop,
    done: done.then(
      (r) => ({ at: Date.now(), ok: r.status === 0, ...(r.status !== undefined ? { status: r.status } : {}), ms: Date.now() - began, out: r.out }),
      (e: Error) => ({ at: Date.now(), ok: false, ms: Date.now() - began, out: '', error: e.message })),
  };
}
