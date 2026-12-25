// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { engine, type GalleryShare } from '../lib/engine';
import { isVideoItem, type GalleryPhoto } from '../lib/gallery';
import { onShare, takeShare, type ShareAddress } from '../lib/shareLink';
import { I, Icon } from './icons';
import { PeoplePicker } from './PeoplePicker';
import { SharedItem, type SharedAnswer } from './SharedItem';

/** The links to one private photo or video: make one for everybody or for one person, copy it, switch it off. */
export function ShareLinks({ photo, onClose }: { photo: GalleryPhoto; onClose: () => void }) {
  const what = isVideoItem(photo) ? 'video' : 'photo';
  const [list, setList] = useState<GalleryShare[] | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(''); setNote('');
    try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const load = () => engine.galleryShares(photo).then(setList);
  useEffect(() => { run(load); }, [photo.id]);
  const copy = async (s: GalleryShare) => { await navigator.clipboard.writeText(s.url).then(() => setNote('Link copied.'), () => setNote('Press and hold the link to copy it.')); };
  const make = (forUser?: string) => run(async () => {
    setPick(false);
    const s = await engine.shareGalleryPhoto(photo, forUser);
    await load();
    await copy(s);
  });
  const who = (s: GalleryShare) => (s.forUser ? engine.nameOf(s.forUser) : 'Everyone with the link');

  return (
    <div className="backdrop sharelinks" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-label="Share">
        <header><b>Share this {what}</b><button className="icon" onClick={onClose} aria-label="Close">✕</button></header>
        <div className="body">
          <p className="muted small">A link opens only this {what}{photo.caption ? ' and its caption' : ''}. The rest of your Private part stays closed. You can switch a link off at any time.</p>
          {pick ? (
            <>
              <b>Who is it for?</b>
              <PeoplePicker selected={[]} onChange={() => {}} single action="Choose" onPick={make} />
              <button className="secondary" onClick={() => setPick(false)}>Back</button>
            </>
          ) : (
            <div className="sharekinds">
              <button name="share-all" disabled={busy} onClick={() => make()}><Icon d={I.globe} /><span><b>Link for everyone</b><small>Opens without an account</small></span></button>
              <button name="share-one" disabled={busy} onClick={() => { setNote(''); setPick(true); }}><Icon d={I.user} /><span><b>Link for one person</b><small>Opens only in their CapeTown account</small></span></button>
            </div>
          )}
          {busy && <p className="muted small">One moment…</p>}
          {note && <p className="small" data-sharenote>{note}</p>}
          {error && <p className="error">{error}</p>}
          {!pick && !!list?.length && <b>Links that work now</b>}
          {!pick && list?.map((s) => (
            <div className="sharerow" key={s.id} data-share={s.id} data-for={s.forUser ?? ''}>
              <div className="row"><Icon d={s.forUser ? I.user : I.globe} size={18} /><b className="grow">{who(s)}</b><span className="muted small">{new Date(s.at).toLocaleDateString()}</span></div>
              <input readOnly name="shareurl" value={s.url} onFocus={(e) => e.target.select()} />
              <div className="row">
                <button className="secondary" name="copyshare" disabled={busy} onClick={() => copy(s)}>Copy</button>
                {s.forUser ? <button className="secondary" name="sendshare" disabled={busy} onClick={() => run(async () => { await engine.sendText(await engine.createConversation('direct', [s.forUser!]), s.url); setNote(`Sent to ${who(s)}.`); })}>Send in chat</button>
                  : typeof navigator.share === 'function' && <button className="secondary" name="systemshare" onClick={() => navigator.share({ url: s.url }).catch(() => {})}>Send…</button>}
                <button className="danger" name="stopshare" disabled={busy} onClick={() => confirm('Switch this link off? It stops working for everybody who has it.') && run(async () => { await engine.stopGalleryShare(s.id); await load(); setNote('The link is off.'); })}>Switch off</button>
              </div>
            </div>
          ))}
          <p className="muted small">Whoever has opened a link may have saved what they saw. Switching it off cannot take that back.</p>
        </div>
      </div>
    </div>
  );
}

/** A link for one person, opened in the messenger (rendered once, by Main). */
export function SharedToMe() {
  const [address, setAddress] = useState<ShareAddress | null>(null);
  useEffect(() => { const l = () => { const a = takeShare(); if (a) setAddress(a); }; l(); return onShare(l); }, []);
  if (!address) return null;
  return (
    <div className="backdrop postview" role="dialog" aria-label="Shared with you" onClick={(e) => { if (e.target === e.currentTarget) setAddress(null); }}>
      <div className="post">
        <div className="posthead"><b className="grow">Shared with you</b><button className="round flat" onClick={() => setAddress(null)} aria-label="Close"><Icon d={I.close} /></button></div>
        <SharedItem address={address} ask={(id) => api<SharedAnswer>('GET', `/shared/${id}`)} />
      </div>
    </div>
  );
}
