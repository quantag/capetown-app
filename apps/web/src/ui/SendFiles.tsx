// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { photoThumb } from '../lib/photo';
import { useEffect, useRef, useState } from 'react';
import { albumsFor, isMedia } from '../lib/album';
import { encryptAndUpload } from '../lib/attachments';
import { ApiError } from '../lib/api';
import { uuid } from '../lib/bytes';
import { engine, type FileRef } from '../lib/engine';
import { BIG_DAYS, fmtBytes, fmtDay } from '../lib/bigFile';
import { bigSetup, isBig, sendBig } from '../lib/bigJobs';
import { I, Icon } from './icons';
import { PhotoEffects } from './PhotoEffects';


/** The picture or video itself; a file, or a picture this browser can't show, as a card with its name. */
function Shown({ file, url }: { file: File; url?: string }) {
  const [bad, setBad] = useState(false);
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  if (url && !bad && file.type.startsWith('image/')) return <img src={url} alt={file.name} draggable={false} onError={() => setBad(true)} />;
  if (url && !bad) {
    return (
      <>
        <video ref={video} src={`${url}#t=0.001`} playsInline preload="metadata" onError={() => setBad(true)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={() => video.current?.pause()} />
        {!playing && <button className="sfplay" name="playvideo" aria-label="Play the video" onClick={() => video.current?.play().catch(() => {})}><Icon d={I.play} size={32} /></button>}
      </>
    );
  }
  return <div className="sfcard"><span className="fileicon"><Icon d={I.file} size={30} /></span><b className="name">{file.name}</b><span className="muted small">{fmtBytes(file.size)}</span></div>;
}

/**
 * What was dropped, pasted or picked, large, before it is sent: a strip with the numbers of the order below it when
 * there are several, then the caption with the round Send button. Photos and videos go out as albums (lib/album.ts).
 */
export function SendFiles({ convId, files: picked, once: onceInit, onSent, onClose, onAdd, onRemove }: { convId: string; files: File[]; once?: boolean; onSent?: () => void; onClose: () => void; onAdd: (f: File[]) => void; onRemove: (f: File) => void }) {
  // A photo changed with masks or filters takes the place of the one that was picked.
  const [edited, setEdited] = useState<Map<File, File>>(new Map());
  const [fx, setFx] = useState<File | null>(null);
  const files = picked.map((f) => edited.get(f) ?? f);
  const [at, setAt] = useState(0);
  const now = Math.min(at, picked.length - 1), file = files[now];
  const [once, setOnce] = useState(!!onceInit);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<{ n: number; p: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [urls, setUrls] = useState<Map<File, string>>(new Map());
  const made = useRef(new Map<File, string>());
  useEffect(() => {
    // One address for each picture for as long as the window is open, so nothing flickers when one is added.
    for (const f of files) if (isMedia(f.type) && !made.current.has(f)) made.current.set(f, URL.createObjectURL(f));
    setUrls(new Map(made.current));
  }, [picked, edited]);
  useEffect(() => () => { made.current.forEach((u) => URL.revokeObjectURL(u)); made.current.clear(); }, []);
  // Added ones are shown at once.
  const had = useRef(picked.length);
  useEffect(() => { if (picked.length > had.current) setAt(had.current); had.current = picked.length; }, [picked.length]);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [now, picked.length]);
  const more = useRef<HTMLInputElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  // Everything is uploaded first and then sent in one go, so an album arrives together. What is done stays done:
  // after an error, Send goes on where it stopped and nothing arrives twice.
  // Each file has its message id from the start: if the server took a message and only its answer was lost, the
  // second try carries the same id and the others ignore it.
  const uploaded = useRef(new Map<File, { ref: FileRef; id: string }>());
  const gone = useRef(new Set<File>());
  const albums = useRef<{ key: File[]; ids: (string | undefined)[] } | null>(null);
  // Handed to the server, perhaps without an answer: such a file may be in the chat already and must stay there.
  const tried = useRef(new Set<File>());
  const working = useRef(false), closed = useRef(false);
  const [locked, setLocked] = useState(false);
  /** Uploads that will not be sent any more leave the server again. */
  const forget = (stays: (f: File) => boolean) => {
    const ids: string[] = [];
    for (const [f, u] of uploaded.current) if (!tried.current.has(f) && !stays(f)) { ids.push(u.ref.id); uploaded.current.delete(f); }
    if (ids.length) engine.dropUploads(ids);
  };
  useEffect(() => { if (!working.current) forget((f) => files.includes(f)); }, [picked, edited]);
  useEffect(() => { closed.current = false; return () => { closed.current = true; if (!working.current) forget(() => false); }; }, []);
  const share = bigSetup(), large = files.filter(isBig), most = share?.max ?? Infinity;
  const stopped = large.some((f) => f.size > most) ? `Files can be up to ${fmtBytes(most)}.` : large.length && once ? 'A file this large cannot be view-once. Switch that off to send it.' : null;
  const send = async () => {
    if (busy || !files.length || stopped) return;
    setError(null);
    working.current = true;
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (uploaded.current.has(f) || isBig(f)) continue;
        setBusy({ n: i, p: 0 });
        // A view-once file is deleted from the server when opened, or after 14 days if it never is.
        const ref = await encryptAndUpload(f, (p) => setBusy({ n: i, p }), once ? Math.min(14 * 24 * 3600, engine.uploadTtl(convId) ?? Infinity) : engine.uploadTtl(convId), !once && !!engine.conversations.get(convId)?.saved, (id) => engine.dropUploads([id]));
        // A photo carries a small preview inside the encrypted message (not a view-once one: nothing of it may stay).
        if (!once && f.type.startsWith('image/')) { const t = await photoThumb(f).catch(() => undefined); if (t) ref.thumb = t; }
        uploaded.current.set(f, { ref, id: uuid() });
      }
      setBusy({ n: files.length - 1, p: 1 });
      if (!albums.current || albums.current.key.length !== files.length || albums.current.key.some((f, i) => f !== files[i])) albums.current = { key: files, ids: albumsFor(files.map((f) => ({ type: isBig(f) ? '' : f.type }))) };
      for (let i = 0; i < files.length; i++) {
        if (gone.current.has(files[i]) || isBig(files[i])) continue;
        const album = once ? undefined : albums.current.ids[i], { ref, id } = uploaded.current.get(files[i])!;
        const again = tried.current.has(files[i]);
        tried.current.add(files[i]);
        try {
          await engine.sendFile(convId, ref, i === 0 ? caption.trim() || undefined : undefined, once, { id, ...(album ? { album } : {}) });
        } catch (e) {
          // A clear refusal means it is not in the chat. Anything else leaves that open.
          if (!again && e instanceof ApiError && e.status < 500) tried.current.delete(files[i]);
          throw e;
        }
        gone.current.add(files[i]);
      }
      // The large ones go on by themselves in the chat, so that this window need not stay open for them.
      files.forEach((f, i) => { if (isBig(f)) sendBig(convId, f, i === 0 ? caption.trim() || undefined : undefined); });
      onSent?.();
      onClose();
    } catch (e: any) {
      if (closed.current) forget(() => false);
      setError(e.message);
      setLocked(tried.current.size > 0);
      setBusy(null);
    } finally { working.current = false; }
  };

  if (!file) return null;
  const media = files.every((f) => isMedia(f.type)), photos = files.every((f) => f.type.startsWith('image/')), videos = files.every((f) => f.type.startsWith('video/'));
  const what = photos ? 'photo' : videos ? 'video' : media ? 'item' : 'file';
  const done = busy ? Math.round(((busy.n + busy.p) / files.length) * 100) : 0;
  return (
    <>
    {fx && <PhotoEffects file={fx} onClose={() => setFx(null)} onDone={(nf) => { const o = fx; setEdited((m) => new Map(m).set(o, nf)); setFx(null); }} />}
    <div className="backdrop sendback" onClick={() => !busy && onClose()}>
      <div className="modal sendfiles" role="dialog" aria-modal="true" aria-label="Send" onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (!busy) onAdd([...e.dataTransfer.files]); }}>
        <div className="head">
          <button className="round" onClick={onClose} disabled={!!busy} aria-label="Cancel" title="Cancel"><Icon d={I.close} /></button>
          <b>{files.length === 1 ? `Send ${what}` : `${files.length} ${what}s`}</b>
          {/^image\/(jpeg|png|webp)$/.test(file.type) ? <button className="round" name="photofx" title="Edit: draw, text, emoji, masks, filters" aria-label="Edit photo" disabled={!!busy} onClick={() => setFx(picked[now])}><Icon d={I.wand} /></button> : <span className="round" aria-hidden="true" />}
        </div>
        <div className="sfstage" onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={(e) => {
          const s = swipe.current; swipe.current = null;
          if (!s || files.length < 2) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) setAt(Math.max(0, Math.min(files.length - 1, now + (dx < 0 ? 1 : -1))));
        }}>
          <Shown key={urls.get(file) ?? now} file={file} url={urls.get(file)} />
        </div>
        <div className="sfstrip" ref={strip}>
          {files.length > 1 && files.map((f, i) => (
            <div key={i} className={`sfthumb ${i === now ? 'on' : ''}`}>
              <button name={`pick-${i}`} aria-label={`Show ${i + 1} of ${files.length}`} aria-pressed={i === now} onClick={() => setAt(i)}>
                {urls.get(f) ? f.type.startsWith('image/') ? <img src={urls.get(f)} alt="" /> : <video src={`${urls.get(f)}#t=0.001`} muted playsInline preload="metadata" /> : <Icon d={I.file} size={22} />}
                <span className="sfnum">{i + 1}</span>
              </button>
              {i === now && !busy && <button className="sfdrop" name="dropfile" aria-label="Remove" title="Remove" onClick={() => { setAt(Math.max(0, i - 1)); onRemove(picked[i]); }}><Icon d={I.close} size={14} stroke={3} /></button>}
            </div>
          ))}
          <button className="sfadd" name="addfiles" aria-label="Add more" title="Add more" disabled={!!busy} onClick={() => more.current?.click()}><Icon d={I.plus} size={24} /></button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {stopped ? <p className="error" role="alert">{stopped}</p>
          : large.length > 0 && <p className="muted small sfnote" data-big>{files.length > 1 ? 'Large files go' : 'This file is large, so it goes'} through Share-IT ({new URL(share!.url).host}), encrypted on this device first. {large.length > 1 ? 'They' : 'It'} can be downloaded until {fmtDay(Date.now() + Math.min(BIG_DAYS * 86_400, engine.uploadTtl(convId) ?? Infinity) * 1000)}, or until you delete it for everyone on this device.</p>}
        {once && !busy && !stopped && <p className="muted small sfnote">{files.length > 1 ? 'Each can be opened one time, then it is erased.' : 'Can be opened one time, then it is erased.'}</p>}
        {busy && <p className="muted small sfnote" role="status">Sending{files.length > 1 ? ` ${busy.n + 1} of ${files.length}` : ''} · {done}%</p>}
        <div className="sfbar">
          <div className="sffield">
            <input name="caption" placeholder="Add a caption…" value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!!busy} autoFocus={matchMedia('(pointer: fine)').matches} enterKeyHint="send"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            <label className={`oncetoggle ${once ? 'on' : ''}`} title="View once">
              <input type="checkbox" aria-label="View once" checked={once} onChange={(e) => { setOnce(e.target.checked); forget(() => false); }} disabled={!!busy || locked} />
              <Icon d={I.once} size={24} />
            </label>
          </div>
          <button className="sfsend" name="sendfiles" title="Send" onClick={send} disabled={!!busy || !!stopped}>{busy ? <span className="spinner tiny" /> : <Icon d={I.send} size={22} />}<span className="srtext">Send</span></button>
        </div>
        <input ref={more} type="file" className="sfpick" hidden multiple accept={media ? 'image/*,video/*' : undefined} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onAdd(fs); }} />
      </div>
    </div>
    </>
  );
}

/** Files from a drop or paste. Pasted screenshots often have no name; give them one. */
export function filesFrom(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const out = [...dt.files];
  if (!out.length) {
    for (const it of dt.items ?? []) {
      const f = it.kind === 'file' ? it.getAsFile() : null;
      if (f) out.push(f);
    }
  }
  return out.map((f, i) => (f.name ? f : new File([f], `pasted-${Date.now()}${i ? `-${i}` : ''}.${(f.type.split('/')[1] || 'bin').replace('jpeg', 'jpg')}`, { type: f.type })));
}

/** True when a drop or paste carried only local file:// links (some Linux desktops) and no actual file. */
export function onlyLocalLinks(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const t = (dt.getData('text/uri-list') || dt.getData('text/plain') || '').trim();
  return !!t && t.split(/\s+/).every((x) => x.startsWith('file://'));
}
