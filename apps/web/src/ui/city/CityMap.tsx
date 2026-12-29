// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Person } from '../../lib/city/people';
import { SQUARE, STREET, nearestTo, type Building, type City } from '../../lib/city/plan';
import { styleOf } from './houses';

/**
 * The map of the village: its streets, houses and lake from above, and on it oneself and everybody one meets here, each
 * where they are now. Small in the corner while one walks (`small`), large when it is pressed: then a house shows what
 * is in it, any other place is walked to, and below stands who is here and where. It is drawn from the plan
 * (lib/city/plan.ts) and from what the village already knows of the others; nothing is asked or told for it.
 */
/** Who went through the portal is not on the map of the village, but in the list. */
const inVillage = (p: Person) => !p.planet;
export interface MapNow { x: number; z: number; yaw: number; people: Person[] }
/** How often the map looks where everybody is. */
const LOOK_MS = 250;

const line = (l: [number, number][]) => l.map(([x, z], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${z.toFixed(1)}`).join('');
const deg = (a: number) => a * 180 / Math.PI;

/** What does not move. */
const Ground = memo(function Ground({ city, small, chosen, choose }: { city: City; small?: boolean; chosen?: string; choose?: (b: Building) => void }) {
  return (
    <>
      <circle r={city.edge} fill="#6f8f45" stroke="#b89a6a" strokeWidth={small ? 3 : 1.2} />
      {city.streets.map((l, i) => <path key={i} d={line(l)} fill="none" stroke="#d9ccb6" strokeWidth={STREET * 2} strokeLinecap="round" strokeLinejoin="round" />)}
      <circle r={SQUARE} fill="#e3d8c4" />
      <circle cx={city.lake.x} cy={city.lake.z} r={city.lake.r} fill="#4f9bb0" stroke="#d8c79a" strokeWidth="1.2" />
      {!small && city.things.filter((t) => t.kind === 'tree').map((t, i) => <circle key={i} cx={t.x} cy={t.z} r="2.1" fill="#4c6f2f" opacity=".75" />)}
      {city.things.filter((t) => t.kind === 'fountain').map((t, i) => <circle key={i} cx={t.x} cy={t.z} r={t.r} fill="#7cc0d2" stroke="#fff" strokeWidth=".8" />)}
      <g transform={`translate(${city.portal.x} ${city.portal.z}) scale(${small ? 2 : 1})`}><circle r="2.6" fill="#4b2a96" stroke="#c9a8ff" strokeWidth="1" /></g>
      {city.buildings.map((b, i) => (
        <g key={b.folder.id} data-house={small ? undefined : b.folder.id} className={small ? undefined : 'cymhouse'} onClick={choose && ((e) => { e.stopPropagation(); choose(b); })}>
          <rect x={-b.w / 2} y={-b.d / 2} width={b.w} height={b.d} rx="1.4" transform={`translate(${b.x} ${b.z}) rotate(${-deg(b.a)})`} fill={styleOf(b.folder.id, i).board} stroke={chosen === b.folder.id ? '#ffb86a' : '#fff6e2'} strokeWidth={small ? 0 : chosen === b.folder.id ? 2.4 : 1} />
        </g>
      ))}
    </>
  );
});

/** Oneself: an arrow that points where one looks. */
const Me = ({ now, size }: { now: MapNow; size: number }) => (
  <g data-me transform={`translate(${now.x.toFixed(2)} ${now.z.toFixed(2)}) rotate(${(-deg(now.yaw)).toFixed(1)}) scale(${size})`}>
    <circle r="1.5" fill="#ff9d4a" opacity=".35" /><path d="M0 -1.25L.85 .95L0 .5L-.85 .95Z" fill="#ff7a1a" stroke="#fff" strokeWidth=".28" strokeLinejoin="round" />
  </g>
);
const Dots = ({ people, size }: { people: Person[]; size: number }) => (
  <>{people.map((p) => <circle key={p.id} data-person={p.name || '-'} cx={p.x.toFixed(2)} cy={p.z.toFixed(2)} r={size} fill={p.aura ? '#ffd23d' : p.ghost ? '#bfe6ff' : p.shadow ? '#1c2329' : '#ffffff'} stroke="#143642" strokeWidth={size * 0.3} opacity={p.ghost || p.shadow ? 0.7 : 1} />)}</>
);

const useNow = (look: () => MapNow | null) => {
  const [now, setNow] = useState(look);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setNow(look()); }, LOOK_MS); return () => clearInterval(t); }, [look]);
  return now;
};
const box = (city: City) => { const e = city.edge + 2; return `${-e} ${-e} ${e * 2} ${e * 2}`; };

export function SmallMap({ city, look, onOpen }: { city: City; look: () => MapNow | null; onOpen: () => void }) {
  const now = useNow(look);
  return (
    <button type="button" className="cysmall" name="citymap" aria-label="Map of the village" title="Map of the village" onClick={onOpen}>
      <svg viewBox={box(city)} aria-hidden="true"><Ground city={city} small />{now && <><Dots people={now.people.filter(inVillage)} size={3.6} /><Me now={now} size={8} /></>}</svg>
    </button>
  );
}

export function BigMap({ city, look, onDoor, onPlace, onPerson, onClose }: { city: City; look: () => MapNow | null; /** To the door of this app. */ onDoor: (id: string) => void; onPlace: (x: number, z: number) => void; onPerson?: (name: string) => void; onClose: () => void }) {
  const now = useNow(look), [chosen, setChosen] = useState<Building | null>(null);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  const press = (e: MouseEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    if (Math.hypot(p.x, p.y) <= city.edge) onPlace(p.x, p.y);
  };
  const names = useMemo(() => city.buildings.map((b) => ({ id: b.folder.id, name: b.folder.name, x: b.x, z: b.z })), [city]);
  const people = now?.people ?? [], named = people.filter((p) => p.name).sort((a, b) => a.name.localeCompare(b.name)), nameless = people.filter((p) => !p.name && !p.ghost && !p.shadow).length;
  return (
    <div className="cylist cymap" data-map>
      <h2>Map</h2><p>Press a house to see what is in it, or any other place to walk there.</p>
      <svg viewBox={box(city)} role="img" aria-label="Map of the village" onClick={press}>
        <Ground city={city} chosen={chosen?.folder.id} choose={setChosen} />
        <g className="cymnames">
          {names.map((n) => <text key={n.id} x={n.x} y={n.z}>{n.name}</text>)}
          <text x="0" y="0">{city.gate.app.name}</text><text x={city.portal.x} y={city.portal.z - 5}>Portal</text>
        </g>
        {now && <><Dots people={people.filter(inVillage)} size={1.9} /><g className="cymwho">{named.filter(inVillage).map((p) => <text key={p.id} x={p.x} y={p.z - 3.4}>{p.name}</text>)}</g><Me now={now} size={4} /></>}
      </svg>
      {chosen && <><h3>{chosen.folder.name}</h3><ul>{chosen.folder.apps.map((a) => <li key={a.id}><button type="button" data-walk={a.id} onClick={() => onDoor(a.id)}>{a.name}</button></li>)}</ul></>}
      {people.length > 0 && !!(named.length + nameless) && <><h3>Who is here</h3><ul className="cymlist">
        {named.map((p) => <li key={p.id}><button type="button" data-who={p.name} disabled={!onPerson} onClick={() => onPerson?.(p.name)}><b>{p.name}</b> {p.planet ? 'on the other planet' : nearestTo(city, p.x, p.z)}</button></li>)}
        {nameless > 0 && <li><span>{named.length ? 'and ' : ''}{nameless} with no name</span></li>}
      </ul></>}
    </div>
  );
}
