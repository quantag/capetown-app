// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The person's rule: every setting of every app is the same on all their devices, all the time, and a device that is
// added gets all of them. This check is part of the build. It reads the source for every place where the app keeps
// something (the encrypted store of the device and the browser's own store) and fails when one of them is not in the
// list below. So a new app cannot keep a setting that nobody decided on.
//
// What to write for a new name:
//   'kept'        a plain choice or a game's store: add it to lib/tools/kept.ts (checked here: its name must be there)
//   'sync:<dir>'  a store with `items`/`take` or docSync, named in lib/tools/sync.ts (checked: sync.ts imports ../<dir>/)
//   'own:<what>'  it travels by a way of its own (the Vault, the calendar, tasks, contacts, the chats' history)
//   'device:<why>' it belongs to the device and stays there. Say why; "not done yet" is not a reason.
// A name the check cannot read (a key that a function makes) is listed by its file: '@lib/x/store.ts'.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAMES = 'ahoy blocks bomber bricks buggies builder cellars claim coconuts crates doubles empires fashion fives hanoi homeguard kingdoms maze mines penguins pit pizza preferans python rooftops rotors salvo skyguard solitaire sudoku trains volley';
const KNOWN = {
  // ---------- the encrypted store of the device ----------
  ...Object.fromEntries(GAMES.split(' ').map((g) => [`secure ${g}`, 'kept'])),
  'secure translate': 'kept', 'secure mailtree': 'kept', 'secure money': 'kept', 'secure chatbg': 'device:carried by kept.ts as bg:<chat>, with the photos', 'secure chatbg-photo:*': 'device:carried by kept.ts as bg:<chat>',
  'secure astro': 'sync:astro', 'secure weather': 'sync:weather', 'secure cars': 'sync:cars', 'secure convert': 'sync:convert', 'secure dj': 'sync:dj', 'secure tuner': 'sync:tuner',
  'secure db': 'sync:db', 'secure git': 'sync:git', 'secure mail': 'sync:mail', 'secure math': 'sync:math', 'secure monitor': 'sync:monitor', 'secure projects': 'sync:projects', 'secure ssh': 'sync:ssh',
  'secure tester': 'sync:tester', 'secure vpn': 'sync:vpn', 'secure calendar-subs': 'sync:calendar', 'secure food-me': 'sync:food', 'secure food-sync': 'sync:food', 'secure pdf-signs': 'sync:pdf',
  'secure ebooks': 'sync:ebook', 'secure contacts-book': 'sync:contacts', 'secure sheets': 'sync:sheet', 'secure tapes': 'sync:synth', 'secure papers': 'sync:paper', 'secure decks': 'sync:slides',
  'secure boommaps': 'sync:boomedit', 'secure stickers': 'sync:stickers', 'secure codefiles': 'sync:code', 'secure disk-chats': 'sync:disk', 'secure multiai': 'sync:multiai', 'secure multiai-topics': 'sync:multiai',
  'secure multiai-files': 'device:PDFs given to a topic are files, too large for the way settings travel; the topic itself travels',
  'secure pdfs': 'device:the PDFs themselves are files, too large for the way settings travel; the signatures travel (pdf-signs)',
  'secure disk-slot': 'device:which upload of this device is running',
  'secure vault': 'own:the Vault', 'secure vault-inbox': 'own:the Vault', 'secure calendar': 'own:the calendar', 'secure tasks': 'own:tasks',
  'secure contacts': 'own:history and contacts', 'secure conversations': 'own:history', 'secure profile': 'own:history', 'secure gallery': 'own:history', 'secure galleries': 'own:history',
  'secure hiddenState': 'own:history', 'secure storyHidden': 'own:history', 'secure blocked': 'own:contacts', 'secure gamecodes': 'own:game codes', 'secure gamecodes-spent': 'own:game codes',
  'secure games': 'own:the games of a chat arrive with its messages', 'secure duels': 'own:the challenges of a chat arrive with its messages', 'secure stories': 'own:stories arrive from the people who post them',
  'secure later': 'device:messages that wait to be sent are sent by the device that holds them', 'secure outbox': 'device:what this device still has to send',
  'secure mls': 'device:the keys of this device', 'secure presence': 'device:what this device last saw', 'secure historyIn': 'device:the history on its way to this device', 'secure takenAway': 'device:for the import of the history',
  'secure liveShares': 'device:links this device serves', 'secure sharesowed': 'device:what this device still has to send', 'secure bigUploads': 'device:uploads of this device',
  'secure tools-owed': 'device:what this device still has to send', 'secure kept-sync': 'device:the versions kept.ts keeps',
  'secure preferans-nets': 'device:a running game over the network is played from one device', 'secure builder-before': 'device:the island as it was before a visit, for the way back',
  'secure duelruns': 'device:a running try of a challenge is played on one device',
  // ---------- the browser's own store ----------
  ...Object.fromEntries('theme skin gamemusic gamesound messagesound animemoji recmode fives.signs callbg vr.pair db.rows fm code.wrap ebook.look emoji.recent rules'.split(' ').map((k) => [`local capetown.${k}`, 'kept'])),
  'local capetown.full': 'kept', 'local capetown.mailcols': 'kept',
  'local capetown.city.full': 'device:whether the village fills this screen', 'local capetown.city.detail': 'device:how much of the village this machine draws; a slow computer must not make a fast one plain', 'local capetown.city.weak': 'device:Auto found this machine too slow for the full picture', 'local capetown.vr.pairsize.*': 'device:fits the glasses used with this device', 'local capetown.vr.still': 'device:for tests only',
  'local capetown.account': 'device:which account this window shows', 'local capetown.accounts': 'device:the accounts signed in on this device',
  'local capetown.dev.official': 'device:for tests only', 'local capetown.install.hide': 'device:the install hint of this device', 'local capetown.installed': 'device:whether the app is installed here',
  'local capetown.invite': 'device:an invitation on its way through the sign-in', 'local capetown.invite.at': 'device:the same', 'local capetown.invite.code': 'device:the same', 'local capetown.invite.game': 'device:the same',
  'local capetown.keep': 'device:work on its way through the sign-in', 'local capetown.record': 'device:a result on its way through the sign-in', 'local capetown.media': 'device:the camera and microphone of this device',
  'local capetown.nativepush': 'device:the push address of this device', 'local capetown.pq': 'own:history', 'local capetown.rechint': 'device:a hint for a touch screen, shown once',
  'local capetown.sas': 'device:call checks done on this device', 'local capetown.sidebar': 'device:the width of the chat list on this screen', 'local capetown.signout': 'device:a sign-out in progress',
  'local capetown.vault-rest': 'device:the wait after wrong codes on this device', 'local gc-lang': 'device:the language of the site in this browser, before any sign-in',
  'local git-test-api': 'device:for tests only', 'local mail-test-cover': 'device:for tests only', 'local mail-test-oauth': 'device:for tests only', 'local mail-test-root': 'device:for tests only',
  // ---------- keys that a function makes, by file ----------
  '@lib/engine.ts': 'own:history; per-chat marks of this device', '@lib/accounts.ts': 'device:moving the choices of an account to its own names', '@lib/coins.ts': 'own:coins are counted by the server',
  '@lib/scrollpos.ts': 'device:where each chat is scrolled to on this screen', '@lib/vault/facelog.ts': 'device:the log of this device\'s check', '@lib/vault/vault.ts': 'device:this device\'s check of the Vault',
  '@ui/VaultOpen.tsx': 'device:this device\'s check of the Vault', '@lib/tasks/store.ts': 'device:a mark that this device holds tasks', '@lib/favorites.ts': 'kept', '@lib/favoritesTold.ts': 'device:what this device told the server',
  '@lib/opened.ts': 'kept', '@lib/figure/look.ts': 'kept', '@ui/City.tsx': 'kept', '@ui/Calendar.tsx': 'kept', '@ui/Tasks.tsx': 'kept', '@lib/tools/kept.ts': 'device:kept.ts reads what it carries',
  '@lib/tools/docs.ts': 'device:the versions docs.ts keeps', '@lib/storage.ts': 'device:the store itself', '@lib/preferansSession.ts': 'device:a running game over the network is played from one device',
  '@ui/LocalBoard.tsx': 'device:a board game played by two people at one device', '@lib/calendar/subs.ts': 'device:what a followed calendar last answered; the list of them travels',
  '@lib/ebook/store.ts': 'sync:ebook', '@lib/multiai/store.ts': 'sync:multiai', '@lib/food/store.ts': 'sync:food', '@lib/pdf/store.ts': 'sync:pdf', '@lib/contacts/store.ts': 'sync:contacts',
  '@lib/slides/store.ts': 'sync:slides', '@lib/code/store.ts': 'sync:code', '@lib/boomedit/store.ts': 'sync:boomedit', '@lib/paper/store.ts': 'sync:paper', '@lib/sheet/sheet.ts': 'sync:sheet',
  '@lib/stickers/store.ts': 'sync:stickers', '@lib/synth/store.ts': 'sync:synth',
};

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'pkg') walk(p); } else if (/\.tsx?$/.test(f) && !/\.d\.ts$/.test(f)) files.push(p); } };
walk(src);
/** kind + name, with the files it was found in. A name that could not be read stands as '@file'. */
export function scan() {
  const found = new Map();
  const add = (k, file) => { (found.get(k) ?? found.set(k, new Set()).get(k)).add(file); };
  for (const path of files) {
    const s = readFileSync(path, 'utf8'), file = path.slice(src.length + 1).replace(/\\/g, '/');
    const consts = new Map([...s.matchAll(/\b([A-Z][A-Z0-9_]*)\s*=\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
    const name = (a) => { a = a.trim(); let m;
      if ((m = /^'([^']*)'/.exec(a)) || (m = /^"([^"]*)"/.exec(a))) return m[1];
      if ((m = /^`([^`$]*)(\$\{)?/.exec(a))) return m[1] && m[1] !== 'capetown.' ? m[1] + (m[2] ? '*' : '') : null;
      if ((m = /^([A-Z][A-Z0-9_]*)\b(?!\s*\()/.exec(a)) && consts.has(m[1])) return consts.get(m[1]);
      return null; };
    const take = (kind, re) => { for (const m of s.matchAll(re)) { const n = name(m[1]); add(n === null ? `@${file}` : `${kind} ${n}`, file); } };
    take('secure', /\bsecure(?:Get|Set|GetBytes|SetBytes|Delete)(?:<[^;(]*?>)?\(\s*([^,)]+)/g);
    take('local', /\blocalStorage\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g);
  }
  return found;
}

const read = (f) => readFileSync(join(src, f), 'utf8');
const kept = read('lib/tools/kept.ts'), sync = read('lib/tools/sync.ts');
const bad = [], found = scan();
for (const [k, where] of [...found].sort()) {
  const how = KNOWN[k];
  if (!how) { bad.push(`${k}  (in ${[...where].slice(0, 2).join(', ')}): nobody decided whether it is the same on all devices`); continue; }
  if (how === 'kept' && !k.startsWith('@')) {
    const n = k.split(' ')[1];
    // Named there as it is, or by the constant its own file gives it.
    const constant = [...where].some((f) => [...read(f).matchAll(/export const ([A-Z][A-Z0-9_]*)\s*=\s*'([^']+)'/g)].some((m) => m[2] === n && new RegExp(`\\b${m[1]}\\b`).test(kept)));
    if (!kept.includes(`'${n}'`) && !constant) bad.push(`${k}: the list says "kept", and lib/tools/kept.ts does not name it`);
  }
  if (how.startsWith('sync:') && !sync.includes(`'../${how.slice(5)}/`)) bad.push(`${k}: the list says "${how}", and lib/tools/sync.ts imports nothing from ../${how.slice(5)}/`);
  if (/^(device|own):\s*$/.test(how)) bad.push(`${k}: say why`);
}
for (const k of Object.keys(KNOWN)) if (!found.has(k)) bad.push(`${k}: in the list of test/kept-everywhere.mjs, and no longer in the source. Take it out.`);
if (bad.length) {
  console.error(`kept-everywhere: ${bad.length} to settle\n  ${bad.join('\n  ')}\n\nEvery setting of every app is the same on all of a person's devices. Read the top of apps/web/test/kept-everywhere.mjs.`);
  process.exit(1);
}
console.log(`kept-everywhere: clean (${found.size} places where something is kept, each decided)`);
