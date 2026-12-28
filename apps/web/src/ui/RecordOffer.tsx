// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState } from 'react';
import { FAME_NAME_MAX, FAME_OFFER_TOP, fameAsk, fameJoin, famePlace, fameRun, fameSpec, fameState, fameText, fameTop, onFame, type FameRun } from '../lib/fame';
import { dropRecord, heldRecord, onRecord } from '../lib/record';
import { G, GameHead } from './GameKit';
import { Icon } from './icons';

const FameTable = lazy(() => import('./Fame'));

const nameOf = (r: FameRun) => {
  const s = fameSpec(r.game)!, o = s.opts.find((x) => x.id === r.opt)?.name;
  return o ? `${s.name}, ${o}` : s.name;
};

/** On the sign-in screen: what the person came for. */
export function RecordHint() {
  const [r, setR] = useState(heldRecord);
  useEffect(() => onRecord(() => setR(heldRecord())), []);
  if (!r) return null;
  return (
    <p className="recordhint" data-record-hint={r.game}>
      <span aria-hidden="true"><Icon d={G.cup} size={20} stroke={2.2} /></span>
      <span><b>{nameOf(r)}: {fameText(fameSpec(r.game)!.mode, r.v)}</b> Sign in, and you can put this result in the Hall of Fame.</span>
    </p>
  );
}

/**
 * In the messenger: a result that came along from the public games pages (lib/record.ts) is offered for its hall
 * of fame. It is sent only by the button, under the name that is written there.
 */
export function RecordOffer() {
  const [run, setRun] = useState<FameRun | null>(heldRecord);
  const [fm, setFm] = useState(fameState);
  const [place, setPlace] = useState<number | null>(null);
  const [done, setDone] = useState<{ place?: number } | null>(null);
  const [table, setTable] = useState<FameRun | null>(null);
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => onRecord(() => { setDone(null); setErr(null); setPlace(null); setTable(null); setRun(heldRecord()); }), []);
  useEffect(() => { fameAsk(); return onFame(setFm); }, []);
  const known = fm.on && fm.name !== undefined;
  // The table as it is now, with everybody in it (my own rows too: every game has a row of its own): the public page knows only those who agreed to be on the web.
  useEffect(() => {
    if (!run || !known || fm.removed) return;
    let live = true;
    fameTop(run.game, run.opt).then((t) => { if (live) setPlace(famePlace(fameSpec(run.game)!.mode, t.rows.map((x) => ({ v: x.v })), run.v)); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [run, known, fm.removed]);
  if (table) return <Suspense fallback={null}><FameTable game={table.game} opt={table.opt} onClose={() => setTable(null)} /></Suspense>;
  if (!run || !known) return null;
  const close = () => { dropRecord(); setRun(null); setDone(null); };
  const add = () => {
    if (busy || (!fm.name && nick.trim().length < 2)) return;
    setBusy(true); setErr(null);
    (fm.name ? Promise.resolve() : fameJoin(nick.trim())).then(() => fameRun(run)).then((r) => { dropRecord(); setDone({ place: r.kept ? r.place : undefined }); }).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  };
  const result = fameText(fameSpec(run.game)!.mode, run.v);
  const late = done ? !done.place : place !== null && place > FAME_OFFER_TOP;
  return (
    <div className="backdrop top" onClick={() => { if (!busy) close(); }}>
      <div className={`modal gamemodal gamedialog recordoffer g-${run.game}`} role="dialog" aria-label="Hall of Fame" onClick={(e) => e.stopPropagation()} data-record={run.game} data-record-place={done?.place ?? place ?? undefined}>
        <GameHead dialog game={run.game} title={nameOf(run)} fame={false} onClose={close} />
        <div className="body">
          <p className="recordnum">{result}</p>
          {fm.removed ? <p>This account cannot be listed in the Hall of Fame.</p>
            : late ? <p data-record-late>This result is not among the first ten any more: the players in the table are ahead of it. Play again and try to pass them.</p>
              : done ? <p data-record-done>It is place {done.place} in the Hall of Fame, as <b>{fm.name}</b>.</p>
                : (
                  <form onSubmit={(e) => { e.preventDefault(); add(); }}>
                    <p>{place ? `This result came with the link you opened. It is place ${place} in the Hall of Fame. Put it there only if it is yours.` : 'This result came with the link you opened.'}</p>
                    {fm.name ? <p className="small muted">You are listed as {fm.name}. The row is public{fm.web ? ': in GateCape and on its web page, for anyone' : ' for everyone in GateCape'}.</p> : (
                      <>
                        <p className="small muted">Enter a name to be listed. It and your results in the tables are public: in GateCape and on its web page, for anyone.</p>
                        <input name="record-name" placeholder="Your name in the table" maxLength={FAME_NAME_MAX} value={nick} onChange={(e) => setNick(e.target.value)} autoCapitalize="words" autoCorrect="off" spellCheck={false} />
                      </>
                    )}
                    <div className="gameacts">
                      <button name="record-add" disabled={busy || place === null || (!fm.name && nick.trim().length < 2)}>Put it in the Hall of Fame</button>
                      <button type="button" className="secondary" name="record-no" disabled={busy} onClick={close}>Not now</button>
                    </div>
                  </form>
                )}
          {err && <p className="error" data-fame-error>{err}</p>}
          {(late || done) && <div className="gameacts"><button name="record-table" onClick={() => { const r = run; close(); setTable(r); }}>See the table</button></div>}
        </div>
      </div>
    </div>
  );
}
