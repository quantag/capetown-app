// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Tune } from './score';
import * as P from './patches';

/** Tunes for the games one thinks in, all our own. How to read them: score.ts. */

/** Kingdoms: a lute, a pipe and a horn from the tower. */
export const castle: Tune = {
  bpm: 96, drumVol: 0.24,
  voices: {
    pipe: { patch: P.pipe, vol: 0.3, pan: -0.08, echo: 0.26 },
    horn: { patch: P.brass, vol: 0.26, pan: 0.1, echo: 0.3 },
    lute: { patch: P.pluck, vol: 0.24, pan: 0.3, echo: 0.2, at: 62 },
    bass: { patch: P.deep, vol: 0.32, at: 38 },
    air: { patch: P.pad, vol: 0.07, at: 60 },
  },
  order: ['a', 'b', 'a2'],
  sections: {
    a: {
      chords: ['Dm', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'Am'],
      lines: {
        lute: { run: ['1 . 3 . 4 . 3 . 5 . 4 . 3 . 2 .'] },
        bass: { bass: ['R - - - 5 - - -'] },
        pipe: { tune: [
          'D5 - - E5 F5 - E5 -', 'C5 - - D5 E5 - C5 -',
          'D5 - A4 - D5 - F5 -', 'E5 - - - A4 - - -',
          'A5 - - G5 F5 - A5 -', 'G5 - - F5 E5 - C5 -',
          'D5 - - E5 D5 - B4 -', 'A4 - - - - - . .',
        ] },
      },
      drums: { low: ['x.....o.x.......', 'x.....o.x...o.o.'], shake: ['x...o...x...o...'] },
    },
    b: {
      chords: ['F', 'G', 'Am', 'Dm', 'Bb', 'C', 'Dm', 'Dm'],
      lines: {
        lute: { run: ['1 . 3 . 4 . 3 . 5 . 4 . 3 . 2 .'] },
        bass: { bass: ['R - - - 5 - - -'] },
        horn: { tune: [
          'F5 - - - C5 - F5 -', 'G5 - - - D5 - G5 -',
          'A5 - - G5 E5 - C5 -', 'F5 - E5 - D5 - - -',
          'Bb5 - - A5 F5 - D5 -', 'G5 - - - E5 - C5 -',
          'D5 - E5 - F5 - A5 -', 'D5 - - - - - . .',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { low: ['x.....o.x.......', 'x.....o.x...o.o.'], shake: ['x...o...x...o...'], snare: ['....o.......o.oo'] },
    },
    a2: {
      chords: ['Dm', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'Am'],
      lines: {
        lute: { run: ['1 . 3 . 4 . 3 . 5 . 4 . 3 . 2 .'] },
        bass: { bass: ['R - - - 5 - - -'] },
        pipe: { tune: [
          'D5 - - E5 F5 - E5 -', 'C5 - - D5 E5 - C5 -',
          'D5 - A4 - D5 - F5 -', 'E5 - - - A4 - - -',
          'A5 - - G5 F5 - A5 -', 'G5 - - F5 E5 - C5 -',
          'D5 - - E5 D5 - B4 -', 'A4 - - - - - . .',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { low: ['x.....o.x.......', 'x.....o.x...o.o.'], shake: ['x...o...x...o...'] },
    },
  },
};

/** Puzzles: a quiet afternoon, nothing that hurries. */
export const still: Tune = {
  bpm: 80, drumVol: 0.2,
  voices: {
    lead: { patch: P.bell, vol: 0.24, pan: -0.1, echo: 0.36 },
    pipe: { patch: P.pipe, vol: 0.2, pan: 0.12, echo: 0.36 },
    keys: { patch: P.epiano, vol: 0.17, pan: 0.2, echo: 0.14, at: 60 },
    bass: { patch: P.deep, vol: 0.27, at: 36 },
    air: { patch: P.pad, vol: 0.07, at: 60 },
  },
  order: ['a', 'b', 'a2'],
  sections: {
    a: {
      chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Em7', 'Am7', 'Gsus'],
      lines: {
        keys: { chop: ['x - - - - - . . x - - - - - . .'] },
        bass: { bass: ['R - - - . . 5 - R - - - . . . .'] },
        lead: { tune: [
          '. . A4 - C5 - E5 -', 'D5 - - - B4 - - -',
          '. . F4 - A4 - C5 -', 'B4 - - - G4 - - -',
          '. . A4 - C5 - G5 -', 'E5 - - - D5 - B4 -',
          'C5 - - - E5 - A5 -', 'G5 - - - - - . .',
        ] },
      },
      drums: { shake: ['i...i...i...i...'] },
    },
    b: {
      chords: ['Am7', 'Em7', 'Fmaj7', 'Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'Gsus'],
      lines: {
        keys: { chop: ['x - - - - - . . x - - - - - . .'] },
        bass: { bass: ['R - - - . . 5 - R - - - . . . .'] },
        pipe: { tune: [
          'E5 - - - C5 - - -', 'D5 - - - - - . .',
          'C5 - - - A4 - - -', 'B4 - - - - - . .',
          'A4 - C5 - F5 - - -', 'G5 - - - E5 - - -',
          'A5 - G5 - E5 - C5 -', 'D5 - - - - - . .',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { kick: ['o.........o.....'], rim: ['....o.......o...'], shake: ['i.i.i.i.i.i.i.i.'] },
    },
    a2: {
      chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Em7', 'Am7', 'Gsus'],
      lines: {
        keys: { chop: ['x - - - - - . . x - - - - - . .'] },
        bass: { bass: ['R - - - . . 5 - R - - - . . . .'] },
        lead: { tune: [
          '. . A4 - C5 - E5 -', 'D5 - - - B4 - - -',
          '. . F4 - A4 - C5 -', 'B4 - - - G4 - - -',
          '. . A4 - C5 - G5 -', 'E5 - - - D5 - B4 -',
          'C5 - - - E5 - A5 -', 'G5 - - - - - . .',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { kick: ['o.........o.....'], rim: ['....o.......o...'], shake: ['i.i.i.i.i.i.i.i.'] },
    },
  },
};

/** The board games and Solitaire: a small bossa for two at a table. */
export const salon: Tune = {
  bpm: 92, drumVol: 0.2,
  voices: {
    lead: { patch: P.steel, vol: 0.28, pan: -0.1, echo: 0.26 },
    pipe: { patch: P.pipe, vol: 0.25, pan: 0.1, echo: 0.3 },
    keys: { patch: P.epiano, vol: 0.17, pan: 0.22, at: 60 },
    bass: { patch: P.deep, vol: 0.3, at: 38 },
    air: { patch: P.pad, vol: 0.06, at: 60 },
  },
  order: ['a', 'b'],
  sections: {
    a: {
      chords: ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
      lines: {
        keys: { chop: ['x - . x - . . x - . . x - . . .', '. . x - . . x - . . x - . . . .'] },
        bass: { bass: ['R - - . . . 5 - 5 - - . . . R -'] },
        lead: { tune: [
          '. . . . F5 - - E5 - - D5 - C5 - A4 -', 'B4 - - - - - - - . . D5 . F5 - D5 -',
          'E5 - - - - - D5 - B4 - - - G4 - - -', 'C5 - - - - - - - . . . . . . . .',
          '. . . . A5 - - G5 - - F5 - E5 - D5 -', 'F5 - - - - - D5 - B4 - - - D5 - - -',
          'G5 - - - - - E5 - B4 - - - D5 - - -', 'E5 - - - - - - - - - - - . . . .',
        ] },
      },
      drums: { rim: ['o..o..o...o..o..'], shake: ['i.iii.iii.iii.ii'], kick: ['o.....o.o.....o.'] },
    },
    b: {
      chords: ['Fmaj7', 'Fm7', 'Em7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'A7'],
      lines: {
        keys: { chop: ['x - . x - . . x - . . x - . . .', '. . x - . . x - . . x - . . . .'] },
        bass: { bass: ['R - - . . . 5 - 5 - - . . . R -'] },
        pipe: { tune: [
          'A5 - - - - - G5 - E5 - - - C5 - - -', 'Ab5 - - - - - G5 - Eb5 - - - C5 - - -',
          'G5 - - - - - D5 - B4 - - - D5 - - -', 'E5 - - - - - - - . . . . . . . .',
          '. . . . F5 - - E5 - - F5 - A5 - - -', 'G5 - - - - - F5 - D5 - - - B4 - - -',
          'E5 - - - - - - - G5 - - - B5 - - -', 'A5 - - - - - - - C#5 - - - E5 - - -',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { rim: ['o..o..o...o..o..'], shake: ['i.iii.iii.iii.ii'], kick: ['o.....o.o.....o.'] },
    },
  },
};
