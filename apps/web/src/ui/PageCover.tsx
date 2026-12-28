// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import defaultCover from '../assets/profile/cover.jpg';
import { coverOf, COVER_H, COVER_W, removeCover, saveCover } from '../lib/page';

/** Where the middle of the shown part lies in the photo (0 to 1 each way) and how far it is zoomed in. */
interface Pick { img: ImageBitmap | HTMLImageElement; w: number; h: number; x: number; y: number; zoom: number }

async function opened(file: File): Promise<Pick> {
  let img: ImageBitmap | HTMLImageElement;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This picture cannot be opened.')); i.src = url; }); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 10_000); }
  }
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width, h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (w < 300 || h < 100) throw new Error('This picture is too small for a cover.');
  return { img, w, h, x: 0.5, y: 0.5, zoom: 1 };
}

/** The part of the photo that the cover shows, in the photo's own pixels. */
function part(p: Pick) {
  const sw = Math.min(p.w, p.h * (COVER_W / COVER_H)) / p.zoom, sh = sw * (COVER_H / COVER_W);
  const sx = Math.min(Math.max(p.x * p.w - sw / 2, 0), p.w - sw), sy = Math.min(Math.max(p.y * p.h - sh / 2, 0), p.h - sh);
  return { sx, sy, sw, sh };
}
function draw(c: HTMLCanvasElement, p: Pick) {
  const { sx, sy, sw, sh } = part(p);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(p.img, sx, sy, sw, sh, 0, 0, c.width, c.height);
}
/**
 * The cover as it is sent: only the chosen part, drawn anew. Nothing of the photo's file travels, so neither does
 * the place or time it was taken (the server takes such notes out once more).
 */
async function cut(p: Pick): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = COVER_W; c.height = COVER_H;
  draw(c, p);
  for (const q of [0.84, 0.74, 0.62, 0.5]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= 380 * 1024) return b;
  }
  throw new Error('This picture could not be made small enough.');
}

/** In My Profile: the cover of my page. My own photo, the part of it I pick, or the one everybody has. */
/** `store`: where the cover is kept when it is not my own page's (a business's page). */
export function PageCover({ username, cover, onCover, onError, store }: { username: string; cover?: number; onCover: (at: number | undefined) => void; onError: (m: string | null) => void; store?: { save: (jpeg: Blob) => Promise<number>; remove: () => Promise<unknown> } }) {
  const [mine, setMine] = useState('');
  const [pick, setPick] = useState<Pick | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!cover) { setMine(''); return; }
    let url = '', gone = false;
    coverOf(username, cover).then((u) => { if (gone) { if (u) URL.revokeObjectURL(u); } else { url = u; setMine(u); } }).catch(() => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [username, cover]);
  useEffect(() => { if (pick && canvas.current) draw(canvas.current, pick); }, [pick]);

  const choose = async (f: File | undefined) => {
    if (!f) return;
    onError(null);
    try { setPick(await opened(f)); } catch (e) { onError((e as Error).message); }
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !pick || !canvas.current) return;
    const { sw, sh } = part(pick), box = canvas.current.getBoundingClientRect();
    const dx = (e.clientX - drag.current.x) * sw / box.width, dy = (e.clientY - drag.current.y) * sh / box.height;
    drag.current = { x: e.clientX, y: e.clientY };
    // Kept inside the photo, so that the next pull starts from what is seen.
    const half = { x: sw / 2 / pick.w, y: sh / 2 / pick.h };
    setPick({ ...pick, x: Math.min(Math.max(pick.x - dx / pick.w, half.x), 1 - half.x), y: Math.min(Math.max(pick.y - dy / pick.h, half.y), 1 - half.y) });
  };
  const save = async () => {
    if (!pick) return;
    onError(null); setBusy(true);
    try { onCover(await (store?.save ?? saveCover)(await cut(pick))); setPick(null); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    onError(null); setBusy(true);
    try { await (store?.remove ?? removeCover)(); onCover(undefined); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="pagecover" data-cover={pick ? 'picking' : cover ? 'own' : 'default'}>
      {pick
        ? <canvas ref={canvas} width={900} height={300} aria-label="The part of the photo that is shown. Drag to move it."
            onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
        : <img src={cover && mine ? mine : defaultCover} alt="" />}
      {pick ? (
        <>
          <span className="muted small">Drag the picture to choose the part that is shown.</span>
          <label className="coverzoom"><span>Zoom</span><input type="range" name="coverzoom" min={1} max={4} step={0.01} value={pick.zoom} onChange={(e) => setPick({ ...pick, zoom: Number(e.target.value) })} /></label>
          <div className="coverbuttons">
            <button type="button" className="primary" name="coversave" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Use as cover'}</button>
            <button type="button" name="covercancel" disabled={busy} onClick={() => setPick(null)}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="coverbuttons">
          <button type="button" name="coverchoose" disabled={busy} onClick={() => file.current?.click()}>{cover ? 'Change photo' : 'Choose your own photo'}</button>
          {cover ? <button type="button" name="coverremove" disabled={busy} onClick={remove}>Remove</button> : null}
        </div>
      )}
      <input ref={file} type="file" name="coverfile" accept="image/jpeg,image/png,image/webp,image/heic,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void choose(f); }} />
    </div>
  );
}
