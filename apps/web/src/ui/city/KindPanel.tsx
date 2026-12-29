// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { houseAt, street, type Keeper, type Mine, type Standing } from '../../lib/city/houses';
import { COLOURS, KINDS, STARTS, fromText, kindNo, toText, type Group, type House } from '../../lib/city/house';
import { CITY_PATH } from '../../lib/citySite';
import { sfx } from '../../lib/gameSound';
import { APP_URL } from '../../lib/site';
import type { KindWorld, Tool } from './kind';
import type { CityView } from './view';
import type { World } from './world';
import './kind.css';

/**
 * What lies over the kind planet: the button at a free plot, the choice of the name on one's board, the bar with the
 * pieces while one builds, and what one may do at somebody else's house. It also asks the server which houses stand
 * where and hands them to the picture (ui/city/kind.ts). `keeper` is there only in an account; a visitor looks.
 */
const LIST_MS = 25_000, SAVE_MS = 1800, AGAIN_MS = 8000;
const GROUPS: [Group, string][] = [['walls', 'Walls'], ['roof', 'Roof'], ['floor', 'Floor'], ['home', 'Inside'], ['garden', 'Garden']];
const MODES: [Tool['mode'], string][] = [['put', 'Put'], ['lay', 'Row'], ['take', 'Remove'], ['turn', 'Turn'], ['paint', 'Paint']];
type Open = '' | 'name' | 'start' | 'mine' | 'report';

export default function KindPanel({ world: place, view, account, keeper, hand }: { world: World; view: CityView; account: boolean; keeper?: Keeper; hand: boolean }) {
  const world = place as KindWorld;
  const root = useRef<HTMLDivElement>(null), now = useRef(new Map<number, Standing>()), have = useRef(new Map<number, number>()), shut = useRef(new Set<number>());
  const [at, setAt] = useState<{ n: number; taken: boolean } | null>(null), [mine, setMine] = useState<Mine | null>(null), [quiet, setQuiet] = useState(false);
  const [open, setOpen] = useState<Open>(''), [building, setBuilding] = useState(false), [said, setSaid] = useState(''), [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<Tool>(world.tool), [group, setGroup] = useState<Group>('walls'), [bare, setBare] = useState(false), [pics, setPics] = useState<string[]>([]), [count, setCount] = useState(0);
  const [state, setState] = useState<'saved' | 'waits' | 'offline'>('saved'), [clash, setClash] = useState<{ v: number; body: string } | null>(null), [reported, setReported] = useState<number[]>([]);
  const say = useCallback((t: string) => { setSaid(t); if (t) sfx('nope'); }, []);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 5000); return () => clearTimeout(t); }, [said]);
  const boardOf = useCallback((h: Standing) => (h.name && keeper?.blocked(h.name) ? '' : h.name), [keeper]);

  // ---------- which houses stand where ----------
  const own = useRef<Mine['house']>(undefined), draft = useRef<House | null>(null);
  const refresh = useCallback(async () => {
    const s = await street(); if (!s) { setQuiet(true); return; }
    const next = new Map(s.houses.map((h) => [h.plot, h])); shut.current = new Set(s.shut);
    for (const n of now.current.keys()) if (!next.has(n) && !shut.current.has(n) && own.current?.plot !== n) { world.clear(n); have.current.delete(n); }
    for (const h of s.houses) world.show(h.plot, boardOf(h), null);
    for (const n of s.shut) { if (now.current.get(n)?.v) { world.clear(n); have.current.delete(n); } world.show(n, '', null); }
    now.current = next; for (const n of s.shut) next.set(n, { plot: n, v: 0, name: '' });
  }, [world, boardOf]);
  useEffect(() => {
    let gone = false, asking = 0; world.onPlot(setAt);
    const list = () => { if (!document.hidden) void refresh().catch(() => { /* asked again soon */ }); };
    list(); const t = setInterval(list, LIST_MS);
    // The houses themselves, the nearest first, two at a time; one that was changed meanwhile is asked for again.
    const fetchNext = () => {
      if (gone || document.hidden || asking >= 2) return;
      const old = [...have.current].filter(([n, v]) => (now.current.get(n)?.v ?? v) !== v).map(([n]) => n), n = [...world.wanted(), ...old].find((k) => !shut.current.has(k) && !busyWith.has(k) && now.current.has(k) && !(own.current?.plot === k && draft.current));
      if (n === undefined) return;
      asking++; busyWith.add(n);
      void houseAt(n).then((h) => { if (gone) return; if (h && !(own.current?.plot === n && draft.current)) { const s = now.current.get(n); have.current.set(n, h.v); if (s) { s.v = h.v; world.show(n, boardOf(s), h.house); } } }, () => {}).finally(() => { asking--; setTimeout(() => busyWith.delete(n), 1500); });
    };
    const busyWith = new Set<number>(), f = setInterval(fetchNext, 250);
    return () => { gone = true; clearInterval(t); clearInterval(f); world.onPlot(() => {}); };
  }, [world, refresh, boardOf]);

  // ---------- my own ----------
  // Near my house that shows no name the others are not told where I am, whether I build or not. A name that is chosen but
  // can't be shown, because my profile is not public, is none.
  useEffect(() => { world.hush = !keeper ? 0 : !mine ? -1 : mine.house && !(mine.house.showName && mine.name) ? mine.house.plot : 0; }, [world, keeper, mine]);
  const know = useCallback((m: Mine) => { own.current = m.house; setMine(m); }, []);
  useEffect(() => {
    if (!keeper || mine) return;
    const ask = () => void keeper.mine().then(know).catch(() => { /* once more in a moment */ }); ask(); const t = setInterval(ask, AGAIN_MS); return () => clearInterval(t);
  }, [keeper, know, mine]);
  const saver = useRef<{ timer: ReturnType<typeof setTimeout> | undefined; on: boolean; dirty: boolean }>({ timer: undefined, on: false, dirty: false });
  const stop = useCallback(() => {
    world.build(0, null); setBuilding(false); setOpen(''); root.current?.closest('.city')?.removeAttribute('data-building');
  }, [world]);
  const save = useCallback(async () => {
    const s = saver.current, h = own.current; clearTimeout(s.timer);
    if (!keeper || !h || !draft.current || !s.dirty || s.on) return;
    s.on = true; s.dirty = false; const body = toText(draft.current);
    try {
      const r = await keeper.save(h.v, body);
      if ('changed' in r) { s.dirty = true; setClash(r.changed); return; }
      h.v = r.v; h.body = body; have.current.set(h.plot, r.v); const st = now.current.get(h.plot); if (st) st.v = r.v; setState(s.dirty ? 'waits' : 'saved');
      if (s.dirty) s.timer = setTimeout(() => void save(), SAVE_MS);
    } catch (e: any) {
      s.dirty = true;
      // Taken down, or given back on another device: nothing can be saved there any more.
      if (e?.status === 404 || e?.status === 403) { s.dirty = false; draft.current = null; stop(); say(e.message); void keeper.mine().then(know).catch(() => {}); void refresh().catch(() => {}); } else { setState('offline'); s.timer = setTimeout(() => void save(), AGAIN_MS); }
    } finally { s.on = false; }
  }, [keeper, know, refresh, say, stop]);
  const changed = useCallback((h: House) => { draft.current = h; setCount(h.size); sfx('place'); const s = saver.current; s.dirty = true; setState('waits'); clearTimeout(s.timer); s.timer = setTimeout(() => void save(), SAVE_MS); }, [save]);
  // What is not saved yet goes out when one leaves, and holds back a reload by itself.
  useEffect(() => {
    const flush = () => { if (document.hidden) void save(); }, hold = (e: Event) => { if (saver.current.dirty || saver.current.on) { void save(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', flush); window.addEventListener('beforeunload', hold); window.addEventListener('gatecape-reload', hold);
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('beforeunload', hold); window.removeEventListener('gatecape-reload', hold); void save(); world.build(0, null); };
  }, [save, world]);

  const start = useCallback((h: House) => {
    const m = own.current; if (!m) return;
    draft.current = h; world.build(m.plot, h, changed, say, () => sfx('move')); draft.current = new Map(h); setCount(h.size); setBuilding(true); setOpen(''); setBare(false); root.current?.closest('.city')?.setAttribute('data-building', '1');
    void world.pictures().then(setPics);
  }, [world, changed, say]);
  const end = () => { void save(); const m = own.current; stop(); if (m && draft.current) { have.current.set(m.plot, m.v); if (!now.current.has(m.plot)) now.current.set(m.plot, { plot: m.plot, v: m.v, name: m.showName ? mine?.name ?? '' : '' }); world.show(m.plot, m.showName ? mine?.name ?? '' : '', new Map(draft.current)); if (!saver.current.dirty && !saver.current.on) draft.current = null; } sfx('door'); };
  const choose = (t: Partial<Tool>) => { const n = { ...world.tool, ...t }; world.tool = n; setTool(n); sfx('tap'); };
  const attempt = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); try { await f(); } catch (e: any) { say(e?.message ?? 'That did not work. Try once more.'); if (keeper) void keeper.mine().then(know).catch(() => {}); void refresh().catch(() => {}); } finally { setBusy(false); } };
  const take = (n: number, showName: boolean) => attempt(async () => {
    const { v } = await keeper!.take(n, showName), m: Mine = { ...mine!, house: { plot: n, v, body: '', showName } }; know(m);
    const name = showName ? mine!.name : ''; now.current.set(n, { plot: n, v, name }); have.current.set(n, v); world.show(n, name, new Map()); setOpen('start'); sfx('win');
  });
  // As it stands now: another device of mine may have built since.
  const goOn = () => void attempt(async () => { if (saver.current.dirty && draft.current) { start(draft.current); return; } const m = await keeper!.mine(); know(m); if (m.house) start(fromText(m.house.body)); });
  const begin = (id: string) => { const h = STARTS.find((q) => q.id === id)!.make(); start(h); if (h.size) changed(new Map(h)); else choose({ mode: 'lay', kind: kindNo('timber'), colour: 1 }); };
  const giveBack = () => { if (!confirm('Give the plot back? Your house is gone for good, and somebody else can build there.')) return; void attempt(async () => { await keeper!.leave(); const n = own.current!.plot; saver.current.dirty = false; draft.current = null; know({ ...mine!, house: undefined }); now.current.delete(n); have.current.delete(n); world.clear(n); setOpen(''); }); };
  const showName = (on: boolean) => attempt(async () => { const h = own.current!; h.showName = on; know({ ...mine!, house: h }); try { await keeper!.name(on); } catch (e) { h.showName = !on; know({ ...mine!, house: h }); throw e; } const name = on ? mine!.name : '', s = now.current.get(h.plot); if (s) s.name = name; world.show(h.plot, name, null); });

  // The bar covers the lower part of the picture: what one builds moves up into the rest of it.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current, m = own.current; if (!building || !el || !m) return;
    const city = el.closest<HTMLElement>('.city'), most = { h: 0 }, over = (h: number, first = false) => { city?.style.setProperty('--kdbar', `${h}px`); if (h <= most.h) return; /* a lower bar leaves the picture where it is */ most.h = h; view.lift(h + 12, first ? world.middle(m.plot) : undefined); };
    let was = el.offsetHeight; over(was, true);
    const size = new ResizeObserver(() => { if (Math.abs(el.offsetHeight - was) > 2) { was = el.offsetHeight; over(was); } }); size.observe(el);
    return () => { size.disconnect(); view.lift(0); };
  }, [building, view, world]);
  // R turns what comes next, Z takes the last step back.
  useEffect(() => {
    if (!building) return;
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || keeper?.locked() || root.current?.closest('.city')?.hasAttribute('inert') || (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) return; if (e.code === 'KeyR') choose({ turn: (world.tool.turn + 1) % 4 }); else if (e.code === 'KeyZ' && world.undo()) sfx('undo'); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [building, world, keeper]);

  const house = mine?.house, here = at && now.current.get(at.n), atMine = !!house && at?.n === house.plot, walkTo = (n: number) => { const [x, z] = world.front(n); view.walk(x, z); setOpen(''); };
  const kinds = KINDS.map((k, i) => ({ k, i })).filter((q) => q.k.group === group), puts = tool.mode === 'put' || tool.mode === 'lay', plain = puts && KINDS[tool.kind].plain;
  if (quiet) return null;
  return (
    <div ref={root} className="kind" data-kind={building ? 'build' : open || 'look'} data-plot={at?.n ?? ''} data-saved={state}>
      {said && <p className="kdsaid" role="status">{said}</p>}
      {clash && <div className="kdcard" role="dialog" aria-label="Changed on another device"><h2>Changed on another device</h2><p>Your house was changed somewhere else meanwhile. Which one stays?</p><div className="kdrow">
        <button type="button" name="kdkeep" onClick={() => { own.current!.v = clash.v; setClash(null); saver.current.dirty = true; void save(); }}>This one</button>
        <button type="button" name="kdother" className="quiet" onClick={() => { const h = own.current!; h.v = clash.v; h.body = clash.body; saver.current.dirty = false; setClash(null); setState('saved'); have.current.set(h.plot, h.v); if (building) start(fromText(clash.body)); else { draft.current = null; world.show(h.plot, h.showName ? mine!.name : '', fromText(clash.body)); } }}>The other one</button></div></div>}
      {!building && !open && !clash && <div className="kdbar">
        {house && !atMine && <button type="button" className="cybtn" name="kdhome" onClick={() => walkTo(house.plot)}>My house</button>}
        {atMine && <><button type="button" className="kdgo" name="kdbuild" disabled={busy} onClick={goOn}>Build</button><button type="button" className="cybtn" name="kdmine" onClick={() => setOpen('mine')}>My plot</button></>}
        {at && !at.taken && !account && <a className="kdgo" href={`${APP_URL}${CITY_PATH}`}>Sign in to build here</a>}
        {at && !at.taken && keeper && mine && !house && (mine.removed ? <p className="kdnote">A moderator took your house down: {(keeper.reasons.find((r) => r.id === mine.removed!.reason)?.label ?? 'Something else').toLowerCase()}. You can build again from {new Date(mine.removed.until).toLocaleDateString()}.</p>
          : mine.fresh ? <p className="kdnote">A new account can't build yet. Come back in a few days.</p>
          : <button type="button" className="kdgo" name="kdtake" onClick={() => setOpen('name')}>Build here</button>)}
        {at?.taken && !atMine && keeper && here && here.v > 0 && !reported.includes(at.n) && <button type="button" className="cybtn kdsmall" name="kdreport" onClick={() => setOpen('report')}>Report</button>}
      </div>}
      {open === 'name' && at && mine && <div className="kdcard" role="dialog" aria-label="The name on your board"><h2>Plot {at.n}</h2>
        {mine.name ? <><p>A board stands in front of your house. What should it say?</p><div className="kdlist">
          <button type="button" name="kdnamed" disabled={busy} onClick={() => void take(at.n, true)}><b>Show {mine.name}</b><span>Everybody sees it, also people without an account.</span></button>
          <button type="button" name="kdunnamed" disabled={busy} onClick={() => void take(at.n, false)}><b>Show no name</b><span>The board says "House {at.n}".</span></button></div></>
          : <><p>The board will say "House {at.n}". It can show your @username only while your profile is public.</p><div className="kdrow"><button type="button" name="kdunnamed" disabled={busy} onClick={() => void take(at.n, false)}>Take this plot</button></div></>}
        <p className="kdsub">Everybody can see the house. It stays while you are away. You can change your mind about the name later.</p><button type="button" className="kdx" aria-label="Close" onClick={() => setOpen('')}>×</button></div>}
      {open === 'start' && <div className="kdcard" role="dialog" aria-label="How to begin"><h2>The plot is yours</h2><p>Build your house yourself, piece by piece, or take a ready one and change it as you like.</p><div className="kdlist">{STARTS.map((s) => <button type="button" key={s.id} name={`kdstart-${s.id}`} data-own={s.id === 'empty' || undefined} onClick={() => begin(s.id)}><b>{s.id === 'empty' ? 'Build it myself' : `Start from a ${s.name.toLowerCase()}`}</b>{s.id === 'empty' && <span>You begin with an empty lawn.</span>}</button>)}</div></div>}
      {open === 'mine' && house && <div className="kdcard" role="dialog" aria-label="My plot"><h2>Plot {house.plot}</h2>
        {mine.name ? <label className="kdcheck"><input type="checkbox" name="kdshow" checked={house.showName} disabled={busy} onChange={(e) => void showName(e.target.checked)} /><span>Show {mine.name} on the board. Everybody sees it, also people without an account.</span></label> : <p>The board says "House {house.plot}". It can show your @username only while your profile is public.</p>}
        <div className="kdrow"><button type="button" className="quiet" name="kdleave" disabled={busy} onClick={giveBack}>Give the plot back</button></div><button type="button" className="kdx" aria-label="Close" onClick={() => setOpen('')}>×</button></div>}
      {open === 'report' && at && here && keeper && <div className="kdcard" role="dialog" aria-label="Report this house"><h2>Report this house</h2><p>What is wrong with it? A moderator sees the house as it is now. Its owner is not told who reported.</p><div className="kdlist">{keeper.reasons.map((r) => <button type="button" key={r.id} name={`kdreason-${r.id}`} disabled={busy} onClick={() => void attempt(async () => { await keeper.report(at.n, have.current.get(at.n) ?? here.v, r.id); setReported((l) => [...l, at.n]); setOpen(''); setSaid('Thank you. A moderator will look at it.'); })}><b>{r.label}</b></button>)}</div><button type="button" className="kdx" aria-label="Close" onClick={() => setOpen('')}>×</button></div>}
      {building && <div ref={bar} className="kdtools">
        <div className="kdmodes">
          {MODES.map(([m, t]) => <button type="button" key={m} name={`kd-${m}`} aria-pressed={tool.mode === m} onClick={() => choose({ mode: m })}>{t}</button>)}
          <i />
          <div className="kdside">{puts && <button type="button" name="kdturn" title="Turn the next piece (R)" onClick={() => choose({ turn: (tool.turn + 1) % 4 })}><span className="kdarrow" style={{ transform: `rotate(${-tool.turn * 90}deg)` }}>↓</span> Facing</button>}
          <button type="button" name="kdundo" title="Take the last step back (Z)" onClick={() => { if (world.undo()) sfx('undo'); }}>Undo</button>
          <button type="button" name="kdroof" aria-pressed={bare} onClick={() => { world.open = !bare; setBare(!bare); sfx('slide'); }}>Look inside</button></div>
          <span className="kdcount" role="status">{state === 'saved' ? 'Saved' : state === 'offline' ? 'Not saved yet' : 'Saving…'} · {count}</span>
          <button type="button" className="kddone" name="kddone" onClick={end}>Done</button>
        </div>
        {tool.mode === 'lay' && <p className="kdhint">{hand ? 'Tap' : 'Click'} two corners: a row, or the walls of a room.</p>}
        {puts && <><div className="kdgroups" role="tablist">{GROUPS.map(([g, t]) => <button type="button" role="tab" key={g} name={`kdgroup-${g}`} aria-selected={group === g} onClick={() => { setGroup(g); sfx('tap'); }}>{t}</button>)}</div>
          <div className="kdkinds">{kinds.map(({ k, i }) => <button type="button" key={k.id} data-piece={k.id} aria-pressed={tool.kind === i} onClick={() => choose({ kind: i, colour: k.colour })}>{pics[i] ? <img src={pics[i]} width={48} height={48} alt="" /> : <span className="kdblank" />}{k.name}</button>)}</div></>}
        {(puts || tool.mode === 'paint') && !plain && <div className="kdcolours">{COLOURS.map(([name, hex], i) => <button type="button" key={name} aria-label={name} title={name} aria-pressed={tool.colour === i} style={{ '--c': hex } as CSSProperties} onClick={() => choose({ colour: i })} />)}</div>}
        {!puts && tool.mode !== 'paint' && <p className="kdhint">{hand ? 'Tap' : 'Click'} a piece to {tool.mode === 'take' ? 'take it away' : 'turn it'}.</p>}
      </div>}
    </div>
  );
}
