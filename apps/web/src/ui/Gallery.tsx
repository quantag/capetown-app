// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { engine, type FileRef } from '../lib/engine';
import { downloadAndDecrypt } from '../lib/attachments';
import { CAPTION_MAX, GALLERY_BATCH, GALLERY_CACHE, PRIVATE_FOR_CONTACTS, isVideoItem, type GalleryPhoto } from '../lib/gallery';
import { reasonLabel } from '../lib/moderation';
import { profilePhoto } from '../lib/photo';
import { isVideo, profileVideo } from '../lib/video';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { PublicMark } from './Channels';
import { ShareLinks } from './ShareLinks';
import { PhotoEffects } from './PhotoEffects';
import { closeProfile, openReport } from './profileBus';
import { I, Icon } from './icons';

/** How many photos a profile shows before "Show all". */
const FIRST = 9;

type Part = 'public' | 'private';

/**
 * The photos and videos on a profile as a grid of squares. My own has two parts: Public, for everybody who can
 * open my profile, and Private, for me alone. Other people see only what is public, and nothing if there is nothing.
 */
export function Gallery({ userId }: { userId: string }) {
  useEngine();
  const mine = userId === engine.me!.id;
  const canPublic = !!engine.config.publicGallery;
  const [part, setPart] = useState<Part>('private');
  const shownPart: Part = mine ? (canPublic ? part : 'private') : PRIVATE_FOR_CONTACTS && engine.galleryVersion(userId) !== undefined && part === 'private' ? 'private' : 'public';
  const version = shownPart === 'public' ? (mine ? engine.publicTick : 0) : engine.galleryVersion(userId);
  const [list, setList] = useState<GalleryPhoto[]>([]);
  const [removed, setRemoved] = useState<{ id: string; reason: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { setList([]); setRemoved([]); setAll(false); setOpen(null); }, [userId, shownPart]);
  useEffect(() => {
    let live = true;
    setFailed(false);
    if (version === undefined) { setList([]); return; }
    (shownPart === 'public' ? engine.loadPublicGallery(userId) : engine.loadGallery(userId).then((l) => ({ list: l, removed: [] })))
      .then((x) => { if (live) { setList(x.list); setRemoved(x.removed); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [userId, shownPart, version]);

  if (!mine && !list.length) return null;
  const shown = all ? list : list.slice(0, FIRST);
  return (
    <section className="gallery" data-gallery={list.length} data-part={shownPart}>
      <h5 className="grouptitle">Gallery{list.length > 0 && <span className="gallerycount">{list.length}</span>}{!mine && shownPart === 'public' && <PublicMark />}</h5>
      {mine && canPublic && (
        <div className="galleryparts" role="tablist">
          {(['public', 'private'] as const).map((p) => (
            <button key={p} role="tab" name={`part-${p}`} aria-selected={shownPart === p} onClick={() => setPart(p)}><Icon d={p === 'public' ? I.globe : I.lock} size={16} /> {p === 'public' ? 'Public' : 'Private'}</button>
          ))}
        </div>
      )}
      {mine && (
        <button className="galleryadd" name="addphotos" onClick={() => input.current?.click()}><Icon d={I.plus} size={18} /> Add Photos or Videos</button>
      )}
      {failed && <p className="groupnote">The gallery could not be loaded right now.</p>}
      {mine && removed.map((x) => (
        <p key={x.id} className="groupnote" data-removed={x.id}>A moderator removed one of your public photos or videos: {reasonLabel(x.reason)}. If you think this is a mistake, write to support (Settings, Help). <button className="link" onClick={() => engine.deletePublicPhoto(x.id).catch(console.error)}>OK</button></p>
      ))}
      {shown.length > 0 && (
        <div className="mediagrid">
          {shown.map((p, i) => <Square key={p.id} photo={p} label={p.caption || `${isVideoItem(p) ? 'Video' : 'Photo'} ${i + 1}`} onOpen={() => setOpen(p.id)} />)}
        </div>
      )}
      {!all && list.length > FIRST && <button className="link galleryall" name="allphotos" onClick={() => setAll(true)}>Show all {list.length}</button>}
      {mine && <p className="groupnote">{shownPart === 'public' ? publicNote() : 'Only you see these, on all your devices. End-to-end encrypted.'}</p>}
      {mine && <input ref={input} type="file" name="galleryfiles" accept="image/*,video/*" multiple hidden onChange={(e) => { setPicked([...(e.target.files ?? [])]); e.target.value = ''; }} />}
      {picked.length > 0 && <Composer files={picked} part={shownPart} onClose={() => setPicked([])} />}
      {open && <Post owner={userId} part={shownPart} list={list} id={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Who sees my public part right now, and that it is not end-to-end encrypted. */
const publicNote = () => {
  const me = engine.me!;
  return `${me.public && me.username ? `${engine.config.publicProfiles ? 'Everybody can see these on your profile, also without a GateCape account.' : 'Everybody in GateCape can see these on your profile.'}` : 'Your profile is private, so these are seen by anyone who has a chat or a group with you, also a chat you have not answered.'} Somebody you blocked may still see them. They are not end-to-end encrypted: GateCape's server can read them, and a moderator can remove what is reported.`;
};

/** The decrypted picture of a file as an address for <img>, loaded only once `wanted`. */
function usePicture(file: FileRef, wanted = true): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ id: string; url: string | null; failed: boolean }>({ id: file.id, url: null, failed: false });
  useEffect(() => {
    if (!wanted) return;
    let live = true, url = '';
    downloadAndDecrypt(file, GALLERY_CACHE)
      .then((b) => { if (live) setState({ id: file.id, url: (url = URL.createObjectURL(b)), failed: false }); })
      .catch(() => live && setState({ id: file.id, url: null, failed: true }));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [file.id, wanted]);
  return state.id === file.id ? state : { url: null, failed: false };
}

function Square({ photo, label, onOpen }: { photo: GalleryPhoto; label: string; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); o.disconnect(); } }, { rootMargin: '300px' });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  const { url, failed } = usePicture(photo.thumb, near);
  return (
    <button ref={ref} className="thumb" onClick={onOpen} aria-label={label}>
      {url ? <img src={url} alt="" /> : failed ? <Icon d={I.photo} /> : null}
      {isVideoItem(photo) && <span className="thumbdur"><Icon d={I.play} size={12} />{photo.dur ? `${Math.floor(photo.dur / 60)}:${String(Math.round(photo.dur % 60)).padStart(2, '0')}` : ''}</span>}
    </button>
  );
}

/** One photo or video, full screen: who and when on top, the caption below, swipe or arrows for the next one. */
function Post({ owner, part, list, id, onMove, onClose }: { owner: string; part: Part; list: GalleryPhoto[]; id: string; onMove: (id: string) => void; onClose: () => void }) {
  const at = list.findIndex((p) => p.id === id);
  const photo = list[at];
  const mine = owner === engine.me!.id;
  const [edit, setEdit] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = useRef<number | null>(null);
  const go = (n: number) => { const p = list[at + n]; if (p && edit === null && !busy && !share) { setError(null); onMove(p.id); } };

  useEffect(() => { if (!photo) onClose(); }, [photo]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!photo) return null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const what = isVideoItem(photo) ? 'video' : 'photo';
  const leave = (fn: () => Promise<unknown>) => {
    const next = list[at + 1] ?? list[at - 1];
    run(async () => { await fn(); next ? onMove(next.id) : onClose(); });
  };
  const remove = () => {
    if (!confirm(`Delete this ${what}?${part === 'public' ? ' It disappears from your profile for everyone.' : ' Links to it stop working.'}`)) return;
    leave(() => (part === 'public' ? engine.deletePublicPhoto(photo.id) : engine.deleteGalleryPhoto(photo.id)));
  };
  const move = () => {
    if (part === 'private' && !confirm(`Make this ${what} public? ${publicNote()} Links to it stop working.`)) return;
    if (part === 'public' && !confirm(`Make this ${what} private? Only you will see it. Somebody may already have saved it.`)) return;
    leave(() => engine.moveGalleryPhoto(photo, part === 'public' ? 'private' : 'public'));
  };

  return (
    <div className="backdrop postview" role="dialog" aria-label="Photo" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget && edit === null) onClose(); }}>
      {share && <ShareLinks photo={photo} onClose={() => setShare(false)} />}
      <div className="post">
        <div className="posthead">
          <Avatar name={mine ? engine.me!.name : engine.nameOf(owner)} src={engine.avatarOf(owner)} size={36} />
          <div className="grow"><b>{mine ? engine.me!.name : engine.nameOf(owner)}</b><span>{new Date(photo.at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
          {busy && <span className="spinner" />}
          {mine && part === 'private' && engine.config.galleryShares && <button className="round flat" name="sharephoto" disabled={busy} onClick={() => setShare(true)} aria-label="Share" title="Share"><Icon d={I.shareOut} /></button>}
          {mine && engine.config.publicGallery && <button className="round flat" name="movephoto" disabled={busy} onClick={move} aria-label={part === 'public' ? 'Make private' : 'Make public'} title={part === 'public' ? 'Make private' : 'Make public'}><Icon d={part === 'public' ? I.lock : I.globe} /></button>}
          {!mine && part === 'public' && engine.config.reports && <button className="round flat" name="reportphoto" onClick={() => { closeProfile(); openReport(owner, undefined, photo.id); }} aria-label="Report" title="Report"><Icon d={I.flag} /></button>}
          {mine && edit === null && <button className="round flat" name="editcaption" disabled={busy} onClick={() => setEdit(photo.caption ?? '')} aria-label="Edit caption" title="Edit caption"><Icon d={I.edit} /></button>}
          {mine && <button className="round flat" name="deletephoto" disabled={busy} onClick={remove} aria-label="Delete" title="Delete"><Icon d={I.trash} /></button>}
          <button className="round flat" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button>
        </div>
        <div className="postmedia" onPointerDown={(e) => { from.current = e.clientX; }} onPointerCancel={() => { from.current = null; }}
          onPointerUp={(e) => { const d = from.current === null ? 0 : e.clientX - from.current; from.current = null; if (Math.abs(d) > 45) go(d < 0 ? 1 : -1); }}>
          <GalleryMedia key={photo.id} photo={photo} />
          {at > 0 && <button className="round postprev" onClick={() => go(-1)} aria-label="Previous photo"><Icon d={I.back} /></button>}
          {at < list.length - 1 && <button className="round postnext" onClick={() => go(1)} aria-label="Next photo"><Icon d={I.chevron} /></button>}
        </div>
        <div className="postfoot">
          {error && <p className="error">{error}</p>}
          {edit !== null ? (
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { await (part === 'public' ? engine.setPublicCaption(photo.id, edit) : engine.setGalleryCaption(photo.id, edit)); setEdit(null); }); }}>
              <textarea name="caption" rows={2} autoFocus maxLength={CAPTION_MAX} value={edit} onChange={(e) => setEdit(e.target.value)} placeholder="Write a caption…" />
              <div className="row"><button type="button" className="secondary" disabled={busy} onClick={() => setEdit(null)}>Cancel</button><button disabled={busy}>Save</button></div>
            </form>
          ) : photo.caption ? <p className="postcaption">{photo.caption}</p> : null}
          <span className="postcount">{at + 1} of {list.length}</span>
        </div>
      </div>
    </div>
  );
}

/** The small square stands in, blurred, until the photo itself is there. */
export function GalleryMedia({ photo }: { photo: GalleryPhoto }) {
  const small = usePicture(photo.thumb), full = usePicture(photo.file);
  if (full.url && isVideoItem(photo)) return <video className="postimg" src={full.url} controls playsInline autoPlay loop />;
  if (full.url) return <img className="postimg" src={full.url} alt={photo.caption ?? ''} draggable={false} />;
  if (full.failed) return <p className="muted">This could not be loaded.</p>;
  return <>{small.url && <img className="postwait" src={small.url} alt="" draggable={false} />}<span className="spinner" /></>;
}

/** New photos before they go up: look at each one, write a caption, draw on it, leave one out. */
function Composer({ files, part, onClose }: { files: File[]; part: Part; onClose: () => void }) {
  const [items, setItems] = useState(() => files.slice(0, GALLERY_BATCH).map((file, i) => ({ key: i, file, url: URL.createObjectURL(file), caption: '' })));
  const [cur, setCur] = useState(0);
  const [fx, setFx] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(files.length > GALLERY_BATCH ? `Only the first ${GALLERY_BATCH} were taken.` : null);
  const urls = useRef<string[]>([]);
  urls.current.push(...items.map((x) => x.url).filter((u) => !urls.current.includes(u)));
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const it = items[cur];
  const patch = (p: Partial<typeof it>) => setItems(items.map((x, i) => (i === cur ? { ...x, ...p } : x)));

  const close = () => {
    if (busy !== null) return;
    if (items.some((x) => x.caption.trim()) && !confirm('Discard these?')) return;
    onClose();
  };
  const share = async () => {
    setError(null);
    setBusy(0);
    try {
      const ready = [];
      for (const x of items) {
        try { ready.push({ ...(await (isVideo(x.file) ? profileVideo(x.file) : profilePhoto(x.file))), caption: x.caption }); } catch (e) { setCur(items.indexOf(x)); throw e; }
      }
      await (part === 'public' ? engine.addPublicPhotos(ready, setBusy) : engine.addGalleryPhotos(ready, setBusy));
      onClose();
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };

  return (
    <div className="backdrop postview" role="dialog" aria-label="New photos" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}>
      {fx && <PhotoEffects file={it.file} onClose={() => setFx(false)} onDone={(f) => { patch({ file: f, url: URL.createObjectURL(f) }); setFx(false); }} />}
      <div className="post">
        <div className="posthead">
          <div className="grow"><b>{items.length > 1 ? `${items.length} new` : isVideo(it.file) ? 'New Video' : 'New Photo'}</b><span>{part === 'public' ? <PublicMark /> : 'Private'}</span></div>
          {busy === null && /^image\/(jpeg|png|webp)$/.test(it.file.type) && <button className="round flat" name="photofx" title="Edit: draw, text, emoji, masks, filters" aria-label="Edit photo" onClick={() => setFx(true)}><Icon d={I.wand} /></button>}
          {busy === null && items.length > 1 && <button className="round flat" title="Leave this one out" aria-label="Leave this one out" onClick={() => { setItems(items.filter((_, i) => i !== cur)); setCur(Math.max(0, cur - 1)); }}><Icon d={I.trash} /></button>}
          <button className="round flat" onClick={close} disabled={busy !== null} aria-label="Cancel"><Icon d={I.close} /></button>
        </div>
        <div className="postmedia">{isVideo(it.file) ? <video key={it.key} className="postimg" src={it.url} controls playsInline muted autoPlay loop /> : <img className="postimg" src={it.url} alt="" draggable={false} />}</div>
        {items.length > 1 && (
          <div className="poststrip">
            {items.map((x, i) => <button key={x.key} className={`thumb ${i === cur ? 'on' : ''}`} onClick={() => setCur(i)} aria-label={`Photo ${i + 1}`}>{isVideo(x.file) ? <video src={x.url} muted playsInline preload="metadata" /> : <img src={x.url} alt="" />}</button>)}
          </div>
        )}
        <div className="postfoot">
          {error && <p className="error">{error}</p>}
          <textarea name="caption" rows={2} maxLength={CAPTION_MAX} value={it.caption} disabled={busy !== null} onChange={(e) => patch({ caption: e.target.value })} placeholder="Write a caption…" />
          <button className="primary" name="sharephotos" disabled={busy !== null} onClick={share}>{busy !== null ? `Adding… ${Math.round(busy * 100)}%` : part === 'public' ? 'Add to Public' : 'Add to Private'}</button>
          <span className="postcount">{part === 'public' ? publicNote() : 'Only you see it. End-to-end encrypted.'} The place where it was taken is removed.</span>
        </div>
      </div>
    </div>
  );
}
