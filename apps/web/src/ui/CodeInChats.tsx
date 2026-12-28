// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { closeLines, joined, lineTo, nameOf, parentOf, readRemote, servers, showOf, writeRemote, type Entry, type Line } from '../lib/code/server';
import { rawFrom } from '../lib/ssh/sftp';
import { DISK, childrenOf, closeDisk, diskNow, pathOf, readDisk, toDisk, writeDisk, type DiskNow, type Item } from '../lib/code/disk';
import { VaultClosed } from '../lib/vault/apps';
import { OPEN_BYTES, readBytes, type CodeFile } from '../lib/code/store';
import Code, { type ServerSide } from './Code';
import { I, Icon } from './icons';
import './sheet.css';

/** The code editor as the messenger has it: with the files of the person's servers, through the SSH client. */
export default function CodeInChats({ onClose }: { onClose: () => void }) {
  return <Code onClose={onClose} servers={SIDE} />;
}

const D = {
  dir: <path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  file: <><path d="M7 3.500h7l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500z" /><path d="M14 3.500V8h4" /></>,
  up: <path d="M12 19V6M6.500 11.500 12 6l5.500 5.500" />,
  server: <><rect x="3.500" y="4.500" width="17" height="6" rx="2" /><rect x="3.500" y="13.500" width="17" height="6" rx="2" /><path d="M7 7.500h.01M7 16.500h.01" /></>,
};
const bytes = (n: number | undefined) => (n === undefined ? '' : n < 1000 ? `${n} B` : n < 1_000_000 ? `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB` : `${(n / 1_000_000).toFixed(1)} MB`);

/**
 * Leads to a file: first the server, then through its folders. Names from the server are shown as text with what
 * could mislead taken out (showOf), and go back to it exactly as they came.
 */
function Picker({ onPick, onClose }: { onPick: (f: CodeFile) => void; onClose: () => void }) {
  const [list, setList] = useState<{ id: string; title: string; ready: boolean }[] | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [dir, setDir] = useState('');
  const [entries, setEntries] = useState<{ entries: Entry[]; more: boolean } | null>(null);
  const [typed, setTyped] = useState('');
  const [say, setSay] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { servers().then(setList, (e) => setErr(e.message)); return () => { live.current = false; }; }, []);
  const go = async (l: Line, path: string) => {
    setSay('Reading the folder…'); setErr(null);
    try {
      const real = await l.sftp.realpath(path), got = await l.sftp.list(real);
      if (!live.current) return;
      setDir(real); setTyped(showOf(real)); setEntries(got);
    } catch (e: any) { if (live.current) setErr(e.message); } finally { if (live.current) setSay(null); }
  };
  const connect = async (id: string) => {
    setSay('Connecting…'); setErr(null);
    try { const l = await lineTo(id, (t) => live.current && setSay(t)); if (!live.current) return; setLine(l); await go(l, l.home); }
    catch (e: any) { if (live.current) { setErr(e.message); setSay(null); } }
  };
  const open = async (path: string) => {
    if (!line) return;
    setSay('Opening…'); setErr(null);
    try {
      const { remote, bytes: b } = await readRemote(line, path), r = readBytes(showOf(nameOf(remote.path)), b);
      if (!live.current) return;
      if ('error' in r) return setErr(r.error);
      onPick({ ...r.file, remote });
    } catch (e: any) { if (live.current) setErr(e.message); } finally { if (live.current) setSay(null); }
  };
  /** A typed path: a folder is shown, a file is opened. */
  const typedGo = async () => {
    if (!line || !typed.trim()) return;
    const raw = rawFrom(typed.trim());
    setSay('Looking…'); setErr(null);
    try {
      const real = await line.sftp.realpath(raw.startsWith('/') ? raw : joined(dir, raw)), a = await line.sftp.stat(real);
      if (((a.mode ?? 0) & 0o170000) === 0o040000) await go(line, real); else await open(real);
    } catch (e: any) { if (live.current) { setErr(e.message); setSay(null); } }
  };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal shshelf cdpick" role="dialog" aria-label="Open from a server" data-dir={line ? showOf(dir) : undefined} onClick={(e) => e.stopPropagation()}>
        <header>
          {line && <button className="round flat" name="code-servers" aria-label="All servers" title="All servers" onClick={() => { setLine(null); setEntries(null); setErr(null); }}><Icon d={I.back} /></button>}
          <b className="grow">{line ? line.title : 'Open from a server'}</b>
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {line && <form className="cdpath" onSubmit={(e) => { e.preventDefault(); void typedGo(); }}>
            <input name="code-path" aria-label="Folder or file" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={2000} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button className="secondary" name="code-go" disabled={!!say}>Go</button>
          </form>}
          {err && <p className="error small" role="alert">{err}</p>}
          {say && <p className="small muted" role="status" data-say>{say}</p>}
          {!line && list?.map((s) => (
            <button key={s.id} className="cdentry dir" name="code-server-item" data-server={s.title} disabled={!!say} onClick={() => void connect(s.id)}>
              <Icon d={D.server} size={20} /><span className="grow">{s.title}</span>{!s.ready && <span className="small muted">key not checked yet</span>}
            </button>
          ))}
          {!line && list?.length === 0 && <p className="small muted" data-noservers>There are no servers yet. Add one in Apps, Tools, SSH client, connect to it once and check its key. Its files can then be opened here.</p>}
          {!line && list && list.length > 0 && <p className="small muted">The servers of your SSH client. The code editor signs in with the password or key from your Vault, and only to a server whose key you have checked there. A file is changed on the server only when you press Save.</p>}
          {line && entries && <>
            {dir !== '/' && <button className="cdentry dir" name="code-up" disabled={!!say} onClick={() => void go(line, parentOf(dir))}><Icon d={D.up} size={20} /><span className="grow">..</span></button>}
            {entries.entries.map((e) => {
              const big = e.kind === 'file' && (e.size ?? 0) > OPEN_BYTES, path = joined(dir, e.raw);
              return (
                <button key={e.raw} className={`cdentry${e.kind === 'dir' ? ' dir' : ''}`} name="code-entry" data-entry={e.show} disabled={!!say || e.kind === 'other' || big} title={big ? 'Too large: files up to 4 MB can be opened' : undefined}
                  onClick={() => void (e.kind === 'dir' ? go(line, path) : e.kind === 'link' ? line.sftp.stat(path).then((a) => (((a.mode ?? 0) & 0o170000) === 0o040000 ? go(line, path) : open(path)), (x) => setErr(x.message)) : open(path))}>
                  <Icon d={e.kind === 'dir' ? D.dir : D.file} size={20} /><span className="grow">{e.show}{e.kind === 'link' ? ' →' : ''}</span><span className="small muted">{e.kind === 'file' ? bytes(e.size) : ''}</span>
                </button>
              );
            })}
            {entries.entries.length === 0 && <p className="small muted">This folder is empty.</p>}
            {entries.more && <p className="small muted" data-more>This folder has more than is shown here. Type the name of a file above to open it.</p>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** Leads to a file on the person's Disk, through its folders. The Vault asks for the Disk's key first. */
function DiskPicker({ onPick, onClose }: { onPick: (f: CodeFile) => void; onClose: () => void }) {
  const [now, setNow] = useState<DiskNow | null>(null);
  const [dir, setDir] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>('Opening the Disk…');
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    diskNow().then((d) => { if (live.current) { setNow(d); setSay(null); } }, (e) => { if (!live.current) return; if (e instanceof VaultClosed) return onClose(); setErr(e.message); setSay(null); });
    return () => { live.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async (i: Item) => {
    if (!now) return;
    setSay('Opening…'); setErr(null);
    try {
      const { remote, bytes: b } = await readDisk(now, i), r = readBytes(i.name, b);
      if (!live.current) return;
      if ('error' in r) return setErr(r.error);
      onPick({ ...r.file, remote });
    } catch (e: any) { if (live.current) setErr(e.message); } finally { if (live.current) setSay(null); }
  };
  const path = now ? pathOf(now.items, dir) : [], here = now ? childrenOf(now.items, dir) : [];
  const shown = `/${path.map((x) => x.name).join('/')}`;
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal shshelf cdpick" role="dialog" aria-label="Open from the Disk" data-diskdir={now ? shown : undefined} onClick={(e) => e.stopPropagation()}>
        <header>
          <b className="grow">{now ? `Disk: ${shown}` : 'Open from the Disk'}</b>
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {err && <p className="error small" role="alert">{err}</p>}
          {say && <p className="small muted" role="status" data-say>{say}</p>}
          {now && <>
            {dir !== null && <button className="cdentry dir" name="code-up" disabled={!!say} onClick={() => setDir(path[path.length - 1]?.parent ?? null)}><Icon d={D.up} size={20} /><span className="grow">..</span></button>}
            {here.map((i) => {
              const big = !i.folder && i.size > OPEN_BYTES;
              return (
                <button key={i.id} className={`cdentry${i.folder ? ' dir' : ''}`} name="code-entry" data-entry={i.name} disabled={!!say || big} title={big ? 'Too large: files up to 4 MB can be opened' : undefined} onClick={() => (i.folder ? setDir(i.id) : void open(i))}>
                  <Icon d={i.folder ? D.dir : D.file} size={20} /><span className="grow">{i.name}</span><span className="small muted">{i.folder ? '' : bytes(i.size)}</span>
                </button>
              );
            })}
            {here.length === 0 && <p className="small muted" data-empty>{dir === null ? 'Your Disk is empty. "Save to the Disk" in the menu of an open file puts it here.' : 'This folder is empty.'}</p>}
            <p className="small muted">Your Disk from Apps, Tools. A file is opened on this device and changed on the Disk only when you press Save.</p>
          </>}
        </div>
      </div>
    </div>
  );
}

const SIDE: ServerSide = {
  Picker, DiskPicker, toDisk, show: showOf,
  save: (remote, data, force, say) => (remote.server === DISK ? writeDisk(remote, data, force, say) : writeRemote(remote, data, force, say)),
  close: () => { closeLines(); closeDisk(); },
};
