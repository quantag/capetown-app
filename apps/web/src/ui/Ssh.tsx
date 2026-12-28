// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Ptr, type ReactNode } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './sheet.css';
import './ssh.css';
import { engine } from '../lib/host';
import { Connection, keyInfo, keyLocked, makeKey, type Answer, type Place, type Question } from '../lib/ssh/client';
import { change, hostId, hostName, keptBefore, loadBook, readAddress, title, vaultSite, type Book, type HostKey, type Key, type Server } from '../lib/ssh/store';
import { NoCheck, openKey, openPassword, openSafe, sealKey, sealPassword, startSafe } from '../lib/ssh/safe';
import { FaceCancelled, faceMaybe, faceName, faceNever } from '../lib/vault/face';
import { VaultClosed, endLease, vaultChoose, vaultExists, vaultKeep, vaultRead } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import { loadBook as loadVpn, type Profile } from '../lib/vpn/store';
import { tunnelOf } from '../lib/vpn/keys';
import { isIPv4 } from '../lib/vpn/line';
import Vpn from './Vpn';
import { I, Icon } from './icons';

/**
 * The SSH client, a tool in Apps: the person's servers, the keys to sign in with, and terminals, several at once.
 * The connection is lib/ssh/client.ts, what is kept is lib/ssh/store.ts; this file is only the windows.
 *
 * A terminal is closed only by its own button, never by a press beside the window or a stray Escape.
 */
interface Tab { id: number; server: Server }
type Page = { is: 'servers' } | { is: 'server'; server: Server | null } | { is: 'keys' } | { is: 'vpn' };
/** The VPN profiles, for "Connect through". Read again when the VPN window closes or another device changed them. */
function useProfiles(): [Profile[], () => void] {
  const [list, setList] = useState<Profile[]>([]);
  const read = useCallback(() => { loadVpn().then((b) => setList(b.profiles), () => {}); }, []);
  useEffect(() => { read(); return onToolsArrived(read); }, [read]);
  return [list, read];
}

const S = {
  server: <><rect x="3.500" y="4" width="17" height="7" rx="2" /><rect x="3.500" y="13" width="17" height="7" rx="2" /><path d="M7 7.500h.01M7 16.500h.01M11 7.500h6M11 16.500h6" /></>,
  key: <><circle cx="8" cy="15.500" r="4" /><path d="M11 12.500 19.500 4M16 7.500l3 3M13.500 10l2 2" /></>,
};
/** Whether this device has a Vault, which is offered only then. */
function useVaultHere(): boolean {
  const [here, setHere] = useState(false);
  useEffect(() => { let on = true; vaultExists().then((x) => { if (on) setHere(x); }, () => {}); return () => { on = false; }; }, []);
  return here;
}
/**
 * The fingerprint or face check of this device around everything that is kept here (lib/ssh/safe.ts). `run` gets the key
 * for this one use. 'closed': the person did not go through with it. 'alt': they took the other way that was offered.
 */
interface Job<T> { title: string; why: string; /** Puts something in, so it also makes the passkey the first time. */ keep?: boolean; /** Keys are among it, which may have no other copy. */ keys?: boolean; alt?: string; /** Whether it is still wanted when its turn comes. */ still?: () => boolean; run: (key: CryptoKey) => Promise<T> }
/** `box`: what the key came from. Something sealed is saved only while that is still there (`fits`). */
type Got<T> = { got: T; box: string } | 'closed' | 'alt';
type Check = <T>(j: Job<T>) => Promise<Got<T>>;
const fits = (b: Book, box: string) => { if (b.safe?.box !== box) throw new Error('It was set up again in another window just now. Please try again.'); };
const Safety = createContext<{ can: boolean; check: Check }>({ can: false, check: async () => 'closed' });
/** What still lies here without the check, from before there was one. */
const bare = (k: Key) => !k.sealed && !k.vault && !k.away;
const old = (b: Book) => ({ passwords: b.servers.filter((s) => s.password !== undefined), keys: b.keys.filter(bare) });
const VAULT_SAYS = 'The Vault is on all your devices, encrypted, and asks for the check of your device, or for your master password on a computer, at each connection.';
/** What is kept on this device only, and can go into the Vault. */
const here = (b: Book) => ({ passwords: b.servers.filter((s) => s.auth === 'password' && s.sealed && !s.vault), keys: b.keys.filter((k) => !k.vault && (k.sealed || k.text)) });
const notOpened = (e: any) => (e instanceof VaultClosed ? 'The Vault was not opened, so nothing was saved.' : (e as Error).message as string);
const passwordEntry = (s: Pick<Server, 'name' | 'user' | 'host' | 'port' | 'via'>, secret: string) => ({ kind: 'password' as const, name: `SSH ${s.name || `${s.user}@${s.host}`}`, user: s.user, site: vaultSite(s), note: `SSH server ${hostName(s)}${s.via ? ', inside a VPN' : ''}`, secret });
/** How well an entry of the Vault looks made for a server: it names the address, or at least the user. */
const fitFor = (user: string, host: string) => (i: { name: string; user: string; site: string }) => { const h = host.toLowerCase(), named = !!h && `${i.site} ${i.name}`.toLowerCase().includes(h); return (named ? 2 : 0) + (named && !!user && i.user === user ? 1 : 0); };
const keyEntry = (k: Pick<Key, 'name' | 'public' | 'print'>, secret: string) => ({ kind: 'ssh' as const, name: `SSH key ${k.name}`, public: k.public, print: k.print, secret });
const kind = (type: string) => type.replace(/^ssh-|^ecdsa-sha2-/, '').toUpperCase().replace('NISTP', 'ECDSA P-');

/** Runs a job behind the check. It tries at once; a browser that wants a press first, or a refusal, leaves the button. */
function CheckAsk({ job, first, names, onEnd, onNone, save }: { job: Job<unknown>; first: boolean; /** The keys that are kept here now. */ names: string[]; onEnd: (r: Got<unknown>) => void; onNone: () => void; save: (f: (b: Book) => void) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [anew, setAnew] = useState<false | 'offer' | 'sure'>(false);
  const over = useRef(false);
  const end = (r: Got<unknown>) => { if (!over.current) { over.current = true; onEnd(r); } };
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const { safe } = await loadBook();
      let key: CryptoKey, box: string;
      if (safe) { key = await openSafe(safe); box = safe.box; }
      else if (job.keep) {
        const made = await startSafe(engine.me?.username || engine.me?.name || 'GateCape');
        if (over.current) return;
        await save((b) => { if (b.safe) throw new Error('It was set up in another window just now. Please try again.'); b.safe = made.safe; });
        key = made.key; box = made.safe.box;
      } else throw new Error('Nothing is kept here any more.');
      if (over.current) return;
      end({ got: await job.run(key), box });
    } catch (e: any) {
      if (over.current) return;
      if (e instanceof NoCheck) onNone();
      setErr(e instanceof FaceCancelled ? 'It was not confirmed.' : e.message);
      setAnew((await loadBook()).safe ? 'offer' : false); setBusy(false);
    }
  };
  useEffect(() => { if (!first) void go(); return () => { over.current = true; }; }, []);
  if (anew === 'sure') return (
    <Ask onClose={() => setAnew('offer')}>
      <b>Set it up again?</b>
      <p className="small muted">Only if the passkey "GateCape SSH" (or "CapeTown SSH", its name before) was deleted from this device. The passwords and keys that are kept here cannot be opened without it, so they are deleted. Your list of servers stays.</p>
      {names.length > 0 && <p className="small" data-lost>These keys are deleted: <b>{names.join(', ')}</b></p>}
      <button className="danger" name="ssh-anewyes" onClick={() => save((b) => {
        delete b.safe; for (const s of b.servers) delete s.sealed; b.keys = b.keys.filter((k) => !k.sealed);
      }).then(() => { if (job.keep) { setAnew(false); setErr(null); void go(); } else end(job.alt ? 'alt' : 'closed'); }, (e) => { setErr(e.message); setAnew('offer'); })}>Delete them and set it up again</button>
      <button className="secondary" onClick={() => setAnew('offer')}>Cancel</button>
    </Ask>
  );
  return (
    <Ask onClose={() => end('closed')}>
      <div className="sxform" data-check>
        <b>{job.title}</b>
        <p className="small muted">{job.why}</p>
        {first && <p className="small muted">This device makes a passkey named "GateCape SSH" for it. Passwords and keys here open only with it, each time. Your device may take its own code or PIN instead.</p>}
        {job.keys && <p className="small" data-warnkeys>If this passkey is ever deleted, these keys are lost. Keep a copy of them, or another way into your servers.</p>}
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="ssh-check" disabled={busy} onClick={() => void go()}>{busy ? 'One moment…' : `Use ${faceName()}`}</button>
        {job.alt && <button className="secondary" name="ssh-checkalt" onClick={() => end('alt')}>{job.alt}</button>}
        <button className="secondary" name="ssh-checkno" onClick={() => end('closed')}>Cancel</button>
        {anew && err && <button className="link small" name="ssh-anew" disabled={busy} onClick={() => setAnew('sure')}>The passkey is gone</button>}
      </div>
    </Ask>
  );
}

export default function Ssh({ onClose }: { onClose: () => void }) {
  const [book, setBook] = useState<Book | null>(null);
  const [page, setPage] = useState<Page | null>({ is: 'servers' });
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [front, setFront] = useState(0);
  const [leave, setLeave] = useState<number | 'all' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(new Set<number>()), count = useRef(0);
  const [can, setCan] = useState<boolean | null>(null), [job, setJob] = useState<{ id: number; job: Job<unknown>; first: boolean; end: (r: Got<unknown>) => void } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const able = await faceMaybe(); setCan(able);
      let b = await loadBook();
      if (!able && await faceNever()) b = await dropBare(b);
      setBook(b);
    })().catch((e) => setErr(e.message));
    // A server or a key that another device of mine added, changed or deleted meanwhile.
    return onToolsArrived(() => { void loadBook().then(setBook, () => {}); });
  }, []);
  /** Where there is no check, passwords are not kept. Keys stay: there may be no other copy. */
  const dropBare = async (b: Book) => {
    if (!old(b).passwords.length) return b;
    setNote('This device has no fingerprint or face check, so passwords are not kept on it any more. You are asked at each connection.');
    return change((x) => { for (const s of x.servers) delete s.password; });
  };
  /** One question at a time: two terminals may ask at once, and each must see its own. */
  const line = useRef<Promise<unknown>>(Promise.resolve()), asked = useRef(0);
  const check = useCallback<Check>((j) => {
    const mine = line.current.then(async () => {
      if (j.still && !j.still()) return 'closed' as const;
      const first = !(await loadBook()).safe;
      return new Promise<never>((done) => setJob({ id: ++asked.current, job: j as Job<unknown>, first, end: (r) => { setJob(null); done(r as never); } }));
    });
    line.current = mine.catch(() => {});
    return mine;
  }, []);
  const none = () => { setCan(false); loadBook().then(dropBare).then(setBook).catch(() => {}); };
  const save = useCallback((f: (b: Book) => void) => change(f).then((b) => { setBook(b); setErr(null); }).catch((e) => { setErr(`Could not save: ${e.message}`); throw e; }), []);

  /** Puts everything that lies here without the check behind it, in one go. */
  const protect = () => check({
    title: 'Protect your passwords and keys', why: `Passwords and keys kept here now open only with ${faceName()}.`, keep: true, keys: old(book!).keys.length > 0, alt: old(book!).passwords.length ? 'Forget the passwords' : undefined,
    run: async (key) => {
      const b = await loadBook(), box = b.safe!.box, o = old(b), p = new Map<string, string>(), k = new Map<string, string>();
      for (const s of o.passwords) p.set(s.id, await sealPassword(key, s, s.password!));
      for (const x of o.keys) k.set(x.id, await sealKey(key, x, x.text));
      await save((n) => {
        fits(n, box);
        for (const s of n.servers) { const was = o.passwords.find((x) => x.id === s.id); if (!was) continue; if (s.auth === 'password' && s.password === was.password && hostId(s) === hostId(was) && s.user === was.user) { s.sealed = p.get(s.id); delete s.vault; } delete s.password; }
        for (const x of n.keys) if (bare(x) && k.has(x.id)) { x.sealed = k.get(x.id); x.text = ''; }
      });
    },
  }).then(async (r) => { if (r === 'alt') await save((b) => { for (const s of b.servers) delete s.password; }); return r !== 'closed'; });
  /** Everything that is kept on this device only goes into the Vault: read behind the check of the device, and taken away here only once the Vault has it. */
  const toVault = async () => {
    setNote(null);
    const was = here(await loadBook()), sealed = [...was.passwords, ...was.keys.filter((k) => k.sealed)];
    const p = new Map<string, string>(), k = new Map(was.keys.filter((x) => !x.sealed).map((x) => [x.id, x.text]));
    if (sealed.length) {
      const r = await check({ title: 'Move to the Vault', why: 'To read the passwords and keys that are kept on this device.', run: async (key) => {
        for (const s of was.passwords) p.set(s.id, await openPassword(key, s, s.sealed!));
        for (const x of was.keys) if (x.sealed) k.set(x.id, await openKey(key, x, x.sealed));
      } });
      if (typeof r === 'string') return;
    }
    let ids: string[];
    try { ids = await vaultKeep([...was.passwords.map((s) => passwordEntry(s, p.get(s.id)!)), ...was.keys.map((x) => keyEntry(x, k.get(x.id)!))], 'To keep your SSH passwords and keys'); } catch (e) { throw new Error(notOpened(e)); } finally { p.clear(); k.clear(); }
    let n = 0;
    await save((b) => {
      was.passwords.forEach((o, i) => { const s = b.servers.find((x) => x.id === o.id); if (s && s.sealed === o.sealed && !s.vault && hostId(s) === hostId(o) && s.user === o.user) { s.vault = ids[i]; delete s.sealed; delete s.came; n++; } });
      was.keys.forEach((o, i) => { const x = b.keys.find((y) => y.id === o.id); if (x && !x.vault && x.sealed === o.sealed && x.text === o.text) { x.vault = ids[was.passwords.length + i]; x.text = ''; delete x.sealed; n++; } });
    });
    setNote(n === 1 ? 'It is in the Vault now, and no longer kept on this device alone.' : `${n} passwords and keys are in the Vault now, and no longer kept on this device alone.`);
  };
  const connect = async (server: Server) => {
    const o = old(book!), k = server.auth === 'key' && o.keys.find((x) => x.id === server.keyId);
    if (can && (o.passwords.some((s) => s.id === server.id) || k) && !(await protect())) return;
    start(server);
  };
  const start = (server: Server) => { const id = ++count.current; setTabs((t) => [...t, { id, server }]); setFront(id); setPage(null); };
  const drop = (id: number) => {
    live.current.delete(id); setLeave(null);
    const rest = tabs.filter((t) => t.id !== id);
    setTabs(rest);
    if (!rest.length) setPage({ is: 'servers' }); else if (front === id) setFront(rest[rest.length - 1].id);
  };
  const closeTab = (id: number) => (live.current.has(id) ? setLeave(id) : drop(id));
  const closeAll = () => (live.current.size ? setLeave('all') : onClose());
  // Closing or reloading the page would end the connections without a word.
  useEffect(() => {
    if (!tabs.length) return;
    const on = (e: BeforeUnloadEvent) => { if (live.current.size) e.preventDefault(); };
    window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on);
  }, [tabs.length]);
  const alive = useCallback((id: number, on: boolean) => { if (on) live.current.add(id); else live.current.delete(id); }, []);
  const leavePage = () => (tabs.length ? setPage(null) : onClose());

  return <Safety.Provider value={{ can: !!can, check }}>
    {tabs.length > 0 && book && (
      <div className="backdrop top sxback">
        <div className={`modal sxwin${OWN_BAR ? ' sxbar' : ''}`}>
          <header>
            <div className="sxtabs" role="tablist">
              {tabs.map((t) => (
                <span key={t.id} className={`sxtab${t.id === front ? ' on' : ''}`}>
                  <button role="tab" aria-selected={t.id === front} name="ssh-tab" onClick={() => setFront(t.id)}>{title(t.server)}</button>
                  <button className="sxx" name="ssh-tabclose" aria-label={`Disconnect ${title(t.server)}`} title="Disconnect" onClick={() => closeTab(t.id)}><Icon d={I.close} size={14} /></button>
                </span>
              ))}
            </div>
            <button className="round flat" name="ssh-more" aria-label="Servers" title="Servers" onClick={() => setPage({ is: 'servers' })}><Icon d={I.plus} /></button>
            <button className="round flat" aria-label="Close" onClick={closeAll}><Icon d={I.close} /></button>
          </header>
          {tabs.map((t) => <Term key={t.id} tab={t} front={t.id === front && !page && leave === null && !job} shown={t.id === front} save={save} alive={alive} onDrop={() => drop(t.id)} />)}
        </div>
      </div>
    )}
    {page && book && (page.is === 'servers'
      ? <Shelf book={book} err={err} note={note} toVault={() => { toVault().catch((e) => setErr(e.message)); }} protect={() => { protect().catch((e) => setErr(e.message)); }} connect={(s) => { connect(s).catch((e) => setErr(e.message)); }} go={setPage} onClose={leavePage} />
      : page.is === 'vpn'
      ? <Vpn onClose={() => setPage({ is: 'servers' })} />
      : page.is === 'keys'
        ? <Keys book={book} save={save} onBack={() => setPage({ is: 'servers' })} />
        : <Edit book={book} server={page.server} save={save} onBack={() => setPage({ is: 'servers' })} />)}
    {!book && err && <Box name="SSH client" onClose={onClose}><p className="error" role="alert">{err}</p></Box>}
    {leave !== null && (
      <Ask onClose={() => setLeave(null)}>
        <b>{leave === 'all' && live.current.size > 1 ? `Close ${live.current.size} connections?` : 'Close this connection?'}</b>
        <p className="small muted">A program that is running in the terminal may be ended by the server.</p>
        <button className="danger" name="ssh-leave" onClick={() => (leave === 'all' ? onClose() : drop(leave))}>Close</button>
        <button className="secondary" onClick={() => setLeave(null)}>Cancel</button>
      </Ask>
    )}
    {job && <CheckAsk key={job.id} job={job.job} first={job.first} names={(book?.keys ?? []).filter((k) => k.sealed).map((k) => k.name)} onEnd={job.end} onNone={none} save={save} />}
  </Safety.Provider>;
}

function Box({ name, onBack, onClose, children }: { name: string; onBack?: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <div className="backdrop top sxover" onClick={onBack ?? onClose}>
      <div className="modal sxbox" onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack && <button className="round flat" name="ssh-back" aria-label="Back" onClick={onBack}><Icon d={I.back} /></button>}
          <b className="grow">{name}</b>
          {!onBack && <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>}
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top sxask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);

// ---------- the servers ----------
function Shelf({ book, err, note, toVault, protect, connect, go, onClose }: { book: Book; err: string | null; note: string | null; toVault: () => void; protect: () => void; connect: (s: Server) => void; go: (p: Page) => void; onClose: () => void }) {
  const [find, setFind] = useState(''), { can } = useContext(Safety), o = old(book), bareOnes = o.passwords.length + o.keys.length;
  const vault = useVaultHere(), h = here(book), alone = h.passwords.length + h.keys.length;
  const may = engine.config.ssh === 'all' || (engine.config.ssh === 'admin' && engine.role === 'admin');
  const mayVpn = engine.config.vpn === 'all' || (engine.config.vpn === 'admin' && engine.role === 'admin');
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const list = book.servers.filter((s) => words.every((w) => `${s.name} ${s.user}@${s.host}`.toLowerCase().includes(w))).sort((a, b) => title(a).localeCompare(title(b), undefined, { numeric: true }));
  return (
    <Box name="SSH client" onClose={onClose}>
      {!may && <p className="error small" role="alert">{engine.config.ssh ? 'On this GateCape server only administrators may open SSH connections.' : 'GateCape\u2019s server cannot open SSH connections yet: it needs its update. You can add your servers already.'}</p>}
      <div className="shnew">
        <button name="ssh-new" onClick={() => go({ is: 'server', server: null })}><Icon d={I.plus} size={18} /> New server</button>
        <button className="secondary" name="ssh-keys" onClick={() => go({ is: 'keys' })}><Icon d={S.key} size={18} /> Keys</button>
        <button className="secondary" name="ssh-vpn" onClick={() => go({ is: 'vpn' })}><Icon d={I.shield} size={18} /> VPN</button>
      </div>
      {err && <p className="error small" role="alert">{err}</p>}
      {note && <p className="small" role="status">{note}</p>}
      {can && bareOnes > 0 && <div className="sxform" data-bare><p className="small">Passwords and keys here are not protected with {faceName()} yet.</p><button className="secondary" name="ssh-protect" onClick={protect}>Protect them</button></div>}
      {vault && alone > 0 && !(can && bareOnes > 0) && <div className="sxform" data-alone><p className="small">{alone === 1 ? (h.keys.length ? 'One key is' : 'One password is') : `${alone} passwords and keys are`} kept on this device only. In the Vault {alone === 1 ? 'it is' : 'they are'} on all your devices.</p><button className="secondary" name="ssh-movevault" onClick={toVault}>Move to the Vault</button></div>}
      {book.servers.length > 6 && <input name="ssh-find" placeholder="Search" aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} />}
      {list.map((s) => (
        <div key={s.id} className="shrow" data-server={title(s)}>
          <button className="rowbtn" name="ssh-connect" disabled={s.via ? !mayVpn : !may} onClick={() => connect(s)}>
            <span className="shmark sxmark" aria-hidden="true"><Icon d={S.server} size={22} /></span>
            <span className="grow"><span className="rowtitle">{title(s)}</span><span className="small muted sxline">{s.user}@{s.host}{s.port !== 22 && `:${s.port}`}{s.via && ' \u00b7 through a VPN'}</span></span>
          </button>
          <button className="round flat" name="ssh-edit" aria-label={`Change ${title(s)}`} title="Change" onClick={() => go({ is: 'server', server: s })}><Icon d={I.edit} size={20} /></button>
        </div>
      ))}
      <p className="small muted">Terminals on your own servers. What you type and see is encrypted between this device and the server; GateCape passes it on and cannot read it. Your list of servers is kept encrypted on your devices and goes from one to the other end-to-end encrypted. Passwords and keys are kept in your Vault; where there is none, on this device behind its fingerprint or face check. Connections reach a server from GateCape's address, not from yours. For 14 days GateCape keeps a sealed mark of which account connected where, to answer complaints about abuse.</p>
    </Box>
  );
}

function Edit({ book, server, save, onBack }: { book: Book; server: Server | null; save: (f: (b: Book) => void) => Promise<void>; onBack: () => void }) {
  const [s, setS] = useState({ name: server?.name ?? '', host: server?.host ?? '', port: String(server?.port ?? 22), user: server?.user ?? '', auth: server?.auth ?? 'password', keyId: server?.keyId ?? book.keys[0]?.id ?? '', password: '', from: undefined as { id: string; name: string; secret: string } | undefined, vault: server?.vault, sealed: server?.sealed, via: server?.via ?? '' });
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
      onBack();
    } catch (e) { setErr(notOpened(e)); setBusy(false); }
  };
  /** A password or a key that is in the Vault already. */
  const pick = async () => {
    setErr(null);
    const p = parts();
    try {
      if (s.auth === 'password') {
        const e = await vaultChoose('password', 'To choose the password of this server', fitFor(p.user.trim(), p.host));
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
  const known = server && book.hosts[hostId(server)];
  return (
    <Box name={server ? 'Server' : 'New server'} onBack={onBack} onClose={onBack}>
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
            : <p className="small muted">There is no key here yet. Add one under Keys on the page before{vault ? ', or choose one that is in the Vault' : ''}.</p>}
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
function Keys({ book, save, onBack }: { book: Book; save: (f: (b: Book) => void) => Promise<void>; onBack: () => void }) {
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
    <Box name="Keys" onBack={onBack} onClose={onBack}>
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
function Prompt({ q, onDone }: { q: Question; onDone: (a: Answer | null) => void }) {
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
      const e = await vaultChoose('password', `To choose the password for ${q.pick!.user}@${q.pick!.host}`, fitFor(q.pick!.user, q.pick!.host));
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

// ---------- a terminal ----------
const enc = new TextEncoder();
const COLOURS = { background: '#10151b', foreground: '#dfe6ec', cursor: '#7fd6c9', cursorAccent: '#10151b', selectionBackground: '#35506a', black: '#1b232c', red: '#f0716b', green: '#7cc77f', yellow: '#e5c268', blue: '#6aaef0', magenta: '#c792ea', cyan: '#62cfc6', white: '#d5dde4', brightBlack: '#6d7b89', brightRed: '#ff8f89', brightGreen: '#9be09d', brightYellow: '#f5d98a', brightBlue: '#8cc4ff', brightMagenta: '#dcb0f7', brightCyan: '#86e6de', brightWhite: '#ffffff' };
/**
 * Text from the clipboard as it may go to a terminal: without control characters, which a page can hide in what one
 * copies from it (they would press keys, or end the paste early so that the rest runs), and without the line end after a
 * single line, so that a copied command waits for Enter.
 */
export function pasteText(text: string): string {
  const t = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
  return /^[^\n]*\n+$/.test(t) ? t.replace(/\n+$/, '') : t;
}
/**
 * Since iOS 26 an iPhone lays its bar with two arrows and a tick over the page, above the keyboard, and does not count
 * it in the visible height; a page can't switch it off. So room is left for it under the keys. Older iPhones count it.
 */
const OWN_BAR = /iPhone|iPod/.test(navigator.userAgent) && typeof CSS !== 'undefined' && CSS.supports('anchor-name: --a');

/** The keys a phone's keyboard has not. Arrows, Home and End depend on what the program in the terminal has asked for. */
const KEYS: [string, string, string][] = [['Esc', '\x1b', 'Escape'], ['Tab', '\t', 'Tab'], ['ctrl', '', 'Ctrl'], ['alt', '', 'Alt'], ['←', 'D', 'Left'], ['↑', 'A', 'Up'], ['↓', 'B', 'Down'], ['→', 'C', 'Right'], ['/', '/', 'Slash'], ['|', '|', 'Pipe'], ['-', '-', 'Minus'], ['~', '~', 'Tilde'], ['Home', 'H', 'Home'], ['End', 'F', 'End'], ['PgUp', '\x1b[5~', 'Page up'], ['PgDn', '\x1b[6~', 'Page down']];

function Term({ tab, front, shown, save, alive, onDrop }: { tab: Tab; front: boolean; shown: boolean; save: (f: (b: Book) => void) => Promise<void>; alive: (id: number, on: boolean) => void; onDrop: () => void }) {
  const box = useRef<HTMLDivElement>(null), term = useRef<Terminal | null>(null), fit = useRef<FitAddon | null>(null), line = useRef<Connection | null>(null);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<{ is: 'wait' | 'open' | 'over'; text: string; bad?: boolean }>({ is: 'wait', text: 'Connecting…' });
  const [ask, setAsk] = useState<{ q: Question; done: (a: Answer | null) => void } | null>(null);
  const [host, setHost] = useState<{ now: HostKey; was?: HostKey; done: (ok: boolean) => void } | null>(null);
  const [held, setHeld] = useState({ ctrl: false, alt: false });
  /** Several lines that wait for a yes, or `hand`: the browser did not give the clipboard, so the person pastes into a field. */
  const { check } = useContext(Safety);
  const [pasting, setPasting] = useState<{ text: string; hand?: string } | null>(null);
  const heldR = useRef(held); heldR.current = held;
  const server = tab.server, now = useRef(server);

  const type = (text: string) => {
    const h = heldR.current;
    if ((h.ctrl || h.alt) && text.length === 1) {
      if (h.ctrl) { const c = text.toUpperCase().charCodeAt(0); if (c >= 63 && c <= 95) text = c === 63 ? '\x7f' : String.fromCharCode(c & 31); else if (text === ' ') text = '\0'; }
      if (h.alt) text = `\x1b${text}`;
      setHeld({ ctrl: false, alt: false });
    }
    line.current?.write(enc.encode(text));
  };

  const put = (text: string) => { setPasting(null); setHeld({ ctrl: false, alt: false }); heldR.current = { ctrl: false, alt: false }; term.current?.paste(text); };
  /** Everything that is pasted comes through here. A program that knows about pasting (most shells do) gets it as one piece; for others each line end is an Enter, so that is asked first. */
  const insert = (raw: string) => {
    const text = pasteText(raw);
    if (!text || !line.current) return;
    if (text.includes('\n') && !term.current?.modes.bracketedPasteMode) setPasting({ text }); else put(text);
  };

  // The screen of the terminal stays through a new connection, so what was there can still be read.
  useEffect(() => {
    const t = new Terminal({ theme: COLOURS, fontFamily: 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace', fontSize: innerWidth < 500 ? 12 : 14, lineHeight: 1.15, cursorBlink: true, scrollback: 5000, macOptionIsMeta: true,
      // A link that a server's output hides behind other words is not opened from here.
      linkHandler: { activate: () => {} } });
    const f = new FitAddon(); t.loadAddon(f); t.open(box.current!);
    term.current = t; fit.current = f;
    t.onData(type);
    t.onBinary((s) => line.current?.write(Uint8Array.from(s, (c) => c.charCodeAt(0))));
    t.onResize(({ cols, rows }) => line.current?.resize(cols, rows));
    // Ctrl+C with a selection copies, as people expect on Windows; Ctrl+V is left to the browser, which pastes.
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || !e.ctrlKey || e.altKey || e.metaKey) return true;
      const k = e.key.toLowerCase();
      if (k === 'c' && (e.shiftKey || t.hasSelection())) { e.preventDefault(); if (t.hasSelection()) { navigator.clipboard.writeText(t.getSelection()).catch(() => {}); t.clearSelection(); } return false; }
      return k !== 'v';
    });
    // Before xterm.js, which would send the text as it is.
    const onPaste = (e: ClipboardEvent) => { e.preventDefault(); e.stopPropagation(); insert(e.clipboardData?.getData('text/plain') ?? ''); };
    box.current!.addEventListener('paste', onPaste, true);
    // When the phone's keyboard comes up the screen gets shorter: the line being typed stays in sight.
    const size = () => { if (!box.current?.offsetParent) return; f.fit(); if (document.documentElement.classList.contains('kb-open')) t.scrollToBottom(); };
    const o = new ResizeObserver(size); o.observe(box.current!); size();
    return () => { o.disconnect(); t.dispose(); term.current = null; };
  }, []);
  useLayoutEffect(() => { if (shown) fit.current?.fit(); }, [shown]);
  useEffect(() => { if (front && state.is === 'open' && !ask && !host && !pasting) term.current?.focus(); }, [front, state.is, ask, host, pasting]);

  useEffect(() => {
    let gone = false, open: Connection | null = null;
    (async () => {
      const book = await loadBook();
      if (gone) return;
      // The server as it is kept now: the list on the screen may be older.
      const mine = book.servers.find((s) => s.id === server.id) ?? server;
      now.current = mine;
      const t = term.current!, id = hostId(mine), known = book.hosts[id];
      setState({ is: 'wait', text: 'Connecting…' });
      const c = (open = line.current = new Connection(mine, book.keys.find((k) => k.id === mine.keyId), known, {
        say: (text) => { if (!gone) setState({ is: 'wait', text }); },
        newKey: (now) => new Promise<boolean>((done) => { if (gone) done(false); else setHost({ now, was: known, done }); }).then(async (ok) => { if (!gone) setHost(null); if (ok) await save((b) => { b.hosts[id] = now; }); return ok; }),
        ask: (q) => new Promise<Answer | null>((done) => { if (gone) done(null); else setAsk({ q, done }); }).then((a) => { if (!gone) setAsk(null); return a; }),
        // Waited for before the terminal opens, so that what is typed into the Vault's window cannot land in the terminal.
        keepPassword: async (password, where, from) => {
          try {
            const id = where === 'vault' ? (await vaultKeep([{ ...passwordEntry(mine, password), from }], `To keep the password of ${title(mine)}`))[0] : undefined;
            const r = id ? null : await check({ title: 'Keep the password', why: `For ${title(mine)}.`, keep: true, still: () => !gone, run: (key) => sealPassword(key, mine, password) });
            if (typeof r === 'string') throw new VaultClosed();
            await save((b) => { if (r) fits(b, r.box); const s = b.servers.find((x) => x.id === mine.id); if (!s || s.auth !== 'password' || hostId(s) !== hostId(mine) || s.user !== mine.user) return; delete s.password; delete s.vault; delete s.sealed; delete s.came; if (id) s.vault = id; else s.sealed = r!.got; });
          } catch (e) { if (!gone) t.write(`\x1b[33m${e instanceof VaultClosed ? 'The password was not kept: it was not confirmed.' : 'The password could not be kept.'}\x1b[0m\r\n`); }
        },
        fromSafe: async (what, why) => {
          const k = what === 'key' ? book.keys.find((x) => x.id === mine.keyId) : undefined;
          const r = await check({ title: 'Sign in', why: `${why}.`, alt: k ? undefined : 'Type the password', still: () => !gone, run: (key) => (k ? openKey(key, k, k.sealed!) : openPassword(key, mine, mine.sealed!)) });
          return typeof r !== 'string' ? { secret: r.got } : r === 'alt' ? 'type' : 'closed';
        },
        forget: () => { save((b) => { const s = b.servers.find((x) => x.id === mine.id); if (s && s.sealed === mine.sealed) delete s.sealed; }).catch(() => {}); },
        fromVault: (id, why) => vaultRead(id, why, (e) => (e.kind === 'password' && keptBefore(e, mine) ? vaultSite(mine) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) return 'closed' as const; throw e; }),
        data: (b) => new Promise((done) => { if (gone) done(); else t.write(b, done); }),
        size: () => ({ cols: t.cols, rows: t.rows }),
        open: () => { if (!gone) { alive(tab.id, true); setState({ is: 'open', text: '' }); } },
      }, mine.via ? (say) => tunnelOf(mine.via!, say) : undefined));
      const end = await c.run().then((text) => ({ text }), (e) => ({ text: e.message as string, bad: true }));
      if (gone) return;
      endLease(); alive(tab.id, false); setAsk(null); setHost(null); setPasting(null); setHeld({ ctrl: false, alt: false });
      // A program that took the whole screen, or the mouse, would leave the terminal in that state.
      t.write('\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\x1b[0m\r\n');
      setState({ is: 'over', ...end });
    })().catch((e) => { if (!gone) setState({ is: 'over', text: e.message, bad: true }); });
    return () => { gone = true; open?.close(); alive(tab.id, false); };
  }, [round]);

  const hold = (e: Ptr) => e.preventDefault(); // the keyboard of the phone stays up
  const press = (label: string, code: string) => {
    if (label === 'ctrl' || label === 'alt') return setHeld((h) => ({ ...h, [label]: !h[label as 'ctrl' | 'alt'] }));
    type(/^[A-H]$/.test(code) ? `\x1b${term.current?.modes.applicationCursorKeysMode ? 'O' : '['}${code}` : code);
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) insert(text); else setPasting({ text: '', hand: 'There is no text in the clipboard.' });
    } catch { setPasting({ text: '', hand: 'The browser did not hand over the clipboard. Press and hold in the field and choose Paste.' }); }
  };
  return (
    <div className="sxterm" data-ssh={state.is} hidden={!shown}>
      <div className="sxscreen" ref={box} />
      {state.is !== 'open' && (
        <div className="sxstate" role="status">
          <span className={state.bad ? 'error' : undefined}>{state.text}</span>
          {state.is === 'over' && <><button name="ssh-again" onClick={() => setRound((n) => n + 1)}>Connect again</button><button className="secondary" name="ssh-done" onClick={onDrop}>Close</button></>}
        </div>
      )}
      {state.is === 'open' && (
        <div className="sxkeys" role="toolbar" aria-label="Keys">
          <button className="sxpaste" name="ssh-paste" onPointerDown={hold} onClick={paste}>Paste</button>
          {KEYS.map(([label, code, say]) => <button key={label} aria-label={say} aria-pressed={label in held ? held[label as 'ctrl' | 'alt'] : undefined} className={label in held && held[label as 'ctrl' | 'alt'] ? 'on' : ''} onPointerDown={hold} onClick={() => press(label, code)}>{label === 'ctrl' ? 'Ctrl' : label === 'alt' ? 'Alt' : label}</button>)}
        </div>
      )}
      {ask && shown && <Prompt q={ask.q} key={ask.q.title + (ask.q.error ?? '')} onDone={ask.done} />}
      {pasting && shown && (pasting.hand
        ? <Ask onClose={() => setPasting(null)}>
          <b>Paste</b>
          <p className="small muted">{pasting.hand}</p>
          <textarea name="ssh-pastefield" autoFocus rows={5} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pasting.text} onChange={(e) => setPasting({ ...pasting, text: e.target.value })} />
          <button name="ssh-pasteyes" disabled={!pasting.text} onClick={() => insert(pasting.text)}>Continue</button>
          <button className="secondary" name="ssh-pasteno" onClick={() => setPasting(null)}>Cancel</button>
        </Ask>
        : <Ask onClose={() => setPasting(null)}>
          <b>Paste {pasting.text.replace(/\n$/, '').split('\n').length} lines?</b>
          <p className="small muted">The program in this terminal takes each line as if you had pressed Enter after it, so commands run at once.</p>
          <pre className="sxpasted">{pasting.text}</pre>
          {/* Many press Enter right after pasting: that must not be the yes. */}
          <button name="ssh-pasteyes" onClick={() => put(pasting.text)}>Paste</button>
          <button className="secondary" name="ssh-pasteno" autoFocus onClick={() => setPasting(null)}>Cancel</button>
        </Ask>)}
      {host && shown && (
        <Ask onClose={() => host.done(false)}>
          <b>{host.was ? 'The key of this server has changed' : 'Is this your server?'}</b>
          {host.was
            ? <p className="small">{hostName(now.current)}{now.current.via && ' inside the VPN'} shows another key than before. That is normal after the server was set up again. If it was not, somebody may be between you and the server: do not go on, and do not enter a password.</p>
            : <p className="small">You connect to {hostName(now.current)}{now.current.via && ' inside the VPN'} for the first time from this device. It shows this key:</p>}
          <p className="small"><b>{kind(host.now.type)}</b><br /><code className="sxprint" data-print>{host.now.print}</code></p>
          {host.was && <p className="small muted">Known until now: {kind(host.was.type)}<br /><code className="sxprint">{host.was.print}</code></p>}
          <p className="small muted">To be sure, compare it with what this command prints on the server itself:<br /><code className="sxprint">ssh-keygen -lf /etc/ssh/ssh_host_{/rsa/.test(host.now.type) ? 'rsa' : /ecdsa/.test(host.now.type) ? 'ecdsa' : 'ed25519'}_key.pub</code></p>
          {host.was
            ? <><button className="secondary" name="ssh-hostno" onClick={() => host.done(false)}>Do not connect</button><button className="danger" name="ssh-hostyes" onClick={() => host.done(true)}>I know why, use the new key</button></>
            : <><button name="ssh-hostyes" onClick={() => host.done(true)}>Connect and remember it</button><button className="secondary" name="ssh-hostno" onClick={() => host.done(false)}>Cancel</button></>}
        </Ask>
      )}
    </div>
  );
}
