// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import * as webpush from 'web-push';
import { config } from './config.js';
import { pool } from './db.js';
import { Apns } from './apns.js';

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
export const woken: { device: string; kind: string; call?: string }[] = [];

const a = config.apns;
// A key that cannot be read must not keep the whole server from starting: the iPhone app gets no push then.
const apns = (() => {
  if (!a.key || !a.keyId || !a.teamId) return null;
  try { return new Apns(a); } catch (e) { console.error('Apple push is off: the key in APNS_KEY cannot be used.', (e as Error).message); return null; }
})();
/** The server can reach the iPhone app. */
export const nativePushOn = () => !!apns;

const NATIVE_TEXT = { activity: 'New activity', reminder: 'Something you scheduled is due.', test: 'Test notification. Notifications work on this device.', call: 'Incoming call' };
type Kind = keyof typeof NATIVE_TEXT;
type Outcome = 'sent' | 'off' | 'no-subscription' | 'gone' | 'failed';

/** The iPhone app of this device, or null when the device is not one. A call rings; everything else is a notice. */
async function pushNative(deviceId: string, kind: Kind, callId?: string): Promise<Outcome | null> {
  const { rows } = await pool.query(
    `SELECT p.alert, p.voip FROM native_push p JOIN devices d ON d.id=p.device_id JOIN users u ON u.id=d.user_id
      WHERE p.device_id=$1 AND NOT COALESCE(u.suspended_until > now(), false)`, [deviceId]);
  const s = rows[0];
  if (!s) return null;
  if (!apns) return 'off';
  const ring = kind === 'call' && !!callId && !!s.voip;
  const token: string | null = ring ? s.voip : s.alert;
  if (!token) return 'no-subscription';
  const r = await apns.send(ring
    // A ring is worth nothing later: Apple tries for as long as the call rings.
    ? { token, type: 'voip', ttl: 40, payload: { aps: {}, call: callId } }
    : { token, type: 'alert', ttl: kind === 'call' ? 40 : 3600, collapse: `capetown-${kind}`,
        payload: { aps: { alert: { title: 'CapeTown', body: NATIVE_TEXT[kind] }, sound: 'default', 'thread-id': 'capetown', ...(kind === 'call' ? { 'interruption-level': 'time-sensitive' } : {}) } } });
  if (r === 'gone') await pool.query(`UPDATE native_push SET ${ring ? 'voip' : 'alert'}=NULL WHERE device_id=$1 AND ${ring ? 'voip' : 'alert'}=$2`, [deviceId, token]);
  return r;
}

/**
 * Content-free wake-up push. The service worker pulls and decrypts itself. `call`: somebody is calling; only the
 * iPhone app makes a difference of it (its phone rings), a browser is told of "activity" as before.
 */
export async function pushWake(deviceId: string, kind: Kind = 'activity', callId?: string): Promise<Outcome> {
  if (config.devLogin) { woken.push({ device: deviceId, kind: kind === 'call' ? 'activity' : kind, ...(kind === 'call' ? { call: callId } : {}) }); if (woken.length > 1000) woken.shift(); }
  const native = await pushNative(deviceId, kind, callId);
  if (native) return native;
  if (!enabled) return 'off';
  // Nothing is pushed to a suspended account; its subscription stays for when the suspension ends.
  const { rows } = await pool.query(
    `SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN devices d ON d.id=p.device_id JOIN users u ON u.id=d.user_id
      WHERE p.device_id=$1 AND NOT COALESCE(u.suspended_until > now(), false)`, [deviceId]);
  const s = rows[0];
  if (!s) return 'no-subscription';
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ t: kind === 'call' ? 'activity' : kind }), {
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
