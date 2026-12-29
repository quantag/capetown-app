// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { fameDone } from '../lib/fame';
import { sfx } from '../lib/gameSound';
import type { DuelRun } from '../lib/games/duel';
import { BOARDS, BOOK_MAX, CATS, CAT_NAME, COLOUR, COLOURS, FIT, H, MAX_ITEMS, PATTERNS, PIECES, ROUNDS, SECS, SHOW_MAX, S_MAX, S_MIN, THEMES, W, WHOLE, emptyLook, judge, lay, loadFashion, newShow, pieceOf, saveFashion, showFor, showFrom, showSum, type Cat, type FashionState, type Item, type Look, type Show, type Verdict } from '../lib/games/fashion';
import { keyOf } from '../lib/games/keys';
import { isGuest, needAccount } from '../lib/guest';
import { keepFile } from '../lib/keepFile';
import { G, GameHead, Lbl } from './GameKit';
import { BoardArt, PieceArt } from './fashionArt';
import { I, Icon } from './icons';
import { withRules } from './Rules';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** A press this near to the middle of a thing (in board units) takes it, also where its drawing has a hole. */
const REACH = 44, STEPS = 60;
type Tab = Cat | 'boards';
const TABS: Tab[] = [...CATS, 'boards'];
/** The sign of each part of the wardrobe is one of its pieces, small. */
const SIGN: Record<Cat, [string, number]> = { tops: ['tee', 15], skirts: ['pleat', 20], pants: ['jeans', 16], dresses: ['sundress', 11], coats: ['trench', 6], shoes: ['heels', 9], bags: ['handbag', 18], jewels: ['ring', 14], extras: ['sunhat', 1], hair: ['waves', 7], beauty: ['lipstick', 9] };
const S = {
  dye: <path d="M12 3.500c4 5 6 7.800 6 10.700a6 6 0 0 1-12 0c0-2.900 2-5.700 6-10.700zM9 14.500a3 3 0 0 0 3 3" />,
  less: <><circle cx="11" cy="11" r="7" /><path d="M8 11h6M16.500 16.500 21 21" /></>,
  more: <><circle cx="11" cy="11" r="7" /><path d="M8 11h6M11 8v6M16.500 16.500 21 21" /></>,
  turn: <path d="M20 12a8 8 0 1 1-2.600-5.900M20 4v4.500h-4.500" />,
  flip: <path d="M12 3v18M9 7 3.500 17H9zM15 7l5.500 10H15z" />,
  front: <><rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" /><path d="M6 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1" /></>,
  back: <><rect x="4" y="4" width="11" height="11" rx="2" /><path d="M18 9h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-1" fill="currentColor" /></>,
  redo: <path d="m16 5 4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />,
  heart: <path d="M12 20C4 14.500 3 10.500 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500c0 2-1 6-9 11.500z" />,
  clock: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.500 2M9 2.500h6" /></>,
  hanger: <path d="M12 8.500c0-1.500 2-1.700 2-3.500a2 2 0 0 0-4 0M12 8.500 3 16c-.8.800-.3 2 .8 2h16.400c1.100 0 1.600-1.200.8-2z" />,
};

const Art = memo(PieceArt);
const Board = memo(BoardArt);
/** One piece as a small picture of its own. */
const Thumb = memo(function Thumb({ id, c, p }: { id: string; c?: number; p?: number }) {
  const q = pieceOf(id)!;
  return <svg viewBox={`-3 -3 ${q.w + 6} ${q.h + 6}`} aria-hidden="true"><Art id={id} c={c ?? q.c} p={p ?? q.p} /></svg>;
});
const place = (i: Item) => { const q = pieceOf(i.k)!, k = q.k * i.s; return `translate(${i.x} ${i.y}) rotate(${i.r}) scale(${i.f ? -k : k} ${k}) translate(${-q.w / 2} ${-q.h / 2})`; };
/** An outfit on its board, as a picture. */
const LookArt = memo(function LookArt({ look, label }: { look: Look; label?: string }) {
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label ?? 'An outfit'}><Board n={look.board} />{look.items.map((i, n) => <g key={n} transform={place(i)}><Art id={i.k} c={i.c} p={i.p} /></g>)}</svg>;
});
const Stars = ({ n }: { n: number }) => <span className="fsstars" role="img" aria-label={`${n} of 5 stars`} data-stars={n}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= n ? 'on' : ''} style={{ animationDelay: `${k * 0.12}s` }} />)}</span>;

/** The outfit as a PNG file, twice the size of the board. */
async function picture(svg: SVGSVGElement): Promise<Blob> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll('[data-frame]').forEach((e) => e.remove());
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', String(W * 2)); copy.setAttribute('height', String(H * 2)); copy.removeAttribute('class'); copy.removeAttribute('style');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const im = new Image(); im.src = url; await im.decode();
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
    cv.getContext('2d')!.drawImage(im, 0, 0, cv.width, cv.height);
    return await new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('No picture'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

type Screen = 'home' | 'show' | 'free' | 'final' | 'book';

/**
 * Fashion, the outfit game for one player (wardrobe, themes, jury and storage in lib/games/fashion.ts, the drawings in
 * ./fashionArt.tsx). A show is three themes with a clock; dressing freely has neither clock nor jury. Nothing leaves
 * the device except the points of a show, for the hall of fame, when the player joined it.
 *
 * As a challenge (`duel`): the seed names the three themes, the same for everyone; the result is the points of the show.
 */
function FashionGame({ onClose, duel, onChallenge }: { onClose: () => void; duel?: DuelRun; onChallenge?: (opt: string) => void }) {
  const st = useRef<FashionState | null>(null);
  const [, setTick] = useState(0);
  const draw = () => setTick((n) => n + 1);
  const [screen, setScreen] = useState<Screen>(duel ? 'show' : 'home');
  const at = useRef<Screen>(screen); at.current = screen;
  const [tab, setTab] = useState<Tab>('tops');
  const [sel, setSel] = useState(-1);
  const pick = useRef(-1); pick.current = sel;
  /** The panel shows the dyes of the chosen piece instead of the wardrobe. */
  const [dye, setDye] = useState(false);
  const [note, setNote] = useState('');
  const [ask, setAsk] = useState<{ text: string; yes: string; go: () => void } | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [record, setRecord] = useState(false);
  /** The chosen page of the lookbook, by the time it was kept: its position changes when outfits come from another device. */
  const [seen, setSeen] = useState(0);
  const past = useRef<Look[]>([]), ahead = useRef<Look[]>([]);
  const sent = useRef(false);
  const svg = useRef<SVGSVGElement>(null), grid = useRef<HTMLDivElement>(null);
  // One write after the other, so that an older state can never land on top of a newer one.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const show = () => st.current?.show ?? null;
  const dressing = () => at.current === 'free' || (at.current === 'show' && show()?.phase === 'dress');
  const look = (): Look => (at.current === 'free' ? st.current?.free : show()?.look) ?? emptyLook();
  const keep = () => {
    const s = st.current; if (!s) return;
    if (duel) { if (!sent.current && s.show) duel.save(s.show); return; }
    saving.current = saving.current.then(async () => { const was = s.book; await saveFashion(s); if (s.book.length !== was.length || s.book.some((b, n) => b !== was[n])) draw(); }).catch(() => {});
  };
  const put = (l: Look) => { const s = st.current; if (!s) return; if (at.current === 'free') s.free = l; else if (s.show) s.show.look = l; };
  /** The outfit changes; the one before can be brought back with Undo. */
  const change = (l: Look, chosen = pick.current) => {
    if (!dressing()) return;
    past.current.push(look()); if (past.current.length > STEPS) past.current.shift();
    ahead.current = []; put(l); setSel(chosen); setNote(''); keep(); draw();
  };
  const back = (from: Look[], to: Look[]) => { if (!dressing() || !from.length) return; to.push(look()); put(from.pop()!); setSel(-1); setDye(false); sfx('undo'); keep(); draw(); };
  const undo = () => back(past.current, ahead.current), redo = () => back(ahead.current, past.current);
  const edit = (f: (i: Item) => Item | null, sound: 'tap' | 'turn' | 'undo' | 'flip' = 'tap') => {
    const l = look(), n = pick.current, i = l.items[n]; if (!i || !dressing()) return;
    const j = f(i); sfx(sound);
    if (!j) { setDye(false); change({ ...l, items: l.items.filter((_, k) => k !== n) }, -1); return; }
    change({ ...l, items: l.items.map((x, k) => (k === n ? j : x)) });
  };
  const toLayer = (end: boolean) => { const l = look(), i = l.items[pick.current]; if (!i) return; const rest = l.items.filter((x) => x !== i); sfx('flip'); change({ ...l, items: end ? [...rest, i] : [i, ...rest] }, end ? rest.length : 0); };
  const wear = (id: string) => {
    if (!dressing()) return;
    const l = look(), on = l.items.findIndex((i) => i.k === id);
    // A second press takes the piece off the board again.
    if (on >= 0) { sfx('undo'); change({ ...l, items: l.items.filter((_, k) => k !== on) }, -1); return; }
    const n = lay(l, id);
    if (!n) { sfx('nope'); setNote(`The board is full: ${MAX_ITEMS} things are the most.`); return; }
    sfx('place'); change(n, n.items.findIndex((i) => i.k === id));
  };
  const fresh = () => { past.current = []; ahead.current = []; setSel(-1); setDye(false); setNote(''); setTab('tops'); setAsk(null); };
  const go = (s: Screen) => { at.current = s; fresh(); setScreen(s); };

  // ---- the show ----
  const begin = () => { const s = st.current; if (!s || duel) return; sfx('start'); s.show = newShow(Math.random); setVerdict(null); go('show'); keep(); };
  const open = () => { const h = show(); if (!h || h.phase !== 'card') return; sfx('start'); h.phase = 'dress'; h.left = SECS; h.look = emptyLook(); fresh(); keep(); draw(); };
  const done = () => {
    const h = show(); if (!h || h.phase !== 'dress' || at.current !== 'show') return;
    const v = judge(THEMES[h.themes[h.round]], h.look, h.left);
    h.phase = 'judged'; h.pts.push(v.sum); h.hung.push(h.look); fresh(); setVerdict(v);
    sfx(v.stars >= 4 ? 'level' : v.stars >= 2 ? 'score' : 'undo');
    duel?.live?.(showSum(h)); keep(); draw();
  };
  const onward = () => {
    const s = st.current, h = s?.show; if (!s || !h || h.phase !== 'judged') return;
    setVerdict(null);
    if (h.round + 1 < ROUNDS) { h.round++; h.phase = 'card'; h.look = emptyLook(); h.left = SECS; sfx('flip'); fresh(); keep(); draw(); return; }
    const sum = showSum(h);
    ended.current = h; s.show = null;
    if (duel) { if (!sent.current) { sent.current = true; duel.finish({ v: sum }); } }
    else { setRecord(sum > s.best); if (sum > s.best) s.best = sum; keep(); fameDone('fashion', '', sum); }
    go('final'); sfx('win');
  };
  /** The show that has just ended, for the last page. */
  const ended = useRef<Show | null>(null);
  const store = (l: Look, name: string, stars: number) => {
    const s = st.current; if (!s || !l.items.length) return;
    if (s.book.length >= BOOK_MAX) { sfx('nope'); setNote(`The lookbook is full: ${BOOK_MAX} outfits. Take one out first.`); return; }
    s.book.unshift({ look: l, name, stars, at: Date.now() }); sfx('star'); setNote('Kept in your lookbook.'); keep(); draw();
  };
  const isKept = (l: Look) => !!st.current?.book.some((b) => b.look === l);
  const save = (node: SVGSVGElement | null, name: string) => {
    if (!node) return;
    if (isGuest()) { void needAccount('Saving the picture of an outfit works with a free GateCape account.'); return; }
    picture(node).then((b) => keepFile(b, `${name.replace(/[^\w -]+/g, '').trim() || 'Outfit'}.png`)).then(() => sfx('score')).catch(() => setNote('The picture could not be made.'));
  };

  useEffect(() => {
    let live = true;
    if (duel) {
      st.current = { best: 0, book: [], gone: [], free: emptyLook(), show: null };
      const want = showFor(duel.seed), old = showFrom(duel.saved);
      const h = old && old.themes.join() === want.themes.join() ? old : want;
      st.current.show = h;
      if (h.phase === 'judged') setVerdict(judgedAgain(h));
      draw();
    } else loadFashion().then((s) => { if (live) { st.current = s; draw(); } });
    if (import.meta.env.DEV) (window as unknown as { __fashion?: unknown }).__fashion = { st, draw, look };
    return () => { live = false; keep(); };
  }, []);

  // The clock runs only while a show is being dressed for and the app is on screen.
  const end = useRef(done); end.current = done;
  useEffect(() => {
    const t = window.setInterval(() => {
      const h = show();
      if (!h || h.phase !== 'dress' || at.current !== 'show' || document.visibilityState !== 'visible') return;
      h.left = Math.max(0, h.left - 1);
      if (!h.left) { end.current(); return; }
      if (h.left <= 10) sfx('dot');
      if (h.left % 5 === 0) keep();
      draw();
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const act = useRef({ undo, redo, edit, change }); act.current = { undo, redo, edit, change };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!dressing() || e.isComposing || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = keyOf(e), a = act.current;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (k === 'z') { e.preventDefault(); if (e.shiftKey) a.redo(); else a.undo(); } else if (k === 'y') { e.preventDefault(); a.redo(); } return; }
      if (e.altKey || pick.current < 0) return;
      const step = e.shiftKey ? 2 : 10;
      const f: Record<string, () => void> = {
        ArrowLeft: () => a.edit((i) => ({ ...i, x: clamp(i.x - step, 0, W) })), ArrowRight: () => a.edit((i) => ({ ...i, x: clamp(i.x + step, 0, W) })),
        ArrowUp: () => a.edit((i) => ({ ...i, y: clamp(i.y - step, 0, H) })), ArrowDown: () => a.edit((i) => ({ ...i, y: clamp(i.y + step, 0, H) })),
        '+': () => size(1.1), '=': () => size(1.1), '-': () => size(1 / 1.1), r: () => turn(e.shiftKey ? -15 : 15), Delete: () => a.edit(() => null, 'undo'), Backspace: () => a.edit(() => null, 'undo'),
      };
      if (f[k]) { e.preventDefault(); f[k](); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const size = (k: number) => act.current.edit((i) => ({ ...i, s: clamp(+(i.s * k).toFixed(3), S_MIN, S_MAX) }));
  const turn = (d: number) => act.current.edit((i) => ({ ...i, r: (i.r + d) % 360 }), 'turn');

  // ---- fingers and mouse on the board: one moves a thing, a second one turns and sizes it ----
  const hand = useRef<{ n: number; was: Look; ids: Map<number, [number, number]>; from: Item; x: number; y: number; far?: number; ang?: number; moved: boolean; tapped: boolean } | null>(null);
  const spot = (e: { clientX: number; clientY: number }): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H]; };
  const regrip = () => {
    const g = hand.current; if (!g) return;
    const p = [...g.ids.values()]; g.from = look().items[g.n];
    g.x = p.reduce((a, q) => a + q[0], 0) / p.length; g.y = p.reduce((a, q) => a + q[1], 0) / p.length;
    if (p.length > 1) { g.far = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]); g.ang = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]); }
  };
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dressing() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const q = spot(e), g = hand.current;
    if (g) { if (g.ids.size < 2) { g.ids.set(e.pointerId, q); svg.current?.setPointerCapture(e.pointerId); regrip(); } return; }
    const l = look();
    let n = Number((e.target as Element).closest('[data-i]')?.getAttribute('data-i') ?? -1);
    if (n < 0) { let far = REACH; l.items.forEach((i, k) => { const d = Math.hypot(i.x - q[0], i.y - q[1]); if (d < far) { far = d; n = k; } }); }
    if (n < 0) { setSel(-1); setDye(false); return; }
    svg.current?.setPointerCapture(e.pointerId);
    hand.current = { n, was: l, ids: new Map([[e.pointerId, q]]), from: l.items[n], x: q[0], y: q[1], moved: false, tapped: pick.current === n };
    if (pick.current !== n) sfx('pick');
    setSel(n); pick.current = n; setNote('');
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = hand.current; if (!g || !g.ids.has(e.pointerId) || !dressing()) return;
    g.ids.set(e.pointerId, spot(e));
    const p = [...g.ids.values()], x = p.reduce((a, q) => a + q[0], 0) / p.length, y = p.reduce((a, q) => a + q[1], 0) / p.length;
    if (!g.moved && p.length < 2 && Math.hypot(x - g.x, y - g.y) < 4) return;
    g.moved = true;
    const i: Item = { ...g.from, x: clamp(g.from.x + x - g.x, 0, W), y: clamp(g.from.y + y - g.y, 0, H) };
    if (p.length > 1 && g.far) {
      i.s = clamp(g.from.s * Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) / g.far, S_MIN, S_MAX);
      i.r = (g.from.r + (Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) - g.ang!) * 180 / Math.PI) % 360;
    }
    const l = look(); put({ ...l, items: l.items.map((o, k) => (k === g.n ? i : o)) }); draw();
  };
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = hand.current; if (!g || !g.ids.delete(e.pointerId)) return;
    if (g.ids.size) { regrip(); return; }
    hand.current = null;
    if (!dressing()) return;
    if (g.moved) { const now = look(); put(g.was); change(now, g.n); }
    // A second press on the same thing opens its dyes.
    else if (g.tapped) setDye((d) => !d);
  };

  const s = st.current, h = show(), l = look(), item = l.items[sel];
  const page = s?.book.find((b) => b.at === seen);
  const theme = h ? THEMES[h.themes[h.round]] : null;
  const live = screen === 'free' || (screen === 'show' && h?.phase === 'dress');
  const showPhase = screen === 'show' ? h?.phase : undefined;
  useEffect(() => { grid.current?.scrollTo(0, 0); }, [tab, dye]);

  const board = (
    <div className="garea fsarea"><div className="gfield fsfield">
      <svg ref={svg} className="fsboard" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`The board with ${l.items.length} things`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <Board n={l.board} />
        {l.items.map((i, n) => <g key={i.k} data-i={n} data-k={i.k} transform={place(i)}><Art id={i.k} c={i.c} p={i.p} /></g>)}
        {item && live && (() => { const q = pieceOf(item.k)!, k = q.k * item.s; return <g data-frame transform={`translate(${item.x} ${item.y}) rotate(${item.r})`} pointerEvents="none"><rect x={-q.w * k / 2 - 5} y={-q.h * k / 2 - 5} width={q.w * k + 10} height={q.h * k + 10} rx="10" fill="none" stroke="#fff" strokeWidth="5" strokeOpacity=".8" /><rect x={-q.w * k / 2 - 5} y={-q.h * k / 2 - 5} width={q.w * k + 10} height={q.h * k + 10} rx="10" fill="none" stroke="#d13f86" strokeWidth="2.200" strokeDasharray="7 5" /></g>; })()}
        {!l.items.length && live && <g pointerEvents="none" className="fsempty"><text x={W / 2} y={H / 2 - 6}>Pick something</text><text x={W / 2} y={H / 2 + 22}>from the wardrobe</text></g>}
      </svg>
    </div></div>
  );
  const small = (name: string, label: string, d: ReactNode, f: () => void, off = false, on = false) => <button type="button" name={name} aria-label={label} title={label} disabled={off} aria-pressed={on || undefined} className={on ? 'on' : ''} onClick={f}><Icon d={d} size={20} stroke={2} /></button>;
  const tools = (
    <div className="fstools" role="toolbar" aria-label="The chosen piece">
      {small('fs-undo', 'Undo', G.undo, undo, !past.current.length)}{small('fs-redo', 'Redo', S.redo, redo, !ahead.current.length)}
      <i />
      {small('fs-dye', 'Dye it', S.dye, () => { sfx('tap'); setDye(!dye); }, !item, dye)}
      {small('fs-less', 'Smaller', S.less, () => size(1 / 1.15), !item)}{small('fs-more', 'Larger', S.more, () => size(1.15), !item)}
      {small('fs-turn', 'Turn it', S.turn, () => turn(15), !item)}
      {small('fs-off', 'Take it off', I.trash, () => edit(() => null, 'undo'), !item)}
    </div>
  );
  const panel = (
    <div className="fspanel">
      <nav className="fscats" aria-label="The wardrobe">
        {TABS.map((c) => <button key={c} type="button" name={`fs-cat-${c}`} className={!dye && tab === c ? 'on' : ''} aria-pressed={!dye && tab === c} onClick={() => { sfx('tap'); setTab(c); setDye(false); }}>
          {c === 'boards' ? <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Board n={4} /></svg> : <Thumb id={SIGN[c][0]} c={SIGN[c][1]} p={0} />}<span>{c === 'boards' ? 'Boards' : CAT_NAME[c]}</span>
        </button>)}
      </nav>
      <div className="fsgrid" ref={grid} data-panel={dye && item ? 'dye' : tab}>
        {dye && item ? (
          <div className="fsdye">
            <b>{pieceOf(item.k)!.name}</b>
            <div className="fsdyes" role="group" aria-label="Dyes">{COLOURS.map((c, n) => <button key={c.id} type="button" name={`fs-c-${c.id}`} aria-label={c.name} title={c.name} aria-pressed={item.c === n} className={item.c === n ? 'on' : ''} style={{ background: c.hex }} onClick={() => edit((i) => ({ ...i, c: n }))} />)}</div>
            <div className="fspats" role="group" aria-label="Patterns">{PATTERNS.map((p, n) => <button key={p} type="button" name={`fs-p-${n}`} aria-pressed={item.p === n} className={item.p === n ? 'on' : ''} onClick={() => edit((i) => ({ ...i, p: n }))}><Thumb id="tee" c={item.c} p={n} /><span>{p}</span></button>)}</div>
            <div className="fsmore">
              <button type="button" name="fs-flip" onClick={() => edit((i) => ({ ...i, f: !i.f }), 'flip')}><Lbl d={S.flip}>Mirror</Lbl></button>
              <button type="button" name="fs-front" onClick={() => toLayer(true)}><Lbl d={S.front}>To the front</Lbl></button>
              <button type="button" name="fs-back" onClick={() => toLayer(false)}><Lbl d={S.back}>To the back</Lbl></button>
            </div>
            <button type="button" className="secondary fsdone" name="fs-wardrobe" onClick={() => { sfx('tap'); setDye(false); }}>Back to the wardrobe</button>
          </div>
        ) : tab === 'boards' ? BOARDS.map((b, n) => <button key={b.id} type="button" name={`fs-board-${b.id}`} className={`fspiece fsbg${l.board === n ? ' on' : ''}`} aria-pressed={l.board === n} onClick={() => { sfx('flip'); change({ ...l, board: n }); }}><svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><Board n={n} /></svg><span>{b.name}</span></button>)
          : PIECES.filter((p) => p.cat === tab).map((p) => { const on = l.items.some((i) => i.k === p.id); return <button key={p.id} type="button" name={`fs-w-${p.id}`} className={`fspiece${on ? ' on' : ''}`} aria-pressed={on} onClick={() => wear(p.id)}><Thumb id={p.id} /><span>{p.name}</span></button>; })}
      </div>
    </div>
  );
  const status = <div className={`gstatus fsnote${note ? ' say' : ''}`} aria-live="polite" data-fsnote>{note || (item ? 'Drag it, size and turn it with two fingers or the buttons. Press it again to dye it.' : `${l.items.length} of ${MAX_ITEMS} things on the board.`)}</div>;

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal gamemodal fashion" onClick={(e) => e.stopPropagation()} data-duel={duel ? (screen === 'final' ? 'done' : 'play') : undefined} data-fashion={s ? (screen === 'show' ? h?.phase ?? '' : screen) : ''} data-round={h && screen === 'show' ? h.round + 1 : ''} data-items={l.items.length} data-left={h && screen === 'show' ? h.left : ''} data-theme={screen === 'show' ? theme?.id : undefined}>
        <GameHead game="fashion" fameOpt="" duel={!!duel} title="Fashion" about={<>A theme is given, and you have three minutes. Press a piece in the wardrobe and it lies on the board; press it again and it is gone. Drag it where you like, size and turn it, and give it any of {COLOURS.length} dyes and {PATTERNS.length} patterns. When you press Done the jury looks at three things: does it fit the theme ({FIT} points), is the outfit complete ({WHOLE}: something on top and below, shoes, and two kinds of small things), and do the colours go together ({COLOUR}: up to three, white, grey, black, cream, silver and gold do not count). A good outfit that is ready early brings a few points more. A show is three themes. Everything in the wardrobe is yours from the start, and there is nothing to buy. In Dress freely there is no clock and no jury. Your best show and your lookbook are kept on your devices, end-to-end encrypted.</>} onClose={onClose} />
        <div className="body">
          {!s ? null : screen === 'home' ? (
            <div className="fshome">
              <div className="fshero" aria-hidden="true"><LookArt look={HERO} /></div>
              <div className="fsmenu">
                <b>Three themes, three outfits, one jury</b>
                <span>{PIECES.length} things in the wardrobe, {COLOURS.length} dyes, and nothing to buy.</span>
                {s.show ? <button name="fs-goon" onClick={() => { sfx('start'); if (s.show!.phase === 'judged') setVerdict(judgedAgain(s.show!)); go('show'); }}><Lbl d={G.play}>Go on with your show</Lbl></button> : null}
                <button name="fs-new" className={s.show ? 'secondary' : ''} onClick={() => (s.show ? setAsk({ text: 'Begin a new show? The one you have begun is dropped.', yes: 'New show', go: begin }) : begin())}><Lbl d={S.hanger}>{s.show ? 'New show' : 'Start the show'}</Lbl></button>
                <button name="fs-free" className="secondary" onClick={() => { sfx('tap'); go('free'); }}><Lbl d={S.dye}>Dress freely</Lbl></button>
                <button name="fs-book" className="secondary" onClick={() => { sfx('tap'); setSeen(0); go('book'); }}><Lbl d={S.heart}>Lookbook{s.book.length ? ` (${s.book.length})` : ''}</Lbl></button>
                {onChallenge && <button name="fs-duel" className="secondary" onClick={() => onChallenge('')}><Lbl d={G.duel}>Challenge</Lbl></button>}
                {s.best > 0 && <span data-best={s.best}>Your best show: <b>{s.best}</b> of {SHOW_MAX} points</span>}
              </div>
            </div>
          ) : screen === 'book' ? (
            <>
              <div className="fsbook">
                {!s.book.length && <p className="muted">Nothing here yet. After a theme, or while you dress freely, press Keep and the outfit gets a page here.</p>}
                {s.book.map((b, n) => <button key={`${b.at}-${n}`} type="button" name={`fs-page-${n}`} className={seen === b.at ? 'on' : ''} aria-pressed={seen === b.at} onClick={() => { sfx('tap'); setSeen(seen === b.at ? 0 : b.at); }}><LookArt look={b.look} label={b.name} /><span>{b.name}</span>{b.stars > 0 && <Stars n={b.stars} />}</button>)}
              </div>
              <div className="gstatus" aria-live="polite">{note || (page ? page.name : s.book.length ? 'Choose an outfit.' : '')}</div>
              <div className="gameacts">
                <button name="fs-home" className="secondary" onClick={() => { sfx('tap'); go('home'); }}>Back</button>
                <button name="fs-again" className="secondary" disabled={!page} onClick={() => { const b = page; if (!b) return; const f = () => { s.free = { board: b.look.board, items: b.look.items.map((i) => ({ ...i })) }; keep(); go('free'); sfx('place'); }; if (s.free.items.length) setAsk({ text: 'Put this outfit on the free board? What lies there now is cleared.', yes: 'Put it there', go: f }); else f(); }}>Wear again</button>
                <button name="fs-picture" className="secondary" disabled={!page} onClick={(e) => { if (page) save((e.currentTarget.closest('.body')?.querySelector('.fsbook > button.on > svg') ?? null) as SVGSVGElement | null, page.name); }}>Picture</button>
                <button name="fs-drop" className="secondary" disabled={!page} onClick={() => setAsk({ text: 'Take this outfit out of your lookbook?', yes: 'Take it out', go: () => { s.book = s.book.filter((b) => b.at !== seen); s.gone = [seen, ...s.gone].slice(0, 200); setSeen(0); setAsk(null); sfx('undo'); keep(); draw(); } })}>Take out</button>
              </div>
            </>
          ) : screen === 'final' && ended.current ? (() => {
            const e = ended.current, sum = showSum(e);
            return (
              <div className="fsfinal">
                <b className="fsbig" data-sum={sum}>{sum} points</b>
                <span>{duel ? 'Your result is in the chat.' : record ? 'Your best show so far!' : sum >= 270 ? 'The hall stands and claps.' : sum >= 180 ? 'The front row wrote your name down.' : 'The next show is yours.'}</span>
                <div className="fshung">{e.hung.map((o, n) => <figure key={n}><LookArt look={o} label={THEMES[e.themes[n]].name} /><figcaption>{THEMES[e.themes[n]].name}<b>{e.pts[n]}</b></figcaption></figure>)}</div>
                <div className="gameacts">
                  {!duel && <button name="fs-new" className="gended" onClick={begin}><Lbl d={G.again}>New show</Lbl></button>}
                  {!duel && <button name="fs-home" className="secondary" onClick={() => { sfx('tap'); go('home'); }}>Back</button>}
                  {duel && <button name="duel-close" className="gended" onClick={onClose}>Back to the chat</button>}
                </div>
              </div>
            );
          })() : showPhase === 'card' && h && theme ? (
            <div className="fscard">
              <span className="small muted">Theme {h.round + 1} of {ROUNDS}</span>
              <b>{theme.name}</b>
              <p>{theme.brief}</p>
              {theme.colours && <span className="fsdots" aria-hidden="true">{theme.colours.map((c) => <i key={c} style={{ background: COLOURS.find((x) => x.id === c)!.hex }} />)}</span>}
              <span className="small">You have {SECS / 60} minutes. The clock begins with the button.</span>
              <button name="fs-open" onClick={open}><Lbl d={S.hanger}>Open the wardrobe</Lbl></button>
            </div>
          ) : showPhase === 'judged' && h && theme && verdict ? (
            <div className="fsjudged">
              <div className="fswall"><LookArt look={h.look} label={`Your outfit for ${theme.name}`} /></div>
              <div className="fssheet">
                <span className="small muted">{theme.name}</span>
                <Stars n={verdict.stars} />
                <b className="fsbig" data-sum={verdict.sum}>{verdict.sum} points</b>
                <dl>{([['Theme', verdict.theme, FIT], ['Complete', verdict.whole, WHOLE], ['Colours', verdict.colours, COLOUR]] as const).map(([w, v, m]) => <div key={w}><dt>{w}</dt><dd><i style={{ width: `${v / m * 100}%` }} /></dd><b>{v}/{m}</b></div>)}{verdict.quick > 0 && <div><dt>Ready early</dt><dd className="none" /><b>+{verdict.quick}</b></div>}</dl>
                <ul>{verdict.says.map((t) => <li key={t}>{t}</li>)}</ul>
                {note && <span className="small" aria-live="polite">{note}</span>}
                <div className="gameacts">
                  <button name="fs-next" onClick={onward}><Lbl d={G.play}>{h.round + 1 < ROUNDS ? 'Next theme' : 'To the result'}</Lbl></button>
                  {!duel && <button name="fs-keep" className="secondary" disabled={!h.look.items.length || isKept(h.look)} onClick={() => store(h.look, theme.name, verdict.stars)}><Lbl d={S.heart}>{isKept(h.look) ? 'Kept' : 'Keep'}</Lbl></button>}
                </div>
              </div>
            </div>
          ) : live ? (
            <div className="fsdress">
              {screen === 'show' && h && theme ? (
                <div className="fstop"><button type="button" className="fstheme" name="fs-brief" onClick={() => setNote(note === theme.brief ? '' : theme.brief)}><b>{theme.name}</b><Icon d={I.info} size={17} /></button><span className={`fsclock${h.left <= 20 ? ' late' : ''}`} data-clock><Icon d={S.clock} size={18} stroke={2.2} />{mmss(h.left)}</span></div>
              ) : <div className="fstop"><span className="fstheme"><b>Dress freely</b></span></div>}
              {board}{tools}{panel}{status}
              <div className="gameacts">
                {screen === 'show' ? <button name="fs-done" onClick={() => (l.items.length ? done() : setNote('The board is still empty.'))}><Lbl d={G.flag}>Done</Lbl></button> : <>
                  <button name="fs-home" className="secondary" onClick={() => { sfx('tap'); go('home'); }}>Back</button>
                  <button name="fs-clear" className="secondary" disabled={!l.items.length} onClick={() => { sfx('undo'); change({ ...l, items: [] }, -1); setDye(false); }}>Clear</button>
                  <button name="fs-picture" className="secondary" disabled={!l.items.length} onClick={() => save(svg.current, 'My outfit')}>Picture</button>
                  <button name="fs-keep" disabled={!l.items.length || isKept(l)} onClick={() => store(l, 'My outfit', 0)}>{isKept(l) ? 'Kept' : 'Keep'}</button>
                </>}
              </div>
            </div>
          ) : null}
        </div>
        {ask && <div className="gaboutwrap" onClick={() => setAsk(null)}><div className="gabout" role="alertdialog" aria-label={ask.text} onClick={(e) => e.stopPropagation()}><p>{ask.text}</p><div className="gameacts"><button name="fs-no" className="secondary" onClick={() => setAsk(null)}>No</button><button name="fs-yes" onClick={() => { const f = ask.go; setAsk(null); f(); }}>{ask.yes}</button></div></div></div>}
      </div>
    </div>
  );
}

/** The jury's words for a round that was judged before the window was closed (what being early brought is in the points). */
function judgedAgain(h: Show): Verdict { const v = judge(THEMES[h.themes[h.round]], h.look), sum = h.pts[h.round], base = v.theme + v.whole + v.colours; return { ...v, quick: Math.max(0, sum - base), sum }; }

/** The outfit on the first page. */
const HERO: Look = { board: 1, items: ([['trench', 82, 236, 1.05, -7, 6, 0], ['sundress', 212, 214, 1.12, 0, 9, 4], ['sunhat', 214, 62, 1.1, -6, 1, 0], ['heels', 316, 418, 1.05, 0, 9, 0], ['handbag', 330, 268, 1.05, 6, 8, 0], ['shades', 334, 158, 1, 8, 4, 0], ['pearls', 336, 72, 0.9, 0, 0, 0], ['lipstick', 60, 420, 0.9, -14, 9, 0], ['bow', 160, 410, 0.9, 8, 20, 2]] as const).map(([k, x, y, s, r, c, p]) => ({ k, x, y, s, r, c, p, f: false })) };

/** The game, with its rules on a scroll before the first time (ui/Rules.tsx). */
export const Fashion = withRules('fashion', FashionGame);
