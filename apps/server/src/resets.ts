// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { config } from './config.js';
import { pool } from './db.js';
import { notify } from './hub.js';
import { pushWake } from './push.js';
import type { Session } from './auth.js';

/**
 * Waiting period for an identity reset ("I lost my other devices").
 *
 * A reset replaces the account's identity key and signs out every other device, and a Google sign-in
 * alone can ask for it. So when the account still has approved devices, the first request only
 * schedules the reset: every device of the account is told at once and any approved device can cancel
 * it, which also signs out the session that asked. The same session completes the reset after the
 * waiting period. An account with no approved device left has nobody to warn and resets at once, and
 * so does a caller who proved a strong factor (passkey or recovery code).
 */
export interface PendingReset { pending: true; requestedAt: string; effectiveAt: string; mine: boolean }

async function approvedDevices(userId: string): Promise<string[]> {
  const { rows } = await pool.query('SELECT id FROM devices WHERE user_id=$1 AND revoked_at IS NULL AND cert IS NOT NULL', [userId]);
  return rows.map((r) => r.id as string);
}

async function current(userId: string) {
  // A request nobody completed within a week after it became possible is forgotten.
  await pool.query(`DELETE FROM identity_resets WHERE user_id=$1 AND effective_at < now() - interval '7 days'`, [userId]);
  const { rows } = await pool.query('SELECT session_hash, requested_at, effective_at, effective_at <= now() AS due FROM identity_resets WHERE user_id=$1', [userId]);
  return rows[0] as { session_hash: Buffer; requested_at: Date; effective_at: Date; due: boolean } | undefined;
}

const view = (r: { session_hash: Buffer; requested_at: Date; effective_at: Date }, s: Session): PendingReset =>
  ({ pending: true, requestedAt: r.requested_at.toISOString(), effectiveAt: r.effective_at.toISOString(), mine: r.session_hash.equals(s.tokenHash) });

export async function pendingReset(s: Session): Promise<PendingReset | { pending: false }> {
  const r = await current(s.userId);
  return r ? view(r, s) : { pending: false };
}

/**
 * Called by POST /identity/reset before anything changes. Returns null when the reset may run now,
 * otherwise the pending request to answer with (nothing was changed).
 */
export async function resetGate(s: Session, opts: { strong?: boolean } = {}): Promise<PendingReset | null> {
  const devices = await approvedDevices(s.userId);
  if (opts.strong || config.resetDelaySeconds <= 0 || !devices.length) {
    await pool.query('DELETE FROM identity_resets WHERE user_id=$1', [s.userId]);
    return null;
  }
  let r = await current(s.userId);
  if (r && r.due && r.session_hash.equals(s.tokenHash)) {
    await pool.query('DELETE FROM identity_resets WHERE user_id=$1', [s.userId]);
    return null;
  }
  if (!r) {
    await pool.query(
      `INSERT INTO identity_resets (user_id, session_hash, effective_at) VALUES ($1,$2, now() + make_interval(secs => $3))
       ON CONFLICT (user_id) DO NOTHING`,
      [s.userId, s.tokenHash, config.resetDelaySeconds],
    );
    r = (await current(s.userId))!;
    // Tell every device of the account now: online ones over the socket, the others by a wake-up push.
    for (const d of devices) {
      notify(d, { t: 'devices-changed' });
      pushWake(d).catch(() => {});
    }
  }
  return view(r, s);
}

/** An approved device cancels the pending reset; the session that asked for it is signed out. */
export async function cancelReset(userId: string): Promise<boolean> {
  const { rows } = await pool.query('DELETE FROM identity_resets WHERE user_id=$1 RETURNING session_hash', [userId]);
  if (!rows[0]) return false;
  await pool.query('DELETE FROM sessions WHERE token_hash=$1 AND user_id=$2 AND device_id IS NULL', [rows[0].session_hash, userId]);
  for (const d of await approvedDevices(userId)) notify(d, { t: 'devices-changed' });
  return true;
}
