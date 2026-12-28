// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { ghostOf, roomFor, roomsToJoin, type Seat } from '../src/city.js';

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

describe('an administrator in the city', () => {
  const extra = (u: string, room: number, named?: true): Seat => ({ ...seat(u, room), id: `${u}${room}`, admin: true, extra: true, ...(named ? { named } : {}) });
  it('gets a pass to every room somebody else is in, once, and never to an empty one', () => {
    const seats = [seat('me', 1), seat('a', 1), seat('b', 2), seat('c', 2), seat('d', 5)];
    expect(roomsToJoin(seats, 'me')).toEqual([2, 5]);
    expect(roomsToJoin([...seats, extra('me', 2)], 'me')).toEqual([5]);
    expect(roomsToJoin([seat('me', 1), extra('other', 3)], 'me')).toEqual([]);
    expect(roomsToJoin([...seats, extra('me', 9)], 'me', 2)).toEqual([2]);
  });
  it('takes no place in a further room, and keeps somebody they are blocked with out only where they show a name', () => {
    expect(roomFor([extra('x', 1), extra('y', 1)], new Set(), 1)).toBe(1);
    expect(roomFor([extra('x', 1)], new Set(['x']))).toBe(1);
    expect(roomFor([extra('x', 1, true)], new Set(['x']))).toBe(2);
  });
});

describe('the place of somebody who is in no room', () => {
  const id = 'AbCdEfGh01234_-x', p = Buffer.from([1, 2, 3, 4, 5, 1]).toString('base64');
  it('is an id, six bytes and the kind', () => {
    expect(ghostOf(`${id}.${p}`)).toEqual({ id, p, shadow: false });
    expect(ghostOf(`${id}.${p}.s`)).toEqual({ id, p, shadow: true });
  });
  it('is nothing else', () => {
    const bad = Buffer.from([1, 2, 3, 4, 5, 2]).toString('base64');
    for (const x of ['', `${id}.${bad}`, `${id}.${p}.x`, `${id}.${p}.s `, `${id}.${p}\n`, `${id}x.${p}`, `${id}.${p}AAAA`, `${id}.${p.slice(0, 7)}=`, { id, p }, null, undefined, 5]) expect(ghostOf(x)).toBeNull();
  });
});
