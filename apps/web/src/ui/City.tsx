// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { RideKind } from '../lib/city/ride';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { APP_URL } from '../lib/site';
import { CITY_PATH, CITY_HOW_HAND, CITY_HOW_KEYS, CITY_NAME, PORTAL_HINT, RIDES_HINT } from '../lib/citySite';
import { markOpened } from '../lib/opened';
import { visitId, walkAsGhost } from '../lib/city/ghost';
import { PORTALS, doorOf, plan, type CityApp, type Door } from '../lib/city/plan';
import type { Keeper } from '../lib/city/houses';
import { TELL_MS, TELL_STILL_MS, type Meet, type Person } from '../lib/city/people';
import { NEAR_M, Talks, type TalkState } from '../lib/city/talk';
import { onSound, setSound, soundOn } from '../lib/gameSound';
import { ownKey } from '../lib/accounts';
import { LOOK_KEY, choseLook, keepLook, lookFor, myLook, type Look } from '../lib/figure/look';
import { BigMap, SmallMap, type MapNow } from './city/CityMap';
import { DoorScroll } from './city/DoorScroll';
import { InfoScroll } from './city/InfoScroll';
import { TalkWindow, called } from './city/TalkWindow';
import { cityFolders, signPictures } from './city/folders';
import { loadPeople } from './figure3d';
import { loadSurfaces, type Surfaces } from './city/surfaces';
import { DETAILS, detail, pictureFor, setDetail, setWeak, weak, type Detail } from '../lib/city/detail';
import { makeCity, vrOffered, type CityView } from './city/view';
import { BEHIND, type Behind } from './city/worlds';
import { I, Icon } from './icons';
import './city.css';

/**
 * The city of apps: a town in 3D with a building for every folder of Apps and a door for every game and tool. It
 * fills the window. Somebody who stands at a door gets a button that opens what is behind it; the page that shows
 * the city opens it over the city (`onOpen`) and tells it to wait meanwhile (`paused`).
 * The whole of it, three.js included, is downloaded when the city is entered and not before.
 */
const QUIET = <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.500 9.500l5 5M21.500 9.500l-5 5" /></>;
const kept = (k: string) => { try { return localStorage.getItem(ownKey(k)) === '1'; } catch { return false; } };
const keep = (k: string, on: boolean) => { try { if (on) localStorage.setItem(ownKey(k), '1'); else localStorage.removeItem(ownKey(k)); } catch { /* not kept then */ } };

export interface Meeting {
  /** With no account (lib/city/meetGuest.ts). */
  guest?: true;
  /** `open`: the notice that visitors with no account see one too was agreed to. Null: there is no place now. */
  join: (unseen: boolean, open: boolean) => Promise<Meet | null>;
  profile: (name: string) => void;
  /** The ordinary chat with somebody who shows a name, for somebody who shows one too. */
  chat?: (name: string) => void;
  /** What a public profile shows of somebody: their figure and photo. */
  lookOf: (name: string, again?: boolean) => Promise<{ look?: Look; photo?: CanvasImageSource } | null>;
  /** Puts my own figure on my public page, if I have one. */
  publish?: (look: Look) => Promise<boolean>;
  /** My own house on the kind planet. */
  houses?: Keeper;
  /** By the date of birth on my own profile I am under 18: no talks with people nobody knows. */
  young?: () => boolean;
  /** Something of the messenger is going on that an ask must not disturb: a call, the lock. */
  busy?: () => boolean;
}

export default function City({ paused, onOpen, onLeave, meet }: { paused: boolean; onOpen: (app: CityApp) => void; /** In the messenger: the cross and the gate lead back to the chats this way, not to another page. */ onLeave?: () => void; /** The way to meet the others who are here. Without it one walks alone. */ meet?: Meeting }) {
  // The information site: nobody is signed in, and one meets the others as a guest, once one said so.
  const guest = !!meet?.guest;
  const { folders, icons } = useMemo(cityFolders, []), city = useMemo(() => plan(folders), [folders]);
  const waits = useRef(paused); waits.current = paused;
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<CityView | null>(null), link = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const [near, setNear] = useState<Door | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [list, setList] = useState(false), [map, setMap] = useState(false);
  // Everybody I meet here, as they told it last: for the map.
  const here = useRef<Person[]>([]);
  const look = useCallback((): MapNow | null => { const w = view.current?.where(); return w ? { x: w.x, z: w.z, yaw: w.yaw, people: here.current } : null; }, []);
  const closeMap = useCallback(() => setMap(false), []);
  const [help, setHelp] = useState(true);
  const hand = useMemo(() => matchMedia('(pointer: coarse)').matches, []);
  // How much this device draws (lib/city/detail.ts). A change builds the picture anew, where one stands; `drawn` is what came of it.
  const [level, setLevel] = useState<Detail>(detail), [again, setAgain] = useState(0), [drawn, setDrawn] = useState<'light' | 'full'>('full');
  const from = useRef<{ x: number; z: number; yaw: number } | undefined>(undefined);
  const rebuild = useCallback(() => { const w = view.current?.where(); from.current = w && !w.planet ? { x: w.x, z: w.z, yaw: w.yaw } : undefined; setState('loading'); setAgain((n) => n + 1); }, []);
  const choose = (d: Detail) => { if (d === level) return; setDetail(d); setLevel(d); setList(false); rebuild(); };
  // Meeting others: seen unless one hid from them. `shadow` is set only by pressing "Hide from others", whose place is
  // told as a shadow (lib/city/ghost.ts). Whoever chose the older "Walk unseen" stays hidden and tells nothing. `met`: the room one is in, with how one is seen there.
  const [unseen, setUnseen] = useState(() => kept('capetown.city.unseen'));
  const [shadow, setShadow] = useState(() => kept('capetown.city.hidden'));
  // `told`: agreed to be seen by visitors too, after the whole notice. Whoever is hidden reads a shorter one, which agrees to nothing.
  const [told, setTold] = useState(() => kept('capetown.city.open')), [toldHidden, setToldHidden] = useState(() => kept('capetown.city.told'));
  const [quiet, setQuiet] = useState(() => kept('capetown.city.notalk'));
  // A guest who read the notice and walks alone for now; and one for whom there was no place.
  const [alone, setAlone] = useState(false), [full, setFull] = useState(false);
  const [met, setMet] = useState<{ name: string; unseen: boolean; admin: boolean } | null>(null);
  // Raised when my figure changed while I am here: I come in once more, and whoever sees me asks how I look now.
  const [anew, setAnew] = useState(0);
  const [others, setOthers] = useState(0), [hidden, setHidden] = useState(0);
  // A headset (Meta Quest and the like): the village can be all around. A browser starts that only on a press.
  const [vr, setVr] = useState(false), [inVr, setInVr] = useState(false), [vrFail, setVrFail] = useState('');
  // Behind each portal lies another place (ui/city/worlds.ts). `passing`: on the way there or back.
  const [far, setFar] = useState<Behind | null>(null), [passing, setPassing] = useState(false), [lost, setLost] = useState(false), [share, setShare] = useState<number | null>(null);
  // A car or scooter: one stands at it, or drives it (lib/city/ride.ts).
  const [ride, setRide] = useState<{ kind: RideKind; on: boolean } | null>(null), [drove, setDrove] = useState(false);
  const going = useRef(false);
  const travel = useCallback((portal?: Door) => {
    // A second press while one is on the way is not a second journey.
    const v = view.current; if (!v || going.current) return;
    going.current = true;
    setPassing(true); setLost(false); setHelp(false); setList(false); setMap(false);
    // The light closes over the picture first.
    setTimeout(() => { void v.travel(portal).then(() => { if (view.current === v) { const n = v.where().planet; setFar(BEHIND[PORTALS.find((p) => p.world === n)?.app.id ?? ''] ?? null); setHelp(true); } }, () => setLost(true)).finally(() => { going.current = false; setPassing(false); setShare(null); }); }, 350);
  }, []);
  const enterVr = () => { setVrFail(''); setHelp(false); void view.current?.enterVr().catch(() => setVrFail('The headset did not start. Try once more.')); };
  const profile = useRef<((name: string) => void) | undefined>(undefined); profile.current = meet && ((name) => { if (name.startsWith('@')) meet.profile(name); });
  const looks = useRef(meet?.lookOf); looks.current = meet?.lookOf;

  useEffect(() => {
    let gone = false, made: CityView | null = null, stuff: Surfaces | null = null;
    const el = canvas.current!;
    void (async () => {
      const headset = await vrOffered();
      // A phone, a headset and a browser driven by a test draw a lighter picture of the same village.
      // A browser driven by a test counts as a small device, unless the test chose a level.
      const picture = pictureFor(level, { hand: hand || (navigator.webdriver === true && level === 'auto'), headset, weak: weak() });
      const light = import.meta.env.DEV && localStorage.getItem('capetown.city.full') ? false : picture.light;
      // Auto found the full picture too much: the lighter one from now on, at once while one walks in the village.
      const onWeak = () => { if (level !== 'auto') return; setWeak(); if (!view.current?.where().planet) rebuild(); };
      try {
        // A file that does not arrive (a weak network, a new version that went live just now) ends in the words for it, not in waiting.
        const [pictures, surfaces] = await Promise.all([signPictures(icons), loadSurfaces(light), loadPeople()]);
        await document.fonts?.ready;
        if (gone) { surfaces.close(); return; }
        stuff = surfaces;
        // A browser driven by a test program draws 3D by hand: the city then moves as usual and paints only now and then.
        made = makeCity(el, city, pictures, surfaces, { hand, picture: { ...picture, smooth: picture.smooth && !hand }, onWeak, at: from.current, onVr: setInVr, still: navigator.webdriver === true, onNear: setNear, onPortal: travel, onRide: setRide, myId: () => room.current?.me() ?? '', onLoad: setShare, onOpen: () => link.current?.click(), onPerson: (name) => profile.current?.(name), lookOf: (name, again) => looks.current?.(name, again) ?? Promise.resolve(null) });
      } catch { stuff?.close(); if (!gone) setState('failed'); return; }
      view.current = made; setVr(headset); setDrawn(light ? 'light' : 'full'); setNear(null); setRide(null); setState('ready');
      if (import.meta.env.DEV) Object.assign(window, { __city: made, __cityWeak: onWeak });
    })();
    const size = new ResizeObserver(() => view.current?.fit()); size.observe(el);
    return () => { gone = true; size.disconnect(); made?.close(); stuff?.close(); view.current = null; };
  }, [city, icons, hand, travel, level, again]);
  useEffect(() => { view.current?.pause(paused); }, [paused, state]);
  // The other planet is heard too; it keeps to the speaker button of the games.
  const [sound, hear] = useState(soundOn); useEffect(() => onSound(hear), []);
  const noise = useRef<{ rest(on: boolean): void } | null>(null);
  useEffect(() => {
    if (!far?.sound) return; let gone = false, made: { rest(on: boolean): void; close(): void } | null = null;
    void far.sound().then((start) => { if (!gone) { noise.current = made = start(); made.rest(waits.current); } }).catch(() => { /* quiet then */ });
    return () => { gone = true; made?.close(); noise.current = null; };
  }, [far]);
  useEffect(() => { noise.current?.rest(paused); }, [paused]);
  const join = meet && (!guest || (told && !alone)) ? meet.join : undefined;
  // Talking to somebody near (lib/city/talk.ts). `close`: who that is now.
  const [chat, setChat] = useState<TalkState>({ ask: null, asked: null, talk: null }), room = useRef<Meet | null>(null);
  const free = useRef({ quiet, young: false }); free.current = { quiet, young: !!meet?.young?.() };
  const busy = useRef(meet?.busy); busy.current = meet?.busy;
  const inside = useRef(false); inside.current = inVr;
  const beside = (p: Person | undefined, most: number) => { const w = view.current?.where(); return !!p && !!w && (p.planet ?? 0) === w.planet && Math.hypot(p.x - w.x, p.z - w.z) <= most; };
  const talks = useMemo(() => new Talks({
    me: () => room.current?.me() ?? '', send: (to, raw) => room.current?.talk(to, raw), changed: setChat,
    // By the places they told themselves, which may lag a step behind.
    near: (id) => beside(here.current.find((p) => p.id === id && p.here), NEAR_M + 2),
    open: () => !waits.current && !document.hidden && !free.current.quiet && !free.current.young && !inside.current && !busy.current?.(),
  }), []);
  useEffect(() => () => talks.close(), [talks]);
  // The lock of the messenger ends a talk: what was written must not stand under it.
  useEffect(() => { const t = setInterval(() => { if (talks.get().talk && document.querySelector('.lockedunder')) talks.close(); }, 400); return () => clearInterval(t); }, [talks]);
  const [close, setClose] = useState<Person | null>(null);
  useEffect(() => {
    if (state !== 'ready' || !join) return;
    let gone = false, mine: Meet | null = null, last = '', lastAt = 0;
    void join(unseen, told).then((m) => {
      if (gone) { m?.close(); return; }
      if (!m) { setFull(true); return; }
      setFull(false); room.current = mine = m; m.onLeft((id) => talks.gone(id)); m.onTalk((from, name, raw) => talks.hear(from, name, raw)); setMet({ name: m.name, unseen: m.unseen, admin: m.admin }); view.current?.aura(m.admin);
      m.onPeople((list) => { here.current = list; view.current?.people(list); setOthers(list.length); setHidden(m.hidden); view.current?.aura(m.admin);  if (import.meta.env.DEV) Object.assign(window, { __cityPeople: list }); });
    }).catch(() => { if (!gone && guest) setFull(true); /* one walks alone this time */ });
    // Where one stands is told while one walks, and now and then while one stands.
    const tell = setInterval(() => {
      const w = view.current?.where(); if (!mine || !w || view.current?.world().secret) return;
      const now = `${w.x.toFixed(2)} ${w.z.toFixed(2)} ${w.face.toFixed(1)} ${w.walking} ${w.planet} ${w.ride}`, t = Date.now();
      if (now === last && t - lastAt < TELL_STILL_MS) return;
      last = now; lastAt = t; mine.tell(w);
    }, TELL_MS);
    return () => { gone = true; clearInterval(tell); talks.gone(); mine?.close(); if (room.current === mine) room.current = null; here.current = []; view.current?.people([]); view.current?.aura(false); setMet(null); setOthers(0); setHidden(0); };
  }, [state, join, unseen, anew, told, guest, talks]);
  // Whoever stands nearest, so near that one could talk.
  useEffect(() => {
    if (!met || met.unseen) { setClose(null); return; }
    const t = setInterval(() => {
      const w = view.current?.where(), l = w && !waits.current ? here.current.filter((p) => p.here && beside(p, NEAR_M)).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z)) : [];
      setClose((had) => { const p = l.find((x) => x.id === had?.id) ?? l[0] ?? null; return p?.id === had?.id && p?.name === had?.name ? had : p; });
    }, 250);
    return () => clearInterval(t);
  }, [met]);
  // In no room, but walking: a visitor of the information site, or a shadow.
  const ghost = !join || (guest && full) ? 'visitor' : guest ? '' : unseen && shadow ? 'shadow' : '';
  useEffect(() => (state === 'ready' && ghost ? walkAsGhost(() => { const w = waits.current ? undefined : view.current?.where(); return !w || w.planet ? null : w; }, ghost === 'shadow') : undefined), [state, ghost]);
  // My own figure, as I made it; over it what others see of me: my name and photo, or nothing at all. It follows the
  // editor on my profile also while the village is open (on this device or, through the settings, another one).
  const seenAs = met && !met.unseen ? met.name : '', publish = meet?.publish;
  useEffect(() => {
    if (state !== 'ready') return;
    let gone = false;
    const dress = (again = false) => {
      const look = guest ? lookFor(visitId()) : myLook();
      view.current?.dress(look, seenAs ? { name: seenAs } : undefined, guest);
      if (!seenAs || !publish) return;
      void (async () => {
        // Nothing chosen on this device yet: what my page shows is my figure, and is not written over with the standard one.
        if (!choseLook()) { const mine = await looks.current?.(seenAs, true); if (gone) return; if (mine?.look && !choseLook()) { keepLook(mine.look); return; } }
        if (await publish(look) && again && !gone) setAnew((n) => n + 1);
        return looks.current?.(seenAs);
      })().then((got) => { if (!gone && got?.photo) view.current?.dress(look, { name: seenAs, photo: got.photo }); }).catch(() => {});
    };
    dress();
    const changed = (e: Event) => { if (!(e instanceof StorageEvent) || e.key === LOOK_KEY) dress(true); };
    window.addEventListener('storage', changed); window.addEventListener('capetown-figure', changed);
    return () => { gone = true; window.removeEventListener('storage', changed); window.removeEventListener('capetown-figure', changed); };
  }, [state, seenAs, publish, guest]);
  const hide = (on: boolean) => { keep('capetown.city.unseen', on); keep('capetown.city.hidden', on); setUnseen(on); setShadow(on); };
  const read = () => { keep('capetown.city.told', true); keep('capetown.city.open', true); setTold(true); setToldHidden(true); };
  const readHidden = () => { keep('capetown.city.told', true); setToldHidden(true); };
  /** A guest who wants to be alone is asked again before they meet anybody the next time. */
  const apart = () => { keep('capetown.city.open', false); setTold(false); setAlone(true); };
  const hush = (on: boolean) => { keep('capetown.city.notalk', on); setQuiet(on); };
  // Two with names have the ordinary chat; everybody else a talk that is gone afterwards, if neither is a child and both want such talks.
  const known = !!close && !guest && !!met?.name && close.name.startsWith('@') && !!meet?.chat, may = !!close && (known || (!quiet && !meet?.young?.()));
  const speak = () => { if (!close) return; if (known) meet!.chat!(close.name); else void talks.ask(close.id, close.name); };
  useEffect(() => { if (!help) return; const t = setTimeout(() => setHelp(false), 12000); return () => clearTimeout(t); }, [help]);
  const rolling = !!ride?.on; useEffect(() => { if (!rolling) { setDrove(false); return; } setHelp(false); setDrove(true); const t = setTimeout(() => setDrove(false), 7000); return () => clearTimeout(t); }, [rolling]);
  // The page behind must not scroll under the thumb.
  useEffect(() => { const was = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden'; return () => { document.documentElement.style.overflow = was; }; }, []);

  const open = (app: CityApp) => (e: MouseEvent) => {
    // A site of its own tells nobody that it was opened; every other app says it itself (lib/appUse.ts).
    if (app.out && app.kind) markOpened('t', app.id);
    // The gate and a site of its own are ordinary links. Everything else opens here, over the city.
    if (app.out || (app === city.gate.app && !onLeave) || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (app === city.gate.app) onLeave!(); else onOpen(app);
  };
  const walk = (id: string) => { const d = doorOf(city, id); if (d) view.current?.go(d); setList(false); setMap(false); setHelp(false); };

  // The stick under the thumb: up walks, sideways turns.
  const knob = useRef<HTMLSpanElement>(null), thumb = useRef<number | null>(null);
  const push = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown' && thumb.current === null) { thumb.current = e.pointerId; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ } }
    if (thumb.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect(), R = r.width / 2;
    let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R; const d = Math.hypot(dx, dy);
    if (d > 1) { dx /= d; dy /= d; }
    if (knob.current) knob.current.style.transform = `translate(${dx * R * 0.6}px, ${dy * R * 0.6}px)`;
    view.current?.stick(-dy, Math.abs(dx) < 0.25 ? 0 : dx); setHelp(false);
  };
  const rest = (e: ReactPointerEvent<HTMLDivElement>) => { if (thumb.current !== e.pointerId) return; thumb.current = null; if (knob.current) knob.current.style.transform = ''; view.current?.stick(0, 0); };

  const doors = (
    <div className="cyfolders">
      {city.buildings.map((b) => (
        <section key={b.folder.id}>
          <h3>{b.folder.name}</h3>
          <ul>{b.folder.apps.map((a) => state === 'failed'
            ? <li key={a.id}><a href={a.path} onClick={open(a)} {...(a.out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{a.name}</a></li>
            : <li key={a.id}><button type="button" data-walk={a.id} onClick={() => walk(a.id)}>{a.name}</button></li>)}</ul>
        </section>
      ))}
    </div>
  );

  // What somebody must know before they meet the others: once with an account, once as a guest.
  const notice = state === 'ready' && (guest ? !told && !alone : !!met && (met.unseen ? !toldHidden : !told));
  const Panel = far?.panel;
  return (
    <div className="city" data-city={state} data-near={near?.app.id ?? ''} data-where={far?.where ?? 'village'} data-detail={level} data-drawn={drawn} inert={paused}>
      <canvas key={`${level} ${again}`} ref={canvas} aria-label="The village of apps. The button Places lists every door." />
      <header className="cytop">
        {onLeave ? <span className="cybrand"><img src="/icon.svg" width={30} height={30} alt="" />{CITY_NAME}</span> : <a className="cybrand" href="/"><img src="/icon.svg" width={30} height={30} alt="" />{CITY_NAME}</a>}
        {met && <button type="button" className="cybtn cyseen" name="cityseen" aria-pressed={!met.unseen} data-seen={met.unseen ? 'unseen' : met.name || 'no name'} data-others={others} data-hidden={met.admin ? hidden : undefined} title={guest ? 'Others who are here see you. Press to walk alone.' : met.admin ? `Others who are here see you. Hidden from others: ${hidden}. Press to hide from them.` : met.unseen ? 'You are hidden from the others who are here. Press to be seen.' : 'Others who are here see you. Press to hide from them.'} onClick={() => (guest ? apart() : hide(!met.unseen))}>{met.unseen ? 'Hidden from others' : met.name || 'Seen'}{others > 0 && <i>{others}</i>}</button>}
        {state === 'ready' && guest && !met && (told || alone) && <button type="button" className="cybtn" name="citymeet" onClick={() => { read(); setAlone(false); setFull(false); setAnew((n) => n + 1); }}>{full ? 'No place now, try again' : 'Meet others'}</button>}
        {state === 'ready' && far && <button type="button" className="cybtn" name="cityback" onClick={() => travel()}>To the village</button>}
        {state === 'ready' && !far && <button type="button" className="cybtn" name="cityplaces" aria-expanded={list} onClick={() => { setList(!list); setMap(false); }}>Places</button>}
        {onLeave ? <button type="button" className="cybtn cyleave" name="cityleave" aria-label="Leave the village" title="Leave the village" onClick={onLeave}><Icon d={I.close} size={20} stroke={2.2} /></button> : <a className="cybtn cyleave" href="/" aria-label="Leave the village" title="Leave the village"><Icon d={I.close} size={20} stroke={2.2} /></a>}
      </header>
      {state === 'loading' && <p className="cynote" role="status">Building the village…</p>}
      {state === 'failed' && <div className="cylist cyplain"><h2>The village could not be drawn</h2><p>A part of it did not arrive, or this browser cannot draw in 3D. Loading the page again may help. Here is every door as a plain link.</p>{doors}</div>}
      {state === 'ready' && list && <div className="cylist" data-places><h2>Places</h2><p>Choose one and you walk there.</p><p className="cyself cydetail" role="group" aria-label="Detail of the picture"><span>Detail</span>{DETAILS.map(([d, name, what]) => <button key={d} type="button" name="citydetail" value={d} aria-pressed={level === d} title={what} onClick={() => choose(d)}>{name}</button>)}</p>{meet && <p className="cyself"><label><input type="checkbox" name="citynotalks" checked={quiet} onChange={(e) => hush(e.target.checked)} /> No talks with guests and people who show no name</label></p>}{meet && !guest && <Blocked />}{!onLeave && <p className="cyself"><a href={`${APP_URL}${CITY_PATH}`}>I have an account: walk as myself</a></p>}
        <ul className="cygate"><li><button type="button" data-walk={city.gate.app.id} onClick={() => walk(city.gate.app.id)}>The gate: {city.gate.app.name}</button></li><li><button type="button" data-walk={city.info.app.id} onClick={() => walk(city.info.app.id)}>The info point: what this world is</button></li></ul>{doors}<p className="cyself">{RIDES_HINT}</p>{city.portals.length > 0 && <p className="cyself">{PORTAL_HINT}</p>}</div>}
      {state === 'ready' && !inVr && !far && (map
        ? <><button type="button" className="cybtn cymclose" name="citymapclose" onClick={closeMap}>Close the map</button><BigMap city={city} look={look} onDoor={walk} onPlace={(x, z) => { view.current?.walk(x, z); setMap(false); setHelp(false); }} onPerson={meet && ((name) => { if (name.startsWith('@')) meet.profile(name); })} onClose={closeMap} /></>
        : !list && <SmallMap city={city} look={look} onOpen={() => { setMap(true); setHelp(false); }} />)}
      {state === 'ready' && !list && !map && help && !notice && <p className="cynote cyhelp" onClick={() => setHelp(false)}>{far ? far.note : hand ? CITY_HOW_HAND : CITY_HOW_KEYS}</p>}
      {state === 'ready' && ride?.on && drove && !list && !map && <p className="cynote cyhelp" onClick={() => setDrove(false)}>{hand ? 'Push the stick up to drive and to the side to steer.' : 'W and S or the arrows drive, A and D steer. F gets you out.'}</p>}
      {lost && <p className="cynote" role="status" onClick={() => setLost(false)}>The portal did not open. Try once more in a moment.</p>}
      {state === 'ready' && far?.sound && !inVr && <button type="button" className="cybtn cysound" name="citysound" aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Turn the sounds off' : 'Turn the sounds on'} aria-pressed={sound} onClick={() => setSound(!sound)}><Icon d={sound ? I.speaker : QUIET} size={22} /></button>}
      {Panel && far && !passing && view.current && <Suspense fallback={null}><Panel world={view.current.world()} view={view.current} account={!!meet && !guest} keeper={meet?.houses} hand={hand} /></Suspense>}
      <div className="cypass" data-on={passing} aria-hidden="true" />
      {passing && share !== null && <p className="cyload" role="status">{share < 1 ? `Opening the portal, ${Math.round(share * 100)}%` : 'Almost there'}</p>}
      {notice && !list && !map && (
        <div className="cynote cytold" role="note" data-told={guest ? 'guest' : 'account'}>
          {guest ? <>
            <p>Other people walk here too. If you meet them, they see you as a guest with a number instead of a name, on the map as well, and can ask you to talk.</p>
            <p><button type="button" name="citytold" onClick={read}>Meet others</button><button type="button" name="cityalone" className="quiet" onClick={apart}>Walk alone</button></p>
          </> : <>
            <p>{met!.unseen ? 'You are hidden from the others who are here.' : <>{met!.name ? <>Others who are here see you as <b>{met!.name}</b></> : 'Others who are here see you as a figure with no name'}, and on the map, where you are. <b>Visitors without an account see you too</b>, and somebody near you can ask you to talk.</>}</p>
            <p><button type="button" name="citytold" onClick={met!.unseen ? readHidden : read}>OK</button>{!met!.unseen && <button type="button" name="cityunseen" className="quiet" onClick={() => { readHidden(); hide(true); }}>Hide from others</button>}</p>
            {!met!.unseen && <p className="cysmallrow"><button type="button" name="citynotalk" onClick={() => { hush(true); read(); }}>OK, but no talks with guests</button></p>}
          </>}
        </div>
      )}
      {state === 'ready' && close && may && !chat.talk && !chat.ask && !chat.asked && !notice && !list && !map && !passing && !paused && !inVr && <Over key={close.id} at={() => view.current?.over(close.id) ?? null}><button type="button" className="cytalkto" name="citytalk" data-to={close.name || 'no name'} aria-label={`Talk to ${called(close.name)}`} onClick={speak}>Talk</button></Over>}
      {state === 'ready' && !inVr && <TalkWindow state={chat} talks={talks} tools={{ ...(guest ? {} : { report: (id, reason, note, lines) => room.current?.report?.(id, reason, note, lines) ?? Promise.reject(new Error('You are not in the village now.')), block: (id) => room.current?.block?.(id) ?? Promise.resolve() }), never: () => hush(true) }} />}
      {state === 'ready' && near?.app.kind && !list && !map && !passing && !paused && !notice && <DoorScroll key={near.app.id} app={near.app} />}
      {state === 'ready' && near === city.info && !list && !map && !passing && !paused && !notice && <InfoScroll guest={!onLeave} />}
      {state === 'ready' && near && !list && !map && !passing && (near.app.path === ''
        ? <button ref={link} type="button" className="cyopen" data-open={near.app.id} style={{ '--door': near.app.colour } as React.CSSProperties} onClick={() => travel(near)}>{far ? 'Back to the village' : 'Step through the portal'}{!hand && <kbd>Enter</kbd>}</button>
        :
        <a ref={link} className="cyopen" href={near.app.path} data-open={near.app.id} style={{ '--door': near.app.colour } as React.CSSProperties} onClick={open(near.app)} {...(near.app.out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {near === city.info ? <b>Read more</b> : <>{near.app.out ? 'Visit' : 'Open'} <b>{near.app.name}</b></>}{!hand && <kbd>Enter</kbd>}
        </a>
      )}
      {state === 'ready' && ride && (ride.on || !near) && !inVr && !list && !map && !passing && <button type="button" className={`cyopen cyride${near ? ' high' : ''}`} name="cityride" data-ride={ride.kind} data-on={ride.on} onClick={(e) => { e.currentTarget.blur(); view.current?.ride(); }}>{ride.on ? (ride.kind === 'car' ? 'Get out' : 'Get off') : ride.kind === 'car' ? 'Drive the car' : 'Ride the scooter'}{!hand && <kbd>F</kbd>}</button>}
      {state === 'ready' && vr && !inVr && !list && !map && !paused && (
        <div className="cyvr" data-vr>
          <button type="button" name="cityvr" onClick={enterVr}>Enter VR</button>
          <p>{vrFail || 'Left stick walks, right stick turns. Point and pull the trigger to go there; at a door the trigger opens it.'}</p>
        </div>
      )}
      {state === 'ready' && !map && !list && <div className="cystick" onPointerDown={push} onPointerMove={push} onPointerUp={rest} onPointerCancel={rest} aria-hidden="true"><span ref={knob} /></div>}
    </div>
  );
}

/** Something of the page that stands over the head of somebody in the picture and goes with them. */
function Over({ at, children }: { at: () => { x: number; y: number } | null; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), where = useRef(at); where.current = at;
  useEffect(() => {
    let id = 0;
    const go = () => { const p = where.current(), e = el.current; if (e) { e.style.visibility = p ? '' : 'hidden'; if (p) e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`; } id = requestAnimationFrame(go); };
    go(); return () => cancelAnimationFrame(id);
  }, []);
  return <div ref={el} className="cyhead">{children}</div>;
}
/** Whom one blocked in the village: their number, because most of them showed no name. */
function Blocked() {
  const [n, setN] = useState(0);
  useEffect(() => { void import('../lib/city/blocks').then((m) => m.blocks()).then(setN, () => {}); }, []);
  return n ? <p className="cyself">Blocked in the village: {n}. <button type="button" name="cityunblock" onClick={() => void import('../lib/city/blocks').then((m) => m.unblock()).then(() => setN(0), () => {})}>Unblock all</button></p> : null;
}
