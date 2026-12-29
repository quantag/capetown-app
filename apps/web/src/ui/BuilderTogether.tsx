// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { IsleHost, IsleVisit, type Listed, type Terms, type Together } from '../lib/builderSession';
import { engine, type Conversation, type Message } from '../lib/engine';
import type { Game } from '../lib/games/builder';
import { ISLE } from '../lib/games/race';
import { sfx } from '../lib/gameSound';
import { getMessage } from '../lib/storage';
import { GameTalk } from './GameTalk';
import { RacePicker } from './Race';
import { ReportDialog } from './Report';
import { FRIENDS } from './builder3d/view';

/**
 * The part of Builder that is about other people: opening the island in a chat, who is here, letting somebody in and
 * putting somebody out, and the chat and voice of the game. It is loaded only in the messenger and only when it is
 * needed; the game itself (ui/Builder.tsx) also runs on the public pages, where there is nobody to play with.
 */
export interface Chats { title: (c: Conversation) => string; photo: (c: Conversation) => string | undefined }

/** Puts the card into the chat and opens the island to whoever takes it. */
export async function openIsle(conv: string, g: Game, onChange: () => void): Promise<IsleHost> {
  const m = await getMessage<Message>(await engine.startRace(conv, ISLE)); if (!m?.race) throw new Error('The invitation could not be sent.');
  return new IsleHost(conv, m.race, g, onChange);
}
export const visitIsle = (m: Message, onChange: () => void, onTerms: (t: Terms) => void) => new IsleVisit(m.conv, m.race!, m.from, onChange, onTerms);

export function PickChat({ title, photo, onPick, onClose }: Chats & { onPick: (c: Conversation) => void; onClose: () => void }) { return <RacePicker track={ISLE} title={title} photo={photo} onPick={onPick} onClose={onClose} />; }

/** Somebody stands at the shore: shown over the picture until the owner has answered. */
export function Knock({ s, keys }: { s: IsleHost; keys: boolean }) {
  const p = s.asking()[0]; if (!p) return null;
  return <div className="buknock" role="alertdialog" aria-label={`${p.name} wants to come`} data-buknock={p.user} onPointerDown={(e) => e.stopPropagation()}><b>{p.name} wants to come</b><span><button name="bu-let-in" onClick={() => { sfx('join'); s.letIn(p.id); }}>Let in{keys && ' (Y)'}</button><button name="bu-refuse" className="secondary" onClick={() => { sfx('tap'); s.refuse(p.id); }}>No{keys && ' (N)'}</button></span></div>;
}

const STATES: Record<Listed['state'], string> = { owner: 'the owner', in: 'plays', coming: 'is coming', asks: 'wants to come', watch: 'only watches' };
/** Who is here, and what the owner lets them do. */
export function Crowd({ s, onStop, onClose, onUndone }: { s: Together; onStop: () => void; onClose: () => void; onUndone: (n: number, name: string) => void }) {
  const [sure, setSure] = useState<{ what: 'out' | 'block' | 'undo'; user: string } | null>(null);
  const [report, setReport] = useState('');
  const me = engine.me?.id, list = s.list(), name = (u: string) => engine.nameOf(u), left = s.host ? [...s.did].filter(([u, m]) => m.size && !list.some((p) => p.user === u)).map(([u]) => u) : [];
  const block = (u: string) => { void engine.block(u).catch(() => {}); if (s.host) s.putOut(u, true); else if (u === s.owner.split(':')[0]) s.close(); };
  const ask = sure && <div className="busure" role="alertdialog" data-busure={sure.what}>
    <p>{sure.what === 'out' ? <><b>Put {name(sure.user)} out?</b> {name(sure.user)} can no longer play or write here, and the voice call ends for everybody. As a member of this chat they may still be able to watch.</>
      : sure.what === 'block' ? <><b>Block {name(sure.user)}?</b> You get no more messages and calls from {name(sure.user)}{s.host ? ', they leave your island, and their bag here is thrown away' : ''}. In a group you share they may still be able to watch.</>
        : <><b>Undo what {name(sure.user)} changed?</b> Every cube that is still as {name(sure.user)} left it becomes what it was before.</>}</p>
    <button name="bu-sure" className="danger" onClick={() => { const u = sure.user; setSure(null); if (sure.what === 'undo') { if (s.host) onUndone(s.undo(u), name(u)); } else if (sure.what === 'block') block(u); else if (s.host) s.putOut(u); }}>{sure.what === 'out' ? 'Put out' : sure.what === 'block' ? 'Block' : 'Undo it'}</button><button name="bu-unsure" className="secondary" onClick={() => setSure(null)}>Back</button>
  </div>;
  const can = (u: string) => s.host && !!s.did.get(u)?.size;
  return (
    <div className="bubag bucrowd" data-bucrowd={s.phase} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bucard" role="dialog" aria-label="Who is here">
        <header><b>{s.host ? 'Your island is open' : `${s.name}'s island`}</b><button name="bu-crowd-close" onClick={onClose}>Back</button></header>
        <div className="bufolk">
          {s.host && s.phase === 'joining' && <p>Opening your island…</p>}
          <ul>{list.map((p) => <li key={p.id} data-folk={p.state} data-user={p.user}>
            <i style={{ background: p.n >= 0 ? FRIENDS[p.n] : 'transparent' }} /><b>{p.name}</b><span className="muted small">{STATES[p.state]}</span>
            {p.user !== me && <span className="buacts">
              {s.host && p.state === 'asks' && <><button name="bu-list-in" onClick={() => s.letIn(p.id)}>Let in</button><button className="secondary" name="bu-list-no" onClick={() => s.refuse(p.id)}>No</button></>}
              {can(p.user) && <button className="secondary" name="bu-undo" onClick={() => setSure({ what: 'undo', user: p.user })}>Undo</button>}
              {s.host && (p.state === 'in' || p.state === 'coming') && <button className="secondary" name="bu-out" onClick={() => setSure({ what: 'out', user: p.user })}>Put out</button>}
              <button className="secondary" name="bu-block" onClick={() => setSure({ what: 'block', user: p.user })}>Block</button><button className="secondary" name="bu-report" onClick={() => setReport(p.user)}>Report</button>
            </span>}</li>)}
            {left.map((u) => <li key={u} data-folk="left" data-user={u}><i /><b>{name(u)}</b><span className="muted small">has left</span><span className="buacts"><button className="secondary" name="bu-undo" onClick={() => setSure({ what: 'undo', user: u })}>Undo</button></span></li>)}
          </ul>
          {ask}
          {s.host ? <>
            <label className="checkrow"><input type="checkbox" name="bu-may-build" checked={s.rights.build} onChange={(e) => s.allow('build', e.target.checked)} /> <span>Guests may dig and build</span></label>
            <label className="checkrow"><input type="checkbox" name="bu-may-open" checked={s.rights.chests} onChange={(e) => s.allow('chests', e.target.checked)} /> <span>Guests may open my chests</span></label>
            <p className="muted small">They see your island and everything you built on it, and could keep a copy. Everybody in the chat can watch. The island stands still while this window is hidden. When the visit is over, the menu offers to put the island back as it was before.</p>
          </> : <p className="muted small">{s.rights.build ? 'You may dig and build here.' : 'You may look round here; building is switched off just now.'} {s.rights.chests ? 'The chests are open to you.' : 'The chests stay shut, except your own.'} Your bag stays on this island for the next visit.</p>}
          {s.room && <GameTalk room={s.room} where="on the island" />}
        </div>
        <button name="bu-stop" className="secondary" onClick={onStop}>{s.host ? 'Close the island for others' : 'Leave the island'}</button>
      </div>
      {report && <ReportDialog userId={report} lines={(s.room?.lines ?? []).filter((l) => !l.mine && l.from.split(':')[0] === report).map((l) => ({ id: String(l.n), text: l.text, at: l.at }))} onClose={() => setReport('')} />}
    </div>
  );
}
