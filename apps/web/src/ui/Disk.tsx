// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ApiError, NetworkError } from '../lib/api';
import { chatsOn, setChatsOn, waiting } from '../lib/disk/chats';
import { onDiskChanged } from '../lib/disk/changed';
import { readCode } from '../lib/disk/crypto';
import { NoDisk, childrenOf, download, listing, makeDisk, move, newFolder, newRecoveryCode, openByCode, openDisk, pathOf, readItems, remove, rename, sizeText, upload, within, type Head, type Item, type Listing, type Open } from '../lib/disk/disk';
import { kindOf } from '../lib/convert/formats';
import { RUNS, canRun } from '../lib/files/risky';
import { keepFile } from '../lib/keepFile';
import { VaultClosed, vaultExists } from '../lib/vault/apps';
import { onToolsArrived } from '../lib/tools/changed';
import { H24 } from '../lib/time';
import { isGuest, needAccount } from '../lib/guest';
import { Full } from './Full';
import { I, Icon } from './icons';
import './disk.css';

/** Convert, opened from a file's menu with that file in it. Fetched when it is first asked for. */
const Convert = lazy(() => import('./Convert'));

/**
 * The Disk, a tool in Apps: a small drive of files and folders that is the same on all of the person's devices.
 * Everything is sealed on the device (lib/disk); the key is in the Vault. Opening the window asks for nothing: the
 * person presses Open, and the Vault then asks for its password and the fingerprint or face check.
 */
const S = {
  folder: <path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  file: <><path d="M6.500 3.500h7l4.500 4.500v11a1.500 1.500 0 0 1-1.500 1.500h-10a1.500 1.500 0 0 1-1.500-1.500v-14a1.500 1.500 0 0 1 1.500-1.500z" /><path d="M13.500 3.500V8H18" /></>,
  picture: <><rect x="3.500" y="4.500" width="17" height="15" rx="2.500" /><circle cx="9" cy="10" r="1.700" /><path d="m4 17 5-4.500 3.500 3 3-2.500 5 4" /></>,
  up: <path d="M12 16V5M7.500 9.500 12 5l4.500 4.500M5 19.500h14" />,
  newFolder: <><path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /><path d="M12 10.500v5M9.500 13h5" /></>,
  more: <><circle cx="12" cy="5.500" r="1.300" /><circle cx="12" cy="12" r="1.300" /><circle cx="12" cy="18.500" r="1.300" /></>,
  drive: <><rect x="3" y="13" width="18" height="6.500" rx="2" /><path d="M5.500 13 7.300 5.800A1.800 1.800 0 0 1 9 4.500h6a1.800 1.800 0 0 1 1.700 1.300L18.500 13M7 16.300h.01M10 16.300h.01" /></>,
};
const words = (e: unknown) => (e instanceof NetworkError ? 'No connection to the server.' : e instanceof ApiError ? String((e as any).data?.error ?? e.message) : e instanceof Error ? e.message : 'That did not work.');
const day = (t: number) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...H24 });
const isPicture = (i: Item) => /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(i.mime);

/** With nobody at it for this long, the Disk drops its key and locks, as Money does. Not while a file is on its way. */
const IDLE_MS = 10 * 60_000;

type State = 'wait' | 'off' | 'novault' | 'new' | 'locked' | 'lost' | 'code' | 'open';
interface Job { id: number; name: string; p: number; err?: string }

export default function Disk({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<State>('wait');
  const [info, setInfo] = useState<Listing | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [menu, setMenu] = useState<Item | null>(null);
  const [ask, setAsk] = useState<{ kind: 'folder' | 'rename' | 'delete' | 'move' | 'newcode' | 'risky'; item?: Item } | null>(null);
  const [view, setView] = useState<{ item: Item; url: string } | null>(null);
  const [getting, setGetting] = useState<string | null>(null);
  const [convert, setConvert] = useState<File | null>(null);
  const [chats, setChats] = useState({ on: true, waiting: 0 });
  const [over, setOver] = useState(false);
  const open = useRef<Open | null>(null), here = useRef(true), latest = useRef<Item[]>([]), line = useRef<Promise<unknown>>(Promise.resolve()), nextJob = useRef(1), used = useRef(Date.now()), picker = useRef<HTMLInputElement>(null);

  /** Reads the server's list again. With the key in hand the rows are opened; without it only the head is looked at. */
  const load = useCallback(async () => {
    const l = await listing();
    if (!here.current) return l;
    setInfo(l);
    if (open.current && l.head?.kid === open.current.kid) {
      const r = await readItems(open.current, l.items);
      if (!here.current) return l;
      latest.current = r.items; setItems(r.items); setUnread(r.unread);
    }
    return l;
  }, []);

  useEffect(() => {
    here.current = true;
    // On the public page: an example to look around in, and nothing is asked of the server.
    if (isGuest()) void import('../lib/disk/example').then((m) => { if (!here.current) return; const x = m.example(); setInfo(x.info); latest.current = x.items; setItems(x.items); setState('open'); });
    else (async () => {
      try {
        const [l, vault] = await Promise.all([load(), vaultExists().catch(() => false)]);
        if (!here.current) return;
        setState(!vault ? 'novault' : l.head ? 'locked' : 'new');
      } catch (e) { if (here.current) { if (e instanceof NoDisk) setState('off'); else { setErr(words(e)); setState('locked'); } } }
    })();
    const off = onDiskChanged(() => { if (open.current) void load().catch(() => {}); });
    const awake = () => { if (!document.hidden && open.current) void load().catch(() => {}); };
    document.addEventListener('visibilitychange', awake);
    // The key is held only while this window is there.
    return () => { here.current = false; off(); document.removeEventListener('visibilitychange', awake); open.current?.dk.fill(0); open.current = null; };
  }, [load]);
  // The picture's address is given up when another one takes its place or the window goes, never by an effect of
  // its own: in development such an effect runs twice, and the picture was gone before it was drawn.
  const shown = useRef<string | null>(null);
  const showView = useCallback((v: { item: Item; url: string } | null) => { if (shown.current && shown.current !== v?.url) URL.revokeObjectURL(shown.current); shown.current = v?.url ?? null; setView(v); }, []);
  useEffect(() => () => { if (shown.current) { const u = shown.current; setTimeout(() => URL.revokeObjectURL(u), 0); } }, []);
  // Whether the files of chats come here by themselves, and how many found no room.
  const lookChats = useCallback(async () => { if (isGuest()) return; const [on, n] = await Promise.all([chatsOn(), waiting()]).catch(() => [true, 0] as const); if (here.current) setChats({ on, waiting: n }); }, []);
  useEffect(() => { if (state === 'open') void lookChats(); }, [state, info, lookChats]);
  useEffect(() => onToolsArrived(() => void lookChats()), [lookChats]);
  const working = jobs.some((j) => !j.err) || !!getting;
  useEffect(() => {
    if (state !== 'open' || working) return;
    used.current = Date.now();
    const t = setInterval(() => {
      if (Date.now() - used.current < IDLE_MS) return;
      open.current?.dk.fill(0); open.current = null; latest.current = [];
      setItems([]); setMenu(null); setAsk(null); showView(null); setJobs([]); setAt(null); setErr(null); setState('locked');
    }, 15_000);
    return () => clearInterval(t);
  }, [state, working]);
  const touch = () => { used.current = Date.now(); };
  // A folder that went away on another device: back to the top.
  useEffect(() => { if (at && !items.some((i) => i.id === at && i.folder)) setAt(null); }, [items, at]);

  const run = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { await f(); } catch (e) { if (here.current && !(e instanceof VaultClosed)) setErr(words(e)); } finally { if (here.current) setBusy(false); }
  };
  const enter = async (o: Open, head: Head) => {
    open.current = o;
    const l = await listing(), r = await readItems(o, l.head?.kid === head.kid ? l.items : []);
    if (!here.current) return;
    setInfo(l); latest.current = r.items; setItems(r.items); setUnread(r.unread);
  };
  const unlock = () => run(async () => {
    const l = info ?? await load();
    if (!l.head) { setState('new'); return; }
    const o = await openDisk(l.head);
    if (!here.current) return;
    if (!o) { setState('lost'); return; }
    await enter(o, l.head); setState('open');
  });
  const create = () => run(async () => {
    const made = await makeDisk();
    if (!here.current) return;
    if (!made.open) { setInfo((x) => (x ? { ...x, head: made.head } : x)); setState('locked'); return; }
    await enter(made.open, made.head); setCode(made.code); setState('code');
  });
  const byCode = (typed: string) => run(async () => {
    if (!info?.head) return;
    if (!readCode(typed)) throw new Error('A recovery code has 25 letters and digits.');
    const o = await openByCode(info.head, typed);
    if (!o) throw new Error('This is not the recovery code of your Disk.');
    if (!here.current) return;
    await enter(o, info.head); setState('open');
  });

  // ---------- uploads, one after the other ----------
  const add = (files: File[], to: string | null) => {
    const o = open.current, l = info;
    if (!o || !l || !files.length) return;
    setErr(null);
    for (const f of files) {
      const id = nextJob.current++;
      const set = (c: Partial<Job>) => { if (here.current) setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...c } : j))); };
      setJobs((js) => [...js, { id, name: f.name, p: 0 }]);
      line.current = line.current.then(async () => {
        if (!here.current || open.current !== o) return;
        try {
          if (f.size > Math.floor(l.fileMax * 0.999)) throw new Error(`A file on the Disk can be up to ${sizeText(l.fileMax)}.`);
          if (!f.size) throw new Error('This file is empty.');
          await upload(o, latest.current, to, f, (p) => set({ p }));
          if (here.current) { setJobs((js) => js.filter((j) => j.id !== id)); await load().catch(() => {}); }
        } catch (e) { set({ err: words(e) }); }
      });
    }
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (state === 'open') add([...e.dataTransfer.files], at); };

  /** `sure`: the person was asked about a file of a chat that can run a program. */
  const get = async (i: Item, show: boolean, sure = false) => {
    if (getting) return;
    if (!show && !sure && i.meta.c && canRun(i.name)) { setAsk({ kind: 'risky', item: i }); return; }
    setGetting(i.id); setErr(null);
    try {
      const blob = await download(i);
      if (!here.current) return;
      if (show) showView({ item: i, url: URL.createObjectURL(blob) }); else await keepFile(blob, i.name);
    } catch (e) { if (here.current) setErr(words(e)); } finally { if (here.current) setGetting(null); }
  };
  /** Hands a picture, a video or a sound to Convert: unsealed here, on the device, and given over in memory. */
  const toConvert = async (i: Item) => {
    if (getting) return;
    setGetting(i.id); setErr(null);
    try { const blob = await download(i); if (here.current) setConvert(new File([blob], i.name, { type: i.mime })); }
    catch (e) { if (here.current) setErr(words(e)); } finally { if (here.current) setGetting(null); }
  };
  const act = (f: (o: Open) => Promise<void>) => run(async () => { const o = open.current; if (isGuest()) { setAsk(null); void needAccount(); return; } if (!o) return; await f(o); if (here.current) { setAsk(null); await load(); } });

  const list = useMemo(() => childrenOf(items, at), [items, at]);
  const path = useMemo(() => pathOf(items, at), [items, at]);
  const taken = info?.used ?? 0, limit = info?.limit ?? 1, full = Math.min(100, Math.round((taken / limit) * 100));
  const title = state === 'open' && path.length ? path[path.length - 1].name : 'Disk';

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className={`modal disk${over ? ' dkover' : ''}`} role="dialog" aria-label="Disk" data-disk={state} onClick={(e) => e.stopPropagation()} onPointerDown={touch} onKeyDown={touch}
        onDragOver={(e) => { if (state === 'open' && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }} onDrop={drop}>
        <header>
          {state === 'open' && at && <button className="round flat" name="disk-up" aria-label="Back" title="Back" onClick={() => setAt(path.length > 1 ? path[path.length - 2].id : null)}><Icon d={I.back} /></button>}
          <b>{title}</b>
          {state === 'open' && <>
            <button className="round flat" name="disk-newfolder" aria-label="New folder" title="New folder" onClick={() => { setErr(null); setAsk({ kind: 'folder' }); }}><Icon d={S.newFolder} /></button>
            <button className="round flat" name="disk-upload" aria-label="Upload files" title="Upload files" onClick={() => picker.current?.click()}><Icon d={S.up} /></button>
          </>}
          <Full app="disk" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <input ref={picker} type="file" name="disk-files" multiple hidden onChange={(e) => { add([...(e.target.files ?? [])], at); e.target.value = ''; }} />
        <div className="body">
          {state === 'wait' && <p className="muted dkwait" role="status">Looking at your Disk…</p>}
          {state === 'off' && <p className="muted dkwait">This GateCape server has no Disk yet.</p>}
          {state === 'novault' && <Lock sign={S.drive}>
            <p><b>The Disk needs your Vault.</b></p>
            <p className="muted">Your files are encrypted on your device before they are stored, and the key for them is kept in your Vault, behind the fingerprint or face check of your device, or your master password on a computer.</p>
            <p className="muted">There is no Vault on this device yet. Make one in Apps, Tools, Vault, and then come back here.</p>
          </Lock>}
          {state === 'new' && <Lock sign={S.drive}>
            <p><b>Your own small drive.</b></p>
            <p className="muted">Keep files and folders here and find them on all your devices. {info ? `You have ${sizeText(info.limit)}, for files of up to ${sizeText(info.fileMax)} each.` : ''}</p>
            <p className="muted">Everything is encrypted on your device. The server stores the files without being able to read them or their names. The key goes into your Vault, which asks you to open it.</p>
            <p className="muted">The photos, videos and files of your chats then come into the folder Attachments by themselves.</p>
            {err && <p className="error small" role="alert">{err}</p>}
            <button name="disk-make" disabled={busy} onClick={() => void create()}>{busy ? 'Making your Disk…' : 'Make my Disk'}</button>
          </Lock>}
          {state === 'locked' && <Lock sign={I.lock}>
            <p><b>Your Disk is locked.</b></p>
            <p className="muted">Its key is in your Vault. Open it to see your files.</p>
            {err && <p className="error small" role="alert">{err}</p>}
            <button name="disk-open" disabled={busy} onClick={() => void unlock()}>{busy ? 'Opening…' : 'Open'}</button>
          </Lock>}
          {state === 'lost' && <Lost busy={busy} err={err} onGo={byCode} />}
          {state === 'code' && <Code code={code} first onDone={() => { setCode(''); setState('open'); }} />}
          {state === 'open' && <>
            {path.length > 0 && <nav className="dkpath" aria-label="Folder">
              <button className="link" name="disk-top" onClick={() => setAt(null)}>Disk</button>
              {path.map((p, n) => <span key={p.id}><i aria-hidden="true">/</i>{n === path.length - 1 ? <b>{p.name}</b> : <button className="link" onClick={() => setAt(p.id)}>{p.name}</button>}</span>)}
            </nav>}
            {err && <p className="error small" role="alert">{err}</p>}
            {jobs.length > 0 && <div className="dkjobs">{jobs.map((j) => <div key={j.id} className="dkjob" data-job={j.err ? 'failed' : 'going'}>
              <span className="grow"><span className="rowtitle">{j.name}</span><span className={`small ${j.err ? 'error' : 'muted'}`}>{j.err ?? (j.p >= 1 ? 'Writing it into the list…' : j.p > 0 ? `Encrypting and uploading, ${Math.round(j.p * 100)}%` : 'Waiting…')}</span></span>
              {j.err ? <button className="round flat" aria-label="Dismiss" onClick={() => setJobs((js) => js.filter((x) => x.id !== j.id))}><Icon d={I.close} size={18} /></button> : <progress max={1} value={j.p} />}
            </div>)}</div>}
            {list.length > 0
              ? <div className="dklist" data-rows={list.length}>{list.map((i) => <div key={i.id} className="dkrow" data-item={i.folder ? 'folder' : 'file'} data-name={i.name}>
                <button className="dkmain" name="disk-item" disabled={getting === i.id} onClick={() => (i.folder ? (setErr(null), setAt(i.id)) : void get(i, isPicture(i)))}>
                  <span className={`dkmark${i.folder ? ' dkfolder' : ''}`} aria-hidden="true"><Icon d={i.folder ? S.folder : isPicture(i) ? S.picture : S.file} size={22} /></span>
                  <span className="grow"><span className="rowtitle">{i.name}</span><span className="small muted">{getting === i.id ? 'Fetching and decrypting…' : i.folder ? count(items, i.id) : `${sizeText(i.size)} \u00b7 ${day(i.time)}`}</span></span>
                </button>
                <button className="round flat" name="disk-more" aria-label={`More for ${i.name}`} onClick={() => { setErr(null); setMenu(i); }}><Icon d={S.more} /></button>
              </div>)}</div>
              : !jobs.length && <div className="dkempty">
                <span className="dksign" aria-hidden="true"><Icon d={at ? S.folder : S.drive} size={34} /></span>
                <p className="muted">{at ? 'This folder is empty.' : 'Your Disk is empty.'}</p>
                <button name="disk-first" onClick={() => picker.current?.click()}>Upload files</button>
                <p className="small muted dkhint">On a computer you can also drop files here.</p>
              </div>}
            {unread > 0 && <p className="small muted" data-unread>{unread === 1 ? 'One thing on the Disk cannot be read with this key and is not shown.' : `${unread} things on the Disk cannot be read with this key and are not shown.`}</p>}
            {!isGuest() && !at && <label className="row small dkchats">
              <input type="checkbox" className="tick" name="disk-chats" checked={chats.on} onChange={(e) => { const on = e.target.checked; setChats((c) => ({ ...c, on })); void setChatsOn(on).catch((x) => setErr(words(x))); }} />
              <span>Put the files of my chats into the folder Attachments. They can take up half of the Disk.</span>
            </label>}
            {chats.on && chats.waiting > 0 && <p className="small" role="status" data-chatswaiting={chats.waiting}>{chats.waiting === 1 ? 'One file from your chats has' : `${chats.waiting} files from your chats have`} no room in Attachments. Delete something there to let more in.</p>}
            <div className="dkfoot">
              <div className="dkbar" role="img" aria-label={`${full}% used`}><i style={{ width: `${full}%` }} /></div>
              <span className="small muted" data-used>{sizeText(taken)} of {sizeText(limit)} used</span>
              <button className="link" name="disk-newcode" onClick={() => { setErr(null); setAsk({ kind: 'newcode' }); }}>New recovery code</button>
            </div>
            <p className="small muted">Files are encrypted on your device; the server cannot read them or their names. If you lose all your devices, the recovery code is the only way back to them.</p>
          </>}
        </div>
        {over && <div className="dkdrop" aria-hidden="true"><Icon d={S.up} size={40} /><b>Drop to upload{path.length ? ` into ${path[path.length - 1].name}` : ''}</b></div>}

        {/* Over the Disk; a press in it must not reach the Disk behind, which would close. What it saved to the Disk is read anew when it closes. */}
        {convert && <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}><Suspense fallback={null}><Convert files={[convert]} onClose={() => { setConvert(null); void load(); }} /></Suspense></div>}

        {menu && <Sheet label={menu.name} onClose={() => setMenu(null)}>
          <b className="rowtitle">{menu.name}</b>
          {!menu.folder && isPicture(menu) && <button className="secondary" name="disk-view" onClick={() => { const i = menu; setMenu(null); void get(i, true); }}>Open</button>}
          {!menu.folder && !isGuest() && kindOf(menu.name, menu.mime) && <button className="secondary" name="disk-convert" onClick={() => { const i = menu; setMenu(null); void toConvert(i); }}>Convert to another format</button>}
          {!menu.folder && <button className="secondary" name="disk-save" onClick={() => { const i = menu; setMenu(null); void get(i, false); }}>Save to this device</button>}
          <button className="secondary" name="disk-rename" onClick={() => { setAsk({ kind: 'rename', item: menu }); setMenu(null); }}>Rename</button>
          <button className="secondary" name="disk-move" onClick={() => { setAsk({ kind: 'move', item: menu }); setMenu(null); }}>Move</button>
          <button className="secondary dkred" name="disk-delete" onClick={() => { setAsk({ kind: 'delete', item: menu }); setMenu(null); }}>Delete</button>
        </Sheet>}
        {ask?.kind === 'folder' && <Name title="New folder" go="Make the folder" busy={busy} err={err} onClose={() => setAsk(null)} onGo={(n) => void act((o) => newFolder(o, latest.current, at, n).then(() => {}))} />}
        {ask?.kind === 'rename' && ask.item && <Name title="Rename" go="Rename" first={ask.item.name} busy={busy} err={err} onClose={() => setAsk(null)} onGo={(n) => void act((o) => rename(o, latest.current, ask.item!, n))} />}
        {ask?.kind === 'delete' && ask.item && <Sheet label="Delete" alert onClose={() => setAsk(null)}>
          <b>Delete {ask.item.name}?</b>
          <p className="small muted">{ask.item.folder ? `The folder goes with everything in it (${count(items, ask.item.id)}).` : 'The file is deleted from the server and from all your devices.'} This cannot be undone.</p>
          {err && <p className="error small" role="alert">{err}</p>}
          <button className="danger" name="disk-deleteyes" disabled={busy} onClick={() => void act(async () => { const left = await remove(latest.current, [ask.item!]); setInfo((x) => (x ? { ...x, used: left } : x)); })}>Delete</button>
          <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
        </Sheet>}
        {ask?.kind === 'risky' && ask.item && <Sheet label="Save" alert onClose={() => setAsk(null)}>
          <b className="rowtitle">Save {ask.item.name}?</b>
          <p className="small muted">This file came from a chat. {RUNS}</p>
          <button className="danger" name="disk-riskyyes" onClick={() => { const i = ask.item!; setAsk(null); void get(i, false, true); }}>Save it</button>
          <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
        </Sheet>}
        {ask?.kind === 'move' && ask.item && <Sheet label="Move" onClose={() => setAsk(null)}>
          <b>Move {ask.item.name} to</b>
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="dkplaces">{places(items, ask.item).map((p) => <button key={p.id ?? 'top'} className="secondary" name="disk-place" data-place={p.name} disabled={busy || p.id === ask.item!.parent} style={{ paddingLeft: 12 + p.depth * 18 }}
            onClick={() => void act((o) => move(o, latest.current, ask.item!, p.id))}><Icon d={p.id ? S.folder : S.drive} size={18} /> {p.name}{p.id === ask.item!.parent ? ' (it is here)' : ''}</button>)}</div>
          <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
        </Sheet>}
        {ask?.kind === 'newcode' && (code
          ? <Sheet label="New recovery code" alert onClose={() => {}}><Code code={code} onDone={() => { setCode(''); setAsk(null); }} /></Sheet>
          : <Sheet label="New recovery code" alert onClose={() => setAsk(null)}>
            <b>Make a new recovery code?</b>
            <p className="small muted">The code you have now stops working. Do this if the paper with it is lost, or if somebody else may have seen it.</p>
            {err && <p className="error small" role="alert">{err}</p>}
            <button name="disk-newcodeyes" disabled={busy} onClick={() => void run(async () => { const o = open.current; if (o) { const c = await newRecoveryCode(o); if (here.current) setCode(c); } })}>Make a new code</button>
            <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
          </Sheet>)}
        {view && <div className="backdrop top dkview" onClick={() => showView(null)}>
          <img src={view.url} alt={view.item.name} onClick={(e) => e.stopPropagation()} />
          <div className="dkviewbar" onClick={(e) => e.stopPropagation()}>
            <span className="rowtitle">{view.item.name}</span>
            <button className="round" name="disk-viewsave" aria-label="Save to this device" title="Save to this device" onClick={() => void fetch(view.url).then((r) => r.blob()).then((b) => keepFile(b, view.item.name)).catch(() => {})}><Icon d={I.download} /></button>
            <button className="round" name="disk-viewclose" aria-label="Close" onClick={() => showView(null)}><Icon d={I.close} /></button>
          </div>
        </div>}
      </div>
    </div>
  );
}

function count(items: Item[], id: string): string {
  const n = within(items, id).length - 1;
  return n === 0 ? 'Empty' : n === 1 ? '1 thing' : `${n} things`;
}
/** Where something can be moved: the top and every folder, but not the folder itself or one inside it. */
function places(items: Item[], item: Item): { id: string | null; name: string; depth: number }[] {
  const not = new Set(item.folder ? within(items, item.id).map((x) => x.id) : []);
  const out: { id: string | null; name: string; depth: number }[] = [{ id: null, name: 'Disk', depth: 0 }];
  const walk = (parent: string | null, depth: number) => { for (const f of childrenOf(items, parent)) if (f.folder && !not.has(f.id)) { out.push({ id: f.id, name: f.name, depth }); walk(f.id, depth + 1); } };
  walk(null, 1);
  return out;
}

const Lock = ({ sign, children }: { sign: ReactNode; children: ReactNode }) => <div className="dklock"><span className="dksign" aria-hidden="true"><Icon d={sign} size={34} /></span>{children}</div>;

function Sheet({ label, alert, onClose, children }: { label: string; alert?: boolean; onClose: () => void; children: ReactNode }) {
  return <div className="backdrop top" onClick={onClose}>
    <div className="modal dkask" role={alert ? 'alertdialog' : 'dialog'} aria-label={label} onClick={(e) => e.stopPropagation()}><div className="body">{children}</div></div>
  </div>;
}

function Name({ title, go, first = '', busy, err, onGo, onClose }: { title: string; go: string; first?: string; busy: boolean; err: string | null; onGo: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(first);
  return <Sheet label={title} onClose={onClose}>
    <form onSubmit={(e) => { e.preventDefault(); if (!busy && name.trim()) onGo(name); }}>
      <label>{title}<input name="disk-name" autoFocus maxLength={200} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => { const dot = first.lastIndexOf('.'); e.target.setSelectionRange(0, dot > 0 ? dot : first.length); }} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="disk-namego" disabled={busy || !name.trim()}>{go}</button>
      <button type="button" className="secondary" onClick={onClose}>Cancel</button>
    </form>
  </Sheet>;
}

/** The recovery code, shown once. The person says that it is written down before the window goes on. */
function Code({ code, first, onDone }: { code: string; first?: boolean; onDone: () => void }) {
  const [end, setEnd] = useState(''), [copied, setCopied] = useState(false);
  const right = end.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1') === code.slice(-5);
  return <div className="dkcode">
    <p><b>{first ? 'Your Disk is ready. Write down its recovery code.' : 'Your new recovery code'}</b></p>
    <code data-code>{code}</code>
    <button className="secondary" name="disk-copycode" onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button>
    <p className="small muted">Your devices get the key of the Disk through your Vault, so normally you never need this code. If you lose all your devices at once, it is the only way back to your files: nobody, not GateCape either, can open them without it. Keep it on paper, away from your devices. It is shown only now.</p>
    <label className="dkback">To be sure it is written down, type its last five signs<input name="disk-codeend" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={8} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
    <button name="disk-codedone" disabled={!right} onClick={onDone}>Continue</button>
  </div>;
}

function Lost({ busy, err, onGo }: { busy: boolean; err: string | null; onGo: (code: string) => void }) {
  const [t, setT] = useState('');
  return <Lock sign={I.lock}>
    <p><b>The Vault on this device has no key for your Disk.</b></p>
    <p className="muted">If another device of yours has it, open the Vault there and here once, so that this one catches up, and try again. If you have lost your other devices, type the recovery code of the Disk.</p>
    <form onSubmit={(e) => { e.preventDefault(); if (!busy && t.trim()) onGo(t); }}>
      <label>Recovery code<input name="disk-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" value={t} onChange={(e) => setT(e.target.value)} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="disk-bycode" disabled={busy || !t.trim()}>{busy ? 'Opening…' : 'Open with the code'}</button>
    </form>
    <p className="small muted">The key then goes into the Vault of this device, which asks you to open it.</p>
  </Lock>;
}
