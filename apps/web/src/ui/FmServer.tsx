// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import type { Answer, Question } from '../lib/ssh/client';
import { change, loadBook, type Book, type HostKey, type Server } from '../lib/ssh/store';
import { onToolsArrived } from '../lib/tools/changed';
import { Edit, Fills, HostAsk, Keys, Prompt } from './SshServer';

/**
 * What FM needs of the SSH client's windows: the form of a server, and the questions while one is connected. A server
 * added here is one of the SSH client too, and the other way round. The check of the device is not offered here
 * (Safety stays off), so a password or a key goes into the Vault or is not kept.
 */
export function ServerForm({ id, via, onSaved, onClose }: { /** The server to change; none: a new one. */ id?: string; /** The VPN profile that is chosen when the form opens. */ via?: string; onSaved: (s: Server) => void; onClose: () => void }) {
  const [book, setBook] = useState<Book | null>(null), [keys, setKeys] = useState(false);
  useEffect(() => { const read = () => { void loadBook().then(setBook, onClose); }; read(); return onToolsArrived(read); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (f: (b: Book) => void) => setBook(await change(f));
  if (!book) return null;
  return <Fills.Provider value={undefined}><div className="fmserver">
    <Edit book={book} server={book.servers.find((s) => s.id === id) ?? null} via={via} save={save} onSaved={onSaved} onKeys={() => setKeys(true)} onBack={onClose} onClose={onClose} />
    {keys && <Keys book={book} save={save} onBack={() => setKeys(false)} onClose={() => setKeys(false)} />}
  </div></Fills.Provider>;
}

export type Asked = { q: Question; done: (a: Answer | null) => void } | { server: Server; now: HostKey; was?: HostKey; done: (ok: boolean) => void };
export function ServerAsk({ asked }: { asked: Asked }) {
  return <div className="fmserver">{'q' in asked
    ? <Prompt key={asked.q.title + (asked.q.error ?? '')} q={asked.q} onDone={asked.done} />
    : <HostAsk server={asked.server} now={asked.now} was={asked.was} onDone={asked.done} />}</div>;
}
