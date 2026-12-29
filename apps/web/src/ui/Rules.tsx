// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { siteGame } from '../lib/gamesSite';
import { sfx } from '../lib/gameSound';
import { markOpened } from '../lib/opened';
import { RULES } from '../lib/games/rules';
import { CardArt } from './cardArt';
import type { GameId } from './GameKit';

/**
 * The first time a person opens a game on this device, a paper scroll tells its rules in three lines. The game
 * itself starts only when the scroll is put away, so no clock, chaser or falling piece runs while they read.
 * Which games were told already is kept in localStorage, shared by the messenger and the public games pages.
 */
const KEY = 'capetown.rules';
const told = new Set<string>();
try { for (const id of (localStorage.getItem(KEY) ?? '').split(' ')) if (id) told.add(id); } catch { /* no storage here: told once per visit */ }

// The browser tests open games by the dozen; on the development server they meet no scroll unless they ask for it.
const QUIET = import.meta.env.DEV && navigator.webdriver && !(window as unknown as { __rules?: boolean }).__rules;

function tell(id: GameId) {
  told.add(id);
  // Another window may have added games since this one read the list.
  try { localStorage.setItem(KEY, [...new Set([...(localStorage.getItem(KEY) ?? '').split(' ').filter(Boolean), ...told])].join(' ')); } catch { /* told once per visit then */ }
}

/** Shows the scroll in place of `children` until it is put away; after that, and ever after, just `children`. */
export function RulesFirst({ game, children }: { game: GameId; children: () => ReactNode }) {
  const [open, setOpen] = useState(() => !QUIET && !told.has(game));
  if (!open) return <>{children()}</>;
  return <Scroll game={game} onDone={() => { tell(game); sfx('flip'); setOpen(false); }} />;
}

/** A game's window with the scroll before it. Every game in GameId is exported through this. */
export function withRules<P extends object>(game: GameId, Game: ComponentType<P>) {
  return function GameWithRules(props: P) {
    return <RulesFirst game={game}>{() => <Game {...props} />}</RulesFirst>;
  };
}

function Scroll({ game, onDone }: { game: GameId; onDone: () => void }) {
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  // Whoever reads this and goes back has been here: the village need not tell them at the door what the game is.
  useEffect(() => { markOpened('g', game); }, [game]);
  const r = RULES[game], touch = matchMedia('(hover: none), (pointer: coarse)').matches;
  const how = typeof r.how === 'string' ? r.how : touch ? r.how.touch : r.how.keys;
  return (
    <div className="backdrop top" onClick={onDone}>
      <div className={`rscroll g-${game}`} translate="yes" role="dialog" aria-modal="true" aria-labelledby="rscroll-name" data-rules={game} onClick={(e) => e.stopPropagation()}>
        <i className="rrod" aria-hidden="true" />
        <div className="rpaper">
          <CardArt game={game} />
          <h2 id="rscroll-name">{siteGame(game)?.name}</h2>
          <dl>
            <dt>Goal</dt><dd>{r.goal}</dd>
            <dt>How to play</dt><dd>{how}</dd>
            <dt>Good to know</dt><dd>{r.mind}</dd>
          </dl>
          <button ref={go} name="rules-ok" onClick={onDone}>Play</button>
        </div>
        <i className="rrod" aria-hidden="true" />
      </div>
    </div>
  );
}
