// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { cityLists } from '../../lib/citySite';
import { GATE_APP, type CityFolder } from '../../lib/city/plan';
import { TOOLS } from '../toolList';
import { I, Icon } from '../icons';

/** The gate's sign: a speech bubble, for the messenger. */
const GATE_ICON = <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />;

/**
 * The folders of the city with what the picture needs of every app: its colour and its sign, the ones its card has
 * in Apps. A game's colour is the --game of its class in the style sheet, a tool's stands in ui/toolList.tsx.
 */
export function cityFolders(): { folders: CityFolder[]; icons: Map<string, ReactNode> } {
  const probe = document.createElement('i'), icons = new Map<string, ReactNode>([[GATE_APP.id, GATE_ICON]]);
  document.body.append(probe);
  const folders = cityLists().map((f): CityFolder => ({
    id: f.id, name: f.name,
    apps: f.apps.map((a) => {
      const tool = a.kind === 'tool' ? TOOLS.find((t) => t.id === a.id) : undefined;
      probe.className = `g-${a.id}`;
      const colour = tool?.colour ?? (a.kind === 'game' && getComputedStyle(probe).getPropertyValue('--game').trim()) ?? '';
      icons.set(a.id, tool?.icon ?? (I as Record<string, ReactNode>)[a.id]);
      return { id: a.id, name: a.name, path: a.path, out: a.out, kind: a.kind, colour: /^#[0-9a-f]{6}$/i.test(colour || '') ? (colour as string) : '#2f9fb0' };
    }),
  }));
  probe.remove();
  return { folders, icons };
}

/** The signs as pictures, white on nothing, for the 3D picture to draw onto its door plates. */
export async function signPictures(icons: Map<string, ReactNode>): Promise<Map<string, HTMLImageElement>> {
  const host = document.createElement('div'), root = createRoot(host), ids = [...icons.keys()].filter((id) => icons.get(id));
  root.render(<>{ids.map((id) => <Icon key={id} d={icons.get(id)} size={96} stroke={2} />)}</>);
  // React draws them in its own time: a moment later they are there.
  for (let i = 0; i < 100 && host.children.length < ids.length; i++) await new Promise((r) => setTimeout(r, 10));
  const out = new Map<string, HTMLImageElement>();
  await Promise.all([...host.children].map(async (svg, i) => {
    svg.setAttribute('color', '#fff'); svg.setAttribute('stroke', '#fff');
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    // A sign that cannot be drawn leaves its plate with the name alone.
    try { await img.decode(); out.set(ids[i], img); } catch { /* without it */ }
  }));
  root.unmount();
  return out;
}
