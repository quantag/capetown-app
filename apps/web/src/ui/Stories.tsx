// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PhotoEffects } from './PhotoEffects';
import { useEffect, useRef, useState, useMemo } from 'react';
import { engine, STORY_HOURS, STORY_MAX_BYTES, type Story } from '../lib/engine';
import { downloadAndDecrypt, encryptAndUpload } from '../lib/attachments';
import { Avatar } from './Avatar';
import { I, Icon } from './icons';

const PHOTO_MS = 6000;

function ago(at: number): string {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** Scales a photo down to at most 1600 px on the long side, as JPEG. */
async function preparePhoto(file: File): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('Could not read this image.');
  });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not encode the photo.'))), 'image/jpeg', 0.85));
  return new File([blob], 'story.jpg', { type: 'image/jpeg' });
}

/** The row of round avatars above the chat list. */
export function StoriesBar({ onView }: { onView: (owner: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const groups = engine.storyGroups();
  const me = engine.me!;
  const mine = groups.find((g) => g.owner === me.id);
  const others = groups.filter((g) => g.owner !== me.id);
  return (
    <div className="storybar">
      <div className="story-item">
        <button className={`story-ring ${mine ? 'seen' : 'none'}`} onClick={() => (mine ? onView(me.id) : input.current?.click())} aria-label={mine ? 'View my story' : 'Add a story'}>
          <Avatar name={me.name} src={engine.avatarOf(me.id)} size={56} />
        </button>
        <button className="story-add" onClick={() => input.current?.click()} aria-label="Add a story" title="Add a story"><Icon d={I.plus} size={14} stroke={3} /></button>
        <span className="story-name">My Story</span>
      </div>
      {others.map((g) => (
        <div className="story-item" key={g.owner}>
          <button className={`story-ring ${g.unseen ? 'unseen' : 'seen'}`} onClick={() => onView(g.owner)} aria-label={`Story from ${engine.nameOf(g.owner)}`}>
            <Avatar name={engine.nameOf(g.owner)} src={engine.avatarOf(g.owner)} size={56} />
          </button>
          <span className="story-name">{engine.nameOf(g.owner).split(/\s+/)[0]}</span>
        </div>
      ))}
      <input ref={input} type="file" accept="image/*,video/*" hidden onChange={(e) => { setPicked(e.target.files?.[0] ?? null); e.target.value = ''; }} />
      {picked && <StoryComposer file={picked} onClose={() => setPicked(null)} />}
    </div>
  );
}

/** Preview of a new story with a caption, then encrypt, upload and send the key to each contact. */
function StoryComposer({ file: picked, onClose }: { file: File; onClose: () => void }) {
  // A photo can be drawn on, written on and given a filter or mask first; the changed photo is what is shared.
  const [file, setFile] = useState(picked);
  const [fx, setFx] = useState(false);
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const video = file.type.startsWith('video/');
  const audience = engine.storyAudience().length;
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const share = async () => {
    setError(null);
    setBusy(0);
    try {
      if (!/^(image|video)\//.test(file.type)) throw new Error('Choose a photo or a video.');
      const f = video ? file : await preparePhoto(file);
      if (f.size > STORY_MAX_BYTES) throw new Error(`This video is too large for a story (limit ${STORY_MAX_BYTES / 1024 / 1024} MB).`);
      const ref = await encryptAndUpload(f, setBusy, (STORY_HOURS + 1) * 3600);
      await engine.postStory(ref, caption);
      onClose();
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };

  return (
    <div className="storyview composer-view">
      {fx && <PhotoEffects file={file} onClose={() => setFx(false)} onDone={(f) => { setFile(f); setFx(false); }} />}
      <div className="story-frame">
        <div className="story-top">
          <b>New Story</b>
          {!video && /^image\/(jpeg|png|webp)$/.test(picked.type) && busy === null && <button className="round flat" name="photofx" title="Edit: draw, text, emoji, masks, filters" aria-label="Edit photo" onClick={() => setFx(true)}><Icon d={I.wand} /></button>}
          <button className="round flat" onClick={onClose} aria-label="Cancel"><Icon d={I.close} /></button>
        </div>
        <div className="story-media">{video ? <video src={url} autoPlay muted loop playsInline /> : <img src={url} alt="" />}</div>
        <div className="story-bottom">
          {error && <p className="error">{error}</p>}
          <input placeholder="Add a caption…" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
          <button className="primary" disabled={busy !== null} onClick={share}>
            {busy !== null ? `Sharing… ${Math.round(busy * 100)}%` : `Share with ${audience} ${audience === 1 ? 'contact' : 'contacts'}`}
          </button>
          <p className="muted small">End-to-end encrypted. Disappears after {STORY_HOURS} hours.</p>
        </div>
      </div>
    </div>
  );
}

/** Full-screen viewer: progress bars, tap or arrow keys to move, hold to pause. */
export function StoryViewer({ owner, onClose, onOpenChat }: { owner: string; onClose: () => void; onOpenChat: (convId: string) => void }) {
  const [groups] = useState(() => engine.storyGroups());
  const [gi, setGi] = useState(() => Math.max(0, groups.findIndex((g) => g.owner === owner)));
  const [si, setSi] = useState(() => {
    const g = groups.find((x) => x.owner === owner);
    const first = g?.stories.findIndex((s) => !s.seen) ?? 0;
    return first > 0 ? first : 0;
  });
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [showSeen, setShowSeen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);

  const group = groups[gi];
  const story: Story | undefined = group?.stories[si] && (engine.stories.get(group.stories[si].id) ?? group.stories[si]);
  const mine = group?.owner === engine.me!.id;
  const isVideo = !!story?.file.mime.startsWith('video/');
  const stopped = paused || showSeen || reply.length > 0;

  const next = () => {
    if (!group) return onClose();
    if (si + 1 < group.stories.length) setSi(si + 1);
    else if (gi + 1 < groups.length) { setGi(gi + 1); setSi(0); }
    else onClose();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) { setGi(gi - 1); setSi(groups[gi - 1].stories.length - 1); }
    else setProgress(0);
  };

  // Load and decrypt the current story.
  useEffect(() => {
    if (!story) return onClose();
    let live = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);
    setProgress(0);
    downloadAndDecrypt(story.file, false)
      .then((blob) => {
        if (!live) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        engine.markStorySeen(story.id).catch(() => {});
      })
      .catch(() => live && setError('This story is no longer available.'));
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [story?.id]);

  // Photo timer; videos report their own progress.
  useEffect(() => {
    if (!url || isVideo || stopped) return;
    let last = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const dt = t - last;
      last = t;
      setProgress((p) => {
        const n = p + dt / PHOTO_MS;
        if (n >= 1) { setTimeout(next, 0); return 1; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [url, isVideo, stopped, gi, si]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (stopped) v.pause();
    else v.play().catch(() => {});
  }, [stopped, url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') onClose();
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!group || !story) return null;

  const down = () => {
    held.current = false;
    holdTimer.current = setTimeout(() => { held.current = true; setPaused(true); }, 220);
  };
  const up = (e: React.PointerEvent) => {
    clearTimeout(holdTimer.current);
    if (held.current) { setPaused(false); return; }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientX - r.left < r.width / 3) prev();
    else next();
  };

  const sendReply = async () => {
    const t = reply.trim();
    if (!t) return;
    try {
      const conv = await engine.replyToStory(story.id, t);
      setReply('');
      if (conv) { onClose(); onOpenChat(conv); }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const remove = async () => {
    if (!confirm('Delete this story? It disappears for everyone.')) return;
    await engine.deleteStory(story.id);
    if (group.stories.length <= 1) onClose();
    else next();
  };

  return (
    <div className="storyview" role="dialog" aria-label="Story">
      <div className="story-frame">
        <div className="story-bars">
          {group.stories.map((s, i) => (
            <span key={s.id}><i style={{ width: `${(i < si ? 1 : i > si ? 0 : progress) * 100}%` }} /></span>
          ))}
        </div>
        <div className="story-top">
          <Avatar name={engine.nameOf(group.owner)} src={engine.avatarOf(group.owner)} size={36} />
          <div className="grow">
            <b>{mine ? 'My Story' : engine.nameOf(group.owner)}</b>
            <span className="muted small">{ago(story.at)}</span>
          </div>
          {stopped && <span className="muted small"><Icon d={I.pause} size={16} /></span>}
          {mine && <button className="round flat" onClick={remove} aria-label="Delete story" title="Delete story"><Icon d={I.trash} /></button>}
          <button className="round flat" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button>
        </div>
        <div className="story-media" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { clearTimeout(holdTimer.current); setPaused(false); }} onContextMenu={(e) => e.preventDefault()}>
          {error ? <p className="muted">{error}</p> : !url ? <span className="spinner" /> : isVideo ? (
            <video ref={videoRef} src={url} autoPlay playsInline
              onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProgress(v.currentTime / v.duration); }}
              onEnded={next} />
          ) : <img src={url} alt="" draggable={false} />}
          {story.caption && <div className="story-caption">{story.caption}</div>}
        </div>
        <div className="story-bottom">
          {mine ? (
            <button className="seenbtn" onClick={() => setShowSeen(true)}>
              <Icon d={I.eye} size={20} /> {story.seenBy?.length ? `Seen by ${story.seenBy.length}` : 'No views yet'}
            </button>
          ) : (
            <form className="row" onSubmit={(e) => { e.preventDefault(); sendReply(); }}>
              <input placeholder="Reply…" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
              <button className="round" type="submit" aria-label="Send reply" disabled={!reply.trim()}><Icon d={I.send} /></button>
            </form>
          )}
        </div>
        {showSeen && (
          <div className="seenlist" onClick={() => setShowSeen(false)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <div className="row"><b className="grow">Seen by</b><button className="round flat" onClick={() => setShowSeen(false)} aria-label="Close"><Icon d={I.close} /></button></div>
              {!story.seenBy?.length && <p className="muted">Nobody has seen this story yet.</p>}
              {[...(story.seenBy ?? [])].sort((a, b) => b.at - a.at).map((v) => (
                <div className="row item" key={v.id}>
                  <Avatar name={engine.nameOf(v.id)} src={engine.avatarOf(v.id)} size={36} />
                  <span className="grow">{engine.nameOf(v.id)}</span>
                  <span className="muted small">{ago(v.at)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
