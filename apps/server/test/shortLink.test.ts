// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The short address for profile links is shown only while it answers as it must.
import { describe, expect, it, vi } from 'vitest';

const load = async (host: string) => {
  vi.resetModules();
  process.env.SHORT_LINK_HOST = host; process.env.SHORT_LINK_TO = 'https://gatecape.app';
  return (await import('../src/shortLink.js')).shortLinkWorks;
};
const answer = (status: number, location?: string) => (async () => new Response(null, { status, headers: location ? { location } : {} })) as unknown as typeof fetch;
const settle = () => new Promise((r) => setTimeout(r, 10));

describe('short link', () => {
  it('is off with no address, and nothing is asked', async () => {
    const works = await load('');
    const f = vi.fn(answer(302, 'https://gatecape.app/@gatecape_probe'));
    expect(works(f as unknown as typeof fetch, 1e6)).toBe(false);
    await settle();
    expect(f).not.toHaveBeenCalled();
  });
  it('is on once the address sent the made-up name to the messenger', async () => {
    const works = await load('gcape.me');
    const f = vi.fn(answer(302, 'https://gatecape.app/@gatecape_probe'));
    expect(works(f as unknown as typeof fetch, 1e6)).toBe(false); // never waits
    await settle();
    expect(String(f.mock.calls[0]![0])).toBe('https://gcape.me/gatecape_probe');
    expect((f.mock.calls[0]![1] as RequestInit).redirect).toBe('manual');
    expect(works(f as unknown as typeof fetch, 1e6 + 1000)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1); // not asked again within ten minutes
  });
  it('stays off for any other answer: another place, a page, an error', async () => {
    for (const f of [answer(302, 'https://example.org/@gatecape_probe'), answer(301, 'https://gatecape.app/@gatecape_probe'), answer(200), (async () => { throw new Error('certificate'); }) as unknown as typeof fetch]) {
      const works = await load('gcape.me');
      works(f, 1e6); await settle();
      expect(works(f, 1e6 + 1000)).toBe(false);
    }
  });
  it('goes off again when the address stops answering', async () => {
    const works = await load('gcape.me');
    works(answer(302, 'https://gatecape.app/@gatecape_probe'), 1e6); await settle();
    expect(works(answer(500), 1e6 + 11 * 60_000)).toBe(true); // the answer of a moment ago
    await settle();
    expect(works(answer(500), 1e6 + 12 * 60_000)).toBe(false);
  });
});
