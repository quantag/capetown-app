// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import { Translator, canTranslate, forget, kept, load } from '../lib/translate/engine';
import { LANGS, PACKS, isLang, packBytes, route, type Lang, type Pair } from '../lib/translate/packs';
import { canListen, listen, listensHere, onVoices, say, voiceFor } from '../lib/translate/voice';
import { secureGet, secureSet } from '../lib/storage';
import { isGuest } from '../lib/guest';
import { Full } from './Full';
import { I, Icon } from './icons';
import './translate.css';

/**
 * The translator in Apps, Tools: Offra, for the browser. A text goes in by typing or by voice, and comes out in
 * another language, to read, to hear or to copy. Everything is done on the device (lib/translate/engine.ts), so it
 * also works without a connection once the languages are there. The texts are not kept; only the chosen languages are.
 */
interface Choice { from: Lang; to: Lang; /** Read a spoken text's translation aloud. */ aloud: boolean; /** Agreed that the browser may send the sound to its maker. */ mic: boolean }
const TEXT_MAX = 10_000;
const mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`;
const first = (): Choice => {
  const here = navigator.languages.map((l) => l.slice(0, 2)).find((l): l is Lang => isLang(l) && l !== 'en');
  return { from: 'en', to: here ?? 'de', aloud: false, mic: false };
};
const packName = (p: Pair) => { const [a, b] = p.split('-') as [Lang, Lang]; return `${LANGS[a]} to ${LANGS[b]}`; };
const S = {
  swap: <path d="M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4" />,
  copy: <><rect x="8.500" y="8.500" width="11.500" height="11.500" rx="2" /><path d="M15.500 8.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.500a2 2 0 0 0 2 2h2.500" /></>,
  stop: <rect x="6.500" y="6.500" width="11" height="11" rx="2" fill="currentColor" />,
};

export default function Translate({ onClose }: { onClose: () => void }) {
  const [pick, setPick] = useState<Choice | null>(null);
  const [have, setHave] = useState<Set<Pair> | null>(null);
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [got, setGot] = useState<number | null>(null);
  const [mic, setMic] = useState<'ask' | 'wait' | 'on' | null>(null);
  const [talking, setTalking] = useState<'in' | 'out' | null>(null);
  const [copied, setCopied] = useState(false);
  const [shelf, setShelf] = useState(false);
  const [, voices] = useState(0);
  const [able] = useState(canTranslate);

  const tr = useRef<Translator | null>(null), turn = useRef(0), loading = useRef<AbortController | null>(null);
  const hush = useRef<() => void>(() => {}), quiet = useRef<() => void>(() => {}), here = useRef(true), field = useRef<HTMLTextAreaElement>(null);
  /** The spoken text whose translation is to be read aloud when it is ready. */
  const toSay = useRef<string | null>(null), doneFor = useRef<string | null>(null);

  useEffect(() => {
    here.current = true;
    const t = (tr.current = new Translator());
    secureGet<Partial<Choice>>('translate').catch(() => undefined).then((c) => { const d = first(); setPick(c && isLang(c.from) && isLang(c.to) && c.from !== c.to ? { from: c.from, to: c.to, aloud: c.aloud === true, mic: c.mic === true } : d); });
    if (able) kept().then(setHave).catch(() => { setHave(new Set()); setErr('This browser does not let GateCape keep the languages. In a private window that is normal.'); });
    const off = onVoices(() => voices((n) => n + 1));
    return () => { here.current = false; off(); t.close(); loading.current?.abort(); hush.current(); quiet.current(); };
  }, [able]);

  const change = (c: Partial<Choice>) => setPick((p) => { const next = { ...p!, ...c }; void secureSet('translate', next).catch(() => {}); return next; });
  const { from, to } = pick ?? { from: 'en' as Lang, to: 'de' as Lang };
  const need = route(from, to), missing = have ? need.filter((p) => !have.has(p)) : [];
  const ready = !!pick && !!have && !missing.length;

  // Translates a moment after the last key, and again when a language changes or has just arrived.
  useEffect(() => {
    const id = ++turn.current, old = () => id !== turn.current;
    doneFor.current = null;
    if (!ready || !text.trim()) { setOut(''); setBusy(false); return; }
    setBusy(true); setErr(null);
    const wait = setTimeout(() => {
      tr.current!.translate(from, to, text, (t) => { if (!old()) setOut(t); }, old)
        .then(() => { if (!old()) { doneFor.current = text; setBusy(false); } })
        .catch((e) => { if (!old()) { setBusy(false); setOut(''); setErr(e.message); } });
    }, 350);
    return () => clearTimeout(wait);
  }, [text, from, to, ready]);

  const read = useCallback((which: 'in' | 'out', what: string, lang: Lang) => { hush.current(); if (!what.trim()) return; setTalking(which); hush.current = say(what, lang, () => { if (here.current) setTalking(null); }); }, []);
  useEffect(() => { if (!busy && !mic && out && toSay.current === text && doneFor.current === text) { toSay.current = null; read('out', out, to); } }, [busy, mic, out, text, to, read]);

  const languages = (a: Lang, b: Lang) => { quiet.current(); hush.current(); loading.current?.abort(); setErr(null); setOut(''); change({ from: a, to: b }); };
  const swap = () => { const t = out; languages(to, from); if (t && !busy) setText(t); };
  const fetchThem = (pairs: Pair[]) => {
    loading.current?.abort();
    const stop = (loading.current = new AbortController());
    setErr(null); setGot(0);
    load(pairs, (n) => { if (!stop.signal.aborted) setGot(n); }, stop.signal)
      .catch((e) => { if (!stop.signal.aborted) setErr(e.message); })
      .then(() => kept()).then((h) => { if (here.current) setHave(h); }).catch(() => {})
      .finally(() => { if (loading.current === stop) { loading.current = null; setGot(null); } });
  };

  const hear = async (agreed: boolean) => {
    if (mic === 'on') return quiet.current();
    hush.current(); setErr(null); setMic('wait');
    const local = await listensHere(from);
    if (!here.current) return;
    if (!local && !agreed) return setMic('ask');
    const before = text.trim() ? `${text.trim()} ` : '';
    let said = '';
    setMic('on');
    quiet.current = listen(from, local, (t) => { said = (before + t).slice(0, TEXT_MAX); setText(said); }, (problem) => {
      quiet.current = () => {};
      if (!here.current) return;
      setMic(null);
      if (problem) setErr(problem); else if (said && pick?.aloud) toSay.current = said;
    });
  };
  const copy = () => navigator.clipboard.writeText(out).then(() => { setCopied(true); setTimeout(() => here.current && setCopied(false), 1500); }, () => setErr('The text could not be copied. Select it and copy it by hand.'));

  const size = missing.reduce((n, p) => n + packBytes(p), 0);
  const chooser = (name: string, value: Lang, set: (l: Lang) => void) => (
    <select name={name} aria-label={name === 'tr-from' ? 'Translate from' : 'Translate to'} value={value} onChange={(e) => set(e.target.value as Lang)}>
      {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
    </select>
  );
  const speaker = (which: 'in' | 'out', what: string, lang: Lang) => voiceFor(lang) && what.trim() && (
    <button className="round flat" name={`tr-say-${which}`} aria-label={talking === which ? 'Stop reading' : 'Read aloud'} title={talking === which ? 'Stop reading' : 'Read aloud'} onClick={() => (talking === which ? hush.current() : read(which, what, lang))}><Icon d={talking === which ? S.stop : I.speaker} size={21} /></button>
  );

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal translate" role="dialog" aria-label="Translator" data-translate={!able ? 'unable' : got !== null ? 'loading' : missing.length ? 'missing' : busy ? 'busy' : 'ready'} onClick={(e) => e.stopPropagation()}>
        <header><b>Offra Translator</b><Full app="translate" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          {!able && <p className="error" role="alert">This browser is too old to translate on the device. An iPhone needs iOS 16.4 or newer.</p>}
          {able && pick && <>
            <div className="trlangs">
              {chooser('tr-from', from, (l) => languages(l, l === to ? from : to))}
              <button className="round flat" name="tr-swap" aria-label="Swap the languages" title="Swap the languages" onClick={swap}><Icon d={S.swap} size={22} /></button>
              {chooser('tr-to', to, (l) => languages(l === from ? to : from, l))}
            </div>
            <div className="trbox">
              <textarea ref={field} name="tr-text" lang={from} dir="auto" aria-label={`Text in ${LANGS[from]}`} placeholder={mic === 'on' ? 'Listening…' : 'Type or paste a text'} maxLength={TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="tracts">
                {canListen() && !isGuest() && <button className={`round flat${mic === 'on' ? ' trhot' : ''}`} name="tr-mic" disabled={mic === 'wait'} aria-pressed={mic === 'on'} aria-label={mic === 'on' ? 'Stop listening' : 'Speak'} title={mic === 'on' ? 'Stop listening' : 'Speak'} onClick={() => hear(pick.mic)}><Icon d={mic === 'on' ? S.stop : I.mic} size={21} /></button>}
                {speaker('in', text, from)}
                <span className="grow" />
                {text.length >= TEXT_MAX && <span className="small muted">Up to {TEXT_MAX.toLocaleString('en')} characters</span>}
                {text && <button className="link" name="tr-clear" onClick={() => { quiet.current(); hush.current(); setText(''); field.current?.focus(); }}>Clear</button>}
              </div>
            </div>
            <div className="trbox trout">
              {missing.length > 0 ? (
                <div className="trget">
                  {got === null ? <>
                    <p><b>{LANGS[from]} to {LANGS[to]}</b> is not on this device yet. It is {mb(size)}, once. After that it works without internet.</p>
                    <button name="tr-load" onClick={() => fetchThem(missing)}>Download</button>
                  </> : <>
                    <p role="status">Loading {LANGS[from]} to {LANGS[to]}: {mb(got)} of {mb(size)}</p>
                    <progress max={size} value={got} aria-label="Download" />
                    <button className="secondary" name="tr-stop" onClick={() => loading.current?.abort()}>Stop</button>
                  </>}
                </div>
              ) : <>
                <div className={`trtext${out ? '' : ' muted'}${busy ? ' wait' : ''}`} data-out lang={to} dir="auto" aria-live="polite">{out || (busy ? 'Translating…' : 'The translation appears here')}</div>
                <div className="tracts">
                  {speaker('out', out, to)}
                  {out && <button className="round flat" name="tr-copy" aria-label="Copy" title="Copy" onClick={copy}><Icon d={S.copy} size={21} /></button>}
                  {copied && <span className="small muted" role="status">Copied</span>}
                </div>
              </>}
            </div>
            {err && <p className="error small" role="alert">{err}</p>}
            {canListen() && voiceFor(to) && <label className="check trcheck"><input type="checkbox" className="tick" name="tr-aloud" checked={pick.aloud} onChange={(e) => change({ aloud: e.target.checked })} /> Read the translation aloud after I speak</label>}
            <p className="small muted">Translated on this device. Your text goes to no server and is not kept. <button className="link" name="tr-shelf" aria-expanded={shelf} onClick={() => setShelf(!shelf)}>Languages on this device</button></p>
            {shelf && <div className="trshelf">
              {(Object.keys(PACKS) as Pair[]).filter((p) => have?.has(p)).map((p) => (
                <div key={p} className="trrow" data-pack={p}><span className="grow">{packName(p)}</span><span className="small muted">{mb(packBytes(p))}</span>
                  <button className="round flat" aria-label={`Delete ${packName(p)}`} title="Delete" onClick={() => forget(p).then(kept).then(setHave).catch((e) => setErr(e.message))}><Icon d={I.trash} size={19} /></button></div>
              ))}
              {!have?.size && <p className="small muted">None yet.</p>}
              {pick.mic && <label className="check trcheck"><input type="checkbox" className="tick" name="tr-mic-ok" checked onChange={() => change({ mic: false })} /> <span>My browser may send what I say to its maker</span></label>}
              <p className="small muted">Between two languages other than English, the text goes through English. The languages are Mozilla&rsquo;s, from Firefox Translations, and run on Bergamot (both MPL 2.0).</p>
            </div>}
          </>}
        </div>
      </div>
      {mic === 'ask' && (
        <div className="backdrop top" onClick={(e) => { e.stopPropagation(); setMic(null); }}>
          <div className="modal confirm" role="dialog" aria-label="Speak" onClick={(e) => e.stopPropagation()}>
            <b>Speak to the translator?</b>
            <p className="small muted">Your browser turns speech into text. It may send the sound to its maker for that, for example Google or Apple. GateCape does not get it. What you type stays on this device.</p>
            <button name="tr-mic-yes" onClick={() => { change({ mic: true }); void hear(true); }}>Speak</button>
            <button className="secondary" onClick={() => setMic(null)}>Not now</button>
          </div>
        </div>
      )}
    </div>
  );
}
