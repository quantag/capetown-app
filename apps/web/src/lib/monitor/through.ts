// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { tunnelOf } from '../vpn/keys';
import { standing, type Tunnel } from '../vpn/line';
import type { Machine, Mark } from './store';

/**
 * The check of a server that is reached through one of the person's VPN profiles. GateCape's server cannot reach
 * such a machine, and the keys of the VPN are in the Vault, so this check is made here, on the device, through the
 * tunnel of the profile (lib/vpn/line.ts). It does what the server's check does: one connection to the entry's own
 * address and port, a wait for the greeting of an SSH server, and nothing sent.
 *
 * Only a press opens the Vault. A check that the Monitor starts by itself (`press` false) uses a tunnel only if one
 * stands already, and only the tunnel of the profile that this entry names; with none it does nothing and says so.
 */
const WAIT_MS = 10_000, HELLO_MAX = 4096;

/** Null: not checked, because no tunnel stands and nobody pressed. Throws when the VPN itself could not be connected: that says nothing about the server. */
export async function checkThrough(w: Machine & { via: string }, press: boolean, say: (what: string) => void): Promise<Mark | null> {
  const t: Tunnel | null = press ? await tunnelOf(w.via, say) : await standing(w.via);
  if (!t) return null;
  const began = Date.now(), at = () => Math.floor(Date.now() / 1000);
  return new Promise<Mark>((done, fail) => {
    let over = false, got = '', close = () => {};
    const end = (m: Mark) => { if (over) return; over = true; clearTimeout(late); close(); done(m); };
    const late = setTimeout(() => end({ t: at(), level: 'bad', note: got ? 'Something answers at this port, but not as an SSH server.' : 'No answer within 10 seconds, through the VPN.' }), WAIT_MS);
    const data = (b: Uint8Array) => {
      got += String.fromCharCode(...b.subarray(0, HELLO_MAX));
      const line = /^SSH-[\x20-\x7e]{1,120}(?=\r?\n)/m.exec(got)?.[0];
      if (line) return end({ t: at(), level: 'ok', ms: Date.now() - began, hello: line });
      if (got.length >= HELLO_MAX || (got.length >= 4 && !/(^|\n)(S|SS|SSH|SSH-)/.test(got) && !got.includes('\n'))) end({ t: at(), level: 'bad', note: 'Something answers at this port, but not as an SSH server.' });
    };
    t.connect(w.host, w.port, data, () => end({ t: at(), level: 'bad', note: got ? 'Something answers at this port, but not as an SSH server.' : 'The connection through the VPN ended before the server greeted.' }))
      .then((c) => { close = () => c.close(); if (over) c.close(); }, (e: Error) => {
        // The tunnel fell: nothing is known about the server.
        if (t.ended) { over = true; clearTimeout(late); fail(new Error(t.ended)); return; }
        end({ t: at(), level: 'bad', note: e.message });
      });
  });
}
