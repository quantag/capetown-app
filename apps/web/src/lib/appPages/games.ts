// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { AppWords } from './index';

/** Rows that many games share. */
const ONE: [string, string] = ['Players', 'One'];
const GOES_ON: [string, string] = ['Kept', 'Your best results, and a game you have begun goes on where you left it. Both stay in this browser'];
const RESULTS: [string, string] = ['Kept', 'Your best results stay in this browser'];
const DUEL: [string, string] = ['With friends', 'A challenge from a GateCape chat: both play, and the better result wins. Needs a free account'];
const NET = (n: string): [string, string] => ['With friends', `${n} over the network in GateCape, with a free account`];
const HAND: [string, string] = ['Controls', 'Keyboard and mouse on a computer, touch on a phone'];
const FREE = { q: 'Do I have to install anything?', a: 'No. Press Play, and the game opens on this page. An account is only for playing with friends and for the halls of fame.' };

/** What the page of each game says beyond its card (lib/gamesSite.ts) and its rules (lib/games/rules.ts). */
export const GAME_PAGES: Record<string, AppWords> = {
  chess: {
    about: [
      { title: 'A chess board that knows the rules', text: 'Two people sit at one device and take turns. The board marks every square a piece can reach, shows the last move and the pieces taken, and allows only what the rules allow: castling, en passant and the choice of a piece when a pawn reaches the last row.' },
      { title: 'How a game ends', text: 'Checkmate wins. The draws are known too: stalemate, bare kings or a king with one minor piece, fifty moves without a capture or a pawn move, and the same position three times.' },
    ],
    points: ['Every legal move of the chosen piece is marked on the board.', 'The last move, check and the taken pieces are shown.', 'A move can be taken back, for learning or for a slip of the finger.', 'A pawn becomes a queen, rook, bishop or knight, chosen from pictures.'],
    steps: ['White moves first: tap one of the white pieces.', 'Tap one of the marked squares.', 'Hand the device over, or turn it round, and Black moves.'],
    spec: [['Players', 'Two at one device'], NET('Two'), ['Board', '8 × 8, standard rules'], ['Draws', 'Stalemate, too few pieces, fifty moves, the same position three times'], ['Controls', 'Tap or click a piece, then a square']],
    faq: [{ q: 'Can I play chess against the computer here?', a: 'No, this board is for two people. In GateCape you can play a friend in a chat, or look for a player.' }, { q: 'Does the board stop illegal moves?', a: 'Yes. Only moves that the rules allow can be made, and a king cannot be left in check.' }, FREE],
  },
  checkers: {
    about: [
      { title: 'Checkers with flying kings', text: 'A game for two at one device. Men move one square forward on the dark squares; a man that reaches the far row becomes a king and moves any distance along a diagonal.' },
      { title: 'Taking is a must', text: 'If you can take, you have to, and a man that can jump on goes on jumping in the same turn. The board marks the men that may move, so nobody overlooks a capture. Who has no men left, or cannot move, loses.' },
    ],
    points: ['The men that may move are marked, and so are the squares they can reach.', 'Several captures in one turn, square by square.', 'A move can be taken back.', 'The taken men lie beside the board.'],
    steps: ['White moves first: tap a man that is marked.', 'Tap where it goes. In a row of captures, tap each square it lands on.', 'Bring a man to the far row to make it a king.'],
    spec: [['Players', 'Two at one device'], NET('Two'), ['Board', '8 × 8'], ['Rules', 'Captures are a must, kings move any distance along a diagonal'], ['Controls', 'Tap or click a man, then a square']],
    faq: [{ q: 'Do I have to capture?', a: 'Yes. When a capture is possible, only the men that can capture may move.' }, { q: 'How far can a king move?', a: 'Any number of free squares along a diagonal.' }, FREE],
  },
  reversi: {
    about: [
      { title: 'Easy to learn, hard to leave', text: 'Two colours, one board, one rule: put a disc so that discs of the other colour lie between it and one of yours, and they turn to your colour. The board shows every square where that works.' },
      { title: 'The lead changes until the last disc', text: 'Whoever is ahead in the middle of the game is often behind at the end. Discs in the corners never turn back, so think twice before you open the way to one.' },
    ],
    points: ['Every possible square is marked.', 'The discs of both colours are counted all the time.', 'Who has no move is skipped by itself.', 'A move can be taken back.'],
    steps: ['Dark moves first: tap a marked square.', 'Watch the discs in between turn.', 'Take turns until nobody can move. More discs win.'],
    spec: [['Players', 'Two at one device'], NET('Two'), ['Board', '8 × 8, 64 discs'], ['Controls', 'Tap or click a square']],
    faq: [{ q: 'What happens when I cannot move?', a: 'The other colour moves again. When neither can move, the game is over and the colour with more discs wins.' }, { q: 'Why are the corners so good?', a: 'A disc in a corner cannot lie between two others, so it never turns back.' }, FREE],
  },
  doubles: {
    about: [
      { title: 'Two and two make four', text: 'All tiles slide at once. Where two equal tiles meet they become one of twice the value, and its value is added to your score. After every move a new small tile appears, so room is always short.' },
      { title: 'Up to 2048 and on', text: 'Keep your biggest tile in a corner and build towards it. 2048 is the goal most people set themselves, but the game goes on after it until nothing can move.' },
    ],
    points: ['Two boards: 4 × 4 for the classic game, 5 × 5 for a longer one.', 'Undo takes the last move back.', 'A best score for each board.', 'A move takes one swipe or one key, so it fits into a minute of waiting.'],
    steps: ['Swipe, or press an arrow key.', 'Bring equal tiles together: 2 and 2, 4 and 4, 8 and 8.', 'Keep the board from filling up.'],
    spec: [ONE, DUEL, ['Boards', '4 × 4 and 5 × 5'], ['Controls', 'Arrow keys, or a swipe'], GOES_ON],
    faq: [{ q: 'Does the game end at 2048?', a: 'No. You can go on to larger numbers until no move is left.' }, { q: 'Which corner is best?', a: 'Any. What helps is to choose one and to keep the largest tile there.' }, FREE],
  },
  mines: {
    about: [
      { title: 'Numbers tell where the mines are', text: 'Every open cell says how many of the cells around it hold a mine. Put the numbers together, flag what must be a mine and open what must be free.' },
      { title: 'Three fields and a clock', text: 'The small field is done in a minute or two, the large one with its 40 mines takes a cool head. The clock begins with the first cell, and your best time for each field is kept.' },
    ],
    points: ['Three field sizes.', 'Flags with the right button, by holding, or with a switch for Flag.', 'A number with all its flags set opens the cells around it at one tap.', 'Playable with the keyboard alone: arrows, Enter and F.'],
    steps: ['Choose a field and open any cell.', 'Read the numbers and flag the cells that must hold a mine.', 'Open all the others.'],
    spec: [ONE, DUEL, ['Fields', '9 × 9 with 10 mines, 12 × 12 with 24, 16 × 16 with 40'], ['Controls', 'Mouse or arrow keys on a computer, tap and hold on a phone'], GOES_ON],
    faq: [{ q: 'How do I put a flag on a phone?', a: 'Hold the cell, or switch from Open to Flag above the field and tap.' }, { q: 'What does a tap on a number do?', a: 'When as many flags stand around it as it says, it opens the other cells around it.' }, FREE],
  },
  bricks: {
    about: [
      { title: 'One ball, one bar, a wall of bricks', text: 'Send the ball up with the bar and clear the wall. Where the ball meets the bar decides where it flies, so you can aim. Some bricks take more than one hit.' },
      { title: 'Bonuses fall, catch them', text: 'Some bricks drop a bonus: more balls at once, a gun on the bar and others. There can be nine balls in the air. Ten walls take turns, and each round is faster than the one before.' },
    ],
    points: ['Ten different walls that come round again, harder.', 'Up to nine balls at a time.', 'Bonuses to catch with the bar.', 'Three lives to begin with, five at most.'],
    steps: ['Tap, click or press Space to send the ball off.', 'Move the bar under it, every time.', 'Catch what falls out of the bricks and clear the wall.'],
    spec: [ONE, DUEL, ['Levels', 'Ten walls, then again from the first, faster'], ['Lives', '3, at most 5'], ['Controls', 'Mouse, arrow keys or finger'], GOES_ON],
    faq: [{ q: 'How do I aim the ball?', a: 'With the place on the bar where it lands: near the end of the bar it flies off flatter.' }, { q: 'Is a life lost when one of several balls falls?', a: 'No, only when the last ball gets past the bar.' }, FREE],
  },
  sudoku: {
    about: [
      { title: 'A new puzzle every time', text: 'Every Sudoku is made on your device at the moment you ask for it, and each has exactly one solution. You never have to guess which of two answers was meant.' },
      { title: 'Notes, hints and a clock', text: 'Write small digits into a cell while you are not sure yet. A digit that stands twice in a row, a column or a box is marked at once. A hint fills in one cell; a time with hints does not count as a best time.' },
    ],
    points: ['Easy, medium and hard, each with its own best time.', 'Small notes in every cell.', 'A digit that stands twice is marked.', 'Undo, erase and hints.', 'Works with the keyboard alone: arrows, digits and N for notes.'],
    steps: ['Choose easy, medium or hard.', 'Tap an empty cell, then a digit.', 'Turn on Notes to write small digits as reminders.'],
    spec: [ONE, DUEL, ['Levels', 'Easy, medium, hard'], ['Puzzles', 'Made on your device, each with one solution only'], ['Controls', 'Tap or click, or the keyboard'], GOES_ON],
    faq: [{ q: 'Does every puzzle have one solution?', a: 'Yes. It is checked when the puzzle is made.' }, { q: 'Can I stop and go on later?', a: 'Yes. The puzzle, your notes and the time are kept in this browser.' }, FREE],
  },
  maze: {
    about: [
      { title: 'Eat the dots, mind the chasers', text: 'Run through a maze of neon corridors and pick up every dot. Three chasers look for you, from the second level on four, and each goes about it in its own way.' },
      { title: 'A star turns the tables', text: 'Four stars lie in each maze. Take one and the chasers freeze for a few seconds; touch a frozen one to send it home for extra points, more for each one in a row.' },
    ],
    points: ['Several mazes that take turns.', 'Chasers get faster with every level, and the stars work for a shorter time.', 'Extra points for every chaser you send home.', 'Three lives to begin with, five at most.'],
    steps: ['Swipe or press an arrow key to set off.', 'Pick up the dots, and turn early: you may press before the corner.', 'Save the stars for when the chasers are close.'],
    spec: [ONE, DUEL, ['Levels', 'As many as you last'], ['Lives', '3, at most 5'], ['Controls', 'Arrow keys, or a swipe'], GOES_ON],
    faq: [{ q: 'How long does a star last?', a: 'About seven seconds on the first level, and shorter from level to level.' }, { q: 'What do I get for a frozen chaser?', a: 'Points, and each further one with the same star counts double.' }, FREE],
  },
  blocks: {
    about: [
      { title: 'Falling pieces, from one cell to five', text: 'Pieces of one to five cells sink into the field. Turn them, move them and let them fall so that they fill whole rows. A full row disappears.' },
      { title: 'It gets faster', text: 'After every eight rows the next level begins and the pieces fall faster. The next pieces are shown beside the field, so plan two steps ahead.' },
    ],
    points: ['Its own set of pieces, small ones among them that fill a gap.', 'The next pieces are always in sight.', 'A new level for every eight rows.', 'Played with one thumb on a phone.'],
    steps: ['Move the piece with the arrow keys or your finger.', 'Turn it with the up arrow or a tap.', 'Let it fall with Space or a swipe down.'],
    spec: [ONE, DUEL, ['Field', '9 × 16 cells'], ['Pieces', '1 to 5 cells'], ['Levels', 'The next one after every 8 rows'], HAND, GOES_ON],
    faq: [{ q: 'When is the game over?', a: 'When there is no room for the next piece.' }, { q: 'Do more rows at once bring more?', a: 'Yes. Several rows filled with one piece bring more points than the same rows one by one.' }, FREE],
  },
  claim: {
    about: [
      { title: 'Take the water piece by piece', text: 'You walk along the edge of a dark sea in which glowing balls bounce about. Walk out over the water, draw a line and come back to land: the part without a ball becomes yours.' },
      { title: 'Big bites are risky', text: 'A ball that touches your line before you are back costs a life. Small bites are safe and slow, large ones bring more points. At 75% the level is won, and the next one has one ball more.' },
    ],
    points: ['One more ball on every level, up to eight.', 'From the third level on, crawlers move on the land as well.', 'More points for a large piece.', 'Three lives to begin with, five at most.'],
    steps: ['Walk along the edge with the arrow keys or a swipe.', 'Leave the land where the balls are far away and draw your line.', 'Get back to land before a ball touches it.'],
    spec: [ONE, DUEL, ['Goal', '75% of the water on each level'], ['Balls', '2 on the first level, up to 8'], ['Lives', '3, at most 5'], ['Controls', 'Arrow keys, or a swipe'], GOES_ON],
    faq: [{ q: 'Which part becomes mine?', a: 'The part of the water that holds no ball after your line is closed.' }, { q: 'Can a ball hurt me on land?', a: 'No, but the crawlers of the higher levels can: they move on the land you have taken.' }, FREE],
  },
  skyguard: {
    about: [
      { title: 'Planes above, parachutes below', text: 'Toy planes cross the night sky and let jumpers down on striped parachutes. Your gun stands in the middle of the ground. Hit the planes and the jumpers before too many reach the ground and walk to it.' },
      { title: 'Wave after wave', text: 'Every wave brings more planes, and some throw things at you. Ten hits fill the Pulse, one strong wave that clears the ground once. Keep it for the moment you need it.' },
    ],
    points: ['Aim at the planes, the jumpers or their parachutes.', 'The Pulse clears the ground after ten hits.', 'Waves that grow harder.', 'Four lives to begin with, six at most.'],
    steps: ['Aim with the mouse, the arrow keys or your finger.', 'Hold to fire.', 'Press Pulse when the ground gets crowded.'],
    spec: [ONE, DUEL, ['Levels', 'Waves without an end'], ['Lives', '4, at most 6'], HAND, GOES_ON],
    faq: [{ q: 'How do I fill the Pulse?', a: 'With ten hits. Then its button lights up, and it clears the ground once.' }, { q: 'What is the danger on the ground?', a: 'Jumpers that landed walk to your gun, and each one that gets there costs a life.' }, FREE],
  },
  fives: {
    about: [
      { title: 'Five in a row, and they are gone', text: 'Coloured balls lie on a board of nine by nine. Move one ball at a time to a free cell it can reach, and make a line of five or more of one colour: across, down or slanting.' },
      { title: 'A calm game that gets tight', text: 'After every move without a line three new balls land, exactly where the small dots show. It starts with five colours; the sixth comes at 100 points, the seventh at 400. There is no clock.' },
    ],
    points: ['The next three balls are shown with their colour and place.', 'A move that makes a line is free: no new balls come.', 'Signs on the balls for people who do not tell the colours apart.', 'No clock, so it can be played with half an eye on something else.'],
    steps: ['Tap a ball.', 'Tap a free cell. The ball needs a free way there.', 'Line up five of one colour.'],
    spec: [ONE, DUEL, ['Board', '9 × 9'], ['Colours', '5, later 7'], ['Controls', 'Tap or click'], GOES_ON],
    faq: [{ q: 'Why does a ball not move where I want it?', a: 'It needs a way of free cells, up, down, left and right. Balls in between block it.' }, { q: 'Can the balls be told apart without seeing colours?', a: 'Yes. The button Signs puts a sign on every ball, a different one for each colour.' }, FREE],
  },
  solitaire: {
    about: [
      { title: 'Klondike, the patience most people know', text: 'Seven columns, a stock and four home piles. Build the columns down in alternating colours and bring every suit home from the ace to the king.' },
      { title: 'Turn one card or three', text: 'With one card at a time many deals can be won, with three it is a tougher game. A tap sends a card where it can go, or drag it yourself. When all cards lie open, Finish brings the rest home.' },
    ],
    points: ['Turn one or turn three, each with its own best time.', 'Tap or drag.', 'Undo for many moves back, and the same deal once more.', 'It tells you when no move is left.', 'Also in full screen on a computer.'],
    steps: ['Tap a card and it goes where it can.', 'Turn over the face-down cards and dig out the aces.', 'Put a king on an empty column.'],
    spec: [ONE, DUEL, ['Cards', '52, Klondike rules'], ['Ways to play', 'Turn 1 and Turn 3'], ['Controls', 'Tap, click or drag'], GOES_ON],
    faq: [{ q: 'Can every deal be won?', a: 'No. Some deals have no solution, whatever you do. Start again deals the same cards, New deal gives others.' }, { q: 'Which card may lie on an empty column?', a: 'Only a king, alone or with the cards that lie on it.' }, FREE],
  },
  python: {
    about: [
      { title: 'The snake that everybody knows', text: 'Eat an apple, grow a little longer and a little faster. The field has no walls: whoever leaves on the right comes back on the left. What ends the game is your own tail, or a stone.' },
      { title: 'Stones and golden berries', text: 'Every eighth apple brings a stone that stays. Every fifth brings a golden berry worth 30 points, but it lies there only for a short time.' },
    ],
    points: ['Open edges on all sides.', 'Golden berries for the quick.', 'Stones that make the field narrower.', 'You may turn twice in a row; both turns are remembered.'],
    steps: ['Swipe or press an arrow key to set off.', 'Steer to the apple.', 'Leave yourself a way out before you curl up.'],
    spec: [ONE, DUEL, ['Field', '18 × 24, with open edges'], ['Points', '10 for an apple, 30 for a golden berry'], ['Controls', 'Arrow keys, or a swipe'], GOES_ON],
    faq: [{ q: 'Do I crash into the edge?', a: 'No. The edges are open: out on one side, back in on the other.' }, { q: 'Does the snake get faster?', a: 'Yes, a little with every apple.' }, FREE],
  },
  rooftops: {
    about: [
      { title: 'Over the roofs at night', text: 'A runner with a red scarf crosses the roofs of a sleeping town. There are gaps to jump, spikes to avoid, loose planks that hold only for a moment, and small sweeping machines on patrol.' },
      { title: 'Five levels, and a clock', text: 'At the end of each level a door waits. Coins and switched-off sweepers bring points, and so does every second you save. Hold the jump longer to go higher.' },
    ],
    points: ['Five levels, each longer and trickier than the one before.', 'Jump on a sweeper to switch it off.', 'Flags along the way: after a fall you go on from the last one.', 'Big buttons on a phone.'],
    steps: ['Run with the arrow keys, or A and D.', 'Jump with Space and hold it for a high jump.', 'Reach the door.'],
    spec: [ONE, DUEL, ['Levels', '5'], ['Lives', '3 to begin with'], HAND, ['Kept', 'Your best result and the level you reached stay in this browser']],
    faq: [{ q: 'How far can I jump?', a: 'Over a gap of three roofs\u2019 width at a run, and two steps up.' }, { q: 'How do I stop a sweeper?', a: 'Jump on it from above. From the side it costs a life.' }, FREE],
  },
  cellars: {
    about: [
      { title: 'Down into the mine', text: 'An abandoned mine, bad light, and something that lives there. Find the coloured keys, open the doors, ride the lifts and reach the last switch of each level. Secret rooms hide weapons and gold.' },
      { title: 'In the style of the early shooters', text: 'Everything is drawn in the coarse pictures of the first shooters, by our own hand and with our own monsters. Five weapons from an iron bar to a launcher, barrels that blow up, and a small map in the corner.' },
    ],
    points: ['Six levels: Pithead, Winding house, Galleries, The crypt, The foundry and The furnace.', 'Five weapons: iron bar, pistol, shotgun, ripper and launcher.', 'Keys, lifts, switches and secret rooms.', 'Points for kills, gold, secrets and a fast way out.', 'On a phone with a stick and buttons, on a computer with keys and mouse.'],
    steps: ['Walk with W A S D and look round with the mouse. On a phone the left thumb walks.', 'Pick up weapons, shells and keys.', 'Open the coloured doors and throw the last switch.'],
    spec: [ONE, DUEL, ['Age', 'From 16: blood and monsters'], ['Levels', '6'], ['Weapons', '5'], HAND, ['Kept', 'Your best result and the level you reached stay in this browser']],
    faq: [{ q: 'Is this game for children?', a: 'No. It shows blood and monsters and is meant for players from 16.' }, { q: 'Which key opens which door?', a: 'Red, blue and yellow doors want the key of their colour. A closed door tells you which one.' }, FREE],
  },
  crates: {
    about: [
      { title: 'Push the gold onto the crosses', text: 'A pirate has to push his chests of gold onto the red crosses of the map. He can push one chest at a time and never pull, so a chest in the wrong corner stays there.' },
      { title: 'Thirty rooms, no clock', text: 'The first rooms explain themselves, the later ones take a cup of tea. Every step can be taken back, as far as you like, and the game shows the least number of steps you have needed.' },
    ],
    points: ['Thirty levels, from easy to hard.', 'Every single step can be taken back.', 'Tap a place and the pirate walks there by himself.', 'Your best number of steps for every level.'],
    steps: ['Walk with the arrow keys, a swipe or a tap.', 'Push a chest from behind.', 'Put every chest on a red cross.'],
    spec: [ONE, DUEL, ['Levels', '30'], ['Undo', 'Every step, without a limit'], HAND, GOES_ON],
    faq: [{ q: 'I pushed a chest into a corner. What now?', a: 'Take steps back until it is free again, or start the level again.' }, { q: 'Can I skip a level?', a: 'A few ahead are open, so one hard room does not stop you.' }, FREE],
  },
  penguins: {
    about: [
      { title: 'They walk. You think.', text: 'Penguins hop out of a hole in the ice and waddle straight on, whatever comes: a wall, a cliff, the water. You cannot steer them, but you can give single penguins a job, and that changes the way for all the others.' },
      { title: 'Six jobs, twelve levels', text: 'One digs down, one bores through a wall, one piles up steps, one lays a bridge, one stops the others and one opens its wings to glide. Each level gives you only a few of these jobs. The clock can stand still while you think.' },
    ],
    points: ['Twelve levels with 110 penguins in all.', 'Six jobs: dig, bore, steps, bridge, stop and glide.', 'Stop the clock at any time and give jobs while it stands.', 'Up to three stars for a level, all three when every penguin comes home.'],
    steps: ['Press Go and watch where they walk.', 'Pick a job under the field, then press a penguin.', 'Bring enough of them to the nest with the flag.'],
    spec: [ONE, ['Levels', '12'], ['Jobs', '6'], ['Controls', 'Mouse or touch. Keys 1 to 6 pick a job, Space stops the clock, F is fast'], ['Kept', 'The level and your best results stay in this browser']],
    faq: [{ q: 'How deep may a penguin fall?', a: 'Three blocks. Deeper is too deep, unless it can glide.' }, { q: 'What cannot be dug?', a: 'Rock. Snow can be dug and bored.' }, FREE],
  },
  fashion: {
    about: [
      { title: 'A theme, a clock and a full wardrobe', text: 'A walk in the snow, the big premiere, an old photograph: every round has a theme and three minutes. You lay clothes, shoes, bags, jewels, hair and more on a board, the way stylists lay out an outfit before a shoot, and move, turn and size every piece as you like.' },
      { title: 'A jury that says why', text: 'The jury gives points for three things: does it fit the theme, is the outfit complete, and do the colours go together. It is not luck: the same outfit always gets the same points, and the jury says what was missing. Three themes make a show.' },
      { title: 'Nothing to buy', text: 'There is no shop. Every piece, every dye and every pattern is there from the first minute, for everybody.' },
    ],
    points: ['110 things in eleven parts of the wardrobe, all our own drawings.', '22 dyes and 7 patterns for every piece.', '23 themes, from a day at the beach to a rainbow.', '12 boards to lay the outfit on.', 'Dress freely with no clock, and keep your best outfits in a lookbook.'],
    steps: ['Read the theme and open the wardrobe.', 'Press pieces to put them on the board, drag them, and press one again to dye it.', 'Press Done and hear what the jury says.'],
    spec: [ONE, DUEL, ['Show', '3 themes, 3 minutes each'], ['Points', 'Up to 115 for a theme, 345 for a show'], ['Controls', 'Mouse or touch, two fingers turn and size. Keys: arrows, plus, minus, R, Delete, Ctrl+Z'], ['Kept', 'Your best show, the show you have begun and up to 40 outfits stay in this browser']],
    faq: [{ q: 'How do I get all the points?', a: 'Six pieces that suit the theme, something on top and below, shoes, two kinds of small things, and no more than three colours. White, grey, black, cream, silver and gold do not count as colours.' }, { q: 'Does anything cost money?', a: 'No. There is no shop in the game.' }, { q: 'Can I keep a picture of my outfit?', a: 'Yes, as a PNG file, with a free account.' }, FREE],
  },
  salvo: {
    about: [
      { title: 'A small war between funny teams', text: 'Two teams of three oddballs stand on a hill above the water. They take turns: walk a little, choose a weapon, draw back like a slingshot and let go. Every hit takes a bite out of the hill.' },
      { title: 'Mind the wind and the water', text: 'Rockets bend with the wind, bombs bounce and burst after three seconds, and a crusher makes a deep hole. Whoever falls into the water is out at once, so a clever shot under somebody\u2019s feet can be worth more than a hit.' },
    ],
    points: ['A new hill for every battle.', 'Three weapons: rocket, bomb and crusher.', 'Against the computer at three levels, or two people at one device.', 'The ground really breaks away.'],
    steps: ['Walk a little to a better place.', 'Drag back on the field: the further, the stronger the shot.', 'Let go, and take cover for the answer.'],
    spec: [['Players', 'One against the computer, or two at one device'], NET('Two'), ['Teams', '3 against 3'], ['Levels', 'Easy, medium, hard'], ['Weapons', 'Rocket, bomb, two crushers for each team'], HAND, GOES_ON],
    faq: [{ q: 'How do I aim?', a: 'Drag back like a slingshot. A dashed line shows the direction, and the length is the strength.' }, { q: 'Can two of us play on one phone?', a: 'Yes. Choose Two players and hand the phone over after each turn.' }, FREE],
  },
  buggies: {
    about: [
      { title: 'Toy cars with eyes on stalks', text: 'Four little cars on a garden track, seen from above like radio-controlled toys. You drive one, the computer three, and pushing is allowed.' },
      { title: 'Three tracks, three laps', text: 'Meadow, Orchard and Pond each have their own bends. On Easy the other cars are clumsy and crash into each other, on Hard they take the good line. Tyres round the track keep everybody in.' },
    ],
    points: ['Three tracks and three levels.', 'Push the others off their line.', 'A small map shows where everybody is.', 'A best result for each track.', 'A stick, Gas and Brake on a phone.'],
    steps: ['Choose a track and a level.', 'Hold the gas when the race starts.', 'Brake before the tight bends and stay off the rough edge.'],
    spec: [['Players', 'One against three cars of the computer'], NET('Up to four'), ['Tracks', 'Meadow, Orchard, Pond'], ['Race', '3 laps'], ['Levels', 'Easy, medium, hard'], HAND, RESULTS],
    faq: [{ q: 'Why is my car slow at the edge?', a: 'The rough strip beside the road slows every car down. Get back onto the tarmac.' }, { q: 'Can I race against friends?', a: 'Yes, in GateCape: up to four people in one race, each on a device of their own, with a free account.' }, FREE],
  },
  rotors: {
    about: [
      { title: 'A small helicopter and a tin army', text: 'Fly over an island, find the radar dishes and fuel stores of a tin army, knock them out and come home to your pad. The island is drawn in 3D, with hills to hide behind.' },
      { title: 'Use the hills', text: 'A gun that cannot see you does not shoot. Fly low, come round a hill, fire, and be gone. On your pad the armour is mended and new rockets are loaded.' },
    ],
    points: ['Five islands, from First flight to The stronghold.', 'Guns, tanks and drones that shoot back.', 'The weapons aim by themselves at what is in front of you.', 'A round map shows targets and home.', 'Three helicopters for the whole journey.'],
    steps: ['Take off with R and fly with W A S D, or use the stick on a phone.', 'Follow the yellow marks on the map to the targets.', 'When all are down, land on your pad.'],
    spec: [ONE, ['Levels', '5 islands'], ['Weapons', 'A gun and 8 rockets, loaded again on the pad'], ['Lives', '3 helicopters'], HAND, ['Graphics', '3D in the browser (WebGL)'], ['Kept', 'Your best result and the island you reached stay in this browser']],
    faq: [{ q: 'How do I mend the helicopter?', a: 'Stand low on your pad for a moment. Armour and rockets come back.' }, { q: 'Do I have to aim?', a: 'Only roughly. The weapons take what stands in the yellow corners in front of you.' }, FREE],
  },
  pit: {
    about: [
      { title: 'Falling pieces, seen from above', text: 'You look down into a deep pit. See-through pieces made of cubes sink into it, and you turn them in all three directions before they land. A layer filled from wall to wall disappears.' },
      { title: 'Think in three dimensions', text: 'Every depth of the pit has its own colour, so you see at a glance how high the pile is. The next piece is shown, and the pieces sink faster as you clear more layers.' },
    ],
    points: ['Turn, tip sideways and tip over: every position is possible.', 'The see-through piece shows what lies under it.', 'A colour for every depth.', 'The piece now and the next one are shown.'],
    steps: ['Move the piece with the arrow keys or your finger.', 'Turn it with Q, E and R, or the buttons under the pit.', 'Let it fall with Space or Drop.'],
    spec: [ONE, DUEL, ['Pit', '5 × 5, ten layers deep'], HAND, GOES_ON],
    faq: [{ q: 'How do I turn a piece back?', a: 'Hold Shift with Q, E or R on a computer. On a phone turn it on until it is right.' }, { q: 'When is the game over?', a: 'When the pit is full and the next piece finds no room.' }, FREE],
  },
  ahoy: {
    about: [
      { title: 'Four pirates, four harbours', text: 'Each pirate starts in a harbour of their own on a sunny 3D sea. Sail to the others, stay in their coloured water until the harbour is yours, and sink whoever gets in the way.' },
      { title: 'Then the storm comes', text: 'After four and a half minutes a storm closes in from the edge and pushes the ships together, so a battle never drags on: seven minutes, and it is decided.' },
    ],
    points: ['The gun at the bow: hold longer, and the ball flies further.', 'A cannon guards every harbour.', 'Islands and rocks to hide behind.', 'A round map with every ship and harbour.'],
    steps: ['Steer with A and D, or with the left thumb. The ship sails by itself.', 'Hold Space or the gun button and let go to fire.', 'Stay in the ring of a harbour until it has your colour.'],
    spec: [['Players', 'One against three pirates of the computer'], NET('Up to four'), ['Length', 'At most 7 minutes'], ['To win', 'Hold all four harbours, or be the last ship afloat'], ['Ship', 'Sinks after 3 hits'], HAND, ['Graphics', '3D in the browser (WebGL)'], RESULTS],
    faq: [{ q: 'What happens after my ship sinks?', a: 'You come back in a harbour that is still yours. With no harbour left there is one spare ship, and in the storm nobody comes back.' }, { q: 'How do I shoot further?', a: 'Hold the gun longer before you let go.' }, FREE],
  },
  coconuts: {
    about: [
      { title: 'A monkey, a basket and four palms', text: 'Coconuts roll down wooden chutes from the palms, and the monkey has to hold the basket under the right one. It starts slowly and gets wild.' },
      { title: 'Good for a minute, or for a record', text: 'The pace rises with every hundred and eases a little when the next hundred begins. At 200, 500 and every 500 more all your hearts come back. While the crab is out, a miss costs only half a heart.' },
    ],
    points: ['Three palms for an easy start, four for the full game.', 'One tap or one key for each corner.', 'The crab carries off a fallen coconut and saves you half a heart.', 'A best result for each way to play.'],
    steps: ['Watch which coconut is lowest.', 'Tap its corner, or press Q, E, Z or C.', 'Do not look at the score.'],
    spec: [ONE, DUEL, ['Ways to play', '3 palms or 4 palms'], ['Hearts', '3, all back at 200, 500 and every 500 more'], HAND, GOES_ON],
    faq: [{ q: 'How fast does it get?', a: 'At first a coconut takes more than three seconds down the chute, later less than half of that.' }, { q: 'What does the crab do?', a: 'While it is out it carries a fallen coconut away, and the miss costs half a heart instead of a whole one.' }, FREE],
  },
  homeguard: {
    about: [
      { title: 'Home alone, and somebody is at the window', text: 'It is winter, the house is yours, and tracks in the snow show where the burglars will come from. You have less than two minutes to search the rooms and turn a bucket, a rope or a bag of marbles into a trap.' },
      { title: 'Twenty-four recipes', text: 'Two things that fit together make a much stronger trap than one: a rope and a bucket over a door, for example. Every pair you find goes into your notebook. Each night brings more burglars.' },
    ],
    points: ['Twelve things to find and 24 pairs that make a strong trap.', 'Eleven places for a trap, some only in a doorway.', 'Chair, lock and telephone: three ways to make the house safe.', 'Burglars slip, stick, stumble and run. It is all slapstick.'],
    steps: ['Tap the yellow signs to search. Three things fit into the bag.', 'Pick one or two things and tap a dashed ring to set a trap.', 'Block the door, lock the window, call the police, and wait.'],
    spec: [ONE, DUEL, ['Nights', 'As many as you last, with more burglars each time'], ['Traps', '11 places, 24 pairs'], ['Hearts', '3'], HAND, ['Kept', 'Your best result, your notebook and the night you reached stay in this browser']],
    faq: [{ q: 'How do I know where they come in?', a: 'By the tracks in the snow outside the doors and windows, and the small sign beside them that says what they are after.' }, { q: 'What costs a heart?', a: 'A burglar who touches you, or who carries off a sack.' }, FREE],
  },
  hanoi: {
    about: [
      { title: 'One rule, and it is enough', text: 'Three pegs and a tower of discs. Move the tower from the left to the right, one disc at a time, and never put a larger disc on a smaller one.' },
      { title: 'From 15 moves to 255', text: 'With four discs you will find the way in a few minutes. Each further disc doubles the work: 31 moves for five, 63 for six, 127 for seven, 255 for eight. The game shows your moves beside the least possible number.' },
    ],
    points: ['Towers of 4, 5, 6, 7 and 8 discs, each with its own best time.', 'Hint makes the best next move from any position.', 'Undo for every move.', 'Tap, drag, or use the keys 1, 2 and 3.'],
    steps: ['Tap a peg to take its top disc.', 'Tap the peg it goes to.', 'Bring the whole tower to peg III.'],
    spec: [ONE, DUEL, ['Towers', '4 to 8 discs'], ['Fewest moves', '15, 31, 63, 127 and 255'], HAND, GOES_ON],
    faq: [{ q: 'What is the trick?', a: 'To move a tower, first move everything above the largest disc to the spare peg. That smaller tower is moved in the same way.' }, { q: 'Does a game with hints count?', a: 'It can be finished, but its time is not kept as a best time.' }, FREE],
  },
  bomber: {
    about: [
      { title: 'Four miners, one maze', text: 'Steel blocks, wooden crates and four miners in the corners. Lay a bomb, run around the corner, and see what the crates were hiding: another bomb, longer fire, quicker feet or a shield.' },
      { title: 'The last one standing wins the round', text: 'The computer\u2019s miners get better from round to round. If a round takes too long, the roof comes down from the edges and drives everybody to the middle.' },
    ],
    points: ['A new maze for every round.', 'Bombs set each other off.', 'Finds in the crates that make you stronger.', 'Two thumbs are enough on a phone.', 'Three lives.'],
    steps: ['Walk with the arrow keys or the left thumb.', 'Lay a bomb beside a crate with Space or the right thumb.', 'Get round a corner before it goes off.'],
    spec: [['Players', 'One against three miners of the computer'], NET('Up to four'), ['Lives', '3'], ['Finds', 'More bombs, longer fire, quicker feet, a shield'], HAND, RESULTS],
    faq: [{ q: 'Can my own bomb get me?', a: 'Yes. Fire makes no difference between miners, so look for the way out before you lay it.' }, { q: 'What stops the fire?', a: 'Steel blocks, and the first crate it meets, which breaks.' }, FREE],
  },
  volley: {
    about: [
      { title: 'Two round pirates and a net', text: 'Beach volleyball in pixel art, one against one. Run, jump and meet the ball with your head; where it meets you decides where it flies. A dive saves a ball that seemed lost.' },
      { title: 'Eleven points, two ahead', text: 'Each side has three touches. When the ball falls into the sand, the other side gets the point and the serve. The first to eleven wins, with a lead of two.' },
    ],
    points: ['Three levels of the computer.', 'Dive with the down arrow or a double tap.', 'Short sets, good for a break.', 'Sun, sea and a small pirate ship on the horizon.'],
    steps: ['Run under the ball with A and D, or the left thumb.', 'Stand a little behind it, so that it flies forward.', 'Jump at the net and send it down.'],
    spec: [['Players', 'One against the computer'], NET('Two'), ['To win', '11 points, two ahead, or 15'], ['Levels', 'Easy, medium, hard'], HAND, RESULTS],
    faq: [{ q: 'Why does the ball fly backwards?', a: 'You stood in front of it. Stand a little behind it, and it goes over the net.' }, { q: 'How often may I touch the ball?', a: 'Three times on your side, then it has to be over.' }, FREE],
  },
  kingdoms: {
    about: [
      { title: 'A small world to conquer, in turns', text: 'You lead one kingdom, the computer two. Twelve castles stand on a map of rivers, roads and woods that is new for every game. Take one, train soldiers there, and send your hero on.' },
      { title: 'Know your chances before you attack', text: 'The game tells you how a battle is likely to end before you begin it. Walls help the defenders, a hero helps the whole army, and roads carry you further in a day. Villages bring gold, and old ruins hide something for a hero who dares.' },
    ],
    points: ['A new map for every game: 12 castles, 8 villages and 4 ruins.', 'Spearmen, archers, knights and riders, up to eight in one army.', 'Your chance of winning is shown before every attack.', 'Three levels, and time to think: nothing moves until you end your turn.', 'Kept after every march.'],
    steps: ['Tap your army, then a grey castle nearby, and attack.', 'Choose in your castles what they should train.', 'Press End Turn and see what the others do.'],
    spec: [['Players', 'One against two kingdoms of the computer'], ['Length', 'About 20 to 40 days in the game'], ['Map', 'New every time'], ['Levels', 'Easy, medium, hard'], HAND, GOES_ON],
    faq: [{ q: 'Can I stop and go on tomorrow?', a: 'Yes. The game is kept in this browser after every march.' }, { q: 'What is the hero for?', a: 'A hero makes the whole army stronger and is the only one who can search the ruins.' }, FREE],
  },
  empires: {
    about: [
      { title: 'From four villagers to an army', text: 'Send your villagers to the trees, the berries and the gold rocks, build houses and farms, then a barracks. Swordsmen, archers and knights defend the town, and one day they march to the other end of the land.' },
      { title: 'A land in 3D, new every time', text: 'Woods, lakes and rocks lie differently in every game, and what you have not seen is dark. The computer builds a town of its own over there, and it will come for you.' },
    ],
    points: ['Three things to gather: food, wood and gold.', 'Houses, farms, a barracks and towers.', 'Swordsmen, archers and knights, each with a use of their own.', 'Choose one, several with a frame, or the whole army with a button.', 'Come close or see the whole land with the wheel or two fingers.'],
    steps: ['Send villagers to the bushes and the trees.', 'Build houses, then a barracks.', 'Gather an army and take the other Town Hall.'],
    spec: [['Players', 'One against the computer'], ['Length', 'About 15 to 30 minutes'], ['Town', 'Up to 50 people'], ['Levels', 'Easy, medium, hard'], HAND, ['Graphics', '3D in the browser (WebGL)'], GOES_ON],
    faq: [{ q: 'How do I win?', a: 'Take the Town Hall of the computer in the far corner before it takes yours.' }, { q: 'How do I move the map?', a: 'Hold the left mouse button and pull the land, or pull it with a finger. The small map and the arrow keys do it too. To choose several people, hold Shift while you pull, or press Frame first.' }, { q: 'Why can I not train anybody?', a: 'You need the food, wood or gold, and room: every House makes room for five more people.' }, FREE],
  },
  preferans: {
    about: [
      { title: 'Bids, whists and all-passes', text: 'Three players, 32 cards and a talon of two. Say how many tricks you will take and with which trumps, or bid a misère and take none at all. Whoever bids highest plays, the others whist or pass.' },
      { title: 'Misha and Alisa do not peek', text: 'The two players of the computer count cards and think ahead, but they never look at yours. The score is kept in the Sochi way on a sheet like the one drawn by hand, and Advice tells you what the computer would do in your place.' },
    ],
    points: ['The Sochi score, with pool, hill and whists.', 'Misère, whists and all-passes.', 'Advice for every bid and card.', 'Matches to a pool of 6, 10 or 20.', 'For points only, never for money.'],
    steps: ['Choose how long the match should be.', 'Bid, or pass.', 'Follow suit, and trump when you cannot.'],
    spec: [['Players', 'One with two players of the computer'], NET('Three'), ['Cards', '32, from the seven to the ace'], ['Score', 'Sochi'], ['Match', 'To a pool of 6, 10 or 20'], ['Controls', 'Tap or click'], GOES_ON],
    faq: [{ q: 'Do the computer players see my cards?', a: 'No. They decide by what lies on the table and what was played, as people do.' }, { q: 'What happens when everybody passes?', a: 'The cards are played as an all-pass: every trick counts against the one who takes it.' }, FREE],
  },
  trains: {
    about: [
      { title: 'Lay the track before the first train', text: 'Two towns wait for their first engines. Lay rails between them, add switches so that two trains can pass, and press Go. Then the trains come, and they do not stop by themselves.' },
      { title: 'How long do you last?', text: 'New towns open on the edges, the trains come closer together, and every one wants to go to the town of its own colour. Throw the switches in time. A crash costs a heart.' },
    ],
    points: ['Straight rails, curves, crossings, switches and one-way signs.', 'Plan shows a way that works, for when you are stuck.', 'Stop a train with a tap on Easy and Medium.', 'A new land for every game, with a river, rocks and woods.'],
    steps: ['Pick a rail under the land and tap a square.', 'Join the towns, with a place for two trains to pass.', 'Press Go, and throw the switches with a tap.'],
    spec: [ONE, DUEL, ['Levels', 'Easy with 3 hearts, medium with 2, hard with 1'], ['Land', '10 × 7 squares'], ['Score', 'The time your railway lasts'], HAND, GOES_ON],
    faq: [{ q: 'How do I let two trains pass each other?', a: 'With two switches: the line splits at the first and comes together again at the second. Plan shows you how.' }, { q: 'Where does a train go?', a: 'To the town of its own colour and sign.' }, FREE],
  },
  pizza: {
    about: [
      { title: 'Learn the road signs while you drive', text: 'You bring pizza to the houses of a small town, and on the way there are stop signs, priority roads, one-way streets and a railway crossing. The sign ahead is always explained beside the wheel.' },
      { title: 'Made for children', text: 'A mistake is not punished: the town stands still, the game says in a sentence what was wrong, and you drive on. There are stars for a careful trip, no hurry and no table of the best. The signs and rules are those of Germany and look much the same all over Europe.' },
    ],
    points: ['Thirty trips, each with something new.', 'Every sign ahead is shown large and explained in short words.', 'A turtle button for driving slowly.', 'Show way draws the way to the house.', 'Up to three stars for each trip.'],
    steps: ['Read the card and press Go.', 'Drive with the arrows. The car stays in its lane by itself.', 'Look at the sign, and stop where you have to.'],
    spec: [ONE, ['For', 'Children who learn the signs, and everybody else'], ['Trips', '30'], ['Signs', 'German road signs, close to those of other European countries'], HAND, ['Kept', 'Your stars stay in this browser']],
    faq: [{ q: 'From what age?', a: 'For children who can read a short sentence, or with somebody who reads it to them.' }, { q: 'Does it replace lessons on the road?', a: 'No. It is a game that makes the signs familiar. Real traffic is learned with a grown-up.' }, FREE],
  },
  builder: {
    about: [
      { title: 'An island of cubes that is yours', text: 'A meadow, a red desert, snow, a flat mountain and deep caves. Dig up cubes and put them down again wherever you like: a hut on the beach, a tower, a tunnel to the other side.' },
      { title: 'Adventure or free building', text: 'In the Adventure you collect, make tools, get hungry and have to come through the nights, when six kinds of monsters are about; every fifth night brings their King. In Free building you have every cube without end and can fly.' },
    ],
    points: ['Tools of stone, copper and crystal, made at a workbench.', 'A garden, sheep that give wool and hens that give eggs.', 'Doors, lamps, chests and a bed.', 'Nineteen goals that lead you through the Adventure.', 'Two worlds, both kept on your device.'],
    steps: ['Choose Adventure or Free building.', 'Dig three trunks of a tree and make planks of them.', 'Build a room with a door and a light before it gets dark.'],
    spec: [ONE, ['Ways to play', 'Adventure and Free building'], ['Island', '144 × 144 cubes, 56 high'], ['Goals', '19 in the Adventure'], HAND, ['Graphics', '3D in the browser (WebGL)'], ['Kept', 'Both worlds stay in this browser']],
    faq: [{ q: 'How do I keep the monsters away?', a: 'With light and closed doors. A sword helps too.' }, { q: 'Can I only build, without monsters?', a: 'Yes, in Free building. There you have every cube without end and can fly.' }, FREE],
  },
};
