// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { RoomServiceClient } from 'livekit-server-sdk';
import { config } from './config.js';

/**
 * Removes devices from running calls. A LiveKit join token stays valid until it expires, so a device
 * that was revoked, or taken out of a chat, is disconnected from the room here. Media stays unreadable
 * to it anyway once the others move to the next MLS epoch; this closes the connection itself.
 */
let client: RoomServiceClient | null = null;
export function rooms(): RoomServiceClient {
  // The room API speaks HTTP on the same address as the signalling WebSocket.
  client ??= new RoomServiceClient(config.livekit.apiUrl || config.livekit.url.replace(/^ws/, 'http'), config.livekit.apiKey, config.livekit.apiSecret);
  return client;
}

/** One pass over the running calls: how many of the devices were found, and how many of those could not be removed. */
export interface KickPass { found: number; removed: number; failed: number }

/** `identities` are LiveKit participant names, "userId:deviceId". With a conversation id, only that chat's calls. */
export async function kickPass(identities: string[], conversationId?: string): Promise<KickPass> {
  const res: KickPass = { found: 0, removed: 0, failed: 0 };
  if (!identities.length) return res;
  const wanted = new Set(identities);
  for (const room of await rooms().listRooms()) {
    if (conversationId && !room.name.startsWith(`${conversationId}.`)) continue;
    for (const p of await rooms().listParticipants(room.name)) {
      if (!wanted.has(p.identity)) continue;
      res.found++;
      await rooms().removeParticipant(room.name, p.identity).then(() => res.removed++, () => res.failed++);
    }
  }
  return res;
}

/** Kept for callers that only want one try. */
export async function kickFromCalls(identities: string[], conversationId?: string): Promise<number> {
  return (await kickPass(identities, conversationId)).removed;
}

export interface KickLog { info: (o: object, msg: string) => void; warn: (o: object, msg: string) => void; error: (o: object, msg: string) => void }

/**
 * When the passes run, in seconds after the request. The first ones retry a call server that did not answer.
 * The later ones are there because a join token that was issued before the removal still works until it expires
 * (config.callTokenSeconds): a device that comes back with it is removed again. The last pass is after that
 * moment, so its result is the final word.
 */
export function kickSchedule(tokenTtlSeconds = config.callTokenSeconds): number[] {
  const end = tokenTtlSeconds + 30;
  return [0, 3, 15, 60, 180, 420].filter((s) => s < end).concat(end);
}

/**
 * Removes devices from running calls and makes sure of the result: retries when the call server fails, looks
 * again until the old join tokens have run out, and writes one line with the outcome. Runs in the background and
 * never throws. The log carries counts only, never who or which chat.
 */
export function kickUntilGone(
  identities: string[], conversationId: string | undefined, log: KickLog,
  opts: { schedule?: number[]; pass?: typeof kickPass; done?: (r: { removed: number; ok: boolean }) => void } = {},
): void {
  if (!identities.length) return void opts.done?.({ removed: 0, ok: true });
  const schedule = opts.schedule ?? kickSchedule(), pass = opts.pass ?? kickPass;
  let removed = 0, errors = 0, lastClean = false, i = 0;
  const step = async () => {
    const last = i === schedule.length - 1;
    try {
      const r = await pass(identities, conversationId);
      removed += r.removed;
      lastClean = r.found === 0;
      if (r.failed) { errors++; log.warn({ failed: r.failed, pass: i + 1 }, 'could not remove a device from a running call; trying again'); }
      else if (r.found && i > 0) log.warn({ removed: r.removed, pass: i + 1 }, 'a removed device was in a call again (old join token); removed again');
    } catch (e: any) {
      errors++; lastClean = false;
      log.warn({ err: String(e?.message ?? e), pass: i + 1 }, 'call server did not answer while removing devices; trying again');
    }
    if (!last) { i++; return void setTimeout(run, (schedule[i]! - schedule[i - 1]!) * 1000).unref(); }
    if (lastClean) { if (removed) log.info({ removed, errors }, 'removed devices from running calls; confirmed gone'); }
    else log.error({ removed, errors, devices: identities.length }, 'ALERT removed devices may still be in a call: the last check did not confirm they are gone');
    opts.done?.({ removed, ok: lastClean });
  };
  // Nothing thrown in a pass may leave this function: it runs on a timer, outside any request.
  const run = () => { step().catch(() => opts.done?.({ removed, ok: false })); };
  setTimeout(run, schedule[0]! * 1000).unref();
}
