// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState, type ComponentType, type MouseEvent } from 'react';
import { OPEN, COPYRIGHT, SOURCE_URL } from '../lib/site';
import { CHALLENGE_TEXT, CHALLENGE_TITLE, GAMES_HEAD, GAMES_LEAD, GAMES_MORE_BUTTON, GAMES_MORE_TEXT, GAMES_MORE_TITLE, GAMES_ONE_TITLE, GAMES_PATH, GAMES_PRIVATE, GAMES_SEO_TITLE, GAMES_TWO_TITLE, SITE_GAMES, gamePath, gameSeoTitle, gameShot, siteGame, type SiteGame, type SiteGameId } from '../lib/gamesSite';
import type { GameKind } from '../lib/games';
import { GameHead } from './GameKit';
import { I, Icon } from './icons';

/**
 * The public games pages. /games/ lists the games; /games/<id>/ is the same list with that game open over it, so
 * every game has an address of its own that can be sent to someone and found by a search engine (the build writes
 * a real HTML file for each, see vite.config.ts). Each game's program is loaded only when the game is opened.
 */
type OneProps = { onClose: () => void; onChallenge?: () => void };
const one = (load: () => Promise<ComponentType<any>>) => lazy(() => load().then((c) => ({ default: c as ComponentType<OneProps> })));
const ONE: Partial<Record<SiteGameId, ComponentType<OneProps>>> = {
  doubles: one(() => import('./Doubles').then((m) => m.Doubles)),
  mines: one(() => import('./Mines').then((m) => m.Mines)),
  bricks: one(() => import('./Bricks').then((m) => m.Bricks)),
  sudoku: one(() => import('./Sudoku').then((m) => m.Sudoku)),
  maze: one(() => import('./Maze').then((m) => m.Maze)),
  blocks: one(() => import('./Blocks').then((m) => m.Blocks)),
  claim: one(() => import('./Claim').then((m) => m.Claim)),
  skyguard: one(() => import('./SkyGuard').then((m) => m.SkyGuard)),
  fives: one(() => import('./Fives').then((m) => m.Fives)),
  solitaire: one(() => import('./Solitaire').then((m) => m.Solitaire)),
  python: one(() => import('./Python').then((m) => m.Python)),
  rooftops: one(() => import('./Rooftops').then((m) => m.Rooftops)),
  cellars: one(() => import('./Cellars').then((m) => m.Cellars)),
  crates: one(() => import('./Crates').then((m) => m.Crates)),
  salvo: one(() => import('./Salvo').then((m) => m.Salvo)),
};
const LocalBoard = lazy(() => import('./LocalBoard').then((m) => ({ default: m.LocalBoard })));

/** Which game the address names: /games/mines/ is 'mines'; the list, or anything unknown, is null. */
const fromPath = (): SiteGameId | null => siteGame(/^\/games\/([a-z]+)\/?$/.exec(location.pathname)?.[1])?.id ?? null;

export function GamesSite() {
  const [id, setId] = useState<SiteGameId | null>(fromPath);
  const [invite, setInvite] = useState(false);
  const game = siteGame(id);
  useEffect(() => {
    const onPop = () => { setInvite(false); setId(fromPath()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { document.title = game ? gameSeoTitle(game) : GAMES_SEO_TITLE; }, [game]);
  const go = (next: SiteGameId | null) => {
    const path = next ? gamePath(next) : GAMES_PATH;
    if (location.pathname !== path) history.pushState(null, '', path);
    setInvite(false); setId(next);
  };
  // A plain click opens the game here; a click for a new tab or window is left to the browser.
  const open = (g: SiteGame) => (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(g.id);
  };
  const card = (g: SiteGame) => (
    <a key={g.id} className={`lgame gplay g-${g.id}`} href={gamePath(g.id)} data-game={g.id} onClick={open(g)}>
      <img src={gameShot(g.id)} alt={`Screenshot of ${g.name}`} width={812} height={812} loading="lazy" />
      <span className="gplayrow"><span className="gmark" aria-hidden="true"><Icon d={I[g.id]} size={20} stroke={2} /></span><h3>{g.name}</h3><span className="gplaybtn">Play</span></span>
      <p>{g.lead}</p>
    </a>
  );
  const One = id ? ONE[id] : undefined;
  return (
    <div className="landing gsite">
      <header className="lhead">
        <div className="lwrap">
          <a className="lbrand" href="/"><img src="/icon-192.png" width={32} height={32} alt="" />CapeTown</a>
          <nav>
            <a href={GAMES_PATH} aria-current="page" onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(null); } }}>Games</a>
            <a href="/">Messenger</a>
          </nav>
        </div>
      </header>

      <section className="lhero ghero">
        <div className="lwrap">
          <p className="leyebrow">CapeTown Games</p>
          <h1>{GAMES_HEAD}</h1>
          <p className="llead">{GAMES_LEAD}</p>
          <ul className="lchips">
            <li><Icon d={I.user} size={16} />No account</li>
            <li><Icon d={I.tick} size={16} />No ads</li>
            <li><Icon d={I.devices} size={16} />Phone or computer</li>
          </ul>
        </div>
      </section>

      <section className="lsec lgames gsec">
        <div className="lwrap">
          <h2>{GAMES_ONE_TITLE}</h2>
          <div className="lgamegrid">{SITE_GAMES.filter((g) => !g.two).map(card)}</div>
        </div>
      </section>
      <section className="lsec lgames gsec">
        <div className="lwrap">
          <h2>{GAMES_TWO_TITLE}</h2>
          <div className="lgamegrid">{SITE_GAMES.filter((g) => g.two).map(card)}</div>
        </div>
      </section>

      <section className="lsec lalt lcta">
        <div className="lwrap">
          <h2>{GAMES_MORE_TITLE}</h2>
          <p className="lsub">{GAMES_MORE_TEXT}</p>
          <a className="gbtn" href="/" data-getapp>{GAMES_MORE_BUTTON}</a>
        </div>
      </section>

      <footer className="lfoot">
        <div className="lwrap">
          <span>{COPYRIGHT}</span>
          <span className="glinks"><a href="/">CapeTown messenger</a>{OPEN && <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}</span>
          <span className="lnote">{GAMES_PRIVATE}</span>
        </div>
      </footer>

      <Suspense fallback={null}>
        {game && One && <One onClose={() => go(null)} onChallenge={() => setInvite(true)} />}
        {game?.two && <LocalBoard key={game.id} kind={game.id as GameKind} onClose={() => go(null)} />}
      </Suspense>
      {invite && game && (
        <div className="backdrop top" onClick={() => setInvite(false)}>
          <div className={`modal gamemodal gamedialog g-${game.id}`} onClick={(e) => e.stopPropagation()} data-invite>
            <GameHead game={game.id} title={CHALLENGE_TITLE} onClose={() => setInvite(false)} />
            <div className="body">
              <p>{CHALLENGE_TEXT}</p>
              <div className="gameacts">
                <a className="gbtn" href="/">{GAMES_MORE_BUTTON}</a>
                <button className="secondary" onClick={() => setInvite(false)}>Not now</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
