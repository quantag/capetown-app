// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Words of the public games pages: /games/ (the list) and /games/<id>/ (one game), open to everyone with no
 * account. Two places use them, like lib/site.ts: the pages themselves (ui/GamesSite.tsx) and the build
 * (vite.config.ts), which writes a real HTML file per address with these words in it, so that search engines and
 * link previews read them without running anything. Plain data only: this file is loaded by Node too.
 *
 * When a new game ships: add it here (and to GameId in ui/GameKit.tsx, and to the loaders in ui/GamesSite.tsx).
 * The build then makes its page and puts it into sitemap.xml.
 */
import { SITE_URL } from './site';

export type SiteGameId = 'chess' | 'checkers' | 'reversi' | 'doubles' | 'mines' | 'bricks' | 'sudoku' | 'maze' | 'blocks' | 'claim' | 'skyguard' | 'fives' | 'solitaire' | 'python' | 'rooftops' | 'cellars' | 'crates' | 'salvo' | 'buggies' | 'rotors';
export interface SiteGame {
  id: SiteGameId;
  name: string;
  /** What kind of game it is, a few words, for the title of its page: "Mines: <kind>". */
  kind: string;
  /** One or two sentences: the card in the list, and the page's description. */
  lead: string;
  /** How it is played. */
  how: string;
  /** Two people at one device (the board games); the others are for one player. */
  two?: boolean;
}

export const GAMES_PATH = '/games/';
export const gamePath = (id: string) => `${GAMES_PATH}${id}/`;
export const gameUrl = (id?: string) => `${SITE_URL}${id ? gamePath(id) : GAMES_PATH}`;
export const gameShot = (id: string) => `/shots/${id}.png`;

export const SITE_GAMES: SiteGame[] = [
  { id: 'chess', name: 'Chess', two: true, kind: 'chess for two at one device', lead: 'Chess for two people at one device, with all the rules: castling, en passant, promotion, check, mate and the draws.', how: 'White moves first. Tap a piece, then the square it goes to: the board marks every square the piece can reach and shows the last move. You can take a move back or start again at any time.' },
  { id: 'checkers', name: 'Checkers', two: true, kind: 'checkers for two at one device', lead: 'Checkers for two people at one device: a capture must be made, and kings move any distance along a diagonal.', how: 'White moves first. Tap a man, then where it goes; in a row of captures tap each square it lands on. A man that reaches the far row becomes a king. Who cannot move loses.' },
  { id: 'reversi', name: 'Reversi', two: true, kind: 'the disc-turning board game for two', lead: 'The disc-turning board game for two people at one device: catch the other colour between your discs and they turn yours.', how: 'Dark moves first. Tap a marked square to put a disc down. Who has no move is skipped, and when nobody can move, the colour with more discs wins.' },
  { id: 'doubles', name: 'Doubles', kind: 'a tile game with numbers', lead: 'A tile game for one player: slide the tiles, join equal ones and work your way up to 2048.', how: 'Swipe, or press an arrow key: every tile slides that way, and two equal tiles that meet become one of twice the value. Each move brings a new tile. The game ends when nothing can move.' },
  { id: 'mines', name: 'Mines', kind: 'a mine-clearing game', lead: 'A mine-clearing game for one player, with three field sizes and your best times.', how: 'A number says how many mines touch that cell. Open every cell that has no mine and put flags on the ones that do. Tap a number with all its flags set to open the cells around it.' },
  { id: 'bricks', name: 'Bricks', kind: 'a ball-and-bar brick game', lead: 'A ball-and-bar game for one player: keep the ball in play and clear the wall of bricks, level after level.', how: 'Move the bar and send the ball back up into the bricks. Some bricks need more than one hit, and some drop a bonus: catch it with the bar. A ball that gets past the bar costs a life.' },
  { id: 'sudoku', name: 'Sudoku', kind: 'the number puzzle', lead: 'The number puzzle for one player, in three levels, with notes, hints and your best times.', how: 'Fill the grid so that every row, every column and every box of nine holds each digit from 1 to 9 once. Every puzzle is made on your device and has exactly one solution. A time with hints is not kept as a best time.' },
  { id: 'maze', name: 'Maze', kind: 'a maze chase game', lead: 'A maze chase game for one player: pick up every dot and keep away from the chasers.', how: 'Swipe or press an arrow key to steer. A star freezes the chasers for a few seconds. Pick up all the dots to reach the next level; a chaser that catches you costs a life.' },
  { id: 'blocks', name: 'Blocks', kind: 'a falling-pieces game', lead: 'A falling-pieces game for one player: turn the pieces, fill the rows, and keep up as they fall faster.', how: 'Arrow keys move and turn the piece, Space lets it fall; on a phone tap to turn, drag to move and swipe down to let it fall. A full row disappears and brings points.' },
  { id: 'claim', name: 'Claim', kind: 'a land capture game', lead: 'A land capture game for one player: cut off the water piece by piece while the balls fly around.', how: 'Swipe or press an arrow key to walk out over the water and draw a line; back on land, the part with no ball in it becomes yours. A ball that hits the line before it is finished costs a life. Claim 75% of the water to finish a level.' },
  { id: 'skyguard', name: 'Sky Guard', kind: 'a sky defence game', lead: 'A sky defence game for one player: turn the gun and stop the jumpers the planes let down on parachutes, wave after wave.', how: 'Aim the gun and fire at the planes and the jumpers under their parachutes before they land and walk to your gun. Ten hits fill the Pulse, which clears the ground once.' },
  { id: 'fives', name: 'Fives', kind: 'a bead puzzle', lead: 'A bead puzzle for one player: move the beads and line up five of one colour before the board fills.', how: 'Tap a bead, then a free cell it can reach. Five or more of one colour in a line disappear, and such a move is free. After any other move three new beads land where the small dots show.' },
  { id: 'solitaire', name: 'Solitaire', kind: 'the classic card patience (Klondike)', lead: 'The classic card patience for one player, Klondike: turn one card or three, tap or drag.', how: 'Tap a card and it goes where it can, or drag it. Build the columns downwards in alternating colours, and the four home piles upwards by suit from the ace. Only a king may start an empty column. Not every deal can be solved.' },
  { id: 'python', name: 'Python', kind: 'the snake game', lead: 'The snake game for one player: eat apples, grow longer and faster, and keep clear of the stones and your own tail.', how: 'Swipe or press an arrow key to steer. An apple is 10 points and makes the python longer and faster, a golden berry brings more. Every eighth apple brings a stone. The field has no wall: out on one side, back in on the other.' },
  { id: 'rooftops', name: 'Rooftops', kind: 'a run-and-jump game', lead: 'A run-and-jump game for one player: cross the roofs of a town, over gaps, spikes and loose planks, to the door at the end of each level.', how: 'Arrow keys or A and D run, Space jumps: the longer you hold, the higher. On a phone you play by touch. Coins, switched-off sweepers and a fast run bring points.' },
  { id: 'cellars', name: 'Cellars', kind: 'a small first-person game', lead: 'A small first-person game for one player: walk the cellars, find the key, pop the slimes with sparks and reach the way down.', how: 'W and S or the arrow keys walk, A and D step sideways, the mouse turns, Space or a click sends a spark. On a phone you play by touch. Popped slimes, gems and a fast way through bring points.' },
  { id: 'crates', name: 'Crates', kind: 'a pushing puzzle with a pirate and his gold', lead: 'A pushing puzzle for one player: a cartoon pirate pushes his chests of gold onto the red crosses of the map, level after level.', how: 'Swipe or press an arrow key to walk; the chest in front of the pirate is pushed along. A chest can only be pushed, never pulled, and only one at a time, so mind the corners. Every step can be taken back. Tap a place to walk there.' },
  { id: 'salvo', name: 'Salvo', kind: 'a turn-based artillery battle', lead: 'A turn-based artillery battle: two teams of goofy oddballs on a hill above the water, rockets and bombs that bite into the ground, and the wind. Against the computer, or two players at one device.', how: 'On your turn walk a little, then drag back on the field like a slingshot, the further the stronger, and let go to fire. The rocket bends with the wind, the bomb bounces and bursts after three seconds, and each team has two crushers. Who falls into the water is out; the team that still has somebody standing wins.' },
  { id: 'buggies', name: 'Buggies', kind: 'a toy car race', lead: 'A toy car race: four funny little cars with eyes on stalks, three laps, and plenty of shoving. You drive yours like a radio-controlled car, against three cars of the computer.', how: 'Left and right turn the car as the car itself sees them; hold the gas, and brake before a tight bend. On a computer use the arrow keys or W A S D, on a phone the buttons under the field. You may push the others off their line. The tyres round the track keep everybody in, and the rough edge beside the road is slow. Three laps, three tracks.' },
  { id: 'rotors', name: 'Rotors', kind: 'a helicopter game', lead: 'A helicopter game in 3D for one player: fly a small helicopter over five islands, knock out the radar dishes and fuel stores of the tin army, dodge its guns and land on your pad again.', how: 'W and S or the arrow keys fly forward and back, A and D turn, Q and E slide sideways, R and F go up and down, Space is the gun, Enter or X a rocket. On a phone you fly with a stick and four buttons. The weapons aim by themselves at what stands in the yellow corners in front of you. A gun that cannot see you does not shoot, so keep a hill in between. Standing low on your pad mends the armour and loads rockets.' },
];
export const siteGame = (id: string | null | undefined): SiteGame | undefined => SITE_GAMES.find((g) => g.id === id);

export const GAMES_HEAD = 'Free games, right in your browser';
export const GAMES_LEAD = `${SITE_GAMES.length === 20 ? 'Twenty' : SITE_GAMES.length} games from the CapeTown messenger, open to everyone. No account, nothing to install, no ads. Your games and best scores stay on your device; nothing is sent anywhere.`;
export const GAMES_ONE_TITLE = 'For one player';
export const GAMES_TWO_TITLE = 'For two, at one device';
export const GAMES_SEO_TITLE = 'Free browser games, no account and no ads | CapeTown';
export const GAMES_SEO_DESCRIPTION = 'Play chess, checkers, Reversi, Sudoku, Solitaire, Mines, the snake game and more, free in your browser. No account, nothing to install, no ads. On a phone or a computer.';
export const GAMES_KEYWORDS = ['free browser games', 'games without account', 'games without ads', 'online games no download', 'chess for two', 'checkers online', 'Reversi online', 'Sudoku online', 'Solitaire online', 'Klondike', 'snake game', 'mine-clearing game', 'pushing puzzle', 'pirate game', 'CapeTown games'];
/** What is said next to every game about where it is kept. */
export const GAMES_PRIVATE = 'Free, with no account and no ads. The game and your best results are kept on your device; nothing is sent anywhere.';
// The way from the games to the messenger. Only what is live belongs here (see the wording rules of lib/site.ts).
export const GAMES_MORE_TITLE = 'Play them with your friends';
export const GAMES_MORE_TEXT = 'These games come from CapeTown, an end-to-end encrypted messenger. With a free account you play chess, checkers and Reversi with a friend inside your chat, and you challenge a whole chat to any other game: everyone plays the very same game, and a card in the chat ranks the results.';
export const GAMES_MORE_BUTTON = 'Get CapeTown, free';
export const CHALLENGE_TITLE = 'Challenge your friends';
export const CHALLENGE_TEXT = 'A challenge is played in a CapeTown chat: a friend or a whole group plays the very same game as you, and a card in the chat ranks the results. It needs a free account, with no phone number.';

export const gameSeoTitle = (g: SiteGame) => `${g.name}: ${g.kind}, free in your browser | CapeTown`;
export const gameSeoDescription = (g: SiteGame) => `Play ${g.name} free in your browser. ${g.lead} No account, nothing to install, no ads.`;

// The public halls of fame: /games/fame/ names the champion of every game, /games/fame/<id>/ is one game's table.
export const FAME_PATH = `${GAMES_PATH}fame/`;
export const famePath = (id?: string) => (id ? `${FAME_PATH}${id}/` : FAME_PATH);
export const fameUrl = (id?: string) => `${SITE_URL}${famePath(id)}`;
export const FAME_HEAD = 'Halls of fame';
export const FAME_LEAD = 'Who is the champion of each game: the ten best results among the players of the CapeTown messenger who chose to be listed. Anyone can look, with no account.';
export const FAME_HOW = 'To get into a table, play in the CapeTown messenger with a free account: a game that ends among the first ten is offered a row. Every player picks the name shown here. Each player\'s own app reports its results; they are not checked.';
export const FAME_SEO_TITLE = 'Halls of fame: the champions of every game | CapeTown';
export const FAME_SEO_DESCRIPTION = 'The best results of chess, checkers, Reversi, Sudoku, Solitaire, Mines and the other CapeTown games. See who the champion is, with no account.';
export const fameSeoTitle = (g: SiteGame) => `${g.name} hall of fame: the ten best results | CapeTown`;
export const fameSeoDescription = (g: SiteGame) => `The ten best results of ${g.name} among the players of CapeTown. See who the champion is, with no account, and play ${g.name} free in your browser.`;
