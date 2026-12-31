// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The subfolders of Games and the folders of the tools: which game or tool is in which. The messenger (ui/Apps.tsx,
 * ui/Tools.tsx) and the public pages (ui/GamesSite.tsx, and the build in vite.config.ts) read the same lists, so a game
 * stands in the same group everywhere. Plain data only: this file is loaded by Node too.
 *
 * A NEW GAME OR TOOL: one line in GAME_GROUP or TOOL_GROUP. A game that is not named here is shown in "Other", a tool
 * in "Tools", so nothing disappears when the line is forgotten. A group with nothing in it is not shown.
 */
export interface AppGroup { id: string; name: string }

/** The subfolder that shows everything, as the folder did before there were subfolders. */
export const ALL = 'all';
/** The folder of the apps with a star (lib/favorites.ts), the first one of Apps while there is one. */
export const FAVORITES_FOLDER = 'favorites';
export const OTHER: AppGroup = { id: 'other', name: 'Other' };

export const GAME_GROUPS: AppGroup[] = [
  { id: 'board', name: 'Board and cards' },
  { id: 'puzzle', name: 'Puzzles' },
  { id: 'arcade', name: 'Arcade' },
  { id: 'action', name: 'Action and strategy' },
  { id: 'create', name: 'Create and learn' },
];

export const GAME_GROUP: Record<string, string> = {
  chess: 'board', checkers: 'board', reversi: 'board', solitaire: 'board', preferans: 'board',
  fashion: 'create', doubles: 'puzzle', mines: 'puzzle', sudoku: 'puzzle', hanoi: 'puzzle', fives: 'puzzle', crates: 'puzzle', penguins: 'puzzle', blocks: 'puzzle', pit: 'puzzle',
  bricks: 'arcade', maze: 'arcade', python: 'arcade', coconuts: 'arcade', claim: 'arcade', skyguard: 'arcade', rooftops: 'arcade', bomber: 'arcade', volley: 'arcade', trains: 'arcade',
  salvo: 'action', buggies: 'action', rotors: 'action', ahoy: 'action', cellars: 'action', kingdoms: 'action', empires: 'action', homeguard: 'action',
  builder: 'create', pizza: 'create',
};

/**
 * The folders of the tools. In the messenger each is a folder of its own on the first screen of Apps, beside Games;
 * on the public pages each is a group of the tools list and a folder of the Apps page. What fits nowhere else, and
 * what is not named in TOOL_GROUP, is in the last one, "Tools".
 */
export const TOOL_GROUPS: AppGroup[] = [
  { id: 'productivity', name: 'Productivity' },
  { id: 'office', name: 'Office' },
  { id: 'ai', name: 'AI' },
  { id: 'development', name: 'Development' },
  { id: 'life', name: 'Life' },
  { id: 'media', name: 'Media' },
  { id: 'music', name: 'Music' },
  { id: 'business', name: 'Business' },
  { id: 'vr', name: 'VR' },
];
export const TOOLS_REST: AppGroup = { id: 'tools', name: 'Tools' };
/**
 * The folder of the admin: every tool that only the admin has (their cards are in ui/Tools.tsx). It is a folder in the
 * messenger alone and for the admin alone: it is no group of the public pages and no house of the village, so it is not
 * in TOOL_GROUPS, and toolGroups() leaves its tools out. A NEW TOOL FOR THE ADMIN: its id here.
 */
export const ADMIN_FOLDER: AppGroup = { id: 'admin', name: 'Admin' };
export const ADMIN_TOOLS: readonly string[] = ['server', 'analytics', 'moderation'];

export const TOOL_GROUP: Record<string, string> = {
  docs: 'office', sheet: 'office', slides: 'office', mail: 'office',
  pdfs: 'productivity', pdf: 'productivity', calendar: 'productivity', tasks: 'productivity', contacts: 'productivity', disk: 'productivity', fm: 'productivity',
  multiai: 'ai', cars: 'ai',
  projects: 'development', pc: 'development', code: 'development', git: 'development', ssh: 'development', db: 'development', tester: 'development', monitor: 'development', vpn: 'development', boomedit: 'development',
  weather: 'life', money: 'life', astro: 'life', food: 'life', ebook: 'life',
  photoedit: 'media', photo: 'media', videoedit: 'media', stickers: 'media', convert: 'media',
  synth: 'music', tuner: 'music', dj: 'music',
  business: 'business', market: 'business', termin: 'business',
  vr: 'vr', vrchat: 'vr',
};

/** The groups that hold something of `ids`, in their order, each with its ids in the order given; the rest last. */
export function grouped<T extends string>(groups: AppGroup[], of: Record<string, string>, ids: readonly T[], rest: AppGroup = OTHER): (AppGroup & { ids: T[] })[] {
  const known = new Set(groups.map((g) => g.id));
  const where = (id: string) => (known.has(of[id]) ? of[id] : rest.id);
  return [...groups, rest].map((g) => ({ ...g, ids: ids.filter((id) => where(id) === g.id) })).filter((g) => g.ids.length > 0);
}
export const gameGroups = <T extends string>(ids: readonly T[]) => grouped(GAME_GROUPS, GAME_GROUP, ids);
export const toolGroups = <T extends string>(ids: readonly T[]) => grouped(TOOL_GROUPS, TOOL_GROUP, ids.filter((id) => !ADMIN_TOOLS.includes(id)), TOOLS_REST);
/** The subfolder of Games an address opens for this game. */
export const gameGroupOf = (id: string): string => gameGroups([id])[0].id;
/** The folder of Apps that holds this tool. */
export const toolFolderOf = (id: string): string => (ADMIN_TOOLS.includes(id) ? ADMIN_FOLDER.id : toolGroups([id])[0].id);
/** Letters and digits only, in small letters: "shareit" finds Share-IT and "photo edit" finds PhotoEdit. */
const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Whether there is something to look for in what was typed into the search of Apps. */
export const canFind = (q: string): boolean => plain(q) !== '';
/** Whether the name of a game or a tool holds what was typed. */
export const nameFound = (name: string, q: string): boolean => plain(name).includes(plain(q));
/** The name over an open folder of Apps ('games' or a folder of tools), or over the subfolder of Games open in it. */
export const folderName = (folder: string, sub: string | null): string => folder === 'games'
  ? (sub === ALL ? 'All games' : sub ? [...GAME_GROUPS, OTHER].find((g) => g.id === sub)?.name ?? 'Games' : 'Games')
  : folder === FAVORITES_FOLDER ? 'Favorites' : [...TOOL_GROUPS, ADMIN_FOLDER, TOOLS_REST].find((g) => g.id === folder)?.name ?? TOOLS_REST.name;
