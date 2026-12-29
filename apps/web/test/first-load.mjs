// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Every app is downloaded when it is opened, never with the messenger itself (the person's rule, 2026-12-27).
// This looks at the build in dist/ and fails when something of a game or a tool is in the first download: its
// window, its code in a folder of its own under src/lib/, a library, a WebAssembly file or a stylesheet.
// It runs at the end of `pnpm build`, so a build that breaks the rule is not published.
//   node test/first-load.mjs [dist]
//
// A NEW TOOL OR GAME passes by itself when it is added the usual way: a `lazy(() => import('./X'))` entry in
// ui/toolList.tsx or ui/Tools.tsx, or one `later(...)` line in ui/gameWindows.tsx; its code in src/lib/<name>/;
// its styles in a file that its window imports (ui/<name>.css), not in styles.css; and nothing of it imported
// by engine.ts, Main.tsx or another screen of the messenger except as a type or with `await import(...)`.
// What the engine keeps in step between devices for an app (the Vault, the calendar, the tools' settings) is
// fetched after the start through lib/ownStores.ts; a new tool's store is named in TOOLS of lib/tools/sync.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.argv[2] ?? join(web, 'dist');

// What may be in the first download although it lies in a folder under src/lib/. Each line needs its reason;
// think twice before adding one, and never add a tool's window or its working code.
const ALLOWED = [
  /^src\/lib\/games\//, // rules and wire forms of the games played in a chat: the chat draws their cards
];
// Libraries of the first download. A new one here is a decision, not an accident.
const LIBS = ['react', 'react-dom', 'scheduler', 'idb', '@noble/hashes', 'qrcode', 'dijkstrajs'];
// WebAssembly of the first download: the encryption of the chats, nothing else.
const WASM = [/^src\/mls\/pkg\//];
// Stylesheets the page itself names. Coins: the coin a won game gives, shown by Settings, the profile and Main (ui/Coins.tsx);
// the planet's panel uses it too, so the bundler puts it into a small file of its own.
const STYLES = /^assets\/(styles|main|emoji-font|Coins)-/;
// The files that name the windows of the apps: everything they fetch with import() is an app.
const LISTS = ['src/ui/toolList.tsx', 'src/ui/Tools.tsx', 'src/ui/gameWindows.tsx', 'src/ui/Race.tsx'];

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const named = [...html.matchAll(/<(?:script|link)[^>]*(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
const files = new Set(), todo = named.filter((f) => f.endsWith('.js'));
while (todo.length) {
  const f = todo.pop();
  if (files.has(f)) continue;
  files.add(f);
  // Only what a file imports at once; `import("./x.js")` with a bracket is fetched later.
  for (const m of readFileSync(join(dist, f), 'utf8').matchAll(/(?:\bfrom|\bimport)\s*"\.\/([^"()]+\.js)"/g)) todo.push(`assets/${m[1]}`);
}
const sources = new Set();
for (const f of files) {
  const map = join(dist, `${f}.map`);
  // The bundler's own few lines of glue have no map; anything larger must have one, or it could not be checked.
  if (!existsSync(map)) { if (statSync(join(dist, f)).size < 4096) continue; console.error(`first-load: ${f} has no source map, the check needs one`); process.exit(1); }
  for (const s of JSON.parse(readFileSync(map, 'utf8')).sources) sources.add(s.replace(/^(\.\.\/)+/, '').replace(/^.*\/apps\/web\//, ''));
}

const windows = new Set();
for (const list of LISTS) {
  const text = readFileSync(join(web, list), 'utf8');
  for (const m of text.matchAll(/import\('(\.\.?\/[^']+)'\)/g)) windows.add(join(dirname(list), m[1]).replace(/\\/g, '/'));
}
const ok = (s, list) => list.some((a) => (typeof a === 'string' ? a === s : a.test(s)));
const bad = [];
for (const s of [...sources].sort()) {
  const lib = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(s.slice(s.lastIndexOf('node_modules/')));
  if (lib) { if (!LIBS.includes(lib[1])) bad.push(`library ${lib[1]}  (${s.split('node_modules/').pop()})`); continue; }
  if (/\.wasm(\?|$)/.test(s) || /\/pkg\//.test(s)) { if (!ok(s, WASM)) bad.push(`WebAssembly ${s}`); continue; }
  if ([...windows].some((w) => s === `${w}.tsx` || s === `${w}.ts`)) { bad.push(`window of an app ${s}`); continue; }
  if (/^src\/lib\/[^/]+\//.test(s) && !ok(s, ALLOWED)) bad.push(`code of an app ${s}`);
}
for (const f of named.filter((f) => f.endsWith('.css'))) if (!STYLES.test(f)) bad.push(`stylesheet ${f}`);
// Styles that several tools share (the rows of the Spreadsheet's list, the forms of the SSH client) are files of
// their own since they left styles.css: a window that uses their classes must import the file itself, or it
// looks right only after another tool was opened.
const classesOf = (css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]));
const ui = join(web, 'src', 'ui');
const base = classesOf(readFileSync(join(web, 'src', 'styles.css'), 'utf8'));
for (const [shared, theirs] of [['sheet.css', /^sh[a-z]{2,}$/], ['ssh.css', /^sx[a-z]{2,}$/]]) {
  const own = [...classesOf(readFileSync(join(ui, shared), 'utf8'))].filter((c) => !base.has(c) && theirs.test(c));
  for (const f of readdirSync(ui).filter((x) => x.endsWith('.tsx'))) {
    const text = readFileSync(join(ui, f), 'utf8');
    const used = own.filter((c) => new RegExp(`["'\`\\s]${c}["'\`\\s]`).test(text));
    if (used.length && !text.includes(`'./${shared}'`)) bad.push(`src/ui/${f} uses ${used.slice(0, 3).join(', ')} of ui/${shared} and does not import it`);
  }
}
if (!windows.size || sources.size < 50) { console.error('first-load: the build or the lists of apps could not be read'); process.exit(1); }

if (bad.length) {
  console.error(`first-load: ${bad.length} thing(s) of an app are in the first download or miss their styles. Apps are fetched when they are opened:\n  ${bad.join('\n  ')}\nSee the top of apps/web/test/first-load.mjs for what a new tool or game must do.`);
  process.exit(1);
}
console.log(`first-load: clean (${files.size} files, ${sources.size} sources, ${windows.size} app windows kept out)`);
