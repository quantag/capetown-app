// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties, type ComponentType, type MouseEvent, type ReactNode } from 'react';
import { INFO_URL, OPEN, COPYRIGHT, ON_INFO, SOURCE_URL, inApp } from '../lib/site';
import { APPS_GAMES_TEXT, APPS_HEAD, APPS_LEAD, APPS_PATH, APPS_SEO_TITLE, SITE_TOOLS, TOOLS_HEAD, TOOLS_LEAD, TOOLS_MORE_TEXT, TOOLS_MORE_TITLE, TOOLS_PATH, TOOLS_PRIVATE, TOOLS_SEO_TITLE, siteTool, toolPath, toolSeoTitle, toolShot, type SiteTool } from '../lib/toolsSite';
import { TOOLS } from './toolList';
import { gameGroups, toolGroups } from '../lib/appGroups';
import { CHALLENGE_TEXT, CHALLENGE_TITLE, GAMES_HEAD, GAMES_LEAD, GAMES_MORE_BUTTON, GAMES_MORE_TEXT, GAMES_MORE_TITLE, GAMES_PATH, GAMES_PRIVATE, GAMES_SEO_TITLE, FAME_HEAD, FAME_PATH, FAME_SEO_TITLE, SITE_GAMES, fameSeoTitle, gamePath, gameSeoTitle, gameShot, siteGame, type SiteGame, type SiteGameId } from '../lib/gamesSite';
import type { GameKind } from '../lib/games';
import * as W from './gameWindows';
import { G, GameHead, type GameId } from './GameKit';
import { pastInfo } from '../lib/place';
import { AccountAsk } from './AccountAsk';
import { appOpened } from '../lib/appUse';
import { visitPage } from '../lib/visit';
import { CITY_PATH, CITY_SEO_TITLE } from '../lib/citySite';
import { I, Icon } from './icons';

/**
 * The public pages of the Apps tab. /games/ and /tools/, and on the information site also /apps/ with
 * the two folders (ON_INFO in lib/site.ts).
 * games/ lists the games; games/<id>/ is the same list with that game open over it, and the tools work alike, so
 * every game has an address of its own that can be sent to someone and found by a search engine (the build writes
 * a real HTML file for each, see vite.config.ts). Each game's program is loaded only when the game is opened.
 */
const ONE: Partial<Record<SiteGameId, ComponentType<any>>> = {
  doubles: W.Doubles, mines: W.Mines, bricks: W.Bricks, sudoku: W.Sudoku, maze: W.Maze, blocks: W.Blocks, claim: W.Claim, skyguard: W.SkyGuard, fives: W.Fives, solitaire: W.Solitaire, python: W.Python, rooftops: W.Rooftops, cellars: W.Cellars, crates: W.Crates, salvo: W.Salvo, buggies: W.Buggies, rotors: W.Rotors, pit: W.Pit, coconuts: W.Coconuts, homeguard: W.HomeGuard, hanoi: W.Hanoi, ahoy: W.Ahoy, bomber: W.Bomber, volley: W.Volley, kingdoms: W.Kingdoms, empires: W.Empires, preferans: W.Preferans, trains: W.Trains, pizza: W.Pizza, builder: W.Builder, penguins: W.Penguins,
};
// The halls of fame are the one part that asks the server anything, so they are loaded only at their own address.
const FameSite = lazy(() => import('./FameSite'));
// The city of apps, with its 3D program: only at its own address.
const City = lazy(() => import('./City'));
const inCity = () => location.pathname.startsWith(CITY_PATH);
const LocalBoard = lazy(() => import('./LocalBoard').then((m) => ({ default: m.LocalBoard })));

/**
 * What the address names: games/mines/ is the game 'mines'; games/fame/ is the halls of fame and
 * games/fame/mines/ one game's table; tools/sheet/ is a tool. Anything unknown is the list it would be in.
 */
interface At { page: 'apps' | 'games' | 'tools' | 'city'; id: SiteGameId | null; fame: SiteGameId | 'all' | null; tool?: string }
const fromPath = (): At => {
  const [folder, a, b] = location.pathname.slice(1).split('/');
  // The synthesizer stood among the games for a while.
  if (folder === 'games' && a === 'synth') return { page: 'tools', id: null, fame: null, tool: 'synth' };
  if (folder === 'city') return { page: 'city', id: null, fame: null };
  if (folder === 'tools') return { page: 'tools', id: null, fame: null, tool: siteTool(a)?.id };
  if (folder === 'games' && a === 'fame') return { page: 'games', id: null, fame: siteGame(b)?.id ?? 'all' };
  return { page: folder === 'apps' && ON_INFO ? 'apps' : 'games', id: folder === 'games' ? siteGame(a)?.id ?? null : null, fame: null };
};

export function GamesSite() {
  const [at, setAt] = useState<At>(fromPath);
  const { page, id, fame } = at;
  const [invite, setInvite] = useState(false);
  // In the city of apps (/city/). A game or tool opened through one of its doors lies over it, and closing it leads back there.
  const [city, setCity] = useState(inCity);
  const arrive = (now: At) => { setCity((was) => now.page === 'city' || (was && !!(now.id || now.tool))); setAt(now); };
  // A tool with a window opens here, to be tried; one without (none is left, but the list decides) has a page that describes it.
  const tool = siteTool(at.tool), entry = TOOLS.find((t) => t.id === tool?.id), ToolView = entry?.Try ?? entry?.View, about = tool?.account && !ToolView ? tool.account : undefined;
  const game = siteGame(id), fameGame = fame && fame !== 'all' ? siteGame(fame) : undefined;
  useEffect(() => {
    const onPop = () => { setInvite(false); arrive(fromPath()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { document.title = page === 'city' ? CITY_SEO_TITLE : page === 'apps' ? APPS_SEO_TITLE : page === 'tools' ? (tool ? toolSeoTitle(tool) : TOOLS_SEO_TITLE) : fame ? (fameGame ? fameSeoTitle(fameGame) : FAME_SEO_TITLE) : game ? gameSeoTitle(game) : GAMES_SEO_TITLE; }, [page, tool, game, fame, fameGame]);
  // The steps of the visit: every page, and a tool that is opened (a game says so itself, GameKit.tsx).
  useEffect(() => { visitPage(location.pathname); if (tool && ToolView) appOpened('t', tool.id); }, [page, id, fame, tool?.id]);
  const goPath = (path: string) => {
    if (location.pathname !== path) history.pushState(null, '', path);
    const now = fromPath();
    setInvite(false); arrive(now);
  };
  // Between the lists and the halls the page changes whole: start at its top. A game opens over the page as it is.
  const sheet = `${page} ${fame} ${about ? tool!.id : ''}`, shown = useRef(sheet);
  useEffect(() => { if (shown.current !== sheet) { shown.current = sheet; const group = /^#[a-z]+$/.test(location.hash) ? document.getElementById(location.hash.slice(1)) : null; if (group) group.scrollIntoView({ behavior: 'instant' }); else window.scrollTo({ top: 0, behavior: 'instant' }); } }, [sheet]);
  const go = (next: SiteGameId | null) => goPath(next ? gamePath(next) : city ? CITY_PATH : GAMES_PATH);
  const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  // A plain click opens the game here; a click for a new tab or window is left to the browser.
  const to = (path: string) => (e: MouseEvent) => { if (plain(e)) { e.preventDefault(); goPath(path); } };
  const card = (g: SiteGame) => (
    <a key={g.id} className={`lgame gplay g-${g.id}`} href={gamePath(g.id)} data-game={g.id} onClick={to(gamePath(g.id))}>
      <img src={gameShot(g.id)} alt={`Screenshot of ${g.name}`} width={812} height={812} loading="lazy" />
      <span className="gplayrow"><span className="gmark" aria-hidden="true"><Icon d={I[g.id]} size={20} stroke={2} /></span><h3>{g.name}</h3><span className="gplaybtn">Play</span></span>
      <p>{g.lead}</p>
    </a>
  );
  const toolCard = (t: SiteTool) => {
    const look = TOOLS.find((x) => x.id === t.id)!, style = { '--game': look.colour } as CSSProperties;
    const sign = <Icon d={look.icon} size={20} stroke={2} />;
    const inside = <>
      {t.href ? <span className="gplaypic" aria-hidden="true"><Icon d={look.icon} size={96} stroke={1.6} /></span> : <img src={toolShot(t.id)} alt={`Screenshot of ${t.name}`} width={812} height={812} loading="lazy" />}
      <span className="gplayrow"><span className="gmark" aria-hidden="true">{sign}</span><h3>{t.name}</h3><span className="gplaybtn">{t.href ? 'Visit' : t.account && !look.View && !look.Try ? 'About' : 'Open'}</span></span>
      <p>{t.lead}</p>
    </>;
    return t.href
      ? <a key={t.id} className="lgame gplay" style={style} href={t.href} target="_blank" rel="noopener noreferrer" data-tool={t.id}>{inside}</a>
      : <a key={t.id} className="lgame gplay" style={style} href={toolPath(t.id)} data-tool={t.id} onClick={to(toolPath(t.id))}>{inside}</a>;
  };
  const folder = (path: string, name: string, text: string, signs: ReactNode) => (
    <a key={path} className="lgame gplay gfolder" href={path} data-folder={name.toLowerCase()} onClick={to(path)}>
      <span className="gfolderfront" aria-hidden="true">{signs}</span>
      <span className="gplayrow"><h3>{name}</h3><span className="gplaybtn">Open</span></span>
      <p>{text}</p>
    </a>
  );
  const gameSubs = gameGroups(SITE_GAMES.map((g) => g.id)), toolSubs = toolGroups(SITE_TOOLS.map((t) => t.id));
  const One = id ? ONE[id] : undefined;
  const chips = (
    <ul className="lchips">
      <li><Icon d={I.tick} size={16} />No ads</li>
      <li><Icon d={I.devices} size={16} />Phone or computer</li>
    </ul>
  );
  return (
    <div className={`landing gsite${tool && ToolView && tool.account ? ' trying' : ''}`}>
      <header className="lhead">
        <div className="lwrap">
          <a className="lbrand" href="/"><img src="/icon.svg" width={32} height={32} alt="" />GateCape</a>
          <nav>
            {/* The information site has one way in, Apps, whose page holds the folders of the games and the tools. The messenger's own site has no such page: /apps/ is the account's there. */}
            {ON_INFO
              ? <a href={APPS_PATH} data-nav-apps aria-current="page" onClick={to(APPS_PATH)}>Apps</a>
              : <><a href={GAMES_PATH} aria-current={page === 'games' ? 'page' : undefined} onClick={to(GAMES_PATH)}>Games</a>
                <a href={TOOLS_PATH} data-nav-tools aria-current={page === 'tools' ? 'page' : undefined} onClick={to(TOOLS_PATH)}>Tools</a></>}
            <a href="/">Messenger</a>
          </nav>
        </div>
      </header>

      {pastInfo() && <p className="gmoved" role="note">CapeTown is now GateCape: <a href={INFO_URL + location.pathname}>{new URL(INFO_URL).host}</a>. What you saved in this browser stays on this page.</p>}
      {page === 'apps' && <>
      <section className="lhero ghero">
        <div className="lwrap">
          <p className="leyebrow">GateCape Apps</p>
          <h1>{APPS_HEAD}</h1>
          <p className="llead">{APPS_LEAD}</p>
          {chips}
        </div>
      </section>
      <section className="lsec lgames gsec">
        <div className="lwrap">
          <div className="lgamegrid gfolders">
            {folder(GAMES_PATH, 'Games', APPS_GAMES_TEXT, (['chess', 'ahoy', 'python', 'solitaire'] as const).map((g) => <span key={g} className={`gmark g-${g}`}><Icon d={I[g]} size={30} stroke={1.9} /></span>))}
            {toolSubs.map((g) => folder(`${TOOLS_PATH}#${g.id}`, g.name, g.ids.map((x) => SITE_TOOLS.find((t) => t.id === x)!.name).join(', ') + '.', g.ids.slice(0, 4).map((x) => TOOLS.find((t) => t.id === x)!).map((t) => <span key={t.id} className="gmark" style={{ '--game': t.colour } as CSSProperties}><Icon d={t.icon} size={30} stroke={1.9} /></span>)))}
          </div>
        </div>
      </section>
      </>}

      {page === 'tools' && tool && about && <>
      <section className="lhero ghero">
        <div className="lwrap">
          <p className="leyebrow">GateCape Tools</p>
          <h1>{tool.name}</h1>
          <p className="llead">{tool.lead}</p>
          <p className="gneeds"><a className="gbtn" href={inApp(`tools/${tool.id}/`)} data-needs-account>Open in GateCape</a><span>Needs a free account.</span></p>
        </div>
      </section>
      <section className="lsec gsec" data-tool-page={tool.id}>
        <div className="lwrap">
          <ul className="gpoints">{about.points.map((x) => <li key={x}>{x}</li>)}</ul>
          <p>{tool.how}</p>
          <div className="gshots">{about.shots.map((x) => <img key={x.src} src={x.src} alt={x.alt} loading="lazy" />)}</div>
          <p><a href={TOOLS_PATH} onClick={to(TOOLS_PATH)}>All tools</a></p>
        </div>
      </section>
      </>}

      {page === 'tools' && !about && <>
      <section className="lhero ghero">
        <div className="lwrap">
          <p className="leyebrow">GateCape Tools</p>
          <h1>{TOOLS_HEAD}</h1>
          <p className="llead">{TOOLS_LEAD}</p>
          {chips}
        </div>
      </section>
      <section className="lsec lgames gsec">
        <div className="lwrap">
          <nav className="ggroups" aria-label="Groups of tools">{toolSubs.map((g) => <a key={g.id} href={`#${g.id}`}>{g.name}</a>)}</nav>
        </div>
      </section>
      {toolSubs.map((g) => (
        <section key={g.id} id={g.id} className="lsec lgames gsec" data-group={g.id}>
          <div className="lwrap">
            <h2>{g.name}</h2>
            <div className="lgamegrid">{g.ids.map((x) => toolCard(SITE_TOOLS.find((t) => t.id === x)!))}</div>
          </div>
        </section>
      ))}
      </>}

      {page === 'games' && (fame ? <Suspense fallback={null}><FameSite game={fameGame?.id ?? null} go={goPath} /></Suspense> : <>
      <section className="lhero ghero">
        <div className="lwrap">
          <p className="leyebrow">GateCape Games</p>
          <h1>{GAMES_HEAD}</h1>
          <p className="llead">{GAMES_LEAD}</p>
          {chips}
          <p className="ghalls"><a href={FAME_PATH} data-nav-fame onClick={to(FAME_PATH)}><Icon d={G.cup} size={18} stroke={2.2} />{FAME_HEAD}</a></p>
        </div>
      </section>

      <section className="lsec lgames gsec">
        <div className="lwrap">
          <nav className="ggroups" aria-label="Groups of games">{gameSubs.map((g) => <a key={g.id} href={`#${g.id}`}>{g.name}</a>)}</nav>
        </div>
      </section>
      {gameSubs.map((g) => (
        <section key={g.id} id={g.id} className="lsec lgames gsec" data-group={g.id}>
          <div className="lwrap">
            <h2>{g.name}</h2>
            <div className="lgamegrid">{g.ids.map((x) => card(SITE_GAMES.find((t) => t.id === x)!))}</div>
          </div>
        </section>
      ))}
      <section className="lsec gsec fteaser">
        <div className="lwrap">
          <h2>{FAME_HEAD}</h2>
          <p className="lsub">See who the champion of each game is: the ten best results of the players in the GateCape messenger.</p>
          <a className="gbtn" href={FAME_PATH} data-fame-link onClick={to(FAME_PATH)}>Open the halls of fame</a>
        </div>
      </section>

      </>)}

      <section className="lsec lalt lcta">
        <div className="lwrap">
          <h2>{page === 'tools' ? TOOLS_MORE_TITLE : GAMES_MORE_TITLE}</h2>
          <p className="lsub">{page === 'tools' ? TOOLS_MORE_TEXT : GAMES_MORE_TEXT}</p>
          <a className="gbtn" href="/" data-getapp>{GAMES_MORE_BUTTON}</a>
          {/* Who has an account opens the same thing in the messenger. Next to a messenger the site itself is that place. */}
          {ON_INFO && <p className="gmember"><a href={inApp(page === 'apps' ? '' : page === 'tools' ? 'tools/' : 'games/')} data-inapp>I have an account: open it in GateCape</a></p>}
        </div>
      </section>

      <footer className="lfoot">
        <div className="lwrap">
          <span>{COPYRIGHT}</span>
          <span className="glinks">{ON_INFO && <a href={APPS_PATH}>All apps</a>}<a href={FAME_PATH}>Halls of fame</a><a href="/">GateCape messenger</a>{OPEN && <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}{ON_INFO && <><a href="/privacy/">Privacy</a><a href="/support/">Support</a></>}</span>
          <span className="lnote">{page === 'tools' ? TOOLS_PRIVATE : GAMES_PRIVATE}</span>
        </div>
      </footer>

      {city && <Suspense fallback={null}><City paused={page !== 'city'} onOpen={(app) => goPath(app.path)} /></Suspense>}
      <Suspense fallback={null}>
        {game && One && <One onClose={() => go(null)} onChallenge={() => setInvite(true)} />}
        {ToolView && <ToolView {...(entry?.Try ? {} : { guest: true })} onClose={() => goPath(city ? CITY_PATH : TOOLS_PATH)} />}
        {game?.two && <LocalBoard key={game.id} kind={game.id as GameKind} onClose={() => go(null)} />}
      </Suspense>
      {tool && ToolView && tool.account && <p className="trybar" data-trybar={tool.id}><span><b>{tool.name}</b>, to try. {tool.tries ?? (entry?.Try ? 'This is an example: nothing here is kept.' : 'What you make here is a draft in this browser.')}</span><a className="gbtn" href={inApp(`tools/${tool.id}/`)}>Open in GateCape</a></p>}
      <AccountAsk tool={tool?.id} />
      {invite && game && (
        <div className="backdrop top" onClick={() => setInvite(false)}>
          <div className={`modal gamemodal gamedialog g-${game.id}`} onClick={(e) => e.stopPropagation()} data-invite>
            <GameHead dialog game={game.id as GameId} title={CHALLENGE_TITLE} onClose={() => setInvite(false)} />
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
