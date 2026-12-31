# GateCape changelog

The newest version is on top. Its heading is the app's version (shown in Settings and the window title), so
raise it here for every release: 1.1, 1.2 and so on for features, 1.0.1 and so on for small fixes.

## 1.331.1 (2026-12-31)
- Inside the server, nothing to see: the first piece of the storage module (`apps/server/src/store`), the one place that knows how data is kept, so that the database can later run on several servers. The play counts of the games go through it. A test keeps new SQL out of the rest of the server.

## 1.331.0 (2026-12-31)
- For whoever runs a server: a backend can become a cluster with a name and certificates of its own. `server-setup.sh cluster init --adopt` asks for the name, makes the root key (shown once, kept on no server), the first signing key (on the first server, for root only) and a signed statement that the API serves at `/cluster`. Every certificate is a pair, classical (Ed25519) and post-quantum (ML-DSA), and both must hold. `cluster status` shows and checks all of it. Nothing that runs depends on it yet; certificates for servers and devices build on it.
## 1.330.0 (2026-12-31)
- Server: a data node is set on its card. The mirror of the files and the copies of the database each have a switch, the mirror also its limit in GB. Switching on is done at once. Switching off and a new limit make things less safe, so they take effect a day later: the card says what was asked and when it takes effect, and "Call back" drops it. Every press asks for the passkey.

## 1.329.0 (2026-12-31)
- Services on gatecape.com has five more pages: Your own server, Calls and meetings, Vault, Sign-in with passkeys and Monitoring. Like the first two, each says what the service is, who it is for, how it works, how it is protected, what works today and what is not there yet, with no dates and no prices. The home page shows all seven.

## 1.328.0 (2026-12-31)
- gatecape.com has a section Services: the parts of GateCape that can stand alone, one page for each. The first two are Cloud Storage (the Disk: works today inside GateCape) and PKI, PQC enabled (a design, nothing of it runs yet). Each page says what it is, who it is for, how it works, how it is protected, what works today and what is not there yet, and how to begin. No dates and no prices are named. The menu, the bottom of every page and the home page lead there. The home page's new part and the menu are in all nine languages; the three pages are in English for now.

## 1.327.0 (2026-12-31)
- Data nodes can be set from the admin's app Server, through the same door and passkey as its other buttons: take new files again, take copies of the database again (done at once); take nothing new, no copies of the database, another limit (done a day later, shown as waiting from the first second, told by the monitor at once, and can be called back until then). The last data node that takes files, and the last that takes copies of the database, cannot be told to stop from the app. A wish names a data node by its name only; nothing the app can ask deletes a file there. The screen for it follows.

## 1.326.0 (2026-12-31)
- Data nodes, second step: any number of servers can hold a full copy of the uploaded files. `mirror add --node <name>` gives the line for a further server; `mirror status` and the round every minute go over all of them, and one that does not answer is reported without holding up the others. Each can be told to take nothing new, be given a lower limit, and take copies of the database or not (`mirror set`); copies of the database on a second data node are opened by the same recovery key. Taking one out leaves the others running. The monitor watches every data node. An existing mirror needs `mirror add --update` once before `set` works there; everything else goes on as before.

## 1.325.0 (2026-12-31)
- Server shows each server as one card: its name, the services that run on it, and what it does for another server ("Mirrors the uploaded files of ...", "Keeps encrypted copies of the database of ...", "Adds room for the uploaded files of ..."). The main server says who mirrors it, where the copies of its database go and on how many servers each file is kept. More servers appear by themselves as they are added.
- The admin can give every server a name of their own (the pencil beside it). The staff log notes that a server was named, not the name.

## 1.324.0 (2026-12-31)
- Data nodes, first step: the database now holds a picture of all servers, which server runs which service and for whom (tables `servers`, `services`, `storage_policy`). The mirror writes its own rows there on every round: the mirror of the files with its numbers, and the copies of the database with the newest one and the last trial. Nothing works differently; the app Server will draw its cards from these rows. A name the admin gave the mirror is kept.

## 1.323.0 (2026-12-31)
- People is one place too: the tab People of Analytics. It shows every account, the apps and the activity, and pressing a person shows their apps and what they opened day by day. The app People beside it is gone; nothing it showed is lost. The folder Admin holds Server, Analytics and Moderation.

## 1.322.0 (2026-12-31)
- The servers have one place now: the app Server in the folder Admin. The app that was called Admin is "People" and shows the accounts, the apps and who uses what; its page of the servers is gone, and so is "Backend" in Settings. What only those showed is in Server: the database with its version and counts, housekeeping, and what the monitor checks.
- Server says in plain words what the nodes are: copies of the GateCape service on this server that share the work and are updated one after another, so that nothing stops. They are short rows now; the load, memory and drives of the machine stand once, above them.
- Storage in Server tells what fills a drive: GateCape's own things with their sizes, among them the disk reserved for the app PC, and how much is something else.

## 1.321.0 (2026-12-31)
- The shortest link to a profile: gcape.me/username. It leads to the same page as gatecape.app/@username. My Profile shows and copies it as soon as that address is set up and answers; until then it shows gatecape.app/@username, so a copied link always works.
- A gcape.me link in a chat opens the profile right there, like the other forms.
- For whoever runs a server: `deploy/short-domain.sh` makes the Apache site and the certificate of the short address; `server-setup.sh apply` runs it. The address only sends on, serves no page, and does not write the names asked for into its log.

## 1.320.0 (2026-12-31)
- Village: Places has a row Detail with Auto, Low, Medium and High, for how much this device draws. Low is the plainest picture for a slow computer, High the whole one. It holds for the planets behind the portals too, and stays on this device: another device keeps its own.
- Village: Auto now also notices a computer that paints only a few pictures a second, changes to the lighter picture by itself and begins with it the next time. Such a computer was not eased at all before.

## 1.319.0 (2026-12-31)
- Your profile has a short address: gatecape.app/@username. It is the first thing in My Profile, under "Your link", with Copy link and Share next to it. The long address, gatecape.app/profiles/username, keeps working.
- The short address opens the same page with or without an account, and a chat understands it like the long one.

## 1.318.0 (2026-12-31)
- The server keeps encrypted safety copies of its database (accounts, the lists of chats and their members, settings) on a second server of ours, which has no key to open them. If the first server is ever lost, GateCape can come back on another one. Privacy says so, and that what you delete can live on in those copies for up to 14 days.
- If the server ever has to come back from such a copy and does not know your latest sign-in, your device no longer erases its chats. It says so, keeps them readable and offers "Sign in again".

## 1.317.0 (2026-12-31)
- A device that is added gets everything, also when the device that approved it is put away at once. Until now, if the phone was locked or the app left right after pressing Approve, it had sent nothing yet and never tried again: the new device had the chats and nothing else, no mailboxes, no settings of the apps, no Vault, no profile photo, no older messages.
- The settings of all apps, the Vault, the calendar and the tasks now go first, before the chats are packed, which can take long.
- If the approving device was closed too soon, it sends when it is opened the next time, by itself. If it does not come back, another device of the account sends after two minutes (the settings, the Vault and the chat list; older messages only where they were chosen at the approval).
- The Vault on a device that has heard nothing from the other devices yet no longer offers "Make my Vault". It says that the Vault is not here yet and that opening GateCape on another device brings it. (Whoever has no Vault anywhere can still make one.)
- Which account: the screens "Welcome back", "Approve this device" and the approval window on the other device now name the account with its @username and address, not only the name, and the new device offers "Not this account? Sign out and choose another". Two accounts of one person with the same name could not be told apart there.
- Code editor: the files kept in it are the same on all your devices now (up to 2.5 MB each; where a file belongs on a server stays with the device that opened it there). The view the Calendar and Tasks were last set to follows as well.
- For the builders: the build now fails when an app keeps something that nobody decided on (apps/web/test/kept-everywhere.mjs): the same on all devices, or with a reason why it belongs to one.
- Code editor: a file that belongs to a server and was changed on another of your devices says so, and Save asks once before that text is written to the server. A device that hands a newly added device its things without having approved it itself sends no old messages.

## 1.316.0 (2026-12-31)
- Server, the administrator's app, has a new part "Storage": every drive of every server with how much is used, how large it is and how much is free, and what GateCape keeps there: the database, the uploaded files, the mirror of the files. A line above adds all drives up.
- The administrator has a folder "Admin" in Apps with everything that is only theirs: Admin, Server, Analytics and Moderation. Nobody else has this folder, and it is neither on gatecape.com nor a house in the village. Moderation stays in Settings as well.

## 1.315.2 (2026-12-31)
- For whoever runs the server: setting up the mirror of the uploaded files takes a short line now, and the drive is chosen on the other server, where its script shows the drives it finds.

## 1.315.1 (2026-12-31)
- gatecape.com in Ukrainian: the slogan now reads "Ворота до кращого".

## 1.315.0 (2026-12-31)
- BoomEditor imports maps from .wad files. Import (or a file dropped on the window) asks which map of the file is wanted and turns it into a map of Boom on the device: rooms, heights, light, doors and key doors, lifts, the way out, the start, monsters and items. Monsters, weapons and pictures are those of Boom; nothing but the map is read from the file.
- A map of Boom is made of cells. Where stairs became too steep for cells, or a teleporter or a moving floor led on, lifts and passages are put in, so that the imported map can be played to its end at once. A note after the import says what was carried over and what was left out.
- A file dropped on the editor is not taken while another window lies over it.

## 1.314.1 (2026-12-31)
- An old link to a game, a tool or the village at gatecape.app (gatecape.app/games/..., /tools/..., /city/) opens its page on gatecape.com in a browser that has no account. It showed the sign-in instead. With an account it opens in the account, as before.
- An old link to a page of the first site (capetown-app.site/help/, /privacy/ and the like) leads to the same page of gatecape.com, not to its home page.

## 1.314.0 (2026-12-31)
- BoomEditor: Import. The list of maps has the buttons "Import a file" and, signed in, "Import from the Disk" (they were called "Open a file" and "Open from the Disk"), and a map file (.boommap) can be dropped on the window.
- From an open map, "Import a map file" and "Import from the Disk" are under More, and a file can be dropped on the map. The imported map comes in as a new one; the open map is kept in the list.

## 1.313.0 (2026-12-31)
- Mail has moved from the folder Productivity to the folder Office, in Apps, in GateCape Village and on gatecape.com.

## 1.312.0 (2026-12-31)
- New in Apps, Media: VideoEdit, a video editor in the way of the editors on phones. Open videos, photos and music; the clips stand in a row on track 1. Drag a clip to another place, drag its ends to shorten it, cut it at the playhead, set its speed and volume.
- Track 2 lays a second video or photo over the film: small in a corner, half see-through, or as large as the picture. Drag it in the picture to move it.
- A library of thirty transitions between clips (fades, slides, pushes, wipes, a circle, a clock, zoom, spin, blur, pixels, glitch and more) and a library of twenty-eight effects for a clip (black and white, sepia, old film, video tape, glow, colour split, mirror, pulse and more), each with a small picture and a strength.
- Text: titles, captions, a name plate and a typed line that appear in several ways, credits that roll upwards, and a ticker that runs along the picture. Five typefaces, colours, a box or a line around the letters.
- Export plays the film once and records it as one video in HD or Full HD, upright, wide, square or 4:5. The video is saved to the device or the Disk, or sent to a chat. Everything is done on your device; no file goes to a server, and the film is not kept after the window is closed.
- On gatecape.com VideoEdit can be tried with no account; making the finished video asks for the sign-in.

## 1.311.0 (2026-12-31)
- Disk: a picture, a video or a sound has "Convert to another format" in its menu. It opens Convert with that file in it; the new file can go back to the Disk, and the list shows it when Convert is closed.
- Convert: "Choose from your Disk" stands at the top of the empty window, "From the Disk" beside "Add files", and "To the Disk" is a button beside Save on every finished file. Before, these were small links.

## 1.310.1 (2026-12-31)
- Enter on gatecape.com leads into the village again for everybody who has no account in the browser. It showed the sign-in instead.

## 1.310.0 (2026-12-30)
- Mail on a phone has a new list: every letter with a sign for its sender, a dot while it is unread, its subject and its first words.
- Mail on a phone: Select chooses several letters to mark as read, move or delete at once. A menu at the top looks for new letters and leads to the folders.
- Mail on a phone: at the bottom are a button for only unread letters, the search and the button for a new letter. The buttons behind a swiped letter are round.
- Mail: the list asks the mail server for the beginning of each letter to show its first words. This marks nothing as read.

## 1.309.0 (2026-12-30)
- Mail on a phone: two fingers make a letter larger and smaller, as a page in a browser. A letter wider than the screen can be made small enough to see it whole.

## 1.308.0 (2026-12-29)
- Mail: the pictures of a letter that lie at other sites can be loaded with Load pictures, for the letter you are reading. Without it nothing is loaded, as before.
- Such pictures come through GateCape's server: the sender may learn that you opened the letter, and that it was through GateCape, but not your address. Counters of one pixel are never loaded.

## 1.307.0 (2026-12-29)
- New in Apps, Development: BoomEditor, for maps of your own for the game Boom. Draw rooms from above with a pen, rectangles and fill; every floor has its height, light and look, and a stairs tool joins two of them. Put in doors with keys, gates, lifts, secret doors, ambushes, monsters, weapons and treasure.
- BoomEditor says what still keeps a map from being finished, such as a key behind its own door, and shows the place. Play starts the map at once, from its start or from any place.
- Your maps are the same on all your devices. A map can be sent to a chat, saved as a file (.boommap) or on the Disk. Every level of Boom can be opened as a beginning.
- Boom has a button that opens BoomEditor.

## 1.306.0 (2026-12-29)
- Two small open cars and three electric scooters stand scattered along the streets of GateCape Village. Come near one, get in and drive: W and S, A and D, the arrows, a gamepad or the stick on a phone. The others see you drive. Where you leave it, the next one can take it.
- An administrator who can be seen in the village floats half a metre above the ground.

## 1.305.0 (2026-12-29)
- GateCape Village: come near somebody and Talk appears over their head. They are asked first; after a yes the two of you write to each other in a small window. The talk is encrypted between your two browsers, GateCape does not save it, and it is gone when one of you leaves.
- Visitors can meet others in the village too. They are called Guest and a number, and one sees at a glance who is a guest: a traveller with a sun hat, an orange scarf and an orange pack, under an orange name. "Walk alone" keeps a visitor by themselves, and Places has "No talks with guests".
- Whoever bothers you can be blocked in the village, and reported if you have an account.
- For administrators: Analytics has the tab Village, with how many visitors and how many accounts were there each hour. Numbers only.

## 1.304.0 (2026-12-29)
- Boom looks much better: finer walls and floors with depth, coloured light with real shadows, a red evening sky, larger monsters drawn from eight sides, new weapons and an iron status bar. On a slow phone the picture gets coarser by itself, so the game stays quick.
- Boom has six new large levels in place of four small ones: Pithead, Winding house, Galleries, The crypt, The foundry and The furnace, with slanted walls, pools of slag, lamps that flicker, walls that open behind you, and more secrets. All of our own making.
- Boom has two new monsters: the Foreman with a gun of many barrels, and the Shrike, which flies and spits.

## 1.303.0 (2026-12-29)
- gatecape.com: the pages of fifteen apps are in all nine languages: Calendar, Tasks, Mail, Documents, Spreadsheet, PDFs, Disk, Vault, Translator, Weather, Chess, Sudoku, Solitaire, Mines and Snake. The pages of the other apps are in English for now.

## 1.302.0 (2026-12-29)
- gatecape.com: Help, Apps, Games, Tools and the pages of their folders are now in all nine languages too, and the menu with the flags stands on the pages of the apps as well. The page of a single app is still in English, and so are the apps themselves.

## 1.301.0 (2026-12-29)
- A new app in Office: Slides, for presentations. Eight themes and eight layouts, text with lists, colours and links, pictures, shapes, lines and arrows. Things catch on the middle and the edges, and every step can be taken back.
- Slides shows a presentation on the whole screen, on a computer, a tablet or a phone: with a press, a swipe, the arrows or a presenter. Notes are not shown, and a slide can be left out.
- Slides opens and saves presentation files (.pptx), makes a PDF, and works with your Disk. In a chat it goes without your notes and the slides you left out, unless you say otherwise. You are told what of a file could not be kept.
- Your presentations are the same on all your devices, sent end-to-end encrypted. On gatecape.com Slides can be tried, and what you made there comes along when you sign in.

## 1.300.0 (2026-12-29)
- The photos, videos and files of your chats, sent and received, now come to your Disk by themselves, into the folder Attachments. It starts when you open the Disk once, and then also takes what your chats got in the last 30 days. The Vault is not asked for this, and nothing is uploaded a second time.
- Left out are view-once and disappearing messages, voice and round video messages, stickers, public channels, files over 100 MB and requests you have not accepted. A message deleted for everyone also leaves the Disk, unless you renamed or moved its file. Attachments takes up to half of the Disk. You can switch it off in the Disk.
- My Profile shows how large your Disk is and how much of it is used. Only you see it, and a press opens the Disk.
- The Disk and FM ask before they save a file from a chat that can run a program.
- Fixed: a newly linked device took a message request you had not accepted for an accepted one. Now it stays a request there, and accepting it on one device counts on the others.

## 1.299.0 (2026-12-29)
- Projects, a new app in Apps, Development: everything that belongs to a project in one place. Dev and Prod have their own servers, VPN, databases and web addresses; what they share, such as the Git repository or a development server, is there once.
- Projects: a new server, VPN profile, database, repository, check or test suite is written down right there, one time, and is in the SSH client, VPN, DB, Git, Monitor and Tester too. What you have already is added with a press.
- Projects: a press opens the terminal, the files, the database or the repository. A new server of an environment goes through that environment's VPN by itself.
- Tests in Projects: a suite of the Tester runs against Dev or Prod with the values and secrets of that environment, and shell commands on a server count as tests too. The last result is kept for each environment. Before anything runs on Prod you are asked. A command that was written or changed on another of your devices is shown as a whole before it runs.
- What belongs to an environment shows its name and colour in the SSH client, DB, VPN, Git and Monitor. Prod is red, also across an open terminal and database.
- Passwords, keys and tokens of a project are only in your Vault.
- Fixed in Monitor: the look inside a server behind a VPN did not go through that VPN.

## 1.298.0 (2026-12-29)
- GateCape Village: every house now looks like its folder. Games is a palace of toys with a giant gamepad on its roof, Productivity a factory with smoking chimneys, Office an office block, AI a laboratory, Development a hall of servers, Media a cinema, Music a concert hall under a grand piano, Business a bank with a dome, VR a giant headset, Tools a carpenter's box. The doors are where they were.
- Fixed: in the village the small scroll at a game's door stayed after you had opened the game and only read its rules.

## 1.297.0 (2026-12-29)
- FM opens the files of your PC. Choose PC in the menu of places (Alt+F1, Alt+F2): F5 then copies between the PC, your Disk, your servers and a folder of this computer, so a program that was built on the PC goes to a server in one step. F4 edits a file there. PC is for administrators for now, as before.
- PC: "Install Java and Maven" installs the version of Java you choose (8, 11, 17, 21 or 25) in a new terminal.
- Fixed in PC: it did not turn itself off half an hour after its last terminal was closed, only after three hours without a key pressed.

## 1.296.0 (2026-12-29)
- Apps, Tools has a new app for the administrator: Server. It shows at a glance whether everything works, and then the load, memory and disks, every API node with its version, connections and time since its start, the database, Redis, calls, the monitor and the mirror of the files, and the last alerts. It refreshes itself.
- The administrator can restart a node, the calls or the monitor there, take a node out and bring it back, and have more or fewer nodes. Every press says first what it will do, asks for the passkey and is written into the staff log. The last working node can't be taken out.

## 1.295.0 (2026-12-29)
- FM works with servers. Each panel now has a place of its own: your Disk, a server over SFTP, or a folder of this computer (in Chrome and Edge). Alt+F1 and Alt+F2 open the menu of places for the left and the right panel; Shift+F1 and Shift+F2, or a press on the panel's title, do the same.
- FM: add a server with its address, user and password or key. The password goes into your Vault. The servers are the same as in the SSH client. The key of a server is shown before any password is sent.
- FM: F5 and F6 copy and move between any two places, F2 uploads, F7 makes a folder, F8 deletes, and F4 edits a file on the server and saves it in its place, with its rights kept. A file that somebody changed meanwhile is not written over without a question.
- FM: whole folders can be dropped into a panel, not only files.
- Fixed in FM: with an unsaved text open while the Disk was let go, the keys of the editor did nothing until the next press on it.

## 1.294.0 (2026-12-29)
- gatecape.com speaks nine languages: English, French, Spanish, German, Italian, Ukrainian, Arabic, Hindi and Chinese. A menu with flags stands at the right of the header, at the left in Arabic, which reads from right to left.
- Each language has addresses of its own, such as gatecape.com/de/, so search engines find them too. The first visit offers the language of the browser once; the choice is remembered in that browser only.
- The first pages are the home page, the Specification behind "What is it?", Messenger, Support and the pages about open source, post-quantum encryption and secure calls. A page that is not translated yet opens in English.

## 1.293.0 (2026-12-29)
- Uploaded files (photos and files in chats, the Disk) can have a second copy on another server of ours, encrypted as they are. If a drive breaks, they come back from there. What you delete is gone from the copy seven days later, after a very large deletion some weeks later; Privacy says so.

## 1.292.0 (2026-12-29)
- gatecape.com: "What is it?" under Enter leads to a new page, Specification. It tells what GateCape is, everything for work and everything for rest, and that it is open source, with every app in it.
- The same page is the whole technical description: the protocols, how chats, calls, files, the Vault and the Disk are encrypted, how Mail, SSH, VPN, DB and Git reach other servers, which files the tools open, what the server knows and what is not end-to-end encrypted. It was a part of Help before; old links lead to it.

## 1.291.0 (2026-12-29)
- A second hidden portal in GateCape Village leads to a kind planet: a green morning with a rainbow, islands in the sky, a great old tree with lights and round creatures that hop beside you.
- There you build a house of your own. Take a free plot and put it together piece by piece, 48 kinds in 16 colours: walls, roofs, windows, doors, furniture, floors and a garden. Two presses lay a whole row or the walls of a room. If you like, begin with a ready cottage or tower and change it. Everything is saved by itself.
- Everybody can walk through all houses, also without an account. You decide whether the board shows your @username. Houses stay while their owners are away.
- A house can be reported; moderators see it as it was at that moment.

## 1.290.0 (2026-12-29)
- Fixed: a profile photo that came with your Google sign-in was shown to you, but some of the people you chat with saw only a letter. It now goes to them end-to-end encrypted, like a photo you choose yourself, and only to those your privacy setting allows.
- If you wrote a line about yourself or a date of birth earlier and never chose a photo, your own picture is now a letter too, as others see it. "Use My Sign-in Photo" in My Profile sends the picture.
- After Remove Photo nobody gets the picture of your sign-in any more, neither in chats nor in Browse.
- Fixed: somebody who started over on a new device did not get the photos of the people in their chats of two again.

## 1.289.0 (2026-12-29)
- Apps has a new folder, Office. Documents and Spreadsheet have moved there from Productivity, on gatecape.com too. Their addresses are the same as before.
- GateCape Village has a house for it: the Office, with a page and a chart on its roof and a screen beside the door. Some of the other houses stand at new places in the streets.

## 1.288.0 (2026-12-29)
- The page of every game and tool on gatecape.com says how many people have it in Favorites. The number is renewed once a day and shows nobody's name. App Use in Settings switches your part of it off.

## 1.287.0 (2026-12-29)
- Apps: every game and tool has a star. The ones you give a star are in Favorites, a new folder at the very beginning. It appears with the first star and goes with the last.
- Your stars are the same on all your devices, sent end-to-end encrypted.

## 1.286.0 (2026-12-29)
- The other planet looks far richer: wet stone and standing water that mirror the two suns, thick grass and ferns that bend round you, moss, mist, and on a computer shafts of light and a soft glow. Its deer have a proper body now. Phones get a lighter picture of the same place.
- When the way through the portal takes longer, it says how much has arrived.

## 1.285.0 (2026-12-29)
- Mail on a phone: swipe a letter to the left for Read or Unread, Star, Move and Delete.
- Mail: a deleted letter goes to the trash after a few seconds, and until then Undo brings it back.

## 1.284.0 (2026-12-29)
- "Choose a password", where Mail, the SSH client, DB and Git take one from the Vault, has a plus: type a new password there, it is kept in the Vault and used at once.
- If the Vault shuts itself while you look through that list, it asks again instead of failing.

## 1.283.0 (2026-12-29)
- Builder: play together. While you play, press Friends and choose a chat: it gets a card with a Join button, and up to three others come to your island. You see each other walk, dig and build on the same island.
- From a group you let each person in yourself, with one press and without leaving the game. In a chat of two your friend comes straight in.
- The island stays yours. You decide whether guests may dig and build and whether they may open your chests. You can put somebody out, block or report them, and take back what one of them did.
- After a visit the menu offers to put the whole island back as it was before the others came.
- Whoever visits has a bag of their own there, which waits for the next visit. The game's chat and voice call work on the island too.

## 1.282.0 (2026-12-29)
- Mail: "Add a mailbox" asks first where the mailbox is: Microsoft, Google or Other. For Microsoft (Outlook, Hotmail, Microsoft 365, also with a domain of your own) type the address and press "Sign in with Microsoft": no password, no servers.
- Mail shows folders as a tree. A folder with folders inside is one row that opens and closes, at any depth, and stays as you left it on all your devices. Gmail's own folders stand under Inbox without "[Gmail]".
- Mail on a computer: drag the borders between the folders, the list and the letter to make a column wider or narrower. A double click brings the usual width back.
- Tools in Apps have a button beside the X that fills the whole window of the browser, and brings the tool back. Each tool keeps its own choice, on all your devices.
- Fixed: in the Vault's question for the number on the other device, the words lay on the frame of the field. In "Choose a password" long names lay over the next row.

## 1.281.0 (2026-12-29)
- Fixed: a message could show the tick although nobody got it. It happened when the other person had deleted the chat before, or when their app had to be opened once before a new chat could reach it. Now the person is brought back into the chat first, and if that has to wait, the message keeps its clock, says "Not sent yet" and goes out by itself.
- Whoever deleted a chat and is written to again gets it as a new chat, empty, and as a request if they don't know the person. Somebody they blocked still can't come back.
- From "Message" on a public profile each step now says where you are: first who you are, then "Nothing sent yet" in the open chat, then "Sent to" and the name. If the chat can't be opened, it says that nothing was sent, and "Try again" leads into the chat.

## 1.280.0 (2026-12-29)
- Ten coins lie on the other planet every day, always in new places. Walk over one to pick it up. Whoever is there finds their own, so nobody takes yours.

## 1.279.0 (2026-12-29)
- GateCape has coins of its own. A game you win gives one coin, up to three a day from each game and twenty a day in all. In games that only ever end, beating your own best counts as a win.
- A place in the top ten of a hall of fame gives a little chest with 20 coins, and another one when you climb higher than ever before in that table, up to three chests a day. Places you already hold are paid once.
- The coin and the chest appear on the screen when you win them. You see how many coins you have in Settings.
- Your public profile shows your coins as a step, such as 50+, renewed once a day. My Profile has a switch that hides it, and one that shows the exact number.
- Coins cannot be bought, paid out or given to others.
- Leaving the halls of fame keeps your coins.

## 1.278.0 (2026-12-29)
- GateCape Village has an info point on the square: a notice board that says what this world is, what is encrypted end to end and what is not.
- The portal to the other planet moved away from the square and is hidden now. Neither the map nor Places tells where it is.
- Now and then a fox, a hare, a cat or a hedgehog wanders through the village, and birds fly over or come down for a while.

## 1.277.0 (2026-12-29)
- Builder has more islands. From the beach you see the nearest ones on the horizon: Palm Ring, Fire Mountain, Ice Island, Green Forest, Stone Needles, Mushroom Island, Red Dunes and the Old Village. Each looks different and has its own ground, plants and animals. There are eighty on the chart.
- Builder: a boat, made of eight planks beside the workbench. Put it on the water, get in and row; a small chart shows where you are and where home is. What you build stays on every island.
- Builder: fourteen kinds of buildings to find: huts, houses, huts on stilts, wrecks, towers, lighthouses, mines, a temple, a pyramid, a windmill, igloos, a fort, rings of stones and mushroom houses. In each kind other things lie in the chests.
- Builder: new cubes and things from the islands, such as black rock, embers, ice, marble, coral, gold, an ice lantern, banners, anchors and vases, and coconuts and bread to eat. All cubes are there in Free building too, where you can also fly to the other islands.
- An island you already have stays exactly as it is; the others lie around it. A new game has buildings on its first island too.

## 1.276.0 (2026-12-29)
- New in Apps, Games, Create and learn: Fashion, an outfit game. You get a theme and three minutes, pick from 110 clothes, shoes, bags, jewels, hats, hair and more, dye them in 22 colours and 7 patterns, and lay the outfit out on a board. The jury says how well it fits the theme, whether it is complete and whether the colours go together. Three themes make a show.
- Fashion: Dress freely has no clock and no jury. The outfits you like go into a lookbook and can be saved as a picture. Everything in the wardrobe is there from the start; there is nothing to buy.
- Fashion: a challenge gives a whole chat the same three themes. The hall of fame takes the points of a show. Your best show and your lookbook are the same on all your devices.
- Fashion: outfits kept on two devices, also while one had no connection, stand together in one lookbook.
- gatecape.com/apps/games/fashion/ has the game to play.

## 1.275.1 (2026-12-29)
- Sticker maker: a picture that is larger than its sender says is shown as a file. All stickers together take up to 60 MB on a device. The window does nothing while the app is locked.

## 1.275.0 (2026-12-29)
- New in Apps, Media: Sticker maker. Choose a photo, and what it shows is cut out of its background on your device; the photo goes to no server. Correct the edge with a brush, or cut out a circle, a square, a heart or a star. Add words and emoji and an outline.
- Your stickers are kept in packs, are the same on all your devices, and stand at the top of the emoji panel of every chat. A sticker lies in the chat by itself, with no bubble around it; an older version of the app shows it as a photo.
- A sticker somebody sent you: press it long, and "Add to my stickers" makes it one of yours.

## 1.274.0 (2026-12-29)
- Games on a phone held sideways: the field takes the whole height of the screen. The name, the numbers, the hints and the buttons stand in columns to the left and right of it. This holds for Bricks, Chess, Checkers, Reversi, Numbers, Mines, Sudoku, Maze, Blocks, 3D Blocks, Honix, Paratrooper, Lines, Solitaire, Snake, Treasure, Artillery, Runner, Boom and Helicopter.
- Held sideways, Runner, Boom and Helicopter have the walking and flying controls under the left thumb and the rest under the right one.

## 1.273.1 (2026-12-29)
- The other planet has no more animals on many thin legs. Calm giants with a long neck and a small garden on their back walk there instead.
- Fixed: Enter on gatecape.com led everybody to the public village, which does not know your 3D person. If you have an account in this browser, it now opens the village of the messenger, where you are yourself.
- Fixed: whoever had seen you in GateCape Village went on seeing your old 3D person after you changed it. A change made on another device now shows at once too, and a new device no longer replaces your figure with the standard one.
- With several accounts in one browser, each has its own 3D person and its own choice to hide from others. Signing out removes the 3D person from the browser.

## 1.273.0 (2026-12-29)
- Builder has the bag people know from such games: a grid of places with stacks and their numbers, the bar as its lowest row, and making things in the same window. Drag things about, or tap one and then a place. The right button takes half, Shift sends a stack over. Chests have places too.
- Builder: Q throws out what you hold, Shift and Q the whole stack. On a phone drag it out of the window. What lies on the ground is picked up by walking over it.
- Builder: hens, sheep and penguins can be hit. They squeak and run, and beaten ones leave meat, feathers, wool or fish. New ones come after a while. Meat and fish are cooked in the kiln, and feathers make a bed.
- Builder: wood takes longer to break, and everything harder longer still. Bare hands only break stone to dust: the first pick is now made of wood.
- Builder: picks, swords and shields lie in the bag, wear out and break. The line on them shows how much is left, and better ones last longer.
- Builder: eight hearts and eight signs of food. Under water the air runs out. Who is hungry is told where food is.
- Builder: mushrooms grow only on earth and grass.
- Builder fills the whole window on a computer. U, or the button at the top, makes it the full screen.
- Islands people already have stay as they built them, with everything in the bag and the chests.

## 1.272.0 (2026-12-29)
- My 3D person: you choose a man or a woman. A beard, hair or clothes no longer change the body or the height. A person you already made keeps the body it had.
- People in GateCape Village move more like people: they put weight into a step, lean into a run, take small steps when they turn, breathe, shift from one foot to the other, look about, blink and smile now and then. Faces are friendlier and hands hang loosely.

## 1.271.0 (2026-12-29)
- GateCape Village: at the door of a game or tool you have never opened, a small paper scroll says what it is. The door opens as before, and the scroll goes when you walk on or have opened the app, on all your devices.
- On a computer A and D step to the left and to the right, and the mouse looks around. The arrow keys go on turning.
- Fixed: pressing "To the village" twice on the other planet led back to the planet.

## 1.270.0 (2026-12-29)
- GateCape Village has a portal, a ring of old stones beside the square. It leads to another planet with two suns, trees that curl, mushrooms as high as houses and strange animals. It is a little scary there, but nothing hurts you. A portal and a button lead back.
- People who are there together see each other, and the map of the village tells who has gone.
- Shadows of people move with their steps.
- On a device that cannot keep up, the village lowers the sharpness of its picture by itself, so that walking stays smooth.

## 1.269.0 (2026-12-29)
- GateCape Village has a map: small in the corner, large when you press it. In your account it shows everybody you meet there and where each one is, live, with a list in words. Somebody who hides from others is not on it.
- Press a house on the map to see what is in it, or any other place to walk there.

## 1.268.0 (2026-12-29)
- Sign in with your name and Face ID, your fingerprint or the PIN of your device. There is no password, and the server never has one. Google, Microsoft and ORCID stay.
- Message on somebody's profile page: type your name, confirm, and the chat with them opens.
- When the page was opened inside another app, where signing in does not work, a button leads to the same profile in Safari or your browser.
- A recovery key for the day every device is lost: made on your device, shown once, and the server keeps only its hash.
- A new account made this way writes first to five people a day during its first three days, and the people it writes to see that it is new.
- Settings, Passkeys: such an account cannot remove its last way in, and every device says when a passkey was added or removed. Its name is changed in Settings.
- Passkeys of accounts that had none now belong to gatecape.app. Older ones go on working: "Use an older passkey" on the sign-in screen.

## 1.267.0 (2026-12-29)
- When you are signed in, the browser no longer translates chats, names, calls or tools with your own things, such as Mail, the Vault and Documents: a browser's translation sends the words on the screen to the browser's maker. Games you play alone, the list of apps, Cars, Math and Tuner can still be translated. So can gatecape.com, except for documents and passwords in the tools you try there.

## 1.266.2 (2026-12-29)
- Fixed: with the browser's translation switched on, as Chrome on Android offers it, Preferans went blank in the middle of a deal. The same could happen anywhere in GateCape and on gatecape.com. Translated pages now go on working, and words that change are translated again.

## 1.266.1 (2026-12-29)
- gatecape.com, Help: the part about GateCape in the terminal shows both ways to use it, the full screen and plain lines, with pictures of the program, and has a list of what to do when something is wrong.
- GateCape in the terminal 1.3.0 carries the new name. A command in a script no longer makes your other devices send their settings, and a chosen message is marked across the whole line.

## 1.266.0 (2026-12-29)
- Apps, Development has PC, for administrators first: a small Linux computer of your own on the server, with a terminal and root, so that you can install packages and run things. What you install stays. Up to four terminals; they go on when you close the window or the phone sleeps, and show their last lines when you come back. It turns itself off 30 minutes after the last terminal was closed.
- PC runs on the server, so it is not end-to-end encrypted. The window says so before you start.
- Server: `server-setup.sh pc on` prepares it, `pc off` stops every machine at once. Off until then.

## 1.265.0 (2026-12-29)
- FM, a new tool in Productivity: a file manager with two panels side by side for the files on your Disk. F5 copies to the other panel, F6 moves or renames, F7 makes a folder, F8 deletes, F2 uploads and F9 downloads. Every key has a button too, and Alt with a number stands for an F key.
- FM: type the first letters of a name and the cursor goes there. Mark several files with Space, the right mouse button or a long press. Sort by name, type, size or date, in columns or with details; the choice is the same on all your devices.
- FM: F3 shows texts, pictures and the bytes of any other file, F4 edits a text file.
- FM on a phone: one panel at a time behind two tabs, both when the phone lies on its side.
- gatecape.com: a page for FM, with example files to try it.

## 1.264.2 (2026-12-29)
- Empires: hold the left mouse button and pull the land to move the map. To choose several people, hold Shift while pulling a frame round them, or press Frame first.

## 1.264.1 (2026-12-29)
- gatecape.com: shorter words on the pages of the games and tools about what an account adds.

## 1.264.0 (2026-12-29)
- DB: edit a table right in its grid. Press a cell twice and type; Enter, Tab and the arrow keys work as in a spreadsheet. Changed cells are marked, "Add row" and "Delete row" wait in the same way, and nothing reaches the database before you press Save (or Ctrl+S). "Drop changes" takes all of it back.
- DB: a Save goes in completely or not at all. If the database refuses something, you see its own words, the row is marked, and your changes are still there. A cell that somebody else changed meanwhile is not overwritten: DB says so.
- DB: turning a page, sorting, another table, going back or closing DB with unsaved changes asks first.
- DB: a table with no primary key can only be read, and says why. Long texts and texts with several lines open in a window of their own; a cell that is shown cut can be loaded whole.
- DB: add columns and change them in the Structure of a table: name, type, length or precision, NOT NULL, default and comment. The exact SQL is shown before you press Save, with a word of care where it can lock a large table.
- gatecape.com: the example database can be edited in the same way, to try it. Saving asks you to sign in.

## 1.263.0 (2026-12-29)
- gatecape.com: every game and every tool has a page of its own that tells what it is, with screenshots, how to start, a specification and answers to common questions. The app opens over it only at the press of Play or Try, and closing it leads back to the page.
- gatecape.com: addresses use the names people see: gatecape.com/apps/tools/vrchat/, gatecape.com/apps/games/snake/. Every folder has a page too, such as gatecape.com/apps/vr/ and gatecape.com/apps/games/puzzles/. All earlier addresses lead to the new ones.
- gatecape.app opens a game or a tool by the new names as well, such as gatecape.app/apps/tools/spreadsheet/.

## 1.262.0 (2026-12-29)
- Git: your own git server may have a certificate that ran out, is for another name or was signed by the server itself. Git shows it to you with what is wrong and its fingerprint, before anything is sent. If you accept it, it counts for that one server only; if the server shows another one later, the connection stops. Accepted certificates are listed under Accounts, where you can forget one.
- Git: sign in to your own server with a user name and a password as well as with a token. Spaces and letters of any language are fine. If a clone needs an account, one press opens the form with the server filled in and brings you back.
- An X at the top right on every page of Git, the SSH client, VPN and Contacts closes the tool in one press; the arrow at the left goes one step back. If something you typed is not saved, or a clone is running, the X asks first.

## 1.261.0 (2026-12-29)
- Server: more API nodes. `server-setup.sh node local <count>` runs further ones on the same server, `node add <name>` prints one line that turns another server into a node over a private encrypted link, and `node remove <name>` takes it out again and cleans up there. Requests are shared out among all nodes, and an update no longer interrupts the service once there are two.
- Server: the limits of the SSH, Mail and VPN lines and what the monitor knows are the same on all nodes. Redis asks for a password.

## 1.260.0 (2026-12-29)
- DB: an SQL field in the open table. It holds the statement of the rows you see; write any SQL of your own there, press Run, and the result stands in the place of the rows. One press leads back to the table.
- DB: the entry at the left for longer work, with statements you keep, is named "SQL" now (it was "Statements").
- DB: a pager. First, previous, next and last page, the number of the page among all pages (type another to go there), and 50, 200 or 1,000 rows on a page, the same on all your devices. Tables of up to about 200,000 rows are counted by themselves; for larger ones, views and rows with a condition, "last page" counts first.
- DB: the results of your own SQL have pages too, up to 50,000 rows instead of 1,000. They are held on your device, so turning a page never runs your SQL again.
- DB: a connection through an SSH tunnel asks for the Vault once, for the SSH server and the database together. The same for a server behind a VPN in the SSH client and the Monitor.
- DB: an X at the top right closes DB and its connection in one press.
- gatecape.com: the example database has the SQL field and the pager.

## 1.259.3 (2026-12-29)
- gatecape.com and the home page speak of GateCape alone: what it does and how it protects you.
- Invite: copy your link, send it by email, or press Share to choose any app on your device.

## 1.259.2 (2026-12-29)
- Cars is in the folder AI now, beside MultiAI. Its address stays the same.

## 1.259.1 (2026-12-29)
- The window's title is simply "GateCape" from the first moment, in the browser, the installed app and the Windows program. The long title for search engines no longer shows while GateCape loads.

## 1.259.0 (2026-12-29)
- New in Apps, Life: Cars, a library of 10,600 car models of 670 makes, from the first motor cars to this year's. Find a make or a model, or look through a make. A car shows when it was made, its body and class, what it runs on, its sizes and weight, and which model came before and after it, with the way to its page on Wikipedia.
- Which car is this? Take or choose a photo, and Cars names the five most likely models. The photo is looked at on your device, after one download of 49 MB: it goes to no server and is not kept. It is a guess: in our tests the right model was among the five in about seven photos of ten.
- Mark cars as yours: "My cars" is the same on all your devices.
- gatecape.com: Cars is listed and its library can be looked through there. Naming a car by its photo and a list of your own ask you to sign in.
- The facts are from Wikidata and Wikipedia; they can have gaps and mistakes.

## 1.258.0 (2026-12-29)
- gatecape.com: Privacy and Support are linked at the foot of the pages of Apps, the games, the tools and the village as well.
- gatecape.com, Privacy: the short summary on top also names the count of visits and of the apps you open and when, and where to switch the second off.

## 1.257.3 (2026-12-28)
- Coconuts: the second character dances like a person now. She stands upright in a beach skirt, steps from foot to foot to the left and to the right with her arms crossed over her head, and her hair and the cloth swing along.

## 1.257.2 (2026-12-28)
- Coconuts: a better victory dance for the second character. She steps to the left and to the right with her arms up and lightly crossed over her head, turns once and ends with a hop.

## 1.257.1 (2026-12-28)
- VR chat: 3D view can be pressed as soon as the room is drawn. Pressed before that, it did nothing.

## 1.257.0 (2026-12-28)
- Food has a clear list of meals: what you ate together stands as one meal with its time and energy. "All meals" shows them by day, the newest first.
- Food: open a meal to change its day and time, add to it, change one of its entries or delete it. An entry can move to another day or time too, and what you type can be for another time than now.
- Food: a photo's own day and time become the meal's, else the ones printed on the receipt. If there are none, Food asks. Only the date is read from the photo, never the place.
- Food on the iPhone: the time stays inside the window, and Delete and Save stay in sight above the keyboard. While you look for another food, the present one stays named.

## 1.256.0 (2026-12-28)
- A new folder in Apps: AI. Its first app is MultiAI: Claude, ChatGPT, Gemini, DeepSeek and others sit in one chat and answer you and each other. Ask for one round, where everybody speaks once, or let them talk freely until you press Stop; put in a word whenever you like, or ask only one of them.
- MultiAI: up to six AIs in a chat, each with its own model, role, orders and sign. A chat has a character: a round table, a debate, a check of your work, ideas, a problem to solve, an explanation, or rules of your own. PDFs, Word files and texts can be put in; formulas, tables and code are drawn; a talk is saved as Markdown or JSON.
- MultiAI works with your own keys, which lie in your Vault. A question goes from your device straight to the companies of the AIs in the chat, and each charges your key. Any other service that speaks the way of OpenAI, such as OpenRouter or a server of your own, is reached over an encrypted line through our server, which can read nothing of it. The Privacy page says so.
- Chats, AIs and talks are the same on all your devices.

## 1.255.0 (2026-12-28)
- New app in Development: Git. Clone a repository from GitHub or another git server into a folder on your Disk, change its files in the Code editor or any other app, see what changed line by line, commit, push and pull, on a computer or a phone.
- Git: branches, the history with the changes of each commit, and a pull that joins your work with that of others. Where both changed the same lines it shows both versions, and nothing of yours is written over.
- Git: sign in to GitHub with a token for only the repositories you choose, or with an SSH key made on your device. Tokens and keys stay in your Vault; GateCape's server passes the encrypted connection on and can read neither them nor the code.
- Git: download a repository as a real clone into a folder of your computer (Chrome and Edge) or as a ZIP file.
- gatecape.com: a page for Git with an example repository to look around in; the Privacy page and Specifications name it.

## 1.254.1 (2026-12-28)
- PDFs: while you draw on a page, one finger only draws and nothing scrolls, also on the iPhone. Two fingers move the pages and size them without leaving the drawing. The field for the signature holds still under the finger too.
- PhotoEdit, and drawing on a photo before it is sent: the same, and a second finger on the picture no longer adds to the line.

## 1.254.0 (2026-12-28)
- GateCape Village has a new look: stone setts, tiled roofs, timbered houses, grown trees and flowers, long shadows of a low sun. The houses stand along small streets now, with a fountain on the square and a lake with ducks.
- Every folder has a house that shows what is in it: Games with chess pieces, dice and rooks, Development a brick works with cogwheels, Media a cinema, Music with piano keys, Productivity a town hall whose clock tells the time, Business a bank, Life a thatched cottage, VR a glass dome, Tools a smithy.
- People in the village and My 3D person in the profile have natural proportions, real hair and clothes, and walk like people. The look you chose stays.
- Phones and headsets draw a lighter version of the same village.

## 1.253.0 (2026-12-28)
- Vault: search inside a text file. Press Show and type in "Search in this file": every match is marked, the arrows or Enter go to the next one, and you see how many there are. The search stays on the device and is forgotten when the text is hidden
- Vault: a text file no longer closes while you read it. It hides after three minutes in which you did nothing (it was 30 seconds, reading or not); scrolling and searching count as use. When you go to another app and come back in that time, the text is there at the same place. Passwords and keys still hide after 30 seconds.
- Vault and App Lock: scrolling counts as use for the lock, too.
- Vault: if it locks by itself while you change an entry, what you typed is there again when you open it, and you come back to the same entry. Until then it is sealed like the rest.

## 1.252.0 (2026-12-28)
- Analytics has a new page, People, for the admin: each person, which games and tools they open, when and about how long, day by day. Never what is in an app.
- The Privacy page tells it, under "Which apps you open". In Settings, Privacy and Security, App Use everybody sees their own list and can switch it off, which deletes it at once. Settings, Privacy and Security also leads to the Privacy page.
- Of games and rooms for several people only the day is kept, so that nobody sees who plays with whom. While this is on, a visit in Analytics ends with the sign-in.
- Needs the server apply, and is switched on there once the Privacy page is live: `server-setup.sh appuse on`.

## 1.251.1 (2026-12-28)
- DJ: a very long recording that does not tell its length is refused at once, before it fills the memory.

## 1.251.0 (2026-12-28)
- DJ, a new app in the folder Music: two decks with records you can hold and turn, a mixer with a crossfader, three tone knobs, a filter and a volume for each deck. It plays your own music files from the device or your Disk, and four tracks of our own lie ready to try. Your music stays on your device.
- DJ finds the tempo and the beat of a track by itself; press the BPM to correct it. Sync brings the other deck into the same time and keeps it there, and Mix goes over to the other track by itself. Keep the key: a track that plays faster does not sound higher.
- DJ: eight cue points for each track, loops from a quarter of a beat to 32 beats, echo, reverb, flanger, gate, crush, reverse, brake and echo out, and eight sounds to play into the mix. With a splitter cable you listen to the next track in your headphones.
- DJ: record your mix and save it on the device or your Disk. Cue points and settings are the same on all your devices; of a track itself only a fingerprint is kept, not its name.
- gatecape.com/tools/dj/: DJ can be tried without an account; recording needs one.

## 1.250.0 (2026-12-28)
- Analytics has a new page, Attacks, for the admin: refused sign-ins, searches for holes, request limits that were reached, and tries at the server's SSH port, per hour or day, against a usual day. Numbers only.
- The support account's devices get one notification when far more requests than usual are refused.
- The addresses behind very many refusals can be shown too, for 14 days, once that is switched on at the server: `server-setup.sh attackers on`. The Privacy page says so.
- Needs the server apply.

## 1.249.0 (2026-12-28)
- New in Apps, Tools, for the admin only: Analytics, our own in place of Google Analytics. Who is here now, visitors per day against the days before, the sites and campaigns they come from, country, language and device, the pages and apps they open, how far they get (a game opened, played, the sign-in, a new account), the last thing before they left, and visits step by step. Press a source or a country to see only its visits.
- Visits are counted by our own server, with no cookie, and no name, account or network address is kept with them. A browser that asks not to be tracked is not counted. The Privacy page tells how it works.
- Needs the server apply, and is switched on there: `server-setup.sh visits on`.

## 1.248.0 (2026-12-28)
- GateCape Village: an administrator walks with a golden aura, so that everybody knows who it is, and sees everybody who walks there: the people of all rooms, visitors of gatecape.com as pale figures with no name, and those who hid from the others as a shadow on the ground.
- Village: "Walk unseen" is now "Hide from others", which says what it does: the others who are here do not see you, an administrator sees a shadow with no name and no figure. If you chose "Walk unseen" before, you stay hidden and your place is told to nobody until you choose again.
- The village on gatecape.com tells our server where a visitor walks, without an account and without writing it down; it is kept for some seconds. The Privacy page says so.

## 1.247.0 (2026-12-28)
- One Disk for all apps: Documents, Spreadsheet, PDFs, PhotoEdit, Convert and the Code editor open files from your Disk and save files to it, eBook opens books from it, and Mail attaches files from it and saves attachments to it. "Open from the Disk" and "Save to the Disk" stand beside the files of the device.
- Saving to the Disk: choose the folder, or make a new one, and the name. A file of the same name is replaced only when you say so; otherwise both stay. An app shows only the files it can open.
- The Vault asks once for the key of the Disk, and the app lets the key go when you close it, when GateCape locks, or after ten minutes in which nothing was opened or saved there.
- Code editor: "Save to the Disk" asks for the folder now.
- gatecape.com: Specifications, the home page and the page of Disk say which apps use it.

## 1.246.0 (2026-12-28)
- Coconuts: whoever has a date of birth on their profile that says 18 or more can choose a second character, before a game or in a pause. She catches bottles, cries over a broken one and has a dance of her own. The rules, the results and the halls of fame are the same; the choice goes along to your other devices.

## 1.245.0 (2026-12-28)
- Volleyball: whoever has a date of birth on their profile that says 18 or more can choose a style: Classic, the pixel beach, or Beach, a painted one with two beach volleyball players who run, dive and reach for the ball. It works against the computer and in a match for two, where everyone sees their own choice. The match itself is the same.

## 1.244.0 (2026-12-28)
- Coconuts: whoever catches 50 or more sees the monkey dance on the beach at the end, to a summer tune of its own, before the number is shown. A tap skips it.

## 1.243.0 (2026-12-28)
- Coconuts has a new picture: a painted beach under the flat mountain, leafy palms with bamboo chutes, and a monkey in a red shirt. It follows the coconuts with its eyes, stretches for the upper chutes, smiles at a catch and is sad after a miss. Morning, afternoon, evening and night each have their own light.
- Coconuts: a missed coconut is a loud "NOOO!!" now.

## 1.242.0 (2026-12-28)
- VR chat: depth without a headset. "3D view" shows two pictures side by side, one for each eye. Relax your eyes as if you looked far behind the screen, or cross them, and the room and the people in it have depth; a cardboard viewer works too. Two dots over the pictures help to find it, and a slider sets how large the pictures are.
- VR chat: when somebody stands in the room as a figure in 3D, by a Kinect or a camera, whoever has no headset is told once that 3D view shows them with depth.
- VR chat and gatecape.com/tools/vr/: "How to start", step by step: with only a phone or a computer, the 3D view, a VR headset, Kinect v2 (Xbox One) and Kinect v1 (Xbox 360), with the links to Microsoft's drivers and to GateCape Kinect.

## 1.241.0 (2026-12-28)
- VR chat: the first Kinect, the one for Xbox 360, shows you as a figure in three dimensions too, like the Kinect for Xbox One. The same small program, GateCape Kinect, reads both and finds by itself which one is plugged in. For the Kinect for Xbox 360 install "Kinect for Windows SDK 1.8" from Microsoft once, and use the sensor's power supply with the USB plug.
- GateCape Kinect 1.1.0: its window names the sensor it found, and says which of Microsoft's two drivers is missing.
- VR chat: in a headset you stayed at one spot in the middle of the room, the sticks did not move you and the others saw you there. Repaired: the left stick walks where you look, the right one turns.
- VR chat: whoever changed quickly from one figure to another could stay a small figure for the others. Repaired.

## 1.240.0 (2026-12-28)
- Food reads receipts. Take a photo of a receipt with the camera button: its items appear with their foods and amounts, and you untick, change and add them. The entries stand at the time printed on the receipt. From a supermarket's receipt you tick what you ate.
- Food: receipts in German, English, Ukrainian and Russian are read on your device. The photo is not sent anywhere and is not kept.
- Food knows more than 60 items of McDonald's in Germany by their names, with the energy, protein, carbohydrates and fat McDonald's states: "Big Morning Farmer", "6 Mini Pancakes", "McFlurry".
- Food finds words with a spelling mistake: "Capuchino" is a cappuccino.

## 1.239.0 (2026-12-28)
- GateCape Village in VR: opened in a headset's browser (Meta Quest and the like), the village shows one large button, Enter VR, and then it is all around you, seen with your own eyes. The left stick walks where you look, the right stick turns in steps; point a controller and pull the trigger to be there at once, and at a door the trigger (or A) opens the app. An app opens on the page, so the headset's view ends for it; back in the village, Enter VR is there again. On gatecape.com and in the messenger alike; others in the village see you walk as before.
- A browser starts VR only on a press made on the same page, so the Enter of the home page cannot do it alone: it is that button and one more.
- Village in a headset is drawn lighter (fewer far trees, a smaller picture of the ground). It was tried in an emulated Quest 3, not on a real headset yet.

## 1.238.0 (2026-12-28)
- New in Games, Action and strategy: Empires, a strategy game in real time and in 3D. You begin with a Town Hall and four villagers; in the far corner the computer does the same. Villagers gather food, wood and gold and build houses, farms, a barracks and towers; the barracks trains swordsmen, archers and knights. Whoever loses the Town Hall has lost.
- Empires: a land of woods, lakes, rocks and meadows that is new every time and the same for both towns, with sun and shadows, leafy trees, stone and timber houses and people who chop, dig, ride and fight. What you have not seen is dark. Nothing of it is downloaded before the game is opened.
- Empires: with a mouse, click or pull a frame to choose and right-click to send; with a finger, tap to choose and tap again to send, pull to move the map, two fingers to come nearer. Three levels, a hall of fame for each, and the game is kept when you leave. A slow device gets a less sharp picture by itself.
- Needs the server apply for its hall of fame.

## 1.237.0 (2026-12-28)
- New in Apps, Games, Puzzles: Penguins. A line of penguins hops out of a hole in the ice and waddles straight on, whatever lies ahead. Pick a job and press a penguin: it digs a slope down through snow, bores through a drift, piles up steps, lays a bridge over a gap, stops the others, or opens its wings for a long fall. Bring enough of them to the nest with the flag.
- Penguins: twelve levels, from one job to all six. The clock can be stopped at any time and jobs can be given while it stands; Fast runs it at about three times the pace. One to three stars for a level, three when everybody is home.
- Penguins: keys 1 to 6 pick a job, Space stops the clock, F is fast. On a phone held sideways the field fills the screen with the jobs beside it.
- Penguins: your levels and best results are the same on all your devices. The hall of fame counts the penguins brought home in all levels together.
- gatecape.com/games/penguins/ has the game to play with no account.
- Needs the server apply (the new hall of fame table and the count of games played).

## 1.236.0 (2026-12-28)
- My Profile: a date of birth, if you like, with or without the year. Nobody sees it until you say so: "Only me", "People I chat with" (end-to-end encrypted, in chats of two, not in groups) or, with a public profile, "Everyone". It stands on your profile card and, for everyone, on your public page.
- A new photo, About line or status set on one of your devices now reaches your other devices too. Before, a device you had already added kept the old one and could show it to people again.
- Needs the server apply for "Everyone" (new address /me/birth); the rest works without it.

## 1.235.0 (2026-12-28)
- gatecape.com: a Privacy page, linked at the bottom of every page. It tells, feature by feature, what GateCape keeps and what it cannot see: the account, chats, what you make public, each tool that needs the server, games and the village, notifications, how long things are kept and how to delete them. Questions about your data go to the support chat.

## 1.234.1 (2026-12-28)
- gatecape.com, Help: Specifications begins with the platform: one account, one Vault, one Disk, the same on every device, chats and calls built in, work done on the device, nothing to install, and what a business gets. Below it stands how the apps work together, the same six ways as on the home page. It says plainly which apps use the Disk today.

## 1.234.0 (2026-12-28)
- Apps: a search button at the top. Type a part of a name and every game and tool with it shows up, from all folders at once; a press opens it, and closing it leads back to the results.

## 1.233.2 (2026-12-28)
- Boom: a quick click of the mouse is always a shot, also the first one, with which the browser takes the mouse in; that click no longer turns the view by itself.

## 1.233.0 (2026-12-28)
- Boom takes the place of Dungeon in Games: a first-person shooter for one player, for players from 16. Four levels of an abandoned mine, with steps, ledges, windows, lifts, sliding doors, switches, coloured keys, hidden rooms and open sky. Old links to Dungeon lead to it.
- Boom: five kinds of monsters, five weapons, armour, supplies, gold, and barrels that blow up. Engine, monsters, levels, sounds and music are all our own.
- Boom: on a computer the mouse turns and shoots and 1 to 5 or the wheel change the weapon; Escape gives the mouse back. On a phone there is a stick, a button to shoot and one to change the weapon, and a drag over the picture looks around.
- Boom: the best score of Dungeon stays. A Dungeon game that was not finished goes on at the same level.

## 1.232.0 (2026-12-28)
- gatecape.com presents GateCape as one platform. Under "Gate to Better" stands "One platform to talk, work and play"; Enter, Messenger and Apps stay where they were.
- gatecape.com, home page: "Everything works together", a map of the apps with six ways from one to the next, such as a starred letter that becomes a task and then stands in the calendar, or a call scheduled in a chat. A press on a way lights it on the map and shows its steps.
- gatecape.com, home page: every folder of Apps with what is in it, and what all of it shares: one account on every device, one Vault for the passwords, encryption, and open code.

## 1.231.0 (2026-12-28)
- gatecape.com: a Support page with the ways to reach us: Help, Contact support in the app, Discussions for bugs and ideas, how to tell about a security problem and how to report a person, a business or a listing.
- gatecape.com: the bottom of every page has a link to Support above the copyright line. Help points to it too.

## 1.230.1 (2026-12-28)
- The copyright line at the foot of the pages and in Settings names GateCape again: "© GateCape 2027".

## 1.230.0 (2026-12-28)
- gatecape.com: Help is the whole documentation on one page. It has the install steps for every system, the common questions, the manual of the program for the terminal, and the technical description, named Specifications: the standard, the ciphers and the key sizes of messages, files, calls, devices, the account and the Vault, then what the server knows, the limits, and how to report a problem.
- gatecape.com: FreeBSD has install steps of its own, apart from Linux. They say what is tested there (the program for the terminal, on FreeBSD 14 and 15) and what is not (a browser).
- gatecape.com: the pages "How GateCape protects you", Platforms, Windows, macOS, iPhone and iPad, Android and the terminal are parts of Help now. Their addresses lead to the matching part, also for a link to one heading of them. The installer of the terminal program stays where it was.
- gatecape.com: the menu and the bottom of every page have one word for all of it, Help, in place of Platforms and the lists Platforms and Learn. Help names Google, Microsoft and ORCID as the ways to sign in.

## 1.229.0 (2026-12-28)
- The city of apps is a village now: GateCape Village. Timber houses with shutters, flower boxes and tiled roofs with smoking chimneys, one house per folder of Apps and a painted wooden door for every app; a cobbled square with the gate, a well, a cart, benches and lanterns; trees and flowers between the houses, and beyond the fence fields, a windmill that turns, a pond with ducks, hills and mountains. It is a bright afternoon there. The addresses are the same: Enter on gatecape.com, and the card at the top of Apps.
- Village: people look like people. A body with shoulders, a face, hair, hands and shoes, clothes, hats and glasses, and a walk that swings. Somebody with no name looks different on every visit.
- New in Settings, My Profile: "Edit my 3D person". Build, height, skin, hair, beard, top, bottom, shoes, hat and glasses, with the figure turning beside the choices, and "Surprise me". It is the same on all your devices.
- Village: with a public profile that is listed in Browse People, others see the person you made, and your profile photo small beside your @username over it (if your page shows the photo). With a private profile nothing of this reaches the server, and others see a figure with no name that is not yours.
- Needs the server apply (new addresses /me/figure and /looks/<username>).

## 1.228.0 (2026-12-28)
- gatecape.com: the menu on top has one item, Apps, in place of Games and Tools. It leads to the page with all the folders; the pages of the games and the tools keep their addresses.
- gatecape.com, home page: two ways in under the mountain, Messenger and Apps, in place of Messenger, Games and Tools. Apps shows a few games and tools to open with one press.
- gatecape.com, at the foot of the page: the column Apps and the link "Open source messenger" are gone (the pages stay), and the last line reads "© Quantag IT Solutions GmbH 2027". The same line is in Settings.

## 1.227.0 (2026-12-28)
- New in Apps, Music: Tuner, for the guitar, the ukulele, the bass, the violin, viola, cello, mandolin, banjo and balalaika. Press Start and play one string: a needle shows how far the string is from its note, in cents, and the Tuner says "Too low, tighten the string", "Too high, loosen the string" or "In tune". It finds by itself which string you play; press a string to listen for that one alone.
- Tuner: tunings to choose from, among them Drop D, half and whole step down, DADGAD, Open G and Open D for the guitar, and high G, low G, D and baritone for the ukulele. "Any note" names whatever sounds, for a voice or another instrument.
- Tuner: a pressed string plays its note, to tune by ear; the loudspeaker button switches that off. The pitch of A can be set from 415 to 466 Hz.
- Tuner: what the microphone hears is looked at on your device only. Nothing is recorded, kept or sent. The instrument, tuning and pitch you chose are the same on all your devices.
- gatecape.com/tools/tuner/ has the Tuner to try: there it plays the notes of the strings; listening through the microphone needs a free account.

## 1.226.0 (2026-12-28)
- New in Apps: GateCape City. The card at the top of Apps leads into the town of apps that gatecape.com has behind its Enter button: every folder is a building, every app a door, and an app opens in your account. The address gatecape.app/city/ leads there too.
- City: people who are signed in see each other walk, live. Over a figure stands the @username if the profile is public and listed in Browse People; everybody else is a figure with no name. A click on a name opens the profile.
- City: the first time, a note says how others see you, with "Walk unseen" beside it; it does not stand in the way. The button at the top switches between seen and unseen at any time, and the choice is the same on all your devices.
- City: the server gives each visit a new random id that says nothing about the account, never puts two people into one city of whom one blocked the other, and keeps no record of where anybody walked. gatecape.com learns nothing about who is in the city, not even how many.
- Needs the server apply (new addresses /city/pass, /city/stay, /city/leave).

## 1.225.1 (2026-12-28)
- gatecape.com: DB has its picture in the list of tools.

## 1.225.0 (2026-12-28)
- Business accounts: the Shop. A business's page and its card show the newest of what it has in the Market, with photo and price. A press opens the listing; on the public page they are links that need no account. A business with nothing in the Market looks as before.
- A business whose owner is suspended is not shown: no page, no cover, no shop, none of its listings, and nobody starts a new chat with it. It comes back by itself when the suspension ends or the business has another owner. Its people keep their chats and the company group.

## 1.224.0 (2026-12-28)
- The copyright line on the site and in Settings names Quantag IT Solutions GmbH.

## 1.223.0 (2026-12-28)
- Market: shops of businesses. Whoever is in a business chooses "Sell as" in the form and publishes for the business. Such a listing names the business as the seller, with its logo and the Business mark, never the person who typed it. "All its listings" opens the shop: everything the business has in the Market now.
- Market: "Message the seller" on a business's listing opens the chat with the business, which everybody working in it reads; the listing's address stands in the message field and nothing is sent before Send.
- Market: in a business everybody publishes and changes its listings, marks them sold and lists them again; only the owner and admins change a price or delete a listing. A business has room for 300 listings, 60 new ones a day.
- Market: the listings belong to the business. They stay when the person who typed them leaves or deletes their account, go when the business is deleted, and are not shown while a moderator has taken the business down.
- Market: a report on a business's listing is a report about the business. The moderator sees the listing, the business and who of it typed the listing; nobody working in the business can report its own listings.
- For other parts of the app: GET /market/business/<id> gives a business's shop to anybody, with no account.
- Needs one server apply (a new column).

## 1.222.0 (2026-12-28)
- New on gatecape.com: the button Enter on the home page opens GateCape City, a small town at night in 3D. Every folder of Apps is a building with its name in lights, and every game and tool has a door in its own colour with its sign and name over it. Walk up to a door and open it: the game or tool opens over the city, and closing it brings you back to where you stood. The gate in the middle of the square leads to the messenger.
- City: walk with W A S D or the arrow keys (Shift runs, Q and E step sideways), drag to look around, turn the wheel to move the camera; on a phone there is a stick under the thumb; a gamepad works too. A click or tap on a door, or on the ground, walks you there by itself, round the corners. Places lists every door, and choosing one walks you to it.
- City: it is built from the lists of games and tools, so a new app gets its door and a new folder its building by themselves: Games and one building for each folder of tools. Its program is downloaded only when Enter is pressed. A browser that cannot draw 3D shows every door as a plain link, and so does the page without scripts.

## 1.221.0 (2026-12-28)
- Apps: a new folder, Music. Pocket Synth moved into it out of Games; its tapes stay as they are, and the addresses it had among the games lead to it.
- gatecape.com: Pocket Synth is at /tools/synth/ again, in the group Music; /games/synth/ leads there.

## 1.220.0 (2026-12-28)
- Apps: the first screen has a folder for each kind of app beside Games: Productivity, Development, Life, Media, Business, VR and Tools. A link to a tool opens its folder.
- Games has subfolders: Board and cards, Puzzles, Arcade, Action and strategy, Create and learn. "All games" shows everything as before, and the arrow leads back one step at a time.
- gatecape.com: the Apps page shows the same folders, and the lists of games and of tools stand in the same groups, with links to each group on top.

## 1.219.0 (2026-12-28)
- New in Apps, Tools: PDFs, for reading a PDF and writing on it. Open one from the device, drop it into the window, or press "Open in PDFs" under a PDF in a chat. Pages are shown sharp at any size: buttons, Ctrl with the wheel, or two fingers on a phone.
- PDFs: sign with a finger, a pen or the mouse. The signature is drawn once in a large field, placed on the page, moved and sized there, and kept for the next time; up to five are kept, encrypted, and they are the same on all your devices.
- PDFs: write text anywhere on a page in any alphabet, put today's date, a tick or a cross into a box, draw by hand right on the page, place a picture (a stamp, a photo of a signature). Four colours, undo and redo.
- PDFs: pages can be moved, turned and deleted, and pages of another PDF added behind. Save gives a new PDF as a download or sends it to a chat; the file you opened is never changed. A PDF locked with a password is opened after asking for it; the password is not kept.
- PDFs: everything happens on the device. What you work on is kept encrypted there and listed when the tool opens. Not in this version: selecting or searching text, fields of a form filled as fields (write over them instead), printing from the tool, and copying the PDFs themselves to your other devices. Text you add is saved as a sharp picture, so it cannot be selected in the saved file.
- gatecape.com: PDFs can be tried on its page with an example or a file of your own; nothing is kept there, and saving asks you to sign in.

## 1.218.0 (2026-12-28)
- New: business accounts. In Settings, Businesses, make a business with its own name and @username, apart from your personal profile. Its page shows the logo, a cover, the category, a few words, the address, opening hours with "Open now" or when it opens next, phone, email and web site, and carries the mark "Business". It opens for everybody at gatecape.app/profiles/<name>, also without an account.
- Business accounts: a team with roles. Whoever makes the business is its Owner and invites people of GateCape, each with a role: an Admin changes the page, invites staff and takes staff out; Staff answer customers. The invited person accepts or declines in Settings, Businesses. Only the owner makes admins, hands the business over, or deletes it.
- Business accounts: the company group. One group in Chats for everybody in the business, for chat, group calls and meetings set for a time. Whoever joins the business is put into it, whoever leaves or is taken out leaves it.
- Business accounts: one chat per customer. "Message" on a business's page opens a chat that everybody working in the business reads and answers; the customer sees the business's name, the team sees the customer's. It is end-to-end encrypted like every chat. People who join the business later get these chats, people who are taken out leave them.
- Business accounts: whoever is taken out of a business, or leaves it, gets nothing more of its chats from that very moment: no message, no call. The server stops giving them anything of those chats at once, and the chats end on their devices; they need not wait for a colleague's device to remove them from the encrypted groups.
- A customer sees, before writing, how many people of the business read the chat.
- The @usernames of people and businesses share one space: a name can be held by one of them only.
- The mark "Business" is the business's own word: nobody has checked who runs it, and the page says so.
- Business accounts: "Report this business" on a business's card. The moderators see its page, the reason and your note, nothing of your chat, and the business is not told who reported. A moderator can take the business down from the report.
- For admins: a moderator can take a business down (`PUT /mod/businesses/<name>`), which is written to the staff log; `BUSINESSES=0` switches business accounts off. Needs the server's update once (tables businesses and business_members).

## 1.217.0 (2026-12-28)
- New in Apps, Tools, VR: VR chat. The people of a chat meet in a room in three dimensions, a terrace by the sea, and talk. Every chat has its room: choose the chat, and whoever of it comes in meets you there. Voices come from where people stand.
- VR chat: with a headset or without, in the same room. In the browser of a VR headset (Meta Quest and others that know WebXR) "Enter VR" takes you inside: your head and hands move your figure, the left stick walks, the right one turns. On a computer or a phone you look around by dragging and walk with the keys or the stick. Where a device can show your surroundings, "In my room" lets the people stand in your own room.
- VR chat: yourself as a figure in three dimensions. With a Kinect for Xbox One on a Windows computer the others see you in your true shape and height; the small program GateCape Kinect reads the sensor (the download is linked in VR chat). An ordinary camera gives a cut-out of you. Only you are sent, never your room, and you see what is sent.
- VR chat: voices, where people stand and their figures are encrypted end to end like your calls. Nothing rings and nothing joins by itself; "Tell the chat that I am here" writes one message into the chat.
- gatecape.com: VR chat can be tried: look around the room alone, also in a headset. Meeting people asks you to sign in.
- For admins: the Kinect program is reached at an address of the person's own computer, which the site's rules must name (deploy/apache/capetown-site.conf). Needs the server's update once; everything else works without it.

## 1.216.0 (2026-12-28)
- New in Apps, Tools: Food, a diary of what you eat and drink. Write a meal in one line, as you would say it ("2 eggs, toast with butter, coffee", "0.5 l beer"), in English, German, Russian or Ukrainian; each entry can be changed to another food or amount, and what the table does not have gets your own numbers.
- Food: the day adds up against your needs: energy, protein, fat, sugar, fibre, salt, water, caffeine and alcohol, with advice in plain words (too much sugar, too little protein). Say your weight, height, age and how much you move, and the needs are your own.
- Food: after a drink, a rough estimate of the alcohol in your blood over the coming hours, beside the legal limit for driving in your country (68 countries, with the lower limit for new drivers). It is reckoned from averages and measures nothing, and it always says so: do not drive anyway.
- Food: a photo of a dish is recognised on your device and sent nowhere. The model (21 MB, fetched the first time) knows some 600 dishes and is often wrong, so you pick from what it names and set the amount.
- Food works on your device: the table of more than 5,000 foods is looked through there, and the diary is the same on all your devices, sent between them encrypted. On gatecape.com it opens on its page to be tried; the diary over the days and photos ask you to sign in.

## 1.215.0 (2026-12-28)
- New in Apps, Tools: Market, a marketplace for people. Sell what you no longer need, give things away, or say what you are looking for: up to six photos, a name, a price in one of twelve currencies, a category, your town and a description.
- Market: every listing is public and has an address of its own, such as gatecape.app/market/k7m2p9xq4d. Anybody can open it, and the whole list at gatecape.app/market/, with no account; gatecape.com/tools/market/ shows the same list. The list can be searched and narrowed to a category, for sale or wanted.
- Market: "Message the seller" opens an ordinary encrypted chat with them, with the listing's address waiting in the message field; nothing is sent before you press Send. Somebody with no account is led through the sign-in and lands on the same listing. GateCape takes no money and is no part of the deal.
- Market: a listing shows of its owner only what their public profile shows, the name and @username; with a private profile it shows no name. Never the email. Photos are drawn anew on the device and cleaned again by the server, so where and when they were taken does not travel with them.
- Market: your own listings can be changed, marked as sold, taken back and deleted. A listing stays in the list for 60 days and can be listed again. Up to 50 listings per account, 10 new ones a day.
- Market: any listing can be reported. Moderators see the reported listing and can take it down; its owner is told why. Listings of a suspended account are not shown.
- For admins: MARKET=0 switches the Market off; MARKET_MB (500) is the room all its photos together may take in the database. Needs the server's update once (tables market_listings, market_photos).

## 1.214.0 (2026-12-28)
- New in Apps, Tools: PhotoEdit, a small photo editor. Open a photo from your device, drop or paste one. It is changed on your device and goes to no server; the photo you opened is never touched, Save makes a new file.
- PhotoEdit, Improve: one press corrects light and a colour cast, takes noise down and sharpens, each with a slider of its own. A photo can be saved twice as large.
- PhotoEdit, Adjust and Filters: exposure, contrast, highlights, shadows, colour, warmth, tint, dark corners, faded and grain; thirteen ready-made looks with a strength.
- PhotoEdit, Crop and Draw: crop freely or to a shape (1:1, 4:3, 16:9 and more), turn, mirror, straighten; draw lines and put text on the photo. Every step can be undone, and holding one button shows the photo as it was.
- PhotoEdit, 3D from a photo: works out how far away every part of the photo is, on your device, and shows a picture you can look around in. Save it as a short video, as a 3D model file (.glb) or the depth as a picture. Needs one download of about 40 MB.
- PhotoEdit saves JPEG, PNG or WebP in the size you choose, and sends the photo or the 3D video to a chat. A saved photo no longer carries what the camera wrote into it, such as the place.
- gatecape.com: PhotoEdit can be tried on its page; saving and 3D ask you to sign in.

## 1.213.0 (2026-12-28)
- New in Apps, Tools: eBook, a reader for your books. It opens EPUB, FB2 (also zipped), Kindle books (MOBI, AZW, AZW3), comics in CBZ and plain text. Books with a copy lock, PDF and DjVu are not opened, and the reader says so in words.
- eBook: pages like in a book, two side by side on a wide window. Turn them with the arrows, a tap at the edge, a swipe, the wheel or the keys. Or read by scrolling.
- eBook: contents, search in the whole book, bookmarks, and "Back to where I was" after a link or a note.
- eBook: the size of the letters, the kind of letters, white, sepia or dark paper, lines and edges. One choice for all your books.
- eBook: the shelf shows the covers and how far each book is read. The place, the bookmarks and the look are the same on all your devices. The file of a book stays on the device where it was opened: on another device the book stands on the shelf and asks for the same file once.
- eBook: a book is shown as words and pictures only. Nothing in a book can run, and nothing is fetched from the web; a link to the web is asked about first. Books stay on your devices, encrypted; the server never sees them.
- On gatecape.com eBook opens on its page with an example book, and your own book is read for the visit; keeping a book or a bookmark asks you to sign in.

## 1.212.0 (2026-12-28)
- New in Apps, Tools, for the admin only: Admin. One window with four pages. Servers: every node with its load, memory, disk and open connections, the database, Redis, housekeeping and the monitor's picture (the Backend page of Settings, which stays). People: how many accounts there are, how many were here in the last day, 7 and 30 days, how many are new, and every account with when it was last here, since when it exists and how many devices it has; found by name, sorted by last here, most use or newest. Apps: every game and tool that was opened, how often, by how many people and when last, and how often each game was played by everybody. Activity: who opened what and when, the latest first. A press on a person shows their apps, a press on an app its people. Today, 7, 30 or 90 days.
- The Admin app only shows: nothing in it changes an account or a server. Its card is there only for an admin with a passkey on the account, and the server answers nobody else. No email is shown.
- For admins: who opens which app is noted only after `sudo bash server-setup.sh appuse on` (off by default, like screen time): per account, app and day, how many times and when last, for 90 days, nothing of what is done inside. Without it the Admin app shows the servers, the people and the games' counters. The first look of an admin on a day is written into the staff log. Needs the server's update once.

## 1.211.0 (2026-12-28)
- New in Apps, Tools: Math, a small mathematics lab. Type a line and it is worked out, with exact numbers: fractions, roots, pi and e stay as they are, and a decimal number comes when you ask for one.
- Math: equations are solved by formulas. Polynomials through their factors and the quadratic formula, with complex answers; equations with roots, powers, logarithms, sines and cosines with all their answers; equations with letters for numbers; several equations for several unknowns. Where there is no formula the answers are found by trying numbers, and the answer says so.
- Math: multiply out, factor, simplify, put values in; derivatives, antiderivatives, areas, limits, series and sums. Matrices with products, determinant, inverse, row steps and eigenvalues.
- Math: graphs of one or several functions. Drag to move, pinch or turn the wheel to come closer, point at a curve to read a place on it.
- Math: a name keeps its value for the lines below (a = 3, then a^2), and f(x) = x^2 makes a function of your own. Several worksheets, the same on all your devices.
- Math works on your device: nothing you type goes to the server. On gatecape.com it opens on its page to be tried; keeping several worksheets asks you to sign in.

## 1.210.0 (2026-12-28)
- New in Apps, Tools: Convert. Pictures, videos and sound into other formats, on your device: nothing is uploaded. Choose files or drop them in, pick a format for each, press Convert, and save them one by one or all together.
- Convert, pictures: JPEG, PNG, WebP, BMP, GIF and TIFF, in three qualities and smaller if you like. The place, the device and the time that a camera wrote into a photo are left out of the new file.
- Convert, videos and sound: MP4, WebM, MOV, MKV, AVI and moving GIF; MP3, M4A, WAV, OGG, Opus and FLAC, also only the sound of a video. This is done by FFmpeg, which is loaded once (35 MB) when the first video is converted. A long video takes a while, and longer on a phone; Stop ends it.
- Convert, text: Base64, Base64 URL, URL, HTML, hex, \\u escapes, Base32, binary, quoted-printable and ROT13, to encode and to decode, as you type. A file can be encoded, and decoded bytes that are no text can be saved as a file. A token (JWT) is laid open with its times, and MD5 and SHA sums are shown when you ask. No text is kept.
- Convert names FFmpeg as free software under the GNU General Public License in its window, with the licence and the complete source of the program served from our own site.
- gatecape.com: Convert opens on its page for pictures and text; videos and sound ask you to sign in.

## 1.209.0 (2026-12-28)
- New in Apps, Tools: Astro, the sky over your town for looking at it. A map of the whole sky as you see it looking up, now or at any hour of the next day and on other days: the Sun, the Moon with its phase as it really hangs in the sky, the planets, 2,850 stars with the figures and names of the 88 constellations, and the satellites that pass. Come closer with two fingers, the wheel or the buttons, and tap a star, a planet or a satellite to learn what it is, how high it stands and when it rises and sets.
- Astro: a list of the Sun, the Moon and the planets. When the Sun rises and sets and when the sky is really dark; the Moon's phase, how much of it is lit and its next four quarters; for every planet whether the eye can find it now, where, and when it rises and sets; and what comes: eclipses of the Sun and the Moon that can be seen from your town, solstices and equinoxes.
- Astro: when the space stations can be seen. The passes of the ISS, Tiangong and the Hubble telescope over your town in the next five days: when one appears, where, how high it climbs and how bright it is. A press shows the pass on the map. About 150 bright satellites are followed.
- Astro works everything out on your device. The town is found there (the one of your Weather is taken to begin with); only the orbits of the satellites are fetched, from GateCape's server, with a question that carries no account and no place. The town and what the map shows are the same on all your devices.
- gatecape.com: Astro can be used right on its page, gatecape.com/tools/astro/.
- For admins: the server fetches the orbits from CelesTrak every three hours at most, for everybody together; `SKY=0` switches it off. Needs the server's update once.

## 1.208.0 (2026-12-28)
- gatecape.com: DB can be tried on its page. An example database, a made-up shop held in the page, shows the tables, their rows with sorting and a condition, the structure, and answers simple SELECT statements. It connects to nothing and keeps nothing; a database of your own, keeping a statement and changing a cell ask you to sign in.

## 1.207.0 (2026-12-28)
- gatecape.com: every tool opens right on its page to be tried. Tasks, Calendar, Contacts, Tester, SSH client, VPN, Mail, Monitor and Translator are the real ones: what you make is a draft in that browser. Money, the Disk and the Vault open with an example to look around in.
- There, keeping things in an account and anything that goes through GateCape's server (connecting to a server or a mailbox, running a check or a request, downloading a language, sending to a chat) ask you to sign in, and lead to the same tool in the messenger.

## 1.206.1 (2026-12-28)
- Moderators see what a reported person's public page shows to everybody: status, About, links, games and a cover of their own. Parts that are switched off are not shown to them either.

## 1.206.0 (2026-12-28)
- New in Apps, Tools: DB, a client for PostgreSQL databases. Save your databases, open one and see its schemas, tables and views. A table shows its rows in pages of 200, sorted and filtered as you choose, with its columns, indexes and rules beside them; a cell can be changed, set to NULL, and a row deleted where the table has a key.
- DB: a window for statements. Run what is written or only the marked part, see each answer as a table with its time, stop a long one, keep statements under a name, and save an answer as a CSV file. Errors point at the place in the statement.
- DB: the password comes from the Vault. It is kept there as an entry for that database and user and nowhere else; without a Vault it is asked for each time. "Choose from the Vault" takes an entry you already have.
- DB: through an SSH tunnel. Choose one of the servers of your SSH client, and the database is reached from that server, as with "ssh -L": for databases that listen only inside their own network.
- DB: the connection is always encrypted, either by the database's own TLS or by the tunnel. A certificate that nobody vouches for is shown once with its fingerprint and kept for that database; if the database later shows another one, the connection stops and nothing is sent.
- DB: connections and kept statements are the same on all your devices. Nothing runs by itself: what came from another device waits until you press Run.
- For admins: the line for databases can be limited with DB_RELAY (all, admin, off); `cli db-who` lists who connected where. Needs the server's update once (table db_lines).

## 1.205.0 (2026-12-28)
- Pocket Synth is in the Games folder now, in the app and on gatecape.com (gatecape.com/games/synth/). Its old address and links with a tune behind them lead there.
- gatecape.com: the halls of fame are reached from the Games page, no longer from the top menu.
- gatecape.com lists Contacts and VPN among the tools, and the Disk has its picture.

## 1.204.0 (2026-12-28)
- Vault: one step to open it, on every device. On a phone or computer whose fingerprint, face or PIN check gives a key (an iPhone, for one), that check alone opens the Vault; the master password is asked the first time on a device, after the Vault was changed on another device, and to change the password. On a computer whose check gives no key, the master password alone opens it, with no phone needed after the first time.
- A Vault can be made on such a computer too, with the master password alone. The window says plainly that the password is then all that protects the Vault there.
- A forgotten master password: on a device that opens the Vault with its check, Change the master password has "I forgot it" and sets a new one. A new recovery code comes with it.
- Windows Hello says "no key" when a passkey is made and gives one all the same on many PCs: the Vault no longer believes the first answer and asks once.
- The price of one step, as agreed: whoever gets past the device's own check, its code included, opens the Vault there.

## 1.203.0 (2026-12-28)
- Monitor: longer times between checks. Besides 1, 5 and 15 minutes you can choose 30 minutes, 1 hour and 24 hours.

## 1.202.0 (2026-12-28)
- Your page can have a cover of your own: in My Profile, under Public page, choose a photo, drag it to pick the part that is shown, zoom if you like. Only that part is sent, drawn anew, so the place and time a photo was taken do not travel with it. Remove it and your page has the cover everybody has.

## 1.201.0 (2026-12-28)
- Code editor: files on your Disk. "Open from the Disk" leads through the folders of your Disk to a text file; the Vault asks once for the Disk's key, as when you open the Disk itself.
- A file is changed on the Disk only when you press Save. What you type meanwhile is kept on this device, and the window says "Changed here, not yet on the Disk" until it is saved.
- "Save to the Disk" in the menu of an open file puts a file of this device onto the Disk, at the top; from then on Save writes it there.
- If the file was changed or deleted on the Disk from another device since you opened it, Save stops and asks before writing over it.
- As everything on the Disk, the file is sealed on your device before it leaves it: the server sees neither its text nor its name. The key stays in the Vault and is let go when you close the editor, or after ten minutes without use.
- Text files up to 4 MB. Save writes the text as a new file and then removes the one before it, so for a moment both count against your room.

## 1.200.0 (2026-12-28)
- The choices of the app are the same on all your devices, all the time: Night Mode, the skin, the backgrounds of the chats (your own photos too), the sounds of messages and games, the music of the games, moving emoji, the emoji you used last, the languages of the Translator, line wrapping in the Code editor, and the rules of games you have already read. Until now a device got them once, when it was added, and went its own way after that.
- Games: best results and a game that was left open are the same on all your devices too. Play on the phone, go on at the computer. A record is never lost: of two devices the better result stays (the higher score, the shorter time, the larger count of wins), on both. Of two games left open the newer one stays.
- The background you chose for calls follows as well (a picture of your own was never kept, and still is not).
- Money: a bank connected on one device is connected on your others. Only the name of the Vault entry travels; the bank's token stays in the Vault, and what the bank answered stays on the device that asked.
- A change reaches your other devices within about half a minute while they are open, and at their next start otherwise. It travels end-to-end encrypted between your own devices; the server sees none of it.
- Stays on each device, because it belongs to the device: App Lock, the chosen camera and microphone, the width of the chat list. Passwords and keys travel only inside the Vault.

## 1.199.1 (2026-12-28)
- The profile page has a photo as its cover, a sunset in the desert, in place of the drawing.

## 1.199.0 (2026-12-28)
- Tasks: "Give in a chat". Open a task and give it to a person or a group: it stands in the chat as a card with its due day and note, and everyone in the chat can tick it or take the tick away. Ticked there, it is done in your list too, and you are told that it was finished.
- Tasks: "Assigned to me" shows the tasks that others gave you in your chats, with who gave them, and opens the chat at the card. Nothing from a message request stands there before you accept it.
- Tasks: "Starred mail". A letter that you star in Mail becomes a task named after its subject; take the star away and the task goes again, unless it is done. Letters starred in another mail program are not picked up.
- Tasks: the order of the tasks and the choice of Grid or List are now the same on all your devices.
- A task card travels inside the chat's end-to-end encryption like any message. An older version of the app shows it as a line of text.

## 1.198.2 (2026-12-27)
- Vault: when your other device has confirmed and the check of this one can't be set up, the Vault opens at once and says afterwards, in one line, why this device can't protect it by itself yet. Before, it stopped with that message and wanted a second press.
- A device whose passkey gives no key no longer makes one more passkey at each try.

## 1.198.1 (2026-12-27)
- Add to Contacts under a contact file in a chat: when the file would add something to a card you already have, such as another number for somebody you know, the window names that card and exactly what would be added, and adds it only if you tick it. Somebody else wrote the file, so nothing reaches a card of yours unseen. New cards are added as before.

## 1.198.0 (2026-12-27)
- Contacts and the Calendar: the birthdays of your cards, and their other days such as an anniversary, are in the Calendar as all-day lines, every year, with the age when the year is known. A press on one opens the card. They are read from the cards each time, so a changed or deleted card changes the Calendar by itself, on every device of yours.
- Contacts and Mail: Mail on a card opens Mail with a new letter to that address. As always, Mail connects to nothing before you choose the mailbox to write from.
- A contact file (.vcf) in a chat has Add to Contacts under it. It shows who is in the file and what taking it would change: new cards, cards of yours that get what the file adds, and those you have already. Nothing is kept before you press the button, nothing of yours is removed or replaced, and nobody in the file is looked up or told. Show in Contacts opens the card afterwards.
- A card from a file, a table or a QR code is never tied to a person of the messenger and is never taken for your own card, whatever the file says; your own card is never joined with one from outside.

## 1.197.0 (2026-12-28)
- Calendar: calendars of an account at a calendar server (CalDAV), for reading. Press File, then Calendars by address, then Account (CalDAV): give the server, your name there and the password, and pick which of the account's calendars to follow. It works with services that speak CalDAV, such as your own server, Nextcloud, Fastmail or iCloud; many of them want an app password. Their events appear in your Calendar, read-only: nothing is changed at the server.
- The name and password are kept in your Vault and nowhere else. They go to the calendar server only, over an encrypted line that GateCape's server cannot read. If your calendars lie at another site than the one you typed, the Calendar shows that site and asks before anything is sent there.
- Such calendars are fetched when you press Fetch again, because the Vault asks you first. The list of them is the same on all your devices.
- Not yet: changing or adding events at the server, and accounts that need a sign-in window instead of a password.

## 1.196.1 (2026-12-27)
- SSH client: every account may now connect to the SSH port of the server that GateCape itself runs on, not only its administrators. Other ports there stay for administrators, and connections to it are few: per account two a minute and thirty a day, and thirty a day for all accounts together. Switched on per server with SSH_OWN_PORTS=22 in its .env (the number of its SSH port) and the server's update; without it nothing changes.

## 1.196.0 (2026-12-27)
- Calendar: calendars by address. Follow a calendar that somebody publishes as an .ics address (webcal), such as public holidays, a school's or a team's calendar, or your own calendar at another service. Press File, then Calendars by address, and paste the address. Its events appear in your Calendar in a colour of their own. They are read-only and live apart from your own events, so such a calendar can never change or remove one of yours.
- A calendar with a public address is fetched again by itself while the Calendar is open, and an unchanged one is not sent a second time. The list of calendars you follow is the same on all your devices; each device fetches for itself.
- A secret address (a private link) is kept in your Vault and nowhere else, and is never followed to another site. Such a calendar is fetched when you press Fetch again, because the Vault asks you first.
- How it travels: the encrypted connection runs from your device to the calendar's site, and the site's certificate is checked on your device. GateCape's server only passes the bytes on: it sees the name of the site, and nothing of the address or the calendar. Only https.
- (Server) The Tester's line got a second kind for this, `/calendar-line`, with its own switch `CALENDAR_RELAY` (all, admin, off), its own counts and its own 14-day record (`calendar_lines`, cli `calendar-who`), and port 443 alone. Takes effect with the server's update; until then the Calendar says that calendars cannot be fetched.

## 1.195.0 (2026-12-27)
- Code editor: files on your own servers. "Open from a server" lists the servers of your SSH client; choose one, walk through its folders or type a path, and open a text file. It signs in with the password or key from your Vault, and only to a server whose key you have checked in the SSH client.
- A file is changed on the server only when you press Save, and the first Save of each file asks, naming the server and the path. The window always shows where the file is. What you type meanwhile is kept on this device, so a lost connection loses nothing.
- If somebody else or a program wrote the file since you opened it, Save stops and asks before writing over it.
- How it writes: your own file with a single name, no access list and your own group is written beside itself and then takes the name, so the file is never half written. Any other file is written in place, keeping its owner, group and rights, after a copy beside it (the name with six random signs and ~ at the end); the copy is removed when the file is whole, and if the connection breaks in between, the message names the copy. A file name~ of your own is never touched. A link is followed to its file and never replaced.
- A file goes back only to the server it was opened from: if that server's entry in the SSH client leads to another address, port or user by now, Save writes nothing and says so.
- It reads and writes through SFTP inside the encrypted SSH connection, on your device. No command is run on the server, GateCape's server passes the bytes as for a terminal and cannot read them, and nothing new is kept there. One connection per server, closed after four minutes without use.
- Text files up to 4 MB. No new files, folders, renaming or deleting on a server yet. A file that is not UTF-8 is saved back as UTF-8.

## 1.194.0 (2026-12-27)
- New in Apps, Tools: Contacts, an address book. The people of your GateCape contacts are in it by themselves, and each can get a card with everything else you know of them; people with no GateCape get cards too. From a person of the messenger, Message, Call, Video and Profile are one press away.
- A card holds a photo, the parts of a name, a nickname, company, department and job title, any number of phones, mail addresses and addresses (each Home, Work or a label of your own), links to the person's pages on social networks or to any web site, a birthday (with or without the year) and other days, fields of your own making, groups, a note, and a star for favourites. Paste a whole address such as instagram.com/name and its network is found by itself.
- The list is searched by name, company, number or mail address, filtered by group, and says whose birthday comes in the next week.
- Import: vCard files (.vcf, versions 2.1, 3.0 and 4.0, with pictures) as phones, Apple, Google and mail programs write them, and tables (.csv) as Google Contacts and Outlook export them. Before anything is kept you see how many are new and how many you have already; a card you have gets what the file adds, and nothing of yours is removed.
- Export: all contacts, a group or the favourites, as vCard 3.0 or 4.0, or as a table for Google or for Outlook. One card can be saved as a file or sent to a chat.
- QR codes: every card has one that a phone's camera reads as a contact, and Scan a code reads such a code, from the camera or from a picture, and shows the card before it is saved. My card is your own card to show to others; nothing of it is shared before you do that.
- Find doubles joins cards that share a number, a mail address or a whole name, keeping everything from both.
- Cards are other people's details, so they are kept encrypted on your devices and travel only between your own devices, end-to-end encrypted: a device you add gets all of them, and a change or a deletion follows within seconds. GateCape's server can read none of it. Nobody in a card or in an imported file is looked up, invited or told. A file you export is not encrypted, and the app says so.
- Up to 5000 cards. Not yet: birthdays in the Calendar, writing a letter in Mail from a card (the mail address opens the mail program of the device).

## 1.193.0 (2026-12-27)
- Calendar: calendar files. The Calendar now opens and saves .ics files, the open format (iCalendar) that Google Calendar, Outlook, Apple's Calendar and Thunderbird all use. Press File in the Calendar to open an invitation or a whole exported calendar. You first see what the file holds and what it would change; nothing is kept before you press Add to Calendar.
- A file opened a second time makes no doubles: its events are updated, and one that the file calls off is removed. A colour you gave an event stays.
- Taken from a file: all-day events, repeats (every second week, Tuesday and Thursday, the second Tuesday or the last Friday of a month, a number of times or until a day), days taken out of a series, a single day that was moved or called off, reminders, the place, the note and the link of a video meeting, which becomes a button. A series keeps the clock of its place: a weekly call at 9:00 in New York stays at 9:00 there when the clocks change on different days. The names Windows gives time zones are understood. An event that repeats in a way the Calendar has no words for (every hour, for example) is taken with its first day only, and you are told.
- Save the whole calendar as one .ics file (your events and the calls still to come), or one event from its window, to open in another calendar.
- A calendar file in a chat has "Add to Calendar" under its name, and so has an invitation in a letter in Mail.
- A file from a chat or a letter is somebody else's: it can add events, and change or call off only events that came from a file, never one you made yourself. The window names every event that would change or go. Removing what such a file calls off, and taking its reminders, are ticks that you set.
- The file is read on your device and goes nowhere. Nothing in it is run or fetched, and people invited in it are not taken.

## 1.192.0 (2026-12-27)
- New in Apps, Tools: Tasks, for lists of things to do. Write a task in the line on top; the three signs under it give it a due day, a reminder and a repeat. Tick it when it is done: finished tasks are folded away under Completed.
- My Day is for what you want to do today, and is empty again the next morning. Important shows the tasks with a star, Planned everything with a due day, soonest first. "Tasks" is the list that is always there, and New list makes more of your own.
- A task opens as a page of its own, with steps, a note, My Day, the reminder, the due day and the repeat: every day, Monday to Friday, every week, month or year. A repeated task, ticked, comes back with its next day.
- Two views on a computer: List, with the details under each task, and Grid, with columns. Sort by newest, due day, importance or name.
- A reminder shows the task in a bar on top of the app. The notice outside the app says only "A reminder from your tasks". Tasks with a due day also stand in the Calendar, and a press there opens them in Tasks.
- Tasks are kept encrypted on your device and are the same on all your devices, sent between them end-to-end encrypted. The server learns only the minute at which to wake a device for a reminder. Tasks is downloaded when it is first opened.

## 1.191.2 (2026-12-27)
- Tester: an API key that goes into the address gets its percent signs, so a key with &, # or a space arrives whole. Beside that choice the Tester says that a key in an address ends up in the logs of the service.
- Tester: a service that sends a secret back in another form (as part of a Basic sign-in, or with percent signs) is shown with dots there too.

## 1.191.1 (2026-12-27)
- Weather: towns that you chose before 1.175 did not reach your other devices, because such a list was never sent. Now it is. If two of your devices each had towns of their own, both get all of them.

## 1.191.0 (2026-12-27)
- New in Apps, Tools: **Disk**, a small drive of your own. Upload files, sort them into folders, rename, move and delete them, look at pictures, and save a file back to the device. It is the same on all your devices, and a change on one shows on the others at once.
- Everything is encrypted on your device before it is stored: the files, their names and the folders. GateCape's server keeps them without being able to read them. It knows how many files and folders you have, how large the files are and when they changed.
- The key of the Disk lies in your Vault, so the Disk needs a Vault, and opening it asks for your master password and the fingerprint or face check of your device. Your other devices get the key with the Vault.
- A new Disk shows a recovery code once. If you lose all your devices at the same time, this code brings your files back on a new one; without it nobody can open them. You can make a new code at any time, and the old one then stops working.
- The server also looks at its own disk before it takes a file for a Disk, and takes none when less than 5 GB or a tenth of the disk would stay free (`DISK_FREE_BYTES`, `DISK_FREE_PERCENT`).
- Each account has 1 GB, for files of up to 100 MB each. Files on the Disk are not deleted after 30 days as files in chats are: they stay until you delete them or your account.
- Takes effect with the server's update. For whoever runs a server: `DISK=0` switches it off, `DISK_BYTES_PER_USER` and `DISK_BYTES_TOTAL` set the room per account and for all accounts together.
- Not yet: folders that are not encrypted, links for other people, and access by WebDAV.

## 1.190.1 (2026-12-27)
- Vault: every Vault has a name. You give it when you make the Vault ("Vault of @you" is offered) and change it in the Vault's settings; a Vault made earlier can get one there too. The locked Vault shows its name and your account, the question from another device names the Vault it wants to open, and the passkey and the backup file carry the name as well. So the Vaults of two accounts are not mixed up.
- Where the device's check was tried and failed, the Vault now says which step failed: the check showed an error or was cancelled, the keeper of the passkey gives no key for encryption, or no key came with the answer. Before, it said "this device has no check". The check log's link is there on a Mac too.

## 1.190.0 (2026-12-27)
- Monitor: servers behind a VPN. A Linux server in the Monitor can be reached through one of your VPN profiles: choose "Through the VPN ..." when you add it by its IP address, or take a server from your SSH client that connects through a VPN. "Look inside" goes the same way.
- Such a server is checked from your device, through the tunnel, not by GateCape's server: the keys of the VPN stay in your Vault. So Check now connects the VPN, and the Vault asks you; by itself the Monitor checks it only while the VPN is connected, and never opens the Vault on its own.
- For alerts about such a server while the app is closed, turn on "This server reports by itself".

## 1.189.0 (2026-12-27)
- Tester opens a Postman collection (v2.0 and v2.1): "Open a file" on its first screen. Folders, requests, headers, bodies (raw, form, GraphQL), variables and the sign-ins of the collection come along as a suite.
- Nothing of such a file is run. Its scripts are not brought in, and the Tester says how many it left out; a check of the status or the time written plainly in one becomes a check of the request.
- No token, password or key is taken from a file. Each becomes a secret of the suite with no value: you set it once and it is kept in your Vault, for the service that uses it.
- Variables can be taken from a Postman environment file, under "Variables and settings" of a suite.
- "Add a request from a cURL line": paste what a browser's developer tools or a manual give you. "Copy as cURL" in a request gives the line back, with secrets left as {{name}}.
- A request has a sign-in of its own: a Bearer token, a name and password (Basic), or an API key in a header or in the address. A secret may now stand in the query of an address; in the name of the service or its path it still may not.
- Not yet: forms with parts and files, OAuth 2.0, OpenAPI files, a history of answers, runs with a data file.

## 1.188.0 (2026-12-27)
- Tester, a new tool in Apps, Tools: tests for your own web services. A suite is a list of requests (GET, POST, PUT, PATCH, DELETE and more, with headers and a body), each with checks on its answer: the status, the time, a header, the text of the body, any field of a JSON answer. Run all sends them one after the other and shows which passed, what failed and what the answer had there.
- A value of one answer goes into the requests after it: sign in with the first request, take the token, and use it as {{token}} in the next ones. A suite also has variables of its own, such as {{base}} for the address of the service.
- A request goes encrypted from your device to your service. GateCape's server passes the bytes on and can read neither the request nor the answer, and the certificate of your service is checked on your device; one that is not accepted gets nothing, and there is no "go on anyway".
- A token or password is a secret of the suite: it is kept in your Vault, never in the suite, read at a run after you open the Vault, and sent only to the service it was kept for. If a service sends it back, it is shown as dots. On a device with no Vault a secret is asked for and forgotten when the window closes.
- Suites are on all your devices. A suite can be saved as a file and opened from one; the file names the secrets and holds none.
- For now: only https services that can be reached from the internet. Services behind a VPN and plain http come next. Redirects are not followed, an answer is shown as text and never drawn as a page, and up to 4 MB of it is read.
- (Server) New line `/tester`, built like the one of Mail: only what begins with a TLS handshake passes, only to port 443 and ports from 1024 up at public addresses, one request a line. For an account that is no administrator: 20 requests a minute, 500 a day, 10 different services a day, 50 MB a day. This server's own addresses only for administrators. `TESTER_RELAY=all|admin|off`; new table `tester_lines` (who, when, a sealed mark of the address, 14 days; `cli tester-who`). Needs a server apply.

## 1.187.0 (2026-12-27)
- New in Apps, Tools: the Code editor, for code and other text files, on a computer and on a phone. It colours some thirty languages, among them Python, JavaScript and TypeScript, HTML, CSS, JSON, YAML, Shell, SQL, Rust, Go, C and C++, Java, PHP, Markdown, Dockerfile and Nginx; the ending of a file's name chooses, or you choose by hand.
- Open files from your device, several at once, or start a new one. Each open file is a tab with its own steps back. Find and replace (Ctrl+F), lines indented by themselves, brackets that close themselves, long lines folded or running on, indenting with 2, 4 or 8 spaces or with tabs, taken from the file where it shows one.
- On a phone, a row above the keyboard has the brackets and signs that are hard to reach, arrows, and indenting.
- What you type is kept on this device by itself, encrypted; nothing goes to the server. Save gives the file back to your device, with the line ends it came with (Windows files stay Windows files); on an iPhone it opens the share sheet. In Chrome and Edge on a computer a file you opened is written back into the very same file, and "Save into a folder of this computer" chooses another place.
- It opens text only, up to 4 MB a file; a picture or a program is refused by name. The editor does not run programs.
- On gatecape.com the editor works with no account: files are drafts in the browser, and Save takes one along into GateCape or makes a file.
- The editor is downloaded when it is first opened, and each language when a file of its kind is opened.
- (For the next tools) Opening and saving files of the device now has one place, lib/files/device.ts, which the Documents editor will use as well.

## 1.186.0 (2026-12-27)
- Monitor: "This server reports by itself", for a server that cannot be reached from the internet, behind a VPN or a firewall. Turn the switch on for a Linux server and you get one line for its cron. The server then calls GateCape every minute, and your devices are told when the calls stop for five minutes, and again when they come back, also while the app is closed.
- The line holds a secret and is shown once. "New address" makes another one; the old one stops working at once. Nothing is told before the server has reported for the first time.
- GateCape's server keeps the name of the entry, for the alert, and the time of the last call. It keeps no address of your server and reads nothing that the call brings. Its own outages are not taken for your server's silence. Ten reporting servers for one account. Takes effect with the server's update.

## 1.185.0 (2026-12-27)
- New in Apps, Tools: Documents, a word processor. Write on a white page with headings, bold, italic and underlined words, colours and a marker, sizes, three kinds of letters, alignment, lists inside lists, links, pictures, tables with joined cells and a heading row, and page breaks. On a computer the usual keys work (Ctrl+B, Ctrl+Z, Tab in a table); on a phone the page is as wide as the screen.
- It opens and saves Word files (.docx) and OpenDocument files (.odt), the format of OpenOffice and LibreOffice, and opens plain text and web pages. The files are made and read on your device: nothing of a document goes to the server. Print, or make a PDF, from the More menu.
- What a file from another program has and a document here has not is left out, and you are told when the file had it: headers and footers, footnotes, comments, text boxes, charts. Tracked changes are taken as accepted. Fonts become one of three kinds, and spacing and the page layout are not kept. Old .doc and RTF files are not opened.
- In the messenger a document can be sent to a chat as a Word or OpenDocument file. Documents are kept encrypted and are the same on all your devices: one written here appears on the others, end-to-end encrypted, up to 2.5 MB each (a larger one, with many pictures, stays on the device it is on). On gatecape.com Documents works without an account, and Save takes a document along into GateCape or makes a file.
- The editor and the code for the files are downloaded only when Documents is opened.

## 1.184.1 (2026-12-27)
- Vault: a check log for Windows Hello, Face ID and fingerprints. Where the check fails, the locked Vault has a link to it. It shows each step of making and using the passkey, what the device answered and the error, and it has six tests that try other ways of asking. The log stays on the device, holds no password, key or code, and has a button to copy it.

## 1.184.0 (2026-12-27)
- New in Apps, Tools: VPN. It keeps the profiles of your own OpenVPN servers (the .ovpn files), and the SSH client can then reach servers that are only inside such a VPN: a server's settings get "Connect through", and its terminal opens through the VPN. The address of such a server is its address inside the VPN, such as 10.8.0.1.
- It is not a VPN for the whole device: nothing else on the phone or computer goes through it. A web app cannot do that.
- The VPN connection is made on your device and is encrypted between it and your VPN server; GateCape passes it on and cannot read it. The keys and the password of a profile are kept in your Vault and nowhere else, so every connection begins with the Vault's check. The rest of a profile travels to your other devices as the other tool settings do.
- Works with OpenVPN servers over TCP, with a certificate, a user name and password, or both, and with tls-auth, tls-crypt and tls-crypt-v2. Not yet: UDP, names inside the VPN (use the address), keys locked with a passphrase, PKCS #12 files. A profile that needs something that is not there is refused with the reason when it is added, never connected with less protection: a VPN server that cannot prove itself by the profile's authority is not connected to, and there is no "connect anyway".
- Lines of a profile that would run programs or write files are left out and named. Compression is refused.
- Like the SSH client, the VPN server is reached from GateCape's address. For 14 days GateCape keeps a sealed mark of which account connected to which VPN server, to answer complaints about abuse. One account has two VPN connections at a time, twelve hours each, and 1 GB a day: it is meant for terminals.
- This part is new: please tell us when a profile that works elsewhere does not work here.
- For who runs a server: the setting VPN_RELAY (all, admin, off), VPN_LINES, VPN_HOURS, VPN_BYTES_PER_DAY, and `vpn-who <address> <port>` in the server's command line. The server needs its update for this.

## 1.183.0 (2026-12-27)
- Monitor: a third kind next to Web site and Linux server, the API of a service. Adding starts with the choice of the three. For an API you give its health address, and if you like the status it must answer with (otherwise any from 200 to 299 is good), the longest time it may take, and what its answer must hold: a text, or a value at a field of its JSON, such as status = UP or checks.db.status = UP.
- Alerts work for an API as for a site: two wrong answers in a row, and your devices are told.
- GateCape's server asks the address with one GET and sends no key and no sign-in, so it is for a health address that is open. When the answer is to be looked into, the server reads up to 64 KB of it, compares, and forgets it; your device learns only yes or no. Takes effect with the server's update.

## 1.182.0 (2026-12-27)
- Spreadsheets and the tapes of the Pocket Synth are now the same on all your devices. A device that you add gets them, and a change or a deletion on one device reaches the others a few seconds after you stop working on it. They travel end-to-end encrypted between your own devices; GateCape's server cannot read them.
- If two devices change the same sheet or tape while one of them is away, nothing is lost: the newer one stays, and the other is kept beside it as "(other copy)".
- A very large one stays on the device where it is: a spreadsheet over about 1 MB, a tape over about 2.5 MB (a tape with all four microphone recordings fits).
- A device that you add also gets, once, the look of the app (Night Mode, skin, backgrounds of the chats with your own photos), the sound choices, and what the games hold: best results and games that were left open. From then on these are that device's own, so a phone can look other than a computer.

## 1.181.0 (2026-12-27)
- SSH client and Mail: a password that is already in your Vault can be chosen there. "Choose from the Vault" is in the password window of a server, in the form of a server (for the password, and for a key), and in both password forms of Mail. The list shows names, users and places, never a password; entries that look made for this server or mailbox come first.
- The chosen entry is remembered for that server or mailbox once the server has taken the password, so it is not asked again. An entry that named no place becomes the entry of this place; one that names a website stays as it is, and the server gets an entry of its own.
- You open the Vault once for it: after a choice it stays open for at most half a minute, and only for keeping that choice. Reading any secret asks again, as always.

## 1.180.0 (2026-12-27)
- Monitor: alerts while the app is closed. Every site and server in the Monitor has a switch, "Alert me when it stops answering", off until you turn it on. Your devices then get a notification when it stops answering, when it answers again, and for a web site 14 and 3 days before its certificate ends.
- What the switch means is written next to it: for that one site or server GateCape's server keeps the address and checks it every 5 minutes, around the clock, also when all your devices are off. It asks only what any visitor could ask (does the site answer, the certificate, does SSH answer) and never gets a password or a key; the look inside a server stays on your device. Turn the switch off or remove the entry, and the address is deleted from the server. It is deleted by itself when none of your devices opened the Monitor for 90 days.
- Against false alarms: one failed check is no alarm. The server asks again a minute later and tells you only when that fails too; "answers again" comes after two good checks. When most of the places it watches fail at once, the fault is likely its own connection, and it holds the alarms back, for a quarter of an hour at most. A site that lives on the same server as GateCape cannot be reported when that whole server is down.
- Limits: ten watched sites and servers for one account, each new or changed one counts among the places an account can check in a day, twelve alerts an hour at most. On an iPhone the notification says only that one of your sites does not answer, without its name. Takes effect with the server's update.

## 1.179.0 (2026-12-27)
- New in Apps, Tools: the Monitor. It shows at a glance whether your web sites and your Linux servers are up. Add a web site by its address, or a server by its address or from your SSH client; one line on top says whether everything answers, and every site and server shows its last checks as a row of marks.
- A web site: the status of its answer, how long the answer took, and how many days its certificate is still good, with a warning two weeks before it ends. An error page, a broken certificate or no answer in ten seconds count as down. You can give a page of its own for the check, such as example.org/health.
- A server: whether SSH answers at its port. For a server from your SSH client, "Look inside" signs in as you do and reads how long it has been running, its load, memory, every disk, services that failed and whether it waits for a restart. It only reads. It uses the password or key from your Vault and the server key you checked in the SSH client; where it would have to ask you something, it stops and says where to go.
- The checks run while the Monitor is open, every 1, 5 or 15 minutes, and when you press Check now. There are no alerts while the app is closed yet.
- GateCape's server asks each address for you, so your site sees a visit from GateCape. It keeps no list of what you watch and no results: both are on your devices, and the list goes to your other devices encrypted, as the settings of the other tools do. Only addresses on the internet can be checked, there are limits per account, and for 14 days a sealed mark is kept of which account had which address checked, to answer complaints about abuse. Takes effect with the server's update.
- The Monitor is for everybody who is signed in. On a server of your own it is for administrators until CHECKS=all is set.

## 1.178.0 (2026-12-27)
- Sign in with Microsoft or with ORCID, next to Google: buttons on the sign-in screen, and in Settings, Sign-in Methods to add one to the account you have. Microsoft takes personal accounts and those of a company or school. Each button appears once the server has been given that service's keys; until then nothing changes. In the browser only, not yet inside the iPhone and Windows programs.
- From Microsoft and ORCID we take the permanent id of your account there and the name you show, nothing else, and no permission to a mailbox or anything of yours. No email address is taken, so an account made this way has none; people find you by your @username. In your own list of ways you see the Microsoft user name or the ORCID iD beside each.
- The exchange runs between the two servers, and only the browser that started a sign-in can finish it, so a link somebody sends you cannot sign you in to their account or attach their account to yours.
- (Server) `server-setup.sh microsoft set` and `server-setup.sh orcid set` ask for the client id and secret and keep them where only the server reads them; run again to replace a secret.

## 1.177.0 (2026-12-27)
- Vault: text files. Add, Text file takes a file from your device, such as .txt, .env, .pem, .ovpn or .json, up to 200 KB, and keeps it under its own name. You can look at it, copy it, change it right there, and save it as a file again. It travels to your other devices and into the backup like every other entry.
- Only text fits: a picture or another file is refused, and so is a larger one.
- All text files together can have about 9 MB, so that the Vault always fits into its backup and reaches a new device whole.

## 1.176.0 (2026-12-27)
- Mail: Outlook, Hotmail, Live and Microsoft 365 mailboxes. They sign in at Microsoft, in a window of Microsoft, so neither Mail nor GateCape sees the password. What Microsoft gives back stays in the memory of the Mail window and is kept nowhere.
- Microsoft lets an app in a browser stay signed in for a day, so its window comes again about once a day. A mailbox of a company or a school may need the approval of its administrator.
- A sign-in at Microsoft is used only with Microsoft's own mail servers: a mailbox that names another server gets none.
- Works once the server knows the app's ID at Microsoft (MICROSOFT_CLIENT_ID); until then such an address is refused as before.

## 1.175.1 (2026-12-27)
- At an old address nothing stands over the chats any more. The way to gatecape.app is in Settings there, in the row "GateCape is now at gatecape.app".

## 1.175.0 (2026-12-27)
- A device that you add to your account now gets the settings of the tools as well, not only the chats: the servers of the SSH client, the mailboxes of Mail, and the towns and units of Weather. The Vault came along before already. Later changes follow on all your devices: a server added on the computer is on the phone, a deleted one goes everywhere.
- They travel end-to-end encrypted between your own devices, as the Vault does; GateCape's server cannot read them. No password and no private key is among them: those are in the Vault, and the list only names their entry. What a device still keeps for itself (a password or key behind its own check) stays on that device; such a key shows on the others as "on another of your devices only" until you move it to the Vault.
- The key that a server showed comes along with the server, so a new device does not ask about it again. A key that a device already knows is never replaced by what another device says.
- Not copied yet: spreadsheets, tapes of the Pocket Synth, skins and chat backgrounds, game results.

## 1.174.1 (2026-12-27)
- Vault: when the passkey was made and Windows Hello then refuses its first use, the Vault no longer asks for Windows Hello again. It goes on at once as on a device without such a check: made on the phone, confirmed on the phone.

## 1.174.0 (2026-12-27)
- SSH client and Mail keep passwords in the Vault. With a Vault on the device, a password you choose to keep, and every new SSH key, goes there and nowhere else: it is on all your devices, and opens with your master password. The choice "on this device" is gone.
- What was kept on a device before still opens there. The SSH client shows a button "Move to the Vault" that moves all of it in one go; Mail moves its password to the Vault the next time you open the mailbox, and asks for the Vault for that.
- A password from the Vault goes only to the user and the server it was kept for. If the address, the port or the user of a server or mailbox is another one now, it is not sent, and you are asked to type it.
- With no Vault yet, Mail asks for the password each time and says where to make a Vault. The SSH client still keeps passwords behind the device's own check there, as before.
- On a device linked a moment ago Saved Messages no longer stands in the list twice.

## 1.173.6 (2026-12-27)
- SSH client on a phone: the terminal now ends above the keyboard, so the line being typed and the row with Paste, Tab and the arrows stay in sight. On an iPhone room is left for the phone's own bar with the two arrows and the tick, which a web page can't remove.

## 1.173.5 (2026-12-27)
- Mail: when the check of the device fails (Windows Hello, Face ID, a fingerprint), the mailbox is added and opened all the same. Mail says that the password was not kept, and you type it when you open Mail.

## 1.173.4 (2026-12-27)
- Mail is open to everybody who is signed in, not only to administrators. The limits on connections and on sending per account stay. Takes effect with the server's update.
- Where a server keeps Mail for its administrators, the form for a mailbox now says so before a password is typed, and a refused connection names its real cause.

## 1.173.3 (2026-12-27)
- Mail: for Gmail, Yahoo, AOL, iCloud and Fastmail the form now has a link straight to the page that makes an "app password", with the steps there in three lines, and what to do when Google says it is not available (switch on 2-Step Verification first).

## 1.173.2 (2026-12-27)
- Vault on a computer where Windows Hello ends in an error ("There was a problem signing in with your passkey"): the Vault no longer stops there. A link leads on: make the Vault on your phone, and open it on the computer with the master password and a confirmation on the phone.
- Where the device says at once that its check gives no key, it is no longer asked for one, and the passkey that was of no use is taken out of your list where the browser can do that. A second try no longer makes a second passkey.

## 1.173.1 (2026-12-27)
- At an old address the line over the chats now says plainly that this window is the old address, and that GateCape is at gatecape.app. Who has moved already hides it with "I have moved. Hide this line"; the chats in that window stay.

## 1.173.0 (2026-12-27)
- With a private profile, a group that somebody you do not know puts you into shows you by your @username only. Your name, photo, About and status reach the people there once you write in it. A group where you know everybody, and every chat you already have, stays as it was.
- Whoever runs a channel sees the name of a subscriber with a private profile only if that person joined by themselves.

## 1.172.0 (2026-12-27)
- A private profile now has an address too. It shows the @username, "Profile is private" and a Message button, nothing else. People can find you by your @username whether your profile is public or private.
- Your name and photo stay closed to somebody who finds a private profile, by @username or by exact email, or who writes to you first. They see them once you answer. People you already talk with see you as before.
- The same holds for a public profile with the eye off on Name or Photo.

## 1.171.0 (2026-12-27)
- For whoever runs the server: uploaded files can now live on several servers. What a file is (whose, until when, kept or not) moved from a small file beside each upload into the database; the bytes stay in the server's folder. When two servers know of each other, each copies what it lacks from the other within seconds, a download that comes too early fetches the file first, and a deleted file is removed on both. Any one server can then be lost without losing a file. See "Several API nodes" in deploy/README.md.
- On one server nothing changes: the files stay where they are and are taken into the table at the first start. The storage shown for Saved Messages is now counted in the database instead of by reading the whole folder at every upload.
- Needs the server's update. Nothing changes for people.

## 1.170.0 (2026-12-27)
- For the admin: Backend, new in Settings. It shows how the servers are doing right now: every node (running or silent, for how long, version, load, memory, disk, open connections), the database, Redis, housekeeping and what the monitor last saw. It refreshes itself while it is open.
- The page only shows: nothing on it starts, stops or changes a server. It opens for an admin with a passkey, like Moderation, and holds nothing about any person.
- Needs the server's update; until then the row is not there.

## 1.169.0 (2026-12-27)
- For whoever runs the server: the API can now run as several nodes on one database. A node keeps nothing in its own memory that another node would need: the request limits and budgets, the QR codes of devices that are being added, the games' waiting rooms and the key of file links are shared, and housekeeping runs once, not once on every node. A node can be added or stopped at any moment; the apps connect to another one. With one node, as today, nothing changes. See "Several API nodes" in deploy/README.md.
- When Redis stops, nothing waits for it any more: messages go on, limits are counted per node meanwhile, and /health says so.
- A node that starts beside running ones no longer touches the tables when they are already what its version wants.
- A server whose database has no accounts at all (a new machine before its data has arrived) tells devices "not now" instead of "signed out", so that no device erases its chats because of it.
- New addresses for the server's own checks: /ready (this node reaches the database), and the containers show whether they are healthy in `docker compose ps`.
- `E2E_NODES=3 bash e2e/run-all.sh` runs the browser tests against three nodes behind a balancer.
- Needs the server's update. Nothing changes for people.

## 1.168.0 (2026-12-27)
- Long chats stay fast: a chat with thousands of messages opens and scrolls as quickly as a short one. Older messages come in as you scroll up; search, pinned messages and the place where you left the chat still lead there.
- The app starts faster: the part for calls is loaded right after the start instead of with it.
- On a phone held sideways the row of tabs is lower and leaves more room.
- Small things: the Reply and React buttons beside a message no longer lie over the text on a touch screen, the ticks in Privacy keep their shape, and the row of reactions fits a narrow screen.

## 1.167.0 (2026-12-27)
- New in Apps, Tools: Money. Your Monobank cards, accounts, business accounts (FOP) and jars in one window, each with what is on it, and the sum of everything in hryvnias, dollars or euros at the bank's rates. For every card and jar: what came in and went out, 31 days at a time, with search.
- It only reads. Money never sends a payment.
- To connect, make a token on the bank's own page, api.monobank.ua, and paste it into Money. The token goes into your Vault, so Money needs one, and opens with your master password and the fingerprint or face check. It locks itself after five minutes without a touch.
- Your device asks Monobank directly. GateCape's server sees neither the token nor a sum. What is shown is kept encrypted on the device only, and Disconnect deletes it and the token.
- Monobank answers each question once a minute, so the buttons wait for that.
- Revolut and Wise are not in it: neither lets a private person connect an account of their own.
- (Needs the server update: the site's rules must name the bank's address. Until then Money says so.)

## 1.166.0 (2026-12-27)
- New in Apps, Tools: Mail. Read and write the mail of the mailboxes you already have, at a provider or on a server of your own: IMAP with its folders, POP3, and sending with SMTP. Several mailboxes, answering, forwarding, files, moving, deleting, stars and search.
- Your password and your letters are encrypted on your device for your mail server, and the certificate of the mail server is checked on your device. GateCape's server only passes the encrypted bytes on and cannot read them. It connects only to the ports of mail programs and passes nothing unencrypted.
- A password is kept only if you choose so: on the device, where it opens with Face ID, a fingerprint or Windows Hello, or in your Vault. Letters are not kept on the device; they stay on your mail server.
- A letter can run nothing, and pictures from other sites are not loaded, so a sender does not learn that you opened it. A link shows where it really leads before it opens.
- Gmail, Yahoo, iCloud and some others want an "app password" that you make in their settings; Mail says so when you type such an address. Outlook, Hotmail and Microsoft 365 do not work yet: they let mail programs in only through Microsoft's own sign-in.
- Your mail server sees the connection coming from GateCape's address. For 14 days GateCape keeps which account connected to which mail server (a sealed mark of its address), to answer complaints about abuse; there are limits on connections and on sending per day.
- An answer that a letter sends to another address than its sender's says so above the letter you write.
- On a server of your own, Mail is for administrators until MAIL_RELAY=all is set.
- Needs the server's update; until then Mail says that the server cannot open connections yet.

## 1.165.3 (2026-12-27)
- The public page can link to ORCID and ResearchGate too: write your ORCID iD or the name of your ResearchGate profile, or paste the address.

## 1.165.2 (2026-12-27)
- Vault: a master password that is easy to guess, or one that very many people use, is no longer refused. The Vault says so once, and "Use it anyway" takes it: the choice is yours. Only the length stays a rule, 8 characters.

## 1.165.1 (2026-12-27)
- Sign-in Methods: the week before an older way can be removed is lifted only by a passkey that is itself older than a week, not by one added a minute ago.

## 1.165.0 (2026-12-27)
- Sign-in Methods, new in Settings, Privacy and Security: the ways that open your account. You can add a second Google account that opens the same account, and remove one you no longer use. (Needs the server update.)
- Each way leads to one account only, and accounts are not joined by email. The last way cannot be removed. A way is added or removed only from one of your approved devices, with your passkey if the account has one, and your other devices show a notice.
- Every device of yours shows a notice when a way is added or removed, also a device that was closed at the time, until you dismiss it. On an account without a passkey an older way cannot be removed for a week after a new one was added, so nobody with a minute at your unlocked device can swap your sign-in for theirs.
- Nothing changes for existing accounts: the Google account you use opens the same account with the same chats. The server keeps no password: only the id Google gives for the account.
- (Server) An account now has a list of ways to sign in instead of one Google account. This is the base for more ways later.

## 1.164.2 (2026-12-27)
- My Profile says in words what is public: a line at the top for the profile as a whole, and "Public", "Not public" or "Only you" next to every part. The eye on a part of the public page now carries the word too.

## 1.164.1 (2026-12-27)
- Weather shows Celsius and km/h for everybody. Before, a browser set to US English got Fahrenheit and mph, wherever the person was. Fahrenheit, mph and m/s are still there, at the bottom of the Weather window, and your own choice is kept.

## 1.164.0 (2026-12-27)
- The eye on Name and Photo of your public page now holds inside GateCape too: people you share no chat with see only your @username in Browse and when they look you up. People you chat with see you as before.

## 1.163.1 (2026-12-27)
- New icon for GateCape: the snowy mountain now has a gate, two doors of ice standing open on a sunset over the sea. It is on the Home Screen and desktop icon, in notifications, on the log-in screen, on gatecape.com and on the picture shown for a link to the site.
- The smallest sizes, such as the browser tab, are a flat drawing of the same mountain with a lit doorway, so that the gate stays readable.
- An app that is already installed: Android replaces the icon by itself within a day or two. Chrome on a computer offers it in the app's ⋮ menu as "Review app update". An iPhone or iPad keeps the icon it was installed with.

## 1.163.0 (2026-12-27)
- A public profile now has a page of its own at gatecape.app/profiles/ with your username: photo, name, a status line, a few words about you, links to Instagram, Facebook, Patreon, TikTok, YouTube and LinkedIn, what you offer and look for, the games you would play, and your Public photos.
- You decide what is on it. In Settings, My Profile, Public page, every part has an eye: with the eye off, that part is not shown to anyone. The green "online" dot is off until you switch it on.
- "Message" on a page leads through the sign-in straight into a chat with that person.
- Admins see every part of a person's page on the profile card, the switched-off ones marked Hidden.
- Needs the server update; until then the page looks as before.

## 1.162.1 (2026-12-27)
- Skins have shorter names in Settings, Skin: Breeze is now TG, Meadow is WA and Y2K is ICQ. Retro, Modern and Classic keep theirs, and the skin you chose stays.

## 1.162.0 (2026-12-27)
- CapeTown is now GateCape. The messenger moves to gatecape.app, everything about it and the games and tools to gatecape.com.
- Your chats, keys and account stay as they are. If you use the address from before, it goes on working and a line over the chats shows how to bring your chats to the new address.
- Short links: gatecape.com/games/ and gatecape.com/tools/ for everyone, gatecape.app/profiles/ with a username for public profiles. The old links lead to them.
- (Server) One update of the server is needed first: it lets the new addresses in.

## 1.161.2 (2026-12-27)
- SSH client: passwords and keys kept on a device now open only with its fingerprint or face check, at every connection. They are encrypted with a key that the device gives out only after that check, so without it nobody can read them there, CapeTown's own program included.
- What was kept before is put behind the check the next time you connect. A device with no such check keeps no passwords, and takes a new key only with a passphrase or into the Vault.
- A kept password that the server refuses is deleted at once instead of being sent again each time. A kept password also belongs to its address and user: change one of them and you are asked again.

## 1.161.1 (2026-12-27)
- SSH client: pasting. On a phone the Paste button now stands first beside the extra keys and stays in sight. If the browser does not hand over the clipboard, a field opens to paste into.
- On a computer Ctrl+V, Ctrl+Shift+V, Cmd+V and the right click paste. A single copied command waits for Enter. Several lines are shown and asked about first where they would run at once.
- Hidden control characters in copied text are left out, so that a web page cannot press keys in your terminal.

## 1.161.0 (2026-12-27)
- Weather, new in Apps, Tools: the weather now, hour by hour and for the days ahead, with rain, wind, humidity, UV index, sunrise and sunset. Keep up to twelve towns. Celsius or Fahrenheit; km/h, m/s or mph. (Needs the server update.)
- 110,000 towns of the world are looked through on your device, also by their names in other languages and alphabets. "The town next to me" keeps your exact position on the device: the server is asked only about the nearest town.
- The forecast comes from MET Norway, the Norwegian weather service, through our server. The server is asked about a town, without your account, and MET Norway sees only our server.
- The last forecast stays on your device, encrypted, for when there is no connection.
- Request limits also work for IPv6 networks. (Server.)
- Weather is also open to everyone, with no account, at gatecape.com/tools/weather/.

## 1.160.0 (2026-12-27)
- Translator in Apps, Tools: Offra, now in CapeTown. English, French, German, Italian, Spanish and Ukrainian, in every direction.
- The translation is made on your device: what you type goes to no server. Load a language once (15 to 27 MB for each direction), and it works without internet.
- Speak instead of typing, where your browser can write down speech. It may send the sound to its maker for that, so CapeTown asks first. The translation can be read aloud by a voice of your device.
- Your texts are not kept, and languages you no longer need can be deleted.

## 1.159.0 (2026-12-27)
- Vault: it now opens with two things together, every time: the master password, and the fingerprint, face or PIN check of the device. One of them alone opens nothing, not even a stolen copy of the Vault. That is why 8 characters are enough for the master password now; passwords that very many people use are refused.
- On a computer without such a check you confirm on your phone: the computer shows a number of four digits, and you type it there. A phone or computer that opens the Vault for the first time asks in the same way.
- A Vault from before moves over the next time you open it on a device with a fingerprint or face check. The entries and the master password stay. You get a new recovery code: write it down, save a new backup, and delete the old backup files, because they still open with the old password alone.
- The recovery code now also opens the Vault on a device without a check, to read only.

## 1.158.1 (2026-12-27)
- Signing in on a device after another account was removed there starts from a clean page.

## 1.158.0 (2026-12-27)
- A public profile has an address of its own: gatecape.app/profiles/ and the @username. It opens for anyone, also without an account, with the name, photo, services and Public photos of the profile. From there one button leads to a chat. (Needs the server update.)
- Signed in, the same address opens the profile in CapeTown, and such a link in a chat opens right there. Settings, My Profile shows your own link, and every profile has "Copy Link to Profile".
- A private profile has no such page: its address says the same as one that does not exist.

## 1.157.0 (2026-12-27)
- Calendar, new in Apps, Tools: month, week, day and a list. Every call you schedule in a chat, or that somebody schedules with you, is in it by itself; moved or cancelled in the chat, it changes there too. Join, Going, Can't and the way to the chat are in the calendar.
- Schedule a call right from the calendar, with a person or a group. A scheduled call now has a length, from 15 minutes to 4 hours.
- Events of your own: all day or by the hour, once or repeated, with a reminder, a colour, a note, and a place or a link. A Zoom, Teams or Meet link becomes a button.
- Your events are kept encrypted and go only to your other devices. The server learns only the minutes at which to wake a device for a reminder.
- Calls has a way to the Calendar. "Add to Calendar" on a scheduled call is now "Calendar File": it saves a file for another calendar, such as Outlook.

## 1.155.4 (2026-12-26)
- Deleting a message opens a small menu with only the choices: "Delete for me and" the other person, and "Delete for me". A tap beside it closes it.

## 1.155.3 (2026-12-26)
- The old address is closed: every browser goes on to the new ones. Nothing you had there is deleted. If you miss chats, open the old address with /app#stay at its end in a new tab and approve your new device from there.
- An installed app from the old address and the Windows program keep working.

## 1.155.2 (2026-12-26)
- The old home page now leads straight to the new one. If your chats are still in this browser at the old address, it keeps showing the way to them.

## 1.155.1 (2026-12-26)
- SSH client: connecting to the server that CapeTown itself runs on is for its administrators only. The message now says so, and what the account needs, instead of naming a server that cannot be reached.

## 1.155.0 (2026-12-26)
- Files over 100 MB, up to 2 GB, can be sent in a chat. They go through Share-IT and can be downloaded for 7 days, or for a shorter time in a chat with disappearing messages. The message says until when. (Needs the server update.)
- Such a file is encrypted on your device first. Share-IT gets only unreadable parts with no name; the key and the name travel in the encrypted message.
- The chat stays usable while a large file is on its way, and a broken connection does not start it from the beginning. CapeTown has to stay open meanwhile.
- "Delete for everyone" also removes a large file from Share-IT, if you do it on the device that sent it. Large files cannot be forwarded or sent as view-once.

## 1.154.3 (2026-12-26)
- Mines, Sudoku and Solitaire: the note about a record goes when the next game begins, as in the other games. It stayed over the buttons until it was closed.

## 1.154.2 (2026-12-26)
- The note about a record goes away when you start the next game. Before, it stayed over the buttons of the game until you closed it.
- A chat with new messages opens right at the first of them, also on a slow device.

## 1.154.1 (2026-12-26)
- A message that its author deletes for everyone at the very moment a new device of yours takes over the old messages no longer stays on that device.

## 1.154.0 (2026-12-26)
- SSH client: keep the password of a server, or a key, in the Vault. It is read from there right before the sign-in, after the Vault has asked for your fingerprint, face or master password, and it is no longer kept in the SSH client. The Vault is on all your devices, encrypted.
- Nothing is moved by itself: choose "In the Vault" where you enter a password, or press the lock beside a key. Without a Vault all stays as it was.

## 1.153.0 (2026-12-26)
- Vault in Apps, Tools: a place for passwords, SSH keys, other keys and notes. Everything in it is encrypted on your device with a master password that only you know. Our server never gets it and can't read what is inside.
- Face ID, Touch ID, a fingerprint or Windows Hello is asked before a password is shown or copied, and again after a minute. The check is part of the encryption: without it there is no key. The master password is asked again every 14 days, and each time where the device or browser has no such check.
- Search, a generator for strong passwords, a check for weak and repeated ones, earlier passwords, and import of a CSV file from Google, Apple, Bitwarden and others.
- The same Vault on all your devices: it travels between them encrypted. Each one asks for the master password. If two devices change the same entry at once, both versions are kept.
- A recovery code, shown once, opens the Vault if you forget the master password. Without both, nobody can open it. Signing out deletes the Vault from that device, so CapeTown warns you first; an encrypted backup file can be saved at any time.

## 1.152.0 (2026-12-26)
- SSH client, new in Apps, Tools: keep your servers in a list and open terminals on them, several at once, on a computer and on a phone (with a row for Esc, Tab, Ctrl, Alt and the arrows). Needs a server update.
- Sign in with a password, with a key, or with the questions a server asks (such as a code). OpenSSH, PEM and PuTTY (.ppk) keys can be opened, and a new key can be made here. A password is kept only if you want that; a key's passphrase is never kept.
- SSH runs on your device. CapeTown only passes the encrypted bytes on to the server: it cannot read what you type or see, and it does not get your passwords or keys. Your servers and keys are kept encrypted on this device only.
- The first time, the key of a server is shown so that you can check it. If it changes later, CapeTown stops before anything is sent and says so.
- Only servers that can be reached from the internet, and a limited number of connections: 3 at once, 8 a minute, 60 a day, to 10 different servers a day. To your server they come from CapeTown's address, not yours.
- For 14 days CapeTown keeps a sealed mark of which account connected where, to answer complaints about abuse. It is not a readable list of your servers.

## 1.151.0 (2026-12-26)
- Pizza Driver, the road signs game for children, is now seen at a slant: houses, trees, cars, people, traffic lights and signs stand up from the map. No sign hides behind another.
- It gets harder as you play. Thirty trips instead of twenty: the first ones stay small and easy, then the towns grow to twenty crossings with up to fourteen cars and five pizzas to bring. From trip 16 on the next sign is shown without words.
- New on the road: roundabouts, level crossings with bars and a train, closed roads, and an ambulance that goes first when its blue light is on.
- On a phone a large town is shown in part and the picture follows the car; a pizza at the edge points to the house.
- The next three trips are always open, so nobody has to sit through what is too easy. Stars you already have are kept.

## 1.150.0 (2026-12-26)
- The tools are open to everyone now, with no account: the spreadsheet and the Pocket Synth, at gatecape.com/tools/. What you make there is a draft in your browser. Save leads to gatecape.app: sign in, and the table or the tune comes along and is kept when you say so. Or save it as a file.
- The open games have moved to gatecape.com/games/, so the site is ordered like Apps in the messenger. Links to the old addresses still work, and saved games are still there.
- In the messenger these addresses open the game or tool in your own account, for example gatecape.app/apps/games/chess/. If you are not signed in, it opens after the sign-in.

## 1.149.1 (2026-12-26)
- iPhone: the phone's own bar with two arrows and a tick no longer stays over the message field after the keyboard has gone down.

## 1.149.0 (2026-12-26)
- The public games: when a game ends among the first ten of its Hall of Fame, a note says that it is a record and which place it is, and leads to gatecape.app to sign in. The result comes along: the sign-in screen names it, and after signing in one button puts it in the Hall of Fame, with no need to play it again.
- Nothing about the game is sent before that button is pressed. The result travels in the part of the link that browsers keep to themselves, waits on the device for a day at most, and a link opened twice counts once. A link only ever makes an offer: nothing is entered unless you press the button.
- "Sign in" in the windows of the public games leads to the messenger. It led to the home page of the information site.

## 1.148.1 (2026-12-26)
- Administration: accounts with the admin role now get the full list of accounts in Contacts, Browse people, as the CapeTown support account does: private, not listed and suspended ones are marked, and there is a Private filter. The role counts only with a passkey on the account; moderators and everybody else see the same list as before. No email is shown. Needs a server update.
- The profile page of an admin or a moderator says so: "Admin" or "Moderator" under the name, for everybody. Other profiles show nothing. Needs a server update.

## 1.148.0 (2026-12-26)
- Share-IT in Apps, Tools: send big files by a short link that ends by itself after some days or downloads. It opens share-it.site in your browser, where no account is needed. CapeTown passes nothing on to it.

## 1.147.6 (2026-12-26)
- The two addresses in the notice at the old address are links.

## 1.147.5 (2026-12-25)
- Fixed: a match of Preferans for three could end by itself for everybody at the end of a deal, mostly when one of the devices was slow.

## 1.147.4 (2026-12-25)
- Fixed: a message that came while the window was closed to the icon by the clock, minimised or locked was announced, but if its chat was the one left open, nothing in the list showed it. It now stays unread, with its number in the list, until you are back at the window.
- The sender now sees such a message as read only when you have come back to it, not when it arrives.
- A line "New messages" stands above the first new message, and the chat opens there.
- A move in a game, a result in a challenge or a changed scheduled call that you were told about while away now puts a dot on its chat.
- No notification any more for messages you have already read on another device by the time this one gets them.
- No more row of "New activity" notifications while a new device is linked and messages are copied to it. (Needs the server update.)

## 1.147.3 (2026-12-25)
- Fixed on the server: every device was signed out 30 days after its sign-in, and a device that is signed out erases its chats. An approved device now stays signed in for a year after it was last used. Removing a device in Settings, Devices still ends it at once.

## 1.147.2 (2026-12-25)
- At the messenger's new address on a computer the list of chats no longer offers to install CapeTown, because many people already have it. The button is still in the menu.
- The old address says that CapeTown has moved, with the way to the new ones. If you are signed in there, a line over your chats shows in a few steps how to bring them to the new address. Until then everything stays there as it was. The Windows program needs nothing.
- Before you sign out of a device that has just been asked to send its chats to a new one, CapeTown says so.

## 1.147.1 (2026-12-25)
- Fixed: the icon files for installed apps could not be reached on the live site, so Android and Chrome kept the old icon. They now have an address that works.
- Fixed: for the same reason a browser could not install or update the part of CapeTown that shows notifications while the app is closed. It repairs itself the next time CapeTown is opened.

## 1.147.0 (2026-12-25)
- Pizza Driver, a new game for children in Apps, Games: bring the pizza through a small town seen from above and learn the road signs on the way. Hold an arrow and the car drives that way, let go and it stops.
- Twenty trips. The first eight bring one or two new signs each: stop, give way, priority road, traffic light, zebra crossing, no entry, one-way road, blue arrows, not faster than 30, and who goes first where there is no sign.
- The next sign stands in large beside the arrows, with a few words on what it asks for. The other cars keep the rules too.
- No clock and no crashes. After a mistake the car stops and the game shows the sign once more; a trip without a mistake brings three stars. The stars stay on the device.
- Driving on the right, with the signs used in Germany and most of Europe.

## 1.146.0 (2026-12-25)
- Skins now change the whole look, not only the colours: what lies behind a chat, the shape of the messages, the letters, the icons, the call screen, and a sound of its own for new messages. Settings, Skin. All drawings and sounds are our own.
- Breeze is new: seaside drawings, bubbles with tails, the time on the last line of a message. New people start with it; if you were here before, your look stays.
- Y2K is new: a desktop window of the year 2000, with a tight contact list, a blinking letter for unread chats and the chat as a log with coloured names.
- Retro is new: a green screen with Night Mode on, printer paper with it off.
- Meadow and Modern are drawn anew. Classic stays as it was.
- The message sound plays while the app is open and can be turned off in Settings, Notifications and Sounds. Classic has none. A skin is downloaded only when you choose it.
- On a phone, the button to the newest messages no longer sticks out over the edge.

## 1.145.1 (2026-12-25)
- Small preparations for the new address.

## 1.145.0 (2026-12-25)
- A new information site (today gatecape.com), with the home page, how the encryption works, help, what's new, and the free games.
- The messenger is getting an address of its own (today gatecape.app). The present address keeps working, and your chats stay where they are.

## 1.144.1 (2026-12-25)
- A damaged message, or one from a changed app, can no longer stop a chat from opening.
- If the connection breaks while photos are being sent, a second try never makes one arrive twice.
- Photos that were uploaded but then not sent are removed from the server at once, or as soon as the connection is back.

## 1.144.0 (2026-12-25)
- Preferans for three people, each on their own device. In Preferans press Friends, choose the length of the match and a group; the group gets a card with a Join button, and you play when three are here. A chat and a voice call for the three are at the table.
- Nobody deals. The three devices shuffle the deck one after another, prove to each other that it is still the same deck, and a card opens only when all three agree. So no player, nobody else in the chat and no server sees a card that is still hidden, not even with a changed app, unless two of the players work together.
- At the end of a deal every device checks all of it before the score counts. An app that breaks the rules ends the match, and its player is named.
- You can close the window and come back to the same cards on the same device, for two days. If somebody stays away for two minutes, the other two can end the match; the deals played to the end count.
- The result goes to the chat. For points only.
- No server update needed.

## 1.143.0 (2026-12-25)
- Sending photos has a new screen. The photo is large, the caption is at the bottom next to a round Send button, and the file name and size are gone. On a phone it fills the whole screen.
- Several photos at once: a strip shows them with their numbers in the order they will arrive. Tap one to see it, take one out with the cross, add more with the plus.
- Photos and videos sent together arrive as one album, a grid with one caption. In full screen, swipe or use the arrow keys to go to the next photo. Up to ten in an album; more become a second one.
- The menu on an album is for all of it: forward, save, delete, react. With Select you can also pick single photos of it.
- View once is now the small "1" beside the caption, and the wand at the top opens drawing, text, masks and filters.
- If the connection drops while sending, Send goes on where it stopped, and nothing arrives twice.
- The chat list says "Photo" or "Video", or shows the caption, instead of a file name.
- An older app shows the photos of an album one under another.

## 1.142.1 (2026-12-25)
- New icon: the same mountain with a speech bubble, now a real one, with snow, rock and ice. It is on the Home Screen and desktop icon, in notifications, on the log-in screen and on the picture shown for a link to the site.
- The smallest sizes (the browser tab, the logo at the top of the home page) are a flat drawing of the new shape, snow above and ice below, so that it stays readable.
- An app that is already installed: Android replaces the icon by itself within a day or two. Chrome on a computer offers it in the app's ⋮ menu as "Review app update". An iPhone or iPad keeps the icon it was installed with.

## 1.142.0 (2026-12-25)
- New game: Builder, a whole island made of cubes in 3D, all yours. A green meadow with a flat mountain, a red desert in the west, snow and fir trees in the east, and deep caves with coal, copper, crystals and sunstone. Old ruins hide chests.
- An inventory: a bar with eight places, a bag, and more than thirty things to make, beside a workbench or a kiln: picks and swords of stone, copper and crystal, shields, a sling, torches, lamps, doors, chests, a bed, ropes, glass, bricks and coloured cubes.
- Six kinds of monsters come at night and in dark caves: Grumbles, leaping Sproings, Puffcaps that spit spores, flying Flits, Rocklings that look like a stone, and every fifth night the King of the Grumbles. Light and closed doors keep them away.
- Hearts and hunger: apples, carrots from your own garden, eggs, stew. Sheep give wool, hens give eggs, and the penguins do nobody harm. A bed takes you through the night.
- A line under the picture says what to try next, nineteen goals from the first tree to the King. Free building has every cube without end, flying, and no monsters.
- On a computer the mouse looks round, digs and builds. On a phone the left thumb walks and the right one looks round; hold a cube to dig it, tap to put one down, or use the round buttons.
- Both islands are kept on your device. Builder is on the games pages too, with no account.
- The hall of fame of Builder and its "Played" number need the server update.

## 1.141.0 (2026-12-25)
- A new game in Apps and on the public games pages: Trains. There is a town in the top left corner, one in the bottom right, and no rails between them. Pick a piece of rail, tap the square it should go on, and join the towns before the first engines leave.
- Every train goes to the town of its own colour. Lay switches to build places where trains can pass, and tap a switch to throw it while they run. New towns open, the trains come closer together, and you go on building. What counts is how long you last.
- Easy has three hearts, slow trains, a plan drawn on the grass, and a train can be stopped with a tap. Medium has two hearts. On Hard there is one, and no train can be stopped.
- It can be sent to a chat as a challenge, with the same land and the same trains for everyone.
- The hall of fame of Trains and its "Played" number need the server update.

## 1.140.0 (2026-12-25)
- A new game in Apps and on the public games pages: Preferans, the classic card game for three. You play against two players of the computer, Misha and Alisa. Bids, talon, whists, half whist, open and closed cards, misère and all-passes are all in, with the Sochi way of keeping the score.
- The computer players think each move through on many possible deals. They see only what a player at their place may see, never your cards.
- The score stands on a sheet like the one players draw: pool, hill and whists of all three. The match lasts until the pools are full, at 6, 10 or 20, and is kept after every card.
- Advice tells you what the computer would do in your place. A match with advice gets no place in the hall of fame.
- For points only. The hall of fame and the play counter of Preferans need the server update; the game works without it.

## 1.139.0 (2026-12-25)
- The games have music: twelve tunes of our own in the FM sound of old consoles and sound cards. Rally has a surf guitar that plays alone while the lights count down, and the band comes in at the start; Volleyball has a sunny beach tune, Dungeon a slow dark one, Pirates a squeeze box, Kingdoms a lute. The puzzles and board games have something calm that stays further back.
- A new button with a note, next to the speaker, turns the music off and on for all games; the sounds have their own button as before. The choice is kept on your device.
- The music is quieter than the sounds of a game. It stops when the game is paused or over, when you leave the app, and during a call, a game's voice call, a recording or a voice message.
- Nothing is downloaded but the notes: your device makes the sound itself.
- No server update needed.

## 1.138.1 (2026-12-25)
- Volleyball has a dive, a leap to the side that ends in the sand, for a ball that is too far to run to. The ball always goes up from it, but you lie there for a moment.
- On a phone tap the left or right side of the pad twice; on a computer press S or the down arrow, or a side twice. The computer dives too, on Hard often, on Medium now and then, on Easy never.
- It works in the match between two people. Somebody with an older version sees a quick slide instead of the fall.
- No server update needed.

## 1.138.0 (2026-12-25)
- Rally has three levels now: Easy, Medium and Hard, under the tracks. It starts on Easy.
- On Easy the computer's cars are slow and clumsy: they run into each other, spin with stars over their heads, slide off the road into the tyres and lose time by it. A car that gets ahead of you waits, so the race stays together, and somebody driving for the first time can win.
- Medium has faster cars that slip now and then. On Hard they race in earnest and make no mistakes. Your own car never spins.
- In a race with friends the computer drives the empty places as on Medium.
- A good place brings more points on a harder level.

## 1.137.6 (2026-12-25)
- Volleyball on Easy can be won by somebody who plays for the first time: the ball is slower, a ring in the sand shows where it comes down, your touch is helped over the net, and the computer misses more, most of all when it is ahead.
- Medium has less of the same help and a softer rival. Hard and the match between two people are as before.
- On a phone: slow steps near the middle of the pad, a jump pressed a moment too early still counts, and a tap on the court jumps too. The words no longer hide the flying ball.
- No server update needed.

## 1.137.5 (2026-12-25)
- Dungeon: the right mouse button sends sparks too, just like the left one. Hold either of them and drag to turn; the browser's menu stays closed.
- No server update needed.

## 1.137.4 (2026-12-25)
- Kingdoms: the turn of the Lion and the Sun can be followed now. Their armies march at half the speed, one after another, with a frame in their colour and a line that says who goes where. The map moves only for what concerns you: attacks, castles that change hands, armies that come close. A tap on the map skips one march, the new Skip button all of them.
- Kingdoms: your number of castles no longer changes before the battle for one has been shown.
- No server update needed.

## 1.137.3 (2026-12-25)
- 3D Blocks: you can see at a glance that a piece has depth, not only while it turns. Two small solid pictures above the pit, Now and Next, show the falling piece and the coming one from the front; Now turns together with the piece.
- In the pit the glass is denser where a cube lies deeper, so a cube hidden under another one shows through. All pieces stay in the game.
- No server update needed.

## 1.137.2 (2026-12-25)
- Joining two chats with one person: the chat's timer for disappearing messages is always kept, and a verified contact whose security key has changed is joined only after you accept the new key.
- A message deleted while two chats are being joined stays deleted.
- No server update needed.

## 1.137.1 (2026-12-25)
- One person, one chat. When somebody set up CapeTown anew on another phone ("I lost my other devices") and wrote from there, you could end up with two chats with the same person. The app now joins them into one, by itself and also where it has happened already. All messages stay, in the order they were written.
- What still arrives in the older of the two is shown in the chat that stays. Pins, folders, planned calls and messages scheduled for later move along.
- No server update needed.

## 1.137.0 (2026-12-25)
- Every game shows how often it was played, by everybody together: "Played 1,284 times" under its title, in the app and on the public games pages.
- A game counts once somebody really plays it; opening a window is not enough. A game between people counts once for all of them. Playing without a connection is not counted.
- The server keeps one number per game and nothing else. What is sent is the name of the game, without the account. "How to play" says so.
- Needs the server update; until it is applied the games show no number. Counting starts at zero then.

## 1.136.0 (2026-12-25)
- Adding a phone, tablet or computer to your account with a QR code. On the new device choose Link with a QR code on the first screen; it shows a code and nothing has to be typed or signed in there. On the device you already use open Settings, Devices, Scan QR code, point the camera at it and agree. It becomes the same account with the same chats, not a second one.
- A device that signed in and waits for approval shows a QR code too, next to the six digits. Scan it from Settings, Devices or from the New sign-in window.
- An account with passkeys asks for the passkey before a scanned device is let in. The new device's key is checked against the QR code, so the server cannot exchange it.
- With App Lock on, adding a scanned device asks for its passcode, fingerprint or face.
- Each of your devices shows a notice when a device was added to your account, until you dismiss it. If it was not you, remove the device from there.
- Only scan the code of a device that is yours and in front of you: a scanned device can read all your messages.
- Link with a QR code on the first screen needs the server update; scanning a device that has signed in works without it.

## 1.135.3 (2026-12-25)
- A real window for an incoming call: the caller's photo and name with large Decline and Answer buttons. It fills the screen of a phone and opens in the middle of the window on a computer, over whatever is open, a game or a photo too. Before, a call was only a small strip at the top. A quiet call keeps the strip.
- A call that began while the app was in the background rings again when you open the app within two minutes. Before, the chat could show only "started a video call" with Join.
- No server update needed.

## 1.135.2 (2026-12-25)
- "Install app" now installs. A press on it brings up the browser's own install question at once, on Windows too; the window with the two ways and their descriptions is gone. The same goes for "Install on this computer" on the home page and for the button in the messenger.
- Some browsers let only the person start it: Firefox, Safari, and Chrome or Edge while they are not ready yet. There a small window shows the one thing to press, with a picture of it and, when it is in the address bar, an arrow up to it.
- Firefox on Windows can install CapeTown (version 143 or newer). The app used to say it cannot; that was wrong. Help and the home page now have its steps.
- The link to the separate Windows program is gone from the home page and Help while that program is on hold.
- No server update needed.

## 1.135.1 (2026-12-25)
- 3D Blocks on a computer: the keys are shown under the pit. The buttons Turn, Tip side, Tip over and Drop, until now only on a phone, are there for the mouse too, each with its key on it (Q, E, R, Space), and a line below names the rest: arrows move, Shift with Q, E or R turns back, F sinks the piece one layer, P pauses.
- No server update needed.

## 1.135.0 (2026-12-25)
- The app starts with a much smaller download. Each game is downloaded when you open it for the first time, and not with the app, so more games no longer make the start slower.
- If a game cannot be downloaded, the app says so and offers to try again. A game you have opened also works without a connection, until the next update of the app.
- No server update needed.

## 1.134.2 (2026-12-25)
- iPhone: the Apps page no longer comes up empty when you go back to it from a game low in the Games list. Every page now starts at its top.
- No server update needed.

## 1.134.1 (2026-12-25)
- Opening CapeTown no longer raises a notification for every message that came while it was closed. They show as the unread count, on the chats and on the icon.
- After a lost connection there is one notification with the number of new messages, not one for each. A call that ended meanwhile is no longer announced as ringing.
- CapeTown for Windows 1.1.1: notifications do not line up any more. There is one at a time, it goes away by itself, and opening the window removes it. The unread number is on the icon by the clock and now also on the taskbar button.
- No server update needed.

## 1.134.0 (2026-12-24)
- The gallery on your profile holds videos too: up to a minute and 50 MB each, with the length on the square. What the camera wrote into the file, such as the place and the time, is removed. MP4 and MOV files work.
- It has two parts now. Private is for you alone, on all your devices, end-to-end encrypted. Photos added before are there, and contacts do not see them any more.
- Public is for everybody who can open your profile: all of CapeTown if your profile is public, otherwise anyone who has a chat or a group with you. Public photos and videos are not end-to-end encrypted, and the app says so before you add one. Anyone can report them, and a moderator can take one down; the owner is told.
- One press moves a photo or video from one part to the other.
- Share makes a link to one private photo or video. A link for everyone opens without an account; a link for one person opens only in the CapeTown account you picked. The key is in the link itself, so the server cannot see what it shows, and nothing else of your gallery opens with it.
- You see all links to a photo, on each of your devices, and can switch each one off at any time. Deleting the photo, making it public or blocking the person ends them as well.
- A new device that asks to be let in is shown in front of an open photo.
- Public and Share need the server update; until it is applied the gallery has only the Private part.

## 1.133.1 (2026-12-24)
- A video in a chat shows a play button, and a press plays it full screen inside the app, with pause, a bar to move in it, and a button to save it. View-once videos play the same way, without the save button.
- iPhone: the chat no longer stays pushed down, with the message field cut off, after watching a video.
- No server update needed.

## 1.133.0 (2026-12-24)
- A new game in Apps: Kingdoms, a strategy game in turns. Three kingdoms, twelve castles and one land in fine pixel style: mountains, a river with bridges, forests, villages and old ruins, on a new map every time.
- You are the Stag; the computer plays the Lion and the Sun. Take castles, train spearmen, archers, knights and riders, and lead your hero. A kingdom without a castle is out.
- Tap an army and the place it should go: coins on the map show the way for today, and whoever does not arrive goes on tomorrow. Before an attack the game tells you your chances; the battle is played out before your eyes, and a tap skips it.
- Three levels, sounds, full screen, rules on a scroll, a phone held upright or sideways, and keys on any keyboard layout. The game is kept on your device after every march.
- Its own page on the site with no account, at /games/kingdoms/, and a hall of fame: the fewer days, the more points.
- The hall of fame of Kingdoms needs the server update; until it is applied the game plays as usual and its results are not entered.

## 1.132.0 (2026-12-24)
- A new game in Apps: Home Guard. You are home alone and burglars are on their way. Search the rooms, work out traps from what you find, and be ready before they climb in.
- Twelve things are hidden around the house, and three fit in your bag. Put one or two of them down at one of eleven places. There are 24 pairs that make a real trap, some of them only in a doorway: a bucket over the door, a pan on a rope, glue and a pillow. A notebook keeps the ones you have found and has a hint for each of the others.
- Tracks in the snow show which way each burglar will come, and a bubble what he is after. Block the front door with the chair, lock the kitchen window and call the police if there is time.
- Then they come. Lead them over your traps and keep away from them: a burglar who touches you or gets away with his sack costs a heart. Every night brings more of them; the big one breaks through what is blocked, and the masked one steps over simple traps.
- Tap or click what you want done. On a computer the arrow keys or W A S D run, E or Space acts, and 1, 2, 3 pick from the bag.
- Like the other games: sounds, full screen, rules at the first start, a challenge for a chat (the same house and burglars for everyone), and its own page on the site with no account, at /games/homeguard/.
- The hall of fame of Home Guard needs the server update; until it is applied the game plays as usual and its results are not entered.

## 1.131.0 (2026-12-24)
- Pocket Synth, a new tool in Apps, Tools: a small synthesizer with a screen, four coloured knobs and two octaves of keys. Eight sounds (bells, electric piano, strings, organ, plucked strings, bass, chip, and your own microphone: record a word or a clap and play it on the keys), each with eight settings.
- Drums: eight pads, three kits and eight patterns of 16 steps. A tape with four tracks of up to 32 bars that runs round and round while you add to it; Record counts one bar in, and Undo takes back the last recording. A mixer with level, left and right, echo and room for every track.
- Send your track to a chat, where it plays like a voice message with the name of the track, or save it as a sound file. Tapes are kept encrypted on this device only.
- Works with several fingers on a phone, held either way, and with the keys of a computer.
- No server update needed.

## 1.130.0 (2026-12-24)
- A new game in Apps: Volleyball, one against one on the beach, in pixel art. Two round pirates, a net and a ball: run, jump and play the ball with your head. Three touches a side at most, eleven points win.
- Against the computer at three levels, each with its own best score and hall of fame, or against a friend: "Play a friend" puts a card with a Join button into a chat, and you play at the same time, each on your own device. The result lands on the card. There is a chat and a voice call for the two of you under the court.
- "Find a player" and the invitation link work for it too, and it is on the public games pages with no account.
- On a phone the left thumb runs and the right thumb jumps, held upright or sideways. On a computer: A and D or the arrows, and W, the up arrow or Space.
- What passes between the two devices is end-to-end encrypted, like the races.
- The hall of fame and "Find a player" for this game need the server update.

## 1.129.3 (2026-12-24)
- Pirates shows a picture and a progress bar at once when it is opened; before, the screen could stay dark for long on the first start.
- It also starts faster: the sky comes as a small ready picture instead of being painted on the phone, and the scene is made piece by piece.
- No server update needed.

## 1.129.2 (2026-12-24)
- iPhone: the message menu is no longer cut off at the message field. All of its items can be seen, down to Delete and Select, also under the newest message.

## 1.129.1 (2026-12-24)
- A press on a photo in a chat opens it full screen. Before, it was saved as a file, and an iPhone then showed a page with a file icon instead of the photo.
- Zoom with two fingers, a double tap or the mouse wheel. Close it with the cross, by pulling the photo down, or with Escape.
- The button at the top right saves the photo. On an iPhone it opens the share sheet, where "Save Image" puts it into Photos.
- No server update needed.

## 1.129.0 (2026-12-24)
- A new game in Apps: Hanoi, the Tower of Hanoi. Three brass pegs stand on a carved table over a river at sunset. Bring the whole tower to peg III, one disc at a time, never a larger one onto a smaller one.
- Towers of 4 to 8 discs, each with its own running game and best time. The pegs a disc may go to light up while you hold it.
- Tap a peg and then another, or drag the disc. On a computer the keys 1, 2 and 3 are the pegs, the arrow keys work too, Z takes a move back, on any keyboard layout.
- Hint makes the best next move for you; a game with hints gets no best time and no place in the hall of fame.
- As a challenge the discs start scattered, the same way for everyone in the chat, and the clock decides.
- Like the other games: sounds, full screen, rules on a scroll, and its own page on the site with no account, at /games/hanoi/.
- The hall of fame of Hanoi needs the server update; until it is applied the game plays as usual and its results are not entered.

## 1.128.1 (2026-12-24)
- Bomber with friends takes less on trust from the other devices: the outer wall can never open, and a find can only be taken by a miner who stands near it.
- No server update needed.

## 1.128.0 (2026-12-24)
- Bomber, a new game in Apps in bright pixel style: four little miners in a maze of steel blocks and crates. Lay a bomb and run around the corner; its fire breaks crates, sets off other bombs and knocks out everybody it reaches, you too. Crates hide one more bomb, longer fire, quicker feet or a shield. The last one standing wins the round, and after a while the roof comes down from the edges.
- Alone: three lives against three miners of the computer, who get better from round to round, in five different mines. The game goes on at its round when you come back.
- With friends: up to four people at the same time, each on their own device, from a card in the chat or an invitation link. Whoever wins two rounds first wins the match; the computer plays the empty places. Moves are end-to-end encrypted, and the game has its own chat and voice call.
- On a phone the left thumb walks and the right thumb lays the bomb, whichever way the phone is held. Also on the public games page, with no account.
- "Players" (looking for somebody to play with) and the hall of fame of Bomber need the server update.

## 1.127.1 (2026-12-24)
- Land Grab is called Honix now. Running games, best scores and the hall of fame stay as they are.
- No server update needed.

## 1.127.0 (2026-12-24)
- A new game in Apps: Coconuts. Four palms stand on a beach, coconuts roll down their bamboo chutes, and a monkey with a basket has to be under the right one in time. Every coconut caught is a point, and they come faster and faster.
- A miss costs one of three hearts. While the crab is out it carries the coconut off, and that costs only half a heart. At 200, 500 and every 500 after that all hearts come back.
- Two ways to play: with three palms (one of the four takes a rest) or with all four. Each has its own running game, best score and hall of fame.
- With every hundred the beach changes: morning, midday, evening, night.
- On a phone tap the corner a coconut comes from, or use the four big buttons; held sideways the beach fills the screen. On a computer the arrow keys or W A S D move the basket, and Q, E, Z, C jump straight to a corner, on any keyboard layout.
- Like the other games: sounds, full screen, a challenge for a chat (the same coconuts for everyone), and its own page on the site with no account, at /games/coconuts/.
- The hall of fame of Coconuts needs the server update; until it is applied the game plays as usual and its results are not entered.

## 1.126.1 (2026-12-24)
- Maze has a new look: a neon arcade at night, drawn in real pixels. The walls are glowing tubes, blue to violet on level 1 and another pair of colours on each of the next levels; the stars shine, and the signs on the field have pixel letters.
- You and the four monsters are the same figures as before, now as bright pixel figures: Burr, Slug, Imp and Flap still watch you, blink, walk and freeze to ice.
- The field stays dark in the light look too. The rules, the mazes, the controls and the best scores are unchanged. New picture of Maze on the home page.
- No server update needed.

## 1.126.0 (2026-12-24)
- Land Grab has a new look: the land is a raised violet plate with rounded edges, a light rim and a shadow on dark water; the balls glow, the player is a white key with a violet mark, and the crawlers are gold. The words over the field stand on a dark plate.
- The scene is the same in Night Mode and in the light look. The rules, the controls and challenges are the same.
- No server update needed.

## 1.125.0 (2026-12-24)
- Photos on your profile: My Profile has a gallery now, a grid of squares. Add up to 10 photos at a time and 200 in all, each with a caption, and draw on them first if you like. Press a photo to see it in full, then swipe or use the arrows.
- Only your contacts see them, in your profile. Somebody who becomes a contact later sees the earlier photos too. People you hide your stories from do not get your photos either ("Hide My Stories and Photos From" in Privacy and Security); whoever you hide, block or remove from your contacts loses them.
- The photos, the captions and the list of them are end-to-end encrypted, and the place where a photo was taken is removed before it is sent. A photo you delete is deleted from the server and from your contacts' devices when they are next online. Your other devices show the same gallery.
- Whom you hide stories and photos from is now one list for all your devices.
- Nobody gets a notification for a new photo. The photos share their storage on the server with the files in Saved Messages.
- No server update needed.

## 1.124.0 (2026-12-24)
- The first time you open a game, a paper scroll tells its rules in three short lines: the goal, how to play, and one thing good to know. On a phone it speaks of touch, on a computer of keys. It comes once per game on each device; "How to play" in the head of a game has the full text as before.
- The game starts only when you press Play, so no clock and no chaser runs while you read, in challenges too.
- No server update needed.

## 1.123.0 (2026-12-24)
- Spreadsheet, the first app in the Tools folder: tables with sums, formulas and about 40 functions, currencies, percent, days, colours, Undo, and rows and columns put in or taken out. While you write a formula, press a cell to put it in.
- Tables can be copied to and from other programs, and opened from and saved as CSV files. Numbers and days are read the way your device writes them.
- Spreadsheets are kept encrypted on the device they were made on. They do not go to the server or to your other devices.
- No server update needed.

## 1.122.0 (2026-12-24)
- Screen Time in Settings: how long you had CapeTown open and in use, today, day by day for a week, and in sums for 7, 30 and 90 days, over all your devices. A window in the background or left alone for a few minutes does not count.
- The home page says more exactly what our server cannot read: your messages, files and calls.
- Needs the server update and is off until it is switched on there (deploy/README.md, "Screen time"). Time is counted from then on.

## 1.121.0 (2026-12-24)
- Apps has two folders now: Games, with all the games and the halls of fame, and Tools, for the apps that are not games. The Games folder says when games with other people are going on.
- The arrow at the top, or pressing Apps again, leads back to the folders.
- No server update needed.

## 1.120.0 (2026-12-24)
- Artillery has a new picture: a jungle at night with a moon, the Milky Way, big glowing flowers and fireflies; a hill with thick moss along every edge, also inside the craters, and with roots, stones, crystals, mushrooms, fossils, gems and other finds in the earth; shiny round fighters; new rockets, bombs and blasts; water with light on it; a golden frame and a "Your turn" sign.
- The scene is a night in the light look too. The rules, the controls and battles with friends are the same, and both players see the same hill.
- The heavy parts are painted once and kept, so a frame is quick; a phone that cannot keep up gets a slightly plainer picture by itself.
- No server update needed.

## 1.119.0 (2026-12-24)
- The message menu (hold a message on a phone, right-click on a computer) has a new look and order: Reply, Copy, Edit, Pin, Forward, Save, Delete, and below them Select. The reactions stay on top.
- Select: tick several messages, then copy, forward or delete all of them at once. Your own messages can be deleted for you, or for you and the other person; as soon as someone else's message is among them, only for you.
- iPhone: holding a message no longer selects the whole page. The menu also opens when the finger moves a little, and stays open when the finger is lifted late.

## 1.118.1 (2026-12-24)
- Two games have new names: Paratrooper (was Air Defence, and Sky Guard before that) and Lines (was Five Balls, and Fives before that). Only the names changed: best scores, halls of fame and the addresses of their pages stay.
- No server update needed.

## 1.118.0 (2026-12-24)
- Runner is the new name of Roof Run, and it has a new picture: a town at night in flat, angular shapes. A castle on a cliff, a bridge on tall piers, mountains and roofs that pass at different speeds, a large orange moon with thin clouds, birds, and a thin line of light along the roofs you run on. The runner is a person now, who runs, leaps, lands and stoops under low roofs, with a long red scarf in the wind.
- Each of the five levels has its own scene: the castle, windmills, a minster, a mountain castle, and the last light of the day. Coins, hearts, flags, spikes, planks, the gate and the sweepers are drawn in the same style.
- The scene looks the same in every skin. What lies far away is drawn once per level and then only moved, so it is light work for an older phone. Levels, rules, points and saved games are unchanged.

## 1.117.0 (2026-12-24)
- Pirates has a new picture, in real 3D with light and shadow: a sea with waves, foam, glints and fish under the surface, wooden ships with cloth sails, ropes and brass, four pirates made anew, green islands with palms, flowers, a cottage and a stone tower, painted clouds, fire, smoke and spray, and a map in a brass frame. In the storm the sky and the sea go dark.
- The game lowers the detail by itself on a phone that cannot keep up. Where a browser cannot draw 3D, the picture is the flat one from before. The rules, the controls and battles with friends are the same.
- The new picture is loaded when the game is opened, not with the app. All of it is drawn by the app itself; nothing comes from anywhere else.

## 1.116.1 (2026-12-24)
- CapeTown for Windows (from its version 1.1.0): "Continue with Google" opens your own browser to sign in, where passkeys and the Google account you already use work. The CapeTown window then goes on by itself. The sign-in is passed to it on the same computer, encrypted for that window only. "Sign in here" is still there if the browser does not open.
- No server update needed.

## 1.116.0 (2026-12-24)
- The games have names that say what they are: Pirates (was Ahoy), Rally (Buggies), Helicopter (Rotors), Artillery (Salvo), Snake (Python), 3D Blocks (Pit), Dungeon (Cellars), Air Defence (Sky Guard), Five Balls (Fives), Land Grab (Claim), Roof Run (Rooftops), Treasure (Crates) and Numbers (Doubles).
- Only the names changed. Games you have begun, best scores, halls of fame, invitations and the addresses of the games pages stay as they were.

## 1.115.0 (2026-12-24)
- Rotors has a new picture. The guns, tanks, drones, radars and fuel depots on the ground are solid things now, drawn from every side: towers with twin guns, sandbags, a ladder and a slit that turns red when it has you in sight; tanks with running tracks, exhaust smoke and a gun that kicks back; drones with four rotors and a camera; radar huts with a turning dish; fuel tanks with pipes and barrels. What you hit burns, smokes and leaves its own wreck.
- The bases look lived in: tents, crates, sandbags, a flag in the wind, dirt paths and tank tracks. Your pad has a hut, lamps, a wind sock and barrels.
- Trees, palms, rocks, grass and flowers near you are drawn one by one instead of as blocks, and your helicopter has skids, rocket pods, a glass nose and spinning blades.
- A slow phone gets a slightly coarser picture by itself, so that the flight stays smooth.

## 1.114.0 (2026-12-24)
- Games: things have no eyes or faces any more. Blocks, Pit, Fives, Bricks, Doubles, Claim, Mines, Python's apple and stones, chess pieces, the discs of Checkers and Reversi, Sudoku's digit keys, the moon over Rooftops, and the sun, houses and ships of Ahoy are plain again, with the cartoon colours and the dark line kept. The small helpers in Sudoku and Solitaire are gone, and the cards have our mountain on the back again.
- Living figures keep their eyes: the pirates, the fighters of Salvo, the people of Sky Guard, the slimes of Cellars, the monsters of Maze, the python, the runner of Rooftops, the animals in Ahoy's sea and the toy cars.

## 1.113.0 (2026-12-24)
- Fives answers faster on weaker phones (reported from a Samsung Galaxy A27). A ball is chosen, and sent, the moment the finger touches the screen, not when it is lifted. A touch while a ball is still on its way is no longer lost: the ball lands at once and the touch counts.
- Fives draws only what changed. Before, a bouncing ball made the phone keep a large part of the board in graphics memory a second time, and a ball on its way had the board worked out anew at every step.
- All games on a phone: the window no longer draws a wide shadow that nobody could see.
- No server update needed.

## 1.112.0 (2026-12-24)
- Find a player: open Chess, Checkers, Reversi, Salvo, Buggies or Ahoy and press "Look for a player". Everyone who opens that game sees you waiting, and you see who else waits; "Play" next to a name starts the game at once, on both sides.
- The list of games says how many people are looking for a player in each. The search goes on while you do something else in the app, with a small sign that also stops it; it ends by itself after half an hour, or when you close the app.
- While you look, others see your name (and your photo, if your profile is public and shows it to everyone) and that you are here. Nobody is listed without pressing the button. The server keeps the waiting list in memory only and introduces the two; the game itself is end-to-end encrypted as always.
- Whoever you find this way does not become your contact, and needs no message request. People you blocked are not on your list and cannot start a game with you, but they can see you waiting.
- Races and battles found this way are for two people; the computer takes the two other places.
- Needs the server update. Until then the button does not show.

## 1.111.0 (2026-12-24)
- Apps: the figure on a game's card now shows what the game is about, in place of an oddball that said nothing about it: a knight for Chess, a crowned disc for Checkers, a snake with its apple for Python, a jump between two roofs for Rooftops, a slime in an archway and a key for Cellars, a chest of gold for Crates, a cannon and its rocket for Salvo, a car, a helicopter, a pirate ship, and so on for all twenty-two games.

## 1.110.0 (2026-12-24)
- Ahoy looks richer: ships with railings, lanterns, ropes, a crow's nest, windows, barrels and a chest of gold, sails that show the holes of the balls they took; four pirates with a face of their own, one of them with a parrot.
- The sea is alive: it swells and the ships ride on it, with foam at the bow and a wake behind, gulls, dolphins that jump and shy octopuses that dive when you come close.
- The water of a harbour stands out: a coloured pool between buoys with an anchor on it, an arrow over every harbour that is not yours, and words that say how many seconds are left or that its owner is in it.
- Every harbour has a cannon beside the house. It fires by itself at strangers who come near, for whoever owns the harbour now; a red ring shows where the ball will come down, and a hit silences the cannon for twelve seconds.

## 1.109.0 (2026-12-24)
- Buggies: every car carries its driver's name on a small plate in the car's colour. In a race with friends these are the names of the people, yours too; the computer's cars have their own. Plates of cars that drive side by side move apart.
- No server update needed.

## 1.108.0 (2026-12-24)
- Ahoy with friends: up to four people sail at the same time, each on their own device. In the game press "With friends" and pick a chat: it gets a card with a Join button; whoever came first starts the battle, the computer sails the ships that stay empty. The result stands on the card.
- The people in a battle have the game's chat and voice call, as in a Buggies race. Somebody with no account can be invited to a battle by a link.
- If somebody leaves or puts the app in the background, the computer takes their helm; back again within the battle they have it back.
- Where the ships are goes from device to device end-to-end encrypted, under a key of the battle's own; the server sees who is in the battle, not the battle. Hits are what each device reports.
- An older app shows the card as a line of text. No server update needed beyond the one for Buggies races.

## 1.107.0 (2026-12-24)
- New game: Ahoy, little pirate ships in 3D, seen from just behind your own ship. Four funny pirates, four harbours with a house and a flag. The gun at the bow fires straight ahead: the longer you hold it, the further the ball flies. Sink the others, sail into their harbours and make all four yours. Against three pirates of the computer; a battle takes two to five minutes.
- Made for a phone held in two hands, upright or on its side: the stick comes to wherever the left thumb lands, the right thumb has the gun, and the ship sails by itself. On a computer A and D steer, W and S set the sail, Space is the gun.
- It has a hall of fame and a page of its own among the public games. Battles between people come next.
- The hall of fame of Ahoy needs the server update; the game itself does not.

## 1.106.0 (2026-12-24)
- Buggies on a phone: a thumb stick in place of the left and right buttons. Hold the phone in two hands and push the stick under your left thumb to where the car should go on the screen: the car turns that way and drives by itself. Under your right thumb are a big Gas and a Brake.
- The buttons are bigger and sit under the thumbs at the two edges.
- Turn the phone sideways and the road fills the screen, with the stick and the buttons lying on it under your two thumbs.
- The computer's cars are slower, and a car that is far ahead of you waits much more, so it hardly ever gets a whole lap ahead.
- No server update needed.

## 1.105.0 (2026-12-24)
- A new game in Apps: Pit, falling pieces in three dimensions. You look straight down into a pit, and see-through pieces sink away from you towards the floor. Move them in four directions, turn them around all three axes, and fill a whole layer from wall to wall: it vanishes, and what lay above comes down. The game ends when a new piece has no room at the top.
- The falling piece is made of glass, so what lies under it stays in sight. It has eyes that look down into the pit. Its marks on the four walls show how deep it is, and the colour of a landed cube tells how high it lies.
- Twelve pieces of one to four cubes; three of them do not lie flat. The pieces fall faster with every three layers.
- On a computer: arrows or W A S D move the piece, Q turns it flat, E tips it sideways, R tips it over (with Shift the other way), F sinks it one layer, Space lets it fall, P pauses. The keys work on any keyboard layout. On a phone: drag to move, tap to turn, and four buttons under the pit (Turn, Tip side, Tip over, Drop).
- Like the other games: the sounds, full screen, a hall of fame, a challenge for a chat (everyone gets the same pieces in the same order), and its own page on the site with no account, at /games/pit/. The game and the best score stay on the device.
- The hall of fame of Pit needs the server update; until it is applied the game plays as usual and its results are not entered.

## 1.104.0 (2026-12-24)
- Games, the cartoon world, part three: Sudoku, Solitaire and Cellars. With them every game has the same cast.
- Cellars: the slimes are the oddballs gone wild: a small green one with feelers, a purple one with one big eye that opens its mouth before it spits, and a wide orange one with horns and teeth. The walls are cartoon stones and bricks with a dark line, and here and there hangs a framed portrait of somebody from the town.
- Sudoku: an oddball stands beside the words under the board, gasps when a digit stands twice and is glad when the puzzle is solved. The digit keys look out with two eyes, and sleep once all nine of a digit are placed.
- Solitaire: an oddball deals: it stands at the free place of the table, is sad when no useful move is in sight and glad when the game comes out. It also looks out from the back of the cards. The faces of the cards are as they were.

## 1.103.0 (2026-12-24)
- Games, the cartoon world, part two. Every game has its own oddball, one of the shared cast in the game's colour: it stands on the game's card in the list and hops when the card is touched.
- Chess: the pieces have eyes. Checkers and Reversi: every disc is a round fellow with a face; a king keeps its golden ring, and a disc that is turned over gasps.
- The pictures of these games on the home page are new.

## 1.102.0 (2026-12-24)
- Salvo over the network, a stricter check of what a shot did (asked for by the security review). The receiving device now takes a loss of health only for a fighter next to the hole of that shot, and by no more than the weapon does unless the fighter is out; a turn that puts out a whole team from anywhere is refused.
- A fighter that walks off the land into the water before it fires now passes the turn to the other person (before, the battle stood still).
- No server update needed.

## 1.101.3 (2026-12-24)
- A copied picture can be pasted as the picture of a group or channel: open its window and press Ctrl+V (⌘V on a Mac). It works anywhere in the window, also with the cursor in the name field, and in the New group and New channel forms. Copied text still pastes into the name as text. Only those who may change the picture can paste one.

## 1.101.2 (2026-12-24)
- Home page: when CapeTown is already installed on this device, the header no longer has an "Install" link at all. The Install section lower on the page stays for your other devices and says that this device has the app.
- No server update needed.

## 1.101.1 (2026-12-24)
- A chat with one person that you delete on one device now loses its messages on your other devices too. Before, they hid the chat but kept its messages stored.
- The window that asks says more exactly what "for me and" the other person does: their devices are asked to remove what you sent, and do so when their app is next online.
- No server update needed.

## 1.101.0 (2026-12-24)
- Salvo with a friend over the network has the game's own chat and voice call too, as races and the boards got in 1.99.0: a strip under the battle shows whether the other one is there, a Chat button and a call button. It works while you both have the battle open; nothing of it is kept, and the call does not ring.
- Typing in that chat fires nothing and moves nobody.

## 1.100.0 (2026-12-24)
- Deleting a chat with one person now asks: "Delete for me" or "Delete for me and" the other person. "For me" takes the chat from all your devices and the other person keeps their copy. The second choice also takes every message you sent in that chat from the other person's devices, and your files from the server; what the other person wrote stays with them.
- Deleting one of your own messages in a chat with one person offers the same two choices in the same words (it used to say "for everyone"). Someone else's message can still be deleted only for you. Groups keep "Delete for everyone", which removes your own message for all members.
- A deleted chat with one person no longer leaves its messages stored on the device it was deleted on.
- "Delete Chat" in a person's profile and "Leave" in a group's or a channel's window ask in the same window as the chat list does. Leaving from there used to happen at once, with no question.
- If the request to delete for both cannot be sent (no connection), nothing is deleted and the window says so.
- The other person needs version 1.100 or newer for a whole chat to be taken back; an older app ignores the request and keeps the messages.
- No server update needed.

## 1.99.0 (2026-12-24)
- Games between people: a chat and a voice call for everybody who is in the game, and for nobody else. It is a group for the time of the game: it is there while the game is open and gone when it is closed.
- Where: in a Buggies race (two to four people, from the line-up to the result) and at the board of Chess, Checkers and Reversi while both of you have the board open. A strip under the field shows who is here, a Chat button and a call button.
- Chat: short lines for the people in the game. Folded, a new line shows for a few seconds and the button counts what you have not read. The lines are not kept anywhere: not in the chat, not on the server, not on the devices. In a group only those who are in the race see them.
- Call: "Call everyone" puts you on a voice call of this game. It does not ring: the others see who is on the call and a "Join the call" button, with a short sound. Nothing joins and no microphone opens without a press. You can mute yourself and leave; closing the game leaves the call. An ordinary call takes over from it.
- Private like a chat: the lines travel end-to-end encrypted on the game's own line between the devices, and the voice is an end-to-end encrypted call under the chat's key, in a room of its own. The server that carries calls sees who is in a game and who is on its call, as it does for any call, not what is said or written.
- At a board the room opens by itself only where the other person may see that you are in the app (your "last seen" setting, and never with somebody you blocked). Otherwise a button "Chat and call at the board" opens it, and says that the other one will see you are there.
- Needs the server update that came with races between people (1.94.0). Until it is applied the strip does not show at a board, and races between people say that they need the newest server.

## 1.98.0 (2026-12-24)
- Salvo for two over the network: play a battle with a person from your chats, each on their own device. In the Salvo window press "Play a friend", choose your team (blue fires first) and the person. They get a card in the chat, like for Chess, and open the battle from it.
- You take turns, and a turn can wait as long as it likes: close the window, the battle stays in the chat and in "Your games", and the card says whose move it is. When you come back, the other person's last shot is shown to you first.
- Both get the same hill and the same wind. Every shot travels through the chat, end-to-end encrypted like every message; the server sees no hill and no shot. A shot goes out the moment you fire, so leaving cannot take it back.
- "Give up" ends a battle; the rule of one unfinished game with each person holds for Salvo too.
- The device that fires works the shot out and tells the other what it did, so the two can never drift apart. The other device refuses what no shot can do (health that grows back, a walk longer than a turn allows, a third crusher, a move out of turn), but it does not re-fire the shot to compare: this is a game among two people who chose to play each other.
- Both people need this version; an older app shows the card as a plain line of text.
- No server update needed.

## 1.97.0 (2026-12-24)
- Fixed: a phone no longer fills with "New activity" notices while you play a game at the computer. Until now every move, yours and the other person's, woke every closed device of both players, your own phone included.
- What you do on one device no longer wakes your other devices. A message you send from the computer is no news for your phone.
- A move in a game wakes somebody only when none of their devices has CapeTown open. If the other person is away from the app, their move still reaches you as a notification.
- What the apps tell each other by themselves wakes nobody any more: read marks, "opened", online status, profile and list updates, edits, deletions, a call that ended. A message, a call, a reaction and a planned call notify as before.
- Needs the server update for the full effect. Until it is applied, moves wake nobody at all and your own messages can still wake your own other devices.

## 1.96.0 (2026-12-24)
- Chess: thinking time. Each player has a clock beside their line at the board; it shows how long they have thought in the whole game, and the clock of whoever is to move runs. There is no time limit and nobody loses on time. In a chat the time of a move is the clock of the device that made it, so both people see the same numbers, and the time away from the app counts as thinking. On the games page for two at one device only the time with the board open counts. A game that began before this version counts from its next move.
- Chess: the lead is said in words ("ahead by 3 points") instead of "+3", which looked like three more pieces that did not fit. Holding the pointer on it says what the pieces are worth.
- Chess and Checkers: when a game is over, "Download the moves" saves the record of the game as a text file to keep or print: both names, the date, the result, the thinking times and every move the way players write them (1. e4 e5, Nf3, O-O, exd5, e8=Q+, Qh4#). The file is made on the device.
- Chess and Checkers: a piece that moves makes a dry scraping sound for as long as it is on its way, before it lands. The speaker button turns it off with the other sounds.

## 1.95.0 (2026-12-24)
- Games: the start of one cartoon world for all the games. The oddballs, the round little folk already known from Salvo and Sky Guard, now have one shared drawing (eyes that look at what happens, a mouth that says how they feel, a dark line around everything), and eight more games are drawn with it.
- Bricks: every brick is a sleepy fellow that wakes when the ball comes near; hard bricks frown. The ball has a face and looks where it flies, and the bar watches it with two eyes.
- Python: a cartoon python with big eyes and a forked tongue. The apple watches it come and is not glad when it is close; the stones are grey grumps, fast asleep.
- Blocks: cartoon blocks with a dark line; the falling piece is awake and looks down at where it will land.
- Rooftops: the runner is an oddball of the town, the sweepers got a cross eye under a brow, and the moon sleeps with a smile.
- Claim: the balls are angry little faces, the crawlers have an eye, and the player is a square fellow who worries while his line is open.
- Fives: every ball is a round fellow. It sleeps while it waits in "Next", wakes on the board and gasps when it is picked up. With signs switched on, the sign takes the face's place, as before.
- Doubles: tiles have eyes above the number. Mines: the mine is a spiky grump with a burning fuse.
- Rules, saved games, results and challenges are unchanged. All drawings are our own.

## 1.94.0 (2026-12-24)
- Buggies: race your friends. Up to four people drive at the same time, each on their own phone or computer, and see each other's cars move, shove and overtake. In the game press "Race friends" and choose a chat with one person or a group: the chat gets a card with a Join button.
- Whoever came first sees who is at the starting line and starts the race. Places that stay empty are driven by the computer, and if somebody leaves in the middle the computer takes their car over. The names of the others stand over their cars.
- At the end everybody sees the order with the times, and the card in the chat shows the result to the whole chat. A card can be joined for 30 minutes; who comes after the start is told so.
- Somebody who is not on CapeTown yet can be invited to a race by a link ("Invite someone who is not on CapeTown yet" where you choose the chat). They sign in with Google, press Play, and stand at the starting line in a new chat with you; you join from the card.
- Private like a chat: where the cars are goes from device to device end-to-end encrypted, with a key that only the members of the chat can make. It travels through the server that carries calls, with a pass that allows data only, no microphone and no camera. That server sees who is in a race and when, as it does for a call, not the race itself. Places and times are what each device reports.
- A race between people does not count for the hall of fame or your best times.
- Needs the server update (the data-only pass). Until it is applied, "Join" says that races between people need the newest server; the game against the computer works as before.

## 1.93.0 (2026-12-24)
- New game in Apps: Rotors, a helicopter game in 3D. You fly a small yellow helicopter over an island with hills, woods, beaches and the sea around it, seen from behind the helicopter.
- Each island has marked targets of the tin army: radar dishes and fuel stores. Knock them all out, then fly home and land on your pad. Gun towers, tanks and drones guard them. A gun that cannot see you does not shoot, so a hill between you and it keeps you safe.
- A gun with no end of shots and eight rockets. Both aim by themselves at what stands in the yellow corners in front of you; a rocket follows its target. Standing low on the pad mends the armour and loads rockets.
- A little map shows the targets (yellow), the guards (red) and your pad. Five islands, three helicopters; a lost helicopter starts its island again.
- On a computer: W and S or the arrow keys fly forward and back, A and D turn, Q and E slide sideways, R and F go up and down, Space is the gun, Enter or X a rocket, P pauses. On a phone: a stick for one thumb, and Up, Down, Rocket and Gun for the other.
- Points for every target and guard, for a fast island and for the armour that is left. The game and the best score stay on your device. The hall of fame has a table for Rotors.
- The game is also on the public games pages, at /games/rotors/, with no account, and on the home page.
- Everything is drawn and counted by the app itself; nothing is taken from any other game.
- The hall of fame of Rotors needs the server update; until it is applied the game works and its table stays empty.

## 1.92.0 (2026-12-24)
- Sky Guard looks like a cartoon now. The jumpers are six kinds of little oddballs with big heads and round eyes: one wears a cap with a propeller, one a pilot's cap and goggles, one a pink crest, one a yellow bow, one has feelers, one a pot on the head and a moustache. They grin on the way down, scream with their arms flying when the parachute is shot off, and march to your gun in red boots once they land.
- Small propeller planes fly in place of the airships: a fat body, a spinning propeller, wheels, and a pilot looking out of the glass hood. The darts got a cross eye and teeth.
- Everything has a dark outline by day, and the parachutes too.
- The rules, the speeds and the scores are the same as before. Everything is drawn by the app itself.
- Home page and games page: a new screenshot of Sky Guard.
- No server update needed.

## 1.91.0 (2026-12-24)
- Crates has a new picture: a cartoon pirate pushes chests of gold. The pirate wears a three-cornered hat with a skull, an eye patch and a striped shirt; he looks where he goes, shows his back when he walks up, and bobs while he walks.
- The crates are open treasure chests heaped with coins that twinkle. A chest on its place shines and gets a green tick; one stuck in a corner turns red, as before.
- The places are red crosses as on a treasure map, in a ring of dashes that turns slowly, and the floor is a ship's deck of planks. It follows every skin and Night Mode.
- The words follow: chests instead of crates in the game, in a challenge's result ("not finished, 2 chests"), on the games pages and on the home page. The rules, the thirty levels, saved games and best results are unchanged.

## 1.90.0 (2026-12-24)
- Python: the field has no wall any more. A python that flies out on the right comes back in on the left, and the same up, down and to the left. Hitting the edge no longer ends the game; only a stone or the python's own body does.
- While it crosses the edge the python is drawn on both sides at once, so you always see where its head and its tail are. Apples, berries and stones on the far side are met like anywhere else.
- A game that was put away goes on as before. In a challenge everyone plays by the rule of their own version, so update before you compare scores.
- No server update needed.

## 1.89.0 (2026-12-24)
- Game invitation links: the game now starts at once also when the inviting person has a private profile. Before, the newcomer's chat came as a message request that had to be accepted by hand first. The person made and sent the link themselves, so the first one who comes by it is let in.
- How it is kept safe: every link carries a one-time code. It stands after the # in the address, which browsers do not send to any server, and it comes back inside the newcomer's first encrypted message. The inviter's device lets the chat in only for a code it made itself, not yet used and less than 7 days old. One link opens one chat: a second person with the same link is a message request like any other. At most five links are open at a time, the oldest gives way.
- The window with the link says so, and the chat shows a line "joined through your game invitation". The link opens the chat and the game and nothing more: the newcomer is not added to your contacts, so with the settings on "My contacts" they do not see your photo or when you were online and cannot call you, until you add them yourself. Privacy settings stay as they are, and blocking works as always.
- The codes are kept encrypted on the device and shared only with your own devices. No server update needed.

## 1.88.0 (2026-12-24)
- Salvo: Space fires. A tap on Space sends the shot exactly as you aimed it with the mouse or the arrows; held longer, it fills the power from the bottom and fires when you let go, as before. It also works right after a click on one of the game's buttons.
- Salvo: new fighters. The teams are now goofy cartoon oddballs, three kinds in each team: one with eyes on stalks, a one-eyed one with a tuft, and a wide one with horns and a toothy grin. They breathe, blink, watch the shot fly, look worried when badly hurt and open their mouths when a blast throws them. Blue-ish colours against orange-ish ones.
- No server update needed.

## 1.87.0 (2026-12-24)
- New game in Apps: Buggies, a race of four funny toy cars. Each car has eyes on stalks that look where it steers, a grin, and an aerial that sways. Three laps round a track that is seen from above and a little from the side, with trees, toadstools and a fence of old tyres.
- You drive like with a radio-controlled car: left and right turn the car as the car itself sees them. On a computer the arrow keys or W A S D (down brakes and backs up), on a phone four buttons under the field: left, right, brake, gas.
- Shoving is allowed: a car that is hit is pushed off its line, with stars and a "BONK!". The tyres keep everybody on the track, and the rough edge beside the road is slow.
- Three tracks: Meadow, Orchard and Pond. For now you race three cars of the computer, which stay close to you; a small map shows where everybody is. A race between people, each on their own device, comes next.
- At the end: your place, your time and a score (the faster and the further in front, the more). The best time of each track stays on your device. The hall of fame has a table for each track.
- The game is also on the public games pages, at /games/buggies/, with no account.
- The hall of fame of Buggies needs the server update; until it is applied the game works and its tables stay empty.

## 1.86.0 (2026-12-24)
- Invite somebody who has no account yet to a game. In the window "New game" of Chess, Checkers and Reversi there is a new button, "Invite someone who is not on CapeTown yet". It gives a link to send in any other app or by email, or to copy.
- The person who opens the link sees, before anything else, that they are invited to a game. They sign in with Google, CapeTown shows who invites them, and "Play" opens the board in a new chat with that person. Who moves first is drawn at that moment.
- If the inviting person is not in the app right then, the game waits: the newcomer sees the board and whose move it is, and the other side gets the game when CapeTown is next opened. With a private profile it arrives as a message request, like every first message from somebody new.
- Opening the link starts nothing by itself. Only "Play" opens the chat, so a link pressed by mistake contacts nobody. "Not now" drops the invitation. A link that nobody signed in for is forgotten after a week.
- The link holds the inviter's random code and the game's name, nothing else: no email, no @username, no name. One game at a time still holds: if the two already play, the link opens that game.
- No server update needed.

## 1.85.0 (2026-12-24)
- The halls of fame are on the web: gatecape.com/games/fame/ names the champion of every game, and each game's table has an address of its own, for example /games/fame/mines/ (a level can be in the address too: ?level=medium). Anyone can open them, with no account. The games pages link to them ("Hall of fame" at the top, a cup in every game window).
- What the public page gets from the server is a name and a number per row, nothing else, the same answer for everyone, made anew at most every half minute and limited per address.
- Because the tables were only for people signed in to CapeTown until now, nobody who joined before is on the public page by itself: the hall of fame in the app tells them about the page and has a button "Show me on the web". Who joins from now on reads that the tables are public, and can hide from the web page later and stay in the app's tables.
- Needs the server update. Until it is applied the public pages say that the tables cannot be read.

## 1.84.1 (2026-12-24)
- Blocks: the faint outline at the bottom that showed where the falling piece would land is gone. The field shows only the pieces themselves.

## 1.84.0 (2026-12-24)
- Chess and Checkers: pieces now move. A piece slides from its square to the new one, through every stop of a Checkers capture, and the rook slides too when castling. A piece that is taken fades as the other one arrives. It works in a chat and on the public games pages, and is still for people who turned motion off on their device.
- Chess: when a pawn reaches the last row, the piece it becomes is picked from four large pictures over the board (queen, rook, bishop, knight) instead of buttons with words. A press beside them puts the pawn back.
- Chess and Checkers: the board shows what has been taken. Above the board lies what the other person took, below it what you took, the strongest pieces first; in Chess the side that is ahead also sees by how many points.
- One game at a time between two people. If you already have an unfinished game with somebody (Chess, Checkers or Reversi), a new one cannot be started with them: picking them opens the running game, and the list of people says so.
- If two people start a game at the same moment, or one of them had no network, both devices keep the same single game, the one started first, and close the other with a note. The choice reads only what came with the two game cards, so it comes out the same on both sides. This holds between devices on 1.84 or newer.
- A game that was left alone no longer blocks a new one: while nobody has moved, and when the other person is to move and has not for three days, the board offers "Call off the game". Nobody wins or loses a game that was called off. Before the first move there is no "Give up" any more, only calling off.
- Games that already run side by side with the same person stay as they are; finish them, give up or call them off, and from then on it is one at a time.

## 1.83.1 (2026-12-24)
- CapeTown that is already installed from Chrome or Edge is now recognised, also when it was installed before the Install button existed: the installed app leaves a note for its browser each time it runs, and from then on the site and the messenger in a tab of that browser stop offering the install. "Open chats" is what remains. Open the installed app once after this update for the note to appear.
- If the app is removed later, the button comes back as soon as the browser offers the install again.
- Home page, signed in: only "Open chats" stands out in the header; "Install app", while it is offered, is a plain link there.
- No server update needed.

## 1.83.0 (2026-12-24)
- Halls of fame: every finished game that stands among the first ten of its table now gets a row of its own, like on an arcade machine. One player can hold several rows; before, each player had one row with their best, so a second good game changed nothing. This is so in Doubles, Mines, Bricks, Sudoku, Maze, Blocks, Claim, Sky Guard, Fives, Solitaire, Python, Rooftops, Cellars and Salvo. Each of these tables shows its first ten.
- A game counts when it ends: the field is full, the last life is gone, the puzzle is solved. A game put away half way has no result yet. The best results that were in the tables before stay, each as its player's first row.
- Chess, Checkers and Reversi still count games won, and Crates the levels solved, one row per player: those numbers add up.
- The hall of fame is easier to find: in every game, under the game's name, a yellow button "Hall of fame" opens the table, with "you play as (name)" next to it. The Challenge button has a sign of its own now (a bolt), so the cup stands for the hall of fame only.
- Needs the server update. Until it is applied the tables stay as they were and a finished game is not entered.

## 1.82.0 (2026-12-24)
- New game in Apps: Salvo, a turn-based artillery battle. Two teams of three dassies (the rock rabbits of Table Mountain) stand on a hill above the water and take turns: walk a little, aim, fire. Every blast bites a hole into the hill, hurts and throws whoever is near, and who falls into the water is out. The team that still has somebody standing wins.
- Three weapons: the rocket bends with the wind, the bomb bounces and bursts after three seconds, and the crusher is a heavy rocket that each team has twice. The wind changes every turn.
- Against the computer in three strengths (Easy, Medium, Hard), or two players at one device, turn by turn.
- Aiming: drag back anywhere on the field like a slingshot, the further the stronger, and let go; dots show the first stretch of the way. On a keyboard the arrows (or A D W S, in any layout) walk and turn the barrel, Space held fills the power, 1 2 3 choose the weapon. On a phone held upright the field shows more sky, so high shots stay in view.
- The hill is made anew for every battle. A battle is kept on the device and goes on where it was left; a shot that was fired cannot be taken back by leaving.
- Challenge a chat: everyone fights the computer on the same hill with the same wind, and the chat ranks the scores (harm done, and for a win 300 more, what is left of your team and something for a short battle).
- A hall of fame per strength of the computer, a public page at /games/salvo with no account, a place on the home page, sounds, the full screen button.
- Server update needed for one thing only: the hall of fame of Salvo. Until it is applied the game works everywhere, but its table stays empty.

## 1.81.0 (2026-12-24)
- Sky Guard has a new picture. Little people now come down under striped parachutes, swing as they fall, and walk to your gun once they land. A jumper whose parachute is shot off falls waving his arms, and the parachute drifts away.
- The airships have ribs, fins, a lit cabin and a turning propeller. The darts are small planes with a flame behind them, and what they throw is a bomb.
- The gun stands between sandbags, kicks back with every shot and flashes at its mouth. Shots leave a glowing trail.
- Hits show: an airship bursts into pieces and smoke, a landing kicks up dust, the Pulse sweeps over the ground, and a lost life shakes the picture and reddens its edges.
- The sky has a moon and twinkling stars at night, a sun by day, and slow clouds. Behind the gun lie hills and a town with lit windows, and grass grows on the ground.
- The rules, the speeds and the scores are the same as before. Everything is drawn by the app itself, in the colours of your skin and Night Mode.
- Home page and games page: a new screenshot of Sky Guard.

## 1.80.2 (2026-12-24)
- Maze: the monsters have a face now. Four of our own, each with its own shape and manner: Burr, a spiky ball with one eye that turns as it rolls; Slug, a jelly with eyes on stalks; Imp, a grumpy triangle hopping on two feet; and Flap, a round thing with beating wings and fangs. They look at you, blink and move as they go.
- A frozen monster turns to ice, stares and shivers, and flickers before it moves again. A monster still waiting at its place sleeps.
- You are a square fellow on two feet with a feeler, in your skin's colour, and smile wide while the monsters are frozen.
- Small effects: a ring when you pick up a star, ice shards and the points won when you send a monster back.
- All figures are drawn a quarter larger. The rules are unchanged. New picture of Maze on the home page.
- No server update needed.

## 1.80.1 (2026-12-24)
- Games: W, A, S, D and the other letter keys (P for pause, F for a flag, Z for undo and so on) now work with any keyboard layout. With a layout that types non-Latin letters, the games took the typed letter and so did nothing; now they go by the key itself. Fixed in Maze, Bricks, Doubles, Mines, Sudoku, Blocks, Claim, Sky Guard, Python, Fives, Rooftops, Cellars, Crates and Solitaire.
- No server update needed.

## 1.80.0 (2026-12-24)
- Installing CapeTown is now easy to find. The home page has an "Install app" button in its header and "Install on this computer" under the headline. In the messenger the same button stands above the chat list (it can be hidden with the cross) and as "Install app" in the menu.
- On Windows the button opens a small window with the two ways side by side. Way 1, from your browser (recommended): Chrome or Edge makes CapeTown an app with its own window and icon, nothing is downloaded, and it keeps the account, chats and keys of that browser. When the browser is ready it is one "Install now" button, otherwise the steps for your browser. Way 2, the Windows program: a separate download with an icon by the clock; it shares nothing with the browser, so you log in there once more, and Windows asks before the first start because it is not signed yet.
- Firefox cannot install a site as an app; the window says so and names Chrome or Edge instead of showing steps that cannot work.
- On a phone, a Mac or Linux the button asks the browser at once when it can, and shows the steps for that device when it cannot.
- No button inside the installed app or the iPhone and Windows programs, and none in a browser the app was installed from.
- Help and the Install section of the home page name the same two Windows ways; Help now has the Windows download too.
- No server update needed.

## 1.79.2 (2026-12-24)
- Games: every game window now says, all through the game, where your result goes. One line under the game's name: "Hall of fame: you play as (your name in the tables)" when you are listed; "Hall of fame: a top 10 result puts you in the table" when you are not yet; in a challenge, that the result goes to the chat. A tap on the line opens the table.
- On the public games pages (/games), which need no account, the line says "No account: results stay in this browser", with "Sign in" next to it that leads to the messenger. Those pages still send nothing to the server.
- No server update needed.

## 1.79.1 (2026-12-24)
- Halls of fame, simpler: when a game ends and your result stands among the first ten of its table, the game offers the table right there. The first time you type a name into the note and tap "Add me"; that is all it takes. After that your results enter by themselves, and the note at the end of a game tells you your place.
- A result outside the first ten brings no note any more (1.75.2 showed one after every game), and neither does a lost game or a challenge. Nothing about your result is sent before you agree: the app reads the table and compares on the device.
- The cup in the head of a game still opens the whole table, where you can also change your name or leave.
- No server update needed.

## 1.79.0 (2026-12-24)
- Bricks: prize bricks. Every level now has one or two red bricks with two white arrows on them. Break one and it always drops the gun bonus; catch it with the bar.
- With the gun the bar shoots by itself for 8 seconds, two shots at a time from its ends. A shot breaks a plain brick, a grey brick takes two shots, a hatched block stops the shots. The guns blink in the last two seconds; a lost life takes the gun away.
- The bar shoots without a button, so on a phone your finger only has to move the bar.
- No server update needed.

## 1.78.0 (2026-12-24)
- Views of posts now work in every channel: public ones and large ones too. The owner and the admins see an eye with the number of viewers on each post, and the list with names and times behind it.
- A view now goes to the devices of the owner and admins only. The server hands it to nobody else, so no other subscriber's app ever receives it, changed or not. Before, it travelled to the whole channel, which is why 1.76 allowed it only in small private channels.
- New in Settings, under Privacy: "Show channel owners what I have viewed". It is on, unless you show nobody when you are online. Switched off, nothing is sent from this device. The channel's page tells every subscriber what is sent and how to stop it.
- Someone who shows their online status to contacts only is asked first: the first time they open a channel, a line at the bottom says what the owner and admins will see, with "OK" and "Switch off". Nothing is sent from that device before they answer.
- So there can be more readers than names in the list: people who switched it off and people with an app older than this version are not counted.
- What the server learns: it cannot read a view, but it can tell that your device opened the channel at that moment. It keeps no list of views; the README says so under "What the server stores". In a private channel the owner's app now tells the server who the admins are, so that their devices get the views.
- A view never wakes a closed app, is small, and one device can send 60 an hour into one channel.
- Needs a server update. Until the server is updated everything works as in 1.76: views only in private channels of up to 20 people, from people who show everyone when they are online.

## 1.77.0 (2026-12-24)
- Chat list: swiping a chat to the left now also shows Delete, next to Archive. For a group or a channel the button is Leave. The same row is in the menu that opens with a right-click on a computer, or by holding a chat on a phone.
- Both ask first. Deleting a chat with one person takes it from all your devices; the other person keeps their copy, and to talk again they have to write first. Leaving a group or a channel takes it from all your devices, and someone there can add you again. The owner of a channel is told that the channel stays for its subscribers with no owner.
- Saved Messages and a message request that waits for an answer have no such button.
- In the swipe, Block is grey now, so that it cannot be taken for the red Delete beside it.
- No server update needed.

## 1.76.0 (2026-12-24)
- Channels: the owner and the admins see who has viewed a post. Every post carries an eye with the number of viewers; a click on it opens the list with names and the time of the view. A click on a name opens the profile.
- Where it works: in private channels of up to 20 people that were never public. Public channels and larger ones count no views.
- Whose views are counted: only people who show everyone when they are online ("Last seen and online" in Settings set to Everyone). Someone who shows it to contacts only, or to nobody, sends no views. The channel's page tells every subscriber which of the two applies to them.
- A view is counted when a subscriber opens the channel with new posts in it, or reads a post with the channel open, the same way as "read" in a chat.
- The app shows the number and the names to the owner and admins only, and a subscriber's app keeps nothing about who else has viewed a post. The view itself travels to the channel like a message, which is why it is limited to small private channels.
- Views are counted from this version on. Posts read earlier, and subscribers whose app is older than 1.76, are not listed. An admin appointed later sees the views made after the appointment.
- A view does not wake the closed apps of the other subscribers.
- No server update needed.

## 1.75.2 (2026-12-24)
- Halls of fame: at the end of a game, someone who has not joined the halls is now told so in a note with a "Join" button, and the cup in the game's head carries a small dot until they join. Before, a finished game said nothing, and it looked as if the result had been lost. Joining from the note lists the result just made.
- Halls of fame: if the app could not ask the server at its start whether you are listed (no connection at that moment), it did not ask again until the next start, and sent no results meanwhile. It asks again now, when a result is made or a table is opened.
- No server update needed.

## 1.75.1 (2026-12-24)
- Fives: the grid is easy to see now. In the dark look the cells almost merged with the black background; every cell is a lighter tile with a fine edge, in the light look too.
- A few ball colours are a shade lighter, so they stay clear on the lighter cells.
- No server update needed.

## 1.75.0 (2026-12-24)
- Fives: new graphics. The pieces are glossy balls now, shaded like real ones, each with a highlight and a shadow on the floor of its cell. The colours are brighter: red, blue, green, yellow, purple, cyan and pink.
- The ball you chose bounces on the spot until you send it somewhere or let it go. New balls drop in with a small bounce, and a cleared line pops.
- The small balls that show what comes next, on the board and in the Next box, look the same as the big ones.
- The signs on the balls are off now. The new Signs button puts a sign on every ball again, for telling the colours apart without seeing them; the choice is kept on this device.
- With animations switched off in the system settings nothing bounces; the chosen ball's cell is marked as before.
- Home page: a new picture of Fives.
- No server update needed.

## 1.74.1 (2026-12-24)
- The link to the home page in the empty pane next to the chat list is gone from the installed apps, where it had no use. In a browser tab it is smaller and quieter and reads "About CapeTown". The row "CapeTown home page" in Settings stays everywhere.
- No server update needed.

## 1.74.0 (2026-12-23)
- The messenger has its own address (today gatecape.app). The site's address itself is now always the home page, also for someone who is signed in; its button "Open chats" leads into the messenger.
- Nothing is lost by this: it is the same site, so your keys, accounts and chats on the device are the same. Signing in on the home page takes you to the messenger.
- The installed app (on a phone's Home Screen, a computer's desktop, the iPhone app, the Windows app) keeps opening straight into the chats.
- A way back to the home page from inside the messenger: the link "CapeTown home page" at the bottom of the empty pane next to the chat list, and the row of the same name in Settings. The browser's Back and Forward move between the two.
- A notification opens the messenger. Invite links work as before; on a device that already has an account they open the messenger.
- No server update needed.

## 1.73.1 (2026-12-23)
- Solitaire: jack, queen and king now carry traditional court pictures, double-headed as on a printed deck, in place of the small figures of 1.73.0. The pictures come from Adrian Kennard's public-domain deck (CC0, traced by him from a deck of about 1870); see NOTICE. They are fetched when the game is opened and kept for playing with no connection.
- Solitaire: the ace of spades is the show card of the deck, a large spade with our mountain in it. The red of the deck is a little brighter.

## 1.73.0 (2026-12-23)
- Solitaire: a new deck, drawn by us. The number cards carry their marks laid out as on a printed deck, the ace one large mark in a ring, and jack, queen and king are small figures in a frame: a jack with a feathered cap, a queen with a tiara, a king with crown and beard. The rank stands large in the corner with the suit beside it, so a fanned column still reads at a glance.
- The card backs have a lattice with our mountain in the middle, in the game's green. The cards have a paper sheen and a softer shadow, and a card you can play lights up under the mouse.
- All games: a Full screen button in the head of the game window, on computers. The window takes the whole screen and the browser hides its bars; the same button or Escape brings it back. On a phone a game is the whole screen already, so the button is not shown there.
- Solitaire: the table now fills the window, and the cards are as large as the window allows. In full screen they are clearly bigger, and long columns lie more loosely when there is room.
- No server update needed.

## 1.72.1 (2026-12-23)
- Home page: the top menu has a new entry, Games, which opens the games pages at /games.

## 1.72.0 (2026-12-23)
- Games: every game has a hall of fame, one table of the best results across everyone in CapeTown. The cup in the head of each game window opens it, and so does the new row "Halls of fame" on top of the Apps page; inside, any of the seventeen games can be chosen.
- The one-player games rank the best score (Doubles per board size), or the fastest time (Mines, Sudoku without hints and Solitaire, per level); Crates ranks the levels solved. Chess, Checkers and Reversi rank the games won against another person, counting games of ten moves or more.
- Nobody is listed unless they join. Joining means choosing a name for the tables (it need not be your profile's name); from then on your best results are sent as you play, and the best you already had in a game enters when you open that game. The tables show that name and the number, nothing else about the account.
- This is the one part of the games that is not encrypted: the server keeps the name and the best numbers, and everyone signed in can read the tables. The window says so before you join, and nothing is sent before that. The server gets each result when you make it. "Leave" erases your name and all your results.
- Results are reported by each player's own app and are not checked by the server beyond what a game can produce. Moderators can take an account out of the halls (a name that breaks the rules); that is written to the staff log.
- Challenges in chats and the public games pages (/games) are as before: challenge results stay in the chat, and the public pages have no hall and send nothing.
- Needs the server update: until it is applied, the app shows no cup and no row.

## 1.71.0 (2026-12-23)
- Games: all seventeen games have sound now. A tile that joins, a card that lands, a brick that breaks, a coin, a jump, a shot, a lost life, a finished level and the end of a game each have their own short sound. In Doubles a bigger tile sounds higher; in Blocks more rows at once make a longer run of notes.
- Chess, Checkers and Reversi: a move, a capture, a check and turned discs sound different, also when the other person moves while the board is open. A game you lost ends on falling notes.
- A speaker button in the head of every game window turns the sounds off and on. It is one setting for all games and is kept on this device. The sounds are on at first.
- The sounds are made in the app itself (no sound files, nothing is downloaded), so they work with no connection too, and on the public games pages (/games) as well.
- The games do not stop music from another app: their sounds mix with it, and the audio is let go a moment after the last sound. On an iPhone the ring switch set to silent keeps the games quiet.
- No server update needed.

## 1.70.1 (2026-12-23)
- CapeTown for Windows can be downloaded. On the home page, under Install, the Windows steps now have a "Download for Windows" button: a zip file from the releases of the open repository, no account needed. Unpack it and start CapeTown.exe.
- It is CapeTown in a window of its own, with an icon in the notification area by the clock. Closing the window keeps it running there, with the number of unread messages on the icon; messages and calls arrive as Windows notifications, and the icon's menu can start it together with Windows. The messenger inside is always the current one, since it comes from the site.
- The file is not signed yet, so Windows asks once before the first start (More info, then Run anyway). A version in the Microsoft Store is in preparation.
- No server update needed.

## 1.70.0 (2026-12-23)
- Apps, Games: Crates, a crate-pushing puzzle for one player. A worker walks through a store room and pushes the crates onto the marked spots. A crate can only be pushed, never pulled, and only one at a time, so a crate in a corner stays there.
- Thirty levels of our own, from one crate in a small room to four crates in a larger one. Every level can be finished: the levels were made by playing each room backwards from its end (tools/crates/levels.mjs), and a test plays a way through all thirty. You may open up to three levels past the first one you have not done, so one hard level does not stop the game.
- On a phone you swipe to walk and push, and the finger can stay down and go on; a tap on a free place sends the worker there the shortest way, a tap on the crate next to him pushes it. On a computer: the arrow keys (or W A S D), Z or Backspace takes a step back, R starts the level again.
- Every step can be taken back, as far as the start of the level. A crate that got stuck in a corner turns red and the game says so. A crate on its spot turns green.
- The level you are on, its steps and your best result for every level (the fewest steps) are kept on this device, encrypted; nothing is sent, so it works with no connection too.
- "Challenge a chat" works as in the other games, in three kinds (Easy, Medium, Hard): everyone gets the same level, the clock runs from the first step, and the fastest wins; who gives up is ranked by the crates that stand on their spots.
- Crates is also on the public games pages (/games/crates) and on the home page, which now show seventeen games.

## 1.69.0 (2026-12-23)
- Cellars looks like a real cellar now. The walls are painted: stone blocks with cracks and moss, brick with worn and dark bricks, a plank door with iron bands and a brass lock. The floor is laid with stone slabs, and overhead are boards and beams.
- Light: the cellars are dark, in every skin. You carry a lamp that reaches a few cells, torches burn on the walls and light the rooms around them, and a spark lights everything up for a moment. Far corridors fade into the dark.
- The slimes are round and wet instead of flat, with a shadow under them; a slime in the dark shows only when light falls on it. The key, the hearts, the gems and the way down glow, so you see them from afar. The wand has a glowing tip and a brighter spark.
- The rules, the levels and the controls are unchanged, and so are saved games and challenges.
- The picture is counted by the game itself, point by point, so it does not depend on a fast graphics chip. All the wall pictures are painted by the program when the game opens; there are no picture files, nothing is downloaded.
- The home page and the games page show the new look.
- No server update needed.

## 1.68.0 (2026-12-23)
- The games are now open to everyone on the website, with no account: gatecape.com/games/. All sixteen are there, on a phone and on a computer. Nothing to install, no ads.
- Every game has an address of its own, for example /games/mines or /games/chess, that you can send to someone. Each address is a real page with its own title, description and a short "How to play", so search engines can find the games one by one; they are in sitemap.xml too.
- Chess, Checkers and Reversi can be played there by two people at one device, taking turns, with the same rules as in a chat. A move can be taken back, and the game goes on after the page is closed.
- A visitor's games and best scores are kept on their device, in a store of their own: they never mix with an account on the same device, and nothing is sent anywhere. The games pages load only the page and the one game that is opened: no encryption module, no connection to the server.
- "Challenge" on these pages explains that a challenge is played in a chat and leads to the messenger. The home page has a "Play now, no account needed" button, and the name of each game there opens that game.

## 1.67.0 (2026-12-23)
- Apps, Games: a new look for all sixteen games. They were built one after another and each looked a little different; now they are one set.
- On a phone a game fills the whole screen. On a computer it is a tall window, and the field takes all the room the window has. Before, a game sat in a small box with a long text under it.
- Every game has the same parts in the same places: a head with the game's mark in its own colour, the numbers (score, best, level), hearts for lives, the field, one line that says what to do, and one row of buttons with small signs: New game, Pause, Undo, Challenge. "Tap to start", "Paused" and the end of a game are shown on the field in one style, with the result in large letters.
- The explanation of each game moved behind the (i) button in its head, "How to play".
- The fields are redrawn. Bricks, Blocks, Python, Maze, Claim, Sky Guard and Rooftops: lit blocks and balls, soft light around what matters, a ground in the game's colour; the ball in Bricks leaves a trail, Sky Guard has stars and far roofs, Rooftops an evening sky. Doubles: every step has its own colour. Mines, Sudoku, Fives: raised cells and beads. Solitaire: a green felt table and patterned card backs.
- Chess has pieces drawn by us, the same on every device; before, they were letters of the system font and looked different on an iPhone and on Windows. Chess and Checkers boards have their own colours.
- The list of games in Apps is now cards in each game's colour, in two groups: games for two, and games you play alone or as a challenge.
- Challenge and game cards in a chat carry the game's mark; first place in the results has a gold badge; Play is a button in the game's colour.
- Rules, points, saved games, best results and challenges are unchanged; a game you left open continues where it was. All games follow every skin and Night Mode as before.
- No server update needed.
- Cellars: a short tap on the picture always sends its spark. Before, a tap could be lost when it fell on a frame in which the game made no step, which happened most on fast screens (120 Hz phones); a tap during the reload now waits for its end.

## 1.66.1 (2026-12-23)
- New icon: a white mountain with a speech bubble on teal. It is on the Home Screen and desktop icon, the browser tab, notifications, the log-in screen and the home page, and on the picture that messengers and social networks show for a link to the site.
- Android draws the icon in its own shape (a circle, a rounded square), so there is a version with room around the mountain. For the smallest sizes, such as a browser tab, the icon is a flat drawing of the same shape, which stays readable at 16 px. Notifications on Android carry the mountain as the small one-colour sign in the status bar.
- An app that is already installed: Android replaces the icon by itself within a day or two. Chrome on a computer offers it in the app's ⋮ menu as "Review app update". An iPhone or iPad keeps the icon it was installed with.

## 1.66.0 (2026-12-23)
- Apps, Games: Cellars, a small first-person game for one player. You walk through the cellars under an old house and see them with your own eyes, in 3D: corridors, rooms, a locked door. In every cellar you find the key, open the door and reach the way down. Four levels, each larger than the one before.
- Three kinds of slime live there. A small green one crawls up to you, a tall purple one spits from a distance (its spit flies slowly, so you can step aside), and a big orange one is fast and takes six sparks. Your spark wand pops them; nothing in this game bleeds. They sleep until they see you.
- Health 100; a heart on the floor gives 30 back. When it runs out, a life is lost and the cellar starts again. Three lives. Popped slimes (50, 100, 200), gems (25), every finished cellar (200) and every second saved on it (5) bring points; the lives left at the end count 300 each.
- On a computer: W and S or the up and down arrows walk, A and D step sideways, the left and right arrows turn (or drag the mouse over the picture), Space or a mouse click sends a spark, P pauses. On a phone: a stick under the picture for one thumb (up and down walk, left and right turn) and a spark button for the other; dragging over the picture turns too, and a short tap on it sends one spark. A spark that passes close beside a slime still counts, so aiming with a thumb is fair.
- A small map in the corner shows the walls you have seen; the locked door is gold on it. The picture takes the colours of your skin: far walls fade into its background.
- The game pauses when you leave the window. Closing keeps it: you come back to the cellar you were in, with your lives and the score you entered it with. Your best score is kept too. All of it stays on the device, encrypted like the rest; nothing is sent, so it works with no connection.
- "Challenge a chat" works as in the other games: everyone in the chat walks the same four cellars, one try each, and the card ranks the scores.
- The game, its levels, figures and name are our own. The home page shows it among the games.
- No server update needed.

## 1.65.0 (2026-12-23)
- Apps, Games: Rooftops, a run-and-jump game for one player. A runner with a red scarf crosses the roofs of a town from left to right, to the door at the end of each level. Five short levels, each a little harder: gaps between the houses, spikes, loose planks that hold only a moment, and sweepers, small machines that patrol a roof. Jump on a sweeper to switch it off; from the side it costs a life.
- Three lives, up to five with the hearts along the way. A flag in the middle of a level is where the next life starts. Coins (10), switched-off sweepers (50), every finished level (100) and every second saved on it (5) bring points; the lives left at the last door count 200 each.
- On a computer: arrow keys or A and D run, Space, the up arrow or W jump, and the longer you hold the higher the jump; P pauses. On a phone: three large buttons under the picture, left and right for one thumb and jump for the other.
- The game pauses when you leave the window. Closing keeps it: you come back to the level you were in, with your lives and the score you entered it with. Your best score is kept too. All of it stays on the device, encrypted like the rest; nothing is sent, so it works with no connection.
- "Challenge a chat" works as in the other games: everyone in the chat runs the same five levels, one try each, and the card ranks the scores.
- The game, its levels, figures and name are our own. The home page shows it among the games.
- No server update needed.

## 1.64.0 (2026-12-23)
- Public channels. A channel is private (by invitation) or public, as its owner chooses, and the owner can switch at any time, both ways: in the channel's window, "Who can join". A new channel is private unless you choose public when you create it. Channels that exist stay private.
- A public channel is listed under Menu, Public Channels, with its name, picture, description and number of subscribers. Anyone on CapeTown can search the list and join with one button, without an invitation.
- Joining takes a few seconds: a device of the channel's owner or of one of its admins lets the newcomer in. If none of them is online, the newcomer is in as soon as one is, and the channel then appears among their chats. An owner who is seldom online can appoint admins for that.
- Someone who joins gets the channel's name, picture and its latest 30 posts made since it became public, under a line that says who passed them on. Nothing that was posted while the channel was private is ever handed to newcomers: making a channel public opens it from that moment on. Making it private again does not remove those who joined.
- What "public" means is said plainly wherever it applies, with a Public mark on the channel: anyone can join and read, and so can the operator of the server, by joining like everyone else. Posts still travel encrypted between the devices in the channel, but a public channel is not a private place. Its name, picture and description are given to the server for the list. Private channels are unchanged: end-to-end encrypted, by invitation, nothing about them on the server.
- The switch is made by the owner's signature, which every device checks. The server cannot open a private channel: devices let newcomers in only when the list signed by the owner says "public". Everyone in the channel sees a line when it becomes public or private.
- Strangers in the group: from the moment a channel has been public, only its owner and admins can change who is in it. The server refuses every such change from a subscriber's device, so someone who joined cannot remove anybody, whatever their app sends. For that the owner's app tells the server who the admins of such a channel are. A subscriber's own new devices are brought in by the owner's and admins' devices.
- Limits: an account can ask to join 10 channels an hour, a channel takes 60 newcomers an hour.
- The app still does not show subscribers to each other, in a public channel too.
- The owner can remove someone from a public channel and keep them out: they cannot join again until the owner adds them.
- Report: a public channel can be reported from the list or from inside. A moderator sees what the channel shows in the list and can take it out of the list for good; it then goes on as a private channel, and its owner is told.
- The size limit stays: about 500 people (1000 devices) per channel. A full channel says so in the list.
- Needs a server update; until then the choice and the list do not appear.

## 1.63.0 (2026-12-23)
- Apps, Games: Python, a snake game for one player. The python crawls over the field by itself; you only turn it, with swipes on a phone or the arrow keys (or W A S D) on a computer. Every apple is 10 points and makes it one cell longer and a little faster.
- With every fifth apple a golden berry appears for a short while: 30 points, and the python does not grow from it. With every eighth apple a stone appears and stays. The game ends at the wall, at a stone or at the python's own body.
- Two quick turns in a row are both taken, one move after the other. Pause with the button, Space or P; the game also pauses when you leave the window. A running game and your best score are kept on the device, and the game works with no connection.
- "Challenge a chat" works as in the other games: everyone starts with the same python and the same first apple, and apples, berries and stones come from the same row of numbers; the higher score wins, and the chat sees the score move while someone plays.
- The field takes the colours of your skin, in Night Mode and without it. The home page shows the game too.
- No server update needed.

## 1.62.0 (2026-12-23)
- Apps, Games: Reversi, the disc-turning board game for two. Like Chess and Checkers it is played with one person inside your chat with them: pick Reversi in Apps, choose dark, light or random, and choose the chat. Dark moves first.
- The rules: you put a disc on a square where it catches one or more of the other colour's discs in a straight line between itself and another disc of yours, in any of the eight directions; all caught discs turn to your colour. The board marks every square you can play, so one tap or click is a move. A move that turns nothing is not possible.
- Who has no move is skipped and the other goes again; both boards say so in words. The game ends when neither can move, and who has more discs wins; the same number is a draw. The board shows the count the whole time, and the card in the chat shows the result.
- Giving up and offering a draw work as in the other two games. The game is listed under "Your games" in Apps and can be picked up later.
- Every move is an end-to-end encrypted message, checked against the rules on both devices: a move out of turn, onto a square that turns nothing, or in place of a skipped player is ignored. The server sees no board and no move.
- The other person needs this version too. On an older version the invitation is only a line of text; once they have updated, start the game again.
- The home page shows Reversi among the games.
- No server update needed.

## 1.61.1 (2026-12-23)
- Home page: it now says "PQC enabled messenger". Post-quantum encryption can be turned on by everyone, so the texts (also the ones search engines read) say how: optional, off by default, and a chat and its calls use it once everyone in the chat has turned it on.
- Home page: the games section mentions challenges in a chat.

## 1.61.0 (2026-12-23)
- Challenges, live: while someone plays a challenge, the others in the chat see it. The card shows "… is playing" with their score so far (in Mines, Sudoku and Solitaire the cells or cards so far), and it moves as they play. Open the same challenge at the same time and it is a race you can watch.
- Inside a challenge game a small strip at the top shows the best result so far and who else is playing right now, with their numbers.
- How it travels: the player's app says how far it is at most every five seconds, and only when the number changed (every fifteen seconds while nothing changes), as an end-to-end encrypted message that wakes no closed app, the same way a live location is updated. It is shown only while it is fresh (25 seconds), is never stored, and stops when the game is closed or its result is sent. A number the game cannot have is ignored. Works for all ten games.
- Privacy: progress tells the chat that you are in the app right now, so it follows your "Last seen and online" setting. It is sent only to chats whose people may see your online status: to everyone if the setting is "Everyone", only in a one-to-one chat with a contact if it is "My contacts", never if it is "Nobody". You still play and your result still arrives; the strip in the game says when the others do not see you play.
- Large groups: progress is sent only in chats of up to 20 people. In bigger ones the card shows results only.
- No server update needed.

## 1.60.0 (2026-12-23)
- Challenges: Claim, Sky Guard, Fives and Solitaire joined, so every one-player game now has the button "Challenge a chat". Everyone in the chat plays the same game from the same seed, one try each, and the card in the chat ranks the results.
- Claim: the same balls for everyone, the higher score wins. Sky Guard: the same sky for everyone, the higher score wins; a challenge that was put away goes on from the start of its wave. Fives: the same start and, move for move, the same new beads; the higher score wins.
- Solitaire: everyone gets the same deal, in the mode (Turn 1 or Turn 3) the challenger was playing. Whoever brings all cards home wins, the faster the better; below them come those who gave up, by the number of cards home. The clock runs from the moment the challenge is opened. Undo and "Start again" stay, but the clock and the count of moves go on.
- No server update needed.

## 1.59.0 (2026-12-23)
- Post-quantum encryption can be turned on: Settings, Privacy and Security, "Post-quantum encryption". It is optional and off by default. A chat and the calls in it use it once everyone in the chat has turned it on; the chat then shows PQ next to its name, and the call screen says so too. It adds ML-KEM-768 to today's X25519 key exchange, so what is recorded now stays private even from a future quantum computer. A chat that has switched keeps it. Needs a server update; until then the switch stays grey.
- The standard behind it is in its last step before publication. Should it still change, chats that use it would have to be started again; their messages stay on your devices.
- The encryption library (OpenMLS) is updated to 0.10. Your chats and keys carry over, and devices that still run the previous version of the app keep working in the same chats. This step cannot be taken back: once a device has run this version, an earlier version of the app can no longer open its keys.

## 1.58.0 (2026-12-23)
- Apps, Games: Solitaire, the classic card patience for one player (Klondike). 28 cards are dealt into seven columns, the other 24 are the stock. Build the columns downwards in alternating colours, and each suit upwards from its ace on the four foundations. The game is won when all 52 cards are there.
- Two modes: the stock turns one card at a time, or three. The stock can be turned over as often as you like.
- Tap a card and it goes where it can: to its foundation first, else onto another column. Or drag it, with the mouse or a finger; a card takes the cards lying on it along. Only a king may start an empty column. A finger on a card does not scroll the page.
- Undo takes back as many moves as you like. Start again lays out the same deal once more. When every card is face up, Finish plays out the rest by itself. The game tells you when it sees no useful move left.
- On a computer the cards can be reached with Tab and played with Enter; D turns the stock, Ctrl+Z or U takes a move back.
- The cards, the table and the code are our own drawing and work: light card faces in every skin, backs and table in the colours of the skin you chose.
- The running game, the number of solved games, the best time and the fewest moves are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection. The cards are shuffled on the device; as in any Klondike, not every deal can be solved.
- Home page: Solitaire joined the games section, with a screenshot from the app.
- No server update needed.

## 1.57.0 (2026-12-23)
- Apps, Games: Fives, a bead puzzle for one player. Coloured beads lie on a 9×9 board. Choose a bead, then a free cell: the bead goes there if free cells lead to it. Five or more beads of one colour in a straight line, also a slanted one, leave the board.
- A move that clears a line is free. After any other move three new beads land; small dots on the board and the Next box show beforehand where and in which colour. A line made by a landing bead is cleared too. The game ends when the board is full.
- Points: 10 for five beads, 18 for six, 28 for seven, and more for two lines at once. The game starts with five colours; the sixth joins at 100 points, the seventh at 400.
- Every colour has its own sign on the bead, so the beads can be told apart without seeing colours.
- On a phone you tap; on a computer you click, or walk with the arrow keys (or W, A, S, D) and take and put down with Enter or Space. New game asks first while a game is running.
- The running game and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the code and the look are our own. The board takes its colours from the skin you chose and follows Night Mode.
- Home page: Fives joined the games section, with a screenshot from the app.

## 1.56.0 (2026-12-23)
- Games, multiplayer: challenges. Doubles, Mines, Bricks, Sudoku, Maze and Blocks now have a button "Challenge a chat". Choose a person or a group: a card lands in the chat, everyone there plays the very same game, and the card ranks the results. You play first, right after sending.
- The same game for everyone: the challenge carries a seed, and every random choice of the game comes from it. In Doubles all players get the same start and, move for move, the same new tiles. In Mines everyone gets the same field with the same first area already open, and the clock runs from the moment the challenge is opened. In Bricks everyone starts at level 1 with three lives and the same bonuses. In Sudoku everyone gets the same puzzle, without hints. In Blocks everyone gets the same pieces in the same order. In Maze everyone starts at level 1 and the chasers take their turns from the same seed.
- One try each. A challenge game is kept apart from your own game, has no New game (and in Doubles no Undo); "Finish now" (in Mines and Sudoku "Give up") ends it early with what you have. A challenge you put away goes on where it was, also after a restart of the app.
- The ranking: in Doubles, Bricks, Maze and Blocks the higher score wins. In Mines and Sudoku whoever finished wins, the faster the better; below them come those who did not finish, by the number of cells they opened or filled in rightly. Equal results share a place.
- The Apps tab lists your latest challenges with your place; a row opens all results, or the game if you have not played yet. You get a notice of a new result only in challenges you sent or played.
- A challenge and every result are ordinary end-to-end encrypted messages of the chat. The server sees no game, no seed and no score, and needs no update. Each person's first result stands; a second one, or a number the game cannot produce, is ignored on every device. A result is what the player's own app reports and is not checked further: this is play among people who share a chat.
- Challenges work in chats with one person and in groups, not in channels and not in Saved Messages. An older app version shows a line of text instead of the card. Disappearing-message timers do not remove a challenge card.
- For the next games: the layer is shared (lib/games/duel.ts, ui/Duel.tsx). A game joins with one entry in the list there, once its random choices go through one function and it can be put away and taken up again.
- No server update needed.

## 1.55.0 (2026-12-23)
- Apps, Games: Sky Guard, a sky defence game for one player. Your tower stands in the middle of the ground and turns its barrel. Airships cross the sky and let drifters down under canopies; a drifter that lands walks to the tower and takes one of its lives. Shoot the airship, the pod, or the canopy (then the pod falls and never walks).
- Waves of our own, each a little faster and fuller than the one before. From the third wave on, fast darts throw a weight at the tower: shoot it before it arrives. A finished wave gives a bonus for good aim and one life back. Four lives to start with, six at most.
- The Pulse: ten hits in the air fill it, and it clears everyone off the ground once. The meter is under the tower.
- On a phone the barrel follows your finger and fires while the finger is down; a finger on the field does not scroll the page. On a computer the barrel follows the mouse and fires while the button is held, or use the arrow keys (or A and D) and Space; X sends the Pulse, P or Enter pauses.
- The game pauses by itself when you leave the window or the app. New game asks first while a game is running.
- The best score and the running game are kept on this device, in the encrypted local store; a wave you left in the middle starts again from its beginning. Nothing is sent to the server, so the game also works with no connection.
- The rules, the waves, the code and the look are our own. The field takes its colours from the skin you chose and follows Night Mode.
- Home page: Sky Guard joined the games section, with a screenshot from the app.
- No server update needed.

## 1.54.0 (2026-12-23)
- Apps, Games: Claim, a land capture game for one player. The field is water with a strip of land around it. You walk on the land, and when you leave it you draw a line across the water. Reach land again and the line turns into land, together with every piece of water that has no ball in it. Claim 75% of the water and the next level waits.
- Balls fly over the water. A ball that touches your unfinished line costs a life, and so does walking into your own line. Out on the water there is no turning straight back.
- Every level adds a ball (two on level 1, eight at most) and the balls get faster. From level 3 on, crawlers walk over the land and must not touch you. Three lives to start with, one more after every second level, five at most.
- A point for every cell claimed, half as much again for a big piece (5% of the water or more in one go), and a bonus for finishing a level.
- On a phone you steer with swipes: the player keeps walking the way you swiped, one finger can stay down and steer on, and a tap makes it stand still. A finger on the field does not scroll the page. On a computer the arrow keys or W, A, S, D walk while they are held; Space and P pause.
- The game pauses by itself when you leave the window or the app. New game asks first while a game is running.
- The running game (level, score, lives, the land claimed) and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the numbers, the code and the look are our own. The field takes its colours from the skin you chose and follows Night Mode.
- Home page: Claim joined the games section, with a screenshot from the app.

## 1.53.0 (2026-12-23)
- Apps, Games: Blocks, a falling-pieces game for one player. Pieces fall into the field one after another; move and turn them so that they fill a row from side to side. A full row vanishes and everything above it comes down. The game ends when a new piece has no room.
- It is a game of our own: a field of 9 by 16, thirteen pieces of one to five cells (from a single cell to a cross), our own colours, scoring and look. The two pieces that come next are shown beside the field, and a dashed outline shows where the piece will land.
- One row scores 100, two 250, three 450, four 700, times the level. Every 8 rows are a level, and the pieces fall faster with each.
- On a computer: the arrow keys (or W A S D) move and turn the piece, Down lowers it, Space lets it fall, P pauses. On a phone: tap the field to turn, drag sideways to move, swipe down to let it fall, or use the five buttons under the field; a held button repeats. A finger on the field does not scroll the page.
- The game waits for a tap before it starts and pauses by itself when you leave the window or the app. New game asks first while a game is running.
- The running game and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- Home page: Blocks joined the games section, with a screenshot from the app.
- No server update needed.

## 1.52.0 (2026-12-23)
- Apps, Games: Maze, a maze chase game for one player. You run through a maze and pick up every dot, while chasers come after you. A chaser that touches you costs a life. Pick up everything and the next maze waits.
- A star freezes the chasers for a few seconds. Touch a frozen chaser and it goes back to where it started: 200 points, and double for each further one with the same star.
- Three mazes of our own, then they come round again with faster chasers and a shorter freeze. Three chasers on level 1, four after that; each one hunts in its own way. Three lives to start with, one more at every 5000 points, five at most.
- On a phone you steer with swipes, and one long stroke can turn several times; a finger on the field does not scroll the page. On a computer you steer with the arrow keys or W, A, S, D; Space and P pause. A turn you ask for early is taken at the next opening.
- The game pauses by itself when you leave the window or the app. New game asks first while a game is running.
- The running game (level, score, lives, dots left) and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the mazes, the figures, the code and the look are our own. The field takes its colours from the skin you chose and follows Night Mode.
- Home page: Maze joined the games section, with a screenshot from the app.

## 1.51.1 (2026-12-23)
- Home page: Sudoku joined the games section, with a screenshot from the app. Six games are shown now.

## 1.51.0 (2026-12-23)
- Apps, Games: Sudoku, the number puzzle for one player. A 9×9 board with some digits given; fill every row, every column and every 3×3 box with the digits 1 to 9, each once.
- Three levels: Easy, Medium and Hard, each with its own running puzzle and its own best time. Every puzzle is made on your device and has exactly one solution. Easy and Medium never need guessing.
- Tap a cell, then a digit. On a computer the digit keys, the arrow keys and Backspace work too. The row, column and box of the chosen cell are tinted, and equal digits are shown together. A digit that stands twice in a row, column or box is marked in red.
- Notes: small digits in a cell for what is still possible (the Notes button, or N). Putting a digit in wipes that note in its row, column and box.
- Undo goes back step by step (also Ctrl+Z). Erase empties a cell. Hint puts the right digit into the chosen cell; a puzzle solved with hints is counted, but its time is not kept as a best time.
- The clock runs only while the puzzle is open. Puzzles, notes, times and best times are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The digits take their colours from the skin you chose and follow Night Mode.
- No server update needed.

## 1.50.2 (2026-12-23)
- Home page: the games are shown three in a row, and the Bricks screenshot fills its frame.

## 1.50.1 (2026-12-23)
- Home page: the texts that search engines read now say "post-quantum ready messenger" and "PQC" (description, keywords and the security part). The wording stays exact: post-quantum encryption is built in and tested, and not switched on yet.
- Home page: Mines and Bricks joined the games section, with screenshots from the app.

## 1.50.0 (2026-12-23)
- Apps, Games: Bricks, a ball-and-bar game for one player. A ball flies around the field, the bar at the bottom keeps it in play, and every brick the ball hits breaks. Break them all and the next level waits. Where the ball lands on the bar decides the angle it leaves at.
- Ten levels of our own, then they come round again with a faster ball. Grey bricks take two hits; hatched blocks never break. Some bricks drop a bonus to catch with the bar: a wider bar, three balls, a slower ball, or one more life. Three lives to start with, five at most.
- On a phone the bar follows your finger and lifting it starts the ball; a finger on the field does not scroll the page. On a computer the bar follows the mouse or the arrow keys (or A and D); Space starts the ball and pauses, P pauses too.
- The game pauses by itself when you leave the window or the app. New game asks first while a game is running.
- The running game (level, score, lives, bricks left) and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the levels, the code and the look are our own. The field takes its colours from the skin you chose and follows Night Mode.
- No server update needed.

## 1.49.0 (2026-12-23)
- Apps, Games: Mines, a mine-clearing game for one player. Some cells of the field hide a mine. Open a cell and it shows how many mines touch it; open every cell without a mine to clear the field. Opening a mine ends the game.
- Three fields: Small (9×9, 10 mines), Medium (12×12, 24 mines) and Large (16×16, 40 mines), each with its own running game and best time. The first cell you open is never a mine and always opens an area.
- On a computer a click opens a cell and a right-click puts a flag; the arrow keys walk over the field, Enter opens, F puts a flag. On a phone a tap opens and a held finger puts a flag, or use the Open / Flag switch above the field. A tap on a number with all its flags set opens the cells around it.
- A counter shows the mines still without a flag, a clock runs from the first opened cell. New game asks first while a game is running.
- The running game and the best times are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the code and the look are our own. The field takes its colours from the skin you chose and follows Night Mode.
- No server update needed.

## 1.48.1 (2026-12-23)
- Home page: a new section about the games, with screenshots of Chess, Checkers and Doubles taken from the app itself.

## 1.48.0 (2026-12-22)
- Apps, Games: Doubles, a game for one player. Number tiles lie on a board; a swipe slides them all to one side, two equal tiles that meet join into one of twice the number, and a new tile appears. Try to make 2048, then go on for the best score. The game ends when nothing can move.
- On a phone you swipe on the board; on a computer you use the arrow keys (or W A S D). A swipe on the board does not scroll the page.
- Two boards, 4×4 and 5×5, each with its own running game and best score. Undo takes back the last move. New game asks first while a game is running.
- The running game and the best score are kept on this device, in the encrypted local store. Nothing is sent to the server, so the game also works with no connection.
- The rules, the code and the look are our own. The tiles take their colours from the skin you chose and follow Night Mode.
- No server update needed.

## 1.47.3 (2026-12-22)
- Fixed: a chat or channel could be shown on a device that was not in it, and posting or changing anything there answered "not a member". Two causes. A new device was added to at most ten chats in an hour and the rest were not tried again; now they are tried again by themselves, and your own devices are not limited (the second part needs the server update). And a device that missed being taken out of a chat ignored being added again; now it joins again, if the new group holds a device it knows.
- Every start, the app checks that this device is in each chat it shows. Where it is not, it asks your other devices to add it, and says so in plain words in the chat until it is in.

## 1.47.2 (2026-12-22)
- Home page: a new section "Install CapeTown on your phone or computer" with the steps for iPhone, Android, Windows and Mac. It opens on the platform you are on. The header has an "Install" entry that leads there.
- Where the browser can install the app itself, the section shows an "Install CapeTown now" button.
- The steps are the same ones Help shows; they are also part of the page text that search engines read.

## 1.47.1 (2026-12-22)
- Fixed: choosing a picture for a channel or group could do nothing. Some files were not read, an SVG logo for one. The reason was written at the very end of the window, out of sight. Pictures are now read a second way when the first fails, so such files work, also as a profile photo and as your own photo for a contact.
- While the picture is being set the button says "Setting picture…". If it cannot be set (the file is no picture, no connection), the reason is shown right next to the picture.

## 1.47.0 (2026-12-22)
- Apps. A new tab (and a row in the menu) for CapeTown's own built-in apps. First section: Games, with Chess and Checkers.
- You play with one person, inside your chat with them: pick the game, your colour and the chat. The game is a card in the chat; "Open the board" shows it. The Apps tab lists your running and finished games.
- Chess with all rules: check, mate, stalemate, castling, en passant, promotion, and the plain draws. Checkers: capturing is mandatory, a man captures backwards too, a king moves any distance, who cannot move loses.
- Every move is an end-to-end encrypted message. Both devices check each move against the rules, the turn and the order, so a move that is not allowed is never shown. You can offer a draw or give up.

## 1.46.1 (2026-12-22)
- A group and a channel can have a picture. Open the group or channel window (tap its name on top of the chat): Set picture, Change picture, Remove picture, above the name. You can also choose one while creating a group or channel, with the round button next to the name. The picture shows in the chat list, on top of the chat, in Calls and on the call screen, in place of the letters.
- Who can change it: in a group every member, like the name. In a channel only the owner and the admins; every device checks that itself against the owner-signed list, so a changed app of a subscriber cannot replace it.
- The picture is end-to-end encrypted like the messages: it is made small on your device (192 px, about 10 KB) and travels only inside the encrypted group. The server never has it. People added later get it when they are added, and your other devices get it too.
- A picture that arrives is not trusted: only a small JPEG in the app's own form is kept; another format, a web address or a larger one is dropped.
- A see-through picture (a logo) now gets a white ground, also as a profile photo; it used to turn black.
- No server update needed.

## 1.46.0 (2026-12-22)
- Live location. Paperclip, Location: besides "Send location" you can share it live for 15 minutes, 1 hour or 8 hours. The position in the chat follows you, at most every 20 seconds, until the time is up or you press Stop (on the card or in the bar above the message field). Each position is an end-to-end encrypted message like any other; the chat keeps only the newest one, not a trail.
- It works only while CapeTown stays open on the device that shares: a web app gets no position in the background. Closing the app ends the sharing; the others then see the last position and its time. Blocking the person, signing out, leaving the chat or deleting the card ends it too. After the end the last position stays in the chat, like a location sent once.
- While you share, a bar with Stop is shown above the chat list and in the chat, and the chat is marked in the list.
- Later positions wake nobody: no notification, no unread number, no sound. For that the app tells the server "no wake-up needed" for these messages. The server sees that small messages go out regularly and that they need no wake-up, never the position. Needs the server update; until then live sharing is not offered.

## 1.45.3 (2026-12-22)
- The app opens on your chats at once, also on a slow connection. It used to wait for several answers from the server first, about 17 seconds on a slow line, although the chats are stored on the device. The server is now asked in the background, and until it has answered nothing leaves the device: a message written meanwhile waits with a clock. If the session turns out to be over, the device is signed out and wiped as before, a suspended account gets the same screen as before, and what was written meanwhile is not sent. App Lock still comes first.

## 1.45.2 (2026-12-22)
- Fixed: in a voice call in a low window, on a phone held sideways or on a small phone, opening More pushed End and the other buttons off the screen, so the call could not be ended there. The buttons now always stay on screen: More shrinks and scrolls, and a low window puts the six buttons in one row.
- Fixed: a long name ran across the top of the call screen and under its buttons, and squeezed the incoming call banner over Decline and Answer. Names are cut with dots, and the banner uses the full width of a phone.
- A message you send is in the chat at once, with a clock until the server has it. On a slow connection it used to appear only after the server answered, and for those seconds it looked lost. If the server refuses a message, it comes back into the field with the reason.
- Escape also closes More in a call.
- Fixed: the "Lock" choice in App Lock was the browser's small grey box; every drop-down now looks like the app's own fields.
- Fixed: the story screen was a narrow strip on a phone held sideways.

## 1.45.1 (2026-12-22)
- Photos show a preview at once. The sending device makes a small preview and puts it inside the encrypted message, so the chat shows the picture immediately and swaps in the full one when it has loaded. The server never sees the preview, and a view-once photo carries none.
- Fixed: a photo larger than 10 MB showed as a plain file row with no picture. It now shows its preview with its size, and loads in full when you tap it (it is not downloaded before that). A large photo sent by an older version has no preview; its row now says "tap to show the picture".
- Fixed: a long name or group title without spaces pushed the close button out of the group window on a phone, ran out of the profile, the message bubble and the menu, and stretched member rows. Such names are now cut with dots or broken.
- Fixed: a name that starts with an emoji got a broken sign as its avatar letter.
- Fixed: on a phone held sideways and in a low window the main menu and the call menu were taller than the screen, so Settings, Calls and Night Mode could not be reached. They now scroll inside the window.
- On a computer, Escape closes the window or menu on top, and the emoji panel.
- Small: the Services heading in My Profile no longer touches the text under it.

## 1.45.0 (2026-12-22)
- Skins. Settings, Skin: Classic (the look so far), Meadow (green, warm paper behind the messages, squarer bubbles) and Modern (violet, large round shapes). Each works with Night Mode on and off. Colours and shapes are our own. The choice is kept on this device.

## 1.44.5 (2026-12-22)
- Administration: in Browse people the CapeTown support account now gets the full list of accounts, each marked when it is private, not listed or suspended, and a Private filter. The server decides this from the signed-in account on an approved device; no email is shown. For everybody else Browse is unchanged. Needs a server update.
- The sentence about a private profile (welcome step, Privacy and Security, home page) now reads: other users don't see you in Browse and can find you by your exact email.

## 1.44.4 (2026-12-22)
- Approving a new device from Settings, Devices now asks the same question as the "New sign-in" prompt: whether your old messages are copied to it. Before, Settings copied them without asking. Both places say what goes either way (chat list, contacts, profile) and that view-once and expired messages are never copied.
- Server hardening after a friendly attack test (takes effect with the next server update). Every route was sent thousands of broken requests and answers them as the sender's mistake; none can stop the server. One account can no longer fill the server's disk with very large messages (an hourly budget of data it may queue for others), empty another person's supply of the keys needed to add them to chats, or make the server read a large request without being signed in.
- Also on the server: removing a device from a running call is retried and checked until its old call pass has run out, and a removal that cannot be confirmed is reported in the log. Cleanup jobs (old undelivered messages, expired sessions, expired files, reports) run right after a restart, record every failure and report a missed deadline. A report that stays open loses its note and disclosed messages after 30 days. A new install moves the API to a limited database account by itself.

## 1.44.3 (2026-12-22)
- Server monitoring. A monitor on the server checks the API, the website, the database, calls, disk space and the certificates every 30 seconds. When a part stops working, the support account's devices get a notification that names it, and another one when it works again. One outage is one notification, with a reminder later while it lasts. Needs a server update.
- A second check runs from outside the server twice an hour and sends the same kind of notification when the whole server cannot be reached. It needs a one-time set-up after the server update (see Monitoring in deploy/README.md).
- These notifications are not chat messages and carry no text from the server: the app has its own fixed wording for each part.

## 1.44.2 (2026-12-22)
- Times are written the 24-hour way everywhere: 22:31, never 10:31 PM, whatever the device's language. The time field for a scheduled call or message is typed the same way.
- Fixed: the chat list could show a later time and only one tick for a message that had long been read, as if there were a newer message that the chat did not show. Nothing was missing: a chat that reached a device after its first message was written kept the time it appeared on that device. Lines that are already wrong put themselves right at the next start.
- Fixed: the Archived row showed the number of archived chats, which looked like unread messages. It now shows a number only when an archived chat has unread messages.
- Fixed: after you accepted a message request, the sender's first message stayed on one tick until you read the next one.

## 1.44.1 (2026-12-22)
- Settings, Privacy and Security has a new row, "Post-quantum encryption". It is not available yet and cannot be turned on: it waits for the finished version of the encryption library. Once it is available it is optional and off by default; a chat and its calls use it when everyone in the chat has turned it on, and such a chat shows PQ next to its name.

## 1.44.0 (2026-12-22)
- Draw on a photo before sending it: the wand button in the photo preview now opens an editor with four tabs. Draw (seven colours, three line widths), Text and Emoji (drag them where you want, change the size with the slider, Remove), next to Filters and masks. Undo takes back the last step.
- The same editor for a photo in a new Story.
- Virtual backgrounds in video calls: More, then Backgrounds, masks and filters. Blur, five pictures drawn by us (Sunset, Bright room, Night sky, Seaside, Plain) or your own picture. You are cut out of the camera picture on your device (MediaPipe selfie segmentation, by Google, Apache 2.0, served from our site); nothing is sent anywhere for it. The background is there from the first frame and stays for your next calls. If it ever stops working, the camera switches off instead of showing your room, and when you take the background off during a call the screen says that the others now see your room. It works together with masks and filters. Your own picture is kept only while the app is open; after that the next call starts blurred.
- The call screen says what the call is really encrypted with. The line at the top now reads "End-to-end encrypted · AES-GCM 128-bit"; tap it for the details of this call: cipher and key length for sound and picture, the 256-bit call secret from the chat's group, the key agreement, and whether post-quantum protection is on for this chat.
- A blocked person can no longer make your phone show a notification while the app is closed. For that your app gives the server a list of chats this account wants no notifications for (today: the chats with people you blocked). The server keeps that list and learns nothing else: not why, and nothing of the content. Needs a server update.

## 1.43.5 (2026-12-22)
- Server fix: a single malformed message on the live connection could stop the server for everyone, even from someone not signed in. Such a message now only closes that one connection. Connections that have not signed in are limited in number, size and time. Needs a server update.

## 1.43.4 (2026-12-22)
- The home page's security part has a new point, Post-quantum ready: hybrid post-quantum encryption is built in and tested, and will be switched on once its standard is final.
- The open source block on the home page has a new heading: "An opened window cannot be broken".

## 1.43.3 (2026-12-22)
- A changed security key no longer stops a chat. When someone starts a new identity (for example after losing their devices), your chats with them simply go on, and a line in the chat says that their security key changed. Their profile shows the date of the change, and the safety number can be compared there as before.
- Only for a contact whose safety number you had marked as verified does sending stop, with an "Accept new key" button right in the chat and in their profile. Before, every chat stopped and the button was hard to find.
- Chats that were stuck on the old warning open up by themselves after this update.
- The support account and your own account stay strict: a key for them that the app does not know is never taken by itself.
- Fixed: in a low window the group page squeezed the member list and the list under Add members to a few pixels, so nobody could be seen or pressed. The page now scrolls as a whole.

## 1.43.2 (2026-12-22)
- Fixed: on iPhone the keyboard changed sign-in codes into words while typing. Code fields no longer correct, complete or suggest anything.

## 1.43.1 (2026-12-22)
- The home page footer has a copyright line.

## 1.43.0 (2026-12-22)
- Block now works the way people expect. Someone you blocked sees you as "last seen a long time ago", never online and never with a time. They lose your photo, About and emoji status. What they write in your chat no longer reaches you and stays on one tick for them. Nothing tells them they are blocked.
- Unblock gives it all back from that moment on. Messages they wrote while blocked do not arrive later.
- They also cannot add you to a group or a channel any more. As before: their calls do not ring, new chats from them are refused, and stories are hidden in both directions. Groups you are both already in stay as they are.
- Old messages in the chat stay as they were: an edit or "delete for everyone" they make while blocked does not change your copy.
- Known limit: with the app closed, a message from a blocked person can still cause the plain "New activity" notification, because the notification is made before anything is decrypted and the server is not told whom you blocked. Being fixed next.
- Fixed: your own photo for a contact now also reaches a newly added device that already knew the person.

- The home page says it now: CapeTown is open source under Apache 2.0, with links to the code, and "Found a bug? Tell us" leads to its Discussions. The same line is in Settings under the version.
- Easier to find: search engines and link previews now read the home page's words without running the app, with a proper title and description, and the page has a new part on why to use the messenger.
- The home page heading is now "Written by AI, for humans".
- The Google button on the sign-in is always in English, like the rest of the app.

## 1.42.0 (2026-12-22)
- Masks and filters for photos. In the preview before sending, the wand button on a photo opens them: six filters (black and white, vivid, warm, cool, vintage, soft) and six masks drawn on the face (glasses, sunglasses, cat, crown, moustache, red nose). They work on photos from the gallery and on pictures just taken with the camera.
- Masks and filters in video calls: More, then Masks and filters, while your camera is on. The others see your picture with the mask. A mask follows the face; if the device turns out too slow for that, the mask switches itself off and says so, and on devices that are likely too slow masks start switched off ("Try anyway" turns them on). The look ends with the call.
- All of it happens on your device: no photo, camera picture or face data is sent anywhere for this, and nobody is recognised. Faces are found with MediaPipe Face Landmarker (by Google, Apache 2.0 licence), served from our own site. It is fetched only when you first pick a mask (about 13 MB, once; a phone asks before the download). Filters need no download. The masks are our own drawings. A mask is for fun: it does not hide who you are.
- Your own photo for a contact: Set Photo in the person's profile, or the picture button in Contacts. It shows wherever that person appears, with a dashed ring so you can tell it is your choice, and the profile says "Photo set by you". Only you see it: it stays on your devices, synced between them end-to-end encrypted, and the person is never told. A new photo of theirs does not replace it; Reset Photo brings theirs back.

## 1.41.0 (2026-12-22)
- The official support account can be opened on one more device, such as a phone, without moving a passkey there. On the device where it is open: Settings, Devices, Add a device with a code. It asks for the passkey and shows a short code that works once, for five minutes. On the new device choose Have a code? on the first screen and enter it.
- The new device still has to be approved on a device that is already in, with the code it shows and the passkey. Every approved device says at once that a sign-in code was used. Until it is approved the new device can do nothing else, and it is signed out after 15 minutes without approval.
- Right after the approval the new device can add a passkey of its own, once, within ten minutes, so it opens the account by itself next time.
- This is only for the official account. Other accounts sign in as before. Needs a server update.

## 1.40.0 (2026-12-22)
- Folders for chats. Hold a chat (or right-click it) and choose Add to Folder: tick a folder or make a new one. A chat can be in several folders.
- Folders are tabs above the chat list, each with the number of unread messages in its chats. The pencil at the end of the tabs renames and deletes folders; deleting a folder never deletes chats.
- Folders are kept on your devices only and synced between them end-to-end encrypted, like the archive. The server does not know them.

## 1.39.0 (2026-12-22)
- Calls across your devices. An incoming call rings on all of them; once you answer or decline on one, the others stop at once and say "Answered on another device".
- While one of your devices is in a call, the others show "On a call on" with its name and a Move here button. In the call, More has Move to another device: the chosen device asks first. CapeTown must be open on the device that takes the call.
- The call moves without a gap: the new device joins listening, the old one lets go, then the new one switches its microphone on. The camera stays off until you press it there. The other person sees one person throughout and the timer runs on. If it does not work, the call stays where it was.
- The device that gave the call away says "Call moved to" with the device's name and a Take back button, and keeps a line in the chat.
- The call code is made anew when the device changes, and the call says so. Two devices of one account that are in a call at the same time are always shown as such, to everyone in the call.
- Fixed: when one person left a group call, the chat stopped offering Join to the others although the call went on.
- All of this goes only between your own approved devices, end-to-end encrypted. The server learns nothing new.

## 1.38.0 (2026-12-22)
- Video calls with several people have a layout that uses the whole screen. Three in the call: the two others share the screen and you are in the small window. From four on: a grid, two columns on an upright phone, more on a wide screen, with an incomplete last row centred. More than eight (nine on a desktop): pages to swipe, and whoever speaks on a later page comes to the first one, in place of the person who was silent longest. Nobody on the first page moves for speaking.
- Tap a tile to make that person large, with the others in a strip along the edge; tap the large picture to go back. A shared screen goes large by itself.
- Each tile shows the name and a mark when the person is muted; the speaker has a green border.

## 1.37.0 (2026-12-22)
- Support is open: Help now has a Contact support button. It starts a chat with the official CapeTown account, end-to-end encrypted like every chat.
- The real account shows the mark Official CapeTown account in its profile and a tick next to its name in the chat. No other account speaks for CapeTown, whatever it is called.

## 1.36.1 (2026-12-22)
- The sign-in page of the official support account (the address ending in #service) now also opens on a device where somebody is already signed in. It comes up as one more account, and the open account stays as it is.

## 1.36.0 (2026-12-22)
- Video calls fill the whole screen. With one other person they are full screen and you are in a small window that you can move; tap it to swap the two. The name, the end-to-end mark, the timer and the call code lie over the picture, and so do the four buttons: speaker, camera, microphone, end. Tap the picture to hide them and to bring them back. More (devices, screen sharing, Add people) is the button with three dots at the top, and on a phone there is a button to switch between the front and back camera.
- A picture whose shape is far from the screen's is shown whole instead of being cut. A weak connection is said in a line under the timer.
- Forward: the message menu has Forward, with a list of chats to pick from. With a mouse you can also drag a message onto a chat in the list: photos, files and stickers by themselves, text messages by the small grip beside them. Nothing is sent for four seconds, with Undo. A forwarded message says "Forwarded from" and the writer's name, never the chat it came from. View-once and disappearing messages can't be forwarded.

## 1.35.1 (2026-12-22)
- The head-on-desk smiley is drawn anew as a yellow warning sign with a black figure at a desk. Messages sent with the old one show the new drawing.

## 1.35.0 (2026-12-22)
- Saved Messages is now a chat in the chat list, always there, also before its first note. Its row is gone from the menu.
- A chat opens where you left it: at the first unread message when there are new ones, else at the place you had scrolled to, else at the newest message. This holds after switching chats and after a restart, and photos that load late no longer move the view.
- Notifications: every account on a device now registers for notifications by itself. Before, a second account (or a device linked again) said "Enabled" but received none.
- Notifications: a second message while the first notice was still in the list now sounds and pops up again instead of replacing it silently.
- Settings, Notifications and Sounds: a Send test notification button that renews the registration, asks the server for one notification and says what happened (needs the server update).
- Server: a device no longer counts as online for a minute after the app is closed, so a message that comes right after closing is announced too (needs the server update).

## 1.34.0 (2026-12-22)
- The home page can be opened when you are signed in: Settings, About CapeTown, or the site's address followed by #about. It has a Back to chats button instead of the sign-in. Opening the site as usual still goes straight to your chats.
- The home page now lists what arrived since: pinned, scheduled and disappearing messages, scheduled calls, channels.

## 1.33.0 (2026-12-22)
- Support: Help gets a Contact support button that opens a chat with the official CapeTown account. The chat is end-to-end encrypted like any other. The button appears once the account has been set up.
- The real account carries the mark Official CapeTown account. The mark is tied to the account itself and its security key, not to a name, so nobody can earn it by calling themselves CapeTown.
- Usernames that would pass for the service (capetown, support, admin and similar, also with look-alike characters) can no longer be taken.
- Needs the server update.

## 1.32.1 (2026-12-22)
- Menu: tapping your name or photo at the top no longer folds the list of your other accounts away. Only the small arrow does, and when the list is folded a line still says that the other account is there.

## 1.32.0 (2026-12-22)
- Services: with a public profile and a @username you can list what you offer and what you need (up to eight short lines each) and mark yourself Open to work, in My Profile.
- Browse People searches these lists too and can show only people who offer something, who look for something, or who are open to work. A person's profile card shows their lists.
- This part is public by your choice and not encrypted: everyone on CapeTown can see it and the server can read it. It is off until you fill it in, and erased when you make your profile private, remove your @username or delete your account. A listing can be reported like a profile.
- No payments, ratings or job feed: people simply write to each other.
- Needs the server update; until then Services does not show.

## 1.31.0 (2026-12-22)
- Help: step-by-step instructions for putting CapeTown on your Home Screen or desktop, for iPhone and iPad, Android, Windows and Mac. It opens on the steps for the device you are holding.
- Find it in Settings, and on the home page for people who have no account yet. The address gatecape.com/help/ opens it directly, so you can send the link to someone.
- Where the browser can install the app itself (Chrome and Edge), Help shows an Install CapeTown button that does it in one step.
- It also says how notifications are turned on after installing (on iPhone they work only from the Home Screen icon, per account) and how to remove the app.

## 1.30.0 (2026-12-22)
- Report: you can report a person from their profile, from a message request, or from one of their messages. You choose a reason, can add a note, and can tick up to five of their messages to send along. CapeTown cannot read chats, so the moderators see only what you send, and the dialog says so. They are not told who reported.
- Roles: user, moderator, admin. An admin is made only by a command on the server, never in the app. The admin invites moderators by @username; the invited person accepts in Settings, Moderation. A role counts only while the account has a passkey, and every moderation action asks for it.
- Moderators see reports with the reported account's public details, and can dismiss them, remove a profile from Browse, or suspend the account for 1, 7 or 30 days or until lifted. Reports about staff go to the admin only. The admin also sees suspended accounts with their appeals, the team, totals, and a log of every staff action.
- A suspended account cannot send, receive or call; it is told until when and why, can write to the admin once, and can still delete itself. Nothing on its devices is erased, and messages sent to it wait.
- Nobody, the admin included, gets any way to read chats, calls or Stories, or to see emails or contact lists.
- Needs the server update; until then Report and Moderation do not show.

## 1.29.0 (2026-12-22)
- Disappearing messages: a timer per chat. Open the person's profile or the group's page and set Disappearing Messages to 1 hour, 1 day, 7 days or 30 days. Anyone in the chat can change it (in a channel, the owner and admins); the chat says who did.
- Messages sent while the timer is on are deleted from every device in the chat that long after they were sent, files included. The time travels inside the encrypted message; the server is not involved and learns nothing. A device that is switched off deletes them when the app is next opened, and a message that arrives after its time is never shown.
- Such a message has a small clock next to its time. It cannot be saved to Saved Messages or pinned, and it is not copied to a newly added device once its time is up.
- What it does not do: it cannot stop someone from copying, photographing or taking a screenshot of a message before it goes, and a modified app could ignore the timer. Messages sent before the timer was turned on stay. Anyone in the chat can turn the timer off or make it longer, and everyone sees that in the chat; messages already sent keep the time they were sent with.

## 1.28.0 (2026-12-22)
- Scheduled messages: hold the Send button (right-click on a computer) and choose Schedule message. Pick the date and time. The chat shows how many messages are waiting; tap that line to see them, change the text or time, send one now or delete it.
- The message waits on your device, in the encrypted store. Nobody sees it before, the server included, which gets only the moment to wake your device. It is encrypted for the chat when it goes out, like every message.
- It is your device that sends it, so CapeTown has to be open on that device at the time. If it is closed, you get a reminder to open it, and the message goes out when you do, if that is within 30 minutes. Later than that it stays in the list marked as not sent, with Send Now, so a morning greeting does not arrive at night.
- Text messages only for now.
- Channels: a safeguard so that an outdated list of admins passed around again cannot make every device answer at once.

## 1.27.0 (2026-12-22)
- A home page for visitors (today gatecape.com) now tells people who have no account yet what CapeTown is, what it can do and how it protects them. The sign-in is right on the page. If you are already signed in, or use the installed app, nothing changes.

## 1.26.0 (2026-12-22)
- Pinned messages: Pin in a message's menu puts it in a bar on top of the chat, for everyone in the chat. Tap the bar to jump to the message; with several pins each tap moves on to the one before. Unpin with the cross on the bar or from the menu.
- Works in chats with one person, in groups and in Saved Messages. In a channel only the owner and admins pin. The pin travels end-to-end encrypted like a message.

## 1.25.0 (2026-12-22)
- Channels: New Channel in the menu makes an invite-only, end-to-end encrypted channel. Only the owner and the admins the owner appoints can post, rename it and invite people. Subscribers read and react.
- The rule is enforced on every device: a post from anyone else is dropped where it arrives. The channel's id is made from its owner, so nobody, the server included, can present someone else as the owner. The list of admins counts only when a device of the owner signed it, whoever passes it on, and an old list cannot be brought back.
- Subscribers see how many subscribers there are, not who they are. They send the others no read marks, typing notice, photo or online status. Reactions show as numbers. The server answers a subscriber with a number, not names, and a channel does not make its subscribers each other's contacts. (For the encryption each device still holds the list of member devices; the app does not show it, a modified app could read the ids.)
- Measured size: up to 1000 devices, about 500 people with two devices each. At that size a new subscriber costs the admin about half a second and every device an update of about 80 KB; a post stays under a kilobyte.
- Channels have no calls. An ordinary group cannot be turned into a channel. Needs the server update.
- Group info shows the members again, with remove and rename.

## 1.24.0 (2026-12-22)
- Scheduled calls: hold the call button (right-click on a computer) and choose Schedule call. Pick the date, time, voice or video and an optional topic. Works in chats with one person and in groups.
- The chat gets a card with the time shown in each reader's own time zone, Going and Can't, and Add to Calendar. The calendar file is made on your device and contains no link, so passing it on lets nobody into the call.
- The author can change or cancel it. A new time asks everyone again.
- Join appears on the card 5 minutes before the time. Reminders come 10 minutes before and at the start, as a notice and one soft chime. It never rings like a call.
- Upcoming calls are at the top of Calls.
- The time and topic travel only inside the encrypted chat. For reminders while the app is closed, your device asks the server to wake it at those moments. The server gets the moments only, no chat, topic or people, and deletes each one once sent. This part needs a server update.

## 1.23.1 (2026-12-22)
- The background belongs to a chat. Choose it from the chat: right-click or hold the chat in the list, or open the person's profile or the group's page, then Chat Background. The entry in Settings is gone. A background that was already set for all chats stays until you change it.
- iPhone: CapeTown no longer touches the sound at all while nothing of ours plays, so music from another app is not stopped by a tap in the app. An incoming call still shows at once; its ring starts aloud with the first touch.
- iPhone: the list of microphones and cameras in Settings is read only after you tap Choose devices.

## 1.23.0 (2026-12-22)
- Share to CapeTown: the installed app appears in the system share menu on Android, Windows and ChromeOS. Share a link, text, photo or file from another app, pick the chat (with search), check the usual preview and press Send.
- What you share is taken on the device. It is not sent anywhere and not put in the address until you press Send, and then it goes end-to-end encrypted like every message.
- Not on iPhone and iPad: there the system doesn't let web apps into the share menu.

## 1.22.0 (2026-12-22)
- Night Mode switch: turn it off for a full light theme. Dark stays the default. The switch is in the menu and in Settings.
- Chat backgrounds: Settings, Chat Background. Pick one of CapeTown's own colours, gradients and patterns (each has a light and a dark version), or your own photo with dimming and blur. A single chat can have its own: right-click the chat (or hold it) and choose Background.
- Only you see your background. Your own photo stays on this device in the encrypted store and is not uploaded.
- The menu has its new layout: your photo, name and status with the accounts arrow, My Profile, New Group, Contacts, Calls, Saved Messages, Settings, Night Mode. Browse People is in Contacts, a new chat starts with the pencil.

## 1.21.0 (2026-12-22)
- About and status in My Profile: a short line about you and one emoji next to your name. They go to the people who may see your photo, end-to-end encrypted.
- Animated emoji: a message of one to three emoji plays their animation. Tap to play again. Switch in Settings.
- CapeTown's own animated smiley, head on the desk, at the top of the emoji panel.
- iPhone: opening CapeTown no longer stops music from other apps. Only a call, a recording, a ringing call or a voice or video message you play takes the sound, and gives it back afterwards.
- iPhone: a long press on a message no longer selects the menu's text, and lifting the finger doesn't press a menu item by accident.
- View once for text moved to the Send button: hold it (right-click on a computer) and choose Send as view once. For photos the switch is on the preview, as before.

## 1.20.0 (2026-12-22)
- App Lock (Settings, Privacy and Security): a passcode in front of the app on this device, locking again after a time you choose. Optional unlock with fingerprint or face. Calls still ring while locked, and notifications name nobody.
- Forgot the passcode? With a passkey on your account you remove it and keep everything. Without one, the way back in is to erase CapeTown on that device and sign in again.

## 1.19.1 (2026-12-22)
- Phone: the message field is wide again. Emoji sits inside the field, view once moved into the paperclip menu, and one round button does voice and video (tap to switch, hold to record).

## 1.19.0 (2026-12-22)
- Any approved device can approve a new one. There is no special first device any more, and nothing changes for your contacts. Devices shows which device approved which.
- Several accounts stay up to date while the app is open: live unread counts for the other accounts, a dot on the menu button, and calls for another account ring and say which account they are for. Answer switches to it.

## 1.18.0 (2026-12-22)
- Call types: hold or right-click the call button to choose Urgent, Normal or Quiet. Each rings differently, and the type is shown on the incoming call and in Calls.
- Urgent works between contacts, up to 3 times an hour per person. You can turn it off in Privacy and Security.

## 1.17.0 (2026-12-22)
- Calls show a 4-character verification code under "End-to-end encrypted". Read it to each other: if it is the same on both sides, nobody is listening in between.

## 1.16.1 (2026-12-21)
- The message menu always fits on screen, also under a tall photo and on small windows.
- The buttons next to the message field are one size and on one line.

## 1.16.0 (2026-12-21)
- Several accounts: Add Account in the menu, up to three. Each account has its own keys, history and settings, stored separately. Switch from the menu; signing one out leaves the others alone. The app icon shows the unread total.
- One account is connected at a time: the others receive their messages when you switch to them.

## 1.15.0 (2026-12-21)
- Calmer without a connection: the app opens with your chats and history, shows one "Waiting for network…" line instead of errors, and never signs you out because a request failed.
- Messages written offline are kept (also if you close the app), show a clock, and are sent once and in order when the connection returns. Photos, files and calls still need a connection.

## 1.14.0 (2026-12-21)
- Passkeys (Settings, Privacy and Security): add Face ID, Touch ID, Windows Hello or a security key. With a passkey on the account, signing in needs Google and the passkey, and a passkey can also sign in on its own. You get 8 one-time recovery codes. Deleting the account, resetting keys and removing a passkey ask for the passkey again. Needs the updated server.
- A device that is signed out or removed during a call now leaves the call.
- Files in Saved Messages are no longer removed from the server after 30 days (up to 1 GB per account). Saving a file from another chat makes your own copy. Needs the updated server.

## 1.13.0 (2026-12-21)
- Photos, voice messages and files you open are kept on your device, encrypted, so they still open after the server removes them (30 days after sending). Settings, Storage shows the space used and can clear it. View-once messages, stories and deleted messages are never kept.
- A file that is gone and has no local copy says "No longer available" instead of an error.

## 1.12.1 (2026-12-21)
- A round button at the bottom right of a chat jumps to the newest message. It appears when you scroll up and counts the messages that arrived meanwhile; the chat no longer jumps down while you read older messages.

## 1.12.0 (2026-12-21)
- Saved Messages: a private chat with yourself, opened from the menu, for notes, photos, files and voice messages. It syncs across your devices, end-to-end encrypted, and is included in search.
- Save in the message menu copies a message there with a link back to the original. View-once messages can't be saved.

## 1.11.0 (2026-12-21)
- The paperclip opens a menu: Photo or Video, File, Location, Contact.
- Location: sends where you are once, after you confirm. The card shows coordinates and "Open in Maps"; no map picture is loaded, so no map service learns the place unless you open it.
- Contact: sends a card with a contact's name and @username (never the email), with Message and Add to Contacts.

## 1.10.1 (2026-12-21)
- Your Google account picture is copied once into your encrypted CapeTown photo, so other people's apps no longer load it from Google's servers.

## 1.10.0 (2026-12-21)
- Archive a chat: swipe it to the left on a phone, or right-click it on a computer. Archived chats sit under an "Archived" row at the top, stay there and stay quiet when new messages arrive, and sync to your other devices.
- Block from the same swipe or right-click, with a confirmation.
- The app's icon shows the number of unread messages (taskbar on Windows, home screen on iPhone for the installed app with notifications allowed). Archived chats are not counted. The number is kept on the device.

## 1.9.0 (2026-12-21)
- Edit your own messages and captions from the message menu; others see "edited".
- Delete a message for yourself or, for your own messages, for everyone. Deleting for everyone also removes the encrypted file from the server. Each device accepts an edit or deletion only from the message's author.
- Search: the Search field finds messages in all chats and jumps to them; the magnifier in a chat searches inside it. Search runs on your device only.
- Fixed a loop that made the app send requests non-stop while Settings was open over a chat (shaking screen, "can't reach the server", missing photos).
- A photo that fails to load shows the letter circle. Thin scrollbars; Settings labels stay readable in a narrow column.

## 1.8.1 (2026-12-21)
- On a computer, drag the border between the chat list and the chat to resize it (double-click resets). Long names end with … instead of being cut.
- Fixed the Send button being covered while recording a voice or video message on a computer.

## 1.8.0 (2026-12-21)
- Voice messages: a microphone button replaces Send while the field is empty. Hold to record on a phone (slide left to cancel), click on a computer. The bubble has a waveform, length and 1×, 1.5×, 2× speed.
- Round video messages: tap the button to switch to video, up to 60 seconds; they play muted in a circle until tapped.

## 1.7.0 (2026-12-21)
- Online status: "online", "last seen at …" and "typing…" under the name in chats, Contacts and profiles; groups show how many members are online.
- Privacy and Security has "Last seen and online": Everybody, My Contacts or Nobody. Blocked people never see it.

## 1.6.1 (2026-12-21)
- Easier groups: New Group is on the pencil button, and members are picked from your contacts with search and checkboxes, also when adding people to an existing group.

## 1.6.0 (2026-12-21)
- Invite people from Browse People: a personal link to share by email or in any other app. It opens your profile after they sign in.

## 1.5.0 (2026-12-21)
- New emoji picker with the full emoji set: large tiles, search, recently used and category tabs.
- The same glossy colour emoji on Windows, Linux and Android (Noto Color Emoji); iPhone and Mac keep their own.

## 1.4.0 (2026-12-21)
- View-once messages, photos and files: the recipient can open them one time, then they are erased on their devices and the file is deleted from the server. The sender sees when it was opened.

## 1.3.0 (2026-12-21)
- Reactions: long-press a message (or right-click on a computer) for a reaction bar, more emoji, Reply and Copy.
- Emoji picker in the message field; messages of only 1 to 3 emoji are shown large.
- Send photos and files by dragging them into a chat or pasting with Ctrl+V, several at once, with a preview and caption.

## 1.2.0 (2026-12-21)
- Delete My Account in Settings: removes your account, devices and uploaded files from the server and signs out everywhere.

## 1.1.2 (2026-12-21)
- Other people's emails are never shown. Finding someone by their exact email still works.
- Clearer message when the server can't be reached, and it clears itself once the connection is back.

## 1.1.1 (2026-12-21)
- A call closes by itself when everyone else has hung up (group calls after a few seconds).

## 1.1.0 (2026-12-21)
- Stories: share a photo or video with your contacts for 24 hours, end-to-end encrypted.
- See who viewed your story, delete it early, and reply to a contact's story in your chat.
- Hide your stories from selected people in Privacy and Security.

## 1.0.0 (2026-12-21)
- End-to-end encrypted chats for two people and groups (MLS), with photos, videos, files, reactions and read ticks.
- Encrypted voice and video calls, including group calls and adding people to a running call.
- Several devices per account: approve a new device from an old one, and chats and contacts move over.
- Profiles: photo, @username, public or private, chosen at first sign-in.
- Browse public profiles, Contacts, Recent Calls and Blocked Users.
- Privacy settings: who can call you, see your photo and add you to groups; message requests for private profiles.
- New dark design for phones and desktop; installed apps update themselves.
