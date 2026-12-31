// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type DragEvent, type PointerEvent as PE, type ReactNode } from 'react';
import { LEVELS, type Fault, type Level } from '../lib/games/cellars';
import { mapFaults } from '../lib/boomedit/check';
import {
  ACID, C_MAX, DECOR, DOOR_SIGNS, FILE_END, FILE_MAX, FLAT_PICS, FOES, F_MAX, F_MIN, ITEMS, LAVA, NAME_MAX, NOT_FLOOR, OPENS, PAR_MAX, PAR_MIN, PRESETS, SIDE_MAX, SIDE_MIN, SKY, START, STEP_PICS, WALL_PICS, WALL_SIGNS,
  asFile, box, cleanName, emptyMap, fileName, floorAt, fromLevel, height, isFoe, isWall, line, moveThing, openFile, paint, paintFloor, patch, putThing, resized, sameFloor, shifted, signAt, soundFloor, stairs, takeThing, thingAt, thingName, toLevel, whole, width,
  type BoomMap, type Floor, type MapInfo, type Thing,
} from '../lib/boomedit/model';
import { deleteMap, listMaps, loadMap, saveMap } from '../lib/boomedit/store';
import { WAD_END, WAD_MAX, isWad, wadMap, wadMaps, type WadEntry, type WadNotes } from '../lib/boomedit/wad';
import { saveFile } from '../lib/files/device';
import { takeKept, type Work } from '../lib/handOver';
import { dateTime } from '../lib/time';
import { onToolsArrived } from '../lib/tools/changed';
import { onDocArrived } from '../lib/tools/docs';
import { drawMap, drawSmall, drawThing, pics, wallPic } from './boomMapView';
import { Full } from './Full';
import { Cellars } from './gameWindows';
import { I, Icon } from './icons';
import { SaveWork } from './KeepWork';
import { byEnding, useDisk, type DiskDoor } from './useDisk';
import './paper.css';
import './boomedit.css';

/** What the window that sends a map to a chat gets (ui/BoomEditInChats.tsx). */
export interface SendProps { map: BoomMap; onClose: () => void; onSent: (to: string) => void }

/**
 * BoomEditor, a tool in Apps: maps for the game Boom, drawn from above and played at once. What a map is, the drawing
 * of walls, floors, stairs and things, its files and the check of everything from outside live in lib/boomedit; how it
 * looks from above is in ui/boomMapView.ts. Whether it can be played to the end is said by the game itself
 * (lib/boomedit/check.ts), and the game's own window plays it (Cellars with `map`), which keeps nothing.
 *
 * `guest`: on the public page, with no account, as Documents has it (ui/Paper.tsx). `Send`: sends it to a chat.
 */
export default function BoomEdit({ guest = false, onClose, Send }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps> }) {
  const [open, setOpen] = useState<BoomMap | null>(null), [turn, setTurn] = useState(0), disk = useDisk(guest);
  const came = useCallback((id: string, gone: boolean) => {
    if (gone) return setOpen(null);
    loadMap(id).then((m) => { if (m) { setOpen(m); setTurn((n) => n + 1); } }).catch(() => {});
  }, []);
  useEffect(() => { const id = takeKept(); if (id) loadMap(id).then((m) => { if (m) setOpen(m); }).catch(() => {}); }, []);
  return <>{open
    ? <Editor key={`${open.id} ${turn}`} disk={disk} start={open} guest={guest} Send={Send} onCame={came} onOpen={setOpen} onBack={() => setOpen(null)} onClose={onClose} />
    : <Shelf disk={disk} guest={guest} onOpen={setOpen} onClose={onClose} />}{disk.window}</>;
}

const P = {
  play: <path d="M7 4.500v15l12.500-7.500z" />, plus: <path d="M12 5v14M5 12h14" />,
  undo: <path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />, redo: <path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  pen: <path d="M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM13.500 7l3.500 3.500" />, box: <rect x="4.500" y="6" width="15" height="12" rx="1" />,
  fill: <path d="M5 11.500 11.500 5l6.500 6.500-6.500 6.500zM11.500 5 9 2.500M5.500 11.500h12M20 15.500c1 1.500 1.500 2.300 1.500 3a1.500 1.500 0 0 1-3 0c0-.700.500-1.500 1.500-3z" />,
  stairs: <path d="M4 19.500h4v-4h4v-4h4v-4h4" />, pick: <path d="M4.500 19.500l.700-3 7.300-7.300 2.300 2.300-7.300 7.300zM11 7.500l5.500 5.500M13.500 8.500l3-3a1.900 1.900 0 0 1 2.700 2.700l-3 3" />,
  rub: <path d="M8 19.500l-4-4a1.500 1.500 0 0 1 0-2L13 4.500a1.500 1.500 0 0 1 2 0l5 5a1.500 1.500 0 0 1 0 2l-8 8zM9 8.500l7 7M8 19.500h12" />,
  from: <><path d="M12 21c-4-4.500-6.500-7.500-6.500-11a6.500 6.500 0 0 1 13 0c0 3.500-2.500 6.500-6.500 11z" /><path d="M10.500 7.500v5l4-2.500z" /></>,
  closer: <><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500M11 8.500v5M8.500 11h5" /></>, farther: <><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500M8.500 11h5" /></>, all: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  bring: <path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14" />,
  map: <path d="M4 6.500l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.500v13M15 6.500v13" />,
};
type Tool = 'pen' | 'box' | 'fill' | 'stairs' | 'pick' | 'rub' | 'from';
const HANDS: [Tool, string, string, ReactNode][] = [['pen', 'Draw', 'B', P.pen], ['box', 'Rectangle', 'R', P.box], ['fill', 'Fill', 'F', P.fill], ['stairs', 'Stairs between two floors', 'S', P.stairs], ['pick', 'Take from the map', 'I', P.pick], ['rub', 'Rub out', 'E', P.rub], ['from', 'Play from a place', 'T', P.from]];
type Tab = 'floor' | 'wall' | 'door' | 'foe' | 'item' | 'decor' | 'map';
const TABS: [Tab, string][] = [['floor', 'Floors'], ['wall', 'Walls'], ['door', 'Doors'], ['foe', 'Monsters'], ['item', 'Items'], ['decor', 'Decor'], ['map', 'Map']];
type Brush = { t: 'sign'; s: string } | { t: 'floor'; d: Floor } | { t: 'thing'; k: string };
const HINTS: Record<string, string> = {
  D: 'Opens when you walk into it.', r: 'Wants the red key.', b: 'Wants the blue key.', y: 'Wants the yellow key.', S: 'Looks like a wall and opens when you walk into it. Finding it brings points.', G: 'Opened by the gate switch only.', T: 'A switch in the wall: opens every gate of the map.',
  E: 'Rides between the highest and the lowest floor beside it.', X: 'The switch that ends the map. Every map has exactly one.', '(': 'A wall that opens when the red key is taken. Put monsters behind it.', ')': 'A wall that opens when the blue key is taken. Put monsters behind it.', '&': 'A wall that opens when the yellow key is taken. Put monsters behind it.', '/': 'Fills the corner between two walls.', '#': 'The wall chosen for the whole map, under Map.',
};
const STEPS = 200, FAULTS_SHOWN = 50, TAKES = `${OPENS},${WAD_END}`;
const problem = (e: unknown) => (e instanceof Error ? e.message : 'That did not work.');
/** A map that came in is kept beside the ones that are here: with a name of its own. */
async function keepNew(m: BoomMap): Promise<BoomMap> {
  const names = new Set((await listMaps()).map((x) => x.name)), base = m.name.slice(0, NAME_MAX - 4); let n = 1; while (names.has(n === 1 ? m.name : `${base} ${n}`)) n++;
  const map = { ...m, name: n === 1 ? m.name : `${base} ${n}` }; await saveMap(map); return map;
}
/** What became of a map from a .wad file, in sentences for whoever brought it in. */
function told(n: WadNotes): string[] {
  const out = [`${n.w} by ${n.h} cells, with ${n.foes} monsters and ${n.items} items. The monsters, weapons and pictures are those of Boom: they stand in for what the file names.`];
  const left = n.unknown + n.crowded + n.lost;
  if (left) out.push(`Left out: ${left}${left === 1 ? ' thing' : ' things'}. Boom has nothing like them, there was no free cell for them, or nobody could get to them.`);
  if (n.lifts + n.passages) out.push(`A map of Boom is made of cells, so steep stairs, teleporters and floors that move could not be carried over as they are. Where the way was cut by that, ${[n.lifts ? `${n.lifts} cells became lifts` : '', n.passages ? `${n.passages} cells of wall became passage` : ''].filter(Boolean).join(' and ')}.`);
  if (n.merged) out.push('The map has more kinds of floor than Boom holds, so heights and light were made a little coarser.');
  if (!n.start) out.push('The file names no place to start in this map. Put the start on a floor.');
  if (!n.exit) out.push('The file names no way out for this map, which ends in another way. Put a way out into a wall, then it can be played.');
  out.push('Check tells you whether anything still needs your hand.');
  return out;
}
/**
 * Maps from outside, for the list and for an open map alike: a file of the device (chosen, or dropped on the window)
 * or of the Disk. A map of Boom goes through openFile, a .wad file through lib/boomedit/wad.ts (told by its first
 * bytes, not its name); both check it like a file from a stranger. `busy`: another window lies over this one, and a
 * dropped file is not taken.
 */
function useImport(disk: DiskDoor, onOpen: (m: BoomMap) => void, say: (err: string | null) => void, busy = false) {
  const input = useRef<HTMLInputElement>(null);
  const [pick, setPick] = useState<{ file: Blob; name: string; maps: WadEntry[]; other: number } | null>(null), [came, setCame] = useState<{ map: BoomMap; notes: WadNotes } | null>(null), [working, setWorking] = useState(false);
  const one = async (file: Blob, name: string, e: WadEntry) => {
    setPick(null); setWorking(true); say(null);
    try { const { map, notes } = await wadMap(file, e, name); setCame({ map: await keepNew(map), notes }); } catch (x) { say(problem(x)); } finally { setWorking(false); }
  };
  const take = async (f: Blob | undefined, name = f instanceof File ? f.name : '') => {
    if (!f || working) return; say(null);
    try {
      if (!(await isWad(f))) return onOpen(await keepNew(await openFile(f)));
      const { maps, other } = await wadMaps(f);
      if (!maps.length) throw new Error(other ? 'The maps of this file are written in a newer form, which cannot be read here.' : 'This .wad file holds no map.');
      if (maps.length === 1) await one(f, name, maps[0]); else setPick({ file: f, name, maps, other });
    } catch (e) { say(problem(e)); }
  };
  const fromDisk = async () => { say(null); try { const f = (await disk.open({ fits: byEnding(TAKES), maxBytes: WAD_MAX })).files[0]; if (f) await take(new Blob([f.bytes]), f.name); } catch (e) { say(problem(e)); } };
  const over = busy || !!pick || !!came || working;
  return {
    pick: () => input.current?.click(), take, fromDisk,
    field: <>
      <input ref={input} type="file" name="boomedit-file" accept={TAKES} hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      {pick && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setPick(null); }}>
          <div className="modal confirm bewad" onClick={(e) => e.stopPropagation()} data-wad-maps={pick.maps.length}>
            <b>Which map?</b>
            <p className="small muted">This file holds {pick.maps.length} maps{pick.other ? `, and ${pick.other} more in a newer form that cannot be read here` : ''}. Each comes in as a map of its own.</p>
            <div className="bewadlist">{pick.maps.map((m, i) => <button key={i} className="secondary" name="boomedit-wadmap" onClick={() => void one(pick.file, pick.name, m)}>{m.name}</button>)}</div>
            <button className="secondary" onClick={() => setPick(null)}>Cancel</button>
          </div>
        </div>
      )}
      {came && (
        <div className="backdrop top" onClick={(e) => e.stopPropagation()}>
          <div className="modal confirm bewad" onClick={(e) => e.stopPropagation()} data-wad-came>
            <b>"{came.map.name}" is imported</b>
            {told(came.notes).map((t, i) => <p key={i} className="small">{t}</p>)}
            <button name="boomedit-wadopen" onClick={() => { const m = came.map; setCame(null); onOpen(m); }}>Open the map</button>
          </div>
        </div>
      )}
      {working && <div className="backdrop top" onClick={(e) => e.stopPropagation()}><div className="modal confirm" role="status"><b>Importing…</b></div></div>}
    </>,
    /** For the window: a file dropped anywhere on it comes in. */
    drag: { onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }, onDrop: (e: DragEvent) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); if (!over) void take(e.dataTransfer.files[0]); } },
  };
}

// ---------- the list ----------
function MapPic({ map, id, w = 72, h = 54 }: { map?: BoomMap; id?: string; w?: number; h?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let live = true; const draw = (m: BoomMap | null) => { if (live && m && cv.current) drawSmall(cv.current, m); }; if (map) draw(map); else if (id) loadMap(id).then(draw).catch(() => {}); return () => { live = false; }; }, [map, id]);
  return <canvas ref={cv} className="bepic" width={w * 2} height={h * 2} style={{ width: w, height: h }} aria-hidden="true" />;
}
function Shelf({ disk, guest, onOpen, onClose }: { disk: DiskDoor; guest: boolean; onOpen: (m: BoomMap) => void; onClose: () => void }) {
  const [list, setList] = useState<MapInfo[] | null>(null), [err, setErr] = useState<string | null>(null), [gone, setGone] = useState<MapInfo | null>(null);
  const ours = useMemo(() => LEVELS.map((l) => fromLevel(l)), []);
  const load = () => listMaps().then(setList).catch((e) => { setList([]); setErr(e.message); });
  useEffect(() => { void load(); return onToolsArrived(() => { void load(); }); }, []);
  const make = async (m: BoomMap) => { setErr(null); try { onOpen(await keepNew(m)); } catch (e) { setErr(problem(e)); } };
  const from = useImport(disk, onOpen, setErr);
  const open = (id: string) => loadMap(id).then((m) => (m ? onOpen(m) : setErr('This map could not be opened.'))).catch((e) => setErr(e.message));
  return (
    <div className="backdrop top" onClick={onClose} {...from.drag}>
      <div className="modal ppshelf beshelf" onClick={(e) => e.stopPropagation()}>
        <header><b>BoomEditor</b><Full app="boomedit" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <div className="ppnew">
            <button name="boomedit-new" onClick={() => void make(emptyMap('My map'))}><Icon d={P.plus} size={18} /> New map</button>
            <button className="secondary" name="boomedit-open" onClick={from.pick}><Icon d={P.bring} size={18} /> Import a file</button>
            {disk.on && <button className="secondary" name="boomedit-disk" onClick={() => void from.fromDisk()}><Icon d={P.bring} size={18} /> Import from the Disk</button>}
            {from.field}
          </div>
          {err && <p className="error small" role="alert">{err}</p>}
          {list?.map((s) => (
            <div key={s.id} className="pprow" data-map={s.name}>
              <button className="rowbtn" name="boomedit-item" onClick={() => open(s.id)}>
                <MapPic key={s.at} id={s.id} />
                <span className="grow"><span className="rowtitle" translate="no">{s.name}</span><span className="small muted">Changed {dateTime(s.at)}</span></span>
              </button>
              <button className="round flat" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setGone(s)}><Icon d={I.trash} size={20} /></button>
            </div>
          ))}
          <p className="small muted bedrop">Import brings in a map of Boom ({FILE_END}), such as one a friend sent you, or a map from a {WAD_END} file, which is turned into a map of Boom. You can also drop the file on this window.</p>
          <b className="behead">Start from a level of Boom</b>
          <div className="beours">{ours.map((m, n) => <button key={m.id} className="secondary" name={`boomedit-level-${n + 1}`} onClick={() => void make({ ...m, id: crypto.randomUUID(), at: Date.now() })}><MapPic map={m} w={120} h={84} /><span>{m.name}</span></button>)}</div>
          <p className="small muted">Maps for Boom, for players from 16. {guest ? 'Here they are drafts in this browser and go to no server. Open one and press Save to keep it in GateCape or as a file.' : 'They are kept encrypted on your devices: a map made here appears on your other devices, and the server cannot read it.'}</p>
        </div>
      </div>
      {gone && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setGone(null); }}>
          <div className="modal confirm" onClick={(e) => e.stopPropagation()}>
            <b>Delete "{gone.name}"?</b>
            <p className="small muted">{guest ? 'It cannot be brought back.' : 'It is deleted on your other devices too and cannot be brought back.'}</p>
            <button className="danger" name="boomedit-delete" onClick={() => { deleteMap(gone.id).then(load).catch((e) => setErr(e.message)); setGone(null); }}>Delete</button>
            <button className="secondary" onClick={() => setGone(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- the palette ----------
function Tile({ draw, name, label, on, onClick }: { draw: (c: CanvasRenderingContext2D, size: number) => void; name: string; label: string; on: boolean; onClick: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = cv.current!.getContext('2d')!; c.clearRect(0, 0, 80, 80); draw(c, 80); }); // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" className={`betile${on ? ' on' : ''}`} name={name} aria-pressed={on} title={label} onClick={onClick}><canvas ref={cv} width={80} height={80} aria-hidden="true" /><span>{label}</span></button>;
}
const Row = ({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) => <label className="berow"><span>{label}{value !== undefined && <b>{value}</b>}</span>{children}</label>;
function Pictures({ label, name, list, kind, value, onPick }: { label: string; name: string; list: number[]; kind: 'walls' | 'flats'; value: number; onPick: (n: number) => void }) {
  const names = kind === 'walls' ? WALL_PICS : FLAT_PICS;
  return <fieldset className="bepics"><legend>{label}<b>{names[value]}</b></legend><div>{list.filter((n) => pics()[kind][n]).map((n) => <Swatch key={n} kind={kind} n={n} name={`${name}-${n}`} label={names[n]} on={n === value} onClick={() => onPick(n)} />)}</div></fieldset>;
}
function Swatch({ kind, n, name, label, on, onClick }: { kind: 'walls' | 'flats'; n: number; name: string; label: string; on: boolean; onClick: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const p = pics()[kind][n]; if (p) cv.current!.getContext('2d')!.drawImage(p, 0, 0, 64, 64); }, [kind, n]);
  return <button type="button" className={on ? 'on' : ''} name={name} aria-label={label} aria-pressed={on} title={label} onClick={onClick}><canvas ref={cv} width={64} height={64} /></button>;
}
const FLATS = FLAT_PICS.map((_, n) => n), GROUNDS = FLATS.filter((n) => n !== SKY);
const DIRS: [number, string, string][] = [[Math.PI, '←', 'Left'], [-Math.PI / 2, '↑', 'Up'], [Math.PI / 2, '↓', 'Down'], [0, '→', 'Right']];

// ---------- the map being drawn ----------
type Stroke =
  | { kind: 'paint'; before: BoomMap; x: number; y: number }
  | { kind: 'rub'; before: BoomMap; x: number; y: number; things: boolean }
  | { kind: 'box'; before: BoomMap; x: number; y: number; to: [number, number] }
  | { kind: 'thing'; before: BoomMap; thing: Thing; moved: boolean }
  | { kind: 'pan'; px: number; py: number; vx: number; vy: number };
interface View { k: number; x: number; y: number }

function Editor({ disk, start, guest, Send, onBack, onClose, onCame, onOpen }: { disk: DiskDoor; start: BoomMap; /** Another map takes the place of this one: an imported one. */ onOpen: (m: BoomMap) => void; guest: boolean; Send?: ComponentType<SendProps>; onBack: () => void; onClose: () => void; onCame: (id: string, gone: boolean) => void }) {
  const [map, setMap] = useState(start), [tool, setTool] = useState<Tool>('pen'), [tab, setTab] = useState<Tab>('floor');
  const [floor, setFloorState] = useState<Floor>(() => soundFloor(whole(start, PRESETS[0][1]))), [brush, setBrush] = useState<Brush>({ t: 'floor', d: floor }), [like, setLike] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [done, setDone] = useState(''), [list, setList] = useState(false), [about, setAbout] = useState(false), [more, setMore] = useState(false);
  const [toKeep, setToKeep] = useState<Work | null>(null), [sending, setSending] = useState<BoomMap | null>(null), [play, setPlay] = useState<Level | null>(null), [mark, setMark] = useState<{ x: number; y: number } | null>(null), [, setTick] = useState(0);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const mapR = useRef(start), back = useRef<BoomMap[]>([]), ahead = useRef<BoomMap[]>([]), last = useRef({ tag: '', at: 0 }), dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const view = useRef<View>({ k: 0, x: 0, y: 0 }), hover = useRef<[number, number] | null>(null), stroke = useRef<Stroke | null>(null), fingers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ far: number; mx: number; my: number; view: View } | null>(null), frame = useRef(0), space = useRef(false), markR = useRef(mark);
  markR.current = mark;
  useEffect(() => disk.cancel, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- keeping ----------
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const m = { ...mapR.current, at: Date.now() }; mapR.current = m;
    saveMap(m).catch((e) => { dirty.current = true; setErr(`Could not save: ${e.message}`); });
  }, []);
  const live = (m: BoomMap) => { mapR.current = m; setMap(m); dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(flush, 700); paintSoon(); };
  // The same map comes from another device while it is open here: what was changed here in the last moment is kept beside it.
  useEffect(() => onDocArrived((k, id, gone) => {
    if (k !== 'boommap' || id !== mapR.current.id) return;
    clearTimeout(timer.current);
    if (dirty.current) { dirty.current = false; const m = mapR.current; void saveMap({ ...m, id: crypto.randomUUID(), name: `${m.name.slice(0, NAME_MAX - 13)} (other copy)`, at: Date.now() }).catch(() => {}); }
    onCame(id, gone);
  }), [onCame]);
  useEffect(() => {
    const away = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);
  if (import.meta.env.DEV) (window as any).__boomedit = { map: () => mapR.current, view: () => view.current };

  // ---------- steps back and forward ----------
  const push = (m: BoomMap) => { back.current.push(m); if (back.current.length > STEPS) back.current.shift(); ahead.current = []; };
  /** A change. Changes with the same `tag` shortly after each other are one step back. */
  const commit = (f: (m: BoomMap) => BoomMap, tag = ''): boolean => {
    setErr(null); setDone('');
    try {
      const was = mapR.current, m = f(was); if (m === was) return true;
      const t = Date.now(); if (!tag || tag !== last.current.tag || t - last.current.at > 1200) push(was); last.current = { tag, at: t };
      live(m); return true;
    } catch (e) { setErr(problem(e)); return false; }
  };
  const step = (from: { current: BoomMap[] }, to: { current: BoomMap[] }) => { if (stroke.current) return; const m = from.current.pop(); if (!m) return; to.current.push(mapR.current); last.current.tag = ''; setErr(null); setLike(null); live({ ...m, name: mapR.current.name }); };
  const undo = () => step(back, ahead), redo = () => step(ahead, back);

  // ---------- the check of the game ----------
  const [checked, setChecked] = useState(map);
  useEffect(() => { const t = setTimeout(() => setChecked(map), 250); return () => clearTimeout(t); }, [map]);
  const faults = useMemo(() => mapFaults(checked), [checked]);
  const goTo = (f: Fault) => {
    if (f.x === undefined || f.y === undefined) return;
    const e = stage.current!, k = Math.max(view.current.k, 28); view.current = { k, x: e.clientWidth / 2 - (f.x + 0.5) * k, y: e.clientHeight / 2 - (f.y + 0.5) * k };
    setMark({ x: f.x, y: f.y }); if (innerWidth <= 760) setList(false); paintSoon();
  };
  const startPlay = (at?: [number, number]) => {
    flush(); setDone('');
    const m = mapR.current, bad = mapFaults(m);
    if (bad.length) { setChecked(m); setList(true); setErr('This map cannot be played yet. The list says what is missing.'); return; }
    setList(false);
    if (!at) { setPlay(toLevel(m)); return; }
    if (!floorAt(m, ...at)) { setErr('Choose a floor to begin on.'); return; }
    setPlay(toLevel({ ...m, things: [...m.things.filter((t) => t.k !== 'P' && (t.x !== at[0] || t.y !== at[1])), { k: 'P', x: at[0], y: at[1] }] }));
  };

  // ---------- the picture ----------
  const paintNow = () => {
    frame.current = 0;
    const c = cv.current, e = stage.current; if (!c || !e) return;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(1, Math.round(e.clientWidth * dpr)), h = Math.max(1, Math.round(e.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d')!, v = view.current, m = mapR.current, s = stroke.current, k = v.k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#101115'; g.fillRect(0, 0, w, h); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMap(g, m, { ...v, w: e.clientWidth, h: e.clientHeight, grid: true, numbers: true, rooms: true });
    const frameOf = (x0: number, y0: number, x1: number, y1: number, colour: string, wide = 2) => { g.strokeStyle = colour; g.lineWidth = wide; g.strokeRect(v.x + Math.min(x0, x1) * k, v.y + Math.min(y0, y1) * k, (Math.abs(x1 - x0) + 1) * k, (Math.abs(y1 - y0) + 1) * k); };
    if (s?.kind === 'box') { g.fillStyle = 'rgba(127,212,255,0.22)'; for (const i of box(m, s.x, s.y, ...s.to)) g.fillRect(v.x + (i % width(m)) * k, v.y + Math.floor(i / width(m)) * k, k, k); frameOf(s.x, s.y, ...s.to, '#7fd4ff'); }
    else if (hover.current) frameOf(...hover.current, ...hover.current, 'rgba(255,255,255,0.85)', 1.5);
    if (markR.current) { const { x, y } = markR.current; frameOf(x, y, x, y, '#ff4d6a', 3); }
  };
  const nowR = useRef(paintNow); nowR.current = paintNow;
  const paintSoon = () => { if (!frame.current) frame.current = requestAnimationFrame(() => nowR.current()); };
  const fit = useCallback(() => { const e = stage.current, m = mapR.current; if (!e || !e.clientWidth) return; const k = Math.max(4, Math.min(64, (e.clientWidth - 24) / width(m), (e.clientHeight - 24) / height(m))); view.current = { k, x: (e.clientWidth - k * width(m)) / 2, y: (e.clientHeight - k * height(m)) / 2 }; paintSoon(); }, []);
  useLayoutEffect(() => {
    const e = stage.current!, ro = new ResizeObserver(() => { if (!view.current.k) fit(); else paintSoon(); }); ro.observe(e); fit();
    // A wheel or two fingers on a touchpad: closer and farther, around the place under the pointer.
    const wheel = (q: WheelEvent) => { q.preventDefault(); if (q.shiftKey) { view.current = { ...view.current, x: view.current.x - (q.deltaX || q.deltaY), y: view.current.y }; paintSoon(); return; } const r = e.getBoundingClientRect(); zoom(Math.exp(-Math.max(-60, Math.min(60, q.deltaY)) * (q.ctrlKey ? 0.012 : 0.004)), q.clientX - r.left, q.clientY - r.top); };
    e.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); e.removeEventListener('wheel', wheel); cancelAnimationFrame(frame.current); frame.current = 0; };
  }, [fit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { paintSoon(); });
  /** Some of the map always stays in sight. */
  const held = (v: View): View => { const e = stage.current!, m = mapR.current, keep = 60, inside = (at: number, size: number, all: number) => Math.min(all - keep, Math.max(keep - size, at)); return { k: v.k, x: inside(v.x, v.k * width(m), e.clientWidth), y: inside(v.y, v.k * height(m), e.clientHeight) }; };
  const zoom = (by: number, px = stage.current!.clientWidth / 2, py = stage.current!.clientHeight / 2) => { const v = view.current, k = Math.max(4, Math.min(90, v.k * by)); view.current = held({ k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) }); paintSoon(); };

  // ---------- pointer ----------
  const at = (e: { clientX: number; clientY: number }): [number, number] => { const r = stage.current!.getBoundingClientRect(), v = view.current; return [Math.floor((e.clientX - r.left - v.x) / v.k), Math.floor((e.clientY - r.top - v.y) / v.k)]; };
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width(mapR.current) && y < height(mapR.current);
  const lay = (m: BoomMap, cells: number[]): BoomMap => (brush.t === 'sign' ? paint(m, cells, brush.s) : brush.t === 'floor' ? paintFloor(m, cells, brush.d) : m);
  const attempt = (f: () => BoomMap) => { try { const m = f(); if (m !== mapR.current) live(m); } catch (e) { setErr(problem(e)); } };
  const pick = (x: number, y: number) => {
    const m = mapR.current, t = thingAt(m, x, y), s = signAt(m, x, y), f = floorAt(m, x, y);
    if (t) { setBrush({ t: 'thing', k: t.k }); setTab(t.k === 'P' ? 'map' : isFoe(t.k) || t.k === 'O' ? 'foe' : ITEMS.some((i) => i[0] === t.k) ? 'item' : 'decor'); }
    else if (f) { setFloorState(f); setBrush({ t: 'floor', d: f }); setLike(s); setTab('floor'); }
    else { setBrush({ t: 'sign', s }); setTab(isWall(s) ? 'wall' : 'door'); }
    setTool('pen');
  };
  const down = (e: PE<HTMLDivElement>) => {
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stage.current!.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    stage.current!.focus({ preventScroll: true }); e.preventDefault();
    if (fingers.current.size === 2) {
      // A second finger: what the first one began to draw is taken back, and the two move the map.
      const s = stroke.current; stroke.current = null; if (s && 'before' in s && mapR.current !== s.before) live(s.before);
      const [a, b] = [...fingers.current.values()]; pinch.current = { far: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: view.current }; hover.current = null; return;
    }
    if (fingers.current.size > 2 || stroke.current) return;
    setMark(null); setErr(null); setDone(''); setMore(false);
    const [x, y] = at(e), m = mapR.current;
    if (e.button === 1 || space.current) { stroke.current = { kind: 'pan', px: e.clientX, py: e.clientY, vx: view.current.x, vy: view.current.y }; return; }
    if (!on(x, y)) { stroke.current = { kind: 'pan', px: e.clientX, py: e.clientY, vx: view.current.x, vy: view.current.y }; return; }
    if (e.button === 2 || tool === 'pick') { pick(x, y); return; }
    if (e.button) return;
    if (tool === 'from') { setTool('pen'); startPlay([x, y]); return; }
    last.current.tag = '';
    if (tool === 'rub') { const things = !!thingAt(m, x, y); stroke.current = { kind: 'rub', before: m, x, y, things }; attempt(() => (things ? takeThing(m, x, y) : paint(m, [y * width(m) + x], '#'))); return; }
    if (brush.t === 'thing') {
      const t = thingAt(m, x, y);
      if (t) { stroke.current = { kind: 'thing', before: m, thing: t, moved: false }; return; }
      attempt(() => putThing(m, brush.k, x, y));
      const put = thingAt(mapR.current, x, y);
      if (put) stroke.current = { kind: 'thing', before: m, thing: put, moved: true }; else setErr(brush.k === 'P' ? 'The start stands on a floor.' : 'Things stand on floors. Draw a floor there first.');
      return;
    }
    if (tool === 'fill') { commit((q) => lay(q, patch(q, x, y))); return; }
    if (tool === 'box' || tool === 'stairs') { stroke.current = { kind: 'box', before: m, x, y, to: [x, y] }; paintSoon(); return; }
    stroke.current = { kind: 'paint', before: m, x, y }; attempt(() => lay(m, [y * width(m) + x]));
  };
  const move = (e: PE<HTMLDivElement>) => {
    const f = fingers.current.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; }
    const p = pinch.current;
    if (p) {
      if (fingers.current.size < 2) return;
      const [a, b] = [...fingers.current.values()], r = stage.current!.getBoundingClientRect(), k = Math.max(4, Math.min(90, p.view.k * (Math.hypot(a.x - b.x, a.y - b.y) / p.far))), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.current = held({ k, x: mx - r.left - (p.mx - r.left - p.view.x) * (k / p.view.k), y: my - r.top - (p.my - r.top - p.view.y) * (k / p.view.k) }); paintSoon(); return;
    }
    const [x, y] = at(e), s = stroke.current, m = mapR.current;
    hover.current = on(x, y) && (e.pointerType === 'mouse' || !!s) ? [x, y] : null;
    if (!s) { paintSoon(); return; }
    if (s.kind === 'pan') { view.current = held({ ...view.current, x: s.vx + e.clientX - s.px, y: s.vy + e.clientY - s.py }); paintSoon(); return; }
    if (s.kind === 'box') { s.to = [Math.max(0, Math.min(width(m) - 1, x)), Math.max(0, Math.min(height(m) - 1, y))]; paintSoon(); return; }
    if (s.kind === 'thing') { if (!on(x, y)) return; const n = moveThing(m, s.thing, x, y); if (n !== m) { s.thing = thingAt(n, x, y)!; s.moved = true; live(n); } else paintSoon(); return; }
    if (s.x === x && s.y === y) { paintSoon(); return; }
    const cells = line(m, s.x, s.y, x, y); s.x = x; s.y = y;
    attempt(() => (s.kind === 'paint' ? lay(m, cells) : s.things ? cells.reduce((q, i) => takeThing(q, i % width(q), Math.floor(i / width(q))), m) : paint(m, cells, '#')));
  };
  const up = (e: PE<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    if (pinch.current) { if (!fingers.current.size) pinch.current = null; return; }
    const s = stroke.current; stroke.current = null; if (e.pointerType !== 'mouse') hover.current = null;
    if (!s || s.kind === 'pan') { paintSoon(); return; }
    if (e.type === 'pointercancel') { if (mapR.current !== s.before) live(s.before); paintSoon(); return; }
    if (s.kind === 'box') { const [x1, y1] = s.to; commit((m) => (tool === 'stairs' ? stairs(m, s.x, s.y, x1, y1, floor) : lay(m, box(m, s.x, s.y, x1, y1)))); paintSoon(); return; }
    // A press on a thing with another one in the hand puts that one in its place; the start gives its place to nothing.
    if (s.kind === 'thing' && !s.moved && brush.t === 'thing' && brush.k !== s.thing.k) { if (s.thing.k === 'P') setErr('The start stands here. Pull it to another place first.'); else commit((m) => putThing(m, brush.k, s.thing.x, s.thing.y)); return; }
    if (mapR.current !== s.before) { push(s.before); setTick((n) => n + 1); }
  };

  // ---------- keys ----------
  const keysR = useRef<(e: KeyboardEvent) => void>(() => {});
  keysR.current = (e) => {
    const all = document.querySelectorAll('.backdrop'), t = e.target as Element | null;
    if (e.isComposing || play || all[all.length - 1] !== root.current) return;
    if (e.key === 'Escape') { if (more || about || list) { setMore(false); setAbout(false); setList(false); e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (t?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select')) return;
    const key = e.key.toLowerCase(), eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.ctrlKey || e.metaKey) { if (key === 'z') { eat(); if (e.shiftKey) redo(); else undo(); } else if (key === 'y') { eat(); redo(); } else if (key === 's') { eat(); flush(); } return; }
    if (e.altKey) return;
    if (e.key === ' ' && !t?.closest?.('button')) { eat(); space.current = true; return; }
    if (e.key === 'F5' || (key === 'p' && !e.repeat)) { eat(); startPlay(); return; }
    if (key === '+' || key === '=') { eat(); zoom(1.25); return; } if (key === '-') { eat(); zoom(0.8); return; } if (key === '0') { eat(); fit(); return; }
    const h = HANDS.find((q) => q[2].toLowerCase() === key); if (h) { eat(); setTool(h[0]); return; }
    const arrow = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key];
    if (arrow && t === stage.current) { eat(); const v = view.current; view.current = held({ ...v, x: v.x + arrow[0] * 60, y: v.y + arrow[1] * 60 }); paintSoon(); }
  };
  useEffect(() => {
    const d = (e: KeyboardEvent) => keysR.current(e), u = (e: KeyboardEvent) => { if (e.key === ' ') space.current = false; }, b = () => { space.current = false; };
    window.addEventListener('keydown', d, true); window.addEventListener('keyup', u); window.addEventListener('blur', b);
    return () => { window.removeEventListener('keydown', d, true); window.removeEventListener('keyup', u); window.removeEventListener('blur', b); };
  }, []);

  // ---------- the panel ----------
  const setFloor = (d: Partial<Floor>) => { const f = soundFloor({ ...floor, ...d }); setFloorState(f); setBrush({ t: 'floor', d: f }); if (tool === 'pick' || tool === 'rub' || tool === 'from') setTool('pen'); };
  const take = (b: Brush) => { setBrush(b); setErr(null); if (tool === 'pick' || tool === 'rub' || tool === 'from' || tool === 'stairs' || b.t === 'thing') setTool('pen'); };
  const signs = (l: [string, string][]) => <div className="betiles">{l.map(([s, label]) => <Tile key={s} name={`boomedit-sign-${s}`} label={label} on={brush.t === 'sign' && brush.s === s} onClick={() => take({ t: 'sign', s })} draw={(c, z) => drawMap(c, { ...map, plan: s === '/' ? [`##`, `#/`] : [s], things: [] }, { k: z, x: s === '/' ? -z : 0, y: s === '/' ? -z : 0, w: z, h: z })} />)}</div>;
  const things = (l: [string, string][]) => <div className="betiles">{l.map(([k, label]) => <Tile key={k} name={`boomedit-thing-${k}`} label={label} on={brush.t === 'thing' && brush.k === k} onClick={() => take({ t: 'thing', k })} draw={(c, z) => drawThing(c, k, 0, 0, z, map.face)} />)}</div>;
  const liked = like && !NOT_FLOOR.has(like) && Object.hasOwn(map.legend, like) ? map.plan.join('').split(like).length - 1 : 0, differs = liked > 0 && !sameFloor(whole(map, map.legend[like!]), floor);
  const foes = map.things.filter((t) => isFoe(t.k)).length;
  const save = () => { setMore(false); const f = asFile(mapR.current); saveFile(f.name, f).catch((e) => setErr(problem(e))); };
  const toDisk = async () => { setMore(false); const m = mapR.current; try { const p = await disk.save(fileName(m), () => asFile(m)); if (p) setDone(`Saved on your Disk: ${p}`); } catch (e) { setErr(problem(e)); } };
  const leave = (f: () => void) => () => { flush(); f(); };
  // What is drawn here is kept before an imported map takes its place.
  const from = useImport(disk, (m) => { flush(); onOpen(m); }, setErr, !!toKeep || !!sending || about || !!play || name !== null);
  const height2 = (v: number) => `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${Math.abs(v)}`;

  return (
    <div ref={root} className="backdrop top ppback" onClick={leave(onClose)} {...from.drag}>
      <div className="modal paper beedit" onClick={(e) => { e.stopPropagation(); if (more && !(e.target as Element).closest('.bemore, [name=boomedit-more]')) setMore(false); }} data-boomedit={faults.length ? 'faults' : 'ready'}>
        <header>
          <button className="round flat" name="boomedit-back" aria-label="All maps" title="All maps" onClick={leave(onBack)}><Icon d={I.back} /></button>
          {name === null
            ? <button className="ppname" translate="no" name="boomedit-name" title="Rename" onClick={() => setName(map.name)}><b>{map.name}</b></button>
            : <form className="grow" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.firstChild as HTMLElement).blur(); }}><input name="boomedit-newname" aria-label="Name" autoFocus maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(null); } }} onBlur={() => { const n = cleanName(name); setName(null); if (n && n !== mapR.current.name) live({ ...mapR.current, name: n }); }} /></form>}
          <button className="beplay" name="boomedit-play" title="Play this map (P)" onClick={() => startPlay()}><Icon d={P.play} size={18} /><span>Play</span></button>
          {guest && <button className="ppsave" name="boomedit-save" onClick={() => setToKeep({ tool: 'boomedit', doc: { ...mapR.current } })}>Save</button>}
          <button className="round flat" name="boomedit-about" aria-label="Help" title="Help" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <Full app="boomedit" wide />
          <button className="round flat" aria-label="Close" onClick={leave(onClose)}><Icon d={I.close} /></button>
        </header>
        <div className="pptools" role="toolbar" aria-label="Drawing">
          <button className="pptool" name="boomedit-undo" aria-label="Undo" title="Undo" disabled={!back.current.length} onClick={undo}><Icon d={P.undo} size={20} /></button>
          <button className="pptool" name="boomedit-redo" aria-label="Redo" title="Redo" disabled={!ahead.current.length} onClick={redo}><Icon d={P.redo} size={20} /></button>
          <i />
          {HANDS.map(([id, label, key, icon]) => <button key={id} className={`pptool${tool === id ? ' on' : ''}`} name={`boomedit-${id}`} aria-label={label} aria-pressed={tool === id} title={`${label} (${key})`} onClick={() => { setTool(id); if (id === 'stairs' || ((id === 'box' || id === 'fill') && brush.t === 'thing')) { setBrush({ t: 'floor', d: floor }); setTab('floor'); } }}><Icon d={icon} size={20} /></button>)}
          <i />
          <button className="pptool" name="boomedit-farther" aria-label="Farther" title="Farther (-)" onClick={() => zoom(0.8)}><Icon d={P.farther} size={20} /></button>
          <button className="pptool" name="boomedit-closer" aria-label="Closer" title="Closer (+)" onClick={() => zoom(1.25)}><Icon d={P.closer} size={20} /></button>
          <button className="pptool" name="boomedit-all" aria-label="The whole map" title="The whole map (0)" onClick={fit}><Icon d={P.all} size={20} /></button>
          <button className="pptool" name="boomedit-more" aria-label="More" title="More" aria-expanded={more} onClick={() => setMore(!more)}><Icon d={I.more} size={20} /></button>
        </div>
        <div className="bework">
          <div className="beside">
            <div className="betabs" role="tablist">{TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} name={`boomedit-tab-${id}`} onClick={() => { setTab(id); if (id === 'floor') take({ t: 'floor', d: floor }); }}>{label}</button>)}</div>
            <div className="bepanel" role="tabpanel">
              {tab === 'floor' && <>
                <div className="bechips">{PRESETS.map(([label, d]) => <button key={label} className="secondary" name={`boomedit-preset-${label.toLowerCase().replace(/ /g, '-')}`} onClick={() => setFloor(whole(map, d))}>{label}</button>)}</div>
                <Row label="Floor" value={height2(floor.f)}><input type="range" name="boomedit-f" min={F_MIN} max={F_MAX} step={0.1} value={floor.f} onChange={(e) => { const f = Number(e.target.value); setFloor({ f, c: floor.c + f - floor.f }); }} /></Row>
                <Row label="Room above it" value={Math.round((floor.c - floor.f) * 100) / 100}><input type="range" name="boomedit-c" min={0.7} max={C_MAX - F_MIN} step={0.1} value={floor.c - floor.f} onChange={(e) => setFloor({ c: floor.f + Number(e.target.value) })} /></Row>
                <Row label="Light" value={floor.l}><input type="range" name="boomedit-l" min={0} max={15} value={floor.l} onChange={(e) => setFloor({ l: Number(e.target.value) })} /></Row>
                <Row label="Burns" value={floor.hurt || 'no'}><input type="range" name="boomedit-hurt" min={0} max={20} value={floor.hurt} onChange={(e) => setFloor({ hurt: Number(e.target.value) })} /></Row>
                <label className="becheck"><input type="checkbox" name="boomedit-flick" checked={!!floor.flick} onChange={(e) => setFloor({ flick: e.target.checked ? 1 : 0 })} /> The light flickers</label>
                <Pictures label="Floor" name="boomedit-ft" kind="flats" list={GROUNDS} value={floor.ft} onPick={(ft) => setFloor({ ft, ...((ft === ACID || ft === LAVA) && !floor.hurt ? { hurt: ft === LAVA ? 8 : 5 } : {}) })} />
                <Pictures label="Ceiling" name="boomedit-ct" kind="flats" list={FLATS} value={floor.ct} onPick={(ct) => setFloor({ ct })} />
                <Pictures label="Sides of its steps" name="boomedit-wt" kind="walls" list={STEP_PICS} value={floor.wt} onPick={(wt) => setFloor({ wt })} />
                {differs && <button className="secondary" name="boomedit-everywhere" onClick={() => { const s = like!, d = floor; commit((m) => ({ ...m, legend: { ...m.legend, [s]: d } })); }}>Change all {liked} cells of the floor you took</button>}
              </>}
              {tab === 'wall' && <>{signs(WALL_SIGNS)}<p className="small muted">{brush.t === 'sign' && HINTS[brush.s] ? HINTS[brush.s] : 'Everything that is no floor is wall. Draw floors to cut rooms out of it.'}</p></>}
              {tab === 'door' && <>{signs(DOOR_SIGNS)}<p className="small muted" data-hint>{brush.t === 'sign' && HINTS[brush.s] ? HINTS[brush.s] : 'Doors stand in the wall between two floors.'}</p></>}
              {tab === 'foe' && <>{things(FOES)}<p className="small muted">They sleep until they see or hear you. The Furnace is the strongest.</p></>}
              {tab === 'item' && <>{things(ITEMS)}<p className="small muted">You begin with an iron bar, a pistol and 50 bullets.</p></>}
              {tab === 'decor' && <>{things(DECOR)}<p className="small muted">Only to look at.</p></>}
              {tab === 'map' && <>
                <div className="bestart"><Tile name="boomedit-thing-P" label="Start" on={brush.t === 'thing' && brush.k === 'P'} onClick={() => take({ t: 'thing', k: START[0] })} draw={(c, z) => drawThing(c, 'P', 0, 0, z, map.face)} />
                  <div><span className="small">You look to the</span><div className="bedirs">{DIRS.map(([a, sign, label]) => <button key={label} className={`secondary${Math.abs(Math.sin((map.face - a) / 2)) < 0.01 ? ' on' : ''}`} name={`boomedit-face-${label.toLowerCase()}`} aria-label={label} onClick={() => commit((m) => ({ ...m, face: a }))}>{sign}</button>)}</div></div></div>
                {([['w', 'Width', width(map)], ['h', 'Height', height(map)]] as const).map(([k, label, v]) => <Row key={k} label={label} value={v}><input type="range" name={`boomedit-size-${k}`} min={SIDE_MIN} max={SIDE_MAX} value={v} onChange={(e) => { const n = Number(e.target.value); commit((m) => resized(m, k === 'w' ? n : width(m), k === 'h' ? n : height(m)), `size ${k}`); fit(); }} /></Row>)}
                <div className="beshift"><span className="small">Move everything</span><div className="bedirs">{DIRS.map(([, sign, label]) => <button key={label} className="secondary" name={`boomedit-shift-${label.toLowerCase()}`} aria-label={`Move everything: ${label}`} onClick={() => commit((m) => shifted(m, label === 'Left' ? -1 : label === 'Right' ? 1 : 0, label === 'Up' ? -1 : label === 'Down' ? 1 : 0))}>{sign}</button>)}</div></div>
                <Row label="Fast is under" value={`${Math.floor(map.par / 60)}:${String(map.par % 60).padStart(2, '0')}`}><input type="range" name="boomedit-par" min={PAR_MIN} max={Math.min(PAR_MAX, 900)} step={10} value={map.par} onChange={(e) => { const par = Number(e.target.value); commit((m) => ({ ...m, par }), 'par'); }} /></Row>
                <Pictures label="Usual wall" name="boomedit-wall" kind="walls" list={STEP_PICS} value={map.wall} onPick={(wall) => commit((m) => ({ ...m, wall }))} />
                <p className="small muted">{width(map)} by {height(map)} cells, {foes} {foes === 1 ? 'monster' : 'monsters'}, {map.things.length} things in all.</p>
              </>}
            </div>
          </div>
          <div ref={stage} className={`bestage t-${tool}`} tabIndex={0} role="application" aria-label={`The map ${map.name} from above`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (!stroke.current) { hover.current = null; paintSoon(); } }} onContextMenu={(e) => e.preventDefault()}>
            <canvas ref={cv} />
          </div>
          {list && <div className="befaults" role="dialog" aria-label="What is missing">
            <header><b>{faults.length ? 'Before it can be played' : 'Ready to play'}</b><button className="round flat" aria-label="Close the list" onClick={() => setList(false)}><Icon d={I.close} size={18} /></button></header>
            {faults.length ? <ul>{faults.slice(0, FAULTS_SHOWN).map((f, n) => <li key={n}><button className="rowbtn" name="boomedit-fault" disabled={f.x === undefined} onClick={() => goTo(f)}>{f.text}</button></li>)}{faults.length > FAULTS_SHOWN && <li className="small muted">And {faults.length - FAULTS_SHOWN} more.</li>}</ul> : <p className="small">Everything is in its place, and the way out can be reached.</p>}
          </div>}
          {more && <div className="menu bemore" role="menu">
            {Send && <button role="menuitem" name="boomedit-send" onClick={() => { setMore(false); flush(); setSending(mapR.current); }}>Send to a chat</button>}
            <button role="menuitem" name="boomedit-download" onClick={save}>Save as a file</button>
            {disk.on && <button role="menuitem" name="boomedit-todisk" onClick={() => void toDisk()}>Save to the Disk</button>}
            <button role="menuitem" name="boomedit-import" onClick={() => { setMore(false); from.pick(); }}>Import a map file</button>
            {disk.on && <button role="menuitem" name="boomedit-fromdisk" onClick={() => { setMore(false); void from.fromDisk(); }}>Import from the Disk</button>}
          </div>}
        </div>
        <div className="ppfoot small" role="status">
          {err ? <span className="error" data-err>{err}</span> : done ? <span className="ppsaid" data-done>{done}</span>
            : <span className="muted">{tool === 'stairs' ? 'Pull a rectangle from one floor to the other.' : tool === 'from' ? 'Press the floor to begin on.' : tool === 'pick' ? 'Press what you want to take.' : brush.t === 'thing' ? `${thingName(brush.k)}: press a floor to put it there, pull a thing to move it.` : guest ? 'Draft in this browser' : 'Kept on your devices'}</span>}
          <button className={`link becheckbtn${faults.length ? ' bad' : ''}`} name="boomedit-check" aria-expanded={list} onClick={() => setList(!list)}>{faults.length ? `${faults.length} to fix` : 'Ready to play'}</button>
        </div>
        {from.field}
        {toKeep && <SaveWork work={toKeep} onFile={() => { setToKeep(null); save(); }} onClose={() => setToKeep(null)} />}
        {sending && Send && <Send map={sending} onClose={() => setSending(null)} onSent={(to) => { setSending(null); setErr(null); setDone(`Sent to ${to}.`); }} />}
        {about && (
          <div className="ppabout" onClick={() => setAbout(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              <b>How it works</b>
              <p>A map begins as solid wall. Choose a floor and draw: that cuts rooms and corridors out of it. Each floor has its height, the room above it, its light and its pictures.</p>
              <p>You can walk up a step of a quarter of a cell. A thick orange line is a step too high to climb. Stairs draws a staircase by itself: pull a rectangle from one floor to another that is higher or lower. A lift does the same in one cell.</p>
              <p>Every map needs a start and one way out. A coloured door needs its key somewhere you can reach, a gate needs its switch. The line at the bottom says what is still missing; press an entry to see the place.</p>
              <p>Put monsters, supplies and weapons on floors, and pull them to move them. Play starts the map at once, and Play from a place starts it where you press. A game played here counts for no best score.</p>
              <p>The right mouse button takes what is under it. The wheel or two fingers go closer and farther; Space with the mouse moves the map. Ctrl+Z takes a step back.</p>
              <p>Under More you save the map as a file ({FILE_END}){Send ? ' or send it to a chat. Whoever gets it imports the file here and plays it' : ', which others import here'}. Import a map file brings one in as a new map; this one stays in your list. A map from a {WAD_END} file is laid under Boom's grid of cells: rooms, heights, light, doors, keys, lifts and the way out are carried over, and monsters, weapons and pictures become those of Boom.</p>
              <button name="boomedit-about-ok" onClick={() => setAbout(false)}>Got it</button>
            </div>
          </div>
        )}
      </div>
      {play && <Cellars map={play} onClose={() => { setPlay(null); stage.current?.focus(); }} />}
    </div>
  );
}
