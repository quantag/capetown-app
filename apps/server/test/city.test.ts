// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { ghostOf, guestLine, roomFor, roomsToJoin, type Seat } from '../src/city.js';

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

describe('guests in the village', () => {
  const guest = (n: number, room: number): Seat => ({ id: `g${n}`, u: `guest:g${n}`, room, until: 1, guest: { key: '', from: 'a', net: 'b', visit: 'v' } }), open = (u: string, room: number): Seat => ({ ...seat(u, room), open: true });
  it('take at most a third of a room, so that an account always gets a place', () => {
    const full = [guest(1, 1), guest(2, 1)];
    expect(roomFor(full, new Set(), 6, 40, 'guest')).toBe(2);
    expect(roomFor(full, new Set(), 6, 40, 'open')).toBe(1);
    expect(roomFor([...full, guest(3, 2), guest(4, 2)], new Set(), 6, 2, 'guest')).toBe(0);
  });
  it('never sit with an account that did not agree to be seen by them', () => {
    expect(roomFor([seat('a', 1), open('b', 2)], new Set(), 60, 40, 'guest')).toBe(2);
    expect(roomFor([guest(1, 1)], new Set())).toBe(2);
    expect(roomFor([guest(1, 1), open('b', 1)], new Set(), 60, 40, 'open')).toBe(1);
    // Who agreed joins the guests and the others who agreed, however many who did not sit elsewhere.
    expect(roomFor([seat('a', 1), seat('b', 1), seat('c', 1), guest(1, 2)], new Set(), 60, 40, 'open')).toBe(2); expect(roomFor([seat('a', 1), seat('b', 1)], new Set(), 60, 40, 'open')).toBe(1);
    // Not asked yet: not among those who agreed, however many, so that the guests who come meanwhile find them.
    const many = [open('a', 1), open('b', 1), open('c', 1)], one = roomFor(many, new Set()); expect(one).toBe(2);
    expect(roomFor([...many, seat('d', one)], new Set(), 60, 40, 'guest')).toBe(1); expect(roomFor([...many, guest(1, 1)], new Set(), 60, 40, 'open')).toBe(1);
    expect(roomFor(many, new Set(), 60, 1)).toBe(1);
  });
  it('show their seat with a key, and ask for a look by a name', () => {
    const s = 'AbCdEfGh01234_-x', k = 'k'.repeat(32);
    expect(guestLine(`${s}.${k}`)).toEqual({ seat: s, key: k, name: '' });
    expect(guestLine(`${s}.${k}.@anna`)).toEqual({ seat: s, key: k, name: 'anna' });
    for (const x of [s, `${s}.`, `${s}.${k}x`, `${s}.${k}.anna`, `${s}.${k}.@a'b`, null, {}]) expect(guestLine(x)).toBeNull();
  });
});
