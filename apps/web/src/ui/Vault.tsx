// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { engine, useEngine } from '../lib/host';
import { keepFile } from '../lib/keepFile';
import { dateTime } from '../lib/time';
import { copyPlain, copySecret } from '../lib/vault/clip';
import { FILE_MAX, readCode, type Kind } from '../lib/vault/crypto';
import { fromCsv, hostOf, type Found } from '../lib/vault/csv';
import { FaceCancelled, faceMaybe, faceName, rpId } from '../lib/vault/face';
import { faceLogClear, faceLogHas, faceLogText, faceTry, logged, TRIES } from '../lib/vault/facelog';
import {
  addAll, backedUp, backup, bringBack, changeByFace, changePassword, checked, checkHere, checkup, create, deleted, dropDraft, IDLE, isOpen, join, keepHere, list, lock, movedSeen, moveFirst, moveNow, NoCheck, type NoWhy, others, readBackup, remove, removeForGood, rename, restore,
  reveal, save, secretsOpen, setIdle, Shut, takeDraft, whileTyping, type Draft, type Entry, type Item, type Look, type Other, type Plan, type Saved,
} from '../lib/vault/vault';
import { findAll, marked } from '../lib/vault/find';
import { makePassword, RECIPE, strength, WEAK } from '../lib/vault/words';
import { Full } from './Full';
import { I, Icon } from './icons';
import { account, noFaceSays, vaultName, AskOther, NewMaster, NoHello, NO_HELP, says, Secret, setNoFace, Unlock, useCan, useSecrets, useVault } from './VaultOpen';
import { endLease } from '../lib/vault/apps';

/**
 * The Vault, a tool in Apps: passwords, SSH keys, other keys and notes. What it is made of is in lib/vault; this file
 * is its window. Closing the window locks it. No picture is ever fetched from a site in the list: that would tell the
 * site, and whoever watches the network, that it is there.
 */
type Page =
  | { p: 'list' } | { p: 'entry'; id: string } | { p: 'edit'; from: Entry | null; kind: Kind; /** Typed before the Vault locked by itself. */ draft?: Draft } | { p: 'settings' } | { p: 'deleted' } | { p: 'check' } | { p: 'import' } | { p: 'restore' } | { p: 'facelog' }
  | { p: 'password' } | { p: 'move' } | { p: 'code'; code: string; /** What the code belongs to becomes real only when it is written down. */ first?: () => Promise<void> };
const HOME: Page = { p: 'list' };
const LOG: Page = { p: 'facelog' };
const KIND: Record<Kind, { one: string; many: string; secret: string }> = {
  password: { one: 'Password', many: 'Passwords', secret: 'Password' }, ssh: { one: 'SSH key', many: 'SSH keys', secret: 'Private key' },
  key: { one: 'Key or code', many: 'Keys', secret: 'Key or code' }, note: { one: 'Note', many: 'Notes', secret: '' }, file: { one: 'Text file', many: 'Files', secret: 'Text' },
};
const S = {
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8.500-8.500M16 7l3 3M13.500 9.500l2 2" /></>,
  up: <path d="M6 14.500l6-6 6 6" />, down: <path d="M6 9.500l6 6 6-6" />,
  more: I.more, dice: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" /></>,
};
/** Only a web address becomes a link. Anything else (`javascript:` from somebody's file) stays text. */
const link = (site: string): string | null => { const h = hostOf(site); if (!h || !h.includes('.')) return null; const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(site) ? site : `https://${site}`); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; };

export default function Vault({ onClose }: { onClose: () => void }) {
  const { at, again } = useVault(), [page, setPage] = useState<Page>(HOME), [note, setNote] = useState(''), [can, setCan] = useCan(), [lost, setLost] = useState('');
  const dirty = useRef(false), place = useRef<string | null>(null);
  // A tool may have left the Vault open for a moment to keep a chosen password (lib/vault/apps.ts): not for this window.
  useState(() => endLease());
  const open = isOpen();
  useEffect(() => { void engine.askVault().catch(() => {}); return () => { dropDraft(); lock(); }; }, []);
  // Locked while a page was open: nothing of it stays but the way back to it (vault.ts keeps what was typed, sealed).
  useEffect(() => { if (!open && page.p !== 'code' && page.p !== 'list' && page.p !== 'restore' && page.p !== 'facelog') { place.current = page.p === 'entry' ? page.id : page.p === 'edit' ? page.from?.id ?? null : null; dirty.current = false; setPage(HOME); } }, [open, page.p]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), note.length > 120 ? 15_000 : 6000); return () => clearTimeout(t); }, [note]);
  const sec = useSecrets(at);
  const leave = () => !dirty.current || confirm('Leave without saving?');
  const go = (p: Page) => { dirty.current = false; sec.setErr(''); setPage(p); };
  const close = () => { if (page.p === 'code') return; if (leave()) onClose(); };
  /** A Vault that the password alone opens moves to both as soon as it is open on a device that can. */
  const opened = async (told?: string) => { setLost(''); const l = await again(); if (told) setNote(told);
    if (l && !l.both && can) return go({ p: 'move' });
    const id = place.current, d = await takeDraft(); place.current = null;
    if (d) { go({ p: 'edit', from: null, kind: d.kind, draft: d }); dirty.current = true; setNote('The Vault had locked. What you typed is still here, not saved yet.'); }
    else go(id && list().some((x) => x.id === id) ? { p: 'entry', id } : HOME);
  };

  let title = 'Vault', body: ReactNode = null, back: Page | null = null;
  if (!at) body = <p className="muted">One moment…</p>;
  else if (page.p === 'code') { title = 'Recovery code'; body = <Code code={page.code} onDone={async () => { await page.first?.(); void again(); go(HOME); }} onStop={page.first && (() => { lock(); go(HOME); })} />; }
  else if (page.p === 'restore') { title = 'Open a backup'; back = at.here ? { p: 'settings' } : HOME; body = <Restore at={at} onOpen={() => void opened()} onPlaced={(code) => { setLost(code); void again().then(() => go(HOME)); }} withSecrets={sec.withSecrets} onDone={(t) => { setNote(t); go(HOME); }} />; }
  else if (page.p === 'facelog') { title = `${faceName()}: check log`; back = HOME; body = <FaceLog say={setNote} />; }
  else if (!at.here && !at.coming) body = <Start can={can} setCan={setCan} onRestore={() => go({ p: 'restore' })} onMade={(code) => go({ p: 'code', code })} />;
  else if (!open) body = <Unlock key={lost} at={at} code={lost || undefined} onOpen={(told) => void opened(told)} onCode={(code) => { setLost(''); go({ p: 'code', code }); }} />;
  else switch (page.p) {
    case 'move': title = 'Two locks from now on'; body = <Move onMade={(code) => go({ p: 'code', code, first: async () => { await moveNow(); setNote('Done. Now save a new backup in the settings of the Vault, and delete the old backup files.'); } })} onLater={() => go(HOME)} onNone={() => setCan(false)} />; break;
    case 'entry': { const x = list().find((i) => i.id === page.id); if (!x) { back = HOME; body = <p className="muted">This entry is not here any more.</p>; break; } title = x.name; back = HOME; body = <View item={x} {...sec} say={setNote} onEdit={(from) => go({ p: 'edit', from, kind: from.kind })} onGone={() => go(HOME)} />; break; }
    case 'edit': { const old = page.from ?? (page.draft?.id ? list().find((x) => x.id === page.draft!.id) : undefined); title = old ? `Change ${old.name}` : `New ${KIND[page.kind].one.toLowerCase().replace(/^ssh/, 'SSH')}`; back = old ? { p: 'entry', id: old.id! } : HOME; body = <Edit from={page.from} draft={page.draft} kind={page.kind} withSecrets={sec.withSecrets} dirty={dirty} onDone={(id) => go({ p: 'entry', id })} />; break; }
    case 'settings': title = 'Vault settings'; back = HOME; body = <Settings at={at} can={can} setCan={setCan} go={go} again={again} say={setNote} />; break;
    case 'deleted': title = 'Recently deleted'; back = { p: 'settings' }; body = <Deleted withSecrets={sec.withSecrets} />; break;
    case 'check': title = 'Password check'; back = HOME; body = <Check go={go} withSecrets={sec.withSecrets} />; break;
    case 'import': title = 'Import passwords'; back = HOME; body = <Import withSecrets={sec.withSecrets} />; break;
    case 'password': title = 'New master password'; back = { p: 'settings' }; body = <Change at={at} onDone={(code) => go({ p: 'code', code })} />; break;
    default: body = <List at={at} can={can} opened={opened} go={go} {...sec} say={setNote} again={again} />;
  }
  return (
    <div className="backdrop top" onClick={close}>
      <div className="modal vault" onClick={(e) => e.stopPropagation()}>
        <header>
          {back && <button className="round flat" aria-label="Back" name="vault-back" onClick={() => leave() && go(back!)}><Icon d={I.back} /></button>}
          <b>{title}</b>
          {open && page.p === 'list' && <button className="round flat" aria-label="Lock" title="Lock" name="vault-lock" onClick={lock}><Icon d={I.lock} /></button>}
          {open && page.p === 'list' && <button className="round flat" aria-label="Vault settings" title="Settings" name="vault-settings" onClick={() => go({ p: 'settings' })}><Icon d={I.settings} /></button>}
          <Full app="vault" />
          {page.p !== 'code' && <button className="round flat" aria-label="Close" onClick={close}><Icon d={I.close} /></button>}
        </header>
        <div className="body">{sec.err && <p className="error small" role="alert">{sec.err}</p>}{body}
          {at && !open && page.p === 'list' && (/Windows|Macintosh/.test(navigator.userAgent) || faceLogHas()) && <button className="link small" name="vault-facelog" onClick={() => go(LOG)}>{faceName()} does not work? Check it and see the log</button>}
        </div>
        {note && <p className="vsay" role="status">{note}</p>}
      </div>
      {sec.dialog}
    </div>
  );
}

// ---------- the log of the device's check ----------
/**
 * What the device's check was asked and what it answered, and tries of other ways of asking, each on a press. It is kept on
 * this device and sent nowhere; the person copies it if they want to show it. No key, password or code is ever in it.
 */
function FaceLog({ say }: { say: (t: string) => void }) {
  const [text, setText] = useState(faceLogText), [busy, setBusy] = useState(''), name = faceName();
  useEffect(() => { const f = () => setText(faceLogText()); logged.add(f); return () => { logged.delete(f); }; }, []);
  const run = async (id: string) => { const t = TRIES.find((x) => x.id === id)!; setBusy(id); try { const ok = await faceTry(t, rpId()); say(ok ? `${t.name}: it worked.` : `${t.name}: it did not work. The log says where.`); } finally { setBusy(''); } };
  return (
    <div className="vlog">
      <p className="small muted">Each test makes a passkey for testing only, uses it twice and gives it back. {name} asks about three times per test. If its window shows an error, press Cancel there, the test then goes on. Nothing of your Vault is touched. If a passkey named "GateCape check" stays in your list of passkeys afterwards, you can delete it there.</p>
      {TRIES.map((t) => <button key={t.id} className="secondary" name={`vault-try-${t.id}`} disabled={!!busy} title={t.says} onClick={() => void run(t.id)}>{busy === t.id ? 'Running…' : t.name}</button>)}
      <p className="small muted">The log stays on this device and is sent nowhere. It holds no password, key or code.</p>
      <pre className="vlogtext" data-facelog>{text || 'Nothing yet.'}</pre>
      <button name="vault-log-copy" disabled={!text} onClick={() => { void copyPlain(text).then(() => say('The log is copied.'), () => say('It could not be copied. Mark the text and copy it by hand.')); }}>Copy the log</button>
      <button className="link" name="vault-log-clear" disabled={!text} onClick={faceLogClear}>Clear the log</button>
    </div>
  );
}

// ---------- the first time ----------
function Start({ can, setCan, onMade, onRestore }: { can: boolean | null; setCan: (v: boolean, why?: NoWhy) => void; onMade: (code: string) => void; onRestore: () => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [failed, setFailed] = useState(false), more = engine.otherDeviceCount() > 0, [has, setHas] = useState(false), [name, setName] = useState(() => vaultName());
  // The device has a check, and it is still not used: then it was tried here and refused, which is another thing than having none.
  useEffect(() => { let on = true; void faceMaybe().then((v) => { if (on) setHas(v); }); return () => { on = false; }; }, []);
  const make = async (p: string) => { setBusy(true); setErr(''); try { onMade(await create(p, account(), name.trim() || vaultName(), can === false)); return; } catch (e) { if (e instanceof NoCheck) setCan(false, e.why); else { setErr(e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e)); if (e instanceof FaceCancelled) setFailed(true); } } setBusy(false); };
  // Nothing has come from the other devices of the account yet: a Vault they hold would look like none at all.
  const [alone, setAlone] = useState(false);
  useEngine();
  const waiting = engine.ownDevicesPending();
  if (waiting && !alone) return (
    <div className="vlock" data-vault-waiting>
      <span className="vmark" aria-hidden="true"><Icon d={I.lock} size={34} /></span>
      <p>This device has not received anything from your other devices yet. If you have a Vault, it is not here yet.</p>
      <p>Open GateCape on another device of yours and keep it open for a moment. Your Vault comes here by itself, and so do the settings of your apps.</p>
      <button className="link" name="vault-none-yet" onClick={() => setAlone(true)}>I have no Vault on any device</button>
      <button className="link" name="vault-restore" onClick={onRestore}>Open a backup</button>
    </div>
  );
  return (
    <div className="vlock">
      <span className="vmark" aria-hidden="true"><Icon d={I.lock} size={34} /></span>
      <p>A place for your passwords and keys. {can === false ? 'On this device it opens with a master password that only you know.' : `On this device it opens with ${faceName()}; the master password is for your computers and for the first time on a new device.`} GateCape's server can't read what is inside.</p>
      {can === false && <p className="vnote" data-cannot data-refused={has || undefined}>{has && noFaceSays() ? noFaceSays() : 'This device or browser has no fingerprint, face or PIN check that gives a key for encryption.'} So the master password alone protects the Vault on this device: whoever gets this device and guesses the password can open it. Choose a long one.</p>}
      <p className="small muted">Choose a password that you use nowhere else. If you forget it and lose the recovery code too, and no phone of yours opens the Vault any more, nobody can open it.{can ? ' Your device asks twice now: once to set the check up and once to test it.' : ''}</p>
      <label className="vfield"><span>Name of the Vault</span><input {...NO_HELP} name="vault-name-own" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <NewMaster button="Make my Vault" both={can !== false} busy={busy || can === null} onDone={(p) => void make(p)} />
      {err && <p className="error small" role="alert">{err}</p>}
      {failed && can && <NoHello onNone={() => { setCan(false); setErr(''); }}>Use the master password alone on this device</NoHello>}
      {can === false && <button className="link" name="vault-face-again" onClick={() => { setCan(true); setFailed(false); }}>Try {faceName()} on this device</button>}
      <button className="link" name="vault-restore" onClick={onRestore}>Open a backup</button>
      {more && can !== false && <p className="small muted">Do you have a Vault on another device? Open GateCape there. It comes here by itself.</p>}
    </div>
  );
}
/** The last group is typed back: a tick alone is pressed without writing anything down. */
function Code({ code, onDone, onStop }: { code: string; onDone: () => Promise<void>; onStop?: () => void }) {
  const [t, setT] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), end = code.slice(-5);
  const same = t.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').trim() === end;
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await onDone(); } catch (x) { setErr(x instanceof Shut ? 'That took too long, so nothing was changed. Open the Vault again; you get another code then, and this one is worth nothing.' : says(x)); setBusy(false); } };
  return (
    <form className="vlock" onSubmit={go} autoComplete="off">
      <p>If you forget the master password or lose your devices, only this code opens your Vault. It needs nothing else, so write it on paper and keep it apart from your devices. It is shown only now.</p>
      <p className="vcode" data-code>{code}</p>
      <label className="vfield"><span>Type the last five signs from your paper</span><input {...NO_HELP} name="vault-wrote" value={t} maxLength={8} onChange={(e) => setT(e.target.value)} /></label>
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="vault-code-done" disabled={!same || busy}>{busy ? 'One moment…' : 'Continue'}</button>
      {onStop && <button type="button" className="link" name="vault-code-stop" onClick={onStop}>Not now, change nothing</button>}
    </form>
  );
}
/** A Vault from before: the master password alone opened it. */
function Move({ onMade, onLater, onNone }: { onMade: (code: string) => void; onLater: () => void; onNone: () => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [none, setNone] = useState(false), name = faceName();
  const go = async () => {
    setBusy(true); setErr('');
    try { onMade(await moveFirst(account())); return; } catch (e) {
      if (e instanceof NoCheck) { setNone(true); onNone(); } else setErr(e instanceof Shut ? 'That took too long. Close the Vault and open it once more.' : e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e));
    }
    setBusy(false);
  };
  return (
    <div className="vlock">
      <span className="vmark" aria-hidden="true"><Icon d={I.shield} size={34} /></span>
      {none ? <><p>This browser can't protect the Vault with {name}. Open the Vault once on your phone, and it moves to the new way there. Until then the master password opens it here.</p><button name="vault-move-later" onClick={onLater}>Continue</button></> : <>
        <p>From now on the Vault opens with your master password and {name} together, every time. One of them alone opens nothing.</p>
        <p className="small muted">Your entries and your master password stay as they are. You get a new recovery code. The old one, and backups made before today, still open old copies, so save a new backup afterwards and delete the old files.</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <button className="vbig" name="vault-move" disabled={busy} onClick={go}>{busy ? 'One moment…' : `Turn on ${name}`}</button>
        {err && <button className="link" name="vault-move-later" onClick={onLater}>Not now</button>}</>}
    </div>
  );
}

// ---------- the list ----------
type Sec = Pick<ReturnType<typeof useSecrets>, 'withSecrets'>;
const HUES = ['#2f7dd1', '#2b8a57', '#b4552d', '#7a4fc0', '#b03a6b', '#0f7c86', '#8a6a12'];
const Mark = ({ x }: { x: Item }) => <span className="vletter" aria-hidden="true" style={{ background: HUES[[...x.name].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length] }}>{x.kind === 'password' ? [...x.name][0]?.toUpperCase() : <Icon d={x.kind === 'note' || x.kind === 'file' ? I.file : S.key} size={20} />}</span>;
function List({ at, can, opened, go, withSecrets, say, again }: { at: Look; can: boolean | null; opened: () => Promise<void>; go: (p: Page) => void; say: (t: string) => void; again: () => Promise<unknown> } & Sec) {
  const [q, setQ] = useState(''), [kind, setKind] = useState<Kind | null>(null), [adding, setAdding] = useState(false), [two, setTwo] = useState<Other[]>([]);
  const all = list(), kinds = [...new Set(all.map((x) => x.kind))];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((x) => (!kind || x.kind === kind) && words.every((w) => `${x.name} ${x.user} ${x.site}`.toLowerCase().includes(w)));
  useEffect(() => { others().then(setTwo).catch(() => {}); }, [at]);
  const copy = (x: Item) => withSecrets(async () => { const e = await reveal(x.id); if (e) { await copy2(e.secret); say(`${KIND[x.kind].secret} copied.`); } });
  const only = all.length > 0 && !at.backupAt && engine.otherDeviceCount() === 0;
  return (
    <>
      <div className="vtop">
        <input {...NO_HELP} type="search" name="vault-search" aria-label="Search the Vault" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <button name="vault-add" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon d={I.plus} size={18} /> Add</button>
      </div>
      {adding && <div className="vkinds">{(Object.keys(KIND) as Kind[]).map((k) => <button key={k} className="secondary" name={`vault-add-${k}`} onClick={() => go({ p: 'edit', from: null, kind: k })}>{KIND[k].one}</button>)}<button className="secondary" name="vault-import" onClick={() => go({ p: 'import' })}>From another manager</button></div>}
      {two.map((o) => <Join key={o.k} o={o} withSecrets={withSecrets} can={!!can} onDone={() => void opened()} />)}
      {at.readOnly && <p className="vnote" data-readonly>Open to read. The recovery code is still good: use it once on a phone or another device with a fingerprint, face or PIN check, choose a new master password there, and you get a new code.</p>}
      {!at.both && !can && <p className="vnote" data-old>The master password alone opens this Vault here. Open it once on your phone or another device with a fingerprint or face check: it moves to the new way there, and then needs both.</p>}
      {at.moved && <Behind moved={at.moved} again={again} />}
      {only && <div className="vnote"><p>This Vault is only on this device. If the device is lost, or you sign out here, it is gone.</p><button className="link" name="vault-backup-now" onClick={() => go({ p: 'settings' })}>Save a backup</button></div>}
      {kinds.length > 1 && <div className="vchips" role="group" aria-label="Kind"><button aria-pressed={!kind} onClick={() => setKind(null)}>All</button>{(Object.keys(KIND) as Kind[]).filter((k) => kinds.includes(k)).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND[k].many}</button>)}</div>}
      <div className="vlist">{shown.map((x) => (
        <div key={x.id} className="vrow" data-entry={x.name}>
          <button className="rowbtn" name="vault-item" onClick={() => go({ p: 'entry', id: x.id })}><Mark x={x} /><span className="grow"><span className="rowtitle">{x.name}</span><span className="small muted">{x.user || hostOf(x.site) || (x.kind === 'file' && x.size !== undefined ? `Text file, ${sizeOf(x.size)}` : KIND[x.kind].one)}</span></span></button>
          {x.kind !== 'note' && <button className="round flat" name="vault-copy" aria-label={`Copy the ${KIND[x.kind].secret.toLowerCase()} of ${x.name}`} title={`Copy ${KIND[x.kind].secret.toLowerCase()}`} onClick={() => copy(x)}><Icon d={I.copy} size={20} /></button>}
        </div>))}</div>
      {!all.length && <p className="muted vempty">Nothing here yet. Add your first password, or bring them all from another manager.</p>}
      {all.length > 0 && !shown.length && <p className="muted vempty">Nothing found.</p>}
      {all.some((x) => x.kind === 'password') && <button className="secondary" name="vault-check" onClick={() => go({ p: 'check' })}>Check my passwords</button>}
    </>
  );
}
const sizeOf = (n: number) => (n < 1000 ? `${n} bytes` : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB`);
/** What a file is saved as on the device: its name in the Vault, with nothing in it that leads out of the folder. */
const fileName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+$/, '_').slice(0, 120) || 'file.txt';
/** A text file from the device. Only text: what can't be read as text would not come back as the file it was. */
async function readText(f: File): Promise<string> {
  if (f.size > FILE_MAX) throw new Error(`This file has ${sizeOf(f.size)}. A text file in the Vault can have up to ${FILE_MAX / 1000} KB.`);
  let t: string;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()); } catch { throw new Error('This is not a text file. The Vault keeps text files, such as .txt, .env, .pem or .json.'); }
  if (t.includes('\u0000')) throw new Error('This is not a text file. The Vault keeps text files, such as .txt, .env, .pem or .json.');
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}
/** The check for a face takes time, and some browsers then want one more press before they let a page copy. */
async function copy2(text: string) { try { await copySecret(text); } catch { throw new Error('The Vault is open now. Press Copy once more.'); } }

/** My devices that still have the Vault as it was before it needed both. */
function Behind({ moved, again }: { moved: string[]; again: () => Promise<unknown> }) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { let on = true; engine.otherDevices().then((l) => { if (on) setNames(l.filter((d) => !moved.includes(d.id)).map((d) => d.name)); }).catch(() => {}); return () => { on = false; }; }, [moved.join()]);
  if (!names.length) return null;
  return <div className="vnote" data-behind><p>On these devices an older copy may still open with the master password alone: {names.join(', ')}. Open the Vault there once.</p><button className="link" onClick={() => void movedSeen().then(again)}>OK, hide this</button></div>;
}
function Join({ o, can, withSecrets, onDone }: { o: Other; can: boolean; onDone: () => void } & Sec) {
  const [open, setOpen] = useState(false), [p, setP] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [there, setThere] = useState(!o.sid);
  const go = (e: FormEvent) => { e.preventDefault(); void withSecrets(async () => {
    setBusy(true); setErr('');
    try {
      if (o.sid && !checked([o.sid])) { setThere(false); return; }
      if (o.sid && can) try { await keepHere(account()); } catch (x) { if (!(x instanceof NoCheck)) throw x; setNoFace(true); }
      if (await join(o.k, p)) onDone(); else setErr('That is not the master password of that Vault.');
    } catch (x) { if (x instanceof Shut) throw x; setErr(x instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(x)); } finally { setBusy(false); }
  }); };
  return (
    <div className="vnote" data-join>
      <p>There is another Vault on your other device, with {o.count} {o.count === 1 ? 'entry' : 'entries'}. You can make one Vault of the two.</p>
      {!open ? <button className="link" name="vault-join" onClick={() => setOpen(true)}>Join them</button>
        : !there ? <AskOther sids={[o.sid!]} onDone={() => setThere(true)} />
        : <form className="vform" onSubmit={go} autoComplete="off"><Secret label="Master password of the other Vault" name="vault-join-password" value={p} onValue={setP} /><p className="small muted">Afterwards this password opens the Vault on both devices, and so does the recovery code of the other Vault.</p>{err && <p className="error small" role="alert">{err}</p>}<button name="vault-join-go" disabled={busy || !p}>{busy ? 'One moment…' : 'Join them'}</button></form>}
    </div>
  );
}

// ---------- one entry ----------
/** A password is looked at. A text file is read: it stays while somebody does (person, 2026-12-28: three minutes with no use). */
const SHOWN_MS = 30_000, READ_MS = 3 * 60_000;
/** Search inside a shown text file. What is typed lives here only, and goes with the text when it is hidden. */
function FileText({ text }: { text: string }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), box = useRef<HTMLSpanElement>(null);
  const places = useMemo(() => findAll(text, q), [text, q]), pieces = useMemo(() => marked(text, places, at), [text, places, at]);
  const step = (by: number) => { if (places.length) setAt((at + by + places.length) % places.length); };
  // The current place comes to the middle of the text's own box, then the box into the window if it is not there.
  useLayoutEffect(() => {
    const b = box.current, m = b?.querySelector('mark[data-now]'); if (!b || !m) return;
    const o = b.getBoundingClientRect(), r = m.getBoundingClientRect();
    b.scrollTop += r.top - o.top - (b.clientHeight - r.height) / 2;
    if (r.left < o.left || r.right > o.left + b.clientWidth) b.scrollLeft += r.left - o.left - b.clientWidth / 3;
    m.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [places, at]);
  return (
    <>
      <span className="vfind" role="search">
        <input {...NO_HELP} type="search" name="vault-find" aria-label="Search in this file" placeholder="Search in this file" enterKeyHint="search" value={q}
          onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }} />
        <button type="button" className="round flat" name="vault-find-back" aria-label="Previous match" title="Previous match" disabled={!places.length} onClick={() => step(-1)}><Icon d={S.up} size={20} /></button>
        <button type="button" className="round flat" name="vault-find-next" aria-label="Next match" title="Next match" disabled={!places.length} onClick={() => step(1)}><Icon d={S.down} size={20} /></button>
        <span className="small muted vfound" role="status" data-found>{!q ? '' : places.length ? `${at + 1} of ${places.length}` : 'Not found'}</span>
      </span>
      <span ref={box} className="vsecret long vfile" data-secret>{pieces.map((x, i) => (x.n === undefined ? x.s : <mark key={i} data-now={x.n === at || undefined}>{x.s}</mark>))}</span>
    </>
  );
}
function View({ item, withSecrets, say, onEdit, onGone }: { item: Item; say: (t: string) => void; onEdit: (e: Entry) => void; onGone: () => void } & Sec) {
  const [seen, setSeen] = useState<Entry | null>(null), [sure, setSure] = useState(false), [was, setWas] = useState(false), [away, setAway] = useState(false), k = KIND[item.kind];
  useEffect(() => {
    if (!seen) return;
    if (item.kind === 'file') {
      // By the clock, not by a timer: a timer sleeps with the phone. In another app the text is covered, and it is there
      // again at the same place for whoever comes back in time.
      let last = Date.now();
      // The Vault's own lock comes first (it may be set to one minute), and use never revives what has run out.
      const look = () => { if (!isOpen() || Date.now() - last > READ_MS || Date.now() < last - 5000) { setSeen(null); return false; } setAway(document.hidden); return true; };
      const use = () => { if (look()) last = Date.now(); }, USE = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
      for (const e of USE) window.addEventListener(e, use, { capture: true, passive: true });
      document.addEventListener('visibilitychange', look); const t = setInterval(look, 2000);
      return () => { for (const e of USE) window.removeEventListener(e, use, { capture: true }); document.removeEventListener('visibilitychange', look); clearInterval(t); setAway(false); };
    }
    const hide = () => setSeen(null), t = setTimeout(hide, SHOWN_MS), hid = () => { if (document.hidden) hide(); };
    document.addEventListener('visibilitychange', hid);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', hid); };
  }, [seen, item.kind]);
  const show = () => (seen ? setSeen(null) : withSecrets(async () => setSeen(await reveal(item.id))));
  const copy = (what: 'secret' | 'pass', name: string) => withSecrets(async () => { const e = await reveal(item.id); if (e) { await copy2(e[what] ?? ''); say(`${name} copied. Copy something else afterwards, so that it does not stay on the clipboard.`); } });
  const plain = (t: string, name: string) => copyPlain(t).then(() => say(`${name} copied.`)).catch(() => {});
  const download = () => withSecrets(async () => { const e = await reveal(item.id); if (e) await keepFile(new Blob([e.secret], { type: 'text/plain' }), fileName(item.name)); });
  const url = link(item.site);
  const Line = ({ name, children, onCopy }: { name: string; children: ReactNode; onCopy?: () => void }) => <div className="vline"><span className="small muted">{name}</span><span className="vvalue">{children}</span>{onCopy && <button className="round flat" aria-label={`Copy ${name.toLowerCase()}`} title="Copy" onClick={onCopy}><Icon d={I.copy} size={20} /></button>}</div>;
  return (
    <div className={away ? 'ventry vaway' : 'ventry'}>
      {item.user && Line({ name: 'User name', children: item.user, onCopy: () => plain(item.user, 'User name') })}
      {item.kind === 'file' && item.size !== undefined && Line({ name: 'Size', children: sizeOf(item.size) })}
      {item.kind !== 'note' && Line({ name: k.secret, onCopy: () => copy('secret', k.secret), children: seen && item.kind === 'file' ? <FileText text={seen.secret} /> : <span className={`vsecret${item.kind === 'password' ? '' : item.kind === 'file' ? ' long vfile' : ' long'}`} data-secret>{seen ? seen.secret : '••••••••••••'}</span> })}
      {seen?.pass && Line({ name: 'Passphrase', onCopy: () => copy('pass', 'Passphrase'), children: <span className="vsecret">{seen.pass}</span> })}
      {item.site && Line({ name: 'Site', children: url ? <a href={url} target="_blank" rel="noopener noreferrer">{hostOf(item.site)}</a> : item.site })}
      {item.print && Line({ name: 'Fingerprint', children: item.print })}
      {item.public && Line({ name: 'Public key', onCopy: () => plain(item.public!, 'Public key'), children: <span className="vsecret long">{item.public}</span> })}
      {seen ? seen.note && Line({ name: 'Notes', children: <span className="vtext" data-note>{seen.note}</span> }) : <p className="small muted">Notes are hidden too.</p>}
      <button className="vbig" name="vault-show" onClick={show}>{seen ? 'Hide' : 'Show'}</button>
      {item.kind === 'file' && seen && (item.size ?? 0) > new TextEncoder().encode(seen.secret).length && <p className="vwarn" data-cut>This copy of the file is cut short. Open it on a device with the newest GateCape, the whole text is there.</p>}
      {item.kind === 'file' && <button className="secondary" name="vault-download" onClick={download}>Save as a file on this device</button>}
      {seen && !!seen.was?.length && (was ? <div className="vwas">{seen.was.map((w) => <div key={w.at + w.s} className="vline"><span className="small muted">Until {dateTime(w.at)}</span><span className="vvalue vsecret">{w.s}</span></div>)}</div> : <button className="link" name="vault-was" onClick={() => setWas(true)}>Earlier values ({seen.was.length})</button>)}
      <div className="vtwo">
        <button className="secondary" name="vault-edit" onClick={() => withSecrets(async () => { const e = await reveal(item.id); if (e) onEdit(e); })}>Change</button>
        {sure ? <button className="danger" name="vault-delete-sure" onClick={() => withSecrets(async () => { await remove(item.id); say(`"${item.name}" is in Recently deleted for 30 days.`); onGone(); })}>Delete it</button> : <button className="secondary" name="vault-delete" onClick={() => setSure(true)}>Delete</button>}
      </div>
    </div>
  );
}

function Edit({ from, draft, kind, withSecrets, dirty, onDone }: { from: Entry | null; draft?: Draft; kind: Kind; dirty: { current: boolean }; onDone: (id: string) => void } & Sec) {
  const [d, setD] = useState<Draft>(() => draft ?? (from ? { id: from.id, kind, name: from.name, user: from.user, site: from.site, public: from.public, print: from.print, secret: from.secret, note: from.note, pass: from.pass } : { kind, name: '', user: '', site: '', secret: '', note: '' }));
  const [make, setMake] = useState(false), [r, setR] = useState(RECIPE), [err, setErr] = useState(''), input = useRef<HTMLInputElement>(null);
  const now = useRef(d); now.current = d;
  useEffect(() => { whileTyping(() => (dirty.current ? now.current : null)); return () => whileTyping(null); }, []);
  const pick = async (f: File | undefined) => { if (!f) return; setErr(''); try { const secret = await readText(f); set({ secret, name: d.name.trim() ? d.name : f.name.slice(0, 200) }); } catch (e) { setErr(says(e)); } };
  const set = (x: Partial<Draft>) => { dirty.current = true; setD((o) => ({ ...o, ...x })); };
  const again = (x = r) => { setR(x); set({ secret: makePassword(x) }); };
  const go = (e: FormEvent) => { e.preventDefault(); setErr(''); if (!d.name.trim()) return setErr('Give it a name.'); if (kind === 'file' && !d.secret) return setErr('Choose a file, or type its text.'); void withSecrets(async () => { const id = await save(d); dirty.current = false; onDone(id); }); };
  const text = (label: string, key: 'name' | 'user' | 'site' | 'print', more = {}) => <label className="vfield"><span>{label}</span><input {...NO_HELP} name={`vault-${key}`} value={d[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} {...more} /></label>;
  const area = (label: string, key: 'secret' | 'note' | 'public', rows = 3) => <label className="vfield"><span>{label}</span><textarea {...NO_HELP} className={key === 'note' ? '' : 'mono'} name={`vault-${key}`} rows={rows} value={d[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} /></label>;
  return (
    <form className="vform" onSubmit={go} autoComplete="off">
      {kind === 'file' && <>
        <input ref={input} type="file" name="vault-file" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="secondary" name="vault-pick" onClick={() => input.current?.click()}>{d.secret ? 'Take another file' : 'Choose a text file'}</button>
        <p className="small muted">A text file of up to {FILE_MAX / 1000} KB, such as .txt, .env, .pem, .ovpn or .json. Or type the text below.</p>
      </>}
      {text(kind === 'file' ? 'File name' : 'Name', 'name', kind === 'file' ? { maxLength: 200, placeholder: 'notes.txt' } : { maxLength: 200, autoCapitalize: 'sentences' })}
      {kind !== 'note' && kind !== 'file' && text(kind === 'key' ? 'Belongs to (if you like)' : 'User name', 'user', { maxLength: 200 })}
      {kind === 'password' && <>
        <Secret label="Password" name="vault-secret" value={d.secret} onValue={(secret) => set({ secret })} />
        {!!d.secret && strength(d.secret, d.user?.split(/[@.\s]/)) < WEAK && <p className="small vweak">Easy to guess. A made-up one is safer.</p>}
        {make ? <div className="vmake">
          <output className="vsecret" data-made>{d.secret}</output>
          <label>Length <b>{r.length}</b><input type="range" name="vault-length" min={12} max={64} value={r.length} onChange={(e) => again({ ...r, length: Number(e.target.value) })} /></label>
          <label className="vtick"><input type="checkbox" className="tick" checked={r.digits} onChange={(e) => again({ ...r, digits: e.target.checked })} /> Digits</label>
          <label className="vtick"><input type="checkbox" className="tick" name="vault-signs" checked={r.signs} onChange={(e) => again({ ...r, signs: e.target.checked })} /> Signs like # and ?</label>
          <button type="button" className="secondary" name="vault-remake" onClick={() => again()}>Another one</button>
        </div> : <button type="button" className="link" name="vault-make" onClick={() => { setMake(true); again(); }}>Make a strong password</button>}
        {text('Site', 'site', { maxLength: 1000, inputMode: 'url', placeholder: 'example.com' })}
      </>}
      {kind === 'ssh' && <>{area('Private key', 'secret', 5)}<Secret label="Passphrase of the key (if it has one)" name="vault-pass" value={d.pass ?? ''} onValue={(pass) => set({ pass })} />{area('Public key (if you like)', 'public', 2)}</>}
      {kind === 'key' && area('Key or code', 'secret', 3)}
      {kind === 'file' && <>{area('Text', 'secret', 12)}<p className="small muted" data-size>{sizeOf(new Blob([d.secret]).size)}</p></>}
      {area(kind === 'note' ? 'Text' : 'Notes', 'note', kind === 'note' ? 8 : 3)}
      {err && <p className="error small" role="alert">{err}</p>}
      <button name="vault-save">Save</button>
    </form>
  );
}

// ---------- check, import, deleted ----------
function Check({ go, withSecrets }: { go: (p: Page) => void } & Sec) {
  const [r, setR] = useState<{ weak: string[]; repeated: string[][] } | null>(null), by = new Map(list().map((x) => [x.id, x]));
  const row = (id: string) => { const x = by.get(id); return x && <div key={id} className="vrow"><button className="rowbtn" onClick={() => go({ p: 'entry', id })}><Mark x={x} /><span className="grow"><span className="rowtitle">{x.name}</span><span className="small muted">{x.user}</span></span></button></div>; };
  if (!r) return <><p>Looks for passwords that are easy to guess, and for those you use in more than one place. This happens on your device; nothing is sent anywhere.</p><button name="vault-check-go" onClick={() => withSecrets(async () => setR(await checkup()))}>Check now</button></>;
  if (!r.weak.length && !r.repeated.length) return <p data-check>No weak passwords and none used twice.</p>;
  return (
    <div data-check>
      {!!r.weak.length && <><h4>Easy to guess ({r.weak.length})</h4><div className="vlist">{r.weak.map(row)}</div></>}
      {r.repeated.map((g) => <div key={g[0]}><h4>The same password in {g.length} places</h4><div className="vlist">{g.map(row)}</div></div>)}
      <p className="small muted">Change them on the site first, then here.</p>
    </div>
  );
}
function Import({ withSecrets }: Sec) {
  const [f, setF] = useState<Found | null>(null), [err, setErr] = useState(''), [done, setDone] = useState<{ added: number; had: number } | null>(null), input = useRef<HTMLInputElement>(null);
  const read = async (x: File | undefined) => { if (!x) return; setErr(''); setF(null); try { if (x.size > 10_000_000) throw new Error('This file is too large.'); setF(fromCsv(await x.text())); } catch (e) { setErr(says(e)); } };
  if (done) return <div data-imported><p>{done.added} {done.added === 1 ? 'entry was' : 'entries were'} added.{done.had ? ` ${done.had} were here already.` : ''}</p><p className="vnote">Now delete the CSV file, also from the trash. Everybody who can open that file can read all your passwords.</p></div>;
  return (
    <>
      <p>In the other manager, export your passwords as a CSV file and open it here. Google, Apple, Firefox, Bitwarden, 1Password and most others can do that.</p>
      <p className="small muted">In Chrome: Google Password Manager, Settings, Export passwords.</p>
      <button name="vault-csv" className={f ? 'secondary' : ''} onClick={() => input.current?.click()}>Choose the file</button>
      <input ref={input} type="file" name="vault-csv-file" hidden accept=".csv,text/csv,text/plain" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {err && <p className="error small" role="alert">{err}</p>}
      {f && <><p>{f.entries.length} found.{f.left ? ` ${f.left} without a password or a name are left out.` : ''}</p><button name="vault-csv-go" disabled={!f.entries.length} onClick={() => withSecrets(async () => { setDone(await addAll(f.entries)); setF(null); })}>Add them to the Vault</button></>}
    </>
  );
}
function Deleted({ withSecrets }: Sec) {
  const all = deleted();
  return all.length ? <div className="vlist">{all.map((x) => (
    <div key={x.id} className="vrow" data-deleted={x.name}><span className="rowbtn"><Mark x={x} /><span className="grow"><span className="rowtitle">{x.name}</span><span className="small muted">Deleted {dateTime(x.gone!)}</span></span></span>
      <button className="link" name="vault-bring" onClick={() => withSecrets(() => bringBack(x.id))}>Bring back</button>
      <button className="round flat" aria-label={`Delete ${x.name} for good`} title="Delete for good" onClick={() => { if (confirm(`Delete "${x.name}" for good, on all your devices?`)) void withSecrets(() => removeForGood(x.id)); }}><Icon d={I.trash} size={20} /></button></div>))}</div>
    : <p className="muted">Nothing here. Deleted entries stay here for 30 days.</p>;
}

// ---------- settings, backup ----------
function Settings({ at, can, setCan, go, again, say }: { at: Look; can: boolean | null; setCan: (v: boolean) => void; go: (p: Page) => void; again: () => Promise<unknown>; say: (t: string) => void }) {
  const [err, setErr] = useState(''), name = faceName(), n = engine.otherDeviceCount(), [called, setCalled] = useState(() => vaultName(at.name));
  const file = async () => { setErr(''); try { const f = await backup(); await keepFile(f, f.name); await backedUp(); await again(); say('The backup is saved, encrypted.'); } catch (e) { setErr(says(e)); } };
  return (
    <>
      <form className="vset" onSubmit={(e) => { e.preventDefault(); void rename(called).then(async (ok) => { await again(); say(ok ? 'The Vault has its new name, on your other devices too.' : 'Give it a name.'); }); }}><label className="vfield"><span>Name of the Vault</span><input {...NO_HELP} name="vault-name-own" maxLength={40} value={called} onChange={(e) => setCalled(e.target.value)} /></label>
        {called.trim() !== vaultName(at.name) && <button className="secondary" name="vault-rename">Save the name</button>}</form>
      <label className="vset"><span>Lock when not used for</span><select name="vault-idle" value={at.idle} onChange={(e) => { void setIdle(Number(e.target.value)).then(again); }}>{IDLE.map((m) => <option key={m} value={m}>{m} {m === 1 ? 'minute' : 'minutes'}</option>)}</select></label>
      <div className="vset"><span>Opening<span className="small muted">{at.quick ? `${name} alone on this device. The master password is asked when the Vault was changed on another device, and to change the password.` : at.own ? 'The master password alone on this device.' : at.both ? `The master password together with ${at.face ? name : 'the check on another device of yours'}.` : 'The master password alone. Open the Vault on a device with a fingerprint or face check, and it needs both.'}</span></span>
        {!at.face && !can && <button className="secondary" name="vault-face-again" onClick={() => { setCan(true); lock(); say(`${name} is tried when you open the Vault next.`); }}>Try {name}</button>}</div>
      <button className="secondary" name="vault-change" onClick={() => go({ p: 'password' })}>Change the master password</button>
      <button className="secondary" name="vault-backup" onClick={file}>Save a backup</button>
      <p className="small muted">{at.backupAt ? `Last backup: ${dateTime(at.backupAt)}.` : 'No backup yet.'} The file is encrypted. {at.both ? 'With the recovery code of today it opens anywhere; with the master password only on a device where this Vault is. If you lose all your devices, you need this file and the code: there is no copy on the server.' : 'It opens with the master password.'}</p>
      <button className="secondary" name="vault-restore" onClick={() => go({ p: 'restore' })}>Open a backup</button>
      <button className="secondary" name="vault-deleted" onClick={() => go({ p: 'deleted' })}>Recently deleted</button>
      {err && <p className="error small" role="alert">{err}</p>}
      <div className="vabout small muted">
        <p>{n ? `The Vault is kept the same on your ${n + 1} devices. It travels between them encrypted twice.` : 'When you add another device to your account, the Vault comes along, encrypted. The first time you confirm it on this device.'}</p>
        <p>Signing out deletes the Vault from this device. There is no copy on the server.</p>
      </div>
    </>
  );
}
function Change({ at, onDone }: { at: Look; onDone: (code: string) => void }) {
  const [now, setNow] = useState(''), [anew, setAnew] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [there, setThere] = useState(at.face || checked(at.sids) || !at.both);
  const [forgot, setForgot] = useState(false);
  if (!there) return <AskOther sids={at.sids} onDone={() => setThere(true)} />;
  const anewBy = async (p: string) => { setBusy(true); setErr(''); try { const c = await changeByFace(p); if (c) return onDone(c); setErr('This device needs the present master password for that.'); } catch (e) { setErr(e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e)); } setBusy(false); };
  if (forgot) return (
    <div className="vform" data-forgot>
      <p className="small muted">{faceName()} on this device stands in for the password you forgot. You get a new recovery code, the old one ends, and your other devices ask for the new password once.</p>
      <NewMaster button={`Set it with ${faceName()}`} busy={busy} onDone={(p) => void anewBy(p)} />
      {err && <p className="error small" role="alert">{err}</p>}
      <button className="link" onClick={() => { setForgot(false); setErr(''); }}>Back</button>
    </div>);
  const go = async (p: string) => {
    setBusy(true); setErr('');
    try {
      if (at.both && !checked(at.sids) && !(at.face && (await checkHere()))) { setThere(false); setBusy(false); return; }
      const c = await changePassword(now, p, anew);
      if (c) return onDone(c);
      setErr('The present master password is not right.');
    } catch (e) { setErr(e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e)); }
    setBusy(false);
  };
  return (
    <div className="vform">
      <Secret label="Present master password" name="vault-now" value={now} onValue={setNow} />
      {at.quick && <button type="button" className="link" name="vault-forgot" onClick={() => { setForgot(true); setErr(''); }}>I forgot it</button>}
      {at.face && <label className="check"><input type="checkbox" name="vault-anew" checked={anew} onChange={(e) => setAnew(e.target.checked)} /> I have lost a device: all others have to be confirmed anew</label>}
      {at.face && <p className="small muted">A lost phone opens the Vault for whoever knows its code, until you do this on another device.</p>}
      <NewMaster button="Change it" both={at.both} busy={busy} onDone={(p) => void go(p)} />
      {err && <p className="error small" role="alert">{err}</p>}
      <p className="small muted">You get a new recovery code; the old one ends. Your other devices ask for the new password the next time.</p>
      <p className="small muted">Somebody who already has a copy of the Vault and all that opens it can still read that copy. If that may be so, change the important passwords inside as well.</p>
    </div>
  );
}
function Restore({ at, onOpen, onPlaced, onDone, withSecrets }: { at: Look; onOpen: () => void; onPlaced: (code: string) => void; onDone: (t: string) => void } & Sec) {
  const [f, setF] = useState<Saved | null>(null), [p, setP] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [plan, setPlan] = useState<Plan | null>(null), input = useRef<HTMLInputElement>(null);
  const read = async (x: File | undefined) => { if (!x) return; setErr(''); setPlan(null); try { if (x.size > 60_000_000) throw new Error('This file is too large.'); setF(readBackup(await x.text())); } catch (e) { setErr(says(e)); } };
  /** Only the code opens it: the file is of a Vault whose secret this device does not have. */
  const only = !!f && f.head.v === 2 && !(at.face && at.sids.includes(f.head.sid!));
  const look = async () => {
    setBusy(true); setErr('');
    try {
      if (f!.head.v === 2 && !only && !readCode(p)) await checkHere();
      const r = await restore(f!, p);
      if (r === null) setErr(only ? 'That is not the recovery code of this backup.' : 'That does not open this backup.'); else if (r === 'open') onOpen(); else if (r === 'placed') onPlaced(p); else setPlan(r);
    } catch (e) { if (e instanceof Shut) { setBusy(false); throw e; } setErr(e instanceof FaceCancelled ? 'Not confirmed. Try again.' : says(e)); }
    setBusy(false);
  };
  const sum = useMemo(() => plan && [plan.added && `${plan.added} new`, plan.back && `${plan.back} deleted before`, plan.changed && `${plan.changed} changed`].filter(Boolean).join(', '), [plan]);
  return (
    <div className="vform">
      <p>Choose the file that you saved from the Vault. Its name begins with GateCape-Vault.</p>
      <button name="vault-file" className={f ? 'secondary' : ''} onClick={() => input.current?.click()}>{f ? 'Another file' : 'Choose the file'}</button>
      <input ref={input} type="file" name="vault-file-input" hidden accept=".json,application/json" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {f && !plan && <form className="vform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (isOpen() && !secretsOpen()) void withSecrets(look); else void look().catch((x) => setErr(says(x))); }}>
        <Secret label={only ? 'Recovery code on the day of the backup' : 'Master password or recovery code on the day of the backup'} name="vault-file-password" value={p} onValue={setP} />
        <button name="vault-file-open" disabled={busy || !p}>{busy ? 'Opening…' : 'Open'}</button></form>}
      {plan && (sum ? <><p data-plan>The backup would add or change: {sum}. Newer entries stay as they are.</p><button name="vault-file-go" onClick={() => withSecrets(async () => { await plan.apply(); onDone('The backup is in the Vault.'); })}>Bring them in</button></> : <p data-plan>Everything in this backup is in the Vault already.</p>)}
      {err && <p className="error small" role="alert">{err}</p>}
    </div>
  );
}
