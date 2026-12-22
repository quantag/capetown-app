// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Redis } from 'ioredis';
import { config } from './config.js';

/**
 * Delivers "something changed for device X" events to WebSocket connections,
 * across server instances when REDIS_URL is set.
 */
type Listener = (event: HubEvent) => void;
export type HubEvent = { t: 'inbox' } | { t: 'typing'; conversationId: string; userId: string } | { t: 'devices-changed' } | { t: 'link-used' } | { t: 'revoked' } | { t: 'suspended' };

const local = new Map<string, Set<Listener>>();
let pub: Redis | null = null;
let sub: Redis | null = null;
const CHANNEL = 'capetown:hub';

export async function startHub(): Promise<void> {
  if (!config.redisUrl) return;
  pub = new Redis(config.redisUrl);
  sub = new Redis(config.redisUrl);
  await sub.subscribe(CHANNEL);
  sub.on('message', (_ch, raw) => {
    const { deviceId, event } = JSON.parse(raw) as { deviceId: string; event: HubEvent };
    deliverLocal(deviceId, event);
  });
}

function deliverLocal(deviceId: string, event: HubEvent): void {
  for (const l of local.get(deviceId) ?? []) l(event);
}

export function isOnlineLocally(deviceId: string): boolean {
  return (local.get(deviceId)?.size ?? 0) > 0;
}

export function notify(deviceId: string, event: HubEvent): void {
  if (pub) pub.publish(CHANNEL, JSON.stringify({ deviceId, event }));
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
  pub?.set(`capetown:seen:${deviceId}`, '1', 'EX', 60);
}
/** The device's last connection here has closed: stop counting it as online at once, so the next message is pushed. */
export function markGone(deviceId: string): void {
  if (isOnlineLocally(deviceId)) return;
  lastSeen.delete(deviceId);
  pub?.del(`capetown:seen:${deviceId}`).catch(() => {});
}
export async function isOnline(deviceId: string): Promise<boolean> {
  if (isOnlineLocally(deviceId)) return true;
  if (pub) return (await pub.exists(`capetown:seen:${deviceId}`)) === 1;
  return false;
}
