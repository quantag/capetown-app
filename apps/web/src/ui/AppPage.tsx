// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { inApp } from '../lib/site';
import { FAME_SITE_GAMES, GAMES_PATH, GAMES_PRIVATE, SITE_GAMES, gameFolderPath, famePath, gamePath, gameShot, siteGame } from '../lib/gamesSite';
import { SITE_TOOLS, TOOLS_PATH, TOOLS_PRIVATE, TOOLS_TRY, siteTool, toolFolderPath, toolPath, toolShot } from '../lib/toolsSite';
import { gameGroups, toolGroups } from '../lib/appGroups';
import { RULES } from '../lib/games/rules';
import { VR_GUIDE, type Guide } from '../lib/vr/guide';
import { openHash, shotsOf, specOf, wordsOf, type AppKind, type Shot } from '../lib/appPages';

/** How to start with a tool, step by step, where its window has such a guide. */
const GUIDES: Record<string, Guide[] | undefined> = { vr: VR_GUIDE };
/** The apps of the same group, for the end of the page and for search engines to go on. */
const near = (kind: AppKind, id: string) => {
  const group = (kind === 'game' ? gameGroups(SITE_GAMES.map((g) => g.id as string)) : toolGroups(SITE_TOOLS.filter((t) => !t.href).map((t) => t.id))).find((g) => g.ids.includes(id))!;
  // The ones after it, round and round, so that every app is named by some others.
  const at = group.ids.indexOf(id), all = kind === 'game' ? [] : SITE_TOOLS.filter((t) => !t.href).map((t) => t.id), here = all.indexOf(id);
  // A folder with few tools: others follow, so that no page is a dead end.
  const rest = [...new Set([...group.ids.slice(at + 1), ...group.ids.slice(0, at), ...all.slice(here + 1), ...all.slice(0, here)])].filter((x) => x !== id).slice(0, 4);
  return { group, apps: rest.map((x) => (kind === 'game' ? siteGame(x)! : siteTool(x)!)) };
};
export const appGroupOf = (kind: AppKind, id: string) => near(kind, id).group;

/** How many people have an app in Favorites: the server's numbers of the day, asked for once, by nobody. */
let stars: Promise<Record<string, number>> | null = null;
const readStars = () => (stars ??= (async () => {
  // Fetched here, not at the top: the build draws this page in Node, where there is no address of a server.
  const { API_URL } = await import('../lib/apiUrl');
  const r = await fetch(`${API_URL}/favorites`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  return r.ok ? ((await r.json()) as { apps?: Record<string, number> }).apps ?? {} : {};
})().catch((): Record<string, number> => ({})));
/** Nothing while nobody has it there, and in the page as the build draws it. */
function InFavorites({ app }: { app: string }) {
  const [n, setN] = useState(0);
  useEffect(() => { let live = true; void readStars().then((all) => { if (live) setN(all[app] ?? 0); }); return () => { live = false; }; }, [app]);
  return n > 0 ? <p className="apstars" data-stars={n}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.100 1 5.8-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.8z" fill="currentColor" /></svg>{n === 1 ? '1 person has' : `${n.toLocaleString('en')} people have`} this in Favorites</p> : null;
}

/**
 * The page of one game or tool (lib/appPages). The build draws it into the HTML file of its address (vite.config.ts),
 * so it may use nothing of a browser while it is drawn. `go` follows a link inside the site without loading it again.
 */
export function AppPage({ kind, id, sign, style, go }: { kind: AppKind; id: string; sign?: ReactNode; style?: CSSProperties; go?: (path: string) => (e: MouseEvent) => void }) {
  const [zoom, setZoom] = useState<Shot | null>(null);
  const game = kind === 'game' ? siteGame(id) : undefined, tool = kind === 'tool' ? siteTool(id) : undefined, app = (game ?? tool)!;
  const words = wordsOf(kind, id), points = tool?.account?.points ?? words?.points ?? [], shots = shotsOf(kind, id), guide = GUIDES[id] ?? [];
  const path = kind === 'game' ? gamePath(id) : toolPath(id), list = kind === 'game' ? GAMES_PATH : TOOLS_PATH, open = path + openHash(kind), { group, apps } = near(kind, id), folder = kind === 'game' ? gameFolderPath(group.id) : toolFolderPath(group.id);
  const pic = kind === 'game' ? gameShot(id) : toolShot(id), rules = game && RULES[game.id], to = (p: string) => ({ href: p, onClick: go?.(p) });
  const press = kind === 'game' ? `Play ${app.name}` : `Try ${app.name}`;
  const button = (more = '') => <a className={`gbtn apgo${more}`} {...to(open)} data-try={id}>{press}</a>;
  return (
    <article className={`appage${game ? ` g-${id}` : ''}`} style={style} data-app-page={id}>
      <section className="lhero ghero">
        <div className="lwrap aphero">
          <div>
            <nav className="apcrumbs" aria-label="Where this is"><a {...to('/apps/')}>Apps</a><a {...to(list)}>{kind === 'game' ? 'Games' : 'Tools'}</a>{folder !== list && <a {...to(folder)}>{group.name}</a>}</nav>
            <h1>{sign && <span className="gmark" aria-hidden="true">{sign}</span>}{app.name}</h1>
            <p className="apkind">{app.kind[0].toUpperCase() + app.kind.slice(1)}</p>
            <p className="llead">{app.lead}</p>
            <p className="apacts">{button()}{tool?.account && <a className="gbtn second" href={inApp(`tools/${id}/`)} data-needs-account>Open in GateCape</a>}</p>
            <InFavorites app={`${kind === 'game' ? 'g' : 't'}:${id}`} />
            <p className="apnote">{tool?.account ? `${TOOLS_TRY} ${tool.tries ?? ''}` : 'Free, with no ads. It opens right on this page, on a phone or a computer.'}</p>
          </div>
          <a className="appic" {...to(open)} tabIndex={-1} aria-hidden="true"><img src={pic} alt="" width={812} height={812} /></a>
        </div>
      </section>

      {shots.length > 0 && <section className="lsec apsec" id="screenshots">
        <div className="lwrap"><h2>Screenshots</h2></div>
        <div className="apshots" tabIndex={0} role="group" aria-label={`Screenshots of ${app.name}`}>
          {shots.map((s) => <a key={s.src} href={s.src} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); setZoom(s); } }}><img src={s.src} alt={s.alt} width={s.w} height={s.h} loading="lazy" /></a>)}
        </div>
      </section>}

      <section className="lsec apsec" id="about">
        <div className="lwrap">
          <h2>About {app.name}</h2>
          <div className="apabout">{words?.about.map((x) => <div key={x.title}><h3>{x.title}</h3><p>{x.text}</p></div>) ?? <p>{app.how}</p>}</div>
        </div>
      </section>

      {points.length > 0 && <section className="lsec apsec" id="features">
        <div className="lwrap">
          <h2>What {kind === 'game' ? 'is in it' : 'it can do'}</h2>
          <ul className="appoints">{points.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </section>}

      <section className="lsec apsec" id="how">
        <div className="lwrap aptwo">
          <div>
            <h2>How {kind === 'game' ? 'to play' : ''} {app.name}{kind === 'tool' ? ' works' : ''}</h2>
            {words && <ol className="apsteps">{words.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
            {words && <p className="aphow">{app.how}</p>}
          </div>
          {rules && <aside className="aprules">
            <h3>In short</h3>
            <dl>
              <dt>Goal</dt><dd>{rules.goal}</dd>
              {typeof rules.how === 'string' ? <><dt>Controls</dt><dd>{rules.how}</dd></> : <><dt>On a computer</dt><dd>{rules.how.keys}</dd><dt>On a phone</dt><dd>{rules.how.touch}</dd></>}
              <dt>Good to know</dt><dd>{rules.mind}</dd>
            </dl>
          </aside>}
        </div>
        {guide.length > 0 && <div className="lwrap apguides">{guide.map((g) => <div key={g.title} className="apguide"><h3>{g.title}</h3><ol>{g.steps.map((x) => <li key={x.text}>{x.text}{x.link && <> <a href={x.link.href} target="_blank" rel="noopener noreferrer">{x.link.name}</a></>}</li>)}</ol>{g.note && <p>{g.note}</p>}</div>)}</div>}
      </section>

      <section className="lsec apsec" id="specification">
        <div className="lwrap">
          <h2>Specification</h2>
          <table className="apspec"><tbody>{specOf(kind, id).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          <p className="apnote">{kind === 'game' ? GAMES_PRIVATE : tool!.account || tool!.asks ? 'We count visits and how often each app is opened here, not by whom. In the messenger, with an account, the Privacy page says what we see.' : TOOLS_PRIVATE}</p>
        </div>
      </section>

      {!!words?.faq.length && <section className="lsec apsec" id="questions">
        <div className="lwrap">
          <h2>Questions about {app.name}</h2>
          <div className="apabout">{words.faq.map((x) => <div key={x.q}><h3>{x.q}</h3><p>{x.a}</p></div>)}</div>
          <p className="apacts">{button()}{game && FAME_SITE_GAMES.includes(game) && <a className="gbtn second" {...to(famePath(id))}>Hall of fame</a>}</p>
        </div>
      </section>}

      {apps.length > 0 && <section className="lsec apsec" id="more">
        <div className="lwrap">
          <h2>{apps.every((x) => group.ids.includes(x.id)) ? `More in ${group.name}` : `More ${kind === 'game' ? 'games' : 'tools'}`}</h2>
          <div className="apnear">{apps.map((x) => { const p = kind === 'game' ? gamePath(x.id) : toolPath(x.id); return <a key={x.id} {...to(p)}><img src={kind === 'game' ? gameShot(x.id) : toolShot(x.id)} alt="" width={812} height={812} loading="lazy" /><b>{x.name}</b><span>{x.kind[0].toUpperCase() + x.kind.slice(1)}</span></a>; })}</div>
          <p><a {...to(list)}>All {kind === 'game' ? 'games' : 'tools'}</a></p>
        </div>
      </section>}

      {zoom && <div className="backdrop top apzoom" onClick={() => setZoom(null)}><img src={zoom.src} alt={zoom.alt} /><button className="round" aria-label="Close" autoFocus>×</button></div>}
    </article>
  );
}
