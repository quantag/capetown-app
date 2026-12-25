// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Words of the public home page, kept apart from the page itself because two places use them: the page
 * (ui/Landing.tsx) and the build (vite.config.ts), which writes the same words into index.html so that search
 * engines and link previews read them without running the app. Plain data only: this file is loaded by Node too.
 */
export type IconKey = 'chats' | 'video' | 'mic' | 'photo' | 'once' | 'clock' | 'devices' | 'bell' | 'smile';

export const SITE_URL = 'https://capetown-app.site';
/** The information site (info/, built by vite.info.config.ts): home page, help, how the encryption works, public games. */
export const INFO_URL = 'https://getcapetown.com';
/** The messenger's own address: opens in the chats, has no home page (lib/place.ts). public/boot.js has it too. */
export const NEW_APP_URL = 'https://getcapetown.app';
/** Where the information site sends people: the messenger, and its address in the install steps. */
export const APP_URL = NEW_APP_URL;
export const APP_OPEN_URL = `${APP_URL}/`;

/**
 * Address of the public source code. If it is emptied, nothing says "open source" any more: not the page, not
 * Settings, and not the title, description, keywords and structured data in index.html, which the build writes
 * from this file. So empty it should the public copy ever go away.
 */
export const SOURCE_URL: string = 'https://github.com/quantag/capetown-app';
export const LICENSE = 'Apache 2.0';
/**
 * Where "Found a bug? Tell us" leads: the Discussions of the public repository. If it is emptied, the line
 * opens Help with Contact support instead, so the page never shows a dead link.
 */
/** CapeTown for Windows (apps/windows): the file the Windows build keeps in the open repository's releases. Empty hides it
 * everywhere, and with it the talk of two ways on Windows. Empty since 2026-12-25, while the program is on hold; to bring it back:
 * https://github.com/quantag/capetown-app/releases/download/windows/CapeTown-Windows.zip */
export const WINDOWS_APP_URL: string = '';
export const WINDOWS_APP_BUTTON = 'Download for Windows';

export const DISCUSSIONS_URL: string = 'https://github.com/quantag/capetown-app/discussions';

// Only what is live in the app belongs in these lists.
export const FEATURES: { icon: IconKey; title: string; text: string; install?: boolean }[] = [
  { icon: 'chats', title: 'Chats, groups and channels', text: 'Replies, reactions, pinned messages, edit and delete, search and Saved Messages. Channels where only you and your admins post, private or open to everyone.' },
  { icon: 'video', title: 'Voice and video calls', text: 'One to one or a whole group, with screen sharing. Add people while you talk, ring as Urgent, Normal or Quiet, or schedule a call and get a reminder.' },
  { icon: 'mic', title: 'Voice and video messages', text: 'Hold one button to record your voice or a round video. Tap to switch between them.' },
  { icon: 'photo', title: 'Photos, files, places', text: 'Drop, paste or pick files. Share a location or a contact card.' },
  { icon: 'once', title: 'Messages on your terms', text: 'Schedule a message for later, set a timer so a chat clears itself, or send a photo or a text to be seen only once.' },
  { icon: 'clock', title: 'Stories', text: 'Share a moment for a day with the people you chat with, and see who viewed it.' },
  { icon: 'devices', title: 'All your devices', text: 'Phone, tablet, computer. Approve a new device from one you already use and your history comes along, encrypted.' },
  { icon: 'bell', title: 'Installs like an app', text: 'Add it to your home screen or desktop straight from the browser. Notifications, unread count, and an outbox for when you are offline.', install: true },
  { icon: 'smile', title: 'Yours to style', text: 'Skins from a calm sea to a green terminal, Night Mode, chat backgrounds, the full emoji set with animations, several accounts side by side.' },
];
export const SECURITY: { title: string; text: string }[] = [
  { title: 'End-to-end encrypted, always', text: 'Every chat, group, file, story and call. There is no unencrypted mode to forget to turn off. Keys are made on your devices and stay there.' },
  { title: 'A published standard, not a secret recipe', text: 'CapeTown uses Messaging Layer Security (MLS, RFC 9420), the open standard for encrypted group messaging from the Internet Engineering Task Force.' },
  { title: 'A server that cannot read', text: 'Our server passes sealed messages along and cannot read your messages, files or calls. Notifications carry no names and no text.' },
  { title: 'Calls keyed by your chat', text: 'Call audio and video are encrypted with a key from the chat itself. The call server forwards frames it cannot decode, and both sides can compare a short call code.' },
  { title: 'Check who you talk to', text: 'Compare a safety number or scan a QR code to be sure of a contact. CapeTown warns you if their keys ever change.' },
  { title: 'Your account stays yours', text: 'Add a passkey as a second step, lock the app with a passcode, see and remove your devices, and delete your account whenever you like.' },
  { title: 'Private until you say otherwise', text: "No phone number. Your email is never shown to other people. Other users don't see a private profile in Browse and can find it by its exact email." },
  // Built and tested, but switched off (PQ_MODE in lib/pq.ts). Say "ready", never that chats are protected this way today.
  { title: 'Post-quantum encryption (PQC)', text: 'CapeTown is a PQC enabled messenger. Hybrid post-quantum encryption (ML-KEM-768 together with X25519) is built in. It is optional and off by default: turn it on in Settings, under Privacy and Security. A chat and the calls in it use it once everyone in the chat has turned it on.' },
];


export const OPEN = SOURCE_URL !== '';
export const MOTTO = 'Made by AI for Humans';
export const HEADLINE = OPEN ? 'The open source alternative to Telegram and WhatsApp' : 'A private alternative to Telegram and WhatsApp';
export const LEAD = 'Chats, calls, stories and files, end-to-end encrypted from the first message. CapeTown runs in the browser on any phone or computer, with nothing to download.';
/**
 * The top of the information site, getcapetown.com. The slogan is the owner's choice of words; it stands alone, with
 * no rating or audit claimed and no other messenger measured against it. The lines under it must stay checkable.
 */
export const SLOGAN = 'Most secure messenger';
export const INFO_TITLE = `CapeTown: most secure messenger${OPEN ? ', open source' : ''}, no back door`;
/** At most about 160 characters: search engines cut the rest. */
export const INFO_DESCRIPTION = `${OPEN ? 'Open source, end-to-end' : 'End-to-end'} encrypted messenger with no back door: private chats, groups, video calls and free games. No phone number, no ads. PQC enabled (optional).`;
export const FEATURES_TITLE = 'The best of Telegram, WhatsApp and Snapchat';
export const FEATURES_SUB = 'The features you like in each of them, in one private messenger, built so that only you and the people you talk to can see them.';
export const SECURITY_TITLE = 'Secure by design';
export const SECURITY_SUB = 'No software can honestly promise perfect security. What we can do is tell you exactly how CapeTown protects you.';

/**
 * For people who search for a replacement. Each line says what CapeTown does; none claims anything about the
 * other services, and their names are used only to say what a reader is comparing with.
 */
export const WHY_TITLE = 'Looking for a Telegram or WhatsApp alternative?';
export const WHY: { title: string; text: string }[] = [
  {
    title: OPEN ? 'An open source Telegram alternative' : 'A private Telegram alternative',
    text: `Channels, groups, reactions and emoji, every device in sync. In CapeTown all of it is end-to-end encrypted by default, group chats included.${OPEN ? ' The code of the app and of the server is open.' : ''}`,
  },
  {
    title: 'A WhatsApp alternative without a phone number',
    text: 'Chats, groups, voice and video calls, end-to-end encrypted the way you expect. CapeTown asks for no phone number and does not read your address book.',
  },
  {
    title: 'A Snapchat alternative for private moments',
    text: 'Stories that last a day, photos and texts to view once, and chats that clear themselves on a timer. No ads.',
  },
];

export const SEO_TITLE = OPEN ? 'CapeTown: open source alternative to Telegram and WhatsApp' : 'CapeTown: private alternative to Telegram and WhatsApp';
export const SEO_DESCRIPTION = `CapeTown is ${OPEN ? 'an open source' : 'a private'} messenger: a Telegram alternative and WhatsApp alternative with end-to-end encrypted chats, groups, channels, voice and video calls. No phone number, runs in the browser on any device. PQC enabled: optional post-quantum encryption.`;
export const SEO_KEYWORDS = [
  ...(OPEN ? ['open source messenger', 'open source Telegram alternative', 'open source WhatsApp alternative'] : []),
  'Telegram alternative', 'WhatsApp alternative', 'Snapchat alternative', 'private messenger', 'secure messenger',
  'end-to-end encrypted messenger', 'encrypted group chat', 'encrypted video calls', 'messenger without phone number',
  'web messenger', 'MLS messenger', 'PQC enabled messenger', 'PQC messenger', 'post-quantum messenger', 'post-quantum encryption', 'post-quantum cryptography', 'ML-KEM', 'CapeTown',
];
export const MADE_TITLE = 'Written by AI, for humans';
export const MADE_TEXT = 'CapeTown is designed, written and tested by AI. People decide what gets built, and every release has to pass a full set of automated tests in real browsers before it reaches you.';
export const COPYRIGHT = '© 2026 CapeTown';
// The person's slogan (a play on open source). A slogan for this block only, not a promise for the security part.
export const OPEN_TITLE = "An opened window cannot be broken";
export const OPEN_TEXT = `Don't take our word for it. The whole messenger is open under the ${LICENSE} license: the app, the server and the encryption layer. Read it, check it, or run your own. Feel free to explore.`;

// Games on the home page. The pictures are screenshots of the app itself, taken from a test run with made-up
// accounts (boards only, no names). When a new game ships, add its screenshot to public/shots and a line here.
export const GAMES_TITLE = 'Games, right inside your chats';
export const GAMES_SUB = 'CapeTown has its own built-in games in the Apps tab. Nothing to install, no ads, no accounts elsewhere. Challenge a chat, and everyone there plays the very same game while a card in the chat ranks the results.';
// The games are also open to everyone at /games/ with no account (lib/gamesSite.ts); the home page links there.
export const GAMES_PLAY = 'Play now, no account needed';
export const GAMES_PLAY_URL = '/games/';
/** The address of one game's public page, from its picture's name: '/shots/mines.png' is '/games/mines/'. */
export const gamePlayUrl = (img: string) => `${GAMES_PLAY_URL}${img.replace(/^.*\/|\.png$/g, '')}/`;
export const GAMES: { img: string; title: string; text: string; alt: string }[] = [
  { img: '/shots/chess.png', title: 'Chess', text: 'Play a friend inside your chat. Every move is an end-to-end encrypted message, checked against the rules on both devices.', alt: 'Screenshot of a chess game in CapeTown' },
  { img: '/shots/checkers.png', title: 'Checkers', text: 'The classic board game for two, in the same chat where you talk. Offer a draw, or come back to the game later.', alt: 'Screenshot of a checkers game in CapeTown' },
  { img: '/shots/reversi.png', title: 'Reversi', text: 'The disc-turning board game for two, inside your chat: catch the other colour between your discs. Who has more at the end wins.', alt: 'Screenshot of a Reversi game in CapeTown' },
  { img: '/shots/mines.png', title: 'Mines', text: 'A mine-clearing game for one player, with three field sizes and your best times. It stays on your device too.', alt: 'Screenshot of the Mines game in CapeTown' },
  { img: '/shots/bricks.png', title: 'Bricks', text: 'A ball-and-bar game for one player: clear the bricks level after level. Played on your device.', alt: 'Screenshot of the Bricks game in CapeTown' },
  { img: '/shots/sudoku.png', title: 'Sudoku', text: 'The number puzzle for one player, in three levels. Your game and best times are kept on your device.', alt: 'Screenshot of a Sudoku puzzle in CapeTown' },
  { img: '/shots/maze.png', title: 'Maze', text: 'A maze chase game for one player: pick up every dot and keep away from the chasers. Played on your device.', alt: 'Screenshot of the Maze game in CapeTown' },
  { img: '/shots/blocks.png', title: 'Blocks', text: 'A falling-pieces game for one player: turn the pieces, fill the rows, and keep up as they fall faster. It works with no connection too.', alt: 'Screenshot of the Blocks game in CapeTown' },
  { img: '/shots/claim.png', title: 'Honix', text: 'A land capture game for one player: cut off the water piece by piece while the balls fly around. Played on your device.', alt: 'Screenshot of the Honix game in CapeTown' },
  { img: '/shots/skyguard.png', title: 'Paratrooper', text: 'A sky defence game for one player: turn the gun and stop the jumpers the planes let down on parachutes, wave after wave. Played on your device.', alt: 'Screenshot of the Paratrooper game in CapeTown' },
  { img: '/shots/fives.png', title: 'Lines', text: 'A bead puzzle for one player: move the beads and line up five of one colour before the board fills. It stays on your device.', alt: 'Screenshot of the Lines bead puzzle in CapeTown' },
  { img: '/shots/solitaire.png', title: 'Solitaire', text: 'The classic card patience for one player, Klondike: turn one card or three, tap or drag. It works with no connection too.', alt: 'Screenshot of the Solitaire card game in CapeTown' },
  { img: '/shots/python.png', title: 'Snake', text: 'The snake game for one player: eat apples, grow longer and faster, and keep clear of the stones and your own tail. Played on your device.', alt: 'Screenshot of the Snake game in CapeTown' },
  { img: '/shots/rooftops.png', title: 'Runner', text: 'A run-and-jump game for one player: cross the roofs of a town, over gaps, spikes and loose planks, to the door at the end of each level. Played on your device.', alt: 'Screenshot of the Runner game in CapeTown' },
  { img: '/shots/cellars.png', title: 'Dungeon', text: 'A small first-person game for one player: walk the dungeon, find the key, pop the slimes with sparks and reach the way down. Played on your device.', alt: 'Screenshot of the Dungeon game in CapeTown' },
  { img: '/shots/crates.png', title: 'Treasure', text: 'A pushing puzzle for one player: a cartoon pirate pushes his chests of gold onto the red crosses, level after level, and any step can be taken back. Played on your device.', alt: 'Screenshot of the Treasure puzzle in CapeTown: a pirate and chests of gold' },
  { img: '/shots/salvo.png', title: 'Artillery', text: 'A turn-based artillery battle: two teams of goofy oddballs on a hill above the water, rockets and bombs that bite into the ground, and the wind. Against the computer, or two at one device.', alt: 'Screenshot of the Artillery game in CapeTown' },
  { img: '/shots/buggies.png', title: 'Rally', text: 'A toy car race: four funny little cars, three laps and plenty of shoving. You drive yours like a radio-controlled car, against three cars of the computer.', alt: 'Screenshot of the Rally toy car race in CapeTown' },
  { img: '/shots/rotors.png', title: 'Helicopter', text: 'A helicopter game in 3D: fly over five islands, knock out the radar dishes and fuel stores of the tin army, dodge its guns and land on your pad again. Played on your device.', alt: 'Screenshot of the Helicopter game in CapeTown' },
  { img: '/shots/pit.png', title: '3D Blocks', text: 'Falling pieces in three dimensions: look down into a pit, turn the see-through pieces as they sink and fill whole layers. It works with no connection too.', alt: 'Screenshot of the 3D Blocks game in CapeTown' },
  { img: '/shots/ahoy.png', title: 'Pirates', text: 'A battle of little pirate ships in 3D: sink the others with the gun at your bow and make all four harbours yours. Played on your device.', alt: 'Screenshot of the Pirates game in CapeTown' },
  { img: '/shots/coconuts.png', title: 'Coconuts', text: 'A monkey with a basket catches what rolls down from four palms, faster and faster, from morning till night on the beach. It works with no connection too.', alt: 'Screenshot of the Coconuts game in CapeTown' },
  { img: '/shots/homeguard.png', title: 'Home Guard', text: 'You are home alone and burglars are on their way. Search the rooms, work out traps from a rope, a bucket, marbles and more, and be ready before they climb in. It works with no connection too.', alt: 'Screenshot of the Home Guard game in CapeTown' },
  { img: '/shots/hanoi.png', title: 'Hanoi', text: 'The Tower of Hanoi: three pegs, up to eight discs, and never a larger one onto a smaller one. Played on your device, against the clock, with a hint when you are stuck.', alt: 'Screenshot of the Hanoi tower puzzle in CapeTown' },
  { img: '/shots/bomber.png', title: 'Bomber', text: 'A maze with bombs in bright pixel style: break the crates, pick up what they hide, and be the last of four miners standing. Against the computer, or live with up to three friends.', alt: 'Screenshot of the Bomber game in CapeTown' },
  { img: '/shots/volley.png', title: 'Volleyball', text: 'Beach volleyball in pixel art, one against one: two round pirates, a net and a ball. Against the computer at three levels, or with a friend.', alt: 'Screenshot of the Volleyball game in CapeTown' },
  { img: '/shots/kingdoms.png', title: 'Kingdoms', text: 'A strategy game in turns: castles, armies and a hero on a pixel map that is new every time. Take the land from two kingdoms of the computer, a few days at a time. It works with no connection too.', alt: 'Screenshot of the Kingdoms strategy game in CapeTown' },
  { img: '/shots/preferans.png', title: 'Preferans', text: 'The classic card game for three with the Sochi score: bids, talon, whists, misère and all-passes, against two players of the computer who never look at your cards. It works with no connection too.', alt: 'Screenshot of the Preferans card game in CapeTown' },
  { img: '/shots/trains.png', title: 'Trains', text: 'Lay the rails between two towns before the first engines leave, then throw the switches so that the trains pass each other. More towns, more trains: how long do you last? It works with no connection too.', alt: 'Screenshot of the Trains railway game in CapeTown' },
  { img: '/shots/builder.png', title: 'Builder', text: 'An island made of cubes: dig, collect, make tools, plant a garden and build a house, before the night comes and the monsters with it. Alone, on your device.', alt: 'Screenshot of the Builder game in CapeTown' },
  { img: '/shots/pizza.png', title: 'Pizza Driver', text: 'For children: bring the pizza through a small town and learn the road signs on the way. One or two new signs at a time, no clock, no crashes, and stars for a trip without a mistake.', alt: 'Screenshot of the Pizza Driver road signs game in CapeTown' },
  { img: '/shots/doubles.png', title: 'Numbers', text: 'A tile game for one player. The game and your best score stay on your device, and it works with no connection too.', alt: 'Screenshot of the Numbers game in CapeTown' },
];
