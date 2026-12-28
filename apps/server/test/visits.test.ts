// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { bandOf, deviceOf, nameOf, sourceOf, tagOf } from '../src/visits.js';
import { countryOf } from '../src/zones.js';

describe('what is kept of a visit', () => {
  it('names the site somebody came from, never its page', () => {
    expect(sourceOf({ r: 'www.google.de' })).toBe('Google');
    expect(sourceOf({ r: 'out.reddit.com' })).toBe('Reddit');
    expect(sourceOf({ r: 't.co' })).toBe('X');
    expect(sourceOf({ r: 'www.example.org' })).toBe('example.org');
    expect(sourceOf({ r: 'notgoogle.evil.com' })).toBe('notgoogle.evil.com');
    for (const r of ['example.org/secret', 'a b', '<b>', "x'--", '10.0.0.0', '10.0.0.1', 'localhost', 'a.b.7']) expect(sourceOf({ r })).toBe('Direct');
  });
  it('takes the name in the link first, and our own sites for no source', () => {
    expect(sourceOf({ r: 'www.google.com', s: 'Newsletter' })).toBe('newsletter');
    for (const r of ['gatecape.com', 'www.gatecape.app', 'capetown-app.site']) expect(sourceOf({ r })).toBe('Direct');
    expect(sourceOf({ a: true })).toBe('Installed app');
    expect(tagOf(`somebody${'@'}example.org`)).toBe('');
    expect(tagOf('Анна')).toBe('');
  });
  it('cuts people and listings out of addresses', () => {
    for (const n of ['/profiles/anna', '/market/abcdefghjk', '/games/anna/', '/a?b=c', '/Anna', 'http://x', '@anna', '', undefined]) expect(nameOf('page', n)).toBe('other');
    expect(nameOf('page', '/games/mines/')).toBe('/games/mines/');
    expect(nameOf('page', '/games/mines')).toBe('/games/mines/');
    expect(nameOf('play', 'g:mines')).toBe('g:mines');
    for (const n of ['x:mines', 'g:anna', '']) expect(nameOf('open', n)).toBe('other');
    expect(nameOf('login', 'anything')).toBe('');
  });
  it('says no more than the folder once somebody is signed in', () => {
    expect(nameOf('page', '/apps/games/mines/', true)).toBe('/apps/');
    expect(nameOf('page', '/tools/ssh/', true)).toBe('/tools/');
    expect(nameOf('page', '@app', true)).toBe('@app');
  });
  it('keeps the length in bands', () => { expect([0, 9_999, 10_000, 59_999, 299_999, 1_799_999, 9e9].map(bandOf)).toEqual([0, 0, 1, 1, 2, 3, 4]); });
  it('knows the kind of device, and leaves robots out', () => {
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605')).toBe('iPhone');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 16; Pixel) Chrome/140 Mobile Safari/537')).toBe('Android phone');
    for (const ua of ['', undefined, 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'curl/8', 'Mozilla/5.0 (X11; Linux) HeadlessChrome/140']) expect(deviceOf(ua)).toBe('');
  });
  it('reads the country from the time zone, by old names too', () => {
    expect([countryOf('Europe/Berlin'), countryOf('Europe/Kiev'), countryOf('Europe/Kyiv'), countryOf('Asia/Calcutta'), countryOf('UTC'), countryOf(5)]).toEqual(['DE', 'UA', 'UA', 'IN', '', '']);
  });
});
