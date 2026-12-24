// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { I, Icon } from './icons';
import { KINDS, oddball } from './cast';
import { onSfx, onSound, setSound, sfx, soundOn } from '../lib/gameSound';
import { FAME_NAME_MAX, FAME_OFFER_TOP, fameFlush, fameJoin, fameMine, fameNoted, famePlace, fameRun, fameSpec, fameState, fameText, fameTop, onFame, onFameDone, type FameRun } from '../lib/fame';

// The hall of fame is only loaded when somebody opens it (and never on the public games pages).
const FameTable = lazy(() => import('./Fame'));

/**
 * The parts every game window shares, so that all the games look like one set: the head of the window (the game's
 * mark, its name, "How to play", Close) and the small signs on the buttons. The look itself is in styles.css under
 * "Game windows: the shared look"; each game's own colour is the CSS variable --game, set there per game.
 */
export type GameId = 'chess' | 'checkers' | 'reversi' | 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates' | 'salvo' | 'buggies' | 'rotors';

/**
 * The head of a game window. `about` is the text that used to stand under the buttons: it opens from the (i) button.
 * The cup opens the game's hall of fame (`fameOpt`: the board or level being played); `fame={false}` leaves it out.
 * `duel`: the game is played as a challenge, whose results belong to the chat and not to the hall.
 */
export function GameHead({ game, title, about, fame = true, fameOpt, duel, onClose }: { game: GameId; title: string; about?: ReactNode; fame?: boolean; fameOpt?: string | number; duel?: boolean; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const [hall, setHall] = useState(false);
  const [fm, setFm] = useState(fameState);
  useEffect(() => onFame(setFm), []);
  const fameOn = fm.on;
  // The end of a game (a game marks it with the sounds 'over' and 'win', also while the sounds are off): when the
  // result stands among the first ten of its hall, say so. Someone who is not listed is offered the table right
  // there, with a field for the name; nothing about the result is sent before they agree (the table is only read).
  // Someone who is listed is told the place. Never in a challenge, which has its own table in the chat.
  const [note, setNote] = useState<{ kind: 'offer' | 'in'; v: number; place: number; opt: string } | null>(null);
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
        <b>{title}</b>
        <button className="round flat" name="game-sound" aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Turn the sounds off' : 'Turn the sounds on'} aria-pressed={sound} onClick={() => { setSound(!sound); if (!sound) sfx('score'); }}><Icon d={sound ? I.speaker : G.quiet} /></button>
        {fame && fm.guest && <a className="round flat gfamelink" href={`/games/fame/${game}/`} aria-label="Hall of fame" title="Hall of fame: who is the champion" data-fame-site-link><Icon d={G.cup} /></a>}
        {fame && fameOn && <button className={`round flat${fm.name === null && !fm.removed ? ' famedot' : ''}`} name="game-fame" aria-label="Hall of fame" title="Hall of fame" onClick={() => { setNote(null); setHall(true); }}><Icon d={G.cup} /></button>}
        {about && <button className="round flat" name="game-about" aria-label="How to play" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.info} /></button>}
        {canFull && <button className="round flat gfullbtn" name="game-full" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} aria-pressed={full} onClick={toggleFull}><Icon d={full ? G.small : G.full} /></button>}
        <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
      </header>
      {canFull && fame && (() => {
        // One line under the head, all through the game: where does this result go. In a challenge to the chat;
        // with no account (the public games pages) nowhere; otherwise to the hall of fame, under which name, or
        // by the offer at the end when it stands among the first ten.
        if (fm.guest) return <a className="gfame" data-fame-line="guest" href="/"><Icon d={I.info} size={14} stroke={2.2} /><span>No account: results stay in this browser.</span><u>Sign in</u></a>;
        if (duel) return <div className="gfame" data-fame-line="duel"><Icon d={G.duel} size={14} stroke={2.2} /><span>Challenge: your result goes to the chat, not to the hall of fame.</span></div>;
        if (!fameOn || fm.removed || fm.name === undefined) return null;
        // A button that says what it opens, and next to it where this player stands.
        return (
          <button className="gfame" name="game-fame-open" data-fame-line={fm.name ? 'in' : 'out'} onClick={() => { setNote(null); setHall(true); }}>
            <span className="gfamebtn"><Icon d={G.cup} size={14} stroke={2.4} />Hall of fame<Icon d={<path d="M9 5l7 7-7 7" />} size={12} stroke={2.6} /></span>
            {fm.name ? <span>you play as <b>{fm.name}</b></span> : <span>a top {FAME_OFFER_TOP} result puts you in</span>}
          </button>
        );
      })()}
      {open && about && (
        <div className="gaboutwrap" onClick={() => setOpen(false)}>
          <div className="gabout" role="note" onClick={(e) => e.stopPropagation()}>
            <b>How to play</b>
            <p>{about}</p>
            {fame && fameOn && fm.name && <p className="small" data-fame-note>One thing is sent: you joined the halls of fame, so the result of each game you finish goes to the server, and it gets a row in the table under the name {fm.name} when it stands among the best.</p>}
            <button name="game-about-ok" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
      {note && !hall && createPortal(
        <div className={`fameinvite g-${game}`} role="status" data-fame-invite={note.kind} data-fame-place={note.place}>
          <span className="gbi" aria-hidden="true"><Icon d={G.cup} size={22} stroke={2.2} /></span>
          {note.kind === 'in' ? (
            <>
              <span className="grow"><b>Place {note.place} in the hall of fame</b><span className="small">{fameSpec(game)?.mode === 'wins' ? `${note.v} ${note.v === 1 ? 'game' : 'games'} won` : `${fameSpec(game)?.runs ? 'This game' : 'Your best'}: ${fameText(fameSpec(game)!.mode, note.v)}`}, as {fm.name}.</span></span>
              <button name="fame-invite-table" onClick={() => { setNote(null); setHall(true); }}>Table</button>
            </>
          ) : (
            <form className="grow" onSubmit={(e) => { e.preventDefault(); enter(); }}>
              <b>{fameSpec(game)?.mode === 'wins' ? `This win is place ${note.place} in the hall of fame` : `${fameText(fameSpec(game)!.mode, note.v)} is place ${note.place} in the hall of fame`}</b>
              <span className="small">Enter a name to be listed. It and your results in the tables are public: in CapeTown and on its web page, for anyone.</span>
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
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  small: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  flag: <path d="M6 21V4M6 5h11l-2.500 4 2.500 4H6" />,
};

/** A button's sign and its word. */
export function Lbl({ d, children }: { d: ReactNode; children: ReactNode }) {
  return <><span className="gbi" aria-hidden="true"><Icon d={d} size={18} stroke={2.2} /></span><span>{children}</span></>;
}

const CAST_ORDER: GameId[] = ['chess', 'checkers', 'reversi', 'doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'crates', 'salvo', 'buggies', 'rotors'];
const CAST_MOODS = ['smile', 'grin', 'smile', 'teeth', 'smile', 'oh'] as const;

/**
 * The oddball that belongs to a game: one of the shared cast (ui/cast.ts) in the game's own colour. It stands on the
 * game's card in the list, so that the list already shows whose world this is. A picture only; it says nothing.
 */
export function Mascot({ game, size = 56 }: { game: GameId; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, c = cv?.getContext('2d'); if (!cv || !c) return;
    const paint = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1), n = Math.max(0, CAST_ORDER.indexOf(game));
      cv.width = cv.height = Math.round(size * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
      const tone = getComputedStyle(cv).getPropertyValue('--game').trim() || '#2f9e8f';
      oddball(c, size / 2, size * 0.93, size * 0.62, n % KINDS, tone, { t: n * 0.9, shut: false, lx: -0.5, ly: 0.35, mood: CAST_MOODS[(n + Math.floor(n / KINDS)) % CAST_MOODS.length] });
    };
    paint();
    const themed = new MutationObserver(paint);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => themed.disconnect();
  }, [game, size]);
  return <canvas ref={ref} className="gmascot" style={{ width: size, height: size }} aria-hidden="true" />;
}
