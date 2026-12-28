// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Notes and the strings of the instruments the Tuner knows. A note is its number on the piano as MIDI counts them
 * (69 is the A that an orchestra tunes to, 60 the C below it); a tuning is the strings in the order a player sees them
 * on the instrument, from the one nearest to their face.
 */
export const A4_MIN = 415, A4_MAX = 466, A4_USUAL = 440;
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const hzOf = (note: number, a4 = A4_USUAL): number => a4 * 2 ** ((note - 69) / 12);
/** The letter of a note, with its sharp. */
export const letter = (note: number): string => NAMES[((Math.round(note) % 12) + 12) % 12];
/** Which octave: the A of 440 Hz is in the fourth. */
export const octave = (note: number): number => Math.floor(Math.round(note) / 12) - 1;
export const noteName = (note: number): string => `${letter(note)}${octave(note)}`;
/** How far `hz` is from the note, in hundredths of a semitone: below zero is flat (too low), above is sharp. */
export const centsFrom = (hz: number, note: number, a4 = A4_USUAL): number => 1200 * Math.log2(hz / hzOf(note, a4));
/** The note nearest to a pitch. */
export const nearest = (hz: number, a4 = A4_USUAL): number => Math.round(69 + 12 * Math.log2(hz / a4));

export interface Tuning { id: string; name: string; strings: number[] }
export interface Instrument {
  id: string; name: string;
  tunings: Tuning[];
}
/** Every note, for anything that is not in the list: a flute, a voice, a piano. */
export const ANY = 'any';
export const INSTRUMENTS: Instrument[] = [
  { id: 'guitar', name: 'Guitar', tunings: [
    { id: 'standard', name: 'Standard', strings: [40, 45, 50, 55, 59, 64] },
    { id: 'dropd', name: 'Drop D', strings: [38, 45, 50, 55, 59, 64] },
    { id: 'halfdown', name: 'Half step down', strings: [39, 44, 49, 54, 58, 63] },
    { id: 'fulldown', name: 'Whole step down', strings: [38, 43, 48, 53, 57, 62] },
    { id: 'dadgad', name: 'DADGAD', strings: [38, 45, 50, 55, 57, 62] },
    { id: 'openg', name: 'Open G', strings: [38, 43, 50, 55, 59, 62] },
    { id: 'opend', name: 'Open D', strings: [38, 45, 50, 54, 57, 62] },
    { id: 'seven', name: 'Seven strings, Russian', strings: [38, 43, 47, 50, 55, 59, 62] },
  ] },
  { id: 'ukulele', name: 'Ukulele', tunings: [
    { id: 'standard', name: 'Standard (high G)', strings: [67, 60, 64, 69] },
    { id: 'lowg', name: 'Low G', strings: [55, 60, 64, 69] },
    { id: 'd', name: 'D tuning', strings: [69, 62, 66, 71] },
    { id: 'baritone', name: 'Baritone', strings: [50, 55, 59, 64] },
  ] },
  { id: 'bass', name: 'Bass guitar', tunings: [
    { id: 'standard', name: 'Four strings', strings: [28, 33, 38, 43] },
    { id: 'five', name: 'Five strings', strings: [23, 28, 33, 38, 43] },
    { id: 'dropd', name: 'Drop D', strings: [26, 33, 38, 43] },
  ] },
  { id: 'violin', name: 'Violin', tunings: [{ id: 'standard', name: 'Standard', strings: [55, 62, 69, 76] }] },
  { id: 'viola', name: 'Viola', tunings: [{ id: 'standard', name: 'Standard', strings: [48, 55, 62, 69] }] },
  { id: 'cello', name: 'Cello', tunings: [{ id: 'standard', name: 'Standard', strings: [36, 43, 50, 57] }] },
  { id: 'mandolin', name: 'Mandolin', tunings: [{ id: 'standard', name: 'Standard', strings: [55, 62, 69, 76] }] },
  { id: 'banjo', name: 'Banjo', tunings: [
    { id: 'standard', name: 'Five strings, open G', strings: [67, 50, 55, 59, 62] },
    { id: 'tenor', name: 'Tenor', strings: [48, 55, 62, 69] },
  ] },
  { id: 'balalaika', name: 'Balalaika', tunings: [{ id: 'standard', name: 'Prima', strings: [64, 64, 69] }] },
  { id: ANY, name: 'Any note', tunings: [{ id: 'standard', name: 'Chromatic', strings: [] }] },
];
export const instrument = (id: string | undefined): Instrument => INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
export const tuning = (i: Instrument, id: string | undefined): Tuning => i.tunings.find((t) => t.id === id) ?? i.tunings[0];

/** Between which pitches to listen: some way around the strings, so that a slack new string is still found and nothing else is. */
export function range(t: Tuning, a4 = A4_USUAL): { low: number; high: number } {
  if (!t.strings.length) return { low: 60, high: 2200 };
  return { low: hzOf(Math.min(...t.strings) - 7, a4), high: hzOf(Math.max(...t.strings) + 5, a4) };
}
/** The string that a pitch belongs to: the nearest one. Its place in the tuning. */
export function stringFor(t: Tuning, hz: number, a4 = A4_USUAL): number {
  let at = -1, far = Infinity;
  t.strings.forEach((s, i) => { const c = Math.abs(centsFrom(hz, s, a4)); if (c < far) { far = c; at = i; } });
  return at;
}

/** Within this many cents the string is in tune: nobody hears less, and a plucked string wanders more than that. */
export const IN_TUNE = 4;
/** What to do with the peg. */
export const advice = (cents: number): 'ok' | 'up' | 'down' => (Math.abs(cents) <= IN_TUNE ? 'ok' : cents < 0 ? 'up' : 'down');
