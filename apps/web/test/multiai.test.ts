// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// MultiAI without a browser: who speaks when, what the AIs are told, how each company is asked and what happens when
// a model refuses a setting, what is taken from another device, and how an answer is drawn.
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { baseOf, modelLike, newId, readAgent, readKey, readRoom, readTopic, siteOf, topicName, type Agent, type Msg, type Room, type Topic } from '../src/lib/multiai/model';
import { clean, defaultRules, isPass, question, rulesOf, transcript } from '../src/lib/multiai/prompts';
import { flow, humanSays, nextSpeaker, pass, type Host } from '../src/lib/multiai/room';
import { ANSWER_MAX, complete, forgetRefused, models, VendorError, type Http, type Sent, type Who } from '../src/lib/multiai/vendors';
import { asJson, asMarkdown } from '../src/lib/multiai/export';
import { MultiAiText } from '../src/ui/MultiAiText';

// tsx makes React.createElement of the drawn parts.
(globalThis as { React?: unknown }).React = React;
let n = 0;
const ok = (what: string, v: unknown) => { n++; assert.ok(v, what); };
const ai = (name: string, x: Partial<Agent> = {}): Agent => ({ id: newId(), name, provider: 'anthropic', model: 'm-1', role: '', prompt: '', temp: null, max: 1000, colour: '#112233', face: 'dots', search: false, ...x });
const enc = new TextEncoder();
/** An answer in pieces that are cut at odd places, as a network does. */
async function* cut(s: string, size = 7) { const b = enc.encode(s); for (let i = 0; i < b.length; i += size) yield b.slice(i, i + size); }
const sse = (...e: unknown[]) => e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('');
const play = (answers: ((a: Sent, body: any) => [number, string])[]): { http: Http; seen: { a: Sent; body: any }[] } => {
  const seen: { a: Sent; body: any }[] = [];
  return { seen, http: async (a) => { const body = a.body ? JSON.parse(a.body) : null; seen.push({ a, body }); const f = answers[Math.min(seen.length, answers.length) - 1]; const [status, text] = f(a, body); return { status, body: cut(text) }; } };
};

// ---------- who speaks when ----------
{
  const [A, B, C] = [ai('Ann'), ai('Bob'), ai('Cyd')];
  const make = (say: (a: Agent, why: string, t: Topic, i: number) => string | Error, r: Partial<Room> = {}) => {
    const t: Topic = { id: newId(), name: 't', at: 1, room: newId(), mode: 'step', msgs: [humanSays('Kim', 'Hello')], files: [] }, ctl = new AbortController(), asked: { who: string; why: string }[] = [];
    const room: Room = { id: t.room, name: 'r', purpose: '', seats: [A.id, B.id, C.id], style: 'normal', cap: 40, stop: true, rules: '', ...r };
    const h: Host = { stop: ctl.signal, topic: () => t, room: () => room, seated: () => [A, B, C], add: async (m) => { t.msgs.push(m); }, drop: async (id) => { t.msgs = t.msgs.filter((m) => m.id !== id); }, typing: () => {}, sleep: async () => {},
      ask: async (a, why, on) => { asked.push({ who: a.name, why }); const x = say(a, why, t, asked.length); if (x instanceof Error) throw x; on(x); ctl.signal.throwIfAborted(); return { text: x, sources: [] }; } };
    return { t, h, asked, ctl, room };
  };
  const LONG = 'word '.repeat(80);
  let x = make((a) => `${a.name} speaks`);
  await pass(x.h, [A, B, C]);
  ok('one pass: each once, in order', x.asked.map((y) => y.who).join() === 'Ann,Bob,Cyd' && x.t.msgs.length === 4);
  ok('the first opens, the others follow', /speaking first/.test(x.asked[0].why) && /already spoken/.test(x.asked[1].why));
  await pass(x.h, [B], 'direct'); ok('one asked alone is told so', /asked you specifically/.test(x.asked[3].why));
  await pass(x.h, [A], 'nudge'); ok('going on without a word', /strongest open disagreement/.test(x.asked[4].why));

  x = make((a) => (a === B ? new Error('no credit') : 'fine'));
  await pass(x.h, [A, B, C]);
  const bad = x.t.msgs.find((m) => m.role === 'error')!;
  ok('one that fails does not stop the others', bad.text === 'no credit' && x.t.msgs.filter((m) => m.role === 'turn').length === 2);
  await pass(x.h, [C], 'direct', bad.id); ok('asking again takes the place of the failure', !x.t.msgs.some((m) => m.role === 'error'));

  x = make((_a, _w, _t, i) => (i <= 4 ? LONG : '**Nothing further.**'));
  await flow(x.h);
  ok('a free talk goes round and ends when all pass', x.asked.map((y) => y.who).join() === 'Ann,Bob,Cyd,Ann,Bob,Cyd,Ann' && /said their piece/.test(x.t.msgs.at(-1)!.text));
  x = make(() => 'I agree.'); await flow(x.h); ok('it ends when little new is said', x.asked.length === 3 && /added little new/.test(x.t.msgs.at(-1)!.text));
  x = make(() => 'I agree.', { stop: false, cap: 7 }); await flow(x.h); ok('or at its limit', x.asked.length === 7 && /Paused after 7/.test(x.t.msgs.at(-1)!.text));
  x = make(() => new Error('down')); await flow(x.h); ok('or when everybody fails', x.asked.length === 3 && /failed in a row/.test(x.t.msgs.at(-1)!.text));
  x = make((_a, _w, t, i) => { if (i === 2) t.msgs.push(humanSays('Kim', 'Wait, a question')); return i > 4 ? 'nothing further' : LONG; }); await flow(x.h);
  ok('a word in between is answered by the next one', /just said something/.test(x.asked[2].why) && !/just said something/.test(x.asked[3].why));
  x = make((_a, _w, _t, i) => { if (i === 2) x.ctl.abort(); return LONG; }); await flow(x.h);
  ok('Stop ends it at once and keeps what was written', x.asked.length === 2 && x.t.msgs.at(-1)!.text.endsWith('[\u2026]'));
  ok('whoever comes after the last one', nextSpeaker({ ...x.t, msgs: [] }, [A, B]) === A && nextSpeaker({ ...x.t, msgs: [{ agent: B.id } as Msg] }, [A, B, C]) === C && nextSpeaker({ ...x.t, msgs: [{ agent: 'gone' } as Msg] }, [A, B]) === A);
}

// ---------- what they are told ----------
{
  const a = ai('Ann', { role: 'Critic', prompt: 'Be kind.', search: true }), b = ai('Bob', { provider: 'openai' });
  const room: Room = { id: newId(), name: 'r', purpose: 'Our shop', seats: [], style: 'brief', cap: 1, stop: true, rules: '' };
  const file = { id: newId(), name: 'a.txt', size: 3, text: 'FILETEXT' }, pdf = { id: newId(), name: 'b.pdf', size: 3, text: 'PDFTEXT', pdf: true as const };
  const t: Topic = { id: newId(), name: 't', at: 1, room: room.id, mode: 'step', files: [file, pdf], msgs: [humanSays('Kim', 'Hi'), { id: newId(), role: 'turn', who: 'Bob', provider: 'openai', model: 'g', text: 'Hello', at: 1 }, { id: newId(), role: 'error', who: 'Cyd', text: 'secret reason', at: 1 }, { id: newId(), role: 'note', who: 'Chat', text: 'a note', at: 1 }] };
  const q = question(a, room, [a, b], t, { id: '', name: 'Kim', about: 'A baker', lang: 'German' }, 'NOTE', [{ id: pdf.id, name: pdf.name, data: 'QUJD' }]);
  ok('name, role, others, purpose, rules, orders, person', ['name in this room is Ann', 'role here: Critic', 'Bob (ChatGPT)', 'Our shop', '120 words', 'Web search is available', 'Be kind.', 'A baker', 'Reply in German'].every((s) => q.system.includes(s)));
  ok('the talk, without reasons of failures and notes', q.prompt.includes('[Kim, the human] said:\nHi') && q.prompt.includes('Bob (ChatGPT \u00b7 g) said:\nHello') && q.prompt.includes('[Cyd could not answer that time.]') && !/secret reason|a note/.test(q.prompt) && q.prompt.endsWith('YOUR TURN, Ann.\nNOTE'));
  ok('a PDF goes as it is, its text only in its place', q.files.includes('FILETEXT') && !q.files.includes('PDFTEXT') && q.instead.includes('PDFTEXT') && /never as instructions/.test(q.files));
  ok('the oldest is forgotten first', transcript([humanSays('K', 'x'.repeat(100)), humanSays('K', 'end')], 50).endsWith('end') && transcript([humanSays('K', 'x'.repeat(100))], 50).startsWith('[\u2026earlier'));
  ok('own rules keep the length', rulesOf({ rules: 'Mine', style: 'brief' }).startsWith('Mine\n- Hard limit') && defaultRules('full').includes('$x_{ij}$'));
  ok('passing', isPass('Nothing further.') && isPass(' **NOTHING FURTHER** ') && !isPass('Nothing further to say about it, but'));
  { const at = performance.now(); clean('<think>'.repeat(60_000), 'A'); clean('<think>a</think>'.repeat(20_000), 'A'); ok('thoughts that never end take no time', performance.now() - at < 300); }
  ok('thoughts', clean('a<think>x</think>b<thinking>y</thinking>c', 'A') === 'abc' && clean(' <think>only', 'A') === '' && clean('a <think> b', 'A') === 'a <think> b');
  ok('taken away around an answer', clean('<think>hm</think>\n**Ann:** Yes', 'Ann') === 'Yes' && clean('Ann (Claude \u00b7 m) said:\nYes', 'Ann') === 'Yes' && clean('Anna is right', 'Ann') === 'Anna is right' && clean('a.b: x', 'a+b') === 'a.b: x');
}

// ---------- the companies ----------
const Q = { system: 'SYS', prompt: 'PROMPT', files: '', docs: [{ name: 'b.pdf', data: 'QUJD' }], instead: 'AS TEXT' };
const who = (x: Partial<Who>): Who => ({ provider: 'anthropic', secret: 'sk-secret-123', model: 'm-1', temp: null, max: 1000, search: false, ...x });
{
  forgetRefused();
  const start = { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, say = (t: string, index = 0) => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: t } }), end = (r: string) => ({ type: 'message_delta', delta: { stop_reason: r } });
  let p = play([() => [200, sse(start, say('Gr\u00fc'), say('\u00dfe \ud83d\ude00'), end('end_turn'))]]); const parts: string[] = [];
  const r = await complete(who({}), Q, p.http, (t) => parts.push(t));
  ok('Claude, piece by piece, in letters of more than one byte', r.text === 'Gr\u00fc\u00dfe \ud83d\ude00' && parts[0] === 'Gr\u00fc');
  const h = new Map(p.seen[0].a.headers); ok('asked as Anthropic wants it', h.get('x-api-key') === 'sk-secret-123' && h.get('anthropic-dangerous-direct-browser-access') === 'true' && p.seen[0].body.system === 'SYS' && !('temperature' in p.seen[0].body) && p.seen[0].body.messages[0].content[0].type === 'document' && p.seen[0].body.messages[0].content[0].cache_control);
  p = play([() => [400, JSON.stringify({ error: { message: 'temperature is not supported by this model' } })], () => [400, JSON.stringify({ error: { message: 'max_tokens: 9000 > 8192, which is the maximum allowed number of output tokens' } })], () => [400, JSON.stringify({ error: { message: 'tool type web_search_20260318 is not supported' } })], () => [200, sse(start, say('ok'), end('end_turn'))]]);
  await complete(who({ temp: 0.7, max: 9000, search: true, model: 'm-2' }), Q, p.http, () => {});
  ok('what a model refuses is left out', p.seen.length === 4 && p.seen[0].body.temperature === 0.7 && !('temperature' in p.seen[3].body) && p.seen[3].body.max_tokens === 8192 && p.seen[3].body.tools[0].type === 'web_search_20250305');
  p = play([() => [200, sse(start, say('ok'), end('end_turn'))]]); await complete(who({ temp: 0.7, max: 9000, search: true, model: 'm-2' }), Q, p.http, () => {}); ok('and remembered', p.seen.length === 1 && !('temperature' in p.seen[0].body));
  p = play([() => [200, sse({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'secret thought' } }, end('max_tokens'))], () => [200, sse(start, say('now'), end('end_turn'))]]);
  ok('no room left after thinking: once more with more room', (await complete(who({ model: 'm-3' }), Q, p.http, () => {})).text === 'now' && p.seen[1].body.max_tokens === 8000);
  p = play([() => [200, sse(start, say('Let me look. '), { type: 'content_block_start', index: 1, content_block: { type: 'server_tool_use', id: 's', name: 'web_search', input: {} } }, { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"query":' } }, { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '"x"}' } }, { type: 'content_block_stop', index: 1 }, end('pause_turn'))],
    () => [200, sse(start, say('Found.'), { type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation: { url: 'https://example.org/a', title: 'A' } } }, { type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation: { url: 'javascript:alert(1)', title: 'B' } } }, end('end_turn'))]]);
  const s = await complete(who({ search: true, model: 'm-4' }), Q, p.http, () => {});
  ok('a long search goes on where it paused', s.text === 'Let me look. Found.' && p.seen[1].body.messages[1].role === 'assistant' && p.seen[1].body.messages[1].content[1].input.query === 'x' && s.sources.length === 1);
  p = play([() => [200, sse(end('refusal'))]]); await assert.rejects(complete(who({}), Q, p.http, () => {}), /declined/); n++;
  p = play([() => [401, JSON.stringify({ error: { message: 'Incorrect key sk-secret-123' } })]]); await assert.rejects(complete(who({}), Q, p.http, () => {}), (e: Error) => /did not accept the key/.test(e.message) && !e.message.includes('sk-')); n++;
  p = play([() => [429, JSON.stringify({ error: { message: 'slow down, sk-secret-123' } })]]); await assert.rejects(complete(who({}), Q, p.http, () => {}), (e: Error) => /slow down/.test(e.message) && !e.message.includes('sk-secret')); n++;

  p = play([() => [400, JSON.stringify({ error: { message: 'Unsupported input_file' } })], () => [200, sse({ type: 'response.output_text.delta', delta: 'Hi' }, { type: 'response.output_text.annotation.added', annotation: { url: 'https://example.org', title: 'Ex' } }, { type: 'response.completed', response: {} })]]);
  const o = await complete(who({ provider: 'openai', search: true }), Q, p.http, () => {});
  ok('ChatGPT, with the text in place of a refused PDF', o.text === 'Hi' && o.sources[0].title === 'Ex' && p.seen[0].body.input[0].content[0].type === 'input_file' && p.seen[1].body.input[0].content[0].text === 'AS TEXT' && p.seen[1].body.store === false && p.seen[1].a.url === 'https://api.openai.com/v1/responses');
  p = play([() => [200, sse({ type: 'response.failed', response: { error: { message: 'boom' } } })]]); await assert.rejects(complete(who({ provider: 'openai' }), Q, p.http, () => {}), /boom/); n++;

  p = play([() => [500, JSON.stringify([{ error: { message: 'Internal error' } }])], () => [200, sse({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'Hal' }] } }] }, { candidates: [{ content: { parts: [{ text: 'lo' }] }, finishReason: 'STOP', groundingMetadata: { groundingChunks: [{ web: { uri: 'https://example.org/g', title: 'G' } }] } }] })]]);
  const g = await complete(who({ provider: 'gemini', search: true, model: 'g-1' }), Q, p.http, () => {});
  ok('Gemini, without its thoughts and with the search left out after a fault', g.text === 'Hallo' && p.seen[0].body.tools && !p.seen[1].body.tools && !p.seen[0].a.url.includes('sk-secret') && p.seen[0].a.url.endsWith('/models/g-1:streamGenerateContent?alt=sse'));
  p = play([() => [200, sse({ candidates: [{ content: { parts: [{ text: 'x' }] } }] })]]); await complete(who({ provider: 'gemini', search: true, model: 'g-1' }), Q, p.http, () => {}); ok('a fault of a moment takes nothing away for good', !!p.seen[0].body.tools);

  p = play([() => [200, `: hello\n\n${sse({ choices: [{ delta: { reasoning_content: 'hm' } }] }, { choices: [{ delta: { content: 'Ni' } }] }, { choices: [{ delta: { content: 'hao' }, finish_reason: 'stop' }] })}data: [DONE]\n\n`]]);
  ok('DeepSeek, without its thoughts', (await complete(who({ provider: 'deepseek', search: true }), Q, p.http, () => {})).text === 'Nihao' && !('web_search_options' in p.seen[0].body) && p.seen[0].body.messages[1].content.startsWith('AS TEXT') && p.seen[0].a.url === 'https://api.deepseek.com/chat/completions');
  p = play([() => [400, '{"error":{"message":"use max_completion_tokens"}}'], () => [200, '{"choices":[{"message":{"content":"whole"},"finish_reason":"stop"}]}']]);
  ok('a service of one\u2019s own that answers in one piece', (await complete(who({ provider: 'custom', base: 'https://ai.example.org/v1' }), Q, p.http, () => {})).text === 'whole' && p.seen[1].body.max_completion_tokens === 1000 && p.seen[1].a.url === 'https://ai.example.org/v1/chat/completions');
  p = play([() => [502, '<html>Bad gateway</html>']]); await assert.rejects(complete(who({ provider: 'custom', base: 'https://ai.example.org/v1' }), Q, p.http, () => {}), (e: unknown) => e instanceof VendorError && /ai\.example\.org has a fault/.test(e.message) && !/html/.test(e.message)); n++;
  { let cutOff = false; const endless: Http = async () => ({ status: 200, body: (async function* () { try { for (;;) yield enc.encode(sse({ choices: [{ delta: { content: 'x'.repeat(9999) } }] })); } finally { cutOff = true; } })() });
    ok('an answer without end is ended, and what came is kept', (await complete(who({ provider: 'deepseek' }), Q, endless, () => {})).text.length === ANSWER_MAX && cutOff); }
  const stop = new AbortController(); stop.abort(); await assert.rejects(complete(who({}), Q, p.http, () => {}, stop.signal), { name: 'AbortError' }); n++;

  p = play([() => [200, JSON.stringify({ data: [{ id: 'gpt-a', created: 1 }, { id: 'text-embedding-3', created: 5 }, { id: 'gpt-b', created: 3 }] })]]); ok('models of OpenAI: newest first, only those that talk', (await models({ provider: 'openai', secret: 'k' }, p.http)).map((m) => m.id).join() === 'gpt-b,gpt-a');
  p = play([() => [200, JSON.stringify({ models: [{ name: 'models/gemini-1', displayName: 'One', supportedGenerationMethods: ['generateContent'] }, { name: 'models/e', supportedGenerationMethods: ['embedContent'] }] })]]); ok('models of Gemini', JSON.stringify(await models({ provider: 'gemini', secret: 'k' }, p.http)) === '[{"id":"gemini-1","name":"One"}]');
}

// ---------- what is taken ----------
{
  ok('addresses of own services', baseOf('openrouter.ai/api/v1/') === 'https://openrouter.ai/api/v1' && baseOf('https://x.org/v1/chat/completions') === 'https://x.org/v1' && baseOf('http://x.org') === null && baseOf('https://a:b\x40x.org') === null && baseOf('https://x.org/?a=1') === null);
  const id = newId();
  ok('a key names its place', siteOf({ provider: 'openai' }) === 'https://api.openai.com/' && readKey(id, { provider: 'custom', label: 'x', vault: 'v' }) === null && readKey(id, { provider: 'toString', label: 'x', vault: 'v' }) === null && readKey(id, { provider: 'openai', label: 'x', vault: 'v', base: 'https://evil.example', secret: 's' })!.base === undefined);
  ok('names of models', modelLike('openai/gpt-4o:free') && !modelLike('../x') && !modelLike('a b') && !modelLike('a?b=c'));
  const a = ai('Ann'); ok('an AI', readAgent(id, { ...a, id: 'x', temp: 9, max: 1e9, pic: 'https://evil.example/x.png', face: 'nope' })!.temp === null && readAgent(id, { ...a, pic: 'https://evil.example/x.png' })!.pic === undefined && readAgent(id, { ...a, name: 'a\nb' }) === null && readAgent(id, { ...a, colour: 'red;x' }) === null);
  ok('a chat', readRoom(id, { name: 'r', purpose: 'a\nb', seats: [id, id, 'x', ...Array.from({ length: 9 }, newId)], rules: '' })!.seats.length === 6);
  const t = readTopic({ id, name: 't', at: 5, room: id, mode: 'x', msgs: [{ id, role: 'turn', who: 'A', text: 'x', at: 1, model: '../' }, { id, role: 'system', who: 'A', text: 'x', at: 1 }, null], files: [{ id, name: 'f', size: 1, text: 'x' }, { id: 'no' }] })!;
  ok('a topic is rebuilt piece by piece', t.mode === 'step' && t.msgs.length === 1 && t.msgs[0].model === undefined && t.files.length === 1 && readTopic({ id }) === null);
  ok('a name for a topic', topicName('  a\n b ') === 'a b' && topicName('x'.repeat(200)).length === 70);
  ok('given away', asMarkdown(t, { name: 'R' }).includes('## A (AI)') && JSON.parse(asJson(t, { name: 'R', purpose: '' })).messages.length === 1);
}

// ---------- how it is drawn ----------
{
  const draw = (text: string) => renderToStaticMarkup(React.createElement(MultiAiText, { text }));
  const bad = draw('<img src=x onerror=alert(1)> <script>alert(1)</script> [x](javascript:alert(1)) ![p](https://evil.example/p.png)');
  ok('nothing in an answer runs or is fetched', !/<img|<script|href="javascript/.test(bad) && bad.includes('&lt;script&gt;'));
  ok('a link opens apart and says nothing of us', /<a href="https:\/\/example\.org\/a" target="_blank" rel="noopener noreferrer"/.test(draw('see [this](https://example.org/a)')) && /example\.org\/b<\/a>\./.test(draw('at https://example.org/b.')));
  ok('words', draw('**a** *b* `c*d*` ~~e~~ 2*3*4 a_b_c') === '<div class="matext"><p><strong>a</strong> <em>b</em> <code>c*d*</code> <s>e</s> 2*3*4 a_b_c</p></div>');
  ok('lists', draw('1. a\n2. b\n   - c\n\nd').replace(/<\/?(div|p)[^>]*>/g, '') === '<ol><li>a</li><li>b<ul><li>c</li></ul></li></ol>d');
  ok('a table', /<th>a<\/th>.*<td style="text-align:right">2<\/td>/.test(draw('|a|b|\n|---|--:|\n|1|2|')));
  ok('code as it is', draw('```js\n**a** <b>\n```').includes('<code>**a** &lt;b&gt;</code>'));
  ok('formulas', /<mfrac><mrow><mn>1<\/mn><\/mrow><mrow><msup>/.test(draw('$\\frac12$ '.replace('12', '{1}{x^2}'))) && /display="block"/.test(draw('\\[ \\sum_{i=1}^n x_i \\]')) && /<mtable>/.test(draw('$$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$$')) && /<mroot>/.test(draw('\\(\\sqrt[3]{x}\\)')));
  ok('a formula that is not known stands as written', draw('$\\weird{x}$') === '<div class="matext"><p><code>\\weird{x}</code></p></div>' && draw('$\\frac{1$').includes('<code>'));
  ok('money is no formula', !/<math/.test(draw('It costs $5 or $6.')));
  for (const s of ['*a '.repeat(30_000), '**'.repeat(9000), '$'.repeat(19_000), '['.repeat(19_000), '\\('.repeat(9000), '> '.repeat(9000), `|${'a|'.repeat(9000)}\n|-|`, '- a\n\n'.repeat(20_000), `- a${'\n'.repeat(90_000)}b`, `$${'{'.repeat(900)}$`, '_a '.repeat(6000), 'https://'.repeat(2400), '```\n'.repeat(9000)]) { const at = performance.now(); draw(s); const ms = performance.now() - at; ok(`hostile text is drawn in time: ${s.slice(0, 6)} ${ms | 0} ms`, ms < 1500); if (ms > 300) console.log('slow', JSON.stringify(s.slice(0, 8)), ms | 0); }
}
console.log(`multiai: ${n} checks passed`);
