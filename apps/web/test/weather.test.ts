// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Weather tool's towns, days, words and sun, without a browser. Run from apps/server: npx tsx ../web/test/weather.test.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { registerHooks } from 'node:module';
import { days, feels, from, isForecast, local, nowStep, rain, sky, sun, temp, units, wind, zoneOf, type Step } from '../src/lib/weather/forecast';

// places.ts asks Vite for the address of the list; here it is read from the disk.
registerHooks({ load: (url, ctx, next) => (url.includes('places.bin') ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(url, ctx)) });
const { Places, km, countryName } = await import('../src/lib/weather/places');

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };

// Towns
const t0 = performance.now();
const all = new Places(gunzipSync(readFileSync(new URL('../src/assets/places.bin', import.meta.url))).toString());
console.log(`     read in ${Math.round(performance.now() - t0)} ms`);
is('the list is whole', all.count > 100_000, true);
const top = (q: string) => { const p = all.find(q)[0]; return p && `${p.name} ${p.country}`; };
for (const [q, want] of [['Berlin', 'Berlin DE'], ['берлин', 'Berlin DE'], ['Кейптаун', 'Cape Town ZA'], ['cape t', 'Cape Town ZA'], ['Київ', 'Kyiv UA'], ['Киев', 'Kyiv UA'], ['München', 'Munich DE'], ['munchen', 'Munich DE'], ['Köln', 'Köln DE'], ['Koln', 'Köln DE'], ['zurich', 'Zürich CH'], ['Lodz', 'Łódź PL'], ['Cologne', 'Köln DE'], ['Мюнхен', 'Munich DE'], ['Praha', 'Prague CZ'], ['Roma', 'Rome IT'], ['paris', 'Paris FR'], ['Paris, US', 'Paris US'], ['Paris, united', 'Paris US'], ['Paris, Texas', 'Paris US'], ['Paris, France', 'Paris FR'], ['Springfield, IL', 'Springfield US'], ['Нью-Йорк', 'New York City US'], ['York', 'York GB']] as const) is(q, top(q), want);
is('its state', [all.find('Springfield, IL')[0].state, all.find('Berlin')[0].state], ['Illinois', undefined]);
is('one letter, a stray sign and nonsense find nothing', [all.find('b').length, all.find('||').length, all.find('\n\n').length, all.find('qqzzx').length], [0, 0, 0, 0]);
const b = all.find('Berlin')[0];
is('its place and zone', [b.zone, km(b.lat, b.lon, 52.52, 13.405) < 2], ['Europe/Berlin', true]);
is('the next town', (() => { const n = all.near(-33.93, 18.42); return [n.place.name, n.km < 5]; })(), ['Cape Town', true]);
is('nothing near in the ocean', all.near(-45, -130).km > 500, true);
is('names of countries', [countryName('DE'), countryName('??')], ['Germany', '??']);

// Signs
const words = (c: string) => sky(c)?.words;
is('signs in words', ['clearsky_day', 'clearsky_night', 'fair_polartwilight', 'partlycloudy_day', 'cloudy', 'fog', 'lightrain', 'heavyrainshowersandthunder_day', 'lightssleetshowersandthunder_day', 'lightssnowshowersandthunder_night', 'snow', 'heavysleetandthunder'].map(words),
  ['Sunny', 'Clear', 'Mostly sunny', 'Partly cloudy', 'Cloudy', 'Fog', 'Light rain', 'Heavy rain showers, thunder', 'Light sleet showers, thunder', 'Light snow showers, thunder', 'Snow', 'Heavy sleet, thunder']);
is('a word it does not know', [sky('frogs_day'), sky(undefined)], [null, null]);

// Days: hourly at first, then every six hours, in Berlin (UTC+1)
const T = Date.parse('2026-12-27T21:00:00Z') / 1000, H = 3600;
const steps: Step[] = [];
for (let h = 0; h < 10; h++) steps.push({ t: T + h * H, n: 1, c: h, s: 'rain', s6: 'cloudy', r: 1 });
for (let h = 10 + 5; h < 60; h += 6) steps.push({ t: T + h * H, n: 6, c: 5, lo: 2, hi: 9, s: 'clearsky_day', s6: 'clearsky_day', r: 0.6 });
steps.push({ t: T + 63 * H, n: 0, c: 1 });
const f = { made: T, steps };
const d = days(f, 'Europe/Berlin', T + 60);
is('the days at the place', d.map((x) => x.date), ['2026-12-27', '2026-12-28', '2026-12-29']);
is('the rain goes to its day', d.slice(0, 2).map((x) => +x.rain.toFixed(1)), [2, 9.1]);
is('highest and lowest', [d[0].lo, d[0].hi, d[1].lo, d[1].hi], [0, 1, 2, 9]);
is('the sign is that of the day', sky(d[1].sign)?.words, 'Sunny');
is('elsewhere the day is another one', days(f, 'Asia/Tokyo', T + 60)[0].date, '2026-12-28');
is('now', [nowStep(f, T + 3.5 * H)?.t === T + 3 * H, nowStep(f, T - 100)?.t === T, nowStep(f, T + 100 * H)], [true, true, null]);
is('what is no forecast', [isForecast(f), isForecast(null), isForecast({ made: 1, steps: [] }), isForecast({ made: 1, steps: [{ t: 1, n: 1, c: 'x' }] }), isForecast({ made: 1, steps: [{ t: 1, n: 1, c: 1, r: {} }] })], [true, false, false, false, false]);
is('a zone by its older name, and one nobody knows', [local(T, zoneOf('Europe/Kyiv')).hour, zoneOf('Mars/Base')], [23, 'UTC']);

// Numbers
is('degrees', [temp(-0.4, 'c'), temp(-5, 'c'), temp(0, 'f'), temp(21.5, 'c')], ['0°', '\u22125°', '32°', '22°']);
is('units guessed by 1.161 do not stay, chosen ones do', [units({ temp: 'f', wind: 'mph' }), units({ temp: 'f', wind: 'ms', mine: true }), units(undefined)], [{ temp: 'c', wind: 'kmh' }, { temp: 'f', wind: 'ms', mine: true }, { temp: 'c', wind: 'kmh' }]);
is('wind and rain', [wind(10, 'kmh'), wind(10, 'ms'), wind(10, 'mph'), rain(0), rain(0.4), rain(12.4)], ['36 km/h', '10 m/s', '22 mph', '0 mm', '0.4 mm', '12 mm']);
is('where from', [from(0), from(359), from(225)], ['north', 'north', 'southwest']);
const step = (c: number, w: number, h: number): Step => ({ t: 0, n: 1, c, w, h });
// Tables of the US National Weather Service: 0 °F at 15 mph feels like -19 °F; 90 °F at 70 % like 105 °F.
is('how it feels', [Math.round(feels(step(-17.78, 6.7056, 50)) * 1.8 + 32), Math.round(feels(step(32.22, 1, 70)) * 1.8 + 32), feels(step(18, 9, 50))], [-19, 106, 18]);

// The sun (timeanddate.com would say: Berlin, 27 Dec: about 8:17 to 15:59; 21 June: 4:43 to 21:33)
const hm = (t: number, z: string) => { const h = local(t, z).hour; return Math.round(h * 60); };
const near = (name: string, got: number, h: number, m: number) => is(name, Math.abs(got - (h * 60 + m)) <= 3, true);
const s = sun(Date.parse('2026-12-27T11:00:00Z') / 1000, 52.52, 13.41) as { rise: number; set: number }, j = sun(Date.parse('2026-06-21T11:00:00Z') / 1000, 52.52, 13.41) as { rise: number; set: number };
near('Berlin in winter, up', hm(s.rise, 'Europe/Berlin'), 8, 17); near('and down', hm(s.set, 'Europe/Berlin'), 15, 59);
near('Berlin in summer, up', hm(j.rise, 'Europe/Berlin'), 4, 43); near('and down', hm(j.set, 'Europe/Berlin'), 21, 33);
const a = sun(Date.parse('2026-12-27T00:00:00Z') / 1000, -36.85, 174.76) as { rise: number };
is('Auckland: the sun of the right day', local(a.rise, 'Pacific/Auckland').date, '2026-12-27');
is('Tromsø has none in December and all in June', [sun(Date.parse('2026-12-27T11:00:00Z') / 1000, 69.65, 18.96), sun(Date.parse('2026-06-21T11:00:00Z') / 1000, 69.65, 18.96)], ['down', 'up']);

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
