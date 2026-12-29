// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CHOICES, keepLook, lookFor, myLook, wordOf, type Look, type LookKey } from '../lib/figure/look';
import { loadPeople, makeFigure, type Figure } from './figure3d';
import { I, Icon } from './icons';
import './figure.css';

/**
 * The editor of one's own person in 3D, opened from the profile in Settings: every choice of a look
 * (lib/figure/look.ts) as a row of buttons, and the figure itself beside them, which a drag turns. Save keeps the
 * look on this device, from where it goes to the person's other devices with the settings, and hands it to
 * `onSaved`, which puts it on the public page of somebody who has one.
 */
export default function FigureEditor({ onClose, onSaved, shownToOthers }: { onClose: () => void; onSaved: (look: Look) => void | Promise<unknown>; /** The profile is public and listed: others see this figure in the village. */ shownToOthers: boolean }) {
  const [look, setLook] = useState<Look>(myLook);
  const [first] = useState(() => wordOf(myLook()));
  const canvas = useRef<HTMLCanvasElement>(null), now = useRef(look), turn = useRef(0.5);
  const [plain, setPlain] = useState(false);
  now.current = look;
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ canvas: c, antialias: true, alpha: true }); } catch { setPlain(true); return; }
    const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 50);
    scene.add(new HemisphereLight('#ffffff', '#8c8a78', 2.7)); const sun = new DirectionalLight('#fff1d2', 2.3); sun.position.set(-3, 6, 5); scene.add(sun);
    camera.position.set(0, 1.2, 4.6); camera.lookAt(0, 0.96, 0);
    let fig: Figure | null = null, word = '', closed = false, phase = 0, last = performance.now();
    // A machine that is driven by a test draws only when something changed.
    const still = navigator.webdriver === true;
    const draw = () => {
      if (closed) return;
      const w = wordOf(now.current);
      if (w !== word) { if (fig) { scene.remove(fig.all); fig.close(); } fig = makeFigure(now.current); scene.add(fig.all); word = w; c.dataset.look = w; }
      const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
      // It walks a few steps, then stands for a while, so that both can be seen.
      const walks = still ? 0 : Math.min(1, Math.max(0, Math.sin(t / 1000 * 0.7) * 4)); phase += dt * 6.5 * walks;
      fig!.all.rotation.y = turn.current; fig!.swing(phase, walks * 0.6, still ? undefined : t / 1000);
      const wide = c.clientWidth || 1, high = c.clientHeight || 1;
      if (c.width !== Math.round(wide * 2) && c.width !== Math.round(wide * Math.min(2, devicePixelRatio))) { renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(wide, high, false); camera.aspect = wide / high; camera.updateProjectionMatrix(); }
      renderer.render(scene, camera);
    };
    let frame = 0;
    const loop = () => { draw(); frame = requestAnimationFrame(loop); };
    let timer: ReturnType<typeof setInterval> | undefined;
    // The figure's shapes are fetched when the editor is opened.
    loadPeople().then(() => { if (closed) return; if (still) { draw(); timer = setInterval(draw, 300); } else loop(); }, () => { if (!closed) setPlain(true); });
    return () => { closed = true; cancelAnimationFrame(frame); clearInterval(timer); fig?.close(); renderer.dispose(); };
  }, []);
  const drag = useRef<{ id: number; x: number } | null>(null);
  const set = (key: LookKey, v: number) => setLook((l) => ({ ...l, [key]: v }));
  const [saving, setSaving] = useState(false);
  const save = async () => { setSaving(true); keepLook(look); try { await onSaved(look); } finally { onClose(); } };
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal figed" data-figure={wordOf(look)} onClick={(e) => e.stopPropagation()}>
        <header><b>My 3D person</b><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="figbody">
          <div className="figview">
            {plain ? <p className="muted small">This browser cannot draw in 3D. The choices are kept all the same.</p> : (
              <canvas ref={canvas} aria-label="Your person in 3D. Drag to turn it."
                onPointerDown={(e) => { drag.current = { id: e.pointerId, x: e.clientX }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a made-up pointer */ } }}
                onPointerMove={(e) => { if (drag.current?.id !== e.pointerId) return; turn.current += (e.clientX - drag.current.x) * 0.012; drag.current.x = e.clientX; }}
                onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
            )}
            <button className="secondary" name="figure-random" onClick={() => setLook(lookFor(`${Date.now()}${Math.random()}`))}>Surprise me</button>
          </div>
          <div className="figparts">
            {CHOICES.map((p) => (
              <fieldset key={p.key} className="figpart">
                <legend>{p.name}</legend>
                <div className={'colours' in p ? 'figrow swatches' : 'figrow'}>
                  {Array.from({ length: p.n }, (_, i) => ('colours' in p
                    ? <button key={i} type="button" name={`figure-${p.key}`} value={i} aria-label={`${p.name} ${i + 1}`} aria-pressed={look[p.key] === i} style={{ background: p.colours[i] }} onClick={() => set(p.key, i)} />
                    : <button key={i} type="button" name={`figure-${p.key}`} value={i} aria-pressed={look[p.key] === i} onClick={() => set(p.key, i)}>{p.of[i].name}</button>))}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
        <footer>
          <p className="small muted">{shownToOthers ? 'This is you in GateCape Village. Others there see this figure with your @username over it.' : 'This is you in GateCape Village. Your profile is private or not listed, so others there see a figure with no name that is not this one.'}</p>
          <button name="figure-save" disabled={saving || wordOf(look) === first} onClick={() => void save()}>Save</button>
        </footer>
      </div>
    </div>
  );
}
