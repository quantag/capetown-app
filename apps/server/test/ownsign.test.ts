// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { callerNet } from '../src/caller.js';
import { share } from '../src/newcomer.js';
import { ownName } from '../src/ownsign.js';

describe('the name of an account made here', () => {
  it('is kept as typed, in any script', () => {
    for (const n of ['Anna', 'Анна Котова', '李小龍', "Seán O'Neil", 'Zoë 2', '😀 Max']) expect(ownName(n)).toBe(n);
  });
  it('loses what nobody sees', () => {
    expect(ownName('  An\u200bna \u202e  Lee\n')).toBe('Anna Lee');
    expect(ownName('A'.repeat(40))).toBe('A'.repeat(40));
  });
  it('is no empty line, address, pile of marks or overlong text', () => {
    for (const n of ['', '   ', '\u200b\u200d', '...', '😀', ['a', 'b.com'].join('@'), 'A'.repeat(41), 'Z\u0300\u0301\u0302\u0303algo']) expect(ownName(n), n).toBeNull();
  });
  it('cannot pass for the service', () => {
    for (const n of ['GateCape', 'gate cape team', 'G.a.t.e C.a.p.e', 'GаtеСаре', 'ＧａｔｅＣａｐｅ', 'Gat3Cape'.replace('3', 'é'), 'g4tecape', 'CapeTown', 'Support', 'The Admin', 'ѕuрроrt', 'Admin.']) expect(ownName(n), n).toBeNull();
  });
});

describe('counting per network', () => {
  it('joins the many addresses of one IPv6 line, and leaves IPv4 alone', () => {
    const a = callerNet('2001:db8:1:2::1');
    expect(a).not.toBeNull();
    expect(callerNet('2001:db8:1:ffff:1:2:3:4')).toBe(a);
    expect(callerNet('2001:db8:2::1')).not.toBe(a);
    expect(callerNet('198.51.100.1')).toBeNull();
  });
  it('gives a new account a quarter, and never nothing', () => {
    expect([share(true, 100), share(true, 1), share(false, 100), share(undefined, 8)]).toEqual([25, 1, 100, 8]);
  });
});
