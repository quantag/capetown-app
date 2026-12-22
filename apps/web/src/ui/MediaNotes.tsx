// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { claimAudio } from '../lib/audioSession';
import { useEffect, useRef, useState } from 'react';
import { downloadAndDecrypt } from '../lib/attachments';
import { engine, type Message } from '../lib/engine';
import { I, Icon } from './icons';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const SPEEDS = [1, 1.5, 2];

/** Only one voice or video message plays at a time. */
let stopCurrent: (() => void) | null = null;

/** Voice message: play/pause, waveform with progress (tap to seek), length and playback speed. */
export function VoiceNote({ m }: { m: Message }) {
  const v = m.voice!;
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(v.dur);
  const [speed, setSpeed] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => () => { audio.current?.pause(); if (url.current) URL.revokeObjectURL(url.current); }, []);

  const ensure = async (): Promise<HTMLAudioElement> => {
    if (audio.current) return audio.current;
    setState('loading');
    const blob = await downloadAndDecrypt(m.file!);
    url.current = URL.createObjectURL(blob);
    const a = new Audio(url.current);
    a.preload = 'auto';
    a.ontimeupdate = () => setPos(a.currentTime);
    a.onloadedmetadata = () => isFinite(a.duration) && a.duration > 0 && setDur(a.duration);
    // The voice message takes the audio only while it plays.
    let release: (() => void) | null = null;
    a.onplay = () => { release ??= claimAudio('playback'); };
    const done = () => { release?.(); release = null; };
    a.onended = () => { done(); setState('paused'); setPos(0); a.currentTime = 0; };
    a.onpause = () => { done(); setState((s) => (s === 'playing' ? 'paused' : s)); };
    audio.current = a;
    return a;
  };
  const toggle = async () => {
    setErr(null);
    try {
      const a = await ensure();
      if (!a.paused) return a.pause();
      stopCurrent?.();
      stopCurrent = () => a.pause();
      a.playbackRate = speed;
      await a.play();
      setState('playing');
    } catch {
      setState('idle');
      setErr("This device can't play this recording.");
    }
  };
  const seek = (e: React.MouseEvent) => {
    const a = audio.current;
    if (!a || !dur) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur;
    setPos(a.currentTime);
  };
  const nextSpeed = () => {
    const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(s);
    if (audio.current) audio.current.playbackRate = s;
  };
  const progress = dur ? pos / dur : 0;
  const wave = v.wave.length ? v.wave : new Array(40).fill(3);
  return (
    <div className="voicenote">
      <button type="button" className="playbtn" onClick={toggle} aria-label={state === 'playing' ? 'Pause' : 'Play voice message'}>
        {state === 'loading' ? <span className="spinner small" /> : <Icon d={state === 'playing' ? I.pause : I.play} size={22} stroke={2.6} />}
      </button>
      <div className="voicebody">
        <div className="wave" onClick={seek} role="slider" aria-label="Position" aria-valuenow={Math.round(progress * 100)}>
          {wave.map((h, i) => <i key={i} className={i / wave.length < progress ? 'played' : ''} style={{ height: `${Math.max(12, (h / 31) * 100)}%` }} />)}
        </div>
        <div className="voicemeta">
          <span>{err ?? (state === 'idle' ? fmt(dur) : `${fmt(pos)} / ${fmt(dur)}`)}</span>
          {state !== 'idle' && <button type="button" className="speed" onClick={nextSpeed} aria-label="Playback speed">{speed}×</button>}
        </div>
      </div>
    </div>
  );
}

/** Round video message: plays muted in a circle; a tap restarts it with sound, another tap pauses. */
export function RoundNote({ m }: { m: Message }) {
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  // The official account gets files from anyone, so it loads none of them until asked.
  const [ask, setAsk] = useState(!!engine.me?.official && !m.mine);
  useEffect(() => {
    if (ask) return;
    let live = true;
    let u: string | null = null;
    downloadAndDecrypt(m.file!).then((b) => { if (!live) return; u = URL.createObjectURL(b); setUrl(u); }).catch(() => live && setErr('Not available'));
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [m.file!.id, ask]);
  const tap = () => {
    if (ask) return setAsk(false);
    const v = video.current;
    if (!v) return;
    if (!sound) {
      stopCurrent?.();
      stopCurrent = () => { v.muted = true; v.loop = true; setSound(false); };
      v.muted = false;
      v.loop = false;
      v.currentTime = 0;
      v.play().catch(() => {});
      setSound(true);
    } else if (v.paused) v.play().catch(() => {});
    else v.pause();
  };
  return (
    <div className={`roundnote ${sound ? 'sound' : ''}`} onClick={tap} role="button" aria-label="Video message">
      {url ? (
        <video ref={video} src={url} autoPlay muted loop playsInline
          onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration && isFinite(v.duration)) setProgress(v.currentTime / v.duration); }}
          onEnded={() => { const v = video.current!; v.muted = true; v.loop = true; setSound(false); v.play().catch(() => {}); }}
          onError={() => setErr("Can't play here")} />
      ) : ask ? <span className="rounderr">Tap to load</span> : !err && <span className="spinner" />}
      {err && <span className="rounderr">{err}</span>}
      {sound && <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48.5" pathLength="100" strokeDasharray={`${progress * 100} 100`} /></svg>}
      <span className="roundmeta">{fmt(m.round!.dur)}{!sound && " · tap for sound"}</span>
    </div>
  );
}
