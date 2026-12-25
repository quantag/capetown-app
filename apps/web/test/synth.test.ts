// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The tape of the Pocket Synth without its sound: swing, what plays when, recording, lengths, stored tapes.
// Run: cd apps/server && npx tsx ../web/test/synth.test.ts
import { addNote, blank, clicksIn, demo, double, eventsIn, isEmpty, played, setBars, setStep, songFrom, unwarp, warp, withTrack } from '../src/lib/synth/song';

let bad = 0;
const check = (name: string, v: boolean) => { if (!v) { bad++; console.log('FAIL', name); } };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

for (const s of [0, 0.3, 1]) for (const at of [0, 0.5, 1, 1.7, 2, 15.9]) check(`swing ${s} there and back at ${at}`, near(unwarp(warp(at, s), s), at));
check('swing moves only the second step of a pair', warp(2, 0.6) === 2 && near(warp(1, 0.6), 1.3) && near(warp(3, 0.6), 3.3));

let s = blank('T');
check('a new tape is empty', isEmpty(s) && eventsIn(s, 0, 64).length === 0);
s = setStep(s, 1, 0, 4, true); s = addNote(s, 2, { n: 60, at: 63, len: 2, v: 1 });
check('no longer empty', !isEmpty(s));
check('one hit per bar and one note per round', eventsIn(s, 0, 128).filter((e) => 'pad' in e).length === 8 && eventsIn(s, 0, 128).filter((e) => 'note' in e).length === 2);
// However the time is cut up, everything plays exactly once.
const swung = { ...demo(), swing: 0.37 }, whole = eventsIn(swung, 0, 256).length; let parts = 0;
for (let a = 0; a < 256; a += 0.73) parts += eventsIn(swung, a, Math.min(256, a + 0.73)).length;
check('small windows give the same events', whole === parts && whole > 300);
check('nothing plays while counting in', eventsIn(s, -16, 0).length === 0 && clicksIn(-16, 0).length === 4);
check('the Drum page plays its pattern in every bar', eventsIn({ ...s, lane: [0, 0, 0, 0] }, 0, 64, 1).length === 5 && eventsIn({ ...s, lane: [0, 0, 0, 0] }, 0, 64).length === 1);

const n = played(s, 64, 0.7, 64 + 3.2, 64 + 5.1);
check('a played note goes to the step', n.at === 3 && n.len === 2);
check('just before the end it is the first step', played(s, 64, 0.7, 63.7, 65).at === 0);
check('without SNAP it stays where it was', near(played({ ...s, snap: false }, 64, 0.7, 3.2, 4).at, 3.2));
check('the same key at the same place is replaced', addNote(addNote(s, 0, n), 0, { ...n, len: 1 }).tracks[0].notes.length === 1);

const two = double(s);
check('twice as long with a copy', two.bars === 8 && two.lane.length === 8 && two.tracks[2].notes.map((x) => x.at).join() === '63,127');
check('shorter and longer again keeps the notes', setBars(setBars(s, 1), 4).tracks[2].notes.length === 1 && eventsIn(setBars(s, 1), 0, 16).length === 1);
check('not longer than allowed', setBars(s, 99).bars === 32 && double(setBars(s, 20)).bars === 20);

const d = demo();
check('a stored tape comes back the same', JSON.stringify(songFrom(JSON.parse(JSON.stringify(d)))) === JSON.stringify(d));
const odd = songFrom({ id: 'x', bpm: 1e9, bars: -3, lane: ['a', 99], tracks: [{ slot: 77, notes: [{ n: NaN, at: -5 }, null] }], drums: { pats: [[1e9]] }, mics: [5], fx: 'no' })!;
check('odd values are put right', odd.bpm === 200 && odd.bars === 1 && odd.lane[0] === 0 && odd.tracks.length === 4 && odd.tracks[0].slot === 7 && odd.tracks[0].notes[0].n === 60 && odd.tracks[0].notes[0].at === 0 && odd.drums.pats[0][0] === 65535 && odd.mics[0] === null && odd.fx.length === 4);
check('nonsense is no tape', songFrom(null) === null && songFrom({}) === null);
check('changes make a new tape and leave the old one', withTrack(s, 0, { slot: 3 }) !== s && s.tracks[0].slot === 0);
console.log(bad ? `${bad} failed` : 'all fine'); if (bad) process.exit(1);
