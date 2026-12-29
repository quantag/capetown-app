// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The pages of the games and tools as plain HTML, for the other languages (languages.ts): the very component that draws
 * them in the browser (src/ui/GamesSite.tsx) is drawn here, at each address, and the translator takes over from there.
 * Loaded through Vite (vite.info.config.ts, lang/list.ts), because the component is written for it; all is drawn while it loads,
 * since Vite closes behind it.
 */
import './place';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { appPages } from '../vite.config';
import { INFO_URL } from '../src/lib/site';

const at = (path: string) => { (globalThis as { location?: unknown }).location = new URL(INFO_URL + path); };
at('/apps/');
const { GamesSite, loadAppPage } = await import('../src/ui/GamesSite');
await loadAppPage();
export const apps = appPages().map((p) => { at(p.path); return { ...p, body: renderToStaticMarkup(createElement(GamesSite)) }; });
delete (globalThis as { location?: unknown }).location;
