// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Op, Patch } from './fm';

/** The instruments. An operator in short: multiple, level, attack, decay, sustain, release, detune in hertz. */
const op = (mul: number, lvl: number, a: number, d: number, s: number, r: number, det = 0): Op => ({ mul, lvl, a, d, s, r, det });

/** A plucked bass with a snap at the start. */
export const slap: Patch = { wiring: 'pairs', fb: 0.1, ops: [op(1, 0.42, 0.001, 0.09, 0.12, 0.04), op(1, 0.8, 0.002, 0.5, 0.35, 0.03), op(5, 0.3, 0.001, 0.03, 0, 0.02), op(1, 0.35, 0.001, 0.12, 0.1, 0.03)] };
/** A growling bass for fast tunes. */
export const drive: Patch = { wiring: 'stack', fb: 0.14, ops: [op(1, 0.2, 0.001, 0.2, 0.5, 0.03), op(0.5, 0.18, 0.001, 0.2, 0.5, 0.03), op(1, 0.3, 0.001, 0.12, 0.35, 0.03), op(1, 1, 0.002, 0.4, 0.7, 0.025)] };
/** A round, dark bass. */
export const deep: Patch = { wiring: 'pairs', fb: 0.05, ops: [op(1, 0.2, 0.004, 0.4, 0.3, 0.1), op(1, 0.9, 0.006, 1.2, 0.5, 0.12), op(2, 0.1, 0.004, 0.2, 0.1, 0.1), op(1, 0.3, 0.004, 0.6, 0.3, 0.1, 0.4)] };
/** The electric piano every FM keyboard was known for. */
export const epiano: Patch = { wiring: 'pairs', fb: 0.03, ops: [op(1, 0.17, 0.001, 0.5, 0.15, 0.1), op(1, 0.7, 0.002, 0.9, 0.2, 0.09, 0.5), op(14, 0.06, 0.001, 0.05, 0, 0.05), op(1, 0.4, 0.002, 0.7, 0.15, 0.09, -0.6)] };
/** Something between a marimba and a steel drum. */
export const steel: Patch = { wiring: 'bell', fb: 0.03, ops: [op(3.98, 0.16, 0.001, 0.07, 0.03, 0.1), op(1, 0.85, 0.002, 0.4, 0.22, 0.14), op(2, 0.32, 0.002, 0.25, 0.08, 0.12, 0.7), op(3, 0.1, 0.002, 0.12, 0, 0.1)], vib: 0.12 };
/** A bright brass lead. */
export const brass: Patch = { wiring: 'fan', fb: 0.09, ops: [op(1, 0.26, 0.03, 0.25, 0.6, 0.08), op(1, 0.55, 0.012, 0.4, 0.8, 0.07), op(1, 0.35, 0.02, 0.4, 0.8, 0.07, 1.1), op(2, 0.16, 0.014, 0.3, 0.6, 0.06)], vib: 0.2 };
/** The distorted lead of a racing game. */
export const blaze: Patch = { wiring: 'merge', fb: 0.16, ops: [op(1, 0.24, 0.002, 0.5, 0.7, 0.06), op(2, 0.12, 0.002, 0.3, 0.5, 0.06), op(1, 0.16, 0.002, 0.4, 0.6, 0.06, 0.8), op(1, 0.9, 0.004, 0.6, 0.8, 0.07)], vib: 0.28 };
/** Short stabs of a rough organ or guitar, for chords. */
export const stab: Patch = { wiring: 'pairs', fb: 0.13, ops: [op(1, 0.22, 0.002, 0.15, 0.4, 0.04), op(1, 0.6, 0.003, 0.2, 0.5, 0.04), op(3, 0.1, 0.002, 0.1, 0.2, 0.04), op(2, 0.25, 0.003, 0.15, 0.4, 0.04, 0.9)] };
/** A clear bell. */
export const bell: Patch = { wiring: 'pairs', fb: 0, ops: [op(3.5, 0.2, 0.001, 0.5, 0, 0.3), op(1, 0.7, 0.001, 0.9, 0, 0.4), op(7.03, 0.06, 0.001, 0.2, 0, 0.2), op(2, 0.2, 0.001, 0.5, 0, 0.3, 0.6)] };
/** Glass strings: a slow, soft carpet. */
export const pad: Patch = { wiring: 'pairs', fb: 0.04, ops: [op(1, 0.12, 0.5, 1.5, 0.6, 0.5, 0.3), op(1, 0.5, 0.35, 1, 0.9, 0.45, -0.6), op(2, 0.06, 0.6, 1.5, 0.6, 0.5), op(1, 0.5, 0.35, 1, 0.9, 0.45, 0.7)] };
/** A hollow pipe. */
export const pipe: Patch = { wiring: 'bell', fb: 0.02, ops: [op(2, 0.1, 0.03, 0.2, 0.3, 0.1), op(1, 0.8, 0.05, 0.6, 0.85, 0.14), op(3, 0.1, 0.05, 0.5, 0.6, 0.1), op(0.5, 0.08, 0.06, 0.5, 0.7, 0.14)], vib: 0.22 };
/** A thin quick pulse for runs in the background. */
export const pulse: Patch = { wiring: 'pairs', fb: 0.02, ops: [op(2, 0.3, 0.001, 0.12, 0.2, 0.04), op(1, 0.6, 0.002, 0.14, 0.15, 0.05), op(2, 0.15, 0.001, 0.1, 0.1, 0.04), op(2, 0.2, 0.002, 0.1, 0.1, 0.05, 1)] };
/** A surf guitar: a hard pick on a bright string. */
export const twang: Patch = { wiring: 'pairs', fb: 0.11, ops: [op(1, 0.3, 0.001, 0.14, 0.3, 0.05), op(1, 0.7, 0.001, 0.4, 0.35, 0.06), op(3, 0.22, 0.001, 0.06, 0.2, 0.05), op(1, 0.45, 0.001, 0.3, 0.3, 0.06, 1.3)] };
/** The reeds of a squeeze box. */
export const reed: Patch = { wiring: 'pairs', fb: 0.06, ops: [op(1, 0.24, 0.02, 0.3, 0.8, 0.05), op(1, 0.6, 0.02, 0.4, 0.85, 0.06, 1.5), op(2, 0.16, 0.02, 0.3, 0.7, 0.05), op(1, 0.5, 0.025, 0.4, 0.85, 0.06, -1.6)] };
/** A string plucked with the finger: a lute, or tiptoes. */
export const pluck: Patch = { wiring: 'pairs', fb: 0.05, ops: [op(1, 0.24, 0.001, 0.08, 0.05, 0.08), op(1, 0.8, 0.001, 0.22, 0.04, 0.1), op(4, 0.12, 0.001, 0.04, 0, 0.05), op(2, 0.2, 0.001, 0.12, 0, 0.08, 0.6)] };
