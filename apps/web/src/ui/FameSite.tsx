// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type MouseEvent } from 'react';
import { API_URL } from '../lib/apiUrl';
import { FAME_GAMES, fameSpec, fameText, type FameSpec } from '../lib/fame';
import { FAME_HEAD, FAME_HOW, FAME_LEAD, FAME_PATH, GAMES_MORE_BUTTON, famePath, gamePath, siteGame, type SiteGameId } from '../lib/gamesSite';
import { G } from './GameKit';
import { I, Icon } from './icons';

/**
 * The public halls of fame, part of the games pages: /games/fame/ names the champion of every game and
 * /games/fame/<id>/ shows one game's first ten. Read with no account from the server's one public answer
 * (GET /fame/public: per table names and numbers of the people who agreed to be on the web, nothing else).
 * This is the only part of the games pages that asks the server anything, and it sends nothing about the visitor.
 */
type Tables = Record<string, { name: string; v: number }[]>;
let kept: { at: number; tables: Tables } | null = null;
async function read(): Promise<Tables> {
  if (kept && Date.now() - kept.at < 30_000) return kept.tables;
  const r = await fetch(`${API_URL}/fame/public`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(r.status === 429 ? 'Too many requests. Please wait a moment and open the page again.' : 'The tables cannot be read right now. Please try again in a moment.');
  const tables = ((await r.json()) as { tables?: Tables }).tables ?? {};
  kept = { at: Date.now(), tables };
  return tables;
}
const LEVEL = () => new URLSearchParams(location.search).get('level') ?? '';

export default function FameSite({ game, go }: { game: SiteGameId | null; go: (path: string) => void }) {
  const [tables, setTables] = useState<Tables | null>(kept?.tables ?? null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    read().then((t) => { if (live) setTables(t); }).catch((e) => { if (live) setErr(e instanceof TypeError ? 'The tables cannot be read right now. Please check the connection and try again.' : e.message); });
    return () => { live = false; };
  }, [game]);
  // A plain click moves inside the page; a click for a new tab or window is left to the browser.
  const to = (path: string) => (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(path);
  };
  const spec = game ? fameSpec(game) : undefined, sg = siteGame(game);
  return spec && sg
    ? <One key={spec.id} spec={spec} tables={tables} err={err} to={to} />
    : (
      <>
        <section className="lhero ghero fhero">
          <div className="lwrap">
            <p className="leyebrow">CapeTown Games</p>
            <h1>{FAME_HEAD}</h1>
            <p className="llead">{FAME_LEAD}</p>
          </div>
        </section>
        <section className="lsec gsec fsec" data-fame-site="all">
          <div className="lwrap">
            {err && <p className="error" data-fame-error>{err}</p>}
            <div className="fgrid">
              {FAME_GAMES.map((g) => (
                <a key={g.id} className={`fcard g-${g.id}`} href={famePath(g.id)} data-fame-card={g.id} onClick={to(famePath(g.id))}>
                  <span className="fcardhead"><span className="gmark" aria-hidden="true"><Icon d={I[g.id]} size={20} stroke={2} /></span><h3>{g.name}</h3><Icon d={<path d="M9 5l7 7-7 7" />} size={14} stroke={2.4} /></span>
                  {g.opts.map((o) => {
                    const first = tables?.[`${g.id}/${o.id}`]?.[0];
                    return (
                      <span key={o.id} className={`fchamp${first ? '' : ' none'}`} data-fame-champ={o.id}>
                        {o.name && <span className="fopt">{o.name}</span>}
                        {first ? <><span className="fcup" aria-hidden="true"><Icon d={G.cup} size={14} stroke={2.4} /></span><b>{first.name}</b><span className="res">{fameText(g.mode, first.v)}</span></> : <span className="muted">{tables ? 'No champion yet' : err ? '' : '…'}</span>}
                      </span>
                    );
                  })}
                </a>
              ))}
            </div>
            <p className="fhow">{FAME_HOW}</p>
            <a className="gbtn" href="/" data-getapp>{GAMES_MORE_BUTTON}</a>
          </div>
        </section>
      </>
    );
}

function One({ spec, tables, err, to }: { spec: FameSpec; tables: Tables | null; err: string | null; to: (path: string) => (e: MouseEvent) => void }) {
  const [opt, setOptState] = useState(() => (spec.opts.some((o) => o.id === LEVEL()) ? LEVEL() : spec.opts[0].id));
  // The board or level is part of the address, so that a link shows the very table that was sent.
  const setOpt = (id: string) => { setOptState(id); history.replaceState(null, '', id === spec.opts[0].id ? famePath(spec.id) : `${famePath(spec.id)}?level=${encodeURIComponent(id)}`); };
  const rows = tables?.[`${spec.id}/${opt}`];
  return (
    <>
      <section className="lhero ghero fhero">
        <div className="lwrap">
          <p className="leyebrow"><a href={FAME_PATH} onClick={to(FAME_PATH)}>Halls of fame</a></p>
          <h1>{spec.name}: hall of fame</h1>
          <p className="llead">{spec.what}{spec.mode === 'wins' ? '' : spec.runs ? ': the first ten games' : ''}, among the players of the CapeTown messenger who chose to be listed.</p>
        </div>
      </section>
      <section className={`lsec gsec fsec g-${spec.id}`} data-fame-site={spec.id} data-fame-opt={opt}>
        <div className="lwrap fone">
          {spec.opts.length > 1 && (
            <div className="seg" role="radiogroup" aria-label="Board or level">
              {spec.opts.map((o) => <button key={o.id} type="button" role="radio" aria-checked={opt === o.id} name={`fame-opt-${o.id}`} className={opt === o.id ? 'on' : ''} onClick={() => setOpt(o.id)}>{o.name}</button>)}
            </div>
          )}
          {err && <p className="error" data-fame-error>{err}</p>}
          {!rows && !err && <p className="muted">Loading…</p>}
          {rows && !rows.length && <p className="famenone" data-fame-empty>Nobody is here yet. The first place is free.</p>}
          {rows && rows.length > 0 && (
            <ol className="duelrank famelist">
              {rows.map((r, i) => (
                <li key={i} data-fame-row={i + 1}><span className="place">{i + 1}</span><span className="who">{r.name}</span><span className="res">{fameText(spec.mode, r.v)}</span></li>
              ))}
            </ol>
          )}
          <div className="gameacts">
            <a className="gbtn" href={gamePath(spec.id)} onClick={to(gamePath(spec.id))} data-fame-play>Play {spec.name}</a>
            <a className="gbtn secondary" href={FAME_PATH} onClick={to(FAME_PATH)}>All halls of fame</a>
          </div>
          <p className="fhow">{FAME_HOW}</p>
        </div>
      </section>
    </>
  );
}
