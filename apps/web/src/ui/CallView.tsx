// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConnectionQuality, Track, type LocalVideoTrack, type Participant, type TrackPublication } from 'livekit-client';
import { devicesOf, hadTwoDevices, participantName, shownRemotes, switchDevice, type CallState } from '../lib/call';
import { engine } from '../lib/engine';
import { canChooseOutput } from '../lib/mediaPrefs';
import { arrange, gridFor, pageSize } from '../lib/callLayout';
import { FILTERS, MASKS, MASKS_DOWNLOAD_MB, facesReady, loadFaces, type Mask } from '../lib/masks';
import { MaskProcessor, cameraOn, look, lookIsPlain, masksLikelySlow } from '../lib/maskCamera';
import { SCENES, backdrop, forgetOwnBackdrop, setBackdrop, type Backdrop } from '../lib/callBackground';
import { MaskTile } from './PhotoEffects';
import { Avatar } from './Avatar';
import { DevicePicker } from './DevicePicker';
import { I, Icon as Ico } from './icons';

const Icon = ({ d }: { d: ReactNode }) => <Ico d={d} size={26} />;

function RoundButton({ icon, label, onClick, active, danger, disabled }: { icon: ReactNode; label: string; onClick: () => void; active?: boolean; danger?: boolean; disabled?: boolean }) {
  return (
    <div className="rb">
      <button className={`${active ? 'active' : ''} ${danger ? 'end' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
        <Icon d={icon} />
      </button>
      <span>{label}</span>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function CallView({ state, onLeave, onAdd, onMoveAway, title, group }: { state: CallState; onLeave: () => void; onAdd?: () => void; onMoveAway?: () => void; title: string; group: boolean }) {
  const { room } = state;
  const conv = engine.conversations.get(state.convId);
  const other = conv?.kind === 'direct' ? conv.userIds.find((u) => u !== engine.me?.id) : undefined;
  const titleSrc = other ? engine.avatarOf(other) : conv ? engine.iconOf(conv) : undefined;
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(state.video);
  const [screen, setScreen] = useState(false);
  const [min, setMin] = useState(false);
  const [sheet, setSheet] = useState<null | 'more' | 'speaker' | 'masks'>(null);
  // Masks and filters on my own camera (lib/maskCamera.ts): drawn on this device before the picture is sent.
  const [, relook] = useState(0);
  const [maskNote, setMaskNote] = useState<string | null>(null);
  const [maskAsk, setMaskAsk] = useState<Mask | null>(null);
  const [tryMasks, setTryMasks] = useState(() => !masksLikelySlow());
  const proc = useRef<MaskProcessor | null>(null);
  const applyLook = async () => {
    relook((n) => n + 1);
    const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
    if (!track) return;
    if (lookIsPlain()) { if (track.getProcessor()) await track.stopProcessor(); proc.current = null; return; }
    if (track.getProcessor()) return;
    const p = proc.current = new MaskProcessor();
    p.onSlow = () => { setMaskNote('The mask was switched off: this device is too slow for it during a call.'); relook((n) => n + 1); };
    p.onFail = () => {
      proc.current = null;
      // With a background chosen, the plain camera would show the room: the camera goes off instead.
      if (backdrop.now.kind !== 'none') { room.localParticipant.setCameraEnabled(false).then(() => setCam(false)).catch(() => {}); setMaskNote('The background stopped working, so your camera was switched off. Choose "None" under Background to use the camera without it.'); relook((n) => n + 1); return; }
      look.filter = FILTERS[0]; look.mask = null; relook((n) => n + 1); setMaskNote('Masks and filters stopped working, so your plain camera is shown again.'); track.stopProcessor().catch(() => {});
    };
    try { await track.setProcessor(p); } catch (e) { p.onFail(); throw e; }
  };
  const pickBackdrop = (b: Backdrop, own?: ImageBitmap) => {
    // Taking the background off shows the room to the others at once: say so.
    setMaskNote(b.kind === 'none' && backdrop.now.kind !== 'none' && cam ? 'Background off: the others now see your room.' : null);
    setBackdrop(b, own); run(applyLook());
  };
  const pickCallMask = async (m: Mask | null) => {
    setMaskNote(null);
    if (!m) { look.mask = null; setMaskAsk(null); return run(applyLook()); }
    if (!facesReady() && touch && maskAsk !== m) return setMaskAsk(m);
    setMaskAsk(null);
    try {
      await loadFaces((mb) => setMaskNote(`Getting masks ready… ${mb.toFixed(0)} of ${MASKS_DOWNLOAD_MB} MB`));
      setMaskNote(null); look.mask = m; await applyLook();
    } catch (e: any) { setMaskNote(e?.message || 'Masks are not available on this device.'); }
  };
  const [err, setErr] = useState<string | null>(null);
  const [sasHelp, setSasHelp] = useState(false);
  const [cryptoOpen, setCryptoOpen] = useState(false);
  const cr = state.crypto();
  // Video call: the picture fills the screen, the header and the buttons lie over it and hide on a tap.
  const [uiHidden, setUiHidden] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [back, setBack] = useState(false);
  // Several people: a grid in pages, or one person large with the others in a strip.
  const [spot, setSpot] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const order = useRef<string[]>([]);
  const lastSpoke = useRef(new Map<string, number>());
  const swipe = useRef<number | null>(null);
  const [portrait, setPortrait] = useState(() => typeof innerHeight !== 'undefined' && innerHeight > innerWidth);
  useEffect(() => {
    const on = () => setPortrait(innerHeight > innerWidth);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const sas = state.sas();
  // The look ends with the call: the next call starts with the plain camera.
  useEffect(() => () => { look.filter = FILTERS[0]; look.mask = null; }, []);
  // A camera that was switched off and on again, or turned around, gets the chosen look back.
  useEffect(() => { if (cam && !lookIsPlain()) { const t = setTimeout(() => { applyLook().catch(() => {}); }, 600); return () => clearTimeout(t); } }, [cam, back]);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [, tick] = useState(0);

  // A call moving between two devices of one person counts as one for a few seconds; after that both are shown.
  const remotes = shownRemotes(state);
  // Two devices of one person are never merged out of sight: beyond the few seconds of a handover it is said here.
  const everyoneNow = [room.localParticipant, ...remotes];
  const twice = [...new Set(everyoneNow.map((p) => p.identity.split(':')[0]!))].filter((u) => everyoneNow.filter((p) => p.identity.split(':')[0] === u).length > 1);
  // The code is made anew when a device in the call changes: say so, or the new code looks like a fault.
  const lastCode = useRef<string | undefined>(undefined);
  const [codeChanged, setCodeChanged] = useState(false);
  useEffect(() => {
    if (sas.status !== 'ok') return;
    const was = lastCode.current; lastCode.current = sas.code;
    if (!was || was === sas.code) return;
    setCodeChanged(true);
    const t = setTimeout(() => setCodeChanged(false), 12_000);
    return () => clearTimeout(t);
  }, [sas.status, sas.code]);
  useEffect(() => {
    if (remotes.length && !connectedAt) setConnectedAt(Date.now());
  }, [remotes.length]);
  // Everyone else hung up: close the call. A dropped connection keeps its participant in the room for a while
  // (LiveKit waits for it to reconnect), so this only fires when people really left. Group calls wait a bit longer.
  const everyoneLeft = !!connectedAt && remotes.length === 0;
  useEffect(() => {
    if (!everyoneLeft) return;
    const t = setTimeout(onLeave, group ? 6000 : 2000);
    return () => clearTimeout(t);
  }, [everyoneLeft, state]);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const hasVideo = (p: Participant) => [...p.trackPublications.values()].some((t) => t.track && !t.isMuted && (t.source === Track.Source.Camera || t.source === Track.Source.ScreenShare));
  const anyVideo = [room.localParticipant, ...remotes].some(hasVideo);
  const remoteMuted = remotes.length === 1 && !remotes[0].isMicrophoneEnabled;
  const status = !remotes.length
    ? connectedAt ? (group ? 'Everyone left · closing…' : 'Call ended') : 'Ringing…'
    : remoteMuted ? `Muted · ${fmt(Math.floor((Date.now() - connectedAt!) / 1000))}`
    : fmt(Math.floor((Date.now() - (connectedAt ?? Date.now())) / 1000));
  const vid = anyVideo;
  // On a phone the header and buttons leave by themselves once the call runs; a tap brings them back.
  useEffect(() => {
    if (!vid || !touch || uiHidden || sheet || sasHelp || !remotes.length) return;
    const t = setTimeout(() => setUiHidden(true), 5000);
    return () => clearTimeout(t);
  }, [vid, uiHidden, sheet, sasHelp, remotes.length, mic, cam]);
  useEffect(() => { if (!vid) setUiHidden(false); }, [vid]);
  const weak = room.localParticipant.connectionQuality === ConnectionQuality.Poor || room.localParticipant.connectionQuality === ConnectionQuality.Lost;
  const flip = async () => {
    const t = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
    if (!t) return;
    await t.restartTrack({ facingMode: back ? 'user' : 'environment' });
    setBack(!back);
  };
  // One other person: they fill the screen and I am in the small window; a tap on the small window swaps the two.
  const duo = vid && remotes.length <= 1;
  const mainP = !remotes.length ? room.localParticipant : swapped ? room.localParticipant : remotes[0];
  const pipP = !remotes.length ? null : swapped ? remotes[0] : room.localParticipant;
  const stageTap = () => { if (sheet) setSheet(null); else setUiHidden(!uiHidden); };
  // Several people. Three in the call: the two others share the screen and I am in the small window. From four on
  // I am a tile like everyone. Someone sharing a screen, or a tile that was tapped, goes large.
  const everyone: Participant[] = [room.localParticipant, ...remotes];
  const selfInPip = remotes.length === 2 && !(spot === room.localParticipant.identity);
  const per = pageSize(portrait, touch);
  const sharing = everyone.find((p) => [...p.trackPublications.values()].some((t) => t.source === Track.Source.ScreenShare && t.track));
  order.current = arrange(order.current, everyone.map((p) => p.identity), remotes.filter((p) => p.isSpeaking).map((p) => p.identity), lastSpoke.current, per, Date.now(), [room.localParticipant.identity]);
  const tiles = order.current.map((id) => everyone.find((p) => p.identity === id)!).filter((p) => p && !(selfInPip && p === room.localParticipant));
  const big = (spot ? everyone.find((p) => p.identity === spot) : undefined) ?? sharing;
  const pages = Math.max(1, Math.ceil(tiles.length / per));
  const pageNow = Math.min(page, pages - 1);
  const shown = tiles.slice(pageNow * per, pageNow * per + per);
  const grid = gridFor(shown.length, portrait);
  const run = (p: Promise<unknown>) => p.then(() => setErr(null)).catch((e) => setErr(e.message));
  const canShare = 'getDisplayMedia' in (navigator.mediaDevices ?? {});

  if (min) {
    return (
      <div className="callmin" onClick={() => setMin(false)}>
        <Avatar name={title} src={titleSrc} size={40} group={group} />
        <div><b>{title}</b><div className="small">{status}</div></div>
        <button className="end" onClick={(e) => { e.stopPropagation(); onLeave(); }} aria-label="End"><Icon d={I.end} /></button>
      </div>
    );
  }

  return (
    <div className={`callscreen ${vid ? 'vid' : ''} ${vid && uiHidden ? 'uihidden' : ''}`}>
      <header>
        <button className="circle" onClick={() => setMin(true)} aria-label="Minimize" title="Minimize"><Icon d={I.min} /></button>
        <div className="title">
          <b>{title}</b>
          <span>{status}</span>
          {weak && remotes.length > 0 && <span className="weaknet">Weak network connection</span>}
          <button className="e2ee" name="cryptoinfo" aria-expanded={cryptoOpen} onClick={() => setCryptoOpen(!cryptoOpen)}>{room.isE2EEEnabled ? `🔒 End-to-end encrypted · ${cr.media} ${cr.keyBits}-bit` : '⚠️ Not encrypted'}</button>
          {cryptoOpen && (
            <span className="sashelp cryptoinfo" data-cryptoinfo onClick={() => setCryptoOpen(false)}>
              <b>Encryption of this call</b><br />
              Sound and picture: {cr.on ? `${cr.media}, ${cr.keyBits}-bit key` : 'not encrypted'}<br />
              Call key: {cr.secretBits}-bit secret from the chat's MLS group, new whenever the group changes (now at step {cr.epoch})<br />
              Key agreement: {cr.kem}<br />
              Group messages: {cr.cipher}, {cr.hash}; signatures: {cr.signature}<br />
              Post-quantum protection: {cr.pq ? 'on for this chat (ML-KEM-768 together with X25519)' : 'off for this chat'}
            </span>
          )}
          {sas.status !== 'alone' && (
            <button className={`sas ${sas.status}`} onClick={() => setSasHelp(!sasHelp)} aria-label="Verification code">
              {sas.status === 'ok' ? <b>{sas.code!.split('').join(' ')}</b> : sas.status === 'verifying' ? 'Creating verification code…' : '⚠️ No verification code'}
            </button>
          )}
          {twice.map((u) => <span key={u} className="weaknet twodevices">{u === engine.me?.id ? 'You are' : `${engine.nameOf(u)} is`} in this call on {devicesOf(state, everyoneNow.find((p) => p.identity.split(':')[0] === u)!)} devices</span>)}
          {hadTwoDevices(state).filter((u) => !twice.includes(u)).map((u) => <span key={`was-${u}`} className="weaknet twodevices was">{u === engine.me?.id ? 'You were' : `${engine.nameOf(u)} was`} in this call on 2 devices</span>)}
          {codeChanged && <span className="weaknet">The code changed because a device in the call changed</span>}
          {sasHelp && sas.status !== 'alone' && (
            <span className="sashelp" onClick={() => setSasHelp(false)}>
              {sas.status === 'ok' ? 'Read this code to each other. If it is the same for everyone, your devices share the same keys and nobody sits between them. It does not check who is in the group. If it differs, hang up.'
                : sas.status === 'verifying' ? 'The code appears once every device in the call has answered.'
                : `${sas.reason ?? ''} The call is still encrypted, but it could not be checked with a code. Compare Safety Numbers instead.`}
            </span>
          )}
        </div>
        {vid ? (
          <div className="headright">
            {touch && cam && <button className="circle" onClick={() => run(flip())} aria-label="Switch camera" title="Switch camera"><Icon d={I.flipcam} /></button>}
            <button className={`circle ${sheet === 'more' ? 'on' : ''}`} onClick={() => setSheet(sheet === 'more' ? null : 'more')} aria-label="More" title="More"><Icon d={I.more} /></button>
          </div>
        ) : onAdd ? <button className="circle" onClick={onAdd} aria-label="Add people" title="Add people"><Icon d={I.add} /></button> : <span className="circle-spacer" />}
      </header>

      <div className="stage">
        {duo ? (
          <div className="duo" onClick={() => { if (sheet) setSheet(null); else setUiHidden(!uiHidden); }}>
            <Tile key={mainP.identity} p={mainP} local={mainP === room.localParticipant} full back={back} />
            {pipP && <Pip onTap={() => setSwapped(!swapped)}><Tile key={pipP.identity} p={pipP} local={pipP === room.localParticipant} back={back} /></Pip>}
          </div>
        ) : anyVideo ? (
          <div className={`many ${big ? 'spot' : ''} ${portrait ? 'upright' : 'sideways'}`} onClick={stageTap}
            onTouchStart={(e) => { swipe.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { const from = swipe.current; swipe.current = null; if (from === null || big || pages < 2) return; const dx = e.changedTouches[0].clientX - from; if (Math.abs(dx) > 60) setPage(Math.max(0, Math.min(pages - 1, pageNow + (dx < 0 ? 1 : -1)))); }}>
            {big ? (
              <>
                <div className="spotmain" onClick={(e) => { e.stopPropagation(); setSpot(null); }}><Tile key={big.identity} p={big} local={big === room.localParticipant} full back={back} /></div>
                <div className="strip" onClick={(e) => e.stopPropagation()}>
                  {tiles.filter((p) => p !== big).map((p) => <div key={p.identity} className="stripitem" onClick={() => setSpot(p.identity)}><Tile p={p} local={p === room.localParticipant} back={back} /></div>)}
                </div>
              </>
            ) : (
              <div className="pagegrid">
                {shown.map((p) => (
                  <div key={p.identity} className="cell" style={{ width: `${100 / grid.cols}%`, height: `${100 / grid.rows}%` }} onClick={(e) => { if (uiHidden) return; e.stopPropagation(); setSpot(p.identity); }}>
                    <Tile p={p} local={p === room.localParticipant} back={back} />
                  </div>
                ))}
              </div>
            )}
            {/* People on other pages are still heard. */}
            {!big && tiles.filter((p) => p !== room.localParticipant && !shown.includes(p)).map((p) => <AudioOnly key={p.identity} p={p} />)}
            {selfInPip && <Pip onTap={() => setSpot(room.localParticipant.identity)}><Tile p={room.localParticipant} local back={back} /></Pip>}
            {!big && pages > 1 && (
              <div className="pagedots" onClick={(e) => e.stopPropagation()}>
                {Array.from({ length: pages }, (_, i) => <button key={i} className={i === pageNow ? 'on' : ''} aria-label={`Page ${i + 1}`} onClick={() => setPage(i)} />)}
              </div>
            )}
          </div>
        ) : (
          <div className="avatars">
            {(remotes.length ? remotes : []).map((p) => (
              <div key={p.identity} className={`big ${p.isSpeaking ? 'speaking' : ''}`}>
                <Avatar name={participantName(p)} src={engine.avatarOf(p.identity.split(':')[0]!)} size={remotes.length > 1 ? 120 : 200} />
                {remotes.length > 1 && <span>{participantName(p)}</span>}
                <AudioOnly p={p} />
              </div>
            ))}
            {!remotes.length && <div className="big ringing"><Avatar name={title} src={titleSrc} size={200} group={group} /></div>}
          </div>
        )}
      </div>

      {sheet && (
        <div className="sheet">
          {sheet === 'more' && canShare && (
            <button className="row" onClick={() => run(room.localParticipant.setScreenShareEnabled(!screen).then(() => setScreen(!screen)))}>
              <Icon d={I.share} /> {screen ? 'Stop sharing screen' : 'Share screen'}
            </button>
          )}
          {sheet === 'more' && vid && onAdd && <button className="row" onClick={() => { setSheet(null); onAdd(); }}><Icon d={I.add} /> Add people</button>}
          {sheet === 'more' && onMoveAway && remotes.length > 0 && <button className="row" name="moveaway" onClick={() => { setSheet(null); onMoveAway(); }}><Icon d={I.devices} /> Move to another device</button>}
          {sheet === 'more' && cam && <button className="row" name="callmasks" onClick={() => setSheet('masks')}><Icon d={I.wand} /> Backgrounds, masks and filters</button>}
          {sheet === 'masks' && (
            <div className="callfx">
              <div className="fxstrip" aria-label="Filters">
                {FILTERS.map((f) => <button key={f.id} name={`filter-${f.id}`} className={`fxchip ${look.filter.id === f.id ? 'on' : ''}`} onClick={() => { look.filter = f; run(applyLook()); }}>{f.label}</button>)}
              </div>
              <div className="fxstrip" aria-label="Background">
                {([['none', 'No background'], ['blur', 'Blur']] as const).map(([k, label]) => <button key={k} name={`bg-${k}`} className={`fxchip ${backdrop.now.kind === k ? 'on' : ''}`} onClick={() => pickBackdrop({ kind: k })}>{label}</button>)}
                {SCENES.map((sc) => <button key={sc.id} name={`bg-${sc.id}`} className={`fxchip ${backdrop.now.kind === 'scene' && backdrop.now.id === sc.id ? 'on' : ''}`} onClick={() => pickBackdrop({ kind: 'scene', id: sc.id })}>{sc.label}</button>)}
                <label className={`fxchip ${backdrop.now.kind === 'own' ? 'on' : ''}`}>Your picture…<input type="file" name="bgown" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) createImageBitmap(f).then((im) => { forgetOwnBackdrop(); pickBackdrop({ kind: 'own' }, im); }).catch(() => setMaskNote('Could not read this picture.')); }} /></label>
              </div>
              {tryMasks ? (
                <div className="fxstrip" aria-label="Masks">
                  <MaskTile mask={null} on={!look.mask} onPick={() => pickCallMask(null)} />
                  {MASKS.map((m) => <MaskTile key={m.id} mask={m} on={look.mask?.id === m.id} onPick={() => pickCallMask(m)} />)}
                </div>
              ) : (
                <p className="small muted">Masks are off here: this device may be too slow for them during a call. <button className="link" name="trymasks" onClick={() => setTryMasks(true)}>Try anyway</button></p>
              )}
              {maskAsk && <p className="small">Masks need a one-time download of about {MASKS_DOWNLOAD_MB} MB. <button className="secondary" name="getmasks" onClick={() => pickCallMask(maskAsk)}>Download</button></p>}
              {maskNote && <p className="small muted" role="status" data-masknote>{maskNote}</p>}
              <p className="small muted">Made on this device. The others see only the finished picture. A background stays for your next calls; a mask or filter ends with the call.</p>
            </div>
          )}
          {sheet !== 'masks' && <DevicePicker onChange={(kind, id) => run(switchDevice(state, kind, id))} />}
          {err && <p className="error small">{err}</p>}
        </div>
      )}
      {maskNote && sheet !== 'masks' && <div className="toast" style={{ zIndex: 70, bottom: 130 }} role="status" data-masknote onClick={() => setMaskNote(null)}>{maskNote}</div>}

      <div className="panel">
        <RoundButton icon={I.speaker} label="Speaker" active={sheet === 'speaker'} onClick={() => setSheet(sheet === 'speaker' ? null : 'speaker')} disabled={!canChooseOutput()} />
        <RoundButton icon={cam ? I.video : I.videoOff} label="Video" active={cam} onClick={() => run((cam ? room.localParticipant.setCameraEnabled(false) : cameraOn(room)).then(() => setCam(!cam)))} />
        <RoundButton icon={mic ? I.mic : I.micOff} label={mic ? 'Mute' : 'Unmute'} active={vid ? mic : !mic} onClick={() => run(room.localParticipant.setMicrophoneEnabled(!mic).then(() => setMic(!mic)))} />
        {!vid && <RoundButton icon={I.more} label="More" active={sheet === 'more'} onClick={() => setSheet(sheet === 'more' ? null : 'more')} />}
        <RoundButton icon={I.end} label="End" danger onClick={onLeave} />
        {vid ? null : onAdd ? (
          <RoundButton icon={I.add} label="Add" onClick={onAdd} />
        ) : (
          <RoundButton icon={I.share} label={screen ? 'Stop' : 'Share'} active={screen} disabled={!canShare} onClick={() => run(room.localParticipant.setScreenShareEnabled(!screen).then(() => setScreen(!screen)))} />
        )}
      </div>
    </div>
  );
}

/** Plays a participant's audio when no video tiles are shown. */
function AudioOnly({ p }: { p: Participant }) {
  const ref = useRef<HTMLAudioElement>(null);
  const audio = [...p.trackPublications.values()].find((t: TrackPublication) => t.kind === Track.Kind.Audio && t.track);
  useEffect(() => {
    const el = ref.current;
    if (!el || !audio?.track) return;
    audio.track.attach(el);
    return () => {
      audio.track?.detach(el);
    };
  }, [audio?.track]);
  return <audio ref={ref} autoPlay />;
}

/** The small window with my own picture (or, swapped, the other person's): it can be moved; a tap acts. */
function Pip({ onTap, children }: { onTap: () => void; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  return (
    <div className="pip" style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined} title="Tap to bring to the front" onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); drag.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return;
        const mx = e.clientX - d.px, my = e.clientY - d.py;
        if (!d.moved && Math.abs(mx) + Math.abs(my) < 8) return;
        d.moved = true;
        const r = e.currentTarget.getBoundingClientRect();
        setPos({ x: Math.max(8, Math.min(innerWidth - r.width - 8, d.x + mx)), y: Math.max(8, Math.min(innerHeight - r.height - 8, d.y + my)) });
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved) onTap(); }}
      onPointerCancel={() => { drag.current = null; }}>
      {children}
    </div>
  );
}

function Tile({ p, local, full, back }: { p: Participant; local: boolean; full?: boolean; back?: boolean }) {
  // The picture fills its frame. When its shape is far from the frame's (a wide picture on an upright phone, or
  // the other way round), filling would cut most of it away, so it is shown whole instead. A shared screen always is.
  const [whole, setWhole] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pubs = [...p.trackPublications.values()];
  const video = pubs.find((t) => t.source === Track.Source.ScreenShare && t.track) ?? pubs.find((t) => t.source === Track.Source.Camera && t.track && !t.isMuted);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !video?.track) return;
    video.track.attach(el);
    const fit = () => {
      if (!el.videoWidth || !el.clientWidth) return;
      const a = el.videoWidth / el.videoHeight, b = el.clientWidth / el.clientHeight;
      setWhole(video.source === Track.Source.ScreenShare || Math.max(a / b, b / a) > 1.9);
    };
    el.addEventListener('resize', fit); el.addEventListener('loadedmetadata', fit);
    const ro = new ResizeObserver(fit); ro.observe(el);
    fit();
    return () => {
      el.removeEventListener('resize', fit); el.removeEventListener('loadedmetadata', fit); ro.disconnect();
      video.track?.detach(el);
    };
  }, [video?.track]);

  const name = local ? 'You' : participantName(p);
  return (
    <div className={`tile ${p.isSpeaking ? 'speaking' : ''} ${full ? 'full' : ''} ${whole ? 'whole' : ''}`}>
      {video ? <video ref={videoRef} autoPlay playsInline muted={local} className={local && !back && video.source === Track.Source.Camera ? 'mirror' : ''} /> : <Avatar name={name} src={engine.avatarOf(p.identity.split(':')[0]!)} size={full ? 160 : 72} />}
      {!local && <AudioOnly p={p} />}
      <span className="name">{!p.isMicrophoneEnabled && <span className="mutedmark" title="Muted"><Ico d={I.micOff} size={13} /></span>}{name}{p.isEncrypted ? ' 🔒' : ''}</span>
    </div>
  );
}
