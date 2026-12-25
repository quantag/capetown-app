// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { dateTime } from '../lib/time';
import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import {
  REASONS, reasonLabel, modMe, answerInvite, listReports, closeChannel, removeMedia, closeReports, listSuspended, liftSuspension, listTeam, inviteModerator, removeFromTeam, listLog, totals,
  type ModMe, type ReportedAccount, type SuspendedAccount, type TeamMember, type LogRow, type Totals,
} from '../lib/moderation';
import { Avatar } from './Avatar';
import { GalleryMedia } from './Gallery';
import { AllScreenTime } from './ScreenTime';

const when = (iso: string | number) => dateTime(iso);
const ACTIONS: Record<string, string> = {
  dismiss: 'Dismissed reports about', unlist: 'Removed from Browse:', suspend: 'Suspended', lift: 'Lifted the suspension of', 'lift-and-relist': 'Lifted and listed again:',
  'moderator-invited': 'Invited as moderator:', 'moderator-accepted': 'Became a moderator:', 'moderator-declined': 'Declined the invitation:', 'moderator-removed': 'Removed moderator',
  'invite-withdrawn': 'Withdrew the invitation of', 'admin-granted': 'Made admin:', 'role-removed': 'Removed the role of',
  'screentime-viewed': 'Looked at the screen time of everyone',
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
      <b>You are invited to be a CapeTown moderator</b>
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
