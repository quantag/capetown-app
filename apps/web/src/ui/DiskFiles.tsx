// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { childrenOf, cleanName, diskNow, during, fileCalled, lastFolder, makeFolder, onDiskClosed, pathOf, pathText, putFile, readFile, setLastFolder, touchDisk, type DiskNow, type Item } from '../lib/disk/files';
import { NAME_MAX } from '../lib/disk/crypto';
import { sizeText } from '../lib/disk/disk';
import type { Picked, Taken } from '../lib/files/device';
import { VaultClosed } from '../lib/vault/apps';
import type { OpenWish, SaveWish } from './useDisk';
import { I, Icon } from './icons';
import './diskfiles.css';

/**
 * The two windows that all apps share for the person's Disk: one leads through its folders to files to open, the
 * other to the folder where a file is saved. Apps reach them through ui/useDisk.tsx; the code editor, which writes
 * its files back later, uses them directly. The Vault asks for the Disk's key first. When the key is let go (GateCape
 * locks, or nobody was at it for ten minutes) they close, because the list they show holds the keys of the files.
 */
const D = {
  dir: <path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  file: <><path d="M7 3.500h7l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500z" /><path d="M14 3.500V8h4" /></>,
  up: <path d="M12 19V6M6.500 11.500 12 6l5.500 5.500" />,
};

/** The Disk as it was read, and the folder that is shown. `onGone`: the key was let go; what is shown of the Disk must go too. */
function useNow(onClose: () => void, onGone: () => void) {
  const [now, setNow] = useState<DiskNow | null>(null), [dir, setDirNow] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>('Opening the Disk…'), [err, setErr] = useState<string | null>(null);
  const live = useRef(true), gone = useRef(onGone); gone.current = onGone;
  useEffect(() => onDiskClosed(() => gone.current()), []);
  useEffect(() => {
    live.current = true;
    diskNow().then((d) => { if (live.current) { setNow(d); setDirNow(lastFolder(d)); setSay(null); } }, (e) => { if (!live.current) return; if (e instanceof VaultClosed) return onClose(); setErr(e.message); setSay(null); });
    return () => { live.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setDir = (id: string | null) => { setLastFolder(id); setDirNow(id); setErr(null); };
  /** Work that takes a moment. The Vault shut without an answer is not an error. */
  const run = async (what: string, f: () => Promise<void>) => {
    setSay(what); setErr(null);
    try { await during(f); } catch (e: any) { if (live.current && !(e instanceof VaultClosed)) setErr(e?.message ?? 'That did not work.'); } finally { if (live.current) setSay(null); }
  };
  return { now, setNow, dir, setDir, say, setSay, err, setErr, live, run };
}
/** Escape closes this window or its question, whatever window of the app lies below. Over the Vault's question it belongs to that. */
function useEscape(f: () => void) {
  const now = useRef(f); now.current = f;
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.isComposing || document.querySelector('.vaskbox')) return; e.preventDefault(); e.stopImmediatePropagation(); now.current(); };
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true);
  }, []);
}
function Frame({ title, now, dir, busy, onClose, children, foot, kind }: { title: string; now: DiskNow | null; dir: string | null; busy: boolean; onClose: () => void; children: ReactNode; foot?: ReactNode; kind: 'open' | 'save' }) {
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal dfwin" role="dialog" aria-label={title} data-diskfiles={kind} data-diskdir={now ? pathText(now.items, dir) : undefined} onClick={(e) => e.stopPropagation()} onPointerDown={touchDisk} onKeyDown={touchDisk}>
        <header><b className="grow">{title}</b><button className="round flat" aria-label="Close" disabled={busy} onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">{children}</div>
        {foot}
      </div>
    </div>
  );
}
/** Where one is, as buttons that lead back up. */
function Way({ now, dir, busy, go }: { now: DiskNow; dir: string | null; busy: boolean; go: (id: string | null) => void }) {
  const path = pathOf(now.items, dir);
  return <nav className="dfway" aria-label="Folder">
    {[{ id: null as string | null, name: 'Disk' }, ...path].map((x, i) => <span key={x.id ?? ''}>{i > 0 && <i aria-hidden="true">/</i>}<button className="link" name="diskfiles-way" disabled={busy || i === path.length} onClick={() => go(x.id)}>{x.name}</button></span>)}
  </nav>;
}

/** Leads to files on the Disk. `take`: the caller reads the chosen file itself, and gives what is to be done with it, which is done only if this window is still there. */
export function DiskOpen({ wish, onTaken, take, onClose }: { wish: OpenWish; onTaken?: (t: Taken) => void; take?: (now: DiskNow, i: Item) => Promise<() => void>; onClose: () => void }) {
  const { now, dir, setDir, say, err, live, run } = useNow(onClose, onClose);
  const [chosen, setChosen] = useState<Item[]>([]);
  useEscape(onClose);
  const fits = (i: Item) => !wish.fits || wish.fits(i.name, i.mime), many = wish.many ?? 1, max = wish.maxBytes ?? Infinity;
  const all = now ? childrenOf(now.items, dir) : [], here = all.filter((i) => i.folder || fits(i)), other = all.length - here.length;
  const open = (list: Item[]) => run('Opening…', async () => {
    if (take) { const then = await take(now!, list[0]); if (live.current) then(); return; }
    const files: Picked[] = [];
    for (const i of list) { files.push(await readFile(i)); if (!live.current) return; }
    onTaken?.({ files, refused: [] });
  });
  const press = (i: Item) => {
    if (i.folder) return setDir(i.id);
    if (many < 2) return void open([i]);
    setChosen((c) => (c.some((x) => x.id === i.id) ? c.filter((x) => x.id !== i.id) : c.length < many ? [...c, i] : c));
  };
  return (
    <Frame kind="open" title="Open from the Disk" now={now} dir={dir} busy={false} onClose={onClose}
      foot={now && many > 1 && <div className="dffoot"><button name="diskfiles-open" disabled={!!say || !chosen.length} onClick={() => void open(chosen)}>{chosen.length > 1 ? `Open ${chosen.length} files` : 'Open'}</button></div>}>
      {now && <Way now={now} dir={dir} busy={!!say} go={setDir} />}
      {err && <p className="error small" role="alert">{err}</p>}
      {say && <p className="small muted" role="status">{say}</p>}
      {now && <>
        {dir !== null && <button className="dfentry dir" name="diskfiles-up" disabled={!!say} onClick={() => setDir(now.items.find((x) => x.id === dir)?.parent ?? null)}><Icon d={D.up} size={20} /><span className="grow">Up</span></button>}
        {here.map((i) => {
          const big = !i.folder && i.size > max, on = chosen.some((x) => x.id === i.id);
          return (
            <button key={i.id} className={`dfentry${i.folder ? ' dir' : ''}${on ? ' on' : ''}`} name="diskfiles-entry" data-entry={i.name} aria-pressed={many > 1 && !i.folder ? on : undefined} disabled={!!say || big} title={big ? `Too large: files up to ${sizeText(max)} can be opened here` : undefined} onClick={() => press(i)}>
              <Icon d={i.folder ? D.dir : D.file} size={20} /><span className="grow">{i.name}</span>{on ? <Icon d={I.tick} size={20} /> : <span className="small muted">{i.folder ? '' : sizeText(i.size)}</span>}
            </button>
          );
        })}
        {here.length === 0 && other === 0 && <p className="small muted" data-empty>{dir === null ? 'Your Disk is empty.' : 'This folder is empty.'}</p>}
        {other > 0 && <p className="small muted" data-other>{other === 1 ? 'One file here is' : `${other} files here are`} of a kind this app does not open.</p>}
      </>}
    </Frame>
  );
}

/** Leads to a folder of the Disk and puts a file there. A file of that name is replaced only when the person says so. */
export function DiskSave({ wish, onSaved, onClose }: { wish: SaveWish; onSaved: (s: { now: DiskNow; item: Item; path: string; data: Blob }) => void; onClose: () => void }) {
  const { now, setNow, dir, setDir, say, setSay, err, setErr, live, run } = useNow(onClose, () => {
    // A file on its way is brought to its end, and it is said how it ended; the list goes at once.
    if (sending.current) { setNow(null); setSame(null); setFolder(null); } else onClose();
  });
  const sending = useRef(false);
  const [name, setName] = useState(() => cleanName(wish.name) ?? 'file');
  const [folder, setFolder] = useState<string | null>(null);
  /** There is a file of this name: replace it, or keep both? */
  const [same, setSame] = useState<Item | null>(null);
  const here = now ? childrenOf(now.items, dir) : [], clean = cleanName(name);
  const busy = !!say && (!!now || sending.current);
  useEscape(() => { if (same) setSame(null); else if (folder !== null) setFolder(null); else if (!busy) onClose(); });
  const save = (how: 'ask' | 'both' | Item) => {
    setSame(null);
    return run('Making the file…', async () => {
      const to = cleanName(name);
      if (!to) throw new Error('Give the file a name.');
      // The Disk as it is at this moment: another device may have changed it since the list was drawn.
      const fresh = await diskNow();
      if (!live.current) return;
      setNow(fresh);
      if (dir !== null && !fresh.items.some((i) => i.id === dir && i.folder)) { setDir(null); throw new Error('This folder is no longer on the Disk. Choose another one.'); }
      const there = fileCalled(fresh.items, dir, to);
      // Asked again when the file there is not the one the person said yes to.
      if (there && how !== 'both' && (how === 'ask' || how.id !== there.id)) return setSame(there);
      sending.current = true;
      const data = await wish.make();
      if (!live.current) return;
      setSay('Saving…');
      const done = await putFile(fresh, dir, to, data, how === 'both' ? undefined : there, (p) => { if (live.current) setSay(`Saving ${Math.round(p * 100)}%`); });
      onSaved({ ...done, path: pathText(done.now.items, done.item.id), data });
    }).finally(() => { sending.current = false; });
  };
  const make = () => run('Making the folder…', async () => {
    const made = await makeFolder(await diskNow(), dir, folder ?? '');
    if (live.current) { setNow(made.now); setFolder(null); setDir(made.id); }
  });
  return (
    <Frame kind="save" title="Save to the Disk" now={now} dir={dir} busy={busy} onClose={onClose}
      foot={now && <form className="dffoot" onSubmit={(e) => { e.preventDefault(); if (!say && clean) void save('ask'); }}>
        <label className="grow"><span className="small muted">Name</span><input name="diskfiles-name" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={NAME_MAX} value={name} disabled={!!say} onChange={(e) => { setName(e.target.value); setErr(null); }} /></label>
        <button name="diskfiles-save" disabled={!!say || !clean}>Save here</button>
      </form>}>
      {now && <Way now={now} dir={dir} busy={!!say} go={setDir} />}
      {err && <p className="error small" role="alert">{err}</p>}
      {say && <p className="small muted" role="status">{say}</p>}
      {now && <>
        {folder === null
          ? <button className="dfentry" name="diskfiles-newfolder" disabled={!!say} onClick={() => setFolder('')}><Icon d={<path d="M12 5v14M5 12h14" />} size={20} /><span className="grow">New folder</span></button>
          : <form className="dfnew" onSubmit={(e) => { e.preventDefault(); if (folder.trim() && !say) void make(); }}><input name="diskfiles-folder" aria-label="Name of the folder" placeholder="Name of the folder" autoFocus autoComplete="off" maxLength={NAME_MAX} value={folder} onChange={(e) => setFolder(e.target.value)} /><button className="secondary" name="diskfiles-foldergo" disabled={!!say || !folder.trim()}>Make</button></form>}
        {dir !== null && <button className="dfentry dir" name="diskfiles-up" disabled={!!say} onClick={() => setDir(now.items.find((x) => x.id === dir)?.parent ?? null)}><Icon d={D.up} size={20} /><span className="grow">Up</span></button>}
        {here.map((i) => (
          <button key={i.id} className={`dfentry${i.folder ? ' dir' : ''}`} name="diskfiles-entry" data-entry={i.name} disabled={!!say} title={i.folder ? undefined : 'Take this name'} onClick={() => (i.folder ? setDir(i.id) : setName(i.name))}>
            <Icon d={i.folder ? D.dir : D.file} size={20} /><span className="grow">{i.name}</span><span className="small muted">{i.folder ? '' : sizeText(i.size)}</span>
          </button>
        ))}
        <p className="small muted dfsay">The file is encrypted on this device before it goes to your Disk. The server cannot read it or its name.</p>
      </>}
      {same && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setSame(null); }}>
          <div className="modal confirm" role="dialog" data-disksame onClick={(e) => e.stopPropagation()}>
            <b>"{same.name}" is there already</b>
            <p className="small muted">Replacing it takes the file that is on the Disk now away for good.</p>
            <button className="danger" name="diskfiles-replace" onClick={() => void save(same)}>Replace it</button>
            <button name="diskfiles-both" onClick={() => void save('both')}>Keep both</button>
            <button className="secondary" onClick={() => setSame(null)}>Cancel</button>
          </div>
        </div>
      )}
    </Frame>
  );
}
