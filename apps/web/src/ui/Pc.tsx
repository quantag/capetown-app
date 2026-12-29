// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { OWN_BAR } from '../lib/keyboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Terminal } from '@xterm/xterm';
import './sheet.css';
import './ssh.css';
import { connect, erase, state, stop, why, type Line, type Machine } from '../lib/pc/line';
import { Full } from './Full';
import { I, Icon } from './icons';
import { Ask, LEAVE, TermScreen } from './TermScreen';
import { ToolBox } from './ToolBox';

/**
 * PC, in Apps, Development: a small Linux computer on the server, with terminals. What is installed in it stays. The
 * window says before the first start that it is not end-to-end encrypted, unlike everything else here.
 */
const gb = (n: number) => `${Math.round(n / 1024 ** 3)} GB`;
/** The versions of Java that Ubuntu 24.04 has. */
const JAVAS = [8, 11, 17, 21, 25];
/** Installs a JDK and Maven and makes this JDK the one that `java` and `javac` are. */
export const javaLine = (v: number) => { const at = `/usr/lib/jvm/java-${v}-openjdk-amd64${v === 8 ? '/jre' : ''}/bin/java`; return `apt-get update && apt-get install -y openjdk-${v}-jdk-headless maven && update-alternatives --set java ${at} && update-alternatives --set javac /usr/lib/jvm/java-${v}-openjdk-amd64/bin/javac && mvn -v`; };
const Box = (p: { name: string; onBack?: () => void; onClose: () => void; children: ReactNode }) => <ToolBox back="pc-back" over="sxover" box="sxbox" full="pc" {...p} />;

export default function Pc({ onClose }: { onClose: () => void }) {
  const [pc, setPc] = useState<Machine | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [tabs, setTabs] = useState<number[]>([]), [front, setFront] = useState(0);
  const [home, setHome] = useState(true), [ask, setAsk] = useState<'stop' | 'erase' | 'java' | null>(null);
  /** What a new terminal types by itself, once. */
  const first = useRef<Record<number, string>>({});
  const look = () => state().then((m) => { setPc(m); setErr(null); }, (e) => setErr(e.message));
  useEffect(() => { void look(); }, []);
  /** Its terminals that are open in the machine come back; with none there is a first one. */
  const start = () => { const all = pc?.terminals.length ? pc.terminals : [1]; setTabs(all); setFront(all[0]); setHome(false); };
  /** Installs Java in a terminal of its own, so that a program that runs in another one is not typed into. */
  const java = async (v: number) => {
    setBusy(true); setAsk(null); setErr(null);
    try {
      // Asked again: another window may have opened a terminal since, and the command must not be typed into it.
      const now = await state(); setPc(now);
      const all = now.terminals; let n = 1; while (all.includes(n)) n++;
      if (n > now.limits.terminals) throw new Error('All terminals of this PC are open. Close one first.');
      first.current[n] = javaLine(v);
      setTabs([...all, n]); setFront(n); setHome(false);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const more = () => { let n = 1; while (tabs.includes(n)) n++; setTabs((t) => [...t, n]); setFront(n); };
  const drop = (n: number) => { const rest = tabs.filter((t) => t !== n); setTabs(rest); if (!rest.length) goHome(); else if (front === n) setFront(rest[rest.length - 1]); };
  const goHome = () => { setTabs([]); setHome(true); void look(); };
  const run = async (f: () => Promise<Machine>) => { setBusy(true); setErr(null); try { setPc(await f()); } catch (e) { setErr((e as Error).message); } setBusy(false); setAsk(null); };
  const l = pc?.limits, low = pc && Math.min(pc.left.cpu, pc.left.bytes) < 0.2;

  if (!home) return (
    <div className="backdrop top sxback">
      <div className={`modal sxwin${OWN_BAR ? ' sxbar' : ''}`} data-pcwin>
        <header>
          <div className="sxtabs" role="tablist">
            {tabs.map((n) => <span key={n} className={`sxtab${n === front ? ' on' : ''}`}><button role="tab" aria-selected={n === front} name="pc-tab" onClick={() => setFront(n)}>Terminal {n}</button></span>)}
          </div>
          {l && tabs.length < l.terminals && <button className="round flat" name="pc-more" aria-label="New terminal" title="New terminal" onClick={more}><Icon d={I.plus} /></button>}
          <button className="round flat" name="pc-home" aria-label="About this PC" title="About this PC" onClick={goHome}><Icon d={I.settings} /></button>
          <Full app="pc" wide />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        {tabs.map((n) => <Term key={n} n={n} shown={n === front} first={() => { const t = first.current[n]; delete first.current[n]; return t; }} onDrop={() => drop(n)} />)}
      </div>
    </div>
  );
  return (
    <Box name="PC" onClose={onClose}>
      <div className="sxform" data-pc={pc?.is ?? 'wait'}>
        {err && <p className="error small" role="alert">{err}</p>}
        {!pc && !err && <p className="small muted" role="status">One moment…</p>}
        {!pc && err && <button name="pc-again" onClick={() => void look()}>Try again</button>}
        {pc && l && <>
          <p>{pc.is === 'none' ? 'A small Linux computer of your own on the server. You are root in it: install packages, run programs, try things out.' : pc.is === 'on' ? 'Your PC is running.' : 'Your PC is off. Everything you installed is still there.'}</p>
          <p className="small" data-open-to-server><b>Not end-to-end encrypted.</b> This computer runs on our server, so whoever runs the server could read it. Keep no passwords or keys in it.</p>
          {!pc.ready && pc.is !== 'on' && <p className="small" role="status">{why('not-yet')}</p>}
          {low && <p className="small">Today it has {Math.round(pc.left.cpu * 100)}% of its processor time and {Math.round(pc.left.bytes * 100)}% of its traffic left.</p>}
          <button name="pc-start" disabled={busy || (!pc.ready && pc.is !== 'on')} onClick={start}>{pc.is === 'none' ? 'Create my PC' : pc.is === 'on' ? 'Open the terminal' : 'Start'}</button>
          {pc.is !== 'none' && <button className="secondary" name="pc-java" disabled={busy || (!pc.ready && pc.is !== 'on') || pc.terminals.length >= l.terminals} onClick={() => setAsk('java')}>Install Java and Maven</button>}
          {pc.is === 'on' && <button className="secondary" name="pc-stop" disabled={busy} onClick={() => setAsk('stop')}>Turn off</button>}
          {pc.is !== 'none' && <button className="secondary sxdel" name="pc-erase" disabled={busy} onClick={() => setAsk('erase')}>Erase this PC</button>}
          <p className="small muted">Ubuntu 24.04 with {gb(l.memory)} of memory, {l.cpus === 1 ? 'one processor core' : `${l.cpus} processor cores`} and {gb(l.disk)} of disk. From it you reach web addresses (ports 80 and 443), which is enough for apt, pip, npm and git over https; nothing from outside reaches in. It turns itself off {l.idle} minutes after its last terminal was closed, and is erased after {l.unused} days without use.</p>
          {pc.is !== 'none' && <p className="small muted">Its files open in FM (Apps, Productivity): choose PC in the menu of places, and F5 copies between it, your Disk and your servers.</p>}
          <p className="small muted">For 14 days GateCape keeps when you started it, to answer complaints about abuse.</p>
        </>}
      </div>
      {ask === 'java' && <Ask onClose={() => setAsk(null)}>
        <b>Which version of Java?</b>
        <p className="small muted">The JDK and Maven are installed in a new terminal, where you see it happen. Another version can be added later; the last one you choose is the one that is used. Projects with Gradle bring their own: run ./gradlew build.</p>
        <div className="pcjava">{JAVAS.map((v) => <button key={v} name={`pc-java-${v}`} className={v === 21 ? '' : 'secondary'} autoFocus={v === 21} onClick={() => void java(v)}>Java {v}</button>)}</div>
        <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
      </Ask>}
      {ask === 'stop' && <Ask onClose={() => setAsk(null)}>
        <b>Turn off your PC?</b>
        <p className="small muted">Programs that run in it are ended. Files and installed packages stay.</p>
        <button name="pc-stopyes" disabled={busy} onClick={() => void run(stop)}>Turn off</button>
        <button className="secondary" onClick={() => setAsk(null)}>Cancel</button>
      </Ask>}
      {ask === 'erase' && <Ask onClose={() => setAsk(null)}>
        <b>Erase your PC?</b>
        <p className="small muted">All files and packages in it are deleted. This cannot be undone.</p>
        <button className="danger" name="pc-eraseyes" disabled={busy} onClick={() => void run(erase)}>Erase</button>
        <button className="secondary" autoFocus onClick={() => setAsk(null)}>Cancel</button>
      </Ask>}
    </Box>
  );
}

function Term({ n, shown, first, onDrop }: { n: number; shown: boolean; first: () => string | undefined; onDrop: () => void }) {
  const term = useRef<Terminal | null>(null), line = useRef<Line | null>(null), [round, setRound] = useState(0);
  const [is, setIs] = useState<{ is: 'wait' | 'open' | 'over'; text: string }>({ is: 'wait', text: '' });
  useEffect(() => {
    let gone = false;
    const t = term.current!;
    setIs({ is: 'wait', text: 'Starting…' });
    if (round) t.reset(); // its last lines come again
    const c = (line.current = connect(n, { cols: t.cols, rows: t.rows }, { open: () => { if (gone) return; setIs({ is: 'open', text: '' }); const type = first(); if (type) c.write(new TextEncoder().encode(`${type}\r`)); }, data: (b) => { if (!gone) t.write(b); } }));
    void c.end.then((word) => { if (gone) return; t.write(LEAVE); if (word === 'exit') onDrop(); else setIs({ is: 'over', text: why(word) }); });
    return () => { gone = true; c.close(); };
  }, [round]);
  return (
    <div className="sxterm" data-pcterm={is.is} hidden={!shown}>
      <TermScreen term={term} open={is.is === 'open'} shown={shown} focus={shown} write={(b) => line.current?.write(b)} resize={(c, r) => line.current?.resize(c, r)}>
        {is.is !== 'open' && <div className="sxstate" role="status">
          <span>{is.text}</span>
          {is.is === 'over' && <><button name="pc-reconnect" onClick={() => setRound((x) => x + 1)}>Connect again</button><button className="secondary" name="pc-done" onClick={onDrop}>Close</button></>}
        </div>}
      </TermScreen>
    </div>
  );
}
