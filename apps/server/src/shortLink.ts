// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { config } from './config.js';

/**
 * The short address for profile links (gcape.me/<username>, set up by deploy/short-domain.sh) is only a redirect on
 * the web server. The app shows and copies it only while it works, so that nobody shares a dead link: this server
 * asks it now and then, over https with the certificate checked, and it must send a made-up name on to the
 * messenger's own address for that name. Nothing of a real person is asked for, and the address gets no say in
 * anything: it is in no list of origins and the answer is only compared.
 */
const EVERY = 10 * 60_000, PROBE = 'gatecape_probe';
let works = false, asked = 0, asking = false;

async function ask(fetchIt: typeof fetch): Promise<boolean> {
  const { host, to } = config.shortLink;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return false;
  try {
    const r = await fetchIt(`https://${host}/${PROBE}`, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    return r.status === 302 && r.headers.get('location') === `${to}/@${PROBE}`;
  } catch { return false; }
}

/** Whether the short address worked when last asked. Never waits: the answer of a moment ago is given, and a new one fetched behind it. */
export function shortLinkWorks(fetchIt: typeof fetch = fetch, now = Date.now()): boolean {
  if (!config.shortLink.host) return false;
  if (!asking && now - asked >= EVERY) {
    asking = true; asked = now;
    void ask(fetchIt).then((ok) => { if (ok !== works) console.log(`short link: ${config.shortLink.host} ${ok ? 'works' : 'does not answer as it must'}`); works = ok; }).finally(() => { asking = false; });
  }
  return works;
}
