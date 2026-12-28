// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { saveFile } from '../lib/files/device';
import { depthOf, modelKept, type Depth } from '../lib/photoedit/depth';
import { DEPTH } from '../lib/photoedit/depthFiles';
import { baseName } from '../lib/photoedit/picture';
import { I, Icon } from './icons';

/** Points along the longer side of the picture. */
const GRID = 320;
/** One swing of the camera, in seconds: the length of the video too. */
const SWING = 4;
const VIDEO_KINDS = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/** The nearness at a point of the picture (0..1 both ways), between the model's grid points. */
function nearAt(d: Depth, u: number, v: number): number {
  const x = Math.min(d.width - 1, Math.max(0, u * (d.width - 1))), y = Math.min(d.height - 1, Math.max(0, v * (d.height - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(d.width - 1, x0 + 1), y1 = Math.min(d.height - 1, y0 + 1), fx = x - x0, fy = y - y0, a = d.data;
  return (a[y0 * d.width + x0] * (1 - fx) + a[y0 * d.width + x1] * fx) * (1 - fy) + (a[y1 * d.width + x0] * (1 - fx) + a[y1 * d.width + x1] * fx) * fy;
}

/**
 * 3D from a photo. A model on this device works out how far away every part of the picture is (lib/photoedit/depth.ts);
 * the picture is then laid over a surface with that relief, and the camera swings a little around it, or follows a
 * finger. It can be saved as a short video, as a 3D model file for other programs, and the depth as a grey picture.
 */
export default function PhotoEdit3d({ picture, name, onSend, onClose }: { picture: HTMLCanvasElement; name: string; onSend?: (file: File) => void; onClose: () => void }) {
  const [phase, setPhase] = useState<'look' | 'ask' | 'work' | 'view'>('look');
  const [say, setSay] = useState('Looking…'), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null);
  const [depth, setDepth] = useState<Depth | null>(null);
  const [relief, setRelief] = useState(0.5), [motion, setMotion] = useState(0.5);
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const three = useRef<{ mesh: THREE.Mesh; frame: (t: number) => void; restart: () => void } | null>(null);
  const set = useRef({ relief, motion }); set.current = { relief, motion };
  const stop = useRef<AbortController | null>(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current?.abort(); }; }, []);

  const start = async () => {
    setPhase('work'); setErr(null); setSay('Getting ready…');
    stop.current = new AbortController();
    try {
      const d = await depthOf(picture, (t) => alive.current && setSay(t), stop.current.signal);
      if (alive.current) { setDepth(d); setPhase('view'); }
    } catch (e: any) { if (alive.current && e?.name !== 'AbortError') { setErr(e?.message ?? '3D could not be made.'); setPhase('ask'); } }
  };
  // What was downloaded once is used at once; the first time is announced, with its size.
  useEffect(() => { void modelKept().then((kept) => { if (alive.current) { if (kept) void start(); else setPhase('ask'); } }); }, []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const see = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    see(); const ro = new ResizeObserver(see); ro.observe(el); return () => ro.disconnect();
  }, []);
  const k = Math.min((room.w - 16) / picture.width, (room.h - 16) / picture.height), fitW = Math.max(1, Math.floor(picture.width * k)), fitH = Math.max(1, Math.floor(picture.height * k));

  // The scene.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !depth) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }); } catch { setErr('This device cannot show 3D here.'); return; }
    const aspect = picture.width / picture.height, W = aspect >= 1 ? 1 : aspect, H = aspect >= 1 ? 1 / aspect : 1;
    const nx = Math.max(2, Math.round(GRID * W)), ny = Math.max(2, Math.round(GRID * H));
    const geo = new THREE.PlaneGeometry(W, H, nx, ny), pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute;
    const near = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) near[i] = nearAt(depth, uv.getX(i), 1 - uv.getY(i));
    const tex = new THREE.CanvasTexture(picture); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
    mesh.name = 'photo';
    const scene = new THREE.Scene(); scene.add(mesh);
    const fov = 30, cam = new THREE.PerspectiveCamera(fov, aspect, 0.05, 20), dist = (H / 2) / Math.tan((fov * Math.PI) / 360);
    let shaped = -1, from = performance.now(), held: { yaw: number; pitch: number; until: number } | null = null;
    const frame = (now: number) => {
      const s = set.current;
      if (s.relief !== shaped) { shaped = s.relief; for (let i = 0; i < pos.count; i++) pos.setZ(i, (near[i] - 0.5) * shaped * 0.5); pos.needsUpdate = true; }
      const t = ((now - from) / 1000 / SWING) * Math.PI * 2, reach = 0.2 * s.motion;
      let yaw = Math.sin(t) * reach, pitch = Math.cos(t) * reach * 0.45;
      if (held) { if (now < held.until) { yaw = held.yaw; pitch = held.pitch; } else held = null; }
      // A little closer than the whole picture, so its edges stay out of sight while the camera swings.
      const d = dist / (1.06 + 0.25 * Math.max(Math.abs(yaw), Math.abs(pitch)) + 0.12 * shaped);
      cam.position.set(Math.sin(yaw) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(0, 0, 0);
      renderer.render(scene, cam);
      c.dataset.frames = String(Number(c.dataset.frames ?? 0) + 1);
    };
    const size = () => { renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(c.clientWidth || 1, c.clientHeight || 1, false); };
    size(); const ro = new ResizeObserver(size); ro.observe(c);
    let raf = requestAnimationFrame(function loop(now) { frame(now); raf = requestAnimationFrame(loop); });
    // A finger or the mouse turns the camera; let go, and it swings by itself again.
    const point = (e: PointerEvent) => {
      if (!e.buttons && e.pointerType === 'mouse') return;
      const r = c.getBoundingClientRect();
      held = { yaw: -((e.clientX - r.left) / r.width - 0.5) * 0.7, pitch: ((e.clientY - r.top) / r.height - 0.5) * 0.5, until: performance.now() + 1500 };
    };
    c.addEventListener('pointerdown', point); c.addEventListener('pointermove', point);
    three.current = { mesh, frame, restart: () => { from = performance.now(); held = null; } };
    c.dataset.three = 'ready';
    return () => { cancelAnimationFrame(raf); ro.disconnect(); c.removeEventListener('pointerdown', point); c.removeEventListener('pointermove', point); three.current = null; geo.dispose(); tex.dispose(); (mesh.material as THREE.Material).dispose(); renderer.dispose(); };
  }, [depth, picture]);

  const base = baseName(name);
  const run = async (what: string, f: () => Promise<File>, to: 'save' | 'send') => {
    setBusy(what); setErr(null); setNote(null);
    try {
      const file = await f();
      if (!alive.current) return;
      if (to === 'send') onSend?.(file); else { await saveFile(file.name, file); if (alive.current) setNote(`Saved as ${file.name}`); }
    } catch (e: any) { if (alive.current) setErr(e?.message ?? 'That did not work.'); } finally { if (alive.current) setBusy(null); }
  };
  const video = (): Promise<File> => new Promise((ok, no) => {
    const c = canvas.current, kind = typeof MediaRecorder === 'undefined' ? undefined : VIDEO_KINDS.find((k) => MediaRecorder.isTypeSupported(k));
    if (!c || !kind || !c.captureStream) return no(new Error('This browser cannot record a video here. The 3D model can be saved all the same.'));
    const stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 6_000_000 }), parts: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onerror = () => no(new Error('The video could not be recorded.'));
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); const type = kind.split(';')[0]; ok(new File(parts, `${base}-3d.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type })); };
    // One whole swing from its start, so the video can be played round and round.
    three.current?.restart(); rec.start();
    setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, SWING * 1000 + 80);
  });
  const model = async (): Promise<File> => {
    const t = three.current;
    if (!t) throw new Error('The 3D picture is not ready.');
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const made = await new Promise<ArrayBuffer>((ok, no) => new GLTFExporter().parse(t.mesh, (r) => (r instanceof ArrayBuffer ? ok(r) : no(new Error('The 3D model could not be made.'))), () => no(new Error('The 3D model could not be made.')), { binary: true }));
    return new File([made], `${base}-3d.glb`, { type: 'model/gltf-binary' });
  };
  const grey = (): Promise<File> => new Promise((ok, no) => {
    if (!depth) return no(new Error('The depth is not ready.'));
    const small = document.createElement('canvas'); small.width = depth.width; small.height = depth.height;
    const img = new ImageData(depth.width, depth.height);
    for (let i = 0; i < depth.data.length; i++) { const v = Math.round(depth.data[i] * 255); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    small.getContext('2d')!.putImageData(img, 0, 0);
    const out = document.createElement('canvas'); out.width = picture.width; out.height = picture.height;
    const g = out.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, out.width, out.height);
    out.toBlob((b) => (b ? ok(new File([b], `${base}-depth.png`, { type: 'image/png' })) : no(new Error('The picture could not be made.'))), 'image/png');
  });

  return (
    <div className="backdrop top peback" onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div className="modal pewin pe3d" role="dialog" aria-label="3D from the photo" data-pe3d={phase} onClick={(e) => e.stopPropagation()}>
        <header className="pehead">
          <button className="round flat" name="pe3d-back" aria-label="Back to the photo" title="Back to the photo" disabled={!!busy} onClick={onClose}><Icon d={I.back} /></button>
          <b className="grow pename">3D from the photo</b>
          <button className="round flat" aria-label="Close" disabled={!!busy} onClick={onClose}><Icon d={I.close} /></button>
        </header>
        <div className="pemain">
          <div className="pestage" ref={stage}>
            {phase === 'view'
              ? <div className="pefit" style={{ width: fitW, height: fitH }}><canvas ref={canvas} className="pe3dcanvas" data-pe3dcanvas /></div>
              : <div className="pe3dwait">
                {phase === 'ask' && <>
                  <p>This looks at your photo and works out how far away every part of it is. It happens on this device: the photo goes to no server.</p>
                  <p className="small muted">It needs one download of about {DEPTH.mb} MB, kept on this device for next time. Use Wi-Fi if your mobile data is limited.</p>
                  {err && <p className="error small" role="alert">{err}</p>}
                  <button name="pe3d-start" onClick={start}>{err ? 'Try again' : `Download and make 3D`}</button>
                </>}
                {(phase === 'work' || phase === 'look') && <><div className="spinner" /><p role="status" data-pe3dsay>{say}</p>{phase === 'work' && <p className="small muted">A few seconds on a computer, up to half a minute on a phone.</p>}</>}
              </div>}
            {busy && <div className="pesay" role="status">{busy}</div>}
          </div>
          {phase === 'view' && (
            <div className="peside">
              <div className="pepanel">
                <label className="peslide"><span>Depth</span><output>{Math.round(relief * 100)}</output><input type="range" name="pe3d-relief" min={0} max={100} value={Math.round(relief * 100)} onChange={(e) => setRelief(Number(e.target.value) / 100)} /></label>
                <label className="peslide"><span>Movement</span><output>{Math.round(motion * 100)}</output><input type="range" name="pe3d-motion" min={0} max={100} value={Math.round(motion * 100)} onChange={(e) => setMotion(Number(e.target.value) / 100)} /></label>
                <p className="small muted">Drag over the picture to look around.</p>
                <button name="pe3d-video" disabled={!!busy} onClick={() => run('Recording 4 seconds…', video, 'save')}>Save as a video</button>
                {onSend && <button className="secondary" name="pe3d-send" disabled={!!busy} onClick={() => run('Recording 4 seconds…', video, 'send')}>Send the video to a chat</button>}
                <button className="secondary" name="pe3d-model" disabled={!!busy} onClick={() => run('Making the 3D model…', model, 'save')}>Save as a 3D model (.glb)</button>
                <button className="secondary" name="pe3d-depth" disabled={!!busy} onClick={() => run('Making the picture…', grey, 'save')}>Save the depth as a picture</button>
                {err && <p className="error small" role="alert">{err}</p>}
                {note && <p className="small muted" role="status" data-penote>{note}</p>}
                <p className="small muted">A .glb file opens in 3D programs and viewers, such as Blender or the 3D viewer of Windows.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
