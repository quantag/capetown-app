// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The shop of a business on its page and its card: the newest of what it has in the Market now. It is a window
// of its own, fetched when a business is shown, because it reads the Market's side (lib/market).
import './businessShop.css';
import { useEffect, useRef, useState } from 'react';
import { listingLink, loadShop, photoOf, priceText, type Listing } from '../lib/market/market';
import { I, Icon } from './icons';

const SHOWN = 6;

function Thumb({ l }: { l: Listing }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!l.photos) return;
    const stop = new AbortController();
    let got = '', live = true;
    photoOf(l, 0, true, stop.signal).then((u) => { if (live) { got = u; setUrl(u); } else if (u) URL.revokeObjectURL(u); }).catch(() => {});
    return () => { live = false; stop.abort(); if (got) URL.revokeObjectURL(got); };
  }, [l.id, l.photosAt, l.photos]);
  return <span className="bizshopthumb" aria-hidden="true">{url ? <img src={url} alt="" draggable={false} /> : <Icon d={I.photo} size={24} stroke={1.5} />}</span>;
}

/**
 * Shows nothing while it loads, and nothing for a business with no listings: a page without a shop looks as before.
 * `onOpen`: inside the messenger, a press opens the Market at the listing; without it the cards are plain links.
 */
export default function BusinessShop({ id, onOpen, onAll }: { id: string; onOpen?: (listing: string) => void; /** Inside the messenger: opens the Market at this shop. */ onAll?: () => void }) {
  const [got, setGot] = useState<{ count: number; listings: Listing[] } | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true; setGot(null);
    loadShop(id).then((r) => { if (here.current && r) setGot({ count: r.count, listings: r.listings.slice(0, SHOWN) }); }).catch(() => {});
    return () => { here.current = false; };
  }, [id]);
  if (!got?.listings.length) return null;
  return (
    <section className="bizshop" data-bizshop={id} aria-label="Shop">
      <h4>Shop <span className="muted small" data-bizshopcount>{got.count} in the Market</span></h4>
      <div className="bizshopgrid">
        {got.listings.map((l) => (
          <a key={l.id} className="bizshopcard" data-listing={l.id} href={listingLink(l.id)} onClick={onOpen ? (e) => { e.preventDefault(); onOpen(l.id); } : undefined}>
            <Thumb l={l} />
            <b>{priceText(l)}</b>
            <span className="bizshoptitle">{l.title}</span>
          </a>
        ))}
      </div>
      {got.count > got.listings.length && (onAll
        ? <button className="link small" name="bizshopall" onClick={onAll}>See all {got.count} in the Market</button>
        : <a className="small" data-bizshopall href={listingLink(got.listings[0].id)}>Open the newest and see all {got.count} from there</a>)}
    </section>
  );
}
