// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { render, wav } from '../lib/synth/sound';
import { lengthOf, stepTime, type Song } from '../lib/synth/song';

/** What the window that sends or saves a track gets. */
export interface SendProps { song: Song; onClose: () => void; onSent: (to: string) => void }

/** A track goes out as sound that everybody can play, never as the tape itself. Longer than this it gets too large. */
const LONGEST = 150;

/** Making a sound file of a tape: how often it is played, the work in progress, and saving it on the device. */
export function useTrack(song: Song) {
  const once = lengthOf(song) * stepTime(song), [times, setTimes] = useState(once < 12 ? 2 : 1), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const make = async () => { setErr(null); setBusy('Making the track…'); await new Promise((r) => setTimeout(r, 30)); const b = await render(song, times); return { b, file: new File([wav(b)], `${song.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Track'}.wav`, { type: 'audio/wav' }) }; };
  const fail = (e: any) => { if (alive.current) { setErr(e?.message ?? 'That did not work.'); setBusy(null); } };
  const save = async () => {
    try {
      const { file } = await make(), url = URL.createObjectURL(file), a = document.createElement('a');
      a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000); if (alive.current) setBusy(null);
    } catch (e) { fail(e); }
  };
  return { once, times, setTimes, busy, setBusy, err, alive, make, fail, save };
}

/** Once, twice or four times over, and how long that is. */
export function TrackTimes({ track: { once, times, setTimes, busy } }: { track: ReturnType<typeof useTrack> }) {
  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
  return <div className="pxtimes"><span>Play it</span><div className="seg">{[1, 2, 4].map((n) => <button key={n} type="button" name={`times-${n}`} className={times === n ? 'on' : ''} disabled={!!busy || (n > 1 && once * n > LONGEST)} onClick={() => setTimes(n)}>{n === 1 ? 'once' : `${n} times`}</button>)}</div><span className="muted">{fmt(once * times)}</span></div>;
}
