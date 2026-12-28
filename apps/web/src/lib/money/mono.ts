// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Monobank's open API for a client's own accounts (https://api.monobank.ua/docs/). The client makes a token in the
 * bank's own cabinet, and the device asks the bank with it directly: nothing of this passes through a server of
 * ours, which is also what the bank's terms ask of an app that is not a registered provider. Only the reading
 * calls are here. The API has calls for payments too; they are never made.
 */
export const BANK = 'https://api.monobank.ua';
export const BANK_SITE = 'https://api.monobank.ua/';
/** The bank answers each kind of question once a minute. */
export const PAUSE_MS = 60_000;
/** The longest time one statement call covers: 31 days and an hour. */
export const SPAN_S = 2_682_000;
/** The most rows one statement call gives. A full answer means there may be more before its oldest row. */
export const PAGE = 500;

export interface Account { id: string; type: string; currency: number; balance: number; credit: number; pan: string; iban: string }
export interface Jar { id: string; title: string; currency: number; balance: number; goal: number }
export interface Managed { name: string; accounts: Account[] }
export interface Client { name: string; accounts: Account[]; jars: Jar[]; managed: Managed[] }
export interface Row { id: string; time: number; text: string; note: string; amount: number; /** In the currency of the purchase, when that is another one. */ paid?: { amount: number; currency: number }; hold: boolean; balance: number; who: string }
export interface Rate { a: number; b: number; buy: number; sell: number; cross: number }

export class BankError extends Error { constructor(text: string, public kind: 'token' | 'wait' | 'net' | 'bank') { super(text); } }

const int = (x: unknown): number => (typeof x === 'number' && Number.isSafeInteger(x) ? x : 0);
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
const str = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '');
const arr = (x: unknown, max: number): any[] => (Array.isArray(x) ? x.slice(0, max) : []);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/, ID = { test: (x: unknown): x is string => typeof x === 'string' && ID_RE.test(x) };

/** What a token looks like: letters, digits, - and _. Checked before anything is sent, so that a pasted sentence never goes to the bank. */
export const tokenLike = (t: string): boolean => /^[A-Za-z0-9_-]{20,128}$/.test(t);

function account(x: any): Account | null {
  if (!x || !ID.test(x.id)) return null;
  return { id: x.id, type: str(x.type, 20), currency: int(x.currencyCode), balance: int(x.balance), credit: Math.max(0, int(x.creditLimit)), pan: str(arr(x.maskedPan, 1)[0], 24), iban: str(x.iban, 40) };
}
function jar(x: any): Jar | null {
  if (!x || !ID.test(x.id)) return null;
  return { id: x.id, title: str(x.title, 120), currency: int(x.currencyCode), balance: int(x.balance), goal: Math.max(0, int(x.goal)) };
}
const some = <T,>(list: any[], f: (x: any) => T | null): T[] => list.map(f).filter((x): x is T => !!x);

/** What the bank says is read field by field: only what is known is kept, with its size limited. */
export function readClient(x: any): Client | null {
  if (!x || typeof x !== 'object' || !Array.isArray(x.accounts)) return null;
  return {
    name: str(x.name, 120),
    accounts: some(arr(x.accounts, 60), account),
    jars: some(arr(x.jars, 60), jar),
    managed: arr(x.managedClients, 20).map((m) => ({ name: str(m?.name, 120), accounts: some(arr(m?.accounts, 60), account) })).filter((m) => m.accounts.length),
  };
}
export function readRows(x: any): Row[] | null {
  if (!Array.isArray(x)) return null;
  return some(x.slice(0, PAGE), (r): Row | null => {
    if (!r || !ID.test(r.id) || !Number.isSafeInteger(r.time)) return null;
    const amount = int(r.amount), other = int(r.operationAmount), currency = int(r.currencyCode);
    return { id: r.id, time: r.time, text: str(r.description, 300), note: str(r.comment, 300), amount, hold: r.hold === true, balance: int(r.balance), who: str(r.counterName, 120), ...(other && other !== amount && currency ? { paid: { amount: other, currency } } : {}) };
  });
}
export function readRates(x: any): Rate[] | null {
  if (!Array.isArray(x)) return null;
  return some(x.slice(0, 400), (r): Rate | null => (r && int(r.currencyCodeA) && int(r.currencyCodeB) ? { a: int(r.currencyCodeA), b: int(r.currencyCodeB), buy: num(r.rateBuy), sell: num(r.rateSell), cross: num(r.rateCross) } : null));
}

async function ask(path: string, token: string | null, stop?: AbortSignal): Promise<any> {
  // No cookies, no referrer and no cache: the bank gets the token and the question, and nothing about the page.
  // A site whose rules do not name the bank yet (a server that was not updated) stops the question itself.
  let barred = false; const bar = (e: SecurityPolicyViolationEvent) => { if (e.blockedURI.startsWith(BANK)) barred = true; };
  document.addEventListener('securitypolicyviolation', bar);
  const r = await fetch(`${BANK}${path}`, { headers: token ? { 'X-Token': token } : {}, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: stop })
    .catch((e) => { throw stop?.aborted ? e : new BankError(barred ? 'This site does not let Money reach Monobank yet. It needs an update of the server.' : 'No connection to Monobank. Check the internet and try again.', 'net'); })
    .finally(() => document.removeEventListener('securitypolicyviolation', bar));
  if (r.status === 401 || r.status === 403) throw new BankError('Monobank does not accept this token. It may have been deleted in the bank\u2019s cabinet.', 'token');
  if (r.status === 429) throw new BankError('Monobank answers once a minute. Try again in a minute.', 'wait');
  const x = r.ok ? await r.json().catch(() => null) : null;
  if (x === null) throw new BankError('Monobank cannot answer right now. Try again in a few minutes.', 'bank');
  return x;
}
const sure = <T,>(x: T | null): T => { if (!x) throw new BankError('Monobank answered with something that cannot be read.', 'bank'); return x; };

export const askClient = async (token: string, stop?: AbortSignal): Promise<Client> => sure(readClient(await ask('/personal/client-info', token, stop)));
/** Rows from `from` up to `to` (seconds), newest first. At most SPAN_S apart. */
export const askRows = async (token: string, id: string, from: number, to: number, stop?: AbortSignal): Promise<Row[]> => {
  if (!ID.test(id) || !(to > from) || to - from > SPAN_S) throw new Error('Not a period the bank answers for.');
  return sure(readRows(await ask(`/personal/statement/${id}/${Math.floor(from)}/${Math.floor(to)}`, token, stop))).sort((a, b) => b.time - a.time);
};
/** The bank's exchange rates. Open to everybody: no token is sent. */
export const askRates = async (stop?: AbortSignal): Promise<Rate[]> => sure(readRates(await ask('/bank/currency', null, stop)));

// ---------- money ----------
export const UAH = 980, USD = 840, EUR = 978;
/** ISO 4217: the number the bank gives, and the letters people know. All of these count in hundredths. */
const NAMES: Record<number, string> = { 980: 'UAH', 840: 'USD', 978: 'EUR', 826: 'GBP', 985: 'PLN', 756: 'CHF', 203: 'CZK', 124: 'CAD', 36: 'AUD', 752: 'SEK', 578: 'NOK', 208: 'DKK', 348: 'HUF', 946: 'RON', 975: 'BGN', 949: 'TRY', 376: 'ILS', 784: 'AED', 398: 'KZT', 981: 'GEL', 498: 'MDL', 156: 'CNY', 392: 'JPY', 356: 'INR', 764: 'THB', 818: 'EGP' };
const WHOLE = new Set([392, 348]);
export const currencyName = (c: number): string => NAMES[c] ?? `#${c}`;
/** 123456 in hundredths is "1 234.56 UAH". The same for every language of a browser, so that a sum is never misread. */
export function money(minor: number, currency: number, sign = false): string {
  const neg = minor < 0, v = Math.abs(minor), whole = Math.floor(v / 100), cents = v % 100;
  const w = String(whole).replace(/\B(?=(\d{3})+$)/g, '\u202f');
  return `${neg ? '\u2212' : sign && v ? '+' : ''}${w}${WHOLE.has(currency) && !cents ? '' : `.${String(cents).padStart(2, '0')}`}\u00a0${currencyName(currency)}`;
}
/** What is the client's own on an account: the balance without the credit the bank lends. Below zero: owed to the bank. */
export const own = (a: Account): number => a.balance - a.credit;

/** How many hryvnias one unit of a currency is, at the middle of the bank's rates. Null: the bank names no rate. */
export function inUah(rates: Rate[], c: number): number | null {
  if (c === UAH) return 1;
  const r = rates.find((x) => x.a === c && x.b === UAH);
  const mid = r && (r.cross || (r.buy && r.sell ? (r.buy + r.sell) / 2 : r.buy || r.sell));
  return mid || null;
}
/** A sum in another currency, in hundredths. Null: no rate for one of the two. */
export function convert(rates: Rate[], minor: number, from: number, to: number): number | null {
  if (from === to) return minor;
  const a = inUah(rates, from), b = inUah(rates, to);
  return a && b ? Math.round(minor * a / b) : null;
}
/** Everything of the client's own, cards and jars, in one currency. `left` are the currencies with no rate, which are not in the sum. */
export function total(c: Client, rates: Rate[], to: number): { sum: number; left: number[] } {
  let sum = 0; const left = new Set<number>();
  for (const [v, cur] of [...c.accounts.map((a): [number, number] => [own(a), a.currency]), ...c.jars.map((j): [number, number] => [j.balance, j.currency])]) {
    const x = convert(rates, v, cur, to);
    if (x === null) { if (v) left.add(cur); } else sum += x;
  }
  return { sum, left: [...left] };
}

const TYPES: Record<string, string> = { black: 'Black card', white: 'White card', platinum: 'Platinum card', iron: 'Iron card', fop: 'Business account (FOP)', yellow: 'Child\u2019s card', eAid: 'eSupport card', madeInUkraine: 'Made in Ukraine card', rebuilding: 'eRecovery card' };
export const accountName = (a: Account): string => TYPES[a.type] ?? (a.type ? `Account (${a.type})` : 'Account');
/** The last four digits of the card, or of the IBAN. */
export const tail = (a: Account): string => { const s = (a.pan || a.iban).replace(/[^0-9]/g, ''); return s.length >= 4 ? `\u2022\u2022 ${s.slice(-4)}` : ''; };

/** Rows put together with no row twice (the bank gives the edge of a period in both answers), newest first. */
export function join(had: Row[], more: Row[]): Row[] {
  const seen = new Set(had.map((r) => r.id));
  return [...had, ...more.filter((r) => !seen.has(r.id))].sort((a, b) => b.time - a.time);
}
/**
 * Where the next question for earlier rows begins. A full answer may have left rows out before its oldest one, so the
 * next question ends there; otherwise the whole period was answered and the next one ends where this one began.
 */
export const nextEnd = (rows: Row[], from: number): number => (rows.length >= PAGE ? rows[rows.length - 1].time : from);
/** What came in and what went out. Money that is only held is counted too, as the bank counts it in the balance. */
export function sums(rows: Row[]): { in: number; out: number } {
  let i = 0, o = 0;
  for (const r of rows) if (r.amount > 0) i += r.amount; else o -= r.amount;
  return { in: i, out: o };
}
