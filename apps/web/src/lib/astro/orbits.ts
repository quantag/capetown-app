// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The orbits of satellites as our server hands them out, and the check of what arrived. Apart from ./sats.ts, so that
 * the store can check them without the program that works out orbits.
 */
/** One orbit, as CelesTrak gives it (mean elements for SGP4), with short names. */
export interface Sat {
  /** Its name and its number in the catalogue. */ name: string; id: number;
  /** When the orbit was measured, ISO in UTC. */ epoch: string;
  /** Turns a day, eccentricity, and four angles in degrees. */ mm: number; ecc: number; inc: number; node: number; peri: number; anom: number;
  bstar: number; dot: number; ddot: number;
}
export interface Orbits { /** When our server fetched them, in ms. */ made: number; sats: Sat[] }

const num = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
export const isSat = (s: any): s is Sat => !!s && typeof s.name === 'string' && s.name.length > 0 && s.name.length <= 40 && !/[\x00-\x1f<>]/.test(s.name) && Number.isInteger(s.id) && s.id > 0 && s.id < 1e9
  && typeof s.epoch === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?$/.test(s.epoch) && num(s.mm, 0.5, 18) && num(s.ecc, 0, 0.9) && num(s.inc, 0, 180) && num(s.node, 0, 360) && num(s.peri, 0, 360) && num(s.anom, 0, 360)
  && num(s.bstar, -1, 1) && num(s.dot, -1, 1) && num(s.ddot, -1, 1);
export const SATS_MAX = 400;
export function isOrbits(x: any): x is Orbits { return !!x && num(x.made, 1e12, 1e14) && Array.isArray(x.sats) && x.sats.length > 0 && x.sats.length <= SATS_MAX && x.sats.every(isSat); }

/** The ones people ask for by name, first in every list. */
export const STATIONS: Record<number, string> = { 25544: 'ISS', 48274: 'Tiangong', 20580: 'Hubble' };
export const nameOf = (s: Sat): string => STATIONS[s.id] ?? s.name.replace(/\s*\(.*\)$/, '').replace(/\b([A-Z])([A-Z]+)\b/g, (_, a: string, b: string) => (b.length > 2 ? a + b.toLowerCase() : a + b));
