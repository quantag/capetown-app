// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { OWN_BAR } from '../lib/keyboard';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Terminal } from '@xterm/xterm';
import './sheet.css';
import './ssh.css';
import { engine } from '../lib/host';
import { Connection, type Answer, type Question } from '../lib/ssh/client';
import { change, hostId, keptBefore, loadBook, passwordEntry, title, vaultNeed, vaultSite, type Book, type HostKey, type Server } from '../lib/ssh/store';
import { NoCheck, openKey, openPassword, openSafe, sealKey, sealPassword, startSafe } from '../lib/ssh/safe';
import { FaceCancelled, faceMaybe, faceName, faceNever } from '../lib/vault/face';
import { VaultClosed, endLease, vaultKeep, vaultTogether } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import { tunnelOf, vpnNeed } from '../lib/vpn/keys';
import type { Opened } from '../lib/projects/start';
import { EnvBar, EnvTag } from './EnvTag';
import { Full } from './Full';
import { Ask, LEAVE, TermScreen } from './TermScreen';
import Vpn from './Vpn';
import { I, Icon } from './icons';
import { Box, Edit, HostAsk, Keys, Prompt, S, Safety, bare, fits, keyEntry, notOpened, useVaultHere, type Check, type Got, type Job } from './SshServer';

/**
 * The SSH client, a tool in Apps: the person's servers, the keys to sign in with, and terminals, several at once.
 * The connection is lib/ssh/client.ts, what is kept is lib/ssh/store.ts; this file is only the windows.
 *
 * A terminal is closed only by its own button, never by a press beside the window or a stray Escape.
 */
interface Tab { id: number; server: Server }
type Page = { is: 'servers' } | { is: 'server'; server: Server | null } | { is: 'keys' } | { is: 'vpn' };

const old = (b: Book) => ({ passwords: b.servers.filter((s) => s.password !== undefined), keys: b.keys.filter(bare) });
/** What is kept on this device only, and can go into the Vault. */
const here = (b: Book) => ({ passwords: b.servers.filter((s) => s.auth === 'password' && s.sealed && !s.vault), keys: b.keys.filter((k) => !k.vault && (k.sealed || k.text)) });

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

export default function Ssh({ onClose, start: begin }: Opened) {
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
    if (!rest.length) { if (begin) onClose(); else setPage({ is: 'servers' }); } else if (front === id) setFront(rest[rest.length - 1].id);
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
  // Opened from Projects at one server: its terminal, by the press there.
  const begun = useRef(false);
  useEffect(() => {
    if (!book || begun.current || begin?.is !== 'open') return;
    begun.current = true;
    const s = book.servers.find((x) => x.id === begin.id);
    if (s) connect(s).catch((e) => setErr(e.message)); else setErr('This server is not in the SSH client any more.');
  }, [book]);

  return <Safety.Provider value={{ can: !!can, check }}>
    {tabs.length > 0 && book && (
      <div className="backdrop top sxback">
        <div className={`modal sxwin${OWN_BAR ? ' sxbar' : ''}`}>
          <header>
            <div className="sxtabs" role="tablist">
              {tabs.map((t) => (
                <span key={t.id} className={`sxtab${t.id === front ? ' on' : ''}`}>
                  <button role="tab" aria-selected={t.id === front} name="ssh-tab" onClick={() => setFront(t.id)}><EnvTag kind="ssh" id={t.server.id} />{title(t.server)}</button>
                  <button className="sxx" name="ssh-tabclose" aria-label={`Disconnect ${title(t.server)}`} title="Disconnect" onClick={() => closeTab(t.id)}><Icon d={I.close} size={14} /></button>
                </span>
              ))}
            </div>
            <button className="round flat" name="ssh-more" aria-label="Servers" title="Servers" onClick={() => setPage({ is: 'servers' })}><Icon d={I.plus} /></button>
            <Full app="ssh" wide />
            <button className="round flat" aria-label="Close" onClick={closeAll}><Icon d={I.close} /></button>
          </header>
          <EnvBar kind="ssh" id={tabs.find((t) => t.id === front)?.server.id} />
          {tabs.map((t) => <Term key={t.id} tab={t} front={t.id === front && !page && leave === null && !job} shown={t.id === front} save={save} alive={alive} onDrop={() => drop(t.id)} />)}
        </div>
      </div>
    )}
    {page && book && (page.is === 'servers'
      ? <Shelf book={book} err={err} note={note} toVault={() => { toVault().catch((e) => setErr(e.message)); }} protect={() => { protect().catch((e) => setErr(e.message)); }} connect={(s) => { connect(s).catch((e) => setErr(e.message)); }} go={setPage} onClose={leavePage} />
      : page.is === 'vpn'
      ? <Vpn onBack={() => setPage({ is: 'servers' })} onClose={leavePage} />
      : page.is === 'keys'
        ? <Keys book={book} save={save} onBack={() => setPage({ is: 'servers' })} onClose={leavePage} />
        : <Edit book={book} server={page.server} save={save} onBack={() => setPage({ is: 'servers' })} onClose={leavePage} />)}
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
            <span className="grow"><span className="rowtitle">{title(s)}<EnvTag kind="ssh" id={s.id} /></span><span className="small muted sxline">{s.user}@{s.host}{s.port !== 22 && `:${s.port}`}{s.via && ' \u00b7 through a VPN'}</span></span>
          </button>
          <button className="round flat" name="ssh-edit" aria-label={`Change ${title(s)}`} title="Change" onClick={() => go({ is: 'server', server: s })}><Icon d={I.edit} size={20} /></button>
        </div>
      ))}
      <p className="small muted">Terminals on your own servers. What you type and see is encrypted between this device and the server; GateCape passes it on and cannot read it. Your list of servers is kept encrypted on your devices and goes from one to the other end-to-end encrypted. Passwords and keys are kept in your Vault; where there is none, on this device behind its fingerprint or face check. Connections reach a server from GateCape's address, not from yours. For 14 days GateCape keeps a sealed mark of which account connected where, to answer complaints about abuse.</p>
    </Box>
  );
}

// ---------- a terminal ----------
function Term({ tab, front, shown, save, alive, onDrop }: { tab: Tab; front: boolean; shown: boolean; save: (f: (b: Book) => void) => Promise<void>; alive: (id: number, on: boolean) => void; onDrop: () => void }) {
  const term = useRef<Terminal | null>(null), line = useRef<Connection | null>(null);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<{ is: 'wait' | 'open' | 'over'; text: string; bad?: boolean }>({ is: 'wait', text: 'Connecting…' });
  const [ask, setAsk] = useState<{ q: Question; done: (a: Answer | null) => void } | null>(null);
  const [host, setHost] = useState<{ now: HostKey; was?: HostKey; done: (ok: boolean) => void } | null>(null);
  const { check } = useContext(Safety);
  const server = tab.server, now = useRef(server);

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
      // Behind a VPN its keys and the server's are two entries of the Vault: one question for both. The server's is
      // among them only once its key was checked.
      const vault = vaultTogether(mine.via ? [await vpnNeed(mine.via), known ? vaultNeed(mine, book.keys) : {}] : [], `To connect to ${title(mine)} through its VPN`);
      if (gone) return;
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
        fromVault: (id, why) => vault.read(id, why, (e) => (e.kind === 'password' && keptBefore(e, mine) ? vaultSite(mine) : undefined)).then((e) => e && { secret: e.secret, pass: e.pass, user: e.user, site: e.site, note: e.note }, (e) => { if (e instanceof VaultClosed) return 'closed' as const; throw e; }),
        data: (b) => new Promise((done) => { if (gone) done(); else t.write(b, done); }),
        size: () => ({ cols: t.cols, rows: t.rows }),
        open: () => { vault.end(); if (!gone) { alive(tab.id, true); setState({ is: 'open', text: '' }); } },
      }, mine.via ? (say) => tunnelOf(mine.via!, say, vault.read) : undefined));
      const end = await c.run().then((text) => ({ text }), (e) => ({ text: e.message as string, bad: true }));
      vault.end();
      if (gone) return;
      endLease(); alive(tab.id, false); setAsk(null); setHost(null);
      t.write(LEAVE);
      setState({ is: 'over', ...end });
    })().catch((e) => { if (!gone) setState({ is: 'over', text: e.message, bad: true }); });
    return () => { gone = true; open?.close(); alive(tab.id, false); };
  }, [round]);

  return (
    <div className="sxterm" data-ssh={state.is} hidden={!shown}>
      <TermScreen term={term} open={state.is === 'open'} shown={shown} focus={front && !ask && !host} write={(b) => line.current?.write(b)} resize={(c, r) => line.current?.resize(c, r)}>
      {state.is !== 'open' && (
        <div className="sxstate" role="status">
          <span className={state.bad ? 'error' : undefined}>{state.text}</span>
          {state.is === 'over' && <><button name="ssh-again" onClick={() => setRound((n) => n + 1)}>Connect again</button><button className="secondary" name="ssh-done" onClick={onDrop}>Close</button></>}
        </div>
      )}
      </TermScreen>
      {ask && shown && <Prompt q={ask.q} key={ask.q.title + (ask.q.error ?? '')} onDone={ask.done} />}
      {host && shown && <HostAsk server={now.current} now={host.now} was={host.was} onDone={host.done} />}
    </div>
  );
}
