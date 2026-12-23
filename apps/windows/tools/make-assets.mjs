// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
// Draws the Windows package pictures from the messenger's icon. Run it again only when that icon changes:
//   node apps/windows/tools/make-assets.mjs <picture> [small]
// <picture> is the full icon (square PNG or SVG, own rounded corners, transparent outside), used from 64
// pixels up. [small] is the flat version for sizes below that, where the full picture turns to mud; without
// it, apps/web/public/icon.svg. The program's own icon, Assets/app.ico, is the ready-made capetown.ico.
// The pictures written here are committed, so a build needs neither a browser nor this script.
import { createRequire } from 'node:module';
// Found the way the tests find it: installed in the repository, or globally on the machine (NODE_PATH).
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const data = (file) => `data:${file.endsWith('.svg') ? 'image/svg+xml' : 'image/png'};base64,${readFileSync(file).toString('base64')}`;
const small = data(process.argv[3] ?? join(here, '../../web/public/icon.svg'));
const large = process.argv[2] ? data(process.argv[2]) : small;
const out = join(here, '../package/Assets');
mkdirSync(out, { recursive: true });

// name, width, height, share of the shorter side the icon takes
const tiles = [];
for (const [scale, f] of [[100, 1], [200, 2], [400, 4]]) {
  tiles.push([`Square44x44Logo.scale-${scale}.png`, 44 * f, 44 * f, 0.84]);
  tiles.push([`Square150x150Logo.scale-${scale}.png`, 150 * f, 150 * f, 0.5]);
  tiles.push([`Wide310x150Logo.scale-${scale}.png`, 310 * f, 150 * f, 0.5]);
  tiles.push([`StoreLogo.scale-${scale}.png`, 50 * f, 50 * f, 0.9]);
}
// The taskbar, Start list and Alt+Tab take these: the icon alone, with no coloured plate behind it.
for (const s of [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]) {
  tiles.push([`Square44x44Logo.targetsize-${s}.png`, s, s, 1]);
  tiles.push([`Square44x44Logo.targetsize-${s}_altform-unplated.png`, s, s, 1]);
  tiles.push([`Square44x44Logo.targetsize-${s}_altform-lightunplated.png`, s, s, 1]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function draw(file, w, h, share) {
  const side = Math.round(Math.min(w, h) * share);
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;background:transparent"><img src="${side < 64 ? small : large}" style="width:${side}px;height:${side}px"></body>`);
  await page.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
  await page.screenshot({ path: file, omitBackground: true });
}
for (const [name, w, h, share] of tiles) await draw(join(out, name), w, h, share);
await browser.close();
console.log(`${tiles.length} package pictures`);
