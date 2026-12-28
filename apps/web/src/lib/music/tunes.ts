// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Tune } from './score';
import * as P from './patches';
import { castle, salon, still } from './tunesCalm';
import { arcade, chase, fiesta, hop, shanty, sortie, tiptoe } from './tunesFast';

/** The tunes themselves, all our own. How to read them: score.ts. */

/** Volleyball: sun, sand and a steel drum. */
const beach: Tune = {
  bpm: 122, swing: 0.12, drumVol: 0.3,
  voices: {
    lead: { patch: P.steel, vol: 0.34, pan: -0.08, echo: 0.24 },
    horn: { patch: P.brass, vol: 0.3, pan: 0.12, echo: 0.22 },
    keys: { patch: P.epiano, vol: 0.1, pan: 0.3, at: 62 },
    bass: { patch: P.slap, vol: 0.42, at: 36 },
    glint: { patch: P.pulse, vol: 0.09, pan: -0.45, echo: 0.4, at: 72 },
    air: { patch: P.pad, vol: 0.055, at: 62 },
  },
  order: ['a', 'a2', 'b', 'c'],
  sections: {
    a: {
      chords: ['Bbmaj7', 'C7', 'Am7', 'Dm7', 'Bbmaj7', 'C7', 'Fmaj7', 'F7'],
      lines: {
        lead: { tune: [
          'D5 . . F5 . . A5 - - . G5 . F5 . G5 .', 'E5 . . G5 . . C6 - - . Bb5 . G5 . E5 .',
          'C5 . . E5 . . G5 - - . E5 . D5 . E5 .', 'F5 - - - D5 - . . . . A4 . C5 . D5 .',
          'D5 . . F5 . . A5 - - . G5 . F5 . G5 .', 'E5 . . G5 . . C6 - - . D6 . C6 . Bb5 .',
          'A5 - - - - . F5 . G5 . A5 . C6 - - -', 'A5 - - . G5 . F5 . Eb5 - - - . . . .'] },
        keys: { chop: ['x - . x . . x - . . x . . x - .'] },
        bass: { bass: ['R - . R . . 5 . 8 . . 5 . 5 . n'] },
      },
      drums: { kick: ['x.....x.x.......', 'x.....x.x.....o.'], snare: ['....x.......x...', '....x.......x..i'], hat: ['x.o.x.o.x.o.x.o.'], shake: ['oiiioiiioiiioiii'], tom: ['................', '................', '................', '..........o..o..'] },
    },
    a2: {
      chords: ['Bbmaj7', 'C7', 'Am7', 'Dm7', 'Bbmaj7', 'C7', 'Fmaj7', 'F6'],
      lines: {
        lead: { tune: [
          'D5 . . F5 . . A5 - - . G5 . F5 . G5 .', 'E5 . . G5 . . C6 - - . Bb5 . G5 . E5 .',
          'C5 . . E5 . . G5 - - . E5 . D5 . E5 .', 'F5 - - - D5 - . . . . A5 . C6 . D6 .',
          'D6 - - A5 . . F5 . . . G5 . A5 . Bb5 .', 'C6 - - G5 . . E5 . . . G5 . Bb5 . C6 .',
          'A5 . . C6 . . F6 - - - - - . . E6 .', 'D6 . C6 . A5 . G5 . F5 - - - . . . .'] },
        glint: { run: ['1 . 3 . 5 . 3 . 6 . 5 . 3 . 2 .'] },
        keys: { chop: ['x - . x . . x - . . x . . x - .'] },
        bass: { bass: ['R - . R . . 5 . 8 . . 5 . 5 . n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'], kick: ['x.....x.x.......', 'x.....x.x.....o.'], snare: ['....x.......x...', '....x.......x..i', '....x.......x...', '....x..i....x.oo'], hat: ['x.o.x.o.x.o.x.o.'], open: ['..............o.'], shake: ['oiiioiiioiiioiii'] },
    },
    b: {
      chords: ['Gm7', 'C7', 'Am7', 'D7', 'Gm7', 'C7', 'Fmaj7', 'Csus'],
      lines: {
        horn: { tune: [
          '. . Bb5 - - . A5 . Bb5 . ~D6 - - - . .', '. . Bb5 - - . A5 . G5 . E5 - - - . .',
          '. . G5 - - . E5 . G5 . ~C6 - - - . .', '. . A5 - - . F#5 . A5 . ~D6 - - - . .',
          'Bb5 . . A5 . . G5 . . . D5 . F5 . G5 .', 'Bb5 . . A5 . . G5 . . . E5 . G5 . A5 .',
          'A5 - - - G5 - F5 - ~C6 - - - - - - -', 'D6 - - - C6 - Bb5 - G5 - - - - - . .'] },
        lead: { vol: 0.55, tune: [
          '. . . . . . . . . . . . D5 . G5 .', '. . . . . . . . . . . . C5 . E5 .',
          '. . . . . . . . . . . . E5 . A5 .', '. . . . . . . . . . . . F#5 . C6 .',
          '. . . . . . . . Bb4 . D5 . . . . .', '. . . . . . . . C5 . E5 . . . . .',
          '. . . . . . . . . . A4 . C5 . F5 .', '. . . . . . . . . . C5 . F5 . G5 .'] },
        air: { chop: ['x - - - - - - - - - - - - - - -'] },
        keys: { chop: ['. . x - . . x . . . x - . . x .'] },
        bass: { bass: ['R . R . . . 8 . R . R . . 5 7 n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'], kick: ['x..x..x.x..x....'], snare: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x..o'], rim: ['..o..o....o..o..'], hat: ['x.o.x.o.x.o.x.o.'], shake: ['oiiioiiioiiioiii'], tom: ['................', '................', '................', '................', '................', '................', '................', '........o.o.xx..'] },
    },
    c: {
      chords: ['Dbmaj7', 'Eb', 'Fmaj7', 'F6', 'Dbmaj7', 'Eb', 'Csus', 'C7'],
      lines: {
        horn: { tune: [
          'Ab5 - - - - - F5 - ~C6 - - - - - Bb5 -', 'Bb5 - - - - - G5 - ~Eb6 - - - - - D6 -',
          'C6 - - - - - A5 - F5 - - - - - G5 -', 'A5 - - - - - - - . . . . F5 . G5 .',
          'Ab5 - - - - - F5 - ~C6 - - - - - Bb5 -', 'Bb5 - - - C6 - D6 - Eb6 - - - - - F6 -',
          'G6 - - - - - F6 - D6 - - - C6 - - -', 'E6 - - - . . C6 . D6 . E6 . G6 . . .'] },
        glint: { run: ['1 3 5 3 6 5 3 5 1 3 5 3 6 5 3 5'] },
        air: { chop: ['x - - - - - - - - - - - - - - -'] },
        keys: { chop: ['x - - - . . x - - - . . x - . .'] },
        bass: { bass: ['R - - . . . R . 5 - - . . . 8 .', 'R - - . . . R . 5 - . 5 . 7 . n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', 'x...............', '................', '................', '................'], kick: ['x.......x.x.....'], rim: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...', '................'], shake: ['oiiioiiioiiioiii'], hat: ['x...o...x...o...'], snare: ['................', '................', '................', '................', '................', '................', '................', '....x...o.o.xooo'] },
    },
  },
};

/** Rally: surf guitar, picked as fast as it goes, in an eastern scale. A tune of our own; only the manner is that of the sixties. */
const surf: Tune = {
  bpm: 176, drumVol: 0.36,
  voices: {
    lead: { patch: P.twang, vol: 0.31, pan: -0.05, echo: 0.3 },
    riff: { patch: P.twang, vol: 0.4, pan: -0.1, echo: 0.26 },
    horn: { patch: P.brass, vol: 0.29, pan: 0.2, echo: 0.24 },
    stab: { patch: P.twang, vol: 0.1, pan: 0.42, at: 60 },
    bass: { patch: P.drive, vol: 0.27, at: 36 },
  },
  intro: ['alone'], order: ['a', 'a2', 'b', 'c', 'a2'],
  sections: {
    // The guitar all by itself, low and fast, while the lights count down; the band comes in with the green one.
    alone: {
      chords: ['D', 'D', 'D', 'D'],
      lines: { riff: { pick: true, tune: ['D3 - - - - - - - - - - - - - Eb3 -', 'D3 - - - - - A3 - - - Bb3 - A3 - F#3 -', 'D4 - - - - - - - C#4 - - - Bb3 - A3 -', 'A3 - - - - - - - A3 - - - C#4 - Eb4 -'] } },
      drums: { snare: ['................', '................', '................', '........ioioxxxx'] },
    },
    a: {
      chords: ['D', 'D', 'Eb', 'D', 'D', 'Gm', 'Cm', 'D'],
      lines: {
        lead: { pick: true, tune: ['D5 - - A4 - - F#4 - A4 - D5 - Eb5 - D5 -', 'C#5 - - D5 - - A4 - - - - - F#4 - A4 -', 'Bb4 - - G4 - - Eb4 - G4 - Bb4 - Eb5 - Bb4 -', 'A4 - - - - - - - - - - - . . A4 -', 'D5 - - A4 - - F#4 - A4 - D5 - F#5 - Eb5 -', 'D5 - - G5 - - D5 - - - - - Bb4 - D5 -', 'Eb5 - - C5 - - G4 - C5 - Eb5 - D5 - C5 -', 'D5 - - - C#5 - Bb4 - A4 - - - - - - -'] },
        stab: { chop: ['. . . . x - . . . . . . x - . .'] },
        bass: { bass: ['R . R . 5 . R . R . R . 5 . 8 .', 'R . R . 5 . R . R . R . 5 . R n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', '................', '................', '................', '................'], kick: ['x.......x.......'], snare: ['....x.x.....x...', '....x.x.....x...', '....x.x.....x...', '....x.x.x.x.xxxx'], hat: ['x.o.x.o.x.o.x.o.'] },
    },
    a2: {
      chords: ['D', 'D', 'Eb', 'D', 'D', 'Gm', 'Eb', 'D'],
      lines: {
        lead: { pick: true, tune: ['D5 - - A4 - - F#4 - A4 - D5 - Eb5 - D5 -', 'C#5 - - D5 - - A4 - - - - - F#4 - A4 -', 'Bb4 - - G4 - - Eb4 - G4 - Bb4 - Eb5 - Bb4 -', 'A4 - - - - - - - - - - - . . A4 -', 'D5 - - A4 - - F#4 - A4 - D5 - F#5 - Eb5 -', 'D5 - - G5 - - D5 - - - - - Bb4 - D5 -', 'Bb4 - - Eb5 - - G5 - - - F#5 - Eb5 - C#5 -', 'D5 - - - - - - - D5 . D5 . D5 . . .'] },
        horn: { tune: ['F#4 - - - - - - - A4 - - - - - - -', 'A4 - - - - - - - . . . . . . . .', 'G4 - - - - - - - Bb4 - - - - - - -', 'F#4 - - - - - - - . . F#4 . A4 . . .', 'F#4 - - - - - - - A4 - - - - - - -', 'Bb4 - - - - - - - G4 - - - - - - -', 'G4 - - - - - - - Bb4 - - - - - - -', 'A4 - - - - - - - A4 . A4 . A4 . . .'] },
        stab: { chop: ['. . . . x - x - . . . . x - . .'] },
        bass: { bass: ['R . R . 5 . R . R . R . 5 . 8 .', 'R . R . 5 . R . R . R . 5 . R n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', 'x...............', '................', '................', '................'], kick: ['x.......x.......'], snare: ['....x.x.....x...', '....x.x.....x...', '....x.x.....x...', '....x.x.....x.oo', '....x.x.....x...', '....x.x.....x...', '....x.x.....x...', '....x...x.x.x...'], hat: ['x.o.x.o.x.o.x.o.'], open: ['....x.......x...'] },
    },
    b: {
      chords: ['Gm', 'Gm', 'D', 'D', 'Eb', 'Eb', 'A7', 'A7'],
      lines: {
        riff: { tune: ['G3 . G3 Bb3 . D4 . G4 - - - . F#4 . D4 .', 'G4 . F#4 . D4 . Bb3 . G3 - - - . . . .', 'D4 . D4 F#4 . A4 . D5 - - - . C#5 . A4 .', 'Bb4 . A4 . F#4 . Eb4 . D4 - - - . . . .', 'Eb4 . Eb4 G4 . Bb4 . Eb5 - - - . D5 . Bb4 .', 'C5 . Bb4 . G4 . F#4 . Eb4 - - - . . . .', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .'] },
        lead: { pick: true, tune: ['. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .', 'E5 - - C#5 - - A4 - C#5 - E5 - G5 - E5 -', 'A5 - - - - - - - G5 - E5 - C#5 - A4 -'] },
        horn: { tune: ['. . . . . . . . . . . . . . . .', '. . . . . . . . . . D5 - Bb4 - G4 -', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . A4 - F#4 - D4 -', '. . . . . . . . . . . . . . . .', '. . . . . . . . . . Bb4 - G4 - Eb4 -', 'C#5 - - - - - - - A4 - - - - - - -', 'E5 - - - - - - - - - - - . . . .'] },
        bass: { bass: ['R . R R . R . R R . R R . R . n'] },
      },
      drums: { kick: ['x..x....x..x....'], low: ['x..o..o.x..o..o.', 'x..o..o.x..o..o.', 'x..o..o.x..o..o.', 'x..o..o.x..o..o.', 'x..o..o.x..o..o.', 'x..o..o.x..o..o.', '................', '................'], tom: ['....x.......x...', '....x.......x.o.', '....x.......x...', '....x.......x.o.', '....x.......x...', '....x.......x.o.', '................', '................'], hat: ['x...x...x...x...'], snare: ['................', '................', '................', '................', '................', '................', 'x.o.o.o.x.o.o.o.', 'x.x.x.x.xxxxxxxx'] },
    },
    c: {
      chords: ['Bb', 'F', 'Gm', 'D', 'Bb', 'F', 'Eb', 'A7'],
      lines: {
        lead: { pick: true, tune: ['F5 - - - - - D5 - Bb4 - - - C5 - D5 -', 'C5 - - - - - A4 - - - - - F4 - A4 -', 'Bb4 - - - - - D5 - G5 - - - F5 - D5 -', 'F#5 - - - - - - - A5 - - - - - - -', 'F5 - - - - - D5 - Bb5 - - - A5 - F5 -', 'A5 - - - - - F5 - C5 - - - - - - -', 'G5 - - - Bb5 - G5 - Eb5 - - - G5 - Eb5 -', 'E5 - - - C#5 - - - A4 - - - . . A4 -'] },
        horn: { tune: ['D5 - - - - - - - F4 - - - - - - -', 'A4 - - - - - - - C5 - - - - - - -', 'G4 - - - - - - - Bb4 - - - - - - -', 'A4 - - - - - - - D5 - - - - - - -', 'D5 - - - - - - - F5 - - - - - - -', 'C5 - - - - - - - A4 - - - - - - -', 'Bb4 - - - - - - - G4 - - - - - - -', 'C#5 - - - A4 - - - E4 - - - . . . .'] },
        stab: { chop: ['. . . . x - x - . . . . x - . .'] },
        bass: { bass: ['R . R . 3 . 3 . 5 . 5 . 3 . 5 .', 'R . R . 3 . 3 . 5 . 5 . 3 . R n'] },
      },
      drums: { crash: ['x...............', '................', '................', '................', 'x...............', '................', '................', '................'], kick: ['x.......x.......'], snare: ['....x.x.....x...', '....x.x.....x...', '....x.x.....x...', '....x.x.....x.oo', '....x.x.....x...', '....x.x.....x...', '....x.x.....x...', '....x...x.x.xxxx'], open: ['x...x...x...x...'], hat: ['..o...o...o...o.'] },
    },
  },
};

/** Boom: a machine that runs too fast, deep under the ground, and an alarm somewhere above it. */
const cellar: Tune = {
  bpm: 126, drumVol: 0.36,
  voices: {
    lead: { patch: P.blaze, vol: 0.22, pan: -0.08, echo: 0.26 },
    alarm: { patch: P.pulse, vol: 0.08, pan: 0.4, echo: 0.4, at: 72 },
    air: { patch: P.pad, vol: 0.1, at: 52 },
    grind: { patch: P.stab, vol: 0.13, pan: -0.3, at: 48 },
    bass: { patch: P.drive, vol: 0.36, at: 33 },
  },
  order: ['a', 'b', 'a2', 'c'],
  sections: {
    a: {
      chords: ['Dm', 'Dm', 'Bb', 'A7', 'Dm', 'Dm', 'Gm', 'A7'],
      lines: {
        bass: { bass: ['R R . R . R R . 8 . R . 5 . R .', 'R R . R . R R . 5 . 8 . 5 . 3 n'] },
        grind: { chop: ['x . . x . . x . . . x . . . . .'] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { kick: ['x..x..x...x.....'], snare: ['....x.......x...', '....x.......x..o'], hat: ['x.x.x.x.x.x.x.x.'], low: ['................', '..............xx'], crash: ['x...............', '................', '................', '................'] },
    },
    b: {
      chords: ['Dm', 'Bb', 'Gm', 'A7', 'Dm', 'Bb', 'Eb', 'A7'],
      lines: {
        bass: { bass: ['R R . R . R R . 8 . R . 5 . R .', 'R R . R . R R . 5 . 8 . 5 . 3 n'] },
        grind: { chop: ['. . x . . . x . . . x . . . x .'] },
        lead: { tune: ['D4 - - - - - F4 -', 'D4 - - - Bb3 - - -', 'G4 - - - F4 - D4 -', 'C#4 - - - - - . .', 'A4 - - - - - F4 -', 'Bb4 - A4 - F4 - D4 -', 'Eb4 - - - G4 - Bb4 -', 'A4 - - - C#5 - - -'] },
      },
      drums: { kick: ['x..x..x...x.....'], snare: ['....x.......x...', '....x.....o.x..o'], hat: ['x.x.x.x.x.x.x.x.'], shake: ['oiiioiiioiiioiii'], crash: ['x...............', '................', '................', '................'] },
    },
    a2: {
      chords: ['Gm', 'Gm', 'Dm', 'Dm', 'Eb', 'Eb', 'A7', 'A7'],
      lines: {
        bass: { bass: ['R - - . R - . . R - - . 5 - . .', 'R - - . R - . . 8 - 5 - 3 - n .'] },
        alarm: { run: ['1 . . . 3 . . . 1 . . . 3 . . .', '1 . . . 4 . . . 1 . . . 4 . . .'] },
        air: { chop: ['x - - - - - - -'] },
      },
      drums: { low: ['x.....x...x.....', 'x.....x...x...oo'], rim: ['....x.......x...'], shake: ['..i...i...i...i.'] },
    },
    c: {
      chords: ['Dm', 'F', 'Eb', 'A7', 'Dm', 'F', 'Gm', 'A7'],
      lines: {
        bass: { bass: ['R . R R . R . R R . R . 5 . 8 .', 'R . R R . R . R 8 . 5 . 3 . R n'] },
        grind: { chop: ['x . . x . . x . . x . . x . x .'] },
        alarm: { run: ['1 . 2 . 3 . 2 . 1 . 2 . 3 . 4 .'] },
        lead: { tune: ['D5 - . A4 - . F4 -', 'C5 - . A4 - . C5 -', 'Bb4 - . G4 - . Eb4 -', 'E4 - . A4 - . C#5 -', 'D5 - . F5 - . D5 -', 'C5 - . F4 - . A4 -', 'Bb4 - . D5 - . G4 -', 'A4 - - - - - . .'] },
      },
      drums: { kick: ['x...x...x...x...'], snare: ['....x.......x...', '....x.......x.xx'], hat: ['..x...x...x...x.'], shake: ['oiiioiiioiiioiii'], crash: ['x...............', '................', '................', '................'] },
    },
  },
};

export const TUNES = { beach, surf, cellar, arcade, hop, chase, sortie, shanty, tiptoe, castle, still, salon, fiesta } satisfies Record<string, Tune>;
export type TuneId = keyof typeof TUNES;
