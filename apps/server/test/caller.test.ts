// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { callerAddress } from '../src/caller.js';

describe('the address that limits are counted for', () => {
  it('is the network with IPv6, in whatever way it is written', () => {
    for (const ip of ['2a01:4f8:1:2::1', '2a01:4f8:1:2:ffff:ffff:ffff:ffff', '2A01:04F8:0001:0002:0:0:0:1', '2a01:4f8:1:2::%eth0']) expect(callerAddress(ip)).toBe('2a01:4f8:1:2::/64');
    expect(callerAddress('2a01:4f8:1:3::1')).toBe('2a01:4f8:1:3::/64');
    expect(callerAddress('2a01::1')).toBe('2a01:0:0:0::/64');
    expect(callerAddress('::1')).toBe('0:0:0:0::/64');
  });
  it('stays the address with IPv4', () => {
    for (const ip of ['198.51.100.1', '::ffff:198.51.100.1', '::ffff:c633:6401']) expect(callerAddress(ip)).toBe('198.51.100.1');
    expect(callerAddress('not an address')).toBe('not an address');
  });
});
