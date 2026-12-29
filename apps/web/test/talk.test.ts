// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { ASKS_AN_HOUR, LINE_MAX, Talks, clean, readWire, type TalkState } from '../src/lib/city/talk';
import { guestName, shownName } from '../src/lib/city/people';

type Post = { from: string; to: string; raw: Uint8Array };
/** People in one room; `post` holds what is on its way. */
function room(names: string[]) {
  const post: Post[] = [], seen: Post[] = [], who = new Map<string, { t: Talks; s: TalkState; near: boolean; open: boolean; clock: number }>();
  for (const n of names) {
    const me = { near: true, open: true, clock: 1_000_000 } as { t: Talks; s: TalkState; near: boolean; open: boolean; clock: number };
    me.t = new Talks({ me: () => n, send: (to, raw) => { const p = { from: n, to, raw }; post.push(p); seen.push(p); }, near: () => me.near, open: () => me.open, changed: (s) => { me.s = s; }, now: () => me.clock });
    me.s = me.t.get(); who.set(n, me);
  }
  const flow = async () => { for (let i = 0; i < 12; i++) { while (post.length) { const p = post.shift()!; who.get(p.to)?.t.hear(p.from, `Guest-0000${p.from}`, p.raw); } await new Promise((r) => setTimeout(r, 4)); } };
  return { who: (n: string) => who.get(n)!, flow, seen, post };
}
const together = async () => { const r = room(['1', '2', '3']); await r.who('1').t.ask('2', 'Guest-00002'); await r.flow(); await r.who('2').t.answer(true); await r.flow(); return r; };

describe('a talk in the village', () => {
  it('begins when the other agrees, carries lines both ways, and is gone when one ends it', async () => {
    const r = await together(), a = r.who('1'), b = r.who('2');
    expect(a.s.talk?.id).toBe('2'); expect(b.s.talk?.name).toBe('Guest-00001');
    a.t.say('hello <b>there</b>'); a.t.say('second'); b.t.say('hi'); await r.flow();
    expect(b.s.talk!.lines.filter((l) => !l.mine).map((l) => l.text)).toEqual(['hello <b>there</b>', 'second']);
    expect(a.s.talk!.lines.at(-1)).toMatchObject({ mine: false, text: 'hi' });
    for (const p of r.seen) expect(new TextDecoder().decode(p.raw)).not.toMatch(/hello|second/);
    a.t.end(); await r.flow(); expect(a.s.talk).toBeNull(); expect(b.s.talk?.over).toBe('ended'); expect(b.t.say('still there?')).toBe(false);
    b.t.end(); expect(b.s.talk).toBeNull();
  });
  it('drops a line that comes twice, one that was changed, and one of somebody else', async () => {
    const r = await together(), a = r.who('1'), b = r.who('2');
    a.t.say('once'); await r.flow(); const sent = r.seen.at(-1)!;
    b.t.hear('1', '', sent.raw); await r.flow(); expect(b.s.talk!.lines).toHaveLength(1);
    const m = JSON.parse(new TextDecoder().decode(sent.raw)), raw = (o: object) => new TextEncoder().encode(JSON.stringify(o));
    b.t.hear('1', '', raw({ ...m, n: 2 })); b.t.hear('3', '', raw({ ...m, n: 3 })); b.t.hear('1', '', raw({ ...m, n: 3, c: `AAAA${m.c.slice(4)}` })); await r.flow();
    expect(b.s.talk!.lines).toHaveLength(1);
    a.t.say('and on'); await r.flow(); expect(b.s.talk!.lines.at(-1)!.text).toBe('and on');
  });
  it('is not silenced by packets of somebody else', async () => {
    const r = await together(), a = r.who('1'), b = r.who('2'); a.t.say('one'); await r.flow(); const m = JSON.parse(new TextDecoder().decode(r.seen.at(-1)!.raw));
    for (let i = 0; i < 40; i++) b.t.hear('3', '', new TextEncoder().encode(JSON.stringify({ ...m, n: 10 + i }))); a.t.say('two'); await r.flow();
    expect(b.s.talk!.lines.map((l) => l.text)).toEqual(['one', 'two']);
  });
  it('shows an ask only from somebody near, while one is free, and the asker sees the same each time', async () => {
    for (const how of ['near', 'open'] as const) {
      const r = room(['1', '2']); r.who('2')[how] = false; await r.who('1').t.ask('2', ''); await r.flow();
      expect(r.who('2').s.ask).toBeNull(); expect(r.who('1').s.asked).toEqual({ id: '2', name: '' }); expect(r.seen).toHaveLength(1); r.who('1').t.close();
    }
    // No is not told either.
    const r = room(['1', '2']); await r.who('1').t.ask('2', ''); await r.flow(); await r.who('2').t.answer(false); await r.flow();
    expect(r.who('1').s.asked).toEqual({ id: '2', name: '' }); expect(r.seen).toHaveLength(1); r.who('1').t.close();
  });
  it(`shows one ask at a time and ${ASKS_AN_HOUR} in an hour from all together`, async () => {
    const r = room(['1', '2', '3']), b = r.who('2');
    await r.who('1').t.ask('2', ''); await r.who('3').t.ask('2', ''); await r.flow(); expect(b.s.ask?.id).toBe('1');
    await b.t.answer(false); r.who('1').t.close(); r.who('3').t.close(); await r.flow();
    for (let i = 1; i < ASKS_AN_HOUR; i++) { const who = r.who(i % 2 ? '3' : '1'); await who.t.ask('2', ''); await r.flow(); expect(b.s.ask).not.toBeNull(); await b.t.answer(false); who.t.close(); await r.flow(); }
    await r.who('1').t.ask('2', ''); await r.flow(); expect(b.s.ask).toBeNull(); r.who('1').t.close(); await r.flow();
    b.clock += 3_600_001; await r.who('1').t.ask('2', ''); await r.flow(); expect(b.s.ask?.id).toBe('1'); r.who('1').t.close(); await r.flow(); expect(b.s.ask).toBeNull();
  });
  it('begins at once when both ask each other', async () => {
    const r = room(['1', '2']); await Promise.all([r.who('1').t.ask('2', 'x'), r.who('2').t.ask('1', 'y')]); await r.flow();
    expect([r.who('1').s.talk?.id, r.who('2').s.talk?.id]).toEqual(['2', '1']);
    r.who('1').t.say('a'); r.who('2').t.say('b'); await r.flow(); expect(r.who('1').s.talk!.lines.map((l) => l.text).sort()).toEqual(['a', 'b']); expect(r.who('2').s.talk!.lines).toHaveLength(2);
  });
  it('does not hear somebody blocked, and ends with whoever leaves', async () => {
    const r = await together(); r.who('2').t.block('1'); await r.flow(); expect(r.who('2').s.talk).toBeNull(); expect(r.who('1').s.talk?.over).toBe('ended'); r.who('1').t.end();
    await r.who('1').t.ask('2', ''); await r.flow(); expect(r.who('2').s.ask).toBeNull(); r.who('1').t.close();
    const s = await together(); s.who('1').t.gone('2'); expect(s.who('1').s.talk?.over).toBe('left');
  });
  it('takes text alone, at most so long, without signs that turn or hide it', () => {
    expect(clean(' a\u202eb\u0000c\u200bd\r\ne ')).toBe('abcd\ne'); expect(clean('привет 👍🏽')).toBe('привет 👍🏽');
    const junk = (x: unknown) => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x)), i = 'A'.repeat(16);
    for (const x of ['', 'nothing here', '[1,2,3,4,5]', { t: 'ask', i }, { t: 'ask', i, k: 'x' }, { t: 'm', i, n: 0, c: 'AAAA' }, { t: 'm', i, n: 1.5, c: 'AAAA' }, { t: 'bye', i: 'short' }, { t: 'm', i, n: 1, c: 'A'.repeat(4000) }]) expect(readWire(junk(x))).toBeNull();
    expect(readWire(junk({ t: 'bye', i, extra: 1 }))).toEqual({ t: 'bye', i }); expect(LINE_MAX).toBe(500);
  });
  it('believes a guest\'s name only in its one form', () => {
    expect(guestName('Guest-02382')).toBe('Guest-02382'); for (const n of ['@anna', 'Guest-1', 'Guest-123456', 'guest-12345', undefined]) expect(guestName(n)).toBe('Guest');
    expect(shownName('Guest-02382')).toBe('');
  });
});
