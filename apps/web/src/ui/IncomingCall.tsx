// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import type { CallMode } from '../lib/engine';
import { Avatar } from './Avatar';
import { I, Icon } from './icons';

/**
 * Somebody is calling. On a phone it fills the screen, on a computer it is a window in the middle, over whatever is
 * open. A quiet call keeps the small strip at the top: it must not get in the way.
 */
export function IncomingCall({ name, photo, video, mode, group, account, onDecline, onAnswer }: {
  name: string; photo?: string; video: boolean; mode?: CallMode;
  /** The group that is being called. */
  group?: string;
  /** The other account of this device that the call is for. */
  account?: string;
  onDecline: () => void; onAnswer: () => void;
}) {
  const quiet = mode === 'quiet';
  // The window can come up right under a finger that was tapping something else: its buttons wait a moment.
  const [ready, setReady] = useState(quiet);
  useEffect(() => {
    if (quiet) return;
    // The keyboard of a phone would cover the buttons.
    if (matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur?.();
    const t = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(t);
  }, []);
  const what = <>{mode === 'urgent' ? <b className="urgenttag">Urgent</b> : quiet ? 'quiet' : 'incoming'} {video ? 'video' : 'voice'} call{account && <>{' '}for <b>{account}</b></>}</>;
  if (quiet) {
    return (
      <div className="incoming quiet">
        <div className="pulse">{video ? '🎥' : '📞'}</div>
        <div className="who"><b>{name}</b><span className="muted small">{group ? `${group} · ` : ''}{what}</span></div>
        <button className="danger" onClick={onDecline}>Decline</button>
        <button className="accept" onClick={onAnswer}>Answer</button>
      </div>
    );
  }
  return (
    <div className={`incoming full ${mode ?? ''}`} role="alertdialog" aria-modal="true" aria-label={`Incoming ${video ? 'video' : 'voice'} call from ${name}`}>
      <div className="ringcard">
        <div className="who">
          <b>{name}</b>
          {group && <span className="ringgroup">{group}</span>}
          <span className="ringwhat">{what}</span>
        </div>
        <div className="ringface"><Avatar name={name} src={photo} size={148} /></div>
        <div className="ringbtns">
          <button className="danger" disabled={!ready} onClick={onDecline}><i><Icon d={I.end} size={32} /></i>Decline</button>
          <button className="accept" disabled={!ready} onClick={onAnswer}><i><Icon d={video ? I.video : I.phone} size={32} /></i>Answer</button>
        </div>
      </div>
    </div>
  );
}
