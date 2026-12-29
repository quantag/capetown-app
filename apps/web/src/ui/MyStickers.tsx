// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { fileOf, listStickers, loadSticker, onStickers, packsOf, type StickerInfo } from '../lib/stickers/store';
import { StickerPic } from './StickerPic';
import './stickers.css';

/** The person's own stickers at the top of the emoji panel of a chat, by packs. Fetched with the panel, not with the messenger. */
export default function MyStickers({ onPick }: { onPick: (sticker: File) => void }) {
  const [list, setList] = useState<StickerInfo[]>([]), [all, setAll] = useState(false);
  useEffect(() => { let on = true; const read = () => { listStickers().then((l) => { if (on) setList(l); }).catch((e) => console.warn(e)); }; read(); const off = onStickers(read); return () => { on = false; off(); }; }, []);
  if (!list.length) return null;
  // Many stickers would push the emoji out of sight: the newest first, the rest on demand.
  const packs = packsOf(all ? list : list.slice(0, 10));
  return <>
    {packs.map((p) => (
      <div key={p.name} className="emojisec stickersec stpick" data-pack={p.name}>
        <div className="sechead">{p.name}</div>
        <div className="tiles">{p.stickers.map((s) => <button key={s.id} type="button" className="stickertile" name="mysticker" aria-label="Sticker" onClick={() => { loadSticker(s.id).then((x) => { if (x) onPick(fileOf(x)); }).catch((e) => console.warn(e)); }}><StickerPic id={s.id} /></button>)}</div>
      </div>
    ))}
    {!all && list.length > 10 && <button type="button" className="link stall" name="allstickers" onClick={() => setAll(true)}>All {list.length} stickers</button>}
  </>;
}
