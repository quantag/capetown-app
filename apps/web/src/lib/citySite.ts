// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Words and lists of the village of apps (first built as a city, so the address stays /city/ and the code says
 * "city"): a village in 3D where every folder of Apps is a house and every game
 * and tool has a door. Used by the city itself (ui/City.tsx), by the home page of the information site
 * (info/pages.ts) and by the build (vite.config.ts), which writes the page's words and a plain list of all doors for
 * search engines and for browsers that cannot draw 3D. Plain data only: this file is loaded by Node too.
 *
 * WHICH BUILDINGS STAND THERE is decided here and nowhere else: `cityLists` gives the first-level folders of Apps
 * with their apps, from the public lists and lib/appGroups.ts. A new game or tool is in the city as soon as it is in
 * its public list, and a new folder of tools as soon as lib/appGroups.ts names it.
 */
import { INFO_URL } from './site';
import { SITE_GAMES, gamePath } from './gamesSite';
import { SITE_TOOLS, toolPath } from './toolsSite';
import { toolGroups } from './appGroups';

export const CITY_PATH = '/city/';
export const cityUrl = () => `${INFO_URL}${CITY_PATH}`;
/** The button on the home page: the person's word. */
export const CITY_ENTER = 'Enter';
export const CITY_NAME = 'GateCape Village';
export const CITY_SEO_TITLE = 'GateCape Village: walk to every game and tool in 3D';
export const CITY_LEAD = 'A village in 3D, in your browser. Every folder of apps is a house, and every game and tool has a door of its own: walk up to it and open it.';
export const CITY_HOW = 'Walk with W A S D, where A and D step to the side, and drag with the mouse to look around; the arrow keys walk and turn. On a phone use the stick under your thumb. A click or a tap on a door walks you there. The gate in the middle of the square leads to the messenger.';
/** The same for somebody who has just arrived, by the device in their hands. */
export const CITY_HOW_KEYS = 'Walk with W A S D and drag with the mouse to look around, or walk and turn with the arrow keys. Click a door to walk there.';
export const CITY_HOW_HAND = 'Push the stick to walk, drag to look around. Tap a door to walk there.';
/** On the notice board on the square (ui/city/village.ts) and its scroll (ui/city/InfoScroll.tsx). Every line must be true and match Help and Privacy. */
export const CITY_INFO_TITLE = 'Not only games';
export const CITY_INFO: [head: string, text: string][] = [
  ['Serious apps', 'A messenger, calls, mail, a calendar, documents, spreadsheets, a disk, a password vault and tools for developers. Free, with no ads.'],
  ['Safe', 'Chats, calls and your Disk are end-to-end encrypted: our server has no key to them. Passwords lie in the Vault, sealed on your devices.'],
  ['Not end-to-end encrypted', 'For example what you publish, ordinary mail, questions to an AI, the Linux PC and where you walk in this village. Privacy has the whole list.'],
];
/** In Places: that there is a portal, and nothing of where. */
export const PORTAL_HINT = 'And somewhere in the village two portals are hidden, to two other planets. Nobody will tell you where.';
/** Under it: what one can drive (lib/city/ride.ts). */
export const RIDES_HINT = 'Two cars and three electric scooters stand along the streets. Come near one and drive off.';
export const CITY_KEYWORDS = ['3D village of apps', 'browser games in a 3D village', 'WebGL village', 'free browser games', 'free online tools'];

export interface CityListApp { id: string; name: string; kind: 'game' | 'tool'; path: string; /** A site of its own. */ out?: boolean }
export interface CityList { id: string; name: string; apps: CityListApp[] }

/** The folders of Apps as the public pages show them (lib/appGroups.ts): Games, then one for each kind of tool, each with what is in it. */
export const cityLists = (): CityList[] => {
  const tool = (id: string): CityListApp => { const t = SITE_TOOLS.find((x) => x.id === id)!; return { id, name: t.name, kind: 'tool', path: t.href ?? toolPath(id), ...(t.href ? { out: true } : {}) }; };
  return [
    { id: 'games', name: 'Games', apps: SITE_GAMES.map((g) => ({ id: g.id, name: g.name, kind: 'game', path: gamePath(g.id) })) },
    ...toolGroups(SITE_TOOLS.map((t) => t.id)).map((f) => ({ id: f.id, name: f.name, apps: f.ids.map(tool) })),
  ];
};
