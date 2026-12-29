// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { b64 } from '../lib/bytes';
import { pickFiles, saveFile, type Taken } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { AGENTS_MAX, COLOURS, FILES_MAX, FILE_BYTES, KEYS_MAX, PRESETS, PROVIDERS, ROOMS_MAX, SAY_MAX, TEMPLATES_MAX, TOKENS, TOPICS_MAX, newId, siteOf, tidy, topicFull, topicName, type Agent, type KeyRef, type Msg, type Provider, type Room, type Topic, type TopicInfo } from '../lib/multiai/model';
import { ACCEPT, FITS, readShared } from '../lib/multiai/files';
import { NEEDS, httpFor } from '../lib/multiai/net';
import { question } from '../lib/multiai/prompts';
import { flow, humanSays, pass, type Host, type Why } from '../lib/multiai/room';
import { change, deleteTopic, dropPdf, keepPdf, listTopics, loadTopic, meOf, pdfBytes, read, saveTopic, sweepPdfs, type Kept } from '../lib/multiai/store';
import { complete, models, VendorError, type Model } from '../lib/multiai/vendors';
import { dateTime } from '../lib/time';
import { onToolsArrived } from '../lib/tools/changed';
import { onDocArrived } from '../lib/tools/docs';
import { VaultClosed, vaultExists, vaultReadAll, vaultRemoveIf, vaultSave } from '../lib/vault/apps';
import { Full } from './Full';
import { I, Icon } from './icons';
import { AgentForm, Face, KeyForm, MeForm, RoomForm, pickFace } from './MultiAiForms';
import { MultiAiText } from './MultiAiText';
import { useDisk } from './useDisk';
import './multiai.css';

/**
 * MultiAI, a tool in Apps: several AIs of different companies in one chat, who answer the person and each other. The
 * talk is led here on the device (lib/multiai/room.ts); each question goes to the company of the AI that speaks, with
 * the person's own key. The keys lie in the Vault, are read from there by a press that asks something, are held in this
 * window only, and are forgotten when it closes, when GateCape locks, or after five minutes with nobody at it. A free
 * talk that runs counts as somebody at it, and ends by itself.
 */
const IDLE_MS = 5 * 60_000;
const S = {
  stop: <rect x="6.500" y="6.500" width="11" height="11" rx="2" />,
  key: <><circle cx="8" cy="14.500" r="4" /><path d="m11 11.500 8.500-8.500M16 6.500l2.500 2.500M18.500 4l2 2" /></>,
  ai: <><rect x="4.500" y="7.500" width="15" height="11.500" rx="3.500" /><path d="M12 7.500V4M9 12.500v1.500M15 12.500v1.500M2.500 12v3M21.500 12v3" /></>,
  again: <path d="M20 11a8 8 0 1 0-2.300 6.500M20 4.500V11h-6.500" />,
};
type View = { v: 'home' } | { v: 'room'; id: string } | { v: 'topic' } | { v: 'roomedit'; id: string | null } | { v: 'ais' } | { v: 'ai'; id: string | null; back: View } | { v: 'keys' } | { v: 'key'; first?: Provider; back: View } | { v: 'me' };
interface Running { topic: Topic; ctl: AbortController; mode: 'step' | 'flow' }
interface Ask { title: string; text: string; yes: string; go: () => void }
const sizeText = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);
const names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);

export default function MultiAi({ onClose, guest = false }: { onClose: () => void; guest?: boolean }) {
  const [kept, setKept] = useState<Kept | null>(null), [topics, setTopics] = useState<TopicInfo[]>([]), [vault, setVault] = useState(true);
  const [view, setView] = useState<View>({ v: 'home' }), [topic, setTopic] = useState<Topic | null>(null), [, draw] = useState(0);
  const [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false), [asking, setAsking] = useState<Ask | null>(null), [more, setMore] = useState(false);
  const [lists, setLists] = useState<Record<string, Model[]>>({}), [typing, setTyping] = useState<{ topic: string; a: Agent; text: string } | null>(null);
  const [text, setText] = useState(''), [free, setFree] = useState(false), [to, setTo] = useState('all'), [renaming, setRenaming] = useState<string | null>(null);
  /** The keys, by the id of their name here, each with the one service it is for: in no state that is drawn, and in nothing that is kept. */
  const held = useRef(new Map<string, { secret: string; site: string }>()), used = useRef(Date.now()), run = useRef<Running | null>(null), here = useRef(true), now = useRef<Kept | null>(null), shown = useRef<Topic | null>(null);
  const disk = useDisk(guest), box = useRef<HTMLDivElement>(null), follow = useRef(true);
  now.current = kept; shown.current = topic;

  const forget = useCallback(() => { held.current.clear(); run.current?.ctl.abort(); }, []);
  /** Looks first whether the time was over, and only then begins it anew: a touch does not bring back what ran out. */
  const touch = () => { if (!run.current && Date.now() - used.current > IDLE_MS) held.current.clear(); used.current = Date.now(); };
  const load = useCallback(async () => {
    try { const [k, t] = await Promise.all([read(), listTopics()]); if (here.current) { setKept(k); setTopics(t); } } catch { if (here.current) setErr('What MultiAI keeps on this device could not be read.'); }
  }, []);
  useEffect(() => {
    here.current = true;
    if (guest) void import('../lib/multiai/example').then((m) => { if (!here.current) return; const x = m.example(); setKept(x.kept); setTopics([{ id: x.topic.id, name: x.topic.name, at: x.topic.at, room: x.topic.room, n: x.topic.msgs.length }]); setTopic(x.topic); setView({ v: 'topic' }); });
    else { void load(); void sweepPdfs().catch(() => {}); vaultExists().then((x) => { if (here.current) setVault(x); }, () => {}); }
    const offs = guest ? [] : [
      onToolsArrived(() => void load()),
      onDocArrived((k, id, gone) => {
        if (k !== 'multiai.topic' || shown.current?.id !== id || run.current?.topic.id === id) return;
        if (gone) { setTopic(null); setView({ v: 'home' }); } else void loadTopic(id).then((t) => { if (t && here.current && shown.current?.id === id && run.current?.topic.id !== id) setTopic(t); });
      }),
      onLock(() => { if (isLocked()) forget(); }),
    ];
    const tick = setInterval(() => { if (!run.current && held.current.size && Date.now() - used.current > IDLE_MS) held.current.clear(); }, 5000);
    return () => { here.current = false; clearInterval(tick); for (const f of offs) f(); forget(); if (!guest) leave(shown.current); };
  }, [guest, load, forget]);

  const need = () => { void needAccount(NEEDS); };
  const alter = async (f: (k: Kept) => void): Promise<boolean> => {
    if (guest) { need(); return false; }
    try { const k = await change(f); now.current = k; if (here.current) setKept(k); return true; } catch { if (here.current) setErr('This could not be kept on the device.'); return false; }
  };
  /** A topic in which nothing was said is not kept, and so neither are its files. */
  const leave = (t: Topic | null) => { if (!guest && t && !t.msgs.length) for (const f of t.files) if (f.pdf) void dropPdf(f.id).catch(() => {}); };
  const go = (v: View) => { if (view.v === 'topic' && v.v !== 'topic' && shown.current && !shown.current.msgs.length) { leave(shown.current); setTopic(null); } setErr(null); setNote(null); setMore(false); setRenaming(null); setView(v); };
  const wrong = (e: unknown) => { if (here.current) setErr(e instanceof VaultClosed ? 'The Vault was not opened, so nothing was asked.' : (e as Error)?.message || 'This did not work.'); };
  const doing = async (f: () => Promise<void>) => { if (guest) return need(); if (busy) return; setBusy(true); setErr(null); try { await f(); } catch (e) { wrong(e); } finally { if (here.current) setBusy(false); } };

  // ---------------------------------------------------------------- keys
  const holds = (k: KeyRef) => held.current.get(k.id)?.site === siteOf(k);
  /** Brings the keys of these AIs from the Vault, behind one opening, where they are not held yet for their service. */
  const unlock = async (refs: KeyRef[]) => {
    touch();
    const lack = refs.filter((k) => !holds(k));
    if (!lack.length) return;
    const got = await vaultReadAll(lack.map((k) => k.vault), lack.length > 1 ? `To ask ${names([...new Set(lack.map((k) => k.label))])}` : `To ask ${lack[0].label}`);
    // Which entry belongs to a key can come from another device of mine: only an entry that was kept for this very service is sent to it.
    if (here.current && !isLocked()) lack.forEach((k, i) => { const e = got[i]; if (e && e.kind === 'key' && e.site === siteOf(k) && e.secret) held.current.set(k.id, { secret: e.secret, site: siteOf(k) }); });
    used.current = Date.now();
  };
  const refOf = (a: Agent) => now.current?.keys.find((k) => k.id === a.key && k.provider === a.provider);
  const secretOf = (k: KeyRef | undefined, name: string): string => {
    if (!k) throw new Error(`${name} has no key. Open it under AIs and choose one.`);
    // Asked at every turn: the address of a key can change by another device while a talk runs, and the held key stays with its own.
    const s = holds(k) ? held.current.get(k.id)!.secret : '';
    if (!s) throw new Error(`The key \u201c${k.label}\u201d is not in your Vault, or it was kept for another service. Set it again under Keys.`);
    return s;
  };
  const askModels = (id: string) => void doing(async () => {
    const k = now.current!.keys.find((x) => x.id === id); if (!k) return;
    await unlock([k]);
    const l = await models({ provider: k.provider, secret: secretOf(k, k.label), base: k.base }, httpFor(k.provider));
    if (!l.length) throw new Error('This key has no model that can talk.');
    if (here.current) setLists((x) => ({ ...x, [id]: l }));
  });
  const addKey = (d: { provider: Provider; label: string; base?: string; secret: string }, back: View) => void doing(async () => {
    // The company first, so that a key it refuses is not kept. One that cannot be asked for its models may still answer questions.
    let list: Model[] = [], said: string | null = null;
    try { list = await models(d, httpFor(d.provider)); } catch (e) { if (!(e instanceof VendorError) || e.status === 401) throw e; said = e.message; }
    const ref: KeyRef = { id: newId(), provider: d.provider, label: d.label, ...(d.base ? { base: d.base } : {}), vault: '' };
    ref.vault = await vaultSave({ kind: 'key', name: `MultiAI: ${d.label}`, user: '', site: siteOf(ref), secret: d.secret, note: 'Used by MultiAI in Apps, AI. Sent only to this service.' }, 'To keep this key');
    if (!here.current) return;
    if (!isLocked()) { held.current.set(ref.id, { secret: d.secret, site: siteOf(ref) }); used.current = Date.now(); }
    let made: string | null = null;
    await alter((k) => {
      if (k.keys.length >= KEYS_MAX) return;
      k.keys.push(ref);
      for (const a of k.agents) if (a.provider === d.provider && !k.keys.some((x) => x.id === a.key)) a.key = ref.id;
      if (!k.agents.some((a) => a.key === ref.id) && k.agents.length < AGENTS_MAX) { const a = fresh(k.agents, ref, list); made = a.name; k.agents.push(a); }
    });
    if (!here.current) return;
    if (list.length) setLists((x) => ({ ...x, [ref.id]: list }));
    go(back);
    setNote(`The key is in your Vault.${made ? ` \u201c${made}\u201d is ready to sit in a chat.` : ''}${said ? ` It could not be tried yet: ${said}` : ''}`);
  });
  const dropKey = (k: KeyRef) => setAsking({ title: `Delete the key \u201c${k.label}\u201d?`, text: 'It is deleted from your Vault, which asks you to open it, and on all your devices. To make it useless everywhere, delete it on the company\u2019s page too.', yes: 'Delete', go: () => void doing(async () => {
    const gone = await vaultRemoveIf(k.vault, 'To delete this key', (e) => e.kind === 'key' && e.site === siteOf(k));
    held.current.delete(k.id);
    await alter((x) => { x.keys = x.keys.filter((y) => y.id !== k.id); });
    if (here.current) setNote(gone ? 'The key is deleted.' : 'The key is no longer used here. Its entry was not in the Vault any more.');
  }) });

  // ---------------------------------------------------------------- the talk
  const seatedIn = (id: string): Agent[] => { const k = now.current, r = k?.rooms.find((x) => x.id === id); return (r?.seats ?? []).map((s) => k!.agents.find((a) => a.id === s)).filter((a): a is Agent => !!a); };
  const keep = async (t: Topic) => {
    await saveTopic(t);
    if (!here.current) return;
    if (shown.current?.id === t.id) draw((n) => n + 1);
    setTopics(await listTopics());
  };
  /** Runs a talk in a topic to its end. The window may show something else meanwhile; closing it ends the talk. */
  const talk = async (t: Topic, mode: 'step' | 'flow', f: (h: Host) => Promise<void>) => {
    const ctl = new AbortController(), mine: Running = { topic: t, ctl, mode };
    run.current = mine; t.mode = mode; draw((n) => n + 1);
    // The PDFs are read once for the whole talk: they go along with every turn.
    let pdfs: Promise<{ id: string; name: string; data: string }[]> | null = null, had = '', drawn = 0;
    const docs = () => {
      const key = t.files.map((x) => x.id).join();
      if (!pdfs || had !== key) { had = key; pdfs = (async () => { const out: { id: string; name: string; data: string }[] = []; let left = FILE_BYTES; for (const x of t.files) if (x.pdf) { const b = await pdfBytes(x.id).catch(() => undefined); if (b && b.length <= left) { left -= b.length; out.push({ id: x.id, name: x.name, data: b64(b) }); } } return out; })(); }
      return pdfs;
    };
    const h: Host = {
      stop: ctl.signal, topic: () => t, seated: () => seatedIn(t.room), room: () => now.current!.rooms.find((r) => r.id === t.room)!,
      add: async (m) => { t.msgs.push(m); await keep(t); if (topicFull(t) && !ctl.signal.aborted) { ctl.abort(); setErr('This topic is full. Begin a new one to go on.'); } },
      drop: async (id) => { t.msgs = t.msgs.filter((m) => m.id !== id); await keep(t); },
      sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      typing: (a, s) => { if (!here.current) return; const at = Date.now(); if (a && s && at - drawn < 120) return; drawn = at; setTyping(a ? { topic: t.id, a, text: s.slice(0, SAY_MAX) } : null); },
      ask: async (a, why, on) => {
        const k = refOf(a), secret = secretOf(k, a.name), r = now.current!.rooms.find((x) => x.id === t.room);
        if (!r) throw new Error('This chat was deleted.');
        const q = question(a, r, seatedIn(t.room), t, meOf(now.current!), why, PROVIDERS[a.provider].pdf ? await docs() : []);
        return complete({ provider: a.provider, secret, base: k!.base, model: a.model, temp: a.temp, max: a.max, search: a.search && PROVIDERS[a.provider].search }, q, httpFor(a.provider), on, ctl.signal);
      },
    };
    try { await f(h); } catch (e) { wrong(e); } finally { if (run.current === mine) run.current = null; used.current = Date.now(); if (here.current) { setTyping(null); draw((n) => n + 1); } }
  };
  /** Starts a talk. `first`: what the person says, put into the topic once the Vault is open. */
  const start = async (t: Topic, o: { mode: 'step' | 'flow'; who?: Agent[]; why?: Why; first?: string; instead?: string }) => {
    if (guest) return need();
    if (run.current || busy) return;
    const who = o.who ?? seatedIn(t.room);
    if (!now.current?.rooms.some((r) => r.id === t.room)) return setErr('This chat was deleted.');
    if (topicFull(t)) return setErr('This topic is full. Begin a new one to go on.');
    if (!t.msgs.length && !topics.some((x) => x.id === t.id) && topics.length >= TOPICS_MAX) return setErr(`There is room for ${TOPICS_MAX} topics. Delete an old one first.`);
    setErr(null); setBusy(true);
    try {
      const refs = who.map(refOf).filter((k): k is KeyRef => !!k);
      if (!who.length && !o.who) throw new Error('Nobody sits in this chat yet. Add an AI in its settings.');
      if (who.length && !refs.length) throw new Error(who.length > 1 ? 'None of these AIs has a key. Add one under Keys.' : `${who[0].name} has no key. Open it under AIs and choose one.`);
      await unlock([...new Set(refs)]);
      if (!here.current) return;
      if (o.first !== undefined) { if (!t.msgs.length) t.name = topicName(o.first); t.msgs.push(humanSays(meOf(now.current!).name, o.first)); await keep(t); setText(''); follow.current = true; }
    } catch (e) { wrong(e); return; } finally { if (here.current) setBusy(false); }
    if (who.length) void talk(t, o.mode, (h) => (o.mode === 'flow' ? flow(h) : pass(h, who, o.why, o.instead)));
  };
  const send = () => {
    const s = tidy(text).trim().slice(0, SAY_MAX); if (!s || !topic) return;
    if (guest) return need();
    const mine = run.current;
    if (mine) {
      if (mine.topic.id !== topic.id || mine.mode !== 'flow') return;
      mine.topic.msgs.push(humanSays(meOf(now.current!).name, s)); setText(''); follow.current = true;
      return void keep(mine.topic).catch(wrong);
    }
    const one = seatedIn(topic.room).find((a) => a.id === to);
    if (free) return void start(topic, { mode: 'flow', first: s });
    void start(topic, { mode: 'step', first: s, ...(to === 'none' ? { who: [] } : one ? { who: [one], why: 'direct' } : {}) });
  };
  const stop = () => run.current?.ctl.abort();

  // ---------------------------------------------------------------- topics and files
  const openTopic = async (id: string) => {
    if (guest) { go({ v: 'topic' }); return; }
    const t = run.current?.topic.id === id ? run.current.topic : await loadTopic(id).catch(() => null);
    if (!here.current) return;
    if (!t) return setErr('This topic could not be read.');
    follow.current = true; setText(''); setTo('all'); setFree(t.mode === 'flow'); setTopic(t); go({ v: 'topic' });
  };
  const newTopic = (room: string) => { if (guest) return need(); follow.current = true; setText(''); setTo('all'); setFree(false); setTopic({ id: newId(), name: 'New topic', at: 0, room, mode: 'step', msgs: [], files: [] }); go({ v: 'topic' }); };
  const removeTopic = (t: Pick<Topic, 'id' | 'name' | 'room'>) => setAsking({ title: `Delete \u201c${t.name}\u201d?`, text: 'The topic is deleted with its files on all your devices.', yes: 'Delete', go: () => void doing(async () => { if (run.current?.topic.id === t.id) return setErr('Stop the talk first.'); await deleteTopic(t.id); setTopics(await listTopics()); go({ v: 'room', id: t.room }); }) });
  const addFiles = (from: 'device' | 'disk') => {
    if (guest) return need();
    const t = topic; if (!t || run.current) return;
    const wait: Promise<Taken> = from === 'device' ? pickFiles({ accept: ACCEPT, multiple: true, maxBytes: FILE_BYTES }) : disk.open({ fits: FITS, maxBytes: FILE_BYTES, many: FILES_MAX });
    void doing(async () => {
      const { files, refused } = await wait;
      const say = refused.length ? [`${names(refused.slice(0, 3))} ${refused.length > 1 ? 'are' : 'is'} larger than 24 MB.`] : [];
      for (const p of files) {
        if (t.files.length >= FILES_MAX) { say.push(`A topic holds ${FILES_MAX} files.`); break; }
        const f = await readShared(p, t.files.reduce((n, x) => n + x.text.length, 0));
        if (f.pdf) await keepPdf(t.id, f.id, p.bytes);
        t.files = [...t.files, f];
      }
      if (t.msgs.length) await keep(t); else if (!here.current || shown.current !== t) return leave(t); else draw((n) => n + 1);
      if (say.length) setErr(say.join(' '));
    });
  };
  const dropFile = (id: string) => { const t = topic; if (guest) return need(); if (!t || run.current) return; void doing(async () => { t.files = t.files.filter((f) => f.id !== id); await dropPdf(id); if (t.msgs.length) await keep(t); else draw((n) => n + 1); }); };
  const give = (how: 'md' | 'json', where: 'device' | 'disk') => { const t = topic, r = kept?.rooms.find((x) => x.id === t?.room); if (guest) return need(); if (!t) return; setMore(false); void doing(async () => {
    const m = await import('../lib/multiai/export'), rr = r ?? { name: 'MultiAI', purpose: '' }, name = m.fileName(t, how), blob = () => new Blob([how === 'md' ? m.asMarkdown(t, rr) : m.asJson(t, rr)], { type: how === 'md' ? 'text/markdown' : 'application/json' });
    if (where === 'device') await saveFile(name, blob()); else { const at = await disk.save(name, blob); if (at && here.current) setNote(`Saved on the Disk as ${at}`); }
  }); };

  // The talk stays at its end while the person is there, and stays where they are when they read further up.
  useEffect(() => { const b = box.current; if (b && view.v === 'topic' && follow.current) b.scrollTop = b.scrollHeight; });

  const k = kept, room = view.v === 'room' ? k?.rooms.find((r) => r.id === view.id) : view.v === 'topic' ? k?.rooms.find((r) => r.id === topic?.room) : undefined;
  const seated = room ? seatedIn(room.id) : [], going = run.current, mine = !!going && going.topic.id === topic?.id;
  const back = () => {
    if (view.v === 'topic') return go(room ? { v: 'room', id: room.id } : { v: 'home' });
    if (view.v === 'roomedit') return go(view.id ? { v: 'room', id: view.id } : { v: 'home' });
    if (view.v === 'ai' || view.v === 'key') return go(view.back);
    go({ v: 'home' });
  };
  const title = view.v === 'topic' ? topic?.name ?? 'Topic' : view.v === 'room' ? room?.name ?? 'Chat' : view.v === 'roomedit' ? (view.id ? 'Settings of the chat' : 'New chat') : view.v === 'ais' ? 'AIs' : view.v === 'ai' ? (view.id ? 'AI' : 'New AI') : view.v === 'keys' ? 'Keys' : view.v === 'key' ? 'New key' : view.v === 'me' ? 'About you' : 'MultiAI';
  const firms = names([...new Set(seated.map((a) => (a.provider === 'custom' ? refOf(a)?.label ?? 'your own service' : PROVIDERS[a.provider].firm)))]);
  const saveRoom = (r: Room) => void alter((x) => { const i = x.rooms.findIndex((y) => y.id === r.id); if (i >= 0) x.rooms[i] = { ...r, v: x.rooms[i].v }; else if (x.rooms.length < ROOMS_MAX) x.rooms.push(r); }).then((ok) => { if (ok) go({ v: 'room', id: r.id }); });

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal multiai" role="dialog" aria-label="MultiAI" data-multiai={k ? view.v : 'wait'} data-running={going ? going.mode : undefined} onClick={(e) => e.stopPropagation()} onPointerDown={touch} onKeyDown={touch}>
        <header>
          {view.v !== 'home' && <button className="round flat" name="ma-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b className="grow">{title}</b>
          {view.v === 'room' && room && <button className="round flat" name="ma-roomset" aria-label="Settings of the chat" title="Settings of the chat" onClick={() => go({ v: 'roomedit', id: room.id })}><Icon d={I.settings} /></button>}
          {view.v === 'topic' && !!topic?.msgs.length && <button className="round flat" name="ma-more" aria-label="More" title="More" aria-expanded={more} onClick={() => setMore((m) => !m)}><Icon d={I.more} /></button>}
          <Full app="multiai" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {more && topic && <div className="mamenu" data-mamenu>
          <button name="ma-md" onClick={() => give('md', 'device')}>Save as text (Markdown)</button><button name="ma-json" onClick={() => give('json', 'device')}>Save as data (JSON)</button>
          {disk.on && <button name="ma-mddisk" onClick={() => give('md', 'disk')}>Save to the Disk</button>}
          <button name="ma-rename" onClick={() => { if (guest) return need(); setMore(false); setRenaming(topic.name); }}>Rename</button>
          <button name="ma-deltopic" className="danger" onClick={() => { if (guest) return need(); setMore(false); removeTopic(topic); }}>Delete</button>
        </div>}
        <div className="body" ref={box} onScroll={(e) => { const b = e.currentTarget; follow.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60; }}>
          {note && <p className="manote small" role="status">{note}</p>}
          {err && view.v !== 'topic' && view.v !== 'ai' && view.v !== 'key' && <p className="error small" role="alert">{err}</p>}
          {!k && !err && <p className="muted" role="status">Loading…</p>}

          {k && view.v === 'home' && <>
            {!k.keys.length && <div className="mastart">
              <p><b>Ask several AIs at once, and let them talk to each other.</b></p>
              <p>Claude, ChatGPT, Gemini, DeepSeek and others sit in one chat. Each reads what the others said, agrees, disagrees or adds something. You need a key of at least one company; it lies in your Vault.</p>
              {vault ? <button name="ma-firstkey" onClick={() => go({ v: 'key', back: { v: 'home' } })}>Add the first key</button> : <p className="manote small">There is no Vault on this device yet. Make one in Apps, Tools, Vault, and then come back here.</p>}
            </div>}
            {!!k.rooms.length && <div className="malist">{[...k.rooms].sort((a, b) => (topics.find((t) => t.room === b.id)?.at ?? 0) - (topics.find((t) => t.room === a.id)?.at ?? 0)).map((r) => { const s = seatedIn(r.id), n = topics.filter((t) => t.room === r.id).length; return <button key={r.id} className="marowbtn" name="ma-room" data-room={r.name} onClick={() => go({ v: 'room', id: r.id })}>
              <span className="mastack">{s.slice(0, 3).map((a) => <Face key={a.id} a={a} size={30} />)}</span><span className="grow"><span className="rowtitle">{r.name}</span><span className="small muted">{s.length ? names(s.map((a) => a.name)) : 'Nobody sits here yet'}{n ? ` \u00b7 ${n} ${n === 1 ? 'topic' : 'topics'}` : ''}</span></span>{going?.topic.room === r.id && <span className="spinner small" aria-label="Talking" />}</button>; })}</div>}
            {!!k.agents.length && <button name="ma-newroom" disabled={k.rooms.length >= ROOMS_MAX} onClick={() => go({ v: 'roomedit', id: null })}>New chat</button>}
            <div className="malist">
              <button className="marowbtn" name="ma-ais" onClick={() => go({ v: 'ais' })}><span className="maicon"><Icon d={S.ai} size={22} /></span><span className="grow"><span className="rowtitle">AIs</span><span className="small muted">{k.agents.length ? names(k.agents.slice(0, 4).map((a) => a.name)) + (k.agents.length > 4 ? '\u2026' : '') : 'Who can sit in a chat'}</span></span></button>
              <button className="marowbtn" name="ma-keys" onClick={() => go({ v: 'keys' })}><span className="maicon"><Icon d={S.key} size={22} /></span><span className="grow"><span className="rowtitle">Keys</span><span className="small muted">{k.keys.length ? names(k.keys.slice(0, 4).map((x) => x.label)) : 'Of the companies, in your Vault'}</span></span></button>
              <button className="marowbtn" name="ma-me" onClick={() => go({ v: 'me' })}><span className="maicon"><Icon d={I.profile} size={22} /></span><span className="grow"><span className="rowtitle">About you</span><span className="small muted">What the AIs know of you</span></span></button>
            </div>
            <p className="small muted">What is asked here leaves your device: it goes to the companies of the AIs in the chat, with your own keys, and each company charges you by its own prices. GateCape’s server cannot read it.</p>
          </>}

          {k && view.v === 'room' && (room ? <>
            {!!seated.length ? <div className="mafacesrow">{seated.map((a) => <span key={a.id}><Face a={a} size={40} /><span className="small">{a.name}</span></span>)}</div> : <p className="manote small">Nobody sits in this chat yet. <button className="link" onClick={() => go({ v: 'roomedit', id: room.id })}>Add an AI</button></p>}
            {room.purpose && <p className="muted">{room.purpose}</p>}
            <button name="ma-newtopic" disabled={!seated.length} onClick={() => newTopic(room.id)}>New topic</button>
            <div className="malist">{topics.filter((t) => t.room === room.id).map((t) => <button key={t.id} className="marowbtn" name="ma-topic" data-topic={t.name} onClick={() => void openTopic(t.id)}><span className="grow"><span className="rowtitle">{t.name}</span><span className="small muted">{dateTime(t.at)}</span></span>{going?.topic.id === t.id && <span className="spinner small" aria-label="Talking" />}</button>)}</div>
          </> : <p className="muted">This chat was deleted.</p>)}

          {k && view.v === 'roomedit' && <RoomForm key={view.id ?? 'new'} isNew={!view.id} agents={k.agents} templates={k.templates}
            room={k.rooms.find((r) => r.id === view.id) ?? { id: newId(), name: '', purpose: '', seats: k.agents.slice(0, 6).map((a) => a.id), style: 'normal', cap: 40, stop: true, rules: '' }}
            onSave={saveRoom} onAgent={() => go({ v: 'ai', id: null, back: view })}
            onKeep={(t) => void alter((x) => { if (x.templates.length < TEMPLATES_MAX) x.templates.push({ ...t, id: newId() }); })} onForget={(id) => void alter((x) => { x.templates = x.templates.filter((t) => t.id !== id); })}
            onDelete={() => { const id = view.id!; if (guest) return need(); setAsking({ title: 'Delete this chat?', text: 'The chat is deleted with all its topics, on all your devices. The AIs stay.', yes: 'Delete', go: () => void doing(async () => {
              if (going?.topic.room === id) return setErr('Stop the talk first.');
              for (const t of topics.filter((x) => x.room === id)) await deleteTopic(t.id);
              await alter((x) => { x.rooms = x.rooms.filter((r) => r.id !== id); }); setTopics(await listTopics()); go({ v: 'home' });
            }) }); }} />}

          {k && view.v === 'ais' && <>
            <div className="malist">{k.agents.map((a) => <button key={a.id} className="marowbtn" name="ma-ai" data-ai={a.name} onClick={() => go({ v: 'ai', id: a.id, back: view })}><Face a={a} size={36} /><span className="grow"><span className="rowtitle">{a.name}</span><span className="small muted">{PROVIDERS[a.provider].label}{a.model ? ` \u00b7 ${a.model}` : ''}{k.keys.some((x) => x.id === a.key) ? '' : ' \u00b7 no key'}</span></span></button>)}</div>
            <button name="ma-newai" disabled={k.agents.length >= AGENTS_MAX} onClick={() => go({ v: 'ai', id: null, back: view })}>New AI</button>
            <p className="small muted">The same company can sit in a chat more than once, with another model or another role.</p>
          </>}
          {k && view.v === 'ai' && <AgentForm key={view.id ?? 'new'} isNew={!view.id} keys={k.keys} busy={busy} err={err} list={(id) => lists[id]} onList={askModels}
            agent={k.agents.find((a) => a.id === view.id) ?? fresh(k.agents, k.keys[0], k.keys[0] ? lists[k.keys[0].id] ?? [] : [], '')}
            onFace={() => pickFace().catch((e) => { wrong(e); return null; })} onKey={() => go({ v: 'key', back: view })}
            onSave={(a) => void alter((x) => { const i = x.agents.findIndex((y) => y.id === a.id); if (i >= 0) x.agents[i] = { ...a, v: x.agents[i].v }; else if (x.agents.length < AGENTS_MAX) x.agents.push(a); }).then((ok) => { if (ok) go(view.back); })}
            onDelete={() => { const id = view.id!; if (guest) return need(); setAsking({ title: 'Delete this AI?', text: 'It leaves all chats. What it said stays, and so does its key.', yes: 'Delete', go: () => void alter((x) => { x.agents = x.agents.filter((a) => a.id !== id); for (const r of x.rooms) r.seats = r.seats.filter((s) => s !== id); }).then(() => go({ v: 'ais' })) }); }} />}

          {k && view.v === 'keys' && <>
            {!!k.keys.length && <div className="malist">{k.keys.map((x) => <div key={x.id} className="maseat" data-key={x.label}><span className="maicon"><Icon d={S.key} size={22} /></span><span className="grow"><span className="rowtitle">{x.label}</span><span className="small muted">{x.provider === 'custom' ? x.base : PROVIDERS[x.provider].firm}</span></span><button className="round flat" name="ma-dropkey" aria-label={`Delete ${x.label}`} onClick={() => (guest ? need() : dropKey(x))}><Icon d={I.trash} size={20} /></button></div>)}</div>}
            {vault ? <button name="ma-newkey" disabled={k.keys.length >= KEYS_MAX} onClick={() => go({ v: 'key', back: view })}>Add a key</button> : <p className="manote small">Keys lie in your Vault, and there is none on this device yet. Make one in Apps, Tools, Vault, and then come back here.</p>}
            <p className="small muted">The keys are in your Vault, here are only their names. MultiAI reads them when you ask something and forgets them when you close it, when GateCape locks, or after five minutes without use; a talk that runs counts as use.</p>
          </>}
          {k && view.v === 'key' && <KeyForm first={view.first} busy={busy} err={err} onSave={(d) => (guest ? need() : addKey(d, view.back))} />}
          {k && view.v === 'me' && <MeForm me={meOf(k)} onSave={(m) => void alter((x) => { x.me = [{ ...m, v: x.me[0]?.v }]; }).then((ok) => { if (ok) go({ v: 'home' }); })} />}

          {k && view.v === 'topic' && topic && <>
            {renaming !== null && <form className="marow" onSubmit={(e) => { e.preventDefault(); const n = topicName(renaming); setRenaming(null); topic.name = n; void keep(topic).catch(wrong); }}><input name="ma-topicname" aria-label="Name of the topic" autoFocus maxLength={70} value={renaming} onChange={(e) => setRenaming(e.target.value)} /><button name="ma-renameok" disabled={!renaming.trim()}>Rename</button></form>}
            {!topic.msgs.length && <div className="maempty"><span className="mastack">{seated.map((a) => <Face key={a.id} a={a} size={44} />)}</span><p>{seated.length ? `Ask ${names(seated.map((a) => a.name))} something.` : 'Nobody sits in this chat yet.'}</p></div>}
            {topic.msgs.map((m) => <Said key={m.id} m={m} a={k.agents.find((a) => a.id === m.agent)} onAgain={going || busy || m.role !== 'error' ? undefined : () => { const a = k.agents.find((x) => x.id === m.agent); if (a) void start(topic, { mode: 'step', who: [a], why: 'direct', instead: m.id }); else setErr('This AI was deleted.'); }} />)}
            {typing?.topic === topic.id && <div className="masaid" data-typing={typing.a.name}><Face a={typing.a} /><div className="grow"><div className="mahead"><b>{typing.a.name}</b><span className="small muted" role="status">{typing.text ? 'is writing' : 'is thinking'}<span className="madots" aria-hidden="true"><i /><i /><i /></span></span></div>{typing.text && <MultiAiText text={typing.text} />}</div></div>}
          </>}
        </div>

        {k && view.v === 'topic' && topic && room && <form className="macompose" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {err && <p className="error small" role="alert">{err}</p>}
          {!!topic.files.length && <div className="mafiles">{topic.files.map((f) => <span key={f.id} data-file={f.name} title={f.note} className={f.text || f.pdf ? '' : 'bad'}><Icon d={I.file} size={16} /><span className="mafname">{f.name}</span><span className="small muted">{f.text ? `${sizeText(f.size)}${f.cut ? ', shortened' : ''}` : f.note ?? ''}</span><button type="button" aria-label={`Take ${f.name} out`} disabled={!!going || busy} onClick={() => dropFile(f.id)}><Icon d={I.close} size={14} /></button></span>)}</div>}
          <div className="maway">
            <div className="seg" role="group" aria-label="How they talk"><button type="button" name="ma-step" className={free ? '' : 'on'} aria-pressed={!free} disabled={mine} title="Everybody speaks once, then it is your turn" onClick={() => setFree(false)}>One round</button><button type="button" name="ma-flow" className={free ? 'on' : ''} aria-pressed={free} disabled={mine} title="They talk to each other until you stop them" onClick={() => setFree(true)}>Free talk</button></div>
            {!free && <select name="ma-to" aria-label="Who answers" value={to} disabled={mine} onChange={(e) => setTo(e.target.value)}><option value="all">Everybody</option>{seated.map((a) => <option key={a.id} value={a.id}>Only {a.name}</option>)}<option value="none">Nobody</option></select>}
            <span className="grow" />
            {mine ? <button type="button" className="danger" name="ma-stop" onClick={stop}><Icon d={S.stop} size={18} /> Stop</button>
              : !!topic.msgs.length && <button type="button" className="flat maflat" name="ma-goon" disabled={busy || !!going} onClick={() => void start(topic, free ? { mode: 'flow' } : { mode: 'step', why: 'nudge' })}>Go on</button>}
          </div>
          <div className="mawrite">
            <button type="button" className="round flat" name="ma-attach" aria-label="Add a file" title="Add a file" disabled={!!going || busy} onClick={() => addFiles('device')}><Icon d={I.attach} /></button>
            {disk.on && <button type="button" className="round flat" name="ma-attachdisk" aria-label="Add a file from the Disk" title="Add a file from the Disk" disabled={!!going || busy} onClick={() => addFiles('disk')}><Icon d={I.folder} /></button>}
            <textarea name="ma-text" rows={2} maxLength={SAY_MAX} aria-label="Your message" placeholder={mine ? (going?.mode === 'flow' ? 'Say something in between' : 'They are answering') : topic.msgs.length ? 'Your message' : 'Ask something'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }} />
            <button className="round" name="ma-send" aria-label="Send" title="Send" disabled={!text.trim() || busy || (!!going && !(mine && going.mode === 'flow'))}><Icon d={I.send} /></button>
          </div>
          {going && !mine ? <p className="small muted">The AIs are still talking in “{going.topic.name}”. <button type="button" className="link" onClick={stop}>Stop them</button></p>
            : <p className="small muted" data-goes>{guest ? 'An example, written by hand.' : firms ? `Goes to ${firms}, with your keys.` : 'Nobody sits in this chat.'}{free && !guest ? ' Every turn of a free talk costs money.' : ''}</p>}
        </form>}
        {disk.window}
        {asking && <div className="backdrop top" onClick={() => setAsking(null)}><div className="modal maask" role="alertdialog" aria-label={asking.title} onClick={(e) => e.stopPropagation()}><div className="body">
          <b>{asking.title}</b><p className="small muted">{asking.text}</p>
          <button className="danger" name="ma-yes" onClick={() => { const f = asking.go; setAsking(null); f(); }}>{asking.yes}</button><button className="flat maflat" onClick={() => setAsking(null)}>Cancel</button>
        </div></div></div>}
      </div>
    </div>
  );
}

/** A new AI for a key, with a name that nobody has yet. */
function fresh(have: Agent[], key: KeyRef | undefined, list: Model[], name?: string): Agent {
  const provider = key?.provider ?? 'anthropic', p = PROVIDERS[provider], base = provider === 'custom' ? key!.label.slice(0, 50) : p.label;
  const known = p.models.find((m) => list.some((x) => x.id === m)) ?? (list.length ? list[0].id : p.models[0] ?? '');
  let n = base; for (let i = 2; have.some((a) => a.name === n); i++) n = `${base} ${i}`;
  return { id: newId(), name: name ?? n, provider, ...(key ? { key: key.id } : {}), model: known, role: '', prompt: '', temp: null, max: TOKENS, colour: COLOURS[have.length % COLOURS.length], face: PRESETS[have.length % PRESETS.length], search: false };
}

function Said({ m, a, onAgain }: { m: Msg; a?: Agent; onAgain?: () => void }) {
  const [copied, setCopied] = useState(false);
  if (m.role === 'note') return <p className="manotice small" data-said="note">{m.text}</p>;
  if (m.role === 'human') return <div className="mamine" data-said="human"><MultiAiText text={m.text} /></div>;
  const face = a ?? { name: m.who, colour: m.colour ?? '#37506b', face: 'monogram' as const };
  if (m.role === 'error') return <div className="masaid" data-said="error" data-who={m.who}><Face a={face} /><div className="grow"><div className="mahead"><b>{m.who}</b></div><p className="error small">{m.text}</p>{onAgain && <button className="link small" name="ma-again" onClick={onAgain}><Icon d={S.again} size={14} /> Ask again</button>}</div></div>;
  return <div className="masaid" data-said="turn" data-who={m.who}><Face a={face} /><div className="grow">
    <div className="mahead"><b>{m.who}</b><span className="small muted">{m.model}{m.ms ? ` \u00b7 ${Math.max(1, Math.round(m.ms / 1000))} s` : ''}</span><button className="macopy" name="ma-copy" aria-label="Copy" title={copied ? 'Copied' : 'Copy'} onClick={() => void navigator.clipboard.writeText(m.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}><Icon d={copied ? I.tick : I.copy} size={16} /></button></div>
    <MultiAiText text={m.text} />
  </div></div>;
}
