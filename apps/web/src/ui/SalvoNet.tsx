// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine, type Message } from '../lib/engine';
import { getMessage } from '../lib/storage';
import { netSeed } from '../lib/games/salvoNet';
import { countPlayLater } from '../lib/plays';
import { useEngine } from './App';
import { BoardTalk } from './BoardTalk';
import { Salvo } from './gameWindows';

/**
 * Salvo with the other person of a chat, each at their own device. The card and the moves are the same kind of
 * end-to-end encrypted messages as a game of Chess (lib/games/index.ts); this only hands them to the Salvo window.
 * The person the card names as first ("white") plays the blue team and fires first.
 */
export function SalvoNet({ msgId, onClose }: { msgId: string; onClose: () => void }) {
  const version = useEngine();
  const [m, setM] = useState<Message | null>(null);
  useEffect(() => { getMessage<Message>(msgId).then((x) => setM(x ?? null)).catch(() => setM(null)); }, [msgId, version]);
  useEffect(() => { engine.gameNudge(msgId).catch(() => {}); }, [msgId]);
  const g = m?.game, c = m ? engine.conversations.get(m.conv) : undefined;
  if (!m || !g || g.kind !== 'salvo' || !c) return null;
  const me = engine.me!.id, other = c.userIds.find((u) => u !== me) ?? '', them = engine.nameOf(other);
  const text = !g.over ? '' : g.over.why === 'resign' ? (g.over.winner === me ? `${them} gave up.` : 'You gave up.') : g.over.why === 'left' ? 'The battle was called off.' : g.over.why === 'double' ? 'You both started a game at the same moment; the other one counts.' : g.over.why === 'limit' ? 'Too many turns: a draw.' : '';
  return <Salvo onClose={onClose} talk={<BoardTalk c={c} msgId={msgId} over={!!g.over} where="in the battle" />} net={{
    seed: netSeed(g), moves: g.moves, seat: g.white === me ? 0 : 1, them,
    over: g.over ? { winner: g.over.winner ? (g.over.winner === me ? 'me' : 'them') : undefined, text } : undefined,
    // The first shot begins the battle: it counts once, for both.
    send: (mv) => engine.gameMove(msgId, mv).then((r) => { if (!g.moves.length) countPlayLater('salvo'); return r; }),
    resign: () => { engine.gameAct(msgId, 'resign').catch(() => {}); },
  }} />;
}
