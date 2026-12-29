// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dbName } from '../lib/accounts';
import { addDays, dayKey, dayStart } from '../lib/calendar/dates';
import type { Conversation, Message } from '../lib/engine';
import { engine, useEngine } from '../lib/host';
import { dropEntries, loadTasks, onTasks, putEntries, setPrefs, taskEntries, taskPrefs } from '../lib/tasks/store';
import { dueText, inView, isList, isSmart, NAME_MAX, NOTE_MAX, planned, SMART, SMART_NAME, SORT_NAME, sorted, STEPS_MAX, tick, TITLE_MAX, LISTS_MAX, type Entry, type Repeat, type Smart, type Sort, type Step, type Task, type TaskList } from '../lib/tasks/tasks';
import { clock } from '../lib/time';
import { needAccount } from '../lib/guest';
import { Full } from './Full';
import { Avatar } from './Avatar';
import { I, Icon } from './icons';
import { convAvatar, convTitle } from './convNames';
import { go, onGo, takeTaskId } from './profileBus';
import { dateField, momentOf, timeField } from './Schedule';
import './tasks.css';

/**
 * Tasks, a tool in Apps: lists of things to do. My Day, Important and Planned gather tasks from all lists; "Tasks" is
 * the list that is always there, and the person makes more of their own. What a task is and which view shows it is in
 * lib/tasks; this file is the window. The tasks are kept encrypted on the device and travel only to the person's own
 * devices (lib/tasks/store.ts, through the engine).
 */
const T = {
  open: <circle cx="12" cy="12" r="8.500" />,
  done: <><circle cx="12" cy="12" r="8.500" fill="currentColor" /><path d="m8.300 12.300 2.600 2.600 4.900-5.300" stroke="var(--panel)" /></>,
  star: <path d="m12 3.800 2.550 5.200 5.700.800-4.150 4 1 5.700L12 16.800 6.900 19.500l1-5.700-4.150-4 5.700-.800z" />,
  starred: <path d="m12 3.800 2.550 5.200 5.700.800-4.150 4 1 5.700L12 16.800 6.900 19.500l1-5.700-4.150-4 5.700-.800z" fill="currentColor" />,
  day: <><rect x="3.500" y="5" width="17" height="15.500" rx="2.500" /><path d="M3.500 10h17M8 3v4M16 3v4" /></>,
  tasks: <path d="m4 6.500 1.500 1.500L8 5.500M4 12.500l1.500 1.500L8 11.500M4 18.500l1.500 1.500L8 17.500M11.500 7H20M11.500 13H20M11.500 19H20" />,
  list: <path d="M5 7h14M5 12h14M5 17h9" />,
  repeat: <path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H19M16 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H5M8 21l-3-3 3-3" />,
  note: <><path d="M6 4h12v16H6z" /><path d="M9 9h6M9 13h6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.500 4.500 4.500L19 7" />,
  grid: <><rect x="4" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500" /><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500" /><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500" /></>,
  rows: <path d="M4 6.500h16M4 12h16M4 17.500h16" />,
  person: <><circle cx="12" cy="8.500" r="3.700" /><path d="M4.500 20c.700-3.600 3.700-5.500 7.500-5.500s6.800 1.900 7.500 5.500" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="m3.500 7.500 8.500 6 8.500-6" /></>,
  chat: <path d="M4.500 5.500h15v10.500h-8l-4.500 3.500v-3.500h-2.500z" />,
};
const SMART_ICON: Record<Smart, ReactNode> = { myday: I.sun, important: T.star, planned: T.day, assigned: T.person, mail: T.mail, tasks: T.tasks };
type Given = { conv: Conversation; m: Message };
const giver = (g: Given) => (g.conv.kind === 'group' ? `${engine.nameOf(g.m.from)} in ${convTitle(g.conv)}` : engine.nameOf(g.m.from));
const REPEAT_TEXT: Record<Repeat, string> = { day: 'Every day', workdays: 'Monday to Friday', week: 'Every week', month: 'Every month', year: 'Every year' };
type Mode = 'grid' | 'list';
type Patch = Partial<Task> | ((t: Task) => Partial<Task>);
const key = (name: string) => `${dbName()}.tasks.${name}`;
const kept = (name: string, fallback: string) => { try { return localStorage.getItem(key(name)) ?? fallback; } catch { return fallback; } };
const keep = (name: string, v: string) => { try { localStorage.setItem(key(name), v); } catch { /* private mode */ } };
const remindText = (t: number, today: string) => `${dueText(dayKey(t), today)}, ${clock(t)}`;
const at9 = (day: number) => { const d = new Date(day); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9).getTime(); };

function useWide(): boolean {
  const q = '(min-width: 761px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), l = () => setWide(m.matches); m.addEventListener('change', l); return () => m.removeEventListener('change', l); }, []);
  return wide;
}

export default function Tasks({ guest = false, onClose }: { /** On the public page, with no account: tasks are drafts in the browser, and nobody can be given one. */ guest?: boolean; onClose: () => void }) {
  const wide = useWide(), version = useEngine();
  const [given, setGiven] = useState<Given[]>([]), [selGiven, setSelGiven] = useState<string | null>(null), [giving, setGiving] = useState<Task | null>(null);
  // The tasks of the chats are read from the chats each time something there changes: they are not copied.
  useEffect(() => { let on = true; engine.givenTasks().then((g) => on && setGiven(g)).catch(console.warn); return () => { on = false; }; }, [version]);
  const [n, setN] = useState(0), [ready, setReady] = useState(false), [error, setError] = useState<string | null>(null);
  const [view, setView] = useState(() => kept('view', 'myday'));
  // The order and Grid or List are the same on all the person's devices (the store keeps them); which list is open is not.
  const [picked, setPicked] = useState<Mode>('list'), [sort, setSort] = useState<Sort>('new');
  const [sel, setSel] = useState<string | null>(null), [showDone, setShowDone] = useState(false), [nav, setNav] = useState(false);
  const [naming, setNaming] = useState<string | null>(null), [adding, setAdding] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const today = dayKey(now), mode: Mode = wide ? picked : 'list';

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let on = true;
    const off = onTasks(() => setN((x) => x + 1));
    // Through the engine, so that it sends what changes here and forgets the tasks when the account leaves.
    engine.tasksStore().then(() => loadTasks()).then(() => { if (on) { setReady(true); setN((x) => x + 1); } void engine.askTasks().catch(() => {}); }).catch((e) => on && setError((e as Error).message));
    return () => { on = false; off(); };
  }, []);

  useEffect(() => { const p = taskPrefs(); if (p?.mode) setPicked(p.mode); if (p?.sort) setSort(p.sort); }, [n]);
  const { tasks, lists } = useMemo(() => {
    const all = taskEntries();
    return { tasks: all.filter((e): e is Task => !isList(e)), lists: all.filter(isList).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)) };
  }, [n]);
  const list = lists.find((l) => l.id === view);
  // A list that was deleted, here or on another device, is left for "Tasks".
  useEffect(() => { if (ready && !isSmart(view) && !list) setView('tasks'); }, [ready, view, !!list]);
  const choose = (v: string) => { setView(v); keep('view', v); setSel(null); setSelGiven(null); setNav(false); setNaming(null); };
  const show = (id: string) => {
    const t = taskEntries().find((e) => e.id === id);
    if (!t || isList(t)) return;
    setView(t.list && taskEntries().some((e) => e.id === t.list) ? t.list : 'tasks'); if (t.done) setShowDone(true); setSel(id);
  };
  // Opened for one task: from its reminder, or from the calendar.
  useEffect(() => { if (!ready) return; const open = () => { const id = takeTaskId(); if (id) show(id); }; open(); return onGo((g) => { if (g.to === 'tasks') open(); }); }, [ready]);

  const mine = tasks.filter((t) => inView(t, view, today)), open = mine.filter((t) => !t.done), done = sorted(mine.filter((t) => t.done), 'new').sort((a, b) => b.done! - a.done!);
  const groups = view === 'planned' ? planned(open, today) : [{ name: '', tasks: sorted(open, sort) }];
  const picked1 = sel ? tasks.find((t) => t.id === sel) : undefined;
  const theirs = given.filter((g) => !g.m.mine), pickedGiven = selGiven ? theirs.find((g) => g.m.id === selGiven) : undefined;
  const count = (v: string) => (v === 'assigned' ? theirs.filter((g) => !g.m.todo!.done).length : tasks.filter((t) => !t.done && inView(t, v, today)).length);
  const givenIn = (t: Task) => { const c = t.given && engine.conversations.get(t.given.conv); return c ? convTitle(c) : ''; };
  const listName = (t: Task) => (t.list ? lists.find((l) => l.id === t.list)?.name ?? 'Tasks' : 'Tasks');

  const run = (p: Promise<unknown>) => { setError(null); p.catch((e) => setError((e as Error).message)); };
  // Every change is made to the task as it is kept at that moment, not as this window last drew it.
  const fresh = (now: (id: string) => Entry | undefined, id: string) => { const e = now(id); return e && !isList(e) ? e : undefined; };
  const save = (t: Task, patch: Patch) => run(putEntries((now) => {
    const cur = fresh(now, t.id);
    if (!cur) return [];
    const next: Task = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) };
    for (const k of Object.keys(next) as (keyof Task)[]) if (next[k] === undefined) delete next[k];
    // A rhythm needs a day to count from.
    if (next.repeat && !next.due) next.due = today;
    return [next];
  }));
  const setDone = (t: Task, on: boolean) => {
    run(putEntries((now) => { const cur = fresh(now, t.id); return cur && !!cur.done !== on ? tick(cur, on, Date.now(), crypto.randomUUID()) : []; }));
    // Its card in the chat is ticked with it.
    if (t.given && engine.conversations.has(t.given.conv)) engine.tickGiven(t.given.conv, t.given.m, on).catch(console.warn);
  };
  const give = (t: Task, c: Conversation) => { setGiving(null); run(engine.giveTask(c.id, { title: t.title, due: t.due, note: t.note }).then((m) => save(t, { given: { conv: c.id, m } }))); };
  const tickGiven = (g: Given, on: boolean) => run(engine.tickGiven(g.conv.id, g.m.id, on));
  const leave = (g: Parameters<typeof go>[0]) => { onClose(); go(g); };
  const add = (title: string, extra: Partial<Task>) => {
    const t: Omit<Task, 'v'> = { id: crypto.randomUUID(), list: list ? list.id : '', title, at: Date.now(), ...(view === 'myday' ? { myDay: today } : {}), ...(view === 'important' ? { star: true as const } : {}), ...(view === 'planned' && !extra.due ? { due: today } : {}), ...extra };
    if (t.repeat && !t.due) t.due = today;
    run(putEntries([t]));
  };
  const remove = (t: Task) => { if (!confirm(`Delete "${t.title}"? This cannot be undone.`)) return; setSel(null); run(dropEntries([t.id])); };
  const newList = (name: string) => {
    setAdding(null);
    if (!name.trim()) return;
    if (lists.length >= LISTS_MAX) return setError(`There is room for ${LISTS_MAX} lists.`);
    const id = crypto.randomUUID();
    run(putEntries([{ id, l: true, name, at: Date.now() }]).then(() => choose(id)));
  };
  const rename = (l: TaskList, name: string) => { setNaming(null); if (name.trim() && name.trim() !== l.name) run(putEntries([{ ...l, name }])); };
  const dropList = (l: TaskList) => {
    const inside = tasks.filter((t) => t.list === l.id);
    if (!confirm(inside.length ? `Delete the list "${l.name}" with its ${inside.length === 1 ? 'task' : `${inside.length} tasks`}? This cannot be undone.` : `Delete the list "${l.name}"?`)) return;
    choose('tasks'); run(dropEntries([l.id, ...inside.map((t) => t.id)]));
  };
  const title = list ? list.name : isSmart(view) ? SMART_NAME[view] : 'Tasks';
  const row = { today, view, listName, givenIn, onOpen: (t: Task) => setSel(t.id), onDone: setDone, onStar: (t: Task) => save(t, (c) => ({ star: c.star ? undefined : true })) };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal tasks" data-ready={ready} data-view={view} data-mode={mode} data-nav={nav} onClick={(e) => e.stopPropagation()}>
        <aside className="tkside">
          <header>
            <b>Tasks</b>
            {!wide && <button className="round flat" aria-label="Close the lists" onClick={() => setNav(false)}><Icon d={I.close} /></button>}
          </header>
          <nav aria-label="Lists">
            {SMART.map((v) => <button key={v} name={`tk-${v}`} className={`tknav${view === v ? ' on' : ''}`} aria-current={view === v ? 'page' : undefined} onClick={() => choose(v)}><Icon d={SMART_ICON[v]} size={20} /><span className="grow">{SMART_NAME[v]}</span><i>{count(v) || ''}</i></button>)}
            <hr />
            {lists.map((l) => <button key={l.id} data-list={l.name} className={`tknav${view === l.id ? ' on' : ''}`} aria-current={view === l.id ? 'page' : undefined} onClick={() => choose(l.id)}><Icon d={T.list} size={20} /><span className="grow">{l.name}</span><i>{count(l.id) || ''}</i></button>)}
            {adding === null
              ? <button name="tk-newlist" className="tknav new" onClick={() => setAdding('')}><Icon d={T.plus} size={20} /><span className="grow">New list</span></button>
              : <form className="tknav new" onSubmit={(e) => { e.preventDefault(); newList(adding); }}><Icon d={T.list} size={20} /><input name="tk-listname" autoFocus maxLength={NAME_MAX} placeholder="Name of the list" value={adding} onChange={(e) => setAdding(e.target.value)} onBlur={() => newList(adding)} onKeyDown={(e) => { if (e.key === 'Escape') setAdding(null); }} /></form>}
          </nav>
        </aside>
        <section className="tkmain">
          <header>
            {!wide && <button className="round flat" name="tk-lists" aria-label="Lists" onClick={() => setNav(true)}><Icon d={I.menu} /></button>}
            <span className="tkmark" aria-hidden="true"><Icon d={isSmart(view) ? SMART_ICON[view] : T.list} size={24} /></span>
            {list && naming !== null
              ? <form className="grow" onSubmit={(e) => { e.preventDefault(); rename(list, naming); }}><input name="tk-rename" className="tktitle" autoFocus maxLength={NAME_MAX} value={naming} onChange={(e) => setNaming(e.target.value)} onBlur={() => rename(list, naming)} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null); }} /></form>
              : <h2 className="grow">{title}{view === 'myday' && <small>{new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</small>}</h2>}
            <Pop name="tk-more" label="More" icon={I.more} side="right">{(shut) => <>
              {view !== 'planned' && <><p className="tkhint">Sort by</p>{(Object.keys(SORT_NAME) as Sort[]).map((s) => <button key={s} role="menuitemradio" aria-checked={sort === s} name={`tk-sort-${s}`} onClick={() => { setSort(s); run(setPrefs({ sort: s })); shut(); }}>{SORT_NAME[s]}{sort === s && <Icon d={T.check} size={16} />}</button>)}</>}
              {list && <><hr /><button name="tk-renamelist" onClick={() => { setNaming(list.name); shut(); }}>Rename the list</button><button name="tk-droplist" className="danger" onClick={() => { shut(); dropList(list); }}>Delete the list</button></>}
              {view === 'planned' && <p className="tkhint">Planned tasks stand by their due day.</p>}
            </>}</Pop>
            {wide && <div className="seg" role="radiogroup" aria-label="View">
              {(['grid', 'list'] as Mode[]).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} name={`tk-${m}`} onClick={() => { setPicked(m); run(setPrefs({ mode: m })); }}><Icon d={m === 'grid' ? T.grid : T.rows} size={18} />{m === 'grid' ? 'Grid' : 'List'}</button>)}
            </div>}
            <Full app="tasks" wide />
            <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
          </header>
          {error && <p className="error small tkerr" role="alert">{error}</p>}
          {view !== 'assigned' && view !== 'mail' && <AddBar key={view} today={today} now={now} onAdd={add} />}
          <div className="tkbody">
            {mode === 'grid' && open.length > 0 && <div className="tkrow head" aria-hidden="true"><span /><span>Title</span><span>Due date</span><span>Reminder</span><span>Repeat</span><span /></div>}
            {groups.map((g) => <div key={g.name} className="tkgroup" role="list" aria-label={g.name || title}>
              {g.name && <h3 className={g.name === 'Earlier' ? 'late' : ''}>{g.name}<i>{g.tasks.length}</i></h3>}
              {g.tasks.map((t) => <Row key={t.id} t={t} mode={mode} on={sel === t.id} {...row} />)}
            </div>)}
            {view === 'assigned' && <>
              <div className="tkgroup" role="list" aria-label="Assigned to me">{theirs.filter((g) => !g.m.todo!.done).map((g) => <GivenRow key={g.m.id} g={g} today={today} on={selGiven === g.m.id} onOpen={() => setSelGiven(g.m.id)} onDone={(on) => tickGiven(g, on)} />)}</div>
              {theirs.some((g) => g.m.todo!.done) && <div className="tkgroup tkdone" role="list" aria-label="Completed">
                <button className="tkfold" name="tk-completed" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}><Icon d={I.chevron} size={18} /><b>Completed</b><i>{theirs.filter((g) => g.m.todo!.done).length}</i></button>
                {showDone && theirs.filter((g) => g.m.todo!.done).map((g) => <GivenRow key={g.m.id} g={g} today={today} on={selGiven === g.m.id} onOpen={() => setSelGiven(g.m.id)} onDone={(on) => tickGiven(g, on)} />)}
              </div>}
              {!theirs.some((g) => !g.m.todo!.done) && <p className="tkempty muted">Tasks that somebody gives you in a chat come here. To give one yourself, open a task and press "Give in a chat".</p>}
            </>}
            {ready && !open.length && view !== 'assigned' && <p className="tkempty muted">{view === 'mail' ? 'A letter that you star in Mail becomes a task here.' : view === 'myday' ? 'Your day is clear. Write a task above, or put one of any list into My Day.' : view === 'important' ? 'Tasks with a star come here.' : view === 'planned' ? 'Tasks with a due day come here.' : done.length ? 'Everything here is done.' : 'Nothing here yet. Write the first task above.'}</p>}
            {done.length > 0 && <div className="tkgroup tkdone" role="list" aria-label="Completed">
              <button className="tkfold" name="tk-completed" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}><Icon d={I.chevron} size={18} /><b>Completed</b><i>{done.length}</i></button>
              {showDone && done.map((t) => <Row key={t.id} t={t} mode={mode} on={sel === t.id} {...row} />)}
            </div>}
          </div>
        </section>
        {pickedGiven && <GivenDetail g={pickedGiven} today={today} onDone={(on) => tickGiven(pickedGiven, on)} onChat={() => leave({ to: 'message', conv: pickedGiven.conv.id, id: pickedGiven.m.id })} onClose={() => setSelGiven(null)} />}
        {picked1 && <Detail key={picked1.id} t={picked1} today={today} now={now} listName={picked1.mail ? 'Starred mail' : listName(picked1)} givenIn={givenIn(picked1)} onGive={() => (guest ? void needAccount('Giving a task to a person or a group works with a free GateCape account.') : setGiving(picked1))} onChat={() => picked1.given && leave({ to: 'message', conv: picked1.given.conv, id: picked1.given.m })} onMail={() => leave({ to: 'mail' })} onSave={(p) => save(picked1, p)} onDone={(on) => setDone(picked1, on)} onDelete={() => remove(picked1)} onClose={() => setSel(null)} />}
      </div>
      {giving && <div onClick={(e) => e.stopPropagation()}><PickChat onClose={() => setGiving(null)} onPick={(c) => give(giving, c)} /></div>}
    </div>
  );
}

// ---------- a small menu under its button ----------
function Pop({ name, label, icon, text, on, row, side, children }: { name: string; label: string; icon: ReactNode; /** Said next to the sign. */ text?: string; on?: boolean; /** A whole line of the task's page, not a round button. */ row?: boolean; side?: 'right'; children: (shut: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <span className={`tkpop${row ? ' row' : ''}${side ? ' right' : ''}`} ref={box}>
      <button type="button" name={name} className={`tkchip${on ? ' on' : ''}`} aria-label={text ? undefined : label} title={text ? undefined : label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d={icon} size={row ? 20 : 19} />{(text || row) && <span>{text || label}</span>}</button>
      {open && <div className="tkmenu" role="menu" aria-label={label}>{children(() => setOpen(false))}</div>}
    </span>
  );
}
function DueMenu({ value, today, set }: { value?: string; today: string; set: (d: string | undefined) => void }) {
  const t0 = dayStart(today), day = (n: number) => dayKey(addDays(t0, n));
  return <>
    {([['Today', 0], ['Tomorrow', 1], ['In a week', 7]] as const).map(([name, n]) => <button key={n} name={`tk-due-${n}`} onClick={() => set(day(n))}>{name}<small>{new Date(addDays(t0, n)).toLocaleDateString([], { weekday: 'short' })}</small></button>)}
    <label>Another day<input type="date" name="tk-due-date" value={value ?? ''} onChange={(e) => { if (Number.isFinite(dayStart(e.target.value))) set(e.target.value); }} /></label>
    {value && <><hr /><button name="tk-due-none" className="danger" onClick={() => set(undefined)}>No due date</button></>}
  </>;
}
function RemindMenu({ value, today, now, set }: { value?: number; today: string; now: number; set: (t: number | undefined) => void }) {
  const t0 = dayStart(today), later = new Date(now); later.setHours(later.getHours() + 3, 0, 0, 0);
  const from = new Date(value ?? at9(addDays(t0, 1)));
  const [d, setD] = useState(dateField(from)), [t, setT] = useState(timeField(from)), own = momentOf(d, t);
  const quick: [string, string, number][] = [...(dayKey(later) === today ? [['Later today', 'tk-rem-later', later.getTime()] as [string, string, number]] : []), ['Tomorrow', 'tk-rem-tomorrow', at9(addDays(t0, 1))], ['In a week', 'tk-rem-week', at9(addDays(t0, 7))]];
  return <>
    {quick.map(([name, id, at]) => <button key={id} name={id} onClick={() => set(at)}>{name}<small>{new Date(at).toLocaleDateString([], { weekday: 'short' })}, {clock(at)}</small></button>)}
    <form className="tkwhen" onSubmit={(e) => { e.preventDefault(); if (Number.isFinite(own)) set(own); }}>
      <label>Day<input type="date" name="tk-rem-date" value={d} onChange={(e) => setD(e.target.value)} required /></label>
      <label>Time<input type="text" name="tk-rem-time" inputMode="numeric" autoComplete="off" placeholder="22:31" maxLength={5} value={t} onChange={(e) => setT(e.target.value)} /></label>
      <button name="tk-rem-set" disabled={!Number.isFinite(own)}>Set</button>
    </form>
    {value !== undefined && <><hr /><button name="tk-rem-none" className="danger" onClick={() => set(undefined)}>No reminder</button></>}
  </>;
}
function RepeatMenu({ value, set }: { value?: Repeat; set: (r: Repeat | undefined) => void }) {
  return <>
    {(Object.keys(REPEAT_TEXT) as Repeat[]).map((r) => <button key={r} name={`tk-rep-${r}`} role="menuitemradio" aria-checked={value === r} onClick={() => set(r)}>{REPEAT_TEXT[r]}{value === r && <Icon d={T.check} size={16} />}</button>)}
    {value && <><hr /><button name="tk-rep-none" className="danger" onClick={() => set(undefined)}>Do not repeat</button></>}
  </>;
}

// ---------- the line for a new task ----------
function AddBar({ today, now, onAdd }: { today: string; now: number; onAdd: (title: string, extra: Partial<Task>) => void }) {
  const [title, setTitle] = useState(''), [due, setDue] = useState<string>(), [remind, setRemind] = useState<number>(), [repeat, setRepeat] = useState<Repeat>();
  // After a choice from one of the menus the writing goes on, and Enter adds the task.
  const field = useRef<HTMLInputElement>(null), on = (shut: () => void) => { shut(); field.current?.focus(); };
  const add = () => {
    if (!title.trim()) return;
    onAdd(title, { ...(due ? { due } : {}), ...(remind ? { remind } : {}), ...(repeat ? { repeat } : {}) });
    setTitle(''); setDue(undefined); setRemind(undefined); setRepeat(undefined);
  };
  return (
    <form className="tkadd" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="tkaddline"><span className="tkring" aria-hidden="true"><Icon d={title ? T.open : T.plus} size={22} /></span><input ref={field} name="tk-add" aria-label="Add a task" placeholder="Add a task" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" enterKeyHint="done" />{title.trim() && <button name="tk-addsave">Add</button>}</div>
      <div className="tkaddmore">
        <Pop name="tk-add-due" label="Due date" icon={T.day} on={!!due} text={due && dueText(due, today)}>{(shut) => <DueMenu value={due} today={today} set={(d) => { setDue(d); on(shut); }} />}</Pop>
        <Pop name="tk-add-remind" label="Remind me" icon={I.bell} on={!!remind} text={remind ? remindText(remind, today) : undefined}>{(shut) => <RemindMenu value={remind} today={today} now={now} set={(t) => { setRemind(t); on(shut); }} />}</Pop>
        <Pop name="tk-add-repeat" label="Repeat" icon={T.repeat} on={!!repeat} text={repeat && REPEAT_TEXT[repeat]}>{(shut) => <RepeatMenu value={repeat} set={(r) => { setRepeat(r); on(shut); }} />}</Pop>
      </div>
    </form>
  );
}

// ---------- one task in the list or the grid ----------
interface RowProps { t: Task; mode: Mode; on: boolean; today: string; view: string; listName: (t: Task) => string; givenIn: (t: Task) => string; onOpen: (t: Task) => void; onDone: (t: Task, on: boolean) => void; onStar: (t: Task) => void }
function Row({ t, mode, on, today, view, listName, givenIn, onOpen, onDone, onStar }: RowProps) {
  const late = !!t.due && !t.done && t.due < today, steps = t.steps ?? [], home = view === 'tasks' || view === 'mail' || !isSmart(view) ? '' : t.mail ? 'Starred mail' : listName(t), to = givenIn(t);
  const tickBtn = <button className="tktick" role="checkbox" aria-checked={!!t.done} aria-label={t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`} onClick={(e) => { e.stopPropagation(); onDone(t, !t.done); }}><Icon d={t.done ? T.done : T.open} size={24} /></button>;
  const star = <button className={`tkstar${t.star ? ' on' : ''}`} aria-pressed={!!t.star} aria-label={t.star ? 'Important. Press to take the star away' : 'Mark as important'} onClick={(e) => { e.stopPropagation(); onStar(t); }}><Icon d={t.star ? T.starred : T.star} size={21} /></button>;
  if (mode === 'grid') return (
    <div className={`tkrow${t.done ? ' done' : ''}${on ? ' on' : ''}`} role="listitem" data-task={t.title} onClick={() => onOpen(t)}>
      {tickBtn}
      <button className="tkname" onClick={(e) => { e.stopPropagation(); onOpen(t); }}>{t.title}{home && <small>{home}</small>}</button>
      <span className={late ? 'late' : ''} data-due={t.due ?? ''}>{t.due ? dueText(t.due, today) : ''}</span>
      <span>{t.remind ? remindText(t.remind, today) : ''}</span>
      <span>{t.repeat ? REPEAT_TEXT[t.repeat] : ''}</span>
      {star}
    </div>
  );
  const bits: ReactNode[] = [];
  if (home) bits.push(<span key="l">{home}</span>);
  if (t.mail?.from) bits.push(<span key="f"><Icon d={T.mail} size={14} /> {t.mail.from}</span>);
  if (to) bits.push(<span key="g"><Icon d={T.person} size={14} /> Given to {to}</span>);
  if (t.myDay === today && view !== 'myday') bits.push(<span key="m"><Icon d={I.sun} size={14} /> My Day</span>);
  if (steps.length) bits.push(<span key="s">{steps.filter((s) => s.done).length} of {steps.length}</span>);
  if (t.due) bits.push(<span key="d" className={late ? 'late' : ''} data-due={t.due}><Icon d={T.day} size={14} /> {dueText(t.due, today)}{t.repeat && <Icon d={T.repeat} size={13} />}</span>);
  if (t.remind) bits.push(<span key="r"><Icon d={I.bell} size={14} /> {remindText(t.remind, today)}</span>);
  if (t.note) bits.push(<span key="n" aria-label="Has a note"><Icon d={T.note} size={14} /></span>);
  return (
    <div className={`tkitem${t.done ? ' done' : ''}${on ? ' on' : ''}`} role="listitem" data-task={t.title} onClick={() => onOpen(t)}>
      {tickBtn}
      <button className="tkname" onClick={(e) => { e.stopPropagation(); onOpen(t); }}><span>{t.title}</span>{bits.length > 0 && <small>{bits}</small>}</button>
      {star}
    </div>
  );
}

// ---------- the page of one task ----------
function Detail({ t, today, now, listName, givenIn, onGive, onChat, onMail, onSave, onDone, onDelete, onClose }: { t: Task; today: string; now: number; listName: string; /** The chat it was given in, if that chat is still there. */ givenIn: string; onGive: () => void; onChat: () => void; onMail: () => void; onSave: (p: Patch) => void; onDone: (on: boolean) => void; onDelete: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(t.title), [note, setNote] = useState(t.note ?? ''), [step, setStep] = useState('');
  // What another device changed while this page is open is shown, unless the person is writing in that field.
  useEffect(() => setTitle(t.title), [t.title]);
  useEffect(() => setNote(t.note ?? ''), [t.note]);
  const steps = t.steps ?? [], mine = t.myDay === today;
  const setSteps = (f: (s: Step[]) => Step[]) => onSave((c) => { const s = f(c.steps ?? []); return { steps: s.length ? s : undefined }; });
  const addStep = () => { if (step.trim() && steps.length < STEPS_MAX) { const one = { id: crypto.randomUUID(), t: step }; setSteps((s) => [...s, one]); setStep(''); } };
  return (
    <aside className="tkdetail" aria-label="Task" data-detail={t.title}>
      <header>
        <button className="round flat" name="tk-back" aria-label="Close the task" onClick={onClose}><Icon d={I.back} /></button>
        <span className="grow small muted">{listName}</span>
        <button className="round flat" name="tk-delete" aria-label="Delete the task" onClick={onDelete}><Icon d={I.trash} size={20} /></button>
      </header>
      <div className="tkpage">
        <div className="tkcard">
          <div className={`tkhead${t.done ? ' done' : ''}`}>
            <button className="tktick" name="tk-done" role="checkbox" aria-checked={!!t.done} aria-label={t.done ? 'Mark as not done' : 'Mark as done'} onClick={() => onDone(!t.done)}><Icon d={t.done ? T.done : T.open} size={26} /></button>
            <input name="tk-title" aria-label="Task" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (title.trim() && title.trim() !== t.title) onSave({ title }); else setTitle(t.title); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <button className={`tkstar${t.star ? ' on' : ''}`} name="tk-star" aria-pressed={!!t.star} aria-label={t.star ? 'Important. Press to take the star away' : 'Mark as important'} onClick={() => onSave((c) => ({ star: c.star ? undefined : true }))}><Icon d={t.star ? T.starred : T.star} size={22} /></button>
          </div>
          {steps.map((s) => (
            <div key={s.id} className={`tkstep${s.done ? ' done' : ''}`} data-step={s.t}>
              <button className="tktick" role="checkbox" aria-checked={!!s.done} aria-label={s.done ? `Mark the step "${s.t}" as not done` : `Mark the step "${s.t}" as done`} onClick={() => setSteps((l) => l.map((x) => (x.id === s.id ? (s.done ? { id: x.id, t: x.t } : { ...x, done: true as const }) : x)))}><Icon d={s.done ? T.done : T.open} size={20} /></button>
              <span className="grow">{s.t}</span>
              <button className="round flat" aria-label={`Delete the step "${s.t}"`} onClick={() => setSteps((l) => l.filter((x) => x.id !== s.id))}><Icon d={I.close} size={16} /></button>
            </div>
          ))}
          {steps.length < STEPS_MAX && <form className="tkstep new" onSubmit={(e) => { e.preventDefault(); addStep(); }}><Icon d={T.plus} size={20} /><input name="tk-step" aria-label="Add a step" placeholder={steps.length ? 'Next step' : 'Add a step'} maxLength={TITLE_MAX} value={step} onChange={(e) => setStep(e.target.value)} onBlur={addStep} autoComplete="off" enterKeyHint="done" /></form>}
        </div>
        <div className="tkcard">
          <button name="tk-inmyday" className={`tkchip rowlike${mine ? ' on' : ''}`} aria-pressed={mine} onClick={() => onSave((c) => ({ myDay: c.myDay === today ? undefined : today }))}><Icon d={I.sun} size={20} /><span>{mine ? 'In My Day' : 'Add to My Day'}</span></button>
        </div>
        <div className="tkcard">
          <Pop row name="tk-remind" label="Remind me" icon={I.bell} on={!!t.remind} text={t.remind ? `Remind me ${remindText(t.remind, today)}` : undefined}>{(shut) => <RemindMenu value={t.remind} today={today} now={now} set={(x) => { onSave({ remind: x }); shut(); }} />}</Pop>
          <Pop row name="tk-due" label="Add a due date" icon={T.day} on={!!t.due} text={t.due ? `Due ${dueText(t.due, today)}` : undefined}>{(shut) => <DueMenu value={t.due} today={today} set={(d) => { onSave(d ? { due: d } : { due: undefined, repeat: undefined }); shut(); }} />}</Pop>
          <Pop row name="tk-repeat" label="Repeat" icon={T.repeat} on={!!t.repeat} text={t.repeat ? REPEAT_TEXT[t.repeat] : undefined}>{(shut) => <RepeatMenu value={t.repeat} set={(r) => { onSave({ repeat: r }); shut(); }} />}</Pop>
        </div>
        <div className="tkcard">
          {t.mail && <button name="tk-openmail" className="tkchip rowlike on" onClick={onMail}><Icon d={T.mail} size={20} /><span>{t.mail.from ? `A letter from ${t.mail.from}. Open Mail` : 'From a starred letter. Open Mail'}</span></button>}
          {t.given
            ? <button name="tk-givenchat" className="tkchip rowlike on" disabled={!givenIn} onClick={onChat}><Icon d={T.person} size={20} /><span>{givenIn ? `Given to ${givenIn}. Open the chat` : 'Given in a chat that is no longer here'}</span></button>
            : !t.mail && !t.done && <button name="tk-give" className="tkchip rowlike" onClick={onGive}><Icon d={T.person} size={20} /><span>Give in a chat</span></button>}
        </div>
        <div className="tkcard">
          <textarea name="tk-note" aria-label="Note" placeholder="Add a note" maxLength={NOTE_MAX} rows={4} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== (t.note ?? '')) onSave({ note: note.trim() || undefined }); }} />
        </div>
        <p className="small muted tkmade">{t.done ? `Done ${dueText(dayKey(t.done), today)}` : `Written down ${dueText(dayKey(t.at), today)}`}</p>
      </div>
    </aside>
  );
}

// ---------- tasks that others gave me in a chat ----------
function GivenRow({ g, today, on, onOpen, onDone }: { g: Given; today: string; on: boolean; onOpen: () => void; onDone: (on: boolean) => void }) {
  const t = g.m.todo!, late = !!t.due && !t.done && t.due < today;
  return (
    <div className={`tkitem${t.done ? ' done' : ''}${on ? ' on' : ''}`} role="listitem" data-task={t.title} onClick={onOpen}>
      <button className="tktick" role="checkbox" aria-checked={!!t.done} aria-label={t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`} onClick={(e) => { e.stopPropagation(); onDone(!t.done); }}><Icon d={t.done ? T.done : T.open} size={24} /></button>
      <button className="tkname" onClick={(e) => { e.stopPropagation(); onOpen(); }}><span>{t.title}</span><small><span><Icon d={T.person} size={14} /> {giver(g)}</span>{t.due && <span className={late ? 'late' : ''} data-due={t.due}><Icon d={T.day} size={14} /> {dueText(t.due, today)}</span>}{t.note && <span aria-label="Has a note"><Icon d={T.note} size={14} /></span>}</small></button>
      <span />
    </div>
  );
}
function GivenDetail({ g, today, onDone, onChat, onClose }: { g: Given; today: string; onDone: (on: boolean) => void; onChat: () => void; onClose: () => void }) {
  const t = g.m.todo!;
  return (
    <aside className="tkdetail" aria-label="Task" data-detail={t.title}>
      <header>
        <button className="round flat" name="tk-back" aria-label="Close the task" onClick={onClose}><Icon d={I.back} /></button>
        <span className="grow small muted">Assigned to me</span>
      </header>
      <div className="tkpage">
        <div className="tkcard"><div className={`tkhead${t.done ? ' done' : ''}`}>
          <button className="tktick" name="tk-done" role="checkbox" aria-checked={!!t.done} aria-label={t.done ? 'Mark as not done' : 'Mark as done'} onClick={() => onDone(!t.done)}><Icon d={t.done ? T.done : T.open} size={26} /></button>
          <b className="grow tkgiven">{t.title}</b>
        </div></div>
        <div className="tkcard">
          <p className="tkline"><Icon d={T.person} size={20} /><span>From {giver(g)}</span></p>
          {t.due && <p className={`tkline${!t.done && t.due < today ? ' late' : ''}`}><Icon d={T.day} size={20} /><span>Due {dueText(t.due, today)}</span></p>}
          {t.done && <p className="tkline"><Icon d={T.check} size={20} /><span>Done by {t.done.by === engine.me?.id ? 'you' : engine.nameOf(t.done.by)}</span></p>}
        </div>
        {t.note && <div className="tkcard"><p className="tknote">{t.note}</p></div>}
        <div className="tkcard"><button name="tk-givenchat" className="tkchip rowlike on" onClick={onChat}><Icon d={T.chat} size={20} /><span>Open the chat</span></button></div>
        <p className="small muted tkmade">Only the one who gave the task can change or delete it, in the chat.</p>
      </div>
    </aside>
  );
}

/** In which chat a task is given: a person or a group. */
function PickChat({ onClose, onPick }: { onClose: () => void; onPick: (c: Conversation) => void }) {
  const [q, setQ] = useState(''), f = q.trim().toLowerCase();
  const chats = [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !c.saved && !c.isChannel && !c.hidden && !c.request && (c.kind === 'group' || !c.userIds.some((u) => engine.blocked.has(u)))).sort((a, b) => b.lastAt - a.lastAt).filter((c) => convTitle(c).toLowerCase().includes(f));
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal sharepick tkpick" role="dialog" aria-label="Give the task in a chat" onClick={(e) => e.stopPropagation()}>
        <header><b>Give the task to</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <label className="search"><Icon d={I.search} size={18} /><input name="tk-chatsearch" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="convlist body">
          {chats.map((c) => <li key={c.id} data-chat={convTitle(c)} onClick={() => onPick(c)}><Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} /><div className="meta"><span className="title">{convTitle(c)}</span></div></li>)}
          {!chats.length && <li className="muted small">{f ? 'No chats found.' : 'No chats yet. Start one with a person or a group first.'}</li>}
        </ul>
        <p className="small muted tkpicknote">Everyone in the chat sees the task with its due day and note, and can tick it.</p>
      </div>
    </div>
  );
}
