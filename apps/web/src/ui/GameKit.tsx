// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { I, Icon } from './icons';
import { onSound, setSound, sfx, soundOn } from '../lib/gameSound';
import { fameState, onFame } from '../lib/fame';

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
  // The sounds are one setting for all the games (lib/gameSound.ts), so every open window follows it.
  const [sound, setSnd] = useState(soundOn);
  useEffect(() => onSound(setSnd), []);
  // Escape closes the note first, before the window (lib/escape.ts presses the topmost backdrop).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  return (
    <>
      <header className="ghead">
        <span className="gmark" aria-hidden="true"><Icon d={I[game]} size={20} stroke={2} /></span>
        <b>{title}</b>
        <button className="round flat" name="game-sound" aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Turn the sounds off' : 'Turn the sounds on'} aria-pressed={sound} onClick={() => { setSound(!sound); if (!sound) sfx('score'); }}><Icon d={sound ? I.speaker : G.quiet} /></button>
        {fame && fameOn && <button className="round flat" name="game-fame" aria-label="Hall of fame" title="Hall of fame" onClick={() => setHall(true)}><Icon d={G.cup} /></button>}
        {about && <button className="round flat" name="game-about" aria-label="How to play" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={I.info} /></button>}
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
  flag: <path d="M6 21V4M6 5h11l-2.500 4 2.500 4H6" />,
};

/** A button's sign and its word. */
export function Lbl({ d, children }: { d: ReactNode; children: ReactNode }) {
  return <><span className="gbi" aria-hidden="true"><Icon d={d} size={18} stroke={2.2} /></span><span>{children}</span></>;
}
