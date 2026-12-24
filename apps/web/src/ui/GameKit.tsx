// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { I, Icon } from './icons';
import { onSfx, onSound, setSound, sfx, soundOn } from '../lib/gameSound';
import { fameHas, fameSpec, fameState, onFame } from '../lib/fame';

// The hall of fame is only loaded when somebody opens it (and never on the public games pages).
const FameTable = lazy(() => import('./Fame'));

/**
 * The parts every game window shares, so that all the games look like one set: the head of the window (the game's
 * mark, its name, "How to play", Close) and the small signs on the buttons. The look itself is in styles.css under
 * "Game windows: the shared look"; each game's own colour is the CSS variable --game, set there per game.
 */
export type GameId = 'chess' | 'checkers' | 'reversi' | 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates';

/**
 * The head of a game window. `about` is the text that used to stand under the buttons: it opens from the (i) button.
 * The cup opens the game's hall of fame (`fameOpt`: the board or level being played); `fame={false}` leaves it out.
 */
export function GameHead({ game, title, about, fame = true, fameOpt, onClose }: { game: GameId; title: string; about?: ReactNode; fame?: boolean; fameOpt?: string | number; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const [hall, setHall] = useState(false);
  const [fm, setFm] = useState(fameState);
  useEffect(() => onFame(setFm), []);
  const fameOn = fm.on;
  // The end of a game for someone who is not in the halls: say once that this result could be listed. A game marks
  // its end with the sounds 'over' and 'win' (also while the sounds are off).
  const [invite, setInvite] = useState(false);
  const told = useRef(false);
  useEffect(() => {
    if (!fame || !fameOn || fm.name !== null || fm.removed) { setInvite(false); return; }
    return onSfx((name) => {
      if ((name !== 'over' && name !== 'win') || told.current) return;
      // A moment later: the game has handed over its result by then.
      setTimeout(() => { if (!told.current && (fameHas(game) || (fameSpec(game)?.mode === 'wins' && name === 'win'))) { told.current = true; setInvite(true); } }, 600);
    });
  }, [fame, fameOn, fm.name, fm.removed, game]);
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
        {fame && fameOn && <button className={`round flat${fm.name === null && !fm.removed ? ' famedot' : ''}`} name="game-fame" aria-label="Hall of fame" title="Hall of fame" onClick={() => { setInvite(false); setHall(true); }}><Icon d={G.cup} /></button>}
        {about && <button className="round flat" name="game-about" aria-label="How to play" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.info} /></button>}
        {canFull && <button className="round flat gfullbtn" name="game-full" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} aria-pressed={full} onClick={toggleFull}><Icon d={full ? G.small : G.full} /></button>}
        <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
      </header>
      {open && about && (
        <div className="gaboutwrap" onClick={() => setOpen(false)}>
          <div className="gabout" role="note" onClick={(e) => e.stopPropagation()}>
            <b>How to play</b>
            <p>{about}</p>
            {fame && fameOn && fm.name && <p className="small" data-fame-note>One thing is sent: you joined the halls of fame, so your best result of this game goes to its table under the name {fm.name}.</p>}
            <button name="game-about-ok" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
      {invite && !hall && createPortal(
        <div className={`fameinvite g-${game}`} role="status" data-fame-invite={game}>
          <span className="gbi" aria-hidden="true"><Icon d={G.cup} size={20} stroke={2.2} /></span>
          <span className="grow"><b>{fameSpec(game)?.mode === 'wins' ? 'This win is not in the hall of fame' : 'Your result is not in the hall of fame'}</b><span className="small">You have not joined yet. Choose a name and your best results are listed.</span></span>
          <button name="fame-invite-join" onClick={() => { setInvite(false); setHall(true); }}>Join</button>
          <button className="round flat" name="fame-invite-close" aria-label="Not now" onClick={() => setInvite(false)}><Icon d={I.close} size={18} /></button>
        </div>, document.body)}
      {hall && createPortal(<Suspense fallback={null}><FameTable game={game} opt={fameOpt === undefined ? undefined : String(fameOpt)} onClose={() => setHall(false)} /></Suspense>, document.body)}
    </>
  );
}

/** Small signs for the buttons under a game. */
export const G = {
  again: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" />,
  play: <path d="M8 5.5v13l10.500-6.500z" fill="currentColor" />,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />,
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
