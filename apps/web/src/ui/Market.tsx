// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { needAccount } from '../lib/guest';
import { engine } from '../lib/host';
import {
  BODY_MAX, CATEGORIES, CURRENCIES, PHOTOS_MAX, PLACE_MAX, REPORT_REASONS, TITLE_MAX, categoryName, change, firstWords, isListingId, listingLink, loadListing, loadListings, loadShop, myListings,
  photoFrom, photoOf, priceOf, priceText, priceTyped, publish, remove, reportListing, sellerOf, setState, type Draft, type Kind, type Listing, type Mine, type NewPhoto, type Shop,
} from '../lib/market/market';
import { APP_URL } from '../lib/site';
import { Full } from './Full';
import { I, Icon } from './icons';
import { go, marketWanted, takeMarketId } from './profileBus';
import './market.css';

/**
 * The Market, a tool in Apps: things people sell, give away or look for. The list and every listing are open to
 * everybody, so this window is the same in three places:
 * - in the messenger, where one can also publish listings and write to a seller, which opens an ordinary chat;
 * - on the public tools page (`guest`), where those two ask for the sign-in;
 * - at the address of a listing for somebody who is not signed in (`visitor`), where they lead to the sign-in.
 * Opening a listing starts nothing: a seller hears of it only when somebody sends them a message.
 * A business has a shop here: its listings under its own name, published by its people ("Sell as" in the form).
 * Whoever writes about one of them writes to the business.
 */
const S = {
  tag: <><path d="M3.500 12.500V5a1.500 1.500 0 0 1 1.500-1.500h7.500l8 8a1.500 1.500 0 0 1 0 2.100l-6.900 6.900a1.500 1.500 0 0 1-2.100 0z" /><path d="M8 8h.01" /></>,
  pin: <><path d="M12 21.500c4.500-5 7-8.500 7-12a7 7 0 0 0-14 0c0 3.500 2.500 7 7 12z" /><circle cx="12" cy="9.500" r="2.500" /></>,
  link: <path d="M10 14a4.500 4.500 0 0 0 6.400 0l3-3a4.500 4.500 0 0 0-6.400-6.400l-1 1M14 10a4.500 4.500 0 0 0-6.400 0l-3 3a4.500 4.500 0 0 0 6.400 6.400l1-1" />,
};
const NEEDS_SELL = 'Publishing a listing works with a free GateCape account: people who are interested write to you in a chat there.';
const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
type From = 'list' | 'mine' | { shop: string };
type View = { at: 'list' } | { at: 'mine' } | { at: 'shop'; id: string } | { at: 'one'; id: string; from: From } | { at: 'form'; of: Mine | null };
/** The businesses I can publish for. On the public pages there is nobody, so there are none. */
const myShops = (): { id: string; name: string; role: 'owner' | 'admin' | 'staff' }[] => (Array.isArray(engine.myBusinesses) ? engine.myBusinesses.filter((b) => b.state === 'member' && !b.removed) : []);
const Logo = ({ src, size = 28 }: { src?: string; size?: number }) => (src ? <img className="mklogo" src={src} alt="" width={size} height={size} draggable={false} /> : null);
const BizMark = () => <span className="chip mkbiz" data-mk-business title="A business account. GateCape has not checked who runs it.">Business</span>;

export default function Market({ guest = false, visitor, start, onClose }: { guest?: boolean; /** Not signed in, at the Market's own address. */ visitor?: { onSignIn: () => void }; /** The listing to open at once. */ start?: string; onClose: () => void }) {
  const account = !guest && !visitor;
  const [view, setView] = useState<View>(() => { const id = start ?? (account ? marketWanted() : undefined); return id?.startsWith('shop:') ? { at: 'shop', id: id.slice(5) } : id && isListingId(id) ? { at: 'one', id, from: 'list' } : { at: 'list' }; });
  const [q, setQ] = useState(''), [asked, setAsked] = useState(''), [category, setCategory] = useState(''), [kind, setKind] = useState<Kind>('sell');
  const [list, setList] = useState<{ listings: Listing[]; next?: string } | null>(null);
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [said, setSaid] = useState<string | null>(null);
  const here = useRef(true), turn = useRef(0);
  useEffect(() => { here.current = true; takeMarketId(); return () => { here.current = false; }; }, []);

  const load = useCallback((more?: string) => {
    const n = ++turn.current;
    setBusy(true); setErr(null);
    loadListings({ q: asked, category: category || undefined, kind, before: more })
      .then((r) => { if (here.current && n === turn.current) setList((was) => (more && was ? { listings: [...was.listings, ...r.listings.filter((l) => !was.listings.some((o) => o.id === l.id))], next: r.next } : r)); })
      .catch((e) => { if (here.current && n === turn.current) setErr(e.message); })
      .finally(() => { if (here.current && n === turn.current) setBusy(false); });
  }, [asked, category, kind]);
  useEffect(() => { load(); }, [load]);
  // What is typed is asked for when the typing pauses.
  useEffect(() => { const t = setTimeout(() => setAsked(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const loadMine = useCallback(() => { myListings().then((m) => { if (here.current) setMine(m); }).catch((e) => { if (here.current) setErr(e.message); }); }, []);
  // Asked again whenever my list is opened: a listing may have ended or been taken down meanwhile.
  const atMine = view.at === 'mine';
  useEffect(() => { if (account) loadMine(); }, [account, loadMine, atMine]);

  /** Something that needs the account. False: the person is on their way to one, and nothing else should happen. */
  const signed = (what: string): boolean => {
    if (guest) { void needAccount(what); return false; }
    if (visitor) { visitor.onSignIn(); return false; }
    return true;
  };
  const sell = () => { if (signed(NEEDS_SELL)) { setErr(null); setView({ at: 'form', of: null }); } };
  const saved = (m: Mine, words: string) => { setMine((was) => [m, ...(was ?? []).filter((x) => x.id !== m.id)].sort((a, b) => b.at - a.at)); setSaid(words); load(); setView({ at: 'one', id: m.id, from: 'mine' }); };
  const back = () => { setErr(null); setSaid(null); setView(view.at === 'one' ? (typeof view.from === 'string' ? { at: view.from } : { at: 'shop', id: view.from.shop }) : view.at === 'form' && view.of ? { at: 'one', id: view.of.id, from: 'mine' } : view.at === 'form' ? { at: mine?.length ? 'mine' : 'list' } : { at: 'list' }); };
  const title = view.at === 'form' ? (view.of ? 'Change the listing' : 'New listing') : view.at === 'mine' ? 'My listings' : view.at === 'one' ? 'Listing' : view.at === 'shop' ? 'Shop' : 'Market';

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal market" role="dialog" aria-label="Market" data-market={view.at} onClick={(e) => e.stopPropagation()}>
        <header>
          {view.at !== 'list' && <button className="round flat" name="mk-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b>{title}</b>
          {view.at === 'list' && account && <button className="link" name="mk-mine" onClick={() => { setErr(null); setView({ at: 'mine' }); }}>My listings{mine?.length ? ` (${mine.length})` : ''}</button>}
          {(view.at === 'list' || view.at === 'mine') && <button name="mk-sell" className="mksell" onClick={sell}><Icon d={I.plus} size={18} /> Sell</button>}
          <Full app="market" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {said && <p className="mksaid small" role="status">{said}</p>}
          {view.at === 'list' && <>
            <div className="mkfind">
              <input type="search" name="mk-find" aria-label="Search the Market" placeholder="Search" autoComplete="off" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="mkkind" role="group" aria-label="Kind of listing">
                <button name="mk-kind-sell" aria-pressed={kind === 'sell'} onClick={() => setKind('sell')}>For sale</button>
                <button name="mk-kind-want" aria-pressed={kind === 'want'} onClick={() => setKind('want')}>Wanted</button>
              </div>
            </div>
            <nav className="mkcats" aria-label="Categories">
              <button name="mk-cat" data-cat="" aria-pressed={!category} onClick={() => setCategory('')}>All</button>
              {CATEGORIES.map((c) => <button key={c.id} name="mk-cat" data-cat={c.id} aria-pressed={category === c.id} onClick={() => setCategory(category === c.id ? '' : c.id)}>{c.name}</button>)}
            </nav>
            {err && <p className="error small" role="alert">{err} <button className="link" onClick={() => load()}>Try again</button></p>}
            {!list && !err && <div className="mkwait"><span className="spinner" /></div>}
            {list && !list.listings.length && !busy && (
              <div className="mknone" data-mk-none>
                <Icon d={S.tag} size={40} stroke={1.5} />
                <b>{asked || category ? 'Nothing found' : kind === 'want' ? 'Nobody is looking for anything yet' : 'Nothing for sale yet'}</b>
                <p className="muted small">{asked || category ? 'Try other words, or another category.' : kind === 'want' ? 'Say what you are looking for: sellers will write to you.' : 'Be the first: a listing takes a minute, and its link can be sent to anybody.'}</p>
                {!(asked || category) && <button name="mk-first" onClick={sell}>{kind === 'want' ? 'Say what you look for' : 'Sell something'}</button>}
              </div>
            )}
            {list && list.listings.length > 0 && <div className="mkgrid" aria-busy={busy}>{list.listings.map((l) => <Card key={l.id} l={l} onOpen={() => { setSaid(null); setView({ at: 'one', id: l.id, from: 'list' }); }} />)}</div>}
            {list?.next && <button className="secondary mkmore" name="mk-more" disabled={busy} onClick={() => load(list.next)}>{busy ? 'Loading…' : 'Show more'}</button>}
            <p className="small muted mknote">Listings are public: anybody can open them, also by a link. Buyer and seller agree in a chat between the two of them. GateCape takes no money and is no part of the deal, so look at a thing before you pay for it.</p>
          </>}
          {view.at === 'mine' && <>
            {err && <p className="error small" role="alert">{err}</p>}
            {!mine && !err && <div className="mkwait"><span className="spinner" /></div>}
            {mine && !mine.length && <div className="mknone" data-mk-none><Icon d={S.tag} size={40} stroke={1.5} /><b>You have no listings</b><p className="muted small">What you publish here is listed for 60 days and can be renewed.</p><button name="mk-first" onClick={sell}>Sell something</button></div>}
            {mine && mine.length > 0 && <div className="mkrows">{mine.map((m) => (
              <button key={m.id} className="mkrow" name="mk-own" data-listing={m.id} onClick={() => { setSaid(null); setView({ at: 'one', id: m.id, from: 'mine' }); }}>
                <Thumb l={m} />
                <span className="grow"><span className="rowtitle">{m.title}</span><span className="small muted">{priceText(m)} · {mark(m)}{m.business && <> · <span data-mk-ownshop>{m.business.name}</span></>}</span></span>
              </button>
            ))}</div>}
          </>}
          {view.at === 'shop' && <ShopView key={view.id} id={view.id} onOpen={(id) => { setSaid(null); setView({ at: 'one', id, from: { shop: view.id } }); }} />}
          {view.at === 'one' && <One key={view.id} id={view.id} own={mine?.find((m) => m.id === view.id)} account={account} guest={guest} signed={signed} onClose={onClose}
            onShop={(id) => { setSaid(null); setErr(null); setView({ at: 'shop', id }); }}
            onEdit={(m) => { setSaid(null); setView({ at: 'form', of: m }); }}
            onChanged={(m) => { setMine((was) => (was ?? []).map((x) => (x.id === m.id ? m : x))); load(); }}
            onGone={(id) => { setMine((was) => (was ?? []).filter((x) => x.id !== id)); load(); setSaid('The listing is deleted.'); setView({ at: 'mine' }); }} />}
          {view.at === 'form' && <Form of={view.of} onSaved={(m) => saved(m, view.of ? 'Saved.' : 'Published. Its link can be sent to anybody.')} />}
        </div>
      </div>
    </div>
  );
}

/** What has become of one of my listings, in a word or two. */
function mark(m: Mine): string {
  if (m.removed) return 'Taken down by a moderator';
  if (m.state === 'sold') return 'Sold';
  if (m.state === 'closed') return 'Not shown';
  return m.until < Date.now() ? 'Ended' : `Listed until ${new Date(m.until).toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

/** The small picture of a listing, fetched when it comes near the screen. */
function Thumb({ l, n = 0 }: { l: { id: string; photos: number; photosAt: number }; n?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (l.photos <= n) return;
    let live = true, got = '';
    const stop = new AbortController();
    const o = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      o.disconnect();
      void photoOf(l, n, true, stop.signal).then((u) => { if (live) setUrl((got = u)); else if (u) URL.revokeObjectURL(u); });
    }, { rootMargin: '300px' });
    o.observe(ref.current!);
    return () => { live = false; o.disconnect(); stop.abort(); if (got) URL.revokeObjectURL(got); };
  }, [l.id, l.photosAt, l.photos, n]);
  return <span ref={ref} className="mkthumb" aria-hidden="true">{url ? <img src={url} alt="" draggable={false} /> : <Icon d={l.photos > n ? I.photo : S.tag} size={28} stroke={1.5} />}</span>;
}

function Card({ l, onOpen }: { l: Listing; onOpen: () => void }) {
  return (
    <button className="mkcard" name="mk-open" data-listing={l.id} onClick={onOpen}>
      <Thumb l={l} />
      <b className="mkprice">{priceText(l)}</b>
      <span className="mktitle">{l.title}</span>
      {l.place && <span className="small muted mkplace">{l.place}</span>}
      {l.seller.business && <span className="small mkby" data-mk-by>{l.seller.name}</span>}
    </button>
  );
}

/** A photo in its full size. */
function Photo({ l, n }: { l: { id: string; photosAt: number; title: string }; n: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true, got = '';
    const stop = new AbortController();
    setUrl(null);
    void photoOf(l, n, false, stop.signal).then((u) => { if (live) setUrl((got = u)); else if (u) URL.revokeObjectURL(u); });
    return () => { live = false; stop.abort(); if (got) URL.revokeObjectURL(got); };
  }, [l.id, l.photosAt, n]);
  return url === null ? <span className="spinner" /> : url ? <img src={url} alt={`${l.title}, photo ${n + 1}`} draggable={false} /> : <Icon d={I.photo} size={40} stroke={1.5} />;
}

/** The shop of a business: its name and what it has in the list now. */
function ShopView({ id, onOpen }: { id: string; onOpen: (listing: string) => void }) {
  const [got, setGot] = useState<{ business: Shop; count: number; listings: Listing[]; next?: string } | null | undefined>();
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const here = useRef(true);
  const load = useCallback((more?: string) => {
    setBusy(true); setErr(null);
    loadShop(id, more).then((r) => { if (here.current) setGot((was) => (more && was && r ? { ...r, listings: [...was.listings, ...r.listings.filter((l) => !was.listings.some((o) => o.id === l.id))] } : r)); })
      .catch((e) => { if (here.current) setErr(e.message); }).finally(() => { if (here.current) setBusy(false); });
  }, [id]);
  useEffect(() => { here.current = true; load(); return () => { here.current = false; }; }, [load]);
  if (got === undefined) return err ? <p className="error small" role="alert">{err} <button className="link" onClick={() => load()}>Try again</button></p> : <div className="mkwait"><span className="spinner" /></div>;
  if (got === null) return <div className="mknone" data-mk-gone><Icon d={S.tag} size={40} stroke={1.5} /><b>This shop is not there any more</b></div>;
  const b = got.business;
  return (
    <section className="mkshop" data-mk-shop={b.id}>
      <div className="mkshophead">
        <Logo src={b.logo} size={48} />
        <span className="grow"><b>{b.name}</b> <BizMark /><br /><span className="small muted">{got.count === 1 ? '1 listing' : `${got.count} listings`} · <a href={`${APP_URL}/profiles/${b.username}`} target="_blank" rel="noopener noreferrer">@{b.username}</a></span></span>
      </div>
      {err && <p className="error small" role="alert">{err}</p>}
      {!got.listings.length && <div className="mknone" data-mk-none><Icon d={S.tag} size={40} stroke={1.5} /><b>Nothing in this shop right now</b></div>}
      {got.listings.length > 0 && <div className="mkgrid" aria-busy={busy}>{got.listings.map((l) => <Card key={l.id} l={{ ...l, seller: { ...l.seller, business: undefined } }} onOpen={() => onOpen(l.id)} />)}</div>}
      {got.next && <button className="secondary mkmore" name="mk-more" disabled={busy} onClick={() => load(got.next)}>{busy ? 'Loading…' : 'Show more'}</button>}
    </section>
  );
}

function One({ id, own, account, guest, signed, onClose, onShop, onEdit, onChanged, onGone }: {
  id: string; own?: Mine; account: boolean; guest: boolean; signed: (what: string) => boolean; onClose: () => void; onShop: (business: string) => void; onEdit: (m: Mine) => void; onChanged: (m: Mine) => void; onGone: (id: string) => void;
}) {
  const [got, setGot] = useState<Listing | null | undefined>();
  const [n, setN] = useState(0);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [copied, setCopied] = useState(false), [report, setReport] = useState(false);
  const here = useRef(true), from = useRef<number | null>(null);
  const load = useCallback(() => { setErr(null); loadListing(id).then((l) => { if (here.current) setGot(l); }).catch((e) => { if (here.current) setErr(e.message); }); }, [id]);
  useEffect(() => { here.current = true; load(); return () => { here.current = false; }; }, [load]);
  // My own listing is shown as I keep it, also when nobody else can see it (taken back, or taken down).
  const l: (Listing | (Mine & { seller?: undefined; ended?: boolean })) | null | undefined = own ? { ...own, ended: own.state === 'open' && own.until < Date.now() } : got;
  useEffect(() => { if (l && n >= l.photos) setN(0); }, [l?.photos]);

  const act = async (f: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await f(); } catch (e: any) { if (here.current) setErr(e.message); } finally { if (here.current) setBusy(false); } };
  const message = () => {
    if (!l || !signed('Writing to a seller works with a free GateCape account. The two of you talk in a chat that only you can read.')) return;
    void act(async () => {
      // A business's listing: the chat is with the business, and everybody in it reads it.
      const to = await sellerOf(l.id);
      let conv: string;
      if (to.business) conv = await engine.businessChat(to.business);
      else if (to.userId) { await engine.directory([to.userId]); conv = await engine.createConversation('direct', [to.userId]); }
      else throw new Error('This listing is not there any more.');
      onClose();
      go({ to: 'message', conv, text: firstWords(l) });
    });
  };
  const copy = () => { void navigator.clipboard?.writeText(listingLink(id)).then(() => { setCopied(true); setTimeout(() => { if (here.current) setCopied(false); }, 2500); }).catch(() => setErr(`The link is ${listingLink(id)}`)); };
  const step = (d: number) => { if (l && l.photos > 1) setN((n + d + l.photos) % l.photos); };

  if (l === undefined) return err ? <p className="error small" role="alert">{err} <button className="link" onClick={load}>Try again</button></p> : <div className="mkwait"><span className="spinner" /></div>;
  if (l === null) return <div className="mknone" data-mk-gone><Icon d={S.tag} size={40} stroke={1.5} /><b>This listing is not there any more</b><p className="muted small">It was sold or taken back, or the address is not right.</p></div>;
  const seen = !own || (!own.removed && own.state !== 'closed');
  return (
    <article className="mkone" data-listing={l.id} data-state={l.state}>
      {l.photos > 0 && (
        <div className="mkphotos">
          <div className="mkphoto" onPointerDown={(e) => { from.current = e.clientX; }} onPointerCancel={() => { from.current = null; }}
            onPointerUp={(e) => { const d = from.current === null ? 0 : e.clientX - from.current; from.current = null; if (Math.abs(d) > 45) step(d < 0 ? 1 : -1); }}>
            <Photo l={l} n={Math.min(n, l.photos - 1)} />
            {l.photos > 1 && <>
              <button className="round mkprev" aria-label="Previous photo" onClick={() => step(-1)}><Icon d={I.back} /></button>
              <button className="round mknext" aria-label="Next photo" onClick={() => step(1)}><Icon d={I.chevron} /></button>
              <span className="mkcount">{n + 1} / {l.photos}</span>
            </>}
          </div>
        </div>
      )}
      <div className="mkhead">
        <b className="mkbig" data-price>{priceText(l)}</b>
        {l.kind === 'want' && l.price !== null && l.price > 0 && <span className="chip">Wanted, up to this price</span>}
        {l.state === 'sold' && <span className="chip mksold" data-sold>Sold</span>}
        {l.ended && <span className="chip" data-ended>Ended</span>}
        {own?.state === 'closed' && <span className="chip">Not shown</span>}
      </div>
      <h2>{l.title}</h2>
      <p className="small muted mkfacts">{categoryName(l.category)}{l.place && <> · <Icon d={S.pin} size={14} /> {l.place}</>} · {day(l.at)}</p>
      {own?.removed && <p className="error small" role="alert">A moderator took this listing down ({(REPORT_REASONS.find((r) => r.id === own.removed)?.label ?? 'it broke the rules').toLowerCase()}). Nobody else sees it; you can delete it.</p>}
      {l.body && <p className="mkbody">{l.body}</p>}
      {own?.business && <p className="mkseller small" data-mk-ofshop><span className="muted">A listing of</span> <b>{own.business.name}</b> <BizMark /> <button className="link" name="mk-shop" onClick={() => onShop(own.business!.id)}>Its shop</button></p>}
      {!own && l.seller?.business && (
        <p className="mkseller mkbyshop small" data-mk-seller="business">
          <Logo src={l.seller.logo} />
          <span><span className="muted">{l.kind === 'want' ? 'Asked by' : 'Sold by'}</span> <b>{l.seller.name}</b> <BizMark /></span>
          {guest
            ? l.seller.username && <a href={`${APP_URL}/profiles/${l.seller.username}`} target="_blank" rel="noopener noreferrer">@{l.seller.username}</a>
            : <button className="link" name="mk-shop" onClick={() => onShop(l.seller!.business!)}>All its listings</button>}
        </p>
      )}
      {!own && l.seller && !l.seller.business && (
        <p className="mkseller small">
          <span className="muted">{l.kind === 'want' ? 'Asked by' : 'Offered by'}</span> <b>{l.seller.name || (l.seller.username ? `@${l.seller.username}` : 'a GateCape user')}</b>
          {l.seller.username && <> <a href={`${APP_URL}/profiles/${l.seller.username}`} target="_blank" rel="noopener noreferrer">{l.seller.name ? `@${l.seller.username}` : 'Profile'}</a></>}
        </p>
      )}
      {err && <p className="error small" role="alert">{err}</p>}
      <div className="mkacts">
        {!own && (guest
          ? <a className="gbtn mkgo" href={listingLink(l.id)} data-mk-message>{l.kind === 'want' ? 'Write to them in GateCape' : 'Write to the seller in GateCape'}</a>
          : <button name="mk-message" disabled={busy || l.state === 'sold'} onClick={message}>{busy ? 'Opening the chat…' : l.kind === 'want' ? 'Message' : 'Message the seller'}</button>)}
        {own && !own.removed && <>
          <button name="mk-edit" disabled={busy} onClick={() => onEdit(own)}><Icon d={I.edit} size={18} /> Change</button>
          {own.state === 'open' && !l.ended && <button className="secondary" name="mk-sold" disabled={busy} onClick={() => act(async () => onChanged(await setState(own.id, 'sold')))}>Mark as sold</button>}
          {own.state === 'open' && l.ended && <button className="secondary" name="mk-renew" disabled={busy} onClick={() => act(async () => onChanged(await setState(own.id, 'open')))}>List for 60 more days</button>}
          {own.state === 'open' && <button className="secondary" name="mk-hide" disabled={busy} onClick={() => act(async () => onChanged(await setState(own.id, 'closed')))}>Stop showing</button>}
          {own.state !== 'open' && <button className="secondary" name="mk-reopen" disabled={busy} onClick={() => act(async () => onChanged(await setState(own.id, 'open')))}>List again</button>}
        </>}
        {seen && <button className="secondary" name="mk-copy" onClick={copy}><Icon d={S.link} size={18} /> {copied ? 'Link copied' : 'Copy link'}</button>}
        {own && own.business?.role !== 'staff' && <button className="link danger" name="mk-delete" disabled={busy} onClick={() => { if (confirm(`Delete "${own.title}"? This cannot be undone.`)) void act(async () => { await remove(own.id); onGone(own.id); }); }}>Delete</button>}
        {!own && account && <button className="link" name="mk-report" onClick={() => setReport(true)}>Report</button>}
      </div>
      {seen && <p className="small muted mklink" data-mk-link>{listingLink(l.id)}</p>}
      {report && <Report id={l.id} onClose={() => setReport(false)} />}
    </article>
  );
}

function Report({ id, onClose }: { id: string; onClose: () => void }) {
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [err, setErr] = useState<string | null>(null);
  const send = () => { setBusy(true); setErr(null); reportListing(id, reason, note).then(() => setDone(true)).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal mkreport" role="dialog" aria-label="Report this listing" onClick={(e) => e.stopPropagation()}>
        <header><b>{done ? 'Report sent' : 'Report this listing'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {done ? <><p>Thank you. A moderator will look at it. The seller is not told who reported.</p><button name="mk-reportdone" onClick={onClose}>Done</button></> : <>
            <b>What is wrong?</b>
            {REPORT_REASONS.map((r) => <label key={r.id} className="checkrow"><input type="radio" name="mk-reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} /> <span>{r.label}</span></label>)}
            <textarea name="mk-note" placeholder="Add a note for the moderators (optional)" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="muted small">The moderators see the listing, the reason and your note. The seller is not told who reported.</p>
            <button name="mk-sendreport" disabled={!reason || busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button>
            {err && <p className="error small" role="alert">{err}</p>}
          </>}
        </div>
      </div>
    </div>
  );
}

type Shot = { key: string; photo: NewPhoto; url?: string };
function Form({ of, onSaved }: { of: Mine | null; onSaved: (m: Mine) => void }) {
  const [kind, setKind] = useState<Kind>(of?.kind ?? 'sell');
  const [title, setTitle] = useState(of?.title ?? ''), [body, setBody] = useState(of?.body ?? ''), [place, setPlace] = useState(of?.place ?? '');
  const [category, setCategory] = useState(of?.category ?? ''), [currency, setCurrency] = useState(of?.currency ?? 'EUR');
  const [price, setPrice] = useState(priceTyped(of?.price ?? null)), [free, setFree] = useState(of?.price === 0);
  const [shots, setShots] = useState<Shot[]>(() => Array.from({ length: of?.photos ?? 0 }, (_, n) => ({ key: `k${n}`, photo: { keep: n } })));
  const [busy, setBusy] = useState(false), [adding, setAdding] = useState(false), [err, setErr] = useState<string | null>(null);
  // Whom a new listing is published for: me, or a business I am in. It stays with whom it was published for.
  const shops = of ? [] : myShops();
  const [as, setAs] = useState('');
  const shop = of?.business ?? shops.find((b) => b.id === as);
  // In a business the price is its owner's and admins' to change.
  const fixed = of?.business?.role === 'staff';
  const here = useRef(true), made = useRef<string[]>([]), pick = useRef<HTMLInputElement>(null);
  useEffect(() => { here.current = true; return () => { here.current = false; made.current.forEach((u) => URL.revokeObjectURL(u)); }; }, []);

  const add = async (files: File[]) => {
    setErr(null); setAdding(true);
    try {
      for (const f of files.slice(0, PHOTOS_MAX - shots.length)) {
        const p = await photoFrom(f), url = URL.createObjectURL(p.thumb);
        made.current.push(url);
        if (here.current) setShots((s) => (s.length < PHOTOS_MAX ? [...s, { key: url, photo: p, url }] : s));
      }
    } catch (e: any) { if (here.current) setErr(e.message); } finally { if (here.current) setAdding(false); }
  };
  const cents = free ? 0 : priceOf(price);
  const ready = title.trim().length >= 3 && !!category && cents !== undefined && !busy && !adding;
  const save = () => {
    if (cents === undefined) return;
    const d: Draft = { kind, title, body, place, category, currency, price: cents, photos: shots.map((s) => s.photo), ...(!of && as ? { business: as } : {}) };
    setBusy(true); setErr(null);
    (of ? change(of.id, d) : publish(d)).then((m) => { if (here.current) onSaved(m); }).catch((e) => { if (here.current) { setErr(e.message); setBusy(false); } });
  };
  const field = (label: string, input: ReactNode, hint?: string) => <label className="mkfield"><span>{label}</span>{input}{hint && <span className="small muted">{hint}</span>}</label>;

  return (
    <form className="mkform" onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
      {shops.length > 0 && field('Sell as', <select name="mk-as" value={as} onChange={(e) => setAs(e.target.value)}><option value="">Myself</option>{shops.map((b) => <option key={b.id} value={b.id}>{b.name} (business)</option>)}</select>,
        as ? 'The listing shows the business as the seller, not you. Everybody in the business can change it.' : undefined)}
      {of?.business && <p className="small muted" data-mk-formshop>A listing of <b>{of.business.name}</b>.</p>}
      <div className="mkkind" role="group" aria-label="Kind of listing">
        <button type="button" name="mk-f-sell" aria-pressed={kind === 'sell'} onClick={() => setKind('sell')}>I sell or give away</button>
        <button type="button" name="mk-f-want" aria-pressed={kind === 'want'} onClick={() => setKind('want')}>I look for</button>
      </div>
      <div className="mkshots" aria-label="Photos">
        {shots.map((s, i) => (
          <span key={s.key} className="mkshot" data-shot={i}>
            {s.url ? <span className="mkthumb"><img src={s.url} alt="" /></span> : <Thumb l={of!} n={(s.photo as { keep: number }).keep} />}
            {i === 0 ? <i className="mkfirst">First</i> : <button type="button" className="mkmain" name="mk-shot-first" title="Show this photo first" onClick={() => setShots((all) => [s, ...all.filter((x) => x !== s)])}>Make first</button>}
            <button type="button" className="mkdrop" aria-label={`Take out photo ${i + 1}`} title="Take out" onClick={() => setShots((all) => all.filter((x) => x !== s))}><Icon d={I.close} size={14} stroke={2.4} /></button>
          </span>
        ))}
        {shots.length < PHOTOS_MAX && <button type="button" className="mkadd" name="mk-addphoto" disabled={adding} onClick={() => pick.current?.click()}>{adding ? <span className="spinner small" /> : <Icon d={I.camera} size={24} />}<span className="small">{shots.length ? 'Add' : 'Add photos'}</span></button>}
        <input ref={pick} type="file" name="mk-photos" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(f); }} />
      </div>
      <p className="small muted">Up to {PHOTOS_MAX} photos. Each is drawn anew before it is sent, so where and when it was taken stays with you.</p>
      {field(kind === 'want' ? 'What are you looking for?' : 'What is it?', <input name="mk-title" required minLength={3} maxLength={TITLE_MAX} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'want' ? 'A child seat for a bicycle' : 'Road bike, 54 cm frame'} />)}
      {field('Category', <select name="mk-category" required value={category} onChange={(e) => setCategory(e.target.value)}><option value="" disabled>Choose…</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>)}
      <div className="mkmoney">
        {field(kind === 'want' ? 'Up to (optional)' : 'Price', <input name="mk-price" inputMode="decimal" autoComplete="off" maxLength={13} disabled={free || fixed} value={free ? '' : price} onChange={(e) => setPrice(e.target.value)} placeholder={free ? 'Free' : 'Leave empty to agree on it'} aria-invalid={cents === undefined} />)}
        {field('Currency', <select name="mk-currency" disabled={free || fixed} value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>)}
      </div>
      {cents === undefined && <p className="error small" role="alert">Write the price as a number, such as 120 or 9.50.</p>}
      {fixed && <p className="small muted" data-mk-fixed>The owner or an admin of the business changes the price.</p>}
      {kind === 'sell' && !fixed && <label className="checkrow"><input type="checkbox" name="mk-free" checked={free} onChange={(e) => setFree(e.target.checked)} /> <span>I give it away for free</span></label>}
      {field('Where', <input name="mk-place" maxLength={PLACE_MAX} autoComplete="off" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Town or area" />, 'A town is enough. Do not write your home address here.')}
      {field('Description', <textarea name="mk-body" rows={6} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === 'want' ? 'What it should be like, and until when you need it.' : 'Its state, its age, what comes with it, how it can be collected or sent.'} />)}
      <p className="small muted mkpublic"><b>A listing is public.</b> Anybody can read it and see its photos, also without an account and by its link, and it is not encrypted. {shop ? <>Anybody who is signed in to GateCape can write to {shop.name} about it; everybody in the business reads that chat.</> : <>Anybody who is signed in to GateCape can write to you about it, in a chat; your email and phone number are not shown.</>} Do not offer what the law forbids to sell: a moderator takes such a listing down.</p>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="mk-publish" disabled={!ready}>{busy ? (of ? 'Saving…' : 'Publishing…') : of ? 'Save' : 'Publish'}</button>
    </form>
  );
}
