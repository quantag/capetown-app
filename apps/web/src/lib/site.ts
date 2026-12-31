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
export const INFO_URL = 'https://gatecape.com';
/** The messenger's own address: opens in the chats, has no home page (lib/place.ts). public/boot.js has it too. */
export const NEW_APP_URL = 'https://gatecape.app';
/** Where both were from 2026-12-25 to the move to gatecape.app and gatecape.com. Browsers still hold chats there. */
export const PAST_APP_URL = 'https://getcapetown.app';
export const PAST_INFO_URL = 'https://getcapetown.com';
/** Where the information site sends people: the messenger, and its address in the install steps. */
export const APP_URL = NEW_APP_URL;
/**
 * The short address for profile links: gcape.me/<username> is sent on to the messenger's /@<username>
 * (deploy/short-domain.sh). It serves nothing, nothing is ever fetched from it, and no account or key belongs to it.
 */
export const SHORT_URL = 'https://gcape.me';
export const APP_OPEN_URL = `${APP_URL}/`;

/**
 * True in the build of the information site, which has the open pages with the games and tools, playable with no
 * account (ui/GamesSite.tsx): /games/, /tools/, and /apps/ with both. A site that also holds the messenger has only
 * /games/ and /tools/: there /apps/... opens the same thing in the person's own account (lib/place.ts).
 */
declare const __ON_INFO__: boolean | undefined;
export const ON_INFO: boolean = typeof __ON_INFO__ === 'boolean' ? __ON_INFO__ : (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ON_INFO === '1';
/** The same game or tool inside the messenger, for who has an account. '' is the Apps tab. */
export const inApp = (path: string) => `${APP_URL}/apps/${path}`;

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
/** GateCape for Windows (apps/windows): the file the Windows build keeps in the open repository's releases. Empty hides it
 * everywhere, and with it the talk of two ways on Windows. Empty since 2026-12-25, while the program is on hold; to bring it back:
 * https://github.com/quantag/capetown-app/releases/download/windows/GateCape-Windows.zip */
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
  { title: 'A published standard, not a secret recipe', text: 'GateCape uses Messaging Layer Security (MLS, RFC 9420), the open standard for encrypted group messaging from the Internet Engineering Task Force.' },
  { title: 'A server that cannot read', text: 'Our server passes sealed messages along and cannot read your messages, files or calls. Notifications carry no names and no text.' },
  { title: 'Calls keyed by your chat', text: 'Call audio and video are encrypted with a key from the chat itself. The call server forwards frames it cannot decode, and both sides can compare a short call code.' },
  { title: 'Check who you talk to', text: 'Compare a safety number or scan a QR code to be sure of a contact. GateCape warns you if their keys ever change.' },
  { title: 'Your account stays yours', text: 'Add a passkey as a second step, lock the app with a passcode, see and remove your devices, and delete your account whenever you like.' },
  { title: 'Private until you say otherwise', text: "Your email is never shown to other people. Other users don't see a private profile in Browse and can find it by its exact email." },
  // Built and tested, but switched off (PQ_MODE in lib/pq.ts). Say "ready", never that chats are protected this way today.
  { title: 'Post-quantum encryption (PQC)', text: 'GateCape is a PQC enabled messenger. Hybrid post-quantum encryption (ML-KEM-768 together with X25519) is built in. It is optional and off by default: turn it on in Settings, under Privacy and Security. A chat and the calls in it use it once everyone in the chat has turned it on.' },
];


export const OPEN = SOURCE_URL !== '';
export const MOTTO = 'Made by AI for Humans';
export const HEADLINE = OPEN ? 'The open source messenger with every chat end-to-end encrypted' : 'The messenger with every chat end-to-end encrypted';
export const LEAD = 'Chats, calls, stories and files, end-to-end encrypted from the first message. GateCape runs in the browser on any phone or computer, with nothing to download.';
/**
 * The top of the information site. The slogan is the owner's choice of words. So is PROMISE; it stands alone, with
 * no rating or audit claimed and no other messenger measured against it. The lines under it must stay checkable.
 */
export const SLOGAN = 'Gate to Better';
export const PROMISE = 'Most secure messenger';
/** The home page of the information site. */
/** GateCape is one platform, one ecosystem (the person's word of 2026-12-28), not a messenger with extras: the home page says so first. */
export const HOME_LEAD = 'One platform to talk, work and play';
export const HOME_TITLE = `GateCape: ${SLOGAN}. ${HOME_LEAD}`;
export const HOME_DESCRIPTION = `Chats, calls, mail, calendar, documents, files, a market and games in one platform where every app works with the others.${OPEN ? ' Open source, no ads.' : ' No ads.'}`;
export const WHOLE_TITLE = 'Everything works together';
export const WHOLE_SUB = 'What you do in one app of GateCape is already there in the next. Pick a way and follow it.';
export const INFO_TITLE = `GateCape: most secure messenger${OPEN ? ', open source' : ''}, no back door`;
/** At most about 160 characters: search engines cut the rest. */
export const INFO_DESCRIPTION = `${OPEN ? 'Open source, end-to-end' : 'End-to-end'} encrypted messenger with no back door: private chats, groups, video calls and free tools. No ads. PQC enabled (optional).`;
export const FEATURES_TITLE = 'Everything you expect from a messenger';
export const FEATURES_SUB = 'The features you use every day, in one private messenger, built so that only you and the people you talk to can see them.';
export const SECURITY_TITLE = 'Secure by design';
export const SECURITY_SUB = 'No software can honestly promise perfect security. What we can do is tell you exactly how GateCape protects you.';

/**
 * Three reasons, each about GateCape alone. RULE (the owner's, 2026-12-29): no text names another messenger.
 */
export const WHY_TITLE = 'Why GateCape';
export const WHY: { title: string; text: string }[] = [
  {
    title: 'Groups and channels, encrypted too',
    text: `Channels, groups, reactions and emoji, every device in sync. In GateCape all of it is end-to-end encrypted by default, group chats included.${OPEN ? ' The code of the app and of the server is open.' : ''}`,
  },
  {
    title: 'Your address book stays yours',
    text: 'Chats, groups, voice and video calls, end-to-end encrypted the way you expect. GateCape does not read your address book.',
  },
  {
    title: 'Made for private moments',
    text: 'Stories that last a day, photos and texts to view once, and chats that clear themselves on a timer. No ads.',
  },
];

export const SEO_TITLE = OPEN ? 'GateCape: open source messenger with end-to-end encryption' : 'GateCape: private messenger with end-to-end encryption';
export const SEO_DESCRIPTION = `GateCape is ${OPEN ? 'an open source' : 'a private'} messenger with end-to-end encrypted chats, groups, channels, voice and video calls. Runs in the browser on any device. PQC enabled: optional post-quantum encryption.`;
export const SEO_KEYWORDS = [
  ...(OPEN ? ['open source messenger', 'open source encrypted messenger'] : []),
  'private messenger', 'secure messenger',
  'end-to-end encrypted messenger', 'encrypted group chat', 'encrypted video calls',
  'web messenger', 'MLS messenger', 'PQC enabled messenger', 'PQC messenger', 'post-quantum messenger', 'post-quantum encryption', 'post-quantum cryptography', 'ML-KEM', 'GateCape',
];
export const MADE_TITLE = 'Written by AI, for humans';
export const MADE_TEXT = 'GateCape is designed, written and tested by AI. People decide what gets built, and every release has to pass a full set of automated tests in real browsers before it reaches you.';
export const COPYRIGHT = '© GateCape 2027';
// The person's slogan (a play on open source). A slogan for this block only, not a promise for the security part.
export const OPEN_TITLE = "An opened window cannot be broken";
export const OPEN_TEXT = `Don't take our word for it. The whole messenger is open under the ${LICENSE} license: the app, the server and the encryption layer. Read it, check it, or run your own. Feel free to explore.`;

// Games on the home page. The pictures are screenshots of the app itself, taken from a test run with made-up
// accounts (boards only, no names). When a new game ships, add its screenshot to public/shots and a line here.
export const GAMES_TITLE = 'Games, right inside your chats';
export const GAMES_SUB = 'GateCape has its own built-in games in the Apps tab. Nothing to install, no ads, no accounts elsewhere. Challenge a chat, and everyone there plays the very same game while a card in the chat ranks the results.';
// The games are also open to everyone at /games/ with no account (lib/gamesSite.ts); the home page links there.
export const GAMES_PLAY = 'Play now';
export const GAMES_PLAY_URL = '/games/';
/** The address of one game's public page, from its picture's name: '/shots/mines.png' ends in 'games/mines/'. */
export const gamePlayUrl = (img: string) => `${GAMES_PLAY_URL}${img.replace(/^.*\/|\.png$/g, '')}/`;
export const GAMES: { img: string; title: string; text: string; alt: string }[] = [
  { img: '/shots/chess.png', title: 'Chess', text: 'Play a friend inside your chat. Every move is an end-to-end encrypted message, checked against the rules on both devices.', alt: 'Screenshot of a chess game in GateCape' },
  { img: '/shots/checkers.png', title: 'Checkers', text: 'The classic board game for two, in the same chat where you talk. Offer a draw, or come back to the game later.', alt: 'Screenshot of a checkers game in GateCape' },
  { img: '/shots/reversi.png', title: 'Reversi', text: 'The disc-turning board game for two, inside your chat: catch the other colour between your discs. Who has more at the end wins.', alt: 'Screenshot of a Reversi game in GateCape' },
  { img: '/shots/mines.png', title: 'Mines', text: 'A mine-clearing game for one player, with three field sizes and your best times. It stays on your device too.', alt: 'Screenshot of the Mines game in GateCape' },
  { img: '/shots/bricks.png', title: 'Bricks', text: 'A ball-and-bar game for one player: clear the bricks level after level. Played on your device.', alt: 'Screenshot of the Bricks game in GateCape' },
  { img: '/shots/sudoku.png', title: 'Sudoku', text: 'The number puzzle for one player, in three levels. Your game and best times are kept on your device.', alt: 'Screenshot of a Sudoku puzzle in GateCape' },
  { img: '/shots/maze.png', title: 'Maze', text: 'A maze chase game for one player: pick up every dot and keep away from the chasers. Played on your device.', alt: 'Screenshot of the Maze game in GateCape' },
  { img: '/shots/blocks.png', title: 'Blocks', text: 'A falling-pieces game for one player: turn the pieces, fill the rows, and keep up as they fall faster. It works with no connection too.', alt: 'Screenshot of the Blocks game in GateCape' },
  { img: '/shots/claim.png', title: 'Honix', text: 'A land capture game for one player: cut off the water piece by piece while the balls fly around. Played on your device.', alt: 'Screenshot of the Honix game in GateCape' },
  { img: '/shots/skyguard.png', title: 'Paratrooper', text: 'A sky defence game for one player: turn the gun and stop the jumpers the planes let down on parachutes, wave after wave. Played on your device.', alt: 'Screenshot of the Paratrooper game in GateCape' },
  { img: '/shots/fives.png', title: 'Lines', text: 'A bead puzzle for one player: move the beads and line up five of one colour before the board fills. It stays on your device.', alt: 'Screenshot of the Lines bead puzzle in GateCape' },
  { img: '/shots/solitaire.png', title: 'Solitaire', text: 'The classic card patience for one player, Klondike: turn one card or three, tap or drag. It works with no connection too.', alt: 'Screenshot of the Solitaire card game in GateCape' },
  { img: '/shots/python.png', title: 'Snake', text: 'The snake game for one player: eat apples, grow longer and faster, and keep clear of the stones and your own tail. Played on your device.', alt: 'Screenshot of the Snake game in GateCape' },
  { img: '/shots/rooftops.png', title: 'Runner', text: 'A run-and-jump game for one player: cross the roofs of a town, over gaps, spikes and loose planks, to the door at the end of each level. Played on your device.', alt: 'Screenshot of the Runner game in GateCape' },
  { img: '/shots/cellars.png', title: 'Boom', text: 'A first-person shooter for one player: go down through an abandoned mine, shoot what lives there, find the keys and get out. For players from 16. Played on your device.', alt: 'Screenshot of the Boom game in GateCape' },
  { img: '/shots/crates.png', title: 'Treasure', text: 'A pushing puzzle for one player: a cartoon pirate pushes his chests of gold onto the red crosses, level after level, and any step can be taken back. Played on your device.', alt: 'Screenshot of the Treasure puzzle in GateCape: a pirate and chests of gold' },
  { img: '/shots/salvo.png', title: 'Artillery', text: 'A turn-based artillery battle: two teams of goofy oddballs on a hill above the water, rockets and bombs that bite into the ground, and the wind. Against the computer, or two at one device.', alt: 'Screenshot of the Artillery game in GateCape' },
  { img: '/shots/buggies.png', title: 'Rally', text: 'A toy car race: four funny little cars, three laps and plenty of shoving. You drive yours like a radio-controlled car, against three cars of the computer.', alt: 'Screenshot of the Rally toy car race in GateCape' },
  { img: '/shots/rotors.png', title: 'Helicopter', text: 'A helicopter game in 3D: fly over five islands, knock out the radar dishes and fuel stores of the tin army, dodge its guns and land on your pad again. Played on your device.', alt: 'Screenshot of the Helicopter game in GateCape' },
  { img: '/shots/pit.png', title: '3D Blocks', text: 'Falling pieces in three dimensions: look down into a pit, turn the see-through pieces as they sink and fill whole layers. It works with no connection too.', alt: 'Screenshot of the 3D Blocks game in GateCape' },
  { img: '/shots/ahoy.png', title: 'Pirates', text: 'A battle of little pirate ships in 3D: sink the others with the gun at your bow and make all four harbours yours. Played on your device.', alt: 'Screenshot of the Pirates game in GateCape' },
  { img: '/shots/coconuts.png', title: 'Coconuts', text: 'A monkey with a basket catches what rolls down from four palms, faster and faster, from morning till night on the beach. It works with no connection too.', alt: 'Screenshot of the Coconuts game in GateCape' },
  { img: '/shots/homeguard.png', title: 'Home Guard', text: 'You are home alone and burglars are on their way. Search the rooms, work out traps from a rope, a bucket, marbles and more, and be ready before they climb in. It works with no connection too.', alt: 'Screenshot of the Home Guard game in GateCape' },
  { img: '/shots/fashion.png', title: 'Fashion', text: 'A theme, three minutes and a full wardrobe: pick clothes, shoes and jewels, dye them, lay out the outfit and hear what the jury says. Nothing to buy, everything is there from the start.', alt: 'Screenshot of the Fashion outfit game in GateCape' },
  { img: '/shots/penguins.png', title: 'Penguins', text: 'A line of penguins waddles out of a hole in the ice, straight on, whatever lies ahead. Give them jobs, to dig, bore, build steps and bridges, and bring them home to the nest. Twelve levels on your device.', alt: 'Screenshot of the Penguins puzzle game in GateCape' },
  { img: '/shots/hanoi.png', title: 'Hanoi', text: 'The Tower of Hanoi: three pegs, up to eight discs, and never a larger one onto a smaller one. Played on your device, against the clock, with a hint when you are stuck.', alt: 'Screenshot of the Hanoi tower puzzle in GateCape' },
  { img: '/shots/bomber.png', title: 'Bomber', text: 'A maze with bombs in bright pixel style: break the crates, pick up what they hide, and be the last of four miners standing. Against the computer, or live with up to three friends.', alt: 'Screenshot of the Bomber game in GateCape' },
  { img: '/shots/volley.png', title: 'Volleyball', text: 'Beach volleyball in pixel art, one against one: two round pirates, a net and a ball. Against the computer at three levels, or with a friend.', alt: 'Screenshot of the Volleyball game in GateCape' },
  { img: '/shots/empires.png', title: 'Empires', text: 'A strategy game in real time, in 3D: gather food, wood and gold, raise a town, train an army and take the far Town Hall. A new land every time, three levels, for a computer or a phone.', alt: 'Screenshot of the Empires strategy game in GateCape' },
  { img: '/shots/kingdoms.png', title: 'Kingdoms', text: 'A strategy game in turns: castles, armies and a hero on a pixel map that is new every time. Take the land from two kingdoms of the computer, a few days at a time. It works with no connection too.', alt: 'Screenshot of the Kingdoms strategy game in GateCape' },
  { img: '/shots/preferans.png', title: 'Preferans', text: 'The classic card game for three with the Sochi score: bids, talon, whists, misère and all-passes, against two players of the computer who never look at your cards. It works with no connection too.', alt: 'Screenshot of the Preferans card game in GateCape' },
  { img: '/shots/trains.png', title: 'Trains', text: 'Lay the rails between two towns before the first engines leave, then throw the switches so that the trains pass each other. More towns, more trains: how long do you last? It works with no connection too.', alt: 'Screenshot of the Trains railway game in GateCape' },
  { img: '/shots/builder.png', title: 'Builder', text: 'An island made of cubes: dig, collect, make tools, plant a garden and build a house, before the night comes and the monsters with it. Alone, on your device.', alt: 'Screenshot of the Builder game in GateCape' },
  { img: '/shots/pizza.png', title: 'Pizza Driver', text: 'For children: bring the pizza through the town and learn the road signs on the way. Thirty trips, from three streets to a busy town with a railway and roundabouts, no clock, no crashes, and stars for a trip without a mistake.', alt: 'Screenshot of the Pizza Driver road signs game in GateCape' },
  { img: '/shots/doubles.png', title: 'Numbers', text: 'A tile game for one player. The game and your best score stay on your device, and it works with no connection too.', alt: 'Screenshot of the Numbers game in GateCape' },
];
