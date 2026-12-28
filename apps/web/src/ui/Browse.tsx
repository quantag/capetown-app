// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { engine } from '../lib/engine';
import { Avatar } from './Avatar';
import { InlinePage, Modal } from './Modal';
import { openProfile } from './profileBus';
import { Invite } from './Invite';
import { ServiceChips } from './Services';

interface PublicUser { id: string; name: string; username: string; picture: string; offers?: string[]; needs?: string[]; openToWork?: boolean; private?: boolean; unlisted?: boolean; suspended?: boolean }
type Show = 'all' | 'offers' | 'needs' | 'work' | 'private';
const SHOWS: { id: Show; label: string }[] = [{ id: 'all', label: 'Everyone' }, { id: 'offers', label: 'Offering' }, { id: 'needs', label: 'Looking for' }, { id: 'work', label: 'Open to work' }];

/** What an admin or the support account sees next to a name. The server sends these only to them (see /users/browse there). */
const tagsOf = (u: PublicUser) => [u.private && 'Private', u.unlisted && 'Not listed', u.suspended && 'Suspended'].filter(Boolean) as string[];

/**
 * Lists public profiles, searchable by @username or name. Emails are never shown here.
 * To the support account and to admins the server gives every account, with a tag on the ones other people do not
 * see in this list. The server alone decides that: the app shows the wider view when the rows carry these marks.
 */
export function Browse({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<PublicUser[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const [admin, setAdmin] = useState(!!engine.me?.official);
  const shows = admin ? [...SHOWS, { id: 'private' as Show, label: 'Private' }] : SHOWS;

  useEffect(() => {
    const t = setTimeout(() => {
      const term = q.trim();
      setError(null);
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(term)) {
        // A full email finds anyone, public or private, by exact match.
        engine.lookupUser(term)
          .then((u) => setUsers([{ id: u.id, name: u.name, username: u.username ?? '', picture: '' }]))
          .catch(() => setUsers([]));
        return;
      }
      api<PublicUser[]>('GET', `/users/browse?q=${encodeURIComponent(term)}${show !== 'all' ? `&show=${show}` : ''}`)
        .then((rows) => { setUsers(rows); if (rows.some((u) => u.private !== undefined)) setAdmin(true); })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, show]);

  const message = async (u: PublicUser) => {
    setBusy(u.id);
    setError(null);
    try {
      onOpen(await engine.createConversation('direct', [u.id]));
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };

  return (
    <Modal title="Browse people" onClose={onClose}>
      <input placeholder={engine.config.services ? 'Search by @username, name, service or exact email' : 'Search by @username, name or exact email'} value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus />
      {(engine.config.services || admin) && (
        <div className="browsefilter">
          {shows.filter((x) => engine.config.services || x.id === 'all' || x.id === 'private').map((x) => <button key={x.id} type="button" name={`show-${x.id}`} className={show === x.id ? 'on' : ''} onClick={() => setShow(x.id)}>{x.label}</button>)}
        </div>
      )}
      <ul className="plain browse">
        {users?.map((u) => (
          <li key={u.id}>
            <span className="memberlink" onClick={() => openProfile(u.id)}>
            <Avatar name={u.name || u.username} src={u.picture || undefined} size={40} />
            <span className="member">
              {u.name || u.username}
              <span className="muted small">{u.username ? `@${u.username}` : (admin ? 'no @username' : q.trim())}{tagsOf(u).map((t) => <span key={t} className="browsetag">{t}</span>)}</span>
              <ServiceChips compact s={{ offers: u.offers ?? [], needs: u.needs ?? [], openToWork: !!u.openToWork }} />
            </span>
            </span>
            {!engine.contacts.get(u.id)?.saved && (
              <button className="icon" title="Add to contacts" onClick={() => engine.updateContact(u.id, { saved: true }).then(() => setUsers([...(users ?? [])])).catch((e) => setError(e.message))}>➕</button>
            )}
            <button disabled={busy !== null} onClick={() => message(u)}>{busy === u.id ? '…' : 'Message'}</button>
          </li>
        ))}
      </ul>
      {users && users.length === 0 && (
        <div className="nobody">
          <b>No one found</b>
          <span className="muted small">Not on GateCape yet? Send them an invite.</span>
          <button onClick={() => setInvite(true)}>Invite to GateCape</button>
        </div>
      )}
      {(!users || users.length > 0) && <button className="secondary" onClick={() => setInvite(true)}>Invite someone to GateCape</button>}
      {invite && <InlinePage.Provider value={false}><Invite onClose={() => setInvite(false)} /></InlinePage.Provider>}
      {admin
        ? <p className="muted small">{users ? `${users.length}${users.length >= 500 ? '+' : ''} ${users.length === 1 ? 'account' : 'accounts'}. ` : ''}This account sees every account, also private ones. Other users see only public profiles here.{users && users.length >= 500 ? ' The list stops at 500: search to narrow it.' : ''}</p>
        : <p className="muted small">Only people who made their profile public in Settings are listed. Anyone can be found by their exact email.</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
