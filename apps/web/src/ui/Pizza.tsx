// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { sfx } from '../lib/gameSound';
import { keyOf } from '../lib/games/keys';
import { L, TRIPS, carAt, laneDir, laneTo, lightOf, loadPizza, newGame, openTrips, savePizza, signAhead, starsOf, step, type Dir, type Game, type Happened, type Kept, type Mistake, type SignId } from '../lib/games/pizza';
import { G, GameHead, Lbl } from './GameKit';
import { withRules } from './Rules';
import { PizzaView } from './pizzaView';
import { drawSign, trafficLight } from './roadSigns';

type Pic = SignId | 'left';
/** What every sign is called and what it asks for, in words a child can read. */
const SAYS: Record<Pic, { name: string; text: string }> = {
  stop: { name: 'Stop', text: 'Stand still at the line. Look, then go.' },
  yield: { name: 'Give way', text: 'Cars on the other road go first.' },
  major: { name: 'Priority road', text: 'You go first here.' },
  next: { name: 'Priority', text: 'You go first at the next crossing.' },
  light: { name: 'Traffic light', text: 'Red: stop. Green: go.' },
  zebra: { name: 'Zebra crossing', text: 'People who want to cross go first.' },
  noentry: { name: 'No entry', text: 'You may not drive into this road.' },
  oneway: { name: 'One-way road', text: 'All cars drive the way of the arrow.' },
  only: { name: 'This way only', text: 'Drive only where the white arrow points.' },
  slow: { name: 'Not faster than 30', text: 'Press the turtle and drive slowly.' },
  slowend: { name: 'End of 30', text: 'Now you may drive faster again.' },
  right: { name: 'No sign?', text: 'The car from the right goes first.' },
  round: { name: 'Roundabout', text: 'Cars in the circle go first. Drive around the island.' },
  rail: { name: 'Level crossing', text: 'Red lamps blink or the bars close: stop. The train goes first.' },
  closed: { name: 'Closed road', text: 'No cars may drive here. Take another way.' },
  siren: { name: 'Blue light', text: 'Blue light and siren: let it go first, always.' },
  left: { name: 'Turning left', text: 'Let the cars that come towards you pass first.' },
};
/** The picture and the line for each mistake. */
const OOPS: Record<Mistake, { sign: Pic; text: string }> = {
  stop: { sign: 'stop', text: 'Let go of the arrow and stand still at the line. Look, then go.' },
  yield: { sign: 'yield', text: 'A car is coming on the other road. It goes first.' },
  right: { sign: 'right', text: 'There is no sign here. The car from the right goes first.' },
  left: { sign: 'left', text: 'You turn left. The car that comes towards you goes first.' },
  red: { sign: 'light', text: 'Red means stop. Wait for green.' },
  amber: { sign: 'light', text: 'Yellow means: it will be red soon. Stop and wait.' },
  entry: { sign: 'noentry', text: 'You may not drive into this road. Take another way.' },
  closed: { sign: 'closed', text: 'This road is closed for all cars. Take another way.' },
  round: { sign: 'round', text: 'A car is in the circle. It goes first. Wait until the way is free.' },
  rail: { sign: 'rail', text: 'A train is coming. Stop at the line and wait until the way is open.' },
  siren: { sign: 'siren', text: 'The ambulance is in a hurry. Wait and let it go first.' },
  only: { sign: 'only', text: 'Drive only where the white arrow points.' },
  zebra: { sign: 'zebra', text: 'Somebody wants to cross. Stop and let them go first.' },
  speed: { sign: 'slow', text: 'Not faster than 30 here. Press the turtle in time.' },
};
const ARROWS: { name: string; d: Dir; label: string; at: string }[] = [{ name: 'pz-up', d: 0, label: 'Up', at: '2 / 1' }, { name: 'pz-left', d: 3, label: 'Left', at: '1 / 2' }, { name: 'pz-down', d: 2, label: 'Down', at: '2 / 2' }, { name: 'pz-right', d: 1, label: 'Right', at: '3 / 2' }];
const KEYS: Record<string, Dir> = { ArrowUp: 0, w: 0, ArrowRight: 1, d: 1, ArrowDown: 2, s: 2, ArrowLeft: 3, a: 3 };

/** A sign as a picture of its own. For blue arrows `d` and `ways` turn it as it stands on the map. */
function Sign({ id, size, d, ways, light }: { id: Pic; size: number; d?: Dir; ways?: Dir[]; light?: 'green' | 'amber' | 'red' | 'ready' }) {
  const ref = useRef<HTMLCanvasElement>(null), k = ways?.join();
  useEffect(() => { const c = ref.current?.getContext('2d'); if (!c) return; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 192, 192); if (light) trafficLight(c, 96, 96, 90, light); else drawSign(c, id, 96, 96, 90, d, ways); }, [id, d, k, light]);
  return <canvas ref={ref} width={192} height={192} style={{ width: size, height: size }} role="img" aria-label={SAYS[id].name} />;
}
const Stars = ({ n, big }: { n: number; big?: boolean }) => <span className={`pzstars${big ? ' big' : ''}`} role="img" aria-label={`${n} of 3 stars`}>{[1, 2, 3].map((i) => <svg key={i} viewBox="0 0 24 24" className={n >= i ? 'on' : ''} aria-hidden="true"><path d="M12 2.500l2.900 6.200 6.800.8-5 4.700 1.300 6.700-6-3.300-6 3.300 1.300-6.700-5-4.700 6.800-.8z" /></svg>)}</span>;
const Turtle = () => <svg viewBox="0 0 48 32" aria-hidden="true"><path d="M8 24a15 13 0 0 1 30 0z" fill="#4fae57" stroke="currentColor" strokeWidth="2.500" strokeLinejoin="round" /><path d="M16 14l7 4 7-4M23 18v6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M37 23c1-6 8-6 8 0 0 3-4 3-8 2M11 25v4M34 25v4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>;

type Card = { kind: 'intro' } | { kind: 'oops'; m: Mistake; d: Dir; ways?: Dir[] } | { kind: 'end' } | { kind: 'trips' } | null;
interface Hud { trip: number; home: number; stars: number; slow: boolean; sign?: SignId; d: Dir; ways?: Dir[]; light?: 'green' | 'amber' | 'red' | 'ready'; note: string; near: boolean }
const upright = () => window.matchMedia('(max-width: 760px) and (orientation: portrait)').matches;

/**
 * Pizza Driver, for children: bring the pizza to the house and keep the rules of the road (the town and the rules are
 * in lib/games/pizza.ts, the picture in ui/pizzaView.ts, the signs in ui/roadSigns.ts). An arrow that is held drives
 * the car that way, letting go stops it. There is no clock and no crash; a mistake costs a star. Nothing leaves the
 * device: this game has no hall of fame and no challenge.
 */
function PizzaGame({ onClose }: { onClose: () => void }) {
  const [hud, setHud] = useState<Hud | null>(null);
  const [card, setCardState] = useState<Card>(null);
  const [way, setWay] = useState(true);
  const [press, setPress] = useState(-1);
  const game = useRef<Game | null>(null), kept = useRef<Kept>({ trip: 0, stars: TRIPS.map(() => 0) }), held = useRef<Dir[]>([]), finger = useRef(-1);
  const cardRef = useRef<Card>(null), wayRef = useRef(true), note = useRef({ text: '', at: 0 }), began = useRef(false);
  wayRef.current = way;
  const area = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), pad = useRef<HTMLDivElement>(null);
  const setCard = (c: Card) => { cardRef.current = c; held.current = []; finger.current = -1; setPress(-1); setCardState(c); };
  const want = () => (cardRef.current ? -1 : finger.current >= 0 ? finger.current : held.current.at(-1) ?? -1);

  const show = () => {
    const g = game.current; if (!g) return;
    const sign = signAhead(g), l = g.me.box ? g.me.next : g.me.lane, n = laneTo(g.town, l), d = laneDir(g.town, l), road = g.town.roads[l >> 1];
    const h: Hud = { trip: g.trip, home: g.home, stars: starsOf(g.mistakes.length), slow: g.slow, sign, d, ways: sign === 'only' ? g.town.only[n][d] : undefined, light: sign === 'light' ? lightOf(g, n, d).is : undefined, note: note.current.text, near: road.slow && !g.slow };
    setHud((o) => (o && (Object.keys(h) as (keyof Hud)[]).every((k) => o[k] === h[k]) ? o : h));
  };
  const begin = (trip: number) => { game.current = newGame(trip, upright()); began.current = false; note.current = { text: '', at: 0 }; kept.current.trip = trip; setWay(TRIPS[trip].hint); setCard({ kind: 'intro' }); show(); savePizza(kept.current).catch(() => {}); };
  const go = () => { setCard(null); sfx('start'); canvas.current?.focus({ preventScroll: true }); };
  const gear = () => { const g = game.current; if (!g || cardRef.current) return; g.slow = !g.slow; sfx('tap'); show(); };
  const close = () => { if (!cardRef.current) return; if (cardRef.current.kind === 'intro') go(); else if (cardRef.current.kind === 'oops') { setCard(null); canvas.current?.focus({ preventScroll: true }); } else if (cardRef.current.kind === 'trips') { if (game.current?.phase === 'over') setCard({ kind: 'end' }); else if (!began.current) setCard({ kind: 'intro' }); else setCard(null); } else { const g = game.current!; begin(Math.min(g.trip + 1, TRIPS.length - 1)); } };

  useEffect(() => {
    let live = true;
    loadPizza().then((k) => { if (!live) return; kept.current = k; if (import.meta.env.DEV) (window as unknown as { __pizza?: unknown }).__pizza = game; begin(k.trip); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    const c = cv.getContext('2d'); if (!c) return;
    let raf = 0, last = 0, carry = 0, time = 0;
    const v = new PizzaView();
    const fit = () => {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      // A phone that is turned before the trip has begun gets the town that fits; later the town stays as it is.
      const g = game.current; if (g && !began.current && g.tall !== upright()) { game.current = newGame(g.trip, upright()); show(); }
    };
    const sized = new ResizeObserver(fit); sized.observe(cv); fit();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const g = game.current; if (!g) { last = now; return; }
      const dt = Math.min(0.06, last ? (now - last) / 1000 : 0); last = now; time += dt;
      const w = want(); if (w >= 0) began.current = true;
      // The town waits for the first arrow, and behind a card.
      if (!cardRef.current && began.current && g.phase === 'play') for (carry += dt; carry >= 0.02; carry -= 0.02) {
        const h: Happened = {}; step(g, 0.02, w, h);
        if (h.which && !note.current.text) note.current = { text: 'Which way? Press an arrow', at: now };
        if (h.mistake) { const n = laneTo(g.town, g.me.lane), d = laneDir(g.town, g.me.lane); sfx('nope'); setCard({ kind: 'oops', m: h.mistake, d, ways: g.town.only[n][d] }); break; }
        if (h.bell) sfx('check');
        if (h.done) { sfx('win'); const s = starsOf(g.mistakes.length), k = kept.current; k.stars[g.trip] = Math.max(k.stars[g.trip], s); k.trip = Math.min(g.trip + 1, TRIPS.length - 1); savePizza(k).catch(() => {}); note.current = { text: '', at: 0 }; setCard({ kind: 'end' }); break; }
        if (h.delivered) { sfx('level'); note.current = { text: 'Thank you! Now to the next house', at: now }; }
      }
      if (note.current.text && now - note.current.at > 2400) note.current = { text: '', at: 0 };
      show();
      v.draw(c, g, time, { way: wayRef.current, sign: signAhead(g), dots: cv.width / Math.max(1, cv.clientWidth) });
    };
    raf = requestAnimationFrame(frame);
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const key = keyOf(e), d = KEYS[key];
      if (d !== undefined) { e.preventDefault(); if (cardRef.current || e.repeat) return; held.current = [...held.current.filter((x) => x !== d), d]; setPress(d); }
      else if (e.repeat || t?.tagName === 'BUTTON') return;
      else if (key === ' ' || key === 'Enter') { e.preventDefault(); if (cardRef.current) close(); else if (key === ' ') gear(); }
    };
    const up = (e: KeyboardEvent) => { const d = KEYS[keyOf(e)]; if (d !== undefined) { held.current = held.current.filter((x) => x !== d); setPress(held.current.at(-1) ?? -1); } };
    const away = () => { held.current = []; finger.current = -1; setPress(-1); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', away); document.addEventListener('visibilitychange', away);
    return () => { cancelAnimationFrame(raf); sized.disconnect(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', away); };
  }, [!hud]);

  // The four arrows are one pad: a finger may slide from one to the next without lifting.
  const touch = (e: React.PointerEvent) => {
    const el = pad.current; if (!el || cardRef.current) return;
    e.preventDefault(); if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId); else if (finger.current < 0) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const d = y < 0.5 && (x > 1 / 3 && x < 2 / 3 || y < 0.36) ? 0 : x < 1 / 3 ? 3 : x > 2 / 3 ? 1 : 2;
    if (finger.current !== d) { finger.current = d; setPress(d); }
  };
  const lift = () => { finger.current = -1; setPress(-1); };

  const trip = hud ? TRIPS[hud.trip] : TRIPS[0], g = game.current, stars = kept.current.stars, last = !!hud && hud.trip === TRIPS.length - 1;
  // The card about a mistake leaves the half of the town free where the car stands, so that the sign can be seen.
  const carHigh = !!g && carAt(g.town, g.me, 0).y < ((g.town.rows - 1) * L) / 2;
  const learn = g ? [...new Set(g.mistakes.map((m) => OOPS[m].sign))] : [];
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal pizza" onClick={(e) => e.stopPropagation()} data-pizza={!hud ? '' : card?.kind === 'end' ? 'over' : card ? card.kind : 'play'} data-trip={hud ? hud.trip + 1 : undefined} data-stars={hud?.stars} data-home={hud?.home} data-sign={hud?.sign} data-slow={hud ? String(hud.slow) : undefined}>
        <GameHead game="pizza" fame={false} title="Pizza Driver" about={<>A game for children about the rules of the road, with thirty trips: the first ones are small and easy, then the towns grow and there are more cars, a railway, roundabouts, closed roads and an ambulance. Bring the pizza from the pizzeria to the house with the pizza over it. Hold an arrow, and the car drives that way; let go, and it stops. At a crossing the car turns where the arrow points. The picture beside the arrows shows the next sign and what it means; from trip 16 on it comes without words. When a town is larger than the screen, the picture follows the car, and a pizza at the edge points to the house. The turtle is for roads where only 30 is allowed. All other cars keep the rules too, so watch them. There is no clock: take your time. If you forget a rule, the car stops and the game shows the sign. A trip without a mistake brings three stars. Is a trip too easy? The next three are always open. We drive on the right, and the signs are those used in Germany and most of Europe; some countries have others, so go through them together with your child. On a computer hold the arrow keys or W A S D, and press Space for the turtle. The stars stay on this device, and it works with no connection too.</>} onClose={onClose} />
        <div className="body">
          {hud && <>
            <div className="pztop gstats">
              <button name="pz-trips" className="pzpick" onClick={() => setCard({ kind: 'trips' })} aria-label={`Trip ${hud.trip + 1}. Choose a trip`}>Trip {hud.trip + 1}<span aria-hidden="true"> ▾</span></button>
              <Stars n={hud.stars} />
              <span className="pzhomes" role="img" aria-label={`${hud.home} of ${trip.drops} pizzas delivered`}>{Array.from({ length: trip.drops }, (_, i) => <i key={i} className={i < hud.home ? 'on' : ''} />)}</span>
              <button name="pz-way" className={way ? 'on' : 'secondary'} aria-pressed={way} onClick={() => { setWay(!way); canvas.current?.focus({ preventScroll: true }); }}>Show way</button>
            </div>
            <div className="garea" ref={area}>
              <div className="gfield">
                <canvas ref={canvas} tabIndex={0} role="img" aria-label={`A town seen from above at a slant. ${hud.sign ? `Next sign: ${SAYS[hud.sign].name}` : 'No sign ahead'}. ${hud.home} of ${trip.drops} pizzas delivered.`} />
                {hud.note && !card && <div className="gnote" data-pznote>{hud.note}</div>}
                {card && <div className={`pzover${card.kind === 'oops' ? (carHigh ? ' low' : ' high') : ''}`}><div className="pzcard" data-pzcard={card.kind} role="dialog" aria-label={card.kind === 'intro' ? `Trip ${hud.trip + 1}` : card.kind === 'end' ? 'Delivered' : card.kind === 'trips' ? 'Trips' : 'Oops'}>
                  {card.kind === 'intro' && <><b className="pzname">Trip {hud.trip + 1}</b>
                    {trip.news.length ? <div className="pznews">{trip.news.map((id) => <div key={id}><Sign id={id} size={74} /><span><b>{SAYS[id].name}</b><span>{SAYS[id].text}</span></span></div>)}</div>
                      : <><div className="pzrow">{[...new Set(trip.has)].map((id) => <Sign key={id} id={id} size={46} />)}</div><p>{trip.words ? 'You know these signs.' : 'From here on the signs come without words.'} Bring {trip.drops} pizzas.</p></>}
                    <button name="pz-go" onClick={go}><Lbl d={G.play}>Drive</Lbl></button></>}
                  {card.kind === 'oops' && <><div className="pzoops"><Sign id={OOPS[card.m].sign} size={104} d={card.m === 'only' ? card.d : undefined} ways={card.m === 'only' ? card.ways : undefined} light={card.m === 'amber' ? 'amber' : undefined} /><span><b>{SAYS[OOPS[card.m].sign].name}</b><span data-oops={card.m}>{OOPS[card.m].text}</span></span></div><button name="pz-ok" onClick={close}>OK</button></>}
                  {card.kind === 'end' && <><Stars n={hud.stars} big /><b className="pzname">{hud.stars === 3 ? 'Perfect! No mistakes' : 'The pizza is there!'}</b>
                    {learn.length ? <><p>Look at {learn.length === 1 ? 'this one' : 'these'} again:</p><div className="pzrow">{learn.map((id) => <Sign key={id} id={id} size={54} />)}</div></> : last ? <p>You know all the signs.</p> : null}
                    <div className="pzacts"><button name="pz-again" className={last ? '' : 'secondary'} onClick={() => begin(hud.trip)}><Lbl d={G.again}>Again</Lbl></button>{!last && <button name="pz-next" onClick={() => begin(hud.trip + 1)}><Lbl d={G.play}>Next trip</Lbl></button>}</div></>}
                  {card.kind === 'trips' && <><div className="pzgrid">{TRIPS.map((_, i) => { const free = i < openTrips(stars); return <button key={i} name={`pz-trip-${i + 1}`} disabled={!free} className={i === hud.trip ? 'on' : ''} aria-label={free ? `Trip ${i + 1}, ${stars[i]} of 3 stars` : `Trip ${i + 1}, not open yet`} onClick={() => begin(i)}><b>{i + 1}</b><Stars n={stars[i]} /></button>; })}</div><button name="pz-back" className="secondary" onClick={close}>Back</button></>}
                </div></div>}
              </div>
            </div>
            <div className="pzdash">
              <div className="pzsign" data-pzsign={hud.sign ?? ''} aria-live="polite">{hud.sign ? <><Sign id={hud.sign} size={76} d={hud.sign === 'only' || hud.sign === 'oneway' ? hud.d : undefined} ways={hud.ways} light={hud.light} />{(trip.words || trip.news.includes(hud.sign)) && <span><b>{SAYS[hud.sign].name}</b><span>{SAYS[hud.sign].text}</span></span>}</> : <span className="muted">No sign. Drive on.</span>}</div>
              <button name="pz-slow" className={`pzgear${hud.slow ? ' on' : ''}${hud.near ? ' near' : ''}`} aria-pressed={hud.slow} aria-label={hud.slow ? 'Slow, 30. Press to drive 50' : 'Fast, 50. Press to drive 30'} onClick={() => { gear(); canvas.current?.focus({ preventScroll: true }); }}><Turtle /><b>{hud.slow ? '30' : '50'}</b></button>
              <div className="pzpad" ref={pad} role="group" aria-label="Arrows: hold to drive" onPointerDown={touch} onPointerMove={touch} onPointerUp={lift} onPointerCancel={lift} onContextMenu={(e) => e.preventDefault()}>
                {ARROWS.map((a) => <span key={a.name} data-arrow={a.name} className={press === a.d ? 'on' : ''} style={{ gridArea: `${a.at.split(' / ')[1]} / ${a.at.split(' / ')[0]}` }} aria-hidden="true"><svg viewBox="0 0 24 24" style={{ transform: `rotate(${a.d * 90}deg)` }}><path d="M12 4l7.500 8.500H15V20H9v-7.500H4.500z" /></svg></span>)}
              </div>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

export const Pizza = withRules('pizza', PizzaGame);
