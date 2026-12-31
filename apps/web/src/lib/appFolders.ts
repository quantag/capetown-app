// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { INFO_URL } from './site';
import { gameGroups, toolGroups, TOOLS_REST } from './appGroups';
import { folderAt, type AppKind } from './addresses';
import { SITE_GAMES, type SiteGame } from './gamesSite';
import { SITE_TOOLS, type SiteTool } from './toolsSite';

/**
 * The pages of the folders of Apps on the information site: /apps/music/, /apps/games/puzzles/ (addresses in
 * lib/addresses.ts). Which app lies where comes from lib/appGroups.ts; a new folder gets its words here (without them it
 * stands there with its name). The folder for what fits nowhere else has no page: that is the list of all tools.
 */
const WORDS: Record<AppKind, Record<string, { head: string; lead: string }>> = {
  game: {
    board: { head: 'Board and card games', lead: 'Chess, checkers, Reversi and cards in your browser: for two at one device, or alone with a pack of cards.' },
    puzzle: { head: 'Puzzle games', lead: 'Sudoku, mines, falling blocks and other games for a clear head. Free, in your browser, on a phone or a computer.' },
    arcade: { head: 'Arcade games', lead: 'Quick games for a short break: catch, dodge, jump and break bricks. Free, in your browser.' },
    action: { head: 'Action and strategy games', lead: 'Pirate ships, toy cars, a helicopter, castles and whole empires, in your browser with nothing to install.' },
    create: { head: 'Games to create and learn', lead: 'Build an island out of cubes, or learn the road signs while you deliver pizza. Free, in your browser.' },
  },
  tool: {
    productivity: { head: 'Productivity tools', lead: 'PDFs, a calendar, tasks, contacts and a drive that work together, in your browser.' },
    office: { head: 'Office tools', lead: 'Documents, spreadsheets, presentations and mail in your browser. They open and save the files you know, and your devices share them, encrypted.' },
    ai: { head: 'AI tools', lead: 'Several AIs in one chat, with your own keys. And a library of 10,600 car models that names the car in a photo, on your device.' },
    development: { head: 'Developer tools', lead: 'Projects with their servers and databases sorted by dev and prod, a code editor, Git, an SSH client, a PostgreSQL client, tests for web services, a watch over your servers and a map editor for the game Boom, in the browser.' },
    life: { head: 'Tools for everyday life', lead: 'The weather, the sky at night, what you eat, your bank cards and your books, in your browser and with no ads.' },
    media: { head: 'Photo and media tools', lead: 'Improve a photo, make a 3D picture of it, cut a video with transitions, effects and text, or turn pictures, videos and sound into another format. On your device, with no upload.' },
    music: { head: 'Music tools', lead: 'A small synthesizer, a tuner for your instrument and two decks to mix your music, in your browser.' },
    business: { head: 'Business tools', lead: 'Sell, buy and give away: listings with a link that anybody can open. Without fees.' },
    vr: { head: 'Virtual reality', lead: 'Meet the people of a chat in a room in three dimensions, with a VR headset or without one.' },
  },
};
export interface AppFolder { kind: AppKind; id: string; name: string; head: string; lead: string; title: string; path: string; url: string; games: SiteGame[]; tools: SiteTool[] }
export const APP_FOLDERS: AppFolder[] = [
  ...gameGroups(SITE_GAMES.map((g) => g.id as string)).map((g) => ({ g, kind: 'game' as const })),
  ...toolGroups(SITE_TOOLS.map((t) => t.id)).filter((g) => g.id !== TOOLS_REST.id).map((g) => ({ g, kind: 'tool' as const })),
].map(({ g, kind }) => {
  const w = WORDS[kind][g.id] ?? { head: g.name, lead: `${g.name}: ${kind === 'game' ? 'games' : 'tools'} in your browser, free and with no ads.` }, path = folderAt(kind, g.id);
  return {
    kind, id: g.id, name: g.name, ...w, title: `${w.head}, free in your browser | GateCape`, path, url: INFO_URL + path,
    games: kind === 'game' ? g.ids.map((id) => SITE_GAMES.find((x) => x.id === id)!) : [], tools: kind === 'tool' ? g.ids.map((id) => SITE_TOOLS.find((x) => x.id === id)!) : [],
  };
});
export const appFolder = (kind: AppKind, id: string | undefined): AppFolder | undefined => APP_FOLDERS.find((f) => f.kind === kind && f.id === id);
