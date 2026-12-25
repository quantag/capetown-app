// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { INVITE_GAMES, LIVE_INVITES, gameInviteText, inviteLink, inviteText, type InviteGame } from '../lib/invite';
import { Modal } from './Modal';
import { I, Icon } from './icons';

/**
 * Share an invite link in another app. The person picks the recipient there; nothing is sent by our server.
 * With `game` it is an invitation to that game, for somebody who may have no account yet.
 */
export function Invite({ onClose, game }: { onClose: () => void; game?: InviteGame }) {
  const [copied, setCopied] = useState(false);
  const me = engine.me!;
  // A game invitation carries a one-time code, so the chat it starts needs no message request (engine.newGameCode).
  // Without one (the code could not be kept) the link still works, the plain way.
  const [code, setCode] = useState<string | null | undefined>(game ? undefined : null);
  useEffect(() => { if (game) engine.newGameCode().then(setCode).catch(() => setCode(null)); }, [game]);
  const link = inviteLink(me.id, game, code ?? undefined);
  const text = game ? gameInviteText(me.name, game) : inviteText(me.name);
  const both = `${text} ${link}`;
  const enc = encodeURIComponent;
  const options: { name: string; color: string; href: string }[] = [
    { name: 'Telegram', color: '#2aabee', href: `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}` },
    { name: 'WhatsApp', color: '#25d366', href: `https://wa.me/?text=${enc(both)}` },
    { name: 'Viber', color: '#7360f2', href: `viber://forward?text=${enc(both)}` },
    { name: 'Email', color: '#e5484d', href: `mailto:?subject=${enc(game ? (LIVE_INVITES[game]?.ask ?? `A game of ${INVITE_GAMES[game]}?`) : 'Join me on CapeTown')}&body=${enc(both)}` },
  ];
  const canShare = typeof navigator.share === 'function';
  return (
    <Modal title={game ? (LIVE_INVITES[game]?.title ?? `Invite to a game of ${INVITE_GAMES[game]}`) : 'Invite to CapeTown'} onClose={onClose}>
      {game
        ? <p className="muted small" style={{ margin: 0 }} data-gameinvitelink={game}>Send this link to the person you want to play with. They need no account yet: they see your invitation, sign in with Google, and {game === 'buggies' ? 'a race card appears in a chat with you: press Join on it and you race each other.' : game === 'ahoy' ? 'a card of the battle appears in a chat with you: press Join on it and you are at sea together.' : game === 'bomber' ? 'a card of the match appears in a chat with you: press Join on it and you are in the maze together.' : game === 'volley' ? 'a card of the match appears in a chat with you: press Join on it and you are on the beach together.' : 'the game starts in a chat with you. Who moves first is drawn when they join.'} The link doesn't contain your email.<br /><b>Whoever opens this link first can start the game and a chat with you without a message request, once, within 7 days.</b> Send it only to the person you mean.</p>
        : <p className="muted small" style={{ margin: 0 }}>Send your personal link. It opens your profile in CapeTown so you can start a chat. It doesn't contain your email, and it works for a private profile too.</p>}
      {code !== undefined && <><div className="invitelink">
        <span>{link}</span>
        <button onClick={() => navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <div className="inviteopts">
        {options.map((o) => (
          <a key={o.name} href={o.href} target="_blank" rel="noopener noreferrer">
            <span className="dot" style={{ background: o.color }}>{o.name[0]}</span>
            {o.name}
          </a>
        ))}
        {canShare && (
          <button onClick={() => navigator.share({ title: 'CapeTown', text, url: link }).catch(() => {})}>
            <span className="dot" style={{ background: '#8e8e93' }}><Icon d={I.share} size={20} /></span>
            More…
          </button>
        )}
      </div></>}
    </Modal>
  );
}
