// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { onServer } from '../ssh/once';
import { COMMAND, parse, type Inside } from './inside';

/** The look inside a server, through the SSH client (lib/ssh/once.ts), on the person's press. */
export function look(sshId: string, say: (text: string) => void): { done: Promise<Inside>; stop: () => void } {
  const { done, stop } = onServer(sshId, COMMAND, { who: 'the Monitor', what: 'To look inside', can: 'look inside' }, say);
  return { stop, done: done.then((r) => { const got = parse(r.out); if (!got) throw new Error('The server answered, but not as a Linux server does.'); return got; }) };
}
