// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import type { GalleryPhoto } from '../lib/gallery';
import { loadShared, openItem, type ShareAddress } from '../lib/shareLink';

export interface SharedAnswer { sealed: string; file: string; thumb: string }

/** The photo or video behind a link, on the page without an account and inside the messenger alike. */
export function SharedItem({ address, ask, onError }: { address: ShareAddress; ask: (id: string) => Promise<SharedAnswer>; onError?: (e: any) => boolean }) {
  const [photo, setPhoto] = useState<GalleryPhoto | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true, made = '';
    setPhoto(null); setUrl(null); setError('');
    (async () => {
      const a = await ask(address.id);
      const p = await openItem(address.key, a.sealed).catch(() => { throw new Error('This link is not complete. Ask for it again.'); });
      if (live) setPhoto(p);
      const b = await loadShared(p, 'file', a.file);
      if (live) setUrl((made = URL.createObjectURL(b)));
    })().catch((e) => { if (live && !onError?.(e)) setError(e.message); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [address.id, address.key]);
  return (
    <>
      <div className="postmedia">
        {error ? <p className="sharedmsg" data-sharederror>{error}</p>
          : url && photo ? (photo.file.mime.startsWith('video/') ? <video className="postimg" src={url} controls playsInline autoPlay loop /> : <img className="postimg" src={url} alt={photo.caption ?? ''} />)
            : <span className="spinner" />}
      </div>
      {photo?.caption && <div className="postfoot"><p className="postcaption">{photo.caption}</p></div>}
    </>
  );
}
