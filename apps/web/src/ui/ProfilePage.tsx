// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import coverUrl from '../assets/profile/cover.jpg';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { GalleryPhoto } from '../lib/gallery';
import { loadPublicProfile, type PublicPhoto, type PublicProfile } from '../lib/profileLink';
import { coverOf, playName, SITES, wantChat } from '../lib/page';
import { loadShared } from '../lib/shareLink';
import { INFO_URL } from '../lib/site';
import { birthWords, isBirth } from '../lib/birth';
import { CoinCount } from './Coins';
import { Avatar } from './Avatar';
import { BusinessInfo, BusinessMark } from './BusinessInfo';
import { I, Icon } from './icons';

const FIRST = 12;
const isVideo = (p: GalleryPhoto) => p.file.mime.startsWith('video/');
/** The addresses of the files work for 15 minutes; after ten new ones are asked for. */
const FRESH_MS = 10 * 60_000;

/**
 * A public profile at /profiles/<username> for somebody who is not signed in: what its owner made public, and the way
 * into GateCape. A signed-in person gets the profile card in the messenger instead (ui/Main.tsx).
 */
// A business's shop reads the Market's side: fetched only when a business's page is shown.
const BusinessShop = lazy(() => import('./BusinessShop'));

export function ProfilePage({ username, onSignIn }: { username: string; onSignIn: () => void }) {
  const [p, setP] = useState<PublicProfile | null | undefined>();
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState<'all' | 'photos' | 'videos'>('all');
  const got = useRef(0);
  // Their own cover, when they set one; until it is here, and without one, the cover everybody has.
  const [own, setOwn] = useState('');
  const coverAt = p?.cover;
  useEffect(() => {
    if (!coverAt) { setOwn(''); return; }
    let url = '', gone = false;
    coverOf(username, coverAt).then((u) => { if (gone) { if (u) URL.revokeObjectURL(u); } else { url = u; setOwn(u); } }).catch(() => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [username, coverAt]);
  const load = async () => { const x = await loadPublicProfile(username); got.current = Date.now(); setP(x); return x; };
  const start = () => { setError(''); load().catch((e) => setError(e.message)); };
  useEffect(start, [username]);
  useEffect(() => {
    // Profiles are for whoever has the address; search engines are asked to leave them out.
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex';
    document.head.append(m);
    return () => m.remove();
  }, []);
  useEffect(() => {
    if (!p) return;
    const was = document.title;
    document.title = `${p.name ? `${p.name} (@${p.username})` : `@${p.username}`} on GateCape`;
    return () => { document.title = was; };
  }, [p?.name, p?.username]);
  /** One file of a photo, with an address that still works. */
  const file = async (photo: PublicPhoto, which: 'file' | 'thumb') => {
    const now = Date.now() - got.current < FRESH_MS ? photo : (await load())?.gallery.find((x) => x.id === photo.id);
    if (!now) throw new Error('This is not there any more.');
    return loadShared(now, which, now.urls[which]);
  };
  const list = p?.gallery ?? [], photos = list.filter((x) => !isVideo(x)).length;
  const of = kind === 'all' ? list : list.filter((x) => isVideo(x) === (kind === 'videos')), shown = all ? of : of.slice(0, FIRST);
  const offers = p ? [...(p.services.openToWork ? ['Open to work'] : []), ...p.services.offers] : [];
  const sites = p ? SITES.filter((s) => s.ok.test(p.links[s.id] ?? '')) : [], games = p ? p.games.filter((g) => playName(g)) : [];
  const birth = p && isBirth(p.birth) ? birthWords(p.birth) : '';
  /** Message, or a game they would play: through the sign-in and straight into the chat with them. */
  const message = () => { wantChat(username); onSignIn(); };

  return (
    <div className="profilepage">
      <div className="ppcover" aria-hidden="true" data-cover={own ? 'own' : 'default'}><img src={own || coverUrl} alt="" /></div>
      <header><a className="ppbrand" href={INFO_URL}><img src="/icon.svg" width="28" height="28" alt="" /> <b>GateCape</b></a><button className="link" name="ppsignin" onClick={onSignIn}>Sign in</button></header>
      <main>
        {error ? <div className="ppnone"><p>{error}</p><button onClick={start}>Try again</button></div>
          : p === undefined ? <div className="spinner" />
            : p === null ? (
              <div className="ppnone" data-noprofile>
                <h2>No profile here</h2>
                <p className="muted">Nobody has this @username. If you know the person, sign in and find them by their email.</p>
                <button onClick={onSignIn}>Sign in</button>
              </div>
            ) : (
              <>
                <div className="pptop" data-publicprofile={p.username}>
                  <span className="ppava"><Avatar name={p.name || p.username} src={p.picture || undefined} size={112} group={!!p.business} />{p.online && <i className="ppdot" aria-hidden="true" />}</span>
                  <div className="ppwho">
                    <h1>{p.name || `@${p.username}`}</h1>
                    {p.name && <div className="muted">@{p.username}</div>}
                    {p.business && <div><BusinessMark category={p.business.category} /></div>}
                    {p.private && <div className="privatemark" data-private>Profile is private</div>}
                    {p.coins && <CoinCount n={p.coins} />}
                    {(p.online || p.status) && <div className="ppstatus">{p.online && <><i className="ppdot" aria-hidden="true" /><span>online</span></>}{p.online && p.status && <span aria-hidden="true">·</span>}{p.status && <span>{p.status}</span>}</div>}
                  </div>
                  <button className="ppwrite" name="ppmessage" onClick={message}>Message</button>
                </div>
                {p.about && <p className="ppabout">{p.about}</p>}
                {p.business && <BusinessInfo b={p.business} />}
                {p.business && <Suspense fallback={null}><BusinessShop id={p.business.id} /></Suspense>}
                {sites.length > 0 && <div className="pplinks">{sites.map((s) => <a key={s.id} href={s.at(p.links[s.id])} target="_blank" rel="noopener noreferrer nofollow">{s.name} <Icon d={I.shareOut} size={14} /></a>)}</div>}
                {(birth || offers.length > 0 || p.services.needs.length > 0 || games.length > 0) && (
                  <dl className="ppinfo">
                    {birth && <div data-birth><dt>Date of birth</dt><dd>{birth}</dd></div>}
                    {offers.length > 0 && <div><dt>Offers</dt><dd>{offers.map((x) => <span key={x}>{x}</span>)}</dd></div>}
                    {p.services.needs.length > 0 && <div><dt>Looks for</dt><dd>{p.services.needs.map((x) => <span key={x}>{x}</span>)}</dd></div>}
                    {games.length > 0 && <div><dt>Plays</dt><dd className="ppgames">{games.map((g) => <button key={g} className="chip pick" name={`ppplay-${g}`} title={`Message ${p.name || p.username} to play`} onClick={message}>{playName(g)}</button>)}</dd></div>}
                  </dl>
                )}
                {list.length > 0 && (
                  <section className="gallery ppgrid">
                    {photos > 0 && photos < list.length && <div className="pptabs" role="tablist">{(['all', 'photos', 'videos'] as const).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setAll(false); }}>{k === 'all' ? 'All' : k === 'photos' ? 'Photos' : 'Videos'}</button>)}</div>}
                    <div className="mediagrid">{shown.map((x, i) => <Square key={x.id} photo={x} file={file} label={x.caption || `${isVideo(x) ? 'Video' : 'Photo'} ${i + 1}`} onOpen={() => setOpen(x.id)} />)}</div>
                    {!all && of.length > FIRST && <button className="link galleryall" onClick={() => setAll(true)}>Show all {of.length}</button>}
                  </section>
                )}
                <p className="muted small ppnote">{p.business ? 'Your message goes to one chat that the people working in this business read and answer. GateCape has not checked who runs it. ' : ''}Chats and calls on GateCape are end-to-end encrypted.</p>
              </>
            )}
      </main>
      {p && open && list.some((x) => x.id === open) && <Post p={p} id={open} file={file} onMove={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}

type Load = (photo: PublicPhoto, which: 'file' | 'thumb') => Promise<Blob>;
/** A decrypted file as an address for <img> or <video>, once `wanted`. */
function useFile(photo: PublicPhoto, which: 'file' | 'thumb', file: Load, wanted = true) {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    if (!wanted) return;
    let live = true, url = '';
    setState({});
    file(photo, which).then((b) => { if (live) setState({ url: (url = URL.createObjectURL(b)) }); }).catch((e) => { if (live) setState({ error: e.message }); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [photo.id, which, wanted]);
  return state;
}

function Square({ photo, file, label, onOpen }: { photo: PublicPhoto; file: Load; label: string; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); o.disconnect(); } }, { rootMargin: '300px' });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  const { url, error } = useFile(photo, 'thumb', file, near);
  return (
    <button ref={ref} className="thumb" onClick={onOpen} aria-label={label}>
      {url ? <img src={url} alt="" /> : error ? <Icon d={I.photo} /> : null}
      {isVideo(photo) && <span className="thumbdur"><Icon d={I.play} size={12} />{photo.dur ? `${Math.floor(photo.dur / 60)}:${String(Math.round(photo.dur % 60)).padStart(2, '0')}` : ''}</span>}
    </button>
  );
}

/** One photo or video over the whole screen; swipe or arrows for the next one. */
function Post({ p, id, file, onMove, onClose }: { p: PublicProfile; id: string; file: Load; onMove: (id: string) => void; onClose: () => void }) {
  const at = p.gallery.findIndex((x) => x.id === id), photo = p.gallery[at];
  const from = useRef<number | null>(null);
  const go = (n: number) => { const next = p.gallery[at + n]; if (next) onMove(next.id); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <div className="backdrop postview" role="dialog" aria-label={isVideo(photo) ? 'Video' : 'Photo'} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="post">
        <div className="posthead">
          <Avatar name={p.name || p.username} src={p.picture || undefined} size={36} />
          <div className="grow"><b>{p.name || p.username}</b><span>{new Date(photo.at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
          <button className="round flat" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button>
        </div>
        <div className="postmedia" onPointerDown={(e) => { from.current = e.clientX; }} onPointerCancel={() => { from.current = null; }}
          onPointerUp={(e) => { const d = from.current === null ? 0 : e.clientX - from.current; from.current = null; if (Math.abs(d) > 45) go(d < 0 ? 1 : -1); }}>
          <Media key={photo.id} photo={photo} file={file} />
          {at > 0 && <button className="round postprev" onClick={() => go(-1)} aria-label="Previous photo"><Icon d={I.back} /></button>}
          {at < p.gallery.length - 1 && <button className="round postnext" onClick={() => go(1)} aria-label="Next photo"><Icon d={I.chevron} /></button>}
        </div>
        <div className="postfoot">
          {photo.caption && <p className="postcaption">{photo.caption}</p>}
          <span className="postcount">{at + 1} of {p.gallery.length}</span>
        </div>
      </div>
    </div>
  );
}

function Media({ photo, file }: { photo: PublicPhoto; file: Load }) {
  const { url, error } = useFile(photo, 'file', file);
  if (error) return <p className="sharedmsg">{error}</p>;
  if (!url) return <span className="spinner" />;
  return isVideo(photo) ? <video className="postimg" src={url} controls playsInline autoPlay loop /> : <img className="postimg" src={url} alt={photo.caption ?? ''} draggable={false} />;
}
