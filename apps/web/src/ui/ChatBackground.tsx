// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { PRESETS, bgFor, getTheme, loadBackgrounds, onTheme, photoForBackground, presetCss, setBackground, type Bg } from '../lib/theme';

function useTheme() {
  const [, force] = useState(0);
  useEffect(() => onTheme(() => force((x) => x + 1)), []);
  useEffect(() => { loadBackgrounds(); }, []);
}

/** The layer behind the messages of a chat. */
export function ChatBgLayer({ convId, preview }: { convId?: string; preview?: { bg: Bg; photo?: string } }) {
  useTheme();
  const { bg, photo } = preview ?? bgFor(convId);
  if (bg.kind === 'preset') return <div className="chatbglayer" style={{ background: presetCss(bg.id, getTheme()) }} />;
  if (bg.kind === 'photo' && photo) return (
    <div className="chatbglayer">
      <div className="photo" style={{ backgroundImage: `url(${photo})`, filter: bg.blur ? `blur(${bg.blur}px)` : undefined, transform: bg.blur ? 'scale(1.06)' : undefined }} />
      <div className="dim" style={{ opacity: (bg.dim ?? 0) / 100 }} />
    </div>
  );
  return null;
}

/** Chooser of one chat's background, opened from that chat (its menu, the profile, the group's page). */
export function ChatBackgroundPicker({ scope, onError }: { scope: string; onError?: (e: string | null) => void }) {
  useTheme();
  const cur = bgFor(scope === 'all' ? undefined : scope);
  const own = scope === 'all' || cur.own;
  const [draft, setDraft] = useState<{ bg: Bg; photo?: string } | null>(null);
  const shown = draft ?? { bg: cur.bg, photo: cur.photo };
  const file = useRef<HTMLInputElement>(null);
  const apply = (bg: Bg | null, photo?: string) => setBackground(scope, bg, photo).then(() => setDraft(null)).catch((e) => onError?.(e.message));
  const theme = getTheme();
  return (
    <div className="bgpicker">
      <div className="bgpreview">
        <ChatBgLayer preview={shown} />
        <div className="msg"><div className="bubble"><div className="text">Does this look good?</div></div></div>
        <div className="msg mine"><div className="bubble"><div className="text">Easy to read, I like it.</div></div></div>
      </div>
      <div className="bgtiles">
        <button type="button" className={`bgtile ${shown.bg.kind === 'default' ? 'on' : ''}`} name="bg-default" onClick={() => apply({ kind: 'default' })}><span style={{ background: 'var(--chatbg)' }} />Standard</button>
        {PRESETS.map((p) => (
          <button type="button" key={p.id} name={`bg-${p.id}`} className={`bgtile ${own && shown.bg.kind === 'preset' && shown.bg.id === p.id ? 'on' : ''}`} onClick={() => apply({ kind: 'preset', id: p.id })}><span style={{ background: p[theme] }} />{p.name}</button>
        ))}
        <button type="button" className={`bgtile ${shown.bg.kind === 'photo' ? 'on' : ''}`} name="bg-photo" onClick={() => file.current?.click()}><span className="plus">+</span>Your photo</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        try { setDraft({ bg: { kind: 'photo', dim: 30, blur: 0 }, photo: await photoForBackground(f) }); } catch { onError?.('This picture could not be read.'); }
      }} />
      {shown.bg.kind === 'photo' && (
        <div className="bgsliders">
          <label>Dim<input type="range" name="dim" min={0} max={80} value={shown.bg.dim ?? 0} onChange={(e) => setDraft({ bg: { ...shown.bg, dim: Number(e.target.value) }, photo: shown.photo })} /></label>
          <label>Blur<input type="range" name="blur" min={0} max={20} value={shown.bg.blur ?? 0} onChange={(e) => setDraft({ bg: { ...shown.bg, blur: Number(e.target.value) }, photo: shown.photo })} /></label>
          {draft && <button type="button" name="bg-save" onClick={() => apply(draft.bg, draft.photo)}>Use This Photo</button>}
        </div>
      )}
      <p className="groupnote">This is the background of this chat only. Only you see it. Your own photo is kept in the encrypted store of your devices. It goes to your other devices end-to-end encrypted; GateCape's server cannot see it.</p>
    </div>
  );
}
