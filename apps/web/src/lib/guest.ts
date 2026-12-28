// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The public pages (gatecape.com/tools/...), where a tool is tried with no account. Everything there that would be
 * saved in an account or done through our server asks for the sign-in instead: needAccount() opens the question
 * (ui/AccountAsk.tsx) and gives the error to throw, whose text also fits a window's own error line.
 * The messenger never turns this on.
 */
let on = false;
const asks = new Set<(what: string) => void>();
/** Called once by the public pages before anything else. */
export const guestMode = (): void => { on = true; };
export const isGuest = (): boolean => on;
export class NeedAccount extends Error { constructor(what: string) { super(what); this.name = 'NeedAccount'; } }
export const NEEDS = 'This works with a free GateCape account.';
export function needAccount(what = NEEDS): NeedAccount {
  for (const f of [...asks]) try { f(what); } catch (e) { console.warn(e); }
  return new NeedAccount(what);
}
export const onNeedAccount = (f: (what: string) => void): (() => void) => { asks.add(f); return () => { asks.delete(f); }; };
