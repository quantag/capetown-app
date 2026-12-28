// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Diff } from '../lib/git/diff';
import type { CommitInfo } from '../lib/git/types';
import { dateTime } from '../lib/time';

/** The parts that Git's window and its example on the public pages (GitTry.tsx) draw alike. Everything a repository says is shown as text. */
export const G = {
  mark: <><circle cx="7" cy="5.500" r="2.200" /><circle cx="7" cy="18.500" r="2.200" /><circle cx="17" cy="9" r="2.200" /><path d="M7 7.700v8.600M17 11.200c0 3.300-3.500 3.600-6.500 4.300-1.500.400-2.600.800-3.200 1.600" /></>,
  down: <path d="M12 4v13M6.500 12l5.500 5.500 5.500-5.500" />,
  up: <path d="M12 20V7M6.500 12 12 6.500l5.500 5.500" />,
  dir: <path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  file: <><path d="M7 3.500h7l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500z" /><path d="M14 3.500V8h4" /></>,
  more: <path d="M5.500 12h.01M12 12h.01M18.500 12h.01" strokeWidth="3" />,
  again: <path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4.500v4h-4" />,
};
export type Kind = 'changed' | 'new' | 'gone';
export const KIND: Record<Kind, [string, string]> = { changed: ['M', 'Changed'], new: ['A', 'New'], gone: ['D', 'Deleted'] };
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const Sign = ({ kind }: { kind: Kind }) => <i className={`gtk gt${kind}`} title={KIND[kind][1]} aria-label={KIND[kind][1]}>{KIND[kind][0]}</i>;

/** A path with its last part in front of the eye. */
export function Path({ path }: { path: string }) { const cut = path.lastIndexOf('/') + 1; return <span className="gtpath" title={path}><b>{path.slice(cut)}</b>{cut > 0 && <span className="small muted">{path.slice(0, cut - 1)}</span>}</span>; }

export function DiffView({ d }: { d: Diff }) {
  if ('why' in d) return <p className="gtempty muted" data-nodiff>{d.why === 'binary' ? 'This is not a text file, so its lines cannot be compared.' : 'This file is too large to be compared here.'}</p>;
  if (!d.rows.length) return <p className="gtempty muted" data-nodiff>The content is the same.</p>;
  return (
    <div className="gtdiff" data-diff>
      <table><tbody>{d.rows.map((r, i) => (
        <tr key={i} className={r.k === '+' ? 'add' : r.k === '-' ? 'del' : r.k === '@' ? 'cut' : ''}>
          <td className="n" aria-hidden="true">{r.a ?? ''}</td><td className="n" aria-hidden="true">{r.b ?? ''}</td><td className="k">{r.k === '@' ? '' : r.k}</td><td className="t">{r.k === '@' ? '⋯' : r.t || ' '}</td>
        </tr>
      ))}</tbody></table>
      {d.cut && <p className="small muted">There is more; only the beginning is shown.</p>}
    </div>
  );
}
export function CommitRow({ c, on, here, onPick }: { c: CommitInfo; on: boolean; here?: boolean; onPick: () => void }) {
  return (
    <button className={`gtrow gtcommit${on ? ' on' : ''}`} name="git-commit" data-commit={c.oid.slice(0, 7)} onClick={onPick}>
      <span className="grow"><b className="gtline">{c.message.split('\n')[0] || '(no message)'}</b><span className="small muted gtline">{c.name}, {dateTime(c.at)}</span></span>
      {here && <span className="gtnew small" title="Not sent to the server yet">new</span>}<code className="small muted">{c.oid.slice(0, 7)}</code>
    </button>
  );
}
