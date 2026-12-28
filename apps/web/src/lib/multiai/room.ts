// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { newId, tidy, SAY_MAX, type Agent, type Msg, type Room, type Topic } from './model';
import { NOTES, clean, isPass } from './prompts';
import type { Reply } from './vendors';

/**
 * The talk itself. Two ways: `pass`, where everybody speaks once and then the chat waits for the person, and `flow`,
 * where the AIs go on talking to each other until the person stops them or they have nothing left to say. One speaks at
 * a time, and each is given everything that was said before it. Knows no window, no storage and no company: `Host` is
 * the window (ui/MultiAi.tsx), or a test.
 */
export interface Host {
  topic(): Topic;
  room(): Room;
  /** Those who sit in the chat now, in their order. */
  seated(): Agent[];
  /** Puts what was said into the topic and keeps it. */
  add(m: Msg): Promise<void>;
  drop(id: string): Promise<void>;
  /** Asks the AI. `on` gets its words as they come. Throws an error whose message can be shown. */
  ask(a: Agent, note: string, on: (text: string) => void): Promise<Reply>;
  /** Who is speaking now, and what is there of it; null: nobody. */
  typing(a: Agent | null, text: string): void;
  sleep(ms: number): Promise<void>;
  stop: AbortSignal;
}
/** A turn shorter than this adds little: as many in a row as there are AIs end a free talk. */
export const SHORT = 260;
/** Between two turns, so that Stop lands and nobody is asked in a rush. */
const BREATH = 400;

const say = (role: Msg['role'], who: string, text: string, a?: Agent, ms?: number): Msg => ({
  id: newId(), role, who, text: tidy(text).slice(0, SAY_MAX), at: Date.now(), ...(a ? { agent: a.id, provider: a.provider, ...(a.model ? { model: a.model } : {}), colour: a.colour } : {}), ...(ms !== undefined ? { ms } : {}),
});
export const humanSays = (name: string, text: string): Msg => say('human', name.trim() || 'You', text);
const note = (h: Host, text: string) => h.add(say('note', 'Chat', text));

type Turn = { kind: 'turn' | 'pass' | 'error' | 'stopped'; /** How much was written, before anything around the answer was taken away. */ wrote: number };
async function speak(h: Host, a: Agent, why: string): Promise<Turn> {
  const began = Date.now(); let sofar = '';
  h.typing(a, '');
  try {
    const r = await h.ask(a, why, (t) => { sofar = t; h.typing(a, t); });
    if (isPass(r.text)) { await h.add(say('note', a.name, `${a.name} has nothing further to add.`, a)); return { kind: 'pass', wrote: 0 }; }
    const text = clean(r.text, a.name);
    if (!text) throw new Error(`${a.name} sent an empty answer.`);
    const links = r.sources.map((s) => `[${s.title.replace(/[[\]\\]/g, ' ').trim() || 'Source'}](${s.url.replace(/[()\s]/g, encodeURIComponent)})`).join(' \u00b7 ');
    await h.add(say('turn', a.name, links ? `${text}\n\nSources: ${links}` : text, a, Date.now() - began));
    return { kind: 'turn', wrote: r.text.trim().length };
  } catch (e) {
    if (h.stop.aborted) {
      // What was already written is paid for, so it is kept.
      const text = clean(sofar, a.name);
      if (text && !isPass(sofar)) await h.add(say('turn', a.name, `${text} [\u2026]`, a, Date.now() - began));
      return { kind: 'stopped', wrote: 0 };
    }
    // One that fails does not stop the others. They are told that it could not answer, and the person can ask it again.
    await h.add(say('error', a.name, (e as Error)?.message || 'This did not work.', a, Date.now() - began));
    return { kind: 'error', wrote: 0 };
  } finally { h.typing(null, ''); }
}
const humanLast = (t: Topic) => { const m = [...t.msgs].reverse().find((x) => x.role !== 'note'); return m?.role === 'human'; };

export type Why = 'direct' | 'nudge' | undefined;
/** One pass: each of `who` speaks once, in order. `instead`: a failed turn that this one takes the place of. */
export async function pass(h: Host, who: Agent[], why?: Why, instead?: string): Promise<void> {
  if (instead) await h.drop(instead);
  for (const a of who) {
    if (h.stop.aborted) return;
    const t = h.topic();
    await speak(h, a, why === 'direct' ? NOTES.direct : !t.msgs.some((m) => m.role === 'turn') ? NOTES.opening : why === 'nudge' ? NOTES.nudge : humanLast(t) ? '' : NOTES.following);
  }
}
/** Whoever comes after the one who spoke last, so that nobody rules the talk. */
export function nextSpeaker(t: Topic, seated: Agent[]): Agent {
  const last = [...t.msgs].reverse().find((m) => m.agent), at = last ? seated.findIndex((a) => a.id === last.agent) : -1;
  return seated[(at + 1) % seated.length];
}
/** The AIs talk on their own. What the person says meanwhile lands in the topic, and the next one answers it. */
export async function flow(h: Host): Promise<void> {
  let taken = 0, errors = 0, passes = 0, short = 0;
  const heard = () => h.topic().msgs.reduce((n, m) => n + (m.role === 'human' ? 1 : 0), 0);
  let answered = humanLast(h.topic()) ? heard() - 1 : heard();
  for (;;) {
    if (h.stop.aborted) return;
    const seated = h.seated(), { cap, stop } = h.room();
    if (!seated.length) return note(h, 'Nobody sits in this chat. Add an AI in its settings.');
    if (cap > 0 && taken >= cap) return note(h, `Paused after ${taken} ${taken === 1 ? 'turn' : 'turns'}. Press Go on to let them carry on.`);
    const now = heard(), first = !h.topic().msgs.some((m) => m.role === 'turn'), why = now > answered ? NOTES.interject : first ? NOTES.opening : NOTES.flow;
    if (now > answered) { passes = 0; short = 0; }
    answered = now;
    const r = await speak(h, nextSpeaker(h.topic(), seated), why);
    taken++;
    if (r.kind === 'stopped') return;
    passes = r.kind === 'pass' ? passes + 1 : 0;
    errors = r.kind === 'error' ? errors + 1 : 0;
    short = r.kind === 'turn' && r.wrote < SHORT ? short + 1 : 0;
    // Said during that turn: they are not done yet, whatever they think.
    if (heard() > answered) { await h.sleep(BREATH); continue; }
    if (passes >= seated.length) return note(h, 'Everyone has said their piece. Say something to start them up again.');
    if (errors >= seated.length) return note(h, 'Stopped: every AI failed in a row. Look at the errors above, then press Go on.');
    if (stop && short >= Math.max(2, seated.length)) return note(h, 'The last turns added little new, so the talk has ended. Say something to take it somewhere else, or switch this off in the settings of the chat.');
    await h.sleep(BREATH);
  }
}
