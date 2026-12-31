// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CORE } from '../lib/convert/core';
import { SOURCE_DIR } from '../lib/convert/sources';
import { APP_URL } from '../lib/site';
import { isGuest } from '../lib/guest';
import { FILE_MAX, canFfmpeg, convertMedia, type Run } from '../lib/convert/ffmpeg';
import { extOf, format, kindOf, outName, sizeWords, targets, type Format, type Kind, type Quality, type Size } from '../lib/convert/formats';
import { CannotRead, canWrite, convertImage } from '../lib/convert/image';
import { first, read, write, type Choice } from '../lib/convert/store';
import { CODECS, SUMS, Unreadable, codec, decode, encode, readToken, sums, type Out } from '../lib/convert/text';
import { saveFile } from '../lib/files/device';
import { onToolsArrived } from '../lib/tools/changed';
import { Full } from './Full';
import { useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import './convert.css';

/**
 * Convert, a tool in Apps: pictures, videos and sound into other formats, and text into Base64, hex and the other
 * usual ways of writing it, and back. Everything is done on the device. Pictures and text are the browser's own
 * work; for videos and sound FFmpeg is loaded, once, when the first one is converted (lib/convert/ffmpeg.ts).
 *
 * No file and no text is kept or sent anywhere: closing the window forgets them. Only the chosen formats and
 * options are remembered, on all of the person's devices.
 */
const S = {
  image: <><rect x="3.500" y="4.500" width="17" height="15" rx="2.500" /><circle cx="9" cy="10" r="1.700" /><path d="m5 18 5-5 3.500 3.500 2.500-2.500 3.500 3.500" /></>,
  video: <><rect x="3.500" y="5" width="17" height="14" rx="2.500" /><path d="m10 9.500 5 2.500-5 2.500z" /></>,
  audio: <><path d="M9 17.500V6l10-2v11.500" /><circle cx="6.500" cy="17.500" r="2.500" /><circle cx="16.500" cy="15.500" r="2.500" /></>,
  disk: <><rect x="3" y="13" width="18" height="6.500" rx="2" /><path d="M5.500 13 7.300 5.800A1.800 1.800 0 0 1 9 4.500h6a1.800 1.800 0 0 1 1.700 1.300L18.500 13M7 16.300h.01M10 16.300h.01" /></>,
  swap: <path d="M7 4.500v15M3.500 16 7 19.500 10.500 16M17 19.500v-15M13.500 8 17 4.500 20.500 8" />,
  copy: <><rect x="8.500" y="8.500" width="11.500" height="11.500" rx="2" /><path d="M15.500 8.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.500a2 2 0 0 0 2 2h2.500" /></>,
  up: <path d="M12 16V4.500M7.500 9 12 4.500 16.500 9M4.500 15.500v3a1.500 1.500 0 0 0 1.500 1.500h12a1.500 1.500 0 0 0 1.500-1.500v-3" />,
  down: <path d="M12 4.500V16M7.500 11.500 12 16l4.500-4.500M4.500 15.500v3a1.500 1.500 0 0 0 1.500 1.500h12a1.500 1.500 0 0 0 1.500-1.500v-3" />,
};
const KIND: Record<Kind, string> = { image: 'Picture', video: 'Video', audio: 'Sound' };
const QUALITY: [Quality, string][] = [['high', 'Best'], ['normal', 'Good'], ['small', 'Small file']];
const SIZES: [Size, string][] = [[0, 'Same size'], [1080, 'Up to 1080p'], [720, 'Up to 720p'], [480, 'Up to 480p']];
const FILES_MAX = 50, ZIP_MAX = 600_000_000;
/** The licence and the source lie on the messenger's site; the public pages are on another one. */
const FROM = isGuest() ? APP_URL : '';
const mb = (n: number) => `${Math.round(n / 1e6)} MB`;

interface Item {
  id: number; file: File; kind: Kind; to: string;
  state: 'wait' | 'work' | 'done' | 'error';
  /** 0 to 1 while FFmpeg works; null while the picture is drawn or FFmpeg is loaded. */
  part: number | null;
  out?: Blob; name?: string; error?: string;
}

export default function Convert({ guest = false, files, onClose }: { guest?: boolean; /** Files to start with: the Disk's own window opens Convert with one. */ files?: File[]; onClose: () => void }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [tab, setTab] = useState<'files' | 'text'>('files');
  const here = useRef(true), latest = useRef<Choice | null>(null), disk = useDisk(guest);

  useEffect(() => {
    here.current = true;
    const take = () => read().catch(first).then((c) => { if (here.current) { latest.current = c; setChoice(c); } });
    void take();
    const off = onToolsArrived(() => { void take(); });
    return () => { here.current = false; off(); };
  }, []);
  const change = useCallback((f: (c: Choice) => Choice) => { const c = f(latest.current ?? first()); latest.current = c; setChoice(c); void write(c).catch(() => {}); }, []);

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal convert" role="dialog" aria-label="Convert" data-convert={choice ? tab : 'wait'} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>Convert</b>
          <Full app="convert" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="seg cvtabs" role="tablist" aria-label="What to convert">
          <button role="tab" name="cv-tab-files" className={tab === 'files' ? 'on' : ''} aria-selected={tab === 'files'} onClick={() => setTab('files')}>Pictures, video, sound</button>
          <button role="tab" name="cv-tab-text" className={tab === 'text' ? 'on' : ''} aria-selected={tab === 'text'} onClick={() => setTab('text')}>Text</button>
        </div>
        {/* Both stay alive, so that a look at the other one stops no video and loses no text. */}
        {choice && <div className="body" hidden={tab !== 'files'}><Files choice={choice} change={change} guest={guest} disk={disk} first={files} /></div>}
        {choice && <div className="body" hidden={tab !== 'text'}><Text choice={choice} change={change} disk={disk} /></div>}
      </div>
      {disk.window}
    </div>
  );
}

function Pick<T extends string | number>({ name, label, value, of, set }: { name: string; label: string; value: T; of: [T, string][]; set: (v: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{of.map(([v, words]) => <button key={v} name={`${name}-${v}`} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => set(v)}>{words}</button>)}</div>;
}

// ---------- pictures, videos, sound ----------
function Files({ choice, change, guest, disk, first: given }: { choice: Choice; change: (f: (c: Choice) => Choice) => void; guest: boolean; disk: DiskDoor; first?: File[] }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const here = useRef(true), list = useRef<Item[]>([]), n = useRef(0), run = useRef<Run | null>(null), stopped = useRef(false), opts = useRef(choice), input = useRef<HTMLInputElement>(null);
  opts.current = choice;
  const put = useCallback((f: (l: Item[]) => Item[]) => { list.current = f(list.current); if (here.current) setItems(list.current); }, []);
  const edit = useCallback((id: number, x: Partial<Item>) => put((l) => l.map((i) => (i.id === id ? { ...i, ...x } : i))), [put]);
  useEffect(() => { here.current = true; return () => { here.current = false; stopped.current = true; run.current?.stop(); }; }, []);

  const add = (files: File[]) => {
    const fresh: Item[] = [], odd: string[] = [], big: string[] = [];
    for (const file of files) {
      const kind = kindOf(file.name, file.type);
      if (!kind) { odd.push(file.name); continue; }
      if (file.size > FILE_MAX) { big.push(file.name); continue; }
      const can = targets(file.name, file.type), want = choice.to[kind];
      // A picture is not offered as what it already is: a JPEG photo more likely wants to be a PNG than a JPEG again.
      // A video or sound keeps the format chosen last, also its own: MP4 into a smaller MP4 is an everyday wish.
      const own = extOf(file.name).replace('jpeg', 'jpg'), other = (f: Format) => kind !== 'image' || f.ext !== own;
      const to = can.find((f) => f.id === want && other(f)) ?? can.find(other) ?? can[0];
      fresh.push({ id: ++n.current, file, kind, to: to.id, state: 'wait', part: null });
    }
    const room = Math.max(0, FILES_MAX - list.current.length), said: string[] = [];
    if (odd.length) said.push(`${odd.length === 1 ? `"${odd[0]}" is` : `${odd.length} files are`} no picture, video or sound, and ${odd.length === 1 ? 'was' : 'were'} left out.`);
    if (big.length) said.push(`${big.length === 1 ? `"${big[0]}" is` : `${big.length} files are`} over 2 GB, which is more than a browser can convert.`);
    if (fresh.length > room) said.push(`Only ${FILES_MAX} files at a time.`);
    setNote(said.join(' ') || null);
    put((l) => [...l, ...fresh.slice(0, room)]);
  };

  const one = async (item: Item): Promise<void> => {
    const f = format(item.to)!, o = opts.current, name = outName(item.file.name, f);
    edit(item.id, { state: 'work', part: null, error: undefined, out: undefined });
    try {
      let out: Blob | null = null;
      if (item.kind === 'image' && f.kind === 'image' && (await canWrite(f))) {
        // What the browser cannot read (a TIFF, a camera's own format) FFmpeg may still know.
        try { out = await convertImage(item.file, f, o); } catch (e) { if (!(e instanceof CannotRead) || !canFfmpeg()) throw e; }
      }
      if (!out) {
        if (!canFfmpeg()) throw new Error('This browser cannot run the converter.');
        const r = (run.current = convertMedia(item.file, item.file.name, f, o, item.kind, (part) => edit(item.id, { part })));
        try { out = await r.done; } finally { run.current = null; }
      }
      edit(item.id, { state: 'done', out, name, part: 1 });
    } catch (e: any) {
      if (e?.name === 'AbortError') edit(item.id, { state: 'wait', part: null });
      else edit(item.id, { state: 'error', part: null, error: e?.message || 'This file could not be converted.' });
    }
  };
  const go = async () => {
    if (busy) return;
    setBusy(true); setNote(null); stopped.current = false;
    try {
      for (;;) {
        const next = list.current.find((i) => i.state === 'wait');
        if (!next || stopped.current) break;
        await one(next);
        // The sign-in was asked for (a video on the public page): asking again for every file would be a row of the same question.
        if (list.current.find((i) => i.id === next.id)?.error && guest) break;
      }
    } finally { if (here.current) setBusy(false); }
  };
  const stop = () => { stopped.current = true; run.current?.stop(); };
  const save = (i: Item) => { if (i.out) void saveFile(i.name!, i.out, i.out.type).catch(() => setNote('The file could not be saved.')); };
  // Opened with files in hand (from the Disk's own window): they stand in the list at once.
  const began = useRef(false);
  useEffect(() => { if (!began.current && given?.length) { began.current = true; add(given); } });
  /** Where on the Disk a finished file went, for a moment. */
  const [kept, setKept] = useState<string | null>(null);
  const fromDisk = async () => { setNote(null); const got = await disk.open({ fits: (name, type) => !!kindOf(name, type), many: FILES_MAX }); if (got.files.length) add(got.files.map((f) => new File([f.bytes], f.name, { type: f.type }))); };
  const toDisk = async (i: Item) => { if (!i.out) return; setKept(null); setNote(null); const at = await disk.save(i.name!, () => i.out!); if (at) setKept(`Saved on the Disk: ${at}`); };
  const done = items.filter((i) => i.state === 'done' && i.out), waiting = items.filter((i) => i.state === 'wait').length;
  const saveAll = async () => {
    setNote(null);
    try {
      if (done.reduce((s, i) => s + i.out!.size, 0) > ZIP_MAX) { setNote('Together these are too large for one file. Save them one by one.'); return; }
      const { zipSync } = await import('fflate'), files: Record<string, [Uint8Array, { level: 0 }]> = {};
      for (const i of done) {
        // Two files of one name must not write over each other in the archive.
        let name = i.name!; for (let k = 2; name in files; k++) name = i.name!.replace(/(\.[^.]*)?$/, ` (${k})$1`);
        files[name] = [new Uint8Array(await i.out!.arrayBuffer()), { level: 0 }];
      }
      await saveFile('converted.zip', new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
    } catch { setNote('The files could not be saved together. Save them one by one.'); }
  };

  const kinds = new Set(items.map((i) => (format(i.to)?.kind === 'audio' ? 'audio' : i.kind)));
  const heavy = items.some((i) => i.state === 'wait' && !(i.kind === 'image' && format(i.to)?.canvas));
  return <div className={`cvfiles${over ? ' over' : ''}`}
    onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
    onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}>
    <input ref={input} type="file" name="cv-files" hidden multiple accept="image/*,video/*,audio/*,.mkv,.avi,.flv,.wmv,.ts,.flac,.opus,.heic,.tif,.tiff" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
    {!items.length
      ? <button className="cvdrop" name="cv-pick" onClick={() => input.current?.click()}>
        <Icon d={S.up} size={34} />
        <b>Choose pictures, videos or sound</b>
        <span className="small muted">or drop them here. They stay on this device.</span>
      </button>
      : <>
        <div className="cvlist" aria-label="Files">{items.map((i) => {
          const can = targets(i.file.name, i.file.type), f = format(i.to)!;
          return <div key={i.id} className="cvrow" data-file={i.file.name} data-state={i.state}>
            <span className="cvkind" aria-hidden="true"><Icon d={S[i.kind]} size={22} /></span>
            <span className="grow">
              <span className="rowtitle">{i.file.name}</span>
              <span className="small muted">{KIND[i.kind]}, {sizeWords(i.file.size)}{i.state === 'done' && i.out ? <> · now <b data-out-size>{sizeWords(i.out.size)}</b></> : ''}</span>
              {i.state === 'work' && <span className="cvbar" role="progressbar" aria-label={`Converting ${i.file.name}`} aria-valuemin={0} aria-valuemax={100} {...(i.part === null ? {} : { 'aria-valuenow': Math.round(i.part * 100) })}><i style={i.part === null ? undefined : { width: `${Math.round(i.part * 100)}%` }} className={i.part === null ? 'wait' : ''} /></span>}
              {i.state === 'work' && i.part === null && f.kind !== 'image' && <span className="small muted">Loading the converter…</span>}
              {i.state === 'error' && <span className="small error" role="alert">{i.error}</span>}
            </span>
            <label className="cvto"><span className="small muted">to</span>
              <select name="cv-to" aria-label={`Format for ${i.file.name}`} value={i.to} disabled={i.state === 'work'} onChange={(e) => { const to = e.target.value, k = format(to)!.kind === 'audio' && i.kind !== 'audio' ? 'video' : i.kind; edit(i.id, { to, state: 'wait', out: undefined, error: undefined, part: null }); change((c) => ({ ...c, to: { ...c.to, [k]: to } })); }}>
                {(['image', 'video', 'audio'] as const).map((k) => { const of = can.filter((x) => x.kind === k); return of.length ? <optgroup key={k} label={k === 'audio' && i.kind !== 'audio' ? 'Only the sound' : KIND[k]}>{of.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null; })}
              </select>
            </label>
            {i.state === 'done'
              ? <span className="cvsaves"><button name="cv-save" className="cvsave" onClick={() => save(i)}><Icon d={S.down} size={19} /> Save</button>{disk.on && <button name="cv-save-disk" className="secondary cvsave" onClick={() => void toDisk(i)}><Icon d={S.disk} size={19} /> To the Disk</button>}</span>
              : <button className="round flat" name="cv-drop" aria-label={`Take out ${i.file.name}`} title="Take out" disabled={i.state === 'work'} onClick={() => put((l) => l.filter((x) => x.id !== i.id))}><Icon d={I.close} size={20} /></button>}
          </div>;
        })}</div>
        <div className="cvopts">
          <Pick name="cv-q" label="Quality" value={choice.quality} of={QUALITY} set={(quality) => change((c) => ({ ...c, quality }))} />
          <label className="cvsize"><span className="small muted">Size</span>
            <select name="cv-size" value={choice.size} onChange={(e) => change((c) => ({ ...c, size: Number(e.target.value) as Size }))}>{SIZES.map(([v, words]) => <option key={v} value={v}>{words}</option>)}</select>
          </label>
          {kinds.has('video') && <label className="cvcheck"><input type="checkbox" name="cv-mute" checked={choice.mute} onChange={(e) => change((c) => ({ ...c, mute: e.target.checked }))} /> Without sound</label>}
        </div>
        <div className="cvacts">
          {busy
            ? <button name="cv-stop" className="secondary" onClick={stop}>Stop</button>
            : <button name="cv-go" disabled={!waiting} onClick={go}>{waiting > 1 ? `Convert ${waiting} files` : 'Convert'}</button>}
          {done.length > 1 && <button name="cv-save-all" className="secondary" onClick={saveAll}>Save all ({done.length})</button>}
          <button className="secondary" name="cv-more" disabled={items.length >= FILES_MAX} onClick={() => input.current?.click()}>Add files</button>
          {disk.on && <button className="secondary" name="cv-disk" disabled={items.length >= FILES_MAX} onClick={() => void fromDisk()}><Icon d={S.disk} size={18} /> From the Disk</button>}
          {!busy && <button className="link" name="cv-clear" onClick={() => { put(() => []); setNote(null); }}>Clear</button>}
        </div>
      </>}
    {disk.on && !items.length && <button className="cvdoor" name="cv-disk" onClick={() => void fromDisk()}><Icon d={S.disk} size={26} /><span className="grow"><b>Choose from your Disk</b><span className="small muted">The new files can go back there too.</span></span></button>}
    {kept && <p className="small muted" role="status" data-cv-kept>{kept}</p>}
    {note && <p className="small error" role="alert" data-cv-note>{note}</p>}
    <p className="small muted cvsay">
      Files are converted on this device and go to no server. The place, the device and the time that a camera wrote into a file are left out of the new one.
      {heavy && !guest && <> For videos and sound the converter is loaded once ({mb(CORE.bytes)}); a long video takes a while, and longer on a phone.</>}
      {guest && <> Videos and sound are converted in GateCape, with a free account.</>}
    </p>
    <p className="small muted" data-cv-about>
      Videos and sound are converted by <a href="https://ffmpeg.org/" target="_blank" rel="noopener noreferrer">FFmpeg</a>, built for the browser by ffmpeg.wasm. It is free software under the GNU General Public License, version 2 or later, and comes with no warranty: <a href={`${FROM}${SOURCE_DIR}LICENSE.txt`} target="_blank" rel="noopener noreferrer">the licence</a>, <a href={`${FROM}${SOURCE_DIR}README.txt`} target="_blank" rel="noopener noreferrer">its source</a>.
    </p>
  </div>;
}

// ---------- text ----------
const TEXT_MAX = 2_000_000, FILE_IN_MAX = 8_000_000, SHOW_MAX = 200_000;
function Text({ choice, change, disk }: { choice: Choice; change: (f: (c: Choice) => Choice) => void; disk: DiskDoor }) {
  const [dir, setDir] = useState<'encode' | 'decode'>('encode');
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array<ArrayBuffer> } | null>(null);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [withSums, setWithSums] = useState(false);
  const here = useRef(true), input = useRef<HTMLInputElement>(null);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const c = codec(choice.codec);

  const got = useMemo((): { out: Out | null; err: string | null } => {
    const src = file && dir === 'encode' ? file.bytes : text;
    if (typeof src === 'string' && !src) return { out: null, err: null };
    try { return { out: dir === 'encode' ? { text: encode(c, src) } : decode(c, text), err: null }; }
    catch (e: any) { return { out: null, err: e instanceof Unreadable ? e.message : `This cannot be read as ${c.name}.` }; }
  }, [c, dir, text, file]);
  const token = useMemo(() => (file ? null : readToken(text)), [text, file]);
  const hashes = useMemo(() => (withSums && (file || text) ? sums(file ? file.bytes : text) : null), [withSums, text, file]);
  const out = got.out?.text ?? '';

  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => { setCopied(true); setTimeout(() => here.current && setCopied(false), 1500); }, () => setNote('The text could not be copied. Select it and copy it by hand.'));
  const open = async (f: File | undefined) => {
    if (!f) return;
    setNote(null);
    if (f.size > FILE_IN_MAX) { setNote(`"${f.name}" is larger than 8 MB, too much to show as text.`); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    // To decode, a file is read as the text it holds; to encode, its bytes are taken as they are.
    if (dir === 'decode') { const t = new TextDecoder().decode(bytes); if (t.length > TEXT_MAX) setNote('That file is too long.'); else { setFile(null); setText(t); } }
    else { setFile({ name: f.name, bytes }); setText(''); }
  };
  const turn = () => {
    // What came out goes in, the other way round: to see that it gives the first text back.
    if (got.out?.file) return;
    setFile(null); setText(out.slice(0, TEXT_MAX)); setDir(dir === 'encode' ? 'decode' : 'encode');
  };
  const outFile = (): [string, Uint8Array<ArrayBuffer> | Blob] => { const f = got.out?.file; return [f ? 'decoded.bin' : dir === 'encode' ? `${file?.name ?? 'text'}.${c.id}.txt` : 'decoded.txt', f ?? new Blob([out], { type: 'text/plain;charset=utf-8' })]; };
  const save = () => { const [name, data] = outFile(); void saveFile(name, data).catch(() => setNote('The file could not be saved.')); };
  const [kept, setKept] = useState<string | null>(null);
  const fromDisk = async () => { const f = (await disk.open({ maxBytes: FILE_IN_MAX })).files[0]; if (f) await open(new File([f.bytes], f.name, { type: f.type })); };
  const toDisk = async () => { const [name, data] = outFile(); setKept(null); setNote(null); const at = await disk.save(name, () => (data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' }))); if (at) setKept(`Saved on the Disk: ${at}`); };

  return <div className="cvtext">
    <div className="cvpick">
      <label className="grow"><span className="small muted">Way of writing</span>
        <select name="cv-codec" value={c.id} onChange={(e) => change((x) => ({ ...x, codec: e.target.value }))}>{CODECS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </label>
      <Pick name="cv-dir" label="Direction" value={dir} of={[['encode', 'Encode'], ['decode', 'Decode']]} set={(d) => { setDir(d); if (d === 'decode') setFile(null); }} />
    </div>
    <p className="small muted" data-codec-hint>{c.name}: {c.hint}.</p>

    <div className="cvbox">
      <div className="cvhead"><b>{dir === 'encode' ? 'Text' : c.name}</b>
        <input ref={input} type="file" name="cv-text-file" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        {(dir === 'decode' || c.bytes) && <button className="link" name="cv-open" onClick={() => input.current?.click()}>Open a file</button>}
        {disk.on && (dir === 'decode' || c.bytes) && <button className="link" name="cv-open-disk" onClick={() => void fromDisk()}>From the Disk</button>}
        {(text || file) && <button className="link" name="cv-empty" onClick={() => { setText(''); setFile(null); setNote(null); }}>Clear</button>}
      </div>
      {file && dir === 'encode'
        ? <p className="cvfile" data-text-file><Icon d={I.file} size={20} /> <span className="grow">{file.name}</span><span className="muted small">{sizeWords(file.bytes.length)}</span></p>
        : <textarea name="cv-in" aria-label={dir === 'encode' ? 'Text to encode' : `${c.name} to decode`} placeholder={dir === 'encode' ? 'Type or paste a text' : `Paste ${c.name} here`} spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} />}
    </div>

    <div className="cvmid"><button className="round" name="cv-turn" aria-label="Put the result on top and turn the direction" title="Use the result as the text" disabled={!out || !!got.out?.file} onClick={turn}><Icon d={S.swap} size={21} /></button></div>

    <div className="cvbox">
      <div className="cvhead"><b>{dir === 'encode' ? c.name : 'Text'}</b>
        {out && <button className="link" name="cv-copy" onClick={() => copy(out)}>{copied ? 'Copied' : 'Copy'}</button>}
        {out && <button className="link" name="cv-save-text" onClick={save}>{got.out?.file ? 'Save as a file' : 'Save'}</button>}
        {out && disk.on && <button className="link" name="cv-save-text-disk" onClick={() => void toDisk()}>To the Disk</button>}
      </div>
      <textarea name="cv-out" aria-label="Result" readOnly spellCheck={false} placeholder="The result appears here" value={out.length > SHOW_MAX ? out.slice(0, SHOW_MAX) : out} />
      {out.length > SHOW_MAX && <p className="small muted">Shown: the first {SHOW_MAX.toLocaleString('en')} of {out.length.toLocaleString('en')} signs. Copy and Save take all of them.</p>}
      {got.out?.file && <p className="small muted" data-not-text>This is no text but {sizeWords(got.out.file.length)} of other data, perhaps a picture or a key. It is shown as hex; Save as a file gives you the bytes.</p>}
      {got.err && !token && <p className="small error" role="alert" data-cv-err>{got.err}</p>}
    </div>
    {kept && <p className="small muted" role="status" data-cv-kept>{kept}</p>}
    {note && <p className="small error" role="alert">{note}</p>}

    {token && <section className="cvtoken" data-token aria-label="Token">
      <h3>This is a token (JWT)</h3>
      <Json name="Header" value={token.header} />
      <Json name="Payload" value={token.payload} />
      {token.times.map((t) => <p key={t.name} className="small"><span className="muted">{t.name}:</span> {t.at.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{t.name === 'Good until' && t.at.getTime() < Date.now() ? <b className="error"> (over)</b> : ''}</p>)}
      <p className="small muted">{token.signed ? 'Its signature is not checked here: that needs the key of whoever made it.' : 'It has no signature: anybody could have written it.'} A token is a key to an account, so do not paste one of yours into pages you do not trust.</p>
    </section>}

    <label className="cvcheck"><input type="checkbox" name="cv-sums" checked={withSums} onChange={(e) => setWithSums(e.target.checked)} /> Sums of the {file ? 'file' : 'text'} above (MD5, SHA)</label>
    {withSums && <div className="cvsums" data-sums>{hashes
      ? SUMS.map((s) => <p key={s}><span className="muted small">{s}</span><code data-sum={s}>{hashes[s]}</code><button className="round flat" aria-label={`Copy ${s}`} title="Copy" onClick={() => copy(hashes[s])}><Icon d={S.copy} size={18} /></button></p>)
      : <p className="small muted">Type a text or open a file first.</p>}
      {hashes && <p className="small muted">MD5 and SHA-1 are for comparing with old lists. They no longer protect anything.</p>}
    </div>}
    <p className="small muted cvsay">Worked out on this device. The text goes to no server and is not kept: closing the window forgets it.</p>
  </div>;
}

function Json({ name, value }: { name: string; value: unknown }): ReactNode {
  return <div className="cvjson"><span className="small muted">{name}</span><pre data-json={name}>{JSON.stringify(value, null, 2)}</pre></div>;
}
