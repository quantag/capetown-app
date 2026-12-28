// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { CARDS_MAX, nameOf, type Card } from '../lib/contacts/card';
import { loadCards } from '../lib/contacts/store';
import { added, keep, weigh, type Found } from '../lib/contacts/take';
import { parseVcards, textOf } from '../lib/contacts/vcard';
import './contactbook.css';

/**
 * A contact file (.vcf) that lies in a chat: "Add to Contacts". It says who is in the file and what taking it would
 * change, and takes it only when asked. The file is somebody else's: it can add cards and add to cards, never remove
 * or replace anything, and it ties no card to a person of the messenger. It is read on this device; nothing in it is
 * fetched, and nobody in it is looked up.
 */
const VCF_MAX = 5_000_000, CARDS_IN_FILE = 500, SHOWN = 6;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function ContactFile({ name, file, onClose, onShow }: { name: string; file: () => Promise<Blob>; onClose: () => void; /** Leads to Contacts, at this card. */ onShow?: (id?: string) => void }) {
  const [got, setGot] = useState<{ found: Found; have: Card[] } | null>(null);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null), [done, setDone] = useState<Card[] | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      const blob = await file();
      if (blob.size > VCF_MAX) throw new Error('This contact file is too large. A file from a chat can have up to 5 MB.');
      const r = parseVcards(textOf(new Uint8Array(await blob.arrayBuffer())), CARDS_IN_FILE);
      if (!r.cards.length) throw new Error('There is no contact in this file.');
      return { found: { ...r, files: [name] }, have: await loadCards() };
    })().then((g) => on && setGot(g), (e: Error) => on && setError(e.message || 'This file could not be read.'));
    return () => { on = false; };
  }, []);
  const plan = useMemo(() => (got ? weigh(got.found, got.have) : null), [got]);
  // The file is somebody else's. What it would add to a card that is here is named line by line, and taken only when ticked.
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const grows = useMemo(() => (got && plan ? plan.grown.map((g) => { const was = got.have.find((c) => c.id === g.id)!; return { card: g, name: nameOf(was) || nameOf(g), lines: added(was, g, (plan.from.get(g.id) ?? []).some((id) => got.found.photos.has(id))) }; }) : []), [got, plan]);
  const todo = plan ? plan.fresh.length + ticked.size : 0, room = got ? CARDS_MAX - got.have.length : 0;
  const take = async () => {
    if (!got || !plan) return;
    setBusy('Adding…'); setError(null);
    try { setDone(await keep(got.found, { ...plan, grown: plan.grown.filter((g) => ticked.has(g.id)) }, '', setBusy)); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };
  const line = (c: Card) => [nameOf(c), c.phones[0]?.value ?? c.emails[0]?.value ?? c.org].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(', ');
  return (
    <div className="backdrop top ctask" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal confirm ctfile" data-contactfile onClick={(e) => e.stopPropagation()}>
        <p><b>{name}</b></p>
        {!got && !error && <p className="small muted">Reading…</p>}
        {got && plan && done === null && <>
          <ul className="ctfilelist">{got.found.cards.slice(0, SHOWN).map((c) => <li key={c.id}>{line(c)}</li>)}{got.found.cards.length > SHOWN && <li className="muted">and {got.found.cards.length - SHOWN} more</li>}</ul>
          <p className="small" data-fileplan>{[plan.fresh.length ? `${count(plan.fresh.length, 'new card')}` : '', plan.grown.length ? `${plan.grown.length} that you have, to which the file would add` : '', plan.same ? `${plan.same} that you have already, with nothing new` : ''].filter(Boolean).join('; ')}.</p>
          {grows.length > 0 && <div className="ctgrows" data-grows>
            <p className="small"><b>Somebody else wrote this file.</b> Tick only what you know to be right:</p>
            {grows.map((g) => <label key={g.card.id} className="ctgrow" data-grow={g.name}><input type="checkbox" name="vcf-grow" checked={ticked.has(g.card.id)} onChange={(e) => setTicked((t) => { const n = new Set(t); if (e.target.checked) n.add(g.card.id); else n.delete(g.card.id); return n; })} /><span><b>{g.name}</b> would get<ul>{g.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></span></label>)}
          </div>}
          <p className="small muted">The file is read on this device. Nothing of yours is removed or replaced, and nobody in it is looked up or told.</p>
          {plan.fresh.length > room && <p className="error small" role="alert">Contacts holds up to {CARDS_MAX} cards, and there is room for {Math.max(0, room)} more.</p>}
        </>}
        {done !== null && <p role="status" data-filedone>{count(done.length, 'card')} {done.length === 1 ? 'is' : 'are'} in your Contacts now.</p>}
        {error && <p className="error small" role="alert">{error}</p>}
        {got && done === null && todo > 0 && <button name="vcf-add" disabled={!!busy || (plan?.fresh.length ?? 0) > room} onClick={() => void take()}>{busy ?? 'Add to Contacts'}</button>}
        {done !== null && onShow && <button name="vcf-show" onClick={() => onShow(done.length === 1 ? done[0].id : undefined)}>Show in Contacts</button>}
        <button className="secondary" name="vcf-close" disabled={!!busy} onClick={onClose}>{done !== null || !todo ? 'Close' : 'Cancel'}</button>
      </div>
    </div>
  );
}
