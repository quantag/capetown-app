// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ALL, GAME_GROUPS, TOOLS_REST, TOOL_GROUPS } from './appGroups';

/**
 * The addresses of the public pages of the apps, on the information site (gatecape.com):
 *   /apps/                         every folder
 *   /apps/games/  /apps/tools/     the two lists
 *   /apps/games/snake/             one game, /apps/tools/vrchat/ one tool, by the name people see
 *   /apps/games/puzzles/           a folder of games, /apps/music/ a folder of tools
 *   /apps/games/fame/snake/        a hall of fame
 * Before 2026-12-29 they were /games/<id>/, /tools/<id>/ and /tools/#music, with the names the code uses. Those still
 * answer, and so do /apps/tools/<id>/ (which is also how gatecape.app names an app in the account): the page is the
 * same, says to search engines where it is now, and changes its address when it starts (`present`).
 *
 * A NEW GAME OR TOOL whose name differs from its id: one line in SLUG. e2e/app-pages.mjs compares them with the names.
 * Plain data only: Node loads it, and the messenger uses it too (lib/place.ts).
 */
export type AppKind = 'game' | 'tool';
const SLUG: Record<AppKind, Record<string, string>> = {
  game: {
    doubles: 'numbers', claim: 'honix', skyguard: 'paratrooper', fives: 'lines', python: 'snake', rooftops: 'runner', cellars: 'boom', crates: 'treasure',
    salvo: 'artillery', buggies: 'rally', rotors: 'helicopter', pit: '3d-blocks', ahoy: 'pirates', homeguard: 'home-guard', volley: 'volleyball', pizza: 'pizza-driver',
  },
  tool: {
    sheet: 'spreadsheet', docs: 'documents', code: 'code-editor', pdf: 'pdfs', photo: 'photoedit', stickers: 'sticker-maker', synth: 'pocket-synth', translate: 'translator', ssh: 'ssh-client', boomedit: 'boomeditor',
    // The person's own word for it.
    vr: 'vrchat',
  },
};
const GAME_FOLDER: Record<string, string> = { board: 'board-and-cards', puzzle: 'puzzles', action: 'action-and-strategy', create: 'create-and-learn' };
const turned = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]));
const BACK = { game: turned(SLUG.game), tool: turned(SLUG.tool) }, FOLDER_BACK = turned(GAME_FOLDER);

/** A word of an address can be anything, "constructor" too: only what a list itself holds counts. */
const own = (list: Record<string, string>, word: string): string => (Object.hasOwn(list, word) ? list[word] : word);
/** The name of a game or tool in its address. */
export const slugOf = (kind: AppKind, id: string): string => own(SLUG[kind], id);
/** The game or tool a word of an address means: its name of today, or the one the code uses. */
export const idOf = (kind: AppKind, word: string): string => own(BACK[kind], word);

export const GAMES_AT = '/apps/games/', TOOLS_AT = '/apps/tools/', FAME_AT = `${GAMES_AT}fame/`;
export const appAt = (kind: AppKind, id: string): string => `${kind === 'game' ? GAMES_AT : TOOLS_AT}${slugOf(kind, id)}/`;
export const fameAt = (id?: string): string => (id ? `${FAME_AT}${slugOf('game', id)}/` : FAME_AT);
/** A folder. The one for what fits nowhere else has no page of its own: it is the list of all tools. */
export const folderAt = (kind: AppKind, group: string): string => (kind === 'game' ? `${GAMES_AT}${own(GAME_FOLDER, group)}/` : group === TOOLS_REST.id ? TOOLS_AT : `/apps/${group}/`);

/** What an address of the public pages names, in any spelling of today or before. null: none of them. */
export interface Named { list: 'apps' | 'games' | 'tools' | 'city'; app?: string; folder?: string; /** The halls of fame; `app` is then the game. */ fame?: boolean }
export function named(path: string, hash = ''): Named | null {
  const old = path.startsWith('/apps/') || path === '/apps' ? path.slice(5) : path, inApps = old !== path, [a, b, c] = old.slice(1).split('/');
  if (inApps && !a) return { list: 'apps' };
  if (a === 'city') return { list: 'city' };
  const part = /^#[a-z]+$/.test(hash) ? hash.slice(1) : '', game = (g: string) => GAME_GROUPS.some((x) => x.id === g), tools = (g: string) => TOOL_GROUPS.some((x) => x.id === g);
  if (a === 'games') {
    // The synthesizer stood among the games for a while.
    if (b === 'synth') return { list: 'tools', app: 'synth' };
    if (b === 'fame') return { list: 'games', fame: true, ...(c ? { app: idOf('game', c) } : {}) };
    if (!b) return { list: 'games', ...(game(part) ? { folder: part } : {}) };
    const g = own(FOLDER_BACK, b);
    return game(g) && g !== ALL ? { list: 'games', folder: g } : { list: 'games', app: idOf('game', b) };
  }
  if (a === 'tools') return { list: 'tools', ...(b ? { app: idOf('tool', b) } : tools(part) ? { folder: part } : {}) };
  return inApps && tools(a) ? { list: 'tools', folder: a } : null;
}
/** Where on the information site that is today. */
export const present = (n: Named): string => n.list === 'apps' ? '/apps/' : n.list === 'city' ? '/city/'
  : n.fame ? fameAt(n.app) : n.app ? appAt(n.list === 'games' ? 'game' : 'tool', n.app) : n.folder ? folderAt(n.list === 'games' ? 'game' : 'tool', n.folder) : n.list === 'games' ? GAMES_AT : TOOLS_AT;
/** The name the count of visits knows a public page by: the code's names, so that the numbers go on (the server's visits.ts). */
export const counted = (n: Named): string => n.list === 'apps' ? '/apps/' : n.list === 'city' ? '/city/' : `/${n.list}/${n.fame ? 'fame/' : ''}${n.app ? `${n.app}/` : ''}`;
