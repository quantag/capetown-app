// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { BANK_SITE, BankError, PAGE, PAUSE_MS, SPAN_S, accountName, askClient, askRates, askRows, convert, currencyName, join, money, nextEnd, own, sums, tail, tokenLike, total, type Account, type Client, type Jar, type Rate, type Row } from '../lib/money/mono';
import { SHOWN, forget, read, write, type Kept, type Rows } from '../lib/money/store';
import { H24 } from '../lib/time';
import { isGuest, needAccount } from '../lib/guest';
import { VaultClosed, vaultExists, vaultFind, vaultRead, vaultRemoveIf, vaultSave } from '../lib/vault/apps';
import { Full } from './Full';
import { I, Icon } from './icons';
import './money.css';

/**
 * Money, a tool in Apps: the person's own Monobank cards, accounts and jars in one window, with what came in and went
 * out. It only reads. The token that the bank gives its client lies in the Vault and is read from there when the
 * window is opened, by a press and never by itself; it is held in this window only, and forgotten when the window
 * closes, when the app is locked, or after five minutes without a touch. The device asks the bank directly: our server
 * has no part in it and sees neither the token nor a sum.
 */
const FRESH_MS = 5 * 60_000, IDLE_MS = 5 * 60_000;
/** On the public page the window shows an example (lib/money/example.ts); what would ask the bank or the Vault asks for the sign-in. */
const NEEDS = 'Money reads your own Monobank accounts with a token that lies in your Vault, and your device asks the bank directly. That works in GateCape, with a free account.';
const S = {
  again: <path d="M20 11a8 8 0 1 0-2.300 6.500M20 4.500V11h-6.500" />,
  card: <><rect x="2.500" y="5" width="19" height="14" rx="2.500" /><path d="M2.500 10h19M6.500 15h4" /></>,
  jar: <><path d="M7 3.500h10M8 3.500v2.500c-2 1-3 2.800-3 5v6.500a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V11c0-2.200-1-4-3-5V3.500" /><path d="M5 12.500h14" /></>,
  out: <path d="M8 16 16.500 7.500M9.500 7.500h7v7" />,
};
const hm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...H24 });
const dayOf = (s: number) => { const d = new Date(s * 1000); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dayName = (s: number) => new Date(s * 1000).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const day = (s: number) => new Date(s * 1000).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
/** Seconds until the bank answers this kind of question again. */
const waits = (asked: number | undefined, now: number) => Math.max(0, Math.ceil(((asked ?? 0) + PAUSE_MS - now) / 1000));
type Line = { id: string; name: string; sub: string; currency: number; value: number; credit?: number; goal?: number; jar?: boolean };
const lineOf = (a: Account): Line => ({ id: a.id, name: accountName(a), sub: [tail(a), currencyName(a.currency)].filter(Boolean).join(' \u00b7 '), currency: a.currency, value: own(a), credit: a.credit });
const jarLine = (j: Jar): Line => ({ id: j.id, name: j.title || 'Jar', sub: `Jar \u00b7 ${currencyName(j.currency)}`, currency: j.currency, value: j.balance, goal: j.goal, jar: true });

export default function Money({ onClose }: { onClose: () => void }) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [vault, setVault] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  /** The token, while the window is open: in no state that is drawn, and in nothing that is kept. */
  const token = useRef<string | null>(null), latest = useRef<Kept | null>(null), here = useRef(true), stop = useRef<AbortController | null>(null), used = useRef(Date.now());

  const shut = useCallback(() => { token.current = null; stop.current?.abort(); if (here.current) { setOpen(false); setAt(null); setBusy(false); setAsking(false); } }, []);
  useEffect(() => {
    here.current = true;
    if (isGuest()) void import('../lib/money/example').then((m) => { if (here.current) { const k = m.example(); latest.current = k; setKept(k); setVault(true); setOpen(true); } });
    else read().then((k) => { if (here.current) { latest.current = k; setKept(k); } });
    if (!isGuest()) vaultExists().then((x) => { if (here.current) setVault(x); }, () => { if (here.current) setVault(false); });
    const tick = setInterval(() => { setNow(Date.now()); if (token.current && Date.now() - used.current > IDLE_MS) shut(); }, 1000);
    const off = onLock(() => { if (isLocked()) shut(); });
    return () => { here.current = false; clearInterval(tick); off(); token.current = null; stop.current?.abort(); };
  }, [shut]);
  const change = useCallback((f: (k: Kept) => Kept) => { const k = f(latest.current!); latest.current = k; if (here.current) setKept(k); if (!isGuest()) void write(k).catch(() => {}); }, []);
  const said = (e: unknown) => { if (!here.current || (e as Error)?.name === 'AbortError') return; setErr((e as Error).message); if (e instanceof BankError && e.kind === 'wait') setNow(Date.now()); };

  /** Cards, jars and the rates. Asked when the last answer is older than five minutes, or by the button, and never more often than the bank allows. */
  const load = useCallback(async (force = false) => {
    if (isGuest()) { if (force) void needAccount(NEEDS); return; }
    const t = token.current, k = latest.current;
    if (!t || !k) return;
    const age = Date.now() - (k.client?.asked ?? 0);
    if (Math.abs(age) < (force || !k.client ? PAUSE_MS : FRESH_MS) && k.client) return;
    const s = (stop.current = new AbortController());
    setBusy(true); setErr(null);
    // Marked before the answer, so that an answer that fails is not asked for again at once.
    change((x) => ({ ...x, client: x.client && { ...x.client, asked: Date.now() } }));
    try {
      const [c, r] = await Promise.all([askClient(t, s.signal), askRates(s.signal).catch(() => null)]);
      if (s.signal.aborted || token.current !== t) return;
      change((x) => ({ ...x, client: { c, asked: Date.now() }, rates: r ? { r, asked: Date.now() } : x.rates }));
    } catch (e) { said(e); } finally { if (here.current && stop.current === s) setBusy(false); }
  }, [change]);

  /** The rows of one account: the last 31 days, or the 31 days before what is known. */
  const rowsOf = useCallback(async (id: string, earlier: boolean) => {
    if (isGuest()) { void needAccount(NEEDS); return; }
    const t = token.current, had = latest.current?.rows[id];
    if (!t) return;
    const s = new AbortController(); stop.current = s;
    const end = Math.floor(Date.now() / 1000), to = earlier && had ? had.end : end, from = to - SPAN_S;
    setAsking(true); setErr(null);
    if (had) change((x) => ({ ...x, rows: { ...x.rows, [id]: { ...x.rows[id], asked: Date.now() } } }));
    try {
      const got = await askRows(t, id, from, to, s.signal);
      if (s.signal.aborted || token.current !== t) return;
      change((x) => {
        const was = x.rows[id]; let next: Rows;
        if (earlier && was) next = { list: join(was.list, got), end: nextEnd(got, from), asked: Date.now() };
        // The newest rows again. What was known joins on only if nothing can lie between: the new answer is whole, and reaches back to where the old one was asked.
        else if (was && got.length < PAGE && from * 1000 <= was.asked && was.end <= from) next = { list: join(got, was.list.filter((r) => r.time < from)), end: was.end, asked: Date.now() };
        else next = { list: got, end: nextEnd(got, from), asked: Date.now() };
        return { ...x, rows: { ...x.rows, [id]: next } };
      });
    } catch (e) { said(e); } finally { if (here.current) setAsking(false); }
  }, [change]);

  const unlock = async () => {
    if (isGuest()) return void needAccount(NEEDS);
    const id = latest.current?.entry; if (!id || busy) return;
    setBusy(true); setErr(null);
    try {
      const e = await vaultRead(id, 'To read your Monobank token');
      if (!here.current) return;
      // The name of the entry can come from another device of mine: only an entry that is the bank's is read as its token.
      if (!e || e.site !== BANK_SITE || !tokenLike(e.secret)) { change((k) => ({ show: k.show, rows: {} })); await forget().catch(() => {}); setErr('The token is not in the Vault any more. Connect Monobank again.'); return; }
      token.current = e.secret; used.current = Date.now(); setOpen(true);
    } catch (e) { if (here.current) setErr(e instanceof VaultClosed ? 'The Vault was not opened.' : (e as Error).message); return; } finally { if (here.current) setBusy(false); }
    void load();
  };
  const connect = async (typed: string) => {
    if (isGuest()) return void needAccount(NEEDS);
    const t = typed.trim();
    if (!tokenLike(t)) { setErr('This does not look like a token. Copy the whole token from the bank\u2019s page.'); return; }
    setBusy(true); setErr(null);
    const s = (stop.current = new AbortController());
    try {
      // The bank first, so that a token it refuses is not kept.
      const [c, r] = await Promise.all([askClient(t, s.signal), askRates(s.signal).catch(() => null)]);
      const entry = await vaultSave({ kind: 'key', name: 'Monobank token', user: c.name, site: BANK_SITE, secret: t, note: 'Used by Money in Apps, Tools, to read your accounts.' }, 'To keep your Monobank token');
      if (!here.current) return;
      token.current = t; used.current = Date.now();
      change((k) => ({ show: k.show, entry, client: { c, asked: Date.now() }, rates: r ? { r, asked: Date.now() } : undefined, rows: {} }));
      setOpen(true);
    } catch (e) { if (here.current && (e as Error)?.name !== 'AbortError') setErr(e instanceof VaultClosed ? 'The Vault was not opened, so the token was not kept and nothing is connected.' : (e as Error).message); } finally { if (here.current) setBusy(false); }
  };
  /** On a second device: the token came there with the Vault, and need not be made or pasted again. */
  const fromVault = async () => {
    if (isGuest()) return void needAccount(NEEDS);
    setBusy(true); setErr(null);
    const s = (stop.current = new AbortController());
    try {
      const e = await vaultFind('key', BANK_SITE, 'To look for your Monobank token');
      if (!e || !tokenLike(e.secret)) throw new Error('There is no Monobank token in your Vault. Make one on the bank\u2019s page and paste it here.');
      const [c, r] = await Promise.all([askClient(e.secret, s.signal), askRates(s.signal).catch(() => null)]);
      if (!here.current) return;
      token.current = e.secret; used.current = Date.now();
      change((k) => ({ show: k.show, entry: e.id, client: { c, asked: Date.now() }, rates: r ? { r, asked: Date.now() } : undefined, rows: {} }));
      setOpen(true);
    } catch (e) { if (here.current && (e as Error)?.name !== 'AbortError') setErr(e instanceof VaultClosed ? 'The Vault was not opened.' : (e as Error).message); } finally { if (here.current) setBusy(false); }
  };
  const [leaving, setLeaving] = useState(false), [left, setLeft] = useState<string | null>(null);
  const disconnect = async () => {
    if (isGuest()) return void needAccount(NEEDS);
    const id = latest.current?.entry; setBusy(true);
    let gone = false;
    // Only an entry that is the bank's is deleted from the Vault.
    try { if (id) gone = await vaultRemoveIf(id, 'To delete your Monobank token', (e) => e.site === BANK_SITE); } catch { /* The Vault stayed shut: the entry stays, and the person is told. */ }
    shut(); await forget().catch(() => {});
    if (!here.current) return;
    const k: Kept = { show: latest.current?.show ?? SHOWN[0], rows: {} }; latest.current = k; setKept(k); setLeaving(false); setErr(null);
    setLeft(`Monobank is disconnected, and nothing of it is kept here any more. ${gone ? 'The token is deleted from the Vault.' : 'The token is still in your Vault: delete the entry "Monobank token" there.'} To make the token useless everywhere, delete it on the bank\u2019s page too.`);
  };

  const c = kept?.client?.c, rates = kept?.rates?.r ?? [];
  const wait = isGuest() ? 0 : waits(kept?.client?.asked, now);
  const state = !kept || vault === null ? 'wait' : !kept.entry ? (vault ? 'connect' : 'novault') : !open ? 'locked' : 'open';
  const lines = useMemo(() => (c ? [...c.accounts.map(lineOf), ...c.jars.map(jarLine), ...c.managed.flatMap((m) => m.accounts.map(lineOf))] : []), [c]);
  const line = open && at ? lines.find((l) => l.id === at) : undefined;
  // Opening an account asks for its rows when there are none, or when they are old.
  useEffect(() => {
    if (!line || !token.current) return;
    const had = latest.current?.rows[line.id];
    if (!had || (Math.abs(Date.now() - had.asked) > FRESH_MS)) void rowsOf(line.id, false);
  }, [line?.id, rowsOf]);
  const touch = () => { used.current = Date.now(); };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal money" role="dialog" aria-label="Money" data-money={state} onClick={(e) => e.stopPropagation()} onPointerDown={touch} onKeyDown={touch}>
        <header>
          {line && <button className="round flat" name="money-back" aria-label="Back" title="Back" onClick={() => { setAt(null); setErr(null); }}><Icon d={I.back} /></button>}
          <b>{line ? line.name : 'Money'}</b>
          {state === 'open' && !line && <button className="round flat" name="money-again" disabled={busy || wait > 0} aria-label="Ask the bank again" title={wait ? `Monobank answers once a minute: ${wait} s` : 'Ask the bank again'} onClick={() => void load(true)}><Icon d={S.again} /></button>}
          {state === 'open' && !line && <button className="round flat" name="money-lock" aria-label="Lock" title="Lock" onClick={shut}><Icon d={I.lock} /></button>}
          <Full app="money" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {left && state !== 'open' && <p className="small mnnote" role="status">{left}</p>}
          {state === 'novault' && <>
            <p><b>Money needs your Vault.</b></p>
            <p>Money shows your Monobank cards, accounts and jars. For that the bank gives you a token, and Money keeps it in your Vault, behind the fingerprint or face check of your device, or your master password on a computer.</p>
            <p className="muted">There is no Vault on this device yet. Make one in Apps, Tools, Vault, and then come back here.</p>
          </>}
          {state === 'connect' && <Connect busy={busy} err={err} onConnect={connect} onVault={() => void fromVault()} />}
          {state === 'locked' && <div className="mnlock">
            <span className="mnsign" aria-hidden="true"><Icon d={I.lock} size={34} /></span>
            <p><b>Monobank is connected.</b></p>
            <p className="muted">Your token is in the Vault. Open it to see your accounts.</p>
            {err && <p className="error small" role="alert">{err}</p>}
            <button name="money-open" disabled={busy} onClick={() => void unlock()}>Open</button>
            <button className="link" name="money-leave" disabled={busy} onClick={() => setLeaving(true)}>Disconnect Monobank</button>
          </div>}
          {state === 'open' && !line && <>
            {err && <p className="error small" role="alert">{err}</p>}
            {c
              ? <Overview c={c} kept={kept!} rates={rates} busy={busy} onShow={(show) => change((k) => ({ ...k, show }))} onPick={(id) => { setErr(null); setAt(id); }} />
              : !err && <p className="muted mnwait" role="status">Asking Monobank…</p>}
            <p className="small muted">Money only reads, and never sends a payment. Your device asks Monobank directly: GateCape’s server sees neither your token nor a sum. What is shown is kept encrypted on this device only.</p>
            <button className="link" name="money-leave" onClick={() => setLeaving(true)}>Disconnect Monobank</button>
          </>}
          {state === 'open' && line && <Statement line={line} rows={kept!.rows[line.id]} asking={asking} err={err} now={now} onEarlier={() => void rowsOf(line.id, true)} onAgain={() => void rowsOf(line.id, false)} />}
        </div>
        {leaving && <div className="backdrop top" onClick={() => setLeaving(false)}>
          <div className="modal mnask" role="alertdialog" aria-label="Disconnect Monobank" onClick={(e) => e.stopPropagation()}>
            <div className="body">
              <b>Disconnect Monobank?</b>
              <p className="small muted">Everything Money keeps of the bank on this device is deleted, and the token is deleted from your Vault, which asks you to open it. Nothing changes at the bank.</p>
              <button name="money-leaveyes" disabled={busy} onClick={() => void disconnect()}>Disconnect</button>
              <button className="flat" onClick={() => setLeaving(false)}>Cancel</button>
            </div>
          </div>
        </div>}
      </div>
    </div>
  );
}

function Connect({ busy, err, onConnect, onVault }: { busy: boolean; err: string | null; onConnect: (t: string) => void; onVault: () => void }) {
  const [t, setT] = useState('');
  return <>
    <p><b>See your Monobank accounts here.</b></p>
    <p>Cards, accounts and jars with what is on them, and what came in and went out. Money only reads: it never sends a payment.</p>
    <ol className="mnsteps">
      <li>Open <a href={BANK_SITE} target="_blank" rel="noopener noreferrer">api.monobank.ua<Icon d={S.out} size={14} stroke={2} /></a>, the bank’s own page for this.</li>
      <li>Sign in there with the Monobank app: scan the code, or press the button on a phone.</li>
      <li>Press the button that makes a token, and copy the token.</li>
      <li>Paste it here.</li>
    </ol>
    <form onSubmit={(e) => { e.preventDefault(); if (!busy && t.trim()) onConnect(t); }}>
      <label>Token<input name="money-token" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={200} value={t} onChange={(e) => setT(e.target.value)} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="money-connect" disabled={busy || !t.trim()}>{busy ? 'Asking Monobank…' : 'Connect'}</button>
    </form>
    <button className="link" name="money-fromvault" disabled={busy} onClick={onVault}>Connected on another device? Take the token from the Vault</button>
    <p className="small muted">The token goes into your Vault, which asks you to open it, and to no server of GateCape: your device asks Monobank directly. Whoever has the token can read your accounts, and can have the bank report every new payment to an address of their own, so paste it nowhere else. You can delete it on the bank’s page at any time, and it stops working everywhere.</p>
  </>;
}

function Overview({ c, kept, rates, busy, onShow, onPick }: { c: Client; kept: Kept; rates: Rate[]; busy: boolean; onShow: (c: number) => void; onPick: (id: string) => void }) {
  const t = total(c, rates, kept.show);
  const about = (l: Line) => { const v = l.currency === kept.show ? null : convert(rates, l.value, l.currency, kept.show); return v === null ? null : `about ${money(v, kept.show)}`; };
  const list = (title: string, lines: Line[]) => !!lines.length && <section>
    <h3>{title}</h3>
    <div className="mnlist">{lines.map((l) => <button key={l.id} className="mnrow" name="money-account" data-account={l.id} onClick={() => onPick(l.id)}>
      <span className="mnmark" aria-hidden="true"><Icon d={l.jar ? S.jar : S.card} size={22} /></span>
      <span className="grow"><span className="rowtitle">{l.name}</span><span className="small muted">{l.sub}{l.credit ? ` \u00b7 credit limit ${money(l.credit, l.currency)}` : ''}{l.goal ? ` \u00b7 goal ${money(l.goal, l.currency)}` : ''}</span></span>
      <span className="mnsum"><b className={l.value < 0 ? 'mnminus' : ''}>{money(l.value, l.currency)}</b>{about(l) && <span className="small muted">{about(l)}</span>}</span>
    </button>)}</div>
  </section>;
  return <>
    <div className="mntotal" data-total>
      <span className="small">{c.name ? `${c.name}, all of your own money` : 'All of your own money'}</span>
      <b className="mnbig">{money(t.sum, kept.show)}</b>
      <span className="small">{kept.show !== 980 || c.accounts.some((a) => a.currency !== 980) || c.jars.some((j) => j.currency !== 980) ? 'Other currencies at the middle of Monobank\u2019s rates. ' : ''}{t.left.length ? `Not counted, no rate: ${t.left.map(currencyName).join(', ')}. ` : ''}{busy ? 'Asking Monobank…' : kept.client ? `As of ${hm(kept.client.asked)}.` : ''}</span>
      <div className="seg" role="group" aria-label="Currency of the sum">{SHOWN.map((x) => <button key={x} name={`money-in-${currencyName(x)}`} className={x === kept.show ? 'on' : ''} aria-pressed={x === kept.show} onClick={() => onShow(x)}>{currencyName(x)}</button>)}</div>
    </div>
    {list('Cards and accounts', c.accounts.map(lineOf))}
    {list('Jars', c.jars.map(jarLine))}
    {c.managed.map((m, i) => <div key={i}>{list(m.name || 'Managed accounts', m.accounts.map(lineOf))}</div>)}
    {c.accounts.some((a) => a.credit > 0) && <p className="small muted">A card shows your own money: what is on it without the bank’s credit limit. Below zero is what you owe the bank.</p>}
    {!!c.managed.length && <p className="small muted">Accounts you manage for somebody else are not in the sum.</p>}
  </>;
}

function Statement({ line, rows, asking, err, now, onEarlier, onAgain }: { line: Line; rows: Rows | undefined; asking: boolean; err: string | null; now: number; onEarlier: () => void; onAgain: () => void }) {
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const shown = useMemo(() => (rows ? (q ? rows.list.filter((r) => `${r.text} ${r.note} ${r.who}`.toLowerCase().includes(q)) : rows.list) : []), [rows, q]);
  const s = useMemo(() => sums(shown), [shown]);
  const wait = waits(rows?.asked, now);
  const days: ReactNode[] = []; let last = '';
  for (const r of shown) {
    const d = dayOf(r.time);
    if (d !== last) { last = d; days.push(<h4 key={`d${d}`}>{dayName(r.time)}</h4>); }
    days.push(<Entry key={r.id} r={r} currency={line.currency} />);
  }
  return <>
    <div className="mnhead">
      <b className={`mnbig${line.value < 0 ? ' mnminus' : ''}`}>{money(line.value, line.currency)}</b>
      <span className="small muted">{line.sub}</span>
    </div>
    {err && <p className="error small" role="alert">{err}</p>}
    {!rows && asking && <p className="muted mnwait" role="status">Asking Monobank…</p>}
    {rows && <>
      <div className="mnflow"><span>In <b className="mnplus">{money(s.in, line.currency)}</b></span><span>Out <b>{money(s.out, line.currency)}</b></span></div>
      <p className="small muted" data-since>{q ? 'Of what is found, since' : 'Since'} {day(rows.end)}. <button className="link" name="money-rows-again" disabled={asking || wait > 0} onClick={onAgain}>{wait ? `Newest again in ${wait} s` : 'Ask for the newest'}</button></p>
      {rows.list.length > 8 && <input name="money-find" type="search" placeholder="Find in these rows" aria-label="Find in these rows" value={find} onChange={(e) => setFind(e.target.value)} />}
      <div className="mnrows" data-rows={shown.length}>{days}</div>
      {!shown.length && <p className="muted">{q ? 'Nothing found in these rows.' : 'Nothing came in or went out in this time.'}</p>}
      <button className="flat" name="money-earlier" disabled={asking || wait > 0} onClick={onEarlier}>{asking ? 'Asking Monobank…' : wait ? `Earlier rows in ${wait} s` : 'Earlier rows'}</button>
      <p className="small muted">Monobank gives 31 days at a time, and answers once a minute.</p>
    </>}
  </>;
}

function Entry({ r, currency }: { r: Row; currency: number }) {
  return <div className="mnentry" data-row={r.id}>
    <span className="grow"><span className="rowtitle">{r.text || r.who || 'No description'}</span><span className="small muted">{hm(r.time * 1000)}{r.hold ? ' \u00b7 on hold' : ''}{r.who && r.text && r.who !== r.text ? ` \u00b7 ${r.who}` : ''}{r.note ? ` \u00b7 ${r.note}` : ''}</span></span>
    <span className="mnsum"><b className={r.amount > 0 ? 'mnplus' : ''}>{money(r.amount, currency, true)}</b>{r.paid && <span className="small muted">{money(r.paid.amount, r.paid.currency, true)}</span>}</span>
  </div>;
}
