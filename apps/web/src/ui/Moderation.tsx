// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dateTime } from '../lib/time';
import { lazy, Suspense, useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import {
  removeHouse,
  REASONS, reasonLabel, modMe, answerInvite, listReports, closeChannel, removeMedia, removeListing, removeBusiness, listingPhoto, closeReports, listSuspended, liftSuspension, listTeam, inviteModerator, removeFromTeam, listLog, totals,
  type ModMe, type ReportedAccount, type SuspendedAccount, type TeamMember, type LogRow, type Totals,
} from '../lib/moderation';
import { coverOf, playName, SITES } from '../lib/page';
import { birthWords, isBirth } from '../lib/birth';
import { Avatar } from './Avatar';
import { GalleryMedia } from './Gallery';
import { AllScreenTime } from './ScreenTime';

const HouseShown = lazy(() => import('./city/HouseShown'));

const when = (iso: string | number) => dateTime(iso);
const ACTIONS: Record<string, string> = {
  dismiss: 'Dismissed reports about', unlist: 'Removed from Browse:', 'remove-house': 'Took down the house of', suspend: 'Suspended', lift: 'Lifted the suspension of', 'lift-and-relist': 'Lifted and listed again:',
  'moderator-invited': 'Invited as moderator:', 'moderator-accepted': 'Became a moderator:', 'moderator-declined': 'Declined the invitation:', 'moderator-removed': 'Removed moderator',
  'invite-withdrawn': 'Withdrew the invitation of', 'admin-granted': 'Made admin:', 'role-removed': 'Removed the role of',
  'screentime-viewed': 'Looked at the screen time of everyone',
  'server-restart': 'Restarted on the server:', 'server-out': 'Took out a node:', 'server-in': 'Put back a node:', 'server-count': 'Changed the number of nodes to',
};

/**
 * Settings, Moderation. For an invited person: accept or decline. For moderators: the reports. For the admin also
 * suspended accounts, the team, the log and totals. Every call asks for the passkey when it was not used recently.
 */
export function Moderation() {
  const [me, setMe] = useState<ModMe | null>(null);
  const [tab, setTab] = useState<'reports' | 'suspended' | 'team' | 'time' | 'log'>('reports');
  const [error, setError] = useState('');
  const load = () => modMe().then(setMe).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!me) return <p className="muted pad">{error || 'Loading…'}</p>;
  if (me.invited) return (
    <div className="group pad modinvite">
      <b>You are invited to be a GateCape moderator</b>
      <p className="muted small">Moderators look at reports about accounts and can remove a profile from Browse or suspend an account. They can't read anyone's chats, calls or Stories, and don't see emails, contacts or who reported. Each action asks for your passkey and is written to a log the admin reads.</p>
      <div className="row">
        <button name="acceptmod" onClick={() => answerInvite(true).then(() => { engine.role = 'moderator'; load(); }).catch((e) => setError(e.message))}>Accept</button>
        <button className="secondary" name="declinemod" onClick={() => answerInvite(false).then(load).catch((e) => setError(e.message))}>Decline</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
  if (me.needsPasskey) return <p className="pad">Your role is paused: it counts only while your account has a passkey. Add one in Settings, Privacy and Security, Passkeys.</p>;
  if (me.role === 'user') return <p className="muted pad">Nothing here.</p>;
  return (
    <div className="moderation">
      {me.role === 'admin' && (
        <div className="modtabs">
          {(['reports', 'suspended', 'team', ...(engine.config.screenTime ? ['time' as const] : []), 'log'] as const).map((t) => <button key={t} name={`tab-${t}`} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'time' ? 'Screen time' : t[0].toUpperCase() + t.slice(1)}</button>)}
        </div>
      )}
      {tab === 'reports' && <Reports />}
      {tab === 'suspended' && <SuspendedList />}
      {tab === 'team' && <Team />}
      {tab === 'time' && <AllScreenTime />}
      {tab === 'log' && <Log />}
    </div>
  );
}

function useLoad<T>(f: () => Promise<T>): [T | null, string, () => void, (e: string) => void] {
  const [v, setV] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = () => { f().then((x) => { setV(x); setError(''); }).catch((e) => setError(e.message)); };
  useEffect(load, []);
  return [v, error, load, setError];
}

/** A reported public photo or video. It is loaded only on a press: nobody should have to see it by surprise. */
function ReportedMedia({ media, onRemove }: { media: NonNullable<ReportedAccount['reports'][number]['media']>; onRemove: () => void }) {
  const [show, setShow] = useState(false);
  const video = media.file?.mime.startsWith('video/');
  if (!media.file) return <p className="muted small" data-modmedia={media.id}>About a public photo or video that is not there any more.</p>;
  return (
    <div className="modmedia" data-modmedia={media.id}>
      <span className="muted small">About this public {video ? 'video' : 'photo'}{media.caption ? ':' : '.'}</span>
      {media.caption && <blockquote>{media.caption}</blockquote>}
      {show && <GalleryMedia photo={{ id: media.id, at: 0, file: media.file, thumb: media.thumb!, dur: media.dur }} />}
      <div className="row">
        {!show && <button className="secondary" name="showmedia" onClick={() => setShow(true)}>Show the {video ? 'video' : 'photo'}</button>}
        <button className="danger" name="removemedia" onClick={onRemove}>Take it down</button>
      </div>
    </div>
  );
}

/** A reported listing of the Market: its words at once, its photos only on a press. */
function ReportedListing({ listing, onRemove }: { listing: NonNullable<ReportedAccount['reports'][number]['listing']>; onRemove: () => void }) {
  const [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => () => { urls?.forEach((u) => u && URL.revokeObjectURL(u)); }, [urls]);
  if (!listing.title) return <p className="muted small" data-modlisting={listing.id}>About a listing in the Market that is not there any more.</p>;
  const price = listing.price === null || listing.price === undefined ? 'no price' : listing.price === 0 ? 'free' : `${(listing.price / 100).toFixed(2)} ${listing.currency ?? ''}`;
  return (
    <div className="modmedia" data-modlisting={listing.id}>
      <span className="muted small">About this listing in the Market ({listing.kind === 'want' ? 'wanted' : 'for sale'}, {price}{listing.place ? `, ${listing.place}` : ''}{listing.state && listing.state !== 'open' ? `, ${listing.state}` : ''}):</span>
      <blockquote><b>{listing.title}</b>{listing.body ? <><br />{listing.body}</> : null}</blockquote>
      {listing.typedBy && <span className="muted small" data-modtyped>A listing of their business. Typed by {listing.typedBy.name || 'somebody of the business'}; the report is about the business, not about that person.</span>}
      {urls && <div className="row" style={{ flexWrap: 'wrap' }}>{urls.map((u, i) => (u ? <img key={i} src={u} alt="" style={{ maxWidth: 220, maxHeight: 220, borderRadius: 8 }} /> : null))}</div>}
      <div className="row">
        {!urls && !!listing.photos && <button className="secondary" name="showlisting" onClick={() => { void Promise.all(Array.from({ length: listing.photos! }, (_, n) => listingPhoto(listing.id, n))).then(setUrls); }}>Show its {listing.photos === 1 ? 'photo' : `${listing.photos} photos`}</button>}
        <button className="danger" name="removelisting" onClick={onRemove}>Take it down</button>
      </div>
    </div>
  );
}

function Reports() {
  const [list, error, load, setError] = useLoad(listReports);
  const [suspend, setSuspend] = useState<string | null>(null);
  const [days, setDays] = useState<1 | 7 | 30 | null>(7);
  const [reason, setReason] = useState('');
  const act = (p: Promise<unknown>) => p.then(() => { setSuspend(null); setReason(''); load(); }).catch((e) => setError(e.message));
  if (!list) return <p className="muted pad">{error || 'Asking for your passkey…'}</p>;
  return (
    <>
      {error && <p className="error pad">{error}</p>}
      {list.length === 0 && <p className="muted pad" data-empty="reports">No open reports.</p>}
      {list.map((r: ReportedAccount) => (
        <div className="group pad modcase" key={r.target.id} data-target={r.target.id}>
          <div className="row">
            <Avatar name={r.target.name} src={r.target.picture || undefined} size={40} />
            <div className="grow">
              <b>{r.target.name}</b>{r.target.username ? <span className="muted"> @{r.target.username}</span> : null}
              <div className="muted small">{r.target.public ? (r.target.unlisted ? 'Public profile, removed from Browse' : 'Public profile') : 'Private profile'} · joined {new Date(r.target.joined).toLocaleDateString()}{r.target.suspended ? ' · suspended now' : ''}</div>
            </div>
          </div>
          {(r.target.openToWork || r.target.offers?.length || r.target.needs?.length) ? (
            <div className="small modservices">
              {r.target.openToWork && <div><b>Open to work</b></div>}
              {!!r.target.offers?.length && <div><span className="muted">Offers: </span>{r.target.offers.join(' · ')}</div>}
              {!!r.target.needs?.length && <div><span className="muted">Needs: </span>{r.target.needs.join(' · ')}</div>}
            </div>
          ) : null}
          {r.target.page && r.target.username ? <ModPage username={r.target.username} page={r.target.page} /> : null}
          <div className="muted small">{r.reports.length} report{r.reports.length === 1 ? '' : 's'}</div>
          {r.reports.map((x) => (
            <div className="modreport" key={x.id}>
              <b>{reasonLabel(x.reason)}</b> <span className="muted small">{when(x.at)}</span>
              {x.channel && (
                <div className="modchannel" data-modchannel={x.channel.id}>
                  <span className="muted small">About their public channel{x.channel.listed ? '' : ' (not listed any more)'}:</span>
                  <div className="row">
                    <Avatar name={x.channel.title || 'Channel'} src={x.channel.icon?.startsWith('data:image/jpeg;base64,') ? x.channel.icon : undefined} size={32} group />
                    <div className="grow"><b>{x.channel.title || 'Channel'}</b>{x.channel.about && <div className="muted small">{x.channel.about}</div>}</div>
                    {x.channel.listed && <button className="danger" name="closechannel" onClick={() => confirm(`Take "${x.channel!.title}" out of Public Channels? It goes on as a private channel, and its owner cannot make it public again.`) && act(closeChannel(r.target.id, r.reports.filter((y) => y.channel?.id === x.channel!.id).map((y) => y.id), x.channel!.id))}>Remove channel from catalogue</button>}
                  </div>
                </div>
              )}
              {x.media && <ReportedMedia media={x.media} onRemove={() => confirm('Take this down? The files are deleted. The owner sees that a moderator removed it, and the reason.') && act(removeMedia(r.target.id, r.reports.filter((y) => y.media?.id === x.media!.id).map((y) => y.id), x.media!.id, x.reason))} />}
              {x.listing && <ReportedListing listing={x.listing} onRemove={() => confirm('Take this listing down? Its photos are deleted. The owner sees that a moderator removed it, and the reason.') && act(removeListing(r.target.id, r.reports.filter((y) => y.listing?.id === x.listing!.id).map((y) => y.id), x.listing!.id, x.reason))} />}
              {x.house && (
                <div className="modchannel" data-modhouse={x.house.plot}>
                  <span className="muted small">About their house on the kind planet, plot {x.house.plot}{x.house.up ? '' : ' (not theirs any more)'}:</span>
                  {x.house.body ? <Suspense fallback={null}><HouseShown body={x.house.body} /></Suspense> : <p className="muted small">What the reporter saw was empty, or it was erased after 30 days.</p>}
                  <button className="danger" name="removehouse" onClick={() => confirm('Take this house down? It is gone for good, and its owner can take no plot for 30 days. They see the reason.') && act(removeHouse(r.target.id, r.reports.filter((y) => y.house).map((y) => y.id), x.reason))}>Take the house down</button>
                </div>
              )}
              {x.business && (x.business.username
                ? <div className="modchannel" data-modbusiness={x.business.username}>
                    <span className="muted small">About their business{x.business.removed ? ' (taken down already)' : ''}:</span>
                    <div className="row">
                      <div className="grow"><b>{x.business.name}</b> <span className="muted">@{x.business.username}</span>{x.business.category && <span className="muted small"> · {x.business.category}</span>}{x.business.about && <div className="muted small">{x.business.about}</div>}</div>
                      {!x.business.removed && <button className="danger" name="removebusiness" onClick={() => confirm(`Take @${x.business!.username} down? Its page is gone and nobody can start a chat with it. Its people keep their chats. An admin can put it back.`) && act(removeBusiness(r.target.id, r.reports.filter((y) => y.business?.id === x.business!.id).map((y) => y.id), x.business!.username!))}>Take it down</button>}
                    </div>
                  </div>
                : <p className="muted small">About a business that is not there any more.</p>)}
              {x.note && <p>{x.note}</p>}
              {x.evidence.length > 0 && (
                <div className="modevidence">
                  <span className="muted small">Messages as submitted by the reporter. They can't be checked against the chat.</span>
                  {x.evidence.map((e, i) => <blockquote key={i}>{e.mine ? <span className="muted small">Reporter: </span> : null}{e.text}{e.at ? <span className="muted small"> · {when(e.at)}</span> : null}</blockquote>)}
                </div>
              )}
            </div>
          ))}
          {suspend === r.target.id ? (
            <div className="modsuspend">
              <label>For <select name="days" value={days ?? 0} onChange={(e) => setDays((Number(e.target.value) || null) as 1 | 7 | 30 | null)}><option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={0}>until lifted</option></select></label>
              <label>Reason <select name="reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose…</option>{REASONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
              <div className="row">
                <button className="dangerbtn" name="dosuspend" disabled={!reason} onClick={() => act(closeReports(r.target.id, r.reports.map((x) => x.id), 'suspend', days, reason))}>Suspend</button>
                <button className="secondary" onClick={() => setSuspend(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="row modactions">
              <button className="secondary" name="dismiss" onClick={() => act(closeReports(r.target.id, r.reports.map((x) => x.id), 'dismiss'))}>Dismiss</button>
              {r.target.public && !r.target.unlisted && <button className="secondary" name="unlist" onClick={() => confirm(`Remove ${r.target.name} from Browse? Their own Public switch will not bring the listing back.`) && act(closeReports(r.target.id, r.reports.map((x) => x.id), 'unlist'))}>Remove from Browse</button>}
              <button className="danger" name="suspend" onClick={() => setSuspend(r.target.id)}>Suspend…</button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

function SuspendedList() {
  const [list, error, load, setError] = useLoad(listSuspended);
  const [tot] = useLoad(totals);
  if (!list) return <p className="muted pad">{error || 'Loading…'}</p>;
  return (
    <>
      {tot && <p className="muted small pad" data-totals="1">{(tot as Totals).accounts} accounts · {(tot as Totals).public} public profiles · {(tot as Totals).reported} reported · {(tot as Totals).suspended} suspended · {(tot as Totals).staff} staff</p>}
      {error && <p className="error pad">{error}</p>}
      {list.length === 0 && <p className="muted pad">Nobody is suspended.</p>}
      {list.map((u: SuspendedAccount) => (
        <div className="group pad modcase" key={u.id}>
          <b>{u.name}</b>{u.username ? <span className="muted"> @{u.username}</span> : null}
          <div className="muted small">{u.until ? `Until ${when(u.until)}` : 'Until lifted'} · {reasonLabel(u.reason)}</div>
          {u.appeal && <blockquote><span className="muted small">Their message: </span>{u.appeal}</blockquote>}
          <button className="secondary" name="lift" onClick={() => liftSuspension(u.id).then(load).catch((e) => setError(e.message))}>Lift the suspension</button>
        </div>
      ))}
    </>
  );
}

function Team() {
  const [t, error, load, setError] = useLoad(listTeam);
  const [name, setName] = useState('');
  if (!t) return <p className="muted pad">{error || 'Loading…'}</p>;
  const row = (u: TeamMember, invited: boolean) => (
    <div className="row modmember" key={u.id}>
      <span className="grow"><b>{u.name}</b>{u.username ? <span className="muted"> @{u.username}</span> : null}<span className="muted small"> · {invited ? 'invited' : u.role}{!invited && !u.active ? ' (no passkey: paused)' : ''}</span></span>
      {(invited || u.role === 'moderator') && <button className="link danger" name="removemod" onClick={() => removeFromTeam(u.id).then(load).catch((e) => setError(e.message))}>{invited ? 'Withdraw' : 'Remove'}</button>}
    </div>
  );
  return (
    <div className="group pad">
      {t.team.map((u) => row(u, false))}
      {t.invited.map((u) => row(u, true))}
      <b>Add a moderator</b>
      <div className="row">
        <input name="modname" placeholder="@username" value={name} onChange={(e) => setName(e.target.value)} />
        <button name="invitemod" disabled={!name.trim()} onClick={() => inviteModerator(name.trim()).then(() => { setName(''); load(); }).catch((e) => setError(e.message))}>Invite</button>
      </div>
      <p className="muted small">They get the invitation in Settings, Moderation, and need a passkey to accept. An admin is made and removed only by a command on the server.</p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Log() {
  const [rows, error] = useLoad(listLog);
  if (!rows) return <p className="muted pad">{error || 'Loading…'}</p>;
  return (
    <div className="group pad modlog">
      {rows.length === 0 && <p className="muted">Nothing yet.</p>}
      {rows.map((r: LogRow) => (
        <div key={r.id} className="modlogrow"><span className="muted small">{when(r.at)}</span> <b>{r.actor.startsWith('server') || r.actor.startsWith('deleted') ? r.actor : `@${r.actor}`}</b> {ACTIONS[r.action] ?? r.action} {r.target}{r.detail ? <span className="muted small"> ({r.detail})</span> : null}</div>
      ))}
    </div>
  );
}

/** What a reported person's public page shows to everybody, since a report can be about that: its lines, links and cover. */
function ModPage({ username, page }: { username: string; page: NonNullable<ReportedAccount['target']['page']> }) {
  const [cover, setCover] = useState('');
  useEffect(() => {
    if (!page.cover) { setCover(''); return; }
    let url = '', gone = false;
    coverOf(username, page.cover).then((u) => { if (gone) { if (u) URL.revokeObjectURL(u); } else { url = u; setCover(u); } }).catch(() => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [username, page.cover]);
  const links = SITES.filter((s) => page.links[s.id]);
  if (!page.cover && !page.about && !page.status && !links.length && !page.games.length && !page.birth) return null;
  return (
    <div className="small modservices modpage" data-modpage>
      {page.cover ? <div><span className="muted">Cover of their own: </span>{cover ? <img className="modcover" src={cover} alt="The cover of this person's page" /> : 'loading…'}</div> : null}
      {page.status && <div><span className="muted">Status: </span>{page.status}</div>}
      {page.about && <div><span className="muted">About: </span>{page.about}</div>}
      {isBirth(page.birth) && <div><span className="muted">Date of birth: </span>{birthWords(page.birth)}</div>}
      {!!links.length && <div><span className="muted">Links: </span>{links.map((s) => `${s.name} ${page.links[s.id]}`).join(' · ')}</div>}
      {!!page.games.length && <div><span className="muted">Plays: </span>{page.games.map(playName).filter(Boolean).join(' · ')}</div>}
    </div>
  );
}
