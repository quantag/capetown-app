// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { photoThumb } from '../lib/photo';
import { useEffect, useState } from 'react';
import { encryptAndUpload } from '../lib/attachments';
import { engine } from '../lib/engine';
import { I, Icon } from './icons';
import { PhotoEffects } from './PhotoEffects';

const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Preview of files dropped, pasted or picked, with an optional caption; each is encrypted and sent. */
export function SendFiles({ convId, files: picked, once: onceInit, onSent, onClose, onAdd }: { convId: string; files: File[]; once?: boolean; onSent?: () => void; onClose: () => void; onAdd: (f: File[]) => void }) {
  // A photo changed with masks or filters takes the place of the one that was picked.
  const [edited, setEdited] = useState<Map<File, File>>(new Map());
  const [fx, setFx] = useState<File | null>(null);
  const files = picked.map((f) => edited.get(f) ?? f);
  const origin = (f: File) => picked.find((p) => (edited.get(p) ?? p) === f) ?? f;
  const [once, setOnce] = useState(!!onceInit);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [urls, setUrls] = useState<Map<File, string>>(new Map());
  useEffect(() => {
    const m = new Map(files.filter((f) => f.type.startsWith('image/')).map((f) => [f, URL.createObjectURL(f)] as const));
    setUrls(m);
    return () => m.forEach((u) => URL.revokeObjectURL(u));
  }, [picked, edited]);

  const send = async () => {
    setError(null);
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        // A view-once file is deleted from the server when opened, or after 14 days if it never is.
        const ref = await encryptAndUpload(f, (p) => setBusy(`Sending ${files.length > 1 ? `${i + 1} of ${files.length} · ` : ''}${Math.round(p * 100)}%`), once ? Math.min(14 * 24 * 3600, engine.uploadTtl(convId) ?? Infinity) : engine.uploadTtl(convId), !once && !!engine.conversations.get(convId)?.saved);
        // A photo carries a small preview inside the encrypted message (not a view-once one: nothing of it may stay).
        if (!once && f.type.startsWith('image/')) { const t = await photoThumb(f).catch(() => undefined); if (t) ref.thumb = t; }
        await engine.sendFile(convId, ref, i === 0 ? caption.trim() || undefined : undefined, once);
      }
      onSent?.();
      onClose();
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };

  return (
    <>
    {fx && <PhotoEffects file={origin(fx)} onClose={() => setFx(null)} onDone={(nf) => { const o = origin(fx); setEdited((m) => new Map(m).set(o, nf)); setFx(null); }} />}
    <div className="backdrop" onClick={() => !busy && onClose()}>
      <div className="modal sendfiles" onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onAdd([...e.dataTransfer.files]); }}>
        <div className="row head">
          <b className="grow">Send {files.length === 1 ? (files[0].type.startsWith('image/') ? 'photo' : 'file') : `${files.length} files`}</b>
          <button className="round flat" onClick={onClose} disabled={!!busy} aria-label="Cancel"><Icon d={I.close} /></button>
        </div>
        <div className="filelist">
          {files.map((f, i) => (
            <div className="fileitem" key={i}>
              {urls.get(f) ? <img src={urls.get(f)} alt="" /> : <span className="fileicon"><Icon d={I.attach} /></span>}
              <div className="grow"><div className="name">{f.name || 'Pasted image'}</div><div className="muted small">{fmtSize(f.size)}</div></div>
              {/^image\/(jpeg|png|webp)$/.test(f.type) && !busy && <button className="round flat" name="photofx" title="Edit: draw, text, emoji, masks, filters" aria-label="Edit photo" onClick={() => setFx(f)}><Icon d={I.wand} /></button>}
            </div>
          ))}
        </div>
        <input placeholder="Add a caption…" value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!!busy} autoFocus
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } }} />
        <label className="oncetoggle">
          <input type="checkbox" className="tick" checked={once} onChange={(e) => setOnce(e.target.checked)} disabled={!!busy} />
          <span><b>View once</b><br /><span className="muted small">Can be opened one time, then it is erased.</span></span>
        </label>
        {error && <p className="error">{error}</p>}
        <button onClick={send} disabled={!!busy}>{busy ?? 'Send'}</button>
        <p className="muted small center">End-to-end encrypted before upload.</p>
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
