// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { I, Icon } from './icons';
import { onSfx, onSound, setSound, sfx, soundOn } from '../lib/gameSound';
import { musicOn, onMusic, playMusic, setMusic } from '../lib/gameMusic';
import { famePath } from '../lib/gamesSite';
import { appOpened } from '../lib/appUse';
import { onPlays, playsOf, readPlays, watchPlays } from '../lib/plays';
import { publicTables } from '../lib/famePublic';
import { recordLink } from '../lib/record';
import { APP_OPEN_URL } from '../lib/site';
import { coinState, onCoins, watchWins } from '../lib/coins';
import { FAME_NAME_MAX, FAME_OFFER_TOP, fameFlush, fameJoin, fameMine, fameNoted, famePlace, fameRun, fameSpec, fameState, fameText, fameTop, onFame, onFameDone, type FameRun } from '../lib/fame';

// The hall of fame is only loaded when somebody opens it (and never on the public games pages).
const FameTable = lazy(() => import('./Fame'));

/**
 * The parts every game window shares, so that all the games look like one set: the head of the window (the game's
 * mark, its name, "How to play", Close) and the small signs on the buttons. The look itself is in styles.css under
 * "Game windows: the shared look"; each game's own colour is the CSS variable --game, set there per game.
 */
export type GameId = 'chess' | 'checkers' | 'reversi' | 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates' | 'salvo' | 'buggies' | 'rotors' | 'pit' | 'ahoy' | 'coconuts' | 'bomber' | 'hanoi' | 'volley' | 'homeguard' | 'kingdoms' | 'empires' | 'preferans' | 'trains' | 'builder' | 'pizza' | 'penguins' | 'fashion';

/**
 * The head of a game window. `about` is the text that used to stand under the buttons: it opens from the (i) button.
 * The cup opens the game's hall of fame (`fameOpt`: the board or level being played); `fame={false}` leaves it out.
 * `duel`: the game is played as a challenge, whose results belong to the chat and not to the hall.
 * `counted`: this head counts how often the game is played (lib/plays.ts). False where the game itself knows better
 * when one begins: the boards for two, and games over the network, where one match is one game for all its players.
 * `dialog`: a window about the game and not the game (a challenge's table, an invitation, waiting, a hall of fame), so
 * nothing was opened yet (lib/appUse.ts). Leaving it out there would list a challenge with its time.
 * `coins`: a won game here gives a coin (lib/coins.ts). False where two people play at one device and somebody always wins.
 */
export function GameHead({ game, title, about, fame = true, fameOpt, duel, counted = true, dialog = false, coins = true, onClose }: { game: GameId; title: string; about?: ReactNode; fame?: boolean; fameOpt?: string | number; duel?: boolean; counted?: boolean; dialog?: boolean; coins?: boolean; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const [hall, setHall] = useState(false);
  const [fm, setFm] = useState(fameState);
  useEffect(() => onFame(setFm), []);
  useEffect(() => (dialog ? undefined : appOpened('g', game, !!duel)), [game, dialog, !!duel]);
  const [coinsOn, setCoinsOn] = useState(() => coinState().on);
  useEffect(() => onCoins((s) => setCoinsOn(s.on)), []);
  useEffect(() => (dialog || !coins || !coinsOn ? undefined : watchWins(game, !counted)), [game, dialog, coins, coinsOn, counted]);
  const fameOn = fm.on;
  // The end of a game (a game marks it with the sounds 'over' and 'win', also while the sounds are off): when the
  // result stands among the first ten of its hall, say so. Someone who is not listed is offered the table right
  // there, with a field for the name; nothing about the result is sent before they agree (the table is only read).
  // Someone who is listed is told the place. Never in a challenge, which has its own table in the chat.
  const [note, setNote] = useState<{ kind: 'offer' | 'in' | 'guest'; v: number; place: number; opt: string; link?: string } | null>(null);
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const since = useRef(Date.now());
  const optNow = useRef('');
  optNow.current = fameOpt === undefined ? '' : String(fameOpt);
  const listed = fm.name, out = fm.removed;
  useEffect(() => {
    if (!fame || duel || !fameOn || listed === undefined || out) return;
    let live = true;
    const off = onSfx((name) => {
      if (name !== 'over' && name !== 'win') return;
      const spec = fameSpec(game);
      // Halls of single games hear of each finished game themselves (below); this is for the tables that add up.
      if (!spec || spec.runs || (spec.mode === 'wins' && name !== 'win')) return;
      // A moment later: the game has handed over its result by then.
      setTimeout(async () => {
        const opt = optNow.current, mine = fameMine(game, opt, since.current);
        if (!live || !mine || !(mine.fresh || (listed === null && mine.first))) return;
        try {
          if (listed) await fameFlush();
          const top = await fameTop(game, opt);
          if (!live) return;
          fameNoted(game, opt);
          if (listed) { if (top.mine && top.mine.place <= FAME_OFFER_TOP && (spec.mode === 'wins' || top.mine.v === mine.v)) setNote({ kind: 'in', v: top.mine.v, place: top.mine.place, opt }); return; }
          const place = famePlace(spec.mode, top.rows, mine.v);
          if (place <= FAME_OFFER_TOP) { setErr(null); setNote({ kind: 'offer', v: mine.v, place, opt }); }
        } catch { /* no connection: no note this time */ }
      }, 700);
    });
    return () => { live = false; off(); };
  }, [fame, duel, fameOn, listed, out, game]);
  // Halls of single games: every finished game is looked at. Listed: it is entered, and when it got a row the note
  // tells the place. Not listed: the table is read, and a game that would stand among the first ten is offered.
  const waiting = useRef<FameRun | null>(null);
  useEffect(() => {
    if (!fame || duel || !fameOn || listed === undefined || out) return;
    let live = true;
    const off = onFameDone(async (run) => {
      const spec = fameSpec(game);
      if (run.game !== game || !spec?.runs) return;
      try {
        if (listed) {
          const r = await fameRun(run);
          if (live && r.kept && r.place && r.place <= FAME_OFFER_TOP) setNote({ kind: 'in', v: run.v, place: r.place, opt: run.opt });
          return;
        }
        const top = await fameTop(game, run.opt);
        const place = famePlace(spec.mode, top.rows, run.v);
        if (live && place <= FAME_OFFER_TOP) { waiting.current = run; setErr(null); setNote({ kind: 'offer', v: run.v, place, opt: run.opt }); }
      } catch { /* no connection: no note this time */ }
    });
    return () => { live = false; off(); };
  }, [fame, duel, fameOn, listed, out, game]);
  // The public games pages: no account, so no row. A game that would stand among the first ten says so and leads to
  // the messenger, with the result in the link. The table read here is the public one; nothing of the game is sent.
  useEffect(() => {
    if (!fame || duel || !fm.guest) return;
    let live = true;
    const off = onFameDone(async (run) => {
      if (run.game !== game) return;
      setNote(null);
      try {
        const place = famePlace(fameSpec(game)!.mode, (await publicTables())[`${game}/${run.opt}`] ?? [], run.v);
        if (live && place <= FAME_OFFER_TOP) setNote({ kind: 'guest', v: run.v, place, opt: run.opt, link: recordLink(run) });
      } catch { /* no connection: no note this time */ }
    });
    return () => { live = false; off(); };
  }, [fame, duel, fm.guest, game]);
  // The note belongs to the game that has ended. It stands over the lower part of the window, so it goes when the words
  // over the field (.gover) go, or in a puzzle without them the mark of the end on its New button (.gended): the next game has begun and needs its buttons.
  const noted = !!note;
  useEffect(() => {
    const m = head.current?.closest('.gamemodal');
    if (!noted || !m) return;
    let ended = !!m.querySelector('.gover, .gended');
    const watch = new MutationObserver(() => { const now = !!m.querySelector('.gover, .gended'); if (ended && !now) setNote(null); ended = now; });
    watch.observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, [noted]);
  const enter = () => {
    if (busy || nick.trim().length < 2) return;
    const was = note!, run = fameSpec(game)?.runs ? waiting.current : null;
    setBusy(true); setErr(null);
    fameJoin(nick.trim())
      .then(async () => {
        if (run) { waiting.current = null; const r = await fameRun(run); setNote(r.kept && r.place ? { kind: 'in', v: run.v, place: r.place, opt: run.opt } : null); return; }
        const top = await fameTop(game, was.opt);
        setNote(top.mine ? { kind: 'in', v: top.mine.v, place: top.mine.place, opt: was.opt } : null);
      })
      .catch((e) => setErr(e.message)).finally(() => setBusy(false));
  };
  // The sounds are one setting for all the games (lib/gameSound.ts), so every open window follows it.
  const [sound, setSnd] = useState(soundOn);
  useEffect(() => onSound(setSnd), []);
  // The music is a setting of its own beside the sounds (lib/gameMusic.ts).
  const [music, setMus] = useState(musicOn);
  useEffect(() => onMusic(setMus), []);
  // Full screen: the window takes the whole screen, and the browser hides its own bars where it can (an iPhone
  // cannot, and there a game is the whole screen anyway). Small dialogs with this head get no such button.
  const head = useRef<HTMLElement>(null);
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const m = head.current?.closest('.gamemodal');
    setCanFull(!!m && !m.classList.contains('gamedialog'));
    // Leaving the browser's full screen (Escape, or the browser's own button) makes the window small again too.
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', onChange);
    return () => { document.removeEventListener('fullscreenchange', onChange); if (m?.classList.contains('gfull') && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {}); };
  }, []);
  useEffect(() => { head.current?.closest('.gamemodal')?.classList.toggle('gfull', full); }, [full]);
  const toggleFull = () => {
    const on = !full;
    setFull(on);
    try {
      if (on) void document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    } catch { /* no full screen in this browser: the window still fills the page */ }
  };
  // A game of one's own may be translated by the browser. With other people in it (their names, their words) it
  // follows the page, which with an account is never translated (App.tsx).
  useLayoutEffect(() => {
    const m = head.current?.closest('.gamemodal');
    if (!m || m.classList.contains('gamedialog') || !counted || duel) return;
    m.setAttribute('translate', 'yes');
    return () => m.removeAttribute('translate');
  }, [counted, duel]);
  // How often this game was played, by everybody together.
  const [plays, setPlays] = useState(() => playsOf(game));
  useEffect(() => {
    if (!canFull) return;
    const f = () => setPlays(playsOf(game));
    f(); readPlays();
    return onPlays(f);
  }, [canFull, game]);
  useEffect(() => {
    const m = head.current?.closest('.gamemodal');
    return canFull && counted && m ? watchPlays(game, m, !!duel) : undefined;
  }, [canFull, counted, game, duel]);
  useEffect(() => {
    const m = head.current?.closest<HTMLElement>('.gamemodal');
    return canFull && m ? playMusic(game, m) : undefined;
  }, [canFull, game]);
  // Escape closes the note first, before the window (lib/escape.ts presses the topmost backdrop).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  return (
    <>
      <header className="ghead" ref={head}>
        <span className="gmark" aria-hidden="true"><Icon d={I[game]} size={20} stroke={2} /></span>
        <span className="gtitle"><b>{title}</b>{canFull && !!plays && <small data-plays={plays} title="How often this game was played, by everybody together">Played {plays.toLocaleString('en-US')} <span>{plays === 1 ? 'time' : 'times'}</span></small>}</span>
        <button className="round flat" name="game-sound" aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Turn the sounds off' : 'Turn the sounds on'} aria-pressed={sound} onClick={() => { setSound(!sound); if (!sound) sfx('score'); }}><Icon d={sound ? I.speaker : G.quiet} /></button>
        {canFull && <button className="round flat" name="game-music" aria-label={music ? 'Music on' : 'Music off'} title={music ? 'Turn the music off' : 'Turn the music on'} aria-pressed={music} onClick={() => setMusic(!music)}><Icon d={music ? G.note : G.noteOff} /></button>}
        {fame && fm.guest && <a className="round flat gfamelink" href={famePath(game)} aria-label="Hall of fame" title="Hall of fame: who is the champion" data-fame-site-link><Icon d={G.cup} /></a>}
        {fame && fameOn && <button className={`round flat${fm.name === null && !fm.removed ? ' famedot' : ''}`} name="game-fame" aria-label="Hall of fame" title="Hall of fame" onClick={() => { setNote(null); setHall(true); }}><Icon d={G.cup} /></button>}
        {about && <button className="round flat" name="game-about" aria-label="How to play" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.info} /></button>}
        {canFull && <button className="round flat gfullbtn" name="game-full" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} aria-pressed={full} onClick={toggleFull}><Icon d={full ? G.small : G.full} /></button>}
        <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
      </header>
      {canFull && fame && (() => {
        // One line under the head, all through the game: where does this result go. In a challenge to the chat;
        // with no account (the public games pages) nowhere; otherwise to the hall of fame, under which name, or
        // by the offer at the end when it stands among the first ten.
        if (fm.guest) return <a className="gfame" data-fame-line="guest" href={APP_OPEN_URL} target="_blank" rel="noopener"><Icon d={I.info} size={14} stroke={2.2} /><span>No account: results stay in this browser.</span><u>Sign in</u></a>;
        if (duel) return <div className="gfame" data-fame-line="duel"><Icon d={G.duel} size={14} stroke={2.2} /><span>Challenge: your result goes to the chat, not to the hall of fame.</span></div>;
        if (!fameOn || fm.removed || fm.name === undefined) return null;
        // A button that says what it opens, and next to it where this player stands.
        return (
          <button className="gfame" name="game-fame-open" data-fame-line={fm.name ? 'in' : 'out'} onClick={() => { setNote(null); setHall(true); }}>
            <span className="gfamebtn"><Icon d={G.cup} size={14} stroke={2.4} />Hall of fame<Icon d={<path d="M9 5l7 7-7 7" />} size={12} stroke={2.6} /></span>
            {fm.name ? <span>you play as <b translate="no">{fm.name}</b></span> : <span>a top {FAME_OFFER_TOP} result puts you in</span>}
          </button>
        );
      })()}
      {open && about && (
        <div className="gaboutwrap" onClick={() => setOpen(false)}>
          <div className="gabout" role="note" onClick={(e) => e.stopPropagation()}>
            <b>How to play</b>
            <p>{about}</p>
            {canFull && <p className="small" data-plays-note>Each game that is started adds one to "Played", the number under the title. The server gets the name of the game for that, and not who played it.</p>}
            {fame && fameOn && fm.name && <p className="small" data-fame-note>Your results are sent too: you joined the halls of fame, so the result of each game you finish goes to the server, and it gets a row in the table under the name <span translate="no">{fm.name}</span> when it stands among the best.</p>}
            <button name="game-about-ok" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
      {note && !hall && createPortal(
        <div className={`fameinvite g-${game}`} translate="no" role="status" data-fame-invite={note.kind} data-fame-place={note.place}>
          <span className="gbi" aria-hidden="true"><Icon d={G.cup} size={22} stroke={2.2} /></span>
          {note.kind === 'guest' ? (
            <>
              <span className="grow"><b>A record! {fameText(fameSpec(game)!.mode, note.v)} is place {note.place}</b><span className="small">To keep it in the Hall of Fame, sign in to GateCape. It is free, and your result comes along.</span></span>
              <a className="gbtn" data-fame-signin href={note.link} target="_blank" rel="noopener">Sign in</a>
            </>
          ) : note.kind === 'in' ? (
            <>
              <span className="grow"><b>Place {note.place} in the hall of fame</b><span className="small">{fameSpec(game)?.mode === 'wins' ? `${note.v} ${note.v === 1 ? 'game' : 'games'} won` : `${fameSpec(game)?.runs ? 'This game' : 'Your best'}: ${fameText(fameSpec(game)!.mode, note.v)}`}, as {fm.name}.</span></span>
              <button name="fame-invite-table" onClick={() => { setNote(null); setHall(true); }}>Table</button>
            </>
          ) : (
            <form className="grow" onSubmit={(e) => { e.preventDefault(); enter(); }}>
              <b>{fameSpec(game)?.mode === 'wins' ? `This win is place ${note.place} in the hall of fame` : `${fameText(fameSpec(game)!.mode, note.v)} is place ${note.place} in the hall of fame`}</b>
              <span className="small">Enter a name to be listed. It and your results in the tables are public: in GateCape and on its web page, for anyone.</span>
              <span className="famerow">
                <input name="fame-invite-name" placeholder="Your name in the table" maxLength={FAME_NAME_MAX} value={nick} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()} autoCapitalize="words" autoCorrect="off" spellCheck={false} />
                <button name="fame-invite-join" disabled={busy || nick.trim().length < 2}>Add me</button>
              </span>
              {err && <span className="small error" data-fame-error>{err}</span>}
            </form>
          )}
          <button className="round flat" name="fame-invite-close" aria-label="Not now" onClick={() => setNote(null)}><Icon d={I.close} size={18} /></button>
        </div>, document.body)}
      {hall && createPortal(<Suspense fallback={null}><FameTable game={game} opt={fameOpt === undefined ? undefined : String(fameOpt)} onClose={() => setHall(false)} /></Suspense>, document.body)}
    </>
  );
}

/** Small signs for the buttons under a game. */
export const G = {
  save: <path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19.500h14" />,
  again: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" />,
  play: <path d="M8 5.5v13l10.500-6.500z" fill="currentColor" />,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
  // Challenge a chat: a bolt, so that it cannot be taken for the hall of fame's cup.
  duel: <path d="M13.500 3 5.500 13.500h5.500L9.500 21l9-11h-5.500z" />,
  cup: <><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3.500 3.500 0 0 0 3.500 3.500M17 6h3v1a3.500 3.500 0 0 1-3.500 3.500" /><path d="M12 14v4M8.500 20h7" /></>,
  quiet: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.500 9.500l5 5M21.500 9.500l-5 5" /></>,
  note: <><path d="M9 17.500V6l10-2v11.500" /><circle cx="6.500" cy="17.500" r="2.500" /><circle cx="16.500" cy="15.500" r="2.500" /></>,
  noteOff: <><path d="M9 17.500V9M12.500 5.300 19 4v9M4 4l16 16" /><circle cx="6.500" cy="17.500" r="2.500" /></>,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  small: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  flag: <path d="M6 21V4M6 5h11l-2.500 4 2.500 4H6" />,
};

/** A button's sign and its word. */
export function Lbl({ d, children }: { d: ReactNode; children: ReactNode }) {
  return <><span className="gbi" aria-hidden="true"><Icon d={d} size={18} stroke={2.2} /></span><span>{children}</span></>;
}
