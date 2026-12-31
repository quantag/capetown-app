// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { saveFile } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { ACCEPT, DISK_BYTES, MAX_FILES, closeMedia, drawnMedia, fits, openMedia, type Media } from '../lib/videoedit/media';
import { ASPECTS, EFFECTS, EMPTY, FONTS, MAX_TEXTS, MIN, SPEEDS, TEXT_ANIMS, TEXT_COLOURS, TEXT_PRESETS, TRANSITIONS, addClip, clock, duplicate, duration, findClip, frameAt, lanes, layout, lenOf, newText, patchClip, patchText, removeClip, removeText, reorder, setTransition, sizeFor, splitAt, trackOf, used, type Aspect, type Clip, type Project, type TextItem, type Track } from '../lib/videoedit/model';
import { Player, recordKind, type Made } from '../lib/videoedit/player';
import { libraryPictures } from '../lib/videoedit/thumbs';
import { Full } from './Full';
import { holdTouch } from './holdTouch';
import { I, Icon } from './icons';
import { useDisk } from './useDisk';
import { isLocked, onLock } from '../lib/applock';
import './photoedit.css';
import './videoedit.css';

/** In the messenger: the window that sends a finished file to a chat (ui/SendToChat.tsx). */
export interface SendProps { file: File; onClose: () => void; onSent: (chat: string) => void }

const D = {
  redo: <path d="M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2" />,
  split: <><path d="M12 3v18" /><path d="M8 8 4 12l4 4M16 8l4 4-4 4" /></>,
  copy: <><rect x="8.500" y="8.500" width="12" height="12" rx="2" /><path d="M15.500 8.500V5.500a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></>,
  film: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><path d="M7.500 4.500v15M16.500 4.500v15M3.500 9.500h4M3.500 14.500h4M16.500 9.500h4M16.500 14.500h4" /></>,
  trans: <><path d="M3.500 6.500h8v11h-8z" /><path d="M12.500 6.500h8v11h-8z" opacity=".5" /><path d="M9.500 12h5M12.500 9.500 15 12l-2.500 2.500" /></>,
  fx: <path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18.500 15.500l.800 2.200 2.200.800-2.200.800-.800 2.200-.800-2.200-2.200-.800 2.200-.800z" />,
  text: <path d="M5 6.500V5h14v1.500M12 5v14M9 19h6" />,
  clip: <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4" />,
  note: <><path d="M9 18V6l10-2v12" /><circle cx="6.500" cy="18" r="2.500" /><circle cx="16.500" cy="16" r="2.500" /></>,
  minus: <path d="M5 12h14" />,
};
type Tab = 'media' | 'clip' | 'trans' | 'fx' | 'text';
const TABS: [Tab, string, ReactNode][] = [['media', 'Media', D.film], ['clip', 'Clip', D.clip], ['trans', 'Transitions', D.trans], ['fx', 'Effects', D.fx], ['text', 'Text', D.text]];
type Sel = { k: 'clip' | 'text' | 'cut'; id: string } | null;
const QUALITIES: [id: string, label: string, side: number, bits: number][] = [['720', 'HD 720', 720, 5_000_000], ['1080', 'Full HD 1080', 1080, 9_000_000]];
const same = (a: Project, b: Project) => JSON.stringify(a) === JSON.stringify(b);
const GUTTER = 34, small = () => window.matchMedia('(max-width: 760px)').matches;

function Slide({ name, label, value, min, max, step, show, onLive, onDone }: { name: string; label: string; value: number; min: number; max: number; step: number; show: string; onLive: (v: number) => void; onDone: () => void }) {
  return (
    <label className="peslide veslide">
      <span>{label}</span><output>{show}</output>
      <input type="range" name={name} min={min} max={max} step={step} value={value} onChange={(e) => onLive(Number(e.target.value))} onPointerUp={() => onDone()} onKeyUp={() => onDone()} onBlur={() => onDone()} />
    </label>
  );
}

/**
 * VideoEdit: a small video editor in the way of the editors on phones. Two video tracks (the film, and a second one
 * that lies over it), a library of transitions between clips, a library of effects, texts, rolling credits and a
 * ticker, sound clips, and a finished video file at the end. Everything happens on this device: the files go to no
 * server. Nothing is kept by the tool itself: a film is put together and saved as a video.
 *
 * `guest`: on the public page, with no account. Everything can be tried there; making the finished video asks for the sign-in.
 * `Send`: in the messenger, the window that sends the finished video to a chat.
 */
export default function VideoEdit({ guest = false, onClose, Send }: { guest?: boolean; onClose: () => void; Send?: ComponentType<SendProps> }) {
  const [media, setMedia] = useState<Media[]>([]);
  const [doc, setDoc] = useState<Project>(EMPTY);
  const hist = useRef<{ list: Project[]; at: number }>({ list: [EMPTY], at: 0 });
  const [, setTurn] = useState(0);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('media'), [sheet, setSheet] = useState(false);
  const [sel, setSel] = useState<Sel>(null);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false);
  const [pps, setPps] = useState(60);
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false), [quality, setQuality] = useState('720'), [making, setMaking] = useState(false), [made, setMade] = useState<File | null>(null), [madeUrl, setMadeUrl] = useState('');
  const [toSend, setToSend] = useState<File | null>(null), [leaving, setLeaving] = useState<null | 'back' | 'close'>(null), [about, setAbout] = useState(false);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [pics, setPics] = useState<{ effects: string[]; transitions: string[] }>({ effects: [], transitions: [] });
  const saved = useRef<Project>(EMPTY);
  const disk = useDisk(guest);
  const player = useRef<Player | null>(null), stage = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const docR = useRef(doc); docR.current = doc;
  const mediaR = useRef(media); mediaR.current = media;
  const tR = useRef(t); tR.current = t;
  const sourceOf = useCallback((id: string) => mediaR.current.find((m) => m.source.id === id)?.source, []);

  // ---------- the player ----------
  const onCanvas = useCallback((el: HTMLCanvasElement | null) => {
    if (!el) return;
    const off = holdTouch(el);
    let p: Player;
    try { p = new Player(el); } catch (e: any) { setErr(e?.message ?? 'The picture cannot be drawn here.'); return () => off?.(); }
    p.fit(small() ? 432 : 540); p.onTime = setT; p.onPlay = setPlaying;
    for (const m of mediaR.current) p.add(m);
    p.set(docR.current); player.current = p;
    return () => { off?.(); p.end(); player.current = null; };
  }, []);
  useEffect(() => { player.current?.set(doc); }, [doc]);
  useEffect(() => () => { for (const m of mediaR.current) closeMedia(m); }, []);
  useEffect(() => () => { if (madeUrl) URL.revokeObjectURL(madeUrl); }, [madeUrl]);
  const placed = useMemo(() => layout(doc.main), [doc.main]), total = useMemo(() => duration(doc), [doc]), rows = useMemo(() => lanes(doc.texts), [doc.texts]);
  useEffect(() => onLock(() => player.current?.hold(isLocked())), []);
  const seek = (v: number) => { player.current?.pause(); player.current?.seek(v); };
  const toggle = () => { const p = player.current; if (!p || making) return; if (p.playing) p.pause(); else p.play(); };

  // ---------- steps, Undo and Redo ----------
  const done = useCallback((d: Project = docR.current) => {
    const h = hist.current;
    if (d !== docR.current) { docR.current = d; setDoc(d); }
    if (same(h.list[h.at], d)) return;
    h.list = [...h.list.slice(Math.max(0, h.at - 80), h.at + 1), d]; h.at = h.list.length - 1;
    setTurn((n) => n + 1);
  }, []);
  const go = (by: number) => {
    const h = hist.current, to = h.at + by;
    if (to < 0 || to >= h.list.length || making) return;
    h.at = to; setSel(null); setDoc(h.list[to]); setTurn((n) => n + 1);
  };
  const changed = !same(saved.current, doc);

  // ---------- files ----------
  const take = async (list: { file: Blob; name: string }[], track: Track = 'main') => {
    if (!list.length) return;
    setErr(null); setNote(null);
    const bad: string[] = [];
    let d = docR.current, last: string | null = null, n = 0;
    for (const f of list) {
      if (mediaR.current.length >= MAX_FILES) { bad.push(`No more than ${MAX_FILES} files fit into one film.`); break; }
      setBusy(`Opening ${f.name}…`);
      try {
        const m = await openMedia(f.file, f.name);
        if (!alive.current) { closeMedia(m); return; }
        player.current?.add(m); mediaR.current = [...mediaR.current, m]; setMedia(mediaR.current);
        const r = addClip(d, m.source, track, track === 'main' && m.source.kind !== 'audio' ? 0 : tR.current);
        d = r.p; last = r.id ?? last; n++;
      } catch (e: any) { bad.push(e?.message ?? `${f.name} could not be opened.`); }
    }
    if (!alive.current) return;
    setBusy(null);
    if (bad.length) setErr(bad.join(' '));
    if (n) { setOpen(true); done(d); if (last) setSel({ k: 'clip', id: last }); }
  };
  const wanted = useRef<Track>('main');
  const browse = (track: Track = 'main') => { wanted.current = track; input.current?.click(); };
  const picked = (files: FileList | File[] | null) => { const all = [...(files ?? [])].filter((f) => fits(f.name, f.type)); if (files?.length && !all.length) setErr('These are no video, photo or sound files.'); void take(all.map((f) => ({ file: f, name: f.name || 'file' })), wanted.current); };
  const fromDisk = async () => { setErr(null); const got = await disk.open({ fits, maxBytes: DISK_BYTES, many: 6 }); await take(got.files.map((f) => ({ file: new Blob([f.bytes], { type: f.type }), name: f.name }))); };
  const example = async () => {
    setBusy('Drawing the example…'); setErr(null);
    try {
      const ms = await Promise.all([drawnMedia(0, 'Morning'), drawnMedia(1, 'Evening'), drawnMedia(2, 'Night')]);
      if (!alive.current) return;
      for (const m of ms) player.current?.add(m);
      mediaR.current = [...mediaR.current, ...ms]; setMedia(mediaR.current);
      let d: Project = docR.current;
      for (const m of ms) d = addClip(d, m.source, 'main', 0).p;
      const [b, c] = d.main.slice(-2);
      d = patchClip(d, b.id, { trans: { id: 'circle', dur: 0.8 } }); d = patchClip(d, c.id, { trans: { id: 'push-left', dur: 0.8 }, out: 4, effect: 'zoomin' });
      const o = addClip(d, ms[0].source, 'over', 5.2); d = patchClip(o.p, o.id!, { out: 2.4, scale: 0.34, x: 0.72, y: 0.22 });
      d = { ...d, texts: [...d.texts, { ...newText('title', 0.3), text: 'My first film', dur: 2.3 }, { ...newText('ticker', 2.4), text: 'Two video tracks   •   transitions   •   effects   •   text, credits and a ticker', dur: 5 }, { ...newText('caption', 6.2), text: 'The end', dur: 1.8, y: 0.5 }] };
      setOpen(true); done(d);
    } catch (e: any) { setErr(e?.message ?? 'The example could not be drawn.'); } finally { if (alive.current) setBusy(null); }
  };
  const dropFile = (id: string) => {
    if (used(doc).has(id)) return;
    const m = media.find((x) => x.source.id === id); if (!m) return;
    player.current?.forget(id); closeMedia(m); mediaR.current = media.filter((x) => x !== m); setMedia(mediaR.current);
  };
  const addFrom = (m: Media, track: Track) => { const r = addClip(doc, m.source, track, t); if (!r.id) return setErr('No more clips fit into this film.'); done(r.p); setSel({ k: 'clip', id: r.id }); };

  // ---------- what is chosen ----------
  const clip = sel?.k === 'clip' ? findClip(doc, sel.id) : null, clipTrack = clip ? trackOf(doc, clip.id) : null, clipSrc = clip ? sourceOf(clip.src) : undefined;
  const text = sel?.k === 'text' ? doc.texts.find((x) => x.id === sel.id) ?? null : null;
  /** The cut a transition is for: the chosen one, the one before the chosen clip, or the one nearest to the playhead. */
  const cutId = sel?.k === 'cut' && placed.some((m, i) => i > 0 && m.clip.id === sel.id) ? sel.id : clip && clipTrack === 'main' && doc.main[0]?.id !== clip.id ? clip.id : placed.slice(1).reduce<{ id: string; d: number } | null>((best, m) => { const d = Math.abs(m.start + m.lead / 2 - t); return !best || d < best.d ? { id: m.clip.id, d } : best; }, null)?.id ?? null;
  const cutAt = cutId ? doc.main.findIndex((c) => c.id === cutId) : -1, cut = cutAt > 0 ? doc.main[cutAt] : null;
  /** The clip an effect is for: the chosen one, or the one of track 1 under the playhead. */
  const fxClip = clip && clipSrc?.kind !== 'audio' ? clip : frameAt(doc, Math.min(t, Math.max(0, total - 0.01)), placed).a?.clip ?? null;
  const patch = (id: string, part: Partial<Clip>) => setDoc((d) => patchClip(d, id, part, sourceOf(findClip(d, id)?.src ?? '')));
  const patchT = (id: string, part: Partial<TextItem>) => setDoc((d) => patchText(d, id, part));
  const remove = () => {
    if (sel?.k === 'clip') done(removeClip(doc, sel.id)); else if (sel?.k === 'text') done(removeText(doc, sel.id)); else if (sel?.k === 'cut') done(setTransition(doc, sel.id, 'none', 0)); else return;
    setSel(null);
  };
  const split = () => {
    // The chosen clip if the playhead stands in it, else the clip of track 1 under the playhead.
    const ids = [sel?.k === 'clip' ? sel.id : null, frameAt(doc, t, placed).a?.clip.id ?? null].filter((x): x is string => !!x);
    for (const id of ids) { const r = splitAt(doc, id, t); if (r.id) { done(r.p); setSel({ k: 'clip', id: r.id }); return; } }
    setNote('Put the playhead inside a clip to cut it there.');
  };
  const copy = () => { if (sel?.k !== 'clip') return; const r = duplicate(doc, sel.id); if (r.id) { done(r.p); setSel({ k: 'clip', id: r.id }); } };
  const addText = (preset: string) => {
    if (doc.texts.length >= MAX_TEXTS) return setErr('No more texts fit into this film.');
    const x = newText(preset, Math.min(t, Math.max(0, total - 0.5)));
    done({ ...doc, texts: [...doc.texts, x] }); setSel({ k: 'text', id: x.id });
  };
  const show = (to: Tab) => { if (to === tab && sheet) setSheet(false); else { setTab(to); setSheet(true); } };
  useEffect(() => { if ((tab === 'fx' || tab === 'trans') && !pics.effects.length) setPics(libraryPictures()); }, [tab, pics]);

  // ---------- keys ----------
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.('input:not([type=range]), textarea, select') || making || asking || made || leaving || about) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); go(e.code === 'KeyY' || e.shiftKey ? 1 : -1); }
      else if (mod || e.altKey) return;
      else if (e.code === 'Space') { e.preventDefault(); toggle(); }
      else if (e.code === 'Delete' || e.code === 'Backspace') { if (sel) { e.preventDefault(); remove(); } }
      else if (e.code === 'KeyS') split();
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); seek(tR.current + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
      else if (e.code === 'Home') seek(0); else if (e.code === 'End') seek(total);
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  });

  // ---------- the picture: its room, and a finger that moves a text or a clip of track 2 ----------
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const see = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    see(); const ro = new ResizeObserver(see); ro.observe(el); return () => ro.disconnect();
  }, [open]);
  const [aw, ah] = ASPECTS[doc.aspect], k = Math.min((room.w - 12) / aw, (room.h - 12) / ah), fitW = Math.max(1, Math.floor(aw * k)), fitH = Math.max(1, Math.floor(ah * k));
  const overRect = (c: Clip) => { const s = sourceOf(c.src); if (!s?.w) return null; const w = c.scale, h = (c.scale * (aw / ah)) / (s.w / s.h); return { x: c.x - w / 2, y: c.y - h / 2, w, h }; };
  const onPicture = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = player.current; if (!p || making) return;
    const r = e.currentTarget.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, cx = fx * p.out.width, cy = fy * p.out.height;
    const f = frameAt(doc, t, placed), box = [...p.boxes].reverse().find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
    const over = box ? null : [...f.over].reverse().find((x) => { const q = overRect(x.clip); return q && fx >= q.x && fx <= q.x + q.w && fy >= q.y && fy <= q.y + q.h; })?.clip ?? null;
    if (!box && !over) { setSel(null); return; }
    e.preventDefault(); p.pause();
    const item = box ? doc.texts.find((x) => x.id === box.id) : null, from = item ? { x: item.x, y: item.y } : { x: over!.x, y: over!.y }, sx = e.clientX, sy = e.clientY;
    setSel(item ? { k: 'text', id: item.id } : { k: 'clip', id: over!.id });
    const move = (ev: PointerEvent) => {
      const part = { x: from.x + (ev.clientX - sx) / r.width, y: from.y + (ev.clientY - sy) / r.height };
      // Near the middle it stays in the middle.
      if (Math.abs(part.x - 0.5) < 0.015) part.x = 0.5; if (Math.abs(part.y - 0.5) < 0.015) part.y = 0.5;
      if (item) patchT(item.id, item.kind === 'ticker' ? { y: part.y } : item.kind === 'credits' ? {} : part); else patch(over!.id, part);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); done(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };

  // ---------- the timeline ----------
  const width = Math.max((total + 4) * pps, 300);
  /** Edges that pull: the playhead, the beginning, and where the clips of track 1 begin and end. */
  const snap = (v: number, mine?: string) => { let best = v, d = 7 / pps; for (const e of [0, tR.current, ...placed.flatMap((m) => (m.clip.id === mine ? [] : [m.start, m.end]))]) if (Math.abs(e - v) < d) { best = e; d = Math.abs(e - v); } return best; };
  const drag = (what: Sel & {}, how: 'move' | 'l' | 'r') => (e: RPointerEvent<HTMLElement>) => {
    if (making || e.button > 0) return;
    e.stopPropagation();
    const sx = e.clientX, d0 = docR.current, c0 = what.k === 'clip' ? findClip(d0, what.id) : null, x0 = what.k === 'text' ? d0.texts.find((x) => x.id === what.id) : null, track = c0 ? trackOf(d0, c0.id) : null, src = c0 ? sourceOf(c0.src) : undefined;
    let moved = false;
    // A finger on a clip that is not chosen yet chooses it and may still push the timeline along; the chosen one it moves.
    const fresh = e.pointerType === 'touch' && how === 'move' && !(sel?.k === what.k && sel.id === what.id);
    setSel(what);
    if (fresh) return;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) { moved = true; player.current?.pause(); }
      const dt = dx / pps;
      if (x0) {
        if (how === 'move') patchT(x0.id, { at: snap(x0.at + dt) }); else if (how === 'r') patchT(x0.id, { dur: Math.max(MIN, snap(x0.at + x0.dur + dt) - x0.at) });
        else { const at = Math.min(x0.at + x0.dur - MIN, Math.max(0, snap(x0.at + dt))); patchT(x0.id, { at, dur: x0.dur + x0.at - at }); }
      } else if (c0 && track) {
        if (how === 'move' && track === 'main') {
          const box = scroller.current!.getBoundingClientRect(), at = (ev.clientX - box.left + scroller.current!.scrollLeft - GUTTER) / pps;
          const others = layout(d0.main.filter((c) => c.id !== c0.id)), to = others.filter((m) => (m.start + m.end) / 2 < at).length;
          setDoc(reorder(d0, c0.id, to));
        } else if (how === 'move') patch(c0.id, { at: Math.max(0, snap(c0.at + dt, c0.id)) });
        else if (how === 'r') patch(c0.id, { out: c0.out + dt * c0.speed });
        else if (src?.kind === 'image') { const cutBy = Math.min(lenOf(c0) - MIN, Math.max(track === 'main' ? -600 : -c0.at, dt)); patch(c0.id, { out: c0.out - cutBy, at: c0.at + (track === 'main' ? 0 : cutBy) }); }
        else { const cutBy = Math.min(lenOf(c0) - MIN, Math.max(-c0.in / c0.speed, track === 'main' ? -1e9 : -c0.at, dt)); patch(c0.id, { in: c0.in + cutBy * c0.speed, at: c0.at + (track === 'main' ? 0 : cutBy) }); }
      }
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (moved) done(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  /** A press on the ruler moves the playhead and keeps what is chosen; a press on an empty place of a track also lets go of it. */
  const scrub = (e: RPointerEvent<HTMLElement>) => {
    if (making || e.button > 0) return;
    const el = scroller.current!, at = (x: number) => (x - el.getBoundingClientRect().left + el.scrollLeft - GUTTER) / pps;
    if (!e.currentTarget.classList.contains('veruler')) setSel(null);
    seek(at(e.clientX));
    const move = (ev: PointerEvent) => seek(at(ev.clientX));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  // While it plays, the playhead stays in sight.
  useEffect(() => {
    const el = scroller.current; if (!el || !playing) return;
    const x = t * pps + GUTTER;
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + GUTTER) el.scrollLeft = Math.max(0, x - GUTTER - 30);
  }, [t, playing, pps]);
  const block = (c: Clip, track: Track, start: number) => {
    const m = media.find((x) => x.source.id === c.src), on = sel?.k === 'clip' && sel.id === c.id, len = lenOf(c);
    return (
      <div key={c.id} className={`veclip ${track} ${on ? 'on' : ''} ${m?.source.kind ?? ''}`} data-clip={c.id} data-track={track} data-start={start.toFixed(3)} data-len={len.toFixed(3)} title={m?.source.name} style={{ left: start * pps, width: Math.max(6, len * pps), backgroundImage: m && m.source.kind !== 'audio' ? `url(${m.thumb})` : undefined }} onPointerDown={drag({ k: 'clip', id: c.id }, 'move')}>
        <span>{c.effect !== 'none' ? '✦ ' : ''}{m?.source.name ?? 'Missing file'}</span>
        {on && <><i className="vegrip l" data-grip="l" onPointerDown={drag({ k: 'clip', id: c.id }, 'l')} /><i className="vegrip r" data-grip="r" onPointerDown={drag({ k: 'clip', id: c.id }, 'r')} /></>}
      </div>
    );
  };
  const ticks = useMemo(() => { const step = [0.5, 1, 2, 5, 10, 30, 60].find((s) => s * pps >= 56) ?? 120, out: number[] = []; for (let v = 0; v <= total + 4; v += step) out.push(v); return out; }, [pps, total]);
  const laneCount = Math.max(1, ...[...rows.values()].map((v) => v + 1));

  // ---------- the finished video ----------
  const q = QUALITIES.find((x) => x[0] === quality)!, kind = recordKind(), outSize = sizeFor(doc.aspect, q[2]);
  const ask = () => {
    if (!total) return;
    if (guest) { needAccount('Making the finished video works in GateCape, with a free account. Your files stay on your device there too.'); return; }
    player.current?.pause(); setErr(null); setAsking(true);
  };
  const make = async () => {
    const p = player.current; if (!p) return;
    setAsking(false); setMaking(true); setErr(null); setNote(null); setSel(null);
    try {
      const m: Made = await p.record(q[2], 30, q[3]);
      if (!alive.current) return;
      const day = new Date(), name = `video-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.${m.ending}`;
      const f = new File([m.file], name, { type: m.type });
      setMadeUrl(URL.createObjectURL(f)); setMade(f); saved.current = docR.current;
    } catch (e: any) { if (alive.current && e?.message !== 'Stopped.') setErr(e?.message ?? 'The video could not be made.'); } finally { if (alive.current) { setMaking(false); player.current?.seek(0); } }
  };
  const closeMade = () => { setMade(null); setMadeUrl(''); };
  const save = async () => { if (!made) return; try { await saveFile(made.name, made); if (alive.current) { setNote(`Saved as ${made.name}`); closeMade(); } } catch (e: any) { if (alive.current) setErr(e?.message ?? 'The file could not be saved.'); } };
  const onDisk = async () => { if (!made) return; const f = made, at = await disk.save(f.name, () => f); if (at && alive.current) { setNote(`Saved on the Disk: ${at}`); closeMade(); } };
  const leave = (how: 'back' | 'close') => () => { if (making) return; if (open && changed && total > 0) setLeaving(how); else if (how === 'back' && open) fresh(); else onClose(); };
  const fresh = () => {
    player.current?.pause(); player.current?.seek(0);
    for (const m of mediaR.current) { player.current?.forget(m.source.id); closeMedia(m); }
    mediaR.current = []; setMedia([]); hist.current = { list: [EMPTY], at: 0 }; saved.current = EMPTY; setDoc(EMPTY); setSel(null); setOpen(false); setErr(null); setNote(null); setTab('media'); setSheet(false);
  };
  const leaveNow = () => { const how = leaving; setLeaving(null); if (how === 'back') fresh(); else onClose(); };

  const picker = <input ref={input} type="file" hidden multiple accept={ACCEPT} name="ve-files" onChange={(e) => { picked(e.target.files); e.target.value = ''; }} />;
  const drop = { onDragOver: (e: React.DragEvent) => e.preventDefault(), onDrop: (e: React.DragEvent) => { e.preventDefault(); wanted.current = 'main'; picked(e.dataTransfer.files); } };

  // ---------- the start: no film yet ----------
  if (!open) return (
    <div className="backdrop top" onClick={onClose} {...drop}>
      <div className="modal pestart vestart" role="dialog" aria-label="VideoEdit" data-videoedit="start" onClick={(e) => e.stopPropagation()}>
        <header><b>VideoEdit</b><Full app="videoedit" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <button className="pedrop" name="ve-open" disabled={!!busy} onClick={() => browse()}><Icon d={I.video} size={40} stroke={1.5} /><b>{busy ?? 'Open videos and photos'}</b><span className="small">from this device, or drop them here</span></button>
          {disk.on && <button className="secondary" name="ve-disk" disabled={!!busy} onClick={() => void fromDisk()}>Open from the Disk</button>}
          <button className="secondary" name="ve-example" disabled={!!busy} onClick={example}>Try it with an example film</button>
          {err && <p className="error small" role="alert">{err}</p>}
          <p className="small muted">Put clips in a row, lay a second video over them, choose transitions and effects from the libraries, write texts, credits and a ticker, and save the result as one video. {guest ? 'Everything happens in this browser: your files go to no server. Making the finished video needs a free GateCape account.' : 'Everything happens on this device: your files go to no server, and nothing is kept here after you close the window.'}</p>
        </div>
        {picker}
      </div>
      {disk.window}
    </div>
  );

  // ---------- the editor ----------
  const h = hist.current, textKind = text?.kind;
  return (
    <div className="backdrop top peback veback" onClick={leave('close')} {...drop}>
      <div className="modal vewin" role="dialog" aria-label="VideoEdit" data-videoedit="open" data-time={t.toFixed(2)} data-total={total.toFixed(2)} data-clips={`${doc.main.length} ${doc.over.length} ${doc.audio.length} ${doc.texts.length}`} data-playing={playing} data-making={making} data-steps={h.at} data-sel={sel ? `${sel.k}:${sel.id}` : ''} onClick={(e) => e.stopPropagation()}>
        <header className="pehead">
          <button className="round flat" name="ve-back" aria-label="Another film" title="Another film" disabled={making} onClick={leave('back')}><Icon d={I.back} /></button>
          <b className="grow pename">VideoEdit</b>
          <button className="round flat" name="ve-undo" aria-label="Undo" title="Undo" disabled={h.at === 0 || making} onClick={() => go(-1)}><Icon d={I.undo} /></button>
          <button className="round flat" name="ve-redo" aria-label="Redo" title="Redo" disabled={h.at >= h.list.length - 1 || making} onClick={() => go(1)}><Icon d={D.redo} /></button>
          <button className="round flat" name="ve-about" aria-label="About VideoEdit" title="About VideoEdit" onClick={() => setAbout(true)}><Icon d={I.info} /></button>
          <button className="pesave" name="ve-export" disabled={making || !total} onClick={ask}>Export</button>
          <Full app="videoedit" wide />
          <button className="round flat" aria-label="Close" disabled={making} onClick={leave('close')}><Icon d={I.close} /></button>
        </header>
        <div className="vebody">
          <div className={`veside ${sheet ? 'open' : ''}`}>
            <div className="petabs vetabs" role="tablist">
              {TABS.map(([id, label, icon]) => <button key={id} role="tab" name={`ve-tab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} disabled={making} onClick={() => show(id)}><Icon d={icon} size={20} /><span>{label}</span></button>)}
            </div>
            <div className="pepanel vepanel" data-panel={tab}>
              {tab === 'media' && <>
                <div className="perow">
                  <button name="ve-add" disabled={!!busy} onClick={() => browse('main')}>{busy ? 'Opening…' : 'Add files'}</button>
                  {disk.on && <button className="secondary" name="ve-add-disk" disabled={!!busy} onClick={() => void fromDisk()}>From the Disk</button>}
                </div>
                <div className="vefiles">
                  {media.map((m) => (
                    <div key={m.source.id} className="vefile" data-file={m.source.name} data-kind={m.source.kind}>
                      <img src={m.thumb} alt="" />
                      <div className="grow"><b>{m.source.name}</b><span className="small muted">{m.source.kind === 'image' ? 'Photo' : `${m.source.kind === 'audio' ? 'Sound' : 'Video'}, ${clock(m.source.dur, false)}`}</span></div>
                      {m.source.kind === 'audio' ? <button className="secondary" name="ve-to-audio" title="Put it on the sound track, at the playhead" onClick={() => addFrom(m, 'audio')}>+ Sound</button> : <>
                        <button className="secondary" name="ve-to-main" title="Put it at the end of track 1" onClick={() => addFrom(m, 'main')}>+ 1</button>
                        <button className="secondary" name="ve-to-over" title="Lay it over the film on track 2, at the playhead" onClick={() => addFrom(m, 'over')}>+ 2</button>
                      </>}
                      {!used(doc).has(m.source.id) && <button className="round flat" name="ve-file-drop" aria-label={`Take ${m.source.name} out of the list`} onClick={() => dropFile(m.source.id)}><Icon d={I.close} size={16} /></button>}
                    </div>
                  ))}
                </div>
                <p className="small muted">“+ 1” puts a clip at the end of the film. “+ 2” lays it over the film where the playhead stands: a picture in the picture, or the whole picture.</p>
                <b className="small">Shape of the picture</b>
                <div className="pechips">{(Object.keys(ASPECTS) as Aspect[]).map((a) => <button key={a} className={`fxchip ${doc.aspect === a ? 'on' : ''}`} name={`ve-aspect-${a.replace(':', '-')}`} aria-pressed={doc.aspect === a} onClick={() => done({ ...doc, aspect: a })}>{a}</button>)}</div>
              </>}
              {tab === 'clip' && (clip ? <>
                <b className="veclipname">{clipSrc?.name ?? 'Clip'} <span className="small muted">{clipTrack === 'main' ? 'track 1' : clipTrack === 'over' ? 'track 2' : 'sound'}, {clock(lenOf(clip))}</span></b>
                {clipSrc?.kind !== 'image' && <Slide name="ve-volume" label="Volume" min={0} max={100} step={1} value={Math.round(clip.volume * 100)} show={clip.volume === 0 ? 'Silent' : `${Math.round(clip.volume * 100)}`} onLive={(v) => patch(clip.id, { volume: v / 100 })} onDone={done} />}
                {clipSrc?.kind !== 'image' && <><span className="small">Speed</span><div className="pechips">{SPEEDS.map((s) => <button key={s} className={`fxchip ${clip.speed === s ? 'on' : ''}`} name={`ve-speed-${s}`} aria-pressed={clip.speed === s} onClick={() => done(patchClip(doc, clip.id, { speed: s }, clipSrc))}>{s}×</button>)}</div></>}
                {clipTrack === 'main' && clipSrc?.kind !== 'audio' && <div className="peseg"><button type="button" name="ve-fit-cover" className={clip.fit === 'cover' ? 'on' : ''} onClick={() => done(patchClip(doc, clip.id, { fit: 'cover' }))}>Fill the picture</button><button type="button" name="ve-fit-contain" className={clip.fit === 'contain' ? 'on' : ''} onClick={() => done(patchClip(doc, clip.id, { fit: 'contain' }))}>Show it whole</button></div>}
                {clipTrack === 'over' && <>
                  <Slide name="ve-scale" label="Size" min={5} max={300} step={1} value={Math.round(clip.scale * 100)} show={`${Math.round(clip.scale * 100)}%`} onLive={(v) => patch(clip.id, { scale: v / 100 })} onDone={done} />
                  <Slide name="ve-opacity" label="Shows through" min={0} max={100} step={1} value={Math.round((1 - clip.opacity) * 100)} show={`${Math.round((1 - clip.opacity) * 100)}%`} onLive={(v) => patch(clip.id, { opacity: 1 - v / 100 })} onDone={done} />
                  <div className="perow"><button className="secondary" name="ve-over-whole" onClick={() => done(patchClip(doc, clip.id, { x: 0.5, y: 0.5, scale: Math.max(1, clipSrc?.w ? (clipSrc.w / clipSrc.h) / (aw / ah) : 1) }))}>Whole picture</button><button className="secondary" name="ve-over-corner" onClick={() => done(patchClip(doc, clip.id, { x: 0.7, y: 0.28, scale: 0.45 }))}>Small, in the corner</button></div>
                  <p className="small muted">Drag it in the picture to move it.</p>
                </>}
                <div className="perow">
                  <button className="secondary" name="ve-clip-split" onClick={split}>Cut at the playhead</button>
                  <button className="secondary" name="ve-clip-copy" onClick={copy}>Copy</button>
                  <button className="secondary" name="ve-clip-remove" onClick={remove}>Remove</button>
                </div>
                {clipSrc?.kind !== 'audio' && <button className="secondary" name="ve-clip-fx" onClick={() => setTab('fx')}>Effect: {EFFECTS.find((e) => e[0] === clip.effect)?.[1] ?? 'None'}</button>}
              </> : <p className="small muted">Choose a clip in the timeline below to set its volume, its speed and how it lies in the picture. Drag its ends to shorten it; drag it to move it.</p>)}
              {tab === 'trans' && (cut ? <>
                <b className="small" data-cut={cut.id}>Between “{sourceOf(doc.main[cutAt - 1].src)?.name ?? 'clip'}” and “{sourceOf(cut.src)?.name ?? 'clip'}”</b>
                <div className="petiles vetiles">
                  <button className={`petile ${!cut.trans ? 'on' : ''}`} name="ve-trans-none" aria-pressed={!cut.trans} onClick={() => done(setTransition(doc, cut.id, 'none', 0))}><i className="venone" /><span>Hard cut</span></button>
                  {TRANSITIONS.map(([id, label], i) => <button key={id} className={`petile ${cut.trans?.id === id ? 'on' : ''}`} name={`ve-trans-${id}`} aria-pressed={cut.trans?.id === id} onClick={() => { done(setTransition(doc, cut.id, id, cut.trans?.dur ?? 0.6)); setSel({ k: 'cut', id: cut.id }); }}>{pics.transitions[i] ? <img src={pics.transitions[i]} alt="" /> : <i className="venone" />}<span>{label}</span></button>)}
                </div>
                {cut.trans && <Slide name="ve-trans-dur" label="Length" min={0.1} max={3} step={0.1} value={cut.trans.dur} show={`${cut.trans.dur.toFixed(1)} s`} onLive={(v) => setDoc((d) => setTransition(d, cut.id, cut.trans!.id, v))} onDone={done} />}
                {cut.trans && doc.main.length > 2 && <button className="secondary" name="ve-trans-all" onClick={() => done(setTransition(doc, null, cut.trans!.id, cut.trans!.dur, true))}>Use it between all clips</button>}
                <p className="small muted">During a transition both clips are seen, so the film gets shorter by its length.</p>
              </> : <p className="small muted">A transition lies between two clips of track 1. Add a second clip, then choose here how one becomes the other.</p>)}
              {tab === 'fx' && (fxClip ? <>
                <b className="small" data-fxclip={fxClip.id}>For “{sourceOf(fxClip.src)?.name ?? 'clip'}”</b>
                <div className="petiles vetiles">
                  {EFFECTS.map(([id, label], i) => <button key={id} className={`petile ${fxClip.effect === id ? 'on' : ''}`} name={`ve-fx-${id}`} aria-pressed={fxClip.effect === id} onClick={() => { done(patchClip(doc, fxClip.id, { effect: id, power: fxClip.effect === id ? fxClip.power : 1 })); setSel({ k: 'clip', id: fxClip.id }); }}>{pics.effects[i] ? <img src={pics.effects[i]} alt="" /> : <i className="venone" />}<span>{label}</span></button>)}
                </div>
                {fxClip.effect !== 'none' && <Slide name="ve-fx-power" label="Strength" min={0} max={100} step={1} value={Math.round(fxClip.power * 100)} show={`${Math.round(fxClip.power * 100)}`} onLive={(v) => patch(fxClip.id, { power: v / 100 })} onDone={done} />}
              </> : <p className="small muted">An effect belongs to one clip. Add a video or a photo, choose it in the timeline, and pick an effect here.</p>)}
              {tab === 'text' && <>
                <div className="vepresets">{TEXT_PRESETS.map(([id, label]) => <button key={id} className="secondary" name={`ve-text-${id}`} onClick={() => addText(id)}><Icon d={I.plus} size={15} /> {label}</button>)}</div>
                {text ? <>
                  <textarea name="ve-text" rows={text.kind === 'credits' ? 7 : 3} maxLength={2000} value={text.text} placeholder="Your text" onChange={(e) => patchT(text.id, { text: e.target.value })} onBlur={() => done()} />
                  {textKind === 'credits' && <p className="small muted">After an empty line, the next line is a small heading. The credits roll through the whole picture in the time they have: make them longer in the timeline to make them slower.</p>}
                  <div className="pechips">{FONTS.map(([id, label, css]) => <button key={id} className={`fxchip ${text.font === id ? 'on' : ''}`} name={`ve-font-${id}`} aria-pressed={text.font === id} style={{ fontFamily: css }} onClick={() => done(patchText(doc, text.id, { font: id }))}>{label}</button>)}<button className={`fxchip ${text.bold ? 'on' : ''}`} name="ve-bold" aria-pressed={text.bold} onClick={() => done(patchText(doc, text.id, { bold: !text.bold }))}><b>B</b></button></div>
                  <Slide name="ve-text-size" label="Size" min={15} max={300} step={1} value={Math.round(text.size * 1000)} show={`${Math.round(text.size * 1000)}`} onLive={(v) => patchT(text.id, { size: v / 1000 })} onDone={done} />
                  <span className="small">Colour</span>
                  <div className="perow">{TEXT_COLOURS.map((c) => <button key={c} className={`swatch ${text.color === c ? 'on' : ''}`} name={`ve-colour-${c.slice(1)}`} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => done(patchText(doc, text.id, { color: c }))} />)}</div>
                  <span className="small">{textKind === 'ticker' ? 'Band' : textKind === 'credits' ? 'Darken the picture' : 'Box behind it'}</span>
                  <div className="perow"><button className={`swatch venoc ${!text.box ? 'on' : ''}`} name="ve-box-none" aria-label="None" onClick={() => done(patchText(doc, text.id, { box: '' }))} />{TEXT_COLOURS.slice(1).map((c) => <button key={c} className={`swatch ${text.box === c ? 'on' : ''}`} name={`ve-box-${c.slice(1)}`} aria-label={`Box ${c}`} style={{ background: c }} onClick={() => done(patchText(doc, text.id, { box: c }))} />)}</div>
                  <span className="small">Line around the letters</span>
                  <div className="perow"><button className={`swatch venoc ${!text.outline ? 'on' : ''}`} name="ve-outline-none" aria-label="None" onClick={() => done(patchText(doc, text.id, { outline: '' }))} />{TEXT_COLOURS.slice(0, 4).map((c) => <button key={c} className={`swatch ${text.outline === c ? 'on' : ''}`} name={`ve-outline-${c.slice(1)}`} aria-label={`Line ${c}`} style={{ background: c }} onClick={() => done(patchText(doc, text.id, { outline: c }))} />)}</div>
                  {textKind === 'text' && <><span className="small">How it appears</span><div className="pechips">{TEXT_ANIMS.map(([id, label]) => <button key={id} className={`fxchip ${text.anim === id ? 'on' : ''}`} name={`ve-anim-${id}`} aria-pressed={text.anim === id} onClick={() => done(patchText(doc, text.id, { anim: id }))}>{label}</button>)}</div></>}
                  {textKind === 'ticker' && <Slide name="ve-ticker-speed" label="Speed" min={5} max={150} step={1} value={Math.round(text.speed * 100)} show={`${Math.round(text.speed * 100)}`} onLive={(v) => patchT(text.id, { speed: v / 100 })} onDone={done} />}
                  <Slide name="ve-text-dur" label="Stays for" min={0.2} max={Math.max(20, Math.ceil(text.dur))} step={0.1} value={text.dur} show={`${text.dur.toFixed(1)} s`} onLive={(v) => patchT(text.id, { dur: v })} onDone={done} />
                  <button className="secondary" name="ve-text-remove" onClick={remove}>Remove this text</button>
                </> : <p className="small muted">Add a title, a caption, a name plate, a typed line, credits that roll upwards or a ticker that runs along the picture. It appears where the playhead stands; drag it in the picture to move it.</p>}
              </>}
              {err && <p className="error small" role="alert">{err}</p>}
              {note && <p className="small muted" role="status" data-venote>{note}</p>}
            </div>
          </div>
          <div className="vework">
            <div className="pestage vestage" ref={stage}>
              <div className="pefit" style={{ width: fitW, height: fitH }}><canvas ref={onCanvas} data-vecanvas onPointerDown={onPicture} /></div>
              {(busy || making) && <div className="pesay" role="status">{making ? `Making the video: ${Math.round((t / Math.max(0.01, total)) * 100)}%` : busy}</div>}
            </div>
            <div className="vebar">
              <button className="round veplay" name="ve-play" aria-label={playing ? 'Pause' : 'Play'} disabled={making || !total} onClick={toggle}><Icon d={playing ? I.pause : I.play} /></button>
              <output className="vetime" data-vetime>{clock(t)} / {clock(total)}</output>
              <span className="grow" />
              <button className="round flat" name="ve-split" aria-label="Cut at the playhead" title="Cut at the playhead (S)" disabled={making} onClick={split}><Icon d={D.split} /></button>
              <button className="round flat" name="ve-copy" aria-label="Copy the clip" title="Copy the clip" disabled={making || sel?.k !== 'clip'} onClick={copy}><Icon d={D.copy} /></button>
              <button className="round flat" name="ve-remove" aria-label="Remove" title="Remove (Delete)" disabled={making || !sel} onClick={remove}><Icon d={I.trash} /></button>
              <button className="round flat" name="ve-zoom-out" aria-label="Show more of the film" title="Show more of the film" disabled={pps <= 8} onClick={() => setPps((v) => Math.max(8, v / 1.5))}><Icon d={D.minus} /></button>
              <button className="round flat" name="ve-zoom-in" aria-label="Show the film closer" title="Show the film closer" disabled={pps >= 400} onClick={() => setPps((v) => Math.min(400, v * 1.5))}><Icon d={I.plus} /></button>
            </div>
            <div className="veline" ref={scroller} data-pps={pps.toFixed(2)}>
              <div className="vetracks" style={{ width: width + GUTTER }}>
                <div className="veruler" onPointerDown={scrub}>{ticks.map((v) => <i key={v} style={{ left: GUTTER + v * pps }}>{clock(v, false)}</i>)}</div>
                <div className="verow text" data-row="text" style={{ height: laneCount * 28 + 4 }} onPointerDown={scrub}>
                  <span className="velabel" title="Texts"><Icon d={D.text} size={16} /></span>
                  {doc.texts.map((x) => { const on = sel?.k === 'text' && sel.id === x.id; return (
                    <div key={x.id} className={`veclip textitem ${x.kind} ${on ? 'on' : ''}`} data-text={x.id} data-kind={x.kind} data-start={x.at.toFixed(3)} style={{ left: GUTTER + x.at * pps, width: Math.max(6, x.dur * pps), top: 2 + (rows.get(x.id) ?? 0) * 28 }} onPointerDown={(e) => { drag({ k: 'text', id: x.id }, 'move')(e); setTab('text'); }}>
                      <span>{x.kind === 'credits' ? '≡ ' : x.kind === 'ticker' ? '⇠ ' : ''}{x.text.split('\n')[0] || 'Text'}</span>
                      {on && <><i className="vegrip l" data-grip="l" onPointerDown={drag({ k: 'text', id: x.id }, 'l')} /><i className="vegrip r" data-grip="r" onPointerDown={drag({ k: 'text', id: x.id }, 'r')} /></>}
                    </div>
                  ); })}
                </div>
                <div className="verow video" data-row="over" onPointerDown={scrub}><span className="velabel" title="Track 2: over the film">2</span><div className="velane">{doc.over.map((c) => block(c, 'over', c.at))}</div></div>
                <div className="verow video" data-row="main" onPointerDown={scrub}>
                  <span className="velabel" title="Track 1: the film">1</span>
                  <div className="velane">
                    {placed.map((m) => block(m.clip, 'main', m.start))}
                    {placed.slice(1).map((m) => <button key={`cut-${m.clip.id}`} className={`vecut ${m.clip.trans ? 'has' : ''} ${sel?.k === 'cut' && sel.id === m.clip.id ? 'on' : ''}`} name="ve-cut" data-cut={m.clip.id} data-trans={m.clip.trans?.id ?? ''} aria-label={m.clip.trans ? `Transition: ${TRANSITIONS.find((x) => x[0] === m.clip.trans!.id)?.[1]}` : 'Choose a transition'} title={m.clip.trans ? `Transition: ${TRANSITIONS.find((x) => x[0] === m.clip.trans!.id)?.[1]}` : 'Choose a transition'} style={{ left: (m.start + m.lead / 2) * pps }} onPointerDown={(e) => e.stopPropagation()} onClick={() => { setSel({ k: 'cut', id: m.clip.id }); setTab('trans'); setSheet(true); }}><Icon d={D.trans} size={14} /></button>)}
                    {!doc.main.length && <button className="veempty" name="ve-add-first" onPointerDown={(e) => e.stopPropagation()} onClick={() => browse('main')}>+ Add a video or a photo</button>}
                  </div>
                </div>
                <div className="verow sound" data-row="audio" onPointerDown={scrub}><span className="velabel" title="Sound"><Icon d={D.note} size={16} /></span><div className="velane">{doc.audio.map((c) => block(c, 'audio', c.at))}{!doc.audio.length && <button className="veempty" name="ve-add-sound" onPointerDown={(e) => e.stopPropagation()} onClick={() => browse('audio')}>+ Music or sound</button>}</div></div>
                <i className="vehead" data-vehead style={{ left: GUTTER + t * pps }} />
              </div>
            </div>
          </div>
        </div>
        {picker}
      </div>
      {asking && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAsking(false); }}>
          <div className="modal pesavebox" role="dialog" aria-label="Export the video" onClick={(e) => e.stopPropagation()}>
            <header><b>Export the video</b><button className="round flat" aria-label="Close" onClick={() => setAsking(false)}><Icon d={I.close} /></button></header>
            <div className="body">
              {kind ? <>
                <div className="peseg">{QUALITIES.map(([id, label]) => <button key={id} type="button" name={`ve-quality-${id}`} className={quality === id ? 'on' : ''} onClick={() => setQuality(id)}>{label}</button>)}</div>
                <p className="small muted" data-outsize>{outSize[0]} × {outSize[1]} pixels, {clock(total)} long, as {kind[1] === 'mp4' ? 'MP4' : 'WebM'}.{kind[1] !== 'mp4' && ' This browser records WebM; Convert in Apps makes an MP4 of it.'}</p>
                <p className="small muted">The film is played once from beginning to end and recorded, so this takes as long as the film is. Keep this window in front until it is done.</p>
                <button name="ve-make" onClick={() => void make()}>Make the video</button>
              </> : <p className="error small" role="alert">This browser cannot record a video. A current Chrome, Edge, Firefox or Safari can.</p>}
            </div>
          </div>
        </div>
      )}
      {making && <div className="vemaking" onClick={(e) => e.stopPropagation()}><progress max={1} value={total ? t / total : 0} /><button className="danger" name="ve-stop" onClick={() => player.current?.stopRecording()}>Stop</button></div>}
      {made && (
        <div className="backdrop top" onClick={(e) => e.stopPropagation()}>
          <div className="modal pesavebox vemade" role="dialog" aria-label="Your video is ready" data-made={made.name} data-made-bytes={made.size} onClick={(e) => e.stopPropagation()}>
            <header><b>Your video is ready</b><button className="round flat" aria-label="Close" onClick={closeMade}><Icon d={I.close} /></button></header>
            <div className="body">
              <video src={madeUrl} controls playsInline />
              <p className="small muted">{made.name}, {(made.size / 1_048_576).toFixed(1)} MB</p>
              {err && <p className="error small" role="alert">{err}</p>}
              <button name="ve-save" onClick={() => void save()}>Save to this device</button>
              {disk.on && <button className="secondary" name="ve-save-disk" onClick={() => void onDisk()}>Save to the Disk</button>}
              {Send && <button className="secondary" name="ve-send" onClick={() => setToSend(made)}>Send to a chat</button>}
            </div>
          </div>
        </div>
      )}
      {leaving && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setLeaving(null); }}>
          <div className="modal confirm" role="dialog" onClick={(e) => e.stopPropagation()}>
            <b>Leave this film?</b>
            <p className="small muted">The film is not kept here. Export it first if you want the video; your own files stay as they are.</p>
            <button className="danger" name="ve-leave" onClick={leaveNow}>Leave</button>
            <button className="secondary" name="ve-stay" onClick={() => setLeaving(null)}>Stay</button>
          </div>
        </div>
      )}
      {about && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setAbout(false); }}>
          <div className="modal peabout" role="dialog" aria-label="About VideoEdit" onClick={(e) => e.stopPropagation()}>
            <header><b>About VideoEdit</b><button className="round flat" aria-label="Close" onClick={() => setAbout(false)}><Icon d={I.close} /></button></header>
            <div className="body">
              <p>Your videos, photos and music are worked on in this browser and go to no server. The files you opened are never changed: Export makes a new video.</p>
              <p><b>Track 1</b> is the film: its clips stand in a row. Drag a clip to another place, drag its ends to shorten it, and cut it at the playhead. <b>Track 2</b> lies over the film, small in a corner or as large as the picture.</p>
              <p><b>Transitions</b> lie between two clips of track 1: press the sign between them. <b>Effects</b> belong to one clip. <b>Text</b> has titles, captions, credits that roll upwards and a ticker.</p>
              <p>Keys: Space plays, S cuts, Delete removes, the arrows step through the frames, Ctrl+Z takes a step back.</p>
              <p className="small muted">The film is not kept after you close the window. Which files a browser can play differs: MP4 with H.264 and WebM work nearly everywhere.</p>
            </div>
          </div>
        </div>
      )}
      {toSend && Send && <div onClick={(e) => e.stopPropagation()}><Send file={toSend} onClose={() => setToSend(null)} onSent={(chat) => { setToSend(null); setNote(`Sent to ${chat}`); closeMade(); }} /></div>}
      {disk.window}
    </div>
  );
}
