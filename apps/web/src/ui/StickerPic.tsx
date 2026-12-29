// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { fileOf, loadSticker } from '../lib/stickers/store';

/** The picture of one of the person's own stickers, by its id, or of one that was just made. */
export function StickerPic({ id, file, big }: { id?: string; file?: File; big?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | undefined, gone = false;
    const show = (f: Blob) => { if (!gone) setUrl((u = URL.createObjectURL(f))); };
    if (file) show(file); else if (id) loadSticker(id).then((s) => { if (s) show(fileOf(s)); }).catch((e) => console.warn(e));
    return () => { gone = true; if (u) URL.revokeObjectURL(u); };
  }, [id, file]);
  return <span className={`stpic ${big ? 'big' : ''}`}>{url && <img src={url} alt="Sticker" draggable={false} />}</span>;
}
