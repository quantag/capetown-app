// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { BPM_MAX, BPM_MIN } from '../lib/dj/analyse';
import { SOUNDS } from '../lib/dj/compose';
import { CUES, first, type Choice } from '../lib/dj/choice';
import { Desk, FX, FX_BEATS, LOOPS, canRecord, type Fx, type Side, type Track } from '../lib/dj/desk';
import { readChoice, writeChoice } from '../lib/dj/store';
import { pickFiles, readFiles, saveFile, type Taken } from '../lib/files/device';
import { needAccount } from '../lib/guest';
import { onToolsArrived } from '../lib/tools/changed';
import { Full } from './Full';
import { CUE_HUES, Fader, HUE, Jog, Knob, Meter, Waves, Whole, useFrame, useSmall } from './djParts';
import { useDisk } from './useDisk';
import { I, Icon } from './icons';
import './dj.css';

/**
 * DJ, a tool in Apps (folder Music, lib/appGroups.ts): two decks, a mixer and effects for the person's own music files, and four
 * tracks of ours to begin with. All of the sound is made on the device (lib/dj); no file is sent anywhere, and the list
 * of files is forgotten when the window closes. The settings, and the cue points and beats of a track (by its
 * fingerprint), are kept and are the same on all of the person's devices.
 *
 * On the public page everything can be played; saving a recording asks for the sign-in.
 */
const S = {
  play: <path d="M7 4.500v15l12.500-7.500z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" fill="currentColor" stroke="none" />,
  phones: <><path d="M4 15v-2.500a8 8 0 0 1 16 0V15" /><rect x="3" y="14" width="4.500" height="6.500" rx="1.700" /><rect x="16.500" y="14" width="4.500" height="6.500" rx="1.700" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  disk: <><rect x="3" y="13" width="18" height="6.500" rx="2" /><path d="M5.500 13 7.300 5.800A1.800 1.800 0 0 1 9 4.500h6a1.800 1.800 0 0 1 1.700 1.300L18.500 13M7 16.300h.01" /></>,
};
const ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus,.aif,.aiff,.weba,.webm';
const isSong = (name: string, type: string) => type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus|aiff?|weba|webm)$/i.test(name);
const FILE_MAX = 200_000_000, LIST_MAX = 60;
const clock = (s: number) => { const t = Math.max(0, Math.floor(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const beatsText = (b: number) => (b === 0.25 ? '1/4' : b === 0.5 ? '1/2' : b === 0.75 ? '3/4' : String(b));
const FX_NAMES: Record<Fx, string> = { echo: 'Echo', room: 'Reverb', flanger: 'Flanger', gate: 'Gate', crush: 'Crush' };
const SIDES: Side[] = [0, 1];
type Pads = 'cues' | 'loops' | 'fx' | 'sounds';
type View = 'decks' | 'mixer' | 'tracks';

export default function Dj({ guest = false, onClose }: { guest?: boolean; onClose: () => void }) {
  const [desk, setDesk] = useState<Desk | null>(null), [err, setErr] = useState(false);
  useEffect(() => {
    let d: Desk;
    try { d = new Desk(); } catch (e) { console.warn(e); setErr(true); return; }
    setDesk(d);
    return () => { setDesk(null); d.close(); };
  }, []);
  if (desk) return <Table desk={desk} guest={guest} onClose={onClose} />;
  return <div className="backdrop top"><div className="modal dj" role="dialog" aria-label="DJ" data-dj={err ? 'failed' : 'wait'}><header><b>DJ</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>{err && <p className="djsay">This browser cannot play sound this way.</p>}</div></div>;
}

function Table({ desk, guest, onClose }: { desk: Desk; guest: boolean; onClose: () => void }) {
  useSyncExternalStore(desk.subscribe, () => desk.version);
  const disk = useDisk(guest), here = useRef(true);
  const [view, setView] = useState<View>('decks'), [note, setNote] = useState<string | null>(null), [over, setOver] = useState(false);
  const [panel, setPanel] = useState<'settings' | 'leave' | Side | null>(null), [mix, setMix] = useState<{ blob: Blob; seconds: number } | null>(null);

  useEffect(() => {
    here.current = true;
    const take = () => readChoice().catch(first).then((c) => { if (here.current) desk.choose(c); });
    void take();
    void desk.own().then(() => { if (!here.current) return; void desk.load(0, desk.tracks[0]); void desk.load(1, desk.tracks[1]); });
    const off = onToolsArrived(() => { void take(); void desk.reread(); });
    return () => { here.current = false; off(); };
  }, [desk]);
  const choose = (x: Partial<Choice>) => { const c = { ...desk.set, ...x }; desk.choose(c); void writeChoice(c).catch(() => {}); };

  // ---------- files ----------
  const taken = async (t: Taken, onto?: Side) => {
    if (!here.current) return;
    const songs = t.files.filter((f) => isSong(f.name, f.type)), said: string[] = [];
    if (t.refused.length) said.push(`${t.refused.length === 1 ? `"${t.refused[0]}" is` : `${t.refused.length} files are`} over 200 MB.`);
    if (songs.length < t.files.length) said.push('Only sound files can be played.');
    const room = Math.max(0, LIST_MAX - desk.tracks.length); if (songs.length > room) said.push(`The list holds ${LIST_MAX} tracks.`);
    setNote(said.join(' ') || null);
    const got = await desk.add(songs.slice(0, room));
    if (!here.current || !got.length) return;
    // Onto the deck that is asked for, or one that stands still and holds a track of ours.
    const free = onto !== undefined && !desk.decks[onto].playing ? onto : SIDES.find((i) => !desk.decks[i].playing && (!desk.decks[i].track || desk.decks[i].track!.own));
    if (free !== undefined) void desk.load(free, got[0]);
  };
  const fromDevice = async () => { setNote(null); try { await taken(await pickFiles({ accept: ACCEPT, multiple: true, maxBytes: FILE_MAX })); } catch { setNote('The files could not be read.'); } };
  const fromDisk = async () => { setNote(null); await taken(await disk.open({ fits: isSong, many: 20, maxBytes: FILE_MAX })); };

  // ---------- recording ----------
  const record = async () => {
    if (desk.recording) { const m = await desk.endRecord(); if (here.current && m) setMix(m); return; }
    if (guest) { needAccount('Recording your mix works with a free GateCape account.'); return; }
    if (!canRecord()) { setNote('This browser cannot record sound.'); return; }
    try { desk.record(); } catch { setNote('The recording could not be started.'); }
  };
  const leave = () => { if (desk.recording || mix) setPanel('leave'); else onClose(); };

  // ---------- keys of a computer ----------
  const at = useRef({ panel, mix }); at.current = { panel, mix };
  useEffect(() => {
    const busy = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey || at.current.panel !== null || !!at.current.mix || !!document.querySelector('.dfwin, .vaskbox, [data-need-account]') || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '');
    const down = (e: KeyboardEvent) => {
      if (busy(e) || e.repeat && !e.code.startsWith('Arrow')) return;
      // By the place of the key, not its letter: a Russian or German keyboard has other letters there.
      const go: Record<string, () => void> = { KeyQ: () => desk.cueDown(0), KeyW: () => desk.toggle(0), KeyE: () => desk.sync(0), KeyI: () => desk.cueDown(1), KeyO: () => desk.toggle(1), KeyP: () => desk.sync(1), ArrowLeft: () => desk.fade(desk.cross - 0.04), ArrowRight: () => desk.fade(desk.cross + 0.04), Space: () => desk.mixOver() };
      const n = /^Digit([1-4])$/.exec(e.code), m = ['Digit7', 'Digit8', 'Digit9', 'Digit0'].indexOf(e.code);
      const f = go[e.code] ?? (n ? () => desk.hot(0, Number(n[1]) - 1, false) : m >= 0 ? () => desk.hot(1, m, false) : null);
      if (f) { e.preventDefault(); desk.wake(); f(); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'KeyQ') desk.cueUp(0); if (e.code === 'KeyI') desk.cueUp(1); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [desk]);
  // The screen stays on while music plays.
  const loud = desk.decks[0].playing || desk.decks[1].playing;
  useEffect(() => {
    if (!loud) return;
    let lock: { release(): Promise<void> } | null = null, end = false;
    const get = () => { if (!document.hidden) (navigator as any).wakeLock?.request?.('screen').then((l: any) => { if (end) void l.release().catch(() => {}); else lock = l; }).catch(() => {}); };
    get(); document.addEventListener('visibilitychange', get);
    return () => { end = true; document.removeEventListener('visibilitychange', get); void lock?.release().catch(() => {}); };
  }, [loud]);

  const way = desk.way();
  return (
    <div className="backdrop top djback">
      <div className={`modal dj${over ? ' over' : ''}`} role="dialog" aria-label="DJ" data-dj={desk.failed ? 'failed' : desk.ready ? 'ready' : 'wait'} data-view={view}
        onPointerDownCapture={() => desk.wake()} onClick={(e) => { e.stopPropagation(); const b = (e.target as HTMLElement).closest('button'); if (b && e.detail > 0) b.blur(); }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); const s = (e.target as HTMLElement).closest<HTMLElement>('[data-deck]')?.dataset.deck; void readFiles([...e.dataTransfer.files].map((file) => ({ file })), FILE_MAX).then((t) => taken(t, s === undefined ? undefined : (Number(s) as Side))).catch(() => setNote('The files could not be read.')); }}>
        <header>
          <b className="djtitle">DJ</b>
          <div className="djtabs" role="tablist" aria-label="What is shown">{(['decks', 'mixer', 'tracks'] as View[]).map((v) => <button key={v} role="tab" name={`dj-view-${v}`} aria-selected={view === v} onClick={() => setView(v)}>{v === 'decks' ? 'Decks' : v === 'mixer' ? 'Mixer' : 'Tracks'}</button>)}</div>
          <button className={`djrec${desk.recording ? ' on' : ''}`} name="dj-record" aria-pressed={!!desk.recording} aria-label={desk.recording ? 'Stop recording' : 'Record the mix'} title={desk.recording ? 'Stop recording' : 'Record the mix'} onClick={() => void record()}><i />{desk.recording ? <RecTime desk={desk} /> : <span className="djwide">Record</span>}</button>
          <button className="round flat" name="dj-settings" aria-label="Settings" title="Settings" onClick={() => setPanel('settings')}><Icon d={I.settings} size={21} /></button>
          <Full app="dj" wide />
          <button className="round flat" aria-label="Close" onClick={leave}><Icon d={I.close} /></button>
        </header>
        {(desk.failed || note) && <p className="djsay" role="alert">{desk.failed ?? note}{!desk.failed && <button className="djlink" onClick={() => setNote(null)}>OK</button>}</p>}
        <div className="djdesk">
          <div className="djwaves">{SIDES.map((i) => <Waves key={i} desk={desk} side={i} />)}</div>
          {SIDES.map((i) => <DeckView key={i} desk={desk} side={i} beat={() => setPanel(i)} />)}
          <section className="djmix" aria-label="Mixer">
            <Channel desk={desk} side={0} />
            <div className="djmid"><Knob big name="dj-master" label="Master" min={0} rest={0.8} value={desk.master} set={(v) => desk.loud(v)} /></div>
            <Channel desk={desk} side={1} />
          </section>
          <section className="djcross" aria-label="Crossfader">
            <span style={{ color: HUE[0] }}>A</span>
            <Fader flat name="dj-cross" label="Crossfader" value={desk.cross} rest={0.5} set={(v) => desk.fade(v)} text={desk.cross < 0.02 ? 'Deck A' : desk.cross > 0.98 ? 'Deck B' : undefined} />
            <span style={{ color: HUE[1] }}>B</span>
            <button className={`djmixbtn${desk.gliding !== null ? ' on' : ''}`} name="dj-mix" disabled={way === null && desk.gliding === null} aria-pressed={desk.gliding !== null} title="Goes over to the other deck by itself, in time with the beat" onClick={() => desk.mixOver()}>{desk.gliding !== null ? 'Stop' : way === null ? 'Mix' : `Mix to ${'AB'[way]}`}</button>
          </section>
          <section className="djlist" aria-label="Tracks">
            <div className="djadd">
              <button name="dj-open" onClick={() => void fromDevice()}><Icon d={S.plus} size={18} /> Open music</button>
              {disk.on && <button name="dj-disk" onClick={() => void fromDisk()}><Icon d={S.disk} size={18} /> From the Disk</button>}
              <span className="djhint">Your files stay on this device.</span>
            </div>
            <div className="djrows">{desk.tracks.map((t) => <Row key={t.id} desk={desk} t={t} />)}</div>
          </section>
        </div>
        {panel === 'settings' && <Sheet title="Settings" onClose={() => setPanel(null)}><Settings set={desk.set} choose={choose} /></Sheet>}
        {(panel === 0 || panel === 1) && <Sheet title={`The beat of deck ${'AB'[panel]}`} onClose={() => setPanel(null)}><Beat desk={desk} side={panel} /></Sheet>}
        {panel === 'leave' && <Sheet title="Close without the recording?" onClose={() => setPanel(null)}><p>Your mix is not saved yet.</p><div className="djask"><button name="dj-leave" className="danger" onClick={onClose}>Close, do not save</button><button name="dj-stay" onClick={() => { setPanel(null); if (desk.recording) void record(); }}>{desk.recording ? 'Stop and save' : 'Back'}</button></div></Sheet>}
        {mix && panel !== 'leave' && <Mix mix={mix} toDisk={disk.on ? disk.save : undefined} onClose={() => setMix(null)} />}
      </div>
      {disk.window}
    </div>
  );
}

function RecTime({ desk }: { desk: Desk }) { const ref = useRef<HTMLSpanElement>(null); useFrame(() => { if (ref.current) ref.current.textContent = clock(desk.recorded()); }); return <span ref={ref} className="djnum" data-rec-time />; }

// ---------- a deck ----------
function DeckView({ desk, side: i, beat }: { desk: Desk; side: Side; beat: () => void }) {
  const d = desk.decks[i], [pads, setPads] = useState<Pads>('cues'), [clear, setClear] = useState(false), time = useRef<HTMLSpanElement>(null);
  const small = useSmall(), L = 'AB'[i], range = desk.set.range / 100, rate = desk.rate(i), bpm = desk.bpm(i), off = !d.track;
  useFrame(() => { if (time.current) time.current.textContent = d.track ? `${clock(desk.at(i))} / ${clock(d.seconds)}` : ''; });
  return (
    <section className={`djdeck ${i ? 'b' : 'a'}`} aria-label={`Deck ${L}`} data-deck={i} data-track={d.track?.name ?? ''} data-state={d.busy ? 'busy' : off ? 'empty' : d.playing ? 'playing' : 'paused'} data-bpm={bpm ? bpm.toFixed(2) : ''} style={{ '--hue': HUE[i] } as CSSProperties}>
      <div className="djinfo">
        <i className="djletter">{L}</i>
        <div className="djname"><b title={d.track?.name}>{d.busy ? 'Getting the track ready…' : d.track?.name ?? 'No track'}</b><span ref={time} className="djnum" data-time /></div>
        <button className="djbpm" name={`dj-beat-${L}`} disabled={off} title="The tempo of the track. Press to correct the beat." onClick={beat}><b className="djnum">{bpm ? bpm.toFixed(1) : '–'}</b><span>BPM</span></button>
      </div>
      {d.error ? <p className="djerror" role="alert">{d.error}</p> : <Whole desk={desk} side={i} />}
      <div className="djplate"><Jog desk={desk} side={i} /></div>
      <div className="djtempo">
        <span className="djnum" data-tempo>{`${rate >= 0.99995 ? '+' : '−'}${Math.abs((rate - 1) * 100).toFixed(1)}%`}</span>
        <Fader flat={small} name={`dj-tempo-${L}`} label={`Tempo of deck ${L}`} className="up" rest={0.5} value={Math.max(0, Math.min(1, 0.5 + (rate - 1) / range / 2))} text={`${((rate - 1) * 100).toFixed(1)} percent`} set={(v) => desk.tempo(i, 1 + (v - 0.5) * 2 * range)} />
        <div className="djbend">{[-1, 1].map((s) => <button key={s} name={`dj-bend-${s < 0 ? 'down' : 'up'}-${L}`} disabled={off} aria-label={s < 0 ? 'A little slower while held' : 'A little faster while held'} title={s < 0 ? 'A little slower while held' : 'A little faster while held'} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desk.bend(i, s * 0.04); }} onPointerUp={() => desk.bend(i, 0)} onPointerCancel={() => desk.bend(i, 0)}>{s < 0 ? '−' : '+'}</button>)}</div>
      </div>
      <div className="djpads">
        <div className="djmodes" role="tablist" aria-label={`Pads of deck ${L}`}>{([['cues', 'Cues'], ['loops', 'Loops'], ['fx', 'Effects'], ['sounds', 'Sounds']] as [Pads, string][]).map(([p, words]) => <button key={p} role="tab" name={`dj-pads-${p}-${L}`} aria-selected={pads === p} onClick={() => { setPads(p); setClear(false); if (p === 'sounds') void desk.getPads(); }}>{words}</button>)}</div>
        <div className="djgrid">
          {pads === 'cues' && Array.from({ length: CUES }, (_, k) => { const c = d.marks.cues[k]; return <button key={k} name={`dj-cue-${k + 1}-${L}`} disabled={off} className={c === null ? '' : 'on'} style={{ '--pad': CUE_HUES[k] } as CSSProperties} aria-label={c === null ? `Put cue ${k + 1} here` : clear ? `Clear cue ${k + 1}` : `Cue ${k + 1}, at ${clock(c)}`} title={c === null ? 'Put a cue point here' : clear ? 'Clear it' : `Go to ${clock(c)}`} onPointerDown={(e) => { if (e.button === 0) desk.hot(i, k, clear && c !== null); }} onClick={(e) => { if (e.detail === 0) desk.hot(i, k, clear && c !== null); }}>{c === null ? k + 1 : clear ? '×' : <><b>{k + 1}</b><small className="djnum">{clock(c)}</small></>}</button>; })}
          {pads === 'loops' && LOOPS.map((b) => <button key={b} name={`dj-loop-${b}-${L}`} disabled={off} aria-pressed={d.looping && d.loop?.beats === b} aria-label={`Loop of ${beatsText(b)} beats`} onClick={() => desk.loop(i, b)}>{beatsText(b)}</button>)}
          {pads === 'fx' && <>
            {FX.map((f) => <button key={f} name={`dj-fx-${f}-${L}`} aria-pressed={d.fx[f]} onClick={() => desk.toggleFx(i, f)}>{FX_NAMES[f]}</button>)}
            <button name={`dj-reverse-${L}`} disabled={off} aria-pressed={d.reverse} title="Backwards while held" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desk.reverse(i, true); }} onPointerUp={() => desk.reverse(i, false)} onPointerCancel={() => desk.reverse(i, false)}>Reverse</button>
            <button name={`dj-brake-${L}`} disabled={!d.playing} title="Runs out like a record whose motor was switched off" onClick={() => desk.stop(i, 1.2)}>Brake</button>
            <button name={`dj-echoout-${L}`} disabled={!d.playing} title="The track goes away in its own echo" onClick={() => desk.echoOut(i)}>Echo out</button>
          </>}
          {pads === 'sounds' && SOUNDS.map((s, k) => <button key={s} name={`dj-sound-${k + 1}-${L}`} onPointerDown={(e) => { if (e.button === 0) void desk.pad(k); }} onClick={(e) => { if (e.detail === 0) void desk.pad(k); }}>{s}</button>)}
        </div>
        <div className="djunder">
          {pads === 'cues' && <button className="djlink" name={`dj-clear-${L}`} aria-pressed={clear} disabled={!clear && d.marks.cues.every((c) => c === null)} onClick={() => setClear(!clear)}>{clear ? 'Done' : 'Clear a cue'}</button>}
          {pads === 'loops' && <span>{d.looping ? 'Press the loop again to leave it' : 'Length in beats'}</span>}
          {pads === 'fx' && <><Fader flat name={`dj-amount-${L}`} label="Strength of the effects" value={d.amount} set={(v) => desk.turnKnob(i, { amount: v })} /><button className="djlink" name={`dj-fxbeats-${L}`} title="Length of the echo and the gate, in beats" onClick={() => desk.turnKnob(i, { beats: FX_BEATS[(FX_BEATS.indexOf(d.beats) + 1) % FX_BEATS.length] })}>{beatsText(d.beats)} beat{d.beats > 1 ? 's' : ''}</button></>}
          {pads === 'sounds' && <span>Played into the mix</span>}
        </div>
      </div>
      <div className="djgo">
        <button className="djcue" name={`dj-cue-${L}`} disabled={off} title="Stopped: puts the cue point here, or plays it while held. Playing: back to the cue point." onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); desk.cueDown(i); }} onPointerUp={() => desk.cueUp(i)} onPointerCancel={() => desk.cueUp(i)} onClick={(e) => { if (e.detail === 0) { desk.cueDown(i); desk.cueUp(i); } }}>Cue</button>
        <button className={`djplaybtn${d.playing ? ' on' : ''}`} name={`dj-play-${L}`} disabled={off || !desk.ready} aria-label={`${d.playing ? 'Pause' : 'Play'} deck ${L}`} onClick={() => desk.toggle(i)}><Icon d={d.playing ? S.pause : S.play} size={26} /></button>
        <button className="djsync" name={`dj-sync-${L}`} disabled={off || !d.grid} aria-pressed={d.sync} title="Takes the tempo and the beat of the other deck" onClick={() => desk.sync(i)}>Sync</button>
      </div>
    </section>
  );
}

function Channel({ desk, side: i }: { desk: Desk; side: Side }) {
  const d = desk.decks[i], L = 'AB'[i], set = (x: Parameters<Desk['turnKnob']>[1]) => desk.turnKnob(i, x);
  return (
    <div className={`djchan ${i ? 'b' : 'a'}`} role="group" aria-label={`Channel ${L}`} style={{ '--hue': HUE[i] } as CSSProperties}>
      <div className="djknobs">
        <Knob name={`dj-gain-${L}`} label="Gain" value={d.gain} set={(gain) => set({ gain })} />
        <Knob name={`dj-high-${L}`} label="High" value={d.high} set={(high) => set({ high })} />
        <Knob name={`dj-mid-${L}`} label="Mid" value={d.mid} set={(mid) => set({ mid })} />
        <Knob name={`dj-low-${L}`} label="Low" value={d.low} set={(low) => set({ low })} />
        <Knob name={`dj-filter-${L}`} label="Filter" value={d.filter} set={(filter) => set({ filter })} />
      </div>
      <div className="djvol">
        <div><Meter desk={desk} side={i} /><Fader name={`dj-volume-${L}`} label={`Volume of deck ${L}`} value={d.volume} set={(volume) => set({ volume })} /></div>
        {desk.set.split && <button className="djear" name={`dj-listen-${L}`} aria-pressed={d.listen} aria-label={`Listen to deck ${L} in the headphones`} title="Listen in the headphones" onClick={() => set({ listen: !d.listen })}><Icon d={S.phones} size={20} /></button>}
      </div>
    </div>
  );
}

function Row({ desk, t }: { desk: Desk; t: Track }) {
  const on = SIDES.filter((i) => desk.decks[i].track === t);
  return (
    <div className={`djrow${on.length ? ' on' : ''}`} data-song={t.name}>
      <span className="djsong"><b>{t.name}</b><small>{t.own ? 'By GateCape' : 'Your file'}{on.length ? ` · on deck ${on.map((i) => 'AB'[i]).join(' and ')}` : ''}</small></span>
      <span className="djnum">{t.bpm ? t.bpm.toFixed(t.bpm % 1 ? 1 : 0) : ''}</span>
      <span className="djnum">{t.seconds ? clock(t.seconds) : ''}</span>
      {SIDES.map((i) => <button key={i} name={`dj-load-${'AB'[i]}`} style={{ '--hue': HUE[i] } as CSSProperties} disabled={desk.decks[i].playing || desk.decks[i].busy} aria-label={`Put ${t.name} on deck ${'AB'[i]}`} title={desk.decks[i].playing ? `Deck ${'AB'[i]} is playing` : `Put it on deck ${'AB'[i]}`} onClick={() => void desk.load(i, t)}>{'AB'[i]}</button>)}
      {t.own ? <span className="djgone" /> : <button className="djgone" name="dj-remove" aria-label={`Take ${t.name} off the list`} title="Take it off the list" onClick={() => desk.remove(t)}><Icon d={I.close} size={16} /></button>}
    </div>
  );
}

// ---------- small windows over the desk ----------
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="djover" onClick={onClose}><div className="djsheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}><div className="djsheethead"><b>{title}</b><button className="round flat" aria-label="Back to the desk" onClick={onClose}><Icon d={I.close} size={20} /></button></div>{children}</div></div>;
}
function Switch({ name, words, more, on, set }: { name: string; words: string; more: string; on: boolean; set: (v: boolean) => void }) {
  return <button className="djswitch" role="switch" name={name} aria-checked={on} onClick={() => set(!on)}><span><b>{words}</b><small>{more}</small></span><i /></button>;
}
function Settings({ set, choose }: { set: Choice; choose: (x: Partial<Choice>) => void }) {
  return <>
    <Switch name="dj-set-key" words="Keep the key" more="A track that plays faster does not sound higher." on={set.key} set={(key) => choose({ key })} />
    <Switch name="dj-set-snap" words="Snap to the beat" more="Cue points, loops and jumps go to the nearest beat." on={set.snap} set={(snap) => choose({ snap })} />
    <Switch name="dj-set-sharp" words="Sharp crossfader" more="Cuts at the ends, for scratching, instead of blending." on={set.sharp} set={(sharp) => choose({ sharp })} />
    <Switch name="dj-set-split" words="Headphones by a splitter cable" more="The mix on the left, the deck you listen to beforehand on the right. A headphone button appears on each channel." on={set.split} set={(split) => choose({ split })} />
    <div className="djrange"><b>Tempo slider</b><div>{([8, 16, 50] as const).map((r) => <button key={r} name={`dj-range-${r}`} aria-pressed={set.range === r} onClick={() => choose({ range: r })}>±{r}%</button>)}</div></div>
    <p className="djkeys">Keys: <kbd>Q</kbd> cue, <kbd>W</kbd> play and <kbd>E</kbd> sync for deck A, <kbd>I</kbd> <kbd>O</kbd> <kbd>P</kbd> for deck B, <kbd>1</kbd> to <kbd>4</kbd> and <kbd>7</kbd> to <kbd>0</kbd> for the cue pads, <kbd>←</kbd> <kbd>→</kbd> for the crossfader, <kbd>Space</kbd> for Mix.</p>
  </>;
}
/** The tempo and the first beat, for a track where they were not found right. */
function Beat({ desk, side: i }: { desk: Desk; side: Side }) {
  const d = desk.decks[i], g = d.grid, taps = useRef<number[]>([]), [text, setText] = useState(g ? String(g.bpm) : '');
  useEffect(() => { setText(g ? String(Math.round(g.bpm * 100) / 100) : ''); }, [g?.bpm]);
  const bpm = (b: number, first = g?.first ?? desk.at(i)) => { if (b >= BPM_MIN / 2 && b <= BPM_MAX * 2) desk.grid(i, { bpm: b, first }); };
  const shift = (s: number) => { if (!g) return; const bar = 240 / g.bpm; let f = g.first + s; if (f < 0) f += bar; desk.grid(i, { bpm: g.bpm, first: f % bar }); };
  const tap = () => { const now = performance.now(), l = taps.current; if (l.length && now - l[l.length - 1] > 2000) l.length = 0; l.push(now); if (l.length > 16) l.shift(); if (l.length >= 4) bpm(Math.round(((60_000 * (l.length - 1)) / (l[l.length - 1] - l[0])) * desk.decks[i].rate ** -1 * 10) / 10); };
  const type = () => { const b = Number(text.replace(',', '.')); if (b >= BPM_MIN / 2 && b <= BPM_MAX * 2) bpm(b); else setText(g ? String(g.bpm) : ''); };
  return <>
    <div className="djbeat">
      <button name="dj-half" disabled={!g} onClick={() => bpm(g!.bpm / 2)}>÷2</button>
      <label><input name="dj-bpm" inputMode="decimal" aria-label="Beats a minute" value={text} onChange={(e) => setText(e.target.value)} onBlur={type} onKeyDown={(e) => { if (e.key === 'Enter') type(); }} /><span>BPM</span></label>
      <button name="dj-double" disabled={!g} onClick={() => bpm(g!.bpm * 2)}>×2</button>
    </div>
    <button className="djtap" name="dj-tap" onPointerDown={(e) => { if (e.button === 0) tap(); }} onClick={(e) => { if (e.detail === 0) tap(); }}>Tap the beat</button>
    <div className="djbeat">
      <button name="dj-earlier" disabled={!g} onClick={() => shift(-0.01)}>← Earlier</button>
      <button name="dj-one" disabled={!d.track} title="The needle stands on the first beat of a bar" onClick={() => { const b = g?.bpm ?? 120, bar = 240 / b; desk.grid(i, { bpm: b, first: desk.at(i) % bar }); }}>Beat 1 is here</button>
      <button name="dj-later" disabled={!g} onClick={() => shift(0.01)}>Later →</button>
    </div>
    <p className="djkeys">The white lines over the sound should stand on the beats. The long ones are the first beat of a bar.</p>
    {d.marks.grid && <button className="djlink" name="dj-found" onClick={() => desk.grid(i, null)}>Back to what was found</button>}
  </>;
}
function Mix({ mix, toDisk, onClose }: { mix: { blob: Blob; seconds: number }; toDisk?: (name: string, make: () => Blob) => Promise<string | null>; onClose: () => void }) {
  const [url, setUrl] = useState(''), [said, setSaid] = useState<string | null>(null), [sure, setSure] = useState(false), [kept, setKept] = useState(false);
  const [name, setName] = useState(() => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); return `Mix ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`; });
  const file = `${name.trim().replace(/[/\\:*?"<>|\x00-\x1f]/g, ' ').slice(0, 100) || 'Mix'}.${mix.blob.type === 'audio/mp4' ? 'm4a' : 'webm'}`;
  useEffect(() => { const u = URL.createObjectURL(mix.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [mix]);
  const end = useCallback(() => { if (kept || sure) onClose(); else setSure(true); }, [kept, sure, onClose]);
  return (
    <div className="djover"><div className="djsheet" role="dialog" aria-label="Your mix" data-mix={mix.blob.size}>
      <div className="djsheethead"><b>Your mix, {clock(mix.seconds)}</b><button className="round flat" aria-label="Back to the desk" onClick={end}><Icon d={I.close} size={20} /></button></div>
      {url && <audio controls src={url} />}
      <input name="dj-mix-name" aria-label="Name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      <div className="djask">
        <button name="dj-mix-save" onClick={() => void saveFile(file, mix.blob, mix.blob.type).then(() => { setKept(true); setSaid('Saved on this device.'); }, () => setSaid('It could not be saved.'))}>Save the file</button>
        {toDisk && <button name="dj-mix-disk" onClick={() => void toDisk(file, () => mix.blob).then((at) => { if (at) { setKept(true); setSaid(`Saved on the Disk: ${at}`); } })}>Save to the Disk</button>}
      </div>
      {said && <p role="status">{said}</p>}
      {sure && !kept && <p className="djerror">It is not saved yet. <button className="djlink" name="dj-mix-drop" onClick={onClose}>Throw it away</button></p>}
    </div></div>
  );
}
