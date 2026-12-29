// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Prints what the languages of gatecape.com still need (../languages.ts): pnpm --filter @capetown/web langs [code] [/address/] [prune]
// With a code: its missing passages as JSON, to be translated and added to <code>.json. `prune` takes out what no page says any more.
import '../place';
import { readFileSync, writeFileSync } from 'node:fs';
import { everyPage } from '../pages';
import { fileOf, general } from '../languages';
import { apps } from '../apps';

const args = process.argv.slice(2).filter((x) => x !== '--'), one = args.find((x) => x !== 'prune' && !x.startsWith('/'));
/** An address after the code: only the pages below it. */
const below = args.find((x) => x.startsWith('/'));
const { gaps, used, files } = everyPage([{ version: '1.0', date: '', notes: ['-'] }], apps);
for (const [code, list] of Object.entries(gaps)) {
  if (one && one !== code) continue;
  const missing = [...new Map(list.filter((g) => !below || g.page.startsWith(below)).map((g) => [g.key, g.page])).entries()];
  let kept: Record<string, string> = {};
  try { kept = JSON.parse(readFileSync(fileOf(code), 'utf8')); } catch { /* no file yet */ }
  // A key may stand for several numbers, and the facts for search engines use the text without tags.
  const alive = new Set([...used[code]].flatMap((k) => [k, k.replace(/\d+/g, '{n}'), ...general(k) ?? []]));
  const old = Object.keys(kept).filter((k) => !alive.has(k));
  if (one) console.log(JSON.stringify(Object.fromEntries(missing.map(([k]) => [k, ''])), null, 1));
  else console.log(`${code}: ${files.filter((f) => f.path.startsWith(`/${code}/`) && f.listed).length} pages, ${missing.length} passages missing${missing.length ? ` (${((l) => l.slice(0, 6).join(' ') + (l.length > 6 ? ` and ${l.length - 6} more pages` : ''))([...new Set(missing.map(([, p]) => p))])})` : ''}, ${old.length} no longer used`);
  if (args.includes('prune') && old.length) { for (const k of old) delete kept[k]; writeFileSync(fileOf(code), `${JSON.stringify(kept, null, 1)}\n`); }
}
