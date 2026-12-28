// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState, type ReactNode } from 'react';
import { pickFiles } from '../lib/files/device';
import { ABOUT_MAX, CAP_MAX, COLOURS, LANG_MAX, MODEL_MAX, NAME_MAX, PRESETS, PROMPT_MAX, PROVIDERS, PROVIDER_IDS, PURPOSE_MAX, ROLE_MAX, ROOM_NAME_MAX, RULES_MAX, SEATS_MAX, STYLES, TOKENS_MAX, TOKENS_MIN, baseOf, keyLike, modelLike, tidy, type Agent, type KeyRef, type Me, type Provider, type Room, type Style, type Template } from '../lib/multiai/model';
import { faceOf } from '../lib/multiai/files';
import { BUILT_IN, defaultRules } from '../lib/multiai/prompts';
import type { Model } from '../lib/multiai/vendors';
import { I, Icon } from './icons';

/** The forms of MultiAI (ui/MultiAi.tsx): an AI, a key, the settings of a chat, and what the person says about themselves. */
const one = (s: string) => tidy(s).replace(/[\n\t]+/g, ' ');

/** The sign of an AI: its picture, or a shape in its colour. */
export function Face({ a, size = 32 }: { a: Pick<Agent, 'name' | 'colour' | 'face' | 'pic'>; size?: number }) {
  if (a.pic) return <img className="maface" src={a.pic} width={size} height={size} alt="" />;
  const shape: Record<string, ReactNode> = {
    monogram: <text x="20" y="20" textAnchor="middle" dominantBaseline="central" fontSize="18" fontWeight="600">{([...a.name.trim()][0] ?? '?').toUpperCase()}</text>,
    rings: <><circle cx="20" cy="20" r="11.500" fill="none" stroke="#fff" strokeWidth="3" /><circle cx="20" cy="20" r="4.500" /></>,
    bars: <><rect x="10" y="20" width="5" height="10" rx="1" /><rect x="17.500" y="11" width="5" height="19" rx="1" /><rect x="25" y="15.500" width="5" height="14.500" rx="1" /></>,
    grid: <><rect x="11.500" y="11.500" width="7" height="7" rx="1" /><rect x="21.500" y="11.500" width="7" height="7" rx="1" /><rect x="11.500" y="21.500" width="7" height="7" rx="1" /><rect x="21.500" y="21.500" width="7" height="7" rx="1" /></>,
    dots: <><circle cx="12" cy="20" r="3.300" /><circle cx="20" cy="20" r="3.300" /><circle cx="28" cy="20" r="3.300" /></>,
    chevron: <g fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m12.500 13 7.500 7-7.500 7" /><path d="m21 13 7.500 7-7.500 7" opacity=".6" /></g>,
  };
  return <svg className="maface" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill={a.colour} /><g fill="#fff">{shape[a.face]}</g></svg>;
}

export function AgentForm({ agent, keys, list, busy, err, isNew, onList, onFace, onSave, onDelete, onKey }: {
  agent: Agent; keys: KeyRef[]; /** What the company told for this key, if it was asked. */ list: (key: string) => Model[] | undefined; busy: boolean; err: string | null; isNew: boolean;
  onList: (key: string) => void; onFace: () => Promise<string | null>; onSave: (a: Agent) => void; onDelete: () => void; onKey: () => void;
}) {
  const [a, setA] = useState(agent), [typing, setTyping] = useState(false), [bad, setBad] = useState<string | null>(null);
  const set = (x: Partial<Agent>) => { setBad(null); setA((o) => ({ ...o, ...x })); };
  const p = PROVIDERS[a.provider], mine = keys.filter((k) => k.provider === a.provider), told = a.key ? list(a.key) : undefined;
  const models: Model[] = told ?? p.models.map((id) => ({ id, name: id })), known = models.some((m) => m.id === a.model);
  const type = typing || (!models.length && !told);
  const save = () => {
    const name = one(a.name).trim(), model = a.model.trim();
    if (!name) return setBad('Give this AI a name.');
    if (!modelLike(model)) return setBad(model ? 'This is not the name of a model.' : 'Choose a model.');
    onSave({ ...a, name: name.slice(0, NAME_MAX), model, role: one(a.role).trim().slice(0, ROLE_MAX), prompt: tidy(a.prompt).trim().slice(0, PROMPT_MAX), max: Math.min(TOKENS_MAX, Math.max(TOKENS_MIN, Math.round(a.max) || TOKENS_MIN)) });
  };
  return <form className="maform" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <div className="mawho"><Face a={a} size={56} /><label className="grow">Name in the chat<input name="mai-name" maxLength={NAME_MAX} value={a.name} onChange={(e) => set({ name: e.target.value })} /></label></div>
    <label>Company<select name="mai-provider" value={a.provider} onChange={(e) => { const v = e.target.value as Provider; setTyping(false); set({ provider: v, key: keys.find((k) => k.provider === v)?.id, model: PROVIDERS[v].models[0] ?? '', search: a.search && PROVIDERS[v].search }); }}>
      {PROVIDER_IDS.map((x) => <option key={x} value={x}>{PROVIDERS[x].label}{x === 'custom' ? '' : ` (${PROVIDERS[x].firm})`}</option>)}</select></label>
    {mine.length
      ? <label>Key<select name="mai-key" value={a.key ?? ''} onChange={(e) => set({ key: e.target.value || undefined })}>{!mine.some((k) => k.id === a.key) && <option value="">Choose a key</option>}{mine.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
      : <div className="manote small">There is no key for {p.label} yet, so this AI cannot answer. <button type="button" className="link" name="mai-addkey" onClick={onKey}>Add a key</button></div>}
    <div className="mafield"><label>Model{type
      ? <input name="mai-model" maxLength={MODEL_MAX} autoCapitalize="off" spellCheck={false} placeholder="The name the company gives it" value={a.model} onChange={(e) => set({ model: e.target.value })} />
      : <select name="mai-model" value={a.model} onChange={(e) => set({ model: e.target.value })}>{!known && <option value={a.model}>{a.model || 'Choose a model'}</option>}{models.map((m) => <option key={m.id} value={m.id}>{m.name === m.id ? m.id : `${m.name} (${m.id})`}</option>)}</select>}</label>
      <div className="malinks small">
        {a.key && mine.some((k) => k.id === a.key) && <button type="button" className="link" name="mai-models" disabled={busy} onClick={() => { setTyping(false); onList(a.key!); }}>{busy ? 'Asking…' : told ? 'Ask for the list again' : 'Ask which models my key has'}</button>}
        {!!models.length && <button type="button" className="link" name="mai-type" onClick={() => setTyping((t) => !t)}>{type ? 'Choose from the list' : 'Type a name'}</button>}
      </div></div>
    <label>Its role, if it has one<input name="mai-role" maxLength={ROLE_MAX} placeholder="Looks for mistakes" value={a.role} onChange={(e) => set({ role: e.target.value })} /></label>
    <label>What it should always do<textarea name="mai-prompt" rows={4} maxLength={PROMPT_MAX} placeholder="Ask back when something is unclear. Give numbers with their source." value={a.prompt} onChange={(e) => set({ prompt: e.target.value })} /></label>
    {p.search && <label className="macheck"><input type="checkbox" name="mai-search" checked={a.search} onChange={(e) => set({ search: e.target.checked })} /><span>May search the web<span className="small muted">{a.provider === 'custom' ? 'If the service has a search of its own.' : `${p.firm} searches for it and may charge for that.`}</span></span></label>}
    <div className="mafield"><span className="malabel">Sign</span><div className="mafaces">
      {PRESETS.map((f) => <button type="button" key={f} name={`mai-face-${f}`} className={!a.pic && a.face === f ? 'on' : ''} aria-pressed={!a.pic && a.face === f} aria-label={f} onClick={() => set({ face: f, pic: undefined })}><Face a={{ ...a, face: f, pic: undefined }} size={34} /></button>)}
      <button type="button" className="link small" name="mai-pic" onClick={() => void onFace().then((x) => { if (x) set({ pic: x }); })}>{a.pic ? 'Another picture' : 'A picture'}</button>
    </div><div className="macolours" role="group" aria-label="Colour">
      {COLOURS.map((c) => <button type="button" key={c} style={{ background: c }} className={a.colour === c ? 'on' : ''} aria-pressed={a.colour === c} aria-label={c} onClick={() => set({ colour: c })} />)}
      <input type="color" name="mai-colour" aria-label="Another colour" value={a.colour} onChange={(e) => set({ colour: e.target.value.toLowerCase() })} />
    </div></div>
    <details><summary>Finer settings</summary>
      <label className="macheck"><input type="checkbox" name="mai-owntemp" checked={a.temp === null} onChange={(e) => set({ temp: e.target.checked ? null : 0.7 })} /><span>Temperature as the model has it<span className="small muted">Newer models take no other.</span></span></label>
      {a.temp !== null && <label>Temperature: {a.temp.toFixed(1)}, {a.temp < 0.5 ? 'strict' : a.temp <= 1 ? 'balanced' : 'free'}<input type="range" name="mai-temp" min={0} max={2} step={0.1} value={a.temp} onChange={(e) => set({ temp: Number(e.target.value) })} /></label>}
      <label>Longest answer, in tokens<input type="number" name="mai-max" min={TOKENS_MIN} max={TOKENS_MAX} step={100} value={a.max} onChange={(e) => set({ max: Number(e.target.value) })} /></label>
      <p className="small muted">A token is about three quarters of a word. Models that think before they write need room for that too.</p>
    </details>
    {(bad ?? err) && <p className="error small" role="alert">{bad ?? err}</p>}
    <button name="mai-save">Save</button>
    {!isNew && <button type="button" className="link danger" name="mai-delete" onClick={onDelete}>Delete this AI</button>}
  </form>;
}

export function KeyForm({ first, busy, err, onSave }: { first?: Provider; busy: boolean; err: string | null; onSave: (d: { provider: Provider; label: string; base?: string; secret: string }) => void }) {
  const [provider, setProvider] = useState<Provider>(first ?? 'anthropic'), [label, setLabel] = useState(''), [base, setBase] = useState(''), [secret, setSecret] = useState(''), [bad, setBad] = useState<string | null>(null);
  const p = PROVIDERS[provider], own = provider === 'custom';
  const save = () => {
    const b = own ? baseOf(base) : null, s = secret.trim();
    if (own && !b) return setBad('This is not the address of a service. It begins with https:// and mostly ends with /v1.');
    if (!keyLike(s)) return setBad('This does not look like a key. Copy the whole key from the company\u2019s page.');
    onSave({ provider, label: (one(label).trim() || (own ? new URL(b!).host : p.label)).slice(0, 80), ...(b ? { base: b } : {}), secret: s });
  };
  return <form className="maform" onSubmit={(e) => { e.preventDefault(); if (!busy) save(); }}>
    <div className="machoose" role="group" aria-label="Company">{PROVIDER_IDS.map((x) => <button type="button" key={x} name={`mak-${x}`} className={x === provider ? 'on' : ''} aria-pressed={x === provider} onClick={() => { setProvider(x); setBad(null); }}>{PROVIDERS[x].label}</button>)}</div>
    {own
      ? <><p className="small">Any service that speaks the way of OpenAI: OpenRouter, Groq, Mistral, Together, or a server of your own that can be reached from the internet by https.</p>
        <label>Address<input name="mak-base" maxLength={250} autoCapitalize="off" spellCheck={false} inputMode="url" placeholder="https://openrouter.ai/api/v1" value={base} onChange={(e) => { setBase(e.target.value); setBad(null); }} /></label></>
      : <p className="small">You make a key on <a href={p.page} target="_blank" rel="noopener noreferrer">the page of {p.firm}</a>. {p.firm} charges you for what is asked with it. A subscription to its chat app is something else and does not count here.</p>}
    <label>Key<input name="mak-secret" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={500} value={secret} onChange={(e) => { setSecret(e.target.value); setBad(null); }} /></label>
    <label>Name, if you have several<input name="mak-label" maxLength={80} placeholder={own ? 'OpenRouter' : p.label} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
    {(bad ?? err) && <p className="error small" role="alert">{bad ?? err}</p>}
    <button name="mak-save" disabled={busy || !secret.trim()}>{busy ? 'Asking…' : 'Keep it in my Vault'}</button>
    <p className="small muted">The key goes into your Vault and to {own ? 'this service' : p.firm}, and to nobody else.{own ? ' The connection runs through GateCape\u2019s server, encrypted from your device to the service: our server can read neither the key nor what is said.' : ' Your device asks directly, so GateCape\u2019s server sees neither the key nor what is said.'}</p>
  </form>;
}

const STYLE_WORDS: Record<Style, string> = { brief: 'Brief', normal: 'Normal', full: 'Full' };
export function RoomForm({ room, agents, templates, isNew, onSave, onDelete, onKeep, onForget, onAgent }: {
  room: Room; agents: Agent[]; templates: Template[]; isNew: boolean;
  onSave: (r: Room) => void; onDelete: () => void; onKeep: (t: Omit<Template, 'id'>) => void; onForget: (id: string) => void; onAgent: () => void;
}) {
  const [r, setR] = useState(room), [bad, setBad] = useState<string | null>(null), [look, setLook] = useState(''), [keeping, setKeeping] = useState<string | null>(null);
  const set = (x: Partial<Room>) => { setBad(null); setR((o) => ({ ...o, ...x })); };
  const seats = r.seats.map((id) => agents.find((a) => a.id === id)).filter((a): a is Agent => !!a), free = agents.filter((a) => !r.seats.includes(a.id));
  const move = (i: number, d: number) => { const s = seats.map((a) => a.id); [s[i], s[i + d]] = [s[i + d], s[i]]; set({ seats: s }); };
  const all = [...BUILT_IN, ...templates];
  const wear = (id: string) => { setLook(id); const t = all.find((x) => x.id === id); if (t) set({ style: t.style, cap: t.cap, stop: t.stop, rules: t.rules }); };
  const save = () => { const name = one(r.name).trim(); if (!name) return setBad('Give the chat a name.'); onSave({ ...r, name: name.slice(0, ROOM_NAME_MAX), purpose: tidy(r.purpose).trim(), rules: tidy(r.rules).trim(), seats: seats.map((a) => a.id), cap: Math.min(CAP_MAX, Math.max(0, Math.round(r.cap) || 0)) }); };
  return <form className="maform" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <label>Name<input name="mar-name" maxLength={ROOM_NAME_MAX} value={r.name} onChange={(e) => set({ name: e.target.value })} /></label>
    <label>What it is for<textarea name="mar-purpose" rows={2} maxLength={PURPOSE_MAX} placeholder="Ideas for our web shop" value={r.purpose} onChange={(e) => set({ purpose: e.target.value })} /></label>
    <div className="mafield"><span className="malabel">Who sits in it, in the order they speak</span>
      <div className="malist">{seats.map((a, i) => <div key={a.id} className="maseat" data-seat={a.name}><Face a={a} /><span className="grow"><span className="rowtitle">{a.name}</span><span className="small muted">{a.role || a.model}</span></span>
        <button type="button" className="round flat" aria-label={`${a.name} earlier`} disabled={!i} onClick={() => move(i, -1)}><Icon d={<path d="m6 14 6-6 6 6" />} size={20} /></button>
        <button type="button" className="round flat" aria-label={`${a.name} later`} disabled={i === seats.length - 1} onClick={() => move(i, 1)}><Icon d={<path d="m6 10 6 6 6-6" />} size={20} /></button>
        <button type="button" className="round flat" name="mar-out" aria-label={`Take ${a.name} out`} onClick={() => set({ seats: seats.filter((x) => x.id !== a.id).map((x) => x.id) })}><Icon d={I.close} size={20} /></button></div>)}</div>
      {seats.length < SEATS_MAX ? <div className="machoose">{free.map((a) => <button type="button" key={a.id} name="mar-in" data-ai={a.name} onClick={() => set({ seats: [...seats.map((x) => x.id), a.id] })}><Icon d={I.plus} size={16} /> {a.name}</button>)}<button type="button" className="link small" name="mar-newai" onClick={onAgent}>New AI</button></div> : <p className="small muted">{SEATS_MAX} AIs are the most for one chat.</p>}
    </div>
    <div className="mafield"><span className="malabel">Its character</span><div className="malooks">{all.map((t) => <button type="button" key={t.id} name="mar-look" data-look={t.name} className={look === t.id ? 'on' : ''} aria-pressed={look === t.id} onClick={() => wear(t.id)}><b>{t.name}</b><span className="small muted">{t.about || 'Your own'}</span></button>)}</div>
      {templates.some((t) => t.id === look) && <button type="button" className="link small danger" name="mar-forget" onClick={() => { onForget(look); setLook(''); }}>Delete this character</button>}</div>
    <div className="mafield"><span className="malabel">Length of the answers</span><div className="seg" role="group" aria-label="Length of the answers">{STYLES.map((s) => <button type="button" key={s} name={`mar-${s}`} className={r.style === s ? 'on' : ''} aria-pressed={r.style === s} onClick={() => set({ style: s })}>{STYLE_WORDS[s]}</button>)}</div></div>
    <label>A free talk pauses after so many turns (0: never)<input type="number" name="mar-cap" min={0} max={CAP_MAX} value={r.cap} onChange={(e) => set({ cap: Number(e.target.value) })} /></label>
    {r.cap === 0 && <p className="manote small">Without a limit the AIs talk, and cost you money, until they have nothing left to say or you press Stop.</p>}
    <label className="macheck"><input type="checkbox" name="mar-stop" checked={r.stop} onChange={(e) => set({ stop: e.target.checked })} /><span>End a free talk when nothing new is said</span></label>
    <details><summary>The rules the AIs get</summary>
      <textarea name="mar-rules" rows={10} maxLength={RULES_MAX} aria-label="The rules the AIs get" placeholder="Empty: the rules that come with MultiAI" value={r.rules} onChange={(e) => set({ rules: e.target.value })} />
      <div className="malinks small"><button type="button" className="link" name="mar-builtin" onClick={() => set({ rules: defaultRules(r.style).replace(/\n- (Hard limit|Keep it to|Take the space)[^\n]*/, '') })}>Show the built-in rules to change them</button>{r.rules && <button type="button" className="link" name="mar-reset" onClick={() => set({ rules: '' })}>Back to the built-in ones</button>}</div>
      {keeping === null ? <button type="button" className="link small" name="mar-keep" onClick={() => setKeeping('')}>Keep this character for other chats</button>
        : <div className="marow"><input name="mar-keepname" aria-label="Name of the character" autoFocus maxLength={80} placeholder="Name of the character" value={keeping} onChange={(e) => setKeeping(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} /><button type="button" name="mar-keepok" disabled={!keeping.trim()} onClick={() => { onKeep({ name: one(keeping).trim(), about: '', style: r.style, cap: Math.min(CAP_MAX, Math.max(0, Math.round(r.cap) || 0)), stop: r.stop, rules: tidy(r.rules).trim() }); setKeeping(null); }}>Keep</button></div>}
    </details>
    {bad && <p className="error small" role="alert">{bad}</p>}
    <button name="mar-save">{isNew ? 'Make the chat' : 'Save'}</button>
    {!isNew && <button type="button" className="link danger" name="mar-delete" onClick={onDelete}>Delete this chat</button>}
  </form>;
}

export function MeForm({ me, onSave }: { me: Me; onSave: (m: Me) => void }) {
  const [m, setM] = useState(me);
  return <form className="maform" onSubmit={(e) => { e.preventDefault(); onSave({ ...m, name: one(m.name).trim(), about: tidy(m.about).trim(), lang: one(m.lang).trim() }); }}>
    <p className="small">The AIs get this with every question, so that they know whom they talk to. All of it may stay empty.</p>
    <label>Your name in the chats<input name="mam-name" maxLength={NAME_MAX} value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></label>
    <label>About you<textarea name="mam-about" rows={6} maxLength={ABOUT_MAX} placeholder="I run a small bakery and know little about computers." value={m.about} onChange={(e) => setM({ ...m, about: e.target.value })} /></label>
    <label>Language of the answers<input name="mam-lang" maxLength={LANG_MAX} placeholder="The one you write in" value={m.lang} onChange={(e) => setM({ ...m, lang: e.target.value })} /></label>
    <button name="mam-save">Save</button>
  </form>;
}
export const pickFace = async (): Promise<string | null> => {
  const { files, refused } = await pickFiles({ accept: 'image/*', maxBytes: 20_000_000 });
  if (refused.length) throw new Error('This picture is too large.');
  return files[0] ? faceOf(files[0]) : null;
};
