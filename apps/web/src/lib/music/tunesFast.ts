// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Tune } from './score';
import * as P from './patches';

/** Tunes for the games that run by themselves, all our own. How to read them: score.ts. */

/** Bricks and the falling blocks: a machine hall with coloured lights. */
export const arcade: Tune = {
  bpm: 130, drumVol: 0.3,
  voices: {
    lead: { patch: P.brass, vol: 0.27, pan: -0.05, echo: 0.22 },
    horn: { patch: P.blaze, vol: 0.25, pan: 0.08, echo: 0.26 },
    keys: { patch: P.stab, vol: 0.12, pan: 0.35, at: 60 },
    bass: { patch: P.drive, vol: 0.28, at: 36 },
    glint: { patch: P.pulse, vol: 0.1, pan: -0.45, echo: 0.35, at: 72 },
  },
  order: ['a', 'a2', 'b'],
  sections: {
    a: {
      chords: ['Gm', 'F', 'Eb', 'F', 'Gm', 'F', 'Eb', 'D7'],
      lines: {
        keys: { chop: ['. . x . . x . . . . x . . x . .'] },
        bass: { bass: ['R . 8 . R . 8 . R . 8 . 5 . 8 n'] },
        lead: { tune: [
          'G4 . Bb4 . D5 . . C5 . Bb4 . C5 . D5 . .', 'C5 . A4 . F4 . . A4 . C5 . F5 - - . .',
          'G5 . F5 . Eb5 . . D5 . Eb5 . F5 . G5 . .', 'F5 - - - C5 - - - A4 - - - . . . .',
          'G4 . Bb4 . D5 . . C5 . Bb4 . C5 . D5 . .', 'C5 . F5 . A5 . . G5 . F5 . G5 . A5 . .',
          'Bb5 . A5 . G5 . . F5 . Eb5 . F5 . G5 . .', 'F#5 - - - D5 - - - A4 - - - C5 . A4 .',
        ] },
      },
      drums: { kick: ['x...x...x...x...'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xoxx'], hat: ['..x...x...x...x.'], shake: ['oiiioiiioiiioiii'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'] },
    },
    a2: {
      chords: ['Gm', 'F', 'Eb', 'F', 'Gm', 'F', 'Eb', 'D7'],
      lines: {
        keys: { chop: ['. . x . . x . . . . x . . x . .'] },
        bass: { bass: ['R . 8 . R . 8 . R . 8 . 5 . 8 n'] },
        lead: { tune: [
          'G4 . Bb4 . D5 . . C5 . Bb4 . C5 . D5 . .', 'C5 . A4 . F4 . . A4 . C5 . F5 - - . .',
          'G5 . F5 . Eb5 . . D5 . Eb5 . F5 . G5 . .', 'F5 - - - C5 - - - A4 - - - . . . .',
          'G4 . Bb4 . D5 . . C5 . Bb4 . C5 . D5 . .', 'C5 . F5 . A5 . . G5 . F5 . G5 . A5 . .',
          'Bb5 . A5 . G5 . . F5 . Eb5 . F5 . G5 . .', 'F#5 - - - D5 - - - A4 - - - C5 . A4 .',
        ] },
        glint: { run: ['1 3 2 4 3 5 4 3 1 3 2 4 3 5 4 6'] },
      },
      drums: { kick: ['x...x...x...x...'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xoxx'], hat: ['..x...x...x...x.'], shake: ['oiiioiiioiiioiii'] },
    },
    b: {
      chords: ['Eb', 'F', 'Dm', 'Gm', 'Eb', 'F', 'Bb', 'D7'],
      lines: {
        keys: { chop: ['. . x . . x . . . . x . . x . .'] },
        bass: { bass: ['R . 8 . R . 8 . R . 8 . 5 . 8 n'] },
        horn: { tune: [
          'Bb4 - - - G4 - Bb4 - Eb5 - - - D5 - Eb5 -', 'F5 - - - C5 - F5 - A5 - - - G5 - F5 -',
          'F5 - - - D5 - A4 - D5 - - - E5 - F5 -', 'G5 - - - - - - - . . D5 . G5 . A5 .',
          'Bb5 - - - G5 - Eb5 - G5 - - - A5 - Bb5 -', 'A5 - - - F5 - C5 - F5 - - - G5 - A5 -',
          'Bb5 - - - F5 - D5 - F5 - - - - - . .', 'A5 - F#5 - D5 - C5 - A4 - - - . . . .',
        ] },
        glint: { vol: 0.8, run: ['1 2 3 4 5 4 3 2 1 2 3 4 5 4 3 2'] },
      },
      drums: { kick: ['x...x...x...x...'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xoxx'], hat: ['..x...x...x...x.'], shake: ['oiiioiiioiiioiii'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'], open: ['..x...x...x...x.'] },
    },
  },
};

/** Snake, Maze and Coconuts: light feet in a warm garden. */
export const hop: Tune = {
  bpm: 116, swing: 0.2, drumVol: 0.32,
  voices: {
    lead: { patch: P.steel, vol: 0.34, pan: -0.08, echo: 0.22 },
    pipe: { patch: P.pipe, vol: 0.26, pan: 0.1, echo: 0.25 },
    keys: { patch: P.epiano, vol: 0.13, pan: 0.3, at: 62 },
    bass: { patch: P.slap, vol: 0.38, at: 36 },
    glint: { patch: P.pluck, vol: 0.14, pan: -0.4, echo: 0.3, at: 72 },
  },
  order: ['a', 'a2', 'b'],
  sections: {
    a: {
      chords: ['G', 'Em', 'C', 'D', 'G', 'Em', 'Am', 'D7'],
      lines: {
        keys: { chop: ['. . . . x - . . . . . . x - . .'] },
        bass: { bass: ['R - . . 5 . . . 8 - . . 5 . R n'] },
        lead: { tune: [
          'B4 . . D5 . . G5 . . F#5 . E5 . D5 . .', 'E5 . . G5 . . B4 . . E5 . D5 . B4 . .',
          'C5 . . E5 . . G5 . . E5 . C5 . E5 . .', 'D5 - - - A4 - - - . . D5 . E5 . F#5 .',
          'G5 . . D5 . . B4 . . D5 . G5 . A5 . .', 'B5 . . G5 . . E5 . . G5 . E5 . D5 . .',
          'C5 . . E5 . . A5 . . G5 . E5 . C5 . .', 'D5 . C5 . A4 . F#4 . A4 - - - . . . .',
        ] },
      },
      drums: { kick: ['x.......x..o....'], rim: ['....x.......x..o'], shake: ['o.iio.iio.iio.ii'], tom: ['................', '................', '................', '................', '................', '................', '................', '........o.o.x...'] },
    },
    a2: {
      chords: ['G', 'Em', 'C', 'D', 'G', 'Em', 'Am', 'D7'],
      lines: {
        keys: { chop: ['. . . . x - . . . . . . x - . .'] },
        bass: { bass: ['R - . . 5 . . . 8 - . . 5 . R n'] },
        lead: { tune: [
          'B4 . . D5 . . G5 . . F#5 . E5 . D5 . .', 'E5 . . G5 . . B4 . . E5 . D5 . B4 . .',
          'C5 . . E5 . . G5 . . E5 . C5 . E5 . .', 'D5 - - - A4 - - - . . D5 . E5 . F#5 .',
          'G5 . . D5 . . B4 . . D5 . G5 . A5 . .', 'B5 . . G5 . . E5 . . G5 . E5 . D5 . .',
          'C5 . . E5 . . A5 . . G5 . E5 . C5 . .', 'D5 . C5 . A4 . F#4 . A4 - - - . . . .',
        ] },
        glint: { run: ['1 . 2 . 3 . 2 . 4 . 3 . 2 . 3 .'] },
      },
      drums: { kick: ['x.......x..o....'], rim: ['....x.......x..o'], shake: ['o.iio.iio.iio.ii'], tom: ['................', '................', '................', '................', '................', '................', '................', '........o.o.x...'], hat: ['x...x...x...x...'] },
    },
    b: {
      chords: ['C', 'D', 'Bm', 'Em', 'C', 'D', 'G', 'D7'],
      lines: {
        keys: { chop: ['. . . . x - . . . . . . x - . .'] },
        bass: { bass: ['R - . . 5 . . . 8 - . . 5 . R n'] },
        pipe: { tune: [
          'E5 - - - G5 - - - C5 - D5 - E5 - - -', 'F#5 - - - A5 - - - D5 - E5 - F#5 - - -',
          'D5 - - - F#5 - - - B4 - - - D5 - - -', 'E5 - - - - - D5 - B4 - - - . . . .',
          'E5 - - - G5 - - - C6 - B5 - G5 - E5 -', 'F#5 - - - A5 - - - D6 - - - A5 - - -',
          'B5 - - - G5 - - - D5 - - - G5 - - -', 'A5 - - - F#5 - - - C5 . A4 . D5 . . .',
        ] },
        glint: { run: ['1 . 3 2 . 3 4 . 3 . 5 4 . 3 2 .'] },
      },
      drums: { kick: ['x.......x..o....'], rim: ['....x.......x..o'], shake: ['o.iio.iio.iio.ii'], tom: ['................', '................', '................', '................', '................', '................', '................', '........o.o.x...'], hat: ['..x...x...x...x.'] },
    },
  },
};

/** Runner, Honix and Bomber: somebody is right behind. */
export const chase: Tune = {
  bpm: 144, drumVol: 0.3,
  voices: {
    lead: { patch: P.blaze, vol: 0.32, pan: 0.04, echo: 0.22 },
    horn: { patch: P.brass, vol: 0.29, pan: -0.08, echo: 0.24 },
    stab: { patch: P.stab, vol: 0.12, pan: 0.38, at: 60 },
    bass: { patch: P.slap, vol: 0.38, at: 36 },
    glint: { patch: P.pulse, vol: 0.1, pan: -0.45, echo: 0.3, at: 72 },
  },
  order: ['a', 'a2', 'b'],
  sections: {
    a: {
      chords: ['Em', 'Em', 'C', 'D', 'Em', 'G', 'A', 'B7'],
      lines: {
        stab: { chop: ['x . . x . . x . . . x . x . . .'] },
        bass: { bass: ['R . R R . R 8 . R . R R . 5 8 n'] },
        lead: { tune: [
          'E5 . E5 . G5 . E5 . . . D5 . B4 . D5 .', 'E5 - - . B4 - - . G4 . A4 . B4 . D5 .',
          'E5 . E5 . G5 . E5 . . . C5 . G4 . C5 .', 'D5 - - . F#5 - - . A5 - - - F#5 . D5 .',
          'E5 . E5 . G5 . B5 . . . A5 . G5 . E5 .', 'D5 - - . G5 - - . B5 - - - A5 . G5 .',
          'A5 . E5 . C#5 . E5 . A5 . . . B5 . A5 .', 'F#5 - - - D#5 - - - B4 - - - . . . .',
        ] },
      },
      drums: { kick: ['x..x..x...x.....', 'x..x..x...x...x.'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xxxx'], hat: ['x.o.x.o.x.o.x.o.'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'] },
    },
    a2: {
      chords: ['Em', 'Em', 'C', 'D', 'Em', 'G', 'A', 'B7'],
      lines: {
        stab: { chop: ['x . . x . . x . . . x . x . . .'] },
        bass: { bass: ['R . R R . R 8 . R . R R . 5 8 n'] },
        lead: { tune: [
          'E5 . E5 . G5 . E5 . . . D5 . B4 . D5 .', 'E5 - - . B4 - - . G4 . A4 . B4 . D5 .',
          'E5 . E5 . G5 . E5 . . . C5 . G4 . C5 .', 'D5 - - . F#5 - - . A5 - - - F#5 . D5 .',
          'E5 . E5 . G5 . B5 . . . A5 . G5 . E5 .', 'D5 - - . G5 - - . B5 - - - A5 . G5 .',
          'A5 . E5 . C#5 . E5 . A5 . . . B5 . A5 .', 'F#5 - - - D#5 - - - B4 - - - . . . .',
        ] },
        glint: { run: ['1 2 3 4 1 2 3 4 2 3 4 5 2 3 4 5'] },
      },
      drums: { kick: ['x..x..x...x.....', 'x..x..x...x...x.'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xxxx'], hat: ['x.o.x.o.x.o.x.o.'], open: ['..o...o...o...o.'] },
    },
    b: {
      chords: ['Am', 'D', 'G', 'C', 'Am', 'Em', 'B7', 'B7'],
      lines: {
        stab: { chop: ['x . . x . . x . . . x . x . . .'] },
        bass: { bass: ['R . R R . R 8 . R . R R . 5 8 n'] },
        horn: { tune: [
          'C5 - - - E5 - - - A5 - - - G5 - E5 -', 'F#5 - - - - - - - D5 - - - E5 - F#5 -',
          'G5 - - - D5 - - - B4 - - - D5 - G5 -', 'E5 - - - - - - - . . C5 . E5 . G5 .',
          'A5 - - - E5 - - - C6 - - - B5 - A5 -', 'B5 - - - G5 - - - E5 - - - G5 - - -',
          'F#5 - - - A5 - - - D#5 - - - F#5 - - -', 'B5 - - - - - - - B4 . D#5 . F#5 . A5 .',
        ] },
        glint: { vol: 0.8, run: ['4 3 2 1 4 3 2 1 5 4 3 2 5 4 3 2'] },
      },
      drums: { kick: ['x..x..x...x.....', 'x..x..x...x...x.'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x...x.x.xxxx'], hat: ['x.o.x.o.x.o.x.o.'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'] },
    },
  },
};

/** Paratrooper, Helicopter and Artillery: the squad moves out. */
export const sortie: Tune = {
  bpm: 116, drumVol: 0.26,
  voices: {
    horn: { patch: P.brass, vol: 0.34, pan: -0.05, echo: 0.22 },
    lead: { patch: P.blaze, vol: 0.28, pan: 0.08, echo: 0.26 },
    stab: { patch: P.stab, vol: 0.11, pan: 0.35, at: 60 },
    bass: { patch: P.drive, vol: 0.28, at: 36 },
    air: { patch: P.pad, vol: 0.08, at: 60 },
  },
  order: ['a', 'b', 'a2'],
  sections: {
    a: {
      chords: ['Cm', 'Ab', 'Eb', 'Bb', 'Fm', 'Cm', 'Ab', 'G7'],
      lines: {
        stab: { chop: ['x . . x x . . . x . . x x . . .'] },
        bass: { bass: ['R . . R R . R . 5 . . 5 R . 5 n'] },
        horn: { tune: [
          'C5 - - G4 C5 - D5 - Eb5 - - - D5 - C5 -', 'Eb5 - - C5 Eb5 - F5 - Ab5 - - - G5 - F5 -',
          'G5 - - - Eb5 - - - Bb4 - - - Eb5 - G5 -', 'F5 - - - - - D5 - Bb4 - - - . . . .',
          'F5 - - C5 F5 - G5 - Ab5 - - - G5 - F5 -', 'G5 - - Eb5 G5 - Ab5 - C6 - - - Bb5 - G5 -',
          'Ab5 - - - G5 - F5 - Eb5 - - - F5 - Ab5 -', 'G5 - - - - - F5 - D5 - - - B4 - - -',
        ] },
      },
      drums: { kick: ['x.......x.......'], snare: ['x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.xoxoxxxx'], hat: ['..x...x...x...x.'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'] },
    },
    b: {
      chords: ['Ab', 'Bb', 'Eb', 'Cm', 'Ab', 'Bb', 'G7', 'G7'],
      lines: {
        stab: { chop: ['x . . x x . . . x . . x x . . .'] },
        bass: { bass: ['R . . R R . R . 5 . . 5 R . 5 n'] },
        lead: { tune: [
          'C5 - - - - - Eb5 - Ab5 - - - - - G5 -', 'F5 - - - - - D5 - Bb4 - - - - - D5 -',
          'Eb5 - - - - - G5 - Bb5 - - - - - Ab5 -', 'G5 - - - - - Eb5 - C5 - - - - - . .',
          'C5 - - - - - Eb5 - Ab5 - - - - - Bb5 -', 'D6 - - - - - Bb5 - F5 - - - - - Bb5 -',
          'B5 - - - - - G5 - D5 - - - - - F5 -', 'G5 - - - - - - - G4 . G4 . B4 . D5 .',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { kick: ['x.......x.......'], snare: ['x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.xoxoxxxx'], hat: ['..x...x...x...x.'], crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'] },
    },
    a2: {
      chords: ['Cm', 'Ab', 'Eb', 'Bb', 'Fm', 'Cm', 'Ab', 'G7'],
      lines: {
        stab: { chop: ['x . . x x . . . x . . x x . . .'] },
        bass: { bass: ['R . . R R . R . 5 . . 5 R . 5 n'] },
        horn: { tune: [
          'C5 - - G4 C5 - D5 - Eb5 - - - D5 - C5 -', 'Eb5 - - C5 Eb5 - F5 - Ab5 - - - G5 - F5 -',
          'G5 - - - Eb5 - - - Bb4 - - - Eb5 - G5 -', 'F5 - - - - - D5 - Bb4 - - - . . . .',
          'F5 - - C5 F5 - G5 - Ab5 - - - G5 - F5 -', 'G5 - - Eb5 G5 - Ab5 - C6 - - - Bb5 - G5 -',
          'Ab5 - - - G5 - F5 - Eb5 - - - F5 - Ab5 -', 'G5 - - - - - F5 - D5 - - - B4 - - -',
        ] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { kick: ['x.......x.......'], snare: ['x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.x..ox.oo', 'x..ox.o.xoxoxxxx'], hat: ['..x...x...x...x.'], low: ['x.......x.....o.'] },
    },
  },
};

/** Pirates: a squeeze box on deck, in threes. */
export const shanty: Tune = {
  bpm: 104, drumVol: 0.3,
  voices: {
    lead: { patch: P.reed, vol: 0.24, pan: -0.05, echo: 0.16 },
    horn: { patch: P.brass, vol: 0.27, pan: 0.1, echo: 0.24 },
    keys: { patch: P.pluck, vol: 0.16, pan: 0.35, at: 62 },
    bass: { patch: P.slap, vol: 0.38, at: 36 },
    glint: { patch: P.pluck, vol: 0.13, pan: -0.4, echo: 0.25, at: 72 },
  },
  order: ['a', 'a2', 'b'],
  sections: {
    a: {
      chords: ['Dm', 'C', 'Dm', 'Am', 'Bb', 'F', 'Gm', 'A7'],
      lines: {
        keys: { chop: ['. . x . . x . . x . . x'] },
        bass: { bass: ['R - . 5 - . 8 - . 5 - n'] },
        lead: { tune: [
          'D5 - A4 D5 - E5 F5 - E5 F5 - D5', 'E5 - C5 E5 - F5 G5 - F5 E5 - C5',
          'D5 - A4 D5 - E5 F5 - G5 A5 - F5', 'E5 - D5 C5 - B4 A4 - - - - .',
          'D5 - F5 Bb5 - A5 G5 - F5 D5 - F5', 'A5 - G5 F5 - A5 C6 - A5 F5 - A5',
          'Bb5 - A5 G5 - F5 D5 - E5 F5 - G5', 'A5 - - E5 - C#5 A4 - - - - .',
        ] },
      },
      drums: { kick: ['x.....x.....'], snare: ['...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x.ox.oxxx'], shake: ['o.io.io.io.i'] },
    },
    a2: {
      chords: ['Dm', 'C', 'Dm', 'Am', 'Bb', 'F', 'Gm', 'A7'],
      lines: {
        keys: { chop: ['. . x . . x . . x . . x'] },
        bass: { bass: ['R - . 5 - . 8 - . 5 - n'] },
        lead: { tune: [
          'D5 - A4 D5 - E5 F5 - E5 F5 - D5', 'E5 - C5 E5 - F5 G5 - F5 E5 - C5',
          'D5 - A4 D5 - E5 F5 - G5 A5 - F5', 'E5 - D5 C5 - B4 A4 - - - - .',
          'D5 - F5 Bb5 - A5 G5 - F5 D5 - F5', 'A5 - G5 F5 - A5 C6 - A5 F5 - A5',
          'Bb5 - A5 G5 - F5 D5 - E5 F5 - G5', 'A5 - - E5 - C#5 A4 - - - - .',
        ] },
        glint: { run: ['1 2 3 4 3 2 1 2 3 5 4 3'] },
      },
      drums: { kick: ['x.....x.....'], snare: ['...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x.ox.oxxx'], shake: ['o.io.io.io.i'], crash: ['x...........', '............', '............', '............', '............', '............', '............', '............'] },
    },
    b: {
      chords: ['F', 'C', 'Dm', 'Am', 'Bb', 'F', 'Gm', 'A7'],
      lines: {
        keys: { chop: ['. . x . . x . . x . . x'] },
        bass: { bass: ['R - . 5 - . 8 - . 5 - n'] },
        horn: { tune: [
          'A5 - - - - G5 F5 - - C5 - -', 'G5 - - - - F5 E5 - - C5 - -',
          'F5 - - - - E5 D5 - - A4 - -', 'C5 - - E5 - - A5 - - - - .',
          'Bb5 - - - - A5 F5 - - D5 - -', 'A5 - - - - G5 F5 - - C5 - -',
          'G5 - - Bb5 - - A5 - - G5 - -', 'E5 - - C#5 - - A4 - B4 C#5 - E5',
        ] },
        glint: { run: ['1 2 3 4 3 2 1 2 3 5 4 3'] },
      },
      drums: { kick: ['x.....x.....'], snare: ['...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x..o..x.o', '...x.ox.oxxx'], shake: ['o.io.io.io.i'], low: ['x.....x..o..'] },
    },
  },
};

/** Home Guard: on tiptoe through a dark house. */
export const tiptoe: Tune = {
  bpm: 104, swing: 0.3, drumVol: 0.3,
  voices: {
    lead: { patch: P.pluck, vol: 0.42, pan: -0.08, echo: 0.28 },
    pipe: { patch: P.pipe, vol: 0.27, pan: 0.12, echo: 0.3 },
    keys: { patch: P.pluck, vol: 0.13, pan: 0.35, at: 60 },
    bass: { patch: P.deep, vol: 0.34, at: 36 },
    glint: { patch: P.bell, vol: 0.08, pan: -0.4, echo: 0.4, at: 72 },
  },
  order: ['a', 'a2', 'b'],
  sections: {
    a: {
      chords: ['Am', 'E7', 'Am', 'E7', 'Dm', 'Am', 'B7', 'E7'],
      lines: {
        keys: { chop: ['. . . . x . . . . . . . x . . .'] },
        bass: { bass: ['R . . . 5 . . . R . . . 5 . n .'] },
        lead: { tune: [
          'A4 . . . C5 . B4 . A4 . . . E4 . . .', 'G#4 . . . B4 . A4 . G#4 . . . E4 . . .',
          'A4 . C5 . E5 . . . D#5 . E5 . C5 . . .', 'B4 . D5 . G#4 . . . B4 - - - . . . .',
          'D5 . . . F5 . E5 . D5 . . . A4 . . .', 'C5 . . . E5 . D#5 . E5 . . . A4 . . .',
          'D#5 . F#5 . A5 . . . G5 . F#5 . D#5 . . .', 'E5 . . . D5 . . . B4 . . . G#4 . . .',
        ] },
      },
      drums: { rim: ['....x.......x..i'], shake: ['o..io..io..io..i'], low: ['................', '................', '................', '................', '................', '................', '................', '........o...x...'] },
    },
    a2: {
      chords: ['Am', 'E7', 'Am', 'E7', 'Dm', 'Am', 'B7', 'E7'],
      lines: {
        keys: { chop: ['. . . . x . . . . . . . x . . .'] },
        bass: { bass: ['R . . . 5 . . . R . . . 5 . n .'] },
        lead: { tune: [
          'A4 . . . C5 . B4 . A4 . . . E4 . . .', 'G#4 . . . B4 . A4 . G#4 . . . E4 . . .',
          'A4 . C5 . E5 . . . D#5 . E5 . C5 . . .', 'B4 . D5 . G#4 . . . B4 - - - . . . .',
          'D5 . . . F5 . E5 . D5 . . . A4 . . .', 'C5 . . . E5 . D#5 . E5 . . . A4 . . .',
          'D#5 . F#5 . A5 . . . G5 . F#5 . D#5 . . .', 'E5 . . . D5 . . . B4 . . . G#4 . . .',
        ] },
        glint: { run: ['. . . . . . . . . . 3 . 4 . 5 .'] },
      },
      drums: { rim: ['....x.......x..i'], shake: ['o..io..io..io..i'], low: ['................', '................', '................', '................', '................', '................', '................', '........o...x...'], kick: ['x.......x.......'] },
    },
    b: {
      chords: ['F', 'E7', 'F', 'E7', 'Am', 'Dm', 'B7', 'E7'],
      lines: {
        keys: { chop: ['. . . . x . . . . . . . x . . .'] },
        bass: { bass: ['R . . . 5 . . . R . . . 5 . n .'] },
        pipe: { tune: [
          'C5 - - - - - A4 - F5 - - - - - . .', 'B4 - - - - - G#4 - E5 - - - - - . .',
          'A5 - - - - - F5 - C5 - - - - - . .', 'G#5 - - - - - E5 - B4 - - - - - . .',
          'A4 . B4 . C5 . D5 . E5 . . . A5 . . .', 'A5 . G5 . F5 . E5 . D5 . . . F5 . . .',
          'F#5 . . . A5 . . . D#5 . . . F#5 . . .', 'E5 . . . E5 . . . E4 - - - . . . .',
        ] },
      },
      drums: { rim: ['....x.......x..i'], shake: ['o..io..io..io..i'], low: ['................', '................', '................', '................', '................', '................', '................', '........o...x...'], kick: ['x.......x.......'] },
    },
  },
};

/** Coconuts, the dance at the end: a summer evening with an accordion, in the push and pull of a lambada. Heard once. */
export const fiesta: Tune = {
  bpm: 124, drumVol: 0.32,
  voices: {
    lead: { patch: P.reed, vol: 0.33, pan: -0.06, echo: 0.2 },
    keys: { patch: P.stab, vol: 0.12, pan: 0.32, at: 62 },
    bass: { patch: P.slap, vol: 0.4, at: 36 },
    glint: { patch: P.pluck, vol: 0.15, pan: -0.42, echo: 0.28, at: 72 },
  },
  order: ['a'],
  sections: {
    a: {
      chords: ['Am', 'F', 'G', 'E7', 'Am'],
      lines: {
        keys: { chop: ['. . x . . . x . . . x . . x . .', '. . x . . . x . . . x . . x . .', '. . x . . . x . . . x . . x . .', '. . x . . . x . . . x . x . x .', 'x - - . . . . . . . . . . . . .'] },
        bass: { bass: ['R - . R . . 5 . 8 . . 5 . . R .', 'R - . R . . 5 . 8 . . 5 . . R .', 'R - . R . . 5 . 8 . . 5 . . R .', 'R - . R . . 5 . 8 . 5 . 3 . n .', 'R - - . . . . . . . . . . . . .'] },
        lead: { tune: [
          'A4 . C5 E5 . A5 . . G5 . E5 . . C5 . .', 'F5 . . A5 . . C6 . . A5 . F5 . . C5 .',
          'D5 . G5 . B5 . . A5 . G5 . . B5 . D6 .', 'G#5 . . B5 . . E6 - - . D6 . B5 . G#5 .',
          'A5 - - - - . . . . . . . . . . .'] },
        glint: { run: ['1 . 3 . 2 . 4 . 3 . 5 . 4 . 3 .', '1 . 3 . 2 . 4 . 3 . 5 . 4 . 3 .', '1 . 3 . 2 . 4 . 3 . 5 . 4 . 3 .', '1 . 3 . 2 . 4 . 3 . 5 . 4 . 6 .', '6 . . . . . . . . . . . . . . .'] },
      },
      drums: {
        kick: ['x...x...x...x...', 'x...x...x...x...', 'x...x...x...x...', 'x...x...x...x.x.', 'x...............'], snare: ['...x..x....x..x.', '...x..x....x..x.', '...x..x....x..x.', '...x..x...xxxxxx', '................'],
        shake: ['x.iix.iix.iix.ii', 'x.iix.iix.iix.ii', 'x.iix.iix.iix.ii', 'x.iix.iix.iix.ii', '................'], crash: ['x...............', '................', '................', '................', 'x...............'],
      },
    },
  },
};
