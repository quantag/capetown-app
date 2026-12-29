// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The rules of every game in three short lines, for the scroll that opens the first time a person opens the game on
 * this device (ui/Rules.tsx). The full words stay behind the (i) button in the head of the game.
 */
import type { GameId } from '../../ui/GameKit';

export interface Rules {
  /** What to do to win or score. */
  goal: string;
  /** How it is played: one line for everybody, or one for keys and mouse and one for a touch screen. */
  how: string | { keys: string; touch: string };
  /** The one thing worth knowing before the first game. */
  mind: string;
}

export const RULES: Record<GameId, Rules> = {
  chess: { goal: 'Attack the other king so that it cannot get away.', how: 'Tap a piece, then one of the marked squares.', mind: 'White moves first. A pawn that reaches the last row becomes a stronger piece.' },
  checkers: { goal: 'Take all the other men, or leave them no move.', how: 'Tap a man, then where it goes. Jump over a man to take it.', mind: 'If you can take, you must. A man that reaches the far row becomes a king.' },
  reversi: { goal: 'Have more discs than the other side at the end.', how: 'Tap a marked square to put a disc there.', mind: 'Discs caught between two of yours turn to your colour. Corners never turn back.' },
  doubles: { goal: 'Join equal tiles and work your way up to 2048.', how: { keys: 'Arrow keys slide all the tiles at once.', touch: 'Swipe to slide all the tiles at once.' }, mind: 'Every move brings a new tile. When nothing can move, the game is over.' },
  mines: { goal: 'Open every cell that has no mine.', how: { keys: 'Click opens a cell, right-click puts a flag.', touch: 'Tap opens a cell, hold puts a flag.' }, mind: 'A number says how many mines touch that cell.' },
  bricks: { goal: 'Break all the bricks with the ball.', how: { keys: 'Move the bar with the mouse or the arrow keys.', touch: 'Move the bar with your finger.' }, mind: 'Do not let the ball fall past the bar. Catch the bonuses.' },
  sudoku: { goal: 'Fill the grid with the digits 1 to 9.', how: 'Choose a cell, then a digit.', mind: 'Each digit stands once in every row, every column and every box of nine.' },
  maze: { goal: 'Pick up every dot in the maze.', how: { keys: 'Steer with the arrow keys.', touch: 'Swipe to steer.' }, mind: 'Keep away from the chasers. A star freezes them for a few seconds.' },
  blocks: { goal: 'Fill whole rows: a full row disappears.', how: { keys: 'Arrow keys move and turn the piece, Space lets it fall.', touch: 'Drag to move, tap to turn, swipe down to let it fall.' }, mind: 'The game is over when there is no room for the next piece.' },
  pit: { goal: 'Fill whole layers of the pit: a full layer disappears.', how: { keys: 'Arrow keys move the piece, Q, E and R turn it, Space lets it fall.', touch: 'Drag to move, tap to turn, and use the buttons under the pit.' }, mind: 'You look down from above. The game is over when the pit is full.' },
  claim: { goal: 'Cut off 75% of the water.', how: { keys: 'Walk with the arrow keys: out over the water and back to land.', touch: 'Swipe to walk: out over the water and back to land.' }, mind: 'If a ball touches your line before you are back, you lose a life.' },
  skyguard: { goal: 'Stop the jumpers before they reach your gun.', how: { keys: 'Aim with the mouse or the arrow keys, hold to fire.', touch: 'Aim with your finger, hold to fire.' }, mind: 'Ten hits fill the Pulse. It clears the ground once.' },
  fives: { goal: 'Line up five balls of one colour.', how: 'Tap a ball, then a free cell it can reach.', mind: 'After a move without a line three new balls come. Do not let the board fill up.' },
  solitaire: { goal: 'Bring all the cards home by suit, from the ace to the king.', how: 'Tap a card and it goes where it can, or drag it.', mind: 'Columns go down in alternating colours. Only a king starts an empty column.' },
  python: { goal: 'Eat apples and grow as long as you can.', how: { keys: 'Turn with the arrow keys.', touch: 'Swipe to turn.' }, mind: 'Do not run into the stones or your own tail. The edges are open.' },
  rooftops: { goal: 'Run across the roofs to the door.', how: { keys: 'Arrow keys run, Space jumps. Hold it to jump higher.', touch: 'Run and jump with the buttons. Hold jump to go higher.' }, mind: 'Mind the gaps and the spikes. Jump on a sweeper to switch it off.' },
  cellars: { goal: 'Find the keys and the way out of every level. Alive.', how: { keys: 'W A S D walk, the mouse turns and shoots, 1 to 5 change the weapon.', touch: 'The stick walks and turns, a drag looks around, the buttons shoot and change weapons.' }, mind: 'Blood and monsters: for players from 16. Barrels blow up.' },
  fashion: { goal: 'Lay out an outfit for the theme before three minutes are over. Three themes, one show.', how: { keys: 'Click a piece to put it on the board, then drag it. Click it there to dye it.', touch: 'Tap a piece to put it on the board, then drag it. Tap it there to dye it.' }, mind: 'The jury wants the theme, shoes and small things too, and up to three colours.' },
  penguins: { goal: 'Bring enough penguins from the hole in the ice to the nest with the flag.', how: { keys: 'Pick a job under the field, then click a penguin. Space stops the clock.', touch: 'Pick a job under the field, then tap a penguin. Pause stops the clock.' }, mind: 'They walk straight on and turn at walls. A fall of more than three blocks is too deep.' },
  crates: { goal: 'Push every chest onto a red cross.', how: { keys: 'Walk with the arrow keys, or click a place.', touch: 'Swipe to walk, or tap a place.' }, mind: 'A chest can be pushed, never pulled. Mind the corners; any step can be taken back.' },
  salvo: { goal: 'Knock the other team off the hill.', how: { keys: 'Drag back like a slingshot and let go to fire. The arrow keys walk.', touch: 'Drag back like a slingshot and let go to fire.' }, mind: 'The teams take turns. Watch the wind. Who falls into the water is out.' },
  buggies: { goal: 'Be first after three laps.', how: { keys: 'Arrow keys drive and steer.', touch: 'Push the stick to where the car should go. Gas and Brake are on the right.' }, mind: 'Brake before a tight bend. You may push the others off their line.' },
  rotors: { goal: 'Knock out the marked targets, then land on your pad.', how: { keys: 'W A S D fly, R and F go up and down, Space is the gun, Enter a rocket.', touch: 'The stick flies, the buttons do the rest. Weapons aim by themselves.' }, mind: 'A gun that cannot see you does not shoot: keep a hill in between.' },
  ahoy: { goal: 'Take all four harbours, or be the last ship afloat.', how: { keys: 'A and D steer. Hold Space and let go to fire: longer flies further.', touch: 'The left thumb steers. Hold the gun and let go: longer flies further.' }, mind: 'Stay in the coloured water of a harbour until it is yours. Three hits sink a ship.' },
  coconuts: { goal: 'Catch every coconut that rolls down from the palms. They come faster and faster.', how: { keys: 'Arrow keys or W A S D move the basket. Q, E, Z and C jump straight to a corner.', touch: 'Tap the corner a coconut comes from, or its button under the beach.' }, mind: 'A miss costs a heart. While the crab is out, it costs only half.' },
  homeguard: { goal: 'Burglars are coming. Search the house and set traps before they climb in.', how: { keys: 'Arrows or W A S D run, E acts, 1 2 3 pick from the bag. Or click what you want.', touch: 'Tap a sign to search. Pick one or two things, then tap a dashed ring.' }, mind: 'Two things that fit together make a strong trap. Tracks in the snow show who comes where.' },
  hanoi: { goal: 'Move the whole tower to peg III, on the right.', how: { keys: 'Click a peg to take its disc, click another to put it there. Or press 1, 2, 3.', touch: 'Tap a peg to take its disc, tap another to put it there. Or drag it.' }, mind: 'One disc at a time, and never a larger disc onto a smaller one.' },
  bomber: { goal: 'Be the last miner standing.', how: { keys: 'Arrows or W A S D walk. Space lays a bomb. Then run around a corner!', touch: 'The left thumb walks, the right thumb lays a bomb. Then run around a corner!' }, mind: 'Fire goes along the corridors and gets you too. Crates hide more bombs and longer fire.' },
  volley: { goal: 'Make the ball fall into the sand on the other side. Eleven points win.', how: { keys: 'A and D or the arrows run. W, up or Space jumps. S or down dives.', touch: 'The left thumb runs, the right one jumps. Tap a side twice to dive.' }, mind: 'The ball flies off from where it meets your head. Three touches a side at most.' },
  empires: { goal: 'Build a town and take the Town Hall in the far corner.', how: { keys: 'Click people, right-click a tree, gold or a foe. Pull the land to move; Shift picks many.', touch: 'Tap somebody, then tap a tree, gold, a bush or a foe.' }, mind: 'Villagers build. Houses make room, the Barracks trains soldiers. They will come for you.' },
  kingdoms: { goal: 'Take every castle of the Lion and the Sun.', how: { keys: 'Click an army, then where it goes. Click a castle to train soldiers. Then End Turn.', touch: 'Tap an army, then where it goes. Tap a castle to train soldiers. Then End Turn.' }, mind: 'Castles bring gold every day. Leave somebody at home, and keep your hero alive.' },
  preferans: { goal: 'Bid, take the talon, and make the tricks you have promised.', how: 'Bid higher than the others or pass. Then follow suit, or trump when you cannot.', mind: 'If all pass, tricks are bad: take as few as you can. The Advice button helps.' },
  trains: { goal: 'Join the towns with rails, then keep the trains from meeting. How long do you last?', how: { keys: 'Click a piece, then a square. Click a switch to throw it, a train to stop it.', touch: 'Tap a piece, then a square. Tap a switch to throw it, a train to stop it.' }, mind: 'A train goes to the town of its own colour. Two switches make a place to pass.' },
  builder: { goal: 'Dig, collect, make tools and build on your own island. Come through the nights.', how: { keys: 'W A S D walk, the mouse looks. Left button digs, right one builds. E: bag, Q: throw out.', touch: 'Left thumb walks, right thumb looks. Hold a cube to dig, tap to build or open.' }, mind: 'Monsters come at night. Light and closed doors keep them away. Under water, mind your air.' },
  pizza: { goal: 'Bring the pizza to the house and keep to every road sign on the way.', how: { keys: 'Hold an arrow key and the car drives that way. Let go, and it stops.', touch: 'Hold an arrow and the car drives that way. Let go, and it stops.' }, mind: 'There is no clock. Look at the sign, look at the other cars, then go.' },
};
