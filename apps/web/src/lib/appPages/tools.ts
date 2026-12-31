// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { AppWords } from './index';

/** Rows and answers that many tools share. */
const VAULT: [string, string] = ['Passwords and keys', 'In your Vault, encrypted on your device'];
const SYNCED: [string, string] = ['On your devices', 'The same on all of them, sent between them encrypted'];
const DRAFT: [string, string] = ['Kept', 'A draft in this browser, until you save it'];
const HERE: [string, string] = ['Where it works', 'On your device. The file goes to no server unless you save it on your Disk, and then encrypted'];
const MARK: [string, string] = ['Abuse', 'Limits per account, and for 14 days a sealed mark of which account connected where'];
const FREE = { q: 'Do I have to install anything?', a: 'No. Press Try, and it opens on this page. A free account keeps your work and brings it to your other devices.' };
const TRY = { q: 'What can I do right here?', a: 'Look around: Try opens the tool on this page. It asks you to sign in where it has to keep something or reach a server for you. The account is free.' };

/** What the page of each tool says beyond its card, its `how` and, for a tool made for an account, its points (lib/toolsSite.ts). */
export const TOOL_PAGES_MORE: Record<string, AppWords> = {
  calendar: {
    about: [
      { title: 'It knows the calls you agreed on', text: 'Agree on a call in a chat, and it stands in the calendar of everybody there, in the time zone of each. When it is time, a Join button takes you in. If somebody moves the call, it moves for all.' },
      { title: 'Your own days beside it', text: 'Appointments, birthdays and meetings elsewhere go into the same month. They are yours alone: nobody in a chat sees them.' },
      { title: 'Friends with other calendars', text: 'It reads and writes calendar files, follows calendars that others publish, and can read an account at a calendar server.' },
    ],
    steps: ['Open the Calendar and look at the month, the week, the day or the list.', 'Press New and choose a call or an event.', 'For a call pick the chat; for an event set a reminder, a repeat or a place.'],
    spec: [['Views', 'Month, week, day and list'], ['Files', 'iCalendar (.ics), opened and saved, up to 5 MB'], ['Calendar servers', 'CalDAV, for reading. For 14 days a sealed mark is kept of which account connected where, to answer complaints about abuse'], ['Followed calendars', 'Up to 20 by their address'], ['Events', 'Up to 3,000 of your own'], SYNCED],
    faq: [{ q: 'Can I bring my Google, Outlook or Apple calendar?', a: 'Yes. Save it there as an .ics file and open that file here, or follow the calendar by its published address.' }, { q: 'Who sees my events?', a: 'Only you. A call is seen by the people of its chat, an event by nobody else.' }, TRY],
  },
  contacts: {
    about: [
      { title: 'Your people, in your own book', text: 'Phones, mail and postal addresses, companies, birthdays and notes, with a photo if you like. The book is kept apart from the people you chat with, and nobody is looked up or invited because they are in it.' },
      { title: 'In and out with ordinary files', text: 'Bring the address book of a phone, of Google, Apple or Outlook as a file. You see what it holds before anything is saved, and people who are in it twice are found. The way out is just as open.' },
    ],
    steps: ['Press the plus to add a person, or open a .vcf or .csv file.', 'Look through what the file holds, and save it.', 'Open a card to call up its details or to show it as a QR code.'],
    spec: [['Files', 'vCard (.vcf) and CSV, opened and saved, up to 40 MB'], ['Cards', 'Up to 5,000'], ['Sharing', 'A card as a QR code or a file'], ['Works with', 'The Calendar, which shows the birthdays'], SYNCED],
    faq: [{ q: 'Does GateCape read the address book of my phone?', a: 'No. It holds only what you type in or open as a file.' }, { q: 'Are my contacts told that they are in it?', a: 'No. Nobody is written to, and whether somebody uses GateCape is not checked.' }, TRY],
  },
  tasks: {
    about: [
      { title: 'From a thought to a tick', text: 'Write what has to be done in one line and press Enter. Whatever else a task needs, a day, a reminder, steps or a note, can come later.' },
      { title: 'What matters today', text: 'My Day collects what you want to do today, Planned puts everything with a due day in order, and Important holds the starred tasks. Your own lists stand next to them.' },
      { title: 'Work for others too', text: 'A task can go into a chat as a card. Everybody there can tick it, and whoever it is meant for finds it under Assigned to me.' },
    ],
    steps: ['Write a task in the line on top and press Enter.', 'Give it a due day, a reminder or a repeat with the signs under the line.', 'Open it for steps and a note, and tick it when it is done.'],
    spec: [['Tasks', 'Up to 5,000 in up to 100 lists'], ['Steps', 'Up to 40 for a task'], ['Repeats', 'Every day, on workdays, every week, month or year'], ['Views', 'A list with details, or a grid with columns'], ['Works with', 'Calendar, Mail and chats'], SYNCED],
    faq: [{ q: 'What happens to a repeated task when I tick it?', a: 'It comes back with its next day.' }, { q: 'Do reminders come when the app is closed?', a: 'Yes, when notifications are allowed on the device. Our server learns only when to wake it, not what the task is.' }, TRY],
  },
  mail: {
    about: [
      { title: 'Your mailboxes stay where they are', text: 'Mail is a program for the addresses you already have. It speaks with the server of your provider and shows the folders, the letters and the files in them. You do not get a new address, and nothing moves.' },
      { title: 'Encrypted from your device to your provider', text: 'The connection to the mail server is encrypted on your device. GateCape passes it on and can read neither your password nor a letter.' },
      { title: 'Careful with letters', text: 'Pictures from other sites are loaded only when you ask, programs in a letter do not run, and a link shows its true address before it opens.' },
    ],
    steps: ['Enter the address of your mailbox and its password. Some providers want an app password, which you make in their settings.', 'For well-known providers the servers are filled in; for others enter them.', 'Read, answer, forward and search.'],
    spec: [['Speaks', 'IMAP and POP3 for reading, SMTP for sending'], ['Mailboxes', 'Several side by side'], ['Does not work yet', 'Outlook.com and Microsoft 365'], VAULT, MARK],
    faq: [{ q: 'Does it work with Gmail?', a: 'Yes, with an app password that you make in the settings of your Google account.' }, { q: 'Can GateCape read my mail?', a: 'No. Letters and passwords are encrypted between your device and your mail server; our server passes on bytes it cannot read.' }, TRY],
  },
  weather: {
    about: [
      { title: 'All you want to know, on one page', text: 'What it is like outside now and how it feels, the next hours with temperature, rain and wind, and the days ahead with their highest and lowest temperature. Press a day to see its hours.' },
      { title: 'Nobody asks who you are', text: 'There are no ads. The names of 110,000 towns are searched on your device, so what you type goes nowhere. Our server asks the weather service, which sees our server and not you.' },
    ],
    points: ['Now, hour by hour, and the days ahead.', 'Temperature, how it feels, rain, wind and the strength of the sun.', 'Up to twelve towns, each with its own local time.', 'Degrees Celsius or Fahrenheit, and the wind in the unit you know.', 'Forecasts of MET Norway, the Norwegian weather service, for towns all over the world.'],
    steps: ['Type the name of a town and pick it from the list.', 'Look at the hours, and push them aside to see more.', 'Press a day for its hours, or add another town.'],
    spec: [['Source', 'MET Norway (CC BY 4.0), towns from GeoNames'], ['Towns', '110,000 to choose from, up to 12 in your list'], ['Units', '°C or °F, several units for the wind'], ['Kept', 'The list of your towns, in this browser']],
    faq: [{ q: 'Does it use my location?', a: 'No. You choose a town by its name.' }, { q: 'What does the server learn?', a: 'Which town a forecast is wanted for, and not who asks. Like any web server, it sees your network address.' }, { q: 'My town is not found. What now?', a: 'Try its English name, or a larger town nearby.' }],
  },
  astro: {
    about: [
      { title: 'The sky as you see it looking up', text: 'A round map with the horizon as its rim. It shows the Sun, the Moon in its phase, the planets, the stars with the lines of their constellations and the satellites on their way. Slide through 24 hours, and the sky turns.' },
      { title: 'When to go outside', text: 'The list says when it gets dark, when the Sun, the Moon and each planet rise and set, and when the space stations or the Hubble telescope cross a dark sky over your town. The next phases of the Moon and the eclipses are there too.' },
      { title: 'Worked out on your device', text: 'Your town is told to nobody. Only the orbits of the satellites are fetched, the same for everybody.' },
    ],
    points: ['The whole sky over your town, now or at another hour.', 'Tap a star, a planet or a satellite to learn what it is.', 'Rising and setting of the Sun, the Moon and the planets.', 'Passes of the ISS, Tiangong and Hubble that can be seen.', 'Phases of the Moon, and eclipses of the Sun and the Moon to come.', 'Come closer to see the stars that lie close together.'],
    steps: ['Pick your town.', 'Move the slider through the night, or go a day back or on.', 'Tap what you want to know more about.'],
    spec: [['Shows', 'Sun, Moon, planets, stars, constellations and up to 400 satellites'], ['Time', 'Any hour of the next 24, and day by day back and forth'], ['Sources', 'Orbits from CelesTrak, towns from GeoNames (CC BY 4.0)'], ['Kept', 'Your town, in this browser']],
    faq: [{ q: 'Can I see the space station tonight?', a: 'Pick your town and look at the passes: they name the time when the station crosses a dark sky.' }, { q: 'Does it need the camera or my location?', a: 'No. It asks only for a town, and tells it to nobody.' }, { q: 'Which planets can be seen with the eye?', a: 'Mercury, Venus, Mars, Jupiter and Saturn.' }],
  },
  cars: {
    about: [
      { title: 'A library of cars', text: 'Some 10,600 models of 670 makes, from the first motor cars to this year\u2019s. Find one by its name, or open a make and look through its cars with their years.' },
      { title: 'What was that car?', text: 'Take or choose a photo, and Cars names the most likely models. It is a guess: in our tests the right model was among the five in about seven photos of ten. The photo is looked at on your device and is not kept. This part needs a free account.' },
    ],
    steps: ['Type a make or a model, or pick a make.', 'Open a car to see its years, body, drive, sizes and weight.', 'Follow the car that came before it or after it.'],
    spec: [['Library', '10,600 models of 670 makes, looked through on your device'], ['Tells', 'Years, body and class, what it runs on, length, width, height, weight, the models before and after'], ['Naming a photo', 'Five guesses, after one download of 49 MB. With a free account'], ['Sources', 'Wikidata and Wikipedia. The facts can have gaps and mistakes'], ['My cars', 'With an account, the same on all your devices']],
    faq: [{ q: 'Is my photo sent anywhere?', a: 'No. It is looked at on your device and not kept.' }, { q: 'Why does it name several models?', a: 'Many cars look alike. Compare the guesses with the pictures you know, and take them as a hint.' }, TRY],
  },
  food: {
    about: [
      { title: 'Write it as you would say it', text: 'Two eggs, toast with butter, a coffee: one line is enough. Food knows more than 5,000 foods and drinks in English, German, Russian and Ukrainian, and every entry can be corrected.' },
      { title: 'The day at a glance', text: 'Energy, protein, fat, sugar, salt, water and caffeine add up as you write and stand against your own needs, which are reckoned from weight, height, age and how much you move.' },
      { title: 'An honest word about alcohol', text: 'After a drink it shows a rough estimate of the alcohol in your blood and the limit of your country. It measures nothing and never says that you may drive. Do not drive after drinking.' },
    ],
    steps: ['Type a meal or a drink, with the amount if you know it.', 'Look at what was understood, and change a food or an amount.', 'Enter your weight, height and age to see the day against your needs.'],
    spec: [['Foods and drinks', 'More than 5,000, looked through on your device'], ['Understands', 'English, German, Russian and Ukrainian words'], ['Counts', 'Energy, protein, fat, sugar, salt, water, caffeine, alcohol'], ['Driving limits', '68 countries'], ['Is not', 'A medical device or a measurement'], SYNCED],
    faq: [{ q: 'Who sees what I eat?', a: 'Nobody but you. The table is searched on your device, and the diary goes between your devices encrypted.' }, { q: 'May I drive when the estimate is under the limit?', a: 'No. It is a guess from averages. Do not drive after drinking, whatever it shows.' }, TRY],
  },
  sheet: {
    about: [
      { title: 'For the tables of every day', text: 'A budget, a list of guests, the hours of a week: type into the cells, let formulas add things up, colour what matters. It is a simple spreadsheet that starts at once and works on a phone too.' },
      { title: 'Formulas as you know them', text: 'A formula begins with the sign = and takes cells and areas, such as =SUM(A1:A5). While you write one, a click on a cell puts it in. When a number changes, everything that depends on it follows.' },
      { title: 'Open to other programs', text: 'It opens CSV files, which nearly every program can write, and saves them again.' },
    ],
    points: ['More than thirty functions for sums, averages, counting, rounding, text and dates, with IF, SUMIF and COUNTIF.', 'Select cells and read their sum and average at once.', 'Colours for cells, money, per cent and dates.', 'Undo and redo for every step.', 'Opens CSV files and saves them.', 'On a phone, a line above the table for typing.'],
    steps: ['Press a cell and type a word, a number or a day.', 'Begin with = for a formula, for example =SUM(A1:A5).', 'Press Save to keep the table in GateCape or as a CSV file.'],
    spec: [['Size', 'Up to 52 columns and 2,000 rows'], ['Files', 'CSV, opened and saved'], ['Functions', 'SUM, AVERAGE, MIN, MAX, MEDIAN, COUNT, COUNTA, COUNTIF, SUMIF, IF, IFERROR, ROUND, AND, OR, NOT, LEN, LEFT, RIGHT, TODAY, DATE and more'], DRAFT, ['With an account', 'Up to 300 tables, the same on all your devices']],
    faq: [{ q: 'Can I open an Excel file?', a: 'Not directly. Save it as CSV in Excel, and that file opens here.' }, { q: 'Where does my table go?', a: 'Nowhere. It is a draft in this browser until you press Save.' }, FREE],
  },
  math: {
    about: [
      { title: 'Exact, not just close', text: 'Fractions, roots, pi and e stay what they are. A decimal number comes when you ask for it.' },
      { title: 'It shows equations their answers', text: 'Type an equation as you would write it, and it is solved by formulas, with all its answers. Where no formula exists, an answer is looked for by trying numbers, and it says so.' },
      { title: 'Functions you can see', text: 'plot draws one or several functions. Drag the picture, come closer, and point at a curve to read a place on it.' },
    ],
    steps: ['Type a line such as x^2 - 5x + 6 = 0 and press Enter.', 'Try diff, int, limit, expand, factor or plot on an expression.', 'Press the question mark for everything there is, with examples.'],
    spec: [['Works on', 'Equations and systems, derivatives, integrals, limits, series, sums, matrices, graphs'], ['Worksheets', 'Up to 40, each up to 300 lines'], ['Where it works', 'On your device. Nothing you type goes to a server'], SYNCED],
    faq: [{ q: 'Does it solve equations with several unknowns?', a: 'Yes, several equations for several unknowns together.' }, { q: 'Can I use it for homework?', a: 'Yes. It gives the answer and does not write out every step, so it is good for checking your own work.' }, TRY],
  },
  docs: {
    about: [
      { title: 'A page, and what you want to write', text: 'Letters, reports, notes: write on the page, with the buttons for headings, lists, pictures and tables above it. It starts at once.' },
      { title: 'Files from Word, OpenOffice and LibreOffice', text: 'It opens .docx and .odt files and plain text, and saves them again. The file is read in your browser. Headers and footers, footnotes, comments and text boxes are left out, and you are told when a file had them.' },
    ],
    points: ['Headings, lists, tables, pictures and links.', 'Bold, italic, colours, a marker, sizes and alignment.', 'Opens Word (.docx) and OpenDocument (.odt) files and plain text.', 'Saves as Word or OpenDocument, and prints.', 'Counts the words.'],
    steps: ['Press New document, or open a file.', 'Write, and give the text its look with the buttons above the page.', 'Press Save to keep it in GateCape or as a file.'],
    spec: [['Opens', '.docx, .odt and plain text, up to 30 MB'], ['Saves', '.docx and .odt, and prints'], ['Left out of opened files', 'Headers and footers, footnotes, comments and text boxes'], HERE, DRAFT, ['With an account', 'Up to 300 documents']],
    faq: [{ q: 'Can I open a Word file without Word?', a: 'Yes. Open the .docx file here, change it, and save it as .docx again.' }, { q: 'Is my document uploaded to be opened?', a: 'No. It is read in your browser.' }, { q: 'Can two people write in one document at the same time?', a: 'No, a document is written by one person at a time.' }, FREE],
  },
  slides: {
    about: [
      { title: 'From an idea to a talk', text: 'Pick a theme, write your points, put in a picture. A new slide comes with places for a title, text or a picture, and what you leave empty is not shown.' },
      { title: 'Shown from the browser', text: 'Present fills the screen with your slides. Go on with a press, a swipe, the arrows or a presenter in your hand, on a computer, a tablet or a phone. Your notes for each slide are not shown.' },
      { title: 'Files other programs open', text: 'It opens presentation files (.pptx) and saves them again, and makes a PDF of all slides. The file is read in your browser. You are told what of it could not be kept, such as animations and charts.' },
    ],
    points: ['Eight themes and eight layouts, and a background colour for each slide.', 'Text with lists, sizes, colours and links; pictures; sixteen shapes, lines and arrows.', 'Things catch on the middle and the edges of the slide and of each other.', 'Copy, reorder or leave out slides, with undo for every step.', 'Opens and saves .pptx, and makes a PDF.', 'Notes for the one who speaks: in the .pptx file you save, not in the PDF.'],
    steps: ['Press New presentation, or open a file.', 'Write in the places of the slide, and add slides, pictures and shapes.', 'Press Present, or save it in GateCape, as a .pptx file or as a PDF.'],
    spec: [['Opens', '.pptx, up to 60 MB'], ['Saves', '.pptx, and PDF through the print window'], ['Left out of opened files', 'Animations, sound, video, charts and diagrams. Tables become separate boxes'], ['Slides', 'Wide (16:9) or classic (4:3), up to 300 in a presentation'], HERE, DRAFT, ['With an account', 'Up to 300 presentations, the same on all your devices up to about 2.5 MB each']],
    faq: [{ q: 'Does a file look exactly as in the program it was made with?', a: 'Close, but not always. Letters become one of three kinds, so a line can break in another place, and effects such as shadows are left out.' }, { q: 'Is my presentation uploaded to be opened or shown?', a: 'No. It is read and shown in your browser.' }, { q: 'Can two people work on one presentation at the same time?', a: 'No, a presentation is written by one person at a time.' }, FREE],
  },
  multiai: {
    about: [
      { title: 'More than one opinion', text: 'Ask once and hear several AIs. They read each other too: one adds what another missed, or says why it disagrees. That often shows where an answer is weak.' },
      { title: 'Each with a part to play', text: 'Give every AI a name, a model and a role: one to argue, one to check, one to explain. The chat has a character as well, such as a debate or a search for ideas.' },
      { title: 'With your own keys', text: 'You bring the key of at least one company, and each company charges you by its own prices. What you ask goes from your device to the companies of the AIs in the chat.' },
    ],
    steps: ['Add a key of a company; it goes into your Vault.', 'Put up to six AIs into a chat and give each a role.', 'Ask. Everybody speaks once, or lets the talk go on until you press Stop.'],
    spec: [['AIs', 'Claude, ChatGPT, Gemini, DeepSeek, and services that speak the way of OpenAI'], ['In one chat', 'Up to 6 AIs'], ['Files', 'PDF, Word and text, up to 10'], ['Costs', 'GateCape is free. The companies charge your own keys'], ['Saves', 'A talk as Markdown or JSON'], ['Keys', 'In your Vault, encrypted on your device'], ['Abuse', 'For a service whose address you typed yourself: limits per account, and for 14 days a sealed mark of which account connected where'], SYNCED],
    faq: [{ q: 'Do I need a key for every AI?', a: 'One is enough to begin: several AIs can come from the same company, with different models and roles.' }, { q: 'Who can read my questions?', a: 'The companies whose AIs sit in the chat get them. GateCape\u2019s server cannot read them.' }, TRY],
  },
  code: {
    about: [
      { title: 'A quick look into a file', text: 'Open a script, a settings file or a page and see it in colours, with numbered lines. Change it, save it, done. Several files can be open side by side.' },
      { title: 'It works on a phone', text: 'A row above the keyboard has the brackets and signs that are hard to reach there, so a small repair does not have to wait for a computer.' },
      { title: 'An editor, nothing else', text: 'Files are not run here, and they go to no server unless you save them on your Disk, and then encrypted. In GateCape it also opens files from your Disk and from the servers of your SSH client.' },
    ],
    points: ['Colours for some thirty languages, chosen by the ending of the name.', 'Find and replace.', 'Several files side by side.', 'Indents with spaces or tabs, turns lines into comments, moves lines.', 'In Chrome and Edge on a computer, an opened file is written back into the same file when you are signed in.', 'A row of signs above the keyboard of a phone.'],
    steps: ['Open files from your device, or start a new one.', 'Give it a name with an ending such as .py or .html: that chooses the colours.', 'Press Save to keep it in GateCape or on your device.'],
    spec: [['Languages', 'JavaScript, TypeScript, HTML, CSS, JSON, Markdown, Python, Shell, YAML, TOML, SQL, XML, Rust, Go, C and C++, Java, Kotlin, C#, Swift, PHP, Ruby, Lua, Perl, PowerShell, Dockerfile and more'], ['Files', 'Text files up to 4 MB'], ['Keys', 'Ctrl+F finds, Ctrl+Z undoes, Ctrl+S saves, Ctrl+/ makes a comment'], HERE, DRAFT],
    faq: [{ q: 'Can I run my code here?', a: 'No. It is an editor and starts no programs.' }, { q: 'Does it work on an iPhone or iPad?', a: 'Yes, in the browser, with a row of brackets and signs above the keyboard.' }, FREE],
  },
  boomedit: {
    about: [
      { title: 'From an idea to a map you can walk through', text: 'Draw rooms and corridors from above, like on squared paper. Every floor has its own height, ceiling, light and look, so a plan becomes halls, pits, ledges and yards under the open sky.' },
      { title: 'Everything the game has', text: 'Doors, coloured keys, secret doors, gates with a switch, lifts, walls that open for an ambush, all monsters, weapons and treasures of Boom are there to be put into your map.' },
      { title: 'It checks what you drew', text: 'Is there a start and a way out? Does the red key lie behind the red door? The editor walks through the map, names what is wrong and shows the place. Then you press Play and try it yourself.' },
    ],
    points: ['Pen, rectangle, fill and a tool that builds stairs between two floors.', 'Monsters, items and decor, put down and moved with a finger or the mouse.', 'Play from the start or from any place of the map.', 'Every level of Boom can be opened, changed and used as a beginning.', '200 steps back and forward.', 'A map goes to a friend as a file, and with a free account straight into a chat.', 'Import brings in a map file from the device or from your Disk.', 'Maps from .wad files are turned into maps of Boom: rooms, heights, light, doors, keys, lifts and the way out.'],
    steps: ['Press New map, or choose a level of Boom to begin with.', 'Draw floors and walls, then put in doors, monsters and items.', 'Put the way out into a wall and the start on a floor.', 'Press Play and walk through your map.'],
    spec: [['Size of a map', 'From 5 by 5 to 64 by 64 cells'], ['Things in a map', 'Up to 400'], ['Files', 'Maps of Boom (.boommap); import of maps from .wad files'], ['Keys', 'B draws, R rectangle, F fills, S stairs, E rubs out, I takes from the map, Ctrl+Z undoes'], ['Age', 'For players from 16, as Boom itself'], HERE, DRAFT],
    faq: [{ q: 'Does a game in my own map count for the best results?', a: 'No. It is played for fun and counts for no best result.' }, { q: 'Does it work on a phone?', a: 'Yes. One finger draws, two fingers move the map and bring it closer.' }, { q: 'How does a friend play my map?', a: 'Send them the file. In BoomEditor they press Import, choose the file and press Play.' }, { q: 'How do I bring in a map somebody made?', a: 'Press Import in the list of maps and choose the file, or drop the file on the window. From an open map, Import is under More. The map comes in as a new one; nothing of yours is replaced.' }, { q: 'Can it open maps from .wad files?', a: 'Yes, the maps in the classic form of such files. Import asks which map of the file you want and turns it into a map of Boom on your device: rooms, heights, light, doors, keys, lifts and the way out are carried over. A map of Boom is made of cells, so slanted and thin walls become cells, and where stairs are too steep or a teleporter led on, a lift or a passage is put in so that the map can be played to its end. Monsters, weapons and pictures are always those of Boom; nothing but the map is read from the file.' }, FREE],
  },
  pdf: {
    about: [
      { title: 'Sign without printing', text: 'Open the PDF, write your signature with a finger, a pen or the mouse, and drag it to its line. The date and typed words go in the same way.' },
      { title: 'Put the pages in order', text: 'Turn a page that lies on its side, move or delete pages, and add those of another PDF.' },
      { title: 'It stays with you', text: 'The PDF is read, shown and written in your browser. What you save is a new file; the one you opened is not changed.' },
    ],
    steps: ['Open a PDF from your device.', 'Press Sign, Text, Date, Tick, Draw or Picture, and drag what you made to its place.', 'Press Save for a new PDF with everything on it. Saving asks you to sign in.'],
    spec: [['File', 'PDF up to 60 MB and 2,000 pages, also locked with a password you know'], ['Puts in', 'Signature, text, date, ticks and crosses, drawings, pictures'], ['Pages', 'Turn, move, delete, add from another PDF'], ['Signature', 'A drawn one. It is not a qualified electronic signature with a certificate'], HERE],
    faq: [{ q: 'Is my PDF uploaded?', a: 'No. It is worked on in your browser.' }, { q: 'Is a drawn signature valid?', a: 'For many everyday papers it is accepted, for some the law wants another form. Ask whoever gets the paper when in doubt.' }, { q: 'Can I save here?', a: 'You can open, read and fill in a PDF here. Saving the result needs a free account.' }],
  },
  ebook: {
    about: [
      { title: 'For the books you already have', text: 'Open a book from a file and read: with pages to turn or to scroll, in the size and kind of letters you like, on a white, sepia or dark page.' },
      { title: 'Stop here, go on there', text: 'With an account the shelf, the place where you stopped and your bookmarks are the same on all your devices. The book files themselves stay on the device where you opened them, encrypted.' },
    ],
    steps: ['Press Open a book and choose a file, or drop one on the shelf.', 'Turn the page with a tap at the side, a swipe or the arrow keys.', 'Press Aa for the letters and the colour of the page.'],
    spec: [['Opens', 'EPUB, FictionBook (.fb2, .fb2.zip), Kindle books without a lock (.mobi, .azw3), comics (.cbz), plain text'], ['Does not open', 'Books locked by a shop (DRM), and PDF files'], ['Size', 'Up to 80 MB for a book, 500 books on the shelf'], ['Pages', 'White, sepia or dark; pages or scrolling; two pages on a wide screen'], HERE],
    faq: [{ q: 'Can I read my Kindle books?', a: 'Those without a lock, as .mobi or .azw3 files. Books that the shop has locked to its own reader cannot be opened.' }, { q: 'Does GateCape see what I read?', a: 'No. The file is read on your device, and what is kept on your shelf is encrypted.' }, TRY],
  },
  photo: {
    about: [
      { title: 'One press, or every detail', text: 'Improve corrects light, colour, noise and sharpness by itself. If you want more, the sliders set each of them, and a filter gives the photo a mood.' },
      { title: 'Cut, turn, write', text: 'Crop and straighten a photo, draw on it and put words on it. Every step can be undone.' },
      { title: 'Depth from a flat photo', text: 'It works out how far away everything in the photo is and makes a 3D picture you can look around in. This is done on your device, in GateCape with a free account.' },
    ],
    steps: ['Open a photo, or try the example.', 'Press Improve, choose a filter, or use the sliders under Adjust.', 'Crop it, write on it, and save it. Saving asks you to sign in.'],
    spec: [['Tools', 'Improve, Adjust, Filters, Crop, Draw, Text, 3D'], ['Filters', 'Vivid, Warm, Cool, Sunny, Film, Faded, Vintage, Sepia, Dramatic, Black & white, Noir and more'], ['Saves', 'JPEG, PNG or WebP, smaller, in its own size or twice as large'], ['Where it works', 'On your device. The photo goes to no server']],
    faq: [{ q: 'Are my photos uploaded?', a: 'No. They are changed in your browser, and nothing is kept after you close the window.' }, { q: 'Does a saved photo still say where it was taken?', a: 'No. What the camera wrote into it, such as the place, is left out.' }, { q: 'Can I save here?', a: 'You can edit here. Saving the photo needs a free account.' }],
  },
  videoedit: {
    about: [
      { title: 'Cut like on a phone', text: 'Your clips stand in a row. Drag one to another place, drag its ends to shorten it, cut it where the playhead stands. Photos are clips too.' },
      { title: 'Two video tracks', text: 'A second video or photo lies over the film: small in a corner as a picture in the picture, half see-through, or as large as the whole picture.' },
      { title: 'Libraries of transitions and effects', text: 'Thirty ways for one clip to become the next, from a soft fade to a circle, a push or a glitch. Twenty-eight effects for a clip, from black and white to old film and video tape. Each with a small picture of what it does.' },
      { title: 'Titles, credits, a ticker', text: 'Write a title, a caption or a name plate and move it with a finger. Credits roll from the bottom to the top. A ticker runs along the picture like the news line on television.' },
    ],
    steps: ['Open your videos and photos, or try the example film.', 'Put them in order, shorten them, and press the sign between two clips to choose a transition.', 'Add an effect, a title, credits or a ticker.', 'Press Export. Making the finished video asks you to sign in.'],
    spec: [['Tracks', 'Two video tracks, one sound track, any number of texts'], ['Transitions', '30, each from 0.1 to 3 seconds'], ['Effects', '28, with a strength of their own'], ['Texts', 'Title, caption, name plate, typed line, rolling credits, ticker; five typefaces'], ['Opens', 'What your browser plays: MP4 (H.264), WebM, MOV on Apple devices; JPEG, PNG, WebP; MP3, M4A, WAV, OGG'], ['Clips', 'Speed from a quarter to four times, a volume for every clip, photos as clips'], ['Picture', 'Upright (9:16), wide (16:9), square (1:1) or 4:5'], ['Makes', 'One video, 720 or 1080 pixels on its shorter side, MP4 where the browser records it, else WebM'], ['Keys', 'Space plays, S cuts, Delete removes, the arrows step through the frames, Ctrl+Z undoes'], ['Where it works', 'On your device. Your files go to no server']],
    faq: [{ q: 'Are my videos uploaded?', a: 'No. The film is put together and recorded in your browser, and nothing is kept after you close the window.' }, { q: 'How long does the export take?', a: 'As long as the film is: it is played once from beginning to end and recorded.' }, { q: 'Does it work on a phone?', a: 'Yes. The picture is on top, the timeline under it, and the libraries open over the timeline.' }, { q: 'Can I make the video here?', a: 'You can cut and try everything here. The finished video is made with a free account.' }],
  },
  stickers: {
    about: [
      { title: 'Your cat, your friend, your cup', text: 'Choose a photo, and what it shows is cut out of its background. Where the edge is not right, a brush takes more away or brings it back.' },
      { title: 'Words, emoji and an outline', text: 'Put words and emoji on the sticker, in four kinds of letters and eight colours. Move them with a finger, size and turn them with two, and give the whole sticker an outline.' },
      { title: 'At hand in every chat', text: 'With a free account your stickers stand in the emoji panel of all your chats, on every device of yours. If somebody sends you one you like, add it to your own.' },
    ],
    steps: ['Choose a photo, or try the example.', 'Look at what was cut out, and correct it with the brush, or choose a shape.', 'Add words and emoji and choose the outline. Keeping the sticker asks you to sign in.'],
    spec: [['Cuts out', 'By itself, as a circle, square, heart or star, or by brush'], ['On the sticker', 'Words, emoji and the photo, each moved, sized and turned'], ['Outline', 'None, thin, normal or wide, in eight colours'], ['Size', '512 dots on a side, with a see-through background'], ['Kept', 'Up to 300 stickers in packs, on all your devices'], ['Where it works', 'On your device. The photo goes to no server']],
    faq: [{ q: 'Is my photo uploaded to be cut out?', a: 'No. Your device does it. The part that finds the subject is downloaded once, about 18 MB, and the photo stays with you.' }, { q: 'Who sees my stickers?', a: 'The people in the chat you send one to, encrypted end to end as every message. The packs themselves are only on your own devices.' }, { q: 'What can I try here?', a: 'All of it with the example, and your own photo with the shapes and the brush. Cutting out your own photo by itself, keeping and sending need a free account.' }],
  },
  convert: {
    about: [
      { title: 'Pictures in another format', text: 'Drop in one picture or many, choose JPEG, PNG, WebP or BMP and a smaller size if you like, and save them one by one or all together. The place and time a camera wrote into them are left out.' },
      { title: 'Video and sound', text: 'MP4, WebM, MOV, MKV, AVI and GIF, MP3, M4A, WAV, OGG, Opus and FLAC are turned into one another by FFmpeg, on your device. This part opens in GateCape, with a free account.' },
      { title: 'Text for people who build things', text: 'Encode and decode Base64, hex, web addresses and more, open up a token (JWT), and see the MD5 and SHA sums of a text.' },
    ],
    points: ['Many files at once, each with a format of its own.', 'Pictures to JPEG, PNG, WebP and BMP, also smaller.', 'Videos to another format, or only their sound.', 'Base64, URL, HTML, hex, Base32, binary, quoted-printable and \\u escapes, both ways.', 'MD5 and SHA sums, and the inside of a JWT.', 'Nothing is uploaded.'],
    steps: ['Choose files or drop them into the window.', 'Pick the format for each and press Convert.', 'Save them. For text, press Text, paste it, and choose the way of writing.'],
    spec: [['Pictures', 'JPEG, PNG, WebP and BMP, up to 16,384 dots on a side'], ['Video', 'MP4, WebM, MOV, MKV, AVI and GIF, with an account'], ['Sound', 'MP3, M4A, WAV, OGG, Opus and FLAC, with an account'], ['Text', 'Base64, Base64 URL, URL, HTML, hex, Base32, binary, quoted-printable, \\u escapes, ROT13, JWT, MD5, SHA'], ['File', 'Up to 2 GB, as far as your device has the memory'], ['Where it works', 'On your device. No file and no text is sent anywhere']],
    faq: [{ q: 'Are my files uploaded to be converted?', a: 'No. Your own device does the work, so a long video takes its time and nobody else sees it.' }, { q: 'Why do videos need an account?', a: 'The converter for video and sound runs only inside GateCape. The account is free.' }, FREE],
  },
  synth: {
    about: [
      { title: 'Play first, learn later', text: 'Press a key and it sounds. Eight sounds, from a glassy bell to an old game machine, a drum machine that you set step by step, and four knobs that change what you hear.' },
      { title: 'A tape of four tracks', text: 'Press record, wait for the count and play. The tape goes round, and what you play is added to it, track by track, until a tune stands. Mix the tracks, and save the tune as a sound file.' },
    ],
    points: ['Eight sounds, one of them made with your microphone.', 'A drum machine with patterns of sixteen steps.', 'A tape with four tracks and the drums, up to 32 bars.', 'Echo, room and the wear of an old tape.', 'A mixer with level, side and mute for every track.', 'Undo, redo and a demo to begin with.', 'Saves the tune as a sound file.'],
    steps: ['Choose a sound under SYNTH and play on the screen or on the keys A to L.', 'Set a beat under DRUM.', 'Press record under TAPE and play. Go to MIX when it is done.'],
    spec: [['Sounds', 'Glass FM, Electric, Strings, Organ, Pluck, Bass, Chip and Mic'], ['Drums', 'Patterns of 16 steps'], ['Tape', 'Four tracks and drums, up to 32 bars'], ['Tempo', '60 to 200 beats a minute'], ['Played with', 'Touch, mouse or the keys A to L'], DRAFT],
    faq: [{ q: 'Do I have to be able to read music?', a: 'No. There are no notes on paper here, only keys, steps and a tape.' }, { q: 'Can I use my tune elsewhere?', a: 'Yes. Save it as a sound file; what you played is yours.' }, { q: 'Does the microphone send my voice anywhere?', a: 'No. The sound Mic is made on your device.' }, FREE],
  },
  tuner: {
    about: [
      { title: 'It hears which string you play', text: 'Play one string, and the needle shows how far it is from its note: too low, too high or in tune. The Tuner finds the string by itself, or listens for the one you press.' },
      { title: 'By ear, too', text: 'Press a string and hear its note. That works right here; listening through the microphone needs a free account.' },
    ],
    steps: ['Choose your instrument and its tuning.', 'Press a string to hear its note, or press Start in GateCape and play.', 'Turn the peg until the needle stands in the middle.'],
    spec: [['Instruments', 'Guitar, ukulele, bass, violin, viola, cello, mandolin, banjo, balalaika'], ['Guitar tunings', 'Standard, Drop D, half and whole step down, DADGAD, Open G, Open D, seven strings'], ['Ukulele tunings', 'High G, low G, D tuning, baritone'], ['Bass', 'Four or five strings, Drop D'], ['Pitch of A', '415 to 466 Hz'], ['Microphone', 'Heard on your device only, not recorded and not sent']],
    faq: [{ q: 'Does it work for a voice or a flute?', a: 'Yes. "Any note" names whatever sounds.' }, { q: 'Is what the microphone hears sent somewhere?', a: 'No. It is looked at on your device and forgotten.' }, TRY],
  },
  dj: {
    about: [
      { title: 'Two decks that find the beat', text: 'Put a track on each deck. DJ finds its tempo and its beat; Sync brings both together, and the crossfader leads from one to the other. Or press Mix and let it do that.' },
      { title: 'Hands on the record', text: 'Hold a record and turn it to scratch, jump to a cue point, run a loop, and lay echo or a filter over it. Two of our own tracks lie on the decks, so you can start at once.' },
      { title: 'Your music stays yours', text: 'Your own files are played from your device and are not sent anywhere.' },
    ],
    steps: ['Press Play on a deck.', 'Press Sync on the other one, and move the crossfader.', 'Open your own files under Tracks and put them on deck A or B.'],
    spec: [['Files', 'MP3, M4A, WAV, FLAC and OGG, up to 15 minutes for a track'], ['Tracks', 'Up to 300 in the list'], ['Cue points', 'Eight for each track'], ['Loops', 'From a quarter of a beat to 32 beats'], ['Effects', 'Echo, reverb, flanger, gate and crush'], ['Tempo', '60 to 200 beats a minute'], ['Recording', 'Your mix as a file, with an account']],
    faq: [{ q: 'Can I play music from a streaming service?', a: 'No. DJ plays the files you have, and four tracks of our own.' }, { q: 'The beat was not found right. What can I do?', a: 'Press the BPM of the track and correct it.' }, TRY],
  },
  translate: {
    about: [
      { title: 'It translates without internet', text: 'Download a language once, and from then on the translation is made on your device: on a plane, in the mountains, or where the network is dear. What you type goes to no server.' },
      { title: 'Type, paste or speak', text: 'The translation appears below while you write. Copy it, or listen to it in a voice of your device.' },
    ],
    steps: ['Choose the two languages.', 'Press Download, once for each direction.', 'Type, paste or speak.'],
    spec: [['Languages', 'English, French, German, Italian, Spanish and Ukrainian'], ['Download', '15 to 27 MB for one direction'], ['Works without internet', 'Yes, once a language is on the device'], ['Kept', 'Only the languages. Your texts are not kept']],
    faq: [{ q: 'Is it as good as the large services?', a: 'It is good for understanding a text and for everyday sentences. A small model on your device makes more mistakes than a large one, so let a person read what matters.' }, { q: 'Does my text leave the device?', a: 'Typed text does not. If you speak, your browser may send the sound to its maker to write it down, and you are asked first.' }, TRY],
  },
  money: {
    about: [
      { title: 'All cards and jars together', text: 'What is on each card, account and jar at Monobank, and the sum of it all in hryvnias, dollars or euros. Your own money is shown apart from the credit limit of the bank.' },
      { title: 'It can only look', text: 'Money reads and never pays. Your device asks the bank directly with a token that you made there, and our server sees neither the token nor a sum.' },
    ],
    steps: ['Make a token at api.monobank.ua, the page of the bank for its clients.', 'Paste it into Money; it goes into your Vault.', 'Open Money with the check of your device, or with your master password on a computer.'],
    spec: [['Bank', 'Monobank'], ['Shows', 'Cards, accounts, business accounts (FOP) and jars'], ['Payments', 'None. It only reads'], ['What came in and went out', '31 days at a time, with search'], ['Sum in', 'Hryvnias, dollars or euros'], ['Locks itself', 'After five minutes'], ['Token', 'In your Vault, encrypted on your device']],
    faq: [{ q: 'Can somebody send money with it?', a: 'No. The token of the bank is for reading, and Money has no way to pay.' }, { q: 'How do I take it back?', a: 'Press Disconnect, which deletes everything, and withdraw the token on the page of the bank.' }, TRY],
  },
  disk: {
    about: [
      { title: 'Your files on every device', text: 'Put a file on your Disk on the computer and open it on the phone. Folders, names and files are encrypted on your device first, so our server stores something it cannot read.' },
      { title: 'The shelf of all tools', text: 'Documents, tables, PDFs, photos, books and code open from the Disk and are saved there. A repository in Git lies on it as well.' },
      { title: 'A code for the worst day', text: 'When you make the Disk it shows a recovery code, once. Write it down: it brings your files back when all your devices are gone.' },
    ],
    steps: ['Make your Disk and write down the recovery code.', 'Upload files or drop them in, and sort them into folders.', 'Open them on any of your devices.'],
    spec: [['Room', 'About 1 GB for an account'], ['Encryption', 'On your device, files and their names'], ['Key', 'In your Vault'], ['Files stay', 'Until you delete them'], ['Works with', 'Documents, Spreadsheet, Slides, PDFs, PhotoEdit, Convert, eBook, Mail, Code editor and Git']],
    faq: [{ q: 'Can GateCape open my files?', a: 'No. The key is in your Vault, and our server never has it.' }, { q: 'What if I lose the recovery code?', a: 'As long as you have one of your devices, the files are safe. Without a device and without the code nobody can bring them back, we neither.' }, TRY],
  },
  fm: {
    about: [
      { title: 'Two panels instead of windows', text: 'One panel shows where a file is, the other where it should go. One key copies it across, another moves it. Whoever has put a drive in order this way does not want to drag icons again.' },
      { title: 'Hands on the keys, or a finger on the glass', text: 'The keys F1 to F10 stand at the bottom with their meaning, and each is a button as well. If a keyboard has no such keys, Alt with a number does the same. On a phone the panels stand behind two tabs, with lines large enough for a finger.' },
      { title: 'Your servers in a panel', text: 'Add a server that you reach by SSH, and its folders stand in a panel beside your Disk. F5 uploads or fetches, F8 deletes, and F4 edits a file of the server and saves it in its place. Its password or key is kept in your Vault, and the first time FM shows the key of the server, so that you can check it.' },
      { title: 'The same Disk as everywhere', text: 'FM works on the files that Documents, PDFs, PhotoEdit and the other tools keep on your Disk. Names and files are opened on your device, and our server cannot read them.' },
    ],
    steps: ['Open FM and unlock your Disk with your Vault.', 'Press the title of a panel to choose a server or a folder of your computer for it, or to add a server.', 'Go to one folder in each panel. Tab leads from one to the other.', 'Mark files with Space or a long press, and press F5 to copy or F6 to move them.'],
    spec: [['Works on', 'Your Disk, servers over SFTP, and folders of your computer in Chrome and Edge'], ['Servers', 'With a password or a key, also through a VPN of the SSH client. Files up to 512 MB'], MARK, ['Does', 'Copy, move, rename, delete, new folders, upload and download'], ['Shows', 'Texts, pictures (PNG, JPEG, GIF, WebP, AVIF, BMP) and the bytes of other files'], ['Edits', 'Text files up to 4 MB'], ['Keys', 'F1 to F10, or Alt with a number'], ['Order', 'By name, type, size or date, in columns or with details'], ['Encryption', 'Files of the Disk and their names on your device; to a server by SSH, from your device to it'], ['Keys and passwords', 'In your Vault']],
    faq: [{ q: 'Can GateCape see the files of my server?', a: 'No. The connection goes through our server, but it is encrypted between your device and yours. We pass on what we cannot read.' }, { q: 'Is FM another drive?', a: 'No. It is another way to work with your Disk and your servers. What you change in FM is changed in every tool that opens files from the Disk.' }, { q: 'What happens when a file of the same name is there?', a: 'FM asks: replace it, keep both, leave this one out, or stop.' }, { q: 'Can I get a deleted file back?', a: 'No. FM asks before it deletes and says how much is inside a folder. After that the files are gone.' }, TRY],
  },
  market: {
    about: [
      { title: 'A listing is a link', text: 'What you publish gets an address of its own. Send it to a friend or post it wherever people look; it opens in any browser.' },
      { title: 'Talk without giving away your number', text: 'Whoever is interested writes to you in a GateCape chat that only the two of you can read. Your email and phone number are not shown.' },
      { title: 'Between the two of you', text: 'GateCape takes no money and is no part of the deal: you agree on the price and the way to hand things over. Look at a thing before you pay for it.' },
    ],
    points: ['Sell, give away, or say what you are looking for.', 'Search the list, or pick one of ten categories.', 'Up to six photos, a text, a price and a town.', 'Each listing has a short address that anybody can open.', 'Mark it as sold, change it, or list it for 60 more days.', 'Report a listing, and a moderator looks at it.'],
    steps: ['Look through the list, search it or pick a category.', 'Open a listing and write to the seller.', 'To sell, press Sell something, add photos, a name and a price, and publish.'],
    spec: [['Kinds', 'For sale, for free, wanted'], ['Categories', 'Electronics, Home and garden, Clothing, Children, Vehicles, Sport and hobby, Books and music, Property, Services, Other'], ['Listing', 'Up to 6 photos and 3,000 signs of text'], ['Stays', '60 days, and can be renewed'], ['Currencies', 'EUR, USD, GBP, CHF, UAH, PLN, CZK, SEK, NOK, DKK, CAD, AUD'], ['Fees', 'None'], ['Account', 'Publishing and writing to a seller need a free GateCape account']],
    faq: [{ q: 'What does it cost to sell?', a: 'Nothing. GateCape takes no fee and no part of the price.' }, { q: 'Who can see a listing?', a: 'Everybody. A listing is public, so put nothing into it that not everybody may know.' }, { q: 'Does GateCape check sellers or hold the money?', a: 'No. Meet, look at the thing, and pay then.' }],
  },
  vault: {
    about: [
      { title: 'One password to remember', text: 'All others lie in the Vault: passwords, SSH keys, notes and small text files. It makes strong ones for you, and finds those that are weak or used twice.' },
      { title: 'Locked on your device', text: 'Everything is encrypted on your device before it goes anywhere. Our server never gets the master password and cannot read what is inside.' },
      { title: 'The key ring of the other tools', text: 'Mail, SSH client, Git, DB, Money and others keep their passwords here and ask the Vault for them.' },
    ],
    steps: ['Choose a long master password and write down the recovery code.', 'Add entries, or bring your passwords as a CSV file from another program.', 'On a phone, open it with your face or fingerprint from then on.'],
    spec: [['Holds', 'Passwords, SSH keys, notes and small files, up to 5,000 entries'], ['Opens with', 'Face, fingerprint or PIN check where the device can give a key, or the master password'], ['Brings in', 'CSV files of Google, Apple, Bitwarden and others'], ['Backup', 'An encrypted file, when you want one'], SYNCED],
    faq: [{ q: 'What if I forget the master password?', a: 'The recovery code helps. Without both nobody can open the Vault, we neither.' }, { q: 'Does it fill in passwords on web sites?', a: 'No. You copy them from the Vault.' }, TRY],
  },
  vpn: {
    about: [
      { title: 'For servers behind a VPN', text: 'Many servers answer only inside a company or home network. Keep the OpenVPN profile here, and the SSH client opens its terminal through it, right in the browser.' },
      { title: 'Not a VPN for everything', text: 'Only what you choose goes through the profile: terminals of the SSH client and checks of the Monitor. The rest of your phone or computer is not touched.' },
    ],
    steps: ['Open the .ovpn file that your VPN gave you.', 'In the SSH client, choose the profile under Connect through.', 'Press the server: the connection is made through the VPN.'],
    spec: [['Profiles', 'OpenVPN (.ovpn) with certificates, keys, a user name and password'], ['Connection', 'TCP only'], ['Used by', 'SSH client and Monitor'], VAULT, MARK],
    faq: [{ q: 'Can I use it to hide my address or to watch films from another country?', a: 'No. It is only for reaching your own servers.' }, { q: 'Does it work with WireGuard?', a: 'No, with OpenVPN profiles only.' }, TRY],
  },
  ssh: {
    about: [
      { title: 'A terminal wherever you are', text: 'Your servers stand in a list. Press one, and you have a terminal in the browser: on a computer, and on a phone with keys for Esc, Tab, Ctrl and the arrows.' },
      { title: 'SSH runs on your device', text: 'The connection is encrypted between your device and your server. GateCape passes it on and cannot read it. If the key of a server changes, the connection stops and you are told.' },
      { title: 'Together with the other tools', text: 'The Code editor opens files from these servers, the Monitor watches them, DB reaches a database through them, and a VPN profile leads to those that are not on the internet.' },
    ],
    steps: ['Add a server with its address and user name.', 'Compare the key it shows the first time with the one on your server.', 'Sign in with a password or a key, and work.'],
    spec: [['Signs in with', 'A password, a key, or the code the server asks for'], ['Keys', 'OpenSSH, PEM and PuTTY, or a new one made here'], ['Terminals', 'Several side by side'], ['Servers', 'Those reachable from the internet, or through a VPN profile'], VAULT, MARK],
    faq: [{ q: 'Can GateCape see what I type?', a: 'No. It passes on encrypted bytes.' }, { q: 'What address does my server see?', a: 'The one of GateCape. Allow it if your firewall lets in only known addresses.' }, TRY],
  },
  git: {
    about: [
      { title: 'Change something without a computer at hand', text: 'Clone a repository onto your Disk, open a file in the Code editor, see what you changed line by line, commit and push. Nothing has to be installed.' },
      { title: 'It asks before it matters', text: 'A push says how many commits go to which branch. Where you and others changed the same lines, both versions are shown and you choose.' },
      { title: 'Your code stays encrypted', text: 'Git runs on your device. The files lie encrypted on your Disk, tokens lie in your Vault, and our server can read neither.' },
    ],
    steps: ['Add your GitHub account with a token for the repositories you choose.', 'Pick a repository or paste its address.', 'Change files, write what you did, press Commit, then Push.'],
    spec: [['Servers', 'GitHub, and other git servers over https or SSH'], ['Does', 'Clone, commit, push, pull, branches, history, changes line by line'], ['Accounts', 'Up to 50'], ['Repository', 'Up to 20,000 files'], ['Takes out', 'A real clone into a folder (Chrome and Edge), or a ZIP file'], ['Tokens and SSH keys', 'In your Vault, encrypted on your device'], MARK],
    faq: [{ q: 'Do I need a GitHub account?', a: 'Not for cloning a public repository. For pushing you need an account at its server.' }, { q: 'Can it open pull requests?', a: 'No. Push your branch and open the pull request on the page of your server.' }, TRY],
  },
  db: {
    about: [
      { title: 'A look into the database', text: 'Schemas and tables at the side, rows in pages, a press on a column to sort. An SQL field in the open table holds the statement of the rows you see, and takes any other. For longer work there is a part named SQL, with statements you keep.' },
      { title: 'Reached the safe way', text: 'It connects with TLS, or through an SSH tunnel over one of your servers when the database listens only there. The first time, the certificate of a database is shown to you; if it changes later, nothing is sent.' },
    ],
    steps: ['Add a database by its address, or paste a postgres:// line.', 'Pick a table to see its rows and its structure.', 'Write your own SQL over the rows and press Run.'],
    spec: [['Databases', 'PostgreSQL, up to 200 in your list'], ['Connects', 'With TLS, or through an SSH tunnel'], ['Changes', 'Cells and rows right in the grid, for a table with a primary key; columns; or your own statements'], ['Pages', '50, 200 or 1,000 rows on a page; up to 50,000 rows from your own SQL'], ['Saves', 'A result as a CSV file'], VAULT, MARK],
    faq: [{ q: 'Does it work with MySQL?', a: 'No, with PostgreSQL only.' }, { q: 'Can GateCape read my data?', a: 'No. PostgreSQL is spoken on your device, inside an encrypted connection to your database.' }, TRY],
  },
  projects: {
    about: [
      { title: 'Written down once', text: 'Add a server, a database or a repository in the project, and it is in its own app too. Change it in either place, and it is changed.' },
      { title: 'Dev is not Prod', text: 'Each environment has its own servers, VPN and databases. Prod is red everywhere: in the project, across an open terminal and across a database.' },
      { title: 'Tests for each environment', text: 'Run one suite of requests against Dev and then against Prod, each with its own address and secrets, and add shell commands such as the unit tests on your development server.' },
    ],
    steps: ['Make a project.', 'Add servers, databases and the repository to Dev, to Prod or to the whole project.', 'Choose an environment and open or run what you need.'],
    spec: [['Projects', 'Up to 40'], ['Environments', 'Up to 8 in a project, Dev and Prod to begin with'], ['Parts', 'Servers, VPN profiles, databases, Git repositories, test suites, checks and web addresses, up to 200 in a project'], ['Commands', 'Up to 60 in a project; one passes if it ends with exit code 0'], VAULT, MARK, SYNCED],
    faq: [{ q: 'Are passwords in the project?', a: 'No. A project holds links only. Passwords, keys and tokens are in your Vault, and the app that needs one asks the Vault.' }, { q: 'What happens to a server when I delete the project?', a: 'Nothing. It stays in the SSH client, as every other part stays in its own app.' }, { q: 'Does anything run by itself?', a: 'No. Each terminal opens and each test runs when you press it, and before Prod you are asked.' }, TRY],
  },
  tester: {
    about: [
      { title: 'One press, and you know', text: 'Put the requests that matter into a suite: sign in, read, write, delete. Run it after every change of your service and see what still works.' },
      { title: 'One answer feeds the next', text: 'Take a token or an id out of an answer and use it in the requests after it, written as {{name}}.' },
      { title: 'Suites without secrets', text: 'Tokens and passwords stay in the Vault and never in the suite, so you can give the file to a colleague.' },
    ],
    steps: ['Make a suite and add a request with its address.', 'Say what its answer must be: a status, a time, a header, a field.', 'Press Run all.'],
    spec: [['Requests', 'GET, POST, PUT, PATCH, DELETE and more, up to 60 in a suite'], ['Suites', 'Up to 40'], ['Checks', 'Status, time, headers, text, fields of a JSON answer, up to 20 for a request'], ['Answer', 'Up to 4 MB'], VAULT, MARK, SYNCED],
    faq: [{ q: 'Can it test a service on my own computer?', a: 'No. The service must be reachable from the internet.' }, { q: 'Is it a load test?', a: 'No. It sends each request once and checks its answer.' }, TRY],
  },
  monitor: {
    about: [
      { title: 'Is everything up?', text: 'One line on top gives the answer for all your web sites, servers and APIs. Below it, each shows how fast it answers and how its last checks went.' },
      { title: 'Told before it hurts', text: 'You see a certificate that is about to end and a disk that is filling up. With alerts on, your devices hear of trouble while the app is closed.' },
      { title: 'A look inside', text: 'For a server of your SSH client it reads the load, the memory, the disks and failed services, and changes nothing.' },
    ],
    steps: ['Add a web site by its address, or a server.', 'Press Check now, or leave it open: it checks every few minutes.', 'Turn on alerts for what must not fail.'],
    spec: [['Watches', 'Web sites, Linux servers, APIs'], ['Checks', 'Answer, time, certificate; for an API also a text or a JSON field'], ['Inside a server', 'Load, memory, disks, failed services, a waiting restart, over SSH'], ['Alerts', 'While the app is closed, for what you choose. For these GateCape\u2019s server keeps the address'], ['Behind a VPN', 'Through your VPN profile, or by a line in the server\u2019s cron'], VAULT, MARK, SYNCED],
    faq: [{ q: 'Do I have to install something on my server?', a: 'No. A server behind a firewall can report by itself with one line in its cron, if you like.' }, { q: 'Does GateCape know what I watch?', a: 'It asks the addresses for you. For 14 days it keeps a sealed mark of which account had which address checked, to answer complaints about abuse. A list it keeps only of the addresses you turn alerts on for.' }, TRY],
  },
  vr: {
    about: [
      { title: 'A room for every chat', text: 'Each chat with a person or a group has a room in three dimensions. Whoever comes in is there, and a voice comes from the side where its owner stands.' },
      { title: 'With a headset or without', text: 'Put on a headset such as Meta Quest and walk in, or look at the same room on a computer or a phone. Everybody meets in one place, whatever they have.' },
      { title: 'Be there as yourself', text: 'With a Kinect the others see you in true shape and height, as a figure in 3D and without your room behind you. An ordinary camera gives a cut-out of you, and with neither you have a simple figure.' },
    ],
    steps: ['Press Try and choose Look around alone.', 'Walk with W A S D, the arrows, or the stick on a phone.', 'In GateCape, choose a chat and meet its people in the room.'],
    spec: [['Headsets', 'Those whose browser knows WebXR, such as Meta Quest'], ['Without a headset', 'On any screen, or with the 3D view for two eyes'], ['Kinect', 'The one for Xbox One and the one for Xbox 360, on a Windows computer'], ['Camera', 'An ordinary one gives a cut-out of you'], ['Voices', 'From where people stand, encrypted end to end like calls'], ['Account', 'Meeting people needs a free GateCape account']],
    faq: [{ q: 'Do I need a VR headset?', a: 'No. A computer or a phone is enough, and you meet people with headsets in the same room.' }, { q: 'Do I have to install something on the headset?', a: 'No. Open GateCape in its browser and press Enter VR.' }, { q: 'Who can come into the room?', a: 'Only the people of the chat.' }],
  },
};
