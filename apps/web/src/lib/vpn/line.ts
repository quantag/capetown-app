// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import init, { Vpn } from './pkg/capetown_vpn.js';
import wasmUrl from './pkg/capetown_vpn_bg.wasm?url';
import { getToken } from '../api';
import { API_URL } from '../apiUrl';
import { plan, where, type Plan, type Secrets } from './ovpn';

/**
 * A tunnel into a person's own VPN, for the SSH client. The OpenVPN client runs here in the browser
 * (crates/vpn-wasm) and has a small network stack at the tunnel's end; GateCape's server only passes the encrypted
 * packets to the VPN server and back (apps/server/src/vpn.ts). It sits in the middle and could try to play the VPN
 * server: the check of the server's certificate against the profile is what stops that, so there is no way to connect
 * when that check fails.
 *
 * The tunnel belongs to what opened it. This file gives out connections only to its caller, by address and port;
 * nothing of the device's own traffic goes through, and no other part of the app can reach the tunnel: it is in no
 * global place, and `tunnelFor` is used by two parts only: the SSH client, and the Monitor for the check of a server
 * that names a profile (lib/monitor/through.ts: its own address and port, and the Vault only on a press).
 *
 * Several terminals to servers behind the same VPN share one tunnel. It ends a minute after the last of them.
 */
let ready: Promise<unknown> | null = null;
const load = () => (ready ??= init({ module_or_path: wasmUrl }).catch((e: unknown) => { ready = null; throw e; }));

const WHY: Record<string, string> = {
  unauthorized: 'GateCape did not open the line to the VPN: this account may not use it, or it was signed out.',
  admins: 'On this GateCape server only administrators may connect through a VPN.',
  busy: 'Too many VPN connections at once or in a short time. Please close one, or wait a minute and try again.',
  address: 'The profile\u2019s address of the VPN server is not one.',
  port: 'GateCape does not connect to this port.',
  name: 'There is no VPN server with the name in the profile.',
  private: 'GateCape does not connect to the VPN server\u2019s address. Only VPN servers that can be reached from the internet work here.',
  own: 'The VPN server is on the machine that GateCape itself runs on. Only its administrators may connect to it from here.',
  'not-yet': 'GateCape\u2019s server cannot open connections yet. Please try again in a few minutes.',
  unreachable: 'The VPN server does not answer at the address and port of the profile.',
  'not-vpn': 'Something answers at the VPN server\u2019s port, but not as an OpenVPN server does over TCP. The shared key of the profile (tls-auth, tls-crypt) may also be another one than the server\u2019s.',
  much: 'This is more than one account can move through a VPN here in a day.',
  quiet: 'Nothing came from the VPN server for some minutes, so the line was closed.',
  long: 'The VPN connection was open for as many hours as GateCape allows at a stretch. Please connect again.',
  protocol: 'The line to the VPN server was closed because something other than OpenVPN packets came through it.',
};
const IDLE_MS = 60_000, STEP_MS = 40, WAIT_MS = 30_000;
/** A machine behind a VPN is reached by its IPv4 address: names are not looked up inside the tunnel yet. */
export const isIPv4 = (h: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(h);

/** One TCP connection through the tunnel. */
export interface Through { write: (b: Uint8Array) => void; close: () => void }
interface Line { out: Uint8Array[]; data: (b: Uint8Array) => void; end: (why: string) => void; opened?: () => void; state: string }

export class Tunnel {
  private ws: WebSocket | null = null;
  private vpn: Vpn | null = null;
  private lines = new Map<number, Line>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private users = 0;
  /** Set once it is over, with the reason. */
  ended: string | null = null;
  /** The address the VPN server gave, and the cipher. */
  given = '';
  onEnd: (() => void) | null = null;

  /** Connects: tries the profile's servers in their order. Throws with the reason of the last one. */
  static async open(p: Plan, user: string, password: string, say: (what: string) => void): Promise<Tunnel> {
    await load();
    let last: unknown = new Error('The profile names no server.');
    for (const r of p.remotes.slice(0, 4)) {
      const t = new Tunnel();
      try {
        say(`Connecting to the VPN at ${where(r).replace(/ TCP$/, '')}\u2026`);
        await t.start(p, r.host, r.port, user, password);
        return t;
      } catch (e) {
        t.end((e as Error).message);
        last = e;
        // A refusal that another address would not change.
        if (/refused|not accepted|GateCape did not|administrators|Too many|more than one account/.test((e as Error).message)) break;
      }
    }
    throw last;
  }

  private start(p: Plan, host: string, port: number, user: string, password: string): Promise<void> {
    if (isGuest()) return Promise.reject(needAccount('The VPN connection goes from your device through GateCape to your VPN server, and that works with a free GateCape account.'));
    return new Promise((done, fail) => {
      const ws = (this.ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/vpn`));
      ws.binaryType = 'arraybuffer';
      const late = setTimeout(() => { this.end('The VPN server did not answer in time.'); }, WAIT_MS);
      const over = () => { clearTimeout(late); fail(new Error(this.ended ?? 'The VPN connection was lost.')); };
      ws.onopen = () => ws.send(JSON.stringify({ token: getToken(), host, port }));
      ws.onmessage = (e) => {
        if (this.ended) return;
        if (typeof e.data === 'string') {
          // The far end is reached: only now is the tunnel made, and its first packet goes out, alone.
          if (e.data === '{"t":"open"}' && !this.vpn) {
            try { this.vpn = new Vpn(p.ca, p.cert, p.key, p.wrap, p.wrapKey, p.direction, p.digest, user, password, p.name, p.prefix, p.prints, Date.now()); } catch (x) { return this.end((x as Error).message); }
            this.timer = setInterval(() => this.pump(), STEP_MS);
            this.pump();
          }
          return;
        }
        this.vpn?.feed(new Uint8Array(e.data), Date.now());
        this.pump();
        if (this.vpn?.state() === 'up' && !this.given) { this.given = this.vpn.given(); clearTimeout(late); this.rest(); done(); }
      };
      ws.onclose = (e) => { this.end(WHY[e.reason] ?? 'The line to the VPN server was lost.'); over(); };
      this.onEnd = over;
    });
  }

  /** Moves everything on: packets to the VPN server, bytes of the connections in both directions, their states. */
  private pump(): void {
    const vpn = this.vpn, ws = this.ws;
    if (!vpn || this.ended) return;
    const send = () => { const out = vpn.step(Date.now()); if (out.length && ws?.readyState === WebSocket.OPEN) ws.send(out as Uint8Array<ArrayBuffer>); };
    send();
    for (const [id, l] of this.lines) {
      while (l.out.length) {
        const n = vpn.write(id, l.out[0]);
        if (n < l.out[0].length) { l.out[0] = l.out[0].subarray(n); break; }
        l.out.shift();
      }
      const b = vpn.read(id);
      if (b.length) l.data(b);
      const s = vpn.line(id);
      if (s !== l.state) {
        l.state = s;
        if (s === 'open') l.opened?.();
        if (s === 'closed') { this.lines.delete(id); vpn.close(id, Date.now()); l.end('The connection through the VPN ended.'); this.rest(); }
      }
    }
    send();
    if (vpn.state() === 'down') this.end(vpn.why() || 'The VPN connection ended.');
  }

  /** A TCP connection to a machine behind the VPN. Done when it stands. */
  connect(address: string, port: number, data: (b: Uint8Array) => void, end: (why: string) => void): Promise<Through> {
    return new Promise((done, fail) => {
      if (this.ended || !this.vpn) return fail(new Error(this.ended ?? 'The VPN is not connected.'));
      let id: number;
      try { id = this.vpn.open(address, port); } catch (e) { return fail(e); }
      this.users++;
      clearTimeout(this.idle);
      let stands = false, over = false;
      const gone = () => { if (over) return false; over = true; this.users--; this.rest(); return true; };
      const l: Line = {
        out: [], data, state: 'connecting',
        opened: () => { stands = true; done({ write: (b) => { l.out.push(b.slice()); this.pump(); }, close: () => { if (gone()) { this.lines.delete(id); this.vpn?.close(id, Date.now()); this.pump(); } } }); },
        end: (why) => { if (!gone()) return; if (stands) end(why); else fail(new Error(this.ended ?? 'The server behind the VPN does not answer at this address and port.')); },
      };
      this.lines.set(id, l);
      this.pump();
    });
  }

  /** With nothing left that uses it, the tunnel ends after a minute. */
  private rest(): void {
    clearTimeout(this.idle);
    if (this.users <= 0 && !this.ended) this.idle = setTimeout(() => { if (this.users <= 0) this.end('Not in use.'); }, IDLE_MS);
  }

  end(why: string): void {
    if (this.ended) return;
    this.ended = why;
    clearInterval(this.timer); clearTimeout(this.idle);
    for (const l of [...this.lines.values()]) l.end(why);
    this.lines.clear();
    try { this.vpn?.free(); } catch { /* gone */ }
    this.vpn = null;
    try { this.ws?.close(); } catch { /* gone */ }
    const f = this.onEnd; this.onEnd = null; f?.();
  }
}

// One tunnel per profile at a time, shared by the terminals that go through it.
const open = new Map<string, Promise<Tunnel>>();
/**
 * The tunnel of a profile: the one that stands, or a new one. `secrets` is asked for only when a new one is made (it
 * reads the Vault, which asks the person), and nothing of it is kept here after the tunnel is made.
 */
export function tunnelFor(id: string, text: string, secrets: () => Promise<Secrets>, say: (what: string) => void): Promise<Tunnel> {
  const had = open.get(id);
  if (had) return had.then((t) => (t.ended ? (open.delete(id), tunnelFor(id, text, secrets, say)) : t));
  const made = (async () => {
    plan(text); // refused for what it asks before the Vault is opened for it
    const s = await secrets();
    const p = plan(text, s);
    if (p.asks && !(s.user && s.password)) throw new Error('This VPN asks for a user name and password, and the profile has none kept. Open the profile under VPN and enter them.');
    const t = await Tunnel.open(p, p.asks ? s.user ?? '' : '', p.asks ? s.password ?? '' : '', say);
    const was = t.onEnd;
    t.onEnd = () => { was?.(); if (open.get(id) === made) open.delete(id); };
    return t;
  })();
  open.set(id, made);
  made.catch(() => { if (open.get(id) === made) open.delete(id); });
  return made;
}
/** The tunnel of a profile if one stands or is being made at this moment. Never makes one, so nothing is asked of the person. */
export async function standing(id: string): Promise<Tunnel | null> {
  const had = open.get(id);
  if (!had) return null;
  try { const t = await had; return t.ended ? null : t; } catch { return null; }
}
/** Ends the tunnel of a profile, if one stands: when the profile is changed or removed. */
export function endTunnel(id: string): void {
  const had = open.get(id);
  open.delete(id);
  had?.then((t) => t.end('The profile was changed.'), () => {});
}
