// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { CITY_HOW_HAND, CITY_HOW_KEYS, CITY_NAME, PLANET_NOTE } from '../lib/citySite';
import { walkAsGhost } from '../lib/city/ghost';
import { doorOf, plan, type CityApp, type Door } from '../lib/city/plan';
import { TELL_MS, TELL_STILL_MS, type Meet, type Person } from '../lib/city/people';
import { onSound, setSound, soundOn } from '../lib/gameSound';
import { LOOK_KEY, myLook, type Look } from '../lib/figure/look';
import { BigMap, SmallMap, type MapNow } from './city/CityMap';
import { cityFolders, signPictures } from './city/folders';
import { loadPeople } from './figure3d';
import { loadSurfaces, type Surfaces } from './city/surfaces';
import { makeCity, vrOffered, type CityView } from './city/view';
import { I, Icon } from './icons';
import './city.css';

/**
 * The city of apps: a town in 3D with a building for every folder of Apps and a door for every game and tool. It
 * fills the window. Somebody who stands at a door gets a button that opens what is behind it; the page that shows
 * the city opens it over the city (`onOpen`) and tells it to wait meanwhile (`paused`).
 * The whole of it, three.js included, is downloaded when the city is entered and not before.
 */
const QUIET = <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.500 9.500l5 5M21.500 9.500l-5 5" /></>;
const kept = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const keep = (k: string, on: boolean) => { try { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch { /* not kept then */ } };

export default function City({ paused, onOpen, onLeave, meet }: { paused: boolean; onOpen: (app: CityApp) => void; /** In the messenger: the cross and the gate lead back to the chats this way, not to another page. */ onLeave?: () => void; /** In an account: the way to meet the others who are here, and to somebody's profile. Without it one walks alone. */ meet?: { join: (unseen: boolean) => Promise<Meet>; profile: (name: string) => void; /** What a public profile shows of somebody: their figure and photo. */ lookOf: (name: string) => Promise<{ look?: Look; photo?: CanvasImageSource } | null>; /** Puts my own figure on my public page, if I have one. */ publish: (look: Look) => Promise<boolean> } }) {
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
  // Meeting others: seen unless one hid from them. `shadow` is set only by pressing "Hide from others", whose place is
  // told as a shadow (lib/city/ghost.ts). Whoever chose the older "Walk unseen" stays hidden and tells nothing. `met`: the room one is in, with how one is seen there.
  const [unseen, setUnseen] = useState(() => kept('capetown.city.unseen'));
  const [shadow, setShadow] = useState(() => kept('capetown.city.hidden'));
  const [told, setTold] = useState(() => kept('capetown.city.told'));
  const [met, setMet] = useState<{ name: string; unseen: boolean; admin: boolean } | null>(null);
  const [others, setOthers] = useState(0), [hidden, setHidden] = useState(0);
  // A headset (Meta Quest and the like): the village can be all around. A browser starts that only on a press.
  const [vr, setVr] = useState(false), [inVr, setInVr] = useState(false), [vrFail, setVrFail] = useState('');
  // Through the portal lies another planet (ui/city/planet.ts). `passing`: on the way there or back.
  const [far, setFar] = useState(false), [passing, setPassing] = useState(false), [lost, setLost] = useState(false);
  const travel = useCallback(() => {
    const v = view.current; if (!v) return;
    setPassing(true); setLost(false); setHelp(false); setList(false); setMap(false);
    // The light closes over the picture first.
    setTimeout(() => { void v.travel().then(() => { if (view.current === v) { setFar(v.where().planet); setHelp(true); } }, () => setLost(true)).finally(() => setPassing(false)); }, 350);
  }, []);
  const enterVr = () => { setVrFail(''); setHelp(false); void view.current?.enterVr().catch(() => setVrFail('The headset did not start. Try once more.')); };
  const profile = useRef(meet?.profile); profile.current = meet?.profile;
  const looks = useRef(meet?.lookOf); looks.current = meet?.lookOf;

  useEffect(() => {
    let gone = false, made: CityView | null = null, stuff: Surfaces | null = null;
    const el = canvas.current!;
    void (async () => {
      const headset = await vrOffered();
      // A phone, a headset and a browser driven by a test draw a lighter picture of the same village.
      const light = import.meta.env.DEV && localStorage.getItem('capetown.city.full') ? false : hand || headset || navigator.webdriver === true;
      try {
        // A file that does not arrive (a weak network, a new version that went live just now) ends in the words for it, not in waiting.
        const [pictures, surfaces] = await Promise.all([signPictures(icons), loadSurfaces(light), loadPeople()]);
        await document.fonts?.ready;
        if (gone) { surfaces.close(); return; }
        stuff = surfaces;
        // A browser driven by a test program draws 3D by hand: the city then moves as usual and paints only now and then.
        made = makeCity(el, city, pictures, surfaces, { hand, onVr: setInVr, still: navigator.webdriver === true, onNear: setNear, onPortal: travel, onOpen: () => link.current?.click(), onPerson: (name) => profile.current?.(name), lookOf: (name) => looks.current?.(name) ?? Promise.resolve(null) });
      } catch { stuff?.close(); if (!gone) setState('failed'); return; }
      view.current = made; setVr(headset); setState('ready');
      if (import.meta.env.DEV) Object.assign(window, { __city: made });
    })();
    const size = new ResizeObserver(() => view.current?.fit()); size.observe(el);
    return () => { gone = true; size.disconnect(); made?.close(); stuff?.close(); view.current = null; };
  }, [city, icons, hand, travel]);
  useEffect(() => { view.current?.pause(paused); }, [paused, state]);
  // The other planet is heard too; it keeps to the speaker button of the games.
  const [sound, hear] = useState(soundOn); useEffect(() => onSound(hear), []);
  const noise = useRef<{ rest(on: boolean): void } | null>(null);
  useEffect(() => {
    if (!far) return; let gone = false, made: { rest(on: boolean): void; close(): void } | null = null;
    void import('./city/planetSound').then((m) => { if (!gone) { noise.current = made = m.planetSound(); made.rest(waits.current); } }).catch(() => { /* quiet then */ });
    return () => { gone = true; made?.close(); noise.current = null; };
  }, [far]);
  useEffect(() => { noise.current?.rest(paused); }, [paused]);
  const join = meet?.join;
  useEffect(() => {
    if (state !== 'ready' || !join) return;
    let gone = false, room: Meet | null = null, last = '', lastAt = 0;
    void join(unseen).then((m) => {
      if (gone) { m.close(); return; }
      room = m; setMet({ name: m.name, unseen: m.unseen, admin: m.admin }); view.current?.aura(m.admin);
      m.onPeople((list) => { here.current = list; view.current?.people(list); setOthers(list.length); setHidden(m.hidden); view.current?.aura(m.admin);  if (import.meta.env.DEV) Object.assign(window, { __cityPeople: list }); });
    }).catch(() => { /* one walks alone this time */ });
    // Where one stands is told while one walks, and now and then while one stands.
    const tell = setInterval(() => {
      const w = view.current?.where(); if (!room || !w) return;
      const now = `${w.x.toFixed(2)} ${w.z.toFixed(2)} ${w.face.toFixed(1)} ${w.walking} ${w.planet}`, t = Date.now();
      if (now === last && t - lastAt < TELL_STILL_MS) return;
      last = now; lastAt = t; room.tell(w);
    }, TELL_MS);
    return () => { gone = true; clearInterval(tell); room?.close(); here.current = []; view.current?.people([]); view.current?.aura(false); setMet(null); setOthers(0); setHidden(0); };
  }, [state, join, unseen]);
  // In no room, but walking: a visitor of the information site, or a shadow.
  const ghost = !join ? 'visitor' : unseen && shadow ? 'shadow' : '';
  useEffect(() => (state === 'ready' && ghost ? walkAsGhost(() => { const w = waits.current ? undefined : view.current?.where(); return !w || w.planet ? null : w; }, ghost === 'shadow') : undefined), [state, ghost]);
  // My own figure, as I made it; over it what others see of me: my name and photo, or nothing at all. It follows the
  // editor on my profile also while the village is open (on this device or, through the settings, another one).
  const seenAs = met && !met.unseen ? met.name : '', publish = meet?.publish;
  useEffect(() => {
    if (state !== 'ready') return;
    let gone = false;
    const dress = () => {
      const look = myLook();
      view.current?.dress(look, seenAs ? { name: seenAs } : undefined);
      if (!seenAs || !publish) return;
      void publish(look).then(() => looks.current?.(seenAs)).then((got) => { if (!gone && got?.photo) view.current?.dress(look, { name: seenAs, photo: got.photo }); }).catch(() => {});
    };
    dress();
    const changed = (e: Event) => { if (!(e instanceof StorageEvent) || e.key === LOOK_KEY) dress(); };
    window.addEventListener('storage', changed); window.addEventListener('capetown-figure', changed);
    return () => { gone = true; window.removeEventListener('storage', changed); window.removeEventListener('capetown-figure', changed); };
  }, [state, seenAs, publish]);
  const hide = (on: boolean) => { keep('capetown.city.unseen', on); keep('capetown.city.hidden', on); setUnseen(on); setShadow(on); };
  const read = () => { keep('capetown.city.told', true); setTold(true); };
  useEffect(() => { if (!help) return; const t = setTimeout(() => setHelp(false), 12000); return () => clearTimeout(t); }, [help]);
  // The page behind must not scroll under the thumb.
  useEffect(() => { const was = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden'; return () => { document.documentElement.style.overflow = was; }; }, []);

  const open = (app: CityApp) => (e: MouseEvent) => {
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

  return (
    <div className="city" data-city={state} data-near={near?.app.id ?? ''} data-where={far ? 'planet' : 'village'} inert={paused}>
      <canvas ref={canvas} aria-label="The village of apps. The button Places lists every door." />
      <header className="cytop">
        {onLeave ? <span className="cybrand"><img src="/icon.svg" width={30} height={30} alt="" />{CITY_NAME}</span> : <a className="cybrand" href="/"><img src="/icon.svg" width={30} height={30} alt="" />{CITY_NAME}</a>}
        {met && <button type="button" className="cybtn cyseen" name="cityseen" aria-pressed={!met.unseen} data-seen={met.unseen ? 'unseen' : met.name || 'no name'} data-others={others} data-hidden={met.admin ? hidden : undefined} title={met.admin ? `Others who are here see you. Hidden from others: ${hidden}. Press to hide from them.` : met.unseen ? 'You are hidden from the others who are here. Press to be seen.' : 'Others who are here see you. Press to hide from them.'} onClick={() => hide(!met.unseen)}>{met.unseen ? 'Hidden from others' : met.name || 'Seen'}{others > 0 && <i>{others}</i>}</button>}
        {state === 'ready' && far && <button type="button" className="cybtn" name="cityback" onClick={travel}>To the village</button>}
        {state === 'ready' && !far && <button type="button" className="cybtn" name="cityplaces" aria-expanded={list} onClick={() => { setList(!list); setMap(false); }}>Places</button>}
        {onLeave ? <button type="button" className="cybtn cyleave" name="cityleave" aria-label="Leave the village" title="Leave the village" onClick={onLeave}><Icon d={I.close} size={20} stroke={2.2} /></button> : <a className="cybtn cyleave" href="/" aria-label="Leave the village" title="Leave the village"><Icon d={I.close} size={20} stroke={2.2} /></a>}
      </header>
      {state === 'loading' && <p className="cynote" role="status">Building the village…</p>}
      {state === 'failed' && <div className="cylist cyplain"><h2>The village could not be drawn</h2><p>A part of it did not arrive, or this browser cannot draw in 3D. Loading the page again may help. Here is every door as a plain link.</p>{doors}</div>}
      {state === 'ready' && list && <div className="cylist" data-places><h2>Places</h2><p>Choose one and you walk there.</p>
        <ul className="cygate"><li><button type="button" data-walk={city.gate.app.id} onClick={() => walk(city.gate.app.id)}>The gate: {city.gate.app.name}</button></li><li><button type="button" data-walk={city.portal.app.id} onClick={() => walk(city.portal.app.id)}>The portal: another planet</button></li></ul>{doors}</div>}
      {state === 'ready' && !inVr && !far && (map
        ? <><button type="button" className="cybtn cymclose" name="citymapclose" onClick={closeMap}>Close the map</button><BigMap city={city} look={look} onDoor={walk} onPlace={(x, z) => { view.current?.walk(x, z); setMap(false); setHelp(false); }} onPerson={meet && ((name) => meet.profile(name))} onClose={closeMap} /></>
        : !list && <SmallMap city={city} look={look} onOpen={() => { setMap(true); setHelp(false); }} />)}
      {state === 'ready' && !list && !map && help && !(met && !told) && <p className="cynote cyhelp" onClick={() => setHelp(false)}>{far ? PLANET_NOTE : hand ? CITY_HOW_HAND : CITY_HOW_KEYS}</p>}
      {lost && <p className="cynote" role="status" onClick={() => setLost(false)}>The portal did not open. Try once more in a moment.</p>}
      {state === 'ready' && far && !inVr && <button type="button" className="cybtn cysound" name="citysound" aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Turn the sounds off' : 'Turn the sounds on'} aria-pressed={sound} onClick={() => setSound(!sound)}><Icon d={sound ? I.speaker : QUIET} size={22} /></button>}
      <div className="cypass" data-on={passing} aria-hidden="true" />
      {met && !told && !list && !map && (
        <div className="cynote cytold" role="note" data-told>
          <p>{met.unseen ? 'You are hidden from the others who are here.' : met.name ? <>Others who are here see you as <b>{met.name}</b>, and on the map, where you are.</> : 'Others who are here see you as a figure with no name, and on the map, where you are.'}</p>
          <p><button type="button" name="citytold" onClick={read}>OK</button>{!met.unseen && <button type="button" name="cityunseen" className="quiet" onClick={() => { read(); hide(true); }}>Hide from others</button>}</p>
        </div>
      )}
      {state === 'ready' && near && !list && !map && !passing && (near.app.path === ''
        ? <button ref={link} type="button" className="cyopen" data-open={near.app.id} style={{ '--door': near.app.colour } as React.CSSProperties} onClick={travel}>{far ? 'Back to the village' : 'Step through the portal'}{!hand && <kbd>Enter</kbd>}</button>
        :
        <a ref={link} className="cyopen" href={near.app.path} data-open={near.app.id} style={{ '--door': near.app.colour } as React.CSSProperties} onClick={open(near.app)} {...(near.app.out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {near.app.out ? 'Visit' : 'Open'} <b>{near.app.name}</b>{!hand && <kbd>Enter</kbd>}
        </a>
      )}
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
