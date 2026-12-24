// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import * as webpush from 'web-push';
import { config } from './config.js';
import { pool } from './db.js';

const enabled = Boolean(config.vapid.publicKey && config.vapid.privateKey);
if (enabled) webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);

// Web Push endpoints must belong to a browser push service, so the server never posts to other hosts.
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];
export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return PUSH_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}

/** For the browser tests only (the DEV_LOGIN route in api.ts): which devices the server decided to wake. */
export const woken: { device: string; kind: string }[] = [];

/** Content-free wake-up push. The service worker pulls and decrypts itself. */
export async function pushWake(deviceId: string, kind: 'activity' | 'reminder' | 'test' = 'activity'): Promise<'sent' | 'off' | 'no-subscription' | 'gone' | 'failed'> {
  if (config.devLogin) { woken.push({ device: deviceId, kind }); if (woken.length > 1000) woken.shift(); }
  if (!enabled) return 'off';
  // Nothing is pushed to a suspended account; its subscription stays for when the suspension ends.
  const { rows } = await pool.query(
    `SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN devices d ON d.id=p.device_id JOIN users u ON u.id=d.user_id
      WHERE p.device_id=$1 AND NOT COALESCE(u.suspended_until > now(), false)`, [deviceId]);
  const s = rows[0];
  if (!s) return 'no-subscription';
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ t: kind }), {
      TTL: 3600,
      urgency: 'high',
      timeout: 10_000,
    });
    return 'sent';
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) {
      await pool.query('DELETE FROM push_subscriptions WHERE device_id=$1', [deviceId]);
      return 'gone';
    }
    return 'failed';
  }
}

export const vapidPublicKey = () => config.vapid.publicKey;

/**
 * Sends the wake-ups whose moment has come and deletes them. Deleting and reading is one statement, so two API
 * instances never send the same one twice. Ones that are long overdue (the server was down) are dropped unsent.
 */
export async function sendDueWakeups(): Promise<void> {
  const { rows } = await pool.query(`DELETE FROM wakeups WHERE at <= now() RETURNING device_id, at > now() - interval '10 minutes' AS fresh`);
  const devices = new Set<string>(rows.filter((r) => r.fresh).map((r) => r.device_id));
  await Promise.all([...devices].map((d) => pushWake(d, 'reminder').catch(() => {})));
}
