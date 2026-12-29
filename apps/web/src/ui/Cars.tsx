// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Eye, canSee, forget, kept, load, square, type Seen } from '../lib/cars/eye';
import { fold, library, title, years, type Car, type Library } from '../lib/cars/library';
import { PACK_BYTES } from '../lib/cars/pack';
import { mark, read } from '../lib/cars/store';
import { onToolsArrived } from '../lib/tools/changed';
import { Full } from './Full';
import { I, Icon } from './icons';
import './cars.css';

/**
 * Cars, a tool in Apps: a library of car models to look through, and a way to name the car in a photo.
 * The library is looked through on the device (lib/cars/library.ts). A photo is looked at on the device too
 * (lib/cars/eye.ts), after one download; it goes to no server and is not kept. Kept are only the cars that
 * somebody marked as theirs.
 *
 * On the public page the library is the same; naming a car and marking one ask for the sign-in (`guest` needs
 * nothing here: lib/cars does that itself).
 */
type View = { v: 'home' } | { v: 'make'; make: string } | { v: 'car'; q: number } | { v: 'photo' };
const mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`;
const S = {
  star: <path d="m12 3.500 2.600 5.400 5.900.800-4.300 4.100 1.100 5.800L12 16.800 6.700 19.600l1.100-5.800L3.500 9.700l5.900-.800z" />,
  car: <><path d="M3.500 16.500v-3.200a2 2 0 0 1 1.300-1.900l1.700-.600 1.700-3.600a2 2 0 0 1 1.800-1.200h4.500a2 2 0 0 1 1.700.900l2.400 3.700 1.300.400a2 2 0 0 1 1.400 1.900v3.600h-2" /><path d="M9 16.500h6" /><circle cx="7" cy="16.500" r="2" /><circle cx="17" cy="16.500" r="2" /><path d="M6.500 10.800h11.200" /></>,
  out: <path d="M14 4.500h5.500V10M19.500 4.500l-8 8M10 6.500H6.500a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V14" />,
};

/** A side view for a kind of body: a drawing of ours, the same for every car of that kind. */
const SHAPES: Record<string, string> = {
  sedan: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-4.500c0-2 1.500-3.600 3.500-4l13.500-2.500 9.500-8c1.800-1.500 4-2.500 6.500-2.500h23c2.800 0 5.500 1 7.600 2.800l9.900 8.200 15 1.500c3 .300 5.500 2.800 5.500 6v3a2.500 2.500 0 0 1-2.500 2.500H92',
  hatchback: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-5c0-2 1.500-3.600 3.500-4l12.500-2.500 9.500-8c1.800-1.500 4-2.500 6.500-2.500h32c3 0 5.800 1.300 7.800 3.500l7.200 8 6.500 2c2.300.700 4 2.900 4 5.300v3.200a2.500 2.500 0 0 1-2.500 2.500H86',
  estate: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-5c0-2 1.500-3.600 3.500-4l13.500-2.500 9.500-8c1.800-1.500 4-2.500 6.500-2.500h50c2.600 0 4.900 1.500 6 3.800l3.500 7.700 2 1.500c1.300 1 2 2.500 2 4.100v4.900a2.500 2.500 0 0 1-2.500 2.500H92',
  'coupé': 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-3.500c0-2 1.500-3.700 3.500-4l17.500-3 10-6.500c2-1.300 4.400-2 6.800-2h14c3.200 0 6.300 1 8.900 2.900l13.300 9.600 13 1.500c3 .300 5.500 2.800 5.500 6v1a2.500 2.500 0 0 1-2.500 2.500H92',
  convertible: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-3.500c0-2 1.500-3.700 3.500-4l17.500-3 9-7.500M32 21h36l8 0 14 2c3 .400 5.500 2.800 5.500 6v2.500a2.500 2.500 0 0 1-2.500 2.500H92M32 21l-9 0',
  SUV: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-8c0-2 1.500-3.600 3.500-4l10.500-2 8-8.500c1.700-1.800 4-2.800 6.500-2.800h48c2.800 0 5.300 1.700 6.300 4.300l3.200 8.200 3 1.500c1.800.900 3 2.800 3 4.800v6.500a2.500 2.500 0 0 1-2.500 2.500H92',
  pickup: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-8c0-2 1.500-3.600 3.500-4l10.500-2 7-8.500c1.500-1.800 3.700-2.800 6-2.800h17c1.700 0 3 1.300 3 3v10h46c1.700 0 3 1.300 3 3v9.300a2.500 2.500 0 0 1-2.500 2.500H92M49 19.200h-30',
  van: 'M6 34h-1.500a2.500 2.500 0 0 1-2.500-2.500v-9c0-1.800.900-3.400 2.300-4.400l7.700-5.300 6-6.200c1.500-1.600 3.600-2.500 5.800-2.500h68c2.500 0 4.500 2 4.500 4.500v22.900a2.500 2.500 0 0 1-2.500 2.500H92',
};
const SHAPE_OF: Record<string, string> = { sedan: 'sedan', limousine: 'sedan', hatchback: 'hatchback', fastback: 'coupé', estate: 'estate', 'coupé': 'coupé', targa: 'coupé', convertible: 'convertible', roadster: 'convertible', buggy: 'convertible', SUV: 'SUV', pickup: 'pickup', van: 'van', minivan: 'van' };
const shapeOf = (c: Car): string => SHAPE_OF[c.body[0]] ?? (c.cls.some((x) => x === 'SUV' || x === 'off-road car') ? 'SUV' : c.cls.some((x) => x === 'sports car' || x === 'supercar' || x === 'grand tourer') ? 'coupé' : c.cls.includes('van') || c.cls.includes('minivan') ? 'van' : c.cls.includes('pickup') ? 'pickup' : 'sedan');
function Shape({ car, size = 120 }: { car: Car; size?: number }) {
  const k = shapeOf(car), long = k === 'hatchback' ? 86 : 92;
  return (
    <svg className="crshape" data-shape={k} width={size} height={size * 0.4} viewBox="0 0 100 40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={SHAPES[k]} /><path d={`M30 34h${long - 44}`} /><circle cx="18" cy="33" r="5.500" /><circle cx={long - 12 + 4} cy="33" r="5.500" />
    </svg>
  );
}
const mm = (n: number) => `${(n / 1000).toFixed(2)} m`;
const list = (a: string[]) => a.join(', ');

export default function Cars({ onClose }: { guest?: boolean; onClose: () => void }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [path, setPath] = useState<View[]>([{ v: 'home' }]);
  const [mine, setMine] = useState<number[]>([]);
  const here = useRef(true);
  const view = path[path.length - 1];
  const go = useCallback((v: View) => setPath((p) => [...p, v]), []);
  const back = () => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p));

  const open = useCallback(() => { setErr(null); library().then((l) => { if (here.current) setLib(l); }, (e) => { if (here.current) setErr(e.message); }); }, []);
  useEffect(() => {
    here.current = true;
    open();
    const mineNow = () => { void read().then((k) => { if (here.current) setMine(k.mine); }); };
    mineNow();
    // Cars that another device of mine marked meanwhile.
    const off = onToolsArrived(mineNow);
    return () => { here.current = false; off(); };
  }, [open]);
  const toggle = (q: number) => { mark(q, !mine.includes(q)).then((k) => { if (here.current) setMine(k.mine); }, () => {}); };

  const car = view.v === 'car' && lib ? lib.byNumber(view.q) : null;
  const head = view.v === 'home' ? 'Cars' : view.v === 'make' ? view.make : view.v === 'photo' ? 'Which car is this?' : car ? car.make : 'Cars';
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal cars" role="dialog" aria-label="Cars" data-cars={!lib ? (err ? 'error' : 'wait') : view.v} onClick={(e) => e.stopPropagation()}>
        <header>
          {path.length > 1 && <button className="round flat" name="cr-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b>{head}</b>
          <Full app="cars" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body" key={path.length}>
          {err && <p className="error" role="alert">{err} <button className="link" onClick={open}>Try again</button></p>}
          {!lib && !err && <p className="muted" role="status">Loading the library…</p>}
          {lib && view.v === 'home' && <Home lib={lib} mine={mine} go={go} />}
          {lib && view.v === 'make' && <Make lib={lib} make={view.make} go={go} />}
          {lib && view.v === 'car' && (car ? <One lib={lib} car={car} marked={mine.includes(car.q)} onMark={() => toggle(car.q)} go={go} /> : <p className="muted">This car is no longer in the library.</p>)}
          {lib && view.v === 'photo' && <Photo lib={lib} go={go} />}
        </div>
      </div>
    </div>
  );
}

function Row({ car, go, more }: { car: Car; go: (v: View) => void; more?: ReactNode }) {
  return (
    <button name="cr-car" data-q={car.q} onClick={() => go({ v: 'car', q: car.q })}>
      <Shape car={car} size={62} />
      <span className="grow"><span className="rowtitle">{title(car)}</span><span className="small muted">{[years(car), car.body.slice(0, 2).join(', ') || car.cls[0]].filter(Boolean).join(' · ')}</span></span>
      {more}
    </button>
  );
}

// ---------- the library ----------
const TOP_MAKES = 24;
function Home({ lib, mine, go }: { lib: Library; mine: number[]; go: (v: View) => void }) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const found = useMemo(() => lib.find(text), [lib, text]);
  const known = useMemo(() => [...lib.makes].sort((a, b) => b.weight - a.weight).slice(0, TOP_MAKES).sort((a, b) => a.name.localeCompare(b.name)), [lib]);
  const makes = useMemo(() => { const t = fold(text.trim()); return t.length < 2 ? [] : lib.makes.filter((m) => fold(m.name).startsWith(t)).slice(0, 4); }, [lib, text]);
  const own = useMemo(() => mine.map((q) => lib.byNumber(q)).filter((c): c is Car => !!c), [lib, mine]);
  const asked = text.trim().length > 1;
  return <>
    <input type="search" name="cr-find" aria-label="Find a car" placeholder="Find a make or a model" autoComplete="off" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
    {asked && (
      <div className="crlist" aria-live="polite">
        {makes.map((m) => <button key={m.name} name="cr-make" data-make={m.name} onClick={() => go({ v: 'make', make: m.name })}><span className="crsign"><Icon d={S.car} size={22} /></span><span className="grow"><span className="rowtitle">{m.name}</span><span className="small muted">{m.count} {m.count === 1 ? 'car' : 'cars'}</span></span></button>)}
        {found.map((c) => <Row key={c.at} car={c} go={go} />)}
        {!found.length && !makes.length && <p className="muted">No car with this name. Try the make alone, or fewer letters.</p>}
      </div>
    )}
    {!asked && <>
      <button className="crphoto" name="cr-photo" onClick={() => go({ v: 'photo' })}><Icon d={I.camera} size={26} /><span className="grow"><b>Which car is this?</b><span className="small">Name a car by its photo</span></span></button>
      {own.length > 0 && <section aria-label="My cars"><h3>My cars</h3><div className="crlist">{own.map((c) => <Row key={c.at} car={c} go={go} />)}</div></section>}
      <section aria-label="Makes">
        <h3>{all ? 'All makes' : 'Best-known makes'}<button className="link" name="cr-all" onClick={() => setAll(!all)}>{all ? 'Best-known makes' : `All ${lib.makes.length} makes`}</button></h3>
        <div className="crmakes">{(all ? lib.makes : known).map((m) => <button key={m.name} name="cr-make" data-make={m.name} onClick={() => go({ v: 'make', make: m.name })}><b>{m.name}</b><span className="small muted">{m.count}</span></button>)}</div>
      </section>
      <p className="small muted">{lib.count.toLocaleString('en')} cars of {lib.makes.length} makes, looked through on this device. The facts are from <a href="https://www.wikidata.org/" target="_blank" rel="noopener noreferrer">Wikidata</a> (CC0) and <a href="https://en.wikipedia.org/" target="_blank" rel="noopener noreferrer">Wikipedia</a>, and can have gaps and mistakes.</p>
    </>}
  </>;
}

function Make({ lib, make, go }: { lib: Library; make: string; go: (v: View) => void }) {
  const [text, setText] = useState('');
  const cars = useMemo(() => lib.of(make), [lib, make]);
  const shown = useMemo(() => { const t = fold(text.trim()); return t ? cars.filter((c) => fold(c.name).includes(t) || c.also.some((a) => fold(a).includes(t))) : cars; }, [cars, text]);
  return <>
    {cars.length > 12 && <input type="search" name="cr-in" aria-label={`Find a ${make}`} placeholder={`Find among ${cars.length} cars`} autoComplete="off" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />}
    <div className="crlist">{shown.map((c) => <Row key={c.at} car={c} go={go} />)}{!shown.length && <p className="muted">No {make} with this name.</p>}</div>
  </>;
}

function One({ lib, car, marked, onMark, go }: { lib: Library; car: Car; marked: boolean; onMark: () => void; go: (v: View) => void }) {
  const before = lib.at(car.before), after = lib.at(car.after), y = years(car);
  const fact = (name: string, value: string | false, more?: string) => value && <div className="crtile"><span className="small muted">{name}</span><b>{value}</b>{more && <span className="small muted">{more}</span>}</div>;
  const bare = !y && !car.body.length && !car.cls.length && !car.drive.length && !car.fuel.length && !car.length && !car.mass;
  return <>
    <section className="crtop">
      <div className="grow">
        <h2 data-car-name>{title(car)}</h2>
        <p className="muted">{y ? `Made ${y}` : 'Years not written down'}</p>
        <button className={marked ? 'secondary cron' : 'secondary'} name="cr-mark" aria-pressed={marked} onClick={onMark}><Icon d={S.star} size={19} /> {marked ? 'One of my cars' : 'Add to my cars'}</button>
      </div>
      <Shape car={car} size={150} />
    </section>
    <section className="crtiles" aria-label="Facts">
      {fact('Body', car.body.length > 0 && list(car.body))}
      {fact('Class', car.cls.length > 0 && list(car.cls))}
      {fact('Drive', car.drive.length > 0 && list(car.drive))}
      {fact('Runs on', car.fuel.length > 0 && list(car.fuel))}
      {fact('Length', car.length > 0 && mm(car.length))}
      {fact('Width', car.width > 0 && mm(car.width))}
      {fact('Height', car.height > 0 && mm(car.height))}
      {fact('Weight', car.mass > 0 && `${car.mass.toLocaleString('en')} kg`)}
    </section>
    {bare && <p className="muted">The library knows this car by name only.</p>}
    {car.also.length > 0 && <p><span className="muted">Also called </span>{list(car.also)}</p>}
    {(before || after) && <section aria-label="Before and after"><h3>Before and after</h3><div className="crlist">
      {before && <Row car={before} go={go} more={<span className="small muted">before</span>} />}
      {after && <Row car={after} go={go} more={<span className="small muted">after</span>} />}
    </div></section>}
    <button className="link crmore" name="cr-make" onClick={() => go({ v: 'make', make: car.make })}>All cars of {car.make}</button>
    {car.page && <p><a className="crout" href={`https://en.wikipedia.org/wiki/${encodeURIComponent(car.page.replace(/ /g, '_'))}`} target="_blank" rel="noopener noreferrer"><Icon d={S.out} size={18} /> Read about it on Wikipedia</a></p>}
    <p className="small muted">The drawing shows the kind of body, not this car.</p>
  </>;
}

// ---------- a car by its photo ----------
function Photo({ lib, go }: { lib: Library; go: (v: View) => void }) {
  const [able] = useState(canSee);
  const [have, setHave] = useState<boolean | null>(null);
  const [got, setGot] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<Seen | null>(null);
  const eye = useRef<Eye | null>(null), loading = useRef<AbortController | null>(null), here = useRef(true), turn = useRef(0);
  const size = PACK_BYTES();

  useEffect(() => {
    here.current = true;
    const e = (eye.current = new Eye());
    if (able) kept().then((h) => { if (here.current) setHave(h); }, () => { if (here.current) { setHave(false); setErr('This browser does not let GateCape keep the download. In a private window that is normal.'); } });
    return () => { here.current = false; e.close(); loading.current?.abort(); };
  }, [able]);

  const fetchIt = () => {
    loading.current?.abort();
    const stop = (loading.current = new AbortController());
    setErr(null); setGot(0);
    load((n) => { if (!stop.signal.aborted && here.current) setGot(n); }, stop.signal)
      .catch((e) => { if (!stop.signal.aborted && here.current) setErr(e.message); })
      .then(() => kept()).then((h) => { if (here.current) setHave(h); }).catch(() => {})
      .finally(() => { if (loading.current === stop) { loading.current = null; if (here.current) setGot(null); } });
  };
  const look = async (file: File | undefined) => {
    if (!file) return;
    const id = ++turn.current;
    setErr(null); setSeen(null); setBusy(true);
    try {
      const s = await square(file);
      if (id !== turn.current || !here.current) return;
      setShown(s.shown);
      const r = await eye.current!.see(s.image);
      if (id === turn.current && here.current) setSeen(r);
    } catch (e) { if (id === turn.current && here.current) setErr((e as Error).message); }
    finally { if (id === turn.current && here.current) setBusy(false); }
  };
  const guesses = useMemo(() => (seen?.cars ?? []).map((g) => ({ g, car: lib.byNumber(g.q) })).filter((x): x is { g: Seen['cars'][number]; car: Car } => !!x.car).slice(0, 5), [seen, lib]);
  const sure = guesses[0] && guesses[0].g.share >= 0.5;

  return (
    <div className="crsee" data-see={!able ? 'unable' : have === null ? 'wait' : got !== null ? 'loading' : !have ? 'missing' : busy ? 'busy' : seen ? (seen.none ? 'none' : 'seen') : 'ready'}>
      {!able && <p className="error" role="alert">This browser is too old to look at photos on the device. An iPhone needs iOS 16.4 or newer.</p>}
      {able && have === false && (
        <div className="crget">
          <Icon d={I.camera} size={40} />
          {got === null ? <>
            <p>GateCape looks at the photo <b>on this device</b>: it goes to no server and is not kept. For that it needs a download of {mb(size)}, once.</p>
            <button name="cr-load" onClick={fetchIt}>Download</button>
          </> : <>
            <p role="status">Downloading: {mb(got)} of {mb(size)}</p>
            <progress max={size} value={got} aria-label="Download" />
            <button className="secondary" name="cr-stop" onClick={() => loading.current?.abort()}>Stop</button>
          </>}
        </div>
      )}
      {able && have && <>
        {shown && <img className="crshot" src={shown} alt="The part of your photo that was looked at" />}
        {!shown && <p className="crhint muted">Take or choose a photo with one car in the middle. The whole car from the front, the side or the back works best.</p>}
        <label className={`crpick${busy ? ' wait' : ''}`}><Icon d={I.camera} size={22} /> {shown ? 'Another photo' : 'Take or choose a photo'}
          <input type="file" name="cr-file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void look(f); }} />
        </label>
        {busy && <p className="muted" role="status">Looking at the photo…</p>}
        {seen && seen.none && <p role="status"><b>No car found in this photo.</b> <span className="muted">Try one with the whole car in the middle.</span></p>}
        {seen && !seen.none && <section aria-label="Likely cars">
          <h3>{sure ? 'Most likely' : 'It could be one of these'}</h3>
          <div className="crlist">{guesses.map(({ g, car }, i) => (
            <button key={car.at} name="cr-guess" data-q={car.q} onClick={() => go({ v: 'car', q: car.q })}>
              <Shape car={car} size={62} />
              <span className="grow"><span className="rowtitle">{title(car)}</span><span className="small muted">{years(car)}</span><span className="crbar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.round(g.share * 100))}%` }} /></span></span>
              <span className="small muted">{i === 0 && sure ? 'best guess' : `${Math.round(g.share * 100)} %`}</span>
            </button>
          ))}</div>
          <p className="small muted">A guess, not a certainty: cars of one maker, and one model over the years, look much alike. In tests the right model was among the five in about seven photos of ten.</p>
        </section>}
      </>}
      {err && <p className="error small" role="alert">{err}</p>}
      {able && have && <p className="small muted">Looked at on this device. Your photo goes to no server and is not kept. <button className="link" name="cr-forget" onClick={() => { eye.current?.close(); void forget().then(() => { if (here.current) { setHave(false); setSeen(null); setShown(null); } }); }}>Delete the download ({mb(size)})</button></p>}
    </div>
  );
}
