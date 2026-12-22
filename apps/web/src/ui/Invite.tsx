// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine } from '../lib/engine';
import { inviteLink, inviteText } from '../lib/invite';
import { Modal } from './Modal';
import { I, Icon } from './icons';

/** Share an invite link in another app. The person picks the recipient there; nothing is sent by our server. */
export function Invite({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const me = engine.me!;
  const link = inviteLink(me.id);
  const text = inviteText(me.name);
  const both = `${text} ${link}`;
  const enc = encodeURIComponent;
  const options: { name: string; color: string; href: string }[] = [
    { name: 'Telegram', color: '#2aabee', href: `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}` },
    { name: 'WhatsApp', color: '#25d366', href: `https://wa.me/?text=${enc(both)}` },
    { name: 'Viber', color: '#7360f2', href: `viber://forward?text=${enc(both)}` },
    { name: 'Email', color: '#e5484d', href: `mailto:?subject=${enc('Join me on CapeTown')}&body=${enc(both)}` },
  ];
  const canShare = typeof navigator.share === 'function';
  return (
    <Modal title="Invite to CapeTown" onClose={onClose}>
      <p className="muted small" style={{ margin: 0 }}>Send your personal link. It opens your profile in CapeTown so you can start a chat. It doesn't contain your email, and it works for a private profile too.</p>
      <div className="invitelink">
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
      </div>
    </Modal>
  );
}
