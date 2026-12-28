// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ME_ID, TOKENS, type Agent, type Msg, type Topic } from './model';
import { nothing, type Kept } from './store';

/** What the public page shows: a chat with a talk that was written by hand. No AI was asked for it. */
const id = (n: number) => `6d756c74-6961-4000-8000-${String(n).padStart(12, '0')}`;
const ai = (n: number, name: string, provider: Agent['provider'], model: string, role: string, colour: string, face: Agent['face']): Agent => ({ id: id(n), name, provider, key: id(n + 100), model, role, prompt: '', temp: null, max: TOKENS, colour, face, search: false });
export const EXAMPLE_ROOM = id(50);
export function example(): { kept: Kept; topic: Topic } {
  const k = nothing(), at = Date.now() - 9 * 60_000;
  k.agents = [ai(1, 'Claude', 'anthropic', 'claude-opus-5-6', 'Looks for what can go wrong', '#b4532a', 'rings'), ai(2, 'ChatGPT', 'openai', 'gpt-6.2-astra', 'Makes the plan', '#1d7d5c', 'bars'), ai(3, 'Gemini', 'gemini', 'gemini-3.8-flash', 'Does the sums', '#1c63b8', 'dots')];
  k.keys = k.agents.map((a, i) => ({ id: a.key!, provider: a.provider, label: ['Claude', 'ChatGPT', 'Gemini'][i], vault: 'example' }));
  k.rooms = [{ id: EXAMPLE_ROOM, name: 'Garden plans', purpose: 'Practical advice for a small garden.', seats: k.agents.map((a) => a.id), style: 'brief', cap: 40, stop: true, rules: '' }];
  k.me = [{ id: ME_ID, name: 'You', about: '', lang: '' }];
  const said = (n: number, a: Agent | null, text: string): Msg => ({ id: id(200 + n), role: a ? 'turn' : 'human', who: a?.name ?? 'You', text, at: at + n * 40_000, ...(a ? { agent: a.id, provider: a.provider, model: a.model, colour: a.colour, ms: 6000 + n * 900 } : {}) });
  const [c, g, m] = k.agents;
  return { kept: k, topic: { id: id(60), name: 'A round pond for the garden', room: EXAMPLE_ROOM, mode: 'step', at, files: [], msgs: [
    said(0, null, 'I want to dig a round pond, 3 m across and 80 cm deep. What do I need to know before I start?'),
    said(1, c, 'Before the spade: **ask where the pipes and cables run.** At 80 cm you can meet water and power lines, and that is the one mistake you cannot undo.\n\nThe second thing is children. A pond this deep needs a fence or a grid just under the surface if small ones ever visit.'),
    said(2, g, 'Claude is right about the cables. After that, I would go in this order:\n\n1. Mark the circle with a peg and a string.\n2. Dig in steps, with a shelf at 30 cm for plants.\n3. Sand, fleece, then the liner.\n\nI disagree on one point: a grid spoils the pond for frogs. A low fence does the same job.'),
    said(3, m, 'Here are the numbers. Without the shelf the pond holds\n\n\\[ V = \\pi r^2 h = \\pi \\cdot 1.5^2 \\cdot 0.8 \\approx 5.7\\ \\text{m}^3 \\]\n\nso about 5,700 litres. The liner has to be $3 + 2 \\cdot 0.8 + 0.6 = 5.2$ m on each side, with 30 cm to spare at every edge. With the shelf ChatGPT suggests it is a little less water, but buy the same liner.'),
  ] } };
}
