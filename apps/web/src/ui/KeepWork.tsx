// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { folderName, toolFolderOf } from '../lib/appGroups';
import { useEffect, useState } from 'react';
import { dropWork, heldWork, noteKept, onWork, workLink, type Work } from '../lib/handOver';
import { Icon } from './icons';

const WORD = { sheet: 'table', synth: 'tune', docs: 'document', code: 'file', slides: 'presentation', boomedit: 'map' } as const, HOME = { sheet: 'Spreadsheet', synth: 'Pocket Synth', docs: 'Documents', code: 'Code editor', slides: 'Slides', boomedit: 'BoomEditor' } as const, FILE = { sheet: 'Save as a CSV file', synth: 'Save as a sound file', docs: 'Save as a Word file', code: 'Save as a file', slides: 'Save as a presentation file', boomedit: 'Save as a file' } as const;
const mark = <Icon d={<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14" />} size={20} stroke={2.2} />;

/** On the public pages, behind Save: into the messenger with the work, or a file. */
export function SaveWork({ work, onFile, onClose }: { work: Work; onFile: () => void; onClose: () => void }) {
  // Made ahead: a press on the button must lead there at once. undefined: not ready yet, null: too large for a link.
  const [link, setLink] = useState<string | null>();
  useEffect(() => { workLink(work).then(setLink, () => setLink(null)); }, [work]);
  const word = WORD[work.tool];
  return (
    <div className="backdrop top" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal confirm keepwork" role="dialog" aria-label="Save" onClick={(e) => e.stopPropagation()} data-savework={link === undefined ? 'wait' : link ? 'ready' : 'large'}>
        <b>Save "{work.doc.name}"</b>
        {link === null
          ? <p className="small muted">This {word} is too large to take along to GateCape. Save it as a file.</p>
          : <p className="small muted">Keep it in GateCape: sign in with a free account and this {word} comes along. Our server does not get it.</p>}
        {link !== null && <a className="gbtn" href={link} aria-disabled={!link || undefined} data-keep-link>Save in GateCape</a>}
        <button className="secondary" name="keep-file" onClick={onFile}>{FILE[work.tool]}</button>
        <button className="link" name="keep-no" onClick={onClose}>Not now</button>
        <p className="small muted">Until then it stays in this browser as a draft.</p>
      </div>
    </div>
  );
}

const useHeld = () => {
  const [work, setWork] = useState<Work | null>(null);
  useEffect(() => { let live = true; const read = () => void heldWork().then((w) => { if (live) setWork(w); }); read(); const off = onWork(read); return () => { live = false; off(); }; }, []);
  return [work, setWork] as const;
};

/** On the sign-in screen: what came along. */
export function WorkHint() {
  const [work, setWork] = useHeld();
  if (!work) return null;
  return <p className="recordhint" data-work-hint={work.tool}><span aria-hidden="true">{mark}</span><span><b>{work.doc.name}</b> Sign in, and you can keep this {WORD[work.tool]} in GateCape. <button type="button" className="link" name="work-drop" onClick={() => { dropWork(); setWork(null); }}>No, thanks</button></span></p>;
}

/** In the messenger: the work that came along is kept only by the button. `onKept` opens the tool with it. */
export function WorkOffer({ onKept }: { onKept: (tool: Work['tool']) => void }) {
  const [work, setWork] = useHeld(), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  if (!work) return null;
  const word = WORD[work.tool], close = () => { dropWork(); setWork(null); setErr(null); };
  const keep = () => {
    setBusy(true); setErr(null);
    (work.tool === 'sheet' ? import('../lib/sheet/sheet').then((m) => m.saveSheet(work.doc)) : work.tool === 'docs' ? import('../lib/paper/store').then((m) => m.savePaper(work.doc)) : work.tool === 'slides' ? import('../lib/slides/store').then((m) => m.saveDeck(work.doc)) : work.tool === 'boomedit' ? import('../lib/boomedit/store').then((m) => m.saveMap(work.doc)) : work.tool === 'code' ? import('../lib/code/store').then((m) => m.saveFile(work.doc)) : import('../lib/synth/store').then((m) => m.saveTape(work.doc))).then(() => { if (work.tool !== 'synth') noteKept(work.doc.id); close(); onKept(work.tool); }).catch((e) => setErr(`Could not save: ${e.message}`)).finally(() => setBusy(false));
  };
  return (
    <div className="backdrop top" onClick={() => { if (!busy) close(); }}>
      <div className="modal confirm keepwork" role="dialog" aria-label="Keep it" onClick={(e) => e.stopPropagation()} data-work={work.tool}>
        <b>Keep "{work.doc.name}"?</b>
        <p className="small muted">This {word} came with the link you opened. It will be in Apps, {folderName(toolFolderOf(work.tool), null)}, {HOME[work.tool]}, {work.tool === 'code' ? 'encrypted on this device only' : 'encrypted on your devices only'}.</p>
        {err && <p className="error small" role="alert">{err}</p>}
        <button name="work-keep" disabled={busy} onClick={keep}>Keep it</button>
        <button className="secondary" name="work-no" disabled={busy} onClick={close}>No, thanks</button>
      </div>
    </div>
  );
}
