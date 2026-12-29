// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Conversation } from '../lib/engine';
import { needAccount } from '../lib/guest';
import { engine, useEngine } from '../lib/host';
import { listDevices } from '../lib/mediaPrefs';
import { PAIR_HOW, SOURCES, sourceOf, type Shown, type Source } from '../lib/vr/depth';
import { KINECT_URL, VR_GUIDE } from '../lib/vr/guide';
import type { Join, Meeting, Other } from '../lib/vr/meet';
import { POSE_MS, type Pose } from '../lib/vr/pose';
import type { Kind, Pair, World } from '../lib/vr/world';
import { Full } from './Full';
import { Avatar } from './Avatar';
import { convAvatar, convTitle } from './convNames';
import { I, Icon } from './icons';
import './vr.css';

/**
 * VR chat, a tool in Apps: the people of one chat meet in a room in three dimensions and talk. On a screen one
 * looks around by dragging and walks with the keys or the stick; a headset whose browser knows WebXR (Meta Quest and
 * others) goes inside with "Enter VR". Without one, "3D view" shows a picture for each eye. Both kinds of visitor are in the same room and see each other.
 * Somebody with a depth sensor, or just a camera, can stand there as a figure in three dimensions (lib/vr/depth.ts).
 *
 * On the public page, and with "Look around alone", there is nobody else: the room, an example of a figure and a
 * small figure that walks. Meeting people needs the account: the messenger hands this window `join`
 * (ui/VrChatInChats.tsx).
 */
const V = {
  goggles: <><path d="M3 9.500A2.500 2.500 0 0 1 5.500 7h13A2.500 2.500 0 0 1 21 9.500v5a2.500 2.500 0 0 1-2.500 2.500h-3.200a2 2 0 0 1-1.700-.900l-.500-.800a1.300 1.300 0 0 0-2.200 0l-.500.800a2 2 0 0 1-1.700.900H5.500A2.500 2.500 0 0 1 3 14.500z" /><path d="M7 11.500h2M15 11.500h2" /></>,
  figure: <><circle cx="12" cy="6.500" r="3" /><path d="M5.500 20.500c.500-4.500 3-7 6.500-7s6 2.500 6.500 7" /><path d="M3 3.500v3M3 3.500h3M21 3.500v3M21 3.500h-3" /></>,
  room: <><path d="M3.500 10.500 12 4l8.500 6.500V20h-17z" /><path d="M9.500 20v-5.500h5V20" /></>,
  pair: <><rect x="2.500" y="6" width="8.500" height="12" rx="1.500" /><rect x="13" y="6" width="8.500" height="12" rx="1.500" /></>,
  people: <><circle cx="9" cy="8.500" r="3" /><path d="M3 19c.400-3.500 2.800-5.500 6-5.500s5.600 2 6 5.500M16 6a3 3 0 0 1 0 5.500M17.500 13.800c2 .700 3.200 2.500 3.500 5.200" /></>,
};
const STILL = () => import.meta.env.DEV && localStorage.getItem('capetown.vr.still') === '1';
const INVITE_MS = 60_000;

/**
 * Depth without a headset: two pictures side by side (World.pair). Which way the eyes do it is the person's habit and
 * the same on all their devices (lib/tools/kept.ts); how wide the pictures are belongs to this screen alone.
 * Relaxed eyes cannot turn outwards, so two points that belong together must not be further apart than the eyes are,
 * about 6 cm. A browser does not tell a screen's true size: a phone has about 155 of its pixels to an inch, a
 * computer's screen about 100. Crossed eyes know no such limit, and a larger picture shows more.
 */
const PAIR_KEY = 'capetown.vr.pair', PAIR_MIN = 120, PAIR_MAX = 720;
const pairWay = (): Pair => (localStorage.getItem(PAIR_KEY) === 'cross' ? 'cross' : 'apart');
const touch = () => window.matchMedia('(pointer: coarse)').matches;
const pairSize = (way: Pair): number => { const n = Number(localStorage.getItem(`capetown.vr.pairsize.${way}`)); return n >= PAIR_MIN && n <= PAIR_MAX ? n : way === 'cross' ? 420 : touch() ? 366 : 236; };
const PAIR_HINT: Record<Pair, string> = {
  apart: 'Look through the screen, as if at something far behind it, until a third dot stands between the two. The picture under it has depth. With a cardboard viewer, just look into it.',
  cross: 'Look at a fingertip half way to the screen until a third dot stands between the two behind it. The picture under it has depth; then take the finger away.',
};

export default function VrChat({ guest = false, onClose, join, invite }: { guest?: boolean; onClose: () => void; join?: Join; /** Writes into the chat that the room is open. */ invite?: (convId: string) => Promise<void> }) {
  useEngine();
  const [room, setRoom] = useState<{ conv: string | null; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [people, setPeople] = useState<Other[]>([]);
  const [mic, setMic] = useState<'on' | 'off' | 'none'>('off');
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [inside, setInside] = useState<Kind | null>(null);
  const [panel, setPanel] = useState<'figure' | 'people' | null>(null);
  const [source, setSource] = useState<Source['id'] | null>(null);
  const [figBusy, setFigBusy] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [camera, setCamera] = useState('');
  const [behind, setBehind] = useState(2.5);
  const [invited, setInvited] = useState(0);
  const [pair, setPair] = useState<Pair | null>(null), [size, setSize] = useState(236), [hint, setHint] = useState(false), [drawn, setDrawn] = useState(false);
  const [q, setQ] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), preview = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null), meeting = useRef<Meeting | null>(null), shown = useRef<Shown | null>(null), alive = useRef(true), demo = useRef<Shown | null>(null), gen = useRef(0), headset = useRef(false), told = useRef(false);

  const sync = useCallback(() => {
    const m = meeting.current, w = world.current; if (!m) return;
    const list = m.people();
    setPeople(list); setMic(m.microphone());
    w?.people(list.filter((p) => !p.listening));
  }, []);

  const leave = useCallback((why?: string) => {
    gen.current++;
    shown.current?.stop(); shown.current = null;
    demo.current?.stop(); demo.current = null;
    const m = meeting.current; meeting.current = null; m?.close();
    world.current?.close(); world.current = null;
    if (!alive.current) return;
    setRoom(null); setPeople([]); setSource(null); setPanel(null); setInside(null); setBusy(false); setPair(null); setDrawn(false); told.current = false;
    if (why) setErr(why);
  }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; leave(); }; }, [leave]);

  // The room is drawn as soon as its canvas is there; the others arrive when the line is up.
  useEffect(() => {
    if (!room || !canvas.current) return;
    let stop = false, timer: ReturnType<typeof setInterval> | undefined;
    void import('../lib/vr/world').then(async ({ makeWorld }) => {
      if (stop || !canvas.current) return;
      let w: World;
      try { w = makeWorld(canvas.current, { still: STILL(), onChange: () => setInside(w.inside()), ...(room.conv === null ? { start: [1.1, 3.9] as [number, number] } : {}) }); }
      catch { leave('This device cannot draw the room (no 3D graphics).'); return; }
      world.current = w; setDrawn(true);
      if (import.meta.env.DEV) Object.assign(window, { __vr: { world: w, meeting: () => meeting.current } });
      void w.offers().then((k) => { if (!stop) { headset.current = k.includes('vr'); setKinds(k); } });
      if (room.conv === null) {
        // Alone: an example of a figure by the table, and a small figure that walks round it.
        const ex = await sourceOf('example')!.start({});
        if (stop) { ex.stop(); return; }
        demo.current = ex;
        w.people([{ id: 'figure', name: 'A figure in 3D', colour: 0x2f7f8f }, { id: 'walker', name: 'A visitor', colour: 0xd9793d }]);
        // It stands across the table and looks at the visitor.
        const yaw = Math.atan2(-(1.1 + 1.3), -(3.9 + 1.5));
        w.place('figure', { at: [-1.3, 1.5, -1.5], turn: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], vr: false });
        w.figure('figure', ex.picture, ex.how);
        const t0 = performance.now();
        timer = setInterval(() => {
          const a = (performance.now() - t0) / 5000, x = Math.sin(a) * 3.4, z = Math.cos(a) * 3.4, yaw = a + Math.PI / 2 + Math.PI;
          const p: Pose = { at: [x, 1.62, z], turn: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], vr: true, right: { at: [x + Math.sin(a) * 0.1, 1.2 + Math.sin(a * 9) * 0.12, z + Math.cos(a) * 0.1 - 0.18], turn: [0, 0, 0, 1] } };
          w.place('walker', p);
        }, POSE_MS);
        return;
      }
      sync();
      timer = setInterval(() => {
        const m = meeting.current; if (!m) return;
        m.place(w.mine());
        m.ears(w.ears(), (id) => w.whereIs(id));
        w.speaking(m.speaking());
      }, POSE_MS);
    });
    return () => { stop = true; if (timer) clearInterval(timer); };
  }, [room, leave, sync]);

  const alone = () => { setErr(null); setRoom({ conv: null, title: 'Looking around' }); };
  const enter = async (c: Conversation) => {
    if (busy) return;
    if (!join) { void needAccount('Meeting people in VR chat works with a free GateCape account.'); return; }
    setErr(null); setBusy(true);
    setRoom({ conv: c.id, title: convTitle(c) });
    const my = ++gen.current, m0 = () => meeting.current;
    try {
      const m = await join(c.id, {
        place: (id, pose) => world.current?.place(id, pose),
        figure: (id, picture, how) => {
          world.current?.figure(id, picture, how);
          // Somebody stands there in 3D: who has no headset is told once that they can see it with depth.
          if (!picture || headset.current || told.current || !world.current || world.current.paired()) return;
          told.current = true;
          const who = m0()?.people().find((p) => p.id === id)?.name;
          const text = `${who ?? 'Somebody'} stands here as a figure in 3D. Press "3D view" to see it with depth, without a headset.`;
          setSay((was) => was ?? text); setTimeout(() => { if (alive.current) setSay((was) => (was === text ? null : was)); }, 9000);
        },
        change: () => { if (alive.current) sync(); },
        closed: (why) => { if (gen.current === my) leave(why); },
      });
      if (!alive.current || gen.current !== my) { m.close(); return; }
      meeting.current = m;
      setBusy(false); sync();
      if (m.microphone() === 'none') setSay('No microphone: you hear the others, they do not hear you.');
    } catch (e) { if (gen.current === my) leave((e as Error).message || 'The room could not be entered.'); else if (alive.current) setErr((e as Error).message || 'The room could not be entered.'); }
  };

  const toggleMic = async () => {
    const m = meeting.current; if (!m) return;
    setSay(null);
    try { await m.mute(m.microphone() === 'on'); } catch (e) { setSay((e as Error).message); }
    sync();
  };
  const goInside = async (k: Kind) => {
    setSay(null);
    try { await world.current?.enter(k); setInside(world.current?.inside() ?? null); }
    catch { setSay(k === 'vr' ? 'The headset did not start. Put it on and try again.' : 'This view did not start on this device.'); }
  };

  /** Into the two pictures, from one way of looking to the other, or back to the one picture. */
  const showPair = (way: Pair | null) => {
    const w = world.current; if (!w) return;
    if (way) {
      const n = pairSize(way);
      if (way === 'cross') localStorage.setItem(PAIR_KEY, 'cross'); else localStorage.removeItem(PAIR_KEY);
      setSize(n); w.pair(way, n); setPanel(null); setSay(null); setHint(true);
      // A phone's screen is small: the browser's own bars go where the browser allows it.
      if (!pair && touch()) void document.documentElement.requestFullscreen?.().catch(() => {});
    } else { w.pair(null); setHint(false); if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {}); }
    setPair(way);
  };
  const resize = (n: number) => { if (!pair) return; setSize(n); localStorage.setItem(`capetown.vr.pairsize.${pair}`, String(n)); world.current?.pair(pair, n); };
  useEffect(() => { if (!hint) return; const t = setTimeout(() => setHint(false), 14_000); return () => clearTimeout(t); }, [hint, pair]);
  useEffect(() => () => { if (pair && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {}); }, [pair]);

  const showFigure = async (id: Source['id'] | null, opts: { camera?: string; behind?: number } = {}) => {
    const m = meeting.current; if (!m || figBusy) return;
    setFigBusy(true); setSay(null);
    try {
      shown.current?.stop(); shown.current = null;
      preview.current?.replaceChildren();
      if (!id) { await m.show(null); setSource(null); return; }
      const s = await sourceOf(id)!.start({ camera: opts.camera ?? (camera || undefined), behind: opts.behind ?? behind, how: PAIR_HOW });
      if (!alive.current || meeting.current !== m) { s.stop(); return; }
      shown.current = s;
      await m.show(s);
      setSource(id);
      preview.current?.replaceChildren(s.picture);
      if (id !== 'example') void listDevices().then((d) => { if (alive.current) setCameras(d.filter((x) => x.kind === 'videoinput')); });
    } catch (e) {
      shown.current?.stop(); shown.current = null; setSource(null);
      await m.show(null).catch(() => {});
      const name = (e as Error).name;
      setSay(name === 'NotAllowedError' || name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'The camera is not available. Allow it for this site and try again.' : (e as Error).message || 'The figure could not be shown.');
    } finally { if (alive.current) setFigBusy(false); }
  };
  // The preview's place is drawn only while the panel is open: the picture is put back into it.
  useEffect(() => { if (panel === 'figure' && shown.current) preview.current?.replaceChildren(shown.current.picture); }, [panel, source]);

  const doInvite = async () => {
    if (!room?.conv || !invite || Date.now() - invited < INVITE_MS) return;
    setInvited(Date.now());
    try { await invite(room.conv); setSay('The chat was told that you are here.'); } catch (e) { setInvited(0); setSay((e as Error).message); }
  };

  // The stick for a touch screen.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null), [knob, setKnob] = useState<[number, number]>([0, 0]);
  const stickMove = (e: React.PointerEvent) => {
    const s = stick.current; if (!s || s.id !== e.pointerId) return;
    const dx = Math.max(-1, Math.min(1, (e.clientX - s.x) / 44)), dy = Math.max(-1, Math.min(1, (e.clientY - s.y) / 44));
    setKnob([dx, dy]); world.current?.walk(-dy, dx);
  };
  const stickEnd = (e: React.PointerEvent) => { if (stick.current?.id !== e.pointerId) return; stick.current = null; setKnob([0, 0]); world.current?.walk(0, 0); };

  const f = q.trim().toLowerCase();
  const chats = guest ? [] : [...engine.conversations.values()].filter((c) => engine.canForwardTo(c) && !c.saved && !c.isChannel && (c.kind === 'group' || !c.userIds.some((u) => engine.blocked.has(u)))).sort((a, b) => b.lastAt - a.lastAt);
  const found = chats.filter((c) => convTitle(c).toLowerCase().includes(f));
  const here = people.length;

  return (
    <div className="backdrop top" onClick={room ? undefined : onClose}>
      <div className={`modal vrchat${room ? ' inroom' : ''}${pair ? ' two' : ''}`} role="dialog" aria-label="VR chat" data-vr={!room ? 'start' : busy ? 'joining' : room.conv === null ? 'alone' : 'room'} data-people={here} data-mic={mic} data-figure={source ?? 'none'} data-inside={inside ?? 'screen'} data-pair={pair ?? 'none'} onClick={(e) => e.stopPropagation()}>
        <header>
          {room && <button className="round flat" name="vr-leave" aria-label="Leave the room" title="Leave the room" onClick={() => leave()}><Icon d={I.back} /></button>}
          <b>{room ? room.title : 'VR chat'}</b>
          {room && room.conv !== null && <button className="vrcount" name="vr-people" aria-pressed={panel === 'people'} title="Who is here" onClick={() => setPanel(panel === 'people' ? null : 'people')}><Icon d={V.people} size={18} /> {here + 1}</button>}
          {room && <Full app="vr" wide />}
          <button className="round flat" aria-label="Close" onClick={() => { leave(); onClose(); }}><Icon d={I.close} /></button>
        </header>
        {!room && <div className="body vrstart">
          <div className="vrhero" aria-hidden="true"><Icon d={V.goggles} size={44} stroke={1.6} /></div>
          <p className="vrlead">Meet in a room in three dimensions and talk. With a headset you are inside it; without one you look and walk around on the screen. Both meet in the same room.</p>
          {err && <p className="error small" role="alert">{err}</p>}
          <button className="primary" name="vr-alone" onClick={alone}>Look around alone</button>
          {guest
            ? <button name="vr-meet" onClick={() => void needAccount('Meeting people in VR chat works with a free GateCape account.')}>Meet somebody</button>
            : <>
              <h4>Meet the people of a chat</h4>
              {chats.length > 6 && <label className="search"><Icon d={I.search} size={18} /><input name="vr-search" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
              <ul className="convlist vrchats">
                {found.map((c) => <li key={c.id} data-chat={convTitle(c)} onClick={() => void enter(c)}><Avatar name={convTitle(c)} src={convAvatar(c)} size={44} group={c.kind === 'group'} /><div className="meta"><span className="title">{convTitle(c)}</span><span className="small muted">Enter this chat&rsquo;s room</span></div></li>)}
                {!found.length && <li className="muted small">{f ? 'No chats found.' : 'No chats yet. Start one with a person or a group first.'}</li>}
              </ul>
            </>}
          <section className="vrguide" data-vr-guide>
            <h4>How to start</h4>
            {VR_GUIDE.map((g) => <details key={g.id} data-guide={g.id}><summary>{g.title}</summary><ol>{g.steps.map((x) => <li key={x.text}>{x.text}{x.link && <> <a href={x.link.href} target="_blank" rel="noopener noreferrer">{x.link.name}</a></>}</li>)}</ol>{g.note && <p className="small muted">{g.note}</p>}</details>)}
          </section>
          <p className="small muted">Entering a room turns your microphone on. Voices, places and figures are encrypted like your calls: only the people of the chat can hear and see them.</p>
        </div>}
        {room && <div className="vrroom">
          <canvas ref={canvas} tabIndex={0} role="img" aria-label="The room: a terrace by the sea" />
          {busy && <p className="vrnote" role="status">Entering the room…</p>}
          {!busy && room.conv !== null && here === 0 && !say && <p className="vrnote" role="status">Nobody else is here yet.{invite ? ' Tell the chat that you are here.' : ''}</p>}
          {pair && hint && <p className="vrnote long" role="status" data-pair-hint>{PAIR_HINT[pair]}</p>}
          {say && <p className="vrnote" role="status" data-say>{say}</p>}
          <p className="vrhelp small" aria-hidden="true">Drag to look around. Walk with W A S D or the arrows.</p>
          <div className="vrstick" onPointerDown={(e) => { stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={stickMove} onPointerUp={stickEnd} onPointerCancel={stickEnd} aria-hidden="true"><span style={{ transform: `translate(${knob[0] * 26}px, ${knob[1] * 26}px)` }} /></div>
          {panel === 'people' && <div className="vrpanel" data-panel="people">
            <b>In the room</b>
            <ul className="plain">
              <li><span className="vrdot" style={{ background: 'var(--accent)' }} />You{mic === 'on' ? '' : mic === 'none' ? ' (no microphone)' : ' (muted)'}</li>
              {people.map((p) => <li key={p.id} data-person={p.name}><span className="vrdot" style={{ background: `#${p.colour.toString(16).padStart(6, '0')}` }} />{p.name}{p.listening ? ' (listening, not in the room)' : ''}</li>)}
            </ul>
            {invite && <button name="vr-invite" disabled={Date.now() - invited < INVITE_MS} onClick={() => void doInvite()}>Tell the chat that I am here</button>}
          </div>}
          {panel === 'figure' && <div className="vrpanel" data-panel="figure">
            <b>How the others see you</b>
            <label className="vropt"><input type="radio" name="vr-source" checked={source === null} disabled={figBusy} onChange={() => void showFigure(null)} /><span><span>Small figure</span><span className="small muted">A figure in your colour that moves as you do.</span></span></label>
            {SOURCES.map((s) => <label key={s.id} className="vropt"><input type="radio" name="vr-source" value={s.id} checked={source === s.id} disabled={figBusy} onChange={() => void showFigure(s.id)} /><span><span>{s.name}</span><span className="small muted">{s.hint}{s.id === 'kinect' && <> <a href={KINECT_URL} target="_blank" rel="noopener noreferrer" data-kinect-get>Get the program</a></>}</span></span></label>)}
            {source && source !== 'example' && cameras.length > 1 && <label className="vrfield">Camera<select name="vr-camera" value={camera} onChange={(e) => { setCamera(e.target.value); void showFigure(source, { camera: e.target.value || undefined }); }}><option value="">The usual one</option>{cameras.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}</select></label>}
            {source === 'pair' && <label className="vrfield">Leave out what is further than<select name="vr-behind" value={behind} onChange={(e) => { const v = Number(e.target.value); setBehind(v); void showFigure('pair', { behind: v }); }}>{[1.5, 2, 2.5, 3, 3.5, 4.5].map((m) => <option key={m} value={m}>{m} m</option>)}</select></label>}
            <div className="vrpreview" ref={preview} data-preview />
            {source && <p className="small muted">Left: what is sent of you. Right: how far each point is. Everything else stays on this device.</p>}
          </div>}
          <div className="vrbar">
            {room.conv !== null && <button className="round" name="vr-mic" aria-pressed={mic === 'on'} aria-label={mic === 'on' ? 'Mute' : 'Unmute'} title={mic === 'on' ? 'Mute' : 'Unmute'} disabled={busy} onClick={() => void toggleMic()}><Icon d={mic === 'on' ? I.mic : I.micOff} /></button>}
            {!pair && room.conv !== null && <button className="round" name="vr-figure" aria-pressed={panel === 'figure'} aria-label="How the others see you" title="How the others see you" disabled={busy} onClick={() => setPanel(panel === 'figure' ? null : 'figure')}><Icon d={V.figure} /></button>}
            {pair && <>
              <div className="vrways" role="group" aria-label="How you look at it">
                <button name="vr-pair-apart" aria-pressed={pair === 'apart'} onClick={() => showPair('apart')}>Relaxed eyes</button>
                <button name="vr-pair-cross" aria-pressed={pair === 'cross'} onClick={() => showPair('cross')}>Crossed eyes</button>
              </div>
              <input type="range" name="vr-pair-size" aria-label="Size of the pictures" title="Size of the pictures" min={PAIR_MIN} max={PAIR_MAX} step={6} value={size} onChange={(e) => resize(Number(e.target.value))} />
              <button className="round" name="vr-pair-off" aria-label="Back to one picture" title="Back to one picture" onClick={() => showPair(null)}><Icon d={I.close} /></button>
            </>}
            {!pair && !kinds.includes('vr') && <button className="vrenter" name="vr-pair" disabled={!drawn} title="Two pictures side by side: with relaxed eyes you see depth, without a headset" onClick={() => showPair(pairWay())}><Icon d={V.pair} size={20} /> 3D view</button>}
            {kinds.includes('vr') && <button className="primary vrenter" name="vr-enter" onClick={() => void goInside('vr')}><Icon d={V.goggles} size={20} /> Enter VR</button>}
            {!pair && kinds.includes('ar') && <button className="vrenter" name="vr-enter-ar" title="The people stand in your own room" onClick={() => void goInside('ar')}><Icon d={V.room} size={20} /> In my room</button>}
            {!pair && !kinds.length && <span className="small vrnoxr" data-noxr>No headset found on this device</span>}
          </div>
        </div>}
      </div>
    </div>
  );
}
