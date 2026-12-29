// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { engine, type Conversation } from '../lib/engine';
import { openRoom, type GameRoom } from '../lib/gameRoom';
import { GameTalk } from './GameTalk';
import { I, Icon } from './icons';

/**
 * The room of a game for two that lives in a chat (a board, a battle): a chat and a voice call for the two while
 * they both have the game open. Being in the room shows the other one that I am at the game now, so the window
 * joins by itself only where my being here may be shown (engine.gameRoomAllowed); else by a press on a button
 * that says so. `where` names the place in words ("at the board").
 */
export function BoardTalk({ c, msgId, over, where }: { c: Conversation; msgId: string; over: boolean; where: string }) {
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [talk, setTalk] = useState<'' | 'asked' | 'failed'>('');
  const had = useRef(false);
  const mayShow = engine.gameRoomAllowed(c);
  const want = !c.left && (talk === 'asked' || (mayShow && talk !== 'failed' && (!over || had.current)));
  const convId = c.id;
  useEffect(() => {
    if (!want) return;
    let live = true, mine: GameRoom | null = null;
    openRoom(convId, msgId).then((r) => { if (!live) { r.close(); return; } mine = r; had.current = true; setRoom(r); }).catch(() => { if (live) setTalk((t) => (t === 'asked' ? 'failed' : t)); });
    return () => { live = false; mine?.close(); setRoom(null); };
  }, [want, convId, msgId]);
  if (room && !room.closed) return <GameTalk room={room} where={where} />;
  if (over || c.left || mayShow || talk === 'asked') return null;
  const other = c.userIds.find((u) => u !== engine.me?.id) ?? '';
  return (
    <div className="gtalk gtask" translate="no">
      <button type="button" name="talk-open" className="gtbtn" onClick={() => setTalk('asked')}><Icon d={I.chats} size={18} stroke={2} /><span>Chat and call {where}</span></button>
      <span className="small muted">{talk === 'failed' ? 'Could not connect. Try again later.' : `${engine.nameOf(other)} will see that you are here.`}</span>
    </div>
  );
}
