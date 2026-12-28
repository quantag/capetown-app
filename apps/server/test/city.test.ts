// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { roomFor, type Seat } from '../src/city.js';

const seat = (u: string, room: number): Seat => ({ id: u, u, room, until: 1 });

describe('a room of the city for somebody who arrives', () => {
  it('is the first one with a free place', () => {
    expect(roomFor([], new Set())).toBe(1);
    expect(roomFor([seat('a', 1), seat('b', 1)], new Set(), 2)).toBe(2);
    expect(roomFor([seat('a', 1), seat('b', 2), seat('c', 2)], new Set(), 2)).toBe(1);
  });
  it('is never one where somebody sits whom they blocked, or who blocked them', () => {
    expect(roomFor([seat('a', 1)], new Set(['a']))).toBe(2);
    expect(roomFor([seat('a', 1), seat('b', 2), seat('c', 3)], new Set(['a', 'b']))).toBe(3);
    expect(roomFor([seat('a', 1), seat('b', 2)], new Set(['x']))).toBe(1);
  });
  it('is none when every room is full or holds such a person', () => {
    expect(roomFor([seat('a', 1), seat('b', 2)], new Set(['a', 'b']), 60, 2)).toBe(0);
    expect(roomFor([seat('a', 1)], new Set(), 1, 1)).toBe(0);
  });
});
