// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { GameHead, type GameId } from './GameKit';

/**
 * The windows of all games. A game's program is downloaded when the game is opened for the first time, not with the
 * app: there are many games, and most people play a few. Always import a game's window from here, never from its own
 * file: one direct import anywhere in the messenger puts that game back into the download everybody waits for
 * (e2e/games-later.mjs checks it). A new game is one more line in the list below.
 */

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** After an update of the site the files of the old build are gone, and only a reload brings the new ones. */
async function outdated(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok && ((await res.json()) as { build?: string }).build !== BUILD;
  } catch {
    return false;
  }
}

type Closable = { onClose: () => void };

/** The window of a game whose program comes when it is first shown. Once it is here, the window opens at once. */
export function later<P extends Closable>(game: GameId, load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let ready: ComponentType<P> | undefined;
  return function GameLater(props: P) {
    const [Game, setGame] = useState<ComponentType<P> | undefined>(() => ready);
    const [state, setState] = useState<'quiet' | 'loading' | 'failed' | 'outdated'>('quiet');
    const [tries, setTries] = useState(0);
    useEffect(() => {
      if (Game) return;
      let live = true;
      // Most downloads are over before anybody could read a notice, so it comes only after a moment.
      const slow = setTimeout(() => { if (live) setState('loading'); }, tries ? 0 : 300);
      // The games' own styles come with the first game (ui/games.css), not with the app.
      Promise.all([load(), import('./games.css')]).then(([g]) => g).then(
        (g) => { ready = g; if (live) setGame(() => g); },
        async () => { const old = await outdated(); if (live) setState(old ? 'outdated' : 'failed'); },
      ).finally(() => clearTimeout(slow));
      return () => { live = false; clearTimeout(slow); };
    }, [Game, tries]);
    if (Game) return <Game {...props} />;
    if (state === 'quiet') return null;
    return <Waiting game={game} state={state} tries={tries} onRetry={() => { setState('loading'); setTries((n) => n + 1); }} onClose={props.onClose} />;
  };
}

function Waiting({ game, state, tries, onRetry, onClose }: { game: GameId; state: 'loading' | 'failed' | 'outdated'; tries: number; onRetry: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  // A browser may remember a failed download until the page is loaded anew, so the second failure offers that.
  const reload = state === 'outdated' || (state === 'failed' && tries > 0);
  return (
    <div className="backdrop top" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" className={`modal gamemodal gamedialog g-${game}`} data-gameload={state} onClick={(e) => e.stopPropagation()}>
        <GameHead dialog game={game} title={state === 'loading' ? 'Loading the game' : state === 'outdated' ? 'GateCape was updated' : 'The game did not load'} fame={false} onClose={onClose} />
        <div className="body">
          <p role="status">{state === 'loading' ? 'One moment. A game is downloaded the first time you open it.' : state === 'outdated' ? 'Reload GateCape to get the new version of the game.' : 'A game is downloaded the first time you open it, and that needs a connection. Check it and try again.'}</p>
          {state !== 'loading' && (
            <div className="gameacts">
              {state === 'failed' && <button name="game-retry" onClick={onRetry}>Try again</button>}
              {reload && <button name="game-reload" className={state === 'failed' ? 'secondary' : undefined} onClick={() => location.reload()}>Reload GateCape</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const Doubles = later('doubles', () => import('./Doubles').then((m) => m.Doubles));
export const Mines = later('mines', () => import('./Mines').then((m) => m.Mines));
export const Bricks = later('bricks', () => import('./Bricks').then((m) => m.Bricks));
export const Sudoku = later('sudoku', () => import('./Sudoku').then((m) => m.Sudoku));
export const Maze = later('maze', () => import('./Maze').then((m) => m.Maze));
export const Blocks = later('blocks', () => import('./Blocks').then((m) => m.Blocks));
export const Claim = later('claim', () => import('./Claim').then((m) => m.Claim));
export const SkyGuard = later('skyguard', () => import('./SkyGuard').then((m) => m.SkyGuard));
export const Fives = later('fives', () => import('./Fives').then((m) => m.Fives));
export const Solitaire = later('solitaire', () => import('./Solitaire').then((m) => m.Solitaire));
export const Python = later('python', () => import('./Python').then((m) => m.Python));
export const Rooftops = later('rooftops', () => import('./Rooftops').then((m) => m.Rooftops));
export const Cellars = later('cellars', () => import('./Cellars').then((m) => m.Cellars));
export const Crates = later('crates', () => import('./Crates').then((m) => m.Crates));
export const Salvo = later('salvo', () => import('./Salvo').then((m) => m.Salvo));
export const Buggies = later('buggies', () => import('./Buggies').then((m) => m.Buggies));
export const Rotors = later('rotors', () => import('./Rotors').then((m) => m.Rotors));
export const Pit = later('pit', () => import('./Pit').then((m) => m.Pit));
export const Coconuts = later('coconuts', () => import('./Coconuts').then((m) => m.Coconuts));
export const HomeGuard = later('homeguard', () => import('./HomeGuard').then((m) => m.HomeGuard));
export const Penguins = later('penguins', () => import('./Penguins').then((m) => m.Penguins));
export const Fashion = later('fashion', () => import('./Fashion').then((m) => m.Fashion));
export const Hanoi = later('hanoi', () => import('./Hanoi').then((m) => m.Hanoi));
export const Ahoy = later('ahoy', () => import('./Ahoy').then((m) => m.Ahoy));
export const Bomber = later('bomber', () => import('./Bomber').then((m) => m.Bomber));
export const Volley = later('volley', () => import('./Volley').then((m) => m.Volley));
export const Builder = later('builder', () => import('./Builder').then((m) => m.Builder));
export const Empires = later('empires', () => import('./Empires').then((m) => m.Empires));
export const Kingdoms = later('kingdoms', () => import('./Kingdoms').then((m) => m.Kingdoms));
export const Preferans = later('preferans', () => import('./Preferans').then((m) => m.Preferans));
export const Trains = later('trains', () => import('./Trains').then((m) => m.Trains));
export const Pizza = later('pizza', () => import('./Pizza').then((m) => m.Pizza));
