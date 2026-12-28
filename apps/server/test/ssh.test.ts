// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { OwnAddresses, barred, publicAddress, sshHello, type Answer } from '../src/ssh.js';

describe('where the SSH line may lead', () => {
  it('takes public addresses', () => {
    for (const a of ['8.8.8.8', '100.63.0.1', '172.15.0.1', '172.32.0.1', '2001:4860:4860::8888', '2606:4700::1111']) expect(publicAddress(a), a).toBe(true);
  });
  it('refuses everything inside', () => {
    for (const a of ['127.0.0.1', '0.0.0.0', '10.1.2.3', '172.17.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '255.255.255.255',
      '::', '::1', 'fe80::1', 'fe80::1%eth0', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:0:1::1', '2001:db8::1', 'localhost', '']) expect(publicAddress(a), a).toBe(false);
  });
});

describe('the greeting of an SSH server', () => {
  const is = (t: string) => sshHello(Buffer.from(t, 'latin1'));
  it('is recognised, also after other lines', () => {
    expect(is('SSH-2.0-OpenSSH_9.6\r\n')).toBe('yes');
    expect(is('Welcome\r\nSSH-2.0-x')).toBe('yes');
  });
  it('is waited for', () => { for (const t of ['', 'SS', 'Welcome', 'Welcome\n', 'Welcome\nSSH']) expect(is(t), t).toBe('more'); });
  it('is not taken from the middle of a line, and not waited for without end', () => {
    expect(is('220 mail SSH-2.0\r\n')).toBe('more');
    expect(is('x'.repeat(9000))).toBe('no');
    expect(is('x\n'.repeat(5000))).toBe('no');
  });
});

describe("this server's own addresses", () => {
  const yes = (...found: string[]): Answer => ({ found, sure: true }), silent = (...found: string[]): Answer => ({ found, sure: false });
  it('are only ever added: an hour with no answer forgets nothing', async () => {
    let now: Record<string, Answer> = { a: yes('198.51.100.1', '2001:db8::1'), b: yes('198.51.100.2') };
    const own = new OwnAddresses(['a', 'b'], ['198.51.100.9', '2001:DB8:0::9'], async (n) => now[n]);
    await own.look();
    now = { a: silent('198.51.100.1'), b: silent() };
    await own.look();
    now = { a: yes('198.51.100.3'), b: yes() };
    await own.look();
    expect([...own.known!].sort()).toEqual(['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.9', '2001:db8::1', '2001:db8::9']);
  });
  it('are not known before every name has had an answer once', async () => {
    const now: Record<string, Answer> = { a: yes('198.51.100.1'), b: silent('198.51.100.2') };
    const own = new OwnAddresses(['a', 'b'], ['198.51.100.9'], async (n) => now[n]);
    expect(own.known).toBe(null);
    await own.look();
    expect(own.known).toBe(null);
    expect(own.missing).toEqual(['b']);
    now.b = yes(); // the name has no address: that is an answer
    await own.look();
    expect([...own.known!].sort()).toEqual(['198.51.100.1', '198.51.100.2', '198.51.100.9']);
  });
  it('are not known when nothing at all was found', async () => {
    const own = new OwnAddresses(['a'], [], async () => yes());
    await own.look();
    expect(own.known).toBe(null);
  });
});

describe('who may connect where', () => {
  const own = new Set(['8.8.8.8']);
  it("keeps this server's own addresses to admins, and says so", () => {
    expect(barred(['8.8.8.8'], false, own)).toBe('own');
    expect(barred(['100.63.0.1', '8.8.8.8'], false, own)).toBe('own');
    expect(barred(['8.8.8.8'], true, own)).toBe(null);
    // Its SSH port is open to everybody; that opens nothing that is not public, and nothing before the addresses are known.
    expect(barred(['8.8.8.8'], false, own, true)).toBe(null);
    expect(barred(['8.8.8.8', '10.0.0.1'], false, own, true)).toBe('private');
    expect(barred(['8.8.8.8'], false, null, true)).toBe('not-yet');
    expect(barred(['100.63.0.1'], false, own)).toBe(null);
  });
  it('lets only admins through while its own addresses are not known', () => {
    expect(barred(['100.63.0.1'], false, null)).toBe('not-yet');
    expect(barred(['100.63.0.1'], true, null)).toBe(null);
  });
  it('lets nobody inside, admins neither', () => {
    for (const admin of [true, false]) for (const o of [own, null]) expect(barred(['8.8.8.8', '10.0.0.1'], admin, o)).toBe('private');
  });
});
