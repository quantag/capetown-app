// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, schedJoinable, type Conversation, type Message } from '../lib/engine';
import { fmtWhen } from './Schedule';
import { useEngine } from './App';
import { Avatar } from './Avatar';
import { I, Icon } from './icons';
import { convAvatar, convTitle, fmtTime } from './Main';
import { go, openProfile } from './profileBus';

/** Recent calls (from the call messages in each chat). Tap to call back. */
export function Calls({ onCall, onOpen }: { onCall: (convId: string, video: boolean) => void; onOpen?: (convId: string, msgId: string) => void }) {
  const version = useEngine();
  const [calls, setCalls] = useState<{ conv: Conversation; msg: Message }[] | null>(null);
  const [upcoming, setUpcoming] = useState<{ conv: Conversation; m: Message }[]>([]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    engine.recentCalls().then(setCalls).catch(() => setCalls([]));
    engine.upcomingCalls().then(setUpcoming).catch(() => setUpcoming([]));
  }, [version, now]);
  return (
    <div className="pagebody">
      <div className="group"><button className="rowbtn" name="opencalendar" onClick={() => go({ to: 'calendar' })}><Icon d={I.clock} size={22} /><span className="grow">Calendar</span><span className="chev"><Icon d={I.chevron} size={18} /></span></button></div>
      {upcoming.length > 0 && (
        <>
          <h5 className="grouptitle">Upcoming</h5>
          <div className="group upcoming">
            {upcoming.map(({ conv, m }) => (
              <div key={m.id} className="item callitem">
                <span className="clickable" onClick={() => onOpen?.(conv.id, m.id)}><Avatar name={convTitle(conv)} src={convAvatar(conv)} size={40} group={conv.kind === 'group'} /></span>
                <div className="grow clickable" onClick={() => onOpen?.(conv.id, m.id)}>
                  <div className="title">{convTitle(conv)}</div>
                  <div className="muted small"><Icon d={I.clock} size={13} stroke={2.2} /> {fmtWhen(m.sched!.when)}{m.sched!.topic ? ` · ${m.sched!.topic}` : ''}</div>
                </div>
                {schedJoinable(m.sched!, now) && !conv.left
                  ? <button className="primary small" name="upjoin" onClick={() => onCall(conv.id, m.sched!.video)}>Join</button>
                  : <span className="muted"><Icon d={m.sched!.video ? I.video : I.phone} size={20} /></span>}
              </div>
            ))}
          </div>
        </>
      )}
      {calls && calls.length === 0 && upcoming.length === 0 && <p className="groupnote center">No calls yet. Start one from a chat or from Contacts.</p>}
      {calls && calls.length > 0 && (
        <div className="group">
          {calls.map(({ conv, msg }) => (
            <div key={msg.id} className="item callitem">
              <span className="clickable" onClick={() => {
                const other = conv.kind === 'direct' ? conv.userIds.find((u) => u !== engine.me?.id) : undefined;
                if (other) openProfile(other);
              }}><Avatar name={convTitle(conv)} src={convAvatar(conv)} size={40} group={conv.kind === 'group'} /></span>
              <div className="grow">
                <div className="title">{convTitle(conv)}</div>
                <div className="muted small">
                  <span className={msg.mine ? 'out' : 'in'}><Icon d={msg.mine ? I.outgoing : I.incoming} size={13} stroke={2.4} /></span>{' '}
                  {msg.mine ? 'Outgoing' : `Incoming${conv.kind === 'group' ? ` from ${engine.nameOf(msg.from)}` : ''}`} · {msg.call?.mode ? `${msg.call.mode} ` : ''}{msg.call?.video ? 'video' : 'voice'} · {fmtTime(msg.at)}
                </div>
              </div>
              {!conv.left && (
                <button className="round small" title={msg.call?.video ? 'Video call' : 'Call'} onClick={() => onCall(conv.id, !!msg.call?.video)}>
                  <Icon d={msg.call?.video ? I.video : I.phone} size={20} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
