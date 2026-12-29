// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import './sheet.css';
import './ssh.css';
import { keyInfo, keyLocked, makeKey, type Answer, type Place, type Question } from '../lib/ssh/client';
import { hostId, hostName, loadBook, passwordEntry, readAddress, title, type Book, type HostKey, type Key, type Server } from '../lib/ssh/store';
import { openKey, sealKey, sealPassword } from '../lib/ssh/safe';
import { faceName } from '../lib/vault/face';
import { VaultClosed, endLease, vaultChoose, vaultExists, vaultKeep } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import { loadBook as loadVpn, type Profile } from '../lib/vpn/store';
import { isIPv4 } from '../lib/vpn/line';
import { I, Icon } from './icons';
import { Ask } from './SshAsk';
import { ToolBox, TYPED, type Unsaved } from './ToolBox';

/**
 * The windows of a server: its form, the keys, and the questions while it is connected. The SSH client (./Ssh.tsx) and
 * FM (./FmServer.tsx) both use them. Where the check of the device is not offered (Safety, FM), a password or a key is
 * kept in the Vault or not at all.
 */
/** The VPN profiles, for "Connect through". Read again when the VPN window closes or another device changed them. */
export function useProfiles(): [Profile[], () => void] {
  const [list, setList] = useState<Profile[]>([]);
  const read = useCallback(() => { loadVpn().then((b) => setList(b.profiles), () => {}); }, []);
  useEffect(() => { read(); return onToolsArrived(read); }, [read]);
  return [list, read];
}
export const S = {
  server: <><rect x="3.500" y="4" width="17" height="7" rx="2" /><rect x="3.500" y="13" width="17" height="7" rx="2" /><path d="M7 7.500h.01M7 16.500h.01M11 7.500h6M11 16.500h6" /></>,
  key: <><circle cx="8" cy="15.500" r="4" /><path d="M11 12.500 19.500 4M16 7.500l3 3M13.500 10l2 2" /></>,
};
/** Whether this device has a Vault, which is offered only then. */
export function useVaultHere(): boolean {
  const [here, setHere] = useState(false);
  useEffect(() => { let on = true; vaultExists().then((x) => { if (on) setHere(x); }, () => {}); return () => { on = false; }; }, []);
  return here;
}
/**
 * The fingerprint or face check of this device around everything that is kept here (lib/ssh/safe.ts). `run` gets the key
 * for this one use. 'closed': the person did not go through with it. 'alt': they took the other way that was offered.
 */
export interface Job<T> { title: string; why: string; /** Puts something in, so it also makes the passkey the first time. */ keep?: boolean; /** Keys are among it, which may have no other copy. */ keys?: boolean; alt?: string; /** Whether it is still wanted when its turn comes. */ still?: () => boolean; run: (key: CryptoKey) => Promise<T> }
/** `box`: what the key came from. Something sealed is saved only while that is still there (`fits`). */
export type Got<T> = { got: T; box: string } | 'closed' | 'alt';
export type Check = <T>(j: Job<T>) => Promise<Got<T>>;
export const fits = (b: Book, box: string) => { if (b.safe?.box !== box) throw new Error('It was set up again in another window just now. Please try again.'); };
export const Safety = createContext<{ can: boolean; check: Check }>({ can: false, check: async () => 'closed' });
/** What still lies here without the check, from before there was one. */
export const bare = (k: Key) => !k.sealed && !k.vault && !k.away;
export const VAULT_SAYS = 'The Vault is on all your devices, encrypted, and asks for the check of your device, or for your master password on a computer, at each connection.';
export const notOpened = (e: any) => (e instanceof VaultClosed ? 'The Vault was not opened, so nothing was saved.' : (e as Error).message as string);
/** How well an entry of the Vault looks made for a server: it names the address, or at least the user. */
export const fitFor = (user: string, host: string) => (i: { name: string; user: string; site: string }) => { const h = host.toLowerCase(), named = !!h && `${i.site} ${i.name}`.toLowerCase().includes(h); return (named ? 2 : 0) + (named && !!user && i.user === user ? 1 : 0); };
export const keyEntry = (k: Pick<Key, 'name' | 'public' | 'print'>, secret: string) => ({ kind: 'ssh' as const, name: `SSH key ${k.name}`, public: k.public, print: k.print, secret });
export const kind = (type: string) => type.replace(/^ssh-|^ecdsa-sha2-/, '').toUpperCase().replace('NISTP', 'ECDSA P-');
/** The tool whose window these pages fill, with the button for the whole window. In FM they are small windows over it. */
export const Fills = createContext<string | undefined>('ssh');
export const Box = (p: { name: string; onBack?: () => void; onClose: () => void; unsaved?: Unsaved | false | null; children: ReactNode }) => <ToolBox back="ssh-back" over="sxover" box="sxbox" full={useContext(Fills)} {...p} />;
export function Edit({ book, server, via, save, onBack, onClose, onSaved, onKeys }: { /** The VPN profile that is chosen when the form opens, in place of the server's own. */ via?: string; /** Told of the entry that was saved, before onBack. */ onSaved?: (s: Server) => void; /** Opens the keys over this form; without it they are on the page before. */ onKeys?: () => void; onClose: () => void; book: Book; server: Server | null; save: (f: (b: Book) => void) => Promise<void>; onBack: () => void }) {
  const [s, setS] = useState({ name: server?.name ?? '', host: server?.host ?? '', port: String(server?.port ?? 22), user: server?.user ?? '', auth: server?.auth ?? 'password', keyId: server?.keyId ?? book.keys[0]?.id ?? '', password: '', from: undefined as { id: string; name: string; secret: string } | undefined, vault: server?.vault, sealed: server?.sealed, via: via ?? server?.via ?? '' });
  const [first] = useState(s), typed = JSON.stringify(s) !== JSON.stringify(first);
  const [profiles] = useProfiles();
  const { can, check } = useContext(Safety);
  const vault = useVaultHere(), [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const set = (x: Partial<typeof s>) => setS((o) => ({ ...o, ...x }));
  /** "root@server:2222" or a whole ssh command in the address goes to where it belongs. */
  const parts = () => { const a = readAddress(s.host); return { ...s, host: a.host, port: a.port ? String(a.port) : s.port, user: a.user ?? s.user }; };
  /** A kept password belongs to the user and address it was kept for; it does not go to another one. */
  const moved = (p: { host: string; port: string; user: string; via: string }) => !!server && (p.host !== server.host || Number(p.port) !== server.port || p.user.trim() !== server.user || p.via !== (server.via ?? ''));
  const keeps = !!(s.vault || s.sealed), away = keeps && moved(parts()), places = can || vault;
  const store = async () => {
    const p = parts(), port = Number(p.port), user = p.user.trim();
    if (!p.host || !/^[a-z0-9_.:-]+$/i.test(p.host)) return setErr('Please enter the address of the server, such as example.org, or its IP address.');
    if (!Number.isInteger(port) || port < 1 || port > 65535) return setErr('The port is a number from 1 to 65535, mostly 22.');
    if (p.via && !isIPv4(p.host)) return setErr('A server inside a VPN is reached by its IPv4 address there, such as 10.8.0.1. Names are not looked up inside the VPN yet.');
    if (p.via && !profiles.some((x) => x.id === p.via)) return setErr('Please choose a VPN profile, or "Directly".');
    if (!user) return setErr('Please enter the user name on the server.');
    if (p.auth === 'key' && !book.keys.some((k) => k.id === p.keyId)) return setErr('Please choose a key, or add one under Keys first.');
    const next: Server = { id: server?.id ?? crypto.randomUUID(), name: p.name.trim(), host: p.host, port, user, auth: p.auth, ...(p.via ? { via: p.via } : {}), ...(p.auth === 'key' ? { keyId: p.keyId } : moved(p) ? {} : p.vault ? { vault: p.vault } : p.sealed ? { sealed: p.sealed } : {}) };
    setBusy(true); setErr(null);
    let box: string | undefined;
    try {
      if (p.auth === 'password' && !next.vault && !next.sealed && p.password) {
        if (vault) [next.vault] = await vaultKeep([{ ...passwordEntry(next, p.password), from: p.from?.secret === p.password ? p.from.id : undefined }], `To keep the password of ${title(next)}`);
        else {
          const r = await check({ title: 'Keep the password', why: `For ${title(next)}.`, keep: true, run: (key) => sealPassword(key, next, p.password) });
          if (typeof r === 'string') throw new Error('It was not confirmed, so nothing was saved.');
          next.sealed = r.got; box = r.box;
        }
      }
      await save((b) => { if (box) fits(b, box); b.servers = [...b.servers.filter((x) => x.id !== next.id), next]; });
      onSaved?.(next);
      onBack();
    } catch (e) { setErr(notOpened(e)); setBusy(false); }
  };
  /** A password or a key that is in the Vault already. */
  const pick = async () => {
    setErr(null);
    const p = parts();
    try {
      if (s.auth === 'password') {
        const e = await vaultChoose('password', 'To choose the password of this server', fitFor(p.user.trim(), p.host), { name: p.host.trim() && `SSH ${p.host.trim()}`, user: p.user.trim() });
        if (e) set({ password: e.secret, from: { id: e.id, name: e.name, secret: e.secret } });
        return;
      }
      const e = await vaultChoose('ssh', 'To choose the key for this server', (i) => (book.keys.some((k) => k.vault === i.id) ? 0 : 1));
      endLease(); // a key is only named here: nothing is kept in the Vault after this
      if (!e) return;
      const had = (await loadBook()).keys.find((k) => k.vault === e.id || (!!e.print && k.print === e.print && !k.away));
      if (had) return set({ keyId: had.id });
      const pub = (e.public ?? '').trim();
      if (!pub || !e.print) return setErr('This entry holds no public key and fingerprint, so it cannot be used here. Add the key from its file under Keys on the page before.');
      const id = crypto.randomUUID(), name = e.name.replace(/^SSH key /, '').slice(0, 60) || 'Key';
      await save((b) => { b.keys = [...b.keys.filter((k) => !(k.away && k.print === e.print)), { id, name, type: pub.split(/\s+/)[0], public: pub, print: e.print!, text: '', locked: keyLocked(e.secret), vault: e.id }]; });
      set({ keyId: id });
    } catch (e) { setErr(e instanceof VaultClosed ? 'The Vault was not opened.' : (e as Error).message); }
  };
  // Leaving the form: whatever was chosen is not kept any more.
  useEffect(() => () => endLease(), []);
  // A key that was just added is the one that is meant.
  const had = useRef(book.keys.length);
  useEffect(() => { if (book.keys.length > had.current) set({ keyId: book.keys[book.keys.length - 1].id }); had.current = book.keys.length; }, [book.keys.length]);
  const known = server && book.hosts[hostId(server)];
  return (
    <Box name={server ? 'Server' : 'New server'} onBack={onBack} onClose={onClose} unsaved={typed && TYPED}>
      <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (!busy) void store(); }}>
        <label>Address<input name="ssh-host" autoFocus={!server} placeholder="example.org" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={300} value={s.host} onChange={(e) => set({ host: e.target.value })} onBlur={() => s.host && setS(parts())} /></label>
        <div className="sxtwo">
          <label>User<input name="ssh-user" placeholder="root" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} value={s.user} onChange={(e) => set({ user: e.target.value })} /></label>
          <label>Port<input name="ssh-port" inputMode="numeric" maxLength={5} value={s.port} onChange={(e) => set({ port: e.target.value })} /></label>
        </div>
        {(profiles.length > 0 || s.via) && <label>Connect through<select name="ssh-via" value={s.via} onChange={(e) => set({ via: e.target.value })}><option value="">Directly (the server is on the internet)</option>{profiles.map((x) => <option key={x.id} value={x.id}>VPN: {x.name}</option>)}{s.via && !profiles.some((x) => x.id === s.via) && <option value={s.via}>A VPN profile that is not here any more</option>}</select>{s.via && <span className="small muted">The address above is the server's address inside the VPN, such as 10.8.0.1.</span>}</label>}
        <label>Name (optional)<input name="ssh-name" placeholder="Web server" maxLength={60} value={s.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <div className="seg" role="group" aria-label="Sign in with">
          <button type="button" name="ssh-bypassword" className={s.auth === 'password' ? 'on' : ''} onClick={() => set({ auth: 'password' })}>Password</button>
          <button type="button" name="ssh-bykey" className={s.auth === 'key' ? 'on' : ''} onClick={() => set({ auth: 'key' })}>Key</button>
        </div>
        {s.auth === 'password'
          ? keeps ? <p className="small" {...(s.vault ? { 'data-invault': '' } : { 'data-insafe': '' })}>{away ? 'With another address or user, the kept password is not used any more. You are asked for it at the next connection.' : <>{s.vault ? 'The password is in the Vault. If it changes, change it there.' : `The password is kept on this device and opens with ${faceName()}.${vault ? ' On the page before you can move it to the Vault.' : ''}`} <button type="button" className="link" name="ssh-unvault" onClick={() => set({ vault: undefined, sealed: undefined })}>{s.vault ? 'Use another password' : 'Change or forget it'}</button></>}</p>
          : !places ? <p className="small muted" data-novault>You are asked for the password at each connection. To keep it, make a Vault in Apps, Tools: this device has no fingerprint or face check of its own.</p>
          : <><label>Password (optional)<input name="ssh-password" type="password" autoComplete="new-password" maxLength={500} value={s.password} onChange={(e) => set({ password: e.target.value })} />{vault && <button type="button" className="secondary" name="ssh-pickvault" onClick={() => void pick()}>Choose from the Vault</button>}{s.from && s.from.secret === s.password && <span className="small" data-picked>Chosen from the Vault: {s.from.name}</span>}<span className="small muted">Leave it empty to be asked each time. {vault ? `A password you enter here is kept in the Vault. ${VAULT_SAYS}` : `A password you enter here is kept on this device and opens with ${faceName()}. With a Vault (Apps, Tools) it would be on all your devices.`}</span></label></>
          : book.keys.length
            ? <label>Key<select name="ssh-key" value={s.keyId} onChange={(e) => set({ keyId: e.target.value })}>{book.keys.map((k) => <option key={k.id} value={k.id}>{k.name} ({kind(k.type)})</option>)}</select></label>
            : <p className="small muted">There is no key here yet. Add one{onKeys ? '' : ' under Keys on the page before'}{vault ? ', or choose one that is in the Vault' : ''}.</p>}
        {s.auth === 'key' && onKeys && <button type="button" className="secondary" name="ssh-addkey" onClick={onKeys}>Add a key</button>}
        {s.auth === 'key' && vault && <button type="button" className="secondary" name="ssh-pickkey" onClick={() => void pick()}>Choose a key from the Vault</button>}
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="ssh-save" disabled={busy}>Save</button>
        {known && <p className="small muted">Known by its {kind(known.type)} key<br /><code className="sxprint">{known.print}</code></p>}
        {server && <button type="button" className="secondary sxdel" name="ssh-delete" onClick={() => setGone(true)}>Delete server</button>}
      </form>
      {gone && server && (
        <Ask onClose={() => setGone(false)}>
          <b>Delete "{title(server)}"?</b>
          <p className="small muted">Only the entry here is deleted. Nothing changes on the server.{server.vault && ' The password stays in the Vault.'}</p>
          <button className="danger" name="ssh-deleteyes" onClick={() => save((b) => {
            b.servers = b.servers.filter((x) => x.id !== server.id);
            if (!b.servers.some((x) => hostId(x) === hostId(server))) delete b.hosts[hostId(server)];
          }).then(onBack).catch((e) => { setGone(false); setErr(e.message); })}>Delete</button>
          <button className="secondary" onClick={() => setGone(false)}>Cancel</button>
        </Ask>
      )}
    </Box>
  );
}

// ---------- the keys ----------
export function Keys({ book, save, onBack, onClose }: { onClose: () => void; book: Book; save: (f: (b: Book) => void) => Promise<void>; onBack: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [locked, setLocked] = useState<{ name: string; text: string } | null>(null);
  const [gone, setGone] = useState<Key | null>(null);
  const vault = useVaultHere(), [move, setMove] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const free = (base: string) => { const names = new Set(book.keys.map((k) => k.name)); let n = 1; while (names.has(n === 1 ? base : `${base} ${n}`)) n++; return n === 1 ? base : `${base} ${n}`; };
  const { can, check } = useContext(Safety);
  /** A key is kept behind the check, or in the Vault, or with its own passphrase. A key that lies open is not taken. */
  const add = async (k: Omit<Key, 'id'>) => {
    const id = crypto.randomUUID();
    if (vault) {
      let entry: string;
      try { [entry] = await vaultKeep([keyEntry(k, k.text)], `To keep the key "${k.name}"`); } catch (e) { throw new Error(notOpened(e)); }
      return save((b) => { b.keys.push({ ...k, id, text: '', vault: entry }); });
    }
    if (can) {
      const r = await check({ title: 'Keep the key', why: `"${k.name}" opens only with ${faceName()}.`, keep: true, keys: true, run: (key) => sealKey(key, { id, print: k.print }, k.text) });
      if (typeof r === 'string') throw new Error('It was not confirmed, so the key was not kept.');
      return save((b) => { fits(b, r.box); b.keys.push({ ...k, id, text: '', sealed: r.got }); });
    }
    if (k.locked) return save((b) => { b.keys.push({ ...k, id }); });
    throw new Error('This device has no fingerprint or face check, so a key without a passphrase is not kept here. Make a Vault in Apps, Tools, or use a key with a passphrase.');
  };
  const work = async (f: () => Promise<void>) => { setBusy(true); setErr(null); setNote(null); try { await f(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  /** Reads the key before it is kept: a file that is not a key, or a passphrase that is wrong, shows here and not later. */
  const take = (name: string, text: string, pass?: string) => work(async () => {
    if (/^(ssh-|ecdsa-)\S+ AAAA/m.test(text) || /BEGIN (SSH2 )?PUBLIC KEY/.test(text)) throw new Error('This is the public half of a key. The private half is needed, the file without ".pub".');
    const isLocked = keyLocked(text);
    if (isLocked && pass === undefined) { setPaste(null); setLocked({ name, text }); return; }
    let info;
    try { info = await keyInfo(text, pass); } catch { throw new Error(isLocked ? 'This passphrase does not open the key.' : 'This is not a private key that can be read here. OpenSSH, PEM and PuTTY (.ppk) keys work.'); }
    if (book.keys.some((k) => k.print === info.print)) throw new Error('This key is here already.');
    await add({ name: free(name), type: info.type, public: info.public, print: info.print, text, locked: isLocked });
    setPaste(null); setLocked(null);
  });
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 100_000) return setErr('This file is too large for a key.');
    void take(f.name.replace(/\.(ppk|pem|key|txt)$/i, '') || 'Key', await f.text());
  };
  const make = () => work(async () => {
    const name = free('GateCape key'), k = await makeKey(name.replace(/\s+/g, '-').toLowerCase());
    await add({ name, type: k.type, public: k.public, print: k.print, text: k.private, locked: false });
    setNote(vault ? 'The new key is ready, and its private half is in the Vault. Copy its public half' : 'The new key is ready. It is on this device only, and signing out deletes it. Copy its public half and add it on your server as a line in ~/.ssh/authorized_keys.');
  });
  /** The Vault has it before it is taken away here. */
  const toVault = (k: Key) => work(async () => {
    setMove(null);
    let id: string, text = k.text;
    if (k.sealed) {
      const r = await check({ title: 'Move the key', why: `To put "${k.name}" into the Vault.`, run: (key) => openKey(key, k, k.sealed!) });
      if (typeof r === 'string') return;
      text = r.got;
    }
    try { [id] = await vaultKeep([keyEntry(k, text)], `To keep the key "${k.name}"`); } catch (e) { throw new Error(notOpened(e)); }
    await save((b) => { const x = b.keys.find((y) => y.id === k.id); if (x) { x.vault = id; x.text = ''; delete x.sealed; } });
    setNote(`"${k.name}" is in the Vault now, and no longer kept here.`);
  });
  const copy = (k: Key) => navigator.clipboard.writeText(k.public).then(() => { setErr(null); setNote(`The public half of "${k.name}" is copied. It goes on your server as a line in ~/.ssh/authorized_keys.`); }, () => setErr('The browser did not allow copying.'));
  return (
    <Box name="Keys" onBack={onBack} onClose={onClose} unsaved={!!paste?.trim() && TYPED}>
      <div className="shnew">
        <button name="ssh-makekey" disabled={busy} onClick={make}><Icon d={I.plus} size={18} /> New key</button>
        <button className="secondary" name="ssh-openkey" disabled={busy} onClick={() => file.current?.click()}>Open a key file</button>
        <button className="secondary" name="ssh-pastekey" disabled={busy} onClick={() => { setErr(null); setPaste(''); }}>Paste a key</button>
        <input ref={file} type="file" name="ssh-keyfile" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {note && <p className="small" role="status">{note}</p>}
      {err && !locked && paste === null && <p className="error small" role="alert">{err}</p>}
      {book.keys.map((k) => (
        <div key={k.id} className="shrow" data-key={k.name}>
          <span className="shmark sxmark" aria-hidden="true"><Icon d={S.key} size={22} /></span>
          <span className="grow sxkey"><span className="rowtitle">{k.name}</span><span className="small muted">{kind(k.type)}{k.locked && ', with a passphrase'}{k.vault && ', in the Vault'}{k.away && ', on another of your devices only'}{bare(k) && !k.locked && ', not protected'}</span><code className="sxprint">{k.print}</code></span>
          {vault && !k.vault && !k.away && <button className="round flat" name="ssh-tovault" disabled={busy} aria-label={`Move ${k.name} to the Vault`} title="Move to the Vault" onClick={() => setMove(k)}><Icon d={I.lock} size={20} /></button>}
          <button className="round flat" name="ssh-copykey" aria-label={`Copy the public half of ${k.name}`} title="Copy public key" onClick={() => copy(k)}><Icon d={I.copy} size={20} /></button>
          <button className="round flat" name="ssh-dropkey" aria-label={`Delete ${k.name}`} title="Delete" onClick={() => setGone(k)}><Icon d={I.trash} size={20} /></button>
        </div>
      ))}
      <p className="small muted">{vault ? 'A key is safer than a password. Its private half is kept in the Vault, so it is on all your devices.' : 'A key is safer than a password. Its private half stays on this device and opens only with its fingerprint or face check. With a Vault (Apps, Tools) it would be on all your devices.'} A passphrase is not kept here: you are asked for it at each connection.</p>
      {paste !== null && (
        <Ask onClose={() => setPaste(null)}>
          <b>Paste a private key</b>
          <textarea name="ssh-keytext" autoFocus rows={7} spellCheck={false} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" value={paste} onChange={(e) => setPaste(e.target.value)} />
          {err && <p className="error small" role="alert">{err}</p>}
          <button name="ssh-takekey" disabled={busy || !paste.trim()} onClick={() => take('Key', paste.trim() + '\n')}>Add key</button>
          <button className="secondary" onClick={() => { setPaste(null); setErr(null); }}>Cancel</button>
        </Ask>
      )}
      {locked && <Prompt q={{ title: `Passphrase of "${locked.name}"`, text: 'It is needed once to check the key, and is not kept.', error: err ?? undefined, prompts: [{ text: 'Passphrase', echo: false }] }} onDone={(a) => { if (a) void take(locked.name, locked.text, a.answers[0]); else { setLocked(null); setErr(null); } }} />}
      {move && (
        <Ask onClose={() => setMove(null)}>
          <b>Move the key "{move.name}" to the Vault?</b>
          <p className="small muted">It is then no longer kept here. {VAULT_SAYS}</p>
          <button name="ssh-moveyes" onClick={() => void toVault(move)}>Move</button>
          <button className="secondary" onClick={() => setMove(null)}>Cancel</button>
        </Ask>
      )}
      {gone && (
        <Ask onClose={() => setGone(null)}>
          <b>Delete the key "{gone.name}"?</b>
          <p className="small muted">{book.servers.some((s) => s.auth === 'key' && s.keyId === gone.id) ? 'Servers here use it. ' : ''}{gone.vault ? 'It stays in the Vault.' : 'If you have no copy, it cannot be brought back.'}</p>
          <button className="danger" name="ssh-dropyes" onClick={() => { save((b) => { b.keys = b.keys.filter((x) => x.id !== gone.id); }).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
          <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
        </Ask>
      )}
    </Box>
  );
}

/** Questions of the server, a password, a passphrase. */
export function Prompt({ q, onDone }: { q: Question; onDone: (a: Answer | null) => void }) {
  const [v, setV] = useState<string[]>(() => q.prompts.map(() => ''));
  const [chosen, setKeep] = useState<boolean | null>(null), vault = useVaultHere(), { can } = useContext(Safety);
  // With a Vault the password is kept unless the person says no; on the device alone only when they say yes.
  const place: Place | '' = vault ? 'vault' : can ? 'device' : '', keep = q.mayKeep && (chosen ?? vault) ? place : '';
  const [pickErr, setPickErr] = useState<string | null>(null);
  // The server refused what was sent, or the person gives up: nothing is kept, so the Vault need not stay open for it.
  useEffect(() => { if (q.error) endLease(); }, [q.error]);
  const stop = () => { endLease(); onDone(null); };
  /** A password that is in the Vault already: picked there, sent to the server, and remembered for it once the server took it. */
  const pick = async () => {
    setPickErr(null);
    try {
      const e = await vaultChoose('password', `To choose the password for ${q.pick!.user}@${q.pick!.host}`, fitFor(q.pick!.user, q.pick!.host), { name: `SSH ${q.pick!.host}`, user: q.pick!.user });
      if (e) onDone({ answers: [e.secret], ...(q.mayKeep ? { keep: 'vault' as const, from: e.id } : {}) });
    } catch (e) { setPickErr(e instanceof VaultClosed ? 'The Vault was not opened.' : (e as Error).message); }
  };
  return (
    <Ask onClose={stop}>
      <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); onDone({ answers: v, ...(keep ? { keep } : {}) }); setV(q.prompts.map(() => '')); }}>
        <b>{q.title}</b>
        {q.text && <p className="small muted sxsaid">{q.text}</p>}
        {q.prompts.map((p, i) => <label key={i}>{p.text.replace(/:\s*$/, '')}<input name="ssh-answer" autoFocus={i === 0} type={p.echo ? 'text' : 'password'} autoComplete={p.echo ? 'off' : 'new-password'} autoCapitalize="none" spellCheck={false} value={v[i]} onChange={(e) => setV(v.map((x, n) => (n === i ? e.target.value : x)))} /></label>)}
        {q.mayKeep && !place && <p className="small muted" data-novault>The password is not kept. To keep it, make a Vault in Apps, Tools.</p>}
        {q.mayKeep && place && <label className="check"><input type="checkbox" name="ssh-keep" checked={!!keep} onChange={(e) => setKeep(e.target.checked)} /> {vault ? 'Keep it in the Vault' : `Keep it on this device, opened with ${faceName()}`}</label>}
        {q.error && <p className="error small" role="alert">{q.error}</p>}
        {pickErr && <p className="error small" role="alert">{pickErr}</p>}
        <button name="ssh-ok">Continue</button>
        {q.pick && vault && <button type="button" className="secondary" name="ssh-fromvault" onClick={() => void pick()}>Choose from the Vault</button>}
        <button type="button" className="secondary" onClick={stop}>Cancel</button>
      </form>
    </Ask>
  );
}
/** The key a server shows, when it is not the one that is known. */
export function HostAsk({ server, now, was, onDone }: { server: Server; now: HostKey; was?: HostKey; onDone: (ok: boolean) => void }) {
  return (
    <Ask onClose={() => onDone(false)}>
      <b>{was ? 'The key of this server has changed' : 'Is this your server?'}</b>
      {was
        ? <p className="small">{hostName(server)}{server.via && ' inside the VPN'} shows another key than before. That is normal after the server was set up again. If it was not, somebody may be between you and the server: do not go on, and do not enter a password.</p>
        : <p className="small">You connect to {hostName(server)}{server.via && ' inside the VPN'} for the first time from this device. It shows this key:</p>}
      <p className="small"><b>{kind(now.type)}</b><br /><code className="sxprint" data-print>{now.print}</code></p>
      {was && <p className="small muted">Known until now: {kind(was.type)}<br /><code className="sxprint">{was.print}</code></p>}
      <p className="small muted">To be sure, compare it with what this command prints on the server itself:<br /><code className="sxprint">ssh-keygen -lf /etc/ssh/ssh_host_{/rsa/.test(now.type) ? 'rsa' : /ecdsa/.test(now.type) ? 'ecdsa' : 'ed25519'}_key.pub</code></p>
      {was
        ? <><button className="secondary" name="ssh-hostno" onClick={() => onDone(false)}>Do not connect</button><button className="danger" name="ssh-hostyes" onClick={() => onDone(true)}>I know why, use the new key</button></>
        : <><button name="ssh-hostyes" onClick={() => onDone(true)}>Connect and remember it</button><button className="secondary" name="ssh-hostno" onClick={() => onDone(false)}>Cancel</button></>}
    </Ask>
  );
}
