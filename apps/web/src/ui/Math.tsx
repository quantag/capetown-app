// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { needAccount } from '../lib/guest';
import { hasFloat } from '../lib/math/expr';
import { HELP, Session, type Out } from '../lib/math/run';
import { text as lineOf, type D } from '../lib/math/show';
import { LINES_MAX, SHEETS_MAX, SHEET_CHARS, change, newId, read, type Kept, type Sheet } from '../lib/math/store';
import { MAX_LINE } from '../lib/math/parse';
import { onToolsArrived } from '../lib/tools/changed';
import { Full } from './Full';
import { MathGraph } from './MathGraph';
import { MathParts, MathView } from './MathView';
import { I, Icon } from './icons';
import './math.css';

/**
 * Math, a tool in Apps: a small mathematics lab. A line is typed and worked out on this device, with exact numbers:
 * equations are solved by formulas, expressions are multiplied out, factored, differentiated and integrated, and
 * functions are drawn. The lines of a worksheet build on each other (a = 3, then a^2), as in MATLAB.
 *
 * It is the same with an account and on the public page. There (`guest`) the worksheet is a draft in the browser;
 * keeping several worksheets asks for the sign-in.
 */
interface Cell { id: number; src: string; out: Out }
const S = {
  sheets: <><rect x="4.500" y="3.500" width="15" height="17" rx="2.500" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  help: <><circle cx="12" cy="12" r="8.500" /><path d="M9.700 9.500a2.400 2.400 0 1 1 3.500 2.100c-.800.500-1.200 1-1.200 1.900M12 16.700h.01" /></>,
  graph: <><path d="M4 4v16h16" /><path d="M6.500 16c2.500 0 3-9 5.500-9s3 6 6.500 6" /></>,
  run: <path d="M5 12h13M12.500 6l6 6-6 6" />,
};
/** What the row of signs above a phone's keyboard puts in: the signs that are hard to reach there. */
const KEYS: [string, string, string?][] = [['x', 'x'], ['y', 'y'], ['^', '^'], ['√', 'sqrt('], ['π', 'pi'], ['(', '('], [')', ')'], ['=', '='], ['/', '/'], ['*', '*'], [',', ', '], ['[', '['], [']', ']'], [';', '; '], ['e', 'e'], ['i', 'i'], ['∞', 'inf']];
const WORDS = ['solve(', 'diff(', 'int(', 'plot(', 'expand(', 'factor(', 'simplify(', 'limit(', 'N('];
const FIRST = ['x^2 - 5x + 6 = 0', 'diff(x^3 sin(x))', 'int(x e^x)', 'plot(sin(x), cos(x))', 'solve(2x + y = 7, x - y = 2)', 'factor(x^3 - 6x^2 + 11x - 6)'];
const nice = (s: string) => s.replace(/\*/g, '·').replace(/-/g, '−');
let cellIds = 0;

export default function MathTool({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [cells, setCells] = useState<Cell[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [panel, setPanel] = useState<'help' | 'sheets' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<{ name: string; text: string }[]>([]);
  const session = useRef(new Session()), here = useRef(true), field = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const lines = useRef<string[]>([]), turn = useRef(0), back = useRef<{ at: number; draft: string } | null>(null), openId = useRef<string | null>(null);
  openId.current = open;

  /** Works all lines out again from the top: after opening a worksheet, deleting a line, or a change from another device. */
  const replay = useCallback((all: string[]) => {
    const mine = ++turn.current, s = new Session(), out: Cell[] = [];
    lines.current = all; session.current = s;
    setBusy(all.length > 0);
    if (!all.length) { setCells([]); setNames([]); return; }
    let i = 0;
    // In small turns, so that a long worksheet does not hold the window still.
    const step = () => {
      if (mine !== turn.current || !here.current) return;
      const until = performance.now() + 40;
      while (i < all.length && performance.now() < until) { out.push({ id: ++cellIds, src: all[i], out: s.run(all[i]) }); i++; }
      if (i < all.length) { setTimeout(step, 0); return; }
      setCells(out); setNames(s.names()); setBusy(false);
    };
    step();
  }, []);
  const show = useCallback((k: Kept, want: string | null) => {
    const sheet = k.sheets.find((x) => x.id === want) ?? k.sheets.slice().sort((a, b) => b.at - a.at)[0] ?? null;
    setKept(k); setOpen(sheet?.id ?? null);
    if (JSON.stringify(sheet?.lines ?? []) !== JSON.stringify(lines.current) || !sheet) replay(sheet?.lines ?? []);
  }, [replay]);

  useEffect(() => {
    here.current = true;
    void read().then((k) => { if (here.current) show(k, null); });
    // Worksheets that another device of mine changed meanwhile.
    const off = onToolsArrived(() => { void read().then((k) => { if (here.current) show(k, openId.current); }); });
    return () => { here.current = false; off(); };
  }, [show]);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [cells.length, busy]);

  /** Keeps the lines of the open worksheet; the first line makes the worksheet. */
  const keep = useCallback((all: string[]) => {
    const id = openId.current ?? newId();
    if (!openId.current) { openId.current = id; setOpen(id); }
    void change((k) => {
      const s = k.sheets.find((x) => x.id === id);
      if (s) { s.lines = all; s.at = Date.now(); }
      else { let n = k.sheets.length + 1; while (k.sheets.some((x) => x.name === `Worksheet ${n}`)) n++; k.sheets.push({ id, name: `Worksheet ${n}`, lines: all, at: Date.now() }); }
    }).then((k) => { if (here.current) setKept(k); }, () => { if (here.current) setErr('This worksheet could not be kept on this device.'); });
  }, []);

  const run = (src = input) => {
    const line = src.trim();
    if (!line || busy) return;
    setErr(null);
    if (line.length > MAX_LINE) { setErr(`A line can have ${MAX_LINE} characters at most.`); return; }
    if (/^help\s*$/.test(line)) { setPanel('help'); setInput(''); return; }
    if (lines.current.length >= LINES_MAX || lines.current.reduce((n, l) => n + l.length, line.length) > SHEET_CHARS) { setErr(`A worksheet holds ${LINES_MAX} lines. Start a new one under Worksheets, or delete lines here.`); return; }
    const out = session.current.run(line), all = [...lines.current, line];
    lines.current = all; back.current = null;
    setCells((c) => [...c, { id: ++cellIds, src: line, out }]);
    setNames(session.current.names());
    setInput('');
    keep(all);
  };
  const dropLine = (at: number) => { const all = lines.current.filter((_, i) => i !== at); replay(all); keep(all); };
  const put = (s: string, whole = false) => {
    const el = field.current;
    if (whole || !el) { setInput(s); requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(s.length, s.length); }); return; }
    const a = el.selectionStart ?? input.length, b = el.selectionEnd ?? a, next = input.slice(0, a) + s + input.slice(b);
    setInput(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + s.length, a + s.length); });
  };
  /** Up and down walk through the lines typed before, as in a terminal. */
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); run(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const all = lines.current;
    if (!all.length) return;
    e.preventDefault();
    const b = back.current ?? { at: all.length, draft: input }, at = Math.max(0, Math.min(all.length, b.at + (e.key === 'ArrowUp' ? -1 : 1)));
    back.current = { at, draft: b.draft };
    setInput(at === all.length ? b.draft : all[at]);
  };

  const sheet = kept?.sheets.find((s) => s.id === open) ?? null;
  const sheets = () => { if (guest) { void needAccount('Keeping several worksheets works with a free GateCape account.'); return; } setPanel('sheets'); };
  const newSheet = () => {
    if ((kept?.sheets.length ?? 0) >= SHEETS_MAX) { setErr(`There can be ${SHEETS_MAX} worksheets. Delete one first.`); return; }
    const id = newId();
    void change((k) => { let n = k.sheets.length + 1; while (k.sheets.some((x) => x.name === `Worksheet ${n}`)) n++; k.sheets.push({ id, name: `Worksheet ${n}`, lines: [], at: Date.now() }); }).then((k) => { if (here.current) { show(k, id); setPanel(null); } });
  };
  const rename = (s: Sheet) => { const name = prompt('Name of the worksheet', s.name)?.replace(/\s+/g, ' ').trim().slice(0, 80); if (!name || name === s.name) return; void change((k) => { const x = k.sheets.find((y) => y.id === s.id); if (x) x.name = name; }).then((k) => { if (here.current) setKept(k); }); };
  const remove = (s: Sheet) => { if (!confirm(`Delete the worksheet "${s.name}"${s.lines.length ? ` with its ${s.lines.length === 1 ? 'line' : `${s.lines.length} lines`}` : ''}? This cannot be undone.`)) return; void change((k) => { k.sheets = k.sheets.filter((x) => x.id !== s.id); }).then((k) => { if (here.current) show(k, openId.current === s.id ? null : openId.current); }); };
  const clearAll = () => { if (!lines.current.length || !confirm('Delete all lines of this worksheet?')) return; replay([]); keep([]); };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal mathlab" role="dialog" aria-label="Math" data-math={!kept ? 'wait' : busy ? 'busy' : 'ready'} data-lines={cells.length} onClick={(e) => e.stopPropagation()}>
        <header>
          {panel && <button className="round flat" name="math-back" aria-label="Back" title="Back" onClick={() => setPanel(null)}><Icon d={I.back} /></button>}
          <b>{panel === 'help' ? 'What Math can do' : panel === 'sheets' ? 'Worksheets' : sheet && (kept?.sheets.length ?? 0) > 1 ? sheet.name : 'Math'}</b>
          {!panel && <>
            {cells.length > 0 && <button className="round flat" name="math-clear" aria-label="Delete all lines" title="Delete all lines" onClick={clearAll}><Icon d={I.trash} /></button>}
            <button className="round flat" name="math-sheets" aria-label="Worksheets" title="Worksheets" onClick={sheets}><Icon d={S.sheets} /></button>
            <button className="round flat" name="math-help" aria-label="What Math can do" title="What Math can do" onClick={() => setPanel('help')}><Icon d={S.help} /></button>
          </>}
          <Full app="math" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {panel === 'help' && <div className="body mhelp">
          <p>Type a line and press Enter. Fractions and roots stay exact; <code>N(…)</code> gives a decimal number. An equation is solved as it is written. A name keeps its value for the lines below: <code>a = 3</code>, then <code>a^2</code>. Multiplication needs no sign: <code>2x</code>, <code>3(x + 1)</code>, <code>x y</code>. Angles are in radians; <code>30 deg</code> is 30 degrees.</p>
          {HELP.map((g) => <section key={g.title}>
            <h4>{g.title}</h4>
            <div className="mhlist">{g.lines.map(([code, what]) => <button key={code} name="math-example" onClick={() => { setPanel(null); put(code, true); }}><code>{code}</code><span>{what}</span></button>)}</div>
          </section>)}
          <p className="small muted">Also: sin, cos, tan and their inverses, sinh, cosh, tanh, exp, ln, log10, log2, sqrt, abs, floor, ceil, round, factorial (5!), binomial, gcd, lcm, mod; pi, e, i and inf; <code>ans</code> for the last answer; <code>clear a</code> frees a name. Everything is worked out on your device.</p>
        </div>}
        {panel === 'sheets' && kept && <div className="body">
          <div className="mslist">{kept.sheets.slice().sort((a, b) => b.at - a.at).map((s) => <div key={s.id} className="msrow" data-sheet={s.name}>
            <button className="msopen" name="math-open" aria-current={s.id === open} onClick={() => { show(kept, s.id); setPanel(null); }}><span className="rowtitle">{s.name}</span><span className="small muted">{s.lines.length === 1 ? '1 line' : `${s.lines.length} lines`}{s.lines.length ? ` · ${nice(s.lines[s.lines.length - 1]).slice(0, 40)}` : ''}</span></button>
            <button className="round flat small" name="math-rename" aria-label={`Rename ${s.name}`} title="Rename" onClick={() => rename(s)}><Icon d={I.edit} size={18} /></button>
            <button className="round flat small" name="math-delete" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => remove(s)}><Icon d={I.trash} size={18} /></button>
          </div>)}</div>
          {!kept.sheets.length && <p className="muted">No worksheet yet. The first line you type starts one.</p>}
          <button name="math-new" onClick={newSheet}>New worksheet</button>
          <p className="small muted">Worksheets are the same on all your devices. They are sent between them encrypted; our server cannot read them.</p>
        </div>}
        {!panel && <>
          {names.length > 0 && <div className="mnames" aria-label="Names with a value">{names.map((n) => <button key={n.name} name="math-name" title={`${n.name} = ${n.text}`} onClick={() => put(n.name.replace(/\(.*$/, '('))}><b>{n.name}</b><span> = {nice(n.text).slice(0, 28)}{n.text.length > 28 ? '…' : ''}</span></button>)}</div>}
          <div className="body mcells" ref={list} aria-live="polite">
            {kept && !cells.length && !busy && <div className="mfirst">
              <p><b>A small mathematics lab.</b> Type an equation to solve it, an expression to work it out, or try one of these:</p>
              <div className="mtry">{FIRST.map((x) => <button key={x} name="math-try" onClick={() => run(x)}><code>{x}</code></button>)}</div>
              <p className="small muted">{guest ? 'What you type is a draft in this browser and is worked out here; it goes to no server.' : 'Everything is worked out on your device. The worksheet is kept for all your devices.'}</p>
            </div>}
            {cells.map((c, i) => <CellView key={c.id} cell={c} onAgain={() => put(c.src, true)} onDrop={() => dropLine(i)} onRun={(s) => run(s)} />)}
            {busy && <p className="muted" role="status">Working it out…</p>}
          </div>
          {err && <p className="error small merr" role="alert">{err}</p>}
          <div className="mkeys" aria-label="Signs">
            {KEYS.map(([label, ins]) => <button key={label} tabIndex={-1} name="math-key" onPointerDown={(e) => e.preventDefault()} onClick={() => put(ins)}>{label}</button>)}
            {WORDS.map((w) => <button key={w} tabIndex={-1} className="word" name="math-key" onPointerDown={(e) => e.preventDefault()} onClick={() => put(w)}>{w.slice(0, -1)}</button>)}
          </div>
          <form className="mline" onSubmit={(e) => { e.preventDefault(); run(); }}>
            <input ref={field} name="math-in" value={input} onChange={(e) => { setInput(e.target.value); back.current = null; }} onKeyDown={key} placeholder="x^2 - 5x + 6 = 0" aria-label="A line of mathematics" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" maxLength={MAX_LINE} autoFocus={typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches} />
            <button className="round" name="math-run" aria-label="Work it out" title="Work it out (Enter)" disabled={!input.trim() || busy}><Icon d={S.run} /></button>
          </form>
        </>}
      </div>
    </div>
  );
}

const copy = (s: string) => { void navigator.clipboard?.writeText(s).catch(() => {}); };
function CellView({ cell, onAgain, onDrop, onRun }: { cell: Cell; onAgain: () => void; onDrop: () => void; onRun: (src: string) => void }) {
  const o = cell.out;
  const [copied, setCopied] = useState(false);
  const take = (s: string) => { copy(s); setCopied(true); setTimeout(() => setCopied(false), 1200); };
  const draw = (o.k === 'value' || o.k === 'roots') && o.draw ? o.draw : null;
  const body = useMemo((): ReactNode => {
    switch (o.k) {
      case 'value': return <>
        <div className="mout" data-out="value">{o.name && <span className="mlead">{o.name} = </span>}{o.approx && <span className="mlead">≈ </span>}<MathView e={o.e} />{o.about && <span className="mabout"> ≈ <MathView e={o.about} /></span>}</div>
        {o.note && <p className="small muted">{o.note}</p>}
      </>;
      case 'roots': return <>
        {o.all ? <div className="mout" data-out="all">Every {o.x} fits.</div> : !o.roots.length ? <div className="mout" data-out="none">No {o.approx ? `${o.x} was found` : `${o.x} fits`}.</div>
          : <div className="mroots" data-out="roots">{o.roots.map((r, i) => <div key={i} className="mout"><span className="mlead">{o.x}{o.roots.length > 1 && <sub>{i + 1}</sub>} {hasFloat(r) ? '≈' : '='} </span><MathView e={r} />{o.about[i] && <span className="mabout"> ≈ <MathView e={o.about[i]!} /></span>}</div>)}</div>}
        {o.note && <p className="small muted">{o.note}</p>}
      </>;
      case 'system': return o.sets.length ? <div className="mroots" data-out="system">{o.sets.map((set, i) => <div key={i} className="mout">{set.map((e, j) => <span key={j} className="mpair"><span className="mlead">{o.vars[j]} {o.approx && hasFloat(e) ? '≈' : '='} </span><MathView e={e} />{j < set.length - 1 ? ',' : ''}</span>)}</div>)}</div> : <div className="mout" data-out="none">These equations have no answer together.</div>;
      case 'graph': return <MathGraph graph={o.graph} />;
      case 'factors': { const d: D = { k: 'row', a: [{ k: 'txt', s: `${o.n < 0n ? '−' : ''}${o.n < 0n ? -o.n : o.n} = ${o.n < 0n ? '−' : ''}` }, ...o.parts.flatMap(([p, k], i): D[] => [...(i ? [{ k: 'txt', s: ' · ' } as D] : []), k > 1 ? { k: 'sup', b: { k: 'txt', s: `${p}` }, e: { k: 'txt', s: `${k}` } } : { k: 'txt', s: `${p}` }])] }; return <div className="mout" data-out="factors"><MathParts d={d} label={o.parts.map(([p, k]) => (k > 1 ? `${p}^${k}` : `${p}`)).join('*')} /></div>; }
      case 'text': return o.text ? <p className="mtext" data-out="text">{o.text}</p> : null;
      case 'error': return <p className="error mtext" data-out="error" role="alert">{o.text}</p>;
      default: return null;
    }
  }, [o]);
  const answer = o.k === 'value' ? lineOf(o.e) : o.k === 'roots' && o.roots.length === 1 ? lineOf(o.roots[0]) : o.k === 'roots' && o.roots.length ? `[${o.roots.map(lineOf).join(', ')}]` : null;
  return (
    <article className="mcell" data-cell>
      <div className="msrc">
        <button className="mtyped" name="math-again" title="Put this line back into the field" onClick={onAgain}><code>{cell.src}</code></button>
        <button className="round flat small" name="math-drop" aria-label="Delete this line" title="Delete this line" onClick={onDrop}><Icon d={I.close} size={16} /></button>
      </div>
      {body}
      {(draw || answer) && <div className="macts">
        {draw && <button className="link" name="math-graph" onClick={() => onRun(`plot(${draw})`)}><Icon d={S.graph} size={16} /> Graph</button>}
        {answer && <button className="link" name="math-copy" onClick={() => take(answer)}>{copied ? 'Copied' : 'Copy'}</button>}
      </div>}
    </article>
  );
}
