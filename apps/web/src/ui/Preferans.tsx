// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import { MISERE, NT, PASS, SIZES, SUIT_NAMES, act, bidOf, bidText, bids, cardName, contracts, deviceRandom, gameFrom, keptFrom, levelOf, loadPreferans, newGame, nextDeal, owed, playable, rankOf, says, savePreferans, shown, suitOf, totals, trumpOf, worth, type Deal, type Game, type PreferansState, type Seat } from '../lib/games/preferans';
import { decides, think } from '../lib/games/preferansAi';
import { G, GameHead, Lbl } from './GameKit';
import { I } from './icons';
import { Bid, Face, PlayCard, ScoreSheet } from './PreferansParts';
import { withRules } from './Rules';
import { CardBackArt, preloadCourts } from './SolitaireCards';

const ME: Seat = 0;
/** A sheet of paper cut in three: the sign of the score. */
const SHEET = <path d="M4 4h16v16H4zM12 12V4M12 12l-8 8M12 12l8 8" />;
const NAMES = ['You', 'Misha', 'Alisa'];
/** Suits in a hand lie in turn black and red. */
const PLACE = [0, 2, 1, 3];
const sorted = (h: number[], trump?: number) => [...h].sort((a, b) => (suitOf(b) === trump ? 1 : 0) - (suitOf(a) === trump ? 1 : 0) || PLACE[suitOf(a)] - PLACE[suitOf(b)] || rankOf(b) - rankOf(a));
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const s1 = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** On a misère both defenders catch together, so the player at the table moves the cards of both. */
const whoDecides = (g: Game): Seat => { const d = g.deal; return d.phase === 'play' && d.contract === MISERE && d.declarer !== ME && d.turn !== d.declarer && d.open ? ME : decides(g); };

/** What came of a deal, in a sentence or two. */
function outcome(d: Deal): string {
  const b = d.contract, p = d.declarer!;
  if (b === undefined) return `All passed. Tricks: you ${d.taken[0]}, Misha ${d.taken[1]}, Alisa ${d.taken[2]}.`;
  const who = NAMES[p], t = d.taken[p];
  if (b === MISERE) return t ? `${who} took ${s1(t, 'trick')} on a misère.` : `${who} made the misère: no trick at all.`;
  const half = d.says.find((x) => x.v === 'h');
  if (!d.whisters.length) return half ? `${NAMES[half.s]} left for half the whist, so ${bidText(b)} counts as made.` : `Nobody whisted: ${bidText(b)} counts as made.`;
  const short = levelOf(b) - t, miss = owed(b) - (10 - t);
  return `${who} played ${bidText(b)} and took ${t}${short > 0 ? `, ${short} short` : ''}.${miss > 0 ? ` The whist is ${s1(miss, 'trick')} short.` : ''}`;
}

/**
 * Preferans for one player against two of the computer (rules in lib/games/preferans.ts, the players in
 * preferansAi.ts). The match is kept after every move. Nothing leaves the device except a result for the hall of
 * fame, when the player joined it.
 */
function PreferansGame({ onClose }: { onClose: () => void }) {
  const [, setRev] = useState(0);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<{ text: string; word: string } | null>(null);
  const [no, setNo] = useState('');
  const [ask, setAsk] = useState(false);
  const [pick, setPick] = useState(false);
  const [paper, setPaper] = useState(false);
  const st = useRef<PreferansState | null>(null);
  const game = useRef<Game | null>(null);
  /** The last trick stays on the table for a moment. */
  const held = useRef(false);
  /** Every new state has a number; thinking that belongs to an older one is dropped. */
  const run = useRef(0);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const table = useRef<HTMLDivElement>(null);

  const keep = () => { const s = st.current; if (!s) return; s.game = game.current ?? undefined; const copy = { ...s, best: { ...s.best } }; saving.current = saving.current.then(() => savePreferans(copy)).catch(() => {}); };
  const show = () => { run.current++; setRev((r) => r + 1); };

  /** One move at the table, of anybody. */
  const go = (word: string) => {
    const g = game.current; if (!g) return false;
    const d = g.deal, tricks = d.tricks.filter((t) => t.winner !== undefined).length, was = d.phase;
    if (!act(g, word)) return false;
    setTip(null); setNo(''); setSel([]);
    if (word[0] === 'c') { sfx('card'); if (d.tricks.filter((t) => t.winner !== undefined).length > tricks) held.current = true; }
    else sfx(word === `b${PASS}` || word === 'wp' ? 'tap' : word[0] === 'd' ? 'slide' : 'place');
    if (was !== 'done' && d.phase === 'done' && g.over) {
      const s = st.current!, mine = totals(g.sheet)[ME];
      s.played++;
      if (mine > 0 && mine >= Math.max(...totals(g.sheet))) s.won++;
      if (!s.hints && mine > 0) { s.best[g.size] = Math.max(mine, s.best[g.size] ?? 0); fameDone('preferans', String(g.size), mine); }
    }
    keep(); show();
    return true;
  };

  useEffect(() => {
    let live = true;
    preloadCourts();
    loadPreferans().then((s) => { if (!live) return; st.current = s; game.current = s.game ?? null; setReady(true); show(); });
    if (import.meta.env.DEV) (window as unknown as { __preferans?: unknown }).__preferans = { get: () => game.current, kept: () => game.current && keptFrom(game.current), set: (k: unknown) => { const g = gameFrom(k); if (!g) return false; game.current = g; held.current = false; keep(); show(); return true; }, go };
    return () => { live = false; run.current++; };
  }, []);

  /** Works on a decision a few milliseconds at a time, so that the page never stands still. */
  const ponder = async (seat: Seat): Promise<string | null> => {
    const mine = run.current, g = game.current!, it = think(g, seat, deviceRandom);
    for (;;) {
      const till = performance.now() + 9;
      do { const r = it.next(); if (r.done) return run.current === mine ? r.value : null; } while (performance.now() < till);
      await new Promise((r) => setTimeout(r, 0));
      if (run.current !== mine) return null;
    }
  };
  const clear = () => { if (held.current) { held.current = false; show(); } };

  // What happens by itself: the trick is cleared away, the computer moves, the player's last card falls.
  const rev = run.current;
  useEffect(() => {
    const g = game.current; if (!g) return;
    const mine = run.current, d = g.deal;
    if (held.current) { const t = setTimeout(() => { if (run.current === mine) clear(); }, 1500); return () => clearTimeout(t); }
    if (d.phase === 'done') { if (g.over) sfx(totals(g.sheet)[ME] > 0 ? 'win' : 'over'); return; }
    const who = whoDecides(g);
    if (who === ME) {
      if (d.phase !== 'play' || d.hands[d.turn].length !== 1) return;
      const t = setTimeout(() => { if (run.current === mine) go(`c${d.hands[d.turn][0]}`); }, 500);
      return () => clearTimeout(t);
    }
    const from = performance.now(), wait = d.phase === 'play' ? 550 : 800;
    let t: ReturnType<typeof setTimeout> | undefined;
    void ponder(who).then((w) => { if (w) t = setTimeout(() => { if (run.current === mine) go(w); }, Math.max(0, wait - (performance.now() - from))); });
    return () => clearTimeout(t);
  }, [rev, ready]);

  const start = (size: number) => {
    const s = st.current; if (!s) return;
    s.size = size; s.hints = 0; game.current = newGame(size, deviceRandom); held.current = false;
    setAsk(false); setPick(false); setPaper(false); setSel([]); setTip(null); sfx('start'); keep(); show();
  };
  const deal = () => { const g = game.current; if (!g) return; nextDeal(g, deviceRandom); setSel([]); setTip(null); sfx('flip'); keep(); show(); };
  const hint = async () => {
    const g = game.current; if (!g || busy) return;
    setBusy(true);
    const w = await ponder(ME); setBusy(false);
    if (!w) return;
    st.current!.hints++; keep();
    const n = Number(w.slice(1)), two = w.slice(1).split('.').map(Number);
    const text = w[0] === 'b' ? (n === PASS ? 'I would pass.' : `I would bid ${bidText(n)}.`) : w[0] === 'd' ? `I would put away the ${two.map(cardName).join(' and the ')}.` : w[0] === 'g' ? `I would play ${bidText(n)}.`
      : w === 'ww' ? 'I would whist.' : w === 'wh' ? 'I would leave for half the whist.' : w === 'wp' ? 'I would pass.' : w[0] === 'o' ? 'I would lay the cards open.' : `I would play the ${cardName(n)}.`;
    if (w[0] === 'd') setSel(two);
    setTip({ text, word: w }); sfx('pick');
  };

  const g = game.current, d = g?.deal, mine = !!g && !held.current && d!.phase !== 'done' && whoDecides(g) === ME;
  const can = d && mine && d.phase === 'play' ? playable(d) : [];
  const trump = d?.contract === undefined ? undefined : trumpOf(d.contract);
  const tap = (c: number) => {
    if (held.current) { clear(); return; }
    if (!d || !mine) return;
    if (d.phase === 'drop') { sfx('tap'); setSel(sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c].slice(-2)); return; }
    if (d.phase !== 'play') return;
    if (can.includes(c)) { go(`c${c}`); return; }
    sfx('nope');
    if (!d.hands[d.turn].includes(c)) { setNo('It is the turn of the other hand.'); return; }
    const lead = d.tricks[d.tricks.length - 1], suit = lead && lead.winner === undefined ? lead.suit : suitOf(d.talon[Math.min(1, d.tricks.length)]);
    setNo(d.hands[d.turn].some((x) => suitOf(x) === suit) ? `You have to follow with ${SUIT_NAMES[suit]}.` : `No ${SUIT_NAMES[suit]}: you have to play a trump.`);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const all = [...(table.current?.querySelectorAll<HTMLButtonElement>('.prfmine .prfcard') ?? [])], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (!all.length) return;
    e.preventDefault(); all[i < 0 ? 0 : (i + (e.key === 'ArrowLeft' ? all.length - 1 : 1)) % all.length].focus();
  };

  // ---- what each player has said ----
  const words = (s: Seat): ReactNode => {
    if (!d) return null;
    if (d.phase === 'bid') { const w = d.words.filter((x) => x.s === s).pop(); return w && <Bid b={w.b} />; }
    if (d.phase === 'whist' || d.phase === 'how') { const w = d.says.filter((x) => x.s === s).pop(); return s === d.declarer ? <Bid b={d.contract!} /> : w && { w: 'Whist', p: 'Pass', h: 'Half whist' }[w.v]; }
    if ((d.phase === 'drop' || d.phase === 'game') && s === d.declarer) return <Bid b={d.high} />;
    return null;
  };
  const role = (s: Seat): ReactNode => {
    if (!d || d.phase !== 'play' && d.phase !== 'done') return null;
    if (d.contract === undefined) return null;
    if (s === d.declarer) return <Bid b={d.contract} />;
    return d.contract === MISERE ? 'catches' : d.whisters.includes(s) ? 'whist' : 'pass';
  };
  const seat = (s: Seat, side: 'left' | 'right') => {
    if (!d) return null;
    const cards = d.hands[s], see = shown(d) && s !== d.declarer, w = words(s), turn = d.phase !== 'done' && !held.current && d.turn === s, mineToo = see && mine && d.turn === s;
    return (
      <div className={`prfseat ${side}${turn ? ' turn' : ''}`} data-seat={s}>
        <div className="prfwho">
          <Face who={s === 1 ? 'misha' : 'alisa'} glad={d.phase === 'done' && d.notes.some((n) => n.s === s && n.kind !== 'hill' && n.n > 0)} />
          <span><b>{NAMES[s]}{d.dealer === s && <i className="prfdealer" title="Dealer">D</i>}</b><small>{role(s)}{d.phase === 'play' || d.phase === 'done' ? <em data-taken={d.taken[s]}>{s1(d.taken[s], 'trick')}</em> : null}</small></span>
          {w && <div className="prfsay" data-say>{w}</div>}
        </div>
        <div className={`prfcards${see ? ' open' : ''}`} data-open={see || undefined}>
          {see ? sorted(cards, trump).map((c) => <i key={c}><PlayCard c={c} small off={mineToo && !can.includes(c)} on={tip?.word === `c${c}`} onPick={mineToo ? tap : undefined} /></i>) : cards.map((_, i) => <i key={i}><PlayCard small /></i>)}
        </div>
      </div>
    );
  };

  /** The cards in the middle: the talon when it lies open, or the trick. */
  const middle = () => {
    if (!d) return null;
    if (d.phase === 'bid') return mine ? null : <div className="prftalon" data-talon="shut"><PlayCard /><PlayCard /></div>;
    if (d.phase === 'drop' || (d.phase === 'game' && !mine)) return <div className="prftalon" data-talon="open">{d.talon.map((c) => <PlayCard key={c} c={c} />)}</div>;
    // Everybody has seen the talon: it stays in sight while the others decide, and longer on a misère.
    const talon = d.contract !== undefined && d.phase !== 'done' && (d.phase !== 'play' || d.contract === MISERE || !d.tricks.length) && <div className="prflead" data-talon="seen"><span>{d.talon.map((c) => <PlayCard key={c} c={c} />)}</span><small>The talon</small></div>;
    if (d.phase !== 'play') return talon || null;
    const t = d.tricks[d.tricks.length - 1], on = t && (t.winner === undefined || held.current) ? t : undefined, k = on ? d.tricks.length - 1 : d.tricks.length;
    return <>
      {talon}
      {d.contract === undefined && k < 2 && <div className="prflead" data-lead={d.talon[k]}><PlayCard c={d.talon[k]} /><small>The talon leads</small></div>}
      <div className={`prftrick${held.current ? ' held' : ''}`}>{on?.cards.map(({ s, c }) => <div key={c} className={`at${s}${held.current && on.winner === s ? ' won' : ''}`}><PlayCard c={c} /></div>)}</div>
    </>;
  };

  /** The grid of bids: levels down, suits across. */
  const grid = (list: number[], low: number) => (
    <div className="prfgrid" role="group" aria-label="Bids">
      {[6, 7, 8, 9, 10].filter((l) => l >= Math.min(levelOf(low === MISERE ? 16 : low), 10)).map((l) => [0, 1, 2, 3, 4].map((t) => { const b = bidOf(l, t); return <button key={b} name={`prf-b${b}`} className={tip && Number(tip.word.slice(1)) === b ? 'on' : ''} disabled={!list.includes(b)} aria-label={`${l} ${SUIT_NAMES[t]}`} onClick={() => go(`${d!.phase === 'bid' ? 'b' : 'g'}${b}`)}><Bid b={b} /></button>; }))}
    </div>
  );
  const choice = () => {
    if (!d || !mine) return null;
    if (d.phase === 'bid') {
      const list = bids(d), low = list.find((b) => b !== PASS);
      return <div className="prfbox" data-ask="bid">
        <b>{d.high === PASS ? 'Your bid' : <>Your bid, over <Bid b={d.high} /></>}</b>
        {low !== undefined && grid(list, low)}
        <div className="prfrow"><button name="prf-pass" className={`secondary${tip?.word === 'b-1' ? ' on' : ''}`} onClick={() => go(`b${PASS}`)}>Pass</button>{list.includes(MISERE) && <button name="prf-misere" className={`secondary${tip?.word === `b${MISERE}` ? ' on' : ''}`} onClick={() => go(`b${MISERE}`)}>Misère</button>}</div>
      </div>;
    }
    if (d.phase === 'game') return <div className="prfbox" data-ask="game"><b>Name your contract</b>{grid(contracts(d), d.high)}</div>;
    if (d.phase === 'whist') {
      const b = d.contract!, list = says(d), v = worth(b);
      return <div className="prfbox" data-ask="whist">
        <b>{NAMES[d.declarer!]} {d.declarer === ME ? 'play' : 'plays'} <Bid b={b} /></b>
        <span className="small">{d.whisters.length ? `${NAMES[d.whisters[0]]} whists. ${levelOf(b) >= 8 ? 'If you go along, you answer for the one trick you two owe.' : `Together you owe ${owed(b)} tricks, half of them you.`}` : `The whist owes ${s1(owed(b), 'trick')}. Each trick pays ${v} whists.`}</span>
        <div className="prfrow"><button name="prf-whist" className={tip?.word === 'ww' ? 'on' : ''} onClick={() => go('ww')}>Whist</button>{list.includes('h') && <button name="prf-half" className={`secondary${tip?.word === 'wh' ? ' on' : ''}`} onClick={() => go('wh')}>Half whist</button>}<button name="prf-nowhist" className={`secondary${tip?.word === 'wp' ? ' on' : ''}`} onClick={() => go('wp')}>Pass</button></div>
      </div>;
    }
    if (d.phase === 'how') return <div className="prfbox" data-ask="how"><b>How do you whist?</b><span className="small">With open cards you play for both defenders, and everybody sees both hands.</span><div className="prfrow"><button name="prf-open" onClick={() => go('o1')}>Open</button><button name="prf-closed" className="secondary" onClick={() => go('o0')}>Closed</button></div></div>;
    return null;
  };

  const status = () => {
    if (!d || d.phase === 'done') return '';
    if (no) return no;
    if (tip) return tip.text;
    if (busy) return 'Thinking it over…';
    if (d.phase === 'drop' && mine) return `The talon is yours: ${d.talon.map((c) => cardName(c)).join(' and ')}. Tap two cards to put away.`;
    if (d.phase === 'play') {
      if (held.current) { const w = d.tricks[d.tricks.length - 1].winner!; return w === ME ? 'Your trick.' : `The trick goes to ${NAMES[w]}.`; }
      const goal = d.contract === undefined ? 'All-pass: take as few tricks as you can.' : d.contract === MISERE ? (d.declarer === ME ? 'Misère: take no trick.' : `Make ${NAMES[d.declarer!]} take a trick.`) : '';
      if (mine) return `${d.turn === ME ? 'Your turn' : `Your turn, from ${NAMES[d.turn]}’s cards`}. ${goal}`;
      if (d.open && d.contract !== MISERE && d.turn === ME) return `${NAMES[d.whisters[0]]} plays your cards for the whist.`;
      return `${NAMES[d.turn]} is thinking. ${goal}`;
    }
    return mine ? '' : `${NAMES[whoDecides(g!)]} is thinking.`;
  };

  const sum = g ? totals(g.sheet) : [0, 0, 0], order = ([0, 1, 2] as Seat[]).sort((a, b) => sum[b] - sum[a]);
  const over = !!g?.over && !held.current, ended = d?.phase === 'done' && !held.current;
  const results = <div className="prftotals">{([0, 1, 2] as Seat[]).map((s) => <span key={s} className={sum[s] > 0 ? 'up' : ''}><small>{NAMES[s]}</small><b data-total={s}>{signed(sum[s])}</b></span>)}</div>;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal preferans" onClick={(e) => e.stopPropagation()} onKeyDown={onKey} data-preferans={!ready ? '' : !g ? 'start' : over ? 'over' : d!.phase} data-mine={mine} data-deal={g?.no} data-contract={d?.contract ?? ''} data-size={g?.size}>
        <GameHead game="preferans" title="Preferans" fameOpt={g?.size ?? st.current?.size ?? 10} about={<>
          The classic card game for three, with the Sochi score. 32 cards, ten for each and two in the talon. The highest bid takes the talon, puts two cards away and names the contract: a number of tricks, 6 to 10, and trumps, or a misère, which is no trick at all. You must follow suit, and with none of it you must play a trump.
          <br /><br />The other two whist or pass. Against 6 a whist owes four tricks, against 7 two, from 8 on one. Contracts are worth 2, 4, 6, 8 and 10, a misère 10: into the pool when made, on the hill for each trick short. A whister writes as much for each trick, and answers in full for the tricks owed. When a contract fails, both others are paid for each trick short. If all pass, everybody plays for as few tricks as possible: a point on the hill for each, a point in the pool for none; the talon leads the first two tricks.
          <br /><br />The match ends when all three pools are full. Extra pool points help the others for ten whists each. A point of pool or hill is ten whists shared by three. You play for points only.
          <br /><br />Misha and Alisa see only what a player at their place may see. Advice shows what they would do in yours; a match with advice gets no place in the hall of fame. The match stays on this device, so it works with no connection too.</>} onClose={onClose} />
        <CardBackArt />
        <div className="body">
          <div className="garea prfarea">
            <div className="prftable" ref={table} onClick={() => clear()}>
              {d && g && <>
                {seat(1, 'left')}{seat(2, 'right')}
                <div className="prfmid">
                  {(d.phase === 'play') && <div className="prfgame" data-game>{d.contract === undefined ? 'All-pass' : <><Bid b={d.contract} /><small>{d.declarer === ME ? 'you' : NAMES[d.declarer!]}</small></>}</div>}
                  {middle()}
                  {choice()}
                </div>
                <div className={`prfme${!held.current && d.phase !== 'done' && d.turn === ME ? ' turn' : ''}`} data-seat={0}>
                  <div className="prfwho"><span><b>You{d.dealer === ME && <i className="prfdealer" title="Dealer">D</i>}</b><small>{role(ME)}{d.phase === 'play' || d.phase === 'done' ? <em data-taken={d.taken[0]}>{s1(d.taken[0], 'trick')}</em> : null}</small></span>{!mine && words(ME) && <div className="prfsay">{words(ME)}</div>}</div>
                  <div className="prfmine" style={{ '--n': d.hands[ME].length } as React.CSSProperties}>
                    {sorted(d.hands[ME], trump === NT ? undefined : trump).map((c) => <i key={c}><PlayCard c={c} on={sel.includes(c) || tip?.word === `c${c}`} off={mine && d.phase === 'play' && !can.includes(c)} onPick={tap} /></i>)}
                  </div>
                </div>
              </>}
              {ready && (!g || pick) && <div className="gover prfstart" data-prfstart><b>How long a match?</b><span>Three pools have to be filled up to this number.</span><div className="prfrow">{SIZES.map((n) => <button key={n} name={`prf-size-${n}`} className={n === (st.current?.size ?? 10) ? '' : 'secondary'} onClick={() => start(n)}>{n}<small>{{ 6: 'short', 10: 'usual', 20: 'long' }[n]}</small></button>)}</div>{pick && <button name="prf-back" className="link" onClick={() => setPick(false)}>Back to the table</button>}</div>}
              {g && d && !pick && (ended || paper) && (
                <div className="prfpaper" data-paper={ended ? (over ? 'over' : 'deal') : 'look'} onClick={(e) => e.stopPropagation()}>
                  <b>{over ? (order[0] === ME ? 'You won the match!' : `${NAMES[order[0]]} won the match`) : ended ? outcome(d) : 'The score'}</b>
                  {over && <span className="small">{outcome(d)}</span>}
                  <ScoreSheet sheet={g.sheet} size={g.size} me={ME} names={NAMES} notes={ended ? d.notes : []} />
                  <span className="small muted">{over ? 'The final result, in whists' : 'If the match ended now, in whists'}</span>
                  {results}
                  {over ? <button name="prf-again" onClick={() => setPick(true)}><Lbl d={G.again}>Play again</Lbl></button> : ended ? <button name="prf-next" onClick={deal}><Lbl d={G.play}>Next deal</Lbl></button> : <button name="prf-paper-close" className="secondary" onClick={() => setPaper(false)}>Back to the table</button>}
                </div>
              )}
            </div>
          </div>
          <div className={`gstatus${no ? ' bad' : ''}`} data-prfstatus aria-live="polite">{status()}</div>
          <div className="gameacts">
            {ask ? <><span className="small">Leave this match for a new one?</span><button name="prf-new-yes" className="danger" onClick={() => { setAsk(false); setPick(true); }}>New match</button><button name="prf-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></> : <>
              {d?.phase === 'drop' && mine && <button name="prf-drop" disabled={sel.length !== 2} onClick={() => go(`d${sel.join('.')}`)}><Lbl d={G.play}>Put away</Lbl></button>}
              <button name="prf-paper" className="secondary" disabled={!g || ended} onClick={() => setPaper(!paper)}><Lbl d={SHEET}>Score</Lbl></button>
              <button name="prf-hint" className="secondary" disabled={!mine || busy} onClick={() => void hint()}><Lbl d={I.info}>Advice</Lbl></button>
              <button name="prf-new" className="secondary" disabled={!g || pick} onClick={() => (over ? setPick(true) : setAsk(true))}><Lbl d={G.again}>New</Lbl></button>
            </>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Preferans = withRules('preferans', PreferansGame);
