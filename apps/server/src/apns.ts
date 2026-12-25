// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { connect, type ClientHttp2Session } from 'node:http2';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';

/**
 * Apple's push service (APNs), for the iPhone app (apps/ios). An app cannot receive web push, only this.
 *
 * What travels through Apple is as empty as the web push is: that there is something, or that a call is ringing and
 * the call's random id. No name, no chat, no text. The app fetches and decrypts the rest itself.
 */
export type ApnsResult = 'sent' | 'gone' | 'failed';
export interface ApnsMessage {
  token: string;
  /** `voip` rings the phone's own call screen; it must be used for calls only, or iOS stops delivering it. */
  type: 'alert' | 'voip';
  payload: object;
  /** A newer notice with the same mark replaces the older one on the screen. */
  collapse?: string;
  /** How long Apple may keep it for a phone that is off or offline, in seconds. */
  ttl: number;
}
export interface ApnsOptions { key: string; keyId: string; teamId: string; topic: string; host?: string }

/** Device tokens are hex; their length may change, says Apple, so it is only bounded. */
export const APNS_TOKEN = /^[0-9a-f]{64,200}$/;

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** The ticket Apple asks for: signed with the account's push key, good for an hour. */
export function apnsTicket(key: KeyObject, keyId: string, teamId: string, now = Date.now()): string {
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(now / 1000) }));
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64url(sig)}`;
}

export class Apns {
  private key: KeyObject;
  private session: ClientHttp2Session | null = null;
  private ticket = { text: '', at: 0 };

  constructor(private o: ApnsOptions) {
    this.key = createPrivateKey(o.key);
    if (this.key.asymmetricKeyType !== 'ec') throw new Error('APNS_KEY is not an Apple push key');
  }

  private auth(): string {
    // Apple refuses tickets older than an hour, and a new one more often than every 20 minutes.
    if (Date.now() - this.ticket.at > 45 * 60_000) this.ticket = { text: apnsTicket(this.key, this.o.keyId, this.o.teamId), at: Date.now() };
    return this.ticket.text;
  }

  private open(): ClientHttp2Session {
    if (this.session && !this.session.closed && !this.session.destroyed) return this.session;
    const s = connect(this.o.host ?? 'https://api.push.apple.com');
    const drop = () => { if (this.session === s) this.session = null; };
    s.on('error', drop); s.on('close', drop);
    // Apple asks to move on: what is under way finishes here, the next message opens a new connection.
    s.on('goaway', () => { drop(); s.close(); });
    s.setTimeout(10 * 60_000, () => { drop(); s.close(); });
    s.unref();
    return (this.session = s);
  }

  async send(m: ApnsMessage): Promise<ApnsResult> {
    try {
      const { status, reason } = await this.post(m);
      if (status === 200) return 'sent';
      // The app was removed, or the token belongs to an older installation.
      if (status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') return 'gone';
      if (reason === 'ExpiredProviderToken') this.ticket.at = 0;
      console.warn('apns refused a message', status, reason);
      return 'failed';
    } catch (e: any) {
      console.warn('apns did not answer', e?.code ?? e?.message);
      return 'failed';
    }
  }

  private post(m: ApnsMessage): Promise<{ status: number; reason: string }> {
    return new Promise((resolve, reject) => {
      const req = this.open().request({
        ':method': 'POST',
        ':path': `/3/device/${m.token}`,
        authorization: `bearer ${this.auth()}`,
        'apns-topic': m.type === 'voip' ? `${this.o.topic}.voip` : this.o.topic,
        'apns-push-type': m.type,
        'apns-priority': '10',
        'apns-expiration': String(m.ttl > 0 ? Math.floor(Date.now() / 1000) + m.ttl : 0),
        ...(m.collapse ? { 'apns-collapse-id': m.collapse } : {}),
      });
      let status = 0, text = '';
      req.setEncoding('utf8');
      req.setTimeout(10_000, () => req.destroy(new Error('timeout')));
      req.on('response', (h) => { status = Number(h[':status']); });
      req.on('data', (d: string) => { if (text.length < 1000) text += d; });
      req.on('error', reject);
      req.on('end', () => {
        let reason = '';
        try { reason = String(JSON.parse(text).reason ?? ''); } catch { /* empty on success */ }
        resolve({ status, reason });
      });
      req.end(JSON.stringify(m.payload));
    });
  }

  close() { this.session?.close(); this.session = null; }
}
