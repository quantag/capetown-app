// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { claimHash, deviceText, linkId, linkProof, linkText, newSecret, readCode } from '../src/lib/qrLink';

const ID = '0b0c3f0e-0000-4000-8000-000000000001';
describe('QR codes for adding a device', () => {
  it('reads back what it writes', () => {
    const s = newSecret();
    expect(readCode(linkText(s, "Chrome on Windows"))).toEqual({ kind: 'link', secret: s, name: 'Chrome on Windows' });
    const key = new Uint8Array(32).fill(251);
    expect(readCode(deviceText(ID, key, '012345'))).toMatchObject({ kind: 'device', id: ID, code: '012345' });
  });
  it('refuses everything else', () => {
    for (const t of ['', 'https://capetown-app.site/', 'capetown-safety:12345', 'capetown-link:1:short:x', 'capetown-link:2:' + 'A'.repeat(43) + ':x']) expect(readCode(t)).toBeNull();
    expect(readCode(`capetown-link:1:${'A'.repeat(43)}:%E0%A4%A`)).toMatchObject({ name: '' });
    expect(readCode(`capetown-link:1:${'A'.repeat(43)}:${encodeURIComponent('a\u202e<b>')}`)).toMatchObject({ name: 'ab' });
  });
  it('the proof changes with the key, the device, the account and the secret', async () => {
    const s = newSecret(), k = new Uint8Array(32).fill(1), k2 = new Uint8Array(32).fill(2);
    const all = await Promise.all([linkProof(s, 'u', 'd', k), linkProof(s, 'u', 'd', k2), linkProof(s, 'u', 'e', k), linkProof(s, 'v', 'd', k), linkProof(newSecret(), 'u', 'd', k)]);
    expect(new Set(all).size).toBe(5);
    expect(await linkProof(s, 'u', 'd', k)).toBe(all[0]);
  });
  it('hashes have the length the server takes', async () => {
    expect(await linkId(newSecret())).toHaveLength(43);
    expect(await claimHash(newSecret())).toHaveLength(43);
  });
});
