// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { engine, unreadOf, FOLDERS_MAX, FOLDER_NAME_MAX, type Conversation } from '../lib/engine';
import { useEngine } from './App';
import { I, Icon } from './icons';

/** Unread messages in a folder: chats that are archived or left don't count, as in the list itself. */
export function folderUnread(chats: string[]): number {
  let n = 0;
  for (const id of chats) { const c = engine.conversations.get(id); if (c && !c.archived && !c.left && !c.hidden) n += unreadOf(c); }
  return n;
}

/** The tabs above the chat list: All, then one per folder, each with its unread count. */
export function FolderTabs({ active, onPick, onManage, allUnread }: { active: string | null; onPick: (id: string | null) => void; onManage: () => void; allUnread: number }) {
  useEngine();
  if (!engine.folders.length) return null;
  return (
    <div className="foldertabs" role="tablist" onContextMenu={(e) => { e.preventDefault(); onManage(); }}>
      <button role="tab" aria-selected={active === null} className={active === null ? 'on' : ''} onClick={() => onPick(null)}>All{allUnread > 0 && <span className="badge">{allUnread}</span>}</button>
      {engine.folders.map((f) => {
        const n = folderUnread(f.chats);
        return <button key={f.id} role="tab" aria-selected={active === f.id} className={active === f.id ? 'on' : ''} onClick={() => onPick(f.id)}>{f.name}{n > 0 && <span className="badge">{n}</span>}</button>;
      })}
      <button className="foldersedit" aria-label="Edit folders" title="Edit folders" onClick={onManage}><Icon d={I.edit} size={16} /></button>
    </div>
  );
}

/**
 * With a chat: tick the folders it is in, or make a new one for it. Without: rename and delete folders.
 * Deleting a folder never deletes chats.
 */
export function FolderDialog({ conv, title, onClose }: { conv?: Conversation; title?: string; onClose: () => void }) {
  useEngine();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = (p: () => Promise<void>) => { try { p().then(() => setErr(null)).catch((e) => setErr(e.message)); } catch (e: any) { setErr(e.message); } };
  const add = () => run(() => engine.newFolder(name, conv?.id).then(() => setName('')));
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal folderdialog" onClick={(e) => e.stopPropagation()}>
        <header><b>{conv ? 'Add to Folder' : 'Folders'}</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {conv && <p className="small muted">{title}</p>}
          {engine.folders.length === 0 && <p className="small muted">No folders yet. A folder is your own way of sorting chats; a chat can be in several. Only you see them.</p>}
          <ul className="folderlist">
            {engine.folders.map((f) => (
              <li key={f.id}>
                {renaming?.id === f.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); run(() => engine.setFolders(engine.folders.map((x) => (x.id === f.id ? { ...x, name: renaming.name } : x))).then(() => setRenaming(null))); }}>
                    <input name="foldername" autoFocus maxLength={FOLDER_NAME_MAX} value={renaming.name} onChange={(e) => setRenaming({ id: f.id, name: e.target.value })} />
                    <button disabled={!renaming.name.trim()}>Save</button>
                  </form>
                ) : (
                  <>
                    {conv
                      ? <label><input type="checkbox" name={`in-${f.name}`} checked={f.chats.includes(conv.id)} onChange={(e) => run(() => engine.toggleInFolder(f.id, conv.id, e.target.checked))} /> <span className="grow">{f.name}</span></label>
                      : <span className="grow">{f.name} <span className="muted small">{f.chats.filter((c) => engine.conversations.has(c)).length} chats</span></span>}
                    <button className="round flat" aria-label={`Rename ${f.name}`} title="Rename" onClick={() => setRenaming({ id: f.id, name: f.name })}><Icon d={I.edit} size={18} /></button>
                    <button className="round flat dangertext" aria-label={`Delete ${f.name}`} title="Delete folder (chats stay)" onClick={() => run(() => engine.setFolders(engine.folders.filter((x) => x.id !== f.id)))}><Icon d={I.trash} size={18} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {engine.folders.length < FOLDERS_MAX && (
            <form className="newfolder" onSubmit={(e) => { e.preventDefault(); add(); }}>
              <input name="newfolder" placeholder="New folder" maxLength={FOLDER_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
              <button disabled={!name.trim()}>{conv ? 'Create and add' : 'Create'}</button>
            </form>
          )}
          {err && <p className="error small">{err}</p>}
        </div>
      </div>
    </div>
  );
}
