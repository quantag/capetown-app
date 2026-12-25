// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import { HIDDEN, MISERE, NT, PASS, SIZES, SUIT_NAMES, act, bidOf, bidText, bids, cardName, contracts, deviceRandom, gameFrom, keptFrom, levelOf, loadPreferans, newGame, next, nextDeal, owed, playable, rankOf, says, savePreferans, shown, suitOf, totals, trumpOf, worth, type Deal, type Game, type PreferansState, type Seat } from '../lib/games/preferans';
import { decides, think } from '../lib/games/preferansAi';
import { G, GameHead, Lbl } from './GameKit';
import { I } from './icons';
import { Bid, Face, PlayCard, ScoreSheet } from './PreferansParts';
import type { PreferansSession } from '../lib/preferansSession';
import { countPlayLater } from '../lib/plays';
import { GameTalk } from './GameTalk';
import { withRules } from './Rules';
import { CardBackArt, preloadCourts } from './SolitaireCards';

/** A sheet of paper cut in three: the sign of the score. */
const SHEET = <path d="M4 4h16v16H4zM12 12V4M12 12l-8 8M12 12l8 8" />;
const COMPUTER = ['You', 'Misha', 'Alisa'];
/** Suits in a hand lie in turn black and red. */
const PLACE = [0, 2, 1, 3];
const sorted = (h: number[], trump?: number) => [...h].sort((a, b) => (suitOf(b) === trump ? 1 : 0) - (suitOf(a) === trump ? 1 : 0) || PLACE[suitOf(a)] - PLACE[suitOf(b)] || rankOf(b) - rankOf(a));
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const s1 = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** On a misère both defenders catch together, so the player at the table moves the cards of both. */
const whoDecides = (g: Game): Seat => { const d = g.deal; return d.phase === 'play' && d.contract === MISERE && d.declarer !== 0 && d.turn !== d.declarer && d.open ? 0 : decides(g); };
/** `is` for a name, `are` for You. */
const does = (name: string, one: string, you: string) => `${name} ${name === 'You' ? you : one}`;

/** What came of a deal, in a sentence or two. */
function outcome(d: Deal, NAMES: string[]): string {
  const b = d.contract, p = d.declarer!;
  if (b === undefined) return `All passed. Tricks: ${NAMES.map((n, s) => `${n === 'You' ? 'you' : n} ${d.taken[s]}`).join(', ')}.`;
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
 *
 * With `match` it is the same table for three people, each on their own device (lib/preferansSession.ts): the cards
 * of the others are not known here at all, and there is neither advice nor a hall of fame.
 */
function PreferansGame({ onClose, onMatch, match }: { onClose: () => void; onMatch?: (size: number) => void; match?: { open: (onChange: () => void) => PreferansSession } }) {
  const [, setRev] = useState(0);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<{ text: string; word: string } | null>(null);
  const [no, setNo] = useState('');
  const [ask, setAsk] = useState(false);
  const [pick, setPick] = useState(false);
  const [paper, setPaper] = useState(false);
  const [friends, setFriends] = useState(false);
  const session = useRef<PreferansSession | null>(null);
  /** The deal and the tricks that were shown last, to hear and to hold what the others did. */
  const seen = useRef({ no: 0, tricks: 0, acts: 0, over: false, tick: 0 });
  const net = session.current, ME: Seat = net?.seat ?? 0, NAMES = net?.slots.length ? net.names() : COMPUTER;
  const st = useRef<PreferansState | null>(null);
  const game = useRef<Game | null>(null);
  /** The last trick stays on the table for a moment. */
  const held = useRef(false);
  const heldAt = useRef(0);
  /** Every new state has a number; thinking that belongs to an older one is dropped. */
  const run = useRef(0);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const table = useRef<HTMLDivElement>(null);

  const keep = () => { const s = st.current; if (!s) return; s.game = game.current ?? undefined; const copy = { ...s, best: { ...s.best } }; saving.current = saving.current.then(() => savePreferans(copy)).catch(() => {}); };
  const show = () => { run.current++; setRev((r) => r + 1); };

  /** One move at the table, of anybody. */
  const go = (word: string) => {
    const g = game.current; if (!g) return false;
    if (session.current) { const ok = !!session.current.table?.say(word); if (ok) { setNo(''); setSel([]); } return ok; }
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

  /** Something happened at the table of three. */
  const heard = () => {
    const ses = session.current; if (!ses) return;
    const g = ses.view(), was = seen.current;
    game.current = g ?? null;
    if (g) {
      const tricks = g.deal.tricks.filter((t) => t.winner !== undefined).length, acts = g.deal.words.length + g.deal.says.length + g.deal.tricks.reduce((n, t) => n + t.cards.length, 0) + (g.deal.contract ?? -1);
      if (g.no !== was.no) { if (was.no) sfx('flip'); setSel([]); setNo(''); held.current = false; }
      else if (acts !== was.acts) { sfx(g.deal.phase === 'play' || g.deal.phase === 'done' ? 'card' : 'place'); if (tricks > was.tricks) { held.current = true; heldAt.current = performance.now(); } else if (g.deal.tricks[g.deal.tricks.length - 1]?.winner === undefined) held.current = false; }
      seen.current = { ...was, no: g.no, tricks, acts };
    }
    const over = !!ses.table?.end; if (over && !was.over) { seen.current.over = true; held.current = false; sfx(g && ses.table!.end!.why === 'over' && totals(ses.table!.sheet)[ses.seat] > 0 ? 'win' : 'over'); }
    show();
  };

  useEffect(() => {
    let live = true;
    preloadCourts();
    if (match) {
      const ses = match.open(() => { if (live) heard(); });
      session.current = ses; setReady(true); show();
      if (import.meta.env.DEV) Object.assign(window, { __preferansNet: ses });
      return () => { live = false; ses.close(); session.current = null; };
    }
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
    if (session.current && !held.current) {
      // The last card falls by itself here too.
      if (!session.current.table?.mine() || d.phase !== 'play' || d.hands[d.turn].length !== 1) return;
      const t = setTimeout(() => { go(`c${d.hands[d.turn][0]}`); }, 500);
      return () => clearTimeout(t);
    }
    if (held.current) { const t = setTimeout(() => { if (held.current && (session.current || run.current === mine)) clear(); }, session.current ? Math.max(200, 1500 - (performance.now() - heldAt.current)) : 1500); return () => clearTimeout(t); }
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

  const g = game.current, d = g?.deal, mine = !!g && !held.current && d!.phase !== 'done' && (net ? !!net.table?.mine() : whoDecides(g) === ME);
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
  const away = (s: Seat) => !!net?.away().some((x) => x.seat === s);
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
  const at = (s: number) => (s - ME + 3) % 3;
  /** How many cards a hidden hand still has: two of the declarer's were put away, and nobody saw which. */
  const backs = (s: Seat) => d!.hands[s].length - (net && s === d!.declarer && d!.blind ? 2 : 0);
  const seat = (s: Seat, side: 'left' | 'right') => {
    if (!d) return null;
    const cards = d.hands[s], see = shown(d) && s !== d.declarer, w = words(s), turn = d.phase !== 'done' && !held.current && d.turn === s, mineToo = see && mine && d.turn === s;
    return (
      <div className={`prfseat ${side}${turn ? ' turn' : ''}`} data-seat={at(s)} data-away={away(s) || undefined}>
        <div className="prfwho">
          <Face who={side === 'left' ? 'misha' : 'alisa'} glad={d.phase === 'done' && d.notes.some((n) => n.s === s && n.kind !== 'hill' && n.n > 0)} />
          <span><b><span className="prfname">{NAMES[s]}</span>{d.dealer === s && <i className="prfdealer" title="Dealer">D</i>}</b><small>{role(s)}{d.phase === 'play' || d.phase === 'done' ? <em data-taken={d.taken[s]}>{s1(d.taken[s], 'trick')}</em> : null}</small></span>
          {w && <div className="prfsay" data-say>{w}</div>}
        </div>
        <div className={`prfcards${see ? ' open' : ''}`} data-open={see || undefined}>
          {see ? sorted(cards, trump).map((c) => <i key={c}><PlayCard c={c} small off={mineToo && !can.includes(c)} on={tip?.word === `c${c}`} onPick={mineToo ? tap : undefined} /></i>) : Array.from({ length: backs(s) }, (_, i) => <i key={i}><PlayCard small /></i>)}
        </div>
      </div>
    );
  };

  /** The cards in the middle: the talon when it lies open, or the trick. */
  const middle = () => {
    if (!d) return null;
    if (d.phase === 'bid' || d.talon[0] >= HIDDEN) return mine ? null : <div className="prftalon" data-talon="shut"><PlayCard /><PlayCard /></div>;
    if (d.phase === 'drop' || (d.phase === 'game' && !mine)) return <div className="prftalon" data-talon="open">{d.talon.map((c) => <PlayCard key={c} c={c} />)}</div>;
    // Everybody has seen the talon: it stays in sight while the others decide, and longer on a misère.
    const talon = d.contract !== undefined && d.phase !== 'done' && (d.phase !== 'play' || d.contract === MISERE || !d.tricks.length) && <div className="prflead" data-talon="seen"><span>{d.talon.map((c) => <PlayCard key={c} c={c} />)}</span><small>The talon</small></div>;
    if (d.phase !== 'play') return talon || null;
    const t = d.tricks[d.tricks.length - 1], on = t && (t.winner === undefined || held.current) ? t : undefined, k = on ? d.tricks.length - 1 : d.tricks.length;
    return <>
      {talon}
      {d.contract === undefined && k < 2 && d.talon[k] < HIDDEN && <div className="prflead" data-lead={d.talon[k]}><PlayCard c={d.talon[k]} /><small>The talon leads</small></div>}
      <div className={`prftrick${held.current ? ' held' : ''}`}>{on?.cards.map(({ s, c }) => <div key={c} className={`at${at(s)}${held.current && on.winner === s ? ' won' : ''}`}><PlayCard c={c} /></div>)}</div>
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
        <b>{does(NAMES[d.declarer!], 'plays', 'play')} <Bid b={b} /></b>
        <span className="small">{d.whisters.length ? `${does(NAMES[d.whisters[0]], 'whists', 'whist')}. ${levelOf(b) >= 8 ? 'If you go along, you answer for the one trick you two owe.' : `Together you owe ${owed(b)} tricks, half of them you.`}` : `The whist owes ${s1(owed(b), 'trick')}. Each trick pays ${v} whists.`}</span>
        <div className="prfrow"><button name="prf-whist" className={tip?.word === 'ww' ? 'on' : ''} onClick={() => go('ww')}>Whist</button>{list.includes('h') && <button name="prf-half" className={`secondary${tip?.word === 'wh' ? ' on' : ''}`} onClick={() => go('wh')}>Half whist</button>}<button name="prf-nowhist" className={`secondary${tip?.word === 'wp' ? ' on' : ''}`} onClick={() => go('wp')}>Pass</button></div>
      </div>;
    }
    if (d.phase === 'how') return <div className="prfbox" data-ask="how"><b>How do you whist?</b><span className="small">With open cards you play for both defenders, and everybody sees both hands.</span><div className="prfrow"><button name="prf-open" onClick={() => go('o1')}>Open</button><button name="prf-closed" className="secondary" onClick={() => go('o0')}>Closed</button></div></div>;
    return null;
  };

  const status = () => {
    if (net) {
      if (net.table?.end || !net.table) return '';
      if (net.offline) return 'The connection was lost. Trying again…';
      const gone = net.away(); if (gone.length) return `${gone.map((x) => NAMES[x.seat]).join(' and ')} left or lost the connection. The cards wait.`;
      if (d?.phase === 'done' && !net.table.settled()) return 'All three devices check the deal…';
      if (d?.phase === 'done') return '';
      if (d && !mine && !no && !held.current && net.table.waiting().length > 1) return 'The cards are being opened…';
    }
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
      const who = NAMES[net ? net.table?.waiting()[0] ?? d.turn : d.turn];
      return who === 'You' ? goal : `${who} is thinking. ${goal}`;
    }
    if (mine) return '';
    const who = NAMES[net ? net.table?.waiting()[0] ?? d.turn : whoDecides(g!)];
    return who === 'You' ? '' : `${who} is thinking.`;
  };

  const end = net?.table?.end, sheet = net?.table ? net.table.sheet : g?.sheet, sum = sheet ? totals(sheet) : [0, 0, 0], order = ([0, 1, 2] as Seat[]).sort((a, b) => sum[b] - sum[a]);
  const over = (net ? !!end && !!sheet : !!g?.over) && !held.current, ended = !held.current && (over || (d?.phase === 'done' && (!net || !!net.table?.settled())));
  const results = <div className="prftotals">{([ME, next(ME), next(next(ME))] as Seat[]).map((s) => <span key={s} className={sum[s] > 0 ? 'up' : ''}><small>{NAMES[s]}</small><b data-total={at(s)}>{signed(sum[s])}</b></span>)}</div>;
  /** Why a match of three people is over, when it is not because the pools are full. */
  const why = () => {
    if (!end || end.why === 'over') return '';
    const who = end.seat === undefined ? '' : NAMES[end.seat], you = who === 'You';
    return end.why === 'left' ? `${who} left the match. What counts is the score of the deals played to the end.`
      : end.why === 'gone' ? `${who} left or lost the connection. What counts is the score of the deals played to the end.`
        : end.why === 'cheat' ? (you ? 'This device sent something the rules do not allow.' : `The app of ${who} sent something the rules do not allow, so the match ends here. The last deal does not count.`)
          : end.why === 'copy' ? 'This device has an older copy of the match than the others and cannot go on with it.'
            : 'The devices could not agree on the cards, so the match ends here. The last deal does not count. Nobody can say whose device it was.';
  };
  const readyNow = net?.table?.ready, waitNext = net && !end && ended ? [0, 1, 2].filter((s) => s !== ME && !net.table!.readySeats().includes(s)).map((s) => NAMES[s]) : [], roster = net?.phase === 'lobby' ? net.roster().map((p) => net.nameOf(p.id)) : [];
  const lobby = net && net.phase !== 'table' && (
    <div className="gover prfstart" data-lobby={net.phase}>
      {net.phase === 'joining' && <b>Joining the table…</b>}
      {net.phase === 'lobby' && <>
        <b>{roster.length > 2 ? 'All three are here' : `Waiting for ${roster.length > 1 ? 'one more' : 'two more'}`}</b>
        <ol className="vbrows prfroster">{[0, 1, 2].map((i) => <li key={i} className={roster[i] === 'You' ? 'me' : ''}><i className={roster[i] ? '' : 'none'} /><span>{roster[i] ?? 'Nobody yet'}</span></li>)}</ol>
        {roster.length > 2 && (net.host() ? <button name="prf-start" onClick={() => { sfx('start'); void net.start(); countPlayLater('preferans'); }}><Lbl d={G.play}>Start the match</Lbl></button> : <span className="small">{does(roster[0], 'starts', 'start')} the match.</span>)}
        <span className="small muted">{roster.length > 2 ? `Pools up to ${net.size}. Who sits where is drawn by lot.` : 'They join from the card in the chat.'}</span>
      </>}
      {net.phase === 'full' && <><b>This table is full</b><span>Three people are already playing.</span></>}
      {net.phase === 'late' && <><b>This match has already started</b><span>Ask for a new one in the chat.</span></>}
      {net.phase === 'elsewhere' && <><b>This table is open in another window</b><span>Go on there, or close it first.</span></>}
      {net.phase === 'error' && <><b>The table could not be joined</b><span>{net.error.replace('Races', 'Matches')}</span></>}
      {net.phase !== 'joining' && net.phase !== 'lobby' && <button name="prf-leave" onClick={onClose}>Back to the chat</button>}
    </div>
  );
  const goneLong = net?.table && !end ? net.away().find((x) => x.long) : undefined;
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal preferans" onClick={(e) => e.stopPropagation()} onKeyDown={onKey} data-preferans={!ready ? '' : !g ? 'start' : over ? 'over' : d!.phase} data-mine={mine} data-deal={g?.no} data-contract={d?.contract ?? ''} data-size={net?.size ?? g?.size} data-net={net?.phase} data-end={end?.why}>
        <GameHead game="preferans" title={match ? 'Preferans for three' : 'Preferans'} counted={!match} duel={!!match} fameOpt={g?.size ?? st.current?.size ?? 10} about={<>
          The classic card game for three, with the Sochi score. 32 cards, ten for each and two in the talon. The highest bid takes the talon, puts two cards away and names the contract: a number of tricks, 6 to 10, and trumps, or a misère, which is no trick at all. You must follow suit, and with none of it you must play a trump.
          <br /><br />The other two whist or pass. Against 6 a whist owes four tricks, against 7 two, from 8 on one. Contracts are worth 2, 4, 6, 8 and 10, a misère 10: into the pool when made, on the hill for each trick short. A whister writes as much for each trick, and answers in full for the tricks owed. When a contract fails, both others are paid for each trick short. If all pass, everybody plays for as few tricks as possible: a point on the hill for each, a point in the pool for none; the talon leads the first two tricks.
          <br /><br />The match ends when all three pools are full. Extra pool points help the others for ten whists each. A point of pool or hill is ten whists shared by three. You play for points only.
          <br /><br />{match ? 'Nobody deals: the three devices shuffle the cards together, and a card opens only when all three agree. So no player, nobody else in the chat and no server sees a card that is still hidden, unless two of the players work together. You can close the window and come back to the same cards on this device. If somebody stays away for two minutes, the other two can end the match.' : <>Misha and Alisa see only what a player at their place may see. Advice shows what they would do in yours; a match with advice gets no place in the hall of fame. The match stays on this device, so it works with no connection too.</>}</>} onClose={onClose} />
        <CardBackArt />
        <div className="body">
          <div className="garea prfarea">
            <div className="prftable" ref={table} onClick={() => clear()}>
              {d && g && <>
                {seat(next(ME), 'left')}{seat(next(next(ME)), 'right')}
                <div className="prfmid">
                  {(d.phase === 'play') && <div className="prfgame" data-game>{d.contract === undefined ? 'All-pass' : <><Bid b={d.contract} /><small className="prfname">{d.declarer === ME ? 'you' : NAMES[d.declarer!]}</small></>}</div>}
                  {middle()}
                  {choice()}
                </div>
                <div className={`prfme${!held.current && d.phase !== 'done' && d.turn === ME ? ' turn' : ''}`} data-seat={0}>
                  <div className="prfwho"><span><b>You{d.dealer === ME && <i className="prfdealer" title="Dealer">D</i>}</b><small>{role(ME)}{d.phase === 'play' || d.phase === 'done' ? <em data-taken={d.taken[ME]}>{s1(d.taken[ME], 'trick')}</em> : null}</small></span>{!mine && words(ME) && <div className="prfsay">{words(ME)}</div>}</div>
                  <div className="prfmine" style={{ '--n': d.hands[ME].length } as React.CSSProperties}>
                    {sorted(d.hands[ME], trump === NT ? undefined : trump).map((c) => <i key={c}><PlayCard c={c} on={sel.includes(c) || tip?.word === `c${c}`} off={mine && d.phase === 'play' && !can.includes(c)} onPick={tap} /></i>)}
                  </div>
                </div>
              </>}
              {lobby}
              {net?.phase === 'table' && !g && !end && <div className="gover prfstart" data-mixing={net.table!.mixed()}><b>The cards are being shuffled</b><span>All three devices shuffle them, one after another, so that nobody knows where a card lies.</span><progress max={7} value={net.table!.mixed()} /></div>}
              {ready && !match && (!g || pick) && <div className="gover prfstart" data-prfstart><b>{friends ? 'With two friends' : 'How long a match?'}</b><span>{friends ? 'A group chat gets a card to join, and you play when three are here. ' : ''}Three pools have to be filled up to this number.</span><div className="prfrow">{SIZES.map((n) => <button key={n} name={`prf-size-${n}`} className={n === (st.current?.size ?? 10) ? '' : 'secondary'} onClick={() => (friends ? onMatch?.(n) : start(n))}>{n}<small>{{ 6: 'short', 10: 'usual', 20: 'long' }[n]}</small></button>)}</div>{onMatch && <button name="prf-who" className="secondary" onClick={() => setFriends(!friends)}><Lbl d={friends ? G.play : G.duel}>{friends ? 'Against the computer' : 'Play with friends'}</Lbl></button>}{pick && <button name="prf-back" className="link" onClick={() => setPick(false)}>Back to the table</button>}</div>}
              {(g && d || over) && !pick && (ended || paper) && (
                <div className="prfpaper" data-paper={ended ? (over ? 'over' : 'deal') : 'look'} onClick={(e) => e.stopPropagation()}>
                  <b>{why() ? 'The match is over' : over ? (order[0] === ME ? 'You won the match!' : `${NAMES[order[0]]} won the match`) : ended ? outcome(d!, NAMES) : 'The score'}</b>
                  {why() ? <span className="small" data-why={end!.why}>{why()}</span> : over && d && <span className="small">{outcome(d, NAMES)}</span>}
                  <ScoreSheet sheet={sheet!} size={net?.size ?? g!.size} me={ME} names={NAMES} notes={ended && d && !why() ? d.notes : []} />
                  <span className="small muted">{over ? 'The final result, in whists' : 'If the match ended now, in whists'}</span>
                  {results}
                  {net && over ? <button name="prf-leave" onClick={onClose}>Back to the chat</button> : net && ended ? <>{waitNext.length > 0 && readyNow && <span className="small" data-waitnext>Waiting for {waitNext.join(' and ')}…</span>}{!readyNow && <button name="prf-next" onClick={() => { sfx('tap'); net.table!.next(); }}><Lbl d={G.play}>Next deal</Lbl></button>}</> : over ? <button name="prf-again" onClick={() => setPick(true)}><Lbl d={G.again}>Play again</Lbl></button> : ended ? <button name="prf-next" onClick={deal}><Lbl d={G.play}>Next deal</Lbl></button> : <button name="prf-paper-close" className="secondary" onClick={() => setPaper(false)}>Back to the table</button>}
                </div>
              )}
            </div>
          </div>
          {net?.room && (net.phase === 'lobby' || net.phase === 'table') && <GameTalk room={net.room} where="at the table" />}
          <div className={`gstatus${no ? ' bad' : ''}`} data-prfstatus aria-live="polite">{status()}</div>
          <div className="gameacts">
            {net ? (net.table && !end && <>
              {d?.phase === 'drop' && mine && <button name="prf-drop" disabled={sel.length !== 2} onClick={() => go(`d${sel.join('.')}`)}><Lbl d={G.play}>Put away</Lbl></button>}
              {goneLong && <button name="prf-without" disabled={net.table.wants(goneLong.seat).includes(ME)} onClick={() => { void net.table!.without(goneLong.seat); }}>{net.table.wants(goneLong.seat).includes(ME) ? 'Waiting for the other one' : `End without ${NAMES[goneLong.seat]}`}</button>}
              {ask ? <><span className="small">Give up the match for all three?</span><button name="prf-quit-yes" className="danger" onClick={() => { setAsk(false); void net.table!.leave(); }}>Give up</button><button name="prf-quit-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></> : <>
                <button name="prf-paper" className="secondary" disabled={!g || ended} onClick={() => setPaper(!paper)}><Lbl d={SHEET}>Score</Lbl></button>
                <button name="prf-quit" className="secondary" onClick={() => setAsk(true)}>Give up</button>
              </>}
            </>) : ask ? <><span className="small">Leave this match for a new one?</span><button name="prf-new-yes" className="danger" onClick={() => { setAsk(false); setPick(true); }}>New match</button><button name="prf-new-no" className="secondary" onClick={() => setAsk(false)}>Keep playing</button></> : <>
              {d?.phase === 'drop' && mine && <button name="prf-drop" disabled={sel.length !== 2} onClick={() => go(`d${sel.join('.')}`)}><Lbl d={G.play}>Put away</Lbl></button>}
              <button name="prf-paper" className="secondary" disabled={!g || ended} onClick={() => setPaper(!paper)}><Lbl d={SHEET}>Score</Lbl></button>
              <button name="prf-hint" className="secondary" disabled={!mine || busy} onClick={() => void hint()}><Lbl d={I.info}>Advice</Lbl></button>
              <button name="prf-new" className="secondary" disabled={!g || pick} onClick={() => (over ? setPick(true) : setAsk(true))}><Lbl d={G.again}>New</Lbl></button>
              {onMatch && <button name="prf-friends" className="secondary" disabled={pick || !g} onClick={() => { setFriends(true); setPick(true); }}><Lbl d={G.duel}>Friends</Lbl></button>}
            </>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Preferans = withRules('preferans', PreferansGame);
