// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Reads an OpenVPN profile (a .ovpn file) as people get it from their VPN server or provider. Nothing here connects:
 * it only takes the file apart. The private parts (the client's key, the shared keys of the server, a user name and
 * password written into the file) come out separately, so that they can go into the Vault and the rest can be kept and
 * shown as it is. Lines that would make a device run a program or load code are taken out and named.
 */
export interface Remote { host: string; port: number; proto: 'udp' | 'tcp' }
/** The private parts of a profile, by the name of their block in the file. `user` and `password` are from an inline auth-user-pass. */
export type Secrets = Partial<Record<Private | 'user' | 'password', string>>;
export const PRIVATE = ['key', 'tls-auth', 'tls-crypt', 'tls-crypt-v2', 'secret', 'pkcs12'] as const;
export type Private = (typeof PRIVATE)[number];
export interface Parsed {
  /** The name the file gives itself, if it does. */
  name: string;
  remotes: Remote[];
  dev: 'tun' | 'tap' | '';
  /** The server asks for a user name and password at each connection. */
  asks: boolean;
  /** The profile without its private parts and without the lines that were taken out. */
  text: string;
  secrets: Secrets;
  /** Lines taken out because they run programs, load code or write files on the device. */
  dropped: string[];
  /** Files the profile names but does not carry: "ca ca.crt". The person adds them, see `inline`. */
  missing: { option: string; file: string }[];
}
export class OvpnError extends Error {}

export const FILE_MAX = 200_000, BLOCK_MAX = 64_000;
/** Blocks that a profile may carry. Those of PRIVATE never stay in the text. */
const BLOCKS = new Set(['ca', 'cert', 'extra-certs', 'dh', 'crl-verify', 'peer-fingerprint', 'connection', 'auth-user-pass', 'http-proxy-user-pass', ...PRIVATE]);
/** Options that name a file which could also stand in the profile itself. */
const FILES = new Set(['ca', 'cert', 'extra-certs', 'dh', 'crl-verify', 'auth-user-pass', ...PRIVATE]);
/** Never kept: they run a program, load code, read or write other files, or open a control port. */
const DROPPED = new Set(['up', 'down', 'ipchange', 'route-up', 'route-pre-down', 'tls-verify', 'auth-user-pass-verify', 'client-connect', 'client-disconnect', 'client-crresponse', 'learn-address', 'tls-export-cert',
  'plugin', 'script-security', 'iproute', 'up-restart', 'up-delay', 'down-pre', 'config', 'cd', 'chroot', 'log', 'log-append', 'status', 'writepid', 'daemon', 'askpass', 'management', 'management-client',
  'management-hold', 'management-query-passwords', 'management-external-key', 'management-external-cert', 'setenv-safe', 'engine', 'providers', 'http-proxy-user-pass']);
const isPrivate = (o: string): o is Private => (PRIVATE as readonly string[]).includes(o);

/** The words of a line, with quotes and backslashes as OpenVPN reads them. A comment starts at # or ; outside quotes. */
export function words(line: string): string[] {
  const out: string[] = [];
  let cur = '', has = false, quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) { if (c === quote) quote = ''; else if (c === '\\' && quote === '"' && i + 1 < line.length) cur += line[++i]; else cur += c; continue; }
    if (c === '"' || c === "'") { quote = c; has = true; continue; }
    if (c === '\\' && i + 1 < line.length) { cur += line[++i]; has = true; continue; }
    if ((c === '#' || c === ';') && !cur && !has) break;
    if (c === ' ' || c === '\t') { if (cur || has) { out.push(cur); cur = ''; has = false; } continue; }
    cur += c;
  }
  if (cur || has) out.push(cur);
  return out;
}
const proto = (p: string | undefined, d: Remote['proto']): Remote['proto'] => (p ? (/^tcp/i.test(p) ? 'tcp' : /^udp/i.test(p) ? 'udp' : d) : d);
const hostOk = (h: string) => h.length <= 255 && /^[a-z0-9_.:-]+$/i.test(h);

export function parseOvpn(file: string): Parsed {
  if (typeof file !== 'string' || !file.trim()) throw new OvpnError('The file is empty.');
  if (file.length > FILE_MAX) throw new OvpnError('The file is too large for an OpenVPN profile.');
  if (file.includes('\0')) throw new OvpnError('This is not a text file. An OpenVPN profile is a text file whose name ends in .ovpn.');
  const lines = file.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const keep: string[] = [], secrets: Secrets = {}, dropped: string[] = [], missing: Parsed['missing'] = [];
  const found: { host: string; port?: number; proto?: string }[] = [];
  let name = '', dev: Parsed['dev'] = '', asks = false, port = 1194, pr: Remote['proto'] = 'udp', options = 0;

  const option = (w: string[], raw: string, inConnection: boolean) => {
    const o = w[0].toLowerCase();
    if (DROPPED.has(o)) { dropped.push(raw.trim().slice(0, 200)); return; }
    options++;
    if (o === 'remote' && w[1]) {
      if (!hostOk(w[1])) throw new OvpnError(`The address of the server is not one: ${w[1].slice(0, 60)}`);
      const n = w[2] === undefined ? undefined : Number(w[2]);
      if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 65535)) throw new OvpnError(`The port of the server is not a number from 1 to 65535: ${w[2].slice(0, 20)}`);
      found.push({ host: w[1].toLowerCase(), port: n, proto: w[3] });
    } else if (o === 'port' && !inConnection) { const n = Number(w[1]); if (Number.isInteger(n) && n >= 1 && n <= 65535) port = n; }
    else if (o === 'rport' && !inConnection) { const n = Number(w[1]); if (Number.isInteger(n) && n >= 1 && n <= 65535) port = n; }
    else if (o === 'proto' && !inConnection) pr = proto(w[1], pr);
    else if (o === 'dev' && w[1]) dev = /^tap/i.test(w[1]) ? 'tap' : /^tun/i.test(w[1]) ? 'tun' : dev;
    else if (o === 'setenv' && w[1] === 'FRIENDLY_NAME' && w[2]) name = w[2];
    if (FILES.has(o) && w[1] !== undefined && w[1] !== '[inline]') {
      // A private part must not stay behind as a path either; the line returns as a block once the file is added.
      missing.push({ option: o, file: w[1] });
      if (o === 'tls-auth' && (w[2] === '0' || w[2] === '1')) keep.push(`key-direction ${w[2]}`);
      if (o === 'auth-user-pass') { asks = true; keep.push('auth-user-pass'); }
      return;
    }
    if (o === 'auth-user-pass') asks = true;
    if (FILES.has(o) && w[1] === '[inline]') { if (o === 'tls-auth' && (w[2] === '0' || w[2] === '1')) keep.push(`key-direction ${w[2]}`); return; }
    keep.push(raw);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim();
    if (!name) { const m = /^#\s*OVPN_ACCESS_SERVER_(?:FRIENDLY_NAME|PROFILE)=(.+)$/.exec(t); if (m) name = m[1].trim(); }
    const open = /^<([a-z0-9-]+)>$/i.exec(t);
    if (open) {
      const b = open[1].toLowerCase(), body: string[] = [];
      let closed = false;
      for (i++; i < lines.length; i++) { if (lines[i].trim().toLowerCase() === `</${b}>`) { closed = true; break; } body.push(lines[i]); }
      if (!closed) throw new OvpnError(`The file is cut off: <${b}> has no end.`);
      if (!BLOCKS.has(b)) { dropped.push(`<${b}>`); continue; }
      const inner = body.join('\n');
      if (inner.length > BLOCK_MAX) throw new OvpnError(`The <${b}> part of the file is too large.`);
      if (DROPPED.has(b)) { dropped.push(`<${b}>`); continue; }
      if (isPrivate(b)) { if (inner.trim()) { secrets[b] = inner.trim(); keep.push(`# in the Vault: ${b}`); } continue; }
      if (b === 'auth-user-pass') {
        const [user, password] = body.map((l) => l.trim()).filter(Boolean);
        if (user) secrets.user = user;
        if (password) secrets.password = password;
        asks = true; keep.push('auth-user-pass'); continue;
      }
      if (b === 'connection') {
        keep.push('<connection>');
        for (const l of body) { const w = words(l); if (w.length) option(w, l, true); else keep.push(l); }
        keep.push('</connection>');
        continue;
      }
      keep.push(`<${b}>`, ...body, `</${b}>`);
      continue;
    }
    const w = words(raw);
    if (!w.length) { keep.push(raw); continue; }
    option(w, raw, false);
  }
  if (!found.length) throw new OvpnError(options ? 'This profile names no server (it has no "remote" line), so there is nothing to connect to.' : 'This does not look like an OpenVPN profile.');
  const remotes: Remote[] = [];
  for (const f of found) { const r = { host: f.host, port: f.port ?? port, proto: proto(f.proto, pr) }; if (!remotes.some((x) => x.host === r.host && x.port === r.port && x.proto === r.proto)) remotes.push(r); }
  // "auth-user-pass" twice says no more than once.
  const text = keep.filter((l, i) => l.trim() !== 'auth-user-pass' || keep.findIndex((x) => x.trim() === 'auth-user-pass') === i).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { name: name.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 60), remotes: remotes.slice(0, 64), dev, asks, text, secrets, dropped, missing };
}

/**
 * Puts a file that the profile names into the profile itself, as OpenVPN's own inline form: "ca ca.crt" becomes a
 * <ca> block. Gives the new text of the whole file, to be read again with parseOvpn.
 */
export function inline(file: string, option: string, content: string): string {
  const body = content.replace(/\r\n?/g, '\n').trim();
  if (!body || body.includes('\0')) throw new OvpnError('That file is empty or not a text file.');
  if (body.length > BLOCK_MAX) throw new OvpnError('That file is too large.');
  if (/^<\/?[a-z0-9-]+>$/im.test(body)) throw new OvpnError('That file is a profile itself, not a key or certificate.');
  let done = false;
  const lines = file.split(/\r\n|\r|\n/).map((raw) => {
    const w = words(raw);
    if (done || !w.length || w[0].toLowerCase() !== option || w[1] === undefined || w[1] === '[inline]') return raw;
    done = true;
    const dir = option === 'tls-auth' && (w[2] === '0' || w[2] === '1') ? `key-direction ${w[2]}\n` : '';
    return `${dir}<${option}>\n${body}\n</${option}>`;
  });
  if (!done) throw new OvpnError(`The profile names no file for "${option}".`);
  return lines.join('\n');
}

/** The whole profile again, as a file for an OpenVPN program: the kept text with the private parts back in. User name and password are not written into it. */
export function buildOvpn(text: string, secrets: Secrets): string {
  let out = text.split('\n').filter((l) => !/^# in the Vault: /.test(l)).join('\n').trimEnd() + '\n';
  for (const b of PRIVATE) { const s = secrets[b]; if (s) out += `<${b}>\n${s.trim()}\n</${b}>\n`; }
  return out;
}

/** The names of the private parts, as a person reads them. */
export const PART_NAMES: Record<Private | 'user' | 'password', string> = { key: 'your private key', 'tls-auth': 'the server\u2019s shared key (tls-auth)', 'tls-crypt': 'the server\u2019s shared key (tls-crypt)', 'tls-crypt-v2': 'your tls-crypt key', secret: 'a shared secret key', pkcs12: 'your certificate and key (PKCS #12)', user: 'the user name', password: 'the password' };
export const partsOf = (s: Secrets) => ([...PRIVATE, 'user', 'password'] as const).filter((k) => !!s[k]);
export const where = (r: Remote) => `${r.host.includes(':') ? `[${r.host}]` : r.host}:${r.port} ${r.proto.toUpperCase()}`;

// ---------- what a connection needs of a profile ----------

/** A profile as the tunnel (crates/vpn-wasm) takes it. */
export interface Plan {
  /** The servers that can be tried, in the order of the file: those reached over TCP. */
  remotes: Remote[];
  ca: string; cert: string; key: string;
  wrap: '' | 'tls-auth' | 'tls-crypt' | 'tls-crypt-v2'; wrapKey: string; direction: number; digest: string;
  /** The server asks for a user name and password. */
  asks: boolean;
  /** verify-x509-name: the name the server's certificate must carry; `prefix`: its beginning is enough. */
  name: string; prefix: boolean;
  /** peer-fingerprint values, with commas. */
  prints: string;
}
const block = (text: string, name: string): string => {
  const m = new RegExp(`^<${name}>\\n([\\s\\S]*?)\\n</${name}>$`, 'm').exec(text);
  return m ? m[1].trim() : '';
};
/**
 * Reads from a profile what a connection needs. A profile that asks for a check or a way that is not built is refused
 * with the reason, never connected without it: OvpnError. `secrets` may be left out to learn only whether it would work.
 */
export function plan(text: string, secrets: Secrets = {}): Plan {
  const p = parseOvpn(text);
  let direction = -1, digest = 'SHA1', name = '', prefix = false, auth = false, crypt = false, crypt2 = false;
  const prints: string[] = [];
  const no = (what: string): never => { throw new OvpnError(what); };
  let inside = '';
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    const open = /^<([a-z0-9-]+)>$/i.exec(t);
    if (open) { inside = open[1].toLowerCase(); continue; }
    if (inside) {
      if (t.toLowerCase() === `</${inside}>`) inside = '';
      else if (inside === 'peer-fingerprint' && t) prints.push(t);
      if (inside !== 'connection') continue;
    }
    const w = words(raw);
    if (!w.length) continue;
    switch (w[0].toLowerCase()) {
      case 'key-direction': direction = w[1] === '0' ? 0 : w[1] === '1' ? 1 : -1; break;
      case 'auth': digest = (w[1] ?? 'SHA1').toUpperCase(); break;
      case 'peer-fingerprint': if (w[1]) prints.push(w[1]); break;
      case 'verify-x509-name': {
        const kind = (w[2] ?? 'subject').toLowerCase();
        if (kind !== 'name' && kind !== 'name-prefix') no('This profile checks the server by its whole subject (verify-x509-name ... subject), which is not supported yet. With "name" or "name-prefix" it works.');
        name = w[1] ?? ''; prefix = kind === 'name-prefix';
        if (!name) no('The profile\u2019s line verify-x509-name names nothing.');
        break;
      }
      case 'http-proxy': case 'socks-proxy': no('This profile goes through a proxy, which is not supported.'); break;
      case 'verify-hash': no('This profile checks the server by verify-hash, which is not supported. peer-fingerprint works.'); break;
      case 'remote-cert-ku': case 'remote-cert-eku': if (!(w[0].toLowerCase() === 'remote-cert-eku' && /server|1\.3\.6\.1\.5\.5\.7\.3\.1/i.test(w.slice(1).join(' ')))) no(`This profile asks for a check of the server that is not supported (${w[0]}).`); break;
      case 'tls-verify': case 'x509-username-field': case 'pkcs11-id': case 'cryptoapicert': no(`This profile needs something that is not supported (${w[0]}).`); break;
      case 'fragment': no('This profile cuts packets into pieces (fragment), which is not supported.'); break;
      case 'comp-lzo': if (w[1] !== 'no') no('This profile switches compression on, which is not supported: compression can give away what is inside.'); break;
      case 'compress': no('This profile switches compression on, which is not supported: compression can give away what is inside.'); break;
      case 'dev': if (/^tap/i.test(w[1] ?? '')) no('This profile is for a bridged network (dev tap). Only routed ones (dev tun) are supported.'); break;
      default: break;
    }
  }
  if (!['SHA1', 'SHA256', 'SHA384', 'SHA512'].includes(digest)) digest = digest === 'NONE' ? 'SHA1' : no(`This profile signs its packets with ${digest}, which is not supported.`);
  const parts = new Set<string>(partsOf(secrets));
  const names = (k: Private) => parts.has(k) || new RegExp(`^# in the Vault: ${k}$`, 'm').test(text);
  auth = names('tls-auth'); crypt = names('tls-crypt'); crypt2 = names('tls-crypt-v2');
  if (names('secret')) no('This profile is of the old kind with one shared key and no certificates (secret), which is not supported.');
  if (names('pkcs12')) no('This profile carries its certificate and key as one PKCS #12 file, which is not supported yet. With <cert> and <key> it works.');
  if (secrets.key && /ENCRYPTED/.test(secrets.key)) no('The private key of this profile is locked with a passphrase, which is not supported yet. The Vault protects the key here: save the key without a passphrase (openssl pkey -in client.key -out open.key) and add the profile again.');
  const ca = block(text, 'ca'), cert = block(text, 'cert');
  if (!ca && !prints.length) no('This profile has no certificate of the authority (<ca>), so the server could not be checked.');
  if (!!cert !== names('key')) no(cert ? 'This profile has a certificate but no private key.' : 'This profile has a private key but no certificate.');
  const remotes = p.remotes.filter((r) => r.proto === 'tcp');
  if (!remotes.length) no('This profile reaches its server over UDP only. Here the VPN goes over TCP: the server needs a line "proto tcp" too, and the profile a "remote ... tcp".');
  if (!cert && !p.asks) no('This profile has neither a certificate nor a user name with password to sign in with.');
  const wrap = crypt2 ? 'tls-crypt-v2' : crypt ? 'tls-crypt' : auth ? 'tls-auth' : '';
  return { remotes, ca, cert, key: secrets.key ?? '', wrap, wrapKey: wrap ? secrets[wrap] ?? '' : '', direction, digest, asks: p.asks, name, prefix, prints: prints.join(',') };
}
