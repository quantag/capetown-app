// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer } from 'three';
import { SIDE, fromText } from '../../lib/city/house';
import { buildPieces, free, stuffsOf } from './pieces';
import { loadSurfaces, type Surfaces } from './surfaces';

/** One house by itself, for a moderator who looks at a report: drag to walk round it. Downloaded only for that. */
export default function HouseShown({ body }: { body: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), paint = useRef<(() => void) | null>(null), way = useRef({ turn: 0.5, up: 0.45, bare: false });
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [bare, setBare] = useState(false);
  useEffect(() => {
    let gone = false, close = () => {};
    void (async () => {
      let look: Surfaces | null = null, r: WebGLRenderer | null = null;
      close = () => { look?.close(); r?.dispose(); };
      try {
        look = await loadSurfaces(true); if (gone) { close(); return; }
        r = new WebGLRenderer({ canvas: canvas.current!, antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(480, 320, false); r.setClearColor('#cfe9f2'); r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap;
        const scene = new Scene(), sun = new DirectionalLight('#fff0d2', 2.6), cam = new PerspectiveCamera(42, 1.5, 0.3, 120), all = new Group(), { low, top } = buildPieces(fromText(body), stuffsOf(look));
        sun.position.set(-14, 22, 18); sun.castShadow = true; const c = sun.shadow.camera; c.left = c.bottom = -14; c.right = c.top = 14; c.far = 70; sun.shadow.mapSize.setScalar(1024); sun.shadow.normalBias = 0.05;
        const lawn = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#9ccb6a' })); lawn.receiveShadow = true; lawn.position.y = -0.02; all.position.set(-SIDE / 2, 0, -SIDE / 2); all.add(...low, ...top); scene.add(sun, new HemisphereLight('#d8ecff', '#a8a070', 2.1), lawn, all);
        paint.current = () => { const { turn, up, bare } = way.current; for (const m of top) m.visible = !bare; cam.position.set(Math.sin(turn) * Math.cos(up) * 24, Math.sin(up) * 24 + 2, Math.cos(turn) * Math.cos(up) * 24); cam.lookAt(0, 2.4, 0); r!.render(scene, cam); };
        close = () => { free([...low, ...top]); lawn.geometry.dispose(); look?.close(); r?.dispose(); };
        paint.current(); setState('ready');
      } catch { close(); close = () => {}; if (!gone) setState('failed'); }
    })();
    return () => { gone = true; paint.current = null; close(); };
  }, [body]);
  return (
    <div data-house={state}>
      <canvas ref={canvas} width={480} height={320} aria-label="The house as the reporter saw it. Drag to look from another side." style={{ width: '100%', maxWidth: 480, aspectRatio: '3 / 2', borderRadius: 12, touchAction: 'pan-y', cursor: 'grab', display: 'block' }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={(e) => { if (!e.buttons) return; way.current.turn -= e.movementX * 0.01; way.current.up = Math.max(0.05, Math.min(1.5, way.current.up + e.movementY * 0.008)); paint.current?.(); }} />
      {state === 'failed' && <p className="muted small">The house could not be drawn on this device.</p>}
      {state === 'ready' && <button type="button" className="secondary" aria-pressed={bare} onClick={() => { way.current.bare = !bare; setBare(!bare); paint.current?.(); }}>{bare ? 'With its roof' : 'Look inside'}</button>}
    </div>
  );
}
