// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { encryptAndUpload } from '../lib/attachments';
import { engine } from '../lib/engine';
import { canRecord, startRecording, ROUND_MAX_SECONDS, VOICE_MAX_SECONDS, type ActiveRecording, type RecKind } from '../lib/recorder';
import { I, Icon } from './icons';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const MODE_KEY = 'capetown.recmode';

/**
 * The button that stands where Send is while the message field is empty.
 * Phone: tap switches between voice and round video, hold records, release sends, slide left cancels.
 * Computer: click starts, then Send or Cancel; a second small button picks voice or video.
 */
export function RecordButton({ convId, disabled, onError }: { convId: string; disabled?: boolean; onError: (e: string | null) => void }) {
  const [mode, setMode] = useState<RecKind>(() => (localStorage.getItem(MODE_KEY) === 'round' ? 'round' : 'voice'));
  const [rec, setRec] = useState<ActiveRecording | null>(null);
  const [held, setHeld] = useState(false);
  const [slide, setSlide] = useState(0);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const recRef = useRef<ActiveRecording | null>(null);
  const starting = useRef(false);
  const release = useRef<null | 'send' | 'cancel'>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const startX = useRef(0);
  const preview = useRef<HTMLVideoElement>(null);

  const setModeSaved = (m: RecKind) => { setMode(m); localStorage.setItem(MODE_KEY, m); };

  const finish = async (send: boolean) => {
    const r = recRef.current;
    recRef.current = null;
    setRec(null);
    setHeld(false);
    setSlide(0);
    if (!r) return;
    if (!send || Date.now() - r.startedAt < 700) return r.cancel();
    setBusy(true);
    try {
      const out = await r.stop();
      const ext = out.mime.includes('mp4') ? (r.kind === 'round' ? 'mp4' : 'm4a') : 'webm';
      const file = new File([out.blob], `${r.kind === 'round' ? 'video' : 'voice'}-message.${ext}`, { type: out.mime });
      const ref = await encryptAndUpload(file, undefined, engine.uploadTtl(convId), !!engine.conversations.get(convId)?.saved);
      await engine.sendFile(convId, ref, undefined, false, r.kind === 'round' ? { round: { dur: out.dur } } : { voice: { dur: out.dur, wave: out.wave } });
    } catch (e: any) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const begin = async (kind: RecKind, isHeld: boolean) => {
    if (starting.current || recRef.current || busy) return;
    starting.current = true;
    release.current = null;
    onError(null);
    try {
      const r = await startRecording(kind);
      recRef.current = r;
      // The finger may have lifted while the permission prompt was up.
      if (release.current) { starting.current = false; return finish(false); }
      setHeld(isHeld);
      setRec(r);
    } catch (e: any) {
      onError(e.message);
    } finally {
      starting.current = false;
    }
  };

  // Timer, level meter and length limits.
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => {
      tick((x) => x + 1);
      if ((Date.now() - rec.startedAt) / 1000 >= (rec.kind === 'round' ? ROUND_MAX_SECONDS : VOICE_MAX_SECONDS)) finish(true);
    }, 100);
    if (preview.current) preview.current.srcObject = rec.stream;
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => recRef.current?.cancel(), []);

  if (!canRecord()) return null;
  const secs = rec ? (Date.now() - rec.startedAt) / 1000 : 0;

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || disabled) return;
    e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* keep going without capture */ }
    startX.current = e.clientX;
    holdTimer.current = setTimeout(() => { holdTimer.current = undefined; navigator.vibrate?.(15); begin(mode, true); }, 250);
  };
  const move = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || !held) return;
    const dx = Math.min(0, e.clientX - startX.current);
    setSlide(dx);
    if (dx < -110) { release.current = 'cancel'; finish(false); }
  };
  // Shown once on a touch screen: the one button does both.
  const [hint, setHint] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !localStorage.getItem('capetown.rechint'));
  useEffect(() => {
    if (!hint) return;
    localStorage.setItem('capetown.rechint', '1');
    const t = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(t);
  }, [hint]);
  const up = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    if (holdTimer.current) {
      // A tap: switch between voice and round video.
      clearTimeout(holdTimer.current);
      holdTimer.current = undefined;
      setModeSaved(mode === 'voice' ? 'round' : 'voice');
      return;
    }
    release.current = 'send';
    if (held) finish(true);
  };

  return (
    <>
      {rec && (
        <div className={`recbar ${held ? 'held' : ''}`}>
          {rec.kind === 'round' && <div className="roundpreview"><video ref={preview} autoPlay muted playsInline /><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48.5" pathLength="100" strokeDasharray={`${(secs / ROUND_MAX_SECONDS) * 100} 100`} /></svg></div>}
          {!held && <button type="button" className="icon cancel" title="Cancel" aria-label="Cancel recording" onClick={() => finish(false)}><Icon d={I.trash} /></button>}
          <span className="recdot" /><span className="rectime">{fmt(secs)}</span>
          <span className="reclevel"><i style={{ width: `${Math.min(100, rec.level() * 160)}%` }} /></span>
          {held ? <span className="slidehint" style={{ transform: `translateX(${slide / 2}px)`, opacity: 1 + slide / 110 }}>‹ Slide to cancel</span>
            : <button type="button" className="send" title="Send" aria-label="Send recording" onClick={() => finish(true)}><Icon d={I.send} size={20} /></button>}
        </div>
      )}
      {hint && <div className="rechint" onClick={() => setHint(false)}>Tap to switch between voice and video. Hold to record.</div>}
      <button type="button" className="icon recswitch" title={mode === 'voice' ? 'Switch to video message' : 'Switch to voice message'} aria-label="Switch between voice and video message"
        disabled={disabled || busy || !!rec} onClick={() => setModeSaved(mode === 'voice' ? 'round' : 'voice')}>
        <Icon d={mode === 'voice' ? I.roundcam : I.mic2} size={24} />
      </button>
      <button type="button" className={`send recbtn ${rec && held ? 'rec' : ''}`} disabled={disabled || busy}
        title={mode === 'voice' ? 'Record a voice message' : 'Record a video message'} aria-label={mode === 'voice' ? 'Record a voice message' : 'Record a video message'}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== 'touch' && (e.nativeEvent as PointerEvent).pointerType !== 'pen') { if (!rec) begin(mode, false); } }}>
        {busy ? <span className="spinner small" /> : <Icon d={mode === 'voice' ? I.mic2 : I.roundcam} size={22} />}
      </button>
    </>
  );
}
