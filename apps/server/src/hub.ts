// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Redis } from 'ioredis';
import { config } from './config.js';

/**
 * Delivers "something changed for device X" events to WebSocket connections,
 * across server instances when REDIS_URL is set.
 */
type Listener = (event: HubEvent) => void;
export type HubEvent = { t: 'inbox' } | { t: 'typing'; conversationId: string; userId: string } | { t: 'devices-changed' } | { t: 'link-used' } | { t: 'disk' } | { t: 'signins-changed'; what: 'added' | 'removed' } | { t: 'revoked' } | { t: 'suspended' } | { t: 'channel-join' } | { t: 'business' } | { t: 'seek-picked'; seat: string; by: string } | { t: 'seek-no'; seat: string };

const local = new Map<string, Set<Listener>>();
let pub: Redis | null = null;
let sub: Redis | null = null;
const CHANNEL = 'capetown:hub';

export async function startHub(): Promise<void> {
  if (!config.redisUrl) return;
  // A Redis that is down must not hold a request: what is asked of it fails at once (or after a second of
  // silence), the event is then given to the sockets of this node, and the device counts as not connected, so it
  // gets a push. The subscription comes back by itself when Redis does.
  pub = new Redis(config.redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: 1000 });
  sub = new Redis(config.redisUrl);
  await sub.subscribe(CHANNEL);
  // A Redis connection that drops reconnects by itself; without a listener its 'error' event is noise at best.
  pub.on('error', () => {});
  sub.on('error', () => {});
  sub.on('message', (_ch, raw) => {
    // Whatever is on the channel, a bad message must not end the process.
    try {
      const m = JSON.parse(raw) as { deviceId?: unknown; event?: unknown } | null;
      if (m && typeof m.deviceId === 'string' && m.event && typeof (m.event as { t?: unknown }).t === 'string') deliverLocal(m.deviceId, m.event as HubEvent);
    } catch { /* not ours */ }
  });
}

function deliverLocal(deviceId: string, event: HubEvent): void {
  // One listener (one socket) that fails must not stop the others, or the caller.
  for (const l of [...(local.get(deviceId) ?? [])]) { try { l(event); } catch { /* that socket is gone */ } }
}

export function isOnlineLocally(deviceId: string): boolean {
  return (local.get(deviceId)?.size ?? 0) > 0;
}

export function notify(deviceId: string, event: HubEvent): void {
  if (pub) pub.publish(CHANNEL, JSON.stringify({ deviceId, event })).catch(() => deliverLocal(deviceId, event));
  else deliverLocal(deviceId, event);
}

export function listen(deviceId: string, l: Listener): () => void {
  let set = local.get(deviceId);
  if (!set) local.set(deviceId, (set = new Set()));
  set.add(l);
  return () => {
    set!.delete(l);
    if (!set!.size) local.delete(deviceId);
  };
}

// Presence: devices seen recently (WebSocket heartbeat). Used to skip push.
const lastSeen = new Map<string, number>();
export function markSeen(deviceId: string): void {
  lastSeen.set(deviceId, Date.now());
  pub?.set(`capetown:seen:${deviceId}`, '1', 'EX', 60).catch(() => {});
}
/** The device's last connection here has closed: stop counting it as online at once, so the next message is pushed. */
export function markGone(deviceId: string): void {
  if (isOnlineLocally(deviceId)) return;
  lastSeen.delete(deviceId);
  pub?.del(`capetown:seen:${deviceId}`).catch(() => {});
}
export async function isOnline(deviceId: string): Promise<boolean> {
  if (isOnlineLocally(deviceId)) return true;
  if (pub) return (await pub.exists(`capetown:seen:${deviceId}`).catch(() => 0)) === 1;
  return false;
}
