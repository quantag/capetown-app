// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { FAME_GAMES, FAME_NAME_MAX, WIN_MIN_MOVES, fameAsk, fameFlush, fameJoin, fameLeave, fameRemove, fameSpec, fameState, fameText, fameTop, fameWeb, onFame, type FameGameId, type FameTop } from '../lib/fame';
import { fameUrl } from '../lib/gamesSite';
import { G, GameHead, Lbl } from './GameKit';

/**
 * The hall of fame: the best results of one game across everyone in GateCape who chose to be listed. Opens from
 * the cup in the head of every game window and from the Apps tab; the game can be changed inside.
 */
export default function FameTable({ game: first, opt: firstOpt, onClose }: { game: FameGameId; opt?: string; onClose: () => void }) {
  const [game, setGame] = useState<FameGameId>(first);
  const spec = fameSpec(game)!;
  const [opt, setOpt] = useState(() => (spec.opts.some((o) => o.id === firstOpt) ? firstOpt! : spec.opts[0].id));
  const [st, setSt] = useState(fameState);
  useEffect(() => { fameAsk(); return onFame(setSt); }, []);
  // The table that was read, with what it is the table of: an answer for another game or board is never shown.
  const [got, setTop] = useState<{ of: string; top: FameTop } | null>(null);
  const top = got && got.of === `${game}/${opt}` ? got.top : null;
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'leave' | string | null>(null);
  useEffect(() => {
    let live = true;
    setTop(null); setErr(null);
    fameFlush().then(() => fameTop(game, opt)).then((t) => { if (live) setTop({ of: `${game}/${opt}`, top: t }); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [game, opt, tick, st.name]);
  // Escape closes this table, not the game under it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const pick = (id: FameGameId) => { setGame(id); setOpt(fameSpec(id)!.opts[0].id); };
  const run = (f: () => Promise<void>) => { setBusy(true); setErr(null); f().then(() => { setEdit(false); setAsk(null); }).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  const join = () => run(() => fameJoin(name.trim()));
  const joined = !!st.name, form = !st.removed && (!joined || edit) && st.name !== undefined;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div translate="no" className={`modal gamemodal gamedialog fame g-${game}`} onClick={(e) => e.stopPropagation()} data-fame={game} data-fame-opt={opt}>
        <GameHead dialog game={game} title="Hall of fame" fame={false} onClose={onClose} />
        <div className="body">
          <select name="fame-game" aria-label="Game" value={game} onChange={(e) => pick(e.target.value as FameGameId)}>
            {FAME_GAMES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          {spec.opts.length > 1 && (
            <div className="seg" role="radiogroup" aria-label="Board or level">
              {spec.opts.map((o) => <button key={o.id} type="button" role="radio" aria-checked={opt === o.id} name={`fame-opt-${o.id}`} className={opt === o.id ? 'on' : ''} onClick={() => setOpt(o.id)}>{o.name}</button>)}
            </div>
          )}
          <p className="small muted" data-fame-what>{spec.what}{spec.mode === 'wins' ? ` (a game counts from ${WIN_MIN_MOVES} moves on)` : ''}.{spec.runs ? ' The first ten.' : top && top.total > top.rows.length ? ` The best ${top.rows.length} of ${top.total}.` : ''}</p>
          {!top && !err && <p className="small muted">Loading…</p>}
          {top && !top.rows.length && <p className="famenone" data-fame-empty>Nobody is here yet. The first place is free.</p>}
          {top && top.rows.length > 0 && (
            <ol className="duelrank famelist">
              {top.rows.map((r, i) => (
                <li key={i} className={r.me ? 'me' : ''} data-fame-row={i + 1}>
                  <span className="place">{i + 1}</span>
                  <span className="who">{r.name}{r.me ? ' (you)' : ''}</span>
                  <span className="res">{fameText(spec.mode, r.v)}</span>
                  {top.staff && r.id && !r.me && <button className="link danger small" name="fame-remove" title="Take this person out of every hall of fame" onClick={() => setAsk(r.id!)}>Remove</button>}
                </li>
              ))}
              {top.mine && !top.rows.some((r) => r.me) && (
                <li className="me apart" data-fame-mine>
                  <span className="place">{top.mine.place}</span><span className="who">{st.name} (you)</span><span className="res">{fameText(spec.mode, top.mine.v)}</span>
                </li>
              )}
            </ol>
          )}
          {ask && ask !== 'leave' && (
            <div className="fameask">
              <span className="small">Take this person out of every hall of fame? Their name and results are erased and they cannot join again.</span>
              <button name="fame-remove-yes" disabled={busy} onClick={() => run(async () => { await fameRemove(ask); setTick((n) => n + 1); })}>Remove</button>
              <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
            </div>
          )}
          {err && <p className="error small" data-fame-error>{err}</p>}
          {st.removed && <p className="small muted">A moderator took this account out of the halls of fame.</p>}
          {form && (
            <form className="famejoin" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2 && !busy) join(); }}>
              {!joined && <p className="small"><b>You are not listed.</b> To enter the halls of fame, choose a name for the tables. That name and your results in the tables are then public: everyone who uses GateCape sees them, and so does anyone on the web, with no account, on the halls of fame page of the GateCape site. The server keeps them: unlike your chats they are not encrypted. The server gets each result when you make it, and someone who watches a table can tell from a changing number that you are playing. No result is sent before you join, and you can leave at any time.</p>}
              <div className="famerow">
                <input name="fame-name" placeholder="Name in the tables" maxLength={FAME_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="words" autoCorrect="off" spellCheck={false} />
                <button name="fame-join" disabled={busy || name.trim().length < 2}><Lbl d={G.cup}>{joined ? 'Save' : 'Join'}</Lbl></button>
                {joined && <button type="button" className="secondary" onClick={() => setEdit(false)}>Cancel</button>}
              </div>
            </form>
          )}
          {joined && !edit && ask !== 'leave' && (
            <p className="small muted famemine">
              You are listed as <b data-fame-name>{st.name}</b>.{top && !top.mine ? (spec.mode === 'wins' ? ' Win a game and you are in this table.' : spec.runs ? ' Finish a game among the first ten and it gets a row here.' : ' Play this game and your best result appears here.') : ''}{' '}
              <button className="link" name="fame-rename" onClick={() => { setName(st.name ?? ''); setEdit(true); }}>Change name</button>{' · '}
              <button className="link danger" name="fame-leave" onClick={() => setAsk('leave')}>Leave</button>
            </p>
          )}
          {joined && !edit && ask !== 'leave' && (
            <p className="small fameweb" data-fame-web={st.web ? 'on' : 'off'}>
              {st.web
                ? <>Your rows are also on the <a href={fameUrl(game)} target="_blank" rel="noopener">public web page</a> of the halls, which anyone can open with no account. <button className="link" name="fame-web-off" disabled={busy} onClick={() => run(() => fameWeb(false))}>Hide me there</button></>
                : <><b>New:</b> the halls now have a <a href={fameUrl(game)} target="_blank" rel="noopener">public web page</a> that anyone can open with no account. Your name and results are not on it unless you say so. <button name="fame-web-on" disabled={busy} onClick={() => run(() => fameWeb(true))}>Show me on the web</button></>}
            </p>
          )}
          {ask === 'leave' && (
            <div className="fameask">
              <span className="small">Leave the halls of fame? Your name and all your results are erased from every table. Your coins stay.</span>
              <button name="fame-leave-yes" disabled={busy} onClick={() => run(fameLeave)}>Leave</button>
              <button className="secondary" onClick={() => setAsk(null)}>Stay</button>
            </div>
          )}
          <p className="small muted">Each player's own app reports its results; they are not checked.</p>
        </div>
      </div>
    </div>
  );
}
