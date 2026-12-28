// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PROVIDERS, type Provider } from './model';
import type { Question } from './prompts';

/**
 * The companies' own ways to be asked, each with what it wants and what its models refuse. All answer piece by piece,
 * so a long answer is seen while it is written and no browser gives up waiting. Nothing here opens a connection:
 * `Http` does (./net.ts), so the tests can play the companies.
 */
export interface Sent { method: 'GET' | 'POST'; url: string; headers: [string, string][]; body?: string }
export interface Came { status: number; body: AsyncIterable<Uint8Array> }
export type Http = (a: Sent, stop?: AbortSignal) => Promise<Came>;
export interface Who { provider: Provider; /** The key, and the address of a service of one's own choice. */ secret: string; base?: string; model: string; temp: number | null; max: number; search: boolean }
export interface Reply { text: string; /** Where it looked, for an answer with a search. */ sources: { url: string; title: string }[] }

export class VendorError extends Error { constructor(message: string, public status = 0, /** What the company itself said, for finding out what it refused. */ public said = '') { super(message); } }

/**
 * Companies take settings away from newer models, and no list says from which. So a setting is sent, and when a model
 * refuses it, it is left out and remembered while the app is open: only the first turn costs a second question.
 */
const refused = new Set<string>(), ceilings = new Map<string, number>();
export const forgetRefused = (): void => { refused.clear(); ceilings.clear(); };

const label = (w: Pick<Who, 'provider' | 'base'>) => (w.provider === 'custom' && w.base ? new URL(w.base).host : PROVIDERS[w.provider].label);
const has = (s: string, ...words: string[]) => { const t = s.toLowerCase(); return words.some((x) => t.includes(x)); };
const obj = (x: unknown): any => (x && typeof x === 'object' ? x : {});
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const parse = (s: string): any => { try { return JSON.parse(s); } catch { return undefined; } };

const ALL_MAX = 4_000_000;
/** An answer ends here, whatever still comes: it is drawn while it is written, and a topic keeps less than this. */
export const ANSWER_MAX = 200_000;
/** The answer has reached its end here. */
class Full extends Error {}
async function whole(body: AsyncIterable<Uint8Array>, max = ALL_MAX): Promise<string> {
  const d = new TextDecoder(); let s = '';
  for await (const b of body) { s += d.decode(b, { stream: true }); if (s.length > max) break; }
  return s + d.decode();
}
/** The events of an answer that comes piece by piece. A service that answers in one piece gives that one. */
export async function* events(body: AsyncIterable<Uint8Array>): AsyncGenerator<any> {
  const d = new TextDecoder(); let buf = '', any = false, n = 0, plain = '', data: string[] = [];
  const line = function* (l: string) {
    if (l.startsWith('data:')) { any = true; data.push(l.slice(5).replace(/^ /, '')); return; }
    if (l === '' && data.length) { const j = parse(data.join('\n')); data = []; if (j !== undefined) yield j; }
    else if (!any && l) plain += `${l}\n`;
  };
  for await (const b of body) {
    if ((n += b.length) > ALL_MAX * 2) throw new VendorError('The answer is longer than fits here.');
    buf += d.decode(b, { stream: true });
    for (let i = buf.search(/\r?\n/); i >= 0; i = buf.search(/\r?\n/)) { const l = buf.slice(0, i); buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1)); yield* line(l); }
  }
  yield* line(buf + d.decode()); yield* line('');
  if (!any) { const j = parse(plain); if (j !== undefined) yield* (Array.isArray(j) ? j : [j]); }
}

/** An error in words. What the company said is added, but never for a refused key: that sentence can hold a piece of the key. */
function explain(w: Who, status: number, text: string): VendorError {
  const j = parse(text), e = Array.isArray(j) ? j[0] : j;
  let said = (str(obj(obj(e).error).message) || str(obj(e).message) || str(obj(e).error) || (status >= 500 ? '' : text.replace(/<[^>]*>/g, ' '))).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (w.secret) said = said.split(w.secret).join('\u2026');
  const who = label(w), more = said ? ` It said: ${said}` : '';
  // Google answers 400 to a wrong key.
  if (status === 401 || (status === 400 && has(said, 'api key not valid', 'api_key_invalid'))) return new VendorError(`${who} did not accept the key. Check it on its page, and set it again under Keys.`, status);
  if (status === 403) return new VendorError(`${who} does not allow this with your key.${more}`, status, said);
  if (status === 404) return new VendorError(`${who} does not know the model \u201c${w.model}\u201d, or your key may not use it.${more}`, status, said);
  if (status === 402) return new VendorError(`There is no credit left at ${who}.${more}`, status, said);
  if (status === 413) return new VendorError(`This is more than ${who} takes at once. Take out a file, or begin a new topic.`, status, said);
  if (status === 429) return new VendorError(`${who} says: too many questions, or no credit left.${more}`, status, said);
  if (status >= 500) return new VendorError(`${who} has a fault or too much to do right now. Try again in a moment.${more}`, status, said);
  return new VendorError(`${who} refused the question.${more || ` (${status})`}`, status, said);
}
const inside = (w: Who, e: any): VendorError => { const said = (str(obj(e).message) || str(e)).slice(0, 300).split(w.secret || '\0').join('\u2026'); return new VendorError(`${label(w)} broke off its answer.${said ? ` It said: ${said}` : ''}`, 0, said); };

const SOURCES = 8;
class Written {
  text = ''; sources: Reply['sources'] = [];
  constructor(private on: (text: string) => void) {}
  add(s: unknown) { if (typeof s === 'string' && s) { this.text = (this.text + s).slice(0, ANSWER_MAX); this.on(this.text); if (this.text.length >= ANSWER_MAX) throw new Full(); } }
  source(url: unknown, title: unknown) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 1000 || this.sources.length >= SOURCES || this.sources.some((x) => x.url === url)) return;
    this.sources.push({ url, title: (str(title) || url).replace(/\s+/g, ' ').slice(0, 120) });
  }
}
/** One question to a company in its own way. `Dialect.ask` puts the question together, `read` its answer, `mend` leaves out what was refused (true: ask again). */
interface Dialect {
  ask(w: Who, q: Question, is: (what: string) => boolean): Sent;
  /** Gives why it ended without words, '' when it ended well, or 'length' when the room ran out. */
  read(e: AsyncIterable<any>, out: Written, w: Who): Promise<string>;
  mend(w: Who, q: Question, said: string, status: number, is: (what: string) => boolean, not: (what: string) => void): boolean;
}
/** A model that thinks first can use up its whole room before it writes a word: from then on it gets more. */
const room = (w: Who, is: (x: string) => boolean) => (is('room') ? Math.min(Math.max(w.max * 4, 8000), 32_000) : w.max);
const json: [string, string] = ['content-type', 'application/json'];

const where = (w: Who) => `${w.provider}|${w.base ?? ''}|${w.model}`;

// ---------------------------------------------------------------- Claude
const CLAUDE = 'https://api.anthropic.com/v1';
/** Without the second one Anthropic turns away every question that a browser sends: it is there to make sure that it is meant. The key is the person's own, on their own device. */
const claudeHead = (secret: string): [string, string][] => [['x-api-key', secret], ['anthropic-version', '2023-06-01'], ['anthropic-dangerous-direct-browser-access', 'true']];
const CLAUDE_SEARCH = ['web_search_20260318', 'web_search_20250305'];
const claudeTool = (w: Who, is: (x: string) => boolean) => (w.search ? CLAUDE_SEARCH.find((t) => !is(t)) : undefined);
const claude: Dialect & { turns: (w: Who, q: Question, is: (x: string) => boolean, before: any[]) => Sent } = {
  turns(w, q, is, before) {
    const docs = is('pdf') ? [] : q.docs, blocks: any[] = docs.map((d) => ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.data }, title: d.name }));
    const files = is('pdf') ? q.instead : q.files;
    if (files) blocks.push({ type: 'text', text: files });
    // Everything up to here is the same in the next turn: Anthropic keeps it for a while and asks less for it.
    if (blocks.length) blocks[blocks.length - 1].cache_control = { type: 'ephemeral' };
    const max = Math.min(room(w, is), ceilings.get(where(w)) ?? Infinity), tool = claudeTool(w, is);
    return { method: 'POST', url: `${CLAUDE}/messages`, headers: [...claudeHead(w.secret), json], body: JSON.stringify({
      model: w.model, max_tokens: max, stream: true, system: q.system, messages: [{ role: 'user', content: [...blocks, { type: 'text', text: q.prompt }] }, ...(before.length ? [{ role: 'assistant', content: before }] : [])],
      ...(w.temp !== null && !is('temperature') ? { temperature: w.temp } : {}), ...(tool ? { tools: [{ type: tool, name: 'web_search', max_uses: 5 }] } : {}),
    }) };
  },
  ask(w, q, is) { return this.turns(w, q, is, []); },
  read: async () => '',
  mend(w, q, said, _s, is, not) {
    if (w.temp !== null && !is('temperature') && has(said, 'temperature')) { not('temperature'); return true; }
    if (has(said, 'max_tokens', 'output tokens') && has(said, 'maximum') && !ceilings.has(where(w))) {
      const n = (said.match(/\b\d{3,6}\b/g) ?? []).map(Number); if (n.length) { ceilings.set(where(w), Math.min(...n)); return true; }
    }
    const tool = claudeTool(w, is);
    if (tool && has(said, 'web_search', 'web search', 'tool')) { not(tool); return true; }
    if (q.docs.length && !is('pdf') && has(said, 'document', 'pdf', 'media_type')) { not('pdf'); return true; }
    return false;
  },
};
/** Claude's answer: its pieces of content are kept whole too, because a long search pauses and is then taken up again with them. */
async function readClaude(e: AsyncIterable<any>, out: Written, w: Who): Promise<{ end: string; content: any[] }> {
  const content: any[] = [], parts = new Map<number, string>(); let stop = '';
  for await (const x of e) {
    if (x.type === 'error') throw inside(w, x.error);
    if (x.type === 'content_block_start') { content[x.index] = { ...obj(x.content_block) }; if (x.content_block?.type === 'text') out.add(x.content_block.text); }
    else if (x.type === 'content_block_delta') {
      const b = content[x.index], d = obj(x.delta); if (!b) continue;
      if (d.type === 'text_delta') { b.text = str(b.text) + str(d.text); out.add(d.text); }
      else if (d.type === 'thinking_delta') b.thinking = str(b.thinking) + str(d.thinking);
      else if (d.type === 'signature_delta') b.signature = str(b.signature) + str(d.signature);
      else if (d.type === 'input_json_delta') parts.set(x.index, (parts.get(x.index) ?? '') + str(d.partial_json));
      else if (d.type === 'citations_delta') { b.citations = [...(Array.isArray(b.citations) ? b.citations : []), d.citation]; out.source(d.citation?.url, d.citation?.title); }
    } else if (x.type === 'content_block_stop') { const p = parts.get(x.index); if (p !== undefined && content[x.index]) content[x.index].input = parse(p) ?? {}; }
    else if (x.type === 'message_delta') stop = str(obj(x.delta).stop_reason) || stop;
  }
  return { end: stop, content: content.filter(Boolean) };
}

// ---------------------------------------------------------------- ChatGPT (the Responses way: the only one that lets every newer model search)
const OPENAI = 'https://api.openai.com/v1';
const openai: Dialect = {
  ask(w, q, is) {
    const pdf = !is('pdf'), files = pdf ? q.files : q.instead;
    const content = [...(pdf ? q.docs.map((d) => ({ type: 'input_file', filename: d.name, file_data: `data:application/pdf;base64,${d.data}` })) : []), ...(files ? [{ type: 'input_text', text: files }] : []), { type: 'input_text', text: q.prompt }];
    return { method: 'POST', url: `${OPENAI}/responses`, headers: [['authorization', `Bearer ${w.secret}`], json], body: JSON.stringify({
      // `store: false`: the company is asked not to keep the talk for later use through its interface.
      model: w.model, instructions: q.system, input: [{ role: 'user', content }], max_output_tokens: room(w, is), stream: true, store: false,
      ...(w.temp !== null && !is('temperature') ? { temperature: w.temp } : {}), ...(w.search && !is('search') ? { tools: [{ type: 'web_search' }] } : {}),
    }) };
  },
  async read(e, out, w) {
    let end = '';
    for await (const x of e) {
      if (x.type === 'error') throw inside(w, x.error ?? x);
      if (x.type === 'response.failed') throw inside(w, obj(x.response).error);
      if (x.type === 'response.output_text.delta' || x.type === 'response.refusal.delta') out.add(x.delta);
      else if (x.type === 'response.output_text.annotation.added') out.source(x.annotation?.url, x.annotation?.title);
      else if (x.type === 'response.incomplete') end = obj(obj(x.response).incomplete_details).reason === 'content_filter' ? 'refused' : 'length';
    }
    return end;
  },
  mend(w, q, said, _s, is, not) {
    if (w.temp !== null && !is('temperature') && has(said, 'temperature')) { not('temperature'); return true; }
    if (w.search && !is('search') && has(said, 'web_search', 'tool')) { not('search'); return true; }
    if (q.docs.length && !is('pdf') && has(said, 'file', 'pdf', 'input_file')) { not('pdf'); return true; }
    return false;
  },
};

// ---------------------------------------------------------------- DeepSeek, and every service that speaks the same way
const chatBase = (w: Pick<Who, 'provider' | 'base'>) => (w.provider === 'deepseek' ? 'https://api.deepseek.com' : w.base!);
const chat: Dialect = {
  ask(w, q, is) {
    return { method: 'POST', url: `${chatBase(w)}/chat/completions`, headers: [['authorization', `Bearer ${w.secret}`], json], body: JSON.stringify({
      model: w.model, stream: true, messages: [{ role: 'system', content: q.system }, { role: 'user', content: q.instead ? `${q.instead}\n\n${q.prompt}` : q.prompt }],
      [is('max_tokens') ? 'max_completion_tokens' : 'max_tokens']: room(w, is),
      ...(w.temp !== null && !is('temperature') ? { temperature: w.temp } : {}), ...(w.search && w.provider === 'custom' && !is('search') ? { web_search_options: {} } : {}),
    }) };
  },
  async read(e, out, w) {
    let end = '';
    for await (const x of e) {
      if (x.error) throw inside(w, x.error);
      const c = obj(Array.isArray(x.choices) ? x.choices[0] : null), m = obj(c.delta ?? c.message);
      // What the model thinks comes in a field of its own (reasoning_content) and stays out of the talk.
      if (Array.isArray(m.content)) for (const p of m.content) out.add(obj(p).text); else out.add(m.content);
      for (const a of Array.isArray(m.annotations) ? m.annotations : []) out.source(obj(a?.url_citation).url, obj(a?.url_citation).title);
      if (typeof c.finish_reason === 'string') end = c.finish_reason === 'length' ? 'length' : c.finish_reason === 'content_filter' ? 'refused' : '';
    }
    return end;
  },
  mend(w, _q, said, _s, is, not) {
    if (w.temp !== null && !is('temperature') && has(said, 'temperature')) { not('temperature'); return true; }
    if (!is('max_tokens') && has(said, 'max_completion_tokens')) { not('max_tokens'); return true; }
    if (w.search && w.provider === 'custom' && !is('search') && has(said, 'web_search', 'tool', 'unrecognized', 'unsupported', 'not supported', 'extra')) { not('search'); return true; }
    return false;
  },
};

// ---------------------------------------------------------------- Gemini
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const gemini: Dialect = {
  ask(w, q, is) {
    const pdf = !is('pdf'), files = pdf ? q.files : q.instead;
    const parts = [...(pdf ? q.docs.map((d) => ({ inlineData: { mimeType: 'application/pdf', data: d.data } })) : []), ...(is('system') ? [{ text: q.system }] : []), ...(files ? [{ text: files }] : []), { text: q.prompt }];
    return { method: 'POST', url: `${GEMINI}/models/${encodeURIComponent(w.model)}:streamGenerateContent?alt=sse`, headers: [['x-goog-api-key', w.secret], json], body: JSON.stringify({
      contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: room(w, is), ...(w.temp !== null && !is('temperature') ? { temperature: w.temp } : {}) },
      ...(is('system') ? {} : { systemInstruction: { parts: [{ text: q.system }] } }), ...(w.search && !is('search') ? { tools: [{ googleSearch: {} }] } : {}),
    }) };
  },
  async read(e, out, w) {
    let end = '';
    for await (const x of e) {
      if (x.error) throw inside(w, x.error);
      if (obj(x.promptFeedback).blockReason) end = 'refused';
      const c = obj(Array.isArray(x.candidates) ? x.candidates[0] : null), parts = obj(c.content).parts;
      // Parts marked as thoughts are the model's own notes, not its answer.
      for (const p of Array.isArray(parts) ? parts : []) if (p?.thought !== true) out.add(p?.text);
      const g = obj(c.groundingMetadata).groundingChunks;
      for (const s of Array.isArray(g) ? g : []) out.source(s?.web?.uri, s?.web?.title);
      if (typeof c.finishReason === 'string') end = c.finishReason === 'MAX_TOKENS' ? 'length' : c.finishReason === 'STOP' ? '' : 'refused';
    }
    return end;
  },
  mend(w, q, said, status, is, not) {
    // Some models here (Gemma) answer a request they cannot read with "internal error", so everything extra is taken out one by one.
    const odd = status >= 500;
    if (w.temp !== null && !is('temperature') && has(said, 'temperature')) { not('temperature'); return true; }
    if (w.search && !is('search') && (status === 500 || has(said, 'google_search', 'search', 'tool'))) { not('search'); return true; }
    if (q.docs.length && !is('pdf') && (status === 500 || has(said, 'inline_data', 'inlinedata', 'mime', 'media'))) { not('pdf'); return true; }
    if (!is('system') && ((odd && /gemma/i.test(w.model)) || has(said, 'systeminstruction', 'system_instruction', 'developer instruction', 'system instruction'))) { not('system'); return true; }
    return false;
  },
};
const DIALECT: Record<Provider, Dialect> = { anthropic: claude, openai, gemini, deepseek: chat, custom: chat };

/**
 * One turn of an AI. `on` gets the words as they come. Ends with the whole answer, or with a VendorError that says in
 * words why there is none. A stop ends the connection at once.
 */
export async function complete(w: Who, q: Question, http: Http, on: (text: string) => void, stop?: AbortSignal): Promise<Reply> {
  if (!w.model) throw new VendorError('No model is chosen for this AI. Open it under AIs and choose one.');
  const at = where(w), is = (x: string) => refused.has(`${at}|${x}`), d = DIALECT[w.provider];
  // What was left out in this turn alone: a fault of a moment must not take a setting away for good.
  const now = new Set<string>(), off = (x: string) => is(x) || now.has(x);
  let before: any[] = [], more = false;
  for (let round = 0; round < 10; round++) {
    stop?.throwIfAborted();
    const out = new Written(on);
    if (before.length) for (const b of before) if (b.type === 'text') out.text += str(b.text);
    const res = await http(d === claude ? claude.turns(w, q, off, before) : d.ask(w, q, off), stop);
    if (res.status >= 300) {
      const e = explain(w, res.status, await whole(res.body, 200_000));
      if ([400, 404, 422, 500].includes(res.status) && d.mend(w, q, e.said, res.status, off, (x) => { now.add(x); if (res.status < 500) refused.add(`${at}|${x}`); })) continue;
      throw e;
    }
    let end: string;
    try { if (d === claude) {
      const r = await readClaude(events(res.body), out, w);
      // A long search pauses; the same content sent back goes on with it.
      if (r.end === 'pause_turn' && round < 8) { before = [...before, ...r.content]; continue; }
      end = r.end === 'max_tokens' ? 'length' : r.end === 'refusal' ? 'refused' : '';
    } else end = await d.read(events(res.body), out, w); } catch (e) { if (!(e instanceof Full)) throw e; end = ''; }
    stop?.throwIfAborted();
    if (out.text.trim()) return { text: out.text, sources: out.sources };
    if (end === 'length' && !more && !is('room')) { more = true; refused.add(`${at}|room`); before = []; continue; }
    throw new VendorError(end === 'length' ? `${label(w)} used up its room for thinking and wrote no answer. Raise \u201cLongest answer\u201d of this AI.` : end === 'refused' ? `${label(w)} declined to answer that.` : `${label(w)} sent an empty answer.`);
  }
  throw new VendorError(`${label(w)} refused the question in every form. Check the name of the model.`);
}

/** Models that cannot take part in a talk. */
const NO_TALK = /embed|rerank|whisper|tts|dall-e|moderation|audio|image|realtime|transcri|similarity|edit|davinci|babbage|codex|guard|sora/i;
export interface Model { id: string; name: string }
/** The models this key may use, as the company tells them. */
export async function models(w: Pick<Who, 'provider' | 'secret' | 'base'>, http: Http, stop?: AbortSignal): Promise<Model[]> {
  const who: Who = { ...w, model: '', temp: null, max: 0, search: false }, bearer: [string, string][] = [['authorization', `Bearer ${w.secret}`]];
  const a: Sent = w.provider === 'anthropic' ? { method: 'GET', url: `${CLAUDE}/models?limit=100`, headers: claudeHead(w.secret) }
    : w.provider === 'gemini' ? { method: 'GET', url: `${GEMINI}/models?pageSize=200`, headers: [['x-goog-api-key', w.secret]] }
      : { method: 'GET', url: `${w.provider === 'openai' ? OPENAI : chatBase(w)}/models`, headers: bearer };
  const res = await http(a, stop), text = await whole(res.body);
  if (res.status >= 300) throw explain(who, res.status, text);
  const j = parse(text), rows: any[] = (Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : []).slice(0, 1000);
  const list = rows.flatMap((r) => {
    const id = str(r?.id) || str(r?.name).replace(/^models\//, '');
    if (!id || id.length > 120) return [];
    if (w.provider === 'gemini' ? !(Array.isArray(r.supportedGenerationMethods) && r.supportedGenerationMethods.includes('generateContent')) || NO_TALK.test(id) : w.provider !== 'anthropic' && NO_TALK.test(id)) return [];
    return [{ id, name: (str(r.display_name) || str(r.displayName) || id).slice(0, 120), at: Number(r.created) || 0 }];
  });
  if (list.some((m) => m.at)) list.sort((x, y) => y.at - x.at);
  else if (w.provider === 'gemini') list.sort((x, y) => (x.id < y.id ? 1 : -1));
  else if (w.provider === 'custom') list.sort((x, y) => (x.id < y.id ? -1 : 1));
  return list.map(({ id, name }) => ({ id, name }));
}
