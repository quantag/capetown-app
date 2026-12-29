// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { isGuest, needAccount } from '../lib/guest';
import { EXAMPLE, EXAMPLE_KNOWN } from '../lib/projects/example';
import { known as readKnown, type Known, type Thing } from '../lib/projects/known';
import type { Opened, Start } from '../lib/projects/start';
import {
  COLOURS, COMMANDS_MAX, COMMAND_MAX, ENVS_MAX, ITEMS_MAX, PROJECTS_MAX, VARS_MAX, change as changeKept, dropEnv, isVar, keepRan, link, newId, newProject, useProjects, vpnOf, webLink,
  type Command, type Env, type Item, type Kept, type Kind, type Project, type Ran, allow, isCommand, joinVars, plain, signOf,
} from '../lib/projects/store';
import { read as readTester, lastKey, type Kept as TesterKept } from '../lib/tester/store';
import { clock, dateTime } from '../lib/time';
import { onToolsArrived } from '../lib/tools/changed';
import { EnvSign } from './EnvTag';
import { I, Icon } from './icons';
import { ToolBox, TYPED, type Unsaved } from './ToolBox';
import './ssh.css';
import './sheet.css';
import './projects.css';

/**
 * Projects, a tool in Apps: what belongs together, in one place. A project has environments (Dev and Prod to begin
 * with), each with its own servers, VPN profile, databases and checks, and what the whole project shares: the
 * repository, a development server. Everything can be made from here, and is then in its own tool too, because a
 * project only links it (lib/projects/store.ts). Test suites and shell commands run against the chosen environment.
 *
 * Nothing connects and nothing runs by itself: each terminal, each run is a press, and the real environment is asked
 * for first. The windows of the other tools come from ./ProjectsInChats.tsx; the public page has none.
 */
type ToolWindow = LazyExoticComponent<ComponentType<Opened>>;
export type Windows = Record<Exclude<Kind, 'link'> | 'fm', ToolWindow> & { server: LazyExoticComponent<ComponentType<{ id?: string; via?: string; onSaved: (s: { id: string; name: string; user: string; host: string }) => void; onClose: () => void }>> };
type Over = { tool: keyof Omit<Windows, 'server'>; start: Start } | { tool: 'server'; id?: string; via?: string; env?: string };
type Page = { is: 'list' } | { is: 'one' } | { is: 'settings' } | { is: 'add'; env?: string } | { is: 'pick'; kind: Kind; env?: string } | { is: 'link'; env?: string } | { is: 'command'; env?: string; id?: string };

const P: Record<Kind | 'command' | 'mark' | 'play' | 'stop' | 'files', ReactNode> = {
  mark: <><rect x="3.500" y="4" width="7" height="6" rx="1.500" /><rect x="13.500" y="4" width="7" height="6" rx="1.500" /><rect x="8.500" y="14.500" width="7" height="6" rx="1.500" /><path d="M7 10v2.200h10V10M12 12.200v2.300" /></>,
  ssh: <><rect x="3" y="4.500" width="18" height="15" rx="2.500" /><path d="M7 9.500l3 2.500-3 2.500M12.500 15h4" /></>,
  vpn: <><path d="M12 3 4.500 6v5.500c0 4.300 3 8 7.500 9.500 4.500-1.500 7.500-5.200 7.500-9.500V6z" /><path d="M9 12.500v-2a3 3 0 0 1 6 0v2M8.500 12.500h7v4h-7z" /></>,
  db: <><ellipse cx="12" cy="6" rx="7.500" ry="3" /><path d="M4.500 6v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3v-6" /></>,
  git: <><circle cx="7" cy="5.500" r="2.200" /><circle cx="7" cy="18.500" r="2.200" /><circle cx="17" cy="9" r="2.200" /><path d="M7 7.700v8.600M17 11.200c0 3.300-3.500 3.600-6.500 4.300-1.500.400-2.600.800-3.200 1.600" /></>,
  suite: <><path d="M9 3.500h6M10 3.500v6L4.800 18a1.700 1.700 0 0 0 1.500 2.500h11.400a1.700 1.700 0 0 0 1.500-2.500L14 9.500v-6" /><path d="M7.500 15h9" /></>,
  check: <><rect x="3" y="4.500" width="18" height="12.500" rx="2.500" /><path d="M6.500 11h2.500l1.500-3 2.500 6 1.500-3h3M9 20.500h6" /></>,
  link: <><circle cx="12" cy="12" r="8.500" /><path d="M3.500 12h17M12 3.500c2.500 2.500 3.700 5.300 3.700 8.500S14.500 18 12 20.500C9.500 18 8.300 15.200 8.300 12S9.500 6 12 3.500z" /></>,
  command: <path d="m5 7 5 5-5 5M12.500 17.500H19" />,
  play: <path d="M7 4.500v15l12.500-7.500z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  files: <path d="M3.500 7.500a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
};
const COLOUR: Record<Kind | 'command', string> = { ssh: '#37506b', vpn: '#3b5a4a', db: '#336791', git: '#c8502c', suite: '#7a4fa3', check: '#1f7a55', link: '#2f6fb0', command: '#454f5b' };
/** The words for each kind: what it is, the button for a new one, the tool it is in. */
const WORD: Record<Kind, { one: string; fresh: string; tool: string }> = {
  ssh: { one: 'Server', fresh: 'New server', tool: 'the SSH client' }, vpn: { one: 'VPN', fresh: 'New VPN profile', tool: 'VPN' }, db: { one: 'Database', fresh: 'New database', tool: 'DB' },
  git: { one: 'Git repository', fresh: '', tool: 'Git' }, suite: { one: 'Test suite', fresh: 'New test suite', tool: 'the Tester' }, check: { one: 'Check: is it up?', fresh: 'New check', tool: 'the Monitor' }, link: { one: 'Web address', fresh: '', tool: '' },
};
const Sign = ({ kind }: { kind: Kind | 'command' }) => <span className="shmark" style={{ background: COLOUR[kind] }} aria-hidden="true"><Icon d={P[kind]} size={22} /></span>;
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" role="dialog" onClick={(e) => e.stopPropagation()}>{children}</div></div>;
const Box = (p: { name: string; onBack?: () => void; onClose: () => void; unsaved?: Unsaved | false | null; right?: ReactNode; children: ReactNode }) => <ToolBox back="proj-back" over="" box="prbox" full="projects" {...p} />;
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Asks for the sign-in on the public page. True: go on. */
const mayGo = (what: string): boolean => { if (!isGuest()) return true; void needAccount(what); return false; };

export default function Projects({ onClose, windows }: { onClose: () => void; windows?: Windows }) {
  const kept0 = useProjects(), guest = isGuest();
  /** On the public page the example is changed in this window only. */
  const [tried, setTried] = useState<Kept>(() => { const k = structuredClone(EXAMPLE); for (const r of Object.values(k.ran)) r.at = Date.now() - 3_600_000; return k; });
  const kept = guest ? tried : kept0;
  const [page, setPage] = useState<Page>({ is: 'list' }), [at, setAt] = useState<string | null>(null), [envAt, setEnvAt] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null), [over, setOver] = useState<Over | null>(null);
  const [things, setThings] = useState<Known | null>(guest ? EXAMPLE_KNOWN : null), [tests, setTests] = useState<TesterKept | null>(null);
  const live = useRef(true);
  const look = useCallback(() => { if (!isGuest()) { void readKnown().then((k) => { if (live.current) setThings(k); }, () => {}); void readTester().then((k) => { if (live.current) setTests(k); }, () => {}); } }, []);
  useEffect(() => { live.current = true; const off = onToolsArrived(look); return () => { live.current = false; off(); }; }, [look]);
  // Read at every page: another window of the app may have changed something in a tool.
  useEffect(look, [look, page]);

  const save = async (f: (k: Kept) => void) => {
    setErr(null);
    if (guest) { setTried((k) => { const n = structuredClone(k); f(n); return n; }); return; }
    try { await changeKept(f); } catch (e) { if (live.current) setErr(`Could not save: ${words(e)}`); throw e; }
  };
  const one = kept?.projects.find((p) => p.id === at) ?? null;
  const env = one?.envs.find((e) => e.id === envAt) ?? one?.envs[0];
  const alter = (f: (p: Project) => void) => save((k) => { const p = k.projects.find((x) => x.id === at); if (p) f(p); });
  const go = (id: string) => { setAt(id); setEnvAt(null); setPage({ is: 'one' }); setErr(null); };
  const home = () => { setPage({ is: 'one' }); setErr(null); };

  /** Over the project: another tool at one of its entries, or at its form for a new one. */
  const open = (o: Over) => { if (windows && mayGo('')) setOver(o); else if (guest) void needAccount('Your own servers, databases, repositories and tests open from a project with a free GateCape account.'); };
  /** The tool was closed: what it changed is shown, and a link gets the name the thing has now. */
  const closed = () => {
    setOver(null); look();
    if (!one) return;
    void readKnown().then((k) => {
      const now = (i: Item) => k[i.kind]?.find((t) => t.id === i.ref)?.name.slice(0, 120);
      if (one.items.some((i) => { const n = now(i); return n !== undefined && n !== i.name; })) return alter((p) => { for (const i of p.items) i.name = now(i) ?? i.name; });
    }).catch(() => {});
  };
  const linked = (kind: Kind, ref: string, name: string, to?: string) => alter((p) => link(p, kind, ref, name, to));
  const make = (kind: Kind, to?: string) => {
    if (kind === 'link') return setPage({ is: 'link', env: to });
    if (kind === 'ssh') return open({ tool: 'server', env: to, via: one ? vpnOf(one, to) : undefined });
    const done = (id: string, name: string) => { void linked(kind, id, name, to).then(() => { if (kind !== 'suite') { closed(); home(); } }, () => {}); if (kind === 'suite') home(); };
    open({ tool: kind, start: kind === 'git' ? { is: 'pick', done } : { is: 'add', done, ...(kind === 'suite' ? { env: to ?? env?.id } : {}) } });
  };

  let view: ReactNode;
  if (!kept) view = <Box name="Projects" onClose={onClose}><p className="small muted">…</p></Box>;
  else if (!one || page.is === 'list') view = <List kept={kept} err={err} onOpen={go} onClose={onClose} onNew={async (name) => { const p = newProject(name); await save((k) => { if (k.projects.length < PROJECTS_MAX) k.projects.push(p); }); go(p.id); }} />;
  else if (page.is === 'settings') view = <Settings p={one} err={err} onBack={home} onClose={onClose} onSave={async (n) => { await alter((p) => { const keep = new Set(n.envs.map((e) => e.id)); for (const e of [...p.envs]) if (!keep.has(e.id)) dropEnv(p, e.id); Object.assign(p, { name: n.name, note: n.note }); p.envs = n.envs.map((e) => ({ ...e, vars: p.envs.find((x) => x.id === e.id)?.vars ?? [] })); }); home(); }} onDelete={async () => { await save((k) => { k.projects = k.projects.filter((x) => x.id !== one.id); }); setPage({ is: 'list' }); setAt(null); }} />;
  else if (page.is === 'add') view = <Add p={one} env={one.envs.find((e) => e.id === page.env)} onBack={home} onClose={onClose} onKind={(k) => (k === 'command' ? setPage({ is: 'command', env: page.env }) : k === 'link' || k === 'git' ? make(k, page.env) : setPage({ is: 'pick', kind: k, env: page.env }))} />;
  else if (page.is === 'pick') view = <Pick p={one} kind={page.kind} env={one.envs.find((e) => e.id === page.env)} list={things?.[page.kind] ?? []} err={err} onNew={() => make(page.kind, page.env)} onPick={(t) => { void linked(page.kind, t.id, t.name, page.env).then(home, () => {}); }} onBack={() => setPage({ is: 'add', env: page.env })} onClose={onClose} />;
  else if (page.is === 'link') view = <LinkForm env={one.envs.find((e) => e.id === page.env)} onBack={() => setPage({ is: 'add', env: page.env })} onClose={onClose} onSave={async (url, name) => { await linked('link', url, name, page.env); home(); }} />;
  else if (page.is === 'command') view = <CommandForm p={one} c={one.commands.find((c) => c.id === page.id)} env={page.env} servers={things?.ssh ?? []} onBack={home} onClose={onClose} onSave={async (c) => { await save((k) => { const p = k.projects.find((x) => x.id === at); if (!p) return; const i = p.commands.findIndex((x) => x.id === c.id); if (i >= 0) p.commands[i] = c; else if (p.commands.length < COMMANDS_MAX) p.commands.push(c); const s = things?.ssh?.find((x) => x.id === c.server); if (s?.at) k.sure[c.id] = signOf(c, s.at); }); home(); }} onServer={() => open({ tool: 'server', env: page.env, via: vpnOf(one, page.env) })} onDelete={async (id) => { await alter((p) => { p.commands = p.commands.filter((x) => x.id !== id); }); home(); }} />;
  else view = <One key={one.id} p={one} env={env} things={things} tests={tests} ran={kept.ran} trusted={kept.sure} err={err} onEnv={setEnvAt} go={setPage} open={open} alter={alter} onBack={() => { setPage({ is: 'list' }); setErr(null); }} onClose={onClose} />;

  const Tool = over && over.tool !== 'server' && windows ? windows[over.tool] : null, Server = over?.tool === 'server' && windows ? windows.server : null;
  return <div data-projects={page.is} style={{ display: 'contents' }}>
    {view}
    {/* A press in a window that lies over this one is no press beside this one. */}
    {over && <div style={{ display: 'contents' }} data-over={over.tool}><Suspense fallback={null}>
      {Tool && over.tool !== 'server' && <Tool onClose={closed} start={over.start} />}
      {Server && over.tool === 'server' && <Server id={over.id} via={over.via} onClose={closed} onSaved={(s) => { if (!over.id) { void linked('ssh', s.id, s.name || `${s.user}@${s.host}`, over.env).catch(() => {}); if (page.is === 'pick') home(); } }} />}
    </Suspense></div>}
  </div>;
}

// ---------- the list ----------
function List({ kept, err, onOpen, onNew, onClose }: { kept: Kept; err: string | null; onOpen: (id: string) => void; onNew: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState<string | null>(null), n = kept.projects.length;
  return <Box name="Projects" onClose={onClose}>
    {err && <p className="error small" role="alert">{err}</p>}
    {!n && <div data-empty><p><b>Everything of a project in one place.</b></p><p>Its servers, VPN, databases, Git repository and tests, sorted by environment: Dev has its own, Prod has its own, and what both share is there once. Write it down here one time, and it is in the SSH client, DB, Git and the Tester too.</p></div>}
    <div className="shnew"><button name="proj-new" disabled={n >= PROJECTS_MAX} onClick={() => setName('')}><Icon d={I.plus} size={18} /> New project</button></div>
    {kept.projects.map((p) => <div key={p.id} className="shrow" data-project={p.name}><button className="rowbtn" name="proj-open" onClick={() => onOpen(p.id)}>
      <span className="shmark" style={{ background: '#3d55a5' }} aria-hidden="true"><Icon d={P.mark} size={22} /></span>
      <span className="grow"><span className="rowtitle">{p.name}</span><span className="small muted prsub">{p.items.length + p.commands.length === 1 ? '1 part' : `${p.items.length + p.commands.length} parts`}{p.note ? ` \u00b7 ${p.note}` : ''}</span></span>
      <span>{p.envs.slice(0, 3).map((e) => <EnvSign key={e.id} name={e.name} colour={e.colour} prod={e.prod} />)}</span>
    </button></div>)}
    <p className="small muted">{isGuest() ? 'An example to try. With a free GateCape account your projects are kept, and their parts open from here.' : 'Projects are the same on all your devices and travel end-to-end encrypted. They hold links to your servers and databases; passwords, keys and tokens are only in your Vault.'}</p>
    {name !== null && <Ask onClose={() => setName(null)}><form className="sxform" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void onNew(name.trim()).catch(() => {}); }}>
      <b>New project</b>
      <label>Name<input name="proj-name" autoFocus maxLength={60} placeholder="Web shop" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p className="small muted">It begins with two environments, Dev and Prod. You can rename them and add others.</p>
      <button name="proj-create" disabled={!name.trim()}>Create</button><button type="button" className="secondary" onClick={() => setName(null)}>Cancel</button>
    </form></Ask>}
  </Box>;
}

// ---------- one project ----------
type Going = { id: string; say: string } | null;
function One({ p, env, things, tests, ran, trusted, err, onEnv, go, open, alter, onBack, onClose }: {
  p: Project; env?: Env; things: Known | null; tests: TesterKept | null; ran: Kept['ran']; trusted: Kept['sure']; err: string | null; onEnv: (id: string) => void; go: (p: Page) => void; open: (o: Over) => void; alter: (f: (p: Project) => void) => Promise<void>; onBack: () => void; onClose: () => void;
}) {
  const [more, setMore] = useState<Item | null>(null), [sure, setSure] = useState<Command | null>(null), [going, setGoing] = useState<Going>(null), [seen, setSeen] = useState<string | null>(null), [gone, setGone] = useState<Record<string, Ran>>({}), [vars, setVars] = useState(false);
  const stop = useRef<(() => void) | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; const off = onLock(() => { if (isLocked()) { stop.current?.(); setSure(null); } }); return () => { live.current = false; off(); stop.current?.(); }; }, []);
  const thing = (i: Item): Thing | undefined => things?.[i.kind]?.find((t) => t.id === i.ref);
  /** Gone in its tool. Git's list is not known here, and a link is its own. */
  const lost = (i: Item) => !!things && i.kind !== 'git' && i.kind !== 'link' && !thing(i);
  const press = (i: Item) => {
    if (i.kind === 'link') { window.open(i.ref, '_blank', 'noopener,noreferrer'); return; }
    if (lost(i)) return setMore(i);
    open({ tool: i.kind, start: { is: 'open', id: i.ref } });
  };
  const here = (x: { env?: string }) => !x.env || x.env === env?.id;
  const vpn = env && vpnOf(p, env.id);
  const row = (i: Item) => {
    const t = thing(i), off = i.kind === 'ssh' && !!i.env && !!vpn && !!t && t.via !== vpn;
    return <div key={i.id} className="shrow" data-item={i.kind} data-name={t?.name ?? i.name}>
      <button className="rowbtn" name="proj-item" onClick={() => press(i)}><Sign kind={i.kind} />
        <span className="grow"><span className="rowtitle">{t?.name ?? i.name}</span>
          {lost(i) ? <span className="small prsub lost" data-lost>No longer in {WORD[i.kind].tool}</span>
            : <span className="small muted prsub">{t?.level && <i className="prdot" data-level={t.level} />}{t?.sub ?? (i.kind === 'link' ? i.ref.replace(/^https:\/\/|\/$/g, '') : WORD[i.kind].one)}{off && ' \u00b7 not through the VPN'}</span>}</span>
      </button>
      {i.kind === 'ssh' && !lost(i) && <button className="round flat" name="proj-files" aria-label={`Files of ${i.name}`} title="Files" onClick={() => open({ tool: 'fm', start: { is: 'open', id: i.ref } })}><Icon d={P.files} size={20} /></button>}
      <button className="round flat" name="proj-more" aria-label={`More for ${i.name}`} title="More" onClick={() => setMore(i)}><Icon d={I.more} size={20} /></button>
    </div>;
  };
  const part = (e: Env | undefined) => {
    const l = p.items.filter((i) => i.kind !== 'suite' && i.env === e?.id);
    return <section className="prpart" data-part={e?.name ?? 'all'} data-colour={e ? (e.prod ? 'prod' : e.colour) : undefined}>
      <h3><span>{e ? <>Only {e.name}</> : 'The whole project'}</span><button name="proj-add" onClick={() => go({ is: 'add', env: e?.id })}><Icon d={I.plus} size={16} /> Add</button></h3>
      {l.map(row)}
      {!l.length && <p className="small muted">{e ? `The servers, the VPN, the databases that are only for ${e.name}.` : 'What all environments share, such as the Git repository or a development server.'}</p>}
    </section>;
  };

  const run = async (c: Command) => {
    if (going) return;
    const { runCommand } = await import('../lib/projects/run');
    if (!live.current) return;
    setGoing({ id: c.id, say: 'Connecting…' }); setSeen(c.id); setGone((x) => { const n = { ...x }; delete n[c.id]; return n; });
    const r = runCommand(c, (say) => { if (live.current) setGoing({ id: c.id, say }); });
    let stopped = false;
    stop.current = () => { stopped = true; r.stop(); };
    const got = await r.done;
    stop.current = null;
    if (stopped) { if (live.current) setGoing(null); return; }
    await keepRan(c, got).catch(() => {});
    if (live.current) { setGoing(null); setGone((x) => ({ ...x, [c.id]: got })); }
  };
  /** Which environment a command touches: its own, or the one its server belongs to. A shared command on a real server is asked for too. */
  const realOf = (c: Command) => p.envs.find((e) => e.prod && (e.id === c.env || p.items.some((i) => i.kind === 'ssh' && i.ref === c.server && i.env === e.id)));
  const serverOf = (c: Command) => things?.ssh?.find((s) => s.id === c.server), whereOf = (c: Command) => serverOf(c)?.at ?? '';
  /** It was written or allowed on this device as it is now, and for this address. */
  const known = (c: Command) => trusted[c.id] === signOf(c, whereOf(c));
  const pressRun = (c: Command) => {
    if (isGuest()) { void needAccount('Commands run on your own servers with a free GateCape account.'); return; }
    if (!things) return;
    if (!serverOf(c)) { setSeen(c.id); setGone((x) => ({ ...x, [c.id]: { at: Date.now(), ok: false, ms: 0, out: '', error: 'Its server is no longer in the SSH client.' } })); return; }
    if (realOf(c) || !known(c)) setSure(c); else void run(c);
  };
  const suites = p.items.filter((i) => i.kind === 'suite' && here(i)), commands = p.commands.filter(here);
  const suiteRow = (i: Item) => {
    const t = thing(i), s = tests?.suites.find((x) => x.id === i.ref), l = s && tests?.last[lastKey(s.id, env?.id)], good = l ? s!.steps.filter((x) => l.steps[x.id]?.ok).length : 0, all = s?.steps.length ?? 0;
    return <div key={i.id} className="shrow" data-item="suite" data-name={t?.name ?? i.name}>
      <button className="rowbtn" name="proj-item" onClick={() => (lost(i) ? setMore(i) : open({ tool: 'suite', start: { is: 'open', id: i.ref, env: env?.id } }))}><Sign kind="suite" />
        <span className="grow"><span className="rowtitle">{t?.name ?? i.name}</span>{lost(i) ? <span className="small prsub lost" data-lost>No longer in the Tester</span> : l ? <span className={`small prsub ${good === all ? 'prgood' : 'prbad'}`} data-last>{good} of {all} passed {'\u00b7'} {when(l.at)}</span> : <span className="small muted prsub">{t?.sub ?? 'Test suite'}{env ? ` \u00b7 not run in ${env.name} yet` : ''}</span>}</span>
      </button>
      {!lost(i) && <button className="prrun" name="proj-runsuite" aria-label={`Run ${i.name}`} onClick={() => open({ tool: 'suite', start: { is: 'open', id: i.ref, env: env?.id, run: true } })}>Run</button>}
      <button className="round flat" name="proj-more" aria-label={`More for ${i.name}`} title="More" onClick={() => setMore(i)}><Icon d={I.more} size={20} /></button>
    </div>;
  };
  const commandRow = (c: Command) => {
    const now = going?.id === c.id, r = gone[c.id] ?? ran[c.id], server = things?.ssh?.find((s) => s.id === c.server), showing = seen === c.id && !now && r;
    return <div key={c.id} data-command={c.name}>
      <div className="shrow">
        <button className="rowbtn" name="proj-command" aria-expanded={!!showing} onClick={() => setSeen(seen === c.id ? null : c.id)}><Sign kind="command" />
          <span className="grow"><span className="rowtitle">{c.name}</span>{now ? <span className="small muted prsub" role="status">{going!.say}</span> : r ? <span className={`small prsub ${r.ok ? 'prgood' : 'prbad'}`} data-last={r.ok ? 'ok' : 'bad'}>{r.ok ? 'Passed' : r.status !== undefined ? `Failed with ${r.status}` : 'Did not run'} {'\u00b7'} {when(r.at)}</span> : <span className="small muted prsub">{server ? `On ${server.name}` : things ? 'Its server is no longer in the SSH client' : ''}</span>}</span>
        </button>
        {now ? <button className="prrun danger" name="proj-stop" onClick={() => stop.current?.()}>Stop</button> : <button className="prrun" name="proj-runcommand" aria-label={`Run ${c.name}`} disabled={!!going} onClick={() => pressRun(c)}>Run</button>}
        <button className="round flat" name="proj-editcommand" aria-label={`Change ${c.name}`} title="Change" disabled={now} onClick={() => go({ is: 'command', id: c.id, env: c.env })}><Icon d={I.edit} size={20} /></button>
      </div>
      {showing && <pre className="prout" data-out>{r.error ?? (r.out.trim() || '(nothing was printed)')}</pre>}
    </div>;
  };
  const real = sure && realOf(sure), at = sure && serverOf(sure);
  return <Box name={p.name} onBack={onBack} onClose={onClose} right={<button className="round flat" name="proj-settings" aria-label="Settings of the project" title="Settings of the project" onClick={() => go({ is: 'settings' })}><Icon d={I.settings} /></button>}>
    {err && <p className="error small" role="alert">{err}</p>}
    {p.note && <p className="small muted">{p.note}</p>}
    {p.envs.length > 0 && <div className="prtabs" role="tablist">{p.envs.map((e) => <button key={e.id} role="tab" name="proj-env" aria-selected={e.id === env?.id} data-colour={e.prod ? 'prod' : e.colour} onClick={() => { onEnv(e.id); setVars(false); }}>{e.name}</button>)}</div>}
    {env && part(env)}
    {part(undefined)}
    <section className="prpart" data-part="tests">
      <h3><span>Tests{env ? ` in ${env.name}` : ''}</span><button name="proj-addsuite" onClick={() => go({ is: 'pick', kind: 'suite' })}><Icon d={I.plus} size={16} /> Requests</button><button name="proj-addcommand" onClick={() => go({ is: 'command' })}><Icon d={I.plus} size={16} /> Command</button></h3>
      {suites.map(suiteRow)}{commands.map(commandRow)}
      {!suites.length && !commands.length && <p className="small muted">Requests to your service (a suite of the Tester, or a Postman collection opened there) and commands on a server. They run against the environment that is chosen above.</p>}
    </section>
    {env && <section className="prpart" data-part="vars">
      <h3><span>Values for tests in {env.name}</span><button name="proj-vars" aria-expanded={vars} onClick={() => setVars(!vars)}>{vars ? 'Done' : env.vars.length ? `${env.vars.length}, change` : 'Set'}</button></h3>
      {vars ? <Vars key={env.id} env={env} onSave={(base, v) => alter((x) => { const e = x.envs.find((y) => y.id === env.id); if (e) e.vars = joinVars(base, v, e.vars); })} /> : <p className="small muted">{env.vars.length ? env.vars.map((v) => (v.secret ? `${v.name}: in your Vault` : `${v.name}: ${v.value}`)).join(' \u00b7 ') : `The base address of ${env.name} and other values that the suites use as {{name}}.`}</p>}
    </section>}
    {more && <More i={more} p={p} lost={lost(more)} vpn={more.kind === 'ssh' && more.env === env?.id && !!vpn && thing(more)?.via !== vpn ? { id: vpn, name: things?.vpn?.find((v) => v.id === vpn)?.name ?? 'the VPN' } : null} onClose={() => setMore(null)} open={(o) => { setMore(null); open(o); }} onPress={() => { const i = more; setMore(null); press(i); }}
      onMove={(to) => { const i = more; setMore(null); void alter((x) => { x.items = x.items.filter((y) => y.id !== i.id); link(x, i.kind, i.ref, i.name, to); }).catch(() => {}); }}
      onRemove={() => { const i = more; setMore(null); void alter((x) => { x.items = x.items.filter((y) => y.id !== i.id); }).catch(() => {}); }} />}
    {sure && at && <Ask onClose={() => setSure(null)}>
      <b>Run “{sure.name}”{real && <> on <EnvSign name={real.name} colour={real.colour} prod /></>}?</b>
      {!known(sure) && <p className="small" data-unknown>This command, or its server, was written or changed on another of your devices. Read it before it runs from here.</p>}
      {real && <p className="small muted">This is production. What the command changes there is real.</p>}
      <p className="small muted" data-where>On {plain(at.name)}{at.name === at.at ? '' : ` (${plain(at.at ?? '')})`}:</p>
      <pre className="prout prwhole" data-whole>{sure.command}</pre>
      <button className={real ? 'danger' : ''} name={real ? 'proj-prodyes' : 'proj-runyes'} onClick={() => { const c = sure; setSure(null); void (known(c) ? Promise.resolve() : allow(c, whereOf(c))).then(() => run(c), (e) => { if (live.current) setGone((x) => ({ ...x, [c.id]: { at: Date.now(), ok: false, ms: 0, out: '', error: words(e) } })); }); }}>Run{real ? ` on ${real.name}` : ''}</button>
      <button className="secondary" name="proj-prodno" ref={calm} onClick={() => setSure(null)}>Cancel</button>
    </Ask>}
  </Box>;
}
/** The focus on Cancel, with a long command still shown from its beginning. */
const calm = (el: HTMLButtonElement | null) => el?.focus({ preventScroll: true });
const when = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? clock(t) : dateTime(t));

function More({ i, p, lost, vpn, open, onPress, onMove, onRemove, onClose }: { i: Item; p: Project; lost: boolean; /** The VPN of its environment, if the server does not go through it. */ vpn: { id: string; name: string } | null; open: (o: Over) => void; onPress: () => void; onMove: (env?: string) => void; onRemove: () => void; onClose: () => void }) {
  return <Ask onClose={onClose}>
    <b>{i.name}</b>
    {lost && <p className="small muted">It was deleted in {WORD[i.kind].tool}, here or on another of your devices. You can take it out of the project.</p>}
    {!lost && <button name="proj-moreopen" onClick={onPress}>{i.kind === 'ssh' ? 'Open a terminal' : 'Open'}</button>}
    {!lost && vpn && <button className="secondary" name="proj-usevpn" onClick={() => open({ tool: 'server', id: i.ref, via: vpn.id })}>Connect through {vpn.name}</button>}
    {!lost && (i.kind === 'ssh' || i.kind === 'db') && <button className="secondary" name="proj-edit" onClick={() => open(i.kind === 'ssh' ? { tool: 'server', id: i.ref } : { tool: 'db', start: { is: 'edit', id: i.ref } })}>Change its settings</button>}
    {[...(i.env ? [{ id: undefined, name: 'the whole project' }] : []), ...p.envs.filter((e) => e.id !== i.env)].map((e) => <button key={e.id ?? ''} className="secondary" name="proj-move" onClick={() => onMove(e.id)}>Move to {e.name}</button>)}
    <button className="secondary danger" name="proj-remove" onClick={onRemove}>Take out of the project</button>
    <button className="secondary" onClick={onClose}>Cancel</button>
    {!lost && i.kind !== 'link' && <p className="small muted">Taking it out does not delete it: it stays in {WORD[i.kind].tool}.</p>}
  </Ask>;
}

/** The plain values of an environment. A secret is only named here: the Tester asks for it at the first run and puts it in the Vault. */
function Vars({ env, onSave }: { env: Env; onSave: (base: Env['vars'], v: Env['vars']) => Promise<void> }) {
  const [list, setList] = useState(() => env.vars.map((v) => ({ ...v, key: v.name }))), next = useRef(0), base = useRef(env.vars);
  const put = (l: typeof list) => {
    setList(l);
    const names = new Set<string>(), ok = l.filter((v) => isVar(v.name) && !names.has(v.name) && !!names.add(v.name));
    const mine = ok.map(({ key: _k, ...v }) => v), was = base.current;
    base.current = mine;
    void onSave(was, mine).catch(() => {});
  };
  const free = () => { for (const n of ['base', ...Array.from({ length: VARS_MAX + 1 }, (_, i) => `name${i + 1}`)]) if (!list.some((v) => v.name === n)) return n; return ''; };
  return <div className="sxform" style={{ padding: '0 16px 14px' }}>
    {list.map((v, i) => <div key={v.key} className="prvar" data-var={v.name}>
      <input name="proj-varname" aria-label="Name" maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} defaultValue={v.name} readOnly={!!v.secret} onBlur={(e) => { const n = e.target.value.trim(); if (n === v.name) return; if (!isVar(n) || list.some((x) => x.name === n)) { e.target.value = v.name; return; } put(list.map((x, k) => (k === i ? { ...x, name: n } : x))); }} />
      {v.secret ? <span className="small muted">{v.vault ? 'In your Vault' : 'Asked for at the next run, then kept in your Vault'}</span> : <input name="proj-varvalue" aria-label={`Value of ${v.name}`} maxLength={4000} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={v.name === 'base' ? 'https://dev.example.com' : ''} defaultValue={v.value ?? ''} onBlur={(e) => { if (e.target.value !== (v.value ?? '')) put(list.map((x, k) => (k === i ? { ...x, value: e.target.value } : x))); }} />}
      <button type="button" className="round flat" name="proj-vardel" aria-label={`Delete ${v.name}`} onClick={() => put(list.filter((_, k) => k !== i))}><Icon d={I.trash} size={18} /></button>
    </div>)}
    <button type="button" className="secondary" name="proj-varadd" disabled={list.length >= VARS_MAX} onClick={() => put([...list, { name: free(), value: '', key: `new${next.current++}` }])}><Icon d={I.plus} size={16} /> Add a value</button>
    <p className="small muted">A suite writes them as {'{{base}}'}. Do not put a token or password here: mark it as a secret in the suite, and the Tester asks for the one of {env.name} at the first run and keeps it in your Vault.</p>
  </div>;
}

// ---------- adding ----------
const EACH: (Kind | 'command')[] = ['ssh', 'vpn', 'db', 'git', 'check', 'suite', 'command', 'link'];
function Add({ p, env, onKind, onBack, onClose }: { p: Project; env?: Env; onKind: (k: Kind | 'command') => void; onBack: () => void; onClose: () => void }) {
  const full = p.items.length >= ITEMS_MAX;
  return <Box name={`Add to ${env?.name ?? 'the whole project'}`} onBack={onBack} onClose={onClose}>
    {full && <p className="small muted">A project holds {ITEMS_MAX} parts.</p>}
    <div className="prkinds">{EACH.map((k) => <button key={k} name={`proj-kind-${k}`} disabled={k === 'command' ? p.commands.length >= COMMANDS_MAX : full} onClick={() => onKind(k)}><Sign kind={k} />{k === 'command' ? 'Command as a test' : WORD[k].one}</button>)}</div>
  </Box>;
}
function Pick({ p, kind, env, list, err, onNew, onPick, onBack, onClose }: { p: Project; kind: Kind; env?: Env; list: Thing[]; err: string | null; onNew: () => void; onPick: (t: Thing) => void; onBack: () => void; onClose: () => void }) {
  const [find, setFind] = useState(''), has = new Set(p.items.filter((i) => i.kind === kind && i.env === env?.id).map((i) => i.ref));
  const shown = useMemo(() => { const w = find.toLowerCase().split(/\s+/).filter(Boolean); return list.filter((t) => w.every((x) => `${t.name} ${t.sub}`.toLowerCase().includes(x))); }, [list, find]);
  return <Box name={`${WORD[kind].one.replace(/:.*/, '')} for ${env?.name ?? 'the whole project'}`} onBack={onBack} onClose={onClose}>
    {err && <p className="error small" role="alert">{err}</p>}
    <div className="shnew"><button name="proj-fresh" onClick={onNew}><Icon d={I.plus} size={18} /> {WORD[kind].fresh}</button></div>
    <p className="small muted">{list.length ? `A new one is in ${WORD[kind].tool} too. Or press one that is there already:` : `It is in ${WORD[kind].tool} too, on all your devices.`}</p>
    {list.length > 6 && <input name="proj-find" placeholder="Search" aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} />}
    {shown.map((t) => <div key={t.id} className="shrow" data-pick={t.name}><button className="rowbtn" name="proj-pick" disabled={has.has(t.id)} onClick={() => onPick(t)}><Sign kind={kind} /><span className="grow"><span className="rowtitle">{t.name}</span><span className="small muted prsub">{has.has(t.id) ? 'Added already' : t.sub}</span></span></button></div>)}
  </Box>;
}
function LinkForm({ env, onSave, onBack, onClose }: { env?: Env; onSave: (url: string, name: string) => Promise<void>; onBack: () => void; onClose: () => void }) {
  const [url, setUrl] = useState(''), [name, setName] = useState(''), [err, setErr] = useState<string | null>(null);
  const send = () => { const u = webLink(url); if (!u) return setErr('This is not a web address. Write it like example.org or https://example.org/page, with no password in it.'); void onSave(u, name.trim() || new URL(u).host).catch((e) => setErr(words(e))); };
  return <Box name={`Web address for ${env?.name ?? 'the whole project'}`} onBack={onBack} onClose={onClose} unsaved={!!(url || name) && TYPED}>
    <form className="sxform prform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label>Address<input name="proj-url" autoFocus inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={1000} placeholder="https://dev.example.com" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label>Name (optional)<input name="proj-urlname" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="proj-savelink">Add</button>
    </form>
  </Box>;
}
function CommandForm({ p, c, env, servers, onSave, onServer, onDelete, onBack, onClose }: { p: Project; c?: Command; env?: string; servers: Thing[]; onSave: (c: Command) => Promise<void>; onServer: () => void; onDelete: (id: string) => Promise<void>; onBack: () => void; onClose: () => void }) {
  // The servers of the project first; those of the environment before the others.
  const mine = p.items.filter((i) => i.kind === 'ssh').sort((a, b) => Number(b.env === env) - Number(a.env === env)).map((i) => i.ref), own = [...new Set(mine)].flatMap((r) => servers.filter((s) => s.id === r)), rest = servers.filter((s) => !mine.includes(s.id));
  const [f, setF] = useState({ name: c?.name ?? '', command: c?.command ?? '', server: c?.server ?? own[0]?.id ?? '', env: c ? c.env ?? '' : env ?? '' }), [first] = useState(f), [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!f.server && own[0]) setF((x) => ({ ...x, server: own[0].id })); }, [own[0]?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = () => {
    if (!f.command.trim()) return setErr('Please write the command.');
    if (!isCommand(f.command)) return setErr('The command holds a sign that cannot be seen, or that shows the rest in another order.');
    if (!f.server) return setErr('Please choose the server it runs on.');
    void onSave({ id: c?.id ?? newId(), name: f.name.trim() || f.command.trim().split('\n')[0].replace(/\t/g, ' ').slice(0, 60), command: f.command, server: f.server, ...(f.env ? { env: f.env } : {}) }).catch((e) => setErr(words(e)));
  };
  const opt = (s: Thing) => <option key={s.id} value={s.id}>{s.name}</option>;
  return <Box name={c ? 'Command' : 'New command'} onBack={onBack} onClose={onClose} unsaved={JSON.stringify(f) !== JSON.stringify(first) && TYPED}>
    <form className="sxform prform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label>Command<textarea name="proj-cmd" rows={4} autoFocus={!c} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={COMMAND_MAX} placeholder="cd shop && npm test" value={f.command} onChange={(e) => setF({ ...f, command: e.target.value })} /></label>
      <p className="small muted">It passes if it ends without an error (exit code 0). Do not write a password into it: the command is part of the project and not in your Vault.</p>
      <label>Runs on<select name="proj-cmdserver" value={f.server} onChange={(e) => setF({ ...f, server: e.target.value })}>
        <option value="" disabled>Choose a server</option>
        {own.length > 0 && <optgroup label="In this project">{own.map(opt)}</optgroup>}{rest.length > 0 && <optgroup label="Other servers">{rest.map(opt)}</optgroup>}
        {c && !servers.some((s) => s.id === c.server) && <option value={c.server}>A server that is no longer in the SSH client</option>}
      </select></label>
      {!servers.length && <button type="button" className="secondary" name="proj-cmdnew" onClick={onServer}>Add a server</button>}
      <label>Shown in<select name="proj-cmdenv" value={f.env} onChange={(e) => setF({ ...f, env: e.target.value })}><option value="">All environments</option>{p.envs.map((e) => <option key={e.id} value={e.id}>Only {e.name}</option>)}</select></label>
      <label>Name (optional)<input name="proj-cmdname" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="proj-savecommand">{c ? 'Save' : 'Add'}</button>
      {c && <button type="button" className="secondary sxdel" name="proj-delcommand" onClick={() => void onDelete(c.id).catch((e) => setErr(words(e)))}>Delete the command</button>}
    </form>
  </Box>;
}

// ---------- settings ----------
function Settings({ p, err, onSave, onDelete, onBack, onClose }: { p: Project; err: string | null; onSave: (n: { name: string; note?: string; envs: Env[] }) => Promise<void>; onDelete: () => Promise<void>; onBack: () => void; onClose: () => void }) {
  const [name, setName] = useState(p.name), [note, setNote] = useState(p.note ?? ''), [envs, setEnvs] = useState(p.envs), [bad, setBad] = useState<string | null>(null), [sure, setSure] = useState<'delete' | Env | null>(null);
  const put = (id: string, x: Partial<Env>) => setEnvs((l) => l.map((e) => (e.id === id ? { ...e, ...x } : e)));
  const typed = name !== p.name || note !== (p.note ?? '') || JSON.stringify(envs) !== JSON.stringify(p.envs);
  const send = () => {
    if (!name.trim()) return setBad('Please give the project a name.');
    if (envs.some((e) => !e.name.trim())) return setBad('Please give each environment a name.');
    if (new Set(envs.map((e) => e.name.trim().toLowerCase())).size !== envs.length) return setBad('Two environments have the same name.');
    void onSave({ name: name.trim(), note: note.replace(/\s+/g, ' ').trim() || undefined, envs: envs.map((e) => ({ ...e, name: e.name.trim() })) }).catch((e) => setBad(words(e)));
  };
  const count = (id: string) => p.items.filter((i) => i.env === id).length + p.commands.filter((c) => c.env === id).length;
  return <Box name="Settings of the project" onBack={onBack} onClose={onClose} unsaved={typed && TYPED}>
    <form className="sxform prform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label>Name<input name="proj-setname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Note (optional)<input name="proj-setnote" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <b>Environments</b>
      {envs.map((e) => <div key={e.id} className="prenv" data-colour={e.prod ? 'prod' : e.colour} data-setenv={e.name}>
        <div className="prvar"><input name="proj-envname" aria-label="Name of the environment" maxLength={30} value={e.name} onChange={(x) => put(e.id, { name: x.target.value })} />
          <label className="check" style={{ margin: 0 }}><input type="checkbox" name="proj-envprod" checked={!!e.prod} onChange={(x) => put(e.id, { prod: x.target.checked || undefined })} /> Production</label>
          <button type="button" className="round flat" name="proj-envdel" aria-label={`Delete ${e.name}`} title="Delete" onClick={() => (count(e.id) ? setSure(e) : setEnvs((l) => l.filter((x) => x.id !== e.id)))}><Icon d={I.trash} size={18} /></button></div>
        {e.prod ? <p className="small muted">Always red, and asked for before anything is run against it.</p> : <div className="prcol" role="group" aria-label="Colour">{COLOURS.map((c) => <button key={c} type="button" name="proj-colour" data-colour={c} aria-label={c} aria-pressed={e.colour === c} onClick={() => put(e.id, { colour: c })} />)}</div>}
      </div>)}
      <button type="button" className="secondary" name="proj-envadd" disabled={envs.length >= ENVS_MAX} onClick={() => setEnvs((l) => [...l, { id: newId(), name: l.some((e) => e.name === 'Staging') ? `Environment ${l.length + 1}` : 'Staging', colour: COLOURS[l.length % COLOURS.length], vars: [] }])}><Icon d={I.plus} size={16} /> Add an environment</button>
      {(bad ?? err) && <p className="error small" role="alert">{bad ?? err}</p>}
      <button name="proj-savesettings">Save</button>
      <button type="button" className="secondary sxdel" name="proj-delete" onClick={() => setSure('delete')}>Delete the project</button>
    </form>
    {sure && <Ask onClose={() => setSure(null)}>
      <b>{sure === 'delete' ? `Delete “${p.name}”?` : `Delete ${sure.name}?`}</b>
      <p className="small muted">{sure === 'delete' ? 'The project is deleted on all your devices, with its commands.' : `Its ${count(sure.id) === 1 ? 'one part goes' : `${count(sure.id)} parts go`} out of the project when you save.`} Your servers, databases, repositories and suites stay in their own tools.</p>
      <button className="danger" name="proj-deleteyes" onClick={() => { const s = sure; setSure(null); if (s === 'delete') void onDelete().catch((e) => setBad(words(e))); else setEnvs((l) => l.filter((x) => x.id !== s.id)); }}>Delete</button>
      <button className="secondary" autoFocus onClick={() => setSure(null)}>Cancel</button>
    </Ask>}
  </Box>;
}
