// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest, needAccount } from '../guest';
import init, { Ssh, key_info, new_key } from './pkg/capetown_ssh.js';
import wasmUrl from './pkg/capetown_ssh_bg.wasm?url';
import { getToken } from '../api';
import { API_URL } from '../apiUrl';
import { keptFor, type HostKey, type Key, type Server } from './store';
import type { Through, Tunnel } from '../vpn/line';

/**
 * One connection of the SSH client. SSH runs here in the browser (crates/ssh-wasm); GateCape's server moves the
 * encrypted bytes to the other server and back (apps/server/src/ssh.ts). It could put itself in between, as anybody on
 * the way could, and the check of the server's key is what shows that: so a changed key never passes by itself.
 */
let ready: Promise<unknown> | null = null;
// The public pages may not run this program (their Content-Security-Policy): reading or making a key asks for the sign-in there.
export const loadSsh = () => (isGuest() ? Promise.reject(needAccount('Keys are read and made, and servers reached, in GateCape with a free account.')) : ready ??= init({ module_or_path: wasmUrl }).catch((e: unknown) => { ready = null; throw e; }));

export interface KeyInfo { type: string; public: string; print: string }
export async function keyInfo(text: string, passphrase?: string): Promise<KeyInfo> { await loadSsh(); return key_info(text, passphrase) as KeyInfo; }
export async function makeKey(comment: string): Promise<KeyInfo & { private: string }> { await loadSsh(); return new_key(comment) as KeyInfo & { private: string }; }
/** Whether a key file is encrypted with a passphrase: OpenSSH names the cipher in it, the others say it in words. */
export function keyLocked(text: string): boolean {
  const own = /-----BEGIN OPENSSH PRIVATE KEY-----([\s\S]*?)-----END/.exec(text);
  if (own) { try { const b = atob(own[1].replace(/\s/g, '')); return b.slice(19, 23) !== 'none'; } catch { return false; } }
  return /ENCRYPTED/.test(text) || /^Encryption:\s*(?!none)\S/m.test(text);
}

/** What the client reads of an entry of the Vault. */
export interface VaultEntry { secret: string; pass?: string; user: string; site: string; note: string }
/** Where a password is kept. */
export type Place = 'device' | 'vault';
export interface Question { title: string; text?: string; error?: string; prompts: { text: string; echo: boolean }[]; /** Offers to keep the answer. */ mayKeep?: boolean; /** A password of this user on this server is asked: it may be chosen from the Vault. */ pick?: { user: string; host: string } }
export interface Answer { answers: string[]; keep?: Place; /** The answer was chosen from this entry of the Vault. */ from?: string }
export interface Host {
  /** The server's key, when it is not the one that is known. Answers whether to go on. */
  newKey: (key: HostKey) => Promise<boolean>;
  /** Asks the person. null: they gave up. */
  ask: (q: Question) => Promise<Answer | null>;
  keepPassword: (password: string, where: Place, from?: string) => Promise<void>;
  /** The password or key that is kept on this device, after its check. 'closed': the person gave up. 'type': they want to type it. */
  fromSafe: (what: 'password' | 'key', why: string) => Promise<{ secret: string } | 'closed' | 'type'>;
  /** The server refused the kept password: it is not sent again. */
  forget: () => void;
  /** Reads an entry of the Vault, which asks the person. 'closed': they did not open it. null: it is not there any more. */
  fromVault: (id: string, why: string) => Promise<VaultEntry | null | 'closed'>;
  say: (what: string) => void;
  data: (b: Uint8Array) => Promise<void>;
  size: () => { cols: number; rows: number };
  /** The terminal is there. */
  open: () => void;
}
interface Reply { ok: boolean; partial?: boolean; methods?: string[]; name?: string; text?: string; prompts?: { text: string; echo: boolean }[] }

const WHY: Record<string, string> = {
  unauthorized: 'GateCape did not open the line: this account may not use the SSH client, or it was signed out.',
  busy: 'Too many connections in a short time. Please wait a minute and try again.',
  address: 'This is not an address of a server.',
  name: 'There is no server with this name.',
  private: 'GateCape does not connect to this address. Only servers that can be reached from the internet work here.',
  own: 'This is the server that GateCape itself runs on. From here it is open to its administrators only (role Admin and a passkey), or to everybody at its SSH port alone, as this server is set up.',
  'not-yet': 'GateCape\u2019s server cannot open connections yet. Please try again in a few minutes.',
  unreachable: 'The server does not answer at this address and port.',
  'own-busy': 'This is the server that GateCape itself runs on, and connections to it from here are few: two a minute and thirty a day, for all accounts together too. Please try again later.',
  'own-shut': 'This is the server that GateCape itself runs on, and it does not answer from here. After wrong passwords, also of somebody else, it may have closed this way for some minutes. Please try again later.',
  'not-ssh': 'Something answers at this port, but it is not an SSH server.',
  much: 'This is more than one account can move through GateCape in a day.',
  quiet: 'Nothing came for five minutes, so the line was closed.',
};
/** The person, or the window that asked, did not go on. */
export class GaveUp extends Error {}
const PING_MS = 30_000, PING_WAIT_MS = 20_000, FRAME = 32 * 1024;

export class Connection {
  private ws: WebSocket | null = null;
  /** For a server inside a VPN: the connection through the tunnel, instead of the line above. */
  private through: Through | null = null;
  private ssh: Ssh | null = null;
  private why: string | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private closed = false;
  private changed = false;

  /** `tunnel`: for a server inside a VPN, gives the tunnel of its profile (it connects first if none stands). */
  constructor(private server: Server, private key: Key | undefined, private known: HostKey | undefined, private host: Host, private tunnel?: (say: (what: string) => void) => Promise<Tunnel>) {}

  /** Connects, signs in and stays until the terminal ends. Answers with the words for the end; throws when it failed. */
  async run(): Promise<string> {
    try {
      this.host.say('Connecting…');
      await loadSsh();
      const ssh = (this.ssh = new Ssh((b: Uint8Array<ArrayBuffer>) => this.put(b), (type: string, print: string) => this.checkKey({ type, print })));
      if (this.server.via) await this.inside(ssh); else await this.line(ssh);
      await ssh.handshake(this.known?.type);
      this.host.say('Signing in…');
      await this.signIn(ssh);
      this.host.open();
      const { cols, rows } = this.host.size();
      this.timer = setInterval(() => void this.ping(ssh), PING_MS);
      const status = await ssh.shell(cols, rows, (b: Uint8Array) => this.host.data(b));
      if (status === undefined && this.why) throw new Error(this.why);
      return status ? `Connection ended (exit ${status}).` : 'Connection ended.';
    } catch (e: any) {
      if (this.closed || e instanceof GaveUp) return 'Not connected.';
      // The line's own reason says more than "disconnected".
      throw new Error(this.why ?? words(e));
    } finally { this.close(); }
  }

  /**
   * Connects, signs in, runs one command with no terminal and ends; gives what it printed. For the Monitor, which
   * reads a server's load, memory and disks so, and for the commands of Projects. The same checks as for a terminal:
   * the server's key, and where a kept password may go.
   */
  async once(command: string, max = 64 * 1024): Promise<{ status?: number; out: string }> {
    try {
      this.host.say('Connecting…');
      await loadSsh();
      const ssh = (this.ssh = new Ssh((b: Uint8Array<ArrayBuffer>) => this.put(b), (type: string, print: string) => this.checkKey({ type, print })));
      if (this.server.via) await this.inside(ssh); else await this.line(ssh);
      await ssh.handshake(this.known?.type);
      this.host.say('Signing in…');
      await this.signIn(ssh);
      this.timer = setInterval(() => void this.ping(ssh), PING_MS);
      this.host.open();
      this.host.say('Asking…');
      const r = await ssh.exec(command, max) as { status?: number; out: Uint8Array };
      if (this.why && r.status === undefined) throw new Error(this.why);
      return { status: r.status, out: new TextDecoder().decode(r.out) };
    } catch (e: any) {
      if (e instanceof GaveUp || (this.closed && !this.why)) throw new GaveUp('Not connected.');
      throw new Error(this.why ?? words(e));
    } finally { this.close(); }
  }

  /**
   * Connects, signs in, opens a subsystem of the server ("sftp" for the code editor) and stays until it ends. `use` is
   * called once the server agreed: it gets the way to send bytes and gives back what takes the bytes that come.
   * The same checks as for a terminal: the server's key, and where a kept password may go.
   */
  async subsystem(name: string, use: (send: (b: Uint8Array) => void) => (b: Uint8Array) => void): Promise<void> {
    try {
      this.host.say('Connecting…');
      await loadSsh();
      const ssh = (this.ssh = new Ssh((b: Uint8Array<ArrayBuffer>) => this.put(b), (type: string, print: string) => this.checkKey({ type, print })));
      if (this.server.via) await this.inside(ssh); else await this.line(ssh);
      await ssh.handshake(this.known?.type);
      this.host.say('Signing in…');
      await this.signIn(ssh);
      this.timer = setInterval(() => void this.ping(ssh), PING_MS);
      let take: (b: Uint8Array) => void = () => {};
      await ssh.subsystem(name, () => { take = use((b) => ssh.sub_write(b)); this.host.open(); }, (b: Uint8Array) => take(b));
      if (this.why && !this.closed) throw new Error(this.why);
    } catch (e: any) {
      if (e instanceof GaveUp || (this.closed && !this.why)) throw new GaveUp('Not connected.');
      throw new Error(this.why ?? words(e));
    } finally { this.close(); }
  }

  /**
   * Connects, signs in, and stays while `use` runs, which may ask for git's two services, one after the other (for Git
   * in Apps, lib/git/ssh.ts). The program builds the command itself from which of the two it is and the path, so
   * nothing else can be run this way. The same checks as for a terminal: the server's key comes first, before the
   * Vault is asked for anything.
   */
  async git(use: (run: (push: boolean, path: string, ready: (send: (b: Uint8Array) => void) => void, data: (b: Uint8Array) => void) => Promise<void>) => Promise<void>): Promise<void> {
    try {
      this.host.say('Connecting…');
      await loadSsh();
      const ssh = (this.ssh = new Ssh((b: Uint8Array<ArrayBuffer>) => this.put(b), (type: string, print: string) => this.checkKey({ type, print })));
      if (this.server.via) await this.inside(ssh); else await this.line(ssh);
      await ssh.handshake(this.known?.type);
      this.host.say('Signing in…');
      await this.signIn(ssh);
      this.timer = setInterval(() => void this.ping(ssh), PING_MS);
      this.host.open();
      await use(async (push, path, ready, data) => {
        await ssh.git(push, path, () => ready((b) => ssh.sub_write(b)), data);
        if (this.why && !this.closed) throw new Error(this.why);
      });
    } catch (e: any) {
      if (e instanceof GaveUp || (this.closed && !this.why)) throw new GaveUp('Not connected.');
      throw new Error(this.why ?? words(e));
    } finally { this.close(); }
  }

  /**
   * Connects, signs in, and opens a connection from the server onwards to `host`:`port` as the server sees them (what
   * "ssh -L" does), and stays until it ends. For DB, whose database often listens only on the server itself. `use` is
   * called once the server has opened it: it gets the way to send bytes, and `knock`, which sends a few bytes over one
   * more such connection and ends that one; it gives back what takes the bytes that come. The same checks as for a
   * terminal: the server's key, and where a kept password may go. Nothing runs on the server.
   */
  async forward(host: string, port: number, use: (send: (b: Uint8Array) => void, knock: (b: Uint8Array) => Promise<void>) => (b: Uint8Array) => void): Promise<void> {
    try {
      this.host.say('Connecting…');
      await loadSsh();
      const ssh = (this.ssh = new Ssh((b: Uint8Array<ArrayBuffer>) => this.put(b), (type: string, print: string) => this.checkKey({ type, print })));
      await this.line(ssh);
      await ssh.handshake(this.known?.type);
      this.host.say('Signing in…');
      await this.signIn(ssh);
      this.timer = setInterval(() => void this.ping(ssh), PING_MS);
      let take: (b: Uint8Array) => void = () => {};
      await ssh.forward(host, port, () => { take = use((b) => ssh.sub_write(b), (b) => ssh.knock(host, port, b)); this.host.open(); }, (b: Uint8Array) => take(b));
      if (this.why && !this.closed) throw new Error(this.why);
    } catch (e: any) {
      if (e instanceof GaveUp || (this.closed && !this.why)) throw new GaveUp('Not connected.');
      const m = String(e?.message ?? e);
      throw new Error(this.why ?? (/^forward:/.test(m) ? `The server ${this.server.host} could not connect onwards to ${host}:${port}. Nothing may listen there, or the server does not allow forwarding (AllowTcpForwarding).` : words(e)));
    } finally { this.close(); }
  }

  write(b: Uint8Array): void { this.ssh?.write(b); }
  resize(cols: number, rows: number): void { this.ssh?.resize(cols, rows); }
  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.ssh?.hangup();
    this.ws?.close();
    this.through?.close();
  }

  private put(b: Uint8Array<ArrayBuffer>): void {
    if (this.through) return this.through.write(b);
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    for (let i = 0; i < b.length; i += FRAME) this.ws.send(b.subarray(i, i + FRAME));
  }

  /** The line through GateCape's server; done when the other server has spoken. */
  private line(ssh: Ssh): Promise<void> {
    if (isGuest()) return Promise.reject(needAccount('A terminal goes from your device through GateCape to your server, and that works with a free GateCape account.'));
    return new Promise((done, fail) => {
      const ws = (this.ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/ssh`));
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => ws.send(JSON.stringify({ token: getToken(), host: this.server.host, port: this.server.port }));
      ws.onmessage = (e) => { if (typeof e.data === 'string') done(); else ssh.feed(new Uint8Array(e.data)); };
      ws.onclose = (e) => {
        this.why ??= WHY[e.reason] ?? 'The connection was lost.';
        ssh.hangup();
        fail(new Error(this.why));
      };
    });
  }

  /** The line to a server inside a VPN: through the tunnel of its profile. GateCape's SSH line is not used. */
  private async inside(ssh: Ssh): Promise<void> {
    if (!this.tunnel) throw new Error('This server is reached through a VPN profile that is not on this device any more.');
    const t = await this.tunnel((what) => { if (!this.closed) this.host.say(what); });
    if (this.closed) throw new GaveUp();
    this.host.say('Connecting through the VPN…');
    this.through = await t.connect(this.server.host, this.server.port, (b) => ssh.feed(b), (why) => { this.why ??= t.ended ?? why; ssh.hangup(); });
    if (this.closed) this.through.close();
  }

  private async checkKey(k: HostKey): Promise<boolean> {
    if (this.known && this.known.type === k.type && this.known.print === k.print) return true;
    // Somebody may stand in between after all: the kept password does not go out by itself this time.
    this.changed = !!this.known;
    const ok = await this.host.newKey(k);
    if (!ok) this.closed = true;
    return ok && !this.why;
  }

  private async ping(ssh: Ssh): Promise<void> {
    let late: ReturnType<typeof setTimeout> | undefined;
    const no = new Promise<never>((_, fail) => { late = setTimeout(fail, PING_WAIT_MS); });
    try { await Promise.race([ssh.ping(), no]); } catch { if (!this.closed) { this.why ??= 'The connection was lost.'; ssh.hangup(); this.ws?.close(); this.through?.close(); } } finally { clearTimeout(late); }
  }

  private async asked(q: Question): Promise<Answer> {
    const a = await this.host.ask(q);
    if (!a) throw new GaveUp();
    return a;
  }

  /** Read right before it is used, and not held after that. */
  private async vaultEntry(id: string, why: string): Promise<VaultEntry | null> {
    const e = await this.host.fromVault(id, why);
    if (e === 'closed' || this.closed) throw new GaveUp();
    return e;
  }

  /** Goes through the ways the server offers: the key, the saved password, then what the person types. */
  private async signIn(ssh: Ssh): Promise<void> {
    const { user } = this.server, where = `${user}@${this.server.host}`;
    let key = this.server.auth === 'key' ? this.key : undefined, error: string | undefined;
    let kept = !this.changed && this.server.auth === 'password' && (this.server.vault !== undefined || this.server.sealed !== undefined), inVault = this.server.vault !== undefined;
    const no = () => (inVault ? 'The server did not accept the password from the Vault. If it is a new one now, change it there too.' : 'The server did not accept the saved password, so it is not kept any more.');
    const refused = () => { if (!inVault) this.host.forget(); return no(); };
    /** The kept password, once. */
    const saved = async (): Promise<string | undefined> => {
      kept = false;
      if (!this.server.vault) {
        const p = await this.host.fromSafe('password', `To sign in to ${where}`);
        if (p === 'closed' || this.closed) throw new GaveUp();
        return p === 'type' ? undefined : p.secret;
      }
      const e = await this.vaultEntry(this.server.vault, `To sign in to ${where}`);
      if (!e) { inVault = false; error = 'The password is not in the Vault any more.'; return undefined; }
      // An entry goes only to the user and the server that it was kept for, whatever the list of servers says now.
      if (!keptFor(e, this.server)) { inVault = false; error = 'The password in the Vault was kept for another address or user, so it is not sent here.'; return undefined; }
      return e.secret;
    };
    let r = await ssh.methods(user) as Reply;
    for (;;) {
      if (r.ok) return;
      const may = r.methods ?? [];
      if (key && may.includes('publickey')) {
        const k = key; key = undefined;
        r = await this.withKey(ssh, k);
        if (!r.ok && !r.partial) error = 'The server did not accept the key.';
        continue;
      }
      if (may.includes('password')) {
        const from = kept ? await saved() : undefined;
        const a = from !== undefined ? { answers: [from] } : await this.asked({ title: `Password for ${where}`, error, prompts: [{ text: 'Password', echo: false }], mayKeep: this.server.auth === 'password' && !inVault, pick: { user, host: this.server.host } });
        r = await ssh.password(user, a.answers[0]) as Reply;
        if (r.ok || r.partial) { if ('keep' in a && a.keep) await this.host.keepPassword(a.answers[0], a.keep, 'from' in a ? a.from : undefined); error = undefined; }
        else error = from !== undefined ? refused() : 'The server did not accept this password.';
        continue;
      }
      if (may.includes('keyboard-interactive')) {
        r = await ssh.ask(user) as Reply;
        while (!r.ok && r.prompts) {
          const p = r.prompts;
          let answers: string[] = [];
          const from = p.length === 1 && !p[0].echo && kept && /password/i.test(p[0].text) ? await saved() : undefined;
          if (from !== undefined) answers = [from];
          else if (p.length) answers = (await this.asked({ title: `${where} asks`, text: [r.name, r.text].filter(Boolean).join('\n') || undefined, error, prompts: p })).answers;
          r = await ssh.answer(answers) as Reply;
          // Asked for the password once more, or done with no: the kept one was wrong. Another question (a code) is no refusal.
          if (from !== undefined && !r.ok && !r.partial && (!r.prompts || (r.prompts.length === 1 && /password/i.test(r.prompts[0].text)))) error = refused();
        }
        error = r.ok || r.partial ? undefined : error ?? 'The server did not accept the answer.';
        continue;
      }
      throw new Error(error ?? (may.includes('publickey') ? 'This server takes only a key. Choose one in the settings of the server.' : 'The server offers no way to sign in that works here.'));
    }
  }

  private async withKey(ssh: Ssh, k: Key): Promise<Reply> {
    if (k.away) throw new Error(`The key "${k.name}" is kept on another of your devices only. Move it to the Vault there, and it can be used here too.`);
    const e = k.vault ? await this.vaultEntry(k.vault, `To sign in to ${this.server.user}@${this.server.host}`) : null;
    if (k.vault && !e) throw new Error(`The key "${k.name}" is not in the Vault any more.`);
    const kept = k.sealed && !e ? await this.host.fromSafe('key', `To sign in to ${this.server.user}@${this.server.host} with the key "${k.name}"`) : null;
    if (typeof kept === 'string' || this.closed) throw new GaveUp();
    const text = e ? e.secret : kept ? kept.secret : k.text, locked = keyLocked(text);
    let error: string | undefined, phrase = e?.pass || undefined;
    for (;;) {
      const pass = !locked ? undefined : phrase ?? (await this.asked({ title: `Passphrase of the key "${k.name}"`, error, prompts: [{ text: 'Passphrase', echo: false }] })).answers[0];
      phrase = undefined;
      // Read first, so that a wrong passphrase is not taken for a refusal by the server.
      try { key_info(text, pass); } catch (x) { if (!locked) throw x; error = 'This passphrase does not open the key.'; continue; }
      return await ssh.key(this.server.user, text, pass) as Reply;
    }
  }
}

/** The library's words for what people meet, said plainly. */
function words(e: any): string {
  const m = String(e?.message ?? e);
  if (/no common/i.test(m)) return `This server and GateCape have no way of encrypting in common; the server may be very old. (${m})`;
  if (/disconnect|channel send|HUP|eof/i.test(m)) return 'The server closed the connection.';
  return m;
}
