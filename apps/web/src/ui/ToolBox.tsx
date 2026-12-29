// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState, type ReactNode } from 'react';
import { Full } from './Full';
import { I, Icon } from './icons';

/**
 * The small window of a tool in Apps, with its header: at the left the arrow, one step back, on every page but the
 * first; at the right, on every page, the X that closes the whole tool in one press. A press beside the window is one
 * step back too. While something would be lost (`unsaved`: something typed and not saved, or work that runs), the X
 * asks first, in these words.
 */
export interface Unsaved { title: string; text?: string; yes: string }
/** For forms: what was typed is not saved yet. */
export const TYPED: Unsaved = { title: 'Close without saving?', text: 'What you typed here is not saved yet.', yes: 'Close without saving' };

/** The X of a tool's window. */
export function CloseX({ onClose, unsaved }: { onClose: () => void; unsaved?: Unsaved | false | null }) {
  const [ask, setAsk] = useState(false);
  return <>
    <button className="round flat" aria-label="Close" onClick={() => (unsaved ? setAsk(true) : onClose())}><Icon d={I.close} /></button>
    {ask && unsaved && <div className="backdrop top toolask" onClick={(e) => { e.stopPropagation(); setAsk(false); }}>
      <div className="modal confirm" role="dialog" data-unsaved onClick={(e) => e.stopPropagation()}>
        <b>{unsaved.title}</b>
        {unsaved.text && <p className="small muted">{unsaved.text}</p>}
        <button className="danger" name="tool-closeyes" onClick={() => { setAsk(false); onClose(); }}>{unsaved.yes}</button>
        <button className="secondary" name="tool-closeno" autoFocus onClick={() => setAsk(false)}>Stay here</button>
      </div>
    </div>}
  </>;
}

/** `back`: the name of the arrow's button. `over` and `box`: the tool's own classes for what lies behind and for the window. `right`: more buttons, before the X. `full`: the tool's id, for a window that can fill the whole browser window (ui/Full.tsx). */
export function ToolBox({ name, back, onBack, onClose, unsaved, over, box, right, full, wide, children }: { name: string; back: string; onBack?: () => void; onClose: () => void; unsaved?: Unsaved | false | null; over: string; box: string; right?: ReactNode; full?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`backdrop top ${over}`} onClick={onBack ?? (unsaved ? undefined : onClose)}>
      <div className={`modal ${box}`} data-toolbox={name} onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack && <button className="round flat" name={back} aria-label="Back" onClick={onBack}><Icon d={I.back} /></button>}
          <b className="grow">{name}</b>
          {right}
          {full && <Full app={full} wide={wide} />}
          <CloseX onClose={onClose} unsaved={unsaved} />
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
