// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { keepFile } from '../lib/keepFile';
import { I, Icon } from './icons';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Plays a video inside the page with controls of our own. The browser's controls lead to the iPhone's full-screen
 * player, and an app on the Home Screen came back from it with the whole page moved down.
 */
export function VideoPlayer({ url, onError }: { url: string; onError?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [len, setLen] = useState(0);
  const [shown, setShown] = useState(true);
  const hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The controls step aside while the video runs and come back with a tap or the mouse. */
  const show = () => {
    setShown(true);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setShown(false), 2600);
  };
  const toggle = () => { const v = video.current!; if (v.paused) v.play().catch(() => {}); else v.pause(); show(); };
  useEffect(() => {
    const v = video.current!;
    v.play().catch(() => {}); // refused without a press: the button in the middle is there
    show();
    return () => {
      clearTimeout(hide.current);
      // Gives the phone's audio back, and its "now playing" sign with it.
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, [url]);
  const visible = shown || !on;
  return (
    <div className={`vplayer ${visible ? '' : 'quiet'}`} onPointerMove={(e) => { if (e.pointerType === 'mouse') show(); }}>
      <video ref={video} src={url} playsInline preload="auto" onError={onError}
        onClick={() => (visible ? toggle() : show())}
        onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setShown(true); }}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onDurationChange={(e) => setLen(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} />
      {!on && <button className="vpbig" name="playvideo" onClick={toggle} aria-label="Play"><Icon d={I.play} size={34} /></button>}
      <div className="vpbar">
        <button className="round" name="pausevideo" onClick={toggle} aria-label={on ? 'Pause' : 'Play'} title={on ? 'Pause' : 'Play'}><Icon d={on ? I.pause : I.play} /></button>
        <span>{mmss(at)}</span>
        <input type="range" name="seekvideo" aria-label="Position" min={0} max={Math.max(len, at, 0.1)} step={0.05} value={at}
          onChange={(e) => { const t = Number(e.target.value); video.current!.currentTime = t; setAt(t); show(); }} />
        <span>{len ? mmss(len) : ''}</span>
      </div>
    </div>
  );
}

/** A video from a chat, full screen inside the app. `file` is the video as it was sent, for saving. */
export function VideoView({ url, file, name, onClose, onError }: { url: string; file: Blob; name: string; onClose: () => void; onError: () => void }) {
  const back = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const from = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    back.current!.focus({ preventScroll: true });
    // The space bar plays and pauses, wherever the focus is.
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' || (e.target as HTMLElement).closest?.('button')) return;
      e.preventDefault();
      back.current?.querySelector<HTMLButtonElement>('button[name=pausevideo]')?.click();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  // React hands events from here on to the message the video belongs to, where a held finger opens its menu.
  return createPortal(
    <div ref={back} className="backdrop photoview" role="dialog" aria-modal="true" aria-label="Video" tabIndex={-1}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onPointerDown={(e) => { stop(e); from.current = (e.target as HTMLElement).closest('.vpbar, button') ? null : { id: e.pointerId, x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => { stop(e); const f = from.current; from.current = null; if (f?.id === e.pointerId && e.pointerType === 'touch' && e.clientY - f.y > 90 && Math.abs(e.clientX - f.x) < e.clientY - f.y) onClose(); }}
      onPointerMove={stop} onPointerCancel={(e) => { stop(e); from.current = null; }} onContextMenu={stop}
      onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop}>
      <VideoPlayer url={url} onError={onError} />
      <div className="pvbar">
        <button className="round" name="closevideo" onClick={onClose} aria-label="Close" title="Close"><Icon d={I.close} /></button>
        <button className="round" name="savevideo" onClick={() => { setError(null); keepFile(file, name).catch(() => setError('The video could not be saved.')); }} aria-label="Save video" title="Save video"><Icon d={I.download} /></button>
      </div>
      {error && <p className="pverror" role="alert">{error}</p>}
    </div>, document.body);
}
