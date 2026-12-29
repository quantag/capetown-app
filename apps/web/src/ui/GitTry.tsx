// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { BRANCH, CHANGES, FILES, FROM, LOG, NAME } from '../lib/git/example';
import { needAccount } from '../lib/guest';
import { Full } from './Full';
import { CommitRow, DiffView, G, Path, Sign, plural } from './GitParts';
import { I, Icon } from './icons';
import './git.css';

/**
 * Git on the public page: an example repository to look around in, held in the page (lib/git/example.ts). It connects
 * to nothing and has no field for a token. A repository of one's own needs a Disk, a Vault and a connection, which
 * exist only in an account, so each such step asks for the sign-in. It draws with the real window's styles and names.
 */
const OWN = 'Your own repositories are opened in GateCape, with a free account: they are cloned onto your encrypted Disk, and the token or SSH key for GitHub stays in your Vault.';
const ask = (what = OWN) => void needAccount(what);

export default function GitTry({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'changes' | 'files' | 'history'>('changes'), [at, setAt] = useState<string | null>(CHANGES[0].path), [open, setOpen] = useState(false), [msg, setMsg] = useState('');
  const change = tab === 'changes' ? CHANGES.find((c) => c.path === at) : undefined, file = tab === 'files' ? FILES.find((f) => f.path === at) : undefined, commit = tab === 'history' ? LOG.find((l) => l.c.oid === at) : undefined;
  const pick = (x: string) => { setAt(x); setOpen(true); };
  const Back = <button className="round flat gtpaneback" aria-label="Back" onClick={() => setOpen(false)}><Icon d={I.back} /></button>;
  return (
    <div className="backdrop top gtback">
      <div className="modal gtwin" data-git-try>
        <header>
          <span className="grow"><b className="gttitle">{NAME}</b><span className="small muted gttitle">{FROM}, an example</span></span>
          <button className="gtbranch" name="git-branch" onClick={() => ask('Branches are made and changed in a repository of your own, in GateCape with a free account.')}><Icon d={G.mark} size={17} />{BRANCH}</button>
          <button className="secondary" name="git-pull" onClick={() => ask()}><Icon d={G.down} size={17} /> Pull</button>
          <button name="git-push" onClick={() => ask()}><Icon d={G.up} size={17} /> Push</button>
          <button className="secondary" name="git-own" onClick={() => ask()}>Clone my repository</button>
          <Full app="git" wide />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="gttabs" role="tablist">{(['changes', 'files', 'history'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} name={`git-tab-${t}`} className={tab === t ? 'on' : ''} onClick={() => { setTab(t); setOpen(false); setAt(t === 'changes' ? CHANGES[0].path : t === 'files' ? FILES[0].path : LOG[0].c.oid); }}>{t === 'changes' ? `Changes (${CHANGES.length})` : t === 'files' ? 'Files' : 'History'}</button>)}</div>
        <div className={`gtmain${open ? ' open' : ''}`}>
          <section className="gtside">
            <div className="gtlist">
              {tab === 'changes' && CHANGES.map((c) => <div key={c.path} className={`gtrow${at === c.path ? ' on' : ''}`} data-change={c.path}><button className="gtpick" name="git-change" onClick={() => pick(c.path)}><Sign kind={c.kind} /><Path path={c.path} /></button></div>)}
              {tab === 'files' && FILES.map((f) => <button key={f.path} className={`gtrow${at === f.path ? ' on' : ''}`} name="git-file" onClick={() => pick(f.path)}><Icon d={G.file} size={19} /><Path path={f.path} /></button>)}
              {tab === 'history' && LOG.map((l) => <CommitRow key={l.c.oid} c={l.c} on={at === l.c.oid} onPick={() => pick(l.c.oid)} />)}
            </div>
            {tab === 'changes' && <form className="gtform" onSubmit={(e) => { e.preventDefault(); ask('Commits are made in a repository of your own, in GateCape with a free account. The example can only be looked at.'); }}>
              <textarea name="git-message" placeholder="What did you change?" maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} />
              <button name="git-docommit" disabled={!msg.trim()}>Commit {plural(CHANGES.length, 'file')}</button>
            </form>}
          </section>
          <section className="gtpane">
            {change && <><div className="gthead">{Back}<b className="grow">{change.path}</b></div><DiffView d={change.diff} /></>}
            {file && <><div className="gthead">{Back}<b className="grow">{file.path}</b></div><pre className="gtsay" style={{ flex: 1, maxHeight: 'none', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 13 }}>{file.text}</pre></>}
            {commit && <><div className="gthead">{Back}<b className="grow">{commit.path}</b></div><pre className="gtsay">{commit.c.message}</pre><DiffView d={commit.diff} /></>}
          </section>
        </div>
      </div>
    </div>
  );
}
