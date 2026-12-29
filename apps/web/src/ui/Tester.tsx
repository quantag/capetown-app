// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isLocked, onLock } from '../lib/applock';
import { NEEDS, ON_WORDS, OPS, OP_WORDS, VAR, jsonOf, needsName, needsValue, type Check, type CheckOn, type CheckOp, type Taken } from '../lib/tester/checks';
import { METHODS, type Method, type Target } from '../lib/tester/http';
import { openLine } from '../lib/tester/line';
import { declared, lastOf, runSuite, secretsUsed, siteFor, type Secret, type StepResult } from '../lib/tester/run';
import { CHECKS_MAX, HEADERS_MAX, STEPS_MAX, SUITES_MAX, VARS_MAX, change, fromFile, keepLast, lastKey, newId, newStep, read, toFile, type Kept, type Step, type Suite, type Var } from '../lib/tester/store';
import { fromCurl, fromEnvironment, fromPostman, mergeVars, toCurl } from '../lib/tester/bring';
import { clock } from '../lib/time';
import { onToolsArrived } from '../lib/tools/changed';
import { VaultClosed, vaultExists, vaultReadAll, vaultSave } from '../lib/vault/apps';
import type { Opened } from '../lib/projects/start';
import { against, given, change as changeProjects, envsFor, useProjects, type Env } from '../lib/projects/store';
import { EnvSign } from './EnvTag';
import { Full } from './Full';
import { I, Icon } from './icons';
import './tester.css';

/**
 * The Tester, a tool in Apps: suites of requests to a person's own web services, with checks on every answer, run
 * with one press. Requests leave this device encrypted for the service (lib/tester/line.ts): GateCape's server passes
 * the bytes on and sees no address path, no header, no token and no answer. A token is an entry of the Vault, read
 * at a run by a press and never by itself, sent only to the service that the entry names, and forgotten after the run.
 * What a service answers is shown as text and never drawn as a page.
 */
const S = {
  play: <path d="M7 4.500v15l12.500-7.500z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  key: <><circle cx="8" cy="14.500" r="4" /><path d="m11 11.500 8.500-8.500M16 6.500l2.500 2.500M18.500 4l2 2" /></>,
};
const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const SHOWN_MAX = 300_000;
const pretty = (text: string): string => { const j = text.length < 2_000_000 ? jsonOf({ text } as any) : undefined; const t = j === undefined ? text : JSON.stringify(j, null, 2); return t.length > SHOWN_MAX ? `${t.slice(0, SHOWN_MAX)}\n… (the rest is not shown)` : t; };
const titleOf = (s: Step) => s.name.trim() || s.url.trim().replace(/^https?:\/\//i, '') || 'New request';
const download = (text: string, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); };

interface Asking { name: string; site: string; vault: boolean; done: (v: { value: string; keep: boolean } | null) => void }

export default function Tester({ onClose, start }: Opened) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [at, setAt] = useState<string | null>(start?.is === 'open' ? start.id : null);
  const [stepAt, setStepAt] = useState<string | null>(null);
  /** What an import left out or changed, said once above the suite. */
  const [notes, setNotes] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, StepResult>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [vars, setVars] = useState(false);
  const [removing, setRemoving] = useState(false);
  const here = useRef(true), stop = useRef<AbortController | null>(null);
  /** Values taken from answers, and secrets typed where there is no Vault: in this window only. */
  const carried = useRef(new Map<string, string>()), typed = useRef(new Map<string, Secret>());
  const file = useRef<HTMLInputElement>(null);

  const forget = useCallback(() => { stop.current?.abort(); carried.current.clear(); typed.current.clear(); if (here.current) { setResults({}); setRunning(null); setBusy(false); setAsking(null); setSure(null); } }, []);
  const load = useCallback(() => read().then((k) => { if (here.current) setKept(k); }), []);
  useEffect(() => {
    here.current = true;
    void load();
    const offA = onToolsArrived(() => void load());
    const offL = onLock(() => { if (isLocked()) forget(); });
    return () => { here.current = false; offA(); offL(); stop.current?.abort(); typed.current.clear(); };
  }, [load, forget]);

  const suite = kept?.suites.find((s) => s.id === at) ?? null;
  // A suite that is linked to a project (Projects in Apps) can run against one of its environments: with the values and secrets of that one.
  const projects = useProjects();
  const [envId, setEnvId] = useState<string | null>(start && start.is !== 'edit' && 'env' in start ? start.env ?? null : null), [sure, setSure] = useState<{ env: Env; project: string; go: () => void } | null>(null);
  const places = useMemo(() => (projects && suite ? envsFor(projects.projects, suite.id) : []), [projects, suite]);
  const place = places.find((x) => x.env.id === envId), env = place?.env;
  const whole = suite && against(suite, env);
  const chooseEnv = (id: string | null) => { stop.current?.abort(); carried.current.clear(); setResults({}); setErr(null); setEnvId(id); };
  const step = suite?.steps.find((s) => s.id === stepAt) ?? null;
  const alter = useCallback(async (f: (k: Kept) => void) => { try { const k = await change(f); if (here.current) setKept(k); } catch { if (here.current) setErr('This could not be kept on the device.'); } }, []);
  const alterSuite = useCallback((id: string, f: (s: Suite) => void) => alter((k) => { const s = k.suites.find((x) => x.id === id); if (s) f(s); }), [alter]);
  const openSuite = (id: string | null) => { stop.current?.abort(); carried.current.clear(); setResults({}); setErr(null); setNotes([]); setAt(id); setStepAt(null); setVars(false); setEnvId(null); };

  const ask = (name: string, site: string, vault: boolean) => new Promise<{ value: string; keep: boolean } | null>((done) => setAsking({ name, site, vault, done: (v) => { setAsking(null); done(v); } }));

  /** The secrets these requests need: from the Vault behind one opening, or asked for. Null: the run does not start. `s` is the suite as it runs, with the values of `e`. */
  const secretsFor = async (s: Suite, steps: Step[], e: Env | undefined): Promise<Map<string, Secret> | null> => {
    const out = new Map<string, Secret>(), names = secretsUsed(s, steps);
    if (!names.length) return out;
    /** In an environment that has no such secret of its own yet, the suite's own is taken only if it is for the same service. */
    const borrowed = (n: string) => !!e && !e.vars.some((v) => v.name === n && v.vault);
    const kept1 = names.map((n) => { const v = s.vars.find((x) => x.name === n)!; return { name: n, vault: v.vault ?? (borrowed(n) ? suite?.vars.find((x) => x.name === n && x.secret)?.vault : undefined) }; }).filter((v): v is { name: string; vault: string } => !!v.vault);
    if (kept1.length) {
      const got = await vaultReadAll(kept1.map((v) => v.vault), 'To read the secrets of this suite');
      for (let i = 0; i < kept1.length; i++) {
        const x = got[i], n = kept1[i].name;
        if (borrowed(n) && (!x || !x.secret || x.site !== siteFor(s, n))) continue;
        if (!x || !x.secret) { setErr(`The secret {{${n}}} is not in the Vault any more. Set its value again in Variables.`); return null; }
        if (!/^https:\/\/[^/\s]+$/.test(x.site)) { setErr(`The Vault entry of {{${n}}} does not say which service it is for, so it is not sent. Set its value again in Variables.`); return null; }
        out.set(n, { value: x.secret, site: x.site });
      }
    }
    for (const n of names) {
      if (out.has(n)) continue;
      const had = typed.current.get(n), site = siteFor(s, n);
      if (!site) { setErr(`The secret {{${n}}} is used by a request whose address does not name a service.`); return null; }
      if (had && had.site === site) { out.set(n, had); continue; }
      const sec = await setSecret(s, n, site, e);
      if (!sec) return null;
      out.set(n, sec);
    }
    return out;
  };
  /** Asks for the value of a secret and keeps it: in the Vault where there is one, else in this window. The suite, or the environment it runs against, holds the id of the entry. */
  const setSecret = async (s: Suite, name: string, site: string, e?: Env): Promise<Secret | null> => {
    const vault = await vaultExists().catch(() => false);
    const a = await ask(name, site, vault);
    if (!a || !here.current) return null;
    const sec: Secret = { value: a.value, site };
    if (vault && a.keep) {
      const had = (e ? e.vars : s.vars).find((v) => v.name === name)?.vault;
      const id = await vaultSave({ ...(had ? { id: had } : {}), kind: 'key', name: `Tester: ${name} of ${s.name}${e ? `, ${e.name}` : ''}`, user: '', site, secret: a.value, note: 'Used by the Tester in Apps, Tools. Sent only to this service.' }, `To keep this secret for ${site}`);
      const put = (vars: Var[]) => { const v = vars.find((y) => y.name === name); if (v) { v.secret = true; v.vault = id; delete v.value; } else vars.push({ name, secret: true, vault: id }); };
      if (e) await changeProjects((k) => { const x = k.projects.flatMap((p) => p.envs).find((y) => y.id === e.id); if (x) put(x.vars); });
      else await alterSuite(s.id, (x) => put(x.vars));
    } else typed.current.set(name, sec);
    return sec;
  };

  /** Runs these requests, against the chosen environment if there is one. The real one is asked for first, each time. */
  const run = (s: Suite, steps: Step[]) => {
    if (busy || !steps.length) return;
    // It was taken out of its project, perhaps on another device. The suite's own values may mean another service.
    if (envId && !env) { setErr('The environment that was chosen here is no longer in its project, so nothing was sent. Choose what to run against.'); return; }
    if (env?.prod) setSure({ env, project: place!.project.name, go: () => { setSure(null); void go(s, steps, env); } });
    else void go(s, steps, env);
  };
  const go = async (own: Suite, steps: Step[], e: Env | undefined) => {
    const s = against(own, e), key = lastKey(s.id, e?.id);
    setBusy(true); setErr(null);
    const ctl = (stop.current = new AbortController());
    try {
      const secrets = await secretsFor(s, steps, e);
      if (!secrets || !here.current || ctl.signal.aborted) return;
      if (steps.length === s.steps.length) carried.current.clear();
      const done = await runSuite(s, steps, secrets, (t: Target) => openLine(t, ctl.signal), (id, r) => {
        if (!here.current || ctl.signal.aborted) return;
        setRunning(r ? null : id);
        // The answer of the run before does not stand there while a new one is on its way.
        setResults((x) => { const n = { ...x }; if (r) n[id] = r; else delete n[id]; return n; });
      }, ctl.signal, carried.current);
      if (done.length) { const k = await keepLast(s.id, lastOf(done, steps.length === s.steps.length ? undefined : kept?.last[key]), e?.id); if (here.current) setKept(k); }
    } catch (x) { if (here.current) setErr(x instanceof VaultClosed ? 'The Vault was not opened, so nothing was sent.' : (x as Error).message); } finally { if (here.current) { setBusy(false); setRunning(null); } }
  };
  // Opened from Projects: a new suite there, or the run that was pressed there.
  const begun = useRef(false);
  useEffect(() => {
    if (!start || begun.current || !kept || !projects) return;
    if (start.is === 'add') { begun.current = true; void addSuite(); }
    if (start.is !== 'open') return;
    begun.current = true;
    if (!suite) setErr('This suite is not in the Tester any more.'); else if (start.run) run(suite, suite.steps);
  }, [kept, projects, env]);

  const addSuite = async () => {
    const id = newId();
    await alter((k) => { if (k.suites.length < SUITES_MAX) k.suites.push({ id, name: `Suite ${k.suites.length + 1}`, vars: [{ name: 'base', value: 'https://' }], steps: [] }); });
    openSuite(id); setVars(true);
    if (start?.is === 'add') { start.done(id, `Suite ${(kept?.suites.length ?? 0) + 1}`); setEnvId(start.env ?? null); }
  };
  const takeFile = async (f: File | undefined) => {
    if (!f) return;
    const t = f.size <= 2_000_000 ? await f.text().catch(() => '') : '';
    // A Postman collection is read as its requests alone: nothing of it is run, and no secret of it is taken.
    const b = t ? fromPostman(t) : null, s = b?.suite ?? (t ? fromFile(t) : null);
    if (!s) { setErr(t && fromEnvironment(t) ? 'This is a Postman environment. Open a suite, then “Variables and settings”, and take its variables there.' : 'This file is neither a suite of the Tester nor a Postman collection.'); return; }
    if (kept && kept.suites.length >= SUITES_MAX) { setErr(`There is room for ${SUITES_MAX} suites.`); return; }
    await alter((k) => { if (k.suites.length < SUITES_MAX) k.suites.push(s); });
    if (!here.current) return;
    setErr(null);
    if (b) { openSuite(s.id); setNotes(b.notes); if (b.suite.vars.some((v) => v.secret)) setVars(true); }
  };
  const takeEnv = async (f: File | undefined) => {
    if (!f || !suite) return;
    const e = f.size <= 2_000_000 ? fromEnvironment(await f.text().catch(() => '')) : null;
    if (!e) { setErr('This file is not a Postman environment.'); return; }
    let n = 0;
    await alterSuite(suite.id, (s) => { n = mergeVars(s, e.vars); });
    if (!here.current) return;
    setErr(null);
    setNotes([`${n === 1 ? 'One variable was' : `${n} variables were`} taken from “${e.name}”.`, ...(e.lost ? [`${e.lost === 1 ? 'One secret was' : `${e.lost} secrets were`} not taken from the file. Set each once here: it is then kept in your Vault.`] : [])]);
  };
  const takeCurl = async (line: string): Promise<string | null> => {
    if (!suite) return null;
    const c = fromCurl(line);
    if (!c) return 'This is not a cURL line that can be read. It begins with “curl” and names an address.';
    if (suite.steps.length >= STEPS_MAX) return `A suite holds ${STEPS_MAX} requests.`;
    await alterSuite(suite.id, (s) => { if (s.steps.length < STEPS_MAX) s.steps.push(c.step); mergeVars(s, c.secrets.filter((x) => !s.vars.some((v) => v.name === x)).map((x) => ({ name: x, secret: true }))); });
    if (here.current) { setNotes(c.notes); setStepAt(c.step.id); }
    return null;
  };

  const last = suite ? kept?.last[lastKey(suite.id, env?.id)] : undefined;
  const view = !kept ? 'wait' : step && suite ? 'step' : suite ? 'suite' : 'list';
  const back = () => { setErr(null); if (view === 'step') setStepAt(null); else if (start) onClose(); else openSuite(null); };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal tester" role="dialog" aria-label="Tester" data-tester={view} onClick={(e) => e.stopPropagation()}>
        <header>
          {(view === 'suite' || view === 'step') && <button className="round flat" name="tester-back" aria-label="Back" title="Back" onClick={back}><Icon d={I.back} /></button>}
          <b>{view === 'step' ? titleOf(step!) : view === 'suite' ? suite!.name : 'Tester'}</b>
          <Full app="tester" />
          <button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="body">
          {err && <p className="error small" role="alert">{err}</p>}
          {!!notes.length && view !== 'list' && <div className="tsnotes small" role="status" data-notes>{notes.map((n) => <p key={n}>{n}</p>)}<button className="link" name="tester-notesok" onClick={() => setNotes([])}>Understood</button></div>}
          {view === 'wait' && <p className="muted" role="status">Loading…</p>}
          {view === 'list' && <>
            {!kept!.suites.length && <>
              <p><b>Test your web services.</b></p>
              <p>A suite is a list of requests to your services, each with checks on its answer: the status, the time, a header, a field of the JSON. Press Run and see what passed. A value of one answer, such as a token or an id, can be used by the requests after it.</p>
            </>}
            {!!kept!.suites.length && <div className="tslist">{kept!.suites.map((s) => {
              const l = kept!.last[s.id], n = l ? s.steps.filter((x) => l.steps[x.id]?.ok).length : 0, bad = l ? s.steps.some((x) => l.steps[x.id] && !l.steps[x.id].ok) : false;
              return <button key={s.id} className="tsrow" name="tester-suite" data-suite={s.name} onClick={() => openSuite(s.id)}>
                <Mark state={!l ? 'none' : bad ? 'bad' : 'ok'} />
                <span className="grow"><span className="rowtitle">{s.name}</span><span className="small muted">{s.steps.length === 1 ? '1 request' : `${s.steps.length} requests`}{l ? ` \u00b7 ${n} of ${s.steps.length} passed \u00b7 ${clock(l.at)}` : ''}</span></span>
              </button>;
            })}</div>}
            <button name="tester-new" disabled={kept!.suites.length >= SUITES_MAX} onClick={() => void addSuite()}>New suite</button>
            <button className="flat tsflat" name="tester-import" onClick={() => file.current?.click()}>Open a file: a suite or a Postman collection</button>
            <input ref={file} type="file" accept=".json,application/json" hidden name="tester-file" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ''; }} />
            <p className="small muted">Requests go encrypted from your device to your service. GateCape’s server passes them on and can read neither a request nor an answer. Only https services that can be reached from the internet work for now.</p>
          </>}
          {(view === 'suite' || view === 'step') && (places.length > 0 || (envId && projects)) && <label className="tsenv" data-tsenv={env?.name ?? ''}>Run against
            <span><select name="tester-against" disabled={busy} value={envId ?? ''} onChange={(e) => chooseEnv(e.target.value || null)}>
              <option value="">the suite’s own values</option>
              {envId && !env && <option value={envId} disabled>an environment that is gone</option>}
              {places.map((x) => <option key={x.env.id} value={x.env.id}>{x.project.name}: {x.env.name}</option>)}
            </select>{env && <EnvSign name={env.name} colour={env.colour} prod={env.prod} />}</span>
            {env && <span data-envvars>{given(suite!, env).length ? `Taken from ${env.name}: ${given(suite!, env).map((v) => `{{${v.name}}}`).join(', ')}.` : `${env.name} has no values of its own yet: open it in Projects and give it its base address.`}</span>}</label>}
          {view === 'suite' && <SuiteView suite={suite!} last={last} results={results} running={running} busy={busy} vars={vars}
            onVars={() => setVars((v) => !v)}
            onRun={() => run(suite!, suite!.steps)} onStop={() => { stop.current?.abort(); setBusy(false); setRunning(null); }}
            onOpen={(id) => { setErr(null); setStepAt(id); }}
            onAdd={() => { const st = newStep(); const base = suite!.vars.some((v) => v.name === 'base' && !v.secret); st.url = base ? '{{base}}/' : 'https://'; void alterSuite(suite!.id, (s) => { if (s.steps.length < STEPS_MAX) s.steps.push(st); }).then(() => { if (here.current) setStepAt(st.id); }); }}
            onChange={(f) => void alterSuite(suite!.id, f)}
            onSecret={(name) => { const site = siteFor(suite!, name); if (!site) { setErr(`Use {{${name}}} in a request first: a secret is kept for the service of the request that uses it.`); return; } setErr(null); void setSecret(suite!, name, site).catch((e) => { if (here.current) setErr(e instanceof VaultClosed ? 'The Vault was not opened.' : (e as Error).message); }); }}
            onExport={() => download(toFile(suite!), `${suite!.name.replace(/[^\w.-]+/g, '-') || 'suite'}.tester.json`)}
            onCopy={() => { const id = newId(); void alter((k) => { if (k.suites.length < SUITES_MAX) k.suites.push({ ...structuredClone(suite!), id, v: undefined, name: `${suite!.name} (copy)`.slice(0, 80), steps: suite!.steps.map((x) => ({ ...structuredClone(x), id: newId() })) }); }); }}
            onCurl={takeCurl} onEnv={(f) => void takeEnv(f)}
            onDelete={() => setRemoving(true)} />}
          {view === 'step' && <StepView key={step!.id} suite={whole!} step={step!} result={results[step!.id]} busy={busy} running={running === step!.id}
            onSave={(st) => alterSuite(suite!.id, (s) => { const i = s.steps.findIndex((x) => x.id === st.id); if (i >= 0) s.steps[i] = st; })}
            onSend={(st) => run({ ...suite!, steps: suite!.steps.map((x) => (x.id === st.id ? st : x)) }, [st])}
            onMove={(d) => void alterSuite(suite!.id, (s) => { const i = s.steps.findIndex((x) => x.id === step!.id), j = i + d; if (i >= 0 && j >= 0 && j < s.steps.length) [s.steps[i], s.steps[j]] = [s.steps[j], s.steps[i]]; })}
            onDelete={() => { const id = step!.id; setStepAt(null); void alterSuite(suite!.id, (s) => { s.steps = s.steps.filter((x) => x.id !== id); }); }} />}
        </div>
        {sure && <div className="backdrop top" onClick={() => setSure(null)}>
          <div className="modal tsask" role="alertdialog" aria-label="Run against production" onClick={(e) => e.stopPropagation()}>
            <div className="body">
              <b>Run this against <EnvSign name={sure.env.name} colour={sure.env.colour} prod /> of {sure.project}?</b>
              <p className="small muted">This is production. What the requests write, change or delete there is real.</p>
              <button className="danger" name="tester-prodyes" onClick={sure.go}>Run against {sure.env.name}</button>
              <button className="flat tsflat" name="tester-prodno" autoFocus onClick={() => setSure(null)}>Cancel</button>
            </div>
          </div>
        </div>}
        {removing && suite && <div className="backdrop top" onClick={() => setRemoving(false)}>
          <div className="modal tsask" role="alertdialog" aria-label="Delete the suite" onClick={(e) => e.stopPropagation()}>
            <div className="body">
              <b>Delete “{suite.name}”?</b>
              <p className="small muted">The suite is deleted on all your devices. Secrets it kept stay in your Vault until you delete them there.</p>
              <button className="danger" name="tester-deleteyes" onClick={() => { const id = suite.id; setRemoving(false); openSuite(null); void alter((k) => { k.suites = k.suites.filter((s) => s.id !== id); }).then(() => { if (start) onClose(); }); }}>Delete</button>
              <button className="flat tsflat" onClick={() => setRemoving(false)}>Cancel</button>
            </div>
          </div>
        </div>}
        {asking && <SecretAsk a={asking} />}
      </div>
    </div>
  );
}

function Mark({ state }: { state: 'ok' | 'bad' | 'none' | 'run' }) {
  return <span className={`tsmark ${state}`} data-mark={state} aria-label={state === 'ok' ? 'Passed' : state === 'bad' ? 'Failed' : state === 'run' ? 'Running' : 'Not run yet'}>
    {state === 'ok' ? <Icon d={I.tick} size={16} stroke={2.6} /> : state === 'bad' ? <Icon d={I.close} size={16} stroke={2.6} /> : state === 'run' ? <span className="spinner small" /> : null}
  </span>;
}

function SecretAsk({ a }: { a: Asking }) {
  const [v, setV] = useState(''), [keep, setKeep] = useState(true);
  return <div className="backdrop top" onClick={() => a.done(null)}>
    <form className="modal tsask" role="dialog" aria-label="Value of a secret" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (v) a.done({ value: v, keep }); }}>
      <div className="body">
        <b>Value of {`{{${a.name}}}`}</b>
        <p className="small muted">It is sent only to <b>{a.site}</b>, inside the encrypted request, and to no other place.</p>
        <input name="tester-secret" type="password" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={8000} value={v} onChange={(e) => setV(e.target.value)} />
        {a.vault
          ? <label className="tscheck"><input type="checkbox" name="tester-keep" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Keep it in my Vault</label>
          : <p className="small muted">There is no Vault on this device, so it is not kept: it stays in this window until you close it. With a Vault (Apps, Tools) it is kept there, behind the fingerprint or face check of your device, or your master password on a computer.</p>}
        {a.vault && !keep && <p className="small muted">Not kept: it stays in this window until you close it.</p>}
        <button name="tester-secretok" disabled={!v}>{a.vault && keep ? 'Keep and use' : 'Use'}</button>
        <button type="button" className="flat tsflat" onClick={() => a.done(null)}>Cancel</button>
      </div>
    </form>
  </div>;
}

function SuiteView({ suite, last, results, running, busy, vars, onVars, onRun, onStop, onOpen, onAdd, onChange, onSecret, onExport, onCopy, onCurl, onEnv, onDelete }: {
  suite: Suite; last: Kept['last'][string] | undefined; results: Record<string, StepResult>; running: string | null; busy: boolean; vars: boolean;
  onVars: () => void; onRun: () => void; onStop: () => void; onOpen: (id: string) => void; onAdd: () => void; onChange: (f: (s: Suite) => void) => void; onSecret: (name: string) => void; onExport: () => void; onCopy: () => void; onCurl: (line: string) => Promise<string | null>; onEnv: (f: File | undefined) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(suite.name);
  useEffect(() => setName(suite.name), [suite.name]);
  const [curl, setCurl] = useState<string | null>(null), [curlErr, setCurlErr] = useState<string | null>(null);
  const env = useRef<HTMLInputElement>(null);
  const states = suite.steps.map((s) => (running === s.id ? 'run' : results[s.id] ? (results[s.id].ok ? 'ok' : 'bad') : last?.steps[s.id] ? (last.steps[s.id].ok ? 'ok' : 'bad') : 'none') as 'run' | 'ok' | 'bad' | 'none');
  const ran = states.filter((x) => x === 'ok' || x === 'bad').length, good = states.filter((x) => x === 'ok').length;
  return <>
    <div className="tsbar">
      {busy
        ? <button className="danger" name="tester-stop" onClick={onStop}><Icon d={S.stop} size={18} /> Stop</button>
        : <button name="tester-run" disabled={!suite.steps.length} onClick={onRun}><Icon d={S.play} size={18} /> Run all</button>}
      {ran > 0 && <span className={`tssum ${good === ran ? 'ok' : 'bad'}`} data-sum role="status">{good} of {suite.steps.length} passed{last && !busy ? ` \u00b7 ${clock(last.at)}` : ''}</span>}
    </div>
    {!suite.steps.length && <p className="muted">No requests yet. Add the first one.</p>}
    <div className="tslist">{suite.steps.map((s, i) => {
      const r = results[s.id], l = last?.steps[s.id], why = r ? (r.error ?? r.verdicts.find((v) => !v.ok)?.said) : l?.failed[0];
      const status = r?.got?.status ?? l?.status, ms = r?.got?.ms ?? l?.ms;
      return <button key={s.id} className="tsrow" name="tester-step" data-step={titleOf(s)} onClick={() => onOpen(s.id)}>
        <Mark state={states[i]} />
        <span className="grow"><span className="rowtitle"><span className={`tsmethod m${s.method}`}>{s.method}</span> {titleOf(s)}</span>
          {(states[i] === 'bad' && why) ? <span className="small tswhy">{why}</span> : <span className="small muted">{s.checks.length === 1 ? '1 check' : `${s.checks.length} checks`}{s.take.length ? ` \u00b7 gives ${s.take.map((t) => `{{${t.name}}}`).join(', ')}` : ''}</span>}</span>
        {status !== undefined && <span className="tsnum small muted">{status}{ms !== undefined ? ` \u00b7 ${ms} ms` : ''}</span>}
      </button>;
    })}</div>
    <button className="flat tsflat" name="tester-add" disabled={busy || suite.steps.length >= STEPS_MAX} onClick={onAdd}>Add a request</button>
    <button className="link tsleft" name="tester-curl" disabled={busy || suite.steps.length >= STEPS_MAX} onClick={() => { setCurl(''); setCurlErr(null); }}>Add a request from a cURL line</button>
    {curl !== null && <div className="backdrop top" onClick={() => setCurl(null)}>
      <div className="modal tsask" role="dialog" aria-label="A request from a cURL line" onClick={(e) => e.stopPropagation()}>
        <div className="body">
          <b>Paste a cURL line</b>
          <textarea name="tester-curltext" className="tscode" rows={7} autoFocus spellCheck={false} autoCapitalize="off" maxLength={40_000} placeholder={"curl -X POST https://api.example.com/orders -H 'Content-Type: application/json' -d '{}'"} value={curl} onChange={(e) => setCurl(e.target.value)} />
          <p className="small muted">A token or password in the line is not kept in the suite. You set it once as a secret, and it is kept in your Vault.</p>
          {curlErr && <p className="error small" role="alert">{curlErr}</p>}
          <button name="tester-curlok" disabled={!curl.trim()} onClick={() => void onCurl(curl).then((e) => { if (e) setCurlErr(e); else setCurl(null); })}>Add the request</button>
          <button className="flat tsflat" onClick={() => setCurl(null)}>Cancel</button>
        </div>
      </div>
    </div>}

    <button className="tsfold" name="tester-vars" aria-expanded={vars} onClick={onVars}><Icon d={vars ? S.up : S.down} size={18} /> Variables and settings</button>
    {vars && <div className="tsvars">
      <label>Name of the suite<input name="tester-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { const n = name.trim(); if (n && n !== suite.name) onChange((s) => { s.name = n; }); else setName(suite.name); }} /></label>
      <p className="small muted">Write {'{{name}}'} in an address, a header or a body, and the value stands there when the request is sent. A secret, such as a token, is kept in your Vault and never in the suite.</p>
      {suite.vars.map((v, i) => <VarRow key={v.name} v={v} names={suite.vars.map((x) => x.name)} site={v.secret ? siteFor(suite, v.name) : null}
        onChange={(nv) => onChange((s) => { s.vars[i] = nv; })} onDelete={() => onChange((s) => { s.vars.splice(i, 1); })} onSecret={() => onSecret(v.name)} />)}
      <div className="tsbtns">
        <button className="flat tsflat" name="tester-addvar" disabled={suite.vars.length >= VARS_MAX} onClick={() => onChange((s) => { s.vars.push({ name: free('name', s.vars), value: '' }); })}>Add a variable</button>
        <button className="flat tsflat" name="tester-addsecret" disabled={suite.vars.length >= VARS_MAX} onClick={() => onChange((s) => { s.vars.push({ name: free('token', s.vars), secret: true }); })}><Icon d={S.key} size={16} /> Add a secret</button>
      </div>
      <label className="tscheck"><input type="checkbox" name="tester-halt" checked={!!suite.halt} onChange={(e) => onChange((s) => { if (e.target.checked) s.halt = true; else delete s.halt; })} />Stop the run at the first request that fails</label>
      <div className="tsbtns">
        <button className="flat tsflat" name="tester-env" disabled={busy} onClick={() => env.current?.click()}>Take variables from a Postman environment</button>
        <input ref={env} type="file" accept=".json,application/json" hidden name="tester-envfile" onChange={(e) => { onEnv(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="tsbtns">
        <button className="flat tsflat" name="tester-export" onClick={onExport}>Save as a file</button>
        <button className="flat tsflat" name="tester-copy" onClick={onCopy}>Make a copy</button>
        <button className="link danger" name="tester-delete" onClick={onDelete}>Delete the suite</button>
      </div>
      <p className="small muted">A file holds the requests and the plain variables. Secrets are only named in it, never written.</p>
    </div>}
  </>;
}
const free = (base: string, vars: Var[]) => { for (let i = 1; ; i++) { const n = i === 1 ? base : `${base}${i}`; if (!vars.some((v) => v.name === n)) return n; } };

function VarRow({ v, names, site, onChange, onDelete, onSecret }: { v: Var; names: string[]; site: string | null; onChange: (v: Var) => void; onDelete: () => void; onSecret: () => void }) {
  const [name, setName] = useState(v.name), [value, setValue] = useState(v.value ?? '');
  useEffect(() => { setName(v.name); setValue(v.value ?? ''); }, [v.name, v.value]);
  const rename = () => { const n = name.trim(); if (n !== v.name && VAR.test(n) && !names.includes(n)) onChange({ ...v, name: n }); else setName(v.name); };
  return <div className="tsvar" data-var={v.name}>
    <input name="tester-varname" aria-label="Name of the variable" maxLength={40} autoCapitalize="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} />
    {v.secret
      ? <button className="flat tsflat tssecret" name="tester-setsecret" onClick={onSecret}><Icon d={S.key} size={16} /> {v.vault ? `In your Vault${site ? `, for ${site.replace('https://', '')}` : ''}. Change` : 'Set the value'}</button>
      : <input name="tester-varvalue" aria-label={`Value of ${v.name}`} maxLength={4000} autoCapitalize="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => { if (value !== (v.value ?? '')) onChange({ ...v, value }); }} />}
    <button className="round flat small" name="tester-delvar" aria-label={`Delete ${v.name}`} title="Delete" onClick={onDelete}><Icon d={I.trash} size={18} /></button>
  </div>;
}

function StepView({ suite, step, result, busy, running, onSave, onSend, onMove, onDelete }: { suite: Suite; step: Step; result: StepResult | undefined; busy: boolean; running: boolean; onSave: (s: Step) => Promise<void>; onSend: (s: Step) => void; onMove: (d: number) => void; onDelete: () => void }) {
  const [d, setD] = useState<Step>(() => structuredClone(step));
  const [tab, setTab] = useState<'body' | 'headers'>('body');
  const dirty = useMemo(() => JSON.stringify(d) !== JSON.stringify(step), [d, step]);
  const latest = useRef(d); latest.current = d;
  const saved = useRef(step); saved.current = step;
  // What was typed is kept when the request is left, as on a phone there is no moment to press Save.
  useEffect(() => () => { if (JSON.stringify(latest.current) !== JSON.stringify(saved.current)) void onSave(clean(latest.current)); }, []);
  const set = (f: (s: Step) => void) => setD((x) => { const n = structuredClone(x); f(n); return n; });
  const hasBody = d.method !== 'GET' && d.method !== 'HEAD';
  const where = declared(suite, d);
  const got = result?.got;
  const [copied, setCopied] = useState(false);
  const a = d.auth;
  const kind = (k: string) => set((s) => {
    if (k === 'bearer') s.auth = { kind: 'bearer', token: '{{token}}' };
    else if (k === 'basic') s.auth = { kind: 'basic', user: '', pass: '{{password}}' };
    else if (k === 'apikey') s.auth = { kind: 'apikey', name: 'X-API-Key', value: '{{api_key}}', in: 'header' };
    else delete s.auth;
  });
  const auth = (f: (x: any) => void) => set((s) => { if (s.auth) f(s.auth); });
  return <>
    <label>Name<input name="tester-stepname" maxLength={120} placeholder="What this request checks" value={d.name} onChange={(e) => set((s) => { s.name = e.target.value; })} /></label>
    <div className="tsurl">
      <select name="tester-method" aria-label="Method" value={d.method} onChange={(e) => set((s) => { s.method = e.target.value as Method; })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
      <input name="tester-url" aria-label="Address" inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={2000} placeholder="https://api.example.com/health" value={d.url} onChange={(e) => set((s) => { s.url = e.target.value; })} />
    </div>
    <h4>Sign-in</h4>
    <div className="tspair tsauth">
      <select name="tester-auth" aria-label="How the request signs in" value={a?.kind ?? 'none'} onChange={(e) => kind(e.target.value)}>
        <option value="none">None</option><option value="bearer">Bearer token</option><option value="basic">Name and password (Basic)</option><option value="apikey">API key</option>
      </select>
      {a?.kind === 'bearer' && <input name="tester-authtoken" aria-label="Token" placeholder="{{token}}" maxLength={4000} autoCapitalize="off" spellCheck={false} value={a.token} onChange={(e) => auth((x) => { x.token = e.target.value; })} />}
      {a?.kind === 'basic' && <>
        <input name="tester-authuser" aria-label="Name" placeholder="Name" maxLength={400} autoCapitalize="off" spellCheck={false} value={a.user} onChange={(e) => auth((x) => { x.user = e.target.value; })} />
        <input name="tester-authpass" aria-label="Password" placeholder="{{password}}" maxLength={4000} autoCapitalize="off" spellCheck={false} value={a.pass} onChange={(e) => auth((x) => { x.pass = e.target.value; })} />
      </>}
      {a?.kind === 'apikey' && <>
        <input name="tester-authname" aria-label="Name of the key" placeholder="X-API-Key" maxLength={200} autoCapitalize="off" spellCheck={false} value={a.name} onChange={(e) => auth((x) => { x.name = e.target.value; })} />
        <input name="tester-authvalue" aria-label="Key" placeholder="{{api_key}}" maxLength={4000} autoCapitalize="off" spellCheck={false} value={a.value} onChange={(e) => auth((x) => { x.value = e.target.value; })} />
        <select name="tester-authin" aria-label="Where the key goes" value={a.in} onChange={(e) => auth((x) => { x.in = e.target.value; })}><option value="header">in a header</option><option value="query">in the address</option></select>
      </>}
    </div>
    {a?.kind === 'apikey' && a.in === 'query' && <p className="small muted" data-keynote>A key in the address ends up in the logs of the service. A header is the better place when the service takes it there.</p>}
    {a && <p className="small muted">Write a secret here as a variable, such as {'{{token}}'}, and add it under “Variables and settings” of the suite as a secret. It is then kept in your Vault and sent only to its service.</p>}
    <h4>Headers</h4>
    {d.headers.map((h, i) => <div className="tspair" key={i}>
      <input name="tester-hname" aria-label="Header" placeholder="Authorization" maxLength={200} autoCapitalize="off" spellCheck={false} value={h[0]} onChange={(e) => set((s) => { s.headers[i][0] = e.target.value; })} />
      <input name="tester-hvalue" aria-label="Value of the header" placeholder="Bearer {{token}}" maxLength={4000} autoCapitalize="off" spellCheck={false} value={h[1]} onChange={(e) => set((s) => { s.headers[i][1] = e.target.value; })} />
      <button className="round flat small" aria-label="Delete the header" title="Delete" onClick={() => set((s) => { s.headers.splice(i, 1); })}><Icon d={I.trash} size={18} /></button>
    </div>)}
    <button className="link tsleft" name="tester-addheader" disabled={d.headers.length >= HEADERS_MAX} onClick={() => set((s) => { s.headers.push(['', '']); })}>Add a header</button>
    {hasBody && <><h4>Body</h4><textarea name="tester-body" className="tscode" rows={5} maxLength={20_000} spellCheck={false} autoCapitalize="off" placeholder={'{ "name": "{{name}}" }'} value={d.body} onChange={(e) => set((s) => { s.body = e.target.value; })} /></>}

    <h4>Checks</h4>
    {d.checks.map((c, i) => <CheckRow key={i} c={c} v={result?.verdicts[i]} onChange={(nc) => set((s) => { s.checks[i] = nc; })} onDelete={() => set((s) => { s.checks.splice(i, 1); })} />)}
    <button className="link tsleft" name="tester-addcheck" disabled={d.checks.length >= CHECKS_MAX} onClick={() => set((s) => { s.checks.push({ on: 'json', name: '', op: 'exists' }); })}>Add a check</button>

    <h4>Give to the next requests</h4>
    {d.take.map((t, i) => <TakeRow key={i} t={t} onChange={(nt) => set((s) => { s.take[i] = nt; })} onDelete={() => set((s) => { s.take.splice(i, 1); })} />)}
    <button className="link tsleft" name="tester-addtake" disabled={d.take.length >= CHECKS_MAX} onClick={() => set((s) => { s.take.push({ name: 'id', from: 'json', path: 'id' }); })}>Take a value from the answer</button>

    <div className="tsbar">
      <button name="tester-send" disabled={busy || !d.url.trim()} onClick={() => { const c = clean(d); void onSave(c).then(() => onSend(c)); }}><Icon d={S.play} size={18} /> {running ? 'Sending…' : 'Send'}</button>
      {dirty && <button className="flat tsflat" name="tester-save" onClick={() => void onSave(clean(d))}>Save</button>}
      <button className="flat tsflat" name="tester-tocurl" disabled={!d.url.trim()} title="Secrets stay as {{name}} in the copied line" onClick={() => { void navigator.clipboard?.writeText(toCurl(suite, clean(d))).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {}); }}>{copied ? 'Copied' : 'Copy as cURL'}</button>
      <span className="grow" />
      <button className="round flat small" aria-label="Move up" title="Move up" onClick={() => onMove(-1)}><Icon d={S.up} size={18} /></button>
      <button className="round flat small" aria-label="Move down" title="Move down" onClick={() => onMove(1)}><Icon d={S.down} size={18} /></button>
      <button className="round flat small" name="tester-delstep" aria-label="Delete the request" title="Delete the request" onClick={onDelete}><Icon d={I.trash} size={18} /></button>
    </div>
    {where && <p className="small muted">Goes to {where.site}.</p>}

    {result && <div className={`tsresult ${result.ok ? 'ok' : 'bad'}`} data-result={result.ok ? 'ok' : 'bad'} data-at={result.at}>
      <div className="tshead"><Mark state={result.ok ? 'ok' : 'bad'} /><b>{result.ok ? 'Passed' : 'Failed'}</b>{got && <span className="small" data-status>{got.status} {got.reason} · {got.ms} ms · {size(got.size)}</span>}</div>
      {result.asked && <p className="small muted tsbreak">{result.asked}</p>}
      {result.error && <p className="error small" role="alert">{result.error}</p>}
      {result.verdicts.map((v, i) => <p key={i} className={`small tsverdict ${v.ok ? 'ok' : 'bad'}`} data-verdict={v.ok ? 'ok' : 'bad'}>{v.ok ? '✓' : '✗'} {v.said}{!v.ok && <span className="muted"> · {v.why ?? `it was: ${v.got}`}</span>}</p>)}
      {result.taken.map((t, i) => <p key={`t${i}`} className="small tsbreak" data-taken={t.name}>{t.value === undefined ? <span className="error">{`{{${t.name}}}`} was not in the answer.</span> : <>{`{{${t.name}}}`} = <span className="muted">{t.value.length > 120 ? `${t.value.slice(0, 120)}…` : t.value}</span></>}</p>)}
      {got && <>
        <div className="seg" role="group" aria-label="Part of the answer"><button className={tab === 'body' ? 'on' : ''} name="tester-tab-body" onClick={() => setTab('body')}>Body</button><button className={tab === 'headers' ? 'on' : ''} name="tester-tab-headers" onClick={() => setTab('headers')}>Headers ({got.headers.length})</button></div>
        {tab === 'body'
          ? got.binary ? <p className="small muted">The body is no text ({got.type || 'unknown kind'}, {size(got.size)}), so it is not shown.</p>
            : got.text ? <pre className="tscode tsout" data-body>{pretty(got.text)}</pre> : <p className="small muted">The answer has no body.</p>
          : <pre className="tscode tsout" data-headers>{got.headers.map(([k, v]) => `${k}: ${v}`).join('\n')}</pre>}
        {got.cut && <p className="small muted">The answer was larger than 4 MB; the rest was not read.</p>}
        <p className="small muted">Connecting took {got.connectMs} ms, through GateCape’s server; the time above counts from the request sent to the whole answer.</p>
      </>}
    </div>}
  </>;
}
/** A request as it is kept: without empty rows. */
const clean = (s: Step): Step => ({ ...s, name: s.name.trim(), url: s.url.trim(), headers: s.headers.filter(([k, v]) => k.trim() || v.trim()), take: s.take.filter((t) => VAR.test(t.name)) });

function CheckRow({ c, v, onChange, onDelete }: { c: Check; v: { ok: boolean } | undefined; onChange: (c: Check) => void; onDelete: () => void }) {
  const on = (o: CheckOn) => { const op = OPS[o].includes(c.op) ? c.op : OPS[o][0]; onChange({ on: o, op, ...(needsName(o) ? { name: c.name ?? '' } : {}), ...(needsValue(op) ? { value: o === 'status' ? '2xx' : o === 'time' ? '1000' : c.value ?? '' } : {}) }); };
  return <div className={`tscheckrow${v ? (v.ok ? ' ok' : ' bad') : ''}`} data-check={c.on}>
    <select name="tester-checkon" aria-label="What is checked" value={c.on} onChange={(e) => on(e.target.value as CheckOn)}>{(Object.keys(OPS) as CheckOn[]).map((o) => <option key={o} value={o}>{ON_WORDS[o]}</option>)}</select>
    {needsName(c.on) && <input name="tester-checkname" aria-label={c.on === 'header' ? 'Name of the header' : 'Field of the JSON'} placeholder={NEEDS[c.on]} maxLength={200} autoCapitalize="off" spellCheck={false} value={c.name ?? ''} onChange={(e) => onChange({ ...c, name: e.target.value })} />}
    <select name="tester-checkop" aria-label="How it is compared" value={c.op} onChange={(e) => { const op = e.target.value as CheckOp; onChange({ ...c, op, ...(needsValue(op) ? { value: c.value ?? '' } : { value: undefined }) }); }}>{OPS[c.on].map((o) => <option key={o} value={o}>{OP_WORDS[o]}</option>)}</select>
    {needsValue(c.op) && <input name="tester-checkvalue" aria-label="Value" placeholder={c.on === 'status' ? '200, 2xx or 200-299' : c.on === 'time' ? '1000' : ''} maxLength={2000} autoCapitalize="off" spellCheck={false} value={c.value ?? ''} onChange={(e) => onChange({ ...c, value: e.target.value })} />}
    <button className="round flat small" aria-label="Delete the check" title="Delete" onClick={onDelete}><Icon d={I.trash} size={18} /></button>
  </div>;
}

function TakeRow({ t, onChange, onDelete }: { t: Taken; onChange: (t: Taken) => void; onDelete: () => void }) {
  return <div className="tscheckrow" data-take={t.name}>
    <input name="tester-takename" aria-label="Name of the variable" placeholder="name" maxLength={40} autoCapitalize="off" spellCheck={false} value={t.name} onChange={(e) => onChange({ ...t, name: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })} />
    <select name="tester-takefrom" aria-label="Where it is taken from" value={t.from} onChange={(e) => onChange({ ...t, from: e.target.value as Taken['from'], path: e.target.value === 'status' ? '' : t.path })}><option value="json">JSON field</option><option value="header">Header</option><option value="status">Status</option></select>
    {t.from !== 'status' && <input name="tester-takepath" aria-label={t.from === 'json' ? 'Field of the JSON' : 'Name of the header'} placeholder={t.from === 'json' ? 'data.id' : 'location'} maxLength={200} autoCapitalize="off" spellCheck={false} value={t.path} onChange={(e) => onChange({ ...t, path: e.target.value })} />}
    <button className="round flat small" aria-label="Delete" title="Delete" onClick={onDelete}><Icon d={I.trash} size={18} /></button>
  </div>;
}
