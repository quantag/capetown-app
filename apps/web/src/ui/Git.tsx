// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { engine } from '../lib/engine';
import { isLocked, onLock } from '../lib/applock';
import { childrenOf, closeDisk, diskNow, onDiskClosed, pathText, touchDisk, type DiskNow, type Item } from '../lib/disk/files';
import { sizeText } from '../lib/disk/disk';
import { readDisk } from '../lib/code/disk';
import { OPEN_BYTES, readBytes, type CodeFile } from '../lib/code/store';
import { hasFolders, toFolder, toZip } from '../lib/git/computer';
import type { Diff } from '../lib/git/diff';
import { placeOf, type Certs, type Question } from '../lib/git/certs';
import { GitError, type Door } from '../lib/git/engine';
import { GITHUB, TOKEN_PAGE, reposOf, whoami, type Repo as OnGithub } from '../lib/git/github';
import { httpsDoor } from '../lib/git/https';
import { pageOf, readRemote, repoName, shortName, type Remote } from '../lib/git/remote';
import { Repo, removeRepo, reposOn, type Found, type Row, type Ways } from '../lib/git/repo';
import { newGitKey, sshDoor, usableKeys } from '../lib/git/ssh';
import { ACCOUNTS_MAX, accountTitle, certOf, change, entryFor, forgetCert, keepCert, keptFor, secretOk, userOk, loadBook, meOf, plainName, setMe, type Account, type Book, type Cert } from '../lib/git/store';
import { dropTokens, forgetToken, tokenOf } from '../lib/git/tokens';
import type { Author, CommitInfo, TreeChange } from '../lib/git/types';
import type { HostKey, Key } from '../lib/ssh/store';
import { dateTime } from '../lib/time';
import { onToolsArrived } from '../lib/tools/changed';
import { pairs } from '../lib/db/cert';
import { copyPlain } from '../lib/vault/clip';
import { VaultClosed, vaultChoose, vaultKeep, vaultRemoveIf } from '../lib/vault/apps';
import type { Opened } from '../lib/projects/start';
import { EnvTag } from './EnvTag';
import { Full } from './Full';
import { CommitRow, DiffView, G, Path, Sign, plural } from './GitParts';
import { I, Icon } from './icons';
import { CloseX, ToolBox, TYPED, type Unsaved } from './ToolBox';
import './sheet.css';
import './ssh.css';
import './git.css';

/**
 * Git, a tool in Apps: repositories of GitHub and other git servers as folders on the person's Disk. Clone, look at
 * what changed, commit, branches, pull and push. The work is in lib/git; this file is only the windows.
 *
 * Tokens and SSH keys are in the Vault and nowhere else. Nothing is sent by itself: each push is pressed and asked
 * once more in words. What a repository says (names, messages, code) is text of somebody else and is shown as text.
 */
const CodeInChats = lazy(() => import('./CodeInChats'));
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Step = { text: string; part?: number } | null;
type HostAsk = { host: string; now: HostKey; was?: HostKey; done: (ok: boolean) => void };
type CertAskOf = { q: Question; done: (ok: boolean) => void };
/** `need`: a clone was refused at this address for want of an account; after one was added it goes back to the clone. */
type Page = { is: 'list' } | { is: 'clone'; address?: string } | { is: 'accounts'; need?: Remote & { address: string } };
/** What the X asks while something runs. */
const RUNNING: Unsaved = { title: 'Stop and close Git?', text: 'It is still at work. What is not finished is stopped.', yes: 'Stop and close' };

const Box = (p: { name: string; onBack?: () => void; onClose: () => void; unsaved?: Unsaved | false | null; children: ReactNode }) => <ToolBox back="git-back" over="" box="shshelf gtbox" full="git" {...p} />;
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm gtask" role="dialog" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);
const Progress = ({ step, onStop }: { step: NonNullable<Step>; onStop?: () => void }) => (
  <div className="gtbar" role="status" data-step><span>{step.text}{step.part !== undefined && <span className="gtprog" style={{ display: 'block', marginTop: 6 }}><i style={{ width: `${Math.round(step.part * 100)}%` }} /></span>}</span>{onStop && <button className="secondary" name="git-stop" onClick={onStop}>Stop</button>}</div>
);

/** The account a repository is signed in with: the one it was cloned with if it still is for that server, or the only one there. */
function accountFor(book: Book, r: Remote, id?: string): Account | undefined {
  const fit = book.accounts.filter((a) => a.host === r.host && (r.kind === 'ssh' ? a.kind === 'ssh' : a.kind === 'token' && (a.port ?? 443) === (r.port ?? 443)));
  return fit.find((a) => a.id === id) ?? fit[0];
}

export default function Git({ onClose, start }: Opened) {
  const [now, setNow] = useState<DiskNow | null>(null);
  const [shut, setShut] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [page, setPage] = useState<Page>({ is: 'list' });
  const [repo, setRepo] = useState<Repo | null>(null);
  const [step, setStep] = useState<Step>(null);
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState<Found | null>(null);
  const [host, setHost] = useState<HostAsk | null>(null);
  const [cert, setCert] = useState<CertAskOf | null>(null);
  const [me, setMeAsk] = useState<{ done: (a: Author | null) => void } | null>(null);
  const live = useRef(true), repoR = useRef<Repo | null>(null), abort = useRef<AbortController | null>(null);
  repoR.current = repo;
  const loadAccounts = useCallback(() => loadBook().then((b) => { if (live.current) setBook(b); return b; }), []);
  const say = useCallback((text: string, part?: number) => { if (live.current) setStep({ text, part }); }, []);

  const load = useCallback(async () => {
    setShut(null); setErr(null);
    try { const n = await diskNow(); if (live.current) setNow(n); } catch (e) { if (live.current) setShut(e instanceof VaultClosed ? 'Your repositories lie on your Disk, and its key is in your Vault.' : words(e)); }
  }, []);
  useEffect(() => {
    live.current = true;
    void loadAccounts(); void load();
    // The Disk's key was let go, or GateCape locked: everything that was read with it goes from the screen too.
    const drop = () => { abort.current?.abort(); repoR.current?.stop(); setRepo(null); setNow(null); setStep(null); setPage({ is: 'list' }); setShut('The Disk was closed. Open it again to go on.'); };
    const offs = [onToolsArrived(() => void loadAccounts()), onDiskClosed(() => { if (live.current) drop(); }), onLock(() => { if (isLocked()) { setHost((h) => { h?.done(false); return null; }); setCert((c) => { c?.done(false); return null; }); setMeAsk((m) => { m?.done(null); return null; }); } })];
    return () => { live.current = false; for (const f of offs) f(); abort.current?.abort(); repoR.current?.close(); dropTokens(); closeDisk(); };
  }, [load, loadAccounts]);

  /** The name and address for commits, asked for once. */
  const author = useCallback(async (): Promise<Author> => {
    const m = meOf(await loadBook());
    if (m) return { name: m.name, email: m.email };
    const a = await new Promise<Author | null>((done) => setMeAsk({ done }));
    setMeAsk(null);
    if (!a) throw new GitError('A commit needs a name and an address.', 'own');
    await setMe(a.name, a.email); void loadAccounts();
    return a;
  }, [loadAccounts]);
  /** How a repository's server is reached: with its account's token or key where there is one. */
  const waysFor = useCallback((remote: Remote, account: () => string | undefined): Ways => ({
    say,
    door: async (pushing): Promise<Door> => {
      const a = accountFor(await loadBook(), remote, account());
      if (remote.kind === 'ssh') {
        if (!a?.keyId) throw new GitError(`There is no SSH key for ${remote.host} yet. Add one under Accounts.`, 'denied');
        return sshDoor(remote, pushing, a.keyId, say, (h, key, was) => new Promise<boolean>((done) => setHost({ host: h, now: key, was, done })).finally(() => { if (live.current) setHost(null); }));
      }
      const token = a ? await tokenOf(a) : undefined;
      abort.current = new AbortController();
      const stop = abort.current, place = placeOf(remote);
      const certs: Certs = {
        known: async () => certOf(await loadBook(), place),
        ask: (q, off) => new Promise<boolean>((done) => { if (!live.current || off.aborted) return done(false); off.addEventListener('abort', () => done(false), { once: true }); setCert({ q, done }); }).finally(() => { if (live.current) setCert(null); }),
        keep: async (print) => { await keepCert(place, print); await loadAccounts(); },
      };
      const d = httpsDoor(remote, pushing, a && token ? { user: a.user, token } : null, stop.signal, say, (p) => { if (live.current) setErr(`The server has this repository at ${remote.host}/${p.replace(/\.git$/, '')} now.`); }, certs);
      return { ...d, close: () => { d.close(); stop.abort(); } };
    },
  }), [say, loadAccounts]);

  const open = async (f: Found) => {
    if (!now) return;
    setErr(null); setStep({ text: 'Opening…' });
    try {
      const fresh = await diskNow(), root = fresh.items.find((i) => i.id === f.root.id);
      if (!root) { setNow(fresh); throw new Error('This repository is not on the Disk any more.'); }
      let r: Repo | undefined;
      // The remote is known only after the state was read, so the way to the server asks the repository itself.
      const ways: Ways = { say, door: (pushing) => waysFor(r!.remote, () => r!.account).door(pushing) };
      r = await Repo.open(fresh, root, ways);
      if (live.current) setRepo(r); else r.close();
    } catch (e) { if (live.current) setErr(words(e)); } finally { if (live.current) setStep(null); }
  };
  // Opened from Projects at one repository, once the Disk is open.
  const begun = useRef(false);
  useEffect(() => {
    if (!now || begun.current || start?.is !== 'open') return;
    begun.current = true;
    const f = reposOn(now).find((x) => x.root.id === start.id);
    if (f && !f.unfinished) void open(f); else setErr('This repository is not on the Disk any more.');
  }, [now]);
  const back = (said?: string) => { repoR.current?.close(); setRepo(null); setPage({ is: 'list' }); setErr(said ?? null); void load(); };

  const over = <>
    {host && <Ask onClose={() => host.done(false)}>
      <b>{host.was ? `The key of ${host.host} has changed` : `Is this ${host.host}?`}</b>
      <p className="small">{host.was ? 'The server shows another key than the last time. It may have been set up anew, or somebody stands in between. Go on only if you know why.' : 'You connect to this server for the first time. Compare its key with the one its operator names.'}</p>
      <p className="sxprint" data-hostkey>{host.now.type}<br />{host.now.print}</p>
      <button className={host.was ? 'danger' : ''} name="git-hostyes" onClick={() => host.done(true)}>{host.was ? 'Take the new key' : 'It is right, connect'}</button>
      <button className="secondary" onClick={() => host.done(false)}>Cancel</button>
    </Ask>}
    {cert && <CertAsk {...cert} />}
    {me && <MeAsk done={me.done} />}
  </>;

  const line = engine.config.gitLine, may = line === 'all' || (line === 'admin' && engine.role === 'admin');
  if (repo) return <><Work key={repo.root.id} repo={repo} may={may} step={step} setStep={setStep} note={err} setNote={setErr} author={author} onBack={back} onClose={onClose} onAccounts={() => { back(); setPage({ is: 'accounts' }); }}
    reopen={async () => { const n = await diskNow(), root = n.items.find((i) => i.id === repo.root.id); if (!root) throw new Error('This repository is not on the Disk any more.'); const r = await Repo.open(n, root, { say, door: (p) => waysFor(repo.remote, () => repo.account).door(p) }); if (live.current) setRepo(r); else r.close(); return r; }} />{over}</>;
  if (page.is === 'accounts' && book) return <><Accounts book={book} may={may} need={page.need} onBook={loadAccounts} onBack={() => setPage(page.need ? { is: 'clone', address: page.need.address } : { is: 'list' })} onClose={onClose} />{over}</>;
  if (page.is === 'clone' && book && now) return <><Clone now={now} book={book} address={page.address} step={step} setStep={setStep} waysFor={waysFor} onAccounts={(need) => setPage({ is: 'accounts', need })} onBack={() => { setPage({ is: 'list' }); void load(); }} onClose={onClose} onDone={(r) => { setErr(null); if (start?.is === 'pick') { start.done(r.root.id, r.root.name); r.close(); } else setRepo(r); }} />{over}</>;

  const list = now ? reposOn(now) : [];
  return (
    <Box name="Git" onClose={onClose} unsaved={step && RUNNING}>
      {!may && <p className="small" role="status" data-noline>{line ? 'On this GateCape server Git connects to git servers only for its administrators. Repositories that are on your Disk can be opened.' : 'GateCape\u2019s server cannot connect to git servers yet: it needs its update. Repositories that are on your Disk can be opened.'}</p>}
      {now && !engine.config.diskPack && <p className="small" role="status" data-nopack>GateCape’s server cannot take whole repositories onto the Disk yet: it needs its update.</p>}
      {shut && <div data-shut><p className="small">{shut}</p><button name="git-unlock" onClick={() => void load()}>Open the Disk</button></div>}
      {now && <div className="shnew">
        <button name="git-clone" disabled={!may || !engine.config.diskPack} onClick={() => { setErr(null); setPage({ is: 'clone' }); }}><Icon d={I.plus} size={18} /> Clone a repository</button>
        <button className="secondary" name="git-accounts" onClick={() => { setErr(null); setPage({ is: 'accounts' }); }}>Accounts</button>
      </div>}
      {!now && !shut && <p className="small muted" role="status">Opening your Disk…</p>}
      {step && <Progress step={step} />}
      {err && <p className="error small" role="alert">{err}</p>}
      {list.map((f) => (
        <div key={f.root.id} className="shrow" data-repo={f.root.name}>
          <button className="rowbtn" name="git-open" disabled={!!step} onClick={() => (f.unfinished ? setGone(f) : start?.is === 'pick' ? start.done(f.root.id, f.root.name) : void open(f))}>
            <span className="shmark gtmark" aria-hidden="true"><Icon d={G.mark} size={22} /></span>
            <span className="grow"><span className="rowtitle">{f.root.name}<EnvTag kind="git" id={f.root.id} /></span><span className="small muted sxline">{f.unfinished ? 'This clone broke off. Delete it and clone again.' : `Disk: ${f.path}, ${dateTime(f.at)}`}</span></span>
          </button>
          <button className="round flat" name="git-delete" aria-label={`Delete ${f.root.name}`} title="Delete" disabled={!!step} onClick={() => setGone(f)}><Icon d={I.trash} size={20} /></button>
        </div>
      ))}
      {start?.is === 'pick' && now && list.length > 0 && <p className="small muted" data-pick>Press a repository to add it to the project, or clone another one.</p>}
      {now && !list.length && <p className="small" data-empty>No repository yet. Clone one from GitHub or another git server: it becomes a folder on your Disk, the same on all your devices.</p>}
      <p className="small muted">For repositories on GitHub and other git servers. The files lie encrypted on your Disk and open in the Code editor and the other apps. Git works on this device: GateCape passes the encrypted connection on and cannot read it, no token, no name of a repository, no code. Tokens and SSH keys are kept in your Vault. For 14 days GateCape keeps a sealed mark of which account connected to which git server, to answer complaints about abuse.</p>
      {gone && now && <Ask onClose={() => setGone(null)}>
        <b>Delete “{gone.root.name}”?</b>
        <p className="small muted">The folder {gone.path} goes from your Disk with everything in it, on all your devices. {gone.unfinished ? '' : 'Commits that were not pushed and changes that were not committed are lost. '}The repository on the server is not touched.</p>
        <button className="danger" name="git-deleteyes" onClick={() => { const f = gone; setGone(null); setStep({ text: 'Deleting…' }); void diskNow().then((n) => removeRepo(n, f.root)).then(load, (e) => setErr(words(e))).finally(() => { if (live.current) setStep(null); }); }}>Delete</button>
        <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
      </Ask>}
      {over}
    </Box>
  );
}

/** A certificate that browsers would not take, before anything is sent to the server. */
function CertAsk({ q, done }: CertAskOf) {
  const s = q.says, day = (t?: number) => (t === undefined ? 'not said' : new Date(t).toLocaleDateString([], { dateStyle: 'medium' })), has = (f: string) => q.faults.includes(f);
  const what = [
    has('expired') && `It ran out${s?.to !== undefined ? ` on ${day(s.to)}` : ''}.`,
    has('early') && `It is valid only from ${s?.from !== undefined ? day(s.from) : 'a later day'}.`,
    has('name') && `It is made for another name than ${q.host}.`,
    has('unknown') && (s?.self ? 'The server signed it itself, so nobody else vouches for it.' : 'It is signed by nobody that browsers trust.'),
    has('other') && 'It cannot be checked as browsers do it.',
  ].filter(Boolean);
  return (
    <Ask onClose={() => done(false)}>
      <b>Is this your server?</b>
      <p className="small" data-faults={q.faults.join(',')}>The certificate of {q.host}{q.port !== 443 && `:${q.port}`} is not in order. {what.join(' ')} Nothing has been sent yet.</p>
      <div className="gtcert" data-cert>
        {s ? <>
          <span>For</span><b>{s.subject}</b>
          <span>Signed by</span><b>{s.self ? 'itself' : s.issuer}</b>
          <span>Valid</span><b className={has('expired') || has('early') ? 'error' : undefined}>{day(s.from)} to {day(s.to)}</b>
        </> : <><span>Certificate</span><b>could not be read; only its fingerprint is known</b></>}
        <span>SHA-256</span><b className="sxprint" data-print>{pairs(q.print)}</b>
      </div>
      <p className="small">Your password or token goes over this connection. GateCape cannot tell your server from somebody in between, so compare the fingerprint with the one on the server.</p>
      <p className="small muted">If you go on, this certificate is kept for this server. Should the server ever show another one that is not in order, the connection stops and nothing is sent.</p>
      <button name="git-certyes" onClick={() => done(true)}>It is my server, go on</button>
      <button className="secondary" name="git-certno" autoFocus onClick={() => done(false)}>Cancel</button>
    </Ask>
  );
}

function MeAsk({ done }: { done: (a: Author | null) => void }) {
  const [name, setName] = useState(engine.me?.name ?? ''), [email, setEmail] = useState('');
  return (
    <Ask onClose={() => done(null)}>
      <form className="sxform" onSubmit={(e) => { e.preventDefault(); if (plainName(name) && plainName(email)) done({ name: plainName(name), email: plainName(email) }); }}>
        <b>Who are the commits from?</b>
        <p className="small muted">This name and address stand in every commit, and everybody who sees the repository can read them. GitHub has an address for you that hides your own, in its settings under Emails.</p>
        <label>Name<input name="git-myname" autoComplete="off" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>E-mail address<input name="git-myemail" autoComplete="off" autoCapitalize="none" maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <button name="git-mesave" disabled={!plainName(name) || !plainName(email)}>Keep</button>
        <button type="button" className="secondary" onClick={() => done(null)}>Cancel</button>
      </form>
    </Ask>
  );
}

// ---------- accounts ----------
function Accounts({ book, may, need, onBook, onBack, onClose }: { book: Book; may: boolean; /** The server an account is needed for: its form is open at once, and after it one is back where one was. */ need?: Remote; onBook: () => Promise<Book>; onBack: () => void; onClose: () => void }) {
  const [add, setAdd] = useState<'github' | 'token' | 'ssh' | null>(!need ? null : need.kind === 'ssh' ? 'ssh' : need.host === GITHUB && !need.port ? 'github' : 'token');
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [p, setP] = useState({ host: need ? `${need.host}${need.kind !== 'ssh' && need.port ? `:${need.port}` : ''}` : '', user: '', token: '' }), [keys, setKeys] = useState<Key[]>([]), [key, setKey] = useState(''), [shown, setShown] = useState<{ host: string; key: Key } | null>(null);
  const [gone, setGone] = useState<Account | null>(null), [mine, setMine] = useState(false), [away, setAway] = useState<Cert | null>(null);
  const me = meOf(book);
  useEffect(() => { void usableKeys().then((k) => { setKeys(k); setKey((x) => x || k[0]?.id || ''); }); }, [add]);
  const start = (k: typeof add) => { setAdd(k); setErr(null); setP({ host: k === 'ssh' ? GITHUB : '', user: '', token: '' }); };
  const act = (f: () => Promise<void>) => { setBusy(true); setErr(null); void f().catch((e) => { if (!(e instanceof VaultClosed)) setErr(words(e)); }).finally(() => setBusy(false)); };
  const where = (): { host: string; port?: number } => { const r = readRemote(`https://${p.host.trim().replace(/^https:\/\//i, '').replace(/\/.*$/, '')}/x/y`); return { host: r.host, ...(r.port ? { port: r.port } : {}) }; };
  const keepToken = (secret: string, from?: string) => act(async () => {
    // A password of an own server may hold spaces and any letters, so it is taken as it was typed.
    const t = add === 'github' ? secret.trim() : secret;
    if (add === 'github' ? /[^\x21-\x7e]/.test(t) || !t : !secretOk(t)) throw new Error(add === 'github' ? 'This is not a token: it has spaces or signs that no token has.' : 'This password or token cannot be used: it is empty, too long, or has signs that cannot be typed.');
    const at = add === 'github' ? { host: GITHUB } : where();
    let user = p.user.trim();
    if (add === 'github') {
      const w = await whoami(t); user = w.login;
      if (!me && w.email) await setMe(w.name, w.email);
    }
    if (!userOk(user)) throw new Error('Type the user name you have at this server. It cannot have a colon in it.');
    const a = { ...at, user }, [vault] = await vaultKeep([{ ...entryFor(a, t), ...(from ? { from } : {}) }], `To keep your ${add === 'github' ? 'token' : 'password'} for ${at.host}`);
    await change((b) => { const had = b.accounts.find((x) => x.kind === 'token' && x.host === at.host && x.port === a.port && x.user === user); if (had) { forgetToken(had.id); had.vault = vault; } else { if (b.accounts.length >= ACCOUNTS_MAX) throw new Error('There are too many accounts here.'); b.accounts.push({ id: crypto.randomUUID(), kind: 'token', ...a, vault }); } });
    await onBook(); if (need) return onBack(); setAdd(null); setP({ host: '', user: '', token: '' });
  });
  const keepSsh = (make: boolean) => act(async () => {
    const { host } = where(), k = make ? await newGitKey(host) : keys.find((x) => x.id === key);
    if (!k) throw new Error('Choose a key, or make a new one.');
    await change((b) => { const had = b.accounts.find((x) => x.kind === 'ssh' && x.host === host); if (had) had.keyId = k.id; else b.accounts.push({ id: crypto.randomUUID(), kind: 'ssh', host, user: 'git', keyId: k.id }); });
    await onBook(); setAdd(null); setShown({ host, key: k });
  });
  const drop = (a: Account) => act(async () => {
    if (a.kind === 'token' && a.vault) await vaultRemoveIf(a.vault, `To delete the token of ${a.user}`, (e) => keptFor(e, a) && e.name.startsWith('Git '));
    forgetToken(a.id);
    await change((b) => { b.accounts = b.accounts.filter((x) => x.id !== a.id); }); await onBook();
  });
  return (
    <Box name="Accounts" onBack={add && !need ? () => setAdd(null) : onBack} onClose={onClose} unsaved={!!add && !!(p.token || p.user) && TYPED}>
      {err && <p className="error small" role="alert">{err}</p>}
      {!add && <>
        <div className="shnew"><button name="git-addgithub" disabled={!may} onClick={() => start('github')}>Add GitHub</button><button className="secondary" name="git-addssh" onClick={() => start('ssh')}>Add an SSH key</button><button className="secondary" name="git-addtoken" onClick={() => start('token')}>Other server</button></div>
        {book.accounts.map((a) => <div key={a.id} className="shrow" data-account={accountTitle(a)}><span className="rowbtn"><span className="shmark gtmark" aria-hidden="true"><Icon d={a.kind === 'ssh' ? <><circle cx="8" cy="15.500" r="4" /><path d="m11 12.500 8.500-8.500M16 7.500l2.500 2.500" /></> : G.mark} size={22} /></span><span className="grow"><span className="rowtitle">{accountTitle(a)}</span><span className="small muted">{a.kind === 'ssh' ? 'Its private half is in your Vault' : `Its ${a.host === GITHUB ? 'token' : 'password'} is in your Vault`}</span></span></span>
          <button className="round flat" name="git-dropaccount" aria-label={`Remove ${accountTitle(a)}`} disabled={busy} onClick={() => setGone(a)}><Icon d={I.trash} size={20} /></button></div>)}
        {book.certs.map((c) => <div key={c.id} className="shrow" data-keptcert={c.place}><span className="rowbtn"><span className="shmark gtmark" aria-hidden="true"><Icon d={I.shield} size={22} /></span><span className="grow"><span className="rowtitle">Certificate of {c.place.replace(/:443$/, '')}</span><span className="small muted sxline">SHA-256 {pairs(c.print).slice(0, 23)}…</span></span></span>
          <button className="secondary" name="git-forgetcert" aria-label={`Forget the certificate of ${c.place}`} disabled={busy} onClick={() => setAway(c)}>Forget</button></div>)}
        {!book.accounts.length && <p className="small" data-noaccounts>No account yet. Public repositories can be cloned without one; for private ones, and to push, add one.</p>}
        <p className="small">Commits are from: <b data-me>{me ? `${me.name} <${me.email}>` : 'not set yet'}</b> <button className="link" name="git-me" onClick={() => setMine(true)}>Change</button></p>
        <p className="small muted">The lists of accounts and accepted certificates are the same on all your devices. Passwords, tokens and keys are kept in your Vault and nowhere else; while Git is open a password or token stays in memory, for ten minutes after its last use.</p>
      </>}
      {(add === 'github' || add === 'token') && <form className="sxform" onSubmit={(e) => { e.preventDefault(); keepToken(p.token); }}>
        {add === 'github'
          ? <><p className="small">GitHub lets programs in with a token. Make one there, choose only the repositories you want to use here, and paste it below. It needs the permission “Contents: Read and write”, which the link fills in.</p><a className="button secondary" href={TOKEN_PAGE} target="_blank" rel="noopener noreferrer" data-tokenpage>Make a token at GitHub</a></>
          : <><label>Server<input name="git-host" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="gitlab.com" maxLength={260} value={p.host} onChange={(e) => setP({ ...p, host: e.target.value })} /></label><label>User name<input name="git-user" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={p.user} onChange={(e) => setP({ ...p, user: e.target.value })} /></label></>}
        <label>{add === 'github' ? 'Token' : 'Password or token'}<input name="git-token" type="password" autoComplete="off" maxLength={1000} value={p.token} onChange={(e) => setP({ ...p, token: e.target.value })} /></label>
        <button name="git-keeptoken" disabled={busy || !p.token}>{busy ? 'Checking…' : 'Keep in the Vault'}</button>
        <button type="button" className="secondary" name="git-fromvault" disabled={busy} onClick={() => act(async () => { const e = await vaultChoose('password', add === 'github' ? 'To choose a token' : 'To choose a password or token', (i) => (/git|token/i.test(`${i.name} ${i.site}`) || (add === 'token' && !!p.host.trim() && i.site.includes(p.host.trim())) ? 1 : 0)); if (e) keepToken(e.secret, e.id); })}>Choose one from the Vault</button>
      </form>}
      {add === 'ssh' && <form className="sxform" onSubmit={(e) => { e.preventDefault(); keepSsh(false); }}>
        <label>Server<input name="git-host" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={260} value={p.host} onChange={(e) => setP({ ...p, host: e.target.value })} /></label>
        {keys.length > 0 && <><label>Key<select name="git-key" value={key} onChange={(e) => setKey(e.target.value)}>{keys.map((k) => <option key={k.id} value={k.id}>{k.name} ({k.type})</option>)}</select></label><button name="git-usekey" disabled={busy}>Use this key</button></>}
        <button type="button" className={keys.length ? 'secondary' : ''} name="git-newkey" disabled={busy} onClick={() => keepSsh(true)}>Make a new key</button>
        <p className="small muted">Keys of your SSH client whose private half is in the Vault can be used here. A new key is made on this device.</p>
      </form>}
      {shown && <Ask onClose={() => setShown(null)}>
        <b>Add this key at {shown.host}</b>
        <p className="small muted">This is the public half of your key. Paste it into your account at the server, then repositories with an address like git@{shown.host}:owner/name.git can be used.</p>
        <textarea className="gtpub" name="git-public" readOnly value={shown.key.public} onFocus={(e) => e.target.select()} />
        <button name="git-copykey" onClick={() => void copyPlain(shown.key.public)}>Copy</button>
        {shown.host === GITHUB && <a className="button secondary" href="https://github.com/settings/ssh/new" target="_blank" rel="noopener noreferrer">Open GitHub’s page for keys</a>}
        <button className="secondary" name="git-keydone" onClick={() => setShown(null)}>Done</button>
      </Ask>}
      {gone && <Ask onClose={() => setGone(null)}><b>Remove {accountTitle(gone)}?</b><p className="small muted">{gone.kind === 'token' ? gone.host === GITHUB ? 'Its token is deleted from your Vault too. At the server it stays valid until you delete it there.' : 'Its password is deleted from your Vault too. At the server nothing changes.' : 'The key stays in your Vault and in the SSH client.'}</p><button className="danger" name="git-dropyes" onClick={() => { const a = gone; setGone(null); drop(a); }}>Remove</button><button className="secondary" onClick={() => setGone(null)}>Cancel</button></Ask>}
      {away && <Ask onClose={() => setAway(null)}><b>Forget the certificate of {away.place.replace(/:443$/, '')}?</b><p className="small muted">The next time you connect, the server’s certificate is shown to you again, and nothing is sent before you answer.</p><p className="sxprint">{pairs(away.print)}</p><button name="git-forgetyes" onClick={() => { const c = away; setAway(null); act(async () => { await forgetCert(c.place); await onBook(); }); }}>Forget it</button><button className="secondary" onClick={() => setAway(null)}>Cancel</button></Ask>}
      {mine && <MeAsk done={(a) => { setMine(false); if (a) act(async () => { await setMe(a.name, a.email); await onBook(); }); }} />}
    </Box>
  );
}

// ---------- cloning ----------
const DEPTHS: [string, string][] = [['50', 'The last 50 commits'], ['500', 'The last 500 commits'], ['', 'The whole history']];
function Clone({ now, book, address, step, setStep, waysFor, onAccounts, onBack, onClose, onDone }: { now: DiskNow; book: Book; address?: string; step: Step; setStep: (s: Step) => void; waysFor: (r: Remote, account: () => string | undefined) => Ways; onAccounts: (need?: Remote & { address: string }) => void; onBack: () => void; onClose: () => void; onDone: (r: Repo) => void }) {
  const [text, setText] = useState(address ?? ''), [name, setName] = useState<string | null>(null), [parent, setParent] = useState(''), [depth, setDepth] = useState('50');
  const [err, setErr] = useState<string | null>(null), [denied, setDenied] = useState(false), [list, setList] = useState<OnGithub[] | null>(null), [q, setQ] = useState(''), [who, setWho] = useState('');
  const run = useRef<Repo | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; run.current?.stop(); }; }, []);
  const remote = useMemo(() => { try { return readRemote(text); } catch { return null; } }, [text]);
  const folders = useMemo(() => { const inside = new Set(reposOn(now).map((f) => f.root.id)), out: { id: string; path: string }[] = [], walk = (p: string | null, at: string) => { for (const i of childrenOf(now.items, p)) if (i.folder && !inside.has(i.id) && out.length < 500) { out.push({ id: i.id, path: `${at}/${i.name}` }); walk(i.id, `${at}/${i.name}`); } }; walk(null, ''); return out; }, [now]);
  const github = book.accounts.filter((a) => a.kind === 'token' && a.host === GITHUB), fits = remote ? book.accounts.filter((a) => accountFor({ ...book, accounts: [a] }, remote)) : [];
  const folder = name ?? (remote ? repoName(remote) : '');
  const mine = async (a: Account) => { setErr(null); setStep({ text: 'Asking GitHub…' }); try { const l = await reposOf(await tokenOf(a)); if (live.current) { setList(l); setWho(a.id); } } catch (e) { if (live.current && !(e instanceof VaultClosed)) setErr(words(e)); } finally { if (live.current) setStep(null); } };
  const go = async () => {
    setErr(null); setDenied(false);
    let r: Remote;
    try { r = readRemote(text); } catch (e) { return setErr(words(e)); }
    const account = fits.find((a) => a.id === who)?.id ?? fits[0]?.id;
    setStep({ text: 'Beginning…' });
    try {
      const done = await Repo.clone(await diskNow(), parent || null, folder, r, { ...(depth ? { depth: Number(depth) } : {}), account }, waysFor(r, () => account), (x) => { run.current = x; });
      run.current = null;
      if (live.current) onDone(done); else done.close();
    } catch (e: any) { run.current = null; if (live.current && !(e instanceof VaultClosed)) { setErr(words(e)); setDenied(e?.code === 'denied'); } } finally { if (live.current) setStep(null); }
  };
  const shown = (list ?? []).filter((x) => x.full.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Box name="Clone a repository" onBack={step ? () => {} : onBack} onClose={onClose} unsaved={step ? { title: 'Stop the clone and close Git?', yes: 'Stop and close' } : null}>
      {!step && github.length > 0 && !list && <div className="shnew">{github.map((a) => <button key={a.id} className="secondary" name="git-mine" onClick={() => void mine(a)}>My repositories{github.length > 1 ? ` (${a.user})` : ' on GitHub'}</button>)}</div>}
      {!step && list && <>
        <input name="git-search" placeholder="Search your repositories" autoComplete="off" autoCapitalize="none" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="gtrepos" data-repos={list.length}>{shown.map((x) => <button key={x.full} type="button" className={`gtrow${text === `https://github.com/${x.full}` ? ' on' : ''}`} name="git-pickrepo" data-full={x.full} onClick={() => { setText(`https://github.com/${x.full}`); setName(null); }}><span className="grow"><b className="gtline">{x.full}</b>{x.about && <span className="small muted gtline">{x.about}</span>}</span><span className="small muted">{x.private ? 'private' : 'public'}</span></button>)}{!shown.length && <p className="small muted">Nothing found. A token reaches only the repositories it was made for.</p>}</div>
      </>}
      <form className="sxform" onSubmit={(e) => { e.preventDefault(); if (!step) void go(); }}>
        <label>Address<input name="git-address" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://github.com/owner/name" maxLength={500} disabled={!!step} value={text} onChange={(e) => { setText(e.target.value); setName(null); }} /></label>
        <label>Folder on your Disk<select name="git-parent" disabled={!!step} value={parent} onChange={(e) => setParent(e.target.value)}><option value="">Top of the Disk</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.path}</option>)}</select></label>
        <label>Name of the new folder<input name="git-folder" autoComplete="off" maxLength={200} disabled={!!step} value={folder} onChange={(e) => setName(e.target.value)} /></label>
        <label>History<select name="git-depth" disabled={!!step} value={depth} onChange={(e) => setDepth(e.target.value)}>{DEPTHS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        {err && <p className="error small" role="alert">{err}</p>}
        {denied && <button type="button" className="secondary" name="git-toaccounts" onClick={() => onAccounts(fits.length || !remote ? undefined : { ...remote, address: text })}>{fits.length ? 'Accounts' : 'Add an account'}</button>}
        {step ? <Progress step={step} onStop={run.current ? () => { run.current?.stop(); setStep({ text: 'Stopping…' }); } : undefined} /> : <button name="git-go" disabled={!text.trim() || !folder.trim()}>Clone</button>}
        <p className="small muted">{remote ? (fits.length ? `Signs in as ${accountTitle(fits.find((a) => a.id === who) ?? fits[0])}. ` : remote.kind === 'ssh' ? 'An SSH address needs a key: add one under Accounts. ' : 'Without an account only public repositories can be cloned. ') : ''}Your Disk has room for {now.free.items.toLocaleString('en')} more files and folders, {sizeText(now.free.bytes)}.</p>
      </form>
    </Box>
  );
}

// ---------- one repository ----------
type At = { is: 'row'; path: string } | { is: 'commit'; c: CommitInfo; changes: TreeChange[] | null; edge?: boolean; file?: TreeChange } | null;
type Dialog = { is: 'push' } | { is: 'force' } | { is: 'branches'; server?: string[] } | { is: 'discard'; paths: string[] } | { is: 'copy' } | { is: 'cancel' } | { is: 'skip' } | null;
/** After these the repository in memory is still as it is on the Disk. After any other it is opened anew. */
const HARMLESS = new Set(['own', 'denied', 'behind', 'http']);

function Work({ repo, may, step, setStep, note, setNote, author, reopen, onBack, onClose, onAccounts }: { repo: Repo; may: boolean; step: Step; setStep: (s: Step) => void; note: string | null; setNote: (t: string | null) => void; author: () => Promise<Author>; reopen: () => Promise<Repo>; onBack: (said?: string) => void; onClose: () => void; onAccounts: () => void }) {
  const [tab, setTab] = useState<'changes' | 'files' | 'history'>('changes');
  const [at, setAt] = useState<At>(null), [diff, setDiff] = useState<Diff | null>(null), [off, setOff] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState(''), [err, setErr] = useState<{ text: string; code?: string } | null>(null), [dlg, setDlg] = useState<Dialog>(null), [menu, setMenu] = useState(false);
  const [log, setLog] = useState<{ list: CommitInfo[]; more: boolean } | null>(null), [dir, setDir] = useState(''), [code, setCode] = useState<CodeFile | null>(null), [, turn] = useState(0), [named, setNamed] = useState('');
  const live = useRef(true), copying = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const { where, rows, merge } = repo, busy = !!step;
  /** One action at a time. What failed in the middle is read from the Disk again, so that what is shown is what is there. */
  const act = async (f: () => Promise<string | void>) => {
    if (busy) return;
    setErr(null); setNote(null); setMenu(false); setDlg(null); setStep({ text: 'Working…' }); touchDisk();
    try { const said = await f(); if (live.current && said) setNote(said); } catch (e: any) {
      if (live.current && !(e instanceof VaultClosed)) setErr({ text: words(e), code: e?.code });
      if (live.current && (repo.engine.over || !HARMLESS.has(e?.code))) { repo.close(); try { await reopen(); } catch (x) { if (live.current) return onBack(`${words(e)} ${words(x)}`); } }
    } finally { if (live.current) { setStep(null); setLog(null); setAt((a) => (a?.is === 'commit' ? null : a)); turn((n) => n + 1); } }
  };
  useEffect(() => { if (tab === 'history' && !log && !busy) void repo.log(50).then((l) => { if (live.current) setLog(l); }, (e) => live.current && setErr({ text: words(e) })); }, [tab, log, busy, repo]);
  const row = at?.is === 'row' ? rows.find((r) => r.path === at.path) : undefined;
  useEffect(() => {
    let off = false;
    setDiff(null);
    const p = row ? repo.diffOf(row) : at?.is === 'commit' && at.file ? repo.diffIn(at.file) : null;
    void p?.then((d) => { if (!off) setDiff(d); }, (e) => { if (!off) setErr({ text: words(e) }); });
    return () => { off = true; };
  }, [row, at, repo]);

  const pickCommit = (c: CommitInfo) => { setAt({ is: 'commit', c, changes: null }); void repo.changesOf(c.oid).then((r) => { if (live.current) setAt((a) => (a?.is === 'commit' && a.c.oid === c.oid ? { ...a, changes: r.changes, edge: r.edge, file: r.changes[0] } : a)); }, (e) => live.current && setErr({ text: words(e) })); };
  const picked = rows.filter((r) => !off.has(r.path));
  const commit = () => act(async () => { const a = await author(), n = picked.length; await repo.commit(picked.map((r) => r.path), `${msg.trim()}\n`, a); if (live.current) { setMsg(''); setOff(new Set()); setAt(null); } return `${plural(n, 'file')} committed. Push sends it to the server.`; });
  const pull = () => act(async () => { const r = await repo.pull(author); return r.how === 'none' ? 'Everything of the server is here already.' : r.how === 'marks' ? undefined : `${plural(r.count, 'commit')} from the server.`; });
  const push = (force: boolean) => act(async () => { const n = await repo.push(force); return `${plural(n, 'commit')} sent to ${shortName(repo.remote)}.`; });
  const openFile = (i: Item) => act(async () => {
    const { remote, bytes } = await readDisk(repo.now, i), r = readBytes(i.name, bytes);
    if ('error' in r) throw new GitError(r.error, 'own');
    if (live.current) setCode({ ...r.file, remote });
  });
  const copy = (zip: boolean) => act(async () => {
    copying.current = true;
    const r = await (zip ? toZip : toFolder)(repo, (text, part) => live.current && setStep({ text, part }), () => !copying.current || !live.current);
    copying.current = false;
    return r ? `Saved as ${zip ? 'the file' : 'the folder'} “${r.name}”.${r.left.length ? ` Left out, because a computer cannot hold their names: ${r.left.slice(0, 5).join(', ')}${r.left.length > 5 ? ` and ${r.left.length - 5} more` : ''}.` : ''}` : undefined;
  });
  const files = [...repo.files.keys()], inside = useMemo(() => {
    const dirs = new Set<string>(), here: string[] = [];
    for (const p of files) if (p.startsWith(dir)) { const rest = p.slice(dir.length), cut = rest.indexOf('/'); if (cut < 0) here.push(p); else dirs.add(rest.slice(0, cut)); }
    const by = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    return { dirs: [...dirs].sort(by), here: here.sort(by) };
  }, [repo.files, dir]);
  const page = pageOf(repo.remote), stop = step ? (copying.current ? () => { copying.current = false; } : () => repo.stop()) : undefined;
  const marksLeft = merge && (merge.odd.some((o) => !o.take));

  return (
    <div className="backdrop top gtback" onClick={() => {}}>
      <div className="modal gtwin" data-gitopen={repo.title} data-branch={where.branch} data-ahead={where.ahead} data-behind={where.behind}>
        <header>
          <button className="round flat" name="git-back" aria-label="All repositories" title="All repositories" disabled={busy} onClick={() => onBack()}><Icon d={I.back} /></button>
          <span className="grow"><b className="gttitle">{repo.title}</b><span className="small muted gttitle">{shortName(repo.remote)}</span></span>
          <button className="gtbranch" name="git-branch" title="Branch" disabled={busy || !!merge} onClick={() => { setNamed(''); setDlg({ is: 'branches' }); }}><Icon d={G.mark} size={17} /><span className="gtline">{where.branch}</span></button>
          <button className="secondary" name="git-pull" disabled={busy || !may || !!merge} onClick={() => void pull()}><Icon d={G.down} size={17} /> Pull{where.behind > 0 && <span className="gtcount">{where.behind}</span>}</button>
          <button name="git-push" disabled={busy || !may || !!merge || !where.head || (where.ahead === 0 && !!where.remote)} onClick={() => setDlg({ is: 'push' })}><Icon d={G.up} size={17} /> Push{where.ahead > 0 && <span className="gtcount">{where.ahead}</span>}</button>
          <button className="round flat" name="git-more" aria-label="More" aria-expanded={menu} disabled={busy} onClick={() => setMenu(!menu)}><Icon d={G.more} /></button>
          <Full app="git" wide />
          <CloseX onClose={onClose} unsaved={busy ? RUNNING : msg.trim() ? { title: 'Close without committing?', text: 'The message you typed for your commit is lost. Your changed files stay as they are.', yes: 'Close' } : null} />
        </header>
        {menu && <div className="gtmenu" role="menu" onClick={() => setMenu(false)}>
          <button role="menuitem" name="git-look" onClick={() => void act(() => repo.status())}>Look for changes again</button>
          <button role="menuitem" name="git-copy" onClick={() => setDlg({ is: 'copy' })}>Download to this {matchMedia('(pointer: coarse)').matches ? 'device' : 'computer'}</button>
          {page && <button role="menuitem" name="git-page" onClick={() => window.open(page, '_blank', 'noopener,noreferrer')}>Open its page on the web</button>}
          {repo.skip.size > 0 && <button role="menuitem" name="git-skipped" onClick={() => setDlg({ is: 'skip' })}>{plural(repo.skip.size, 'file')} not on the Disk</button>}
        </div>}
        {step && <Progress step={step} onStop={stop} />}
        {err && <div className="gtbar bad" role="alert" data-error><span>{err.text}</span>
          {err.code === 'denied' && <button className="secondary" name="git-toaccounts" onClick={onAccounts}>Accounts</button>}
          {err.code === 'behind' && <><button name="git-pullnow" onClick={() => void pull()}>Pull</button><button className="secondary" name="git-force" onClick={() => setDlg({ is: 'force' })}>Overwrite…</button></>}
          <button className="secondary" aria-label="Close this message" onClick={() => setErr(null)}>OK</button></div>}
        {note && !step && <div className="gtbar" role="status" data-note><span>{note}</span><button className="secondary" onClick={() => setNote(null)}>OK</button></div>}
        {merge && <div className="gtbar gtmerge" data-merge>
          <p><b>This pull needs you.</b> You and the server changed the same places.</p>
          {merge.clash.length > 0 && <p className="small">These files hold both versions between the marks {'<<<<<<<'} and {'>>>>>>>'}. Open each, keep what is right and take the marks out:</p>}
          {merge.clash.map((p) => <div key={p} data-clash={p}><span className="grow">{p}</span>{repo.files.get(p) && <button className="secondary" name="git-openclash" disabled={busy} onClick={() => void openFile(repo.files.get(p)!)}>Open</button>}</div>)}
          {merge.odd.length > 0 && <p className="small">These cannot be joined line by line. Choose whose version stays:</p>}
          {merge.odd.map((o) => <div key={o.path} data-odd={o.path}><span className="grow">{o.path}</span>{(['mine', 'theirs'] as const).map((t) => <button key={t} className={o.take === t ? '' : 'secondary'} aria-pressed={o.take === t} name={`git-${t}`} disabled={busy} onClick={() => void act(() => repo.choose(o.path, t))}>{t === 'mine' ? 'Mine' : 'The server’s'}</button>)}</div>)}
          <div><button name="git-finish" disabled={busy || marksLeft} onClick={() => void act(async () => { const left = await repo.marks(); if (left.length) throw new GitError(`There are still marks in ${left.slice(0, 5).join(', ')}.`, 'own'); await repo.finish(await author()); return 'Joined. Push sends it to the server.'; })}>Finish</button><button className="secondary" name="git-cancelmerge" disabled={busy} onClick={() => setDlg({ is: 'cancel' })}>Cancel the pull</button></div>
        </div>}
        <div className="gttabs" role="tablist">{(['changes', 'files', 'history'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} name={`git-tab-${t}`} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setAt(null); }}>{t === 'changes' ? `Changes${rows.length ? ` (${rows.length})` : ''}` : t === 'files' ? 'Files' : 'History'}</button>)}</div>
        <div className={`gtmain${at ? ' open' : ''}`}>
          <section className="gtside">
            {tab === 'changes' && <>
              <div className="gtlist" data-changes={rows.length}>
                {rows.slice(0, 2000).map((r) => <div key={r.path} className={`gtrow${row === r ? ' on' : ''}`} data-change={r.path} data-kind={r.kind}>
                  {!merge && <input type="checkbox" aria-label={`Take ${r.path} into the commit`} checked={!off.has(r.path)} onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(r.path)) n.add(r.path); return n; })} />}
                  <button className="gtpick" name="git-change" onClick={() => setAt({ is: 'row', path: r.path })}><Sign kind={r.kind} /><Path path={r.path} /></button>
                </div>)}
                {rows.length > 2000 && <p className="small muted">And {rows.length - 2000} more.</p>}
                {!rows.length && <p className="gtempty muted" data-clean>Nothing is changed. Open a file under Files, or change one of this folder in any app that works with your Disk.</p>}
              </div>
              {rows.length > 0 && !merge && <form className="gtform" onSubmit={(e) => { e.preventDefault(); void commit(); }}>
                <textarea name="git-message" placeholder="What did you change?" maxLength={5000} value={msg} onChange={(e) => setMsg(e.target.value)} />
                <button name="git-docommit" disabled={busy || !msg.trim() || !picked.length}>Commit {plural(picked.length, 'file')}</button>
              </form>}
            </>}
            {tab === 'files' && <div className="gtlist" data-dir={dir}>
              {dir && <button className="gtrow" name="git-up" onClick={() => setDir(dir.slice(0, dir.lastIndexOf('/', dir.length - 2) + 1))}><Icon d={G.up} size={19} /><span className="grow">{dir.slice(0, -1)}</span></button>}
              {inside.dirs.map((d) => <button key={d} className="gtrow" name="git-dir" data-name={d} onClick={() => setDir(`${dir}${d}/`)}><Icon d={G.dir} size={19} /><span className="grow">{d}</span></button>)}
              {inside.here.map((p) => { const i = repo.files.get(p)!, big = i.size > OPEN_BYTES; return <button key={p} className="gtrow" name="git-file" data-name={i.name} disabled={busy || big} title={big ? 'Too large for the Code editor' : 'Open in the Code editor'} onClick={() => void openFile(i)}><Icon d={G.file} size={19} /><span className="grow gtline">{i.name}</span><span className="small muted">{sizeText(i.size)}</span></button>; })}
              {!files.length && <p className="gtempty muted">There are no files yet. Put some into the folder {pathText(repo.now.items, repo.root.id)} on your Disk.</p>}
            </div>}
            {tab === 'history' && <div className="gtlist" data-log={log?.list.length}>
              {log?.list.map((c, i) => <CommitRow key={c.oid} c={c} here={i < where.ahead && !!where.remote && c.parents.length < 2} on={at?.is === 'commit' && at.c.oid === c.oid} onPick={() => pickCommit(c)} />)}
              {log?.more && <button className="secondary" name="git-morelog" onClick={() => void repo.log(log.list.length + 200).then((l) => live.current && setLog(l))}>Show more</button>}
              {log && !log.list.length && <p className="gtempty muted">No commits yet.</p>}
              {log && !log.more && where.shallow && <p className="small muted">Older commits were not fetched.</p>}
            </div>}
          </section>
          <section className="gtpane">
            {row && <><div className="gthead"><button className="round flat gtpaneback" aria-label="Back" onClick={() => setAt(null)}><Icon d={I.back} /></button><b className="grow">{row.path}</b>{row.item && row.item.size <= OPEN_BYTES && <button className="secondary" name="git-edit" disabled={busy} onClick={() => void openFile(row.item!)}>Open</button>}{!merge && <button className="secondary" name="git-discard" disabled={busy} onClick={() => setDlg({ is: 'discard', paths: [row.path] })}>Discard</button>}</div>{diff ? <DiffView d={diff} /> : <p className="gtempty muted">…</p>}</>}
            {at?.is === 'commit' && <>
              <div className="gthead"><button className="round flat gtpaneback" aria-label="Back" onClick={() => setAt(null)}><Icon d={I.back} /></button><span className="grow small muted">{at.c.name} &lt;{at.c.email}&gt;, {dateTime(at.c.at)}, <code>{at.c.oid.slice(0, 10)}</code></span></div>
              <pre className="gtsay" data-message>{at.c.message.trim()}</pre>
              {at.edge ? <p className="gtempty muted">The commit before this one was not fetched, so its changes cannot be shown.</p> : <>
                <div className="gthead">{at.changes && at.changes.length > 0 ? <select name="git-commitfile" className="grow" aria-label="Changed file" value={at.file?.path} onChange={(e) => { const f = at.changes!.find((c) => c.path === e.target.value); setAt({ ...at, file: f }); }}>{at.changes.map((c) => <option key={c.path} value={c.path}>{!c.was ? 'A ' : !c.now ? 'D ' : 'M '}{c.path}</option>)}</select> : <span className="grow muted">{at.changes ? 'No file was changed.' : '…'}</span>}{at.changes && <span className="small muted">{plural(at.changes.length, 'file')}</span>}</div>
                {diff && at.file && <DiffView d={diff} />}</>}
            </>}
            {!row && at?.is !== 'commit' && <p className="gtempty muted">{tab === 'history' ? 'Choose a commit to see what it changed.' : tab === 'files' ? 'A file opens in the Code editor. Save there, and the change shows here.' : rows.length ? 'Choose a file to see what is different.' : `On branch ${where.branch}${where.ahead ? `, ${plural(where.ahead, 'commit')} to push` : ''}${where.behind ? `, ${plural(where.behind, 'commit')} to pull` : ''}.`}</p>}
          </section>
        </div>

        {dlg?.is === 'push' && <Ask onClose={() => setDlg(null)}><b>Push to {shortName(repo.remote)}?</b><p data-pushwords>{where.ahead > 0 ? `${plural(where.ahead, 'commit')} ${where.ahead === 1 ? 'goes' : 'go'}` : 'This branch goes'} to the branch “{where.branch}” at {repo.remote.host}.{where.remote ? '' : ' The branch is new there.'}{rows.length ? ` ${plural(rows.length, 'change')} that ${rows.length === 1 ? 'is' : 'are'} not committed ${rows.length === 1 ? 'stays' : 'stay'} here.` : ''}</p><button name="git-pushyes" onClick={() => void push(false)}>Push</button><button className="secondary" onClick={() => setDlg(null)}>Cancel</button></Ask>}
        {dlg?.is === 'force' && <Ask onClose={() => setDlg(null)}><b>Overwrite the branch on the server?</b><p>The branch “{where.branch}” of {shortName(repo.remote)} becomes exactly what you have here. Commits of others that are only there are lost for everybody. Pulling first keeps them.</p><button className="danger" name="git-forceyes" onClick={() => void push(true)}>Overwrite it</button><button className="secondary" onClick={() => setDlg(null)}>Cancel</button></Ask>}
        {dlg?.is === 'cancel' && <Ask onClose={() => setDlg(null)}><b>Cancel the pull?</b><p className="small muted">Your files go back to your last commit. What you did in them since the pull is lost.</p><button className="danger" name="git-cancelyes" onClick={() => void act(() => repo.cancelMerge())}>Cancel the pull</button><button className="secondary" onClick={() => setDlg(null)}>Go on with it</button></Ask>}
        {dlg?.is === 'discard' && <Ask onClose={() => setDlg(null)}><b>Discard this change?</b><p className="small muted">{dlg.paths[0]} {rows.find((r) => r.path === dlg.paths[0])?.kind === 'new' ? 'is deleted from your Disk.' : 'goes back to your last commit.'} This cannot be undone.</p><button className="danger" name="git-discardyes" onClick={() => { const { paths } = dlg; void act(async () => { await repo.discard(paths); setAt(null); }); }}>Discard</button><button className="secondary" onClick={() => setDlg(null)}>Cancel</button></Ask>}
        {dlg?.is === 'copy' && <Ask onClose={() => setDlg(null)}><b>Download {repo.title}</b><p className="small muted">You get a folder as “git clone” makes it, with the history and your changes; it is not connected to the one here. Programs in it were written by whoever wrote the repository: run them only if you trust those people.</p>{hasFolders() && <button name="git-tofolder" onClick={() => void copy(false)}>Choose a folder</button>}<button className={hasFolders() ? 'secondary' : ''} name="git-tozip" onClick={() => void copy(true)}>As a ZIP file</button><button className="secondary" onClick={() => setDlg(null)}>Cancel</button></Ask>}
        {dlg?.is === 'skip' && <Ask onClose={() => setDlg(null)}><b>Not on the Disk</b><p className="small muted">These files are in the repository and stay in it, but cannot lie on your Disk.</p><div className="gtlist">{[...repo.skip].slice(0, 200).map(([p, why]) => <p key={p} className="small"><b>{p}</b>: {why}</p>)}</div><button className="secondary" onClick={() => setDlg(null)}>Close</button></Ask>}
        {dlg?.is === 'branches' && <Ask onClose={() => setDlg(null)}>
          <b>Branches</b>
          <div className="gtlist">{[...new Set([...where.locals, ...(dlg.server ?? [])])].sort().map((b) => <button key={b} className={`gtrow${b === where.branch ? ' on' : ''}`} name="git-turn" data-name={b} onClick={() => (b === where.branch ? setDlg(null) : void act(() => repo.turnTo(b)))}><span className="grow gtline">{b}</span>{b === where.branch ? <span className="small muted">open</span> : !where.locals.includes(b) && <span className="small muted">on the server</span>}</button>)}</div>
          {!dlg.server && may && <button className="secondary" name="git-serverbranches" onClick={() => void act(async () => { const s = await repo.serverBranches(); if (live.current) setDlg({ is: 'branches', server: s }); })}>Show those of the server</button>}
          <form className="sxform" onSubmit={(e) => { e.preventDefault(); if (named.trim()) void act(() => repo.newBranch(named.trim())); }}><label>New branch from here<input name="git-newbranch" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} value={named} onChange={(e) => setNamed(e.target.value)} /></label><button name="git-makebranch" disabled={!named.trim() || !where.head}>Make it</button></form>
          <button className="secondary" onClick={() => setDlg(null)}>Close</button>
        </Ask>}
        {code && <Suspense fallback={null}><CodeInChats first={code} onClose={() => { setCode(null); void act(() => repo.status()); }} /></Suspense>}
      </div>
    </div>
  );
}
