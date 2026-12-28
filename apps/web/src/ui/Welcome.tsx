// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { newcomerSkin } from '../lib/theme';
import { Avatar } from './Avatar';
import { I, Icon } from './icons';

/** First sign-in of a new account: choose a private or public profile and, for public, a @username. */
export function Welcome() {
  const me = engine.me!;
  useEffect(newcomerSkin, []);
  const [kind, setKind] = useState<'private' | 'public'>('private');
  const [nick, setNick] = useState(me.username ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = nick.trim().replace(/^@/, '');
  const valid = /^[A-Za-z][A-Za-z0-9_]{2,31}$/.test(value);

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      if (value && value !== (me.username ?? '')) await engine.setUsername(value);
      if (kind === 'public') await engine.setPublic(true);
      await engine.finishWelcome();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="center welcome">
      <div className="card">
        <Avatar name={me.name} src={engine.avatarOf(me.id)} size={80} />
        <h2>Welcome to GateCape, {me.name.split(' ')[0]}</h2>
        <p className="muted small">Choose how people can find you. You can change this any time in Settings → Privacy and Security.</p>
        <div className="choice">
          <button className={kind === 'private' ? 'on' : ''} onClick={() => setKind('private')}>
            <Icon d={I.lock} /><b>Private</b>
            <span>Other users don't see you in Browse and can find you by your exact email. First messages from strangers arrive as requests.</span>
          </button>
          <button className={kind === 'public' ? 'on' : ''} onClick={() => setKind('public')}>
            <Icon d={I.search} /><b>Public</b>
            <span>Listed in Browse with your name and @username, never your email.{engine.config.publicProfiles ? ' It has its own link that opens for anyone, also without an account.' : ''} Anyone can message you.</span>
          </button>
        </div>
        <label className="field wide">
          <span className="muted small">Username {kind === 'public' ? '(required)' : '(optional)'}</span>
          <input placeholder="@username" value={nick} onChange={(e) => setNick(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={33} />
          <span className="muted small">{value && !valid ? '3 to 32 letters, digits or _, starting with a letter.' : 'We check that it is free when you continue.'}</span>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="wide" disabled={busy || (kind === 'public' && !valid) || (!!value && !valid)} onClick={finish}>{busy ? 'Saving…' : 'Continue'}</button>
      </div>
    </div>
  );
}
