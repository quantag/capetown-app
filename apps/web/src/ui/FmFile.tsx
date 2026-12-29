// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { isLocked } from '../lib/applock';
import { DISK, remoteOf, writeDisk } from '../lib/code/disk';
import { fileText, readBytes, type Remote } from '../lib/code/store';
import { diskNow, during, putFile, touchDisk } from '../lib/disk/files';
import { endOf, hexOf } from '../lib/fm/look';
import type { Entry, Place } from '../lib/fm/place';
import { isGuest, needAccount } from '../lib/guest';
import { VaultClosed } from '../lib/vault/apps';
import { Box, take, useKeys } from './FmBox';

/** The two windows of FM for one file: looking at it, and writing in a text. */
const PIC: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };
const HEX_BYTES = 65_536;

/** A picture is shown, a text as text, anything else as its bytes. Nothing of a file ever runs. */
export function Viewer({ entry, read, onClose, onEdit, onError }: { entry: Entry; read: () => Promise<Blob>; onClose: () => void; onEdit: () => void; onError: (e: unknown) => void }) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null), [hex, setHex] = useState(false), [url, setUrl] = useState<string | null>(null), [bad, setBad] = useState(false);
  const live = useRef(true), body = useRef<HTMLDivElement>(null);
  const pic = PIC[endOf(entry.name)];
  useEffect(() => {
    live.current = true;
    let made: string | null = null;
    read().then(async (b) => {
      const x = new Uint8Array(await b.arrayBuffer());
      if (!live.current) return;
      if (pic) setUrl(made = URL.createObjectURL(new Blob([x], { type: pic })));
      setBytes(x);
    }).catch((e) => { if (live.current) onError(e); });
    return () => { live.current = false; if (made) URL.revokeObjectURL(made); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!isLocked()) body.current?.focus(); }, [bytes, hex]);
  const text = bytes && !pic ? readBytes(entry.name, bytes) : null, isText = !!text && 'file' in text, asHex = !!bytes && (hex || (pic ? bad : !isText));
  useKeys((e) => {
    if (e.key === 'Escape' || e.key === 'F3' || e.key === 'F10') { take(e); onClose(); }
    else if (e.key === 'F4' && isText) { take(e); onEdit(); }
  });
  return <div className="fmfile" role="dialog" aria-label={entry.name} data-fm-view={!bytes ? 'wait' : asHex ? 'hex' : pic ? 'picture' : 'text'}>
    <div className="fmbar"><span className="grow">{entry.name}</span>
      {bytes && (isText || (pic && !bad)) && <button name="fm-hex" aria-pressed={hex} onClick={() => setHex(!hex)}>{hex ? (pic ? 'Picture' : 'Text') : 'Bytes'}</button>}
      {isText && <button name="fm-viewedit" onClick={onEdit}>Edit</button>}
      <button name="fm-viewclose" onClick={onClose}>Close</button></div>
    <div className="fmbody" ref={body} tabIndex={0}>
      {!bytes ? <p role="status">Fetching and decrypting…</p>
        : asHex ? <pre className="fmhex">{hexOf(bytes.subarray(0, HEX_BYTES))}{bytes.length > HEX_BYTES ? '\n\nOnly the first 64 KB are shown.' : ''}</pre>
        : pic ? <img src={url!} alt={entry.name} onError={() => setBad(true)} />
        : <pre>{isText && text.file.text}</pre>}
    </div>
  </div>;
}

/** In a folder, not at the top. */
const deep = (path: string) => path.lastIndexOf('/') > 0;
export interface Editing { name: string; dir: string; text: string; crlf: boolean; /** Where the text came from; a new one has none until it is saved. */ remote?: Remote }
/**
 * Writes in a text file. It goes back through the same way as in the code editor (lib/code/disk.ts): over the file it
 * was read from, and only if nobody changed that one meanwhile. The text is kept nowhere until it is saved.
 */
export function Editor({ file, place, onDirty, onSaving, onSaved, onClose }: { file: Editing; place: Place | null; onDirty: (d: boolean) => void; /** A save begins. */ onSaving: () => void; /** `lost`: its folder is gone, the text is at the top. */ onSaved: (name: string, lost: boolean) => void; onClose: () => void }) {
  const [text, setText] = useState(file.text), [saved, setSaved] = useState(file.remote ? file.text : null as string | null);
  const [say, setSay] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [ask, setAsk] = useState<'close' | 'changed' | null>(null);
  const remote = useRef(file.remote), live = useRef(true), area = useRef<HTMLTextAreaElement>(null);
  const dirty = text !== saved && !(saved === null && !text);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { onDirty(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  // The Disk was let go: a text that is safe there goes from the screen as well.
  const was = useRef(place);
  useEffect(() => { if (was.current && !place && !dirty && !say) onClose(); was.current = place; }, [place]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const a = area.current; if (a) { a.focus(); a.setSelectionRange(0, 0); } }, []);
  const save = async (force = false) => {
    if (say || isLocked()) return;
    if (isGuest()) { void needAccount(); return; }
    setAsk(null); setErr(null); setSay('Saving…'); onSaving();
    const data = new TextEncoder().encode(fileText({ text, ...(file.crlf ? { crlf: true as const } : {}) }));
    try {
      // Nothing is waited for between the press and diskNow(): a lock in between must not lead to a question of the Vault.
      const how = await during(async () => {
        const from = remote.current;
        if (from?.server === DISK) { const w = await writeDisk(from, data, force, (t) => { if (live.current) setSay(t); }); return w === 'changed' ? w : { remote: w.remote, lost: force && deep(from.path) && !deep(w.remote.path) }; }
        // A new file: into the folder it was begun in, if that is still there. A file made there meanwhile keeps its name.
        const now = await diskNow(), dir = now.items.some((i) => i.folder && i.id === file.dir) ? file.dir : null;
        const done = await putFile(now, dir, file.name, new Blob([data], { type: 'text/plain' }));
        return { remote: await remoteOf(done.now, done.item, data), lost: !!file.dir && !dir };
      });
      if (!live.current) return;
      if (how === 'changed') { setAsk('changed'); return; }
      remote.current = how.remote; setSaved(text); onSaved(how.remote.path.split('/').pop()!, how.lost);
    } catch (e: any) { if (live.current && !(e instanceof VaultClosed)) setErr(e?.message ?? 'That did not work.'); } finally { if (live.current) { setSay(null); if (!isLocked()) area.current?.focus(); } }
  };
  const leave = () => { if (say) return; if (dirty) setAsk('close'); else onClose(); };
  useKeys((e) => {
    if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyS')) { take(e); void save(); }
    else if (e.key === 'Escape' || e.key === 'F10') { take(e); leave(); }
    else if (e.key === 'Tab' && !e.shiftKey && e.target === area.current) { e.preventDefault(); document.execCommand('insertText', false, '\t'); }
  });
  return <div className="fmfile" role="dialog" aria-label={`Edit ${file.name}`} data-fm-edit={dirty ? 'changed' : 'saved'}>
    <div className="fmbar"><span className="grow">{dirty ? '* ' : ''}{file.name}</span>
      <span className="fmsay" role="status">{say ?? (!dirty && saved !== null && saved !== file.text ? 'Saved' : '')}</span>
      <button name="fm-save" disabled={!!say || (!dirty && saved !== null)} onClick={() => void save()}>Save</button>
      <button name="fm-editclose" onClick={leave}>Close</button></div>
    {err && <p className="fmerr" role="alert">{err}</p>}
    <textarea ref={area} name="fm-area" aria-label="The text of the file" spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="soft" value={text} readOnly={!!say} onInput={touchDisk} onChange={(e) => setText(e.target.value)} />
    {ask === 'close' && <Box label="Not saved" red onClose={() => setAsk(null)}><b>Save your changes?</b><div className="fmgo"><button name="fm-closesave" autoFocus onClick={() => void save().then(() => {})}>Save</button><button name="fm-closedrop" onClick={onClose}>Close without saving</button><button name="fm-no" onClick={() => setAsk(null)}>Stay here</button></div></Box>}
    {ask === 'changed' && <Box label="Changed meanwhile" red onClose={() => setAsk(null)}><b>This file was changed or deleted on another device.</b><p>Nothing was saved. Writing over it loses that change.</p><div className="fmgo"><button name="fm-force" onClick={() => void save(true)}>Write over it</button><button name="fm-no" autoFocus onClick={() => setAsk(null)}>Cancel</button></div></Box>}
  </div>;
}
