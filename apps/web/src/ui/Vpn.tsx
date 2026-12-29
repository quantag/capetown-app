// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { engine } from '../lib/host';
import { inline, OvpnError, parseOvpn, PART_NAMES, partsOf, plan, where, type Parsed } from '../lib/vpn/ovpn';
import { loadBook, PROFILES_MAX, remotesOf, type Book, type Profile } from '../lib/vpn/store';
import { addProfile, removeProfile, renameProfile, setLogin, tryProfile } from '../lib/vpn/keys';
import { loadBook as loadSsh } from '../lib/ssh/store';
import { vaultExists } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import type { Opened } from '../lib/projects/start';
import { EnvTag } from './EnvTag';
import { I, Icon } from './icons';
import { ToolBox, TYPED, type Unsaved } from './ToolBox';
import './sheet.css';
import './ssh.css';

/**
 * VPN, a tool in Apps: the person's OpenVPN profiles. A profile lets the SSH client reach servers that are only inside
 * that VPN ("Connect through" in a server's settings). It is not a VPN for the device: nothing else of the phone or
 * computer goes through it, which a web app could not do. What is kept is lib/vpn/store.ts, the keys are in the Vault
 * (lib/vpn/keys.ts), the connection is lib/vpn/line.ts; this file is only the windows.
 */
const V = { mark: <><path d="M12 3 4.500 6v5.500c0 4.300 3 8 7.500 9.500 4.500-1.500 7.500-5.200 7.500-9.500V6z" /><path d="M9 12.500v-2a3 3 0 0 1 6 0v2M8.500 12.500h7v4h-7z" /></> };
type Page = { is: 'list' } | { is: 'add' } | { is: 'one'; id: string };
/** Files of a profile that it can do without here. */
const SPARE = ['auth-user-pass', 'dh', 'crl-verify', 'extra-certs'];
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const partNames = (parts: string[]) => list(parts.filter((k) => k !== 'user').map((k) => (k === 'password' ? 'the user name and password' : PART_NAMES[k as keyof typeof PART_NAMES] ?? k)));
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function Vpn({ onBack, onClose, start }: Opened & { /** Where it was opened from inside another tool: one step back there. */ onBack?: () => void }) {
  const [book, setBook] = useState<Book | null>(null);
  const [page, setPage] = useState<Page>(start?.is === 'add' ? { is: 'add' } : start?.is === 'open' || start?.is === 'edit' ? { is: 'one', id: start.id } : { is: 'list' });
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const again = () => loadBook().then(setBook, (e) => setErr(words(e)));
  useEffect(() => { void again(); return onToolsArrived(() => { void again(); }); }, []);
  const back = (said?: string) => { setNote(said ?? null); setPage({ is: 'list' }); void again(); };
  if (!book) return <Box name="VPN" onBack={onBack} onClose={onClose}>{err ? <p className="error small" role="alert">{err}</p> : <p className="small muted">…</p>}</Box>;
  const one = page.is === 'one' ? book.profiles.find((p) => p.id === page.id) : undefined;
  if (page.is === 'add') return <Add book={book} onBack={start?.is === 'add' ? onClose : back} onClose={onClose} onDone={start?.is === 'add' ? (p) => start.done(p.id, p.name) : undefined} />;
  if (one) return <One profile={one} onBack={start ? onClose : back} onClose={onClose} />;
  const may = engine.config.vpn === 'all' || (engine.config.vpn === 'admin' && engine.role === 'admin');
  return (
    <Box name="VPN" onBack={onBack} onClose={onClose}>
      {!may && <p className="error small" role="alert">{engine.config.vpn ? 'On this GateCape server only administrators may connect through a VPN. You can add your profiles already.' : 'GateCape\u2019s server cannot connect to VPN servers yet: it needs its update. You can add your profiles already.'}</p>}
      <div className="shnew"><button name="vpn-new" disabled={book.profiles.length >= PROFILES_MAX} onClick={() => { setNote(null); setPage({ is: 'add' }); }}><Icon d={I.plus} size={18} /> Add a profile</button></div>
      {err && <p className="error small" role="alert">{err}</p>}
      {note && <p className="small" role="status">{note}</p>}
      {book.profiles.map((p) => { const r = remotesOf(p); return (
        <div key={p.id} className="shrow" data-profile={p.name}>
          <button className="rowbtn" name="vpn-open" onClick={() => { setNote(null); setPage({ is: 'one', id: p.id }); }}>
            <span className="shmark vpmark" aria-hidden="true"><Icon d={V.mark} size={22} /></span>
            <span className="grow"><span className="rowtitle">{p.name}<EnvTag kind="vpn" id={p.id} /></span><span className="small muted sxline">{r[0] ? where(r[0]) : 'no server'}{r.length > 1 && ` and ${r.length - 1} more`}</span></span>
          </button>
        </div>
      ); })}
      {!book.profiles.length && <p className="small" data-empty>No profile yet. A profile is the .ovpn file that you got for your OpenVPN server.</p>}
      <p className="small muted">For the SSH client: with a profile here, a server that is only reachable inside your VPN gets "Connect through" in its settings, and its terminal opens through the VPN. This is not a VPN for the whole device: nothing else on this phone or computer goes through it.</p>
      <p className="small muted">The VPN connection is made on this device and is encrypted between it and your VPN server; GateCape passes it on and cannot read it. Keys and passwords of a profile are kept in your Vault, the rest of it encrypted on your devices. The VPN server is reached from GateCape's address, over TCP only. For 14 days GateCape keeps a sealed mark of which account connected to which VPN server, to answer complaints about abuse. A connection may last {engine.role === 'admin' ? 'as long as it is used' : 'up to 12 hours'} and is meant for terminals, not for moving large files. This part is new: please say when a profile that works elsewhere does not work here.</p>
    </Box>
  );
}

const Box = (p: { name: string; onBack?: () => void; onClose: () => void; unsaved?: Unsaved | false | null; children: ReactNode }) => <ToolBox back="vpn-back" over="sxover" box="sxbox vpbox" full="vpn" {...p} />;
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top sxask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);
const readFile = (f: File): Promise<string> => (f.size > 300_000 ? Promise.reject(new OvpnError('The file is too large for this.')) : f.text());

// ---------- a new profile ----------
function Add({ book, onBack, onClose, onDone }: { onClose: () => void; book: Book; onBack: (said?: string) => void; /** Told of the new profile in place of going back. */ onDone?: (p: Profile) => void }) {
  const [file, setFile] = useState<{ text: string; name?: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const [name, setName] = useState('');
  const [login, setLogin] = useState({ user: '', password: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [vault, setVault] = useState<boolean | null>(null);
  const pick = useRef<HTMLInputElement>(null), more = useRef<HTMLInputElement>(null), want = useRef('');
  useEffect(() => { vaultExists().then(setVault, () => setVault(false)); }, []);

  let parsed: Parsed | null = null, bad: string | null = null, cannot: string | null = null;
  if (file) {
    try { parsed = parseOvpn(file.text); } catch (e) { bad = words(e); }
    if (parsed) { try { plan(parsed.text, parsed.secrets); } catch (e) { cannot = words(e); } }
  }
  const take = (text: string, from?: string) => {
    setErr(null);
    try { const p = parseOvpn(text); setFile({ text, name: from }); setName((n) => n || p.name || (from ?? '').replace(/\.(ovpn|conf|txt)$/i, '').slice(0, 60) || p.remotes[0].host); setLogin({ user: p.secrets.user ?? '', password: p.secrets.password ?? '' }); } catch (e) { setErr(words(e)); }
  };
  const needed = parsed ? parsed.missing.filter((m) => !SPARE.includes(m.option)) : [];
  const parts = parsed ? partsOf({ ...parsed.secrets, ...(login.user && login.password ? login : { user: undefined, password: undefined }) }) : [];
  const taken = !!name.trim() && book.profiles.some((p) => p.name === name.trim());
  const save = async () => {
    if (!parsed || busy) return;
    if (parsed.asks && !!login.user !== !!login.password) return setErr('Please enter both the user name and the password, or leave both empty to add them later.');
    setBusy(true); setErr(null);
    try {
      const { user: _u, password: _p, ...rest } = parsed.secrets;
      const p = await addProfile({ ...parsed, secrets: rest }, name, login.user && login.password ? login : {});
      if (onDone) return onDone(p);
      onBack(`"${p.name}" was added. In the SSH client, choose it under "Connect through" for a server inside this VPN.`);
    } catch (e) { setErr(words(e)); setBusy(false); }
  };
  return (
    <Box name="Add a profile" onBack={() => onBack()} onClose={onClose} unsaved={!!(file || pasted.trim()) && TYPED}>
      <input ref={pick} type="file" hidden name="vpn-file" accept=".ovpn,.conf,.txt,text/plain,application/x-openvpn-profile" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readFile(f).then((t) => take(t, f.name), (x) => setErr(words(x))); }} />
      <input ref={more} type="file" hidden name="vpn-more" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && file) readFile(f).then((t) => { setErr(null); setFile({ ...file, text: inline(file.text, want.current, t) }); }).catch((x) => setErr(words(x))); }} />
      {!file ? (
        <div className="sxform">
          <p className="small">Choose the .ovpn file that you got for your OpenVPN server. It is read on this device and not sent anywhere.</p>
          <button name="vpn-choose" onClick={() => pick.current?.click()}>Choose the file</button>
          <label>Or paste its text<textarea name="vpn-paste" rows={5} spellCheck={false} autoCapitalize="none" autoCorrect="off" value={pasted} onChange={(e) => setPasted(e.target.value)} /></label>
          {pasted.trim() && <button className="secondary" name="vpn-usepaste" onClick={() => take(pasted)}>Read it</button>}
          {err && <p className="error small" role="alert">{err}</p>}
        </div>
      ) : bad || !parsed ? (
        <div className="sxform"><p className="error small" role="alert">{bad}</p><button className="secondary" onClick={() => setFile(null)}>Choose another file</button></div>
      ) : (
        <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label>Name<input name="vpn-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <p className="small" data-servers>VPN server: {parsed.remotes.slice(0, 4).map(where).join(', ')}{parsed.remotes.length > 4 && ` and ${parsed.remotes.length - 4} more`}</p>
          {needed.map((m) => (
            <div key={m.option} className="vpfile" data-missing={m.option}>
              <p className="small">The profile names a file that is not in it: <b>{m.file}</b> ({m.option}). It is needed.</p>
              <button type="button" className="secondary" name={`vpn-add-${m.option}`} onClick={() => { want.current = m.option; more.current?.click(); }}>Choose {m.file.split(/[\\/]/).pop()}</button>
            </div>
          ))}
          {parsed.asks && <>
            <p className="small">This VPN asks for a user name and password. Enter them to have them kept in the Vault; without them the profile cannot connect here.</p>
            <label>User name<input name="vpn-user" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} value={login.user} onChange={(e) => setLogin({ ...login, user: e.target.value })} /></label>
            <label>Password<input name="vpn-password" type="password" autoComplete="new-password" maxLength={500} value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} /></label>
          </>}
          {parts.length > 0 && <p className="small" data-tovault>Goes into your Vault, and nowhere else: {partNames(parts)}. The Vault asks for the check of your device, or for your master password on a computer{vault === false ? '' : ' now and at each connection'}.</p>}
          {parts.length > 0 && vault === false && <p className="error small" role="alert" data-novault>This device has no Vault yet. Make one first (Apps, Tools, Vault), then add the profile: its keys are kept nowhere else.</p>}
          {parsed.dropped.length > 0 && <p className="small" data-dropped>Left out, because such lines run programs or write files on a device, which nothing does here: <code className="sxprint">{parsed.dropped.slice(0, 6).join('; ')}</code>{parsed.dropped.length > 6 && ` and ${parsed.dropped.length - 6} more`}</p>}
          {cannot && !needed.length && <p className="error small" role="alert" data-cannot>{cannot}</p>}
          {taken && <p className="error small" role="alert">There is a profile with this name already.</p>}
          {err && <p className="error small" role="alert">{err}</p>}
          <button name="vpn-save" disabled={busy || needed.length > 0 || !!cannot || taken || !name.trim() || (parts.length > 0 && vault === false)}>Add</button>
          <button type="button" className="secondary" onClick={() => { setFile(null); setErr(null); }}>Choose another file</button>
        </form>
      )}
    </Box>
  );
}

// ---------- one profile ----------
function One({ profile, onBack, onClose }: { onClose: () => void; profile: Profile; onBack: (said?: string) => void }) {
  const [p, setP] = useState(profile);
  const [name, setName] = useState(profile.name);
  const [login, setLog] = useState<{ user: string; password: string } | null>(null);
  const [state, setState] = useState<{ text: string; bad?: boolean; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [used, setUsed] = useState<string[]>([]);
  useEffect(() => { loadSsh().then((b) => setUsed(b.servers.filter((s) => s.via === profile.id).map((s) => s.name || `${s.user}@${s.host}`)), () => {}); }, [profile.id]);
  const remotes = remotesOf(p);
  let asks = false, cannot: string | null = null;
  try { asks = plan(p.text).asks; } catch (e) { cannot = words(e); }
  const has = p.parts.includes('password');
  const run = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); try { await f(); } catch (e) { setState({ text: words(e), bad: true }); } finally { setBusy(false); } };
  return (
    <Box name="Profile" onBack={() => onBack()} onClose={onClose} unsaved={!!(name !== p.name || login?.user || login?.password) && TYPED}>
      <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void run(async () => { await renameProfile(p, name); setP({ ...p, name: name.trim() || p.name }); setState({ text: 'Saved.' }); }); }}>
        <label>Name<input name="vpn-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {name.trim() !== p.name && <button name="vpn-rename" disabled={busy || !name.trim()}>Save the name</button>}
      </form>
      <div className="sxform">
        <p className="small" data-servers>VPN server: {remotes.map(where).join(', ') || 'none'}</p>
        <p className="small" data-invault>{p.parts.length ? `In your Vault, as "VPN ${p.name}": ${partNames(p.parts)}.` : 'This profile has nothing private in it.'}</p>
        {cannot && <p className="error small" role="alert" data-cannot>{cannot}</p>}
        {asks && (login
          ? <form className="sxform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (!!login.user !== !!login.password) return setState({ text: 'Please enter both the user name and the password.', bad: true }); void run(async () => { setP(await setLogin(p, login.user, login.password)); setLog(null); setState({ text: login.user ? 'The user name and password are in the Vault.' : 'The user name and password were removed.' }); }); }}>
              <label>User name<input name="vpn-user" autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} value={login.user} onChange={(e) => setLog({ ...login, user: e.target.value })} /></label>
              <label>Password<input name="vpn-password" type="password" autoComplete="new-password" maxLength={500} value={login.password} onChange={(e) => setLog({ ...login, password: e.target.value })} /></label>
              <button name="vpn-savelogin" disabled={busy}>Keep in the Vault</button>
              <button type="button" className="secondary" onClick={() => setLog(null)}>Cancel</button>
            </form>
          : <><p className="small">{has ? 'This VPN asks for a user name and password; they are in the Vault.' : 'This VPN asks for a user name and password, and none are kept. Without them it cannot connect here.'}</p><button className="secondary" name="vpn-login" onClick={() => { setState(null); setLog({ user: '', password: '' }); }}>{has ? 'Change user name and password' : 'Enter user name and password'}</button></>)}
        {!cannot && <button name="vpn-try" disabled={busy} onClick={() => void run(async () => { setState({ text: 'Connecting…' }); const given = await tryProfile(p, (text) => setState({ text })); const [address, cipher] = given.split(' '); setState({ text: `It works. The VPN server gave this device the address ${address}; the tunnel is encrypted with ${cipher}. It closes by itself in a minute.`, ok: true }); })}>Try the connection</button>}
        {state && <p className={`small${state.bad ? ' error' : ''}`} role={state.bad ? 'alert' : 'status'} {...(state.ok ? { 'data-works': '' } : {})}>{state.text}</p>}
        <p className="small muted" data-used>{used.length ? `Used by ${list(used.slice(0, 5))}${used.length > 5 ? ` and ${used.length - 5} more` : ''} in the SSH client.` : 'To use it: in the SSH client, open a server\u2019s settings and choose this profile under "Connect through". The address is then the server\u2019s address inside the VPN, such as 10.8.0.1.'}</p>
        <button className="secondary sxdel" name="vpn-remove" onClick={() => setGone(true)}>Remove the profile</button>
      </div>
      {gone && (
        <Ask onClose={() => setGone(false)}>
          <b>Remove "{p.name}"?</b>
          <p className="small muted">The profile is removed from all your devices{p.vault ? ', and its keys from the Vault (the Vault asks for that)' : ''}. Nothing changes on the VPN server.{used.length > 0 && ` ${used.length === 1 ? 'One server' : `${used.length} servers`} in the SSH client can no longer be reached until you choose another profile for ${used.length === 1 ? 'it' : 'them'}.`}</p>
          <button className="danger" name="vpn-removeyes" onClick={() => { removeProfile(p).then((r) => onBack(r.kept ? `"${p.name}" was removed. The Vault was not opened, so its entry "VPN ${p.name}" is still there; you can delete it in the Vault.` : `"${p.name}" was removed.`), (e) => { setGone(false); setState({ text: words(e), bad: true }); }); }}>Remove</button>
          <button className="secondary" onClick={() => setGone(false)}>Cancel</button>
        </Ask>
      )}
    </Box>
  );
}
