// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from 'react';
import { secureGet, secureSet } from '../storage';
import { VAR } from '../tester/checks';
import { readVar, type Suite, type Var } from '../tester/store';
import { arrived, isId, itemsOf, merge, onToolsArrived, stamp, text, touched, type ToolItem } from '../tools/changed';

/**
 * What Projects keeps, encrypted on this device and the same on all of the person's devices (lib/tools/sync.ts): which
 * servers, VPN profiles, databases, repositories, test suites and checks belong together, and to which environment.
 *
 * A project holds links only. The server itself is the SSH client's, the profile is VPN's, and so on: each is written
 * down once and changed in one place. No password, key or token is here or in what a link says; they are in the Vault,
 * and a secret value of an environment is the id of its entry there, as in a suite of the Tester.
 */
export type Kind = 'ssh' | 'vpn' | 'db' | 'git' | 'suite' | 'check' | 'link';
export const KINDS: Kind[] = ['ssh', 'vpn', 'db', 'git', 'suite', 'check', 'link'];
/** `ref` is the id in the tool the thing belongs to; for a link its address. `name` is what it was called when last seen, for the day it is gone there. */
export interface Item { id: string; kind: Kind; ref: string; name: string; /** The environment it belongs to; none: the whole project. */ env?: string }
export type Colour = 'green' | 'blue' | 'amber' | 'violet' | 'teal' | 'grey';
export const COLOURS: Colour[] = ['green', 'blue', 'amber', 'violet', 'teal', 'grey'];
/** `prod`: the real one. It is always red, and nothing is run against it without a question. */
export interface Env { id: string; name: string; colour: Colour; prod?: true; /** Values for the test suites here, in place of the suite's own. */ vars: Var[] }
/** A shell command that serves as a test: it passes if it ends with 0. Runs only on a press. */
export interface Command { id: string; name: string; command: string; /** The server of the SSH client it runs on. */ server: string; env?: string }
export interface Project { id: string; v?: number; name: string; note?: string; envs: Env[]; items: Item[]; commands: Command[] }
/** How a command went the last time. Stays on this device. */
export interface Ran { at: number; ok: boolean; status?: number; ms: number; out: string; error?: string }
export interface Kept { projects: Project[]; gone: Record<string, number>; ran: Record<string, Ran>; /** By command: what it said and where it ran when it was written or allowed on this device (`signOf`). Stays on this device. */ sure: Record<string, string> }

export const PROJECTS_MAX = 40, ENVS_MAX = 8, ITEMS_MAX = 200, COMMANDS_MAX = 60, VARS_MAX = 40, COMMAND_MAX = 4000, OUT_KEPT = 8000;
const NAME = 'projects', KIND = 'project';
export const newId = () => crypto.randomUUID();

/** A web address as a link keeps it: http or https, with no user or password in it. Null: it is none. */
export function webLink(x: string): string | null {
  const t = x.trim();
  if (!t || t.length > 1000 || /[\x00-\x20\x7f]/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
const isRef = (kind: Kind, x: unknown): x is string => typeof x === 'string' && (kind === 'link' ? webLink(x) === x : /^[\w-]{1,80}$/.test(x));
/** Signs that turn the direction of a text, so that it reads otherwise than it is. */
const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** A name without them. */
export const plain = (x: string): string => x.replace(TURNS, '');
/** A command with a sign that cannot be seen, or that shows the rest in another order, is none. */
export const isCommand = (x: unknown): x is string => typeof x === 'string' && !!x.trim() && x.length <= COMMAND_MAX && !/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029]/.test(x) && plain(x) === x;
const named = (x: unknown, max: number, min = 0): string | null => (text(x, max, min) && plain(x).length >= min ? plain(x) : null);
const list = (x: unknown): any[] => (Array.isArray(x) ? x : []);

/** A project from storage or from another device: only what is sound is taken. */
export function readProject(id: string, d: any): Project | null {
  if (!isId(id) || !d) return null;
  const name = named(d.name, 60, 1), note = named(d.note, 500, 1);
  if (name === null) return null;
  const seen = new Set<string>(), fresh = (x: string) => !seen.has(x) && !!seen.add(x);
  const envs: Env[] = [];
  for (const e of list(d.envs)) {
    const called = e && named(e.name, 30, 1);
    if (envs.length >= ENVS_MAX || !called || !isId(e.id) || !fresh(e.id)) continue;
    const names = new Set<string>();
    const vars = list(e.vars).map((v) => readVar(v, true)).filter((v): v is Var => !!v && !names.has(v.name) && !!names.add(v.name)).slice(0, VARS_MAX);
    envs.push({ id: e.id, name: called, colour: COLOURS.includes(e.colour) ? e.colour : 'grey', ...(e.prod === true ? { prod: true as const } : {}), vars });
  }
  const place = (x: any): { env?: string } | null => (x.env === undefined ? {} : envs.some((e) => e.id === x.env) ? { env: x.env } : null);
  const items: Item[] = [], commands: Command[] = [];
  for (const i of list(d.items)) {
    const at = i && place(i), called = i && named(i.name, 120);
    if (items.length >= ITEMS_MAX || !at || !KINDS.includes(i.kind) || !isId(i.id) || !isRef(i.kind, i.ref) || typeof called !== 'string' || !fresh(i.id) || !fresh(`${i.kind} ${i.ref} ${at.env ?? ''}`)) continue;
    items.push({ id: i.id, kind: i.kind, ref: i.ref, name: called, ...at });
  }
  for (const c of list(d.commands)) {
    const at = c && place(c), called = c && named(c.name, 80, 1);
    if (commands.length >= COMMANDS_MAX || !at || !isId(c.id) || !called || !isCommand(c.command) || !isRef('ssh', c.server) || !fresh(c.id)) continue;
    commands.push({ id: c.id, name: called, command: c.command, server: c.server, ...at });
  }
  return { id, name, ...(note ? { note } : {}), envs, items, commands };
}
const pub = (p: Project) => ({ name: p.name, ...(p.note ? { note: p.note } : {}), envs: p.envs, items: p.items, commands: p.commands });
const readRan = (r: any): Ran | null => (r && typeof r.at === 'number' && typeof r.ok === 'boolean' && typeof r.out === 'string'
  ? { at: r.at, ok: r.ok, ...(Number.isInteger(r.status) ? { status: r.status } : {}), ms: Number(r.ms) || 0, out: r.out.slice(-OUT_KEPT), ...(typeof r.error === 'string' ? { error: r.error.slice(0, 500) } : {}) } : null);

export async function read(): Promise<Kept> {
  const x = await secureGet<any>(NAME).catch(() => undefined), k: Kept = { projects: [], gone: {}, ran: {}, sure: {} };
  if (!x || typeof x !== 'object') return k;
  for (const p of list(x.projects).slice(0, PROJECTS_MAX)) { const r = readProject(p?.id, p); if (r) { if (Number.isInteger(p.v) && p.v > 0) r.v = p.v; k.projects.push(r); } }
  for (const [id, v] of Object.entries(x.gone && typeof x.gone === 'object' ? x.gone : {})) if (isId(id) && typeof v === 'number') k.gone[id] = v;
  for (const p of k.projects) for (const c of p.commands) { const r = readRan(x.ran?.[c.id]); if (r) k.ran[c.id] = r; const s = x.sure?.[c.id]; if (typeof s === 'string') k.sure[c.id] = s; }
  return k;
}

/** An open window, and the marks in the other tools, read again. */
const changed = new Set<() => void>();
let last: Promise<unknown> = Promise.resolve();
function alter(f: (k: Kept) => boolean | void): Promise<Kept> {
  let told = false;
  const run = async () => {
    const k = await read();
    told = f(k) === true;
    const live = new Set(k.projects.flatMap((p) => p.commands.map((c) => c.id)));
    for (const id of Object.keys(k.ran)) if (!live.has(id)) delete k.ran[id];
    for (const id of Object.keys(k.sure)) if (!live.has(id)) delete k.sure[id];
    await secureSet(NAME, k); return k;
  };
  const next = last.then(() => (navigator.locks ? navigator.locks.request('gatecape-projects', run) as Promise<Kept> : run()));
  last = next.catch(() => {});
  return next.then((k) => { if (told) touched(); for (const g of [...changed]) g(); return k; });
}
/** Changes the projects, one change after the other, also between two windows. What changed goes to the other devices. */
export const change = (f: (k: Kept) => void): Promise<Kept> => alter((k) => {
  const was = structuredClone(k.projects);
  f(k);
  // What was changed goes through the same check as what comes from outside, so that a device never keeps what the others refuse.
  k.projects = k.projects.slice(0, PROJECTS_MAX).map((p) => { const r = readProject(p.id, p); if (r && p.v !== undefined) r.v = p.v; return r ?? was.find((o) => o.id === p.id); }).filter((p): p is Project => !!p);
  return stamp(was, k.projects, k.gone, pub);
});
/**
 * A command and where it runs, as this device knows them. A command that came by sync, or was changed by it, has another
 * one than the device keeps, and is shown as a whole before it runs: whoever holds another device of mine cannot have
 * a command of theirs run on my server by a press on a name that I know. `where` is the server's address in the SSH client.
 */
export const signOf = (c: Command, where: string): string => JSON.stringify([c.command, c.server, where]);
/** The command was read here, and allowed. */
export const allow = (c: Command, where: string): Promise<Kept> => alter((k) => { k.sure[c.id] = signOf(c, where); });
/** Keeps how a command went. A command that was changed or deleted meanwhile keeps nothing. */
export const keepRan = (c: Command, r: Ran): Promise<Kept> => alter((k) => {
  const now = k.projects.flatMap((p) => p.commands).find((x) => x.id === c.id);
  if (now && now.command === c.command && now.server === c.server) k.ran[c.id] = { ...r, out: r.out.slice(-OUT_KEPT) };
});

export const projectItems = async (): Promise<ToolItem[]> => { const k = await read(); return itemsOf(KIND, k.projects, k.gone, pub); };
/** Projects of another device of mine; the newest version of each wins. True: something changed. */
export async function takeProjects(items: ToolItem[]): Promise<boolean> {
  const mine = items.filter((i) => i.k === KIND);
  if (!mine.length) return false;
  let any = false;
  await alter((k) => {
    const was = new Map(k.projects.flatMap((p) => p.commands.map((c) => [c.id, c] as const)));
    const r = merge(k.projects, k.gone, mine, PROJECTS_MAX, (id, d) => readProject(id, d));
    k.projects = r.list; any = r.changed;
    // The result of a command that says something else now is not its result.
    for (const c of k.projects.flatMap((p) => p.commands)) { const o = was.get(c.id); if (o && (o.command !== c.command || o.server !== c.server)) delete k.ran[c.id]; }
  });
  if (any) arrived();
  return any;
}

// ---------- making ----------
export const newProject = (name: string): Project => ({ id: newId(), name, items: [], commands: [], envs: [{ id: newId(), name: 'Dev', colour: 'green', vars: [] }, { id: newId(), name: 'Prod', colour: 'grey', prod: true, vars: [] }] });
/** Links something to a project, or gives the link that is there already its present name. */
export function link(p: Project, kind: Kind, ref: string, name: string, env?: string): void {
  const had = p.items.find((i) => i.kind === kind && i.ref === ref && i.env === env), n = name.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 120);
  if (had) had.name = n; else if (p.items.length < ITEMS_MAX) p.items.push({ id: newId(), kind, ref, name: n, ...(env ? { env } : {}) });
}
/** Takes an environment out, with its links and commands. Nothing changes in the tools themselves. */
export function dropEnv(p: Project, env: string): void {
  p.envs = p.envs.filter((e) => e.id !== env); p.items = p.items.filter((i) => i.env !== env); p.commands = p.commands.filter((c) => c.env !== env);
}
/** The VPN profile of an environment: the first one that is linked to it, else the one of the whole project. */
export const vpnOf = (p: Project, env?: string): string | undefined => (p.items.find((i) => i.kind === 'vpn' && i.env === env) ?? p.items.find((i) => i.kind === 'vpn' && !i.env))?.ref;

// ---------- a suite against an environment ----------
/** The values an environment gives to a suite. A plain value never stands in for a secret of the suite: it would be shown, and go to any service. */
export const given = (s: Suite, e: Env): Var[] => e.vars.filter((v) => v.secret || !s.vars.some((x) => x.name === v.name && x.secret));
/** A suite as it runs against an environment: the values of the environment stand in place of the suite's own. */
export function against(s: Suite, e: Env | undefined): Suite {
  if (!e) return s;
  const own = given(s, e);
  return { ...s, vars: [...s.vars.filter((v) => !own.some((x) => x.name === v.name)), ...own] };
}
/** The values that were edited in a list opened with `base`, joined with what they became meanwhile elsewhere (the Tester keeps the Vault entry of a secret there). */
export function joinVars(base: Var[], mine: Var[], now: Var[]): Var[] {
  const at = (l: Var[], n: string) => l.find((v) => v.name === n), same = (a: Var, b?: Var) => !!b && a.value === b.value && !!a.secret === !!b.secret && a.vault === b.vault;
  return [...mine.flatMap((v) => (same(v, at(base, v.name)) ? now.filter((n) => n.name === v.name) : [v])), ...now.filter((n) => !at(base, n.name) && !at(mine, n.name))];
}
/** The environments a suite may run against: those of the projects it is linked to. */
export function envsFor(projects: Project[], suite: string): { project: Project; env: Env }[] {
  return projects.flatMap((p) => {
    const at = p.items.filter((i) => i.kind === 'suite' && i.ref === suite);
    return p.envs.filter((e) => at.some((i) => !i.env || i.env === e.id)).map((env) => ({ project: p, env }));
  });
}
export const isVar = (n: string) => VAR.test(n);

// ---------- which environment something belongs to ----------
export interface Mark { project: string; env: string; colour: Colour; prod: boolean }
/** The environment that something of a tool belongs to. In several of them the real one goes first, so that it is never taken for a harmless one. */
export function markOf(projects: Project[], kind: Kind, ref: string): Mark | null {
  let got: Mark | null = null;
  for (const p of projects) for (const i of p.items) {
    if (i.kind !== kind || i.ref !== ref || !i.env) continue;
    const e = p.envs.find((x) => x.id === i.env);
    if (e && (!got || (e.prod && !got.prod))) got = { project: p.name, env: e.name, colour: e.colour, prod: !!e.prod };
  }
  return got;
}
/** The projects as they are now, for everything on the screen that shows them; forgotten when nothing does. */
let shown: Kept | null = null, stopHearing = () => {};
const eyes = new Set<() => void>();
const again = () => { void read().then((k) => { if (!eyes.size) return; shown = k; for (const f of [...eyes]) f(); }); };
function watch(f: () => void): () => void {
  if (!eyes.size) { changed.add(again); stopHearing = onToolsArrived(again); again(); }
  eyes.add(f);
  return () => { eyes.delete(f); if (!eyes.size) { changed.delete(again); stopHearing(); shown = null; } };
}
/** Null: not read yet. */
export const useProjects = (): Kept | null => useSyncExternalStore(watch, () => shown);
