// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { onNeedAccount } from '../lib/guest';
import { inApp } from '../lib/site';
import { visit } from '../lib/visit';

/**
 * On the public pages: the question that comes when a tool is asked for something that needs an account (lib/guest.ts).
 * `tool` is the tool that is open; the button leads to the same tool in the messenger, through the sign-in.
 */
export function AccountAsk({ tool }: { tool?: string }) {
  const [what, setWhat] = useState<string | null>(null);
  useEffect(() => onNeedAccount((w) => { visit('ask', tool && `t:${tool}`); setWhat(w); }), [tool]);
  useEffect(() => { setWhat(null); }, [tool]);
  if (!what) return null;
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setWhat(null); }}>
      <div className="modal confirm keepwork" role="dialog" aria-label="Sign in" onClick={(e) => e.stopPropagation()} data-need-account>
        <b>Sign in to go on</b>
        <p className="small muted">{what}</p>
        <a className="gbtn" href={inApp(tool ? `tools/${tool}/` : 'tools/')} data-account-link>Open in GateCape</a>
        <button className="link" name="account-no" onClick={() => setWhat(null)}>Not now</button>
        <p className="small muted">What you tried here stays in this browser.</p>
      </div>
    </div>
  );
}
