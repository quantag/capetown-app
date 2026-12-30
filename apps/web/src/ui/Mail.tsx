// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { onToolsArrived } from '../lib/tools/changed';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { engine } from '../lib/host';
import { cleanName } from '../lib/bigFile';
import { canRun } from '../lib/files/risky';
import { keepFile } from '../lib/keepFile';
import { clock, dateTime } from '../lib/time';
import { Box, INBOX, type Folder, type Head } from '../lib/mail/box';
import { clean, framed, linkParts, plainOf } from '../lib/mail/clean';
import { Refused } from '../lib/mail/imap';
import { LineError, type Place as Server, type Secret, type Security } from '../lib/mail/line';
import { isAddress, person, quoted, readPeople, subjectWith, type Draft, type FileIn, type Letter, type Person } from '../lib/mail/mime';
import { fresh, signIn, SignInAgain, type Tokens } from '../lib/mail/oauth';
import { GMAIL, atMicrosoft, guess, known, usualPort, MICROSOFT_365, MICROSOFT_NOTE, type AppPassword } from '../lib/mail/providers';
import { openPassword, openSafe } from '../lib/mail/safe';
import { change, entryFor, keptBefore, keptFor, loadBook, newId, vaultSite, type Account, type Book } from '../lib/mail/store';
import { FaceCancelled, faceName } from '../lib/vault/face';
import { VaultClosed, endLease, vaultChoose, vaultExists, vaultKeep, vaultRead } from '../lib/vault/apps';
import { Full } from './Full';
import { useCols } from './MailCols';
import MailFolders from './MailFolders';
import { LetterFrame, useTextZoom } from './MailZoom';
import { SwipeRow } from './SwipeRow';
import { useDisk, type DiskDoor } from './useDisk';
import { I, Icon } from './icons';
import './sheet.css';
import './ssh.css';
import './mail.css';

/**
 * Mail, a tool in Apps: the person's own mailboxes, read with IMAP or POP3 and sent from with SMTP. The connections are
 * lib/mail (the encryption to the mail server runs in the browser; GateCape's server only passes the bytes on), what is
 * kept is lib/mail/store.ts; this file is only the windows.
 *
 * A letter comes from a stranger. Its HTML is cleaned (lib/mail/clean.ts) and shown in a frame that can run and load
 * nothing; a link is opened only after the window has shown where it leads.
 */
const PAGE = 40, FILES_MAX = 20 * 1024 * 1024;
type Pane = 'side' | 'list' | 'read';
interface Writing { to: string; cc: string; bcc: string; subject: string; text: string; files: FileIn[]; answers?: Draft['answers']; /** Said above the letter, when the answer goes elsewhere than to the sender. */ note?: string; /** The letter that gets the mark "answered" when this is sent. */ of?: { folder: string; id: string } }

const M = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.500" /><path d="m3.500 7.500 8.500 6 8.500-6" /></>,
  open: <><path d="M3 10.500 12 4.500l9 6V18a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18z" /><path d="m3.500 11 8.500 5 8.500-5" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14.500-4M4 13a8 8 0 0 0 14.500 4" /><path d="M5 3v4h4M19 21v-4h-4" /></>,
  star: <path d="m12 3.500 2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900 6.800 19.700l1-5.900-4.300-4.100 5.900-.800z" />,
  clip: <path d="M20 11.500 12.500 19a5 5 0 0 1-7-7l8-8a3.400 3.400 0 0 1 4.800 4.800l-8 8a1.800 1.800 0 0 1-2.500-2.500L15 7" />,
  inbox: <><path d="M3.500 13 6 5h12l2.500 8v5a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18z" /><path d="M3.500 13H8l1.500 2.500h5L16 13h4.500" /></>,
  out: <path d="m4 12 16-7-6 15-2.500-6z" />,
  junk: <><circle cx="12" cy="12" r="8.500" /><path d="M6 6l12 12" /></>,
};
const sign = (role: Folder['role']) => (role === 'inbox' ? M.inbox : role === 'sent' ? M.out : role === 'trash' ? I.trash : role === 'junk' ? M.junk : role === 'drafts' ? I.edit : role === 'archive' ? I.archive : I.folder);
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const when = (ms: number) => {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  return d.toDateString() === now.toDateString() ? clock(ms) : d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};
/** The sign of a sender in the list of a phone: the first letter, on a colour that is always the same for that sender. */
const initial = (p: Person | null | undefined) => [...(p ? (p.name || p.address).replace(/^[^\p{L}\p{N}]+/u, '') : '')][0]?.toUpperCase() ?? '?';
const tint = (p: Person | null | undefined) => { let n = 7; for (const c of p?.address.toLowerCase() ?? '') n = (n * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${n % 360} 42% 48%)`; };
const FILTER = <path d="M5 7h14M7.500 12h9M10 17h4" />;
/** A window as narrow as a phone gets the list of a phone (mail.css changes at the same width). */
function usePhone(): boolean {
  const [is, set] = useState(() => matchMedia('(max-width: 760px)').matches);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return is;
}
const short = (p: Person | null | undefined) => (p ? p.name || p.address : '(nobody)');
const words = (e: any): string => (e instanceof VaultClosed ? 'The Vault was not opened.' : e instanceof FaceCancelled ? 'It was not confirmed.' : String(e?.message ?? e));
/** Files that can do something when they are opened on a computer. */
// An invitation in a letter: the window that reads calendar files is fetched when one is opened.
const CalendarFile = lazy(() => import('./CalendarFile'));
import { onGo, takeMailTo } from './profileBus';
const isCalendar = (f: { name: string; type: string; data: Uint8Array }) => (/\.(ics|ical)$/i.test(f.name) || /^text\/calendar\b/i.test(f.type)) && f.data.length <= 5_000_000;
/** The name of a file in a letter, without signs that are not to be seen or turn it round, and without those a device refuses. */
const nameIn = (f: { name: string }) => cleanName(f.name).replace(/[:*?"<>|]/g, '_');
/** Whether a file of this kind can run. Looked for in the name as it is shown and kept; dots and blanks at the end count for nothing on Windows. */
const isRisky = (f: { name: string }) => canRun(nameIn(f));
const title = (a: Account) => a.address;
const empty = (): Writing => ({ to: '', cc: '', bcc: '', subject: '', text: '', files: [] });

export default function Mail({ onClose }: { onClose: () => void }) {
  const cols = useCols();
  const [book, setBook] = useState<Book | null>(null);
  const [vault, setVault] = useState(false);
  const [form, setForm] = useState<{ account: Account | null } | null>(null);
  const [need, setNeed] = useState<{ account: Account; error?: string } | null>(null);
  const [box, setBox] = useState<Box | null>(null), [folders, setFolders] = useState<Folder[]>([]);
  const [folder, setFolder] = useState<Folder>(INBOX);
  const [list, setList] = useState<{ heads: Head[]; total: number } | null>(null), [count, setCount] = useState(PAGE);
  const [find, setFind] = useState(''), [found, setFound] = useState<Head[] | null>(null);
  const [sel, setSel] = useState<Head | null>(null), [letter, setLetter] = useState<Letter | null>(null), [got, setGot] = useState<number | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [write, setWrite] = useState<Writing | null>(null);
  const disk = useDisk();
  // Opened from a card of Contacts: a new letter to that address, as soon as a mailbox is open.
  useEffect(() => { const open = () => { const to = takeMailTo(); if (to && isAddress(to)) setWrite({ ...empty(), to }); }; open(); return onGo((g) => { if (g.to === 'mail') open(); }); }, []);
  const [pane, setPane] = useState<Pane>('list');
  const [link, setLink] = useState<string | null>(null), [ask, setAsk] = useState<{ text: string; yes: string; run: () => void } | null>(null);
  const live = useRef<Box | null>(null), turn = useRef(0), at = useRef({ folder: INBOX, count: PAGE });
  const may = engine.config.mail === 'all' || (engine.config.mail === 'admin' && engine.role === 'admin');

  const save = useCallback((f: (b: Book) => void) => change(f).then((b) => { setBook(b); }), []);
  useEffect(() => {
    let on = true;
    (async () => {
      const [b, v] = await Promise.all([loadBook(), vaultExists().catch(() => false)]);
      if (!on) return;
      setBook(b); setVault(v);
      // Opening Mail asks for nothing and connects to nothing: the person presses a mailbox first.
      if (!b.accounts.length) setForm({ account: null }); else setPane('side');
    })().catch((e) => setErr(words(e)));
    // A mailbox that another device of mine added, changed or removed meanwhile.
    const off = onToolsArrived(() => { void loadBook().then((b) => { if (on) setBook(b); }, () => {}); });
    // What was just deleted is moved before the line is closed.
    return () => { on = false; off(); const b = live.current; live.current = null; void flush().finally(() => b?.close()); };
  }, []);

  /** Reads a page of a folder. `quiet`: in the background, with no sign and no word when it fails. */
  const load = useCallback(async (b: Box, f: Folder, n: number, quiet = false) => {
    const mine = ++turn.current;
    at.current = { folder: f, count: n };
    if (!quiet) { setBusy(true); setErr(null); }
    try {
      const p = await b.page(f.id, n);
      if (turn.current === mine && live.current === b) setList(p);
    } catch (e) { if (turn.current === mine && live.current === b && !quiet) setErr(words(e)); } finally { if (turn.current === mine && !quiet) setBusy(false); }
  }, []);

  /** What the provider's sign-in gave, per mailbox. Only here, in memory, while the window is open. */
  const tokens = useRef(new Map<string, Tokens>());
  /** For a mailbox that signs in at its provider: a token that is still good, renewed when needed. When the provider wants the person again, the window asks. */
  const token = (a: Account) => async (): Promise<Secret> => {
    try {
      const had = tokens.current.get(a.id);
      if (!had) throw new SignInAgain();
      // Never a token for other servers than the provider's own, whatever the mailbox says now (oauth.ts).
      const t = await fresh(engine.config.microsoftClientId ?? '', had, [a.in.host, a.out.host]);
      tokens.current.set(a.id, t);
      return { bearer: t.access };
    } catch (e) {
      if (e instanceof SignInAgain) { tokens.current.delete(a.id); setNeed({ account: a, error: e.message }); }
      throw e;
    }
  };
  /** Opens a mailbox with its password, or with the way to its token. */
  const enter = async (account: Account, password: string | (() => Promise<Secret>), then?: () => Promise<void>) => {
    { const was = live.current; if (was) void flush().finally(() => was.close()); }
    const b = live.current = new Box(account, password);
    setBox(null); setList(null); setSel(null); setLetter(null); setFound(null); setFind(''); setErr(null); setNote(null); setBusy(true); setCount(PAGE);
    try {
      const fs = await b.folders();
      if (live.current !== b) return;
      await then?.();
      const inbox = fs.find((f) => f.role === 'inbox') ?? fs[0];
      b.onChange = () => { void load(b, at.current.folder, at.current.count, true); };
      setBox(b); setFolders(fs); setFolder(inbox); setNeed(null); setPane('list');
      await load(b, inbox, PAGE);
    } catch (e) {
      endLease(); // the mail server did not take the password: nothing is kept
      if (live.current !== b) return;
      b.close(); live.current = null; setBusy(false);
      if (e instanceof Refused && e.signIn) { tokens.current.delete(account.id); setNeed({ account, error: e.message }); } else if (e instanceof SignInAgain) { /* the window asks already */ } else { setNeed(null); setErr(words(e)); }
    }
  };
  /** Finds the password of a mailbox, asking the person where that is needed. */
  const choose = (account: Account) => {
    setErr(null);
    // A sign-in at the provider needs a press of its own (the browser opens the window only then), unless it is still good.
    if (account.oauth) { if (tokens.current.has(account.id)) void enter(account, token(account)); else setNeed({ account }); return; }
    if (account.vault) {
      const id = account.vault;
      setBusy(true);
      // An entry goes only to the user and the servers that it was kept for, whatever the list here says now.
      vaultRead(id, `To open the mailbox ${account.address}`, (e) => (keptBefore(e, account) ? vaultSite(account) : undefined)).then((e) => (!e ? setNeed({ account, error: 'The password is not in the Vault any more.' }) : keptFor(e, account) ? enter(account, e.secret) : setNeed({ account, error: 'The password in the Vault was kept for other servers or another user than this mailbox has now, so it is not used. Type it again.' })), (e) => { setBusy(false); setNeed({ account, error: words(e) }); });
    } else setNeed({ account });
  };
  const current = box?.account ?? need?.account ?? null;

  const openFolder = (f: Folder) => { if (!box) return; void flush(); setFolder(f); setSel(null); setLetter(null); setFound(null); setFind(''); setList(null); setCount(PAGE); setPane('list'); void load(box, f, PAGE); };
  const refresh = () => { void flush(); if (box) { setFound(null); setFind(''); void load(box, folder, count); } else if (current) choose(current); };
  const more = () => { if (box) { const n = count + PAGE; setCount(n); void load(box, folder, n); } };
  const search = async () => {
    if (!box) return;
    const w = find.trim();
    if (!w) { setFound(null); return; }
    setBusy(true); setErr(null);
    try { setFound(await box.search(folder.id, w, 100)); } catch (e) { setErr(words(e)); } finally { setBusy(false); }
  };
  /** Changes a head in what is shown. */
  const patch = (id: string, p: Partial<Head> | null) => {
    const f = (hs: Head[]) => (p ? hs.map((h) => (h.id === id ? { ...h, ...p } : h)) : hs.filter((h) => h.id !== id));
    setList((l) => l && { heads: f(l.heads), total: l.total - (p ? 0 : 1) });
    setFound((l) => l && f(l));
    setSel((s) => (s?.id === id ? (p ? { ...s, ...p } : null) : s));
  };
  const show = async (h: Head) => {
    if (!box) return;
    setSel(h); setLetter(null); setGot(null); setPane('read'); setErr(null);
    try {
      const l = await box.letter(folder.id, h.id, (have, of) => setGot(of ? Math.min(99, Math.round((have / of) * 100)) : null));
      if (live.current !== box) return;
      setLetter(l);
      if (!h.seen) { patch(h.id, { seen: true }); box.mark(folder.id, [h.id], 'seen', true).catch(() => patch(h.id, { seen: false })); }
    } catch (e) { setErr(words(e)); }
  };
  const act = (what: string, run: () => Promise<unknown>) => { setErr(null); run().catch((e) => setErr(`${what}: ${words(e)}`)); };
  const trash = folders.find((f) => f.role === 'trash'), sent = folders.find((f) => f.role === 'sent');
  /** A letter on its way to the trash: hidden at once, moved after a few seconds or as soon as something else is done here, so that it can be taken back. */
  const [leaving, setLeaving] = useState<{ h: Head; folder: string } | null>(null), late = useRef<{ t: ReturnType<typeof setTimeout>; run: () => Promise<void> } | null>(null);
  const flush = useCallback((): Promise<void> => { const l = late.current; if (!l) return Promise.resolve(); clearTimeout(l.t); late.current = null; return l.run(); }, []);
  const undo = () => { if (late.current) clearTimeout(late.current.t); late.current = null; setLeaving(null); };
  useEffect(() => {
    // A page that goes out of sight may be stopped by the phone.
    const hidden = () => { if (document.hidden) void flush(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, [flush]);
  const remove = (h: Head) => {
    if (!box) return;
    const b = box, from = folder.id;
    // In the trash, or where there is none, it is gone for good: that is asked first.
    if (!trash || trash.id === from) return setAsk({ text: b.pop ? 'Delete this letter from the mail server? It cannot be brought back.' : 'Delete this letter for good?', yes: 'Delete', run: () => act('Could not delete', async () => { await b.remove(from, [h.id], undefined); patch(h.id, null); setLetter(null); setPane('list'); }) });
    void flush();
    const run = async () => {
      patch(h.id, null); setLeaving(null);
      try { await b.remove(from, [h.id], trash.id); } catch (e) { if (live.current === b) { setErr(`Could not delete: ${words(e)}`); void load(b, at.current.folder, at.current.count, true); } }
    };
    setErr(null); setLeaving({ h, folder: from }); setLetter(null); setSel((x) => (x?.id === h.id ? null : x)); setPane('list');
    late.current = { t: setTimeout(() => void flush(), 5000), run };
  };
  const moveMany = (hs: Head[], to: string) => { if (box && hs.length) { setPicked(null); act('Could not move', async () => { await box.move(folder.id, hs.map((h) => h.id), to); for (const h of hs) patch(h.id, null); setLetter(null); setPane('list'); }); } };
  const move = (h: Head, to: string) => moveMany([h], to);
  // A starred letter is also a task under "Starred mail" in Tasks; without the star the task goes again (lib/tasks/store.ts).
  const starTask = (b: Box, h: Head, on: boolean) => engine.tasksStore().then((t) => t.starredMail({ box: b.account.id, folder: folder.id, id: h.id, ...(h.from ? { from: h.from.name || h.from.address } : {}) }, h.subject, on)).catch(console.warn);
  const flag = (h: Head) => { if (box) { const on = !h.flagged; patch(h.id, { flagged: on }); act('Could not mark', () => box.mark(folder.id, [h.id], 'flagged', on).then(() => { void starTask(box, h, on); }, (e) => { patch(h.id, { flagged: h.flagged }); throw e; })); } };
  const seen = (h: Head) => { if (box) { patch(h.id, { seen: true }); act('Could not mark', () => box.mark(folder.id, [h.id], 'seen', true)); } };
  const [moving, setMoving] = useState<Head[] | null>(null);
  // ---------- the list of a phone: only unread ones, several letters at once, a small menu ----------
  const phone = usePhone();
  const [unreadOnly, setUnreadOnly] = useState(false), [picked, setPicked] = useState<Set<string> | null>(null), [menu, setMenu] = useState(false);
  useEffect(() => { setPicked(null); setMenu(false); }, [folder.id, box, pane, phone]);
  const pick = (h: Head) => setPicked((p) => { const n = new Set(p); if (!n.delete(h.id)) n.add(h.id); return n; });
  const markMany = (hs: Head[], on: boolean) => { if (!box || !hs.length) return; for (const h of hs) patch(h.id, { seen: on }); setPicked(null); act('Could not mark', () => box.mark(folder.id, hs.map((h) => h.id), 'seen', on)); };
  /** Several letters go only after a word: there is no taking back for them. */
  const removeMany = (hs: Head[]) => {
    if (!box || !hs.length) return;
    const b = box, from = folder.id, gone = !trash || trash.id === from, n = hs.length === 1 ? 'this letter' : `these ${hs.length} letters`;
    setAsk({ text: gone ? (b.pop ? `Delete ${n} from the mail server? This cannot be undone.` : `Delete ${n} for good?`) : `Move ${n} to ${trash.name}?`, yes: gone ? 'Delete' : 'Move', run: () => {
      void flush(); setPicked(null);
      act('Could not delete', async () => { await b.remove(from, hs.map((h) => h.id), gone ? undefined : trash.id); for (const h of hs) patch(h.id, null); });
    } });
  };
  /** Behind a letter in the list, for a finger: the same as above an open letter. */
  const swipes = (h: Head) => [
    { label: h.seen ? 'Unread' : 'Read', icon: h.seen ? M.mail : M.open, cls: 'block', name: 'mail-swipeseen', run: () => (h.seen ? unread(h) : seen(h)) },
    ...(box?.pop ? [] : [
      { label: h.flagged ? 'Unstar' : 'Star', icon: M.star, cls: 'star', name: 'mail-swipestar', run: () => flag(h) },
      { label: 'Move', icon: I.folder, cls: 'archive', name: 'mail-swipemove', run: () => setMoving([h]) },
    ]),
    { label: 'Delete', icon: I.trash, cls: 'delete', name: 'mail-swipedelete', run: () => remove(h) },
  ];
  const unread = (h: Head) => { if (box) { patch(h.id, { seen: false }); setSel(null); setLetter(null); setPane('list'); act('Could not mark', () => box.mark(folder.id, [h.id], 'seen', false)); } };

  const answer = (kind: 'reply' | 'all' | 'forward') => {
    if (!letter || !sel || !box) return;
    const text = letter.text.trim() ? letter.text : plainOf(letter.html);
    const me = box.account.address.toLowerCase(), back = letter.replyTo.length ? letter.replyTo : letter.from ? [letter.from] : [];
    const others = [...letter.to, ...letter.cc].filter((p) => p.address.toLowerCase() !== me && !back.some((b) => b.address.toLowerCase() === p.address.toLowerCase()));
    const head = `On ${dateTime(letter.date || sel.date)}, ${letter.from ? person(letter.from) : 'somebody'} wrote:`;
    if (kind === 'forward') {
      const top = ['---------- Forwarded letter ----------', `From: ${letter.from ? person(letter.from) : ''}`, `Date: ${dateTime(letter.date || sel.date)}`, `Subject: ${letter.subject}`, `To: ${letter.to.map(person).join(', ')}`, ''].join('\n');
      setWrite({ ...empty(), subject: subjectWith('Fwd', letter.subject), text: `\n\n${top}\n${text.trimEnd()}\n`, files: letter.files.filter((f) => !f.inside).map((f) => ({ name: f.name, type: f.type, data: f.data })) });
      return;
    }
    // An answer to a letter of one's own goes to those it went to.
    const to = back.length && back.every((b) => b.address.toLowerCase() === me) ? letter.to : back;
    // An old trick: a letter that looks like it is from somebody you know and asks for the answer at another address.
    const from = letter.from?.address.toLowerCase(), away = to === back && !!from && back.some((b) => b.address.toLowerCase() !== from);
    const note = away ? `Your answer goes to ${back.map((b) => b.address).join(', ')}, not to the sender’s address ${letter.from!.address}: the letter asks for that. Look at the address before you send.` : undefined;
    setWrite({ ...empty(), note, to: to.map(person).join(', '), cc: kind === 'all' ? others.map(person).join(', ') : '', subject: subjectWith('Re', letter.subject), text: quoted({ ...letter, text }, head), answers: letter.id ? { id: letter.id, before: letter.before } : undefined, of: { folder: folder.id, id: sel.id } });
  };
  const sendIt = async (w: Writing): Promise<string | null> => {
    if (!box) return 'The mailbox is not open.';
    const to = readPeople(w.to), cc = readPeople(w.cc), bcc = readPeople(w.bcc), bad = [...to.bad, ...cc.bad, ...bcc.bad];
    if (bad.length) return `This is not a mail address: ${bad.join(', ')}`;
    if (!to.people.length && !cc.people.length && !bcc.people.length) return 'Write at least one address into "To".';
    try {
      const { kept } = await box.send({ from: { name: box.account.name, address: box.account.address }, to: to.people, cc: cc.people, bcc: bcc.people, subject: w.subject, text: w.text, files: w.files, answers: w.answers }, sent?.id);
      setNote(kept || box.pop ? 'The letter is sent.' : 'The letter is sent. A copy could not be put into the folder for sent letters.');
      if (w.of) { box.mark(w.of.folder, [w.of.id], 'answered', true).catch(() => {}); if (w.of.folder === folder.id) patch(w.of.id, { answered: true }); }
      if (folder.role === 'sent') void load(box, folder, count, true);
      return null;
    } catch (e) { return words(e); }
  };
  const dropAccount = async (a: Account) => {
    if (live.current?.account.id === a.id) { live.current.close(); live.current = null; setBox(null); setList(null); setSel(null); setLetter(null); }
    const b = await change((x) => { x.accounts = x.accounts.filter((y) => y.id !== a.id); delete x.opened[a.id]; });
    setBook(b); setForm(b.accounts.length ? null : { account: null }); setNeed(null);
    if (b.accounts.length && !live.current) choose(b.accounts[0]);
  };

  const shown = (found ?? list?.heads ?? []).filter((h) => !(leaving && leaving.folder === folder.id && leaving.h.id === h.id) && !(phone && unreadOnly && h.seen));
  const chosen = picked ? shown.filter((h) => picked.has(h.id)) : [], bar = phone && !!box;
  const inSent = folder.role === 'sent' || folder.role === 'drafts';
  if (!book) return err ? <Small name="Mail" onClose={onClose}><p className="error" role="alert">{err}</p></Small> : null;
  return <>
    <div className="backdrop top mlback">
      <div className="modal mlwin" data-pane={pane} data-mail={box ? 'open' : 'closed'}>
        <header>
          {picked ? <button className="mlpill" name="mail-selectdone" onClick={() => setPicked(null)}>Cancel</button>
            : <button className="round flat mlmenu" name="mail-menu" aria-label={pane === 'read' ? 'Back to the letters' : 'Mailboxes and folders'} onClick={() => setPane(pane === 'side' ? 'list' : pane === 'read' ? 'list' : 'side')}><Icon d={pane === 'read' || (bar && pane === 'list') ? I.back : I.menu} /></button>}
          <span className="grow mlhead">
            <b className="mlline">{picked ? (chosen.length ? `${chosen.length} selected` : 'Select letters') : pane === 'read' && sel ? sel.subject || '(no subject)' : `${folder.name}${current && !phone ? ` \u00b7 ${title(current)}` : ''}`}</b>
            {phone && pane !== 'read' && !picked && current && <span className="small muted mlline" data-mailsub>{busy ? 'Looking for letters\u2026' : `${unreadOnly ? 'Unread \u00b7 ' : ''}${title(current)}`}</span>}
          </span>
          {bar && pane === 'list' ? (picked
            ? <button className="mlpill" name="mail-selectall" onClick={() => setPicked(chosen.length === shown.length ? new Set() : new Set(shown.map((h) => h.id)))}>{chosen.length === shown.length && shown.length ? 'None' : 'All'}</button>
            : <>
              <button className="mlpill" name="mail-select" disabled={!shown.length} onClick={() => setPicked(new Set())}>Select</button>
              <button className="round flat" name="mail-dots" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon d={I.more} /></button>
            </>) : <>
            <button className="round flat" name="mail-refresh" aria-label="Look for new letters" title="Look for new letters" disabled={busy} onClick={refresh}><Icon d={M.refresh} /></button>
            <button className="round flat" name="mail-write" aria-label="Write a letter" title="Write a letter" disabled={!box} onClick={() => setWrite(empty())}><Icon d={I.compose} /></button>
          </>}
          {!phone && <Full app="mail" wide />}
          <button className="round flat" name="mail-close" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {menu && <>
          <div className="mlpopback" onClick={() => setMenu(false)} />
          <div className="mlpop" role="menu">
            <button role="menuitem" name="mail-refresh" disabled={busy} onClick={() => { setMenu(false); refresh(); }}><Icon d={M.refresh} size={19} />Look for new letters</button>
            <button role="menuitem" name="mail-folders" onClick={() => { setMenu(false); setPane('side'); }}><Icon d={I.folder} size={19} />Mailboxes and folders</button>
            {current && <button role="menuitem" name="mail-boxsettings" onClick={() => { setMenu(false); setForm({ account: current }); }}><Icon d={I.settings} size={19} />Settings of this mailbox</button>}
          </div>
        </>}
        <div className="mlbody" style={cols.style}>
          <nav className="mlside">
            {book.accounts.map((a) => (
              <div key={a.id} className={`mlacc${current?.id === a.id ? ' on' : ''}`}>
                <button className="mlrowbtn" name="mail-account" onClick={() => { if (box?.account.id !== a.id) choose(a); else setPane('list'); }}><Icon d={M.mail} size={18} /><span className="mlline">{title(a)}</span></button>
                <button className="round flat" name="mail-edit" aria-label={`Settings of ${title(a)}`} title="Settings" onClick={() => setForm({ account: a })}><Icon d={I.settings} size={17} /></button>
              </div>
            ))}
            {box && <MailFolders mailbox={box.account.id} folders={folders} at={folder.id} sign={sign} onFolder={openFolder} />}
            <button className="mlrowbtn mladd" name="mail-add" onClick={() => setForm({ account: null })}><Icon d={I.plus} size={18} /><span>Add a mailbox</span></button>
          </nav>
          <section className="mllist">
            {!may && <p className="error small" role="alert">{engine.config.mail ? 'On this GateCape server only administrators may use Mail.' : 'GateCape\u2019s server cannot open connections to mail servers yet: it needs its update.'}</p>}
            {box && !phone && <form className="mlfind" onSubmit={(e) => { e.preventDefault(); void search(); }}>
              <input name="mail-find" type="search" placeholder={box.pop ? 'Search senders and subjects' : `Search in ${folder.name}`} value={find} onChange={(e) => { setFind(e.target.value); if (!e.target.value) setFound(null); }} />
            </form>}
            {note && <p className="small mlnote" role="status" onClick={() => setNote(null)}>{note}</p>}
            {err && <p className="error small" role="alert">{err} {!box && current && <button className="link small" name="mail-again" onClick={() => choose(current)}>Try again</button>}</p>}
            {!box && !busy && !need && !err && book.accounts.length > 0 && <p className="small muted mlwait" data-mailchoose>{write?.to && !write.subject && !write.text ? `Choose the mailbox to write to ${write.to} from.` : 'Choose a mailbox to open it.'}</p>}
            {busy && !shown.length && <p className="small muted mlwait" role="status">One moment…</p>}
            {box && !busy && !shown.length && !err && <p className="small muted mlwait" data-nomail>{found ? 'No letter with these words.' : phone && unreadOnly ? 'No unread letters here.' : 'No letters here.'}</p>}
            <ul className="mlrows">
              {shown.map((h) => { const who = inSent ? h.to[0] : h.from, on = !!picked?.has(h.id); return (<SwipeRow key={h.id} className="mlswipe" onClick={() => (picked ? pick(h) : void show(h))} actions={picked ? [] : swipes(h)}>
                <button type="button" className={`mlrow${h.seen ? '' : ' new'}${sel?.id === h.id ? ' on' : ''}${on ? ' picked' : ''}`} name="mail-row" data-id={h.id} aria-pressed={picked ? on : undefined}>
                  <span className="mlmark" />
                  {picked ? <span className="mlface mlcheck">{on && <Icon d={I.tick} size={20} stroke={2.4} />}</span> : <span className="mlface" style={{ background: tint(who) }} aria-hidden="true">{initial(who)}</span>}
                  <span className="mlrowtext">
                    <span className="mlwho"><span className="mlline">{inSent ? `To: ${h.to.map(short).join(', ') || '(nobody)'}` : short(h.from)}</span><span className="mlwhen">{when(h.date)}</span><span className="mlgo"><Icon d={I.chevron} size={13} stroke={2.2} /></span></span>
                    <span className="mlsub"><span className="mlline">{h.subject || '(no subject)'}</span>{h.answered && <Icon d={I.reply} size={14} />}{h.files && <Icon d={M.clip} size={14} />}{h.flagged && <span className="mlstar"><Icon d={M.star} size={14} /></span>}</span>
                    {h.preview && <span className="mlpre">{h.preview}</span>}
                  </span>
                </button>
              </SwipeRow>); })}
              {!found && list && list.heads.length < list.total && <li className="mlmoreat"><button className="secondary mlmore" name="mail-more" disabled={busy} onClick={more}>{busy ? 'One moment…' : `Older letters (${list.total - list.heads.length})`}</button></li>}
            </ul>
            {bar && (picked ? <div className="mlbar mlmany">
              <button name="mail-manyseen" disabled={!chosen.length} onClick={() => markMany(chosen, chosen.some((h) => !h.seen))}><Icon d={chosen.length && chosen.every((h) => h.seen) ? M.mail : M.open} size={21} />{chosen.length && chosen.every((h) => h.seen) ? 'Unread' : 'Read'}</button>
              {!box.pop && <button name="mail-manymove" disabled={!chosen.length} onClick={() => setMoving(chosen)}><Icon d={I.folder} size={21} />Move</button>}
              <button name="mail-manydelete" disabled={!chosen.length} onClick={() => removeMany(chosen)}><Icon d={I.trash} size={21} />Delete</button>
            </div> : <div className="mlbar">
              <button className="mlfab" name="mail-filter" aria-pressed={unreadOnly} aria-label="Only unread letters" title="Only unread letters" onClick={() => setUnreadOnly(!unreadOnly)}><Icon d={FILTER} /></button>
              <form className="mlfind" onSubmit={(e) => { e.preventDefault(); void search(); }}>
                <Icon d={I.search} size={19} />
                <input name="mail-find" type="search" enterKeyHint="search" placeholder="Search" aria-label={box.pop ? 'Search senders and subjects' : `Search in ${folder.name}`} value={find} onChange={(e) => { setFind(e.target.value); if (!e.target.value) setFound(null); }} />
              </form>
              <button className="mlfab" name="mail-write" aria-label="Write a letter" title="Write a letter" onClick={() => setWrite(empty())}><Icon d={I.compose} /></button>
            </div>)}
          </section>
          <section className="mlread">
            {!sel && <p className="small muted mlwait">Choose a letter to read it.</p>}
            {sel && !letter && !err && <p className="small muted mlwait" role="status">{got !== null && sel.size > 300_000 ? `Fetching the letter, ${got}%` : 'Fetching the letter…'}</p>}
            {sel && letter && <Reading disk={disk} head={sel} letter={letter} folders={box?.pop ? [] : folders.filter((f) => !f.empty && f.id !== folder.id)} onAnswer={answer} onDelete={() => remove(sel)} onFlag={() => flag(sel)} onUnread={() => unread(sel)} onMove={(to) => move(sel, to)} onLink={setLink} pop={!!box?.pop} />}
          </section>
          {cols.grips}
        </div>
      </div>
    </div>
    {write && box && <Write disk={disk} first={write} from={box.account} onSend={sendIt} onClose={() => setWrite(null)} />}
    {!(write && box) && disk.window}
    {need && !form && <Pass key={need.account.id + (need.error ?? '')} account={need.account} error={need.error} vault={vault}
      onTokens={(t) => { tokens.current.set(need.account.id, t); void enter(need.account, token(need.account)); }}
      onClose={() => { endLease(); setNeed(null); if (!box) setBusy(false); }}
      onGo={(password, keep, from) => enter(need.account, password, !keep ? undefined : (async () => {
        const a = need.account;
        // The Vault has it before it is taken away here.
        try { const [id] = await vaultKeep([{ ...entryFor(a, password), from }], `To keep the password of ${a.address}`); await save((b) => { const x = b.accounts.find((y) => y.id === a.id); if (x) { x.vault = id; delete x.sealed; delete x.came; } }); } catch (e) { setNote(`The password was not put into the Vault: ${words(e)}`); }
      }))} />}
    {form && <Setup key={form.account?.id ?? 'new'} no={may ? null : engine.config.mail ? 'On this GateCape server Mail is open only to its administrators, and this account is not one of them. A mailbox cannot be reached from here.' : 'GateCape\u2019s server cannot open connections to mail servers yet: it needs its update.'} account={form.account} book={book} vault={vault} save={save}
      onClose={() => { endLease(); if (book.accounts.length) setForm(null); else onClose(); }}
      onDelete={(a) => setAsk({ text: `Remove the mailbox ${a.address} from Mail on this device? The letters stay on the mail server.`, yes: 'Remove', run: () => void dropAccount(a) })}
      onSaved={(a, password, unkept, t) => { setForm(null); if (t) tokens.current.set(a.id, t); void Promise.resolve(enter(a, t ? token(a) : password)).then(() => { if (unkept) setNote(unkept); }); }} />}
    {leaving && <div className="toast undo mlundo" role="status">Moved to {trash?.name ?? 'the trash'}<button type="button" name="mail-undo" onClick={undo}>Undo</button></div>}
    {moving && box && <Small name="Move to" onClose={() => setMoving(null)}><div className="mlpick">
      <MailFolders pick mailbox={box.account.id} folders={folders} at={folder.id} sign={sign} onFolder={(f) => { const hs = moving; setMoving(null); if (f.id !== folder.id) moveMany(hs, f.id); }} />
    </div></Small>}
    {link && <LinkAsk href={link} onClose={() => setLink(null)} onWrite={(to) => { setLink(null); setWrite({ ...empty(), to }); }} />}
    {ask && <Ask onClose={() => setAsk(null)}>
      <b>{ask.text}</b>
      <button className="danger" name="mail-yes" onClick={() => { const r = ask.run; setAsk(null); r(); }}>{ask.yes}</button>
      <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
    </Ask>}
  </>;
}

function Small({ name, onClose, onBack, children }: { name: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  return (
    <div className="backdrop top mlover">
      <div className="modal mlbox">
        <header>{onBack && <button className="round flat" name="mail-boxback" aria-label="Back" onClick={onBack}><Icon d={I.back} /></button>}<b className="grow">{name}</b><button className="round flat" name="mail-boxclose" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
const Ask = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="backdrop top mlask" onClick={(e) => { e.stopPropagation(); onClose(); }}><div className="modal confirm" onClick={(e) => e.stopPropagation()}>{children}</div></div>
);
/** Whether the password is kept, and that means: in the Vault. */
const Kept = ({ value, onKeep, vault }: { value: boolean; onKeep: (k: boolean) => void; vault: boolean }) => (<>
  <label className="check"><input type="checkbox" name="mail-keep" checked={value && vault} disabled={!vault} onChange={(e) => onKeep(e.target.checked)} /> Keep the password in the Vault</label>
  <p className="small muted" {...(vault ? {} : { 'data-mailnovault': '' })}>{vault ? 'It is then on all your devices, encrypted. The Vault asks for the check of your device, or for your master password on a computer, when you open the mailbox.' : 'There is no Vault on this device yet. Make one in Apps, Tools, Vault. Until then you type the password each time you open Mail.'}</p>
</>);

/** How well an entry of the Vault looks made for a mailbox: it names the address or its user. */
const fitFor = (address: string, user: string) => (i: { name: string; user: string; site: string }) => { const a = address.trim().toLowerCase(), u = user.trim().toLowerCase(), all = `${i.name} ${i.user} ${i.site}`.toLowerCase(); return (a && all.includes(a) ? 2 : 0) + (u && i.user.toLowerCase() === u ? 1 : 0); };
/** A password that is in the Vault already is picked there; `onPick` gets it with the id of its entry. */
function FromVault({ vault, address, user, onPick }: { vault: boolean; address: string; user: string; onPick: (secret: string, id: string, name: string) => void }) {
  const [err, setErr] = useState<string | null>(null);
  if (!vault) return null;
  const pick = async () => {
    setErr(null);
    try { const e = await vaultChoose('password', `To choose the password of ${address.trim() || 'the mailbox'}`, fitFor(address, user), { name: address.trim() && `Mail ${address.trim()}`, user: user.trim() || address.trim() }); if (e) onPick(e.secret, e.id, e.name); } catch (e) { setErr(words(e)); }
  };
  return <><button type="button" className="secondary" name="mail-pickvault" onClick={() => void pick()}>Choose from the Vault</button>{err && <p className="error small" role="alert">{err}</p>}</>;
}

// ---------- the password of a mailbox ----------
function Pass({ account, error, vault, onGo, onTokens, onClose }: { account: Account; error?: string; vault: boolean; /** The provider's sign-in is done (a mailbox with `oauth`). */ onTokens: (t: Tokens) => void; /** `keep`: it goes into the Vault once the mail server has taken it. */ onGo: (password: string, keep?: boolean, from?: string) => void; onClose: () => void }) {
  const from = useRef<{ id: string; secret: string } | null>(null);
  // A kept password that the mail server refused is not tried again: the person types the new one.
  const [typed, setTyped] = useState(!account.sealed || !!error || !!account.oauth), [password, setPassword] = useState(''), [keep, setKeep] = useState(true), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(error ?? null);
  const over = useRef(false);
  /** A password that is still kept on this device. With a Vault here it moves there, once the mail server has taken it. */
  const check = async () => {
    setBusy(true); setErr(null);
    try {
      const { safe } = await loadBook();
      if (!safe || !account.sealed) throw new Error('Nothing is kept here any more.');
      const p = await openPassword(await openSafe(safe), account, account.sealed);
      if (!over.current) onGo(p, vault);
    } catch (e) { if (!over.current) { setErr(e instanceof FaceCancelled ? 'It was not confirmed.' : e instanceof DOMException ? 'The password that is kept here does not open for this mailbox any more. Type it again.' : words(e)); setBusy(false); } }
  };
  // It tries at once; a browser that wants a press first, or a refusal, leaves the button.
  useEffect(() => { if (!typed) void check(); return () => { over.current = true; }; }, []);
  const go = () => { if (password) { setBusy(true); setErr(null); onGo(password, keep && vault, from.current?.secret === password ? from.current.id : undefined); } };
  const id = engine.config.microsoftClientId;
  // Straight from the press: the browser opens the provider's window only then.
  const provider = () => { if (!id) return; setBusy(true); setErr(null); signIn(id, account.user, [account.in.host, account.out.host]).then((t) => { if (!over.current) onTokens(t); }, (e) => { if (!over.current) { setErr(words(e)); setBusy(false); } }); };
  if (account.oauth) return (
    <Small name={account.address} onClose={onClose}>
      <div className="sxform" data-mailprovider>
        <p className="small muted">{MICROSOFT_NOTE}</p>
        {err && <p className="error small" role="alert">{err}</p>}
        {!id && <p className="error small" role="alert">This GateCape server has no sign-in at Microsoft set up.</p>}
        <button name="mail-provider" disabled={busy || !id} onClick={provider}>{busy ? 'Waiting for Microsoft…' : 'Sign in with Microsoft'}</button>
      </div>
    </Small>
  );
  return (
    <Small name={account.address} onClose={onClose}>
      {!typed ? <div className="sxform" data-mailcheck>
        <p className="small muted">The password of this mailbox is kept on this device and opens with {faceName()}.{vault && ' After that it moves to your Vault, which asks for the check of your device, or for your master password on a computer.'}</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="mail-check" disabled={busy} onClick={() => void check()}>{busy ? 'One moment…' : `Use ${faceName()}`}</button>
        <button className="secondary" name="mail-type" onClick={() => { setTyped(true); setErr(null); setBusy(false); }}>Type the password</button>
      </div> : <form className="sxform" data-mailpass onSubmit={(e) => { e.preventDefault(); go(); }}>
        {err && <p className="error small" role="alert">{err}</p>}
        {known(account.address)?.note && <p className="small muted">{known(account.address)!.note}</p>}
        <HowTo app={known(account.address)?.app} />
        <label>Password of {account.user}<input name="mail-password" type="password" autoComplete="off" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <FromVault vault={vault} address={account.address} user={account.user} onPick={(p, id) => { setPassword(p); from.current = { id, secret: p }; }} />
        <Kept value={keep} onKeep={setKeep} vault={vault} />
        <button name="mail-go" disabled={busy || !password}>{busy ? 'One moment…' : 'Open the mailbox'}</button>
      </form>}
    </Small>
  );
}

// ---------- a mailbox: new, or its settings ----------
function Setup({ no, account, book, vault, save, onSaved, onDelete, onClose }: { /** Why Mail cannot work for this account, said before anything is typed. */ no: string | null; account: Account | null; book: Book; vault: boolean; save: (f: (b: Book) => void) => Promise<void>; onSaved: (a: Account, password: string, /** Said when the password could not be kept as chosen. */ unkept?: string, /** The provider's sign-in, for a mailbox that has no password here. */ tokens?: Tokens) => void; onDelete: (a: Account) => void; onClose: () => void }) {
  const [address, setAddress] = useState(account?.address ?? ''), [name, setName] = useState(account?.name ?? engine.me?.name ?? ''), [password, setPassword] = useState('');
  const picked = useRef<{ id: string; secret: string } | null>(null);
  const [kind, setKind] = useState<Account['kind']>(account?.kind ?? 'imap'), [user, setUser] = useState(account?.user ?? '');
  const [inn, setInn] = useState<Server>(account?.in ?? { host: '', port: 993, security: 'tls' }), [out, setOut] = useState<Server>(account?.out ?? { host: '', port: 465, security: 'tls' });
  const [keep, setKeep] = useState(true), [details, setDetails] = useState(!!account), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const k = known(address), msId = engine.config.microsoftClientId;
  /** How it signs in: as chosen, else as the address tells. At Microsoft only where this server has that sign-in. */
  const [chosen, setChosen] = useState<'password' | 'microsoft' | null>(account ? (account.oauth ?? 'password') : null);
  const via = !msId ? 'password' : atMicrosoft(inn.host) ? 'microsoft' : chosen ?? k?.oauth ?? 'password', stop = via === 'password' ? k?.no : undefined;
  /** What was chosen first, for a new mailbox: a domain of its own does not tell whose servers it is on. Null: nothing yet. */
  const [where, setWhere] = useState<'microsoft' | 'google' | 'other' | null>(account ? 'other' : null);
  const tips = where === 'google' ? GMAIL : k;
  const microsoft = () => { setChosen('microsoft'); setInn(MICROSOFT_365.in); setOut(MICROSOFT_365.out); setKind('imap'); setPassword(''); setErr(null); };
  const start = (at: typeof where) => {
    setWhere(at); setErr(null); setPassword(''); setDetails(false); setChosen(null); setKind('imap'); setUser('');
    if (at === 'microsoft') microsoft(); else if (at === 'google') { setInn(GMAIL.in); setOut(GMAIL.out); } else { setInn({ host: '', port: 993, security: 'tls' }); setOut({ host: '', port: 465, security: 'tls' }); }
  };
  /** Back to a password: Microsoft's servers would take none. */
  const byPassword = () => { setChosen('password'); if (atMicrosoft(inn.host)) { const g = guess(address.trim(), 'imap'); setInn(g.in); setOut(g.out); setKind('imap'); } setErr(null); };
  /** The server that was filled in for an address: with another address it gives way, one that the person wrote stays. */
  const filled = useRef('');
  /** Fills in the servers for an address, as long as the person has not written their own. */
  const fill = (a: string, as: Account['kind']) => {
    if (!isAddress(a)) return;
    const p = known(a) ?? guess(a, as);
    const at = as === 'pop3' && known(a) ? guess(a, 'pop3').in : p.in;
    filled.current = at.host; setInn(at); setOut(p.out); setUser(a);
    if (!known(a)) setDetails(true);
  };
  const go = async () => {
    const a: Account = { id: account?.id ?? newId(), name: name.trim(), address: address.trim(), user: user.trim() || address.trim(), kind, in: { ...inn, host: inn.host.trim().toLowerCase() }, out: { ...out, host: out.host.trim().toLowerCase() } };
    if (!isAddress(a.address)) return setErr('This is not a mail address.');
    if (!a.in.host || !a.out.host) { setDetails(true); return setErr('Write the names of the two mail servers.'); }
    if (!account && book.accounts.some((x) => x.address.toLowerCase() === a.address.toLowerCase())) return setErr('This mailbox is here already.');
    if (via === 'microsoft') {
      // The provider's window comes first, straight from the press. Its user is the address itself.
      a.oauth = 'microsoft'; a.user = a.address; a.kind = 'imap';
      // A mailbox of Outlook itself sends through another server than one of Microsoft 365.
      if (known(a.address)?.oauth && a.out.host === MICROSOFT_365.out.host) a.out = known(a.address)!.out;
      setErr(null); setBusy('Waiting for Microsoft…');
      try {
        const t = await signIn(msId!, a.address, [a.in.host, a.out.host]);
        setBusy('Signing in…');
        await Box.test(a, { bearer: t.access });
        await save((b) => { const i = b.accounts.findIndex((x) => x.id === a.id); if (i >= 0) b.accounts[i] = a; else b.accounts.push(a); });
        onSaved(a, '', undefined, t);
      } catch (e) { if (e instanceof LineError && e.kind !== 'certificate') setDetails(true); setErr(words(e)); setBusy(null); }
      return;
    }
    if (!password) return setErr('Type the password of the mailbox.');
    setErr(null);
    try {
      setBusy('Signing in…');
      await Box.test(a, password);
      // A Vault that stays shut does not stand in the way of the mailbox.
      let unkept: string | undefined;
      if (keep && vault) { try { [a.vault] = await vaultKeep([{ ...entryFor(a, password), from: picked.current?.secret === password ? picked.current.id : undefined }], `To keep the password of ${a.address}`); } catch (e) { unkept = `The mailbox works, but its password was not put into the Vault: ${words(e)} You type it when you open Mail, and can keep it then.`; } }
      await save((b) => { const i = b.accounts.findIndex((x) => x.id === a.id); if (i >= 0) b.accounts[i] = a; else b.accounts.push(a); });
      onSaved(a, password, unkept);
    } catch (e) {
      if (e instanceof LineError && e.kind !== 'certificate') setDetails(true);
      const lost = !account && where === 'other' && !k && e instanceof LineError && e.kind !== 'certificate';
      setErr(`${words(e)}${lost ? ' If this mailbox is at Microsoft or Google, go back and choose that.' : ''}`); setBusy(null);
    }
  };
  const server = (what: 'in' | 'out', s: Server, set: (s: Server) => void) => (
    <div className="mlserver">
      <label>{what === 'in' ? (kind === 'imap' ? 'IMAP server' : 'POP3 server') : 'Server for sending (SMTP)'}<input name={`mail-${what}host`} value={s.host} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => set({ ...s, host: e.target.value })} /></label>
      <label>Port<input name={`mail-${what}port`} inputMode="numeric" value={s.port || ''} onChange={(e) => set({ ...s, port: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) })} /></label>
      <label>Encryption<select name={`mail-${what}security`} value={s.security} onChange={(e) => { const security = e.target.value as Security; set({ ...s, security, port: usualPort(what === 'in' ? kind : 'out', security) }); }}>
        <option value="tls">TLS</option><option value="starttls">STARTTLS</option>
      </select></label>
    </div>
  );
  return (
    <Small name={account ? 'Settings of the mailbox' : 'Add a mailbox'} onClose={onClose} onBack={!account && where && !busy ? () => start(null) : undefined}>
      {!where ? <div className="mlkinds" data-mailkinds>
        {no && <p className="error small" role="alert" data-mailnomay>{no}</p>}
        {([['microsoft', 'Microsoft', 'Outlook, Hotmail, Microsoft 365, also with your own domain'], ['google', 'Google', 'Gmail, Google Workspace'], ['other', 'Other', 'iCloud, Yahoo, GMX, or any mail server']] as const).filter(([id]) => id !== 'microsoft' || msId).map(([id, title, about]) =>
          <button key={id} type="button" className="rowbtn" name={`mail-at-${id}`} onClick={() => start(id)}><Icon d={M.mail} size={20} /><span className="grow"><span className="rowtitle">{title}</span><span className="small muted">{about}</span></span><Icon d={I.chevron} size={16} /></button>)}
        <p className="small muted">Your password and letters go encrypted from this device to your mail server; GateCape passes them on and cannot read them.</p>
      </div> :
      <form className="sxform" data-mailsetup onSubmit={(e) => { e.preventDefault(); if (!no) void go(); }}>
        {no && <p className="error small" role="alert" data-mailnomay>{no}</p>}
        <label>Mail address<input name="mail-address" type="email" autoComplete="off" autoCapitalize="off" value={address} disabled={!!account} onChange={(e) => setAddress(e.target.value)} autoFocus={!account} onBlur={() => { if (where === 'other' && !account && (!inn.host || inn.host === filled.current)) fill(address.trim(), kind); }} /></label>
        {stop && <p className="error small" role="alert" data-mailno>{stop}</p>}
        {via === 'microsoft' && <p className="small" data-mailhint>{MICROSOFT_NOTE}</p>}
        {tips?.note && !tips.no && <p className="small" data-mailhint>{tips.note}</p>}
        {!tips?.no && <HowTo app={tips?.app} />}
        {via === 'password' && <label>Password<input name="mail-password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={account ? 'Type it to check the settings' : ''} /></label>}
        {via === 'password' && <FromVault vault={vault} address={address} user={user || address} onPick={(p, id) => { setPassword(p); picked.current = { id, secret: p }; }} />}
        {(details || via === 'password') && <label>Your name, as others see it<input name="mail-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>}
        {via === 'password' && <Kept value={keep} onKeep={setKeep} vault={vault} />}
        {!details ? <button type="button" className="link small" name="mail-details" onClick={() => { setDetails(true); if (!inn.host) fill(address.trim(), kind); }}>{where === 'other' ? 'Servers and ports' : 'More'}</button> : <>
          {msId && <label>Sign-in<select name="mail-via" value={via} onChange={(e) => { if (e.target.value === 'password') byPassword(); else if (k?.oauth) setChosen('microsoft'); else microsoft(); }}>
            <option value="password">With a password</option><option value="microsoft">At Microsoft (Outlook, Hotmail, Microsoft 365)</option>
          </select></label>}
          <label>Kind of mailbox<select name="mail-kind" value={kind} onChange={(e) => { const as = e.target.value as Account['kind']; setKind(as); setInn((s) => ({ ...s, port: usualPort(as, s.security), host: s.host.replace(/^(imap|pop3?)\./, as === 'imap' ? 'imap.' : 'pop.') })); }}>
            <option value="imap">IMAP: folders, the same on all devices</option><option value="pop3">POP3: one box of letters</option>
          </select></label>
          {server('in', inn, setInn)}
          {server('out', out, setOut)}
          <label>User name<input name="mail-user" value={user} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={address} onChange={(e) => setUser(e.target.value)} /></label>
        </>}
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="mail-save" disabled={!!busy || !!stop || !!no}>{busy ?? (via === 'microsoft' ? 'Sign in with Microsoft' : account ? 'Check and save' : 'Sign in')}</button>
        {account && <button type="button" className="secondary sxdel" name="mail-remove" onClick={() => onDelete(account)}>Remove this mailbox</button>}
      </form>}
    </Small>
  );
}

/** The way to an app password: a link to the provider's own page, which opens beside GateCape, and the steps there. */
function HowTo({ app }: { app?: AppPassword }) {
  if (!app) return null;
  return (
    <div className="small mlhow" data-mailhow>
      <a href={app.url} target="_blank" rel="noopener noreferrer">{app.at}</a>
      <ol>{app.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>
      {app.refused && <p className="muted">{app.refused}</p>}
    </div>
  );
}

// ---------- a letter ----------
const DISK_SIGN = <><rect x="3" y="13" width="18" height="6.500" rx="2" /><path d="M5.500 13 7.300 5.800A1.800 1.800 0 0 1 9 4.500h6a1.800 1.800 0 0 1 1.700 1.300L18.500 13M7 16.300h.01M10 16.300h.01" /></>;
function Reading({ disk, head, letter, folders, pop, onAnswer, onDelete, onFlag, onUnread, onMove, onLink }: { disk: DiskDoor; head: Head; letter: Letter; folders: Folder[]; pop: boolean; onAnswer: (k: 'reply' | 'all' | 'forward') => void; onDelete: () => void; onFlag: () => void; onUnread: () => void; onMove: (to: string) => void; onLink: (href: string) => void }) {
  /** The pictures from other sites, for this letter and until it is closed: asked for by the person, never by itself. */
  const [looks, setLooks] = useState<{ got?: Map<string, string>; why?: string; busy?: true }>({}), loading = useRef<AbortController | null>(null);
  const page = useMemo(() => (letter.html ? clean(letter.html, letter.files, looks.got) : null), [letter, looks.got]);
  useEffect(() => { setLooks({}); return () => { loading.current?.abort(); loading.current = null; }; }, [letter]);
  const load = async () => {
    if (!page || loading.current) return;
    const stop = loading.current = new AbortController();
    setLooks((l) => ({ ...l, busy: true }));
    const r = await import('../lib/mail/pictures').then((m) => m.fetchPictures(page.far, stop.signal)).catch((e: Error) => ({ got: new Map<string, string>(), why: e.message }));
    if (stop.signal.aborted) return;
    loading.current = null;
    setLooks((l) => ({ got: new Map([...(l.got ?? []), ...r.got]), ...(r.why ? { why: r.why } : {}) }));
  };
  const frame = useRef<HTMLIFrameElement>(null);
  const [risky, setRisky] = useState<{ i: number; to: (i: number) => void } | null>(null);
  /** The browser did not draw the letter in its frame (not seen so far, and not tried in every browser): then its text. */
  const [bare, setBare] = useState(false);
  const files = letter.files.filter((f) => !f.inside || !page || bare);
  // A letter often carries its invitation twice, as a part of the letter and as a file: one button.
  const invite = letter.files.find(isCalendar), [calendar, setCalendar] = useState(false);
  const drawn = () => { const b = frame.current?.contentDocument?.body; return !!b && b.childNodes.length > 0; };
  useEffect(() => {
    setBare(false);
    if (!page) return;
    const t = setTimeout(() => { if (!drawn()) setBare(true); }, 2500);
    return () => clearTimeout(t);
  }, [page]);
  const keep = (i: number) => { const f = files[i]; setRisky(null); void keepFile(new Blob([f.data], { type: 'application/octet-stream' }), nameIn(f)); };
  /** A file of a kind that can run is kept, on the device or on the Disk, only after a word: here the person knows who sent it. */
  const careful = (i: number, to: (i: number) => void) => (isRisky(files[i]) ? setRisky({ i, to }) : to(i));
  const [onDisk, setOnDisk] = useState<string | null>(null);
  /** What kind of file it is, is the sender's word: only pictures keep it, so that the Disk later hands out nothing that a browser would open as a page. */
  const toDisk = async (i: number) => { const f = files[i]; setRisky(null); setOnDisk(null); const at = await disk.save(nameIn(f), () => new Blob([f.data], { type: /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(f.type) ? f.type : 'application/octet-stream' })); if (at) setOnDisk(at); };
  const many = letter.to.length + letter.cc.length > 1;
  return (
    <article className="mlletter" data-letter={head.id}>
      <h3 className="mlsubject">{letter.subject || '(no subject)'}</h3>
      <div className="mlfrom">
        <b>{letter.from ? letter.from.name || letter.from.address : '(nobody)'}</b>
        {letter.from?.name && <span className="small muted mladdr">{letter.from.address}</span>}
        <span className="small muted">{dateTime(letter.date || head.date)}</span>
      </div>
      <p className="small muted mlto">To: {letter.to.map(person).join(', ') || '(not named)'}{letter.cc.length > 0 && <>, copy to: {letter.cc.map(person).join(', ')}</>}</p>
      <div className="mlacts">
        <button className="secondary" name="mail-reply" onClick={() => onAnswer('reply')}><Icon d={I.reply} size={17} /> Reply</button>
        {many && <button className="secondary" name="mail-replyall" onClick={() => onAnswer('all')}>Reply to all</button>}
        <button className="secondary" name="mail-forward" onClick={() => onAnswer('forward')}><Icon d={I.forward} size={17} /> Forward</button>
        <button className="secondary" name="mail-delete" onClick={onDelete}><Icon d={I.trash} size={17} /> Delete</button>
        <button className="secondary" name="mail-unread" onClick={onUnread}>Unread</button>
        {!pop && <button className={`secondary${head.flagged ? ' mlstar' : ''}`} name="mail-flag" aria-pressed={head.flagged} aria-label="Star" title="Star" onClick={onFlag}><Icon d={M.star} size={17} /></button>}
        {folders.length > 0 && <select name="mail-move" aria-label="Move to a folder" value="" onChange={(e) => { if (e.target.value) onMove(e.target.value); }}>
          <option value="">Move to…</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>}
      </div>
      {page && !bare && (looks.got ? page.far.length > 0 : page.blocked > 0) && <p className="small muted mlblocked" role="status" data-blocked={page.blocked}>
        {looks.got ? `${page.far.length === 1 ? 'A picture' : `${page.far.length} pictures`} could not be loaded.${looks.why ? ` ${looks.why}` : ''}` : <>{page.blocked === 1 ? 'A picture' : `${page.blocked} pictures`} from other sites {page.blocked === 1 ? 'was' : 'were'} not loaded: fetching one tells the sender that you opened the letter, though not from where.{engine.config.pictures && ' GateCape fetches them for you, and the sender can see that.'}</>}
        {page.far.length > 0 && engine.config.pictures && <>{' '}<button className="link" name="mail-pictures" disabled={looks.busy} onClick={() => void load()}>{looks.busy ? 'Loading\u2026' : looks.got ? 'Try again' : page.far.length === 1 ? 'Load the picture' : 'Load pictures'}</button></>}
      </p>}
      {page && bare && <p className="small muted" data-mailbare>This browser did not show the letter as its sender made it. Here is its text.</p>}
      {page && bare ? <Text text={letter.text.trim() ? letter.text : plainOf(letter.html)} onLink={onLink} /> : page
        ? <LetterFrame page={framed(page.html)} frame={frame} onLink={onLink} />
        : <Text text={letter.text} onLink={onLink} />}
      {files.length > 0 && <div className="mlfiles">
        {files.map((f, i) => <span key={i} className="mlfileof"><button className="secondary mlfile" name="mail-file" title="Save this file" onClick={() => careful(i, keep)}><Icon d={I.file} size={18} /><span className="mlline">{nameIn(f)}</span><span className="small muted">{size(f.data.length)}</span></button><button className="round flat" name="mail-file-disk" aria-label={`Save ${nameIn(f)} to the Disk`} title="Save to the Disk" onClick={() => careful(i, (n) => void toDisk(n))}><Icon d={DISK_SIGN} size={18} /></button></span>)}
      </div>}
      {onDisk && <p className="small muted" role="status" data-mailondisk>Saved on the Disk: {onDisk}</p>}
      {invite && <div className="mlfiles"><button className="secondary mlfile" name="mail-ics" title="See what this invitation holds and add it to your calendar" onClick={() => setCalendar(true)}><Icon d={I.clock} size={18} /><span className="mlline">Add to Calendar</span></button></div>}
      {calendar && invite && <Suspense fallback={null}><CalendarFile name={/\.(ics|ical)$/i.test(invite.name) ? invite.name : letter.subject} file={async () => new Blob([invite.data])} onClose={() => setCalendar(false)} /></Suspense>}
      {risky !== null && <Ask onClose={() => setRisky(null)}>
        <b>Save "{nameIn(files[risky.i])}"?</b>
        <p className="small muted">A file of this kind can run a program or open a page when you open it. Save it only if you know the sender and expected it.</p>
        <button className="danger" name="mail-fileyes" onClick={() => risky.to(risky.i)}>Save it</button>
        <button className="secondary" onClick={() => setRisky(null)}>Cancel</button>
      </Ask>}
    </article>
  );
}
/** A letter of plain text; web addresses in it become links that ask first. */
function Text({ text, onLink }: { text: string; onLink: (href: string) => void }) {
  const parts = text.split(/(https?:\/\/[^\s<>"')\]]+)/g);
  const zoom = useTextZoom();
  return <pre className="mltext" ref={zoom.ref} style={{ fontSize: zoom.size }}>{parts.map((p, i) => (i % 2 ? <button key={i} className="link" onClick={() => onLink(p)}>{p}</button> : p))}</pre>;
}
/** Where a link leads is said before it is opened: what a letter shows as its text proves nothing. */
function LinkAsk({ href, onClose, onWrite }: { href: string; onClose: () => void; onWrite: (to: string) => void }) {
  const p = linkParts(href);
  return (
    <Ask onClose={onClose}>
      {!p ? <b>This link leads nowhere.</b> : p.mail !== undefined ? <><b>Write to {p.mail}?</b><button name="mail-linkyes" onClick={() => onWrite(p.mail!)}>Write a letter</button></> : <>
        <b>Open this link?</b>
        <p className="mllink" data-linkhost={p.host}>It leads to <b>{p.host}</b><span className="small muted">{p.rest.length > 1 ? (p.rest.length > 160 ? `${p.rest.slice(0, 160)}…` : p.rest) : ''}</span></p>
        <p className="small muted">Check that this is the site you expect. Letters that ask for a password or for money often lead to a copy of a real site.</p>
        <button name="mail-linkyes" onClick={() => { window.open(href, '_blank', 'noopener,noreferrer'); onClose(); }}>Open {p.host}</button>
      </>}
      <button className="secondary" onClick={onClose}>Cancel</button>
    </Ask>
  );
}

// ---------- writing a letter ----------
function Write({ disk, first, from, onSend, onClose }: { disk: DiskDoor; first: Writing; from: Account; onSend: (w: Writing) => Promise<string | null>; onClose: () => void }) {
  const [w, setW] = useState(first), [copies, setCopies] = useState(!!first.cc || !!first.bcc), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [leave, setLeave] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null), pick = useRef<HTMLInputElement>(null);
  // An answer starts above what it quotes.
  useEffect(() => { const t = text.current; if (t && first.text) { t.setSelectionRange(0, 0); t.scrollTop = 0; if (first.to) t.focus(); } }, []);
  const set = (p: Partial<Writing>) => setW((x) => ({ ...x, ...p }));
  const wR = useRef(w); wR.current = w;
  const changed = w.to !== first.to || w.subject !== first.subject || w.text !== first.text || w.files.length !== first.files.length;
  const fromDisk = async () => {
    const got = await disk.open({ many: 20, maxBytes: FILES_MAX });
    if (got.files.length) join(got.files.map((f) => ({ name: f.name, type: f.type, data: f.bytes })));
  };
  const add = async (list: FileList | null) => {
    const more: Writing['files'] = [];
    for (const f of [...(list ?? [])]) more.push({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) });
    join(more);
  };
  const join = (more: Writing['files']) => {
    const files = [...wR.current.files, ...more];
    if (files.reduce((n, f) => n + f.data.length, 0) > FILES_MAX) return setErr(`The files of one letter can be ${FILES_MAX / 1048576} MB together. For more, send a link, for example from Share\u2011IT.`);
    setErr(null); set({ files });
  };
  const send = async () => {
    setBusy(true); setErr(null);
    const no = await onSend(w);
    if (no) { setErr(no); setBusy(false); } else onClose();
  };
  return (
    <div className="backdrop top mlover">
      <div className="modal mlwrite" data-mailwrite>
        <header><b className="grow">New letter</b><button className="round flat" name="mail-writeclose" aria-label="Close" onClick={() => (changed && !busy ? setLeave(true) : onClose())}><Icon d={I.close} /></button></header>
        <form className="body" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <p className="small muted mlline">From {from.name ? `${from.name} <${from.address}>` : from.address}</p>
          {w.note && <p className="small mlaway" role="note" data-mailaway>{w.note}</p>}
          <label className="mlfield"><span>To</span><input name="mail-to" type="text" inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoFocus={!first.to} value={w.to} onChange={(e) => set({ to: e.target.value })} />{!copies && <button type="button" className="link small" name="mail-copies" onClick={() => setCopies(true)}>Copy</button>}</label>
          {copies && <>
            <label className="mlfield"><span>Copy</span><input name="mail-cc" type="text" inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={w.cc} onChange={(e) => set({ cc: e.target.value })} /></label>
            <label className="mlfield"><span>Hidden copy</span><input name="mail-bcc" type="text" inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={w.bcc} onChange={(e) => set({ bcc: e.target.value })} /></label>
          </>}
          <label className="mlfield"><span>Subject</span><input name="mail-subject" type="text" maxLength={400} value={w.subject} onChange={(e) => set({ subject: e.target.value })} /></label>
          <textarea ref={text} name="mail-text" className="mlpaper" aria-label="The letter" value={w.text} onChange={(e) => set({ text: e.target.value })} />
          {w.files.length > 0 && <div className="mlfiles">{w.files.map((f, i) => <span key={i} className="mlfile" data-mailattached><Icon d={I.file} size={18} /><span className="mlline">{f.name}</span><span className="small muted">{size(f.data.length)}</span><button type="button" className="round flat" aria-label={`Take out ${f.name}`} onClick={() => set({ files: w.files.filter((_x, j) => j !== i) })}><Icon d={I.close} size={14} /></button></span>)}</div>}
          {err && <p className="error small" role="alert">{err}</p>}
          <div className="mlsend">
            <input ref={pick} type="file" name="mail-files" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
            <button type="button" className="secondary" name="mail-attach" disabled={busy} onClick={() => pick.current?.click()}><Icon d={I.attach} size={18} /> File</button>
            <button type="button" className="secondary" name="mail-attach-disk" disabled={busy} onClick={() => void fromDisk()}>From the Disk</button>
            <button name="mail-send" disabled={busy}><Icon d={I.send} size={18} /> {busy ? 'Sending…' : 'Send'}</button>
          </div>
        </form>
      </div>
      {leave && <Ask onClose={() => setLeave(false)}>
        <b>Throw this letter away?</b>
        <p className="small muted">It is not kept as a draft.</p>
        <button className="danger" name="mail-leave" onClick={onClose}>Throw away</button>
        <button className="secondary" onClick={() => setLeave(false)}>Go on writing</button>
      </Ask>}
      {disk.window}
    </div>
  );
}
