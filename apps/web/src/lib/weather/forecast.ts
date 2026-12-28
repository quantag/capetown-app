// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the Weather tool makes of a forecast: days in the place's own time, what the signs mean, how cold it feels, and
 * when the sun rises. No network and no storage here, so it can be tested by itself (test/weather.test.ts).
 */

/** One step of the forecast, as the server sends it (apps/server/src/weather.ts says what each letter is). */
export interface Step { t: number; n: number; c: number; s?: string; s6?: string; r?: number; lo?: number; hi?: number; w?: number; g?: number; d?: number; h?: number; p?: number; u?: number }
export interface Forecast { made: number; steps: Step[] }

export function isForecast(x: any): x is Forecast {
  return !!x && Number.isFinite(x.made) && Array.isArray(x.steps) && x.steps.length > 0 && x.steps.every((s: any) => s && Number.isFinite(s.t) && Number.isFinite(s.c) && [0, 1, 6].includes(s.n)
    && ['r', 'lo', 'hi', 'w', 'g', 'd', 'h', 'p', 'u'].every((k) => s[k] === undefined || Number.isFinite(s[k])) && ['s', 's6'].every((k) => s[k] === undefined || typeof s[k] === 'string'));
}

// ---------- time at the place ----------
/** A browser may know a zone only by its older name, or not at all. */
const OLDER: Record<string, string> = { 'Europe/Kyiv': 'Europe/Kiev', 'Asia/Kolkata': 'Asia/Calcutta', 'Asia/Ho_Chi_Minh': 'Asia/Saigon', 'Asia/Yangon': 'Asia/Rangoon', 'Asia/Kathmandu': 'Asia/Katmandu', 'America/Nuuk': 'America/Godthab', 'America/Ciudad_Juarez': 'America/Denver', 'Asia/Qostanay': 'Asia/Almaty' };
export function zoneOf(zone: string): string {
  for (const z of [zone, OLDER[zone]]) if (z) try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { /* the next one */ }
  return 'UTC';
}
const formats = new Map<string, Intl.DateTimeFormat>();
/** The date (2026-12-27) and the hour with its minutes as a fraction, at the place. */
export function local(t: number, zone: string): { date: string; hour: number } {
  let f = formats.get(zone);
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })));
  const p = Object.fromEntries(f.formatToParts(t * 1000).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) + Number(p.minute) / 60 };
}

// ---------- the signs ----------
export type Fall = 'rain' | 'sleet' | 'snow';
export interface Sky { /** How much of the sky is covered: 0 clear, 1 fair, 2 partly, 3 cloudy. */ cloud: 0 | 1 | 2 | 3; night: boolean; fall?: Fall; /** 1 light, 2, 3 heavy. */ much: 1 | 2 | 3; thunder: boolean; fog: boolean; words: string }
/** MET Norway's words, such as "lightrainshowersandthunder_day". */
export function sky(code: string | undefined): Sky | null {
  const m = /^(.+?)(?:_(day|night|polartwilight))?$/.exec(code ?? '');
  if (!m) return null;
  const night = m[2] === 'night', base = m[1], none = { night, much: 2 as const, thunder: false, fog: false };
  if (base === 'clearsky') return { ...none, cloud: 0, words: night ? 'Clear' : 'Sunny' };
  if (base === 'fair') return { ...none, cloud: 1, words: night ? 'Mostly clear' : 'Mostly sunny' };
  if (base === 'partlycloudy') return { ...none, cloud: 2, words: 'Partly cloudy' };
  if (base === 'cloudy') return { ...none, cloud: 3, words: 'Cloudy' };
  if (base === 'fog') return { ...none, cloud: 3, fog: true, words: 'Fog' };
  // Two of their words are spelled with an s too many: "lightssleetshowersandthunder", "lightssnowshowersandthunder".
  const f = /^(light|heavy)?(rain|sleet|snow)(showers)?(andthunder)?$/.exec(base.replace(/^lightss/, 'lights'));
  if (!f) return null;
  const light = f[1] === 'light', heavy = f[1] === 'heavy', fall = f[2] as Fall, thunder = !!f[4];
  const what = `${light ? 'light ' : heavy ? 'heavy ' : ''}${fall}${f[3] ? ' showers' : ''}${thunder ? ', thunder' : ''}`;
  return { cloud: f[3] ? 2 : 3, night, fall, much: light ? 1 : heavy ? 3 : 2, thunder, fog: false, words: what[0].toUpperCase() + what.slice(1) };
}
const byDay = (code: string | undefined) => code?.replace(/_(night|polartwilight)$/, '_day');

// ---------- now, and the days ----------
/** The step that holds now. A forecast that ended is of no use: null. */
export function nowStep(f: Forecast, now: number): Step | null {
  let at: Step | null = null;
  for (const s of f.steps) if (s.t <= now) at = s;
  const last = f.steps[f.steps.length - 1];
  if (last.t + Math.max(1, last.n) * 3600 < now) return null;
  return at ?? f.steps[0];
}
/** From the step that holds now. */
export const ahead = (f: Forecast, now: number): Step[] => { const s = nowStep(f, now); return s ? f.steps.slice(f.steps.indexOf(s)) : []; };

export interface Day { date: string; lo: number; hi: number; rain: number; sign?: string; wind: number; steps: Step[] }
/** The days at the place. The first is what is left of today; a last day that ends before the afternoon is left out. */
export function days(f: Forecast, zone: string, now: number): Day[] {
  const groups = new Map<string, { s: Step; hour: number }[]>(), at = (t: number) => local(t, zone);
  for (const s of ahead(f, now)) { const l = at(s.t); const g = groups.get(l.date); if (g) g.push({ s, hour: l.hour }); else groups.set(l.date, [{ s, hour: l.hour }]); }
  const out: Day[] = [], rains = new Map<string, number>(), all = [...groups];
  // Six hours of rain may reach over midnight: each hour's share goes to its own day.
  for (const s of ahead(f, now)) for (let h = 0; h < s.n && s.r; h++) { const d = at(s.t + h * 3600 + 1800).date; rains.set(d, (rains.get(d) ?? 0) + s.r / s.n); }
  all.forEach(([date, list], i) => {
    const last = list[list.length - 1];
    if (i > 0 && i === all.length - 1 && last.hour + last.s.n < 15) return;
    const temps = list.flatMap(({ s, hour }) => [s.c, ...(s.n === 6 && hour + 6 <= 25 ? [s.lo, s.hi].filter((x): x is number => x !== undefined) : [])]);
    const noon = [...list].filter((x) => x.s.s6 ?? x.s.s).sort((a, b) => Math.abs(a.hour - 10.5) - Math.abs(b.hour - 10.5))[0]?.s;
    out.push({ date, lo: Math.min(...temps), hi: Math.max(...temps), rain: rains.get(date) ?? 0, sign: byDay(noon?.s6 ?? noon?.s), wind: Math.max(0, ...list.map((x) => x.s.w ?? 0)), steps: list.map((x) => x.s) });
  });
  return out;
}

// ---------- numbers in words ----------
/** How it feels: the wind chill of the US and Canadian weather services when it is cold, their heat index when hot. */
export function feels(s: Step): number {
  const v = (s.w ?? 0) * 3.6;
  if (s.c <= 10 && v > 4.8) { const p = v ** 0.16; return Math.min(s.c, 13.12 + 0.6215 * s.c - 11.37 * p + 0.3965 * s.c * p); }
  if (s.c >= 27 && (s.h ?? 0) >= 40) {
    const T = s.c * 1.8 + 32, R = s.h!;
    const f = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 6.83783e-3 * T * T - 5.481717e-2 * R * R + 1.22874e-3 * T * T * R + 8.5282e-4 * T * R * R - 1.99e-6 * T * T * R * R;
    return Math.max(s.c, (f - 32) / 1.8);
  }
  return s.c;
}
export type TempUnit = 'c' | 'f';
export type WindUnit = 'kmh' | 'ms' | 'mph';
export const temp = (c: number, unit: TempUnit): string => `${String(Math.round(unit === 'f' ? c * 1.8 + 32 : c)).replace(/^-0$/, '0').replace('-', '\u2212')}°`;
export const WIND: Record<WindUnit, { by: number; name: string }> = { kmh: { by: 3.6, name: 'km/h' }, ms: { by: 1, name: 'm/s' }, mph: { by: 2.23694, name: 'mph' } };
export const wind = (ms: number, unit: WindUnit): string => `${Math.round(ms * WIND[unit].by)} ${WIND[unit].name}`;
export const rain = (mm: number): string => (mm < 0.05 ? '0 mm' : mm < 10 ? `${mm.toFixed(1)} mm` : `${Math.round(mm)} mm`);
export const from = (deg: number): string => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(deg / 45) % 8];
export const uv = (u: number): string => (u < 2.5 ? 'Low' : u < 5.5 ? 'Moderate' : u < 7.5 ? 'High' : u < 10.5 ? 'Very high' : 'Extreme');

// ---------- the sun ----------
/** Sunrise and sunset (seconds) of the day that has its noon nearest to `t`, to a minute or two; or that there is none. */
export function sun(t: number, lat: number, lon: number): { rise: number; set: number } | 'up' | 'down' {
  const rad = Math.PI / 180, n = Math.round(t / 86400 - 10957.5 + lon / 360), noon = n - lon / 360;
  const M = (357.5291 + 0.98560028 * noon) % 360, C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360, transit = noon + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const sinD = Math.sin(L * rad) * Math.sin(23.44 * rad), cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinD) / (Math.cos(lat * rad) * Math.cos(Math.asin(sinD)));
  if (cosH > 1) return 'down';
  if (cosH < -1) return 'up';
  const half = Math.acos(cosH) / rad / 360, at = (j: number) => Math.round((j + 10957.5) * 86400);
  return { rise: at(transit - half), set: at(transit + half) };
}

/** Units kept without the mark `mine` were guessed from the browser's language by 1.161 and do not stay. */
export function units(x: any, d: { temp: TempUnit; wind: WindUnit } = { temp: 'c', wind: 'kmh' }): { temp: TempUnit; wind: WindUnit; mine?: boolean } {
  if (x?.mine !== true) return { temp: d.temp, wind: d.wind };
  return { temp: x.temp === 'f' ? 'f' : 'c', wind: ['kmh', 'ms', 'mph'].includes(x.wind) ? x.wind : d.wind, mine: true };
}
