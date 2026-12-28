// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isId, text } from '../tools/changed';

/**
 * What MultiAI knows: keys (only their names and where they lie in the Vault), the AIs, the chats they sit in, the
 * characters of chats a person kept, what they say about themselves, and the topics with everything that was said.
 * Everything that is read from storage or from another device goes through the readers here.
 */
export type Provider = 'anthropic' | 'openai' | 'gemini' | 'deepseek' | 'custom';
export interface ProviderInfo {
  /** The name people know, and the company that gets what is said. */
  label: string; firm: string;
  /** The place its key is kept for in the Vault, and the only one that the key is sent to. */
  site: string;
  /** Where a person makes a key. */
  page: string;
  /** Shown until the company itself was asked for its models. The first one is taken for a new AI. */
  models: string[];
  /** The company can look things up on the web, and reads a PDF as it is. */
  search: boolean; pdf: boolean;
}
export const PROVIDERS: Record<Provider, ProviderInfo> = {
  anthropic: { label: 'Claude', firm: 'Anthropic', site: 'https://api.anthropic.com/', page: 'https://platform.claude.com/settings/keys', models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'], search: true, pdf: true },
  openai: { label: 'ChatGPT', firm: 'OpenAI', site: 'https://api.openai.com/', page: 'https://platform.openai.com/api-keys', models: ['gpt-6.2-astra'], search: true, pdf: true },
  gemini: { label: 'Gemini', firm: 'Google', site: 'https://generativelanguage.googleapis.com/', page: 'https://aistudio.google.com/apikey', models: ['gemini-3.8-flash', 'gemini-4-argon', 'gemini-3.5-flash-lite'], search: true, pdf: true },
  deepseek: { label: 'DeepSeek', firm: 'DeepSeek', site: 'https://api.deepseek.com/', page: 'https://platform.deepseek.com/api_keys', models: ['deepseek-v4-pro', 'deepseek-flash'], search: false, pdf: false },
  custom: { label: 'Another service', firm: 'the service you named', site: '', page: '', models: [], search: true, pdf: false },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS) as Provider[];
const isProvider = (x: unknown): x is Provider => typeof x === 'string' && Object.hasOwn(PROVIDERS, x);

export interface KeyRef { id: string; v?: number; provider: Provider; label: string; /** Of a service of one's own choice: its address, up to and without /chat/completions. */ base?: string; /** The entry in the Vault. */ vault: string }
export const PRESETS = ['monogram', 'rings', 'bars', 'grid', 'dots', 'chevron'] as const;
export type Preset = (typeof PRESETS)[number];
export interface Agent {
  id: string; v?: number; name: string; provider: Provider; key?: string; model: string; role: string; prompt: string;
  /** Null: the model's own. Newer models take no other. */
  temp: number | null; max: number; colour: string; face: Preset; /** A small picture, as data:image/jpeg. */ pic?: string; search: boolean;
}
export const STYLES = ['brief', 'normal', 'full'] as const;
export type Style = (typeof STYLES)[number];
export interface Manner { style: Style; /** Turns of a free talk before it pauses; 0: none. */ cap: number; /** A free talk ends when nothing new is said. */ stop: boolean; /** Instead of the built-in rules; empty: those. */ rules: string }
export interface Room extends Manner { id: string; v?: number; name: string; purpose: string; seats: string[] }
export interface Template extends Manner { id: string; v?: number; name: string; about: string }
export interface Me { id: string; v?: number; name: string; about: string; lang: string }

export type Role = 'human' | 'turn' | 'error' | 'note';
export interface Msg { id: string; role: Role; who: string; agent?: string; provider?: Provider; model?: string; colour?: string; text: string; at: number; ms?: number }
export interface Shared { id: string; name: string; size: number; text: string; cut?: true; /** Why nothing could be read. */ note?: string; pdf?: true }
export interface Topic { id: string; name: string; at: number; room: string; mode: 'step' | 'flow'; msgs: Msg[]; files: Shared[] }
export interface TopicInfo { id: string; name: string; at: number; room: string; n: number }

export const NAME_MAX = 60, ROOM_NAME_MAX = 120, ROLE_MAX = 120, PROMPT_MAX = 12_000, RULES_MAX = 12_000, PURPOSE_MAX = 2000, ABOUT_MAX = 4000, LANG_MAX = 32, MODEL_MAX = 120, PIC_MAX = 40_000;
export const KEYS_MAX = 20, AGENTS_MAX = 40, ROOMS_MAX = 60, TEMPLATES_MAX = 40, SEATS_MAX = 6, TOPICS_MAX = 300;
export const CAP_MAX = 500, TOKENS_MIN = 200, TOKENS_MAX = 32_000, TOKENS = 8000;
export const FILES_MAX = 10, FILE_CHARS = 200_000, FILES_CHARS = 400_000, FILE_BYTES = 24 * 1024 * 1024;
export const SAY_MAX = 100_000, MSGS_MAX = 2000, TOPIC_CHARS = 1_200_000, TOPIC_LIMIT = 2_500_000;
export const COLOURS = ['#2f2ba8', '#b4532a', '#1d7d5c', '#8b3fb0', '#1c63b8', '#a2446c', '#8a6a12', '#37506b'];
export const ME_ID = '6d756c74-6961-4000-8000-6d6500000001';
export const newId = (): string => crypto.randomUUID();

/** A text of several lines: no control characters but the end of a line and the tab. */
export const prose = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x);
/** The same for what came from a company or a file, where such signs are taken out. */
export const tidy = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
const num = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const colour = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const picture = (x: unknown): x is string => typeof x === 'string' && x.length <= PIC_MAX && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x);
/** The name of a model goes into an address: letters, digits and the few signs companies use. */
export const modelLike = (x: unknown): x is string => typeof x === 'string' && x.length <= MODEL_MAX && /^[A-Za-z0-9][\w.:@/+-]*$/.test(x) && !x.includes('..');

/** The address of a service of one's own choice, as it is kept: https, no user, no question, no / at its end. Null: not one. */
export function baseOf(x: unknown): string | null {
  if (typeof x !== 'string' || x.length > 250) return null;
  const s = x.trim().replace(/\/chat\/completions\/?$/i, '').replace(/\/+$/, '');
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !u.hostname) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}
/** What the Vault's entry of a key says it is for. A key goes to this place and to no other. */
export const siteOf = (k: Pick<KeyRef, 'provider' | 'base'>): string => (k.provider === 'custom' ? k.base ?? '' : PROVIDERS[k.provider].site);
/** A key fits into a header: signs of one line, no spaces. */
export const keyLike = (s: string): boolean => /^[\x21-\x7e]{8,500}$/.test(s);

export function readKey(id: unknown, d: any): KeyRef | null {
  if (!isId(id) || !d || !isProvider(d.provider) || !text(d.label, 80, 1) || !text(d.vault, 100, 1)) return null;
  if (d.provider !== 'custom') return { id, provider: d.provider, label: d.label, vault: d.vault };
  const base = baseOf(d.base);
  return base && base === d.base ? { id, provider: 'custom', label: d.label, base, vault: d.vault } : null;
}
export function readAgent(id: unknown, d: any): Agent | null {
  if (!isId(id) || !d || !text(d.name, NAME_MAX, 1) || !isProvider(d.provider) || !(d.model === '' || modelLike(d.model)) || !text(d.role, ROLE_MAX) || !prose(d.prompt, PROMPT_MAX) || !colour(d.colour)) return null;
  return {
    id, name: d.name, provider: d.provider, ...(isId(d.key) ? { key: d.key } : {}), model: d.model, role: d.role, prompt: d.prompt,
    temp: num(d.temp, 0, 2) ? d.temp : null, max: num(d.max, TOKENS_MIN, TOKENS_MAX) ? Math.round(d.max) : TOKENS,
    colour: d.colour, face: PRESETS.includes(d.face) ? d.face : 'monogram', ...(picture(d.pic) ? { pic: d.pic } : {}), search: d.search === true,
  };
}
const readManner = (d: any): Manner | null => (prose(d.rules, RULES_MAX) ? { style: STYLES.includes(d.style) ? d.style : 'normal', cap: num(d.cap, 0, CAP_MAX) ? Math.round(d.cap) : 40, stop: d.stop !== false, rules: d.rules } : null);
export function readRoom(id: unknown, d: any): Room | null {
  if (!isId(id) || !d || !text(d.name, ROOM_NAME_MAX, 1) || !prose(d.purpose, PURPOSE_MAX) || !Array.isArray(d.seats)) return null;
  const m = readManner(d);
  return m && { id, name: d.name, purpose: d.purpose, seats: [...new Set<string>(d.seats.filter(isId))].slice(0, SEATS_MAX), ...m };
}
export function readTemplate(id: unknown, d: any): Template | null {
  if (!isId(id) || !d || !text(d.name, 80, 1) || !text(d.about, 255)) return null;
  const m = readManner(d);
  return m && { id, name: d.name, about: d.about, ...m };
}
export const readMe = (id: unknown, d: any): Me | null => (id === ME_ID && d && text(d.name, NAME_MAX) && prose(d.about, ABOUT_MAX) && text(d.lang, LANG_MAX) ? { id: ME_ID, name: d.name, about: d.about, lang: d.lang } : null);

const ROLES: Role[] = ['human', 'turn', 'error', 'note'];
function readMsg(m: any): Msg | null {
  if (!m || !isId(m.id) || !ROLES.includes(m.role) || !text(m.who, NAME_MAX) || !prose(m.text, SAY_MAX) || !num(m.at, 0, 8.64e15)) return null;
  return {
    id: m.id, role: m.role, who: m.who, text: m.text, at: Math.floor(m.at), ...(isId(m.agent) ? { agent: m.agent } : {}), ...(isProvider(m.provider) ? { provider: m.provider } : {}),
    ...(modelLike(m.model) ? { model: m.model } : {}), ...(colour(m.colour) ? { colour: m.colour } : {}), ...(num(m.ms, 0, 8.64e7) ? { ms: Math.round(m.ms) } : {}),
  };
}
function readShared(f: any): Shared | null {
  if (!f || !isId(f.id) || !text(f.name, 255, 1) || !num(f.size, 0, FILE_BYTES) || !prose(f.text, FILE_CHARS)) return null;
  return { id: f.id, name: f.name, size: f.size, text: f.text, ...(f.cut === true ? { cut: true as const } : {}), ...(text(f.note, 255, 1) ? { note: f.note } : {}), ...(f.pdf === true ? { pdf: true as const } : {}) };
}
/** A topic from storage or from another device: rebuilt piece by piece. */
export function readTopic(x: any): Topic | null {
  if (!x || typeof x !== 'object' || !isId(x.id) || !text(x.name, ROOM_NAME_MAX, 1) || !isId(x.room) || !num(x.at, 0, 8.64e15) || !Array.isArray(x.msgs) || !Array.isArray(x.files)) return null;
  const some = <T,>(l: any[], f: (y: any) => T | null): T[] => l.map(f).filter((y): y is T => !!y);
  return { id: x.id, name: x.name, at: Math.floor(x.at), room: x.room, mode: x.mode === 'flow' ? 'flow' : 'step', msgs: some(x.msgs.slice(0, MSGS_MAX), readMsg), files: some(x.files.slice(0, FILES_MAX), readShared) };
}
/** Whether more can be said here. A topic has an end, so that it can be kept and sent to the other devices. */
export const topicFull = (t: Topic): boolean => t.msgs.length >= MSGS_MAX - 10 || t.msgs.reduce((n, m) => n + m.text.length, 0) >= TOPIC_CHARS;
/** The first words of a question, as the name of its topic. */
export const topicName = (s: string): string => { const l = tidy(s).replace(/\s+/g, ' ').trim(); return (l.length > 70 ? `${l.slice(0, 69).trimEnd()}\u2026` : l) || 'New topic'; };
