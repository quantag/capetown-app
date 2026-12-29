// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef } from 'react';
import { sizeText } from '../lib/disk/disk';
import type { Place } from '../lib/fm/place';
import { PC } from '../lib/pc/files';
import { Box } from './FmBox';

export interface ServerRow { id: string; title: string }
/** The menu of places for one panel: the Disk, a folder of this computer, the servers, and a new one. The arrows and Enter choose, 1 to 9 is a server's own key. */
export function Places({ n, at, places, servers, local, pc, onGo, onAdd, onEdit, onPath, onClose }: { n: number; at: string; places: Record<string, Place>; servers: ServerRow[]; /** This browser can open a folder of the computer. */ local: boolean; /** This account can have a PC on GateCape's server. */ pc: boolean; onGo: (id: string) => void; onAdd: () => void; onEdit: (id: string) => void; /** Types a path, where the place is open. */ onPath?: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const list = [...servers].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  // The line of the place that is open has the focus, or else the first.
  useEffect(() => { (box.current?.querySelector<HTMLElement>('[aria-current]') ?? box.current?.querySelector<HTMLElement>('button'))?.focus(); }, []);
  const row = (id: string, key: string, title: string, small: string) => {
    const p = places[id];
    return <div key={id} className="fmplace"><button name="fm-place" data-place={title} data-id={id} aria-current={id === at || undefined} onClick={() => onGo(id)}><i aria-hidden="true">{key}</i><span className="grow">{title}</span><small>{p ? (p.free != null ? `${sizeText(p.free)} free` : small || 'open') : small}</small></button>
      {servers.some((s) => s.id === id) && <button name="fm-place-edit" data-aside aria-label={`Change ${title}`} title="Change (F4)" onClick={() => onEdit(id)}>{'\u270e'}</button>}</div>;
  };
  return <Box label="Places" className="fmplaces" onClose={onClose} onKey={(e) => {
    const id = (document.activeElement as HTMLElement | null)?.dataset?.id;
    if (e.ctrlKey || e.metaKey) return false;
    if (e.key === 'F4' && id && servers.some((s) => s.id === id)) { onEdit(id); return true; }
    if (e.key === 'Insert' || e.key === '+') { onAdd(); return true; }
    if (e.altKey || e.shiftKey) return false;
    if (/^[1-9]$/.test(e.key) && list[Number(e.key) - 1]) { onGo(list[Number(e.key) - 1].id); return true; }
    if (e.key === '0') { onGo('disk'); return true; }
    return false;
  }}>
    <div ref={box} className="fmpick" data-fm-places={n}>
      <b>{n ? 'Right panel' : 'Left panel'}</b>
      {row('disk', '0', 'Disk', 'in GateCape')}
      {local && row('here', '', 'This computer', 'a folder')}
      {pc && row(PC, '', 'PC', 'not end-to-end encrypted')}
      {list.length > 0 && <hr />}
      {list.map((s, i) => row(s.id, i < 9 ? String(i + 1) : '', s.title, 'SFTP'))}
      <hr />
      <button name="fm-place-add" onClick={onAdd}><i aria-hidden="true">+</i>Add a server (SFTP)</button>
      {onPath && <button name="fm-place-path" onClick={onPath}><i aria-hidden="true">/</i>Type a path</button>}
    </div>
  </Box>;
}
