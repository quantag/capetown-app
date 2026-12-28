// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from 'react';
import type { Engine } from './engine';

/**
 * The account a tool's window works for. In the messenger that is the engine (lib/engine.ts names itself here when it
 * starts). On the public pages there is no account: there lib/guestHost.ts puts a stand-in here that knows nobody and
 * asks for the sign-in when something needs an account.
 *
 * A window that also opens on the public pages takes `engine` and `useEngine` from this file, never from lib/engine or
 * ui/App: one such import there would bring the whole messenger into the public page (e2e/tools-try.mjs checks it).
 * Types of lib/engine may be imported anywhere, as types.
 */
export let engine: Engine;
export const setEngine = (e: Engine) => { engine = e; };
export function useEngine(): number {
  return useSyncExternalStore((l) => engine.subscribe(l), () => engine.version);
}
