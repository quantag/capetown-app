// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Folder } from '../lib/mail/imap';
import { holds, rowsOf, treeOf, type Node } from '../lib/mail/tree';
import { keepUnfolded, onUnfolded, unfolded } from '../lib/mail/unfold';
import { I, Icon } from './icons';

/**
 * The folders of a mailbox: one with folders inside is one row, with an arrow that opens and closes it. A press on the
 * row shows its letters and opens it; a folder that holds no letters itself only opens and closes.
 */
export default function MailFolders({ mailbox, folders, at, sign, onFolder, pick }: { /** To choose a folder: a press on a closed one only opens it. */ pick?: boolean; mailbox: string; folders: Folder[]; at: string; sign: (role: Folder['role']) => ReactNode; onFolder: (f: Folder) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set()), tree = useMemo(() => treeOf(folders), [folders]);
  useEffect(() => {
    let on = true;
    const read = () => void unfolded(mailbox).then((k) => { if (on) setOpen(new Set(k)); });
    read(); const off = onUnfolded(read);
    return () => { on = false; off(); };
  }, [mailbox]);
  const fold = (n: Node, to: boolean) => { const s = new Set(open); if (to) s.add(n.key); else s.delete(n.key); setOpen(s); void keepUnfolded(mailbox, [...s]); };
  const press = (n: Node) => {
    const shut = n.kids.length > 0 && !open.has(n.key);
    if (shut) fold(n, true); else if (!n.folder) fold(n, false);
    if (n.folder && !(pick && shut)) onFolder(n.folder);
  };
  return <>{rowsOf(tree, open).map(({ node: n, deep }) => {
    const out = open.has(n.key), here = n.folder?.id === at;
    // A closed folder shows that the open one lies in it.
    return <div key={n.key} className={`mlbranch${here ? ' on' : !out && holds(n, at) ? ' in' : ''}`} style={{ '--deep': Math.min(deep, 6) } as CSSProperties} data-deep={deep}>
      {n.kids.length > 0 ? <button className={`mlfold${out ? ' out' : ''}`} name="mail-fold" aria-expanded={out} aria-label={`${out ? 'Close' : 'Open'} the folder ${n.name}`} onClick={() => fold(n, !out)}><Icon d={I.chevron} size={14} /></button> : <span className="mlfold" />}
      <button className="mlrowbtn mlfolder" name="mail-folder" data-role={n.role} title={n.name} onClick={() => press(n)}><Icon d={sign(n.role)} size={18} /><span className="mlline">{n.name}</span></button>
    </div>;
  })}</>;
}
