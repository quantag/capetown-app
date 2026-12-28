// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The legal limits of alcohol in the blood for driving, in grams per litre of blood (per mille, as most of Europe
 * writes it; 0.5 g/l is the "0.05%" of English-speaking countries).
 *
 * Europe: the table of the European Transport Safety Council, etsc.eu "Blood Alcohol Content (BAC) Drink Driving
 * Limits across Europe", read 2026-12-28. Other countries: Wikipedia, "Drunk driving law by country", read the same
 * day; countries whose entry there is unclear or differs inside the country beyond a note are left out. Laws change:
 * a limit is shown as "at the time this list was made", never as leave to drive.
 */
export interface Limit {
  code: string; name: string;
  /** For most drivers. */
  usual: number;
  /** For new drivers (and often young and professional ones), where it is lower. */
  fresh?: number;
  note?: string;
}
export const LIMITS_READ = '2026-12-28';
const L = (code: string, name: string, usual: number, fresh?: number, note?: string): Limit => ({ code, name, usual, ...(fresh !== undefined && fresh < usual ? { fresh } : {}), ...(note ? { note } : {}) });
export const LIMITS: Limit[] = [
  L('AL', 'Albania', 0.1), L('AR', 'Argentina', 0, undefined, 'Some provinces keep older limits.'), L('AM', 'Armenia', 0.2), L('AU', 'Australia', 0.5, 0), L('AT', 'Austria', 0.5, 0.1), L('AZ', 'Azerbaijan', 0),
  L('BY', 'Belarus', 0.3), L('BE', 'Belgium', 0.5), L('BA', 'Bosnia and Herzegovina', 0.3, 0), L('BR', 'Brazil', 0), L('BG', 'Bulgaria', 0.5),
  L('CA', 'Canada', 0.8, undefined, 'Most provinces act from 0.5.'), L('CL', 'Chile', 0.3), L('CN', 'China', 0.2), L('CO', 'Colombia', 0.2), L('HR', 'Croatia', 0.5, 0), L('CY', 'Cyprus', 0.5, 0.2), L('CZ', 'Czechia', 0),
  L('DK', 'Denmark', 0.5, 0.2), L('EG', 'Egypt', 0.5), L('EE', 'Estonia', 0.2), L('FI', 'Finland', 0.5), L('FR', 'France', 0.5, 0.2), L('GE', 'Georgia', 0.3), L('DE', 'Germany', 0.5, 0, 'Zero for new drivers and under 21.'), L('GR', 'Greece', 0.5, 0.2),
  L('HK', 'Hong Kong', 0.5), L('HU', 'Hungary', 0), L('IS', 'Iceland', 0.2), L('IN', 'India', 0.3), L('ID', 'Indonesia', 0), L('IE', 'Ireland', 0.5, 0.2), L('IL', 'Israel', 0.24, 0.05), L('IT', 'Italy', 0.5, 0),
  L('JP', 'Japan', 0.3), L('LV', 'Latvia', 0.5, 0.2), L('LT', 'Lithuania', 0.4, 0), L('LU', 'Luxembourg', 0.5, 0.2), L('MT', 'Malta', 0.5, 0.2), L('MD', 'Moldova', 0.3), L('ME', 'Montenegro', 0.3), L('MA', 'Morocco', 0.2),
  L('NL', 'Netherlands', 0.5, 0.2), L('NZ', 'New Zealand', 0.5, 0, 'Zero under 20.'), L('MK', 'North Macedonia', 0.5, 0), L('NO', 'Norway', 0.2), L('PH', 'Philippines', 0.5), L('PL', 'Poland', 0.2), L('PT', 'Portugal', 0.5, 0.2),
  L('RO', 'Romania', 0), L('RU', 'Russia', 0.3), L('RS', 'Serbia', 0.2, 0), L('SK', 'Slovakia', 0), L('SI', 'Slovenia', 0.5, 0), L('ZA', 'South Africa', 0.5), L('KR', 'South Korea', 0.3), L('ES', 'Spain', 0.5, 0.3), L('SE', 'Sweden', 0.2), L('CH', 'Switzerland', 0.5, 0.1),
  L('TW', 'Taiwan', 0.3), L('TH', 'Thailand', 0.5, 0.2), L('TR', 'Turkey', 0.5), L('UA', 'Ukraine', 0.2), L('AE', 'United Arab Emirates', 0), L('GB', 'United Kingdom', 0.8, undefined, 'Scotland: 0.5.'), L('US', 'United States', 0.8, 0.2, 'Utah: 0.5. Under 21: zero or close to it.'), L('UY', 'Uruguay', 0), L('VN', 'Vietnam', 0),
];
export const limitOf = (code: string | undefined): Limit | undefined => LIMITS.find((l) => l.code === code);
